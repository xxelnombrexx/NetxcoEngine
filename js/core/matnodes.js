// Nodos de material (v3.5): bloques conectados que calculan los mapas de un material.
// El grafo se "hornea" en imágenes (color, metálico, rugosidad, emisión y relieve → mapa normal):
// así cualquier celular lo dibuja sin sombreadores especiales, y el juego usa las imágenes ya listas.
// Valores: 'c' = color [r, g, b] (0..1), 'f' = número. Todas las texturas se repiten sin costuras en 0..1.

const hex2rgb = (h) => { const n = parseInt((h || '#000000').slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
const rgb2hex = (c) => '#' + c.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const lerp = (a, b, t) => a + (b - a) * t;
const fract = (x) => x - Math.floor(x);
export { hex2rgb, rgb2hex };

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
  bsdf: { label: 'BSDF principal', cat: 'Salida', color: '#3a7a3a', ins: [['Color base', 'c', '#cccccc'], ['Metálico', 'f', 0], ['Rugosidad', 'f', 0.5], ['Especular', 'f', 0.5], ['Emisión', 'c', '#000000'], ['Fuerza de emisión', 'f', 1], ['Alfa', 'f', 1], ['Relieve', 'f', 0.5]], outs: [], opts: [['relieve', 'Fuerza del relieve', 'num', 2]] },
  valor: { label: 'Valor', cat: 'Entrada', color: '#6a6a6a', ins: [], outs: [['Valor', 'f']], opts: [['valor', 'Valor', 'num', 0.5]], fn: (n) => () => n.p.valor ?? 0.5 },
  color: { label: 'Color', cat: 'Entrada', color: '#8a6a2a', ins: [], outs: [['Color', 'c']], opts: [['color', 'Color', 'color', '#c06030']], fn: (n) => { const c = hex2rgb(n.p.color || '#c06030'); return () => c; } },
  imagen: { label: 'Imagen', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 1]], outs: [['Color', 'c'], ['Alfa', 'f']], opts: [['img', 'Imagen', 'image', '']], preview: true },
  ruido: { label: 'Ruido', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Detalle', 'f', 4], ['Rugosidad', 'f', 0.5], ['Distorsión', 'f', 0]], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['semilla', 'Semilla', 'num', 1]], preview: true },
  voronoi: { label: 'Voronoi (celdas)', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Aleatoriedad', 'f', 1]], outs: [['Distancia', 'f'], ['Color', 'c']], opts: [], preview: true },
  ondas: { label: 'Ondas', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 6], ['Distorsión', 'f', 2], ['Detalle', 'f', 2]], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['tipo', 'Tipo', ['bandas', 'anillos'], 'bandas'], ['dir', 'Dirección', ['horizontal', 'vertical', 'diagonal'], 'horizontal']], preview: true },
  cuadros: { label: 'Cuadros', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 8], ['Color 1', 'c', '#e8e8e8'], ['Color 2', 'c', '#303030']], outs: [['Color', 'c'], ['Factor', 'f']], opts: [], preview: true },
  ladrillos: { label: 'Ladrillos', cat: 'Textura', color: '#7a4a1a', ins: [['Escala', 'f', 4], ['Color 1', 'c', '#9a4a32'], ['Color 2', 'c', '#7a3424'], ['Junta', 'c', '#c8c0b0'], ['Ancho de junta', 'f', 0.06]], outs: [['Color', 'c'], ['Factor', 'f']], opts: [['desfase', 'Desfase', 'num', 0.5]], preview: true },
  degradado: { label: 'Degradado', cat: 'Textura', color: '#7a4a1a', ins: [], outs: [['Factor', 'f'], ['Color', 'c']], opts: [['tipo', 'Tipo', ['lineal U', 'lineal V', 'diagonal', 'radial', 'esférico'], 'lineal U']], preview: true },
  rampa: { label: 'Rampa de color', cat: 'Conversor', color: '#3a4a8a', ins: [['Factor', 'f', 0.5]], outs: [['Color', 'c'], ['Alfa', 'f']], opts: [['stops', 'Colores', 'ramp', [[0, '#000000'], [1, '#ffffff']]], ['interp', 'Mezcla', ['lineal', 'constante', 'suave'], 'lineal']], preview: true },
  mezclar: { label: 'Mezclar color', cat: 'Color', color: '#8a7a2a', ins: [['Factor', 'f', 0.5], ['A', 'c', '#808080'], ['B', 'c', '#ffffff']], outs: [['Color', 'c']], opts: [['modo', 'Modo', Object.keys(MIX), 'mezclar']] },
  invertir: { label: 'Invertir', cat: 'Color', color: '#8a7a2a', ins: [['Factor', 'f', 1], ['Color', 'c', '#000000']], outs: [['Color', 'c']], opts: [] },
  hsv: { label: 'Tono / Saturación / Valor', cat: 'Color', color: '#8a7a2a', ins: [['Tono', 'f', 0.5], ['Saturación', 'f', 1], ['Valor', 'f', 1], ['Factor', 'f', 1], ['Color', 'c', '#cc6633']], outs: [['Color', 'c']], opts: [] },
  brillo: { label: 'Brillo / Contraste', cat: 'Color', color: '#8a7a2a', ins: [['Color', 'c', '#808080'], ['Brillo', 'f', 0], ['Contraste', 'f', 0]], outs: [['Color', 'c']], opts: [] },
  mate: { label: 'Matemática', cat: 'Conversor', color: '#3a4a8a', ins: [['A', 'f', 0.5], ['B', 'f', 0.5]], outs: [['Valor', 'f']], opts: [['op', 'Operación', Object.keys(MATH), 'multiplicar']] },
  rango: { label: 'Mapear rango', cat: 'Conversor', color: '#3a4a8a', ins: [['Valor', 'f', 0.5], ['Desde mín.', 'f', 0], ['Desde máx.', 'f', 1], ['A mín.', 'f', 0], ['A máx.', 'f', 1]], outs: [['Resultado', 'f']], opts: [] },
  separar: { label: 'Separar RGB', cat: 'Conversor', color: '#3a4a8a', ins: [['Color', 'c', '#808080']], outs: [['R', 'f'], ['G', 'f'], ['B', 'f']], opts: [] },
  combinar: { label: 'Combinar RGB', cat: 'Conversor', color: '#3a4a8a', ins: [['R', 'f', 0], ['G', 'f', 0], ['B', 'f', 0]], outs: [['Color', 'c']], opts: [] },
  gris: { label: 'Color a gris', cat: 'Conversor', color: '#3a4a8a', ins: [['Color', 'c', '#808080']], outs: [['Valor', 'f']], opts: [] },
};
export const NODE_CATS = ['Entrada', 'Textura', 'Color', 'Conversor'];
export const defOf = (n) => NODE_TYPES[n.type];

