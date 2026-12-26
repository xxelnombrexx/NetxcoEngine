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
import { calcular, compile, valoresDe, aLienzo, imageKeys, addNode, NODE_TYPES, bsdfDirecto, fuenteDe, salidaDe } from './matnodes.js';

// horneado → propiedad del material. «datos» = R especular, G rugosidad, B metálico, juntos en una sola imagen (v3.29)
export const KEYS = { color: 'map', datos: 'datosMap', emissive: 'emissiveMap', normal: 'normalMap', trans: 'transMap', capa: 'capaMap' };
/** canal del editor de texturas → entrada del nodo de salida (BSDF) */
export const ENTRADA = { color: 'Color base', rough: 'Rugosidad', metal: 'Metálico', emissive: 'Emisión' };
const MASCARA = { color: 'Máscara de color', rough: 'Máscara de rugosidad', metal: 'Máscara de metálico', emissive: 'Máscara de emisión' };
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
/** ¿la pintura de este canal está como la dejamos? Entonces se combina en alta resolución.
 *  Con un BSDF directo: Pintura → Mezclar → BSDF. Si el material mezcla shaders: Pintura → Capa de pintura → salida. */
export function pinturaEstandar(g, ch) {
  const P = nodoPintura(g, ch), F = fuenteDe(g); if (!P || !F || P.mudo || F.mudo) return null;
  if (linkA(g, P.id, 'Escala') || (+P.p.Escala || 1) !== 1) return null;
  const viene = (l, salida) => l && l.f[0] === P.id && l.f[1] === salida, solo = (id) => !g.links.some(l => l.f[0] === P.id && l.t[0] !== id);
  if (F.type === 'capa') return viene(linkA(g, F.id, ENTRADA[ch]), 'Color') && viene(linkA(g, F.id, MASCARA[ch]), 'Alfa') && solo(F.id) ? { P, M: F } : null;
  if (F.type !== 'bsdf') return null;
  const sal = linkA(g, F.id, ENTRADA[ch]), M = sal && g.nodes.find(n => n.id === sal.f[0]);
  if (!M || M.mudo || M.type !== 'mezclar' || (M.p.modo && M.p.modo !== 'mezclar')) return null;
  return viene(linkA(g, M.id, 'Factor'), 'Alfa') && viene(linkA(g, M.id, 'B'), 'Color') && solo(M.id) ? { P, M } : null;
}
const gris = (v) => { const c = Math.round(Math.max(0, Math.min(1, +v || 0)) * 255).toString(16).padStart(2, '0'); return '#' + c + c + c; };
/** pone (o encuentra) el nodo «Pintura» del canal en el grafo; devuelve el nodo */
export function asegurarPintura(g, ch, img = '') {
  let P = nodoPintura(g, ch); if (P) { if (img) P.p.img = img; return P; }
  const directo = bsdfDirecto(g), sal = salidaDe(g), out = directo || sal, entrada = ENTRADA[ch]; if (!out || !entrada) return null;
  const x = out.x - 230, y = Math.max(...g.nodes.map(n => n.y)) + 260 + Object.keys(ENTRADA).indexOf(ch) * 40;   // debajo de todo, para no tapar otros nodos
  P = addNode(g, 'imagen', x - 230, y); P.p.img = img; P.p.pintura = ch; P.titulo = '🖌 Pintura (' + ({ color: 'color', rough: 'rugosidad', metal: 'metálico', emissive: 'emisión' })[ch] + ')';
  if (g.lineal && (ch === 'rough' || ch === 'metal')) P.p.espacio = 'datos';   // rugosidad y metálico son números pintados, no colores
  if (!directo) {   // el material mezcla shaders: la pintura va encima de todo, en una capa antes de la salida
    let C = fuenteDe(g);
    if (C?.type !== 'capa') {
      C = addNode(g, 'capa', sal.x, sal.y); sal.x += 260;
      const l = linkA(g, sal.id, 'Superficie'); if (l) { l.t = [C.id, 'Shader']; }
      g.links.push({ f: [C.id, 'Shader'], t: [sal.id, 'Superficie'] });
    }
    g.links = g.links.filter(l => !(l.t[0] === C.id && (l.t[1] === entrada || l.t[1] === MASCARA[ch])));
    g.links.push({ f: [P.id, 'Color'], t: [C.id, entrada] }, { f: [P.id, 'Alfa'], t: [C.id, MASCARA[ch]] });
    return P;
  }
  const antes = linkA(g, out.id, entrada);
  const M = addNode(g, 'mezclar', x, y); M.p.modo = 'mezclar'; M.titulo = 'Pintura encima'; if (P.p.espacio === 'datos') M.p.datos = true;
  const valor = out.p[entrada] ?? NODE_TYPES.bsdf.ins.find(i => i[0] === entrada)?.[2];
  M.p.A = ch === 'color' || ch === 'emissive' ? (typeof valor === 'string' ? valor : '#ffffff') : gris(valor);
  g.links = g.links.filter(l => !(l.t[0] === out.id && l.t[1] === entrada));
  if (antes) g.links.push({ f: [...antes.f], t: [M.id, 'A'] });
  g.links.push({ f: [P.id, 'Alfa'], t: [M.id, 'Factor'] }, { f: [P.id, 'Color'], t: [M.id, 'B'] }, { f: [M.id, 'Color'], t: [out.id, entrada] });
  return P;
}

