// PROYECTO DE DEMOSTRACIÓN (separado del motor): nivel estilo DOOM generado desde un mapa ASCII.
// Muestra puertas con máquina de estados, patio exterior con clima y día/noche, rampa, escalera,
// arco, figuras geométricas, barriles destructibles y un interruptor que cambia el clima.
import { defaultData } from '../core/gameobject.js';
import { FSM_TEMPLATES } from '../core/fsm.js';
import { DEFAULT_GAME } from '../core/projects.js';
import { presetConfig } from '../core/particles.js';
import { EVENT_PRESETS } from '../core/events.js';
import { ITEMS } from '../game/items.js';

// #  pared        .  suelo interior   ,  suelo exterior (sin techo)   D  puerta (usar)
// S  spawn        E  enemigo          L  lámpara      H  salud      A  munición     X  salida
// o  figura       T  toroide giratorio  B  barril destructible
// P  plataforma con interruptor de clima   R  rampa (sube al norte)   Z  escalera (sube al oeste)   Q  arco
// C  caja con física   O  pelota con física   F  brasero con fuego (partículas)   Y  zona de evento   K  llave (abre la salida)
export const MAP = [
  '########################',
  '#S....#........#,,,,,,,#',
  '#.....#..o..o..#,,,PZ,,#',
  '#..L..D........D,,,R,,,#',
  '#.....#..L..T..#Y,,,,,,#',
  '#.....#........#,,Q,,F,#',
  '###.###..o..o..#,,,,E,,#',
  '#.....####D#####,CC,,,,#',
  '#..E..#.......E#,,E,,,,#',
  '#.....#...L....D,,,,,,,#',
  '#..B..#.......H#,O,,,C,#',
  '#..E..D..A.....#####D###',
  '#.....#.K.E....#...L...#',
  '#..H..#..B..L..#...X...#',
  '########################',
];

const CELL = 2, WALL_H = 3.2;
// [fila, columna, objeto, cantidad]
const ITEM_SPOTS = [
  [3, 1, 'cuchillo'], [1, 4, 'venda', 2], [5, 4, 'linterna'], [2, 5, 'moneda', 3],
  [1, 8, 'botella', 2], [1, 13, 'dado'], [5, 8, 'machete'], [5, 13, 'libro'], [3, 10, 'radio'],
  [7, 1, 'botas'], [9, 4, 'manzana', 2], [12, 1, 'petardo', 3], [12, 4, 'foto'],
  [8, 8, 'hacha'], [10, 8, 'escopeta'], [12, 13, 'cartuchos', 8], [9, 12, 'pastillas'], [13, 7, 'calavera'],
  [1, 17, 'resorte'], [1, 22, 'pluma'], [4, 21, 'escudo'], [6, 17, 'furia'], [8, 21, 'sombra'], [9, 17, 'bengala', 2], [10, 19, 'patito'], [2, 22, 'gema'],
  [12, 17, 'reloj_arena'], [13, 21, 'katana'], [7, 20, 'energetica'], [3, 22, 'walkie'], [11, 10, 'tubo'], [6, 3, 'brujula'], [10, 11, 'lata', 2], [2, 10, 'cubo'],
];
const SHAPES = ['prisma', 'piramide', 'icosaedro', 'capsula', 'cono'];

