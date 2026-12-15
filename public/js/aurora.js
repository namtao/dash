/* Nền Aurora kiểu sơn loang: một canvas WebGL vẽ nhiễu "domain warping" (fbm lồng nhau),
   màu cực quang chảy và đổi chỗ chậm như sơn hòa nước. Vẽ ở độ phân giải thấp rồi phóng to
   (ảnh vốn mờ nên không thấy khác), tối đa 30 khung hình/giây, dừng khi tab bị ẩn.
   Không có WebGL thì giữ các vệt CSS trong #aurora như cũ. */
(function () {
  "use strict";
  const root = document.documentElement;
  const host = document.getElementById("aurora");
  if (!host) return;

  // Bảng màu: nền + 6 màu cực quang (mint, mận, xanh lục, lavender, hồng, vàng chanh)
  const PALETTES = {
    dark: {
      base: [23, 26, 44],
      colors: [[110, 231, 183], [194, 24, 91], [93, 255, 138], [180, 140, 255], [255, 111, 181], [217, 249, 157]],
      strength: 0.42,
    },
    light: {
      base: [244, 243, 249],
      colors: [[16, 185, 129], [219, 39, 119], [34, 197, 94], [139, 92, 246], [236, 72, 153], [163, 230, 53]],
      strength: 0.2,
    },
  };

  const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
  const FRAG = [
    "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif",
    "uniform vec2 uRes;uniform float uT;uniform vec3 uBase;uniform vec3 uC[6];uniform float uS;uniform float uGlass;",
    "float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}",
    // ô lưới lặp lại sau 289 ô để hàm băm sin() không mất chính xác khi chạy lâu
    "float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);",
    " vec2 a=mod(i,289.),b=mod(i+vec2(1.,0.),289.),c=mod(i+vec2(0.,1.),289.),d=mod(i+vec2(1.,1.),289.);",
    " return mix(mix(h(a),h(b),f.x),mix(h(c),h(d),f.x),f.y);}",
    "float fbm(vec2 p){float v=0.,a=.5;mat2 m=mat2(1.6,1.2,-1.2,1.6);",
    " for(int i=0;i<3;i++){v+=a*n(p);p=m*p;a*=.5;}return v/.875;}",
    "void main(){",
    " vec2 p=gl_FragCoord.xy/uRes.y*vec2(.75,.5);float t=uT;",
    // ba lớp nhiễu lồng nhau, uốn nhẹ: mảng màu to, mềm, trôi rất chậm như dải cực quang
    " vec2 q=vec2(fbm(p+vec2(0.,.03*t)),fbm(p+vec2(5.2,1.3)-.025*t));",
    " vec2 r=vec2(fbm(p+1.8*q+vec2(1.7,9.2)+.05*t),fbm(p+1.8*q+vec2(8.3,2.8)-.04*t));",
    " float f=fbm(p+1.4*r);",
    // chọn màu theo dòng chảy: mỗi vùng mang một màu, màu trôi dần sang vùng khác
    " float hue=fract(f*1.3+q.x*.7+r.y*.4+.003*t);",
    " vec3 col=vec3(0.);float ws=0.;",
    " for(int k=0;k<6;k++){float d=abs(hue-float(k)/6.);d=min(d,1.-d);float w=exp(-d*d*50.);col+=uC[k]*w;ws+=w;}",
    " col/=ws;",
    // độ đậm: chỗ đặc chỗ loãng như vệt sơn
    " float a=uS*smoothstep(.25,.85,f*.6+length(r)*.55);",
    " if(uGlass>.5){gl_FragColor=vec4(col*a,a);}else{gl_FragColor=vec4(mix(uBase,col,a),1.);}",
    "}",
  ].join("\n");

  let gl, prog, loc, canvas, raf = 0, last = 0, t = 0, running = false, slow = 1;

  function setup() {
    canvas = document.createElement("canvas");
    canvas.className = "aurora-paint";
    gl = canvas.getContext("webgl", { alpha: true, antialias: false, depth: false, powerPreference: "low-power" });
    if (!gl) return false;
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return false;
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    loc = {};
    for (const u of ["uRes", "uT", "uBase", "uC", "uS", "uGlass"]) loc[u] = gl.getUniformLocation(prog, u);
    canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); stop(); root.classList.remove("aurora-paint"); });
    host.appendChild(canvas);
    return true;
  }

  function applyPalette() {
    const pal = PALETTES[root.dataset.theme === "dark" ? "dark" : "light"];
    gl.uniform3fv(loc.uBase, pal.base.map((v) => v / 255));
    gl.uniform3fv(loc.uC, new Float32Array(pal.colors.flat().map((v) => v / 255)));
    // --aurora-i: 0 đến 100 (Settings → Background intensity); 50 là mức giữa bản đậm và bản nhạt
    const i = parseFloat(getComputedStyle(root).getPropertyValue("--aurora-i"));
    const k = (Number.isFinite(i) ? Math.min(100, Math.max(0, i)) : 50) / 50 * 0.75;
    gl.uniform1f(loc.uS, Math.min(0.9, pal.strength * k));
    gl.uniform1f(loc.uGlass, root.classList.contains("glass") ? 1 : 0);
  }

  function draw() {
    const w = canvas.clientWidth, hgt = canvas.clientHeight;
    if (!w || !hgt) return; // iframe/tab đang ẩn
    // ~1/4 kích thước hiển thị, tối đa 480px chiều ngang: đủ mịn vì ảnh vốn mờ
    const k = Math.min(0.25, 480 / w);
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(hgt * k));
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    gl.viewport(0, 0, cw, ch);
    gl.uniform2f(loc.uRes, cw, ch);
    gl.uniform1f(loc.uT, t);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function speed() {
    // --aurora-t: slow 2, normal 1, fast 0.5 (Settings → Background motion)
    const v = parseFloat(getComputedStyle(root).getPropertyValue("--aurora-t"));
    return v > 0 ? v : 1;
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (now - last < 33) return; // ~30 khung hình/giây
    const dt = last ? Math.min(now - last, 100) : 0;
    last = now;
    if (document.hidden) return;
    t += (dt / 1000) / slow;
    if (t > 1e5) t = 0; // ~7 giờ thì quay về, tránh số quá lớn trong shader
    draw();
  }

  function stop() { cancelAnimationFrame(raf); raf = 0; running = false; }

  const reduce = window.matchMedia ? matchMedia("(prefers-reduced-motion: reduce)") : null;

  function sync() {
    const on = root.classList.contains("aurora") && !(root.classList.contains("glass") && root.classList.contains("has-bg"));
    if (!on) { stop(); return; }
    applyPalette();
    slow = speed();
    const still = root.classList.contains("aurora-still") || (reduce && reduce.matches);
    if (still) { stop(); draw(); return; }
    if (!running) { running = true; last = 0; raf = requestAnimationFrame(frame); }
  }

  if (!setup()) { if (canvas) canvas.remove(); return; }
  t = Math.random() * 200; // mỗi lần mở một hình khác
  root.classList.add("aurora-paint");
  new MutationObserver(sync).observe(root, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
  if (reduce && reduce.addEventListener) reduce.addEventListener("change", sync);
  window.addEventListener("resize", () => { if (!running) draw(); });
  sync();
})();
