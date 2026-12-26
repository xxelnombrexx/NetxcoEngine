// Espacios de trabajo (v3.2): cada herramienta es una capa a pantalla completa con sus barras.
// Barra de páginas abajo (o arriba) para cambiar al instante; cada espacio recuerda su distribución de paneles.
import { h } from './dom.js';
import { prefs, applyPrefs, PrefsWindow, WS_INFO, icon, uiZoom } from './prefs.js';
import { defaultData, TYPES } from '../core/gameobject.js';
import { EVENT_TRIGGERS, EVENT_ACTIONS, EVENT_PRESETS, emptyEvent } from '../core/events.js';
import { FSM_TEMPLATES } from '../core/fsm.js';
import { StatusBar } from './statusbar.js';
import { NodeEditor } from './nodeeditor.js';
import { RenderPanel } from './renderpanel.js';
import { AnimEditor } from './animeditor.js';
import { Lienzo2D } from './lienzo2d.js';
import { LogicGraph } from './logicgraph.js';
import { LogicVars } from './logicvars.js';
import { PanelFunciones } from './reutil.js';
import { funcion } from '../core/reutilizar.js';
import { J_TOPES, ponerLogicaJugador } from '../core/jugador.js';
import { ELEMENTOS, ponerLogica, tieneOriginal } from '../core/elementos.js';
import { eventsToLogic, emptyLogic } from '../core/logic.js';

