// Huesos (v3.14). Un objeto puede tener su propio esqueleto:
//   d.esqueleto = { huesos: [{ n: 'Hueso', p: -1, h: [x,y,z], c: [x,y,z] }] }
//   n = nombre, p = índice del padre (-1 = raíz; siempre menor que el propio índice),
//   h = cabeza y c = cola, en el espacio del objeto (sin su escala ni giro).
// Al construir el objeto, sus mallas pasan a ser mallas con piel (SkinnedMesh) y cada
// vértice toma el peso de los huesos más cercanos (pesos automáticos por cercanía).
// Los modelos que ya traen esqueleto usan el suyo; esto no los toca.
import * as THREE from 'three';

export const MAX_HUESOS = 48;            // un sombreador con piel guarda una matriz por hueso
export const MAX_VERTICES_PIEL = 60000;  // más que esto tarda demasiado en el celular

export function huesosValidos(H) {
  if (!Array.isArray(H)) return [];
  return H.slice(0, MAX_HUESOS).map((x, i) => ({
    n: String(x?.n || 'Hueso ' + (i + 1)).slice(0, 40),
    p: Number.isInteger(x?.p) && x.p >= 0 && x.p < i ? x.p : -1,   // padre antes que el hijo: sin ciclos
    h: (x?.h || [0, 0, 0]).slice(0, 3).map(v => +v || 0),
    c: (x?.c || [0, 1, 0]).slice(0, 3).map(v => +v || 0),
  }));
}
/** nombre que no se repite */
export function nombreLibre(H, base = 'Hueso') {
  const usados = new Set(H.map(x => x.n));
  if (!usados.has(base)) return base;
  let i = 2; while (usados.has(`${base}.${String(i).padStart(3, '0')}`)) i++;
  return `${base}.${String(i).padStart(3, '0')}`;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _v = new THREE.Vector3(), _ab = new THREE.Vector3();
function distSeg(p, a, b) {
  _ab.subVectors(b, a); const L2 = _ab.lengthSq();
  const t = L2 > 1e-12 ? Math.max(0, Math.min(1, _v.subVectors(p, a).dot(_ab) / L2)) : 0;
  return _v.copy(a).addScaledVector(_ab, t).distanceTo(p);
}

/** convierte las mallas del objeto en mallas con piel atadas a su esqueleto */
export function aplicarEsqueleto(g, d) {
  const H = huesosValidos(d.esqueleto?.huesos);
  g.userData.huesos = null; g.userData.esqueleto = null;
  if (!H.length) return;
  const bones = H.map(x => { const b = new THREE.Bone(); b.name = x.n; return b; });
  H.forEach((x, i) => {
    const b = bones[i];
    if (x.p < 0) { b.position.fromArray(x.h); g.add(b); }
    else { b.position.set(x.h[0] - H[x.p].h[0], x.h[1] - H[x.p].h[1], x.h[2] - H[x.p].h[2]); bones[x.p].add(b); }
  });
  g.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  const segs = H.map(x => [new THREE.Vector3(...x.h), new THREE.Vector3(...x.c)]);
  const mallas = [];
  g.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && !o.userData.editorOnly && o.geometry?.attributes?.position) mallas.push(o); });
  const gInv = new THREE.Matrix4().copy(g.matrixWorld).invert(), rel = new THREE.Matrix4();
  let total = 0;
  for (const m of mallas) {
    const pos = m.geometry.attributes.position;
    if (total + pos.count > MAX_VERTICES_PIEL) { console.warn('Esqueleto: malla sin piel (demasiados vértices)', m.name); window.nxLog?.('piel recortada', `${pos.count} vértices`); continue; }
    total += pos.count;
    const geo = m.geometry.clone();   // las geometrías de las primitivas son compartidas
    const n = pos.count, si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    rel.multiplyMatrices(gInv, m.matrixWorld);
    const dist = new Float32Array(H.length);
    for (let i = 0; i < n; i++) {
      _a.fromBufferAttribute(pos, i).applyMatrix4(rel);
      for (let j = 0; j < H.length; j++) dist[j] = distSeg(_a, segs[j][0], segs[j][1]);
      // los 4 más cercanos, con peso 1/d⁴ (suave entre huesos vecinos, firme lejos)
      const orden = [...dist.keys()].sort((x, y) => dist[x] - dist[y]).slice(0, 4);
      let suma = 0; const w = orden.map(j => { const v = 1 / Math.pow(dist[j] + 1e-3, 4); suma += v; return v; });
      orden.forEach((j, k) => { si[i * 4 + k] = j; sw[i * 4 + k] = w[k] / suma; });
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    const sm = new THREE.SkinnedMesh(geo, m.material);
    sm.name = m.name; sm.userData = { ...m.userData, pielDe: true };
    sm.position.copy(m.position); sm.quaternion.copy(m.quaternion); sm.scale.copy(m.scale);
    sm.castShadow = m.castShadow; sm.receiveShadow = m.receiveShadow; sm.renderOrder = m.renderOrder;
    sm.frustumCulled = false;   // la pose puede sacar partes de su caja de reposo
    const padre = m.parent; padre.add(sm); padre.remove(m);
    sm.updateMatrixWorld(true);
    sm.bind(skeleton, sm.matrixWorld);
  }
  g.userData.huesos = new Map(bones.map(b => [b.name, b]));
  g.userData.esqueleto = skeleton;
}

