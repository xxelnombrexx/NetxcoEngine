// Explorador de recursos:
// árbol de carpetas · cuadrícula con miniaturas · búsqueda y filtros · vista previa · acciones
// Incluye paquetes integrados (texturas, sprites, sonidos, partículas, objetos, cielos, efectos, movimiento)
// y prefabs propios (objetos guardados con todos sus componentes).
import * as THREE from 'three';
import { h, group, btn, bar, select, fmtSize, fmtDate, stripExt } from './dom.js';
import { assets } from '../core/assets.js';
import { TYPES, MESH_TYPES, defaultData, buildObject, disposeObject, uid } from '../core/gameobject.js';
import { PROC_TEXTURES, getProcTexture, SPRITE_SOURCES, getSpriteSource } from '../core/textures.js';
import { PARTICLE_PRESETS, presetConfig } from '../core/particles.js';
import { PROC_SOUNDS, SOUND_LABELS, audio, AUDIO_DEFAULTS } from '../core/audio.js';
import { CONTROLLER_PRESETS, controllerFromPreset } from '../play/controller.js';
import { QUAD_PRESETS, quadTextureURL } from '../core/quads.js';
import { materialAlCrear } from '../core/materials.js';
import { clases, crearClase } from '../core/reutilizar.js';
import { desempacar } from './reutil.js';
import { ITEMS, CATEGORIES, itemIconURL } from '../game/items.js';

// ---------------- prefabs (guardados en el teléfono, compartidos entre proyectos) ----------------
const PF_KEY = 'nextco_prefabs', FOLD_KEY = 'nextco_folders';
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
export const prefabs = {
  list() { return readJ(PF_KEY, []); },
  save(list) { localStorage.setItem(PF_KEY, JSON.stringify(list)); },
  add(data, name, folder = 'Assets/Prefabs') { const l = this.list(); const p = { id: 'pf' + Date.now().toString(36), name, folder, data: structuredClone(data), created: Date.now() }; l.push(p); this.save(l); return p; },
  update(id, patch) { const l = this.list(); const p = l.find(x => x.id === id); if (p) Object.assign(p, patch); this.save(l); },
  remove(id) { this.save(this.list().filter(p => p.id !== id)); },
};

export const SKY_PRESETS = {
  mediodia: { label: '☀ Mediodía', sky: { mode: 'procedural', clouds: 0.35, stars: true, sun: true }, game: { dayNight: true, startHour: 12.5, weather: 'despejado' }, bg: ['#cfe4ff', '#6fa8ef'] },
  atardecer: { label: '🌇 Atardecer', sky: { mode: 'procedural', clouds: 0.5, sun: true }, game: { dayNight: true, startHour: 18, weather: 'nublado' }, bg: ['#f07a3c', '#4a2a52'] },
  noche: { label: '🌌 Noche estrellada', sky: { mode: 'procedural', clouds: 0.15, stars: true }, game: { dayNight: true, startHour: 23, weather: 'despejado' }, bg: ['#1a2050', '#04060d'] },
  tormenta: { label: '⛈ Tormenta', sky: { mode: 'procedural', clouds: 0.85 }, game: { dayNight: true, startHour: 15, weather: 'tormenta' }, bg: ['#555a66', '#2a2e36'] },
  infierno: { label: '🔥 Infierno', sky: { mode: 'degradado', top: '#200000', horizon: '#ff4a10', bottom: '#100000', clouds: 0.6, cloudColor: '#ff8040', stars: false, sun: false }, game: { dayNight: false, weather: 'niebla' }, bg: ['#ff4a10', '#200000'] },
  neblina: { label: '🌫 Neblina costera', sky: { mode: 'degradado', top: '#7a8590', horizon: '#c8ccd0', bottom: '#50555a', clouds: 0.7, cloudColor: '#e8eaec', sun: false }, game: { dayNight: false, weather: 'niebla' }, bg: ['#c8ccd0', '#7a8590'] },
  vacio: { label: '⬛ Vacío negro', sky: { mode: 'color' }, settings: { sky: '#000000' }, game: { dayNight: false, weather: 'despejado' }, bg: ['#111111', '#000000'] },
};
export const FX_PRESETS = {
  limpio: { label: '◻ Limpio', fx: { vignette: 0, scanlines: 0, grain: 0, grade: 'ninguno' } },
  retro: { label: '📺 Retro CRT', fx: { vignette: 0.45, scanlines: 0.55, grain: 0.15, grade: 'psx' } },
  terror: { label: '👁 Terror', fx: { vignette: 0.75, scanlines: 0, grain: 0.35, grade: 'noir' } },
  nocturna: { label: '🟢 Visión nocturna', fx: { vignette: 0.6, scanlines: 0.3, grain: 0.4, grade: 'nocturna' } },
  infierno: { label: '🔥 Infierno', fx: { vignette: 0.5, scanlines: 0, grain: 0.1, grade: 'infierno' } },
  portatil: { label: '🎮 Portátil', fx: { vignette: 0.2, scanlines: 0.4, grain: 0, grade: 'gameboy' } },
  calido: { label: '🌅 Cálido', fx: { vignette: 0.3, scanlines: 0, grain: 0.05, grade: 'calido' } },
};

