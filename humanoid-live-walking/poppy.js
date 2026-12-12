// Marcha y carrera del Poppy para el navegador: traducción línea a línea del control original en Python
// (generador de marcha, corredor, gobernador de órdenes y el bucle del simulador interactivo).
// La física es MuJoCo 4.1.0 compilado a WebAssembly, la misma versión que usa la simulación original en Python:
// con el mismo guion, las dos versiones dan la misma trayectoria (diferencia < 1e-13 m en 40 s).
// Los datos fijos (referencia humana mapeada, perfiles, parámetros e índices del modelo) vienen de constantes.json,
// exportado desde Python con herramientas/simulador_poppy/exportar.py.

const G = 9.81, LADOS = ['l', 'r'], PI = Math.PI;
const RAD = PI / 180, DEG = 180 / PI;
const rad = x => x * RAD, deg = x => x * DEG;
const pymod = (a, b) => a - b * Math.floor(a / b);           // % de Python (signo del divisor)
const envolver = x => pymod(x + PI, 2 * PI) - PI;
const clip = (x, lo, hi) => Math.min(Math.max(x, lo), hi);
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add3 = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const fila3 = (v, i) => [v[3 * i], v[3 * i + 1], v[3 * i + 2]];
// R @ v con R = xmat[i] (3×3 por filas)
const matVec = (M, i, v) => { const o = 9 * i; return [M[o] * v[0] + M[o + 1] * v[1] + M[o + 2] * v[2],
  M[o + 3] * v[0] + M[o + 4] * v[1] + M[o + 5] * v[2], M[o + 6] * v[0] + M[o + 7] * v[1] + M[o + 8] * v[2]]; };
const lado = s => (s === 'l' ? 1 : -1);

function resolver(A, b) {   // A x = b, eliminación gaussiana con pivoteo parcial (como LAPACK gesv)
  const n = b.length, M = A.map((f, i) => [...f, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (p !== c) [M[p], M[c]] = [M[c], M[p]];
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n];
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k];
    x[r] = s / M[r][r];
  }
  return x;
}

// ---------------------------------------------------------------------------------------------- generador (marcha)
export class Corredor {
  constructor(mj, m, C) {
    this.mj = mj; this.m = m; this.C = C;
    this.par = {...C.par}; this.pc = {...C.pc};
    this.d = new mj.MjData(m); this.dk = new mj.MjData(m);
    Object.assign(this, {pelvis: C.pelvis, pecho: C.pecho, pie: C.pie, caja: C.caja, art: C.art, dof: C.dof, qad: C.qad,
      yaw_q: C.yaw_q, act: C.act, sub: C.sub, suela_local: C.suela_local, adel_local: C.adel_local, p_adel: C.p_adel,
      p_up: C.p_up, c_up: C.c_up, q19: C.q19, sup: C.sup, inf: C.inf, suelo: C.suelo, jq: C.jnt_qposadr});
    this.nv = m.nv;
    this.jacp = new mj.DoubleBuffer(3 * m.nv); this.jacr = new mj.DoubleBuffer(3 * m.nv);
    this.qpos0 = Float64Array.from(m.qpos0);
    const jr = m.jnt_range;
    this.lim = {}; for (const s of LADOS) this.lim[s] = this.art[s].map(j => [jr[2 * j], jr[2 * j + 1]]);
    this.q_ik = {l: [0, 0, 0, 0], r: [0, 0, 0, 0]};
    this._semilla_ik();
    this.empuje = [0, 0, 0]; this.empuje_hasta = -1.0;
    this.F_marcha = C.F_marcha; this.rango_marcha = C.rango_marcha;
    this.F_carrera = C.F_carrera; this.rango_carrera = C.rango_carrera;
    this.F = this.F_marcha; this.rango = this.rango_marcha;
    this.perfil = C.perfil; this.perfil_c = C.perfil_c; this.T_humano = C.T_humano;
    const media = F => F[0].map((_, j) => F.reduce((s, f) => s + f[j], 0) / F.length);
    this.media = new Map([[this.F_marcha, media(this.F_marcha)], [this.F_carrera, media(this.F_carrera)]]);
    this.v_med = undefined;
  }

  // ---- marcos
  a_mundo(v) { return [v[1], -v[0], v[2]]; }
  a_rumbo(v) { return [-v[1], v[0], v[2]]; }
  yaw() { const a = matVec(this.d.xmat, this.pelvis, this.p_adel); return Math.atan2(a[0], -a[1]); }
  _rot_yaw(v, signo = -1.0) {
    const y = signo * this.yaw(), c = Math.cos(y), s = Math.sin(y), w = this.a_rumbo(v);
    return [c * w[0] - s * w[1], s * w[0] + c * w[1], w[2]];
  }
  suela(s, d = this.d) {
    return add3(fila3(d.xpos, this.pie[s]), matVec(d.xmat, this.pie[s], this.suela_local[s]));
  }
  com() {
    this.mj.mj_subtreeVel(this.m, this.d);
    return [fila3(this.d.subtree_com, 1), fila3(this.d.subtree_linvel, 1)];
  }
  inclinacion_pelvis() {
    const d = this.d, up = matVec(d.xmat, this.pelvis, this.p_up), adel = matVec(d.xmat, this.pelvis, this.p_adel);
    adel[2] = 0; const n = Math.hypot(adel[0], adel[1], adel[2]) + 1e-12; adel[0] /= n; adel[1] /= n; adel[2] /= n;
    const izq = [-adel[1], adel[0], 0];
    const cv = d.cvel, o = 6 * this.pelvis, w = [cv[o], cv[o + 1], cv[o + 2]];
    return [Math.atan2(dot3(up, adel), up[2]), Math.atan2(dot3(up, izq), up[2]), dot3(w, izq), -dot3(w, adel)];
  }

