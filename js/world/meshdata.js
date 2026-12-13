// Mallas editables: datos { v: [x,y,z, …], f: [[i,j,k,(l…)], …] } en coordenadas locales del objeto.
// Operaciones de edición de malla (extruir, inset, subdividir, unir, rellenar, borrar, voltear)
// y generadores de arquitectura (paredes con vanos, losas, escaleras, columnas, arcos, techos, barandas, habitaciones).
import * as THREE from 'three';


// ---------- utilidades ----------
export const V = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
export function addV(m, x, y, z) { m.v.push(x, y, z); return m.v.length / 3 - 1; }
export function faceNormal(m, f) {   // método de Newell (sirve para polígonos)
  let nx = 0, ny = 0, nz = 0;
  for (let i = 0; i < f.length; i++) {
    const a = V(m, f[i]), b = V(m, f[(i + 1) % f.length]);
    nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
  }
  const l = Math.hypot(nx, ny, nz) || 1; return [nx / l, ny / l, nz / l];
}
export function faceCenter(m, f) { let x = 0, y = 0, z = 0; for (const i of f) { x += m.v[i * 3]; y += m.v[i * 3 + 1]; z += m.v[i * 3 + 2]; } return [x / f.length, y / f.length, z / f.length]; }
const ekey = (a, b) => a < b ? a + '_' + b : b + '_' + a;
export function edges(m) { const s = new Map(); for (const f of m.f) for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; s.set(ekey(a, b), [Math.min(a, b), Math.max(a, b)]); } return [...s.values()]; }
function orientOutward(m, faces, center) {
  for (const f of faces) { const n = faceNormal(m, f), c = faceCenter(m, f); if (n[0] * (c[0] - center[0]) + n[1] * (c[1] - center[1]) + n[2] * (c[2] - center[2]) < 0) f.reverse(); }
}
// quita vértices sin uso y caras degeneradas
export function compact(m) {
  m.f = m.f.map(f => f.filter((v, i) => v !== f[(i + 1) % f.length])).filter(f => f.length >= 3 && new Set(f).size === f.length);
  const used = new Map(), nv = [];
  for (const f of m.f) for (let i = 0; i < f.length; i++) { if (!used.has(f[i])) { used.set(f[i], nv.length / 3); nv.push(...V(m, f[i])); } f[i] = used.get(f[i]); }
  m.v = nv; return used;
}

