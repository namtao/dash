"use strict";
// Python cho Monaco: tô màu kiểu One Dark Pro (hàm, class, module, tham số, thuộc tính, builtin…) và
// Ctrl/Cmd+click tới định nghĩa (cùng file, module trong dự án, venv, thư viện chuẩn).
// Tokenizer có sẵn của Monaco coi f"""…""" như chuỗi một dòng nên lệch trạng thái tới cuối file.
(() => {
  const KEYWORDS = ["and", "as", "assert", "async", "await", "break", "class", "continue", "def", "del", "elif", "else", "except", "finally", "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal", "not", "or", "pass", "raise", "return", "try", "while", "with", "yield"];
  const CONSTANTS = ["True", "False", "None", "NotImplemented", "Ellipsis", "__debug__"];
  const BUILTIN_FNS = ["abs", "aiter", "all", "anext", "any", "ascii", "bin", "breakpoint", "callable", "chr", "classmethod", "compile", "delattr", "dir", "divmod", "enumerate", "eval", "exec", "filter", "format", "getattr", "globals", "hasattr", "hash", "help", "hex", "id", "input", "isinstance", "issubclass", "iter", "len", "locals", "map", "max", "min", "next", "oct", "open", "ord", "pow", "print", "property", "repr", "reversed", "round", "setattr", "sorted", "staticmethod", "sum", "super", "vars", "zip", "__import__"];
  const BUILTIN_TYPES = ["bool", "bytearray", "bytes", "complex", "dict", "float", "frozenset", "int", "list", "memoryview", "object", "range", "set", "slice", "str", "tuple", "type"];
  const BUILTINS = new Set([...KEYWORDS, ...CONSTANTS, ...BUILTIN_FNS, ...BUILTIN_TYPES, "self", "cls"]);

  // Chuỗi: một state cho mỗi loại nháy, bản f-string có {biểu thức}
  const QUOTES = { dq3: '"""', sq3: "'''", dq: '"', sq: "'" };
  function stringStates() {
    const states = {};
    for (const [id, q] of Object.entries(QUOTES)) {
      const single = q.length === 1;
      for (const f of [false, true]) {
        const other = f ? `[^\\\\${q[0]}{}]` : `[^\\\\${q[0]}]`;
        const rules = [];
        // chuỗi một dòng chưa đóng mà hết dòng: thoát ra để dòng sau không bị tô xanh
        if (single) rules.push([new RegExp(`${other}+$`), "string", "@pop"]);
        rules.push([new RegExp(`${other}+`), "string"]);
        rules.push([/\\(?:N\{[^}]*\}|x[\da-fA-F]{2}|u[\da-fA-F]{4}|U[\da-fA-F]{8}|[0-7]{1,3}|.)/, "string.escape"]);
        rules.push([/\\$/, "string.escape"]);
        if (f) {
          rules.push([/\{\{|\}\}/, "string.escape"]);
          rules.push([/\{/, "string.interpolation", "@fexpr"]);
          rules.push([/\}/, "string"]);
        }
        rules.push([new RegExp(q.replace(/"/g, '\\"')), "string", "@pop"]);
        rules.push([new RegExp(q[0]), "string"]);
        states[`${f ? "f" : "s"}_${id}`] = rules;
      }
    }
    return states;
  }
  function stringStarts() {
    const out = [];
    for (const [id, q] of Object.entries(QUOTES)) {
      out.push([new RegExp(`(?:[rR][fF]|[fF][rR]?)${q}`), "string", `@f_${id}`]);
      out.push([new RegExp(`(?:[rRbBuU]|[rR][bB]|[bB][rR])?${q}`), "string", `@s_${id}`]);
    }
    return out;
  }

  const identCases = {
    cases: {
      "@keywords": "keyword",
      "@constants": "constant.language",
      "self|cls": "variable.language",
      "@builtinTypes": "support.type",
      "@builtinFns": "support.function",
      "[A-Z][A-Z0-9_]*[A-Z0-9][A-Z0-9_]*": "constant",
      "[A-Z]\\w*": "type.identifier",
      "@default": "identifier",
    },
  };
  const callCases = { cases: { ...identCases.cases, "@default": "function.call" } };

  const LANG = {
    defaultToken: "",
    tokenPostfix: ".python",
    keywords: KEYWORDS,
    constants: CONSTANTS,
    builtinFns: BUILTIN_FNS,
    builtinTypes: BUILTIN_TYPES,
    tokenizer: {
      root: [{ include: "@code" }, [/[(\[{]/, "delimiter.bracket", "@group"], [/[)\]}]/, "delimiter.bracket"]],
      // trong ngoặc: name= là tham số gọi hàm
      group: [
        [/([a-zA-Z_]\w*)(\s*)(=)(?!=)/, ["variable.parameter", "white", "operator"]],
        { include: "@code" },
        [/[(\[{]/, "delimiter.bracket", "@group"],
        [/[)\]}]/, "delimiter.bracket", "@pop"],
      ],
      // {biểu thức} trong f-string; !r và :định dạng tô như ngoặc
      fexpr: [
        [/\}/, "string.interpolation", "@pop"],
        [/![rsa](?=[:}])/, "string.interpolation"],
        [/:[^{}()\[\]'"]*(?=\})/, "string.interpolation"],
        { include: "@code" },
        [/[(\[{]/, "delimiter.bracket", "@group"],
      ],
      // đang chờ tên tham số của def
      params: [
        [/\s+/, "white"],
        [/#.*$/, "comment"],
        [/\*\*?|\//, "operator"],
        [/(self|cls)\b/, { token: "variable.language", switchTo: "@paramRest" }],
        [/[a-zA-Z_]\w*/, { token: "variable.parameter", switchTo: "@paramRest" }],
        [/,/, "delimiter"],
        [/\)/, "delimiter.parenthesis", "@pop"],
      ],
      // sau tên tham số: kiểu, giá trị mặc định… tới dấu phẩy
      paramRest: [
        [/,/, { token: "delimiter", switchTo: "@params" }],
        [/\)/, "delimiter.parenthesis", "@pop"],
        [/[(\[{]/, "delimiter.bracket", "@group"],
        { include: "@code" },
      ],
      code: [
        [/\s+/, "white"],
        [/#.*$/, "comment"],
        [/^(\s*)(@[a-zA-Z_][\w.]*)/, ["white", "decorator"]],
        [/^(\s*)(from)(\s+)(\.*[\w.]*)(\s+)(import)\b/, ["white", "keyword", "white", "namespace", "white", "keyword"]],
        [/^(\s*)(import)(\s+)([\w.]+)/, ["white", "keyword", "white", "namespace"]],
        [/^(\s*)(match|case)(?=\s.*:\s*(#.*)?$)/, ["white", "keyword"]],
        [/(def)(\s+)([a-zA-Z_]\w*)(\s*)(\()/, ["keyword", "white", "entity.name.function", "white", { token: "delimiter.parenthesis", next: "@params" }]],
        [/(def)(\s+)([a-zA-Z_]\w*)/, ["keyword", "white", "entity.name.function"]],
        [/(class)(\s+)([a-zA-Z_]\w*)/, ["keyword", "white", "entity.name.type"]],
        ...stringStarts(),
        [/0[xX][\da-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+/, "number"],
        [/(?:\d[\d_]*(?:\.[\d_]*)?|\.\d[\d_]*)(?:[eE][+-]?\d+)?[jJ]?/, "number"],
        [/(\.)([a-zA-Z_]\w*)(?=\s*\()/, ["delimiter", "function.call"]],
        [/(\.)([A-Z][A-Z0-9_]*[A-Z0-9])\b/, ["delimiter", "constant"]],
        [/(\.)([A-Z]\w*)/, ["delimiter", "type.identifier"]],
        [/(\.)([a-zA-Z_]\w*)/, ["delimiter", "variable.property"]],
        [/[a-zA-Z_]\w*(?=\s*\()/, callCases],
        [/[a-zA-Z_]\w*/, identCases],
        [/->|:=|\*\*=?|\/\/=?|<<=?|>>=?|[-+*\/%@&|^<>!=]=?|~/, "operator"],
        [/[,:;.\\]/, "delimiter"],
      ],
      ...stringStates(),
    },
  };

  // ---------- phân tích file: import, def/class, gán biến, tham số ----------
  const cache = new WeakMap();
  // Thay chuỗi và comment bằng khoảng trắng để regex không bắt nhầm chữ trong chuỗi
  function codeLines(monaco, text) {
    const lines = text.split("\n");
    const toks = monaco.editor.tokenize(text, "python");
    return lines.map((line, i) => {
      let out = "";
      const t = toks[i] || [];
      for (let k = 0; k < t.length; k++) {
        const seg = line.slice(t[k].offset, k + 1 < t.length ? t[k + 1].offset : line.length);
        out += /^(string|comment)/.test(t[k].type) ? " ".repeat(seg.length) : seg;
      }
      return { raw: line, code: out, toks: t };
    });
  }

  function analyze(monaco, text) {
    const lines = codeLines(monaco, text);
    const blocks = []; // { kind, name, line, col, indent, end, parent, params }
    const binds = []; // { name, line, col, scope, kind, module?, symbol?, level?, cls? }
    const stack = [];
    let i = 0;
    while (i < lines.length) {
      // gom một câu lệnh logic (ngoặc mở nhiều dòng, dấu \ cuối dòng)
      const start = i;
      let stmt = "";
      const offs = [];
      let depth = 0;
      do {
        offs.push(stmt.length);
        const c = lines[i].code;
        stmt += c + "\n";
        for (const ch of c) depth += "([{".includes(ch) ? 1 : ")]}".includes(ch) ? -1 : 0;
        i++;
      } while (i < lines.length && (depth > 0 || /\\\s*$/.test(lines[i - 1].code)));
      if (!stmt.trim()) continue;
      const at = (off) => {
        let k = offs.length - 1;
        while (k > 0 && offs[k] > off) k--;
        return { line: start + k + 1, col: off - offs[k] + 1 };
      };
      const indent = stmt.match(/^\s*/)[0].length;
      while (stack.length && stack.at(-1).indent >= indent) stack.pop().end = start;
      const scope = stack.at(-1) || null;
      const bind = (name, off, extra) => name && binds.push({ name, ...at(off), scope, ...extra });
      let m;
      if ((m = stmt.match(/^(\s*(?:async\s+)?def\s+)(\w+)\s*\(/))) {
        const b = { kind: "def", name: m[2], ...at(m[1].length), indent, end: lines.length, parent: scope, params: [] };
        bind(m[2], m[1].length, { kind: "def", block: b });
        // tách tham số theo dấu phẩy ở cấp ngoài cùng
        let d = 0, p = m[0].length, expect = true;
        for (; p < stmt.length; p++) {
          const ch = stmt[p];
          if ("([{".includes(ch)) d++;
          else if (")]}".includes(ch)) { if (d-- === 0) break; }
          else if (ch === "," && d === 0) expect = true;
          else if (expect && /[a-zA-Z_]/.test(ch)) {
            const name = stmt.slice(p).match(/^\w+/)[0];
            b.params.push({ name, ...at(p) });
            p += name.length - 1;
            expect = false;
          }
        }
        stack.push(b);
        blocks.push(b);
      } else if ((m = stmt.match(/^(\s*class\s+)(\w+)/))) {
        const b = { kind: "class", name: m[2], ...at(m[1].length), indent, end: lines.length, parent: scope };
        bind(m[2], m[1].length, { kind: "class", block: b });
        stack.push(b);
        blocks.push(b);
      } else if ((m = stmt.match(/^\s*import\s+([\s\S]+)/))) {
        const base = stmt.length - m[1].length;
        for (const r of m[1].matchAll(/([\w.]+)(?:\s+as\s+(\w+))?/g)) {
          const off = base + r.index;
          if (r[2]) bind(r[2], off + r[0].lastIndexOf(r[2]), { kind: "import", module: r[1] });
          else bind(r[1].split(".")[0], off, { kind: "import", module: r[1].split(".")[0] });
        }
      } else if ((m = stmt.match(/^\s*from\s+(\.*)([\w.]*)\s+import\s+([\s\S]+)/))) {
        const base = stmt.length - m[3].length;
        for (const r of m[3].matchAll(/(\w+)(?:\s+as\s+(\w+))?/g)) {
          const name = r[2] || r[1];
          bind(name, base + r.index + (r[2] ? r[0].lastIndexOf(r[2]) : 0), { kind: "import", module: m[2], level: m[1].length, symbol: r[1] });
        }
      } else {
        // gán: a = …, a: int = …, a, b = …, for a, b in …, with … as a, except … as a
        if ((m = stmt.match(/^(\s*)([\w\s,()\[\]*]+?)\s*(?::[^=\n]+)?=(?!=)/)) && !/^\s*(if|elif|while|return|assert|del|print)\b/.test(stmt))
          for (const r of m[2].matchAll(/\w+/g)) if (!BUILTINS.has(r[0])) bind(r[0], m[1].length + r.index);
        if ((m = stmt.match(/^(\s*(?:async\s+)?for\s+)([\w\s,()]+?)\s+in\b/))) for (const r of m[2].matchAll(/\w+/g)) bind(r[0], m[1].length + r.index);
        for (const r of stmt.matchAll(/\bas\s+(\w+)/g)) bind(r[1], r.index + r[0].length - r[1].length);
        // self.x = … trong method: thuộc tính của class
        const cls = scope?.kind === "def" && scope.parent?.kind === "class" ? scope.parent : null;
        if (cls) for (const r of stmt.matchAll(/\bself\.(\w+)\s*(?::[^=\n]+)?=(?!=)/g)) binds.push({ name: r[1], ...at(r.index + 5), scope: cls, kind: "attr" });
      }
    }
    return { lines, blocks, binds };
  }
  function analysisOf(monaco, model) {
    const v = model.getVersionId();
    const c = cache.get(model);
    if (c?.v === v) return c.a;
    const a = analyze(monaco, model.getValue());
    cache.set(model, { v, a });
    return a;
  }

  // block def/class sâu nhất chứa dòng `line`
  const enclosing = (a, line) => a.blocks.filter((b) => b.line <= line && line <= b.end).at(-1) || null;
  // Tìm tên theo luật phạm vi Python: hàm → hàm bao ngoài → module (bỏ qua thân class trừ khi đang ở ngay trong nó)
  function lookup(a, name, line) {
    let s = enclosing(a, line);
    const first = s;
    for (; ; s = s.parent) {
      if (s?.kind === "def") {
        const p = s.params.find((x) => x.name === name);
        if (p) return { ...p, kind: "param" };
      }
      if (!s || s.kind === "def" || s === first) {
        const hit = a.binds.find((b) => b.scope === s && b.name === name && b.kind !== "attr");
        if (hit) return hit;
      }
      if (!s) return null;
    }
  }
  const memberOf = (a, cls, name) => a.binds.find((b) => b.scope === cls && b.name === name) || null;

  // ---------- tìm file của module ----------
  const parentDir = (p) => p.replace(/\/[^/]*$/, "") || "/";
  const exists = (p) => api("GET", `/api/files/stat?path=${encodeURIComponent(p)}`).then((s) => !s.dir, () => false);
  const listDir = (p) => api("GET", `/api/files/list?path=${encodeURIComponent(p)}`).then((r) => r.items, () => []);
  async function firstExisting(paths) {
    const ok = await Promise.all(paths.map(exists));
    return paths[ok.indexOf(true)] || null;
  }
  // Thư mục tìm module: các thư mục cha của file (tới thư mục đang mở), site-packages của venv, thư viện chuẩn
  const rootsCache = new Map();
  function searchRoots(file) {
    const key = parentDir(file);
    if (!rootsCache.has(key)) rootsCache.set(key, findRoots(key));
    return rootsCache.get(key);
  }
  async function findRoots(dir) {
    const dirs = [];
    const top = W.folder && (dir === W.folder || dir.startsWith(W.folder.replace(/\/+$/, "") + "/")) ? W.folder.replace(/\/+$/, "") : null;
    for (let d = dir, n = 0; d && n < 8; d = parentDir(d), n++) {
      dirs.push(d);
      if (d === top || d === "/" || /^ssh:\/\/[^/]+$/.test(d)) break;
    }
    const roots = [...dirs];
    for (const d of dirs) {
      for (const v of [".venv", "venv", "env"]) {
        const libs = (await listDir(`${d}/${v}/lib`)).filter((x) => x.dir && /^python\d/.test(x.name));
        if (!libs.length) continue;
        roots.push(`${d}/${v}/lib/${libs[0].name}/site-packages`);
        // pyvenv.cfg: home = <thư mục bin của python gốc> → thư viện chuẩn
        const cfg = await api("GET", `/api/files/read?path=${encodeURIComponent(`${d}/${v}/pyvenv.cfg`)}`).catch(() => null);
        const home = cfg?.content?.match(/^home\s*=\s*(.+)$/m)?.[1].trim();
        const ver = libs[0].name.replace("python", "");
        if (home) {
          const pyRoot = parentDir(home);
          for (const lib of [`${pyRoot}/lib/python${ver}`, `${pyRoot}/Frameworks/Python.framework/Versions/${ver}/lib/python${ver}`])
            if (await exists(`${lib}/os.py`)) {
              roots.push(lib);
              break;
            }
        }
        return roots;
      }
    }
    return roots;
  }
  async function resolveModule(fromFile, module, level = 0) {
    const rel = module ? module.split(".").join("/") : "";
    const cands = (base) => (rel ? [`${base}/${rel}.py`, `${base}/${rel}.pyi`, `${base}/${rel}/__init__.py`, `${base}/${rel}/__init__.pyi`] : [`${base}/__init__.py`]);
    if (level) {
      let base = parentDir(fromFile);
      for (let k = 1; k < level; k++) base = parentDir(base);
      return firstExisting(cands(base));
    }
    for (const r of await searchRoots(fromFile)) {
      const hit = await firstExisting(cands(r));
      if (hit) return hit;
    }
    return null;
  }

  // ---------- đi tới định nghĩa ----------
  const loc = (path, line, col, len) => ({ path, line, col, len });
  async function readAnalysis(monaco, path) {
    const f = await api("GET", `/api/files/read?path=${encodeURIComponent(path)}`).catch(() => null);
    return f?.content == null ? null : analyze(monaco, f.content);
  }
  // Tên `name` (rồi các thuộc tính `rest`) ở cấp module của file `path`; theo tiếp import (re-export), tối đa vài bước
  async function symbolIn(monaco, path, name, rest = [], hops = 0) {
    if (!name) return loc(path, 1, 1, 0);
    const a = await readAnalysis(monaco, path);
    const b = a?.binds.find((x) => x.scope === null && x.name === name);
    if (b?.kind === "import" && hops < 4) {
      const target = await importTarget(monaco, path, b, rest, hops + 1);
      if (target) return target;
    }
    if (b) {
      let hit = b;
      for (const r of rest) hit = (b.block && memberOf(a, b.block, r)) || hit;
      return loc(path, hit.line, hit.col, hit.name.length);
    }
    // không có tên này: có thể là module con (from pkg import submodule)
    if (/\/__init__\.pyi?$/.test(path)) {
      const sub = await firstExisting([`${parentDir(path)}/${name}.py`, `${parentDir(path)}/${name}/__init__.py`]);
      if (sub) return symbolIn(monaco, sub, rest[0], rest.slice(1), hops + 1);
    }
    return null;
  }
  // Binding import → vị trí trong file module
  async function importTarget(monaco, fromFile, b, rest, hops = 0) {
    if (b.symbol) {
      const mod = await resolveModule(fromFile, b.module, b.level);
      if (mod) {
        const hit = await symbolIn(monaco, mod, b.symbol, rest, hops);
        if (hit) return hit;
      }
      const sub = await resolveModule(fromFile, [b.module, b.symbol].filter(Boolean).join("."), b.level);
      return sub ? symbolIn(monaco, sub, rest[0], rest.slice(1), hops) : null;
    }
    // import a.b.c (as x): thử module dài nhất trước, phần còn lại là tên trong module
    const parts = [...b.module.split("."), ...rest];
    for (let k = parts.length; k >= 1; k--) {
      const mod = await resolveModule(fromFile, parts.slice(0, k).join("."));
      if (mod) return symbolIn(monaco, mod, parts[k], parts.slice(k + 1), hops) || loc(mod, 1, 1, 0);
    }
    return null;
  }

  async function definitionAt(monaco, model, pos) {
    const word = model.getWordAtPosition(pos);
    if (!word) return null;
    const a = analysisOf(monaco, model);
    const L = a.lines[pos.lineNumber - 1];
    const tok = [...L.toks].reverse().find((t) => t.offset <= word.startColumn - 1);
    if (!tok || /^(string|comment|number|keyword)/.test(tok.type)) return null;
    const file = model.dashPath;
    const name = word.word;
    const before = L.code.slice(0, word.startColumn - 1);
    // trong câu import: bấm vào một đoạn của tên module
    const from = L.code.match(/^\s*from\s+(\.*)([\w.]*)\s+import\b/);
    const inFrom = from && word.startColumn - 1 < from[0].length - "import".length;
    if (inFrom || (/^\s*import\s/.test(L.code) && !/\bas\s+$/.test(before))) {
      const mod = await resolveModule(file, (before.match(/\w+(?:\.\w+)*\.?$/)?.[0] || "") + name, inFrom ? from[1].length : 0);
      return mod ? loc(mod, 1, 1, 0) : null;
    }
    // chuỗi thuộc tính phía trước: a.b.name → ["a", "b"]
    const chain = before.match(/((?:[A-Za-z_]\w*\s*\.\s*)+)$/)?.[1].split(".").map((s) => s.trim()).filter(Boolean) || [];
    if (!chain.length) {
      const b = lookup(a, name, pos.lineNumber);
      if (!b) return null;
      if (b.kind === "import") return (await importTarget(monaco, file, b, [])) || loc(file, b.line, b.col, b.name.length);
      return loc(file, b.line, b.col, b.name.length);
    }
    const [head, ...mid] = chain;
    const encl = enclosing(a, pos.lineNumber);
    if ((head === "self" || head === "cls") && !mid.length) {
      let cls = encl;
      while (cls && cls.kind !== "class") cls = cls.parent;
      const hit = cls && memberOf(a, cls, name);
      if (hit) return loc(file, hit.line, hit.col, hit.name.length);
    } else {
      const b = lookup(a, head, pos.lineNumber);
      if (b?.kind === "import") {
        const t = await importTarget(monaco, file, b, [...mid, name]);
        if (t) return t;
      } else if (b?.block?.kind === "class" && !mid.length) {
        const hit = memberOf(a, b.block, name);
        if (hit) return loc(file, hit.line, hit.col, hit.name.length);
      }
    }
    // không rõ kiểu: lấy def/class/thuộc tính cùng tên trong file
    const any = a.binds.find((x) => x.name === name && (x.kind === "def" || x.kind === "class")) || a.binds.find((x) => x.name === name && x.kind === "attr");
    return any ? loc(file, any.line, any.col, any.name.length) : null;
  }

  // ---------- tô màu theo ngữ nghĩa: module đã import, tham số, hàm, biến ----------
  const LEGEND = { tokenTypes: ["namespace", "variable", "function"], tokenModifiers: ["parameter"] };
  function semanticTokens(monaco, model) {
    const a = analysisOf(monaco, model);
    const data = [];
    let pl = 0, pc = 0;
    const called = new Set();
    a.lines.forEach((L) => {
      for (const r of L.code.matchAll(/\b(\w+)\s*\(/g)) called.add(r[1]);
    });
    a.lines.forEach((L, li) => {
      const line = li + 1;
      for (let k = 0; k < L.toks.length; k++) {
        if (L.toks[k].type !== "identifier.python") continue;
        const s = L.toks[k].offset;
        const text = L.raw.slice(s, k + 1 < L.toks.length ? L.toks[k + 1].offset : L.raw.length);
        const b = lookup(a, text, line);
        // còn lại là biến (đỏ như One Dark Pro + Pylance), tên import được gọi như hàm thì là hàm
        let type = 1, mod = 0;
        if (b?.kind === "param") mod = 1;
        else if (b?.kind === "import") type = b.symbol && called.has(text) ? 2 : 0;
        else if (b?.kind === "def") type = 2;
        data.push(line - 1 - pl, line - 1 === pl ? s - pc : s, text.length, type, mod);
        pl = line - 1;
        pc = s;
      }
    });
    return { data: new Uint32Array(data) };
  }

  // ---------- đăng ký ----------
  const uriPaths = new Map(); // uri.toString() → đường dẫn Dash (cho cả ssh://)
  const uriOf = (monaco, p) => {
    const u = W.isRemote(p) ? monaco.Uri.parse(p) : monaco.Uri.file(p);
    uriPaths.set(u.toString(), p);
    return u;
  };
  W.setupPython = (monaco) => {
    monaco.languages.setMonarchTokensProvider("python", LANG);
    monaco.languages.registerDocumentSemanticTokensProvider("python", {
      getLegend: () => LEGEND,
      provideDocumentSemanticTokens: (model) => semanticTokens(monaco, model),
      releaseDocumentSemanticTokens() {},
    });
    monaco.languages.registerDefinitionProvider("python", {
      async provideDefinition(model, pos) {
        if (!model.dashPath) return null;
        const d = await definitionAt(monaco, model, pos).catch(() => null);
        if (!d) return null;
        return { uri: d.path === model.dashPath ? model.uri : uriOf(monaco, d.path), range: new monaco.Range(d.line, d.col, d.line, d.col + d.len) };
      },
    });
    // Định nghĩa ở file khác: mở bằng tab editor của Dash
    monaco.editor.registerEditorOpener({
      openCodeEditor(source, resource, sel) {
        const p = uriPaths.get(resource.toString()) || (resource.scheme === "file" ? resource.path : null);
        if (!p) return false;
        const line = sel?.startLineNumber || sel?.lineNumber || 1;
        const column = sel?.startColumn || sel?.column || 1;
        W.openFile(p, { line, column, endColumn: sel?.endColumn });
        return true;
      },
    });
  };
})();
