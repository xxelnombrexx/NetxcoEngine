// Generador de ciudad a partir de un paquete de mapa (OSM o de prueba) + técnicas de optimización:
//  · Terreno en bloques de 64 m con 3 niveles de detalle (LOD) y faldones que tapan las grietas.
//  · Edificios fusionados por bloques de 128 m (2 draw calls) con versión lejana en caja.
//  · Relieve lejano de ~6 km en una sola malla + miles de casas instanciadas (1 draw call): el anfiteatro de cerros.
//  · Calles, plazas, sombras de contacto y escaleras pintadas en una textura (cero geometría extra).
//  · Ventanas que se encienden de noche y textura de detalle cercana en el shader.
//  · Colisiones con cuadrícula espacial (solo se revisan los edificios cercanos).
import * as THREE from 'three';
import { unpackHeights } from './geo.js';
import { r32Material, R32 } from './retro32.js';
import { CitySurface } from '../world/surface.js';

export const CITY_CFG = { quality: 'media' };
export const MAP_DEFAULTS = { far: true, fill: true, cables: true, trees: true, lod: 1 };
// ajustes de los edificios generados (editables en el Inspector del mapa)
export const BLD_DEFAULTS = { tex: 32, floorH: 2.9, hMul: 1, hillMin: 2, hillMax: 3, planMin: 3, planMax: 6, plan: 12, palette: 'valpo', calamina: 0.5, gable: 0.75, tanks: 0.5, lights: 0.45, lodDist: 170 };
export const PALETTES = {
  valpo: { name: 'Valparaíso (colores)', walls: null },
  pastel: { name: 'Pastel', walls: ['#f6d6d6', '#f6eac2', '#cde7d8', '#cfe3f3', '#e3d5f0', '#f9e0c7', '#e8f0c9'] },
  ladrillo: { name: 'Ladrillo y tierra', walls: ['#9c4a35', '#b5654a', '#8a3b2b', '#c47a56', '#a8603f', '#d0a07a', '#7a4a3a'] },
  gris: { name: 'Gris industrial', walls: ['#8a8d91', '#a3a6aa', '#6e7175', '#b8b2a7', '#9a958c', '#7d8287'] },
  blanco: { name: 'Blanco y crema', walls: ['#f4f1ea', '#ece4d0', '#f7f3e3', '#e9e2d0', '#ffffff', '#ddd6c6'] },
};
export const bldKey = (cx, cz) => Math.round(cx) + ',' + Math.round(cz);
const Q = { baja: { tex: 512, fill: 1200, lod: 0.7 }, media: { tex: 1024, fill: 2600, lod: 1 }, alta: { tex: 2048, fill: 4800, lod: 1.5 } };
export const WALLS = ['#e2574c', '#f2c14e', '#4d8fd6', '#57b8a5', '#f08a4b', '#b65c8f', '#9cc65b', '#ece4d0', '#8a7fb5', '#d9d0c1', '#6fb0c9', '#e9a3a8', '#f4e6b5', '#c94f4f'];
const ROOFS = ['#6b3b2e', '#7a7a78', '#5a2f2b', '#8a5a3a', '#4c4f55', '#8c3a2e'];
const FLOOR = 2.9, MODULE = 3, STEP = 0.45;
export const CITIES = new Set();

// ---------------- campo de alturas ----------------
export class HeightField {
  constructor(g) { Object.assign(this, { cols: g.cols, rows: g.rows, cell: g.cell, x0: g.x0, z0: g.z0 }); this.h = typeof g.h === 'string' ? unpackHeights(g.h) : g.h; this.w = (g.cols - 1) * g.cell; this.d = (g.rows - 1) * g.cell; }
  inside(x, z, m = 0) { return x >= this.x0 + m && z >= this.z0 + m && x <= this.x0 + this.w - m && z <= this.z0 + this.d - m; }
  at(x, z) {
    let gx = (x - this.x0) / this.cell, gz = (z - this.z0) / this.cell;
    gx = Math.max(0, Math.min(this.cols - 1.001, gx)); gz = Math.max(0, Math.min(this.rows - 1.001, gz));
    const i = Math.floor(gx), j = Math.floor(gz), fx = gx - i, fz = gz - j, c = this.cols, h = this.h;
    const a = h[j * c + i], b = h[j * c + i + 1], d = h[(j + 1) * c + i], e = h[(j + 1) * c + i + 1];
    return (a * (1 - fx) + b * fx) * (1 - fz) + (d * (1 - fx) + e * fx) * fz;
  }
  slope(x, z, e = 2) { return Math.hypot(this.at(x + e, z) - this.at(x - e, z), this.at(x, z + e) - this.at(x, z - e)) / (2 * e); }
}
const hashN = (n) => { n = Math.sin(n * 127.1 + 311.7) * 43758.5453; return n - Math.floor(n); };
const rng = (seed) => { let s = (seed * 9301 + 49297) % 233280 || 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };

// ---------------- texturas procedurales ----------------
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { nearest = true, repeat = false, flipY = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.flipY = flipY;
  t.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.userData.owned = true;
  return t;
}
// módulo de fachada 32×32 = 3 m × 2,9 m (un piso con su ventana). Alfa 0.5 marca la ventana (se enciende de noche).
function facadeTexture(kind, res = 32) {
  const R = res, u = R / 32, c = canvas(R), x = c.getContext('2d'), r = rng((kind === 'calamina' ? 3 : 9) + R);
  const img = x.createImageData(R, R), d = img.data;
  for (let j = 0; j < R; j++) for (let i = 0; i < R; i++) {
    let v = 222 + r() * 22 - 11;
    if (kind === 'calamina') {
      const ph = (i / u) % 4;   // ondas de la calamina con sombreado suave en alta resolución
      v = R > 32 ? 214 + Math.cos(ph / 4 * Math.PI * 2) * 24 + r() * 8 : (ph < 2 ? 236 : 196) + r() * 10;
      if (j > R - 4 * u) v -= 22;
      if (R >= 64 && r() < 0.004) v -= 50;                    // óxido
    } else if (R >= 64) {
      v += Math.sin(i * 0.9 / u) * Math.cos(j * 0.7 / u) * 3;   // estuco
      if (r() < 0.003) v -= 30;
    }
    if (j < 2 * u) v -= 40;                                    // cornisa / línea de losa
    if (R >= 64 && j >= 2 * u && j < 2.6 * u) v += 18;
    const k = (j * R + i) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  if (R >= 64 && kind !== 'calamina') {                        // manchas de humedad bajo el alféizar
    const g2 = x.createLinearGradient(0, 26 * u, 0, 32 * u); g2.addColorStop(0, 'rgba(60,50,40,.18)'); g2.addColorStop(1, 'rgba(60,50,40,0)');
    x.fillStyle = g2; x.fillRect(10 * u, 26 * u, 12 * u, 6 * u);
  }
  x.fillStyle = '#f4f4f4'; x.fillRect(9 * u, 7 * u, 14 * u, 17 * u);                // marco
  const gr = x.createLinearGradient(0, 8 * u, 0, 23 * u); gr.addColorStop(0, 'rgba(70,86,104,0.5)'); gr.addColorStop(1, 'rgba(30,36,46,0.5)');
  x.clearRect(10 * u, 8 * u, 12 * u, 15 * u); x.fillStyle = gr; x.fillRect(10 * u, 8 * u, 12 * u, 15 * u);   // vidrio (alfa 0.5 = ventana)
  if (R >= 64) {   // cortina a un lado (se reemplaza el área para mantener alfa 0.5)
    const cw = Math.round(4 * u), cc = ['rgba(200,80,70,0.5)', 'rgba(230,200,120,0.5)', 'rgba(110,150,190,0.5)'][Math.floor(r() * 3)];
    x.clearRect(17 * u, 8 * u, cw, 15 * u); x.fillStyle = cc; x.fillRect(17 * u, 8 * u, cw, 15 * u);
  }
  x.clearRect(11 * u, 9 * u, 3 * u, 6 * u); x.fillStyle = 'rgba(160,180,200,0.5)'; x.fillRect(11 * u, 9 * u, 3 * u, 6 * u);
  x.fillStyle = '#ffffff'; x.fillRect(15 * u, 8 * u, 2 * u, 15 * u);                 // parteluz (opaco)
  if (R >= 64) { x.fillRect(10 * u, 14.5 * u, 12 * u, Math.max(1, u)); }            // travesaño
  x.fillStyle = '#9a9a9a'; x.fillRect(8 * u, 24 * u, 16 * u, 2 * u);                 // alféizar
  if (R >= 64) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(8 * u, 26 * u, 16 * u, u); x.fillStyle = 'rgba(255,255,255,.5)'; x.fillRect(9 * u, 7 * u, 14 * u, Math.max(1, u * 0.5)); }
  return tex(c, { repeat: true, flipY: false });
}
function waterTexture() {
  const c = canvas(64), x = c.getContext('2d'), r = rng(5);
  x.fillStyle = '#21506b'; x.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 160; k++) { x.fillStyle = r() < 0.5 ? '#2d6684' : '#1a4058'; x.fillRect(Math.floor(r() * 64), Math.floor(r() * 64), 2 + Math.floor(r() * 5), 1); }
  for (let k = 0; k < 18; k++) { x.fillStyle = '#5e98b4'; x.fillRect(Math.floor(r() * 64), Math.floor(r() * 64), 3, 1); }
  return tex(c, { repeat: true });
}
function treeTexture() {
  const c = canvas(32, 48), x = c.getContext('2d'), r = rng(11);
  x.fillStyle = '#5a3d26'; x.fillRect(14, 28, 4, 20);
  for (let k = 0; k < 90; k++) {
    const a = r() * Math.PI * 2, rad = r() * 13;
    x.fillStyle = ['#3e6b2f', '#4f7d36', '#2f5426', '#66903f'][Math.floor(r() * 4)];
    x.fillRect(Math.round(16 + Math.cos(a) * rad - 2), Math.round(17 + Math.sin(a) * rad * 0.9 - 2), 4, 4);
  }
  return tex(c);
}

