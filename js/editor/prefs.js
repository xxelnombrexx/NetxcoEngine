// Ajustes de la interfaz del editor (⚙ en la barra de arriba).
// Se guardan en el dispositivo (no en el proyecto): cada persona deja Nextco a su gusto.
import { h } from './dom.js';
import { mando } from '../core/gamepad.js';
import { iconoPad, leyenda, COMANDOS } from '../ui/padui.js';

const KEY = 'nextco_prefs';
export const WS_ALL = ['escena', 'malla', 'uv', 'pintura', 'material', 'lienzo', 'dibujo', 'mapas', 'logica', 'animacion', 'render', 'jugar'];
export const PREF_DEFAULTS = {
  theme: 'claro', scale: 100, icons: 'grande', font: 'clasica', accent: '#000000', floatOpacity: 95, labels: true, anim: true,
  wsPos: 'abajo', panelW: 100, portraitBottom: true, statusBar: true, statusStats: true, ctxBar: true,
  wsOrder: [...WS_ALL], wsHidden: [],
  pinch: 1, rotate: 1, pan: 1, invert: false, kbm: 'auto', edgeSwipe: true,
  fov: 60, grid: true, gridOpacity: 55, gizmo: true,
  res: 100, maxFps: 0,
};
const ACCENTS = ['#000000', '#333399', '#0b3d5c', '#2b6e3a', '#b3541e', '#8a2a5a'];

function load() {
  try { const p = JSON.parse(localStorage.getItem(KEY)) || {}; const o = { ...PREF_DEFAULTS, ...p };
    const ord = (o.wsOrder || []).filter(k => WS_ALL.includes(k));
    for (const k of WS_ALL) if (!ord.includes(k)) { const prev = WS_ALL[WS_ALL.indexOf(k) - 1], at = ord.indexOf(prev); ord.splice(at < 0 ? ord.length : at + 1, 0, k); }   // espacios nuevos, en su lugar
    o.wsOrder = ord; return o; } catch { return { ...PREF_DEFAULTS, wsOrder: [...WS_ALL] }; }
}
export const prefs = load();
window.nxPrefs = prefs;
export function savePrefs() { try { localStorage.setItem(KEY, JSON.stringify(prefs)); } catch {} }
export const uiZoom = () => (parseFloat(document.documentElement.style.zoom) || 1);

/** aplica todo lo que no depende de la app (tema, escala, letra…) */
export function applyPrefs(app) {
  const b = document.body, r = document.documentElement;
  for (const t of ['oscuro', 'contraste']) b.classList.toggle('theme-' + t, prefs.theme === t);
  b.classList.toggle('font-moderna', prefs.font === 'moderna'); b.classList.toggle('font-mono', prefs.font === 'mono');
  b.classList.toggle('ws-nolabels', !prefs.labels); b.classList.toggle('ws-noanim', !prefs.anim);
  b.classList.toggle('ws-top', prefs.wsPos === 'arriba');
  b.dataset.icons = prefs.icons;
  r.style.zoom = prefs.scale === 100 ? '' : String(prefs.scale / 100);
  r.style.setProperty('--acc2', prefs.accent);
  r.style.setProperty('--floatop', String(prefs.floatOpacity / 100));
  const barH = prefs.icons === 'chico' ? 40 : prefs.icons === 'medio' ? 48 : 56, sbH = prefs.statusBar ? 22 : 0;
  b.classList.toggle('sb-off', !prefs.statusBar);
  r.style.setProperty('--wsbh', barH + 'px'); r.style.setProperty('--sbh', sbH + 'px');
  r.style.setProperty('--wsb', (prefs.wsPos === 'arriba' ? sbH : barH + sbH) + 'px');
  r.style.setProperty('--wst', prefs.wsPos === 'arriba' ? barH + 'px' : '0px');
  if (!app) return;
  // entrada y vista 3D
  const o = app.editor?.orbit;
  if (o) { o.zoomSpeed = prefs.pinch; o.rotateSpeed = prefs.rotate * (prefs.invert ? -1 : 1); o.panSpeed = prefs.pan; }
  const cam = app.engine?.camera;
  if (cam && !app.playing && Math.abs(cam.fov - prefs.fov) > 0.01) { cam.fov = prefs.fov; cam.updateProjectionMatrix(); }
  if (app.editor?.grid) { app.editor.grid.visible = prefs.grid; app.editor.grid.material.opacity = prefs.gridOpacity / 100; }
  if (app.view?.el) app.view.el.classList.toggle('vg-off', !prefs.gizmo);
  if (prefs.kbm !== 'auto' && app.worldEd) { const on = prefs.kbm === 'si'; app.worldEd.kbm = on; document.body.classList.toggle('kbm', on); try { localStorage.setItem('nextco_kbm', on ? '1' : '0'); } catch {} }
  app.engine?.resize?.();
  app.ui?.layout?.();
  app.ui?.ws?.renderBar();
}

