// Editor de malla · área de trabajo a pantalla completa, teclado y ratón, selección avanzada.
// - Pantalla completa: sin menús del editor; arriba la barra de modos, a la izquierda las herramientas
//   y a la derecha el panel de propiedades (N), como en los programas de modelado de escritorio.
// - Teclado y ratón: se detectan solos. El botón central gira la vista (Mayús + central desplaza),
//   la rueda acerca, el izquierdo selecciona / pinta y aparece abajo una barra con los atajos.
// - Malla: selección con caja, sumar con Mayús, bucles con Alt, corte en bucle (Ctrl+R),
//   mover / rotar / escalar con G / R / S (con X Y Z para el eje y números para el valor).
import { TexPaint } from './texpaint.js';
import * as THREE from 'three';
import { h } from '../editor/dom.js';
import * as MD from './meshdata.js';
import { SCULPT_TOOLS } from './brushes.js';
import { UVEditor } from './uveditor.js';

const AX = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) };
const isTyping = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');

export const MeshWorkspace = {
  // ---------------- detección de teclado y ratón ----------------
  initWorkspace() {
    this.kbm = localStorage.getItem('nextco_kbm') === '1';
    const setKbm = (on) => { if (on === this.kbm) return; this.kbm = on; localStorage.setItem('nextco_kbm', on ? '1' : '0'); document.body.classList.toggle('kbm', on); if (this.active) { this.applyNav(); this.updateHud(); this.updateShelf(); this.updateStatus(); } };
    document.body.classList.toggle('kbm', this.kbm);
    addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') setKbm(true); else if (e.pointerType === 'touch' && !this._keyT) setKbm(false); }, true);
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && e.movementX + e.movementY !== 0) setKbm(true); }, { capture: true, passive: true });
    addEventListener('keydown', (e) => { if (!isTyping() && e.key.length <= 12) { clearTimeout(this._keyT); this._keyT = setTimeout(() => { this._keyT = null; }, 20000); setKbm(true); } }, true);
    // piezas de la interfaz a pantalla completa
    const ui = document.getElementById('editor-ui');
    this.shelf = h('div', { id: 'wshelf', class: 'hidden' }); ui.append(this.shelf);
    this.status = h('div', { id: 'wstatus', class: 'hidden' }); ui.append(this.status);
    this.boxEl = h('div', { id: 'wbox', class: 'hidden' }); ui.append(this.boxEl);
    this.knifeEl = h('div', { id: 'wknife', class: 'hidden' }); ui.append(this.knifeEl);
    this.uvAnchor = h('div', { id: 'uv-anchor' }); ui.append(this.uvAnchor);
    this.uv = new UVEditor(this);
    this.tp = new TexPaint(this);   // pintura de texturas 2D (espacio Texturas)
    this.bindMeshPointer();
    this.bindKeys();
  },

  // ---------------- UV: menú desplegable (U) ----------------
  uvMenu(anchor) {
    if (!this.meshG) return this.app.ui.toast('Selecciona una malla editable');
    if (!anchor) { const [x, y] = this._mouse || [innerWidth / 2, innerHeight / 2]; Object.assign(this.uvAnchor.style, { left: x + 'px', top: y + 'px' }); anchor = this.uvAnchor; }
    const sel = MD.facesFromSel(this.meshG.userData.entity.mesh, this.M.mode, this.M.sel).length, scope = sel ? ` (${sel} cara${sel > 1 ? 's' : ''})` : ' (toda la malla)';
    const it = (label, op, key) => ({ label, key, fn: () => this.uvOp(op) });
    this.app.ui.openMenu('uv', anchor, [
      { label: `── Desplegar UV${scope}`, disabled: true },
      it('🗺 Desplegar (usa las costuras)', 'desplegar', 'U'),
      it('✨ Proyección inteligente', 'inteligente'),
      it('▣ Proyección cúbica', 'cubica'),
      it('◍ Proyección cilíndrica', 'cilindrica'),
      it('◯ Proyección esférica', 'esferica'),
      it('👁 Proyectar desde la vista', 'vista'),
      it('⬜ Restablecer (cada cara en 0..1)', 'reset'),
      '-',
      { label: '── Costuras', disabled: true },
      it('✂ Marcar costura', 'costura', 'Ctrl+E'),
      it('⌫ Quitar costura', 'sinCostura'),
      it('🤖 Costuras automáticas por ángulo', 'autoCosturas'),
      it('🧹 Quitar todas las costuras', 'limpiarCosturas'),
      '-',
      { label: this.uv.open ? '✓ Editor UV abierto' : '🖼 Abrir el editor UV', fn: () => this.uv.toggle() },
      it('↺ Quitar UV (volver a la proyección automática)', 'quitarUV'),
    ]);
  },
  uvOp(op) {
    const g = this.meshG; if (!g) return;
    const m = g.userData.entity.mesh, M = this.M, faces = MD.facesFromSel(m, M.mode, M.sel);
    const edgeSel = () => { if (M.mode === 'arista') return [...M.sel]; const vs = new Set(MD.vertsFromSel(m, M.mode, M.sel)); return MD.edges(m).filter(([a, b]) => vs.has(a) && vs.has(b)).map(([a, b]) => a + '_' + b); };
    let msg = '';
    switch (op) {
      case 'desplegar': {
        const n = MD.unwrap(m, faces); msg = `Desplegado en ${n} isla(s)`;
        // una malla cerrada sin costuras no se puede aplanar sin estirarse: se avisa qué hacer
        if (n === 1 && !(m.seams?.length)) { const cnt = new Map(), fs = faces.length ? faces : m.f.map((_, i) => i); for (const fi of fs) { const f = m.f[fi]; f.forEach((v, k) => { const w = f[(k + 1) % f.length], e = v < w ? v + '_' + w : w + '_' + v; cnt.set(e, (cnt.get(e) || 0) + 1); }); }
          if (cnt.size && [...cnt.values()].every(c => c >= 2)) { this.app.ui.toast('Esta malla es cerrada y no tiene costuras, así que el despliegue sale estirado. Marca costuras (U › Marcar costura) o usa la Proyección inteligente.', 7000); msg = ''; } }
        break;
      }
      case 'inteligente': msg = `Proyección inteligente: ${MD.smartProject(m, faces)} isla(s)`; break;
      case 'cubica': MD.cubeProject(m, faces); MD.packIslands(m, MD.uvIslands(m, faces.length ? faces : m.f.map((_, i) => i))); msg = 'Proyección cúbica'; break;
      case 'cilindrica': MD.cylinderProject(m, faces); msg = 'Proyección cilíndrica'; break;
      case 'esferica': MD.sphereProject(m, faces); msg = 'Proyección esférica'; break;
      case 'vista': {
        const cam = this.app.engine.camera; g.updateWorldMatrix(true, false);
        const v = new THREE.Vector3(); MD.viewProject(m, faces, (p) => { v.set(...p).applyMatrix4(g.matrixWorld).project(cam); return [v.x * cam.aspect, v.y]; }); msg = 'Proyectado desde la vista'; break;
      }
      case 'reset': MD.resetUV(m, faces); msg = 'UV restablecidas'; break;
      case 'costura': { const e = edgeSel(); if (!e.length) return this.app.ui.toast('Elige aristas para marcar la costura'); MD.setSeams(m, e, true); msg = `${e.length} arista(s) marcadas como costura`; break; }
      case 'sinCostura': { const e = edgeSel(); MD.setSeams(m, e, false); msg = 'Costura quitada'; break; }
      case 'autoCosturas': msg = `${MD.seamsFromAngles(m, faces)} costura(s) automáticas`; break;
      case 'limpiarCosturas': m.seams = []; msg = 'Sin costuras'; break;
      case 'quitarUV': MD.clearUV(m, faces); msg = 'Vuelve a la proyección automática'; break;
    }
    this.commitMesh(); this.uv.draw();
    if (msg) this.app.ui.toast(msg);
    if (['desplegar', 'inteligente', 'cubica', 'cilindrica', 'esferica', 'vista', 'reset'].includes(op) && !this.uv.open) this.uv.toggle(true);
  },

  // ---------------- pantalla completa ----------------
  enterFull() {
    const ui = this.app.ui;
    this._docks = { l: ui.dockOpen('left'), r: ui.dockOpen('right') };
    document.body.classList.add('mesh-full');
    ui.toggleDock('left', false);
    ui.toggleDock('right', this.nPanel ?? (!ui.isDrawer && innerWidth > 900));
    this.updateShelf(); this.updateStatus();
    requestAnimationFrame(() => ui.layout?.());
  },
  exitFull() {
    const ui = this.app.ui;
    document.body.classList.remove('mesh-full');
    if (this._docks) { ui.toggleDock('left', this._docks.l); ui.toggleDock('right', this._docks.r); }
    this.shelf.classList.add('hidden'); this.status.classList.add('hidden');
    requestAnimationFrame(() => ui.layout?.());
  },
  toggleNPanel() { const ui = this.app.ui; this.nPanel = !ui.dockOpen('right'); ui.toggleDock('right', this.nPanel); if (this.nPanel) ui.renderInspector(true); },

  // ---------------- barra de herramientas (izquierda) ----------------
  updateShelf() {
    const el = this.shelf; el.classList.toggle('hidden', !this.active);
    if (!this.active) return;
    const b = (ic, title, on, fn, cls = '') => h('button', { class: 'ws' + (on ? ' on' : '') + (cls ? ' ' + cls : ''), title, onclick: fn }, ic);
    const sep = () => h('span', { class: 'wsep2' });
    const items = [];
    if (this.tab === 'esculpir') {
      Object.entries(SCULPT_TOOLS).forEach(([k, t], i) => items.push(b(t.icon, `${t.name}${this.kbm ? ' (' + (i + 1) + ')' : ''}`, this.S.tool === k, () => { this.S.tool = k; this.updateShelf(); this.updateHud(); this.app.ui.renderInspector(); })));
      items.push(sep(), b('✋', 'Navegar con un dedo', this.nav, () => { this.nav = !this.nav; this.applyNav(); this.updateShelf(); }), b('↶', 'Deshacer trazo (Ctrl+Z)', false, () => this.undoLast()));
    } else if (this.tab === 'pintar' && this.mpActive()) {   // las herramientas están en el editor de texturas 2D
      for (const [k, ic, nm] of [['pincel', '🖌', 'Pincel'], ['borrar', '⌫', 'Borrador'], ['difuminar', '💧', 'Difuminar'], ['rellenar', '🪣', 'Rellenar'], ['gotero', '💉', 'Gotero']]) items.push(b(ic, nm, this.tp?.tool === k, () => this.tp.setTool(k)));
      items.push(sep(), b('🖐', 'Pintar también en la vista 3D', this.MP.paint3d, () => { this.MP.paint3d = !this.MP.paint3d; this.applyNav(); this.updateShelf(); }), b('↶', 'Deshacer (Ctrl+Z)', false, () => this.tp.undoStep()));
    } else if (this.tab === 'pintar') {
      for (const [k, ic, nm] of [['material', '▦', 'Material'], ['color', '●', 'Color'], ['borrar', '⌫', 'Borrar pintura']]) items.push(b(ic, nm, this.P.tool === k, () => { this.P.tool = k; this.updateShelf(); this.app.ui.renderInspector(); }));
      items.push(sep(), b('✋', 'Navegar con un dedo', this.nav, () => { this.nav = !this.nav; this.applyNav(); this.updateShelf(); }), b('↶', 'Deshacer trazo (Ctrl+Z)', false, () => this.undoLast()));
    } else if (this.tab === 'malla') {
      const M = this.M, T = M.tool || 'tocar';
      for (const [k, ic, nm] of [['vertice', '•', 'Vértices (1)'], ['arista', '╱', 'Aristas (2)'], ['cara', '■', 'Caras (3)']]) items.push(b(ic, nm, M.mode === k, () => this.setMeshMode(k)));
      items.push(sep());
      items.push(b('☝', 'Tocar para seleccionar', T === 'tocar', () => this.setMeshTool('tocar')));
      items.push(b('⬚', 'Selección con caja (B)', T === 'caja', () => this.setMeshTool('caja')));
      items.push(b('➕', 'Sumar a la selección (Mayús)', M.add, () => { M.add = !M.add; this.updateShelf(); this.app.ui.renderInspector(); }));
      items.push(b('⟲', 'Seleccionar bucle (Alt + clic)', T === 'bucle', () => this.setMeshTool('bucle')));
      items.push(b('✂', 'Corte en bucle (Ctrl+R)', T === 'corte', () => this.setMeshTool('corte')));
      items.push(b('🔪', 'Cuchillo: traza una línea (K)', T === 'cuchillo', () => this.setMeshTool('cuchillo')));
      items.push(sep());
      const gm = this.app.editor.mode;
      items.push(b('✥', 'Mover (G)', gm === 'translate', () => { this.app.editor.setMode('translate'); this.updateShelf(); }));
      items.push(b('⟳', 'Rotar (R)', gm === 'rotate', () => { this.app.editor.setMode('rotate'); this.updateShelf(); }));
      items.push(b('⤢', 'Escalar (S)', gm === 'scale', () => { this.app.editor.setMode('scale'); this.updateShelf(); }));
      items.push(sep());
      items.push(b('🗺', 'UV: desplegar, costuras, editor UV (U)', this.uv?.open, (e) => this.uvMenu(e.currentTarget)));
      items.push(sep());
      items.push(b('⤒', 'Extruir (E)', false, () => this.meshOp('extruir')), b('◢', 'Biselar (Ctrl+B)', false, () => this.kbm ? this.startBevel() : this.meshOp('biselar')), b('▣', 'Inset (I)', false, () => this.meshOp('inset')), b('◌', 'Suavizar', false, () => this.meshOp('suavizar')), b('🗑', 'Borrar (X)', false, () => this.meshOp('borrar'), 'red'));
    }
    if (!items.length) { el.classList.add('hidden'); return; }
    el.replaceChildren(...items);
  },
  setMeshTool(t) { this.M.tool = t; this.applyNav(); this.updateShelf(); this.updateStatus(); this.clearPreview(); if (t === 'corte') this.app.ui.toast(this.kbm ? 'Corte en bucle: apunta a una arista y haz clic (rueda = cantidad de cortes)' : 'Corte en bucle: toca una arista'); if (t === 'bucle') this.app.ui.toast('Toca una arista para seleccionar su bucle'); if (t === 'cuchillo') this.app.ui.toast('Cuchillo: traza una línea sobre la malla (corta lo seleccionado, o todo)'); },

  // ---------------- barra de atajos (abajo, solo con teclado/ratón) ----------------
  updateStatus() {
    // v3.3: los atajos se muestran en la barra de estado general (statusbar.js); esta barra antigua queda oculta
    const el = this.status; el.classList.add('hidden'); if (el) return;
    const k = (key, what) => h('span', { class: 'wk' }, h('kbd', {}, key), what);
    let list;
    if (this.modal) {
      const m = this.modal, name = { G: 'Mover', R: 'Rotar', S: 'Escalar', B: 'Biselar' }[m.type];
      list = [h('b', { class: 'wk-t' }, `${name}${m.axisName ? ' · eje ' + m.axisName.toUpperCase() : ''}${m.typed ? ' · ' + m.typed : ''}`), m.type === 'B' ? k('Mover', 'ancho') : k('X Y Z', 'eje'), k('0-9', 'valor'), k('Clic / Intro', 'confirmar'), k('Clic der. / Esc', 'cancelar')];
    } else if (this.radiusModal) {
      list = [h('b', { class: 'wk-t' }, this.radiusModal.what === 'radio' ? 'Radio del pincel' : 'Fuerza del pincel'), k('Mover', 'ajustar'), k('Clic', 'confirmar'), k('Esc', 'cancelar')];
    } else if (this.tab === 'malla') {
      list = [k('Clic', 'seleccionar'), k('Mayús', 'sumar'), k('Alt+clic', 'bucle'), k('Arrastrar', 'caja'), k('G R S', 'mover/rotar/escalar'), k('E', 'extruir'), k('I', 'inset'), k('Ctrl+R', 'corte en bucle'), k('Ctrl+B', 'biselar'), k('K', 'cuchillo'), k('U', 'UV'), k('Ctrl+E', 'costura'), k('A / Alt+A', 'todo/nada'), k('Ctrl+I', 'invertir'), k('L', 'conectado'), k('X', 'borrar'), k('F', 'rellenar'), k('M', 'unir'), k('Mayús+D', 'duplicar'), k('1 2 3', 'vért/arista/cara'), k('Ctrl+Z', 'deshacer')];
    } else if (this.tab === 'esculpir') {
      list = [k('Clic', 'esculpir'), k('Ctrl', 'invertir'), k('Mayús', 'suavizar'), k('F', 'radio'), k('Mayús+F', 'fuerza'), k('[ ]', 'radio'), k('1-8', 'pincel'), k('Ctrl+Z', 'deshacer')];
    } else if (this.tab === 'pintar') {
      list = [k('Clic', 'pintar'), k('F', 'radio'), k('Mayús+F', 'opacidad'), k('[ ]', 'radio'), k('Ctrl+Z', 'deshacer'), ...(this.mpActive() ? [k('Pintar en el editor UV', '2D')] : [])];
    } else list = [k('Clic', 'elegir punto')];
    el.replaceChildren(...list, h('span', { class: 'wk-nav' }, k('Central', 'girar'), k('Mayús+central', 'desplazar'), k('Rueda', 'zoom'), k('Numpad', 'vistas'), k('N', 'panel'), k('Tab', 'salir')));
  },

  // ---------------- puntero en la malla: caja, bucles, corte ----------------
  bindMeshPointer() {
    const dom = this.app.engine.renderer.domElement;
    let box = null;
    dom.addEventListener('pointerdown', (e) => {
      if (!this.active || this.tab !== 'malla' || !this.meshG || this.nav) return;
      if (this.modal) { e.preventDefault(); e.stopImmediatePropagation(); if (e.button === 2) this.cancelModal(); else this.confirmModal(); return; }
      const gz = this.app.editor.gizmo;
      if (gz.axis && gz.object) return;   // sobre el gizmo: que lo maneje él
      const T = this.M.tool || 'tocar';
      const mouseL = e.pointerType === 'mouse' && e.button === 0;
      if (!(mouseL || T === 'caja' || T === 'corte' || T === 'bucle' || T === 'cuchillo')) return;
      if (e.pointerType !== 'mouse' && T === 'tocar') return;
      e.preventDefault(); e.stopImmediatePropagation();
      try { dom.setPointerCapture(e.pointerId); } catch { /* */ }
      box = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false, shift: e.shiftKey || this.M.add, ctrl: e.ctrlKey, alt: e.altKey };
    }, true);
    dom.addEventListener('pointermove', (e) => {
      if (!this.active || this.tab !== 'malla') return;
      if (this.modal) { this.updateModal(e.clientX, e.clientY); return; }
      if (box && e.pointerId === box.id) {
        if (Math.hypot(e.clientX - box.x, e.clientY - box.y) > 6 && (this.M.tool || 'tocar') !== 'corte') box.moved = true;
        if (box.moved && this.M.tool === 'cuchillo') { this.drawKnife(box.x, box.y, e.clientX, e.clientY); return; }
        if (box.moved) { const x = Math.min(box.x, e.clientX), y = Math.min(box.y, e.clientY); Object.assign(this.boxEl.style, { left: x + 'px', top: y + 'px', width: Math.abs(e.clientX - box.x) + 'px', height: Math.abs(e.clientY - box.y) + 'px' }); this.boxEl.classList.remove('hidden'); }
        return;
      }
      if (e.pointerType === 'mouse' && this.M.tool === 'corte') this.previewRing(e.clientX, e.clientY);
      this._mouse = [e.clientX, e.clientY];
    }, true);
    const up = (e) => {
      if (!box || e.pointerId !== box.id) return;
      const b = box; box = null; this.boxEl.classList.add('hidden'); this.knifeEl.classList.add('hidden');
      e.stopImmediatePropagation();
      if (this.M.tool === 'cuchillo') { if (b.moved) this.knifeCut(b.x, b.y, e.clientX, e.clientY); return; }
      if (b.moved) return this.boxSelect(Math.min(b.x, e.clientX), Math.min(b.y, e.clientY), Math.max(b.x, e.clientX), Math.max(b.y, e.clientY), b.shift, b.ctrl);
      const T = this.M.tool || 'tocar';
      if (T === 'corte') return this.cutAt(e.clientX, e.clientY);
      if (T === 'bucle' || b.alt) return this.loopAt(e.clientX, e.clientY, b.shift);
      const add = this.M.add; this.M.add = b.shift; this.meshTap(e.clientX, e.clientY); this.M.add = add;
      this._skipTap = performance.now();   // el editor no debe volver a procesar este clic
    };
    dom.addEventListener('pointerup', up, true); dom.addEventListener('pointercancel', (e) => { if (box?.id === e.pointerId) { box = null; this.boxEl.classList.add('hidden'); } }, true);
    dom.addEventListener('contextmenu', (e) => { if (this.active) e.preventDefault(); });
    dom.addEventListener('wheel', (e) => {
      if (!this.active || this.tab !== 'malla' || this.M.tool !== 'corte') return;
      e.preventDefault(); e.stopImmediatePropagation();
      this.M.cuts = Math.max(1, Math.min(16, (this.M.cuts || 1) + (e.deltaY < 0 ? 1 : -1)));
      this.app.ui.toast(`Cortes: ${this.M.cuts}`, 900); if (this._mouse) this.previewRing(...this._mouse);
    }, { capture: true, passive: false });
  },
  screenOf(g, m) {
    const cam = this.app.engine.camera, r = this.app.engine.renderer.domElement.getBoundingClientRect();
    g.updateWorldMatrix(true, false);
    return (p) => { const v = new THREE.Vector3(...p).applyMatrix4(g.matrixWorld).project(cam); return [(v.x + 1) / 2 * r.width + r.left, (1 - v.y) / 2 * r.height + r.top, v.z]; };
  },
  nearestEdge(x, y, maxD = 24) {
    const g = this.meshG; if (!g) return null;
    const m = g.userData.entity.mesh, S = this.screenOf(g, m);
    let best = null, bd = maxD;
    for (const [a, b] of MD.edges(m)) {
      const A = S(MD.V(m, a)), B = S(MD.V(m, b)); if (A[2] > 1 || B[2] > 1) continue;
      const dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / L));
      const d = Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t); if (d < bd) { bd = d; best = [a, b]; }
    }
    return best;
  },
  boxSelect(x0, y0, x1, y1, add, sub) {
    const g = this.meshG; if (!g) return;
    const m = g.userData.entity.mesh, M = this.M, S = this.screenOf(g, m);
    const inside = (p) => { const s = S(p); return s[2] <= 1 && s[0] >= x0 && s[0] <= x1 && s[1] >= y0 && s[1] <= y1; };
    const hits = [];
    if (M.mode === 'vertice') for (let i = 0; i < m.v.length / 3; i++) { if (inside(MD.V(m, i))) hits.push(i); }
    else if (M.mode === 'arista') for (const [a, b] of MD.edges(m)) { if (inside(MD.V(m, a)) && inside(MD.V(m, b))) hits.push(a + '_' + b); }
    else m.f.forEach((f, fi) => { if (inside(MD.faceCenter(m, f)) || f.filter(v => inside(MD.V(m, v))).length * 2 >= f.length) hits.push(fi); });   // el centro, o la mitad de sus esquinas, dentro de la caja
    if (!add && !sub) M.sel.clear();
    for (const k of hits) sub ? M.sel.delete(k) : M.sel.add(k);
    this.refreshMesh(); this.app.ui.renderInspector();
    this.app.ui.toast(`${hits.length} ${M.mode === 'vertice' ? 'vértice(s)' : M.mode === 'arista' ? 'arista(s)' : 'cara(s)'} ${sub ? 'quitados' : 'en la caja'}`, 1200);
  },
  loopAt(x, y, add) {
    const g = this.meshG, e = this.nearestEdge(x, y); if (!g || !e) return;
    const m = g.userData.entity.mesh, M = this.M;
    if (!add) M.sel.clear();
    if (M.mode === 'cara') { for (const fi of MD.edgeRing(m, e[0], e[1]).faces) M.sel.add(fi); }
    else { const loop = MD.edgeLoop(m, e[0], e[1]); for (const [a, b] of loop) { if (M.mode === 'arista') M.sel.add(Math.min(a, b) + '_' + Math.max(a, b)); else { M.sel.add(a); M.sel.add(b); } } }
    this.refreshMesh(); this.app.ui.renderInspector();
  },
  cutAt(x, y) {
    const g = this.meshG, e = this.nearestEdge(x, y); if (!g || !e) return this.app.ui.toast('Apunta a una arista');
    const m = g.userData.entity.mesh; this._uvSnap = MD.uvSnapshot(m);
    const ne = MD.loopCut(m, e[0], e[1], this.M.cuts || 1);
    if (!ne.length) return this.app.ui.toast('Esa arista no tiene caras de 4 lados para cortar');
    this.clearPreview();
    this.M.mode = 'arista'; this.M.sel = new Set(ne);
    this.commitMesh(); this.updateShelf();
    this.app.ui.toast(`Corte en bucle: ${ne.length} arista(s) nuevas${this.kbm ? ' · G para deslizar' : ''}`);
  },
  previewRing(x, y) {
    this.clearPreview();
    const g = this.meshG, e = this.nearestEdge(x, y); if (!g || !e) return;
    const m = g.userData.entity.mesh, ring = MD.edgeRing(m, e[0], e[1]), n = this.M.cuts || 1, pts = [];
    // dibuja dónde quedarían los cortes
    const ringSet = new Set(ring.edges.map(([u, v]) => MD.edgeKey(u, v)));
    for (const fi of ring.faces) {
      const f = m.f[fi]; let i = 0; while (i < 4 && !ringSet.has(MD.edgeKey(f[i], f[(i + 1) % 4]))) i++;
      const A = MD.V(m, f[i]), B = MD.V(m, f[(i + 1) % 4]), C = MD.V(m, f[(i + 3) % 4]), D = MD.V(m, f[(i + 2) % 4]);
      for (let c = 1; c <= n; c++) { const t = c / (n + 1); pts.push(...A.map((v, k) => v + (B[k] - v) * t), ...C.map((v, k) => v + (D[k] - v) * t)); }
    }
    if (!pts.length) return;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.preview = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xffe14d, depthTest: false }));
    this.preview.renderOrder = 999; this.overlay.add(this.preview);
  },
  clearPreview() { if (this.preview) { this.overlay.remove(this.preview); this.preview.geometry.dispose(); this.preview.material.dispose(); this.preview = null; } },

  // ---------------- G / R / S con el ratón ----------------
  startModal(type, axis = null) {
    const g = this.meshG; if (!g) return;
    const m = g.userData.entity.mesh, verts = MD.vertsFromSel(m, this.M.mode, this.M.sel);
    if (!verts.length) return this.app.ui.toast('Selecciona algo primero');
    g.updateWorldMatrix(true, false);
    const c = new THREE.Vector3(); for (const i of verts) c.add(new THREE.Vector3(...MD.V(m, i))); c.divideScalar(verts.length).applyMatrix4(g.matrixWorld);
    const S = this.screenOf(g, m), cs = S(c.clone().applyMatrix4(g.matrixWorld.clone().invert()).toArray());
    const mouse = this._mouse || [cs[0] + 80, cs[1]];
    this.modal = { type, verts, orig: m.v.slice(), center: c, cs, start: mouse, mw: g.matrixWorld.clone(), inv: g.matrixWorld.clone().invert(), typed: '', axis: null, axisName: '' };
    if (axis) this.setModalAxis(axis.vec, axis.name);
    this.app.editor.attach(null); this.updateStatus();
  },
  setModalAxis(vec, name) { const md = this.modal; if (!md) return; if (md.axisName === name) { md.axis = null; md.axisName = ''; } else { md.axis = vec.clone().normalize(); md.axisName = name; } this.updateModal(...(this._mouse || md.start)); this.updateStatus(); },
  updateModal(x, y) {
    const md = this.modal, g = this.meshG; if (!md || !g) return;
    this._mouse = [x, y];
    const cam = this.app.engine.camera, m = g.userData.entity.mesh, T = new THREE.Matrix4(), c = md.center, num = md.typed === '' || md.typed === '-' ? null : parseFloat(md.typed);
    if (md.type === 'B') {   // bisel: el ancho sigue la distancia del ratón al centro
      const r = this.app.engine.renderer.domElement.getBoundingClientRect(), dist = cam.position.distanceTo(c), k = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / (cam.zoom || 1) / r.height;
      const d0 = Math.hypot(md.start[0] - md.cs[0], md.start[1] - md.cs[1]), d1 = Math.hypot(x - md.cs[0], y - md.cs[1]);
      let w = num !== null ? num : Math.max(0.005, md.w0 + (d1 - d0) * k); if (this.app.editor.snap && num === null) w = Math.max(0.025, Math.round(w * 40) / 40);
      const copy = { v: md.origMesh.v.slice(), f: md.origMesh.f.map(f => f.slice()) }, faces = MD.bevelEdges(copy, md.edges, w / md.scale);
      m.v = copy.v; m.f = copy.f; this.M.mode = 'cara'; this.M.sel = new Set(faces); md.width = w;
      this.rebuildMeshVisual(g, false);
      const t = this.status.querySelector('.wk-t'); if (t) t.textContent = `Biselar · ancho ${w.toFixed(3)} m`;
      return;
    }
    if (md.type === 'G') {
      const r = this.app.engine.renderer.domElement.getBoundingClientRect();
      const dist = cam.position.distanceTo(c), k = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / (cam.zoom || 1) / r.height;
      const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      let d = right.multiplyScalar((x - md.start[0]) * k).add(up.multiplyScalar(-(y - md.start[1]) * k));
      if (md.axis) d = md.axis.clone().multiplyScalar(num !== null ? num : d.dot(md.axis));
      if (this.app.editor.snap) d.set(Math.round(d.x * 4) / 4, Math.round(d.y * 4) / 4, Math.round(d.z * 4) / 4);
      T.makeTranslation(d.x, d.y, d.z);
      md.label = md.axis ? (num ?? d.dot(md.axis)).toFixed(3) + ' m' : `${d.x.toFixed(2)}, ${d.y.toFixed(2)}, ${d.z.toFixed(2)}`;
    } else if (md.type === 'R') {
      const a0 = Math.atan2(md.start[1] - md.cs[1], md.start[0] - md.cs[0]), a1 = Math.atan2(y - md.cs[1], x - md.cs[0]);
      let ang = num !== null ? THREE.MathUtils.degToRad(num) : -(a1 - a0);
      if (this.app.editor.snap && num === null) ang = Math.round(ang / (Math.PI / 12)) * (Math.PI / 12);
      const axis = md.axis || new THREE.Vector3().subVectors(cam.position, c).normalize();
      T.makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, ang)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      md.label = THREE.MathUtils.radToDeg(ang).toFixed(1) + '°';
    } else {
      const d0 = Math.hypot(md.start[0] - md.cs[0], md.start[1] - md.cs[1]) || 1, d1 = Math.hypot(x - md.cs[0], y - md.cs[1]);
      let f = num !== null ? num : d1 / d0; if (this.app.editor.snap && num === null) f = Math.round(f * 10) / 10;
      const s = md.axis ? new THREE.Vector3(1 + Math.abs(md.axis.x) * (f - 1), 1 + Math.abs(md.axis.y) * (f - 1), 1 + Math.abs(md.axis.z) * (f - 1)) : new THREE.Vector3(f, f, f);
      T.makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeScale(s.x, s.y, s.z)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
      md.label = '×' + f.toFixed(3);
    }
    const full = new THREE.Matrix4().multiplyMatrices(md.inv, T).multiply(md.mw), v = new THREE.Vector3();
    for (const i of md.verts) { v.set(md.orig[i * 3], md.orig[i * 3 + 1], md.orig[i * 3 + 2]).applyMatrix4(full); m.v[i * 3] = v.x; m.v[i * 3 + 1] = v.y; m.v[i * 3 + 2] = v.z; }
    this.rebuildMeshVisual(g, false);
    this.status.querySelector('.wk-t') && (this.status.querySelector('.wk-t').textContent = `${{ G: 'Mover', R: 'Rotar', S: 'Escalar' }[md.type]}${md.axisName ? ' · eje ' + md.axisName.toUpperCase() : ''} · ${md.label}`);
  },
  confirmModal() { const md = this.modal; if (!md) return; this.modal = null; if (md.type === 'B') this.M.bevel = +md.width.toFixed(3); this.commitMesh(); this.updateStatus(); },
  cancelModal() {
    const md = this.modal, g = this.meshG; if (!md) return; this.modal = null; this._uvSnap = null;
    if (g) { const m = g.userData.entity.mesh; if (md.origMesh) { m.v = md.origMesh.v; m.f = md.origMesh.f; this.M.mode = md.mode; this.M.sel = md.sel; } else m.v = md.orig; this.rebuildMeshVisual(g, true); }
    this.updateStatus();
  },
  // ---------- bisel (Ctrl+B): el ancho sigue al ratón ----------
  bevelEdgesFromSel() {
    const m = this.meshG.userData.entity.mesh, M = this.M;
    if (M.mode === 'arista') return [...M.sel];
    const vs = new Set(MD.vertsFromSel(m, M.mode, M.sel));
    if (M.mode === 'cara') { const out = new Set(); for (const fi of M.sel) { const f = m.f[fi]; if (f) for (let i = 0; i < f.length; i++) out.add(MD.edgeKey(f[i], f[(i + 1) % f.length])); } return [...out]; }
    return MD.edges(m).filter(([a, b]) => vs.has(a) && vs.has(b)).map(([a, b]) => a + '_' + b);
  },
  startBevel() {
    const g = this.meshG; if (!g) return;
    const edges = this.bevelEdgesFromSel(); if (!edges.length) return this.app.ui.toast('Selecciona aristas (o caras) para biselar');
    this._uvSnap = MD.uvSnapshot(g.userData.entity.mesh);
    this.startModal('B'); const md = this.modal; if (!md) return;
    const m = g.userData.entity.mesh, s = new THREE.Vector3(); g.getWorldScale(s);
    Object.assign(md, { edges, origMesh: { v: m.v.slice(), f: m.f.map(f => f.slice()) }, mode: this.M.mode, sel: new Set(this.M.sel), w0: this.M.bevel || 0.1, scale: (Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3 || 1, width: this.M.bevel || 0.1 });
    this.updateModal(...(this._mouse || md.start)); this.updateStatus();
  },
  // ---------- cuchillo: corta con el plano que forman la cámara y la línea trazada ----------
  drawKnife(x0, y0, x1, y1) {
    const L = Math.hypot(x1 - x0, y1 - y0), a = Math.atan2(y1 - y0, x1 - x0);
    Object.assign(this.knifeEl.style, { left: x0 + 'px', top: y0 + 'px', width: L + 'px', transform: `rotate(${a}rad)` });
    this.knifeEl.classList.remove('hidden');
  },
  knifeCut(x0, y0, x1, y1) {
    const g = this.meshG; if (!g || Math.hypot(x1 - x0, y1 - y0) < 10) return;
    const cam = this.app.engine.camera, pt = (x, y) => { this.setRay(x, y); return this.ray.ray.origin.clone().add(this.ray.ray.direction.clone().multiplyScalar(10)); };
    const C = cam.position.clone(), P1 = pt(x0, y0), P2 = pt(x1, y1);
    const nW = new THREE.Vector3().subVectors(P1, C).cross(new THREE.Vector3().subVectors(P2, C)).normalize();
    g.updateWorldMatrix(true, false);
    const inv = g.matrixWorld.clone().invert(), pL = C.clone().applyMatrix4(inv);
    const nL = nW.clone().applyMatrix3(new THREE.Matrix3().setFromMatrix4(g.matrixWorld).transpose()).normalize();
    const m = g.userData.entity.mesh, faces = MD.facesFromSel(m, this.M.mode, this.M.sel); this._uvSnap = MD.uvSnapshot(m);
    const ne = MD.bisect(m, pL.toArray(), nL.toArray(), faces.length ? faces : null);
    if (!ne.length) return this.app.ui.toast('La línea no cruzó ninguna cara');
    this.M.mode = 'arista'; this.M.sel = new Set(ne); this.commitMesh(); this.updateShelf();
    this.app.ui.toast(`Cuchillo: ${ne.length} arista(s) nuevas`);
  },

  // ---------------- radio / fuerza del pincel con F ----------------
  startRadiusModal(what) {
    const isP = this.tab === 'pintar', obj = isP ? (this.mpActive() ? this.MP : this.P) : this.S, key = what === 'radio' ? 'radius' : (isP ? 'opacity' : 'strength');
    this.radiusModal = { what, obj, key, v0: obj[key], x0: this._mouse?.[0] ?? innerWidth / 2 };
    this.updateStatus();
  },
  updateRadiusModal(x) {
    const r = this.radiusModal; if (!r) return;
    const dx = x - r.x0;
    const lo = r.obj === this.MP ? 0.01 : 0.3, hi = r.obj === this.MP ? 3 : 60;
    r.obj[r.key] = r.what === 'radio' ? Math.max(lo, Math.min(hi, +(r.v0 * Math.pow(1.01, dx)).toFixed(3))) : Math.max(0.02, Math.min(1, +(r.v0 + dx / 300).toFixed(2)));
    this.app.ui.toast(`${r.what === 'radio' ? 'Radio' : 'Fuerza'}: ${r.what === 'radio' ? r.obj[r.key].toFixed(1) + ' m' : Math.round(r.obj[r.key] * 100) + '%'}`, 600);
    if (this.mpActive()) { const hm = this._mouse && this.mpRay(...this._mouse); if (hm) this.mpCursor(hm); return; }
    const hv = this._mouse && this.raySurface(...this._mouse); if (hv) this.showCursorAt(hv.point, this.tab === 'pintar' ? this.P.radius : this.S.radius);
  },
  endRadiusModal(cancel) { const r = this.radiusModal; if (!r) return; if (cancel) r.obj[r.key] = r.v0; this.radiusModal = null; this.updateHud(); this.updateStatus(); this.app.ui.renderInspector(); },

  // ---------------- teclado ----------------
  bindKeys() {
    addEventListener('pointermove', (e) => { this._mouse = [e.clientX, e.clientY]; if (this.radiusModal) this.updateRadiusModal(e.clientX); }, { capture: true, passive: true });
    addEventListener('pointerdown', (e) => { if (this.radiusModal) { e.preventDefault(); e.stopImmediatePropagation(); this.endRadiusModal(e.button === 2); } }, true);
    addEventListener('keydown', (e) => {
      if (isTyping() || this.app.playing) return;
      const k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      // Tab: entrar / salir del editor de malla
      if (e.key === 'Tab' && !e.ctrlKey && !this.app.uiEd?.active && !this.app.lienzo2d?.isOpen) {   // en Lienzo 2D, Tab no abre la malla
        stop();
        if (this.active) return this.close();
        const sel = this.app.objects.get(this.app.selected)?.userData.entity;
        return this.open(sel?.type === 'malla' ? 'malla' : this.tab);
      }
      if (!this.active) return;
      if (k === 'n' && !e.ctrlKey) { stop(); return this.toggleNPanel(); }
      if (this.radiusModal) { stop(); if (e.key === 'Escape') this.endRadiusModal(true); else if (e.key === 'Enter') this.endRadiusModal(false); return; }
      if (this.modal) {
        stop();
        const md = this.modal;
        if (e.key === 'Escape') return this.cancelModal();
        if (e.key === 'Enter') return this.confirmModal();
        if (AX[k]) return this.setModalAxis(AX[k], k);
        if (/^[0-9.]$/.test(e.key) || (e.key === '-' && !md.typed)) { md.typed += e.key; this.updateModal(...(this._mouse || md.start)); return; }
        if (e.key === 'Backspace') { md.typed = md.typed.slice(0, -1); this.updateModal(...(this._mouse || md.start)); return; }
        if ('grs'.includes(k)) { const t = k.toUpperCase(); if (t !== md.type) { const keep = md.orig; this.cancelModal(); this.startModal(t); if (this.modal) this.modal.orig = keep; } }
        return;
      }
      if (this.tab === 'esculpir' || this.tab === 'pintar') {
        if (k === 'f') { stop(); return this.startRadiusModal(e.shiftKey ? 'fuerza' : 'radio'); }
        if (e.key === '[' || e.key === ']') { stop(); const o = this.tab === 'pintar' ? (this.mpActive() ? this.MP : this.P) : this.S; o.radius = Math.max(0.3, Math.min(60, +(o.radius * (e.key === ']' ? 1.15 : 1 / 1.15)).toFixed(2))); this.updateHud(); this.app.ui.toast(`Radio: ${o.radius.toFixed(1)} m`, 700); return; }
        if (this.tab === 'esculpir' && /^[1-9]$/.test(e.key) && !e.ctrlKey) { const t = Object.keys(SCULPT_TOOLS)[+e.key - 1]; if (t) { stop(); this.S.tool = t; this.updateShelf(); this.updateHud(); this.app.ui.renderInspector(); } return; }
        return;
      }
      if (this.tab !== 'malla' || !this.meshG) return;
      const M = this.M;
      if (e.ctrlKey && k === 'r') { stop(); return this.setMeshTool(M.tool === 'corte' ? 'tocar' : 'corte'); }
      if (e.ctrlKey && k === 'i') { stop(); return this.meshOp('invertir'); }
      if (e.ctrlKey && k === 'b') { stop(); return this.startBevel(); }
      if (e.ctrlKey && k === 'e') { stop(); return this.uvOp('costura'); }
      if (e.ctrlKey || e.metaKey) return;   // Ctrl+Z / Ctrl+S… quedan para el editor
      if (e.altKey && k === 'a') { stop(); return this.meshOp('nada'); }
      if (e.key === 'Escape' && M.tool && M.tool !== 'tocar') { stop(); return this.setMeshTool('tocar'); }
      const map = { a: 'todo', x: 'borrar', delete: 'borrar', f: 'rellenar', m: 'unir', i: 'inset', l: 'conectado' };
      if (k === 'g' || k === 'r' || (k === 's' && !e.shiftKey)) { stop(); return this.startModal(k.toUpperCase()); }
      if (k === 'e') { stop(); return this.extrudeMove(); }
      if (k === 'd' && e.shiftKey) { stop(); this.meshOp('duplicar'); return this.startModal('G'); }
      if (k === 'b') { stop(); return this.setMeshTool(M.tool === 'caja' ? 'tocar' : 'caja'); }
      if (k === 'k') { stop(); return this.setMeshTool(M.tool === 'cuchillo' ? 'tocar' : 'cuchillo'); }
      if (k === 'u') { stop(); return this.uvMenu(); }
      if (k === '1') { stop(); return this.setMeshMode('vertice'); }
      if (k === '2') { stop(); return this.setMeshMode('arista'); }
      if (k === '3') { stop(); return this.setMeshMode('cara'); }
      if (map[k]) { stop(); this.meshOp(map[k]); }
    }, true);
    // Ctrl / Mayús mientras se esculpe: invertir o suavizar
    const mod = (e) => {
      if (!this.active || this.tab !== 'esculpir') return;
      const S = this.S;
      if (e.type === 'keydown' && !this._modTool) {
        if (e.key === 'Shift') { this._modTool = S.tool; S.tool = 'suavizar'; }
        else if (e.key === 'Control' && (S.tool === 'subir' || S.tool === 'bajar')) { this._modTool = S.tool; S.tool = S.tool === 'subir' ? 'bajar' : 'subir'; }
      } else if (e.type === 'keyup' && this._modTool && (e.key === 'Shift' || e.key === 'Control')) { S.tool = this._modTool; this._modTool = null; }
    };
    addEventListener('keydown', mod, true); addEventListener('keyup', mod, true);
  },
  extrudeMove() {
    const g = this.meshG; if (!g) return;
    const m = g.userData.entity.mesh, faces = MD.facesFromSel(m, this.M.mode, this.M.sel);
    if (!faces.length) return this.app.ui.toast('Selecciona caras para extruir');
    const n = new THREE.Vector3(); for (const fi of faces) n.add(new THREE.Vector3(...MD.faceNormal(m, m.f[fi])));
    n.normalize().transformDirection(g.matrixWorld);
    this._uvSnap = MD.uvSnapshot(m);
    MD.extrude(m, faces, 0.0001); this.M.mode = 'cara'; this.M.sel = new Set(faces);
    this.rebuildMeshVisual(g, true);
    this.startModal('G', { vec: n, name: 'normal' });
  },
};