  // ---- cinemática inversa
  _semilla_ik() {
    for (const s of LADOS) {
      const sg = lado(s);
      this.q_ik[s] = this._ik(s, [0.0, sg * this.par.W / 2, -this.par.h_pelvis], {q0: [0.0, 0.3 * sg, -0.6, 0.3 * sg], it: 200});
    }
  }
  _ik(s, objetivo, {q0 = null, yaw = 0.0, it = 12, roll = 0.0, hx = null} = {}) {
    const mj = this.mj, m = this.m, dk = this.dk, nv = this.nv;
    const q = [...(q0 === null ? this.q_ik[s] : q0)];
    const qp = dk.qpos; qp.set(this.qpos0);
    qp[3] = Math.cos(roll / 2); qp[4] = 0.0; qp[5] = Math.sin(roll / 2); qp[6] = 0.0;
    qp[this.yaw_q[s]] = yaw;
    const lim = this.lim[s], qad = this.qad[s], dof = this.dof[s];
    const fil = hx === null ? [0, 1, 2, 3] : [1, 2, 3], col = fil;
    if (hx !== null) q[0] = hx;
    for (let n = 0; n < it; n++) {
      const qq = dk.qpos; for (let k = 0; k < 4; k++) qq[qad[k]] = q[k];
      mj.mj_kinematics(m, dk); mj.mj_comPos(m, dk);
      const p = this.suela(s, dk);
      const a = matVec(dk.xmat, this.pie[s], this.adel_local[s]);
      const om = this.a_mundo(objetivo), pv = fila3(dk.xpos, this.pelvis);
      const eF = [om[0] + pv[0] - p[0], om[1] + pv[1] - p[1], om[2] + pv[2] - p[2], -a[2]];
      const e = fil.map(i => eF[i]);
      if (Math.max(...e.map(Math.abs)) < 1e-5) break;
      mj.mj_jac(m, dk, this.jacp, this.jacr, p, this.pie[s]);
      const Jp = this.jacp.GetView(), Jr = this.jacr.GetView();
      const JF = [0, 1, 2].map(r => dof.map(c => Jp[r * nv + c]));
      JF.push(dof.map(c => Jr[c] * a[1] - Jr[nv + c] * a[0]));          // (jr × a)_z
      const J = fil.map(r => col.map(c => JF[r][c]));
      const nc = col.length, A = [], b = [];
      for (let i = 0; i < nc; i++) {
        A.push([]); let sb = 0;
        for (let k = 0; k < fil.length; k++) sb += J[k][i] * e[k];
        b.push(sb);
        for (let j = 0; j < nc; j++) {
          let sa = 0; for (let k = 0; k < fil.length; k++) sa += J[k][i] * J[k][j];
          A[i].push(sa + (i === j ? 1e-6 : 0));
        }
      }
      const dq = resolver(A, b);
      col.forEach((c, i) => { q[c] = clip(q[c] + clip(dq[i], -0.3, 0.3), lim[c][0], lim[c][1]); });
    }
    return q;
  }

  // ---- episodio
  reiniciar() {
    // Corredor.reiniciar
    this.modo = 'marcha'; this.pedir_carrera = false; this.pedir_marcha = false;
    this.corr_vc = 0.0; this.v_ef = this.pc.v_des; this._pc_paso = null;
    this.F = this.F_marcha; this.rango = this.rango_marcha;
    this.vuelo_ticks = 0; this.carrera_ticks = 0;
    // Generador.reiniciar
    const mj = this.mj, m = this.m, d = this.d, par = this.par;
    mj.mj_resetData(m, d);
    this._semilla_ik();
    for (const s of LADOS) this.qad[s].forEach((a, k) => { d.qpos[a] = this.q_ik[s][k]; });
    this._brazos(0.0);
    for (const [n, v] of Object.entries(this._cuerpo)) d.qpos[this.jq[n]] = v;
    mj.mj_forward(m, d);
    d.qpos[2] -= Math.min(...LADOS.map(s => this.suela(s)[2])) - 0.001;
    mj.mj_forward(m, d);
    this._consignas({l: this.q_ik.l, r: this.q_ik.r}, {l: 0.0, r: 0.0});
    for (let i = 0; i < Math.trunc(0.5 / m.opt.timestep); i++) mj.mj_step(m, d);
    const lat = par.traslado, n = Math.trunc(par.t_traslado / par.dt);
    for (let i = 0; i < n + Math.trunc(par.t_quieto / par.dt); i++) {
      let a = Math.min(1.0, (i + 1) / n); a = a * a * (3 - 2 * a);
      const pel = [par.adelanto, a * lat, par.h_pelvis];
      const q = {};
      for (const s of LADOS) q[s] = this._ik(s, sub3([0.0, lado(s) * par.W / 2, 0.0], pel));
      for (const s of LADOS) this.q_ik[s] = q[s];
      this._consignas(q, {l: 0.0, r: 0.0});
      for (let k = 0; k < this.sub; k++) mj.mj_step(m, d);
    }
    this.t = 0.0;
    this.empuje_hasta = -1.0;
    d.xfrc_applied.fill(0.0);
    this.x0 = fila3(d.xpos, this.pelvis);
    this.apoyo = 'l'; this.n_pasos = 0;
    this.orden = {L: par.L, W: par.W, inclinacion: par.inclinacion, Ly: 0.0};
    this.cmd = null; this.rumbo = 0.0; this.rumbo_obj = 0.0;
    this.corr_v = 0.0; this._p_paso = null; this._t_paso = 0.0;
    this.T_paso = par.T;
    this._nuevo_paso();
    return this;
  }

