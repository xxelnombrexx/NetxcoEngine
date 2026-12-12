// Pinceles del editor de mundos: curvas de caída, operaciones de esculpido y materiales para pintar.
export const SCULPT_TOOLS = {
  subir: { name: 'Subir', icon: '⬆', hold: true },
  bajar: { name: 'Bajar', icon: '⬇', hold: true },
  suavizar: { name: 'Suavizar', icon: '〰' },
  aplanar: { name: 'Aplanar', icon: '▭' },
  nivelar: { name: 'Nivelar a altura', icon: '⊟' },
  ruido: { name: 'Ruido', icon: '⁂', hold: true },
  terrazas: { name: 'Terrazas', icon: '☰' },
  pellizcar: { name: 'Afilar crestas', icon: '⋀' },
};
export const FALLOFFS = {
  suave: { name: 'Suave', f: (t) => { const u = 1 - t * t; return u * u * u; } },
  lineal: { name: 'Lineal', f: (t) => 1 - t },
  esfera: { name: 'Esfera', f: (t) => Math.sqrt(Math.max(0, 1 - t * t)) },
  punta: { name: 'Punta', f: (t) => (1 - t) ** 3 },
  constante: { name: 'Constante', f: (t) => (t < 0.92 ? 1 : (1 - t) / 0.08) },
};

// ruido de valor suave (para el pincel de ruido: patrón estable aunque pases varias veces)
const hh = (x, z) => { const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return n - Math.floor(n); };
export function vnoise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), fx = x - i, fz = z - j, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hh(i, j), b = hh(i + 1, j), c = hh(i, j + 1), d = hh(i + 1, j + 1);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

// ---------- materiales para pintar el suelo (mosaicos de 32 px ≈ 2 m) ----------
const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647);
function tile(paint) { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); paint(x, rng(7)); return c; }
const noiseFill = (x, r, base, amp, size = 1) => {
  for (let j = 0; j < 32; j += size) for (let i = 0; i < 32; i += size) {
    const v = (r() - 0.5) * amp; x.fillStyle = `rgb(${base[0] + v | 0},${base[1] + v | 0},${base[2] + v | 0})`; x.fillRect(i, j, size, size);
  }
};
export const PAINT_MATERIALS = {
  pasto: { name: 'Pasto', paint: (x, r) => { noiseFill(x, r, [92, 124, 62], 30); for (let k = 0; k < 40; k++) { x.fillStyle = r() < 0.5 ? '#6f9a45' : '#4c7034'; x.fillRect(r() * 32 | 0, r() * 32 | 0, 1, 2); } } },
  pastoseco: { name: 'Pasto seco', paint: (x, r) => { noiseFill(x, r, [138, 128, 78], 30); for (let k = 0; k < 30; k++) { x.fillStyle = '#a89a5a'; x.fillRect(r() * 32 | 0, r() * 32 | 0, 1, 2); } } },
  tierra: { name: 'Tierra', paint: (x, r) => { noiseFill(x, r, [124, 96, 70], 34, 2); for (let k = 0; k < 14; k++) { x.fillStyle = '#8f7a62'; x.fillRect(r() * 32 | 0, r() * 32 | 0, 2, 1); } } },
  roca: { name: 'Roca', paint: (x, r) => { noiseFill(x, r, [112, 106, 100], 26, 2); x.strokeStyle = 'rgba(40,36,34,.6)'; for (let k = 0; k < 5; k++) { x.beginPath(); x.moveTo(r() * 32, r() * 32); x.lineTo(r() * 32, r() * 32); x.stroke(); } } },
  arena: { name: 'Arena', paint: (x, r) => noiseFill(x, r, [192, 176, 136], 18) },
  adoquin: { name: 'Adoquín', paint: (x, r) => { x.fillStyle = '#5c5650'; x.fillRect(0, 0, 32, 32); for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = 120 + (r() - 0.5) * 30 | 0; x.fillStyle = `rgb(${v},${v - 6},${v - 12})`; x.fillRect(i * 8 + (j % 2) * 4 + 1, j * 8 + 1, 6, 6); } } },
  asfalto: { name: 'Asfalto', paint: (x, r) => noiseFill(x, r, [70, 70, 74], 16) },
  cemento: { name: 'Cemento', paint: (x, r) => { noiseFill(x, r, [160, 156, 148], 14); x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(0, 0, 32, 1); x.fillRect(0, 0, 1, 32); } },
  baldosa: { name: 'Baldosa', paint: (x) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { x.fillStyle = (i + j) % 2 ? '#e8e2d4' : '#2c2c30'; x.fillRect(i * 8, j * 8, 8, 8); } } },
  musgo: { name: 'Musgo', paint: (x, r) => noiseFill(x, r, [70, 98, 52], 40, 2) },
  nieve: { name: 'Nieve', paint: (x, r) => noiseFill(x, r, [234, 238, 244], 12) },
  barro: { name: 'Barro', paint: (x, r) => { noiseFill(x, r, [86, 68, 52], 24, 2); x.fillStyle = 'rgba(40,60,70,.35)'; x.fillRect(r() * 20 | 0, r() * 20 | 0, 10, 6); } },
};
const _tiles = new Map(), _urls = new Map();
export function materialTile(key) { if (!_tiles.has(key)) _tiles.set(key, tile(PAINT_MATERIALS[key]?.paint || PAINT_MATERIALS.pasto.paint)); return _tiles.get(key); }
export function materialURL(key) { if (!_urls.has(key)) _urls.set(key, materialTile(key).toDataURL()); return _urls.get(key); }

