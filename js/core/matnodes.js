// Nodos de material (v3.5): bloques conectados que calculan los mapas de un material.
// El grafo se "hornea" en imágenes (color, metálico, rugosidad, emisión y relieve → mapa normal):
// así cualquier celular lo dibuja sin sombreadores especiales, y el juego usa las imágenes ya listas.
// Valores: 'c' = color [r, g, b] (0..1), 'f' = número. Todas las texturas se repiten sin costuras en 0..1.
//
// v3.29 — como en Blender:
//  · 's' = shader: un material completo que viaja por el cable verde. Por dentro es un lote de canales (color,
//    metálico, rugosidad…) y cada canal es una función (u, v). Mezclar dos shaders mezcla sus canales, así que
//    el resultado siempre se dibuja UNA vez, con un solo material.
//  · Un canal que no cambia sobre la superficie queda como número suelto: no gasta ninguna imagen.
//  · g.lineal: los colores se calculan en espacio lineal, como en Blender. Los grafos anteriores no lo tienen y
//    siguen calculando como siempre, para que ningún proyecto cambie de aspecto solo.
//  · calcular() no usa la página ni la GPU: corre igual dentro de un Worker (matnodes.worker.js).

const hex2rgb = (h) => { const n = parseInt((h || '#000000').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const rgb2hex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
export { hex2rgb, rgb2hex };
const aLin = (x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
const aSRGB = (x) => x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
const LIN8 = Float32Array.from({ length: 256 }, (_, i) => aLin(i / 255));   // byte sRGB → lineal

// ---------- ruido periódico (se repite cada 1 en UV: sin costuras) ----------
function hash2(x, y, s = 0) { let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
function vnoise(x, y, P, seed) {   // ruido de valor con período P (entero)
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const w = (i) => ((i % P) + P) % P, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(w(xi), w(yi), seed), b = hash2(w(xi + 1), w(yi), seed), c = hash2(w(xi), w(yi + 1), seed), d = hash2(w(xi + 1), w(yi + 1), seed);
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}
function fbm(u, v, scale, detail, rough, seed = 0) {
  let P = Math.max(1, Math.round(scale)), amp = 1, sum = 0, norm = 0;
  const oct = Math.max(1, Math.min(8, Math.round(detail) + 1));
  for (let o = 0; o < oct; o++) { sum += vnoise(u * P, v * P, P, seed + o * 17) * amp; norm += amp; amp *= rough; P *= 2; }
  return sum / norm;
}
function voronoi(u, v, scale, rnd, seed = 3) {
  const P = Math.max(1, Math.round(scale)), x = u * P, y = v * P, xi = Math.floor(x), yi = Math.floor(y);
  let best = 9, cid = [0, 0];
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = xi + i, cy = yi + j, wx = ((cx % P) + P) % P, wy = ((cy % P) + P) % P;
    const px = cx + 0.5 + (hash2(wx, wy, seed) - 0.5) * rnd, py = cy + 0.5 + (hash2(wx, wy, seed + 9) - 0.5) * rnd;
    const d = Math.hypot(px - x, py - y); if (d < best) { best = d; cid = [wx, wy]; }
  }
  return { d: best, c: [hash2(cid[0], cid[1], 21), hash2(cid[0], cid[1], 22), hash2(cid[0], cid[1], 23)] };
}
const rgb2hsv = ([r, g, b]) => { const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0; if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [fract(hh / 6), mx ? d / mx : 0, mx]; };
const hsv2rgb = ([hh, s, v]) => { const f = (n) => { const k = (n + hh * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return [f(5), f(3), f(1)]; };
const MIX = {
  mezclar: (a, b) => b, multiplicar: (a, b) => a * b, sumar: (a, b) => a + b, restar: (a, b) => a - b, pantalla: (a, b) => 1 - (1 - a) * (1 - b),
  superponer: (a, b) => a < 0.5 ? 2 * a * b : 1 - 2 * (1 - a) * (1 - b), oscurecer: Math.min, aclarar: Math.max, diferencia: (a, b) => Math.abs(a - b),
};
const MATH = {
  sumar: (a, b) => a + b, restar: (a, b) => a - b, multiplicar: (a, b) => a * b, dividir: (a, b) => b ? a / b : 0, potencia: (a, b) => Math.pow(Math.max(0, a), b),
  minimo: Math.min, maximo: Math.max, invertir: (a) => 1 - a, 'mayor que': (a, b) => a > b ? 1 : 0, 'menor que': (a, b) => a < b ? 1 : 0,
  absoluto: Math.abs, modulo: (a, b) => b ? ((a % b) + b) % b : 0, seno: (a) => Math.sin(a * Math.PI * 2) * 0.5 + 0.5, redondear: Math.round, limitar: (a) => clamp(a),
};

// ---------- tipos de nodo ----------
// ins: [nombre, tipo, valor por defecto]; outs: [nombre, tipo]; opts: parámetros que no se conectan
export const NODE_TYPES = {
  bsdf: { label: 'BSDF principal', en: 'Principled BSDF', cat: 'Shader', color: '#3a7a3a', ins: [['Color base', 'c', '#cccccc'], ['Metálico', 'f', 0], ['Rugosidad', 'f', 0.5], ['Especular', 'f', 0.5], ['Emisión', 'c', '#000000'], ['Fuerza de emisión', 'f', 1], ['Alfa', 'f', 1], ['Relieve', 'f', 0.5],
    ['IOR', 'f', 1.5, 'mas'], ['Transmisión', 'f', 0, 'mas'], ['Grosor', 'f', 0.2, 'mas'], ['Capa transparente', 'f', 0, 'mas'], ['Rugosidad de la capa', 'f', 0.03, 'mas'], ['Brillo de tela', 'f', 0, 'mas'], ['Color de la tela', 'c', '#ffffff', 'mas'], ['Rugosidad de la tela', 'f', 0.5, 'mas']], outs: [['BSDF', 's']], opts: [['relieve', 'Fuerza del relieve', 'num', 2]] },
  difuso: { label: 'Difuso', en: 'Diffuse BSDF', cat: 'Shader', color: '#3a7a3a', ins: [['Color', 'c', '#cccccc'], ['Relieve', 'f', 0.5]], outs: [['BSDF', 's']], opts: [['relieve', 'Fuerza del relieve', 'num', 2]] },
  brillante: { label: 'Brillante', en: 'Glossy BSDF', cat: 'Shader', color: '#3a7a3a', ins: [['Color', 'c', '#cccccc'], ['Rugosidad', 'f', 0.3], ['Relieve', 'f', 0.5]], outs: [['BSDF', 's']], opts: [['relieve', 'Fuerza del relieve', 'num', 2]] },
  vidrio: { label: 'Vidrio', en: 'Glass BSDF', cat: 'Shader', color: '#3a7a3a', ins: [['Color', 'c', '#ffffff'], ['Rugosidad', 'f', 0], ['IOR', 'f', 1.5], ['Grosor', 'f', 0.2], ['Relieve', 'f', 0.5]], outs: [['BSDF', 's']], opts: [['relieve', 'Fuerza del relieve', 'num', 2]] },
  emision: { label: 'Emisión', en: 'Emission', cat: 'Shader', color: '#3a7a3a', ins: [['Color', 'c', '#ffffff'], ['Fuerza', 'f', 1]], outs: [['Emisión', 's']], opts: [] },
  transparente: { label: 'Transparente', en: 'Transparent BSDF', cat: 'Shader', color: '#3a7a3a', ins: [], outs: [['BSDF', 's']], opts: [] },
  mezclashader: { label: 'Mezclar shaders', en: 'Mix Shader', cat: 'Shader', color: '#3a7a3a', ins: [['Factor', 'f', 0.5], ['Shader 1', 's'], ['Shader 2', 's']], outs: [['Shader', 's']], opts: [] },
  sumashader: { label: 'Sumar shaders', en: 'Add Shader', cat: 'Shader', color: '#3a7a3a', ins: [['Shader 1', 's'], ['Shader 2', 's']], outs: [['Shader', 's']], opts: [] },
  // la pone sola el editor de texturas cuando el material mezcla shaders: la pintura va encima de todo
  capa: { label: 'Capa de pintura', cat: '', color: '#3a7a3a', ins: [['Shader', 's'], ['Color base', 'c', '#ffffff'], ['Máscara de color', 'f', 0], ['Rugosidad', 'f', 0.5], ['Máscara de rugosidad', 'f', 0], ['Metálico', 'f', 0], ['Máscara de metálico', 'f', 0], ['Emisión', 'c', '#000000'], ['Máscara de emisión', 'f', 0]], outs: [['Shader', 's']], opts: [] },
  salida: { label: 'Salida del material', en: 'Material Output', cat: 'Salida', color: '#7a2a2a', ins: [['Superficie', 's']], outs: [], opts: [] },
  valor: { label: 'Valor', en: 'Value', cat: 'Entrada', color: '#6a6a6a', ins: [], outs: [['Valor', 'f']], opts: [['valor', 'Valor', 'num', 0.5]], },
  color: { label: 'Color', en: 'RGB', cat: 'Entrada', color: '#8a6a2a', ins: [], outs: [['Color', 'c']], opts: [['color', 'Color', 'color', '#c06030']],  },
  imagen: { label: 'Imagen', en: 'Image Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 1]], outs: [['Color', 'c'], ['Alfa', 'f']], opts: [['img', 'Imagen', 'image', ''], ['espacio', 'Contiene', ['color', 'datos'], 'color']], preview: true },
  ruido: { label: 'Ruido', en: 'Noise Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Detalle', 'f', 4], ['Rugosidad', 'f', 0.5], ['Distorsión', 'f', 0]], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['semilla', 'Semilla', 'num', 1]], preview: true },
  voronoi: { label: 'Voronoi (celdas)', en: 'Voronoi Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Aleatoriedad', 'f', 1]], outs: [['Distancia', 'f'], ['Color', 'c']], opts: [], preview: true },
  ondas: { label: 'Ondas', en: 'Wave Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Distorsión', 'f', 2], ['Detalle', 'f', 2]], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['tipo', 'Tipo', ['bandas', 'anillos'], 'bandas'], ['dir', 'Dirección', ['horizontal', 'vertical', 'diagonal'], 'horizontal']], preview: true },
  cuadros: { label: 'Cuadros', en: 'Checker Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 8], ['Color 1', 'c', '#e8e8e8'], ['Color 2', 'c', '#303030']], outs: [['Color', 'c'], ['Factor', 'f']], opts: [], preview: true },
  ladrillos: { label: 'Ladrillos', en: 'Brick Texture', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 4], ['Color 1', 'c', '#9a4a32'], ['Color 2', 'c', '#7a3424'], ['Junta', 'c', '#c8c0b0'], ['Ancho de junta', 'f', 0.06]], outs: [['Color', 'c'], ['Factor', 'f']], opts: [['desfase', 'Desfase', 'num', 0.5]], preview: true },
  degradado: { label: 'Degradado', en: 'Gradient Texture', cat: 'Textura', color: '#7a4a1a', ins: [], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['tipo', 'Tipo', ['lineal U', 'lineal V', 'diagonal', 'radial', 'esférico'], 'lineal U']], preview: true },
  rampa: { label: 'Rampa de color', en: 'Color Ramp', cat: 'Conversor', color: '#3a4a8a', ins: [['Factor', 'f', 0.5]], outs: [['Color', 'c'], ['Alfa', 'f']], opts: [['stops', 'Colores', 'ramp', [[0, '#000000'], [1, '#ffffff']]], ['interp', 'Mezcla', ['lineal', 'constante', 'suave'], 'lineal']], preview: true },
  mezclar: { label: 'Mezclar color', en: 'Mix Color', cat: 'Color', color: '#8a7a2a', ins: [['Factor', 'f', 0.5], ['A', 'c', '#808080'], ['B', 'c', '#ffffff']], outs: [['Color', 'c']], opts: [['modo', 'Modo', Object.keys(MIX), 'mezclar']] },
  invertir: { label: 'Invertir', en: 'Invert Color', cat: 'Color', color: '#8a7a2a', ins: [['Factor', 'f', 1], ['Color', 'c', '#000000']], outs: [['Color', 'c']], opts: [] },
  hsv: { label: 'Tono / Saturación / Valor', en: 'Hue/Saturation/Value', cat: 'Color', color: '#8a7a2a', ins: [['Tono', 'f', 0.5], ['Saturación', 'f', 1], ['Valor', 'f', 1], ['Factor', 'f', 1], ['Color', 'c', '#cc6633']], outs: [['Color', 'c']], opts: [] },
  brillo: { label: 'Brillo / Contraste', en: 'Brightness/Contrast', cat: 'Color', color: '#8a7a2a', ins: [['Color', 'c', '#808080'], ['Brillo', 'f', 0], ['Contraste', 'f', 0]], outs: [['Color', 'c']], opts: [] },
  mate: { label: 'Matemática', en: 'Math', cat: 'Conversor', color: '#3a4a8a', ins: [['A', 'f', 0.5], ['B', 'f', 0.5]], outs: [['Valor', 'f']], opts: [['op', 'Operación', Object.keys(MATH), 'multiplicar']] },
  rango: { label: 'Mapear rango', en: 'Map Range', cat: 'Conversor', color: '#3a4a8a', ins: [['Valor', 'f', 0.5], ['Desde mín.', 'f', 0], ['Desde máx.', 'f', 1], ['A mín.', 'f', 0], ['A máx.', 'f', 1]], outs: [['Resultado', 'f']], opts: [] },
  separar: { label: 'Separar RGB', en: 'Separate Color', cat: 'Conversor', color: '#3a4a8a', ins: [['Color', 'c', '#808080']], outs: [['R', 'f'], ['G', 'f'], ['B', 'f']], opts: [] },
  combinar: { label: 'Combinar RGB', en: 'Combine Color', cat: 'Conversor', color: '#3a4a8a', ins: [['R', 'f', 0], ['G', 'f', 0], ['B', 'f', 0]], outs: [['Color', 'c']], opts: [] },
  gris: { label: 'Color a gris', en: 'RGB to BW', cat: 'Conversor', color: '#3a4a8a', ins: [['Color', 'c', '#808080']], outs: [['Valor', 'f']], opts: [] },
};
export const NODE_CATS = ['Shader', 'Entrada', 'Textura', 'Color', 'Conversor'];
export const defOf = (n) => NODE_TYPES[n.type];