  ref(fase) {
    const F = this.F, n = F.length, x = pymod(fase, 1.0) * n, i = Math.trunc(x) % n, f = x - Math.trunc(x);
    return F[i].map((v, j) => (1 - f) * v + f * F[(i + 1) % n][j]);
  }
  fase() {
    if (this.modo !== 'carrera')
      return (this.apoyo === 'l' ? 0.0 : 0.5) + 0.5 * Math.min(1.0, this.t_paso / this.T_paso);
    const ciclo = this.pc.Ts + this.pc.Tf;
    const t = this.fase_c === 'apoyo' ? this.t_c : this.pc.Ts + this.t_c;
    return (this.apoyo === 'l' ? 0.0 : 0.5) + 0.5 * Math.min(1.0, t / ciclo);
  }
  _brazos(fase) {
    const f = this.ref(fase), media = this.media.get(this.F);
    this._cuerpo = {abs_y: 0.0, abs_x: 0.0, bust_y: 0.0, bust_x: 0.0, head_z: 0.0, head_y: 0.0};
    for (const [i, n] of this.sup) this._cuerpo[n] = media[i] + this.par.brazos * (f[i] - media[i]);
  }
  _consignas(q, yaw) {
    const c = this.d.ctrl, act = this.act;
    for (const s of LADOS) {
      ['hip_x', 'hip_y', 'knee_y', 'ankle_y'].forEach((n, k) => { c[act[`${s}_${n}`]] = q[s][k]; });
      c[act[`${s}_hip_z`]] = yaw[s];
    }
    for (const [n, v] of Object.entries(this._cuerpo)) if (n in act) c[act[n]] = v;
  }
  _estado_apoyo() {
    const [c, v] = this.com();
    return [this._rot_yaw(sub3(c, this.suela(this.apoyo))), this._rot_yaw(v)];
  }
  _nuevo_paso() {
    const par = this.par, d = this.d;
    this.t_paso = 0.0;
    this.vuelo = this.apoyo === 'l' ? 'r' : 'l';
    [this.r0, this.v0] = this._estado_apoyo();
    this.h_com = Math.max(0.2, this.r0[2]);
    this.w = Math.sqrt(G / this.h_com);
    this.s0 = this._rot_yaw(sub3(this.suela(this.vuelo), this.suela(this.apoyo)));
    this.s0[2] = 0.0;
    this.destino = [...this.s0];
    this.off = this._rot_yaw(sub3(fila3(d.subtree_com, 1), fila3(d.xpos, this.pelvis)));
    this.hx_apoyo = this.q_ik[this.apoyo][0];
    this.T_paso = par.T;
    const p_ahora = fila3(d.xpos, this.pelvis);
    if (this.cmd !== null && this._p_paso !== null && this.t > this._t_paso) {
      const u = this.a_mundo([Math.cos(this.cmd.dir), Math.sin(this.cmd.dir), 0.0]);
      const v_med = dot3(sub3(p_ahora, this._p_paso), u) / (this.t - this._t_paso);
      this.v_med = 0.5 * (this.v_med === undefined ? v_med : this.v_med) + 0.5 * v_med;
      const falta = Math.abs(envolver(this.rumbo_obj - this.yaw()));
      if (this.cmd.v > 0.02 && falta > rad(12)) this.corr_v *= 0.9;
      else if (this.cmd.v > 0.02) this.corr_v = clip(this.corr_v + par.ki_v * (this.cmd.v - this.v_med), -0.05, 0.2);
      else this.corr_v = 0.0;
    }
    this._p_paso = p_ahora; this._t_paso = this.t;
    if (this.cmd !== null && this.cmd.seguir !== false) {
      const [Lo, Ly] = this.orden_de_comando();
      this.orden.L += clip(Lo - this.orden.L, -par.acel_L, par.acel_L);
      this.orden.Ly = Ly;
    }
  }

