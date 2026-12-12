// Texturas y sprites procedurales (dibujados con canvas: no necesitan archivos)
import * as THREE from 'three';

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function noise(ctx, w, h, r, amt) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) { if (d[i + 3] === 0) continue; const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  ctx.putImageData(img, 0, 0);
}
function ell(c, x, y, rx, ry, col) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); c.fill(); }

// ---------------- Texturas de superficie (64x64, repetibles) ----------------
const painters = {
  ladrillo(c, r, S) {
    c.fillStyle = '#2e1a14'; c.fillRect(0, 0, S, S);
    const bh = 8, bw = 16;
    for (let y = 0; y < S; y += bh) {
      const off = ((y / bh) % 2) * bw / 2;
      for (let x = -bw; x < S + bw; x += bw) {
        const v = r() * 30 - 15;
        c.fillStyle = `rgb(${118 + v},${50 + v * 0.5},${36 + v * 0.4})`;
        c.fillRect(x + off + 1, y + 1, bw - 2, bh - 2);
        c.fillStyle = 'rgba(255,220,200,0.10)'; c.fillRect(x + off + 1, y + 1, bw - 2, 1);
      }
    }
  },
  metal(c, r, S) {
    c.fillStyle = '#4a5058'; c.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 32) {
      const v = r() * 16 - 8;
      c.fillStyle = `rgb(${78 + v},${84 + v},${92 + v})`; c.fillRect(x + 2, y + 2, 28, 28);
      c.fillStyle = '#2a2e34'; c.fillRect(x, y, 32, 2); c.fillRect(x, y, 2, 32);
      c.fillStyle = '#9aa2ad';
      for (const [px, py] of [[5, 5], [26, 5], [5, 26], [26, 26]]) c.fillRect(x + px, y + py, 2, 2);
    }
    c.strokeStyle = 'rgba(255,255,255,0.06)';
    for (let i = 0; i < 6; i++) { c.beginPath(); const x = r() * S, y = r() * S; c.moveTo(x, y); c.lineTo(x + r() * 20 - 10, y + r() * 20 - 10); c.stroke(); }
  },
  piso(c, r, S) {
    c.fillStyle = '#1d1a17'; c.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 32) for (let x = 0; x < S; x += 32) {
      const alt = ((x + y) / 32) % 2;
      const v = r() * 10;
      c.fillStyle = alt ? `rgb(${60 + v},${55 + v},${48 + v})` : `rgb(${72 + v},${64 + v},${54 + v})`;
      c.fillRect(x + 1, y + 1, 30, 30);
    }
    c.strokeStyle = 'rgba(0,0,0,0.45)';
    for (let i = 0; i < 5; i++) { c.beginPath(); let x = r() * S, y = r() * S; c.moveTo(x, y); for (let k = 0; k < 3; k++) { x += r() * 10 - 5; y += r() * 10 - 5; c.lineTo(x, y); } c.stroke(); }
  },
  techo(c, r, S) {
    c.fillStyle = '#26262b'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#34343b';
    for (let i = 0; i < S; i += 16) { c.fillRect(i, 0, 1, S); c.fillRect(0, i, S, 1); }
    c.fillStyle = '#8c8a70'; c.fillRect(24, 24, 16, 16);
    c.fillStyle = '#d9d4a8'; c.fillRect(26, 26, 12, 12);
  },
  caja(c, r, S) {
    c.fillStyle = '#6b4a2a'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#5a3d22'; for (let y = 0; y < S; y += 8) c.fillRect(0, y, S, 1);
    c.fillStyle = '#3e2a16'; c.fillRect(0, 0, S, 5); c.fillRect(0, S - 5, S, 5); c.fillRect(0, 0, 5, S); c.fillRect(S - 5, 0, 5, S);
    c.strokeStyle = '#3e2a16'; c.lineWidth = 5; c.beginPath(); c.moveTo(4, 4); c.lineTo(S - 4, S - 4); c.moveTo(S - 4, 4); c.lineTo(4, S - 4); c.stroke();
  },
  piedra(c, r, S) {
    c.fillStyle = '#26282a'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 26; i++) {
      const x = r() * S, y = r() * S, rad = 5 + r() * 8, v = 60 + r() * 40;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        ell(c, x + ox, y + oy, rad + 1, rad * 0.8 + 1, '#1a1b1c');
        ell(c, x + ox, y + oy, rad, rad * 0.8, `rgb(${v},${v - 2},${v - 6})`);
      }
    }
  },
  lava(c, r, S) {
    c.fillStyle = '#7a1606'; c.fillRect(0, 0, S, S);
    for (let i = 0; i < 40; i++) {
      const x = r() * S, y = r() * S, rad = 2 + r() * 7;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) ell(c, x + ox, y + oy, rad, rad, r() > 0.5 ? '#ff8a1c' : '#d33a0a');
    }
  },
  tecno(c, r, S) {
    c.fillStyle = '#132018'; c.fillRect(0, 0, S, S);
    c.fillStyle = '#1e3326'; c.fillRect(4, 4, 56, 24); c.fillRect(4, 34, 26, 26); c.fillRect(34, 34, 26, 26);
    for (let i = 0; i < 18; i++) { c.fillStyle = r() > 0.5 ? '#3dff7a' : '#ffcc33'; c.fillRect(6 + Math.floor(r() * 50), 6 + Math.floor(r() * 20), 2, 2); }
    c.fillStyle = '#2c5a3a'; for (let y = 38; y < 58; y += 4) c.fillRect(36, y, 22, 1);
  },
};
export const PROC_TEXTURES = Object.keys(painters);

