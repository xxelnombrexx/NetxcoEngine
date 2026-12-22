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
  const UV = Array.isArray(m.fuv) && m.fuv.length === m.f.length, FM = Array.isArray(m.fmat) && m.fmat.length === m.f.length;
  if (UV || FM) {   // las UV y el material de cada cara acompañan a sus caras
    const nf = [], nu = [], nm = [];
    m.f.forEach((f, fi) => { const u = UV ? m.fuv[fi] : null, kk = f.map((v, i) => v !== f[(i + 1) % f.length]); const ff = f.filter((_, i) => kk[i]), uu = Array.isArray(u) && u.length === f.length ? u.filter((_, i) => kk[i]) : null; if (ff.length >= 3 && new Set(ff).size === ff.length) { nf.push(ff); nu.push(uu); nm.push(FM ? m.fmat[fi] | 0 : 0); } });
    m.f = nf; if (UV) m.fuv = nu; if (FM) m.fmat = nm;
  }
  m.f = m.f.map(f => f.filter((v, i) => v !== f[(i + 1) % f.length])).filter(f => f.length >= 3 && new Set(f).size === f.length);
  const used = new Map(), nv = [];
  for (const f of m.f) for (let i = 0; i < f.length; i++) { if (!used.has(f[i])) { used.set(f[i], nv.length / 3); nv.push(...V(m, f[i])); } f[i] = used.get(f[i]); }
  m.v = nv; return used;
}

// ---------- geometría para dibujar (caras planas, UV proyectadas en caja: 1 repetición cada 2 m) ----------
export function meshGeometry(m, tile = 1) {
  const pos = [], nor = [], uv = [], triFace = [], s = 0.5 * tile, groups = [];
  // ranuras de material por cara (m.fmat): las caras se ordenan por ranura y cada ranura es un grupo
  const FM = Array.isArray(m.fmat) && m.fmat.length === m.f.length && m.fmat.some(x => x);
  const order = m.f.map((_, i) => i); if (FM) order.sort((a, b) => (m.fmat[a] | 0) - (m.fmat[b] | 0) || a - b);
  // sombreado suave: normal por vértice promediando las caras que forman menos de m.smoothAngle grados
  let vn = null; const smoothCos = m.smooth ? Math.cos((m.smoothAngle ?? 180) * Math.PI / 180) - 1e-6 : 2;
  if (m.smooth) { vn = new Map(); m.f.forEach((f) => { const n = faceNormal(m, f), a = area3(m, f); for (const v of f) { let L = vn.get(v); if (!L) vn.set(v, L = []); L.push([n[0] * a, n[1] * a, n[2] * a, n]); } }); }
  const smoothN = (v, n) => { let x = 0, y = 0, z = 0; for (const q of vn.get(v) || []) { const fn = q[3]; if (fn[0] * n[0] + fn[1] * n[1] + fn[2] * n[2] >= smoothCos) { x += q[0]; y += q[1]; z += q[2]; } } const L = Math.hypot(x, y, z); return L > 1e-12 ? [x / L, y / L, z / L] : n; };
  let curSlot = -1, start = 0;
  for (const fi of order) {
    const f = m.f[fi];
    if (f.length < 3) continue;
    if (FM) { const sl = m.fmat[fi] | 0; if (sl !== curSlot) { if (curSlot >= 0) groups.push([start, pos.length / 3 - start, curSlot]); curSlot = sl; start = pos.length / 3; } }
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
    const fuv = m.fuv?.[fi], hasUV = Array.isArray(fuv) && fuv.length === f.length && fuv.every(Boolean);   // UV propias (editor UV) o proyección automática
    for (const t of tris) {
      let [ka, kb, kc] = t;
      let [a, b, c] = [ka, kb, kc].map(k => V(m, f[k]));
      const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), cy = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (cx * n[0] + cy * n[1] + cz * n[2] < 0) { [b, c] = [c, b]; [kb, kc] = [kc, kb]; }
      [[a, ka], [b, kb], [c, kc]].forEach(([p, k]) => { pos.push(...p); nor.push(...(vn ? smoothN(f[k], n) : n)); uv.push(...(hasUV ? [fuv[k][0] * tile, fuv[k][1] * tile] : proj(p))); });
      triFace.push(fi);
    }
  }
  if (FM && curSlot >= 0) groups.push([start, pos.length / 3 - start, curSlot]);
  const g = new THREE.BufferGeometry();
  for (const [st, cnt, sl] of groups) g.addGroup(st, cnt, sl);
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
// Antes había un tope de 400 cajas: una malla subdividida o biselada pasaba de
// 400 caras y desde la 401 quedaba SIN colisión aunque el inspector dijera que
// sí (con 1.536 caras, 925 se atravesaban). Ahora no hay tope: las caras de un
// mismo plano que se tocan se fusionan en una sola caja (la forma queda igual)
// y así una malla de miles de caras termina en pocas decenas de cajas.
export const MAX_CAJAS_MALLA = 8000;
export function meshColliders(g, mesh, { fusionar = true } = {}) {
  g.updateWorldMatrix(true, false);
  const M = g.matrixWorld, out = [], planas = [], v = new THREE.Vector3();
  const W = (i) => v.set(mesh.v[i * 3], mesh.v[i * 3 + 1], mesh.v[i * 3 + 2]).applyMatrix4(M).clone();
  for (const f of mesh.f) {
    if (f.length < 3) continue;
    const pts = f.map(W);
    const n = new THREE.Vector3().crossVectors(pts[1].clone().sub(pts[0]), pts[2].clone().sub(pts[0])).normalize();
    const box = new THREE.Box3().setFromPoints(pts), sz = box.getSize(new THREE.Vector3());
    const aligned = Math.max(Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)) > 0.995;
    // Solo las caras alineadas con los ejes se fusionan después: las inclinadas
    // ya son una aproximación en franjas, y unirlas cambia hacia dónde empujan al
    // jugador (en la torre del faro lo sacaban por el vidrio).
    if (aligned) { planas.push(box.expandByScalar(0.06)); continue; }
    if (Math.max(sz.x, sz.z) < 0.8) { out.push(box.expandByScalar(0.06)); continue; }
    // cara inclinada o diagonal: trozos de ~0,6 m a lo largo de su eje horizontal más largo
    const steps = Math.min(40, Math.ceil(Math.max(sz.x, sz.z) / 0.6));
    // se corta a lo largo del eje por el que la cara sube (el de la normal horizontal más grande):
    // cortando por el otro, cada trozo abarcaba toda la pendiente y quedaba un muro invisible
    const nx = Math.abs(n.x), nz = Math.abs(n.z);
    const a = pts[0], fx = Math.abs(nx - nz) > 1e-4 ? nx > nz : sz.x >= sz.z;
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
  const fus = fusionar ? [...fusionarCajas(planas), ...out] : [...planas, ...out];
  if (fus.length > MAX_CAJAS_MALLA) { console.warn(`[Nextco] ${fus.length} cajas de colisión en una malla: se usan ${MAX_CAJAS_MALLA}`); window.nxLog?.('colisión recortada', `${fus.length} cajas`); return fus.slice(0, MAX_CAJAS_MALLA); }
  return fus;
}