  // ---- órdenes de marcha
  comando({velocidad = null, direccion = null, giro = null, seguir = true} = {}) {
    const c = this.cmd || {v: 0.0, dir: 0.0, seguir};
    if (velocidad !== null) c.v = velocidad;
    if (direccion !== null) c.dir = rad(direccion);
    if (giro !== null) this.rumbo_obj = rad(giro);
    c.seguir = seguir;
    this.cmd = c;
  }
  orden_de_comando() {
    if (this.cmd === null) return [this.orden.L, 0.0];
    const par = this.par, a = this.cmd.dir - this.yaw();
    let v = this.cmd.v + (this.cmd.v > 0.02 ? this.corr_v : 0.0);
    const falta = Math.abs(envolver(this.rumbo_obj - this.yaw()));
    v *= par.giro_lento > 0 ? clip(1.0 - falta / rad(par.giro_lento), par.v_giro, 1.0) : 1.0;
    const vf = v * Math.cos(a), vl = this.cmd.v * Math.sin(a);
    return [clip(vf * par.T, -0.04, par.lim_adelante), clip(vl * par.T, -par.lim_lateral, par.lim_lateral)];
  }
  ordenar({L = null, W = null, inclinacion = null, Ly = null} = {}) {
    if (Ly !== null) this.orden.Ly = Ly;
    if (L !== null) this.orden.L = L;
    if (W !== null) this.orden.W = W;
    if (inclinacion !== null) this.orden.inclinacion = inclinacion;
  }
  _pendulo(t) {
    const w = this.w, ch = Math.cosh(w * t), sh = Math.sinh(w * t);
    return [this.r0[0] * ch + this.v0[0] / w * sh, this.r0[1] * ch + this.v0[1] / w * sh];
  }
  _perfilDe(tabla, nombre, u) {
    const v = tabla[nombre], x = clip(u, 0.0, 1.0) * (v.length - 1), i = Math.min(Math.trunc(x), v.length - 2);
    return v[i] + (x - i) * (v[i + 1] - v[i]);
  }
  _destino() {
    const par = this.par, w = this.w, [r, v] = this._estado_apoyo();
    const resto = Math.max(0.0, this.T_paso - this.t_paso);
    const la = this.vuelo === 'l' ? 1.0 : -1.0;
    const ancho = clip(this.orden.W - la * (this.orden.Ly || 0.0), par.lim_ancho[0], par.lim_ancho[1]);
    const piv = [par.talon, la * par.borde];
    const xi = [r[0] + par.kv_f * v[0] / w, r[1] + par.kv_l * v[1] / w];
    const ex = Math.exp(w * resto);
    const xi_T = [piv[0] + (xi[0] - piv[0]) * ex, piv[1] + (xi[1] - piv[1]) * ex];
    const e = Math.exp(w * par.T);
    const b = [this.orden.L / (e - 1.0), -la * (ancho - 2 * par.borde) / (e + 1.0)];
    const p = [xi_T[0] - b[0] + -par.talon, xi_T[1] - b[1] + la * par.borde];
    p[0] += this.orden.df || 0.0; p[1] += la * (this.orden.dl || 0.0);
    p[0] = clip(p[0], -par.lim_adelante, par.lim_adelante);
    p[1] = la * clip(la * p[1], par.lim_ancho[0], par.lim_ancho[1]);
    return p;
  }
  _pasos_fisica() {
    const d = this.d, f = d.xfrc_applied, o = 6 * this.pecho, on = this.t < this.empuje_hasta;
    for (let k = 0; k < 3; k++) f[o + k] = on ? this.empuje[k] : 0.0;
    for (let k = 0; k < this.sub; k++) this.mj.mj_step(this.m, d);
  }
  _caido() {
    const up = matVec(this.d.xmat, this.pecho, this.c_up);
    return deg(Math.acos(clip(up[2], -1, 1))) > this.par.umbral || this.d.xpos[3 * this.pelvis + 2] < 0.2;
  }

  paso() {
    if (this.modo === 'marcha') {
      const [caido, cambio] = this._paso_marcha();
      if (cambio && this.pedir_carrera && !caido) {
        this.modo = 'carrera';
        this.F = this.F_carrera; this.rango = this.rango_carrera;
        this._empieza_apoyo();
      }
      return [caido, cambio];
    }
    return this._paso_carrera();
  }

