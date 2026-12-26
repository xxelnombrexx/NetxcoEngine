// Calles dibujadas en el editor (v3.28): de los puntos de cada calle sale una red con cruces, carriles, veredas y pasos de peatones.
// - Solo cuentas: no toca la escena. Dibuja la red game/callesmalla.js y la recorre play/transito.js.
// - Donde dos calles se tocan hay un cruce, sin que nadie lo declare. El motor recorta las calles y une las veredas.
// - Un paso de peatones está al borde de cada cruce de 3 o más calles con vereda, y en cada punto marcado con 🚶.
export const CALLE_DEFAULTS = { pts: [[0, -20], [0, 20]], carriles: 1, sentido: 'doble', ancho: 3.2, vereda: 2, curva: 9, velocidad: 10, autos: 6, gente: 6, claseAuto: '', claseGente: '' };
export const SEMAFORO_DEFAULTS = { verde: 9, amarillo: 2.5, modo: 'turnos' };
export const PASO_ANCHO = 2.6;                 // largo de la franja del paso, a lo largo de la calle
const PASO_S = 2.4, LINEA = PASO_ANCHO / 2 + 1;  // el paso queda a 2,4 m del cruce; los autos paran 1 m antes de él
const JUNTA = 3.5, NIVEL = 2.5;                // puntos a menos de 3,5 m son el mismo cruce; con 2,5 m de desnivel pasa por arriba
const AL = 0.03;                               // la calzada va 3 cm sobre el suelo
export const ALTO_VEREDA = 0.05;
export const FONDO = 2;
const largoFondo = (h) => h + FONDO + Math.sqrt((h + FONDO) ** 2 - h * h);   // la vuelta redonda al final de una calle sin salida
const H = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), vuelta = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** los números de una calle, sin valores imposibles */
export function datosCalle(d) {
  const c = { ...CALLE_DEFAULTS, ...(d.calle || {}) };
  c.carriles = clamp(Math.round(+c.carriles || 1), 1, 3); c.ancho = clamp(+c.ancho || 3.2, 2.4, 6); c.vereda = clamp(+c.vereda || 0, 0, 8); c.curva = clamp(+c.curva || 0, 0, 40); c.velocidad = clamp(+c.velocidad || 10, 1, 40);
  c.pts = (Array.isArray(c.pts) ? c.pts : []).filter(p => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])); c.unico = c.sentido === 'unico';
  c.h = c.unico ? c.carriles * c.ancho / 2 : c.carriles * c.ancho;   // media calzada
  return c;
}
/** línea con largo acumulado: { x, z, y, c(largo hasta aquí) } */
export class Linea {
  constructor(p) { this.p = p; let c = 0; p.forEach((q, i) => { if (i) c += H(q.x - p[i - 1].x, q.z - p[i - 1].z); q.c = c; }); this.len = c; }
  tramo(s) { const p = this.p; let a = 0, b = p.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (p[m].c <= s) a = m; else b = m - 1; } return a; }
  /** punto a `s` metros del comienzo; fuera de la línea sigue derecho */
  en(s, o = {}) {
    const p = this.p, i = this.tramo(s), a = p[i], b = p[i + 1], L = b.c - a.c || 1e-6, t = (s - a.c) / L, u = clamp(t, 0, 1);
    o.x = a.x + (b.x - a.x) * t; o.z = a.z + (b.z - a.z) * t; o.y = a.y + (b.y - a.y) * u; o.dx = (b.x - a.x) / L; o.dz = (b.z - a.z) / L; return o;
  }
  cerca(x, z) {   // el punto de la línea más cercano: { s, d }
    let s = 0, d = Infinity; const p = this.p;
    for (let i = 0; i + 1 < p.length; i++) { const a = p[i], b = p[i + 1], ex = b.x - a.x, ez = b.z - a.z, L2 = ex * ex + ez * ez || 1e-9, t = clamp(((x - a.x) * ex + (z - a.z) * ez) / L2, 0, 1), q = H(x - a.x - ex * t, z - a.z - ez * t); if (q < d) { d = q; s = a.c + t * Math.sqrt(L2); } }
    return { s, d };
  }
  /** la misma línea corrida `k` metros a su derecha (al revés si `rev`) */
  corrida(k, rev = false) {
    const p = this.p, n = p.length, r = p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n - 1, i + 1)]; let dx = b.x - a.x, dz = b.z - a.z; const L = H(dx, dz) || 1; dx /= L; dz /= L;
      if (i && i < n - 1) { const l1 = H(q.x - a.x, q.z - a.z) || 1, c = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / l1, 0.5, 1); return { x: q.x - dz * k / c, z: q.z + dx * k / c, y: q.y }; }
      return { x: q.x - dz * k, z: q.z + dx * k, y: q.y };
    });
    return new Linea(rev ? r.reverse() : r);
  }
  parte(s0, s1) {
    const r = [this.en(s0, {})]; for (const q of this.p) if (q.c > s0 + 0.05 && q.c < s1 - 0.05) r.push({ x: q.x, z: q.z, y: q.y }); r.push(this.en(s1, {}));
    return new Linea(r.map(q => ({ x: q.x, z: q.z, y: q.y })));
  }
}
const _a = {}, _b = {};
const corte = (a, b, c, d) => {   // cruce de los segmentos ab y cd: [t, u] o null
  const rx = b.x - a.x, rz = b.z - a.z, sx = d.x - c.x, sz = d.z - c.z, D = rx * sz - rz * sx; if (Math.abs(D) < 1e-7) return null;
  const t = ((c.x - a.x) * sz - (c.z - a.z) * sx) / D, u = ((c.x - a.x) * rz - (c.z - a.z) * rx) / D; return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [t, u] : null;
};
const bez2 = (A, K, B, n) => { const r = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; r.push({ x: A.x * u * u + 2 * K.x * u * t + B.x * t * t, z: A.z * u * u + 2 * K.z * u * t + B.z * t * t, y: A.y * u + B.y * t }); } return r; };

