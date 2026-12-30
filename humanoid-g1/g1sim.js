// Simulador del Unitree G1 que corre entero en el cliente: física (MuJoCo en WebAssembly), referencias humanas y política.
// Es el mismo cálculo que la versión en Python (g1_ordenes.py) (clase G1Ordenes), sin recompensa ni fin de episodio.
// Sirve igual en el navegador y en Node (prueba/probar.mjs lo compara paso a paso con Python).

const AJUSTES = ["dof_armature", "actuator_gainprm", "actuator_biasprm", "actuator_forcerange", "actuator_ctrlrange"];

function yawDe(w, x, y, z) {
  return Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
}

class Toma {
  constructor(t) {
    Object.assign(this, t);
  }
  en(fase) {
    const x = (((fase % 1) + 1) % 1) * this.n;
    const i = Math.floor(x) % this.n, f = x - Math.floor(x), j = (i + 1) % this.n;
    const m = (a) => a[i] * (1 - f) + a[j] * f;
    const mv = (a) => a[i].map((v, k) => v * (1 - f) + a[j][k] * f);
    return { px: m(this.px), py: m(this.py), z: m(this.z), yaw: m(this.yaw), q: mv(this.q), dq: mv(this.dq), vz: m(this.vz),
             v: this.v, ritmo: 1 / this.T };
  }
}

/** Terreno periódico: mismas cuentas que `Terreno` en la versión en Python (g1_terreno.py). */
class Terreno {
  constructor(t, bin) {
    this.t = t;
    this.n = t.n;
    this.celda = t.celda;
    this.campos = Object.fromEntries(t.tipos.map((k) => [k.tipo, new Uint16Array(bin, k.b0, t.n * t.n)]));
    this.alturas = Object.fromEntries(t.tipos.map((k) => [k.tipo, k.altura]));
    this.z = new Float64Array(t.n * t.n);
    this.zs = new Float64Array(t.n * t.n);
    this.poner(null, 0);
  }
  poner(tipo, nivel) {
    const n = this.n, z = this.z, zs = this.zs;
    this.tipo = tipo;
    this.nivel = tipo ? nivel : 0;
    if (!this.nivel) { z.fill(0); zs.fill(0); return; }
    const u = this.campos[tipo], h = this.alturas[tipo] * nivel / 65535;
    for (let i = 0; i < n * n; i++) z[i] = u[i] * h;
    const s = new Float64Array(n * n);                         // media móvil de 0,5 m en y y luego en x
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) a += z[((i + k + n) % n) * n + j];
      s[i * n + j] = a / 5;
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      let a = 0;
      for (let k = -2; k <= 2; k++) a += s[i * n + ((j + k + n) % n)];
      zs[i * n + j] = a / 5;
    }
  }
  /** altura y pendientes [h, dh/dx, dh/dy] en un punto */
  en(z, x, y) {
    const n = this.n, u = x / this.celda, v = y / this.celda;
    const j = Math.floor(u), i = Math.floor(v), fx = u - j, fy = v - i;
    const j0 = ((j % n) + n) % n, i0 = ((i % n) + n) % n, j1 = (j0 + 1) % n, i1 = (i0 + 1) % n;
    const z00 = z[i0 * n + j0], z01 = z[i0 * n + j1], z10 = z[i1 * n + j0], z11 = z[i1 * n + j1];
    const a = z01 - z00, b = z11 - z10, p = z00 + a * fx, q = z10 + b * fx;
    return [p * (1 - fy) + q * fy, (a * (1 - fy) + b * fy) / this.celda, (q - p) / this.celda];
  }
  altura(x, y) { return this.nivel ? this.en(this.z, x, y)[0] : 0; }
  suelo(x, y) { return this.nivel ? this.en(this.zs, x, y)[0] : 0; }
  /** pone el plano de cada esfera de la suela tangente al terreno en el punto que pisa */
  colocar(m, d, pies) {
    const gp = m.geom_pos, gq = m.geom_quat, gx = d.geom_xpos;
    for (let k = 0; k < pies.length; k++) {
      const g = this.t.planos[k];
      if (!this.nivel) {
        gp[3 * g] = gp[3 * g + 1] = gp[3 * g + 2] = 0;
        gq[4 * g] = 1; gq[4 * g + 1] = gq[4 * g + 2] = gq[4 * g + 3] = 0;
        continue;
      }
      const x = gx[3 * pies[k]], y = gx[3 * pies[k] + 1];
      const [h, hx, hy] = this.en(this.z, x, y);
      const nz = 1 / Math.sqrt(1 + hx * hx + hy * hy), w = Math.sqrt((1 + nz) / 2);
      gp[3 * g] = x; gp[3 * g + 1] = y; gp[3 * g + 2] = h;
      gq[4 * g] = w; gq[4 * g + 1] = hy * nz / (2 * w); gq[4 * g + 2] = -hx * nz / (2 * w); gq[4 * g + 3] = 0;
    }
  }
}