/** grafo nuevo para un material: el BSDF con sus valores actuales (y su imagen, si tiene) */
export function newGraph(mat) {
  const g = { on: true, res: 512, nodes: [], links: [] };
  const b = { id: 'out', type: 'bsdf', x: 520, y: 60, p: { 'Color base': mat.color, 'Metálico': mat.metal, 'Rugosidad': mat.rough, 'Especular': mat.spec, 'Emisión': mat.emissive, 'Fuerza de emisión': mat.emissiveStrength, 'Alfa': mat.opacity, 'Relieve': 0.5, relieve: 2 } };
  g.nodes.push(b);
  if (mat.map) { g.nodes.push({ id: 'n1', type: 'imagen', x: 180, y: 60, p: { img: mat.map, Escala: 1 } }); g.links.push({ f: ['n1', 'Color'], t: ['out', 'Color base'] }); b.p['Color base'] = '#ffffff'; }
  return g;
}
let uid = 0; export const nodeId = () => 'n' + Date.now().toString(36).slice(-4) + (uid++).toString(36);
export function addNode(g, type, x, y) {
  const d = NODE_TYPES[type], n = { id: nodeId(), type, x, y, p: {} };
  for (const [nm, , dv] of d.ins) n.p[nm] = dv;
  for (const [k, , , dv] of d.opts) n.p[k] = structuredClone(dv);
  g.nodes.push(n); return n;
}