// canales del BSDF principal que además existen en el inspector: entrada del nodo → propiedad del material
export const PROP = { 'Color base': 'color', 'Metálico': 'metal', 'Rugosidad': 'rough', 'Especular': 'spec', 'Emisión': 'emissive', 'Fuerza de emisión': 'emissiveStrength', 'Alfa': 'opacity', IOR: 'ior', 'Transmisión': 'transmission', Grosor: 'thickness', 'Capa transparente': 'clearcoat', 'Rugosidad de la capa': 'clearcoatRough', 'Brillo de tela': 'sheen', 'Color de la tela': 'sheenColor', 'Rugosidad de la tela': 'sheenRough' };

/** grafo nuevo para un material: el BSDF con sus valores actuales (y su imagen, si tiene) unido a la salida */
export function newGraph(mat) {
  const g = { on: true, res: 512, lineal: true, nodes: [], links: [] };
  const b = { id: 'out', type: 'bsdf', x: 520, y: 60, p: { Relieve: 0.5, relieve: 2 } };
  for (const [nm, k] of Object.entries(PROP)) b.p[nm] = mat[k] ?? defIn('bsdf', nm);
  g.nodes.push(b);
  if (mat.map) { g.nodes.push({ id: 'n1', type: 'imagen', x: 180, y: 60, p: { img: mat.map, Escala: 1 } }); g.links.push({ f: ['n1', 'Color'], t: ['out', 'Color base'] }); b.p['Color base'] = '#ffffff'; }
  g.nodes.push({ id: 'sal', type: 'salida', x: 800, y: 60, p: {} }); g.links.push({ f: ['out', 'BSDF'], t: ['sal', 'Superficie'] });
  return g;
}
const defIn = (type, nm) => NODE_TYPES[type].ins.find(i => i[0] === nm)?.[2];
/** grafo de una versión anterior: le agrega el nodo de salida y los valores que el BSDF no tenía. No cambia el aspecto. */
export function migrar(g, mat) {
  let cambio = false;
  const b = g.nodes.find(n => n.type === 'bsdf');
  if (!g.nodes.some(n => n.type === 'salida')) {
    const id = g.nodes.some(n => n.id === 'sal') ? nodeId() : 'sal';
    g.nodes.push({ id, type: 'salida', x: (b?.x ?? 520) + 280, y: b?.y ?? 60, p: {} });
    if (b) g.links.push({ f: [b.id, 'BSDF'], t: [id, 'Superficie'] });
    cambio = true;
  }
  const d = bsdfDirecto(g);
  if (d) for (const [nm, k] of Object.entries(PROP)) if (d.p[nm] === undefined) { d.p[nm] = mat?.[k] ?? defIn('bsdf', nm); cambio = true; }
  return cambio;
}
/** pasa el grafo a color lineal (como Blender). La pintura de rugosidad y metálico son datos, no colores: no se convierte. */
export function ponerLineal(g, on = true) {
  g.lineal = !!on;
  for (const P of g.nodes) if (P.type === 'imagen' && (P.p.pintura === 'rough' || P.p.pintura === 'metal')) {
    P.p.espacio = 'datos';
    for (const l of g.links) if (l.f[0] === P.id) { const M = g.nodes.find(n => n.id === l.t[0]); if (M?.type === 'mezclar') M.p.datos = true; }
  }
}
export const salidaDe = (g) => g?.nodes.find(n => n.type === 'salida') || null;
/** el nodo del que sale la superficie (sin nodo de salida: el BSDF, como antes de la v3.29) */
export function fuenteDe(g) {
  const s = salidaDe(g); if (!s) return g?.nodes.find(n => n.type === 'bsdf') || null;
  const l = g.links.find(q => q.t[0] === s.id && q.t[1] === 'Superficie');
  return (l && g.nodes.find(n => n.id === l.f[0])) || null;
}
/** el BSDF principal, solo si es él quien va directo a la salida (entonces el inspector lo puede editar) */
export function bsdfDirecto(g) { const f = fuenteDe(g); return f?.type === 'bsdf' && !f.mudo ? f : null; }
let uid = 0; export const nodeId = () => 'n' + Date.now().toString(36).slice(-4) + (uid++).toString(36);
export function addNode(g, type, x, y) {
  const d = NODE_TYPES[type], n = { id: nodeId(), type, x, y, p: {} };
  for (const [nm, , dv] of d.ins) n.p[nm] = dv;
  for (const [k, , , dv] of d.opts) n.p[k] = structuredClone(dv);
  g.nodes.push(n); return n;
}

