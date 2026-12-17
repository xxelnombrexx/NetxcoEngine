// Lienzos UI de la demo: menú principal, HUD del nivel, pausa y victoria.
// Son los mismos elementos que se editan en el espacio "Lienzo UI".
import { defaultElement, uiId } from '../../js/ui/model.js';

const A = (x0, y0, x1 = x0, y1 = y0) => ({ min: [x0, y0], max: [x1, y1] });
const T = (value, o = {}) => ({ value, ...o });
const SERIF = 'Georgia, serif';
const TINTA = '#f4ead6', ROJO = '#c43a2c', ORO = '#e8c86a';

/** menú principal: título vertical en kanji, como el cartel de un santuario */
export function menuUI(ctx = {}) {
  const el = [];
  const velo = defaultElement('panel', { name: 'Velo', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#120d0b', alpha: 0.55, fill2: '#2a1410', gradAngle: 90, radius: 0 } });
  const tablilla = defaultElement('panel', { name: 'Tablilla', anchor: A(0.5, 0.5), pos: [-186, 6], size: [118, 250], style: { fill: '#3a241a', alpha: 0.96, radius: 4, border: 3, borderColor: ORO, shadow: 10, shadowColor: '#000000' }, anim: { enter: 'abajo', dur: 0.7 } });
  const kanji = defaultElement('texto', { name: 'Título kanji', parent: tablilla.id, size: [100, 220],
    text: T('神<br>楽<br>山', { font: SERIF, size: 54, color: TINTA, lineH: 1.05, shadow: 3, shadowColor: '#000000' }) });
  const titulo = defaultElement('texto', { name: 'Título', anchor: A(0.5, 0.5), pivot: [0, 0.5], pos: [-98, 58], size: [430, 76],
    text: T('KAGURA', { font: 'Impact, Haettenschweiler, "Arial Narrow Bold", sans-serif', size: 62, align: 'left', color: TINTA, color2: ORO, outline: 2, outlineColor: '#2a0a06', shadow: 5 }), anim: { enter: 'derecha', dur: 0.6 } });
  const sub = defaultElement('texto', { name: 'Subtítulo', anchor: A(0.5, 0.5), pivot: [0, 0.5], pos: [-94, 14], size: [430, 30],
    text: T('<i>el camino del monte</i> · demo de Nextco Engine', { font: SERIF, size: 17, align: 'left', color: '#e9d9bd', shadow: 2 }), anim: { enter: 'aparecer', dur: 0.9, delay: 0.3 } });
  const col = defaultElement('grupo', { name: 'Botones', anchor: A(0.5, 0.5), pivot: [0, 1], pos: [-94, -14], size: [220, 150], layout: { mode: 'vertical', gap: 9, pad: 0, align: 'start' } });
  const btn = (txt, acciones, delay) => defaultElement('boton', { name: txt, parent: col.id, size: [210, 42],
    style: { fill: '#f2e6cf', radius: 3, border: 2, borderColor: '#2a1a12', block: true, shadow: 3 },
    text: T(txt, { font: SERIF, size: 20, color: '#2a1a12' }), button: { normal: '#f2e6cf', hover: '#ffd9a0', pressed: '#c9a97a', press: 0.96, sound: 'interruptor', actions: acciones },
    anim: { enter: 'izquierda', dur: 0.35, delay } });
  const jugar = btn('Comenzar el ascenso', [{ do: ctx.nivel ? 'escena' : 'siguiente', p: { escena: ctx.nivel || '' } }], 0.15);
  const comoJugar = btn('Cómo se juega', [{ do: 'alternar', p: { elemento: 'Panel de ayuda' } }], 0.25);
  const salir = btn('Salir', [{ do: 'salir', p: {} }], 0.35);
  // panel de ayuda (se abre y cierra con el botón)
  const ayuda = defaultElement('panel', { name: 'Panel de ayuda', show: 'oculto', anchor: A(1, 0.5), pivot: [1, 0.5], pos: [-34, 0], size: [252, 210],
    style: { fill: '#1a120e', alpha: 0.94, radius: 4, border: 2, borderColor: ORO }, layout: { mode: 'vertical', gap: 6, pad: 14, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
  const ayudaT = defaultElement('texto', { name: 'Ayuda título', parent: ayuda.id, size: [220, 24], text: T('CÓMO SE JUEGA', { font: SERIF, size: 18, color: ORO }) });
  const ayudaC = defaultElement('texto', { name: 'Ayuda cuerpo', parent: ayuda.id, size: [220, 150],
    text: T('Celular: palanca para caminar, arrastra para mirar, botón ⚔ para atacar.<br><br>Teclado: WASD, ratón para mirar, clic para atacar, E para usar.<br><br>Junta <color=#e8c86a>3 omamori</color> y entra al santuario.', { font: SERIF, size: 13, align: 'left', valign: 'top', color: '#e9d9bd', lineH: 1.35 }) });
  const pie = defaultElement('texto', { name: 'Pie', anchor: A(0.5, 0), pivot: [0.5, 0], pos: [0, 10], size: [520, 20],
    text: T('{proyecto} · hecho en el celular con Nextco Engine', { size: 11, color: '#ffffff88' }) });
  el.push(velo, tablilla, kanji, titulo, sub, col, jugar, comoJugar, salir, ayuda, ayudaT, ayudaC, pie);
  return { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel', menuCam: 'paneo', elements: el,
    hud: { show: { salud: false, info: false, arma: false, efectos: false, notas: false, mira: false, ar: false, borde: false, guantes: false, controles: false } } };
}

/** HUD del nivel: contador de omamori + pausa + victoria */
export function nivelUI() {
  const el = [];
  // contador de amuletos, arriba al centro
  const marco = defaultElement('panel', { name: 'Marco de objetivo', show: 'jugando', anchor: A(0.5, 1), pivot: [0.5, 1], pos: [0, -8], size: [186, 42],
    style: { fill: '#1a120e', alpha: 0.72, radius: 3, border: 2, borderColor: '#c9a559', shadow: 6, shadowColor: '#000000' }, anim: { enter: 'abajo', dur: 0.5 } });
  const etiqueta = defaultElement('texto', { name: 'Objetivo kanji', parent: marco.id, anchor: A(0, 0.5), pivot: [0, 0.5], pos: [10, 0], size: [46, 30],
    text: T('御守', { font: SERIF, size: 21, align: 'left', color: ROJO === '#c43a2c' ? '#ffb4a2' : TINTA, shadow: 2 }) });
  const cuenta = defaultElement('texto', { name: 'Objetivo cuenta', parent: marco.id, anchor: A(1, 0.5), pivot: [1, 0.5], pos: [-12, 0], size: [118, 32],
    text: T('{var:omamori} <size=70%>de</size> 3', { font: SERIF, size: 23, align: 'right', color: TINTA, glow: 5, glowColor: '#ffbb55' }) });
  // barra de avance del mismo objetivo
  const barra = defaultElement('barra', { name: 'Barra de omamori', parent: marco.id, anchor: A(0, 0, 1, 0), pivot: [0.5, 0], pos: [0, 4], size: [-18, 5],
    value: { bind: 'var:', varName: 'omamori', min: 0, max: 3, fillColor: '#e8c86a', bgColor: '#00000066' } });
  el.push(marco, etiqueta, cuenta, barra);
  // pausa
  const velo = defaultElement('panel', { name: 'Pausa · velo', show: 'pausa', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#000000', alpha: 0.55, frost: 4, radius: 0 }, anim: { enter: 'aparecer', dur: 0.2 } });
  const caja = defaultElement('panel', { name: 'Pausa · caja', parent: velo.id, size: [250, 216], style: { fill: '#1a120e', alpha: 0.96, radius: 4, border: 2, borderColor: '#c9a559' }, layout: { mode: 'vertical', gap: 9, pad: 15, align: 'stretch' }, anim: { enter: 'zoom', dur: 0.25 } });
  const tit = defaultElement('texto', { name: 'Pausa · título', parent: caja.id, size: [210, 34], text: T('休 · PAUSA', { font: SERIF, size: 25, color: '#e8c86a' }) });
  const pb = (txt, acciones) => defaultElement('boton', { name: 'Pausa · ' + txt, parent: caja.id, size: [210, 40],
    style: { fill: '#f2e6cf', radius: 3, border: 2, borderColor: '#2a1a12', block: true },
    text: T(txt, { font: SERIF, size: 18, color: '#2a1a12' }), button: { normal: '#f2e6cf', hover: '#ffd9a0', pressed: '#c9a97a', press: 0.96, sound: 'interruptor', actions: acciones } });
  el.push(velo, caja, tit, pb('Seguir', [{ do: 'continuar', p: {} }]), pb('Reiniciar', [{ do: 'reiniciar', p: {} }]), pb('Volver al menú', [{ do: 'salir', p: {} }]));
  // victoria
  const vVelo = defaultElement('panel', { name: 'Victoria · velo', show: 'victoria', anchor: A(0, 0, 1, 1), size: [0, 0], style: { fill: '#2a1008', alpha: 0.6, fill2: '#000000', gradAngle: 90, radius: 0 }, anim: { enter: 'aparecer', dur: 0.5 } });
  const vT = defaultElement('texto', { name: 'Victoria · kanji', parent: vVelo.id, anchor: A(0.5, 0.5), pos: [0, 34], size: [420, 80],
    text: T('祭', { font: SERIF, size: 68, color: '#ffd9a0', glow: 12, glowColor: '#ff8a3a' }), anim: { enter: 'zoom', dur: 0.6 } });
  const vS = defaultElement('texto', { name: 'Victoria · texto', parent: vVelo.id, anchor: A(0.5, 0.5), pos: [0, -28], size: [460, 70],
    text: T('El santuario vuelve a estar en calma.<br><size=70%>Gracias por jugar esta demo de Nextco Engine.</size>', { font: SERIF, size: 23, color: TINTA, lineH: 1.4 }), anim: { enter: 'aparecer', dur: 0.8, delay: 0.4 } });
  el.push(vVelo, vT, vS);
  return { ref: [640, 360], match: 1, mode: 'escalar', pixel: false, font: 'NextcoPixel', elements: el,
    hud: { color: '#ffe2bd', glow: '#ff9a3a', bar: '#e8c86a', mira: 'cruz', miraColor: '#ffd9a0', scale: 1, opacity: 1, tilt: 1, controls: 1 } };
}
