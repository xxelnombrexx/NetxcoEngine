// Dibujo de las calles y los semáforos (v3.28). Cada calle es UNA malla (calzada, líneas, veredas y su parte de los cruces) con
// colores por vértice y un material común. Cada semáforo son dos: los postes y las luces, que solo cambian sus colores.
// La red se arma con todas las calles de la escena a la vez, porque un cruce depende de las que se tocan.
import * as THREE from 'three';
import { armarRed, esquina, fondo, FONDO, ALTO_VEREDA, PASO_ANCHO } from './calles.js';
import { r32Material } from '../map/retro32.js';

const COL = { asfalto: [0.115, 0.12, 0.13], linea: [0.78, 0.78, 0.74], vereda: [0.42, 0.41, 0.39], borde: [0.27, 0.265, 0.25], poste: [0.09, 0.095, 0.1] };
const COL_LINEA = Math.fround(COL.linea[0]);
let MAT = null, LUZ = null;
function material() {
  if (!MAT) { const m = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }); m.userData.sharedMat = true; m.name = 'Calles'; MAT = r32Material(m, { affine: false }) || m; MAT.userData.sharedMat = true; }
  return MAT;
}
function materialLuz() { if (!LUZ) { LUZ = new THREE.MeshBasicMaterial({ vertexColors: true }); LUZ.userData.sharedMat = true; } return LUZ; }

class Pincel {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  v(x, y, z, c, nx = 0, ny = 1, nz = 0) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); return this.p.length / 3 - 1; }
  tri(a, b, c) {   // siempre mirando hacia arriba
    const p = this.p, ux = p[b * 3] - p[a * 3], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vz = p[c * 3 + 2] - p[a * 3 + 2]; if (uz * vx - ux * vz >= 0) this.i.push(a, b, c); else this.i.push(a, c, b);
  }
  /** franja entre dos bordes con la misma cantidad de puntos */
  franja(A, B, c, dy = 0) {
    let a0 = -1, b0 = -1; for (let i = 0; i < A.length; i++) { const a = this.v(A[i].x, A[i].y + dy, A[i].z, c), b = this.v(B[i].x, B[i].y + dy, B[i].z, c); if (i) { this.tri(a0, b0, b); this.tri(a0, b, a); } a0 = a; b0 = b; }
  }
  /** canto vertical de la vereda, visible por los dos lados */
  canto(A, dy, c) {
    for (let i = 0; i + 1 < A.length; i++) {
      const p = A[i], q = A[i + 1], l = Math.hypot(q.x - p.x, q.z - p.z); if (l < 1e-3) continue; const nx = (q.z - p.z) / l, nz = -(q.x - p.x) / l;
      for (const s of [1, -1]) { const a = this.v(p.x, p.y, p.z, c, nx * s, 0, nz * s), b = this.v(q.x, q.y, q.z, c, nx * s, 0, nz * s), d = this.v(q.x, q.y + dy, q.z, c, nx * s, 0, nz * s), e = this.v(p.x, p.y + dy, p.z, c, nx * s, 0, nz * s); if (s > 0) this.i.push(a, d, b, a, e, d); else this.i.push(a, b, d, a, d, e); }
    }
  }
  caja(x0, y0, z0, x1, y1, z1, c, M) {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); g.applyMatrix4(M); const o = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal;
    for (let i = 0; i < P.count; i++) this.v(P.getX(i), P.getY(i), P.getZ(i), c, N.getX(i), N.getY(i), N.getZ(i)); for (const k of g.index.array) this.i.push(k + o); g.dispose();
  }
  malla(inv, mat) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.p.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.applyMatrix4(inv); g.computeBoundingSphere(); return new THREE.Mesh(g, mat);
  }
}
const DL = 0.018;   // las líneas van 18 mm sobre el asfalto
/** una marca pintada de s0 a s1, entre k0 y k1 metros a la derecha del eje */
function marca(P, L, s0, s1, k0, k1) {
  const q = L.parte(Math.max(0, s0), Math.min(L.len, s1)); if (q.len > 0.05) P.franja(q.corrida(k0).p, q.corrida(k1).p, COL.linea, DL);
}
function rayas(P, L, s0, s1, k, largo, hueco) { for (let s = s0; s < s1 - 0.4; s += largo + hueco) marca(P, L, s, Math.min(s1, s + largo), k - 0.07, k + 0.07); }