const texCache = new Map();
export function getProcTexture(name) {
  if (!painters[name]) return null;
  if (texCache.has(name)) return texCache.get(name);
  const S = 64, [cv, ctx] = makeCanvas(S, S), r = rng(hash(name));
  painters[name](ctx, r, S);
  noise(ctx, S, S, r, 14);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.name = name;
  texCache.set(name, t);
  return t;
}

// ---------------- Sprites (transparentes, se apoyan en el borde inferior) ----------------
const spritePainters = {
  demonio(c) {
    // criatura original: cuerpo encorvado, cuernos, ojos amarillos
    ell(c, 15, 41, 6, 13, '#5e2216'); ell(c, 49, 41, 6, 13, '#5e2216');           // brazos
    c.fillStyle = '#e8dcc0'; for (const x of [10, 13, 16, 48, 51, 54]) c.fillRect(x, 52, 2, 5); // garras
    c.fillStyle = '#4a1a10'; c.fillRect(21, 52, 9, 12); c.fillRect(34, 52, 9, 12);  // piernas
    ell(c, 32, 40, 16, 17, '#7a2e1e');                                              // cuerpo
    ell(c, 32, 43, 9, 11, '#9a4a2a');                                               // vientre
    ell(c, 32, 19, 11, 10, '#7a2e1e');                                              // cabeza
    c.fillStyle = '#d8c8a0';
    c.beginPath(); c.moveTo(23, 14); c.lineTo(18, 1); c.lineTo(28, 11); c.fill();
    c.beginPath(); c.moveTo(41, 14); c.lineTo(46, 1); c.lineTo(36, 11); c.fill();
    c.fillStyle = '#ffe14a'; c.fillRect(26, 17, 4, 3); c.fillRect(34, 17, 4, 3);
    c.fillStyle = '#200606'; c.fillRect(27, 24, 10, 4);
    c.fillStyle = '#fff'; for (let x = 28; x < 37; x += 2) c.fillRect(x, 24, 1, 2);
  },
  botiquin(c) {
    c.fillStyle = '#5a5a5a'; c.fillRect(14, 34, 38, 30);
    c.fillStyle = '#eeeeee'; c.fillRect(12, 32, 38, 30);
    c.fillStyle = '#d61f1f'; c.fillRect(27, 37, 8, 20); c.fillRect(21, 43, 20, 8);
  },
  municion(c) {
    c.fillStyle = '#3c3c1c'; c.fillRect(12, 40, 40, 24);
    c.fillStyle = '#5c5c2a'; c.fillRect(10, 38, 40, 24);
    for (let x = 14; x < 46; x += 7) { c.fillStyle = '#c92a1a'; c.fillRect(x, 26, 5, 12); c.fillStyle = '#e0b84a'; c.fillRect(x, 34, 5, 4); }
    c.fillStyle = '#e8d27a'; c.fillRect(16, 46, 28, 6);
  },
  bola(c) {
    const g = c.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, '#fffbe0'); g.addColorStop(0.3, '#ffb020'); g.addColorStop(0.7, '#ff3a00aa'); g.addColorStop(1, '#ff000000');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  },
  chispa(c) {
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 20);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.4, '#ffd060'); g.addColorStop(1, '#ff800000');
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  },
};
const spriteCache = new Map();
export function getSprite(name) {
  if (!spritePainters[name]) return null;
  if (spriteCache.has(name)) return spriteCache.get(name);
  const [cv, ctx] = makeCanvas(64, 64);
  spritePainters[name](ctx);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  spriteCache.set(name, t);
  return t;
}

