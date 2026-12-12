// Guantes blancos en primera persona: sprites pixel art dibujados por código y animaciones por acción.
// Se dibujan en un canvas 2D de baja resolución (look retro) encima de la escena.
import { itemIconCanvas } from '../game/items.js';

const W0 = 48, H0 = 60;                       // tamaño nativo de cada sprite de guante
const WHITE = '#f6f6f2', SHADE = '#c6ccd6', INK = '#101218', CUFF = '#e9e9ea';

function rr(c, x, y, w, h, r, col) {
  c.fillStyle = col; c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath(); c.fill();
}
function finger(c, x, y, len, ang, w = 6, col = WHITE, tip = false) {
  c.save(); c.translate(x, y); c.rotate(ang);
  rr(c, -w / 2, -len, w, len + 2, w / 2, col);
  c.fillStyle = SHADE; c.fillRect(w / 2 - 1.5, -len + 2, 1.5, len - 2);
  if (tip) { c.fillStyle = SHADE; c.fillRect(-w / 2 + 1, -len + 1, w - 2, 2); }
  c.restore();
}
function cuff(c) { rr(c, 9, 43, 31, 17, 3, CUFF); c.fillStyle = SHADE; c.fillRect(10, 47, 29, 1); c.fillRect(35, 44, 4, 15); }
function stitches(c, y0 = 27, y1 = 37) { c.fillStyle = INK; for (const x of [19, 24, 29]) c.fillRect(x, y0, 1, y1 - y0); }
function knuckles(c, from = 0, to = 4, y = 17) {
  for (let i = from; i < to; i++) { rr(c, 11 + i * 7, y, 7, 10, 3.5, WHITE); c.fillStyle = SHADE; c.fillRect(17 + i * 7, y + 3, 1, 6); }
}
const PAINT = {
  fist(c) { cuff(c); rr(c, 10, 21, 29, 25, 7, WHITE); knuckles(c); finger(c, 13, 41, 13, 0.95, 7); stitches(c, 26, 37); c.fillStyle = SHADE; c.fillRect(35, 24, 3, 18); },
  relax(c) { cuff(c); rr(c, 11, 23, 27, 23, 7, WHITE); finger(c, 15, 26, 11, -0.22); finger(c, 21, 25, 13, -0.06); finger(c, 27, 25, 12, 0.08); finger(c, 33, 27, 9, 0.24); finger(c, 13, 38, 11, -0.85, 7); stitches(c, 29, 38); },
  open(c) { cuff(c); rr(c, 12, 24, 25, 22, 6, WHITE); finger(c, 15, 27, 15, -0.28); finger(c, 21, 25, 18, -0.08); finger(c, 27, 25, 17, 0.09); finger(c, 33, 27, 13, 0.3); finger(c, 13, 37, 13, -1.1, 7); stitches(c, 30, 39); },
  claw(c) { cuff(c); rr(c, 11, 23, 27, 23, 7, WHITE); finger(c, 15, 26, 12, -0.25, 6, WHITE, true); finger(c, 21, 25, 14, -0.07, 6, WHITE, true); finger(c, 27, 25, 13, 0.09, 6, WHITE, true); finger(c, 33, 27, 10, 0.28, 6, WHITE, true); finger(c, 13, 37, 12, -0.9, 7, WHITE, true); stitches(c, 30, 39); },
  point(c) { cuff(c); rr(c, 10, 21, 29, 25, 7, WHITE); knuckles(c, 1, 4); finger(c, 15, 24, 19, -0.05, 7); finger(c, 13, 41, 12, 0.9, 7); stitches(c, 28, 38); },
  thumb(c) { cuff(c); rr(c, 10, 21, 29, 25, 7, WHITE); knuckles(c, 0, 4, 18); finger(c, 12, 30, 15, -0.35, 7); stitches(c, 29, 38); },
  pinch(c) { cuff(c); rr(c, 10, 21, 29, 25, 7, WHITE); knuckles(c, 1, 4); finger(c, 16, 24, 13, -0.45, 6, WHITE, true); finger(c, 12, 34, 13, -0.05, 7, WHITE, true); stitches(c, 28, 38); },
  palm(c) { cuff(c); rr(c, 12, 24, 25, 22, 6, '#ece8e4'); finger(c, 15, 27, 14, -0.3, 6, '#ece8e4'); finger(c, 21, 25, 17, -0.08, 6, '#ece8e4'); finger(c, 27, 25, 16, 0.1, 6, '#ece8e4'); finger(c, 33, 27, 12, 0.32, 6, '#ece8e4'); finger(c, 36, 38, 12, 1.1, 7, '#ece8e4'); c.fillStyle = SHADE; c.fillRect(16, 33, 14, 1); c.fillRect(18, 37, 12, 1); },
};
function outline(cv) {
  const c = cv.getContext('2d'), img = c.getImageData(0, 0, cv.width, cv.height), d = img.data, o = new Uint8ClampedArray(d), w = cv.width, h = cv.height;
  const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : d[(y * w + x) * 4 + 3] > 40;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (d[i + 3] > 40) { o[i + 3] = 255; continue; }
    if (a(x + 1, y) || a(x - 1, y) || a(x, y + 1) || a(x, y - 1)) { o[i] = 16; o[i + 1] = 18; o[i + 2] = 24; o[i + 3] = 255; } else o[i + 3] = 0;
  }
  c.putImageData(new ImageData(o, w, h), 0, 0);
}
const SPRITES = {};
function sprite(pose) {
  if (SPRITES[pose]) return SPRITES[pose];
  const cv = document.createElement('canvas'); cv.width = W0; cv.height = H0;
  const c = cv.getContext('2d'); c.imageSmoothingEnabled = false;
  (PAINT[pose] || PAINT.relax)(c);
  outline(cv);
  return (SPRITES[pose] = cv);
}
export const POSES = Object.keys(PAINT);
export const POSE_LABELS = { fist: 'Puño (golpe, arma)', relax: 'Relajada (normal)', open: 'Abierta', claw: 'Garra', point: 'Apuntar', thumb: 'Pulgar', pinch: 'Pinza (agarrar)', palm: 'Palma (usar objeto)' };
// sprite original de una pose (para descargarlo como plantilla y pintarlo encima)
export function poseCanvas(pose) { return sprite(pose); }
export const HAND_SIZE = [W0, H0];

