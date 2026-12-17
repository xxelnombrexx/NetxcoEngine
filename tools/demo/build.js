// Arma la demo completa "Kagura" dentro del motor: texturas → materiales → nivel → lógica → lienzos UI
// → proyecto guardado. Se ejecuta desde tools/demo/construir.html y deja el proyecto listo para jugar.
import { assets } from '../../js/core/assets.js';
import { projects, DEFAULT_GAME } from '../../js/core/projects.js';
import * as TX from './tex.js';
import { levelEntities, SLOTS } from './level.js';
import { gameplayEntities } from './game.js';
import { menuUI, nivelUI } from './ui.js';
import { guardarMusica } from './musica.js';

const paso = (t) => { console.log('[demo]', t); window.nxPaso?.(t); };
const sid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mid = (n) => 'm_' + n;

/** material del proyecto con los valores por defecto del motor */
function mat(id, name, extra) {
  return [id, { id, name, color: '#ffffff', map: '', metal: 0, rough: 0.8, metalMap: '', roughMap: '', spec: 0.5, specColor: '#ffffff', ior: 1.5,
    normalMap: '', normalScale: 1, aoMap: '', aoStrength: 1, emissive: '#000000', emissiveStrength: 1, emissiveMap: '',
    opacity: 1, blend: 'opaco', alphaCut: 0.5, clearcoat: 0, clearcoatRough: 0.03, sheen: 0, sheenColor: '#ffffff', sheenRough: 0.5,
    transmission: 0, thickness: 0.2, tile: [1, 1], offset: [0, 0], side: 'frente', flat: false, unlit: false, ...extra }];
}