// ---------------- Arma en primera persona (imagen HUD) ----------------
export function weaponImages() {
  const W = 160, H = 120;
  const draw = (flash) => {
    const [cv, c] = makeCanvas(W, H);
    if (flash) {
      c.fillStyle = '#ffe680';
      c.beginPath();
      for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2, rr = i % 2 ? 14 : 30; c.lineTo(80 + Math.cos(a) * rr, 22 + Math.sin(a) * rr); }
      c.fill();
      ell(c, 80, 22, 10, 10, '#ffffff');
    }
    // cañón
    const g = c.createLinearGradient(62, 0, 98, 0);
    g.addColorStop(0, '#2a2d33'); g.addColorStop(0.5, '#777d88'); g.addColorStop(1, '#2a2d33');
    c.fillStyle = g; c.fillRect(66, 38, 28, 60);
    c.fillStyle = '#16181c'; c.fillRect(70, 36, 9, 6); c.fillRect(81, 36, 9, 6);
    c.fillStyle = '#3b3f47'; c.fillRect(60, 70, 40, 12);
    // empuñadura de madera
    c.fillStyle = '#5c3a1e'; c.fillRect(62, 90, 36, 30);
    c.fillStyle = '#7a5030'; c.fillRect(66, 92, 6, 28);
    // manos
    ell(c, 56, 104, 16, 14, '#c88a64'); ell(c, 104, 104, 16, 14, '#b67a56');
    c.fillStyle = '#a86c4a'; c.fillRect(46, 98, 18, 3); c.fillRect(96, 98, 18, 3);
    return cv.toDataURL();
  };
  return { idle: draw(false), fire: draw(true) };
}

// ---------------- Texturas de partículas (blancas: se tiñen con el color de la partícula) ----------------
const particlePainters = {
  suave(c) { const g = c.createRadialGradient(32, 32, 0, 32, 32, 31); g.addColorStop(0, '#ffffffff'); g.addColorStop(0.4, '#ffffffaa'); g.addColorStop(1, '#ffffff00'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); },
  humo(c) {
    const r = rng(77);
    for (let i = 0; i < 14; i++) {
      const x = 18 + r() * 28, y = 18 + r() * 28, rad = 8 + r() * 12;
      const g = c.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, '#ffffff55'); g.addColorStop(1, '#ffffff00');
      c.fillStyle = g; c.fillRect(0, 0, 64, 64);
    }
  },
  chispa(c) { spritePainters.chispa(c); },
  estrella(c) {
    c.fillStyle = '#fff'; c.beginPath();
    for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? 9 : 30; c.lineTo(32 + Math.cos(a) * rr, 32 + Math.sin(a) * rr); }
    c.fill();
  },
  cuadrado(c) { c.fillStyle = '#fff'; c.fillRect(16, 16, 32, 32); },
  burbuja(c) { c.strokeStyle = '#ffffffcc'; c.lineWidth = 4; c.beginPath(); c.arc(32, 32, 24, 0, Math.PI * 2); c.stroke(); c.fillStyle = '#ffffffaa'; c.fillRect(20, 18, 6, 6); },
  gota(c) { const g = c.createLinearGradient(0, 0, 0, 64); g.addColorStop(0, '#ffffff00'); g.addColorStop(1, '#ffffffff'); c.fillStyle = g; c.fillRect(29, 0, 6, 64); },
};
export const PARTICLE_TEXTURES = Object.keys(particlePainters);
const partCache = new Map();
export function getParticleTexture(name) {
  const key = particlePainters[name] ? name : 'suave';
  if (partCache.has(key)) return partCache.get(key);
  const [cv, ctx] = makeCanvas(64, 64);
  particlePainters[key](ctx);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = key === 'cuadrado' ? THREE.NearestFilter : THREE.LinearFilter;
  partCache.set(key, t);
  return t;
}

