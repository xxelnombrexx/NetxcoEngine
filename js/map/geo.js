// Datos geográficos: proyección local en metros, descarga de OpenStreetMap (Overpass) y relieve
// (mosaicos Terrarium de AWS Open Data), y un generador "de prueba" que funciona sin internet.
// Los datos de mapa © colaboradores de OpenStreetMap (licencia ODbL).

export const ATTRIBUTION = '© colaboradores de OpenStreetMap (ODbL) · Relieve: Terrain Tiles (AWS Open Data)';
export const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
export const TERRARIUM = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const OSM_TILE = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;

// lugares de Valparaíso (coordenadas aproximadas del centro de cada zona)
export const PLACES = {
  concepcion: { name: 'Cerro Concepción', lat: -33.04255, lon: -71.62660 },
  alegre: { name: 'Cerro Alegre', lat: -33.04390, lon: -71.62930 },
  sotomayor: { name: 'Plaza Sotomayor', lat: -33.03870, lon: -71.62950 },
  bellavista: { name: 'Cerro Bellavista', lat: -33.04900, lon: -71.61950 },
  artilleria: { name: 'Cerro Artillería', lat: -33.03290, lon: -71.64030 },
  cordillera: { name: 'Cerro Cordillera', lat: -33.04210, lon: -71.63480 },
};

// ---------- proyección local (equirectangular, precisa para unos pocos km) ----------
export function makeProjection(lat0, lon0) {
  const mLat = 111132.92 - 559.82 * Math.cos(2 * lat0 * Math.PI / 180);
  const mLon = 111412.84 * Math.cos(lat0 * Math.PI / 180);
  return {
    lat0, lon0, mLat, mLon,
    toXZ: (lat, lon) => [(lon - lon0) * mLon, -(lat - lat0) * mLat],       // x = este, z = sur
    toLatLon: (x, z) => [lat0 - z / mLat, lon0 + x / mLon],
  };
}
export function bboxAround(lat, lon, w, h = w) {
  const P = makeProjection(lat, lon);
  const [s, wst] = P.toLatLon(-w / 2, h / 2), [n, e] = P.toLatLon(w / 2, -h / 2);
  return { s, w: wst, n, e };
}
// mosaicos web Mercator
export const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
export const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
export const x2lon = (x, z) => x / 2 ** z * 360 - 180;
export const y2lat = (y, z) => { const n = Math.PI - 2 * Math.PI * y / 2 ** z; return 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))); };