// ---------------- horneado ----------------
/** canales cuya pintura se combina aparte, en su propia resolución: para los nodos esa imagen va transparente */
function sinPintura(g) {
  const est = {}, vacias = [];
  for (const ch of Object.keys(ENTRADA)) { const s = pinturaEstandar(g, ch); if (s) { est[ch] = s; if (s.P.p.img) vacias.push(s.P.p.img); } }
  return { est, vacias };
}
/** lo que arman los nodos debajo de la pintura de un canal, en un lienzo res × res (para verlo mientras se pinta) */
export async function debajo(g, ch, res = 512) {
  await cargarImagenes(imageKeys(g));
  const im = new Map(imagenes); const P = nodoPintura(g, ch); if (P?.p.img) im.set(P.p.img, TRANSPARENTE);
  const C = compile(g, im), S = C.superficie(); if (!S) return null;
  const R = res, d = new Uint8ClampedArray(R * R * 4), col = ch === 'color' || ch === 'emissive', f = { color: S.color, emissive: S.emi, rough: S.rough, metal: S.metal }[ch];
  for (let yy = 0; yy < R; yy++) { const v = 1 - (yy + 0.5) / R; for (let xx = 0; xx < R; xx++) { const r = f((xx + 0.5) / R, v), i = (yy * R + xx) * 4; if (col) { const c = C.aPant(r); d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; } else d[i] = d[i + 1] = d[i + 2] = r * 255; d[i + 3] = 255; } }
  return aLienzo(d, R);
}
/** valores del grafo → cambios para el material */
function parche(m, g, r) {
  const patch = { ...r.valores };
  if (r.alfaVaria) { if (m.blend === 'opaco') { patch.blend = 'recorte'; g.autoBlend = 'recorte'; } }
  else if (g.lineal && patch.opacity < 1) { if (m.blend === 'opaco') { patch.blend = 'mezcla'; g.autoBlend = 'mezcla'; } }
  else if (g.autoBlend) { if (m.blend === g.autoBlend) patch.blend = 'opaco'; delete g.autoBlend; }   // el modo lo pusieron los nodos: al volver a ser opaco, se quita
  return patch;
}
/** valores sueltos del material según el grafo (lo que cambia sobre la superficie queda neutro: lo pone el mapa) */
export function escalares(app, matId) {
  const m = MAT.getMat(matId), g = m?.nodes; if (!g) return;
  const C = compile(g, imagenes), S = C.superficie(); if (!S) return;
  MAT.updateMat(matId, parche(m, g, valoresDe(C, S)), app);
}