// ---------------- constructor de geometría (no indexada, normales planas) ----------------
class Builder {
  constructor(colors = true) { this.p = []; this.n = []; this.u = []; this.c = colors ? [] : null; }
  tri(a, b, c, ua, ub, uc, col, want) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) { [b, c] = [c, b]; [ub, uc] = [uc, ub]; nx = -nx; ny = -ny; nz = -nz; }
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    for (const [v, t] of [[a, ua], [b, ub], [c, uc]]) {
      this.p.push(v[0], v[1], v[2]); this.n.push(nx, ny, nz); this.u.push(t[0], t[1]);
      if (this.c) this.c.push(col.r, col.g, col.b);
    }
  }
  quad(a, b, c, d, ua, ub, uc, ud, col, want) { this.tri(a, b, c, ua, ub, uc, col, want); this.tri(a, c, d, ua, uc, ud, col, want); }
  geometry() {
    if (!this.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
    if (this.c) g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere();
    return g;
  }
}

// ---------------- polígonos ----------------
function cleanPoly(pts) {
  const out = [];
  for (const p of pts) { const q = out[out.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.3) out.push([p[0], p[1]]); }
  if (out.length > 2 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 0.3) out.pop();
  if (out.length < 3) return null;
  let a = 0; for (let i = 0; i < out.length; i++) { const p = out[i], q = out[(i + 1) % out.length]; a += p[0] * q[1] - q[0] * p[1]; }
  if (Math.abs(a / 2) < 6) return null;
  if (a < 0) out.reverse();   // área positiva: normal exterior = (dz, -dx)
  return out;
}
function pointInPoly(x, z, P) {
  let inside = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], zi = P[i + 1], xj = P[j], zj = P[j + 1];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// ======================================================================
