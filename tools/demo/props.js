// Modelos de la demo "Kagura", armados con el mismo formato de malla editable del motor
// (vértices + caras + ranura de material por cara). Todo en cajas y prismas: barato en un celular,
// y se puede abrir en el Editor de malla para seguir modelando.
import { addBox, faceNormal, faceCenter, compact } from '../../js/world/meshdata.js';

export const nuevo = () => ({ v: [], f: [], fmat: [] });
/** cierra las caras agregadas con la ranura de material indicada */
function slot(m, desde, s) { while (m.fmat.length < m.f.length) m.fmat.push(0); for (let i = desde; i < m.f.length; i++) m.fmat[i] = s; }
export function caja(m, x0, y0, z0, x1, y1, z1, s = 0) {
  const n = m.f.length; addBox(m, Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)); slot(m, n, s);
}
/** prisma de 8 esquinas: base p0..p3 y tapa p4..p7 (sirve para techos y rampas) */
export function prisma(m, c, s = 0) {
  const b = m.v.length / 3, n = m.f.length;
  for (const p of c) m.v.push(p[0], p[1], p[2]);
  const F = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].map(f => f.map(i => i + b));
  const ctr = c.reduce((a, p) => [a[0] + p[0] / 8, a[1] + p[1] / 8, a[2] + p[2] / 8], [0, 0, 0]);
  for (const f of F) {   // cada cara mira hacia afuera del centro
    const nn = faceNormal(m, f), cc = faceCenter(m, f);
    if ((cc[0] - ctr[0]) * nn[0] + (cc[1] - ctr[1]) * nn[1] + (cc[2] - ctr[2]) * nn[2] < 0) f.reverse();
  }
  m.f.push(...F); slot(m, n, s);
}
/** losa inclinada de techo: va de la alero (y0) al caballete (y1) en el eje X */
export function faldon(m, xA, yA, xB, yB, z0, z1, grosor = 0.16, s = 0) {
  const d = grosor;
  prisma(m, [[xA, yA, z0], [xB, yB, z0], [xB, yB, z1], [xA, yA, z1],
             [xA, yA + d, z0], [xB, yB + d, z0], [xB, yB + d, z1], [xA, yA + d, z1]], s);
}
const fin = (m) => { while (m.fmat.length < m.f.length) m.fmat.push(0); compact(m); return m; };

// ---------------------------------------------------------------- torii
/**
 * Torii estilo myōjin. Ranuras: 0 = madera bermellón, 1 = madera oscura (dintel), 2 = piedra (base).
 * k = escala general (1 → 4,6 m de ancho y 5,2 m de alto).
 */
export function torii(k = 1, m = nuevo()) {
  const sep = 1.95 * k, alto = 4.3 * k, gr = 0.2 * k;
  for (const sx of [-1, 1]) {
    const x = sx * sep;
    caja(m, x - gr * 1.35, 0, -gr * 1.35, x + gr * 1.35, 0.3 * k, gr * 1.35, 2);           // zapata de piedra
    caja(m, x - gr, 0.25 * k, -gr, x + gr, alto, gr, 0);                                    // columna
  }
  const nukY = alto - 1.0 * k;
  caja(m, -sep - 0.42 * k, nukY, -0.14 * k, sep + 0.42 * k, nukY + 0.3 * k, 0.14 * k, 1);   // nuki (travesaño)
  caja(m, -0.11 * k, nukY + 0.3 * k, -0.1 * k, 0.11 * k, alto, 0.1 * k, 1);                 // gakuzuka (poste central)
  caja(m, -sep - 0.62 * k, alto, -0.2 * k, sep + 0.62 * k, alto + 0.22 * k, 0.2 * k, 0);    // shimaki
  // kasagi: viga superior en 5 tramos que suben hacia las puntas (así se curva sin más polígonos)
  const anc = sep + 0.95 * k, tramo = (anc * 2) / 5, y0 = alto + 0.22 * k, h = 0.3 * k;
  for (let i = 0; i < 5; i++) {
    const xa = -anc + tramo * i, xb = xa + tramo;
    const sube = (x) => Math.pow(Math.abs(x) / anc, 2.6) * 0.42 * k;
    prisma(m, [[xa, y0 + sube(xa), -0.26 * k], [xb, y0 + sube(xb), -0.26 * k], [xb, y0 + sube(xb), 0.26 * k], [xa, y0 + sube(xa), 0.26 * k],
               [xa, y0 + sube(xa) + h, -0.26 * k], [xb, y0 + sube(xb) + h, -0.26 * k], [xb, y0 + sube(xb) + h, 0.26 * k], [xa, y0 + sube(xa) + h, 0.26 * k]], 1);
  }
  return fin(m);
}