  _paso_marcha() {
    const par = this.par, d = this.d;
    if (par.adapta_T > 0 && this.t_paso > 0.3 * par.T && this.T_paso > this.t_paso + 2 * par.dt) {
      const [r_, v_] = this._estado_apoyo();
      const la = this.apoyo === 'l' ? 1.0 : -1.0;
      const xi_l = r_[1] + par.kv_l * v_[1] / this.w;
      const piv = -la * par.borde, resto = this.T_paso - this.t_paso;
      let nuevo = null;
      if (la * xi_l > par.umbral_T) nuevo = this.t_paso + 2 * par.dt;
      else if (Math.abs(xi_l - piv) * Math.exp(this.w * resto) > par.lim_ancho[1] && Math.abs(xi_l - piv) > 1e-4)
        nuevo = this.t_paso + Math.max(2 * par.dt, Math.log(Math.max(par.lim_ancho[1] / Math.abs(xi_l - piv), 1.0)) / this.w);
      if (nuevo !== null) this.T_paso = Math.max(par.T_min * par.T, Math.min(this.T_paso, nuevo));
    }
    const er = envolver(this.rumbo_obj - this.rumbo);
    this.rumbo += clip(er, -rad(par.giro_max) * par.dt, rad(par.giro_max) * par.dt);
    const u = this.t_paso / this.T_paso;
    if (u < par.congelar) { const p = this._destino(); this.destino[0] = p[0]; this.destino[1] = p[1]; }
    const g = clip((u - par.despegue) / (par.aterrizaje - par.despegue), 0.0, 1.0);
    let k = g - Math.sin(2 * PI * g) / (2 * PI);
    const a = par.imita_pie;
    k = (1 - a) * k + a * this._perfilDe(this.perfil, 'prog', u);
    const vuelo = [0, 1, 2].map(i => this.s0[i] + (this.destino[i] - this.s0[i]) * k);
    vuelo[2] = (1 - a) * par.h_pie * 0.5 * (1 - Math.cos(2 * PI * g)) + a * this._perfilDe(this.perfil, 'alt', u);
    const tp = Math.min(this.t_paso + par.dt, this.T_paso);
    const r_prev = this._pendulo(tp);
    const w = this.w;
    const nom = t => 0.5 * this.orden.L * Math.sinh(w * (t - par.T / 2)) / Math.sinh(w * par.T / 2);
    const dec = Math.max(0.0, 1.0 - tp / par.t_mezcla);
    const r_nom_f = nom(tp) + (this.r0[0] - nom(0.0)) * dec;
    r_prev[0] = par.mezcla * r_prev[0] + (1 - par.mezcla) * r_nom_f;
    if (par.mezcla_l < 1.0) {
      const la = this.apoyo === 'l' ? 1.0 : -1.0;
      const nom_l = t => -la * 0.5 * this.orden.W * Math.cosh(w * (t - par.T / 2)) / Math.cosh(w * par.T / 2);
      const r_nom_l = nom_l(tp) + (this.r0[1] - nom_l(0.0)) * dec;
      r_prev[1] = par.mezcla_l * r_prev[1] + (1 - par.mezcla_l) * r_nom_l;
    }
    const xa = par.arco * (r_prev[0] - this.off[0]);
    let h = Math.sqrt(Math.max(par.h_pelvis ** 2 - xa ** 2, (0.85 * par.h_pelvis) ** 2));
    h *= (1 - par.imita_h) + par.imita_h * this._perfilDe(this.perfil, 'h', Math.min(1.0, tp / this.T_paso));
    const pel = [r_prev[0] - this.off[0], r_prev[1] - this.off[1], h];
    const [pitch, roll, wp, wr] = this.inclinacion_pelvis();
    const y = envolver(this.yaw() - this.rumbo);
    const q = {}, yaw = {};
    let s = this.apoyo;
    q[s] = this._ik(s, [-pel[0], -pel[1], -pel[2]], {roll, hx: this.hx_apoyo});
    const pm = this._rot_yaw(sub3(fila3(d.xpos, this.pelvis), this.suela(s)));
    s = this.vuelo;
    q[s] = this._ik(s, sub3(vuelo, [pel[0], pm[1], pm[2]]), {roll});
    for (const s_ of LADOS) { this.q_ik[s_] = [...q[s_]]; yaw[s_] = 0.0; }
    s = this.apoyo;
    const sg = lado(s);
    q[s] = [...q[s]];
    q[s][1] += sg * (par.k_pitch * pitch + par.d_pitch * wp);
    q[s][0] += par.k_roll * roll + par.d_roll * wr;
    yaw[s] = clip(-sg * 0 + par.k_yaw * y * 1.0, -0.3, 0.3) * 1;
    this._brazos(this.fase());
    this._cuerpo.abs_y = -rad(this.orden.inclinacion);
    this._cuerpo.abs_x = clip(par.k_tronco * roll + par.d_tronco * wr, -0.5, 0.5);
    this._consignas(q, yaw);
    this._pasos_fisica();
    this.t += par.dt; this.t_paso += par.dt;
    const caido = this._caido();
    let cambio = false;
    if (this.t_paso >= this.T_paso - 1e-9) {
      this.apoyo = this.vuelo; this.n_pasos += 1; this._nuevo_paso(); cambio = true;
    }
    return [caido, cambio];
  }

  empujar(fuerza_rumbo, duracion = 0.1) {
    this.empuje = this.a_mundo(fuerza_rumbo);
    this.empuje_hasta = this.t + duracion;
  }