/** los costados: sobre un terreno, un borde que baja hasta el pasto; en un puente, el canto y la cara de abajo */
function lados(P, A, B, K, terreno) {
  if (!terreno && !K.puente) return; const g = K.puente ? 0.45 : 2; P.canto(A, -g, COL.borde); if (B) P.canto(B, -g, COL.borde); if (!K.puente || !B) return;
  const k = P.i.length; P.franja(A, B, COL.borde, -g); for (let i = k; i < P.i.length; i += 3) { const t = P.i[i]; P.i[i] = P.i[i + 1]; P.i[i + 1] = t; } for (const n of new Set(P.i.slice(k))) P.n[n * 3 + 1] = -1;
}
function pintarTramo(P, e, conLuz, terreno) {
  const L = e.eje, c = e.c, h = c.h, v = c.vereda, d = L.corrida(h).p, i = L.corrida(-h).p;
  P.franja(d, i, COL.asfalto);
  if (v > 0) for (const s of [1, -1]) { const a = s > 0 ? d : i, b = L.corrida(s * (h + v)).p; P.franja(a, b, COL.vereda, ALTO_VEREDA); P.canto(a, ALTO_VEREDA, COL.borde); P.canto(b, ALTO_VEREDA, COL.borde); }
  lados(P, L.corrida(h + v).p, L.corrida(-h - v).p, e.K, terreno);
  // líneas: entre los pasos de peatones
  const l0 = e.pasos.length && e.pasos[0].b === e.b0 ? e.pasos[0].s + PASO_ANCHO / 2 + 1 : 0.3, z = e.pasos[e.pasos.length - 1], l1 = z && z.b === e.b1 && e.b1 ? z.s - PASO_ANCHO / 2 - 1 : L.len - 0.3;
  if (!c.unico) rayas(P, L, l0, l1, 0, 2.4, 2.4);
  for (let k = 1; k < c.carriles; k++) for (const s of c.unico ? [1] : [1, -1]) rayas(P, L, l0, l1, c.unico ? k * c.ancho - h : s * k * c.ancho, 1.2, 3.6);
  for (const p of e.pasos) {   // paso de peatones: franjas a lo largo de la calle
    const n = Math.max(2, Math.floor((h * 2 - 0.4) / 1)), w = (h * 2) / n; for (let q = 0; q < n; q++) { const k = -h + (q + 0.5) * w; marca(P, L, p.s - PASO_ANCHO / 2, p.s + PASO_ANCHO / 2, k - w * 0.26, k + w * 0.26); }
  }
  for (const dir of [0, 1]) for (const l of e.car[dir]) {   // línea de detención de los que tienen que parar
    const para = l.b.grado > 2 && (!l.brazo.manda || conLuz.has(l.b)), S = []; if (para) S.push(l.fin); for (const q of l.pasos) if (!q.p.b) S.push(q.s - PASO_ANCHO / 2 - 1);
    for (const s of S) { const t = s / l.len * L.len, a = dir ? L.len - t : t, k = ((l.i + 0.5) * c.ancho - (c.unico ? h : 0)) * (dir ? -1 : 1), w = c.ancho / 2 - 0.12; marca(P, L, a - 0.17, a + 0.17, k - w, k + w); }
  }
}
function pintarNodo(P, n, terreno) {
  const B = n.brazos, borde = [], bajo = []; if (!B.length) return;
  if (B.length === 1) {
    const b = B[0]; if (!b.fondo) return; const q = fondo(n, b, b.h + FONDO), o = fondo(n, b, b.h + FONDO + b.v);
    abanico(P, n, q); if (b.v > 0) { P.franja(q, o, COL.vereda, ALTO_VEREDA); P.canto(q, ALTO_VEREDA, COL.borde); P.canto(o, ALTO_VEREDA, COL.borde); } lados(P, b.v > 0 ? o : q, null, b.e.K, terreno); if (b.e.K.puente) abanico(P, n, o, true); return;
  }
  for (let i = 0; i < B.length; i++) {
    const a = B[i], b = B[(i + 1) % B.length], q = esquina(n, a, b, a.h, b.h); borde.push(...q);
    const o = esquina(n, a, b, a.h + a.v, b.h + b.v); lados(P, o, null, a.e.K, terreno); bajo.push(...o);
    if (a.v > 0 || b.v > 0) { P.franja(q, o, COL.vereda, ALTO_VEREDA); P.canto(q, ALTO_VEREDA, COL.borde); P.canto(o, ALTO_VEREDA, COL.borde); }
  }
  abanico(P, n, borde); if (B.every(b => b.e.K.puente)) abanico(P, n, bajo, true);
}
function abanico(P, n, B, abajo = false) {
  let x = 0, z = 0, y = 0; for (const p of B) { x += p.x; z += p.z; y += p.y; } x /= B.length; z /= B.length; y = Math.max(y / B.length, n.y + 0.03);
  if (abajo) { const k = P.i.length, c = P.v(x, y - 0.45, z, COL.borde, 0, -1, 0); let a = P.v(B[B.length - 1].x, B[B.length - 1].y - 0.45, B[B.length - 1].z, COL.borde, 0, -1, 0); for (const p of B) { const b = P.v(p.x, p.y - 0.45, p.z, COL.borde, 0, -1, 0); P.tri(c, a, b); a = b; } for (let i = k; i < P.i.length; i += 3) { const t = P.i[i]; P.i[i] = P.i[i + 1]; P.i[i + 1] = t; } return; }
  const c = P.v(x, y, z, COL.asfalto); let a = P.v(B[B.length - 1].x, B[B.length - 1].y, B[B.length - 1].z, COL.asfalto); for (const p of B) { const b = P.v(p.x, p.y, p.z, COL.asfalto); P.tri(c, a, b); a = b; }
}