/** límite de cuadros por segundo (0 = sin límite) */
export function frameGate(engine) {
  const tick = engine.tick.bind(engine); let last = 0;
  engine.tick = (t) => {
    const fps = prefs.maxFps; if (fps > 0 && t - last < 1000 / fps - 2) return;
    last = t; tick(t);
  };
}

// ---------------- ventana de ajustes ----------------
const CATS = [['apariencia', 'Apariencia'], ['paneles', 'Paneles y barras'], ['espacios', 'Espacios de trabajo'], ['entrada', 'Gestos y entrada'], ['mando', 'Mando'], ['vista', 'Vista 3D'], ['rendimiento', 'Rendimiento'], ['atajos', 'Atajos de teclado']];
export const WS_INFO = {
  escena: { label: 'Escena', d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5' },
  malla: { label: 'Malla', d: 'M4 18L12 4l8 14z M8 11h8 M12 4v14 M4 18l8-7 8 7' },
  uv: { label: 'UV', d: 'M4 4h16v16H4z M4 12h16 M12 4v16' },
  pintura: { label: 'Texturas', d: 'M15 4l5 5-8 8H7v-5z M4 20h7' },
  material: { label: 'Material', d: 'M12 3a9 9 0 1 0 0.01 0z M7.5 9.5a5 5 0 0 1 4-3.5 M3 12h4 M17 12h4 M12 17v4' },
  lienzo: { label: 'Lienzo UI', d: 'M3 5h18v14H3z M7 9h6 M7 13h10' },
  dibujo: { label: 'Lienzo 2D', d: 'M4 20c3 0 4-1.5 4-3.5S9.5 13 11 13s2.5 1.2 2.5 2.5S12 20 4 20z M12.5 13.5L20 4 M18 3l3 3' },
  mapas: { label: 'Mapas', d: 'M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z M9 4v14 M15 6v14' },
  logica: { label: 'Lógica', d: 'M3 5h7v5H3z M14 14h7v5h-7z M10 7.5h2a2 2 0 0 1 2 2v5a2 2 0 0 0 2 2' },
  animacion: { label: 'Animación', d: 'M4 6h16v12H4z M4 9h16 M4 15h16 M8 6v3 M12 6v3 M16 6v3 M8 15v3 M12 15v3 M16 15v3 M10 11l4 1.5-4 1.5z' },
  render: { label: 'Render', d: 'M3 8h4l2-3h6l2 3h4v11H3z M12 10a3.5 3.5 0 1 0 0.01 0z' },
  jugar: { label: 'Jugar', d: 'M7 4l13 8-13 8z' },
};
export const icon = (d, s = 22) => { const ns = 'http://www.w3.org/2000/svg', sv = document.createElementNS(ns, 'svg'); sv.setAttribute('viewBox', '0 0 24 24'); sv.setAttribute('width', s); sv.setAttribute('height', s); sv.setAttribute('aria-hidden', 'true'); sv.setAttribute('fill', 'none'); sv.setAttribute('stroke', 'currentColor'); sv.setAttribute('stroke-width', '1.8'); sv.setAttribute('stroke-linecap', 'round'); sv.setAttribute('stroke-linejoin', 'round'); const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); sv.append(p); return sv; };