// ---------- geometría para dibujar (caras planas, UV proyectadas en caja: 1 repetición cada 2 m) ----------
export function meshGeometry(m, tile = 1) {
  const pos = [], nor = [], uv = [], triFace = [], s = 0.5 * tile;
  m.f.forEach((f, fi) => {
    if (f.length < 3) return;
    const n = faceNormal(m, f), ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    const proj = (p) => ay >= ax && ay >= az ? [p[0] * s, p[2] * s] : ax >= az ? [p[2] * s, p[1] * s] : [p[0] * s, p[1] * s];
    // triangulación: en abanico si es convexa; si no, con earcut sobre el plano de la cara
    let tris;
    if (f.length === 3) tris = [[0, 1, 2]];
    else {
      const pts2 = f.map(i => { const p = V(m, i); return ay >= ax && ay >= az ? new THREE.Vector2(p[0], p[2]) : ax >= az ? new THREE.Vector2(p[2], p[1]) : new THREE.Vector2(p[0], p[1]); });
      try { tris = THREE.ShapeUtils.triangulateShape(pts2, []); } catch { tris = []; }
      if (!tris.length) { tris = []; for (let i = 1; i < f.length - 1; i++) tris.push([0, i, i + 1]); }
    }
    for (const t of tris) {
      let [a, b, c] = t.map(k => V(m, f[k]));
      const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cx * n[0] + cy * n[1] + cz * n[2] < 0) [b, c] = [c, b];
      for (const p of [a, b, c]) { pos.push(...p); nor.push(...n); uv.push(...proj(p)); }
      triFace.push(fi);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeBoundingSphere(); g.computeBoundingBox();
  g.userData.triFace = triFace;
  return g;
}

// ---------- convertir una geometría de three (primitivas del motor) en malla editable ----------
export function fromGeometry(geo) {
  const g = geo.index ? geo : geo, P = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : P.count;
  const m = { v: [], f: [] }, map = new Map(), weld = (i) => {
    const x = Math.round(P.getX(i) * 1e4) / 1e4, y = Math.round(P.getY(i) * 1e4) / 1e4, z = Math.round(P.getZ(i) * 1e4) / 1e4, k = x + ',' + y + ',' + z;
    if (!map.has(k)) map.set(k, addV(m, x, y, z)); return map.get(k);
  };
  const tris = [];
  for (let t = 0; t < n; t += 3) { const a = weld(idx ? idx[t] : t), b = weld(idx ? idx[t + 1] : t + 1), c = weld(idx ? idx[t + 2] : t + 2); if (a !== b && b !== c && a !== c) tris.push([a, b, c]); }
  // unir pares de triángulos coplanares que comparten arista → cuadriláteros
  const byEdge = new Map(); tris.forEach((t, ti) => { for (let i = 0; i < 3; i++) { const k = ekey(t[i], t[(i + 1) % 3]); (byEdge.get(k) || byEdge.set(k, []).get(k)).push(ti); } });
  const used = new Uint8Array(tris.length);
  tris.forEach((t, ti) => {
    if (used[ti]) return;
    const nt = faceNormal(m, t);
    for (let i = 0; i < 3 && !used[ti]; i++) {
      const a = t[i], b = t[(i + 1) % 3];
      for (const oj of byEdge.get(ekey(a, b)) || []) {
        if (oj === ti || used[oj]) continue;
        const o = tris[oj], no = faceNormal(m, o);
        if (nt[0] * no[0] + nt[1] * no[1] + nt[2] * no[2] < 0.9995) continue;
        const d = o.find(v => v !== a && v !== b);
        const quad = [t[i], d, t[(i + 1) % 3], t[(i + 2) % 3]];   // a, d, b, c
        // el cuadrilátero debe conservar la misma orientación
        const nq = faceNormal(m, quad); if (nq[0] * nt[0] + nq[1] * nt[1] + nq[2] * nt[2] < 0.99) continue;
        m.f.push(quad); used[ti] = used[oj] = 1; break;
      }
    }
    if (!used[ti]) { m.f.push(t.slice()); used[ti] = 1; }
  });
  return m;
}

// ---------- operaciones (selección: Set de índices de vértice, de cara o de aristas "a_b") ----------
export function facesFromSel(m, mode, sel) {
  if (mode === 'cara') return [...sel];
  const vs = mode === 'arista' ? new Set([...sel].flatMap(k => k.split('_').map(Number))) : sel;
  return m.f.map((f, i) => f.every(v => vs.has(v)) ? i : -1).filter(i => i >= 0);
}
export function vertsFromSel(m, mode, sel) {
  if (mode === 'vertice') return [...sel];
  if (mode === 'arista') return [...new Set([...sel].flatMap(k => k.split('_').map(Number)))];
  return [...new Set([...sel].flatMap(fi => m.f[fi] || []))];
}
// extruir caras: duplica sus vértices, crea los lados y empuja por la normal media
export function extrude(m, faceIdx, dist = 0.5) {
  if (!faceIdx.length) return [];
  const fset = new Set(faceIdx), cnt = new Map();
  for (const fi of faceIdx) { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); cnt.set(k, (cnt.get(k) || 0) + 1); } }
  const dup = new Map(); let nx = 0, ny = 0, nz = 0;
  for (const fi of faceIdx) { const n = faceNormal(m, m.f[fi]); nx += n[0]; ny += n[1]; nz += n[2]; }
  const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
  const nd = (i) => { if (!dup.has(i)) { const p = V(m, i); dup.set(i, addV(m, p[0] + nx * dist, p[1] + ny * dist, p[2] + nz * dist)); } return dup.get(i); };
  for (const fi of faceIdx) {
    const f = m.f[fi];
    for (let i = 0; i < f.length; i++) {
      const a = f[i], b = f[(i + 1) % f.length];
      if (cnt.get(ekey(a, b)) === 1) m.f.push([a, b, nd(b), nd(a)]);   // borde → lado nuevo
    }
    m.f[fi] = f.map(nd);
  }
  void fset;
  return faceIdx;
}
export function inset(m, faceIdx, k = 0.25) {
  const out = [];
  for (const fi of faceIdx) {
    const f = m.f[fi], c = faceCenter(m, f);
    const inner = f.map(i => { const p = V(m, i); return addV(m, p[0] + (c[0] - p[0]) * k, p[1] + (c[1] - p[1]) * k, p[2] + (c[2] - p[2]) * k); });
    for (let i = 0; i < f.length; i++) m.f.push([f[i], f[(i + 1) % f.length], inner[(i + 1) % f.length], inner[i]]);
    m.f[fi] = inner; out.push(fi);
  }
  return out;
}
export function subdivide(m, faceIdx) {
  const mid = new Map(), mp = (a, b) => { const k = ekey(a, b); if (!mid.has(k)) { const p = V(m, a), q = V(m, b); mid.set(k, addV(m, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)); } return mid.get(k); };
  const newF = [];
  const set = new Set(faceIdx);
  m.f.forEach((f, fi) => {
    if (!set.has(fi)) { newF.push(f); return; }
    const c = faceCenter(m, f), ci = addV(m, ...c);
    if (f.length === 3) { const [a, b, d] = f, ab = mp(a, b), bd = mp(b, d), da = mp(d, a); newF.push([a, ab, da], [ab, b, bd], [da, bd, d], [ab, bd, da]); return; }
    for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], p = f[(i + f.length - 1) % f.length]; newF.push([a, mp(a, b), ci, mp(p, a)]); }
  });
  m.f = newF;
}
export function removeFaces(m, faceIdx) { const s = new Set(faceIdx); m.f = m.f.filter((_, i) => !s.has(i)); compact(m); }
export function removeVerts(m, verts) { const s = new Set(verts); m.f = m.f.filter(f => !f.some(v => s.has(v))); compact(m); }
export function mergeVerts(m, verts) {
  if (verts.length < 2) return;
  let x = 0, y = 0, z = 0; for (const i of verts) { const p = V(m, i); x += p[0]; y += p[1]; z += p[2]; }
  const t = verts[0], s = new Set(verts); m.v[t * 3] = x / verts.length; m.v[t * 3 + 1] = y / verts.length; m.v[t * 3 + 2] = z / verts.length;
  m.f = m.f.map(f => f.map(v => s.has(v) ? t : v)); compact(m);
}
export function fill(m, verts) {
  if (verts.length < 3) return false;
  // ordena alrededor del centro para formar un polígono sin cruces
  const c = [0, 0, 0]; verts.forEach(i => { const p = V(m, i); c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }); c.forEach((_, k) => { c[k] /= verts.length; });
  const tmp = { v: m.v, f: [] }, n = faceNormal(tmp, verts);
  const ref = V(m, verts[0]), ux = [ref[0] - c[0], ref[1] - c[1], ref[2] - c[2]], ul = Math.hypot(...ux) || 1; ux.forEach((_, k) => { ux[k] /= ul; });
  const uy = [n[1] * ux[2] - n[2] * ux[1], n[2] * ux[0] - n[0] * ux[2], n[0] * ux[1] - n[1] * ux[0]];
  const sorted = verts.slice().sort((a, b) => { const p = V(m, a), q = V(m, b), d1 = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], d2 = [q[0] - c[0], q[1] - c[1], q[2] - c[2]]; return Math.atan2(d1[0] * uy[0] + d1[1] * uy[1] + d1[2] * uy[2], d1[0] * ux[0] + d1[1] * ux[1] + d1[2] * ux[2]) - Math.atan2(d2[0] * uy[0] + d2[1] * uy[1] + d2[2] * uy[2], d2[0] * ux[0] + d2[1] * ux[1] + d2[2] * ux[2]); });
  m.f.push(sorted); return true;
}
export function flip(m, faceIdx) { for (const fi of faceIdx) m.f[fi].reverse(); }
export function duplicateFaces(m, faceIdx) {
  const map = new Map(), out = [];
  for (const fi of faceIdx) { m.f.push(m.f[fi].map(i => { if (!map.has(i)) map.set(i, addV(m, ...V(m, i))); return map.get(i); })); out.push(m.f.length - 1); }
  return out;
}

