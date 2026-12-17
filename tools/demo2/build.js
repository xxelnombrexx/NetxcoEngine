// Arma la demo "Camanchaca · el faro": terror de cámara fija en la costa, de noche.
import { assets } from '../../js/core/assets.js';
import { projects, DEFAULT_GAME } from '../../js/core/projects.js';
import * as TX from './tex.js';
import { levelEntities, SLOTS } from './level.js';
import { defaultElement } from '../../js/ui/model.js';

const paso = (t) => { console.log('[demo]', t); window.nxPaso?.(t); };
const sid = () => 's' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
const mid = (n) => 'f_' + n;
function mat(id, name, extra) {
  return [id, { id, name, color: '#ffffff', map: '', metal: 0, rough: 0.8, metalMap: '', roughMap: '', spec: 0.5, specColor: '#ffffff', ior: 1.5,
    normalMap: '', normalScale: 1, aoMap: '', aoStrength: 1, emissive: '#000000', emissiveStrength: 1, emissiveMap: '',
    opacity: 1, blend: 'opaco', alphaCut: 0.5, clearcoat: 0, clearcoatRough: 0.03, sheen: 0, sheenColor: '#ffffff', sheenRough: 0.5,
    transmission: 0, thickness: 0.2, tile: [1, 1], offset: [0, 0], side: 'frente', flat: false, unlit: false, ...extra }];
}
const A = (x0, y0, x1 = x0, y1 = y0) => ({ min: [x0, y0], max: [x1, y1] });
const T = (value, o = {}) => ({ value, ...o });

