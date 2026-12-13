// Núcleo de la simulación: lo que hacía el servidor del simulador interactivo, pero en el navegador.
// Carga MuJoCo (WebAssembly), el modelo del Poppy y el control; corre en tiempo real y envía la pose de cada pieza.
// Corre en un Web Worker (sim.js) o, si el navegador no puede, en la propia página (plan B, con tajadas más cortas).
import load from './vendor/mujoco.js';
import {Corredor, Gobernador, cargarModelo, reiniciarEpisodio, modeloWeb} from './poppy.js';

export function crearSimulacion(postMessage, {tajada = 0.03} = {}) {

const TAM_WASM = 5915142;
const avisa = (etapa, frac = null, bytes = null) => postMessage({tipo: 'progreso', etapa, frac, bytes, total: etapa === 'motor' ? TAM_WASM : null});
let mj, m, g, gob, C, quat;
let orden = {v: 0, dir: 0, giro: 0}, pend = {reiniciar: false, empuje: null};
let caidas = 0, rastro = [], k = 0, t_real0 = 0, pausa = true, esperaHasta = 0, cargado = false;
let rtVentana = [];   // (pared, simulado) para el factor de tiempo real

async function bajar(ruta, total, etapa) {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(ruta + ': ' + r.status);
  if (!r.body) return new Uint8Array(await r.arrayBuffer());
  const lector = r.body.getReader(), trozos = []; let n = 0;
  for (;;) {
    const {done, value} = await lector.read(); if (done) break;
    trozos.push(value); n += value.length; avisa(etapa, Math.min(0.99, n / total), n);
  }
  const b = new Uint8Array(n); let o = 0; for (const t of trozos) { b.set(t, o); o += t.length; }
  return b;
}

async function iniciar() {
  try {
    avisa('motor', 0, 0);
    const wasm = await bajar('vendor/mujoco.wasm', TAM_WASM, 'motor');
    mj = await load({wasmBinary: wasm.buffer});
    avisa('datos', 0);
    C = await (await fetch('constantes.json')).json();
    let n = 0; const total = C.mallas.length + 1;
    m = await cargarModelo(mj, async ruta => { const b = new Uint8Array(await (await fetch(ruta)).arrayBuffer()); avisa('datos', ++n / total); return b; }, C);
    avisa('equilibrio', null);
    await new Promise(r => setTimeout(r, 30));
    g = new Corredor(mj, m, C); gob = new Gobernador(g, {...C.gob});
    quat = new mj.DoubleBuffer(4);
    reiniciarEpisodio(g, gob, C);
    postMessage({tipo: 'modelo', modelo: modeloWeb(m, g.pelvis)});
    enviarCuadro();
    cargado = true;
  } catch (e) {
    postMessage({tipo: 'error', mensaje: String(e && e.message || e)});
  }
}

function poses() {
  const d = g.d, xp = d.geom_xpos, xm = d.geom_xmat, out = new Float32Array(7 * m.ngeom);
  for (let i = 0; i < m.ngeom; i++) {
    mj.mju_mat2Quat(quat, Array.from(xm.subarray(9 * i, 9 * i + 9)));
    const q = quat.GetView();
    out.set([xp[3 * i], xp[3 * i + 1], xp[3 * i + 2], q[0], q[1], q[2], q[3]], 7 * i);
  }
  return out;
}

function estado() {
  const d = g.d, j = 3 * g.pelvis, dx = d.xpos[j] - g.x0[0], dy = d.xpos[j + 1] - g.x0[1];
  mj.mj_subtreeVel(m, d);
  const v = d.subtree_linvel;
  const rt = rtVentana.length > 1 ? (rtVentana.at(-1)[1] - rtVentana[0][1]) / Math.max(1e-6, rtVentana.at(-1)[0] - rtVentana[0][0]) : 1;
  return {t: g.t, x: -dy, y: dx, rumbo: g.yaw() * 180 / Math.PI, v: Math.hypot(v[3], v[4]), L: g.orden.L * 100, caidas,
          modo: g.modo, vuelo: Math.round(100 * g.fraccion_vuelo()), v_ref: gob.v_ref, v_real: gob.velocidad_real(),
          giro_ref: gob.giro_ref * 180 / Math.PI, margen: gob.m, llego: gob.llego(), orden: {...orden},
          rastro: rastro.filter((_, i) => i % 4 === 0), rt};
}

function enviarCuadro() {
  const p = poses();
  postMessage({tipo: 'cuadro', p, e: estado()}, [p.buffer]);
}

function reiniciar() {
  reiniciarEpisodio(g, gob, C); rastro = []; t_real0 = performance.now() / 1000 - g.t; rtVentana = [];
}

function bucle() {
  setTimeout(bucle, 4);
  if (!cargado || pausa) return;
  const ahora = performance.now() / 1000;
  if (ahora < esperaHasta) return;
  if (esperaHasta) { esperaHasta = 0; reiniciar(); return; }
  const tope = ahora + tajada;    // tajadas cortas de cálculo: se siguen atendiendo órdenes (y la página, en el plan B)
  let hubo = false;
  while (t_real0 + g.t < ahora && performance.now() / 1000 < tope) {
    if (pend.reiniciar) { pend.reiniciar = false; reiniciar(); }
    gob.objetivo({v: orden.v, direccion: orden.dir, giro: orden.giro});
    if (pend.empuje) {
      const a = pend.empuje.dir * Math.PI / 180, f = pend.empuje.f;
      g.empujar([f * Math.cos(a), f * Math.sin(a), 0.0], 0.1); pend.empuje = null;
    }
    const [caido] = gob.paso(); k++; hubo = true;
    if (k % 3 === 0) {
      const j = 3 * g.pelvis;
      rastro.push([-(g.d.xpos[j + 1] - g.x0[1]), g.d.xpos[j] - g.x0[0]]);
      if (rastro.length > 600) rastro = rastro.slice(-600);
    }
    if (caido) { caidas++; esperaHasta = performance.now() / 1000 + 1.0; break; }
  }
  const atraso = (t_real0 + g.t) - performance.now() / 1000;
  if (atraso < -0.5) t_real0 = performance.now() / 1000 - g.t;   // el equipo no alcanza el tiempo real: no se acumula atraso
  if (hubo) {
    rtVentana.push([performance.now() / 1000, g.t]);
    while (rtVentana.length > 2 && rtVentana.at(-1)[0] - rtVentana[0][0] > 3) rtVentana.shift();
    enviarCuadro();
  }
}

bucle();
return function recibir(d) {
  if (d.tipo === 'iniciar') iniciar();
  else if (d.tipo === 'orden') {
    for (const [c, lo, hi] of [['v', 0, 0.8], ['dir', -360, 360], ['giro', -360, 360]])
      if (c in d.orden) orden[c] = Math.min(hi, Math.max(lo, +d.orden[c]));
  } else if (d.tipo === 'reiniciar') { pend.reiniciar = true; orden = {v: 0, dir: 0, giro: 0}; }
  else if (d.tipo === 'empujar') pend.empuje = {dir: Number.isFinite(+d.dir) ? +d.dir : 90, f: Math.min(6, Math.max(0, Number.isFinite(+d.f) ? +d.f : 2))};
  else if (d.tipo === 'pausa') {
    pausa = !!d.valor;
    if (!pausa && g) { t_real0 = performance.now() / 1000 - g.t; rtVentana = []; }
  }
};
}