export class G1Sim {
  /** mj: módulo de MuJoCo ya cargado; datos: datos.json; xml: modelo.xml (texto); pesos: ArrayBuffer de politica.bin;
   *  terreno: ArrayBuffer de terreno.bin (si datos.terreno existe) */
  constructor(mj, datos, xml, pesos, terreno = null) {
    this.mj = mj;
    this.c = datos;
    this.m = mj.MjModel.from_xml_string(xml);
    this.d = new mj.MjData(this.m);
    // Los motores se escriben después de compilar, como en el entrenamiento (ver tools/g1_exportar_web.py).
    for (const campo of AJUSTES) this.m[campo].set(datos.ajustes[campo]);
    this.pies = datos.pies_geom.flat();
    this.terr = datos.terreno && terreno ? new Terreno(datos.terreno, terreno) : null;
    if (this.terr) for (const g of datos.terreno.planos) this.m.geom_sameframe[g] = 0;   // si no, MuJoCo ignora geom_pos
    this.fuera = [0, 0];                                      // periodos de terreno recorridos: posición real = qpos + fuera
    this.dt = datos.dt_fisica * datos.sub;
    this.tomas = datos.tomas.map((t) => new Toma(t));
    this.velocidades = datos.velocidades;
    this.capas = datos.politica.map((k) => ({
      n: k.salidas, e: k.entradas,
      W: new Float32Array(pesos, k.w0, k.salidas * k.entradas), b: new Float32Array(pesos, k.b0, k.salidas),
    }));
    this.nobs = this.capas[0].e;
    this.obs = new Float64Array(this.nobs);
    this.acc = new Float64Array(29);
    this.accPrev = new Float64Array(29);
    this.klim = datos.par.map((p) => p / (1 - datos.codo_vel));
    this.reiniciar(0, 0);
  }

  // ---------------------------------------------------------------- referencia

  _pose(k, fase) {
    if (k === 0) {
      return { px: 0, py: 0, z: this.c.z_pie, yaw: 0, q: this.c.q_pie, dq: new Array(29).fill(0), vz: 0, v: 0, ritmo: 0 };
    }
    return this.tomas[k - 1].en(fase);
  }

  _mezcla(fase, alfa) {
    const a = this._pose(this.kA, fase);
    if (alfa <= 0 || this.kB === this.kA) return a;
    const b = this._pose(this.kB, fase), r = {};
    for (const k of ["px", "py", "z", "yaw", "vz", "v", "ritmo"]) r[k] = a[k] * (1 - alfa) + b[k] * alfa;
    r.q = a.q.map((v, i) => v * (1 - alfa) + b.q[i] * alfa);
    r.dq = a.dq.map((v, i) => v * (1 - alfa) + b.dq[i] * alfa);
    return r;
  }

  _refActual() {
    const r = this.r, c = Math.cos(this.psi), s = Math.sin(this.psi);
    const y = this.psi + r.yaw;
    this.qr = [this.X + c * r.px - s * r.py, this.Y + s * r.px + c * r.py, r.z, Math.cos(y / 2), 0, 0, Math.sin(y / 2), ...r.q];
    this.vr = [c * r.v, s * r.v, r.vz, 0, 0, this.giro, ...r.dq];
  }

  /** Orden nueva: `velocidad` es un índice de `velocidades` (0 = de pie); `giro` en rad/s. */
  ordenar({ velocidad, giro } = {}) {
    if (giro !== undefined && giro !== null) this.giro = giro;
    if (velocidad !== undefined && velocidad !== null) this.kCmd = velocidad;
    // con «pasitos», pedir giro estando de pie hace que la referencia dé pasitos mientras dure el giro
    velocidad = this.c.pasitos > 0 && this.kCmd === 0 && this.giro !== 0 ? 1 : this.kCmd;
    if (velocidad !== this.kB) {
      if (this.alfa < 1 && this.kB !== this.kA) this.kA = this.alfa >= 0.5 ? this.kB : this.kA;
      else this.kA = this.kB;
      this.kB = velocidad;
      this.alfa = 0;
      this.tMez = this.c.t_mezcla + this.c.t_mezcla_v * Math.abs(this.velocidades[this.kB] - this.velocidades[this.kA]);
    }
  }

