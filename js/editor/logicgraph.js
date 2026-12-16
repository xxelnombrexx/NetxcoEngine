// Editor de lógica con cables (v3.7, espacio Lógica). Bloques CUANDO / FLUJO / HACER unidos arrastrando
// con el dedo o el ratón desde una salida (●, derecha) hasta la entrada (●, izquierda) de otro bloque.
// Soltar un cable en el vacío abre el menú para crear ahí el bloque siguiente, ya unido.
import { h } from './dom.js';
import { EVENT_TRIGGERS, EVENT_ACTIONS } from '../core/events.js';
import { TRIGGER_GROUPS, FLOW, ACTION_GROUPS, KIND_COLOR, labelOf, outsOf, hasIn, paramsOf, addNode, emptyLogic } from '../core/logic.js';

const KIND_TXT = { cuando: '⚡ CUANDO', flujo: 'FLUJO ·', hacer: '▶ HACER' };
const OPS = [['=', '= poner'], ['+', '+ sumar'], ['-', '− restar'], ['*', '× multiplicar'], ['/', '÷ dividir'], ['azar', 'al azar (0 a valor)']];
const UI_ACC = ['mostrar', 'ocultar', 'alternar'];
const PART = ['rafaga', 'activar', 'desactivar'];

export class LogicGraph {
  constructor(app) {
    this.app = app; this.d = null; this.G = null; this.view = { x: 30, y: 30, z: 1 }; this.sel = null;
    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.links.setAttribute('class', 'ne-links lgc-links');
    this.world = h('div', { class: 'ne-world' }); this.world.append(this.links);
    this.viewEl = h('div', { class: 'ne-view lgc-view' }, this.world);
    this.hint = h('div', { class: 'ne-hint hidden' });
    this.ghost = h('span', { class: 'lgc-ghost' });
    this.el = h('div', { class: 'ne-main lgc' }, this.viewEl, this.hint, this.ghost);
    this.bind();
  }
  // ---------------- cargar ----------------
  load(d) {
    this.d = d; this.G = d ? (d.logic ||= emptyLogic()) : null; this.sel = null;
    this.render();
    requestAnimationFrame(() => { if (this.G?.nodes.length) this.fit(); else { this.view = { x: 30, y: 30, z: 1 }; this.applyView(); } });
  }
  changed(rerender = true) { this.app.changed(); if (rerender) this.render(); }
  // ---------------- dibujar ----------------
  render() {
    this.world.querySelectorAll('.ne-node').forEach(n => n.remove()); this.nodeEls = new Map();
    if (!this.G) { this.links.replaceChildren(); return; }
    this.hint.classList.toggle('hidden', !!this.G.nodes.length);
    this.hint.replaceChildren(h('b', {}, `"${this.d.name}" no tiene lógica todavía`), h('br'),
      'Pulsa ', h('b', {}, '＋ Cuando'), ' para elegir qué la dispara (entrar en una zona, una tecla, cada 2 segundos…). Después arrastra desde su ● hacia la derecha y suelta en el vacío para elegir qué pasa.');
    for (const n of this.G.nodes) { const el = this.nodeEl(n); this.world.append(el); this.nodeEls.set(n.id, el); }
    this.applyView(); requestAnimationFrame(() => this.drawLinks());
  }
  nodeEl(n) {
    const ch = (re = false) => this.changed(re);
    const rows = [];
    // tipo del bloque (se puede cambiar sin rehacer los cables)
    if (n.k === 'cuando') rows.push(h('div', { class: 'ne-row opt' }, h('select', { class: 'lgc-type', 'aria-label': 'Disparador', onchange: (e) => { n.t = e.target.value; n.p = { once: n.p?.once }; for (const [k, , dv] of paramsOf(n)) if (dv !== '') n.p[k] = dv; ch(); } },
      ...TRIGGER_GROUPS.map(([g, list]) => h('optgroup', { label: g }, ...list.map(t => h('option', { value: t, selected: n.t === t || null }, EVENT_TRIGGERS[t])))))));
    else if (n.k === 'hacer') rows.push(h('div', { class: 'ne-row opt' }, h('select', { class: 'lgc-type', 'aria-label': 'Acción', onchange: (e) => { n.t = e.target.value; n.p = {}; if (EVENT_ACTIONS[n.t]?.target) n.target ||= 'self'; else delete n.target; ch(); } },
      ...ACTION_GROUPS.map(([g, list]) => h('optgroup', { label: g }, ...list.map(t => h('option', { value: t, selected: n.t === t || null }, EVENT_ACTIONS[t].label)))))));
    else if (FLOW[n.t]?.help) rows.push(h('div', { class: 'lgc-help' }, FLOW[n.t].help));
    // objetivo
    if (n.k === 'hacer' && EVENT_ACTIONS[n.t]?.target) rows.push(h('div', { class: 'ne-row opt' }, h('span', {}, 'sobre'), this.targetInput(n)));
    // parámetros
    for (const [k, label] of paramsOf(n)) rows.push(h('div', { class: 'ne-row opt' }, h('span', { title: label }, label), this.paramInput(n, k)));
    if (n.k === 'cuando') rows.push(h('div', { class: 'ne-row opt' }, h('label', { class: 'lgc-chk' }, h('input', { type: 'checkbox', checked: n.p?.once || null, onchange: (e) => { n.p.once = e.target.checked; ch(false); } }), 'solo la primera vez')));
    // salidas
    for (const o of outsOf(n)) rows.push(h('div', { class: 'ne-row out' }, h('span', {}, o === '▶' ? 'luego' : o), h('i', { class: 'ne-sock lgc-sock', 'data-io': 'out', 'data-node': n.id, 'data-name': o })));
    const head = h('div', { class: 'ne-head', style: `background:${KIND_COLOR[n.k]}` },
      hasIn(n) ? h('i', { class: 'ne-sock lgc-sock lgc-in', 'data-io': 'in', 'data-node': n.id, 'data-name': 'in' }) : null,
      h('small', {}, KIND_TXT[n.k]), ' ', n.k === 'flujo' ? `${FLOW[n.t]?.icon || ''} ${labelOf(n)}` : '');
    return h('div', { class: 'ne-node lgc-node lgc-' + n.k + (n.id === this.sel ? ' sel' : ''), 'data-id': n.id, style: `left:${n.x}px;top:${n.y}px` }, head, ...rows);
  }
  paramInput(n, k) {
    const set = (v) => { n.p[k] = v; this.changed(false); };
    const sel = (opts) => h('select', { onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v, selected: (n.p[k] ?? opts[0][0]) === v || null }, l)));
    if (n.t === 'variable' && n.k === 'hacer' && k === 'op') return sel(OPS);
    if (n.t === 'ui' && k === 'accion') return sel(UI_ACC.map(a => [a, a]));
    if (n.t === 'particulas' && k === 'modo') return sel(PART.map(a => [a, a]));
    const num = /^(seg|veces|cada|x|y|z|valor|volumen|cantidad)$/.test(k) && !(n.t === 'variable' && k === 'valor');
    return h('input', { type: 'text', inputmode: num ? 'decimal' : 'text', class: num ? 'lgc-num' : '', value: n.p[k] ?? '', placeholder: k === 'texto' ? 'usa {variable} para mostrar valores' : '', onchange: (e) => set(e.target.value) });
  }
  targetInput(n) {
    const objs = [...this.app.objects.values()].map(g => g.userData.entity), tags = [...new Set(objs.map(e => e.tag).filter(t => t && t !== 'Untagged'))];
    const opts = [['self', 'este objeto'], ...tags.map(t => ['tag:' + t, '🏷 ' + t]), ...objs.filter(e => e.id !== this.d.id).slice(0, 200).map(e => ['nombre:' + e.name, e.name])];
    const cur = n.target || 'self';
    if (!opts.some(o => o[0] === cur)) opts.splice(1, 0, [cur, cur]);
    return h('select', { class: 'lgc-tgt', onchange: (e) => { n.target = e.target.value; this.changed(false); } }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur || null }, l)));
  }
  sockPos(id, io, name) {
    const el = this.nodeEls?.get(id)?.querySelector(`.lgc-sock[data-io="${io}"][data-name="${CSS.escape(name)}"]`); if (!el) return null;
    const r = el.getBoundingClientRect(); return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  wire(a, b, col, cls = '') {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
    p.setAttribute('d', `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`); p.setAttribute('stroke', col); p.setAttribute('stroke-width', '3'); p.setAttribute('fill', 'none'); if (cls) p.setAttribute('class', cls);
    return p;
  }
  drawLinks(temp) {
    if (!this.G) return;
    const paths = [];
    this.G.links.forEach((l, i) => {
      const a = this.sockPos(l.f[0], 'out', l.f[1]), b = this.sockPos(l.t[0], 'in', 'in'); if (!a || !b) return;
      const col = l.f[1] === 'No' ? '#ff8a7a' : l.f[1] === 'Sí' ? '#8fe08f' : '#f2f2f2';
      const p = this.wire(a, b, col, 'lgc-w'); p.dataset.i = i; paths.push(p);
    });
    if (temp) paths.push(this.wire(temp[0], temp[1], '#66ddff', 'tmp'));
    this.links.replaceChildren(...paths);
  }
  applyView() { this.world.style.transform = `translate(${this.view.x}px,${this.view.y}px) scale(${this.view.z})`; }
  fit() {
    if (!this.G?.nodes.length) return;
    const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1, W = r.width / z0, H = r.height / z0; if (!W) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.G.nodes) { const el = this.nodeEls?.get(n.id); x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + (el?.offsetWidth || 200)); y1 = Math.max(y1, n.y + (el?.offsetHeight || 120)); }
    // en pantallas angostas no se achica de más: se ve el comienzo legible y el resto se desplaza con el dedo
    const zMin = W < 600 ? 0.62 : 0.4, z = Math.max(zMin, Math.min(1.1, Math.min(W / (x1 - x0 + 60), H / (y1 - y0 + 60))));
    const cw = (x1 - x0) * z, ch = (y1 - y0) * z;
    this.view = { z, x: cw > W - 40 ? 24 - x0 * z : (W - cw) / 2 - x0 * z, y: ch > H - 40 ? 24 - y0 * z : (H - ch) / 2 - y0 * z }; this.applyView();
  }
  toWorld(cx, cy) { const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1; return [((cx - r.left) / z0 - this.view.x) / this.view.z, ((cy - r.top) / z0 - this.view.y) / this.view.z]; }
  // ---------------- crear ----------------
  /** lugar libre a la vista para un bloque nuevo */
  spot() { const r = this.viewEl.getBoundingClientRect(); const [x, y] = this.toWorld(r.left + r.width * 0.3, r.top + r.height * 0.25); return [x + (this.G.nodes.length % 4) * 16, y + (this.G.nodes.length % 4) * 16]; }
  menuItems(kinds, at, from) {
    const items = [], make = (k, t) => () => {
      const n = addNode(this.G, k, t, at[0], at[1]); this.sel = n.id;
      if (from) this.G.links.push({ f: from, t: [n.id, 'in'] });
      this.changed();
    };
    if (kinds.includes('cuando')) for (const [g, list] of TRIGGER_GROUPS) { items.push({ label: `⚡ Cuando · ${g}`, disabled: true, fn() { } }); for (const t of list) items.push({ label: EVENT_TRIGGERS[t], fn: make('cuando', t) }); }
    if (kinds.includes('flujo')) { items.push({ label: '◇ Flujo', disabled: true, fn() { } }); for (const [t, f] of Object.entries(FLOW)) items.push({ label: `${f.icon}  ${f.label}`, fn: make('flujo', t) }); }
    if (kinds.includes('hacer')) for (const [g, list] of ACTION_GROUPS) { items.push({ label: `▶ Hacer · ${g}`, disabled: true, fn() { } }); for (const t of list) items.push({ label: EVENT_ACTIONS[t].label, fn: make('hacer', t) }); }
    return items;
  }
  addMenu(kind, anchor) {
    if (!this.G) return this.app.ui.toast('Elige un objeto');
    this.app.ui.openMenu('lgc-' + kind, anchor, this.menuItems([kind], this.spot()));
  }
  /** soltar un cable en el vacío: menú para crear el bloque siguiente ya unido */
  dropMenu(from, cx, cy) {
    const z0 = parseFloat(document.documentElement.style.zoom) || 1;
    Object.assign(this.ghost.style, { left: cx / z0 + 'px', top: cy / z0 + 'px' });
    const at = this.toWorld(cx, cy);
    this.app.ui.openMenu('lgc-drop', this.ghost, this.menuItems(from ? ['flujo', 'hacer'] : ['cuando', 'flujo', 'hacer'], [at[0] + 10, at[1] - 20], from));
  }
  delSel() {
    if (!this.G || !this.sel) return this.app.ui.toast('Toca un bloque para elegirlo');
    this.G.nodes = this.G.nodes.filter(n => n.id !== this.sel); this.G.links = this.G.links.filter(l => l.f[0] !== this.sel && l.t[0] !== this.sel);
    this.sel = null; this.changed();
  }
  dupSel() {
    const n = this.G?.nodes.find(q => q.id === this.sel); if (!n) return this.app.ui.toast('Toca un bloque para elegirlo');
    const c = addNode(this.G, n.k, n.t, n.x + 30, n.y + 40); c.p = structuredClone(n.p || {}); if (n.target) c.target = n.target; this.sel = c.id; this.changed();
  }
  link(from, toId) {
    if (from[0] === toId) return this.app.ui.toast('Un bloque no se puede unir consigo mismo');
    if (this.G.links.some(l => l.f[0] === from[0] && l.f[1] === from[1] && l.t[0] === toId)) return this.drawLinks();
    this.G.links.push({ f: from, t: [toId, 'in'] }); this.changed();
  }
  select(id) { this.sel = id; this.nodeEls?.forEach((el, k) => el.classList.toggle('sel', k === id)); }
  // ---------------- entrada ----------------
  bind() {
    const ptrs = new Map(); let act = null;
    const z0 = () => parseFloat(document.documentElement.style.zoom) || 1;
    this.viewEl.addEventListener('pointerdown', (e) => {
      if (!this.G) return;
      if (e.target.closest('input,select,button,label')) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.viewEl.setPointerCapture(e.pointerId); } catch { /* */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; act = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, v: { ...this.view } }; return; }
      const sock = e.target.closest('.lgc-sock'), node = e.target.closest('.ne-node');
      if (sock) {
        e.preventDefault();
        const id = sock.dataset.node;
        if (sock.dataset.io === 'out') act = { link: true, from: [id, sock.dataset.name], start: this.sockPos(id, 'out', sock.dataset.name) };
        else { const i = this.G.links.map(l => l.t[0]).lastIndexOf(id); if (i >= 0) { const l = this.G.links.splice(i, 1)[0]; this.drawLinks(); act = { link: true, from: l.f, start: this.sockPos(l.f[0], 'out', l.f[1]), detached: true }; } }
        return;
      }
      if (node) { const n = this.G.nodes.find(q => q.id === node.dataset.id); this.select(n.id); if (e.target.closest('.ne-head')) act = { move: n, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y }; return; }
      // tocar un cable lo borra (con confirmación corta: segundo toque)
      const w = e.target.closest?.('.lgc-w');
      if (w) { const l = this.G.links[+w.dataset.i]; if (l) { if (this._wireArm === l) { this.G.links.splice(+w.dataset.i, 1); this._wireArm = null; this.changed(); } else { this._wireArm = l; w.classList.add('arm'); this.app.ui.toast('Toca otra vez el cable para quitarlo'); } } return; }
      this.select(null); act = { pan: true, x: e.clientX, y: e.clientY, v: { ...this.view } };
    });
    this.viewEl.addEventListener('pointermove', (e) => {
      const P = ptrs.get(e.pointerId); if (P) { P.x = e.clientX; P.y = e.clientY; }
      if (!act) return;
      if (act.pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = this.viewEl.getBoundingClientRect(), z = Math.max(0.25, Math.min(2.5, act.v.z * d / Math.max(1, act.d)));
        const wx = ((act.cx - r.left) / z0() - act.v.x) / act.v.z, wy = ((act.cy - r.top) / z0() - act.v.y) / act.v.z;
        this.view = { z, x: ((a.x + b.x) / 2 - r.left) / z0() - wx * z, y: ((a.y + b.y) / 2 - r.top) / z0() - wy * z }; this.applyView(); return;
      }
      if (act.pan) { this.view.x = act.v.x + (e.clientX - act.x) / z0(); this.view.y = act.v.y + (e.clientY - act.y) / z0(); this.applyView(); return; }
      if (act.move) { const k = z0() * this.view.z; act.move.x = Math.round(act.nx + (e.clientX - act.x) / k); act.move.y = Math.round(act.ny + (e.clientY - act.y) / k); const el = this.nodeEls.get(act.move.id); el.style.left = act.move.x + 'px'; el.style.top = act.move.y + 'px'; this.drawLinks(); return; }
      if (act.link) { act.moved = true; this.drawLinks([act.start, this.toWorld(e.clientX, e.clientY)]); }
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (act?.link) {
        const tgt = document.elementFromPoint(e.clientX, e.clientY);
        const node = tgt?.closest?.('.ne-node');
        if (node && node.dataset.id !== act.from[0]) { const n = this.G.nodes.find(q => q.id === node.dataset.id); if (n && hasIn(n)) this.link(act.from, n.id); else { this.app.ui.toast('Los bloques CUANDO no tienen entrada: son el comienzo'); this.drawLinks(); } }
        else if (!node && this.viewEl.contains(tgt) && act.moved) this.dropMenu(act.from, e.clientX, e.clientY);
        else if (act.detached) this.changed(); else this.drawLinks();
      }
      if (act?.move) this.app.changed();
      if (!ptrs.size || act?.pinch) act = null;
    };
    this.viewEl.addEventListener('pointerup', up); this.viewEl.addEventListener('pointercancel', up);
    this.viewEl.addEventListener('wheel', (e) => {
      if (!this.G || e.target.closest('select')) return; e.preventDefault();
      const r = this.viewEl.getBoundingClientRect(), lx = (e.clientX - r.left) / z0(), ly = (e.clientY - r.top) / z0(), wx = (lx - this.view.x) / this.view.z, wy = (ly - this.view.y) / this.view.z;
      const z = Math.max(0.25, Math.min(2.5, this.view.z * Math.exp(-e.deltaY * 0.0015))); this.view = { z, x: lx - wx * z, y: ly - wy * z }; this.applyView();
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (!this.hover || !this.el.isConnected || e.target.closest?.('input,textarea,select')) return;
      if (e.key === 'Delete' || e.key === 'x' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); this.delSel(); }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); e.stopImmediatePropagation(); this.fit(); }
      else if ((e.key === 'd' || e.key === 'D') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); this.dupSel(); }
      else if ((e.key === 'a' || e.key === 'A') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); const r = this.viewEl.getBoundingClientRect(); this.dropMenu(null, r.left + r.width / 2, r.top + r.height / 3); }
    }, true);
    this.el.addEventListener('pointerenter', () => { this.hover = true; }); this.el.addEventListener('pointerleave', () => { this.hover = false; });
  }
}