// ---------- canales de un shader ----------
// Una función con la marca k vale lo mismo en toda la superficie.
const K = (v) => { const f = () => v; f.k = true; return f; };
/** aplica op a varios canales; si todos son constantes, el resultado también */
const sobre = (fs, op) => fs.every(f => f.k) ? K(op(...fs.map(f => f(0, 0)))) : fs.length === 2 ? ((a, b) => (u, v) => op(a(u, v), b(u, v)))(...fs) : (u, v) => op(...fs.map(f => f(u, v)));
const igual = (a, b) => a === b || (a.k && b.k && String(a(0, 0)) === String(b(0, 0)));
const mezcla = (a, b, w) => igual(a, b) ? a : sobre([a, b, w], (x, y, t) => Array.isArray(x) ? [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)] : lerp(x, y, t));
const NEGRO = [0, 0, 0];
/** superficie vacía: negra y sin brillo (un hueco sin conectar en Blender también da negro) */
const vacio = () => ({ color: K(NEGRO), metal: K(0), rough: K(1), spec: K(0), emi: K(NEGRO), emiF: K(1), alfa: K(1), alt: K(0), ior: K(1.5), trans: K(0), grosor: K(0.2), capa: K(0), capaR: K(0.03), tela: K(0), telaC: K([1, 1, 1]), telaR: K(0.5) });
const reflejo = (S) => sobre([S.spec, S.metal], (s, m) => Math.min(1, 2 * (s + m)));   // cuánto brilla: una parte sin brillo no opina sobre la rugosidad
const EXTRA = ['ior', 'trans', 'grosor', 'capa', 'capaR', 'tela', 'telaC', 'telaR'];