// ---------- descarga ----------
async function fetchT(url, opts = {}, ms = 90000) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { const r = await fetch(url, { ...opts, signal: ac.signal }); if (!r.ok) throw new Error('HTTP ' + r.status); return r; }
  finally { clearTimeout(t); }
}
export async function fetchOSM(bb, log = () => {}, quiet = false) {
  const b = `${bb.s},${bb.w},${bb.n},${bb.e}`;
  const q = `[out:json][timeout:80];(
way["building"](${b});relation["building"](${b});
way["highway"](${b});way["railway"](${b});
way["leisure"~"park|garden|playground|pitch"](${b});way["landuse"~"grass|forest|meadow|recreation_ground"](${b});
way["natural"~"wood|scrub|grassland"](${b});way["place"="square"](${b});way["amenity"="parking"](${b});
node["natural"="tree"](${b});
);out body geom;`;
  let last;
  for (const url of OVERPASS) {
    try {
      if (!quiet) log('Consultando ' + new URL(url).host + '…');
      const r = await fetchT(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      const j = await r.json();
      if (!quiet) log(`OSM: ${j.elements?.length || 0} elementos`);
      return j;
    } catch (e) { last = e; log('  falló: ' + e.message); }
  }
  throw new Error('No se pudo descargar OpenStreetMap (' + (last?.message || 'sin conexión') + ')');
}

const TT = new Map();
function loadTile(z, x, y) {
  const k = z + '/' + x + '/' + y;
  if (!TT.has(k)) {
    const p = loadTileRaw(z, x, y); p.catch(() => TT.delete(k)); TT.set(k, p);
    if (TT.size > 24) TT.delete(TT.keys().next().value);
  }
  return TT.get(k);
}
async function loadTileRaw(z, x, y) {
  const r = await fetchT(TERRARIUM(z, x, y), {}, 30000);
  const bmp = await createImageBitmap(await r.blob());
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
  return { w: c.width, data: ctx.getImageData(0, 0, c.width, c.height).data };
}
// muestrea el relieve en una cuadrícula de cols×rows sobre (x0,z0)…, separada cada "cell" metros
export async function fetchHeights(P, x0, z0, cols, rows, cell, zoom, log = () => {}) {
  const pts = [];
  let minTx = Infinity, maxTx = -Infinity, minTy = Infinity, maxTy = -Infinity;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const [lat, lon] = P.toLatLon(x0 + i * cell, z0 + j * cell);
    const px = lon2x(lon, zoom) * 256, py = lat2y(lat, zoom) * 256;
    pts.push(px, py);
    minTx = Math.min(minTx, Math.floor(px / 256)); maxTx = Math.max(maxTx, Math.floor(px / 256));
    minTy = Math.min(minTy, Math.floor(py / 256)); maxTy = Math.max(maxTy, Math.floor(py / 256));
  }
  const tiles = new Map(), jobs = [];
  for (let ty = minTy; ty <= maxTy; ty++) for (let tx = minTx; tx <= maxTx; tx++) jobs.push([tx, ty]);
  if (log) log(`Relieve z${zoom}: ${jobs.length} mosaico(s)…`);
  await Promise.all(jobs.map(async ([tx, ty]) => { tiles.set(tx + ',' + ty, await loadTile(zoom, tx, ty)); }));
  const px = (gx, gy) => {
    const tx = Math.floor(gx / 256), ty = Math.floor(gy / 256);
    const t = tiles.get(tx + ',' + ty) || tiles.values().next().value;
    const lx = Math.min(255, Math.max(0, Math.floor(gx - tx * 256))), ly = Math.min(255, Math.max(0, Math.floor(gy - ty * 256)));
    const k = (ly * t.w + lx) * 4, d = t.data;
    return d[k] * 256 + d[k + 1] + d[k + 2] / 256 - 32768;
  };
  const h = new Float32Array(cols * rows);
  for (let n = 0; n < cols * rows; n++) {
    const gx = pts[n * 2] - 0.5, gy = pts[n * 2 + 1] - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
    const a = px(ix, iy), b = px(ix + 1, iy), c = px(ix, iy + 1), d = px(ix + 1, iy + 1);
    h[n] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
  }
  return h;
}

// ---------- OSM → rasgos del mapa (en metros locales) ----------
const num = (v) => { const n = parseFloat(String(v || '').replace(',', '.')); return isFinite(n) ? n : null; };
export function parseOSM(json, P) {
  const out = { buildings: [], roads: [], areas: [], trees: [], funiculars: [] };
  const geomPts = (g) => g.map(p => P.toXZ(p.lat, p.lon).map(v => Math.round(v * 10) / 10));
  for (const el of json.elements || []) {
    const t = el.tags || {};
    if (el.type === 'node') { if (t.natural === 'tree') out.trees.push(P.toXZ(el.lat, el.lon).map(v => Math.round(v * 10) / 10)); continue; }
    const polys = [];
    if (el.type === 'way' && el.geometry) polys.push(geomPts(el.geometry));
    if (el.type === 'relation' && el.members) for (const m of el.members) if (m.role === 'outer' && m.geometry) polys.push(geomPts(m.geometry));
    for (const pts of polys) {
      if (pts.length < 2) continue;
      if (t.building || t['building:part']) {
        if (pts.length < 4) continue;
        out.buildings.push({ pts, h: num(t.height), lv: num(t['building:levels']), col: t['building:colour'] || null, roof: t['roof:colour'] || null, name: t.name || '' });
      } else if (t.highway) {
        if (t.area === 'yes' || t.highway === 'pedestrian' && pts.length > 3 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) out.areas.push({ pts, kind: 'plaza' });
        else out.roads.push({ pts, kind: t.highway, name: t.name || '', w: num(t.width) });
      } else if (t.railway === 'funicular') out.funiculars.push({ pts, name: t.name || 'Ascensor' });
      else if (t.railway && t.railway !== 'abandoned') out.roads.push({ pts, kind: 'rail' });
      else if (t.leisure || t.landuse || t.natural) out.areas.push({ pts, kind: /forest|wood|scrub/.test(t.landuse + t.natural) ? 'bosque' : 'verde' });
      else if (t.place === 'square' || t.amenity === 'parking') out.areas.push({ pts, kind: 'plaza' });
    }
  }
  return out;
}

