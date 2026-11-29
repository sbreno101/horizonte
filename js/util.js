/* HORIZONTE — utilitários compartilhados: matemática, ruído 3D, GLSL comum, estrelas, céu */
(() => {
  const T = THREE;
  const H = (window.H = window.H || {});

  /* ---------- matemática ---------- */
  H.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  H.lerp = (a, b, t) => a + (b - a) * t;
  H.range = (x, a, b) => H.clamp((x - a) / (b - a), 0, 1);
  H.smooth = (a, b, x) => { const t = H.range(x, a, b); return t * t * (3 - 2 * t); };
  H.damp = (a, b, lambda, dt) => H.lerp(a, b, 1 - Math.exp(-lambda * dt));
  H.ease = {
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    in: (t) => t * t * t,
    sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  };
  // cede o controle sem depender de requestAnimationFrame (que para em abas ocultas)
  const _mc = new MessageChannel(), _q = [];
  _mc.port1.onmessage = () => { const f = _q.shift(); if (f) f(); };
  H.frame = () => new Promise((r) => { _q.push(r); _mc.port2.postMessage(0); });

  // gerador pseudo-aleatório determinístico (mulberry32)
  H.rng = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  H.gauss = (r) => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };

  // Catmull-Rom com tempos-chave: points[i] em times[i]
  H.keyPath = (points, times) => {
    const P = points.map((p) => new T.Vector3().fromArray(p));
    const out = new T.Vector3();
    return (t) => {
      t = H.clamp(t, times[0], times[times.length - 1]);
      let i = 0;
      while (i < times.length - 2 && t > times[i + 1]) i++;
      const u = H.ease.sine(H.range(t, times[i], times[i + 1]));
      const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
      const u2 = u * u, u3 = u2 * u;
      for (const k of ['x', 'y', 'z']) {
        out[k] = 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * u3);
      }
      return out;
    };
  };
  H.keyNum = (values, times, easing = H.ease.sine) => (t) => {
    t = H.clamp(t, times[0], times[times.length - 1]);
    let i = 0;
    while (i < times.length - 2 && t > times[i + 1]) i++;
    return H.lerp(values[i], values[i + 1], easing(H.range(t, times[i], times[i + 1])));
  };

  /* ---------- uniforms compartilhados ---------- */
  H.U = {
    uTime: { value: 0 },
    uPR: { value: 1 },
    uRes: { value: new T.Vector2(1, 1) },
    uNoise: { value: null },
  };
  // fator de projeção (pixels por unidade de mundo a distância 1)
  H.projK = (cam, h) => (h || H.U.uRes.value.y) / (2 * Math.tan(T.MathUtils.degToRad(cam.fov) / 2));

  /* ---------- textura de ruído 3D (RGBA, periódica) ---------- */
  H.makeNoiseTexture = (N = 64) => {
    const rnd = H.rng(9001);
    const octs = [ { c: 8, w: 0.62 }, { c: 16, w: 0.38 } ];
    const out = new Float32Array(N * N * N * 4);
    const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    for (let ch = 0; ch < 4; ch++) {
      for (const o of octs) {
        const c = o.c, cs = N / c;
        const L = new Float32Array(c * c * c);
        for (let i = 0; i < L.length; i++) L[i] = rnd();
        const i0 = new Int32Array(N), i1 = new Int32Array(N), wt = new Float32Array(N);
        for (let x = 0; x < N; x++) {
          const f = x / cs, fi = Math.floor(f);
          i0[x] = fi % c; i1[x] = (fi + 1) % c; wt[x] = q(f - fi);
        }
        for (let z = 0; z < N; z++) {
          const z0 = i0[z] * c * c, z1 = i1[z] * c * c, wz = wt[z];
          for (let y = 0; y < N; y++) {
            const y0 = i0[y] * c, y1 = i1[y] * c, wy = wt[y];
            const base = (z * N * N + y * N) * 4 + ch;
            for (let x = 0; x < N; x++) {
              const x0 = i0[x], x1 = i1[x], wx = wt[x];
              const a = L[z0 + y0 + x0] + (L[z0 + y0 + x1] - L[z0 + y0 + x0]) * wx;
              const b = L[z0 + y1 + x0] + (L[z0 + y1 + x1] - L[z0 + y1 + x0]) * wx;
              const cc = L[z1 + y0 + x0] + (L[z1 + y0 + x1] - L[z1 + y0 + x0]) * wx;
              const d = L[z1 + y1 + x0] + (L[z1 + y1 + x1] - L[z1 + y1 + x0]) * wx;
              const ab = a + (b - a) * wy, cd = cc + (d - cc) * wy;
              out[base + x * 4] += o.w * (ab + (cd - ab) * wz);
            }
          }
        }
      }
      let mn = 1e9, mx = -1e9;
      for (let i = ch; i < out.length; i += 4) { mn = Math.min(mn, out[i]); mx = Math.max(mx, out[i]); }
      for (let i = ch; i < out.length; i += 4) out[i] = (out[i] - mn) / (mx - mn);
    }
    const half = new Uint16Array(out.length);
    for (let i = 0; i < out.length; i++) half[i] = T.DataUtils.toHalfFloat(out[i]);
    const tex = new T.Data3DTexture(half, N, N, N);
    tex.format = T.RGBAFormat;
    tex.type = T.HalfFloatType;
    tex.minFilter = tex.magFilter = T.LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = T.RepeatWrapping;
    tex.unpackAlignment = 1;
    tex.needsUpdate = true;
    return tex;
  };

  /* ---------- GLSL compartilhado ---------- */
  H.GLSL = {};
  H.GLSL.hash = /* glsl */ `
    float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    float hash13(vec3 p3){ p3 = fract(p3 * .1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
    vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
  `;
  H.GLSL.noise = /* glsl */ `
    uniform highp sampler3D uNoise;
    float n3(vec3 p){ return textureLod(uNoise, p, 0.0).r; }
    float fbm(vec3 p){
      float s = 0.0, a = 0.5;
      for (int i = 0; i < 5; i++){ s += a * textureLod(uNoise, p, 0.0).r; p = p * 2.03 + vec3(0.31, 0.17, 0.53); a *= 0.5; }
      return (s / 0.97 - 0.5) * 2.0 + 0.5;
    }
    float fbm3(vec3 p){
      float s = 0.0, a = 0.5;
      for (int i = 0; i < 3; i++){ s += a * textureLod(uNoise, p, 0.0).r; p = p * 2.03 + vec3(0.31, 0.17, 0.53); a *= 0.5; }
      return (s / 0.875 - 0.5) * 2.0 + 0.5;
    }
  `;
  // campo estelar procedural por direção (precisa de hash + uPixAng)
  H.GLSL.stars = /* glsl */ `
    vec3 starLayer(vec3 d, float scale, float thr, float px){
      vec3 p = d * scale; vec3 id = floor(p); vec3 f = fract(p);
      float h = hash13(id);
      if (h < thr) return vec3(0.0);
      vec3 o = hash33(id + 7.1) * 0.6 + 0.2;
      float dist = length(f - o);
      float br = pow((h - thr) / (1.0 - thr), 2.5);
      float tmp = hash13(id + 3.3);
      vec3 col = mix(vec3(1.0, 0.66, 0.42), vec3(0.68, 0.8, 1.0), tmp);
      col = mix(col, vec3(1.0), 0.35);
      float rad = max(px * scale * 0.9, 0.035);
      float k = (0.035 * 0.035) / (rad * rad);
      return col * br * exp(-(dist * dist) / (rad * rad)) * k * 3.0;
    }
    vec3 starfield(vec3 d, float px){
      return starLayer(d, 55.0, 0.94, px) * 3.0 + starLayer(d, 130.0, 0.87, px) + starLayer(d, 290.0, 0.8, px) * 0.5;
    }
  `;
  H.GLSL.fsVert = /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
  `;

  H.fsMesh = (material) => {
    const m = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    m.frustumCulled = false;
    return m;
  };

  /* ---------- estrelas (Points) ---------- */
  const starVert = /* glsl */ `
    attribute vec3 aColor; attribute float aSize; attribute float aSeed;
    uniform float uTime, uPR, uOpacity, uK, uTw;
    varying vec3 vColor;
    void main(){
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mv;
      float s = aSize * uPR;
      #ifdef ATTEN
        s = aSize * uK / max(-mv.z, 0.01);
      #endif
      float b = 1.0;
      if (s < 1.6) { b = (s * s) / 2.56; s = 1.6; }
      gl_PointSize = min(s, 96.0);
      float tw = 1.0 - uTw + uTw * (0.5 + 0.5 * sin(uTime * (1.2 + aSeed * 3.0) + aSeed * 100.0));
      vColor = aColor * b * tw * uOpacity;
      #ifdef ATTEN
        vColor *= smoothstep(0.5, 5.0, -mv.z);
      #endif
    }
  `;
  const starFrag = /* glsl */ `
    varying vec3 vColor;
    void main(){
      vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0;
      float a = exp(-d2 * 6.0) + exp(-sqrt(d2) * 5.0) * 0.18;
      a *= 1.0 - smoothstep(0.75, 1.0, d2);
      gl_FragColor = vec4(vColor * a, 1.0);
    }
  `;
  H.starColor = (r) => {
    const t = r();
    if (t < 0.1) return [1.0, 0.55, 0.35];
    if (t < 0.32) return [1.0, 0.78, 0.55];
    if (t < 0.7) return [1.0, 0.96, 0.9];
    return [0.7, 0.82, 1.0];
  };
  H.makeStars = (o) => {
    const { count = 5000, rMin = 1500, rMax = 1800, seed = 1, sizeMin = 1.0, sizeMax = 3.4, bright = 1, atten = false, box = null } = o;
    const r = H.rng(seed);
    const pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
    const size = new Float32Array(count), sd = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      if (box) {
        pos[i * 3] = (r() - 0.5) * box[0]; pos[i * 3 + 1] = (r() - 0.5) * box[1]; pos[i * 3 + 2] = -r() * box[2];
      } else {
        let x = H.gauss(r), y = H.gauss(r), z = H.gauss(r);
        const l = Math.hypot(x, y, z) || 1, rad = rMin + (rMax - rMin) * r();
        pos[i * 3] = (x / l) * rad; pos[i * 3 + 1] = (y / l) * rad; pos[i * 3 + 2] = (z / l) * rad;
      }
      const m = Math.pow(r(), 6.0);
      size[i] = sizeMin + (sizeMax - sizeMin) * m;
      const b = (0.18 + 2.6 * m) * bright;
      const c = H.starColor(r);
      col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
      sd[i] = r();
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new T.BufferAttribute(col, 3));
    g.setAttribute('aSize', new T.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new T.BufferAttribute(sd, 1));
    const mat = new T.ShaderMaterial({
      uniforms: { uTime: H.U.uTime, uPR: H.U.uPR, uOpacity: { value: 1 }, uK: { value: 500 }, uTw: { value: o.twinkle ?? 0.22 } },
      vertexShader: starVert, fragmentShader: starFrag,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      defines: atten ? { ATTEN: 1 } : {},
    });
    const p = new T.Points(g, mat);
    p.frustumCulled = false;
    return p;
  };

  /* ---------- cúpula celeste (faixa galáctica difusa) ---------- */
  H.makeSky = (o = {}) => {
    const mat = new T.ShaderMaterial({
      uniforms: {
        uNoise: H.U.uNoise,
        uBandN: { value: new T.Vector3(...(o.bandN || [0.25, 1, 0.3])).normalize() },
        uBandW: { value: o.bandW ?? 0.22 },
        uC1: { value: new T.Color(...(o.c1 || [0.35, 0.3, 0.6])) },
        uC2: { value: new T.Color(...(o.c2 || [0.95, 0.65, 0.45])) },
        uGlow: { value: new T.Color(...(o.glow || [0.02, 0.03, 0.07])) },
        uInt: { value: o.int ?? 0.3 },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec3 vDir;
        void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vDir;
        uniform vec3 uBandN, uC1, uC2, uGlow; uniform float uBandW, uInt, uOpacity;
        ${H.GLSL.hash}
        ${H.GLSL.noise}
        void main(){
          vec3 d = normalize(vDir);
          float b = dot(d, uBandN);
          float band = exp(-b * b / (uBandW * uBandW));
          float n = fbm(d * 1.6 + 2.0);
          float n2 = fbm3(d * 3.5 + 7.0);
          float dust = smoothstep(0.5, 0.75, n3(d * 2.6 + 4.0)) * band;
          float fine = fbm3(d * 9.0 + 1.3);
          vec3 c = mix(uC1, uC2, smoothstep(0.3, 0.8, n2)) * band * pow(smoothstep(0.35, 0.95, n * 0.7 + fine * 0.3), 1.6) * uInt * 0.45;
          c *= 1.0 - dust * 0.85;
          c += uGlow * (0.3 + n * 0.7);
          c += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
          gl_FragColor = vec4(max(c, 0.0) * uOpacity, 1.0);
        }
      `,
      side: T.BackSide, depthWrite: false, depthTest: false,
    });
    const m = new T.Mesh(new T.SphereGeometry(2000, 48, 24), mat);
    m.renderOrder = -10;
    m.frustumCulled = false;
    return m;
  };

  /* ---------- brilho (billboard) ---------- */
  H.makeGlow = (o = {}) => {
    const mat = new T.ShaderMaterial({
      uniforms: {
        uColor: { value: new T.Color(...(o.color || [1, 0.8, 0.6])) },
        uInt: { value: o.intensity ?? 3 },
        uSize: { value: o.size ?? 10 },
        uCore: { value: o.core ?? 40 },
        uHalo: { value: o.halo ?? 6 },
        uStreak: { value: o.streak ?? 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv; uniform float uSize;
        void main(){
          vUv = uv;
          vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          mv.xy += position.xy * uSize;
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform vec3 uColor; uniform float uInt, uCore, uHalo, uStreak, uOpacity;
        void main(){
          vec2 c = (vUv - 0.5) * 2.0; float r = length(c);
          float g = exp(-r * r * uCore) * 4.0 + exp(-r * uHalo) * 0.6;
          g += uStreak * exp(-abs(c.y) * 90.0) * exp(-abs(c.x) * 2.2);
          g *= 1.0 - smoothstep(0.85, 1.0, r);
          gl_FragColor = vec4(uColor * g * uInt * uOpacity, 1.0);
        }
      `,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      depthTest: o.depthTest ?? true,
    });
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), mat);
    m.frustumCulled = false;
    return m;
  };

  /* ---------- câmera com rolagem ---------- */
  const _f = new T.Vector3(), _up = new T.Vector3();
  H.aimCamera = (cam, pos, target, roll = 0, up = null) => {
    cam.position.copy(pos);
    cam.up.copy(up || _up.set(0, 1, 0));
    cam.lookAt(target);
    if (roll) cam.rotateZ(roll);
    cam.updateMatrixWorld();
    void _f;
  };

  // projeção de um ponto 3D para coordenadas CSS
  const _v = new T.Vector3();
  H.project = (cam, p, w, h) => {
    _v.copy(p).project(cam);
    return { x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, behind: _v.z > 1 || _v.z < -1 };
  };

  // parâmetros padrão de pós-processamento
  H.post = (o = {}) => Object.assign({ exposure: 1, bloom: 0.9, radius: 0.6, threshold: 0.6, ca: 0.6, vignette: 0.9, grain: 0.045, fade: 0, flash: 0, stretch: 0, warp: 0 }, o);
})();
