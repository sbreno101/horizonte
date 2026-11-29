/* Gênese — sequência de abertura controlada pela rolagem:
   nuvem molecular -> protoestrela -> estrela -> supergigante vermelha -> supernova -> buraco negro -> galáxia */
(() => {
  const T = THREE, H = window.H;

  const frag = (steps) => /* glsl */ `
    #define STEPS ${steps}
    varying vec2 vUv;
    uniform vec3 uCam; uniform mat3 uBasis;
    uniform float uTan, uAspect, uTime, uPix;
    uniform float uCloud, uCollapse, uCavity, uProto, uStarR, uStarT, uStarB, uFlash, uShellR, uShellB, uBH, uDisk, uFade, uSky;
    ${H.GLSL.hash}
    ${H.GLSL.noise}
    ${H.GLSL.stars}

    // cor de corpo negro, dessaturada (0 = vermelho profundo, 1 = branco, 1.4 = branco-azulado)
    vec3 bb(float t){
      vec3 c = mix(vec3(1.0, 0.36, 0.12), vec3(1.0, 0.68, 0.42), smoothstep(0.0, 0.45, t));
      c = mix(c, vec3(1.0, 0.92, 0.82), smoothstep(0.45, 0.85, t));
      c = mix(c, vec3(0.84, 0.9, 1.0), smoothstep(0.9, 1.4, t));
      return c;
    }
    float cloudD(vec3 p){
      float r = length(p);
      float sw = uCollapse * 1.6 / (r + 0.8);
      float cs = cos(sw), sn = sin(sw);
      vec3 q = vec3(cs * p.x - sn * p.z, p.y, sn * p.x + cs * p.z) * (1.0 + uCollapse * 0.55);
      vec3 s = q * 0.07 + vec3(0.0, uTime * 0.0015, 0.0);
      vec4 w = textureLod(uNoise, s * 0.7, 0.0);
      float f = fbm(s + (w.xyz - 0.5) * 0.32);
      float shape = smoothstep(8.0, 2.5, r * (1.0 + uCollapse * 0.3) + (w.a - 0.5) * 7.0);
      float d = smoothstep(0.4, 0.8, f) * shape;
      d += exp(-r * r / (0.45 + (1.0 - uCollapse) * 4.0)) * uCollapse * 1.4;
      d *= smoothstep(uCavity * 0.55, uCavity + 0.001, r + (f - 0.5) * uCavity * 0.9);
      return d * uCloud;
    }
    float shellD(vec3 p, out float tint){
      float r = length(p);
      float w = 0.035 * uShellR + 0.07;
      vec3 q = p / max(uShellR, 0.5) * 2.2;
      vec4 n = textureLod(uNoise, q * 0.21 + 0.37, 0.0);
      float rr = r + (n.x - 0.5) * uShellR * 0.12;
      float sh = exp(-pow((rr - uShellR) / w, 2.0));
      float fil = 1.0 - abs(fbm3(q * 0.33 + n.yzw * 0.25) * 2.0 - 1.0);
      fil = pow(fil, 11.0);
      tint = n.w;
      float inner = exp(-pow((r - uShellR * 0.72) / (w * 3.0), 2.0)) * pow(1.0 - abs(n3(q * 0.4 + 3.0) * 2.0 - 1.0), 14.0);
      return sh * (0.03 + 2.4 * fil) + inner * 0.5;
    }
    vec4 diskAt(vec3 p, vec3 dir, float rs){
      float r = length(p.xz);
      if (r < rs * 2.8 || r > rs * 14.0) return vec4(0.0);
      float phi = atan(p.z, p.x);
      float om = 0.9 * pow(r / rs, -1.5);
      float x = (phi - om * uTime * 3.0) / 6.2831853;
      float s = textureLod(uNoise, vec3(x * 3.0, log(r) * 1.4, 0.3), 0.0).r * 0.6 + textureLod(uNoise, vec3(x * 6.0, log(r) * 4.0, 0.7), 0.0).g * 0.4;
      float dens = smoothstep(0.3, 0.8, s);
      float prof = smoothstep(rs * 2.8, rs * 3.6, r) * (1.0 - smoothstep(rs * 6.0, rs * 14.0, r));
      vec3 vdir = normalize(vec3(-p.z, 0.0, p.x));
      float dop = 1.0 + 0.35 * dot(vdir, -dir);
      float tmp = pow(rs * 3.0 / r, 0.7) * 0.8 * dop;
      vec3 c = bb(tmp) * (0.3 + dens) * prof * pow(dop, 2.0) * 0.55 * uDisk;
      return vec4(c, prof * (0.25 + 0.6 * dens) * uDisk);
    }
    vec3 sky(vec3 d){
      vec3 c = starfield(d, uPix) * 0.8;
      vec3 bn = normalize(vec3(0.3, 1.0, 0.15));
      float b = dot(d, bn);
      float band = exp(-b * b / 0.05);
      float n = fbm3(d * 2.0 + 1.0);
      float dust = smoothstep(0.48, 0.72, n3(d * 3.4 + 3.0));
      c += vec3(0.62, 0.57, 0.53) * band * smoothstep(0.3, 0.9, n) * 0.065 * (1.0 - dust * 0.9);
      return c;
    }

    void main(){
      vec2 uv = vUv * 2.0 - 1.0; uv.x *= uAspect;
      vec3 rd = normalize(uBasis * vec3(uv * uTan, 1.0));
      vec3 ro = uCam;
      float tc = -dot(ro, rd);
      vec3 cp = ro + rd * tc; float b = length(cp);
      float rs = 0.62 * uBH;
      bool shadow = uBH > 0.001 && tc > 0.0 && b < 2.6 * rs;
      vec3 rd2 = rd;
      if (uBH > 0.001 && tc > 0.0){
        float a = min(2.0 * rs / max(b, 1e-3), 2.2);
        rd2 = normalize(rd - (cp / max(b, 1e-4)) * a);
      }
      float tcl = max(tc, 0.0);
      vec3 col = vec3(0.0); float Tr = 1.0;

      // estrela (esfera na origem)
      float bq = dot(ro, rd);
      float tStar = 1e9;
      if (uStarR > 0.001){ float d2 = bq * bq - (dot(ro, ro) - uStarR * uStarR); if (d2 > 0.0) tStar = -bq - sqrt(d2); }

      // volume: nuvem e remanescente
      float RB = max(9.5, uShellR * 1.25 + 1.0);
      float disc = bq * bq - (dot(ro, ro) - RB * RB);
      if (disc > 0.0 && (uCloud > 0.001 || uShellB > 0.001)){
        float tA = max(-bq - sqrt(disc), 0.0);
        float tB = min(-bq + sqrt(disc), shadow ? tc : 1e9);
        tB = min(tB, tStar);
        float dt = (tB - tA) / float(STEPS);
        float t = tA + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 warm = bb(0.35);
        for (int i = 0; i < STEPS; i++){
          if (t > tB) break;
          vec3 p = t < tcl ? ro + rd * t : cp + rd2 * (t - tcl);
          float r = length(p);
          if (uCloud > 0.001){
            float d = cloudD(p);
            if (d > 0.002){
              float L = uProto * 1.4 / (1.0 + r * r * 1.5) + uStarB * 2.2 / (1.0 + r * r * 0.18);
              vec3 e = vec3(0.5, 0.4, 0.33) * d * L * 0.3 * mix(warm, bb(min(uStarT, 0.62)), step(0.001, uStarB)) + vec3(0.42, 0.46, 0.55) * d * 0.014 * (1.0 - smoothstep(0.2, 1.2, d));
              col += Tr * e * dt;
              Tr *= exp(-d * 1.15 * dt);
            }
          }
          if (uShellB > 0.001){
            float tint; float s = shellD(p, tint);
            if (s > 0.003){
              vec3 sc = mix(vec3(0.95, 0.36, 0.32), vec3(0.45, 0.68, 0.8), smoothstep(0.45, 0.75, tint) * smoothstep(uShellR * 0.85, uShellR, r));
              sc = mix(sc, vec3(0.9, 0.84, 0.76), 0.25);
              col += Tr * sc * s * uShellB * dt * 0.075;
              Tr *= exp(-s * 0.04 * dt);
            }
          }
          if (Tr < 0.01) break;
          t += dt;
        }
      }

      // superfície estelar: granulação e escurecimento de borda
      if (tStar < 1e8){
        vec3 n = normalize(ro + rd * tStar);
        float mu = max(dot(n, -rd), 0.0);
        float giant = smoothstep(0.8, 0.3, uStarT);
        vec3 sp = n * mix(5.0, 1.25, giant) + vec3(uTime * 0.008, 0.0, uTime * 0.005);
        float g = fbm3(sp);
        float cells = 1.0 - abs(n3(sp * 1.7 + 4.0) * 2.0 - 1.0);
        g = mix(g, g * (0.55 + 0.9 * cells), giant);
        float limb = mix(0.4 + 0.6 * pow(mu, 0.5), 0.15 + 0.85 * pow(mu, 0.8), giant);
        float tt = uStarT * (0.9 + 0.2 * g);
        float lum = mix(2.6, 0.75, giant);
        col += Tr * bb(tt) * uStarB * limb * (0.6 + 0.8 * g) * lum;
        Tr = 0.0;
      }
      // coroa discreta
      if (uStarB > 0.0){
        float bs = length(cross(ro, rd));
        float x = max(bs - uStarR, 0.0) / max(uStarR, 0.2);
        col += Tr * bb(uStarT) * uStarB * (exp(-x * 4.0) * 0.22 + exp(-x * 0.7) * 0.025) * mix(1.0, 0.35, smoothstep(0.8, 0.3, uStarT)) * step(0.0, tc);
      }
      // clarão do colapso
      if (uFlash > 0.0){
        float bf = length(cross(ro, rd));
        col += bb(1.25) * uFlash * (exp(-bf * bf * 2.0) * 6.0 + exp(-bf * 0.6) * 0.5) * step(0.0, tc);
      }
      // disco de acreção residual (dois segmentos do raio dobrado)
      if (uDisk > 0.001){
        float ty = -ro.y / rd.y;
        if (ty > 0.0 && ty < tcl){ vec4 d = diskAt(ro + rd * ty, rd, rs); col += Tr * d.rgb; Tr *= 1.0 - d.a; }
        if (!shadow && tc > 0.0){
          float ty2 = -cp.y / rd2.y;
          if (ty2 > 0.0){ vec4 d = diskAt(cp + rd2 * ty2, rd2, rs); col += Tr * d.rgb * 0.8; Tr *= 1.0 - d.a; }
        }
        // anel de fótons tênue
        if (!shadow && tc > 0.0) col += Tr * bb(0.9) * exp(-abs(b - 2.6 * rs) * 18.0 / max(rs, 0.05)) * 0.18 * uDisk;
      }
      col *= uFade;
      if (!shadow) col += Tr * sky(rd2) * uSky;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  H.Genesis = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(50, 1, 0.1, 6000);
      this.u = {
        uNoise: H.U.uNoise, uTime: H.U.uTime,
        uCam: { value: new T.Vector3(0, 0, 16) }, uBasis: { value: new T.Matrix3() },
        uTan: { value: 0.36 }, uAspect: { value: 1 }, uPix: { value: 0.001 },
        uCloud: { value: 1 }, uCollapse: { value: 0 }, uCavity: { value: 0 }, uProto: { value: 0 },
        uStarR: { value: 0 }, uStarT: { value: 1 }, uStarB: { value: 0 }, uFlash: { value: 0 },
        uShellR: { value: 0 }, uShellB: { value: 0 }, uBH: { value: 0 }, uDisk: { value: 0 },
        uFade: { value: 1 }, uSky: { value: 1 },
      };
      this.quad = H.fsMesh(new T.ShaderMaterial({ uniforms: this.u, vertexShader: H.GLSL.fsVert, fragmentShader: frag(Q.genSteps), depthTest: false, depthWrite: false }));
      this.quad.renderOrder = -5;
      // galáxia revelada no fim
      this.gal = H.makeGalaxy({ count: Q.mobile ? 60000 : 150000, radius: 60, seed: 101, spin: 0.3, lum: 0.75, coreInt: 0.6, dust: 0.04, dustK: 0.45 });
      this.gal.group.visible = false;
      this.scene.add(this.quad, this.gal.group);
      this.aspect = 1;
      this.R = 60;
      this.g0r = this.R * 0.55;
      this.P = { exposure: 1.0, bloom: 0.32, radius: 0.5, threshold: 0.9, grain: 0.022 };
      this._f = new T.Vector3(); this._r = new T.Vector3(); this._u = new T.Vector3(); this._p = new T.Vector3();
    }
    resize(w, h) { this.aspect = w / h; this.u.uAspect.value = w / h; this.camera.aspect = w / h; this.hPx = h; if (w < h) this.camera.setViewOffset(w, h, 0, h * 0.14, w, h); else this.camera.clearViewOffset(); this.camera.updateProjectionMatrix(); }
    update(p, time) {
      const S = H.smooth, u = this.u;
      const ignite = S(0.28, 0.34, p);
      const giant = S(0.43, 0.56, p);
      const gone = S(0.575, 0.592, p);
      u.uCollapse.value = S(0.04, 0.3, p);
      u.uProto.value = (0.22 + 0.78 * S(0.14, 0.27, p)) * (1 - S(0.3, 0.36, p));
      u.uCloud.value = 1 - S(0.36, 0.52, p);
      u.uCavity.value = S(0.3, 0.5, p) * 10;
      u.uStarR.value = ignite > 0 ? H.lerp(0.2, 1.6, H.ease.inOut(giant)) * (1 - gone) : 0;
      u.uStarT.value = H.lerp(1.0, 0.06, giant);
      u.uStarB.value = ignite * H.lerp(1.0, 0.8, giant) * (1 - gone);
      u.uFlash.value = S(0.578, 0.594, p) * (1 - S(0.594, 0.67, p));
      const sp = H.range(p, 0.585, 0.88);
      u.uShellR.value = 0.25 + 9.0 * (1 - Math.pow(1 - sp, 2.2));
      u.uShellB.value = S(0.585, 0.61, p) * (1 - S(0.74, 0.86, p)) * H.lerp(1.4, 0.6, H.range(p, 0.6, 0.8));
      u.uBH.value = S(0.66, 0.75, p) * (1 - S(0.84, 0.93, p));
      u.uDisk.value = S(0.7, 0.8, p);
      const zoom = S(0.84, 1.0, p);
      u.uFade.value = 1 - S(0.84, 0.9, p);
      u.uSky.value = 1 - S(0.9, 0.97, p) * 0.6;

      // câmera do raymarch
      const dist = 17 - 4 * S(0, 0.42, p) + 15 * S(0.58, 0.76, p) - 9 * S(0.72, 0.84, p);
      const el = H.lerp(0.06, 0.2, S(0.62, 0.8, p));
      const az = 0.35 + p * 0.9 + time * 0.004;
      const pos = this._p.set(Math.cos(el) * Math.sin(az) * dist, Math.sin(el) * dist, Math.cos(el) * Math.cos(az) * dist);
      const f = this._f.copy(pos).multiplyScalar(-1).normalize();
      const r = this._r.crossVectors(f, new T.Vector3(0, 1, 0)).normalize();
      const up = this._u.crossVectors(r, f);
      // o objeto fica levemente à direita — espaço para o texto à esquerda
      const off = this.aspect > 1 ? -0.14 : 0;
      f.addScaledVector(r, off).addScaledVector(up, this.aspect > 1 ? 0 : -0.2).normalize();
      r.crossVectors(f, new T.Vector3(0, 1, 0)).normalize(); up.crossVectors(r, f);
      u.uBasis.value.set(r.x, up.x, f.x, r.y, up.y, f.y, r.z, up.z, f.z);
      u.uCam.value.copy(pos);
      const tn = Math.tan(T.MathUtils.degToRad(40) / 2) * (this.aspect < 1 ? Math.min(1.9, 1 / (this.aspect * 1.25)) : 1);
      u.uTan.value = tn;
      u.uPix.value = (2 * tn) / (this.hPx || 800);

      // revelação da galáxia: a câmera recua de dentro do braço até a vista de conjunto
      const show = zoom > 0.001;
      this.gal.group.visible = show;
      if (show) {
        const gt = time * 0.4 + p * 2.0;
        this.gal.uniforms.uGT.value = gt;
        const th = H.armAngle(this.g0r, this.R, 0, 2, 0.32) + gt * this.gal.omega(this.g0r);
        const G0 = new T.Vector3(Math.cos(th) * this.g0r, 0, Math.sin(th) * this.g0r);
        const e = H.ease.inOut(zoom);
        const near = G0.clone().add(new T.Vector3(0, 5, 16));
        const far = new T.Vector3(-30, 118, 108).multiplyScalar(this.aspect < 1 ? 1.45 : 1).applyAxisAngle(new T.Vector3(0, 1, 0), time * 0.015);
        const cpos = near.lerp(far, e);
        const tgt = G0.clone().lerp(new T.Vector3(this.aspect > 1 ? -26 : 0, 0, 0), e);
        this.camera.fov = 50;
        this.camera.updateProjectionMatrix();
        H.aimCamera(this.camera, cpos, tgt, 0);
        this.gal.setK(H.projK(this.camera, this.hPx));
        this.gal.setOpacity(S(0.0, 0.35, zoom));
      }
    }
  };
})();