// ---------------------------------------------------------------- farol de piedra (tōrō)
/** Ranuras: 2 = piedra, 7 = papel encendido. Alto ≈ 2,1 m */
export function farolPiedra(m = nuevo()) {
  caja(m, -0.38, 0, -0.38, 0.38, 0.22, 0.38, 2);      // base
  caja(m, -0.3, 0.22, -0.3, 0.3, 0.34, 0.3, 2);
  caja(m, -0.13, 0.34, -0.13, 0.13, 1.06, 0.13, 2);   // fuste
  caja(m, -0.33, 1.06, -0.33, 0.33, 1.2, 0.33, 2);    // plataforma
  // cámara de luz: marcos de piedra y papel en los cuatro lados
  caja(m, -0.26, 1.2, -0.26, 0.26, 1.28, 0.26, 2);
  for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const e = 0.235;
    if (ax) caja(m, ax * e, 1.28, -0.235, ax * 0.26, 1.66, 0.235, 2); else caja(m, -0.235, 1.28, az * e, 0.235, 1.66, az * 0.26, 2);
  }
  caja(m, -0.2, 1.3, -0.2, 0.2, 1.64, 0.2, 7);        // papel (brilla de noche)
  caja(m, -0.26, 1.66, -0.26, 0.26, 1.74, 0.26, 2);
  // techo a cuatro aguas, en dos escalones
  prisma(m, [[-0.52, 1.74, -0.52], [0.52, 1.74, -0.52], [0.52, 1.74, 0.52], [-0.52, 1.74, 0.52],
             [-0.3, 1.99, -0.3], [0.3, 1.99, -0.3], [0.3, 1.99, 0.3], [-0.3, 1.99, 0.3]], 2);
  caja(m, -0.1, 1.99, -0.1, 0.1, 2.12, 0.1, 2);       // remate
  return fin(m);
}

// ---------------------------------------------------------------- farol de papel sobre poste
/** Ranuras: 1 = madera oscura, 7 = papel encendido */
export function farolPoste(alto = 2.6, m = nuevo()) {
  caja(m, -0.09, 0, -0.09, 0.09, alto, 0.09, 1);
  caja(m, -0.3, alto, -0.08, 0.3, alto + 0.08, 0.08, 1);
  caja(m, -0.18, alto - 0.62, -0.18, 0.18, alto - 0.06, 0.18, 7);
  caja(m, -0.21, alto - 0.7, -0.21, 0.21, alto - 0.62, 0.21, 1);
  caja(m, -0.21, alto - 0.06, -0.21, 0.21, alto, 0.21, 1);
  return fin(m);
}

// ---------------------------------------------------------------- techo japonés (irimoya simplificado)
/**
 * Techo de dos aguas con alero hondo y punta levantada. Ranuras: 3 = teja, 1 = madera oscura.
 * ancho en X, largo en Z. El caballete corre en Z.
 */