export async function buildCity(data, opts = {}, onStep = () => {}) {
  const o = { ...MAP_DEFAULTS, ...opts }, q = Q[CITY_CFG.quality] || Q.media;
  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  // el trabajo se reparte en franjas de ~8 ms para no trabar el juego mientras llegan chunks nuevos
  let lastY = performance.now();
  const slice = async () => { if (performance.now() - lastY > (o.budget || 8)) { await yieldUI(); lastY = performance.now(); } };
  const rect = o.rect || null, inRect = (x, z) => !rect || (x >= rect[0] && x < rect[2] && z >= rect[1] && z < rect[3]);
  const CHUNK = o.chunk || 64, STEPS = o.steps || [2, 4, 8], BCH = o.bchunk || 128;
  const root = new THREE.Group(); root.name = 'Ciudad';
  const hf = new HeightField(data.grid), far = data.far && o.far ? new HeightField(data.far) : null;
  if (o.edit?.h) { const eh = unpackHeights(o.edit.h); if (eh.length === hf.h.length) hf.h.set(eh); }   // terreno esculpido guardado
  const heightAt = (x, z) => hf.inside(x, z) || !far ? hf.at(x, z) : far.at(x, z);
  const city = { root, hf, far, heightAt, data, buildings: [], lamps: null, cabins: [], water: null, mats: [], lodFactor: o.lod * q.lod };

  // ---- materiales compartidos ----
  const B0 = { ...BLD_DEFAULTS, ...(o.bld || {}) }, over = o.over || {};
  const { conc, mBConc, mBCal } = sharedMats(+B0.tex || 32);
  R32.lit.value = B0.lights;
  const PAL = PALETTES[B0.palette]?.walls || WALLS;

  // ---- 1. textura del terreno: suelo + áreas + calles + sombras ----
  onStep('Pintando el terreno…'); await yieldUI();
  const T = o.tile ? Math.max(256, q.tex / 2) : q.tex, W = hf.w, ppm = T / W;
  const tc = canvas(T), ctx = tc.getContext('2d');
  {
    const img = ctx.createImageData(T, T), d = img.data;
    for (let j = 0; j < T; j++) { if ((j & 15) === 0) await slice(); for (let i = 0; i < T; i++) {
      const x = hf.x0 + (i + 0.5) / ppm, z = hf.z0 + (j + 0.5) / ppm, h = hf.at(x, z);
      const k = (j * T + i) * 4, n = hashN(i * 7.13 + j * 3.71) * 18 - 9;
      let r, g, b;
      if (h < 0.5) { r = 66; g = 88; b = 96; }
      else if (h < 2.6) { r = 176; g = 164; b = 128; }
      else {
        const sl = Math.min(1.2, hf.slope(x, z, 3));
        r = 118 + sl * 12; g = 120 - sl * 22; b = 72 + sl * 18;
        if (sl > 0.75) { r = 112; g = 102; b = 94; }
      }
      d[k] = r + n; d[k + 1] = g + n; d[k + 2] = b + n; d[k + 3] = 255;
    } }
    ctx.putImageData(img, 0, 0);
  }
  const P = (p) => [(p[0] - hf.x0) * ppm, (p[1] - hf.z0) * ppm];
  if (data.ground?.url) {   // mapa importado desde una imagen: su suelo se pinta tal cual
    const gimg = new Image(); gimg.src = data.ground.url;
    await new Promise(res => { gimg.onload = res; gimg.onerror = res; });
    const G = data.ground; ctx.imageSmoothingEnabled = G.mode === 'satelital';
    if (gimg.naturalWidth) ctx.drawImage(gimg, (G.x0 - hf.x0) * ppm, (G.z0 - hf.z0) * ppm, G.w * ppm, G.h * ppm);
  }
  const path = (pts, close = false) => { ctx.beginPath(); pts.forEach((p, i) => { const [x, y] = P(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); if (close) ctx.closePath(); };
  for (const a of data.areas || []) {
    path(a.pts, true);
    ctx.fillStyle = a.kind === 'plaza' ? '#9b968c' : a.kind === 'bosque' ? '#3f5f33' : '#5f7e43'; ctx.fill();
    if (a.kind === 'plaza') { ctx.strokeStyle = 'rgba(70,64,58,.5)'; ctx.lineWidth = Math.max(1, ppm * 0.4); ctx.stroke(); }
  }
  const RW = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, living_street: 5, service: 4, pedestrian: 5, footway: 2.4, path: 2, cycleway: 2.4, steps: 3, track: 3, rail: 3 };
  const roads = (data.roads || []).filter(r => r.pts.length > 1);
  const isCar = (k) => ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'].includes(k);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const r of roads) if (isCar(r.kind)) { path(r.pts); ctx.strokeStyle = '#a19c92'; ctx.lineWidth = ((r.w || RW[r.kind] || 5) + 3) * ppm; ctx.stroke(); }
  for (const r of roads) {
    const w = (r.w || RW[r.kind] || 3) * ppm; path(r.pts);
    if (isCar(r.kind)) { ctx.strokeStyle = r.kind === 'living_street' ? '#6e655c' : '#48484c'; ctx.lineWidth = w; ctx.stroke(); }
    else if (r.kind === 'steps') { ctx.strokeStyle = '#a89d8c'; ctx.lineWidth = w; ctx.stroke(); ctx.setLineDash([Math.max(1, ppm * 0.25), Math.max(1, ppm * 0.3)]); ctx.strokeStyle = '#6d6358'; ctx.stroke(); ctx.setLineDash([]); }
    else if (r.kind === 'rail') { ctx.strokeStyle = '#5b5148'; ctx.lineWidth = w; ctx.stroke(); }
    else { ctx.strokeStyle = '#8d8276'; ctx.lineWidth = w; ctx.stroke(); }
  }
  for (const r of roads) if (['primary', 'secondary', 'trunk'].includes(r.kind)) { path(r.pts); ctx.setLineDash([3 * ppm, 3 * ppm]); ctx.strokeStyle = '#d9c46a'; ctx.lineWidth = Math.max(1, 0.25 * ppm); ctx.stroke(); ctx.setLineDash([]); }
  // edificios: limpia polígonos y pinta sombras de contacto (oclusión ambiental falsa)
  const blds = [];
  const br = rng(42);
  for (const b of data.buildings || []) {
    const pts = cleanPoly(b.pts); if (!pts) continue;
    let mx = 0, mz = 0; for (const p of pts) { mx += p[0]; mz += p[1]; }
    if (over[bldKey(mx / pts.length, mz / pts.length)]?.hide) continue;
    blds.push({ src: b, pts });
  }
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.55)'; ctx.shadowBlur = 3 * ppm; ctx.shadowOffsetX = 1.2 * ppm; ctx.shadowOffsetY = 1.6 * ppm; ctx.fillStyle = '#34302c';
  for (const b of blds) { path(b.pts, true); ctx.fill(); }
  ctx.restore();
  // copia del suelo original (pincel "borrar pintura") y pintura guardada encima
  const origCanvas = canvas(T); origCanvas.getContext('2d').drawImage(tc, 0, 0);
  if (o.edit?.paint) { try { const bmp = await createImageBitmap(o.edit.paint); ctx.drawImage(bmp, 0, 0, T, T); } catch { /* lienzo dañado */ } }
  const terrainTex = tex(tc, { flipY: false });
  const mTerrain = r32Material(new THREE.MeshLambertMaterial({ map: terrainTex }), { detail: true });
  city.mats.push(mTerrain);

  // ---- 2. terreno cercano: bloques con LOD y faldones ----
  onStep('Creando el terreno por bloques…'); await yieldUI();
  const CH = CHUNK, nCx = Math.ceil(W / CH - 0.01), nCz = Math.ceil(hf.d / CH - 0.01);
  const lodF = city.lodFactor;
  const chunkGeo = (x0, z0, size, step) => {
    const n = Math.max(1, Math.round(size / step)), pos = [], nor = [], uv = [], idx = [];
    const vert = (x, z, y) => {
      const e = 1.5, nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), l = Math.hypot(nx, 2 * e, nz);
      pos.push(x, y, z); nor.push(nx / l, 2 * e / l, nz / l); uv.push((x - hf.x0) / W, (z - hf.z0) / hf.d);
      return pos.length / 3 - 1;
    };
    const micro = (x, z) => step <= 2 ? (hashN(Math.round(x * 3.1) * 13.7 + Math.round(z * 2.9)) - 0.5) * 0.18 : 0;
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { const x = x0 + i * size / n, z = z0 + j * size / n; vert(x, z, heightAt(x, z) + micro(x, z)); }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
    // faldones (bajan 8 m por el borde: tapan grietas entre niveles de detalle)
    const edge = [];
    for (let i = 0; i <= n; i++) edge.push([i, 0]); for (let j = 1; j <= n; j++) edge.push([n, j]);
    for (let i = n - 1; i >= 0; i--) edge.push([i, n]); for (let j = n - 1; j >= 1; j--) edge.push([0, j]);
    edge.push(edge[0]);
    for (let k = 0; k < edge.length - 1; k++) {
      const [i0, j0] = edge[k], [i1, j1] = edge[k + 1], a = j0 * (n + 1) + i0, b = j1 * (n + 1) + i1;
      const a2 = vert(pos[a * 3], pos[a * 3 + 2], pos[a * 3 + 1] - 8), b2 = vert(pos[b * 3], pos[b * 3 + 2], pos[b * 3 + 1] - 8);
      idx.push(a, a2, b, b, a2, b2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeBoundingSphere();
    return g;
  };
  const terrain = new THREE.Group(); terrain.name = 'Terreno'; root.add(terrain);
  for (let cj = 0; cj < nCz; cj++) for (let ci = 0; ci < nCx; ci++) {
    const x0 = hf.x0 + ci * CH, z0 = hf.z0 + cj * CH, size = Math.min(CH, hf.x0 + W - x0, hf.z0 + hf.d - z0);
    await slice();
    // el LOD mide la distancia a SU centro: la geometría se centra en el bloque
    const lod = new THREE.LOD(), k0 = CH / 64, ccx = x0 + size / 2, ccz = z0 + size / 2, ccy = heightAt(ccx, ccz);
    const lvl = (step) => { const g = chunkGeo(x0, z0, size, step); g.translate(-ccx, -ccy, -ccz); g.computeBoundingSphere(); return new THREE.Mesh(g, mTerrain); };
    lod.addLevel(lvl(STEPS[0]), 0);
    lod.addLevel(lvl(STEPS[1]), 70 * lodF * Math.max(1, k0 * 0.6));
    lod.addLevel(lvl(STEPS[2]), 180 * lodF * Math.max(1, k0 * 0.6));
    lod.position.set(ccx, ccy, ccz); lod.userData.terrain = true;
    (city.terrainChunks ||= []).push({ lod, x0, z0, size, cx: ccx, cy: ccy, cz: ccz });
    terrain.add(lod);
  }

  // ---- 3. edificios ----
  onStep(`Levantando ${blds.length} edificios…`); await yieldUI();
  const BC = BCH, bChunks = new Map();
  const roofCol = new THREE.Color(), wallCol = new THREE.Color(), tmpC = new THREE.Color();
  let bi = 0;
  for (const B of blds) {
    const pts = B.pts, s = B.src, r = rng(++bi * 7 + 3);
    let minH = Infinity, maxH = -Infinity, cx = 0, cz = 0;
    for (const p of pts) { const h = heightAt(p[0], p[1]); minH = Math.min(minH, h); maxH = Math.max(maxH, h); cx += p[0]; cz += p[1]; }
    cx /= pts.length; cz /= pts.length;
    const hc = heightAt(cx, cz); minH = Math.min(minH, hc); maxH = Math.max(maxH, hc);
    const bk = bldKey(cx, cz), ov = over[bk] || {};
    const FH = +ov.floorH || B0.floorH;
    const isPlan = hc < B0.plan;
    const rLv = isPlan ? B0.planMin + Math.floor(r() * (B0.planMax - B0.planMin + 1)) : B0.hillMin + Math.floor(r() * (B0.hillMax - B0.hillMin + 1));
    const lv = +ov.lv || s.lv || rLv;
    const height = (ov.lv ? lv * FH + 0.5 : s.h && !ov.floorH ? s.h : lv * FH + 0.5) * (ov.lv ? 1 : B0.hMul);
    const base = minH - 0.8, top = maxH + height;
    const cOk = (v) => v && /^#?[0-9a-f]{3,6}$/i.test(v) ? (v[0] === '#' ? v : '#' + v) : null;
    const rWall = PAL[Math.floor(r() * PAL.length)], jit = 0.92 + r() * 0.16;
    wallCol.set(cOk(ov.col) || cOk(s.col) || rWall); if (!ov.col) wallCol.multiplyScalar(jit);
    const rRoof = ROOFS[Math.floor(r() * ROOFS.length)];
    roofCol.set(cOk(ov.roof) || cOk(s.roof) || rRoof);
    const rCal = r() < (isPlan ? B0.calamina * 0.3 : B0.calamina);
    const calamina = ov.style === 'calamina' ? true : ov.style === 'concreto' ? false : rCal;
    const key = Math.floor((cx - hf.x0) / BC) + ',' + Math.floor((cz - hf.z0) / BC);
    if (!bChunks.has(key)) bChunks.set(key, { conc: new Builder(), cal: new Builder(), lo: new Builder(), cx: 0, cz: 0, n: 0 });
    const C = bChunks.get(key); C.cx += cx; C.cz += cz; C.n++;
    const bl = calamina ? C.cal : C.conc;
    // paredes con ventanas alineadas desde el techo hacia abajo
    const solid = [0.06, 0.03];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const want = [(b[1] - a[1]) / L, 0, -(b[0] - a[0]) / L];
      const vB = (top - base) / FH, uL = Math.max(1, Math.round(L / MODULE)) * (L >= 2.2 ? 1 : 0.3);
      bl.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], [0, vB], [uL, vB], [uL, 0], [0, 0], wallCol, want);
    }
    // techo: dos aguas si es un rectángulo chico; plano si no
    let roofTop = top;
    const rect = pts.length === 4 && (() => { for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4]; const d = ((b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])); if (Math.abs(d) > 0.2) return false; } return true; })();
    const area = Math.abs(pts.reduce((s2, p, i) => { const q2 = pts[(i + 1) % pts.length]; return s2 + p[0] * q2[1] - q2[0] * p[1]; }, 0) / 2);
    const rGable = r() < B0.gable;
    if (ov.techo !== 'plano' && rect && (ov.techo === 'dos' || (area < 260 && rGable))) {
      const l0 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), l1 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1]);
      const [p0, p1, p2, p3] = l0 >= l1 ? pts : [pts[1], pts[2], pts[3], pts[0]];
      const rh = Math.min(2.2, Math.min(l0, l1) * 0.3); roofTop = top + rh;
      const R0 = [(p3[0] + p0[0]) / 2, top + rh, (p3[1] + p0[1]) / 2], R1 = [(p1[0] + p2[0]) / 2, top + rh, (p1[1] + p2[1]) / 2];
      const v = (p) => [p[0], top, p[1]];
      tmpC.copy(roofCol);
      bl.quad(v(p0), v(p1), R1, R0, solid, solid, solid, solid, tmpC, [0, 1, 0]);
      bl.quad(v(p2), v(p3), R0, R1, solid, solid, solid, solid, tmpC, [0, 1, 0]);
      const out1 = [p2[0] - p0[0], 0, p2[1] - p0[1]];
      bl.tri(v(p1), v(p2), R1, solid, solid, solid, wallCol, [p1[0] - p0[0], 0, p1[1] - p0[1]]);
      bl.tri(v(p3), v(p0), R0, solid, solid, solid, wallCol, [p0[0] - p1[0], 0, p0[1] - p1[1]]);
      void out1;
    } else {
      const contour = pts.map(p => new THREE.Vector2(p[0], p[1]));
      let tris = [];
      try { tris = THREE.ShapeUtils.triangulateShape(contour, []); } catch { tris = []; }
      tmpC.copy(roofCol);
      for (const t of tris) bl.tri([pts[t[0]][0], top, pts[t[0]][1]], [pts[t[1]][0], top, pts[t[1]][1]], [pts[t[2]][0], top, pts[t[2]][1]], solid, solid, solid, tmpC, [0, 1, 0]);
      if (area > 60 && r() < B0.tanks) {    // tanque de agua en la azotea (detalle barato)
        const s2 = 1.1, ty = top + 1.3;
        const c = [[cx - s2, cz - s2], [cx + s2, cz - s2], [cx + s2, cz + s2], [cx - s2, cz + s2]];
        tmpC.set('#3a3d42');
        for (let i = 0; i < 4; i++) { const a = c[i], b = c[(i + 1) % 4]; bl.quad([a[0], top, a[1]], [b[0], top, b[1]], [b[0], ty, b[1]], [a[0], ty, a[1]], solid, solid, solid, solid, tmpC, [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz]); }
        bl.quad([c[0][0], ty, c[0][1]], [c[1][0], ty, c[1][1]], [c[2][0], ty, c[2][1]], [c[3][0], ty, c[3][1]], solid, solid, solid, solid, tmpC, [0, 1, 0]);
      }
    }
    // versión lejana: caja orientada por el lado más largo
    let best = 0, ang = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
    const ux = Math.cos(ang), uz = Math.sin(ang);
    let u0 = Infinity, u1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const p of pts) { const du = (p[0] - cx) * ux + (p[1] - cz) * uz, dw = -(p[0] - cx) * uz + (p[1] - cz) * ux; u0 = Math.min(u0, du); u1 = Math.max(u1, du); w0 = Math.min(w0, dw); w1 = Math.max(w1, dw); }
    const bx = [[u0, w0], [u1, w0], [u1, w1], [u0, w1]].map(([a, b]) => [cx + a * ux - b * uz, cz + a * uz + b * ux]);
    for (let i = 0; i < 4; i++) {
      const a = bx[i], b = bx[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]), vB = (top - base) / FH, uL = Math.max(1, Math.round(L / MODULE));
      C.lo.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], top, b[1]], [a[0], top, a[1]], [0, vB], [uL, vB], [uL, 0], [0, 0], wallCol, [(a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz]);
    }
    C.lo.quad([bx[0][0], top, bx[0][1]], [bx[1][0], top, bx[1][1]], [bx[2][0], top, bx[2][1]], [bx[3][0], top, bx[3][1]], solid, solid, solid, solid, roofCol, [0, 1, 0]);
    // colisión
    const fl = new Float32Array(pts.length * 2); pts.forEach((p, i) => { fl[i * 2] = p[0]; fl[i * 2 + 1] = p[1]; });
    let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity; for (const p of pts) { mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mnz = Math.min(mnz, p[1]); mxz = Math.max(mxz, p[1]); }
    city.buildings.push({ P: fl, base, top: roofTop > top ? top + (roofTop - top) * 0.5 : top, wallTop: top, minx: mnx, maxx: mxx, minz: mnz, maxz: mxz, cx, cz, color: '#' + wallCol.getHexString(), roofColor: '#' + roofCol.getHexString(), key: bk, lv, floorH: FH, calamina, name: s.name || '' });
    await slice();
  }
  const buildings = new THREE.Group(); buildings.name = 'Edificios'; root.add(buildings);
  for (const C of bChunks.values()) {
    const lod = new THREE.LOD(), near = new THREE.Group();
    const g1 = C.conc.geometry(), g2 = C.cal.geometry(), g3 = C.lo.geometry();
    const bx = C.cx / C.n, bz = C.cz / C.n, by = heightAt(bx, bz);
    for (const g of [g1, g2, g3]) if (g) { g.translate(-bx, -by, -bz); g.computeBoundingSphere(); }
    lod.position.set(bx, by, bz);
    if (g1) near.add(new THREE.Mesh(g1, mBConc));
    if (g2) near.add(new THREE.Mesh(g2, mBCal));
    lod.addLevel(near, 0);
    if (g3) lod.addLevel(new THREE.Mesh(g3, mBConc), B0.lodDist * lodF);
    buildings.add(lod);
  }

  // ---- 4. relieve lejano + casas instanciadas ----
  if (far) {
    onStep('Relieve lejano y cerros del anfiteatro…'); await yieldUI();
    const ff = await buildFarFill(far, { exclude: hf, fill: o.fill });
    root.add(ff.group); city.mats.push(...ff.mats);
  }

  // ---- 5. mar ----
  if (o.sea !== false) { const sea = buildSea(); root.add(sea.mesh); city.water = sea.tex; city.mats.push(sea.mat); }

  // ---- 6. postes, faroles y cables (el enredo de Valparaíso) ----
  const insideAnyBuilding = (x, z) => city.buildings.some(b => x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && pointInPoly(x, z, b.P));
  if (o.cables) {
    onStep('Postes, faroles y cables…'); await yieldUI();
    const poles = [];
    for (const r of roads) {
      if (!isCar(r.kind) || r.kind === 'service') continue;
      const w = (r.w || RW[r.kind] || 6) / 2 + 0.8; let acc = 14, side = 1, prev = null;
      for (let i = 1; i < r.pts.length; i++) {
        const a = r.pts[i - 1], b = r.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.5) continue;
        const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
        for (let t = acc; t < L; t += 26) {
          const x = a[0] + ux * t - uz * w * side, z = a[1] + uz * t + ux * w * side;
          if (!hf.inside(x, z, 2) || !inRect(x, z) || insideAnyBuilding(x, z)) { prev = null; continue; }
          const y = heightAt(x, z), p = { x, y, z, prev }; poles.push(p); prev = p;
          if (Math.random() < 0.15) side = -side;
        }
        acc = 26 - ((L - acc) % 26);
      }
    }
    if (poles.length) {
      const pg = new THREE.BoxGeometry(0.2, 7.2, 0.2); pg.translate(0, 3.6, 0);
      const mPole = r32Material(new THREE.MeshLambertMaterial({ color: 0x5c5650 }), { affine: false }); city.mats.push(mPole);
      const im = new THREE.InstancedMesh(pg, mPole, poles.length); im.name = 'Postes';
      const lg = new THREE.BoxGeometry(0.55, 0.18, 0.32); lg.translate(0, 6.9, 0.3);
      const mLamp = new THREE.MeshBasicMaterial({ color: 0x777066, fog: true });
      const il = new THREE.InstancedMesh(lg, mLamp, poles.length); il.name = 'Faroles';
      const m = new THREE.Matrix4(), cab = [];
      poles.forEach((p, i) => {
        m.makeRotationY(hashN(i) * 6.28).setPosition(p.x, p.y - 0.2, p.z); im.setMatrixAt(i, m); il.setMatrixAt(i, m);
        const sag = (a, b, off, droop) => {
          const steps = 7;
          for (let s2 = 0; s2 < steps; s2++) {
            const t0 = s2 / steps, t1 = (s2 + 1) / steps;
            const yy = (t) => a.y + 6.6 + off + (b.y - a.y) * t - Math.sin(Math.PI * t) * droop;
            cab.push(a.x + (b.x - a.x) * t0, yy(t0), a.z + (b.z - a.z) * t0, a.x + (b.x - a.x) * t1, yy(t1), a.z + (b.z - a.z) * t1);
          }
        };
        if (p.prev) { sag(p.prev, p, 0, 0.6); sag(p.prev, p, -0.35, 0.8); if (hashN(i * 3.7) < 0.5) sag(p.prev, p, -0.8, 1.2); }
        if (hashN(i * 1.3) < 0.35) {   // cable cruzado hacia otro poste cercano
          let bestP = null, bd = 30;
          for (let k = Math.max(0, i - 40); k < Math.min(poles.length, i + 40); k++) { const o2 = poles[k]; if (o2 === p || o2 === p.prev) continue; const dd = Math.hypot(o2.x - p.x, o2.z - p.z); if (dd > 6 && dd < bd) { bd = dd; bestP = o2; } }
          if (bestP) sag(p, bestP, -0.2, 0.9);
        }
      });
      im.instanceMatrix.needsUpdate = true; il.instanceMatrix.needsUpdate = true; im.computeBoundingSphere(); il.computeBoundingSphere();
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cab, 3)); cg.computeBoundingSphere();
      const cables = new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x18181a, fog: true })); cables.name = 'Cables';
      root.add(im, il, cables);
      city.lamps = mLamp; city.poles = poles;
    }
  }

  // ---- 7. árboles (dos planos cruzados, instanciados) ----
  if (o.trees) {
    const pts = [...(data.trees || [])];
    const rr = rng(19);
    for (const a of data.areas || []) {
      if (a.kind === 'plaza') continue;
      let mnx = Infinity, mxx = -Infinity, mnz = Infinity, mxz = -Infinity; for (const p of a.pts) { mnx = Math.min(mnx, p[0]); mxx = Math.max(mxx, p[0]); mnz = Math.min(mnz, p[1]); mxz = Math.max(mxz, p[1]); }
      const flat = new Float32Array(a.pts.flat()), n = Math.min(60, Math.round((mxx - mnx) * (mxz - mnz) / 140));
      for (let k = 0; k < n; k++) { const x = mnx + rr() * (mxx - mnx), z = mnz + rr() * (mxz - mnz); if (pointInPoly(x, z, flat)) pts.push([x, z]); }
    }
    const list = pts.filter(p => hf.inside(p[0], p[1], 1) && inRect(p[0], p[1])).slice(0, 700);
    if (list.length) {
      const g = new THREE.BufferGeometry(), P2 = [], U = [], N = [];
      for (const rot of [0, Math.PI / 2]) {
        const c = Math.cos(rot) * 0.5, s2 = Math.sin(rot) * 0.5;
        const v = [[-c, 0, -s2], [c, 0, s2], [c, 1.5, s2], [-c, 1.5, -s2]];
        for (const k of [0, 1, 2, 0, 2, 3]) { P2.push(...v[k]); U.push(k === 0 || k === 3 ? 0 : 1, k < 2 ? 0 : 1); N.push(0, 1, 0); }
      }
      g.setAttribute('position', new THREE.Float32BufferAttribute(P2, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      const mTree = r32Material(new THREE.MeshLambertMaterial({ map: treeTexture(), alphaTest: 0.5, side: THREE.DoubleSide }), { affine: false }); city.mats.push(mTree);
      const it = new THREE.InstancedMesh(g, mTree, list.length); it.name = 'Árboles';
      const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
      list.forEach((p, i) => { const s3 = 3.5 + hashN(i * 2.1) * 4; qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hashN(i) * 3); sc.set(s3, s3, s3); ps.set(p[0], heightAt(p[0], p[1]) - 0.2, p[1]); m.compose(ps, qq, sc); it.setMatrixAt(i, m); });
      it.instanceMatrix.needsUpdate = true; it.computeBoundingSphere();
      root.add(it);
    }
  }

  // ---- 8. ascensores (funiculares) con su carro en movimiento ----
  for (const [fi, f] of (data.funiculars || []).entries()) {
    const a = f.pts[0], b = f.pts[f.pts.length - 1];
    if (!inRect((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)) continue;
    let A = new THREE.Vector3(a[0], heightAt(a[0], a[1]) + 0.3, a[1]), Bv = new THREE.Vector3(b[0], heightAt(b[0], b[1]) + 0.3, b[1]);
    if (A.y > Bv.y) [A, Bv] = [Bv, A];
    const len = A.distanceTo(Bv), mid = A.clone().add(Bv).multiplyScalar(0.5);
    const bed = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.5, len), r32Material(new THREE.MeshLambertMaterial({ color: 0x8a8478 }), { affine: false }));
    bed.position.copy(mid); bed.lookAt(Bv); root.add(bed);
    for (const side of [-0.6, 0.6]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, len), new THREE.MeshLambertMaterial({ color: 0x3a3a3a }));
      rail.position.copy(mid); rail.lookAt(Bv); rail.translateX(side); rail.translateY(0.3); root.add(rail);
    }
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.3, 2.6, 3.2), r32Material(new THREE.MeshLambertMaterial({ map: conc, color: fi % 2 ? 0xe8c547 : 0xd23c32 }), { windows: true, affine: false }));
    cab.name = f.name || 'Ascensor';
    const dir = Bv.clone().sub(A); cab.rotation.y = Math.atan2(dir.x, dir.z);
    root.add(cab);
    city.cabins.push({ mesh: cab, A, B: Bv, t: fi * 13 });
    for (const [end, P0] of [[0, A], [1, Bv]]) {   // estaciones (con colisión)
      const s2 = 2.6, ex = P0.x + (end ? 1 : -1) * dir.x / len * 3.5, ez = P0.z + (end ? 1 : -1) * dir.z / len * 3.5;
      const pts = [[ex - s2, ez - s2], [ex + s2, ez - s2], [ex + s2, ez + s2], [ex - s2, ez + s2]];
      const st = new THREE.Mesh(new THREE.BoxGeometry(s2 * 2, 4, s2 * 2), r32Material(new THREE.MeshLambertMaterial({ map: conc, color: 0xd9d0c1 }), { windows: true, affine: false }));
      const gy = heightAt(ex, ez); st.position.set(ex, gy + 2, ez); root.add(st);
      city.buildings.push({ P: new Float32Array(pts.flat()), base: gy - 1, top: gy + 4, wallTop: gy + 4, minx: ex - s2, maxx: ex + s2, minz: ez - s2, maxz: ez + s2, cx: ex, cz: ez, color: '#d9d0c1' });
    }
  }

  // ---- colisión con cuadrícula espacial ----
  city.collide = new CityCollision(city);
  city.chunkGeo = chunkGeo; city.STEPS = STEPS; city.editKey = o.editKey || null;
  city.paint = { canvas: tc, ctx, tex: terrainTex, ppm, x0: hf.x0, z0: hf.z0, orig: origCanvas };
  city.surface = new CitySurface(city);
  city.itemSpots = itemSpots(city, roads, data.areas || [], inRect, o.seed || 1);
  root.traverse(o2 => { o2.userData.cityPart = true; });
  root.userData.city = city;
  city.update = (dt) => {
    if (city.water) city.water.offset.x += dt * 0.004, city.water.offset.y += dt * 0.0025;
    if (city.lamps) city.lamps.color.setRGB(0.47, 0.44, 0.4).lerp(_lampOn, R32.night.value);
    for (const c of city.cabins) {
      c.t += dt;
      const T2 = 44, ph = c.t % T2;
      let k = ph < 6 ? 0 : ph < 22 ? (ph - 6) / 16 : ph < 28 ? 1 : 1 - (ph - 28) / 16;
      k = k * k * (3 - 2 * k);
      c.mesh.position.lerpVectors(c.A, c.B, k).y += 1.4;
    }
  };
  CITIES.add(city);
  onStep('Listo');
  return city;
}
const _lampOn = new THREE.Color(1, 0.82, 0.45);