// ---------- compilar el grafo a funciones (u, v) → valor ----------
export function compile(g, images) {
  const byId = new Map(g.nodes.map(n => [n.id, n]));
  const linkTo = new Map(g.links.map(l => [l.t[0] + '|' + l.t[1], l]));
  const memo = new Map();
  const conv = (fn, from, to) => from === to ? fn : to === 'f' ? (u, v) => lum(fn(u, v)) : (u, v) => { const x = fn(u, v); return [x, x, x]; };
  function input(n, name, type) {
    const l = linkTo.get(n.id + '|' + name);
    if (l && byId.has(l.f[0])) { const src = byId.get(l.f[0]), od = defOf(src).outs.find(o => o[0] === l.f[1]); if (od) return conv(output(src, l.f[1]), od[1], type); }
    const raw = n.p[name] ?? defOf(n).ins.find(i => i[0] === name)?.[2];
    if (type === 'c') { const c = hex2rgb(raw); return () => c; }
    const x = +raw || 0; return () => x;
  }
  function output(n, name) {
    const k = n.id + '|' + name; if (memo.has(k)) return memo.get(k);
    let f = null; const I = (nm) => input(n, nm, defOf(n).ins.find(i => i[0] === nm)[1]), p = n.p;
    switch (n.type) {
      case 'valor': case 'color': f = NODE_TYPES[n.type].fn(n); break;
      case 'imagen': {
        const im = images.get(p.img), sc = I('Escala');
        if (!im) { f = p.pintura ? (name === 'Alfa' ? () => 0 : () => [0, 0, 0]) : name === 'Alfa' ? () => 1 : () => [1, 0, 1]; break; }   // la pintura aún sin guardar: transparente
        const { w, h: H, data } = im;
        const samp = (u, v) => { const x = Math.floor(fract(u) * w), y = Math.floor((1 - fract(v)) * H) % H, i = (y * w + x) * 4; return i; };
        f = name === 'Alfa' ? (u, v) => { const s = sc(u, v); return data[samp(u * s, v * s) + 3] / 255; } : (u, v) => { const s = sc(u, v), i = samp(u * s, v * s); return [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]; };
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
        const F = I('Factor'), st = [...(p.stops || [[0, '#000000'], [1, '#ffffff']])].map(([q, c]) => [+q, hex2rgb(c)]).sort((a, b) => a[0] - b[0]);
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
    memo.set(k, f); return f;
  }
  const out = g.nodes.find(n => n.type === 'bsdf');
  const linked = (name) => !!out && linkTo.has(out.id + '|' + name);
  return { out, linked, input: (name, type) => input(out, name, type), output, byId };
}
/** imágenes que usa el grafo (para leer sus píxeles antes de hornear) */
export const imageKeys = (g) => [...new Set(g.nodes.filter(n => n.type === 'imagen' && n.p.img).map(n => n.p.img))];

/** hornea las entradas conectadas del BSDF a lienzos de res × res */
export function bake(g, images, res) {
  const C = compile(g, images); if (!C.out) return null;
  const R = res, out = {};
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = R; return c; };
  const each = (fn) => { for (let y = 0; y < R; y++) { const v = 1 - (y + 0.5) / R; for (let x = 0; x < R; x++) fn((x + 0.5) / R, v, (y * R + x) * 4); } };
  // color base (+ alfa conectado en el canal alfa)
  if (C.linked('Color base') || C.linked('Alfa')) {
    const fc = C.input('Color base', 'c'), fa = C.linked('Alfa') ? C.input('Alfa', 'f') : null, cv = mk(), x = cv.getContext('2d'), img = x.createImageData(R, R), d = img.data;
    each((u, v, i) => { const c = fc(u, v); d[i] = c[0] * 255; d[i + 1] = c[1] * 255; d[i + 2] = c[2] * 255; d[i + 3] = fa ? clamp(fa(u, v)) * 255 : 255; });
    x.putImageData(img, 0, 0); out.color = cv;
  }
  for (const [name, key] of [['Metálico', 'metal'], ['Rugosidad', 'rough']]) if (C.linked(name)) {
    const f = C.input(name, 'f'), cv = mk(), x = cv.getContext('2d'), img = x.createImageData(R, R), d = img.data;
    each((u, v, i) => { const q = clamp(f(u, v)) * 255; d[i] = d[i + 1] = d[i + 2] = q; d[i + 3] = 255; });
    x.putImageData(img, 0, 0); out[key] = cv;
  }
  if (C.linked('Emisión')) {
    const f = C.input('Emisión', 'c'), cv = mk(), x = cv.getContext('2d'), img = x.createImageData(R, R), d = img.data;
    each((u, v, i) => { const c = f(u, v); d[i] = clamp(c[0]) * 255; d[i + 1] = clamp(c[1]) * 255; d[i + 2] = clamp(c[2]) * 255; d[i + 3] = 255; });
    x.putImageData(img, 0, 0); out.emissive = cv;
  }
  if (C.linked('Relieve')) {   // altura → mapa normal (diferencias con vecinos, repitiendo los bordes)
    const f = C.input('Relieve', 'f'), H = new Float32Array(R * R);
    each((u, v, i) => { H[i >> 2] = f(u, v); });
    const k = (+C.out.p.relieve || 2) * R / 64, cv = mk(), x = cv.getContext('2d'), img = x.createImageData(R, R), d = img.data;
    for (let y = 0; y < R; y++) for (let xx = 0; xx < R; xx++) {
      const hl = H[y * R + (xx + R - 1) % R], hr = H[y * R + (xx + 1) % R], hu = H[((y + R - 1) % R) * R + xx], hd = H[((y + 1) % R) * R + xx];
      let nx = (hl - hr) * k, ny = (hd - hu) * k, nz = 1; const L = Math.hypot(nx, ny, nz); nx /= L; ny /= L; nz /= L;
      const i = (y * R + xx) * 4; d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
    }
    x.putImageData(img, 0, 0); out.normal = cv;
  }
  return { maps: out, C };
}
/** muestra pequeña de la salida de un nodo (para verla dentro del bloque) */
export function previewNode(g, images, node, size = 56) {
  const C = compile(g, images), d = defOf(node), o = d.outs[0]; if (!o) return null;
  const f = C.output(node, o[0]), cv = document.createElement('canvas'); cv.width = cv.height = size;
  const x = cv.getContext('2d'), img = x.createImageData(size, size), D = img.data;
  for (let y = 0; y < size; y++) for (let xx = 0; xx < size; xx++) { const r = f((xx + 0.5) / size, 1 - (y + 0.5) / size), c = o[1] === 'c' ? r : [r, r, r], i = (y * size + xx) * 4; D[i] = clamp(c[0]) * 255; D[i + 1] = clamp(c[1]) * 255; D[i + 2] = clamp(c[2]) * 255; D[i + 3] = 255; }
  x.putImageData(img, 0, 0); return cv;
}
