// Paquetes y compilado:
//  · .nextco = proyecto completo (todas las escenas, lienzos, recursos usados, modelos, mapas y
//    ediciones de terreno) en un ZIP, para respaldar o llevar a otro navegador/celular.
//  · Compilado web = el juego listo para publicar (motor + juego) en un ZIP: se sube tal cual a
//    un sitio de juegos web o a cualquier hosting estático y arranca en la escena inicial, sin editor.
import { assets } from './assets.js';
import { projects } from './projects.js';
import { tileEntries, tilePut } from '../map/tilecache.js';
import { writeZip, readZip, u8text } from './zip.js';
import { BRAND } from './brand.js';

const safe = (s) => String(s || 'proyecto').replace(/[\\/:*?"<>|]+/g, '_').trim() || 'proyecto';
const slug = (s) => safe(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, '-').toLowerCase();

// valores con binarios (Blob, Uint8Array…) ↔ JSON + archivos aparte
async function packValue(v, files, dir) {
  if (v instanceof Blob) { const n = `${dir}${files.length}.bin`; files.push({ name: n, data: v }); return { __blob: n, type: v.type }; }
  if (v instanceof ArrayBuffer) { const n = `${dir}${files.length}.bin`; files.push({ name: n, data: v }); return { __buf: n }; }
  if (ArrayBuffer.isView(v)) { const n = `${dir}${files.length}.bin`; files.push({ name: n, data: new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice() }); return { __view: n, t: v.constructor.name }; }
  if (Array.isArray(v)) { const o = []; for (const x of v) o.push(await packValue(x, files, dir)); return o; }
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = await packValue(x, files, dir); return o; }
  return v;
}
function unpackValue(v, get) {
  if (Array.isArray(v)) return v.map(x => unpackValue(x, get));
  if (v && typeof v === 'object') {
    if (v.__blob) return new Blob([get(v.__blob)], { type: v.type || '' });
    if (v.__buf) { const u = get(v.__buf); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }
    if (v.__view) { const u = get(v.__view), C = globalThis[v.t] || Uint8Array; return new C(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength)); }
    const o = {}; for (const [k, x] of Object.entries(v)) o[k] = unpackValue(x, get); return o;
  }
  return v;
}

// todo lo que un proyecto necesita: datos, recursos referenciados y ediciones de terreno
async function collect(app, projectId, dir = '') {
  if (projectId === app.projectId) app.saveLocal(true);
  const meta = projects.get(projectId), data = projects.load(projectId);
  if (!data) throw new Error('No se pudo leer el proyecto');
  const json = JSON.stringify(data), files = [];
  const used = assets.list().filter(a => json.includes(`"${a.id}"`));
  const list = [];
  for (const a of used) {
    const buf = await assets.buffer(a.id); if (!buf) continue;
    const file = `${dir}assets/${a.id}__${safe(a.name)}`;
    files.push({ name: file, data: buf });
    list.push({ ...a, file });
  }
  const ents = (data.scenes || [{ entities: data.entities || [] }]).flatMap(s => s.entities || []);
  const ids = new Set(ents.map(e => e.id)), maps = new Set(used.map(a => a.id));
  const tiles = await tileEntries(k => (k.startsWith('terreno|') && ids.has(k.slice(8))) || (k.startsWith('edit|') && maps.has(k.split('|')[1])));
  const tileList = [];
  for (const t of tiles) tileList.push({ k: t.k, v: await packValue(t.v, files, `${dir}datos/`) });
  const manifest = {
    format: 'nextco', version: 1, engine: app.version, generator: BRAND.product, name: meta?.name || app.projectName, created: new Date().toISOString(),
    project: `${dir}proyecto.json`, scenes: data.scenes?.length || 1, assets: list, tiles: tileList,
  };
  files.unshift({ name: `${dir}proyecto.json`, data: JSON.stringify(data) }, { name: `${dir}nextco.json`, data: JSON.stringify(manifest, null, 1) });
  return { manifest, files };
}

export async function exportPackage(app, projectId = app.projectId, log = () => {}) {
  log('Reuniendo escenas, recursos y terreno…');
  const { manifest, files } = await collect(app, projectId);
  log(`${manifest.assets.length} recurso(s) · ${manifest.tiles.length} edición(es) de terreno`);
  const blob = await writeZip(files);
  return { blob, name: `${safe(manifest.name)}.nextco`, manifest };
}

// importa un .nextco (o un .json antiguo); devuelve el id del proyecto nuevo
export async function importPackage(data, { name } = {}) {
  const bytes = data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data;
  if (bytes[0] === 0x7b) {   // "{": proyecto JSON clásico
    const json = JSON.parse(new TextDecoder().decode(bytes));
    if (!Array.isArray(json.entities) && !Array.isArray(json.scenes)) throw new Error('No es un proyecto de Nextco Engine');
    return projects.create(name || 'Proyecto importado', json);
  }
  const zip = await readZip(bytes), get = (n) => { const f = zip.get(n); if (!f) throw new Error('Falta ' + n + ' en el paquete'); return f; };
  const man = JSON.parse(u8text(get('nextco.json')));
  if (man.format !== 'nextco') throw new Error('No es un paquete .nextco');
  for (const a of man.assets || []) { const { file, ...meta } = a; if (!assets.get(a.id)) await assets.put(meta, get(file)); }
  for (const t of man.tiles || []) await tilePut(t.k, unpackValue(t.v, get));
  const proj = JSON.parse(u8text(get(man.project || 'proyecto.json')));
  return projects.create(name || man.name || 'Proyecto importado', proj);
}

