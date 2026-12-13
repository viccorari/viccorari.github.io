// Hilo de simulación (Web Worker). Saluda apenas arranca (la página sabe que el hilo vive) y luego carga el núcleo;
// las órdenes que lleguen mientras tanto se guardan y se entregan después.
postMessage({tipo: 'hola'});
const cola = [];
let recibir = null;
onmessage = ev => (recibir ? recibir(ev.data) : cola.push(ev.data));
import('./simcore.js').then(({crearSimulacion}) => {
  recibir = crearSimulacion((m, t) => postMessage(m, t));
  for (const d of cola.splice(0)) recibir(d);
}).catch(e => postMessage({tipo: 'error', mensaje: 'simcore: ' + (e && e.message || e)}));