// ---------- empaquetado compacto de alturas (decímetros en Int16 → base64) ----------
export function packHeights(h) {
  const a = new Int16Array(h.length);
  for (let i = 0; i < h.length; i++) a[i] = Math.max(-32000, Math.min(32000, Math.round(h[i] * 10)));
  const b = new Uint8Array(a.buffer); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s);
}
export function unpackHeights(str) {
  const s = atob(str), b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  const a = new Int16Array(b.buffer), h = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) h[i] = a[i] / 10;
  return h;
}

// ---------- flujo completo: descarga y arma el paquete de mapa ----------
export async function downloadMap({ lat, lon, size, name, farSize = 6000 }, log = () => {}) {
  const P = makeProjection(lat, lon), half = size / 2, cell = 4;
  const cols = Math.round(size / cell) + 1;
  const bb = bboxAround(lat, lon, size);
  const osm = await fetchOSM(bb, log);
  const feats = parseOSM(osm, P);
  log(`Edificios ${feats.buildings.length} · calles ${feats.roads.length} · áreas ${feats.areas.length} · ascensores ${feats.funiculars.length}`);
  const h = await fetchHeights(P, -half, -half, cols, cols, cell, 15, log);
  const fcell = 48, fcols = Math.round(farSize / fcell) + 1;
  let far = null;
  try { far = { cols: fcols, rows: fcols, cell: fcell, x0: -farSize / 2, z0: -farSize / 2, h: packHeights(await fetchHeights(P, -farSize / 2, -farSize / 2, fcols, fcols, fcell, 12, log)) }; }
  catch (e) { log('Relieve lejano no disponible: ' + e.message); }
  return {
    format: 'nextco-map', version: 1, name, source: 'osm', date: Date.now(), center: { lat, lon }, size,
    grid: { cols, rows: cols, cell, x0: -half, z0: -half, h: packHeights(h) }, far, ...feats,
  };
}