// ---------- colisiones para el modo juego: cajas por cara (las caras diagonales se trocean) ----------
export function meshColliders(g, mesh) {
  g.updateWorldMatrix(true, false);
  const M = g.matrixWorld, out = [], v = new THREE.Vector3();
  const W = (i) => v.set(mesh.v[i * 3], mesh.v[i * 3 + 1], mesh.v[i * 3 + 2]).applyMatrix4(M).clone();
  for (const f of mesh.f) {
    if (out.length > 400) break;
    const pts = f.map(W);
    const n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize();
    const box = new THREE.Box3().setFromPoints(pts), sz = box.getSize(new THREE.Vector3());
    const aligned = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) > 0.995;
    if (aligned || Math.max(sz.x, sz.z) < 0.8) { out.push(box.expandByScalar(0.06)); continue; }
    // cara inclinada o diagonal: trozos de ~0,6 m a lo largo de su eje horizontal más largo
    const steps = Math.min(40, Math.ceil(Math.max(sz.x, sz.z) / 0.6));
    const a = pts[0], fx = sz.x >= sz.z;
    for (let s = 0; s < steps; s++) {
      const t0 = s / steps, t1 = (s + 1) / steps, sub = new THREE.Box3();
      for (const p of pts) void p;
      // recorta la cara a la franja [t0,t1] por x o por z
      const lo = fx ? box.min.x + sz.x * t0 : box.min.z + sz.z * t0, hi = fx ? box.min.x + sz.x * t1 : box.min.z + sz.z * t1;
      const inside = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length], pv = fx ? p.x : p.z, qv = fx ? q.x : q.z;
        if (pv >= lo - 1e-6 && pv <= hi + 1e-6) inside.push(p);
        for (const cut of [lo, hi]) if ((pv - cut) * (qv - cut) < 0) inside.push(p.clone().lerp(q, (cut - pv) / (qv - pv)));
      }
      if (inside.length) { sub.setFromPoints(inside); out.push(sub.expandByScalar(0.08)); }
    }
    void a;
  }
  return out;
}