const SHORTCUTS = [
  ['Editor', [['W / E / R', 'Mover, rotar, escalar'], ['F', 'Enfocar'], ['Ctrl+Z / Ctrl+Y', 'Deshacer / rehacer'], ['Supr', 'Eliminar'], ['Ctrl+D', 'Duplicar'], ['Ctrl+R', 'Jugar'], ['Tab', 'Entrar / salir del editor de malla'], ['F1 … F9', 'Cambiar de espacio de trabajo'], ['Mayús+Z', 'Modo de vista: Sólido, Material, Render']]],
  ['Nodos de material', [['Arrastrar salida → entrada', 'Unir'], ['Arrastrar una entrada unida', 'Soltar o mover la unión'], ['Mayús+A', 'Agregar nodo'], ['Supr / X', 'Borrar nodo'], ['F', 'Encuadrar']]],
  ['Malla', [['1 / 2 / 3', 'Vértices, aristas, caras'], ['G / R / S', 'Mover, rotar, escalar (X Y Z para el eje)'], ['E', 'Extruir'], ['Ctrl+R', 'Corte en bucle'], ['Ctrl+B', 'Bisel'], ['K', 'Cuchillo'], ['U', 'Menú UV'], ['Ctrl+E', 'Marcar costura']]],
  ['Editor UV', [['A', 'Elegir todo'], ['L', 'Isla bajo el ratón'], ['G / R / S', 'Mover, rotar, escalar'], ['P / Alt+P', 'Fijar / soltar'], ['V', 'Coser'], ['Y', 'Separar'], ['U', 'Menú UV']]],
  ['Pintura y esculpido', [['F', 'Radio del pincel'], ['Mayús+F', 'Fuerza u opacidad'], ['[ ]', 'Radio'], ['Ctrl+Z', 'Deshacer trazo']]],
  ['Lógica con cables', [['Arrastrar desde ●', 'Unir bloques'], ['Soltar en el vacío', 'Crear el bloque siguiente'], ['Tocar un cable dos veces', 'Quitarlo'], ['Mayús+A', 'Agregar bloque'], ['Mayús+D', 'Duplicar'], ['Supr / X', 'Borrar'], ['F', 'Encuadrar']]],
  ['Editor de texturas', [['B', 'Pincel'], ['E', 'Borrador'], ['S', 'Difuminar'], ['C', 'Estampar (clonar)'], ['Ctrl/Alt+clic', 'Origen del estampado'], ['G', 'Rellenar'], ['I', 'Gotero'], ['H o Espacio', 'Mover la vista'], ['X', 'Cambiar color'], ['1-0', 'Opacidad'], ['F', 'Encuadrar']]],
];

