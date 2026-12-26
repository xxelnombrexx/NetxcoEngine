// Texturas de la demo "Kagura". Se arman con las mismas herramientas del motor:
//  · las de superficie salen del editor de nodos de material (matnodes) horneadas a imagen;
//  · las de recorte (follaje, carteles, yokai) se pintan a mano en 128 px o menos, estilo retro.
// Todo queda en Recursos, dentro del proyecto, así que viaja en el .nextco y en el APK.
import { newGraph, addNode, bake, imageKeys } from '../../js/core/matnodes.js';
import { assets } from '../../js/core/assets.js';

const S = 128;   // lado de las texturas de superficie: retro y barato en un celular de gama media
export const log = (...a) => console.log('[demo]', ...a);

export function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export function ctx(w, h = w) { const c = cv(w, h), x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; }
export function rng(seed) { let s = (seed >>> 0) || 7; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const toBlob = (c) => new Promise(r => c.toBlob(r, 'image/png'));

/** guarda un lienzo en Recursos y devuelve "img:<id>" */
export async function put(canvas, name, folder = 'Texturas de la demo') {
  const blob = await toBlob(canvas);
  const meta = await assets.add(new File([blob], name + '.png', { type: 'image/png' }), folder);
  return 'img:' + meta.id;
}

// ---------------------------------------------------------------- nodos
/**
 * Arma un grafo de nodos y lo hornea. spec(g, add, link) recibe el grafo vacío.
 * Devuelve { maps:{color,rough,metal,emissive,normal}, graph } ya en Recursos.
 */
export async function nodeTexture(name, res, spec, folder) {
  const g = newGraph({ color: '#cccccc', metal: 0, rough: 0.8, spec: 0.5, emissive: '#000000', emissiveStrength: 1, opacity: 1, map: '' });
  g.res = res; g.lineal = false;   // las recetas de las demos se ajustaron con la mezcla anterior a la v3.29
  // addNode ya pone los valores por defecto: solo se sobreescriben los que pide la receta
  const node = (type, x, y, p = {}) => { const n = addNode(g, type, x, y); Object.assign(n.p, p); return n; };
  const link = (a, out, b, inp) => g.links.push({ f: [a.id, out], t: [b.id, inp] });
  const out = g.nodes[0];
  spec({ g, node, link, out });
  const images = new Map();
  for (const k of imageKeys(g)) { const t = await assets.texture(k.slice(4)).catch(() => null); if (t?.image) images.set(k, t.image); }
  const r = bake(g, images, res);
  if (!r) throw new Error('No se pudo hornear ' + name);
  const maps = {};
  for (const [k, c] of Object.entries(r.maps)) maps[k] = await put(c, `${name}_${k}`, folder || 'Texturas de nodos (demo)');
  return { maps, graph: g };
}

// ---------------------------------------------------------------- recetas de superficie
/** piedra de granito gris verdosa: celdas + ruido fino, con relieve */
export const piedraSpec = ({ node, link, out }) => {
  const celdas = node('voronoi', 20, 20, { Escala: 7, Aleatoriedad: 1 });
  const grano = node('ruido', 20, 190, { Escala: 26, Detalle: 3, Rugosidad: 0.6, semilla: 4 });
  const rampa = node('rampa', 230, 20, { stops: [[0.06, '#55595a'], [0.35, '#8b8e8a'], [0.72, '#a8aaa4'], [1, '#bcbdb5']], interp: 'suave' });
  const mezcla = node('mezclar', 400, 90, { modo: 'multiplicar', Factor: 0.3 });
  const alt = node('mate', 230, 250, { op: 'sumar', B: 0.25 });
  link(celdas, 'Distancia', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(grano, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(celdas, 'Distancia', alt, 'A');
  link(alt, 'Valor', out, 'Relieve');
  out.p['Rugosidad'] = 0.92; out.p.relieve = 2.4;
};
/** madera pintada de bermellón (torii): vetas verticales suaves */
export const maderaSpec = (base, top) => ({ node, link, out }) => {
  const vetas = node('ondas', 20, 20, { Escala: 3.5, Distorsión: 1.6, Detalle: 3, tipo: 'bandas', dir: 'vertical' });
  const sucio = node('ruido', 20, 200, { Escala: 9, Detalle: 4, Rugosidad: 0.55, semilla: 9 });
  const rampa = node('rampa', 240, 20, { stops: [[0, base], [0.55, top], [1, base]], interp: 'suave' });
  const mezcla = node('mezclar', 420, 80, { modo: 'multiplicar', Factor: 0.22 });
  link(vetas, 'Factor', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(sucio, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(vetas, 'Factor', out, 'Relieve');
  out.p['Rugosidad'] = 0.78; out.p.relieve = 0.9;
};
/** camino de grava del sandō */
export const gravaSpec = ({ node, link, out }) => {
  const celdas = node('voronoi', 20, 20, { Escala: 30, Aleatoriedad: 1 });
  const ruido = node('ruido', 20, 190, { Escala: 13, Detalle: 4, Rugosidad: 0.6, semilla: 21 });
  const rampa = node('rampa', 240, 20, { stops: [[0.1, '#7b7265'], [0.45, '#a0968a'], [0.85, '#b8aea0'], [1, '#c6bdae']], interp: 'suave' });
  const mezcla = node('mezclar', 420, 90, { modo: 'multiplicar', Factor: 0.32 });
  link(celdas, 'Distancia', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(ruido, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(celdas, 'Distancia', out, 'Relieve');
  out.p['Rugosidad'] = 0.95; out.p.relieve = 1.6;
};
/** tatami: paja tejida en bandas */
export const tatamiSpec = ({ node, link, out }) => {
  const trama = node('ondas', 20, 20, { Escala: 34, Distorsión: 0.4, Detalle: 1, tipo: 'bandas', dir: 'horizontal' });
  const ruido = node('ruido', 20, 200, { Escala: 20, Detalle: 3, Rugosidad: 0.5, semilla: 13 });
  const rampa = node('rampa', 240, 20, { stops: [[0.1, '#8d8f52'], [0.5, '#a8a862'], [1, '#bdb978'], [1, '#bdb978']], interp: 'suave' });
  const mezcla = node('mezclar', 420, 90, { modo: 'multiplicar', Factor: 0.3 });
  link(trama, 'Factor', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(ruido, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(trama, 'Factor', out, 'Relieve');
  out.p['Rugosidad'] = 0.9; out.p.relieve = 1.2;
};
/** tierra del bosque con hojarasca */
export const tierraSpec = ({ node, link, out }) => {
  const ruido = node('ruido', 20, 20, { Escala: 9, Detalle: 5, Rugosidad: 0.65, semilla: 3 });
  const fino = node('ruido', 20, 200, { Escala: 22, Detalle: 3, Rugosidad: 0.5, semilla: 31 });
  const rampa = node('rampa', 240, 20, { stops: [[0.2, '#3b3326'], [0.5, '#4e4330'], [0.8, '#5e5138'], [1, '#6b5d42']], interp: 'suave' });
  const mezcla = node('mezclar', 420, 90, { modo: 'multiplicar', Factor: 0.4 });
  link(ruido, 'Factor', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(fino, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(ruido, 'Factor', out, 'Relieve');
  out.p['Rugosidad'] = 0.95; out.p.relieve = 1.4;
};

// ---------------------------------------------------------------- pintadas a mano
/** teja japonesa (kawara): hileras de canales redondeados */
export function teja() {
  const [c, x] = ctx(S), r = rng(5), fila = 26, onda = 16;
  x.fillStyle = '#2b3942'; x.fillRect(0, 0, S, S);
  for (let y = -fila; y < S + fila; y += fila) {
    for (let i = 0; i < S / onda + 1; i++) {
      const px = i * onda, v = r() * 14 - 7;
      const g = x.createLinearGradient(px, 0, px + onda, 0);
      g.addColorStop(0, `rgb(${32 + v},${44 + v},${52 + v})`);
      g.addColorStop(0.45, `rgb(${74 + v},${92 + v},${102 + v})`);
      g.addColorStop(1, `rgb(${26 + v},${36 + v},${44 + v})`);
      x.fillStyle = g; x.fillRect(px, y, onda, fila - 2);
      x.fillStyle = 'rgba(190,220,235,0.16)'; x.fillRect(px + 2, y + 2, onda - 10, 2);
    }
    x.fillStyle = '#1a242b'; x.fillRect(0, y + fila - 3, S, 3);
    x.fillStyle = 'rgba(160,190,205,0.1)'; x.fillRect(0, y + fila - 1, S, 1);
  }
  return c;
}
/** papel de shoji con bastidor de madera */
export function shoji(papel = '#efe4c8', marco = '#4a3526') {
  const [c, x] = ctx(S), r = rng(11);
  x.fillStyle = papel; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 900; i++) { const v = r() * 18; x.fillStyle = `rgba(${200 - v},${186 - v},${150 - v},0.10)`; x.fillRect(r() * S | 0, r() * S | 0, 2, 1); }
  x.fillStyle = marco;
  for (let i = 0; i <= S; i += 32) { x.fillRect(i - 2, 0, 4, S); x.fillRect(0, i - 2, S, 4); }
  x.fillStyle = 'rgba(255,255,255,0.18)';
  for (let i = 0; i <= S; i += 32) { x.fillRect(i - 2, 0, 1, S); x.fillRect(0, i - 2, S, 1); }
  x.fillStyle = marco; x.fillRect(0, 0, 6, S); x.fillRect(S - 6, 0, 6, S); x.fillRect(0, 0, S, 6); x.fillRect(0, S - 6, S, 6);
  return c;
}
/** muro blanco de santuario con zócalo */
export function yeso() {
  const [c, x] = ctx(S), r = rng(17);
  x.fillStyle = '#ddd6c6'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) { const v = r() * 26 - 13; x.fillStyle = `rgba(${190 + v},${182 + v},${166 + v},0.5)`; x.fillRect(r() * S | 0, r() * S | 0, 2, 2); }
  x.fillStyle = 'rgba(120,110,95,0.25)';
  for (let i = 0; i < 7; i++) { const y = r() * S; x.fillRect(0, y, S, 1); }
  return c;
}
/** agua del arroyo con ondas tipo seigaiha */
export function agua() {
  const [c, x] = ctx(S), base = x.createLinearGradient(0, 0, 0, S);
  base.addColorStop(0, '#20414a'); base.addColorStop(1, '#2d5a5e');
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(190,230,235,0.30)'; x.lineWidth = 1.5;
  for (let y = 0; y <= S; y += 16) for (let i = -1; i <= S / 22 + 1; i++) {
    const cx = i * 22 + ((y / 16) % 2) * 11;
    for (let k = 1; k <= 3; k++) { x.beginPath(); x.arc(cx, y, k * 3.4, Math.PI, 0); x.stroke(); }
  }
  x.fillStyle = 'rgba(255,255,255,0.07)'; x.fillRect(0, 0, S, S);
  return c;
}
/** musgo / pasto para los bordes del camino */
export function musgo() {
  const [c, x] = ctx(S), r = rng(23);
  x.fillStyle = '#24321e'; x.fillRect(0, 0, S, S);
  const cols = ['#2b3c23', '#334628', '#1e2a18', '#3b5230'];
  for (let i = 0; i < 900; i++) x.fillStyle = cols[r() * cols.length | 0], x.fillRect(r() * S | 0, r() * S | 0, 5, 5);
  for (let i = 0; i < 260; i++) { x.fillStyle = r() > .6 ? '#46603a' : '#1a2414'; x.fillRect(r() * S | 0, r() * S | 0, 3, 3); }
  return c;
}

// ---------------------------------------------------------------- recortes (quads con alfa)
/** caña de bambú con hojas: se usa como quad vertical */
export function bambu(seed = 1) {
  const [c, x] = ctx(64, 128), r = rng(seed * 31 + 3);
  const hoja = (px, py, dx, dy, col) => { x.fillStyle = col; x.beginPath(); x.ellipse(px + dx / 2, py + dy / 2, Math.abs(dx) / 2 + 3, 3, Math.atan2(dy, dx), 0, 6.3); x.fill(); };
  for (const [cx0, alto, ancho, col, sombra] of [[18, 128, 7, '#7c9a46', '#5c7532'], [34, 120, 8, '#8fae55', '#6a853c'], [48, 110, 6, '#6e8a3e', '#53692d']]) {
    const base = 128 - alto;
    x.fillStyle = col; x.fillRect(cx0, base, ancho, alto);
    x.fillStyle = sombra; x.fillRect(cx0 + ancho - 2, base, 2, alto);
    x.fillStyle = 'rgba(255,255,255,0.22)'; x.fillRect(cx0 + 1, base, 2, alto);
    x.fillStyle = '#4b5f2a';
    for (let y = base + 10; y < 128; y += 22) x.fillRect(cx0 - 1, y, ancho + 2, 2);
    for (let k = 0; k < 5; k++) {
      const y = base + 6 + r() * (alto * 0.55), s = r() > 0.5 ? 1 : -1;
      hoja(cx0 + ancho / 2, y, s * (12 + r() * 14), -6 - r() * 10, r() > 0.5 ? '#86a84e' : '#6b8a3c');
    }
  }
  return c;
}
/** cerezo en flor (sakura) */
export function sakura() {
  const [c, x] = ctx(96, 112), r = rng(77);
  x.strokeStyle = '#453629'; x.lineCap = 'round';
  x.lineWidth = 8; x.beginPath(); x.moveTo(48, 112); x.quadraticCurveTo(43, 84, 47, 62); x.stroke();
  // ramas abiertas en abanico, como un cerezo viejo
  const ramas = [[-1.15, 34], [-0.62, 40], [-0.12, 36], [0.45, 42], [1.05, 32]];
  x.lineWidth = 5;
  for (const [a, l] of ramas) {
    const ex = 47 + Math.sin(a) * l, ey = 62 - Math.cos(a) * l * 0.75;
    x.beginPath(); x.moveTo(47, 64); x.quadraticCurveTo(47 + Math.sin(a) * l * 0.5, 60 - Math.cos(a) * l * 0.5, ex, ey); x.stroke();
  }
  // flor en cúmulos sobre la punta de cada rama (silueta recortada, no un círculo)
  const flor = ['#f7c8da', '#f0a8c2', '#ffe2ec', '#e58cae', '#fbd5e2'];
  const cumulo = (cx0, cy, rad, n) => {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28, d = Math.pow(r(), 0.7) * rad;
      const px = cx0 + Math.cos(a) * d, py = cy + Math.sin(a) * d * 0.8;
      if (py > 84) continue;
      x.fillStyle = flor[r() * flor.length | 0];
      x.fillRect(px | 0, py | 0, 4, 4);
    }
  };
  for (const [a, l] of ramas) cumulo(47 + Math.sin(a) * l, 62 - Math.cos(a) * l * 0.75, 17 + r() * 5, 150);
  cumulo(47, 28, 20, 190); cumulo(30, 40, 15, 110); cumulo(66, 38, 15, 110);
  // pétalos sueltos cayendo
  for (let i = 0; i < 26; i++) { x.fillStyle = 'rgba(247,200,218,0.8)'; x.fillRect(8 + r() * 80 | 0, 56 + r() * 52 | 0, 3, 3); }
  return c;
}
/** pino japonés (matsu) de copas planas */
export function pino() {
  const [c, x] = ctx(96, 128), r = rng(91);
  x.strokeStyle = '#3d3026'; x.lineWidth = 6; x.lineCap = 'round';
  x.beginPath(); x.moveTo(50, 128); x.quadraticCurveTo(40, 92, 48, 64); x.stroke();
  x.lineWidth = 4;
  x.beginPath(); x.moveTo(47, 86); x.lineTo(24, 74); x.stroke();
  x.beginPath(); x.moveTo(48, 70); x.lineTo(74, 58); x.stroke();
  const copa = (cx0, cy, w, h) => {
    for (let i = 0; i < 260; i++) {
      const a = r() * 6.28, d = Math.sqrt(r());
      const px = cx0 + Math.cos(a) * d * w, py = cy + Math.sin(a) * d * h;
      x.fillStyle = ['#23402a', '#2d5033', '#1b3322', '#38643c'][r() * 4 | 0];
      x.fillRect(px | 0, py | 0, 4, 3);
    }
  };
  copa(24, 70, 20, 8); copa(74, 54, 20, 8); copa(48, 40, 30, 11); copa(44, 22, 22, 8);
  return c;
}
/** mata de hierba */
export function hierba() {
  const [c, x] = ctx(64, 48), r = rng(43);
  for (let i = 0; i < 26; i++) {
    const px = 4 + r() * 56, alto = 16 + r() * 26, incl = r() * 10 - 5;
    x.strokeStyle = ['#4a6b32', '#5c7f3c', '#3b5728', '#6d9147'][r() * 4 | 0];
    x.lineWidth = 2; x.beginPath(); x.moveTo(px, 48); x.quadraticCurveTo(px + incl, 48 - alto * 0.6, px + incl * 2.2, 48 - alto); x.stroke();
  }
  return c;
}
/** noren: cortina de tela partida con un kanji */
export function noren(texto = '湯', fondo = '#2d3b63', tinta = '#f2eadb') {
  const [c, x] = ctx(96, 64);
  x.fillStyle = fondo; x.fillRect(0, 0, 96, 64);
  x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(46, 10, 4, 54);
  x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(0, 0, 96, 5);
  x.fillStyle = tinta; x.font = 'bold 34px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(texto, 24, 34); x.fillText(texto === '湯' ? '屋' : '店', 72, 34);
  return c;
}
/** cartel vertical de madera con kanji */
export function cartel(texto = '神社') {
  const [c, x] = ctx(32, 96);
  x.fillStyle = '#5b4328'; x.fillRect(0, 0, 32, 96);
  x.fillStyle = '#6d5231'; x.fillRect(2, 2, 28, 92);
  x.fillStyle = '#3a2a18'; x.fillRect(2, 2, 28, 3); x.fillRect(2, 91, 28, 3);
  x.fillStyle = '#f0e6d2'; x.font = 'bold 20px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  [...texto].forEach((ch, i) => x.fillText(ch, 16, 26 + i * 26));
  return c;
}
/** omamori: amuleto de tela con borla, lo que hay que juntar */
export function omamori(color = '#b4324a') {
  const [c, x] = ctx(48, 64);
  x.fillStyle = color; x.beginPath(); x.roundRect(10, 14, 28, 40, 3); x.fill();
  x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(12, 16, 6, 36);
  x.fillStyle = '#e8c86a'; x.fillRect(10, 20, 28, 3);
  x.strokeStyle = '#e8c86a'; x.lineWidth = 2;
  x.beginPath(); x.moveTo(18, 14); x.quadraticCurveTo(24, 2, 30, 14); x.stroke();
  x.fillStyle = '#f3e7c9'; x.font = 'bold 13px serif'; x.textAlign = 'center';
  x.fillText('御', 24, 38); x.fillText('守', 24, 51);
  return c;
}
/** farol de papel (chōchin) colgante, con su luz */
export function chochin(texto = '祭') {
  const [c, x] = ctx(48, 72);
  const g = x.createLinearGradient(0, 0, 48, 0);
  g.addColorStop(0, '#b8582c'); g.addColorStop(0.42, '#f3c66a'); g.addColorStop(1, '#a84a28');
  x.fillStyle = g; x.beginPath(); x.ellipse(24, 38, 17, 26, 0, 0, 6.3); x.fill();
  x.strokeStyle = 'rgba(90,40,20,0.35)'; x.lineWidth = 1;
  for (let y = 16; y < 62; y += 5) { x.beginPath(); x.moveTo(8, y); x.quadraticCurveTo(24, y + 2, 40, y); x.stroke(); }
  x.fillStyle = '#2a1a12'; x.fillRect(16, 8, 16, 6); x.fillRect(16, 62, 16, 6);
  x.fillStyle = '#6b1f16'; x.font = 'bold 18px serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(texto, 24, 38);
  return c;
}

// ---------------------------------------------------------------- yokai (hojas de sprites)
/** oni: máscara flotante con melena, 4 cuadros de flotar */
export function oni() {
  const W = 64, H = 64, [c, x] = ctx(W * 4, H), r = rng(67);
  for (let f = 0; f < 4; f++) {
    const ox = f * W, bob = [0, -2, 0, 2][f];
    x.save(); x.translate(ox, bob);
    // melena: mechones gruesos alrededor, más largos abajo
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * 6.28, largo = 20 + (Math.sin(a) > 0 ? 10 : 4) + r() * 5;
      x.strokeStyle = i % 3 ? '#1b1510' : '#2a2018'; x.lineWidth = 5; x.lineCap = 'round';
      x.beginPath(); x.moveTo(32 + Math.cos(a) * 11, 34 + Math.sin(a) * 12);
      x.lineTo(32 + Math.cos(a) * largo, 34 + Math.sin(a) * largo * 0.95); x.stroke();
    }
    // cuernos
    x.fillStyle = '#efe6d2';     x.beginPath(); x.moveTo(19, 20); x.lineTo(13, 2); x.lineTo(27, 15); x.fill();
    x.beginPath(); x.moveTo(45, 20); x.lineTo(51, 2); x.lineTo(37, 15); x.fill();
    x.fillStyle = '#cfc3a8'; x.fillRect(14, 6, 3, 3); x.fillRect(47, 6, 3, 3);
    // cara
    x.fillStyle = '#b8352b'; x.beginPath(); x.ellipse(32, 34, 17, 20, 0, 0, 6.3); x.fill();
    x.fillStyle = '#9a2a22'; x.beginPath(); x.ellipse(32, 45, 13, 10, 0, 0, 6.3); x.fill();
    x.fillStyle = '#cf4a38'; x.beginPath(); x.ellipse(27, 26, 8, 6, -0.3, 0, 6.3); x.fill();
    // ojos
    x.fillStyle = '#f7e06a';
    x.beginPath(); x.ellipse(25, 31, 5.5, 4.5, 0, 0, 6.3); x.fill();
    x.beginPath(); x.ellipse(39, 31, 5.5, 4.5, 0, 0, 6.3); x.fill();
    x.fillStyle = '#1a0d08';
    x.fillRect(f % 2 ? 23 : 24, 30, 3, 3); x.fillRect(f % 2 ? 37 : 38, 30, 3, 3);
    // cejas y boca con colmillos
    x.fillStyle = '#17120f'; x.fillRect(18, 23, 12, 4); x.fillRect(34, 23, 12, 4);
    x.fillStyle = '#2a0f0a'; x.beginPath(); x.ellipse(32, 46, 11, 6.5, 0, 0, 6.3); x.fill();
    x.fillStyle = '#f2e6cf';
    for (let i = 0; i < 5; i++) { x.fillRect(23 + i * 4.4, 41, 3, 5); x.fillRect(23 + i * 4.4, 49, 3, 3); }
    x.restore();
  }
  return c;
}
/** karakasa: paraguas de un ojo y una pata, 4 cuadros de salto */
export function karakasa() {
  const W = 64, H = 64, [c, x] = ctx(W * 4, H);
  for (let f = 0; f < 4; f++) {
    const ox = f * W, salto = [0, -4, -6, -2][f], giro = [-0.07, 0, 0.07, 0][f], cy = 16;
    x.save(); x.translate(ox + 32, 36 + salto); x.rotate(giro); x.translate(-32, -36);
    // copa a franjas (paraguas de papel)
    const cols = ['#7b2c3a', '#e8dcc4'];
    for (let i = 0; i < 8; i++) {
      x.fillStyle = cols[i % 2]; x.beginPath(); x.moveTo(32, cy);
      x.arc(32, cy, 24, Math.PI + (i / 8) * Math.PI, Math.PI + ((i + 1) / 8) * Math.PI); x.fill();
    }
    x.strokeStyle = '#3a2a1e'; x.lineWidth = 1;
    for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI; x.beginPath(); x.moveTo(32, cy + 1); x.lineTo(32 + Math.cos(a) * 23, cy + 1 + Math.sin(a) * 23); x.stroke(); }
    x.fillStyle = '#4a1b25'; x.fillRect(9, cy - 1, 46, 3);
    x.fillStyle = '#2a1a12'; x.fillRect(31, cy - 10, 2, 10);   // punta de arriba
    // ojo saltón y lengua
    x.fillStyle = '#f4ecd8'; x.beginPath(); x.ellipse(32, cy + 11, 9, 8, 0, 0, 6.3); x.fill();
    x.strokeStyle = '#2a1a12'; x.lineWidth = 1.5; x.beginPath(); x.ellipse(32, cy + 11, 9, 8, 0, 0, 6.3); x.stroke();
    x.fillStyle = '#1b1008'; x.beginPath(); x.ellipse(32 + (f === 1 ? -2 : f === 3 ? 2 : 0), cy + 11, 4, 4.5, 0, 0, 6.3); x.fill();
    x.fillStyle = '#c23a4a'; x.fillRect(29, cy + 19, 6, 5 + (f % 2) * 4);
    // mango y una sola pata con geta
    x.fillStyle = '#5a4026'; x.fillRect(30, cy + 20, 4, 16);
    x.fillStyle = '#d8c9a8'; x.fillRect(24, cy + 36, 16, 5);
    x.fillStyle = '#b9a884'; x.fillRect(26, cy + 41, 4, 4); x.fillRect(34, cy + 41, 4, 4);
    x.restore();
  }
  return c;
}
/** llama de farol, 4 cuadros */
export function llama() {
  const W = 32, H = 48, [c, x] = ctx(W * 4, H), r = rng(57);
  for (let f = 0; f < 4; f++) {
    const ox = f * W;
    for (const [col, k] of [['#ff9a2e', 1], ['#ffd45e', 0.68], ['#fff3c4', 0.36]]) {
      x.fillStyle = col; x.beginPath();
      x.moveTo(ox + 16, 46);
      x.quadraticCurveTo(ox + 16 - 11 * k, 32, ox + 16 - 3 * k, 20 - f);
      x.quadraticCurveTo(ox + 16 + (f % 2 ? 3 : -3), 10 + f, ox + 16, 4 + f * 1.5);
      x.quadraticCurveTo(ox + 16 + 5 * k, 14, ox + 16 + 10 * k, 30);
      x.quadraticCurveTo(ox + 16 + 6 * k, 44, ox + 16, 46);
      x.fill();
    }
    for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(255,220,140,0.8)'; x.fillRect(ox + 8 + r() * 16 | 0, 2 + r() * 14 | 0, 2, 2); }
  }
  return c;
}
/** pétalo de sakura para las partículas */
export function petalo() {
  const [c, x] = ctx(16);
  x.fillStyle = '#f7c3d6'; x.beginPath(); x.ellipse(8, 8, 6, 3.4, 0.6, 0, 6.3); x.fill();
  x.fillStyle = '#fde4ee'; x.beginPath(); x.ellipse(7, 7, 3.4, 1.8, 0.6, 0, 6.3); x.fill();
  return c;
}