// ---------- generador sin internet: un cerro de Valparaíso "de mentira" pero creíble ----------
export function syntheticMap({ name = 'Cerro de prueba', size = 520, seed = 7, lat = PLACES.concepcion.lat, lon = PLACES.concepcion.lon } = {}) {
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const half = size / 2, cell = 4, cols = Math.round(size / cell) + 1;
  const noise = (x, z) => Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) * 3 + Math.sin(x * 0.07 + z * 0.05) * 1.2;
  const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // el mar al norte, el plan angosto y el cerro subiendo hacia el sur; una quebrada al oeste
  const H = (x, z) => {
    if (z < -0.82 * half - Math.sin(x * 0.004) * 30) return -6 - (-(z + 0.82 * half)) * 0.05;
    let h = 4 + 82 * ss(-0.55 * half, 0.45 * half, z + Math.sin(x * 0.012) * 26) + 30 * ss(0.4 * half, 2.2 * half, z);
    const q = Math.exp(-(((x + 0.62 * half + z * 0.2) / 26) ** 2));
    h -= q * 28 * ss(-0.5 * half, 0.1 * half, z);
    return h + noise(x, z) * ss(-0.5 * half, -0.2 * half, z);
  };
  const h = new Float32Array(cols * cols);
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) h[j * cols + i] = H(-half + i * cell, -half + j * cell);
  const fcell = 48, farSize = 6000, fc = Math.round(farSize / fcell) + 1, fh = new Float32Array(fc * fc);
  for (let j = 0; j < fc; j++) for (let i = 0; i < fc; i++) {
    const x = -farSize / 2 + i * fcell, z = -farSize / 2 + j * fcell;
    // anfiteatro: la bahía al norte y cerros en arco alrededor
    const r = Math.hypot(x * 0.9, z + 600), ang = Math.atan2(x, z + 600);
    let v = z < -half * 0.82 - Math.abs(x) * 0.12 ? -20 : 4 + 300 * ss(300, 2600, r) * ss(-1.9, -0.4, -Math.abs(ang)) + 40 * Math.sin(ang * 9) * ss(500, 1500, r);
    if (Math.abs(x) < half && Math.abs(z) < half) v = H(x, z);
    fh[j * fc + i] = v;
  }
  // calles
  const roads = [], buildings = [], areas = [], trees = [], funiculars = [];
  const contour = (target, kind, x0 = -half + 10, x1 = half - 10) => {
    const pts = [];
    for (let x = x0; x <= x1; x += 12) {
      let lo = -half, hi = half;
      for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (H(x, m) < target) lo = m; else hi = m; }
      if (Math.abs(H(x, lo) - target) < 4) pts.push([Math.round(x), Math.round(lo)]);
    }
    if (pts.length > 2) roads.push({ pts, kind, name: '' });
    return pts;
  };
  const plan = contour(5.5, 'secondary');
  contour(9, 'tertiary');
  const c1 = contour(32, 'residential'), c2 = contour(52, 'residential'), c3 = contour(70, 'living_street'), c4 = contour(84, 'residential', -half * 0.4, half - 10);
  // subidas en zigzag y escaleras
  for (let x = -half + 70; x < half - 40; x += 95 + rnd() * 30) {
    const pts = []; let zz = -half * 0.7;
    for (let k = 0; k < 9; k++) { pts.push([Math.round(x + (k % 2 ? 18 : -6) + rnd() * 6), Math.round(zz)]); zz += 38; if (zz > half - 20) break; }
    roads.push({ pts, kind: 'residential', name: '' });
  }
  for (let x = -half + 40; x < half - 30; x += 70 + rnd() * 40) {
    const z0 = -half * 0.55 + rnd() * 60, len = 50 + rnd() * 70;
    roads.push({ pts: [[Math.round(x), Math.round(z0)], [Math.round(x + rnd() * 14 - 7), Math.round(z0 + len)]], kind: 'steps', name: 'Escalera' });
  }
  // ascensor (funicular) del plan al paseo
  const fx = 0.03 * half, fz0 = (plan[Math.floor(plan.length / 2)] || [0, -half * 0.7])[1] + 10;
  let fz1 = fz0; while (H(fx, fz1) < 50 && fz1 < half) fz1 += 2;
  funiculars.push({ pts: [[fx, fz0], [fx - 6, fz1]], name: 'Ascensor de prueba' });
  roads.push({ pts: [[fx - 70, fz1 + 4], [fx + 90, fz1 + 2]], kind: 'pedestrian', name: 'Paseo mirador' });
  areas.push({ pts: [[fx - 30, fz1 + 10], [fx + 10, fz1 + 10], [fx + 10, fz1 + 40], [fx - 30, fz1 + 40]], kind: 'verde' });
  for (let k = 0; k < 14; k++) trees.push([Math.round(fx - 28 + rnd() * 36), Math.round(fz1 + 12 + rnd() * 26)]);
  // casas a lo largo de las calles (sin pisar calles ni otras casas)
  const occ = new Set(), key = (x, z) => Math.floor(x / 4) + ',' + Math.floor(z / 4);
  const segs = [];
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) segs.push([r.pts[i - 1], r.pts[i], r.kind === 'steps' ? 2 : 5]);
  const nearRoad = (x, z) => segs.some(([a, b, w]) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < w + 0.8; });
  for (const r of roads) {
    if (r.kind === 'steps' || r.kind === 'pedestrian') continue;
    const pts = r.pts;
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 4) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
      for (let t = 2; t < L - 4; t += 8 + rnd() * 3) for (const side of [1, -1]) {
        if (rnd() < 0.15) continue;
        const w = 6 + rnd() * 4, d = 7 + rnd() * 6, off = 6 + rnd() * 1.5;
        const cx = ax + ux * (t + w / 2) + nx * side * (off + d / 2), cz = az + uz * (t + w / 2) + nz * side * (off + d / 2);
        if (Math.abs(cx) > half - 8 || Math.abs(cz) > half - 8 || H(cx, cz) < 1.5) continue;
        const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [cx + ux * a + nx * side * b, cz + uz * a + nz * side * b]);
        const cells = []; let bad = false;
        for (let a = -w / 2; a <= w / 2 && !bad; a += 2) for (let b = -d / 2; b <= d / 2; b += 2) {
          const px = cx + ux * a + nx * side * b, pz = cz + uz * a + nz * side * b, k = key(px, pz);
          if (occ.has(k) || nearRoad(px, pz)) { bad = true; break; } cells.push(k);
        }
        if (bad) continue;
        cells.forEach(k => occ.add(k));
        const flat = H(cx, cz) < 12;
        corners.push(corners[0].slice());
        buildings.push({ pts: corners.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]), h: null, lv: flat ? 3 + Math.floor(rnd() * 5) : 2 + Math.floor(rnd() * 2.2), col: null, roof: null, name: '' });
      }
    }
  }
  return {
    format: 'nextco-map', version: 1, name, source: 'sintetico', date: Date.now(), center: { lat, lon }, size,
    grid: { cols, rows: cols, cell, x0: -half, z0: -half, h: packHeights(h) },
    far: { cols: fc, rows: fc, cell: fcell, x0: -farSize / 2, z0: -farSize / 2, h: packHeights(fh) },
    buildings, roads, areas, trees, funiculars,
  };
}


