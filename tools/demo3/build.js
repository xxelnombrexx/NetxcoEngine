// Arma "Camanchaca · la noche larga": la demo del faro convertida en un survival horror de cinco lugares.
// Todo queda dentro del proyecto como elementos y bloques del motor; se abre y se edita como cualquier otro.
import { assets } from '../../js/core/assets.js';
import { projects, DEFAULT_GAME } from '../../js/core/projects.js';
import * as TX from '../demo2/tex.js';
import * as TN from './tex.js';
import { SLOTS } from '../demo2/level.js';
import { punta, caleta, posada, conservera, gruta } from './niveles.js';
import { enlazar } from '../../js/core/reutilizar.js';
import { crearClases } from './logica.js';
import { menuUI, nivelUI } from './ui.js';

const paso = (t) => { console.log('[demo]', t); window.nxPaso?.(t); };
const sid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mid = (n) => 'f_' + n;
function mat(id, name, extra) {
  return [id, { id, name, color: '#ffffff', map: '', metal: 0, rough: 0.8, metalMap: '', roughMap: '', spec: 0.5, specColor: '#ffffff', ior: 1.5,
    normalMap: '', normalScale: 1, aoMap: '', aoStrength: 1, emissive: '#000000', emissiveStrength: 1, emissiveMap: '',
    opacity: 1, blend: 'opaco', alphaCut: 0.5, clearcoat: 0, clearcoatRough: 0.03, sheen: 0, sheenColor: '#ffffff', sheenRough: 0.5,
    transmission: 0, thickness: 0.2, tile: [1, 1], offset: [0, 0], side: 'frente', flat: false, unlit: false, ...extra }];
}
const NUEVAS = ['baldosa', 'mural', 'tierra', 'lona', 'agua', 'nada'];

