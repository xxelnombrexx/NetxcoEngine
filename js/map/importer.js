// Importador de mapas desde la galería:
//  · Vectores con coordenadas reales: OpenStreetMap (.osm), Google Earth / My Maps (.kml, .kmz), GeoJSON.
//  · Imágenes: capturas o dibujos de mapas (se clasifican los colores: edificios, calles, agua, áreas verdes),
//    imágenes satelitales (se usan como suelo) y mapas de alturas en escala de grises.
// El resultado es un paquete de mapa normal (una sola zona) que se construye con el mismo generador de ciudad.
import { makeProjection, parseOSM, packHeights, fetchHeights } from './geo.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const extOf = (n) => (n.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();

// ---------------- lectura de formatos vectoriales → "elementos" tipo Overpass ----------------
function parseOSMXML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const nodes = new Map(), ways = new Map(), els = [];
  const tagsOf = (e) => { const t = {}; for (const k of e.getElementsByTagName('tag')) t[k.getAttribute('k')] = k.getAttribute('v'); return t; };
  for (const n of doc.getElementsByTagName('node')) {
    const lat = +n.getAttribute('lat'), lon = +n.getAttribute('lon'); nodes.set(n.getAttribute('id'), { lat, lon });
    const t = tagsOf(n); if (t.natural === 'tree') els.push({ type: 'node', lat, lon, tags: t });
  }
  for (const w of doc.getElementsByTagName('way')) {
    const geometry = [...w.getElementsByTagName('nd')].map(nd => nodes.get(nd.getAttribute('ref'))).filter(Boolean);
    const el = { type: 'way', tags: tagsOf(w), geometry }; ways.set(w.getAttribute('id'), el);
    if (Object.keys(el.tags).length) els.push(el);
  }
  for (const r of doc.getElementsByTagName('relation')) {
    const t = tagsOf(r); if (!t.building) continue;
    const members = [...r.getElementsByTagName('member')].filter(m => m.getAttribute('type') === 'way').map(m => ({ role: m.getAttribute('role'), geometry: ways.get(m.getAttribute('ref'))?.geometry })).filter(m => m.geometry);
    els.push({ type: 'relation', tags: t, members });
  }
  return els;
}
function parseGeoJSON(text) {
  const j = JSON.parse(text), els = [];
  const feats = j.type === 'FeatureCollection' ? j.features : j.type === 'Feature' ? [j] : [{ type: 'Feature', geometry: j, properties: {} }];
  const ring = (c) => c.map(([lon, lat]) => ({ lat, lon }));
  for (const f of feats) {
    const g = f.geometry; if (!g) continue;
    const t = { ...(f.properties || {}) };
    const add = (kind, geometry) => {
      const tags = { ...t };
      if (!tags.building && !tags.highway && !tags.natural && !tags.leisure && !tags.landuse && !tags.railway) {
        if (kind === 'poly') tags.building = 'yes'; else if (kind === 'line') tags.highway = 'residential'; else return;
      }
      if (kind === 'point') { if (tags.natural === 'tree') els.push({ type: 'node', lat: geometry[0].lat, lon: geometry[0].lon, tags }); return; }
      els.push({ type: 'way', tags, geometry });
    };
    if (g.type === 'Polygon') add('poly', ring(g.coordinates[0]));
    else if (g.type === 'MultiPolygon') for (const p of g.coordinates) add('poly', ring(p[0]));
    else if (g.type === 'LineString') add('line', ring(g.coordinates));
    else if (g.type === 'MultiLineString') for (const l of g.coordinates) add('line', ring(l));
    else if (g.type === 'Point') add('point', ring([g.coordinates]));
  }
  return els;
}
// KML (Google Earth, My Maps): se clasifica por nombre/descripción; si no dice nada, polígono = edificio y línea = calle
function parseKML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml'), els = [];
  const coords = (s) => s.trim().split(/\s+/).map(p => p.split(',').map(Number)).filter(a => a.length >= 2 && isFinite(a[0])).map(([lon, lat]) => ({ lat, lon }));
  const classify = (txt, kind) => {
    const s = txt.toLowerCase();
    if (/escaler|stairs|steps/.test(s)) return { highway: 'steps' };
    if (/ascensor|funicular/.test(s)) return { railway: 'funicular' };
    if (/parque|plaza|verde|park|jard|bosque|garden/.test(s)) return kind === 'poly' ? { leisure: 'park' } : { highway: 'footway' };
    if (/avenida|av\.|avenue/.test(s)) return { highway: 'secondary' };
    if (/calle|camino|pasaje|road|street|ruta/.test(s)) return { highway: kind === 'poly' ? 'pedestrian' : 'residential', ...(kind === 'poly' ? { area: 'yes' } : {}) };
    if (/árbol|arbol|tree/.test(s)) return { natural: 'tree' };
    return kind === 'poly' ? { building: 'yes' } : kind === 'line' ? { highway: 'residential' } : null;
  };
  for (const pm of doc.getElementsByTagName('Placemark')) {
    const txt = (pm.getElementsByTagName('name')[0]?.textContent || '') + ' ' + (pm.getElementsByTagName('description')[0]?.textContent || '');
    const lv = txt.match(/(\d+)\s*(pisos|niveles|floors|levels)/i);
    for (const poly of pm.getElementsByTagName('Polygon')) {
      const c = poly.getElementsByTagName('outerBoundaryIs')[0]?.getElementsByTagName('coordinates')[0]; if (!c) continue;
      const tags = classify(txt, 'poly'); if (lv) tags['building:levels'] = lv[1];
      els.push({ type: 'way', tags: { ...tags, name: txt.trim().slice(0, 60) }, geometry: coords(c.textContent) });
    }
    for (const ls of pm.getElementsByTagName('LineString')) {
      const c = ls.getElementsByTagName('coordinates')[0]; if (!c) continue;
      els.push({ type: 'way', tags: { ...classify(txt, 'line'), name: txt.trim().slice(0, 60) }, geometry: coords(c.textContent) });
    }
    for (const pt of pm.getElementsByTagName('Point')) {
      const c = pt.getElementsByTagName('coordinates')[0]; if (!c) continue;
      const t = classify(txt, 'point'); const g = coords(c.textContent)[0];
      if (t?.natural === 'tree' && g) els.push({ type: 'node', lat: g.lat, lon: g.lon, tags: t });
    }
  }
  return els;
}
// KMZ = ZIP con un .kml adentro (lector mínimo con DecompressionStream)
async function unzipKML(buf) {
  const dv = new DataView(buf);
  let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('KMZ dañado');
  let off = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true);
  for (let i = 0; i < n; i++) {
    const method = dv.getUint16(off + 10, true), comp = dv.getUint32(off + 20, true), nl = dv.getUint16(off + 28, true), xl = dv.getUint16(off + 30, true), cl = dv.getUint16(off + 32, true), loc = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, off + 46, nl));
    off += 46 + nl + xl + cl;
    if (!/\.kml$/i.test(name)) continue;
    const start = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true), data = buf.slice(start, start + comp);
    if (method === 0) return new TextDecoder().decode(data);
    if (method === 8) return await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    throw new Error('Compresión de KMZ no soportada');
  }
  throw new Error('El KMZ no trae un .kml');
}

