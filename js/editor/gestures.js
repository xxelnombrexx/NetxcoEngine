// Gestos táctiles del editor (Nextco: "sigue la corriente"): atajos pensados para el dedo.
//  · 2 dedos: toque = deshacer · 3 dedos: toque = rehacer
//  · doble toque: enfocar el objeto (en vacío: encuadrar todo)
//  · mantener presionado: menú del objeto, o "crear aquí" en el suelo
//  · deslizar desde el borde izquierdo/derecho: abrir Jerarquía/Inspector; deslizar el panel hacia afuera: cerrarlo
//  · arrastrar la barra de una ventana: cambiar su alto; hacia abajo la cierra, hacia arriba la maximiza
import * as THREE from 'three';
import { TYPES } from '../core/gameobject.js';
import { h } from './dom.js';

const KEY = 'nextco_gestos';
export const GESTURES = [
  ['✌', 'Toque con 2 dedos', 'Deshacer'],
  ['🤟', 'Toque con 3 dedos', 'Rehacer'],
  ['👆👆', 'Doble toque en un objeto', 'Enfocarlo (en vacío: encuadrar todo)'],
  ['☝⏱', 'Mantener presionado', 'Menú del objeto · en el suelo: crear ahí'],
  ['⇥', 'Deslizar desde el borde izquierdo', 'Abrir la Jerarquía'],
  ['⇤', 'Deslizar desde el borde derecho', 'Abrir el Inspector'],
  ['↔', 'Deslizar un panel hacia su borde', 'Cerrarlo'],
  ['↕', 'Arrastrar la barra de una ventana', 'Cambiar su alto · abajo: cerrar · arriba: maximizar'],
  ['☝', '1 dedo en el visor', 'Girar la cámara'],
  ['🤏', '2 dedos: pellizcar / arrastrar', 'Zoom / desplazar'],
];
const QUICK = ['cubo', 'plano', 'luz', 'spawn', 'enemigo', 'npc', 'objeto', 'particulas', 'trigger', 'vehiculo', 'calle', 'mision'];

export class Gestures {
  constructor(app) {
    this.app = app; this.ui = app.ui;
    this.on = localStorage.getItem(KEY) !== '0';
    this.ptrs = new Map(); this.multi = null; this.lastTap = null; this.long = null;
    this.ray = new THREE.Raycaster();
    this.bindMulti(); this.bindViewport(); this.bindEdges(); this.bindSheet();
    if (!localStorage.getItem('nextco_hint')) setTimeout(() => { if (this.app.hub?.open || this.app.player) return; try { localStorage.setItem('nextco_hint', '1'); } catch {} this.ui.toast('Nuevo: gestos táctiles · 2 dedos deshacer · mantener presionado = menú (◆ › Gestos)', 5000); }, 2500);
  }
  set enabled(v) { this.on = v; try { localStorage.setItem(KEY, v ? '1' : '0'); } catch {} }
  get enabled() { return this.on; }
  active() { return this.on && !this.app.playing && !this.app.hub?.open; }
  inScene(t) { return !!t?.closest?.('#viewport, .ue-stage') || t === this.app.engine.renderer.domElement; }

  // pequeña señal visual donde tocó el dedo
  flash(x, y, text) {
    const el = h('div', { class: 'gx-flash', style: `left:${x}px;top:${y}px` }, h('i'), text ? h('b', {}, text) : null);
    document.body.append(el); setTimeout(() => el.remove(), 700);
  }

