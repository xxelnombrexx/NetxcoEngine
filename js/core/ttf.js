// Fuente TrueType (.ttf) a partir de letras dibujadas en píxeles (v3.15).
// Cada píxel encendido se vuelve un cuadrado del contorno; los píxeles vecinos se juntan
// en rectángulos para que el archivo quede chico. El resultado es una fuente de verdad:
// se carga con FontFace y sirve en el lienzo, en Lienzo UI y en el juego.
//
// fuente = { nombre, rejilla: 16, base: 13, espacio: 6, glifos: { 'A': { ancho: 9, filas: ['0011100', …] } } }
//   rejilla = alto del cuadro en píxeles; base = fila de la línea base (desde arriba);
//   filas = una cadena de '0'/'1' por fila, de arriba hacia abajo; ancho = avance en píxeles.

const UPEM = 1024;

class Escritor {
  constructor(n = 256) { this.b = new Uint8Array(n); this.v = new DataView(this.b.buffer); this.o = 0; }
  crece(n) { if (this.o + n <= this.b.length) return; let L = this.b.length * 2; while (L < this.o + n) L *= 2; const nb = new Uint8Array(L); nb.set(this.b); this.b = nb; this.v = new DataView(nb.buffer); }
  u8(x) { this.crece(1); this.v.setUint8(this.o, x); this.o += 1; }
  u16(x) { this.crece(2); this.v.setUint16(this.o, x & 0xffff); this.o += 2; }
  i16(x) { this.crece(2); this.v.setInt16(this.o, x); this.o += 2; }
  u32(x) { this.crece(4); this.v.setUint32(this.o, x >>> 0); this.o += 4; }
  i32(x) { this.crece(4); this.v.setInt32(this.o, x); this.o += 4; }
  tag(s) { for (let i = 0; i < 4; i++) this.u8(s.charCodeAt(i) || 32); }
  bytes(a) { this.crece(a.length); this.b.set(a, this.o); this.o += a.length; }
  pad4() { while (this.o % 4) this.u8(0); }
  fin() { return this.b.slice(0, this.o); }
}
function suma(bytes) {   // suma de control de tabla (de a 4 bytes, rellenando con ceros)
  let s = 0; const n = Math.ceil(bytes.length / 4) * 4;
  for (let i = 0; i < n; i += 4) s = (s + (((bytes[i] || 0) << 24) | ((bytes[i + 1] || 0) << 16) | ((bytes[i + 2] || 0) << 8) | (bytes[i + 3] || 0))) >>> 0;
  return s;
}

/** píxeles → rectángulos [x0, y0, x1, y1] (en píxeles, y hacia abajo) */
function rectangulos(filas, ancho) {
  const H = filas.length, W = Math.max(ancho, ...filas.map(f => f.length));
  const on = (x, y) => filas[y]?.[x] === '1';
  const usado = Array.from({ length: H }, () => new Uint8Array(W));
  const R = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!on(x, y) || usado[y][x]) continue;
    let x1 = x; while (x1 + 1 < W && on(x1 + 1, y) && !usado[y][x1 + 1]) x1++;
    let y1 = y;
    const filaLlena = (yy) => { for (let k = x; k <= x1; k++) if (!on(k, yy) || usado[yy][k]) return false; return true; };
    while (y1 + 1 < H && filaLlena(y1 + 1)) y1++;
    for (let yy = y; yy <= y1; yy++) for (let k = x; k <= x1; k++) usado[yy][k] = 1;
    R.push([x, y, x1 + 1, y1 + 1]);
  }
  return R;
}

