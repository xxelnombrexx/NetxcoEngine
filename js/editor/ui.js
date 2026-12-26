// Interfaz del editor — estilo escritorio clásico (barra de menús, paleta de herramientas, ventanas con rayas)
import * as THREE from 'three';
import { TYPES, MESH_TYPES, TAGS, defaultData } from '../core/gameobject.js';
import { PROC_TEXTURES } from '../core/textures.js';
import { assets } from '../core/assets.js';
import { projects } from '../core/projects.js';
import { WEATHERS } from '../core/world.js';
import { SKY_MODES } from '../core/skybox.js';
import { QUALITY } from '../core/engine.js';
import { PERF_PRESETS, normalizePerf } from '../core/optimize.js';
import { bakeOcclusion, bakeImpostors, bakeVertexLight, resumenBake } from '../core/bake.js';
import { NIVELES, forzarNivel, nivelForzado, resumenGPU, sombreadoForzado, forzarSombreado, sombreadoEnUso } from '../core/gpu.js';
import { cajaNegra, CajaNegra, memoriaLienzos } from '../core/cajanegra.js';
import { medirEscena } from './monitor.js';
import { applyClip, setKey, snapshot } from '../core/animation.js';
import { audio, SOUND_LABELS, AUDIO_DEFAULTS } from '../core/audio.js';
import { h, cell, group, footer, btn, bar, select, num, chk, txt, color, range, fmtSize, fmtDate, stripExt } from './dom.js';
import { ResourceBrowser, prefabs } from './browser.js';
import { empacar } from './reutil.js';
import { clases } from '../core/reutilizar.js';
import { DockUI } from './docks.js';
import { materialGroup } from './matpanel.js';
import { ensureMats } from '../core/materials.js';
import { MapEditorUI } from './mapeditor.js';
import { ScenesUI } from './scenesui.js';
import { BRAND, logoEl } from '../core/brand.js';
import { GESTURES } from './gestures.js';
import { exportPackage, importPackage, buildGame, buildApkFor } from '../core/package.js';
import { deliver, receiveByClipboard, showOpenInChrome, ENV } from '../core/deliver.js';
import { ATTRIBUTION } from '../map/geo.js';
import { BLD_DEFAULTS, PALETTES, pointInPoly } from '../map/city.js';
import { QUAD_PRESETS } from '../core/quads.js';
import { PAINT_MATERIALS } from '../world/brushes.js';
import { assets as assetLib } from '../core/assets.js';
import { mapRef, parseLatLon } from '../map/georef.js';
import { exportGLB, deliverFile, EXPORT_DEFAULTS } from './exporter.js';
import { ITEMS, CATEGORIES, itemIconURL } from '../game/items.js';
import { ELEMENTOS, NPC_DEFAULTS, tieneOriginal, ENEMIGO_COLORES } from '../core/elementos.js';
import { VEHICLE_KINDS, CAR_COLORS } from '../game/vehicles.js';
import { CLASES_AUTO, TOPE_AUTOS, TOPE_GENTE } from '../play/transito.js';
import { datosCalle, SEMAFORO_DEFAULTS } from '../game/calles.js';
import { MISSION_KINDS, LIFE_DEFAULTS, MISSION_DEFAULTS } from '../play/citylife.js';
import { COMPONENTS, physicsGroup, spriteGroup, audioGroup, playerGroup, componentCard, renderParticles, renderEvents, renderFsm, renderAnimation } from './components.js';

export function toast(msg, ms = 2200) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.style.marginLeft = ''; t.classList.add('show');
  // que el aviso no se salga por un borde (pantalla angosta o paneles a un solo lado)
  const r = t.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1, W = innerWidth;
  if (r.left < 6) t.style.marginLeft = (6 - r.left) / z + 'px'; else if (r.right > W - 6) t.style.marginLeft = (W - 6 - r.right) / z + 'px';
  window.nxStatus?.message(msg);
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('show'), ms);
}

const FX_GRADES = { ninguno: 'Normal', calido: 'Cálido', frio: 'Frío', noir: 'Blanco y negro', nocturna: 'Visión nocturna', psx: 'Consola 32 bits', infierno: 'Infierno', gameboy: 'Portátil verde' };
export { FX_GRADES };
const CREATE_GROUPS = [
  ['Más usados', ['vacio', 'cubo', 'plano', 'capsula', 'esfera', 'quad', 'sprite', 'luz', 'camara', 'malla']],
  ['Primitivas', ['cubo', 'plano', 'cilindro', 'esfera', 'cono', 'piramide', 'prisma', 'capsula', 'toroide', 'icosaedro']],
  ['Arquitectura', ['rampa', 'escalera', 'arco']],
  ['Juego', ['spawn', 'enemigo', 'npc', 'objeto', 'pickup', 'salida', 'luz', 'vacio', 'camara']],
  ['Mundo', ['terreno', 'malla']],
  ['Mundo abierto', ['calle', 'semaforo', 'vehiculo', 'mision', 'vida']],
  ['Efectos y lógica', ['quad', 'sprite', 'particulas', 'trigger', 'video']],
];
const TITLES = {
  projects: 'Proyectos', hierarchy: 'Jerarquía', create: 'Crear objeto', assets: 'Recursos del proyecto', scene: 'Mundo y cielo', inspector: 'Inspector',
  fsm: 'Máquina de estados', events: 'Eventos', mapa: 'Editor de mapas (OpenStreetMap)', edificio: 'Edificio', gestos: 'Gestos táctiles', compilar: 'Compilar juego web', exportar: 'Exportar GLB', escenas: 'Escenas (orden del juego)', particles: 'Partículas', animation: 'Animación', about: 'Acerca de Nextco Engine', rendimiento: 'Rendimiento y diagnóstico',
};

/** v3.20: lo que pide el programa de memoria, para el monitor de Rendimiento */
function memoriaTexto(app) {
  const pm = performance.memory, i = app.engine.renderer.info, lz = memoriaLienzos();
  let gpu = 0; try { gpu = Math.round(medirEscena(app).gpuMB || 0); } catch { /* */ }
  const tp = app.worldEd?.tp?.doc, capas = tp ? tp.layers.length : 0;
  const L = [
    `memoria del programa  ${pm ? Math.round(pm.usedJSHeapSize / 1048576) + ' MB de ' + Math.round(pm.jsHeapSizeLimit / 1048576) + ' MB' : '— (el navegador no lo dice)'}`,
    `texturas 3D           ${i.memory.textures}${gpu ? ' · ≈' + gpu + ' MB de video' : ''}`,
    `lienzos 2D            ${lz.n} · ≈${lz.mb} MB${lz.grande ? ' (el más grande ' + lz.grande + ')' : ''}`,
    `pintura abierta       ${tp ? capas + ' capa(s) de ' + tp.res + '×' + tp.res : 'no (sus capas ya se soltaron)'}`,
    `deshacer              ${app.history?.stack?.length ?? 0} pasos`,
  ];
  if (lz.mb > 160) L.push('', '⚠ Muchos lienzos 2D en memoria: en el celular comparten la memoria de video con la vista 3D. Cierra el editor de texturas o el Lienzo 2D si no los usas.');
  return L;
}