// ======================================================================
// MAPAS POR CHUNKS (v0.9): el mundo se divide en cuadros de 240 m que se descargan y construyen
// alrededor del jugador. El chunk (0,0) está centrado en el punto elegido.
export const TILE = 240, TILE_CELL = 4;
export const tileRect = (tx, tz) => [tx * TILE - TILE / 2, tz * TILE - TILE / 2, tx * TILE + TILE / 2, tz * TILE + TILE / 2];
export const tileOf = (x, z) => [Math.floor((x + TILE / 2) / TILE), Math.floor((z + TILE / 2) / TILE)];
export const mapKey = (meta) => `${meta.center.lat.toFixed(5)},${meta.center.lon.toFixed(5)},${meta.source}`;

const centroid = (pts) => { let x = 0, z = 0; for (const p of pts) { x += p[0]; z += p[1]; } return [x / pts.length, z / pts.length]; };
const inR = (r, x, z) => x >= r[0] && x < r[2] && z >= r[1] && z < r[3];

// paquete base del mapa: centro, nombre y relieve lejano (los chunks se piden después)
export async function downloadStreamMeta({ lat, lon, name, farSize = 6000 }, log = () => {}) {
  const P = makeProjection(lat, lon), fcell = 48, fcols = Math.round(farSize / fcell) + 1;
  let far = null;
  try { far = { cols: fcols, rows: fcols, cell: fcell, x0: -farSize / 2, z0: -farSize / 2, h: packHeights(await fetchHeights(P, -farSize / 2, -farSize / 2, fcols, fcols, fcell, 12, log)) }; }
  catch (e) { log('Relieve lejano no disponible: ' + e.message); }
  return { format: 'nextco-map', version: 2, stream: true, name, source: 'osm', date: Date.now(), center: { lat, lon }, tile: TILE, size: TILE * 3, far };
}
// un chunk real: OSM (edificios por su centro, para no duplicar) + relieve z15
export async function downloadTile(meta, tx, tz) {
  const P = makeProjection(meta.center.lat, meta.center.lon), R = tileRect(tx, tz), m = 8;
  const [s, w] = P.toLatLon(R[0] - m, R[3] + m), [n, e] = P.toLatLon(R[2] + m, R[1] - m);
  const osm = await fetchOSM({ s, w, n, e }, () => {}, true);
  const f = parseOSM(osm, P);
  f.buildings = f.buildings.filter(b => { const [x, z] = centroid(b.pts); return inR(R, x, z); });
  f.trees = f.trees.filter(([x, z]) => inR(R, x, z));
  const cols = TILE / TILE_CELL + 1;
  const h = await fetchHeights(P, R[0], R[1], cols, cols, TILE_CELL, 15, null);
  return { format: 'nextco-tile', tx, tz, grid: { cols, rows: cols, cell: TILE_CELL, x0: R[0], z0: R[1], h: packHeights(h) }, ...f };
}

