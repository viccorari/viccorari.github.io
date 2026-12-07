/* Web personal de Víctor Cornejo — sin dependencias.
   1) Fondo: red mesh (LoRa) + brazo robótico que resuelve cinemática inversa (FABRIK) siguiendo el cursor.
   2) Filtros de proyectos.  3) Terminal interactiva.  4) Tema y animaciones de entrada. */
(() => {
  const D = JSON.parse(document.getElementById('datos').textContent);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Tema ---------- */
  const raiz = document.documentElement;
  const guardado = (() => { try { return localStorage.getItem('tema'); } catch { return null; } })();
  if (guardado) raiz.dataset.tema = guardado;
  const temaActual = () => raiz.dataset.tema || (matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro');
  const cambiarTema = () => { const t = temaActual() === 'oscuro' ? 'claro' : 'oscuro'; raiz.dataset.tema = t; try { localStorage.setItem('tema', t); } catch {} return t; };
  $('#tema')?.addEventListener('click', cambiarTema);
  const elegir = () => { try { localStorage.setItem('idioma', $('#idi').dataset.idioma); } catch {} };
  $('#idi')?.addEventListener('click', elegir);

  /* ---------- Lienzo: mesh + brazo con cinemática inversa ---------- */
  const lienzo = $('#lienzo');
  if (lienzo) {
    const c = lienzo.getContext('2d');
    let W = 0, H = 0, nodos = [], pulsos = [], brazo = null, objetivo = { x: 0, y: 0 }, puntero = null, rastro = [], t0 = performance.now();
    const color = n => getComputedStyle(raiz).getPropertyValue(n).trim();
    function medir() {
      const r = lienzo.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
      W = r.width; H = r.height; lienzo.width = W * dpr; lienzo.height = H * dpr; c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(46, Math.max(14, W * H / 26000)));
      nodos = Array.from({ length: n }, () => ({ x: Math.random() * W, y: Math.random() * H, vx: (Math.random() - .5) * .22, vy: (Math.random() - .5) * .22 }));
      const L = Math.min(H * .9, W * .62) / 4, base = { x: W > 760 ? W * .78 : W * .5, y: H + 6 };
      brazo = { base, L, p: Array.from({ length: 5 }, (_, i) => ({ x: base.x, y: base.y - i * L })) };
      objetivo = { x: base.x - L, y: H * .4 };
    }
    function fabrik(obj) {
      const { p, L, base } = brazo, n = p.length - 1, alcance = L * n;
      let dx = obj.x - base.x, dy = obj.y - base.y, d = Math.hypot(dx, dy);
      if (d > alcance * .995) { obj = { x: base.x + dx / d * alcance * .995, y: base.y + dy / d * alcance * .995 }; }
      for (let it = 0; it < 6; it++) {
        p[n].x = obj.x; p[n].y = obj.y;
        for (let i = n - 1; i >= 0; i--) { const a = Math.atan2(p[i].y - p[i + 1].y, p[i].x - p[i + 1].x); p[i].x = p[i + 1].x + Math.cos(a) * L; p[i].y = p[i + 1].y + Math.sin(a) * L; }
        p[0].x = base.x; p[0].y = base.y;
        for (let i = 1; i <= n; i++) { const a = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x); p[i].x = p[i - 1].x + Math.cos(a) * L; p[i].y = p[i - 1].y + Math.sin(a) * L; }
      }
    }
    function cuadro(t) {
      const s = (t - t0) / 1000, ac = color('--ac'), tx = color('--tx2');
      c.clearRect(0, 0, W, H);
      // red mesh
      for (const n of nodos) { n.x += n.vx; n.y += n.vy; if (n.x < 0 || n.x > W) n.vx *= -1; if (n.y < 0 || n.y > H) n.vy *= -1; }
      const R = 150; c.lineWidth = 1;
      for (let i = 0; i < nodos.length; i++) for (let j = i + 1; j < nodos.length; j++) {
        const a = nodos[i], b = nodos[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < R) { c.globalAlpha = (1 - d / R) * .32; c.strokeStyle = tx; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
          if (!quieto && Math.random() < .0009) pulsos.push({ a, b, k: 0 }); }
      }
      c.globalAlpha = .7; c.fillStyle = tx; for (const n of nodos) { c.beginPath(); c.arc(n.x, n.y, 1.8, 0, 7); c.fill(); }
      pulsos = pulsos.filter(q => (q.k += .02) < 1);
      c.fillStyle = ac; for (const q of pulsos) { c.globalAlpha = 1 - Math.abs(q.k - .5); c.beginPath(); c.arc(q.a.x + (q.b.x - q.a.x) * q.k, q.a.y + (q.b.y - q.a.y) * q.k, 2.6, 0, 7); c.fill(); }
      // objetivo: el puntero o, si no hay, una curva de Lissajous
      const { base, L, p } = brazo;
      const meta = puntero || { x: base.x - L * 1.1 + Math.sin(s * .7) * L * 1.5, y: H * .42 + Math.sin(s * 1.1 + 1) * H * .2 };
      objetivo.x += (meta.x - objetivo.x) * .09; objetivo.y += (meta.y - objetivo.y) * .09;
      fabrik({ ...objetivo });
      const fin = p[p.length - 1]; rastro.push({ x: fin.x, y: fin.y }); if (rastro.length > 46) rastro.shift();
      c.strokeStyle = ac; c.lineWidth = 1.5; rastro.forEach((q, i) => { if (!i) return; c.globalAlpha = i / rastro.length * .5; c.beginPath(); c.moveTo(rastro[i - 1].x, rastro[i - 1].y); c.lineTo(q.x, q.y); c.stroke(); });
      c.globalAlpha = .9; c.lineCap = 'round';
      for (let i = 1; i < p.length; i++) { c.lineWidth = 9 - i * 1.5; c.strokeStyle = tx; c.beginPath(); c.moveTo(p[i - 1].x, p[i - 1].y); c.lineTo(p[i].x, p[i].y); c.stroke(); }
      for (let i = 0; i < p.length; i++) { c.fillStyle = color('--bg'); c.strokeStyle = ac; c.lineWidth = 2; c.beginPath(); c.arc(p[i].x, p[i].y, i === p.length - 1 ? 4 : 6, 0, 7); c.fill(); c.stroke(); }
      c.globalAlpha = .9; c.strokeStyle = ac; c.lineWidth = 1; c.beginPath(); c.arc(objetivo.x, objetivo.y, 9 + Math.sin(s * 4) * 2, 0, 7); c.stroke();
      c.globalAlpha = 1;
      if (!quieto) requestAnimationFrame(cuadro);
    }
    const heroe = lienzo.parentElement;
    heroe.addEventListener('pointermove', e => { const r = lienzo.getBoundingClientRect(); puntero = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    heroe.addEventListener('pointerleave', () => { puntero = null; });
    addEventListener('resize', medir); medir(); requestAnimationFrame(cuadro);
  }

  /* ---------- Filtros de proyectos ---------- */
  const fichas = $$('#proyectos .card');
  $$('#filtros button').forEach(b => b.addEventListener('click', () => {
    $$('#filtros button').forEach(x => x.setAttribute('aria-pressed', x === b));
    const f = b.dataset.f;
    fichas.forEach(a => { a.hidden = f !== '*' && !a.dataset.cat.split(' ').includes(f); });
  }));

  /* ---------- Entrada al hacer scroll ---------- */
  if (!quieto && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visto'); io.unobserve(e.target); } }), { threshold: .08 });
    $$('.rev').forEach(e => io.observe(e));
  } else $$('.rev').forEach(e => e.classList.add('visto'));

  /* ---------- Terminal ---------- */
  const sal = $('#term-sal'), ent = $('#term-ent');
  if (sal && ent) {
    const T = D.t, esc = s => String(s).replace(/[&<>]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[m]));
    const linea = (h, cls = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = h; sal.appendChild(d); sal.scrollTop = sal.scrollHeight; };
    const C = {
      help: () => T.ayuda,
      whoami: () => `${esc(D.nombre)} — ${esc(D.titular)}`,
      about: () => esc(D.resumen),
      projects: () => D.proyectos.map((p, i) => `${String(i + 1).padStart(2, '0')}  <b>${esc(p[0])}</b>  <i>${esc(p[1])}</i>`).join('\n'),
      skills: () => D.habilidades.map(h => `<b>${esc(h[0])}</b>: ${esc(h[1])}`).join('\n'),
      papers: () => D.papers.map(p => `[${p[0]}] ${esc(p[1])}${p[2] ? ` — <a href="https://doi.org/${p[2]}">doi</a>` : ''}`).join('\n'),
      awards: () => D.premios.map(p => `[${esc(p[0])}] ${esc(p[1])}`).join('\n'),
      cv: () => { location.href = D.cv; return T.abriendo; },
      contact: () => `<a href="mailto:${D.correo}">${D.correo}</a> · <a href="${D.linkedin}">LinkedIn</a> · <a href="${D.github}">GitHub</a> · <a href="${D.orcid}">ORCID</a>`,
      theme: () => `${T.tema}: ${cambiarTema()}`,
      lang: () => { elegir(); location.href = D.otra; return '…'; },
      sudo: () => T.sudo,
      clear: () => { sal.innerHTML = ''; return ''; },
    };
    const alias = { ayuda: 'help', proyectos: 'projects', habilidades: 'skills', publicaciones: 'papers', premios: 'awards', contacto: 'contact', tema: 'theme', idioma: 'lang', limpiar: 'clear', quiensoy: 'whoami', sobre: 'about', ls: 'projects', '?': 'help' };
    const correr = txt => {
      const k = txt.trim().toLowerCase().split(/\s+/)[0]; if (!k) return;
      linea(`<span class="p">visitante@vcornejo:~$</span> ${esc(txt)}`);
      const f = C[alias[k] || k]; const r = f ? f() : `${T.nohay}: ${esc(k)}. ${T.prueba}`;
      if (r) linea(r, 'r');
    };
    linea(T.bienvenida, 'r');
    ent.addEventListener('keydown', e => { if (e.key === 'Enter') { correr(ent.value); ent.value = ''; } });
    $$('#term-atajos button').forEach(b => b.addEventListener('click', () => correr(b.textContent)));
    $('#terminal').addEventListener('click', e => { if (!e.target.closest('a,button')) ent.focus({ preventScroll: true }); });
  }
})();
