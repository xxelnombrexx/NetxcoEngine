// Paneles acoplados del editor (estilo Unity): Jerarquía a la izquierda, Inspector a la derecha.
// En pantallas anchas (celular horizontal) empujan el visor 3D; en vertical se abren como cajones.
import { TYPES } from '../core/gameobject.js';
import { h } from './dom.js';

const LAYOUT_KEY = 'doomed_layout';
const PRIMS = ['cubo', 'plano', 'cilindro', 'esfera', 'cono', 'piramide', 'prisma', 'capsula', 'toroide', 'icosaedro', 'rampa', 'escalera', 'arco'];
export const HIER_GROUPS = [
  ['Geometría', '▦', PRIMS],
  ['Jugador y enemigos', '☺', ['spawn', 'enemigo', 'salida']],
  ['Objetos y pickups', '◇', ['objeto', 'pickup']],
  ['Luces', '☼', ['luz']],
  ['Efectos y lógica', '✺', ['particulas', 'sprite', 'quad', 'trigger', 'vacio']],
  ['Terreno y mallas', '⛰', ['terreno', 'malla']],
  ['Mapa y cámaras', '🗺', ['mapa', 'camara']],
  ['Modelos y video', '🧊', ['modelo', 'video']],
];
const DRAWER_BELOW = 700;   // px de ancho bajo los cuales los paneles son cajones
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export const DockUI = {
  initDocks() {
    const W = innerWidth;
    this.L = Object.assign({ l: clamp(Math.round(W * 0.2), 150, 240), r: clamp(Math.round(W * 0.29), 220, 320), lOpen: true, rOpen: true, group: true, folds: ['Geometría'] }, readJ(LAYOUT_KEY, {}));
    this.drawer = null;            // 'left' | 'right' | null (modo cajón)
    this.insLock = null;
    this.hier = document.getElementById('hier-body');
    this.ins = document.getElementById('ins-body');
    this.dockL = document.getElementById('dock-left');
    this.dockR = document.getElementById('dock-right');
    document.body.classList.add('editing');

    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => this.toggleDock(b.dataset.close, false));
    document.getElementById('dock-scrim').onclick = () => { this.drawer = null; this.layout(); };
    document.getElementById('hier-group').onclick = () => { this.L.group = !this.L.group; this.saveLayout(); this.renderHierarchy(); };
    const add = document.getElementById('hier-add');
    add.onclick = (e) => { e.stopPropagation(); this.openMenu('hier-add', add, this.createMenuItems()); };
    add.classList.add('mt');   // para que el menú no se cierre al tocarlo
    const search = document.getElementById('hier-search');
    search.addEventListener('input', () => { this._filter = search.value; this.renderHierarchy(); });
    const lock = document.getElementById('ins-lock');
    lock.onclick = () => {
      this.insLock = this.insLock ? null : this.app.selected;
      lock.textContent = this.insLock ? '🔒' : '🔓'; lock.classList.toggle('on', !!this.insLock);
      this.toast(this.insLock ? 'Inspector bloqueado en este objeto' : 'Inspector desbloqueado');
      this.renderInspector();
    };
    this.bindHierarchy();
    this.bindGrips();
    let rt = 0;
    window.addEventListener('resize', () => { clearTimeout(rt); rt = setTimeout(() => this.layout(), 120); });
    this.layout();
  },
  saveLayout() { try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(this.L)); } catch {} },
  get isDrawer() { return innerWidth < DRAWER_BELOW; },
  dockOpen(side) { return this.isDrawer ? this.drawer === side : (side === 'left' ? this.L.lOpen : this.L.rOpen); },

  toggleDock(side, force) {
    const on = force ?? !this.dockOpen(side);
    if (this.isDrawer) this.drawer = on ? side : (this.drawer === side ? null : this.drawer);
    else { if (side === 'left') this.L.lOpen = on; else this.L.rOpen = on; this.saveLayout(); }
    this.layout();
  },
  resetLayout() {
    const W = innerWidth;
    Object.assign(this.L, { l: clamp(Math.round(W * 0.2), 150, 240), r: clamp(Math.round(W * 0.29), 220, 320), lOpen: true, rOpen: true });
    this.saveLayout(); this.layout(); this.toast('Diseño restablecido');
  },
  layout() {
    const drawer = this.isDrawer, root = document.documentElement.style;
    const maxW = Math.max(160, innerWidth * 0.42);
    this.L.l = clamp(this.L.l, 140, maxW); this.L.r = clamp(this.L.r, 190, maxW);
    const lo = this.dockOpen('left'), ro = this.dockOpen('right');
    document.body.classList.toggle('dock-drawer', drawer);
    this.dockL.classList.toggle('open', lo); this.dockR.classList.toggle('open', ro);
    root.setProperty('--dl', this.L.l + 'px'); root.setProperty('--dr', this.L.r + 'px');
    root.setProperty('--dlw', !drawer && lo ? this.L.l + 'px' : '0px');
    root.setProperty('--drw', !drawer && ro ? this.L.r + 'px' : '0px');
    document.getElementById('dock-scrim').classList.toggle('on', drawer && !!this.drawer);
    document.querySelectorAll('#toolbar .tb-dock').forEach(b => b.classList.toggle('on', this.dockOpen(b.dataset.act === 'hierarchy' ? 'left' : 'right')));
    if (lo && this._hierDirty) this.renderHierarchy();
    if (ro && this._insDirty) this.renderInspector();
  },
  // arrastrar el borde interior para cambiar el ancho
  bindGrips() {
    document.querySelectorAll('.dock-grip').forEach(grip => {
      const side = grip.dataset.side;
      grip.addEventListener('pointerdown', (e) => {
        e.preventDefault(); try { grip.setPointerCapture(e.pointerId); } catch {}
        grip.classList.add('drag');
        const move = (ev) => {
          if (side === 'left') this.L.l = ev.clientX; else this.L.r = innerWidth - ev.clientX;
          this.layout();
        };
        const up = () => { grip.classList.remove('drag'); grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up); this.saveLayout(); };
        grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
      });
      grip.addEventListener('dblclick', () => this.resetLayout());
    });
  },

  // ======================= JERARQUÍA =======================
  createMenuItems() {
    if (this.app.uiEd?.active) return this.app.uiEd.createMenuItems();
    const out = [];
    for (const [i, [title, types]] of this.createGroups().entries()) {
      if (i) out.push('-');
      out.push({ label: title, disabled: true, fn: () => {} });
      for (const t of types) out.push({ label: `${TYPES[t].icon}  ${TYPES[t].label}`, fn: () => this.create(t) });
    }
    return out;
  },
  renderHierarchy() {
    if (!this.dockOpen('left')) { this._hierDirty = true; return; }
    this._hierDirty = false;
    document.querySelector('#dock-left .dt-t').textContent = this.app.uiEd?.active ? '▣ Lienzo' : '☰ Jerarquía';
    if (this.app.uiEd?.active) { this.app.uiEd.renderHierarchy(this.hier); return; }
    const app = this.app, q = (this._filter || '').trim().toLowerCase();
    document.getElementById('hier-group').classList.toggle('on', this.L.group);
    const rows = [];
    const row = (d, depth) => {
      const comps = [d.physics && '⚙', d.particles && '✺', d.animator && '🎞', d.events?.length && '⚡', d.fsm && '🧠', d.audio && '🔊'].filter(Boolean).join('');
      return h('div', { class: 'hrow' + (app.selected === d.id ? ' sel' : '') + (d.visible === false ? ' off' : '') + (d.editorHidden ? ' ghost' : ''), 'data-id': d.id, style: `--d:${depth}` },
        h('span', { class: 'h-ico' }, TYPES[d.type]?.icon || '?'),
        h('span', { class: 'h-name' }, d.name),
        comps ? h('span', { class: 'h-comps' }, comps) : null,
        h('button', { class: 'h-eye', title: 'Visible' }, d.visible === false ? '◌' : '👁'));
    };
    const ents = [...app.objects.values()].map(g => g.userData.entity)
      .filter(d => !q || d.name.toLowerCase().includes(q) || (d.tag || '').toLowerCase().includes(q) || (TYPES[d.type]?.label || '').toLowerCase().includes(q));
    rows.push(h('div', { class: 'hrow hroot' }, h('span', { class: 'h-ico' }, app.currentScene()?.kind === 'menu' ? '🅼' : '◆'), h('span', { class: 'h-name' }, app.sceneName || app.projectName), h('span', { class: 'h-count' }, String(ents.length))));
    if (app.sceneUI?.elements.length) rows.push(h('div', { class: 'hrow hcanvas', onclick: () => this.action('lienzo') }, h('span', { class: 'h-ico' }, '▣'), h('span', { class: 'h-name' }, `Lienzo UI (${app.sceneUI.elements.length})`), h('span', { class: 'h-comps' }, 'editar ›')));
    if (!this.L.group || q) {
      for (const d of ents) rows.push(row(d, 1));
    } else {
      const known = new Set(HIER_GROUPS.flatMap(g => g[2]));
      const groups = [...HIER_GROUPS, ['Otros', '•', null]];
      for (const [title, icon, types] of groups) {
        const list = ents.filter(d => types ? types.includes(d.type) : !known.has(d.type));
        if (!list.length) continue;
        const open = !this.L.folds.includes(title);
        rows.push(h('div', { class: 'hrow hfold' + (open ? ' open' : ''), 'data-fold': title, style: '--d:1' },
          h('span', { class: 'h-tri' }, '▸'), h('span', { class: 'h-ico' }, icon), h('span', { class: 'h-name' }, title), h('span', { class: 'h-count' }, String(list.length))));
        if (open) for (const d of list) rows.push(row(d, 2));
      }
    }
    if (rows.length === 1) rows.push(h('div', { class: 'hempty' }, q ? 'Sin resultados' : 'Escena vacía. Usa ＋ para crear.'));
    const top = this.hier.scrollTop;
    this.hier.replaceChildren(...rows);
    this.hier.scrollTop = top;
  },
  // cambia solo el resaltado y revela el objeto seleccionado (abre su carpeta si está plegada)
  syncHierarchySel() {
    if (!this.dockOpen('left')) { this._hierDirty = true; return; }
    const id = this.app.selected, d = id && this.app.objects.get(id)?.userData.entity;
    if (d && this.L.group && !this._filter) {
      const grp = HIER_GROUPS.find(g => g[2].includes(d.type))?.[0] || 'Otros';
      if (this.L.folds.includes(grp)) { this.L.folds = this.L.folds.filter(f => f !== grp); this.saveLayout(); this.renderHierarchy(); }
    }
    let selEl = null;
    this.hier.querySelectorAll('.hrow[data-id]').forEach(r => { const on = r.dataset.id === id; r.classList.toggle('sel', on); if (on) selEl = r; });
    if (selEl) {
      const b = this.hier.getBoundingClientRect(), r = selEl.getBoundingClientRect();
      if (r.top < b.top || r.bottom > b.bottom) this.hier.scrollTop += r.top - b.top - b.height / 3;
    }
  },
  bindHierarchy() {
    const el = this.hier, app = this.app;
    let press = null, lastTap = { id: null, t: 0 };
    el.addEventListener('pointerdown', (e) => {
      const r = e.target.closest('.hrow[data-id]'); if (!r || e.target.closest('.h-eye')) return;
      press = { id: r.dataset.id, x: e.clientX, y: e.clientY, long: false, el: r };
      press.timer = setTimeout(() => { if (!press) return; press.long = true; this.hierContext(press.id, press.el); }, 520);
    });
    el.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.timer); press = null; } });
    const end = () => { if (press) clearTimeout(press.timer); };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', () => { end(); press = null; });
    el.addEventListener('click', (e) => {
      const eye = e.target.closest('.h-eye');
      if (eye) {
        const d = app.objects.get(eye.parentElement.dataset.id)?.userData.entity; if (!d) return;
        d.visible = d.visible === false; app.updateEntity(d.id); app.changed?.(); this.renderHierarchy();
        if (d.id === app.selected) this.renderInspector();
        return;
      }
      const f = e.target.closest('.hfold');
      if (f) {
        const t = f.dataset.fold, L = this.L;
        L.folds = L.folds.includes(t) ? L.folds.filter(x => x !== t) : [...L.folds, t];
        this.saveLayout(); this.renderHierarchy(); return;
      }
      if (e.target.closest('.hroot')) { app.select(null); return; }
      const r = e.target.closest('.hrow[data-id]'); if (!r) return;
      if (press?.long) { press = null; return; }
      press = null;
      const id = r.dataset.id, now = performance.now();
      if (lastTap.id === id && now - lastTap.t < 380) { app.editor.focus(app.objects.get(id)); lastTap.t = 0; }
      else { app.select(id); lastTap = { id, t: now }; }
      if (this.isDrawer) { this.drawer = null; this.layout(); }
    });
  },
  hierContext(id, anchor) {
    const app = this.app, d = app.objects.get(id)?.userData.entity; if (!d) return;
    app.select(id);
    this.openMenu('ctx', anchor, [
      { label: 'Renombrar…', fn: () => { const n = prompt('Nombre', d.name); if (n?.trim()) { d.name = n.trim(); app.updateEntity(id); app.changed?.(); this.renderHierarchy(); this.renderInspector(); } } },
      { label: 'Enfocar', key: 'F', fn: () => app.editor.focus(app.objects.get(id)) },
      { label: 'Duplicar', key: '⌘D', fn: () => app.duplicate(id) },
      '-',
      { label: d.visible === false ? 'Mostrar' : 'Ocultar', fn: () => { d.visible = d.visible === false; app.updateEntity(id); this.renderHierarchy(); } },
      { label: 'Oculto en editor', check: !!d.editorHidden, fn: () => { d.editorHidden = !d.editorHidden; app.updateEntity(id); this.renderHierarchy(); } },
      '-',
      { label: 'Eliminar', key: '⌫', fn: () => { if (confirm(`¿Eliminar "${d.name}"?`)) app.removeEntity(id); } },
    ]);
  },

  // ======================= INSPECTOR acoplado =======================
  inspectedId() {
    if (this.insLock && !this.app.objects.has(this.insLock)) { this.insLock = null; const b = document.getElementById('ins-lock'); b.textContent = '🔓'; b.classList.remove('on'); }
    return this.insLock || this.app.selected;
  },
  renderInspector(resetScroll = false) {
    if (!this.dockOpen('right')) { this._insDirty = true; return; }
    this._insDirty = false;
    if (this.app.uiEd?.active) {
      const top = resetScroll ? 0 : this.ins.scrollTop;
      this.ins.replaceChildren(); this.app.uiEd.renderPanel(this.ins); this.ins.scrollTop = top;
      document.querySelector('#dock-right .dt-t').textContent = '▣ Inspector UI';
      return;
    }
    if (this.app.worldEd?.active) {   // el editor de mundos usa el panel derecho (como las herramientas de terreno de Unity)
      const top = resetScroll ? 0 : this.ins.scrollTop;
      this.ins.replaceChildren(); this.app.worldEd.renderPanel(this.ins); this.ins.scrollTop = top;
      document.querySelector('#dock-right .dt-t').textContent = '🖌 Editor de mundos';
      return;
    }
    document.querySelector('#dock-right .dt-t').textContent = 'ⓘ Inspector';
    const id = this.inspectedId();
    const top = resetScroll || id !== this._insShown ? 0 : this.ins.scrollTop;
    this._insShown = id;
    this.ins.replaceChildren();
    this.vecRefs = null;
    this.render_inspector(this.ins, id);
    this.ins.scrollTop = top;
  },
};
