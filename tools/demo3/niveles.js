// Los cinco lugares de "Camanchaca · la noche larga". Cada función devuelve la lista de objetos de una escena.
import { defaultData } from '../../js/core/gameobject.js';
import { presetConfig } from '../../js/core/particles.js';
import { addNode } from '../../js/core/logic.js';
import { levelEntities } from '../demo2/level.js';
import * as P from './piezas.js';
import { crear, derecha, grafo, c, h, f, dato, si } from './logica.js';

const R = P.RAN;
const msj = (texto) => h('mensaje', { texto }), son = (sonido, volumen = '0.9', a = 'self') => h('sonido', { sonido, volumen }, a);
const pon = (nombre, valor, op = '=') => h('variable', { nombre, op, valor: String(valor) }), meta = (t) => pon('objetivo', t);
const una = { once: true };

// ================================================================ La punta (el faro)
export function punta(mats, T) {
  const K = crear(mats), base = levelEntities(mats.porNombre, T);
  const quitar = ['Fusible', 'Usar el generador', 'Revisar la cómoda', 'Abrir la torre', 'Guion'];
  K.ents.push(...base.filter(d => !quitar.includes(d.name)));
  for (const d of K.ents) if (d.type === 'camara') d.rot = derecha(d.rot[0], d.rot[1]);
  const sp = K.ents.find(d => d.type === 'spawn'); jugador(sp);

  K.vacio('Guion', [0, 1, 24], { logic: grafo([[c('inicio', una), msj('Punta Ánimas · 03:40'), f('esperar', { seg: '3' }), msj('El faro está apagado y hay un barco acercándose.'), f('esperar', { seg: '3.6' }), msj('Nadie contesta en la casa del farero.')]]) });
  K.objeto('Cuchillo de pesca', 'cuchillo', 1, [-1.0, 0.75, 16.5]);
  K.objeto('Boldo del patio', 'boldo', 1, [5.2, 0.3, 7.4]);
  K.usar('Revisar la cómoda', [-4.4, 1.1, 0.6], [1.4, 2, 1.6], grafo([[c('usar', una), h('dar_objeto', { objeto: 'pistola', cantidad: '1' }), h('dar_objeto', { objeto: 'balas', cantidad: '14' }), son('pickup'), msj('La pistola del farero y una nota: «La llave de la torre va conmigo. Bajo a la gruta.»'), meta('Conseguir un fusible en la conservera de la caleta'), f('esperar', { seg: '4' }), msj('Al generador le falta un fusible. En la conservera de la caleta tenían.')]]));
  K.usar('Usar el generador', [7.5, 1.1, 4.3], [1.8, 2, 1.6], grafo([[c('usar'), si('item_fusible >= 1', [
    h('quitar_objeto', { objeto: 'fusible', cantidad: '1' }), pon('luz', 1), son('interruptor', '1'),
    ...['Piloto del generador', 'Ampolleta del galpón', 'Ampolleta de la sala', 'Ampolleta de la pieza', 'Foco de la reja'].map(n => h('mostrar', {}, 'nombre:' + n)),
    son('zumbido', '0.5'), meta('Bajar a la gruta: la llave la tiene el farero'), msj('El generador arranca. La reja de la gruta ya tiene corriente.'), h('emitir', { evento: 'llegan' })],
    [si('luz >= 1', [msj('El generador está andando.')], [msj('No parte: le falta un fusible.'), son('error', '0.7')])])]]));
  K.usar('Abrir la torre', [2, 1.1, -10.4], [2.2, 2.4, 1.8], grafo([[c('usar'), si('llaves >= 1 y luz >= 1', [h('mover', { x: '-1.08', y: '0', z: '0', seg: '1.4' }, 'nombre:Puerta de la torre'), pon('torre', 1), meta('Encender la lámpara'), msj('La puerta cede. Adentro empieza la escalera de caracol.'), h('ocultar', {}, 'self')], [msj('Cerrada. La llave la tiene el farero.'), son('error', '0.7')])]]));

  // roqueríos que cierran la punta: todo lo que se camina tiene su cámara
  const cierre = [[[-16.6, 6.3], [-16.6, -8.8], [-7.6, -8.8], [-7.6, -17.2], [11.4, -17.2], [11.4, -10], [16.8, -10], [16.8, 14.6], [4.4, 14.6]], [[-4.4, 14.6], [-16.6, 14.6], [-16.6, 9.7]], [[-17.2, 6], [-17.2, 10]]];
  K.malla('Roqueríos', P.paredRoca(cierre[1], 1.3, 17, P.paredRoca(cierre[0], 1.5, 6)));
  // las rocas son bajas para no tapar la vista: un muro invisible impide treparlas
  K.malla('Límite', (() => { const m = P.nuevo(); for (const l of cierre) for (let i = 0; i + 1 < l.length; i++) { const [[a, b], [e, g]] = [l[i], l[i + 1]]; P.caja(m, Math.min(a, e) - 0.15, 0, Math.min(b, g) - 0.15, Math.max(a, e) + 0.15, 4, Math.max(b, g) + 0.15, R.nada); } return m; })(), [0, 0, 0], 0, { tag: 'Límite', shadow: { cast: false, receive: false } });

  // salida hacia la caleta y reja de la gruta
  K.malla('Portón del camino', (() => { const m = P.nuevo(); for (const s of [-1, 1]) P.caja(m, s * 1.3 - 0.12, 0, -0.12, s * 1.3 + 0.12, 2.2, 0.12, R.tabla); P.caja(m, -1.6, 2.2, -0.1, 1.6, 2.4, 0.1, R.tabla); return m; })(), [-16.1, 0, 8], 90);
  K.add(defaultData('quad', { name: 'Letrero caleta', texture: T.caleta, pos: [-16.0, 2.45, 8], rot: [0, 90, 0], scl: [2.2, 0.55, 1], tag: 'Decoración', quad: { billboard: 'ninguno', cutout: 0, unlit: false } }));
  K.paso('Camino a la caleta', [-15.6, 1.1, 8], [1.6, 2.4, 2.6], 'La caleta', 'Desde el faro', { antes: [] });
  K.plano('del camino', -17.5, 4.8, -12.5, 13.5, [-10.4, 3.4, 13.2], [-15.6, 0.9, 7.6], 58);
  K.luz('Farol del camino', [-14.6, 2.8, 8.6], '#ffcf8a', 1.5, 7);
  const boca = P.nuevo(); P.instanciar(boca, P.roca(3.2, 3.6, 21), [-1.9, -0.2, -0.6], 20); P.instanciar(boca, P.roca(3.0, 3.9, 34), [1.9, -0.2, -0.7], 70); P.caja(boca, -1.5, 2.5, -1.4, 1.5, 3.6, 0.2, R.roca); P.caja(boca, -0.9, 0, -1.3, 0.9, 2.6, -1.1, R.roca);
  K.malla('Boca de la gruta', boca, [14.6, 0, -7.4], 0);
  K.malla('Reja', (() => { const m = P.nuevo(); for (let x = -0.75; x <= 0.76; x += 0.25) P.caja(m, x - 0.025, 0, -0.025, x + 0.025, 2.4, 0.025, R.oxido); for (const y of [0.3, 1.3, 2.2]) P.caja(m, -0.8, y, -0.03, 0.8, y + 0.06, 0.03, R.oxido); return m; })(), [14.6, 0, -7.4], 0);
  K.luz('Foco de la reja', [14.6, 2.9, -6.2], '#9fd8f0', 1.6, 7, { logic: grafo([[c('inicio', una), h('ocultar', {}, 'self')]]) });
  K.paso('Reja de la gruta', [14.6, 1.1, -6.6], [2.2, 2.4, 1.6], 'La gruta', 'Entrada', { cond: 'luz >= 1', cerrada: 'La cerradura es eléctrica y no hay corriente.' });
  K.plano('de la reja', 10.6, -10, 17.5, -2.2, [10.2, 3.2, -1.4], [14.8, 0.9, -7], 60);

  K.llegada('Desde la caleta', [-14.0, 0.05, 8], -90); K.llegada('Desde la reja', [14.2, 0.05, -4.8], 180); K.llegada('Frente a la torre', [3.4, 0.05, -8.2], 60);
  K.zombi('Zombi del galpón', [9.5, 0, 9.5], 60, { vida: 3, ve: 8 });
  K.zombi('Zombi de la casa', [-9.2, 0.18, 4.4], 200, { vida: 3, ve: 6 });
  // llegan cuando parte el generador
  [[-3, 0, -4], [5, 0, -5], [10, 0, 0]].forEach((p, i) => K.zombi('Zombi de la explanada ' + (i + 1), p, 90 * i, { ve: 14, mas: [[c('inicio', una), h('ocultar', {}, 'self')], [c('global', { value: 'llegan' }), h('mostrar', {}, 'self')]] }));
  return K.ents;
}
function jugador(d) { d.player = { ...d.player, speed: 3.0, sprint: 1.5, slide: false, climb: 'no', dash: false, mantle: false, jump: 4.5, apuntar: 75, preset: 'personalizado' }; return d; }