// alturas desde una imagen en escala de grises
async function heightSampler(buf, maxH) {
  const bmp = await createImageBitmap(new Blob([buf]));
  const W = Math.min(512, bmp.width), H = Math.round(bmp.height * W / bmp.width);
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(bmp, 0, 0, W, H); const d = x.getImageData(0, 0, W, H).data;
  return (u, v) => {   // u,v en 0..1
    const px = clamp(u * (W - 1), 0, W - 1), py = clamp(v * (H - 1), 0, H - 1), i = Math.floor(px), j = Math.floor(py), fx = px - i, fy = py - j;
    const g = (a, b) => { const k = (clamp(b, 0, H - 1) * W + clamp(a, 0, W - 1)) * 4; return (d[k] + d[k + 1] + d[k + 2]) / 765; };
    return ((g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy) * maxH;
  };
}

// ---------------- vectores con coordenadas reales ----------------
export async function importVector(buf, name, opts = {}, log = () => {}) {
  const ext = extOf(name); let els;
  if (ext === 'kmz') els = parseKML(await unzipKML(buf));
  else {
    const text = new TextDecoder().decode(buf);
    els = ext === 'kml' ? parseKML(text) : ext === 'osm' || ext === 'xml' || text.trimStart().startsWith('<') ? parseOSMXML(text) : parseGeoJSON(text);
  }
  if (!els.length) throw new Error('El archivo no trae geometrías reconocibles');
  let s = 90, n = -90, w = 180, e = -180;
  const scan = (g) => { for (const p of g || []) { s = Math.min(s, p.lat); n = Math.max(n, p.lat); w = Math.min(w, p.lon); e = Math.max(e, p.lon); } };
  for (const el of els) { if (el.type === 'node') scan([el]); scan(el.geometry); for (const m of el.members || []) scan(m.geometry); }
  const lat = (s + n) / 2, lon = (w + e) / 2, P = makeProjection(lat, lon);
  const [ex, ez] = P.toXZ(s, e), size = Math.ceil(clamp(Math.max(Math.abs(ex), Math.abs(ez)) * 2 + 60, 120, 1600) / 4) * 4;
  const feats = parseOSM({ elements: els }, P);
  log(`Leído: ${feats.buildings.length} edificios · ${feats.roads.length} calles · ${feats.areas.length} áreas`);
  const half = size / 2, cell = 4, cols = size / cell + 1;
  let h;
  if (opts.heightBuf) {
    const hs = await heightSampler(opts.heightBuf, opts.maxH || 100); h = new Float32Array(cols * cols);
    for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) h[j * cols + i] = 2 + hs(i / (cols - 1), j / (cols - 1));
    log('Relieve: desde la imagen de alturas');
  } else {
    try { h = await fetchHeights(P, -half, -half, cols, cols, cell, 15, log); log('Relieve real descargado'); }
    catch { h = new Float32Array(cols * cols).fill(3); log('Sin conexión: relieve plano (puedes usar una imagen de alturas)'); }
  }
  return { format: 'doomed-map', version: 1, name: opts.name || name.replace(/\.[^.]+$/, ''), source: 'importado', date: Date.now(), center: { lat, lon }, size, grid: { cols, rows: cols, cell, x0: -half, z0: -half, h: packHeights(h) }, far: null, ...feats };
}

