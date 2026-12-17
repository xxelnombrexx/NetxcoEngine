// Modelos de "Camanchaca · el faro". Mismo formato de malla editable que la demo anterior.
// Ranuras: 0 roca · 1 cemento · 2 tabla · 3 calamina · 4 yeso · 5 piso · 6 óxido · 7 luz encendida
//          8 pintura blanca · 9 pintura roja · 10 vidrio
import { nuevo, caja, prisma, instanciar } from '../demo/props.js';
import { faceNormal, faceCenter } from '../../js/world/meshdata.js';
export { nuevo, caja, prisma, instanciar };
/** polígono plano (disco) con su contorno; se orienta mirando a +Y o -Y */
export function disco(m, puntos, haciaArriba = true, slot = 0) {
  const b = m.v.length / 3;
  for (const p of puntos) m.v.push(p[0], p[1], p[2]);
  const f = puntos.map((_, i) => b + i);
  // el orden de `anillo` recorre el círculo en un sentido; se invierte si la normal no apunta donde toca
  const n = faceNormal(m, f);
  if ((haciaArriba && n[1] < 0) || (!haciaArriba && n[1] > 0)) f.reverse();
  m.f.push(f); while (m.fmat.length < m.f.length) m.fmat.push(slot);
  return m;
}
/** cono/cúpula: triángulos desde un anillo hasta una punta */
export function cono(m, anilloPts, punta, slot = 0) {
  const b = m.v.length / 3;
  for (const p of anilloPts) m.v.push(p[0], p[1], p[2]);
  m.v.push(punta[0], punta[1], punta[2]);
  const ap = b + anilloPts.length;
  const ctr = [0, 0, 0];
  for (const p of anilloPts) { ctr[0] += p[0] / anilloPts.length; ctr[1] += p[1] / anilloPts.length; ctr[2] += p[2] / anilloPts.length; }
  for (let i = 0; i < anilloPts.length; i++) {
    const j = (i + 1) % anilloPts.length, f = [b + i, b + j, ap];
    const n = faceNormal(m, f), c = faceCenter(m, f);
    if ((c[0] - ctr[0]) * n[0] + (c[2] - ctr[2]) * n[2] + (c[1] - punta[1]) * n[1] * 0 < 0) f.reverse();
    m.f.push(f); m.fmat.push(slot);
  }
  return m;
}
/** anillo entre dos contornos (cilindro o cinta), con grosor cero */
export function cinta(m, a, b2, slot = 0) {
  const base = m.v.length / 3, n = a.length;
  for (const p of a) m.v.push(p[0], p[1], p[2]);
  for (const p of b2) m.v.push(p[0], p[1], p[2]);
  const ctr = [0, 0, 0];
  for (const p of [...a, ...b2]) { ctr[0] += p[0] / (2 * n); ctr[1] += p[1] / (2 * n); ctr[2] += p[2] / (2 * n); }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, f = [base + i, base + j, base + n + j, base + n + i];
    const nn = faceNormal(m, f), c = faceCenter(m, f);
    if ((c[0] - ctr[0]) * nn[0] + (c[2] - ctr[2]) * nn[2] < 0) f.reverse();
    m.f.push(f); m.fmat.push(slot);
  }
  return m;
}

const fin = (m) => { while (m.fmat.length < m.f.length) m.fmat.push(0); return m; };

