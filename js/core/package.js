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
// nombres antiguos del motor que pudieran quedar escritos en textos del proyecto
export const cleanText = (s) => s.replace(/Doo[m] ?Editor/gi, 'Nextco Engine').replace(/\bID ENGIN[E] ?3D\b/gi, 'Nextco Engine');

async function collect(app, projectId, dir = '') {
  if (projectId === app.projectId) app.saveLocal(true);
  const meta = projects.get(projectId), data = projects.load(projectId);
  if (!data) throw new Error('No se pudo leer el proyecto');
  if (dir === 'game/') delete data.apk;   // la firma del APK nunca viaja dentro del juego
  const json = JSON.stringify(data), files = [];
  // los mapas de los materiales y los quads guardan el recurso como "img:<id>", y las fuentes de
  // audio como "asset:<id>": se busca el id suelto para no dejar fuera ninguna textura ni sonido
  const used = assets.list().filter(a => json.includes(a.id));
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
  files.unshift({ name: `${dir}proyecto.json`, data: cleanText(JSON.stringify(data)) }, { name: `${dir}nextco.json`, data: JSON.stringify(manifest, null, 1) });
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
  const proj = JSON.parse(cleanText(u8text(get(man.project || 'proyecto.json'))));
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
// archivos de un juego listo para publicar: el motor (build-manifest.json) + game/ con el proyecto
export async function gameFiles(app, projectId = app.projectId, log = () => {}, { withGame = true, title } = {}) {
  const meta = projects.get(projectId);
  title = title || meta?.name || app.projectName;
  let files = [], manifest = null;
  if (withGame) { log('Empaquetando el juego…'); ({ manifest, files } = await collect(app, projectId, 'game/')); }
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
  if (!withGame) files.push({ name: 'build-manifest.json', data: new Uint8Array(await (await getFile('build-manifest.json')).arrayBuffer()) });
  return { files, manifest, title };
}

export async function buildGame(app, projectId = app.projectId, log = () => {}) {
  const { files, manifest, title } = await gameFiles(app, projectId, log);
  files.push({ name: 'LEEME.txt', data: `${title}\nHecho con ${BRAND.product} v${app.version} · ${BRAND.tagline}\n\nCómo publicarlo:\n- Sitio de juegos web: crea un proyecto de tipo HTML, sube este .zip completo y márcalo como juego que se juega en el navegador.\n- Cualquier hosting estático: sube el contenido tal cual.\n\nNo funciona abriendo index.html directo desde la carpeta (file://): los navegadores exigen un servidor.\nPara probarlo en el celular: Acode › abre index.html › Ejecutar.\n` });
  log('Comprimiendo…');
  const blob = await writeZip(files, { onProgress: (i, t) => { if (i % 20 === 0) log(`Comprimiendo ${i}/${t}`); } });
  return { blob, name: `${safe(title)}_web.zip`, manifest };
}

// ---------------- APK de Android (sin servidores: se arma y se firma aquí mismo) ----------------
export async function loadApkTemplate() {
  const [a, j] = await Promise.all([getFile('apk/plantilla.apk').catch(() => null), getFile('apk/plantilla.json').catch(() => null)]);
  if (!a || !j) throw new Error('Falta la plantilla Android (apk/plantilla.apk). Se compila sola en GitHub: actualiza Nextco desde la app instalada o extrae el zip más reciente.');
  return { apk: new Uint8Array(await a.arrayBuffer()), json: await j.json() };
}

/**
 * opts: { editor: bool (Nextco completo en vez del juego), title, package, orientation, icon (Blob PNG), key }
 * Devuelve { blob, name, info }
 */
export async function buildApkFor(app, projectId, opts, log = () => {}) {
  const { buildApk, ORIENTATION } = await import('./apk.js');
  const tpl = await loadApkTemplate();
  const { files, title } = await gameFiles(app, projectId, log, { withGame: !opts.editor, title: opts.title });
  const icons = opts.icon ? await iconSizes(opts.icon, tpl.json.icons.map(i => i.size)) : {};
  if (opts.editor) files.push({ name: 'apk/plantilla.apk', data: tpl.apk }, { name: 'apk/plantilla.json', data: JSON.stringify(tpl.json) });   // el editor instalado también compila APKs
  const r = await buildApk(tpl.apk, tpl.json, files, {
    package: opts.package, label: opts.title || title, versionCode: opts.versionCode, versionName: opts.versionName,
    orientation: ORIENTATION[opts.orientation] ?? ORIENTATION.horizontal, key: opts.key, icons, editor: !!opts.editor,
  }, log);
  return { blob: new Blob([r.data], { type: 'application/vnd.android.package-archive' }), name: `${safe(opts.title || title)}.apk`, info: r.info };
}

// ícono cuadrado en cada tamaño que pide la plantilla
async function iconSizes(src, sizes) {
  const img = await createImageBitmap(src), out = {};
  for (const s of new Set(sizes)) {
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(s, s) : Object.assign(document.createElement('canvas'), { width: s, height: s });
    const g = c.getContext('2d'), k = Math.max(s / img.width, s / img.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (s - img.width * k) / 2, (s - img.height * k) / 2, img.width * k, img.height * k);
    out[s] = c.convertToBlob ? await c.convertToBlob({ type: 'image/png' }) : await new Promise(r => c.toBlob(r, 'image/png'));
  }
  return out;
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