// materiales de fachada compartidos por todos los chunks (un solo programa de shader y dos texturas chicas)
const _sharedBy = new Map();
function sharedMats(res = 32) {
  if (_sharedBy.has(res)) return _sharedBy.get(res);
  let _shared;
  const conc = facadeTexture('concreto', res), cal = facadeTexture('calamina', res);
  conc.userData.owned = false; cal.userData.owned = false;
  _shared = {
    conc, cal,
    mBConc: r32Material(new THREE.MeshLambertMaterial({ map: conc, vertexColors: true }), { windows: true }),
    mBCal: r32Material(new THREE.MeshLambertMaterial({ map: cal, vertexColors: true }), { windows: true }),
  };
  _shared.mBConc.userData.shared = _shared.mBCal.userData.shared = true;
  _sharedBy.set(res, _shared);
  return _shared;
}

export function buildSea() {
  const wt = waterTexture(); const S = 24000; wt.repeat.set(S / 9, S / 9);
  const mW = r32Material(new THREE.MeshLambertMaterial({ map: wt, color: 0xb8d4e0 }), { affine: false });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(S, S), mW); sea.rotation.x = -Math.PI / 2; sea.position.y = 0.35; sea.name = 'Mar';
  return { mesh: sea, tex: wt, mat: mW };
}