export async function construirDemo({ nombre = 'Kagura · demo de Nextco' } = {}) {
  await assets.init();
  for (const a of assets.list()) if (/demo/i.test(a.folder || '')) await assets.remove(a.id);   // sin copias de una construcción anterior
  const T = {}, materiales = {};

  // ---------------------------------------------------------------- 1. texturas de nodos
  paso('Horneando materiales del editor de nodos…');
  const nodos = [
    ['piedra', TX.piedraSpec, { rough: 0.95 }],
    ['madera_roja', TX.maderaSpec('#9a3324', '#cc4a31'), { rough: 0.72 }],
    ['madera_osc', TX.maderaSpec('#2a1e16', '#4a3626'), { rough: 0.8 }],
    ['grava', TX.gravaSpec, { rough: 0.98 }],
    ['tierra', TX.tierraSpec, { rough: 0.98 }],
    ['tatami', TX.tatamiSpec, { rough: 0.9 }],
  ];
  const horneado = {};
  for (const [n, spec] of nodos) {
    const t0 = performance.now();
    const { maps, graph } = await TX.nodeTexture(n, 128, spec);
    horneado[n] = { maps, graph };
    paso(`· ${n}: ${Object.keys(maps).join(' + ')} (${(performance.now() - t0) | 0} ms)`);
  }

  // ---------------------------------------------------------------- 2. texturas pintadas
  paso('Pintando texturas y recortes…');
  T.teja = await TX.put(TX.teja(), 'teja');
  T.shoji = await TX.put(TX.shoji(), 'shoji');
  T.yeso = await TX.put(TX.yeso(), 'yeso');
  T.agua = await TX.put(TX.agua(), 'agua');
  T.musgo = await TX.put(TX.musgo(), 'musgo');
  T.bambu = await TX.put(TX.bambu(1), 'bambu');
  T.bambu2 = await TX.put(TX.bambu(5), 'bambu2');
  T.sakura = await TX.put(TX.sakura(), 'sakura');
  T.pino = await TX.put(TX.pino(), 'pino');
  T.hierba = await TX.put(TX.hierba(), 'hierba');
  T.noren = await TX.put(TX.noren('湯'), 'noren');
  T.noren2 = await TX.put(TX.noren('茶', '#5b2230'), 'noren2');
  T.cartel = await TX.put(TX.cartel('神社'), 'cartel');
  T.cartel2 = await TX.put(TX.cartel('旅籠'), 'cartel2');
  T.omamori = await TX.put(TX.omamori(), 'omamori');
  T.chochin = await TX.put(TX.chochin(), 'chochin');
  T.petalo = await TX.put(TX.petalo(), 'petalo');
  const oni = await TX.put(TX.oni(), 'yokai_oni', 'Sprites de la demo');
  const kara = await TX.put(TX.karakasa(), 'yokai_karakasa', 'Sprites de la demo');
  T.oniId = oni.slice(4); T.karakasaId = kara.slice(4);   // los sprites se piden por id, sin "img:"

  paso('Componiendo la música (koto, shakuhachi y taiko)…');
  const musica = await guardarMusica();

  // ---------------------------------------------------------------- 3. materiales del proyecto
  paso('Creando los materiales del proyecto…');
  const deNodo = (n, extra = {}) => {
    const { maps } = horneado[n];
    return { map: maps.color || '', roughMap: maps.rough || '', metalMap: maps.metal || '', normalMap: maps.normal || '', normalScale: 0.9, ...extra };
  };
  const L = Object.fromEntries([
    mat(mid('mad_roja'), 'Madera bermellón', deNodo('madera_roja', { rough: 0.72, tile: [1, 1], nodes: horneado.madera_roja.graph })),
    mat(mid('mad_osc'), 'Madera oscura', deNodo('madera_osc', { rough: 0.82, nodes: horneado.madera_osc.graph })),
    mat(mid('piedra'), 'Piedra de montaña', deNodo('piedra', { rough: 0.95, nodes: horneado.piedra.graph })),
    mat(mid('grava'), 'Grava del sandō', deNodo('grava', { rough: 0.98, tile: [1, 1], nodes: horneado.grava.graph })),
    mat(mid('tierra'), 'Tierra del bosque', deNodo('tierra', { rough: 0.98, nodes: horneado.tierra.graph })),
    mat(mid('tatami'), 'Tatami', deNodo('tatami', { rough: 0.9, nodes: horneado.tatami.graph })),
    mat(mid('teja'), 'Teja kawara', { map: T.teja, rough: 0.55, metal: 0.15 }),
    mat(mid('yeso'), 'Muro blanco', { map: T.yeso, rough: 0.92 }),
    mat(mid('shoji'), 'Papel shoji', { map: T.shoji, rough: 0.85, emissive: '#ffd9a0', emissiveStrength: 0.35, emissiveMap: T.shoji }),
    mat(mid('agua'), 'Agua del arroyo', { map: T.agua, rough: 0.12, metal: 0.25, opacity: 0.82, blend: 'mezcla', spec: 0.9, tile: [1, 1] }),
    mat(mid('musgo'), 'Musgo', { map: T.musgo, rough: 0.95 }),
    mat(mid('papel'), 'Papel encendido', { color: '#ffcf8a', emissive: '#ff9a3a', emissiveStrength: 2.4, rough: 0.6, unlit: false }),
    mat(mid('soga'), 'Soga shimenawa', { color: '#d9c79a', rough: 0.95 }),
  ]);
  for (const k of [...SLOTS, 'tierra', 'soga']) materiales[k] = mid(k);

  // ---------------------------------------------------------------- 4. escenas
  paso('Construyendo el nivel…');
  const ents = [...levelEntities(materiales, T, musica), ...gameplayEntities(materiales, T)];
  paso(`· ${ents.length} objetos en la escena`);

  const ajustesNivel = {
    sky: '#2a1a1e', fog: '#4a2f2a', fogDensity: 0.0135, ambient: 0.5, retro: true, showFps: false, quality: 'media',
    drawDistance: 118,
    skybox: { mode: 'procedural', top: '#1a2a5e', horizon: '#e08a4a', bottom: '#2a1c16', sun: true, sunSize: 0.045, stars: true, clouds: 0.4, cloudColor: '#ffd9b0', pixel: 48, image: '', cube: ['', '', '', '', '', ''] },
    r32: { on: true, snap: 160, affine: 0.3, dither: true },
    fx: { vignette: 0.42, scanlines: 0.12, grain: 0.06, grade: 'ninguno', shake: 1, speedLines: true, impacts: true },
    render: { env: 'cielo', envIntensity: 0.75, tone: 'agx', exposure: 1.05, sun: 1.5, shadows: 'media', shadowDist: 28, shadowSoft: 1 },
    audio: { master: 0.9, sfx: 1, music: 0.5, amb: 0.7, musicTrack: musica.tema },
    game: { ...DEFAULT_GAME, hpMax: 100, speed: 4.6, sprint: 1.6, dayNight: false, startHour: 17.4, weather: 'despejado', autoPickup: true, startItems: '', autoexec: '' },
  };
  const nivel = { id: sid(), name: 'Monte Kagura', kind: 'nivel', inBuild: true, format: 'nextco', version: 2, settings: ajustesNivel, entities: ents, ui: nivelUI() };

  // escena de menú: el mismo torii, visto de lejos y con la cámara girando
  const menuEnts = ents.filter(e => ['malla', 'plano', 'quad', 'luz', 'particulas'].includes(e.type) && (e.pos?.[2] ?? 0) > -20)
    .map(e => structuredClone(e));
  menuEnts.push(structuredClone(ents.find(e => e.type === 'spawn')));
  const menu = { id: sid(), name: 'Menú', kind: 'menu', inBuild: true, format: 'nextco', version: 2,
    view: { pos: [7, 5.2, 45], target: [0, 3.4, 23] },
    settings: { ...structuredClone(ajustesNivel), game: { ...ajustesNivel.game, dayNight: false, startHour: 18.2 } },
    entities: menuEnts, ui: menuUI({ nivel: 'Monte Kagura' }) };

  // ---------------------------------------------------------------- 5. proyecto
  const data = { format: 'nextco', version: 3, scenes: [menu, nivel], start: menu.id, current: nivel.id, materials: L };
  for (const viejo of projects.list()) if (viejo.name === nombre) projects.remove(viejo.id);   // al reconstruir, no se acumulan copias
  const id = projects.create(nombre, data);
  projects.currentId = id;
  paso(`Proyecto creado: ${nombre}`);
  return { id, data, stats: { entidades: ents.length, materiales: Object.keys(L).length, recursos: assets.list().length } };
}
