// Nivel "Monte Kagura": se arma por código con los mismos datos que guarda el editor,
// así que después se puede abrir, mover y seguir editando dentro de Nextco.
// El camino sube hacia -Z: entrada → bambú → puente → pueblo → senbon torii → santuario.
import { defaultData } from '../../js/core/gameobject.js';
import * as P from './props.js';

// ranuras de material compartidas por todas las mallas de la demo
export const SLOTS = ['mad_roja', 'mad_osc', 'piedra', 'teja', 'yeso', 'shoji', 'agua', 'papel', 'tatami', 'musgo'];

export function levelEntities(M, T, A = {}) {
  const ents = [];
  const add = (d) => { ents.push(d); return d; };
  const mats = SLOTS.map(k => M[k]);
  /** malla editable con las 8 ranuras del proyecto */
  const malla = (name, mesh, pos, rotY = 0, extra = {}) => add(defaultData('malla', {
    name, mesh, mats, pos, rot: [0, rotY, 0], solid: true, smooth: false, tag: 'Pared', ...extra,
  }));
  /** quad recortado (follaje, carteles): dos triángulos, lo más barato que hay */
  const quad = (name, tex, pos, w, h, extra = {}) => add(defaultData('quad', {
    name, texture: tex, pos, scl: [w, h, 1], tag: 'Decoración', shadow: { cast: false, receive: true },
    quad: { billboard: extra.bb || 'vertical', cutout: 0.5, unlit: false }, ...extra,
  }));
  const rnd = (seed) => { let s = seed; return () => ((s = (s * 16807) % 2147483647) / 2147483647); };
  const r = rnd(1234);

  // ---------------------------------------------------------------- suelo y caminos
  add(defaultData('plano', { name: 'Suelo del valle', pos: [0, 0, -14], scl: [150, 160, 1], mats: [M.tierra], tile: [50, 54], tag: 'Suelo', uvMundo: true, shadow: { cast: false, receive: true } }));
  const camino = (z0, z1, x = 0, ancho = 7) => add(defaultData('plano', {
    name: 'Camino', pos: [x, 0.02, (z0 + z1) / 2], scl: [ancho, Math.abs(z1 - z0), 1], rot: [-90, 0, 0],
    mats: [M.grava], tile: [ancho / 1.6, Math.abs(z1 - z0) / 1.6], tag: 'Suelo', shadow: { cast: false, receive: true },
  }));
  camino(34, -38);                                   // sandō principal
  camino(-34, -36.4, 0, 9);
  add(defaultData('plano', { name: 'Explanada del santuario', pos: [0, 2.62, -56], scl: [34, 26, 1], rot: [-90, 0, 0], mats: [M.grava], tile: [21, 16], tag: 'Suelo' }));
  // ladera que sostiene la explanada
  malla('Terraplén', (() => { const m = P.nuevo(); P.caja(m, -17, -1, -69, 17, 2.62, -43, 2); return m; })(), [0, 0, 0], 0, { name: 'Terraplén del santuario' });

  // ---------------------------------------------------------------- arroyo y puente
  add(defaultData('plano', { name: 'Arroyo', pos: [0, 0.06, 6], scl: [120, 7, 1], rot: [-90, 0, 0], mats: [M.agua], tile: [24, 1.4], tag: 'Suelo', solid: false, shadow: { cast: false, receive: false } }));
  malla('Cauce', (() => { const m = P.nuevo(); P.caja(m, -60, -0.9, 2.4, 60, 0.05, 9.6, 2); return m; })(), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Puente del arroyo', P.puente(10.5, 2.8, 1.15), [0, 0.04, 6], 0, { name: 'Puente' });

  // ---------------------------------------------------------------- torii de entrada
  malla('Torii de entrada', P.torii(1.3), [0, 0, 26], 0, { tag: 'Pared' });
  const guardianes = P.nuevo();
  P.instanciar(guardianes, P.komainu(1), [-3.6, 0, 23.5]); P.instanciar(guardianes, P.komainu(-1), [3.6, 0, 23.5]);
  P.instanciar(guardianes, P.komainu(1), [-4.2, 2.62, -49.5]); P.instanciar(guardianes, P.komainu(-1), [4.2, 2.62, -49.5]);
  malla('Komainu', guardianes, [0, 0, 0], 0, { shadow: { cast: false, receive: true } });
  quad('Cartel del santuario', T.cartel, [-4.6, 1.5, 26], 0.9, 2.7, { bb: 'ninguno' });

  // ---------------------------------------------------------------- faroles del camino
  // los faroles del camino van juntos en una sola malla: 16 piezas, una sola llamada de dibujo
  const faroles = P.nuevo(), toro = P.farolPiedra();
  for (let z = 20; z >= -36; z -= 8) { P.instanciar(faroles, toro, [-4.9, 0, z]); P.instanciar(faroles, toro, [4.9, 0, z]); }
  malla('Faroles del sandō', faroles, [0, 0, 0], 0, { tag: 'Farol', solid: false , shadow: { cast: false, receive: true } });

  // ---------------------------------------------------------------- bosque de bambú
  for (let i = 0; i < 30; i++) {
    const lado = i % 2 ? 1 : -1, z = 24 - (i / 30) * 26 + r() * 3;
    const x = lado * (6 + r() * 12);
    quad(`Bambú ${i}`, r() > 0.5 ? T.bambu : T.bambu2, [x, 0, z], 3.6 + r() * 2, 8 + r() * 4.5);
  }
  for (let i = 0; i < 8; i++) quad(`Hierba ${i}`, T.hierba, [(r() - 0.5) * 20, 0, 24 - r() * 26], 2.2, 1.4);
  // claro con el primer omamori
  malla('Farol del claro', P.farolPoste(2.4), [-12.5, 0, 15], 0, { tag: 'Farol', solid: false });
  for (const [x, z] of [[-16, 12], [-15, 18], [-10, 11]]) quad('Pino', T.pino, [x, 0, z], 5.5, 7.5);

  // ---------------------------------------------------------------- pueblo
  const casas = [[-8.5, -3, 90], [-8.5, -12, 90], [8.5, -5, -90], [8.5, -14, -90]];
  casas.forEach(([x, z, ry], i) => {
    malla(`Casa ${i + 1}`, P.machiya(5.5 + (i % 2) * 1.2, 4.5, 2.9 + (i % 2) * 0.2), [x, 0, z], ry);
    const sx = Math.sign(x);
    quad(`Noren ${i + 1}`, i % 2 ? T.noren2 : T.noren, [x - sx * 2.9, 1.95, z], 1.9, 1.25, { bb: 'ninguno', rot: [0, 90, 0] });
    malla(`Farol de casa ${i + 1}`, P.farolPoste(2.5), [x - sx * 3.4, 0, z + 2.6], 0, { tag: 'Farol', solid: false });
  });
  quad('Cartel de la posada', T.cartel2, [-5.4, 2.2, -8], 0.8, 2.4, { bb: 'ninguno', rot: [0, 90, 0] });
  for (let i = 0; i < 6; i++) quad(`Sakura ${i}`, T.sakura, [(i % 2 ? 1 : -1) * (13 + r() * 5), 0, -2 - i * 3.5], 7, 8.2);

  // ---------------------------------------------------------------- senbon torii (pasillo)
  const senbon = P.nuevo(), chico = P.torii(0.74);
  for (let i = 0; i < 13; i++) P.instanciar(senbon, chico, [0, 0, -23 - i * 1.5]);
  malla('Senbon torii', senbon, [0, 0, 0], 0, { tag: 'Decoración', solid: false , shadow: { cast: false, receive: true } });
  for (let i = 0; i < 8; i++) quad(`Bambú alto ${i}`, T.bambu2, [(i % 2 ? 1 : -1) * (5.5 + r() * 4), 0, -22 - r() * 16], 4, 10);

  // ---------------------------------------------------------------- escalinata y recinto
  // la escalinata termina justo en la cara del terraplén (z = -43), así que arranca 6,8 m antes
  malla('Escalinata', P.escalinata(11, 9, 0.62, 0.245), [0, 0, -36.2], 0, { tag: 'Suelo' });
  const muros = P.nuevo(), lado = P.muro(22, 1.9), fondo = P.muro(33, 1.9), frente = P.muro(11, 1.9);
  P.instanciar(muros, lado, [-16.6, 2.62, -56], 90); P.instanciar(muros, lado, [16.6, 2.62, -56], 90);
  P.instanciar(muros, fondo, [0, 2.62, -67.4]); P.instanciar(muros, frente, [-11, 2.62, -45.2]); P.instanciar(muros, frente, [11, 2.62, -45.2]);
  malla('Muros del recinto', muros, [0, 0, 0], 0, { tag: 'Pared' });

  // ---------------------------------------------------------------- explanada del santuario
  malla('Torii del santuario', P.torii(1.15), [0, 2.62, -46.5], 0);
  malla('Fuente de purificación', P.temizuya(), [-9.5, 2.62, -51], 0);
  malla('Santuario', P.santuario(10, 8), [0, 2.62, -60], 0, { name: 'Santuario', tag: 'Pared' });
  malla('Caja de ofrendas', P.ofrendas(), [0, 2.62, -54.6], 0);
  const farolesRec = P.nuevo();
  for (const [x, z] of [[-7, -57], [7, -57], [-7, -63], [7, -63]]) P.instanciar(farolesRec, toro, [x, 2.62, z]);
  malla('Faroles del recinto', farolesRec, [0, 0, 0], 0, { tag: 'Farol', solid: false , shadow: { cast: false, receive: true } });
  for (let i = 0; i < 5; i++) quad(`Pino del recinto ${i}`, T.pino, [(i % 2 ? 1 : -1) * (13 + r() * 2), 2.62, -52 - i * 3.6], 6, 8);
  // puerta interior: dos hojas que se corren con los tres omamori
  const hoja = (nombre, sx) => malla(nombre, (() => {
    const m = P.nuevo();
    P.caja(m, sx > 0 ? 0 : -1.72, 0, -0.1, sx > 0 ? 1.72 : 0, 3.0, 0.1, 0);
    for (let i = 0; i < 3; i++) P.caja(m, sx > 0 ? 0.04 : -1.72, 0.55 + i * 0.95, -0.15, sx > 0 ? 1.72 : -0.04, 0.72 + i * 0.95, 0.15, 1);
    P.caja(m, sx > 0 ? 0.04 : -1.72, 0, -0.15, sx > 0 ? 0.16 : -0.04, 3.0, 0.15, 1);
    return m;
  })(), [0, 3.34, -56.1], 0, { tag: 'Pared' });
  hoja('Hoja izquierda', -1); hoja('Hoja derecha', 1);
  // dintel y jambas del portal, fijos
  malla('Portal del honden', (() => {
    const m = P.nuevo();
    P.caja(m, -2.05, 0, -0.22, -1.72, 3.35, 0.22, 0); P.caja(m, 1.72, 0, -0.22, 2.05, 3.35, 0.22, 0);
    P.caja(m, -2.2, 3.0, -0.3, 2.2, 3.35, 0.3, 1);
    return m;
  })(), [0, 3.34, -56.1], 0, { tag: 'Pared' });
  // shimenawa: soga trenzada sobre la puerta
  add(defaultData('cilindro', { name: 'Shimenawa', pos: [0, 6.0, -56.1], rot: [0, 0, 90], scl: [0.26, 3.4, 0.26], color: '#d8c89a', mats: [M.soga], tag: 'Decoración' }));

  // ---------------------------------------------------------------- jugador, luces y salida
  add(defaultData('spawn', { name: 'Inicio', pos: [0, 0, 32], rot: [0, 0, 0] }));
  add(defaultData('salida', { name: 'Salida del nivel', pos: [0, 3.45, -59.2], scl: [3.2, 0.3, 2.6], color: '#ffd24a' }));
  const luz = (x, y, z, col, inten, dist, nombre) => add(defaultData('luz', { name: nombre, pos: [x, y, z], color: col, light: { intensity: inten, distance: dist } }));
  luz(0, 3.2, 24, '#ffb66a', 2.6, 15, 'Luz del torii');
  luz(-12.5, 2.3, 15, '#ffc07a', 2.2, 11, 'Luz del claro');
  luz(0, 2.6, 6, '#cfe2ff', 1.8, 14, 'Luz del puente');
  luz(-5, 2.4, -8, '#ffb66a', 2.6, 14, 'Luz del pueblo');
  luz(5, 2.4, -13, '#ffb66a', 2.4, 13, 'Luz del pueblo 2');
  luz(0, 2.2, -30, '#ff9a4a', 2.2, 12, 'Luz del pasillo');
  luz(0, 5.4, -56, '#ffd9a0', 3.4, 20, 'Luz del santuario');
  luz(0, 4.6, -59.4, '#ffcf8a', 3.2, 11, 'Luz del altar');
  luz(0, 3.9, -57.4, '#ffe0b0', 1.6, 7, 'Luz del vano');

  // ---------------------------------------------------------------- sonido del lugar
  if (A.viento) add(defaultData('vacio', { name: 'Viento del bambú', pos: [0, 3, 16], tag: 'Audio',
    audio: { src: A.viento, volume: 0.75, loop: true, spatial: true, range: 30, playOnStart: true } }));
  add(defaultData('vacio', { name: 'Rumor del arroyo', pos: [0, 0.6, 6], tag: 'Audio',
    audio: { src: 'proc:lluvia', volume: 0.5, loop: true, spatial: true, range: 16, playOnStart: true } }));
  add(defaultData('vacio', { name: 'Campanilla del santuario', pos: [0, 4, -57], tag: 'Audio',
    audio: { src: 'proc:zumbido', volume: 0.22, loop: true, spatial: true, range: 20, playOnStart: true } }));

  // ---------------------------------------------------------------- partículas
  add(defaultData('particulas', { name: 'Pétalos de sakura', pos: [0, 9, -6], tag: 'Efecto', particles: {
    max: 90, rate: 14, burst: 0, loop: true, life: [7, 11], speed: [0.25, 0.7], spread: 25, gravity: -0.22, drag: 0.5,
    size: [0.3, 0.26], color1: '#ffd9e6', color2: '#f2a8c4', alpha: [0.95, 0.5], shape: 'caja', radius: 22, texture: 'suave', additive: false,
  } }));
  add(defaultData('particulas', { name: 'Neblina del arroyo', pos: [0, 0.5, 6], tag: 'Efecto', particles: {
    max: 26, rate: 4, loop: true, life: [6, 10], speed: [0.1, 0.3], spread: 80, gravity: 0.02, drag: 0.6,
    size: [3.5, 6], color1: '#cfe0e6', color2: '#9fb4bd', alpha: [0, 0.26], shape: 'caja', radius: 16, texture: 'suave', additive: false,
  } }));
  add(defaultData('particulas', { name: 'Luciérnagas del bambú', pos: [-11, 1.4, 16], tag: 'Efecto', particles: {
    max: 26, rate: 4, loop: true, life: [3, 6], speed: [0.1, 0.4], spread: 180, gravity: 0.05, drag: 0.2,
    size: [0.09, 0.07], color1: '#e8ff70', color2: '#90ff40', alpha: [0, 1], shape: 'caja', radius: 5, texture: 'suave', additive: true,
  } }));
  add(defaultData('particulas', { name: 'Incienso', pos: [0, 3.5, -54.6], tag: 'Efecto', particles: {
    max: 24, rate: 6, loop: true, life: [3.5, 6], speed: [0.25, 0.6], spread: 12, gravity: 0.12, drag: 0.4,
    size: [0.2, 1.6], color1: '#e8e4dc', color2: '#9a968e', alpha: [0.5, 0], shape: 'esfera', radius: 0.25, texture: 'suave', additive: false,
  } }));

  return ents;
}