/**
 * Relieve lejano (una malla) + casas lejanas instanciadas en 8 sectores (los que quedan detrás de la cámara no se dibujan).
 * opts.exclude: campo de alturas cercano que se hunde/omite (mapas de una sola zona)
 * opts.mask: máscara de chunks cargados (mapas por chunks): el shader descarta lo que ya tiene geometría real
 */
export async function buildFarFill(far, opts = {}) {
  const q = Q[CITY_CFG.quality] || Q.media, group = new THREE.Group(), mats = [], ex = opts.exclude;
  group.name = 'Lejos';
  const { conc } = sharedMats();
  const FT = 512, fc = canvas(FT), fx = fc.getContext('2d'), img = fx.createImageData(FT, FT), d = img.data, fppm = FT / far.w;
  for (let j = 0; j < FT; j++) {
    if ((j & 63) === 0) await new Promise(r => setTimeout(r, 0));
    for (let i = 0; i < FT; i++) {
      const x = far.x0 + (i + 0.5) / fppm, z = far.z0 + (j + 0.5) / fppm, h = far.at(x, z), k = (j * FT + i) * 4, n = hashN(i * 3.3 + j * 7.7);
      let c;
      if (h < 0.5) c = [44, 74, 92];
      else {
        const sl = far.slope(x, z, 40), urban = h > 3 && h < 300 && sl < 0.55;
        c = sl > 0.6 ? [96, 92, 84] : h > 330 ? [110, 108, 76] : [104, 112, 66];
        const v = (hashN(i * 0.37 + j * 0.91) - 0.5) * 16; c = [c[0] + v, c[1] + v, c[2] + v];
        if (urban) { _tc.set(WALLS[Math.floor(n * 997) % WALLS.length]); const k2 = 0.32; c = [c[0] * (1 - k2) + _tc.r * 210 * k2, c[1] * (1 - k2) + _tc.g * 210 * k2, c[2] * (1 - k2) + _tc.b * 210 * k2]; }
      }
      d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = 255;
    }
  }
  fx.putImageData(img, 0, 0);
  const farTex = tex(fc, { flipY: false, nearest: false }); farTex.minFilter = THREE.LinearMipmapLinearFilter;
  const mFar = r32Material(new THREE.MeshLambertMaterial({ map: farTex }), { mask: opts.mask }); mats.push(mFar);
  const step = 2, n = Math.floor((far.cols - 1) / step), pos = [], nor = [], uv = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = far.x0 + i * step * far.cell, z = far.z0 + j * step * far.cell;
    let y = far.at(x, z); if (ex && ex.inside(x, z, -6)) y = Math.min(y, ex.at(x, z)) - 9;
    const e = 30, nx = far.at(x - e, z) - far.at(x + e, z), nz = far.at(x, z - e) - far.at(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    pos.push(x, y, z); nor.push(nx / l, 2 * e / l, nz / l); uv.push((x - far.x0) / far.w, (z - far.z0) / far.d);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, dd = c + 1; idx.push(a, c, b, b, c, dd); }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); fg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fg.setIndex(idx); fg.computeBoundingSphere();
  const farMesh = new THREE.Mesh(fg, mFar); farMesh.name = 'Relieve lejano'; group.add(farMesh);
  if (opts.fill !== false) {
    const N = q.fill, geo = new THREE.BoxGeometry(1, 1, 1); geo.translate(0, 0.5, 0);
    const uvA = geo.attributes.uv; for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * 2, uvA.getY(i) * 2);
    const mFill = r32Material(new THREE.MeshLambertMaterial({ map: conc }), { windows: true, affine: false, mask: opts.mask }); mats.push(mFill);
    const SECT = 8, buckets = Array.from({ length: SECT }, () => []);
    const m = new THREE.Matrix4(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(), ps = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const rr = rng(77); let k = 0, tries = 0;
    while (k < N && tries++ < N * 12) {
      const a = rr() * Math.PI * 2, rad = 40 + Math.sqrt(rr()) * Math.min(far.w, far.d) * 0.45;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      if (ex && ex.inside(x, z, -18)) continue;
      const h = far.at(x, z); if (h < 4 || h > 290) continue;
      const sl = far.slope(x, z, 30); if (sl > 0.5) continue;
      if (hashN(Math.floor(x / 60) * 3.1 + Math.floor(z / 60) * 7.9) < 0.25) continue;   // claros (quebradas, plazas)
      const gx = far.at(x + 8, z) - far.at(x - 8, z), gz = far.at(x, z + 8) - far.at(x, z - 8);
      qq.setFromAxisAngle(up, Math.atan2(gx, gz) + (rr() - 0.5) * 0.4);
      const hh = (h < 15 ? 8 + rr() * 16 : 5 + rr() * 6);
      sc.set(6 + rr() * 6, hh, 6 + rr() * 6); ps.set(x, h - 2.5, z);
      m.compose(ps, qq, sc);
      const sector = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI * 2)) * SECT) % SECT;
      buckets[sector].push([m.clone(), _tc.set(WALLS[Math.floor(rr() * WALLS.length)]).multiplyScalar(0.85 + rr() * 0.2).clone()]);
      k++;
    }
    for (const b of buckets) {
      if (!b.length) continue;
      const inst = new THREE.InstancedMesh(geo, mFill, b.length); inst.name = 'Casas lejanas';
      b.forEach(([mm, c], i) => { inst.setMatrixAt(i, mm); inst.setColorAt(i, c); });
      inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();   // esfera del sector: si queda detrás de la cámara, no se dibuja
      group.add(inst);
    }
  }
  return { group, mats };
}
const _tc = new THREE.Color();

