// Editor del Lienzo UI (vista 2D): seleccionar, mover y redimensionar con el
// dedo, anclas, RectTransform, texto enriquecido, botones con acciones, plantillas de menús.
import * as THREE from 'three';
import { UICanvas, fontOptions, registerFonts } from '../ui/canvas.js';
import { mapImage } from '../map/minimap.js';
import {
  UI_TYPES, UI_ORDER, UI_SHOW, UI_ACTIONS, VALUE_BINDS, TOGGLE_BINDS, TEXT_EFFECTS, ENTER_ANIMS, LOOP_ANIMS, REF_PRESETS, PREVIEWS,
  UI_TEMPLATES, TEXT_TAGS, RICH_HELP, defaultElement, childrenOf, descendants, uiId, hasPart,
} from '../ui/model.js';
import { assets } from '../core/assets.js';
import { itemIconURL } from '../game/items.js';
import { h, cell, group, btn, bar, select, num, chk, txt, color, range, footer } from './dom.js';
import { soundSelect } from './components.js';
import { HUD_PARTS, HUD_DEFAULTS, CROSSHAIRS, applyHud, normalizeHud } from '../ui/hud.js';
import { CTL_BUTTONS, CUSTOM_DEFAULTS, ctlActions, normalizeCtl, applyControls, ctlEl } from '../ui/controls.js';
import { POSES, POSE_LABELS, poseCanvas } from '../play/hands.js';

const SHOW_BADGE = { jugando: 'HUD', pausa: '⏸', muerto: '☠', victoria: '🏆', oculto: '◌' };
const CONTAINERS = ['panel', 'grupo', 'imagen', 'boton'];
const r2 = (v) => Math.round(v * 100) / 100;