// ---------------- semáforos ----------------
const LUCES = { v: [0.1, 1, 0.3], a: [1, 0.68, 0.05], r: [1, 0.08, 0.05] }, NO = { v: [0.02, 0.1, 0.04], a: [0.1, 0.07, 0.01], r: [0.12, 0.015, 0.015] };
/** a qué cruce (o paso de peatones) atiende un semáforo puesto en (x, z): { n } | { p } | null */
export function destinoSemaforo(R, x, z, y = 0, ocupados = null) {
  let m = null, d0 = 16; for (const n of R.nodos) { if (n.grado < 3 || ocupados?.has(n)) continue; const d = Math.hypot(n.x - x, n.z - z); if (d < d0 && Math.abs(n.y - y) < 6) { d0 = d; m = { n }; } }
  if (m) return m;
  for (const p of R.pasos) { if (p.b || ocupados?.has(p)) continue; const q = p.e.eje.en(p.s, {}), d = Math.hypot(q.x - x, q.z - z); if (d < d0 && Math.abs(q.y - y) < 6) { d0 = d; m = { p }; } }
  return m;
}
/** una cabeza por cada sentido que llega: { x, z, y, ang, brazo|carril } */
function cabezas(D) {
  const l = [], una = (car, brazo, dir) => { const c = car[0], e = c.e, L = c.L, h = car.length * e.c.ancho - (c.i + 0.5) * e.c.ancho + 0.55, q = L.en(brazo ? c.fin : c.pasos.find(q => q.p === D.p).s - 2.3, {}); l.push({ x: q.x - q.dz * h, z: q.z + q.dx * h, y: q.y, ang: Math.atan2(-q.dx, -q.dz), clave: brazo || dir, h }); };
  if (D.n) for (const b of D.n.brazos) { const c = b.e.car[b.f ? 0 : 1]; if (c.length) una(c, b); }
  else for (const dir of [0, 1]) if (D.p.e.car[dir].length) una(D.p.e.car[dir], null, dir);
  return l;
}
function armarSemaforo(g, D, inv) {
  const P = new Pincel(), Q = new Pincel(), S = { destino: D, partes: [], malla: null };
  const lista = D ? cabezas(D) : [{ x: g.position.x, y: g.position.y, z: g.position.z, ang: g.rotation.y, clave: null, h: 0 }], M = new THREE.Matrix4();
  for (const c of lista) {
    M.makeRotationY(c.ang).setPosition(c.x, c.y, c.z);   // mira hacia los autos que llegan
    P.caja(-0.06, 0, -0.06, 0.06, 3.1, 0.06, COL.poste, M); P.caja(-0.2, 2.2, -0.14, 0.2, 3.3, 0.16, COL.poste, M);
    for (const [k, y] of [['r', 3.1], ['a', 2.75], ['v', 2.4]]) { const o = Q.p.length / 3; Q.caja(-0.12, y - 0.12, 0.16, 0.12, y + 0.12, 0.22, NO[k], M); S.partes.push({ clave: c.clave, k, o, n: Q.p.length / 3 - o }); }
  }
  const a = P.malla(inv, material()), b = Q.malla(inv, materialLuz()); a.castShadow = true; S.malla = b; g.add(a, b); g.userData.semaforo = S; encender(S, () => 'r');
}
/** pinta las luces: luz(clave) devuelve 'v', 'a', 'r' o '' (apagada) */
export function encender(S, luz) {
  const A = S.malla.geometry.attributes.color; for (const p of S.partes) { const c = luz(p.clave) === p.k ? LUCES[p.k] : NO[p.k]; for (let i = 0; i < p.n; i++) A.setXYZ(p.o + i, c[0], c[1], c[2]); } A.needsUpdate = true;
}