/** redondea las esquinas de una línea de puntos */
function suave(P, radio) {
  if (P.length < 3 || !radio) return P;
  const r = [P[0]];
  for (let i = 1; i < P.length - 1; i++) {
    const a = P[i - 1], q = P[i], b = P[i + 1], la = H(a.x - q.x, a.z - q.z), lb = H(b.x - q.x, b.z - q.z), giro = Math.abs(vuelta(Math.atan2(q.z - a.z, q.x - a.x) - Math.atan2(b.z - q.z, b.x - q.x)));
    if (giro < 0.03) { r.push(q); continue; }
    const k = Math.min(radio * Math.tan(Math.min(giro, 2.6) / 2), la * 0.48, lb * 0.48), A = { x: q.x + (a.x - q.x) / la * k, z: q.z + (a.z - q.z) / la * k, y: q.y }, B = { x: q.x + (b.x - q.x) / lb * k, z: q.z + (b.z - q.z) / lb * k, y: q.y };
    const n = clamp(Math.ceil(giro / 0.2), 3, 10); for (const s of bez2(A, q, B, n)) r.push({ x: s.x, z: s.z, y: q.y });
  }
  r.push(P[P.length - 1]); return r;
}

/**
 * lista: [{ id, d (datos del elemento), pts: [{ x, z, y, paso }] en el mundo }] · suelo(x, z, y): altura del terreno
 * Devuelve { calles, nodos, tramos, carriles, uniones, pasos, sendas }
 */