  // ---------- toques con varios dedos (deshacer / rehacer) ----------
  bindMulti() {
    const down = (e) => {
      if (e.pointerType !== 'touch' || !this.active() || !this.inScene(e.target)) return;
      this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
      const n = this.ptrs.size;
      if (n === 1) this.multi = { t: performance.now(), max: 1, moved: false, cx: e.clientX, cy: e.clientY };
      else if (this.multi) { this.multi.max = Math.max(this.multi.max, n); this.cancelLong(); }
    };
    const move = (e) => {
      const p = this.ptrs.get(e.pointerId); if (!p) return;
      p.x = e.clientX; p.y = e.clientY;
      if (this.multi && Math.hypot(p.x - p.x0, p.y - p.y0) > 16) this.multi.moved = true;
    };
    const up = (e) => {
      if (!this.ptrs.has(e.pointerId)) return;
      this.ptrs.delete(e.pointerId);
      if (this.ptrs.size || !this.multi) return;
      const m = this.multi; this.multi = null;
      if (m.moved || m.max < 2 || performance.now() - m.t > 380 || e.type === 'pointercancel') return;
      if (m.max === 2) { this.undo(); this.flash(m.cx, m.cy, '↶ Deshacer'); }
      else if (m.max >= 3) { this.app.redo(); this.flash(m.cx, m.cy, '↷ Rehacer'); }
      this.lastTap = null;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointermove', move, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
  }
  undo() {
    const w = this.app.worldEd;
    if (w?.active && ['esculpir', 'pintar'].includes(w.tab)) w.undoLast(); else this.app.undo();
  }

  // ---------- visor 3D: doble toque y mantener presionado ----------
  hitAt(x, y) {
    const dom = this.app.engine.renderer.domElement, r = dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.app.engine.camera);
    for (const hit of this.ray.intersectObjects(this.app.engine.root.children, true)) {
      let o = hit.object; while (o && !o.userData?.entity) o = o.parent;
      if (o && o.visible !== false && !o.userData.entity.editorHidden) return { g: o, point: hit.point };
    }
    const p = new THREE.Vector3();
    return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? { g: null, point: p } : null;
  }
  bindViewport() {
    const dom = this.app.engine.renderer.domElement;
    dom.addEventListener('pointerdown', (e) => {
      if (!this.active() || this.app.uiEd?.active || this.ptrs.size > 1 || e.button > 0) return;
      if (this.app.worldEd?.active || this.app.traza?.on) return;   // en el editor de malla un dedo pinta/esculpe
      const x = e.clientX, y = e.clientY;
      this.cancelLong();
      this.long = { x, y, timer: setTimeout(() => { this.long = null; this.longPress(x, y); }, 560) };
    });
    dom.addEventListener('pointermove', (e) => { if (this.long && Math.hypot(e.clientX - this.long.x, e.clientY - this.long.y) > 10) this.cancelLong(); });
    const up = (e) => {
      const wasLong = !this.long && this._longFired; this._longFired = false;
      this.cancelLong();
      if (!this.active() || wasLong || this.ptrs.size || this.app.uiEd?.active || this.app.worldEd?.active || this.app.traza?.on || e.type === 'pointercancel') return;
      const now = performance.now(), x = e.clientX, y = e.clientY, L = this.lastTap;
      if (L && now - L.t < 320 && Math.hypot(x - L.x, y - L.y) < 28) { this.lastTap = null; this.doubleTap(x, y); return; }
      this.lastTap = { t: now, x, y };
    };
    dom.addEventListener('pointerup', up); dom.addEventListener('pointercancel', up);
  }
  cancelLong() { if (this.long) { clearTimeout(this.long.timer); this.long = null; } }
  doubleTap(x, y) {
    const hit = this.hitAt(x, y), app = this.app;
    if (hit?.g) { app.select(hit.g.userData.entity.id); app.editor.focus(hit.g); this.flash(x, y, '◎ Enfocar'); }
    else { app.frameAll(); this.flash(x, y, '⛶ Encuadrar'); }
  }
  longPress(x, y) {
    this._longFired = true;
    navigator.vibrate?.(18);
    const hit = this.hitAt(x, y), app = this.app, ui = this.ui;
    const anchor = h('div', { class: 'gx-anchor mt', style: `left:${x}px;top:${y}px` }); document.body.append(anchor);
    setTimeout(() => anchor.remove(), 30000);
    this.flash(x, y);
    if (hit?.g) {
      const d = hit.g.userData.entity; app.select(d.id);
      ui.openMenu('gx-obj', anchor, [
        { label: `${TYPES[d.type]?.icon || '◆'}  ${d.name}`, disabled: true, fn: () => {} },
        { label: 'Enfocar', fn: () => app.editor.focus(hit.g) },
        { label: 'Duplicar', fn: () => ui.tool('dup') },
        { label: d.visible === false ? 'Mostrar' : 'Ocultar', fn: () => { d.visible = d.visible === false; app.updateEntity(d.id); app.changed(); ui.renderHierarchy(); } },
        { label: 'Renombrar…', fn: () => { const n = prompt('Nombre', d.name); if (n?.trim()) { d.name = n.trim(); app.changed(); ui.renderHierarchy(); ui.renderInspector(); } } },
        { label: 'Inspector', fn: () => ui.toggleDock('right', true) },
        '-', { label: 'Eliminar', fn: () => ui.tool('del') },
      ]);
    } else if (hit) {
      const p = hit.point;
      ui.openMenu('gx-new', anchor, [
        { label: 'Crear aquí', disabled: true, fn: () => {} },
        ...QUICK.filter(t => TYPES[t]).map(t => ({ label: `${TYPES[t].icon}  ${TYPES[t].label}`, fn: () => { ui._createAt = p.clone(); ui.create(t); } })),
        '-', { label: '⛶ Encuadrar todo', fn: () => app.frameAll() },
      ]);
    }
  }