/** Fusiona cajas delgadas del mismo plano que se tocan: primero en filas, después
 *  las filas iguales que se apilan. Solo une rectángulos que encajan justo, así que
 *  no aparece colisión donde no había malla. Las demás cajas quedan tal cual. */
export function fusionarCajas(cajas, eps = 0.02) {
  const planas = new Map(), resto = [], s = new THREE.Vector3();
  const A = ['x', 'y', 'z'];
  for (const b of cajas) {
    b.getSize(s);
    const t = s.x <= s.y && s.x <= s.z ? 0 : s.y <= s.z ? 1 : 2;   // eje delgado
    if (s[A[t]] > 0.3) { resto.push(b); continue; }
    const k = t + '|' + Math.round(b.min[A[t]] / eps) + '|' + Math.round(b.max[A[t]] / eps);
    (planas.get(k) || planas.set(k, { t, cajas: [] }).get(k)).cajas.push(b);
  }
  const igual = (a, c) => Math.abs(a - c) <= eps;
  const unir = (lista, u, w) => {
    // ordenar por la franja en w y luego por u; unir las que siguen en u con la misma franja
    lista.sort((a, c) => (a.min[w] - c.min[w]) || (a.max[w] - c.max[w]) || (a.min[u] - c.min[u]));
    const res = [];
    for (const b of lista) {
      const p = res[res.length - 1];
      if (p && igual(p.min[w], b.min[w]) && igual(p.max[w], b.max[w]) && b.min[u] <= p.max[u] + eps) { p.max[u] = Math.max(p.max[u], b.max[u]); p.min[u] = Math.min(p.min[u], b.min[u]); }
      else res.push(b.clone());
    }
    return res;
  };
  const out = [...resto];
  for (const { t, cajas: lista } of planas.values()) {
    const [u, w] = A.filter((_, i) => i !== t);
    out.push(...unir(unir(lista, u, w), w, u));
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
// ---------------- fachada de cerro (v3.21) ----------------
// Muro con vanos de verdad (no pintados): ventanas arriba con marco, repisa y baranda; arcos abajo (local comercial
// bajo los dos primeros y puerta en el último); cornisa y banda entre pisos. Las caras de frente llevan UV de frente
// (la foto de la fachada entera calza 1:1); los costados de los vanos, otra ranura de material.
// Ranuras: 0 Fachada (frente) · 1 Muro (costados de vanos y bordes) · 2 Molduras · 3 Hierro · 4 Vanos (fondo de los vanos)
function ejes(txt, n, W) {
  const v = String(txt || '').split(/[,;\s]+/).map(Number).filter(x => isFinite(x) && x > 0 && x < W);
  if (v.length === n) return v;
  const mg = W * 0.07; return Array.from({ length: n }, (_, i) => mg + (i + 0.5) * (W - 2 * mg) / n);
}
export function buildFachada(p) {
  const W = Math.max(2, +p.ancho || 7.8), H = Math.max(3, +p.alto || 10), T = Math.max(0.1, +p.grosor || 0.5), t = T / 2;
  const m = { v: [], f: [], fuv: [], fmat: [] }, X = (x) => x - W / 2;
  const foto = !!p.paraFoto, nA = Math.max(0, Math.round(+p.ventanas || 0)), nB = Math.max(0, Math.round(+p.arcos || 0));
  const hb0 = Math.min(H - 2, +p.altoBajo || 5.4), hb1 = hb0 + 0.33;
  const uvDe = (pts, n) => {   // frente: foto entera; otros: plano por eje dominante, 1 m por repetición
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    if (az >= ax && az >= ay && n[2] > 0) return pts.map(q => [(q[0] + W / 2) / W, q[1] / H]);
    if (ax >= ay && ax >= az) return pts.map(q => [q[2], q[1]]);
    if (ay >= az) return pts.map(q => [q[0], q[2]]);
    return pts.map(q => [q[0], q[1]]);
  };
  const cara = (pts, slotFrente, slotOtro) => {   // pts: [[x,y,z]...] en coordenadas locales (x ya centrado)
    const qq = pts.filter((q, i) => { const r = pts[(i + 1) % pts.length]; return Math.hypot(q[0] - r[0], q[1] - r[1], q[2] - r[2]) > 1e-6; });
    if (qq.length < 3) return;
    const b = m.v.length / 3; for (const q of qq) m.v.push(q[0], q[1], q[2]);
    const f = qq.map((_, i) => b + i), n = faceNormal(m, f), frente = n[2] > 0.5;
    m.f.push(f); m.fuv.push(uvDe(qq, n)); m.fmat.push(frente ? slotFrente : slotOtro);
  };
  const caja = (x0, y0, z0, x1, y1, z1, slotFrente, slotOtro) => {
    const P = (x, y, z) => [X(x), y, z];
    cara([P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], slotFrente, slotOtro);   // frente
    cara([P(x1, y0, z0), P(x0, y0, z0), P(x0, y1, z0), P(x1, y1, z0)], slotOtro, slotOtro);     // atrás
    cara([P(x0, y0, z0), P(x0, y0, z1), P(x0, y1, z1), P(x0, y1, z0)], slotOtro, slotOtro);     // izquierda
    cara([P(x1, y0, z1), P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1)], slotOtro, slotOtro);     // derecha
    cara([P(x0, y1, z1), P(x1, y1, z1), P(x1, y1, z0), P(x0, y1, z0)], slotOtro, slotOtro);     // arriba
    cara([P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)], slotOtro, slotOtro);     // abajo
  };
  const MOLD = foto ? 0 : 2, VANO = foto ? 0 : 4;
  // vanos: rectángulos y arcos (medio punto)
  const rects = [], arcs = [];
  const aw = Math.max(0.4, +p.anchoVentana || 1.26), ah = Math.max(0.5, +p.altoVentana || 2.57), sill = hb1 + Math.max(0, +p.antepecho || 0.5);
  const cxA = ejes(p.ejesArriba, nA, W), wins = [];
  for (const cx of cxA) { const r = { x0: cx - aw / 2, x1: cx + aw / 2, h0: sill, h1: Math.min(H - 0.8, sill + ah), d: 0.24 }; rects.push(r); wins.push(r); }
  const r2 = Math.max(0.3, (+p.anchoArco || 1.66) / 2), hs = Math.min(hb0 - r2 - 0.2, Math.max(1, +p.arranque || 3.4)), cxB = ejes(p.ejesAbajo, nB, W);
  const local = !!p.local && nB >= 2, puerta = !!p.puerta && nB >= 1;
  const rp = Math.max(0.3, (+p.anchoPuerta || 2 * r2) / 2);
  cxB.forEach((cx, i) => {
    const esPuerta = puerta && i === nB - 1 && !(local && i < 2), r = esPuerta ? rp : r2;
    arcs.push({ cx, hs, r, d: 0.32 });
    if (local && i < 2) { if (i === 0) rects.push({ x0: cxB[0] - r2 - 0.12, x1: cxB[1] + r2, h0: 0.22, h1: hs, d: 0.32 }); }
    else if (esPuerta) rects.push({ x0: cx - r, x1: cx + r, h0: 0.22, h1: hs, d: 0.32 });
    else rects.push({ x0: cx - r2, x1: cx + r2, h0: 1, h1: hs, d: 0.32 });
  });
  // muro: celdas entre todos los bordes de vanos; solo se hacen las caras que se ven
  const uniq = (a) => [...new Set(a.map(v => +v.toFixed(4)))].sort((x, y) => x - y);
  const xs = uniq([0, W, ...rects.flatMap(r => [r.x0, r.x1]), ...arcs.flatMap(a => [a.cx - a.r, a.cx + a.r])].filter(x => x >= 0 && x <= W));
  const ys = uniq([0, H, ...rects.flatMap(r => [r.h0, r.h1]), ...arcs.flatMap(a => [a.hs, a.hs + a.r])].filter(y => y >= 0 && y <= H));
  const tipo = (i, j) => {
    if (i < 0 || j < 0 || i >= xs.length - 1 || j >= ys.length - 1) return 'fuera';
    const cx = (xs[i] + xs[i + 1]) / 2, cy = (ys[j] + ys[j + 1]) / 2;
    if (rects.some(r => cx > r.x0 && cx < r.x1 && cy > r.h0 && cy < r.h1)) return 'vano';
    if (arcs.some(a => cx > a.cx - a.r && cx < a.cx + a.r && cy > a.hs && cy < a.hs + a.r)) return 'arco';
    return 'muro';
  };
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    if (tipo(i, j) !== 'muro') continue;
    const x0 = X(xs[i]), x1 = X(xs[i + 1]), y0 = ys[j], y1 = ys[j + 1];
    cara([[x0, y0, t], [x1, y0, t], [x1, y1, t], [x0, y1, t]], 0, 1);
    cara([[x1, y0, -t], [x0, y0, -t], [x0, y1, -t], [x1, y1, -t]], 1, 1);
    const ve = (k) => k === 'vano' || (k === 'fuera');
    if (ve(tipo(i - 1, j))) cara([[x0, y0, t], [x0, y1, t], [x0, y1, -t], [x0, y0, -t]], 1, 1);
    if (ve(tipo(i + 1, j))) cara([[x1, y0, -t], [x1, y1, -t], [x1, y1, t], [x1, y0, t]], 1, 1);
    if (ve(tipo(i, j - 1)) && y0 > 0) cara([[x0, y0, t], [x0, y0, -t], [x1, y0, -t], [x1, y0, t]], 1, 1);
    if (ve(tipo(i, j + 1))) cara([[x0, y1, -t], [x0, y1, t], [x1, y1, t], [x1, y1, -t]], 1, 1);
  }
  // arcos: enjutas (lo que queda entre el medio círculo y su caja), intradós y fondo
  const N = 16;
  for (const a of arcs) {
    const P = (ang) => [a.cx + a.r * Math.cos(ang), a.hs + a.r * Math.sin(ang)];
    const O = (ang) => { const c = Math.cos(ang), s2 = Math.sin(ang), tx = Math.abs(c) > 1e-9 ? a.r / Math.abs(c) : Infinity, ty = s2 > 1e-9 ? a.r / s2 : Infinity, k = Math.min(tx, ty); return [a.cx + k * c, a.hs + k * s2]; };
    const ang = (k) => Math.PI - (k / N) * Math.PI;
    for (let k = 0; k < N; k++) {
      const p0 = P(ang(k)), p1 = P(ang(k + 1)), o0 = O(ang(k)), o1 = O(ang(k + 1));
      cara([[X(p0[0]), p0[1], t], [X(p1[0]), p1[1], t], [X(o1[0]), o1[1], t], [X(o0[0]), o0[1], t]], 0, 1);
      cara([[X(o0[0]), o0[1], -t], [X(o1[0]), o1[1], -t], [X(p1[0]), p1[1], -t], [X(p0[0]), p0[1], -t]], 1, 1);
      cara([[X(p0[0]), p0[1], t], [X(p0[0]), p0[1], -t], [X(p1[0]), p1[1], -t], [X(p1[0]), p1[1], t]], 1, 1);   // intradós
    }
    const fondo = []; for (let k = N; k >= 0; k--) { const q = P(ang(k)); fondo.push([X(q[0]), q[1], t - a.d]); }
    cara(fondo, VANO, VANO);
    if (p.molduras !== false) {   // arquivolta (anillo) y clave
      const w = 0.26, z1 = t + 0.06;
      for (let k = 0; k < N; k++) {
        const A0 = ang(k), A1 = ang(k + 1), R0 = a.r, R1 = a.r + w;
        const q = (R, A, z) => [X(a.cx + R * Math.cos(A)), a.hs + R * Math.sin(A), z];
        cara([q(R0, A0, z1), q(R0, A1, z1), q(R1, A1, z1), q(R1, A0, z1)], MOLD, 2);
        cara([q(R0, A0, z1), q(R0, A0, t), q(R0, A1, t), q(R0, A1, z1)], 2, 2);
        cara([q(R1, A1, z1), q(R1, A1, t), q(R1, A0, t), q(R1, A0, z1)], 2, 2);
      }
      caja(a.cx - 0.13, a.hs + a.r - 0.04, t, a.cx + 0.13, a.hs + a.r + w + 0.08, t + 0.12, MOLD, 2);
      caja(a.cx - a.r - w - 0.06, a.hs - 0.14, t, a.cx - a.r, a.hs + 0.04, t + 0.09, MOLD, 2);   // impostas
      caja(a.cx + a.r, a.hs - 0.14, t, a.cx + a.r + w + 0.06, a.hs + 0.04, t + 0.09, MOLD, 2);
    }
  }
  for (const r of rects) cara([[X(r.x0), r.h0, t - r.d], [X(r.x1), r.h0, t - r.d], [X(r.x1), r.h1, t - r.d], [X(r.x0), r.h1, t - r.d]], VANO, VANO);   // fondo de los vanos
  // molduras: cornisa, banda entre pisos, zócalo, marcos y repisas de las ventanas
  if (p.cornisa !== false) { caja(0, H - 0.55, t, W, H - 0.3, t + 0.22, MOLD, 2); caja(-0.05, H - 0.3, t, W + 0.05, H, t + 0.4, MOLD, 2); }
  caja(0, hb0, t, W, hb1, t + 0.2, MOLD, 2); caja(0, hb0 - 0.08, t, W, hb0, t + 0.1, MOLD, 2);
  caja(0, 0, t, W, 0.22, t + 0.05, MOLD, 2);
  for (const r of wins) {
    if (p.molduras !== false) {
      const k = 0.12, z1 = t + 0.05;
      caja(r.x0 - k, r.h0 - 0.06, t, r.x0, r.h1 + k, z1, MOLD, 2); caja(r.x1, r.h0 - 0.06, t, r.x1 + k, r.h1 + k, z1, MOLD, 2);
      caja(r.x0, r.h1, t, r.x1, r.h1 + k, z1, MOLD, 2); caja(r.x0 - 0.2, r.h1 + k, t, r.x1 + 0.2, r.h1 + k + 0.1, t + 0.1, MOLD, 2);
    }
    if (p.balcones !== false) {   // repisa y baranda de fierro dentro del vano
      caja(r.x0 - 0.18, r.h0 - 0.12, t, r.x1 + 0.18, r.h0, t + 0.22, MOLD, 2);
      const z0 = t - 0.08, z1 = t - 0.04, hr = 0.46;
      caja(r.x0, r.h0 + hr - 0.04, z0, r.x1, r.h0 + hr, z1, 3, 3); caja(r.x0, r.h0 + 0.03, z0, r.x1, r.h0 + 0.06, z1, 3, 3);
      const nb = Math.max(3, Math.round((r.x1 - r.x0) / 0.11));
      for (let b = 1; b < nb; b++) { const x = r.x0 + (r.x1 - r.x0) * b / nb; caja(x - 0.012, r.h0 + 0.06, z0, x + 0.012, r.h0 + hr - 0.04, z1, 3, 3); }
    }
  }
  return m;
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
  fachada: {
    name: 'Fachada', icon: '🏠', params: { ancho: 7.8, alto: 10, grosor: 0.5, altoBajo: 5.4, ventanas: 3, anchoVentana: 1.26, altoVentana: 2.57, antepecho: 0.5, arcos: 3, anchoArco: 1.66, anchoPuerta: 1.2, arranque: 3.4, local: true, puerta: true, cornisa: true, molduras: true, balcones: true, paraFoto: false, ejesArriba: '', ejesAbajo: '' },
    build: (p) => buildFachada(p),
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
  const hasUV = Array.isArray(m.fuv) && m.fuv.length === nf, hasM = Array.isArray(m.fmat) && m.fmat.length === nf;
  for (let fi = 0; fi < nf; fi++) { m.f.push(m.f[fi].map(v => v + n).reverse()); if (hasUV) m.fuv.push(m.fuv[fi] ? m.fuv[fi].map(p => [...p]).reverse() : null); if (hasM) m.fmat.push(m.fmat[fi] | 0); }
  // quita caras que quedaron en el plano del espejo duplicadas y une la costura
  mergeByDistance(m, 0.0005);
  const seen = new Set(), keep = m.f.map(f => { const k = [...f].sort((p, q) => p - q).join(','); if (seen.has(k)) return false; seen.add(k); return true; });
  if (Array.isArray(m.fuv) && m.fuv.length === m.f.length) m.fuv = m.fuv.filter((_, i) => keep[i]);
  if (Array.isArray(m.fmat) && m.fmat.length === m.f.length) m.fmat = m.fmat.filter((_, i) => keep[i]);
  m.f = m.f.filter((_, i) => keep[i]);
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
  if (Array.isArray(base.fuv) && base.fuv.length === base.f.length) m.fuv = base.fuv.map(u => u ? u.map(p => [...p]) : null);
  if (Array.isArray(base.fmat) && base.fmat.length === base.f.length) m.fmat = base.fmat.slice();
  if (base.smooth) { m.smooth = true; m.smoothAngle = base.smoothAngle; }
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
  const UV = Array.isArray(m.fuv) && m.fuv.length === m.f.length; if (UV) out.fuv = [];
  const FM = Array.isArray(m.fmat) && m.fmat.length === m.f.length; if (FM) out.fmat = [];
  if (m.smooth) { out.smooth = true; out.smoothAngle = m.smoothAngle; }
  m.f.forEach((f, fi) => {
    const u = UV && Array.isArray(m.fuv[fi]) && m.fuv[fi].length === f.length ? m.fuv[fi] : null;
    const fc = u ? [u.reduce((s, p) => s + p[0], 0) / f.length, u.reduce((s, p) => s + p[1], 0) / f.length] : null;
    for (let i = 0; i < f.length; i++) {
      const pi = (i - 1 + f.length) % f.length, ni = (i + 1) % f.length, prev = f[pi], cur = f[i], next = f[ni];
      out.f.push([cur, eIdx.get(ekey(cur, next)), fIdx[fi], eIdx.get(ekey(prev, cur))]);
      if (FM) out.fmat.push(m.fmat[fi] | 0);
      if (UV) out.fuv.push(u ? [[...u[i]], [(u[i][0] + u[ni][0]) / 2, (u[i][1] + u[ni][1]) / 2], fc, [(u[pi][0] + u[i][0]) / 2, (u[pi][1] + u[i][1]) / 2]] : null);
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
  const UV = Array.isArray(m.fuv) && m.fuv.length === nf, FM = Array.isArray(m.fmat) && m.fmat.length === nf;
  for (let fi = 0; fi < nf; fi++) { m.f.push(m.f[fi].map(v => v + nv).reverse()); if (UV) m.fuv.push(m.fuv[fi] ? m.fuv[fi].map(p => [...p]).reverse() : null); if (FM) m.fmat.push(m.fmat[fi] | 0); }
  for (const [k, c] of cnt) if (c === 1) { const [a, b] = dir.get(k); m.f.push([b, a, a + nv, b + nv]); if (UV) m.fuv.push(null); if (FM) m.fmat.push(0); }
}

// ======================================================================
// v3.0 · UV: costuras, despliegue (mapeo conforme por mínimos cuadrados), proyecciones y empaquetado
// m.fuv[fi] = [[u,v] por cada esquina de la cara]  ·  m.seams = ["i_j", …] (aristas de costura)
// ======================================================================
const posKey = (m, i) => `${m.v[i * 3].toFixed(4)},${m.v[i * 3 + 1].toFixed(4)},${m.v[i * 3 + 2].toFixed(4)}`;
const faceSig = (m, f) => f.map(i => posKey(m, i)).sort().join('|');
/** antes de una operación que cambia la topología: guarda UV y costuras por posición */
export function uvSnapshot(m) {
  const FM = Array.isArray(m.fmat) && m.fmat.length === m.f.length && m.fmat.some(x => x);
  if (!m.fuv && !m.seams?.length && !FM) return null;
  const faces = new Map(), geo = [], mats = FM ? { sig: new Map(), geo: m.f.map((f, fi) => ({ p: f.map(v => V(m, v)), n: faceNormal(m, f), fm: m.fmat[fi] | 0, uv: f.map(() => [0, 0]) })) } : null;
  if (FM) m.f.forEach((f, fi) => mats.sig.set(faceSig(m, f), m.fmat[fi] | 0));
  m.f.forEach((f, fi) => { const u = m.fuv?.[fi]; if (Array.isArray(u) && u.length === f.length && u.every(Boolean)) { const c = new Map(); f.forEach((v, k) => c.set(posKey(m, v), u[k])); faces.set(faceSig(m, f), c); geo.push({ p: f.map(v => V(m, v)), uv: u.map(q => [...q]), n: faceNormal(m, f) }); } });
  const seams = (m.seams || []).map(k => k.split('_').map(Number)).filter(([a, b]) => a * 3 < m.v.length && b * 3 < m.v.length).map(([a, b]) => [posKey(m, a), posKey(m, b)]);
  return { faces, seams, geo, mats };
}
// UV de un punto que cae dentro de una cara vieja (baricéntricas en su abanico de triángulos)
function uvInFace(o, P, tol) {
  const a = o.p[0], n = o.n, d = (P[0] - a[0]) * n[0] + (P[1] - a[1]) * n[1] + (P[2] - a[2]) * n[2];
  if (Math.abs(d) > tol) return null;
  for (let k = 1; k < o.p.length - 1; k++) {
    const b = o.p[k], c = o.p[k + 1], v0 = sub3(b, a), v1 = sub3(c, a), v2 = sub3(P, a);
    const d00 = v0[0] * v0[0] + v0[1] * v0[1] + v0[2] * v0[2], d01 = v0[0] * v1[0] + v0[1] * v1[1] + v0[2] * v1[2], d11 = v1[0] * v1[0] + v1[1] * v1[1] + v1[2] * v1[2];
    const d20 = v2[0] * v0[0] + v2[1] * v0[1] + v2[2] * v0[2], d21 = v2[0] * v1[0] + v2[1] * v1[1] + v2[2] * v1[2], den = d00 * d11 - d01 * d01; if (Math.abs(den) < 1e-14) continue;
    const y = (d11 * d20 - d01 * d21) / den, z = (d00 * d21 - d01 * d20) / den, x = 1 - y - z, e = -1e-4;
    if (x >= e && y >= e && z >= e) { const A = o.uv[0], B = o.uv[k], C = o.uv[k + 1]; return [x * A[0] + y * B[0] + z * C[0], x * A[1] + y * B[1] + z * C[1]]; }
  }
  return null;
}
/** después: las caras que siguen iguales recuperan sus UV; las costuras se reubican por posición */
export function uvRestore(m, snap) {
  if (!snap) return;
  delete m.uvPins;   // los puntos fijados no sobreviven a un cambio de topología
  if (snap.mats) {   // el material de cada cara: la misma cara, o la cara vieja que contiene su centro
    let size = 0; for (let i = 0; i < m.v.length; i++) size = Math.max(size, Math.abs(m.v[i])); const tol = Math.max(1e-4, size * 1e-4);
    m.fmat = m.f.map(f => { const k = snap.mats.sig.get(faceSig(m, f)); if (k !== undefined) return k; if (snap.mats.geo.length > 4000) return 0; const cen = faceCenter(m, f); const o = snap.mats.geo.find(o => uvInFace(o, cen, tol)); return o ? o.fm : 0; });
  }
  if (snap.faces.size) {
    let size = 0; for (let i = 0; i < m.v.length; i++) size = Math.max(size, Math.abs(m.v[i])); const tol = Math.max(1e-4, size * 1e-4);
    m.fuv = m.f.map(f => {
      const c = snap.faces.get(faceSig(m, f)); if (c) return f.map(v => c.get(posKey(m, v)));
      if (snap.geo.length > 4000) return null;
      // cara nueva (cortada, biselada…): cada esquina toma la UV de la cara vieja que la contiene,
      // prefiriendo la que también contiene el centro de la cara nueva (así no se mezclan islas)
      const cen = faceCenter(m, f), home = snap.geo.filter(o => uvInFace(o, cen, tol));
      const out = f.map(v => { const P = V(m, v); for (const o of [...home, ...snap.geo]) { const uv = uvInFace(o, P, tol); if (uv) return uv; } return null; });
      return out.every(Boolean) ? out : null;
    });
  }
  const byPos = new Map(); for (let i = 0; i < m.v.length / 3; i++) if (!byPos.has(posKey(m, i))) byPos.set(posKey(m, i), i);
  const ek = new Set(edges(m).map(([a, b]) => ekey(a, b)));
  m.seams = snap.seams.map(([pa, pb]) => { const a = byPos.get(pa), b = byPos.get(pb); return a !== undefined && b !== undefined ? ekey(a, b) : null; }).filter(k => k && ek.has(k));
}
export function setSeams(m, edgeKeys, on) {
  const s = new Set(m.seams || []);
  for (const k of edgeKeys) { const [a, b] = String(k).split('_').map(Number); on ? s.add(ekey(a, b)) : s.delete(ekey(a, b)); }
  m.seams = [...s];
}
/** islas: caras unidas por aristas que no son costura */
export function uvIslands(m, faceIdx) {
  const use = new Set(faceIdx), seam = new Set(m.seams || []), byEdge = new Map();
  for (const fi of use) { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); (byEdge.get(k) || byEdge.set(k, []).get(k)).push(fi); } }
  const seen = new Set(), out = [];
  for (const fi of use) {
    if (seen.has(fi)) continue;
    const isl = [], st = [fi]; seen.add(fi);
    while (st.length) {
      const c = st.pop(); isl.push(c); const f = m.f[c];
      for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); if (seam.has(k)) continue; for (const g of byEdge.get(k) || []) if (!seen.has(g)) { seen.add(g); st.push(g); } }
    }
    out.push(isl);
  }
  return out;
}
/** despliegue conforme (LSCM) de una isla: devuelve Map(vértice → [u,v]) */
function lscm(m, island, pinned = null) {
  const verts = [...new Set(island.flatMap(fi => m.f[fi]))], idx = new Map(verts.map((v, i) => [v, i])), n = verts.length;
  if (n < 3) return new Map(verts.map(v => [v, [0, 0]]));
  const rows = [];
  for (const fi of island) {
    const f = m.f[fi];
    for (let k = 1; k < f.length - 1; k++) {
      const ids = [f[0], f[k], f[k + 1]], P = ids.map(i => V(m, i));
      const e1 = sub3(P[1], P[0]), e2 = sub3(P[2], P[0]), l1 = len3(e1); if (l1 < 1e-9) continue;
      const x = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
      const nn = [x[1] * e2[2] - x[2] * e2[1], x[2] * e2[0] - x[0] * e2[2], x[0] * e2[1] - x[1] * e2[0]], ln = len3(nn); if (ln < 1e-9) continue;
      const y = [(nn[1] * x[2] - nn[2] * x[1]) / ln, (nn[2] * x[0] - nn[0] * x[2]) / ln, (nn[0] * x[1] - nn[1] * x[0]) / ln];
      const q = [[0, 0], [l1, 0], [e2[0] * x[0] + e2[1] * x[1] + e2[2] * x[2], e2[0] * y[0] + e2[1] * y[1] + e2[2] * y[2]]];
      const d = Math.abs(q[1][0] * q[2][1]); if (d < 1e-12) continue;
      const W = [[q[2][0] - q[1][0], q[2][1] - q[1][1]], [q[0][0] - q[2][0], q[0][1] - q[2][1]], [q[1][0] - q[0][0], q[1][1] - q[0][1]]], sc = 1 / Math.sqrt(d);
      rows.push({ j: ids.map(i => idx.get(i)), a: W.map(w => w[0] * sc), b: W.map(w => w[1] * sc) });
    }
  }
  const X = new Float64Array(2 * n);   // [u..., v...]
  const fixSet = new Set();
  const pins = pinned ? verts.map((v, i) => [i, pinned.get(v)]).filter(([, uv]) => uv) : [];
  if (pins.length >= 2) {   // puntos fijados por el usuario: se respetan
    for (const [i, uv] of pins) { X[i] = uv[0]; X[i + n] = uv[1]; fixSet.add(i); fixSet.add(i + n); }
  } else {   // dos vértices fijos: los más alejados (aprox.)
    let p0 = 0, p1 = 0, best = -1;
    for (let t = 0; t < 2; t++) { const A = V(m, verts[p0]); for (let i = 0; i < n; i++) { const d = len3(sub3(V(m, verts[i]), A)); if (d > best) { best = d; p1 = i; } } if (t === 0) { p0 = p1; best = -1; } }
    if (p0 === p1) p1 = (p0 + 1) % n;
    X[p1] = best || 1;
    for (const i of [p0, p1]) { fixSet.add(i); fixSet.add(i + n); }
  }
  const fixed = (i) => fixSet.has(i);
  const Ax = (x, out) => { out.fill(0); const r = new Float64Array(2 * rows.length); rows.forEach((R, t) => { let re = 0, im = 0; for (let c = 0; c < 3; c++) { const u = x[R.j[c]], v = x[R.j[c] + n]; re += R.a[c] * u - R.b[c] * v; im += R.b[c] * u + R.a[c] * v; } r[2 * t] = re; r[2 * t + 1] = im; }); rows.forEach((R, t) => { const re = r[2 * t], im = r[2 * t + 1]; for (let c = 0; c < 3; c++) { out[R.j[c]] += R.a[c] * re + R.b[c] * im; out[R.j[c] + n] += -R.b[c] * re + R.a[c] * im; } }); return out; };
  // gradiente conjugado sobre las incógnitas libres (AᵀA x = 0 con los fijos puestos)
  const tmp = new Float64Array(2 * n), rr = Ax(X, new Float64Array(2 * n)).map((v, i) => fixed(i) ? 0 : -v);
  const pp = rr.slice(); let rs = rr.reduce((s, v) => s + v * v, 0);
  for (let it = 0; it < Math.min(4000, 40 * n) && rs > 1e-14; it++) {
    const pz = pp.map((v, i) => fixed(i) ? 0 : v), Ap = Ax(pz, tmp).map((v, i) => fixed(i) ? 0 : v);
    const pAp = pz.reduce((s, v, i) => s + v * Ap[i], 0); if (Math.abs(pAp) < 1e-20) break;
    const al = rs / pAp;
    for (let i = 0; i < 2 * n; i++) if (!fixed(i)) { X[i] += al * pz[i]; rr[i] -= al * Ap[i]; }
    const rn = rr.reduce((s, v) => s + v * v, 0); for (let i = 0; i < 2 * n; i++) pp[i] = rr[i] + (rn / rs) * pp[i]; rs = rn;
  }
  return new Map(verts.map((v, i) => [v, [X[i], X[i + n]]]));
}
const area3 = (m, f) => { let s = 0; for (let k = 1; k < f.length - 1; k++) { const a = V(m, f[0]), e1 = sub3(V(m, f[k]), a), e2 = sub3(V(m, f[k + 1]), a); s += len3([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]) / 2; } return s; };
const area2 = (uv) => { let s = 0; for (let k = 0; k < uv.length; k++) { const a = uv[k], b = uv[(k + 1) % uv.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };
function ensureFuv(m) { if (!Array.isArray(m.fuv) || m.fuv.length !== m.f.length) { const old = m.fuv || []; m.fuv = m.f.map((f, i) => Array.isArray(old[i]) && old[i].length === f.length ? old[i] : null); } return m.fuv; }
/** escala cada isla a su tamaño real (misma densidad) y las acomoda en el cuadro 0..1 */
export function packIslands(m, islands, margin = 0.02) {
  const fuv = ensureFuv(m), boxes = [];
  let a3 = 0, a2 = 0;
  for (const isl of islands) for (const fi of isl) { a3 += area3(m, m.f[fi]); a2 += Math.abs(area2(fuv[fi])); }
  const k = a2 > 1e-12 ? Math.sqrt(a3 / a2) : 1;
  for (const isl of islands) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const fi of isl) for (const p of fuv[fi]) { p[0] *= k; p[1] *= k; x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
    let w = x1 - x0, hh = y1 - y0;
    if (w > hh * 1.0001) { for (const fi of isl) for (const p of fuv[fi]) { const u = p[0]; p[0] = p[1]; p[1] = u; } [x0, y0, w, hh] = [y0, x0, hh, w]; }   // más alto que ancho: ocupa mejor las filas
    boxes.push({ isl, x0, y0, w, h: hh });
  }
  boxes.sort((A, B) => B.h - A.h);
  const total = boxes.reduce((s, b) => s + (b.w + margin) * (b.h + margin), 0), side = Math.sqrt(total) * 1.05;
  let x = 0, y = 0, row = 0, W = 0, H = 0;
  for (const b of boxes) {
    if (x > 0 && x + b.w > side) { x = 0; y += row + margin; row = 0; }
    b.ox = x - b.x0; b.oy = y - b.y0; x += b.w + margin; row = Math.max(row, b.h); W = Math.max(W, x); H = Math.max(H, y + row);
  }
  const s = (1 - 2 * margin) / Math.max(W, H, 1e-9);
  for (const b of boxes) for (const fi of b.isl) for (const p of fuv[fi]) { p[0] = margin + (p[0] + b.ox) * s; p[1] = margin + (p[1] + b.oy) * s; }
}
/** Desplegar: corta por las costuras y aplana cada isla */
export function unwrap(m, faceIdx) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m), islands = uvIslands(m, faces);
  const pins = new Set(m.uvPins || []), free = [];
  for (const isl of islands) {
    // vértices fijados de esta isla (📌 en el editor UV): conservan su lugar y la isla no se reacomoda
    const pinned = new Map();
    for (const fi of isl) m.f[fi].forEach((v, k) => { if (pins.has(fi + ':' + k) && fuv[fi]?.[k]) pinned.set(v, [...fuv[fi][k]]); });
    const usePins = pinned.size >= 2;
    const map = lscm(m, isl, usePins ? pinned : null);
    for (const fi of isl) fuv[fi] = m.f[fi].map(v => [...(map.get(v) || [NaN, NaN])]);
    // seguro: si el despliegue salió aplastado o inválido (caras repetidas, vértices sueltos…), proyección plana de la isla
    if (!usePins) {
      let a2 = 0, a3 = 0, bad = false;
      for (const fi of isl) { const u = fuv[fi]; if (u.some(p => !isFinite(p[0]) || !isFinite(p[1]))) { bad = true; break; } a2 += Math.abs(area2(u)); a3 += area3(m, m.f[fi]); }
      const L2 = (() => { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const fi of isl) for (const p of fuv[fi]) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } return Math.max(x1 - x0, y1 - y0) ** 2; })();
      if (bad || a3 > 1e-9 && (a2 < 1e-9 || a2 / Math.max(L2, 1e-12) < 0.002)) planar(m, isl);
    }
    if (usePins) continue;
    if (isl.reduce((s, fi) => s + area2(fuv[fi]), 0) < 0) for (const fi of isl) for (const p of fuv[fi]) p[0] = -p[0];   // si quedó espejada, se voltea
    free.push(isl);
  }
  if (free.length) packIslands(m, free);
  return islands.length;
}
/** proyección plana de un grupo de caras sobre el plano de su normal media */
function planar(m, faces, nrm) {
  const n = nrm || faces.reduce((s, fi) => { const q = faceNormal(m, m.f[fi]); return [s[0] + q[0], s[1] + q[1], s[2] + q[2]]; }, [0, 0, 0]);
  const L = len3(n) || 1, N = [n[0] / L, n[1] / L, n[2] / L], up = Math.abs(N[1]) > 0.9 ? [0, 0, -1] : [0, 1, 0];
  let X = [up[1] * N[2] - up[2] * N[1], up[2] * N[0] - up[0] * N[2], up[0] * N[1] - up[1] * N[0]]; const lx = len3(X); X = X.map(v => v / lx);
  const Y = [N[1] * X[2] - N[2] * X[1], N[2] * X[0] - N[0] * X[2], N[0] * X[1] - N[1] * X[0]];
  const fuv = ensureFuv(m);
  for (const fi of faces) fuv[fi] = m.f[fi].map(v => { const p = V(m, v); return [p[0] * X[0] + p[1] * X[1] + p[2] * X[2], p[0] * Y[0] + p[1] * Y[1] + p[2] * Y[2]]; });
}
/** proyección inteligente: agrupa caras por dirección (límite de ángulo) y proyecta cada grupo */
export function smartProject(m, faceIdx, angle = 66) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), groups = smartGroups(m, faces, angle);
  for (const g of groups) planar(m, g);
  packIslands(m, groups);
  return groups.length;
}
function smartGroups(m, faces, angle) {
  const cos = Math.cos(angle * Math.PI / 180), groups = [];
  const byEdge = new Map(); for (const fi of faces) { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); (byEdge.get(k) || byEdge.set(k, []).get(k)).push(fi); } }
  const seen = new Set();
  for (const fi of faces) {
    if (seen.has(fi)) continue;
    const n0 = faceNormal(m, m.f[fi]), g = [], st = [fi]; seen.add(fi);
    while (st.length) { const c = st.pop(); g.push(c); const f = m.f[c]; for (let i = 0; i < f.length; i++) for (const o of byEdge.get(ekey(f[i], f[(i + 1) % f.length])) || []) { if (seen.has(o)) continue; const q = faceNormal(m, m.f[o]); if (q[0] * n0[0] + q[1] * n0[1] + q[2] * n0[2] >= cos) { seen.add(o); st.push(o); } } }
    groups.push(g);
  }
  return groups;
}
export function cubeProject(m, faceIdx, size = 1) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m);
  for (const fi of faces) { const f = m.f[fi], n = faceNormal(m, f), ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]); fuv[fi] = f.map(v => { const p = V(m, v); return (ay >= ax && ay >= az ? [p[0], p[2]] : ax >= az ? [p[2], p[1]] : [p[0], p[1]]).map(c => c / size + 0.5); }); }
}
export function cylinderProject(m, faceIdx) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m);
  let y0 = Infinity, y1 = -Infinity; for (const fi of faces) for (const v of m.f[fi]) { y0 = Math.min(y0, m.v[v * 3 + 1]); y1 = Math.max(y1, m.v[v * 3 + 1]); }
  for (const fi of faces) { const uv = m.f[fi].map(v => [Math.atan2(m.v[v * 3], m.v[v * 3 + 2]) / (2 * Math.PI) + 0.5, (m.v[v * 3 + 1] - y0) / Math.max(1e-6, y1 - y0)]); fixWrap(uv); fuv[fi] = uv; }
}
export function sphereProject(m, faceIdx) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m);
  const c = [0, 0, 0]; let n = 0; for (const fi of faces) for (const v of m.f[fi]) { c[0] += m.v[v * 3]; c[1] += m.v[v * 3 + 1]; c[2] += m.v[v * 3 + 2]; n++; } c.forEach((_, i) => c[i] /= n || 1);
  for (const fi of faces) { const uv = m.f[fi].map(v => { const p = sub3(V(m, v), c), L = len3(p) || 1; return [Math.atan2(p[0], p[2]) / (2 * Math.PI) + 0.5, Math.acos(Math.max(-1, Math.min(1, p[1] / L))) / Math.PI * -1 + 1]; }); fixWrap(uv); fuv[fi] = uv; }
}
function fixWrap(uv) { const us = uv.map(p => p[0]); if (Math.max(...us) - Math.min(...us) > 0.5) for (const p of uv) if (p[0] < 0.5) p[0] += 1; }
/** proyectar desde la vista: project(p) → [x, y] en pantalla normalizada */
export function viewProject(m, faceIdx, project) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m);
  for (const fi of faces) fuv[fi] = m.f[fi].map(v => project(V(m, v)));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const fi of faces) for (const p of fuv[fi]) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  const s = 1 / Math.max(x1 - x0, y1 - y0, 1e-9);
  for (const fi of faces) for (const p of fuv[fi]) { p[0] = (p[0] - x0) * s; p[1] = (p[1] - y0) * s; }
}
/** restablecer: cada cara ocupa todo el cuadro 0..1 */
export function resetUV(m, faceIdx) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), fuv = ensureFuv(m);
  for (const fi of faces) { const k = m.f[fi].length; fuv[fi] = m.f[fi].map((_, i) => k === 4 ? [[0, 0], [1, 0], [1, 1], [0, 1]][i] : [0.5 + 0.5 * Math.cos(i / k * 2 * Math.PI), 0.5 + 0.5 * Math.sin(i / k * 2 * Math.PI)]); }
}
export function clearUV(m, faceIdx) { if (!m.fuv) return; if (!faceIdx?.length) { delete m.fuv; return; } for (const fi of faceIdx) m.fuv[fi] = null; if (m.fuv.every(x => !x)) delete m.fuv; }
/** costuras automáticas: bordes entre grupos de caras con distinta dirección (como en la proyección inteligente) */
export function seamsFromAngles(m, faceIdx, angle = 66) {
  const faces = faceIdx?.length ? faceIdx : m.f.map((_, i) => i), groups = smartGroups(m, faces, angle), gid = new Map();
  groups.forEach((g, i) => g.forEach(fi => gid.set(fi, i)));
  const owner = new Map(), seams = [];
  for (const fi of faces) { const f = m.f[fi]; for (let i = 0; i < f.length; i++) { const k = ekey(f[i], f[(i + 1) % f.length]); if (owner.has(k) && owner.get(k) !== gid.get(fi)) seams.push(k); else owner.set(k, gid.get(fi)); } }
  setSeams(m, seams, true);
  return seams.length;
}