export function armarRed(lista, suelo = null) {
  const alt = (x, z, y) => suelo ? Math.max(y, suelo(x, z, y)) : y;
  const calles = [], nodos = [];
  for (const o of lista) {
    const c = datosCalle(o.d), P = o.pts.filter((p, i, a) => !i || H(p.x - a[i - 1].x, p.z - a[i - 1].z) > 0.3); if (P.length < 2) continue;
    const L = new Linea(P.map(p => ({ ...p })));
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const p of P) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z); }
    calles.push({ id: o.id, c, L, y: P[0].y, caja: [x0 - 12, x1 + 12, z0 - 12, z1 + 12], cortes: [], autos: +c.autos || 0, gente: +c.gente || 0, vel: c.velocidad });
  }
  // ---- cruces
  const nodo = (x, z, y) => { for (const n of nodos) if (H(n.x - x, n.z - z) < JUNTA && Math.abs(n.y - y) < NIVEL) return n; const n = { id: nodos.length, x, z, y, brazos: [], uniones: [], sendas: [] }; nodos.push(n); return n; };
  const anota = (K, s, n) => {   // una calle no se corta dos veces en 5 m; cerca de su punta, el cruce es la punta
    if (s < 6) s = 0; else if (s > K.L.len - 6) s = K.L.len;
    const q = K.cortes.find(q => Math.abs(q.s - s) < 5 && (q.n === n || (q.s !== 0 && q.s !== K.L.len))); if (q) { if (s === 0 || s === K.L.len) q.s = s; return; }
    if ((s === 0 || s === K.L.len) && K.cortes.some(q => q.s === s)) return; K.cortes.push({ s, n });
  };
  for (let i = 0; i < calles.length; i++) for (let j = i; j < calles.length; j++) {
    const A = calles[i], B = calles[j], a = A.caja, b = B.caja; if (a[0] > b[1] || b[0] > a[1] || a[2] > b[3] || b[2] > a[3]) continue;
    for (let m = 0; m + 1 < A.L.p.length; m++) for (let k = i === j ? m + 2 : 0; k + 1 < B.L.p.length; k++) {
      const p = A.L.p[m], q = A.L.p[m + 1], r = B.L.p[k], s = B.L.p[k + 1], t = corte(p, q, r, s); if (!t) continue;
      const y1 = p.y + (q.y - p.y) * t[0], y2 = r.y + (s.y - r.y) * t[1]; if (Math.abs(y1 - y2) > NIVEL) continue;
      const n = nodo(p.x + (q.x - p.x) * t[0], p.z + (q.z - p.z) * t[0], y1); anota(A, p.c + (q.c - p.c) * t[0], n); anota(B, r.c + (s.c - r.c) * t[1], n);
    }
  }
  const puntas = []; for (const A of calles) for (const f of [0, 1]) puntas.push({ A, f, p: A.L.p[f ? A.L.p.length - 1 : 0], s: f ? A.L.len : 0 });
  for (const q of puntas) {   // una punta que llega a otra calle (o a su propio comienzo) se une a ella
    if (q.A.cortes.some(k => k.s === q.s)) continue;
    let mejor = null, d0 = Infinity;
    for (const B of calles) {
      if (q.p.x < B.caja[0] || q.p.x > B.caja[1] || q.p.z < B.caja[2] || q.p.z > B.caja[3]) continue;
      let r; if (B === q.A) { const o = q.f ? 0 : B.L.p.length - 1, e = B.L.p[o]; if (B.L.p.length < 4) continue; r = { s: q.f ? 0 : B.L.len, d: H(e.x - q.p.x, e.z - q.p.z) }; if (r.d > 4) continue; } else r = B.L.cerca(q.p.x, q.p.z);
      if (r.d > Math.max(4, B.c.h + 1.5) || r.d >= d0) continue; const e = B.L.en(r.s, {}); if (Math.abs(e.y - q.p.y) > NIVEL) continue; d0 = r.d; mejor = { B, s: r.s, e };
    }
    if (mejor) { let { B, s, e } = mejor; if (s < 6) { s = 0; e = B.L.p[0]; } else if (s > B.L.len - 6) { s = B.L.len; e = B.L.p[B.L.p.length - 1]; } const n = nodo(e.x, e.z, e.y); anota(B, s, n); anota(q.A, q.s, n); }
  }
  for (const q of puntas) if (!q.A.cortes.some(k => k.s === q.s)) { const n = { id: nodos.length, x: q.p.x, z: q.p.z, y: q.p.y, brazos: [], uniones: [], sendas: [] }; nodos.push(n); q.A.cortes.push({ s: q.s, n }); }
  // ---- tramos entre cruces
  let tramos = [];
  for (let vez = 0; vez < 12; vez++) {
    tramos = []; for (const n of nodos) n.brazos = [];
    for (const K of calles) {
      K.cortes.sort((a, b) => a.s - b.s);
      for (let i = 0; i + 1 < K.cortes.length; i++) {
        const a = K.cortes[i], b = K.cortes[i + 1]; if (b.s - a.s < 1 || (a.n === b.n && b.s - a.s < 40)) continue;
        const P = [{ x: a.n.x, z: a.n.z, y: a.n.y }], marcas = []; for (const q of K.L.p) { if (q.paso && q.c > a.s - 0.1 && q.c < b.s + 0.1) marcas.push(q); if (q.c > a.s + 0.6 && q.c < b.s - 0.6) P.push({ x: q.x, z: q.z, y: q.y }); }
        P.push({ x: b.n.x, z: b.n.z, y: b.n.y });
        const e = { id: tramos.length, K, c: K.c, n: [a.n, b.n], L: new Linea(suave(P, Math.max(K.c.curva, K.c.curva ? K.c.h + K.c.vereda + 1 : 0))), marcas, q: [0, 0], pasos: [], car: [[], []] };
        if (e.L.len < 0.5) continue; tramos.push(e);
        for (const f of [0, 1]) { const u = f ? e.L.en(e.L.len - 0.01) : e.L.en(0.01), s = f ? -1 : 1; e.n[f].brazos.push({ e, f, ux: u.dx * s, uz: u.dz * s, ang: Math.atan2(u.dz * s, u.dx * s), h: K.c.h, v: K.c.vereda, t: 0 }); }
      }
    }
    // ---- cuánto se recorta cada calle al llegar al cruce
    for (const n of nodos) {
      const B = n.brazos; B.sort((a, b) => a.ang - b.ang); n.grado = B.length; n.agudo = false; n.y = alt(n.x, n.z, n.y);
      if (B.length === 1) { const b = B[0]; b.fondo = !b.e.c.unico; b.t = b.fondo ? largoFondo(b.h) : 0; }
      else B.forEach((a, i) => {
        const b = B[(i + 1) % B.length]; let g = b.ang - a.ang; if (g <= 0) g += Math.PI * 2; n.agudo ||= g < 0.45; if (g > Math.PI - 0.08) return;
        const s = Math.max(Math.sin(g), 0.16), c = Math.cos(g), r = B.length > 2 ? 2 : 1;
        a.t = Math.max(a.t, (b.h + a.h * c) / s + r); b.t = Math.max(b.t, (a.h + b.h * c) / s + r);
      });
      for (const b of B) { b.t = clamp(b.t, B.length === 1 ? 0 : 1, 30); b.e.q[b.f] = b.t; b.e['b' + b.f] = b; }
    }
    // dos cruces tan juntos que entre ellos no cabe un auto son uno solo
    let e = null, m0 = 2.5; for (const o of tramos) { const x = o.L.len - o.q[0] - o.q[1]; if (o.n[0] !== o.n[1] && Math.min(o.n[0].grado, o.n[1].grado) > 1 && o.n[0].grado + o.n[1].grado > 4 && x < m0) { m0 = x; e = o; } } if (!e) break;
    const M = (n) => Math.max(...n.brazos.map(b => b.h * 10 + b.e.L.len * 0.01)), [a, b] = M(e.n[0]) >= M(e.n[1]) ? e.n : [e.n[1], e.n[0]];
    for (const K of calles) for (const q of K.cortes) if (q.n === b) q.n = a;
  }
  for (const e of tramos) {
    const f = e.n[0].grado === 1 ? 0 : e.n[1].grado === 1 ? 1 : -1; e.corto = f >= 0 && e.L.len - e.q[0] - e.q[1] < 5; if (e.corto) { e.q[f] = e['b' + f].t = 0; e['b' + f].fondo = false; }   // sin lugar para dar la vuelta
    const m = e.L.len * 0.86, q = e.q[0] + e.q[1]; if (q > m) { e.q[0] *= m / q; e.q[1] *= m / q; } }
  // ---- la línea central de cada tramo, pegada al terreno. La calle va pareja a lo ancho y nunca queda bajo el pasto
  if (suelo) for (const n of nodos) { if (!n.brazos.length) continue; const r = Math.max(...n.brazos.map(b => b.e.q[b.f] + 1)); for (let i = 0; i < 16; i++) for (const k of [0.35, 0.7, 1]) n.y = alt(n.x + Math.cos(i * 0.3927) * r * k, n.z + Math.sin(i * 0.3927) * r * k, n.y); }
  for (const e of tramos) {
    const L = e.L.parte(e.q[0], e.L.len - e.q[1]), P = [], paso = suelo ? 3 : 14;
    for (let i = 0; i < L.p.length; i++) { const a = L.p[i]; P.push(a); if (i + 1 < L.p.length) { const b = L.p[i + 1], k = Math.ceil((b.c - a.c) / paso); for (let j = 1; j < k; j++) P.push({ x: a.x + (b.x - a.x) * j / k, z: a.z + (b.z - a.z) * j / k, y: a.y + (b.y - a.y) * j / k }); } }
    e.eje = new Linea(P);
    if (suelo) {
      const w = e.c.h + e.c.vereda, o = {}, N = P.length - 1; for (const q of P) { let y = q.y; for (const d of [-1.5, 0, 1.5]) { e.eje.en(clamp(q.c + d, 0, e.eje.len), o); for (const k of [-1, -0.6, -0.2, 0.2, 0.6, 1]) y = alt(o.x - o.dz * w * k, o.z + o.dx * w * k, y); } q.y = y; }
      P[0].y = Math.max(P[0].y, e.n[0].y); P[N].y = Math.max(P[N].y, e.n[1].y);
      for (let i = 1; i <= N; i++) P[i].y = Math.max(P[i].y, P[i - 1].y - 0.3 * (P[i].c - P[i - 1].c)); for (let i = N - 1; i >= 0; i--) P[i].y = Math.max(P[i].y, P[i + 1].y - 0.3 * (P[i + 1].c - P[i].c));
      for (const f of [0, 1]) e.n[f].y = Math.max(e.n[f].y, P[f ? N : 0].y);
    }
  }
  for (const e of tramos) { const P = e.eje.p; if (suelo) { P[0].y = e.n[0].y; P[P.length - 1].y = e.n[1].y; } for (const q of P) q.y += AL; }   // las calles de un cruce llegan todas a la misma altura
  for (const K of calles) { const m = K.L.en(K.L.len / 2, {}), s = suelo ? suelo(m.x, m.z, 0) : 0; K.puente = K.y - s > 1; }
  // ---- pasos de peatones
  const pasos = [];
  for (const e of tramos) {
    const L = e.eje.len, pon = (s, n, b) => { if (e.pasos.some(p => Math.abs(p.s - s) < 6)) return; const p = { id: pasos.length, e, s, n, b, gente: 0, espera: 0, camina: null, semaforo: null }; pasos.push(p); e.pasos.push(p); if (b) b.paso = p; };
    if (e.c.vereda > 0) {
      const f0 = e.n[0].grado > 2 && L > 9, f1 = e.n[1].grado > 2 && L > 9; if (f0) pon(PASO_S, e.n[0], e.b0); if (f1 && (!f0 || L > 14)) pon(L - PASO_S, e.n[1], e.b1);
      for (const m of e.marcas) if (L > 9) { const s = e.eje.cerca(m.x, m.z).s; if (s > 4 && s < L - 4) pon(s, null, null); }
    }
    e.pasos.sort((a, b) => a.s - b.s);
  }
  // ---- carriles: dir 0 va de n[0] a n[1]
  const carriles = [];
  for (const e of tramos) if (!e.corto) for (const dir of e.c.unico ? [0] : [0, 1]) for (let i = 0; i < e.c.carriles; i++) {   // (corto: una punta muy corta se dibuja, pero no entran autos)
    const k = (i + 0.5) * e.c.ancho - (e.c.unico ? e.c.h : 0), L = e.eje.corrida(dir ? -k : k, !!dir), B = e['b' + (dir ? 0 : 1)];
    const l = { id: carriles.length, carril: true, e, K: e.K, dir, i, L, len: L.len, a: e.n[dir ? 1 : 0], b: e.n[dir ? 0 : 1], brazo: B, sal: [], autos: [], pasos: [], vm: null };
    l.pasos = e.pasos.map(p => ({ p, s: clamp((dir ? e.eje.len - p.s : p.s) / e.eje.len, 0, 1) * L.len })).sort((a, b) => a.s - b.s);
    const u = l.pasos[l.pasos.length - 1]; l.fin = u && u.p.b === B ? u.s - LINEA : l.len - (l.b.grado > 2 ? 0.8 : l.b.grado === 1 && i ? Math.min(5, l.len / 3) : 0.01);   // dónde se detiene la trompa del auto
    e.car[dir].push(l); carriles.push(l);
  }
  // ---- uniones: por dónde se cruza de un carril a otro
  for (const n of nodos) {
    const uniones = n.uniones, une = (a, b, giro) => {
      const p = a.L.en(a.len, {}), q = b.L.en(0, {}), D = H(q.x - p.x, q.z - p.z); let P;
      if (giro === 'vuelta') {   // al fondo de la calle: da la vuelta en redondo
        const B = a.brazo, R = B.h + FONDO, cx = n.x + B.ux * R, cz = n.z + B.uz * R, r = R - 1.7, a0 = Math.atan2(p.z - cz, p.x - cx), a1 = Math.atan2(q.z - cz, q.x - cx); let g = a1 - a0; while (g > 0) g -= Math.PI * 2;
        P = [p]; for (let i = 1; i < 14; i++) { const t = i / 14, w = Math.min(1, Math.min(t, 1 - t) * 5), A = a0 + g * t, r0 = H(p.x - cx, p.z - cz), k = r0 + (r - r0) * w; P.push({ x: cx + Math.cos(A) * k, z: cz + Math.sin(A) * k, y: n.y + AL }); } P.push(q);
      } else {
        const k = D * 0.42, N = D < 1.5 ? 1 : 10; P = [];
        for (let i = 0; i <= N; i++) { const t = i / N, u = 1 - t, c0 = u * u * u, c1 = 3 * u * u * t, c2 = 3 * u * t * t, c3 = t * t * t; P.push({ x: p.x * c0 + (p.x + p.dx * k) * c1 + (q.x - q.dx * k) * c2 + q.x * c3, z: p.z * c0 + (p.z + p.dz * k) * c1 + (q.z - q.dz * k) * c2 + q.z * c3, y: p.y * u + q.y * t }); }
      }
      P = P.map(o => ({ x: o.x, z: o.z, y: Math.max(o.y, alt(o.x, o.z, -Infinity) + AL) }));
      const L = new Linea(P), c = { id: uniones.length, L, len: Math.max(L.len, 0.05), de: a, a: b, n, giro, autos: [], choca: new Set(), vm: null }; uniones.push(c); a.sal.push(c); return c;
    };
    for (const B of n.brazos) {
      const entran = B.e.car[B.f ? 0 : 1] || [], N = entran.length; if (!N) continue;
      if (n.grado === 1) { const s = B.e.car[B.f ? 1 : 0]; if (s.length) for (const l of entran) une(l, s[Math.min(l.i, s.length - 1)], 'vuelta'); continue; }
      const op = n.brazos.filter(b => b !== B).map(b => { const g = vuelta(b.ang - B.ang - Math.PI), s = b.e.car[b.f ? 1 : 0]; return s.length ? { b, s, giro: Math.abs(g) < 0.6 || n.grado === 2 ? 'recto' : g > 0 ? 'derecha' : 'izquierda' } : null; }).filter(Boolean);
      for (const l of entran) {
        let m = op.filter(o => o.giro === 'recto' || (o.giro === 'derecha' ? l.i === N - 1 : l.i === 0)); if (!m.length) m = op;
        for (const o of m) { const M = o.s.length; une(l, o.s[o.giro === 'recto' ? Math.min(l.i, M - 1) : o.giro === 'derecha' ? M - 1 : 0], o.giro); }
      }
    }
    for (let i = 0; i < uniones.length; i++) for (let j = i + 1; j < uniones.length; j++) {
      const a = uniones[i], b = uniones[j]; if (a.de === b.de) continue;
      let si = a.a === b.a; if (!si && n.grado !== 2) for (const p of a.L.p) { const q = b.L.cerca(p.x, p.z); if (q.d > 3.2) continue; const u = a.L.en(Math.min(p.c, a.len - 0.01), _a), v = b.L.en(Math.min(q.s, b.len - 0.01), _b); if (q.d < 2.6 || Math.abs(u.dx * v.dz - u.dz * v.dx) > 0.35) { si = true; break; } }
      if (si) { a.choca.add(b); b.choca.add(a); }
    }
    // quién pasa primero cuando no hay semáforo: la calle más ancha y la que sigue derecho
    for (const B of n.brazos) B.rango = Math.round(B.h * 10) + (n.brazos.some(b => b !== B && b.e.K === B.e.K) ? 5 : 0);
    const r = n.brazos.map(b => b.rango), M = Math.max(...r); n.iguales = r.every(x => x === M); for (const B of n.brazos) B.manda = !n.iguales && B.rango === M;
  }
  // ---- hasta qué velocidad se puede tomar cada curva
  for (const l of carriles) l.vm = limites(l.L, l.K);
  for (const n of nodos) for (const c of n.uniones) c.vm = limites(c.L, null);
  const R = { terreno: !!suelo, calles, nodos, tramos, carriles, pasos, sendas: [], uniones: nodos.flatMap(n => n.uniones) };
  veredas(R, alt); return R;
}
/** velocidad máxima en cada punto de la línea, según lo cerrada que es la curva; baja antes de llegar */
function limites(L) {
  const p = L.p, n = p.length, v = new Float32Array(n).fill(99);
  for (let i = 1; i < n - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], g = Math.abs(vuelta(Math.atan2(c.z - b.z, c.x - b.x) - Math.atan2(b.z - a.z, b.x - a.x))), l = (c.c - a.c) / 2; if (g > 0.01) v[i] = Math.max(2.4, Math.sqrt(2.6 * l / g)); }
  for (let i = n - 2; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 4 * (p[i + 1].c - p[i].c)));
  return v;
}