/** genera los bytes del archivo .ttf */
export function crearTTF(fuente) {
  const G = Math.max(4, Math.min(64, fuente.rejilla | 0 || 16));
  const base = Math.max(1, Math.min(G, fuente.base | 0 || Math.round(G * 0.8)));
  const u = Math.round(UPEM / G);   // unidades por píxel
  const asc = base * u, desc = -(G - base) * u;
  const nombre = String(fuente.nombre || 'Mi fuente').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 40) || 'Mi fuente';
  // glifos: 0 = .notdef, 1 = espacio, luego los dibujados (ordenados por código)
  const chars = Object.keys(fuente.glifos || {}).filter(c => c.length === 1 && c !== ' ' && c.charCodeAt(0) > 32 && c.charCodeAt(0) < 0xfffe).sort((a, b) => a.charCodeAt(0) - b.charCodeAt(0));
  const glifos = [];
  // .notdef: un rectángulo hueco
  const nd = Math.max(2, Math.round(G * 0.5));
  glifos.push({ ancho: (nd + 1) * u, rects: [], hueco: true });
  glifos.push({ ancho: Math.max(1, fuente.espacio | 0 || Math.round(G * 0.35)) * u, rects: [] });
  for (const c of chars) {
    const g = fuente.glifos[c], filas = (g.filas || []).slice(0, G);
    glifos.push({ c, ancho: Math.max(1, g.ancho | 0 || G) * u, rects: rectangulos(filas, g.ancho | 0 || G) });
  }
  // contornos en unidades de la fuente (y hacia arriba; contorno exterior en sentido horario)
  const datosGlifo = glifos.map((g, gi) => {
    let contornos;
    if (g.hueco) {
      const x0 = u, x1 = nd * u, y0 = 0, y1 = Math.round(G * 0.6) * u, t = Math.max(1, Math.round(u * 0.8));
      contornos = [[[x0, y0], [x0, y1], [x1, y1], [x1, y0]], [[x0 + t, y0 + t], [x1 - t, y0 + t], [x1 - t, y1 - t], [x0 + t, y1 - t]]];
    } else contornos = g.rects.map(([px0, py0, px1, py1]) => {
      const X0 = px0 * u, X1 = px1 * u, Y0 = (base - py1) * u, Y1 = (base - py0) * u;
      return [[X0, Y0], [X0, Y1], [X1, Y1], [X1, Y0]];   // horario
    });
    if (!contornos.length) return { vacio: true, ancho: g.ancho, xMin: 0, yMin: 0, xMax: 0, yMax: 0, pts: 0, cont: 0 };
    const pts = contornos.flat();
    const xMin = Math.min(...pts.map(p => p[0])), xMax = Math.max(...pts.map(p => p[0])), yMin = Math.min(...pts.map(p => p[1])), yMax = Math.max(...pts.map(p => p[1]));
    const w = new Escritor(64 + pts.length * 6);
    w.i16(contornos.length); w.i16(xMin); w.i16(yMin); w.i16(xMax); w.i16(yMax);
    let fin = -1; for (const c of contornos) { fin += c.length; w.u16(fin); }
    w.u16(0);                                   // sin instrucciones
    for (let i = 0; i < pts.length; i++) w.u8(0x01);   // todos los puntos sobre la curva, coordenadas de 16 bits
    let px = 0; for (const p of pts) { w.i16(p[0] - px); px = p[0]; }
    let py = 0; for (const p of pts) { w.i16(p[1] - py); py = p[1]; }
    return { bytes: w.fin(), ancho: g.ancho, xMin, yMin, xMax, yMax, pts: pts.length, cont: contornos.length };
  });
  const N = glifos.length;
  // glyf + loca (formato largo)
  const glyf = new Escritor(1024), loca = new Escritor((N + 1) * 4);
  for (const d of datosGlifo) { loca.u32(glyf.o); if (!d.vacio) { glyf.bytes(d.bytes); glyf.pad4(); } }
  loca.u32(glyf.o);
  const con = datosGlifo.filter(d => !d.vacio);
  const xMin = Math.min(0, ...con.map(d => d.xMin)), yMin = Math.min(desc, ...con.map(d => d.yMin)), xMax = Math.max(0, ...con.map(d => d.xMax)), yMax = Math.max(asc, ...con.map(d => d.yMax));
  const anchoMax = Math.max(...datosGlifo.map(d => d.ancho));
  // head
  const head = new Escritor(54);
  head.u32(0x00010000); head.u32(0x00010000); head.u32(0); head.u32(0x5F0F3CF5); head.u16(0x000B); head.u16(UPEM);
  const fecha = Math.floor(Date.now() / 1000) + 2082844800;   // segundos desde 1904
  for (let k = 0; k < 2; k++) { head.u32(Math.floor(fecha / 4294967296)); head.u32(fecha >>> 0); }
  head.i16(xMin); head.i16(yMin); head.i16(xMax); head.i16(yMax); head.u16(0); head.u16(8); head.i16(2); head.i16(1); head.i16(0);
  // hhea
  const hhea = new Escritor(36);
  hhea.u32(0x00010000); hhea.i16(asc); hhea.i16(desc); hhea.i16(Math.round(u * 1)); hhea.u16(anchoMax);
  hhea.i16(Math.min(0, ...con.map(d => d.xMin))); hhea.i16(Math.min(0, ...datosGlifo.map(d => d.vacio ? d.ancho : d.ancho - d.xMax))); hhea.i16(xMax);
  hhea.i16(1); hhea.i16(0); hhea.i16(0); for (let k = 0; k < 4; k++) hhea.i16(0); hhea.i16(0); hhea.u16(N);
  // hmtx
  const hmtx = new Escritor(N * 4); for (const d of datosGlifo) { hmtx.u16(d.ancho); hmtx.i16(d.vacio ? 0 : d.xMin); }
  // maxp
  const maxp = new Escritor(32);
  maxp.u32(0x00010000); maxp.u16(N); maxp.u16(Math.max(0, ...datosGlifo.map(d => d.pts))); maxp.u16(Math.max(0, ...datosGlifo.map(d => d.cont)));
  maxp.u16(0); maxp.u16(0); maxp.u16(2); for (let k = 0; k < 8; k++) maxp.u16(0);   // 32 bytes en total
  // cmap (formato 4): un segmento por carácter + el final 0xFFFF
  const mapa = [[32, 1], ...chars.map((c, i) => [c.charCodeAt(0), i + 2])].sort((a, b) => a[0] - b[0]);
  const seg = mapa.length + 1, cm = new Escritor(64 + seg * 8);
  cm.u16(0); cm.u16(1); cm.u16(3); cm.u16(1); cm.u32(12);
  const len4 = 16 + seg * 8;
  cm.u16(4); cm.u16(len4); cm.u16(0); cm.u16(seg * 2);
  let sr = 1, es = 0; while (sr * 2 <= seg) { sr *= 2; es++; } sr *= 2;
  cm.u16(sr); cm.u16(es); cm.u16(seg * 2 - sr);
  for (const [c] of mapa) cm.u16(c); cm.u16(0xFFFF);
  cm.u16(0);
  for (const [c] of mapa) cm.u16(c); cm.u16(0xFFFF);
  for (const [c, g] of mapa) cm.u16((g - c) & 0xffff); cm.u16(1);
  for (let k = 0; k < seg; k++) cm.u16(0);
  // OS/2 (versión 4)
  const os2 = new Escritor(96);
  const anchoMedio = Math.round(datosGlifo.slice(1).reduce((s, d) => s + d.ancho, 0) / Math.max(1, N - 1));
  os2.u16(4); os2.i16(anchoMedio); os2.u16(400); os2.u16(5); os2.u16(0);
  os2.i16(Math.round(UPEM * 0.65)); os2.i16(Math.round(UPEM * 0.6)); os2.i16(0); os2.i16(Math.round(UPEM * 0.14));
  os2.i16(Math.round(UPEM * 0.65)); os2.i16(Math.round(UPEM * 0.6)); os2.i16(0); os2.i16(Math.round(UPEM * 0.48));
  os2.i16(u); os2.i16(Math.round(asc * 0.35)); os2.i16(0);
  for (let k = 0; k < 10; k++) os2.u8(0);
  os2.u32(1); os2.u32(0); os2.u32(0); os2.u32(0);   // rangos Unicode: latín básico
  os2.tag('NXCO'); os2.u16(0x40);
  os2.u16(Math.min(...mapa.map(m => m[0]))); os2.u16(Math.min(0xffff, Math.max(...mapa.map(m => m[0]))));
  os2.i16(asc); os2.i16(desc); os2.i16(Math.round(u)); os2.u16(Math.max(asc, yMax)); os2.u16(Math.max(-desc, -yMin));
  os2.u32(1); os2.u32(0);
  os2.i16(Math.round(asc * 0.7)); os2.i16(asc); os2.u16(0); os2.u16(32); os2.u16(0);
  // name
  const ps = nombre.replace(/[^A-Za-z0-9-]/g, '') || 'MiFuente';
  const textos = [[1, nombre], [2, 'Regular'], [3, 'Nextco:' + ps + ':' + Date.now().toString(36)], [4, nombre], [5, 'Version 1.0'], [6, ps]];
  const enc = textos.map(([id, s]) => { const a = []; for (const ch of s) { const cp = ch.codePointAt(0); if (cp > 0xffff) continue; a.push(cp >> 8, cp & 0xff); } return [id, Uint8Array.from(a)]; });
  const nm = new Escritor(256);
  nm.u16(0); nm.u16(enc.length); nm.u16(6 + enc.length * 12);
  let off = 0; for (const [id, b] of enc) { nm.u16(3); nm.u16(1); nm.u16(0x0409); nm.u16(id); nm.u16(b.length); nm.u16(off); off += b.length; }
  for (const [, b] of enc) nm.bytes(b);
  // post (3.0, sin nombres de glifo)
  const post = new Escritor(32);
  post.u32(0x00030000); post.i32(0); post.i16(-Math.round(u * 1.5)); post.i16(Math.round(u)); post.u32(0); post.u32(0); post.u32(0); post.u32(0); post.u32(0);
  // archivo
  const tablas = [['OS/2', os2.fin()], ['cmap', cm.fin()], ['glyf', glyf.fin()], ['head', head.fin()], ['hhea', hhea.fin()], ['hmtx', hmtx.fin()], ['loca', loca.fin()], ['maxp', maxp.fin()], ['name', nm.fin()], ['post', post.fin()]];
  const nt = tablas.length;
  let s2 = 1, e2 = 0; while (s2 * 2 <= nt) { s2 *= 2; e2++; }
  const out = new Escritor(2048);
  out.u32(0x00010000); out.u16(nt); out.u16(s2 * 16); out.u16(e2); out.u16(nt * 16 - s2 * 16);
  let pos = 12 + nt * 16; const dir = [];
  for (const [t, b] of tablas) { dir.push([t, suma(b), pos, b.length]); pos += Math.ceil(b.length / 4) * 4; }
  for (const [t, c, o, l] of dir) { out.tag(t); out.u32(c); out.u32(o); out.u32(l); }
  let headOff = 0;
  for (const [t, b] of tablas) { if (t === 'head') headOff = out.o; out.bytes(b); out.pad4(); }
  const bytes = out.fin();
  const ajuste = (0xB1B0AFBA - suma(bytes)) >>> 0;   // checkSumAdjustment del head
  new DataView(bytes.buffer).setUint32(headOff + 8, ajuste);
  return bytes;
}

