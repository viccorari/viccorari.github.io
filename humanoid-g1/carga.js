// Aviso de recursos, carga por etapas y textos en español o inglés del simulador.
const q = new URLSearchParams(location.search);
export const ES = q.has('l') ? q.get('l') === 'es' : /^es\b/i.test(navigator.language || '');
const EN = {
  pie: 'standing', camina: 'walk', trota: 'jog', corre: 'run', alto: 'Stop', suave: 'gentle', medio: 'medium', dificil: 'hard',
  plano: 'Flat', rugoso: 'Rough', colinas: 'Hills', bloques: 'Blocks', mixto: 'Mixed', dificultad: 'Difficulty', sigue: 'Resume', pausa: 'Pause',
  cam_atras: 'Camera: behind', cam_libre: 'Camera: free', m_activo: 'in control', m_si: 'connected', m_no: 'not connected', cayo: 'It fell. Resetting…',
  error: 'The simulator could not start: ', lenta: 'The download is not progressing. Your connection may be slow or interrupted.', reintentar: 'Retry',
};
const SP = {
  pie: 'de pie', camina: 'camina', trota: 'trota', corre: 'corre', alto: 'Parar', suave: 'suave', medio: 'media', dificil: 'difícil',
  plano: 'Plano', rugoso: 'Rugoso', colinas: 'Colinas', bloques: 'Bloques', mixto: 'Mixto', dificultad: 'Dificultad', sigue: 'Seguir', pausa: 'Pausa',
  cam_atras: 'Cámara: detrás', cam_libre: 'Cámara: libre', m_activo: 'en control', m_si: 'conectado', m_no: 'sin conectar', cayo: 'Se cayó. Reiniciando…',
  error: 'No se pudo iniciar el simulador: ', lenta: 'La descarga no avanza. Tu conexión puede estar lenta o cortada.', reintentar: 'Reintentar',
  titulo: 'Unitree G1 · camina, corre, gira y aguanta empujones', sub: 'Simulación física en tu navegador · movimientos aprendidos de captura humana',
  orden: 'Orden', vel: 'Velocidad', rumbo: 'Rumbo', tiempo: 'Tiempo', mando: 'Mando', giro: 'Giro', empuje: 'Empujar', terreno: 'Terreno', sesion: 'Sesión',
  e_atras: 'por detrás', e_delante: 'por delante', e_izq: 'por la izquierda', e_der: 'por la derecha', reinicio: 'Reiniciar', izq: '◀ izquierda', der: 'derecha ▶',
  ayuda: 'Teclado: ↑ ↓ velocidad · ← → giro · espacio empuja · P pausa · R reinicia · Mando: palanca izquierda velocidad, derecha giro, A empuja, B reinicia · arrastra para mover la cámara',
  v_tit: 'Maneja un robot humanoide con IA', v_txt: 'La física, la red neuronal y la vista 3D corren en tu dispositivo. Ningún servidor hace el trabajo.',
  v_1: 'La primera vez descarga unos 4 MB.', v_2: 'Usa tu procesador y tu gráfica mientras está abierto, y se pausa al cambiar de pestaña.',
  v_3: 'En celulares o laptops antiguas puede ir lento, calentar el equipo o gastar batería.', v_ir: 'Iniciar simulador', v_volver: 'Portafolio',
  c_tit: 'Cargando el simulador…', c_motor: 'Motor de física (MuJoCo)', c_robot: 'Robot G1 y movimiento humano', c_red: 'Red neuronal y terreno', c_escena: 'Escena 3D',
};
export const T = ES ? SP : EN;
const $ = (id) => document.getElementById(id);
if (ES) {
  document.documentElement.lang = 'es';
  document.title = 'Unitree G1 · simulador en vivo';
  document.querySelectorAll('[data-t]').forEach((e) => { if (SP[e.dataset.t]) e.textContent = SP[e.dataset.t]; });
}

const ETAPAS = ['motor', 'robot', 'red', 'escena'];
let total = 0, ultimo = performance.now(), vigia = 0, hecho = false;
const mb = (x) => (x / 1048576).toFixed(1).replace('.', ES ? ',' : '.');
let suma = 0;
export function etapa(e) {
  const i = ETAPAS.indexOf(e);
  ultimo = performance.now();
  document.querySelectorAll('#c-et li').forEach((li, j) => { li.className = j < i ? 'hecha' : j === i ? 'activa' : ''; });
}
/** Baja archivos mostrando el avance en MB (tamaños ya descomprimidos). */
export async function bajar(_e, rutas, tam) {
  total = Object.values(tam).reduce((a, b) => a + b, 0);
  return Promise.all(rutas.map(async (ruta) => {
    const r = await fetch(`./${ruta}`);
    if (!r.ok) throw new Error(`${ruta} (${r.status})`);
    const trozos = [], lector = r.body.getReader();
    let n = 0;
    for (;;) {
      const { done, value } = await lector.read();
      if (done) break;
      trozos.push(value); n += value.length; suma += value.length; ultimo = performance.now(); $('c-err').hidden = true;
      $('c-barra').style.width = `${Math.min(97, 100 * suma / total)}%`;
      $('c-txt').textContent = `${mb(suma)} / ${mb(total)} MB`;
    }
    const b = new Uint8Array(n); let o = 0;
    for (const t of trozos) { b.set(t, o); o += t.length; }
    return b.buffer;
  }));
}
export function listo() { hecho = true; clearInterval(vigia); $('velo').hidden = true; window.g1Listo = true; }
export function falla(msg) { hecho = true; clearInterval(vigia); $('velo').hidden = false; $('v-aviso').hidden = true; $('v-carga').hidden = false; $('c-err').hidden = false; $('c-err').textContent = T.error + msg; }
export function alEmpezar(fn) {
  const ir = () => {
    $('v-aviso').hidden = true; $('v-carga').hidden = false; ultimo = performance.now();
    vigia = setInterval(() => {
      if (hecho || performance.now() - ultimo < 25000 || !$('c-err').hidden) return;
      const e = $('c-err'), b = document.createElement('button');
      e.hidden = false; e.textContent = T.lenta; b.textContent = T.reintentar; b.onclick = () => location.reload(); e.appendChild(b);
    }, 1000);
    fn();
  };
  if (q.has('ya')) ir();                       // la portada ya mostró el aviso
  else $('v-ir').addEventListener('click', ir, { once: true });
}