export function techo(m, ancho, largo, yAlero, yCumbre, vuelo = 0.9, sTeja = 3, sMadera = 1) {
  const xa = ancho / 2 + vuelo, z0 = -largo / 2 - vuelo, z1 = largo / 2 + vuelo;
  for (const sx of [-1, 1]) {
    // dos tramos: el de arriba más inclinado y el alero casi plano (curva de los templos)
    const xm = sx * (ancho / 2) * 0.52, ym = yAlero + (yCumbre - yAlero) * 0.62;
    faldon(m, 0, yCumbre, xm, ym, z0, z1, 0.18, sTeja);
    faldon(m, xm, ym, sx * xa, yAlero, z0, z1, 0.18, sTeja);
  }
  caja(m, -0.18, yCumbre, z0, 0.18, yCumbre + 0.3, z1, sMadera);                       // caballete
  for (const sz of [-1, 1]) caja(m, -ancho / 2 - vuelo, yAlero - 0.12, sz * (largo / 2 + vuelo) - 0.08, ancho / 2 + vuelo, yAlero + 0.06, sz * (largo / 2 + vuelo) + 0.08, sMadera);
  return m;
}

// ---------------------------------------------------------------- santuario (honden)
/** Ranuras: 0 = madera bermellón, 1 = madera oscura, 2 = piedra, 3 = teja, 4 = yeso blanco */
export function santuario(ancho = 9, largo = 7, m = nuevo()) {
  const ax = ancho / 2, az = largo / 2, gr = 0.3, altoM = 3.2, piso = 0.72;
  caja(m, -ax - 1.1, 0, -az - 1.1, ax + 1.1, 0.5, az + 1.1, 2);           // basamento de piedra
  caja(m, -ax - 0.7, 0.5, -az - 0.7, ax + 0.7, piso, az + 0.7, 1);        // tarima de madera (engawa)
  for (const sx of [-1, 1]) for (const sz of [-1, 1])                      // barandas
    caja(m, sx * (ax + 0.62), piso, sz * (az + 0.62) - 0.06, sx * (ax + 0.7), 1.12, sz * (az + 0.62) + 0.06, 0);
  // cuerpo hueco: cuatro muros y un vano al frente (-Z) para entrar
  const vano = 1.85;
  caja(m, -ax, piso, az - gr, ax, altoM, az, 4);                           // fondo
  for (const sx of [-1, 1]) caja(m, sx * ax, piso, -az, sx * (ax - gr), altoM, az, 4);   // laterales
  caja(m, -ax, piso, -az, -vano, altoM, -az + gr, 4);                      // frente izquierdo
  caja(m, vano, piso, -az, ax, altoM, -az + gr, 4);                        // frente derecho
  caja(m, -vano, 3.0, -az, vano, altoM, -az + gr, 1);                      // dintel del vano
  caja(m, -ax + gr, piso, -az + gr, ax - gr, piso + 0.06, az - gr, 8);     // tatami del interior
  caja(m, -1.5, piso, az - gr - 0.9, 1.5, piso + 1.0, az - gr, 1);         // altar interior
  caja(m, -0.5, piso + 1.0, az - gr - 0.7, 0.5, piso + 1.5, az - gr - 0.1, 7);   // espejo sagrado (brilla)
  for (const sx of [-1, 1]) for (const sz of [-1, 1])                      // pilares de las esquinas
    caja(m, sx * ax - 0.16, piso, sz * az - 0.16, sx * ax + 0.16, 3.35, sz * az + 0.16, 0);
  caja(m, -ax - 0.05, altoM, -az - 0.05, ax + 0.05, 3.5, az + 0.05, 1);    // viga de coronación
  caja(m, -ax + gr, 3.42, -az + gr, ax - gr, 3.5, az - gr, 1);             // cielo raso
  techo(m, ancho + 0.6, largo + 0.6, 3.5, 5.6, 1.3, 3, 1);
  // escalinata de entrada (al frente, -Z)
  for (let i = 0; i < 3; i++) caja(m, -1.5, 0.5 - i * 0.18, -az - 1.1 - i * 0.34, 1.5, 0.68 - i * 0.18, -az - 0.7 - i * 0.34, 2);
  return fin(m);
}

