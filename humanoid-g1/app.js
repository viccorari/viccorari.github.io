// Página del simulador (interfaz en inglés, pedido de Victor el 2026-12-21): todo corre aquí, en el navegador. No hay servidor de física: solo se descargan archivos estáticos.
import * as THREE from './lib/three.module.min.js';
import loadMujoco from './lib/mujoco.js';
import { G1Sim } from './g1sim.js';
import { T, bajar, etapa, listo, falla, alEmpezar } from './carga.js';

const $ = (id) => document.getElementById(id);
const aviso = (txt, error = false) => {
  const a = $('aviso');
  a.hidden = !txt;
  a.textContent = txt || '';
  a.classList.toggle('error', error);
};
const num = (x, d = 2) => x.toFixed(d);

async function main() {
  // ------------------------------------------------------------ carga
  const TAM = {"lib/mujoco.wasm": 6143410, "datos/datos.json": 185898, "datos/modelo.xml": 893139, "datos/politica.bin": 835700, "datos/mallas.bin": 758228, "datos/terreno.bin": 320000};
  const texto = (b) => new TextDecoder().decode(b);
  etapa('motor');
  const mj = await loadMujoco({ wasmBinary: await bajar('motor', ['lib/mujoco.wasm'], TAM).then((r) => r[0]) });
  etapa('robot');
  const [bDatos, bXml, mallas] = await bajar('robot', ['datos/datos.json', 'datos/modelo.xml', 'datos/mallas.bin'], TAM);
  const datos = JSON.parse(texto(bDatos)), xml = texto(bXml);
  etapa('red');
  const [pesos, binTerreno] = await bajar('red', ['datos/politica.bin', 'datos/terreno.bin'], TAM);
  etapa('escena');
  await new Promise((r) => setTimeout(r, 30));
  const sim = new G1Sim(mj, datos, xml, pesos, binTerreno);
  sim.reanclar = true;
  window.sim = sim;                                            // para depurar y para las pruebas automáticas

  // ------------------------------------------------------------ escena (ejes de MuJoCo: z hacia arriba)
  const lienzo = $('vista');
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const escena = new THREE.Scene();
  escena.background = new THREE.Color(0x1a2a40);
  escena.fog = new THREE.Fog(0x1a2a40, 14, 60);
  const camara = new THREE.PerspectiveCamera(42, 1, 0.05, 200);
  camara.up.set(0, 0, 1);
  escena.add(new THREE.HemisphereLight(0xdfe9ff, 0x26303c, 1.15));
  const sol = new THREE.DirectionalLight(0xffffff, 1.6);
  sol.position.set(3, -4, 8);
  escena.add(sol);

  // suelo cuadriculado que acompaña al robot (la textura se desplaza, así que no tiene fin)
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g2 = cv.getContext('2d');
  g2.fillStyle = '#22354e'; g2.fillRect(0, 0, 128, 128);
  g2.fillStyle = '#2c4363'; g2.fillRect(0, 0, 64, 64); g2.fillRect(64, 64, 64, 64);
  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const LADO = 160;
  tex.repeat.set(LADO / 2, LADO / 2);                          // cuadros de 1 m
  const suelo = new THREE.Mesh(new THREE.PlaneGeometry(LADO, LADO), new THREE.MeshLambertMaterial({ map: tex }));
  escena.add(suelo);
  // relieve: un cuadro de terreno (se repite cada `periodo` m) dibujado 4 veces alrededor del robot
  const relieve = new THREE.Group();
  relieve.visible = false;
  escena.add(relieve);
  let geoRelieve = null;
  if (datos.terreno) {
    const { n, celda, periodo } = datos.terreno, N = n + 1;
    const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), idx = new Uint32Array(n * n * 6);
    for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < N; j++, k++) {
      pos[3 * k] = j * celda; pos[3 * k + 1] = i * celda;
      uv[2 * k] = j * celda / 2; uv[2 * k + 1] = i * celda / 2;
    }
    for (let i = 0, k = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const a = i * N + j;
      idx[k++] = a; idx[k++] = a + 1; idx[k++] = a + N + 1; idx[k++] = a; idx[k++] = a + N + 1; idx[k++] = a + N;
    }
    geoRelieve = new THREE.BufferGeometry();
    geoRelieve.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geoRelieve.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geoRelieve.setIndex(new THREE.BufferAttribute(idx, 1));
    const tex2 = tex.clone();
    tex2.repeat.set(1, 1);
    tex2.needsUpdate = true;
    const mat = new THREE.MeshLambertMaterial({ map: tex2 });
    for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(geoRelieve, mat); c.frustumCulled = false; relieve.add(c); }
    relieve.userData.periodo = periodo;
  }
  function dibujarRelieve() {
    const hay = !!(sim.terr && sim.terr.nivel);
    relieve.visible = hay;
    suelo.visible = !hay;
    escena.fog.near = hay ? 5 : 14;
    escena.fog.far = hay ? 13 : 60;
    if (!hay) return;
    const { n } = datos.terreno, N = n + 1, a = geoRelieve.attributes.position, z = sim.terr.z;
    for (let i = 0, k = 0; i < N; i++) for (let j = 0; j < N; j++, k++) a.array[3 * k + 2] = z[(i % n) * n + (j % n)];
    a.needsUpdate = true;
    geoRelieve.computeVertexNormals();
  }
  const sombra = new THREE.Mesh(new THREE.CircleGeometry(0.34, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.32, depthWrite: false }));
  sombra.position.z = 0.004;
  escena.add(sombra);

  // robot: un grupo por cuerpo y sus mallas dentro
  const cuerpos = datos.cuerpos.map(() => { const o = new THREE.Group(); escena.add(o); return o; });
  for (const ml of datos.mallas) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(mallas, ml.v0, ml.nv * 3), 3));
    const Indices = ml.indices === 'u16' ? Uint16Array : Uint32Array;
    geo.setIndex(new THREE.BufferAttribute(new Indices(mallas, ml.f0, ml.nf * 3), 1));
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(ml.rgba[0], ml.rgba[1], ml.rgba[2]), roughness: 0.6, metalness: 0.2, flatShading: true });
    const malla = new THREE.Mesh(geo, mat);
    malla.position.fromArray(ml.pos);
    malla.quaternion.set(ml.quat[1], ml.quat[2], ml.quat[3], ml.quat[0]);
    cuerpos[ml.cuerpo].add(malla);
  }
  // flecha del rumbo ordenado y rastro de la pelvis
  const flecha = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.7, 0xffc46e, 0.22, 0.14);
  escena.add(flecha);
  const flechaEmp = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.6, 0xff6b5e, 0.2, 0.14);
  flechaEmp.visible = false;
  escena.add(flechaEmp);
  const NR = 600;
  const rastroPos = new Float32Array(NR * 3);
  const rastroGeo = new THREE.BufferGeometry();
  rastroGeo.setAttribute('position', new THREE.BufferAttribute(rastroPos, 3));
  const rastro = new THREE.Line(rastroGeo, new THREE.LineBasicMaterial({ color: 0x4c9dff }));
  rastro.frustumCulled = false;
  escena.add(rastro);
  let nRastro = 0;

  // ------------------------------------------------------------ cámara
  const cam = { az: -Math.PI / 2 + 0.5, el: 0.22, dist: 4.2, sigueRumbo: false, obj: new THREE.Vector3(0, 0, 0.75) };
  const punteros = new Map();
  let pellizco = 0;
  window.camG1 = cam;                                          // para las pruebas y la grabación
  lienzo.addEventListener('pointerdown', (e) => { lienzo.setPointerCapture(e.pointerId); punteros.set(e.pointerId, [e.clientX, e.clientY]); });
  lienzo.addEventListener('pointerup', (e) => { punteros.delete(e.pointerId); pellizco = 0; });
  lienzo.addEventListener('pointercancel', (e) => { punteros.delete(e.pointerId); pellizco = 0; });
  lienzo.addEventListener('pointermove', (e) => {
    if (!punteros.has(e.pointerId)) return;
    const [x0, y0] = punteros.get(e.pointerId);
    punteros.set(e.pointerId, [e.clientX, e.clientY]);
    if (punteros.size === 1) {
      cam.az -= (e.clientX - x0) * 0.008;
      cam.el = Math.min(1.35, Math.max(0.03, cam.el + (e.clientY - y0) * 0.006));
    } else if (punteros.size === 2) {
      const [a, b] = [...punteros.values()];
      const sep = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pellizco) cam.dist = Math.min(14, Math.max(1.6, cam.dist * pellizco / sep));
      pellizco = sep;
    }
  });
  lienzo.addEventListener('wheel', (e) => { e.preventDefault(); cam.dist = Math.min(14, Math.max(1.6, cam.dist * Math.exp(e.deltaY * 0.001))); }, { passive: false });

  function ajustarTamano() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camara.aspect = w / h;
    // el panel de mandos tapa la parte baja: se sube el centro de la vista la mitad de su alto
    camara.setViewOffset(w, h, 0, Math.round($('mandos').offsetHeight / 2), w, h);
    camara.updateProjectionMatrix();
  }
  window.addEventListener('resize', ajustarTamano);
  ajustarTamano();

  // ------------------------------------------------------------ mandos
  const V = sim.velocidades;
  const NOMBRE = (v) => (v === 0 ? T.pie : v < 1.3 ? T.camina : v < 1.9 ? T.trota : T.corre);
  const gVel = $('g-vel');
  const botonesVel = V.map((v, k) => {
    const b = document.createElement('button');
    b.innerHTML = (v === 0 ? T.alto : `${num(v)} m/s`) + `<small>${NOMBRE(v)}</small>`;
    b.addEventListener('click', () => ordenarVel(k));
    gVel.appendChild(b);
    return b;
  });
  function ordenarVel(k) {
    k = Math.min(V.length - 1, Math.max(0, k));
    if (k === sim.kCmd && botonesVel[k].classList.contains('activo')) return;
    sim.ordenar({ velocidad: k });
    botonesVel.forEach((b, i) => { b.classList.toggle('activo', i === k); b.setAttribute('aria-pressed', i === k); });
  }
  const GIRO = 0.6;
  const giro = { izq: false, der: false };
  const aplicarGiro = () => {
    sim.ordenar({ giro: (giro.izq ? GIRO : 0) - (giro.der ? GIRO : 0) });
    $('b-izq').classList.toggle('pulsado', giro.izq);
    $('b-der').classList.toggle('pulsado', giro.der);
  };
  for (const [id, lado] of [['b-izq', 'izq'], ['b-der', 'der']]) {
    const b = $(id);
    const pon = (v) => (e) => { e.preventDefault(); giro[lado] = v; aplicarGiro(); };
    b.addEventListener('pointerdown', pon(true));
    b.addEventListener('pointerup', pon(false));
    b.addEventListener('pointerleave', pon(false));
    b.addEventListener('pointercancel', pon(false));
  }
  const FUERZAS = [100, 200, 300, 400];
  let iF = 1, tEmp = 0, dirEmp = [1, 0];
  $('b-fuerza').addEventListener('click', () => { iF = (iF + 1) % FUERZAS.length; $('b-fuerza').textContent = `${FUERZAS[iF]} N`; });
  // dirección del empujón en el marco del robot (x adelante, y izquierda) → mundo
  const DIR = { atras: [1, 0], delante: [-1, 0], izq: [0, -1], der: [0, 1] };
  function empujar(cual) {
    const [fx, fy] = DIR[cual], y = sim.yaw(), F = FUERZAS[iF];
    const wx = (Math.cos(y) * fx - Math.sin(y) * fy) * F, wy = (Math.sin(y) * fx + Math.cos(y) * fy) * F;
    sim.empujar(wx, wy, 0.1);
    flechaEmp.setDirection(new THREE.Vector3(wx, wy, 0).normalize());
    dirEmp = [wx / F, wy / F];
    tEmp = 0.45;
  }
  document.querySelectorAll('#g-emp button[data-e]').forEach((b) => b.addEventListener('click', () => empujar(b.dataset.e)));
  // terreno: tipo y dificultad; al cambiarlo, el robot empieza de pie sobre el suelo nuevo
  const NIVELES = [[T.suave, 0.35], [T.medio, 0.7], [T.dificil, 1.0]];
  const TERRENOS = [[null, T.plano], ['rugoso', T.rugoso], ['ondulado', T.colinas], ['bloques', T.bloques], ['mixto', T.mixto]];
  let iTer = 0, iNiv = 0;
  if (sim.terr) {
    $('f-terreno').hidden = false;
    const botones = TERRENOS.map(([, nombre], i) => {
      const b = document.createElement('button');
      b.textContent = nombre;
      b.addEventListener('click', () => { iTer = i; ponerTerreno(); });
      $('g-ter').insertBefore(b, $('b-nivel'));
      return b;
    });
    const ponerTerreno = () => {
      sim.ponerTerreno(TERRENOS[iTer][0], NIVELES[iNiv][1]);
      dibujarRelieve();
      reiniciar();
      botones.forEach((b, i) => { b.classList.toggle('activo', i === iTer); b.setAttribute('aria-pressed', i === iTer); });
      $('b-nivel').textContent = `${T.dificultad}: ${NIVELES[iNiv][0]}`;
      $('b-nivel').disabled = iTer === 0;
    };
    $('b-nivel').addEventListener('click', () => { iNiv = (iNiv + 1) % NIVELES.length; ponerTerreno(); });
    window.ponerTerreno = (t, k) => { iTer = t; iNiv = k; ponerTerreno(); };      // para las pruebas automáticas
    setTimeout(ponerTerreno, 0);
  }
  let pausa = false, tCaido = 0;
  const reiniciar = () => { sim.reiniciar(0, 0); fueraPrevio = [0, 0]; ordenarVel(0); nRastro = 0; tCaido = 0; aviso(''); };
  $('b-pausa').addEventListener('click', () => { pausa = !pausa; $('b-pausa').textContent = pausa ? T.sigue : T.pausa; $('b-pausa').classList.toggle('pulsado', pausa); });
  $('b-reinicio').addEventListener('click', reiniciar);
  $('b-camara').addEventListener('click', () => { cam.sigueRumbo = !cam.sigueRumbo; $('b-camara').textContent = cam.sigueRumbo ? T.cam_atras : T.cam_libre; });
  window.addEventListener('keydown', (e) => {
    if (e.repeat && e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    mando.activo = false;
    if (e.key === 'ArrowUp') { ordenarVel(sim.kCmd + 1); e.preventDefault(); }
    else if (e.key === 'ArrowDown') { ordenarVel(sim.kCmd - 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { giro.izq = true; aplicarGiro(); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { giro.der = true; aplicarGiro(); e.preventDefault(); }
    else if (e.key === ' ') { empujar(['atras', 'delante', 'izq', 'der'][Math.floor(Math.random() * 4)]); e.preventDefault(); }
    else if (e.key === 'p' || e.key === 'P') $('b-pausa').click();
    else if (e.key === 'r' || e.key === 'R') reiniciar();
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft') { giro.izq = false; aplicarGiro(); }
    if (e.key === 'ArrowRight') { giro.der = false; aplicarGiro(); }
  });
  ordenarVel(0);

  // ------------------------------------------------------------ mando (Xbox u otro, por la Gamepad API del navegador)
  // palanca izquierda adelante = velocidad (0 … máxima) · palanca derecha (o izquierda) a los lados = giro ·
  // A = empujón al azar · B = reiniciar · X = cámara · Start = pausa. Al soltar las palancas, el robot se detiene.
  const mando = { activo: false, antes: [] };
  document.getElementById('mandos').addEventListener('pointerdown', () => { mando.activo = false; });
  function leerMando() {
    const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find((g) => g && g.connected);
    $('d-mando').textContent = gp ? (mando.activo ? T.m_activo : T.m_si) : T.m_no;
    if (!gp) { mando.activo = false; return; }
    const zona = (x) => (Math.abs(x) < 0.15 ? 0 : (x - Math.sign(x) * 0.15) / 0.85);
    const y = -zona(gp.axes[1] || 0);
    const xd = zona(gp.axes[2] || 0), x = xd !== 0 ? xd : zona(gp.axes[0] || 0);
    const b = gp.buttons.map((t) => t.pressed);
    const flanco = (i) => b[i] && !mando.antes[i];
    if (y !== 0 || x !== 0 || b.some(Boolean)) mando.activo = true;
    if (mando.activo) {
      ordenarVel(Math.round(Math.max(0, y) * (V.length - 1)));
      sim.ordenar({ giro: -x * datos.giro_max });
      if (flanco(0)) empujar(['atras', 'delante', 'izq', 'der'][Math.floor(Math.random() * 4)]);
      if (flanco(1)) reiniciar();
      if (flanco(2)) $('b-camara').click();
      if (flanco(9)) $('b-pausa').click();
    }
    mando.antes = b;
  }

  // ------------------------------------------------------------ bucle
  const destino = new THREE.Vector3(), normal = new THREE.Vector3(), EJE_Z = new THREE.Vector3(0, 0, 1);
  let fueraPrevio = [0, 0];
  let previo = performance.now(), acumulado = 0, tRastro = 0;
  function cuadro(ahora) {
    requestAnimationFrame(cuadro);
    const dtReal = Math.min(0.1, (ahora - previo) / 1000);
    previo = ahora;
    leerMando();
    if (!pausa && !document.hidden) {
      acumulado += dtReal;
      let n = 0;
      while (acumulado >= sim.dt && n < 4) {                    // física a tiempo real: 50 pasos de control por segundo
        acumulado -= sim.dt;
        n++;
        if (tCaido > 0) continue;
        if (sim.paso()) { tCaido = 1.6; aviso(T.cayo); }
      }
      if (acumulado > 0.2) acumulado = 0;
      if (tCaido > 0) { tCaido -= dtReal; if (tCaido <= 0) reiniciar(); }
      tEmp = Math.max(0, tEmp - dtReal);
    }
    // cuerpos
    const xpos = sim.d.xpos, xquat = sim.d.xquat;
    for (let i = 1; i < cuerpos.length; i++) {
      cuerpos[i].position.set(xpos[3 * i], xpos[3 * i + 1], xpos[3 * i + 2]);
      cuerpos[i].quaternion.set(xquat[4 * i + 1], xquat[4 * i + 2], xquat[4 * i + 3], xquat[4 * i]);
    }
    const p = datos.pelvis, px = xpos[3 * p], py = xpos[3 * p + 1], pz = xpos[3 * p + 2];
    // el terreno es periódico: cuando el robot vuelve un periodo atrás, el rastro y la cámara vuelven con él
    if (sim.fuera[0] !== fueraPrevio[0] || sim.fuera[1] !== fueraPrevio[1]) {
      const dx = sim.fuera[0] - fueraPrevio[0], dy = sim.fuera[1] - fueraPrevio[1];
      fueraPrevio = [...sim.fuera];
      if (nRastro) for (let i = 0; i < nRastro; i++) { rastroPos[3 * i] -= dx; rastroPos[3 * i + 1] -= dy; }
      rastroGeo.attributes.position.needsUpdate = true;
      cam.obj.x -= dx; cam.obj.y -= dy;
    }
    const h = sim.terr ? sim.terr.altura(px, py) : 0;
    if (relieve.visible) {
      const P = relieve.userData.periodo, x0 = Math.round(px / P) * P, y0 = Math.round(py / P) * P;
      relieve.children.forEach((c, k) => c.position.set(x0 - (k % 2) * P, y0 - (k >> 1) * P, 0));
    }
    suelo.position.set(px, py, 0);
    tex.offset.set(px / 2, py / 2);
    sombra.position.set(px, py, h + 0.004);
    if (relieve.visible) sombra.quaternion.setFromUnitVectors(EJE_Z, normal.set(-sim.terr.en(sim.terr.zs, px, py)[1], -sim.terr.en(sim.terr.zs, px, py)[2], 1).normalize());
    else sombra.quaternion.identity();
    flecha.position.set(px, py, h + (relieve.visible ? 0.12 : 0.02));
    flecha.setDirection(new THREE.Vector3(Math.cos(sim.psi), Math.sin(sim.psi), 0));
    flechaEmp.visible = tEmp > 0;
    if (tEmp > 0) {
      const [ux, uy] = dirEmp;
      flechaEmp.position.set(px - ux * 0.75, py - uy * 0.75, pz + 0.15);
    }
    tRastro += dtReal;
    if (tRastro > 0.1 && !pausa) {
      tRastro = 0;
      if (nRastro === NR) { rastroPos.copyWithin(0, 3); nRastro--; }
      rastroPos.set([px, py, h + 0.02], nRastro * 3);
      nRastro++;
      rastroGeo.setDrawRange(0, nRastro);
      rastroGeo.attributes.position.needsUpdate = true;
    }
    // cámara
    cam.obj.lerp(destino.set(px, py, 0.72 + sim.hRob), 1 - Math.exp(-dtReal * 9));
    const az = cam.sigueRumbo ? sim.yaw() + Math.PI + 0.35 : cam.az;
    camara.position.set(cam.obj.x + cam.dist * Math.cos(cam.el) * Math.cos(az), cam.obj.y + cam.dist * Math.cos(cam.el) * Math.sin(az),
      cam.obj.z + cam.dist * Math.sin(cam.el));
    camara.lookAt(cam.obj);
    sol.position.set(px + 3, py - 4, 8);
    sol.target.position.set(px, py, 0);
    sol.target.updateMatrixWorld();
    renderer.render(escena, camara);
    // datos
    const v = V[sim.kCmd];
    $('d-orden').textContent = (v === 0 ? T.pie : `${num(v)} m/s`) + (sim.giro ? (sim.giro > 0 ? ' ↺' : ' ↻') : '');
    $('d-vel').textContent = `${num(sim.velocidad())} m/s`;
    $('d-rumbo').textContent = `${Math.round(sim.yaw() * 180 / Math.PI)}°`;
    $('d-t').textContent = `${num(sim.t, 1)} s`;
  }
  aviso('');
  requestAnimationFrame(cuadro);
  listo();
  // arranca caminando, salvo que la persona ya haya dado una orden
  let tocado = false;
  for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, (e) => { if (e.target !== lienzo) tocado = true; }, { capture: true });
  const camina = V.findIndex((v) => v >= 1.0);
  if (!new URLSearchParams(location.search).has('quieto')) setTimeout(() => { if (!tocado && sim.kCmd === 0) ordenarVel(camina); }, 1200);
}

alEmpezar(() => main().catch((e) => { console.error(e); falla(e.message || String(e)); }));