// ======================================================================
// Generadores de arquitectura (todas en metros, apoyadas en y = 0)
export function addBox(m, x0, y0, z0, x1, y1, z1) {
  const b = m.v.length / 3;
  for (const [x, y, z] of [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]) m.v.push(x, y, z);
  const F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]].map(f => f.map(i => i + b));
  orientOutward(m, F, [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2]); m.f.push(...F);
}
// caja definida por 8 esquinas (para piezas giradas: paredes por puntos, dovelas de arco)
function addHex(m, c) {
  const b = m.v.length / 3; for (const p of c) m.v.push(...p);
  const F = [[0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7], [1, 5, 6, 2], [3, 2, 6, 7], [4, 5, 1, 0]].map(f => f.map(i => i + b));
  const ctr = c.reduce((a, p) => [a[0] + p[0] / 8, a[1] + p[1] / 8, a[2] + p[2] / 8], [0, 0, 0]);
  orientOutward(m, F, ctr); m.f.push(...F);
}
export const ARCH = {
  pared: {
    name: 'Pared', icon: '▮', params: { largo: 4, alto: 2.8, grosor: 0.2, vano: 'ninguno', anchoVano: 1, altoVano: 2.1, antepecho: 0.9 },
    build: (p) => {
      const m = { v: [], f: [] }, L = p.largo, H = p.alto, t = p.grosor / 2, x0 = -L / 2;
      if (p.vano === 'ninguno') { addBox(m, x0, 0, -t, L / 2, H, t); return m; }
      const w = Math.min(p.anchoVano, L - 0.2), ox = 0, sill = p.vano === 'puerta' ? 0 : p.antepecho, top = Math.min(H - 0.05, sill + p.altoVano);
      addBox(m, x0, 0, -t, ox - w / 2, H, t); addBox(m, ox + w / 2, 0, -t, L / 2, H, t);
      if (sill > 0) addBox(m, ox - w / 2, 0, -t, ox + w / 2, sill, t);
      addBox(m, ox - w / 2, top, -t, ox + w / 2, H, t);
      return m;
    },
  },
  losa: { name: 'Piso / losa', icon: '▬', params: { ancho: 4, largo: 4, grosor: 0.2 }, build: (p) => { const m = { v: [], f: [] }; addBox(m, -p.ancho / 2, 0, -p.largo / 2, p.ancho / 2, p.grosor, p.largo / 2); return m; } },
  escalera: {
    name: 'Escalera', icon: '▤', params: { ancho: 1.2, alto: 2.8, peldanos: 16, largo: 4.2 },
    build: (p) => { const m = { v: [], f: [] }, n = Math.max(2, Math.round(p.peldanos)), rise = p.alto / n, run = p.largo / n; for (let i = 0; i < n; i++) addBox(m, -p.ancho / 2, 0, i * run - p.largo / 2, p.ancho / 2, (i + 1) * rise, (i + 1) * run - p.largo / 2); return m; },
  },
  columna: {
    name: 'Columna', icon: '▯', params: { radio: 0.25, alto: 3, lados: 8, basa: true },
    build: (p) => {
      const m = { v: [], f: [] }, n = Math.max(3, Math.round(p.lados)), r = p.radio, H = p.alto;
      if (p.basa) { addBox(m, -r * 1.4, 0, -r * 1.4, r * 1.4, 0.2, r * 1.4); addBox(m, -r * 1.4, H - 0.2, -r * 1.4, r * 1.4, H, r * 1.4); }
      const y0 = p.basa ? 0.2 : 0, y1 = p.basa ? H - 0.2 : H, b = m.v.length / 3;
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; addV(m, Math.cos(a) * r, y0, Math.sin(a) * r); addV(m, Math.cos(a) * r, y1, Math.sin(a) * r); }
      const F = [];
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([b + i * 2, b + j * 2, b + j * 2 + 1, b + i * 2 + 1]); }
      F.push([...Array(n)].map((_, i) => b + i * 2 + 1)); F.push([...Array(n)].map((_, i) => b + i * 2));
      orientOutward(m, F, [0, (y0 + y1) / 2, 0]); m.f.push(...F); return m;
    },
  },
  arco: {
    name: 'Arco', icon: '∩', params: { ancho: 2.4, alto: 3, grosor: 0.4, pilar: 0.4, tramos: 8 },
    build: (p) => {
      const m = { v: [], f: [] }, W = p.ancho, pw = p.pilar, t = p.grosor / 2, ro = W / 2, ri = ro - pw, hp = Math.max(0.5, p.alto - ro);
      addBox(m, -ro, 0, -t, -ri, hp, t); addBox(m, ri, 0, -t, ro, hp, t);
      const n = Math.max(3, Math.round(p.tramos));
      for (let k = 0; k < n; k++) {
        const a0 = Math.PI - (k / n) * Math.PI, a1 = Math.PI - ((k + 1) / n) * Math.PI;
        const P = (r, a, z) => [Math.cos(a) * r, hp + Math.sin(a) * r, z];
        addHex(m, [P(ri, a0, -t), P(ri, a1, -t), P(ro, a1, -t), P(ro, a0, -t), P(ri, a0, t), P(ri, a1, t), P(ro, a1, t), P(ro, a0, t)]);
      }
      return m;
    },
  },
  techo: {
    name: 'Techo a dos aguas', icon: '⌂', params: { ancho: 5, largo: 6, alto: 1.6, alero: 0.3 },
    build: (p) => {
      const m = { v: [], f: [] }, w = p.ancho / 2 + p.alero, l = p.largo / 2 + p.alero, H = p.alto;
      const a = addV(m, -w, 0, -l), b = addV(m, w, 0, -l), c = addV(m, w, 0, l), d = addV(m, -w, 0, l), r0 = addV(m, 0, H, -l), r1 = addV(m, 0, H, l);
      const F = [[a, r0, r1, d], [b, c, r1, r0], [a, b, r0], [c, d, r1], [a, d, c, b]];
      orientOutward(m, F, [0, H / 3, 0]); m.f.push(...F); return m;
    },
  },
  baranda: {
    name: 'Baranda', icon: '╫', params: { largo: 3, alto: 1, separacion: 0.15 },
    build: (p) => {
      const m = { v: [], f: [] }, L = p.largo, H = p.alto, s = Math.max(0.08, p.separacion);
      addBox(m, -L / 2, H - 0.06, -0.04, L / 2, H, 0.04); addBox(m, -L / 2, 0.08, -0.03, L / 2, 0.13, 0.03);
      for (let x = -L / 2; x <= L / 2 + 1e-6; x += s) addBox(m, x - 0.015, 0, -0.015, x + 0.015, H - 0.06, 0.015);
      return m;
    },
  },
  marco: {
    name: 'Marco de puerta/ventana', icon: '⊓', params: { ancho: 1, alto: 2.1, perfil: 0.08, fondo: 0.25, umbral: false },
    build: (p) => {
      const m = { v: [], f: [] }, w = p.ancho / 2, f = p.perfil, t = p.fondo / 2;
      addBox(m, -w - f, 0, -t, -w, p.alto + f, t); addBox(m, w, 0, -t, w + f, p.alto + f, t); addBox(m, -w, p.alto, -t, w, p.alto + f, t);
      if (p.umbral) addBox(m, -w, 0, -t, w, f, t);
      return m;
    },
  },
  habitacion: {
    name: 'Habitación', icon: '⌸', params: { ancho: 4, largo: 5, alto: 2.8, grosor: 0.2, puerta: true, ventana: true },
    build: (p) => {
      const m = { v: [], f: [] }, w = p.ancho / 2, l = p.largo / 2, H = p.alto, t = p.grosor;
      addBox(m, -w, 0, -l, w, 0.15, l);                                 // piso
      addBox(m, -w, 0, -l - t, w, H, -l);                               // fondo
      if (p.ventana) { addBox(m, -w - t, 0, -l - t, -w, H, -0.6); addBox(m, -w - t, 0, 0.6, -w, H, l + t); addBox(m, -w - t, 0, -0.6, -w, 0.9, 0.6); addBox(m, -w - t, 2.1, -0.6, -w, H, 0.6); }
      else addBox(m, -w - t, 0, -l - t, -w, H, l + t);                  // izquierda (con ventana)
      addBox(m, w, 0, -l - t, w + t, H, l + t);                         // derecha
      if (p.puerta) { addBox(m, -w, 0, l, -0.5, H, l + t); addBox(m, 0.5, 0, l, w, H, l + t); addBox(m, -0.5, 2.1, l, 0.5, H, l + t); }
      else addBox(m, -w, 0, l, w, H, l + t);
      return m;
    },
  },
};
// paredes a lo largo de una polilínea (puntos en coordenadas locales [x,z]); prolonga medio grosor en las uniones
export function wallPath(points, alto = 2.8, grosor = 0.2, closed = false) {
  const m = { v: [], f: [] }, t = grosor / 2, pts = closed ? [...points, points[0]] : points;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue;
    const ux = (bx - ax) / L, uz = (bz - az) / L, nx = -uz, nz = ux;
    const ex0 = (i > 0 || closed) ? t : 0, ex1 = (i < pts.length - 2 || closed) ? t : 0;
    const sx = ax - ux * ex0, sz = az - uz * ex0, fx = bx + ux * ex1, fz = bz + uz * ex1;
    const c = (x, z, y, s) => [x + nx * t * s, y, z + nz * t * s];
    addHex(m, [c(sx, sz, 0, -1), c(fx, fz, 0, -1), c(fx, fz, alto, -1), c(sx, sz, alto, -1), c(sx, sz, 0, 1), c(fx, fz, 0, 1), c(fx, fz, alto, 1), c(sx, sz, alto, 1)]);
  }
  return m;
}