// ---------------- Hojas de sprites procedurales (animadas) ----------------
function flame(c, x0, f, w = 32, h = 64) {
  const r = rng(91 + f * 13);
  const cx = x0 + w / 2;
  for (const [col, sc] of [['#ff3a00', 1], ['#ff9a1a', 0.7], ['#fff2a0', 0.38]]) {
    c.fillStyle = col; c.beginPath();
    const top = h * (0.18 + r() * 0.12), bw = w * 0.38 * sc;
    c.moveTo(cx - bw, h - 4);
    c.quadraticCurveTo(cx - bw * 1.1, h * 0.6, cx + (r() - 0.5) * 8 * sc, top + (1 - sc) * h * 0.35);
    c.quadraticCurveTo(cx + bw * 1.1, h * 0.6, cx + bw, h - 4);
    c.fill();
  }
}
const sheetPainters = {
  fuego: { cols: 4, rows: 1, frames: 4, fps: 10, w: 32, h: 64, draw(c, f, x0) { flame(c, x0, f); } },
  antorcha: { cols: 4, rows: 1, frames: 4, fps: 9, w: 32, h: 64, draw(c, f, x0) {
    c.fillStyle = '#4a2c14'; c.fillRect(x0 + 13, 34, 6, 30); c.fillStyle = '#6b4220'; c.fillRect(x0 + 13, 34, 2, 30);
    c.fillStyle = '#555'; c.fillRect(x0 + 10, 32, 12, 4);
    c.save(); c.translate(0, -30); c.scale(1, 1); flame(c, x0 + 4, f, 24, 64); c.restore();
  } },
  demonio_andar: { cols: 2, rows: 1, frames: 2, fps: 4, w: 64, h: 64, draw(c, f, x0) {
    c.save(); c.translate(x0, 0); spritePainters.demonio(c);
    c.clearRect(18, 52, 28, 12);
    c.fillStyle = '#4a1a10';
    if (f === 0) { c.fillRect(19, 52, 9, 12); c.fillRect(37, 52, 9, 10); } else { c.fillRect(23, 52, 9, 10); c.fillRect(32, 52, 9, 12); }
    c.restore();
  } },
  moneda: { cols: 4, rows: 1, frames: 4, fps: 8, w: 32, h: 32, draw(c, f, x0) {
    const sx = [1, 0.6, 0.15, 0.6][f];
    ell(c, x0 + 16, 16, 12 * sx + 1, 12, '#b8860b'); ell(c, x0 + 16, 16, 10 * sx, 10, '#ffd24a');
    if (sx > 0.5) { c.fillStyle = '#b8860b'; c.fillRect(x0 + 15, 10, 2, 12); }
  } },
};
export const SPRITE_SOURCES = ['demonio', 'botiquin', 'municion', 'bola', ...Object.keys(sheetPainters)];
const sheetCache = new Map();
// Devuelve { tex, cols, rows, frames, fps } — para sprites simples cols=rows=frames=1
export function getSpriteSource(name) {
  if (sheetCache.has(name)) return sheetCache.get(name);
  let out = null;
  const sp = sheetPainters[name];
  if (sp) {
    const [cv, ctx] = makeCanvas(sp.w * sp.cols, sp.h * sp.rows);
    for (let f = 0; f < sp.frames; f++) sp.draw(ctx, f, (f % sp.cols) * sp.w);
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.userData.aspect = sp.w / sp.h;
    out = { tex: t, cols: sp.cols, rows: sp.rows, frames: sp.frames, fps: sp.fps };
  } else {
    const t = getSprite(name);
    if (t) out = { tex: t, cols: 1, rows: 1, frames: 1, fps: 0 };
  }
  if (out) sheetCache.set(name, out);
  return out;
}