// ---------- compilar el grafo a funciones (u, v) → valor ----------
const ESPACIALES = new Set(['imagen', 'ruido', 'voronoi', 'ondas', 'cuadros', 'ladrillos', 'degradado']);
export function compile(g, images) {
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const linkTo = new Map(g.links.map(l => [l.t[0] + '|' + l.t[1], l]));
  const memo = new Map(), lineal = !!g.lineal;
  const conv = (fn, from, to) => from === to ? fn : from === 's' || to === 's' ? null : fn.k ? K(to === 'f' ? lum(fn(0, 0)) : [fn(0, 0), fn(0, 0), fn(0, 0)]) : to === 'f' ? (u, v) => lum(fn(u, v)) : (u, v) => { const x = fn(u, v); return [x, x, x]; };
  // color escrito a mano → valor de trabajo, y valor de trabajo → color de pantalla
  const deHex = (h, datos) => { const c = hex2rgb(h); return lineal && !datos ? c.map(aLin) : c; };
  const aPant = lineal ? (c) => [aSRGB(clamp(c[0])), aSRGB(clamp(c[1])), aSRGB(clamp(c[2]))] : (c) => c;
  const luz = lineal ? (c) => c : (c) => [aLin(clamp(c[0])), aLin(clamp(c[1])), aLin(clamp(c[2]))], deLuz = lineal ? (c) => c : (c) => [aSRGB(clamp(c[0])), aSRGB(clamp(c[1])), aSRGB(clamp(c[2]))];
  const tieneLink = (n, name) => { const l = linkTo.get(n.id + '|' + name), src = l && byId.get(l.f[0]); return !!src && defOf(src)?.outs.some(o => o[0] === l.f[1]); };
  /** ¿este nodo vale lo mismo en toda la superficie? */
  const fijos = new Map(), fijo = (n) => { if (!fijos.has(n.id)) fijos.set(n.id, esFijo(n)); return fijos.get(n.id); };
  const esFijo = (n) => !ESPACIALES.has(n.type) && defOf(n).ins.every(i => !tieneLink(n, i[0]) || fijo(byId.get(linkTo.get(n.id + '|' + i[0]).f[0])));
  function input(n, name, type) {
    const l = linkTo.get(n.id + '|' + name);
    if (l && byId.has(l.f[0])) { const src = byId.get(l.f[0]), od = defOf(src)?.outs.find(o => o[0] === l.f[1]), f = od && conv(output(src, l.f[1]), od[1], type); if (f) return f; }
    if (type === 's') return vacio();
    const raw = n.p[name] ?? defOf(n).ins.find(i => i[0] === name)?.[2];
    return K(type === 'c' ? deHex(raw, n.p.datos) : +raw || 0);
  }
  // ---- luz propia: color × fuerza. Se guarda como color (0..1) y una fuerza constante, que es lo que cabe en una imagen de 8 bits
  function sumaLuz(partes) {   // partes: [color, fuerza constante, peso]
    partes = partes.filter(([c, s]) => !(c.k && lum(c(0, 0)) === 0) && s(0, 0) > 0);
    if (!partes.length) return { emi: K(NEGRO), emiF: K(1) };
    if (partes.length === 1 && partes[0][2].k && partes[0][2](0, 0) === 1) return { emi: partes[0][0], emiF: partes[0][1] };
    const M = partes.reduce((a, p) => a + p[1](0, 0), 0), suma = (cs, ws) => { const o = [0, 0, 0]; partes.forEach((p, i) => { const c = luz(cs[i]), k = p[1](0, 0) * ws[i] / M; o[0] += c[0] * k; o[1] += c[1] * k; o[2] += c[2] * k; }); return deLuz(o); };
    const todos = partes.every(p => p[0].k && p[2].k), ev = (u, v) => suma(partes.map(p => p[0](u, v)), partes.map(p => p[2](u, v)));
    return { emi: todos ? K(ev(0, 0)) : ev, emiF: K(M) };
  }
  function luzPropia(color, fuerza) {
    if (fuerza.k) return { emi: color, emiF: K(Math.max(0, fuerza(0, 0))) };
    let M = 1e-3; for (let j = 0; j < 64; j++) for (let i = 0; i < 64; i++) M = Math.max(M, fuerza((i + 0.5) / 64, (j + 0.5) / 64));   // la fuerza máxima queda como número y la imagen guarda la proporción
    return { emi: (u, v) => { const c = luz(color(u, v)), k = clamp(fuerza(u, v) / M); return deLuz([c[0] * k, c[1] * k, c[2] * k]); }, emiF: K(M) };
  }
  function mezclarShaders(A, B, t) {
    if (t.k) { const x = t(0, 0); if (x <= 0) return A; if (x >= 1) return B; }
    t = sobre([t], (x) => clamp(x));
    const S = { alfa: mezcla(A.alfa, B.alfa, t) };
    // lo transparente no aporta color ni brillo: pesa según su alfa
    if (B.alfa.k && B.alfa(0, 0) <= 0) return { ...A, ...S };
    if (A.alfa.k && A.alfa(0, 0) <= 0) return { ...B, ...S };
    const w = igual(A.alfa, B.alfa) ? t : sobre([A.alfa, B.alfa, t], (x, y, k) => { const p = x * (1 - k), q = y * k; return p + q > 1e-4 ? q / (p + q) : y > x ? 1 : x > y ? 0 : k; });
    for (const c of ['color', 'metal', 'spec', 'alt', ...EXTRA]) S[c] = mezcla(A[c] || DEF[c], B[c] || DEF[c], w);
    const ra = reflejo(A), rb = reflejo(B);
    S.rough = mezcla(A.rough, B.rough, igual(ra, rb) ? w : sobre([ra, rb, w], (x, y, k) => { const p = x * (1 - k), q = y * k; return p + q > 1e-4 ? q / (p + q) : k; }));
    return Object.assign(S, sumaLuz([[A.emi, A.emiF, sobre([w], (k) => 1 - k)], [B.emi, B.emiF, w]]));
  }
  function sumarShaders(A, B) {
    const S = { alfa: sobre([A.alfa, B.alfa], Math.max) };
    const peso = (X) => sobre([X.color, X.alfa], (c, a) => a * lum(c)), pa = peso(A), pb = peso(B);
    const w = sobre([pa, pb], (x, y) => x + y > 1e-4 ? y / (x + y) : 0.5);
    S.color = sobre([A.color, B.color, A.alfa, B.alfa], (x, y, a, b) => [0, 1, 2].map(i => clamp(x[i] * a + y[i] * b)));
    for (const c of ['metal', 'alt', ...EXTRA]) S[c] = mezcla(A[c] || DEF[c], B[c] || DEF[c], w);
    S.spec = sobre([A.spec, B.spec], Math.max);
    const ra = reflejo(A), rb = reflejo(B);
    S.rough = mezcla(A.rough, B.rough, sobre([ra, rb], (x, y) => x + y > 1e-4 ? y / (x + y) : 0.5));
    return Object.assign(S, sumaLuz([[A.emi, A.emiF, A.alfa], [B.emi, B.emiF, B.alfa]]));
  }
  const DEF = vacio();
  function shader(n) {
    const I = (nm) => input(n, nm, defOf(n).ins.find(i => i[0] === nm)[1]), S = vacio();
    // relieve: solo cuenta si cambia sobre la superficie; lleva ya su fuerza para poder mezclarse con otro
    if (tieneLink(n, 'Relieve')) { const f = I('Relieve'), k = +n.p.relieve || 2; S.alt = f.k ? K(0) : (u, v) => f(u, v) * k; }
    switch (n.type) {
      case 'bsdf': {
        // un valor que el grafo no tiene (versión anterior) queda sin definir: manda el del material
        const extra = (nm) => n.p[nm] === undefined && !tieneLink(n, nm) ? null : I(nm);
        Object.assign(S, { color: I('Color base'), metal: I('Metálico'), rough: I('Rugosidad'), spec: I('Especular'), alfa: I('Alfa'), ior: extra('IOR'), trans: extra('Transmisión'), grosor: extra('Grosor'), capa: extra('Capa transparente'), capaR: extra('Rugosidad de la capa'), tela: extra('Brillo de tela'), telaC: extra('Color de la tela'), telaR: extra('Rugosidad de la tela') });
        return Object.assign(S, luzPropia(I('Emisión'), I('Fuerza de emisión')));
      }
      case 'difuso': S.color = I('Color'); return S;
      case 'brillante': S.color = I('Color'); S.metal = K(1); S.spec = K(0.5); S.rough = I('Rugosidad'); return S;
      case 'vidrio': return Object.assign(S, { color: I('Color'), rough: I('Rugosidad'), spec: K(0.5), trans: K(1), ior: I('IOR'), grosor: I('Grosor') });
      case 'emision': return Object.assign(S, luzPropia(I('Color'), I('Fuerza')));
      case 'transparente': S.alfa = K(0); return S;
      case 'mezclashader': return mezclarShaders(I('Shader 1'), I('Shader 2'), I('Factor'));
      case 'sumashader': return sumarShaders(I('Shader 1'), I('Shader 2'));
      case 'capa': {
        const B = { ...I('Shader') };
        for (const [ent, masc, c] of [['Color base', 'Máscara de color', 'color'], ['Rugosidad', 'Máscara de rugosidad', 'rough'], ['Metálico', 'Máscara de metálico', 'metal']]) if (tieneLink(n, masc)) B[c] = mezcla(B[c], I(ent), I(masc));
        if (tieneLink(n, 'Máscara de emisión')) { const w = I('Máscara de emisión'); Object.assign(B, sumaLuz([[B.emi, B.emiF, sobre([w], (k) => 1 - k)], [I('Emisión'), K(1), w]])); }
        return B;
      }
    }
    return S;
  }
  function output(n, name) {
    const k = n.id + '|' + name; if (memo.has(k)) return memo.get(k);
    const tipo = defOf(n).outs.find(o => o[0] === name)?.[1] || 'f';
    let f;
    if (n.mudo) {   // silenciado: pasa de largo la primera entrada del mismo tipo
      const ins = defOf(n).ins, e = ins.find(i => i[1] === tipo && tieneLink(n, i[0])) || (tipo !== 's' && ins.find(i => i[1] !== 's' && tieneLink(n, i[0]))) || ins.find(i => i[1] === tipo);
      f = e ? conv(input(n, e[0], e[1]), e[1], tipo) : tipo === 's' ? vacio() : K(tipo === 'c' ? NEGRO : 0);
    } else if (tipo === 's') f = shader(n);
    else { f = valorDe(n, name); if (!f.k && fijo(n)) f = K(f(0, 0)); }
    memo.set(k, f); return f;
  }
  function valorDe(n, name) {
    let f = null; const I = (nm) => input(n, nm, defOf(n).ins.find(i => i[0] === nm)[1]), p = n.p;
    switch (n.type) {
      case 'valor': f = K(+(p.valor ?? 0.5) || 0); break;
      case 'color': f = K(deHex(p.color || '#c06030')); break;
      case 'imagen': {
        const im = images.get(p.img), sc = I('Escala');
        if (!im) { f = p.pintura ? (name === 'Alfa' ? () => 0 : () => [0, 0, 0]) : name === 'Alfa' ? () => 1 : () => [1, 0, 1]; break; }   // la pintura aún sin guardar: transparente
        const { w, h: H, data } = im;
        const samp = (u, v) => { const x = Math.floor(fract(u) * w), y = Math.floor((1 - fract(v)) * H) % H, i = (y * w + x) * 4; return i; };
        f = name === 'Alfa' ? (u, v) => { const s = sc(u, v); return data[samp(u * s, v * s) + 3] / 255; } : lineal && p.espacio !== 'datos' ? (u, v) => { const s = sc(u, v), i = samp(u * s, v * s); return [LIN8[data[i]], LIN8[data[i + 1]], LIN8[data[i + 2]]]; }
          : (u, v) => { const s = sc(u, v), i = samp(u * s, v * s); return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]; };
        break;
      }
      case 'ruido': {
        const S = I('Escala'), D = I('Detalle'), R = I('Rugosidad'), T = I('Distorsión'), seed = (+p.semilla || 0) * 101;
        const base = (u, v) => { const s = S(u, v), t = T(u, v); if (t > 0) { const k = Math.max(1, Math.round(s)); u += (fbm(u, v, k, 2, 0.5, seed + 7) - 0.5) * t * 0.2; v += (fbm(u, v, k, 2, 0.5, seed + 13) - 0.5) * t * 0.2; } return fbm(u, v, s, D(u, v), R(u, v), seed); };
        f = name === 'Color' ? (u, v) => [base(u, v), base(u + 0.37, v + 0.11), base(u + 0.71, v + 0.53)] : base;
        break;
      }
      case 'voronoi': { const S = I('Escala'), A = I('Aleatoriedad'); f = name === 'Color' ? (u, v) => voronoi(u, v, S(u, v), A(u, v)).c : (u, v) => clamp(voronoi(u, v, S(u, v), A(u, v)).d); break; }
      case 'ondas': {
        const S = I('Escala'), T = I('Distorsión'), D = I('Detalle');
        const fac = (u, v) => { const s = Math.max(1, Math.round(S(u, v))); let x = p.tipo === 'anillos' ? Math.hypot(u - 0.5, v - 0.5) * 2 : p.dir === 'vertical' ? v : p.dir === 'diagonal' ? (u + v) / 2 : u; x = x * s + T(u, v) * (fbm(u, v, s, D(u, v), 0.5, 5) - 0.5); return 0.5 + 0.5 * Math.sin(x * Math.PI * 2); };
        f = name === 'Color' ? (u, v) => { const x = fac(u, v); return [x, x, x]; } : fac; break;
      }
      case 'cuadros': { const S = I('Escala'), A = I('Color 1'), B = I('Color 2'); const fac = (u, v) => { const s = Math.max(1, Math.round(S(u, v))); return (Math.floor(fract(u) * s) + Math.floor(fract(v) * s)) % 2; }; f = name === 'Factor' ? fac : (u, v) => fac(u, v) ? B(u, v) : A(u, v); break; }
      case 'ladrillos': {
        const S = I('Escala'), A = I('Color 1'), B = I('Color 2'), M = I('Junta'), W = I('Ancho de junta'), off = +p.desfase || 0;
        const cell = (u, v) => { const rows = Math.max(1, Math.round(S(u, v))) * 2, cols = Math.max(1, Math.round(S(u, v))); const y = fract(v) * rows, r = Math.floor(y), x = fract(u) * cols + (r % 2) * off, c = Math.floor(x); const fx = x - c, fy = y - r, w = W(u, v); const mortar = fx < w * 0.5 || fx > 1 - w * 0.5 || fy < w || fy > 1 - w; return { mortar, k: hash2(((c % cols) + cols) % cols, r, 41) }; };
        f = name === 'Factor' ? (u, v) => cell(u, v).mortar ? 1 : 0 : (u, v) => { const c = cell(u, v); if (c.mortar) return M(u, v); const a = A(u, v), b = B(u, v); return [lerp(a[0], b[0], c.k), lerp(a[1], b[1], c.k), lerp(a[2], b[2], c.k)]; };
        break;
      }
      case 'degradado': { const t = p.tipo; const fac = (u, v) => t === 'lineal V' ? v : t === 'diagonal' ? (u + v) / 2 : t === 'radial' ? fract(Math.atan2(v - 0.5, u - 0.5) / (Math.PI * 2)) : t === 'esférico' ? clamp(1 - Math.hypot(u - 0.5, v - 0.5) * 2) : u; f = name === 'Color' ? (u, v) => { const x = fac(u, v); return [x, x, x]; } : fac; break; }
      case 'rampa': {
        const F = I('Factor'), st = [...(p.stops || [[0, '#000000'], [1, '#ffffff']])].map(([q, c]) => [+q, deHex(c)]).sort((a, b) => a[0] - b[0]);
        const ramp = (x) => { x = clamp(x); if (x <= st[0][0]) return st[0][1]; for (let i = 1; i < st.length; i++) if (x <= st[i][0]) { if (p.interp === 'constante') return st[i - 1][1]; let t = (x - st[i - 1][0]) / Math.max(1e-6, st[i][0] - st[i - 1][0]); if (p.interp === 'suave') t = t * t * (3 - 2 * t); const a = st[i - 1][1], b = st[i][1]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; } return st[st.length - 1][1]; };
        f = name === 'Alfa' ? () => 1 : (u, v) => ramp(F(u, v)); break;
      }
      case 'mezclar': { const F = I('Factor'), A = I('A'), B = I('B'), op = MIX[p.modo] || MIX.mezclar; f = (u, v) => { const t = clamp(F(u, v)), a = A(u, v), b = B(u, v); return [0, 1, 2].map(i => clamp(lerp(a[i], op(a[i], b[i]), t))); }; break; }
      case 'invertir': { const F = I('Factor'), C = I('Color'); f = (u, v) => { const t = F(u, v), c = C(u, v); return c.map(x => lerp(x, 1 - x, t)); }; break; }
      case 'hsv': { const Hh = I('Tono'), Sa = I('Saturación'), Va = I('Valor'), F = I('Factor'), C = I('Color'); f = (u, v) => { const c = C(u, v), hsv = rgb2hsv(c); const o = hsv2rgb([fract(hsv[0] + Hh(u, v) - 0.5), clamp(hsv[1] * Sa(u, v)), hsv[2] * Va(u, v)]); const t = F(u, v); return c.map((x, i) => lerp(x, o[i], t)); }; break; }
      case 'brillo': { const C = I('Color'), B = I('Brillo'), K = I('Contraste'); f = (u, v) => { const b = B(u, v), k = K(u, v); return C(u, v).map(x => clamp((x - 0.5) * (1 + k) + 0.5 + b)); }; break; }
      case 'mate': { const A = I('A'), B = I('B'), op = MATH[p.op] || MATH.multiplicar; f = (u, v) => op(A(u, v), B(u, v)); break; }
      case 'rango': { const V = I('Valor'), a = I('Desde mín.'), b = I('Desde máx.'), c = I('A mín.'), d = I('A máx.'); f = (u, v) => { const t = (V(u, v) - a(u, v)) / Math.max(1e-6, b(u, v) - a(u, v)); return lerp(c(u, v), d(u, v), clamp(t)); }; break; }
      case 'separar': { const C = I('Color'), k = { R: 0, G: 1, B: 2 }[name]; f = (u, v) => C(u, v)[k]; break; }
      case 'combinar': { const R = I('R'), G = I('G'), B = I('B'); f = (u, v) => [R(u, v), G(u, v), B(u, v)]; break; }
      case 'gris': { const C = I('Color'); f = (u, v) => lum(C(u, v)); break; }
      default: f = () => 0;
    }
    return f || K(0);
  }
  /** superficie final del material (o la de un nodo cualquiera, para verlo sobre el objeto) */
  function superficie(ver) {
    const n = ver ? byId.get(ver) : fuenteDe(g);
    if (!n) return ver || salidaDe(g) ? vacio() : null;
    const o = defOf(n).outs[0]; if (!o) return superficie();
    const f = output(n, o[0]); if (o[1] === 's') return f;
    return Object.assign(vacio(), { emi: conv(f, o[1], 'c') });   // color o número: se ve tal cual, sin luces
  }
  return { superficie, input, output, byId, aPant, tieneLink };
}
/** imágenes que usa el grafo (para leer sus píxeles antes de hornear) */
export const imageKeys = (g) => [...new Set(g.nodes.filter(n => n.type === 'imagen' && n.p.img).map(n => n.p.img))];