export async function construirNoche({ nombre = 'Camanchaca · la noche larga' } = {}) {
  await assets.init();
  const F = 'Texturas de la noche larga';
  for (const a of assets.list()) if (a.folder === F) await assets.remove(a.id);
  const T2 = {}, horneado = {};
  paso('Horneando materiales de nodos (roca, cemento, óxido)…');
  for (const [n, spec] of [['roca', TX.rocaSpec], ['cemento', TX.cementoSpec], ['oxido', TX.oxidoSpec]]) horneado[n] = await TX.nodeTexture(n, 128, spec, F);
  paso('Pintando texturas…');
  for (const [k, cv] of Object.entries({ calamina: TX.calamina(), tabla: TX.tabla(), yeso: TX.yesoViejo(), piso: TX.pisoMadera(), mar: TX.mar(), lente: TX.lente(), pasto: TX.pastoCosta(), nota: TX.nota(),
    baldosa: TN.baldosa(), mural: TN.mural(), tierra: TN.tierra(), caleta: TN.letrero('LA CALETA'), posada: TN.letrero('POSADA'), conservera: TN.letrero('CONSERVERA ÁNIMAS', '#3a2b22') })) T2[k] = await TX.put(cv, k, F);

  paso('Creando materiales…');
  const deNodo = (n, extra = {}) => { const { maps } = horneado[n]; return { map: maps.color || '', roughMap: maps.rough || '', metalMap: maps.metal || '', normalMap: maps.normal || '', normalScale: 1, nodes: horneado[n].graph, ...extra }; };
  const L = Object.fromEntries([
    mat(mid('roca'), 'Roca mojada', deNodo('roca', { rough: 0.78 })), mat(mid('cemento'), 'Cemento viejo', deNodo('cemento', { rough: 0.95 })), mat(mid('oxido'), 'Metal oxidado', deNodo('oxido', { rough: 0.7 })),
    mat(mid('tabla'), 'Tabla pintada', { map: T2.tabla, rough: 0.88 }), mat(mid('calamina'), 'Calamina', { map: T2.calamina, rough: 0.52, metal: 0.4 }), mat(mid('yeso'), 'Yeso con humedad', { map: T2.yeso, rough: 0.94 }),
    mat(mid('piso'), 'Piso de madera', { map: T2.piso, rough: 0.8 }), mat(mid('mar'), 'Mar de noche', { map: T2.mar, rough: 0.14, metal: 0.3, spec: 0.9 }),
    mat(mid('vidrio'), 'Vidrio', { map: T2.lente, color: '#cfe6f0', rough: 0.1, opacity: 0.35, blend: 'mezcla', spec: 1, metal: 0.1 }), mat(mid('blanco'), 'Pintura blanca', { color: '#e8e6dd', rough: 0.75 }), mat(mid('rojo'), 'Pintura roja', { color: '#a8352a', rough: 0.75 }),
    mat(mid('encendido'), 'Luz encendida', { color: '#fff3cf', emissive: '#ffd98a', emissiveStrength: 3, rough: 0.5 }), mat(mid('haz'), 'Haz del faro', { color: '#fff6dc', emissive: '#ffe9b0', emissiveStrength: 2.2, opacity: 0.17, blend: 'mezcla', side: 'ambas', unlit: true, rough: 1 }),
    mat(mid('baldosa'), 'Baldosa vieja', { map: T2.baldosa, rough: 0.45 }), mat(mid('mural'), 'Papel mural', { map: T2.mural, rough: 0.92 }), mat(mid('tierra'), 'Tierra y ripio', { map: T2.tierra, rough: 0.97 }),
    mat(mid('nada'), 'Invisible', { opacity: 0, blend: 'mezcla', spec: 0 }), mat(mid('lona'), 'Lona amarilla', { color: '#c8a02a', rough: 0.6 }), mat(mid('agua'), 'Agua quieta', { map: T2.mar, color: '#8fc0d8', rough: 0.08, metal: 0.3, spec: 1 }),
  ]);
  const M = [...SLOTS, ...NUEVAS].map(mid); M.porNombre = Object.fromEntries([...SLOTS, ...NUEVAS, 'mar'].map(k => [k, mid(k)]));

  const VARS = [{ n: 'objetivo', t: 'text', v: 'Buscar algo para defenderse en la casa' }, { n: 'luz', t: 'num', v: 0 }, { n: 'torre', t: 'num', v: 0 }, { n: 'avisada', t: 'num', v: 0 }];
  const ajustes = (dentro, musica = 'proc:ambiente_oscuro') => ({
    sky: '#070d13', fog: dentro ? '#0a0d10' : '#0e1a22', fogDensity: dentro ? 0.02 : 0.013, ambient: dentro ? 0.42 : 0.42, retro: true, showFps: false, quality: 'media', drawDistance: dentro ? 60 : 120,
    skybox: { mode: 'procedural', top: '#060c14', horizon: '#0d1b26', bottom: '#04070a', sun: false, sunSize: 0.02, stars: true, clouds: 0.45, cloudColor: '#2a3c4a', pixel: 48, image: '', cube: ['', '', '', '', '', ''] },
    r32: { on: true, snap: 200, affine: 0.18, dither: true }, fx: { vignette: 0.62, scanlines: 0.2, grain: 0.14, grade: 'ninguno', shake: 1, speedLines: false, impacts: true },
    camanchaca: { on: !dentro, top: 4.5, thick: 7, dens: 0.009, color: '#4e6373' },
    render: { env: 'cielo', envIntensity: 0.25, tone: 'reinhard', exposure: dentro ? 1.25 : 1.3, sun: dentro ? 0.05 : 0.4, shadows: 'baja', shadowDist: 22, shadowSoft: 1 },
    audio: { master: 0.9, sfx: 1, music: 0.35, amb: 0.8, musicTrack: musica },
    game: { ...DEFAULT_GAME, hpMax: 100, dayNight: false, startHour: 3.6, weather: 'despejado', autoPickup: true, startItems: '', autoexec: '', recordar: true, rodear: true, vars: structuredClone(VARS) },
  });
  const nivel = (name, entities, dentro, musica) => ({ id: sid(), name, kind: 'nivel', inBuild: true, format: 'nextco', version: 2, settings: { ...ajustes(dentro, musica), ...(name === 'La gruta' ? { ambient: 0.75 } : {}) }, entities, ui: nivelUI() });
  const reusar = {}; enlazar(reusar); crearClases();   // clases, función y mensaje que comparten todas las escenas
  const lugares = [];
  for (const [n, fn, dentro, mus] of [['Punta Ánimas', punta, false], ['La caleta', caleta, false], ['La posada', posada, true], ['La conservera', conservera, true, 'proc:ambiente_tension'], ['La gruta', gruta, true, 'proc:ambiente_tension']]) { paso('Levantando: ' + n); lugares.push(nivel(n, fn(M, T2), dentro, mus)); }
  const P0 = lugares[0].entities, menuEnts = P0.filter(e => ['malla', 'plano', 'luz', 'particulas'].includes(e.type)).map(e => ({ ...structuredClone(e), logic: null })); menuEnts.push(structuredClone(P0.find(e => e.type === 'spawn')));
  const menu = { id: sid(), name: 'Menú', kind: 'menu', inBuild: true, format: 'nextco', version: 2, view: { pos: [13, 7, 20], target: [2, 7, -11] }, settings: ajustes(false), entities: menuEnts, ui: menuUI('Punta Ánimas') };

  const data = { format: 'nextco', version: 3, scenes: [menu, ...lugares], start: menu.id, current: lugares[0].id, materials: L, ...reusar };
  for (const v of projects.list()) if (v.name === nombre) projects.remove(v.id);
  const id = projects.create(nombre, data); projects.currentId = id;
  const cuenta = (t) => lugares.reduce((s, l) => s + l.entities.filter(e => e.type === t).length, 0);
  paso(`Proyecto creado: ${nombre}`);
  return { id, stats: { escenas: lugares.length + 1, objetos: lugares.reduce((s, l) => s + l.entities.length, 0), camaras: cuenta('camara'), enemigos: cuenta('enemigo'), bloques: lugares.reduce((s, l) => s + l.entities.reduce((q, e) => q + (e.logic?.nodes.length || 0), 0), 0) } };
}
