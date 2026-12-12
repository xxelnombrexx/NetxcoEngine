// Caché permanente de chunks de mapa en IndexedDB: lo descargado una vez de OpenStreetMap
// queda en el teléfono y vuelve a cargar sin internet.
const DB = 'nextco_osm', ST = 'tiles';
let dbp = null;
function db() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ST);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
export async function tileGet(k) {
  try {
    const d = await db();
    return await new Promise((res) => { const q = d.transaction(ST).objectStore(ST).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); });
  } catch { return null; }
}
export async function tilePut(k, v) {
  try {
    const d = await db();
    await new Promise((res) => { const t = d.transaction(ST, 'readwrite'); t.objectStore(ST).put(v, k); t.oncomplete = res; t.onerror = res; });
  } catch { /* sin espacio: se seguirá descargando */ }
}
// cuenta o borra los chunks de un mapa (prefijo de clave)
export async function tileScan(prefix, del = false) {
  try {
    const d = await db();
    return await new Promise((res) => {
      let n = 0;
      const t = d.transaction(ST, del ? 'readwrite' : 'readonly'), req = t.objectStore(ST).openCursor();
      req.onsuccess = () => { const c = req.result; if (!c) return; if (String(c.key).startsWith(prefix)) { n++; if (del) c.delete(); } c.continue(); };
      t.oncomplete = () => res(n); t.onerror = () => res(n);
    });
  } catch { return 0; }
}
// todas las entradas cuya clave cumpla `test` (para empaquetar ediciones de terreno con el proyecto)
export async function tileEntries(test) {
  try {
    const d = await db();
    return await new Promise((res) => {
      const out = [], t = d.transaction(ST, 'readonly'), req = t.objectStore(ST).openCursor();
      req.onsuccess = () => { const c = req.result; if (!c) return; if (test(String(c.key))) out.push({ k: String(c.key), v: c.value }); c.continue(); };
      t.oncomplete = () => res(out); t.onerror = () => res(out);
    });
  } catch { return []; }
}