const LKEY = 'nextco_wslayouts';
const MESH_WS = ['malla', 'uv', 'pintura'];
// espacio(s) dueños de cada herramienta: fuera de ellos, la herramienta se cierra
const DUENO = { malla: MESH_WS, uv: ['uv'], pintura: ['pintura'], material: ['material'], logica: ['logica'], lienzo: ['lienzo'], mapa: ['mapas'], render: ['render'], animacion: ['animacion'], dibujo: ['dibujo'] };
const ESPACIO_DE = { mapa: 'mapas', lienzo: 'lienzo', logica: 'logica', material: 'material' };
// espacios con la pantalla partida (editor 2D + vista 3D)
const SPLIT = { uv: 'uv', pintura: 'tp', material: 'ne', render: 'rd' };
const readJ = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export class Workspaces {
  constructor(app) {
    this.app = app; this.ui = app.ui; this.cur = 'escena'; this._tok = 0;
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
    this.renderP = app.renderPanel = new RenderPanel(app);
    this.animEd = app.animEd = new AnimEditor(app);
    this.dibujo = app.lienzo2d = new Lienzo2D(app);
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
  // Regla única (v3.12): cada herramienta tiene un espacio dueño (DUENO). Al entrar
  // a un espacio se cierra TODO lo que no le pertenece, venga de donde venga y la
  // haya abierto quien la haya abierto (barra, menú, atajo, botón ✕). Antes solo se
  // limpiaba el espacio del que se salía, y lo abierto por otro camino quedaba
  // pegado (el mapa en Escena, la lógica encima de la malla, el panel de malla en
  // el inspector).
  async go(k) {
    window.nxLog?.('espacio', k);
    const app = this.app;
    if (!app.proj && k !== 'escena') return this.ui.toast('Abre o crea un proyecto primero');
    if (k === 'jugar') { const back = this.cur; this.limpiar('escena'); this.cur = 'escena'; this.renderBar(); this._afterPlay = back; return app.startPlay(); }
    const tok = ++this._tok;
    if (k === this.cur && !this._busy) {   // tocar el espacio actual lo deja en orden (y Escena siempre vuelve limpia)
      this.limpiar(k);
      if (k === 'uv' && !this.app.worldEd.uv?.open) this.app.worldEd.uv.toggle(true);
      return;
    }
    this.rememberLayout();
    if (this.ui.stack.at?.(-1) === 'create') this.ui.close();   // «Crear objeto» no se queda encima de otro espacio
    this.cur = k; this._busy = true;
    this.limpiar(k);
    this.restoreLayout(k);
    document.body.classList.add('ws-switch'); clearTimeout(this._swT); this._swT = setTimeout(() => document.body.classList.remove('ws-switch'), 220);
    try { await this.enter(k, tok); }
    catch (e) { console.error(e); this.ui.toast('No se pudo abrir ' + (WS_INFO[k]?.label || k)); }
    finally {
      if (tok === this._tok) this._busy = false;
      // si mientras se abría llegó otro cambio, lo que abrió este quedó sobrando
      this.limpiar(this.cur);
    }
    if (tok !== this._tok) return;
    this._prev = this.estado();
    this.renderBar();
  }
  /** qué herramientas están abiertas ahora */
  estado() {
    const app = this.app, w = app.worldEd;
    return { malla: !!w.active, lienzo: !!app.uiEd?.active, mapa: this.ui.stack.includes('mapa'), logica: !!this.logic.isOpen, material: !!this.nodes.isOpen, render: !!this.renderP?.isOpen, animacion: !!this.animEd?.isOpen, dibujo: !!this.dibujo?.isOpen };
  }
  /** cierra todo lo que no pertenece al espacio k y deja la pantalla en orden */
  limpiar(k) {
    const app = this.app, w = app.worldEd, D = DUENO;
    if (!D.pintura.includes(k) && w.tp?.isOpen) w.tp.close();
    if (!D.uv.includes(k) && w.uv?.open) w.uv.toggle(false);
    if (!D.malla.includes(k) && w.active) w.close();
    if (!D.material.includes(k)) {
      if (this.nodes.isOpen) this.nodes.close();
      if (this._shadeBefore) { if (app.shading.mode === 'material') { app.shading.mode = this._shadeBefore; app.shading.save(); app.shading.apply(); } this._shadeBefore = null; }
    }
    if (!D.logica.includes(k) && this.logic.isOpen) this.logic.close();
    if (!D.render.includes(k) && this.renderP?.isOpen) this.renderP.close();
    if (!D.animacion.includes(k) && this.animEd?.isOpen) this.animEd.close();
    if (!D.dibujo.includes(k) && this.dibujo?.isOpen) this.dibujo.close();
    if (!D.lienzo.includes(k) && app.uiEd?.active) app.uiEd.close();
    if (!D.mapa.includes(k) && this.ui.stack.includes('mapa')) this.ui.close();
    const split = SPLIT[k];
    if (!split && this.split) this.setSplit(false);
    // clases que deja cada herramienta: si su dueño no está, se quitan aunque la herramienta no las haya quitado
    const b = document.body.classList;
    if (!w.active) b.remove('world-on');
    if (!w.uv?.open) b.remove('uv-on');
    if (!w.tp?.isOpen) b.remove('tp-on');
    if (!this.nodes.isOpen) b.remove('ne-on');
    if (!this.logic.isOpen) b.remove('logic-on');
    if (!this.renderP?.isOpen) b.remove('rd-on');
    if (!this.animEd?.isOpen) b.remove('an-on', 'ws-ansplit');
    if (!this.dibujo?.isOpen) b.remove('lz-on');
    if (!split) { b.remove('ws-split', 'ws-uvsplit', 'ws-tpsplit', 'ws-nesplit', 'ws-rdsplit', 'ws-split-v'); this._r?.setProperty('--uvw', '0px'); this._r?.setProperty('--uvh', '0px'); }
    this.ui.layout(); this.ui.renderInspector(true);
    requestAnimationFrame(() => { app.engine.resize(); app.engine.invalidate?.(); });
  }
  async enter(k, tok) {
    const app = this.app, w = app.worldEd;
    const vigente = () => tok === undefined || tok === this._tok;
    if (k === 'escena') return;
    if (k === 'malla' || k === 'uv') {
      if (!await this.ensureMesh() || !vigente()) return;
      if (w.active && w.tab !== 'malla') w.setTab('malla'); else if (!w.active) w.open('malla');
      if (k === 'uv') { this.setSplit(true); if (!w.uv.open) w.uv.toggle(true); else w.uv.draw(); }
      return;
    }
    if (k === 'pintura') {   // editor de texturas 2D a la izquierda, vista 3D a la derecha
      if (!await this.ensureMesh() || !vigente()) return;
      if (w.active) w.setTab('pintar'); else w.open('pintar');
      this.setSplit(true, 'tp'); await w.tp.open(); if (!vigente()) return;
      w.applyNav();
      return;
    }
    if (k === 'lienzo') { this.ui.close(); if (!app.uiEd.active) app.uiEd.open(); return; }
    if (k === 'mapas') { this.ui.open('mapa'); return; }
    if (k === 'logica') { this.logic.open(); return; }
    if (k === 'render') { this.setSplit(true, 'rd'); this.renderP.open(); return; }
    if (k === 'animacion') { this.animEd.open(); return; }
    if (k === 'dibujo') { await this.dibujo.open(); return; }
    if (k === 'material') {   // nodos a la izquierda, vista 3D en modo Material a la derecha
      const sel = app.objects.get(app.selected)?.userData.entity;
      if (!sel || !(Array.isArray(sel.mats) && sel.mats.length) && sel.type !== 'malla') { await this.ensureMesh(); if (!vigente()) return; }
      const d = app.objects.get(app.selected)?.userData.entity; if (d) (await import('../core/materials.js')).ensureMats(d);
      if (!vigente()) return;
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
    const app = this.app, sel = app.objects.get(app.selected);
    // v3.21: si está elegida una figura (cubo, cilindro…), se convierte ESA en malla editable, en vez de saltar a otra
    const MAT = await import('../core/materials.js');
    if (sel && sel.userData.entity.type !== 'malla' && MAT.TIPOS_CON_MATERIAL.has(sel.userData.entity.type) && app.worldEd?.aMalla) {
      const nom = sel.userData.entity.name;
      if (await app.worldEd.aMalla(sel)) { this.ui.toast(`«${nom}» pasó a ser malla editable (conserva su material). Ctrl+Z lo deshace.`, 4500); return true; }
    }
    const id = this.findMesh();
    if (id) { if (app.selected !== id) app.select(id); return true; }
    const t = app.editor.orbit.target;
    const d = defaultData('malla', { name: 'Malla', pos: [+t.x.toFixed(2), 0, +t.z.toFixed(2)] });
    await app.addEntity(d, { select: true });
    app.editor.focus?.(app.objects.get(d.id));
    this.ui.toast('No había mallas editables: creé un cubo para empezar');
    return true;
  }
  /** Sigue lo que pasa por otros caminos (menús, Tab, ✕ del editor). Lo que se abrió
   *  recién manda: su espacio pasa a ser el actual y todo lo demás se cierra. Si se
   *  cerró la herramienta del espacio actual, se vuelve a Escena. */
  sync() {
    if (this.app.playing && !this._busy && this.cur === 'logica' && this.app.vistaJuego === 'escena') this.logic.tick();   // bloques en vivo
    if (this._busy || this.app.playing) return;
    const app = this.app, w = app.worldEd, e = this.estado(), prev = this._prev || e;
    this._prev = e;
    const nuevo = ['mapa', 'lienzo', 'logica', 'material', 'malla'].find(t => e[t] && !prev[t]);
    let k = this.cur;
    if (nuevo) k = nuevo === 'malla' ? (w.tab === 'pintar' ? 'pintura' : MESH_WS.includes(this.cur) ? this.cur : 'malla') : ESPACIO_DE[nuevo];
    else if (w.active && MESH_WS.includes(this.cur) && w.tab === 'pintar' && this.cur !== 'pintura') k = 'pintura';
    else if (w.active && this.cur === 'pintura' && w.tab !== 'pintar') k = 'malla';
    else if (this.cur !== 'escena' && !this.propia(this.cur, e)) k = 'escena';
    if (k !== this.cur) this.adoptar(k);
    else this.revisarSobrantes(e);
    if (this.cur === 'logica') this.logic.tick();
    if (this.cur === 'material' && this._neSel !== app.selected) { this._neSel = app.selected; this.nodes.open(); }
  }
  /** v3.20: si quedó abierta una herramienta que no es del espacio actual (p. ej. Pintura encima del Lienzo 2D,
   *  que deja la vista 3D en negro), se cierra. Puede pasar si algo terminó de abrirse tarde, después de cambiar. */
  revisarSobrantes(e = this.estado()) {
    const cur = this.cur, w = this.app.worldEd, malla = MESH_WS.includes(cur);
    const sobra = (e.malla && !malla) || (w.tp?.isOpen && cur !== 'pintura' && !(w.active && w.tab === 'pintar' && malla))
      || (e.dibujo && cur !== 'dibujo') || (e.lienzo && cur !== 'lienzo') || (e.logica && cur !== 'logica') || (e.material && cur !== 'material')
      || (e.render && cur !== 'render') || (e.animacion && cur !== 'animacion') || (e.mapa && cur !== 'mapas');
    if (!sobra) return;
    const t = performance.now(); if (t - (this._sobT || 0) < 400) return; this._sobT = t;   // sin pelear con algo que se está cerrando
    window.nxLog?.('espacio: se cerró lo que sobraba en', cur);
    this.limpiar(cur); this._prev = this.estado();
  }
  /** ¿sigue abierta la herramienta que define el espacio k? */
  propia(k, e = this.estado()) {
    if (MESH_WS.includes(k)) return e.malla;
    return { lienzo: e.lienzo, mapas: e.mapa, logica: e.logica, material: e.material, render: e.render, animacion: e.animacion, dibujo: e.dibujo }[k] ?? true;
  }
  /** pasa a k sin reabrir nada: la herramienta ya está abierta, solo se ordena el resto */
  adoptar(k) {
    window.nxLog?.('espacio (por otro camino)', k);
    const w = this.app.worldEd;
    this.cur = k;
    this.limpiar(k);
    if (k === 'pintura' && w.mpActive?.()) { this.setSplit(true, 'tp'); w.tp.open(); }
    this._prev = this.estado();
    this.renderBar();
  }

  // ---------------- distribución de paneles por espacio ----------------
  rememberLayout() {
    const L = this.ui.L; if (!L) return;
    this.layouts[this.cur] = { pos: { ...(L.pos || {}) }, tab: { ...(L.tab || {}) }, float: structuredClone(L.float || {}), lOpen: L.lOpen, rOpen: L.rOpen };
    try { localStorage.setItem(LKEY, JSON.stringify(this.layouts)); } catch {}
  }
  restoreLayout(k) {
    const s = this.layouts[k], L = this.ui.L; if (!L) return;
    if (!s) {   // primera vez en Render: sin paneles a los lados, para que quepan el resultado y la vista 3D
      if (k === 'render' || k === 'animacion' || k === 'dibujo') { L.lOpen = false; L.rOpen = false; this.ui.saveLayout(); this.ui.layout(); }
      return;
    }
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
    document.body.classList.toggle('ws-rdsplit', on && kind === 'rd');
    if (on) this.applySplit(); else { this._r.setProperty('--uvw', '0px'); this._r.setProperty('--uvh', '0px'); }
    requestAnimationFrame(() => { this.app.engine.resize(); this.app.worldEd.uv?.draw(); this.app.worldEd.tp?.requestDraw(); if (this.renderP?.isOpen && this.renderP.tab === 'resultado') this.renderP.dibujarVista(); });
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
const ESTADOS = { idle: 'vigila', persecucion: 'persigue', ataque: 'ataca', herido: 'herido', muerto: 'muerto', quieto: 'quieto', espera: 'espera', patrulla: 'camina', mira: 'mira al jugador', habla: 'habla', sigue: 'sigue al jugador', huye: 'huye' };
class LogicView {
  constructor(app, ws) {
    this.app = app; this.ws = ws; this.isOpen = false;
    this.el = h('section', { id: 'logic', class: 'hidden', 'aria-label': 'Lógica' });
    document.getElementById('editor-ui').append(this.el);
  }
  open() { this.isOpen = true; this.el.classList.remove('hidden'); document.body.classList.add('logic-on'); this._sel = undefined; this.render(); }
  close() { this.isOpen = false; this.el.classList.add('hidden'); document.body.classList.remove('logic-on'); }
  tick() { if (!this.isOpen) return; const j = !!this.app.playing; if (this._sel !== this.app.selected || this._jug !== j || this._loaded !== this.ent() || this._st !== this.app.settings || this._num !== this.numeros() || this.lg?.G && this.ent() && this.lg.G !== this.ent().logic) this.render();   // también tras deshacer, que cambia los datos por otros
    this.lg?.vivo(); if (j && this.ahora) { const t = this.estadoAhora(); if (this.ahora.textContent !== t) this.ahora.textContent = t; }
  }
  /** en vivo: qué está haciendo el elemento */
  estadoAhora() { const rt = this.app.objects.get(this.app.selected)?.userData.rt, e = rt?.sm?.current || rt?.estado; return e ? 'Ahora: ' + (ESTADOS[e] || e) : ''; }
  /** números del controlador que se ven en los bloques: si cambian en el inspector, se vuelven a dibujar */
  numeros() {
    const d = this.ent(), f = d?.fsm;
    let s = f ? f.initial + f.enabled + f.states.map(q => q.name + q.action + JSON.stringify(q.params)) + JSON.stringify(f.transitions) : '';   // la máquina de estados también se edita en su panel
    if (tieneOriginal(d)) return s + JSON.stringify(d[ELEMENTOS[d.type].dato]);
    if (d?.type !== 'spawn') return s;
    for (const k in J_TOPES) s += d.player?.[k] + '|'; return s; }
  restaurar() {
    const d = this.ent(), spawn = d?.type === 'spawn'; if (!spawn && !tieneOriginal(d)) return;
    if (this.app.playing) return this.app.ui.toast('Detén el juego para cambiar la lógica');
    if (spawn) ponerLogicaJugador(d, true); else ponerLogica(d, true);
    this._loaded = null; this.changed(); this.app.ui.renderInspector(); this.app.ui.toast('Lógica original restaurada. Tus otros bloques siguen ahí', 3200);
  }
  /** abre una función en el lienzo, en vez del objeto elegido */
  abrirFuncion(id) { if (!funcion(id)) return this.app.ui.toast('Esa función ya no existe'); this.fnId = id; this._fnSel = this.app.selected; this.render(); this.fn.render(); }
  cerrarFuncion() { this.fnId = null; this.render(); this.fn.render(); }
  verFunciones(v) { this.vars.toggle(false); this.fn.toggle(v); }
  ent() {
    const f = this.fnId && funcion(this.fnId);
    if (f && this._fnSel === this.app.selected) { if (this._fnEnt?.logic !== f) this._fnEnt = { id: f.id, type: 'funcion', logic: f, get name() { return f.n; } }; return this._fnEnt; }
    this.fnId = null;   // al elegir otro objeto se vuelve a los objetos
    return this.app.objects.get(this.app.selected)?.userData.entity || null; }
  changed() { this.app.changed(); this.render(); if (this.app.ui.current === 'events' || this.app.ui.current === 'fsm') this.app.ui.refresh(); }
  render() {
    const app = this.app, d = this.ent(), enFn = d?.type === 'funcion'; this._sel = app.selected; this._jug = !!app.playing; this._st = app.settings;
    // cada elemento con comportamiento propio muestra cómo funciona. Se agrega sin contar como cambio: el juego anda igual con o sin él
    if (d && !enFn && !app.playing) { if (d.type === 'spawn') ponerLogicaJugador(d); else ponerLogica(d); }
    this._num = this.numeros(); const numCambio = this._loaded === d && this._numPrev !== this._num; this._numPrev = this._num;
    const lg = this.lg ||= new LogicGraph(app);
    const vars = this.vars ||= new LogicVars(app, lg), fn = this.fn ||= new PanelFunciones(app, lg, this);
    // la lista de eventos antigua pasa a bloques con cables la primera vez que se abre aquí (funcionan igual)
    if (d?.events?.length && !app.playing) { eventsToLogic(d.events, d.logic ||= emptyLogic()); const n = d.events.length; d.events = []; app.changed(); app.ui.toast(`${n} evento(s) de "${d.name}" pasaron a bloques con cables`, 4000); }
    const withLogic = [...app.objects.values()].map(g => g.userData.entity).filter(e => e.logic?.nodes?.length || e.events?.length || e.fsm || e.type === 'spawn' || tieneOriginal(e));
    const railBtn = (ic, label, fn, cls = '') => { const b = h('button', { class: 'lg-rb ' + cls, title: label, 'aria-label': label, onclick: () => fn(b) }, ic); return b; };
    const need = (fn) => (b) => { if (!d) return app.ui.toast('Elige un objeto en la escena o en la Jerarquía'); if (app.playing) return app.ui.toast('Detén el juego para cambiar la lógica'); fn(b); };
    const rail = h('div', { class: 'lg-rail' },
      enFn ? null : railBtn('⚡', 'Agregar CUANDO (disparador)', need((b) => lg.addMenu('cuando', b)), 'lg-k-cuando'),
      railBtn('◇', 'Agregar FLUJO (si, esperar, repetir, al azar)', need((b) => lg.addMenu('flujo', b)), 'lg-k-flujo'),
      railBtn('▶', 'Agregar HACER (acción)', need((b) => lg.addMenu('hacer', b)), 'lg-k-hacer'),
      railBtn('●', 'Agregar DATO (leer, comparar, calcular)', need((b) => lg.addMenu('dato', b)), 'lg-k-dato'),
      railBtn('ƒ', 'Funciones y mensajes', () => app.playing ? app.ui.toast('Detén el juego para cambiar la lógica') : this.verFunciones(), 'lg-k-fn'),
      railBtn('𝑥', 'Variables', need(() => { fn.toggle(false); vars.toggle(); })),
      h('div', { class: 'lg-sep' }),
      railBtn('⧉', 'Duplicar el bloque (Mayús+D)', () => lg.dupSel()),
      railBtn('🗑', 'Borrar el bloque (Supr)', () => lg.delSel()),
      railBtn('⤢', 'Encuadrar (F)', () => lg.fit()),
      h('div', { class: 'lg-sep' }),
      enFn ? null : railBtn('🧠', 'Agregar un ESTADO (máquina de estados)', need(() => { lg.est.agregar(); this.changed(); requestAnimationFrame(() => lg.fit()); }), 'lg-k-estado'),
      railBtn('☰', 'Jerarquía', () => app.ui.toggleDock('left')));
    const F = d?.fsm;
    const head = h('div', { class: 'lg-head' },
      app.playing ? h('span', { class: 'lg-vivo' }, '▶ En vivo · solo mirar') : null,
      enFn ? h('button', { class: 'lg-fsm', onclick: () => this.cerrarFuncion() }, '← Volver') : null,
      h('b', {}, enFn ? `ƒ Función «${d.name}»` : d ? `Lógica de "${d.name}"` : 'Lógica'),
      enFn ? h('button', { class: 'lg-fsm', onclick: () => this.verFunciones(true) }, 'Entradas y salidas') : h('select', { onchange: (e) => { if (e.target.value) app.select(e.target.value); } },
        h('option', { value: '' }, withLogic.length ? `Objetos con lógica (${withLogic.length})…` : 'Ningún objeto tiene lógica aún'),
        ...withLogic.map(e => h('option', { value: e.id, selected: d?.id === e.id || null }, `${TYPES[e.type]?.icon || ''} ${e.name}`))),
      !enFn && d?.clase && !app.playing ? app.reutil.chapa(d) : null,
      F ? h('button', { class: 'lg-fsm', onclick: () => app.ui.open('fsm') }, `🧠 ${F.states.length} estados${F.enabled === false ? ' (apagada)' : ''}`) : null,
      app.playing ? this.ahora = h('span', { class: 'lg-ahora' }) : null,
      d && !app.playing && (d.type === 'spawn' || tieneOriginal(d)) ? h('button', { class: 'lg-fsm', onclick: () => this.restaurar() }, '↺ Restaurar la original') : null,
      d && !enFn && !app.playing ? h('span', { class: 'lg-recipes' }, 'Recetas:', ...Object.values(EVENT_PRESETS).map(pr => h('button', { onclick: () => { eventsToLogic([structuredClone(pr.ev)], d.logic ||= emptyLogic()); if (pr.ev.on === 'usar' && d.tag === 'Untagged') d.tag = 'Interactuable'; app.changed(); lg.load(d); } }, pr.label)),
        ...Object.values(FSM_TEMPLATES).slice(0, 3).map(t => h('button', { onclick: () => { d.fsm = structuredClone(t.fsm); this._loaded = null; this.changed(); } }, t.label))) : null);
    const graph = h('div', { class: 'lg-graph lg-cables' });
    if (!d) graph.append(h('div', { class: 'lg-empty' }, h('b', {}, 'Elige un objeto'), h('p', {}, 'Toca un objeto en la escena o en la Jerarquía para armar su lógica con bloques y cables: CUANDO → SI / ESPERAR / REPETIR → HACER.'),
      withLogic.length ? h('div', { class: 'lg-chips' }, ...withLogic.map(e => h('button', { onclick: () => app.select(e.id) }, `${TYPES[e.type]?.icon || ''} ${e.name}`))) : null));
    else graph.append(lg.el, vars.el);
    graph.append(fn.el);
    this.el.replaceChildren(rail, h('div', { class: 'lg-main' }, head, graph));
    if (d && (this._loaded !== d || lg.G && lg.d === d && lg.G !== d.logic)) { this._loaded = d; lg.load(d); } else if (d && numCambio) lg.render(); else if (d) requestAnimationFrame(() => lg.drawLinks());
    if (app.playing) vars.abierto = fn.abierto = false; vars.render(); fn.render();
    if (!d) this._loaded = null;
  }
}