const CLASES = 'Assets/Clases';
const firma = (d) => { let n = 0; for (const c of JSON.stringify({ ...d, logic: 0, fsm: 0 })) n = (n * 31 + c.charCodeAt(0)) | 0; return n; };   // la miniatura cambia si cambia el aspecto
const BUILTIN = {
  'Integrado/Objetos recogibles': 'item', 'Integrado/Quads': 'quad',
  'Integrado/Texturas': 'proctex', 'Integrado/Sprites': 'sprite', 'Integrado/Sonidos': 'sound', 'Integrado/Partículas': 'particle',
  'Integrado/Objetos': 'object', 'Integrado/Cielos': 'sky', 'Integrado/Efectos de pantalla': 'fx', 'Integrado/Movimiento': 'movement',
};
const KIND_ICON = { item: '◇', folder: '📁', image: '🖼', model: '🧊', audio: '♪', video: '🎬', prefab: '◈', clase: '⬡', proctex: '▦', sprite: '👾', sound: '♪', particle: '✺', object: '■', sky: '☁', fx: '◐', movement: '🏃', map: '🗺', geo: '🌐', font: '🔤', paquete: '📦', lienzo: '🎨', fuente: '🅰' };
const KIND_LABEL = { item: 'Objeto recogible', folder: 'Carpeta', image: 'Imagen', model: 'Modelo 3D', audio: 'Audio', video: 'Video', prefab: 'Prefab', clase: 'Clase', proctex: 'Textura integrada', sprite: 'Sprite integrado', sound: 'Sonido integrado', particle: 'Partículas', object: 'Objeto', sky: 'Cielo', fx: 'Efecto de pantalla', movement: 'Perfil de movimiento', map: 'Mapa (OSM)', geo: 'Mapa vectorial (OSM/KML/GeoJSON)', font: 'Fuente (para el Lienzo UI y los textos del Lienzo 2D)', paquete: 'Paquete .nextco o juego compilado (.zip)', lienzo: 'Lienzo 2D (dibujo con capas)', fuente: 'Letras dibujadas (se editan en Lienzo 2D › Fuente)' };

// ---------------- miniaturas 3D (usa el renderer principal con un render target pequeño) ----------------
class Thumbs {
  constructor(renderer) {
    this.r = renderer; this.S = 128;
    this.rt = new THREE.WebGLRenderTarget(this.S, this.S); this.rt.texture.colorSpace = THREE.SRGBColorSpace;
    this.scene = new THREE.Scene();
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6); dl.position.set(2, 3, 2); this.scene.add(dl);
    this.cam = new THREE.PerspectiveCamera(35, 1, 0.01, 1000);
    this.buf = new Uint8Array(this.S * this.S * 4);
    this.canvas = document.createElement('canvas'); this.canvas.width = this.canvas.height = this.S;
    this.ctx = this.canvas.getContext('2d');
    this.cache = new Map();
  }
  render(obj, angle = 0.7, out = null) {
    const pivot = new THREE.Group(); pivot.add(obj); this.scene.add(pivot);
    pivot.rotation.y = angle; pivot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    const c = box.isEmpty() ? new THREE.Vector3() : box.getCenter(new THREE.Vector3()), size = box.isEmpty() ? 1 : Math.max(0.2, box.getSize(new THREE.Vector3()).length());
    this.cam.position.set(c.x + size * 0.7, c.y + size * 0.55, c.z + size * 0.9); this.cam.lookAt(c); this.cam.updateMatrixWorld();
    const r = this.r, prev = r.getRenderTarget(), pc = r.getClearColor(new THREE.Color()), pa = r.getClearAlpha();
    r.setRenderTarget(this.rt); r.setClearColor(0xd8d8d8, 1); r.clear(); r.render(this.scene, this.cam);
    r.readRenderTargetPixels(this.rt, 0, 0, this.S, this.S, this.buf);
    r.setRenderTarget(prev); r.setClearColor(pc, pa);
    this.scene.remove(pivot); pivot.remove(obj);
    const img = this.ctx.createImageData(this.S, this.S), row = this.S * 4;
    for (let y = 0; y < this.S; y++) img.data.set(this.buf.subarray((this.S - 1 - y) * row, (this.S - y) * row), y * row);
    (out || this.ctx).putImageData(img, 0, 0);
    return this.canvas;
  }
  async url(key, make) {
    if (this.cache.has(key)) return this.cache.get(key);
    const pr = (async () => { const o = await make(); if (!o) return null; this.render(o); const u = this.canvas.toDataURL(); disposeLater(o); return u; })();
    this.cache.set(key, pr); pr.catch(() => this.cache.delete(key));
    return pr;
  }
}
function disposeLater(o) { if (o.userData?.entity) disposeObject(o); }

