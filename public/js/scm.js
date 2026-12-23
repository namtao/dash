"use strict";
// Source Control: thay đổi đã stage / chưa stage, commit, pull/push, lịch sử commit và diff hai bên
// bằng Monaco diff editor. Ở chế độ thư mục làm việc, bên phải sửa được và Ctrl+S ghi vào file.
(() => {
  let root = null;
  let st = null; // trạng thái git gần nhất
  let busy = false;
  let showLog = store.get("scmLog", false);
  let log = null;
  const commitOpen = new Map(); // hash -> files

  const join = (a, b) => `${a.replace(/\/+$/, "")}/${b}`;
  const STATUS_CLS = { M: "mod", A: "add", D: "del", R: "ren", U: "unt", C: "add", T: "mod" };

  let logSig = "";
  async function refresh() {
    try {
      st = await api("GET", `/api/git/status?dir=${encodeURIComponent(W.folder)}`);
    } catch (e) {
      st = { error: e.message };
    }
    // Commit / push / pull từ nơi khác (terminal ngoài, Claude…) đổi HEAD hoặc ahead/behind: nạp lại lịch sử
    const sig = st.error ? "" : [st.root, st.head, st.branch, st.upstream, st.ahead, st.behind].join("|");
    if (sig !== logSig) {
      logSig = sig;
      log = null;
    }
    paintStatus();
    if (root) paint();
    W.setBadge("scm", st && !st.error ? String(st.staged.length + st.changes.length + st.conflicts.length || "") : "");
  }
  W.scmRefresh = refresh;

  function paintStatus() {
    if (!st || st.error) return W.status("git", null);
    const n = st.staged.length + st.changes.length + st.conflicts.length;
    W.status("git", {
      order: 10,
      html: `${W.ICON.git}<span>${esc(st.branch)}${n ? "*" : ""}</span>${st.ahead || st.behind ? `<span class="faint">↓${st.behind} ↑${st.ahead}</span>` : ""}`,
      title: `${st.root}\n${n} change(s)${st.upstream ? `\nupstream ${st.upstream}` : ""}`,
      cmd: "view.scm",
    });
  }

  function fileRow(c, kind) {
    const name = W.base(c.path);
    const dir = c.path.includes("/") ? c.path.slice(0, c.path.lastIndexOf("/")) : "";
    const actions =
      kind === "staged"
        ? `<button class="icon" data-scm="unstage" title="Unstage">−</button>`
        : kind === "changes"
          ? `<button class="icon" data-scm="discard" title="Discard changes">↶</button><button class="icon" data-scm="stage" title="Stage">＋</button>`
          : `<button class="icon" data-scm="stage" title="Mark resolved (stage)">＋</button>`;
    return `<div class="scm-row" data-path="${esc(c.path)}" data-kind="${kind}" title="${esc(c.path)} · ${esc(c.label)}">
      ${W.fileIcon(c.path)}<span class="fname">${esc(name)}</span><span class="fdir">${esc(dir)}</span>
      <span class="scm-actions"><button class="icon" data-scm="open" title="Open file">⎘</button>${actions}</span>
      <span class="scm-st st-${STATUS_CLS[c.status] || "mod"}">${esc(c.status)}</span></div>`;
  }

  function section(title, kind, list, extra = "") {
    if (!list.length) return "";
    return `<div class="scm-sec"><div class="scm-sec-head"><span>${title}</span><span class="count">${list.length}</span><span class="scm-actions">${extra}</span></div>${list.map((c) => fileRow(c, kind)).join("")}</div>`;
  }

  function paint() {
    if (!root) return;
    const body = $(".scm-body", root);
    if (!st) return (body.innerHTML = `<div class="empty"><span class="spinner"></span></div>`);
    if (st.error) {
      body.innerHTML = `<div class="empty">${esc(st.error)}<br><span class="faint">${esc(W.shortPath(W.folder))}</span><br><br><button class="btn sm" data-scm-init>Initialize repository</button></div>`;
      $(".scm-commit", root).classList.add("hidden");
      return;
    }
    $(".scm-commit", root).classList.remove("hidden");
    $(".scm-branch", root).innerHTML = `${W.ICON.git} <b>${esc(st.branch)}</b>${st.upstream ? ` <span class="faint">→ ${esc(st.upstream)}</span>` : ""} ${st.ahead || st.behind ? `<span class="chip outline">↓${st.behind} ↑${st.ahead}</span>` : ""}`;
    const nothing = !st.staged.length && !st.changes.length && !st.conflicts.length;
    body.innerHTML =
      section("Merge conflicts", "conflicts", st.conflicts) +
      section("Staged changes", "staged", st.staged, `<button class="icon" data-scm="unstage-all" title="Unstage all">−</button>`) +
      section("Changes", "changes", st.changes, `<button class="icon" data-scm="discard-all" title="Discard all changes">↶</button><button class="icon" data-scm="stage-all" title="Stage all">＋</button>`) +
      (nothing ? `<div class="empty faint">No changes</div>` : "") +
      `<div class="scm-sec scm-log${showLog ? "" : " collapsed"}"><div class="scm-sec-head clickable" data-scm="toggle-log"><span>${showLog ? "▾" : "▸"} Commits</span></div>${showLog ? logHtml() : ""}</div>`;
    const btn = $(".scm-commit-btn", root);
    btn.disabled = busy;
    btn.textContent = st.staged.length ? `✓ Commit (${st.staged.length})` : "✓ Commit all";
    const push = $(".scm-push", root);
    push.disabled = busy;
    push.textContent = st.staged.length ? `✓ Commit & Push (${st.staged.length})` : "✓ Commit & Push";
    markActive();
  }

  // Sáng dòng của file mà tab diff đang mở so sánh
  function markActive(scroll = false) {
    if (!root) return;
    const t = W.active?.persist?.kind === "diff" ? W.active.persist.data : null;
    let hit = null;
    for (const r of root.querySelectorAll(".scm-row")) {
      const on = Boolean(
        t &&
          st?.root === t.repo &&
          r.dataset.path === t.rel &&
          (t.mode === "commit" ? r.dataset.commit === t.commit : !r.dataset.commit && (r.dataset.kind === "staged") === (t.mode === "staged"))
      );
      r.classList.toggle("sel", on);
      if (on) hit = r;
    }
    if (scroll) hit?.scrollIntoView({ block: "nearest" });
  }

  function logHtml() {
    if (!log) {
      api("GET", `/api/git/log?dir=${encodeURIComponent(W.folder)}&limit=100`)
        .then((l) => {
          log = l;
          paint();
        })
        .catch(() => {});
      return `<div class="empty"><span class="spinner"></span></div>`;
    }
    return log
      .map((c) => {
        const files = commitOpen.get(c.hash);
        return `<div class="log-row" data-hash="${c.hash}" title="${esc(c.subject)}\n${esc(c.author)} · ${new Date(c.date).toLocaleString("en-GB")}">
          <span class="twisty">${files ? "▾" : "▸"}</span><span class="log-subj">${esc(c.subject)}</span>${c.refs ? `<span class="log-refs">${esc(c.refs.replace("HEAD -> ", ""))}</span>` : ""}<span class="log-meta">${esc(c.short)}</span><button class="icon log-more" data-scm="log-menu" title="More actions">⋯</button></div>
          ${files ? files.map((f) => `<div class="scm-row sub" data-commit="${c.hash}" data-path="${esc(f.path)}">${W.fileIcon(f.path)}<span class="fname">${esc(W.base(f.path))}</span><span class="fdir">${esc(f.path.includes("/") ? f.path.slice(0, f.path.lastIndexOf("/")) : "")}</span><span class="scm-st st-${STATUS_CLS[f.status] || "mod"}">${esc(f.status)}</span></div>`).join("") : ""}`;
      })
      .join("");
  }

  async function act(action, paths) {
    if (busy) return;
    if ((action === "discard" || action === "discard-all") && !(await confirmDialog(`Discard changes in ${paths.length === 1 ? paths[0] : `${paths.length} files`}?\nUntracked files are deleted. This cannot be undone.`, { title: "Discard changes", ok: "Discard", danger: true }))) return;
    busy = true;
    try {
      await api("POST", `/api/git/${action.replace("-all", "")}`, { dir: W.folder, paths });
    } catch (e) {
      toast(e.message, "error");
    }
    busy = false;
    await refresh();
    W.emit("git:changed");
    refreshDiffTabs();
  }

  async function commit(opts = {}) {
    const box = $(".scm-msg", root);
    const message = box.value.trim();
    if (!message && !opts.amend) {
      box.focus();
      toast("Type a commit message first", "error");
      return false;
    }
    busy = true;
    paint();
    let ok = false;
    try {
      await api("POST", "/api/git/commit", { dir: W.folder, message, amend: opts.amend, all: !st.staged.length || opts.all });
      box.value = "";
      store.set(`commitMsg:${st.root}`, "");
      toast("Committed", "ok");
      log = null;
      ok = true;
    } catch (e) {
      toast(e.message, "error");
    }
    busy = false;
    await refresh();
    W.emit("git:changed");
    return ok;
  }

  // Commit rồi push ngay; commit lỗi (thiếu message, hook từ chối…) thì không push
  async function commitPush(opts = {}) {
    if (await commit(opts)) await sync("push");
  }

  // Commit message do Claude Haiku viết từ diff (đã stage, hoặc toàn bộ nếu chưa stage gì)
  let generating = false;
  async function aiMessage() {
    if (generating) return;
    const box = $(".scm-msg", root);
    const btn = $("[data-scm=ai-msg]", root);
    generating = true;
    btn.classList.add("busy");
    btn.disabled = true;
    try {
      const r = await api("POST", "/api/ai/commit", { dir: W.folder });
      box.value = r.message;
      if (st?.root) store.set(`commitMsg:${st.root}`, box.value);
      box.dispatchEvent(new Event("input"));
      toast(r.staged ? "Message written from staged changes" : "Nothing staged: message written from all changes", "ok", 2500);
    } catch (e) {
      toast(e.message, "error");
    }
    generating = false;
    btn.classList.remove("busy");
    btn.disabled = false;
  }

  async function sync(action) {
    toast(`git ${action}…`);
    try {
      const r = await api("POST", `/api/git/${action}`, { dir: W.folder });
      toast(r.output?.split("\n").slice(-2).join(" ") || `${action} done`, "ok", 5000);
      log = null;
    } catch (e) {
      toast(e.message, "error");
    }
    refresh();
    W.emit("git:changed");
  }

  const DELETE = "\0delete";
  const afterBranch = () => {
    log = null;
    refresh();
    W.emit("git:changed");
  };

  async function checkout() {
    const dir = W.folder;
    const load = () => api("GET", `/api/git/branches?dir=${encodeURIComponent(dir)}`);
    let list = await load().catch(() => []);
    const items = () => [
      ...list.map((b) => ({ label: b.name, detail: [b.current && "current", b.gone && "deleted on remote"].filter(Boolean).join(" · "), value: b.name })),
      ...(list.some((b) => !b.current) ? [{ label: "Delete a branch…", detail: "local or remote", value: DELETE }] : []),
    ];
    const placeholder = "Switch branch (type a new name to create it)";
    // Hiện ngay danh sách đang có, chạy fetch --prune phía sau rồi thay bằng danh sách khớp với remote
    const update = async () => {
      const ok = await api("POST", "/api/git/fetch", { dir }).then(() => true, () => false);
      list = await load().catch(() => list);
      refresh();
      return { items: items(), placeholder: ok ? placeholder : "Switch branch (fetch failed, remote branches may be outdated)" };
    };
    const updated = update();
    const name = await W.quickPick(items(), { placeholder: `${placeholder} · updating…`, allowCustom: true, later: updated });
    if (!name) return;
    if (name === DELETE) return deleteBranch(() => list, updated);
    const exists = list.some((b) => b.name === name);
    if (await guarded(() => api("POST", "/api/git/checkout", { dir: W.folder, branch: name, create: !exists }), `On ${name}`)) afterBranch();
  }

  // Xoá nhánh: chọn nhánh (trừ nhánh đang đứng), rồi chọn xoá local, remote hay cả hai nếu có cả hai phía
  // getList trả danh sách mới nhất; updated xong (fetch) thì ô chọn đang mở được thay theo
  async function deleteBranch(getList, updated) {
    const items = () => getList().filter((b) => !b.current).map((b) => ({ label: b.name, detail: b.remote ? "remote" : b.gone ? "local · deleted on remote" : "local", value: b.name }));
    const placeholder = "Delete branch";
    const picked = await W.quickPick(items(), { placeholder, later: updated.then(() => ({ items: items(), placeholder })) });
    if (!picked) return;
    const list = getList();
    const tail = (n) => n.slice(n.indexOf("/") + 1);
    const b = list.find((x) => x.name === picked);
    const localName = b.remote ? tail(picked) : picked;
    const local = list.find((x) => !x.remote && x.name === localName);
    const remoteRef = b.remote ? picked : list.find((x) => x.remote && tail(x.name) === picked)?.name;
    const canLocal = Boolean(local && !local.current);
    const buttons = [{ id: "cancel", label: "Cancel" }];
    if (canLocal && remoteRef) buttons.push({ id: "both", label: "Local & remote", cls: "danger" });
    if (remoteRef) buttons.push({ id: "remote", label: `Remote only`, cls: "danger" });
    if (canLocal) buttons.push({ id: "local", label: "Local only", cls: "danger" });
    const where = [canLocal && `local: ${localName}`, remoteRef && `remote: ${remoteRef}`].filter(Boolean).join("\n");
    const choice = await askDialog({ title: "Delete branch", message: `Delete branch ${localName}?`, detail: where, buttons });
    if (choice === "cancel") return;
    const body = { dir: W.folder, branch: choice === "local" ? localName : remoteRef, local: choice !== "remote", remote: choice !== "local" };
    try {
      await api("POST", "/api/git/delete-branch", body);
    } catch (e) {
      if (!/not fully merged/i.test(e.message)) return toast(e.message, "error");
      if (!(await confirmDialog(`Branch ${localName} has commits that are not merged. Delete it anyway?\nThose commits may be lost.`, { title: "Delete branch", ok: "Delete anyway", danger: true }))) return;
      if (!(await guarded(() => api("POST", "/api/git/delete-branch", { ...body, force: true })))) return;
    }
    toast(`Deleted ${choice === "both" ? "local & remote" : choice} branch ${localName}`, "ok");
    afterBranch();
  }

  // Tạo nhánh mới từ một commit trong lịch sử và chuyển sang nhánh đó
  async function branchFrom(hash) {
    const name = (await W.prompt(`New branch from ${hash.slice(0, 7)}`, "", { label: "Branch name" }))?.trim();
    if (!name) return;
    if (await guarded(() => api("POST", "/api/git/branch-from", { dir: W.folder, name, hash }), `On ${name}`)) afterBranch();
  }

  const commitMenu = (e, hash) => W.menu(e, [{ label: "Create branch from here…", run: () => branchFrom(hash) }]);

  function mount(body, actions) {
    root = body;
    actions.innerHTML = `<button class="icon" data-scm="pull" title="Pull">↓</button><button class="icon" data-scm="push" title="Push">↑</button><button class="icon" data-scm="fetch" title="Fetch">⟳</button><button class="icon" data-scm="refresh" title="Refresh">↻</button>`;
    body.innerHTML = `<div class="scm-commit">
        <button class="scm-branch" data-scm="checkout" title="Switch branch"></button>
        <div class="scm-msg-wrap"><textarea class="scm-msg" rows="3" placeholder="Message (Ctrl+Enter to commit)"></textarea><button class="icon scm-ai" data-scm="ai-msg" title="Write the message with Claude Haiku (${esc(W.keyFor("scm.aiMessage") || "")})">${W.ICON.sparkle}</button></div>
        <div class="scm-commit-row"><button class="btn primary sm scm-commit-btn" data-scm="commit">✓ Commit</button><button class="btn primary sm scm-push" data-scm="commit-push" title="Commit, then push">✓ Commit &amp; Push</button><button class="btn sm" data-scm="commit-menu" title="More commit actions">▾</button></div>
      </div><div class="scm-body"></div>`;
    const msg = $(".scm-msg", body);
    msg.addEventListener("keydown", (e) => {
      if (e.ctrlKey && e.key === "Enter") {
        e.preventDefault();
        commit();
      }
    });
    msg.addEventListener("input", () => st?.root && store.set(`commitMsg:${st.root}`, msg.value));
    const onClick = async (e) => {
      if (e.target.closest("[data-scm-init]")) {
        await W.term.insert("git init", { run: true, cwd: W.folder });
        return setTimeout(refresh, 1200);
      }
      const b = e.target.closest("[data-scm]");
      const row = e.target.closest(".scm-row");
      const logRow = e.target.closest(".log-row");
      if (b) {
        const a = b.dataset.scm;
        const path = row?.dataset.path;
        if (a === "open") return W.openFile(join(st.root, path));
        if (a === "stage" || a === "unstage" || a === "discard") return act(a, [path]);
        if (a === "stage-all") return act("stage", st.changes.map((c) => c.path));
        if (a === "unstage-all") return act("unstage", st.staged.map((c) => c.path));
        if (a === "discard-all") return act("discard", st.changes.map((c) => c.path));
        if (a === "commit") return commit();
        if (a === "commit-push") return commitPush();
        if (a === "ai-msg") return aiMessage();
        if (a === "commit-menu")
          return W.menu(e, [
            { label: "Commit staged", run: () => commit() },
            { label: "Commit all (stage everything)", run: () => commit({ all: true }) },
            { label: "Amend last commit", run: () => commit({ amend: true }) },
            { sep: true },
            { label: "Commit & Push", run: () => commitPush() },
            { label: "Commit all & Push", run: () => commitPush({ all: true }) },
            { sep: true },
            { label: "Pull", run: () => sync("pull") },
            { label: "Push", run: () => sync("push") },
            { label: "Ask Claude to write the message", run: () => W.claudeAsk?.("Look at the staged git changes (or all changes if nothing is staged) and write a concise conventional commit message. Reply with only the message.") },
          ]);
        if (["pull", "push", "fetch"].includes(a)) return sync(a);
        if (a === "refresh") return refresh();
        if (a === "checkout") return checkout();
        if (a === "log-menu") return commitMenu(e, logRow.dataset.hash);
        if (a === "toggle-log") {
          showLog = !showLog;
          store.set("scmLog", showLog);
          return paint();
        }
      }
      if (logRow) {
        const h = logRow.dataset.hash;
        if (commitOpen.has(h)) commitOpen.delete(h);
        else {
          const r = await api("GET", `/api/git/commit?dir=${encodeURIComponent(W.folder)}&hash=${h}`).catch((err) => toast(err.message, "error"));
          if (r) commitOpen.set(h, r.files);
        }
        return paint();
      }
      if (row) {
        if (row.dataset.commit) return openDiff(row.dataset.path, "commit", row.dataset.commit);
        openDiff(row.dataset.path, row.dataset.kind === "staged" ? "staged" : "working");
      }
    };
    actions.addEventListener("click", onClick);
    body.addEventListener("click", onClick);
    body.addEventListener("contextmenu", (e) => {
      const logRow = e.target.closest(".log-row");
      if (logRow) return commitMenu(e, logRow.dataset.hash);
      const row = e.target.closest(".scm-row:not(.sub)");
      if (!row) return;
      const p = row.dataset.path;
      const kind = row.dataset.kind;
      W.menu(e, [
        { label: "Open changes", run: () => openDiff(p, kind === "staged" ? "staged" : "working") },
        { label: "Open file", run: () => W.openFile(join(st.root, p)) },
        kind === "staged" ? { label: "Unstage", run: () => act("unstage", [p]) } : { label: "Stage", run: () => act("stage", [p]) },
        ...(kind === "changes" ? [{ sep: true }, { label: "Discard changes", danger: true, run: () => act("discard", [p]) }] : []),
      ]);
    });
    refresh().then(() => {
      if (st?.root) msg.value = store.get(`commitMsg:${st.root}`, "");
    });
  }

  // ---------- diff editor ----------
  const diffTabs = new Set();
  function refreshDiffTabs() {
    for (const t of diffTabs) t.inst?.reload?.();
  }
  // Tab diff đang hiện tự cập nhật khi file bị sửa tiếp ở nơi khác (Claude, terminal, editor ngoài)
  const DIFF_POLL_MS = 2000;
  const DIFF_POLL_REMOTE_MS = 15000;
  function pollDiff() {
    if (document.visibilityState === "visible" && diffTabs.has(W.active)) W.active.inst?.poll?.();
  }

  function openDiff(rel, mode, commit = "") {
    const repo = st?.root || W.folder;
    const id = `diff:${mode}:${commit}:${repo}/${rel}`;
    const label = mode === "staged" ? "Index" : mode === "commit" ? commit.slice(0, 7) : "Working Tree";
    return W.openTab({
      id,
      title: `${W.base(rel)} (${label})`,
      icon: W.fileIcon(rel) || W.ICON.diff,
      tooltip: `${rel} · ${mode === "working" ? "index ↔ working tree" : mode === "staged" ? "HEAD ↔ index" : `${commit.slice(0, 7)}^ ↔ ${commit.slice(0, 7)}`}`,
      persist: { kind: "diff", data: { repo, rel, mode, commit } },
      create: (host, tab) => {
        diffTabs.add(tab);
        return createDiff(host, tab, repo, rel, mode, commit);
      },
    });
  }
  W.openDiff = openDiff;
  W.registerRestorer("diff", (d) => openDiff(d.rel, d.mode, d.commit));

  function createDiff(host, tab, repo, rel, mode, commit) {
    const inline = store.get("diffInline", false);
    const phone = W.narrow();
    host.classList.add("code-host");
    host.innerHTML = `<div class="crumbs diff-bar"><span class="diff-path" title="${esc(rel)}"><bdi>${esc(rel)}</bdi></span><span class="faint diff-hint">${mode === "working" ? "Index ↔ Working tree (right side is editable, Ctrl+S saves)" : mode === "staged" ? "HEAD ↔ Index" : `${commit.slice(0, 7)}^ ↔ ${commit.slice(0, 7)}`}</span>
      <span class="diff-actions"><button class="icon" data-d="prev" title="Previous change (Alt+F5)">↑</button><button class="icon" data-d="next" title="Next change (F7)">↓</button>
      <button class="icon" data-d="inline" title="Toggle inline / side by side">${inline ? "◫" : "▤"}</button>
      ${mode === "working" ? `<button class="btn sm" data-d="stage">Stage file</button>` : mode === "staged" ? `<button class="btn sm" data-d="unstage">Unstage file</button>` : ""}
      <button class="btn sm ghost" data-d="open">Open file</button></span></div><div class="code-editor"><div class="loading"><span class="spinner"></span></div></div>`;
    // last: nội dung hai bên đang hiện, để lần đọc lại sau chỉ vẽ khi có thay đổi
    const s = { editor: null, orig: null, mod: null, saved: "", last: null, loadedAt: 0, disposed: false };
    let loading = null;
    let again = false;
    // Mỗi lúc chỉ một lần đọc; gọi thêm khi đang đọc thì đọc lại một lần nữa sau đó
    function load() {
      if (loading) {
        again = true;
        return loading;
      }
      loading = (async () => {
        do {
          again = false;
          await loadOnce();
          s.loadedAt = Date.now();
        } while (again && !s.disposed);
      })().finally(() => (loading = null));
      return loading;
    }
    async function loadOnce() {
      const version = s.mod?.getVersionId();
      const saved = s.saved;
      let d;
      try {
        d = await api("GET", `/api/git/diff?dir=${encodeURIComponent(repo)}&path=${encodeURIComponent(rel)}&mode=${mode}&commit=${commit}`);
      } catch (e) {
        // Đang hiện diff thì giữ nguyên, lần đọc sau thử lại
        if (!s.last && !s.disposed) $(".code-editor", host).innerHTML = `<div class="empty">${esc(e.message)}</div>`;
        return;
      }
      if (s.disposed) return;
      // Người dùng vừa gõ hoặc lưu trong lúc chờ: kết quả này đã cũ, để lần đọc sau
      if (s.mod && (s.mod.getVersionId() !== version || s.saved !== saved)) return;
      if (d.binary) {
        if (inst.isDirty()) return;
        dropEditor();
        s.last = null;
        $(".code-editor", host).innerHTML = `<div class="empty">Binary file</div>`;
        return;
      }
      const modified = d.modified ?? "";
      if (s.last && s.last.original === d.original && s.last.modified === modified) return;
      // Điện thoại: diff một cột của mobile-diff.js, chỉ để xem (sửa thì bấm Open file)
      if (phone) {
        const el = $(".code-editor", host);
        const y = el.scrollTop;
        el.classList.add("pdiff");
        const n = W.mobileDiff.render(el, d.original, modified);
        el.scrollTop = y;
        s.last = { original: d.original, modified };
        tab.badge = n ? String(n) : "";
        W.paintTabs();
        return;
      }
      const monaco = await W.monaco();
      if (s.disposed) return;
      const lang = W.langOf(rel);
      if (!s.editor) {
        $(".code-editor", host).innerHTML = "";
        s.orig = monaco.editor.createModel(d.original, lang);
        s.mod = monaco.editor.createModel(modified, lang);
        s.saved = s.mod.getValue();
        s.last = { original: d.original, modified };
        s.editor = monaco.editor.createDiffEditor($(".code-editor", host), {
          theme: W.monacoTheme(),
          automaticLayout: true,
          renderSideBySide: !store.get("diffInline", false),
          originalEditable: false,
          readOnly: mode !== "working",
          fontFamily: W.ws().fontFamily,
          fontSize: W.ws().editorFontSize,
          ignoreTrimWhitespace: false,
          renderOverviewRuler: true,
          hideUnchangedRegions: { enabled: store.get("diffCollapse", false) },
        });
        s.editor.setModel({ original: s.orig, modified: s.mod });
        s.mod.onDidChangeContent(() => W.markDirty());
        s.editor.onDidUpdateDiff?.(() => {
          const changes = s.editor.getLineChanges() || [];
          tab.badge = changes.length ? String(changes.length) : "";
          W.paintTabs();
          // Lần đầu có kết quả diff: nhảy tới đoạn thay đổi đầu tiên (reload sau đó không kéo con trỏ đi)
          if (!s.jumped && changes.length) {
            s.jumped = true;
            const line = Math.max(1, changes[0].modifiedStartLineNumber);
            const ed = s.editor.getModifiedEditor();
            ed.setPosition({ lineNumber: line, column: 1 });
            ed.revealLineInCenter(line);
          }
        });
      } else {
        const dirty = inst.isDirty() && s.mod.getValue() !== modified;
        if (dirty && s.last.original === d.original) return;
        const view = s.editor.saveViewState();
        if (s.last.original !== d.original) s.orig.setValue(d.original);
        // Đang sửa dở thì giữ bên phải; hết sửa dở thì lần đọc sau mới thay
        if (!dirty) {
          if (s.mod.getValue() !== modified) s.mod.setValue(modified);
          s.saved = s.mod.getValue();
        }
        s.last = { original: d.original, modified: dirty ? s.last.modified : modified };
        s.editor.restoreViewState(view);
        W.markDirty();
      }
    }
    function dropEditor() {
      s.editor?.dispose();
      s.orig?.dispose();
      s.mod?.dispose();
      s.editor = s.orig = s.mod = null;
    }
    host.addEventListener("click", async (e) => {
      const b = e.target.closest("[data-d]");
      if (!b) return;
      const a = b.dataset.d;
      if (a === "next" || a === "prev") {
        if (phone) W.mobileDiff.step($(".code-editor", host), a === "next" ? 1 : -1);
        else s.editor?.goToDiff?.(a === "next" ? "next" : "previous");
      }
      if (a === "inline") {
        const v = !store.get("diffInline", false);
        store.set("diffInline", v);
        s.editor?.updateOptions({ renderSideBySide: !v });
        b.textContent = v ? "◫" : "▤";
      }
      if (a === "stage" || a === "unstage") {
        if (inst.isDirty() && !(await inst.save())) return;
        await act(a, [rel]);
        W.closeTab(tab.id, { force: true });
      }
      if (a === "open") W.openFile(join(repo, rel));
    });
    const inst = {
      isDirty: () => mode === "working" && Boolean(s.mod && s.mod.getValue() !== s.saved),
      layout: () => s.editor?.layout(),
      focus: () => s.editor?.getModifiedEditor().focus(),
      reload: load,
      // Gọi định kỳ khi tab đang hiện; commit cũ không đổi nên không cần đọc lại
      poll() {
        if (mode === "commit" || loading || host.offsetParent === null) return;
        if (W.isRemote(repo) && Date.now() - s.loadedAt < DIFF_POLL_REMOTE_MS) return;
        load();
      },
      async save() {
        if (mode !== "working" || !s.mod) return true;
        // Chữ gõ thêm trong lúc chờ ghi vẫn tính là chưa lưu, để lần tự cập nhật không đè mất
        const content = s.mod.getValue();
        try {
          await api("PUT", "/api/files/write", { path: join(repo, rel), content });
          s.saved = content;
          W.markDirty();
          refresh();
          return true;
        } catch (e) {
          toast(e.message, "error");
          return false;
        }
      },
      dispose() {
        s.disposed = true;
        diffTabs.delete(tab);
        dropEditor();
      },
    };
    load();
    return inst;
  }

  W.registerView("scm", { title: "Source Control", icon: W.ICON.git, order: 3, key: "view.scm", mount, show: refresh });
  W.command("view.scm", "Show Source Control", () => W.showView("scm"), "Ctrl+Shift+G");
  W.command("git.refresh", "Git: refresh", refresh);
  W.command("scm.aiMessage", "Git: write commit message with Claude", () => {
    W.showView("scm");
    setTimeout(aiMessage, 50);
  }, "Ctrl+Alt+M");
  W.command("git.pull", "Git: pull", () => sync("pull"));
  W.command("git.push", "Git: push", () => sync("push"));
  W.command("git.checkout", "Git: switch branch…", checkout);
  W.command("git.commit", "Git: commit", () => {
    W.showView("scm");
    setTimeout(() => $(".scm-msg")?.focus(), 50);
  }, "Ctrl+Shift+Enter");
  W.command("git.commitPush", "Git: commit and push", () => {
    W.showView("scm");
    setTimeout(() => commitPush(), 50);
  });
  W.on("folder", () => {
    log = null;
    commitOpen.clear();
    refresh();
  });
  W.on("file:saved", refresh);
  W.onMsg("term.history", (m) => /^\s*(git|gh)\b/.test(m.entry?.cmd || "") && (refresh(), refreshDiffTabs(), (log = null)));
  W.on("ready", refresh);
  W.on("icons", () => root && paint());
  W.on("tab", () => {
    markActive(true);
    pollDiff();
  });
  window.addEventListener("focus", () => {
    refresh();
    pollDiff();
  });
  setInterval(pollDiff, DIFF_POLL_MS);
  setInterval(() => document.visibilityState === "visible" && refresh(), 15000);
})();
