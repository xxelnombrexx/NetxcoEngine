// Lienzo 2D (v3.15): documentos de dibujo con capas.
// Se guardan como archivos ".lienzo" en Archivos (IndexedDB), nunca dentro del proyecto
// (el proyecto vive en el almacenamiento chico del navegador y las imágenes no caben).
//
// doc = { v: 1, nombre, w, h, fondo: 'transparente' | '#rrggbb', exportado?: idPNG,
//         capas: [{ id, nombre, tipo: 'pixel'|'texto'|'imagen', visible, opacidad, modo, x, y,
//                   png?: dataURL, texto?: {...}, video?: { desde, hasta, fundido } }] }
// En memoria cada capa de píxeles tiene además .cv (un canvas del tamaño del documento).
import { assets } from './assets.js';

export const MODOS = { normal: 'source-over', multiplicar: 'multiply', pantalla: 'screen', superponer: 'overlay', sumar: 'lighter', oscurecer: 'darken', aclarar: 'lighten', diferencia: 'difference', color: 'color' };
export const MODO_NOMBRES = { normal: 'Normal', multiplicar: 'Multiplicar', pantalla: 'Pantalla', superponer: 'Superponer', sumar: 'Sumar (brillo)', oscurecer: 'Oscurecer', aclarar: 'Aclarar', diferencia: 'Diferencia', color: 'Color' };
export const LADO_MAX = { alto: 2048, medio: 2048, bajo: 1024, seguro: 512 };
export const MAX_CAPAS = 24;
export const TEXTO_DEF = {
  contenido: 'Texto', fuente: 'system-ui, sans-serif', tam: 48, color: '#ffffff', negrita: true, cursiva: false, alinear: 'izquierda', interlineado: 1.2, espaciado: 0, pixelado: false,
  contorno: { on: false, color: '#000000', ancho: 4 },
  sombra: { on: false, color: '#000000', x: 4, y: 4, desenfoque: 6 },
  degradado: { on: false, color2: '#ffcf3a' },
  brillo: { on: false, color: '#ff9a1a', fuerza: 16 },
};
const uid = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const lienzoCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };

export function docNuevo(nombre = 'Lienzo', w = 512, h = 512, fondo = 'transparente') {
  const d = { v: 1, nombre, w, h, fondo, capas: [] };
  d.capas.push(capaPixel(d, 'Capa 1'));
  return d;
}
export function capaPixel(doc, nombre = 'Capa') { return { id: uid(), nombre, tipo: 'pixel', visible: true, opacidad: 1, modo: 'normal', x: 0, y: 0, cv: lienzoCanvas(doc.w, doc.h) }; }
export function capaTexto(doc, x = 20, y = 20, contenido = 'Texto') { return { id: uid(), nombre: 'Texto', tipo: 'texto', visible: true, opacidad: 1, modo: 'normal', x, y, texto: { ...structuredClone(TEXTO_DEF), contenido } }; }
export function capaImagen(doc, img, nombre = 'Imagen') {
  const c = lienzoCanvas(doc.w, doc.h), k = Math.min(1, doc.w / img.width, doc.h / img.height);
  const w = Math.round(img.width * k), h = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, Math.round((doc.w - w) / 2), Math.round((doc.h - h) / 2), w, h);
  return { id: uid(), nombre, tipo: 'pixel', visible: true, opacidad: 1, modo: 'normal', x: 0, y: 0, cv: c };
}