export class ResourceBrowser {
  constructor(ui) {
    this.ui = ui; this.app = ui.app;
    this.path = 'Assets'; this.sel = null; this.filter = 'todo'; this.q = ''; this.size = 76;
    this.thumbs = new Thumbs(this.app.engine.renderer);
    this.spin = null; this.lastTap = { id: null, t: 0 };
  }

  // ---------- datos ----------
  userFolders() {
    const set = new Set(['Assets', 'Assets/Prefabs', ...readJ(FOLD_KEY, [])]);
    if (clases().length) set.add(CLASES);
    for (const a of assets.list()) set.add(a.folder || 'Assets');
    for (const p of prefabs.list()) set.add(p.folder || 'Assets/Prefabs');
    for (const f of [...set]) { const parts = f.split('/'); for (let i = 1; i < parts.length; i++) set.add(parts.slice(0, i).join('/')); }
    return [...set].sort();
  }
  addFolder(path) { const l = readJ(FOLD_KEY, []); if (!l.includes(path)) { l.push(path); localStorage.setItem(FOLD_KEY, JSON.stringify(l)); } }
  async removeFolder(path) {
    if (path === 'Assets' || path === 'Assets/Prefabs' || path === CLASES) return this.ui.toast('Esta carpeta no se puede borrar');
    const parent = path.split('/').slice(0, -1).join('/') || 'Assets';
    for (const a of assets.list()) if ((a.folder || 'Assets').startsWith(path)) await assets.update(a.id, { folder: parent });
    for (const p of prefabs.list()) if ((p.folder || '').startsWith(path)) prefabs.update(p.id, { folder: parent });
    localStorage.setItem(FOLD_KEY, JSON.stringify(readJ(FOLD_KEY, []).filter(f => !f.startsWith(path))));
    this.path = parent;
  }

  items() {
    const path = this.path, q = this.q.toLowerCase();
    let out = [];
    const kind = BUILTIN[path];
    if (kind === 'item') out = Object.entries(ITEMS).map(([k, x]) => ({ id: 'it:' + k, kind, name: x.name, data: k }));
    else if (kind === 'quad') out = Object.entries(QUAD_PRESETS).map(([k, x]) => ({ id: 'q:' + k, kind, name: x.name, data: k }));
    else if (kind === 'proctex') out = PROC_TEXTURES.map(n => ({ id: 'tx:' + n, kind, name: n, data: n }));
    else if (kind === 'sprite') out = SPRITE_SOURCES.map(n => ({ id: 'sp:' + n, kind, name: n, data: n }));
    else if (kind === 'sound') out = PROC_SOUNDS.map(n => ({ id: 'snd:' + n, kind, name: SOUND_LABELS[n] || n, data: n }));
    else if (kind === 'particle') out = Object.entries(PARTICLE_PRESETS).map(([k, p]) => ({ id: 'pt:' + k, kind, name: p.label, data: k }));
    else if (kind === 'object') out = Object.entries(TYPES).filter(([k]) => !['modelo', 'sprite', 'video', 'mapa'].includes(k)).map(([k, t]) => ({ id: 'ob:' + k, kind, name: t.label, data: k }));
    else if (kind === 'sky') out = Object.entries(SKY_PRESETS).map(([k, p]) => ({ id: 'sky:' + k, kind, name: p.label, data: k }));
    else if (kind === 'fx') out = Object.entries(FX_PRESETS).map(([k, p]) => ({ id: 'fx:' + k, kind, name: p.label, data: k }));
    else if (kind === 'movement') out = Object.entries(CONTROLLER_PRESETS).map(([k, p]) => ({ id: 'mv:' + k, kind, name: p.label, data: k }));
    else if (path === 'Integrado') out = Object.keys(BUILTIN).map(f => ({ id: 'dir:' + f, kind: 'folder', name: f.split('/').pop(), data: f }));
    else {
      const subs = this.userFolders().filter(f => f.startsWith(path + '/') && !f.slice(path.length + 1).includes('/'));
      out = subs.map(f => ({ id: 'dir:' + f, kind: 'folder', name: f.split('/').pop(), data: f }));
      for (const a of assets.list()) if ((a.folder || 'Assets') === path) out.push({ id: 'as:' + a.id, kind: a.kind, name: a.name, data: a, user: true });
      if (path === CLASES) for (const c of clases()) out.push({ id: 'cl:' + c.id, kind: 'clase', name: c.n, data: { id: c.id, data: c.d, clase: c } });
      for (const p of prefabs.list()) if ((p.folder || 'Assets/Prefabs') === path) out.push({ id: 'pf:' + p.id, kind: 'prefab', name: p.name, data: p, user: true });
    }
    // búsqueda: busca en TODO (carpetas propias e integradas)
    if (q) {
      const all = [];
      const save = this.path;
      for (const f of [...this.userFolders(), ...Object.keys(BUILTIN)]) { this.path = f; this.q = ''; all.push(...this.items().filter(i => i.kind !== 'folder')); }
      this.path = save; this.q = q;
      const seen = new Set();
      out = all.filter(i => i.name.toLowerCase().includes(q) && !seen.has(i.id) && seen.add(i.id));
    }
    const F = { objeto: ['item'], imagen: ['image', 'proctex', 'sprite', 'quad'], modelo: ['model', 'object'], audio: ['audio', 'sound'], video: ['video'], prefab: ['prefab', 'clase'], efecto: ['particle', 'fx', 'sky'] }[this.filter];
    if (F) out = out.filter(i => i.kind === 'folder' || F.includes(i.kind));
    return out;
  }