// ---------------------------------------------------------------- torre del faro
/** Torre troncocónica a franjas, con galería, linterna y cúpula. Alto ≈ 15 m. */
export function torre(alto = 13, r0 = 2.3, r1 = 1.5, puerta = 2, m = nuevo()) {
  const lados = 10, franja = (alto - 0.42) / 6;
  const anillo = (y, rad) => Array.from({ length: lados }, (_, i) => {
    const a = (i / lados) * Math.PI * 2;
    return [Math.cos(a) * rad, y, Math.sin(a) * rad];
  });
  // base de cemento
  const b0 = anillo(0, r0 + 0.35), b1 = anillo(0.42, r0 + 0.25);
  for (let i = 0; i < lados; i++) {
    if (i === puerta) continue;   // hueco de la puerta: también en la base, para entrar de un paso
    const j = (i + 1) % lados; prisma(m, [b0[i], b0[j], [0, 0, 0], [0, 0, 0], b1[i], b1[j], [0, 0.42, 0], [0, 0.42, 0]], 1);
  }
  // umbral bajo el vano
  { const j = (puerta + 1) % lados; prisma(m, [b0[puerta], b0[j], [0, 0, 0], [0, 0, 0], [b0[puerta][0], 0.1, b0[puerta][2]], [b0[j][0], 0.1, b0[j][2]], [0, 0.1, 0], [0, 0.1, 0]], 1); }
  // fuste a franjas blancas y rojas
  for (let k = 0; k < 6; k++) {
    const y0 = 0.42 + k * franja, y1 = y0 + franja;
    const ra = r0 + (r1 - r0) * (k / 6), rb = r0 + (r1 - r0) * ((k + 1) / 6);
    const a0 = anillo(y0, ra), a1 = anillo(y1, rb), i0 = anillo(y0, ra - 0.18), i1 = anillo(y1, rb - 0.18);
    const s = k % 2 ? 9 : 8;
    for (let i = 0; i < lados; i++) {
      if (k === 0 && i === puerta) continue;   // el vano llega hasta el final de la primera franja
      const j = (i + 1) % lados; prisma(m, [i0[i], i0[j], a0[j], a0[i], i1[i], i1[j], a1[j], a1[i]], s);
    }
  }
  { const j = (puerta + 1) % lados, yT = 0.42 + franja, ra = r0;
    const a0 = anillo(yT - 0.22, ra), a1 = anillo(yT, ra), i0b = anillo(yT - 0.22, ra - 0.2), i1b = anillo(yT, ra - 0.2);
    prisma(m, [i0b[puerta], i0b[j], a0[j], a0[puerta], i1b[puerta], i1b[j], a1[j], a1[puerta]], 1); }
  const yG = 0.42 + 6 * franja;
  // galería: losa y baranda
  const g0 = anillo(yG, r1 + 0.75), g1 = anillo(yG + 0.22, r1 + 0.75);
  disco(m, g0, false, 1); disco(m, g1, true, 1); cinta(m, g0, g1, 1);
  const p0 = anillo(yG + 0.22, r1 + 0.68);
  for (let i = 0; i < lados; i++) caja(m, p0[i][0] - 0.06, yG + 0.22, p0[i][2] - 0.06, p0[i][0] + 0.06, yG + 1.1, p0[i][2] + 0.06, 6);
  const h0 = anillo(yG + 1.0, r1 + 0.68), h1 = anillo(yG + 1.12, r1 + 0.68);
  cinta(m, h0, h1, 6); disco(m, h1, true, 6);
  // sala de la linterna: marcos y vidrio
  const yL = yG + 0.22, rL = r1 + 0.1;
  const l0 = anillo(yL, rL), l1 = anillo(yL + 2.6, rL);
  for (let i = 0; i < lados; i++) {
    caja(m, l0[i][0] - 0.09, yL, l0[i][2] - 0.09, l0[i][0] + 0.09, yL + 2.6, l0[i][2] + 0.09, 6);
    const j = (i + 1) % lados;
    prisma(m, [l0[i], l0[j], [l0[j][0] * 0.97, yL, l0[j][2] * 0.97], [l0[i][0] * 0.97, yL, l0[i][2] * 0.97],
               l1[i], l1[j], [l1[j][0] * 0.97, yL + 2.6, l1[j][2] * 0.97], [l1[i][0] * 0.97, yL + 2.6, l1[i][2] * 0.97]], 10);
  }
  // cúpula y veleta
  const c0 = anillo(yL + 2.6, rL + 0.25), c1 = anillo(yL + 2.78, rL + 0.25);
  cinta(m, c0, c1, 9); disco(m, c0, false, 9);
  cono(m, c1, [0, yL + 4.1, 0], 9);
  caja(m, -0.06, yL + 4.0, -0.06, 0.06, yL + 4.9, 0.06, 6);
  return fin(m);
}
/** piso y techo interior de la sala de la linterna, para que se pueda estar adentro */
export function salaLinterna(rad = 1.6, m = nuevo()) {
  caja(m, -rad, -0.12, -rad, rad, 0, rad, 1);
  return fin(m);
}