// ---------------- compilado web (juego publicable) ----------------
// lee un archivo del motor: red sin caché → red normal → copia sin conexión del service worker,
// con reintentos (la red del celular a veces corta una petición suelta)
async function getFile(path) {
  let last = null;
  for (let i = 0; i < 3; i++) {
    for (const opt of [{ cache: 'no-cache' }, {}]) {
      try { const res = await fetch(path, opt); if (res.ok) return res; last = new Error(`${path}: respuesta ${res.status}`); } catch (e) { last = e; }
    }
    try { const c = await caches?.match(path, { ignoreSearch: true }); if (c) return c; } catch { /* sin caché */ }
    await new Promise((res) => setTimeout(res, 400 * (i + 1)));
  }
  const offline = navigator.onLine === false ? ' (no hay conexión: conéctate una vez para que la app guarde el motor completo)' : '';
  throw new Error(`No se pudo leer "${path}"${offline}. Detalle: ${last?.message || last}`);
}
export async function buildGame(app, projectId = app.projectId, log = () => {}) {
  const meta = projects.get(projectId), title = meta?.name || app.projectName;
  log('Empaquetando el juego…');
  const { manifest, files } = await collect(app, projectId, 'game/');
  log('Copiando el motor…');
  const r = await getFile('build-manifest.json');
  const list = (await r.json()).files;
  let n = 0;
  for (const path of list) {
    let data = new Uint8Array(await (await getFile(path)).arrayBuffer());
    if (path === 'index.html') data = new TextEncoder().encode(new TextDecoder().decode(data).replace(/<title>[^<]*<\/title>/, `<title>${title.replace(/[<&]/g, '')}</title>`));
    if (path === 'manifest.webmanifest') { const m = JSON.parse(new TextDecoder().decode(data)); Object.assign(m, { name: title, short_name: title.slice(0, 12), description: `${title} · hecho con ${BRAND.product}`, id: './?juego=' + slug(title) }); data = new TextEncoder().encode(JSON.stringify(m, null, 1)); }
    files.push({ name: path, data });
    if (++n % 10 === 0) log(`Motor: ${n}/${list.length} archivos`);
  }
  files.push({ name: 'LEEME.txt', data: `${title}\nHecho con ${BRAND.product} v${app.version} · ${BRAND.tagline}\n\nCómo publicarlo:\n- Sitio de juegos web: crea un proyecto de tipo HTML, sube este .zip completo y márcalo como juego que se juega en el navegador.\n- Cualquier hosting estático: sube el contenido tal cual.\n\nNo funciona abriendo index.html directo desde la carpeta (file://): los navegadores exigen un servidor.\nPara probarlo en el celular: Acode › abre index.html › Ejecutar.\n` });
  log('Comprimiendo…');
  const blob = await writeZip(files, { onProgress: (i, t) => { if (i % 20 === 0) log(`Comprimiendo ${i}/${t}`); } });
  return { blob, name: `${safe(title)}_web.zip`, manifest };
}

// ---------------- modo jugador: arranca un juego compilado ----------------
export async function loadBundledGame(app) {
  let man;
  try { const r = await fetch('game/nextco.json', { cache: 'no-cache' }); if (!r.ok) return false; man = await r.json(); } catch { return false; }
  if (man?.format !== 'nextco') return false;
  const boot = document.querySelector('#boot b'); if (boot) boot.textContent = man.name;
  let pid = localStorage.getItem('nextco_game_pid');
  if (localStorage.getItem('nextco_game_stamp') !== man.created || !projects.get(pid)) {
    const get = async (f) => new Uint8Array(await (await fetch(f)).arrayBuffer());
    for (const a of man.assets || []) { const { file, ...meta } = a; await assets.put(meta, await get(file)); }
    const bins = new Map();
    for (const t of man.tiles || []) { const need = []; JSON.stringify(t.v, (k, v) => { if (v && typeof v === 'object' && (v.__blob || v.__buf || v.__view)) need.push(v.__blob || v.__buf || v.__view); return v; }); for (const f of need) if (!bins.has(f)) bins.set(f, await get(f)); await tilePut(t.k, unpackValue(t.v, (f) => bins.get(f))); }
    const proj = await (await fetch(man.project)).json();
    if (pid && projects.get(pid)) projects.remove(pid);
    pid = projects.create(man.name, proj);
    localStorage.setItem('nextco_game_pid', pid); localStorage.setItem('nextco_game_stamp', man.created);
  }
  app.player = true;
  document.body.classList.add('player');
  document.title = man.name;
  await app.openProject(pid, false);
  await app.startPlay(true);
  return true;
}
