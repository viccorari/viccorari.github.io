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

  /* ---------- 3. Brazo robótico: cinemática inversa FABRIK ---------- */
  escena('#brazo', E => {
    let p, L, base, obj, rastro;
    const iniciar = () => { L = Math.min(E.H * .92, E.W * .8) / 4; base = { x: E.W * .5, y: E.H + 4 }; p = Array.from({ length: 5 }, (_, i) => ({ x: base.x, y: base.y - i * L })); obj = { x: base.x, y: E.H * .3 }; rastro = []; };
    const cuadro = () => {
      const c = E.c, t = E.t, n = 4, ac = css('--ac'), tx2 = css('--tx2'), bg = css('--sup');
      const m = E.p || { x: base.x + Math.sin(t * .8) * L * 1.7, y: E.H * .42 + Math.sin(t * 1.3 + 1) * E.H * .22 };
      obj.x += (m.x - obj.x) * .1; obj.y += (m.y - obj.y) * .1;
      let o = { ...obj }; const dx = o.x - base.x, dy = o.y - base.y, d = Math.hypot(dx, dy), al = L * n * .995; if (d > al) o = { x: base.x + dx / d * al, y: base.y + dy / d * al };
      for (let it = 0; it < 6; it++) {
        p[n].x = o.x; p[n].y = o.y;
        for (let i = n - 1; i >= 0; i--) { const a = Math.atan2(p[i].y - p[i + 1].y, p[i].x - p[i + 1].x); p[i].x = p[i + 1].x + Math.cos(a) * L; p[i].y = p[i + 1].y + Math.sin(a) * L; }
        p[0].x = base.x; p[0].y = base.y;
        for (let i = 1; i <= n; i++) { const a = Math.atan2(p[i].y - p[i - 1].y, p[i].x - p[i - 1].x); p[i].x = p[i - 1].x + Math.cos(a) * L; p[i].y = p[i - 1].y + Math.sin(a) * L; }
      }
      c.clearRect(0, 0, E.W, E.H); rastro.push({ x: p[n].x, y: p[n].y }); if (rastro.length > 60) rastro.shift();
      c.strokeStyle = ac; c.lineWidth = 1.5; rastro.forEach((q, i) => { if (!i) return; c.globalAlpha = i / rastro.length * .6; c.beginPath(); c.moveTo(rastro[i - 1].x, rastro[i - 1].y); c.lineTo(q.x, q.y); c.stroke(); });
      c.globalAlpha = 1; c.lineCap = 'round';
      for (let i = 1; i <= n; i++) { c.lineWidth = 11 - i * 2; c.strokeStyle = tx2; c.beginPath(); c.moveTo(p[i - 1].x, p[i - 1].y); c.lineTo(p[i].x, p[i].y); c.stroke(); }
      for (let i = 0; i <= n; i++) { c.fillStyle = bg; c.strokeStyle = ac; c.lineWidth = 2; c.beginPath(); c.arc(p[i].x, p[i].y, i === n ? 4 : 6.5, 0, 7); c.fill(); c.stroke(); }
      c.strokeStyle = ac; c.lineWidth = 1; c.beginPath(); c.arc(obj.x, obj.y, 10 + Math.sin(t * 4) * 2, 0, 7); c.stroke();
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
