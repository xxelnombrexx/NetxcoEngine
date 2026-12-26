// Modelos de "Camanchaca · la noche larga", en el formato de malla editable del motor (se abren en el Editor de malla).
// Ranuras 0-11: las del faro (tools/demo2/level.js) · 12 baldosa · 13 papel mural · 14 tierra · 15 lona amarilla · 16 agua quieta
import { nuevo, caja, prisma, instanciar, roca } from '../demo2/props.js';
export * from '../demo2/props.js';
export const RAN = { roca: 0, cemento: 1, tabla: 2, calamina: 3, yeso: 4, piso: 5, oxido: 6, luz: 7, blanco: 8, rojo: 9, vidrio: 10, baldosa: 12, mural: 13, tierra: 14, lona: 15, agua: 16, nada: 17 };
const R = RAN, fin = (m) => { while (m.fmat.length < m.f.length) m.fmat.push(0); return m; };

/**
 * Pieza interior. vanos: { n, s, e, o } con listas de [centro, ancho] (n = lado -Z, s = +Z, o = -X, e = +X).
 * El dintel queda a 2,15 m. Los muros van hacia afuera de la medida pedida.
 */
export function sala(x0, z0, x1, z1, { alto = 2.9, vanos = {}, piso = R.piso, muro = R.yeso, techo = R.tabla, zocalo = R.tabla, sin = '' } = {}, m = nuevo()) {
  const g = 0.09, D = 2.15;
  caja(m, x0 - g, -0.2, z0 - g, x1 + g, 0, z1 + g, piso);
  if (techo !== null) caja(m, x0 - g, alto, z0 - g, x1 + g, alto + 0.1, z1 + g, techo);
  const lado = (L, a0, a1, pon) => {
    if (sin.includes(L)) return;
    let a = a0; for (const [cen, an] of [...(vanos[L] || [])].sort((p, q) => p[0] - q[0])) { if (cen - an / 2 > a + 0.01) pon(a, cen - an / 2, 0, alto, true); pon(cen - an / 2, cen + an / 2, D, alto, false); a = cen + an / 2; }
    if (a1 > a + 0.01) pon(a, a1, 0, alto, true);
  };
  const Z = (z, s) => (a, b, y0, y1, zo) => { caja(m, a, y0, Math.min(z, z + s * g), b, y1, Math.max(z, z + s * g), muro); if (zo) caja(m, a, 0, Math.min(z, z - s * 0.02), b, 0.14, Math.max(z, z - s * 0.02), zocalo); };
  const X = (x, s) => (a, b, y0, y1, zo) => { caja(m, Math.min(x, x + s * g), y0, a, Math.max(x, x + s * g), y1, b, muro); if (zo) caja(m, Math.min(x, x - s * 0.02), 0, a, Math.max(x, x - s * 0.02), 0.14, b, zocalo); };
  lado('n', x0, x1, Z(z0, -1)); lado('s', x0, x1, Z(z1, 1)); lado('o', z0, z1, X(x0, -1)); lado('e', z0, z1, X(x1, 1));
  return fin(m);
}
/** marco y hoja de una puerta, mirando a ±Z, con el centro abajo */
export function puerta(an = 1.1, s = R.tabla, m = nuevo()) {
  const a = an / 2; caja(m, -a, 0, -0.04, a, 2.12, 0.04, s);
  for (const [y0, y1] of [[0.18, 0.95], [1.1, 1.95]]) for (const z of [0.04, -0.06]) caja(m, -a + 0.14, y0, z, a - 0.14, y1, z + 0.02, s === R.oxido ? R.oxido : R.piso);
  caja(m, a - 0.16, 1.0, -0.09, a - 0.08, 1.08, 0.09, R.oxido);
  return fin(m);
}
export function marco(an = 1.1, m = nuevo()) {
  const a = an / 2; for (const s of [-1, 1]) caja(m, s * a, 0, -0.12, s * (a + 0.12), 2.24, 0.12, R.tabla); caja(m, -a - 0.12, 2.12, -0.12, a + 0.12, 2.26, 0.12, R.tabla); return fin(m);
}
/** casa de fachada: por fuera no más. frente hacia +Z */
export function casita(an = 6, fo = 5, al = 3, { muro = R.tabla, techo = R.calamina, luz = false, puertas = [0], pisos = 1 } = {}, m = nuevo()) {
  const a = an / 2, H = al * pisos; caja(m, -a, 0, -fo, a, H, 0, muro); caja(m, -a - 0.1, 0, -fo - 0.1, a + 0.1, 0.25, 0.1, R.cemento);
  prisma(m, [[-a - 0.35, H, -fo - 0.35], [a + 0.35, H, -fo - 0.35], [a + 0.35, H, 0.55], [-a - 0.35, H, 0.55], [-a - 0.35, H + 1.3, -fo / 2 - 0.1], [a + 0.35, H + 1.3, -fo / 2 - 0.1], [a + 0.35, H + 1.3, -fo / 2 + 0.1], [-a - 0.35, H + 1.3, -fo / 2 + 0.1]], techo);
  for (const x of puertas) { caja(m, x - 0.68, 0.1, 0, x + 0.68, 2.3, 0.08, R.blanco); caja(m, x - 0.55, 0.1, 0.08, x + 0.55, 2.15, 0.11, R.oxido); }
  for (let p = 0; p < pisos; p++) for (let x = -a + 1.1; x < a - 0.6; x += 1.9) {
    if (!p && puertas.some(q => Math.abs(q - x) < 1.25)) continue; const y = p * al + 1.05;
    caja(m, x - 0.52, y - 0.08, 0, x + 0.52, y + 1.18, 0.07, R.blanco); caja(m, x - 0.42, y, 0.07, x + 0.42, y + 1.1, 0.09, luz && (Math.round(x * 7 + p) % 3 === 0) ? R.luz : R.vidrio);
  }
  return fin(m);
}
/** capilla con campanario */
export function capilla(m = nuevo()) {
  casita(5, 7, 3.6, { muro: R.blanco }, m);
  caja(m, -0.9, 3.6, -1.9, 0.9, 6.4, -0.1, R.blanco); for (const s of [-1, 1]) for (const z of [-1.9, -0.3]) caja(m, s * 0.9 - (s > 0 ? 0.2 : 0), 6.4, z, s * 0.9 + (s > 0 ? 0 : 0.2), 7.6, z + 0.2, R.tabla);
  prisma(m, [[-1.2, 7.6, -2.2], [1.2, 7.6, -2.2], [1.2, 7.6, 0.2], [-1.2, 7.6, 0.2], [-0.05, 9.4, -1.05], [0.05, 9.4, -1.05], [0.05, 9.4, -0.95], [-0.05, 9.4, -0.95]], R.calamina);
  caja(m, -0.05, 9.3, -1.05, 0.05, 10.4, -0.95, R.tabla); caja(m, -0.35, 9.85, -1.04, 0.35, 9.96, -0.96, R.tabla);
  return fin(m);
}
/** campana colgada de un marco de madera (se puede golpear) */
export function campana(m = nuevo()) {
  for (const s of [-1, 1]) caja(m, s * 0.75 - 0.08, 0, -0.1, s * 0.75 + 0.08, 2.2, 0.1, R.tabla); caja(m, -0.95, 2.2, -0.12, 0.95, 2.38, 0.12, R.tabla);
  prisma(m, [[-0.34, 1.25, -0.34], [0.34, 1.25, -0.34], [0.34, 1.25, 0.34], [-0.34, 1.25, 0.34], [-0.17, 1.9, -0.17], [0.17, 1.9, -0.17], [0.17, 1.9, 0.17], [-0.17, 1.9, 0.17]], R.oxido);
  caja(m, -0.05, 1.9, -0.05, 0.05, 2.2, 0.05, R.oxido); caja(m, -0.07, 1.1, -0.07, 0.07, 1.3, 0.07, R.oxido); return fin(m);
}
/** bote varado, a lo largo de Z */
export function bote(color = R.rojo, m = nuevo()) {
  prisma(m, [[-0.35, 0.05, -1.7], [0.35, 0.05, -1.7], [0.35, 0.05, 1.7], [-0.35, 0.05, 1.7], [-0.85, 0.75, -1.9], [0.85, 0.75, -1.9], [0.85, 0.75, 1.9], [-0.85, 0.75, 1.9]], color);
  prisma(m, [[-0.35, 0.05, 1.7], [0.35, 0.05, 1.7], [0.05, 0.4, 2.7], [-0.05, 0.4, 2.7], [-0.85, 0.75, 1.9], [0.85, 0.75, 1.9], [0.05, 0.95, 2.9], [-0.05, 0.95, 2.9]], color);
  caja(m, -0.92, 0.75, -1.95, 0.92, 0.83, 1.95, R.tabla); caja(m, -0.7, 0.8, -1.7, 0.7, 0.85, 1.7, R.piso); caja(m, -0.8, 0.83, -0.2, 0.8, 0.93, 0.1, R.tabla); return fin(m);
}
export function poste(prendido = true, m = nuevo()) {
  caja(m, -0.08, 0, -0.08, 0.08, 4.4, 0.08, R.tabla); caja(m, -0.05, 4.1, 0, 0.05, 4.2, 0.9, R.oxido); caja(m, -0.22, 3.95, 0.65, 0.22, 4.12, 1.1, R.oxido); caja(m, -0.14, 3.88, 0.73, 0.14, 3.95, 1.02, prendido ? R.luz : R.vidrio); return fin(m);
}
export function barril(s = R.oxido, m = nuevo()) {
  const L = 8, an = (y, r) => Array.from({ length: L }, (_, i) => [Math.cos(i / L * 6.2832) * r, y, Math.sin(i / L * 6.2832) * r]), Y = [[0, 0.27], [0.45, 0.32], [0.9, 0.27]];
  for (let k = 0; k < 2; k++) { const a = an(...Y[k]), b = an(...Y[k + 1]); for (let i = 0; i < L; i++) { const j = (i + 1) % L; prisma(m, [[0, Y[k][0], 0], a[i], a[j], [0, Y[k][0], 0], [0, Y[k + 1][0], 0], b[i], b[j], [0, Y[k + 1][0], 0]], s); } }
  return fin(m);
}
/** mesón con frente (recepción, laboratorio) a lo largo de X */
export function meson(an = 3, m = nuevo()) { caja(m, -an / 2, 0, -0.3, an / 2, 1.0, 0.3, R.tabla); caja(m, -an / 2 - 0.08, 1.0, -0.38, an / 2 + 0.08, 1.07, 0.38, R.piso); return fin(m); }
/** cinta transportadora con latas */
export function cinta2(largo = 8, m = nuevo()) {
  caja(m, -largo / 2, 0.78, -0.4, largo / 2, 0.9, 0.4, R.oxido); caja(m, -largo / 2, 0.9, -0.34, largo / 2, 0.92, 0.34, R.calamina);
  for (let x = -largo / 2 + 0.3; x < largo / 2; x += 1.6) for (const z of [-0.34, 0.34]) caja(m, x - 0.05, 0, z - 0.05, x + 0.05, 0.78, z + 0.05, R.oxido);
  for (let x = -largo / 2 + 0.5, i = 0; x < largo / 2 - 0.3; x += 0.45, i++) if (i % 3) caja(m, x - 0.08, 0.92, -0.1 + (i % 2) * 0.12, x + 0.08, 1.08, 0.06 + (i % 2) * 0.12, i % 2 ? R.calamina : R.rojo);
  return fin(m);
}
export function rieles(largo = 5, m = nuevo()) {   // riel de ganchos de la cámara de frío, a 2,3 m
  caja(m, -largo / 2, 2.35, -0.05, largo / 2, 2.45, 0.05, R.oxido);
  for (let x = -largo / 2 + 0.4; x < largo / 2; x += 0.8) { caja(m, x - 0.02, 1.9, -0.02, x + 0.02, 2.35, 0.02, R.oxido); caja(m, x - 0.16, 1.05, -0.1, x + 0.16, 1.95, 0.1, R.yeso); }
  return fin(m);
}
export function autoclave(m = nuevo()) { caja(m, -1.1, 0, -0.7, 1.1, 0.35, 0.7, R.cemento); caja(m, -1.0, 0.35, -0.6, 1.0, 1.75, 0.6, R.oxido); caja(m, -0.8, 1.75, -0.4, 0.8, 1.95, 0.4, R.oxido); caja(m, 1.0, 0.6, -0.4, 1.1, 1.5, 0.4, R.calamina); caja(m, -0.12, 1.95, -0.12, 0.12, 2.9, 0.12, R.oxido); caja(m, 0.3, 1.2, 0.6, 0.55, 1.45, 0.66, R.blanco); return fin(m); }
/** tablas clavadas que tapan un vano de 1,3 m */
export function tablas(m = nuevo()) { for (const [y, q] of [[0.35, 0.08], [0.85, -0.1], [1.35, 0.06], [1.85, -0.05]]) prisma(m, [[-0.78, y - q, -0.04], [0.78, y + q, -0.04], [0.78, y + q, 0.04], [-0.78, y - q, 0.04], [-0.78, y + 0.24 - q, -0.04], [0.78, y + 0.24 + q, -0.04], [0.78, y + 0.24 + q, 0.04], [-0.78, y + 0.24 - q, 0.04]], R.piso); return fin(m); }
export function vitrina(m = nuevo()) { caja(m, -0.5, 0, -0.22, 0.5, 0.75, 0.22, R.tabla); caja(m, -0.5, 1.75, -0.22, 0.5, 1.83, 0.22, R.tabla); caja(m, -0.5, 0.75, -0.22, 0.5, 1.75, -0.16, R.tabla); for (const s of [-1, 1]) caja(m, s * 0.5 - (s > 0 ? 0.05 : 0), 0.75, -0.22, s * 0.5 + (s > 0 ? 0 : 0.05), 1.75, 0.22, R.tabla); return fin(m); }
export function cristal(m = nuevo()) { caja(m, -0.45, 0.76, 0.23, 0.45, 1.74, 0.27, R.vidrio); return fin(m); }
export function reloj(m = nuevo()) { caja(m, -0.3, 0, -0.18, 0.3, 2.05, 0.18, R.piso); caja(m, -0.22, 1.4, 0.18, 0.22, 1.86, 0.21, R.blanco); caja(m, -0.015, 1.62, 0.21, 0.015, 1.82, 0.22, R.oxido); caja(m, -0.12, 0.35, 0.18, 0.12, 1.2, 0.2, R.vidrio); caja(m, -0.36, 2.05, -0.22, 0.36, 2.15, 0.22, R.piso); return fin(m); }
export function libro(m = nuevo()) { caja(m, -0.24, 0, -0.17, 0.24, 0.04, 0.17, R.rojo); caja(m, -0.22, 0.04, -0.15, 0.22, 0.07, 0.15, R.blanco); return fin(m); }
export function radio(m = nuevo()) { caja(m, -0.3, 0, -0.16, 0.3, 0.38, 0.16, R.oxido); caja(m, -0.22, 0.16, 0.16, 0.02, 0.3, 0.18, R.luz); caja(m, 0.1, 0.08, 0.16, 0.24, 0.3, 0.18, R.calamina); caja(m, 0.22, 0.38, -0.05, 0.24, 1.0, -0.03, R.calamina); return fin(m); }
export function sillon(m = nuevo()) { caja(m, -0.5, 0.1, -0.4, 0.5, 0.45, 0.4, R.rojo); caja(m, -0.5, 0.45, -0.4, 0.5, 1.05, -0.2, R.rojo); for (const s of [-1, 1]) caja(m, s * 0.5 - 0.09, 0.1, -0.4, s * 0.5 + 0.09, 0.65, 0.4, R.rojo); return fin(m); }
/** pared de roca a lo largo de una lista de puntos [x, z] */
export function paredRoca(pts, alto = 3.2, sem = 1, m = nuevo()) {
  let q = sem * 77; const r = () => ((q = (q * 16807) % 2147483647) / 2147483647); r();
  for (let i = 0; i + 1 < pts.length; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(L / 1.5));
    for (let k = 0; k < n; k++) { const t = (k + 0.5) / n; instanciar(m, roca(2.1 + r() * 0.5, alto * (0.95 + r() * 0.25), 3 + ((r() * 90) | 0)), [ax + (bx - ax) * t, -0.15, az + (bz - az) * t], r() * 360); }
  }
  return fin(m);
}