// lugares para objetos jugables: veredas, escaleras y plazas (deterministas por chunk)
function itemSpots(city, roads, areas, inRect, seed) {
  const r = rng(seed * 31 + 7), out = [], col = city.collide;
  const ok = (x, z) => inRect(x, z) && city.hf.inside(x, z, 2) && !col.insideBuilding(x, city.heightAt(x, z) + 0.5, z);
  for (const rd of roads) {
    const sidewalk = ['residential', 'living_street', 'tertiary', 'secondary', 'primary', 'unclassified'].includes(rd.kind);
    const walk = ['steps', 'footway', 'pedestrian', 'path'].includes(rd.kind);
    if (!sidewalk && !walk) continue;
    for (let i = 1; i < rd.pts.length; i++) {
      const a = rd.pts[i - 1], b = rd.pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 3) continue;
      const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
      for (let t = 4 + r() * 10; t < L; t += 16 + r() * 14) {
        const off = walk ? (r() - 0.5) * 1.2 : (r() < 0.5 ? -1 : 1) * ((rd.w || 6) / 2 + 0.9);
        const x = a[0] + (b[0] - a[0]) * t / L + nx * off, z = a[1] + (b[1] - a[1]) * t / L + nz * off;
        if (ok(x, z)) out.push([x, city.heightAt(x, z), z, walk ? 1 : 0]);
      }
    }
  }
  for (const ar of areas) {
    if (ar.kind !== 'plaza' && ar.kind !== 'verde') continue;
    let cx = 0, cz = 0; for (const p of ar.pts) { cx += p[0]; cz += p[1]; } cx /= ar.pts.length; cz /= ar.pts.length;
    if (ok(cx, cz)) out.push([cx, city.heightAt(cx, cz), cz, 2]);
  }
  // barajar de forma determinista
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
export function tickCities(dt) {
  for (const c of CITIES) { if (!c.root.parent) { CITIES.delete(c); continue; } c.update(dt); }
}