// ---------------------------------------------------------------- casa del pueblo (machiya)
/** Ranuras: 0 = madera bermellón (no se usa), 1 = madera oscura, 3 = teja, 4 = yeso, 5 = shoji */
export function machiya(ancho = 5.5, largo = 4.5, alto = 2.9, m = nuevo()) {
  const ax = ancho / 2, az = largo / 2;
  caja(m, -ax - 0.15, 0, -az - 0.15, ax + 0.15, 0.32, az + 0.15, 2);       // zócalo de piedra
  caja(m, -ax, 0.32, -az, ax, alto, az, 4);                                 // muros
  caja(m, -ax + 0.25, 0.42, -az - 0.06, ax - 0.25, alto - 0.5, -az + 0.06, 5);   // frente de shoji
  for (const sx of [-1, 1]) caja(m, sx * ax - 0.12, 0.32, -az - 0.12, sx * ax + 0.12, alto + 0.1, -az + 0.12, 1);
  caja(m, -ax - 0.1, alto, -az - 0.1, ax + 0.1, alto + 0.22, az + 0.1, 1);  // viga
  techo(m, ancho + 0.4, largo + 0.4, alto + 0.22, alto + 1.5, 0.75, 3, 1);
  return fin(m);
}

// ---------------------------------------------------------------- puente curvo (taiko-bashi)
/** Ranuras: 0 = madera bermellón, 1 = madera oscura */
export function puente(largo = 9, ancho = 2.6, arco = 1.1, m = nuevo()) {
  const n = 6, ax = ancho / 2, h = (t) => Math.sin(t * Math.PI) * arco + 0.06;   // las puntas casi tocan el suelo: se sube de un paso
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n, z0 = -largo / 2 + largo * t0, z1 = -largo / 2 + largo * t1, y0 = h(t0), y1 = h(t1);
    prisma(m, [[-ax, y0, z0], [ax, y0, z0], [ax, y1, z1], [-ax, y1, z1],
               [-ax, y0 + 0.16, z0], [ax, y0 + 0.16, z0], [ax, y1 + 0.16, z1], [-ax, y1 + 0.16, z1]], 1);
    for (const sx of [-1, 1]) {   // pasamanos
      const x = sx * ax;
      caja(m, x - 0.07, y0 + 0.16, z0, x + 0.07, y0 + 0.95, z0 + 0.14, 0);
      prisma(m, [[x - 0.07, y0 + 0.82, z0], [x + 0.07, y0 + 0.82, z0], [x + 0.07, y1 + 0.82, z1], [x - 0.07, y1 + 0.82, z1],
                 [x - 0.07, y0 + 0.95, z0], [x + 0.07, y0 + 0.95, z0], [x + 0.07, y1 + 0.95, z1], [x - 0.07, y1 + 0.95, z1]], 0);
    }
  }
  return fin(m);
}

// ---------------------------------------------------------------- komainu (perro-león guardián)
/** Ranura 2 = piedra */
export function komainu(mira = 1, m = nuevo()) {
  caja(m, -0.42, 0, -0.52, 0.42, 0.5, 0.52, 2);                 // pedestal
  caja(m, -0.22, 0.5, -0.38, 0.22, 1.02, 0.3, 2);               // cuerpo
  caja(m, -0.17, 1.0, -0.1, 0.17, 1.42, 0.26, 2);               // cabeza
  caja(m, -0.2, 1.3, 0.0, 0.2, 1.44, 0.18, 2);                  // melena
  caja(m, -0.09, 1.08, 0.24, 0.09, 1.26, 0.34, 2);              // hocico
  for (const sx of [-1, 1]) caja(m, sx * 0.12 - 0.07, 0.5, 0.16, sx * 0.12 + 0.07, 0.82, 0.34, 2);   // patas delanteras
  caja(m, -0.08, 0.95, -0.52, 0.08, 1.35, -0.3, 2);             // cola
  if (mira < 0) for (let i = 2; i < m.v.length; i += 3) m.v[i] = -m.v[i];
  return fin(m);
}

// ---------------------------------------------------------------- caja de ofrendas (saisen-bako)
/** Ranuras: 1 = madera oscura, 2 = piedra */
export function ofrendas(m = nuevo()) {
  caja(m, -0.9, 0, -0.45, 0.9, 0.62, 0.45, 1);
  caja(m, -0.95, 0.62, -0.5, 0.95, 0.72, 0.5, 1);
  for (let i = -3; i <= 3; i++) caja(m, i * 0.24 - 0.07, 0.72, -0.4, i * 0.24 + 0.07, 0.8, 0.4, 1);   // rejilla
  return fin(m);
}

