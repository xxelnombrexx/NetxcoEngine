// Superficies esculpibles y pintables:
//  · CitySurface: el terreno de un mapa OSM (de una zona o cada chunk del mapa por chunks).
//  · Terreno: objeto nuevo "Terreno" para niveles propios (campo de alturas + lienzo de pintura).
// Los cambios se guardan en el teléfono (IndexedDB) y se vuelven a aplicar al cargar.
import * as THREE from 'three';
import { packHeights, unpackHeights } from '../map/geo.js';
import { tileGet, tilePut } from '../map/tilecache.js';
import { r32Material } from '../map/retro32.js';
import { materialTile } from './brushes.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const blobOf = (canvas) => new Promise(res => canvas.toBlob(res, 'image/png'));

// guardados pendientes: si la app pasa a segundo plano (cambias de app en el teléfono) se guardan de inmediato
const PENDING = new Set();
const flushAll = () => { for (const s of [...PENDING]) { clearTimeout(s.dirtySave); PENDING.delete(s); s.save(); } };
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
window.addEventListener('pagehide', flushAll);

class SurfaceBase {
  constructor() { this.dirtySave = null; this.pending = null; }
  // bilineal en el propio campo de alturas (coordenadas locales)
  at(x, z) {
    const hf = this.hf;
    let gx = (x - hf.x0) / hf.cell, gz = (z - hf.z0) / hf.cell;
    gx = clamp(gx, 0, hf.cols - 1.001); gz = clamp(gz, 0, hf.rows - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, c = hf.cols, h = hf.h;
    return (h[j * c + i] * (1 - fx) + h[j * c + i + 1] * fx) * (1 - fz) + (h[(j + 1) * c + i] * (1 - fx) + h[(j + 1) * c + i + 1] * fx) * fz;
  }
  contains(x, z, m = 0) { const hf = this.hf; return x >= hf.x0 - m && z >= hf.z0 - m && x <= hf.x0 + (hf.cols - 1) * hf.cell + m && z <= hf.z0 + (hf.rows - 1) * hf.cell + m; }
  markDirty(rect) {
    if (rect) this.pending = this.pending ? [Math.min(this.pending[0], rect[0]), Math.min(this.pending[1], rect[1]), Math.max(this.pending[2], rect[2]), Math.max(this.pending[3], rect[3])] : rect.slice();
  }
  scheduleSave() { clearTimeout(this.dirtySave); PENDING.add(this); this.dirtySave = setTimeout(() => { PENDING.delete(this); this.save(); }, 1200); }
}

export class CitySurface extends SurfaceBase {
  constructor(city) {
    super();
    this.city = city; this.hf = city.hf; this.root = city.root; this.paint = city.paint; this.key = city.editKey || null;
    for (const ch of city.terrainChunks || []) ch.lod.traverse(o => { if (o.isMesh) o.userData.sculpt = this; });
  }
  getH(x, z) { return this.city.globalH ? this.city.globalH(x, z) : this.city.heightAt(x, z); }
  meshes() { const out = []; for (const ch of this.city.terrainChunks || []) for (const l of ch.lod.levels) out.push(l.object); return out; }
  // reconstruye la geometría de los bloques tocados (durante el trazo solo el nivel visible)
  flush(final = false) {
    const r = this.pending; if (!r) return; this.pending = null;
    const c = this.city;
    for (const ch of c.terrainChunks || []) {
      if (ch.x0 > r[2] + 2 || ch.z0 > r[3] + 2 || ch.x0 + ch.size < r[0] - 2 || ch.z0 + ch.size < r[1] - 2) continue;
      const levels = final ? [0, 1, 2] : [ch.lod.getCurrentLevel ? ch.lod.getCurrentLevel() : 0];
      for (const li of levels) {
        const mesh = ch.lod.levels[li]?.object; if (!mesh) continue;
        const g = c.chunkGeo(ch.x0, ch.z0, ch.size, c.STEPS[li]); g.translate(-ch.cx, -ch.cy, -ch.cz); g.computeBoundingSphere();
        const old = mesh.geometry; mesh.geometry = g; old.dispose();
      }
    }
  }
  async save() {
    if (!this.key) return;
    const blob = this.paint ? await blobOf(this.paint.canvas) : null;
    await tilePut(this.key, { v: 1, h: packHeights(this.hf.h), paint: blob });
  }
}

// ======================================================================
// Objeto "Terreno": campo de alturas propio, una malla y un lienzo de pintura
export const TERRAIN_DEFAULTS = { size: 128, res: 1, mat: 'pasto' };

export async function buildTerrain(d, quality = 'media') {
  const T = { ...TERRAIN_DEFAULTS, ...(d.terrain || {}) };
  const size = clamp(+T.size || 128, 16, 512), res = clamp(+T.res || 1, 0.5, 8), cols = Math.round(size / res) + 1;
  const hf = { cols, rows: cols, cell: size / (cols - 1), x0: -size / 2, z0: -size / 2, h: new Float32Array(cols * cols) };
  const key = 'terreno|' + d.id, saved = await tileGet(key);
  if (saved?.h) {
    const old = unpackHeights(saved.h), oc = saved.cols || Math.round(Math.sqrt(old.length));
    if (oc === cols) hf.h.set(old);
    else for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) {   // cambió el tamaño: re-muestrear
      const u = i / (cols - 1) * (oc - 1), v = j / (cols - 1) * (oc - 1), a = Math.floor(u), b = Math.floor(v), fu = u - a, fv = v - b;
      const g = (x, y) => old[clamp(y, 0, oc - 1) * oc + clamp(x, 0, oc - 1)];
      hf.h[j * cols + i] = (g(a, b) * (1 - fu) + g(a + 1, b) * fu) * (1 - fv) + (g(a, b + 1) * (1 - fu) + g(a + 1, b + 1) * fu) * fv;
    }
  }
  // lienzo de pintura
  const maxT = quality === 'alta' ? 2048 : quality === 'baja' ? 512 : 1024;
  const TP = clamp(Math.round(size * 6 / 256) * 256, 256, maxT), ppm = TP / size;
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = TP;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const base = () => { const pat = ctx.createPattern(materialTile(T.mat), 'repeat'); pat.setTransform(new DOMMatrix().scaleSelf(2 * ppm / 32, 2 * ppm / 32)); ctx.fillStyle = pat; ctx.fillRect(0, 0, TP, TP); };
  base();
  const orig = document.createElement('canvas'); orig.width = orig.height = TP; orig.getContext('2d').drawImage(canvas, 0, 0);
  if (saved?.paint) { try { const bmp = await createImageBitmap(saved.paint); ctx.drawImage(bmp, 0, 0, TP, TP); } catch { /* lienzo dañado */ } }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestMipmapLinearFilter; tex.flipY = false; tex.userData.owned = true;
  // malla
  const pos = new Float32Array(cols * cols * 3), nor = new Float32Array(cols * cols * 3), uv = new Float32Array(cols * cols * 2), idx = [];
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) {
    const k = j * cols + i; pos[k * 3] = hf.x0 + i * hf.cell; pos[k * 3 + 2] = hf.z0 + j * hf.cell;
    uv[k * 2] = i / (cols - 1); uv[k * 2 + 1] = j / (cols - 1);
  }
  for (let j = 0; j < cols - 1; j++) for (let i = 0; i < cols - 1; i++) { const a = j * cols + i, b = a + 1, c = a + cols, e = c + 1; idx.push(a, c, b, b, c, e); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  const mat = r32Material(new THREE.MeshLambertMaterial({ map: tex }), { detail: true });
  const mesh = new THREE.Mesh(geo, mat); mesh.name = 'Terreno';
  const root = new THREE.Group(); root.add(mesh);
  const city = { isTerrain: true, root, hf, buildings: [], cabins: [], data: { roads: [], areas: [], name: d.name }, mats: [mat] };
  const surf = new TerrainSurface(city, mesh, { canvas, ctx, tex, ppm, x0: hf.x0, z0: hf.z0, orig }, key, T.mat);
  surf.updateRows(0, cols - 1); geo.computeBoundingSphere();
  city.surface = surf;
  city.heightAt = (x, z) => surf.at(x, z);
  city.collide = new TerrainCollision(surf);
  mesh.userData.sculpt = surf;
  return city;
}