  // ---------- render ----------
  render(body) {
    this.stopSpin();
    const ui = this.ui, isBuiltin = this.path.startsWith('Integrado');
    const search = h('input', { type: 'search', placeholder: 'Buscar en todos los recursos', value: this.q, style: 'flex:1' });
    search.addEventListener('input', () => { this.q = search.value; clearTimeout(this._qt); this._qt = setTimeout(() => this.refresh(true), 200); });
    const crumbs = h('div', { class: 'crumbs' });
    const parts = this.path.split('/');
    parts.forEach((p, i) => { crumbs.append(h('button', { class: 'crumb', onclick: () => this.go(parts.slice(0, i + 1).join('/')) }, p)); if (i < parts.length - 1) crumbs.append(h('span', {}, '▸')); });
    body.append(
      h('div', { class: 'brow-tools' },
        btn('▲', () => this.go(parts.length > 1 ? parts.slice(0, -1).join('/') : this.path), 'mini'),
        crumbs),
      h('div', { class: 'brow-tools' }, search,
        select([{ value: 'todo', label: 'Todo' }, { value: 'imagen', label: 'Imágenes' }, { value: 'modelo', label: 'Modelos' }, { value: 'audio', label: 'Audio' }, { value: 'video', label: 'Video' }, { value: 'prefab', label: 'Prefabs' }, { value: 'objeto', label: 'Recogibles' }, { value: 'efecto', label: 'Efectos' }], this.filter, (v) => { this.filter = v; this.refresh(true); }),
        h('input', { type: 'range', min: 52, max: 120, step: 4, value: this.size, style: 'max-width:70px', oninput: (e) => { this.size = +e.target.value; body.querySelector('.brow-grid')?.style.setProperty('--tile', this.size + 'px'); } })),
      ...(isBuiltin ? [] : [bar(
        btn('Importar aquí…', () => { ui.importFolder = this.path; ui.fileInput.value = ''; ui.fileInput.click(); }, 'blue'),
        btn('Nueva carpeta', () => { const n = prompt('Nombre de la carpeta'); if (n?.trim()) { this.addFolder(this.path + '/' + n.trim().replace(/\//g, '-')); this.refresh(); } }),
        this.path !== 'Assets' && this.path !== 'Assets/Prefabs' && this.path !== CLASES ? btn('Borrar carpeta', async () => { if (confirm('¿Borrar esta carpeta? Su contenido pasa a la carpeta superior.')) { await this.removeFolder(this.path); this.refresh(); } }) : null)]));

    // árbol + cuadrícula
    const tree = h('div', { class: 'brow-tree' });
    const node = (path, depth, icon) => h('div', { class: 'tnode' + (this.path === path ? ' sel' : ''), style: `padding-left:${4 + depth * 10}px`, onclick: () => this.go(path) }, `${icon} ${path.split('/').pop()}`);
    for (const f of this.userFolders()) tree.append(node(f, f.split('/').length - 1, f.endsWith('Prefabs') ? '◈' : f === CLASES ? '⬡' : '📁'));
    tree.append(node('Integrado', 0, '📦'));
    for (const f of Object.keys(BUILTIN)) tree.append(node(f, 1, '▫'));
    const grid = h('div', { class: 'brow-grid', style: `--tile:${this.size}px` });
    const items = this.items();
    for (const it of items) grid.append(this.tile(it));
    if (!items.length) grid.append(h('p', { class: 'dim' }, this.q ? 'Sin resultados.' : 'Carpeta vacía. Usa "Importar aquí…".'));
    body.append(h('div', { class: 'brow' }, tree, grid));
    // vista previa
    const sel = items.find(i => i.id === this.sel?.id) || (this.sel && this.q ? this.sel : null);
    if (sel) body.append(this.preview(sel));
    body.append(h('div', { class: 'gf' }, 'Toca para ver detalles · toca dos veces para colocar en la escena. Al elegir "Colocar", toca el lugar de la escena donde quieres el objeto.'));
  }
  refresh() { if (this.ui.current === 'assets') this.ui.refresh(); }
  go(path) { this.path = path; this.sel = null; this.q = ''; this.ui.refresh(true); }

  tile(it) {
    const th = h('div', { class: 'tthumb' });
    this.fillThumb(th, it);
    return h('div', {
      class: 'tile2' + (this.sel?.id === it.id ? ' sel' : ''),
      onclick: () => {
        if (it.kind === 'folder') return this.go(it.data);
        const now = performance.now(), dbl = this.lastTap.id === it.id && now - this.lastTap.t < 380;
        this.lastTap = { id: it.id, t: now };
        if (dbl) return this.defaultAction(it);
        this.sel = it; this.ui.refresh();
      },
    }, th, h('small', {}, it.name));
  }
  fillThumb(el, it) {
    const img = (src) => { el.replaceChildren(h('img', { src })); };
    const glyph = (g, bg) => { el.replaceChildren(h('span', { class: 'tglyph', style: bg ? `background:${bg}` : '' }, g)); };
    glyph(KIND_ICON[it.kind] || '?');
    switch (it.kind) {
      case 'image': assets.url(it.data.id).then(u => u && img(u)); break;
      case 'item': img(itemIconURL(it.data)); break;
      case 'quad': img(quadTextureURL(it.data)); break;
      case 'proctex': img(getProcTexture(it.data).image.toDataURL()); break;
      case 'sprite': { const s = getSpriteSource(it.data); if (s) img(s.tex.image.toDataURL()); break; }
      case 'particle': { const p = PARTICLE_PRESETS[it.data]; glyph(p.label.split(' ')[0], `linear-gradient(135deg,${p.color1},${p.color2})`); break; }
      case 'sky': { const p = SKY_PRESETS[it.data]; glyph(p.label.split(' ')[0], `linear-gradient(${p.bg[0]},${p.bg[1]})`); break; }
      case 'object': glyph(TYPES[it.data].icon); break;
      case 'fx': glyph(FX_PRESETS[it.data].label.split(' ')[0]); break;
      case 'model': this.thumbs.url('m:' + it.data.id, async () => (await assets.model(it.data.id))?.scene).then(u => u && img(u)).catch(() => {}); break;
      case 'clase': this.thumbs.url('c:' + it.data.id + ':' + firma(it.data.data), () => buildObject(structuredClone(it.data.data))).then(u => u && img(u)).catch(() => {}); break;
      case 'prefab': this.thumbs.url('p:' + it.data.id + ':' + it.data.created, () => buildObject(structuredClone(it.data.data))).then(u => u && img(u)).catch(() => {}); break;
    }
  }

  // ---------- vista previa y acciones ----------
  preview(it) {
    const big = h('div', { class: 'pv-thumb' });
    if (it.kind === 'model' || it.kind === 'prefab' || it.kind === 'clase') {
      const cv = h('canvas', { width: 128, height: 128 });
      big.append(cv);
      this.startSpin(cv, it);
    } else this.fillThumb(big, it);
    const info = [KIND_LABEL[it.kind]];
    if (it.kind === 'item') { const x = ITEMS[it.data]; info.push(CATEGORIES[x.cat].label, x.desc); }
    if (it.kind === 'clase') { const c = it.data.clase, p = clases().find(x => x.id === c.padre), n = this.app.reutil.cuantas(c.id); if (p) info.push(`nace de «${p.n}»`); info.push(n === 1 ? '1 copia' : n + ' copias'); }
    if (it.user && it.data.size) info.push(fmtSize(it.data.size));
    if (it.user && it.data.created) info.push(fmtDate(it.data.created));
    if (it.user) info.push(it.data.folder || 'Assets');
    const acts = this.actions(it).map(([label, fn, cls]) => btn(label, fn, 'mini ' + (cls || '')));
    return group('Vista previa', h('div', { class: 'pv' }, big, h('div', { class: 'pv-info' }, h('b', {}, it.name), h('small', {}, info.join(' · ')), h('div', { class: 'acts' }, ...acts))));
  }
  startSpin(cv, it) {
    const ctx = cv.getContext('2d');
    let obj = null, ang = 0.4, alive = true;
    (async () => {
      obj = it.kind === 'model' ? (await assets.model(it.data.id))?.scene : await buildObject(structuredClone(it.data.data));
      if (!obj || !alive) return;
      const tick = () => { if (!alive || !cv.isConnected) { stop(); return; } ang += 0.12; this.thumbs.render(obj, ang, ctx); };
      tick(); this.spin.timer = setInterval(tick, 90);
    })();
    const stop = () => { alive = false; clearInterval(this.spin?.timer); if (obj?.userData?.entity) disposeObject(obj); };
    this.spin = { stop, timer: null };
  }
  stopSpin() { this.spin?.stop(); this.spin = null; }

  selected() { const g = this.app.objects.get(this.app.selected); return g ? g.userData.entity : null; }
  place(label, make) { this.ui.place(label, async (pt) => { const d = make(); d.pos[0] = pt.x; d.pos[2] = pt.z; d.pos[1] += pt.y; await this.app.addEntity(d, { select: true }); }); }

  actions(it) {
    const app = this.app, ui = this.ui, A = [];
    const sel = this.selected();
    const toSel = (label, ok, fn) => A.push([label, () => { const d = this.selected(); if (!d || !ok(d)) return ui.toast('Selecciona primero un objeto compatible'); fn(d); app.updateEntity(d.id, { rebuild: true }); ui.toast('Aplicado a ' + d.name); }]);
    switch (it.kind) {
      case 'geo':
        A.push(['🗺 Importar como mapa', () => { const S = ui.mapState(); S.importId = it.data.id; ui.open('mapa'); }, 'blue']);
        break;
      case 'map':
        A.push(['＋ Usar este mapa', async () => {
          const ex = [...app.objects.values()].find(o => o.userData.entity.type === 'mapa');
          if (ex) { ex.userData.entity.map.asset = it.data.id; await app.updateEntity(ex.userData.entity.id, { rebuild: true }); app.select(ex.userData.entity.id); }
          else await app.addEntity(defaultData('mapa', { name: stripExt(stripExt(it.name)), map: { asset: it.data.id, far: true, fill: true, cables: true, trees: true, lod: 1, bld: {}, over: {} } }), { select: true });
          ui.toast('Mapa colocado');
        }, 'blue']);
        break;
      case 'image':
        A.push(['🗺 Usar como mapa', () => { const S = ui.mapState(); S.importId = it.data.id; ui.open('mapa'); }]);
        A.push(['＋ Quad', () => this.place(it.name, () => defaultData('quad', { name: stripExt(it.name), texture: 'img:' + it.data.id, scl: [2, 2, 1], quad: { billboard: 'ninguno', cutout: 0.4, unlit: false } })), 'blue']);
        A.push(['＋ Sprite', () => this.place(it.name, () => defaultData('sprite', { asset: it.data.id, name: stripExt(it.name), sprite: { proc: '', cols: 1, rows: 1, frames: 1, fps: 8, loop: true, billboard: 'vertical' } })), 'blue']);
        A.push(['Enemigo', () => this.place(it.name, () => defaultData('enemigo', { asset: it.data.id, name: stripExt(it.name), sprite: { proc: '', cols: 1, rows: 1, frames: 1, fps: 8, loop: true, billboard: 'vertical' } }))]);
        A.push(['NPC', () => this.place(it.name, () => defaultData('npc', { asset: it.data.id, name: stripExt(it.name), sprite: { proc: '', cols: 1, rows: 1, frames: 1, fps: 8, loop: true, billboard: 'vertical' } }))]);
        toSel('Textura a selección', d => MESH_TYPES.includes(d.type), d => { d.texture = 'img:' + it.data.id; });
        A.push(['Cielo 360°', () => { app.settings.skybox.mode = 'imagen'; app.settings.skybox.image = it.data.id; app.applySettings(); app.changed(); ui.toast('Cielo actualizado'); }]);
        break;
      case 'model': A.push(['＋ Colocar', () => this.addModel(it.data), 'blue']); break;
      case 'audio':
        A.push(['▶ Probar', () => audio.play('asset:' + it.data.id, { volume: 0.9 })]);
        A.push(['＋ Fuente 3D', () => this.place(it.name, () => defaultData('vacio', { name: stripExt(it.name), tag: 'Audio', audio: { ...AUDIO_DEFAULTS, src: 'asset:' + it.data.id } })), 'blue']);
        A.push(['Música', () => { app.settings.audio.musicTrack = 'asset:' + it.data.id; app.changed(); ui.toast('Música del proyecto'); }]);
        break;
      case 'lienzo':
        A.push(['✎ Abrir en Lienzo 2D', async () => { const L = app.lienzo2d; if (L.sucio && L.doc) await L.guardar(true); await L.abrir(it.data.id); L.modo = 'dibujo'; await ui.ws.go('dibujo'); L.render(); L.encajar(); }, 'blue']);
        break;
      case 'fuente':
        A.push(['✎ Editar letras', async () => { const L = app.lienzo2d; if (L.fSucio && L.fuente) await L.guardarFuente(true); L.fuente = JSON.parse(new TextDecoder().decode(await assets.buffer(it.data.id))); L.fuenteId = it.data.id; L.fUndo = []; L.fSucio = false; await ui.ws.go('dibujo'); L.modo = 'fuente'; L.render(); }, 'blue']);
        break;
      case 'video': A.push(['＋ Pantalla', () => this.place(it.name, () => defaultData('video', { asset: it.data.id, name: stripExt(it.name) })), 'blue']); break;
      case 'prefab': A.push(['＋ Colocar', () => this.placePrefab(it.data), 'blue'], ['⬡ Convertir en clase', () => {
        const d = structuredClone(it.data.data), dep = d.dep; delete d.dep; desempacar(d, dep); materialAlCrear(d);
        const c = crearClase(d, it.name); app.changed(); this.path = CLASES; this.sel = null; ui.refresh(); ui.toast(`Clase «${c.n}» creada en este proyecto`);
      }]); break;
      case 'clase': {
        const c = it.data.clase, R = app.reutil, fin = () => { this.sel = null; ui.refresh(); };
        A.push(['＋ Colocar', () => R.colocar(c), 'blue'], ['✎ Editar', () => R.abrir(c)],
          ['Nueva a partir de esta', () => { const n = prompt(`Nombre de la clase que nace de «${c.n}»`, ''); if (!n?.trim()) return; crearClase(c.d, n.trim(), c.id); app.changed(); fin(); }],
          ['Renombrar', () => { R.renombrar(c); fin(); }], ['Borrar', () => { R.borrar(c); fin(); }, 'red']);
        break;
      }
      case 'proctex':
        toSel('Aplicar a selección', d => MESH_TYPES.includes(d.type), d => { d.texture = it.data; });
        A.push(['＋ Cubo con textura', () => this.place(it.name, () => defaultData('cubo', { texture: it.data, name: 'Cubo ' + it.data }))]);
        break;
      case 'sprite':
        A.push(['＋ Sprite', () => this.place(it.name, () => defaultData('sprite', { name: it.name, sprite: { proc: it.data, cols: 1, rows: 1, frames: 1, fps: 8, loop: true, billboard: 'vertical' } })), 'blue']);
        toSel('Usar en selección', d => ['sprite', 'enemigo'].includes(d.type), d => { d.asset = ''; d.sprite = { ...(d.sprite || {}), proc: it.data }; });
        break;
      case 'sound':
        A.push(['▶ Probar', () => audio.play('proc:' + it.data)]);
        A.push(['＋ Fuente 3D', () => this.place(it.name, () => defaultData('vacio', { name: it.name, tag: 'Audio', audio: { ...AUDIO_DEFAULTS, src: 'proc:' + it.data } })), 'blue']);
        toSel('Asignar a selección', () => true, d => { d.audio = { ...AUDIO_DEFAULTS, ...(d.audio || {}), src: 'proc:' + it.data }; });
        break;
      case 'particle':
        A.push(['＋ Emisor', () => this.place(it.name, () => defaultData('particulas', { name: it.name.replace(/^\S+\s/, ''), particles: presetConfig(it.data) })), 'blue']);
        toSel('Aplicar a selección', () => true, d => { d.particles = presetConfig(it.data); });
        break;
      case 'object': A.push(['＋ Colocar', () => this.place(it.name, () => defaultData(it.data)), 'blue']); break;
      case 'item': A.push(['＋ Colocar', () => this.place(it.name, () => defaultData('objeto', { name: it.name, item: { id: it.data, qty: 1 } })), 'blue']); break;
      case 'quad': { const qp = QUAD_PRESETS[it.data]; A.push(['＋ Colocar quad', () => this.place(it.name, () => defaultData('quad', { name: qp.name, texture: 'q:' + it.data, scl: [qp.w, qp.h, 1], quad: { billboard: qp.bb, cutout: 0.5, unlit: false } })), 'blue']); break; }
      case 'sky': A.push(['Aplicar cielo', () => {
        const p = SKY_PRESETS[it.data], s = app.settings;
        Object.assign(s.skybox, p.sky); Object.assign(s.game, p.game); if (p.settings) Object.assign(s, p.settings);
        app.applySettings(); app.changed(); ui.toast('Cielo: ' + p.label);
      }, 'blue']); break;
      case 'fx': A.push(['Aplicar efecto', () => { Object.assign(app.settings.fx, FX_PRESETS[it.data].fx); app.changed(); ui.toast('Efecto ' + FX_PRESETS[it.data].label + ' (se ve al jugar)'); }, 'blue']); break;
      case 'movement': A.push(['Aplicar al Spawn', () => {
        const sp = [...app.objects.values()].find(g => g.userData.entity.type === 'spawn');
        if (!sp) return ui.toast('No hay Spawn en la escena');
        sp.userData.entity.player = controllerFromPreset(it.data); app.updateEntity(sp.userData.entity.id); ui.toast('Movimiento: ' + CONTROLLER_PRESETS[it.data].label);
      }, 'blue']); break;
    }
    if (it.user && it.kind !== 'prefab') {
      A.push(['⬇ Descargar', async () => {
        const buf = await assets.buffer(it.data.id); if (!buf) return;
        const { deliverFile } = await import('./exporter.js');
        const r = await deliverFile(new Blob([buf], { type: it.data.mime || 'application/octet-stream' }), it.name);
        ui.toast(r === 'compartido' ? 'Compartido' : r === 'cancelado' ? 'Cancelado' : 'Descargando ' + it.name);
      }]);
    }
    if (it.user) {
      A.push(['Renombrar', async () => {
        const n = prompt('Nuevo nombre', it.name); if (!n?.trim()) return;
        if (it.kind === 'prefab') prefabs.update(it.data.id, { name: n.trim() }); else await assets.update(it.data.id, { name: n.trim() });
        this.sel = null; ui.refresh();
      }]);
      A.push(['Mover a…', (e) => ui.openMenu('mover', e.currentTarget, this.userFolders().map(f => ({
        label: f, check: f === (it.data.folder || 'Assets'),
        fn: async () => { if (it.kind === 'prefab') prefabs.update(it.data.id, { folder: f }); else await assets.update(it.data.id, { folder: f }); this.sel = null; ui.refresh(); },
      })))]);
      A.push(['Borrar', async () => {
        if (!confirm(`¿Borrar "${it.name}"?`)) return;
        if (it.kind === 'prefab') prefabs.remove(it.data.id); else await assets.remove(it.data.id);
        this.sel = null; ui.refresh();
      }, 'red']);
    }
    return A;
  }
  defaultAction(it) { const a = this.actions(it)[0]; a?.[1]({ currentTarget: null }); }

  async addModel(a) {
    let s = 1;
    try {
      const m = await assets.model(a.id);
      const size = new THREE.Box3().setFromObject(m.scene).getSize(new THREE.Vector3());
      const max = Math.max(size.x, size.y, size.z);
      if (max > 0 && (max > 12 || max < 0.25)) s = Math.round((2 / max) * 1000) / 1000;
    } catch (e) { return this.ui.toast('No se pudo leer el modelo: ' + e.message); }
    this.place(a.name, () => defaultData('modelo', { asset: a.id, name: stripExt(a.name), scl: [s, s, s], solid: true }));
  }
  placePrefab(p) {
    this.ui.place(p.name, async (pt) => {
      const d = structuredClone(p.data), dep = d.dep; delete d.dep; d.id = uid(); desempacar(d, dep);
      const dy = d.pos[1] - (p.data.baseY ?? 0);
      d.pos = [pt.x, pt.y + dy, pt.z];
      await this.app.addEntity(d, { select: true });
    });
  }
}
