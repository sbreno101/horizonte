/* HORIZONTE — galáxias em partículas (espiral, elíptica, irregular) + galáxias de fundo */
(() => {
  const T = THREE, H = window.H;

  const galVert = /* glsl */ `
    attribute vec3 aColor; attribute float aSize; attribute float aSeed;
    uniform float uGT, uSpin, uR, uK, uOpacity, uMinPx;
    varying vec3 vColor; varying float vSoft;
    void main(){
      float r = position.x, th = position.y, y = position.z;
      th += uGT * uSpin + 0.2 * sin(uGT * uSpin * 0.5) / (1.0 + r / (uR * 0.1));
      vec3 p = vec3(cos(th) * r, y, sin(th) * r);
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mv;
      float s = aSize * uK / max(-mv.z, 0.01);
      float b = 1.0;
      if (s < uMinPx) { b = (s * s) / (uMinPx * uMinPx); s = uMinPx; }
      if (aSize > 1.3) b *= clamp(40.0 / s, 0.0, 1.0);
      gl_PointSize = min(s, 120.0);
      vSoft = step(2.5, aSize);
      vColor = aColor * b * uOpacity * smoothstep(0.3, 4.0, -mv.z);
    }
  `;
  const galFrag = /* glsl */ `
    varying vec3 vColor; varying float vSoft;
    void main(){
      vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0;
      float a = mix(exp(-d2 * 6.0) + exp(-sqrt(d2) * 7.0) * 0.08, exp(-d2 * 2.5), vSoft);
      a *= 1.0 - smoothstep(0.7, 1.0, d2);
      gl_FragColor = vec4(vColor * a, 1.0);
    }
  `;
  const dustFrag = /* glsl */ `
    varying vec3 vColor; varying float vSoft;
    void main(){
      vec2 c = gl_PointCoord - 0.5; float d2 = dot(c, c) * 4.0;
      float a = exp(-d2 * 2.2) * (1.0 - smoothstep(0.6, 1.0, d2));
      gl_FragColor = vec4(vColor * a, 1.0);
    }
  `;

  H.armAngle = (r, R, arm, arms, pitch) => arm * (Math.PI * 2 / arms) + Math.log(Math.max(r, R * 0.04) / (R * 0.04)) / pitch + 0.22 * Math.sin(r / R * 9.0 + arm) + 0.12 * Math.sin(r / R * 23.0 + arm * 2.0);

  H.makeGalaxy = (o) => {
    const R = o.radius ?? 60, N = o.count ?? 100000, rnd = H.rng(o.seed ?? 7);
    const kind = o.kind || 'spiral';
    const arms = o.arms ?? 2, pitch = o.pitch ?? 0.32, Rd = R * 0.3;
    const bulgeFrac = o.bulge ?? 0.14;
    const young = o.young || [0.74, 0.82, 1.0];
    const old = o.old || [1.0, 0.86, 0.68];
    const bulgeC = o.bulgeColor || [1.0, 0.8, 0.58];
    const hiiC = o.hii || [1.0, 0.5, 0.58];
    const gasC = o.gas || [0.5, 0.56, 0.9];
    const lum = o.lum ?? 1;

    const nClusters = kind === 'elliptical' ? 0 : Math.floor(N * (o.clusters ?? 0.0006)), perCl = 12;
    const nGas = kind === 'elliptical' ? 0 : Math.floor(N * (o.gasFrac ?? 0.025));
    const total = N + nClusters * perCl + nGas;
    const pos = new Float32Array(total * 3), col = new Float32Array(total * 3);
    const size = new Float32Array(total), sd = new Float32Array(total);
    let k = 0;
    const put = (r, th, y, c, b, s) => {
      pos[k * 3] = r; pos[k * 3 + 1] = th; pos[k * 3 + 2] = y;
      col[k * 3] = c[0] * b; col[k * 3 + 1] = c[1] * b; col[k * 3 + 2] = c[2] * b;
      size[k] = s; sd[k] = rnd(); k++;
    };
    const putXYZ = (x, y, z, c, b, s) => put(Math.hypot(x, z), Math.atan2(z, x), y, c, b, s);
    const diskR = () => Math.max(-Rd * Math.log(1 - rnd() * (1 - Math.exp(-R / Rd))), R * 0.02);
    const armPoint = (spread) => {
      let r = diskR();
      const arm = Math.floor(rnd() * arms);
      let th = H.armAngle(r, R, arm, arms, pitch);
      const w = (0.035 * R + 0.075 * r) * spread;
      th += (H.gauss(rnd) * w) / Math.max(r, 1);
      r += H.gauss(rnd) * w * 0.25;
      return [Math.abs(r), th];
    };
    // aglomerados irregulares
    const clumps = [];
    if (kind === 'irregular') for (let i = 0; i < 9; i++) clumps.push([H.gauss(rnd) * R * 0.28, H.gauss(rnd) * R * 0.06, H.gauss(rnd) * R * 0.18, R * (0.06 + 0.12 * rnd())]);

    for (let i = 0; i < N; i++) {
      if (kind === 'elliptical') {
        // perfil concentrado (aprox. de Vaucouleurs), estrelas velhas e douradas
        const rr = R * 0.55 * Math.pow(rnd(), 2.6);
        let x = H.gauss(rnd), y = H.gauss(rnd), z = H.gauss(rnd); const l = Math.hypot(x, y, z) || 1;
        const b = (0.22 + 0.4 * rnd()) * lum * (0.5 + 1.4 * Math.exp(-rr / (R * 0.05)));
        putXYZ((x / l) * rr, (y / l) * rr * 0.62, (z / l) * rr * 0.8, rnd() < 0.6 ? old : bulgeC, b * 0.5, 0.18 + 0.22 * rnd());
        continue;
      }
      if (kind === 'irregular') {
        const c = clumps[Math.floor(rnd() * clumps.length)];
        const s = c[3] * (0.4 + rnd());
        const yng = rnd() < 0.55;
        const m = Math.pow(rnd(), 3);
        putXYZ(c[0] + H.gauss(rnd) * s, c[1] + H.gauss(rnd) * s * 0.4, c[2] + H.gauss(rnd) * s, yng ? young : old, (yng ? 0.35 + 1.0 * m : 0.2 + 0.3 * rnd()) * lum * 0.6, yng ? 0.2 + 0.35 * m : 0.16 + 0.2 * rnd());
        continue;
      }
      if (rnd() < bulgeFrac) {
        const x = H.gauss(rnd) * R * 0.08, z = H.gauss(rnd) * R * 0.08, y = H.gauss(rnd) * R * 0.06;
        const r = Math.hypot(x, z);
        const b = (0.3 + 0.9 * rnd()) * lum * (0.6 + 0.8 * Math.exp(-r / (R * 0.05)));
        put(r, Math.atan2(z, x), y, rnd() < 0.5 ? bulgeC : old, b * 0.5, 0.22 + 0.3 * rnd());
      } else {
        const inArm = rnd() < 0.6;
        let r, th;
        if (inArm) [r, th] = armPoint(1);
        else { r = diskR(); th = rnd() * Math.PI * 2; }
        const y = H.gauss(rnd) * (R * 0.011 + R * 0.035 * Math.exp(-r / (R * 0.12)));
        const isYoung = inArm && rnd() < 0.45;
        const radial = 0.55 + 1.0 * Math.exp(-r / (R * 0.22));
        if (isYoung) {
          const m = Math.pow(rnd(), 3);
          put(r, th, y, young, (0.3 + 1.1 * m) * lum * radial * 0.55, 0.2 + 0.4 * m);
        } else {
          put(r, th, y, rnd() < 0.6 ? old : [1, 0.94, 0.86], (0.2 + 0.4 * rnd()) * lum * radial * 0.5, 0.16 + 0.22 * rnd());
        }
      }
    }
    for (let c = 0; c < nClusters; c++) {
      let r, th;
      if (kind === 'irregular') { const cl = clumps[Math.floor(rnd() * clumps.length)]; const x = cl[0] + H.gauss(rnd) * cl[3], z = cl[2] + H.gauss(rnd) * cl[3]; r = Math.hypot(x, z); th = Math.atan2(z, x); }
      else { [r, th] = armPoint(0.55); if (r < R * 0.15) r += R * 0.15; }
      const pink = rnd() < 0.5;
      for (let j = 0; j < perCl; j++) {
        const sp = 0.25 + 0.5 * rnd();
        const rr = r + H.gauss(rnd) * sp, tt = th + (H.gauss(rnd) * sp) / Math.max(r, 1);
        put(rr, tt, H.gauss(rnd) * 0.15, pink ? hiiC : [0.8, 0.86, 1.0], (0.35 + 0.8 * rnd()) * lum, 0.3 + 0.4 * rnd());
      }
    }
    for (let i = 0; i < nGas; i++) {
      let r, th;
      if (kind === 'irregular') { const cl = clumps[Math.floor(rnd() * clumps.length)]; const x = cl[0] + H.gauss(rnd) * cl[3] * 1.4, z = cl[2] + H.gauss(rnd) * cl[3] * 1.4; r = Math.hypot(x, z); th = Math.atan2(z, x); }
      else [r, th] = armPoint(1.3);
      const b = (0.008 + 0.012 * rnd()) * lum * (0.6 + Math.exp(-r / (R * 0.3)));
      put(r, th, H.gauss(rnd) * R * 0.01, rnd() < 0.75 ? gasC : hiiC, b, 3.5 + 5 * rnd());
    }

    const uniforms = {
      uGT: { value: 0 }, uSpin: { value: o.spin ?? 0.2 }, uR: { value: R },
      uK: { value: 500 }, uOpacity: { value: 1 }, uMinPx: { value: 1.3 },
    };
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new T.BufferAttribute(col, 3));
    g.setAttribute('aSize', new T.BufferAttribute(size, 1));
    g.setAttribute('aSeed', new T.BufferAttribute(sd, 1));
    const stars = new T.Points(g, new T.ShaderMaterial({
      uniforms, vertexShader: galVert, fragmentShader: galFrag,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    }));
    stars.frustumCulled = false;
    stars.renderOrder = 1;
    const group = new T.Group();
    group.add(stars);

    // poeira: escurece o que está atrás
    const dustFrac = kind === 'elliptical' ? 0 : (o.dust ?? 0.09);
    const nDust = Math.floor(N * dustFrac);
    if (nDust > 0) {
      const dp = new Float32Array(nDust * 3), dc = new Float32Array(nDust * 3), ds = new Float32Array(nDust), dsd = new Float32Array(nDust);
      for (let i = 0; i < nDust; i++) {
        let r, th;
        if (kind === 'irregular') { const cl = clumps[Math.floor(rnd() * clumps.length)]; const x = cl[0] + H.gauss(rnd) * cl[3], z = cl[2] + H.gauss(rnd) * cl[3]; r = Math.hypot(x, z); th = Math.atan2(z, x); }
        else {
          r = diskR();
          if (r < R * 0.06) r = R * 0.06 + rnd() * R * 0.1;
          const arm = Math.floor(rnd() * arms);
          const w = 0.02 * R + 0.035 * r;
          th = H.armAngle(r, R, arm, arms, pitch) - 0.22 + (H.gauss(rnd) * w) / r;
          r *= 0.97;
        }
        dp[i * 3] = r; dp[i * 3 + 1] = th; dp[i * 3 + 2] = H.gauss(rnd) * R * 0.004;
        const dk = (0.04 + 0.08 * rnd()) * (o.dustK ?? 1) * H.smooth(R * 0.05, R * 0.16, r);
        dc[i * 3] = dk * 0.85; dc[i * 3 + 1] = dk * 0.95; dc[i * 3 + 2] = dk;
        ds[i] = 1.4 + 2.0 * rnd(); dsd[i] = 1;
      }
      const dg = new T.BufferGeometry();
      dg.setAttribute('position', new T.BufferAttribute(dp, 3));
      dg.setAttribute('aColor', new T.BufferAttribute(dc, 3));
      dg.setAttribute('aSize', new T.BufferAttribute(ds, 1));
      dg.setAttribute('aSeed', new T.BufferAttribute(dsd, 1));
      const dust = new T.Points(dg, new T.ShaderMaterial({
        uniforms, vertexShader: galVert, fragmentShader: dustFrag,
        transparent: true, depthWrite: false,
        blending: T.CustomBlending, blendEquation: T.AddEquation,
        blendSrc: T.ZeroFactor, blendDst: T.OneMinusSrcColorFactor,
      }));
      dust.frustumCulled = false;
      dust.renderOrder = 3;
      group.add(dust);
    }
    if (o.coreInt !== 0) {
      const core = H.makeGlow({ color: o.coreColor || [1.0, 0.82, 0.62], intensity: o.coreInt ?? 0.8, size: R * (kind === 'elliptical' ? 0.9 : 0.5), core: 30, halo: 7 });
      core.renderOrder = 2;
      group.add(core);
      group.userData.core = core;
    }
    return {
      group, uniforms, R, arms, pitch,
      setK(k) { uniforms.uK.value = k; },
      omega(r) { return uniforms.uSpin.value; },
      setOpacity(v) { uniforms.uOpacity.value = v; if (group.userData.core) group.userData.core.material.uniforms.uOpacity.value = v; },
    };
  };

  /* ---------- galáxias distantes (elipses) ---------- */
  H.makeDistantGalaxies = (o = {}) => {
    const n = o.count ?? 60, rnd = H.rng(o.seed ?? 21);
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), sz = new Float32Array(n), ang = new Float32Array(n), ecc = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let x = H.gauss(rnd), y = H.gauss(rnd), z = H.gauss(rnd);
      const l = Math.hypot(x, y, z), rad = (o.r ?? 1500) * (0.85 + 0.15 * rnd());
      pos[i * 3] = (x / l) * rad; pos[i * 3 + 1] = (y / l) * rad; pos[i * 3 + 2] = (z / l) * rad;
      const warm = rnd();
      // campo profundo: galáxias antigas e douradas, jovens e azuladas, e as mais distantes avermelhadas
      const c = warm < 0.45 ? [1.0, 0.86, 0.7] : warm < 0.75 ? [0.8, 0.86, 1.0] : warm < 0.9 ? [1.0, 0.66, 0.52] : [0.95, 0.78, 0.92];
      const b = (0.12 + 0.3 * rnd()) * (o.bright ?? 1);
      col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
      sz[i] = (2.5 + 9 * Math.pow(rnd(), 3)) * (o.scale ?? 1);
      ang[i] = rnd() * Math.PI; ecc[i] = 0.2 + 0.75 * rnd();
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new T.BufferAttribute(col, 3));
    g.setAttribute('aSize', new T.BufferAttribute(sz, 1));
    g.setAttribute('aAng', new T.BufferAttribute(ang, 1));
    g.setAttribute('aEcc', new T.BufferAttribute(ecc, 1));
    const mat = new T.ShaderMaterial({
      uniforms: { uPR: H.U.uPR, uOpacity: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec3 aColor; attribute float aSize, aAng, aEcc;
        uniform float uPR, uOpacity; varying vec3 vColor; varying float vAng, vEcc;
        void main(){
          vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
          gl_PointSize = aSize * uPR; vColor = aColor * uOpacity; vAng = aAng; vEcc = aEcc;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vAng, vEcc;
        void main(){
          vec2 c = gl_PointCoord - 0.5; float s = sin(vAng), co = cos(vAng);
          c = mat2(co, -s, s, co) * c; c.y /= vEcc;
          float d2 = dot(c, c) * 4.0;
          float a = exp(-d2 * 7.0) * 0.6 + exp(-d2 * 40.0) * 0.8;
          gl_FragColor = vec4(vColor * a, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    });
    const p = new T.Points(g, mat);
    p.frustumCulled = false;
    return p;
  };
})();
