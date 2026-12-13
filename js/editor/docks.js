// Paneles acoplados del editor Jerarquía a la izquierda, Inspector a la derecha.
// En pantallas anchas (celular horizontal) empujan el visor 3D; en vertical se abren como cajones.
import { TYPES, defaultData } from '../core/gameobject.js';
import { h } from './dom.js';

const LAYOUT_KEY = 'nextco_layout';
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
    this.L = Object.assign({ l: clamp(Math.round(W * 0.2), 150, 240), r: clamp(Math.round(W * 0.29), 220, 320), lOpen: true, rOpen: true, group: true, folds: ['Geometría'], tree: true, efolds: [] }, readJ(LAYOUT_KEY, {}));
    this.drawer = null;            // 'left' | 'right' | null (modo cajón)
    this.insLock = null;
    this.hier = document.getElementById('hier-body');
    this.ins = document.getElementById('ins-body');
    this.dockL = document.getElementById('dock-left');
    this.dockR = document.getElementById('dock-right');
    document.body.classList.add('editing');

    document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => this.toggleDock(b.dataset.close, false));
    document.getElementById('dock-scrim').onclick = () => { this.drawer = null; this.layout(); };
    document.getElementById('hier-group').onclick = () => { this.L.tree = !this.L.tree; this.saveLayout(); this.renderHierarchy(); this.toast?.(this.L.tree ? 'Jerarquía: árbol (padres e hijos)' : 'Jerarquía: agrupada por tipo'); };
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
    const app = this.app, tree = app.tree, q = (this._filter || '').trim().toLowerCase();
    const gbtn = document.getElementById('hier-group');
    gbtn.classList.toggle('on', !this.L.tree); gbtn.textContent = this.L.tree ? '🌳' : '▤'; gbtn.title = this.L.tree ? 'Vista: árbol · tocar para agrupar por tipo' : 'Vista: por tipo · tocar para ver el árbol';
    const multi = this._multi, rows = [];
    const row = (d, depth, kids = false) => {
      const comps = [d.physics && '⚙', d.particles && '✺', d.animator && '🎞', d.events?.length && '⚡', d.fsm && '🧠', d.audio && '🔊'].filter(Boolean).join('');
      const open = !this.L.efolds.includes(d.id), off = d.visible === false || tree.hiddenByParent(d.id);
      return h('div', { class: 'hrow' + (app.selected === d.id ? ' sel' : '') + (off ? ' off' : '') + (d.editorHidden ? ' ghost' : '') + (multi?.has(d.id) ? ' msel' : ''), 'data-id': d.id, style: `--d:${depth}` },
        kids ? h('span', { class: 'h-tri' + (open ? ' open' : ''), 'data-efold': d.id }, '▸') : h('span', { class: 'h-tri none' }),
        multi ? h('span', { class: 'h-chk' }, multi.has(d.id) ? '☑' : '☐') : null,
        h('span', { class: 'h-ico' }, TYPES[d.type]?.icon || '?'),
        h('span', { class: 'h-name' }, d.name),
        comps ? h('span', { class: 'h-comps' }, comps) : null,
        this.L.tree && !q && !multi ? h('span', { class: 'h-grip', title: 'Arrastra para mover o hacer hijo' }, '⠿') : null,
        h('button', { class: 'h-eye', title: 'Visible' }, d.visible === false ? '◌' : '👁'));
    };
    const all = [...app.objects.values()].map(g => g.userData.entity);
    const ents = all.filter(d => !q || d.name.toLowerCase().includes(q) || (d.tag || '').toLowerCase().includes(q) || (TYPES[d.type]?.label || '').toLowerCase().includes(q));
    if (this._pickParent) rows.push(h('div', { class: 'hpick' }, h('b', {}, `Toca el nuevo padre de ${this._pickParent.length > 1 ? this._pickParent.length + ' objetos' : '"' + (tree.ent(this._pickParent[0])?.name || '') + '"'}`),
      h('button', { onclick: () => { this.hierSetParent(this._pickParent, null); this._pickParent = null; } }, 'A la raíz'), h('button', { onclick: () => { this._pickParent = null; this.renderHierarchy(); } }, 'Cancelar')));
    if (multi) rows.push(h('div', { class: 'hpick' }, h('b', {}, `${multi.size} seleccionado(s)`),
      h('button', { disabled: !multi.size || null, onclick: () => this.groupObjects([...multi]) }, '⬚ Agrupar'),
      h('button', { disabled: !multi.size || null, onclick: () => { this._pickParent = [...multi]; this._multi = null; this.renderHierarchy(); } }, '↳ Hacer hijos de…'),
      h('button', { disabled: !multi.size || null, onclick: () => { if (confirm(`¿Eliminar ${multi.size} objeto(s) y sus hijos?`)) { [...multi].forEach(id => app.removeEntity(id)); this._multi = null; } } }, '🗑'),
      h('button', { onclick: () => { this._multi = null; this.renderHierarchy(); } }, 'Listo')));
    rows.push(h('div', { class: 'hrow hroot', 'data-root': '1' }, h('span', { class: 'h-ico' }, app.currentScene()?.kind === 'menu' ? '🅼' : '◆'), h('span', { class: 'h-name' }, app.sceneName || app.projectName), h('span', { class: 'h-count' }, String(all.length))));
    if (app.sceneUI?.elements.length) rows.push(h('div', { class: 'hrow hcanvas', onclick: () => this.action('lienzo') }, h('span', { class: 'h-ico' }, '▣'), h('span', { class: 'h-name' }, `Lienzo UI (${app.sceneUI.elements.length})`), h('span', { class: 'h-comps' }, 'editar ›')));
    if (q) {
      for (const d of ents) rows.push(row(d, 1));
    } else if (this.L.tree) {
      for (const { id, depth } of tree.rows(new Set(this.L.efolds))) { const d = tree.ent(id); if (d) rows.push(row(d, depth + 1, tree.hasChildren(id))); }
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
    if (!all.length || (q && !ents.length)) rows.push(h('div', { class: 'hempty' }, q ? 'Sin resultados' : 'Escena vacía. Usa ＋ para crear.'));
    const top = this.hier.scrollTop;
    this.hier.replaceChildren(...rows);
    this.hier.scrollTop = top;
  },

  // ---------- padre / hijo ----------
  hierSetParent(ids, parent, opts = {}) {
    const app = this.app; let bad = 0;
    for (const id of ids) if (!app.tree.setParent(id, parent, opts)) bad++;
    if (parent && this.L.efolds.includes(parent)) { this.L.efolds = this.L.efolds.filter(x => x !== parent); this.saveLayout(); }
    if (bad) this.toast?.('Un objeto no puede ser hijo de sí mismo ni de sus propios hijos');
    for (const id of ids) { const g = app.objects.get(id); if (g) app.applyVisibility(g); }
    app.changed(); app.emit('scene'); this.renderInspector();
  },
  unparent(id) { this.hierSetParent([id], this.app.tree.parentOf(this.app.tree.parentOf(id)) || null, { after: this.app.tree.parentOf(id) }); },
  /** crea un objeto vacío y mete dentro a los objetos dados (como "Agrupar") */
  async groupObjects(ids) {
    const app = this.app, tree = app.tree;
    ids = ids.filter(id => !ids.some(o => o !== id && tree.ancestors(id).includes(o)));   // si va el padre, sus hijos ya van con él
    if (!ids.length) return;
    const ents = ids.map(id => tree.ent(id)).filter(Boolean);
    const c = [0, 1, 2].map(i => Math.round(ents.reduce((s, d) => s + d.pos[i], 0) / ents.length * 100) / 100);
    const grp = defaultData('vacio', { name: ents.length > 1 ? 'Grupo' : ents[0].name + ' (grupo)', pos: c });
    const parent = tree.parentOf(ids[0]);
    if (parent) grp.parent = parent;
    await app.addEntity(grp, { silent: true });
    tree.move(grp.id, ids[0]);
    for (const id of ids) tree.setParent(id, grp.id);
    this._multi = null;
    app.changed(); app.emit('scene'); app.select(grp.id);
    this.toast?.(`${ids.length} objeto(s) dentro de "${grp.name}"`);
  },
  async createEmptyChild(id) {
    const app = this.app, d = app.tree.ent(id); if (!d) return;
    const e = defaultData('vacio', { name: 'Objeto vacío', pos: [...d.pos], parent: id });
    await app.addEntity(e, { silent: true });
    app.tree.move(e.id, id, true);
    if (this.L.efolds.includes(id)) { this.L.efolds = this.L.efolds.filter(x => x !== id); this.saveLayout(); }
    app.changed(); app.emit('scene'); app.select(e.id);
  },
  // cambia solo el resaltado y revela el objeto seleccionado (abre su carpeta si está plegada)
  syncHierarchySel() {
    if (!this.dockOpen('left')) { this._hierDirty = true; return; }
    const id = this.app.selected, d = id && this.app.objects.get(id)?.userData.entity;
    if (d && this.L.tree && !this._filter) {
      const anc = this.app.tree.ancestors(d.id).filter(a => this.L.efolds.includes(a));
      if (anc.length) { this.L.efolds = this.L.efolds.filter(f => !anc.includes(f)); this.saveLayout(); this.renderHierarchy(); }
    } else if (d && !this.L.tree && !this._filter) {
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
    // arrastrar con ⠿: soltar en el centro de otra fila = hacerlo hijo; arriba/abajo = moverlo antes/después
    let drag = null;
    const clearMarks = () => el.querySelectorAll('.drop-in,.drop-before,.drop-after').forEach(x => x.classList.remove('drop-in', 'drop-before', 'drop-after'));
    el.addEventListener('pointerdown', (e) => {
      const grip = e.target.closest('.h-grip'); if (!grip) return;
      const r = grip.closest('.hrow[data-id]'); e.preventDefault(); e.stopPropagation();
      drag = { id: r.dataset.id, row: r, y: e.clientY, moved: false, target: null };
      grip.setPointerCapture(e.pointerId); r.classList.add('dragging');
    }, true);
    el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (Math.abs(e.clientY - drag.y) > 6) drag.moved = true;
      if (!drag.moved) return;
      const b = el.getBoundingClientRect();   // desplaza la lista al acercarse a los bordes
      if (e.clientY < b.top + 30) el.scrollTop -= 8; else if (e.clientY > b.bottom - 30) el.scrollTop += 8;
      clearMarks();
      const under = document.elementFromPoint(b.left + b.width / 2, e.clientY)?.closest('.hrow');
      if (!under || under === drag.row) { drag.target = null; return; }
      if (under.dataset.root) { under.classList.add('drop-in'); drag.target = { root: true }; return; }
      if (!under.dataset.id) { drag.target = null; return; }
      const rr = under.getBoundingClientRect(), f = (e.clientY - rr.top) / rr.height;
      const zone = f < 0.28 ? 'before' : f > 0.72 ? 'after' : 'in';
      under.classList.add('drop-' + zone); drag.target = { id: under.dataset.id, zone };
    });
    const dragEnd = () => {
      if (!drag) return;
      const { id, target, moved, row } = drag; drag = null; clearMarks(); row.classList.remove('dragging');
      if (!moved || !target) return;
      const tree = app.tree;
      if (target.root) return this.hierSetParent([id], null);
      if (target.zone === 'in') return this.hierSetParent([id], target.id);
      const p = tree.parentOf(target.id);
      this.hierSetParent([id], p, target.zone === 'before' ? { before: target.id } : { after: target.id });
    };
    el.addEventListener('pointerup', dragEnd); el.addEventListener('pointercancel', () => { if (drag) { drag.row.classList.remove('dragging'); drag = null; clearMarks(); } });
    el.addEventListener('pointerdown', (e) => {
      const r = e.target.closest('.hrow[data-id]'); if (!r || e.target.closest('.h-eye') || e.target.closest('.h-grip') || e.target.closest('.h-tri')) return;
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
      const tri = e.target.closest('[data-efold]');
      if (tri) { const t = tri.dataset.efold; this.L.efolds = this.L.efolds.includes(t) ? this.L.efolds.filter(x => x !== t) : [...this.L.efolds, t]; this.saveLayout(); this.renderHierarchy(); return; }
      const rowEl = e.target.closest('.hrow[data-id]');
      if (rowEl && this._pickParent) { const ids = this._pickParent; this._pickParent = null; this.hierSetParent(ids, rowEl.dataset.id); return; }
      if (e.target.closest('.hroot') && this._pickParent) { const ids = this._pickParent; this._pickParent = null; this.hierSetParent(ids, null); return; }
      if (rowEl && this._multi) { const id = rowEl.dataset.id; this._multi.has(id) ? this._multi.delete(id) : this._multi.add(id); this.renderHierarchy(); return; }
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
      { label: '＋ Crear hijo vacío', fn: () => this.createEmptyChild(id) },
      { label: '⬚ Agrupar en un objeto vacío', fn: () => this.groupObjects([id]) },
      { label: '↳ Hacer hijo de…', fn: () => { this._pickParent = [id]; if (!this.L.tree) { this.L.tree = true; this.saveLayout(); } this.renderHierarchy(); } },
      app.tree.parentOf(id) ? { label: '↰ Soltar del padre', fn: () => this.unparent(id) } : null,
      { label: '☑ Seleccionar varios…', fn: () => { this._multi = new Set([id]); this.renderHierarchy(); } },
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
    if (this.app.worldEd?.active) {   // el editor de mundos usa el panel derecho 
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