// ---------------- animaciones (claves con posición x,y en fracción de pantalla, rotación, escala y pose) ----------------
const R0 = { x: 0.74, y: 0.93, r: -0.12, s: 1 }, L0 = { x: 0.26, y: 0.93, r: 0.12, s: 1 };
const mirror = (k) => { if (!k) return k; const m = { ...k }; if ('x' in k) m.x = 1 - k.x; if ('r' in k) m.r = -k.r; return m; };
const A = {
  punchR: { dur: 0.3, hit: 0.08, keys: [[0, { pose: 'fist' }, null], [0.07, { x: 0.56, y: 0.6, r: 0.18, s: 0.74, pose: 'fist' }, null], [0.13, { x: 0.55, y: 0.6, r: 0.18, s: 0.72 }, null], [0.3, { ...R0, pose: 'fist' }, null]] },
  slash: { dur: 0.42, hit: 0.17, keys: [[0, { pose: 'fist' }, null], [0.1, { x: 0.82, y: 0.58, r: 0.95, s: 1.05, pose: 'fist' }, null], [0.2, { x: 0.34, y: 0.86, r: -1.15, s: 0.92 }, null], [0.42, { ...R0, pose: 'fist' }, null]] },
  stab: { dur: 0.3, hit: 0.11, keys: [[0, { pose: 'fist' }, null], [0.06, { x: 0.76, y: 1.0, r: -0.05, s: 1 }, null], [0.12, { x: 0.56, y: 0.62, r: 0.25, s: 0.7 }, null], [0.3, { ...R0, pose: 'fist' }, null]] },
  smash: { dur: 0.62, hit: 0.3, keys: [[0, { pose: 'fist' }, null], [0.2, { x: 0.68, y: 0.42, r: 0.55, s: 1.1 }, { x: 0.36, y: 0.98, r: 0.4 }], [0.32, { x: 0.58, y: 0.95, r: -0.5, s: 0.95 }, null], [0.62, { ...R0, pose: 'fist' }, null]] },
  shoot: { dur: 0.35, hit: 0.01, keys: [[0, null, null], [0.04, { y: 0.84, r: -0.25 }, { y: 0.84, r: 0.25 }], [0.35, null, null]] },
  pickup: { dur: 0.48, keys: [[0, { pose: 'open' }, null], [0.16, { x: 0.56, y: 0.66, r: 0.1, s: 0.8, pose: 'open' }, null], [0.24, { x: 0.56, y: 0.67, s: 0.78, pose: 'claw' }, null], [0.3, { pose: 'fist' }, null], [0.48, { ...R0, pose: 'fist' }, null]] },
  throw: { dur: 0.45, hit: 0.2, keys: [[0, { pose: 'fist' }, null], [0.14, { x: 0.86, y: 0.76, r: 0.6, s: 1.08, pose: 'fist' }, null], [0.22, { x: 0.56, y: 0.56, r: -0.2, s: 0.72, pose: 'open' }, null], [0.45, { ...R0, pose: 'relax' }, null]] },
  use: { dur: 0.36, hit: 0.14, keys: [[0, { pose: 'point' }, null], [0.14, { x: 0.58, y: 0.66, r: 0.12, s: 0.8, pose: 'point' }, null], [0.36, { ...R0, pose: 'relax' }, null]] },
  heal: { dur: 0.8, keys: [[0, { pose: 'fist' }, null], [0.2, { x: 0.52, y: 0.8, r: 0.3, s: 1.15, pose: 'fist' }, { x: 0.4, y: 0.88, r: 0.2, pose: 'open' }], [0.6, { x: 0.53, y: 0.78, r: 0.35, s: 1.15 }, { x: 0.4, y: 0.88 }], [0.8, { ...R0, pose: 'relax' }, { ...L0, pose: 'relax' }]] },
  buff: { dur: 0.85, keys: [[0, { pose: 'thumb' }, { pose: 'thumb' }], [0.18, { x: 0.68, y: 0.74, r: -0.1, s: 1.08, pose: 'thumb' }, { x: 0.32, y: 0.74, r: 0.1, s: 1.08, pose: 'thumb' }], [0.6, { x: 0.68, y: 0.73 }, { x: 0.32, y: 0.73 }], [0.85, { ...R0, pose: 'relax' }, { ...L0, pose: 'relax' }]] },
  examine: { dur: 1.1, keys: [[0, { pose: 'open' }, null], [0.2, { x: 0.56, y: 0.72, r: 0.25, s: 1.05, pose: 'palm' }, null], [0.85, { x: 0.55, y: 0.71, r: 0.15, s: 1.05, pose: 'palm' }, null], [1.1, { ...R0, pose: 'relax' }, null]] },
  equip: { dur: 0.38, keys: [[0, { x: 0.76, y: 1.35, r: 0.4, pose: 'fist' }, null], [0.25, { x: 0.73, y: 0.9, r: -0.18, pose: 'fist' }, null], [0.38, { ...R0, pose: 'fist' }, null]] },
  glasses: { dur: 0.32, hold: true, keys: [[0, { pose: 'pinch' }, { pose: 'relax' }], [0.22, { x: 0.86, y: 0.3, r: 0.75, s: 1.3, pose: 'pinch' }, { x: 0.2, y: 0.98 }], [0.32, { x: 0.86, y: 0.31, r: 0.78, s: 1.3, pose: 'pinch' }, { x: 0.2, y: 0.98 }]] },
  glassesOff: { dur: 0.3, keys: [[0, { x: 0.86, y: 0.31, r: 0.78, s: 1.3, pose: 'pinch' }, { x: 0.2, y: 0.98 }], [0.3, { ...R0 }, { ...L0 }]] },
  hurt: { dur: 0.28, keys: [[0, null, null], [0.05, { x: 0.8, y: 1.02, r: -0.4 }, { x: 0.2, y: 1.02, r: 0.4 }], [0.28, null, null]] },
  dash: { dur: 0.3, keys: [[0, { pose: 'open' }, { pose: 'open' }], [0.08, { x: 0.62, y: 0.72, r: 0.2, s: 0.82, pose: 'open' }, { x: 0.38, y: 0.72, r: -0.2, s: 0.82, pose: 'open' }], [0.3, null, null]] },
  mantle: { dur: 0.42, keys: [[0, { pose: 'palm' }, { pose: 'palm' }], [0.12, { x: 0.66, y: 0.56, r: 0, s: 1.15, pose: 'palm' }, { x: 0.34, y: 0.56, r: 0, s: 1.15, pose: 'palm' }], [0.32, { x: 0.68, y: 0.97, s: 1.05 }, { x: 0.32, y: 0.97, s: 1.05 }], [0.42, null, null]] },
  land: { dur: 0.25, keys: [[0, null, null], [0.06, { y: 1.0, s: 1.05 }, { y: 1.0, s: 1.05 }], [0.25, null, null]] },
  victory: { dur: 1.4, hold: true, keys: [[0, { pose: 'thumb' }, { pose: 'thumb' }], [0.3, { x: 0.66, y: 0.7, r: -0.15, s: 1.15, pose: 'thumb' }, { x: 0.34, y: 0.7, r: 0.15, s: 1.15, pose: 'thumb' }], [1.4, { x: 0.66, y: 0.69 }, { x: 0.34, y: 0.69 }]] },
  dead: { dur: 1.2, hold: true, keys: [[0, { pose: 'open' }, { pose: 'open' }], [1.2, { x: 0.82, y: 1.45, r: -0.9, pose: 'open' }, { x: 0.18, y: 1.45, r: 0.9, pose: 'open' }]] },
  wave: { dur: 1.0, keys: [[0, { pose: 'open' }, null], [0.2, { x: 0.7, y: 0.6, r: -0.3, s: 1.1, pose: 'open' }, null], [0.4, { r: 0.3 }, null], [0.6, { r: -0.3 }, null], [0.8, { r: 0.3 }, null], [1.0, { ...R0, pose: 'relax' }, null]] },
};
A.punchL = { dur: 0.3, hit: 0.08, keys: A.punchR.keys.map(([t, r]) => [t, null, mirror(r)]) };
export const ANIMATIONS = Object.keys(A);