export class TerrainSurface extends SurfaceBase {
  constructor(city, mesh, paint, key) { super(); this.city = city; this.mesh = mesh; this.hf = city.hf; this.root = city.root; this.paint = paint; this.key = key; }
  getH(x, z) { return this.at(x, z); }
  meshes() { return [this.mesh]; }
  updateRows(j0, j1) {
    const hf = this.hf, c = hf.cols, g = this.mesh.geometry, P = g.attributes.position.array, N = g.attributes.normal.array, e = hf.cell;
    j0 = clamp(j0, 0, c - 1); j1 = clamp(j1, 0, c - 1);
    for (let j = j0; j <= j1; j++) for (let i = 0; i < c; i++) {
      const k = j * c + i; P[k * 3 + 1] = hf.h[k];
      const hl = hf.h[j * c + Math.max(0, i - 1)], hr = hf.h[j * c + Math.min(c - 1, i + 1)], hu = hf.h[Math.max(0, j - 1) * c + i], hd = hf.h[Math.min(c - 1, j + 1) * c + i];
      let nx = hl - hr, ny = 2 * e, nz = hu - hd; const l = Math.hypot(nx, ny, nz); N[k * 3] = nx / l; N[k * 3 + 1] = ny / l; N[k * 3 + 2] = nz / l;
    }
    const pa = g.attributes.position, na = g.attributes.normal;
    pa.clearUpdateRanges?.(); na.clearUpdateRanges?.();
    pa.addUpdateRange?.(j0 * c * 3, (j1 - j0 + 1) * c * 3); na.addUpdateRange?.(j0 * c * 3, (j1 - j0 + 1) * c * 3);
    pa.needsUpdate = true; na.needsUpdate = true;
  }
  flush(final = false) {
    const r = this.pending; if (!r) return; this.pending = null;
    const hf = this.hf, j0 = Math.floor((r[1] - hf.z0) / hf.cell) - 1, j1 = Math.ceil((r[3] - hf.z0) / hf.cell) + 1;
    this.updateRows(j0, j1);
    if (final) this.mesh.geometry.computeBoundingSphere();
  }
  async save() {
    const blob = await blobOf(this.paint.canvas);
    await tilePut(this.key, { v: 1, cols: this.hf.cols, h: packHeights(this.hf.h), paint: blob });
  }
}

