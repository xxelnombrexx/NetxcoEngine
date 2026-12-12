// Quads: planos con imagen recortada (alfa), de doble cara, opcionalmente mirando a la cámara.
// Sirven para árboles, rejas, carteles, ropa tendida, grafitis… muy baratos de dibujar.
import * as THREE from 'three';

const rng = (seed) => { let s = seed * 9301 + 49297; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export const QUAD_PRESETS = {
  arbol: { name: 'Árbol', w: 3, h: 4.5, bb: 'vertical' },
  palmera: { name: 'Palmera', w: 3, h: 6, bb: 'vertical' },
  arbusto: { name: 'Arbusto', w: 1.6, h: 1.1, bb: 'vertical' },
  cartel: { name: 'Cartel "Pasaje"', w: 1.6, h: 0.5, bb: 'ninguno' },
  reja: { name: 'Reja', w: 3, h: 1.2, bb: 'ninguno' },
  ropa: { name: 'Ropa tendida', w: 3, h: 1.2, bb: 'ninguno' },
  grafiti: { name: 'Grafiti', w: 3, h: 1.6, bb: 'ninguno' },
};
const PAINT = {
  arbol(x, r) {
    x.fillStyle = '#5a3d26'; x.fillRect(29, 52, 6, 44);
    for (let k = 0; k < 260; k++) { const a = r() * 6.28, d = Math.sqrt(r()) * 27; x.fillStyle = ['#3e6b2f', '#4f7d36', '#2f5426', '#66903f', '#78a24a'][Math.floor(r() * 5)]; x.fillRect(Math.round(32 + Math.cos(a) * d - 3), Math.round(34 + Math.sin(a) * d * 0.9 - 3), 5, 5); }
  },
  palmera(x, r) {
    x.strokeStyle = '#7a5a3a'; x.lineWidth = 4; x.beginPath(); x.moveTo(34, 128); x.quadraticCurveTo(26, 70, 32, 22); x.stroke();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * 6.28; x.strokeStyle = k % 2 ? '#4f8a36' : '#3b6d2a'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(32, 22); x.quadraticCurveTo(32 + Math.cos(a) * 18, 14 + Math.sin(a) * 6, 32 + Math.cos(a) * 30, 26 + Math.abs(Math.sin(a)) * 14); x.stroke();
    }
  },
  arbusto(x, r) { for (let k = 0; k < 220; k++) { const a = r() * 3.14, d = Math.sqrt(r()) * 28; x.fillStyle = ['#3e6b2f', '#4f7d36', '#2f5426', '#66903f'][Math.floor(r() * 4)]; x.fillRect(Math.round(32 + Math.cos(a) * d - 3), Math.round(44 - Math.sin(a) * d * 0.75 - 3), 5, 5); } },
  cartel(x) {
    x.fillStyle = '#1d4f91'; x.fillRect(0, 0, 64, 20); x.strokeStyle = '#fff'; x.lineWidth = 2; x.strokeRect(2, 2, 60, 16);
    x.fillStyle = '#fff'; x.font = 'bold 11px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('PASAJE', 32, 11);
  },
  reja(x) {
    x.fillStyle = '#2b2b2e';
    x.fillRect(0, 2, 96, 3); x.fillRect(0, 36, 96, 3);
    for (let i = 2; i < 96; i += 7) { x.fillRect(i, 0, 2, 40); x.fillRect(i - 1, 0, 4, 3); }
  },
  ropa(x, r) {
    x.strokeStyle = '#ddd'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, 4); x.quadraticCurveTo(48, 12, 96, 4); x.stroke();
    let px = 4;
    while (px < 88) {
      const w = 8 + Math.floor(r() * 10), y = 4 + Math.sin((px / 96) * Math.PI) * 6, h = 10 + Math.floor(r() * 16);
      x.fillStyle = ['#e2574c', '#f2c14e', '#4d8fd6', '#ffffff', '#57b8a5', '#b65c8f', '#222'][Math.floor(r() * 7)];
      x.fillRect(px, Math.round(y), w, h); x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(px, Math.round(y) + h - 3, w, 3);
      px += w + 3 + Math.floor(r() * 4);
    }
  },
  grafiti(x, r) {
    const cols = ['#ff4fa3', '#25d0ff', '#ffe14a', '#7dff5a', '#ff7a1a'];
    x.lineCap = 'round'; x.lineJoin = 'round';
    for (let k = 0; k < 5; k++) { x.strokeStyle = cols[k]; x.lineWidth = 6 - k * 0.6; x.beginPath(); x.moveTo(8 + r() * 10, 20 + r() * 30); for (let s = 0; s < 6; s++) x.lineTo(10 + s * 14 + r() * 8, 10 + r() * 40); x.stroke(); }
    x.fillStyle = '#111'; x.font = 'bold 14px monospace'; x.fillText('VALPO', 26, 34);
  },
};
const SIZE = { arbol: [64, 96], palmera: [64, 128], arbusto: [64, 48], cartel: [64, 20], reja: [96, 40], ropa: [96, 40], grafiti: [96, 52] };
const _tex = new Map(), _url = new Map();
function canvasFor(key) {
  const [w, h] = SIZE[key] || [64, 64], c = cv(w, h), x = c.getContext('2d');
  (PAINT[key] || PAINT.arbol)(x, rng(key.length * 13 + 5));
  return c;
}
export function quadTexture(key) {
  if (!_tex.has(key)) {
    const t = new THREE.CanvasTexture(canvasFor(key));
    t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
    _tex.set(key, t);
  }
  return _tex.get(key);
}
export function quadTextureURL(key) { if (!_url.has(key)) _url.set(key, canvasFor(key).toDataURL()); return _url.get(key); }
