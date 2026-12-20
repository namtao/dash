"use strict";
// Phím phụ cho editor (Monaco) trên máy cảm ứng, giống hàng phím của terminal: bàn phím ảo của điện thoại thiếu Tab, Esc,
// Ctrl, mũi tên, Home / End, Undo, Copy / Paste và các ký tự hay dùng khi viết code nằm sâu trong lớp ký hiệu.
// Hàng phím hiện khi một editor trong tab đang mở có con trỏ (bàn phím ảo đang lên), ẩn khi rời editor.
// - Sel bật (giữ cho tới khi bấm lại hoặc Esc): kéo một ngón trên editor là bôi đen thay vì cuộn, chạm là chọn một từ;
//   mũi tên / Home / End mở rộng vùng chọn, Tab thành lùi lề.
// - Ctrl bấm một lần là áp cho phím kế tiếp (từ thanh này hoặc bàn phím ảo): Ctrl+C / X / V / A / Z / Y / S / F / H / D / / …
// - Copy / Cut không có vùng chọn thì lấy cả dòng như VS Code.
(() => {
  const ROWS = [
    ["esc", "{", "}", "[", "]", "<", ">", "home", "up", "end", "undo"],
    ["tab", "sel", "|", "=", "_", "\\", "`", "left", "down", "right", "redo"],
    ["ctrl", "all", "cut", "copy", "paste", "find", "(", ")", ";", "'", '"'],
  ];
  const LABEL = {
    esc: "Esc", tab: "Tab", sel: "Sel", ctrl: "Ctrl", all: "All", cut: "Cut", copy: "Copy", paste: "Paste", find: "Find",
    home: "Home", end: "End", up: "↑", down: "↓", left: "←", right: "→", undo: "↶", redo: "↷",
  };
  const TITLE = {
    sel: "Select: drag or tap a word; arrows / Home / End extend", ctrl: "Ctrl for the next key (C, X, V, A, Z, Y, S, F, D, /…)",
    all: "Select all", undo: "Undo", redo: "Redo", tab: "Indent (Sel: outdent)", find: "Find",
  };
  const MOVE = { left: "cursorLeft", right: "cursorRight", up: "cursorUp", down: "cursorDown", home: "cursorHome", end: "cursorEnd" };
  // Esc trong Monaco: đóng gợi ý / gợi ý tham số / ô tìm, bỏ chọn và bỏ con trỏ phụ
  const ESC = ["hideSuggestWidget", "closeParameterHints", "closeFindWidget", "cancelSelection", "removeSecondaryCursors"];
  // Ctrl + phím: phím của bàn phím ảo hoặc của thanh này
  const CTRL = {
    a: "all", c: "copy", x: "cut", v: "paste", z: "undo", y: "redo", s: "save", f: "find",
    h: "editor.action.startFindReplaceAction", d: "editor.action.addSelectionToNextFindMatch", "/": "editor.action.commentLine",
    g: "editor.action.gotoLine", l: "expandLineSelection", " ": "editor.action.triggerSuggest",
    "]": "editor.action.indentLines", "[": "editor.action.outdentLines",
  };

  const wanted = () => W.touch() && store.get("editorKeys", true);
  let monaco = null;
  let bar = null;
  let current = null; // editor đang có con trỏ
  let sel = false;
  let ctrl = false;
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

  const paintMods = () => {
    if (!bar) return;
    $("[data-key=sel]", bar)?.classList.toggle("on", sel);
    $("[data-key=ctrl]", bar)?.classList.toggle("on", ctrl);
  };

  function show(on) {
    clearTimeout(hideTimer);
    if (!on && !bar) return;
    const b = build();
    if (b.classList.contains("hidden") !== on) return;
    b.classList.toggle("hidden", !on);
    if (!on && (sel || ctrl)) {
      sel = ctrl = false;
      paintMods();
    }
    // editor co lại: giữ con trỏ trong vùng thấy được
    if (on && current) requestAnimationFrame(() => current?.getPosition() && current.revealPositionInCenterIfOutsideViewport(current.getPosition()));
  }

  const readOnly = (ed) => ed.getOption(monaco.editor.EditorOption.readOnly);

  // chữ để chép: các vùng chọn; không chọn gì thì cả dòng đang đứng (như VS Code)
  function clipText(ed) {
    const model = ed.getModel();
    const parts = ed.getSelections().filter((s) => !s.isEmpty()).map((s) => model.getValueInRange(s));
    if (parts.length) return { text: parts.join(model.getEOL()), whole: false };
    return { text: model.getLineContent(ed.getPosition().lineNumber) + model.getEOL(), whole: true };
  }

  async function run(ed, k) {
    if (k === "all") return ed.setSelection(ed.getModel().getFullModelRange());
    if (k === "copy") return W.copyText(clipText(ed).text, "Copy from editor");
    if (k === "cut") {
      const { text, whole } = clipText(ed);
      W.copyText(text, "Copy from editor");
      if (readOnly(ed)) return;
      return ed.trigger("keyboard", whole ? "editor.action.deleteLines" : "cut", null);
    }
    if (k === "paste") {
      if (readOnly(ed)) return toast("This file is read-only", "error");
      const text = await W.readClipboard("Paste into editor");
      if (!text || ed.getModel() == null) return;
      ed.focus();
      return ed.trigger("keyboard", "paste", { text });
    }
    if (k === "find") return ed.trigger("keyboard", "actions.find", null);
    if (k === "save") return W.run("tab.save");
    if (k === "undo" || k === "redo") return ed.trigger("keyboard", k, null);
    ed.trigger("keyboard", k, null);
  }

  // Ctrl đang bật: phím kế tiếp thành tổ hợp; trả về true nếu đã xử lý
  function ctrlKey(ed, key) {
    if (!ctrl) return false;
    ctrl = false;
    paintMods();
    const id = CTRL[key.toLowerCase()];
    if (!id) return false;
    run(ed, id);
    return true;
  }

  function press(k) {
    const ed = current;
    if (!ed || !ed.getModel()) return;
    if (!ed.hasTextFocus()) ed.focus();
    if (k === "sel" || k === "ctrl") {
      if (k === "sel") sel = !sel;
      else ctrl = !ctrl;
      return paintMods();
    }
    if (k === "esc") {
      for (const id of ESC) ed.trigger("keyboard", id, null);
      sel = ctrl = false;
      return paintMods();
    }
    if (k.length === 1 && ctrlKey(ed, k)) return;
    if (ctrl) {
      ctrl = false;
      paintMods();
    }
    if (MOVE[k]) return ed.trigger("keyboard", MOVE[k] + (sel ? "Select" : ""), null);
    if (k === "tab") return ed.trigger("keyboard", sel ? "outdent" : "tab", null);
    if (k.length > 1) return run(ed, k);
    // ký tự: đi qua "type" để Monaco tự đóng ngoặc / bọc vùng chọn như khi gõ phím thật
    ed.trigger("keyboard", "type", { text: k });
  }

  // Sel bật: kéo một ngón để bôi đen, chạm để chọn một từ. Chặn ở pha capture để Monaco không cuộn / đặt lại con trỏ.
  function bindTouchSelect(ed) {
    const dom = ed.getDomNode();
    if (!dom) return;
    let anchor = null;
    let moved = false;
    const posAt = (t) => ed.getTargetAtClientPoint(t.clientX, t.clientY)?.position || null;
    dom.addEventListener("touchstart", (e) => {
      anchor = null;
      if (!sel || current !== ed || e.touches.length !== 1) return;
      anchor = posAt(e.touches[0]);
      moved = false;
      if (anchor) e.stopPropagation();
    }, { capture: true, passive: true });
    dom.addEventListener("touchmove", (e) => {
      if (!anchor || e.touches.length !== 1) return;
      e.preventDefault();
      e.stopPropagation();
      const p = posAt(e.touches[0]);
      if (!p) return;
      moved = true;
      ed.setSelection(new monaco.Selection(anchor.lineNumber, anchor.column, p.lineNumber, p.column));
      ed.revealPosition(p);
    }, { capture: true, passive: false });
    dom.addEventListener("touchend", (e) => {
      if (!anchor) return;
      e.preventDefault();
      e.stopPropagation();
      if (!moved) {
        const w = ed.getModel()?.getWordAtPosition(anchor);
        ed.setSelection(w ? new monaco.Selection(anchor.lineNumber, w.startColumn, anchor.lineNumber, w.endColumn) : new monaco.Selection(anchor.lineNumber, anchor.column, anchor.lineNumber, anchor.column));
      }
      anchor = null;
    }, { capture: true, passive: false });
  }

  // Ctrl đang bật rồi gõ chữ trên bàn phím ảo: bắt trước khi Monaco chèn chữ
  function bindCtrlTyping(ed) {
    const dom = ed.getDomNode();
    if (!dom) return;
    let handled = 0;
    dom.addEventListener("keydown", (e) => {
      if (!ctrl || current !== ed || e.isComposing || e.keyCode === 229 || [...e.key].length !== 1) return;
      if (ctrlKey(ed, e.key)) {
        handled = e.timeStamp;
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    // bàn phím ảo (iOS, kiểu gõ tiếng Việt) có khi chỉ báo chữ qua beforeinput
    dom.addEventListener("beforeinput", (e) => {
      if (e.timeStamp - handled < 50) return e.preventDefault();
      if (!ctrl || current !== ed || !e.data || [...e.data].length !== 1) return;
      if (ctrlKey(ed, e.data)) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
  }

  // Chỉ editor nằm trong vùng editor (tab file, SQL…), không phải ô nhập Monaco ở chỗ khác
  const inEditors = (ed) => Boolean(ed.getContainerDomNode()?.closest?.("#editors"));

  W.on("monaco", (m) => {
    monaco = m;
    monaco.editor.onDidCreateEditor((ed) => {
      if (W.touch()) {
        // DOM của editor có sau khi tạo xong
        requestAnimationFrame(() => {
          bindTouchSelect(ed);
          bindCtrlTyping(ed);
        });
      }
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

  W.command("editor.toggleKeys", "Editor: show / hide extra keys on touch screens (Tab, Esc, Ctrl, arrows, Copy / Paste)", () => {
    store.set("editorKeys", !store.get("editorKeys", true));
    if (!store.get("editorKeys", true)) show(false);
    else if (current?.hasTextFocus() && W.touch()) show(true);
    toast(`Editor extra keys ${store.get("editorKeys", true) ? "on" : "off"}`, "ok", 1200);
  }, "");
})();
