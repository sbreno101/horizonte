/* HORIZONTE — nível de qualidade.
   Na abertura, mede o desempenho da placa de vídeo com um teste curto e escolhe a resolução,
   os passos dos shaders e o número de partículas. O nível "alta" é a configuração original:
   em placas fortes nada muda. Para testar um nível à mão: ?qualidade=alta|media|baixa */
(() => {
  const T = THREE, H = window.H;

  // valores maiores = mais pesado (o celular usa o menor valor entre a sua config e o nível medido)
  const LEVELS = {
    alta:  { maxDpr: 1.5,  scale: 0.9,  minScale: 0.45, maxScale: 1.0,  maxPixels: 4.2e6, stars: 6000, galaxy: 170000, genGalaxy: 150000, morph: 28000, collision: 13000, genSteps: 64, bhSteps: 200 },
    media: { maxDpr: 1.25, scale: 0.75, minScale: 0.4,  maxScale: 0.9,  maxPixels: 2.2e6, stars: 5000, galaxy: 110000, genGalaxy: 100000, morph: 20000, collision: 10000, genSteps: 48, bhSteps: 150 },
    baixa: { maxDpr: 1.0,  scale: 0.5,  minScale: 0.3,  maxScale: 0.7,  maxPixels: 0.8e6, stars: 3000, galaxy: 50000,  genGalaxy: 45000,  morph: 10000, collision: 6500,  genSteps: 32, bhSteps: 110 },
  };
  const MOBILE = { maxDpr: 1.5, scale: 0.7, minScale: 0.45, maxScale: 0.85, maxPixels: 1.6e6, stars: 3000, galaxy: 60000, genGalaxy: 60000, morph: 12000, collision: 6500, genSteps: 40, bhSteps: 130 };

  // tempo (ms) de uma rodada do teste; acima de "alta" cai para média, acima de "media" cai para baixa
  const LIMITS = { alta: 2, media: 8 };
  const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

  H.QUALITY_LEVELS = LEVELS;

  // decide o nível a partir da medição e do nome da placa (renderização por software é sempre baixa)
  H.pickQuality = (ms, gpu) => {
    if (SOFTWARE.test(gpu || '')) return 'baixa';
    if (!(ms >= 0)) return 'media'; // sem medição confiável: meio-termo seguro
    return ms < LIMITS.alta ? 'alta' : ms < LIMITS.media ? 'media' : 'baixa';
  };

  H.gpuName = (renderer) => {
    try {
      const gl = renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    } catch (e) { return ''; }
  };

  // teste curto: um raymarching em miniatura, com o mesmo tipo de trabalho das cenas do site
  // (leituras da textura de ruído 3D + cálculo), numa área pequena e com leitura de 1 pixel
  // para esperar a GPU terminar. Leva poucos milissegundos em placas boas.
  const benchFrag = /* glsl */ `
    precision highp sampler3D;
    varying vec2 vUv; uniform float uSeed; uniform sampler3D uNoise;
    void main(){
      vec3 ro = vec3(vUv * 2.0 - 1.0, uSeed), rd = normalize(vec3(vUv - 0.5, 1.0));
      vec3 acc = vec3(0.0);
      for (int i = 0; i < 64; i++) {
        vec3 p = ro + rd * float(i) * 0.05;
        vec4 n = textureLod(uNoise, p * 0.37, 0.0) + textureLod(uNoise, p * 1.13 + float(i) * 0.031, 0.0) * 0.5;
        acc += n.rgb * exp(-float(i) * 0.04) * (0.5 + 0.5 * sin(dot(p, n.xyz) * 6.0));
      }
      gl_FragColor = vec4(acc * 0.02, 1.0);
    }
  `;
  H.measureGPU = (renderer, noise) => {
    const size = 384;
    const rt = new T.WebGLRenderTarget(size, size, { depthBuffer: false });
    const mat = new T.ShaderMaterial({
      uniforms: { uSeed: { value: 0.1 }, uNoise: { value: noise } }, vertexShader: H.GLSL.fsVert, fragmentShader: benchFrag, depthTest: false, depthWrite: false,
    });
    const quad = new H.FullScreenQuad(mat);
    const px = new Uint8Array(4);
    const prev = renderer.getRenderTarget();
    const run = (i) => {
      mat.uniforms.uSeed.value = 0.1 + i * 0.013;
      renderer.setRenderTarget(rt);
      quad.render(renderer);
      renderer.readRenderTargetPixels(rt, 0, 0, 1, 1, px);
    };
    try {
      run(0); // compila o shader (não entra na conta)
      const times = [];
      for (let i = 1; i <= 5; i++) {
        const t0 = performance.now();
        run(i);
        const dt = performance.now() - t0;
        times.push(dt);
        if (dt > LIMITS.media * 2) break; // placa muito lenta: não insiste
      }
      times.sort((a, b) => a - b);
      return times[Math.floor(times.length / 2)];
    } catch (e) {
      return NaN;
    } finally {
      renderer.setRenderTarget(prev);
      rt.dispose(); mat.dispose(); quad.dispose();
    }
  };

  // escolhe e monta a configuração final
  H.quality = (renderer, mobile, noise) => {
    const forced = new URLSearchParams(location.search).get('qualidade');
    const gpu = H.gpuName(renderer);
    const ms = LEVELS[forced] ? NaN : H.measureGPU(renderer, noise);
    const tier = LEVELS[forced] ? forced : H.pickQuality(ms, gpu);
    const base = LEVELS[tier];
    const cfg = mobile ? Object.fromEntries(Object.keys(base).map((k) => [k, Math.min(base[k], MOBILE[k])])) : { ...base };
    return { ...cfg, tier, mobile, gpu, ms };
  };
})();
