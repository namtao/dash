"use strict";
// Giao diện điện thoại (dọc và ngang). Mỗi lúc chỉ hiện một vùng chiếm hết màn hình: Terminal, Claude hoặc vùng editor
// (các tab file đang mở, trang dự án / Home). Claude, Terminal, Files, Changes nằm trên thanh điều hướng (dưới đáy khi dọc,
// cột bên trái khi ngang); phía trên là header (về Home, tên dự án + nhánh, chạy / dừng lệnh chính, nút ⋯). Mọi chức năng khác
// (view, thư mục, Claude, Settings…) nằm trong bottom sheet mở bằng ⋯. Title bar, activity bar và status bar bị ẩn.
// Vùng đang hiện suy ra từ W.layout (showAux → Claude, showPanel → Terminal, còn lại → editor), không lưu trạng thái riêng.
(() => {
  const nav = $("#mnav");
  const sheet = $("#msheet");
  const head = $("#mhead");
  const L = W.layout;
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const IC = {
    menu: svg('<path d="M4 7h16M4 12h16M4 17h16"/>'),
    chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    split: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/>'),
    splitDown: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 12h18"/>'),
    resume: svg('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'),
    grid: svg('<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>'),
    moon: svg('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    back: svg('<path d="m15 5-7 7 7 7"/>'),
    close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
    panel: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/>'),
    cmd: svg('<path d="m7 8 4 4-4 4M13 16h4"/><rect x="3" y="3" width="18" height="18" rx="3"/>'),
    edit: svg('<path d="M4 20h4L18.5 9.5a2.1 2.1 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>'),
    more: svg('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>'),
    play: svg('<path d="M8 5.5v13l11-6.5z"/>'),
    stop: svg('<rect x="6.5" y="6.5" width="11" height="11" rx="1.5"/>'),
  };
  let claudeBadge = false;
  let ready = false;

  const mode = () => (L.showAux ? "claude" : L.showPanel ? "terminal" : "editor");
  const here = () => (S.config?.projects || []).find((p) => p.id === W.wsId);
  const isMain = () => W.wsId === "main";

  // ---------- chuyển vùng ----------
  // (go() của app.js là đổi hash của trang dự án, gọi qua window.go)
  function go(m, { create = true } = {}) {
    L.showSidebar = false;
    if (m === "claude") {
      if (!L.showAux) W.run("claude.toggle");
      else W.applyLayout();
    } else if (m === "terminal") {
      L.showAux = false;
      W.showPanel("terminal");
      if (create && !W.term.focusedPane()) W.term.create();
    } else {
      L.showAux = false;
      L.showPanel = false;
      W.applyLayout();
    }
    store.set("mobileMode", m);
    W.paintActivity();
    paintNav();
  }

  // Trang dự án (Commands, Settings…) hiện trong vùng editor
  function openPage(tab) {
    const p = here();
    if (!p) return;
    window.go(p.id, tab);
    W.openTab({ id: "dashboard", title: p.name, icon: W.ICON.home });
    go("editor");
  }
  function openHome() {
    W.openTab({ id: "dashboard", title: "Overview", icon: W.ICON.home });
    go("editor");
  }

  // ---------- thanh điều hướng ----------
  // Mục ghim: Claude, Terminal, Files, Changes (mặc định); thêm view nào cũng được, tối đa MAX_PINS. Máy cũ lưu mặc định
  // "terminal,claude" (chưa ai sửa) thì coi như chưa chọn.
  const MAX_PINS = 5;
  const DEFAULT_PINS = "claude,terminal,explorer,scm";
  const LABEL = { explorer: "Files", scm: "Changes", files: "Browse" };
  const pinnedIds = () => {
    const v = W.ws().mobileNav;
    return (!v || v === "terminal,claude" ? DEFAULT_PINS : v).split(",").filter(Boolean);
  };
  // Chưa sắp xếp (navOrder trống) thì theo thứ tự ghim, để mặc định là Claude · Terminal · Files · Changes
  function pinned() {
    const pins = pinnedIds();
    const items = W.navItems().filter((x) => pins.includes(x.id));
    return W.ws().navOrder ? items : items.sort((a, b) => pins.indexOf(a.id) - pins.indexOf(b.id));
  }

  function paintNav() {
    const items = pinned();
    // view ghim đang mở (side bar phủ lên) thì sáng mục đó; còn lại sáng vùng đang hiện bên dưới
    const over = L.showSidebar && items.some((x) => x.id === L.view) ? L.view : "";
    const act = W.active?.id;
    const lit = (id) => {
      if (id === "home") return !over && mode() === "editor" && (!act || act === "dashboard");
      if (id === "explorer") return over === id || (!over && mode() === "editor" && Boolean(act) && act !== "dashboard");
      if (id === "terminal" || id === "claude") return !over && mode() === id;
      return over === id;
    };
    const item = (id, icon, label, extra = "") =>
      `<button class="mnav-item ${lit(id) ? "active" : ""}" data-mnav="${id}" title="${esc(label)}">${icon}<span>${esc(label)}</span>${extra}</button>`;
    const mark = (x) => (x.id === "claude" ? (claudeBadge ? `<i class="mnav-dot"></i>` : "") : x.id === "scm" && x.badge ? `<i class="mnav-badge">${esc(x.badge)}</i>` : x.badge ? `<i class="mnav-dot"></i>` : "");
    nav.innerHTML =
      (isMain() ? item("home", W.ICON.home, "Home") : "") + items.map((x) => item(x.id, x.icon, LABEL[x.id] || x.title, mark(x))).join("");
  }

  // ---------- header ----------
  function paintHead() {
    if (!W.narrow()) return;
    const p = here();
    let html;
    if (!p) html = `<span class="brand-mark">›_</span><div class="mh-title static"><b>Dash</b></div><button class="mh-btn" data-mh="more" title="Menu" aria-label="Menu">${IC.more}</button>`;
    else {
      const sub = S.sel === p.id && S.info?.git?.branch ? `⎇ ${S.info.git.branch}` : W.shortPath(p.path);
      const c = p.commands.find((x) => x.background) || p.commands[0];
      const on = c && isRunning(keyOf(p.id, c.id));
      const run = c
        ? `<button class="mh-btn ${on ? "stop" : "run"}" data-mh="run" title="${on ? "Stop" : "Start"} ${esc(c.name)}" aria-label="${on ? "Stop" : "Start"} ${esc(c.name)}">${on ? IC.stop : IC.play}</button>`
        : "";
      html = `<button class="mh-btn" data-mh="back" title="Back to projects" aria-label="Back to projects">${IC.back}</button>
        <button class="mh-title" data-mh="projects" title="Switch project"><b>${esc(p.name)}</b><span>${esc(sub)}</span></button>${run}
        <button class="mh-btn" data-mh="more" title="Menu" aria-label="Menu">${IC.more}</button>`;
    }
    if (head._html !== html) {
      head.innerHTML = html;
      head._html = html;
    }
  }
  W.paintMobileHead = paintHead;

  head.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mh]");
    if (!b) return;
    const p = here();
    if (b.dataset.mh === "back") W.shell?.activate("main");
    else if (b.dataset.mh === "projects") openSheet("projects");
    else if (b.dataset.mh === "more") openSheet();
    else if (b.dataset.mh === "run" && p) {
      const c = p.commands.find((x) => x.background) || p.commands[0];
      if (c) cmdAction(isRunning(keyOf(p.id, c.id)) ? "stop" : "start", p.id, c.id);
    }
  });

  // Theo dõi bố cục: tô thanh điều hướng, gắn nút quay lại vào đầu mỗi view của side bar
  function sync() {
    if (!W.narrow()) return;
    if (L.showAux) claudeBadge = false;
    document.documentElement.dataset.mpanel = L.showPanel ? L.panelTab : "";
    for (const h of $$("#sidebar .view-head")) {
      if (!$(".m-back", h)) h.insertAdjacentHTML("afterbegin", `<button class="icon m-back" data-m="side-close" title="Back">${IC.back}</button>`);
    }
    paintNav();
    paintHead();
  }

  nav.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mnav]");
    if (!b) return;
    const id = b.dataset.mnav;
    if (id === "home") return openHome();
    if (id === "terminal" || id === "claude") return go(id);
    if (id === "explorer") {
      // đang mở thì đóng; đang ở vùng khác mà có file mở thì về vùng editor; còn lại mở Explorer
      if (L.showSidebar && L.view === id) {
        L.showSidebar = false;
        W.applyLayout();
        W.paintActivity();
      } else if (mode() !== "editor" && W.tabs.some((t) => t.id !== "dashboard")) go("editor");
      else W.showView(id, { toggle: true });
      return paintNav();
    }
    W.showView(id, { toggle: true });
    paintNav();
  });

  // ---------- bottom sheet (nút ⋯ và tên dự án) ----------
  const row = (attr, icon, label, { hint = "", active = false, extra = "" } = {}) =>
    `<div class="md-row ${active ? "active" : ""}"><button class="md-main" ${attr}><span class="md-ic">${icon}</span><span class="md-label">${esc(label)}</span>${hint ? `<span class="md-hint">${esc(hint)}</span>` : ""}</button>${extra}</div>`;
  // action: nút nhỏ bên phải tiêu đề mục
  const section = (title, body, action = "") =>
    body ? `<div class="md-sec"><div class="md-sec-title">${esc(title)}${action}</div>${body}</div>` : "";
  const has = (id) => W.commands.has(id);
  const cmdRow = (id, icon, label, opts) => (has(id) ? row(`data-m="cmd" data-id="${id}"`, icon, label, opts) : "");
  const tile = (id, icon, label) => (has(id) ? `<button class="ms-tile" data-m="cmd" data-id="${id}">${icon}<span>${esc(label)}</span></button>` : "");
  const sheetHead = (title, sub, back) =>
    `<div class="ms-head">${back ? `<button class="icon" data-m="back" title="Back">${IC.back}</button>` : ""}<div class="md-title"><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ""}</div><button class="icon" data-m="close" title="Close">${IC.close}</button></div>`;

  function menuHtml() {
    const p = here();
    const pins = pinnedIds();
    const views = W.navItems().filter((x) => W.views.has(x.id) && !pins.includes(x.id));
    const bottom = [...W.views.values()].filter((v) => v.bottom).sort((a, b) => a.order - b.order);
    const panels = [...W.panels.values()].filter((x) => x.id !== "terminal").sort((a, b) => a.order - b.order);
    const status = $$("#sb-left .sb-item, #sb-right .sb-item").map((x) => x.outerHTML).join("");
    const project =
      (p ? row(`data-m="page" data-tab="commands"`, IC.play, "Run commands", { hint: p.commands.length ? String(p.commands.length) : "" }) : "") +
      views.map((v) => row(`data-m="view" data-id="${esc(v.id)}"`, v.icon, v.title, { hint: v.badge || "" })).join("") +
      panels.map((x) => row(`data-m="panel" data-id="${esc(x.id)}"`, IC.panel, x.title, { hint: x.badge || "", active: L.showPanel && L.panelTab === x.id && !L.showAux })).join("") +
      row(`data-m="folder"`, W.ICON.files, W.shortPath(W.folder) || "Open folder…", { hint: "Change" }) +
      (p ? row(`data-m="page" data-tab="settings"`, W.ICON.settings || IC.edit, "Project settings") : "");
    const app =
      row(`data-m="theme"`, W.isDark() ? IC.sun : IC.moon, "Theme", { hint: W.isDark() ? "Dark" : "Light" }) +
      cmdRow("editor.toggleKeys", W.ICON.keys, "Editor extra keys", { hint: store.get("editorKeys", true) ? "On" : "Off" }) +
      bottom.map((v) => row(`data-m="view" data-id="${esc(v.id)}"`, v.icon, v.title)).join("") +
      row(`data-m="nav-edit"`, IC.edit, "Edit nav bar");
    return `${sheetHead(p?.name || "Dash", W.shortPath(W.folder) || "")}
      <div class="ms-body">
        <div class="ms-quick">${tile("file.quickOpen", W.ICON.search, "Go to file")}${tile("palette.show", IC.cmd, "Commands")}${tile("terminal.new", IC.plus, "New terminal")}${tile("claude.new", W.ICON.claude || IC.plus, "New chat")}</div>
        ${section("Project", project)}
        ${section("Terminal", cmdRow("terminal.ssh", W.ICON.ssh, "Connect SSH…") + cmdRow("terminal.splitRight", IC.split, "Split right") + cmdRow("terminal.splitDown", IC.splitDown, "Split down") + cmdRow("terminal.toggleKeys", W.ICON.keys, "Extra keys", { hint: store.get("termKeys", W.touch()) ? "On" : "Off" }))}
        ${section("Claude", cmdRow("claude.resume", IC.resume, "Resume conversation…") + cmdRow("claude.manager", IC.grid, "Claude Manager") + cmdRow("claude.insights", IC.chart, "Claude Insights"))}
        ${section("App", app)}
        ${status.trim() ? `<div class="md-sec"><div class="md-sec-title">Status</div><div class="md-status">${status}</div></div>` : ""}
      </div>`;
  }

  // Chọn project: các tab đang mở (đóng được), các project còn lại, mở thư mục khác
  function projectsHtml() {
    const projects = S.config?.projects || [];
    const st = W.shell?.state();
    const open = st?.tabs || [];
    const dot = (p) => `<span class="dot ${p && runningCount(p) ? "on" : ""}"></span>`;
    const tabs = open
      .map((id) => {
        const p = projects.find((x) => x.id === id);
        const close = id === "main" ? "" : `<button class="icon md-x" data-m="ws-close" data-id="${esc(id)}" title="Close project tab">${IC.close}</button>`;
        return row(`data-m="ws" data-id="${esc(id)}"`, id === "main" ? W.ICON.home : dot(p), id === "main" ? "Overview" : p?.name || id, { active: id === st.active, extra: close });
      })
      .join("");
    const others = projects.filter((x) => !open.includes(x.id)).map((x) => row(`data-m="ws" data-id="${esc(x.id)}"`, dot(x), x.name)).join("");
    return `${sheetHead("Projects", "", true)}
      <div class="ms-body">
        ${section("Open", tabs)}
        ${section("All projects", others)}
        ${section("Folder", row(`data-m="folder"`, W.ICON.files, "Open folder…"))}
      </div>`;
  }

  // Sửa thanh điều hướng: ghim / bỏ ghim từng mục, đưa lên / xuống (thứ tự này cũng là thứ tự activity bar trên PC)
  function editHtml() {
    const items = W.navItems();
    const pins = pinnedIds();
    const full = pins.length >= MAX_PINS;
    const body = items
      .map((x, i) => {
        const on = pins.includes(x.id);
        const pin = `<button class="icon md-pin ${on ? "on" : ""}" data-m="nav-pin" data-id="${esc(x.id)}" ${!on && full ? "disabled" : ""} title="${on ? "Unpin from nav bar" : "Pin to nav bar"}">${on ? "★" : "☆"}</button>`;
        const up = `<button class="icon md-mv" data-m="nav-up" data-id="${esc(x.id)}" ${i ? "" : "disabled"} title="Move up">↑</button>`;
        const down = `<button class="icon md-mv" data-m="nav-down" data-id="${esc(x.id)}" ${i < items.length - 1 ? "" : "disabled"} title="Move down">↓</button>`;
        return `<div class="md-row ${on ? "pinned" : ""}"><div class="md-main"><span class="md-ic">${x.icon}</span><span class="md-label">${esc(x.title)}</span></div>${pin}${up}${down}</div>`;
      })
      .join("");
    return `${sheetHead("Edit nav bar", `★ = on the nav bar (max ${MAX_PINS})`, true)}
      <div class="ms-body md-edit">
        <div class="md-edit-note">The order is shared with the activity bar on desktop.</div>
        ${body}
        ${row(`data-m="nav-reset"`, IC.resume, "Reset to default")}
      </div>`;
  }

  let screen = "menu";
  const isOpen = () => sheet.classList.contains("open");
  const paintSheet = () => {
    $(".ms-content", sheet).innerHTML = screen === "edit" ? editHtml() : screen === "projects" ? projectsHtml() : menuHtml();
  };
  function openSheet(next = "menu") {
    screen = next === "edit" || next === "projects" ? next : "menu";
    paintSheet();
    $(".ms-panel", sheet).style.transform = "";
    sheet.classList.add("open");
  }
  const closeSheet = () => sheet.classList.remove("open");
  W.mobileMenu = openSheet;
  W.on("nav", () => {
    if (!W.narrow()) return;
    paintNav();
    if (isOpen() && screen === "edit") paintSheet();
  });
  function navEdit(m, id) {
    if (m === "nav-reset") return W.saveNav({ navOrder: "", mobileNav: DEFAULT_PINS });
    if (m === "nav-pin") {
      const pins = pinnedIds();
      const next = pins.includes(id) ? pins.filter((x) => x !== id) : [...pins, id].slice(0, MAX_PINS);
      return W.saveNav({ mobileNav: next.join(",") });
    }
    const ids = W.navItems().map((x) => x.id);
    const i = ids.indexOf(id);
    if (m === "nav-up" && i > 0) W.moveNav(id, ids[i - 1]);
    if (m === "nav-down" && i >= 0 && i < ids.length - 1) W.moveNav(id, ids[i + 1], true);
  }

  sheet.addEventListener("click", (e) => {
    // nút trong mục Status mang data-cmd, core.js tự chạy; chỉ cần đóng sheet
    if (e.target.closest(".md-status [data-cmd]")) return closeSheet();
    const b = e.target.closest("[data-m]");
    if (!b) return;
    const { m, id } = b.dataset;
    if (m === "ws-close") return W.shell?.close(id).then(() => isOpen() && paintSheet());
    if (m === "nav-edit") return openSheet("edit");
    if (m === "back") return openSheet();
    if (m.startsWith("nav-")) return navEdit(m, id);
    closeSheet();
    if (m === "cmd") {
      // lệnh của terminal / Claude cần vùng tương ứng đang hiện
      if (id.startsWith("terminal.") && id !== "terminal.toggleKeys") go("terminal", { create: false });
      W.run(id);
    } else if (m === "ws") {
      if (W.shell?.state().tabs.includes(id)) W.shell.activate(id);
      else W.openWorkspace(id);
    } else if (m === "page") openPage(b.dataset.tab);
    else if (m === "folder") W.pickFolder();
    else if (m === "view") W.showView(id);
    else if (m === "panel") {
      L.showAux = false;
      W.showPanel(id);
    } else if (m === "theme") W.run("theme.toggle");
  });
  document.addEventListener("keydown", (e) => e.key === "Escape" && isOpen() && closeSheet());

  // Kéo tay nắm / đầu sheet xuống quá 80px thì đóng, không thì bật lại
  {
    const panel = $(".ms-panel", sheet);
    let y0 = null;
    sheet.addEventListener("pointerdown", (e) => {
      if (!e.target.closest(".ms-grip, .ms-head") || e.target.closest("button")) return;
      y0 = e.clientY;
      panel.style.transition = "none";
      e.target.setPointerCapture?.(e.pointerId);
    });
    sheet.addEventListener("pointermove", (e) => {
      if (y0 != null) panel.style.transform = `translateY(${Math.max(0, e.clientY - y0)}px)`;
    });
    const end = (e) => {
      if (y0 == null) return;
      const dy = e.clientY - y0;
      y0 = null;
      panel.style.transition = "";
      panel.style.transform = "";
      if (dy > 80) closeSheet();
    };
    sheet.addEventListener("pointerup", end);
    sheet.addEventListener("pointercancel", end);
  }

  // Chọn file để mở: view Browse Files (duyệt mọi thư mục) nếu có, không thì Explorer; mở file xong tự chuyển sang vùng editor
  // (xem W.on("tab") bên dưới)
  const pickFile = () => W.showView(W.views.has("files") ? "files" : "explorer");
  $("#m-open").addEventListener("click", pickFile);

  // Nút quay lại ở đầu view của side bar
  $("#sidebar").addEventListener("click", (e) => {
    if (!e.target.closest('[data-m="side-close"]')) return;
    L.showSidebar = false;
    W.applyLayout();
    W.paintActivity();
  });

  // Mở file / diff / bảng (từ Explorer, Git, Search, Claude…) thì chuyển sang vùng editor để thấy ngay
  W.on("tab", (t) => {
    if (!ready || !t || !W.narrow()) return;
    if (L.showSidebar || L.showAux || L.showPanel) go("editor");
    else paintNav();
  });
  W.on("config", paintHead);
  W.on("layout", sync);
  W.on("badge", ({ id, text }) => {
    if (id !== "claude") return;
    claudeBadge = Boolean(text) && !L.showAux;
    if (W.narrow()) paintNav();
  });
  // Quay ngang / dọc, hoặc cửa sổ đổi cỡ qua ngưỡng: đặt lại class, vẽ lại; rời giao diện điện thoại thì đóng sheet
  const recheck = () => {
    if (!window.dashMobileMode()) return;
    if (!W.narrow()) closeSheet();
    W.applyLayout();
  };
  window.addEventListener("resize", recheck);
  // Bàn phím ảo đang mở (khung cao dưới 80% mức cao nhất từng thấy ở cùng bề ngang): ẩn thanh điều hướng và dòng
  // hạn mức Claude để chỗ cho terminal / khung chat; đóng bàn phím là hiện lại
  const tallest = {};
  const kbCheck = () => {
    tallest[innerWidth] = Math.max(tallest[innerWidth] || 0, innerHeight);
    document.documentElement.classList.toggle("m-kb", W.narrow() && W.touch() && innerHeight < tallest[innerWidth] * 0.8);
  };
  window.addEventListener("resize", kbCheck);
  kbCheck();
  screen.orientation?.addEventListener("change", recheck);
  window.addEventListener("orientationchange", recheck);

  // Trang mở trực tiếp (không qua shell.html) trên iOS: bàn phím ảo không thu nhỏ trang, tự co theo vùng còn thấy
  if (window.parent === window && W.touch() && window.visualViewport) {
    const vv = window.visualViewport;
    const fit = () => document.documentElement.style.setProperty("--vvh", `${vv.height}px`);
    vv.addEventListener("resize", fit);
    fit();
  }

  W.on("ready", () => {
    ready = true;
    if (!W.narrow()) return;
    // mở lại đúng vùng lần trước dùng trên điện thoại (không tự tạo terminal mới). Lần đầu: Home (Overview) ở tab Overview,
    // Claude ở tab dự án (Claude chỉ chạy trên thư mục local nên dự án remote vào Terminal)
    const m = store.get("mobileMode", isMain() ? "editor" : W.isRemote(W.folder) ? "terminal" : "claude");
    if (m !== mode()) go(m, { create: false });
    sync();
  });
})();
