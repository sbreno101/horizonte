/* V — Horizonte: buraco negro supermassivo com geodésicas de Schwarzschild, disco de acreção,
   Doppler relativístico, anel de fótons, jatos e queda através do horizonte de eventos */
(() => {
  const T = THREE, H = window.H;

  const frag = (steps) => /* glsl */ `
    #define MAX_STEPS ${steps}
    // brilho do anel de fótons. Com menos passos (níveis reduzidos), alguns raios passam abaixo do
    // raio 1,5 e ainda escapam; sem o limite, a exponencial explode e gera pontos brilhantes no anel.
    // No nível alto (200 passos) a fórmula original é mantida.
    #if MAX_STEPS < 200
      #define RING(minR) exp(-max(minR - 1.5, 0.0) * 16.0)
    #else
      #define RING(minR) exp(-(minR - 1.5) * 16.0)
    #endif
    varying vec2 vUv;
    uniform vec3 uCam; uniform mat3 uBasis;
    uniform float uTan, uAspect, uTime, uJet, uFall, uPixAng, uDisk, uBeam, uCamR;
    ${H.GLSL.hash}
    ${H.GLSL.noise}
    ${H.GLSL.stars}
    const float RIN = 2.9;
    const float ROUT = 16.0;

    vec3 bbody(float t){
      t = clamp(t, 0.0, 2.6);
      vec3 c = mix(vec3(0.32, 0.06, 0.02), vec3(0.95, 0.36, 0.12), smoothstep(0.08, 0.42, t));
      c = mix(c, vec3(1.0, 0.66, 0.38), smoothstep(0.42, 0.72, t));
      c = mix(c, vec3(1.0, 0.9, 0.78), smoothstep(0.72, 1.08, t));
      c = mix(c, vec3(0.86, 0.9, 1.0), smoothstep(1.15, 1.8, t));
      return c * (0.1 + t * t * 1.25);
    }
    float streaks(float a, float r){
      float x = a / 6.2831853;
      float y = log(r);
      return textureLod(uNoise, vec3(x * 3.0, y * 1.3, 0.37), 0.0).r * 0.52
           + textureLod(uNoise, vec3(x * 6.0, y * 3.7, 0.71), 0.0).g * 0.31
           + textureLod(uNoise, vec3(x * 12.0, y * 9.3, 0.13), 0.0).b * 0.17;
    }
    vec4 disk(vec3 p, vec3 dir){
      float r = length(p.xz);
      float phi = atan(p.z, p.x);
      float om = 1.9 * pow(r, -1.5);
      const float P = 9.0;
      float t1 = mod(uTime, P), t2 = mod(uTime + P * 0.5, P);
      float w1 = 1.0 - abs(2.0 * t1 / P - 1.0);
      float n = streaks(phi - om * (t1 - P * 0.5), r) * w1 + streaks(phi - om * (t2 - P * 0.5), r) * (1.0 - w1);
      n = (n - 0.5) * 1.9 + 0.5;
      float dens = smoothstep(0.25, 0.85, n);
      float prof = smoothstep(RIN * 0.8, RIN * 1.1, r) * (1.0 - smoothstep(ROUT * 0.35, ROUT, r));
      float Tn = pow(RIN / r, 0.72) * 1.08;
      vec3 vdir = normalize(vec3(-p.z, 0.0, p.x));
      float beta = min(sqrt(0.5 / max(r - 1.0, 0.2)), 0.75);
      float gam = inversesqrt(1.0 - beta * beta);
      float dop = 1.0 / (gam * (1.0 - beta * dot(vdir, -dir)));
      float grav = sqrt(max(1.0 - 1.0 / r, 0.01));
      float g = dop * grav;
      vec3 col = bbody(Tn * mix(1.0, g, 0.8)) * pow(g, uBeam);
      col *= (0.3 + 1.3 * dens) * prof * uDisk * 0.85;
      float a = clamp(prof * (0.3 + 0.8 * dens), 0.0, 1.0) * 0.93;
      return vec4(col, a);
    }
    vec3 sky(vec3 d){
      vec3 c = starfield(d, uPixAng) * 0.6;
      vec3 bn = normalize(vec3(0.25, 1.0, 0.4));
      float b = dot(d, bn);
      float band = exp(-b * b / 0.035);
      float n = fbm3(d * 2.2 + 1.0);
      float dust = smoothstep(0.5, 0.72, n3(d * 3.6 + 3.0));
      c += mix(vec3(0.6, 0.58, 0.62), vec3(0.85, 0.74, 0.62), smoothstep(0.3, 0.8, n)) * band * smoothstep(0.3, 0.9, n) * 0.07 * (1.0 - dust * 0.85);
      return c;
    }
    void main(){
      vec2 uv = vUv * 2.0 - 1.0; uv.x *= uAspect;
      vec3 rd = normalize(uBasis * vec3(uv * uTan, 1.0));
      vec3 pos = uCam, vel = rd;
      vec3 hv = cross(pos, vel); float h2 = dot(hv, hv);
      vec3 col = vec3(0.0); float Tr = 1.0; float minR = 1e3; bool captured = false;
      for (int i = 0; i < MAX_STEPS; i++){
        float r2 = dot(pos, pos); float r = sqrt(r2);
        minR = min(minR, r);
        float dt = r < 6.0 ? 0.045 * r + 0.012 : min(0.09 * r, 6.0);
        vec3 acc = -1.5 * h2 * pos / (r2 * r2 * r);
        vec3 prev = pos;
        vel += acc * dt; pos += vel * dt;
        // névoa quente sobre o disco
        float rr = length(pos.xz);
        if (rr < 24.0){
          float y = pos.y;
          float hz = exp(-y * y / (0.06 + 0.018 * rr * rr)) * smoothstep(2.0, 3.2, rr) * pow(3.0 / max(rr, 1.0), 1.7);
          col += Tr * vec3(1.0, 0.5, 0.22) * hz * dt * 0.045 * uDisk;
        }
        // jatos relativísticos
        if (uJet > 0.001){
          float ay = abs(pos.y);
          if (ay > 1.2 && ay < 70.0){
            float wj = 0.22 + ay * 0.085;
            float j = exp(-rr * rr / (wj * wj)) * exp(-ay * 0.05) * smoothstep(1.2, 4.0, ay);
            float knots = 0.6 + 0.4 * sin(ay * 1.1 - uTime * 7.0);
            col += Tr * vec3(0.42, 0.55, 1.0) * j * knots * dt * uJet * 1.3;
          }
        }
        // cruzamento do plano do disco
        if (prev.y * pos.y < 0.0){
          float f = prev.y / (prev.y - pos.y);
          vec3 hp = mix(prev, pos, f);
          float hr = length(hp.xz);
          if (hr > RIN * 0.78 && hr < ROUT){
            vec4 d = disk(hp, normalize(vel));
            col += Tr * d.rgb;
            Tr *= 1.0 - d.a;
            if (Tr < 0.01) break;
          }
        }
        if (r2 < 1.0){ captured = true; break; }
        if (r > max(uCamR * 1.05, 30.0) && dot(pos, vel) > 0.0) break;
      }
      if (!captured){
        col += Tr * sky(normalize(vel));
        col += Tr * vec3(1.0, 0.82, 0.62) * RING(minR) * 0.45 * uDisk;
      }
      col *= 1.0 - uFall;
      gl_FragColor = vec4(col, 1.0);
    }
  `;

  H.BlackHole = class {
    constructor(Q) {
      this.scene = new T.Scene();
      this.camera = new T.PerspectiveCamera(45, 1, 0.1, 10);
      this.u = {
        uNoise: H.U.uNoise, uTime: H.U.uTime,
        uCam: { value: new T.Vector3(0, 5, 60) }, uBasis: { value: new T.Matrix3() },
        uTan: { value: 0.4 }, uAspect: { value: 1 }, uJet: { value: 0 }, uFall: { value: 0 },
        uPixAng: { value: 0.001 }, uDisk: { value: 1 }, uBeam: { value: 2.6 }, uCamR: { value: 60 },
      };
      this.quad = H.fsMesh(new T.ShaderMaterial({ uniforms: this.u, vertexShader: H.GLSL.fsVert, fragmentShader: frag(Q.bhSteps), depthTest: false, depthWrite: false }));
      this.scene.add(this.quad);
      const tm = [0, 0.3, 0.6, 1.0];
      this.D = H.keyNum([62, 37, 25, 19], tm);
      this.incl = H.keyNum([17, 8, 3.5, 11], tm);
      this.rollK = H.keyNum([-0.06, 0.04, 0.09, 0.02], tm);
      this.fovK = H.keyNum([34, 36, 40, 42], tm);
      this.u.uBeam.value = 2.2;
      this.P = { exposure: 1.0, bloom: 0.34, radius: 0.5, threshold: 0.85, grain: 0.022 };
      this._pos = new T.Vector3(); this._f = new T.Vector3(); this._r = new T.Vector3(); this._u = new T.Vector3();
      this.aspect = 1;
    }
    resize(w, h) { this.aspect = w / h; this.u.uAspect.value = w / h; this.hPx = h; }
    update(t, time) {
      const ct = H.clamp(t, 0, 1);
      const D = this.D(ct);
      const incl = T.MathUtils.degToRad(this.incl(ct));
      const az = 0.6 + ct * 1.1 + time * 0.006;
      const p = this._pos.set(Math.cos(incl) * Math.cos(az) * D, Math.sin(incl) * D, Math.cos(incl) * Math.sin(az) * D);
      const f = this._f.copy(p).multiplyScalar(-1).normalize();
      const up0 = new T.Vector3(0, 1, 0);
      const r = this._r.crossVectors(f, up0).normalize();
      const u = this._u.crossVectors(r, f);
      const off = this.aspect > 1 ? -0.13 : 0;
      f.addScaledVector(r, off).addScaledVector(u, this.aspect > 1 ? 0 : -0.2).normalize();
      r.crossVectors(f, up0).normalize(); u.crossVectors(r, f);
      const roll = this.rollK(ct);
      const cr = Math.cos(roll), sr = Math.sin(roll);
      const rx = r.clone().multiplyScalar(cr).addScaledVector(u, sr);
      const ux = u.clone().multiplyScalar(cr).addScaledVector(r, -sr);
      this.u.uBasis.value.set(rx.x, ux.x, f.x, rx.y, ux.y, f.y, rx.z, ux.z, f.z);
      this.u.uCam.value.copy(p);
      this.u.uCamR.value = D;
      const tn = Math.tan(T.MathUtils.degToRad(this.fovK(ct)) / 2) * (this.aspect < 1 ? Math.min(1.9, 1 / (this.aspect * 1.25)) : 1);
      this.u.uTan.value = tn;
      this.u.uPixAng.value = (2 * tn) / (this.hPx || 800);
      this.u.uJet.value = 0;
      this.u.uFall.value = 0;
    }
  };
})();
