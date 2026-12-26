// Hornea los nodos de material fuera del hilo principal (v3.29): mientras calcula, el editor sigue respondiendo.
// Guarda una copia de las imágenes que usan los nodos para no recibirlas de nuevo en cada cambio.
import { calcular } from './matnodes.js';
const imagenes = new Map();
self.onmessage = (e) => {
  const { id, g, res, ver, vacias, nuevas } = e.data;
  try {
    for (const [k, im] of nuevas) im ? imagenes.set(k, im) : imagenes.delete(k);
    const im = new Map(imagenes); for (const k of vacias) im.set(k, { w: 1, h: 1, data: new Uint8ClampedArray(4) });
    const r = calcular(g, im, res, { ver });
    self.postMessage({ id, r }, r ? Object.values(r.mapas).map(d => d.buffer) : []);
  } catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