/** el borde redondeado entre dos calles vecinas de un cruce, a `ka` y `kb` metros de sus ejes */
export function esquina(n, a, b, ka, kb) {
  const p = a.e.eje.en(a.f ? a.e.eje.len : 0, {}), q = b.e.eje.en(b.f ? b.e.eje.len : 0, {}), sa = a.f ? -1 : 1, sb = b.f ? -1 : 1, ax = p.dx * sa, az = p.dz * sa, bx = q.dx * sb, bz = q.dz * sb;   // hacia afuera del cruce
  const A = { x: p.x - az * ka, z: p.z + ax * ka, y: p.y }, B = { x: q.x + bz * kb, z: q.z - bx * kb, y: q.y }, D = ax * bz - az * bx; let K = { x: (A.x + B.x) / 2, z: (A.z + B.z) / 2 };
  if (Math.abs(D) > 0.12) { const t = ((B.x - A.x) * bz - (B.z - A.z) * bx) / D, k = { x: A.x + ax * t, z: A.z + az * t }; if (H(k.x - A.x, k.z - A.z) < 30 && H(k.x - B.x, k.z - B.z) < 30) K = k; }
  return bez2(A, K, B, 8);
}

/** por dónde camina la gente: veredas, esquinas y pasos, unidos por sus puntas */
function veredas(R, alt) {
  const S = R.sendas, mete = (tipo, P, x) => { for (const q of P) q.y = (tipo === 'paso' ? q.y : q.y + ALTO_VEREDA); const L = new Linea(P), s = { id: S.length, tipo, L, len: L.len, ini: null, fin: null, ...x }; if (L.len > 0.05) S.push(s); return s; };
  const punto = new Map(), P = (k) => { let q = punto.get(k); if (!q) punto.set(k, q = { k, s: [] }); return q; }, ata = (s, a, b) => { s.ini = P(a); s.fin = P(b); s.ini.s.push([s, 1]); s.fin.s.push([s, -1]); };
  for (const e of R.tramos) {
    if (!(e.c.vereda > 0)) continue; const k = e.c.h + e.c.vereda / 2, Ls = e.eje.len;
    for (const lado of [1, -1]) {
      const L = e.eje.corrida(lado * k), en = (s) => s / Ls * L.len, c = e.pasos.map(p => [en(p.s), 'z' + p.id + lado]), f0 = e.pasos.find(p => p.b && p.b === e.b0), f1 = e.pasos.find(p => p.b && p.b === e.b1);
      const l = [...(f0 ? [] : [[0, `n${e.id}0${lado}`]]), ...c, ...(f1 ? [] : [[L.len, `n${e.id}1${lado}`]])];
      for (let i = 0; i + 1 < l.length; i++) if (l[i + 1][0] - l[i][0] > 0.1) ata(mete('vereda', L.parte(l[i][0], l[i + 1][0]).p, { e, lado }), l[i][1], l[i + 1][1]);
    }
    for (const p of e.pasos) {
      const q = e.eje.en(p.s, {}), a = { x: q.x - q.dz * k, z: q.z + q.dx * k, y: q.y }, b = { x: q.x + q.dz * k, z: q.z - q.dx * k, y: q.y };
      const m = Array.from({ length: 5 }, (_, i) => ({ x: a.x + (b.x - a.x) * i / 4, z: a.z + (b.z - a.z) * i / 4, y: q.y })); p.senda = mete('paso', m, { e, p }); ata(p.senda, 'z' + p.id + 1, 'z' + p.id + -1);
    }
  }
  const clave = (b, der) => { const lado = der === (b.f === 0) ? 1 : -1; return b.paso ? 'z' + b.paso.id + lado : `n${b.e.id}${b.f}${lado}`; };   // `der`: el lado derecho mirando desde el cruce hacia afuera
  for (const n of R.nodos) {
    const B = n.brazos; if (B.length === 1) {
      const b = B[0]; if (!(b.v > 0) || (b.e.c.unico && !b.e.corto)) continue;
      const q = b.fondo ? fondo(n, b, b.h + FONDO + b.v / 2) : esquina(n, b, b, b.h + b.v / 2, b.h + b.v / 2); ata(mete('esquina', q, { n }), clave(b, true), clave(b, false)); continue;
    }
    for (let i = 0; i < B.length; i++) {
      const a = B[i], b = B[(i + 1) % B.length]; if (!(a.v > 0 && b.v > 0)) continue;
      const q = esquina(n, a, b, a.h + a.v / 2, b.h + b.v / 2), pa = a.paso && lateral(a, a.h + a.v / 2, 1), pb = b.paso && lateral(b, b.h + b.v / 2, -1); if (pa) q.unshift(pa); if (pb) q.push(pb);
      for (const o of q) o.y = Math.max(o.y, alt(o.x, o.z, -Infinity) + AL);
      ata(mete('esquina', q, { n }), clave(a, true), clave(b, false));
    }
  }
}
/** el punto de la vereda frente al paso de un brazo (lado 1: derecha mirando desde el cruce) */
function lateral(b, k, lado) { const q = b.e.eje.en(b.paso.s, {}), s = (b.f ? -1 : 1) * lado; return { x: q.x - q.dz * k * s, z: q.z + q.dx * k * s, y: q.y }; }
/** el borde redondo del fondo de una calle sin salida, de su lado derecho al izquierdo mirando desde la punta */
export function fondo(n, b, r) {
  const R = b.h + FONDO, cx = n.x + b.ux * R, cz = n.z + b.uz * R, w = Math.asin((r - FONDO) / r), a0 = b.ang + w, a1 = b.ang + Math.PI * 2 - w, P = [], y = b.e.eje.en(b.f ? b.e.eje.len : 0, {}).y;
  for (let i = 0; i <= 16; i++) { const a = a0 + (a1 - a0) * i / 16; P.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, y }); } return P;
}
