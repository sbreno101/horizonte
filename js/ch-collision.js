/* IV — Colisão: simulação gravitacional (Toomre restrito) de duas galáxias, reversível pela rolagem */
(() => {
  const T = THREE, H = window.H;

  const vert = /* glsl */ `
    attribute vec3 aColor, aOff; attribute float aSize, aSeed;
    uniform float uK, uS, uBurst, uTime, uMinPx, uOpacity;
    varying vec3 vColor; varying float vSoft;
    void main(){
      vec3 p = (position + aOff) * uS;
      vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
      float s = aSize * uS * uK / max(-mv.z, 0.01);
      float b = 1.0; if (s < uMinPx){ b = s * s / (uMinPx * uMinPx); s = uMinPx; }
      gl_PointSize = min(s, 110.0);
      vec3 c = aColor;
      float fl = step(0.86, aSeed) * uBurst * (0.55 + 0.45 * sin(uTime * 2.0 + aSeed * 80.0));
      c += vec3(1.0, 0.28, 0.55) * fl * 1.1 + vec3(0.45, 0.62, 1.0) * fl * 0.8 * step(0.95, aSeed);
      vColor = c * b * uOpacity;
      vSoft = step(0.2, aSize);
    }
  `;
  const frag = /* glsl */ `
    varying vec3 vColor; varying float vSoft;
    void main(){
      vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0;
      float a = mix(exp(-d2 * 5.5) + exp(-sqrt(d2) * 6.0) * 0.12, exp(-d2 * 2.4), vSoft);
      a *= 1.0 - smoothstep(0.7, 1.0, d2);
      gl_FragColor = vec4(vColor * a, 1.0);
    }
  `;

  H.Collision = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(50, 1, 0.1, 6000);
      this.S = 8;
      const nPer = Q.collision, N = (this.N = nPer * 2);
      this.dt = 0.04; this.TEND = 76;
      this.steps = Math.ceil(this.TEND / this.dt);
      this.SNAP = 60;
      this.budget = Q.mobile ? 10 : 16;
      this.eps2 = 0.06;

      /* --- núcleos: órbita parabólica com fricção dinâmica (pré-calculada) --- */
      const M = 2, r0 = 12, q = 2.6, kd = 0.08, ws = 2.5;
      const h = Math.sqrt(2 * M * q), v = Math.sqrt((2 * M) / r0), vt = h / r0, vr = -Math.sqrt(v * v - vt * vt);
      const p1 = [-r0 / 2, 0, 0], p2 = [r0 / 2, 0, 0], v1 = [-vr / 2, 0, -vt / 2], v2 = [vr / 2, 0, vt / 2];
      this.cA = new Float64Array((this.steps + 2) * 3); this.cB = new Float64Array((this.steps + 2) * 3);
      this.sep = new Float32Array(this.steps + 2);
      const sub = 8, hd = this.dt / sub;
      for (let k = 0; k <= this.steps + 1; k++) {
        for (let i = 0; i < 3; i++) { this.cA[k * 3 + i] = p1[i]; this.cB[k * 3 + i] = p2[i]; }
        this.sep[k] = Math.hypot(p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]);
        for (let s = 0; s < sub; s++) {
          const d = [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]];
          const sp = Math.hypot(d[0], d[1], d[2]);
          const r2 = sp * sp + 0.09, f = 1 / (r2 * Math.sqrt(r2));
          const S = kd * Math.exp(-((sp / ws) ** 2));
          for (let i = 0; i < 3; i++) {
            const dv = v2[i] - v1[i];
            v1[i] += (d[i] * f + S * dv * 0.5) * hd;
            v2[i] += (-d[i] * f - S * dv * 0.5) * hd;
          }
          for (let i = 0; i < 3; i++) { p1[i] += v1[i] * hd; p2[i] += v2[i] * hd; }
        }
      }

      /* --- discos --- */
      this.pos = new Float64Array(N * 3); this.vel = new Float64Array(N * 3); this.acc = new Float64Array(N * 3);
      const rnd = H.rng(404);
      const colA = new Float32Array(N * 3), size = new Float32Array(N), seed = new Float32Array(N);
      const mkBasis = (n) => {
        const a = Math.abs(n.x) < 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 0, 1);
        const e1 = new T.Vector3().crossVectors(n, a).normalize();
        const e2 = new T.Vector3().crossVectors(n, e1);
        return [e1, e2];
      };
      const gals = [
        { c: [-r0 / 2, 0, 0], v: [-vr / 2, 0, -vt / 2], n: new T.Vector3(0, -1, 0).applyAxisAngle(new T.Vector3(1, 0, 0), 0.45), young: [0.8, 0.86, 1.0], old: [1.0, 0.88, 0.72] },
        { c: [r0 / 2, 0, 0], v: [vr / 2, 0, vt / 2], n: new T.Vector3(0, -1, 0).applyAxisAngle(new T.Vector3(0.3, 0, 1).normalize(), 0.95), young: [1.0, 0.92, 0.86], old: [1.0, 0.8, 0.6] },
      ];
      let k = 0;
      for (const G of gals) {
        const [e1, e2] = mkBasis(G.n);
        for (let i = 0; i < nPer; i++, k++) {
          const r = Math.min(0.25 + -0.85 * Math.log(1 - rnd() * 0.965), 3.6);
          let th;
          const inArm = rnd() < 0.72;
          if (inArm) th = Math.floor(rnd() * 2) * Math.PI + Math.log(r / 0.25) / 0.42 + H.gauss(rnd) * 0.2;
          else th = rnd() * Math.PI * 2;
          const z = H.gauss(rnd) * 0.035;
          const ct = Math.cos(th), st = Math.sin(th);
          const vc = Math.sqrt((r * r) / Math.pow(r * r + this.eps2, 1.5));
          for (let a = 0; a < 3; a++) {
            const ax = ['x', 'y', 'z'][a];
            this.pos[k * 3 + a] = G.c[a] + r * (ct * e1[ax] + st * e2[ax]) + z * G.n[ax];
            this.vel[k * 3 + a] = G.v[a] + vc * (-st * e1[ax] + ct * e2[ax]);
          }
          const young = inArm && rnd() < 0.55;
          const base = young ? G.young : G.old;
          const b = (young ? 0.55 + 0.9 * Math.pow(rnd(), 2) : 0.3 + 0.4 * rnd()) * (0.7 + 1.4 * Math.exp(-r / 0.6));
          colA[k * 3] = base[0] * b; colA[k * 3 + 1] = base[1] * b; colA[k * 3 + 2] = base[2] * b;
          size[k] = young ? 0.03 + 0.04 * rnd() : 0.022 + 0.025 * rnd();
          seed[k] = rnd();
        }
      }

      this.step = 0;
      this.snaps = new Map();
      this.computeAcc(0);
      this.saveSnap();

      /* --- renderização: 3 camadas compartilhando as posições --- */
      this.display = new Float32Array(N * 3);
      this.posAttr = new T.BufferAttribute(this.display, 3);
      this.posAttr.setUsage(T.DynamicDrawUsage);
      this.copyDisplay();
      this.u = { uK: { value: 500 }, uS: { value: this.S }, uBurst: { value: 0 }, uTime: H.U.uTime, uMinPx: { value: 1.2 }, uOpacity: { value: 0.24 } };
      const mat = new T.ShaderMaterial({ uniforms: this.u, vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
      const layer = (cols, sizes, offScale, seeds) => {
        const g = new T.BufferGeometry();
        g.setAttribute('position', this.posAttr);
        g.setAttribute('aColor', new T.BufferAttribute(cols, 3));
        g.setAttribute('aSize', new T.BufferAttribute(sizes, 1));
        g.setAttribute('aSeed', new T.BufferAttribute(seeds, 1));
        const off = new Float32Array(N * 3);
        for (let i = 0; i < N * 3; i++) off[i] = H.gauss(rnd) * offScale;
        g.setAttribute('aOff', new T.BufferAttribute(off, 3));
        const p = new T.Points(g, mat); p.frustumCulled = false; return p;
      };
      this.scene.add(layer(colA, size, 0, seed));
      // segunda camada: estrelas vizinhas (densidade visual)
      const c2 = colA.map((x) => x * 0.55), s2 = size.map((x) => x * 0.8), sd2 = seed.map((x) => (x * 7.31) % 1);
      this.scene.add(layer(c2, s2, 0.06, sd2));
      // terceira camada: gás luminoso
      const c3 = new Float32Array(N * 3), s3 = new Float32Array(N), sd3 = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const pink = rnd() < 0.35;
        const b = 0.006 + 0.006 * rnd();
        c3[i * 3] = (pink ? 1.0 : 0.62) * b; c3[i * 3 + 1] = (pink ? 0.62 : 0.68) * b; c3[i * 3 + 2] = (pink ? 0.66 : 1.0) * b;
        s3[i] = 0.32 + 0.4 * rnd(); sd3[i] = 0;
      }
      this.scene.add(layer(c3, s3, 0.12, sd3));

      this.glowA = H.makeGlow({ color: [1.0, 0.82, 0.6], intensity: 0.35, size: 18, core: 80, halo: 12 });
      this.glowB = H.makeGlow({ color: [1.0, 0.7, 0.5], intensity: 0.3, size: 18, core: 80, halo: 12 });
      this.far = H.makeStars({ count: Math.floor(Q.stars * 0.5), seed: 71, sizeMin: 0.8, sizeMax: 2.4, bright: 0.7 });
      this.dist = H.makeDistantGalaxies({ count: 120, r: 1500, seed: 19 });
      this.scene.add(this.dist, this.far, this.glowA, this.glowB);

      this.P = { exposure: 1.0, bloom: 0.3, radius: 0.5, threshold: 0.85, grain: 0.022 };
      this.simT = 0;
      this._p = new T.Vector3(); this._t = new T.Vector3();
    }

    computeAcc(k) {
      const N = this.N, p = this.pos, a = this.acc, e2 = this.eps2;
      const ax = this.cA[k * 3], ay = this.cA[k * 3 + 1], az = this.cA[k * 3 + 2];
      const bx = this.cB[k * 3], by = this.cB[k * 3 + 1], bz = this.cB[k * 3 + 2];
      for (let i = 0; i < N; i++) {
        const j = i * 3, x = p[j], y = p[j + 1], z = p[j + 2];
        let dx = x - ax, dy = y - ay, dz = z - az;
        let r2 = dx * dx + dy * dy + dz * dz + e2, inv = 1 / (r2 * Math.sqrt(r2));
        let gx = -dx * inv, gy = -dy * inv, gz = -dz * inv;
        dx = x - bx; dy = y - by; dz = z - bz;
        r2 = dx * dx + dy * dy + dz * dz + e2; inv = 1 / (r2 * Math.sqrt(r2));
        a[j] = gx - dx * inv; a[j + 1] = gy - dy * inv; a[j + 2] = gz - dz * inv;
      }
    }
    // passo leapfrog KDK (dir = +1 avança, -1 retrocede: exatamente reversível)
    stepOnce(dir) {
      const N3 = this.N * 3, p = this.pos, v = this.vel, a = this.acc, hdt = (this.dt * dir) / 2, dt = this.dt * dir;
      for (let i = 0; i < N3; i++) { v[i] += a[i] * hdt; p[i] += v[i] * dt; }
      this.step += dir;
      this.computeAcc(this.step);
      for (let i = 0; i < N3; i++) v[i] += a[i] * hdt;
    }
    saveSnap() { this.snaps.set(this.step, { p: Float32Array.from(this.pos), v: Float32Array.from(this.vel) }); }
    loadSnap(s) {
      const S = this.snaps.get(s);
      this.pos.set(S.p); this.vel.set(S.v); this.step = s; this.computeAcc(s);
    }
    advanceTo(target, budget) {
      let n = 0;
      while (this.step !== target && n < budget) {
        const dir = target > this.step ? 1 : -1;
        this.stepOnce(dir); n++;
        if (this.step % this.SNAP === 0) {
          if (this.snaps.has(this.step)) this.loadSnap(this.step);
          else if (dir > 0) this.saveSnap();
        }
      }
    }
    copyDisplay() {
      const d = this.display, p = this.pos;
      for (let i = 0; i < d.length; i++) d[i] = p[i];
    }

    resize(w, h) { this.camera.aspect = w / h; this.hPx = h; this.wPx = w; this.aspect = w / h; this.camera.setViewOffset(w, h, w / h > 1 ? -w * 0.17 : 0, w / h > 1 ? 0 : h * 0.12, w, h); }
    update(t, time) {
      const m = { x: 0, y: 0 };
      const tt = H.clamp(t, -0.15, 1.15);
      const ct = H.clamp(tt, 0, 1);
      const target = Math.round(H.range(tt, 0.02, 0.94) * this.steps);
      if (target !== this.step) {
        this.advanceTo(target, this.budget);
        this.copyDisplay();
        this.posAttr.needsUpdate = true;
      }
      const k = this.step;
      this.simT = k * this.dt;
      const S = this.S;
      this.glowA.position.set(this.cA[k * 3] * S, this.cA[k * 3 + 1] * S, this.cA[k * 3 + 2] * S);
      this.glowB.position.set(this.cB[k * 3] * S, this.cB[k * 3 + 1] * S, this.cB[k * 3 + 2] * S);
      const sep = this.sep[k];
      this.u.uBurst.value = 0;
      const merged = H.smooth(1.2, 0.2, sep);
      this.glowA.material.uniforms.uInt.value = 0.35 + merged * 0.25;
      this.glowB.material.uniforms.uInt.value = 0.3 * (1 - merged * 0.7);

      const az = 0.35 + tt * 1.7 + time * 0.01 + m.x * 0.12;
      const el = H.lerp(0.62, 0.32, ct) + m.y * 0.08;
      const dist = H.keyNum([150, 175, 200, 165], [0, 0.35, 0.65, 1])(ct) * (this.aspect < 1 ? Math.min(1.8, 1.05 / this.aspect) : 1);
      this._p.set(Math.cos(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.sin(az) * Math.cos(el) * dist);
      this._t.set(0, -4, 0);
      H.aimCamera(this.camera, this._p, this._t, 0.1 - ct * 0.18);
      this.far.position.copy(this._p); this.dist.position.copy(this._p);
      this.u.uK.value = H.projK(this.camera, this.hPx);
    }
  };
})();
