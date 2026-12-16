// Espacios de trabajo (v3.2): cada herramienta es una capa a pantalla completa con sus barras.
// Barra de páginas abajo (o arriba) para cambiar al instante; cada espacio recuerda su distribución de paneles.
import { h } from './dom.js';
import { prefs, applyPrefs, PrefsWindow, WS_INFO, icon, uiZoom } from './prefs.js';
import { defaultData, TYPES } from '../core/gameobject.js';
import { EVENT_TRIGGERS, EVENT_ACTIONS, EVENT_PRESETS, emptyEvent } from '../core/events.js';
import { FSM_TEMPLATES, emptyFsm } from '../core/fsm.js';
import { StatusBar } from './statusbar.js';
import { NodeEditor } from './nodeeditor.js';

const LKEY = 'nextco_wslayouts';
const MESH_WS = ['malla', 'uv', 'pintura'];
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export class Workspaces {
  constructor(app) {
    this.app = app; this.ui = app.ui; this.cur = 'escena';
    this.layouts = readJ(LKEY, {});
    this.prefsWin = new PrefsWindow(app);
    this.bar = h('nav', { id: 'wsbar', 'aria-label': 'Espacios de trabajo' });
    document.getElementById('editor-ui').append(this.bar);
    // insignia "NEXTCO · ESPACIO" y ⚙ en la barra de arriba
    this.badge = h('span', { class: 'mt ws-badge', onclick: () => this.prefsWin.open('espacios') }, 'ESCENA');
    const menus = document.getElementById('mb-menus'); menus.insertBefore(this.badge, menus.children[1] || null);
    document.querySelector('#menubar .mb-right').prepend(h('button', { class: 'mb-gear', title: 'Ajustes de la interfaz', 'aria-label': 'Ajustes de la interfaz', onclick: () => this.prefsWin.open() }, '⚙'));
    this.logic = new LogicView(app, this);
    this.status = app.ui.status = window.nxStatus = new StatusBar(app);
    this.nodes = app.nodeEd = new NodeEditor(app);
    this.bindSplit();
    // F1…F8 cambian de espacio
    addEventListener('keydown', (e) => {
      if (app.playing || !/^F[1-9]$/.test(e.key) || e.target.closest?.('input,textarea,select')) return;
      const list = this.visible(); const k = list[+e.key.slice(1) - 1]; if (k) { e.preventDefault(); this.go(k); }
    });
    // seguir lo que pasa por otros caminos (Tab, ✕ del editor, menús…)
    app.engine.updaters.add(() => this.sync());
    applyPrefs(app);
    this.renderBar();
  }
  visible() { return prefs.wsOrder.filter(k => !prefs.wsHidden.includes(k) || k === 'escena'); }
  renderBar() {
    this.bar.replaceChildren(...this.visible().map((k, i) => h('button', { class: 'wsb' + (k === this.cur ? ' on' : ''), title: `${WS_INFO[k].label} (F${i + 1})`, 'aria-label': WS_INFO[k].label, 'aria-current': k === this.cur ? 'page' : null, onclick: () => this.go(k) },
      icon(WS_INFO[k].d, prefs.icons === 'chico' ? 18 : prefs.icons === 'medio' ? 20 : 22), h('span', { class: 'wsl' }, WS_INFO[k].label))),
      h('button', { class: 'wsb ws-gear', title: 'Ajustes de la interfaz', 'aria-label': 'Ajustes de la interfaz', onclick: () => this.prefsWin.open() }, '⚙'));
    this.badge.textContent = (WS_INFO[this.cur]?.label || '').toUpperCase();
  }

  // ---------------- cambiar de espacio ----------------
  async go(k) {
    const app = this.app;
    if (!app.proj && k !== 'escena') return this.ui.toast('Abre o crea un proyecto primero');
    if (k === 'jugar') { const back = this.cur; this.leave(this.cur); this.cur = 'escena'; this.renderBar(); this._afterPlay = back; return app.startPlay(); }
    if (k === this.cur) { if (k === 'uv' && !this.app.worldEd.uv?.open) this.app.worldEd.uv.toggle(true); return; }
    this.rememberLayout();
    const from = this.cur;
    this.leave(from, k);
    this.cur = k; this._busy = true;
    this.restoreLayout(k);
    document.body.classList.add('ws-switch'); clearTimeout(this._swT); this._swT = setTimeout(() => document.body.classList.remove('ws-switch'), 220);
    try { await this.enter(k, from); } finally { this._busy = false; }
    this.renderBar();
  }
  leave(k, next) {
    const app = this.app, w = app.worldEd;
    const keepMesh = MESH_WS.includes(k) && MESH_WS.includes(next);
    if (k === 'uv' || k === 'pintura' || k === 'material') this.setSplit(false);
    if (k === 'material') { this.nodes.close(); if (this._shadeBefore && app.shading.mode === 'material') { app.shading.mode = this._shadeBefore; app.shading.save(); app.shading.apply(); } this._shadeBefore = null; }
    if (k === 'pintura') w.tp?.close();
    if (MESH_WS.includes(k) && !keepMesh && w.active) w.close();
    if (k === 'lienzo' && app.uiEd?.active) app.uiEd.close();
    if (k === 'mapas' && this.ui.current === 'mapa') this.ui.close();
    if (k === 'logica') this.logic.close();
  }
  async enter(k) {
    const app = this.app, w = app.worldEd;
    if (k === 'escena') { if (w.active) w.close(); if (app.uiEd?.active) app.uiEd.close(); return; }
    if (k === 'malla' || k === 'uv') {
      if (!await this.ensureMesh()) return;
      if (w.active && w.tab !== 'malla') w.setTab('malla'); else if (!w.active) w.open('malla');
      if (k === 'uv') { this.setSplit(true); if (!w.uv.open) w.uv.toggle(true); else w.uv.draw(); }
      else if (w.uv?.open) w.uv.toggle(false);
      return;
    }
    if (k === 'pintura') {   // editor de texturas 2D a la izquierda, vista 3D a la derecha
      if (!await this.ensureMesh()) return;
      if (w.uv?.open) w.uv.toggle(false);
      if (w.active) w.setTab('pintar'); else w.open('pintar');
      this.setSplit(true, 'tp'); await w.tp.open(); w.applyNav();
      return;
    }
    if (k === 'lienzo') { if (w.active) w.close(); this.ui.close(); if (!app.uiEd.active) app.uiEd.open(); return; }
    if (k === 'mapas') { if (w.active) w.close(); this.ui.open('mapa'); return; }
    if (k === 'logica') { if (w.active) w.close(); this.logic.open(); }
    if (k === 'material') {   // nodos a la izquierda, vista 3D en modo Material a la derecha
      if (w.active) w.close();
      const sel = app.objects.get(app.selected)?.userData.entity;
      if (!sel || !(Array.isArray(sel.mats) && sel.mats.length) && sel.type !== 'malla') await this.ensureMesh();
      const d = app.objects.get(app.selected)?.userData.entity; if (d) (await import('../core/materials.js')).ensureMats(d);
      if (app.shading.mode !== 'material') { this._shadeBefore = app.shading.mode; app.shading.mode = 'material'; app.shading.apply(); }
      this.setSplit(true, 'ne'); this.nodes.open(); this._neSel = app.selected; app.ui.renderInspector(true);
    }
  }
  afterPlay() { const k = this._afterPlay; this._afterPlay = null; if (k && k !== 'escena') this.go(k); }
  findMesh() {
    const app = this.app, sel = app.objects.get(app.selected)?.userData.entity;
    if (sel?.type === 'malla') return sel.id;
    for (const g of app.objects.values()) if (g.userData.entity.type === 'malla') return g.userData.entity.id;
    return null;
  }
  async ensureMesh() {
    const app = this.app, id = this.findMesh();
    if (id) { if (app.selected !== id) app.select(id); return true; }
    const t = app.editor.orbit.target;
    const d = defaultData('malla', { name: 'Malla', pos: [+t.x.toFixed(2), 0, +t.z.toFixed(2)] });
    await app.addEntity(d, { select: true });
    app.editor.focus?.(app.objects.get(d.id));
    this.ui.toast('No había mallas editables: creé un cubo para empezar');
    return true;
  }
  /** mantiene la barra al día si se entra o sale de una herramienta por otro camino */
  sync() {
    if (this._busy || this.app.playing) return;
    const app = this.app, w = app.worldEd;
    let k = this.cur;
    if (w.active) k = w.tab === 'pintar' ? 'pintura' : (this.cur === 'uv' && w.uv?.open ? 'uv' : (w.tab === 'malla' ? 'malla' : (MESH_WS.includes(this.cur) ? this.cur : 'malla')));
    else if (app.uiEd?.active) k = 'lienzo';
    else if (this.cur === 'logica' && this.logic.isOpen) k = 'logica';
    else if (this.cur === 'material' && this.nodes.isOpen) k = 'material';
    else if (this.ui.current === 'mapa' && this.cur === 'mapas') k = 'mapas';
    else k = 'escena';
    if (k !== this.cur) {
      if (this.cur === 'uv' || this.cur === 'pintura') this.setSplit(false);
      if (this.cur === 'pintura') w.tp?.close();
      if (k === 'pintura' && w.mpActive?.()) { this.setSplit(true, 'tp'); w.tp.open(); }
      this.cur = k; this.renderBar();
    }
    if (this.cur === 'logica') this.logic.tick();
    if (this.cur === 'material' && this._neSel !== app.selected) { this._neSel = app.selected; this.nodes.open(); }
  }

  // ---------------- distribución de paneles por espacio ----------------
  rememberLayout() {
    const L = this.ui.L; if (!L) return;
    this.layouts[this.cur] = { pos: { ...(L.pos || {}) }, tab: { ...(L.tab || {}) }, float: structuredClone(L.float || {}), lOpen: L.lOpen, rOpen: L.rOpen };
    try { localStorage.setItem(LKEY, JSON.stringify(this.layouts)); } catch {}
  }
  restoreLayout(k) {
    const s = this.layouts[k], L = this.ui.L; if (!s || !L) return;
    Object.assign(L, { pos: { ...s.pos }, tab: { ...s.tab }, float: structuredClone(s.float || {}) });
    if (!MESH_WS.includes(k)) { L.lOpen = s.lOpen; L.rOpen = s.rOpen; }
    this.ui.saveLayout(); this.ui.layout();
  }
  // ---------------- distribuciones con nombre ("Mi escena", "Pintar en tableta"…) ----------------
  get named() { return readJ('nextco_named_layouts', []); }
  saveNamed(name) {
    const L = this.ui.L; if (!L || !name) return;
    const list = this.named.filter(n => n.name !== name);
    list.push({ name, l: L.l, r: L.r, pos: { ...(L.pos || {}) }, tab: { ...(L.tab || {}) }, float: structuredClone(L.float || {}), lOpen: L.lOpen, rOpen: L.rOpen });
    try { localStorage.setItem('nextco_named_layouts', JSON.stringify(list)); } catch {}
    this.ui.toast(`Distribución "${name}" guardada`);
  }
  applyNamed(name) {
    const s = this.named.find(n => n.name === name), L = this.ui.L; if (!s || !L) return;
    Object.assign(L, { l: s.l ?? L.l, r: s.r ?? L.r, pos: { ...s.pos }, tab: { ...s.tab }, float: structuredClone(s.float || {}), lOpen: s.lOpen, rOpen: s.rOpen });
    this.ui.saveLayout(); this.ui.layout(); this.rememberLayout(); this.ui.toast(`Distribución "${name}"`);
  }
  deleteNamed(name) { try { localStorage.setItem('nextco_named_layouts', JSON.stringify(this.named.filter(n => n.name !== name))); } catch {} }
  resetLayouts() { this.layouts = {}; try { localStorage.removeItem(LKEY); } catch {} this.ui.toast('Cada espacio vuelve a la distribución normal'); }

  // ---------------- vista dividida del espacio UV ----------------
  bindSplit() {
    this.divider = h('div', { id: 'uv-split', title: 'Arrastra para repartir el espacio', 'aria-label': 'Divisor' }, h('i'));
    document.getElementById('editor-ui').append(this.divider);
    const r = document.documentElement.style;
    const portrait = () => innerHeight > innerWidth;
    this.uvw = readJ('nextco_uvw', null);
    this.divider.addEventListener('pointerdown', (e) => {
      e.preventDefault(); try { this.divider.setPointerCapture(e.pointerId); } catch {}
      const z = uiZoom();
      const mv = (ev) => {
        if (portrait()) { const top = document.getElementById('uved').getBoundingClientRect().top / z; this.uvw = { ...(this.uvw || {}), h: Math.max(140, Math.min(innerHeight / z - 200, ev.clientY / z - top)) }; }
        else { const dl = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dlw')) || 0; this.uvw = { ...(this.uvw || {}), w: Math.max(220, Math.min(innerWidth / z - 260 - dl, ev.clientX / z - dl)) }; }
        this.applySplit();
      };
      const up = () => { this.divider.removeEventListener('pointermove', mv); this.divider.removeEventListener('pointerup', up); try { localStorage.setItem('nextco_uvw', JSON.stringify(this.uvw)); } catch {} };
      this.divider.addEventListener('pointermove', mv); this.divider.addEventListener('pointerup', up);
    });
    addEventListener('resize', () => { if (this.split) this.applySplit(); });
    this._r = r;
  }
  setSplit(on, kind = 'uv') {
    this.split = on;
    document.body.classList.toggle('ws-split', on);
    document.body.classList.toggle('ws-uvsplit', on && kind === 'uv');
    document.body.classList.toggle('ws-tpsplit', on && kind === 'tp');
    document.body.classList.toggle('ws-nesplit', on && kind === 'ne');
    if (on) this.applySplit(); else { this._r.setProperty('--uvw', '0px'); this._r.setProperty('--uvh', '0px'); }
    requestAnimationFrame(() => { this.app.engine.resize(); this.app.worldEd.uv?.draw(); this.app.worldEd.tp?.requestDraw(); });
  }
  applySplit() {
    const z = uiZoom(), W = innerWidth / z, H = innerHeight / z, port = H > W;
    document.body.classList.toggle('ws-split-v', port);
    const w = Math.max(220, Math.min(W - 260, this.uvw?.w || Math.round(W * 0.46)));
    const hh = Math.max(140, Math.min(H - 220, this.uvw?.h || Math.round(H * 0.42)));
    this._r.setProperty('--uvw', port ? '0px' : w + 'px');
    this._r.setProperty('--uvh', port ? hh + 'px' : '0px');
    this.app.worldEd.uv?.draw(); this.app.worldEd.tp?.requestDraw();
  }
}

// ======================= espacio Lógica: eventos y estados como bloques conectados =======================
class LogicView {
  constructor(app, ws) {
    this.app = app; this.ws = ws; this.isOpen = false;
    this.el = h('section', { id: 'logic', class: 'hidden', 'aria-label': 'Lógica' });
    document.getElementById('editor-ui').append(this.el);
  }
  open() { this.isOpen = true; this.el.classList.remove('hidden'); document.body.classList.add('logic-on'); this._sel = undefined; this.render(); }
  close() { this.isOpen = false; this.el.classList.add('hidden'); document.body.classList.remove('logic-on'); }
  tick() { if (this.isOpen && this._sel !== this.app.selected) this.render(); }
  ent() { return this.app.objects.get(this.app.selected)?.userData.entity || null; }
  changed() { this.app.changed(); this.render(); if (this.app.ui.current === 'events' || this.app.ui.current === 'fsm') this.app.ui.refresh(); }
  render() {
    const app = this.app, d = this.ent(); this._sel = app.selected;
    const withLogic = [...app.objects.values()].map(g => g.userData.entity).filter(e => e.events?.length || e.fsm);
    const railBtn = (ic, label, fn, on) => h('button', { class: 'lg-rb' + (on ? ' on' : ''), title: label, 'aria-label': label, onclick: fn }, ic);
    const rail = h('div', { class: 'lg-rail' },
      railBtn('⚡', 'Agregar evento', () => { if (!d) return app.ui.toast('Elige un objeto en la Jerarquía'); (d.events ||= []).push(emptyEvent()); this.changed(); }),
      railBtn('🧠', 'Agregar máquina de estados', () => { if (!d) return app.ui.toast('Elige un objeto'); if (!d.fsm) { d.fsm = emptyFsm(); this.changed(); } app.ui.open('fsm'); }),
      railBtn('✎', 'Editar en detalle', () => { if (d) app.ui.open(d.fsm && !d.events?.length ? 'fsm' : 'events'); }),
      h('div', { class: 'lg-sep' }),
      railBtn('☰', 'Jerarquía', () => app.ui.toggleDock('left')));
    const head = h('div', { class: 'lg-head' },
      h('b', {}, d ? `Lógica de "${d.name}"` : 'Lógica'),
      h('select', { onchange: (e) => { if (e.target.value) app.select(e.target.value); } },
        h('option', { value: '' }, withLogic.length ? `Objetos con lógica (${withLogic.length})…` : 'Ningún objeto tiene lógica aún'),
        ...withLogic.map(e => h('option', { value: e.id, selected: d?.id === e.id || null }, `${TYPES[e.type]?.icon || ''} ${e.name}`))),
      d ? h('span', { class: 'lg-recipes' }, 'Recetas:', ...Object.values(EVENT_PRESETS).map(pr => h('button', { onclick: () => { (d.events ||= []).push(structuredClone(pr.ev)); if (pr.ev.on === 'usar' && d.tag === 'Untagged') d.tag = 'Interactuable'; this.changed(); } }, pr.label)),
        ...Object.values(FSM_TEMPLATES).slice(0, 3).map(t => h('button', { onclick: () => { d.fsm = structuredClone(t.fsm); this.changed(); } }, t.label))) : null);
    const graph = h('div', { class: 'lg-graph' });
    if (!d) graph.append(h('div', { class: 'lg-empty' }, h('b', {}, 'Elige un objeto'), h('p', {}, 'Toca un objeto en la escena o en la Jerarquía para ver su lógica como bloques: CUANDO → SI → HACER.'),
      withLogic.length ? h('div', { class: 'lg-chips' }, ...withLogic.map(e => h('button', { onclick: () => app.select(e.id) }, `${TYPES[e.type]?.icon || ''} ${e.name}`))) : null));
    else this.drawGraph(graph, d);
    this.el.replaceChildren(rail, h('div', { class: 'lg-main' }, head, graph));
  }
  drawGraph(graph, d) {
    const app = this.app, NW = 176, GX = 46, nodes = [], wires = [];
    let y = 16;
    const node = (x, y, kind, title, lines, extra) => { const n = h('div', { class: 'lg-node lg-' + kind, style: `left:${x}px;top:${y}px;width:${NW}px` }, h('div', { class: 'lg-nt' }, title), ...lines.map(l => h('div', { class: 'lg-nl' }, l)), extra || null); nodes.push(n); return n; };
    const sum = (p) => Object.entries(p || {}).filter(([, v]) => v !== '' && v !== undefined).map(([k, v]) => `${k}: ${v}`).join(' · ');
    const tgt = (t) => !t || t === 'self' ? 'este objeto' : t.replace('tag:', 'tag ').replace('nombre:', '');
    (d.events || []).forEach((ev, i) => {
      let x = 16;
      const trig = node(x, y, 'ev', `◆ ${EVENT_TRIGGERS[ev.on] || ev.on}`, [ev.value ? `valor: ${ev.value}` : '', [ev.once && 'una vez', ev.delay && `retraso ${ev.delay}s`].filter(Boolean).join(' · ')].filter(Boolean),
        h('div', { class: 'lg-nb' }, h('button', { onclick: () => app.ui.open('events') }, 'editar'), h('button', { onclick: () => { ev.actions.push({ do: 'mensaje', target: 'self', p: { texto: '' } }); this.changed(); } }, '＋ acción'), h('button', { 'aria-label': 'Eliminar evento', onclick: () => { d.events.splice(i, 1); this.changed(); } }, '✕')));
      let prev = { x: x + NW, y: y + 24 }; x += NW + GX;
      if (ev.cond) { node(x, y, 'if', '◇ Solo si', [ev.cond]); wires.push([prev, { x, y: y + 24 }, '#fff']); prev = { x: x + NW, y: y + 24 }; x += NW + GX; }
      (ev.actions || []).forEach((a, j) => {
        node(x, y, 'act', `▶ ${EVENT_ACTIONS[a.do]?.label || a.do}`, [EVENT_ACTIONS[a.do]?.target ? `sobre: ${tgt(a.target)}` : '', sum(a.p)].filter(Boolean),
          h('div', { class: 'lg-nb' }, h('button', { 'aria-label': 'Quitar acción', onclick: () => { ev.actions.splice(j, 1); this.changed(); } }, '✕')));
        wires.push([prev, { x, y: y + 24 }, '#fff']); prev = { x: x + NW, y: y + 24 }; x += NW + GX;
      });
      y += 110;
    });
    if (d.fsm) {
      const F = d.fsm, pos = {};
      nodes.push(h('div', { class: 'lg-label', style: `left:16px;top:${y}px` }, `🧠 Máquina de estados${F.enabled === false ? ' (apagada)' : ''}`)); y += 48;
      F.states.forEach((st, i) => { const x = 16 + i * (NW + GX); pos[st.name] = { x, y }; node(x, y, 'st' + (F.initial === st.name ? ' lg-init' : ''), `${F.initial === st.name ? '● ' : ''}${st.name}`, [st.action && st.action !== 'ninguna' ? `hace: ${st.action}` : 'espera', sum(st.params)].filter(Boolean)); });
      F.transitions.forEach((t, i) => { const a = pos[t.from], b = pos[t.to]; if (!a || !b) return; const up = (i % 2) ? 60 : -14;
        wires.push([{ x: a.x + NW / 2, y: a.y + (up > 0 ? 58 : 0) }, { x: b.x + NW / 2, y: b.y + (up > 0 ? 58 : 0) }, '#c9a8ff', `${t.event}${t.value ? ' ' + t.value : ''}`, up]); });
      nodes.push(h('div', { class: 'lg-nb', style: `position:absolute;left:16px;top:${y + 86}px` }, h('button', { onclick: () => app.ui.open('fsm') }, 'editar estados')));
      y += 120;
    }
    if (!d.events?.length && !d.fsm) nodes.push(h('div', { class: 'lg-empty', style: 'position:absolute;left:16px;top:16px' }, h('b', {}, `"${d.name}" no tiene lógica`), h('p', {}, 'Usa ⚡ para agregar un evento, 🧠 para una máquina de estados, o una receta de arriba.')));
    const W = Math.max(...nodes.map(n => parseFloat(n.style.left) + NW), 400) + 40;
    const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', W); svg.setAttribute('height', y + 40); svg.setAttribute('class', 'lg-wires'); svg.setAttribute('aria-hidden', 'true');
    for (const [a, b, col, label, bend] of wires) {
      const p = document.createElementNS(ns, 'path');
      const dd = bend !== undefined ? `M${a.x} ${a.y} C${a.x} ${a.y + bend * 2} ${b.x} ${b.y + bend * 2} ${b.x} ${b.y}` : `M${a.x} ${a.y} C${a.x + 30} ${a.y} ${b.x - 30} ${b.y} ${b.x} ${b.y}`;
      p.setAttribute('d', dd); p.setAttribute('stroke', col); p.setAttribute('stroke-width', '2'); p.setAttribute('fill', 'none'); svg.append(p);
      if (label) { const t = document.createElementNS(ns, 'text'); t.setAttribute('x', (a.x + b.x) / 2); t.setAttribute('y', (a.y + b.y) / 2 + bend * 1.5); t.setAttribute('fill', col); t.setAttribute('font-size', '11'); t.setAttribute('text-anchor', 'middle'); t.textContent = label; svg.append(t); }
    }
    graph.append(h('div', { class: 'lg-canvas', style: `width:${W}px;height:${y + 40}px` }, svg, ...nodes));
  }
}
