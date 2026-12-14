/* Shared WebGL background: orthographic glass, composited back to front. */
(() => {
  if (glide.print || glide.embed) return;
  const veil = document.getElementById("docs-veil");
  const canvas = document.getElementById("docs-glass");
  const nav = document.getElementById("docs-nav");
  // Back to front. Each palette pairs its dominant hue with warm and cool accents.
  const palettes = {
    pearl:   { name: "Pearl",   colors: ["#f0b892", "#a3b7d3", "#a9dfd7", "#b6a5dc", "#edacb2", "#b2cfe6"] },
    glacier: { name: "Glacier", colors: ["#ff7656", "#44b7f9", "#50dec9", "#9973eb", "#ffb445", "#58c6f2"] },
    iris:    { name: "Iris",    colors: ["#ff9343", "#975dfa", "#76c6ff", "#56d5c2", "#ff6485", "#ad8bf8"] },
    lagoon:  { name: "Lagoon",  colors: ["#ff705e", "#22ceb6", "#6e90ed", "#27c9e8", "#ffae34", "#48d9ac"] },
    rose:    { name: "Rose",    colors: ["#53cde5", "#eb659e", "#ffa860", "#997bee", "#64d4c1", "#ff8a94"] },
    amber:   { name: "Amber",   colors: ["#659aff", "#ffb43e", "#ef7378", "#9685f6", "#39cdbd", "#ff9c48"] },
  };
  let palette = "glacier";
  try {
    const saved = localStorage.getItem("glide-docs-glass");
    if (Object.hasOwn(palettes, saved)) palette = saved;
  } catch {}

  const controls = document.createElement("div");
  controls.className = "background-controls";
  const label = document.createElement("label");
  label.htmlFor = "docs-glass-palette";
  label.textContent = "Glass color";
  const select = document.createElement("select");
  select.id = label.htmlFor;
  for (const [value, item] of Object.entries(palettes)) {
    select.add(new Option(item.name, value));
  }
  select.value = palette;
  const preview = document.createElement("button");
  preview.type = "button";
  preview.className = "glass-preview";
  preview.textContent = "Show background";
  preview.setAttribute("aria-pressed", "false");
  const motion = nav.querySelector(".motion-toggle");
  controls.append(label, select, preview, motion);
  nav.append(controls);

  const vertexSource = `#version 300 es
    void main() {
      vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
      gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
    }`;
  const fragmentSource = `#version 300 es
    precision highp float;
    uniform sampler2D u_back;
    uniform vec2 u_resolution;
    uniform vec3 u_base, u_tints[6];
    uniform float u_time, u_dark, u_strength;
    uniform int u_layer;
    out vec4 fragColor;

    const vec2 sheets[6] = vec2[6](
      vec2(-2.65,  0.85), vec2( 1.55, -2.10), vec2( 2.80,  1.35),
      vec2(-1.20, -1.85), vec2(-0.75,  2.55), vec2( 2.05, -0.60)
    );
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }
    float roundedBox(vec2 p, vec2 size) {
      vec2 q = abs(p) - size + 0.13;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.13;
    }
    vec3 backdrop(vec2 uv) {
      float light = exp(-dot((uv - vec2(0.77, 0.74)) * vec2(1.1, 1.0),
                            (uv - vec2(0.77, 0.74)) * vec2(1.1, 1.0)) * 4.0);
      return mix(u_base, u_tints[5], light * mix(0.07, 0.025, u_dark));
    }
    // Six overlapping spectral bands, violet to red. Normalize the response
    // per channel so uniform light stays neutral even after several passes.
    const vec3 spectrum[6] = vec3[6](
      vec3(0.16, 0.01, 0.86), vec3(0.01, 0.28, 1.00),
      vec3(0.00, 0.92, 0.45), vec3(0.48, 1.00, 0.04),
      vec3(1.00, 0.48, 0.00), vec3(0.96, 0.04, 0.01)
    );
    vec3 disperse(vec2 uv, vec2 direction, float spread) {
      vec3 light = vec3(0.0), response = vec3(0.0), depth = vec3(0.0);
      vec2 blur = vec2(-direction.y, direction.x) * 2.4 / u_resolution;
      for (int i = 0; i < 6; ++i) {
        // Cauchy dispersion relative to green, with wavelengths in micrometers.
        float wavelength = 0.43 + float(i) * 0.045;
        float bend = 1.0 / (wavelength * wavelength) - 1.0 / (0.55 * 0.55);
        vec2 pos = uv + direction * bend * spread / u_resolution;
        vec4 sampleLight = (texture(u_back, pos + blur) + texture(u_back, pos - blur)) * 0.5;
        light += spectrum[i] * sampleLight.rgb;
        depth += spectrum[i] * sampleLight.a;
        response += spectrum[i];
      }
      // Alpha stores the accumulated glass thickness. Only rays crossing a
      // buried edge differ in thickness and produce a colored fringe.
      depth /= response;
      vec3 fringe = depth - vec3(dot(depth, vec3(1.0 / 3.0)));
      // Tame bright yellow-to-red fringes as they build up through the stack.
      float warmth = smoothstep(0.0, 0.065, fringe.r - fringe.b);
      return light / response + fringe * mix(0.80, 0.56, warmth);
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / u_resolution;
      if (u_layer < 0) {
        fragColor = vec4(backdrop(uv), 0.0);
        return;
      }
      vec4 back = texture(u_back, uv);
      vec3 color = back.rgb;
      // A true isometric camera: equal angles to all three world axes.
      vec3 right = vec3(0.70710678, 0.0, -0.70710678);
      vec3 up = vec3(-0.40824829, 0.81649658, -0.40824829);
      vec3 ray = vec3(-0.57735027);
      float viewHeight = 5.2;
      float aspect = u_resolution.x / u_resolution.y;
      vec2 screen = (uv - 0.5) * vec2(aspect, 1.0) * viewHeight;
      screen -= vec2(0.65, 0.12);
      vec3 origin = vec3(6.0, 6.5, 6.0) + right * screen.x + up * screen.y;
      float layer = float(u_layer);
      float height = (layer - 2.5) * 0.34;
      // Plates translate on their own plane; the camera and orientation stay fixed.
      float drift = u_time * 1.8;
      vec2 center = sheets[u_layer] + vec2(
        sin(drift * 0.075 + layer * 1.17) * 0.62,
        cos(drift * 0.058 + layer * 0.93) * 0.46
      );
      // Oversized sheets extend beyond the viewport, including on wide displays.
      vec2 size = vec2(4.6, 3.3) * max(1.0, aspect / 1.8);
      vec3 topHit = origin + ray * ((height - origin.y) / ray.y);
      vec3 bottomHit = origin + ray * ((height - 0.065 - origin.y) / ray.y);
      vec2 p = topHit.xz - center;
      float d = roundedBox(p, size);
      float bottom = roundedBox(bottomHit.xz - center, size);
      float feather = max(0.055, viewHeight / u_resolution.y * 2.0);
      float face = 1.0 - smoothstep(-feather, feather, d);
      float side = max(0.0, 1.0 - smoothstep(-feather, feather, bottom) - face);
      float shadow = (1.0 - smoothstep(-0.02, 0.19, bottom)) * (1.0 - face);
      color *= 1.0 - shadow * mix(0.016, 0.036, u_dark);
      vec3 tint = u_tints[u_layer];
      if (face > 0.0) {
        vec2 normal = normalize(p / (size * size) + vec2(0.001));
        vec2 projected = vec2(0.707 * (normal.x - normal.y), -0.408 * (normal.x + normal.y));
        float rim = exp(-abs(d) * 23.0);
        float grain = hash(floor(p * 150.0)) - 0.5;
        vec2 direction = normalize(vec2(0.25, -1.0) + projected * 0.68);
        vec2 refracted = uv + projected * (0.002 + rim * 0.004) + grain * 0.0015;
        float spread = clamp(u_resolution.y * 0.010, 4.0, 12.0) * (1.0 + rim * 0.4);
        vec3 glass = u_layer == 0 ? color : disperse(refracted, direction, spread);
        // Let the outward ends carry more color, leaving the shared center clear.
        float wash = smoothstep(0.0, 0.85, dot(p / size, normalize(sheets[u_layer])));
        glass = mix(glass, tint, mix(0.055, 0.072, u_dark) + wash * 0.11);
        // Broad diffuse reflection and fine, stable surface grain suggest ground glass.
        float band = (p.x * 0.42 + p.y * 0.7 + 0.2) * 0.7;
        float sheen = exp(-band * band);
        glass = mix(glass, vec3(1.0), sheen * mix(0.044, 0.022, u_dark));
        glass += grain * mix(0.008, 0.005, u_dark);
        float edge = (d + 0.018) / feather;
        float highlight = exp(-edge * edge);
        glass = mix(glass, mix(tint, vec3(1.0), 0.7), highlight * 0.08);
        color = mix(color, glass, face * 0.85);
      }
      color = mix(color, mix(color * 0.92, tint, 0.18), side * 0.24);
      if (u_layer == 5) color = mix(backdrop(uv), color, u_strength);
      fragColor = vec4(color, u_layer == 5 ? 1.0 : back.a + face / 6.0);
    }`;

  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const appearance = matchMedia("(prefers-color-scheme: dark)");
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false });
  let program;
  let targets = [];
  let uniforms = {};
  let frame = 0;
  let time = 0;
  let previous = 0;
  let lost = false;
  let printing = false;
  let pageHidden = false;
  let base = [0.96, 0.98, 1];
  let dark = 0;
  let tints;

  const rgb = hex => hex.match(/[a-f\d]{2}/gi).map(v => parseInt(v, 16) / 255);
  function readColors() {
    const values = getComputedStyle(veil).backgroundColor.match(/[\d.]+/g);
    if (values) base = values.slice(0, 3).map(v => Number(v) / 255);
    dark = base[0] * 0.2126 + base[1] * 0.7152 + base[2] * 0.0722 < 0.4 ? 1 : 0;
    const { colors } = palettes[palette];
    tints = colors.flatMap(rgb);
    veil.style.setProperty("--glass-tint", colors[0]);
    veil.style.setProperty("--glass-tint-secondary", colors[1]);
    veil.dataset.palette = palette;
  }
  function releaseTargets() {
    for (const { texture, framebuffer } of targets) {
      gl.deleteTexture(texture);
      gl.deleteFramebuffer(framebuffer);
    }
    targets = [];
  }
  function allocate() {
    const { width, height } = veil.getBoundingClientRect();
    if (!width || !height) return;
    const scale = Math.min(devicePixelRatio || 1, 1.5, Math.sqrt(1200000 / (width * height)));
    const w = Math.max(1, Math.round(width * scale));
    const h = Math.max(1, Math.round(height * scale));
    if (canvas.width === w && canvas.height === h && targets.length) return;
    canvas.width = w;
    canvas.height = h;
    releaseTargets();
    for (let i = 0; i < 2; i++) {
      const texture = gl.createTexture();
      const framebuffer = gl.createFramebuffer();
      targets.push({ texture, framebuffer });
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error("Glass framebuffer unavailable");
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  function initialize() {
    const shaders = [];
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      }
      program = gl.createProgram();
      for (const shader of shaders) gl.attachShader(program, shader);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      for (const name of ["back", "resolution", "base", "tints", "time", "dark", "strength", "layer"]) {
        uniforms[name] = gl.getUniformLocation(program, "u_" + name);
      }
      allocate();
      canvas.hidden = false;
      veil.dataset.renderer = "webgl";
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }
  function fallback(error) {
    cancelAnimationFrame(frame);
    if (gl && !lost) {
      releaseTargets();
      if (program) gl.deleteProgram(program);
    }
    program = null;
    canvas.hidden = true;
    veil.dataset.renderer = "fallback";
    motion.disabled = true;
    motion.textContent = "Static background";
    if (error) console.warn("glide docs: glass background unavailable", error);
  }
  function draw() {
    if (!program || lost || !targets.length) return;
    gl.useProgram(program);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.uniform1i(uniforms.back, 0);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
    gl.uniform3fv(uniforms.base, base);
    gl.uniform3fv(uniforms.tints, tints);
    gl.uniform1f(uniforms.time, time);
    gl.uniform1f(uniforms.dark, dark);
    gl.uniform1f(uniforms.strength, document.body.classList.contains("docs-preview") ? 1 : 0.64);
    // The first pass paints the backdrop. Each subsequent pass frosts the layers below it.
    let source = 1;
    for (let layer = -1; layer < 6; layer++) {
      const destination = 1 - source;
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer === 5 ? null : targets[destination].framebuffer);
      gl.bindTexture(gl.TEXTURE_2D, targets[source].texture);
      gl.uniform1i(uniforms.layer, layer);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      source = destination;
    }
  }
  function canAnimate() {
    return program && !lost && !printing && !pageHidden && !document.hidden &&
      !document.documentElement.classList.contains("glide-print") && !reduced.matches && !veil.classList.contains("paused");
  }
  function tick(now) {
    frame = 0;
    if (!canAnimate()) return;
    if (!previous || now - previous >= 1000 / 30) {
      if (previous) time += Math.min((now - previous) / 1000, 0.1);
      previous = now;
      draw();
    }
    frame = requestAnimationFrame(tick);
  }
  function refresh() {
    cancelAnimationFrame(frame);
    frame = 0;
    previous = 0;
    readColors();
    if (program && !lost && !document.hidden && !printing) draw();
    if (canAnimate()) frame = requestAnimationFrame(tick);
  }
  select.addEventListener("change", () => {
    palette = select.value;
    try { localStorage.setItem("glide-docs-glass", palette); } catch {}
    refresh();
  });
  preview.addEventListener("click", () => {
    const active = document.body.classList.toggle("docs-preview");
    preview.setAttribute("aria-pressed", String(active));
    preview.textContent = active ? "Show slides" : "Show background";
    refresh();
  });
  new MutationObserver(refresh).observe(veil, { attributes: true, attributeFilter: ["class"] });
  new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  reduced.addEventListener("change", refresh);
  appearance.addEventListener("change", refresh);
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("beforeprint", () => { printing = true; refresh(); });
  window.addEventListener("afterprint", () => { printing = false; refresh(); });
  window.addEventListener("pagehide", () => { pageHidden = true; refresh(); });
  window.addEventListener("pageshow", () => { pageHidden = false; refresh(); });
  canvas.addEventListener("webglcontextlost", event => {
    event.preventDefault();
    lost = true;
    canvas.hidden = true;
    cancelAnimationFrame(frame);
    veil.dataset.renderer = "fallback";
  });
  canvas.addEventListener("webglcontextrestored", () => {
    lost = false;
    targets = [];
    try { initialize(); refresh(); } catch (error) { fallback(error); }
  });
  new ResizeObserver(() => {
    if (!program || lost) return;
    try { allocate(); refresh(); } catch (error) { fallback(error); }
  }).observe(veil);
  glide.ready.then(() => {
    readColors();
    if (!gl) { fallback(); return; }
    try { initialize(); refresh(); } catch (error) { fallback(error); }
  }).catch(() => {});
})();