// ------------------------------------------------------------- juegos de caracteres
export const JUEGOS = {
  mayusculas: 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ',
  minusculas: 'abcdefghijklmnñopqrstuvwxyz',
  numeros: '0123456789',
  signos: '.,:;!¡?¿\'"-_+=*/\\()[]<>#%&@$',
  acentos: 'ÁÉÍÓÚÜáéíóúü',
};
export const TODOS = Object.values(JUEGOS).join('');
/** fuente vacía nueva */
export function fuenteNueva(nombre = 'Mi fuente', rejilla = 12) {
  return { v: 1, nombre, rejilla, base: Math.round(rejilla * 0.8), espacio: Math.round(rejilla * 0.4), glifos: {} };
}
/** dibuja cada letra con una fuente del sistema/proyecto y la pasa a píxeles (punto de partida) */
export function desdeFuente(fuente, familia, chars = TODOS, umbral = 110) {
  const G = fuente.rejilla, cv = document.createElement('canvas'); cv.width = G * 2; cv.height = G;
  const x = cv.getContext('2d', { willReadFrequently: true });
  for (const c of chars) {
    x.clearRect(0, 0, cv.width, G);
    x.fillStyle = '#000'; x.textBaseline = 'alphabetic';
    x.font = `${Math.round(G * 0.95)}px ${familia}`;
    x.fillText(c, 0, fuente.base);
    const d = x.getImageData(0, 0, cv.width, G).data;
    let maxX = -1; const filas = [];
    for (let y = 0; y < G; y++) { let f = ''; for (let i = 0; i < cv.width; i++) { const on = d[(y * cv.width + i) * 4 + 3] > umbral; f += on ? '1' : '0'; if (on) maxX = Math.max(maxX, i); } filas.push(f); }
    const ancho = Math.max(1, Math.min(cv.width, maxX + 2));
    fuente.glifos[c] = { ancho, filas: filas.map(f => f.slice(0, ancho)) };
  }
  return fuente;
}