// colisión del objeto Terreno (solo suelo)
export class TerrainCollision {
  constructor(surf) { this.s = surf; this.inv = new THREE.Matrix4(); this.off = new THREE.Vector3(); this._v = new THREE.Vector3(); }
  sync(group) { group.updateWorldMatrix(true, false); this.inv.copy(group.matrixWorld).invert(); this.off.setFromMatrixPosition(group.matrixWorld); }
  local(x, y, z) { return this._v.set(x, y, z).applyMatrix4(this.inv); }
  heightAt(x, z) { const l = this.local(x, 0, z); return this.s.contains(l.x, l.z) ? this.s.at(l.x, l.z) + this.off.y : -Infinity; }
  groundAt(x, z) { return this.heightAt(x, z); }
  ceilingAt() { return Infinity; }
  collide() {}
  insideBuilding() { return null; }
  blocked(a, b) {
    const d = a.distanceTo(b), n = Math.min(60, Math.ceil(d / 1.5));
    for (let i = 1; i < n; i++) { const t = i / n; if (this.heightAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t + 0.15) return true; }
    return false;
  }
}
// varias superficies a la vez (mapa + terrenos)
export class MultiCollision {
  constructor(list) { this.list = list; }
  sync() {}
  local(x, y, z) { return this.list[0].local(x, y, z); }
  heightAt(x, z) { let b = -Infinity; for (const c of this.list) b = Math.max(b, c.heightAt(x, z)); return b; }
  groundAt(x, z, r, maxTop) { let b = -Infinity; for (const c of this.list) b = Math.max(b, c.groundAt(x, z, r, maxTop)); return b; }
  ceilingAt(x, z, from) { let b = Infinity; for (const c of this.list) b = Math.min(b, c.ceilingAt(x, z, from)); return b; }
  collide(p, r, feet, h) { for (const c of this.list) c.collide(p, r, feet, h); }
  insideBuilding(x, y, z) { for (const c of this.list) { const b = c.insideBuilding(x, y, z); if (b) return b; } return null; }
  blocked(a, b) { return this.list.some(c => c.blocked(a, b)); }
}