  // ------------------------------------------------------------------------------------------- carrera (corredor)
  correr(v = null) {
    if (v !== null) { this.pc.v_des = v; if (this.cmd !== null) this.cmd.v = v; }
    this.pedir_carrera = true; this.pedir_marcha = false;
  }
  caminar(v = 0.30) { this.pedir_marcha = true; this.pedir_carrera = false; this.v_vuelta = v; }
  _toca(s) {
    const d = this.d, gc = this.caja[s], n = d.ncon;
    if (!n) return false;
    const cs = d.contact;
    try {
      for (let i = 0; i < n; i++) {
        const c = cs.get(i);
        const g1 = c.geom1, g2 = c.geom2; c.delete();
        if ((g1 === gc && g2 === this.suelo) || (g2 === gc && g1 === this.suelo)) return true;
      }
      return false;
    } finally { cs.delete(); }
  }
  _pie_rel(s) { return this._rot_yaw(sub3(this.suela(s), fila3(this.d.xpos, this.pelvis))); }
  _empieza_apoyo() {
    this.fase_c = 'apoyo'; this.t_c = 0.0;
    this.vuelo = this.apoyo === 'l' ? 'r' : 'l';
    const rel = this._pie_rel(this.apoyo);
    this.x_td = rel[0]; this.y_td = rel[1]; this.h_td = -rel[2];
    const [, v] = this.com();
    const vf = this._rot_yaw(v)[0];
    const p_ahora = fila3(this.d.xpos, this.pelvis);
    if (this._pc_paso !== null && this.t > this._pc_paso[1]) {
      const ad = this.a_mundo([Math.cos(this.yaw()), Math.sin(this.yaw()), 0.0]);
      const v_med = dot3(sub3(p_ahora, this._pc_paso[0]), ad) / (this.t - this._pc_paso[1]);
      this.corr_vc = clip(this.corr_vc + this.pc.ki_v * (this.pc.v_des - v_med), -0.3, 0.3);
    }
    this._pc_paso = [p_ahora, this.t];
    this.v_ef = this.pc.v_des + this.corr_vc;
    this.v_barrido = vf + this.pc.k_a * (this.v_ef - vf);
    this.sw0 = this._pie_rel(this.vuelo);
    this.hx_apoyo = this.q_ik[this.apoyo][0];
  }
  _paso_carrera() {
    const par = this.par, pc = this.pc;
    const [pitch, roll, wp, wr] = this.inclinacion_pelvis();
    const er = envolver(this.rumbo_obj - this.rumbo);
    this.rumbo += clip(er, -rad(pc.giro_max) * par.dt, rad(pc.giro_max) * par.dt);
    const y = envolver(this.yaw() - this.rumbo);
    const [, v] = this.com();
    const vr = this._rot_yaw(v);
    let vl_des = 0.0;
    if (this.cmd !== null && !this.pedir_marcha) {
      const a_off = envolver(this.cmd.dir - this.rumbo_obj), a_err = envolver(this.rumbo - this.yaw());
      const vc = clip(this.cmd.v, pc.v_min, pc.v_max);
      vl_des = clip(vc * Math.sin(a_off) + vc * Math.sin(a_err), -0.15, 0.15);
      pc.v_des += clip(vc * Math.cos(a_off) - pc.v_des, -pc.acel * par.dt, pc.acel * par.dt);
    }
    const v_ef = pc.v_des + this.corr_vc;
    const im = pc.imita_c, tot = 2 * pc.Tf + pc.Ts;
    const q = {}, yaw = {l: 0.0, r: 0.0};
    let cambio = false;
    const ap = this.apoyo, vu = this.vuelo, la = ap === 'l' ? 1.0 : -1.0;
    if (this.fase_c === 'apoyo') {
      const tau = Math.min(1.0, this.t_c / pc.Ts);
      const x = this.x_td - this.v_barrido * this.t_c;
      const h = pc.h0 * ((1 - im) + im * this._perfilDe(this.perfil_c, 'h', tau)) + (this.h_td - pc.h0) * (1 - tau)
        - pc.a_c * Math.sin(PI * tau) + pc.a_e * Math.max(0.0, (tau - 0.5) / 0.5) ** 2;
      q[ap] = this._ik(ap, [x, this.y_td, -h], {roll, hx: this.hx_apoyo});
      const k = 0.5 * (1 - Math.cos(PI * tau));
      const alt = (1 - im) * pc.h_vuelo * Math.sin(PI * Math.min(1.0, tau * 1.2) / 2) + im * this._perfilDe(this.perfil_c, 'alt', (pc.Tf + this.t_c) / tot);
      const sw = [this.sw0[0] + (pc.x_rec - this.sw0[0]) * k, -la * pc.W / 2, -(pc.h0 - alt)];
      q[vu] = this._ik(vu, sw, {roll});
      q[ap] = [...q[ap]];
      q[ap][1] += la * (pc.kp * pitch + pc.kd * wp);
      q[ap][0] += par.k_roll * roll + par.d_roll * wr;
      yaw[ap] = clip(par.k_yaw * y, -0.3, 0.3);
      if (this.t_c + par.dt >= pc.Ts) {
        this.fase_c = 'vuelo'; this.t_c = -par.dt;
        this.x_lo = x; this.sw_v0 = [...sw];
      }
    } else {
      const tau = Math.min(1.0, Math.max(0.0, this.t_c) / pc.Tf);
      const x_td = pc.k_ff * vr[0] * pc.Ts / 2 + pc.k_r * (vr[0] - v_ef);
      const y_td = -la * pc.W / 2 + pc.k_l * (vr[1] - vl_des);
      const k = 0.5 * (1 - Math.cos(PI * tau));
      const tc = Math.max(0.0, this.t_c);
      const obj = [x_td, y_td, -pc.h0];
      const cae = [0, 1, 2].map(i => this.sw_v0[i] + (obj[i] - this.sw_v0[i]) * k);
      cae[2] = (1 - im) * cae[2] - im * (pc.h0 - this._perfilDe(this.perfil_c, 'alt', (pc.Tf + pc.Ts + tc) / tot) * (1 - k));
      q[vu] = this._ik(vu, cae, {roll});
      const alt = (1 - im) * pc.h_vuelo * k + im * this._perfilDe(this.perfil_c, 'alt', tc / tot);
      const rec = [this.x_lo + (pc.x_rec - 0.06 - this.x_lo) * k, la * pc.W / 2, -(pc.h0 - alt)];
      q[ap] = this._ik(ap, rec, {roll});
      if (this.t_c > 0.3 * pc.Tf && (this._toca(vu) || this.t_c > 2.5 * pc.Tf)) {
        this.apoyo = vu; this.n_pasos += 1; cambio = true;
      }
    }
    for (const s of LADOS) this.q_ik[s] = [...q[s]];
    this._brazos(this.fase());
    this._cuerpo.abs_y = -rad(pc.inclinacion);
    this._cuerpo.abs_x = clip(par.k_tronco * roll + par.d_tronco * wr, -0.5, 0.5);
    this._consignas(q, yaw);
    this._pasos_fisica();
    this.t += par.dt; this.t_c += par.dt;
    this.carrera_ticks += 1;
    this.vuelo_ticks += !(this._toca('l') || this._toca('r')) ? 1 : 0;
    if (this.pedir_marcha) pc.v_des = Math.max(pc.v_min, pc.v_des - 0.10 * par.dt);
    if (cambio && this.pedir_marcha && pc.v_des <= pc.v_min + 1e-6 && vr[0] < pc.v_min + pc.margen_vuelta) {
      this.modo = 'marcha'; this.pedir_marcha = false;
      this.F = this.F_marcha; this.rango = this.rango_marcha;
      this.orden.L = pc.L_vuelta;
      this.corr_v = pc.corr_vuelta;
      if (this.cmd !== null) this.cmd.v = Math.max(this.v_vuelta, Math.min(0.40, vr[0]));
      this._nuevo_paso();
    } else if (cambio) this._empieza_apoyo();
    return [this._caido(), cambio];
  }
  fraccion_vuelo() { return this.vuelo_ticks / Math.max(1, this.carrera_ticks); }
}

