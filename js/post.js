/* HORIZONTE — um único canvas, várias "janelas" 3D posicionadas pelos elementos da página.
   Cada vista é desenhada no retângulo do seu elemento; depois um bloom suave e a gradação final.

   Bloom: pirâmide com downsample de 13 amostras e upsample em tenda (filtro contínuo e radial).
   Substitui o UnrealBloomPass, cujo desfoque gaussiano truncado em 1 sigma e separável
   produzia bordas duras e quadradas ao redor das luzes. */
(() => {
  const T = THREE, H = window.H;

  // limiar suave + downsample de 13 amostras (Jimenez, 2014)
  const downFrag = /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; uniform int uPrefilter;
    vec3 s(vec2 o){ return texture(tSrc, vUv + o * uTexel).rgb; }
    void main(){
      vec3 a = s(vec2(-2.0, 2.0)), b = s(vec2(0.0, 2.0)), c = s(vec2(2.0, 2.0));
      vec3 d = s(vec2(-2.0, 0.0)), e = s(vec2(0.0, 0.0)), f = s(vec2(2.0, 0.0));
      vec3 g = s(vec2(-2.0, -2.0)), h = s(vec2(0.0, -2.0)), i = s(vec2(2.0, -2.0));
      vec3 j = s(vec2(-1.0, 1.0)), k = s(vec2(1.0, 1.0)), l = s(vec2(-1.0, -1.0)), m = s(vec2(1.0, -1.0));
      vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
      if (uPrefilter == 1){
        // mesma regra de luminância do bloom anterior, com transição suave (sem cortes duros)
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        col *= smoothstep(uThreshold - 0.12, uThreshold + 0.12, lum);
      }
      gl_FragColor = vec4(col, 1.0);
    }
  `;
  // upsample em tenda 3x3 somado ao nível atual
  const upFrag = /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tLow, tCur; uniform vec2 uTexel; uniform float uCurW, uLowW;
    vec3 s(vec2 o){ return texture(tLow, vUv + o * uTexel).rgb; }
    void main(){
      vec3 t = s(vec2(0.0)) * 4.0
             + (s(vec2(-1.0, 0.0)) + s(vec2(1.0, 0.0)) + s(vec2(0.0, -1.0)) + s(vec2(0.0, 1.0))) * 2.0
             + (s(vec2(-1.0, -1.0)) + s(vec2(1.0, -1.0)) + s(vec2(-1.0, 1.0)) + s(vec2(1.0, 1.0)));
      gl_FragColor = vec4(texture(tCur, vUv).rgb * uCurW + t / 16.0 * uLowW, 1.0);
    }
  `;

  const finalFrag = /* glsl */ `
    varying vec2 vUv;
    uniform sampler2D tIn, tBloom; uniform vec2 uRes; uniform float uTime, uExposure, uGrain, uBloom;
    ${H.GLSL.hash}
    vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
    void main(){
      vec3 col = (texture(tIn, vUv).rgb + texture(tBloom, vUv).rgb * uBloom) * uExposure;
      col = aces(col);
      col = pow(col, vec3(1.0 / 2.2));
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      vec2 px = vUv * uRes;
      col += (hash12(px + fract(uTime * 7.31) * 113.0) - 0.5) * uGrain * smoothstep(0.05, 0.3, l);
      // dithering triangular de ±1 nível (8 bits): elimina degraus nos gradientes escuros
      float n = hash12(px + fract(uTime * 3.17) * 71.0) - hash12(px.yx + fract(uTime * 5.03) * 97.0);
      col += n / 255.0;
      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `;

  // pesos por nível: mesma distribuição efetiva do bloom anterior (incluindo o halo largo), agora contínua
  const LEVEL_W = [0.78, 0.64, 0.49, 0.36, 0.3, 0.24, 0.14];

  H.Post = class {
    constructor(renderer) {
      this.r = renderer;
      this.rt = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, depthBuffer: true, stencilBuffer: false });
      const opt = { type: T.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
      this.down = LEVEL_W.map(() => new T.WebGLRenderTarget(2, 2, opt));
      this.up = LEVEL_W.map(() => new T.WebGLRenderTarget(2, 2, opt));
      this.quad = new H.FullScreenQuad();
      this.downMat = new T.ShaderMaterial({
        uniforms: { tSrc: { value: null }, uTexel: { value: new T.Vector2() }, uThreshold: { value: 0.85 }, uPrefilter: { value: 0 } },
        vertexShader: H.GLSL.fsVert, fragmentShader: downFrag, depthTest: false, depthWrite: false,
      });
      this.upMat = new T.ShaderMaterial({
        uniforms: { tLow: { value: null }, tCur: { value: null }, uTexel: { value: new T.Vector2() }, uCurW: { value: 1 }, uLowW: { value: 1 } },
        vertexShader: H.GLSL.fsVert, fragmentShader: upFrag, depthTest: false, depthWrite: false,
      });
      this.final = new T.ShaderMaterial({
        uniforms: {
          tIn: { value: null }, tBloom: { value: null }, uRes: { value: new T.Vector2() }, uTime: H.U.uTime,
          uExposure: { value: 1 }, uGrain: { value: 0.022 }, uBloom: { value: 0.24 },
        },
        vertexShader: H.GLSL.fsVert, fragmentShader: finalFrag, depthTest: false, depthWrite: false,
      });
      this.scale = 1;
    }
    setSize(cssW, cssH, dpr, scale) {
      this.k = dpr * scale;
      const w = Math.max(2, Math.round(cssW * this.k)), h = Math.max(2, Math.round(cssH * this.k));
      this.rt.setSize(w, h);
      let bw = w, bh = h;
      for (let i = 0; i < LEVEL_W.length; i++) {
        bw = Math.max(1, Math.round(bw / 2)); bh = Math.max(1, Math.round(bh / 2));
        this.down[i].setSize(bw, bh); this.up[i].setSize(bw, bh);
      }
      this.final.uniforms.uRes.value.set(cssW * dpr, cssH * dpr);
      H.U.uPR.value = this.k;
      this.w = w; this.h = h;
    }
    begin() {
      const rt = this.rt;
      rt.viewport.set(0, 0, this.w, this.h); rt.scissor.set(0, 0, this.w, this.h); rt.scissorTest = false;
      this.r.setRenderTarget(rt);
      this.r.setClearColor(0x000000, 1);
      this.r.clear(true, true, false);
    }
    // rect em px CSS (getBoundingClientRect), recortado à tela
    view(v, rect, cssH) {
      const k = this.k, rt = this.rt;
      const x = Math.floor(rect.left * k), w = Math.ceil(rect.width * k);
      const h = Math.ceil(rect.height * k), y = Math.floor((cssH - rect.bottom) * k);
      rt.viewport.set(x, y, w, h);
      rt.scissor.set(Math.max(0, x), Math.max(0, y), Math.min(w, this.w - Math.max(0, x)), Math.min(h, this.h - Math.max(0, y)));
      rt.scissorTest = true;
      this.r.setRenderTarget(rt);
      this.r.render(v.scene, v.camera);
    }
    pass(mat, target) {
      this.quad.material = mat;
      this.r.setRenderTarget(target);
      this.quad.render(this.r);
    }
    bloom(threshold) {
      const n = LEVEL_W.length, dm = this.downMat.uniforms, um = this.upMat.uniforms;
      // descida: limiar + 13 amostras, nível a nível
      for (let i = 0; i < n; i++) {
        const src = i === 0 ? this.rt : this.down[i - 1];
        dm.tSrc.value = src.texture;
        dm.uTexel.value.set(1 / src.width, 1 / src.height);
        dm.uPrefilter.value = i === 0 ? 1 : 0;
        dm.uThreshold.value = threshold;
        this.pass(this.downMat, this.down[i]);
      }
      // subida: tenda 3x3, acumulando os pesos de cada nível
      for (let i = n - 2; i >= 0; i--) {
        const low = i === n - 2 ? this.down[n - 1] : this.up[i + 1];
        um.tLow.value = low.texture;
        um.tCur.value = this.down[i].texture;
        um.uTexel.value.set(1 / low.width, 1 / low.height);
        um.uCurW.value = LEVEL_W[i];
        um.uLowW.value = i === n - 2 ? LEVEL_W[n - 1] : 1;
        this.pass(this.upMat, this.up[i]);
      }
      return this.up[0].texture;
    }
    end(P) {
      const rt = this.rt;
      rt.viewport.set(0, 0, this.w, this.h); rt.scissorTest = false;
      const u = this.final.uniforms;
      u.tBloom.value = P.bloom > 0.001 ? this.bloom(P.threshold) : this.rt.texture;
      u.uBloom.value = P.bloom > 0.001 ? P.bloom : 0;
      u.tIn.value = rt.texture; u.uExposure.value = P.exposure; u.uGrain.value = P.grain;
      this.pass(this.final, null);
    }
  };
})();