export class PrefsWindow {
  constructor(app) { this.app = app; this.cat = 'apariencia'; }
  open(cat) {
    if (cat) this.cat = cat;
    if (!this.el) {
      this.el = h('div', { id: 'prefs', class: 'hidden' });
      document.getElementById('editor-ui').append(this.el);
    }
    this.el.classList.remove('hidden'); this.render();
  }
  close() { this.el?.classList.add('hidden'); }
  set(k, v, re = false) { prefs[k] = v; savePrefs(); applyPrefs(this.app); if (re) this.render(); }
  render() {
    const P = prefs, S = (k, v) => this.set(k, v, true);
    const seg = (k, opts) => h('span', { class: 'pf-seg' }, ...opts.map(([v, l]) => h('button', { class: P[k] === v ? 'on' : '', onclick: () => S(k, v) }, l)));
    const slider = (k, min, max, step, fmt) => { const out = h('span', { class: 'pf-val' }, fmt(P[k])); return h('span', { class: 'pf-sl' }, h('input', { type: 'range', min, max, step, value: P[k], oninput: (e) => { out.textContent = fmt(+e.target.value); if (k !== 'scale') this.set(k, +e.target.value); }, onchange: (e) => this.set(k, +e.target.value) }), out); };
    const check = (k, label) => h('label', { class: 'pf-chk' }, h('input', { type: 'checkbox', checked: P[k], onchange: (e) => this.set(k, e.target.checked) }), label);
    const row = (label, ctrl, hint) => [h('span', { class: 'pf-l' }, label), h('span', { class: 'pf-c' }, ctrl, hint ? h('small', {}, hint) : null)];
    let rows = [];
    switch (this.cat) {
      case 'apariencia': rows = [
        row('Tema', seg('theme', [['claro', 'Claro'], ['oscuro', 'Oscuro'], ['contraste', 'Alto contraste']])),
        row('Escala de la interfaz', slider('scale', 80, 140, 5, v => v + ' %'), 'Se aplica al soltar'),
        row('Tamaño de íconos', seg('icons', [['chico', 'Chico'], ['medio', 'Medio'], ['grande', 'Grande']])),
        row('Letra', seg('font', [['clasica', 'Clásica'], ['moderna', 'Moderna'], ['mono', 'Monoespaciada']])),
        row('Color de acento', h('span', { class: 'pf-acc' }, ...ACCENTS.map(c => h('button', { class: P.accent === c ? 'on' : '', style: `background:${c}`, 'aria-label': 'Acento ' + c, onclick: () => S('accent', c) })), h('input', { type: 'color', value: P.accent, onchange: (e) => S('accent', e.target.value) }))),
        row('Opacidad de paneles flotantes', slider('floatOpacity', 50, 100, 5, v => v + ' %')),
        row('Etiquetas', check('labels', 'Mostrar nombres bajo los íconos')),
        row('Animaciones', check('anim', 'Transiciones al cambiar de espacio')),
      ]; break;
      case 'paneles': rows = [
        row('Barra de espacios', seg('wsPos', [['abajo', 'Abajo'], ['arriba', 'Arriba']])),
        row('Barra de estado', check('statusBar', 'Mostrar abajo del todo las teclas, botones y gestos de la herramienta actual')),
        row('Barra contextual', check('ctxBar', 'Íconos flotantes bajo la vista 3D que cambian según el objeto elegido')),
        row('Datos en la barra de estado', check('statusStats', 'Rendimiento, memoria y elementos (tócalos para abrir el monitor)')),
        row('Paneles', h('span', { class: 'pf-btns' },
          h('button', { onclick: () => { this.app.ui.dockTo('left', 'left'); this.app.ui.dockTo('right', 'right'); } }, 'Jerarquía izq. · Inspector der.'),
          h('button', { onclick: () => { this.app.ui.dockTo('left', 'right'); this.app.ui.dockTo('right', 'left'); } }, 'Invertir lados'),
          h('button', { onclick: () => { this.app.ui.dockTo('left', 'right'); this.app.ui.dockTo('right', 'right'); } }, 'Ambos a la derecha (pestañas)')), 'También puedes arrastrar cada panel por su título'),
        row('Ancho de paneles', h('span', { class: 'pf-btns' }, h('button', { onclick: () => this.app.ui.resetLayout() }, 'Restablecer anchos'))),
        row('Celular en vertical', check('portraitBottom', 'Los paneles salen como cajones para no tapar la vista')),
        row('Distribuciones', h('span', { class: 'pf-btns' }, h('button', { onclick: () => { this.app.ui.ws?.resetLayouts(); } }, 'Olvidar la distribución de cada espacio')), 'Cada espacio recuerda qué paneles abriste y dónde'),
        row('Mis distribuciones', h('div', { class: 'pf-list' },
          ...(this.app.ui.ws?.named || []).map(n => h('div', { class: 'pf-li' }, h('span', {}, n.name),
            h('button', { onclick: () => this.app.ui.ws.applyNamed(n.name) }, 'Usar'),
            h('button', { 'aria-label': 'Borrar ' + n.name, onclick: () => { if (confirm(`¿Borrar la distribución "${n.name}"?`)) { this.app.ui.ws.deleteNamed(n.name); this.render(); } } }, '🗑'))),
          h('span', { class: 'pf-btns' }, h('button', { onclick: () => { const n = prompt('Nombre de la distribución (por ejemplo "Mi escena")', 'Mi escena'); if (n?.trim()) { this.app.ui.ws?.saveNamed(n.trim()); this.render(); } } }, '＋ Guardar la actual'))),
          'Guarda dónde están los paneles, su ancho y cuáles están abiertos; también desde Ventana › Distribuciones'),
      ]; break;
      case 'espacios': rows = [
        row('Orden y visibilidad', h('div', { class: 'pf-list' }, ...P.wsOrder.map((k, i) => h('div', { class: 'pf-li' },
          icon(WS_INFO[k].d, 18), h('span', {}, WS_INFO[k].label),
          h('label', { class: 'pf-chk' }, h('input', { type: 'checkbox', checked: !P.wsHidden.includes(k), disabled: k === 'escena' || null, onchange: (e) => { P.wsHidden = e.target.checked ? P.wsHidden.filter(x => x !== k) : [...P.wsHidden, k]; S('wsHidden', P.wsHidden); } }), 'visible'),
          h('button', { disabled: !i || null, 'aria-label': 'Subir', onclick: () => { const o = [...P.wsOrder]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; S('wsOrder', o); } }, '↑'),
          h('button', { disabled: i === P.wsOrder.length - 1 || null, 'aria-label': 'Bajar', onclick: () => { const o = [...P.wsOrder]; [o[i + 1], o[i]] = [o[i], o[i + 1]]; S('wsOrder', o); } }, '↓'))))),
        row('Restablecer', h('span', { class: 'pf-btns' }, h('button', { onclick: () => { P.wsHidden = []; S('wsOrder', [...WS_ALL]); } }, 'Orden original'))),
      ]; break;
      case 'entrada': rows = [
        row('Velocidad de zoom (pellizco)', slider('pinch', 0.3, 3, 0.1, v => v.toFixed(1) + '×')),
        row('Velocidad de giro', slider('rotate', 0.3, 3, 0.1, v => v.toFixed(1) + '×')),
        row('Velocidad de desplazamiento', slider('pan', 0.3, 3, 0.1, v => v.toFixed(1) + '×')),
        row('Giro', check('invert', 'Invertir la órbita')),
        row('Teclado y ratón', seg('kbm', [['auto', 'Detectar'], ['si', 'Siempre'], ['no', 'Nunca']]), 'Muestra la barra de atajos en el editor de malla'),
        row('Gestos de borde', check('edgeSwipe', 'Deslizar desde el borde abre los paneles')),
      ]; break;
      case 'mando': {
        const M = mando.prefs, SM = (k, v) => { mando.ponerPref(k, v); this.render(); };
        const segM = (k, opts) => h('span', { class: 'pf-seg' }, ...opts.map(([v, l]) => h('button', { class: M[k] === v ? 'on' : '', onclick: () => SM(k, v) }, l)));
        const ej = h('span', { class: 'pf-padej' }, ...['sur', 'este', 'oeste', 'norte', 'l1', 'r2', 'start', 'panel'].map(n => iconoPad(n)));
        rows = [
          row('Estado', h('span', {}, mando.conectado ? '🎮 Conectado: ' + mando.id.slice(0, 48) : 'Sin mando. Conéctalo y aprieta cualquier botón.')),
          row('Íconos', segM('iconos', [['auto', 'Según el mando'], ['simbolos', 'Símbolos'], ['letras', 'Letras']]), 'Cómo se dibujan los botones en la barra de estado y en el juego'),
          row('Vista previa', ej),
          row('Sensibilidad', h('span', { class: 'pf-sl' }, h('input', { type: 'range', min: 0.4, max: 2.5, step: 0.1, value: M.sens, oninput: (e) => { mando.prefs.sens = +e.target.value; e.target.nextSibling.textContent = (+e.target.value).toFixed(1) + '×'; }, onchange: (e) => SM('sens', +e.target.value) }), h('span', { class: 'pf-val' }, (+M.sens).toFixed(1) + '×'))),
          row('Zona muerta', h('span', { class: 'pf-sl' }, h('input', { type: 'range', min: 0.05, max: 0.4, step: 0.01, value: M.zona, oninput: (e) => { mando.prefs.zona = +e.target.value; e.target.nextSibling.textContent = Math.round(e.target.value * 100) + ' %'; }, onchange: (e) => SM('zona', +e.target.value) }), h('span', { class: 'pf-val' }, Math.round(M.zona * 100) + ' %')), 'Súbela si la cámara se mueve sola'),
          row('Palanca derecha', h('label', { class: 'pf-chk' }, h('input', { type: 'checkbox', checked: M.invertirY, onchange: (e) => SM('invertirY', e.target.checked) }), 'Invertir arriba y abajo')),
          row('Panel táctil', segM('panelVista', [[false, 'Mueve el puntero'], [true, 'Mueve la vista']]), 'En Vista (Escena, Malla, Animación, Render): un dedo gira, dos dedos desplazan, tocar elige. También en el panel de Malla.'),
          row('Vibración', h('label', { class: 'pf-chk' }, h('input', { type: 'checkbox', checked: M.vibrar, onchange: (e) => { SM('vibrar', e.target.checked); if (e.target.checked) mando.vibrar(0.5, 0.5, 150); } }), 'Al recibir daño, disparar o cambiar de arma')),
          ...COMANDOS.map(([t, pares]) => row(t, h('span', { class: 'pf-padcmd' }, leyenda(pares)))),
          row('', h('small', {}, 'La barra de estado muestra siempre qué hace cada botón; al mantener L1, R1 o △ cambia a esos comandos.')),
        ]; break;
      }
      case 'vista': rows = [
        row('Campo de visión', slider('fov', 35, 100, 1, v => v + '°')),
        row('Cuadrícula', check('grid', 'Mostrar la cuadrícula del suelo')),
        row('Intensidad de la cuadrícula', slider('gridOpacity', 10, 100, 5, v => v + ' %')),
        row('Orientador de vistas', check('gizmo', 'Mostrar el orientador (cubo XYZ)')),
      ]; break;
      case 'rendimiento': rows = [
        row('Resolución de la vista', slider('res', 40, 100, 5, v => v + ' %'), 'Menos resolución = más fluido en celulares de gama baja'),
        row('Cuadros por segundo', seg('maxFps', [[30, '30'], [45, '45'], [60, '60'], [0, 'Sin límite']]), 'Limitar ahorra batería'),
      ]; break;
      case 'atajos': rows = SHORTCUTS.flatMap(([t, list]) => [h('b', { class: 'pf-h' }, t), h('span'), ...list.flatMap(([k, d]) => [h('kbd', {}, k), h('span', {}, d)])]); break;
    }
    const ex = async () => {
      const data = { nextco: 'ajustes', prefs, layout: JSON.parse(localStorage.getItem('nextco_layout') || '{}') };
      const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
      const { deliver } = await import('../core/deliver.js'); deliver(blob, 'nextco-ajustes.json', { app: this.app });
    };
    const im = () => { const inp = h('input', { type: 'file', accept: '.json,application/json' }); inp.onchange = async () => {
      try { const d = JSON.parse(await inp.files[0].text()); if (d.nextco !== 'ajustes') throw 0; Object.assign(prefs, PREF_DEFAULTS, d.prefs); savePrefs(); if (d.layout) localStorage.setItem('nextco_layout', JSON.stringify(d.layout)); this.app.ui.toast('Ajustes importados: recargando…'); setTimeout(() => location.reload(), 600); } catch { this.app.ui.toast('Ese archivo no son ajustes de Nextco'); } }; inp.click(); };
    const reset = () => { if (!confirm('¿Volver a los ajustes de fábrica de la interfaz?')) return; Object.keys(prefs).forEach(k => delete prefs[k]); Object.assign(prefs, structuredClone(PREF_DEFAULTS)); savePrefs(); applyPrefs(this.app); this.render(); };
    this.el.replaceChildren(h('div', { class: 'pf-win', role: 'dialog', 'aria-label': 'Ajustes de la interfaz' },
      h('div', { class: 'pf-title' }, h('button', { class: 'closebox', 'aria-label': 'Cerrar ajustes', onclick: () => this.close() }), h('b', {}, 'Ajustes de la interfaz')),
      h('div', { class: 'pf-main' },
        h('nav', { class: 'pf-cats' }, ...CATS.map(([k, l]) => h('button', { class: this.cat === k ? 'on' : '', onclick: () => { this.cat = k; this.render(); } }, l))),
        h('div', { class: 'pf-body' + (this.cat === 'atajos' ? ' keys' : '') }, ...rows.flat())),
      h('div', { class: 'pf-foot' }, h('button', { onclick: reset }, 'Restablecer'), h('button', { onclick: ex }, 'Exportar mi distribución'), h('button', { onclick: im }, 'Importar'), h('button', { class: 'pf-ok', onclick: () => this.close() }, 'Listo'))));
  }
}