/** lienzos: menú de entrada y HUD mínimo de noche */
function menuUI(nivel) {
  const el = [];
  el.push(defaultElement('panel', { name: 'Velo', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#05090d', alpha: 0.6, fill2: '#0d1820', gradAngle: 90, radius: 0 } }));
  el.push(defaultElement('texto', { name: 'Título', anchor: A(0.5, 0.62), size: [600, 86],
    text: T('CAMANCHACA', { font: 'Georgia, serif', size: 64, color: '#d7e6ee', color2: '#7fa6bb', outline: 1, outlineColor: '#000000', shadow: 6, glow: 10, glowColor: '#28506b' }), anim: { enter: 'aparecer', dur: 1.4 } }));
  el.push(defaultElement('texto', { name: 'Subtítulo', anchor: A(0.5, 0.5), size: [600, 30],
    text: T('el faro de Punta Ánimas · demo de Nextco Engine', { font: 'Georgia, serif', size: 17, color: '#93adbd' }), anim: { enter: 'aparecer', dur: 1.6, delay: 0.6 } }));
  const col = defaultElement('grupo', { name: 'Botones', anchor: A(0.5, 0.3), pivot: [0.5, 1], size: [240, 150], layout: { mode: 'vertical', gap: 9, pad: 0, align: 'stretch' } });
  el.push(col);
  const btn = (txt, acciones, delay) => defaultElement('boton', { name: txt, parent: col.id, size: [240, 42],
    style: { fill: '#16242e', alpha: 0.92, radius: 2, border: 1, borderColor: '#6f93a6', block: true },
    text: T(txt, { font: 'Georgia, serif', size: 19, color: '#d7e6ee' }),
    button: { normal: '#16242e', hover: '#24404f', pressed: '#0d1820', press: 0.97, sound: 'interruptor', actions: acciones }, anim: { enter: 'aparecer', dur: 0.5, delay } });
  el.push(btn('Bajar al muelle', [{ do: 'escena', p: { escena: nivel } }], 1.2));
  el.push(btn('Cómo se juega', [{ do: 'alternar', p: { elemento: 'Ayuda' } }], 1.4));
  const ayuda = defaultElement('panel', { name: 'Ayuda', show: 'oculto', anchor: A(0.5, 0.5), size: [420, 150],
    style: { fill: '#0b141a', alpha: 0.95, radius: 2, border: 1, borderColor: '#6f93a6' }, layout: { mode: 'vertical', gap: 6, pad: 16, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
  el.push(ayuda);
  el.push(defaultElement('texto', { name: 'Ayuda cuerpo', parent: ayuda.id, size: [380, 120],
    text: T('La cámara es fija, como en los survival horror clásicos: caminas y el plano cambia solo.<br><br>Palanca para moverte · <color=#9fd8f0>botón ✋ o E</color> para usar lo que tengas delante · la linterna se enciende desde el inventario.', { font: 'Georgia, serif', size: 14, align: 'left', valign: 'top', color: '#b9ccd8', lineH: 1.4 }) }));
  return { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel', menuCam: 'paneo', elements: el,
    hud: { show: { salud: false, info: false, arma: false, efectos: false, notas: false, mira: false, ar: false, borde: false, guantes: false, controles: false } } };
}
function nivelUI() {
  const el = [];
  const marco = defaultElement('panel', { name: 'Objetivo', show: 'jugando', anchor: A(0, 1), pivot: [0, 1], pos: [10, -74], size: [230, 34],
    style: { fill: '#07121a', alpha: 0.6, radius: 2, border: 1, borderColor: '#4d7488' } });
  el.push(marco);
  el.push(defaultElement('texto', { name: 'Objetivo texto', parent: marco.id, anchor: A(0, 0.5), pivot: [0, 0.5], pos: [10, 2], size: [210, 20],
    text: T('Encender el faro', { font: 'Georgia, serif', size: 15, align: 'left', color: '#cfe4ef' }) }));
  // tres marcas que se encienden al avanzar el puzzle
  const marca = (nombre, x, variable) => {
    el.push(defaultElement('barra', { name: nombre, parent: marco.id, anchor: A(0, 0), pivot: [0, 0], pos: [10 + x, 3], size: [64, 4],
      value: { bind: 'var:', varName: variable, min: 0, max: 1, fillColor: '#9fd8f0', bgColor: '#1b2c36' } }));
  };
  marca('Marca fusible', 0, 'fusible'); marca('Marca luz', 72, 'luz'); marca('Marca llave', 144, 'llave');
  const velo = defaultElement('panel', { name: 'Pausa · velo', show: 'pausa', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#02070a', alpha: 0.6, frost: 4, radius: 0 } });
  const caja = defaultElement('panel', { name: 'Pausa · caja', parent: velo.id, size: [240, 200], style: { fill: '#0b141a', alpha: 0.96, radius: 2, border: 1, borderColor: '#6f93a6' }, layout: { mode: 'vertical', gap: 9, pad: 15, align: 'stretch' } });
  el.push(velo, caja, defaultElement('texto', { name: 'Pausa · título', parent: caja.id, size: [210, 30], text: T('PAUSA', { font: 'Georgia, serif', size: 22, color: '#9fd8f0' }) }));
  const pb = (txt, acciones) => defaultElement('boton', { name: 'Pausa · ' + txt, parent: caja.id, size: [210, 40],
    style: { fill: '#16242e', radius: 2, border: 1, borderColor: '#6f93a6', block: true },
    text: T(txt, { font: 'Georgia, serif', size: 17, color: '#d7e6ee' }), button: { normal: '#16242e', hover: '#24404f', pressed: '#0d1820', press: 0.97, sound: 'interruptor', actions: acciones } });
  el.push(pb('Seguir', [{ do: 'continuar', p: {} }]), pb('Reiniciar', [{ do: 'reiniciar', p: {} }]), pb('Volver al menú', [{ do: 'salir', p: {} }]));
  const vVelo = defaultElement('panel', { name: 'Fin · velo', show: 'victoria', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#0b1a24', alpha: 0.55, fill2: '#000000', gradAngle: 90, radius: 0 }, anim: { enter: 'aparecer', dur: 1.2 } });
  el.push(vVelo);
  el.push(defaultElement('texto', { name: 'Fin · texto', parent: vVelo.id, anchor: A(0.5, 0.5), size: [520, 110],
    text: T('El barco vira a tiempo.<br><size=65%>Punta Ánimas vuelve a tener faro.</size>', { font: 'Georgia, serif', size: 30, color: '#dcebf3', lineH: 1.5, glow: 8, glowColor: '#3a7fa8' }), anim: { enter: 'aparecer', dur: 1.6, delay: 0.5 } }));
  return { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel', elements: el,
    hud: { color: '#cfe4ef', glow: '#3a7fa8', bar: '#9fd8f0', mira: 'punto', miraColor: '#9fd8f0', scale: 1, opacity: 1, tilt: 1, controls: 1,
      show: { salud: true, info: false, arma: false, efectos: true, notas: true, mira: false, ar: true, borde: true, guantes: false, controles: true } } };
}

export async function construirFaro({ nombre = 'Camanchaca · el faro' } = {}) {
  await assets.init();
  for (const a of assets.list()) if (/faro/i.test(a.folder || '')) await assets.remove(a.id);
  const T2 = {}, M = {};

  paso('Horneando materiales de nodos (roca, cemento, óxido)…');
  const horneado = {};
  for (const [n, spec] of [['roca', TX.rocaSpec], ['cemento', TX.cementoSpec], ['oxido', TX.oxidoSpec]]) {
    const t0 = performance.now();
    horneado[n] = await TX.nodeTexture(n, 128, spec, 'Texturas del faro');
    paso(`· ${n} (${(performance.now() - t0) | 0} ms)`);
  }
  paso('Pintando texturas de costa…');
  const F = 'Texturas del faro';
  T2.calamina = await TX.put(TX.calamina(), 'calamina', F);
  T2.tabla = await TX.put(TX.tabla(), 'tabla', F);
  T2.yeso = await TX.put(TX.yesoViejo(), 'yeso_viejo', F);
  T2.piso = await TX.put(TX.pisoMadera(), 'piso_madera', F);
  T2.mar = await TX.put(TX.mar(), 'mar', F);
  T2.lente = await TX.put(TX.lente(), 'lente', F);
  T2.pasto = await TX.put(TX.pastoCosta(), 'pasto_costa', F);
  T2.nota = await TX.put(TX.nota(), 'nota', F);

  paso('Creando materiales…');
  const deNodo = (n, extra = {}) => { const { maps } = horneado[n]; return { map: maps.color || '', roughMap: maps.rough || '', metalMap: maps.metal || '', normalMap: maps.normal || '', normalScale: 1, nodes: horneado[n].graph, ...extra }; };
  const L = Object.fromEntries([
    mat(mid('roca'), 'Roca mojada', deNodo('roca', { rough: 0.78 })),
    mat(mid('cemento'), 'Cemento viejo', deNodo('cemento', { rough: 0.95 })),
    mat(mid('oxido'), 'Metal oxidado', deNodo('oxido', { rough: 0.7 })),
    mat(mid('tabla'), 'Tabla pintada', { map: T2.tabla, rough: 0.88 }),
    mat(mid('calamina'), 'Calamina', { map: T2.calamina, rough: 0.52, metal: 0.4 }),
    mat(mid('yeso'), 'Yeso con humedad', { map: T2.yeso, rough: 0.94 }),
    mat(mid('piso'), 'Piso de madera', { map: T2.piso, rough: 0.8 }),
    mat(mid('mar'), 'Mar de noche', { map: T2.mar, rough: 0.14, metal: 0.3, spec: 0.9, tile: [1, 1] }),
    mat(mid('vidrio'), 'Vidrio', { map: T2.lente, color: '#cfe6f0', rough: 0.1, opacity: 0.35, blend: 'mezcla', spec: 1, metal: 0.1 }),
    mat(mid('blanco'), 'Pintura blanca', { color: '#e8e6dd', rough: 0.75 }),
    mat(mid('rojo'), 'Pintura roja', { color: '#a8352a', rough: 0.75 }),
    mat(mid('encendido'), 'Luz encendida', { color: '#fff3cf', emissive: '#ffd98a', emissiveStrength: 3, rough: 0.5 }),
    mat(mid('haz'), 'Haz del faro', { color: '#fff6dc', emissive: '#ffe9b0', emissiveStrength: 2.2, opacity: 0.17, blend: 'mezcla', side: 'ambas', unlit: true, rough: 1 }),
  ]);
  for (const k of SLOTS) M[k] = mid(k);
  M.mar = mid('mar');

  paso('Levantando la punta, la casa y la torre…');
  const ents = levelEntities(M, T2);
  paso(`· ${ents.length} objetos · ${ents.filter(e => e.type === 'camara').length} cámaras fijas`);

  const ajustes = {
    sky: '#070d13', fog: '#0e1a22', fogDensity: 0.013, ambient: 0.24, retro: true, showFps: false, quality: 'media',
    drawDistance: 120,
    skybox: { mode: 'procedural', top: '#060c14', horizon: '#0d1b26', bottom: '#04070a', sun: false, sunSize: 0.02, stars: true, clouds: 0.45, cloudColor: '#2a3c4a', pixel: 48, image: '', cube: ['', '', '', '', '', ''] },
    r32: { on: true, snap: 200, affine: 0.18, dither: true },
    fx: { vignette: 0.62, scanlines: 0.2, grain: 0.14, grade: 'ninguno', shake: 1, speedLines: false, impacts: true },
    camanchaca: { on: true, top: 4.5, thick: 7, dens: 0.009, color: '#4e6373' },
    render: { env: 'cielo', envIntensity: 0.25, tone: 'reinhard', exposure: 0.9, sun: 0.22, shadows: 'baja', shadowDist: 22, shadowSoft: 1 },
    audio: { master: 0.9, sfx: 1, music: 0.35, amb: 0.8, musicTrack: 'proc:ambiente_oscuro' },
    game: { ...DEFAULT_GAME, hpMax: 100, speed: 3.1, sprint: 1.35, dayNight: false, startHour: 3.6, weather: 'despejado', autoPickup: true, startItems: '', autoexec: '' },
  };
  const nivel = { id: sid(), name: 'Punta Ánimas', kind: 'nivel', inBuild: true, format: 'nextco', version: 2, settings: ajustes, entities: ents, ui: nivelUI() };
  const menuEnts = ents.filter(e => ['malla', 'plano', 'luz', 'particulas'].includes(e.type)).map(e => structuredClone(e));
  menuEnts.push(structuredClone(ents.find(e => e.type === 'spawn')));
  const menu = { id: sid(), name: 'Menú', kind: 'menu', inBuild: true, format: 'nextco', version: 2,
    view: { pos: [13, 7, 20], target: [2, 7, -11] },
    settings: { ...structuredClone(ajustes), game: { ...ajustes.game } }, entities: menuEnts, ui: menuUI('Punta Ánimas') };

  const data = { format: 'nextco', version: 3, scenes: [menu, nivel], start: menu.id, current: nivel.id, materials: L };
  for (const v of projects.list()) if (v.name === nombre) projects.remove(v.id);
  const id = projects.create(nombre, data);
  projects.currentId = id;
  paso(`Proyecto creado: ${nombre}`);
  return { id, stats: { entidades: ents.length, camaras: ents.filter(e => e.type === 'camara').length, materiales: Object.keys(L).length } };
}