// ---------------- la escena ----------------
const _v = new THREE.Vector3();
/** los puntos de una calle, en el mundo */
export function puntosMundo(g) { g.updateMatrixWorld(); return (g.userData.entity.calle?.pts || []).map(p => { _v.set(+p[0] || 0, 0, +p[1] || 0).applyMatrix4(g.matrixWorld); return { x: _v.x, y: _v.y, z: _v.z, paso: !!p[2] }; }); }

export class Calles {
  constructor(app) { this.app = app; this.red = null; this.firma = ''; this.ms = 0; for (const e of ['scene', 'entity', 'transform']) app.on(e, () => this.pedir()); }
  /** al arrastrar llegan muchos avisos seguidos: una red grande se rearma como mucho 8 veces por segundo, y menos si tarda, para que el dedo siga fluido */
  pedir() { if (this._pide) return; this._pide = true; const ya = () => { this._pide = false; if (!this.app.playing) this.armar(); }; if (this.ms > 8) setTimeout(ya, Math.min(1500, Math.max(120, this.ms * 3))); else queueMicrotask(ya); }
  hay() { for (const g of this.app.objects.values()) { const t = g.userData.entity.type; if (t === 'calle' || t === 'semaforo') return true; } return false; }
  /** vuelve a armar la red si algo cambió */
  armar(fuerza = false) {
    const app = this.app; if (!this.hay()) { this.red = null; this.firma = ''; return null; }
    const O = [...app.objects.values()], C = O.filter(g => g.userData.entity.type === 'calle' && g.userData.entity.visible !== false), S = O.filter(g => g.userData.entity.type === 'semaforo'), T = O.filter(g => ['terreno', 'mapa'].includes(g.userData.entity.type) && g.userData.city && g.userData.entity.visible !== false);
    let f = ''; for (const g of [...C, ...S]) f += g.uuid + JSON.stringify(g.userData.entity.calle ?? '') + g.position.toArray() + g.rotation.toArray() + g.scale.toArray() + '|'; for (const g of T) f += g.children[0]?.uuid + g.position.toArray() + '|';
    if (!fuerza && f === this.firma && ![...C, ...S].some(g => !g.userData.vacia && !g.children.length)) return this.red; this.firma = f; const t0 = performance.now();
    const alturas = T.map(g => { const c = g.userData.city; g.updateMatrixWorld(true); c.collide?.sync?.(c.root); return c.collide; }).filter(Boolean);
    const R = this.red = armarRed(C.map(g => ({ id: g.userData.entity.id, d: g.userData.entity, pts: puntosMundo(g) })), alturas.length ? (x, z) => { let y = -Infinity; for (const c of alturas) y = Math.max(y, c.heightAt(x, z)); return y + 0.02; } : null);
    // el semáforo más cercano manda; los demás quedan sin cruce
    const luz = new Map(), ocupados = new Set(); for (const g of S) { if (g.userData.entity.visible === false) continue; const D = destinoSemaforo(R, g.position.x, g.position.z, g.position.y, ocupados); if (D) { luz.set(g, D); ocupados.add(D.n || D.p); } }
    const P = new Map(C.map(g => [g.userData.entity.id, new Pincel()]));
    for (const e of R.tramos) pintarTramo(P.get(e.K.id), e, ocupados, R.terreno); for (const n of R.nodos) if (n.brazos.length) pintarNodo(P.get([...n.brazos].sort((a, b) => b.h - a.h)[0].e.K.id), n, R.terreno);
    for (const g of [...C, ...S]) { this.limpiar(g); g.updateMatrixWorld(); const inv = g.matrixWorld.clone().invert(); if (g.userData.entity.type === 'semaforo') armarSemaforo(g, luz.get(g) || null, inv); else { const p = P.get(g.userData.entity.id); if (p.i.length) { const m = p.malla(inv, material()); m.receiveShadow = true; g.add(m); } g.userData.vacia = !p.i.length; } }
    this.ms = performance.now() - t0; if (this.ms > 50) window.nxLog?.('calles', `${C.length} calles, ${R.nodos.length} cruces y puntas, ${this.ms | 0} ms`); this.app.engine.invalidate?.(); return R;
  }
  /** el suelo de las calles, para la partida y para ver por dónde se camina. null si no hay */
  suelo() { const l = this.red ? [...this.app.objects.values()].filter(g => g.userData.entity.type === 'calle' && g.userData.entity.visible !== false && g.children.length) : []; return l.length ? new SueloCalles(l) : null; }
  limpiar(g) { for (const o of [...g.children]) if (o.isMesh && !o.userData.editorOnly) { g.remove(o); o.geometry.dispose(); } g.userData.semaforo = null; }
}