// ======================================================================
// Colisiones de la ciudad: terreno = campo de alturas; edificios = prismas de planta poligonal
export class CityCollision {
  constructor(city) {
    this.city = city; this.cell = 16; this.grid = new Map();
    city.buildings.forEach((b, i) => {
      for (let gx = Math.floor(b.minx / 16); gx <= Math.floor(b.maxx / 16); gx++)
        for (let gz = Math.floor(b.minz / 16); gz <= Math.floor(b.maxz / 16); gz++) {
          const k = gx * 73856093 ^ gz * 19349663; if (!this.grid.has(k)) this.grid.set(k, []); this.grid.get(k).push(i);
        }
    });
    this.inv = new THREE.Matrix4(); this.mat = new THREE.Matrix4(); this.off = new THREE.Vector3(); this._v = new THREE.Vector3(); this._seen = new Set();
  }
  sync(group) { group.updateWorldMatrix(true, false); this.mat = group.matrixWorld.clone(); this.inv.copy(group.matrixWorld).invert(); this.off.setFromMatrixPosition(group.matrixWorld); }
  near(x, z, r, fn) {
    const seen = this._seen; seen.clear();
    for (let gx = Math.floor((x - r) / 16); gx <= Math.floor((x + r) / 16); gx++)
      for (let gz = Math.floor((z - r) / 16); gz <= Math.floor((z + r) / 16); gz++) {
        const l = this.grid.get(gx * 73856093 ^ gz * 19349663); if (!l) continue;
        for (const i of l) { if (seen.has(i)) continue; seen.add(i); const b = this.city.buildings[i]; if (x + r < b.minx || x - r > b.maxx || z + r < b.minz || z - r > b.maxz) continue; fn(b); }
      }
  }
  local(x, y, z) { return this._v.set(x, y, z).applyMatrix4(this.inv); }
  heightAt(x, z) { const l = this.local(x, 0, z); return this.city.heightAt(l.x, l.z) + this.off.y; }
  insideBuilding(x, y, z) {
    const l = this.local(x, y, z); let hit = null;
    this.near(l.x, l.z, 0, (b) => { if (l.y < b.top && l.y > b.base && pointInPoly(l.x, l.z, b.P)) hit = b; });
    return hit;
  }
  // empuja un círculo (jugador/enemigo) fuera de los edificios
  collide(p, r, feet, h) {
    const l = this.local(p.x, feet, p.z), lx0 = l.x, lz0 = l.z, f = l.y;
    let x = lx0, z = lz0;
    this.near(x, z, r + 0.5, (b) => {
      if (b.top <= f + STEP || b.base >= f + h) return;
      const P = b.P, n = P.length;
      let bd = Infinity, bx = 0, bz = 0;
      for (let i = 0; i < n; i += 2) {
        const ax = P[i], az = P[i + 1], cx = P[(i + 2) % n], cz = P[(i + 3) % n];
        const dx = cx - ax, dz = cz - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
        const qx = ax + dx * t, qz = az + dz * t, d = (x - qx) ** 2 + (z - qz) ** 2;
        if (d < bd) { bd = d; bx = qx; bz = qz; }
      }
      const inside = pointInPoly(x, z, P), d = Math.sqrt(bd);
      if (inside) { const k = (d + r) / Math.max(d, 1e-4); x = x + (bx - x) * k; z = z + (bz - z) * k; }
      else if (d < r) { const k = (r - d) / Math.max(d, 1e-4); x += (x - bx) * k; z += (z - bz) * k; }
    });
    if (x !== lx0 || z !== lz0) {
      const back = this._v.set(x, f, z).applyMatrix4(this.mat);
      p.x = back.x; p.z = back.z;
    }
  }
  groundAt(x, z, r, maxTop) {
    const l = this.local(x, 0, z), lx = l.x, lz = l.z, oy = this.off.y;
    let best = this.city.heightAt(lx, lz) + oy;
    this.near(lx, lz, r, (b) => { const t = b.top + oy; if (t <= maxTop && t > best && pointInPoly(lx, lz, b.P)) best = t; });
    return best;
  }
  ceilingAt(x, z, from) {
    const l = this.local(x, 0, z), oy = this.off.y; let best = Infinity;
    this.near(l.x, l.z, 0, (b) => { const t = b.base + oy; if (t >= from && t < best && pointInPoly(l.x, l.z, b.P)) best = t; });
    return best;
  }
  // ¿hay terreno o un edificio entre a y b? (línea de visión de enemigos / apuntado)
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

// ======================================================================
// Detalle extra SOLO para los fondos prerenderizados (cámaras fijas): balcones, aires acondicionados,
// maceteros, antenas, bolsas de basura y más cables. Se dibuja una vez y se descarta.
export function bakeDetail(city, camPos, R = 60) {
  const g = new THREE.Group(), r = rng(Math.floor(camPos.x * 13 + camPos.z * 7));
  const L = { ac: [], bal: [], rail: [], pot: [], dish: [], bag: [], tank: [] };
  const local = camPos;
  for (const b of city.buildings) {
    if (Math.hypot(b.cx - local.x, b.cz - local.z) > R + 20) continue;
    const P = b.P, n = P.length;
    for (let i = 0; i < n; i += 2) {
      const ax = P[i], az = P[i + 1], bx = P[(i + 2) % n], bz = P[(i + 3) % n], Ln = Math.hypot(bx - ax, bz - az);
      if (Ln < 3) continue;
      const nx = (bz - az) / Ln, nz = -(bx - ax) / Ln, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if ((local.x - mx) * nx + (local.z - mz) * nz < 0) continue;
      const mods = Math.round(Ln / MODULE), gnd = city.heightAt(mx + nx, mz + nz);
      for (let k = 0; k < mods; k++) {
        const t = (k + 0.5) / mods, x = ax + (bx - ax) * t, z = az + (bz - az) * t, rot = Math.atan2(nx, nz);
        const fh = b.floorH || FLOOR;
        for (let y = b.wallTop - fh * 0.5; y > Math.max(b.base, gnd) + 1.2; y -= fh) {
          const v = r();
          if (v < 0.16) L.ac.push([x + nx * 0.25 + (bx - ax) / Ln * 0.9, y - 0.75, z + nz * 0.25 + (bz - az) / Ln * 0.9, rot]);
          else if (v < 0.26 && y > gnd + 2) { L.bal.push([x + nx * 0.45, y - 1.38, z + nz * 0.45, rot]); L.rail.push([x + nx * 0.85, y - 0.95, z + nz * 0.85, rot]); }
          else if (v < 0.38) L.pot.push([x + nx * 0.2, y - 0.62, z + nz * 0.2, rot]);
          else if (v < 0.41) L.dish.push([x + nx * 0.3, y + 0.3, z + nz * 0.3, rot]);
        }
        if (gnd > b.base && r() < 0.12 && Math.abs(gnd - city.heightAt(x + nx * 1.4, z + nz * 1.4)) < 0.6) L.bag.push([x + nx * 0.7 + (r() - 0.5), gnd + 0.25, z + nz * 0.7, r() * 6]);
      }
    }
    if (r() < 0.4) L.tank.push([b.cx, b.wallTop, b.cz, r() * 3]);
  }
  const add = (list, geo, color, jitter = 0.1) => {
    if (!list.length) return;
    const m = new THREE.InstancedMesh(geo, r32Material(new THREE.MeshLambertMaterial({ color: 0xffffff }), { affine: false }), list.length);
    const M = new THREE.Matrix4(), c = new THREE.Color();
    list.forEach(([x, y, z, rot], i) => { M.makeRotationY(rot).setPosition(x, y, z); m.setMatrixAt(i, M); m.setColorAt(i, c.set(Array.isArray(color) ? color[i % color.length] : color).multiplyScalar(1 - jitter + r() * jitter * 2)); });
    m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); g.add(m);
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  add(L.ac, box(0.8, 0.5, 0.4), '#c9c6bf');
  add(L.bal, box(1.7, 0.12, 0.9), '#8f8a84');
  add(L.rail, box(1.7, 0.75, 0.05), ['#2d2d30', '#3b4a5a', '#5a2f2b']);
  add(L.pot, box(0.6, 0.35, 0.3), ['#4f7d36', '#c0533a', '#6a9a3f', '#d9a03a']);
  add(L.dish, box(0.6, 0.6, 0.08), '#d8d8d8');
  add(L.bag, new THREE.IcosahedronGeometry(0.38, 0), ['#151515', '#1f2a1f', '#2a2a2a', '#3a3328'], 0.3);
  const tg = new THREE.CylinderGeometry(0.7, 0.7, 1.3, 8); tg.translate(0, 0.65, 0);
  add(L.tank, tg, ['#2f3236', '#3d5a74', '#8a8a8a']);
  // cables extra entre azoteas cercanas
  const near = city.buildings.filter(b => Math.hypot(b.cx - local.x, b.cz - local.z) < R);
  const seg = [];
  for (let k = 0; k < Math.min(60, near.length * 2); k++) {
    const a = near[Math.floor(r() * near.length)], b = near[Math.floor(r() * near.length)];
    if (!a || !b || a === b) continue;
    const d = Math.hypot(a.cx - b.cx, a.cz - b.cz); if (d > 28 || d < 5) continue;
    const ya = a.wallTop + 0.3, yb = b.wallTop + 0.3;
    for (let s = 0; s < 8; s++) {
      const t0 = s / 8, t1 = (s + 1) / 8, y = (t) => ya + (yb - ya) * t - Math.sin(Math.PI * t) * (0.6 + d * 0.04);
      seg.push(a.cx + (b.cx - a.cx) * t0, y(t0), a.cz + (b.cz - a.cz) * t0, a.cx + (b.cx - a.cx) * t1, y(t1), a.cz + (b.cz - a.cz) * t1);
    }
  }
  if (seg.length) { const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3)); g.add(new THREE.LineSegments(cg, new THREE.LineBasicMaterial({ color: 0x111111 }))); }
  return g;
}

