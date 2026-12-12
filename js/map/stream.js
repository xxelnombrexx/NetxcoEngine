// Carga del mapa por CHUNKS alrededor del jugador (o del punto que miras en el editor).
//  · Prioridad: primero lo más cercano y lo que tienes al frente. Detrás se carga a menor distancia
//    y se libera antes: esa memoria queda para objetos jugables.
//  · Una descarga a la vez (respetuoso con OpenStreetMap) y caché permanente en el teléfono.
//  · La construcción se reparte en franjas de ~8 ms para no trabar el juego.
//  · Una máscara le dice al relieve lejano y a las casas lejanas dónde ya hay geometría real.
import * as THREE from 'three';
import { TILE, tileRect, tileOf, mapKey, downloadTile, syntheticTile } from './geo.js';
import { buildCity, buildFarFill, buildSea, HeightField, CITY_CFG, pointInPoly } from './city.js';
import { tileGet, tilePut } from './tilecache.js';

export const STREAMERS = new Set();
export const STREAM_DEFAULTS = { radius: 1.5, back: 0.9, items: 6 };
const RAD_BY_Q = { baja: 0.85, media: 1, alta: 1.3 };

export class MapStreamer {
  constructor(meta, opts = {}) {
    this.isStreamer = true;
    this.meta = meta; this.opts = { ...STREAM_DEFAULTS, ...opts };
    this.key = mapKey(meta);
    this.root = new THREE.Group(); this.root.name = 'Mapa por chunks';
    this.tiles = new Map(); this.busy = false; this.offlineUntil = 0; this.lastPick = 0;
    this.far = meta.far ? new HeightField(meta.far) : null;
    const farW = this.far ? this.far.w : 6000, N = 2 * Math.ceil(farW / 2 / TILE) + 1;
    this.N = N; this.maskData = new Uint8Array(N * N);
    const mt = new THREE.DataTexture(this.maskData, N, N, THREE.RedFormat, THREE.UnsignedByteType);
    mt.magFilter = mt.minFilter = THREE.NearestFilter; mt.needsUpdate = true;
    this.mask = { tex: { value: mt }, origin: { value: new THREE.Vector2(-N * TILE / 2, -N * TILE / 2) }, size: { value: N * TILE } };
    this.collide = new StreamCollision(this);
    this.hf = { inside: (x, z, m = 0) => { const t = this.tileAt(x, z); return !!t && x >= t.rect[0] + m && x <= t.rect[2] - m && z >= t.rect[1] + m && z <= t.rect[3] - m; } };
    this.onReady = null; this.onUnload = null; this.onStatus = null;
    this._bcache = null; this.water = null; this.focus = new THREE.Vector3(); this.fwd = new THREE.Vector2(0, -1);
    STREAMERS.add(this);
  }
  async init() {
    if (this.far) { const ff = await buildFarFill(this.far, { fill: this.opts.fill !== false, mask: this.mask }); this.root.add(ff.group); }
    if (this.opts.sea !== false) { const sea = buildSea(); this.root.add(sea.mesh); this.water = sea.tex; }
    return this;
  }
  // ---------- consultas de mundo (coordenadas locales del mapa) ----------
  tileAt(x, z) { const [tx, tz] = tileOf(x, z), t = this.tiles.get(tx + ',' + tz); return t?.state === 'ready' ? t : null; }
  heightAt(x, z) { const t = this.tileAt(x, z); return t ? t.city.hf.at(x, z) : this.far ? this.far.at(x, z) : 0; }
  readyTiles() { return [...this.tiles.values()].filter(t => t.state === 'ready'); }
  get buildings() { return this._bcache || (this._bcache = this.readyTiles().flatMap(t => t.city.buildings)); }
  get cabins() { return this.readyTiles().flatMap(t => t.city.cabins); }
  get data() {
    const ts = this.readyTiles();
    return { name: this.meta.name, source: this.meta.source, size: Math.round(Math.sqrt(ts.length) * TILE) || TILE, center: this.meta.center, roads: ts.flatMap(t => t.city.data.roads || []), areas: ts.flatMap(t => t.city.data.areas || []) };
  }
  stats() {
    let ready = 0, loading = 0, err = 0; for (const t of this.tiles.values()) { if (t.state === 'ready') ready++; else if (t.state === 'error') err++; else loading++; }
    return { ready, loading, err, buildings: this.buildings.length };
  }
  setMask(t, on) {
    const half = (this.N - 1) / 2, i = t.tx + half, j = t.tz + half;
    if (i < 0 || j < 0 || i >= this.N || j >= this.N) return;
    this.maskData[j * this.N + i] = on ? 255 : 0; this.mask.tex.value.needsUpdate = true;
  }
  // ---------- ciclo ----------
  // focus: posición local; fwd: dirección horizontal de la mirada (x,z)
  update(dt, focus, fwd) {
    if (focus) this.focus.copy(focus);
    if (fwd && fwd.lengthSq() > 1e-6) this.fwd.copy(fwd).normalize();
    if (this.water) { this.water.offset.x += dt * 0.004; this.water.offset.y += dt * 0.0025; }
    this.lastPick -= dt; if (this.lastPick > 0) return;
    this.lastPick = 0.35;
    const qf = RAD_BY_Q[CITY_CFG.quality] || 1, Rf = this.opts.radius * qf, Rb = Math.min(Rf, this.opts.back * qf);
    const f = this.focus, [cx, cz] = tileOf(f.x, f.z), span = Math.ceil(Rf) + 1;
    const want = [];
    for (let tz = cz - span; tz <= cz + span; tz++) for (let tx = cx - span; tx <= cx + span; tx++) {
      const r = tileRect(tx, tz);
      const dx = Math.max(r[0] - f.x, 0, f.x - r[2]), dz = Math.max(r[1] - f.z, 0, f.z - r[3]), dist = Math.hypot(dx, dz) / TILE;
      const mx = (r[0] + r[2]) / 2 - f.x, mz = (r[1] + r[3]) / 2 - f.z, ml = Math.hypot(mx, mz) || 1;
      const front = (mx * this.fwd.x + mz * this.fwd.y) / ml;    // -1 detrás … 1 al frente
      const lim = front > -0.15 ? Rf : Rb;
      want.push({ tx, tz, dist, front, lim, prio: dist - front * 0.45 });
    }
    // liberar lo lejano (con margen para no cargar/descargar en el borde)
    for (const t of [...this.tiles.values()]) {
      const w = want.find(o => o.tx === t.tx && o.tz === t.tz);
      if (!w || w.dist > w.lim + 0.6) this.unload(t);
    }
    if (this.busy || performance.now() < this.offlineUntil) return;
    const next = want.filter(o => o.dist <= o.lim && !this.tiles.has(o.tx + ',' + o.tz)).sort((a, b) => a.prio - b.prio)[0];
    if (next) this.load(next.tx, next.tz);
  }
  async load(tx, tz) {
    const k = tx + ',' + tz, t = { tx, tz, key: k, rect: tileRect(tx, tz), state: 'loading', city: null, seed: (tx * 73856093 ^ tz * 19349663) >>> 0 };
    this.tiles.set(k, t); this.busy = true;
    try {
      const ck = this.key + '|' + k;
      let data = await tileGet(ck);
      if (!data) {
        this.onStatus?.(`Descargando chunk ${k}…`);
        data = this.meta.source === 'sintetico' ? syntheticTile(this.meta, tx, tz) : await downloadTile(this.meta, tx, tz);
        await tilePut(ck, data);
      }
      if (this.tiles.get(k) !== t) return;   // se descartó mientras llegaba
      t.state = 'building';
      const editKey = 'edit|' + this.key + '|' + k, edit = await tileGet(editKey);
      const city = await buildCity(data, { ...this.opts, tile: true, rect: t.rect, chunk: 120, steps: [2, 4, 8], bchunk: 240, sea: false, far: false, fill: false, seed: t.seed, edit, editKey });
      city.globalH = (x, z) => this.heightAt(x, z);   // el pincel lee alturas cruzando chunks
      if (this.tiles.get(k) !== t) { disposeTree(city.root); return; }
      t.city = city; t.state = 'ready';
      this.root.add(city.root); city.collide.sync(this.root);
      this.setMask(t, true); this._bcache = null;
      this.onStatus?.(`Chunk ${k} listo (${city.buildings.length} edificios)`);
      this.onReady?.(t);
    } catch (e) {
      console.warn('chunk', k, e);
      t.state = 'error'; this.onStatus?.(`Chunk ${k}: ${e.message}`);
      this.offlineUntil = performance.now() + 15000;      // sin conexión: reintentar más tarde
      setTimeout(() => { if (this.tiles.get(k) === t) this.tiles.delete(k); }, 15000);
    } finally { this.busy = false; }
  }
  unload(t) {
    if (t.state === 'loading' || t.state === 'building') { this.tiles.delete(t.key); return; }
    this.tiles.delete(t.key);
    if (t.city) { this.onUnload?.(t); this.root.remove(t.city.root); disposeTree(t.city.root); this.setMask(t, false); this._bcache = null; }
  }
  // reconstruye el chunk que contiene (x,z) (tras editar un edificio)
  reloadAt(x, z) {
    const [tx, tz] = tileOf(x, z), t = this.tiles.get(tx + ',' + tz);
    if (t) this.unload(t);
    this.lastPick = 0; this.offlineUntil = 0;
  }
  // carga en bloque (para generar el mapa y en la primera apertura)
  async preload(radius = 1, focus = new THREE.Vector3(), onStep = () => {}) {
    const [cx, cz] = tileOf(focus.x, focus.z), r = Math.ceil(radius), list = [];
    for (let tz = cz - r; tz <= cz + r; tz++) for (let tx = cx - r; tx <= cx + r; tx++) list.push([tx, tz, Math.hypot(tx - cx, tz - cz)]);
    list.sort((a, b) => a[2] - b[2]);
    let i = 0;
    for (const [tx, tz] of list) {
      onStep(`Chunk ${tx},${tz} (${++i}/${list.length})…`);
      while (this.busy) await new Promise(res => setTimeout(res, 50));
      if (!this.tiles.has(tx + ',' + tz)) await this.load(tx, tz);
      if (this.tiles.get(tx + ',' + tz)?.state === 'error') throw new Error('No se pudo cargar el chunk ' + tx + ',' + tz + ' (¿sin conexión?)');
    }
  }
  dispose() {
    for (const t of [...this.tiles.values()]) this.unload(t);
    STREAMERS.delete(this);
  }
}