// ================================================================ La caleta
export function caleta(mats, T) {
  const K = crear(mats), { malla, viva, luz } = K;
  K.add(defaultData('plano', { name: 'Mar', pos: [0, -1.1, 40], scl: [160, 90, 1], mats: [mats.porNombre.mar], tile: [30, 18], tag: 'Suelo', solid: false, shadow: { cast: false, receive: false } }));
  malla('Suelo de la caleta', (() => { const m = P.nuevo(); P.caja(m, -27, -1.6, -15, 27, 0, 11.5, R.tierra); P.caja(m, -27, -1.6, 11.5, 27, 0.06, 12, R.cemento); return m; })(), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Muro de la orilla', (() => { const m = P.nuevo(); P.caja(m, -27, 0, 11.4, -14.4, 0.75, 11.9, R.cemento); P.caja(m, -11.6, 0, 11.4, 27, 0.75, 11.9, R.cemento); return m; })());
  malla('Muelle de la caleta', P.muelle(10, 2.6), [-13, -0.56, 16.9], 0, { tag: 'Suelo' });
  malla('Tope del muelle', (() => { const m = P.nuevo(); P.caja(m, -1.3, 0.05, -0.1, 1.3, 1.1, 0.1, R.tabla); return m; })(), [-13, 0, 21.8]);
  malla('Posada', P.casita(9, 6, 3, { pisos: 2, luz: true, muro: R.tabla }), [-9.5, 0, -5]);
  malla('Capilla', P.capilla(), [1, 0, -7]);
  malla('Casa azul', P.casita(5.4, 5, 3, { puertas: [1] }), [7.6, 0, -5.6]);
  malla('Conservera', (() => { const m = P.casita(13, 8, 4.6, { muro: R.calamina, puertas: [0] }); P.caja(m, 4.4, 4.6, -6.5, 5.6, 9.4, -5.3, R.cemento); return m; })(), [18.5, 0, -5]);
  malla('Casa roja', P.casita(5, 5, 2.8, { muro: R.rojo, luz: true }), [-18.6, 0, -4.6]);
  malla('Cercos', (() => { const m = P.nuevo(); for (const [a, b] of [[-27, -21], [-16.2, -13.9], [-5.1, -1.4], [3.4, 5.0], [10.2, 12.1], [24.9, 27]]) { for (let x = a; x < b - 0.05; x += 0.3) P.caja(m, x, 0, -5.35, Math.min(b, x + 0.24), 1.9, -5.28, R.tabla); P.caja(m, a, 0.5, -5.42, b, 0.62, -5.35, R.tabla); P.caja(m, a, 1.4, -5.42, b, 1.52, -5.35, R.tabla); } for (const x of [-1.42, 3.4]) P.caja(m, x, 0, -8.2, x + 0.06, 1.9, -5.3, R.tabla); return m; })());
  malla('Rocas del borde', (() => { const m = P.paredRoca([[-26, -5], [-26, 11]], 3, 4); return P.paredRoca([[26.2, -5], [26.2, 1.4]], 3, 9, P.paredRoca([[26.2, 6], [26.2, 11.5]], 2.6, 13, P.paredRoca([[27.4, 1], [27.4, 6.6]], 2.2, 15, m))); })());
  malla('Botes', (() => { const m = P.nuevo(); P.instanciar(m, P.bote(R.rojo), [-19.5, 0, 7.6], 25); P.instanciar(m, P.bote(R.blanco), [-7.2, 0, 8.6], -70); P.instanciar(m, P.bote(R.tabla), [11.6, 0, 8.4], 60); return m; })());
  malla('Cajones de pesca', (() => { const m = P.nuevo(); for (const [x, z, a] of [[13.2, -3.7, 10], [13.9, -3.6, 0], [22.8, -3.8, 20], [-3.6, 9.8, 0], [-2.9, 9.7, 30], [4.6, 10.2, 12]]) P.instanciar(m, P.cajon(0.62), [x, 0, z], a); P.instanciar(m, P.cajon(0.5), [13.5, 0.62, -3.65], 24); return m; })());
  malla('Postes', (() => { const m = P.nuevo(); for (const x of [-15, 4.4, 22.4]) P.instanciar(m, P.poste(), [x, 0, 10.4], 180); return m; })());
  for (const [t, x, y, z, w] of [[T.posada, -9.5, 2.75, -4.86, 2.8], [T.conservera, 18.5, 3.2, -4.86, 4.2]]) K.add(defaultData('quad', { name: 'Letrero ' + x, texture: t, pos: [x, y, z], scl: [w, w / 4, 1], tag: 'Decoración', quad: { billboard: 'ninguno', cutout: 0, unlit: false } }));

  luz('Luna', [0, 26, 14], '#8fb0d8', 0.8, 120);
  for (const [x, n] of [[-15, 'oeste'], [4.4, 'de la plaza'], [22.4, 'este']]) luz('Farol ' + n, [x, 3.7, 9.4], '#ffcf8a', 2.0, 13);
  luz('Ventanas de la posada', [-9.5, 2.4, -3.4], '#ffbe78', 1.6, 9); luz('Puerta de la conservera', [18.5, 3.4, -3], '#a8d0c0', 1.5, 9);

  K.plano('este', 11.5, -6, 27, 12, [25.4, 4.8, 10.6], [17.6, 1, -1.6], 60);
  K.plano('de la plaza', -3, -8, 11.5, 12, [10.8, 5.4, 11.2], [2.4, 1, -1.4], 60);
  K.plano('oeste', -27, -6, -3, 12, [-20.5, 5.0, 10.8], [-10.4, 1, -1.8], 62);
  K.plano('del muelle', -15, 11.6, -11, 22.5, [-17.2, 3.0, 23.4], [-12.8, 0.6, 14], 54);

  K.add(jugador(defaultData('spawn', { name: 'Inicio', pos: [24.0, 0.05, 3.6], rot: [0, 90, 0] })));
  K.llegada('Desde el faro', [24.0, 0.05, 3.6], 90); K.llegada('Desde la posada', [-9.5, 0.05, -2.8], 180); K.llegada('Desde la conservera', [18.5, 0.05, -2.8], 180);
  malla('Letrero del faro', (() => { const m = P.nuevo(); P.caja(m, -0.06, 0, -0.06, 0.06, 1.7, 0.06, R.tabla); P.caja(m, -0.75, 1.3, 0.06, 0.75, 1.7, 0.1, R.tabla); return m; })(), [25.2, 0, 2.2], -60);
  K.paso('Camino al faro', [25.8, 1.1, 3.8], [1.6, 2.4, 3], 'Punta Ánimas', 'Desde la caleta');
  K.paso('Puerta de la posada', [-9.5, 1.1, -4.4], [1.8, 2.4, 1.5], 'La posada', 'Entrada');
  K.paso('Puerta de la conservera', [18.5, 1.1, -4.4], [1.8, 2.4, 1.5], 'La conservera', 'Entrada', { cond: 'llave_azul >= 1', cerrada: 'Un candado azul. La posadera guarda copias de las llaves.' });
  K.vacio('Llegar a la caleta', [22, 1, 4], { logic: grafo([[c('inicio', una), msj('Caleta Ánimas'), f('esperar', { seg: '2.6' }), msj('Hay luz en la posada, al otro lado de la caleta.')]]) });

  K.objeto('Balas del bote', 'balas', 8, [13.4, 0.3, 9.6]); K.objeto('Cartuchos del muelle', 'cartuchos', 4, [-13, 0.25, 20.8]); K.objeto('Boldo de la capilla', 'boldo', 1, [3.2, 0.3, -5.6]);

  // la campana: golpearla (con lo que sea) hace ruido, y los zombis oyen
  viva('Campana', P.campana(), [-1.6, 0, 1.6], 20, { logic: grafo([[c('golpe'), son('campana', '1'), h('ruido', { alcance: '40' }, 'self'), si('avisada < 1', [pon('avisada', 1), msj('Toda la caleta la oyó.')])], [c('usar'), msj('Una campana de aviso. Un golpe y la oye toda la caleta.')]]) });
  barril(K, 'Barril de la plaza', [7.4, 0, 3.2], ['Zombi de la capilla', 'Zombi de la ronda']);

  K.zombi('Zombi de la conservera', [16.4, 0, 1.5], -90, { ve: 8 });
  K.zombi('Zombi de la capilla', [4.6, 0, -2.6], -120, { ve: 7, oye: 26 });
  // uno que hace la ronda por tres puntos hasta que te ve
  K.zombi('Zombi de la ronda', [8, 0, 6], 0, { ve: 9, oye: 26, mas: [[c('inicio'), h('ruta', { puntos: 'tag:Ronda', velocidad: '0.7', modo: 'vuelta' }, 'self')]] });
  [[8, 0, 6], [-0.6, 0, 6.6], [6, 0, 0.4]].forEach((p, i) => K.vacio('Ronda ' + (i + 1), p, { tag: 'Ronda' }));
  K.zombi('Zombi del bote', [-16.8, 0, 6.6], 90, { ve: 7, vuelve: true }); K.zombi('Zombi de la posada', [-12.6, 0, 1.2], 200, { ve: 7, vida: 3 });
  neblina(K, [0, 1, 6], 26); K.sonido('Oleaje', [0, 0, 18], 'lluvia', 0.5, 30); K.sonido('Viento', [0, 5, -6], 'viento', 0.5, 40);
  return K.ents;
}
const neblina = (K, pos, radius) => K.add(defaultData('particulas', { name: 'Neblina', pos, tag: 'Efecto', particles: { max: 36, rate: 5, loop: true, life: [8, 14], speed: [0.15, 0.5], spread: 70, gravity: 0.01, drag: 0.5, size: [6, 11], color1: '#b9c6cf', color2: '#7c8c98', alpha: [0, 0.2], shape: 'caja', radius, texture: 'suave', additive: false } }));
/** barril que explota de un tiro y alcanza a los enemigos nombrados si están a menos de 4 m */
function barril(K, name, [x, y, z], cerca, dano = 7) {
  K.add(defaultData('particulas', { name: 'Estallido · ' + name, pos: [x, y + 0.6, z], tag: 'Efecto', particles: { ...presetConfig('explosion'), playOnStart: false, rate: 0 } }));
  const filas = cerca.map((n) => { const d = dato('distancia', { a: 'self', b: 'nombre:' + n }), m = dato('comparar', { op: '<', b: '4' }, { cables: { a: [d, 'Metros'] } }); return [c('global', { value: 'estalla ' + name }), si({ dato: m, salida: 'Sí/No' }, [h('golpear', { dano: String(dano) }, 'nombre:' + n)])]; });
  K.viva(name, P.barril(R.rojo), [x, y, z], 0, { tag: 'Barril', logic: grafo([[c('golpe', { como: 'disparo', once: true }), h('particulas', { modo: 'rafaga' }, 'nombre:Estallido · ' + name), h('ocultar', {}, 'self'), h('ruido', { alcance: '40' }, 'self'), h('emitir', { evento: 'estalla ' + name })], [c('golpe', { como: 'golpe' }), msj('Suena lleno. Huele a petróleo.')], ...filas]) });
}
/** puerta corredera dentro de la escena */
function corredera(K, name, [x, z], { eje = 'x', hacia = 1, mat = R.tabla, cond = '', cerrada = 'No abre.', antes = [], an = 1.3 } = {}) {
  K.viva(name, P.puerta(an, mat), [x, 0, z], eje === 'x' ? 0 : 90, { tag: 'Puerta' });
  const abre = [...antes, h('mover', { x: eje === 'x' ? String(hacia * (an + 0.02)) : '0', y: '0', z: eje === 'z' ? String(hacia * (an + 0.02)) : '0', seg: '0.8' }, 'nombre:' + name), h('ocultar', {}, 'self')];
  K.usar('Abrir · ' + name, [x, 1.1, z], eje === 'x' ? [1.6, 2.2, 1.8] : [1.8, 2.2, 1.6], grafo([[c('usar'), cond ? si(cond, abre, [son('error', '0.6', 'jugador'), msj(cerrada)]) : abre[0], ...(cond ? [] : abre.slice(1))]]));
}

// ================================================================ La posada (pieza segura, reloj y llave azul)
export function posada(mats, T) {
  const K = crear(mats), { malla, viva, luz } = K, M = { muro: R.mural, piso: R.piso };
  malla('Recepción', P.sala(-4, 0, 4, 6, { ...M, vanos: { n: [[0, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Pasillo', P.sala(-8.5, -2.4, 9, 0, { ...M, vanos: { s: [[0, 1.3]], n: [[-5.5, 1.3], [0, 1.3], [6, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Pieza uno', P.sala(-8.5, -7.6, -3, -2.4, { ...M, vanos: { s: [[-5.5, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Pieza dos', P.sala(-2.6, -7.6, 2.6, -2.4, { ...M, muro: R.yeso, vanos: { s: [[0, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Comedor', P.sala(3, -9, 9, -2.4, { ...M, vanos: { s: [[6, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Puerta de calle', P.puerta(1.2, R.oxido), [0, 0, 5.98], 0); malla('Marco de calle', P.marco(1.2), [0, 0, 5.95], 0);
  corredera(K, 'Puerta del pasillo', [0, 0]); corredera(K, 'Puerta de la pieza uno', [-5.5, -2.4]); corredera(K, 'Puerta de la pieza dos', [0, -2.4]);
  corredera(K, 'Puerta del comedor', [6, -2.4]);

  // muebles
  const mu = (n, m, p, r = 0) => malla(n, m, p, r, { tag: 'Decoración' });
  mu('Mesón', P.meson(2.8), [-2.2, 0, 2.2]); mu('Sillón', P.sillon(), [3.2, 0, 4.4], -90); mu('Sillón 2', P.sillon(), [3.2, 0, 2.6], -90); mu('Estante de llaves', P.estante(), [-3.7, 0, 0.9], 90);
  mu('Catre uno', P.catre(), [-7.7, 0, -6.2]); mu('Cómoda uno', P.comoda(), [-3.4, 0, -6.4], -90); mu('Catre dos', P.catre(), [-1.9, 0, -6.2]); mu('Catre tres', P.catre(), [1.9, 0, -6.2]);
  mu('Mesa larga', P.mesa(2.6, 1), [5.6, 0, -6]); for (const [x, z, r] of [[4.8, -5.1, 180], [6.2, -5.1, 170], [4.9, -6.9, 0], [6.5, -6.9, 15]]) mu('Silla ' + x + z, P.silla(), [x, 0, z], r);
  mu('Estante del comedor', P.estante(), [8.6, 0, -4.4], -90);

  luz('Lámpara de la recepción', [0.4, 2.5, 3.2], '#ffcf8a', 2.4, 9); luz('Lámpara del pasillo', [-4, 2.5, -1.2], '#e8b878', 1.3, 6.5); luz('Lámpara del fondo', [6, 2.5, -1.2], '#c88a5a', 0.9, 5.5);
  luz('Luna en la pieza uno', [-6.4, 2.4, -6.4], '#8fb0d8', 1.5, 6); luz('Vela de la pieza dos', [0, 1.6, -6.8], '#ffb060', 1.4, 6); luz('Lámpara del comedor', [5.8, 2.4, -6], '#ffc070', 1.9, 8);

  K.plano('de la recepción', -4, 0, 4, 6, [3.6, 2.55, 5.6], [-1.6, 0.7, 1.6], 72); K.plano('del pasillo oeste', -8.5, -2.4, 0.9, 0, [-8.2, 2.45, -0.35], [-2.0, 0.7, -1.4], 66); K.plano('del pasillo este', 0.9, -2.4, 9, 0, [8.7, 2.45, -2.05], [2.6, 0.7, -1.0], 66);
  K.plano('de la pieza uno', -8.5, -7.6, -3, -2.4, [-3.3, 2.55, -2.75], [-6.8, 0.6, -6.2], 72); K.plano('de la pieza dos', -2.6, -7.6, 2.6, -2.4, [2.3, 2.55, -2.75], [-0.9, 0.6, -6.2], 72); K.plano('del comedor', 3, -9, 9, -2.4, [3.35, 2.6, -8.65], [7.2, 0.6, -4.4], 72);

  K.add(jugador(defaultData('spawn', { name: 'Inicio', pos: [0, 0.05, 4.6], rot: [0, 0, 0] }))); K.llegada('Entrada', [0, 0.05, 4.6], 0);
  K.paso('Salir a la caleta', [0, 1.1, 5.7], [1.8, 2.4, 1.2], 'La caleta', 'Desde la posada');

  // pieza segura: Elba y el libro de huéspedes
  const elba = K.add(defaultData('npc', { name: 'Elba', pos: [-2.9, 0, 1.2], rot: [0, 180, 0] }));
  Object.assign(elba.npc, { frase: 'Cierra la puerta. Oyen todo.|El farero bajó a la gruta y no volvió a ser él.|La llave azul está en el reloj del comedor. Se abre a la hora en que se hundió el Ánimas.', ropa: '#6a3a4a', pantalon: '#2c2430', pelo: '#b8b0a4', cerca: 3 });
  const fuera = elba.logic.nodes.filter(n => ['n_patrullar', 'n_esperar'].includes(n.t) || ['inicio', 'n_espera', 'n_llega', 'n_lejos'].includes(n.t)).map(n => n.id);
  elba.logic.nodes = elba.logic.nodes.filter(n => !fuera.includes(n.id)); elba.logic.links = elba.logic.links.filter(l => !fuera.includes(l.f[0]) && !fuera.includes(l.t[0]));
  grafo([[c('golpe', { value: 'jugador' }), h('n_hablar', { frase: '¡Oye! Guarda eso, que yo todavía respiro.' }, 'self')]], { G: elba.logic });
  // su bloque «Hablar» lee la frase del inspector; el del golpe trae una propia
  malla('Libro de huéspedes', P.libro(), [-1.15, 1.07, 2.35], 10, { solid: false, tag: 'Decoración' });
  K.usar('Firmar el libro', [-1.15, 1.1, 2.7], [1.5, 2.2, 1.5], grafo([[c('usar'), son('interruptor', '0.6'), h('guardar_partida')]]));
  K.vacio('Llegar a la posada', [0, 1, 4], { logic: grafo([[c('inicio', una), msj('Una pieza con luz. El libro de huéspedes guarda la partida.')]]) });
  K.objeto('Boldo de la recepción', 'boldo', 1, [2.2, 0.3, 0.7]);

  // el reloj: cada toque adelanta una hora; a las cuatro se abre
  viva('Reloj de pie', P.reloj(), [8.6, 0, -7.6], -90, { logic: grafo([[c('usar'), si('abierto >= 1', [msj('Marca las cuatro.')], [h('variable', { nombre: 'hora_reloj', op: '+', valor: '1' }), si('hora_reloj > 12', [pon('hora_reloj', 1)]), son('interruptor', '0.8')])],
    [c('cambia_var', { value: 'hora_reloj' }), si('abierto < 1', [msj('El reloj marca las {hora_reloj}.')])],
    [c('usar'), f('esperar', { seg: '0.9' }), si('hora_reloj = 4 y abierto < 1', [pon('abierto', 1), son('campana', '0.9'), h('dar_objeto', { objeto: 'llave_azul', cantidad: '1' }), son('pickup'), msj('Se abre la caja del péndulo: la llave azul de la conservera.')])]],
    { vars: [{ n: 'hora_reloj', t: 'num', v: 0 }, { n: 'abierto', t: 'num', v: 0 }] }) });
  K.usar('Leer el diario', [-3.4, 1, -6.4], [1.4, 2, 1.6], grafo([[c('usar'), msj('Diario viejo: «El vapor Ánimas se hundió a las cuatro en punto, con el faro apagado».')]]));
  // la vitrina: el vidrio se rompe de un golpe
  malla('Vitrina', P.vitrina(), [-7.9, 0, -3.1], 90); K.objeto('Balas de la vitrina', 'balas', 10, [-7.85, 0.85, -3.1], { logic: grafo([[c('inicio', una), h('ocultar', {}, 'self')]]) });
  viva('Vidrio de la vitrina', P.cristal(), [-7.9, 0, -3.1], 90, { tag: 'Vidrio', logic: grafo([[c('golpe', una), son('choque', '0.7'), h('ocultar', {}, 'self'), h('mostrar', {}, 'nombre:Balas de la vitrina'), h('ruido', { alcance: '9' }, 'self'), msj('El vidrio salta en pedazos.')], [c('usar'), msj('Una caja de balas detrás del vidrio. Habría que romperlo.')]]) });

  K.objeto('Venda de la pieza dos', 'venda', 2, [1.2, 0.3, -4.2]); K.objeto('Boldo del comedor', 'boldo', 1, [8.2, 0.3, -3.2]);
  K.zombi('Zombi del pasillo', [-6.8, 0, -1.2], -90, { ve: 6, oye: 7 }); K.zombi('Zombi de la pieza dos', [0.4, 0, -5.6], 180, { ve: 5, oye: 7, vida: 3 });
  K.zombi('Zombi del comedor', [4.2, 0, -4], -60, { ve: 6, oye: 8, vuelve: true }); K.zombi('Zombi de la mesa', [7.4, 0, -8], 60, { ve: 6, oye: 8, vida: 3 });
  return K.ents;
}

// ================================================================ La conservera (tablas, tarjeta y cámara de frío)
export function conservera(mats, T) {
  const K = crear(mats), { malla, viva, luz } = K, M = { muro: R.baldosa, piso: R.cemento, techo: R.calamina, zocalo: R.cemento };
  malla('Andén', P.sala(-4, 4, 4, 9, { ...M, vanos: { n: [[0, 1.6]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Nave', P.sala(-9, -9, 9, 4, { ...M, alto: 4.2, vanos: { s: [[0, 1.6]], e: [[-1, 1.3]], o: [[-5, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Oficina', P.sala(9, -4, 14, 2.6, { muro: R.yeso, piso: R.piso, techo: R.tabla, vanos: { o: [[-1, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Cámara de frío', P.sala(-15, -9, -9, -1, { ...M, piso: R.baldosa, vanos: { e: [[-5, 1.3]] } }), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Portón', P.puerta(1.6, R.oxido), [0, 0, 8.98], 0);
  const mu = (n, m, p, r = 0) => malla(n, m, p, r, { tag: 'Decoración' });
  mu('Cinta uno', P.cinta2(9), [-1.6, 0, -3]); mu('Cinta dos', P.cinta2(6), [3.4, 0, -6.4]); mu('Autoclave', P.autoclave(), [-6.6, 0, -8.0]); mu('Autoclave 2', P.autoclave(), [-3.6, 0, -8.0]);
  mu('Estante de latas', P.estante(), [8.7, 0, 2.4], -90); mu('Pallets', (() => { const m = P.nuevo(); for (const [x, z, y, a] of [[-7.8, 2.6, 0, 5], [-7.0, 2.7, 0, 0], [-7.5, 2.6, 0.62, 18], [6.6, 3.1, 0, 0], [5.8, 3.2, 0, 14]]) P.instanciar(m, P.cajon(0.62), [x, y, z], a); return m; })(), [0, 0, 0]);
  mu('Escritorio', P.mesa(1.7, 0.8), [12.6, 0, -2.8]); mu('Silla de oficina', P.silla(), [12.5, 0, -1.9], 180); mu('Archivador', P.comoda(), [13.6, 0, 0.8], -90); mu('Tablero', P.tablero(), [11.2, 1.1, 2.5], 180);
  mu('Riel uno', P.rieles(6), [-12, 0, -7.2]); mu('Riel dos', P.rieles(3.6), [-12.9, 0, -2.6]); mu('Cajones del andén', (() => { const m = P.nuevo(); P.instanciar(m, P.cajon(0.6), [0, 0, 0]); P.instanciar(m, P.cajon(0.6), [0.7, 0, 0.1], 20); P.instanciar(m, P.cajon(0.5), [0.2, 0.6, 0], 9); return m; })(), [-3.4, 0, 8.2]);

  luz('Tubo del andén', [0, 2.6, 6.6], '#c8e0d8', 1.8, 8); luz('Tubo de la nave oeste', [-5, 3.8, -3], '#a8d0c0', 2.0, 11); luz('Tubo de la nave este', [5, 3.8, -4], '#b8c890', 1.8, 11);
  luz('Lámpara de la oficina', [12, 2.4, -1], '#ffcf8a', 1.9, 7); luz('Frío', [-12, 2.6, -5], '#9fd0ff', 2.2, 9);
  K.plano('del andén', -4, 4, 4, 9, [-3.6, 2.55, 4.45], [1.4, 0.7, 7.6], 74); K.plano('de la nave oeste', -9, -9, 0, 4, [-0.4, 3.7, 3.6], [-5.2, 0.5, -4.4], 72, -0.5, 4); K.plano('de la nave este', 0, -9, 9, 4, [0.5, 3.7, -8.6], [5.8, 0.5, -0.8], 72, -0.5, 4);
  K.plano('de la oficina', 9, -4, 14, 2.6, [13.6, 2.55, 2.2], [10.6, 0.6, -2], 74); K.plano('de la cámara de frío', -15, -9, -9, -1, [-14.6, 2.55, -1.4], [-10.6, 0.6, -6.4], 72);
  K.add(jugador(defaultData('spawn', { name: 'Inicio', pos: [0, 0.05, 7.6], rot: [0, 0, 0] }))); K.llegada('Entrada', [0, 0.05, 7.6], 0);
  K.paso('Salir a la caleta', [0, 1.1, 8.7], [2, 2.4, 1.2], 'La caleta', 'Desde la conservera');

  // tablas clavadas: ceden a golpes (el disparador nuevo «Al recibir un golpe»)
  viva('Tablas', P.tablas(), [8.94, 0, -1], 90, { tag: 'Tablas', logic: grafo([
    [c('golpe', { como: 'golpe' }), son('choque', '0.6'), h('ruido', { alcance: '8' }, 'self'), h('variable', { nombre: 'resiste', op: '-', valor: '1' }), si('resiste <= 0', [h('ocultar', {}, 'self'), msj('Las tablas ceden. La oficina queda abierta.')], [si('resiste = 3', [msj('Crujen. Unos golpes más.')])])],
    [c('golpe', { como: 'disparo' }), msj('Las balas las atraviesan. Mejor a golpes.')],
    [c('usar'), msj('Tablas clavadas. A golpes deberían ceder.')]], { vars: [{ n: 'resiste', t: 'num', v: 4 }] }) });
  K.objeto('Tarjeta de la cámara', 'tarjeta', 1, [12.4, 0.85, -2.8], { logic: grafo([[c('usar'), msj('Tarjeta de la cámara de frío.')]]) });
  K.objeto('Escopeta recortada', 'recortada', 1, [13.5, 0.95, 0.8]); K.objeto('Cartuchos de la oficina', 'cartuchos', 6, [10.2, 0.3, 1.8]);
  corredera(K, 'Puerta de la cámara de frío', [-9, -5], { eje: 'z', hacia: 1, mat: R.oxido, cond: 'tarjeta >= 1', cerrada: 'Pide una tarjeta. La oficina está al otro lado de la nave.' });
  // el fusible despierta a los que parecían muertos
  K.objeto('Fusible', 'fusible', 1, [-14.2, 0.4, -8.2], { logic: grafo([[c('usar', una), meta('Poner el fusible en el generador del galpón, junto al faro'), msj('Un fusible en buen estado.'), f('esperar', { seg: '1.4' }), son('zombi_grito', '0.8', 'nombre:Congelado 1'), h('emitir', { evento: 'despiertan' })]]) });
  for (const [i, p] of [[1, [-10.6, 0, -4.2]], [2, [-13.4, 0, -4.4]]]) K.zombi('Congelado ' + i, p, 90 * i, { ve: 10, vida: 4, colores: ['#7c94a0', '#3a4a58'], mas: [[c('inicio', una), h('e_morir', {}, 'self')], [c('global', { value: 'despiertan' }), h('e_levantar', { valor: '4' }, 'self'), h('e_perseguir', {}, 'self')]] });
  K.objeto('Balas del andén', 'balas', 8, [3.2, 0.3, 8.2]); K.objeto('Boldo de la nave', 'boldo', 1, [8.2, 0.3, -8.2]); K.objeto('Balas de la nave', 'balas', 8, [-8.3, 0.3, -7.2]);
  barril(K, 'Barril de la nave', [1.4, 0, -4.7], ['Zombi de la cinta', 'Zombi de los autoclaves']);
  K.zombi('Zombi de la cinta', [2.8, 0, -4.4], 180, { ve: 8, oye: 9 }); K.zombi('Zombi de los autoclaves', [-5, 0, -5.6], 90, { ve: 7, oye: 9, vuelve: true }); K.zombi('Zombi de la nave', [6.4, 0, 0.6], 30, { ve: 8, oye: 9 });
  K.sonido('Zumbido de la cámara', [-12, 1, -5], 'zumbido', 0.35, 14); K.vacio('Llegar a la conservera', [0, 1, 6], { logic: grafo([[c('inicio', una), msj('Conservera Ánimas. El frío todavía funciona.')]]) });
  return K.ents;
}

// ================================================================ La gruta (el farero)
export function gruta(mats, T) {
  const K = crear(mats), { malla, luz } = K;
  malla('Suelo de la gruta', (() => { const m = P.nuevo(); P.caja(m, -4, -0.6, 1, 4, 0, 18, R.roca); P.caja(m, -11, -0.6, -18, 11, 0, 1, R.roca); return m; })(), [0, 0, 0], 0, { tag: 'Suelo' });
  malla('Techo de la gruta', (() => { const m = P.nuevo(); P.caja(m, -4, 3.5, 2, 4, 4, 18, R.roca); P.caja(m, -11, 5, -18, 11, 5.6, 2, R.roca); return m; })());
  malla('Paredes del túnel', P.paredRoca([[3.2, 17.4], [3.2, 3]], 3.8, 5, P.paredRoca([[-3.2, 17.4], [-3.2, 3]], 3.8, 3, P.paredRoca([[-3, 17.8], [3, 17.8]], 3.8, 8))));
  malla('Paredes de la caverna', P.paredRoca([[-2.9, 2.2], [-10, 1.4], [-10.4, -16.6], [10.4, -16.6], [10, 1.4], [2.9, 2.2]], 5.4, 7));
  malla('Charco', (() => { const m = P.nuevo(); P.caja(m, -8.4, 0, -13, -4.4, 0.02, -7, R.agua); return m; })(), [0, 0, 0], 0, { solid: false });
  malla('Columnas de roca', (() => { const m = P.nuevo(); P.instanciar(m, P.roca(1.6, 5.2, 12), [-3.4, 0, -5.4], 30); P.instanciar(m, P.roca(1.7, 5.2, 45), [4.2, 0, -8.6], 80); return m; })());
  malla('Reja de entrada', P.puerta(1.4, R.oxido), [0, 0, 16.6]); malla('Escalera de fierro', (() => { const m = P.nuevo(); for (const s of [-1, 1]) P.caja(m, s * 0.3 - 0.04, 0, -0.04, s * 0.3 + 0.04, 5, 0.04, R.oxido); for (let y = 0.3; y < 5; y += 0.35) P.caja(m, -0.3, y, -0.03, 0.3, y + 0.05, 0.03, R.oxido); return m; })(), [6.2, 0, -14.8]);
  malla('Mesa del farero', P.mesa(1.6, 0.8), [-1.2, 0, -14.6], 8, { tag: 'Decoración' }); malla('Radio de la gruta', P.radio(), [-1.6, 0.76, -14.6], 10, { solid: false, tag: 'Decoración' });
  luz('Farol del túnel', [0.6, 2.6, 13], '#ffb060', 1.8, 8); luz('Hongos', [-1.2, 1.4, 5], '#5ac8b0', 1.5, 7); luz('Agua', [-6.4, 1.2, -10], '#4aa0d8', 2.0, 9); luz('Lámpara del farero', [-1, 2.4, -13.6], '#ffb060', 2.2, 10); luz('Luz de la escalera', [6.2, 4.2, -13.6], '#bcd2e4', 1.6, 8);
  K.plano('del túnel', -4, 9.5, 4, 18, [1.7, 2.7, 9.2], [-0.4, 0.8, 15], 74); K.plano('del túnel bajo', -4, 1.5, 4, 9.5, [-1.6, 2.8, 10], [0.4, 0.6, 3], 66); K.plano('de la caverna', -11, -8, 11, 1.5, [7.6, 4.3, -1.0], [-2.2, 0.5, -5.2], 72, -0.5, 5); K.plano('del farero', -11, -18, 11, -8, [-7.8, 4.3, -14.8], [1.8, 0.5, -11.4], 72, -0.5, 5);
  K.add(jugador(defaultData('spawn', { name: 'Inicio', pos: [0, 0.05, 14.8], rot: [0, 0, 0] }))); K.llegada('Entrada', [0, 0.05, 14.8], 0);
  K.paso('Volver a la reja', [0, 1.1, 16.2], [1.8, 2.4, 1.2], 'Punta Ánimas', 'Desde la reja');
  K.paso('Subir por la escalera', [6.2, 1.1, -14.2], [1.6, 2.4, 1.6], 'Punta Ánimas', 'Frente a la torre', { cond: 'llaves >= 1', cerrada: 'La escalera sube a la torre, pero todavía falta la llave.' });
  K.usar('Radio', [-1.6, 1, -14.2], [1.6, 2, 1.4], grafo([[c('usar'), son('zumbido', '0.4'), h('guardar_partida')]]));
  K.vacio('Llegar a la gruta', [0, 1, 14], { logic: grafo([[c('inicio', una), msj('La gruta bajo el faro. Algo respira al fondo.')]]) });
  K.objeto('Cartuchos del túnel', 'cartuchos', 6, [1.4, 0.3, 11]); K.objeto('Botiquín de la gruta', 'botiquin_obj', 1, [-1.4, 0.3, 4.6]); K.objeto('Balas de la caverna', 'balas', 12, [7.6, 0.3, -3]);
  K.zombi('Zombi del túnel', [0.4, 0, 6.4], 180, { ve: 9 }); K.zombi('Zombi de la caverna', [-6, 0, -3], 60, { ve: 9, vuelve: true });
  barril(K, 'Barril uno', [1.8, 0, -4.6], ['El farero', 'Zombi de la caverna'], 6); barril(K, 'Barril dos', [-2, 0, -10.6], ['El farero'], 6); barril(K, 'Barril tres', [7.4, 0, -10.4], ['El farero'], 6);

  // la llave aparece cuando cae el farero
  K.objeto('Llave de la torre', 'llave_dorada', 1, [-0.8, 0.85, -14.5], { logic: grafo([[c('inicio', una), h('ocultar', {}, 'self')], [c('global', { value: 'cayó el farero' }), h('mostrar', {}, 'self')], [c('usar'), meta('Subir a la torre y encender la lámpara'), msj('La llave de la torre.')]]) });
  const jefe = K.zombi('El farero', [2, 0, -12.4], 180, { vida: 20, vel: 1.1, dano: 24, ve: 11, oye: 30, scl: 1.25, colores: ['#c8a02a', '#22262c'], mas: [[c('muerte', una), son('campana', '0.6'), h('emitir', { evento: 'cayó el farero' }), msj('El farero deja de moverse. Sobre su mesa brilla una llave.')]] });
  jefe.tag = 'Jefe';
  // con menos de 8 de vida se apura: la velocidad entra por un cable
  const G = jefe.logic, anda = G.nodes.find(n => n.t === 'e_acercarse'), v = addNode(G, 'dato', 'salud', anda.x - 560, anda.y + 260), q = addNode(G, 'dato', 'comparar', anda.x - 290, anda.y + 260), e = addNode(G, 'dato', 'elegir', anda.x - 20, anda.y + 260);
  v.p.de = 'self'; Object.assign(q.p, { op: '<', b: '8' }); Object.assign(e.p, { a: '1.9', b: '1.1' });
  G.links.push({ f: [v.id, 'Salud'], t: [q.id, 'a'] }, { f: [q.id, 'Sí/No'], t: [e.id, 'c'] }, { f: [e.id, 'Resultado'], t: [anda.id, 'velocidad'] });
  K.sonido('Goteo', [-6, 1, -10], 'viento', 0.35, 26);
  return K.ents;
}