// cubo de 1 m apoyado en el suelo (malla nueva)
export const MESH_DEFAULT = (() => { const m = { v: [], f: [] }; addBox(m, -0.5, 0, -0.5, 0.5, 1, 0.5); return m; })();

// ======================================================================
// v2.7 · herramientas de modelado: bucles, anillos, corte en bucle, suavizar, espejo
// ======================================================================
export const edgeKey = (a, b) => ekey(a, b);
/** caras que contienen la arista a-b */
function facesOfEdge(m, a, b) {
  const out = [];
  m.f.forEach((f, fi) => { for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length]; if ((p === a && q === b) || (p === b && q === a)) { out.push(fi); break; } } });
  return out;
}
/** en un cuadrilátero, la arista opuesta a a-b */
function opposite(f, a, b) {
  if (f.length !== 4) return null;
  const i = f.findIndex((v, k) => (v === a && f[(k + 1) % 4] === b) || (v === b && f[(k + 1) % 4] === a));
  if (i < 0) return null;
  return [f[(i + 2) % 4], f[(i + 3) % 4]];
}
/**
 * Anillo de aristas desde a-b (las aristas "paralelas" a través de cuadriláteros).
 * Devuelve { edges: [[u,v]…], faces: [índices de caras atravesadas], closed }
 */
export function edgeRing(m, a, b) {
  const edges = [[a, b]], faces = [], seen = new Set([ekey(a, b)]), usedF = new Set();
  let closed = false;
  for (const dir of [0, 1]) {
    let [u, v] = [a, b], fromFace = null, first = true;
    for (let guard = 0; guard < 10000; guard++) {
      const fs = facesOfEdge(m, u, v).filter(fi => fi !== fromFace && !usedF.has(fi));
      if (!fs.length) break;
      const fi = first ? fs[Math.min(dir, fs.length - 1)] : fs[0];
      if (first && dir === 1 && fs.length < 2) break;
      first = false;
      const op = opposite(m.f[fi], u, v); if (!op) break;
      usedF.add(fi); faces.push(fi);
      const k = ekey(op[0], op[1]);
      if (seen.has(k)) { closed = true; break; }
      seen.add(k); if (dir === 0) edges.push(op); else edges.unshift(op);
      fromFace = fi; [u, v] = op;
    }
    if (closed) break;
  }
  return { edges, faces, closed };
}
/**
 * Corte en bucle: agrega `cuts` cortes a lo largo del anillo que pasa por la arista a-b.
 * Devuelve las aristas nuevas (claves "i_j") para dejarlas seleccionadas.
 */
