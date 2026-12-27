/* HORIZONTE — contas puras: interpolação, suavização, sorteio e progresso da rolagem.
   Nada aqui usa Three.js, a placa de vídeo ou a página, só números. Por isso este arquivo
   também roda fora do navegador, o que permite testá-lo sozinho. */
(() => {
  const H = (globalThis.H = globalThis.H || {});

  /* ---------- interpolação ---------- */
  H.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  H.lerp = (a, b, t) => a + (b - a) * t;
  // posição de x entre a e b, de 0 a 1
  H.range = (x, a, b) => H.clamp((x - a) / (b - a), 0, 1);
  // como o smoothstep do GLSL: vai de 0 a 1 com início e fim suaves
  H.smooth = (a, b, x) => { const t = H.range(x, a, b); return t * t * (3 - 2 * t); };
  // aproxima a de b com inércia; o resultado não depende da taxa de quadros
  H.damp = (a, b, lambda, dt) => H.lerp(a, b, 1 - Math.exp(-lambda * dt));
  H.ease = {
    inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    out: (t) => 1 - Math.pow(1 - t, 3),
    in: (t) => t * t * t,
    sine: (t) => -(Math.cos(Math.PI * t) - 1) / 2,
  };
  // número animado por tempos-chave: vale values[i] em times[i]
  H.keyNum = (values, times, easing = H.ease.sine) => (t) => {
    t = H.clamp(t, times[0], times[times.length - 1]);
    let i = 0;
    while (i < times.length - 2 && t > times[i + 1]) i++;
    return H.lerp(values[i], values[i + 1], easing(H.range(t, times[i], times[i + 1])));
  };

  /* ---------- rolagem ---------- */
  // progresso de uma seção na tela, de 0 a 1. Seção mais alta que a tela: 0 quando o topo encosta
  // no topo da tela e 1 quando o fim encosta no fim. Seção que cabe na tela: 0 quando começa a
  // entrar por baixo e 1 quando termina de sair por cima.
  H.scrollProgress = (top, height, viewport) => {
    const span = height - viewport;
    if (span > 10) return H.clamp(-top / span, 0, 1);
    return H.clamp((viewport - top) / (viewport + height), 0, 1);
  };

  /* ---------- sorteio ---------- */
  // gerador pseudo-aleatório determinístico (mulberry32): a mesma semente dá sempre a mesma sequência
  H.rng = (seed) => {
    let s = seed >>> 0;
    return () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  // sorteio em curva de sino (média 0, desvio 1) a partir de um gerador uniforme
  H.gauss = (r) => {
    let u = 0;
    while (u === 0) u = r();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r());
  };
})();