// ---------------- imágenes de mapas ----------------
// clases: 0 suelo · 1 edificio · 2 calle · 3 agua · 4 verde · 5 avenida · 6 escalera
const PROTOS = {
  osm: [[217, 208, 201, 1], [196, 182, 171, 1], [255, 255, 255, 2], [247, 250, 191, 5], [252, 214, 164, 5], [249, 178, 156, 5], [250, 128, 114, 6], [170, 211, 223, 3], [200, 250, 204, 4], [173, 209, 158, 4], [205, 235, 176, 4], [224, 223, 223, 0], [242, 239, 233, 0]],
  google: [[232, 234, 237, 1], [218, 220, 224, 1], [241, 243, 244, 1], [255, 255, 255, 2], [254, 226, 147, 5], [252, 232, 138, 5], [253, 226, 147, 5], [170, 218, 255, 3], [156, 192, 249, 3], [192, 236, 174, 4], [206, 234, 214, 4], [245, 245, 245, 0], [248, 249, 250, 0]],
  dibujo: [[0, 0, 0, 1], [60, 60, 60, 1], [255, 255, 255, 2], [40, 110, 220, 3], [0, 0, 255, 3], [60, 170, 60, 4], [0, 200, 0, 4], [255, 200, 0, 5], [200, 120, 40, 6], [255, 128, 0, 6]],
};
PROTOS.auto = [...PROTOS.osm, ...PROTOS.google];
const GROUND = { 0: [118, 120, 72], 1: [52, 48, 44], 2: [72, 72, 76], 3: [66, 88, 96], 4: [95, 126, 67], 5: [62, 62, 66], 6: [168, 157, 140] };