export function loopCut(m, a, b, cuts = 1) {
  const ring = edgeRing(m, a, b);
  if (!ring.faces.length) return [];
  const ringSet = new Set(ring.edges.map(([u, v]) => ekey(u, v)));
  const pts = new Map();   // clave de arista → índices de los vértices nuevos (de min a max)
  const pointsOn = (u, v) => {
    const k = ekey(u, v);
    if (!pts.has(k)) {
      const lo = Math.min(u, v), hi = Math.max(u, v), A = V(m, lo), B = V(m, hi), list = [];
      for (let c = 1; c <= cuts; c++) { const t = c / (cuts + 1); list.push(addV(m, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t)); }
      pts.set(k, list);
    }
    const list = pts.get(k); return u < v ? list : [...list].reverse();   // ordenados de u a v
  };
  const ringFaces = new Set(ring.faces), newFaces = [], newEdges = [];
  m.f.forEach((f, fi) => {
    if (ringFaces.has(fi)) {
      // cuadrilátero p0 p1 p2 p3 con aristas del anillo p0-p1 y p2-p3
      let i = 0; while (i < 4 && !ringSet.has(ekey(f[i], f[(i + 1) % 4]))) i++;
      const p0 = f[i], p1 = f[(i + 1) % 4], p2 = f[(i + 2) % 4], p3 = f[(i + 3) % 4];
      const A = [p0, ...pointsOn(p0, p1), p1], B = [p3, ...pointsOn(p3, p2), p2];
      for (let k = 0; k <= cuts; k++) newFaces.push([A[k], A[k + 1], B[k + 1], B[k]]);
      for (let k = 1; k <= cuts; k++) newEdges.push(ekey(A[k], B[k]));
    } else {
      // otras caras que tocan el anillo: se les insertan los puntos para no dejar agujeros
      let touched = false; const out = [];
      for (let k = 0; k < f.length; k++) { const p = f[k], q = f[(k + 1) % f.length]; out.push(p); if (ringSet.has(ekey(p, q))) { out.push(...pointsOn(p, q)); touched = true; } }
      newFaces.push(touched ? out : f);
    }
  });
  m.f = newFaces;
  return newEdges;
}
/** bucle de aristas desde a-b (sigue la arista "de enfrente" en vértices con 4 aristas) */
export function edgeLoop(m, a, b) {
  const adj = new Map(); for (const [u, v] of edges(m)) { (adj.get(u) || adj.set(u, []).get(u)).push(v); (adj.get(v) || adj.set(v, []).get(v)).push(u); }
  const shareFace = (p, q, r) => m.f.some(f => f.includes(p) && f.includes(q) && f.includes(r));
  const out = [[a, b]], seen = new Set([ekey(a, b)]);
  for (const [s, e] of [[a, b], [b, a]]) {
    let prev = s, cur = e;
    for (let guard = 0; guard < 10000; guard++) {
      const n = adj.get(cur) || []; if (n.length !== 4) break;
      const next = n.filter(x => x !== prev && !shareFace(prev, cur, x));
      if (next.length !== 1) break;
      const k = ekey(cur, next[0]); if (seen.has(k)) break;
      seen.add(k); out.push([cur, next[0]]); prev = cur; cur = next[0];
    }
  }
  return out;
}
/** suaviza: acerca cada vértice al promedio de sus vecinos */
export function smoothVerts(m, verts, k = 0.5, iterations = 1) {
  const adj = new Map(); for (const [u, v] of edges(m)) { (adj.get(u) || adj.set(u, []).get(u)).push(v); (adj.get(v) || adj.set(v, []).get(v)).push(u); }
  for (let it = 0; it < iterations; it++) {
    const nv = m.v.slice();
    for (const i of verts) {
      const n = adj.get(i); if (!n?.length) continue;
      for (let c = 0; c < 3; c++) { let s = 0; for (const j of n) s += m.v[j * 3 + c]; nv[i * 3 + c] = m.v[i * 3 + c] + (s / n.length - m.v[i * 3 + c]) * k; }
    }
    m.v = nv;
  }
}
/** une los vértices que están a menos de `eps` (devuelve cuántos se unieron) */
export function mergeByDistance(m, eps = 0.001, only = null) {
  const n = m.v.length / 3, map = new Array(n).fill(-1), cells = new Map(), key = (x, y, z) => `${Math.round(x / eps)},${Math.round(y / eps)},${Math.round(z / eps)}`;
  const use = only ? new Set(only) : null; let merged = 0;
  for (let i = 0; i < n; i++) {
    if (use && !use.has(i)) { map[i] = i; continue; }
    const [x, y, z] = V(m, i), k = key(x, y, z);
    if (cells.has(k)) { map[i] = cells.get(k); merged++; } else { cells.set(k, i); map[i] = i; }
  }
  if (merged) { m.f = m.f.map(f => f.map(v => map[v])); compact(m); }
  return merged;
}
/** espejo en un eje local (0 = X, 1 = Y, 2 = Z): copia las caras reflejadas y une la costura */
export function mirror(m, axis = 0) {
  const n = m.v.length / 3, nf = m.f.length;
  for (let i = 0; i < n; i++) { const p = V(m, i); p[axis] = -p[axis]; m.v.push(...p); }
  for (let fi = 0; fi < nf; fi++) m.f.push(m.f[fi].map(v => v + n).reverse());
  // quita caras que quedaron en el plano del espejo duplicadas y une la costura
  mergeByDistance(m, 0.0005);
  const seen = new Set(); m.f = m.f.filter(f => { const k = [...f].sort((p, q) => p - q).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
  compact(m);
}
/** caras conectadas a las dadas (por vértices compartidos) */
export function linkedFaces(m, faceIdx) {
  const vf = new Map(); m.f.forEach((f, fi) => f.forEach(v => (vf.get(v) || vf.set(v, []).get(v)).push(fi)));
  const out = new Set(faceIdx), st = [...faceIdx];
  while (st.length) for (const v of m.f[st.pop()] || []) for (const g of vf.get(v) || []) if (!out.has(g)) { out.add(g); st.push(g); }
  return [...out];
}

// ======================================================================
// v2.8 · bisel de aristas y cuchillo (corte por plano)
// ======================================================================
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
/**
 * Bisel (chaflán) de las aristas dadas, con un segmento: cada arista se reemplaza por una cara
 * nueva de ancho ~2w y las esquinas donde se juntan varias aristas biseladas se tapan.
 * Devuelve los índices de las caras nuevas del bisel.
 */
export function bevelEdges(m, edgeKeys, w = 0.1) {
  const sel = new Set(edgeKeys.map(k => { const [a, b] = String(k).split('_').map(Number); return ekey(a, b); }));
  if (!sel.size) return [];
  const isB = (a, b) => sel.has(ekey(a, b));
  const bverts = new Set([...sel].flatMap(k => k.split('_').map(Number)));
  const slides = new Map(), cps = new Map();
  const slide = (v, x, create = true) => {   // punto sobre la arista v→x, a distancia w de v (compartido entre caras)
    const key = v + '>' + x;
    if (!slides.has(key) && create) { const P = V(m, v), d = sub3(V(m, x), P), L = len3(d) || 1, t = Math.min(w, L * 0.45) / L; slides.set(key, addV(m, P[0] + d[0] * t, P[1] + d[1] * t, P[2] + d[2] * t)); }
    return slides.get(key);
  };
  const corner = (fi, v) => cps.get(fi + ':' + v);
  // 1ª pasada: esquinas tocadas por una arista biselada
  const plan = m.f.map(() => null);
  m.f.forEach((f, fi) => {
    const out = [];
    for (let i = 0; i < f.length; i++) {
      const p = f[(i - 1 + f.length) % f.length], v = f[i], n = f[(i + 1) % f.length];
      if (!bverts.has(v)) { out.push([v]); continue; }
      const bp = isB(p, v), bn = isB(v, n);
      if (bp && bn) {
        const P = V(m, v), dp = sub3(V(m, p), P), dn = sub3(V(m, n), P), lp = len3(dp) || 1, ln = len3(dn) || 1;
        const kp = Math.min(w, lp * 0.45) / lp, kn = Math.min(w, ln * 0.45) / ln;
        const id = addV(m, P[0] + dp[0] * kp + dn[0] * kn, P[1] + dp[1] * kp + dn[1] * kn, P[2] + dp[2] * kp + dn[2] * kn);
        cps.set(fi + ':' + v, id); out.push([id]);
      } else if (bn) { const id = slide(v, p); cps.set(fi + ':' + v, id); out.push([id]); }
      else if (bp) { const id = slide(v, n); cps.set(fi + ':' + v, id); out.push([id]); }
      else out.push(null);   // se resuelve en la 2ª pasada
    }
    plan[fi] = out;
  });
  // 2ª pasada: esquinas de vértices biselados sin arista biselada en esta cara
  m.f.forEach((f, fi) => {
    plan[fi] = plan[fi].map((pts, i) => {
      if (pts) return pts;
      const p = f[(i - 1 + f.length) % f.length], v = f[i], n = f[(i + 1) % f.length];
      const a = slide(v, p, false), b = slide(v, n, false), r = [a, b].filter(x => x !== undefined);
      return r.length ? r : [v];
    });
  });
  const oldF = m.f;
  const newF = plan.map(pl => pl.flat());
  const bevelFaces = [];
  // caras del bisel (una por arista)
  for (const k of sel) {
    const [a, b] = k.split('_').map(Number);
    const fs = []; oldF.forEach((f, fi) => { for (let i = 0; i < f.length; i++) { if (f[i] === a && f[(i + 1) % f.length] === b) fs.push([fi, a, b]); else if (f[i] === b && f[(i + 1) % f.length] === a) fs.push([fi, b, a]); } });
    if (fs.length !== 2) continue;
    const [[f1, a1, b1], [f2]] = fs;   // f1 recorre a1→b1; f2 recorre b1→a1
    const q = [corner(f1, b1), corner(f1, a1), corner(f2, a1), corner(f2, b1)];
    if (q.every(x => x !== undefined) && new Set(q).size >= 3) { bevelFaces.push(newF.length); newF.push([...new Set(q)]); }
  }
  // tapas en vértices con 2 o más aristas biseladas
  for (const v of bverts) {
    const nb = [...sel].filter(k => k.split('_').map(Number).includes(v)).length;
    if (nb < 2) continue;
    const around = oldF.map((f, fi) => [f, fi]).filter(([f]) => f.includes(v));
    if (!around.length) continue;
    // ordenar las caras alrededor de v: la siguiente comparte la arista (v, siguiente de v)
    const order = [around[0]], used = new Set([around[0][1]]);
    while (order.length < around.length) {
      const [f] = order[order.length - 1], i = f.indexOf(v), n = f[(i + 1) % f.length];
      const nx = around.find(([g, gi]) => !used.has(gi) && g[(g.indexOf(v) - 1 + g.length) % g.length] === n);
      if (!nx) break; order.push(nx); used.add(nx[1]);
    }
    const pts = [];
    for (const [f, fi] of order) { const i = f.indexOf(v); for (const id of plan[fi][i]) if (pts[pts.length - 1] !== id && id !== v) pts.push(id); }
    if (pts.length > 1 && pts[0] === pts[pts.length - 1]) pts.pop();
    const uniq = [...new Set(pts)];
    if (uniq.length >= 3) { bevelFaces.push(newF.length); newF.push(uniq.reverse()); }
  }
  m.f = newF;
  const map = compact(m);
  return bevelFaces;
}

/**
 * Cuchillo: corta las caras (todas o las dadas) con un plano (punto p, normal n), en coordenadas locales.
 * Devuelve las aristas nuevas ("i_j") que forman el corte.
 */
export function bisect(m, p, n, faceIdx = null) {
  const L = Math.hypot(n[0], n[1], n[2]) || 1, N = [n[0] / L, n[1] / L, n[2] / L], eps = 1e-6;
  const dist = (i) => (m.v[i * 3] - p[0]) * N[0] + (m.v[i * 3 + 1] - p[1]) * N[1] + (m.v[i * 3 + 2] - p[2]) * N[2];
  const only = faceIdx ? new Set(faceIdx) : null, cut = new Map(), newEdges = [];
  const cutPoint = (a, b) => {
    const k = ekey(a, b); if (cut.has(k)) return cut.get(k);
    const da = dist(a), db = dist(b), t = da / (da - db), A = V(m, a), B = V(m, b);
    const id = addV(m, A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
    cut.set(k, id); return id;
  };
  const out = [];
  // primero se cortan las aristas de las caras elegidas; las caras vecinas reciben el punto para no abrir agujeros
  const crossing = new Set();
  m.f.forEach((f, fi) => { if (only && !only.has(fi)) return; for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], da = dist(a), db = dist(b); if ((da > eps && db < -eps) || (da < -eps && db > eps)) crossing.add(ekey(a, b)); } });
  m.f.forEach((f, fi) => {
    const ring = [];
    for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length]; ring.push(a); if (crossing.has(ekey(a, b))) ring.push(cutPoint(a, b)); }
    if (only && !only.has(fi)) { out.push(ring); return; }
    // vértices sobre el plano (originales o nuevos) separan la cara en dos
    const on = ring.map(v => Math.abs(dist(v)) <= 1e-5);
    const idx = ring.map((_, i) => i).filter(i => on[i]);
    if (idx.length !== 2 || Math.abs(idx[0] - idx[1]) === 1 || (idx[0] === 0 && idx[1] === ring.length - 1)) { out.push(ring); return; }
    const [i0, i1] = idx, A = ring.slice(i0, i1 + 1), B = [...ring.slice(i1), ...ring.slice(0, i0 + 1)];
    out.push(A, B); newEdges.push(ekey(ring[i0], ring[i1]));
  });
  m.f = out;
  return newEdges;
}

