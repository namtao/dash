"use strict";
// Phím phụ cho editor (Monaco) trên máy cảm ứng, giống hàng phím của terminal: bàn phím ảo của điện thoại thiếu Tab, Esc,
// mũi tên, Home / End, Undo và các ký tự hay dùng khi viết code nằm sâu trong lớp ký hiệu ({ } [ ] < > | \ _ `).
// Hàng phím hiện khi một editor trong tab đang mở có con trỏ (bàn phím ảo đang lên), ẩn khi rời editor.
// "Sel" bật thì mũi tên / Home / End chọn chữ (giữ cho tới khi bấm lại hoặc Esc), Tab thành lùi lề.
(() => {
  const ROWS = [
    ["esc", "{", "}", "[", "]", "<", ">", "home", "up", "end", "undo"],
    ["tab", "sel", "|", "=", "_", "\\", "`", "left", "down", "right", "redo"],
  ];
  const LABEL = { esc: "Esc", tab: "Tab", sel: "Sel", home: "Home", end: "End", up: "↑", down: "↓", left: "←", right: "→", undo: "↶", redo: "↷" };
  const TITLE = { sel: "Select with arrows / Home / End", undo: "Undo", redo: "Redo", tab: "Indent (Sel: outdent)" };
  const MOVE = { left: "cursorLeft", right: "cursorRight", up: "cursorUp", down: "cursorDown", home: "cursorHome", end: "cursorEnd" };
  // Esc trong Monaco: đóng gợi ý / gợi ý tham số / ô tìm, bỏ chọn và bỏ con trỏ phụ
  const ESC = ["hideSuggestWidget", "closeParameterHints", "closeFindWidget", "cancelSelection", "removeSecondaryCursors"];

  const wanted = () => W.touch() && store.get("editorKeys", true);
  let bar = null;
  let current = null; // editor đang có con trỏ
  let sel = false;
  let hideTimer = 0;

  function build() {
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "term-keys ed-keys hidden";
    bar.innerHTML = ROWS.map(
      (r) => `<div class="term-keys-row">${r.map((k) => `<button type="button" data-key="${esc(k)}" tabindex="-1"${TITLE[k] ? ` title="${esc(TITLE[k])}"` : ""}>${esc(LABEL[k] || k)}</button>`).join("")}</div>`
    ).join("");
    // mousedown không lấy focus của editor để bàn phím ảo không bị đóng
    bar.addEventListener("mousedown", (e) => e.preventDefault());
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("[data-key]");
      if (b) press(b.dataset.key);
    });
    $(".editor-group").append(bar);
    return bar;
  }

  const paintSel = () => bar && $("[data-key=sel]", bar)?.classList.toggle("on", sel);

  function show(on) {
    clearTimeout(hideTimer);
    if (!on && !bar) return;
    const b = build();
    if (b.classList.contains("hidden") !== on) return;
    b.classList.toggle("hidden", !on);
    if (!on && sel) {
      sel = false;
      paintSel();
    }
    // editor co lại: giữ con trỏ trong vùng thấy được
    if (on && current) requestAnimationFrame(() => current?.getPosition() && current.revealPositionInCenterIfOutsideViewport(current.getPosition()));
  }

  function press(k) {
    const ed = current;
    if (!ed || !ed.getModel()) return;
    if (!ed.hasTextFocus()) ed.focus();
    if (k === "sel") {
      sel = !sel;
      return paintSel();
    }
    if (k === "esc") {
      for (const id of ESC) ed.trigger("keyboard", id, null);
      sel = false;
      return paintSel();
    }
    if (MOVE[k]) return ed.trigger("keyboard", MOVE[k] + (sel ? "Select" : ""), null);
    if (k === "tab") return ed.trigger("keyboard", sel ? "outdent" : "tab", null);
    if (k === "undo" || k === "redo") return ed.trigger("keyboard", k, null);
    // ký tự: đi qua "type" để Monaco tự đóng ngoặc / bọc vùng chọn như khi gõ phím thật
    ed.trigger("keyboard", "type", { text: k });
  }

  // Chỉ editor nằm trong vùng editor (tab file, SQL…), không phải ô nhập Monaco ở chỗ khác
  const inEditors = (ed) => Boolean(ed.getContainerDomNode()?.closest?.("#editors"));

  W.on("monaco", (monaco) => {
    monaco.editor.onDidCreateEditor((ed) => {
      ed.onDidFocusEditorText(() => {
        if (!inEditors(ed)) return;
        current = ed;
        if (wanted()) show(true);
      });
      // đợi một chút: chạm vào hàng phím có thể làm editor mất focus trong chốc lát
      ed.onDidBlurEditorText(() => {
        if (current !== ed) return;
        clearTimeout(hideTimer);
        hideTimer = setTimeout(() => !ed.hasTextFocus() && show(false), 250);
      });
      ed.onDidDispose(() => {
        if (current !== ed) return;
        current = null;
        show(false);
      });
    });
  });
  // đổi tab: editor cũ bị ẩn
  W.on("tab", () => current && !current.hasTextFocus() && show(false));

  W.command("editor.toggleKeys", "Editor: show / hide extra keys on touch screens (Tab, Esc, arrows, brackets)", () => {
    store.set("editorKeys", !store.get("editorKeys", true));
    if (!store.get("editorKeys", true)) show(false);
    else if (current?.hasTextFocus() && W.touch()) show(true);
    toast(`Editor extra keys ${store.get("editorKeys", true) ? "on" : "off"}`, "ok", 1200);
  }, "");
})();