// ---- el Worker: se crea al primer horneado y se cierra solo si pasa un rato sin uso (es memoria del celular)
let obrero = null, obreroFalla = false, sueno = 0, pedido = 0;
const enviadas = new Map(), esperando = new Map();
function cerrarObrero(motivo) {
  obrero?.terminate(); obrero = null; enviadas.clear(); clearTimeout(sueno);
  for (const [, p] of esperando) p.no(new Error(motivo)); esperando.clear();
}
function pedir(g, res, ver, vacias) {
  if (!obrero) {
    obrero = new Worker(new URL('./matnodes.worker.js', import.meta.url), { type: 'module' });
    obrero.onmessage = (e) => { const p = esperando.get(e.data.id); esperando.delete(e.data.id); if (!esperando.size) sueno = setTimeout(() => cerrarObrero('sin uso'), 20000); if (e.data.error) p?.no(new Error(e.data.error)); else p?.ok(e.data.r); };
    obrero.onerror = (e) => { obreroFalla = true; cerrarObrero('El hilo de horneado falló: ' + (e.message || 'sin detalle')); };
  }
  clearTimeout(sueno);
  const nuevas = [], usa = new Set(imageKeys(g));
  for (const k of usa) { if (vacias.includes(k)) continue; const im = imagenes.get(k); if (enviadas.get(k) !== im) { nuevas.push([k, im || null]); enviadas.set(k, im); } }
  for (const k of [...enviadas.keys()]) if (!usa.has(k)) { nuevas.push([k, null]); enviadas.delete(k); }
  return new Promise((ok, no) => { const id = ++pedido; esperando.set(id, { ok, no }); obrero.postMessage({ id, g: { lineal: g.lineal, nodes: g.nodes, links: g.links }, res, ver, vacias, nuevas }); });
}
/** calcula los mapas del grafo en el Worker (o aquí mismo si el navegador no lo permite) */
export async function calcularFuera(g, res, { ver = null, vacias = [] } = {}) {
  await cargarImagenes(imageKeys(g));
  if (!obreroFalla && typeof Worker !== 'undefined') {
    try { return await pedir(g, res, ver, vacias); }
    catch (e) { obreroFalla = true; cerrarObrero('se usa el hilo principal'); console.warn('Horneado en el hilo principal:', e.message); window.nxLog?.('nodos', 'sin Worker: ' + e.message); }
  }
  const im = new Map(imagenes); for (const k of vacias) im.set(k, TRANSPARENTE);
  return calcular(g, im, res, { ver });
}

/** horneado en lienzos (sin guardar): la pintura estándar se combina encima en su resolución propia */
export async function hornearLienzos(g, res) {
  const { est, vacias } = sinPintura(g);
  const r = await calcularFuera(g, res, { vacias }); if (!r) return null;
  const maps = {}; for (const [k, d] of Object.entries(r.mapas)) maps[k] = aLienzo(d, r.R);
  for (const [ch, s] of Object.entries(est)) {
    const dato = { rough: 1, metal: 2 }[ch], key = dato ? 'datos' : ch, base = maps[key], pint = s.P.p.img && await imagenOriginal(s.P.p.img); if (!base || !pint) continue;
    const R = Math.max(base.width, pint.width), c = document.createElement('canvas'); c.width = c.height = R;
    const x = c.getContext('2d'); x.imageSmoothingEnabled = true; x.drawImage(base, 0, 0, R, R);
    if (!dato) x.drawImage(pint, 0, 0, R, R);
    else {   // la pintura de rugosidad o metálico entra solo en su canal
      const t = document.createElement('canvas'); t.width = t.height = R; const y = t.getContext('2d'); y.drawImage(pint, 0, 0, R, R);
      const A = x.getImageData(0, 0, R, R), a = A.data, b = y.getImageData(0, 0, R, R).data;
      for (let i = 0; i < a.length; i += 4) { const k = b[i + 3] / 255; if (k) a[i + dato] += (b[i] - a[i + dato]) * k; }
      x.putImageData(A, 0, 0); t.width = t.height = 0;
    }
    base.width = base.height = 0; maps[key] = c;
  }
  return { ...r, maps };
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
  // antes de la v3.29 rugosidad y metálico eran dos imágenes: las que horneó el grafo se sueltan
  if (r.roughVaria || (g.baked.rough && m.roughMap === 'img:' + g.baked.rough)) patch.roughMap = '';
  if (r.metalVaria || (g.baked.metal && m.metalMap === 'img:' + g.baked.metal)) patch.metalMap = '';
  delete g.baked.rough; delete g.baked.metal;
  g.avisos = r.avisos;
  MAT.updateMat(matId, { ...parche(m, g, r), ...patch }, app);
  app.changed?.();
  return true;
}