// ------------------------------------------------------------- texto con estilo
/** dibuja una capa de texto en ctx (coordenadas del documento) */
export function dibujarTexto(ctx, capa) {
  const T = { ...TEXTO_DEF, ...capa.texto };
  const tam = Math.max(4, +T.tam || 48);
  const fuente = `${T.cursiva ? 'italic ' : ''}${T.negrita ? 'bold ' : ''}${tam}px ${T.fuente || 'sans-serif'}`;
  const lineas = String(T.contenido ?? '').split('\n');
  const alinear = { izquierda: 'left', centro: 'center', derecha: 'right' }[T.alinear] || 'left';
  ctx.save();
  ctx.font = fuente; ctx.textBaseline = 'top'; ctx.textAlign = alinear;
  try { ctx.letterSpacing = (+T.espaciado || 0) + 'px'; } catch { /* */ }
  const paso = tam * (+T.interlineado || 1.2);
  const anchoMax = Math.max(1, ...lineas.map(l => ctx.measureText(l).width));
  const relleno = () => {
    if (T.degradado?.on) { const g = ctx.createLinearGradient(0, capa.y, 0, capa.y + paso * lineas.length); g.addColorStop(0, T.color); g.addColorStop(1, T.degradado.color2 || T.color); return g; }
    return T.color;
  };
  const cadaLinea = (fn) => lineas.forEach((l, i) => fn(l, capa.x, capa.y + i * paso));
  // brillo (resplandor sin desplazamiento) y sombra
  if (T.brillo?.on) { ctx.save(); ctx.shadowColor = T.brillo.color; ctx.shadowBlur = Math.max(0, +T.brillo.fuerza || 0); ctx.fillStyle = T.brillo.color; cadaLinea((l, x, y) => { ctx.fillText(l, x, y); ctx.fillText(l, x, y); }); ctx.restore(); }
  if (T.sombra?.on) { ctx.save(); ctx.shadowColor = T.sombra.color; ctx.shadowBlur = Math.max(0, +T.sombra.desenfoque || 0); ctx.shadowOffsetX = +T.sombra.x || 0; ctx.shadowOffsetY = +T.sombra.y || 0; ctx.fillStyle = T.sombra.color; cadaLinea((l, x, y) => ctx.fillText(l, x, y)); ctx.restore(); }
  if (T.contorno?.on && +T.contorno.ancho > 0) { ctx.save(); ctx.lineJoin = 'round'; ctx.miterLimit = 2; ctx.strokeStyle = T.contorno.color; ctx.lineWidth = +T.contorno.ancho * 2; cadaLinea((l, x, y) => ctx.strokeText(l, x, y)); ctx.restore(); }
  ctx.fillStyle = relleno(); cadaLinea((l, x, y) => ctx.fillText(l, x, y));
  ctx.restore();
  const x0 = alinear === 'left' ? capa.x : alinear === 'center' ? capa.x - anchoMax / 2 : capa.x - anchoMax;
  return { x: x0, y: capa.y, w: anchoMax, h: paso * lineas.length };
}
/** caja de una capa de texto (para elegirla y moverla) */
export function cajaTexto(capa) { const c = lienzoCanvas(4, 4).getContext('2d'); return dibujarTextoMedido(c, capa); }
function dibujarTextoMedido(ctx, capa) {
  const T = { ...TEXTO_DEF, ...capa.texto }, tam = Math.max(4, +T.tam || 48);
  ctx.font = `${T.cursiva ? 'italic ' : ''}${T.negrita ? 'bold ' : ''}${tam}px ${T.fuente || 'sans-serif'}`;
  try { ctx.letterSpacing = (+T.espaciado || 0) + 'px'; } catch { /* */ }
  const lineas = String(T.contenido ?? '').split('\n'), paso = tam * (+T.interlineado || 1.2);
  const w = Math.max(1, ...lineas.map(l => ctx.measureText(l).width));
  const al = T.alinear === 'centro' ? 0.5 : T.alinear === 'derecha' ? 1 : 0;
  return { x: capa.x - w * al, y: capa.y, w, h: paso * lineas.length };
}

// ------------------------------------------------------------- componer
/** opacidad de una capa en el tiempo t (segundos) según su ventana de video; null = siempre */
export function alfaEnTiempo(capa, t) {
  const V = capa.video; if (t === null || t === undefined || !V || (V.desde == null && V.hasta == null)) return 1;
  const a = +V.desde || 0, b = V.hasta === '' || V.hasta == null ? Infinity : +V.hasta, f = Math.max(0, +V.fundido || 0);
  if (t < a || t > b) return 0;
  if (f > 0) return Math.min(1, (t - a) / f, b === Infinity ? 1 : (b - t) / f);
  return 1;
}
/** compone todas las capas visibles en un canvas del tamaño pedido (t = tiempo del video, o null) */
export function componer(doc, { w = doc.w, h = doc.h, t = null, fondo = true, destino = null, sinCapa = null, extra = null, ajuste = 'estirar' } = {}) {
  const c = destino || lienzoCanvas(w, h), x = c.getContext('2d');
  if (!destino) x.clearRect(0, 0, w, h);
  x.save();
  if (ajuste === 'contener') { const k = Math.min(w / doc.w, h / doc.h); x.translate((w - doc.w * k) / 2, (h - doc.h * k) / 2); x.scale(k, k); }   // sin deformar, centrado
  else x.scale(w / doc.w, h / doc.h);
  if (fondo && doc.fondo && doc.fondo !== 'transparente') { x.fillStyle = doc.fondo; x.fillRect(0, 0, doc.w, doc.h); }
  for (const capa of doc.capas) {
    if (!capa.visible || capa === sinCapa) continue;
    const a = (capa.opacidad ?? 1) * alfaEnTiempo(capa, t);
    if (a <= 0) continue;
    x.save();
    x.globalAlpha = a; x.globalCompositeOperation = MODOS[capa.modo] || 'source-over';
    if (capa.tipo === 'texto') {
      if (capa.texto?.pixelado) { const tmp = lienzoCanvas(doc.w, doc.h), tx = tmp.getContext('2d'); dibujarTexto(tx, capa); pixelar(tmp); x.imageSmoothingEnabled = false; x.drawImage(tmp, 0, 0); }
      else dibujarTexto(x, capa);
    } else if (capa.cv) x.drawImage(capa.cv, capa.x | 0, capa.y | 0);
    if (extra && extra.capa === capa) extra.dibujar(x);   // el trazo que se está dibujando, encima de su capa
    x.restore();
  }
  x.restore();
  return c;
}
/** quita el suavizado: cada píxel queda lleno o vacío (texto de aspecto retro) */
function pixelar(cv) {
  const x = cv.getContext('2d'), d = x.getImageData(0, 0, cv.width, cv.height);
  for (let i = 3; i < d.data.length; i += 4) d.data[i] = d.data[i] > 110 ? 255 : 0;
  x.putImageData(d, 0, 0);
}