// ---------------------------------------------------------------------------------------------- gobernador de órdenes
export class Gobernador {
  constructor(g, p) { this.g = g; this.p = p; this.reiniciar(); }
  reiniciar() {
    this.v_obj = this.dir_obj = this.giro_obj = 0.0;
    this.v_ref = this.dir_ref = this.giro_ref = 0.0;
    this.m = 1.0; this.t_estable = 0.0; this._hist = [];
  }
  objetivo({v = null, direccion = null, giro = null} = {}) {
    if (v !== null) this.v_obj = v;
    if (direccion !== null) this.dir_obj = rad(direccion);
    if (giro !== null) this.giro_obj = rad(giro);
  }
  velocidad_real() {
    const h = this._hist;
    if (h.length < 2) return 0.0;
    const a = h[h.length - 1], b = h[0];
    return Math.hypot(a[1][0] - b[1][0], a[1][1] - b[1][1]) / Math.max(a[0] - b[0], 1e-6);
  }
  margen() {
    const p = this.p, g = this.g, corre = g.modo === 'carrera';
    const [ok_i, max_i] = corre ? [p.incl_ok_c, p.incl_max_c] : [p.incl_ok, p.incl_max];
    const [ok_r, max_r] = corre ? [p.rumbo_ok_c, p.rumbo_max_c] : [5.0, p.rumbo_max];
    const [pitch, roll] = g.inclinacion_pelvis();
    const incl = deg(Math.hypot(pitch, roll));
    const m1 = clip(1.0 - (incl - ok_i) / (max_i - ok_i), 0.0, 1.0);
    const m2 = this._hist.length > 40 ? clip(1.0 - Math.abs(this.velocidad_real() - this.v_ref) / p.ev_max, 0.0, 1.0) : 1.0;
    const m3 = clip(1.0 - (Math.abs(deg(envolver(g.yaw() - this.giro_ref))) - ok_r) / (max_r - ok_r), 0.0, 1.0);
    return Math.min(m1, m2, m3);
  }
  llego(tol_v = 0.06, tol_giro = 8.0) {
    return Math.abs(this.velocidad_real() - this._v_alcanzable()) < tol_v &&
      Math.abs(deg(envolver(this.g.yaw() - this.giro_obj))) < tol_giro;
  }
  _v_alcanzable() {
    const p = this.p;
    if (this.v_obj > p.v_correr) return clip(this.v_obj, p.vc_min, p.vc_max);
    return this.g.modo === 'marcha' || p.volver ? Math.min(this.v_obj, p.v_marcha) : p.vc_min;
  }
  paso() {
    const g = this.g, p = this.p, dt = g.par.dt;
    this._hist.push([g.t, fila3(g.d.xpos, g.pelvis)]);
    if (this._hist.length > 100) this._hist = this._hist.slice(-100);
    this.m = 0.9 * this.m + 0.1 * this.margen();
    const m = this.m;
    this.t_estable = m > 0.7 ? this.t_estable + dt : 0.0;
    const corre = g.modo === 'carrera';
    const rapidez = Math.min(1.0, this.v_ref / (corre ? p.vc_max : p.v_marcha));
    const tasa = rad(corre ? p.giro_c : p.giro) * m * (1.0 - 0.4 * rapidez) * dt;
    const e_g = envolver(this.giro_obj - this.giro_ref);
    this.giro_ref += clip(e_g, -tasa, tasa);
    this.dir_ref += clip(envolver(this.dir_obj - this.dir_ref), -tasa, tasa);
    const girando = Math.min(1.0, Math.abs(envolver(this.giro_obj - g.yaw())) / rad(60.0));
    let tope;
    if (corre) {
      tope = this.v_obj > p.v_correr - 0.05 ? clip(this.v_obj, p.vc_min, p.vc_max) : p.vc_min;
      tope = Math.max(p.vc_min, tope * (1.0 - p.giro_lento * girando));
    } else tope = Math.min(this.v_obj, p.v_marcha) * (1.0 - 0.4 * girando);
    const v_real = this.velocidad_real();
    if (this._hist.length > 40) tope = Math.min(tope, v_real + p.adelanto * (0.3 + 0.7 * m));
    if (m < p.m_bajo) tope = Math.min(tope, this.v_ref - 0.05);
    if (corre) tope = Math.max(tope, p.vc_min);
    tope = Math.max(tope, 0.0);
    const dv = tope - this.v_ref;
    this.v_ref += clip(dv, -(corre ? p.frena_c : p.frena) * dt, p.acel * m * dt);
    if (!corre && this.v_obj > p.v_correr && this.v_ref >= p.v_marcha - 0.02 && this.t_estable >= p.estable &&
        girando < 0.25 && !g.pedir_carrera) {
      g.correr(p.vc_min);
      this.v_ref = p.vc_min;
    }
    if (corre && p.volver && this.v_obj < p.v_correr - 0.05 && this.v_ref <= p.vc_min + 0.01 && !g.pedir_marcha)
      g.caminar(Math.min(Math.max(this.v_obj, 0.2), p.v_marcha));
    g.comando({velocidad: this.v_ref, direccion: deg(this.dir_ref), giro: deg(this.giro_ref)});
    const r = g.paso();
    if (g.modo === 'marcha' && corre) this.v_ref = Math.min(this.v_ref, p.v_marcha);
    return r;
  }
}