/**
 * Aplica un toque de esculpido a un campo de alturas.
 * hf: { cols, rows, cell, x0, z0, h } en coordenadas locales; getH(x,z) lee alturas (puede cruzar chunks).
 * Devuelve el rectángulo local tocado [x0,z0,x1,z1] o null.
 */
export function sculptDab(hf, getH, x, z, S, record) {
  const r = S.radius, c = hf.cell, i0 = Math.max(0, Math.floor((x - r - hf.x0) / c)), i1 = Math.min(hf.cols - 1, Math.ceil((x + r - hf.x0) / c));
  const j0 = Math.max(0, Math.floor((z - r - hf.z0) / c)), j1 = Math.min(hf.rows - 1, Math.ceil((z + r - hf.z0) / c));
  if (i0 > i1 || j0 > j1) return null;
  const fall = (FALLOFFS[S.falloff] || FALLOFFS.suave).f, st = S.strength, tool = S.tool;
  const upd = [];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const px = hf.x0 + i * c, pz = hf.z0 + j * c, dd = Math.hypot(px - x, pz - z) / r;
    if (dd >= 1) continue;
    const k = j * hf.cols + i, h = hf.h[k], w = fall(dd) * st;
    let nh = h;
    switch (tool) {
      case 'subir': nh = h + w * Math.max(0.05, r * 0.035); break;
      case 'bajar': nh = h - w * Math.max(0.05, r * 0.035); break;
      case 'ruido': nh = h + (vnoise(px * 0.35, pz * 0.35) - 0.5) * w * Math.max(0.1, r * 0.05); break;
      case 'suavizar': { const e = Math.max(c, r * 0.12); const avg = (getH(px - e, pz) + getH(px + e, pz) + getH(px, pz - e) + getH(px, pz + e)) / 4; nh = h + (avg - h) * Math.min(1, w * 0.6); break; }
      case 'aplanar': nh = h + (S.flatH - h) * Math.min(1, w * 0.35); break;
      case 'nivelar': nh = h + (S.levelH - h) * Math.min(1, w * 0.35); break;
      case 'terrazas': { const s = Math.max(0.25, S.terraceH); const t = Math.round(h / s) * s; nh = h + (t - h) * Math.min(1, w * 0.4); break; }
      case 'pellizcar': { const e = Math.max(c, r * 0.15); const avg = (getH(px - e, pz) + getH(px + e, pz) + getH(px, pz - e) + getH(px, pz + e)) / 4; nh = h + (h - avg) * Math.min(1, w * 0.5); break; }
    }
    if (nh !== h) upd.push(k, nh);
  }
  for (let n = 0; n < upd.length; n += 2) { const k = upd[n]; if (record && !record.has(k)) record.set(k, hf.h[k]); hf.h[k] = upd[n + 1]; }
  return upd.length ? [hf.x0 + i0 * c, hf.z0 + j0 * c, hf.x0 + i1 * c, hf.z0 + j1 * c] : null;
}

// toque de pintura en un lienzo: P = { canvas, ctx, ppm, x0, z0, orig, tex }
const _brush = document.createElement('canvas');
export function paintDab(P, x, z, S, patches) {
  const ppm = P.ppm, cx = (x - P.x0) * ppm, cz = (z - P.z0) * ppm, rp = Math.max(1.5, S.radius * ppm);
  const bx = Math.floor(cx - rp), bz = Math.floor(cz - rp), size = Math.ceil(rp * 2) + 2;
  if (bx + size < 0 || bz + size < 0 || bx > P.canvas.width || bz > P.canvas.height) return false;
  if (patches) {   // guardar lo que había (deshacer)
    const sx = Math.max(0, bx), sz = Math.max(0, bz), w = Math.min(P.canvas.width, bx + size) - sx, h = Math.min(P.canvas.height, bz + size) - sz;
    if (w > 0 && h > 0) patches.push({ x: sx, y: sz, img: P.ctx.getImageData(sx, sz, w, h) });
  }
  _brush.width = _brush.height = size;
  const b = _brush.getContext('2d');
  b.globalCompositeOperation = 'source-over'; b.clearRect(0, 0, size, size);
  if (S.tool === 'borrar' && P.orig) b.drawImage(P.orig, -bx, -bz);
  else if (S.tool === 'color') { b.fillStyle = S.color; b.fillRect(0, 0, size, size); }
  else {
    const pat = b.createPattern(materialTile(S.mat), 'repeat'), sc = (2 * ppm * (S.scale || 1)) / 32;
    pat.setTransform(new DOMMatrix().translateSelf(-bx, -bz).scaleSelf(sc, sc));
    b.fillStyle = pat; b.fillRect(0, 0, size, size);
  }
  const hard = Math.min(0.98, Math.max(0, S.hardness ?? 0.5));
  const g = b.createRadialGradient(cx - bx, cz - bz, rp * hard, cx - bx, cz - bz, rp);
  g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  b.globalCompositeOperation = 'destination-in'; b.fillStyle = g; b.fillRect(0, 0, size, size);
  P.ctx.save(); P.ctx.globalAlpha = Math.min(1, S.opacity ?? 0.6); P.ctx.drawImage(_brush, bx, bz); P.ctx.restore();
  return true;
}