// ------------------------------------------------------------- guardar y abrir
const cargarImg = (src) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('imagen dañada')); i.src = src; });
/** a JSON (las capas de píxeles como PNG) */
export function aJSON(doc) {
  return JSON.stringify({ v: 1, nombre: doc.nombre, w: doc.w, h: doc.h, fondo: doc.fondo, exportado: doc.exportado || null,
    capas: doc.capas.map(c => { const o = { ...c }; delete o.cv; if (c.cv) o.png = c.cv.toDataURL('image/png'); return o; }) });
}
/** desde JSON (async: decodifica los PNG de cada capa) */
export async function deJSON(txt) {
  const d = typeof txt === 'string' ? JSON.parse(txt) : txt;
  const doc = { v: 1, nombre: String(d.nombre || 'Lienzo').slice(0, 60), w: Math.max(1, Math.min(4096, d.w | 0 || 512)), h: Math.max(1, Math.min(4096, d.h | 0 || 512)), fondo: d.fondo || 'transparente', exportado: d.exportado || null, capas: [] };
  for (const c of (d.capas || []).slice(0, MAX_CAPAS)) {
    const capa = { id: c.id || uid(), nombre: String(c.nombre || 'Capa').slice(0, 40), tipo: c.tipo === 'texto' ? 'texto' : 'pixel', visible: c.visible !== false, opacidad: Math.max(0, Math.min(1, c.opacidad ?? 1)), modo: MODOS[c.modo] ? c.modo : 'normal', x: +c.x || 0, y: +c.y || 0 };
    if (c.video) capa.video = { desde: c.video.desde ?? 0, hasta: c.video.hasta ?? '', fundido: c.video.fundido ?? 0 };
    if (capa.tipo === 'texto') capa.texto = { ...structuredClone(TEXTO_DEF), ...(c.texto || {}), contorno: { ...TEXTO_DEF.contorno, ...(c.texto?.contorno || {}) }, sombra: { ...TEXTO_DEF.sombra, ...(c.texto?.sombra || {}) }, degradado: { ...TEXTO_DEF.degradado, ...(c.texto?.degradado || {}) }, brillo: { ...TEXTO_DEF.brillo, ...(c.texto?.brillo || {}) } };
    else { capa.cv = lienzoCanvas(doc.w, doc.h); if (c.png) { try { capa.cv.getContext('2d').drawImage(await cargarImg(c.png), 0, 0); } catch (e) { console.warn('Capa', capa.nombre, e); } } }
    doc.capas.push(capa);
  }
  if (!doc.capas.length) doc.capas.push(capaPixel(doc, 'Capa 1'));
  return doc;
}
/** guarda el documento en Archivos › Lienzos (crea o reemplaza); devuelve el id */
export async function guardarDoc(doc, id = null) {
  const blob = new Blob([aJSON(doc)], { type: 'application/json' });
  const nombre = (doc.nombre || 'Lienzo').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'Lienzo';
  if (id && assets.get(id)) { const m = assets.get(id); await assets.put({ ...m, name: nombre + '.lienzo', size: blob.size }, await blob.arrayBuffer()); return id; }
  const meta = await assets.add(new File([blob], nombre + '.lienzo', { type: 'application/json' }), 'Lienzos');
  return meta.id;
}
export async function abrirDoc(id) {
  const buf = await assets.buffer(id); if (!buf) throw new Error('No se encontró el lienzo');
  return deJSON(new TextDecoder().decode(buf));
}
/** exporta la imagen aplanada como PNG en Archivos (mismo id en cada exportación: lo que la usa se actualiza) */
export async function exportarPNG(doc) {
  const cv = componer(doc), blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
  const nombre = (doc.nombre || 'Lienzo').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'Lienzo';
  if (doc.exportado && assets.get(doc.exportado)) { const m = assets.get(doc.exportado); await assets.put({ ...m, size: blob.size }, await blob.arrayBuffer()); return doc.exportado; }
  const meta = await assets.add(new File([blob], nombre + '.png', { type: 'image/png' }), 'Lienzos');
  doc.exportado = meta.id; return meta.id;
}
export function listaDocs() { return assets.list('lienzo').sort((a, b) => (b.created || 0) - (a.created || 0)); }
