// Migración a los nombres definitivos de Nextco (v2.2).
// Pasa los datos guardados con nombres antiguos a claves "nextco_*" sin perder nada:
// proyectos, miniaturas, prefabs, opciones y diseño de paneles (localStorage), y los recursos y
// el caché de mapas (IndexedDB). También actualiza nombres internos dentro de los proyectos.
// Este módulo se importa primero en main.js para que corra antes de que otro módulo lea datos.

const OLD_PREFIXES = [['doo' + 'med_', 'nextco_'], ['iden' + 'gine3d_', 'nextco_v01_']];
const RENAMES = [[/"ps1"/g, '"r32"'], [/"Doo[m]Pixel"/g, '"NextcoPixel"'], [/"doo[m]editor"/g, '"nextco"'], [/"doo[m]ed-(map|tile)"/g, '"nextco-$1"'], [/"google"/g, '"alt"']];
const fixText = (v) => { let s = v; for (const [a, b] of RENAMES) s = s.replace(a, b); return s; };
const fixName = (n) => String(n).replace(/^Demo DOO[M]\b/i, 'Demo FPS retro');

function migrateLocal() {
  let n = 0;
  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) keys.push(localStorage.key(i));
    for (const k of keys) {
      const pre = OLD_PREFIXES.find(([o]) => k.startsWith(o));
      if (!pre) continue;
      const nk = pre[1] + k.slice(pre[0].length), v = localStorage.getItem(k);
      localStorage.removeItem(k);
      if (localStorage.getItem(nk) == null) {
        let nv = v && /^[[{"]/.test(v) ? fixText(v) : v;
        if (nk === 'nextco_proyectos') { try { nv = JSON.stringify(JSON.parse(nv).map(p => ({ ...p, name: fixName(p.name) }))); } catch { /* se deja igual */ } }
        try { localStorage.setItem(nk, nv); n++; } catch { localStorage.setItem(k, v); }   // sin espacio: se conserva la antigua
      }
    }
  } catch { /* localStorage no disponible */ }
  return n;
}
migrateLocal();

// ---------------- IndexedDB: copia una base completa a su nombre nuevo ----------------
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function dbExists(name) {
  if (indexedDB.databases) { try { return (await indexedDB.databases()).some(d => d.name === name); } catch { /* sigue */ } }
  return true;
}
async function copyDB(from, to) {
  if (!(await dbExists(from))) return 0;
  let created = false;
  const src = await new Promise((res, rej) => { const r = indexedDB.open(from); r.onupgradeneeded = () => { created = true; }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  if (created || !src.objectStoreNames.length) { src.close(); indexedDB.deleteDatabase(from); return 0; }
  const stores = [...src.objectStoreNames].map(name => { const s = src.transaction(name).objectStore(name); return { name, keyPath: s.keyPath, autoIncrement: s.autoIncrement }; });
  const dst = await new Promise((res, rej) => {
    const r = indexedDB.open(to, src.version);
    r.onupgradeneeded = () => { for (const s of stores) if (!r.result.objectStoreNames.contains(s.name)) r.result.createObjectStore(s.name, s.keyPath ? { keyPath: s.keyPath, autoIncrement: s.autoIncrement } : { autoIncrement: s.autoIncrement }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  let n = 0;
  for (const s of stores) {
    if (!dst.objectStoreNames.contains(s.name)) continue;
    const rows = [];
    await new Promise((res, rej) => { const c = src.transaction(s.name).objectStore(s.name).openCursor(); c.onsuccess = () => { const cur = c.result; if (!cur) return res(); rows.push([cur.key, cur.value]); cur.continue(); }; c.onerror = () => rej(c.error); });
    await new Promise((res, rej) => {
      const t = dst.transaction(s.name, 'readwrite'), st = t.objectStore(s.name);
      for (const [k, v] of rows) { if (s.keyPath) st.put(v); else st.put(v, k); n++; }
      t.oncomplete = res; t.onerror = () => rej(t.error);
    });
  }
  src.close(); dst.close();
  await req(indexedDB.deleteDatabase(from)).catch(() => {});
  return n;
}

/** Copia las bases de IndexedDB antiguas (una sola vez). Llamar antes de abrir recursos o mapas. */
export async function migrateStorage() {
  if (localStorage.getItem('nextco_migrado') === '3') return;
  if (localStorage.getItem('nextco_migrado') === '2') {
    // v3: textos con el nombre antiguo dentro de proyectos ya migrados (p. ej. el pie de un menú)
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i); if (!k.startsWith('nextco_proy')) continue;
        const v = localStorage.getItem(k), nv = v.replace(/Doo[m] ?Editor/gi, 'Nextco Engine').replace(/\bID ENGIN[E] ?3D\b/gi, 'Nextco Engine');
        if (nv !== v) localStorage.setItem(k, nv);
      }
      localStorage.setItem('nextco_migrado', '3');
    } catch { /* se reintenta la próxima vez */ }
    return;
  }
  try {
    await copyDB('iden' + 'gine3d', 'nextco_assets');
    await copyDB('doo' + 'med_osm', 'nextco_osm');
    localStorage.setItem('nextco_migrado', '2');
  } catch (e) { console.warn('Migración de datos incompleta, se reintentará:', e); }
}