const NOMBRE_EXTRA = { ior: 'IOR', grosor: 'Grosor', capaR: 'Rugosidad de la capa', tela: 'Brillo de tela', telaC: 'Color de la tela', telaR: 'Rugosidad de la tela' };
/** números y colores sueltos del material. Lo que cambia sobre la superficie queda neutro: lo pone su imagen. */
export function valoresDe(C, S) {
  const n = (f) => f.k ? f(0, 0) : 1, hex = (f) => f.k ? rgb2hex(C.aPant(f(0, 0))) : '#ffffff', avisos = [];
  const o = { color: S.alfa.k ? hex(S.color) : '#ffffff', metal: n(S.metal), rough: n(S.rough), spec: n(S.spec), emissive: hex(S.emi), emissiveStrength: S.emiF(0, 0), opacity: n(S.alfa) };
  const media = (f) => { let t = 0, c = [0, 0, 0]; for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { const x = f((i + 0.5) / 16, (j + 0.5) / 16); if (Array.isArray(x)) x.forEach((q, k) => { c[k] += q / 256; }); else { t += x / 256; c = null; } } return c || t; };
  if (S.trans) o.transmission = n(S.trans);
  if (S.capa) o.clearcoat = n(S.capa);
  for (const [c, prop] of [['ior', 'ior'], ['grosor', 'thickness'], ['capaR', 'clearcoatRough'], ['tela', 'sheen'], ['telaC', 'sheenColor'], ['telaR', 'sheenRough']]) {
    const f = S[c]; if (!f) continue;
    const x = f.k ? f(0, 0) : media(f); if (!f.k) avisos.push(NOMBRE_EXTRA[c]);
    o[prop] = Array.isArray(x) ? rgb2hex(C.aPant(x)) : x;
  }
  return { valores: o, alfaVaria: !S.alfa.k, avisos };
}