// ---------------------------------------------------------------- fuente de purificación (temizuya)
/** Ranuras: 0 = bermellón, 1 = madera oscura, 2 = piedra, 3 = teja, 6 = agua */
export function temizuya(m = nuevo()) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) caja(m, sx * 1.3 - 0.11, 0, sz * 1.0 - 0.11, sx * 1.3 + 0.11, 2.3, sz * 1.0 + 0.11, 0);
  caja(m, -1.45, 2.3, -1.15, 1.45, 2.5, 1.15, 1);
  techo(m, 3.1, 2.5, 2.5, 3.5, 0.6, 3, 1);
  caja(m, -0.95, 0, -0.6, 0.95, 0.62, 0.6, 2);         // pila
  caja(m, -0.8, 0.5, -0.45, 0.8, 0.64, 0.45, 6);       // agua
  return fin(m);
}

// ---------------------------------------------------------------- escalinata de piedra
/** Ranura 2 = piedra. n escalones de huella `huella` y contrahuella `ch`. */
export function escalinata(n = 10, ancho = 6, huella = 0.75, ch = 0.26, m = nuevo()) {
  const ax = ancho / 2;
  // cada peldaño es macizo desde el suelo: así se sube caminando y no hay huecos por debajo
  for (let i = 0; i < n; i++) caja(m, -ax, 0, -(i + 1) * huella, ax, (i + 1) * ch, -i * huella, 2);
  for (const sx of [-1, 1]) {   // muretes laterales que acompañan la pendiente
    for (let i = 0; i < n; i++) {
      const x = sx * ax;
      prisma(m, [[x, 0, -(i + 1) * huella], [x + sx * 0.4, 0, -(i + 1) * huella], [x + sx * 0.4, 0, -i * huella], [x, 0, -i * huella],
                 [x, (i + 1) * ch + 0.34, -(i + 1) * huella], [x + sx * 0.4, (i + 1) * ch + 0.34, -(i + 1) * huella],
                 [x + sx * 0.4, i * ch + 0.34, -i * huella], [x, i * ch + 0.34, -i * huella]], 2);
    }
  }
  return fin(m);
}

// ---------------------------------------------------------------- muro de recinto (tamagaki)
/** Ranuras: 0 = bermellón, 3 = teja */
export function muro(largo = 10, alto = 1.8, m = nuevo()) {
  caja(m, -largo / 2, 0, -0.16, largo / 2, alto, 0.16, 0);
  caja(m, -largo / 2, alto, -0.3, largo / 2, alto + 0.16, 0.3, 3);
  for (let x = -largo / 2 + 0.3; x < largo / 2; x += 1.6) caja(m, x - 0.1, 0, -0.22, x + 0.1, alto + 0.05, 0.22, 0);
  return fin(m);
}

// ---------------------------------------------------------------- fusionar copias
/**
 * Copia `src` dentro de `m` desplazada y girada en Y. Sirve para juntar muchas piezas iguales
 * en una sola malla: menos llamadas de dibujo, que es lo que más pesa en un celular.
 */
export function instanciar(m, src, [x, y, z] = [0, 0, 0], rotY = 0, escala = 1) {
  const base = m.v.length / 3, c = Math.cos(rotY * Math.PI / 180), s = Math.sin(rotY * Math.PI / 180);
  for (let i = 0; i < src.v.length; i += 3) {
    const vx = src.v[i] * escala, vy = src.v[i + 1] * escala, vz = src.v[i + 2] * escala;
    m.v.push(vx * c + vz * s + x, vy + y, -vx * s + vz * c + z);
  }
  for (let k = 0; k < src.f.length; k++) { m.f.push(src.f[k].map(i => i + base)); m.fmat.push(src.fmat?.[k] | 0); }
  return m;
}
