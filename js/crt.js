// CRT screen.
// Two canvases: one behind the page (indigo tube, vignette, moving grain)
// and one in front (curved bezel and edge shadow). Page content stays
// ordinary HTML in between, so text, links and video work as usual.

(function () {
  var SETTINGS = {
    curve: 0.01,         // how far the screen edges bow outward (both directions)
    curveSides: 0.015,   // left/right bow; null = use curve
    curveTop: 0.02,      // top/bottom bow; null = use curve
    corner: 1.2,         // corner roundness (1 = default)
    bezel: 0.5,          // thickness of the black border (1 = default)
    vigTop: 1.1,         // extra darkening at the top and bottom (1 = even)
    edgeGlow: 0.25,      // light along the inside of the screen edge
    glowWidth: 22,       // how far that light reaches, in pixels
    glowTopBottom: 0.2,  // how much of it shows at the top and bottom (sides = 1)
    glowColor: "#A08CFF",
    rim: 0,              // red / green / violet convergence fringe on the screen edge
    rimSpread: 1.6,      // how far apart those colour lines sit
    edgeSoft: 4,         // how soft the screen's outer edge is, in pixels
    grain: 0.06,         // grain strength
    grainFps: 24,        // grain refresh rate; 0 = still grain
    vignette: 1.3,       // edge darkening
    top: "#000000",      // gradient, top of the screen (set equal to bottom for a solid colour)
    bottom: "#000AFF",   // gradient, bottom of the screen
    blend: 1.1,          // >1 keeps the top colour longer
    glow: 0.3,           // soft brighter haze behind the logo and menu
    edgeShade: 0.26,     // shadow just inside the bezel, over the content
    edgeWidth: 70,       // how far that shadow reaches, in pixels
    contentVignette: 0,  // broad darkening over the content toward the edges
    image: null          // optional background picture instead of the gradient
  };
  var bgImg = document.querySelector(".backdrop img");
  if (bgImg) SETTINGS.image = bgImg;

  function rgb(hex) {
    var n = parseInt(hex.replace("#", ""), 16);
    return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
  }
  window.CRT_SETTINGS = SETTINGS;

  // Still grain on phones and tablets, and for anyone who asks for less motion.
  // (Each new grain frame makes the VHS filter re-process the whole screen.)
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    window.matchMedia("(hover: none) and (pointer: coarse)").matches;

  var VERT =
    "attribute vec2 a;" +
    "void main(){ gl_Position = vec4(a, 0.0, 1.0); }";

  // Shared helpers: barrel warp and the rounded screen shape, both in pixels.
  var COMMON =
    "precision highp float;" +
    "uniform vec2 res;" +
    "uniform vec2 curve;" +
    "uniform float margin;" +
    "uniform float radius;" +
    "vec2 warp(vec2 p){ return p * (1.0 + curve * (p.yx * p.yx) + 0.35 * curve * (p * p)); }" +
    "float screenDist(vec2 frag){" +
    "  vec2 p = frag / res * 2.0 - 1.0;" +
    "  vec2 q = warp(p) * res * 0.5;" +
    "  vec2 b = res * 0.5 - vec2(margin) - vec2(radius);" +
    "  vec2 d = abs(q) - b;" +
    "  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - radius;" +
    "}";

  var BACK =
    COMMON +
    "uniform float time;" +
    "uniform float grain;" +
    "uniform float vignette;" +
    "uniform float vigTop;" +
    "uniform float useTex;" +
    "uniform vec2 texSize;" +
    "uniform sampler2D tex;" +
    "uniform vec3 topCol;" +
    "uniform vec3 botCol;" +
    "uniform float blend;" +
    "uniform float glow;" +
    "float hash(vec2 p){" +
    "  vec3 p3 = fract(vec3(p.xyx) * 0.1031);" +
    "  p3 += dot(p3, p3.yzx + 33.33);" +
    "  return fract((p3.x + p3.y) * p3.z);" +
    "}" +
    "void main(){" +
    "  vec2 p = gl_FragCoord.xy / res * 2.0 - 1.0;" +
    "  vec2 q = warp(p);" +
    "  float r = length(q * vec2(0.95, vigTop));" +
    "  float fall = smoothstep(0.45, 1.35, r) * vignette;" +
    "  vec3 col;" +
    "  if (useTex > 0.5) {" +
    // cover-fit the picture, sampled through the same bulge as the bezel
    "    float sa = res.x / res.y, ia = texSize.x / texSize.y;" +
    "    vec2 uv = q * 0.5;" +
    "    if (sa > ia) uv.y *= ia / sa; else uv.x *= sa / ia;" +
    "    col = texture2D(tex, uv + 0.5).rgb * (1.0 - 0.55 * fall);" +
    "  } else {" +
    // vertical gradient, bent by the same bulge so it follows the glass
    "    float t = pow(clamp(0.5 - q.y * 0.5, 0.0, 1.0), blend);" +
    "    vec2 g = (p - vec2(0.0, 0.42)) * vec2(0.8, 1.1);" +
    "    vec3 haze = vec3(0.08, 0.08, 0.03) * glow * exp(-dot(g, g) / 0.35);" +
    "    col = (mix(topCol, botCol, t) + haze) * (1.0 - 0.55 * fall);" +
    "  }" +
    "  float n = hash(gl_FragCoord.xy + floor(time) * vec2(37.0, 17.0)) - 0.5;" +
    "  col += n * grain;" +
    "  gl_FragColor = vec4(col, 1.0);" +
    "}";

  var FRONT =
    COMMON +
    "uniform float dpr;" +
    "uniform float edgeShade;" +
    "uniform float edgeWidth;" +
    "uniform float contentVig;" +
    "uniform float edgeGlow;" +
    "uniform float glowWidth;" +
    "uniform float glowTB;" +
    "uniform vec3 glowCol;" +
    "uniform float rimAmt;" +
    "uniform float rimSpread;" +
    "uniform float edgeSoft;" +
    "float line(float d, float at, float w){ return exp(-pow((d - at) / w, 2.0)); }" +
    "void main(){" +
    "  float d = screenDist(gl_FragCoord.xy);" +
    "  float bezel = smoothstep(-edgeSoft * dpr, edgeSoft * dpr, d);" +
    "  float shade = smoothstep(-edgeWidth * dpr, 0.0, d) * edgeShade;" +
    "  vec2 p = gl_FragCoord.xy / res * 2.0 - 1.0;" +
    "  shade = max(shade, smoothstep(0.45, 1.45, length(warp(p))) * contentVig);" +
    "  float a = max(bezel, shade);" +
    // faint grey glass rim (as before)
    "  vec3 light = vec3(line(d, -2.0 * dpr, 1.4 * dpr) * 0.10) * a;" +
    // glow hugging the inside of the edge, strongest on the left and right
    "  float inside = 1.0 - bezel;" +
    "  float side = mix(glowTB, 1.0, smoothstep(0.35, 0.95, abs(p.x)));" +
    "  float g = exp(min(d, 0.0) / (glowWidth * dpr)) * side * edgeGlow * inside;" +
    "  light += glowCol * g;" +
    // convergence fringe: red outermost, then green, then violet
    "  float s = rimSpread * dpr;" +
    "  light += (vec3(0.85, 0.30, 0.06) * line(d, -1.0 * s, 1.6 * s)" +
    "          + vec3(0.30, 0.95, 0.20) * line(d, -3.4 * s, 2.0 * s)" +
    "          + vec3(0.70, 0.50, 1.00) * line(d, -7.0 * s, 3.5 * s)) * rimAmt * 0.5 * inside * mix(0.35, 1.0, smoothstep(0.35, 0.95, abs(p.x)));" +
    // black bezel and shadow keep their alpha; the light is added on top
    "  gl_FragColor = vec4(light, a);" +
    "}";

  function setup(canvas, frag) {
    var gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;
    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, frag));
    gl.linkProgram(prog);
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, "a");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    var u = {};
    ["res", "curve", "margin", "radius", "time", "grain", "vignette", "dpr", "useTex", "texSize", "tex", "topCol", "botCol", "blend", "glow", "edgeShade", "edgeWidth", "contentVig", "vigTop", "edgeGlow", "glowWidth", "glowTB", "glowCol", "rimAmt", "rimSpread", "edgeSoft"].forEach(function (n) {
      u[n] = gl.getUniformLocation(prog, n);
    });
    return { gl: gl, u: u, canvas: canvas };
  }

  var back = document.querySelector(".crt-back");
  var front = document.querySelector(".crt-front");
  if (!back || !front) return;

  var B, F;
  try {
    B = setup(back, BACK);
    F = setup(front, FRONT);
  } catch (e) {
    B = F = null;
  }
  if (!B || !F) return;               // no WebGL: the CSS fallback stays
  document.documentElement.classList.add("crt-on");

  var dims = {};
  var texReady = false, texW = 1, texH = 1;

  function loadTexture(img) {
    var gl = B.gl;
    var t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    texW = img.naturalWidth; texH = img.naturalHeight;
    texReady = true;
    drawBack(performance.now());
  }
  if (SETTINGS.image) {
    var img = SETTINGS.image;
    if (img.complete && img.naturalWidth) loadTexture(img);
    else img.addEventListener("load", function () { loadTexture(img); }, { once: true });
  }

  function geometry() {
    var w = window.innerWidth, h = window.innerHeight;
    var small = Math.min(w, h);
    return {
      w: w, h: h,
      margin: Math.max(4, Math.min(26, small * 0.022) * SETTINGS.bezel),
      radius: Math.max(18, Math.min(60, small * 0.055)) * SETTINGS.corner
    };
  }

  function size(ctx, scale) {
    var c = ctx.canvas;
    var pw = Math.round(dims.w * scale), ph = Math.round(dims.h * scale);
    if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
    ctx.gl.viewport(0, 0, pw, ph);
    return [pw, ph];
  }

  function uniforms(ctx, scale, px) {
    var gl = ctx.gl, u = ctx.u;
    gl.uniform2f(u.res, px[0], px[1]);
    var cx = SETTINGS.curveSides == null ? SETTINGS.curve : SETTINGS.curveSides;
    var cy = SETTINGS.curveTop == null ? SETTINGS.curve : SETTINGS.curveTop;
    gl.uniform2f(u.curve, cx, cy);
    gl.uniform1f(u.margin, dims.margin * scale);
    gl.uniform1f(u.radius, dims.radius * scale);
  }

  // Back layer: grain stays at roughly one dot per CSS pixel, like film.
  var backScale = 1;
  function drawBack(t) {
    var px = size(B, backScale);
    uniforms(B, backScale, px);
    var gl = B.gl, u = B.u;
    var fps = reduceMotion ? 0 : SETTINGS.grainFps;
    gl.uniform1f(u.time, fps > 0 ? Math.floor(t / 1000 * fps) : 0);
    gl.uniform1f(u.grain, SETTINGS.grain);
    gl.uniform1f(u.vignette, SETTINGS.vignette);
    gl.uniform1f(u.vigTop, SETTINGS.vigTop);
    gl.uniform1f(u.useTex, texReady ? 1 : 0);
    gl.uniform3fv(u.topCol, rgb(SETTINGS.top));
    gl.uniform3fv(u.botCol, rgb(SETTINGS.bottom));
    gl.uniform1f(u.blend, SETTINGS.blend);
    gl.uniform1f(u.glow, SETTINGS.glow);
    gl.uniform2f(u.texSize, texW, texH);
    gl.uniform1i(u.tex, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // Front layer: drawn sharp at full resolution, only when the size changes.
  function drawFront() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var px = size(F, dpr);
    uniforms(F, dpr, px);
    var gl = F.gl;
    gl.uniform1f(F.u.dpr, dpr);
    gl.uniform1f(F.u.edgeShade, SETTINGS.edgeShade);
    gl.uniform1f(F.u.edgeWidth, SETTINGS.edgeWidth);
    gl.uniform1f(F.u.contentVig, SETTINGS.contentVignette);
    gl.uniform1f(F.u.edgeGlow, SETTINGS.edgeGlow);
    gl.uniform1f(F.u.glowWidth, SETTINGS.glowWidth);
    gl.uniform1f(F.u.glowTB, SETTINGS.glowTopBottom);
    gl.uniform3fv(F.u.glowCol, rgb(SETTINGS.glowColor));
    gl.uniform1f(F.u.rimAmt, SETTINGS.rim);
    gl.uniform1f(F.u.rimSpread, SETTINGS.rimSpread);
    gl.uniform1f(F.u.edgeSoft, SETTINGS.edgeSoft);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function resize() {
    dims = geometry();
    drawFront();
    drawBack(performance.now());
  }
  window.addEventListener("resize", resize);
  window.CRT_REDRAW = resize;
  resize();

  var last = 0;
  function loop(t) {
    var fps = reduceMotion ? 0 : SETTINGS.grainFps;
    if (fps > 0 && !document.hidden && t - last >= 1000 / fps) {
      last = t;
      drawBack(t);
    }
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
