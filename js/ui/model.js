// Modelo del Lienzo UI: lienzo, rectángulos anclados y texto enriquecido.
// Cada escena tiene un documento `ui` con elementos 2D en coordenadas de una resolución de referencia.
import { normalizeHud } from './hud.js';
// Ejes: X a la derecha, Y hacia ARRIBA; anclas 0..1 (0,0 = abajo-izquierda).

export const UI_TYPES = {
  panel:      { label: 'Panel', icon: '▭' },
  imagen:     { label: 'Imagen', icon: '🖼' },
  texto:      { label: 'Texto (TMP)', icon: 'T' },
  boton:      { label: 'Botón', icon: '⏺' },
  deslizador: { label: 'Deslizador', icon: '⊶' },
  casilla:    { label: 'Casilla', icon: '☑' },
  barra:      { label: 'Barra de progreso', icon: '▰' },
  grupo:      { label: 'Grupo / diseño', icon: '▤' },
  minimapa:   { label: 'Minimapa', icon: '🧭' },
};
export const UI_ORDER = ['panel', 'imagen', 'texto', 'boton', 'deslizador', 'casilla', 'barra', 'grupo', 'minimapa'];
export const MAP_UI_DEFAULTS = { range: 120, rotate: true, round: true, bg: '#0b1a24', border: '#dff8ff' };

