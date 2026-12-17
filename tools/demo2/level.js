// Nivel "La punta": faro, casa del farero y galpón sobre una punta rocosa, de noche y con camanchaca.
// Se juega en tercera persona con CÁMARAS FIJAS: cada ambiente tiene su cámara y su zona.
import { defaultData } from '../../js/core/gameobject.js';
import { emptyLogic, addNode } from '../../js/core/logic.js';
import * as P from './props.js';

export const SLOTS = ['roca', 'cemento', 'tabla', 'calamina', 'yeso', 'piso', 'oxido', 'encendido', 'blanco', 'rojo', 'vidrio', 'haz'];

/** grafo de lógica: cadena de bloques CUANDO → … → HACER */
function cadena(bloques) {
  const G = emptyLogic(); let x = 0, prev = null;
  for (const [k, t, p = {}, target] of bloques) {
    const n = addNode(G, k, t, x, 0); x += 240;
    Object.assign(n.p, p); if (target) n.target = target;
    if (prev) G.links.push({ f: [prev.id, prev.salida || '▶'], t: [n.id, 'in'] });
    prev = n;
  }
  return G;
}
/** grafo con una bifurcación Si/No */
function conSi(disparador, cond, siBloques, noBloques) {
  const G = emptyLogic();
  const d = addNode(G, 'cuando', disparador[0], 0, 0); Object.assign(d.p, disparador[1] || {});
  const si = addNode(G, 'flujo', 'si', 240, 0); si.p.cond = cond;
  G.links.push({ f: [d.id, '▶'], t: [si.id, 'in'] });
  const rama = (bloques, salida, y) => {
    let prev = si, sal = salida, x = 480;
    for (const [k, t, p = {}, target] of bloques) {
      const n = addNode(G, k, t, x, y); x += 240;
      Object.assign(n.p, p); if (target) n.target = target;
      G.links.push({ f: [prev.id, sal], t: [n.id, 'in'] }); prev = n; sal = '▶';
    }
  };
  rama(siBloques, 'Sí', 0); rama(noBloques, 'No', 220);
  return G;
}