/** esqueleto inicial: una cadena de n huesos a lo alto del objeto */
export function esqueletoInicial(g, n = 2) {
  const caja = new THREE.Box3();
  g.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
  g.traverse(o => { if (o.isMesh && !o.userData.editorOnly && o.geometry) { o.geometry.computeBoundingBox?.(); const b = o.geometry.boundingBox; if (b) caja.union(b.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld))); } });
  if (caja.isEmpty()) caja.set(new THREE.Vector3(-0.5, 0, -0.5), new THREE.Vector3(0.5, 1, 0.5));
  const c = caja.getCenter(new THREE.Vector3()), y0 = caja.min.y, alto = Math.max(0.1, caja.max.y - caja.min.y);
  const H = [];
  for (let i = 0; i < n; i++) {
    const a = y0 + (alto * i) / n, b = y0 + (alto * (i + 1)) / n;
    H.push({ n: i === 0 ? 'Raíz' : 'Hueso ' + i, p: i - 1, h: [r3(c.x), r3(a), r3(c.z)], c: [r3(c.x), r3(b), r3(c.z)] });
  }
  return H;
}
const r3 = (v) => Math.round(v * 1000) / 1000;

// ------------------------------------------------------------- vista en el editor
const MAT_HUESO = new THREE.LineBasicMaterial({ color: 0xdedede, depthTest: false, transparent: true, opacity: 0.95 });
const MAT_HUESO_SEL = new THREE.LineBasicMaterial({ color: 0xff9a1a, depthTest: false, transparent: true });
/** forma de hueso (octaedro de alambre) de la cabeza a la cola, en el espacio del hueso */
function forma(largo, dir) {
  const L = Math.max(0.02, largo), r = L * 0.1, q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const P = [[0, 0, 0], [r, L * 0.15, r], [-r, L * 0.15, r], [-r, L * 0.15, -r], [r, L * 0.15, -r], [0, L, 0]].map(p => new THREE.Vector3(...p).applyQuaternion(q));
  const idx = [0, 1, 0, 2, 0, 3, 0, 4, 1, 2, 2, 3, 3, 4, 4, 1, 5, 1, 5, 2, 5, 3, 5, 4];
  return new THREE.BufferGeometry().setFromPoints(idx.map(i => P[i]));
}
/** pone (o quita) la vista de los huesos del objeto; sel = nombre del hueso elegido */
export function vistaHuesos(g, d, sel, mostrar = true) {
  if (!g) return;
  const hs = g.userData.huesos || (() => { const m = new Map(); g.traverse(o => { if (o.isBone && o.name) m.set(o.name, o); }); return m; })();
  for (const b of hs.values()) {
    const v = b.userData.vista;
    if (!mostrar) { if (v) { b.remove(v); v.geometry.dispose(); b.userData.vista = null; } continue; }
    if (!v) {
      const H = huesosValidos(d?.esqueleto?.huesos), x = H.find(h => h.n === b.name);
      let dir, largo;
      if (x) { dir = new THREE.Vector3(x.c[0] - x.h[0], x.c[1] - x.h[1], x.c[2] - x.h[2]); largo = dir.length(); }
      else { const hijo = b.children.find(c => c.isBone); dir = hijo ? hijo.position.clone() : new THREE.Vector3(0, 0.1, 0); largo = dir.length() || 0.1; }
      if (dir.lengthSq() < 1e-10) dir.set(0, 1, 0);
      const ls = new THREE.LineSegments(forma(largo, dir), MAT_HUESO);
      ls.userData.editorOnly = true; ls.renderOrder = 998; ls.frustumCulled = false;
      b.add(ls); b.userData.vista = ls;
    }
    b.userData.vista.material = b.name === sel ? MAT_HUESO_SEL : MAT_HUESO;
  }
}