function disposeTree(o) {
  o.traverse(c => {
    c.geometry?.dispose();
    const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : [];
    for (const m of ms) { if (m.map?.userData.owned) m.map.dispose(); if (!m.userData.shared) m.dispose(); }
  });
}

// colisiones: reparte cada consulta al chunk que corresponde; fuera de los chunks, el relieve lejano
export class StreamCollision {
  constructor(st) { this.st = st; this.inv = new THREE.Matrix4(); this.mat = new THREE.Matrix4(); this.off = new THREE.Vector3(); this._v = new THREE.Vector3(); }
  sync(group) {
    group.updateWorldMatrix(true, false);
    this.mat.copy(group.matrixWorld); this.inv.copy(group.matrixWorld).invert(); this.off.setFromMatrixPosition(group.matrixWorld);
    for (const t of this.st.readyTiles()) t.city.collide.sync(group);
  }
  local(x, y, z) { return this._v.set(x, y, z).applyMatrix4(this.inv); }
  tileW(x, z) { const l = this.local(x, 0, z); return this.st.tileAt(l.x, l.z); }
  heightAt(x, z) { const l = this.local(x, 0, z); return this.st.heightAt(l.x, l.z) + this.off.y; }
  insideBuilding(x, y, z) { const t = this.tileW(x, z); return t ? t.city.collide.insideBuilding(x, y, z) : null; }
  collide(p, r, feet, h) {
    const l = this.local(p.x, 0, p.z), seen = new Set();
    for (const [dx, dz] of [[0, 0], [r + 0.5, 0], [-r - 0.5, 0], [0, r + 0.5], [0, -r - 0.5]]) {
      const t = this.st.tileAt(l.x + dx, l.z + dz); if (!t || seen.has(t)) continue; seen.add(t);
      t.city.collide.collide(p, r, feet, h);
    }
  }
  groundAt(x, z, r, maxTop) { const t = this.tileW(x, z); return t ? t.city.collide.groundAt(x, z, r, maxTop) : this.heightAt(x, z); }
  ceilingAt(x, z, from) { const t = this.tileW(x, z); return t ? t.city.collide.ceilingAt(x, z, from) : Infinity; }
  blocked(a, b) {
    const d = a.distanceTo(b), n = Math.min(80, Math.ceil(d / 1.5));
    for (let i = 1; i < n; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t, z = a.z + (b.z - a.z) * t;
      if (this.heightAt(x, z) > y + 0.15) return true;
      if (this.insideBuilding(x, y, z)) return true;
    }
    return false;
  }
}

// llamado cada cuadro desde main: focusW = punto del mundo a seguir, fwdW = dirección de la cámara
const _l = new THREE.Vector3(), _f = new THREE.Vector2();
export function tickStreamers(dt, focusW, fwdW) {
  for (const s of STREAMERS) {
    if (!s.root.parent) { if (s._attached) s.dispose(); continue; }
    s._attached = true;
    _l.copy(focusW); s.root.worldToLocal(_l);
    _f.set(fwdW.x, fwdW.z);
    s.update(dt, _l, _f);
  }
}
export { pointInPoly };