export function levelEntities(M, T) {
  const ents = [], add = (d) => { ents.push(d); return d; };
  const mats = SLOTS.map(k => M[k]);
  const malla = (name, mesh, pos, rotY = 0, extra = {}) => add(defaultData('malla', {
    name, mesh, mats, pos, rot: [0, rotY, 0], solid: true, tag: 'Pared', ...extra }));
  /** objeto con el que se interactúa: lleva un animador vacío para que no se hornee en el fondo */
  const usable = (name, mesh, pos, rotY, logic, extra = {}) => malla(name, mesh, pos, rotY, {
    tag: 'Interactuable', logic, animator: { autoplay: 'quieto', clips: [{ name: 'quieto', duration: 2, loop: true, ease: 'lineal', tracks: {} }] }, ...extra });
  const quad = (name, tex, pos, w, h, extra = {}) => add(defaultData('quad', {
    name, texture: tex, pos, scl: [w, h, 1], tag: 'Decoración', shadow: { cast: false, receive: true },
    quad: { billboard: extra.bb || 'vertical', cutout: 0.5, unlit: false }, ...extra }));
  let s = 7; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);

  // ---------------------------------------------------------------- mar y punta rocosa
  add(defaultData('plano', { name: 'Mar', pos: [0, -1.3, 0], scl: [400, 400, 1], mats: [M.mar], tile: [60, 60], tag: 'Suelo', solid: false, shadow: { cast: false, receive: false } }));
  const punta = P.nuevo();
  P.caja(punta, -17, -2.2, -20, 17, 0, 15, 0);           // meseta principal
  P.caja(punta, -11, -2.2, 15, 11, -0.25, 19, 0);        // borde que baja al mar
  P.caja(punta, -20, -2.2, -12, -17, -0.6, 6, 0);
  P.caja(punta, 17, -2.2, -14, 20, -0.5, 4, 0);
  malla('Punta rocosa', punta, [0, 0, 0], 0, { tag: 'Suelo' });
  const rocas = P.nuevo();
  for (let i = 0; i < 14; i++) {
    const a = r() * 6.28, d = 16 + r() * 7;
    P.instanciar(rocas, P.roca(2 + r() * 3, 0.9 + r() * 1.6, i + 2), [Math.cos(a) * d, -0.5, Math.sin(a) * d * 0.9], r() * 360);
  }
  malla('Rocas de la orilla', rocas, [0, 0, 0], 0, { tag: 'Suelo' });
  for (let i = 0; i < 16; i++) quad(`Pasto ${i}`, T.pasto, [(r() - 0.5) * 30, 0, (r() - 0.5) * 30], 1.6, 1.0);

  // ---------------------------------------------------------------- muelle
  malla('Muelle', P.muelle(16, 2.6), [0, 0, 20], 0, { tag: 'Suelo' });
  malla('Rampa del muelle', (() => { const m = P.nuevo(); P.prisma(m, [[-1.3, 0, 12], [1.3, 0, 12], [1.3, 0.5, 13.6], [-1.3, 0.5, 13.6], [-1.3, 0.12, 12], [1.3, 0.12, 12], [1.3, 0.62, 13.6], [-1.3, 0.62, 13.6]], 2); return m; })(), [0, 0, 0], 0, { tag: 'Suelo' });

  // ---------------------------------------------------------------- casa, galpón y torre
  malla('Casa del farero', P.casa(9.4, 7.4, 3.1), [-7.5, 0, 2], 0);
  malla('Galpón', P.galpon(4.6, 3.8, 2.5), [7.5, 0, 4], 0);
  malla('Torre del faro', P.torre(13, 2.3, 1.5, 2), [2, 0, -13], 0);
  malla('Piso de la linterna', P.salaLinterna(1.75), [2, 14.12, -13], 0, { tag: 'Suelo' });
  // puerta de la torre (se corre cuando hay luz y llave)
  malla('Puerta de la torre', (() => { const m = P.nuevo(); P.caja(m, -0.55, 0, -0.09, 0.55, 2.05, 0.09, 6); P.caja(m, -0.5, 0.2, 0.09, 0.5, 1.9, 0.12, 2); return m; })(),
    [2, 0.05, -10.85], 0, { tag: 'Pared', animator: { autoplay: 'quieto', clips: [{ name: 'quieto', duration: 2, loop: true, ease: 'lineal', tracks: {} }] } });
  malla('Marco de la torre', (() => { const m = P.nuevo(); P.caja(m, -0.78, 0, -0.14, -0.55, 2.25, 0.14, 1); P.caja(m, 0.55, 0, -0.14, 0.78, 2.25, 0.14, 1); P.caja(m, -0.78, 2.05, -0.14, 0.78, 2.25, 0.14, 1); return m; })(), [2, 0.05, -10.85], 0);

  // ---------------------------------------------------------------- muebles de la casa
  const dentro = (x, z) => [-7.5 + x, 0.18, 2 + z];
  malla('Mesa', P.mesa(1.6, 0.85), dentro(-2.4, -1.6), 0, { tag: 'Decoración' });
  malla('Silla', P.silla(), dentro(-2.4, -0.6), 180, { tag: 'Decoración' });
  malla('Silla 2', P.silla(), dentro(-3.4, -1.6), 90, { tag: 'Decoración' });
  malla('Estante', P.estante(), dentro(-3.9, 2.4), 90, { tag: 'Decoración' });
  malla('Catre', P.catre(), dentro(2.4, 1.6), 0, { tag: 'Decoración' });
  malla('Cómoda', P.comoda(), dentro(3.3, -1.4), -90, { tag: 'Decoración' });
  quad('Nota en la pared', T.nota, [-9.9, 1.75, -1.45], 0.5, 0.66, { bb: 'ninguno' });
  // galpón
  const gal = (x, z) => [7.5 + x, 0.1, 4 + z];
  malla('Generador', P.generador(), gal(0, 1), 180, { tag: 'Interactuable' });
  malla('Cajones', (() => { const m = P.nuevo(); P.instanciar(m, P.cajon(0.55), [0, 0, 0]); P.instanciar(m, P.cajon(0.5), [0.6, 0, 0.15], 25); P.instanciar(m, P.cajon(0.45), [0.1, 0.55, 0.05], 12); return m; })(), gal(-1.4, -0.4), 0, { tag: 'Decoración' });
  malla('Tablero eléctrico', P.tablero(), gal(1.8, 0.4), -90, { tag: 'Decoración' });

  // ---------------------------------------------------------------- luces (se hornean en los fondos)
  const luz = (nombre, x, y, z, col, inten, dist, extra = {}) => add(defaultData('luz', {
    name: nombre, pos: [x, y, z], color: col, light: { intensity: inten, distance: dist }, ...extra }));
  luz('Luna', 0, 26, 14, '#8fb0d8', 0.75, 120);
  luz('Ampolleta de la sala', -9.8, 2.45, 0.6, '#ffcf8a', 0, 7, { visible: false });
  luz('Ampolleta de la pieza', -5.2, 2.45, 3.4, '#ffcf8a', 0, 6.5, { visible: false });
  luz('Ampolleta del galpón', 7.5, 2.1, 4.2, '#ffe0a8', 0, 6, { visible: false });
  luz('Luz del muelle', 0, 2.6, 14.5, '#bcd2e4', 1.1, 8);
  luz('Piloto del generador', 7.9, 0.65, 4.5, '#5aff8a', 0, 2.5, { visible: false });
  luz('Lámpara del faro', 2, 15.4, -13, '#fff0c0', 0, 26, { visible: false });

  // ---------------------------------------------------------------- cámaras fijas y sus zonas
  const zona = (nombre, pos, scl) => add(defaultData('vacio', { name: nombre, pos, scl, visible: true, editorHidden: false, tag: 'Zona' }));
  /** cámara fija apuntando a un punto: los grados se calculan solos (yaw = atan2(-dx, -dz)) */
  const camara = (nombre, pos, mira, zonaNombre, fov = 52) => {
    const dx = mira[0] - pos[0], dy = mira[1] - pos[1], dz = mira[2] - pos[2];
    const yaw = Math.atan2(-dx, -dz) * 180 / Math.PI;
    const pitch = Math.atan2(dy, Math.hypot(dx, dz)) * 180 / Math.PI;
    return add(defaultData('camara', { name: nombre, pos, rot: [pitch, yaw, 0], cam: { fov, zone: zonaNombre, hiRes: true, detail: true } }));
  };
  // interiores primero (zonas chicas), después los exteriores
  zona('Zona sala', [-9.6, 1.6, 2], [4.3, 3.2, 6.6]);
  camara('Cámara de la sala', [-11.35, 2.05, -0.9], [-8.6, 1.05, 4.2], 'Zona sala', 72);
  zona('Zona pieza', [-5.35, 1.6, 2], [4.3, 3.2, 6.6]);
  camara('Cámara de la pieza', [-3.65, 2.05, 4.9], [-6.4, 1.05, 0.6], 'Zona pieza', 72);
  zona('Zona galpón', [7.5, 1.3, 4], [4.1, 2.6, 3.3]);
  camara('Cámara del galpón', [6.3, 1.72, 2.62], [8.6, 0.75, 5.5], 'Zona galpón', 74);
  zona('Zona linterna', [2, 15.3, -13], [4, 2.6, 4]);
  camara('Cámara de la linterna', [2.85, 15.45, -12.15], [1.75, 14.5, -13.7], 'Zona linterna', 76);
  zona('Zona muelle', [0, 2, 21], [7.5, 7, 17]);
  camara('Cámara del muelle', [4.0, 3.8, 27.6], [0, 1.2, 17], 'Zona muelle', 50);
  zona('Zona patio', [0, 3, 9.5], [34, 9, 10]);
  camara('Cámara del patio', [-13, 6.0, 15.5], [-3, 1.2, 5], 'Zona patio', 56);
  zona('Zona explanada', [1, 3, -2], [34, 9, 13]);
  camara('Cámara de la explanada', [14, 6.2, 2.5], [1, 1.5, -6], 'Zona explanada', 56);
  zona('Zona torre', [2, 3, -12], [18, 9, 10]);
  camara('Cámara de la torre', [-6.5, 4.6, -6.0], [2.5, 2.6, -11.8], 'Zona torre', 52);

  // ---------------------------------------------------------------- jugador y partículas
  add(defaultData('spawn', { name: 'Inicio', pos: [0, 0.65, 25], rot: [0, 180, 0] }));
  add(defaultData('particulas', { name: 'Neblina del mar', pos: [0, 1, 10], tag: 'Efecto', particles: {
    max: 40, rate: 6, loop: true, life: [8, 14], speed: [0.15, 0.5], spread: 70, gravity: 0.01, drag: 0.5,
    size: [6, 11], color1: '#b9c6cf', color2: '#7c8c98', alpha: [0, 0.22], shape: 'caja', radius: 24, texture: 'suave', additive: false } }));
  add(defaultData('particulas', { name: 'Rocío', pos: [0, 6, 4], tag: 'Efecto', particles: {
    max: 70, rate: 24, loop: true, life: [1.6, 2.6], speed: [1.5, 3], spread: 8, gravity: -6, drag: 0.1,
    size: [0.035, 0.035], color1: '#cfe0ea', color2: '#9fb4c2', alpha: [0.5, 0.2], shape: 'caja', radius: 22, texture: 'cuadrado', additive: false } }));

  // ---------------------------------------------------------------- sonido
  add(defaultData('vacio', { name: 'Mar', pos: [0, 0, 22], tag: 'Audio', audio: { src: 'proc:lluvia', volume: 0.55, loop: true, spatial: true, range: 34, playOnStart: true } }));
  add(defaultData('vacio', { name: 'Viento de la punta', pos: [0, 4, -6], tag: 'Audio', audio: { src: 'proc:viento', volume: 0.6, loop: true, spatial: true, range: 40, playOnStart: true } }));

  // ================================================================ puzzle: devolver la luz al faro
  // 1. la linterna, sobre la mesa de la sala
  add(defaultData('objeto', { name: 'Linterna', item: { id: 'linterna', qty: 1 }, pos: [-9.9, 0.95, 0.4], scl: [0.5, 0.5, 0.5] }));
  // 2. el fusible, en el galpón
  usable('Fusible', (() => { const m = P.nuevo(); P.caja(m, -0.06, 0, -0.06, 0.06, 0.16, 0.06, 6); P.caja(m, -0.09, 0.03, -0.09, 0.09, 0.07, 0.09, 1); return m; })(),
    [-11.1, 1.12, 4.3], 0,
    cadena([
      ['cuando', 'usar', { once: true }],
      ['hacer', 'variable', { nombre: 'fusible', op: '=', valor: '1' }],
      ['hacer', 'sonido', { sonido: 'pickup', volumen: '0.9' }],
      ['hacer', 'ocultar', {}],
      ['hacer', 'mensaje', { texto: 'Un fusible de repuesto. El generador debe estar en el galpón.' }],
    ]), { solid: false });
  // 3. el generador: con el fusible enciende todo
  add(defaultData('trigger', { name: 'Usar el generador', pos: gal(0, 0.3), scl: [1.8, 2, 1.6], tag: 'Trigger',
    logic: conSi(['usar', { once: false }], 'fusible >= 1 y luz < 1',
      [['hacer', 'variable', { nombre: 'luz', op: '=', valor: '1' }],
       ['hacer', 'sonido', { sonido: 'interruptor', volumen: '1' }],
       ['hacer', 'mostrar', {}, 'nombre:Piloto del generador'],
       ['hacer', 'mostrar', {}, 'nombre:Ampolleta del galpón'],
       ['hacer', 'mostrar', {}, 'nombre:Ampolleta de la sala'],
       ['hacer', 'mostrar', {}, 'nombre:Ampolleta de la pieza'],
       ['hacer', 'mensaje', { texto: 'El generador arranca. Hay luz en la casa y en la torre.' }],
       ['flujo', 'esperar', { seg: '0.3' }],
       ['hacer', 'sonido', { sonido: 'zumbido', volumen: '0.5' }]],
      [['hacer', 'mensaje', { texto: 'El generador no parte: le falta un fusible.' }],
       ['hacer', 'sonido', { sonido: 'error', volumen: '0.7' }]]) }));
  // 4. la llave, en la cómoda de la pieza
  add(defaultData('trigger', { name: 'Revisar la cómoda', pos: dentro(3.1, -1.4), scl: [1.4, 2, 1.6], tag: 'Trigger',
    logic: cadena([
      ['cuando', 'usar', { once: true }],
      ['hacer', 'variable', { nombre: 'llave', op: '=', valor: '1' }],
      ['hacer', 'sonido', { sonido: 'pickup', volumen: '0.9' }],
      ['hacer', 'mensaje', { texto: 'En el cajón: la llave de la torre y una foto vieja.' }],
    ]) }));
  // 5. la puerta de la torre
  add(defaultData('trigger', { name: 'Abrir la torre', pos: [2, 1.1, -10.4], scl: [2.2, 2.4, 1.8], tag: 'Trigger',
    logic: conSi(['usar', { once: false }], 'llave >= 1 y luz >= 1',
      [['hacer', 'mover', { x: '-1.08', y: '0', z: '0', seg: '1.4' }, 'nombre:Puerta de la torre'],
       ['hacer', 'variable', { nombre: 'torre', op: '=', valor: '1' }],
       ['hacer', 'mensaje', { texto: 'La puerta cede. Adentro empieza la escalera de caracol.' }]],
      [['hacer', 'mensaje', { texto: 'Cerrada. Necesitas la llave y que el generador esté andando.' }],
       ['hacer', 'sonido', { sonido: 'error', volumen: '0.7' }]]) }));
  // 6. subir: al entrar por la puerta abierta, se sube a la sala de la linterna
  add(defaultData('trigger', { name: 'Escalera de caracol', pos: [2, 1.1, -12], scl: [1.6, 2.2, 1.6], tag: 'Trigger',
    logic: conSi(['entrar', { once: false }], 'torre >= 1',
      [['hacer', 'mensaje', { texto: 'Subes los ciento veinte peldaños…' }],
       ['flujo', 'esperar', { seg: '1.2' }],
       ['hacer', 'teleport', { x: '2.9', y: '14.3', z: '-13.6' }],
       ['hacer', 'sonido', { sonido: 'puerta', volumen: '0.5' }]],
      []) }));
  // 7. encender la lámpara
  add(defaultData('trigger', { name: 'Encender la lámpara', pos: [2, 15.1, -13], scl: [2.4, 2.2, 2.4], tag: 'Trigger',
    logic: cadena([
      ['cuando', 'usar', { once: true }],
      ['hacer', 'sonido', { sonido: 'interruptor', volumen: '1' }],
      ['hacer', 'mostrar', {}, 'nombre:Lámpara del faro'],
      ['hacer', 'mostrar', {}, 'nombre:Haz de luz'],
      ['hacer', 'mensaje', { texto: '¡La linterna del faro gira otra vez sobre la camanchaca!' }],
      ['flujo', 'esperar', { seg: '5' }],
      ['hacer', 'victoria', {}],
    ]) }));
  // el haz que gira (aparece al encender): cono largo y translúcido
  add(defaultData('malla', { name: 'Haz de luz', mats, pos: [2, 15.3, -13], visible: false, solid: false, tag: 'Efecto',
    mesh: (() => { const m = P.nuevo();
      P.prisma(m, [[-0.55, -0.5, 2.1], [0.55, -0.5, 2.1], [0.55, 0.5, 2.1], [-0.55, 0.5, 2.1], [-3.6, -2.8, 48], [3.6, -2.8, 48], [3.6, 2.8, 48], [-3.6, 2.8, 48]], 11);
      return m; })(),
    animator: { autoplay: 'girar', clips: [{ name: 'girar', duration: 9, loop: true, ease: 'lineal',
      tracks: { rot: [{ t: 0, v: [0, 0, 0] }, { t: 4.5, v: [0, 180, 0] }, { t: 9, v: [0, 360, 0] }] } }] },
    shadow: { cast: false, receive: false } }));

  // ---------------------------------------------------------------- guion de apertura
  add(defaultData('vacio', { name: 'Guion', pos: [0, 1, 24], visible: false, logic: cadena([
    ['cuando', 'inicio', {}],
    ['hacer', 'mensaje', { texto: 'Punta Ánimas · 03:40' }],
    ['flujo', 'esperar', { seg: '3.2' }],
    ['hacer', 'mensaje', { texto: 'El faro está apagado y hay un barco acercándose.' }],
    ['flujo', 'esperar', { seg: '3.6' }],
    ['hacer', 'mensaje', { texto: 'Busca con qué alumbrar: la casa del farero está abierta.' }],
    ['flujo', 'esperar', { seg: '4' }],
    ['hacer', 'mensaje', { texto: 'Acércate a las cosas y toca ✋ para usarlas.' }],
  ]) }));
  add(defaultData('vacio', { name: 'Bocina lejana', pos: [0, 2, 26], visible: false, logic: cadena([
    ['cuando', 'cada', { value: '21' }],
    ['hacer', 'sonido', { sonido: 'sirena', volumen: '0.35' }],
  ]) }));

  return ents;
}