  /** Empujón: fuerza (N) en el marco del mundo sobre la pelvis durante `seg` segundos. */
  empujar(fx, fy, seg = 0.1) {
    this.empF = [fx, fy];
    this.empK = Math.max(1, Math.round(seg / this.dt));
  }

  // ---------------------------------------------------------------- estado

  /** Terreno nuevo (`tipo` null = plano). Hay que llamar a `reiniciar` después. */
  ponerTerreno(tipo, nivel = 0) {
    if (this.terr) this.terr.poner(tipo, nivel);
  }

  _suelo() { return this.terr ? this.terr.suelo(this.d.qpos[0], this.d.qpos[1]) : 0; }

  reiniciar(velocidad = 0, fase0 = 0, estado = null) {
    const { mj, m, d } = this;
    this.kA = this.kB = this.kCmd = velocidad;
    this.alfa = 1;
    this.tMez = this.c.t_mezcla;
    this.giro = 0;
    this.fase = fase0;
    this.X = estado?.X ?? 0;
    this.Y = estado?.Y ?? 0;
    this.psi = 0;
    this.fuera = [0, 0];
    this.t = 0;
    this.empK = 0;
    this.empF = [0, 0];
    this.caido = false;
    this.r = this._mezcla(this.fase, this.alfa);
    this._refActual();
    mj.mj_resetData(m, d);
    if (estado) {
      d.qpos.set(estado.qpos);
      d.qvel.set(estado.qvel);
    } else {
      d.qpos.set(this.qr);
      d.qpos[2] += 0.01;
      d.qvel.set(this.vr);
      if (this.terr) {                                        // apoya la suela más hundida justo encima del terreno
        mj.mj_kinematics(m, d);
        let falta = -1e9;
        for (const g of this.pies) falta = Math.max(falta, this.terr.altura(d.geom_xpos[3 * g], d.geom_xpos[3 * g + 1]) - d.geom_xpos[3 * g + 2]);
        d.qpos[2] += Math.max(this._suelo(), falta + 0.012);
      }
    }
    this.hRob = this._suelo();
    this.qr[2] = this.r.z + this.hRob;
    if (this.terr) { mj.mj_kinematics(m, d); this.terr.colocar(m, d, this.pies); }
    mj.mj_forward(m, d);
    this.accPrev.fill(0);
    this._observar();
  }

  yaw() {
    const q = this.d.qpos;
    return yawDe(q[3], q[4], q[5], q[6]);
  }

  _observar() {
    const d = this.d, o = this.obs, qr = this.qr, qpos = d.qpos, qvel = d.qvel;
    const R = d.xmat.subarray(9 * this.c.pelvis, 9 * this.c.pelvis + 9);         // matriz de la pelvis (por filas)
    const mov = this.r.ritmo > 0 ? 1 : 0;
    let k = 0;
    o[k++] = mov * Math.sin(2 * Math.PI * this.fase);
    o[k++] = mov * Math.cos(2 * Math.PI * this.fase);
    for (let i = 0; i < 29; i++) o[k++] = qpos[7 + i] - qr[7 + i];
    for (let i = 0; i < 29; i++) o[k++] = qpos[7 + i];
    for (let i = 0; i < 29; i++) o[k++] = 0.1 * qvel[6 + i];
    o[k++] = qpos[2] - this.hRob;
    for (let i = 0; i < 3; i++) o[k++] = -R[6 + i];                              // Rᵀ·(0, 0, −1)
    for (let i = 0; i < 3; i++) o[k++] = R[i] * qvel[0] + R[3 + i] * qvel[1] + R[6 + i] * qvel[2];
    for (let i = 0; i < 3; i++) o[k++] = 0.25 * qvel[3 + i];
    const c = Math.cos(this.psi), s = Math.sin(this.psi);
    const ex = qpos[0] - qr[0], ey = qpos[1] - qr[1];
    o[k++] = c * ex + s * ey;
    o[k++] = -s * ex + c * ey;
    o[k++] = qpos[2] - this.hRob - this.r.z;
    const dy = this.yaw() - yawDe(qr[3], qr[4], qr[5], qr[6]);
    o[k++] = Math.sin(dy);
    o[k++] = Math.cos(dy);
    for (let i = 0; i < 29; i++) o[k++] = this.accPrev[i];
    o[k++] = this.velocidades[this.kB] / 2.5;
    o[k++] = this.giro;
    o[k++] = this.r.v / 2.5;
    return o;
  }

