/* HORIZONTE — orquestração: carregamento, vistas 3D ancoradas nas seções, legendas e revelações */
(async () => {
  const T = THREE, H = window.H;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const bar = $('.preloader-bar span');
  const setP = async (p) => { if (bar) bar.style.transform = `scaleX(${p})`; await H.frame(); };

  /* ---------- renderer ---------- */
  // WebGL 2 é obrigatório para as cenas. Sem ele (navegador antigo, aceleração de hardware
  // desligada, driver bloqueado) o ensaio continua legível: textos, legendas e menu funcionam,
  // e um aviso explica por que as cenas 3D não aparecem.
  const canvas = $('#gl');
  const hasWebGL2 = (() => {
    try {
      const ctx = document.createElement('canvas').getContext('webgl2');
      ctx?.getExtension('WEBGL_lose_context')?.loseContext(); // só um teste: libera na hora
      return !!ctx;
    } catch (e) { return false; }
  })();
  let renderer = null;
  if (hasWebGL2) {
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
      if (!renderer.capabilities.isWebGL2) { renderer.dispose(); renderer = null; }
    } catch (e) { renderer = null; }
  }
  const gl = !!renderer;
  // versão sem 3D: sem imagem na tela, as descrições das cenas também saem dos leitores de tela
  const setNo3D = (off) => {
    root.classList.toggle('no-webgl', off);
    $$('[data-view]').forEach((el) => el.setAttribute('aria-hidden', off));
  };
  if (!gl) setNo3D(true);

  /* ---------- tamanho ---------- */
  const views = [];
  let Q = null, post = null, W = innerWidth, Hh = innerHeight, dpr = 1, scale = 1;
  const applySize = () => {
    W = innerWidth; Hh = innerHeight;
    if (!gl) return;
    dpr = Math.min(devicePixelRatio || 1, Q.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, Hh, false);
    // teto de pixels por nível: protege telas muito grandes (4K) sem mudar telas comuns
    const cap = Math.sqrt(Q.maxPixels / (W * Hh * dpr * dpr));
    post.setSize(W, Hh, dpr, Math.min(scale, cap));
    views.forEach((o) => { o.w = 0; });
  };
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(applySize, 120); });

  // progresso de uma seção: 0 quando o topo encosta no topo da tela, 1 quando o fim encosta no fim
  const progressOf = (sec) => {
    const r = sec.getBoundingClientRect();
    const span = r.height - Hh;
    if (span > 10) return H.clamp(-r.top / span, 0, 1);
    return H.clamp((Hh - r.top) / (Hh + r.height), 0, 1);
  };
  const drawView = (o, rect, time, dt) => {
    const k = post.k;
    const w = Math.round(rect.width * k), h = Math.round(rect.height * k);
    if (w !== o.w || h !== o.h) { o.w = w; o.h = h; o.v.resize(w, h); }
    o.v.update(o.p, time, dt);
    post.view(o.v, rect, Hh);
  };

  if (gl) {
    renderer.autoClear = false;
    renderer.outputColorSpace = T.LinearSRGBColorSpace;

    const coarse = matchMedia('(pointer: coarse)').matches;
    const mobile = coarse || Math.min(innerWidth, innerHeight) < 620;
    H.U.uNoise.value = H.makeNoiseTexture(64);
    // nível de qualidade medido na placa de vídeo (ver quality.js)
    Q = H.quality(renderer, mobile, H.U.uNoise.value);
    root.dataset.quality = Q.tier;
    scale = Q.scale;

    await setP(0.08);
    post = new H.Post(renderer);

    /* ---------- vistas ---------- */
    const factories = {
      genesis: () => new H.Genesis(Q),
      galaxy: () => new H.GalaxyView(Q),
      spiral: () => new H.MorphView(Q, 'spiral'),
      elliptical: () => new H.MorphView(Q, 'elliptical'),
      irregular: () => new H.MorphView(Q, 'irregular'),
      collision: () => new H.Collision(Q),
      blackhole: () => new H.BlackHole(Q),
      sky: () => new H.SkyView(Q),
      scale: () => new H.ScaleView(Q),
    };
    const els = $$('[data-view]');
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      views.push({ el, name: el.dataset.view, v: factories[el.dataset.view](), sec: el.closest('[data-track]') || el.closest('section'), p: 0, w: 0, h: 0, seq: !!el.closest('.seq') });
      await setP(0.12 + (i / els.length) * 0.6);
    }
    applySize();

    // perda do contexto WebGL (placa de vídeo reiniciada, driver atualizado, notebook trocando de GPU):
    // o three.js pausa o desenho e recria tudo quando o navegador restaura o contexto. Se ele não
    // voltar em alguns segundos, a página mostra a versão sem 3D em vez de ficar preta e parada.
    let lostTimer = 0;
    canvas.addEventListener('webglcontextlost', () => {
      clearTimeout(lostTimer);
      lostTimer = setTimeout(() => setNo3D(true), 4000);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      clearTimeout(lostTimer);
      setNo3D(false);
      applySize();
    });

    /* ---------- aquecimento ---------- */
    // prepara uma cena por vez numa área de 16×16 px: o suficiente para compilar os shaders
    // e enviar os dados à GPU. Desenhar as 9 cenas em tela cheia aqui congelava PCs fracos
    // antes mesmo de o site aparecer.
    const tiny = { left: 0, top: Hh - 16, width: 16, height: 16, bottom: Hh };
    post.begin();
    for (let i = 0; i < views.length; i++) {
      const o = views[i];
      o.p = 0.5;
      drawView(o, tiny, 0, 0.016);
      await setP(0.75 + (i / views.length) * 0.25);
    }
    views.forEach((o) => { o.p = progressOf(o.sec); });
  }
  root.classList.add('is-loaded');

  /* ---------- legendas das sequências ---------- */
  const seqs = $$('.seq').map((sec) => ({
    sec,
    caps: $$('[data-a]', sec).map((el) => ({
      el, a: +el.dataset.a, b: +el.dataset.b, on: false,
      // números que contam ao aparecer
      counters: $$('[data-count]', el).map((n) => ({ el: n, to: +n.dataset.count, dec: +(n.dataset.dec || 0), t0: -1, done: true })),
    })),
    p: 0,
  }));

  /* ---------- revelações ao entrar na tela ---------- */
  $$('[data-split]').forEach((el) => {
    let i = 0;
    const walk = (node) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          const f = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((w) => {
            if (!w) return;
            if (/^\s+$/.test(w)) { f.appendChild(document.createTextNode(' ')); return; }
            const s = document.createElement('span'); s.className = 'w';
            const inner = document.createElement('span'); inner.textContent = w; inner.style.setProperty('--i', i++);
            s.appendChild(inner); f.appendChild(s);
          });
          n.replaceWith(f);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
    };
    walk(el);
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
  $$('.reveal').forEach((el) => io.observe(el));

  /* ---------- cabeçalho e menu ---------- */
  const header = $('.site-header');
  const menuBtn = $('.menu-btn');
  // com o menu aberto, o conteúdo atrás dele fica inerte: o Tab passa só pelo cabeçalho e pelos
  // links do menu, e leitores de tela não leem o que está coberto
  const behindMenu = $$('main, .site-footer, .gl-notice');
  const isMenuOpen = () => root.classList.contains('menu-open');
  const setMenu = (open) => {
    root.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.textContent = open ? 'Fechar' : 'Menu';
    behindMenu.forEach((el) => { el.inert = open; });
  };
  menuBtn.addEventListener('click', () => setMenu(!isMenuOpen()));
  $$('.menu-overlay a, a.wordmark').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !isMenuOpen()) return;
    setMenu(false);
    menuBtn.focus(); // devolve o foco a quem abriu o menu
  });
  // acima de 900 px o botão some (ver style.css): fecha para o menu não ficar preso na tela
  matchMedia('(max-width: 900px)').addEventListener('change', (e) => { if (!e.matches) setMenu(false); });
  $('.gl-notice button')?.addEventListener('click', (e) => e.currentTarget.parentElement.classList.add('is-closed'));
  const navLinks = $$('.site-nav a');
  const sections = navLinks.map((a) => $(a.getAttribute('href')));

  /* ---------- laço ---------- */
  const start = performance.now();
  let last = start, time = 0;
  // "reduzir movimento" ligado no sistema: o relógio das cenas para, então nada se mexe sozinho
  // (giro, deriva, cintilação). A rolagem continua conduzindo a história, mas sem inércia.
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const P = { exposure: 1.0, bloom: 0.24, radius: 0.28, threshold: 0.85, grain: 0.02 };

  // resolução dinâmica: mede o tempo de quadro em janelas de 0,5 s. Para reduzir usa a mediana
  // (ignora engasgos isolados, como a compilação de um shader) e reduz de uma vez na proporção
  // necessária, já que o custo cai com o quadrado da escala. Um quadro acima de 700 ms, ou dois
  // seguidos acima de 150 ms, bastam para agir na hora (risco de a placa de vídeo reiniciar).
  // Para subir usa a média: só com folga real por 4 s seguidos.
  const tune = { t0: start, dts: [], good: 0, lastDrop: -1e9 };
  const median = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
  const autoScale = (now, frameMs) => {
    if (now - start < 1000) { tune.t0 = now; tune.dts.length = 0; return; } // ignora o 1º segundo
    const d = tune.dts;
    d.push(frameMs);
    const n = d.length;
    const slowPair = n >= 2 && Math.min(d[n - 1], d[n - 2]) > 150;
    const verySlow = frameMs > 700 || slowPair;
    if (!verySlow && (now - tune.t0 < 500 || n < 3)) return;
    const ms = frameMs > 700 ? frameMs : slowPair ? Math.min(d[n - 1], d[n - 2]) : median(d);
    const avg = mean(d);
    tune.t0 = now; d.length = 0;
    if (ms > 23 && scale > Q.minScale) {
      scale = Math.max(Q.minScale, Math.min(scale - 0.05, scale * Math.sqrt(16.7 / ms)));
      tune.lastDrop = now; tune.good = 0; applySize();
    } else if (avg < 17.6 && scale < Q.maxScale && now - tune.lastDrop > 12000) {
      if (++tune.good >= 8) { scale = Math.min(Q.maxScale, scale + 0.05); tune.good = 0; applySize(); }
    } else tune.good = 0;
  };

  // ferramentas de desenvolvimento, só com ?debug no endereço. No console, em H.debug:
  // noDamp = true desliga a inércia da rolagem, forceRender = true desenha mesmo com a aba
  // escondida, go(y) rola até y e tick() desenha um quadro na hora
  const debug = new URLSearchParams(location.search).has('debug')
    ? (H.debug = { views, post, quality: Q, noDamp: false, forceRender: false, go: (y) => scrollTo(0, y), tick: () => frame(performance.now()) })
    : null;

  const frame = (now) => {
    // aba escondida: não mede (o tempo parado não é lentidão)
    if (document.hidden && !debug?.forceRender) { last = now; tune.t0 = now; tune.dts.length = 0; return; }
    const frameMs = now - last;
    const dt = Math.min(0.05, frameMs / 1000); last = now;
    if (!calm.matches) time += dt;
    H.U.uTime.value = time;

    if (gl) {
      autoScale(now, frameMs);
      post.begin();
      for (const o of views) {
        const rect = o.el.getBoundingClientRect();
        if (rect.bottom <= 0 || rect.top >= Hh || rect.width < 2) continue;
        const target = progressOf(o.sec);
        o.p = o.seq && !debug?.noDamp && !calm.matches ? H.damp(o.p, target, 3.2, dt) : target;
        if (Math.abs(o.p - target) < 1e-4) o.p = target;
        drawView(o, rect, time, dt);
      }
      post.end(P, dt);
    }

    for (const s of seqs) {
      const r = s.sec.getBoundingClientRect();
      if (r.bottom < -Hh || r.top > Hh * 2) continue;
      const v = views.find((o) => o.sec === s.sec);
      const p = v ? v.p : progressOf(s.sec);
      for (const c of s.caps) {
        const on = p >= c.a && p <= c.b;
        if (on !== c.on) {
          c.on = on; c.el.classList.toggle('on', on);
          if (on) c.counters.forEach((n) => { n.t0 = now; n.done = false; });
        }
        if (c.on) for (const n of c.counters) {
          if (n.done) continue;
          const k = calm.matches ? 1 : Math.min(1, (now - n.t0) / 1900);
          const v = n.to * (1 - Math.pow(1 - k, 4));
          n.el.textContent = v.toLocaleString('pt-BR', { minimumFractionDigits: n.dec, maximumFractionDigits: n.dec });
          if (k >= 1) n.done = true;
        }
      }
      s.sec.style.setProperty('--p', p.toFixed(4));
    }

    header.classList.toggle('is-scrolled', scrollY > 40);
    let cur = -1;
    sections.forEach((s, i) => { if (s && s.getBoundingClientRect().top < Hh * 0.5) cur = i; });
    navLinks.forEach((a, i) => a.classList.toggle('is-current', i === cur));
  };
  const loop = (now) => { requestAnimationFrame(loop); frame(now); };
  requestAnimationFrame(loop);
})();