// sugerencias automáticas: punto de inicio y planos de cámara fija sobre las escaleras
export function suggestSpawn(city) {
  const c = city.cabins[0];
  if (c) {   // al lado de la estación de arriba, mirando hacia abajo (la vista a la bahía)
    const d = c.B.clone().sub(c.A).setY(0).normalize(), sx = -d.z, sz = d.x;
    for (const side of [1, -1]) {
      const x = c.B.x + sx * 6 * side + d.x * 1.5, z = c.B.z + sz * 6 * side + d.z * 1.5, y = city.heightAt(x, z);
      if (!city.collide?.insideBuilding?.(x, y + 1, z)) return { pos: [x, y + 0.2, z], yaw: Math.atan2(d.x, d.z) * 180 / Math.PI };
    }
  }
  let best = null;
  for (const r of city.data.roads || []) if (r.kind === 'pedestrian' || r.kind === 'residential') { const p = r.pts[Math.floor(r.pts.length / 2)]; if (city.hf.inside(p[0], p[1], 20)) { best = p; break; } }
  best = best || [0, 0];
  return { pos: [best[0], city.heightAt(best[0], best[1]) + 0.2, best[1]], yaw: 0 };
}
export function stairShots(city, max = 8) {
  const out = [], SEG = 14;
  const insideB = (x, y, z) => city.buildings.some(b => x >= b.minx && x <= b.maxx && z >= b.minz && z <= b.maxz && y < b.top + 1 && pointInPoly(x, z, b.P));
  const steps = (city.data.roads || []).filter(r => r.kind === 'steps' && r.pts.length > 1).map(r => {
    const a = r.pts[0], b = r.pts[r.pts.length - 1]; return { a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  }).filter(s => s.L > 10 && city.hf.inside(s.a[0], s.a[1], 10) && city.hf.inside(s.b[0], s.b[1], 10)).sort((p, q) => q.L - p.L);
  for (const s of steps) {
    let [lo, hi] = [s.a, s.b]; if (city.heightAt(lo[0], lo[1]) > city.heightAt(hi[0], hi[1])) [lo, hi] = [hi, lo];
    const dx = (hi[0] - lo[0]) / s.L, dz = (hi[1] - lo[1]) / s.L, n = Math.max(1, Math.round(s.L / SEG)), segL = s.L / n;
    // un plano por tramo: cámara alta, un poco más arriba de la escalera y corrida a un lado, mirando hacia abajo
    for (let k = n - 1; k >= 0 && out.length < max; k--) {
      const t0 = k * segL, t1 = (k + 1) * segL;
      const mx = lo[0] + dx * (t0 + t1) / 2, mz = lo[1] + dz * (t0 + t1) / 2, my = city.heightAt(mx, mz);
      const side = k % 2 ? 1 : -1;
      const ux = lo[0] + dx * (t1 + 3.5) - dz * 2.2 * side, uz = lo[1] + dz * (t1 + 3.5) + dx * 2.2 * side;
      let cy = city.heightAt(ux, uz) + 4.2;
      for (let j = 0; j < 6 && insideB(ux, cy, uz); j++) cy += 2.5;
      const yaw = Math.atan2(ux - mx, uz - mz), pitch = -Math.atan2(cy - (my + 0.8), Math.hypot(ux - mx, uz - mz));
      const h0 = city.heightAt(lo[0] + dx * t0, lo[1] + dz * t0), h1 = city.heightAt(lo[0] + dx * t1, lo[1] + dz * t1);
      out.push({
        cam: { pos: [ux, cy, uz].map(v => Math.round(v * 100) / 100), rot: [pitch * 180 / Math.PI, yaw * 180 / Math.PI, 0].map(v => Math.round(v * 10) / 10) },
        zone: { pos: [mx, (h0 + h1) / 2 + 1, mz].map(v => Math.round(v * 100) / 100), rot: [0, Math.round(Math.atan2(dx, dz) * 1800 / Math.PI) / 10, 0], scl: [6.5, Math.abs(h1 - h0) + 5, segL + (k === n - 1 || k === 0 ? 2 : 0.2)] },
      });
    }
    if (out.length >= max) break;
  }
  return out;
}
export { pointInPoly };
