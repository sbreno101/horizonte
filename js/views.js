/* HORIZONTE — vistas das seções: galáxia espiral, morfologia (3 tipos) e céu de encerramento */
(() => {
  const T = THREE, H = window.H;

  /* ---------- galáxia espiral: de frente para de perfil ao rolar ---------- */
  H.GalaxyView = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(42, 1, 0.1, 6000);
      this.gal = H.makeGalaxy({ count: Q.galaxy, radius: 60, seed: 202, arms: 2, pitch: 0.3, spin: 0.2, bulge: 0.13, lum: 0.72, coreInt: 0.5, dustK: 0.75 });
      this.far = H.makeStars({ count: Math.floor(Q.stars * 0.4), seed: 61, sizeMin: 0.8, sizeMax: 2.2, bright: 0.45 });
      this.dist = H.makeDistantGalaxies({ count: 90, r: 1500, seed: 8, bright: 0.7 });
      this.far.visible = false; this.dist.visible = false;
      this.scene.add(this.dist, this.far, this.gal.group);
      this.P = { exposure: 1.0, bloom: 0.3, radius: 0.5, threshold: 0.85, grain: 0.022 };
      this._p = new T.Vector3(); this._t = new T.Vector3();
    }
    resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hPx = h; this.aspect = w / h; }
    update(p, time) {
      const e = H.ease.inOut(H.clamp(p, 0, 1));
      const el = H.lerp(1.32, 0.2, e);
      const dist = H.lerp(185, 172, e) * Math.max(1, 1.2 / this.aspect);
      const az = 0.4 + e * 0.9 + time * 0.01;
      this._p.set(Math.cos(el) * Math.sin(az) * dist, Math.sin(el) * dist, Math.cos(el) * Math.cos(az) * dist);
      H.aimCamera(this.camera, this._p, this._t.set(0, -2, 0), H.lerp(0, -0.12, e), el > 1.2 ? new T.Vector3(-Math.sin(az), 0, -Math.cos(az)).lerp(new T.Vector3(0, 1, 0), 0.3) : null);
      this.far.position.copy(this._p); this.dist.position.copy(this._p);
      this.gal.setK(H.projK(this.camera, this.hPx));
      this.gal.uniforms.uGT.value = time * 0.5 + p * 1.5;
    }
  };

  /* ---------- morfologia: espiral, elíptica, irregular ---------- */
  const KINDS = {
    spiral: { kind: 'spiral', radius: 40, seed: 31, arms: 2, pitch: 0.26, bulge: 0.16, lum: 0.8, coreInt: 0.4, dustK: 1.2, el: 0.62 },
    elliptical: { kind: 'elliptical', radius: 40, seed: 32, lum: 1.0, coreInt: 0.14, el: 0.3 },
    irregular: { kind: 'irregular', radius: 40, seed: 33, lum: 0.9, coreInt: 0, dust: 0.05, clusters: 0.0012, gasFrac: 0.03, el: 0.5 },
  };
  H.MorphView = class {
    constructor(Q, kind) {
      const o = KINDS[kind];
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(36, 1, 0.1, 4000);
      this.gal = H.makeGalaxy({ ...o, count: Q.morph, spin: kind === 'elliptical' ? 0.05 : 0.18 });
      this.scene.add(this.gal.group);
      this.el = o.el; this.seed = o.seed;
      this.P = { exposure: 1.0, bloom: 0.3, radius: 0.5, threshold: 0.85, grain: 0.022 };
      this._p = new T.Vector3(); this._t = new T.Vector3();
    }
    resize(w, h) { this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hPx = h; }
    update(p, time) {
      const az = this.seed + time * 0.025 + p * 0.6;
      const dist = 150;
      const el = this.el + (p - 0.5) * 0.25;
      this._p.set(Math.cos(el) * Math.sin(az) * dist, Math.sin(el) * dist, Math.cos(el) * Math.cos(az) * dist);
      H.aimCamera(this.camera, this._p, this._t.set(0, 0, 0), 0);
      this.gal.setK(H.projK(this.camera, this.hPx));
      this.gal.uniforms.uGT.value = time * 0.8;
    }
  };

  /* ---------- poeira estelar à deriva (reutilizável) ---------- */
  const makeDrift = (n, seed) => {
    const rnd = H.rng(seed);
    const dp = new Float32Array(n * 3), ds = new Float32Array(n);
    for (let i = 0; i < n; i++) { dp[i * 3] = (rnd() - 0.5) * 1400; dp[i * 3 + 1] = (rnd() - 0.5) * 900; dp[i * 3 + 2] = -rnd() * 1400; ds[i] = rnd(); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(dp, 3));
    g.setAttribute('aSeed', new T.BufferAttribute(ds, 1));
    const u = { uTravel: { value: 0 }, uK: { value: 500 }, uTime: H.U.uTime, uOpacity: { value: 1 } };
    const pts = new T.Points(g, new T.ShaderMaterial({
      uniforms: u,
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uTravel, uK, uTime, uOpacity; varying vec3 vC;
        void main(){
          vec3 p = position; p.z = mod(p.z + uTravel + aSeed * 50.0, 1400.0) - 1400.0;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          float s = (0.5 + aSeed * 1.6) * uK / max(-mv.z, 1.0);
          float b = 1.0; if (s < 1.4) { b = s * s / 1.96; s = 1.4; }
          gl_PointSize = min(s, 14.0);
          float fade = smoothstep(-1400.0, -900.0, p.z) * smoothstep(-20.0, -160.0, p.z);
          float tw = 0.65 + 0.35 * sin(uTime * (0.8 + aSeed * 2.0) + aSeed * 60.0);
          vC = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.84, 1.0), aSeed) * b * fade * tw * 0.8 * uOpacity;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC;
        void main(){ vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0; gl_FragColor = vec4(vC * exp(-d2 * 5.0) * (1.0 - smoothstep(0.7, 1.0, d2)), 1.0); }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }));
    pts.frustumCulled = false;
    return { pts, u };
  };

  /* ---------- escala: a câmera recua do Sol até o limite do observável ---------- */
  H.ScaleView = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(50, 1, 0.1, 8000);
      this.far = H.makeStars({ count: Q.stars, seed: 311, rMin: 1500, rMax: 1800, sizeMin: 0.8, sizeMax: 2.6, bright: 0.8, twinkle: 0.4 });
      this.dist1 = H.makeDistantGalaxies({ count: Q.mobile ? 40 : 90, r: 1400, seed: 301, bright: 1.2, scale: 1.3 });
      this.dist2 = H.makeDistantGalaxies({ count: Q.mobile ? 320 : 800, r: 1450, seed: 302, bright: 2.4, scale: 1.0 });
      this.drift = makeDrift(Q.mobile ? 900 : 2000, 305);
      // o Sol: começa como um disco de luz e vira apenas mais uma estrela
      this.sun = H.makeGlow({ color: [1.0, 0.86, 0.66], intensity: 2.6, size: 260, core: 70, halo: 10, streak: 0.35 });
      this.sun.position.set(230, 95, -520);
      // Andrômeda: muito inclinada, como a vemos daqui
      this.andro = H.makeGalaxy({ count: Q.mobile ? 18000 : 42000, radius: 60, seed: 303, spin: 0.15, pitch: 0.22, lum: 0.85, coreInt: 0.3, coreColor: [1.0, 0.82, 0.62], dustK: 0.8 });
      this.andro.group.rotation.set(0.3, 0.0, 0.5);
      this.andro.group.scale.setScalar(1.5);
      this.scene.add(this.dist2, this.dist1, this.far, this.drift.pts, this.sun, this.andro.group);
      this._p = new T.Vector3(); this._t = new T.Vector3();
    }
    resize(w, h) {
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hPx = h; this.aspect = w / h;
      // o Sol fica fora do eixo do texto
      if (this.aspect >= 1) this.sun.position.set(230, 95, -520); else this.sun.position.set(40, 230, -520);
    }
    update(p, time) {
      const S = H.smooth;
      // recuo exponencial: cada etapa é uma ordem de grandeza mais longe
      const z = 420 * (Math.exp(p * 4.2) - 1);
      this._p.set(0, 0, z);
      this._t.set(Math.sin(time * 0.03) * 8, Math.cos(time * 0.025) * 5, z - 500);
      H.aimCamera(this.camera, this._p, this._t, Math.sin(time * 0.02) * 0.015);
      this.far.position.copy(this._p); this.dist1.position.copy(this._p); this.dist2.position.copy(this._p);
      this.drift.pts.position.copy(this._p);
      const k = H.projK(this.camera, this.hPx);
      this.drift.u.uK.value = k;
      this.drift.u.uTravel.value = -(time * 8 + p * 7000);
      // o Sol mantém seu lugar na tela e apenas encolhe com a distância
      const sd = this._sd || (this._sd = new T.Vector3());
      sd.set(this.aspect >= 1 ? 230 : 40, this.aspect >= 1 ? 95 : 230, -520).normalize();
      this.sun.position.copy(this._p).addScaledVector(sd, 560 + z);
      this.sun.material.uniforms.uOpacity.value = 1 - S(0.42, 0.6, p);
      this.dist1.material.uniforms.uOpacity.value = S(0.44, 0.6, p);
      this.dist2.material.uniforms.uOpacity.value = S(0.72, 0.92, p);
      // Andrômeda aparece na sua etapa e se afasta
      const a = S(0.48, 0.56, p) * (1 - S(0.68, 0.74, p));
      this.andro.group.visible = a > 0.001;
      if (a > 0.001) {
        const wide = this.aspect >= 1;
        this.andro.group.position.set(this._p.x + (wide ? 330 : 30), this._p.y + (wide ? 110 : 250), this._p.z - 640 - (p - 0.6) * 900);
        this.andro.setOpacity(a);
        this.andro.setK(k);
        this.andro.uniforms.uGT.value = time * 0.4;
      }
    }
  };

  /* ---------- céu de encerramento ---------- */
  H.SkyView = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(50, 1, 0.1, 6000);
      const m = Q.mobile ? 0.45 : 1;
      this.far = H.makeStars({ count: Q.stars, seed: 91, rMin: 1500, rMax: 1800, sizeMin: 0.8, sizeMax: 2.6, bright: 0.75, twinkle: 0.45 });
      // estrelas brilhantes que cintilam devagar
      this.glints = H.makeStars({ count: Q.mobile ? 70 : 150, seed: 95, rMin: 1400, rMax: 1600, sizeMin: 2.2, sizeMax: 5.5, bright: 1.6, twinkle: 0.85 });
      // campo profundo: centenas de galáxias minúsculas ao fundo
      this.dist = H.makeDistantGalaxies({ count: Q.mobile ? 180 : 420, r: 1400, seed: 93, bright: 1.25, scale: 0.8 });
      // supernovas distantes: de tempos em tempos uma estrela explode numa das galáxias
      this.flash = H.makeGlow({ color: [0.85, 0.9, 1.0], intensity: 0, size: 26, core: 140, halo: 18, streak: 0.25 });
      this.flash.renderOrder = 5;
      this.flashAt = 2.5; this.flashT0 = -99; this.flashG = 0; this.flashLocal = new T.Vector3();
      this.rnd = H.rng(777);

      // poeira estelar à deriva: dá a sensação de avançar pelo espaço
      const n = Q.mobile ? 900 : 2200, rnd = H.rng(96);
      const dp = new Float32Array(n * 3), ds = new Float32Array(n);
      for (let i = 0; i < n; i++) { dp[i * 3] = (rnd() - 0.5) * 1400; dp[i * 3 + 1] = (rnd() - 0.5) * 900; dp[i * 3 + 2] = -rnd() * 1400; ds[i] = rnd(); }
      const dg = new T.BufferGeometry();
      dg.setAttribute('position', new T.BufferAttribute(dp, 3));
      dg.setAttribute('aSeed', new T.BufferAttribute(ds, 1));
      this.driftU = { uTravel: { value: 0 }, uK: { value: 500 }, uTime: H.U.uTime };
      this.drift = new T.Points(dg, new T.ShaderMaterial({
        uniforms: this.driftU,
        vertexShader: /* glsl */ `
          attribute float aSeed; uniform float uTravel, uK, uTime; varying vec3 vC;
          void main(){
            vec3 p = position; p.z = mod(p.z + uTravel + aSeed * 50.0, 1400.0) - 1400.0;
            vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
            float s = (0.5 + aSeed * 1.6) * uK / max(-mv.z, 1.0);
            float b = 1.0; if (s < 1.4) { b = s * s / 1.96; s = 1.4; }
            gl_PointSize = min(s, 14.0);
            float fade = smoothstep(-1400.0, -900.0, p.z) * smoothstep(-20.0, -160.0, p.z);
            float tw = 0.65 + 0.35 * sin(uTime * (0.8 + aSeed * 2.0) + aSeed * 60.0);
            vC = mix(vec3(1.0, 0.86, 0.72), vec3(0.75, 0.84, 1.0), aSeed) * b * fade * tw * 0.8;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vC;
          void main(){ vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0; gl_FragColor = vec4(vC * exp(-d2 * 5.0) * (1.0 - smoothstep(0.7, 1.0, d2)), 1.0); }`,
        transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      }));
      this.drift.frustumCulled = false;

      // várias galáxias girando, posicionadas em volta do texto
      const defs = [
        { kind: 'spiral', count: 42000, R: 60, seed: 94, spin: 0.22, rot: [1.15, 0.0, 0.35], arms: 2, pitch: 0.3 },
        { kind: 'spiral', count: 30000, R: 55, seed: 97, spin: -0.2, rot: [0.18, 0.5, -0.32], arms: 2, pitch: 0.26 },
        { kind: 'elliptical', count: 18000, R: 46, seed: 98, spin: 0.05, rot: [0.4, 0.2, 0.6] },
        { kind: 'irregular', count: 14000, R: 40, seed: 99, spin: 0.12, rot: [0.7, 0.3, 0.1] },
        { kind: 'spiral', count: 14000, R: 45, seed: 100, spin: 0.25, rot: [0.75, 0.0, -0.9], arms: 3, pitch: 0.34 },
        { kind: 'spiral', count: 10000, R: 40, seed: 102, spin: -0.28, rot: [1.4, 0.0, 0.2], arms: 2, pitch: 0.28 },
      ];
      // posições na tela (nx, ny) e profundidade, para paisagem e retrato
      this.layout = {
        wide: [[-0.7, 0.36, 430], [0.66, -0.42, 470], [0.76, 0.44, 600], [-0.76, -0.46, 560], [0.36, 0.64, 900], [-0.3, -0.66, 950]],
        tall: [[-0.38, 0.56, 560], [0.4, -0.56, 620], [0.6, 0.68, 820], [-0.58, -0.7, 760], [0.55, 0.36, 1100], [-0.6, 0.3, 1150]],
      };
      this.gals = defs.map((d) => {
        const g = H.makeGalaxy({ kind: d.kind, count: Math.floor(d.count * m), radius: d.R, seed: d.seed, spin: d.spin, arms: d.arms, pitch: d.pitch, lum: 0.85, coreInt: d.kind === 'irregular' ? 0 : 0.2, coreColor: [1.0, 0.8, 0.6], dustK: 0.6, dust: 0.05 });
        g.R = d.R; g.kind = d.kind; g.spin = d.spin;
        g.group.rotation.set(...d.rot);
        g.base = new T.Vector3();
        this.scene.add(g.group);
        return g;
      });
      this.scene.add(this.dist, this.far, this.glints, this.drift, this.flash);
      this.P = { exposure: 1.0, bloom: 0.3, radius: 0.5, threshold: 0.85, grain: 0.022 };
      this._p = new T.Vector3(); this._t = new T.Vector3();
    }
    resize(w, h) {
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.hPx = h; this.aspect = w / h;
      const L = this.aspect >= 1 ? this.layout.wide : this.layout.tall;
      const tn = Math.tan(T.MathUtils.degToRad(this.camera.fov) / 2);
      this.gals.forEach((g, i) => {
        const [nx, ny, d] = L[i];
        g.base.set(nx * d * tn * this.aspect, ny * d * tn, -d);
        // em telas estreitas, galáxias um pouco menores para não invadir o texto
        g.group.scale.setScalar(this.aspect >= 1 ? 1 : 0.75);
      });
    }
    update(p, time) {
      // as galáxias derivam devagar
      this.gals.forEach((g, i) => {
        g.group.position.copy(g.base).add(this._t.set(Math.sin(time * 0.05 + i) * 6, Math.cos(time * 0.04 + i * 2) * 4, 0));
        g.uniforms.uGT.value = time * 0.5 + i * 7.0;
      });
      // recuo cinematográfico: começa rente à maior galáxia e se afasta até revelar o conjunto
      const e = H.ease.inOut(H.range(p, 0.0, 0.62));
      const G = this.gals[0].group.position;
      const near = this._n || (this._n = new T.Vector3());
      near.set(G.x + 30, G.y + 18, G.z + 105);
      this._p.copy(near).lerp(this._q || (this._q = new T.Vector3()).set(0, 0, 0), e);
      this._p.z -= p * 25;
      const tgt = (this._g || (this._g = new T.Vector3())).copy(G).lerp(this._t.set(Math.sin(time * 0.03) * 10, Math.cos(time * 0.025) * 6, -400), e);
      H.aimCamera(this.camera, this._p, tgt, H.lerp(0.18, 0, e) + Math.sin(time * 0.02) * 0.02);
      this.far.position.copy(this._p); this.dist.position.copy(this._p); this.glints.position.copy(this._p);
      this.drift.position.copy(this._p);
      const k = H.projK(this.camera, this.hPx);
      this.driftU.uK.value = k;
      this.driftU.uTravel.value = time * 16 + p * 500;
      this.gals.forEach((g) => g.setK(k));

      // supernova distante: subida rápida, apagamento lento, do branco-azulado ao âmbar
      if (time > this.flashAt) {
        const cands = [0, 1, 3, 4, 5];
        this.flashG = cands[Math.floor(this.rnd() * cands.length)];
        const g = this.gals[this.flashG];
        this.flashR = g.R * (0.25 + 0.5 * this.rnd()); this.flashTh = this.rnd() * Math.PI * 2;
        this.flashT0 = time; this.flashAt = time + 7 + this.rnd() * 7;
      }
      const ft = time - this.flashT0;
      const fu = this.flash.material.uniforms;
      if (ft >= 0 && ft < 9) {
        const g = this.gals[this.flashG];
        const th = this.flashTh + g.uniforms.uGT.value * g.spin;
        this.flashLocal.set(Math.cos(th) * this.flashR, 0, Math.sin(th) * this.flashR);
        g.group.updateMatrixWorld();
        this.flash.position.copy(this.flashLocal).applyMatrix4(g.group.matrixWorld);
        const amp = ft < 0.5 ? ft / 0.5 : Math.exp(-(ft - 0.5) / 1.8);
        fu.uInt.value = amp * 2.2;
        fu.uColor.value.setRGB(H.lerp(1.0, 0.85, amp), H.lerp(0.72, 0.9, amp), H.lerp(0.5, 1.0, amp));
        fu.uSize.value = 22 * g.group.scale.x;
      } else fu.uInt.value = 0;
    }
  };
})();