// ---------------- el suelo ----------------
const CEL = 4;
/** Las calles también son suelo: se camina y se maneja sobre ellas aunque debajo no haya nada (mismas funciones que un terreno) */
export class SueloCalles {
  constructor(grupos) {
    this.q = new Map(); this.t = []; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    for (const g of grupos) for (const o of g.children) {
      if (!o.isMesh) continue; o.updateWorldMatrix(true, false); const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, C = o.geometry.attributes.color, I = o.geometry.index.array;
      for (let i = 0; i < I.length; i += 3) {
        if (N.getY(I[i]) < 0.5 || C.getX(I[i]) === COL_LINEA) continue;   // cantos y pintura no cuentan
        a.fromBufferAttribute(P, I[i]).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(P, I[i + 1]).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(P, I[i + 2]).applyMatrix4(o.matrixWorld);
        const D = (b.z - c.z) * (a.x - c.x) + (c.x - b.x) * (a.z - c.z); if (Math.abs(D) < 1e-6) continue; const k = this.t.length; this.t.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, 1 / D);
        for (let x = Math.floor(Math.min(a.x, b.x, c.x) / CEL); x <= Math.floor(Math.max(a.x, b.x, c.x) / CEL); x++) for (let z = Math.floor(Math.min(a.z, b.z, c.z) / CEL); z <= Math.floor(Math.max(a.z, b.z, c.z) / CEL); z++) { const w = x * 65536 + z, l = this.q.get(w); if (l) l.push(k); else this.q.set(w, [k]); }
      }
    }
    this._v = new THREE.Vector3();
  }
  groundAt(x, z, r = 0, tope = Infinity) {
    const l = this.q.get(Math.floor(x / CEL) * 65536 + Math.floor(z / CEL)); if (!l) return -Infinity; const T = this.t; let m = -Infinity;
    for (let i = 0; i < l.length; i++) { const k = l[i], cx = T[k + 6], cz = T[k + 8], u = ((T[k + 5] - cz) * (x - cx) + (cx - T[k + 3]) * (z - cz)) * T[k + 9], v = ((cz - T[k + 2]) * (x - cx) + (T[k] - cx) * (z - cz)) * T[k + 9]; if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue; const y = T[k + 1] * u + T[k + 4] * v + T[k + 7] * (1 - u - v); if (y > m && y <= tope) m = y; }
    return m;
  }
  heightAt(x, z) { return this.groundAt(x, z); }
  sync() {} collide() {} ceilingAt() { return Infinity; } insideBuilding() { return null; } blocked() { return false; }
  local(x, y, z) { return this._v.set(x, y, z); }
}