  // ---------- paneles: deslizar desde los bordes / hacia afuera ----------
  bindEdges() {
    let s = null;
    window.addEventListener('pointerdown', (e) => {
      if (!this.active() || e.pointerType === 'mouse' || this.ptrs.size > 1) return;
      if (window.nxPrefs && !window.nxPrefs.edgeSwipe && !e.target.closest?.('#dock-left, #dock-right')) return;
      if (e.target.closest?.('input, select, textarea, .dock-grip, .ue-h, button.h-eye, .range, canvas.ue-noswipe')) return;
      const W = innerWidth, x = e.clientX, dockL = e.target.closest?.('#dock-left'), dockR = e.target.closest?.('#dock-right');
      const edge = x < 20 ? 'left' : x > W - 20 ? 'right' : null;
      if (!edge && !dockL && !dockR) return;
      s = { x, y: e.clientY, edge, dock: dockL ? 'left' : dockR ? 'right' : null, done: false };
    }, true);
    window.addEventListener('pointermove', (e) => {
      if (!s || s.done) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) { s = null; return; }   // es un scroll
      if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      const ui = this.ui;
      if (s.edge === 'left' && dx > 0 && !ui.dockOpen('left')) { ui.toggleDock('left', true); s.done = true; this.flash(e.clientX, e.clientY, '☰ Jerarquía'); }
      else if (s.edge === 'right' && dx < 0 && !ui.dockOpen('right')) { ui.toggleDock('right', true); ui.renderInspector(true); s.done = true; this.flash(e.clientX, e.clientY, 'ⓘ Inspector'); }
      else if (s.dock === 'left' && dx < 0) { ui.toggleDock('left', false); s.done = true; }
      else if (s.dock === 'right' && dx > 0) { ui.toggleDock('right', false); s.done = true; }
    }, true);
    const end = () => { s = null; };
    window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
  }

  // ---------- ventana inferior: arrastrar su barra ----------
  bindSheet() {
    const sheet = document.getElementById('sheet'), bar = sheet?.querySelector('.titlebar'); if (!bar) return;
    bar.classList.add('gx-grab');
    bar.addEventListener('pointerdown', (e) => {
      if (!this.on || e.target.closest('button')) return;
      const y0 = e.clientY, h0 = sheet.getBoundingClientRect().height, top0 = sheet.getBoundingClientRect().top;
      let dy = 0;
      try { bar.setPointerCapture(e.pointerId); } catch {}
      const move = (ev) => {
        dy = ev.clientY - y0;
        const hh = Math.max(90, Math.min(innerHeight - 60, h0 - dy));
        sheet.classList.remove('max');
        Object.assign(sheet.style, { maxHeight: 'none', height: hh + 'px', top: 'auto' });
      };
      const up = () => {
        bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); bar.removeEventListener('pointercancel', up);
        if (Math.abs(dy) < 6) { Object.assign(sheet.style, { height: '', maxHeight: '' }); return; }
        if (dy > 110 && h0 - dy < 160) { Object.assign(sheet.style, { height: '', maxHeight: '' }); this.ui.close(); return; }
        if (top0 + dy < 80) { Object.assign(sheet.style, { height: '', maxHeight: '' }); sheet.classList.add('max'); }
      };
      bar.addEventListener('pointermove', move); bar.addEventListener('pointerup', up); bar.addEventListener('pointercancel', up);
    });
  }
}