export class UI {
  constructor(app) {
    this.app = app;
    this.sheet = document.getElementById('sheet');
    this.title = document.getElementById('sheet-title');
    this.backBtn = document.getElementById('sheet-back');
    this.body = document.getElementById('sheet-body');
    this.palette = document.getElementById('toolbar');
    this.drop = document.getElementById('menu-drop');
    this.stack = [];
    this.vecRefs = null;
    this.anim = { time: 0, playing: false, recording: false, clip: null, id: null };
    this.toast = toast;
    this.browser = new ResourceBrowser(this);
    this.placing = null;

    document.getElementById('sheet-close').onclick = () => this.close();
    document.getElementById('sheet-zoom').onclick = () => this.sheet.classList.toggle('max');
    this.backBtn.onclick = () => this.back();
    this.palette.querySelectorAll('[data-tool]').forEach(b => b.addEventListener('click', () => this.tool(b.dataset.tool)));
    this.palette.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => this.action(b.dataset.act)));
    // jugando y mirando la Escena, el mismo botón detiene: si no, no habría cómo salir
    document.getElementById('tb-play').onclick = () => (app.playing ? app.stopPlay() : app.startPlay());
    for (const b of document.querySelectorAll('#viewtabs button')) b.onclick = () => app.setView(b.dataset.v);
    const rec = document.getElementById('gpu-recargar');
    if (rec) rec.onclick = () => { try { app.saveLocal(true); } catch { /* ya estaba guardado */ } location.reload(); };
    this.buildMenubar();
    this.initDocks();

    this.fileInput = document.getElementById('file-input');
    this.fileInput.addEventListener('change', () => this.importFiles([...this.fileInput.files]));
    this.jsonInput = document.getElementById('json-input');
    this.jsonInput.addEventListener('change', () => this.importJSON(this.jsonInput.files[0]));

    app.on('select', () => {
      this.updateTools();
      this.syncHierarchySel();
      if (!this.insLock) this.renderInspector();
      if (['fsm', 'events', 'particles'].includes(this.current) && !app.selected) this.close();
      else if (this.current === 'animation') { this.stopPreview(); this.refresh(); }
      else if (['fsm', 'events', 'particles'].includes(this.current)) this.refresh();
    });
    app.on('scene', () => { this.renderHierarchy(); this.renderInspector(); });
    app.on('project', () => { this.updateTitle(); this.renderHierarchy(); if (this.current === 'projects' || this.current === 'scene') this.refresh(); });
    app.on('transform', () => this.refreshTransform());
    app.on('scenes', () => { this.updateTitle(); if (this.current === 'escenas') this.refresh(); });
    app.history.onChange(() => this.updateTools());
    assets.onChange(() => { if (this.current === 'assets') this.refresh(); });

    // vista previa de animación + reloj de la barra de menús
    const clock = document.getElementById('mb-clock');
    app.engine.updaters.add((dt) => {
      const A = this.anim;
      if (A.playing && this.current === 'animation' && this.animRefs?.clip) {
        const c = this.animRefs.clip; A.time += dt;
        if (A.time > c.duration) A.time = c.loop ? A.time % c.duration : (A.playing = false, c.duration);
        this.preview(); this.updatePlayhead();
      }
      const now = new Date(); const t = `${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`;
      if (clock.textContent !== t) clock.textContent = t;
    });
    // atajos de teclado (PC)
    window.addEventListener('keydown', (e) => {
      if (app.playing || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || app.console.open) return;
      const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
      if (mod && k === 's') { e.preventDefault(); app.saveLocal(false); }
      else if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); app.undo(); }
      else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); app.redo(); }
      else if (mod && k === 'd') { e.preventDefault(); if (app.selected) app.duplicate(app.selected); }
      else if (mod && k === 'r') { e.preventDefault(); app.startPlay(); }
      else if (!mod && k === 'w') this.tool('translate');
      else if (!mod && k === 'e') this.tool('rotate');
      else if (!mod && k === 'r') this.tool('scale');
      else if (!mod && k === 'f') this.tool('focus');
      else if ((k === 'delete' || k === 'backspace') && app.selected) this.tool('del');
    });
    this.updateTools(); this.updateTitle();
  }
  get current() { return this.stack[this.stack.length - 1] || null; }
  updateTitle() {
    const t = document.getElementById('win-title'), app = this.app;
    t.textContent = app.proj ? `${app.projectName} › ${app.sceneName}` : app.projectName;
    if (!t._bound) { t._bound = true; t.classList.add('mt'); t.onclick = (e) => { e.stopPropagation(); this.openMenu('Escena', t); }; }
  }

  // ======================= barra de menús =======================
  menus() {
    const app = this.app, sel = !!app.selected, s = app.settings;
    const d = sel ? app.objects.get(app.selected)?.userData.entity : null;
    const quick = ['cubo', 'rampa', 'escalera', 'luz', 'enemigo', 'npc', 'particulas', 'trigger', 'camara'];
    return {
      logo: [
        { label: 'Acerca de Nextco Engine…', fn: () => this.open('about') },
        { label: '✋ Gestos táctiles…', fn: () => this.open('gestos') },
        '-',
        { label: 'Mundo y cielo…', fn: () => this.open('scene') },
        { label: 'Rendimiento y diagnóstico…', fn: () => this.open('rendimiento') },
        '-',
        ...Object.entries(QUALITY).map(([k, q]) => ({ label: `Calidad: ${q.label}`, check: s.quality === k, fn: () => { s.quality = k; app.applySettings(); app.changed(); toast(`Calidad ${q.label}`); } })),
      ],
      Archivo: [
        { label: '◆ Hub de proyectos…', key: '⌘O', fn: () => app.hub.show() },
        { label: 'Proyecto actual…', fn: () => this.open('projects') },
        { label: '🎬 Escenas…', fn: () => this.open('escenas') },
        { label: 'Guardar', key: '⌘S', fn: () => app.saveLocal(false) },
        '-',
        { label: 'Importar assets…', fn: () => { this.fileInput.value = ''; this.fileInput.click(); } },
        { label: 'Exportar proyecto (JSON)…', fn: () => app.exportJSON() },
        { label: '📦 Exportar modelo 3D (GLB)…', fn: () => this.open('exportar') },
        { label: '📥 Importar proyecto (.nextco / .json)…', fn: () => { this.jsonInput.value = ''; this.jsonInput.click(); } },
        { label: '📥 Recibir de otra app…', fn: () => this.receiveUI() },
        { label: '📦 Exportar proyecto completo (.nextco)…', fn: () => this.exportPackageUI() },
        { label: '🌐 Compilar juego web (.zip)…', fn: () => this.open('compilar') },
        { label: '📲 Nextco en Chrome / instalar app…', fn: () => this.installUI() },
      ],
      Edición: [
        { label: 'Deshacer', key: '⌘Z', disabled: !app.history.canUndo && !app.history._t, fn: () => app.undo() },
        { label: 'Rehacer', key: '⇧⌘Z', disabled: !app.history.canRedo, fn: () => app.redo() },
        '-',
        { label: 'Duplicar', key: '⌘D', disabled: !sel, fn: () => app.duplicate(app.selected) },
        { label: 'Eliminar', key: '⌫', disabled: !sel, fn: () => this.tool('del') },
        { label: 'Enfocar', key: 'F', disabled: !sel, fn: () => this.tool('focus') },
        '-',
        { label: 'Mover', key: 'W', check: app.editor.mode === 'translate', fn: () => this.tool('translate') },
        { label: 'Rotar', key: 'E', check: app.editor.mode === 'rotate', fn: () => this.tool('rotate') },
        { label: 'Escalar', key: 'R', check: app.editor.mode === 'scale', fn: () => this.tool('scale') },
        { label: 'Imán (0.5 m / 15°)', check: app.editor.snap, fn: () => this.tool('snap') },
      ],
      Objeto: [
        { label: 'Crear objeto…', fn: () => this.open('create') },
        '-',
        ...quick.map(t => ({ label: `${TYPES[t].icon}  ${TYPES[t].label}`, fn: () => this.create(t) })),
        '-',
        ...Object.entries(COMPONENTS).map(([k, c]) => ({ label: `Añadir ${c.label}`, disabled: !d || !!d[k] || (k === 'events' && d?.events?.length), fn: () => this.addComponent(k) })),
      ],
      Ventana: [
        { label: 'Jerarquía', check: this.dockOpen('left'), fn: () => this.toggleDock('left') },
        { label: 'Inspector', check: this.dockOpen('right'), fn: () => this.toggleDock('right') },
        { label: 'Recursos (explorador)', fn: () => this.open('assets') },
        { label: 'Mundo y cielo', fn: () => this.open('scene') },
        { label: '🗺 Editor de mapas (OSM)…', fn: () => this.open('mapa') },
        { label: '🖌 Editor de malla', check: !!this.app.worldEd?.active, fn: () => this.action('mundo') },
        { label: '▣ Lienzo UI (menús y HUD)', check: !!this.app.uiEd?.active, fn: () => this.action('lienzo') },
        '-',
        { label: 'Animación', disabled: !sel, fn: () => this.open('animation') },
        { label: 'Eventos', disabled: !sel, fn: () => this.open('events') },
        { label: 'Partículas', disabled: !sel, fn: () => this.open('particles') },
        { label: 'Máquina de estados', disabled: !sel, fn: () => this.open('fsm') },
        '-',
        { label: 'Consola', key: '`', fn: () => app.console.toggle() },
        '-',
        ...(this.ws?.named || []).map(n => ({ label: '▦ ' + n.name, disabled: this.isDrawer, fn: () => this.ws.applyNamed(n.name) })),
        { label: '＋ Guardar esta distribución…', disabled: this.isDrawer, fn: () => { const n = prompt('Nombre de la distribución', 'Mi escena'); if (n?.trim()) this.ws?.saveNamed(n.trim()); } },
        { label: 'Restablecer diseño', disabled: this.isDrawer, fn: () => this.resetLayout() },
      ],
      Escena: this.sceneMenuItems(),
      Juego: [
        { label: '▶ Jugar esta escena', key: '⌘R', fn: () => app.startPlay() },
        { label: '▶ Jugar desde la escena inicial', fn: () => app.startPlay(true) },
        '-',
        { label: 'Vista previa de efectos', check: s.previewFx, fn: () => { s.previewFx = !s.previewFx; app.changed(); } },
        { label: 'Modo retro al jugar', check: s.retro, fn: () => { s.retro = !s.retro; app.changed(); } },
        { label: 'Mostrar FPS', check: s.showFps, fn: () => { s.showFps = !s.showFps; app.changed(); } },
        { label: 'Ver los caminos al jugar', check: s.verCaminos, fn: () => { s.verCaminos = !s.verCaminos; app.changed(); } },
      ],
    };
  }
  buildMenubar() {
    const mb = document.getElementById('mb-menus');
    for (const name of ['logo', 'Archivo', 'Edición', 'Escena', 'Objeto', 'Ventana', 'Juego']) {
      const el = h('span', { class: 'mt' + (name === 'logo' ? ' logo' : ''), onclick: (e) => { e.stopPropagation(); this.openMenu(name, el); } }, name === 'logo' ? logoEl(20) : name);
      mb.append(el);
    }
    document.addEventListener('pointerdown', (e) => { if (!this.drop.contains(e.target) && !e.target.classList?.contains('mt')) this.closeMenu(); });
  }
  openMenu(name, anchor, items) {
    if (this._menuName === name && !this.drop.classList.contains('hidden')) return this.closeMenu();
    this.closeMenu();
    this._menuName = name;
    anchor.classList.add('on'); this._menuAnchor = anchor;
    const list = items || this.menus()[name];
    this.drop.replaceChildren(...list.filter(Boolean).map(it => it === '-' ? h('hr') : h('div', {
      class: 'mi' + (it.disabled ? ' off' : ''),
      onclick: () => { if (it.disabled) return; this.closeMenu(); it.fn(); },
    }, h('span', { class: 'ck' }, it.check ? '✓' : ''), h('span', { class: 'ml' }, it.label), h('span', { class: 'mk' }, it.key || ''))));
    const r = anchor.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1, H = innerHeight / z;
    this.drop.style.left = Math.min(r.left / z, innerWidth / z - 240) + 'px';
    // menús largos: se deslizan con el dedo dentro de la pantalla; si abajo no hay lugar se abren hacia arriba
    this.drop.style.maxHeight = ''; this.drop.style.top = r.bottom / z + 'px'; this.drop.style.bottom = '';
    this.drop.scrollTop = 0; this.drop.classList.remove('hidden');
    const need = this.drop.scrollHeight, below = H - r.bottom / z - 6, above = r.top / z - 6;
    if (need > below && above > below * 1.4) { this.drop.style.top = ''; this.drop.style.bottom = (H - r.top / z) + 'px'; this.drop.style.maxHeight = above + 'px'; }
    else this.drop.style.maxHeight = Math.max(160, below) + 'px';
    this.drop.classList.toggle('scrolls', need > parseFloat(this.drop.style.maxHeight));
  }
  closeMenu() { this.drop.classList.add('hidden'); this._menuAnchor?.classList.remove('on'); this._menuName = null; }

  // ======================= navegación de ventanas =======================
  action(act) {
    if (act === 'play') return this.app.startPlay();
    if (act === 'console') return this.app.console.toggle();
    if (act === 'hierarchy') return this.toggleDock('left');
    if (act === 'lienzo') { const u = this.app.uiEd; if (!this.app.proj) return; if (u.active) u.close(); else { this.close(); u.open(); } return; }
    if (act === 'mundo') { const w = this.app.worldEd; if (this.app.uiEd?.active) this.app.uiEd.close(); if (w.active) w.close(); else w.open(); this.palette.querySelector('[data-act="mundo"]').classList.toggle('on', w.active); return; }
    if (act === 'inspector') return this.toggleDock('right');
    if (this.stack[0] === act && this.stack.length === 1) return this.close();
    this.open(act);
  }
  open(name) {
    window.nxLog?.('panel', name);
    if (name === 'inspector' || name === 'hierarchy') { this.toggleDock(name === 'inspector' ? 'right' : 'left', true); if (name === 'inspector') this.renderInspector(true); return; }
    if (name === 'animation' && this.ws) { this.ws.go('animacion'); return; }   // v3.14: la animación tiene su propio espacio
    this.leave(); this.stack = [name]; this.show();
  }
  push(name) {
    if (name === 'animation' && this.ws) { this.ws.go('animacion'); return; }
    if (!this.current) return this.open(name);
    this.leave(); this.stack.push(name); this.show();
  }
  back() { if (this.stack.length > 1) { this.leave(); this.stack.pop(); this.show(); } }
  leave() { clearInterval(this._perfT); this._perfT = 0; if (this.current === 'animation') this.stopPreview(); if (this.current === 'assets') this.browser.stopSpin(); }
  show() {
    this.sheet.classList.remove('hidden');
    document.body.classList.add('sheet-open');
    this.palette.querySelectorAll('.tb-seg [data-act]').forEach(b => b.classList.toggle('on', b.dataset.act === this.stack[0]));
    if (this.isDrawer && this.drawer) { this.drawer = null; this.layout(); }
    this.refresh(true);
  }
  close() {
    this.leave();
    const was = this.stack.length;
    if (this.current === 'edificio') this.highlightBuilding(null, null);
    this.stack = [];
    this.sheet.classList.add('hidden');
    if (was) this.renderInspector();
    document.body.classList.remove('sheet-open');
    this.palette.querySelectorAll('.tb-seg [data-act]').forEach(b => b.classList.remove('on'));
  }
  refresh(resetScroll = false) {
    if (!this.current) return;
    this.title.textContent = TITLES[this.current] || '';
    const prev = this.stack[this.stack.length - 2];
    this.backBtn.classList.toggle('hidden', !prev);
    this.backBtn.title = prev ? TITLES[prev] : '';
    const top = resetScroll ? 0 : this.body.scrollTop;
    this.body.replaceChildren();
    this.animRefs = null;
    clearInterval(this._perfT); this._perfT = 0;
    const r = {
      particles: renderParticles, events: renderEvents, fsm: renderFsm, animation: renderAnimation,
    }[this.current];
    this.sheet.classList.toggle('wide', this.current === 'assets');
    if (r) r(this, this.body); else this['render_' + this.current]?.(this.body);
    this.body.scrollTop = top;
  }

  updateTools() {
    const has = !!this.app.selected, mode = this.app.editor.mode;
    this.palette.querySelectorAll('[data-tool]').forEach(b => {
      const t = b.dataset.tool;
      if (['translate', 'rotate', 'scale'].includes(t)) b.classList.toggle('on', t === mode);
      if (t === 'snap') b.classList.toggle('on', this.app.editor.snap);
      if (['focus', 'dup', 'del'].includes(t)) b.disabled = !has;
      if (t === 'undo') b.disabled = !this.app.history.canUndo && !this.app.history._t;
      if (t === 'redo') b.disabled = !this.app.history.canRedo;
    });
  }
  tool(t) {
    const app = this.app, id = app.selected;
    if (app.uiEd?.active && ['dup', 'del', 'focus'].includes(t)) return app.uiEd.tool(t);
    if (['translate', 'rotate', 'scale'].includes(t)) app.editor.setMode(t);
    else if (t === 'snap') { app.editor.setSnap(!app.editor.snap); toast(app.editor.snap ? 'Imán activado (0.5 m / 15°)' : 'Imán desactivado'); }
    else if (t === 'focus') app.editor.focus(app.objects.get(id));
    else if (t === 'dup') app.duplicate(id);
    else if (t === 'del') { if (id && confirm('¿Eliminar este objeto?')) app.removeEntity(id); }
    else if (t === 'inspector') this.toggleDock('right');
    else if (t === 'undo') app.undo();
    else if (t === 'redo') app.redo();
    this.updateTools();
  }
  addComponent(key) {
    const g = this.app.objects.get(this.app.selected); if (!g) return;
    const d = g.userData.entity;
    if (key === 'events') d.events = [...(d.events || []), ...COMPONENTS.events.make()];
    else d[key] = COMPONENTS[key].make();
    this.app.updateEntity(d.id);
    const panel = { physics: 'inspector', audio: 'inspector', particles: 'particles', animator: 'animation', events: 'events', fsm: 'fsm' }[key];
    this.open('inspector');
    if (panel !== 'inspector') this.open(panel);
    toast(`${COMPONENTS[key].label} añadido`);
  }

  // ======================= colocar tocando la escena =======================
  place(label, fn) {
    this.placing = { label, fn };
    let hint = document.getElementById('place-hint');
    if (!hint) {
      hint = h('div', { id: 'place-hint' }, h('span', {}), btn('Cancelar', () => this.cancelPlace(), 'mini'));
      document.getElementById('editor-ui').append(hint);
    }
    hint.firstChild.textContent = `Toca la escena para colocar: ${label}`;
    hint.classList.remove('hidden');
    if (matchMedia('(orientation:portrait)').matches && this.sheet.classList.contains('max')) this.sheet.classList.remove('max');
  }
  cancelPlace() { this.placing = null; document.getElementById('place-hint')?.classList.add('hidden'); }
  async finishPlace(point) {
    const p = this.placing; this.cancelPlace();
    if (!p) return;
    if (this.app.editor.snap) { point.x = Math.round(point.x * 2) / 2; point.z = Math.round(point.z * 2) / 2; }
    await p.fn(point);
    toast(`${p.label} colocado`);
  }

  // ======================= animación: vista previa y grabación =======================
  preview() {
    const A = this.anim, g = this.app.objects.get(A.id), clip = g?.userData.entity.animator?.clips.find(c => c.name === A.clip);
    if (g && clip) applyClip(clip, A.time, g);
  }
  stopPreview() {
    const A = this.anim;
    A.playing = false; A.recording = false;
    if (A.id && this.app.objects.has(A.id)) this.app.updateEntity(A.id, { rebuild: true });
    A.id = null;
  }
  updatePlayhead() {
    const r = this.animRefs; if (!r) return;
    r.head.style.left = `calc(var(--lab) + (100% - var(--lab)) * ${this.anim.time / r.clip.duration})`;
    r.timeLbl.textContent = this.anim.time.toFixed(2) + ' s';
  }
  // llamado por el editor cuando el gizmo mueve un objeto: si se está grabando, crea claves y no toca la pose base
  animRecording(g) {
    if (this.app.animEd?.isOpen) return this.app.animEd.grabar(g);   // el editor de animación nuevo manda
    const A = this.anim;
    if (!A.recording || this.current !== 'animation' || g.userData.entity.id !== A.id) return false;
    const clip = g.userData.entity.animator?.clips.find(c => c.name === A.clip);
    if (!clip) return false;
    const sn = snapshot(g);
    for (const k of ['pos', 'rot', 'scl']) setKey(clip, k, A.time, sn[k]);
    this.app.changed();
    clearTimeout(this._recT); this._recT = setTimeout(() => this.refresh(), 250);
    return true;
  }

  // ======================= PROYECTOS =======================
  render_projects(body) {
    const app = this.app, cur = projects.get(app.projectId);
    body.append(group('Proyecto abierto',
      cell('Nombre', txt(cur?.name, (v) => { if (v.trim()) { projects.rename(app.projectId, v.trim()); app.emit('project'); } })),
      cell('Escenas', h('span', { class: 'val' }, String(app.scenes.length)), btn('🎬 Escenas…', () => this.open('escenas'), 'mini')),
      cell('Objetos (escena)', h('span', { class: 'val' }, String(app.objects.size))),
      cell('Modificado', h('span', { class: 'val' }, cur ? fmtDate(cur.modified) : '—')),
      bar(btn('Guardar', () => app.saveLocal(false), 'blue'),
        btn('Duplicar', async () => { app.saveLocal(true); const id = projects.duplicate(app.projectId); if (id) await app.openProject(id); }),
        btn('Exportar…', () => app.exportJSON()),
        btn('Importar…', () => { this.jsonInput.value = ''; this.jsonInput.click(); }))),
      footer('Nextco Engine es el programa; cada juego es un proyecto independiente guardado en este teléfono.'));
    const nameIn = h('input', { type: 'text', placeholder: 'Nombre del proyecto nuevo', style: 'width:100%' });
    body.append(group('Nuevo proyecto', h('div', { class: 'cell' }, nameIn),
      bar(btn('Vacío', () => app.newProject(nameIn.value.trim() || 'Proyecto nuevo', 'vacio')), btn('Juego con menú', () => app.newProject(nameIn.value.trim() || 'Juego con menú', 'menu')), btn('Desde demo FPS', () => app.newProject(nameIn.value.trim() || 'Demo FPS retro', 'demo')), btn('◆ Hub…', () => app.hub.show()))));
    const list = projects.list();
    body.append(group(`Mis proyectos (${list.length})`, h('div', { class: 'listview' }, ...list.map(p => {
      const isCur = p.id === app.projectId;
      return h('div', { class: 'li' + (isCur ? ' sel' : ''), onclick: async () => { if (!isCur) await app.openProject(p.id); } },
        h('span', { class: 'ico' }, '📄'),
        h('div', { class: 'two' }, h('b', {}, p.name), h('small', {}, `${p.count || 0} objetos · ${fmtDate(p.modified)}`)),
        isCur ? h('span', { class: 'check' }, '✓') : btn('Borrar', (e) => { e.stopPropagation(); if (confirm(`¿Borrar el proyecto "${p.name}"?`)) { projects.remove(p.id); this.refresh(); } }, 'mini'));
    }))));
  }

  // ======================= CREAR (vista de iconos) =======================
  createGroups() { return CREATE_GROUPS; }
  render_create(body) {
    if (clases().length) body.append(group('⬡ Tus clases', h('div', { class: 'icons' }, ...clases().map(c => h('button', { class: 'icon', onclick: () => { this.close(); this.app.reutil.colocar(c); } }, h('span', { class: 'glyph' }, TYPES[c.d.type]?.icon || '⬡'), h('small', {}, c.n))))));
    for (const [title, types] of CREATE_GROUPS) {
      body.append(group(title, h('div', { class: 'icons' }, ...types.map(t =>
        h('button', { class: 'icon', onclick: () => this.create(t) }, h('span', { class: 'glyph' }, TYPES[t].icon), h('small', {}, TYPES[t].label))))));
    }
    body.append(footer('Aparecen en el centro de la vista. Modelos 3D, imágenes y videos se añaden desde Assets.'));
  }
  async create(type, extra = {}) {
    const d = defaultData(type, extra);
    const at = this._createAt; this._createAt = null;   // "crear aquí" (mantener presionado en el visor)
    const t = at || this.app.editor.orbit.target;
    d.pos[0] = Math.round(t.x * 2) / 2 + d.pos[0];
    d.pos[2] = Math.round(t.z * 2) / 2 + d.pos[2];
    if (at) d.pos[1] += Math.round(at.y * 100) / 100;
    await this.app.addEntity(d, { select: true });
    toast(`${TYPES[type].label} creado`);
    if (type === 'calle') this.app.traza.abrir(d.id);
  }

  // ======================= ASSETS =======================
  render_assets(body) { this.browser.render(body); }
  async importFiles(files) {
    let ok = 0;
    const folder = this.importFolder || (this.browser.path.startsWith('Integrado') ? 'Assets' : this.browser.path);
    this.importFolder = null;
    for (const f of files) { try { await assets.add(f, folder); ok++; } catch (e) { toast(e.message, 3500); } }
    if (ok) toast(`${ok} archivo(s) importado(s)`);
    if (this.current !== 'assets') this.open('assets');
  }
  async addModel(a) {
    toast('Cargando modelo…');
    let s = 1;
    try {
      const m = await assets.model(a.id);
      const size = new THREE.Box3().setFromObject(m.scene).getSize(new THREE.Vector3());
      const max = Math.max(size.x, size.y, size.z);
      if (max > 0 && (max > 12 || max < 0.25)) s = Math.round((2 / max) * 1000) / 1000;
    } catch (e) { toast('No se pudo leer el modelo: ' + e.message, 4000); return; }
    await this.create('modelo', { asset: a.id, name: stripExt(a.name), scl: [s, s, s], solid: true });
  }
  applyTexture(a) {
    const app = this.app, d = app.objects.get(app.selected)?.userData.entity;
    if (!d || !MESH_TYPES.includes(d.type)) return toast('Selecciona primero una figura geométrica');
    d.texture = 'img:' + a.id; app.updateEntity(d.id, { rebuild: true }); toast('Textura aplicada a ' + d.name);
  }

  // ======================= MUNDO Y CIELO =======================
  render_scene(body) {
    const app = this.app, s = app.settings, gm = s.game, sky = s.skybox;
    const set = (k, v) => { s[k] = v; app.applySettings(); app.changed(); };
    const setG = (k, v) => { gm[k] = v; app.applySettings(); app.changed(); };
    const setS = (k, v, re = false) => { sky[k] = v; app.applySettings(); app.changed(); if (re) this.refresh(); };
    const images = assets.list('image'), imgOpts = [{ value: '', label: 'Ninguna' }, ...images.map(a => ({ value: a.id, label: a.name }))];
    const hhmm = (v) => `${String(Math.floor(v)).padStart(2, '0')}:${String(Math.round((v % 1) * 60)).padStart(2, '0')}`;

    const skyCells = [cell('Tipo de cielo', select(Object.entries(SKY_MODES).map(([k, l]) => ({ value: k, label: l })), sky.mode, (v) => setS('mode', v, true)))];
    if (sky.mode === 'color') skyCells.push(cell('Color', color(s.sky, (v) => set('sky', v))));
    if (sky.mode === 'degradado' || sky.mode === 'procedural') {
      if (sky.mode === 'degradado') skyCells.push(cell('Cenit', color(sky.top, (v) => setS('top', v))), cell('Horizonte', color(sky.horizon, (v) => setS('horizon', v))), cell('Suelo', color(sky.bottom, (v) => setS('bottom', v))));
      else skyCells.push(cell('Horizonte (sin día/noche)', color(sky.horizon, (v) => setS('horizon', v))));
      skyCells.push(
        cell('Sol', chk(sky.sun, (v) => setS('sun', v))),
        cell('Tamaño del sol', ...range(sky.sunSize, 0.005, 0.12, 0.005, (v, fin) => { sky.sunSize = v; app.applySettings(); if (fin) app.changed(); }, (v) => v.toFixed(3))),
        cell('Estrellas de noche', chk(sky.stars, (v) => setS('stars', v))),
        cell('Nubes', ...range(sky.clouds, 0, 0.95, 0.05, (v, fin) => { sky.clouds = v; app.applySettings(); if (fin) app.changed(); })),
        cell('Color de nubes', color(sky.cloudColor, (v) => setS('cloudColor', v))),
        cell('Pixelado de nubes', ...range(sky.pixel, 8, 128, 4, (v, fin) => { sky.pixel = v; app.applySettings(); if (fin) app.changed(); }, (v) => Math.round(v))));
    }
    if (sky.mode === 'imagen') skyCells.push(cell('Imagen 360°', select(imgOpts, sky.image, (v) => setS('image', v))));
    if (sky.mode === 'cubo') ['+X derecha', '−X izquierda', '+Y arriba', '−Y abajo', '+Z frente', '−Z atrás'].forEach((l, i) =>
      skyCells.push(cell(l, select(imgOpts, sky.cube[i], (v) => { sky.cube[i] = v; app.applySettings(); app.changed(); }))));

    body.append(
      group('Skybox', ...skyCells),
      group('Día, noche y clima',
        cell('Ciclo día/noche', chk(gm.dayNight, (v) => setG('dayNight', v))),
        cell('Hora inicial', ...range(gm.startHour, 0, 24, 0.25, (v, fin) => { gm.startHour = v; app.applySettings(); if (fin) app.changed(); }, hhmm)),
        cell('Duración del día', num(gm.dayLength, (v) => setG('dayLength', Math.max(0.2, v)), 1), h('span', { class: 'val' }, 'min')),
        cell('Clima inicial', select(Object.entries(WEATHERS).map(([k, w]) => ({ value: k, label: w.label })), gm.weather, (v) => setG('weather', v)))),
      group('Ambiente',
        cell('Color de niebla', color(s.fog, (v) => set('fog', v))),
        cell('Niebla base', ...range(s.fogDensity, 0, 0.12, 0.002, (v, fin) => { s.fogDensity = v; app.applySettings(); if (fin) app.changed(); }, (v) => v.toFixed(3))),
        cell('Luz ambiente', ...range(s.ambient, 0, 2, 0.05, (v, fin) => { s.ambient = v; app.applySettings(); if (fin) app.changed(); })),
        cell('Vista real en editor', chk(s.fogInEditor, (v) => set('fogInEditor', v)))),
      group('💡 Render e iluminación',
        cell('Reflejos del entorno', select([{ value: 'cielo', label: 'Del cielo (cambia con el día)' }, { value: 'estudio', label: 'Estudio (neutro, para ver materiales)' }, { value: 'ninguno', label: 'Ninguno (más rápido)' }], s.render.env, (v) => { s.render.env = v; app.applySettings(); app.changed(); })),
        cell('Intensidad del entorno', ...range(s.render.envIntensity, 0, 3, 0.05, (v, fin) => { s.render.envIntensity = v; app.env.configure(s.render); if (fin) app.changed(); })),
        cell('Mapeo de tonos', select([{ value: 'ninguno', label: 'Ninguno (colores directos)' }, { value: 'neutral', label: 'Neutro' }, { value: 'agx', label: 'AgX (cinematográfico suave)' }, { value: 'aces', label: 'ACES (contraste de cine)' }, { value: 'reinhard', label: 'Reinhard' }], s.render.tone, (v) => { s.render.tone = v; app.applySettings(); app.changed(); })),
        cell('Exposición', ...range(s.render.exposure, 0.2, 3, 0.05, (v, fin) => { s.render.exposure = v; app.env.configure(s.render); if (fin) app.changed(); })),
        cell('Sol (sin ciclo de día)', ...range(s.render.sun, 0, 3, 0.05, (v, fin) => { s.render.sun = v; app.env.configure(s.render); if (fin) app.changed(); })),
        cell('Sombras', select([{ value: 'no', label: 'Sin sombras (más rápido)' }, { value: 'baja', label: 'Bajas (512)' }, { value: 'media', label: 'Medias (1024)' }, { value: 'alta', label: 'Altas (2048)' }], s.render.shadows, (v) => { s.render.shadows = v; app.applySettings(); app.changed(); })),
        s.render.shadows !== 'no' ? cell('Distancia de sombras', ...range(s.render.shadowDist, 10, 150, 5, (v, fin) => { s.render.shadowDist = v; app.env.configure(s.render); if (fin) app.changed(); }, (v) => v + ' m')) : null,
        s.render.shadows !== 'no' ? cell('Suavidad del borde', ...range(s.render.shadowSoft, 0, 3, 0.1, (v, fin) => { s.render.shadowSoft = v; app.env.configure(s.render); if (fin) app.changed(); })) : null,
        h('div', { class: 'gf' }, 'Los materiales toman reflejos y luz del entorno: el metal y lo pulido se ven reales. El mapeo de tonos evita que las luces fuertes se quemen.')),
      group('Rendimiento',
        cell('Calidad', select(Object.entries(QUALITY).map(([k, q]) => ({ value: k, label: q.label })), s.quality, (v) => set('quality', v))),
        cell('Modo retro al jugar', chk(s.retro, (v) => set('retro', v))),
        cell('Efectos en el editor', chk(s.previewFx, (v) => set('previewFx', v))),
        cell('Mostrar FPS', chk(s.showFps, (v) => set('showFps', v))),
        cell('Distancia de dibujo', ...range(s.drawDistance || 600, 200, 3000, 100, (v, fin) => { s.drawDistance = v; if (fin) { app.applySettings(); app.changed(); } }, (v) => Math.round(v) + ' m')),
        h('div', { class: 'gf' }, 'Gama baja: menos resolución, 40% de partículas y física a 30 Hz. En mapas grandes usa 1500–2000 m: la niebla y la camanchaca esconden el borde.')),
      this.dispositivoGroup(),
      this.perfGroup(),
      group('🕹 Estilo retro 32 bits',
        cell('Activo', chk(s.r32.on, (v) => { s.r32.on = v; app.changed(); })),
        cell('Resolución de vértices', ...range(s.r32.snap, 60, 320, 10, (v, fin) => { s.r32.snap = v; if (fin) app.changed(); }, (v) => Math.round(v) + ' px')),
        cell('Texturas afines', ...range(s.r32.affine, 0, 1, 0.05, (v, fin) => { s.r32.affine = v; if (fin) app.changed(); })),
        cell('Tramado 15 bits', chk(s.r32.dither, (v) => { s.r32.dither = v; app.changed(); })),
        h('div', { class: 'gf' }, 'Vértices que tiemblan, texturas que se deforman y color de 15 bits, como en la consola original. Menos resolución = más temblor.')),
      group('🌫 Camanchaca (niebla costera)',
        cell('Activa', chk(s.camanchaca.on, (v) => { s.camanchaca.on = v; app.changed(); })),
        cell('Techo', ...range(s.camanchaca.top, -10, 250, 1, (v, fin) => { s.camanchaca.top = v; if (fin) app.changed(); }, (v) => Math.round(v) + ' m')),
        cell('Espesor', ...range(s.camanchaca.thick, 5, 150, 1, (v, fin) => { s.camanchaca.thick = v; if (fin) app.changed(); }, (v) => Math.round(v) + ' m')),
        cell('Densidad', ...range(s.camanchaca.dens, 0.001, 0.05, 0.001, (v, fin) => { s.camanchaca.dens = v; if (fin) app.changed(); }, (v) => v.toFixed(3))),
        cell('Color', color(s.camanchaca.color, (v) => { s.camanchaca.color = v; app.changed(); })),
        h('div', { class: 'gf' }, 'Niebla baja que cubre el plan y el mar y deja asomar los cerros. Esconde la distancia: el motor dibuja menos sin que se note.')),
      group('Audio',
        cell('Volumen general', ...range(s.audio.master, 0, 1, 0.05, (v, fin) => { s.audio.master = v; audio.setVolumes(s.audio); if (fin) app.changed(); })),
        cell('Efectos', ...range(s.audio.sfx, 0, 1, 0.05, (v, fin) => { s.audio.sfx = v; audio.setVolumes(s.audio); if (fin) app.changed(); })),
        cell('Ambiente', ...range(s.audio.amb, 0, 1, 0.05, (v, fin) => { s.audio.amb = v; audio.setVolumes(s.audio); if (fin) app.changed(); })),
        cell('Música', ...range(s.audio.music, 0, 1, 0.05, (v, fin) => { s.audio.music = v; audio.setVolumes(s.audio); if (fin) app.changed(); })),
        cell('Pista de música', select([{ value: '', label: 'Sin música' },
          { group: 'Procedurales', items: ['ambiente_oscuro', 'ambiente_tension'].map(n => ({ value: 'proc:' + n, label: SOUND_LABELS[n] })) },
          { group: 'Mis audios', items: assets.list('audio').map(a => ({ value: 'asset:' + a.id, label: a.name })) }], s.audio.musicTrack, (v) => { s.audio.musicTrack = v; app.changed(); }),
          btn('▶', () => { if (s.audio.musicTrack) audio.play(s.audio.musicTrack, { bus: 'music' }).then(v => setTimeout(() => v?.stop(), 4000)); }, 'mini'))),
      group('Jugador',
        cell('Salud máxima', num(gm.hpMax, (v) => setG('hpMax', Math.max(1, Math.round(v))), 5)),
        cell('Munición inicial', num(gm.ammo, (v) => setG('ammo', Math.max(0, Math.round(v))), 5)),
        cell('Estamina máxima', num(gm.staminaMax, (v) => setG('staminaMax', Math.max(1, v)), 5)),
        cell('Recoger al pasar', chk(gm.autoPickup !== false, (v) => setG('autoPickup', v))),
        cell('Las escenas recuerdan lo que pasó', chk(!!gm.recordar, (v) => setG('recordar', v))),
        h('div', { class: 'gf' }, 'Al volver a una escena siguen abiertas las puertas, tomados los objetos y caídos los enemigos. Actívalo en todas las escenas que se conecten.'),
        cell('Los personajes rodean obstáculos', chk(!!gm.rodear, (v) => setG('rodear', v))),
        h('div', { class: 'gf' }, 'Enemigos, NPC y rutas buscan por dónde pasar en vez de caminar derecho contra la pared. El bloque «Ir a» rodea siempre.'),
        cell('Objetos iniciales', txt(gm.startItems, (v) => setG('startItems', v), 'ej: cuchillo, venda:2')),
        h('div', { class: 'gf' }, 'Por defecto empiezas sin nada. Ids disponibles: comando items en la consola.'),
        h('div', { class: 'gf' }, 'Velocidad, saltos, deslizamiento, escalada y cámara están en el Spawn › Controlador del jugador.'),
        bar(btn('Editar controlador…', () => { const sp = [...app.objects.values()].find(g => g.userData.entity.type === 'spawn'); if (!sp) return toast('No hay Spawn en la escena'); app.select(sp.userData.entity.id); this.open('inspector'); }))),
      group('Efectos de pantalla',
        cell('Viñeta', ...range(s.fx.vignette, 0, 1, 0.05, (v, fin) => { s.fx.vignette = v; if (fin) app.changed(); })),
        cell('Líneas CRT', ...range(s.fx.scanlines, 0, 1, 0.05, (v, fin) => { s.fx.scanlines = v; if (fin) app.changed(); })),
        cell('Grano', ...range(s.fx.grain, 0, 1, 0.05, (v, fin) => { s.fx.grain = v; if (fin) app.changed(); })),
        cell('Color', select(Object.entries(FX_GRADES).map(([k, l]) => ({ value: k, label: l })), s.fx.grade, (v) => { s.fx.grade = v; app.changed(); })),
        cell('Sacudida de cámara', ...range(s.fx.shake, 0, 2, 0.1, (v, fin) => { s.fx.shake = v; if (fin) app.changed(); })),
        cell('Líneas de velocidad', chk(s.fx.speedLines, (v) => { s.fx.speedLines = v; app.changed(); })),
        cell('Impactos y polvo', chk(s.fx.impacts, (v) => { s.fx.impacts = v; app.changed(); })),
        h('div', { class: 'gf' }, 'Se ven al jugar. Son capas CSS: casi no cuestan rendimiento.')),
      group('Autoexec (consola al jugar)',
        h('textarea', { rows: 4, placeholder: '// un comando por línea\nweather niebla\ntime 6', value: gm.autoexec || '', onchange: (e) => setG('autoexec', e.target.value) })));
  }


  // Lo que este aparato se permite hacer. Es del DISPOSITIVO, no del proyecto:
  // el mismo proyecto abierto en un computador y en el celular tiene niveles distintos.
  dispositivoGroup() {
    const app = this.app, e = app.engine, info = e.gpuInfo || {}, pol = e.pol || {};
    const forzado = nivelForzado();
    const opciones = [{ value: '', label: `Automático (${NIVELES[info.nivelDetectado]?.etiqueta || '?'})` },
      ...Object.entries(NIVELES).map(([k, n]) => ({ value: k, label: n.etiqueta }))];
    const limites = [
      pol.pmrem ? 'entornos filtrados sí' : 'sin entornos filtrados (luz del cielo en armónicos esféricos)',
      pol.sombraMax ? `sombras hasta ${pol.sombraMax} px` : 'sin sombras',
      pol.sombrasPunto ? 'luces puntuales con sombra' : 'luces puntuales sin sombra',
      `resolución hasta ${pol.prMax}×`,
      pol.aDemanda ? 'el editor dibuja solo cuando algo cambia' : 'el editor dibuja siempre',
    ];
    return group('📱 Dispositivo',
      h('div', { class: 'gf' }, resumenGPU(info)),
      h('div', { class: 'gf' }, `Nivel en uso: ${NIVELES[e.nivel]?.etiqueta || e.nivel}${window.__nxSeguro ? ' (modo seguro)' : ''} — ${(info.motivos || []).join('; ')}.`),
      cell('Nivel', select(opciones, forzado, (v) => { forzarNivel(v); toast('Se aplica al recargar', 2500); this.refresh(); })),
      h('div', { class: 'gf' }, 'Con este nivel: ' + limites.join(' · ') + '. El proyecto pide; el dispositivo pone el techo.'),
      cell('Sombreado', select([{ value: '', label: `Automático (${sombreadoEnUso({ ...pol, sombreado: pol.sombreado }) === 'simple' && !sombreadoForzado() ? 'simple' : (pol.sombreado === 'simple' ? 'simple' : 'físico')})` }, { value: 'pbr', label: 'Físico (más fiel, más pesado)' }, { value: 'simple', label: 'Simple (liviano, para celulares)' }], sombreadoForzado(), (v) => { forzarSombreado(v); toast('Se aplica al recargar', 2500); this.refresh(); })),
      h('div', { class: 'gf' }, `En uso: ${sombreadoEnUso(pol) === 'simple' ? 'simple — brillo clásico, sin el modelo físico: compila y dibuja mucho más rápido en una GPU de celular' : 'físico — rugosidad y metal reales, el sombreador más pesado de la biblioteca'}.`),
      cell('Dibujar siempre', chk(e.siempre, (v) => { e.siempre = v; localStorage.setItem('nextco_dibujar_siempre', v ? '1' : '0'); })),
      h('div', { class: 'gf' }, 'Apagado, el editor quieto dibuja 4 veces por segundo en vez de 90: el celular no se calienta. Al jugar siempre dibuja a todo ritmo.'),
      bar(
        (forzado || window.__nxSeguro) ? btn('Recargar ahora', () => location.reload()) : null,
        window.__nxSeguro ? btn('Salir del modo seguro', () => { sessionStorage.removeItem('nx_seguro_sesion'); sessionStorage.removeItem('nx_safe'); location.reload(); }) : null,
        btn('Ver la caja negra', () => this.verCajaNegra(), 'mini')));
  }

  /** ventana simple con texto y botones, sin depender de la GPU */
  dialogo(titulo, texto, botones) {
    document.querySelector('.nx-dialogo')?.remove();
    const pre = h('pre', {}, texto);
    const caja = h('div', { class: 'nx-dialogo' }, h('div', { class: 'nx-dialogo-c' },
      h('b', {}, titulo), pre,
      h('div', { class: 'bar' }, ...botones.map(([t, fn]) => btn(t, () => { if (fn?.() !== false) caja.remove(); })))));
    document.body.appendChild(caja);
    return caja;
  }

  verCajaNegra() {
    const c = { fecha: Date.now(), motivo: 'consulta manual (no hubo caída)', nivel: this.app.engine.nivel, gpu: this.app.engine.gpuInfo?.gpu, familia: this.app.engine.gpuInfo?.familia, ua: navigator.userAgent, ops: cajaNegra.ops };
    const t = CajaNegra.informe(c);
    this.dialogo('Caja negra: últimas operaciones de la GPU', t, [
      ['Copiar', () => { navigator.clipboard?.writeText(t).then(() => toast('Copiado')).catch(() => toast('No se pudo copiar')); return false; }],
      ['Cerrar']]);
  }

  /** al arrancar, si la sesión anterior se cayó */
  informeCaida(c) {
    const t = CajaNegra.informe(c);
    this.dialogo('La sesión anterior perdió el contexto gráfico',
      'Abrí en MODO SEGURO: sin sombras, sin entornos y a menor resolución, para no repetir lo que la tumbó.\n\n' + t +
      '\n\nSi me mandas este informe puedo ver qué operación fue la última antes de la caída.', [
      ['Copiar informe', () => { navigator.clipboard?.writeText(t).then(() => toast('Informe copiado')).catch(() => toast('No se pudo copiar')); return false; }],
      ['Seguir en modo seguro'],
      ['Volver al modo normal', () => { sessionStorage.removeItem('nx_seguro_sesion'); location.reload(); }]]);
  }

  // ⚡ Optimización para Android: las técnicas clásicas de los motores 3D, cada
  // una con su interruptor y, las que necesitan precálculo, con su botón.
  perfGroup() {
    const app = this.app, s = app.settings;
    const p = (s.perf = normalizePerf(s.perf));
    const esc = app.currentScene();
    const res = resumenBake(esc);
    const set = (k, v) => { p[k] = v; app.changed(); this.refresh(); };
    const live = (k) => (v, fin) => { p[k] = v; if (fin) app.changed(); };
    const bake = (nombre, fn) => async () => {
      if (app.playing) return toast('Sal del juego para hornear');
      const e2 = app.currentScene();
      if (!e2) return toast('No hay escena abierta');
      toast(`${nombre}: empezando…`, 2000);
      try {
        const r = await fn((hechas, total) => { if (hechas % 40 === 0 || hechas === total) toast(`${nombre}: ${hechas}/${total}`, 1500); });
        e2.bake = { ...(e2.bake || {}), ...r.datos };
        app.changed();
        toast(r.msg, 5000);
        this.refresh();
      } catch (err) { console.warn(err); toast('No se pudo hornear: ' + err.message, 5000); }
    };
    return group('⚡ Optimización para Android',
      cell('Perfil', select([{ value: 'personalizado', label: 'Personalizado' }, ...Object.entries(PERF_PRESETS).map(([k, q]) => ({ value: k, label: q.label }))], p.preset,
        (v) => { const q = PERF_PRESETS[v]; if (q) Object.assign(p, q.v); p.preset = v; s.perf = normalizePerf(p); app.changed(); this.refresh(); toast(q ? `Perfil ${q.label}` : 'Ajustes a mano'); })),
      h('div', { class: 'gf' }, 'Un perfil enciende de una vez las técnicas que convienen a ese destino. Después puedes tocar cada una por separado.'),

      cell('1 · Caras traseras', select([{ value: 'auto', label: 'Como diga el material' }, { value: 'una', label: 'Una cara (más rápido)' }, { value: 'ambas', label: 'Las dos caras' }], p.backface, (v) => set('backface', v))),
      h('div', { class: 'gf' }, 'Una cara: el procesador gráfico descarta el polígono apenas ve que te da la espalda, antes de pintarlo. Lo recortado (hojas, rejas) se respeta siempre o se vería hueco.'),

      cell('3 · Campo de visión', chk(p.frustum, (v) => set('frustum', v))),
      h('div', { class: 'gf' }, 'No dibuja lo que quedó fuera de la pantalla. Casi gratis y siempre conviene.'),

      cell('2 · Oclusión por celdas', chk(p.occlusion, (v) => set('occlusion', v))),
      cell('Tamaño de celda', ...range(p.cell || 8, 3, 25, 1, live('cell'), (v) => Math.round(v) + ' m')),
      bar(btn(res.oclusion ? 'Volver a hornear la oclusión' : 'Hornear la oclusión…', bake('Oclusión', async (av) => {
        const { pvs, info } = await bakeOcclusion(app, { cell: p.cell || 8, onProgress: av });
        return { datos: { pvs }, msg: `Oclusión lista (${info.metodo === 'cpu' ? 'en la CPU' : 'en la GPU'}): celdas de ${info.celda} m, ${info.conDatos} con datos, ${info.promedio} de ${info.objetos} objetos visibles por celda (${info.ahorro}% menos)` };
      }))),
      h('div', { class: 'gf' }, res.oclusion ? `Horneado: ${res.oclusion}.` : 'Sin hornear. El motor mira desde el centro de cada celda en las seis direcciones y anota qué objetos se ven; al jugar dibuja solo esa lista. Es lo que más ahorra en interiores y en cerros.'),

      cell('4 · Niveles de detalle', chk(p.lod, (v) => set('lod', v))),
      p.lod ? cell('Simplifica desde', ...range(p.lodNear, 0.05, 0.9, 0.05, live('lodNear'), (v) => Math.round(v * 100) + '%')) : null,
      p.lod ? cell('Muy simple desde', ...range(p.lodFar, 0.1, 0.95, 0.05, live('lodFar'), (v) => Math.round(v * 100) + '%')) : null,
      h('div', { class: 'gf' }, 'Porcentajes de la distancia de dibujo. Al pasar cada umbral la malla se cambia por una versión con los vértices fundidos: de lejos no se nota y pesa una fracción.'),

      cell('5 · Carteles de lejanía', chk(p.impostor, (v) => set('impostor', v))),
      bar(btn(res.carteles ? 'Volver a hornear los carteles' : 'Hornear los carteles…', bake('Carteles', async (av) => {
        const { imp, info } = await bakeImpostors(app, { res: 128, onProgress: av });
        return { datos: { imp }, msg: `Carteles listos: ${info.hechos} objetos fotografiados a ${info.res} px` };
      }))),
      h('div', { class: 'gf' }, res.carteles ? `Horneado: ${res.carteles}.` : 'Sin hornear. Cada objeto se fotografía solo, de frente y sin fondo; de muy lejos ese plano lo reemplaza. Un polígono en vez de miles.'),

      cell('Ocultar lo diminuto', ...range(p.cullPx, 0, 40, 1, live('cullPx'), (v) => v ? Math.round(v) + ' px' : 'no')),
      h('div', { class: 'gf' }, 'Si un objeto ocupa menos que eso en pantalla, deja de dibujarse. A 8–14 px no se ve la diferencia y en un bosque se nota muchísimo.'),

      cell('Luces encendidas', ...range(p.maxLights, 0, 16, 1, live('maxLights'), (v) => v ? Math.round(v) : 'sin tope')),
      cell('De esas, con sombra', ...range(p.maxShadow, 0, 4, 1, live('maxShadow'), (v) => v ? Math.round(v) : 'sin tope')),
      h('div', { class: 'gf' }, 'Se quedan encendidas las más cercanas al jugador. Cada luz con sombra son seis vistas más del mundo: es lo más caro que hay en un celular.'),

      cell('6 · Luz horneada', chk(p.vertexLight, (v) => set('vertexLight', v))),
      bar(btn(res.luz ? 'Volver a hornear la luz' : 'Hornear la luz estática…', bake('Luz', async (av) => {
        const { vlight, info } = await bakeVertexLight(app, { voxel: 0.6, onProgress: av });
        return { datos: { vlight }, msg: `Luz horneada: ${info.objetos} objetos, ${info.vertices} vértices, ${info.luces} luces (${info.peso} KB)` };
      }))),
      h('div', { class: 'gf' }, res.luz ? `Horneado: ${res.luz}.` : 'Sin hornear. El sol y las luces fijas se calculan una vez y quedan guardados como color por vértice, con sus sombras. Al jugar el celular ya no los calcula.'),

      cell('Resolución adaptativa', chk(p.adaptive, (v) => set('adaptive', v))),
      p.adaptive ? cell('Cuadros a sostener', ...range(p.adaptiveFps, 20, 60, 5, live('adaptiveFps'), (v) => Math.round(v) + ' fps')) : null,
      p.adaptive ? cell('Resolución mínima', ...range(p.adaptiveMin, 0.25, 1, 0.05, live('adaptiveMin'), (v) => Math.round(v * 100) + '%')) : null,
      cell('Tope de cuadros', ...range(p.maxFps, 0, 120, 10, live('maxFps'), (v) => v ? Math.round(v) + ' fps' : 'libre')),
      h('div', { class: 'gf' }, 'Si el celular no da los cuadros pedidos, baja la resolución de a poco y la sube cuando sobra holgura. El tope evita que se caliente dibujando de más.'),

      bar(btn('Borrar el precálculo', () => {
        const e2 = app.currentScene(); if (!e2?.bake) return toast('No hay nada horneado');
        delete e2.bake; app.changed(); this.refresh(); toast('Precálculo borrado');
      }, 'mini')),
      h('div', { class: 'gf' }, 'Hornea de nuevo cada vez que muevas paredes, luces o el terreno: el precálculo queda viejo y puede esconder algo que sí se ve.'));
  }


  // Medición en vivo + diagnóstico: qué está costando caro y qué técnica lo arregla.
  render_rendimiento(body) {
    const app = this.app;
    const vivo = h('div', { class: 'gf', style: 'white-space:pre-wrap;font-family:ui-monospace,monospace;line-height:1.5' }, 'midiendo…');
    const pintar = () => {
      const i = app.engine.renderer.info;
      const o = app.play?.opt;
      const lineas = [
        `cuadros por segundo   ${app.engine.fps}`,
        `llamadas de dibujo    ${i.render.calls}`,
        `triángulos            ${i.render.triangles.toLocaleString('es')}`,
        `geometrías en memoria ${i.memory.geometries}`,
        `texturas en memoria   ${i.memory.textures}`,
        `programas de sombreado ${i.programs?.length ?? '—'}`,
        `resolución            ${app.engine.renderer.getPixelRatio().toFixed(2)}×`,
        `contexto gráfico      ${app.engine.contextLost ? '⚠ PERDIDO — recarga la página' : 'bien'}`,
        '',
        ...memoriaTexto(app),
      ];
      if (o) lineas.push('', `simplificados ${o.stats.lod} · carteles ${o.stats.cartel} · ocultos ${o.stats.ocultos}`, `celda de oclusión ${o.stats.celda} · luces activas ${o.stats.luces}`);
      vivo.textContent = lineas.join('\n');
    };
    pintar();
    this._perfT = setInterval(pintar, 500);

    const avisos = h('div', {});
    const analizar = () => {
      const s = app.settings, p = normalizePerf(s.perf), esc = app.currentScene();
      const ents = esc?.entities || [];
      const res = resumenBake(esc);
      const out = [];
      const nota = (nivel, txt2) => out.push(h('div', { class: 'gf', style: `border-left:3px solid ${nivel === 'alto' ? '#ff6a4a' : nivel === 'medio' ? '#ffb02a' : '#4ad07a'};padding-left:8px;margin:6px 0` }, txt2));

      const conSombra = ents.filter(d => d.type === 'luz' && d.light?.shadow && d.visible !== false).length;
      if (conSombra > 1 && p.maxShadow !== 1) nota('alto', `${conSombra} luces proyectan sombra. Cada una son seis vistas del mundo: en Android deja 1 con el tope de sombras.`);
      const pesados = ents.filter(d => d.mesh?.f?.length > 700);
      if (pesados.length && !p.lod) nota('alto', `${pesados.length} objeto(s) pasan de 700 caras y no hay niveles de detalle. Enciende "4 · Niveles de detalle".`);
      if (!res.oclusion && p.occlusion) nota('alto', 'La oclusión está encendida pero sin hornear: ahora mismo no hace nada. Toca "Hornear la oclusión".');
      if (!res.carteles && p.impostor) nota('medio', 'Los carteles están encendidos pero sin hornear: el último nivel de detalle será la malla simplificada.');
      if (!res.luz && p.vertexLight) nota('medio', 'La luz horneada está encendida pero sin hornear: las luces se siguen calculando en vivo.');
      if (p.backface === 'ambas') nota('medio', 'Estás dibujando las dos caras de todo: el doble de trabajo por polígono. Usa "Una cara" salvo que veas huecos.');
      if ((s.drawDistance || 600) > 900 && !p.occlusion) nota('medio', `Dibujas hasta ${s.drawDistance} m sin oclusión. Hornea la oclusión o baja la distancia y tapa el borde con niebla.`);
      const parts = ents.filter(d => d.particles?.enabled).reduce((a, d) => a + (d.particles.max || 0), 0);
      if (parts > 700) nota('medio', `${parts} partículas declaradas entre todos los emisores. En gama baja apunta a menos de 500.`);
      const repes = new Map();
      for (const d of ents) if (d.mesh?.f?.length) { const k = d.mesh.f.length + ':' + (d.mats || []).join(','); repes.set(k, (repes.get(k) || 0) + 1); }
      const masRepetido = [...repes.values()].sort((a, b) => b - a)[0] || 0;
      if (masRepetido >= 6) nota('medio', `Hay ${masRepetido} copias de una misma malla. Fundirlas en un solo objeto baja las llamadas de dibujo de golpe.`);
      if (p.preset === 'pc' && !p.occlusion && !p.lod) nota('medio', 'Perfil PC: ninguna técnica encendida. Si esto va a Android, parte por el perfil "Android (recomendado)".');
      if (!out.length) nota('bien', 'No veo nada caro en esta escena con los ajustes actuales.');
      nota('bien', `Resumen: ${ents.length} objetos · ${ents.filter(d => d.type === 'luz').length} luces · precálculo: oclusión ${res.oclusion || 'no'}, carteles ${res.carteles || 'no'}, luz ${res.luz || 'no'}.`);
      avisos.replaceChildren(...out);
    };
    analizar();

    body.append(
      group('Medición en vivo', vivo,
        h('div', { class: 'gf' }, 'Las llamadas de dibujo son lo que más pesa en un celular: cada una es una orden al procesador gráfico. Mídelo jugando, no en el editor.')),
      group('Diagnóstico de la escena', avisos, bar(btn('Analizar de nuevo', analizar))),
      group('Atajos', bar(btn('Ajustes de optimización…', () => this.open('scene')), btn('Jugar para medir', () => app.playing ? app.stopPlay() : app.startPlay()))));
  }

  async importJSON(file) {
    if (!file) return;
    try {
      toast('Importando…');
      const id = await importPackage(file, { name: stripExt(file.name).replace(/_web$/, '') });
      await this.app.openProject(id);
      toast('Proyecto importado con sus recursos');
    } catch (e) { toast('Error: ' + e.message, 4000); }
  }
  // ---------- exportar / compilar / recibir (sin descargas en Acode: core/deliver.js) ----------
  async exportPackageUI(pid = this.app.projectId) {
    toast('Empaquetando el proyecto…');
    try { const r = await exportPackage(this.app, pid); deliver(r.blob, r.name, { note: `${r.manifest.scenes} escena(s) · ${r.manifest.assets.length} recurso(s)` }); }
    catch (e) { console.error(e); toast('No se pudo exportar: ' + e.message, 4000); }
  }
  receiveUI() {
    receiveByClipboard(async (blob, name) => {
      if (/\.(nextco|json)$/i.test(name)) {
        try { const id = await importPackage(blob, { name: stripExt(name) }); this.app.hub?.open ? this.app.hub.render() : await this.app.openProject(id); toast('Proyecto recibido: ' + stripExt(name)); }
        catch (e) { toast('Error: ' + e.message, 4000); }
      } else deliver(blob, name);
    });
  }
  installUI() {
    const ev = window._nxInstall;
    if (ev) { ev.prompt(); ev.userChoice.finally(() => { window._nxInstall = null; }); return; }
    if (ENV.webview) return showOpenInChrome();
    toast(matchMedia('(display-mode: standalone)').matches ? 'Nextco ya está instalado como app' : 'En Chrome: menú ⋮ › Instalar app', 4000);
  }
  render_compilar(body) {
    const app = this.app, sc = app.sceneById(app.proj?.start), out = h('pre', { class: 'hub-log' });
    const log = (t) => { out.textContent += t + '\n'; out.scrollTop = out.scrollHeight; };
    body.append(group('🌐 Compilar juego web',
      h('div', { class: 'gf' }, `Crea un .zip con el motor y "${app.projectName}" listo para publicar: arranca en la escena inicial (${sc?.name || '—'}) sin editor, en celulares y PC.`),
      cell('Escenas', h('span', { class: 'val' }, String(app.buildScenes.length))),
      bar(btn('🌐 Compilar', async (e) => {
        e.currentTarget.disabled = true; out.textContent = '';
        try { const r = await buildGame(app, app.projectId, log); log(`Listo: ${r.name} (${(r.blob.size / 1048576).toFixed(1)} MB)`); deliver(r.blob, r.name, { note: 'juego web' }); }
        catch (err) { console.error(err); log('Error: ' + err.message); }
        e.currentTarget.disabled = false;
      }, 'blue')), out,
      footer('Publicar: sube el .zip a un sitio de juegos web (como proyecto HTML que se juega en el navegador) o su contenido a cualquier hosting estático. Para probarlo en el celular: descomprímelo, ábrelo en Acode y ejecuta index.html.')));
    body.append(this.apkGroup(out, log));
  }

  // ---------- APK de Android: se arma y se firma aquí mismo (core/apk.js) ----------
  apkGroup(out, log) {
    const app = this.app, proj = app.proj || {};
    const st = { editor: false, title: app.projectName, orientation: proj.apk?.orientation || 'horizontal', icon: null, iconName: '' };
    const gameCfg = () => (proj.apk = proj.apk || {});
    let pkgIn, titleIn, orientSel, iconLbl;
    const wrap = h('div');
    const draw = () => {
      const cfg = st.editor ? editorCfg() : gameCfg();
      const defPkg = st.editor ? 'com.nextco.editor' : (cfg.package || pkgFrom(st.title));
      titleIn = txt(st.title, (v) => { st.title = v.trim() || st.title; if (!cfg.package && !st.editor) pkgIn.value = pkgFrom(st.title); });
      pkgIn = txt(cfg.package || defPkg, () => {});
      orientSel = select([{ value: 'horizontal', label: 'Horizontal' }, { value: 'vertical', label: 'Vertical' }, { value: 'libre', label: 'Libre (gira)' }], st.editor ? 'libre' : st.orientation, (v) => { st.orientation = v; });
      iconLbl = h('span', { class: 'val' }, st.iconName || (st.editor ? 'Logo de Nextco' : (projects.thumb(app.projectId) ? 'Miniatura del proyecto' : 'Logo de Nextco')));
      const next = (cfg.versionCode || 0) + 1;
      wrap.replaceChildren(
        cell('Compilar', select([{ value: 'juego', label: `Este juego (${app.projectName})` }, { value: 'editor', label: 'Nextco completo (el editor)' }], st.editor ? 'editor' : 'juego', (v) => { st.editor = v === 'editor'; st.title = st.editor ? 'Nextco' : app.projectName; st.icon = null; st.iconName = ''; draw(); })),
        cell('Nombre', titleIn), cell('Paquete', pkgIn), cell('Orientación', orientSel),
        cell('Ícono', iconLbl, btn('Elegir…', () => pickIcon())),
        cell('Versión', h('span', { class: 'val' }, `1.${next} (código ${next})`)),
        cell('Firma', h('span', { class: 'val' }, cfg.key ? `propia · creada ${new Date(cfg.key.created).toLocaleDateString('es-CL')}` : 'se crea al compilar'), cfg.key ? btn('Exportar', () => deliver(new Blob([JSON.stringify(cfg.key)], { type: 'application/json' }), `firma_${(cfg.package || defPkg)}.json`)) : null),
        bar(btn('📱 Compilar APK', (e) => run(e.currentTarget), 'blue')),
        footer(st.editor
          ? 'Crea la app de Nextco para instalar en Android: el editor completo, que también compila APKs. Funciona sin internet.'
          : 'Crea una app de Android con tu juego: arranca en la escena inicial, a pantalla completa y sin internet. Para actualizarla, vuelve a compilar: el número de versión sube solo. Guarda la firma (Exportar): sin ella no se puede actualizar una app ya instalada.'));
    };
    const editorCfg = () => { let c = {}; try { c = JSON.parse(localStorage.getItem('nextco_apk_editor') || '{}'); } catch { c = {}; } return c; };
    const saveCfg = (cfg) => { if (st.editor) localStorage.setItem('nextco_apk_editor', JSON.stringify(cfg)); else { proj.apk = cfg; app.saveLocal(true); } };
    const pkgFrom = (t) => this._apkMod ? this._apkMod.packageFor(t) : 'com.nextco.' + (String(t).toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') || 'juego');
    const pickIcon = () => {
      const inp = h('input', { type: 'file', accept: 'image/*', style: 'display:none' });
      inp.onchange = () => { const f = inp.files[0]; inp.remove(); if (f) { st.icon = f; st.iconName = f.name; iconLbl.textContent = f.name; } };
      document.body.append(inp); inp.click();
    };
    const defaultIcon = async () => {
      const thumb = !st.editor && projects.thumb(app.projectId);
      const url = thumb || 'icons/nextco-512.png';
      return (await fetch(url)).blob();
    };
    const run = async (button) => {
      button.disabled = true; out.textContent = '';
      try {
        const m = this._apkMod = this._apkMod || await import('../core/apk.js');
        const cfg = st.editor ? editorCfg() : { ...gameCfg() };
        const pkg = pkgIn.value.trim();
        if (!m.validPackage(pkg)) throw new Error(`Paquete no válido: "${pkg}". Usa minúsculas y puntos, por ejemplo com.nextco.mijuego`);
        if (cfg.package && cfg.package !== pkg && cfg.key) log('Aviso: cambiaste el paquete; Android lo tratará como otra app distinta.');
        if (!cfg.key) { log('Creando la firma del juego…'); cfg.key = await m.createSigningKey(st.title); }
        cfg.package = pkg; cfg.orientation = st.editor ? 'libre' : st.orientation; cfg.versionCode = (cfg.versionCode || 0) + 1;
        const r = await buildApkFor(app, app.projectId, {
          editor: st.editor, title: st.title, package: pkg, orientation: st.editor ? 'libre' : st.orientation,
          versionCode: cfg.versionCode, versionName: '1.' + cfg.versionCode, key: cfg.key, icon: st.icon || await defaultIcon(),
        }, log);
        saveCfg(cfg);
        log(`Listo: ${r.name} (${(r.blob.size / 1048576).toFixed(1)} MB) · ${r.info.package} · versión 1.${cfg.versionCode}`);
        deliver(r.blob, r.name, { note: 'app Android', apk: true });
        draw();
      } catch (err) { console.error(err); log('Error: ' + err.message); }
      button.disabled = false;
    };
    draw();
    return group('📱 Compilar APK (Android)', wrap);
  }

  // ======================= INSPECTOR (componentes) =======================
  render_inspector(body, selId = this.app.selected) {
    const app = this.app, g = app.objects.get(selId);
    if (!g) {
      body.append(h('div', { class: 'ins-empty' },
        h('div', { class: 'glyph huge' }, 'ⓘ'),
        h('p', {}, 'Nada seleccionado'),
        h('p', { class: 'dim' }, 'Toca un objeto en la vista 3D o en la Jerarquía para ver y editar sus componentes.'),
        bar(btn('Mundo y cielo…', () => this.open('scene')), btn('Crear objeto…', () => this.open('create')))));
      return;
    }
    const d = g.userData.entity, id = d.id;
    const upd = (rebuild = false) => app.updateEntity(id, { rebuild });
    const updH = () => { upd(); this.renderHierarchy(); };
    const uvRebuild = () => d.uvMundo && (d.type === 'cubo' || d.type === 'plano');

    // encabezado del Inspector: [icono] [✓ activo] [nombre] / Tag · Oculto en editor
    body.append(h('div', { class: 'ins-head' },
      h('div', { class: 'ih-row' },
        h('span', { class: 'glyph' }, TYPES[d.type]?.icon),
        chk(d.visible !== false, (v) => { d.visible = v; updH(); }),
        h('input', { type: 'text', class: 'ih-name', value: d.name, onchange: (e) => { d.name = e.target.value || 'Objeto'; updH(); } })),
      h('div', { class: 'ih-row' },
        h('label', {}, 'Tag'),
        h('input', { type: 'text', class: 'ih-tag', list: 'taglist', value: d.tag, onchange: (e) => { d.tag = e.target.value || 'Untagged'; updH(); } }), h('datalist', { id: 'taglist' }, TAGS.map(t => h('option', { value: t }))),
        h('label', { class: 'ih-chk' }, chk(d.editorHidden, (v) => { d.editorHidden = v; updH(); }), 'Oculto en editor')),
      h('div', { class: 'ih-sub' }, `${TYPES[d.type]?.label} · ${id}`)));
    if (d.clase) body.append(app.reutil.grupo(d) || '');

    // con padre, los valores son locales (relativos al padre)
    this.vecRefs = { id };
    const parentId = app.tree.parentOf(id), parentEnt = parentId && app.tree.ent(parentId);
    const vec = (key, step) => {
      const inputs = app.tree.local(d)[key].map((v, i) => num(v, (nv) => {
        const loc = app.tree.local(d); loc[key][i] = nv; app.tree.setLocal(d, loc);
        upd(key === 'scl' && uvRebuild());
      }, step));
      this.vecRefs[key] = inputs;
      return h('div', { class: 'vec' }, ...inputs.flatMap((inp, i) => [h('span', { class: 'axis a' + i }, 'XYZ'[i]), inp]));
    };
    body.append(group('✥ Transform', cell('Posición', vec('pos', 0.1)), cell('Rotación', vec('rot', 5)), cell('Escala', vec('scl', 0.1)),
      parentEnt ? h('div', { class: 'gf' }, `Valores locales, relativos al padre: `, h('a', { href: '#', onclick: (e) => { e.preventDefault(); app.select(parentId); } }, `${TYPES[parentEnt.type]?.icon || ''} ${parentEnt.name}`), ' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); this.unparent(id); } }, 'Soltar del padre')) : null));
    const ref = !['mapa', 'terreno'].includes(d.type) ? mapRef(app) : null;
    if (ref) body.append(this.geoGroup(g, d, ref, upd));

    const ap = [];
    const usesMat = MESH_TYPES.includes(d.type) && Array.isArray(d.mats) && d.mats.length;
    if ((MESH_TYPES.includes(d.type) && !usesMat) || ['salida', 'enemigo', 'sprite', 'pickup', 'luz', 'trigger'].includes(d.type)) ap.push(cell('Color', color(d.color, (v) => { d.color = v; upd(true); })));
    if (usesMat) {
      if (d.type === 'cubo' || d.type === 'plano') ap.push(cell('UV en mundo', chk(d.uvMundo, (v) => { d.uvMundo = v; upd(true); })));
      if (d.type === 'escalera') ap.push(cell('Peldaños', num(d.steps || 5, (v) => { d.steps = Math.max(2, Math.round(v)); upd(true); }, 1)));
    } else if (MESH_TYPES.includes(d.type)) {
      ap.push(bar(btn('● Usar un material (metal, rugosidad, brillo…)', () => { ensureMats(d); upd(true); this.renderInspector(true); }, 'blue')));
      ap.push(
        cell('Textura', select([{ value: '', label: 'Ninguna' }, { group: 'Procedurales', items: PROC_TEXTURES.map(t => ({ value: t, label: t })) }, { group: 'Mis imágenes', items: assets.list('image').map(a => ({ value: 'img:' + a.id, label: a.name })) }], d.texture, (v) => { d.texture = v; upd(true); })),
        cell('Repetición', h('div', { class: 'vec' }, h('span', { class: 'axis' }, 'U'), num(d.tile[0], (v) => { d.tile[0] = v; upd(true); }), h('span', { class: 'axis' }, 'V'), num(d.tile[1], (v) => { d.tile[1] = v; upd(true); }))));
      if (d.type === 'cubo' || d.type === 'plano') ap.push(cell('UV en mundo', chk(d.uvMundo, (v) => { d.uvMundo = v; upd(true); })));
      if (d.type === 'escalera') ap.push(cell('Peldaños', num(d.steps || 5, (v) => { d.steps = Math.max(2, Math.round(v)); upd(true); }, 1)));
    }
    if (d.type === 'luz') ap.push(cell('Intensidad', num(d.light.intensity, (v) => { d.light.intensity = v; upd(true); }, 0.5)), cell('Alcance', num(d.light.distance, (v) => { d.light.distance = v; upd(true); }, 1)), cell('Proyectar sombras', chk(!!d.light.shadow, (v) => { d.light.shadow = v; upd(true); })), d.light.shadow ? h('div', { class: 'gf' }, 'Cada luz con sombras dibuja la escena 6 veces más: úsalas pocas, sobre todo en celulares.') : null);
    if (d.type === 'malla') ap.push(
      cell('Sombreado', select([{ value: 'plano', label: 'Plano (caras)' }, { value: 'suave', label: 'Suave' }, { value: 'auto', label: 'Suave automático (30°)' }], !d.mesh.smooth ? 'plano' : (d.mesh.smoothAngle ?? 180) < 180 ? 'auto' : 'suave', (v) => { if (v === 'plano') { delete d.mesh.smooth; delete d.mesh.smoothAngle; } else { d.mesh.smooth = true; d.mesh.smoothAngle = v === 'auto' ? 30 : 180; } this.app.worldEd.meshG === g ? this.app.worldEd.rebuildMeshVisual(g, true) : upd(true); this.app.changed(); })),
      h('div', { class: 'gf' }, `${(d.mesh?.v.length || 0) / 3} vértices · ${d.mesh?.f.length || 0} caras · ${d.mats?.length || 1} material(es). Sin UV propias, las texturas se proyectan por cara (1 repetición cada 2 m).`),
      bar(btn('◇ Editar vértices y caras', () => this.app.worldEd.open('malla'), 'blue')));
    if (ap.length) body.append(group(d.type === 'luz' ? '☼ Luz' : d.type === 'malla' ? '◇ Malla editable' : '◧ Renderer', ...ap));
    if (d.type === 'malla' || usesMat) body.append(...materialGroup(this, g, d));
    if (MESH_TYPES.includes(d.type) || d.type === 'malla' || d.type === 'modelo' || d.type === 'terreno') body.append(group('◑ Sombras',
      cell('Proyecta sombra', chk(d.shadow?.cast ?? true, (v) => { d.shadow = { ...(d.shadow || {}), cast: v }; app.changed(); })),
      cell('Recibe sombra', chk(d.shadow?.receive ?? true, (v) => { d.shadow = { ...(d.shadow || {}), receive: v }; app.changed(); }))));
    if (d.type === 'malla') body.append(this.app.worldEd.modifiersGroup(g));
    if (d.type === 'terreno') {
      const T = d.terrain || (d.terrain = { size: 128, res: 1, mat: 'pasto' }), surf = g.userData.city?.surface;
      body.append(group('⛰ Terreno',
        cell('Tamaño', select([32, 64, 128, 256, 512].map(v => ({ value: String(v), label: `${v} × ${v} m` })), String(T.size), (v) => { T.size = +v; if (T.size / T.res > 512) T.res = T.size / 512; upd(true); })),
        cell('Detalle', select([0.5, 1, 2, 4].map(v => ({ value: String(v), label: `1 vértice cada ${v} m` })), String(T.res), (v) => { T.res = +v; if (T.size / T.res > 512) { T.res = T.size / 512; this.toast('Demasiados vértices para un celular: se ajustó el detalle'); } upd(true); })),
        cell('Material base', select(Object.entries(PAINT_MATERIALS).map(([k, m]) => ({ value: k, label: m.name })), T.mat || 'pasto', (v) => { T.mat = v; upd(true); })),
        h('div', { class: 'gf' }, `${surf ? surf.hf.cols + '×' + surf.hf.rows + ' vértices. ' : ''}Al cambiar el tamaño se conserva la forma esculpida. El material base se ve donde no has pintado.`),
        bar(btn('🖌 Esculpir y pintar', () => this.app.worldEd.open('esculpir'), 'blue'),
          btn('Aplanar todo', () => { if (!surf || !confirm('¿Aplanar todo el terreno?')) return; surf.hf.h.fill(0); surf.markDirty([surf.hf.x0, surf.hf.z0, -surf.hf.x0, -surf.hf.z0]); surf.flush(true); surf.scheduleSave(); }),
          btn('Borrar pintura', () => { if (!surf || !confirm('¿Borrar toda la pintura?')) return; surf.paint.ctx.drawImage(surf.paint.orig, 0, 0); surf.paint.tex.needsUpdate = true; surf.scheduleSave(); }))));
    }
    if (!['luz', 'spawn', 'vacio', 'enemigo', 'npc', 'pickup', 'salida', 'sprite', 'video', 'trigger', 'particulas', 'mapa', 'camara', 'terreno', 'quad', 'vehiculo', 'vida', 'mision', 'calle', 'semaforo'].includes(d.type)) {
      body.append(group('▣ Collider', cell('Sólido', chk(d.solid, (v) => { d.solid = v; upd(); })), d.type === 'rampa' ? h('div', { class: 'gf' }, 'Rampa caminable (rota solo en Y).') : null));
    }
    if (d.type === 'spawn') body.append(playerGroup(this, d, upd));
    if ((d.type === 'enemigo' && d.enemy.cuerpo !== 'persona') || d.type === 'sprite') body.append(spriteGroup(this, d, upd));
    if (d.type === 'enemigo') body.append(group('👹 Enemigo',
      cell('Vida', num(d.enemy.hp, (v) => { d.enemy.hp = v; upd(); }, 1)),
      cell('Velocidad', num(d.enemy.speed, (v) => { d.enemy.speed = v; upd(); }, 0.1)),
      cell('Daño', num(d.enemy.damage, (v) => { d.enemy.damage = v; upd(); }, 1)),
      cell('Visión', num(d.enemy.range, (v) => { d.enemy.range = v; upd(); }, 1), h('span', { class: 'val' }, 'm')),
      cell('Cuerpo', select([{ value: '', label: 'Dibujo (imagen)' }, { value: 'persona', label: 'Persona 3D' }], d.enemy.cuerpo || '', (v) => { d.enemy.cuerpo = v; d.scl = v ? [1, 1, 1] : [1.4, 1.8, 1]; upd(true); this.renderInspector(); })),
      ...(d.enemy.cuerpo === 'persona' ? [['Ropa', 'ropa'], ['Pantalón', 'pantalon'], ['Piel', 'piel'], ['Pelo', 'pelo']].map(([l, k]) => cell(l, color(d.enemy[k] || ENEMIGO_COLORES[k], (v) => { d.enemy[k] = v; upd(true); }))) : []),
      cell('Voz', select([{ value: '', label: 'Demonio' }, { value: 'zombi', label: 'Quejidos' }], d.enemy.voz || '', (v) => { d.enemy.voz = v; upd(); }))));
    if (d.type === 'npc') {
      const N = (d.npc = { ...NPC_DEFAULTS, ...(d.npc || {}) }), n = (k, max, paso) => num(N[k], (v) => { N[k] = Math.max(0, Math.min(max, v)); upd(); }, paso), piel = (k) => color(N[k], (v) => { N[k] = v; upd(true); });
      body.append(group('🧑 NPC',
        cell('Frases', txt(N.frase, (v) => { N.frase = v; upd(); })),
        cell('Velocidad', n('velocidad', 20, 0.1), h('span', { class: 'val' }, 'm/s')), cell('Radio del paseo', n('radio', 200, 1), h('span', { class: 'val' }, 'm')),
        cell('Espera', n('espera', 600, 1), h('span', { class: 'val' }, 's')), cell('Te nota a', n('cerca', 100, 0.5), h('span', { class: 'val' }, 'm')),
        ...(d.asset ? [] : [cell('Ropa', piel('ropa')), cell('Pantalón', piel('pantalon')), cell('Piel', piel('piel')), cell('Pelo', piel('pelo'))]),
        cell('Imagen propia', select([{ value: '', label: 'Ninguna (persona 3D)' }, ...assets.list('image').map(a => ({ value: a.id, label: a.name }))], d.asset || '', (v) => { d.asset = v; d.sprite = { ...(d.sprite || {}), billboard: 'vertical' }; upd(true); this.renderInspector(); })),
        h('div', { class: 'gf' }, 'Acércate y toca ✋ para hablarle. Separa varias frases con | y dirá una distinta cada vez.')));
    }
    if (d.type === 'enemigo' || d.type === 'npc') body.append(bar(btn('👣 Ver por dónde puede caminar', () => app.verCaminar.alternar(), app.verCaminar.on ? 'on' : '')));
    if (d.type === 'pickup') body.append(group('✚ Pickup',
      cell('Tipo', select([{ value: 'salud', label: 'Salud' }, { value: 'municion', label: 'Munición' }], d.pickup.kind, (v) => { d.pickup.kind = v; upd(true); })),
      cell('Cantidad', num(d.pickup.amount, (v) => { d.pickup.amount = v; upd(); }, 5))));
    if (d.type === 'vehiculo') {
      const v = (d.vehicle ||= { kind: 'sedan', color: '', locked: false });
      body.append(group('🚗 Vehículo',
        cell('Modelo', select(Object.entries(VEHICLE_KINDS).map(([k, x]) => ({ value: k, label: x.label })), v.kind, (x) => { v.kind = x; d.name = VEHICLE_KINDS[x].label; upd(true); this.renderInspector(); })),
        cell('Velocidad máxima', num(v.speed || VEHICLE_KINDS[v.kind].speed, (x) => { v.speed = Math.max(1, Math.min(90, x)); upd(); this.renderInspector(); }, 1), h('span', { class: 'val' }, 'm/s'), v.speed ? btn('Original', () => { delete v.speed; upd(); this.renderInspector(); }, 'mini') : null),
        cell('Aceleración', num(v.acc || VEHICLE_KINDS[v.kind].acc, (x) => { v.acc = Math.max(0.5, Math.min(60, x)); upd(); this.renderInspector(); }, 0.5), v.acc ? btn('Original', () => { delete v.acc; upd(); this.renderInspector(); }, 'mini') : null),
        cell('Color', color(v.color || '#c8332b', (x) => { v.color = x; upd(true); }), btn('🎲', () => { v.color = CAR_COLORS[Math.random() * CAR_COLORS.length | 0]; upd(true); this.renderInspector(); }, 'mini'), v.color ? btn('Original', () => { v.color = ''; upd(true); this.renderInspector(); }, 'mini') : null),
        cell('Con llave', chk(v.locked, (x) => { v.locked = x; upd(); })),
        h('div', { class: 'gf' }, `Vel. máx ${Math.round((v.speed || VEHICLE_KINDS[v.kind].speed) * 3.6)} km/h. En juego: acércate y toca ✋ (E en PC) para subir. Joystick = acelerar/doblar, ✸ = freno de mano, ⤒ = bocina, » = turbo.`)));
    }
    if (d.type === 'calle') {
      const c = (d.calle ||= {}), v = datosCalle(d), pon = (k) => (x) => { c[k] = x; upd(); this.renderInspector(); }, km = (x) => Math.round(x * 3.6);
      const de = (tipos, k, nada) => select([{ value: '', label: nada }, ...clases().filter(q => tipos.includes(q.d.type)).map(q => ({ value: q.id, label: '⬡ ' + q.n }))], c[k] || '', pon(k));
      body.append(group('🛣 Calle', bar(btn('✎ Dibujar la calle', () => app.traza.abrir(d.id), 'blue')),
        cell('Sentido', select([{ value: 'doble', label: 'Doble (dos sentidos)' }, { value: 'unico', label: 'Único (hacia el último punto)' }], v.sentido, pon('sentido'))),
        v.unico ? cell('Dirección', btn('⇄ Invertir', () => { c.pts.reverse(); upd(); }, 'mini')) : null,
        cell(v.unico ? 'Carriles' : 'Carriles por lado', num(v.carriles, (x) => pon('carriles')(Math.max(1, Math.min(3, Math.round(x)))), 1)),
        cell('Ancho del carril', num(v.ancho, (x) => pon('ancho')(Math.max(2.4, Math.min(6, x))), 0.1), h('span', { class: 'val' }, 'm')),
        cell('Vereda', num(v.vereda, (x) => pon('vereda')(Math.max(0, Math.min(8, x))), 0.5), h('span', { class: 'val' }, 'm (0 = sin vereda)')),
        cell('Curvas', num(v.curva, (x) => pon('curva')(Math.max(0, Math.min(40, x))), 1), h('span', { class: 'val' }, 'm de radio'))));
      body.append(group('🚗 Tráfico',
        cell('Velocidad', num(km(v.velocidad), (x) => pon('velocidad')(Math.round(Math.max(4, Math.min(140, x)) / 3.6 * 100) / 100), 5), h('span', { class: 'val' }, 'km/h')),
        cell('Autos', num(v.autos, (x) => pon('autos')(Math.max(0, Math.min(40, Math.round(x)))), 1)), cell('Tipo de auto', de(CLASES_AUTO, 'claseAuto', 'Variados')),
        cell('Peatones', num(v.gente, (x) => pon('gente')(Math.max(0, Math.min(40, Math.round(x)))), 1)), cell('Tipo de peatón', de(['npc'], 'claseGente', 'Variados')),
        h('div', { class: 'gf' }, `Entre todas las calles se ven hasta ${TOPE_AUTOS} autos y ${TOPE_GENTE} peatones a la vez, cerca del jugador. Donde dos calles se tocan hay un cruce. Para que un auto o un peatón tenga su propia lógica, haz una clase con él y elígela aquí.`)));
    }
    if (d.type === 'semaforo') {
      const s = (d.semaforo ||= { ...SEMAFORO_DEFAULTS }), D = g.userData.semaforo?.destino;
      body.append(group('🚦 Semáforo',
        cell('Verde', num(s.verde, (x) => { s.verde = Math.max(2, Math.min(120, x)); upd(); }, 1), h('span', { class: 'val' }, 's por lado')),
        cell('Amarillo', num(s.amarillo, (x) => { s.amarillo = Math.max(1, Math.min(10, x)); upd(); }, 0.5), h('span', { class: 'val' }, 's')),
        h('div', { class: 'gf' }, D ? (D.n ? `Atiende un cruce de ${D.n.grado} calles. Los postes se ponen solos.` : 'Atiende un paso de peatones.') + ' En su Lógica puedes cambiarlo de turno, ponerlo en rojo o dejarlo intermitente.' : '⚠ No está cerca de un cruce ni de un paso de peatones. Acércalo a menos de 16 m.')));
    }
    if (d.type === 'vida') {
      const L = (d.life ||= { ...LIFE_DEFAULTS });
      body.append(group('🏙 Ciudad viva',
        cell('Autos de tráfico', num(L.traffic, (x) => { L.traffic = Math.max(0, Math.min(40, Math.round(x))); upd(); }, 1)),
        cell('Peatones', num(L.peds, (x) => { L.peds = Math.max(0, Math.min(60, Math.round(x))); upd(); }, 1)),
        cell('Policía y estrellas', chk(L.police, (x) => { L.police = x; upd(); })),
        cell('Sensibilidad policial', num(L.heatMul ?? 1, (x) => { L.heatMul = Math.max(0, x); upd(); }, 0.1)),
        cell('Billetes en la calle', num(L.money, (x) => { L.money = Math.max(0, Math.min(60, Math.round(x))); upd(); }, 1)),
        cell('Dinero inicial', num(L.startMoney, (x) => { L.startMoney = Math.max(0, x); upd(); }, 10)),
        h('div', { class: 'gf' }, 'Usa las calles del Mapa OSM de la escena: el tráfico circula por la derecha, los peatones por las veredas y escaleras. Disparar o atropellar sube las ★; si no te ven un rato, bajan. Textos para el Lienzo: {dinero} {estrellas} {mision} {velocidad} {vehiculo} {distancia} {tiempoMision}.')));
    }
    if (d.type === 'mision') {
      const M = (d.mission ||= { ...MISSION_DEFAULTS });
      body.append(group('❗ Misión',
        cell('Orden', num(M.order, (x) => { M.order = Math.round(x); upd(); }, 1)),
        cell('Título', txt(M.title, (x) => { M.title = x; d.name = 'Misión ' + M.order + ': ' + x; upd(); })),
        cell('Objetivo', txt(M.text, (x) => { M.text = x; upd(); })),
        cell('Tipo', select(Object.entries(MISSION_KINDS).map(([k, l]) => ({ value: k, label: l })), M.kind, (x) => { M.kind = x; upd(); this.renderInspector(); })),
        M.kind === 'escapar' ? cell('Estrellas al empezar', num(M.stars, (x) => { M.stars = Math.max(1, Math.min(5, Math.round(x))); upd(); }, 1)) : null,
        M.kind === 'dinero' ? cell('Meta', num(M.goal, (x) => { M.goal = Math.max(0, x); upd(); }, 50)) : null,
        ['llegar', 'conducir'].includes(M.kind) ? cell('Radio', num(M.radius, (x) => { M.radius = Math.max(1, x); upd(true); }, 1), h('span', { class: 'val' }, 'm')) : null,
        cell('Recompensa', num(M.reward, (x) => { M.reward = Math.max(0, x); upd(); }, 50)),
        cell('Tiempo límite', num(M.time, (x) => { M.time = Math.max(0, x); upd(); }, 10), h('span', { class: 'val' }, 's (0 = sin límite)')),
        cell('Última (gana el juego)', chk(M.final, (x) => { M.final = x; upd(); })),
        h('div', { class: 'gf' }, 'Las misiones se activan una tras otra según su orden; solo se ve el marcador de la activa. Al cumplirla emite el evento global "mision_N".')));
    }
    if (d.type === 'objeto') {
      const it = ITEMS[d.item?.id];
      body.append(group('◇ Objeto recogible',
        h('div', { class: 'card' }, h('img', { class: 'glyph big', style: 'image-rendering:pixelated;padding:3px', src: itemIconURL(d.item?.id in ITEMS ? d.item.id : 'gema') }), h('div', { class: 'two' }, h('b', {}, it?.name || '?'), h('small', {}, it ? `${CATEGORIES[it.cat].label} · ${it.desc}` : ''))),
        cell('Objeto', select(Object.entries(CATEGORIES).map(([ck, c]) => ({ group: c.label, items: Object.entries(ITEMS).filter(([, x]) => x.cat === ck).map(([k, x]) => ({ value: k, label: x.name })) })), d.item.id, (v) => { d.item.id = v; d.name = ITEMS[v].name; upd(true); this.renderInspector(); })),
        cell('Cantidad', num(d.item.qty || 1, (v) => { d.item.qty = Math.max(1, Math.round(v)); upd(); }, 1)),
        h('div', { class: 'gf' }, 'El jugador lo recoge al pasar encima o mirándolo con ✋. Se guarda en la rueda de 12 ranuras de los lentes.')));
    }
    if (d.type === 'mapa') {
      const city = g.userData.city, D = city?.data, m = d.map;
      const opt = (k, label) => cell(label, chk(m[k] !== false, (v) => { m[k] = v; upd(true); this.toast('Reconstruyendo el mapa…'); }));
      body.append(group('🗺 Mapa OSM',
        D ? h('div', { class: 'card' }, h('span', { class: 'glyph big' }, '🗺'), h('div', { class: 'two' }, h('b', {}, D.name), h('small', {}, `${D.source === 'osm' ? 'OpenStreetMap' : 'Generado sin internet'} · ${city.isStreamer ? 'por chunks' : D.size + ' m'} · ${city.buildings.length} edificios`)))
          : h('p', { class: 'dim' }, m.asset ? 'Cargando o no encontrado…' : 'Sin datos. Genera uno en el Editor de mapas.'),
        opt('far', 'Relieve lejano'), opt('fill', 'Casas lejanas'), opt('cables', 'Postes y cables'), opt('trees', 'Árboles'),
        cell('Detalle (LOD)', select([{ value: '0.6', label: 'Bajo (más rápido)' }, { value: '1', label: 'Normal' }, { value: '1.5', label: 'Alto' }, { value: '2.2', label: 'Máximo' }], String(m.lod ?? 1), (v) => { m.lod = +v; upd(true); })),
        ...(city?.isStreamer ? [
          cell('Radio de carga', select([{ value: '1', label: 'Cerca' }, { value: '1.5', label: 'Normal' }, { value: '2', label: 'Lejos' }, { value: '2.5', label: 'Muy lejos' }], String(m.radius ?? 1.5), (v) => { m.radius = +v; city.opts.radius = +v; app.changed(); })),
          cell('Objetos por chunk', num(m.items ?? 6, (v) => { m.items = Math.max(0, Math.min(30, Math.round(v))); city.opts.items = m.items; app.changed(); }, 1)),
          (() => { const el = h('div', { class: 'gf' }); const tick = () => { if (!el.isConnected) return; const st = city.stats(); el.textContent = `Chunks: ${st.ready} listos · ${st.loading} en cola${st.err ? ' · ' + st.err + ' con error' : ''} · ${st.buildings} edificios en memoria`; setTimeout(tick, 1000); }; setTimeout(tick, 0); return el; })(),
          bar(btn('Borrar chunks guardados', async () => {
            if (!confirm('¿Borrar los chunks descargados de este mapa? Se volverán a bajar al recorrerlo.')) return;
            const { tileScan } = await import('../map/tilecache.js');
            const n = await tileScan(city.key + '|', true); this.toast(`${n} chunk(s) borrados`);
          })),
        ] : []),
        h('div', { class: 'gf' }, city?.isStreamer ? 'Se carga por chunks alrededor del jugador (al frente más lejos que atrás). Lo descargado queda guardado en el teléfono.' : 'Terreno en bloques con 3 niveles de detalle, edificios fusionados y casas lejanas instanciadas. La posición desplaza todo el mapa.'),
        bar(btn('Abrir editor de mapas…', () => this.open('mapa'), 'blue')),
        h('div', { class: 'gf' }, ATTRIBUTION)));
      if (city) this.mapBuildingGroup(body, g, d, upd);
    }
    if (d.type === 'quad') {
      const q = d.quad || (d.quad = { billboard: 'vertical', cutout: 0.5, unlit: false });
      const imgs = assetLib.list('image');
      const opts = [...Object.entries(QUAD_PRESETS).map(([k, p]) => ({ value: 'q:' + k, label: '◫ ' + p.name })), ...imgs.map(a => ({ value: 'img:' + a.id, label: '🖼 ' + a.name }))];
      body.append(group('◫ Quad',
        cell('Imagen', select(opts, d.texture, (v) => { d.texture = v; const pr = QUAD_PRESETS[v.slice(2)]; if (pr && v.startsWith('q:')) { d.scl = [pr.w, pr.h, 1]; q.billboard = pr.bb; } upd(true); this.renderInspector(); })),
        cell('Mira a la cámara', select([{ value: 'ninguno', label: 'No (fijo)' }, { value: 'vertical', label: 'Girar en vertical (árboles)' }, { value: 'completo', label: 'Completo (partículas, carteles)' }], q.billboard || 'ninguno', (v) => { q.billboard = v; upd(true); })),
        cell('Recorte de transparencia', ...range(q.cutout ?? 0.5, 0.05, 0.95, 0.05, (v, fin) => { q.cutout = v; if (fin) upd(true); })),
        cell('Sin luz (brilla igual de noche)', chk(!!q.unlit, (v) => { q.unlit = v; upd(true); })),
        cell('Tinte', color(d.color || '#ffffff', (v) => { d.color = v; upd(true); })),
        h('div', { class: 'gf' }, 'Plano de doble cara con imagen recortada. Las zonas transparentes del PNG no se dibujan. Escala X = ancho, Y = alto (crece desde el suelo).')));
    }
    if (d.type === 'camara') {
      const c = d.cam || (d.cam = { fov: 55, zone: '', hiRes: true, detail: true });
      const triggers = [...app.objects.values()].map(o => o.userData.entity).filter(e => e.type === 'trigger');
      const cam = app.engine.camera;
      body.append(group('🎥 Cámara fija (prerenderizada)',
        cell('Campo de visión', num(c.fov, (v) => { c.fov = Math.max(15, Math.min(110, v)); upd(true); }, 1), h('span', { class: 'val' }, '°')),
        cell('Zona', select([{ value: '', label: '— ninguna —' }, ...triggers.map(t => ({ value: t.id, label: t.name }))], c.zone, (v) => { c.zone = v; upd(); })),
        cell('Fondo en alta resolución', chk(c.hiRes !== false, (v) => { c.hiRes = v; upd(); })),
        cell('Decorado extra al hornear', chk(c.detail !== false, (v) => { c.detail = v; upd(); })),
        h('div', { class: 'gf' }, 'Al entrar a su zona, la escena estática se dibuja una vez en alta calidad (con balcones, aires acondicionados, maceteros y cables extra) y solo los objetos dinámicos se dibujan encima, como en los survival horror clásicos.'),
        bar(btn('Crear zona', async () => {
          const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion); fw.y = 0; fw.normalize();
          const p = g.position.clone().addScaledVector(fw, 8);
          const city = [...app.objects.values()].find(o => o.userData.city)?.userData.city;
          p.y = (city ? city.collide.heightAt(p.x, p.z) : 0) + 2;
          const z = await app.addEntity(defaultData('trigger', { name: 'Zona ' + d.name, pos: [p.x, p.y, p.z].map(v => Math.round(v * 10) / 10), scl: [8, 5, 8] }), { select: false });
          c.zone = z.userData.entity.id; upd(); this.renderInspector(); this.toast('Zona creada: ajústala con el gizmo');
        }), btn('Ver por esta cámara', () => {
          const fw = new THREE.Vector3(0, 0, -1).applyQuaternion(g.quaternion);
          cam.position.copy(g.position); app.editor.orbit.target.copy(g.position).addScaledVector(fw, 10); app.editor.orbit.update();
        }), btn('Encuadrar con la vista', () => {
          const e = new THREE.Euler().setFromQuaternion(cam.quaternion, 'XYZ');
          d.pos = cam.position.toArray().map(v => Math.round(v * 100) / 100);
          d.rot = [e.x, e.y, e.z].map(v => Math.round(THREE.MathUtils.radToDeg(v) * 10) / 10);
          upd(true); this.refreshTransform(); this.toast('Cámara ajustada a la vista actual');
        }))));
    }
    if (d.type === 'trigger') body.append(group('⬚ Zona de evento', h('div', { class: 'gf' }, 'Su escala define el tamaño de la zona. Es invisible al jugar. Añade eventos "El jugador entra/sale".'), bar(btn('Editar eventos…', () => this.open('events'), 'blue'))));
    if (d.type === 'modelo') {
      const clips = g.userData.clips || [];
      body.append(group('🧊 Modelo',
        cell('Archivo', select([{ value: '', label: 'Ninguno' }, ...assets.list('model').map(a => ({ value: a.id, label: a.name }))], d.asset, async (v) => { d.asset = v; await upd(true); this.renderInspector(); })),
        clips.length ? cell('Animación GLTF', select([{ value: '', label: '(primera)' }, ...clips.map(c => ({ value: c.name, label: c.name }))], d.anim, (v) => { d.anim = v; upd(); })) : cell('Animación GLTF', h('span', { class: 'val' }, 'Sin animaciones'))));
    }
    if (d.type === 'video') body.append(group('🎬 Video',
      cell('Archivo', select([{ value: '', label: 'Ninguno' }, ...assets.list('video').map(a => ({ value: a.id, label: a.name }))], d.asset, (v) => { d.asset = v; upd(true); })),
      cell('Repetir', chk(d.video.loop, (v) => { d.video.loop = v; upd(true); })),
      cell('Silenciado', chk(d.video.muted, (v) => { d.video.muted = v; upd(true); }))));

    // componentes opcionales
    if (d.physics) body.append(physicsGroup(this, d, () => upd()), bar(btn('Quitar física', () => { d.physics = null; upd(); this.renderInspector(); })));
    if (d.particles) body.append(componentCard(this, d, 'particles', `${d.particles.enabled ? 'Activo' : 'Inactivo'} · ${d.particles.preset || 'personalizado'} · máx ${d.particles.max}`, 'particles'));
    if (d.animator) body.append(componentCard(this, d, 'animator', `${d.animator.clips.length} clip(s) · al iniciar: ${d.animator.autoplay || '—'}`, 'animation'));
    if (d.events?.length) body.append(componentCard(this, d, 'events', d.events.map(e => e.on).join(', '), 'events'));
    if (d.type === 'spawn') {
      const n = d.logic?.jugador ? d.logic.nodes.length : 0;
      body.append(group('⚡ Lógica del jugador', h('p', { class: 'muted' }, n ? `${n} bloques. Aquí se decide qué hace cada control y qué pasa con el daño y la muerte.` : 'Usa la lógica original del motor. Ábrela para verla y cambiarla.'),
        bar(btn('Abrir en Lógica', () => this.ws?.go('logica'), 'blue'), n ? btn('Restaurar la original', () => { this.ws?.go('logica'); this.ws?.logic.restaurar(); }) : null)));
    } else if (tieneOriginal(d)) {
      const n = d.logic?.propia ? d.logic.nodes.length : 0;
      body.append(group('⚡ ' + ELEMENTOS[d.type].titulo, h('p', { class: 'muted' }, n ? `${n} bloques. Aquí se decide qué le pasa y qué hace.` : 'Usa la lógica original del motor. Ábrela para verla y cambiarla.'),
        bar(btn('Abrir en Lógica', () => this.ws?.go('logica'), 'blue'), n ? btn('Restaurar la original', () => { this.ws?.go('logica'); this.ws?.logic.restaurar(); }) : null)));
    } else if (d.logic?.nodes?.length) { const n = d.logic.nodes, c = n.filter(q => q.k === 'cuando').length;
      body.append(group('⚡ Lógica con cables', h('p', { class: 'muted' }, `${n.length} bloques · ${c} disparador(es)`), bar(btn('Abrir en Lógica', () => this.ws?.go('logica'), 'blue'), btn('Quitar', () => { if (confirm(`¿Borrar los ${n.length} bloques de lógica de "${d.name}"?`)) { d.logic = null; upd(); this.renderInspector(); } }, 'red')))); }
    if (d.audio) body.append(audioGroup(this, d, () => upd()));
    if (d.fsm) body.append(componentCard(this, d, 'fsm', `${d.fsm.enabled ? 'Activa' : 'Inactiva'} · ${d.fsm.states.length} estados · ${d.fsm.transitions.length} transiciones`, 'fsm'));

    const addBtn = btn('Añadir componente…', (e) => this.openMenu('add', addBtn, Object.entries(COMPONENTS).map(([k, c]) => ({
      label: `${c.icon}  ${c.label}`, disabled: !!d[k] && !(k === 'events' && !d.events?.length), fn: () => this.addComponent(k),
    }))), 'blue');
    body.append(bar(addBtn));

    const props = Object.entries(d.props || {}).map(([k, v]) => cell(k, txt(v, (nv) => { d.props[k] = nv; upd(); }), btn('✕', () => { delete d.props[k]; upd(); this.renderInspector(); }, 'mini')));
    const nk = h('input', { type: 'text', placeholder: 'clave' }), nv = h('input', { type: 'text', placeholder: 'valor' });
    props.push(h('div', { class: 'cell' }, h('div', { class: 'ctrl' }, nk, nv, btn('＋', () => { const k = nk.value.trim(); if (!k) return; d.props = d.props || {}; d.props[k] = nv.value; upd(); this.renderInspector(); }, 'mini'))));
    body.append(group('≡ Propiedades personalizadas', ...props));
    body.append(bar(btn('Guardar como prefab', () => {
      const n = prompt('Nombre del prefab', d.name); if (!n?.trim()) return;
      const data = structuredClone(d); data.baseY = new THREE.Box3().setFromObject(g).min.y;
      const dep = empacar(d); if (dep) data.dep = dep; prefabs.add(data, n.trim()); toast('Prefab guardado en Assets/Prefabs');
    }), d.clase ? null : btn('Crear clase', () => { if (app.reutil.crear(d)) this.renderInspector(true); }), btn('Enfocar', () => app.editor.focus(g)), btn('Duplicar', () => app.duplicate(id)), btn('Eliminar', () => { if (confirm('¿Eliminar este objeto?')) app.removeEntity(id); }, 'red')));
  }
  // ---------- coordenadas reales (lat/lon) ----------
  geoGroup(g, d, ref, upd) {
    const app = this.app, [la, lo] = ref.toLatLon(g.position);
    const st = { lat: d.geo?.lat ?? +la.toFixed(6), lon: d.geo?.lon ?? +lo.toFixed(6), alt: d.geo?.alt ?? 0 };
    const baseOff = () => { const b = new THREE.Box3().setFromObject(g); return b.isEmpty() ? 0 : g.position.y - b.min.y; };
    const settle = () => { const off = baseOff(); d.pos[1] = Math.round((ref.ground(g.position.x, g.position.z) + off + st.alt) * 100) / 100; upd(); this.refreshTransform(); app.changed(); };
    const goTo = (lat, lon) => {
      st.lat = lat; st.lon = lon;
      const w = ref.toWorld(lat, lon), off = baseOff();
      d.pos = [w.x, w.y + off + st.alt, w.z].map(v => Math.round(v * 100) / 100);
      d.geo = { lat, lon, alt: st.alt };
      upd(); this.refreshTransform();
      // la cámara acompaña (y los chunks del mapa se cargan alrededor)
      const o = app.editor.orbit, delta = w.clone().sub(o.target); o.target.add(delta); app.engine.camera.position.add(delta); o.update();
      if (ref.city.isStreamer) setTimeout(settle, 2500);
      app.changed(); this.renderInspector();
    };
    const pasteFrom = async () => {
      let t = ''; try { t = await navigator.clipboard.readText(); } catch { /* sin permiso */ }
      if (!parseLatLon(t)) t = prompt('Pega las coordenadas (ej. -33.0425, -71.6266):', t) || '';
      const ll = parseLatLon(t); if (!ll) return this.toast('No entendí esas coordenadas');
      goTo(ll[0], ll[1]);
    };
    return group('📍 Coordenadas reales',
      h('div', { class: 'gf' }, `Aquí: ${la.toFixed(6)}, ${lo.toFixed(6)}`),
      cell('Latitud', num(st.lat, (v) => { st.lat = v; }, 0.00001)),
      cell('Longitud', num(st.lon, (v) => { st.lon = v; }, 0.00001)),
      cell('Sobre el suelo', num(st.alt, (v) => { st.alt = v; if (d.geo) d.geo.alt = v; }, 0.1), h('span', { class: 'val' }, 'm')),
      bar(btn('Ir a coordenadas', () => goTo(st.lat, st.lon), 'blue'), btn('Pegar…', pasteFrom), btn('Copiar', async () => { const t = `${la.toFixed(6)}, ${lo.toFixed(6)}`; try { await navigator.clipboard.writeText(t); this.toast('Copiado: ' + t); } catch { prompt('Coordenadas:', t); } }), btn('Apoyar en el suelo', settle)),
      h('div', { class: 'gf' }, 'Pega coordenadas copiadas de una app de mapas u OpenStreetMap (mantén presionado un punto del mapa). El objeto se apoya en el terreno según su base.'));
  }
  // ---------- exportar GLB ----------
  render_exportar(body) {
    const o = this._exp || (this._exp = { ...EXPORT_DEFAULTS }), app = this.app, ref = mapRef(app);
    const hasMap = !!ref;
    body.append(group('📦 Qué exportar',
      cell('Contenido', select([{ value: 'todo', label: 'Toda la escena' }, { value: 'seleccion', label: 'Solo lo seleccionado' }, { value: 'mapa', label: 'Solo mapa y terrenos' }, { value: 'arquitectura', label: 'Arquitectura (mallas, terrenos, modelos)' }], o.scope, (v) => { o.scope = v; })),
      hasMap ? cell('Postes y cables', chk(o.cables, (v) => { o.cables = v; })) : null,
      hasMap ? cell('Árboles', chk(o.trees, (v) => { o.trees = v; })) : null,
      hasMap ? cell('Relieve lejano (6 km)', chk(o.far, (v) => { o.far = v; })) : null,
      hasMap ? cell('Casas lejanas', chk(o.fill, (v) => { o.fill = v; })) : null,
      hasMap ? cell('Plano del mar', chk(o.sea, (v) => { o.sea = v; })) : null,
      cell('Instancias', select([{ value: 'expandir', label: 'Convertir en mallas (más compatible)' }, { value: 'gpu', label: 'Mantener instancias (más liviano)' }], o.instances, (v) => { o.instances = v; })),
      cell('Tamaño máx. de textura', select([512, 1024, 2048, 4096].map(v => ({ value: String(v), label: v + ' px' })), String(o.maxTex), (v) => { o.maxTex = +v; })),
      h('div', { class: 'gf' }, `Se exportan mallas, mallas editables, terreno esculpido con su pintura, modelos, quads y luces. De los mapas por chunks, solo los chunks cargados. ${hasMap ? `Origen = ${ref.center.lat.toFixed(5)}, ${ref.center.lon.toFixed(5)} (queda anotado en el archivo).` : ''}`),
      bar(btn('⬇ Exportar GLB', () => this.runExport(), 'blue'))));
    const res = this._expRes;
    if (res) body.append(group('✓ Listo',
      h('div', { class: 'card' }, h('span', { class: 'glyph big' }, '📦'), h('div', { class: 'two' }, h('b', {}, res.name), h('small', {}, `${(res.stats.bytes / 1048576).toFixed(1)} MB · ${res.stats.meshes} mallas · ${Math.round(res.stats.tris / 1000)}k triángulos · ${res.stats.textures} texturas`))),
      bar(btn('Descargar / compartir', async () => { const r = await deliverFile(res.blob, res.name); this.toast(r === 'compartido' ? 'Compartido' : r === 'cancelado' ? 'Cancelado' : 'Descargando…'); }, 'blue')),
      h('div', { class: 'gf' }, 'También quedó guardado en Recursos › Exportados. GLB (glTF 2.0) es un formato abierto: lo importan la mayoría de los programas 3D y motores de juego.')));
  }
  async runExport() {
    const app = this.app, o = this._exp;
    this.toast('Exportando… (puede tardar unos segundos)', 4000);
    await new Promise(r => setTimeout(r, 50));
    try {
      const { blob, stats } = await exportGLB(app, o);
      const name = (app.projectName || 'escena').replace(/[\\/:*?"<>|]+/g, '_') + (o.scope === 'seleccion' ? '_seleccion' : '') + '.glb';
      try { await assetLib.add(new File([blob], name, { type: 'model/gltf-binary' }), 'Exportados'); } catch { /* sin espacio */ }
      this._expRes = { blob, stats, name };
      this.refresh();
      this.toast(`GLB listo: ${(stats.bytes / 1048576).toFixed(1)} MB`);
    } catch (e) { console.error(e); this.toast('No se pudo exportar: ' + e.message, 4000); }
  }
  // ---------- edificios del mapa ----------
  mapBuildingGroup(body, g, d, upd) {
    const m = d.map, city = g.userData.city;
    m.bld = { ...BLD_DEFAULTS, ...(m.bld || {}) }; m.over = m.over || {};
    if (city.opts) { city.opts.bld = m.bld; city.opts.over = m.over; }
    const B = m.bld, set = (k) => (v, fin) => { B[k] = v; if (fin !== false) this._bldDirty = true; };
    const nOver = Object.keys(m.over).length;
    body.append(group('🏢 Edificios generados',
      cell('Resolución de textura', select([{ value: '32', label: '32 px (retro)' }, { value: '64', label: '64 px' }, { value: '128', label: '128 px (detalle)' }, { value: '256', label: '256 px (gama alta)' }], String(B.tex), (v) => { B.tex = +v; this._bldDirty = true; })),
      cell('Paleta', select(Object.entries(PALETTES).map(([k, p]) => ({ value: k, label: p.name })), B.palette, (v) => { B.palette = v; this._bldDirty = true; })),
      cell('Altura de piso', ...range(B.floorH, 2.4, 4.5, 0.1, set('floorH'), (v) => v.toFixed(1) + ' m')),
      cell('Multiplicar altura', ...range(B.hMul, 0.5, 3, 0.1, set('hMul'), (v) => '×' + v.toFixed(1))),
      cell('Pisos en cerros', num(B.hillMin, (v) => { B.hillMin = Math.max(1, Math.round(v)); this._bldDirty = true; }, 1), h('span', { class: 'val' }, 'a'), num(B.hillMax, (v) => { B.hillMax = Math.max(B.hillMin, Math.round(v)); this._bldDirty = true; }, 1)),
      cell('Pisos en el plan', num(B.planMin, (v) => { B.planMin = Math.max(1, Math.round(v)); this._bldDirty = true; }, 1), h('span', { class: 'val' }, 'a'), num(B.planMax, (v) => { B.planMax = Math.max(B.planMin, Math.round(v)); this._bldDirty = true; }, 1)),
      cell('El plan llega hasta', ...range(B.plan, 0, 60, 1, set('plan'), (v) => Math.round(v) + ' m de altura')),
      cell('Calamina', ...range(B.calamina, 0, 1, 0.05, set('calamina'), (v) => Math.round(v * 100) + '%')),
      cell('Techos a dos aguas', ...range(B.gable, 0, 1, 0.05, set('gable'), (v) => Math.round(v * 100) + '%')),
      cell('Tanques en azoteas', ...range(B.tanks, 0, 1, 0.05, set('tanks'), (v) => Math.round(v * 100) + '%')),
      cell('Ventanas encendidas de noche', ...range(B.lights, 0, 1, 0.05, (v) => { B.lights = v; import('../map/retro32.js').then(mod => { mod.R32.lit.value = v; }); }, (v) => Math.round(v * 100) + '%')),
      cell('Distancia de detalle', ...range(B.lodDist, 60, 500, 10, set('lodDist'), (v) => Math.round(v) + ' m')),
      h('div', { class: 'gf' }, `Los cambios se aplican al reconstruir. Las ventanas encendidas cambian al instante.${nOver ? ` ${nOver} edificio(s) con ajustes propios.` : ''}`),
      bar(btn('↻ Reconstruir edificios', () => { this._bldDirty = false; this.app.changed(); upd(true); this.toast('Reconstruyendo…'); }, 'blue'),
        btn('✏ Editar un edificio', () => { this.pickingBuilding = true; this.toast('Toca un edificio en la vista 3D', 2500); }),
        nOver ? btn('Quitar ajustes propios', () => { if (!confirm('¿Quitar los ajustes de todos los edificios editados?')) return; for (const k of Object.keys(m.over)) delete m.over[k]; upd(true); }) : null)));
  }
  finishPickBuilding(g, p) {
    this.pickingBuilding = false;
    if (!g || !p) return this.toast('No tocaste un edificio');
    const city = g.userData.city, l = city.root.worldToLocal(p.clone());
    const b = city.buildings.find(b => l.x >= b.minx - 0.5 && l.x <= b.maxx + 0.5 && l.z >= b.minz - 0.5 && l.z <= b.maxz + 0.5 && l.y > b.base - 1 && l.y < b.top + 3 && pointInPoly(l.x, l.z, b.P))
      || city.buildings.find(b => l.x >= b.minx && l.x <= b.maxx && l.z >= b.minz && l.z <= b.maxz && pointInPoly(l.x, l.z, b.P));
    if (!b) return this.toast('Ahí no hay un edificio (¿tocaste el suelo?)');
    this._bld = { g, key: b.key };
    this.highlightBuilding(g, b);
    this.open('edificio');
  }
  highlightBuilding(g, b) {
    const sc = this.app.engine.scene;
    if (this._bldHi) { sc.remove(this._bldHi); this._bldHi.geometry.dispose(); this._bldHi = null; }
    if (!b) return;
    const P = b.P, pts = [];
    for (let i = 0; i < P.length; i += 2) {
      const j = (i + 2) % P.length;
      pts.push(P[i], b.base + 0.8, P[i + 1], P[j], b.base + 0.8, P[j + 1], P[i], b.wallTop, P[i + 1], P[j], b.wallTop, P[j + 1], P[i], b.base + 0.8, P[i + 1], P[i], b.wallTop, P[i + 1]);
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const ln = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffd24a, depthTest: false }));
    ln.renderOrder = 999; ln.applyMatrix4(g.userData.city.root.matrixWorld); ln.userData.editorOnly = true;
    sc.add(ln); this._bldHi = ln;
  }
  render_edificio(body) {
    const st = this._bld, g = st?.g, city = g?.userData.city;
    if (!city) { body.append(h('p', { class: 'dim' }, 'Toca "✏ Editar un edificio" en el Inspector del mapa y luego un edificio.')); return; }
    const b = city.buildings.find(x => x.key === st.key);
    const d = g.userData.entity, m = d.map; m.over = m.over || {}; if (city.opts) city.opts.over = m.over;
    const ov = m.over[st.key] || {};
    const apply = (patch) => {
      const cur = { ...(m.over[st.key] || {}), ...patch };
      for (const k of Object.keys(cur)) if (cur[k] === '' || cur[k] === null || cur[k] === undefined) delete cur[k];
      if (Object.keys(cur).length) m.over[st.key] = cur; else delete m.over[st.key];
      this.app.changed();
      if (city.isStreamer) { city.reloadAt(b ? b.cx : +st.key.split(',')[0], b ? b.cz : +st.key.split(',')[1]); setTimeout(() => this.refreshBuildingSoon(), 600); }
      else this.app.updateEntity(d.id, { rebuild: true }).then?.(() => this.refreshBuildingSoon());
    };
    body.append(group('🏢 ' + (b?.name || 'Edificio ' + st.key),
      b ? h('div', { class: 'card' }, h('span', { class: 'glyph big', style: `background:${b.color}` }, '🏢'), h('div', { class: 'two' }, h('b', {}, `${b.lv} pisos · ${(b.wallTop - b.base).toFixed(1)} m`), h('small', {}, `${b.calamina ? 'Calamina' : 'Concreto'} · posición ${st.key}`))) : h('p', { class: 'dim' }, 'Oculto o reconstruyendo…'),
      cell('Pisos', num(ov.lv ?? b?.lv ?? 2, (v) => apply({ lv: Math.max(1, Math.min(40, Math.round(v))) }), 1)),
      cell('Altura de piso', num(ov.floorH ?? b?.floorH ?? 2.9, (v) => apply({ floorH: Math.max(2, Math.min(6, v)) }), 0.1), h('span', { class: 'val' }, 'm')),
      cell('Color de pared', color(ov.col || b?.color || '#e2574c', (v) => apply({ col: v }))),
      cell('Color de techo', color(ov.roof || b?.roofColor || '#6b3b2e', (v) => apply({ roof: v }))),
      cell('Material', select([{ value: '', label: 'Automático' }, { value: 'concreto', label: 'Concreto' }, { value: 'calamina', label: 'Calamina' }], ov.style || '', (v) => apply({ style: v }))),
      cell('Techo', select([{ value: '', label: 'Automático' }, { value: 'plano', label: 'Plano' }, { value: 'dos', label: 'Dos aguas (si es rectangular)' }], ov.techo || '', (v) => apply({ techo: v }))),
      cell('Ocultar este edificio', chk(!!ov.hide, (v) => apply({ hide: v || '' }))),
      bar(btn('Restablecer', () => { delete m.over[st.key]; apply({}); }), btn('Elegir otro…', () => { this.pickingBuilding = true; this.toast('Toca otro edificio'); }, 'blue')),
      h('div', { class: 'gf' }, 'Los ajustes se guardan por la posición del edificio y sobreviven a reconstrucciones y a la carga por chunks.')));
  }
  refreshBuildingSoon() {
    const st = this._bld, city = st?.g?.userData.city; if (!city) return;
    const b = city.buildings.find(x => x.key === st.key);
    if (!b && city.isStreamer && (this._bldTries = (this._bldTries || 0) + 1) < 20) return setTimeout(() => this.refreshBuildingSoon(), 400);
    this._bldTries = 0; this.highlightBuilding(st.g, b || null);
    if (this.current === 'edificio') this.refresh();
  }
  refreshTransform() {
    const r = this.vecRefs;
    if (!r) return;
    const g = this.app.objects.get(r.id); if (!g) return;
    const loc = this.app.tree.local(g.userData.entity);
    for (const key of ['pos', 'rot', 'scl']) r[key]?.forEach((inp, i) => { if (document.activeElement !== inp) inp.value = loc[key][i]; });
  }

  // ======================= ACERCA DE =======================
  render_gestos(body) {
    const g = this.app.gestures;
    body.append(group('✋ Gestos', cell('Gestos activados', chk(g.enabled, (v) => { g.enabled = v; this.toast(v ? 'Gestos activados' : 'Gestos desactivados'); })),
      h('div', { class: 'gx-list' }, ...GESTURES.map(([i, a, b]) => h('div', { class: 'gx-row' }, h('span', { class: 'gx-i' }, i), h('div', {}, h('b', {}, a), h('small', {}, b))))),
      footer('Los gestos funcionan en el visor 3D y en el Lienzo UI. En el editor de malla, un dedo pinta o esculpe; los toques con 2 y 3 dedos siguen deshaciendo y rehaciendo.')));
  }
  render_about(body) {
    body.append(h('div', { class: 'about' },
      h('div', { class: 'about-logo' }, logoEl(84)),
      h('h2', {}, BRAND.product),
      h('p', { class: 'nx-tag' }, BRAND.tagline),
      h('p', {}, `Versión ${this.app.version} · ${BRAND.pitch}`),
      h('p', { class: 'dim' }, BRAND.meaning),
      h('p', { class: 'dim' }, 'HTML · JavaScript · Three.js — hecho en Acode (Android)'),
      h('p', { class: 'dim' }, `Proyecto: ${this.app.projectName} · ${this.app.objects.size} objetos · ${assets.list().length} assets`)));
  }
}
Object.assign(UI.prototype, DockUI, MapEditorUI, ScenesUI);
