// Horneado de los nodos de material (v3.21). Antes vivía dentro del editor de nodos y solo funcionaba con ese
// editor abierto; ahora lo usan los dos: el editor de nodos (espacio Material) y el editor de texturas.
//
// Pintar con nodos: la pintura de un canal entra al grafo como un nodo Imagen «Pintura» encima de lo que ya
// armaban los nodos (Mezclar: Factor ← Pintura.Alfa, A ← lo de antes, B ← Pintura.Color). Así la pintura nunca
// borra el material de nodos y los nodos nunca borran la pintura. El resultado final se hornea en el mapa
// del material (el que usan el juego, la exportación y el APK).
import { assets } from './assets.js';
import { getProcTexture } from './textures.js';
import * as MAT from './materials.js';
import { bake, compile, imageKeys, addNode, NODE_TYPES } from './matnodes.js';

export const KEYS = { color: 'map', metal: 'metalMap', rough: 'roughMap', emissive: 'emissiveMap', normal: 'normalMap' };
/** canal del editor de texturas → entrada del nodo de salida (BSDF) */
export const ENTRADA = { color: 'Color base', rough: 'Rugosidad', metal: 'Metálico', emissive: 'Emisión' };
const TRANSPARENTE = { w: 1, h: 1, data: new Uint8ClampedArray(4) };

// ---------------- imágenes que leen los nodos (compartidas por los dos editores) ----------------
export const imagenes = new Map();   // clave ('img:id' o textura incluida) → { w, h, data }
export function olvidarImagen(key) { imagenes.delete(key); }
export async function cargarImagenes(keys) {
  for (const key of keys) {
    if (!key || imagenes.has(key)) continue;
    let img = null;
    try {
      if (key.startsWith('img:')) { const url = await assets.url(key.slice(4)); img = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url; }); }
      else img = getProcTexture(key)?.image;
    } catch { img = null; }
    if (!img) continue;
    const S = Math.min(1024, Math.max(64, img.width || 256)), c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = (img.width || 0) > 128; x.drawImage(img, 0, 0, S, S);
    imagenes.set(key, { w: S, h: S, data: x.getImageData(0, 0, S, S).data });
    c.width = c.height = 0;
  }
  return imagenes;
}

// ---------------- nodo de pintura ----------------
const linkA = (g, nodo, entrada) => g.links.find(l => l.t[0] === nodo && l.t[1] === entrada);
export const nodoPintura = (g, ch) => g?.nodes.find(n => n.type === 'imagen' && n.p.pintura === ch) || null;
/** ¿la pintura de este canal está como la dejamos (Pintura → Mezclar → salida)? Entonces se combina en alta resolución */
export function pinturaEstandar(g, ch) {
  const P = nodoPintura(g, ch), out = g?.nodes.find(n => n.type === 'bsdf'); if (!P || !out) return null;
  const sal = linkA(g, out.id, ENTRADA[ch]); if (!sal) return null;
  const M = g.nodes.find(n => n.id === sal.f[0]);
  if (!M || M.type !== 'mezclar' || (M.p.modo && M.p.modo !== 'mezclar')) return null;
  const f = linkA(g, M.id, 'Factor'), b = linkA(g, M.id, 'B');
  if (!f || f.f[0] !== P.id || f.f[1] !== 'Alfa' || !b || b.f[0] !== P.id || b.f[1] !== 'Color') return null;
  if (g.links.some(l => l.f[0] === P.id && l.t[0] !== M.id) || linkA(g, P.id, 'Escala') || (+P.p.Escala || 1) !== 1) return null;
  return { P, M };
}
const gris = (v) => { const c = Math.round(Math.max(0, Math.min(1, +v || 0)) * 255).toString(16).padStart(2, '0'); return '#' + c + c + c; };
/** pone (o encuentra) el nodo «Pintura» del canal en el grafo; devuelve el nodo */
export function asegurarPintura(g, ch, img = '') {
  let P = nodoPintura(g, ch); if (P) { if (img) P.p.img = img; return P; }
  const out = g.nodes.find(n => n.type === 'bsdf'), entrada = ENTRADA[ch]; if (!out || !entrada) return null;
  const antes = linkA(g, out.id, entrada);
  const x = out.x - 230, y = Math.max(...g.nodes.map(n => n.y)) + 260 + Object.keys(ENTRADA).indexOf(ch) * 40;   // debajo de todo, para no tapar otros nodos
  P = addNode(g, 'imagen', x - 230, y); P.p.img = img; P.p.pintura = ch; P.titulo = '🖌 Pintura (' + ({ color: 'color', rough: 'rugosidad', metal: 'metálico', emissive: 'emisión' })[ch] + ')';
  const M = addNode(g, 'mezclar', x, y); M.p.modo = 'mezclar'; M.titulo = 'Pintura encima';
  const valor = out.p[entrada] ?? NODE_TYPES.bsdf.ins.find(i => i[0] === entrada)?.[2];
  M.p.A = ch === 'color' || ch === 'emissive' ? (typeof valor === 'string' ? valor : '#ffffff') : gris(valor);
  g.links = g.links.filter(l => !(l.t[0] === out.id && l.t[1] === entrada));
  if (antes) g.links.push({ f: [...antes.f], t: [M.id, 'A'] });
  g.links.push({ f: [P.id, 'Alfa'], t: [M.id, 'Factor'] }, { f: [P.id, 'Color'], t: [M.id, 'B'] }, { f: [M.id, 'Color'], t: [out.id, entrada] });
  return P;
}

