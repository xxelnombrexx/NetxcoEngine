// Texturas de "Camanchaca · el faro": costa chilena de noche. Paleta fría, todo gastado y húmedo.
// Reutiliza los ayudantes de la demo anterior (horneado de nodos y guardado en Recursos).
import { ctx, rng, put, nodeTexture } from '../demo/tex.js';
export { put, nodeTexture };

const S = 128;

// ---------------------------------------------------------------- recetas de nodos
/** roca mojada de la punta: celdas grandes y grano, en gris verdoso */
export const rocaSpec = ({ node, link, out }) => {
  const celdas = node('voronoi', 20, 20, { Escala: 9, Aleatoriedad: 1 });
  const grano = node('ruido', 20, 190, { Escala: 22, Detalle: 4, Rugosidad: 0.6, semilla: 12 });
  const rampa = node('rampa', 240, 20, { stops: [[0.05, '#2b322f'], [0.35, '#454f49'], [0.7, '#5a635b'], [1, '#6d756a']], interp: 'suave' });
  const mezcla = node('mezclar', 420, 80, { modo: 'multiplicar', Factor: 0.42 });
  link(celdas, 'Distancia', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(grano, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(celdas, 'Distancia', out, 'Relieve');
  out.p['Rugosidad'] = 0.82; out.p.relieve = 3;
};
/** cemento viejo del muelle y la base de la torre */
export const cementoSpec = ({ node, link, out }) => {
  const ruido = node('ruido', 20, 20, { Escala: 7, Detalle: 5, Rugosidad: 0.55, semilla: 44 });
  const fino = node('ruido', 20, 200, { Escala: 30, Detalle: 3, Rugosidad: 0.5, semilla: 7 });
  const rampa = node('rampa', 240, 20, { stops: [[0.2, '#6a6b66'], [0.5, '#82837c'], [0.85, '#939389'], [1, '#a0a096']], interp: 'suave' });
  const mezcla = node('mezclar', 420, 90, { modo: 'multiplicar', Factor: 0.26 });
  link(ruido, 'Factor', rampa, 'Factor');
  link(rampa, 'Color', mezcla, 'A');
  link(fino, 'Color', mezcla, 'B');
  link(mezcla, 'Color', out, 'Color base');
  link(fino, 'Factor', out, 'Relieve');
  out.p['Rugosidad'] = 0.95; out.p.relieve = 0.8;
};
/** metal oxidado del generador y las barandas */
export const oxidoSpec = ({ node, link, out }) => {
  const manchas = node('ruido', 20, 20, { Escala: 8, Detalle: 5, Rugosidad: 0.7, semilla: 19 });
  const rampa = node('rampa', 240, 20, { stops: [[0.25, '#4a4d52'], [0.45, '#6b5a4a'], [0.68, '#8a5433'], [0.9, '#b06a33'], [1, '#5c5f63']], interp: 'suave' });
  const metal = node('rampa', 240, 220, { stops: [[0.3, '#ffffff'], [0.7, '#1a1a1a']], interp: 'suave' });
  link(manchas, 'Factor', rampa, 'Factor');
  link(rampa, 'Color', out, 'Color base');
  link(manchas, 'Factor', metal, 'Factor');
  link(metal, 'Alfa', out, 'Metálico');
  link(manchas, 'Factor', out, 'Relieve');
  out.p['Rugosidad'] = 0.68; out.p.relieve = 1.2;
};

// ---------------------------------------------------------------- pintadas
/** calamina (zinc acanalado) con óxido: el techo de media costa */
export function calamina() {
  const [c, x] = ctx(S), r = rng(31), paso = 14;
  for (let i = 0; i < S; i += paso) {
    const g = x.createLinearGradient(i, 0, i + paso, 0);
    g.addColorStop(0, '#596169'); g.addColorStop(0.42, '#8e979e'); g.addColorStop(0.75, '#6d757c'); g.addColorStop(1, '#474e55');
    x.fillStyle = g; x.fillRect(i, 0, paso, S);
  }
  for (let i = 0; i < 70; i++) {   // óxido en manchas
    const px = r() * S, py = r() * S, rad = 3 + r() * 9;
    x.fillStyle = `rgba(${120 + r() * 50 | 0},${60 + r() * 30 | 0},${30 + r() * 20 | 0},${0.1 + r() * 0.3})`;
    x.beginPath(); x.ellipse(px, py, rad, rad * 0.7, 0, 0, 6.3); x.fill();
  }
  x.fillStyle = 'rgba(20,24,28,0.5)';           // traslapes horizontales
  for (let y = 0; y < S; y += 64) x.fillRect(0, y, S, 2);
  return c;
}
/** tabla de madera pintada y descascarada (azul desvaído de caleta) */
export function tabla(base = '#4a6b74', viejo = '#6e5a46') {
  const [c, x] = ctx(S), r = rng(53), alto = 21;
  for (let y = 0; y < S; y += alto) {
    const v = r() * 18 - 9;
    x.fillStyle = `rgb(${parseInt(base.slice(1, 3), 16) + v},${parseInt(base.slice(3, 5), 16) + v},${parseInt(base.slice(5, 7), 16) + v})`;
    x.fillRect(0, y, S, alto - 1);
    x.fillStyle = 'rgba(0,0,0,0.42)'; x.fillRect(0, y + alto - 2, S, 2);
    for (let i = 0; i < 9; i++) {   // pintura saltada: asoma la madera
      const px = r() * S, pw = 4 + r() * 16;
      x.fillStyle = viejo + 'cc'; x.fillRect(px, y + 2 + r() * (alto - 6), pw, 2 + r() * 3);
    }
    x.strokeStyle = 'rgba(255,255,255,0.08)'; x.beginPath(); x.moveTo(0, y + 1); x.lineTo(S, y + 1); x.stroke();
  }
  for (let i = 0; i < 6; i++) { const px = 8 + r() * (S - 16), py = 4 + r() * (S - 8); x.fillStyle = '#2b2b2b'; x.beginPath(); x.arc(px, py, 1.6, 0, 6.3); x.fill(); }   // clavos
  return c;
}
/** yeso interior manchado de humedad */
export function yesoViejo() {
  const [c, x] = ctx(S), r = rng(67);
  x.fillStyle = '#bdb8a8'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 1400; i++) { const v = r() * 30 - 15; x.fillStyle = `rgba(${160 + v},${154 + v},${140 + v},0.45)`; x.fillRect(r() * S | 0, r() * S | 0, 2, 2); }
  for (let i = 0; i < 16; i++) {   // humedad desde abajo
    const px = r() * S, h = 20 + r() * 50;
    const g = x.createLinearGradient(0, S, 0, S - h);
    g.addColorStop(0, 'rgba(90,95,80,0.55)'); g.addColorStop(1, 'rgba(90,95,80,0)');
    x.fillStyle = g; x.fillRect(px - 10, S - h, 20 + r() * 20, h);
  }
  x.strokeStyle = 'rgba(70,70,62,0.35)'; x.lineWidth = 1;
  for (let i = 0; i < 4; i++) { x.beginPath(); let px = r() * S, py = r() * S; x.moveTo(px, py); for (let k = 0; k < 4; k++) { px += r() * 24 - 12; py += r() * 20; x.lineTo(px, py); } x.stroke(); }
  return c;
}
/** piso de madera interior */
export function pisoMadera() {
  const [c, x] = ctx(S), r = rng(89), alto = 16;
  for (let y = 0; y < S; y += alto) {
    const off = ((y / alto) % 2) * 40;
    for (let px = -40; px < S; px += 80) {
      const v = r() * 22 - 11;
      x.fillStyle = `rgb(${86 + v},${64 + v},${44 + v})`; x.fillRect(px + off, y, 79, alto - 1);
      x.strokeStyle = 'rgba(40,28,18,0.45)'; x.lineWidth = 1;
      for (let k = 0; k < 3; k++) { x.beginPath(); x.moveTo(px + off + r() * 79, y); x.lineTo(px + off + r() * 79, y + alto); x.stroke(); }
      x.fillStyle = 'rgba(20,14,8,0.6)'; x.fillRect(px + off + 78, y, 2, alto);
    }
    x.fillStyle = 'rgba(20,14,8,0.55)'; x.fillRect(0, y + alto - 2, S, 2);
  }
  return c;
}
/** mar de noche: olas largas y espuma tenue */
export function mar() {
  const [c, x] = ctx(S), r = rng(97);
  const g = x.createLinearGradient(0, 0, 0, S);
  g.addColorStop(0, '#0e1b24'); g.addColorStop(0.5, '#132430'); g.addColorStop(1, '#0b161e');
  x.fillStyle = g; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 26; i++) {
    const y = r() * S, w = 20 + r() * 60;
    x.strokeStyle = `rgba(150,180,195,${0.05 + r() * 0.12})`; x.lineWidth = 1 + r() * 1.5;
    x.beginPath(); x.moveTo(r() * S, y); x.bezierCurveTo(r() * S, y - 4, r() * S, y + 4, r() * S + w, y); x.stroke();
  }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(200,225,235,${0.05 + r() * 0.1})`; x.fillRect(r() * S | 0, r() * S | 0, 2 + r() * 3 | 0, 1); }
  return c;
}
/** vidrio de la linterna del faro (lente de Fresnel: anillos) */
export function lente() {
  const [c, x] = ctx(64);
  x.fillStyle = 'rgba(190,220,230,0.35)'; x.fillRect(0, 0, 64, 64);
  x.strokeStyle = 'rgba(240,250,255,0.75)'; x.lineWidth = 2;
  for (let y = 2; y < 64; y += 6) { x.beginPath(); x.moveTo(0, y); x.lineTo(64, y); x.stroke(); }
  x.strokeStyle = 'rgba(120,150,165,0.5)'; x.lineWidth = 1;
  for (let y = 5; y < 64; y += 6) { x.beginPath(); x.moveTo(0, y); x.lineTo(64, y); x.stroke(); }
  return c;
}

// ---------------------------------------------------------------- recortes
/** pasto costero reseco */
export function pastoCosta() {
  const [c, x] = ctx(64, 40), r = rng(101);
  for (let i = 0; i < 30; i++) {
    const px = 3 + r() * 58, alto = 10 + r() * 24, incl = r() * 14 - 7;
    x.strokeStyle = ['#5a5f3c', '#6d7046', '#474b2e', '#7d7a52'][r() * 4 | 0];
    x.lineWidth = 1.6; x.beginPath(); x.moveTo(px, 40); x.quadraticCurveTo(px + incl, 40 - alto * 0.6, px + incl * 2, 40 - alto); x.stroke();
  }
  return c;
}
/** nota de papel clavada en la pared */
export function nota() {
  const [c, x] = ctx(48, 64);
  x.fillStyle = '#d8d2bc'; x.fillRect(4, 4, 40, 56);
  x.fillStyle = 'rgba(120,110,85,0.35)'; x.fillRect(4, 4, 40, 4); x.fillRect(4, 56, 40, 4);
  x.fillStyle = '#4a4636';
  for (let y = 14; y < 54; y += 6) x.fillRect(9, y, 10 + Math.random() * 22 | 0, 1.6);
  x.fillStyle = '#8a2b22'; x.beginPath(); x.arc(24, 6, 2.4, 0, 6.3); x.fill();
  return c;
}
/** gaviota quieta sobre una roca */
export function gaviota() {
  const [c, x] = ctx(32, 24);
  x.fillStyle = '#e6e8e4'; x.beginPath(); x.ellipse(15, 14, 9, 6, -0.1, 0, 6.3); x.fill();
  x.fillStyle = '#c9ccc6'; x.beginPath(); x.ellipse(11, 14, 6, 4, 0.2, 0, 6.3); x.fill();
  x.fillStyle = '#e6e8e4'; x.beginPath(); x.arc(23, 9, 4, 0, 6.3); x.fill();
  x.fillStyle = '#e8b53a'; x.fillRect(26, 8, 5, 2);
  x.fillStyle = '#2a2a2a'; x.fillRect(23, 7, 2, 2);
  x.fillStyle = '#53585c'; x.fillRect(13, 19, 2, 4); x.fillRect(18, 19, 2, 4);
  return c;
}
