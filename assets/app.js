/* Web personal de Víctor Cornejo — sin dependencias.
   Escenas en <canvas>: escorpión robótico con cinemática inversa en cada pata, malla de aprendizaje federado
   en el mar y brazo robótico FABRIK. Además: terminal, filtros, contadores, tema e idioma. */
(() => {
  const D = JSON.parse(document.getElementById('datos').textContent);
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const quieto = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const raiz = document.documentElement;
  const css = n => getComputedStyle(raiz).getPropertyValue(n).trim();
  const dir = (a, r = 1) => ({ x: Math.cos(a) * r, y: Math.sin(a) * r });
  const lim = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- Tema e idioma ---------- */
  const guardado = (() => { try { return localStorage.getItem('tema'); } catch { return null; } })();
  if (guardado) raiz.dataset.tema = guardado;
  const temaActual = () => raiz.dataset.tema || (matchMedia('(prefers-color-scheme: light)').matches ? 'claro' : 'oscuro');
  const cambiarTema = () => { const t = temaActual() === 'oscuro' ? 'claro' : 'oscuro'; raiz.dataset.tema = t; try { localStorage.setItem('tema', t); } catch {} return t; };
  $('#tema')?.addEventListener('click', cambiarTema);
  const elegir = () => { try { localStorage.setItem('idioma', $('#idi').dataset.idioma); } catch {} };
  $('#idi')?.addEventListener('click', elegir);

  /* ---------- Menú en celular (panel a pantalla completa) y sección activa ---------- */
  const ham = $('#ham'), panel = $('#panel');
  if (ham && panel) {
    const abrir = si => { panel.hidden = !si; ham.setAttribute('aria-expanded', si); document.body.classList.toggle('sin-scroll', si); };
    ham.addEventListener('click', () => abrir(panel.hidden));
    panel.addEventListener('click', e => { if (e.target.closest('a')) abrir(false); });
    addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) abrir(false); });
    addEventListener('resize', () => { if (innerWidth > 1020 && !panel.hidden) abrir(false); });
  }
  if ('IntersectionObserver' in window) {
    const enl = $$('nav .enl a, #panel .pc > a');
    const espia = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) enl.forEach(a => a.classList.toggle('act', a.getAttribute('href') === '#' + e.target.id)); }), { rootMargin: '-45% 0px -50% 0px' });
    $$('main section[id]').forEach(s => espia.observe(s));
  }

  /* ---------- Barra de progreso de lectura ---------- */
  const barra = $('#progreso');
  if (barra) addEventListener('scroll', () => { barra.style.transform = `scaleX(${scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)})`; }, { passive: true });

  /* ---------- Motor de escenas: canvas con DPR, puntero y pausa fuera de pantalla ---------- */
  function escena(sel, crear) {
    const cv = $(sel); if (!cv) return;
    const E = { c: cv.getContext('2d'), W: 0, H: 0, p: null, t: 0 };
    let visible = false, corriendo = false, api;
    const medir = () => { const r = cv.getBoundingClientRect(), d = Math.min(devicePixelRatio || 1, 2); E.W = r.width; E.H = r.height; cv.width = r.width * d; cv.height = r.height * d; E.c.setTransform(d, 0, 0, d, 0, 0); api.iniciar(); };
    const bucle = () => { if (!visible) { corriendo = false; return; } E.t += 1 / 60; api.cuadro(); if (quieto) { corriendo = false; return; } requestAnimationFrame(bucle); };
    api = crear(E, cv);
    const zona = cv.dataset.zona ? cv.closest(cv.dataset.zona) : cv;
    zona.addEventListener('pointermove', e => { const r = cv.getBoundingClientRect(); E.p = { x: e.clientX - r.left, y: e.clientY - r.top }; });
    zona.addEventListener('pointerleave', () => { E.p = null; });
    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible && !corriendo) { corriendo = true; requestAnimationFrame(bucle); } }).observe(cv);
    let tm; addEventListener('resize', () => { clearTimeout(tm); tm = setTimeout(medir, 120); });
    medir();
    return api;
  }

  /* ---------- 1. Hexápodo (gemelo de mi robot impreso en 3D): 6 patas con IK, brazo con pinza, LiDAR y caja ---------- */
  escena('#escorpion', E => {
    let s, cab, col, patas, lectura = $('#lectura');
    const iniciar = () => {
      s = lim(E.W / 820, .8, 1.9);
      cab = { x: E.W * (E.W > 760 ? .74 : .55), y: E.H * (E.W > 760 ? .52 : .88), a: Math.PI };
      col = Array.from({ length: 6 }, (_, i) => ({ x: cab.x + i * 12 * s, y: cab.y }));
      patas = []; for (let i = 0; i < 3; i++) for (const l of [-1, 1]) patas.push({ i, l, g: (i + (l > 0 ? 1 : 0)) % 2, x: 0, y: 0, ax: 0, ay: 0, bx: 0, by: 0, k: 1, listo: false });
    };
    const cuadro = () => {
      const c = E.c, t = E.t, Ds = 12 * s, L = 20 * s, tx = css('--tx'), tx2 = css('--tx2'), ac = css('--ac'), ac3 = css('--ac3'), bg = css('--bg');
      const m = E.p || { x: E.W * (E.W > 760 ? .7 + .2 * Math.sin(t * .31) : .5 + .3 * Math.sin(t * .31)), y: E.H * (E.W > 760 ? .5 + .3 * Math.sin(t * .47 + 1) : .88 + .06 * Math.sin(t * .47)) };
      const dx = m.x - cab.x, dy = m.y - cab.y, d = Math.hypot(dx, dy);
      let da = Math.atan2(dy, dx) - cab.a; da = Math.atan2(Math.sin(da), Math.cos(da));
      const v = d > 75 * s ? Math.min(2.5 * s, (d - 75 * s) * .04) : 0;
      if (d > 30 * s) cab.a += lim(da, -.05, .05);
      cab.x += Math.cos(cab.a) * v; cab.y += Math.sin(cab.a) * v;
      col[0].x = cab.x; col[0].y = cab.y;
      for (let i = 1; i < col.length; i++) {
        const a = Math.atan2(col[i].y - col[i - 1].y, col[i].x - col[i - 1].x);
        col[i].x = col[i - 1].x + Math.cos(a) * Ds; col[i].y = col[i - 1].y + Math.sin(a) * Ds;
      }
      c.clearRect(0, 0, E.W, E.H); c.lineCap = 'round'; c.lineJoin = 'round';
      // retícula del objetivo
      c.strokeStyle = ac; c.globalAlpha = .7; c.lineWidth = 1; c.beginPath(); c.arc(m.x, m.y, 10 + Math.sin(t * 4) * 2, 0, 7); c.moveTo(m.x - 16, m.y); c.lineTo(m.x + 16, m.y); c.moveTo(m.x, m.y - 16); c.lineTo(m.x, m.y + 16); c.stroke();
      // patas
      const moviendo = g => patas.some(q => q.g === g && q.k < 1);
      for (const q of patas) {
        const hi = 1 + q.i * 1.5 | 0, aB = Math.atan2(col[hi - 1].y - col[hi].y, col[hi - 1].x - col[hi].x);
        const hip = { x: col[hi].x + Math.cos(aB + q.l * 1.57) * 13 * s, y: col[hi].y + Math.sin(aB + q.l * 1.57) * 13 * s };
        const r = dir(aB + q.l * (.8 + q.i * .62), L * 1.5), rest = { x: hip.x + r.x, y: hip.y + r.y };
        if (!q.listo) { q.x = rest.x; q.y = rest.y; q.listo = true; }
        if (q.k >= 1 && Math.hypot(q.x - rest.x, q.y - rest.y) > 15 * s && !moviendo(1 - q.g)) { q.ax = q.x; q.ay = q.y; q.bx = rest.x + Math.cos(aB) * 11 * s * (v > 0 ? 1 : 0); q.by = rest.y + Math.sin(aB) * 11 * s * (v > 0 ? 1 : 0); q.k = 0; }
        if (q.k < 1) { q.k = Math.min(1, q.k + .15); const e = q.k * q.k * (3 - 2 * q.k); q.x = q.ax + (q.bx - q.ax) * e; q.y = q.ay + (q.by - q.ay) * e; }
        const hx = q.x - hip.x, hy = q.y - hip.y, dd = Math.min(Math.hypot(hx, hy), 2 * L * .999), A = Math.acos(dd / (2 * L)), b = Math.atan2(hy, hx);
        const rod = { x: hip.x + Math.cos(b - q.l * A) * L, y: hip.y + Math.sin(b - q.l * A) * L };
        c.globalAlpha = .95; c.strokeStyle = tx2; c.lineWidth = 2.6 * s; c.beginPath(); c.moveTo(hip.x, hip.y); c.lineTo(rod.x, rod.y); c.stroke();
        c.lineWidth = 1.8 * s; c.beginPath(); c.moveTo(rod.x, rod.y); c.lineTo(q.x, q.y); c.stroke();
        c.fillStyle = bg; c.strokeStyle = ac; c.lineWidth = 1.3; c.beginPath(); c.arc(rod.x, rod.y, 2.4 * s, 0, 7); c.fill(); c.stroke();
        c.fillStyle = q.k < 1 ? ac3 : ac; c.beginPath(); c.arc(q.x, q.y, (q.k < 1 ? 2.8 : 1.8) * s, 0, 7); c.fill();
      }
      // brazo con pinza (hombro, codo y garra), bajo la cara
      { const o = { x: cab.x + Math.cos(cab.a) * 12 * s, y: cab.y + Math.sin(cab.a) * 12 * s }, am = cab.a + lim(da, -.7, .7) * .6, e1 = dir(cab.a + lim(da, -.5, .5) * .3, 19 * s), cd = { x: o.x + e1.x, y: o.y + e1.y }, e2 = dir(am, 16 * s), mn = { x: cd.x + e2.x, y: cd.y + e2.y }, ab = d < 100 * s ? .1 + .32 * Math.abs(Math.sin(t * 8)) : .32 + .12 * Math.sin(t * 2.4);
        c.strokeStyle = ac3; c.lineWidth = 4.4 * s; c.beginPath(); c.moveTo(o.x, o.y); c.lineTo(cd.x, cd.y); c.lineTo(mn.x, mn.y); c.stroke();
        c.lineWidth = 2.6 * s; for (const k of [-1, 1]) { const f = dir(am + k * ab, 11 * s); c.beginPath(); c.moveTo(mn.x, mn.y); c.lineTo(mn.x + f.x, mn.y + f.y); c.stroke(); }
        c.fillStyle = bg; c.strokeStyle = tx; c.lineWidth = 1.4; for (const jn of [cd, mn]) { c.beginPath(); c.arc(jn.x, jn.y, 3 * s, 0, 7); c.fill(); c.stroke(); } }
      // caja de carga trasera
      { const u = col[col.length - 1], pu = col[col.length - 2], au = Math.atan2(u.y - pu.y, u.x - pu.x); c.save(); c.translate(u.x, u.y); c.rotate(au); c.fillStyle = bg; c.strokeStyle = tx2; c.lineWidth = 1.6; c.beginPath(); c.rect(-2 * s, -9 * s, 16 * s, 18 * s); c.fill(); c.stroke(); c.restore(); }
      // cuerpo: placas y carcasa naranja
      const an = [15, 19, 21, 21, 19, 15];
      c.strokeStyle = tx2; c.lineWidth = 2; c.fillStyle = bg; for (let i = an.length - 1; i >= 0; i--) { c.beginPath(); c.arc(col[i].x, col[i].y, an[i] * s, 0, 7); c.fill(); }
      c.beginPath(); for (let i = 0; i < an.length; i++) { c.moveTo(col[i].x + an[i] * s, col[i].y); c.arc(col[i].x, col[i].y, an[i] * s, 0, 7); } c.stroke();
      c.fillStyle = bg; for (let i = 0; i < an.length; i++) { c.beginPath(); c.arc(col[i].x, col[i].y, an[i] * s - 1.5, 0, 7); c.fill(); }
      const cx = (col[1].x + col[3].x) / 2, cy = (col[1].y + col[3].y) / 2;
      c.fillStyle = ac3; c.globalAlpha = .92; c.beginPath(); c.ellipse(cx, cy, 26 * s, 16 * s, Math.atan2(col[0].y - col[3].y, col[0].x - col[3].x), 0, 7); c.fill(); c.globalAlpha = 1;
      // visor con ojos y LiDAR giratorio
      c.fillStyle = bg; for (const l of [-1, 1]) { const o = dir(cab.a + l * .32, 17 * s); c.beginPath(); c.arc(cab.x - Math.cos(cab.a) * 4 * s + o.x * .55, cab.y - Math.sin(cab.a) * 4 * s + o.y * .55, 2.4 * s, 0, 7); c.fill(); }
      c.fillStyle = bg; c.strokeStyle = tx; c.lineWidth = 1.5; c.beginPath(); c.arc(cx, cy, 6.5 * s, 0, 7); c.fill(); c.stroke();
      const lz = dir(t * 3.2, 150 * s), gr = c.createLinearGradient(cx, cy, cx + lz.x, cy + lz.y); gr.addColorStop(0, ac3); gr.addColorStop(1, 'transparent');
      c.strokeStyle = gr; c.globalAlpha = .55; c.lineWidth = 1.5; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + lz.x, cy + lz.y); c.stroke();
      c.globalAlpha = 1;
      if (lectura && (E.t * 60 | 0) % 6 === 0) lectura.textContent = `θ ${(((cab.a * 180 / Math.PI) % 360 + 360) % 360).toFixed(0).padStart(3, '0')}°  v ${v.toFixed(1)}  ik 6×3`;
    };
    return { iniciar, cuadro };
  });

  /* ---------- 2. Malla federada en el mar (simulación ilustrativa de la tesis) ---------- */
  const malla = escena('#malla', E => {
    let botes, pulsos, hist, n;
    const AIS = .68, IDEAL = .865;
    const iniciar = () => {
      n = E.W > 640 ? 11 : 7; pulsos = []; hist = [];
      botes = Array.from({ length: n }, () => ({ x: 30 + Math.random() * (E.W - 60), y: 50 + Math.random() * (E.H - 130), a: Math.random() * 7, v: .18 + Math.random() * .2, e: .42 + Math.random() * .08, esp: 0 }));
    };
    const cuadro = () => {
      const c = E.c, t = E.t, tx2 = css('--tx2'), ac = css('--ac'), ac3 = css('--ac3'), bd = css('--bd'), tx = css('--tx');
      const perdida = (+($('#perdida')?.value ?? 20)) / 100, R = Math.min(170, E.W * .3), Hm = E.H - 70;
      c.clearRect(0, 0, E.W, E.H);
      // olas
      c.strokeStyle = bd; c.lineWidth = 1; for (let k = 0; k < 6; k++) { c.globalAlpha = .55; c.beginPath(); for (let x = 0; x <= E.W; x += 14) { const y = 30 + k * (Hm / 6) + Math.sin(x * .014 + t * .8 + k) * 6; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); }
      for (const b of botes) {
        b.a += (Math.random() - .5) * .04; b.x += Math.cos(b.a) * b.v; b.y += Math.sin(b.a) * b.v * .6;
        if (b.x < 20 || b.x > E.W - 20) b.a = Math.PI - b.a; if (b.y < 30 || b.y > Hm) b.a = -b.a;
        b.x = lim(b.x, 20, E.W - 20); b.y = lim(b.y, 30, Hm);
        b.e += (AIS - b.e) * .0012 * (b.e < AIS ? 1 : 0); b.esp = Math.max(0, b.esp - 1);
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const a = botes[i], b = botes[j], d = Math.hypot(a.x - b.x, a.y - b.y); if (d > R) continue;
        if (d < 52 && d > 0) { const f = (52 - d) / d * .04; a.x += (a.x - b.x) * f; a.y += (a.y - b.y) * f; b.x -= (a.x - b.x) * f; b.y -= (a.y - b.y) * f; }
        c.globalAlpha = (1 - d / R) * .5; c.strokeStyle = tx2; c.setLineDash([3, 5]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]);
        if (!a.esp && !b.esp && Math.random() < .03) {
          a.esp = b.esp = 70; const ok = Math.random() > perdida; pulsos.push({ a, b, k: 0, ok });
          if (ok) { const m = (a.e + b.e) / 2, g = m + (IDEAL - .027 - m) * .12; a.e = b.e = g; }
        }
      }
      pulsos = pulsos.filter(q => (q.k += .03) < 1);
      for (const q of pulsos) { const lim2 = q.ok ? 1 : .5; if (q.k > lim2) { if (!q.ok) { c.globalAlpha = 1 - q.k; c.strokeStyle = ac3; c.lineWidth = 2; const x = q.a.x + (q.b.x - q.a.x) * .5, y = q.a.y + (q.b.y - q.a.y) * .5; c.beginPath(); c.moveTo(x - 5, y - 5); c.lineTo(x + 5, y + 5); c.moveTo(x + 5, y - 5); c.lineTo(x - 5, y + 5); c.stroke(); } continue; }
        c.globalAlpha = 1; c.fillStyle = q.ok ? ac : ac3; for (const [o, d] of [[q.a, q.b], [q.b, q.a]]) { c.beginPath(); c.arc(o.x + (d.x - o.x) * q.k, o.y + (d.y - o.y) * q.k, 3, 0, 7); c.fill(); } }
      c.font = '600 11px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center';
      for (const b of botes) {
        const f = lim((b.e - .4) / (IDEAL - .4), 0, 1);
        c.globalAlpha = 1; c.strokeStyle = bd; c.lineWidth = 4; c.beginPath(); c.arc(b.x, b.y, 15, 0, 7); c.stroke();
        c.strokeStyle = f > .75 ? ac : ac3; c.beginPath(); c.arc(b.x, b.y, 15, -1.57, -1.57 + 6.283 * f); c.stroke();
        c.fillStyle = tx; c.save(); c.translate(b.x, b.y + Math.sin(t * 2 + b.x) * 1.5); c.rotate(Math.cos(b.a) < 0 ? Math.PI : 0); c.beginPath(); c.moveTo(-8, -3); c.lineTo(6, -3); c.lineTo(10, 0); c.lineTo(6, 3); c.lineTo(-8, 3); c.closePath(); c.fill(); c.restore();
        c.fillStyle = tx2; c.fillText((b.e * 100).toFixed(0) + '%', b.x, b.y + 31);
      }
      // gráfico de exactitud media
      const med = botes.reduce((s2, b) => s2 + b.e, 0) / n; if ((t * 60 | 0) % 6 === 0) { hist.push(med); if (hist.length > 220) hist.shift(); }
      const gx = 14, gw = E.W - 28, gy = E.H - 12, gh = 44, Y = v => gy - (v - .4) / (.9 - .4) * gh;
      c.textAlign = 'left'; c.font = '10px ui-monospace, Menlo, Consolas, monospace'; c.lineWidth = 1;
      for (const [v, col2, et] of [[AIS, ac3, D.t.aislado], [IDEAL, ac, D.t.ideal]]) { c.globalAlpha = .7; c.strokeStyle = col2; c.setLineDash([4, 4]); c.beginPath(); c.moveTo(gx, Y(v)); c.lineTo(gx + gw, Y(v)); c.stroke(); c.setLineDash([]); c.fillStyle = col2; c.fillText(et, gx + 2, Y(v) - 3); }
      c.globalAlpha = 1; c.strokeStyle = tx; c.lineWidth = 2; c.beginPath(); hist.forEach((v, i) => { const x = gx + i / 219 * gw; i ? c.lineTo(x, Y(v)) : c.moveTo(x, Y(v)); }); c.stroke();
      const sal = $('#malla-med'); if (sal && (t * 60 | 0) % 12 === 0) sal.textContent = (med * 100).toFixed(1) + ' %';
    };
    return { iniciar, cuadro };
  });
  $('#malla-reiniciar')?.addEventListener('click', () => malla?.iniciar());
  $('#perdida')?.addEventListener('input', e => { $('#perdida-v').textContent = e.target.value + ' %'; });

  /* ---------- 3. ¿Dónde va el codo? (LARS 2024): anillo de codos posibles, propuesta frente a IK clásica ---------- */
  const codo = escena('#codo', E => {
    const yaw = -.6, pit = .2, cy_ = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp = Math.sin(pit);
    const cam = v => { const x = v.x * cy_ + v.z * sy, z = -v.x * sy + v.z * cy_; return { x, y: v.y * cp - z * sp, z: v.y * sp + z * cp }; };
    const mun = c => { const Y = c.y * cp + c.z * sp, Z = -c.y * sp + c.z * cp; return { x: c.x * cy_ - Z * sy, y: Y, z: c.x * sy + Z * cy_ }; };
    const mas = (a, b, k = 1) => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k }), pto = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z, lar = a => Math.hypot(a.x, a.y, a.z), uni = a => { const l = lar(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
    let Ec = null, W = { x: .9, y: -.3, z: .6 };
    const iniciar = () => { Ec = null; };
    const cuadro = () => {
      const c = E.c, t = E.t, sc = Math.min(E.W, E.H) * .3, ox = E.W * .52, oy = E.H * .36, T = D.lab;
      const P = v => { const k = cam(v); return { x: ox + k.x * sc, y: oy - k.y * sc }; };
      const zc = (+($('#codo-z')?.value ?? 55)) / 100;
      const m = E.p ? { x: (E.p.x - ox) / sc, y: -(E.p.y - oy) / sc } : { x: .55 + .75 * Math.sin(t * .6), y: -.25 + .8 * Math.sin(t * .83 + 1) };
      let w = mun({ x: m.x, y: m.y, z: zc }); const dw = lar(w), dl = lim(dw, .45, 1.9); w = mas({ x: 0, y: 0, z: 0 }, w, dl / (dw || 1));
      W = mas(W, mas(w, W, -1), .25);
      const d = lar(W), n = uni(W), a = d / 2, r = Math.sqrt(Math.max(0, 1 - a * a)), C = mas({ x: 0, y: 0, z: 0 }, n, a);
      let ab = mas({ x: 0, y: -1, z: 0 }, n, n.y); if (lar(ab) < 1e-3) ab = mas({ x: 0, y: 0, z: 1 }, n, -n.z); ab = uni(ab);
      const Eh = mas(C, ab, r);                                    // propuesta: el codo más bajo del anillo (pivote mínimo en Y)
      if (!Ec) Ec = { ...Eh };
      let v = mas(Ec, C, -1); v = mas(v, n, -pto(v, n)); v = lar(v) < 1e-4 ? ab : uni(v); Ec = mas(C, v, r);   // clásica: lo más cerca de la pose anterior
      const u1 = uni(mas(Ec, C, -1)), u2 = uni(mas(Eh, C, -1)), ang = Math.acos(lim(pto(u1, u2), -1, 1)) * 180 / Math.PI, alt = (Ec.y - Eh.y) * 30;
      const tx = css('--tx'), tx2 = css('--tx2'), ac = css('--ac'), ac3 = css('--ac3'), bd = css('--bd'), bg = css('--sup');
      c.clearRect(0, 0, E.W, E.H); c.lineCap = 'round'; c.lineJoin = 'round';
      // torso de referencia (el hombro derecho está en el origen)
      c.strokeStyle = bd; c.lineWidth = 5; const tor = [[0, 0, 0], [-.8, 0, 0], [-.75, -1.5, 0], [-.05, -1.5, 0], [0, 0, 0]].map(q => P({ x: q[0], y: q[1], z: q[2] })); c.beginPath(); tor.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke();
      const cab = P({ x: -.4, y: .42, z: 0 }); c.beginPath(); c.arc(cab.x, cab.y, sc * .2, 0, 7); c.stroke();
      // anillo de codos posibles
      const u = uni(mas(ab, n, 0)), w2 = { x: n.y * u.z - n.z * u.y, y: n.z * u.x - n.x * u.z, z: n.x * u.y - n.y * u.x };
      c.strokeStyle = tx2; c.lineWidth = 1.3; c.setLineDash([4, 5]); c.globalAlpha = .8; c.beginPath(); for (let i = 0; i <= 48; i++) { const f = i / 48 * 6.283, q = P(mas(mas(C, u, r * Math.cos(f)), w2, r * Math.sin(f))); i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); } c.stroke(); c.setLineDash([]); c.globalAlpha = 1;
      const S0 = P({ x: 0, y: 0, z: 0 }), Wp = P(W);
      const brazo = (e, col, gr) => { const q = P(e); c.strokeStyle = col; c.lineWidth = gr; c.beginPath(); c.moveTo(S0.x, S0.y); c.lineTo(q.x, q.y); c.lineTo(Wp.x, Wp.y); c.stroke(); c.fillStyle = bg; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, gr * .75, 0, 7); c.fill(); c.stroke(); };
      c.globalAlpha = .75; brazo(Ec, ac2c(), 7); c.globalAlpha = 1; brazo(Eh, ac3, 9);
      for (const q of [S0, Wp]) { c.fillStyle = bg; c.strokeStyle = tx; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, 7, 0, 7); c.fill(); c.stroke(); }
      c.strokeStyle = ac; c.lineWidth = 1; c.beginPath(); c.arc(Wp.x, Wp.y, 13 + Math.sin(t * 4) * 2, 0, 7); c.stroke();
      // leyenda y lecturas
      c.font = '11.5px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'left';
      [[ac3, T.codo_l1], [ac2c(), T.codo_l2], [tx2, T.codo_l3]].forEach(([col, et], i) => { c.fillStyle = col; c.fillRect(14, E.H - 62 + i * 17, 14, 3); c.fillStyle = tx2; c.fillText(et, 34, E.H - 57 + i * 17); });
      c.textAlign = 'right'; c.fillStyle = tx2; c.fillText(T.codo_dif, E.W - 14, 22); c.fillStyle = ang > 25 ? ac3 : tx; c.font = '700 26px Inter, system-ui, sans-serif'; c.fillText(ang.toFixed(0) + '°', E.W - 14, 50);
      c.font = '11.5px ui-monospace, Menlo, Consolas, monospace'; c.fillStyle = tx2; c.fillText(T.codo_alt, E.W - 14, 72); c.fillStyle = tx; c.font = '700 18px Inter, system-ui, sans-serif'; c.fillText((alt > 0 ? '+' : '') + alt.toFixed(0) + ' cm', E.W - 14, 94);
    };
    const ac2c = () => css('--ac2');
    return { iniciar, cuadro };
  });
  $('#codo-r')?.addEventListener('click', () => codo?.iniciar());

  /* ---------- 4. El robot te imita (LARS/SBR 2018): pose → ángulos → robot con límites articulares ---------- */
  escena('#imita', E => {
    let manos = null;
    const LIM = { h: [-25, 150], c: [0, 125] };
    const iniciar = () => { manos = null; };
    const ang = (ax, ay, bx, by) => Math.atan2(ax * by - ay * bx, ax * bx + ay * by);   // ángulo con signo entre dos vectores
    const cuadro = () => {
      const c = E.c, t = E.t, T = D.lab, s = Math.min(E.W / 2, E.H) * .2, L = s * 1.05, hy = E.H * .36, hx = E.W * .25, rx = E.W * .75, sw = s * .62;
      const tx = css('--tx'), tx2 = css('--tx2'), ac = css('--ac'), ac3 = css('--ac3'), bd = css('--bd'), bg = css('--sup'), rojo = '#ff5a4d';
      if (!manos) manos = [{ x: hx - sw - L * 1.2, y: hy + L * .6 }, { x: hx + sw + L * 1.2, y: hy + L * .6 }];
      const libre = !E.p || E.p.x > E.W * .56;
      if (libre) { manos[0] = { x: hx - sw - L * (1.05 + .5 * Math.sin(t * 1.7)), y: hy + L * (.1 + .9 * Math.sin(t * 1.1)) }; manos[1] = { x: hx + sw + L * (1.05 + .5 * Math.sin(t * 1.7 + 2)), y: hy + L * (.1 + .9 * Math.sin(t * 1.1 + 1.6)) }; }
      else { const k = Math.hypot(E.p.x - manos[0].x, E.p.y - manos[0].y) < Math.hypot(E.p.x - manos[1].x, E.p.y - manos[1].y) ? 0 : 1; manos[k].x += (E.p.x - manos[k].x) * .35; manos[k].y += (E.p.y - manos[k].y) * .35; }
      c.clearRect(0, 0, E.W, E.H); c.lineCap = 'round'; c.lineJoin = 'round';
      c.strokeStyle = bd; c.lineWidth = 1; c.setLineDash([4, 6]); c.beginPath(); c.moveTo(E.W / 2, 16); c.lineTo(E.W / 2, E.H - 70); c.stroke(); c.setLineDash([]);
      const gr = [];
      for (const lado of [0, 1]) {
        const sg = lado ? 1 : -1, H = { x: hx + sg * sw, y: hy }, m = manos[lado];
        let dx = m.x - H.x, dy = m.y - H.y, d = Math.hypot(dx, dy); const dm = lim(d, L * .25, 2 * L * .999); dx *= dm / d; dy *= dm / d; d = dm;
        const b = Math.atan2(dy, dx), A = Math.acos(d / (2 * L)), cd = { x: H.x + Math.cos(b + sg * A) * L, y: H.y + Math.sin(b + sg * A) * L }, mn = { x: H.x + dx, y: H.y + dy };
        // mapeo: hombro = ángulo entre el brazo y la vertical; codo = ángulo entre brazo y antebrazo (ecs. 1–3)
        const sE = ang(cd.x - H.x, cd.y - H.y, mn.x - cd.x, mn.y - cd.y), hom = -sg * ang(0, 1, cd.x - H.x, cd.y - H.y) * 180 / Math.PI, cod = Math.abs(sE) * 180 / Math.PI;
        const homR = lim(hom, ...LIM.h), codR = lim(cod, ...LIM.c); gr.push([hom, homR, LIM.h], [cod, codR, LIM.c]);
        // persona
        c.strokeStyle = ac; c.lineWidth = 5; c.beginPath(); c.moveTo(H.x, H.y); c.lineTo(cd.x, cd.y); c.lineTo(mn.x, mn.y); c.stroke();
        for (const [q, rr] of [[cd, 5], [mn, 8]]) { c.fillStyle = q === mn ? ac : bg; c.strokeStyle = ac; c.lineWidth = 2; c.beginPath(); c.arc(q.x, q.y, rr, 0, 7); c.fill(); c.stroke(); }
        // robot: se reconstruye solo con los ángulos (ya limitados), girando desde la vertical
        const R = { x: rx + sg * sw, y: hy }, th = -sg * homR * Math.PI / 180, ux = -Math.sin(th), uy = Math.cos(th), rc = { x: R.x + ux * L, y: R.y + uy * L };
        const ph = Math.sign(sE || 1) * codR * Math.PI / 180, fx = ux * Math.cos(ph) - uy * Math.sin(ph), fy = ux * Math.sin(ph) + uy * Math.cos(ph), rm = { x: rc.x + fx * L, y: rc.y + fy * L };
        const fh = Math.abs(hom - homR) > .5, fc = Math.abs(cod - codR) > .5;
        c.strokeStyle = tx2; c.lineWidth = 12; c.beginPath(); c.moveTo(R.x, R.y); c.lineTo(rc.x, rc.y); c.stroke(); c.lineWidth = 9; c.beginPath(); c.moveTo(rc.x, rc.y); c.lineTo(rm.x, rm.y); c.stroke();
        for (const [q, f] of [[R, fh], [rc, fc]]) { c.fillStyle = f ? rojo : bg; c.strokeStyle = f ? rojo : ac3; c.lineWidth = 2.5; c.beginPath(); c.arc(q.x, q.y, 8, 0, 7); c.fill(); c.stroke(); }
        c.fillStyle = ac3; c.beginPath(); c.arc(rm.x, rm.y, 6, 0, 7); c.fill();
      }
      // cuerpos
      for (const [x, col, rob] of [[hx, ac, 0], [rx, tx2, 1]]) {
        c.strokeStyle = col; c.lineWidth = rob ? 12 : 5; c.beginPath(); c.moveTo(x - sw, hy); c.lineTo(x + sw, hy); c.moveTo(x, hy); c.lineTo(x, hy + s * 1.7); c.stroke();
        c.fillStyle = bg; c.lineWidth = rob ? 3 : 4; c.strokeStyle = col; c.beginPath(); if (rob) c.roundRect(x - s * .3, hy - s * .82, s * .6, s * .52, 8); else c.arc(x, hy - s * .55, s * .28, 0, 7); c.fill(); c.stroke();
        if (rob) { c.fillStyle = ac3; c.fillRect(x - s * .2, hy - s * .62, s * .4, s * .09); }
      }
      c.font = '11.5px ui-monospace, Menlo, Consolas, monospace'; c.textAlign = 'center'; c.fillStyle = tx2; c.fillText(T.imita_h, hx, 20); c.fillText(T.imita_r, rx, 20);
      // barras de ángulos
      const bw = (E.W - 28 - 3 * 10) / 4, by = E.H - 34;
      gr.forEach(([v, vr, [lo, hi]], i) => { const x = 14 + i * (bw + 10), f = Math.abs(v - vr) > .5; c.textAlign = 'left'; c.fillStyle = tx2; c.fillText(T.imita_j[i], x, by - 8); c.textAlign = 'right'; c.fillStyle = f ? rojo : tx; c.fillText(vr.toFixed(0) + '°' + (f ? ' ⚠' : ''), x + bw, by - 8);
        c.fillStyle = bd; c.fillRect(x, by, bw, 6); c.fillStyle = f ? rojo : ac3; c.fillRect(x, by, bw * lim((vr - lo) / (hi - lo), 0, 1), 6); });
      c.textAlign = 'left'; c.fillStyle = tx2; c.fillText('■', 14, E.H - 8); c.fillStyle = rojo; c.fillText('■', 14, E.H - 8); c.fillStyle = tx2; c.fillText(' ' + T.imita_lim, 22, E.H - 8);
    };
    return { iniciar, cuadro };
  });

  /* ---------- Contadores, filtros, foco en tarjetas, entrada al hacer scroll ---------- */
  const contar = el => { const m = el.textContent.match(/^(\D*)([\d  .,]+)(.*)$/); if (!m || quieto) return; const fin = parseFloat(m[2].replace(/[  .,]/g, '')); if (!isFinite(fin) || fin < 5 || fin > 9999 || /^(19|20)\d\d$/.test(m[2].trim())) return; const txt = el.textContent, t0 = performance.now(); const paso = t => { const k = Math.min(1, (t - t0) / 900); el.textContent = k < 1 ? m[1] + Math.round(fin * (1 - Math.pow(1 - k, 3))) + m[3] : txt; if (k < 1) requestAnimationFrame(paso); }; requestAnimationFrame(paso); };
  if (!quieto && 'IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('visto'); $$('[data-n]', e.target).forEach(contar); io.unobserve(e.target); } }), { threshold: .08 });
    $$('.rev').forEach(e => io.observe(e));
  } else $$('.rev').forEach(e => e.classList.add('visto'));
  /* Filtro de proyectos: una categoría y, además, varias tecnologías a la vez (basta con que el proyecto use una). */
  const fichas = $$('#proyectos .card'), F = { cat: '*', tec: new Set() };
  const aplicar = () => {
    let n = 0;
    fichas.forEach(a => { const ts = a.dataset.tec.split('|'); const ok = (F.cat === '*' || a.dataset.cat.split(' ').includes(F.cat)) && (!F.tec.size || ts.some(t => F.tec.has(t))); a.hidden = !ok; if (ok) n++; });
    $$('#filtros button').forEach(x => x.setAttribute('aria-pressed', x.dataset.f === F.cat));
    $$('#stack button').forEach(x => x.setAttribute('aria-pressed', F.tec.has(x.dataset.t)));
    $$('.chips .t').forEach(x => x.classList.toggle('on', F.tec.has(x.dataset.t)));
    const c = $('#cuenta-n'); if (c) c.textContent = n;
    const l = $('#limpiar'); if (l) l.hidden = F.cat === '*' && !F.tec.size;
    const d = $('#stack details'); if (d && [...F.tec].some(t => $(`#stack details button[data-t="${CSS.escape(t)}"]`))) d.open = true;
  };
  const alternar = t => { F.tec.has(t) ? F.tec.delete(t) : F.tec.add(t); aplicar(); };
  $$('#filtros button').forEach(b => b.addEventListener('click', () => { F.cat = b.dataset.f; aplicar(); }));
  $$('#stack button').forEach(b => b.addEventListener('click', () => alternar(b.dataset.t)));
  $$('.chips .t').forEach(s => { s.addEventListener('click', () => alternar(s.dataset.t)); s.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alternar(s.dataset.t); } }); });
  $('#limpiar')?.addEventListener('click', () => { F.cat = '*'; F.tec.clear(); aplicar(); });
  $$('.card, .bento > div').forEach(el => el.addEventListener('pointermove', e => { const r = el.getBoundingClientRect(); el.style.setProperty('--mx', (e.clientX - r.left) + 'px'); el.style.setProperty('--my', (e.clientY - r.top) + 'px'); }));

  /* ---------- Humanoide G1: el video se reproduce solo a la vista; el simulador se carga al pedirlo ---------- */
  const g1 = $('#g1-escena');
  if (g1) {
    const v = $('#g1-video'), ir = $('#g1-boton').parentElement, x = $('#g1-cerrar');
    if (!quieto && 'IntersectionObserver' in window) new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting && !v.hidden) v.play().catch(() => {}); else v.pause(); }), { threshold: .2 }).observe(g1);
    $('#g1-boton').addEventListener('click', () => {
      const f = document.createElement('iframe'); f.src = g1.dataset.src; f.title = 'Unitree G1'; f.allow = 'fullscreen; gamepad';
      v.pause(); v.hidden = ir.hidden = true; v.style.display = ir.style.display = 'none'; g1.classList.add('viva'); g1.appendChild(f); x.hidden = false;
      g1.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'center' }); f.addEventListener('load', () => f.contentWindow.focus());
    });
    x.addEventListener('click', () => { g1.querySelector('iframe')?.remove(); g1.classList.remove('viva'); v.hidden = ir.hidden = false; v.style.display = ir.style.display = ''; x.hidden = true; if (!quieto) v.play().catch(() => {}); });
  }

  /* ---------- Simuladores: se abren dentro de la página, en un visor (el iframe se carga solo al pedirlo) ---------- */
  const visor = $('#visor');
  if (visor) {
    const marco = $('#visor-f'), cerrar = () => { visor.hidden = true; marco.removeAttribute('src'); };
    $$('[data-sim]').forEach(el => el.addEventListener('click', e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;   // abrir en pestaña nueva sigue funcionando
      e.preventDefault(); marco.src = el.dataset.sim; $('#visor-n').textContent = el.dataset.nombre; $('#visor-a').href = el.dataset.sim;
      visor.hidden = false; visor.scrollIntoView({ behavior: quieto ? 'auto' : 'smooth', block: 'start' });
    }));
    $('#visor-x').addEventListener('click', cerrar);
    addEventListener('keydown', e => { if (e.key === 'Escape' && !visor.hidden) cerrar(); });
  }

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
      phd: () => `<b>${esc(D.tesis)}</b>\n` + D.avances.map(a => `  ${esc(a[0]).padEnd(9)} ${esc(a[1])}`).join('\n'),
      ai: () => esc(D.ia) + '\n' + D.pasos.map((p, i) => `  ${i + 1}. <b>${esc(p[0])}</b> — ${esc(p[1])}`).join('\n'),
      cv: () => { location.href = D.cv; return T.abriendo; },
      contact: () => `<a href="mailto:${D.correo}">${D.correo}</a> · <a href="${D.linkedin}">LinkedIn</a> · <a href="${D.github}">GitHub</a> · <a href="${D.orcid}">ORCID</a>`,
      theme: () => `${T.tema}: ${cambiarTema()}`,
      lang: () => { elegir(); location.href = D.otra; return '…'; },
      sudo: () => T.sudo,
      clear: () => { sal.innerHTML = ''; return ''; },
    };
    const alias = { ayuda: 'help', proyectos: 'projects', habilidades: 'skills', publicaciones: 'papers', premios: 'awards', contacto: 'contact', tema: 'theme', idioma: 'lang', limpiar: 'clear', quiensoy: 'whoami', sobre: 'about', ls: 'projects', '?': 'help', doctorado: 'phd', tesis: 'phd', ia: 'ai', sdd: 'ai' };
    const correr = txt => { const k = txt.trim().toLowerCase().split(/\s+/)[0]; if (!k) return; linea(`<span class="p">visitante@vcornejo:~$</span> ${esc(txt)}`); const f = C[alias[k] || k]; const r = f ? f() : `${T.nohay}: ${esc(k)}. ${T.prueba}`; if (r) linea(r, 'r'); };
    linea(T.bienvenida, 'r');
    ent.addEventListener('keydown', e => { if (e.key === 'Enter') { correr(ent.value); ent.value = ''; } });
    $$('#term-atajos button').forEach(b => b.addEventListener('click', () => correr(b.textContent)));
    $('#terminal').addEventListener('click', e => { if (!e.target.closest('a,button')) ent.focus({ preventScroll: true }); });
  }
})();