// ---------------------------------------------------------------- casa del farero
/**
 * Casa de un agua con interior hueco: dos ambientes separados por un tabique con vano.
 * ancho en X, largo en Z. Puerta al frente (-Z). Ranuras: 2 tabla, 3 calamina, 4 yeso, 5 piso, 1 cemento.
 */
export function casa(ancho = 9.4, largo = 7.4, alto = 3.1, m = nuevo()) {
  const ax = ancho / 2, az = largo / 2, gr = 0.22, sube = 1.1;
  const yEn = (z) => alto + sube * (z + az) / (2 * az);
  const v0 = 0.5, v1 = 2.5;   // vano de la puerta, corrido hacia la pieza (así no cae sobre el tabique)
  caja(m, -ax - 0.3, -0.4, -az - 0.3, ax + 0.3, 0.12, az + 0.3, 1);        // poyo
  caja(m, -ax + gr, 0.12, -az + gr, ax - gr, 0.18, az - gr, 5);            // piso
  caja(m, -ax, 0.12, -az, ax, alto, -az + gr, 2);                          // muro de atrás (-Z)
  // muro del frente (+Z) con el vano de la puerta
  caja(m, -ax, 0.12, az - gr, v0, yEn(az), az, 2);
  caja(m, v1, 0.12, az - gr, ax, yEn(az), az, 2);
  caja(m, v0, 2.25, az - gr, v1, yEn(az), az, 2);                          // dintel
  for (const sx of [-1, 1]) {                                              // muros laterales en pendiente
    const x0 = sx * ax, x1 = sx * (ax - gr);
    prisma(m, [[x0, 0.12, -az], [x1, 0.12, -az], [x1, 0.12, az], [x0, 0.12, az],
               [x0, yEn(-az), -az], [x1, yEn(-az), -az], [x1, yEn(az), az], [x0, yEn(az), az]], 2);
  }
  for (const z of [-1.8, 1.4]) {                                           // ventanas en el muro -X
    caja(m, -ax - 0.06, 1.15, z - 0.6, -ax + gr + 0.02, 2.0, z + 0.6, 10);
    caja(m, -ax - 0.1, 1.07, z - 0.72, -ax + gr + 0.05, 1.15, z + 0.72, 2);
    caja(m, -ax - 0.1, 2.0, z - 0.72, -ax + gr + 0.05, 2.08, z + 0.72, 2);
  }
  caja(m, -0.08, 0.18, -az + gr, 0.08, alto, -0.9, 4);                     // tabique con vano de paso
  caja(m, -0.08, 0.18, 0.9, 0.08, alto + 0.6, az - gr, 4);
  caja(m, -0.08, 2.2, -0.9, 0.08, alto + 0.3, 0.9, 4);
  caja(m, -ax + gr, 0.18, -az + gr, ax - gr, alto, -az + gr + 0.03, 4);    // revoque interior del fondo
  prisma(m, [[-ax - 0.6, alto, -az - 0.5], [ax + 0.6, alto, -az - 0.5], [ax + 0.6, alto + sube + 0.12, az + 0.7], [-ax - 0.6, alto + sube + 0.12, az + 0.7],
             [-ax - 0.6, alto + 0.14, -az - 0.5], [ax + 0.6, alto + 0.14, -az - 0.5], [ax + 0.6, alto + sube + 0.26, az + 0.7], [-ax - 0.6, alto + sube + 0.26, az + 0.7]], 3);
  caja(m, v0 - 0.1, 0.12, az, v1 + 0.1, 0.3, az + 0.5, 1);                 // escalón de entrada
  return fin(m);
}