// en qué estado de la partida se muestra un elemento (pantallas)
export const UI_SHOW = {
  siempre: 'Siempre', jugando: 'Solo jugando (HUD)', pausa: 'En pausa', muerto: 'Al morir', victoria: 'Al ganar', oculto: 'Oculto al inicio',
};
export const BUILTIN_FONTS = [
  { value: 'NextcoPixel', label: 'Píxel Nextco' },
  { value: 'sans-serif', label: 'Sans (sistema)' },
  { value: 'serif', label: 'Serif (sistema)' },
  { value: 'monospace', label: 'Monoespaciada' },
  { value: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif', label: 'Impact (títulos)' },
  { value: 'Georgia, serif', label: 'Georgia' },
  { value: '"Courier New", monospace', label: 'Courier' },
  { value: '"Trebuchet MS", sans-serif', label: 'Trebuchet' },
  { value: '"Comic Sans MS", "Comic Neue", cursive', label: 'Cómic' },
];
export const TEXT_EFFECTS = { ninguno: 'Ninguno', onda: 'Onda', temblor: 'Temblor', arcoiris: 'Arcoíris', pulso: 'Pulso', flotar: 'Flotar' };
export const ENTER_ANIMS = { ninguna: 'Ninguna', aparecer: 'Aparecer', arriba: 'Deslizar desde abajo', abajo: 'Deslizar desde arriba', izquierda: 'Deslizar desde la derecha', derecha: 'Deslizar desde la izquierda', zoom: 'Acercar', rebote: 'Rebote', girar: 'Girar' };
export const LOOP_ANIMS = { ninguna: 'Ninguna', flotar: 'Flotar', pulso: 'Pulso', latido: 'Latido', girar: 'Girar', parpadeo: 'Parpadeo', balanceo: 'Balanceo', brillo: 'Brillo' };
export const REF_PRESETS = [[640, 360], [960, 540], [1280, 720], [1920, 1080], [360, 640], [720, 1280]];
export const PREVIEWS = { '16:9': 16 / 9, '19.5:9': 19.5 / 9, '4:3': 4 / 3, '9:16': 9 / 16, 'vista': 0 };

// acciones de botones (y de los eventos de objetos)
export const UI_ACTIONS = {
  escena:    { label: 'Cargar escena', params: ['escena'] },
  siguiente: { label: 'Siguiente escena de la lista' },
  reiniciar: { label: 'Reiniciar escena' },
  continuar: { label: 'Continuar (quitar pausa)' },
  pausa:     { label: 'Pausar' },
  mostrar:   { label: 'Mostrar elemento UI', params: ['elemento'] },
  ocultar:   { label: 'Ocultar elemento UI', params: ['elemento'] },
  alternar:  { label: 'Mostrar/ocultar elemento UI', params: ['elemento'] },
  evento:    { label: 'Emitir evento global', params: ['evento'] },
  variable:  { label: 'Variable (=, +, -)', params: ['nombre', 'op', 'valor'] },
  sonido:    { label: 'Reproducir sonido', params: ['sonido'] },
  comando:   { label: 'Comando de consola', params: ['comando'] },
  cargar_partida: { label: 'Cargar la partida guardada' },
  salir:     { label: 'Salir del juego' },
};
// valores enlazables: barras, deslizadores y casillas
export const VALUE_BINDS = {
  '': 'Ninguno (valor fijo)', salud: 'Salud del jugador', estamina: 'Estamina', vehiculo: 'Salud del vehículo', buscado: 'Nivel de búsqueda (★)', volumen: 'Volumen general', musica: 'Volumen música', efectos: 'Volumen efectos',
  'var:': 'Variable de eventos…',
};
export const TOGGLE_BINDS = { '': 'Ninguno', mute: 'Silenciar audio', retro: 'Modo retro', r32: 'Estilo retro 32 bits', fps: 'Mostrar FPS', pantalla: 'Pantalla completa', 'var:': 'Variable de eventos…' };
export const TEXT_TAGS = '{dinero} {estrellas} {mision} {distancia} {tiempoMision} {velocidad} {vehiculo} {salud} {saludMax} {estamina} {municion} {arma} {cargador} {enemigos} {total} {tiempo} {hora} {clima} {fps} {escena} {proyecto} {var:nombre}';
export const RICH_HELP = '<b> <i> <u> <s> <color=#f00> <size=32> <size=150%> <mark=#ff0> <font=serif> <sup> <sub> <br> <space=20> <wave> <shake> <rainbow> <pulse> <sprite=katana>';

let _n = 0;
export const uiId = () => 'u' + Date.now().toString(36) + (_n++).toString(36) + Math.random().toString(36).slice(2, 4);

export const STYLE_DEFAULTS = { fill: '#ffffff', alpha: 1, fill2: '', gradAngle: 180, img: '', fit: 'estirar', slice: 0, radius: 0, border: 0, borderColor: '#000000', shadow: 0, shadowColor: '#000000', frost: 0, clip: false, block: false, imgBind: '' };
export const TEXT_DEFAULTS = {
  value: 'Texto', font: '', size: 20, auto: false, min: 10, max: 72, color: '#ffffff', color2: '', bold: false, italic: false, underline: false, upper: false,
  spacing: 0, lineH: 1.15, align: 'center', valign: 'middle', wrap: true, overflow: 'desbordar', outline: 0, outlineColor: '#000000',
  shadow: 0, shadowColor: '#000000', glow: 0, glowColor: '#ffffff', rich: true, typewriter: 0, effect: 'ninguno',
};
export const BUTTON_DEFAULTS = { normal: '#ffffff', hover: '#e6e6e6', pressed: '#a8a8a8', press: 0.95, sound: 'click', actions: [] };
export const VALUE_DEFAULTS = { v: 0.5, min: 0, max: 1, step: 0, bind: '', varName: '', fillColor: '#44aadd', bgColor: '#202020', knobColor: '#ffffff', dir: 'derecha' };
export const LAYOUT_DEFAULTS = { mode: 'libre', gap: 8, pad: 8, align: 'center', cell: [120, 40] };
export const ANIM_DEFAULTS = { enter: 'ninguna', dur: 0.4, delay: 0, loop: 'ninguna', speed: 1 };

const HAS = {
  text: ['texto', 'boton', 'casilla'],
  button: ['boton', 'casilla', 'deslizador'],
  value: ['deslizador', 'casilla', 'barra'],
  layout: ['grupo', 'panel'],
};
export const hasPart = (type, part) => HAS[part].includes(type);

export function defaultElement(type, extra = {}) {
  const base = {
    id: uiId(), type, name: UI_TYPES[type]?.label || type, parent: null, visible: true, show: 'siempre',
    anchor: { min: [0.5, 0.5], max: [0.5, 0.5] }, pivot: [0.5, 0.5], pos: [0, 0], size: [160, 44], rot: 0, scale: 1, opacity: 1,
    style: { ...STYLE_DEFAULTS }, anim: { ...ANIM_DEFAULTS },
  };
  if (type === 'panel') Object.assign(base, { size: [300, 200], style: { ...STYLE_DEFAULTS, fill: '#101820', alpha: 0.8, radius: 6 } });
  if (type === 'imagen') Object.assign(base, { size: [100, 100] });
  if (type === 'texto') Object.assign(base, { size: [240, 50], style: { ...STYLE_DEFAULTS, alpha: 0 } });
  if (type === 'grupo') Object.assign(base, { size: [220, 200], style: { ...STYLE_DEFAULTS, alpha: 0 } });
  if (type === 'boton') Object.assign(base, { size: [180, 44], style: { ...STYLE_DEFAULTS, fill: '#ffffff', radius: 4, border: 2, borderColor: '#000000', block: true } });
  if (type === 'deslizador') Object.assign(base, { size: [200, 24], style: { ...STYLE_DEFAULTS, alpha: 0, block: true } });
  if (type === 'casilla') Object.assign(base, { size: [200, 32], style: { ...STYLE_DEFAULTS, alpha: 0, block: true } });
  if (type === 'barra') Object.assign(base, { size: [200, 18], style: { ...STYLE_DEFAULTS, alpha: 0 } });
  if (type === 'minimapa') Object.assign(base, { size: [110, 110], style: { ...STYLE_DEFAULTS, alpha: 0 }, map: { ...MAP_UI_DEFAULTS } });
  if (hasPart(type, 'text')) base.text = { ...TEXT_DEFAULTS, ...(type === 'boton' ? { value: 'Botón', color: '#000000', size: 20 } : {}), ...(type === 'casilla' ? { value: 'Opción', align: 'left', size: 18 } : {}) };
  if (hasPart(type, 'button')) base.button = { ...BUTTON_DEFAULTS, actions: [] };
  if (hasPart(type, 'value')) base.value = { ...VALUE_DEFAULTS, ...(type === 'casilla' ? { v: 0, max: 1, fillColor: '#ffffff', bgColor: '#202020' } : {}), ...(type === 'barra' ? { v: 0.75, fillColor: '#e04040' } : {}) };
  if (hasPart(type, 'layout')) base.layout = { ...LAYOUT_DEFAULTS, cell: [...LAYOUT_DEFAULTS.cell], ...(type === 'grupo' ? { mode: 'vertical' } : {}) };
  return deepMerge(base, extra);
}
function deepMerge(a, b) {
  for (const [k, v] of Object.entries(b || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) deepMerge(a[k], v);
    else a[k] = v;
  }
  return a;
}
export function normalizeElement(e) {
  const d = defaultElement(e.type);
  const out = { ...d, ...e, anchor: { ...d.anchor, ...(e.anchor || {}) }, style: { ...d.style, ...(e.style || {}) }, anim: { ...d.anim, ...(e.anim || {}) } };
  if (d.text) out.text = { ...d.text, ...(e.text || {}) };
  if (d.button) out.button = { ...d.button, ...(e.button || {}), actions: e.button?.actions || [] };
  if (d.value) out.value = { ...d.value, ...(e.value || {}) };
  if (d.layout) out.layout = { ...d.layout, ...(e.layout || {}) };
  if (d.map) out.map = { ...d.map, ...(e.map || {}) };
  return out;
}
export const UI_DEFAULTS = { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel', preview: '16:9', hideHud: false, menuCam: 'girar' };
export function normalizeUI(u) {
  const out = { ...UI_DEFAULTS, ...(u || {}) };
  out.ref = [...(u?.ref || UI_DEFAULTS.ref)];
  out.elements = (u?.elements || []).filter(e => UI_TYPES[e.type]).map(normalizeElement);
  out.hud = normalizeHud(u?.hud, !!u?.hideHud);
  out.hideHud = false;   // reemplazado por hud.show (partes del HUD integrado)
  return out;
}
export function childrenOf(doc, parent) { return doc.elements.filter(e => (e.parent || null) === (parent || null)); }
export function descendants(doc, id) {
  const out = [], walk = (p) => { for (const c of childrenOf(doc, p)) { out.push(c); walk(c.id); } };
  walk(id); return out;
}

// ======================= plantillas (crean varios elementos de una vez) =======================
const A = (minx, miny, maxx = minx, maxy = miny) => ({ min: [minx, miny], max: [maxx, maxy] });
const T = (value, o = {}) => ({ value, ...o });
function btnEl(label, actions, extra = {}) {
  return defaultElement('boton', deepMerge({ name: 'Botón ' + label, size: [200, 40], text: T(label, { color: '#ffffff', size: 20 }),
    style: { fill: '#1b2a3a', alpha: 0.9, radius: 3, border: 2, borderColor: '#9adfff' },
    button: { normal: '#1b2a3a', hover: '#2e5272', pressed: '#0d1620', press: 0.94, sound: 'click', actions }, anim: { enter: 'derecha', dur: 0.35 } }, extra));
}
export const UI_TEMPLATES = {
  menuPrincipal: {
    label: '🏠 Menú principal', make: (ctx) => {
      const next = ctx?.firstLevel || '';
      const fondo = defaultElement('panel', { name: 'Fondo degradado', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#000000', alpha: 0.55, fill2: '#00000000', gradAngle: 90, radius: 0 } });
      const titulo = defaultElement('texto', { name: 'Título', anchor: A(0, 1), pivot: [0, 1], pos: [40, -40], size: [520, 90], text: T(ctx?.title || 'MI JUEGO', { font: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif', size: 64, align: 'left', color: '#ffe9a8', color2: '#ff7a3a', outline: 2, outlineColor: '#2a0a00', shadow: 4, effect: 'ninguno' }), anim: { enter: 'abajo', dur: 0.6 } });
      const sub = defaultElement('texto', { name: 'Subtítulo', anchor: A(0, 1), pivot: [0, 1], pos: [44, -122], size: [500, 30], text: T('<i>una aventura en los cerros</i>', { size: 18, align: 'left', color: '#cfe8ff', shadow: 2 }), anim: { enter: 'aparecer', dur: 0.8, delay: 0.3 } });
      const col = defaultElement('grupo', { name: 'Botones', anchor: A(0, 0), pivot: [0, 0], pos: [40, 40], size: [220, 160], layout: { mode: 'vertical', gap: 10, pad: 0, align: 'start' } });
      const bJ = btnEl('Jugar', [{ do: next ? 'escena' : 'siguiente', p: { escena: next } }], { parent: col.id, anim: { delay: 0.1 } });
      const bO = btnEl('Opciones', [{ do: 'alternar', p: { elemento: 'Panel opciones' } }], { parent: col.id, anim: { delay: 0.2 } });
      const bS = btnEl('Salir', [{ do: 'salir', p: {} }], { parent: col.id, anim: { delay: 0.3 } });
      const op = defaultElement('panel', { name: 'Panel opciones', show: 'oculto', anchor: A(1, 0.5), pivot: [1, 0.5], pos: [-40, 0], size: [260, 190], style: { fill: '#0d1620', alpha: 0.92, radius: 6, border: 2, borderColor: '#9adfff' }, layout: { mode: 'vertical', gap: 8, pad: 14, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
      const opT = defaultElement('texto', { name: 'Título opciones', parent: op.id, size: [230, 26], text: T('OPCIONES', { size: 20, color: '#9adfff' }) });
      const vol = defaultElement('deslizador', { name: 'Volumen', parent: op.id, size: [230, 22], value: { bind: 'volumen', v: 0.9 } });
      const volT = defaultElement('texto', { name: 'Etiqueta volumen', parent: op.id, size: [230, 18], text: T('Volumen', { size: 14, align: 'left', color: '#cfe8ff' }) });
      const retro = defaultElement('casilla', { name: 'Modo retro', parent: op.id, size: [230, 28], text: T('Modo retro', { color: '#ffffff' }), value: { bind: 'retro' } });
      const fps = defaultElement('casilla', { name: 'Mostrar FPS', parent: op.id, size: [230, 28], text: T('Mostrar FPS', { color: '#ffffff' }), value: { bind: 'fps' } });
      const ver = defaultElement('texto', { name: 'Versión', anchor: A(1, 0), pivot: [1, 0], pos: [-10, 8], size: [260, 20], text: T('{proyecto} · hecho con Nextco Engine', { size: 10, align: 'right', color: '#ffffff99' }) });
      return [fondo, titulo, sub, col, bJ, bO, bS, op, opT, volT, vol, retro, fps, ver];
    },
  },
  pausa: {
    label: '⏸ Menú de pausa', make: () => {
      const velo = defaultElement('panel', { name: 'Pausa · velo', show: 'pausa', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#000000', alpha: 0.5, frost: 4, radius: 0 }, anim: { enter: 'aparecer', dur: 0.2 } });
      const caja = defaultElement('panel', { name: 'Pausa · caja', parent: velo.id, size: [260, 230], style: { fill: '#0d1620', alpha: 0.95, radius: 6, border: 2, borderColor: '#9adfff' }, layout: { mode: 'vertical', gap: 10, pad: 16, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
      const t = defaultElement('texto', { name: 'Pausa · título', parent: caja.id, size: [220, 36], text: T('PAUSA', { size: 30, color: '#9adfff', glow: 6, glowColor: '#3aa0ff' }) });
      return [velo, caja, t,
        btnEl('Continuar', [{ do: 'continuar', p: {} }], { parent: caja.id, anim: { enter: 'ninguna' } }),
        btnEl('Reiniciar', [{ do: 'reiniciar', p: {} }], { parent: caja.id, anim: { enter: 'ninguna' } }),
        btnEl('Menú / salir', [{ do: 'salir', p: {} }], { parent: caja.id, anim: { enter: 'ninguna' } })];
    },
  },
  hudLentes: {
    label: '🕶 HUD de lentes (copia editable)', make: () => {
      const glass = { fill: '#1e5a78', alpha: 0.32, fill2: '#0a1e2d', gradAngle: 135, border: 1, borderColor: '#96e6ff', radius: 2, shadow: 8, shadowColor: '#50c8ff' };
      const gt = (value, o = {}) => T(value, { color: '#dff8ff', glow: 4, glowColor: '#50c8ff', align: 'left', size: 10, ...o });
      const sal = defaultElement('panel', { name: 'Lentes · salud', show: 'jugando', anchor: A(0, 1), pivot: [0, 1], pos: [70, -8], size: [150, 62], style: glass, anim: { enter: 'aparecer', dur: 0.4 } });
      const inf = defaultElement('panel', { name: 'Lentes · reloj', show: 'jugando', anchor: A(1, 1), pivot: [1, 1], pos: [-52, -8], size: [140, 46], style: glass });
      const arm = defaultElement('panel', { name: 'Lentes · arma', show: 'jugando', anchor: A(1, 0.5), pivot: [1, 0.5], pos: [-12, 10], size: [150, 46], style: glass });
      const mira = defaultElement('imagen', { name: 'Lentes · mira', show: 'jugando', size: [16, 16], style: { fill: '#000000', alpha: 0, radius: 8, border: 1, borderColor: '#9adfff' } });
      return [sal,
        defaultElement('texto', { name: 'Lentes · SALUD', parent: sal.id, anchor: A(0, 1), pivot: [0, 1], pos: [8, -8], size: [50, 14], text: gt('SALUD') }),
        defaultElement('texto', { name: 'Lentes · valor salud', parent: sal.id, anchor: A(0, 1), pivot: [0, 1], pos: [54, -2], size: [90, 32], text: gt('{salud}', { size: 30, glow: 6 }) }),
        defaultElement('barra', { name: 'Lentes · barra salud', parent: sal.id, anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 14], size: [-16, 8], value: { bind: 'salud', fillColor: '#7affc8', bgColor: '#00000066' }, style: { border: 1, borderColor: '#96e6ff', alpha: 0 } }),
        defaultElement('barra', { name: 'Lentes · barra estamina', parent: sal.id, anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 6], size: [-16, 4], value: { bind: 'estamina', fillColor: '#9adfff', bgColor: '#00000066' } }),
        inf,
        defaultElement('texto', { name: 'Lentes · hora', parent: inf.id, anchor: A(0, 1, 1, 1), pivot: [0.5, 1], pos: [0, -6], size: [-14, 14], text: gt('{hora} · {clima}', { align: 'right' }) }),
        defaultElement('texto', { name: 'Lentes · objetivos', parent: inf.id, anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 4], size: [-14, 22], text: gt('OBJ <size=20>{enemigos}/{total}</size>', { align: 'right' }) }),
        arm,
        defaultElement('imagen', { name: 'Lentes · ícono arma', parent: arm.id, anchor: A(0, 0.5), pivot: [0, 0.5], pos: [6, 0], size: [34, 34], style: { alpha: 0, imgBind: 'arma' } }),
        defaultElement('texto', { name: 'Lentes · nombre arma', parent: arm.id, anchor: A(0, 0.5, 1, 0.5), pivot: [0, 0.5], pos: [46, 8], size: [-52, 18], text: gt('{arma}', { size: 14 }) }),
        defaultElement('texto', { name: 'Lentes · munición', parent: arm.id, anchor: A(0, 0.5, 1, 0.5), pivot: [0, 0.5], pos: [46, -9], size: [-52, 16], text: gt('{cargador}', { size: 14, color: '#ffd24a' }) }),
        mira,
        defaultElement('imagen', { name: 'Lentes · punto mira', parent: mira.id, size: [3, 3], style: { fill: '#dff8ff', radius: 2 } })];
    },
  },
  hudMundo: {
    label: '🚓 HUD de mundo abierto (dinero, ★, minimapa)', make: () => {
      const big = { font: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif', outline: 2, outlineColor: '#000000', shadow: 3 };
      const mm = defaultElement('minimapa', { name: 'Mundo · minimapa', show: 'jugando', anchor: A(0, 0), pivot: [0, 0], pos: [14, 14], size: [112, 112], map: { range: 110 } });
      const money = defaultElement('texto', { name: 'Mundo · dinero', show: 'jugando', anchor: A(1, 1), pivot: [1, 1], pos: [-62, -10], size: [220, 34], text: T('{dinero}', { ...big, size: 30, align: 'right', color: '#8dff9a', color2: '#2fbf4a' }) });
      const stars = defaultElement('texto', { name: 'Mundo · estrellas', show: 'jugando', anchor: A(1, 1), pivot: [1, 1], pos: [-62, -44], size: [200, 24], text: T('<color=#ffd24a>{estrellas}</color>', { ...big, size: 22, align: 'right', spacing: 2 }) });
      const mis = defaultElement('texto', { name: 'Mundo · misión', show: 'jugando', anchor: A(0.5, 1), pivot: [0.5, 1], pos: [0, -8], size: [300, 40], text: T('{mision}\n<size=80%><color=#ffd24a>{distancia} {tiempoMision}</color></size>', { size: 13, color: '#ffffff', outline: 1, wrap: true }) });
      const vel = defaultElement('texto', { name: 'Mundo · velocidad', show: 'jugando', anchor: A(1, 0), pivot: [1, 0], pos: [-150, 24], size: [140, 30], text: T('{velocidad}', { ...big, size: 26, align: 'right', color: '#ffffff' }) });
      const car = defaultElement('barra', { name: 'Mundo · daño del auto', show: 'jugando', anchor: A(1, 0), pivot: [1, 0], pos: [-150, 14], size: [120, 7], value: { bind: 'vehiculo', fillColor: '#ffb020', bgColor: '#00000066' } });
      return [mm, money, stars, mis, vel, car];
    },
  },
  hud: {
    label: '❤ HUD (salud y munición)', make: () => {
      const box = defaultElement('panel', { name: 'HUD · salud', show: 'jugando', anchor: A(0, 0), pivot: [0, 0], pos: [12, 12], size: [200, 46], style: { fill: '#000000', alpha: 0.45, radius: 4 } });
      const lab = defaultElement('texto', { name: 'HUD · texto salud', parent: box.id, anchor: A(0, 1, 1, 1), pivot: [0.5, 1], pos: [0, -2], size: [-12, 20], text: T('SALUD <b>{salud}</b>', { size: 16, align: 'left', color: '#ffffff' }) });
      const bar = defaultElement('barra', { name: 'HUD · barra salud', parent: box.id, anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 6], size: [-12, 12], value: { bind: 'salud', fillColor: '#e04848', bgColor: '#2a0c0c' } });
      const am = defaultElement('texto', { name: 'HUD · munición', show: 'jugando', anchor: A(1, 0), pivot: [1, 0], pos: [-12, 12], size: [200, 40], text: T('{municion}', { size: 32, align: 'right', color: '#ffe9a8', outline: 2 }) });
      const ki = defaultElement('texto', { name: 'HUD · enemigos', show: 'jugando', anchor: A(1, 1), pivot: [1, 1], pos: [-12, -10], size: [200, 24], text: T('<color=#ff7a7a>☠</color> {enemigos}/{total}', { size: 16, align: 'right' }) });
      return [box, lab, bar, am, ki];
    },
  },
  muerte: {
    label: '☠ Pantalla de muerte', make: () => {
      const v = defaultElement('panel', { name: 'Muerte · velo', show: 'muerto', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#3a0000', alpha: 0.6, radius: 0 }, layout: { mode: 'vertical', gap: 14, pad: 0, align: 'center' }, anim: { enter: 'aparecer', dur: 1 } });
      return [v,
        defaultElement('texto', { name: 'Muerte · título', parent: v.id, size: [500, 70], text: T('HAS MUERTO', { size: 56, color: '#ff4040', outline: 2, shadow: 4, effect: 'temblor', font: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif' }) }),
        btnEl('Reintentar', [{ do: 'reiniciar', p: {} }], { parent: v.id, anim: { enter: 'arriba', delay: 0.8 } })];
    },
  },
  victoria: {
    label: '🏆 Pantalla de victoria', make: () => {
      const v = defaultElement('panel', { name: 'Victoria · velo', show: 'victoria', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#000000', alpha: 0.5, radius: 0 }, layout: { mode: 'vertical', gap: 14, pad: 0, align: 'center' }, anim: { enter: 'aparecer', dur: 0.6 } });
      return [v,
        defaultElement('texto', { name: 'Victoria · título', parent: v.id, size: [520, 70], text: T('¡NIVEL COMPLETADO!', { size: 44, color: '#fff2a0', color2: '#ffb020', outline: 2, effect: 'onda' }) }),
        defaultElement('texto', { name: 'Victoria · datos', parent: v.id, size: [400, 24], text: T('Tiempo {tiempo} · enemigos {enemigos}/{total}', { size: 16 }) }),
        btnEl('Siguiente nivel', [{ do: 'siguiente', p: {} }], { parent: v.id, anim: { enter: 'arriba', delay: 0.5 } })];
    },
  },
  dialogo: {
    label: '💬 Caja de diálogo', make: () => {
      const box = defaultElement('panel', { name: 'Diálogo', show: 'oculto', anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 12], size: [-40, 90], style: { fill: '#000000', alpha: 0.75, radius: 6, border: 2, borderColor: '#ffffff' }, anim: { enter: 'arriba', dur: 0.3 } });
      return [box,
        defaultElement('texto', { name: 'Diálogo · nombre', parent: box.id, anchor: A(0, 1), pivot: [0, 0.5], pos: [16, 0], size: [200, 24], style: { alpha: 1, fill: '#9adfff', radius: 3 }, text: T('Vecina', { size: 14, color: '#000000' }) }),
        defaultElement('texto', { name: 'Diálogo · texto', parent: box.id, anchor: A(0, 0, 1, 1), size: [-32, -26], pos: [0, -4], text: T('¡Oiga joven! La basura se saca los <b>martes</b>, no los <color=#ff7a7a>domingos</color>.', { size: 16, align: 'left', valign: 'top', typewriter: 30 }) })];
    },
  },
  carga: {
    label: '⏳ Pantalla de carga', make: () => {
      const v = defaultElement('panel', { name: 'Carga · fondo', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#000000', alpha: 1, radius: 0 } });
      return [v,
        defaultElement('texto', { name: 'Carga · texto', parent: v.id, anchor: A(1, 0), pivot: [1, 0], pos: [-20, 20], size: [260, 30], text: T('<pulse>CARGANDO…</pulse>', { size: 20, align: 'right', color: '#9adfff' }) }),
        defaultElement('imagen', { name: 'Carga · ícono', parent: v.id, anchor: A(0.5, 0.5), size: [40, 40], style: { fill: '#9adfff', radius: 20, border: 4, borderColor: '#ffffff' }, anim: { loop: 'girar', speed: 1 } })];
    },
  },
};
