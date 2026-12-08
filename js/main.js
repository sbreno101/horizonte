/* HORIZONTE — orquestração: carregamento, vistas 3D ancoradas nas seções, legendas e revelações */
(async () => {
  const T = THREE, H = window.H;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const root = document.documentElement;
  const bar = $('.preloader-bar span');
  const setP = async (p) => { if (bar) bar.style.transform = `scaleX(${p})`; await H.frame(); };

  /* ---------- renderer ---------- */
  const canvas = $('#gl');
  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, alpha: false });
    if (!renderer.capabilities.isWebGL2) throw new Error('webgl2');
  } catch (e) {
    root.classList.add('no-webgl', 'is-loaded');
    return;
  }
  renderer.autoClear = false;
  renderer.outputColorSpace = T.LinearSRGBColorSpace;

  const coarse = matchMedia('(pointer: coarse)').matches;
  const mobile = coarse || Math.min(innerWidth, innerHeight) < 620;
  H.U.uNoise.value = H.makeNoiseTexture(64);
  // nível de qualidade medido na placa de vídeo (ver quality.js)
  const Q = (H.Q = H.quality(renderer, mobile, H.U.uNoise.value));
  root.dataset.quality = Q.tier;

  await setP(0.08);
  const post = new H.Post(renderer);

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
  const views = [];
  const els = $$('[data-view]');
  for (let i = 0; i < els.length; i++) {
    const el = els[i];
    views.push({ el, name: el.dataset.view, v: factories[el.dataset.view](), sec: el.closest('[data-track]') || el.closest('section'), p: 0, w: 0, h: 0, seq: !!el.closest('.seq') });
    await setP(0.12 + (i / els.length) * 0.6);
  }

  /* ---------- tamanho ---------- */
  let W = innerWidth, Hh = innerHeight, dpr = 1, scale = Q.scale;
  const applySize = () => {
    W = innerWidth; Hh = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, Q.maxDpr);
    renderer.setPixelRatio(dpr);
    renderer.setSize(W, Hh, false);
    // teto de pixels por nível: protege telas muito grandes (4K) sem mudar telas comuns
    const cap = Math.sqrt(Q.maxPixels / (W * Hh * dpr * dpr));
    post.setSize(W, Hh, dpr, Math.min(scale, cap));
    views.forEach((o) => { o.w = 0; });
  };
  applySize();
  let rt;
  addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(applySize, 120); });

  // perda do contexto WebGL (placa de vídeo reiniciada, driver atualizado, notebook trocando de GPU):
  // o three.js pausa o desenho e recria tudo quando o navegador restaura o contexto. Se ele não
  // voltar em alguns segundos, a página mostra a versão sem 3D em vez de ficar preta e parada.
  let lostTimer = 0;
  canvas.addEventListener('webglcontextlost', () => {
    clearTimeout(lostTimer);
    lostTimer = setTimeout(() => root.classList.add('no-webgl'), 4000);
  });
  canvas.addEventListener('webglcontextrestored', () => {
    clearTimeout(lostTimer);
    root.classList.remove('no-webgl');
    applySize();
  });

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
  menuBtn?.addEventListener('click', () => {
    const open = root.classList.toggle('menu-open');
    menuBtn.setAttribute('aria-expanded', open);
    menuBtn.textContent = open ? 'Fechar' : 'Menu';
  });
  $$('.menu-overlay a').forEach((a) => a.addEventListener('click', () => {
    root.classList.remove('menu-open');
    if (menuBtn) { menuBtn.setAttribute('aria-expanded', 'false'); menuBtn.textContent = 'Menu'; }
  }));
  const navLinks = $$('.site-nav a');
  const sections = navLinks.map((a) => $(a.getAttribute('href')));

  /* ---------- laço ---------- */
  let last = performance.now(), time = 0, ema = 16, lastTune = 0, good = 0, lastDrop = -1e9, prevNow = 0;
  const P = { exposure: 1.0, bloom: 0.24, radius: 0.28, threshold: 0.85, grain: 0.02 };
  const frame = (now) => {
    requestAnimationFrame(frame);
    if (document.hidden && !H.forceRender) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now; time += dt;
    H.U.uTime.value = time;

    // resolução dinâmica: protege a fluidez
    ema += ((now - (prevNow || now)) - ema) * 0.05; prevNow = now;
    if (now - lastTune > 1500 && time > 3) {
      lastTune = now;
      if (ema > 23 && scale > Q.minScale) { scale = Math.max(Q.minScale, scale - 0.08); lastDrop = now; good = 0; applySize(); }
      else if (ema < 17.6 && scale < Q.maxScale && now - lastDrop > 12000) { if (++good >= 3) { scale = Math.min(Q.maxScale, scale + 0.05); good = 0; applySize(); } }
      else good = 0;
    }

    post.begin();
    for (const o of views) {
      const rect = o.el.getBoundingClientRect();
      if (rect.bottom <= 0 || rect.top >= Hh || rect.width < 2) continue;
      const target = progressOf(o.sec);
      o.p = o.seq && !H.noDamp ? H.damp(o.p, target, 3.2, dt) : target;
      if (Math.abs(o.p - target) < 1e-4) o.p = target;
      drawView(o, rect, time, dt);
    }
    post.end(P, dt);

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
          const k = Math.min(1, (now - n.t0) / 1900);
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
  requestAnimationFrame(frame);

  H.debug = { views, post, go: (y) => window.scrollTo(0, y), tick: () => frame(performance.now()) };
})();