// ---------------------------------------------------------------- galpón del generador
export function galpon(ancho = 4.6, largo = 3.8, alto = 2.5, m = nuevo()) {
  const ax = ancho / 2, az = largo / 2, gr = 0.14, vano = 0.9;
  caja(m, -ax - 0.2, -0.3, -az - 0.2, ax + 0.2, 0.1, az + 0.2, 1);
  caja(m, -ax, 0.1, -az, ax, alto, -az + gr, 2);
  caja(m, -ax, 0.1, -az, -ax + gr, alto, az, 2);
  caja(m, ax - gr, 0.1, -az, ax, alto, az, 2);
  caja(m, -ax, 0.1, az - gr, -vano, alto, az, 2);
  caja(m, vano, 0.1, az - gr, ax, alto, az, 2);
  caja(m, -vano, 2.1, az - gr, vano, alto, az, 2);
  prisma(m, [[-ax - 0.45, alto + 0.75, -az - 0.35], [ax + 0.45, alto + 0.75, -az - 0.35], [ax + 0.45, alto, az + 0.5], [-ax - 0.45, alto, az + 0.5],
             [-ax - 0.45, alto + 0.85, -az - 0.35], [ax + 0.45, alto + 0.85, -az - 0.35], [ax + 0.45, alto + 0.1, az + 0.5], [-ax - 0.45, alto + 0.1, az + 0.5]], 3);
  return fin(m);
}

// ---------------------------------------------------------------- generador
/** Ranuras: 6 óxido, 7 piloto encendido */
export function generador(m = nuevo()) {
  caja(m, -0.75, 0, -0.45, 0.75, 0.18, 0.45, 1);        // base
  caja(m, -0.62, 0.18, -0.36, 0.62, 1.0, 0.36, 6);      // cuerpo
  caja(m, -0.38, 1.0, -0.3, 0.38, 1.18, 0.3, 6);        // tapa
  caja(m, -0.2, 1.18, -0.12, 0.2, 1.42, 0.12, 6);       // escape
  caja(m, 0.4, 0.45, 0.36, 0.56, 0.62, 0.46, 7);        // piloto
  caja(m, -0.5, 0.55, 0.36, -0.14, 0.78, 0.44, 1);      // tablero
  for (let i = 0; i < 4; i++) caja(m, -0.56 + i * 0.1, 0.3, 0.36, -0.52 + i * 0.1, 0.44, 0.42, 6);   // rejilla
  return fin(m);
}
/** caja de fusibles en la pared. Ranuras: 6 óxido, 7 encendido */
export function tablero(m = nuevo()) {
  caja(m, -0.3, 0, -0.08, 0.3, 0.42, 0.08, 6);
  caja(m, -0.24, 0.05, 0.08, 0.24, 0.37, 0.11, 1);
  caja(m, -0.14, 0.14, 0.11, 0.14, 0.26, 0.14, 7);
  return fin(m);
}

