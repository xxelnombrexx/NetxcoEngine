// Editor de texturas (v3.4, renombrado y rehecho en v3.21): pinta las imágenes de los materiales de los objetos 3D,
// con capas, pinceles, paletas y clonar. (El Lienzo 2D es otra cosa: sprites, gráficos de UI e imágenes sueltas.)
// Se pinta sobre el plano 2D (la imagen con las UV encima); la vista 3D muestra el resultado en vivo.
// Cada material guarda, por canal (color, rugosidad, metálico, emisión, oclusión), sus capas como imágenes
// en Recursos y una imagen final ya combinada, que es la que usan el juego, la exportación y el APK.
// v3.21: si el material usa nodos, la pintura entra al grafo como un nodo «Pintura» encima de lo que arman
// los nodos (matbake.js): se ve debajo mientras se pinta y al guardar se hornea todo junto en el material.
import * as THREE from 'three';
import { h, cell, group, btn, bar, select, chk, color, range } from '../editor/dom.js';
import { assets } from '../core/assets.js';
import { getProcTexture } from '../core/textures.js';
import * as MAT from '../core/materials.js';
import * as MD from './meshdata.js';
import * as MB from '../core/matbake.js';

// ---------------- pinceles ----------------
export const BRUSHES = [
  { id: 'suave', name: 'Suave', hard: 0, spacing: 0.1, flow: 0.45 },
  { id: 'duro', name: 'Duro', hard: 0.92, spacing: 0.06, flow: 1 },
  { id: 'lapiz', name: 'Lápiz', hard: 1, spacing: 0.05, flow: 1, crisp: true },
  { id: 'aero', name: 'Aerógrafo', hard: 0, spacing: 0.04, flow: 0.07 },
  { id: 'acuarela', name: 'Acuarela', hard: 0.15, spacing: 0.08, flow: 0.3, wet: true },
  { id: 'tiza', name: 'Tiza', hard: 0.55, spacing: 0.1, flow: 0.85, grain: 0.85, grainScale: 1.3, rot: true },
  { id: 'carbon', name: 'Carboncillo', hard: 0.3, spacing: 0.07, flow: 0.55, grain: 0.95, grainScale: 0.55, scatter: 0.06 },
  { id: 'seco', name: 'Pincel seco', hard: 0.7, spacing: 0.03, flow: 0.4, bristles: 26, rot: true },
  { id: 'esponja', name: 'Esponja', hard: 0.4, spacing: 0.2, flow: 0.75, grain: 1, grainScale: 2.6, rot: true, scatter: 0.15, sizeJitter: 0.25 },
  { id: 'spray', name: 'Salpicadura', hard: 1, spacing: 0.3, flow: 1, spray: 38 },
  // v3.21
  { id: 'rotulador', name: 'Rotulador', hard: 0.85, spacing: 0.04, flow: 0.35 },
  { id: 'tinta', name: 'Tinta', hard: 1, spacing: 0.03, flow: 1, crisp: true, ink: true },
  { id: 'oleo', name: 'Óleo', hard: 0.8, spacing: 0.04, flow: 0.9, bristles: 44, rot: true },
  { id: 'estuco', name: 'Estuco (muro)', hard: 0.5, spacing: 0.12, flow: 0.9, grain: 0.7, grainScale: 3.4, rot: true, scatter: 0.04 },
  { id: 'trama', name: 'Trama', hard: 1, spacing: 0.35, flow: 0.8, hatch: true },
  { id: 'puntos', name: 'Puntillismo', hard: 1, spacing: 0.4, flow: 1, spray: 10, dots: true },
];
// paletas (v3.21): se eligen en el cajón Color. «De la textura» saca los colores de la imagen abierta;
// «Mis colores» guarda los que el usuario agrega.
export const PALETAS = {
  basica: ['Básica', ['#000000', '#ffffff', '#7f7f7f', '#c8c8c8', '#8b5a2b', '#c49a6c', '#3d2b1f', '#aa3333', '#e0503c', '#f0a030', '#f5d547', '#5a9e3a', '#2f6e4a', '#3a6fd0', '#7ab8e8', '#7a3fa0']],
  valparaiso: ['Cerros de puerto', ['#f2c230', '#e9b44c', '#f08a24', '#d9534f', '#b03a2e', '#e57fa0', '#8e44ad', '#2e86c1', '#5dade2', '#45b39d', '#27ae60', '#f5e6c8', '#ded1b6', '#9c8b74', '#55524c', '#fdfdf8']],
  tierra: ['Tierra y piedra', ['#3b2a1e', '#5c4033', '#7b5b3a', '#9c7a54', '#b8956a', '#d2b48c', '#e6d3b3', '#6b6b5a', '#8a8a78', '#a9a28f', '#4e5b31', '#6f7d45', '#8c7853', '#a0522d', '#c2b280', '#e8e0d0']],
  pastel: ['Pastel', ['#ffd1dc', '#ffb7b2', '#ffdac1', '#fff1b8', '#e2f0cb', '#b5ead7', '#c7ceea', '#d5c6e0', '#f8e1f4', '#cce2cb', '#b6cfb6', '#97c1a9', '#fcb9aa', '#ffdbcc', '#ecd5e3', '#ffffff']],
  oxido: ['Metal y óxido', ['#1c1c1c', '#3a3a3a', '#5e5e5e', '#8c8c8c', '#b5b5b5', '#d9d9d9', '#4f3a2b', '#7a3e1d', '#a0522d', '#c1692e', '#d98b4a', '#8a6d3b', '#b08d57', '#5a7a7a', '#3f5f5f', '#b87333']],
  madera: ['Madera', ['#2b1a10', '#4a2c17', '#6b3f1f', '#8b5a2b', '#a0703f', '#b98953', '#d1a26a', '#e3c08f', '#5d4037', '#795548', '#8d6e63', '#a1887f', '#3e2723', '#c19a6b', '#deb887', '#f5deb3']],
};
export const BLENDS = { normal: ['Normal', 'source-over'], multiplicar: ['Multiplicar', 'multiply'], pantalla: ['Pantalla', 'screen'], superponer: ['Superponer', 'overlay'], 'luz-suave': ['Luz suave', 'soft-light'], oscurecer: ['Oscurecer', 'darken'], aclarar: ['Aclarar', 'lighten'], suma: ['Suma', 'lighter'], diferencia: ['Diferencia', 'difference'], color: ['Color', 'color'] };
const canvas = (w, hh = w) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; return c; };
/** suelta la memoria de un documento que ya no se usa (cada capa es una imagen grande en la memoria de video) */
function soltar(doc) {
  try { doc.tex?.dispose?.(); } catch { /* */ }
  for (const L of doc.layers || []) if (L.cv) { L.cv.width = 0; L.cv.height = 0; }
  for (const k of ['comp', 'buf', 'tmp', 'snap']) if (doc[k]) { doc[k].width = 0; doc[k].height = 0; }
  if (doc.under) { doc.under.width = 0; doc.under.height = 0; doc.under = null; }
}
// portapapeles de capas: se copia en una textura y se pega en otra (otro mapa, otro material u otra malla)
let layerClip = null;
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// textura de grano (papel/piedra) para pinceles ásperos; alfa = ruido
const grainCache = new Map();
function grainCanvas(scale, amount) {
  const k = scale.toFixed(2) + '|' + amount.toFixed(2); if (grainCache.has(k)) return grainCache.get(k);
  const S = 256, c = canvas(S), x = c.getContext('2d'), img = x.createImageData(S, S), cell = Math.max(2, 10 * scale);
  const g = []; for (let i = 0; i < 64 * 64; i++) g.push(Math.random());
  const val = (u, v) => { const iu = Math.floor(u), iv = Math.floor(v), fu = u - iu, fv = v - iv, a = g[(iu & 63) + (iv & 63) * 64], b = g[((iu + 1) & 63) + (iv & 63) * 64], c2 = g[(iu & 63) + ((iv + 1) & 63) * 64], d = g[((iu + 1) & 63) + ((iv + 1) & 63) * 64], su = fu * fu * (3 - 2 * fu), sv = fv * fv * (3 - 2 * fv); return a + (b - a) * su + (c2 - a) * sv + (a - b - c2 + d) * su * sv; };
  for (let y = 0; y < S; y++) for (let xx = 0; xx < S; xx++) {
    let n = 0, amp = 0.55, f = 1 / cell; for (let o = 0; o < 3; o++) { n += val(xx * f * 64 / S * (S / 64), y * f * 64 / S * (S / 64)) * amp; f *= 2.1; amp *= 0.5; }
    n += Math.random() * 0.18;
    const a = Math.max(0, Math.min(1, (n - amount * 0.55) / Math.max(0.15, 1 - amount * 0.55) * 1.4));
    const i = (y * S + xx) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 255; img.data[i + 3] = a * 255;
  }
  x.putImageData(img, 0, 0); grainCache.set(k, c); return c;
}
// máscara del pincel (blanco con alfa)
const maskCache = new Map();
function brushMask(b, r, hard) {
  const R = Math.max(0.5, r), k = b.id + '|' + R.toFixed(1) + '|' + hard.toFixed(2); if (maskCache.has(k)) return maskCache.get(k);
  if (maskCache.size > 80) maskCache.delete(maskCache.keys().next().value);
  const S = Math.ceil(R * 2) + 2, c = canvas(S), x = c.getContext('2d'), cx = S / 2;
  if (b.bristles) {
    seed = 11; x.fillStyle = '#fff';
    for (let i = 0; i < b.bristles; i++) { const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * R * 0.85, rr = Math.max(0.6, R * (0.06 + rnd() * 0.1)); x.globalAlpha = 0.5 + rnd() * 0.5; x.beginPath(); x.arc(cx + Math.cos(a) * d, cx + Math.sin(a) * d, rr, 0, 7); x.fill(); }
  } else if (b.hatch) {   // trama: líneas diagonales dentro del círculo
    x.save(); x.beginPath(); x.arc(cx, cx, R, 0, 7); x.clip(); x.strokeStyle = '#fff'; x.lineWidth = Math.max(1, R * 0.13);
    const paso = Math.max(2.5, R * 0.38); for (let k = -2 * R; k < 2 * R; k += paso) { x.beginPath(); x.moveTo(cx + k - R, cx - R); x.lineTo(cx + k + R, cx + R); x.stroke(); }
    x.restore();
  } else if (b.crisp || R < 1.2) { x.fillStyle = '#fff'; x.beginPath(); x.arc(cx, cx, R, 0, 7); x.fill(); }
  else {
    const gr = x.createRadialGradient(cx, cx, 0, cx, cx, R);
    if (b.wet) { gr.addColorStop(0, 'rgba(255,255,255,.45)'); gr.addColorStop(0.78, 'rgba(255,255,255,.7)'); gr.addColorStop(0.93, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
    else { gr.addColorStop(0, '#fff'); gr.addColorStop(Math.min(0.99, hard), '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)'); }
    x.fillStyle = gr; x.beginPath(); x.arc(cx, cx, R, 0, 7); x.fill();
  }
  maskCache.set(k, c); return c;
}
const tintCache = new Map();
function tinted(mask, col) {
  let m = tintCache.get(mask); if (!m) { m = new Map(); tintCache.set(mask, m); }
  if (m.has(col)) return m.get(col);
  const c = canvas(mask.width, mask.height), x = c.getContext('2d'); x.drawImage(mask, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height);
  if (m.size > 12) m.delete(m.keys().next().value); m.set(col, c); return c;
}

// ======================= documento de pintura =======================
class PaintDoc {
  constructor(res) {
    this.res = res; this.layers = []; this.active = 0;
    this.comp = canvas(res); this.cctx = this.comp.getContext('2d');
    this.buf = canvas(res); this.bctx = this.buf.getContext('2d');
    this.tmp = canvas(res); this.tctx = this.tmp.getContext('2d');
    this.snap = canvas(res); this.sctx = this.snap.getContext('2d');
    this.dab = canvas(8); this.dctx = this.dab.getContext('2d');
    this.tex = new THREE.CanvasTexture(this.comp); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.anisotropy = 4;
    this.undo = []; this.redo = []; this.stroke = null; this._texT = 0;
    this.under = null;   // v3.21: lo que arman los nodos del material debajo de la pintura (solo se ve, no se guarda)
  }
  addLayer(name, at = this.layers.length) {
    const c = canvas(this.res), L = { id: 'l' + Math.random().toString(36).slice(2, 8), name, cv: c, ctx: c.getContext('2d', { willReadFrequently: false }), opacity: 1, blend: 'normal', visible: true, lockAlpha: false, dirty: true, asset: null };
    this.layers.splice(at, 0, L); return L;
  }
  get L() { return this.layers[this.active]; }
  /** solo las capas, sin lo de los nodos (es lo que se guarda como pintura cuando el material usa nodos) */
  soloCapas() {
    const c = canvas(this.res), x = c.getContext('2d');
    for (const L of this.layers) { if (!L.visible) continue; x.globalAlpha = L.opacity; x.globalCompositeOperation = BLENDS[L.blend]?.[1] || 'source-over'; x.drawImage(L.cv, 0, 0); }
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; return c;
  }
  composite(useTmp = false) {
    const x = this.cctx; x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.clearRect(0, 0, this.res, this.res);
    if (this.under) { x.imageSmoothingEnabled = true; x.drawImage(this.under, 0, 0, this.res, this.res); }
    this.layers.forEach((L, i) => {
      if (!L.visible) return;
      x.globalAlpha = L.opacity; x.globalCompositeOperation = BLENDS[L.blend]?.[1] || 'source-over';
      x.drawImage(useTmp && i === this.active ? this.tmp : L.cv, 0, 0);
    });
    x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
    const now = performance.now();
    if (!this.stroke || now - this._texT > 70) { this.tex.needsUpdate = true; this._texT = now; }
  }
  // ---------- trazos ----------
  begin(tool, opt) {
    const L = this.L; if (!L) return false;
    this.sctx.clearRect(0, 0, this.res, this.res); this.sctx.drawImage(L.cv, 0, 0);   // para deshacer
    this.bctx.clearRect(0, 0, this.res, this.res);
    this.stroke = { tool, opt, last: null, rest: 0, box: [Infinity, Infinity, -Infinity, -Infinity], grab: null };
    if (tool === 'clonar') {   // estampado: el origen es la capa tal como estaba (snap) u otra imagen que da el editor
      const src = opt.cloneCv || this.snap;
      this.stroke.off = opt.cloneOff || [0, 0]; this.stroke.pat = this.dctx.createPattern(src, 'repeat');
    }
    return true;
  }
  grow(x, y, r) { const b = this.stroke.box; b[0] = Math.min(b[0], x - r - 2); b[1] = Math.min(b[1], y - r - 2); b[2] = Math.max(b[2], x + r + 2); b[3] = Math.max(b[3], y + r + 2); }
  /** sigue el trazo hasta (x, y) en píxeles de la imagen, con presión 0..1 */
  to(x, y, p = 1) {
    const S = this.stroke; if (!S) return;
    const o = S.opt, b = o.brush;
    let size = Math.max(0.5, o.size * (o.pSize ? 0.25 + 0.75 * p : 1));
    if (b.ink && S.last) { const v = Math.hypot(x - S.last[0], y - S.last[1]) / Math.max(1, o.size); S.inkK = (S.inkK ?? 1) * 0.7 + Math.max(0.35, 1 - v * 0.25) * 0.3; size *= S.inkK; }   // tinta: más fina cuanto más rápido
    if (!S.last) { S.last = [x, y]; this.dabAt(x, y, size, p); this.preview(); return; }
    const [lx, ly] = S.last, dx = x - lx, dy = y - ly, d = Math.hypot(dx, dy), step = Math.max(0.5, size * 2 * (S.tool === 'difuminar' ? 0.08 : b.spacing));
    let t = step - S.rest;
    while (t <= d) { this.dabAt(lx + dx * t / d, ly + dy * t / d, size, p); t += step; }
    S.rest = d - (t - step); S.last = [x, y];
    this.preview();
  }
  dabAt(x, y, r, p) {
    const S = this.stroke, o = S.opt, res = this.res;
    // simetría: el mismo toque reflejado en el centro de la imagen (izquierda-derecha y/o arriba-abajo)
    const pts = [[x, y]];
    if (S.tool !== 'difuminar') { if (o.symX) pts.push([res - x, y]); if (o.symY) for (const q of [...pts]) pts.push([q[0], res - q[1]]); }
    for (const [px, py] of pts) {
      // las UV se repiten: el pincel que cruza un borde aparece del otro lado
      const offs = [[0, 0]]; if (px - r < 0) offs.push([res, 0]); if (px + r > res) offs.push([-res, 0]); if (py - r < 0) offs.push([0, res]); if (py + r > res) offs.push([0, -res]);
      for (const [ox, oy] of offs) this.dabOne(px + ox, py + oy, r, p);
    }
  }
  dabOne(x, y, r, p) {
    const S = this.stroke, o = S.opt, b = o.brush;
    if (S.tool === 'difuminar') return this.smudge(x, y, r, o.opacity);
    const alpha = Math.min(1, o.flow * (o.pOpac ? p : 1));
    const ctx = this.bctx, clone = S.tool === 'clonar';
    if (b.spray && !clone) {
      ctx.fillStyle = S.tool === 'borrar' ? '#000' : o.color; ctx.globalAlpha = alpha;
      for (let i = 0; i < b.spray; i++) { const a = Math.random() * 6.283, dd = r * Math.sqrt(Math.random()) * (0.4 + 0.6 * Math.random()), rr = Math.max(0.5, r * (b.dots ? 0.07 + Math.random() * 0.06 : 0.025 + Math.random() * 0.05)); ctx.beginPath(); ctx.arc(x + Math.cos(a) * dd, y + Math.sin(a) * dd, rr, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1; this.grow(x, y, r); return;
    }
    let rr = r * (b.sizeJitter ? 1 - b.sizeJitter * Math.random() : 1);
    if (b.scatter) { x += (Math.random() - 0.5) * 2 * b.scatter * r * 4; y += (Math.random() - 0.5) * 2 * b.scatter * r * 4; }
    const mask = brushMask(b, rr, o.hard), st = tinted(mask, clone ? '#ffffff' : S.tool === 'borrar' ? '#000000' : o.color), W = st.width;
    if (b.grain || b.rot || clone) {
      if (this.dab.width < W) { this.dab.width = this.dab.height = W; }
      const dc = this.dctx; dc.setTransform(1, 0, 0, 1, 0, 0); dc.globalCompositeOperation = 'source-over'; dc.clearRect(0, 0, W, W);
      if (b.rot) { dc.translate(W / 2, W / 2); dc.rotate(Math.random() * 6.283); dc.translate(-W / 2, -W / 2); }
      dc.drawImage(st, 0, 0); dc.setTransform(1, 0, 0, 1, 0, 0);
      if (b.grain) {   // el grano queda fijo en la imagen (como el papel): por eso se ve áspero
        dc.globalCompositeOperation = 'destination-in';
        const gc = grainCanvas(b.grainScale || 1, b.grain), pat = dc.createPattern(gc, 'repeat');
        pat.setTransform(new DOMMatrix().translate(-(x - W / 2), -(y - W / 2)));
        dc.fillStyle = pat; dc.fillRect(0, 0, W, W); dc.globalCompositeOperation = 'source-over';
      }
      if (clone) {   // la forma del pincel se llena con los píxeles del origen, corridos por el desfase
        dc.globalCompositeOperation = 'source-in'; S.pat.setTransform(new DOMMatrix().translate(S.off[0] - (x - W / 2), S.off[1] - (y - W / 2)));
        dc.fillStyle = S.pat; dc.fillRect(0, 0, W, W); dc.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = alpha; ctx.drawImage(this.dab, 0, 0, W, W, x - W / 2, y - W / 2, W, W);
    } else { ctx.globalAlpha = alpha; ctx.drawImage(st, x - W / 2, y - W / 2); }
    ctx.globalAlpha = 1; this.grow(x, y, rr * 1.2 + (b.scatter ? r * 4 * b.scatter : 0));
  }
  smudge(x, y, r, k) {
    const S = this.stroke, L = this.L, W = Math.ceil(r * 2) + 2;
    if (!S.grab || S.grab.width !== W) { S.grab = canvas(W); S.gctx = S.grab.getContext('2d'); S.gctx.drawImage(L.cv, x - W / 2, y - W / 2, W, W, 0, 0, W, W); S.gtmp = canvas(W); return; }
    const t = S.gtmp.getContext('2d'); t.globalCompositeOperation = 'source-over'; t.clearRect(0, 0, W, W); t.drawImage(S.grab, 0, 0);
    t.globalCompositeOperation = 'destination-in'; t.drawImage(brushMask(BRUSHES[0], r, 0.2), 0, 0, W, W);
    L.ctx.globalAlpha = Math.min(1, k * 0.8); L.ctx.drawImage(S.gtmp, x - W / 2, y - W / 2); L.ctx.globalAlpha = 1;
    S.gctx.globalAlpha = 0.25; S.gctx.drawImage(L.cv, x - W / 2, y - W / 2, W, W, 0, 0, W, W); S.gctx.globalAlpha = 1;
    this.grow(x, y, r);
  }
  /** capa activa con el trazo encima (lo que se ve mientras se pinta) */
  preview() {
    const S = this.stroke, L = this.L; if (!S || !L) return;
    if (S.tool === 'difuminar') { this.composite(false); return; }
    const t = this.tctx; t.globalCompositeOperation = 'source-over'; t.globalAlpha = 1; t.clearRect(0, 0, this.res, this.res); t.drawImage(L.cv, 0, 0);
    t.globalAlpha = S.opt.opacity; t.globalCompositeOperation = S.tool === 'borrar' ? 'destination-out' : L.lockAlpha ? 'source-atop' : 'source-over';
    t.drawImage(this.buf, 0, 0); t.globalAlpha = 1; t.globalCompositeOperation = 'source-over';
    this.composite(true);
  }
  end() {
    const S = this.stroke, L = this.L; if (!S) return;
    if (S.tool !== 'difuminar') {
      L.ctx.globalAlpha = S.opt.opacity; L.ctx.globalCompositeOperation = S.tool === 'borrar' ? 'destination-out' : L.lockAlpha ? 'source-atop' : 'source-over';
      L.ctx.drawImage(this.buf, 0, 0); L.ctx.globalAlpha = 1; L.ctx.globalCompositeOperation = 'source-over';
    }
    this.pushUndo(L, S.box); this.stroke = null; L.dirty = true;
    this.composite(false); this.tex.needsUpdate = true;
  }
  cancel() { const S = this.stroke, L = this.L; if (!S) return; L.ctx.clearRect(0, 0, this.res, this.res); L.ctx.drawImage(this.snap, 0, 0); this.stroke = null; this.composite(false); }
  pushUndo(L, box) {
    const res = this.res, x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), x1 = Math.min(res, Math.ceil(box[2])), y1 = Math.min(res, Math.ceil(box[3]));
    if (x1 <= x0 || y1 <= y0) return;
    const w = x1 - x0, hh = y1 - y0, before = canvas(w, hh), after = canvas(w, hh);
    before.getContext('2d').drawImage(this.snap, x0, y0, w, hh, 0, 0, w, hh); after.getContext('2d').drawImage(L.cv, x0, y0, w, hh, 0, 0, w, hh);
    this.undo.push({ L, x: x0, y: y0, before, after }); if (this.undo.length > (window.app?.engine?.pol?.pinturaDeshacer || 30)) this.undo.shift(); this.redo.length = 0;
  }
  undoStep(redo = false) {
    const st = (redo ? this.redo : this.undo).pop(); if (!st) return false;
    const c = st.L.ctx; c.clearRect(st.x, st.y, st.before.width, st.before.height); c.drawImage(redo ? st.after : st.before, st.x, st.y);
    (redo ? this.undo : this.redo).push(st); st.L.dirty = true; this.composite(false); return true;
  }
  /** cubeta: rellena el área del mismo color (mirando la imagen combinada) o una isla UV entera */
  fill(x, y, opt, island) {
    const res = this.res; x = Math.floor(((x % res) + res) % res); y = Math.floor(((y % res) + res) % res);
    this.begin('pincel', { ...opt, flow: 1 }); const b = this.bctx;
    if (island) { b.fillStyle = opt.color; b.beginPath(); for (const poly of island) { poly.forEach(([u, v], i) => i ? b.lineTo(u * res, (1 - v) * res) : b.moveTo(u * res, (1 - v) * res)); b.closePath(); } b.fill(); b.lineWidth = 1.5; b.strokeStyle = opt.color; b.stroke(); this.stroke.box = [0, 0, res, res]; }
    else {
      const src = this.cctx.getImageData(0, 0, res, res).data, i0 = (y * res + x) * 4, r0 = src[i0], g0 = src[i0 + 1], b0 = src[i0 + 2], a0 = src[i0 + 3], tol = (opt.tolerance ?? 32) ** 2 * 3;
      const out = b.createImageData(res, res), seen = new Uint8Array(res * res), st = [x + y * res];
      const hex = opt.color.replace('#', ''), R = parseInt(hex.slice(0, 2), 16), G = parseInt(hex.slice(2, 4), 16), B = parseInt(hex.slice(4, 6), 16);
      const same = (p) => { const i = p * 4, dr = src[i] - r0, dg = src[i + 1] - g0, db = src[i + 2] - b0, da = src[i + 3] - a0; return dr * dr + dg * dg + db * db + da * da <= tol; };
      while (st.length) {
        const p = st.pop(); if (seen[p]) continue; seen[p] = 1; if (!same(p)) continue;
        const i = p * 4; out.data[i] = R; out.data[i + 1] = G; out.data[i + 2] = B; out.data[i + 3] = 255;
        const px = p % res, py = (p / res) | 0;
        if (px > 0) st.push(p - 1); if (px < res - 1) st.push(p + 1); if (py > 0) st.push(p - res); if (py < res - 1) st.push(p + res);
      }
      b.putImageData(out, 0, 0); this.stroke.box = [0, 0, res, res];
    }
    this.end();
  }
  pick(x, y) {
    const res = this.res; x = Math.floor(((x % res) + res) % res); y = Math.floor(((y % res) + res) % res);
    const d = this.cctx.getImageData(x, y, 1, 1).data; return '#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('');
  }
}

// ======================= vista 2D + paneles =======================
export class TexPaint {
  constructor(we) {
    this.we = we; this.app = we.app; this.open_ = false; this.doc = null; this.target = null;
    this.tool = 'pincel'; this.brush = BRUSHES[0];
    this.opt = { size: 18, opacity: 1, flow: BRUSHES[0].flow, hard: BRUSHES[0].hard, color: '#a33a2a', color2: '#ffffff', pSize: true, pOpac: false, tolerance: 32, fillMode: 'color', cloneFrom: 'capa', cloneMode: 'alineado', symX: false, symY: false };
    try { Object.assign(this.opt, JSON.parse(localStorage.getItem('nextco_tpaint') || '{}')); } catch { /* */ }
    this.brush = BRUSHES.find(b => b.id === this.opt.brushId) || BRUSHES[0];
    this.clone = { src: null, off: null }; this.cloneSetting = false; this.cloneImgs = new Map();
    this.recent = []; this.uvWire = true; this.view = { x: 0, y: 0, z: 1 }; this.sheetI = -1;
    this.build();
  }
  saveOpt() { try { localStorage.setItem('nextco_tpaint', JSON.stringify({ ...this.opt, brushId: this.brush.id })); } catch { /* */ } }
  build() {
    // v3.21: misma forma que el Lienzo 2D (barra arriba, herramientas a la izquierda, cajón de opciones a la derecha),
    // pero dentro de la mitad 2D: la otra mitad sigue siendo la vista 3D con el objeto.
    const tb = (ic, label, fn, key) => h('button', { class: 'tp-tool', title: label, 'aria-label': label, 'data-k': key || '', onclick: fn }, ic);
    this.sw = h('button', { class: 'tp-swatch', title: 'Color del pincel (X cambia al segundo)', 'aria-label': 'Color del pincel', onclick: () => this.pickColor() });
    this.sw2 = h('button', { class: 'tp-swatch tp-sw2', title: 'Segundo color: tócalo para cambiarlos (X)', 'aria-label': 'Segundo color', onclick: () => { [this.opt.color, this.opt.color2] = [this.opt.color2, this.opt.color]; this.saveOpt(); this.syncUI(); this.refreshPanel(); } });
    this.rail = h('div', { class: 'tp-rail' },
      tb('🖌', 'Pincel (B)', () => this.setTool('pincel'), 'pincel'), tb('⌫', 'Borrador (E)', () => this.setTool('borrar'), 'borrar'),
      tb('💧', 'Difuminar (S)', () => this.setTool('difuminar'), 'difuminar'), tb('⧉', 'Clonar: copia una parte de la imagen en otra (C; Ctrl/Alt + clic fija el origen)', () => this.setTool('clonar'), 'clonar'),
      tb('🪣', 'Rellenar (G)', () => this.setTool('rellenar'), 'rellenar'),
      tb('💉', 'Gotero (I)', () => this.setTool('gotero'), 'gotero'), tb('✋', 'Mover la vista (H o Espacio)', () => this.setTool('mano'), 'mano'),
      h('i', { class: 'tp-sep' }), tb('↶', 'Deshacer (Ctrl+Z)', () => this.undoStep()), tb('↷', 'Rehacer (Ctrl+Mayús+Z)', () => this.undoStep(true)),
      h('i', { class: 'tp-sep' }), this.sw, this.sw2);
    this.cv = h('canvas', { class: 'tp-cv' });
    this.sizeIn = h('input', { type: 'range', min: 1, max: 300, step: 1, value: this.opt.size, 'aria-label': 'Tamaño', oninput: (e) => { this.opt.size = +e.target.value; this.sizeOut.textContent = e.target.value + ' px'; this.draw(); }, onchange: () => this.saveOpt() });
    this.sizeOut = h('span', { class: 'tp-val' }, this.opt.size + ' px');
    this.opIn = h('input', { type: 'range', min: 0.02, max: 1, step: 0.01, value: this.opt.opacity, 'aria-label': 'Opacidad', oninput: (e) => { this.opt.opacity = +e.target.value; this.opOut.textContent = Math.round(e.target.value * 100) + ' %'; }, onchange: () => this.saveOpt() });
    this.opOut = h('span', { class: 'tp-val' }, Math.round(this.opt.opacity * 100) + ' %');
    this.chSel = h('select', { 'aria-label': 'Mapa que se pinta', onchange: (e) => this.openTarget(this.target?.mat, e.target.value) }, ...Object.entries(MAT.CHANNELS).map(([k, c]) => h('option', { value: k }, c.label)));
    this.saved = h('span', { class: 'tp-saved' }, '');
    this.srcBtn = h('button', { class: 'tp-src hidden', title: 'Elegir el punto de origen de Clonar (o Ctrl/Alt + clic)', onclick: () => this.armSource() }, '◎ Origen');
    this.symBtn = h('button', { class: 'tp-sym', title: 'Simetría: pinta también reflejado (izquierda-derecha)', 'aria-label': 'Simetría', onclick: () => { this.opt.symX = !this.opt.symX; this.saveOpt(); this.syncUI(); this.refreshPanel(); this.draw(); } }, '⇹');
    this.ladoBtn = h('button', { class: 'tp-lado-btn', title: 'Cajón de opciones: pinceles, colores, capas y mapa', 'aria-label': 'Opciones', onclick: () => this.toggleLado() }, '☰');
    this.bar = h('div', { class: 'tp-bar' }, h('b', { class: 'tp-tit', title: 'Editor de texturas: pinta las imágenes de los materiales de los objetos 3D' }, '🎨 Texturas'), this.ladoBtn, this.chSel,
      h('span', { class: 'tp-sl' }, '⌀', this.sizeIn, this.sizeOut), h('span', { class: 'tp-sl' }, '◐', this.opIn, this.opOut),
      h('label', { class: 'tp-chk' }, h('input', { type: 'checkbox', checked: this.uvWire, onchange: (e) => { this.uvWire = e.target.checked; this.draw(); } }), 'UV'),
      this.symBtn, this.srcBtn,
      h('button', { title: 'Encuadrar (F)', 'aria-label': 'Encuadrar', onclick: () => { this.fit(); this.draw(); } }, '⤢'), this.saved);
    // en un celular en vertical el cajón no cabe: pestañas que abren una hoja abajo
    this.tabs = h('div', { class: 'tp-tabs', role: 'tablist' }, ...['🖌 Pincel', '● Color', '▤ Capas', '◐ Mapa'].map((l, i) => h('button', { 'data-i': i, onclick: () => this.sheetTab(i) }, l)));
    this.sheet = h('div', { id: 'tp-sheet', class: 'hidden', role: 'dialog', 'aria-label': 'Opciones del editor de texturas' });
    this.avisoEl = h('div', { class: 'tp-aviso hidden' });
    this.side = h('div', { class: 'tp-side', 'aria-label': 'Opciones del editor de texturas' });
    this.el = h('section', { id: 'tpaint', class: 'hidden', 'aria-label': 'Editor de texturas' }, this.bar, this.tabs, h('div', { class: 'tp-main' }, this.rail, h('div', { class: 'tp-wrap' }, this.cv, this.avisoEl), this.side));
    document.getElementById('editor-ui').append(this.el, this.sheet);
    addEventListener('resize', () => { if (!document.body.classList.contains('ws-split-v')) this.sheetTab(-1); });
    if (window.ResizeObserver) new ResizeObserver(() => this.ajustarLado()).observe(this.el);
    this.secAbiertas = (() => { try { return JSON.parse(localStorage.getItem('nextco_tp_secs')) || {}; } catch { return {}; } })();
    this.bind(); this.syncUI();
  }
  // ---------- cajón de opciones (como el del Lienzo 2D) ----------
  /** ancho: el cajón queda fijo al lado del lienzo; angosto: se abre encima con ☰ */
  ajustarLado() {
    const w = this.el.offsetWidth, ancho = w >= 600, vert = document.body.classList.contains('ws-split-v');
    this.el.classList.toggle('tp-ancho', ancho && !vert);
    const ver = !vert && (this.ladoOn ?? ancho);
    if (ver !== this.el.classList.contains('tp-lado')) { this.el.classList.toggle('tp-lado', ver); if (ver) this.renderSide(); this.requestDraw(); }
    this.ladoBtn.classList.toggle('on', ver); this.ladoBtn.classList.toggle('hidden', vert);
  }
  toggleLado(on) {
    const ancho = this.el.offsetWidth >= 600, ver = this.el.classList.contains('tp-lado');
    this.ladoOn = on ?? !ver; if (this.ladoOn === ancho) this.ladoOn = null;   // vuelve a lo automático
    this.ajustarLado();
  }
  /** las opciones como secciones plegables (cajón del editor y panel «Editor de malla › Pintar») */
  secciones() {
    const sec = (t, kids) => { const k = t.replace(/^\S+\s/, ''), d = h('details', { class: 'tp-sec', open: this.secAbiertas[k] !== false || null }, h('summary', {}, t), ...kids.filter(Boolean)); d.addEventListener('toggle', () => { this.secAbiertas[k] = d.open; try { localStorage.setItem('nextco_tp_secs', JSON.stringify(this.secAbiertas)); } catch { /* */ } }); return d; };
    return this.partes().map(([t, kids]) => sec(t, kids));
  }
  ladoVisible() { return this.open_ && this.el.classList.contains('tp-lado'); }
  renderSide() {
    if (!this.ladoVisible()) return;
    const top = this.side.scrollTop, f = document.activeElement, enLado = this.side.contains(f), k = enLado ? [...this.side.querySelectorAll('button,input,select')].indexOf(f) : -1;
    this.side.replaceChildren(...this.secciones());
    this.side.scrollTop = top;
    if (k >= 0) { const e = this.side.querySelectorAll('button,input,select')[k]; if (e) { e.focus({ preventScroll: true }); if (this.app.pad?.foco?.actual === f) this.app.pad.foco.poner?.(e); } }
  }
  get isOpen() { return this.open_; }
  /** abre el editor con el material de la malla elegida (o el que pidió el panel de materiales) */
  async open() {
    if (!this.we.active) return;   // Pintura vive dentro del editor de malla: si se cerró (se cambió de espacio), no se abre tarde encima de otro
    this.open_ = true; this.el.classList.remove('hidden'); document.body.classList.add('tp-on');
    this.ajustarLado();
    const g = this.we.mpGroup?.() || this.app.objects.get(this.app.selected); const d = g?.userData.entity;
    if (d && d.type !== 'malla' && MAT.TIPOS_CON_MATERIAL.has(d.type)) {   // una figura (cubo, cilindro…): se pinta como malla editable
      this.aviso(`«${d.name}» es una figura. Para pintar su textura pasa a ser malla editable: conserva su material, su física y su lógica (se puede deshacer).`, [['▣ Convertir y pintar', async () => { this.aviso(null); if (await this.we.aMalla(g)) this.open(); }]]);
      this.drawEmpty(' '); return;
    }
    if (!d || d.type !== 'malla') { if (this.doc) { await this.flush(); await this.hornearYa(); if (this.doc) this.soltarMemoria(); } this.aviso('Elige un objeto 3D para pintar la textura de su material. (Para sprites e imágenes de la interfaz usa el Lienzo 2D.)'); this.drawEmpty(' '); this.renderSide(); return; }
    this.aviso(null);
    MAT.materialAlCrear(d); MAT.ensureMats(d);
    const want = this.we.paintTarget && d.mats.includes(this.we.paintTarget.mat) ? this.we.paintTarget : null; this.we.paintTarget = null;
    const slot = this.app.ui._matSlot?.[d.id] ?? 0;
    let mat = want?.mat || d.mats[Math.min(slot, d.mats.length - 1)];
    // ¿La pintura iría a un material que usan otros objetos? Con el material por
    // defecto (el de todo objeto nuevo) siempre se hace una copia propia; con uno
    // compartido a propósito se pregunta. Así nunca se pinta "sin querer" en otros.
    const mm = MAT.getMat(mat), otros = MAT.usuariosEnProyecto(mat, this.app) - 1, ranura = d.mats.indexOf(mat);
    if (mm && ranura >= 0 && (mm.isDefault || otros > 0)) {
      let copiar = !!mm.isDefault;
      if (!copiar) copiar = await new Promise((ok) => {
        const caja = this.app.ui.dialogo('¿Pintar un material compartido?',
          `El material «${mm.name}» lo usan otros ${otros} objeto(s). Si lo pintas, cambian todos.`,
          [['Solo este objeto (copia)', () => ok(true)], ['Pintar el compartido', () => ok(false)]]);
        this._pregunta = { caja, ok };   // si se sale de Pintura sin contestar, la pregunta se va con ella
      });
      this._pregunta = null;
      if (copiar === null || !this.open_) return;   // se salió de Pintura sin contestar: no se toca nada
      if (copiar) {
        mat = MAT.materialPropio(this.app, d, ranura);
        await this.app.updateEntity(d.id, { rebuild: true });
        this.app.ui.toast(mm.isDefault ? `Esta malla recibió su propio material («${MAT.getMat(mat).name}»): el de por defecto queda limpio para los objetos nuevos` : `Copia propia: «${MAT.getMat(mat).name}»`, 5000);
        window.nxLog?.('material propio', MAT.getMat(mat).name);
      }
    }
    // la malla necesita UV para pintar: si le faltan, se crean
    const m = d.mesh;
    if (!m.fuv || m.fuv.filter(Boolean).length < m.f.length) { MD.smartProject(m, m.f.map((_, i) => i).filter(fi => !(Array.isArray(m.fuv?.[fi]) && m.fuv[fi].length === m.f[fi].length))); this.we.rebuildMeshVisual(g, false); this.app.changed(); this.app.ui.toast('La malla no tenía UV: se crearon automáticas (ajústalas en el espacio UV)', 4000); }
    this.g = g;
    await this.openTarget(mat, want?.ch || this.target?.ch || 'color');
  }
  async close() {
    if (!this.open_) return; if (this._pregunta) { this._pregunta.caja.remove(); this._pregunta.ok(null); this._pregunta = null; }
    this.sheetTab(-1); this.open_ = false; this.el.classList.add('hidden'); document.body.classList.remove('tp-on');
    await this.flush();
    // v3.20: al salir de Pintura se sueltan las capas (cada una es una imagen grande que vive en la memoria de video
    // del celular). Ya quedaron guardadas: el material vuelve a usar la textura guardada y al volver se recargan.
    if (!this.open_ && this.doc) { await this.hornearYa(); if (!this.open_ && this.doc) this.soltarMemoria(); }
  }
  /** mensaje sobre el lienzo 2D, con botones (null lo esconde) */
  aviso(msg, acciones = []) {
    if (!msg) { this.avisoEl.classList.add('hidden'); return; }
    this.avisoEl.replaceChildren(h('p', {}, msg), ...acciones.map(([t, fn]) => h('button', { class: 'tp-go', onclick: fn }, t)));
    this.avisoEl.classList.remove('hidden');
  }
  // ---------- nodos: la pintura se hornea junto con el grafo ----------
  hornearPronto(ms = 1500) { clearTimeout(this._hb); const id = this.target?.mat; this._hbMat = id; this._hb = setTimeout(() => this.hornearYa(), ms); }
  async hornearYa() {
    clearTimeout(this._hb); const id = this._hbMat; this._hbMat = null; if (!id) return;
    this.saved.textContent = 'horneando…';
    const ok = await MB.hornear(this.app, id);
    if (this.saved.textContent === 'horneando…') this.saved.textContent = ok ? '✓ guardado' : '⚠ no se pudo hornear';
  }
  soltarMemoria() {
    const doc = this.doc, T = this.target; if (!doc) return;
    if (T) MAT.setLiveMap(T.mat, T.ch, null);
    soltar(doc);
    this.doc = null;
  }
  async openTarget(matId, ch = 'color') {
    if (!matId) return;
    if (this.doc && this.target && (this.target.mat !== matId || this.target.ch !== ch)) { await this.flush(); if (this._hbMat) await this.hornearYa(); MAT.setLiveMap(this.target.mat, this.target.ch, null); }
    const m = MAT.getMat(matId); if (!m) return;
    this.target = { mat: matId, ch }; this.chSel.value = ch;
    // v3.21: con nodos, la pintura va encima de lo que arman (nodo «Pintura»); antes se pisaban el uno al otro
    const nodos = !!(m.nodes?.on && MB.ENTRADA[ch]); this.nodos = nodos;
    const P = m.paint?.[ch], res = P?.res || this.resPref || 1024, doc = new PaintDoc(res);
    this.drawEmpty('Cargando la textura…');
    const loadImg = (u) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = u; });
    if (P?.layers?.length) {
      for (const pl of P.layers) {
        const L = doc.addLayer(pl.name); Object.assign(L, { opacity: pl.opacity ?? 1, blend: pl.blend || 'normal', visible: pl.visible !== false, lockAlpha: !!pl.lockAlpha, asset: pl.asset, dirty: false });
        if (pl.asset && assets.get(pl.asset)) { try { L.ctx.drawImage(await loadImg(await assets.url(pl.asset)), 0, 0, res, res); } catch { /* */ } }
      }
      doc.active = Math.min(P.active ?? doc.layers.length - 1, doc.layers.length - 1);
      if (P.cow) for (const L of doc.layers) { L.asset = null; L.dirty = true; }   // copia de un objeto duplicado: se guarda en imágenes propias
      if (nodos && !P.nodos) {   // pintura de antes de usar nodos: su «Base» taparía lo que arman los nodos
        const B = doc.layers.find(l => l.name === 'Base'); if (B?.visible) { B.visible = false; B.dirty = true; this.app.ui.toast('La capa «Base» quedó oculta: ahora la base la arman los nodos del material', 5000); }
        P.out = null;   // la imagen vieja (con todo combinado) sigue siendo la del nodo Imagen que ya tenía el grafo
      }
      if (!nodos && P.nodos && !doc.layers.some(l => l.name === 'Base' && l.visible)) {   // se apagaron los nodos: vuelve una base con el color del material
        const B = doc.addLayer('Base', 0), fc = ch === 'color' ? m.color : ch === 'emissive' ? '#000000' : '#ffffff'; B.ctx.fillStyle = fc; B.ctx.fillRect(0, 0, res, res); doc.active++;
      }
    } else if (nodos) {   // primera vez con nodos: solo una capa transparente; lo de debajo lo ponen los nodos
      doc.addLayer('Capa 1'); doc.active = 0;
      for (const L of doc.layers) L.dirty = true;
    } else {
      // primera vez: capa "Base" con lo que el material ya mostraba, y una capa vacía encima para pintar
      const base = doc.addLayer('Base'), key = m[MAT.CHANNELS[ch].key], x = base.ctx;
      const gray = (v) => { const c = Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0'); return '#' + c + c + c; };
      const fillCol = ch === 'color' ? m.color : ch === 'rough' ? gray(m.rough) : ch === 'metal' ? gray(m.metal) : ch === 'emissive' ? '#000000' : '#ffffff';
      x.fillStyle = fillCol; x.fillRect(0, 0, res, res);
      let img = null;
      if (key?.startsWith('img:')) { try { img = await loadImg(await assets.url(key.slice(4))); } catch { img = null; } }
      else if (key) img = getProcTexture(key)?.image || null;
      if (img) { x.imageSmoothingEnabled = !(img.width <= 128); if (ch === 'color') x.globalCompositeOperation = 'multiply'; x.drawImage(img, 0, 0, res, res); x.globalCompositeOperation = 'source-over'; }
      doc.addLayer('Capa 1'); doc.active = 1;
      // el valor del material pasa a la imagen: el número queda neutro (blanco / 1) para no multiplicarse dos veces
      const neutral = { color: { color: '#ffffff' }, rough: { rough: 1 }, metal: { metal: 1 }, emissive: { emissive: '#ffffff', emissiveStrength: m.emissiveStrength || 1 }, ao: {} }[ch];
      MAT.updateMat(matId, neutral, this.app);
      for (const L of doc.layers) L.dirty = true;
    }
    if (nodos) {
      MB.asegurarPintura(m.nodes, ch, P?.out ? 'img:' + P.out : '');
      MB.escalares(this.app, matId);   // la entrada del BSDF ahora viene de los nodos: el valor suelto queda neutro
      try { doc.under = await MB.debajo(m.nodes, ch, Math.min(512, res)); } catch (e) { console.warn(e); doc.under = null; }
    }
    if (!this.open_ || this.target?.mat !== matId || this.target?.ch !== ch) { soltar(doc); return; }   // se cerró o se cambió mientras cargaba
    if (this.doc && this.doc !== doc) soltar(this.doc);
    this.doc = doc; doc.composite(false); doc.tex.needsUpdate = true;
    MAT.setLiveMap(matId, ch, doc.tex);
    if (!P || P.cow || (nodos && !P.out)) await this.flush();
    this.fit(); this.draw(); this.syncUI(); this.refreshPanel();
  }
  setTool(t) {
    this.tool = t; if (t !== 'clonar') this.cloneSetting = false;
    if (t === 'clonar' && !this.clone.src && this.opt.cloneMode !== 'registrado') this.app.ui.toast(this.app.ui.status?.mode === 'touch' || matchMedia('(pointer: coarse)').matches ? 'Clonar: toca "◎ Origen" y luego el punto que quieres copiar; después pinta donde va la copia' : 'Clonar: Ctrl + clic (o Alt + clic) fija el origen; después pinta donde va la copia', 5000);
    this.syncUI(); this.we.updateShelf?.(); this.refreshPanel(); this.draw();
  }
  // ---------- clonar (se marca un origen y se pinta la copia en otro lugar) ----------
  armSource() { if (this.tool !== 'clonar') this.setTool('clonar'); this.cloneSetting = !this.cloneSetting; this.syncUI(); if (this.cloneSetting) this.app.ui.toast('Toca el punto de origen'); }
  setSource(ix, iy) {
    this.clone = { src: [ix, iy], off: null }; this.cloneSetting = false; this.syncUI(); this.draw();
    this.app.ui.toast('Origen fijado: ahora pinta donde quieres la copia');
  }
  /** imagen de origen del estampado; null = la capa activa tal como estaba al empezar el trazo */
  cloneCanvas() {
    const doc = this.doc, f = this.opt.cloneFrom || 'capa';
    if (f === 'todo') { const c = canvas(doc.res); c.getContext('2d').drawImage(doc.comp, 0, 0); return c; }
    if (f.startsWith('layer:')) { const L = doc.layers.find(l => l.id === f.slice(6)); return !L || L === doc.L ? null : L.cv; }
    if (f.startsWith('img:')) { const c = this.cloneImgs.get(f.slice(4) + '|' + doc.res); if (c) return c; this.loadCloneImg(f.slice(4)); return undefined; }
    return null;
  }
  async loadCloneImg(id) {
    const res = this.doc?.res; if (!res) return; const k = id + '|' + res; if (this.cloneImgs.has(k)) return;
    const c = await this.imageCanvas(id, res); if (!c) return this.app.ui.toast('No se pudo cargar esa imagen');
    if (this.cloneImgs.size > 6) this.cloneImgs.delete(this.cloneImgs.keys().next().value);
    this.cloneImgs.set(k, c); this.app.ui.toast('Imagen de origen lista');
  }
  /** una imagen de Recursos (o procedural) dibujada al tamaño de la textura */
  async imageCanvas(key, res) {
    let img = null;
    try {
      if (assets.get(key)) img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; assets.url(key).then(u => { im.src = u; }, no); });
      else img = getProcTexture(key)?.image || null;
    } catch { img = null; }
    if (!img) return null;
    const c = canvas(res), x = c.getContext('2d'); x.imageSmoothingEnabled = !(img.width <= 128); x.drawImage(img, 0, 0, res, res); return c;
  }
  /** desfase entre lo que se pinta y lo que se copia, según el modo */
  cloneOffsetAt(ix, iy) {
    const m = this.opt.cloneMode, src = this.clone.src;
    if (m === 'registrado') return [0, 0];
    if (!src) return null;
    if (m === 'fijo' || !this.clone.off) this.clone.off = [ix - src[0], iy - src[1]];
    return this.clone.off;
  }
  imageOptions() {
    const imgs = assets.list('image'), by = new Map();
    for (const a of imgs) { const f = /capas de pintura/i.test(a.folder || '') ? 'Capas de pintura' : /pintad/i.test(a.folder || '') ? 'Texturas pintadas' : /nodos/i.test(a.folder || '') ? 'Texturas de nodos' : 'Mis imágenes'; (by.get(f) || by.set(f, []).get(f)).push(a); }
    return [...by].map(([g, list]) => ({ group: g, items: list.map(a => ({ value: a.id, label: a.name })) }));
  }
  // ---------- capas entre texturas ----------
  copyLayer(L = this.doc?.L) {
    if (!L) return; const c = canvas(L.cv.width); c.getContext('2d').drawImage(L.cv, 0, 0);
    layerClip = { name: L.name, cv: c, opacity: L.opacity, blend: L.blend, from: this.target ? `${MAT.getMat(this.target.mat)?.name || ''} › ${MAT.CHANNELS[this.target.ch].label}` : '' };
    this.app.ui.toast(`Capa "${L.name}" copiada: pégala en otro mapa, material o malla`); this.refreshPanel();
  }
  pasteLayer(clip = layerClip) {
    const doc = this.doc; if (!doc || !clip) return;
    const n = doc.addLayer(clip.name, doc.active + 1); n.ctx.imageSmoothingEnabled = true; n.ctx.drawImage(clip.cv, 0, 0, doc.res, doc.res);
    Object.assign(n, { opacity: clip.opacity ?? 1, blend: clip.blend || 'normal', dirty: true }); doc.active++;
    doc.composite(); this.markDirty(); this.draw(); this.refreshPanel();
  }
  /** copia la capa activa a otro mapa u otro material de la malla, y abre ese destino */
  async sendLayer(mat, ch) {
    const L = this.doc?.L; if (!L) return; this.copyLayer(L); const clip = layerClip;
    await this.openTarget(mat, ch); this.pasteLayer(clip);
    this.app.ui.toast(`Capa "${clip.name}" copiada a ${MAT.getMat(mat)?.name} › ${MAT.CHANNELS[ch].label}`);
  }
  sendMenu(anchor) {
    const d = this.g?.userData.entity, T = this.target; if (!d || !T) return;
    const items = [];
    for (const id of new Set(d.mats || [])) { const m = MAT.getMat(id); if (!m) continue; for (const [ch, c] of Object.entries(MAT.CHANNELS)) { if (id === T.mat && ch === T.ch) continue; items.push({ label: `${m.name} › ${c.label}${m.paint?.[ch] ? ' ✓' : ''}`, fn: () => this.sendLayer(id, ch) }); } }
    this.app.ui.openMenu('tp-send', anchor, items.length ? items : [{ label: 'No hay otros mapas', disabled: true, fn() { } }]);
  }
  async importLayer(key) {
    const doc = this.doc; if (!doc || !key) return;
    if (key === '__subir') { const inp = h('input', { type: 'file', accept: 'image/*' }); inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const meta = await assets.add(f, 'Texturas'); this.importLayer(meta.id); }; inp.click(); return; }
    const c = await this.imageCanvas(key, doc.res); if (!c) return this.app.ui.toast('No se pudo cargar esa imagen');
    this.pasteLayer({ name: (assets.get(key)?.name || key).replace(/\.\w+$/, ''), cv: c });
    this.app.ui.toast('Imagen agregada como capa nueva');
  }
  setBrush(b) { this.brush = b; this.opt.flow = b.flow; this.opt.hard = b.hard; if (!['borrar', 'pincel', 'clonar'].includes(this.tool)) this.tool = 'pincel'; this.saveOpt(); this.syncUI(); this.refreshPanel(); }
  setColor(c, keep = true) { this.opt.color = c; if (keep) { this.recent = [c, ...this.recent.filter(x => x !== c)].slice(0, 8); } this.saveOpt(); this.syncUI(); this.refreshPanel(); }
  pickColor() { const inp = h('input', { type: 'color', value: this.opt.color }); inp.oninput = () => { this.opt.color = inp.value; this.syncUI(); }; inp.onchange = () => this.setColor(inp.value); inp.click(); }
  syncUI() {
    this.rail.querySelectorAll('.tp-tool').forEach(b => b.classList.toggle('on', b.dataset.k === this.tool));
    this.sw.style.background = this.opt.color; this.sw2.style.background = this.opt.color2;
    this.srcBtn.classList.toggle('hidden', this.tool !== 'clonar'); this.srcBtn.classList.toggle('on', this.cloneSetting);
    this.symBtn.classList.toggle('on', !!(this.opt.symX || this.opt.symY));
    this.sizeIn.value = this.opt.size; this.sizeOut.textContent = Math.round(this.opt.size) + ' px';
    this.opIn.value = this.opt.opacity; this.opOut.textContent = Math.round(this.opt.opacity * 100) + ' %';
  }
  refreshPanel() { clearTimeout(this._rp); this._rp = setTimeout(() => { if (this.we.active && this.we.tab === 'pintar' && this.app.ui.dockOpen?.('right')) this.app.ui.renderInspector(true); if (this.sheetI >= 0) this.renderSheet(); this.renderSide(); }, 30); }
  sheetTab(i) {
    this.sheetI = i === this.sheetI ? -1 : i;
    this.tabs.querySelectorAll('button').forEach(b => b.classList.toggle('on', +b.dataset.i === this.sheetI));
    if (this.sheetI < 0) { this.sheet.classList.add('hidden'); return; }
    this.renderSheet(); this.sheet.classList.remove('hidden');
  }
  renderSheet() {
    const groups = this.panel(), g = groups[Math.min(this.sheetI, groups.length - 1)];
    if (!g) return;
    this.sheet.replaceChildren(h('div', { class: 'sheet-h' }, h('span', {}, ['Pincel', 'Color', 'Capas', 'Material y mapa'][this.sheetI] || ''), h('button', { onclick: () => this.sheetTab(-1) }, 'Cerrar')), g);
  }
  undoStep(redo) { if (this.doc?.undoStep(redo)) { this.markDirty(); this.draw(); this.refreshPanel(); } else this.app.ui.toast(redo ? 'Nada que rehacer' : 'Nada que deshacer'); }
  markDirty() { this.saved.textContent = '● sin guardar'; clearTimeout(this._sv); this._sv = setTimeout(() => this.flush(), 1200); }
  /** guarda las capas cambiadas y la imagen final en Recursos, y conecta la imagen final al material */
  flush() {   // los guardados van en fila: el que espera un guardado recibe el último
    clearTimeout(this._sv);
    this._flushP = (this._flushP || Promise.resolve()).then(() => this._flush()).catch(() => {});
    return this._flushP;
  }
  async _flush() {
    const doc = this.doc, T = this.target; if (!doc || !T) return;
    const m = MAT.getMat(T.mat); if (!m) return;
    try {
      const toBlob = (c) => new Promise(r => c.toBlob(r, 'image/png'));
      const save = async (cv, id, name, folder) => {
        const blob = await toBlob(cv); if (!blob) return id;
        const old = id && assets.get(id);
        if (old) { await assets.put({ ...old, name, size: blob.size, type: 'image/png' }, await blob.arrayBuffer()); return id; }
        return (await assets.add(new File([blob], name, { type: 'image/png' }), folder)).id;
      };
      const safe = (s) => s.replace(/[^\wÀ-ſ -]/g, '').trim() || 'material';
      for (const L of doc.layers) if (L.dirty || !L.asset) { L.asset = await save(L.cv, L.asset, `${safe(m.name)}_${T.ch}_${safe(L.name)}.png`, 'Capas de pintura'); L.dirty = false; }
      doc.composite(false);
      const P = m.paint?.[T.ch] || {};
      if (P.cow) { P.out = null; delete P.cow; }
      const nodos = !!(m.nodes?.on && MB.ENTRADA[T.ch]);
      if (nodos) {   // con nodos se guarda solo la pintura (transparente donde no hay) y se hornea con el grafo
        const solo = doc.soloCapas();
        P.out = await save(solo, P.out, `${safe(m.name)}_${MAT.CHANNELS[T.ch].label}_pintura.png`, 'Texturas pintadas'); solo.width = solo.height = 0;
        P.nodos = true;
      } else { P.out = await save(doc.comp, P.out, `${safe(m.name)}_${MAT.CHANNELS[T.ch].label}.png`, 'Texturas pintadas'); delete P.nodos; }
      P.res = doc.res; P.active = doc.active;
      P.layers = doc.layers.map(L => ({ name: L.name, asset: L.asset, opacity: L.opacity, blend: L.blend, visible: L.visible, lockAlpha: L.lockAlpha }));
      m.paint = { ...(m.paint || {}), [T.ch]: P };
      const key = 'img:' + P.out; MAT.forgetTexture(key); MB.olvidarImagen(key);
      if (nodos) { MB.asegurarPintura(m.nodes, T.ch, key); this.hornearPronto(6000); }   // mientras se pinta no se hornea (se ve en vivo); al salir, sí
      else if (m[MAT.CHANNELS[T.ch].key] !== key) MAT.updateMat(T.mat, { [MAT.CHANNELS[T.ch].key]: key }, this.app);
      this.app.changed();
      this.saved.textContent = nodos ? '✓ guardado (se hornea con los nodos)' : '✓ guardado';
    } catch (e) { console.error(e); this.saved.textContent = '⚠ no se pudo guardar'; }
  }
  // ---------- vista ----------
  rect() { return this.cv.getBoundingClientRect(); }
  fit() { const r = this.rect(), z = (parseFloat(document.documentElement.style.zoom) || 1), w = r.width / z, hh = r.height / z, res = this.doc?.res || 1024; const k = Math.min(w, hh) * 0.92 / res; this.view = { z: k, x: (w - res * k) / 2, y: (hh - res * k) / 2 }; }
  toImg(cx, cy) { const r = this.rect(), z = (parseFloat(document.documentElement.style.zoom) || 1); return [((cx - r.left) / z - this.view.x) / this.view.z, ((cy - r.top) / z - this.view.y) / this.view.z]; }
  drawEmpty(msg) { this.draw(msg); }
  draw(msg) {
    if (!this.open_) return;
    const z = (parseFloat(document.documentElement.style.zoom) || 1), r = this.rect(), dpr = (window.devicePixelRatio || 1);
    const W = Math.max(1, Math.round(r.width * dpr)), H = Math.max(1, Math.round(r.height * dpr));
    if (this.cv.width !== W || this.cv.height !== H) { this.cv.width = W; this.cv.height = H; }
    const x = this.cv.getContext('2d'), s = dpr * z;   // píxeles del lienzo por unidad de la vista
    x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#26282c'; x.fillRect(0, 0, W, H);
    const doc = this.doc;
    if (!doc || msg) { x.fillStyle = '#cfd6dc'; x.font = `${13 * dpr}px sans-serif`; x.textAlign = 'center'; x.fillText(msg || '', W / 2, H / 2); return; }
    const V = this.view, ox = V.x * s, oy = V.y * s, sz = doc.res * V.z * s;
    // fondo a cuadros (transparencia)
    x.save(); x.beginPath(); x.rect(ox, oy, sz, sz); x.clip();
    const q = Math.max(6, 12 * dpr); for (let yy = 0; yy * q < sz; yy++) for (let xx = 0; xx * q < sz; xx++) { x.fillStyle = (xx + yy) % 2 ? '#8a8a8a' : '#b4b4b4'; x.fillRect(ox + xx * q, oy + yy * q, q, q); }
    x.imageSmoothingEnabled = V.z * s < 2.5; x.drawImage(doc.comp, ox, oy, sz, sz); x.restore();
    x.strokeStyle = '#000'; x.lineWidth = 1; x.strokeRect(ox - 0.5, oy - 0.5, sz + 1, sz + 1);
    // UV de la malla encima
    const d = this.g?.userData.entity;
    if (this.uvWire && d?.mesh?.fuv) {
      x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = Math.max(1, dpr * 0.8); x.beginPath();
      const ran = new Set((d.mats || []).map((id, i) => id === this.target?.mat ? i : -1).filter(i => i >= 0)), FM = Array.isArray(d.mesh.fmat) && d.mesh.fmat.length === d.mesh.f.length;
      d.mesh.f.forEach((f, fi) => { const u = d.mesh.fuv[fi]; if (!u || (FM && ran.size && !ran.has(d.mesh.fmat[fi] | 0))) return; u.forEach((p, i) => { const px = ox + p[0] * sz, py = oy + (1 - p[1]) * sz; i ? x.lineTo(px, py) : x.moveTo(px, py); }); x.closePath(); });   // solo las caras de este material
      x.stroke();
    }
    // cursor del pincel
    // origen del estampado: una mira donde se está copiando
    if (this.tool === 'clonar' && this.clone.src && this.opt.cloneMode !== 'registrado') {
      const k = V.z * s, off = doc.stroke?.off || (this.opt.cloneMode === 'alineado' ? this.clone.off : null);
      const p = off && this.hover ? [this.hover[0] - off[0], this.hover[1] - off[1]] : this.clone.src;
      const cx = ox + p[0] * k, cy = oy + p[1] * k, rr = Math.max(4 * dpr, this.opt.size * k);
      for (const [col, w] of [['rgba(0,0,0,.7)', 3 * dpr], ['#ffd84a', 1.4 * dpr]]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, rr, 0, 7); x.moveTo(cx - rr - 6 * dpr, cy); x.lineTo(cx - rr * 0.4, cy); x.moveTo(cx + rr * 0.4, cy); x.lineTo(cx + rr + 6 * dpr, cy); x.moveTo(cx, cy - rr - 6 * dpr); x.lineTo(cx, cy - rr * 0.4); x.moveTo(cx, cy + rr * 0.4); x.lineTo(cx, cy + rr + 6 * dpr); x.stroke(); }
    }
    // eje de simetría
    if (this.opt.symX || this.opt.symY) { x.save(); x.setLineDash([6 * dpr, 5 * dpr]); x.strokeStyle = 'rgba(80,200,255,.8)'; x.lineWidth = dpr; x.beginPath(); if (this.opt.symX) { x.moveTo(ox + sz / 2, oy); x.lineTo(ox + sz / 2, oy + sz); } if (this.opt.symY) { x.moveTo(ox, oy + sz / 2); x.lineTo(ox + sz, oy + sz / 2); } x.stroke(); x.restore(); }
    if (this.hover && ['pincel', 'borrar', 'difuminar', 'clonar'].includes(this.tool)) {
      const [ix, iy] = this.hover; x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = dpr; x.beginPath(); x.arc(ox + ix * V.z * s, oy + iy * V.z * s, Math.max(2, this.opt.size * V.z * s), 0, 7); x.stroke();
      x.strokeStyle = 'rgba(0,0,0,.6)'; x.beginPath(); x.arc(ox + ix * V.z * s, oy + iy * V.z * s, Math.max(2, this.opt.size * V.z * s) + dpr, 0, 7); x.stroke();
    }
  }
  requestDraw() { if (this._raf) return; this._raf = requestAnimationFrame(() => { this._raf = 0; this.draw(); }); }
  // ---------- islas UV (para la cubeta en modo isla) ----------
  islandAt(ix, iy) {
    const d = this.g?.userData.entity, m = d?.mesh; if (!m?.fuv || !this.doc) return null;
    const res = this.doc.res, u = ix / res, v = 1 - iy / res;
    const inPoly = (pts) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > v) !== (yj > v) && u < (xj - xi) * (v - yi) / (yj - yi) + xi) c = !c; } return c; };
    const fi = m.f.findIndex((_, i) => m.fuv[i] && inPoly(m.fuv[i])); if (fi < 0) return null;
    // isla = caras unidas en el plano UV (comparten una arista con las mismas coordenadas UV)
    const key = (p) => p[0].toFixed(5) + ',' + p[1].toFixed(5), byEdge = new Map();
    m.f.forEach((f, i) => { const u = m.fuv[i]; if (!u) return; for (let k = 0; k < f.length; k++) { const a = key(u[k]), b = key(u[(k + 1) % f.length]), e = a < b ? a + '|' + b : b + '|' + a; (byEdge.get(e) || byEdge.set(e, []).get(e)).push(i); } });
    const seen = new Set([fi]), st = [fi];
    while (st.length) { const c = st.pop(), f = m.f[c], u = m.fuv[c]; for (let k = 0; k < f.length; k++) { const a = key(u[k]), b = key(u[(k + 1) % f.length]), e = a < b ? a + '|' + b : b + '|' + a; for (const o of byEdge.get(e) || []) if (!seen.has(o)) { seen.add(o); st.push(o); } } }
    return [...seen].map(i => m.fuv[i]);
  }
  // ---------- entrada ----------
  bind() {
    const ptrs = new Map(); let gesture = null, painting = null, panning = null, space = false;
    const pressure = (e) => e.pointerType === 'pen' ? Math.max(0.05, e.pressure || 0.5) : 1;
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.doc) return;
      clearTimeout(this._hb);   // no hornear en medio de un trazo (al terminar, el guardado lo vuelve a programar)
      e.preventDefault(); try { this.cv.setPointerCapture(e.pointerId); } catch { /* */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {   // dos dedos: zoom y mover (si recién empezó un trazo, se descarta)
        if (painting && performance.now() - painting.t < 250) this.doc.cancel(); else if (painting) { this.doc.end(); this.markDirty(); }
        painting = null; const [a, b] = [...ptrs.values()];
        gesture = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, v: { ...this.view } }; return;
      }
      if (ptrs.size > 2) return;
      const [ix, iy] = this.toImg(e.clientX, e.clientY);
      if (e.button === 1 || e.button === 2 || this.tool === 'mano' || space) { panning = { x: e.clientX, y: e.clientY, v: { ...this.view } }; return; }
      if (this.tool === 'clonar') {
        if (e.ctrlKey || e.altKey || this.cloneSetting || (!this.clone.src && this.opt.cloneMode !== 'registrado')) {
          this.setSource(ix, iy); return;
        }
        const cv = this.cloneCanvas(); if (cv === undefined) return this.app.ui.toast('Cargando la imagen de origen… vuelve a intentar');
        if (!this.doc.L?.visible) return this.app.ui.toast('La capa activa está oculta');
        this.doc.begin('clonar', { ...this.opt, brush: this.brush, cloneCv: cv, cloneOff: this.cloneOffsetAt(ix, iy) }); painting = { t: performance.now() };
        this.doc.to(ix, iy, pressure(e)); this.requestDraw(); return;
      }
      if (this.tool === 'gotero' || e.ctrlKey) { this.setColor(this.doc.pick(ix, iy)); return; }
      if (this.tool === 'rellenar') {
        const isl = this.opt.fillMode === 'isla' ? this.islandAt(ix, iy) : null;
        if (this.opt.fillMode === 'isla' && !isl) return this.app.ui.toast('Toca dentro de una isla UV');
        this.doc.fill(ix, iy, { ...this.opt, brush: this.brush }, isl); this.markDirty(); this.draw(); this.refreshPanel(); return;
      }
      if (!this.doc.L?.visible) return this.app.ui.toast('La capa activa está oculta');
      this.doc.begin(this.tool, { ...this.opt, brush: this.brush, color: this.opt.color }); painting = { t: performance.now() };
      this.doc.to(ix, iy, pressure(e)); this.requestDraw();
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!this.doc) return;
      const P = ptrs.get(e.pointerId); if (P) { P.x = e.clientX; P.y = e.clientY; }
      this.hover = this.toImg(e.clientX, e.clientY);
      const z = parseFloat(document.documentElement.style.zoom) || 1;
      if (gesture && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, r = this.rect();
        const k = Math.max(0.05, Math.min(40, gesture.v.z * d / Math.max(1, gesture.d))), lx = (gesture.cx - r.left) / z, ly = (gesture.cy - r.top) / z;
        const ix = (lx - gesture.v.x) / gesture.v.z, iy = (ly - gesture.v.y) / gesture.v.z;
        this.view = { z: k, x: (cx - r.left) / z - ix * k, y: (cy - r.top) / z - iy * k }; this.requestDraw(); return;
      }
      if (panning) { this.view.x = panning.v.x + (e.clientX - panning.x) / z; this.view.y = panning.v.y + (e.clientY - panning.y) / z; this.requestDraw(); return; }
      if (painting) {
        const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
        for (const ev of evs.length ? evs : [e]) { const [ix, iy] = this.toImg(ev.clientX, ev.clientY); this.doc.to(ix, iy, pressure(ev)); }
      }
      this.requestDraw();
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (gesture && ptrs.size < 2) gesture = null;
      if (panning && !ptrs.size) panning = null;
      if (painting && !ptrs.size) { this.doc.end(); painting = null; this.markDirty(); this.requestDraw(); this.refreshPanel(); }
    };
    this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up);
    this.cv.addEventListener('pointerleave', () => { this.hover = null; this.requestDraw(); });
    this.cv.addEventListener('contextmenu', (e) => e.preventDefault());
    this.cv.addEventListener('wheel', (e) => {
      if (!this.doc) return; e.preventDefault();
      const z = parseFloat(document.documentElement.style.zoom) || 1, r = this.rect(), lx = (e.clientX - r.left) / z, ly = (e.clientY - r.top) / z;
      const ix = (lx - this.view.x) / this.view.z, iy = (ly - this.view.y) / this.view.z, k = Math.max(0.05, Math.min(40, this.view.z * Math.exp(-e.deltaY * 0.0015)));
      this.view = { z: k, x: lx - ix * k, y: ly - iy * k }; this.requestDraw();
    }, { passive: false });
    // teclas con el ratón encima del editor
    addEventListener('keydown', (e) => {
      if (!this.open_ || !this.hoverEl || e.target.closest?.('input,textarea,select')) return;
      const k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (k === ' ') { space = true; stop(); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { stop(); this.undoStep(e.shiftKey); return; }
      if ((e.ctrlKey || e.metaKey) && k === 'y') { stop(); this.undoStep(true); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const T = { b: 'pincel', e: 'borrar', s: 'difuminar', c: 'clonar', g: 'rellenar', i: 'gotero', h: 'mano' }[k];
      if (T) { stop(); this.setTool(T); return; }
      if (k === '[' || k === ']') { stop(); this.opt.size = Math.max(1, Math.min(300, Math.round(this.opt.size * (k === ']' ? 1.15 : 1 / 1.15)))); this.syncUI(); this.draw(); return; }
      if (k === 'x') { stop(); [this.opt.color, this.opt.color2] = [this.opt.color2, this.opt.color]; this.syncUI(); this.refreshPanel(); return; }
      if (k === 'f') { stop(); this.fit(); this.draw(); return; }
      if (/^[0-9]$/.test(k)) { stop(); this.opt.opacity = k === '0' ? 1 : +k / 10; this.syncUI(); return; }
    }, true);
    addEventListener('keyup', (e) => { if (e.key === ' ') space = false; });
    this.el.addEventListener('pointerenter', () => { this.hoverEl = true; });
    this.el.addEventListener('pointerleave', () => { this.hoverEl = false; });
    addEventListener('resize', () => { if (this.open_) this.requestDraw(); });
    if (window.ResizeObserver) new ResizeObserver(() => { if (this.open_) { if (!this._fitted && this.doc) { this.fit(); this._fitted = true; } this.requestDraw(); } }).observe(this.cv);
  }

  // ======================= opciones: pincel, color, capas, mapa =======================
  // Las mismas secciones se ven en el cajón del editor (como el Lienzo 2D), en la hoja de abajo (celular en vertical)
  // y en el panel «Editor de malla › Pintar» de la derecha.
  panel() { return this.partes().map(([t, kids]) => group(t, ...kids.filter(Boolean))); }
  /** colores de la paleta elegida */
  coloresPaleta() {
    const k = this.opt.paleta || 'basica';
    if (k === 'mias') return this.opt.mias || [];
    if (k === 'textura') return this.colTextura || (this.colTextura = this.extraerColores());
    return (PALETAS[k] || PALETAS.basica)[1];
  }
  /** los colores más usados de la imagen abierta (para retocar con los mismos tonos) */
  extraerColores(n = 16) {
    const doc = this.doc; if (!doc) return [];
    const S = 64, c = canvas(S), x = c.getContext('2d'); x.drawImage(doc.comp, 0, 0, S, S);
    const d = x.getImageData(0, 0, S, S).data, cuenta = new Map(); c.width = c.height = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i + 3] < 128) continue; const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4); const e = cuenta.get(k) || [0, 0, 0, 0]; e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; cuenta.set(k, e); }
    const orden = [...cuenta.values()].sort((a, b) => b[0] - a[0]), out = [];
    for (const [nn, r, g, b] of orden) {
      const c3 = [r / nn, g / nn, b / nn]; if (out.some(o => Math.abs(o[0] - c3[0]) + Math.abs(o[1] - c3[1]) + Math.abs(o[2] - c3[2]) < 40)) continue;
      out.push(c3); if (out.length >= n) break;
    }
    return out.map(c3 => '#' + c3.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''));
  }
  partes() {
    const doc = this.doc, o = this.opt, m = this.target && MAT.getMat(this.target.mat), isGray = this.target && !MAT.CHANNELS[this.target.ch].color;
    if (!doc || !m) return [['🎨 Editor de texturas', [h('p', { class: 'dim' }, 'Elige un objeto 3D: la textura de su material se pinta en el lienzo 2D, con capas, pinceles y paletas, y se ve en la vista 3D.'), h('div', { class: 'gf' }, 'Para sprites, íconos y gráficos de la interfaz usa el Lienzo 2D.')]]];
    const TOOLN = { pincel: '🖌 Pincel', borrar: '⌫ Borrador', difuminar: '💧 Difuminar', clonar: '⧉ Clonar', rellenar: '🪣 Rellenar', gotero: '💉 Gotero', mano: '✋ Mover la vista' };
    // pinceles con su muestra
    const grid = ['pincel', 'borrar', 'clonar'].includes(this.tool) ? h('div', { class: 'tp-brushes' }, ...BRUSHES.map(b => {
      const c = canvas(84, 30); sample(c, b); return h('button', { class: 'tp-brush' + (b === this.brush ? ' on' : ''), title: b.name, 'aria-label': 'Pincel ' + b.name, onclick: () => this.setBrush(b) }, c, h('small', {}, b.name));
    })) : null;
    const cloneCells = this.tool !== 'clonar' ? [] : [
      h('div', { class: 'gf' }, this.clone.src || o.cloneMode === 'registrado' ? 'Pinta donde quieres la copia. El círculo amarillo muestra de dónde se está copiando.' : 'Primero marca el punto que se copia: Ctrl + clic, Alt + clic o el botón ◎. Después pinta donde va la copia.'),
      o.cloneMode === 'registrado' ? null : bar(btn(this.cloneSetting ? '◎ Toca el origen…' : '◎ Elegir el origen', () => this.armSource()), this.clone.src ? btn('Reiniciar desfase', () => { this.clone.off = null; this.app.ui.toast('El próximo trazo vuelve a empezar en el origen'); this.draw(); }) : null),
      cell('Copiar desde', select([{ value: 'capa', label: 'Esta capa' }, { value: 'todo', label: 'La imagen visible (todas las capas)' },
        { group: 'Otra capa de esta textura', items: doc.layers.filter(l => l !== doc.L).map(l => ({ value: 'layer:' + l.id, label: l.name })) },
        ...this.imageOptions().map(g => ({ group: 'Otra imagen › ' + g.group, items: g.items.map(i => ({ value: 'img:' + i.value, label: i.label })) }))].filter(o => !o.group || o.items.length),
        o.cloneFrom, (v) => { o.cloneFrom = v; this.saveOpt(); if (v.startsWith('img:')) this.loadCloneImg(v.slice(4)); })),
      cell('Modo', select([{ value: 'alineado', label: 'Alineado (el desfase se mantiene)' }, { value: 'fijo', label: 'Fijo (cada trazo empieza en el origen)' }, { value: 'registrado', label: 'Misma posición (copia el mismo lugar)' }], o.cloneMode, (v) => { o.cloneMode = v; this.clone.off = null; this.saveOpt(); this.draw(); this.refreshPanel(); }))];
    const pincel = [
      ...cloneCells, grid,
      this.tool === 'mano' || this.tool === 'gotero' ? null : cell('Tamaño', ...range(o.size, 1, 300, 1, (v, fin) => { o.size = v; this.syncUI(); if (fin) this.saveOpt(); }, (v) => Math.round(v) + ' px')),
      this.tool === 'mano' || this.tool === 'gotero' ? null : cell('Opacidad', ...range(o.opacity, 0.02, 1, 0.01, (v, fin) => { o.opacity = v; this.syncUI(); if (fin) this.saveOpt(); }, (v) => Math.round(v * 100) + ' %')),
      ['pincel', 'borrar', 'clonar'].includes(this.tool) ? cell('Flujo', ...range(o.flow, 0.01, 1, 0.01, (v, fin) => { o.flow = v; if (fin) this.saveOpt(); }, (v) => Math.round(v * 100) + ' %')) : null,
      ['pincel', 'borrar', 'clonar'].includes(this.tool) ? cell('Dureza', ...range(o.hard, 0, 1, 0.01, (v, fin) => { o.hard = v; if (fin) this.saveOpt(); }, (v) => Math.round(v * 100) + ' %')) : null,
      ['pincel', 'borrar', 'clonar', 'difuminar'].includes(this.tool) ? cell('Simetría', h('label', { class: 'tp-chk' }, chk(o.symX, (v) => { o.symX = v; this.saveOpt(); this.syncUI(); this.draw(); }), '↔'), h('label', { class: 'tp-chk' }, chk(o.symY, (v) => { o.symY = v; this.saveOpt(); this.syncUI(); this.draw(); }), '↕')) : null,
      ['pincel', 'borrar', 'clonar'].includes(this.tool) ? cell('Presión', h('label', { class: 'tp-chk' }, chk(o.pSize, (v) => { o.pSize = v; this.saveOpt(); }), 'tamaño'), h('label', { class: 'tp-chk' }, chk(o.pOpac, (v) => { o.pOpac = v; this.saveOpt(); }), 'opacidad')) : null,
      this.tool === 'rellenar' ? cell('Rellenar', select([{ value: 'color', label: 'Área del mismo color' }, { value: 'isla', label: 'Isla UV entera (una pieza)' }], o.fillMode, (v) => { o.fillMode = v; this.saveOpt(); })) : null,
      this.tool === 'rellenar' && o.fillMode === 'color' ? cell('Tolerancia', ...range(o.tolerance, 0, 128, 1, (v) => { o.tolerance = v; }, (v) => Math.round(v))) : null,
      this.tool === 'gotero' ? h('div', { class: 'gf' }, 'Toca la imagen para tomar ese color. Con el pincel, Ctrl + clic también toma el color.') : null,
      this.tool === 'mano' ? h('div', { class: 'gf' }, 'Arrastra para mover la vista. Con dos dedos también se mueve y se hace zoom.') : null];
    // color y paletas
    const sw = (c) => h('button', { class: 'tp-sw' + (c === o.color ? ' on' : ''), style: `background:${c}`, title: c, 'aria-label': 'Color ' + c, onclick: () => this.setColor(c) });
    const grays = Array.from({ length: 16 }, (_, i) => { const v = Math.round(i * 17).toString(16).padStart(2, '0'); return '#' + v + v + v; });
    const pk = o.paleta || 'basica', pal = isGray ? grays : this.coloresPaleta();
    const colorS = [
      h('div', { class: 'tp-colors' }, color(o.color, (v) => this.setColor(v)), h('button', { class: 'mini', title: 'Cambiar con el segundo color (X)', 'aria-label': 'Cambiar colores', onclick: () => { [o.color, o.color2] = [o.color2, o.color]; this.saveOpt(); this.syncUI(); this.refreshPanel(); } }, '⇄'), color(o.color2, (v) => { o.color2 = v; this.saveOpt(); this.syncUI(); }), h('code', {}, o.color)),
      isGray ? h('div', { class: 'gf' }, `Este mapa es de valores: negro = 0, blanco = 1 (${MAT.CHANNELS[this.target.ch].label.toLowerCase()}).`)
        : cell('Paleta', select([...Object.entries(PALETAS).map(([k, [n]]) => ({ value: k, label: n })), { value: 'textura', label: 'De la textura (sus colores)' }, { value: 'mias', label: 'Mis colores' }], pk, (v) => { o.paleta = v; this.colTextura = null; this.saveOpt(); this.refreshPanel(); })),
      h('div', { class: 'tp-pal' }, ...pal.map(sw)),
      !isGray && pk === 'mias' ? bar(btn('＋ Agregar este color', () => { o.mias = [...new Set([...(o.mias || []), o.color])].slice(-32); this.saveOpt(); this.refreshPanel(); }), (o.mias || []).includes(o.color) ? btn('− Quitarlo', () => { o.mias = o.mias.filter(c => c !== o.color); this.saveOpt(); this.refreshPanel(); }) : null) : null,
      !isGray && pk === 'mias' && !(o.mias || []).length ? h('div', { class: 'gf' }, 'Elige un color y toca «Agregar» para armar tu paleta.') : null,
      !isGray && pk === 'textura' ? bar(btn('↻ Volver a sacar los colores', () => { this.colTextura = null; this.refreshPanel(); })) : null,
      this.recent.length ? h('div', { class: 'tp-rec' }, h('small', {}, 'Recientes'), h('div', { class: 'tp-pal' }, ...this.recent.map(sw))) : null];
    // capas (arriba = la de encima)
    const L = doc.L, rows = [...doc.layers].map((ly, i) => ({ ly, i })).reverse().map(({ ly, i }) => {
      const th = canvas(32, 32); th.getContext('2d').drawImage(ly.cv, 0, 0, 32, 32);
      return h('div', { class: 'tp-layer' + (i === doc.active ? ' on' : ''), onclick: () => { doc.active = i; this.refreshPanel(); } },
        h('button', { class: 'tp-eye' + (ly.visible ? '' : ' off'), 'aria-label': ly.visible ? 'Ocultar capa ' + ly.name : 'Mostrar capa ' + ly.name, onclick: (e) => { e.stopPropagation(); ly.visible = !ly.visible; ly.dirty = true; doc.composite(); this.markDirty(); this.draw(); this.refreshPanel(); } }, ly.visible ? '●' : '○'),
        th, h('span', { class: 'tp-ln', ondblclick: (e) => { e.stopPropagation(); const n = prompt('Nombre de la capa', ly.name); if (n) { ly.name = n; this.markDirty(); this.refreshPanel(); } } }, ly.name),
        h('small', {}, `${Math.round(ly.opacity * 100)}%${ly.blend !== 'normal' ? ' ' + BLENDS[ly.blend][0] : ''}${ly.lockAlpha ? ' 🔒' : ''}`));
    });
    if (this.nodos && doc.under) rows.push(h('div', { class: 'tp-layer tp-under' }, h('span', { class: 'tp-eye' }, '◆'), (() => { const th = canvas(32, 32); th.getContext('2d').drawImage(doc.under, 0, 0, 32, 32); return th; })(), h('span', { class: 'tp-ln' }, 'Nodos del material'), h('small', {}, 'debajo')));
    const lay = (fn) => () => { fn(); doc.composite(); this.markDirty(); this.draw(); this.refreshPanel(); };
    const capas = [
      h('div', { class: 'tp-layers' }, ...rows),
      bar(btn('＋ Capa', lay(() => { doc.addLayer('Capa ' + (doc.layers.length + 1), doc.active + 1); doc.active++; })),
        btn('⧉', lay(() => { const c = doc.addLayer(L.name + ' copia', doc.active + 1); c.ctx.drawImage(L.cv, 0, 0); Object.assign(c, { opacity: L.opacity, blend: L.blend }); doc.active++; })),
        btn('⤓', lay(() => { if (doc.active < 1) return; const B = doc.layers[doc.active - 1]; B.ctx.globalAlpha = L.opacity; B.ctx.globalCompositeOperation = BLENDS[L.blend][1]; B.ctx.drawImage(L.cv, 0, 0); B.ctx.globalAlpha = 1; B.ctx.globalCompositeOperation = 'source-over'; B.dirty = true; doc.layers.splice(doc.active, 1); doc.active--; doc.undo.length = 0; })),
        btn('↑', lay(() => { if (doc.active >= doc.layers.length - 1) return; const a = doc.active; [doc.layers[a], doc.layers[a + 1]] = [doc.layers[a + 1], doc.layers[a]]; doc.active++; })),
        btn('↓', lay(() => { if (doc.active < 1) return; const a = doc.active; [doc.layers[a], doc.layers[a - 1]] = [doc.layers[a - 1], doc.layers[a]]; doc.active--; })),
        btn('🗑', lay(() => { if (doc.layers.length < 2) return this.app.ui.toast('Tiene que quedar al menos una capa'); if (!confirm(`¿Borrar la capa "${L.name}"?`)) return; doc.layers.splice(doc.active, 1); doc.active = Math.max(0, doc.active - 1); doc.undo.length = 0; }), 'red')),
      cell('Opacidad', ...range(L.opacity, 0, 1, 0.01, (v, fin) => { L.opacity = v; L.dirty = true; doc.composite(); this.draw(); if (fin) { this.markDirty(); this.refreshPanel(); } }, (v) => Math.round(v * 100) + ' %')),
      cell('Mezcla', select(Object.entries(BLENDS).map(([k, [l]]) => ({ value: k, label: l })), L.blend, (v) => { L.blend = v; L.dirty = true; doc.composite(); this.markDirty(); this.draw(); this.refreshPanel(); })),
      cell('Bloquear transp.', chk(L.lockAlpha, (v) => { L.lockAlpha = v; this.markDirty(); this.refreshPanel(); })),
      bar(btn('Limpiar', lay(() => { doc.begin('pincel', { ...this.opt, brush: this.brush }); L.ctx.clearRect(0, 0, doc.res, doc.res); doc.pushUndo(L, [0, 0, doc.res, doc.res]); doc.stroke = null; L.dirty = true; })),
        btn('Rellenar', lay(() => { doc.begin('pincel', { ...this.opt, brush: this.brush }); L.ctx.fillStyle = o.color; L.ctx.fillRect(0, 0, doc.res, doc.res); doc.pushUndo(L, [0, 0, doc.res, doc.res]); doc.stroke = null; L.dirty = true; }))),
      cell('Imagen como capa', select([{ value: '', label: 'Agregar una imagen…' }, ...this.imageOptions(), { value: '__subir', label: '＋ Subir imagen…' }], '', (v) => this.importLayer(v))),
      bar(btn('⎘ Copiar capa', () => this.copyLayer()), Object.assign(btn('📋 Pegar', () => this.pasteLayer()), { disabled: !layerClip }), btn('➜ A otro mapa…', (e) => this.sendMenu(e.currentTarget))),
      layerClip ? h('div', { class: 'gf' }, `En el portapapeles: "${layerClip.name}"${layerClip.from ? ' (de ' + layerClip.from + ')' : ''}. Abre otra malla, material o mapa y pulsa Pegar.`) : null];
    const mapa = [
      cell('Material', h('b', {}, m.name)),
      cell('Mapa', select(Object.entries(MAT.CHANNELS).map(([k, c]) => ({ value: k, label: c.label + (m.paint?.[k] ? ' ✓' : '') })), this.target.ch, (v) => this.openTarget(this.target.mat, v))),
      cell('Resolución', select([512, 1024, 2048].map(r => ({ value: String(r), label: `${r} × ${r}` })), String(doc.res), (v) => this.resize(+v))),
      cell('Pintar en la vista 3D', chk(this.we.MP.paint3d, (v) => { this.we.MP.paint3d = v; this.we.applyNav(); this.app.ui.toast(v ? 'Ahora también puedes pintar tocando la malla en la vista 3D' : 'La vista 3D vuelve a ser solo para mirar'); })),
      this.nodos ? h('div', { class: 'gf tp-nodo' }, '◆ Este material usa nodos: la pintura va encima de lo que arman (nodo «Pintura» en el espacio Material) y al guardar se hornea todo junto.') : null,
      bar(btn('⬇ Exportar PNG', async () => { const blob = await new Promise(r => doc.comp.toBlob(r, 'image/png')); const { deliver } = await import('../core/deliver.js'); deliver(blob, `${m.name}_${MAT.CHANNELS[this.target.ch].label}.png`, { app: this.app }); }),
        btn('◆ Ver nodos', () => { this.app.ui.ws?.go('material'); })),
      h('div', { class: 'gf' }, 'Editor de texturas: imágenes de los materiales de los objetos 3D. Se guarda solo (Recursos › Texturas pintadas y Capas de pintura). Para sprites e imágenes de la interfaz usa el Lienzo 2D.')];
    return [[TOOLN[this.tool] || '🖌 Pincel', pincel], ['● Color', colorS], ['▤ Capas', capas], ['◐ Material y mapa', mapa]];
  }
  async resize(res) {
    const doc = this.doc; if (!doc || res === doc.res) return;
    const nd = new PaintDoc(res);
    for (const L of doc.layers) { const n = nd.addLayer(L.name); Object.assign(n, { opacity: L.opacity, blend: L.blend, visible: L.visible, lockAlpha: L.lockAlpha, asset: L.asset, dirty: true }); n.ctx.imageSmoothingEnabled = true; n.ctx.drawImage(L.cv, 0, 0, res, res); }
    nd.active = doc.active; nd.under = doc.under; doc.under = null; this.doc = nd; soltar(doc); this.resPref = res; nd.composite(); MAT.setLiveMap(this.target.mat, this.target.ch, nd.tex);
    this.fit(); this.draw(); await this.flush(); this.refreshPanel();
  }
  // ---------- pintar desde la vista 3D (opcional) ----------
  begin3d() {
    if (!this.doc) return false;
    if (this.tool === 'clonar') {   // desde la vista 3D solo se puede estampar con un desfase ya conocido o en la misma posición
      const off = this.opt.cloneMode === 'registrado' ? [0, 0] : this.clone.off, cv = this.cloneCanvas();
      if (!off || cv === undefined) { this.app.ui.toast('Para clonar desde la vista 3D, primero da un trazo en el editor 2D (o usa el modo Misma posición)'); return false; }
      return this.doc.begin('clonar', { ...this.opt, brush: this.brush, cloneCv: cv, cloneOff: off });
    }
    return this.doc.begin(this.tool === 'borrar' ? 'borrar' : this.tool === 'difuminar' ? 'difuminar' : 'pincel', { ...this.opt, brush: this.brush });
  }
  dab3d(u, v, rPx, p = 1) { const d = this.doc; if (!d?.stroke) return; const res = d.res; const o = d.stroke.opt; const save = o.size; o.size = rPx; d.to(u * res, (1 - v) * res, p); o.size = save; this.requestDraw(); }
  end3d() { if (this.doc?.stroke) { this.doc.end(); this.markDirty(); this.requestDraw(); } }
}

/** muestra de un pincel: una curva en S pintada con él */
function sample(c, b) {
  const x = c.getContext('2d'); x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, c.width, c.height);
  const fake = { bctx: x, stroke: { tool: 'pincel', opt: { brush: b, size: 7, hard: b.hard, flow: Math.max(0.25, b.flow), opacity: 1, color: '#202020' }, box: [0, 0, 0, 0] }, dab: canvas(32), grow() { } };
  fake.dctx = fake.dab.getContext('2d');
  const one = PaintDoc.prototype.dabOne.bind(fake);
  for (let t = 0; t <= 1; t += 0.012) { const px = 6 + t * (c.width - 12), py = c.height / 2 + Math.sin(t * Math.PI * 2) * (c.height * 0.26); one(px, py, 7 * (0.6 + 0.4 * Math.sin(t * Math.PI)), 1); }
}