// ======================================================================
// v2.9 · modificadores (no destructivos): se aplican al dibujar; la malla base no cambia
// ======================================================================
export const MODIFIERS = {
  espejo: { name: 'Espejo', icon: '⇋', params: { eje: 0 } },
  subdividir: { name: 'Subdivisión suave', icon: '◍', params: { niveles: 1 } },
  grosor: { name: 'Grosor', icon: '▤', params: { grosor: 0.1 } },
};
export function newModifier(type) { return { type, on: true, ...structuredClone(MODIFIERS[type].params) }; }
/** malla final: la base con los modificadores activos en orden */
export function evaluate(d) {
  const base = d.mesh || MESH_DEFAULT, mods = (d.modifiers || []).filter(x => x.on !== false);
  if (!mods.length) return base;
  let m = { v: base.v.slice(), f: base.f.map(f => f.slice()) };
  for (const md of mods) {
    if (md.type === 'espejo') mirror(m, md.eje | 0);
    else if (md.type === 'subdividir') for (let i = 0; i < Math.min(3, Math.max(1, md.niveles | 0)); i++) m = catmullClark(m);
    else if (md.type === 'grosor') solidify(m, md.grosor ?? 0.1);
  }
  return m;
}
/** aplica (hornea) los modificadores hasta el índice dado en la malla base */
export function applyModifiers(d, upTo = Infinity) {
  const keep = (d.modifiers || []).slice(upTo + 1), use = (d.modifiers || []).slice(0, upTo + 1);
  d.mesh = evaluate({ mesh: d.mesh, modifiers: use }); d.modifiers = keep;
  if (d.mesh === undefined) d.mesh = structuredClone(MESH_DEFAULT);
}
/** subdivisión Catmull-Clark (bordes abiertos con la regla de borde) */
export function catmullClark(m) {
  const nv = m.v.length / 3, out = { v: [], f: [] };
  const fp = m.f.map(f => faceCenter(m, f));
  const eFaces = new Map();
  m.f.forEach((f, fi) => { for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); (eFaces.get(k) || eFaces.set(k, []).get(k)).push(fi); } });
  // puntos de arista
  const ep = new Map();
  for (const [k, fs] of eFaces) {
    const [a, b] = k.split('_').map(Number), A = V(m, a), B = V(m, b);
    ep.set(k, fs.length === 2 ? [0, 1, 2].map(c => (A[c] + B[c] + fp[fs[0]][c] + fp[fs[1]][c]) / 4) : [0, 1, 2].map(c => (A[c] + B[c]) / 2));
  }
  // vértices nuevos
  const vFaces = Array.from({ length: nv }, () => []), vEdges = Array.from({ length: nv }, () => []);
  m.f.forEach((f, fi) => f.forEach(v => vFaces[v].push(fi)));
  for (const k of eFaces.keys()) { const [a, b] = k.split('_').map(Number); vEdges[a].push(k); vEdges[b].push(k); }
  const vp = [];
  for (let i = 0; i < nv; i++) {
    const P = V(m, i), bnd = vEdges[i].filter(k => eFaces.get(k).length === 1);
    if (!vFaces[i].length) { vp.push(P); continue; }
    if (bnd.length >= 2) {   // borde: 3/4 del punto + 1/8 de cada vecino de borde
      const nb = bnd.slice(0, 2).map(k => { const [a, b] = k.split('_').map(Number); return V(m, a === i ? b : a); });
      vp.push([0, 1, 2].map(c => P[c] * 0.75 + (nb[0][c] + nb[1][c]) * 0.125)); continue;
    }
    const n = vFaces[i].length, F = [0, 1, 2].map(c => vFaces[i].reduce((s, fi) => s + fp[fi][c], 0) / n);
    const R = [0, 1, 2].map(c => vEdges[i].reduce((s, k) => { const [a, b] = k.split('_').map(Number); return s + (m.v[a * 3 + c] + m.v[b * 3 + c]) / 2; }, 0) / vEdges[i].length);
    const ne = vEdges[i].length;
    vp.push([0, 1, 2].map(c => (F[c] + 2 * R[c] + (ne - 3) * P[c]) / ne));
  }
  for (const p of vp) out.v.push(...p);
  const eIdx = new Map(); for (const [k, p] of ep) { eIdx.set(k, out.v.length / 3); out.v.push(...p); }
  const fIdx = fp.map(p => { const i = out.v.length / 3; out.v.push(...p); return i; });
  m.f.forEach((f, fi) => {
    for (let i = 0; i < f.length; i++) {
      const prev = f[(i - 1 + f.length) % f.length], cur = f[i], next = f[(i + 1) % f.length];
      out.f.push([cur, eIdx.get(ekey(cur, next)), fIdx[fi], eIdx.get(ekey(prev, cur))]);
    }
  });
  return out;
}
/** grosor: cara interior invertida desplazada por la normal y bordes cerrados */
export function solidify(m, t = 0.1) {
  const nv = m.v.length / 3, nrm = new Float64Array(nv * 3);
  for (const f of m.f) { const n = faceNormal(m, f); for (const v of f) { nrm[v * 3] += n[0]; nrm[v * 3 + 1] += n[1]; nrm[v * 3 + 2] += n[2]; } }
  for (let i = 0; i < nv; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; m.v.push(m.v[i * 3] - nrm[i * 3] / l * t, m.v[i * 3 + 1] - nrm[i * 3 + 1] / l * t, m.v[i * 3 + 2] - nrm[i * 3 + 2] / l * t); }
  const cnt = new Map(), dir = new Map();
  for (const f of m.f) for (let i = 0; i < f.length; i++) { const a = f[i], b = f[(i + 1) % f.length], k = ekey(a, b); cnt.set(k, (cnt.get(k) || 0) + 1); dir.set(k, [a, b]); }
  const nf = m.f.length;
  for (let fi = 0; fi < nf; fi++) m.f.push(m.f[fi].map(v => v + nv).reverse());
  for (const [k, c] of cnt) if (c === 1) { const [a, b] = dir.get(k); m.f.push([b, a, a + nv, b + nv]); }
}