export async function importImage(buf, name, opts = {}, log = () => {}) {
  const style = opts.style || 'auto', widthM = clamp(+opts.widthM || 500, 50, 3000);
  const bmp = await createImageBitmap(new Blob([buf]));
  const sc = Math.min(1, 768 / Math.max(bmp.width, bmp.height)), W = Math.max(8, Math.round(bmp.width * sc)), H = Math.max(8, Math.round(bmp.height * sc));
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H }), x = c.getContext('2d', { willReadFrequently: true });
  x.imageSmoothingEnabled = style === 'satelital'; x.drawImage(bmp, 0, 0, W, H);
  const src = x.getImageData(0, 0, W, H), d = src.data, N = W * H, mpp = widthM / W;
  log(`Imagen ${bmp.width}×${bmp.height} → ${W}×${H} · ${mpp.toFixed(2)} m por píxel`);
  // 1) clasificar cada píxel por el color más parecido de la leyenda
  const cls = new Uint8Array(N);
  if (style === 'satelital') {
    for (let i = 0; i < N; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2], l = (r + g + b) / 3;
      cls[i] = b > r + 18 && b >= g - 4 && l < 150 ? 3 : g > r + 10 && g > b + 6 ? 4 : 0;
    }
  } else {
    const P = PROTOS[style] || PROTOS.auto, T2 = (style === 'dibujo' ? 60 : 26) ** 2;
    for (let i = 0; i < N; i++) {
      const r = d[i * 4], g = d[i * 4 + 1], b = d[i * 4 + 2];
      let best = 0, bd = T2;
      for (const p of P) { const dd = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2; if (dd < bd) { bd = dd; best = p[3]; } }
      cls[i] = best;
    }
  }
  // 2) edificios: apertura morfológica (separa los que se tocan) + componentes conectados + contorno simplificado
  const buildings = [];
  if (style !== 'satelital' && opts.buildings !== false) {
    const m = new Uint8Array(N); for (let i = 0; i < N; i++) m[i] = cls[i] === 1 ? 1 : 0;
    const er = new Uint8Array(N);
    for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const i = y * W + xx; er[i] = m[i] && m[i - 1] && m[i + 1] && m[i - W] && m[i + W] ? 1 : 0; }
    const op = new Uint8Array(N);
    for (let y = 1; y < H - 1; y++) for (let xx = 1; xx < W - 1; xx++) { const i = y * W + xx; op[i] = er[i] || er[i - 1] || er[i + 1] || er[i - W] || er[i + W] ? 1 : 0; }
    const lab = new Int32Array(N), minPx = Math.max(4, 10 / (mpp * mpp)), maxPx = 8000 / (mpp * mpp);
    let id = 0;
    for (let s0 = 0; s0 < N; s0++) {
      if (!op[s0] || lab[s0]) continue;
      id++; const stack = [s0]; lab[s0] = id; let area = 0, top = s0;
      while (stack.length) {
        const i = stack.pop(); area++; if (i < top) top = i;
        const y = (i / W) | 0, xx = i - y * W;
        if (xx > 0 && op[i - 1] && !lab[i - 1]) { lab[i - 1] = id; stack.push(i - 1); }
        if (xx < W - 1 && op[i + 1] && !lab[i + 1]) { lab[i + 1] = id; stack.push(i + 1); }
        if (y > 0 && op[i - W] && !lab[i - W]) { lab[i - W] = id; stack.push(i - W); }
        if (y < H - 1 && op[i + W] && !lab[i + W]) { lab[i + W] = id; stack.push(i + W); }
      }
      if (area < minPx || area > maxPx) continue;
      const pts = traceContour(lab, W, H, top, id);
      const simp = dpSimplify(pts, Math.max(1, 0.9 / mpp));
      if (simp.length < 3) continue;
      const poly = simp.slice(0, 48).map(([px, py]) => [Math.round((px - W / 2) * mpp * 10) / 10, Math.round((py - H / 2) * mpp * 10) / 10]);
      poly.push(poly[0].slice());
      buildings.push({ pts: poly, h: null, lv: null, col: null, roof: null, name: '' });
    }
    log(`Edificios detectados: ${buildings.length}`);
  }
  // 3) suelo: la imagen satelital tal cual, o las clases pintadas con el estilo del motor (veredas en los bordes)
  const gc = Object.assign(document.createElement('canvas'), { width: W, height: H }), gx = gc.getContext('2d');
  if (style === 'satelital') gx.drawImage(c, 0, 0);
  else {
    const out = gx.createImageData(W, H), o = out.data;
    for (let i = 0; i < N; i++) {
      let k = cls[i], col = GROUND[k];
      const y = (i / W) | 0, xx = i - y * W, road = k === 2 || k === 5;
      if (road && ((xx > 0 && !isRoad(cls[i - 1])) || (xx < W - 1 && !isRoad(cls[i + 1])) || (y > 0 && !isRoad(cls[i - W])) || (y < H - 1 && !isRoad(cls[i + W])))) col = [161, 156, 146];
      const nz = ((i * 2654435761) >>> 24) / 255 * 16 - 8;
      o[i * 4] = col[0] + nz; o[i * 4 + 1] = col[1] + nz; o[i * 4 + 2] = col[2] + nz; o[i * 4 + 3] = 255;
    }
    gx.putImageData(out, 0, 0);
  }
  // 4) relieve: imagen de alturas o plano; el agua se hunde bajo el nivel del mar
  const size = Math.ceil(Math.max(W, H) * mpp / 4) * 4 + 8, half = size / 2, cell = 4, cols = size / cell + 1;
  const hs = opts.heightBuf ? await heightSampler(opts.heightBuf, opts.maxH || 100) : null;
  const h = new Float32Array(cols * cols);
  const clsAt = (wx, wz) => { const px = Math.floor(wx / mpp + W / 2), py = Math.floor(wz / mpp + H / 2); return px < 0 || py < 0 || px >= W || py >= H ? -1 : cls[py * W + px]; };
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) {
    const wx = -half + i * cell, wz = -half + j * cell;
    let v = hs ? 3 + hs(clamp(wx / (W * mpp) + 0.5, 0, 1), clamp(wz / (H * mpp) + 0.5, 0, 1)) : 3;
    let water = 0; for (const [ox, oz] of [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]]) if (clsAt(wx + ox, wz + oz) === 3) water++;
    if (water >= 3) v = -3; else if (water) v = Math.min(v, 0.8);
    h[j * cols + i] = v;
  }
  // 5) árboles en las áreas verdes
  const trees = [], dens = (style === 'satelital' ? 0.4 : 1) * (opts.trees ?? 1);
  let s = 12345; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  let green = 0; for (let i = 0; i < N; i++) if (cls[i] === 4) green++;
  const want = Math.min(900, Math.round(green * mpp * mpp / 160 * dens));
  for (let k = 0, tries = 0; k < want && tries < want * 12; tries++) {
    const i = Math.floor(rnd() * N); if (cls[i] !== 4) continue;
    const y = (i / W) | 0, xx = i - y * W; trees.push([Math.round((xx - W / 2) * mpp * 10) / 10, Math.round((y - H / 2) * mpp * 10) / 10]); k++;
  }
  log(`Árboles: ${trees.length} · zona de ${Math.round(W * mpp)}×${Math.round(H * mpp)} m`);
  return {
    format: 'doomed-map', version: 1, name: opts.name || name.replace(/\.[^.]+$/, ''), source: 'imagen', date: Date.now(), center: opts.center || { lat: -33.0426, lon: -71.6266 }, size,
    grid: { cols, rows: cols, cell, x0: -half, z0: -half, h: packHeights(h) }, far: null,
    ground: { mode: style === 'satelital' ? 'satelital' : 'clases', url: gc.toDataURL('image/png'), x0: -W * mpp / 2, z0: -H * mpp / 2, w: W * mpp, h: H * mpp },
    buildings, roads: [], areas: [], trees, funiculars: [],
  };
}
const isRoad = (k) => k === 2 || k === 5;

// contorno de un componente (vecindad de Moore, sentido horario)
function traceContour(lab, W, H, start, id) {
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && lab[y * W + x] === id;
  const dirs = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  let x = start % W, y = (start / W) | 0; const sx = x, sy = y, pts = [[x, y]];
  let dir = 7;
  for (let n = 0; n < 4000; n++) {
    let found = false;
    for (let k = 0; k < 8; k++) {
      const d = (dir + 6 + k) % 8, nx = x + dirs[d][0], ny = y + dirs[d][1];
      if (at(nx, ny)) { x = nx; y = ny; dir = d; found = true; break; }
    }
    if (!found || (x === sx && y === sy)) break;
    pts.push([x, y]);
  }
  return pts;
}
// Douglas-Peucker
function dpSimplify(pts, eps) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], L = Math.hypot(bx - ax, by - ay) || 1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - pts[i][1]) - (ax - pts[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  // un contorno cerrado: también simplificar el tramo de cierre
  return pts.filter((_, i) => keep[i]);
}

export function isGeoFile(name) { return ['osm', 'kml', 'kmz', 'geojson'].includes(extOf(name)) || /\.json$/i.test(name) && !/\.mapa\.json$/i.test(name); }