// ---------------------------------------------------------------- muebles
export function mesa(largo = 1.5, ancho = 0.8, alto = 0.76, m = nuevo()) {
  const ax = largo / 2, az = ancho / 2;
  caja(m, -ax, alto - 0.06, -az, ax, alto, az, 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) caja(m, sx * (ax - 0.1) - 0.04, 0, sz * (az - 0.08) - 0.04, sx * (ax - 0.1) + 0.04, alto - 0.06, sz * (az - 0.08) + 0.04, 2);
  return fin(m);
}
export function silla(m = nuevo()) {
  caja(m, -0.2, 0.42, -0.2, 0.2, 0.48, 0.2, 2);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) caja(m, sx * 0.17 - 0.03, 0, sz * 0.17 - 0.03, sx * 0.17 + 0.03, 0.42, sz * 0.17 + 0.03, 2);
  caja(m, -0.2, 0.48, -0.2, 0.2, 0.92, -0.14, 2);
  return fin(m);
}
export function catre(m = nuevo()) {
  caja(m, -0.5, 0.18, -1.0, 0.5, 0.3, 1.0, 6);          // somier
  caja(m, -0.48, 0.3, -0.98, 0.48, 0.45, 0.98, 4);      // colchón
  caja(m, -0.4, 0.45, 0.5, 0.4, 0.57, 0.95, 4);         // almohada
  for (const sz of [-1, 1]) caja(m, -0.5, 0, sz * 1.0 - 0.05, 0.5, sz > 0 ? 0.95 : 0.6, sz * 1.0 + 0.05, 6);
  return fin(m);
}
export function comoda(m = nuevo()) {
  caja(m, -0.45, 0, -0.26, 0.45, 0.9, 0.26, 2);
  for (let i = 0; i < 3; i++) { caja(m, -0.4, 0.08 + i * 0.27, 0.26, 0.4, 0.3 + i * 0.27, 0.3, 2); caja(m, -0.08, 0.16 + i * 0.27, 0.3, 0.08, 0.22 + i * 0.27, 0.34, 6); }
  return fin(m);
}
export function estante(m = nuevo()) {
  caja(m, -0.6, 0, -0.2, -0.54, 1.8, 0.2, 2); caja(m, 0.54, 0, -0.2, 0.6, 1.8, 0.2, 2);
  for (let i = 0; i < 4; i++) caja(m, -0.6, 0.35 + i * 0.45, -0.2, 0.6, 0.41 + i * 0.45, 0.2, 2);
  caja(m, -0.6, 1.74, -0.2, 0.6, 1.8, 0.2, 2);
  return fin(m);
}
export function cajon(s = 0.55, m = nuevo()) {
  caja(m, -s / 2, 0, -s / 2, s / 2, s, s / 2, 2);
  const b = 0.06;
  for (const [x0, y0, z0, x1, y1, z1] of [[-s / 2, 0, -s / 2, s / 2, b, s / 2], [-s / 2, s - b, -s / 2, s / 2, s, s / 2]]) caja(m, x0, y0, z0, x1, y1, z1, 6);
  return fin(m);
}
/** muelle de tablones sobre pilotes */
export function muelle(largo = 14, ancho = 2.6, m = nuevo()) {
  const ax = ancho / 2;
  caja(m, -ax, 0.5, -largo / 2, ax, 0.62, largo / 2, 2);
  for (let z = -largo / 2 + 0.6; z < largo / 2; z += 2.2) {
    for (const sx of [-1, 1]) {
      caja(m, sx * ax - 0.09, -1.6, z - 0.09, sx * ax + 0.09, 0.5, z + 0.09, 2);       // pilote
      caja(m, sx * ax - 0.07, 0.62, z - 0.07, sx * ax + 0.07, 1.42, z + 0.07, 2);      // poste de baranda
    }
  }
  for (const sx of [-1, 1]) caja(m, sx * ax - 0.06, 1.28, -largo / 2, sx * ax + 0.06, 1.4, largo / 2, 2);
  return fin(m);
}
/** roca: bloque irregular barato (8 esquinas movidas) */
export function roca(ancho = 3, alto = 1.4, semilla = 1, m = nuevo()) {
  let s = semilla * 9301 + 49297; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const a = ancho / 2, pts = [];
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([sx * a * (0.7 + r() * 0.5), 0, sz * a * (0.7 + r() * 0.5)]);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pts.push([sx * a * (0.3 + r() * 0.4), alto * (0.75 + r() * 0.4), sz * a * (0.3 + r() * 0.4)]);
  prisma(m, pts, 0);
  return fin(m);
}