const lerp = (a, b, k) => a + (b - a) * k;
const ease = (k) => k * k * (3 - 2 * k);

export class Hands {
  constructor(canvas) {
    this.cv = canvas; this.c = canvas.getContext('2d');
    this.R = { ...R0, pose: 'relax' }; this.L = { ...L0, pose: 'relax' };
    this.anim = null; this.weapon = null; this.leftItem = null; this.handItem = null;
    this.t = 0; this.punchSide = 0;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  resize() {
    const r = this.cv.getBoundingClientRect(), aspect = (r.width || innerWidth) / (r.height || innerHeight);
    // resolución interna baja (pixel art); en vertical se usa más alto para no perder detalle
    this.H = aspect < 1 ? 300 : 180; this.W = Math.round(this.H * aspect);
    this.cv.width = this.W; this.cv.height = this.H;
    this.c.imageSmoothingEnabled = false;
  }
  // inicia una animación; opts: { onHit, item, onEnd }
  play(name, opts = {}) {
    if (name === 'punch') { name = this.punchSide ? 'punchL' : 'punchR'; this.punchSide ^= 1; }
    const def = A[name]; if (!def) return;
    this.anim = { name, def, t: 0, opts, hitDone: false };
    this.handItem = opts.item || null;
  }
  release() { if (this.anim?.def.hold) this.anim = null; }
  get busy() { return !!this.anim && !this.anim.def.hold; }

  sample(def, t, side, base) {
    const keys = def.keys, idx = side === 'R' ? 1 : 2;
    let prev = null, next = null, pt = 0, nt = 0;
    for (const k of keys) { const v = k[idx]; if (!v) continue; if (k[0] <= t) { prev = v; pt = k[0]; } else { next = v; nt = k[0]; break; } }
    if (!prev && !next) return null;
    const a = { ...base, ...(prev || {}) }, b = next ? { ...a, ...next } : a;
    const k = next ? ease((t - pt) / Math.max(1e-4, nt - pt)) : 1;
    return { x: lerp(a.x, b.x, k), y: lerp(a.y, b.y, k), r: lerp(a.r, b.r, k), s: lerp(a.s, b.s, k), pose: (k > 0.5 && next?.pose) ? next.pose : a.pose };
  }

  // st: { amp, run, air, crouch, slide, climb, climbBob, swayX, swayY, time, hasWeapon }
  update(dt, st) {
    this.t += dt;
    const armed = !!this.weapon;
    const restPose = armed ? 'fist' : 'relax';
    const bR = { ...R0, pose: restPose }, bL = { ...L0, pose: this.leftItem ? 'fist' : 'relax' };
    if (this.weapon === 'escopeta') { bR.x = 0.6; bR.y = 0.95; bR.r = -0.05; bL.x = 0.42; bL.y = 1.0; bL.r = 0.3; bL.pose = 'fist'; }
    // capas procedurales
    const b = st.bob || 0, amp = st.amp || 0;
    const run = st.run ? 1 : 0;
    const off = (h, ph) => {
      h.y += Math.abs(Math.sin(b + ph)) * 0.035 * amp + run * Math.sin(b + ph) * 0.05;
      h.x += Math.sin(b + ph) * 0.018 * amp;
      h.y += Math.sin(st.time * 1.7 + ph) * 0.006;                 // respiración
      h.x -= (st.swayX || 0) * 0.0012; h.y -= (st.swayY || 0) * 0.0012;
    };
    off(bR, 0); off(bL, Math.PI);
    if (st.crouch) { bR.y += 0.05; bL.y += 0.05; }
    if (st.air) { bR.y -= 0.05; bL.y -= 0.05; bR.x += 0.04; bL.x -= 0.04; if (!armed) { bR.pose = 'open'; bL.pose = 'open'; } }
    if (st.slide) { bL.x = 0.18; bL.y = 0.82; bL.r = 0.9; bL.pose = 'palm'; bR.y += 0.06; }
    if (st.climb) {   // escalada: las manos se alternan agarrando la pared
      const k = st.climbBob || 0;
      bR.x = 0.64; bL.x = 0.36; bR.r = 0.05; bL.r = -0.05; bR.pose = 'claw'; bL.pose = 'claw';
      bR.y = 0.46 + Math.max(0, Math.sin(k)) * 0.2; bL.y = 0.46 + Math.max(0, -Math.sin(k)) * 0.2;
      bR.s = bL.s = 1.15;
    }
    let R = bR, L = bL;
    if (this.anim) {
      const an = this.anim; an.t += dt;
      const def = an.def, t = Math.min(an.t, def.dur);
      const sr = this.sample(def, t, 'R', bR), sl = this.sample(def, t, 'L', bL);
      // mezcla de entrada/salida suave contra la pose base
      const w = def.hold ? Math.min(1, an.t / 0.08) : Math.min(1, an.t / 0.05, (def.dur - an.t) / 0.06 + 0.001);
      const mix = (base, s) => s ? { x: lerp(base.x, s.x, w), y: lerp(base.y, s.y, w), r: lerp(base.r, s.r, w), s: lerp(base.s, s.s, w), pose: w > 0.4 ? s.pose : base.pose } : base;
      R = mix(bR, sr); L = mix(bL, sl);
      if (def.hit !== undefined && !an.hitDone && an.t >= def.hit) { an.hitDone = true; an.opts.onHit?.(); }
      if (an.t >= def.dur && !def.hold) { const end = an.opts.onEnd; this.anim = null; this.handItem = null; end?.(); }
    }
    this.R = R; this.L = L;
    this.draw();
  }

  drawHand(h, left) {
    const c = this.c, H = this.H, sc = (Math.min(H, this.W * 1.05) * 0.4 / H0) * h.s;   // en vertical se escala por el ancho
    c.save();
    c.translate(Math.round(h.x * this.W), Math.round(h.y * H));
    c.rotate(h.r);
    if (left) c.scale(-1, 1);
    // arma en la mano derecha (se dibuja detrás del puño)
    if (!left && this.weapon && !this.handItem && h.pose === 'fist') {
      const icon = itemIconCanvas(this.weapon), k = sc * 2.1;
      c.save();
      if (this.weapon === 'escopeta') { c.translate(-2 * sc, -40 * sc); c.rotate(-Math.PI / 2 + 0.05); c.scale(k * 1.6, k * 1.6); c.drawImage(icon, -12, -12); }
      else { c.translate(-1 * sc, -34 * sc); c.rotate(-Math.PI / 4); c.scale(k, k); c.drawImage(icon, -5, -20); }
      c.restore();
    }
    if (left && this.leftItem && h.pose === 'fist') { const icon = itemIconCanvas(this.leftItem), k = sc * 1.6; c.save(); c.translate(0, -34 * sc); c.rotate(-Math.PI / 2); c.scale(k, k); c.drawImage(icon, -12, -12); c.restore(); }
    // sprite propio (Lienzo UI › HUD › Guantes): misma caja que el original, conservando proporción
    const ov = this.overrides?.[h.pose] || this.overrides?.all, k2 = this.scaleMul || 1;
    if (ov?.complete && ov.naturalWidth) { const hh = H0 * sc * k2, ww = hh * ov.naturalWidth / ov.naturalHeight; c.imageSmoothingEnabled = false; c.drawImage(ov, -ww / 2, -hh * 0.82, ww, hh); }
    else c.drawImage(sprite(h.pose), -W0 * sc * k2 / 2, -H0 * sc * k2 * 0.82, W0 * sc * k2, H0 * sc * k2);
    if (!left && this.handItem && (h.pose === 'palm' || h.pose === 'fist' || h.pose === 'claw')) { const icon = itemIconCanvas(this.handItem), k = sc * 1.4; c.drawImage(icon, -12 * k, -H0 * sc * 0.95 - 10 * k, 24 * k, 24 * k); }
    c.restore();
  }
  draw() {
    const c = this.c;
    c.clearRect(0, 0, this.W, this.H);
    this.drawHand(this.L, true);
    this.drawHand(this.R, false);
  }
  clear() { this.c.clearRect(0, 0, this.W, this.H); }
}