// ---------------------------------------------------------------------------------------------- carga y episodio
export async function cargarModelo(mj, leer, C) {
  // leer(ruta) → Uint8Array; arma el sistema de archivos virtual con poppy.xml y sus mallas
  const vfs = new mj.MjVFS();
  vfs.addBuffer('poppy.xml', await leer('modelo/poppy.xml'));
  for (const f of C.mallas) vfs.addBuffer('meshes/' + f, await leer('modelo/meshes/' + f));
  const m = mj.MjModel.from_xml_path('poppy.xml', vfs);
  vfs.delete();
  return m;
}

// Como marcha_viva.py: EntornoOrdenes.reiniciar() (largo inicial L_INI) y luego el gobernador.
export function reiniciarEpisodio(g, gob, C) {
  g.reiniciar();
  g.ordenar({L: C.L_INI, W: g.par.W, inclinacion: 0.0});
  g.comando({velocidad: 0.0, direccion: 0.0, giro: 0.0, seguir: false});
  gob.reiniciar();
}

export function modeloWeb(m, cuerpo) {
  const mallas = [];
  const mv = m.mesh_vert, mf = m.mesh_face, va = m.mesh_vertadr, vn = m.mesh_vertnum, fa = m.mesh_faceadr, fn = m.mesh_facenum;
  for (let i = 0; i < m.nmesh; i++)
    mallas.push({v: Array.from(mv.subarray(3 * va[i], 3 * (va[i] + vn[i]))), f: Array.from(mf.subarray(3 * fa[i], 3 * (fa[i] + fn[i])))});
  const tipos = {0: 'plano', 2: 'esfera', 3: 'capsula', 5: 'cilindro', 6: 'caja', 7: 'malla'};
  const piezas = [];
  for (let i = 0; i < m.ngeom; i++)
    piezas.push({tipo: tipos[m.geom_type[i]] || 'otro', tam: Array.from(m.geom_size.subarray(3 * i, 3 * i + 3)),
      rgba: Array.from(m.geom_rgba.subarray(4 * i, 4 * i + 4)), malla: m.geom_dataid[i]});
  let pelvis = 1;
  for (let i = 0; i < m.ngeom; i++) if (m.geom_bodyid[i] === cuerpo) { pelvis = i; break; }
  return {mallas, piezas, pelvis};
}