export class UIEditor {
  constructor(app) {
    this.app = app; this.active = false; this.sel = null;
    this.snapOn = true; this.snapStep = 4; this.keepPivot = true;
    this.host = h('div', { id: 'uied', class: 'hidden' });
    this.stage = h('div', { class: 'ue-stage' });
    this.frame = h('div', { class: 'ue-frame' });
    this.over = h('div', { class: 'ue-over' });
    this.guides = h('div', { class: 'ue-guides' });
    this.guidesOn = localStorage.getItem('nextco_guias') !== '0';
    this.stage.append(this.frame, this.over, this.guides);
    this.stateSel = select([{ value: 'todo', label: 'Todas las pantallas' }, ...Object.entries(UI_SHOW).filter(([k]) => k !== 'siempre' && k !== 'oculto').map(([k, l]) => ({ value: k, label: 'Ver: ' + l }))], 'todo', (v) => { this.canvas.setState(v); this.drawSel(); });
    this.aspSel = select(Object.keys(PREVIEWS).map(k => ({ value: k, label: k === 'vista' ? 'Libre' : k })), '16:9', (v) => { this.doc.preview = v; this.fitFrame(); this.app.changed(); });
    this.snapBtn = btn('▦ 4', () => { this.snapStep = { 0: 4, 4: 8, 8: 16, 16: 0 }[this.snapOn ? this.snapStep : 0]; this.snapOn = this.snapStep > 0; this.snapBtn.textContent = this.snapOn ? '▦ ' + this.snapStep : '▦ —'; this.snapBtn.classList.toggle('on', this.snapOn); }, 'mini on');
    const addB = btn('＋ Elemento', (e) => { e.stopPropagation(); this.app.ui.openMenu('ue-add', addB, this.createMenuItems()); }, 'mini blue mt');
    this.showHud = true;
    this.hudBtn = btn('🕶 HUD', () => { this.showHud = !this.showHud; this.hudBtn.classList.toggle('on', this.showHud); this.hudPrev.style.display = this.showHud ? '' : 'none'; this.drawSel(); }, 'mini on');
    this.guideBtn = btn('📏', () => { this.guidesOn = !this.guidesOn; localStorage.setItem('nextco_guias', this.guidesOn ? '1' : '0'); this.guideBtn.classList.toggle('on', this.guidesOn); this.app.ui.toast(this.guidesOn ? 'Guías y medidas activadas' : 'Guías y medidas desactivadas'); }, 'mini' + (this.guidesOn ? ' on' : ''));
    this.guideBtn.title = 'Guías con medidas al mover (se alinea solo)';
    this.barEl = h('div', { class: 'ue-bar' }, h('b', { class: 'ue-t' }, '▣ Lienzo UI'), this.aspSel, this.stateSel, this.snapBtn, this.guideBtn, this.hudBtn, addB,
      btn('▶', () => this.app.startPlay(), 'mini'), btn('✕', () => this.close(), 'mini'));
    this.host.append(this.barEl, this.stage);
    document.getElementById('editor-ui').append(this.host);
    this.canvas = new UICanvas(this.frame, { editor: true, ctx: { icon: (id) => { try { return itemIconURL(id); } catch { return ''; } }, minimap: () => this.editorMinimap() } });
    this.hudPrev = h('div', { class: 'hud-prev' }); this.frame.append(this.hudPrev);
    // el teclado del celular cambia el alto de la pantalla: no recalcular mientras se escribe en un campo
    const typing = () => /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '') && document.getElementById('ins-body')?.contains(document.activeElement);
    new ResizeObserver(() => { if (!this.active) return; if (typing()) { this._pendingFit = true; return; } this.fitFrame(); }).observe(this.stage);
    document.addEventListener('focusout', () => setTimeout(() => { if (this._pendingFit && this.active && !typing()) { this._pendingFit = false; this.fitFrame(); } }, 50));
    this.bindStage();
    app.on('ui', () => { if (this.active) this.reload(); });
    app.on('project', () => { if (this.active) this.reload(); });
    // atajos (antes que los del editor 3D)
    window.addEventListener('keydown', (e) => {
      if (!this.active || app.playing || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || app.console.open) return;
      const k = e.key, mod = e.ctrlKey || e.metaKey, el = this.selEl;
      let done = true;
      if ((k === 'Delete' || k === 'Backspace') && el) this.remove(el.id);
      else if (mod && k.toLowerCase() === 'd' && el) this.duplicate(el.id);
      else if (k.startsWith('Arrow') && el) { const s = e.shiftKey ? 10 : 1; el.pos[0] += k === 'ArrowLeft' ? -s : k === 'ArrowRight' ? s : 0; el.pos[1] += k === 'ArrowDown' ? -s : k === 'ArrowUp' ? s : 0; this.touch(el.id, true); }
      else if (k === 'Escape') { this.select(null); }
      else done = false;
      if (done) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    // jerarquía: filas del lienzo
    this.bindHierarchy();
  }
  get doc() { return this.app.sceneUI; }
  get selEl() { return this.doc.elements.find(e => e.id === this.sel) || null; }
  // minimapa en el editor: el mapa de la escena centrado donde mira la cámara del editor
  editorMinimap() {
    const g = [...this.app.objects.values()].find(o => o.userData.entity.type === 'mapa' && o.userData.city && !o.userData.city.isStreamer);
    if (!g) return null;
    const city = g.userData.city, img = mapImage(city), inv = city.root.matrixWorld.clone().invert(), v = new THREE.Vector3();
    const L = (p) => { v.set(p.x, 0, p.z).applyMatrix4(inv); return [v.x, v.z]; };
    const [px, pz] = L(this.app.editor.orbit.target), marks = [];
    for (const o of this.app.objects.values()) {
      const d = o.userData.entity;
      if (d.type === 'mision') { const [x, z] = L(o.position); marks.push({ x, z, color: '#ffd24a', edge: true, size: 5, label: String(d.mission?.order || '!') }); }
      if (d.type === 'vehiculo') { const [x, z] = L(o.position); marks.push({ x, z, color: '#ffffff', size: 3, shape: 'cuadro' }); }
    }
    return { img, px, pz, yaw: 0, marks };
  }
  get hudSel() { return typeof this.sel === 'string' && this.sel.startsWith('hud') ? (this.sel.split(':')[1] || '') : null; }
  get hud() { return (this.doc.hud ||= normalizeHud(null)); }
  get ctlSel() { return typeof this.sel === 'string' && this.sel.startsWith('hud:ctl') ? this.sel.slice(8) : null; }
  get ctl() { const H = this.hud; if (!H.ctl?._n) { H.ctl = normalizeCtl(H.ctl); H.ctl._n = 1; } return H.ctl; }
  applyCtlPrev() { applyControls(this.hudPrev, this.ctl, { preview: true, urlOf: (id) => assets.url(id) }); }
  // copia del HUD real de lentes (mismas clases CSS) para verlo y moverlo dentro del lienzo
  buildHudPrev() {
    const icon = (id) => { try { return itemIconURL(id); } catch { return ''; } };
    const g = document.getElementById('glass').cloneNode(true);
    for (const el of [g, ...g.querySelectorAll('[id]')]) { el.classList.add('pid-' + el.id); el.removeAttribute('id'); }
    g.classList.add('glass-prev'); g.style.cssText = '';
    const q = (c) => g.querySelector('.pid-' + c);
    q('hud-hp').textContent = '100'; q('hud-clock').textContent = '13:00 · despejado'; q('hud-kills').textContent = '0/6';
    q('g-equip-name').textContent = 'KATANA'; q('hud-ammo').textContent = ''; q('g-equip-icon').src = icon('katana');
    q('g-buffs').innerHTML = `<div class="g-buff"><img src="${icon('botas')}"><span>VELOCIDAD</span><i style="width:70%"></i></div>`;
    q('g-notes').innerHTML = `<div class="g-note" style="--c:#9adfff;animation:none"><img src="${icon('katana')}">+ Katana</div>`;
    const ar = q('ar-box'); ar.classList.add('on'); ar.style.animation = 'none'; q('look-info').textContent = 'PUERTA\n2.4 m';
    // controles táctiles (joystick y botones) para moverlos con el dedo
    const ctls = ['joy', ...Object.values(CTL_BUTTONS).map(b => b.id)].map(id => {
      const src = document.getElementById(id); if (!src) return null;
      const c = src.cloneNode(true);
      for (const el of [c, ...c.querySelectorAll('[id]')]) { el.classList.add('pid-' + el.id); el.removeAttribute('id'); }
      c.classList.remove('hidden', 'down', 'on'); c.style.cssText = ''; return c;
    }).filter(Boolean);
    this.hudPrev.replaceChildren(g, h('div', { class: 'pid-crosshair' }), ...ctls);
    applyHud(this.hudPrev, this.hud);
    this.applyCtlPrev();
  }
  touchHud(save = true) { applyHud(this.hudPrev, this.hud); this.applyCtlPrev(); this.drawSel(); if (save) this.app.changed(); }
  hudPartEl(k) { const p = HUD_PARTS[k]; return p ? this.hudPrev.querySelector(p.sel) : null; }

  open() {
    if (this.active) return;
    if (this.app.worldEd?.active) { this.app.worldEd.close(); this.app.ui.palette.querySelector('[data-act="mundo"]')?.classList.remove('on'); }
    this.active = true;
    this.app.select(null);
    this.app.editor.setEnabled(false);
    document.body.classList.add('ui-editing');
    this.host.classList.remove('hidden');
    this.app.ui.palette.querySelector('[data-act="lienzo"]')?.classList.add('on');
    registerFonts().then(() => this.canvas.fitAll()).catch(() => {});
    this.reload();
    this.app.ui.toggleDock('left', true); this.app.ui.toggleDock('right', true);
  }
  close() {
    if (!this.active) return;
    this.active = false;
    this.host.classList.add('hidden');
    document.body.classList.remove('ui-editing');
    this.app.editor.setEnabled(true);
    this.app.ui.palette.querySelector('[data-act="lienzo"]')?.classList.remove('on');
    this.app.ui.renderHierarchy(); this.app.ui.renderInspector(true);
  }
  reload() {
    this.aspSel.querySelector('select').value = this.doc.preview || '16:9';
    this.canvas.setDoc(this.doc);
    this.canvas.setState(this.stateSel.querySelector('select').value);
    this.buildHudPrev();
    if (this.sel && !this.selEl && this.hudSel === null) this.sel = null;
    const nd = this.duplicates().length;
    if (nd && this._dupWarned !== this.app.sceneId) { this._dupWarned = this.app.sceneId; this.app.ui.toast(`⚠ ${nd} elemento(s) duplicado(s): toca "Lienzo" en la jerarquía › Quitar duplicados`, 4500); }
    this.fitFrame();
    this.renderSide();
  }
  renderSide() { this.app.ui.renderHierarchy(); this.app.ui.renderInspector(); }
  fitFrame() {
    const W = this.stage.clientWidth, H = this.stage.clientHeight, m = 14;
    const a = PREVIEWS[this.doc.preview] || (W - m * 2) / Math.max(1, H - m * 2);
    let w = W - m * 2, hh = w / a; if (hh > H - m * 2) { hh = H - m * 2; w = hh * a; }
    Object.assign(this.frame.style, { width: Math.max(40, w) + 'px', height: Math.max(30, hh) + 'px', left: (W - w) / 2 + 'px', top: (H - hh) / 2 + 'px' });
    // el HUD integrado se dibuja al tamaño real de la pantalla del celular y se reduce al marco
    const k = (window.innerHeight || 400) / Math.max(30, hh); this.hudK = k;
    Object.assign(this.hudPrev.style, { width: Math.max(40, w) * k + 'px', height: Math.max(30, hh) * k + 'px', transform: `scale(${1 / k})` });
    this.canvas.layout();
    requestAnimationFrame(() => this.drawSel());
  }

  // ---------- selección y superposición ----------
  select(id) { this.sel = id; this.drawSel(); this.renderSide(); }
  drawSel() {
    this.over.replaceChildren();
    const ck = this.ctlSel;
    if (ck && this.active && this.showHud) {
      const el = ctlEl(this.hudPrev, ck); if (!el || !el.offsetParent) return;
      const sr = this.stage.getBoundingClientRect(), r = el.getBoundingClientRect();
      this.over.append(h('div', { class: 'ue-selhud', style: `left:${r.left - sr.left}px;top:${r.top - sr.top}px;width:${r.width}px;height:${r.height}px` }, h('span', { class: 'ue-lab' }, `🎮 ${this.ctlName(ck)} · arrastra para mover`)));
      return;
    }
    const hk = this.hudSel;
    if (hk && hk !== 'ctl' && this.active && this.showHud) {
      const el = this.hudPartEl(hk); if (!el || !el.offsetParent) return;
      const sr = this.stage.getBoundingClientRect(), r = el.getBoundingClientRect();
      this.over.append(h('div', { class: 'ue-selhud', style: `left:${r.left - sr.left}px;top:${r.top - sr.top}px;width:${r.width}px;height:${r.height}px` }, h('span', { class: 'ue-lab' }, `🕶 ${HUD_PARTS[hk].label}${HUD_PARTS[hk].move ? ' · arrastra para mover' : ''}`)));
      return;
    }
    const e = this.selEl; if (!e || !this.active) return;
    const n = this.canvas.nodes.get(e.id); if (!n || n.outer.style.display === 'none' || !n.outer.offsetParent) return;
    const sr = this.stage.getBoundingClientRect(), r = n.outer.getBoundingClientRect();
    const box = (cls, rr, extra = {}) => h('div', { class: cls, style: `left:${rr.left - sr.left}px;top:${rr.top - sr.top}px;width:${rr.width}px;height:${rr.height}px`, ...extra });
    const pn = e.parent ? this.canvas.nodes.get(e.parent) : null;
    const pr = (pn ? pn.inner : this.canvas.root).getBoundingClientRect();
    this.over.append(box('ue-par', pr));
    const par = e.parent ? this.doc.elements.find(x => x.id === e.parent) : null, inLayout = par?.layout && par.layout.mode !== 'libre';
    if (!inLayout) {   // anclas (rombos)
      const pts = new Set();
      for (const ax of [e.anchor.min[0], e.anchor.max[0]]) for (const ay of [e.anchor.min[1], e.anchor.max[1]]) pts.add(`${ax},${ay}`);
      for (const p of pts) { const [ax, ay] = p.split(',').map(Number); this.over.append(h('i', { class: 'ue-anc', style: `left:${pr.left - sr.left + ax * pr.width}px;top:${pr.bottom - sr.top - ay * pr.height}px` })); }
    }
    const sb = box('ue-sel' + (inLayout ? ' lay' : ''), r);
    if (!inLayout) for (const k of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) sb.append(h('b', { class: 'ue-h h-' + k, 'data-h': k }));
    const pv = h('i', { class: 'ue-piv', style: `left:${e.pivot[0] * 100}%;top:${(1 - e.pivot[1]) * 100}%` });
    sb.append(pv, h('span', { class: 'ue-lab' }, `${e.name} · ${Math.round(n.outer.offsetWidth)}×${Math.round(n.outer.offsetHeight)}`));
    this.over.append(sb);
  }
  ctlName(k) { return k === 'joy' ? 'Joystick' : k.startsWith('c:') ? 'Botón ' + (this.ctl.custom.find(b => b.id === k.slice(2))?.label || '') : CTL_BUTTONS[k]?.label || k; }
  pick(x, y) {
    if (this.showHud && this.hud.show.controles !== false) {
      const keys = [...this.ctl.custom.map(b => 'c:' + b.id).reverse(), ...Object.keys(CTL_BUTTONS), 'joy'];
      for (const k of keys) {
        const el = ctlEl(this.hudPrev, k); if (!el?.offsetParent) continue;
        const r = el.getBoundingClientRect();
        if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return 'hud:ctl:' + k;
      }
    }
    if (this.showHud) for (const k of ['notas', 'mira', 'arma', 'efectos', 'info', 'salud']) {
      if (this.hud.show[k] === false) continue;
      const el = this.hudPartEl(k); if (!el?.offsetParent) continue;
      const r = el.getBoundingClientRect(), pad = k === 'mira' ? 10 : 0;
      if (x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad) return 'hud:' + k;
    }
    for (const el of document.elementsFromPoint(x, y)) {
      const o = el.closest?.('.uic-el'); if (o && this.frame.contains(o)) return o.dataset.id;
      if (el === this.stage) break;
    }
    return null;
  }
  bindStage() {
    let drag = null, lastTap = { id: null, t: 0 };
    const S = (v) => this.snapOn ? Math.round(v / this.snapStep) * this.snapStep : Math.round(v);
    this.stage.addEventListener('pointerdown', (ev) => {
      if (!this.active || ev.button > 0) return;
      ev.preventDefault();
      const hd = ev.target.closest('.ue-h')?.dataset.h;
      let id = hd ? this.sel : this.pick(ev.clientX, ev.clientY);
      const now = performance.now();
      if (!hd && id && id === lastTap.id && now - lastTap.t < 380) { lastTap.t = 0; return this.inlineEdit(id); }
      lastTap = { id, t: now };
      if (id !== this.sel) this.select(id);
      const ck = this.ctlSel;
      if (ck) {
        const el = ctlEl(this.hudPrev, ck); if (!el) return;
        const pr = this.hudPrev.getBoundingClientRect(), rc = el.getBoundingClientRect();
        try { this.stage.setPointerCapture(ev.pointerId); } catch {}
        drag = { ctl: ck, x: ev.clientX, y: ev.clientY, at: [(rc.left + rc.width / 2 - pr.left) / pr.width, (rc.top + rc.height / 2 - pr.top) / pr.height], pw: pr.width, ph: pr.height, moved: false };
        return;
      }
      const hk = this.hudSel;
      if (hk && HUD_PARTS[hk]?.move) { try { this.stage.setPointerCapture(ev.pointerId); } catch {} drag = { hud: hk, x: ev.clientX, y: ev.clientY, off: [...(this.hud.off[hk] || [0, 0])], moved: false }; return; }
      const e = this.selEl; if (!e) return;
      const par = e.parent ? this.doc.elements.find(x => x.id === e.parent) : null;
      if (!hd && par?.layout && par.layout.mode !== 'libre') return;   // lo coloca el diseño automático
      try { this.stage.setPointerCapture(ev.pointerId); } catch {}
      drag = { hd, x: ev.clientX, y: ev.clientY, pos: [...e.pos], size: [...e.size], k: 1 / (this.canvas.scale || 1), moved: false };
    });
    this.stage.addEventListener('pointermove', (ev) => {
      if (!drag) return;
      if (drag.ctl) {
        const dx = ev.clientX - drag.x, dy = ev.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.moved = true;
        const at = [Math.min(0.98, Math.max(0.02, +(drag.at[0] + dx / drag.pw).toFixed(3))), Math.min(0.98, Math.max(0.02, +(drag.at[1] + dy / drag.ph).toFixed(3)))];
        const C = this.ctl, k = drag.ctl;
        if (k === 'joy') { if (C.joy.mode !== 'fijo') { C.joy.mode = 'fijo'; this.app.ui.toast('Joystick fijo: ahora queda siempre en esa posición'); } C.joy.at = at; }
        else if (k.startsWith('c:')) { const b = C.custom.find(x => x.id === k.slice(2)); if (b) b.at = at; }
        else C.btn[k].at = at;
        this.touchHud(false); this.guideFor(ctlEl(this.hudPrev, k), 'hud'); return;
      }
      if (drag.hud) {
        const k = this.hudK || 1, dx = (ev.clientX - drag.x) * k, dy = (ev.clientY - drag.y) * k;
        if (!drag.moved && Math.hypot(dx, dy) < 3) return;
        drag.moved = true; this.hud.off[drag.hud] = [Math.round(drag.off[0] + dx), Math.round(drag.off[1] + dy)];
        this.touchHud(false); this.guideFor(this.hudPartEl(drag.hud), 'hud'); return;
      }
      const e = this.selEl; if (!e) return;
      const dx = (ev.clientX - drag.x) * drag.k, dy = -(ev.clientY - drag.y) * drag.k;
      if (!drag.moved && Math.hypot(dx, dy) < 2) return;
      drag.moved = true;
      const [px, py] = e.pivot, hd = drag.hd;
      if (!hd) { e.pos[0] = S(drag.pos[0] + dx); e.pos[1] = S(drag.pos[1] + dy); }
      else {
        let w = drag.size[0], hh = drag.size[1], x = drag.pos[0], y = drag.pos[1];
        if (hd.includes('e')) { const d = S(dx); w += d; x += d * px; }
        if (hd.includes('w')) { const d = S(dx); w -= d; x += d * (1 - px); }
        if (hd.includes('n')) { const d = S(dy); hh += d; y += d * py; }
        if (hd.includes('s')) { const d = S(dy); hh -= d; y += d * (1 - py); }
        e.size = [r2(w), r2(hh)]; e.pos = [r2(x), r2(y)];
      }
      this.touch(e.id, false);
      const snap = this.guideFor(this.canvas.nodes.get(e.id)?.outer, 'el', !hd);   // al mover (no al cambiar tamaño) se alinea solo
      if (snap && (snap.dx || snap.dy)) { e.pos[0] = r2(e.pos[0] + snap.dx * drag.k); e.pos[1] = r2(e.pos[1] - snap.dy * drag.k); this.touch(e.id, false); this.guideFor(this.canvas.nodes.get(e.id)?.outer, 'el', false); }
    });
    const end = () => { this.guides.replaceChildren(); if (drag?.moved) { this.app.changed(); this.renderSide(); } drag = null; };
    this.stage.addEventListener('pointerup', end); this.stage.addEventListener('pointercancel', end);
  }
  // ---------- guías con medidas (como en las apps de diseño) ----------
  // Muestra la distancia a los bordes y a los vecinos, y alinea solo con bordes y centros cercanos.
  guideTargets(node, kind) {
    const vis = (el) => el && el.offsetParent && el.getBoundingClientRect().width > 0;
    if (kind === 'hud') {
      const others = [...this.hudPrev.querySelectorAll('[data-ctl], .hudbtn, .hp-part, [data-part]')].filter(el => el !== node && !el.contains(node) && !node.contains(el) && vis(el)).map(el => el.getBoundingClientRect());
      for (const k of Object.keys(HUD_PARTS)) { const el = this.hudPartEl(k); if (el && el !== node && !el.contains(node) && !node.contains(el) && vis(el)) others.push(el.getBoundingClientRect()); }
      return { box: this.frame.getBoundingClientRect(), others, unit: this.hudK || 1 };
    }
    const e = this.selEl, par = e?.parent ? this.canvas.nodes.get(e.parent) : null;
    const box = (par ? par.inner : this.canvas.root).getBoundingClientRect();
    const skip = new Set([e.id, ...descendants(this.doc, e.id).map(d => d.id)]);
    const others = this.doc.elements.filter(x => (x.parent || null) === (e.parent || null) && !skip.has(x.id)).map(x => this.canvas.nodes.get(x.id)?.outer).filter(vis).map(el => el.getBoundingClientRect());
    return { box, others, unit: 1 / (this.canvas.scale || 1) };
  }
  guideFor(node, kind, snap = false) {
    this.guides.replaceChildren();
    if (!this.guidesOn || !node || !node.offsetParent) return null;
    const { box, others, unit } = this.guideTargets(node, kind);
    let r = node.getBoundingClientRect();
    const T = 6, out = { dx: 0, dy: 0 };
    if (snap) {   // bordes y centros que casi coinciden se alinean
      const xs = [box.left, box.left + box.width / 2, box.right, ...others.flatMap(o => [o.left, o.left + o.width / 2, o.right])];
      const ys = [box.top, box.top + box.height / 2, box.bottom, ...others.flatMap(o => [o.top, o.top + o.height / 2, o.bottom])];
      const best = (mine, cands) => { let b = null; for (const m of mine) for (const c of cands) { const d = c - m; if (Math.abs(d) <= T && (b === null || Math.abs(d) < Math.abs(b))) b = d; } return b || 0; };
      out.dx = best([r.left, r.left + r.width / 2, r.right], xs);
      out.dy = best([r.top, r.top + r.height / 2, r.bottom], ys);
      if (out.dx || out.dy) return out;   // quien llama aplica el ajuste y vuelve a dibujar
    }
    const sr = this.stage.getBoundingClientRect(), X = (v) => v - sr.left, Y = (v) => v - sr.top;
    const add = (cls, x, y, w, hgt, label) => {
      this.guides.append(h('div', { class: 'ug ' + cls, style: `left:${X(x)}px;top:${Y(y)}px;width:${Math.max(1, w)}px;height:${Math.max(1, hgt)}px` }));
      if (label != null) this.guides.append(h('span', { class: 'ug-lab', style: `left:${X(x + w / 2)}px;top:${Y(y + hgt / 2)}px` }, label));
    };
    const n = (v) => String(Math.round(v * unit));
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2, near = (a, b) => Math.abs(a - b) < 1.5;
    // líneas de alineación (centros y bordes que coinciden)
    if (near(cx, box.left + box.width / 2)) add('ug-line v', cx, box.top, 1, box.height);
    if (near(cy, box.top + box.height / 2)) add('ug-line hz', box.left, cy, box.width, 1);
    for (const o of others) {
      for (const [a, b] of [[r.left, o.left], [r.right, o.right], [cx, o.left + o.width / 2], [r.left, o.right], [r.right, o.left]]) if (near(a, b)) add('ug-line v', a, Math.min(r.top, o.top), 1, Math.max(r.bottom, o.bottom) - Math.min(r.top, o.top));
      for (const [a, b] of [[r.top, o.top], [r.bottom, o.bottom], [cy, o.top + o.height / 2], [r.top, o.bottom], [r.bottom, o.top]]) if (near(a, b)) add('ug-line hz', Math.min(r.left, o.left), a, Math.max(r.right, o.right) - Math.min(r.left, o.left), 1);
    }
    // distancias al vecino más cercano en cada dirección (o al borde del contenedor)
    const ovY = (o) => o.bottom > r.top && o.top < r.bottom, ovX = (o) => o.right > r.left && o.left < r.right;
    const left = Math.max(box.left, ...others.filter(o => ovY(o) && o.right <= r.left + 1).map(o => o.right));
    const right = Math.min(box.right, ...others.filter(o => ovY(o) && o.left >= r.right - 1).map(o => o.left));
    const top = Math.max(box.top, ...others.filter(o => ovX(o) && o.bottom <= r.top + 1).map(o => o.bottom));
    const bottom = Math.min(box.bottom, ...others.filter(o => ovX(o) && o.top >= r.bottom - 1).map(o => o.top));
    if (r.left - left > 2) add('ug-gap hz', left, cy, r.left - left, 1, n(r.left - left));
    if (right - r.right > 2) add('ug-gap hz', r.right, cy, right - r.right, 1, n(right - r.right));
    if (r.top - top > 2) add('ug-gap v', cx, top, 1, r.top - top, n(r.top - top));
    if (bottom - r.bottom > 2) add('ug-gap v', cx, r.bottom, 1, bottom - r.bottom, n(bottom - r.bottom));
    this.guides.append(h('span', { class: 'ug-size', style: `left:${X(cx)}px;top:${Y(r.bottom) + 8}px` }, `${n(r.width)} × ${n(r.height)}`));
    return out;
  }
  inlineEdit(id) {
    const e = this.doc.elements.find(x => x.id === id); if (!e?.text) return;
    const v = prompt(`Texto de "${e.name}" (admite etiquetas como <b>, <color=#f00>, {salud}):`, e.text.value);
    if (v !== null) { e.text.value = v; this.touch(id, true); this.renderSide(); }
  }
  // aplica cambios de un elemento (y de sus hijos si es un diseño automático)
  touch(id, save = true) {
    this.canvas.style(id);
    const e = this.doc.elements.find(x => x.id === id);
    if (e?.layout) for (const c of childrenOf(this.doc, id)) this.canvas.style(c.id);
    for (const d of descendants(this.doc, id)) { const n = this.canvas.nodes.get(d.id); if (n?.txt && (d.text.auto || d.text.overflow === 'ajustar')) this.canvas.fit(n); }
    this.drawSel();
    if (save) this.app.changed();
  }

  // ---------- crear / borrar / ordenar ----------
  createMenuItems() {
    const items = UI_ORDER.map(t => ({ label: `${UI_TYPES[t].icon}  ${UI_TYPES[t].label}`, fn: () => this.add(t) }));
    items.push('-', { label: 'Plantillas', disabled: true, fn: () => {} });
    for (const [k, t] of Object.entries(UI_TEMPLATES)) items.push({ label: t.label, fn: () => this.addTemplate(k) });
    return items;
  }
  add(type) {
    const s = this.selEl, parent = s ? (CONTAINERS.includes(s.type) ? s.id : s.parent) : null;
    const n = this.doc.elements.filter(e => e.type === type).length;
    const e = defaultElement(type, { parent, name: `${UI_TYPES[type].label.replace(/ \(.*\)/, '')}${n ? ' ' + (n + 1) : ''}` });
    this.doc.elements.push(e);
    this.canvas.rebuild(); this.app.changed();
    this.select(e.id);
    this.app.ui.toast(`${UI_TYPES[type].label} creado`);
  }
  addTemplate(k) {
    const levels = this.app.scenes.filter(s => s.kind !== 'menu' && s.inBuild !== false);
    if (k === 'hudLentes') {   // solo una copia del HUD: convertir otra vez la reemplaza (antes se apilaban)
      const old = this.doc.elements.filter(e => !e.parent && e.name.startsWith('Lentes · '));
      if (old.length && !confirm(`Ya existe una copia editable del HUD (${old.length} panel(es)). ¿Reemplazarla por una nueva?\n\nCancelar = no hacer nada.`)) return;
      const kill = new Set(old.flatMap(o => [o.id, ...descendants(this.doc, o.id).map(d => d.id)]));
      this.doc.elements = this.doc.elements.filter(e => !kill.has(e.id));
    }
    const list = UI_TEMPLATES[k].make({ firstLevel: levels[0]?.name || '', title: this.app.projectName.toUpperCase() });
    this.doc.elements.push(...list);
    if (k === 'hudLentes') { for (const p of ['salud', 'info', 'arma', 'mira']) this.hud.show[p] = false; this.touchHud(false); this.app.ui.toast('Copia creada: se ocultaron los paneles integrados equivalentes'); }
    if (k === 'menuPrincipal') { const sc = this.app.currentScene(); if (sc && sc.kind !== 'menu') { sc.kind = 'menu'; this.app.emit('scenes'); this.app.ui.toast('La escena ahora es de tipo Menú'); } }
    this.canvas.rebuild(); this.app.changed();
    this.select(list[0].id);
    this.app.ui.toast(`Plantilla añadida: ${UI_TEMPLATES[k].label}`);
  }
  remove(id) {
    const kill = new Set([id, ...descendants(this.doc, id).map(e => e.id)]);
    this.doc.elements = this.doc.elements.filter(e => !kill.has(e.id));
    this.app.sceneUI = this.doc;
    if (kill.has(this.sel)) this.sel = null;
    this.canvas.setDoc(this.doc); this.app.changed(); this.renderSide(); this.drawSel();
  }
  duplicate(id) {
    const src = [this.doc.elements.find(e => e.id === id), ...descendants(this.doc, id)], map = new Map();
    for (const e of src) map.set(e.id, uiId());
    const copies = src.map(e => { const c = structuredClone(e); c.id = map.get(e.id); if (map.has(e.parent)) c.parent = map.get(e.parent); return c; });
    copies[0].name += ' (copia)'; copies[0].pos = [copies[0].pos[0] + 10, copies[0].pos[1] - 10];
    const at = this.doc.elements.indexOf(src[src.length - 1]) + 1;
    this.doc.elements.splice(at, 0, ...copies);
    this.canvas.rebuild(); this.app.changed(); this.select(copies[0].id);
  }
  // orden entre hermanos = orden de dibujo (el último queda encima)
  move(id, dir) {
    const els = this.doc.elements, e = els.find(x => x.id === id);
    const sib = els.filter(x => (x.parent || null) === (e.parent || null)), i = sib.indexOf(e), o = sib[i + dir];
    if (!o) return;
    const a = els.indexOf(e), b = els.indexOf(o); [els[a], els[b]] = [els[b], els[a]];
    this.canvas.rebuild(); this.app.changed(); this.renderSide();
  }
  reparent(id, parent) {
    const e = this.doc.elements.find(x => x.id === id);
    if (!e || parent === id || descendants(this.doc, id).some(d => d.id === parent)) return this.app.ui.toast('No se puede mover dentro de sí mismo');
    e.parent = parent || null;
    this.canvas.rebuild(); this.app.changed(); this.renderSide();
  }
  tool(t) { const e = this.selEl; if (!e) return; if (t === 'del') this.remove(e.id); else if (t === 'dup') this.duplicate(e.id); }

  // ======================= JERARQUÍA =======================
  renderHierarchy(body) {
    const H = this.hud, hs = this.hudSel;
    const hudRows = [h('div', { class: 'hrow hhud' + (hs === '' ? ' sel' : ''), 'data-hud': '', style: '--d:1' }, h('span', { class: 'h-ico' }, '🕶'), h('span', { class: 'h-name' }, 'HUD del jugador'), h('span', { class: 'h-comps' }, 'integrado')),
      ...Object.entries(HUD_PARTS).map(([k, p]) => h('div', { class: 'hrow hhud' + (hs === k ? ' sel' : '') + (H.show[k] === false ? ' off' : ''), 'data-hud': k, style: '--d:2' },
        h('span', { class: 'h-ico' }, p.icon), h('span', { class: 'h-name' }, p.label), h('button', { class: 'h-eye ue-heye', title: 'Visible' }, H.show[k] === false ? '◌' : '👁')))];
    const rows = [h('div', { class: 'hrow uroot' + (this.sel ? '' : ' sel') }, h('span', { class: 'h-ico' }, '▣'), h('span', { class: 'h-name' }, `Lienzo · ${this.app.sceneName}`), h('span', { class: 'h-count' }, String(this.doc.elements.length)))];
    const walk = (p, depth) => {
      for (const e of childrenOf(this.doc, p)) {
        rows.push(h('div', { class: 'hrow' + (this.sel === e.id ? ' sel' : '') + (e.visible === false ? ' off' : ''), 'data-uid': e.id, style: `--d:${depth}` },
          h('span', { class: 'h-ico' }, UI_TYPES[e.type].icon), h('span', { class: 'h-name' }, e.name),
          SHOW_BADGE[e.show] ? h('span', { class: 'h-comps' }, SHOW_BADGE[e.show]) : null,
          h('button', { class: 'h-eye ue-eye', title: 'Visible' }, e.visible === false ? '◌' : '👁')));
        walk(e.id, depth + 1);
      }
    };
    const C = this.ctl, cs = this.ctlSel;
    const crow = (k, icon, label, on) => h('div', { class: 'hrow hctl' + (cs === k ? ' sel' : '') + (on === false ? ' off' : ''), 'data-hud': 'ctl:' + k, style: '--d:3' }, h('span', { class: 'h-ico' }, icon), h('span', { class: 'h-name' }, label), h('button', { class: 'h-eye ue-heye', title: 'Visible' }, on === false ? '◌' : '👁'));
    hudRows.push(h('div', { class: 'hrow hctl' + (cs === '' ? ' sel' : ''), 'data-hud': 'ctl', style: '--d:2' }, h('span', { class: 'h-ico' }, '🎮'), h('span', { class: 'h-name' }, 'Controles táctiles'), h('span', { class: 'h-count' }, String(Object.keys(CTL_BUTTONS).length + 1 + C.custom.length))),
      crow('joy', '🕹', 'Joystick', C.joy.show),
      ...Object.entries(CTL_BUTTONS).map(([k, d]) => crow(k, d.icon, d.label, C.btn[k].show)),
      ...C.custom.map(b => crow('c:' + b.id, '★', `Botón: ${b.label}`, b.show)),
      h('div', { class: 'hrow hctl', 'data-ctladd': '1', style: '--d:3' }, h('span', { class: 'h-ico' }, '＋'), h('span', { class: 'h-name' }, 'Botón nuevo…')));
    rows.push(...hudRows);
    walk(null, 1);
    if (rows.length === 1 + hudRows.length) rows.push(h('div', { class: 'hempty' }, 'Lienzo vacío. Usa ＋ para crear elementos o plantillas.'));
    const top = body.scrollTop; body.replaceChildren(...rows); body.scrollTop = top;
  }
  bindHierarchy() {
    const el = document.getElementById('hier-body');
    let press = null, last = { id: null, t: 0 };
    el.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      const r = e.target.closest('.hrow[data-uid]'); if (!r || e.target.closest('.h-eye')) return;
      press = { id: r.dataset.uid, x: e.clientX, y: e.clientY, el: r, long: false };
      press.timer = setTimeout(() => { if (press) { press.long = true; this.context(press.id, press.el); } }, 520);
    });
    el.addEventListener('pointermove', (e) => { if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) { clearTimeout(press.timer); press = null; } });
    el.addEventListener('pointerup', () => { if (press) clearTimeout(press.timer); });
    el.addEventListener('click', (e) => {
      if (!this.active) return;
      if (e.target.closest('.uroot')) return this.select(null);
      if (e.target.closest('[data-ctladd]')) return this.addCtlButton();
      const hr = e.target.closest('[data-hud]');
      if (hr) {
        const k = hr.dataset.hud;
        if (e.target.closest('.ue-heye')) {
          if (k.startsWith('ctl:')) { const t = this.ctlTarget(k.slice(4)); if (t) t.show = t.show === false; }
          else this.hud.show[k] = this.hud.show[k] === false;
          this.touchHud(); this.renderSide(); return;
        }
        return this.select('hud' + (k ? ':' + k : ''));
      }
      const eye = e.target.closest('.ue-eye');
      if (eye) { const x = this.doc.elements.find(z => z.id === eye.parentElement.dataset.uid); if (x) { x.visible = x.visible === false; this.canvas.refreshVisibility(); this.app.changed(); this.renderSide(); this.drawSel(); } return; }
      const r = e.target.closest('.hrow[data-uid]'); if (!r) return;
      if (press?.long) { press = null; return; } press = null;
      const id = r.dataset.uid, now = performance.now();
      if (last.id === id && now - last.t < 380) { last.t = 0; const x = this.doc.elements.find(z => z.id === id); const n = prompt('Nombre', x.name); if (n?.trim()) { x.name = n.trim(); this.app.changed(); this.renderSide(); } return; }
      last = { id, t: now };
      this.select(id);
      if (this.app.ui.isDrawer) { this.app.ui.drawer = null; this.app.ui.layout(); }
    });
  }
  context(id, anchor) {
    const e = this.doc.elements.find(x => x.id === id); if (!e) return;
    this.select(id);
    this.app.ui.openMenu('ue-ctx', anchor, [
      { label: 'Renombrar…', fn: () => { const n = prompt('Nombre', e.name); if (n?.trim()) { e.name = n.trim(); this.app.changed(); this.renderSide(); } } },
      { label: 'Duplicar', key: '⌘D', fn: () => this.duplicate(id) },
      { label: 'Subir (dibujar antes)', fn: () => this.move(id, -1) },
      { label: 'Bajar (dibujar encima)', fn: () => this.move(id, 1) },
      { label: 'Sacar del padre', disabled: !e.parent, fn: () => this.reparent(id, null) },
      '-', { label: 'Eliminar', key: '⌫', fn: () => this.remove(id) },
    ]);
  }

  // ======================= INSPECTOR =======================
  renderPanel(body) {
    if (this.ctlSel !== null) return this.renderCtlPanel(body, this.ctlSel);
    if (this.hudSel !== null) return this.renderHudPanel(body, this.hudSel);
    const e = this.selEl;
    if (!e) return this.renderCanvasPanel(body);
    const upd = (rebuild = false) => { if (rebuild) { this.canvas.rebuild(); this.drawSel(); this.app.changed(); } else this.touch(e.id); };
    const xy = (arr, step = 1, la = 'X', lb = 'Y', after) => h('div', { class: 'vec' }, h('span', { class: 'axis a0' }, la), num(arr[0], (v) => { arr[0] = v; upd(); after?.(); }, step), h('span', { class: 'axis a1' }, lb), num(arr[1], (v) => { arr[1] = v; upd(); after?.(); }, step));
    const par = e.parent ? this.doc.elements.find(x => x.id === e.parent) : null, inLayout = par?.layout && par.layout.mode !== 'libre';
    const strX = e.anchor.min[0] !== e.anchor.max[0], strY = e.anchor.min[1] !== e.anchor.max[1];
    // cabecera
    body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, UI_TYPES[e.type].icon), txt(e.name, (v) => { if (v.trim()) { e.name = v.trim(); this.app.changed(); this.app.ui.renderHierarchy(); } }),
      h('label', { class: 'ins-vis' }, chk(e.visible !== false, (v) => { e.visible = v; this.canvas.refreshVisibility(); this.app.changed(); this.app.ui.renderHierarchy(); }))));
    body.append(group('', cell('Mostrar', select(Object.entries(UI_SHOW).map(([k, l]) => ({ value: k, label: l })), e.show, (v) => { e.show = v; this.canvas.refreshVisibility(); this.app.changed(); this.app.ui.renderHierarchy(); this.drawSel(); })),
      h('div', { class: 'gf' }, `${UI_TYPES[e.type].label}${inLayout ? ` · lo ubica el diseño de "${par.name}"` : ''}`)));
    // RectTransform
    const grid = h('div', { class: 'apgrid' });
    const XA = [[0, 0], [0.5, 0.5], [1, 1], [0, 1]], YA = [[1, 1], [0.5, 0.5], [0, 0], [0, 1]];
    for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
      const cur = e.anchor.min[0] === XA[c][0] && e.anchor.max[0] === XA[c][1] && e.anchor.min[1] === YA[r][0] && e.anchor.max[1] === YA[r][1];
      const ic = h('span', { class: 'ap' + (cur ? ' on' : '') });
      if (c < 3 && r < 3) ic.append(h('i', { style: `left:${c * 50}%;top:${r * 50}%` }));
      if (c === 3) ic.append(h('b', { class: 'hx', style: `top:${r < 3 ? r * 50 : 50}%` }));
      if (r === 3) ic.append(h('b', { class: 'vy', style: `left:${c < 3 ? c * 50 : 50}%` }));
      grid.append(h('button', { class: 'apb', title: ['Izquierda', 'Centro', 'Derecha', 'Estirar'][c] + ' · ' + ['Arriba', 'Medio', 'Abajo', 'Estirar'][r], onclick: () => this.setAnchors(e, XA[c], YA[r]) }, ic));
    }
    body.append(group('⬚ Rect Transform',
      inLayout ? footer('Tamaño y orden los decide el grupo padre. Cambia el orden con ↑ ↓.') : h('div', { class: 'aprow' }, grid, h('div', { class: 'apopts' },
        h('label', {}, chk(!this.keepPivot, (v) => { this.keepPivot = !v; }), ' Ajustar pivote y posición'), h('small', {}, 'Sin marcar: mantiene el elemento donde está.'))),
      !inLayout ? cell('Posición', xy(e.pos)) : null,
      cell(strX || strY ? 'Tamaño (Δ)' : 'Tamaño', xy(e.size, 1, strX ? 'ΔAn' : 'An', strY ? 'ΔAl' : 'Al')),
      !inLayout ? cell('Pivote', xy(e.pivot, 0.05)) : null,
      !inLayout ? cell('Ancla mín', xy(e.anchor.min, 0.05)) : null,
      !inLayout ? cell('Ancla máx', xy(e.anchor.max, 0.05)) : null,
      cell('Rotación', num(e.rot, (v) => { e.rot = v; upd(); }, 5), h('span', { class: 'val' }, '°')),
      cell('Escala', num(e.scale, (v) => { e.scale = v; upd(); }, 0.05)),
      cell('Opacidad', ...range(e.opacity, 0, 1, 0.01, (v, fin) => { e.opacity = v; this.canvas.style(e.id); if (fin) this.app.changed(); }))));
    // Imagen
    const s = e.style, imgs = assets.list('image');
    body.append(group(e.type === 'texto' ? '🖼 Fondo' : '🖼 Imagen',
      cell('Color', color(s.fill, (v) => { s.fill = v; upd(); }), ...range(s.alpha, 0, 1, 0.01, (v, fin) => { s.alpha = v; this.canvas.style(e.id); if (fin) this.app.changed(); })),
      cell('Degradado', chk(!!s.fill2, (v) => { s.fill2 = v ? '#000000' : ''; upd(); this.renderSide(); }), s.fill2 ? color(s.fill2, (v) => { s.fill2 = v; upd(); }) : null, s.fill2 ? num(s.gradAngle, (v) => { s.gradAngle = v; upd(); }, 15) : null),
      cell('Imagen', select([{ value: '', label: '— ninguna —' }, ...imgs.map(a => ({ value: a.id, label: a.name }))], s.img, (v) => { s.img = v; upd(); }), btn('＋', () => this.importAsset('image/*', (a) => { s.img = a.id; upd(); this.renderSide(); }), 'mini')),
      s.img ? cell('Ajuste', select([{ value: 'estirar', label: 'Estirar' }, { value: 'contener', label: 'Contener' }, { value: 'cubrir', label: 'Cubrir' }, { value: 'mosaico', label: 'Mosaico' }, { value: 'nueve', label: '9 partes (bordes fijos)' }], s.fit, (v) => { s.fit = v; upd(); this.renderSide(); })) : null,
      s.img && s.fit === 'nueve' ? cell('Borde 9 partes', num(s.slice, (v) => { s.slice = Math.max(0, v); upd(); }, 1), h('span', { class: 'val' }, 'px')) : null,
      cell('Imagen dinámica', select([{ value: '', label: '— ninguna —' }, { value: 'arma', label: 'Ícono del arma equipada' }], s.imgBind || '', (v) => { s.imgBind = v; upd(); })),
      cell('Esquinas', num(s.radius, (v) => { s.radius = Math.max(0, v); upd(); }, 1)),
      cell('Borde', num(s.border, (v) => { s.border = Math.max(0, v); upd(); }, 1), color(s.borderColor, (v) => { s.borderColor = v; upd(); })),
      cell('Sombra', num(s.shadow, (v) => { s.shadow = Math.max(0, v); upd(); }, 1), color(s.shadowColor, (v) => { s.shadowColor = v; upd(); })),
      cell('Vidrio esmerilado', num(s.frost, (v) => { s.frost = Math.max(0, v); upd(); }, 1), h('span', { class: 'val' }, 'px')),
      cell('Recortar hijos', chk(s.clip, (v) => { s.clip = v; upd(); })),
      !['boton', 'deslizador', 'casilla'].includes(e.type) ? cell('Bloquea toques', chk(s.block, (v) => { s.block = v; upd(); })) : null));
    if (e.text) body.append(this.textGroup(e, upd));
    if (e.button) body.append(this.buttonGroup(e, upd));
    if (e.value) body.append(this.valueGroup(e, upd));
    if (e.layout) body.append(this.layoutGroup(e, upd));
    if (e.map) body.append(group('🧭 Minimapa',
      cell('Radio visible', num(e.map.range, (v) => { e.map.range = Math.max(20, v); upd(); }, 10), h('span', { class: 'val' }, 'm')),
      cell('Gira con el jugador', chk(e.map.rotate, (v) => { e.map.rotate = v; upd(); })),
      cell('Redondo', chk(e.map.round, (v) => { e.map.round = v; upd(); })),
      cell('Fondo / borde', color(e.map.bg, (v) => { e.map.bg = v; upd(); }), color(e.map.border, (v) => { e.map.border = v; upd(); })),
      footer('Dibuja el Mapa OSM de la escena (calles, edificios, mar) con el jugador al centro, la misión activa (!), la policía (■ roja/azul), vehículos libres (□) y billetes. En el editor se centra donde mira la cámara.')));
    const a = e.anim;
    body.append(group('✦ Animación',
      cell('Al aparecer', select(Object.entries(ENTER_ANIMS).map(([k, l]) => ({ value: k, label: l })), a.enter, (v) => { a.enter = v; upd(); this.renderSide(); })),
      a.enter !== 'ninguna' ? cell('Duración / espera', num(a.dur, (v) => { a.dur = Math.max(0.05, v); upd(); }, 0.05), num(a.delay, (v) => { a.delay = Math.max(0, v); upd(); }, 0.05)) : null,
      cell('En bucle', select(Object.entries(LOOP_ANIMS).map(([k, l]) => ({ value: k, label: l })), a.loop, (v) => { a.loop = v; upd(); this.renderSide(); })),
      a.loop !== 'ninguna' ? cell('Velocidad', num(a.speed, (v) => { a.speed = Math.max(0.05, v); upd(); }, 0.1)) : null,
      bar(btn('▶ Probar', () => { this.canvas.applyAnim(this.canvas.nodes.get(e.id), true); for (const d of descendants(this.doc, e.id)) this.canvas.applyAnim(this.canvas.nodes.get(d.id), true); }))));
    const parents = this.doc.elements.filter(x => x.id !== e.id && CONTAINERS.includes(x.type) && !descendants(this.doc, e.id).some(d => d.id === x.id));
    body.append(group('', cell('Dentro de', select([{ value: '', label: '— Lienzo (raíz) —' }, ...parents.map(p => ({ value: p.id, label: `${UI_TYPES[p.type].icon} ${p.name}` }))], e.parent || '', (v) => this.reparent(e.id, v || null))),
      bar(btn('↑', () => this.move(e.id, -1), 'mini'), btn('↓', () => this.move(e.id, 1), 'mini'), btn('Duplicar', () => this.duplicate(e.id)), btn('Eliminar', () => this.remove(e.id), 'red'))));
  }
  // presets de anclas: mantiene el rectángulo en pantalla (o lo ajusta a la esquina)
  setAnchors(e, xa, ya) {
    const n = this.canvas.nodes.get(e.id), pEl = n.outer.parentElement;
    const PW = pEl.clientWidth, PH = pEl.clientHeight, W = n.outer.offsetWidth, H = n.outer.offsetHeight;
    const L = n.outer.offsetLeft, B = PH - (n.outer.offsetTop + H);
    e.anchor = { min: [xa[0], ya[0]], max: [xa[1], ya[1]] };
    if (!this.keepPivot) {
      e.pivot = [xa[0] === xa[1] ? xa[0] : 0.5, ya[0] === ya[1] ? ya[0] : 0.5];
      e.size = [xa[0] === xa[1] ? W : 0, ya[0] === ya[1] ? H : 0]; e.pos = [0, 0];
    } else {
      const [px, py] = e.pivot;
      e.size = [r2(W - (xa[1] - xa[0]) * PW), r2(H - (ya[1] - ya[0]) * PH)];
      e.pos = [r2(L + px * W - (xa[0] + (xa[1] - xa[0]) * px) * PW), r2(B + py * H - (ya[0] + (ya[1] - ya[0]) * py) * PH)];
    }
    this.touch(e.id); this.renderSide();
  }
  textGroup(e, upd) {
    const t = e.text;
    // no se toca el lienzo mientras escribes: en el WebView de Android (Acode) recalcular la página
    // durante la escritura reinicia el cursor y el texto sale al revés. Se aplica al salir del campo o con ✓.
    const apply = () => { if (t.value !== ta.value) { t.value = ta.value; upd(); } okB.classList.remove('blue'); };
    const ta = h('textarea', { class: 'ue-ta', rows: 3, autocomplete: 'off', spellcheck: 'false', onchange: apply, onblur: apply, oninput: () => okB.classList.add('blue') });
    const okB = btn('✓ Aplicar', apply, 'mini');
    ta.value = t.value;
    const wrapSel = (a, b) => { const s0 = ta.selectionStart, s1 = ta.selectionEnd, v = ta.value; ta.value = v.slice(0, s0) + a + v.slice(s0, s1) + b + v.slice(s1); t.value = ta.value; upd(); ta.focus(); ta.selectionStart = s0 + a.length; ta.selectionEnd = s1 + a.length; };
    const tags = h('div', { class: 'ue-tags' },
      ...[['B', '<b>', '</b>'], ['I', '<i>', '</i>'], ['U', '<u>', '</u>'], ['🎨', '<color=#ff5050>', '</color>'], ['A+', '<size=150%>', '</size>'], ['〰', '<wave>', '</wave>'], ['≋', '<shake>', '</shake>'], ['🌈', '<rainbow>', '</rainbow>'], ['▮', '<mark=#ffff0066>', '</mark>'], ['{ }', '{salud}', '']]
        .map(([l, a, b]) => h('button', { class: 'abtn mini', onclick: () => wrapSel(a, b) }, l)));
    const alignB = (key, vals) => h('div', { class: 'seg' }, ...vals.map(([v, l]) => h('button', { class: 'abtn mini' + (t[key] === v ? ' on' : ''), onclick: () => { t[key] = v; upd(); this.renderSide(); } }, l)));
    const tog = (key, l) => h('button', { class: 'abtn mini' + (t[key] ? ' on' : ''), onclick: () => { t[key] = !t[key]; upd(); this.renderSide(); } }, l);
    return group('T Texto (TMP)', h('div', { class: 'cell col' }, ta), h('div', { class: 'ue-tags' }, okB, btn('✎ Editar en ventana', () => this.inlineEdit(e.id), 'mini')), tags,
      cell('Fuente', select([{ value: '', label: `Por defecto (${this.doc.font})` }, ...fontOptions()], t.font, (v) => { t.font = v; upd(); }), btn('＋', () => this.importAsset('.ttf,.otf,.woff,.woff2', async () => { await registerFonts(); this.renderSide(); }), 'mini')),
      cell('Tamaño', num(t.size, (v) => { t.size = Math.max(1, v); upd(); }, 1), h('label', { class: 'mini-l' }, chk(t.auto, (v) => { t.auto = v; upd(); this.renderSide(); }), ' Auto')),
      t.auto ? cell('Auto mín / máx', num(t.min, (v) => { t.min = Math.max(1, v); upd(); }, 1), num(t.max, (v) => { t.max = Math.max(t.min, v); upd(); }, 1)) : null,
      cell('Color', color(t.color, (v) => { t.color = v; upd(); }), h('label', { class: 'mini-l' }, chk(!!t.color2, (v) => { t.color2 = v ? '#ff8800' : ''; upd(); this.renderSide(); }), ' Degradado'), t.color2 ? color(t.color2, (v) => { t.color2 = v; upd(); }) : null),
      cell('Estilo', h('div', { class: 'seg' }, tog('bold', 'N'), tog('italic', 'K'), tog('underline', 'S'), tog('upper', 'AA'))),
      cell('Alineación', alignB('align', [['left', '⇤'], ['center', '↔'], ['right', '⇥'], ['justify', '☰']]), alignB('valign', [['top', '⤒'], ['middle', '↕'], ['bottom', '⤓']])),
      cell('Espaciado / línea', num(t.spacing, (v) => { t.spacing = v; upd(); }, 0.5), num(t.lineH, (v) => { t.lineH = Math.max(0.5, v); upd(); }, 0.05)),
      cell('Ajuste de línea', chk(t.wrap, (v) => { t.wrap = v; upd(); })),
      cell('Desborde', select([{ value: 'desbordar', label: 'Desbordar' }, { value: 'cortar', label: 'Cortar' }, { value: 'elipsis', label: 'Puntos suspensivos…' }, { value: 'ajustar', label: 'Encoger para caber' }], t.overflow, (v) => { t.overflow = v; upd(); })),
      cell('Contorno', num(t.outline, (v) => { t.outline = Math.max(0, v); upd(); }, 0.5), color(t.outlineColor, (v) => { t.outlineColor = v; upd(); })),
      cell('Sombra', num(t.shadow, (v) => { t.shadow = Math.max(0, v); upd(); }, 1), color(t.shadowColor, (v) => { t.shadowColor = v; upd(); })),
      cell('Brillo', num(t.glow, (v) => { t.glow = Math.max(0, v); upd(); }, 1), color(t.glowColor, (v) => { t.glowColor = v; upd(); })),
      cell('Efecto', select(Object.entries(TEXT_EFFECTS).map(([k, l]) => ({ value: k, label: l })), t.effect, (v) => { t.effect = v; upd(); })),
      cell('Máquina de escribir', num(t.typewriter, (v) => { t.typewriter = Math.max(0, v); upd(); }, 5), h('span', { class: 'val' }, 'letras/s')),
      cell('Texto enriquecido', chk(t.rich, (v) => { t.rich = v; upd(); })),
      footer(`Etiquetas: ${RICH_HELP}. Valores en vivo: ${TEXT_TAGS}. Toca dos veces un texto en el lienzo para editarlo.`));
  }
  buttonGroup(e, upd) {
    const b = e.button, scenes = this.app.scenes;
    const acts = b.actions.map((a, i) => {
      const def = UI_ACTIONS[a.do] || {};
      const p = (a.p ||= {});
      const save = (re) => { this.app.changed(); if (re) this.renderSide(); };
      const param = (k) => k === 'escena' ? select([{ value: '', label: '— siguiente —' }, ...scenes.map(s => ({ value: s.name, label: `${s.kind === 'menu' ? '🅼' : '🎮'} ${s.name}` }))], p.escena || '', (v) => { p.escena = v; save(); })
        : k === 'elemento' ? select([{ value: '', label: '— elige —' }, ...this.doc.elements.filter(x => x.id !== e.id).map(x => ({ value: x.name, label: x.name }))], p.elemento || '', (v) => { p.elemento = v; save(); })
          : k === 'op' ? select([{ value: '=', label: '=' }, { value: '+', label: '+' }, { value: '-', label: '−' }], p.op || '=', (v) => { p.op = v; save(); })
            : k === 'sonido' ? soundSelect(p.sonido, (v) => { p.sonido = v; save(); })
              : txt(p[k], (v) => { p[k] = v; save(); }, k);
      return h('div', { class: 'ue-act' }, h('div', { class: 'ctrl' }, h('b', {}, `${i + 1}.`), select(Object.entries(UI_ACTIONS).map(([k, x]) => ({ value: k, label: x.label })), a.do, (v) => { a.do = v; a.p = {}; save(true); }), btn('✕', () => { b.actions.splice(i, 1); save(true); }, 'mini')),
        ...(def.params || []).map(k => h('div', { class: 'ctrl' }, h('small', { class: 'lbl' }, k), param(k))));
    });
    return group(e.type === 'boton' ? '⏺ Botón' : '⚡ Al cambiar',
      e.type === 'boton' ? cell('Normal', color(b.normal, (v) => { b.normal = v; upd(); })) : null,
      e.type === 'boton' ? cell('Encima / presionado', color(b.hover, (v) => { b.hover = v; upd(); }), color(b.pressed, (v) => { b.pressed = v; upd(); })) : null,
      cell('Escala al tocar', num(b.press, (v) => { b.press = v; upd(); }, 0.01)),
      cell('Sonido', soundSelect(b.sound, (v) => { b.sound = v; this.app.changed(); })),
      h('div', { class: 'ue-acts' }, ...acts),
      bar(btn('＋ Acción', () => { b.actions.push({ do: e.type === 'boton' ? 'escena' : 'evento', p: {} }); this.app.changed(); this.renderSide(); }, 'blue')),
      footer('Las acciones se ejecutan en orden al soltar el botón. "Cargar escena" usa los nombres de Escenas (Archivo › Escenas).'));
  }
  valueGroup(e, upd) {
    const v = e.value, binds = e.type === 'casilla' ? TOGGLE_BINDS : VALUE_BINDS;
    return group(e.type === 'casilla' ? '☑ Casilla' : e.type === 'barra' ? '▰ Barra' : '⊶ Deslizador',
      cell('Enlazar a', select(Object.entries(binds).map(([k, l]) => ({ value: k, label: l })), v.bind, (x) => { v.bind = x; upd(); this.renderSide(); })),
      v.bind === 'var:' ? cell('Variable', txt(v.varName, (x) => { v.varName = x.trim(); this.app.changed(); }, 'ej: llaves')) : null,
      e.type === 'casilla' ? cell('Marcada', chk(v.v >= (v.min + v.max) / 2, (x) => { v.v = x ? v.max : v.min; upd(); }))
        : cell('Valor', ...range(v.v, v.min, v.max, v.step || (v.max - v.min) / 100, (x, fin) => { v.v = x; this.canvas.style(e.id); if (fin) this.app.changed(); })),
      e.type !== 'casilla' ? cell('Mín / máx', num(v.min, (x) => { v.min = x; upd(); }, 0.1), num(v.max, (x) => { v.max = x; upd(); }, 0.1)) : null,
      e.type === 'deslizador' ? cell('Paso', num(v.step, (x) => { v.step = Math.max(0, x); this.app.changed(); }, 0.1)) : null,
      cell('Relleno / fondo', color(v.fillColor, (x) => { v.fillColor = x; upd(); }), color(v.bgColor, (x) => { v.bgColor = x; upd(); })),
      e.type === 'deslizador' ? cell('Perilla', color(v.knobColor, (x) => { v.knobColor = x; upd(); })) : null,
      e.type !== 'casilla' ? cell('Dirección', select([{ value: 'derecha', label: '→ Derecha' }, { value: 'izquierda', label: '← Izquierda' }, ...(e.type === 'barra' ? [{ value: 'arriba', label: '↑ Arriba' }, { value: 'abajo', label: '↓ Abajo' }] : [])], v.dir, (x) => { v.dir = x; upd(); })) : null);
  }
  layoutGroup(e, upd) {
    const L = e.layout;
    return group('▤ Diseño automático',
      cell('Modo', select([{ value: 'libre', label: 'Libre (anclas)' }, { value: 'vertical', label: 'Vertical' }, { value: 'horizontal', label: 'Horizontal' }, { value: 'cuadricula', label: 'Cuadrícula' }], L.mode, (v) => { L.mode = v; upd(true); this.renderSide(); })),
      L.mode !== 'libre' ? cell('Separación / margen', num(L.gap, (v) => { L.gap = Math.max(0, v); upd(true); }, 1), num(L.pad, (v) => { L.pad = Math.max(0, v); upd(true); }, 1)) : null,
      L.mode !== 'libre' ? cell('Alinear hijos', select([{ value: 'start', label: 'Inicio' }, { value: 'center', label: 'Centro' }, { value: 'end', label: 'Final' }, { value: 'stretch', label: 'Estirar' }], L.align, (v) => { L.align = v; upd(true); })) : null,
      L.mode === 'cuadricula' ? cell('Celda', h('div', { class: 'vec' }, num(L.cell[0], (v) => { L.cell[0] = v; upd(true); }, 1), num(L.cell[1], (v) => { L.cell[1] = v; upd(true); }, 1))) : null);
  }
  renderCanvasPanel(body) {
    const d = this.doc, app = this.app, sc = app.currentScene();
    const ch = (re) => { this.canvas.layout(); this.canvas.rebuild(); this.fitFrame(); app.changed(); if (re) this.renderSide(); };
    body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, '▣'), h('b', {}, `Lienzo de "${app.sceneName}"`)));
    body.append(group('▣ Canvas Scaler',
      cell('Resolución ref.', select([...REF_PRESETS.map(([w, hh]) => ({ value: `${w}x${hh}`, label: `${w} × ${hh}` })), { value: 'otra', label: 'Otra…' }], REF_PRESETS.some(([w, hh]) => w === d.ref[0] && hh === d.ref[1]) ? `${d.ref[0]}x${d.ref[1]}` : 'otra', (v) => { if (v !== 'otra') { d.ref = v.split('x').map(Number); ch(true); } })),
      cell('Ancho × alto', h('div', { class: 'vec' }, num(d.ref[0], (v) => { d.ref[0] = Math.max(100, v); ch(); }, 10), num(d.ref[1], (v) => { d.ref[1] = Math.max(100, v); ch(); }, 10))),
      cell('Modo', select([{ value: 'escalar', label: 'Escalar con la pantalla' }, { value: 'constante', label: 'Píxeles constantes' }], d.mode, (v) => { d.mode = v; ch(true); })),
      d.mode === 'escalar' ? cell('Coincidir ancho ↔ alto', ...range(d.match, 0, 1, 0.05, (v, fin) => { d.match = v; this.canvas.layout(); this.drawSel(); if (fin) app.changed(); })) : null,
      cell('Píxel art (nítido)', chk(d.pixel, (v) => { d.pixel = v; ch(); })),
      cell('Fuente por defecto', select(fontOptions(), d.font, (v) => { d.font = v; ch(); })),
      footer('Diseña en la resolución de referencia: el lienzo se escala a cualquier pantalla. Las anclas mantienen cada elemento pegado a su borde.')));
    body.append(group('🎬 Escena',
      cell('Tipo', select([{ value: 'nivel', label: '🎮 Nivel (con jugador)' }, { value: 'menu', label: '🅼 Menú (sin jugador)' }], sc?.kind || 'nivel', (v) => { if (sc) { sc.kind = v; app.saveLocal(true); app.emit('scenes'); this.renderSide(); } })),
      sc?.kind === 'menu' ? cell('Cámara del menú', select([{ value: 'girar', label: 'Gira lento' }, { value: 'paneo', label: 'Paneo suave' }, { value: 'fija', label: 'Fija' }], d.menuCam, (v) => { d.menuCam = v; app.changed(); })) : null,
      sc?.kind === 'menu' ? footer('El menú muestra el mundo 3D desde la vista actual del editor (o desde un objeto Cámara si hay uno).') : null,
      bar(btn('🕶 Editar HUD del jugador', () => this.select('hud'))),
      bar(btn('🎬 Escenas…', () => app.ui.open('escenas')), btn('▶ Jugar esta escena', () => app.startPlay(), 'blue'))));
    body.append(group('✚ Crear', h('div', { class: 'icons' }, ...UI_ORDER.map(t => h('button', { class: 'icon', onclick: () => this.add(t) }, h('span', { class: 'glyph' }, UI_TYPES[t].icon), h('small', {}, UI_TYPES[t].label))))));
    const dups = this.duplicates();
    if (dups.length) body.append(group('⚠ Duplicados', footer(`Hay ${dups.length} grupo(s) de elementos repetidos exactamente uno encima de otro (por ejemplo, el HUD convertido varias veces). Al jugar se ven dobles.`), bar(btn('🧹 Quitar duplicados', () => this.removeDuplicates(), 'blue'))));
    body.append(group('📐 Plantillas', h('div', { class: 'ue-tpl' }, ...Object.entries(UI_TEMPLATES).map(([k, t]) => btn(t.label, () => this.addTemplate(k)))),
      footer('Menús completos listos para editar: botones con acciones, opciones con volumen, HUD enlazado a la salud, pantallas de pausa, muerte y victoria.')));
  }
  // ======================= HUD integrado del jugador =======================
  renderHudPanel(body, part) {
    const H = this.hud, ch = (re) => { this.touchHud(); if (re) this.renderSide(); };
    if (part) {
      const p = HUD_PARTS[part], off = H.off[part] || [0, 0];
      body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, p.icon), h('b', {}, p.label), h('label', { class: 'ins-vis' }, chk(H.show[part] !== false, (v) => { H.show[part] = v; ch(true); }))));
      const g = [];
      if (p.move) g.push(
        cell('Desplazar', h('div', { class: 'vec' }, h('span', { class: 'axis a0' }, 'X'), num(off[0], (v) => { H.off[part] = [v, off[1]]; ch(true); }, 2), h('span', { class: 'axis a1' }, 'Y'), num(off[1], (v) => { H.off[part] = [off[0], v]; ch(true); }, 2)), h('span', { class: 'val' }, 'px')),
        cell('Tamaño', ...range(H.size[part] ?? 1, 0.4, 2.5, 0.05, (v, fin) => { H.size[part] = v; this.touchHud(fin); })),
        bar(btn('Restablecer', () => { delete H.off[part]; delete H.size[part]; ch(true); })));
      if (part === 'mira') g.push(cell('Estilo', select(Object.entries(CROSSHAIRS).map(([k, l]) => ({ value: k, label: l })), H.mira, (v) => { H.mira = v; ch(); })), cell('Color', color(H.miraColor, (v) => { H.miraColor = v; ch(); })));
      if (part === 'guantes') g.push(...this.handsCells());
      if (part === 'controles') g.push(bar(btn('🎮 Editar joystick y botones…', () => this.select('hud:ctl'), 'blue')),cell('Opacidad', ...range(H.controls, 0.1, 1, 0.05, (v, fin) => { H.controls = v; this.touchHud(fin); })));
      g.push(footer(p.move ? 'También puedes arrastrar este panel directamente en la vista previa del lienzo. Las posiciones están en píxeles de pantalla.' : 'Esta parte se puede mostrar u ocultar.'));
      body.append(group('🕶 ' + p.label, ...g), group('', bar(btn('◀ HUD completo', () => this.select('hud')))));
      return;
    }
    body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, '🕶'), h('b', {}, 'HUD del jugador (lentes)')));
    body.append(group('👁 Partes visibles', ...Object.entries(HUD_PARTS).map(([k, p]) => cell(`${p.icon} ${p.label}`, chk(H.show[k] !== false, (v) => { H.show[k] = v; ch(true); }), btn('›', () => this.select('hud:' + k), 'mini')))));
    body.append(group('🎨 Aspecto',
      cell('Texto', color(H.color, (v) => { H.color = v; ch(); })),
      cell('Brillo y bordes', color(H.glow, (v) => { H.glow = v; ch(); })),
      cell('Barra de salud', color(H.bar, (v) => { H.bar = v; ch(); })),
      cell('Escala', ...range(H.scale, 0.5, 2, 0.05, (v, fin) => { H.scale = v; this.touchHud(fin); })),
      cell('Opacidad', ...range(H.opacity, 0.1, 1, 0.05, (v, fin) => { H.opacity = v; this.touchHud(fin); })),
      cell('Inclinación 3D', ...range(H.tilt, 0, 2, 0.05, (v, fin) => { H.tilt = v; this.touchHud(fin); })),
      cell('Mira', select(Object.entries(CROSSHAIRS).map(([k, l]) => ({ value: k, label: l })), H.mira, (v) => { H.mira = v; ch(); }), color(H.miraColor, (v) => { H.miraColor = v; ch(); })),
      cell('Botones táctiles', ...range(H.controls, 0.1, 1, 0.05, (v, fin) => { H.controls = v; this.touchHud(fin); }))));
    body.append(group('🛠 Herramientas',
      bar(btn('🔁 Convertir en lienzo editable', () => this.addTemplate('hudLentes'), 'blue')),
      footer('Crea una copia del HUD con elementos del lienzo (paneles, textos con {salud}, {arma}, {municion}, barras enlazadas y mira) y oculta los paneles integrados equivalentes. Así puedes cambiar cada letra, fuente, borde o animación.'),
      bar(btn('Aplicar a todas las escenas', () => {
        let n = 0; for (const sc of this.app.scenes) if (sc.id !== this.app.sceneId) { sc.ui = sc.ui || {}; sc.ui.hud = structuredClone(H); n++; }
        this.app.saveLocal(true); this.app.ui.toast(`HUD copiado a ${n} escena(s)`);
      }), btn('Restablecer', () => { if (confirm('¿Volver al HUD original?')) { this.doc.hud = normalizeHud(structuredClone(HUD_DEFAULTS)); this.touchHud(); this.renderSide(); } }))));
    body.append(footer('Toca un panel del HUD en la vista previa para seleccionarlo y arrástralo para moverlo. El botón 🕶 de la barra muestra u oculta la vista previa del HUD.'));
  }
  // ======================= controles táctiles =======================
  ctlTarget(k) { const C = this.ctl; return k === 'joy' ? C.joy : k.startsWith('c:') ? C.custom.find(b => b.id === k.slice(2)) : C.btn[k]; }
  addCtlButton() {
    const C = this.ctl, b = { ...structuredClone(CUSTOM_DEFAULTS), id: uiId(), label: '★', at: [0.6 - C.custom.length * 0.07, 0.8] };
    C.custom.push(b); this.touchHud(); this.select('hud:ctl:c:' + b.id);
    this.app.ui.toast('Botón nuevo: arrástralo a su lugar y elige su acción');
  }
  imgPick(value, set) {
    return [select([{ value: '', label: '— ninguna —' }, ...assets.list('image').map(a => ({ value: a.id, label: a.name }))], value || '', set),
      btn('＋', () => this.importAsset('image/*', (a) => { set(a.id); this.renderSide(); }), 'mini')];
  }
  renderCtlPanel(body, key) {
    const C = this.ctl, ch = (re) => { this.touchHud(); if (re) this.renderSide(); };
    const posCell = (t) => cell('Posición', t.at ? h('div', { class: 'vec' }, h('span', { class: 'axis a0' }, 'X'), num(Math.round(t.at[0] * 1000) / 10, (v) => { t.at = [v / 100, t.at[1]]; ch(); }, 1), h('span', { class: 'axis a1' }, 'Y'), num(Math.round(t.at[1] * 1000) / 10, (v) => { t.at = [t.at[0], v / 100]; ch(); }, 1)) : h('span', { class: 'val' }, 'original · arrástralo para moverlo'), t.at ? h('span', { class: 'val' }, '%') : null);
    if (key === '') {
      body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, '🎮'), h('b', {}, 'Controles táctiles')));
      body.append(group('Controles', cell('🕹 Joystick', chk(C.joy.show, (v) => { C.joy.show = v; ch(true); }), btn('›', () => this.select('hud:ctl:joy'), 'mini')),
        ...Object.entries(CTL_BUTTONS).map(([k, d]) => cell(`${d.icon} ${d.label}`, chk(C.btn[k].show, (v) => { C.btn[k].show = v; ch(true); }), btn('›', () => this.select('hud:ctl:' + k), 'mini'))),
        ...C.custom.map(b => cell(`★ ${b.label}`, chk(b.show, (v) => { b.show = v; ch(true); }), btn('›', () => this.select('hud:ctl:c:' + b.id), 'mini'))),
        bar(btn('＋ Botón nuevo', () => this.addCtlButton(), 'blue'), btn('Restablecer todo', () => { if (confirm('¿Volver a los controles originales? (se borran los botones nuevos)')) { this.hud.ctl = {}; ch(true); } }))),
        group('', cell('Opacidad de todos', ...range(this.hud.controls, 0.1, 1, 0.05, (v, fin) => { this.hud.controls = v; this.touchHud(fin); }))),
        footer('Toca un control en la vista previa del lienzo y arrástralo. Las posiciones se guardan en % de la pantalla, así quedan bien en cualquier celular.'));
      return;
    }
    const t = this.ctlTarget(key); if (!t) return this.select('hud:ctl');
    body.append(h('div', { class: 'ins-head' }, h('span', { class: 'glyph' }, key === 'joy' ? '🕹' : key.startsWith('c:') ? '★' : CTL_BUTTONS[key].icon), h('b', {}, this.ctlName(key)), h('label', { class: 'ins-vis' }, chk(t.show !== false, (v) => { t.show = v; ch(true); }))));
    const g = [];
    if (key === 'joy') {
      g.push(cell('Modo', select([{ value: 'flotante', label: 'Flotante (aparece donde tocas)' }, { value: 'fijo', label: 'Fijo (siempre visible)' }], t.mode, (v) => { t.mode = v; ch(true); })),
        t.mode === 'flotante' ? cell('Zona (ancho)', ...range(t.zone, 0.15, 0.8, 0.01, (v, fin) => { t.zone = v; this.touchHud(fin); }, (v) => Math.round(v * 100) + '%')) : posCell(t),
        cell('Tamaño', num(t.size, (v) => { t.size = Math.max(50, Math.min(260, v)); ch(); }, 5), h('span', { class: 'val' }, 'px')),
        cell('Color', color(t.color, (v) => { t.color = v; ch(); })),
        cell('Imagen del aro', ...this.imgPick(t.img, (v) => { t.img = v; ch(); })),
        cell('Imagen de la perilla', ...this.imgPick(t.knobImg, (v) => { t.knobImg = v; ch(); })),
        footer('Arrastrarlo en la vista previa lo vuelve fijo. En modo flotante aparece donde pones el dedo dentro de la zona marcada.'));
    } else {
      const custom = key.startsWith('c:');
      g.push(posCell(t),
        cell('Tamaño', num(t.size || 0, (v) => { t.size = Math.max(0, Math.min(220, v)); ch(); }, 2), h('span', { class: 'val' }, t.size ? 'px' : '0 = original')),
        cell(custom ? 'Texto / ícono' : 'Ícono', txt(t.label, (v) => { t.label = v; ch(true); }, custom ? '★' : CTL_BUTTONS[key].icon)),
        cell('Color', color(t.color || '#ffffff', (v) => { t.color = v; ch(); }), !custom && t.color ? btn('✕', () => { t.color = ''; ch(true); }, 'mini') : null),
        cell('Imagen (sprite)', ...this.imgPick(t.img, (v) => { t.img = v; ch(); })));
      if (custom) {
        const a = t.action, def = ctlActions()[a.do] || {}, p = (a.p ||= {});
        const param = (k) => k === 'escena' ? select([{ value: '', label: '— siguiente —' }, ...this.app.scenes.map(s => ({ value: s.name, label: s.name }))], p.escena || '', (v) => { p.escena = v; this.app.changed(); })
          : k === 'elemento' ? select([{ value: '', label: '— elige —' }, ...this.doc.elements.map(x => ({ value: x.name, label: x.name }))], p.elemento || '', (v) => { p.elemento = v; this.app.changed(); })
            : k === 'op' ? select(['=', '+', '-'].map(o => ({ value: o, label: o })), p.op || '=', (v) => { p.op = v; this.app.changed(); })
              : k === 'sonido' ? soundSelect(p.sonido, (v) => { p.sonido = v; this.app.changed(); })
                : txt(p[k], (v) => { p[k] = v; this.app.changed(); }, k);
        g.push(cell('Acción', select(Object.entries(ctlActions()).map(([k, x]) => ({ value: k, label: x.label })), a.do, (v) => { t.action = { do: v, p: {} }; ch(true); })),
          ...(def.params || []).map(k => cell(k, param(k))),
          cell('Sonido al tocar', soundSelect(t.sound, (v) => { t.sound = v; this.app.changed(); })),
          bar(btn('Duplicar', () => { const c = { ...structuredClone(t), id: uiId(), at: [Math.min(0.95, (t.at?.[0] || 0.5) + 0.06), t.at?.[1] || 0.8] }; C.custom.push(c); ch(); this.select('hud:ctl:c:' + c.id); }), btn('Eliminar', () => { C.custom = C.custom.filter(b => b !== t); ch(); this.select('hud:ctl'); }, 'red')),
          footer('Las acciones "mantener" (disparar, agacharse) duran mientras el dedo está encima. También puede cargar escenas, mostrar paneles del lienzo, emitir eventos o ejecutar comandos.'));
      } else g.push(bar(btn('Restablecer', () => { C.btn[key] = { show: true, at: null, size: 0, img: '', color: '', label: '' }; ch(true); })));
    }
    body.append(group('🎮 ' + this.ctlName(key), ...g), group('', bar(btn('◀ Controles', () => this.select('hud:ctl')), btn('🕶 HUD', () => this.select('hud')))));
  }
  // sprites de los guantes: una imagen por pose (o una para todas) + plantilla para pintar encima
  handsCells() {
    const H = this.hud.hands, ch = () => { this.app.changed(); this.renderSide(); };
    const thumb = (pose) => {
      const id = H.img[pose] || H.all;
      if (id) { const im = h('img', { alt: '' }); assets.url(id).then(u => { if (u) im.src = u; }); return im; }
      const c = h('canvas', { width: 48, height: 60 }); c.getContext('2d').drawImage(poseCanvas(pose), 0, 0); return c;
    };
    const download = async (pose) => {
      const blob = await new Promise(r => poseCanvas(pose).toBlob(r, 'image/png'));
      const { deliverFile } = await import('./exporter.js'); await deliverFile(blob, `guante_${pose}.png`);
    };
    return [
      cell('Una imagen para todas', ...this.imgPick(H.all, (v) => { H.all = v; ch(); })),
      cell('Tamaño de los guantes', ...range(H.scale || 1, 0.4, 2.5, 0.05, (v, fin) => { H.scale = v; if (fin) this.app.changed(); })),
      ...POSES.map(pose => h('div', { class: 'hand-row' }, thumb(pose), h('div', { class: 'two' }, h('b', {}, POSE_LABELS[pose] || pose), ...this.imgPick(H.img[pose], (v) => { H.img[pose] = v; ch(); })), btn('⬇', () => download(pose), 'mini'))),
      footer('Cada pose se puede reemplazar por tu propio sprite (PNG con fondo transparente). ⬇ descarga el sprite original de 48×60 como plantilla para pintarlo encima. La mano izquierda usa la misma imagen en espejo.'),
    ];
  }
  // elementos repetidos (ej. convertir el HUD varias veces): misma forma, nombre, texto y padre
  duplicates() {
    const memo = new Map(), byId = new Map(this.doc.elements.map(e => [e.id, e]));
    const sig = (e) => { if (memo.has(e.id)) return memo.get(e.id); const s = JSON.stringify([e.type, e.name, e.pos, e.size, e.anchor, e.text?.value || '', e.parent ? sig(byId.get(e.parent) || {}) : '']); memo.set(e.id, s); return s; };
    const seen = new Set(), dup = new Set();
    for (const e of this.doc.elements) { const s = sig(e); if (seen.has(s)) dup.add(e.id); else seen.add(s); }
    return [...dup].filter(id => !dup.has(byId.get(id).parent));
  }
  removeDuplicates() {
    const list = this.duplicates(); if (!list.length) return this.app.ui.toast('No hay elementos duplicados');
    const kill = new Set(list.flatMap(id => [id, ...descendants(this.doc, id).map(d => d.id)]));
    this.doc.elements = this.doc.elements.filter(e => !kill.has(e.id));
    if (kill.has(this.sel)) this.sel = null;
    this.canvas.setDoc(this.doc); this.app.changed(); this.renderSide(); this.drawSel();
    this.app.ui.toast(`Se quitaron ${kill.size} elementos duplicados`);
  }
  importAsset(accept, done) {
    const inp = h('input', { type: 'file', accept, style: 'display:none' });
    inp.onchange = async () => {
      const f = inp.files[0]; inp.remove(); if (!f) return;
      try { const a = await assets.add(f, 'UI'); done(a); this.app.ui.toast('Importado: ' + f.name); } catch (e) { this.app.ui.toast('Error: ' + e.message, 3000); }
    };
    document.body.append(inp); inp.click();
  }
}