// ---------- mundo de prueba infinito (sin internet), determinista por chunk ----------
const HALF = 260;
const ss = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const hsh = (...a) => { let h = 2166136261; for (const v of a) { h ^= Math.round(v * 1000) | 0; h = Math.imul(h, 16777619); } return ((h >>> 0) % 100000) / 100000; };
export function synthH(x, z) {
  const coast = -0.82 * HALF - Math.sin(x * 0.004) * 30 - Math.sin(x * 0.0011 + 2) * 60;
  if (z < coast) return -6 - (coast - z) * 0.05;
  const zz = z - coast - 0.27 * HALF;
  let h = 4 + 82 * ss(-0.0 * HALF, 1.0 * HALF, zz + Math.sin(x * 0.012) * 26) + 60 * ss(0.9 * HALF, 3 * HALF, zz);
  // quebradas cada ~420 m que separan los cerros
  const qx = ((x + 160) % 420 + 420) % 420 - 210;
  h -= Math.exp(-(((qx + zz * 0.15) / 26) ** 2)) * 30 * ss(0.05 * HALF, 0.6 * HALF, zz);
  h += (Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017) * 3 + Math.sin(x * 0.07 + z * 0.05) * 1.2) * ss(0.2 * HALF, 0.5 * HALF, zz);
  return h;
}
export function syntheticStreamMeta({ name = 'Cerro de prueba', lat = PLACES.concepcion.lat, lon = PLACES.concepcion.lon } = {}) {
  const fcell = 48, farSize = 6000, fc = Math.round(farSize / fcell) + 1, fh = new Float32Array(fc * fc);
  for (let j = 0; j < fc; j++) for (let i = 0; i < fc; i++) fh[j * fc + i] = synthH(-farSize / 2 + i * fcell, -farSize / 2 + j * fcell);
  return { format: 'nextco-map', version: 2, stream: true, name, source: 'sintetico', date: Date.now(), center: { lat, lon }, tile: TILE, size: TILE * 3, far: { cols: fc, rows: fc, cell: fcell, x0: -farSize / 2, z0: -farSize / 2, h: packHeights(fh) } };
}
export function syntheticTile(meta, tx, tz) {
  const R = tileRect(tx, tz), M = 40, cols = TILE / TILE_CELL + 1, H = synthH;
  const h = new Float32Array(cols * cols);
  for (let j = 0; j < cols; j++) for (let i = 0; i < cols; i++) h[j * cols + i] = H(R[0] + i * TILE_CELL, R[1] + j * TILE_CELL);
  const roads = [], buildings = [], areas = [], trees = [], funiculars = [];
  const near = (x, z, m = M) => x > R[0] - m && x < R[2] + m && z > R[1] - m && z < R[3] + m;
  const pushLine = (pts, kind, name = '') => {   // corta la polilínea a la zona del chunk (+margen)
    let cur = [];
    for (const p of pts) { if (near(p[0], p[1])) cur.push(p); else { if (cur.length > 1) roads.push({ pts: cur, kind, name }); cur = []; } }
    if (cur.length > 1) roads.push({ pts: cur, kind, name });
  };
  // curvas de nivel = calles que rodean el cerro
  for (const [lvl, kind] of [[5.5, 'secondary'], [9, 'tertiary'], [32, 'residential'], [52, 'residential'], [70, 'living_street'], [88, 'residential'], [110, 'residential']]) {
    const pts = [];
    for (let x = Math.floor((R[0] - M) / 12) * 12; x <= R[2] + M; x += 12) {
      let lo = -900, hi = 1600;
      for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (H(x, m) < lvl) lo = m; else hi = m; }
      if (Math.abs(H(x, lo) - lvl) < 4) pts.push([x, Math.round(lo)]); else { if (pts.length > 1) pushLine(pts.splice(0), kind); pts.length = 0; }
    }
    if (pts.length > 1) pushLine(pts, kind);
  }
  // subidas en zigzag cada ~105 m
  for (let k = Math.floor((R[0] - 80) / 105); k <= Math.ceil((R[2] + 80) / 105); k++) {
    const x = k * 105 + hsh(k, 1) * 30, pts = [];
    let zz = -200;
    for (let j = 0; j < 40 && zz < R[3] + 80; j++) { pts.push([Math.round(x + (j % 2 ? 18 : -6) + hsh(k, j) * 6), Math.round(zz)]); zz += 38; }
    pushLine(pts, 'residential');
  }
  // escaleras (celdas de 80 m)
  for (let cx = Math.floor((R[0] - 120) / 80); cx <= Math.ceil((R[2] + 40) / 80); cx++)
    for (let cz = Math.floor((R[1] - 120) / 80); cz <= Math.ceil((R[3] + 40) / 80); cz++) {
      if (hsh(cx, cz, 3) > 0.55) continue;
      const x = cx * 80 + hsh(cx, cz, 4) * 40, z = cz * 80 + hsh(cx, cz, 5) * 40, len = 50 + hsh(cx, cz, 6) * 60;
      const x2 = x + (hsh(cx, cz, 7) - 0.5) * 14, z2 = z + len;
      if (H(x, z) < 6 || H(x2, z2) < H(x, z) + 8) continue;
      pushLine([[Math.round(x), Math.round(z)], [Math.round(x2), Math.round(z2)]], 'steps', 'Escalera');
    }
  // un ascensor por cerro (entre quebradas)
  for (let k = Math.floor((R[0] - 200) / 420); k <= Math.ceil((R[2] + 200) / 420); k++) {
    const fx = k * 420 + 50; let fz0 = -150; while (H(fx, fz0) < 7 && fz0 < 400) fz0 += 2;
    let fz1 = fz0; while (H(fx, fz1) < 50 && fz1 < 600) fz1 += 2;
    const mx = fx - 3, mz = (fz0 + fz1) / 2;
    if (near(mx, mz, 0) && fz1 - fz0 > 20) funiculars.push({ pts: [[fx, fz0], [fx - 6, fz1]], name: 'Ascensor ' + (k + 10) });
    if (near(fx, fz1 + 20)) {
      roads.push({ pts: [[fx - 70, fz1 + 4], [fx + 90, fz1 + 2]], kind: 'pedestrian', name: 'Paseo mirador' });
      areas.push({ pts: [[fx - 30, fz1 + 10], [fx + 10, fz1 + 10], [fx + 10, fz1 + 40], [fx - 30, fz1 + 40]], kind: 'verde' });
      for (let t = 0; t < 12; t++) { const x = fx - 28 + hsh(k, t, 8) * 36, z = fz1 + 12 + hsh(k, t, 9) * 26; if (inR(R, x, z)) trees.push([Math.round(x), Math.round(z)]); }
    }
  }
  // casas a lo largo de las calles; solo las que caben enteras en el chunk (sin duplicados entre chunks)
  const occ = new Set(), key = (x, z) => Math.floor(x / 4) + ',' + Math.floor(z / 4);
  const segs = [];
  for (const r of roads) for (let i = 1; i < r.pts.length; i++) segs.push([r.pts[i - 1], r.pts[i], r.kind === 'steps' ? 2 : 5]);
  const nearRoad = (x, z) => segs.some(([a, b, w]) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / L)); return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < w + 0.8; });
  for (const r of roads) {
    if (r.kind === 'steps' || r.kind === 'pedestrian') continue;
    for (let i = 1; i < r.pts.length; i++) {
      const [ax, az] = r.pts[i - 1], [bx, bz] = r.pts[i], L = Math.hypot(bx - ax, bz - az); if (L < 4) continue;
      const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
      let n = 0;
      for (let t = 2; t < L - 4; t += 8 + hsh(ax, az, n) * 3, n++) for (const side of [1, -1]) {
        const rv = (q) => hsh(ax, az, bx, bz, n, side, q);
        if (rv(0) < 0.15) continue;
        const w = 6 + rv(1) * 4, d = 7 + rv(2) * 6, off = 6 + rv(3) * 1.5;
        const cx = ax + ux * (t + w / 2) + nx * side * (off + d / 2), cz = az + uz * (t + w / 2) + nz * side * (off + d / 2);
        const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([a, b]) => [cx + ux * a + nx * side * b, cz + uz * a + nz * side * b]);
        if (!corners.every(([x, z]) => x > R[0] + 1 && x < R[2] - 1 && z > R[1] + 1 && z < R[3] - 1)) continue;
        if (H(cx, cz) < 1.5) continue;
        const cells = []; let bad = false;
        for (let a = -w / 2; a <= w / 2 && !bad; a += 2) for (let b = -d / 2; b <= d / 2; b += 2) {
          const px = cx + ux * a + nx * side * b, pz = cz + uz * a + nz * side * b, k = key(px, pz);
          if (occ.has(k) || nearRoad(px, pz)) { bad = true; break; } cells.push(k);
        }
        if (bad) continue;
        cells.forEach(k => occ.add(k));
        const flat = H(cx, cz) < 12;
        corners.push(corners[0].slice());
        buildings.push({ pts: corners.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]), h: null, lv: flat ? 3 + Math.floor(rv(4) * 5) : 2 + Math.floor(rv(5) * 2.2), col: null, roof: null, name: '' });
      }
    }
  }
  return { format: 'nextco-tile', tx, tz, grid: { cols, rows: cols, cell: TILE_CELL, x0: R[0], z0: R[1], h: packHeights(h) }, buildings, roads, areas, trees, funiculars };
}