/**
 * Hornea la superficie: { mapas: { color, datos, emissive, normal, trans, capa → Uint8ClampedArray RGBA }, valores, … }.
 * «datos» junta tres canales en una sola imagen: R = especular, G = rugosidad, B = metálico (255 = el valor suelto manda).
 */
export function calcular(g, images, res, { ver = null } = {}) {
  const C = compile(g, images), S = C.superficie(ver); if (!S) return null;
  const R = res, mapas = {}, mk = () => new Uint8ClampedArray(R * R * 4);
  const each = (fn) => { for (let y = 0; y < R; y++) { const v = 1 - (y + 0.5) / R; for (let x = 0; x < R; x++) fn((x + 0.5) / R, v, (y * R + x) * 4); } };
  // color base (+ alfa en el canal alfa)
  if (!S.color.k || !S.alfa.k) {
    const d = mapas.color = mk(), fc = S.color, fa = S.alfa.k ? null : S.alfa;
    each((u, v, i) => { const c = C.aPant(fc(u, v)); d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = fa ? clamp(fa(u, v)) * 255 : 255; });
  }
  const canales = [S.spec, S.rough, S.metal].map(f => f.k ? null : f);
  if (canales.some(Boolean)) {
    const d = mapas.datos = mk().fill(255);
    each((u, v, i) => { for (let c = 0; c < 3; c++) if (canales[c]) d[i + c] = canales[c](u, v) * 255; });
  }
  for (const [f, key] of [[S.trans, 'trans'], [S.capa, 'capa']]) if (f && !f.k) { const d = mapas[key] = mk().fill(255); each((u, v, i) => { d[i] = d[i + 1] = d[i + 2] = f(u, v) * 255; }); }
  if (!S.emi.k) { const d = mapas.emissive = mk(); each((u, v, i) => { const c = C.aPant(S.emi(u, v)); d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = 255; }); }
  if (!S.alt.k) {   // altura → mapa normal (diferencias con vecinos, repitiendo los bordes)
    const H = new Float32Array(R * R), d = mapas.normal = mk(), k = R / 64;
    each((u, v, i) => { H[i >> 2] = S.alt(u, v); });
    for (let y = 0; y < R; y++) for (let xx = 0; xx < R; xx++) {
      const hl = H[y * R + (xx + R - 1) % R], hr = H[y * R + (xx + 1) % R], hu = H[((y + R - 1) % R) * R + xx], hd = H[((y + 1) % R) * R + xx];
      let nx = (hl - hr) * k, ny = (hd - hu) * k, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
      const i = (y * R + xx) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
  }
  return { mapas, R, espVaria: !S.spec.k, roughVaria: !S.rough.k, metalVaria: !S.metal.k, ...valoresDe(C, S) };
}
export function aLienzo(data, R) { const c = document.createElement('canvas'); c.width = c.height = R; c.getContext('2d').putImageData(new ImageData(data, R, R), 0, 0); return c; }
/** hornea en el momento, a lienzos, con rugosidad y metálico en imágenes separadas (lo usan las demos de tools/) */
export function bake(g, images, res) {
  const r = calcular(g, images, res); if (!r) return null;
  const maps = {}; for (const [k, d] of Object.entries(r.mapas)) if (k !== 'datos') maps[k] = aLienzo(d, res);
  for (const [c, key, si] of [[2, 'metal', r.metalVaria], [1, 'rough', r.roughVaria]]) if (si) { const o = new Uint8ClampedArray(res * res * 4), d = r.mapas.datos; for (let i = 0; i < d.length; i += 4) { o[i] = o[i + 1] = o[i + 2] = d[i + c]; o[i + 3] = 255; } maps[key] = aLienzo(o, res); }
  return { maps, valores: r.valores };
}
/** muestra pequeña de la salida de un nodo (para verla dentro del bloque) */
export function previewNode(g, images, node, size = 56) {
  const C = compile(g, images), d = defOf(node), o = d.outs[0]; if (!o || o[1] === 's') return null;
  const f = C.output(node, o[0]), D = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) { const r = f((xx + 0.5) / size, 1 - (y + 0.5) / size), c = C.aPant(o[1] === 'c' ? r : [r, r, r]), i = (y * size + xx) * 4; D[i] = clamp(c[0]) * 255; D[i + 1] = clamp(c[1]) * 255; D[i + 2] = clamp(c[2]) * 255; D[i + 3] = 255; }
  return aLienzo(D, size);
}
