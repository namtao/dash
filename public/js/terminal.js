"use strict";
// Terminal: xterm.js nối với PTY trên server qua WebSocket. Mỗi "nhóm" là một tab trong danh sách terminal
// bên phải panel, chứa một hoặc nhiều pane chia ngang/dọc (giống WezTerm). PTY vẫn chạy khi tải lại trang.
(() => {
  const panes = new Map(); // termId -> pane
  let groups = store.get("termGroups", []); // [{ id, dir: "row"|"column", panes: [termId] }]
  let activeGroup = store.get("termActive", null);
  let focused = null; // termId đang focus
  let root = null;
  let gseq = Date.now();
  const saveGroups = () => {
    store.set("termGroups", groups);
    store.set("termActive", activeGroup);
  };

  // Bảng màu One Dark Pro Darker (giống theme phổ biến của WezTerm / VS Code)
  const THEME_DARK = {
    background: "#23272e", foreground: "#abb2bf", cursor: "#528bff", cursorAccent: "#23272e", selectionBackground: "#3e4451",
    black: "#3f4451", red: "#e06c75", green: "#98c379", yellow: "#e5c07b", blue: "#61afef", magenta: "#c678dd", cyan: "#56b6c2", white: "#abb2bf",
    brightBlack: "#4f5666", brightRed: "#e06c75", brightGreen: "#98c379", brightYellow: "#e5c07b", brightBlue: "#61afef", brightMagenta: "#c678dd", brightCyan: "#56b6c2", brightWhite: "#ffffff",
  };
  const THEME_LIGHT = {
    background: "#fafafa", foreground: "#383a42", cursor: "#526fff", cursorAccent: "#fafafa", selectionBackground: "#d7dae0",
    black: "#383a42", red: "#e45649", green: "#50a14f", yellow: "#c18401", blue: "#4078f2", magenta: "#a626a4", cyan: "#0184bc", white: "#a0a1a7",
    brightBlack: "#696c77", brightRed: "#e45649", brightGreen: "#50a14f", brightYellow: "#c18401", brightBlue: "#4078f2", brightMagenta: "#a626a4", brightCyan: "#0184bc", brightWhite: "#ffffff",
  };
  // Liquid glass: nền terminal trong suốt để thấy lớp kính của panel
  const termTheme = () => {
    const t = W.isDark() ? THEME_DARK : THEME_LIGHT;
    return W.isGlass() ? { ...t, background: "#00000000" } : t;
  };

  // Mẫu lệnh nguy hiểm khi dán (học từ smart paste của WezTerm)
  const DANGER = [/rm\s+-rf/i, /sudo\s+rm/i, /\bmkfs/i, /\bdd\s+if=/i, /\bshutdown\b/i, /\breboot\b/i, /docker\s+compose\s+down\s+-v/i, /docker\s+system\s+prune/i, /git\s+reset\s+--hard/i, /git\s+push\s+[^\n]*--force/i, /:\(\)\s*\{\s*:\|:&\s*\};:/];

  function options() {
    const ws = W.ws();
    return {
      fontFamily: ws.fontFamily,
      fontSize: ws.fontSize,
      lineHeight: ws.lineHeight,
      cursorStyle: ws.cursorStyle,
      cursorBlink: ws.cursorBlink,
      scrollback: ws.scrollback,
      theme: termTheme(),
      // phải bật trước khi open() và không đổi được sau đó, nên bật luôn để bật / tắt liquid glass không cần mở lại terminal
      allowTransparency: true,
      allowProposedApi: true,
      macOptionIsMeta: true,
      rightClickSelectsWord: false,
      drawBoldTextInBrightColors: false,
      minimumContrastRatio: 1,
    };
  }

  // Ô dán dự phòng: trên điện thoại nhấn giữ vào terminal không hiện menu Dán vì xterm vẽ bằng canvas
  function pasteBox() {
    return new Promise((resolve) => {
      const m = openModal(
        "Paste into terminal",
        `<form id="term-paste"><label class="field full"><span>Long press the box and choose Paste</span><textarea name="v" class="mono" rows="5" autocapitalize="off" autocorrect="off" spellcheck="false"></textarea></label></form>`,
        `<button class="btn" data-action="close-modal">Cancel</button><button class="btn primary" form="term-paste">Paste</button>`
      );
      const input = $("textarea", m);
      input.focus();
      let result = "";
      $("#term-paste", m).onsubmit = (e) => {
        e.preventDefault();
        result = input.value;
        closeModal();
      };
      m.addEventListener("close", () => resolve(result), { once: true });
    });
  }

  // Chép chữ vào clipboard. navigator.clipboard chỉ có trên https / localhost; mở qua http (LAN, Tailscale) thì dùng
  // execCommand ngay trong lần chạm; không được nữa thì mở ô có sẵn chữ để tự chép bằng menu của hệ điều hành.
  function copyText(text) {
    if (!text) return;
    const box = () => {
      const m = openModal(
        "Copy from terminal",
        `<label class="field full"><span>Long press the text and choose Copy</span><textarea class="mono" rows="8" readonly autocapitalize="off" autocorrect="off" spellcheck="false"></textarea></label>`,
        `<button class="btn" data-action="close-modal">Done</button>`
      );
      const ta = $("textarea", m);
      ta.value = text;
      ta.focus();
      ta.setSelectionRange(0, text.length);
    };
    const done = () => toast("Copied", "ok", 1200);
    if (navigator.clipboard?.writeText && window.isSecureContext) return navigator.clipboard.writeText(text).then(done, box);
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px";
    document.body.append(ta);
    ta.focus({ preventScroll: true });
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {}
    ta.remove();
    ok ? done() : box();
  }

  function loadWebgl(term) {
    try {
      const gl = new WebglAddon.WebglAddon();
      gl.onContextLoss(() => gl.dispose());
      term.loadAddon(gl);
    } catch {}
  }

  class Pane {
    constructor(info) {
      this.id = info.id;
      this.info = info;
      this.el = document.createElement("div");
      this.el.className = "term-pane";
      this.el.dataset.term = info.id;
      this.el.innerHTML = `<div class="term-search hidden"><input placeholder="Find in terminal" /><button class="icon" data-dir="-1" title="Previous (Shift+Enter)">↑</button><button class="icon" data-dir="1" title="Next (Enter)">↓</button><button class="icon" data-close title="Close (Esc)">✕</button></div><div class="term-host"></div>`;
      this.term = new Terminal(options());
      this.fit = new FitAddon.FitAddon();
      this.search = new SearchAddon.SearchAddon();
      this.term.loadAddon(this.fit);
      this.term.loadAddon(this.search);
      this.term.loadAddon(new WebLinksAddon.WebLinksAddon((e, uri) => window.open(uri, "_blank", "noopener")));
      try {
        this.term.loadAddon(new Unicode11Addon.Unicode11Addon());
        this.term.unicode.activeVersion = "11";
      } catch {}
      this.opened = false;
      this.term.onData((d) => W.send({ t: "term.input", id: this.id, data: applyMods(d) }));
      this.term.onSelectionChange(() => {
        if (W.ws().copyOnSelect && this.term.hasSelection()) navigator.clipboard?.writeText(this.term.getSelection()).catch(() => {});
      });
      this.term.attachCustomKeyEventHandler((e) => this.keys(e));
      this.term.textarea?.addEventListener("focus", () => setFocus(this.id));
      this.el.addEventListener("mousedown", () => setFocus(this.id));
      this.el.addEventListener("contextmenu", (e) => this.contextMenu(e));
      this.bindSearch();
      this.ro = new ResizeObserver(() => this.resize());
    }

    open(container) {
      container.append(this.el);
      if (!this.opened) {
        this.term.open($(".term-host", this.el));
        loadWebgl(this.term);
        this.opened = true;
        this.bindTouchScroll();
        if (W.touch()) this.bindMobileInput();
        this.ro.observe(this.el);
        W.send({ t: "term.attach", id: this.id });
      }
      this.resize();
    }

    // xterm 6 không gắn cử chỉ chạm cho vùng cuộn nên vuốt trên điện thoại không cuộn được: tự đổi vuốt thành cuộn dòng,
    // có quán tính khi hất tay. Ứng dụng bắt chuột (Claude Code, vim…) hoặc màn hình phụ (less) thì giả lập con lăn
    // để xterm gửi đúng mã con lăn / phím mũi tên như khi lăn chuột trên máy tính.
    bindTouchScroll() {
      const host = $(".term-host", this.el);
      let lastX = 0, lastY = 0, lastT = 0, acc = 0, vel = 0, moved = false, raf = 0;
      const lineH = () => ($(".xterm-screen", this.el)?.offsetHeight || 0) / this.term.rows || 16;
      const scrollPx = (dy) => {
        acc += dy;
        const n = Math.trunc(acc / lineH());
        if (!n) return;
        acc -= n * lineH();
        if (this.term.buffer.active.type === "normal" && this.term.modes.mouseTrackingMode === "none") return this.term.scrollLines(n);
        const screen = $(".xterm-screen", this.el);
        for (let i = 0; i < Math.abs(n); i++)
          screen?.dispatchEvent(new WheelEvent("wheel", { deltaY: Math.sign(n), deltaMode: WheelEvent.DOM_DELTA_LINE, clientX: lastX, clientY: lastY, bubbles: true, cancelable: true }));
      };
      let anchor = null; // ô bắt đầu bôi đen (chế độ Sel)
      host.addEventListener("touchstart", (e) => {
        cancelAnimationFrame(raf);
        if (e.touches.length !== 1) return;
        lastX = e.touches[0].clientX;
        lastY = e.touches[0].clientY;
        lastT = e.timeStamp;
        acc = vel = 0;
        moved = false;
        anchor = selecting ? this.cellAt(lastX, lastY) : null;
      }, { passive: true });
      host.addEventListener("touchmove", (e) => {
        if (e.touches.length !== 1) return;
        // chế độ Sel: kéo là bôi đen (ra ngoài mép trên / dưới thì cuộn theo), không cuộn
        if (anchor) {
          e.preventDefault();
          moved = true;
          const cur = this.cellAt(e.touches[0].clientX, e.touches[0].clientY);
          if (cur.edge && this.term.buffer.active.type === "normal") this.term.scrollLines(cur.edge);
          this.selectRange(anchor, cur);
          return;
        }
        const y = e.touches[0].clientY, dy = lastY - y;
        if (!moved && Math.abs(dy) < 6) return;
        moved = true;
        e.preventDefault();
        vel = dy / Math.max(1, e.timeStamp - lastT);
        lastY = y;
        lastT = e.timeStamp;
        scrollPx(dy);
      }, { passive: false });
      host.addEventListener("touchend", (e) => {
        if (anchor) {
          // chặn chuột giả lập sau khi chạm (xterm sẽ xoá vùng chọn / gửi click cho ứng dụng) và không bật bàn phím
          e.preventDefault();
          if (!moved) this.selectWord(anchor);
          anchor = null;
          return;
        }
        if (!moved || Math.abs(vel) < 0.3) return;
        let t = performance.now();
        const step = (now) => {
          scrollPx(vel * (now - t));
          t = now;
          vel *= 0.95;
          if (Math.abs(vel) > 0.05) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      });
    }

    // ô (cột, dòng trong buffer) dưới điểm chạm; edge = -1 / 1 khi ra ngoài mép trên / dưới
    cellAt(x, y) {
      const r = $(".xterm-screen", this.el).getBoundingClientRect();
      const { cols, rows } = this.term;
      const buf = this.term.buffer.active;
      const vr = Math.floor((y - r.top) / (r.height / rows || 1));
      const col = Math.min(cols - 1, Math.max(0, Math.floor((x - r.left) / (r.width / cols || 1))));
      const row = Math.min(buf.length - 1, Math.max(0, buf.viewportY + Math.min(rows - 1, Math.max(0, vr))));
      return { col, row, edge: vr < 0 ? -1 : vr >= rows ? 1 : 0 };
    }

    selectRange(a, b) {
      const cols = this.term.cols;
      let s = a.row * cols + a.col;
      let e = b.row * cols + b.col;
      if (s > e) [s, e] = [e, s];
      this.term.select(s % cols, Math.floor(s / cols), e - s + 1);
    }

    // chạm một lần trong chế độ Sel: chọn cả "từ" (chuỗi không có khoảng trắng: đường dẫn, URL, mã lỗi…)
    selectWord(p) {
      const line = this.term.buffer.active.getLine(p.row)?.translateToString(false) || "";
      const word = (c) => Boolean(c) && !/\s/.test(c);
      if (!word(line[p.col])) return this.term.clearSelection();
      let s = p.col;
      let e = p.col;
      while (s > 0 && word(line[s - 1])) s--;
      while (e < line.length - 1 && word(line[e + 1])) e++;
      this.term.select(s, p.row, e - s + 1);
    }

    resize() {
      if (!this.opened || !this.el.offsetWidth || !this.el.offsetHeight) return;
      try {
        this.fit.fit();
      } catch {}
      const { cols, rows } = this.term;
      if (cols !== this.cols || rows !== this.rows) {
        this.cols = cols;
        this.rows = rows;
        W.send({ t: "term.resize", id: this.id, cols, rows });
      }
    }

    // Phím đặc biệt kiểu WezTerm: Ctrl+Backspace xoá từ, Ctrl+Shift+C copy, Ctrl+Shift+V dán
    // Bàn phím điện thoại (Telex / VNI của iPhone, Gboard…) sửa chữ vừa gõ ngay trong ô nhập: "a" rồi "a" là xoá "a", chèn "â".
    // xterm chặn chữ không cho vào ô nhập nên bàn phím không có gì để sửa và tiếng Việt hỏng. Trên máy cảm ứng để chữ vào ô
    // nhập, so ô nhập với phần đã gửi rồi gửi phần khác (xoá lùi + chữ mới), kể cả lúc đang ghép chữ (composition).
    bindMobileInput() {
      const ta = this.term.textarea;
      if (!ta) return;
      let sent = "";
      const reset = () => {
        sent = "";
        ta.value = "";
      };
      const sync = () => {
        const v = ta.value;
        let i = 0;
        while (i < v.length && i < sent.length && v[i] === sent[i]) i++;
        if (i && /[\ud800-\udbff]/.test(sent[i - 1])) i--;
        const del = [...sent.slice(i)].length, add = v.slice(i).replace(/\r?\n/g, "\r");
        sent = v;
        if (!del && !add) return;
        const modded = mods.ctrl || mods.alt;
        W.send({ t: "term.input", id: this.id, data: "\x7f".repeat(del) + (add.length === 1 ? applyMods(add) : add) });
        if (modded || add.includes("\r")) reset();
      };
      // chặn ở pha capture để CompositionHelper và bộ nhận input của xterm không gửi trùng
      const own = (e) => e.target === ta && (e.stopPropagation(), true);
      for (const t of ["compositionstart", "compositionupdate"]) this.term.element.addEventListener(t, own, true);
      this.term.element.addEventListener("compositionend", (e) => own(e) && setTimeout(sync), true);
      this.term.element.addEventListener("input", (e) => own(e) && sync(), true);
      // xterm xoá ô nhập khi mất focus / dán
      for (const t of ["focus", "blur", "paste"]) ta.addEventListener(t, () => setTimeout(reset));
      this.imeReset = reset;
      this.imeKey = (e) => {
        if (e.isComposing || e.keyCode === 229) return false;
        if (e.ctrlKey || e.metaKey || e.altKey) return reset();
        if ([...e.key].length === 1 || (e.key === "Backspace" && sent)) return false;
        if (e.type === "keydown") reset();
      };
      reset();
    }

    keys(e) {
      const ime = this.imeKey?.(e);
      if (ime !== undefined) return ime;
      if (e.type !== "keydown") return true;
      if (e.ctrlKey && e.shiftKey && e.code === "KeyC") {
        if (this.term.hasSelection()) navigator.clipboard?.writeText(this.term.getSelection());
        e.preventDefault();
        return false;
      }
      if (e.ctrlKey && e.shiftKey && e.code === "KeyV") {
        e.preventDefault();
        this.pasteClipboard();
        return false;
      }
      if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "Backspace") {
        W.send({ t: "term.input", id: this.id, data: "\x17" });
        return false;
      }
      if (e.ctrlKey && e.shiftKey && e.key === "Backspace") {
        W.send({ t: "term.input", id: this.id, data: "\x15" });
        return false;
      }
      if (e.ctrlKey && !e.shiftKey && e.key === "Delete") {
        W.send({ t: "term.input", id: this.id, data: "\x1bd" });
        return false;
      }
      return true;
    }

    async pasteClipboard() {
      let text = null;
      try {
        text = await navigator.clipboard.readText();
      } catch {}
      // trình duyệt không cho đọc clipboard (Safari iOS, chưa cấp quyền…): mở ô để tự dán bằng menu của hệ điều hành
      if (text == null) text = await pasteBox();
      this.paste(text);
    }

    async paste(text) {
      if (!text) return;
      if (W.ws().confirmDangerousPaste && DANGER.some((re) => re.test(text)) && !(await confirmDialog("This paste looks dangerous. Paste it anyway?", { title: "Dangerous paste", ok: "Paste", danger: true, detail: text.slice(0, 500) }))) return;
      this.term.paste(text);
      this.term.focus();
    }

    contextMenu(e) {
      if (W.ws().rightClickPaste && !e.shiftKey) {
        e.preventDefault();
        if (this.term.hasSelection()) {
          copyText(this.term.getSelection());
          this.term.clearSelection();
        } else this.pasteClipboard();
        return;
      }
      W.menu(e, [
        { label: "Copy", run: () => copyText(this.term.getSelection()), disabled: !this.term.hasSelection() },
        { label: "Paste", run: () => this.pasteClipboard() },
        { sep: true },
        { label: "Find…", run: () => this.showSearch(), key: W.keyFor("terminal.search") },
        { label: "Clear", run: () => this.term.clear() },
        { label: "Split right", run: () => split("row") },
        { label: "Split down", run: () => split("column") },
        ...sshItems(this.info),
        { sep: true },
        { label: "Kill terminal", danger: true, run: () => killTerm(this.id) },
      ]);
    }

    bindSearch() {
      const box = $(".term-search", this.el);
      const input = $("input", box);
      const opts = { decorations: { matchOverviewRuler: "#e5c07b", activeMatchColorOverviewRuler: "#61afef", matchBackground: "#e5c07b55", activeMatchBackground: "#61afef88" } };
      const go = (dir) => (dir < 0 ? this.search.findPrevious(input.value, opts) : this.search.findNext(input.value, opts));
      input.addEventListener("input", () => go(1));
      input.addEventListener("keydown", (e) => {
        if (e.key === "Enter") go(e.shiftKey ? -1 : 1);
        if (e.key === "Escape") this.hideSearch();
        e.stopPropagation();
      });
      box.addEventListener("click", (e) => {
        const b = e.target.closest("button");
        if (!b) return;
        if (b.dataset.close != null) this.hideSearch();
        else go(Number(b.dataset.dir));
      });
    }
    showSearch() {
      const box = $(".term-search", this.el);
      box.classList.remove("hidden");
      const input = $("input", box);
      if (this.term.hasSelection()) input.value = this.term.getSelection();
      input.focus();
      input.select();
    }
    hideSearch() {
      $(".term-search", this.el).classList.add("hidden");
      this.search.clearDecorations();
      this.term.focus();
    }

    applyOptions() {
      const o = options();
      for (const k of ["fontFamily", "fontSize", "lineHeight", "cursorStyle", "cursorBlink", "scrollback", "theme"]) this.term.options[k] = o[k];
      this.resize();
    }

    dispose() {
      this.ro.disconnect();
      W.send({ t: "term.detach", id: this.id });
      this.term.dispose();
      this.el.remove();
    }
  }

  // Terminal SSH: mở thư mục trên máy đó trong Explorer, chuyển tiếp cổng qua máy đó
  const sshItems = (info) =>
    info.sshId && W.ssh
      ? [
          { sep: true },
          { label: "Open remote folder in Explorer…", run: () => W.ssh.openFolder(info.sshId) },
          { label: "Port forwarding…", run: () => W.ssh.forward(info.sshId) },
        ]
      : [];

  // ---------- nhóm / pane ----------
  const groupOf = (termId) => groups.find((g) => g.panes.includes(termId));
  const titleOf = (p) => p?.info.title || "terminal";

  function setFocus(id) {
    if (focused === id) return;
    focused = id;
    const g = groupOf(id);
    if (g && activeGroup !== g.id) {
      activeGroup = g.id;
      paint();
    }
    $$(".term-pane", root).forEach((el) => el.classList.toggle("focused", el.dataset.term === id));
    paintList();
    saveGroups();
  }

  function ensurePane(info) {
    let p = panes.get(info.id);
    if (!p) {
      p = new Pane(info);
      panes.set(info.id, p);
    } else p.info = { ...p.info, ...info };
    return p;
  }

  // Số cột/dòng thật của ô terminal sắp mở, đo bằng một xterm ẩn cùng cỡ. PTY phải đúng cỡ ngay từ đầu: shell (zsh có
  // prompt bên phải) vẽ lại prompt mỗi khi bề ngang đổi và để lại các dòng prompt thừa, cả dấu % của PROMPT_SP
  function measureSize(inGroup, splitDir) {
    const area = root && $(".term-area", root);
    let w = area?.clientWidth || 0, h = area?.clientHeight || 0;
    if (!w || !h) return { cols: 120, rows: 30 };
    if (inGroup) {
      const n = inGroup.panes.length + 1;
      if ((splitDir || inGroup.dir) === "column") h = (h - (n - 1)) / n;
      else w = (w - (n - 1)) / n;
    }
    const el = document.createElement("div");
    el.className = "term-pane";
    el.style.cssText = `position: fixed; left: 0; top: 0; visibility: hidden; box-sizing: border-box; width: ${w}px; height: ${h}px`;
    el.innerHTML = `<div class="term-host"></div>`;
    document.body.append(el);
    const t = new Terminal(options()), fit = new FitAddon.FitAddon();
    try {
      t.loadAddon(fit);
      t.open(el.firstChild);
      loadWebgl(t); // WebGL làm tròn bề rộng ô theo điểm ảnh: đo cùng renderer với terminal thật
      const d = fit.proposeDimensions();
      if (d?.cols > 0 && d?.rows > 0) return { cols: d.cols, rows: d.rows };
    } catch {
    } finally {
      t.dispose();
      el.remove();
    }
    return { cols: 120, rows: 30 };
  }

  async function create(opts = {}, { splitDir, inGroup } = {}) {
    let info;
    try {
      W.showPanel("terminal");
      const size = measureSize(inGroup, splitDir);
      info = await api("POST", "/api/terminals", { cwd: opts.cwd || W.folder, ssh: opts.ssh, ...size, ws: W.wsId });
    } catch (e) {
      return toast(e.message, "error");
    }
    ensurePane(info);
    if (inGroup) {
      inGroup.panes.push(info.id);
      inGroup.dir = splitDir || inGroup.dir || "row";
    } else {
      const g = { id: `g${++gseq}`, dir: "row", panes: [info.id] };
      groups.push(g);
      activeGroup = g.id;
    }
    focused = info.id;
    saveGroups();
    updateStatus();
    W.showPanel("terminal");
    paint();
    setTimeout(() => panes.get(info.id)?.term.focus(), 30);
    return info;
  }

  function split(dir) {
    const g = groups.find((x) => x.id === activeGroup);
    if (!g) return create();
    const cur = panes.get(focused);
    return create({ cwd: cur?.info.cwd || W.folder }, { splitDir: dir, inGroup: g });
  }

  async function killTerm(id) {
    await api("DELETE", `/api/terminals/${id}`).catch(() => {});
    removePane(id);
  }

  function removePane(id) {
    const p = panes.get(id);
    if (p) {
      p.dispose();
      panes.delete(id);
    }
    for (const g of groups) g.panes = g.panes.filter((x) => x !== id);
    const idx = groups.findIndex((g) => !g.panes.length);
    if (idx >= 0) {
      groups.splice(idx, 1);
      if (!groups.some((g) => g.id === activeGroup)) activeGroup = groups[Math.min(idx, groups.length - 1)]?.id || null;
    }
    if (focused === id) focused = groups.find((g) => g.id === activeGroup)?.panes[0] || null;
    saveGroups();
    paint();
    updateStatus();
    if (focused) panes.get(focused)?.term.focus();
  }

  function paint() {
    if (!root) return;
    const area = $(".term-area", root);
    const g = groups.find((x) => x.id === activeGroup) || groups[0];
    if (g) activeGroup = g.id;
    // Giữ nguyên phần tử pane (không tạo lại xterm), chỉ sắp xếp lại
    for (const p of panes.values()) if (!g?.panes.includes(p.id)) p.el.remove();
    area.innerHTML = "";
    if (!g) {
      area.innerHTML = `<div class="term-empty"><p>No terminal open.</p><button class="btn primary" data-cmd="terminal.new">New terminal</button> <button class="btn" data-cmd="terminal.ssh">Connect SSH…</button><p class="faint">${esc(W.keyFor("terminal.new"))} new · ${esc(W.keyFor("terminal.splitRight"))} split · ${esc(W.keyFor("terminal.ssh"))} SSH</p></div>`;
    } else {
      const wrap = document.createElement("div");
      wrap.className = `term-group ${g.dir}`;
      area.append(wrap);
      g.panes.forEach((id, i) => {
        if (i) {
          const s = document.createElement("div");
          s.className = `term-sash ${g.dir}`;
          wrap.append(s);
        }
        const p = panes.get(id);
        if (p) {
          p.el.style.flex = "1 1 0"; // đặt trước khi open() đo cỡ, không thì PTY nhận cỡ tạm 80 cột
          p.open(wrap);
          p.el.classList.toggle("focused", id === focused);
        }
      });
    }
    paintList();
    requestAnimationFrame(() => g?.panes.forEach((id) => panes.get(id)?.resize()));
  }

  // Tên ngắn của env Python: conda lấy tên env, venv tên chung (.venv, venv, env) kèm thư mục cha
  function envName(prefix) {
    const parts = prefix.replace(/\/+$/, "").split("/");
    const base = parts.pop();
    const parent = parts.pop() || "";
    return parent !== "envs" && [".venv", "venv", "env", ".env"].includes(base) ? `${parent}/${base}` : base;
  }

  function paintList() {
    if (!root) return;
    const list = $(".term-list", root);
    list.innerHTML = groups
      .map((g, i) => {
        const items = g.panes.map((id) => panes.get(id)).filter(Boolean);
        return `<div class="tl-group ${g.id === activeGroup ? "active" : ""}" data-group="${g.id}">
          ${items
            .map(
              (p, j) => `<div class="tl-item ${p.id === focused ? "focused" : ""} ${p.info.exited ? "exited" : ""}" data-tl="${p.id}" title="${esc(p.info.cwd || "")}${p.info.pyenv ? `\nPython env: ${esc(p.info.pyenv)}` : ""}">
              <span class="tl-icon">${j ? "├" : p.info.kind === "ssh" ? "⇄" : "›"}</span><span class="tl-title">${esc(titleOf(p))}</span>${p.info.pyenv ? `<span class="tl-env">${esc(envName(p.info.pyenv))}</span>` : ""}${i < 8 && !j ? `<span class="tl-key">${i + 1}</span>` : ""}
              <button class="icon tl-kill" data-kill="${p.id}" title="Kill">✕</button></div>`
            )
            .join("")}</div>`;
      })
      .join("") + `<button class="icon tl-new" data-cmd="terminal.new" title="New terminal">＋</button>`; // chỉ hiện trên điện thoại
  }

  // ---------- phím phụ cho điện thoại (như Termux): bàn phím ảo thiếu Esc, Tab, Ctrl, mũi tên… ----------
  // Ctrl / Alt bấm một lần là áp cho phím kế tiếp (gõ từ bàn phím ảo hay từ thanh này); bấm lại để bỏ.
  const mods = { ctrl: false, alt: false };
  // Sel bật: kéo một ngón trên terminal là bôi đen thay vì cuộn, chạm là chọn một từ; Copy chép vùng đã chọn rồi tắt Sel
  let selecting = false;
  const KEY_ROWS = [
    ["esc", "/", "-", "|", "~", "home", "up", "end", "pgup", "copy", "paste"],
    ["tab", "ctrl", "alt", "^c", "sel", "left", "down", "right", "pgdn", "enter"],
  ];
  const KEY_LABEL = { copy: "Copy", sel: "Sel", paste: "Paste", esc: "Esc", tab: "Tab", ctrl: "Ctrl", alt: "Alt", "^c": "^C", home: "Home", end: "End", pgup: "PgUp", pgdn: "PgDn", up: "↑", down: "↓", left: "←", right: "→", enter: "⏎" };
  const ARROW = { up: "A", down: "B", right: "C", left: "D", home: "H", end: "F" };
  const keysWanted = () => store.get("termKeys", matchMedia("(pointer: coarse)").matches);

  function paintMods() {
    if (!root) return;
    for (const b of $$(".term-keys [data-key=ctrl], .term-keys [data-key=alt]", root)) b.classList.toggle("on", mods[b.dataset.key]);
    $(".term-keys [data-key=sel]", root)?.classList.toggle("on", selecting);
  }
  const clearMods = () => {
    mods.ctrl = mods.alt = false;
    paintMods();
  };
  function applyMods(d) {
    if (!mods.ctrl && !mods.alt) return d;
    let out = d;
    if (mods.ctrl && d.length === 1) {
      const c = d.toUpperCase().charCodeAt(0);
      if (c >= 64 && c <= 95) out = String.fromCharCode(c - 64);
      else if (d === " ") out = "\x00";
      else if (d === "?") out = "\x7f";
    }
    if (mods.alt) out = `\x1b${out}`;
    clearMods();
    return out;
  }
  function keySeq(k, pane) {
    if (ARROW[k]) {
      const m = (mods.ctrl ? 4 : 0) + (mods.alt ? 2 : 0);
      const app = pane.term.modes?.applicationCursorKeysMode;
      clearMods();
      return m ? `\x1b[1;${m + 1}${ARROW[k]}` : `${app ? "\x1bO" : "\x1b["}${ARROW[k]}`;
    }
    const raw = { esc: "\x1b", tab: "\t", enter: "\r", "^c": "\x03", pgup: "\x1b[5~", pgdn: "\x1b[6~" }[k];
    if (raw) {
      clearMods();
      return raw;
    }
    return applyMods(k);
  }
  function pressKey(k) {
    const pane = panes.get(focused);
    if (!pane) return;
    // đọc clipboard phải gọi ngay trong lần chạm thì Safari iOS mới cho
    if (k === "paste") return pane.pasteClipboard();
    if (k === "sel") {
      selecting = !selecting;
      if (selecting) toast("Drag to select, tap a word, then Copy", "ok", 2200);
      return paintMods();
    }
    if (k === "copy") {
      // vùng chọn có thể nằm ở terminal chia đôi bên cạnh (chạm trong chế độ Sel không chuyển focus)
      const src = pane.term.hasSelection() ? pane : [...panes.values()].find((p) => p.term.hasSelection());
      if (!src) return toast("Nothing selected. Turn on Sel and drag over the text.", "error");
      copyText(src.term.getSelection());
      src.term.clearSelection();
      selecting = false;
      return paintMods();
    }
    if (k === "ctrl" || k === "alt") {
      mods[k] = !mods[k];
      paintMods();
    } else {
      W.send({ t: "term.input", id: pane.id, data: keySeq(k, pane) });
      pane.imeReset?.();
    }
    // giữ bàn phím ảo mở và con trỏ ở terminal
    if (document.activeElement !== pane.term.textarea) pane.term.focus();
  }
  function paintKeys() {
    const bar = root && $(".term-keys", root);
    if (!bar) return;
    bar.classList.toggle("hidden", !keysWanted());
    for (const p of panes.values()) p.resize();
  }

  function mount(el) {
    root = el;
    el.innerHTML = `<div class="term-root"><div class="term-wrap"><div class="term-area"></div><div class="term-list"></div></div>
      <div class="term-keys hidden">${KEY_ROWS.map((r) => `<div class="term-keys-row">${r.map((k) => `<button type="button" data-key="${esc(k)}" tabindex="-1">${esc(KEY_LABEL[k] || k)}</button>`).join("")}</div>`).join("")}</div></div>`;
    const bar = $(".term-keys", el);
    // mousedown không lấy focus của terminal để bàn phím ảo không bị đóng
    bar.addEventListener("mousedown", (e) => e.preventDefault());
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-key]");
      if (b) pressKey(b.dataset.key);
    });
    paintKeys();
    $(".term-list", el).addEventListener("click", (e) => {
      const kill = e.target.closest("[data-kill]");
      if (kill) return killTerm(kill.dataset.kill);
      const it = e.target.closest("[data-tl]");
      if (it) {
        const g = groupOf(it.dataset.tl);
        activeGroup = g?.id;
        focused = it.dataset.tl;
        saveGroups();
        paint();
        panes.get(focused)?.term.focus();
      }
    });
    $(".term-list", el).addEventListener("dblclick", (e) => {
      const it = e.target.closest("[data-tl]");
      if (it) rename(it.dataset.tl);
    });
    $(".term-list", el).addEventListener("contextmenu", (e) => {
      const it = e.target.closest("[data-tl]");
      if (!it) return;
      const id = it.dataset.tl;
      W.menu(e, [
        { label: "Rename…", run: () => rename(id) },
        { label: "Split right", run: () => { focused = id; split("row"); } },
        { label: "Split down", run: () => { focused = id; split("column"); } },
        { label: "Move to its own tab", run: () => unsplit(id) },
        ...sshItems(panes.get(id)?.info || {}),
        { sep: true },
        { label: "Kill terminal", danger: true, run: () => killTerm(id) },
      ]);
    });
    reconcile();
  }

  function unsplit(id) {
    const g = groupOf(id);
    if (!g || g.panes.length < 2) return;
    g.panes = g.panes.filter((x) => x !== id);
    const ng = { id: `g${++gseq}`, dir: "row", panes: [id] };
    groups.splice(groups.indexOf(g) + 1, 0, ng);
    activeGroup = ng.id;
    saveGroups();
    paint();
  }

  async function rename(id) {
    const p = panes.get(id);
    const title = await W.prompt("Rename terminal", titleOf(p), { mono: false });
    if (title == null) return;
    await api("PUT", `/api/terminals/${id}`, { title }).catch((e) => toast(e.message, "error"));
  }

  // Khớp danh sách nhóm đã lưu với terminal đang sống trên server
  async function reconcile() {
    let list = [];
    try {
      list = await api("GET", `/api/terminals?ws=${encodeURIComponent(W.wsId)}`);
    } catch {}
    const alive = new Set(list.map((t) => t.id));
    for (const t of list) ensurePane(t);
    for (const g of groups) g.panes = g.panes.filter((id) => alive.has(id));
    groups = groups.filter((g) => g.panes.length);
    for (const t of list) if (!groupOf(t.id)) groups.push({ id: `g${++gseq}`, dir: "row", panes: [t.id] });
    for (const [id, p] of panes) if (!alive.has(id)) (p.dispose(), panes.delete(id));
    if (!groups.some((g) => g.id === activeGroup)) activeGroup = groups[0]?.id || null;
    saveGroups();
    paint();
    updateStatus();
  }

  function focusDir(delta) {
    const g = groups.find((x) => x.id === activeGroup);
    if (!g) return;
    const i = g.panes.indexOf(focused);
    const next = g.panes[(i + delta + g.panes.length) % g.panes.length];
    panes.get(next)?.term.focus();
  }

  function cycleGroup(delta) {
    if (!groups.length) return;
    const i = groups.findIndex((g) => g.id === activeGroup);
    const g = groups[(i + delta + groups.length) % groups.length];
    activeGroup = g.id;
    focused = g.panes[0];
    saveGroups();
    paint();
    panes.get(focused)?.term.focus();
  }

  function gotoGroup(n) {
    const g = groups[n];
    if (!g) return;
    W.showPanel("terminal");
    activeGroup = g.id;
    focused = g.panes[0];
    saveGroups();
    paint();
    panes.get(focused)?.term.focus();
  }

  async function setFontSize(size) {
    size = Math.min(32, Math.max(8, size));
    S.config.workspace.fontSize = size;
    for (const p of panes.values()) p.applyOptions();
    clearTimeout(setFontSize.t);
    setFontSize.t = setTimeout(() => api("PUT", "/api/workspace", { fontSize: size }).catch(() => {}), 600);
  }

  async function pickSsh() {
    const list = S.config?.ssh || [];
    if (!list.length) {
      toast("No SSH profiles yet. Add them in the SSH view.", "info", 5000);
      return W.showView("ssh");
    }
    const id = await W.quickPick(
      list.map((p) => ({ label: `[${sshTag(p)}]  ${p.label}`, detail: `${p.user ? `${p.user}@` : ""}${p.host}${p.port !== 22 ? `:${p.port}` : ""}`, value: p.id })),
      { placeholder: "SSH connections" }
    );
    if (id) create({ ssh: id });
  }

  const sshTag = (p) => (p.user === "root" ? "ROOT" : /^(192\.168\.|10\.)/.test(p.host) ? "LAN" : /^100\./.test(p.host) ? "VPN" : /^172\./.test(p.host) ? "CLOUD" : "WAN");

  function updateStatus() {
    const n = panes.size;
    W.status("terminals", { side: "right", order: 20, html: `${W.ICON.terminal}<span>${n}</span>`, title: `${n} terminal(s) · ${W.keyFor("terminal.toggle")}`, cmd: "terminal.toggle" });
  }

  // API cho module khác (lịch sử, explorer, SSH)
  W.term = {
    create,
    focusedPane: () => panes.get(focused) || [...panes.values()][0],
    // Gõ lệnh vào terminal đang focus (tạo mới nếu chưa có); run = nhấn Enter luôn
    async insert(text, { run = false, cwd } = {}) {
      let p = panes.get(focused);
      if (!p || p.info.exited) {
        await create({ cwd });
        p = panes.get(focused);
        await new Promise((r) => setTimeout(r, 600));
      }
      if (!p) return;
      W.showPanel("terminal");
      W.send({ t: "term.input", id: p.id, data: text.replace(/\n/g, run ? "\r" : " ") + (run ? "\r" : "") });
      p.term.focus();
    },
    sshTag,
  };

  // ---------- sự kiện server ----------
  W.onMsg("term.replay", (m) => {
    const p = panes.get(m.id);
    if (!p) return;
    p.term.reset();
    p.term.write(m.data);
  });
  W.onMsg("term.data", (m) => panes.get(m.id)?.term.write(m.data));
  W.onMsg("term.created", (m) => {
    if (panes.has(m.id) || m.ws !== W.wsId) return;
    setTimeout(() => {
      if (!panes.has(m.id)) reconcile();
    }, 300);
  });
  W.onMsg("term.cwd", (m) => {
    const p = panes.get(m.id);
    if (!p) return;
    p.info.cwd = m.cwd;
    if (p.info.kind === "shell" && !p.renamed) p.info.title = W.base(m.cwd) || "/";
    paintList();
  });
  W.onMsg("term.pyenv", (m) => {
    const p = panes.get(m.id);
    if (!p) return;
    p.info.pyenv = m.pyenv;
    paintList();
  });
  W.onMsg("term.renamed", (m) => {
    const p = panes.get(m.id);
    if (!p) return;
    p.info.title = m.title;
    p.renamed = true;
    paintList();
  });
  W.onMsg("term.exit", (m) => {
    const p = panes.get(m.id);
    if (!p) return;
    p.info.exited = true;
    if (m.exitCode === 0) killTerm(m.id);
    else {
      p.term.write(`\r\n\x1b[2m[process exited with code ${m.exitCode} — press any key or Alt+W to close]\x1b[0m\r\n`);
      const sub = p.term.onKey(() => {
        sub.dispose();
        killTerm(m.id);
      });
      paintList();
    }
  });
  W.onMsg("term.closed", (m) => {
    if (panes.has(m.id)) removePane(m.id);
    updateStatus();
  });
  W.on("ws:open", () => {
    // Server khởi động lại: gắn lại các terminal còn sống
    if (root) reconcile();
    for (const p of panes.values()) if (p.opened) W.send({ t: "term.attach", id: p.id });
  });
  W.on("theme", () => panes.forEach((p) => (p.term.options.theme = termTheme())));
  W.on("config", () => panes.forEach((p) => p.applyOptions()));
  W.on("layout", () => groups.find((g) => g.id === activeGroup)?.panes.forEach((id) => panes.get(id)?.resize()));

  // ---------- đăng ký ----------
  const inTerm = () => Boolean(document.activeElement?.closest?.(".xterm"));
  W.command("terminal.toggleKeys", "Terminal: show / hide extra keys (Esc, Tab, Ctrl, arrows)", () => {
    store.set("termKeys", !keysWanted());
    paintKeys();
  }, "");
  W.registerPanel("terminal", {
    title: "Terminal",
    order: 1,
    mount,
    show(actions) {
      actions.innerHTML = `<button class="icon" data-cmd="terminal.new" title="New terminal (${esc(W.keyFor("terminal.new"))})">＋</button>
        <button class="icon" data-cmd="terminal.ssh" title="SSH (${esc(W.keyFor("terminal.ssh"))})">⇄</button>
        <button class="icon" data-cmd="terminal.splitRight" title="Split right (${esc(W.keyFor("terminal.splitRight"))})">◫</button>
        <button class="icon" data-cmd="terminal.kill" title="Kill terminal (${esc(W.keyFor("terminal.kill"))})">🗑</button>`;
      requestAnimationFrame(() => {
        groups.find((g) => g.id === activeGroup)?.panes.forEach((id) => panes.get(id)?.resize());
        if (!W.touch()) panes.get(focused)?.term.focus();
      });
    },
  });

  W.command("terminal.new", "Terminal: new terminal in current folder", () => create(), "Alt+T, Ctrl+Shift+`");
  W.command("terminal.newHere", "Terminal: new terminal in folder…", async () => {
    const dir = await W.prompt("Open terminal in folder", W.folder);
    if (dir) create({ cwd: dir.replace(/^~/, W.home) });
  });
  W.command("terminal.toggle", "Terminal: toggle / focus", () => {
    if (W.layout.showPanel && W.layout.panelTab === "terminal" && inTerm()) return W.run("layout.togglePanel");
    W.showPanel("terminal");
    if (!panes.size) create();
    else panes.get(focused)?.term.focus();
  }, "Ctrl+`");
  W.command("terminal.ssh", "Terminal: connect SSH…", () => pickSsh(), "Alt+S");
  W.command("terminal.splitRight", "Terminal: split right", () => split("row"), "Alt+Enter, Ctrl+Shift+S");
  W.command("terminal.splitDown", "Terminal: split down", () => split("column"), "Alt+Shift+Enter, Ctrl+Shift+D");
  W.command("terminal.kill", "Terminal: kill focused pane", () => focused && killTerm(focused), "Alt+W");
  W.command("terminal.next", "Terminal: next tab", () => cycleGroup(1), "Alt+Right, Ctrl+Tab");
  W.command("terminal.prev", "Terminal: previous tab", () => cycleGroup(-1), "Alt+Left, Ctrl+Shift+Tab");
  W.command("terminal.paneNext", "Terminal: focus next pane", () => focusDir(1), "Ctrl+Alt+Right, Ctrl+Alt+Down");
  W.command("terminal.panePrev", "Terminal: focus previous pane", () => focusDir(-1), "Ctrl+Alt+Left, Ctrl+Alt+Up");
  for (let i = 1; i <= 8; i++) W.command(`terminal.goto${i}`, `Terminal: go to tab ${i}`, () => gotoGroup(i - 1), `Alt+${i}`, { hidden: i > 1 });
  W.command("terminal.search", "Terminal: find", () => (panes.get(focused) || W.term.focusedPane())?.showSearch(), "Ctrl+Shift+F", { when: inTerm });
  W.command("terminal.clear", "Terminal: clear", () => panes.get(focused)?.term.clear(), "Ctrl+Shift+K", { when: inTerm });
  W.command("terminal.rename", "Terminal: rename", () => focused && rename(focused), "F2", { when: inTerm });
  W.command("terminal.fontBigger", "Terminal: bigger font", () => setFontSize(W.ws().fontSize + 1), "Ctrl+=, Ctrl+Shift+=");
  W.command("terminal.fontSmaller", "Terminal: smaller font", () => setFontSize(W.ws().fontSize - 1), "Ctrl+-");
  W.command("terminal.fontReset", "Terminal: reset font size", () => setFontSize(13), "Ctrl+0");
  W.command("terminal.scrollTop", "Terminal: scroll to top", () => panes.get(focused)?.term.scrollToTop(), "Ctrl+Home", { when: inTerm });
  W.command("terminal.scrollBottom", "Terminal: scroll to bottom", () => panes.get(focused)?.term.scrollToBottom(), "Ctrl+End", { when: inTerm });
  W.command("terminal.pageUp", "Terminal: scroll page up", () => panes.get(focused)?.term.scrollPages(-1), "Alt+PageUp, Shift+PageUp", { when: inTerm });
  W.command("terminal.pageDown", "Terminal: scroll page down", () => panes.get(focused)?.term.scrollPages(1), "Alt+PageDown, Shift+PageDown", { when: inTerm });
  W.on("ready", updateStatus);
})();