// ---------------- horneado ----------------
/** imágenes con la pintura de los canales estándar vacía (transparente): lo que arman los nodos debajo */
function sinPintura(g) {
  const im = new Map(imagenes), est = {};
  for (const ch of Object.keys(ENTRADA)) { const s = pinturaEstandar(g, ch); if (s) { est[ch] = s; if (s.P.p.img) im.set(s.P.p.img, TRANSPARENTE); } }
  return { im, est };
}
/** lo que arman los nodos debajo de la pintura de un canal, en un lienzo res × res (para verlo mientras se pinta) */
export async function debajo(g, ch, res = 512) {
  await cargarImagenes(imageKeys(g));
  const im = new Map(imagenes); const P = nodoPintura(g, ch); if (P?.p.img) im.set(P.p.img, TRANSPARENTE);
  const C = compile(g, im); if (!C.out) return null;
  const R = res, cv = document.createElement('canvas'); cv.width = cv.height = R;
  const x = cv.getContext('2d'), img = x.createImageData(R, R), d = img.data, cl = (v) => Math.max(0, Math.min(1, v)) * 255;
  const entrada = ENTRADA[ch], col = ch === 'color' || ch === 'emissive', f = C.input(entrada, col ? 'c' : 'f');
  for (let yy = 0; yy < R; yy++) { const v = 1 - (yy + 0.5) / R; for (let xx = 0; xx < R; xx++) { const r = f((xx + 0.5) / R, v), i = (yy * R + xx) * 4; if (col) { d[i] = cl(r[0]); d[i + 1] = cl(r[1]); d[i + 2] = cl(r[2]); } else d[i] = d[i + 1] = d[i + 2] = cl(r); d[i + 3] = 255; } }
  x.putImageData(img, 0, 0); return cv;
}
/** valores sueltos del material según el nodo de salida (lo conectado queda neutro: lo pone el mapa) */
export function escalares(app, matId) {
  const m = MAT.getMat(matId), g = m?.nodes, b = g?.nodes.find(n => n.type === 'bsdf'); if (!m || !b) return;
  const L = (nm) => g.links.some(l => l.t[0] === b.id && l.t[1] === nm), p = b.p, patch = {};
  patch.color = L('Color base') ? '#ffffff' : p['Color base']; patch.metal = L('Metálico') ? 1 : +p['Metálico']; patch.rough = L('Rugosidad') ? 1 : +p['Rugosidad'];
  patch.spec = +p['Especular']; patch.emissive = L('Emisión') ? '#ffffff' : p['Emisión']; patch.emissiveStrength = +p['Fuerza de emisión'];
  patch.opacity = L('Alfa') ? 1 : +p['Alfa'];
  if (L('Alfa') && m.blend === 'opaco') patch.blend = 'recorte';
  MAT.updateMat(matId, patch, app);
}
/** horneado en lienzos (sin guardar): la pintura estándar se combina encima en su resolución propia */
export async function hornearLienzos(g, res) {
  await cargarImagenes(imageKeys(g));
  const { im, est } = sinPintura(g);
  const r = bake(g, im, res); if (!r) return null;
  for (const [ch, s] of Object.entries(est)) {
    const base = r.maps[ch], pint = s.P.p.img && await imagenOriginal(s.P.p.img); if (!base || !pint) continue;
    const R = Math.max(res, pint.width), c = document.createElement('canvas'); c.width = c.height = R;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(base, 0, 0, R, R); x.drawImage(pint, 0, 0, R, R);
    base.width = base.height = 0; r.maps[ch] = c;
  }
  return r;
}
async function imagenOriginal(key) {
  if (!key.startsWith('img:')) return getProcTexture(key)?.image || null;
  try { const url = await assets.url(key.slice(4)); return await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url; }); } catch { return null; }
}
const fila = new Map();   // material → promesa: los horneados del mismo material van uno tras otro
/** horneado final: guarda los mapas en Recursos › Texturas de nodos y los conecta al material */
export function hornear(app, matId) {
  const p = (fila.get(matId) || Promise.resolve()).then(() => hornearYa(app, matId)).catch((e) => { console.error(e); return false; });
  fila.set(matId, p); return p;
}
async function hornearYa(app, matId) {
  const m = MAT.getMat(matId), g = m?.nodes; if (!g?.on) return false;
  const r = await hornearLienzos(g, g.res || 512); if (!r) return false;
  g.baked = g.baked || {}; const patch = {};
  const safe = (s) => s.replace(/[^\wÀ-ſ -]/g, '').trim() || 'material';
  for (const [ch, key] of Object.entries(KEYS)) {
    const cv = r.maps[ch];
    if (!cv) { if (g.baked[ch] && m[key] === 'img:' + g.baked[ch]) patch[key] = ''; continue; }
    const blob = await new Promise(ok => cv.toBlob(ok, 'image/png')); cv.width = cv.height = 0; if (!blob) continue;
    const name = `${safe(m.name)}_nodos_${ch}.png`, old = g.baked[ch] && assets.get(g.baked[ch]);
    const id = old ? (await assets.put({ ...old, name, size: blob.size, type: 'image/png' }, await blob.arrayBuffer()), old.id) : (await assets.add(new File([blob], name, { type: 'image/png' }), 'Texturas de nodos')).id;
    g.baked[ch] = id; MAT.forgetTexture('img:' + id); patch[key] = 'img:' + id;
  }
  escalares(app, matId);
  MAT.updateMat(matId, patch, app);
  app.changed?.();
  return true;
}