  /** Política: observación → 512 → 256 → 29, tanh entre capas; acción = media recortada a ±1. */
  _politica(obs) {
    let x = Float32Array.from(obs);
    for (let L = 0; L < this.capas.length; L++) {
      const { n, e, W, b } = this.capas[L];
      const y = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        let s = b[i];
        const f = i * e;
        for (let j = 0; j < e; j++) s += W[f + j] * x[j];
        y[i] = L < this.capas.length - 1 ? Math.tanh(s) : s;
      }
      x = y;
    }
    for (let i = 0; i < 29; i++) this.acc[i] = Math.min(1, Math.max(-1, x[i]));
    return this.acc;
  }

  /** Un paso de control (20 ms): política, avance de la referencia, PD con curva par–velocidad y 4 pasos de física. */
  paso() {
    const { mj, m, d, c } = this;
    const a = this._politica(this.obs);
    if (this.terr) {                                          // terreno sin fin: robot y referencia vuelven un periodo atrás
      const P = c.terreno.periodo;
      for (const i of [0, 1]) if (Math.abs(d.qpos[i]) > P / 2) {
        const salto = Math.sign(d.qpos[i]) * P;
        d.qpos[i] -= salto;
        this.fuera[i] += salto;
        this.qr[i] -= salto;
        for (const g of this.pies) d.geom_xpos[3 * g + i] -= salto;      // los planos de las suelas se colocan con esta posición
        if (i === 0) this.X -= salto; else this.Y -= salto;
      }
    }
    if (c.ancla_tau > 0) {                                    // la referencia se relaja hacia el robot: se sigue la velocidad
      const f = this.dt / c.ancla_tau;
      this.X += f * (d.qpos[0] - this.qr[0]);
      this.Y += f * (d.qpos[1] - this.qr[1]);
    }
    this.alfa = Math.min(1, this.alfa + this.dt / this.tMez);
    const r0 = this._mezcla(this.fase, this.alfa);
    this.fase = (this.fase + r0.ritmo * this.dt) % 1;
    this.psi += this.giro * this.dt;
    this.X += r0.v * Math.cos(this.psi) * this.dt;
    this.Y += r0.v * Math.sin(this.psi) * this.dt;
    this.r = this._mezcla(this.fase, this.alfa);
    this._refActual();
    const ctrl = d.ctrl;
    for (let i = 0; i < 29; i++) {
      ctrl[i] = Math.min(Math.max(this.qr[7 + i] + c.escala[i] * a[i], c.rango[i][0]), c.rango[i][1]);
    }
    const xf = d.xfrc_applied, p = 6 * c.pelvis;
    xf[p] = this.empK > 0 ? this.empF[0] : 0;
    xf[p + 1] = this.empK > 0 ? this.empF[1] : 0;
    if (this.empK > 0) this.empK--;
    for (let s = 0; s < c.sub; s++) {
      const fr = m.actuator_forcerange, qvel = d.qvel;
      for (let i = 0; i < 29; i++) {                     // el par disponible cae al acercarse a la velocidad máxima del motor
        const w = qvel[6 + i] / c.vmax[i];
        fr[2 * i + 1] = Math.min(Math.max(this.klim[i] * (1 - w), 0), c.par[i]);
        fr[2 * i] = -Math.min(Math.max(this.klim[i] * (1 + w), 0), c.par[i]);
      }
      if (this.terr) this.terr.colocar(m, d, this.pies);
      mj.mj_step(m, d);
    }
    this.hRob = this._suelo();
    this.qr[2] = this.r.z + this.hRob;
    this.t += this.dt;
    this.accPrev.set(a);
    // caída: tronco a más de 60° o pelvis muy baja
    const zz = d.xmat[9 * c.torso + 8];
    this.caido = Math.acos(Math.min(1, Math.max(-1, zz))) > Math.PI / 3 || d.qpos[2] - this.hRob < 0.35;
    // Fuera de Python: si un empujón lo aparta más de 0,7 m de su referencia, la referencia se vuelve a anclar al robot
    // (en el entrenamiento ahí terminaba el episodio; aquí se sigue jugando).
    const ex = d.qpos[0] - this.qr[0], ey = d.qpos[1] - this.qr[1];
    if (this.reanclar && Math.hypot(ex, ey) > 0.7) {
      this.X += ex;
      this.Y += ey;
      this._refActual();
      this.qr[2] = this.r.z + this.hRob;
    }
    this._observar();
    return this.caido;
  }

  velocidad() {
    return Math.hypot(this.d.qvel[0], this.d.qvel[1]);
  }
}
