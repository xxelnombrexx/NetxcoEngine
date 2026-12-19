// Biblioteca de assets persistente (IndexedDB) + cargadores de modelos, imágenes y videos
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const DB_NAME = 'nextco_assets', STORE = 'assets';
const MIME = { glb: 'model/gltf-binary', gltf: 'model/gltf+json', obj: 'text/plain', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav', m4a: 'audio/mp4', mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', json: 'application/json', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2' };

function p(req) { return new Promise((res, rej) => { req.onsuccess = () => res(req.result); req.onerror = () => rej(req.error); }); }
function extOf(name) { const m = /\.([a-z0-9]+)$/i.exec(name || ''); return m ? m[1].toLowerCase() : ''; }

export function kindOf(file) {
  const ext = extOf(file.name), t = file.type || '';
  if (/\.mapa\.json$/i.test(file.name || '')) return 'map';
  if (/\.lienzo$/i.test(file.name || '')) return 'lienzo';    // documento de dibujo con capas (v3.15)
  if (/\.fuente$/i.test(file.name || '')) return 'fuente';    // letras dibujadas (se exporta también como .ttf)
  if (['osm', 'kml', 'kmz', 'geojson'].includes(ext)) return 'geo';
  if (['ttf', 'otf', 'woff', 'woff2'].includes(ext) || t.startsWith('font/')) return 'font';
  if (['nextco', 'zip'].includes(ext)) return 'paquete';
  if (['glb', 'gltf', 'obj'].includes(ext)) return 'model';
  if (t.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)) return 'image';
  if (t.startsWith('audio/') || ['mp3', 'ogg', 'wav', 'm4a', 'aac', 'flac', 'oga'].includes(ext)) return 'audio';
  if (t.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) return 'video';
  return null;
}

class AssetLibrary {
  constructor() {
    this.db = null;
    this.meta = new Map();      // id -> {id,name,kind,ext,type,size,created}
    this.urls = new Map();      // id -> blob URL
    this.textures = new Map();  // id -> Promise<Texture>
    this.models = new Map();    // id -> Promise<{scene,animations}>
    this.listeners = new Set();
  }

  async init() {
    if (this.db) return;
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
    this.db = await p(req);
    const all = await p(this._store('readonly').getAll());
    for (const rec of all) this.meta.set(rec.id, this._strip(rec));
  }
  _store(mode) { return this.db.transaction(STORE, mode).objectStore(STORE); }
  _strip(rec) { const { data, ...m } = rec; return m; }
  _emit() { for (const fn of this.listeners) fn(); }
  onChange(fn) { this.listeners.add(fn); }

  list(kind) { return [...this.meta.values()].filter(a => !kind || a.kind === kind).sort((a, b) => a.created - b.created); }
  get(id) { return this.meta.get(id) || null; }

  // cambia nombre o carpeta de un asset (se guarda en IndexedDB)
  async update(id, patch) {
    const rec = await p(this._store('readonly').get(id)); if (!rec) return;
    Object.assign(rec, patch);
    await p(this._store('readwrite').put(rec));
    this.meta.set(id, this._strip(rec));
    this._emit();
  }

  async add(file, folder = 'Assets') {
    if (!this.db) throw new Error('Base de datos de assets no disponible');
    const kind = kindOf(file);
    if (!kind) throw new Error('Formato no soportado: ' + file.name);
    const ext = extOf(file.name);
    const rec = {
      id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: file.name, kind, ext, type: file.type || MIME[ext] || '', size: file.size, created: Date.now(), folder,
      data: await file.arrayBuffer(),
    };
    await p(this._store('readwrite').put(rec));
    this.meta.set(rec.id, this._strip(rec));
    this._emit();
    return this.meta.get(rec.id);
  }

  // guarda un recurso con su id original (paquetes .nextco y juegos compilados)
  async put(meta, data) {
    if (!this.db) throw new Error('Base de datos de assets no disponible');
    const rec = { ...meta, data: data instanceof ArrayBuffer ? data : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) };
    await p(this._store('readwrite').put(rec));
    if (this.urls.has(rec.id)) { URL.revokeObjectURL(this.urls.get(rec.id)); this.urls.delete(rec.id); }
    this.textures.delete(rec.id); this.models.delete(rec.id);
    this.meta.set(rec.id, this._strip(rec)); this._emit();
    return this.meta.get(rec.id);
  }
  async remove(id) {
    await p(this._store('readwrite').delete(id));
    this.meta.delete(id);
    if (this.urls.has(id)) { URL.revokeObjectURL(this.urls.get(id)); this.urls.delete(id); }
    this.textures.delete(id); this.models.delete(id);
    this._emit();
  }

  async buffer(id) {
    const rec = await p(this._store('readonly').get(id));
    return rec ? rec.data : null;
  }

  async url(id) {
    if (this.urls.has(id)) return this.urls.get(id);
    const m = this.get(id); if (!m) return null;
    const buf = await this.buffer(id); if (!buf) return null;
    const u = URL.createObjectURL(new Blob([buf], { type: m.type || MIME[m.ext] || '' }));
    this.urls.set(id, u);
    return u;
  }

  texture(id) {
    if (!this.textures.has(id)) {
      const pr = (async () => {
        const u = await this.url(id);
        if (!u) return null;
        const t = await new THREE.TextureLoader().loadAsync(u);
        t.colorSpace = THREE.SRGBColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.userData.aspect = t.image ? t.image.width / t.image.height : 1;
        return t;
      })();
      pr.catch(() => this.textures.delete(id));
      this.textures.set(id, pr);
    }
    return this.textures.get(id);
  }

  async _loadModel(id) {
    const m = this.get(id); if (!m) return null;
    const buf = await this.buffer(id); if (!buf) return null;
    if (m.ext === 'obj') {
      return { scene: new OBJLoader().parse(new TextDecoder().decode(buf)), animations: [] };
    }
    const gltf = await new Promise((res, rej) => new GLTFLoader().parse(buf, '', res, rej));
    return { scene: gltf.scene, animations: gltf.animations || [] };
  }

  // Devuelve una COPIA independiente del modelo (soporta modelos con esqueleto)
  async model(id) {
    if (!this.models.has(id)) {
      const pr = this._loadModel(id);
      pr.catch(() => this.models.delete(id));
      this.models.set(id, pr);
    }
    const m = await this.models.get(id);
    if (!m) return null;
    return { scene: SkeletonUtils.clone(m.scene), animations: m.animations };
  }

  async video(id) {
    const u = await this.url(id);
    if (!u) return null;
    const v = document.createElement('video');
    v.src = u; v.loop = true; v.muted = true; v.playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto';
    await new Promise((res) => {
      if (v.readyState >= 1) return res();
      v.addEventListener('loadedmetadata', res, { once: true });
      v.addEventListener('error', res, { once: true });
      setTimeout(res, 4000);
    });
    return v;
  }
}

export const assets = new AssetLibrary();