export function demoScene() {
  const rows = MAP.length, cols = MAP[0].length;
  const ox = -cols * CELL / 2, oz = -rows * CELL / 2;
  const cx = (c) => ox + c * CELL + CELL / 2, cz = (r) => oz + r * CELL + CELL / 2;
  const at = (r, c) => (MAP[r] && MAP[r][c]) || '#';
  const E = [];
  const runs = (r, test, fn) => { let c = 0; while (c < cols) { if (!test(at(r, c))) { c++; continue; } const s = c; while (c < cols && test(at(r, c))) c++; fn(s, c - s); } };

  // exterior = celdas ',' y todo lo conectado a ellas sin cruzar paredes ni puertas (relleno por inundación)
  const out = MAP.map(row => [...row].map(ch => ch === ','));
  const queue = [];
  out.forEach((row, r) => row.forEach((v, c) => { if (v) queue.push([r, c]); }));
  while (queue.length) {
    const [r, c] = queue.pop();
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc, ch = at(rr, cc);
      if (ch === '#' || ch === 'D' || out[rr]?.[cc] !== false) continue;
      out[rr][cc] = true; queue.push([rr, cc]);
    }
  }
  const runsOut = (r, wantOut, fn) => { let c = 0; while (c < cols) { const ok = at(r, c) === '#' ? !wantOut : out[r][c] === wantOut; if (!ok) { c++; continue; } const s = c; while (c < cols && (at(r, c) === '#' ? !wantOut : out[r][c] === wantOut)) c++; fn(s, c - s); } };

  // suelo (interior / exterior) y techo (solo en interiores)
  let nF = 0, nC = 0, nW = 0;
  for (let r = 0; r < rows; r++) {
    runsOut(r, false, (s, n) => {
      E.push(defaultData('cubo', { name: `Techo ${++nC}`, tag: 'Techo', texture: 'techo', editorHidden: true, pos: [ox + (s + n / 2) * CELL, WALL_H + 0.1, cz(r)], scl: [n * CELL, 0.2, CELL] }));
      E.push(defaultData('cubo', { name: `Suelo ${++nF}`, tag: 'Suelo', texture: 'piso', pos: [ox + (s + n / 2) * CELL, -0.1, cz(r)], scl: [n * CELL, 0.2, CELL] }));
    });
    runsOut(r, true, (s, n) => {
      E.push(defaultData('cubo', { name: `Patio ${++nF}`, tag: 'Suelo', texture: 'piedra', pos: [ox + (s + n / 2) * CELL, -0.1, cz(r)], scl: [n * CELL, 0.2, CELL] }));
    });
    const tex = r < 7 ? 'ladrillo' : r < 11 ? 'metal' : 'piedra';
    runs(r, ch => ch === '#', (s, n) => {
      E.push(defaultData('cubo', { name: `Pared ${++nW}`, tag: 'Pared', texture: tex, pos: [ox + (s + n / 2) * CELL, WALL_H / 2, cz(r)], scl: [n * CELL, WALL_H, CELL] }));
    });
  }

  const n = {};
  const k = (t) => (n[t] = (n[t] || 0) + 1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ch = at(r, c), x = cx(c), z = cz(r);
    switch (ch) {
      case 'S': E.push(defaultData('spawn', { name: 'Spawn jugador', pos: [x, 0, z], rot: [0, -90, 0] })); break;
      case 'E': E.push(defaultData('enemigo', { name: `Demonio ${k('E')}`, pos: [x, 0, z] })); break;
      case 'L':
        E.push(defaultData('luz', { name: `Lámpara ${k('L')}`, pos: [x, WALL_H - 0.5, z], color: n.L % 2 ? '#ffc078' : '#ff8a5a', light: { intensity: 4, distance: 15 } }));
        E.push(defaultData('sprite', { name: `Antorcha ${n.L}`, pos: [x + 0.7, 0, z], scl: [0.7, 1.4, 1] }));
        break;
      case 'H': E.push(defaultData('pickup', { name: `Botiquín ${k('H')}`, pos: [x, 0, z], pickup: { kind: 'salud', amount: 25 } })); break;
      case 'A': E.push(defaultData('pickup', { name: `Munición ${k('A')}`, pos: [x, 0, z], pickup: { kind: 'municion', amount: 20 } })); break;
      case 'X': E.push(defaultData('salida', { name: 'Salida', pos: [x, 0.08, z], scl: [CELL * 0.9, 0.15, CELL * 0.9] })); break;
      case 'D': {
        const alongX = at(r, c - 1) === '#' && at(r, c + 1) === '#';
        const locked = r === 11 && c === 20;   // la puerta de la salida necesita la llave
        E.push(defaultData('cubo', {
          name: locked ? 'Puerta de la salida' : `Puerta ${k('D')}`, tag: 'Interactuable', texture: 'tecno', uvMundo: false, color: locked ? '#ffb0b0' : '#ffffff',
          pos: [x, WALL_H / 2, z], scl: alongX ? [CELL, WALL_H, 0.4] : [0.4, WALL_H, CELL],
          fsm: locked ? null : structuredClone(FSM_TEMPLATES.puerta.fsm),
          events: locked ? [
            { on: 'usar', value: '', once: false, delay: 0, cond: 'llaves < 1', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'Cerrada. Necesitas la llave dorada.' } }] },
            structuredClone(EVENT_PRESETS.puertaLlave.ev),
          ] : null,
        }));
        break;
      }
      case 'K': E.push(defaultData('objeto', { name: 'Llave dorada', pos: [x, 0, z], item: { id: 'llave_dorada', qty: 1 } })); break;
      case 'C': E.push(defaultData('cubo', { name: `Caja ${k('C')}`, tag: 'Física', texture: 'caja', uvMundo: false, pos: [x, 0.5, z], physics: { body: 'dinamico', shape: 'caja', mass: 2, bounce: 0.15, friction: 0.6, gravity: true } })); break;
      case 'O': E.push(defaultData('esfera', { name: 'Pelota', tag: 'Física', color: '#ff5a3a', pos: [x, 0.5, z], scl: [0.8, 0.8, 0.8], physics: { body: 'dinamico', shape: 'esfera', mass: 0.6, bounce: 0.65, friction: 0.15, gravity: true } })); break;
      case 'F':
        E.push(defaultData('cilindro', { name: 'Brasero', texture: 'metal', pos: [x, 0.35, z], scl: [0.9, 0.7, 0.9] }));
        E.push(defaultData('particulas', { name: 'Fuego del brasero', pos: [x, 0.75, z], particles: presetConfig('fuego'), audio: { src: 'proc:fuego', volume: 0.9, loop: true, spatial: true, range: 9, playOnStart: true } }));
        E.push(defaultData('particulas', { name: 'Humo del brasero', pos: [x, 1.3, z], particles: presetConfig('humo') }));
        E.push(defaultData('luz', { name: 'Luz del brasero', pos: [x, 1.4, z], color: '#ff9a40', light: { intensity: 3, distance: 9 } }));
        break;
      case 'Y': E.push(defaultData('trigger', { name: 'Zona del patio', pos: [x, 1.5, z], scl: [CELL, 3, CELL * 1.5], events: [
        { on: 'entrar', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'El patio. Se viene la lluvia…' } }, { do: 'comando', target: 'self', p: { comando: 'weather lluvia' } }] },
      ] })); break;
      case 'o': { const t = SHAPES[(k('o') - 1) % SHAPES.length]; E.push(defaultData(t, { name: `Figura ${n.o} (${t})`, pos: [x, defaultData(t).pos[1], z] })); break; }
      case 'T':
        E.push(defaultData('cilindro', { name: 'Pedestal', pos: [x, 0.5, z], scl: [0.9, 1, 0.9], tile: [2, 1] }));
        E.push(defaultData('toroide', { name: 'Anillo flotante', pos: [x, 1.8, z], animator: { autoplay: 'flotar', clips: [{ name: 'flotar', duration: 4, loop: true, ease: 'lineal', tracks: {
          pos: [{ t: 0, v: [x, 1.8, z] }, { t: 2, v: [x, 2.3, z] }, { t: 4, v: [x, 1.8, z] }],
          rot: [{ t: 0, v: [0, 0, 0] }, { t: 2, v: [0, 180, 0] }, { t: 4, v: [0, 360, 0] }],
          color: [{ t: 0, v: '#ffcc33' }, { t: 2, v: '#ff5533' }, { t: 4, v: '#ffcc33' }] } }] } }));
        break;
      case 'B': E.push(defaultData('cilindro', { name: `Barril ${k('B')}`, tag: 'Destructible', pos: [x, 0.55, z], scl: [0.8, 1.1, 0.8], color: '#9fbf6a', tile: [2, 1],
        particles: { ...presetConfig('explosion'), playOnStart: false }, events: [structuredClone(EVENT_PRESETS.explotar.ev)] })); break;
      case 'P':
        E.push(defaultData('cubo', { name: 'Plataforma', texture: 'metal', pos: [x, 0.5, z], scl: [CELL, 1, CELL] }));
        E.push(defaultData('cubo', { name: 'Interruptor de tormenta', tag: 'Interactuable', texture: '', color: '#ff4040', uvMundo: false, pos: [x, 1.45, z - 0.6], scl: [0.5, 0.9, 0.3], fsm: structuredClone(FSM_TEMPLATES.interruptor.fsm), audio: { src: 'proc:zumbido', volume: 0.5, loop: true, spatial: true, range: 6, playOnStart: true } }));
        break;
      case 'R': E.push(defaultData('rampa', { name: 'Rampa', pos: [x, 0, z], scl: [CELL, 1, CELL] })); break;
      case 'Z': E.push(defaultData('escalera', { name: 'Escalera', pos: [x, 0, z], rot: [0, 90, 0], scl: [CELL, 1, CELL], steps: 5 })); break;
      case 'Q': E.push(defaultData('arco', { name: 'Arco', pos: [x, 0, z], scl: [CELL * 1.4, 3, 0.6] })); break;
    }
  }

  // objetos recogibles repartidos por el nivel (empiezas sin nada)
  for (const [r, c, id, qty] of ITEM_SPOTS) {
    if (!',.'.includes(at(r, c))) { console.warn('Celda ocupada para objeto', r, c, id); continue; }
    E.push(defaultData('objeto', { name: ITEMS[id].name, pos: [cx(c), 0, cz(r)], item: { id, qty: qty || 1 } }));
  }

  return {
    format: 'doomeditor', version: 2,
    settings: {
      sky: '#000000', skyImage: '', fog: '#120a08', fogDensity: 0.02, ambient: 0.45, retro: true, showFps: false, fogInEditor: false, quality: 'media', previewFx: true,
      audio: { master: 0.9, sfx: 1, music: 0.35, amb: 0.7, musicTrack: 'proc:ambiente_oscuro' },
      skybox: { mode: 'procedural', top: '#1f4f9e', horizon: '#9cc0e6', bottom: '#2a241e', sun: true, sunSize: 0.03, stars: true, clouds: 0.5, cloudColor: '#ffffff', pixel: 40, image: '', cube: ['', '', '', '', '', ''] },
      game: { ...DEFAULT_GAME, startItems: '', autoPickup: true, dayNight: true, startHour: 17, dayLength: 6, weather: 'nublado', autoexec: '// Comandos al empezar (uno por línea)\n' },
    },
    entities: E,
  };
}
