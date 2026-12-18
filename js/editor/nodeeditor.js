// Editor de nodos de material (v3.5, espacio Material): bloques que se unen arrastrando desde una salida
// (derecha del bloque) hasta una entrada (izquierda). El resultado se hornea en los mapas del material
// y se ve al instante en la vista 3D (modo de vista Material).
import * as THREE from 'three';
import { h } from './dom.js';
import { assets } from '../core/assets.js';
import { getProcTexture, PROC_TEXTURES } from '../core/textures.js';
import * as MAT from '../core/materials.js';
import { NODE_TYPES, NODE_CATS, defOf, newGraph, addNode, bake, previewNode, imageKeys, rgb2hex } from '../core/matnodes.js';

const KEYS = { color: 'map', metal: 'metalMap', rough: 'roughMap', emissive: 'emissiveMap', normal: 'normalMap' };
const SOCK = { c: '#e8c547', f: '#a0a0a0' };

export class NodeEditor {
  constructor(app) {
    this.app = app; this.isOpen = false; this.matId = null; this.view = { x: 20, y: 20, z: 1 }; this.sel = null; this.images = new Map(); this.live = {};
    this.matSel = h('select', { 'aria-label': 'Material', onchange: (e) => this.load(e.target.value) });
    this.useChk = h('input', { type: 'checkbox', onchange: (e) => this.setUse(e.target.checked) });
    this.status = h('span', { class: 'ne-st' });
    this.bar = h('div', { class: 'ne-bar' }, h('b', {}, 'Nodos'), this.matSel, h('label', { class: 'tp-chk' }, this.useChk, 'Usar nodos'),
      this.addBtn = h('button', { title: 'Agregar un nodo', onclick: () => this.addMenu(this.addBtn) }, '＋ Nodo'),
      h('button', { title: 'Borrar el nodo elegido (Supr)', 'aria-label': 'Borrar nodo', onclick: () => this.delSel() }, '🗑'),
      h('button', { title: 'Encuadrar (F)', 'aria-label': 'Encuadrar', onclick: () => this.fit() }, '⤢'), this.status);
    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.links.setAttribute('class', 'ne-links');
    this.world = h('div', { class: 'ne-world' }); this.world.append(this.links);
    this.viewEl = h('div', { class: 'ne-view' }, this.world);
    this.hint = h('div', { class: 'ne-hint' });
    this.el = h('section', { id: 'nodeed', class: 'hidden', 'aria-label': 'Editor de nodos de material' }, this.bar, h('div', { class: 'ne-main' }, this.viewEl, this.hint));
    document.getElementById('editor-ui').append(this.el);
    this.bind();
  }
  // ---------------- abrir y cargar ----------------
  ent() { return this.app.objects.get(this.app.selected)?.userData.entity || null; }
  open() {
    this.isOpen = true; this.el.classList.remove('hidden'); document.body.classList.add('ne-on');
    const d = this.ent();
    if (!d || !Array.isArray(d.mats) || !d.mats.length) { this.empty('Elige una malla o un objeto con material. Las mallas siempre tienen uno; en las figuras pulsa "Usar un material".'); return; }
    const slot = this.app.ui._matSlot?.[d.id] ?? 0;
    this.load(d.mats[Math.min(slot, d.mats.length - 1)]);
  }
  // se esconde al tiro y hornea después: si se esperaba al horneado, un cambio de
  // espacio a mitad de camino dejaba el editor de nodos visible sobre la escena
  async close() { if (!this.isOpen) return; this.isOpen = false; this.el.classList.add('hidden'); document.body.classList.remove('ne-on'); await this.commit(); }
  empty(msg) { this.matId = null; this.g = null; this.world.querySelectorAll('.ne-node').forEach(n => n.remove()); this.links.replaceChildren(); this.hint.textContent = msg; this.hint.classList.remove('hidden'); this.matSel.replaceChildren(); }
  async load(id) {
    if (this.matId && this.matId !== id) await this.commit();
    const m = MAT.getMat(id); if (!m) return;
    this.matId = id; const d = this.ent();
    this.matSel.replaceChildren(...(d?.mats || [id]).map((x, i) => h('option', { value: x, selected: x === id || null }, `${i + 1}. ${MAT.getMat(x)?.name || '—'}`)));
    this.useChk.checked = !!m.nodes?.on;
    if (!m.nodes) { this.g = null; this.render(); this.hint.textContent = 'Activa "Usar nodos" para armar este material con bloques: texturas de ruido, ladrillos, cuadros, imágenes, mezclas y rampas de color.'; this.hint.classList.remove('hidden'); return; }
    this.g = m.nodes; this.hint.classList.add('hidden');
    await this.loadImages(); this.render(); this.fit(); this.schedule(0);
  }
  setUse(on) {
    const m = MAT.getMat(this.matId); if (!m) return;
    if (on) {
      if (!m.nodes) { m.nodes = newGraph(m); m.nodes.prev = { map: m.map, metalMap: m.metalMap, roughMap: m.roughMap, emissiveMap: m.emissiveMap, normalMap: m.normalMap, color: m.color, metal: m.metal, rough: m.rough, emissive: m.emissive, emissiveStrength: m.emissiveStrength }; }
      m.nodes.on = true; this.load(this.matId);
    } else if (m.nodes) {
      m.nodes.on = false; this.clearLive();
      if (m.nodes.prev) MAT.updateMat(this.matId, { ...m.nodes.prev }, this.app);
      this.g = null; this.render(); this.hint.textContent = 'Nodos apagados: el material volvió a sus valores y mapas anteriores. El grafo queda guardado.'; this.hint.classList.remove('hidden');
    }
    this.app.changed(); this.app.ui.renderInspector(true);
  }
  async loadImages() {
    for (const key of imageKeys(this.g)) {
      if (this.images.has(key)) continue;
      let img = null;
      try {
        if (key.startsWith('img:')) img = await new Promise(async (ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = await assets.url(key.slice(4)); });
        else img = getProcTexture(key)?.image;
      } catch { img = null; }
      if (!img) continue;
      const S = Math.min(1024, Math.max(64, img.width || 256)), c = document.createElement('canvas'); c.width = c.height = S;
      const x = c.getContext('2d'); x.imageSmoothingEnabled = (img.width || 0) > 128; x.drawImage(img, 0, 0, S, S);
      this.images.set(key, { w: S, h: S, data: x.getImageData(0, 0, S, S).data });
    }
  }
  // ---------------- dibujar el grafo ----------------
  render() {
    this.world.querySelectorAll('.ne-node').forEach(n => n.remove());
    this.nodeEls = new Map();
    if (!this.g) { this.links.replaceChildren(); return; }
    for (const n of this.g.nodes) { const el = this.nodeEl(n); this.world.append(el); this.nodeEls.set(n.id, el); }
    this.applyView(); requestAnimationFrame(() => this.drawLinks());
  }
  linkedIn(n, name) { return this.g.links.some(l => l.t[0] === n.id && l.t[1] === name); }
  nodeEl(n) {
    const d = defOf(n), ch = () => this.changed(n);
    const head = h('div', { class: 'ne-head', style: `background:${d.color}` }, d.label);
    const rows = [];
    for (const [name, t] of d.outs) rows.push(h('div', { class: 'ne-row out' }, h('span', {}, name), h('i', { class: 'ne-sock', 'data-io': 'out', 'data-node': n.id, 'data-name': name, style: `background:${SOCK[t]}` })));
    for (const [k, label, kind, dv] of d.opts) {
      let ctl;
      if (kind === 'num') ctl = h('input', { type: 'number', step: 0.1, value: n.p[k] ?? dv, onchange: (e) => { n.p[k] = +e.target.value; ch(); } });
      else if (kind === 'color') ctl = h('input', { type: 'color', value: n.p[k] ?? dv, oninput: (e) => { n.p[k] = e.target.value; ch(); } });
      else if (kind === 'image') ctl = this.imagePicker(n, k);
      else if (kind === 'ramp') ctl = this.rampEditor(n, k);
      else ctl = h('select', { onchange: (e) => { n.p[k] = e.target.value; ch(); } }, ...kind.map(o => h('option', { value: o, selected: (n.p[k] ?? dv) === o || null }, o)));
      rows.push(h('div', { class: 'ne-row opt' }, h('span', {}, label), ctl));
    }
    for (const [name, t, dv] of d.ins) {
      const linked = this.linkedIn(n, name);
      let ctl = null;
      if (!linked) ctl = t === 'c' ? h('input', { type: 'color', value: n.p[name] ?? dv, oninput: (e) => { n.p[name] = e.target.value; ch(); } })
        : h('input', { type: 'number', step: 0.05, value: +(n.p[name] ?? dv), onchange: (e) => { n.p[name] = +e.target.value; ch(); } });
      rows.push(h('div', { class: 'ne-row in' + (linked ? ' linked' : '') }, h('i', { class: 'ne-sock', 'data-io': 'in', 'data-node': n.id, 'data-name': name, style: `background:${SOCK[t]}` }), h('span', {}, name), ctl));
    }
    const el = h('div', { class: 'ne-node' + (n.id === this.sel ? ' sel' : '') + (n.type === 'bsdf' ? ' ne-out' : ''), 'data-id': n.id, style: `left:${n.x}px;top:${n.y}px` }, head, ...rows);
    if (d.preview && this.g) { try { const pv = previewNode(this.g, this.images, n, 64); if (pv) { pv.className = 'ne-prev'; el.append(pv); } } catch { /* */ } }
    return el;
  }
  imagePicker(n, k) {
    const imgs = assets.list('image').filter(a => !/capas de pintura/i.test(a.folder || ''));
    const s = h('select', { onchange: async (e) => { n.p[k] = e.target.value; await this.loadImages(); this.changed(n, true); } },
      h('option', { value: '' }, '— elegir —'), h('optgroup', { label: 'Procedurales' }, ...PROC_TEXTURES.map(t => h('option', { value: t, selected: n.p[k] === t || null }, t))),
      imgs.length ? h('optgroup', { label: 'Imágenes y pintadas' }, ...imgs.map(a => h('option', { value: 'img:' + a.id, selected: n.p[k] === 'img:' + a.id || null }, a.name))) : null);
    return s;
  }
  rampEditor(n, k) {
    const st = n.p[k] || (n.p[k] = [[0, '#000000'], [1, '#ffffff']]);
    const wrap = h('div', { class: 'ne-ramp' });
    const grad = () => 'linear-gradient(90deg,' + [...st].sort((a, b) => a[0] - b[0]).map(([q, c]) => `${c} ${Math.round(q * 100)}%`).join(',') + ')';
    const bar = h('div', { class: 'ne-rampbar', style: `background:${grad()}` });
    wrap.append(bar, ...st.map((s, i) => h('div', { class: 'ne-stop' },
      h('input', { type: 'color', value: s[1], oninput: (e) => { s[1] = e.target.value; bar.style.background = grad(); this.changed(n); } }),
      h('input', { type: 'number', min: 0, max: 1, step: 0.05, value: s[0], onchange: (e) => { s[0] = Math.max(0, Math.min(1, +e.target.value)); bar.style.background = grad(); this.changed(n); } }),
      st.length > 2 ? h('button', { 'aria-label': 'Quitar color', onclick: () => { st.splice(i, 1); this.changed(n, true); } }, '✕') : null)),
      st.length < 6 ? h('button', { class: 'ne-add', onclick: () => { st.push([0.5, '#808080']); this.changed(n, true); } }, '＋ color') : null);
    return wrap;
  }
  sockPos(nodeId, io, name) {
    const el = this.nodeEls?.get(nodeId)?.querySelector(`.ne-sock[data-io="${io}"][data-name="${CSS.escape(name)}"]`); if (!el) return null;
    const r = el.getBoundingClientRect(); return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  wire(a, b, col, cls = '') {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
    p.setAttribute('d', `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`); p.setAttribute('stroke', col); p.setAttribute('stroke-width', '2.5'); p.setAttribute('fill', 'none'); if (cls) p.setAttribute('class', cls);
    return p;
  }
  drawLinks(temp) {
    if (!this.g) return;
    const paths = [];
    for (const l of this.g.links) {
      const a = this.sockPos(l.f[0], 'out', l.f[1]), b = this.sockPos(l.t[0], 'in', l.t[1]); if (!a || !b) continue;
      const src = this.g.nodes.find(q => q.id === l.f[0]), t = defOf(src)?.outs.find(o => o[0] === l.f[1])?.[1] || 'f';
      paths.push(this.wire(a, b, SOCK[t]));
    }
    if (temp) paths.push(this.wire(temp[0], temp[1], '#66ddff', 'tmp'));
    this.links.replaceChildren(...paths);
  }
  applyView() { this.world.style.transform = `translate(${this.view.x}px,${this.view.y}px) scale(${this.view.z})`; }
  fit() {
    if (!this.g?.nodes.length) return;
    const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1, W = r.width / z0, H = r.height / z0;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of this.g.nodes) { const el = this.nodeEls?.get(n.id); x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + (el?.offsetWidth || 180)); y1 = Math.max(y1, n.y + (el?.offsetHeight || 160)); }
    const z = Math.max(0.3, Math.min(1.2, Math.min(W / (x1 - x0 + 60), H / (y1 - y0 + 60))));
    this.view = { z, x: (W - (x1 - x0) * z) / 2 - x0 * z, y: (H - (y1 - y0) * z) / 2 - y0 * z }; this.applyView();
  }
  toWorld(cx, cy) { const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1; return [((cx - r.left) / z0 - this.view.x) / this.view.z, ((cy - r.top) / z0 - this.view.y) / this.view.z]; }
  // ---------------- editar ----------------
  addMenu(anchor) {
    if (!this.g) return this.app.ui.toast('Activa "Usar nodos" primero');
    const r = this.viewEl.getBoundingClientRect(), [wx, wy] = this.toWorld(r.left + r.width * 0.35, r.top + r.height * 0.3);
    const items = [];
    for (const cat of NODE_CATS) { items.push({ label: `— ${cat} —`, disabled: true, fn() { } }); for (const [k, d] of Object.entries(NODE_TYPES)) if (d.cat === cat) items.push({ label: d.label, fn: async () => { const n = addNode(this.g, k, wx, wy); this.sel = n.id; await this.loadImages(); this.render(); this.changed(n); } }); }
    this.app.ui.openMenu('nodos', anchor, items);
  }
  delSel() {
    if (!this.g || !this.sel) return this.app.ui.toast('Toca un nodo para elegirlo');
    if (this.sel === 'out') return this.app.ui.toast('El BSDF principal es la salida: no se borra');
    this.g.nodes = this.g.nodes.filter(n => n.id !== this.sel); this.g.links = this.g.links.filter(l => l.f[0] !== this.sel && l.t[0] !== this.sel);
    this.sel = null; this.render(); this.schedule();
  }
  link(from, to) {
    if (from[0] === to[0]) return;
    // sin ciclos: la salida no puede depender de la entrada
    const deps = (id, seen = new Set()) => { if (seen.has(id)) return seen; seen.add(id); for (const l of this.g.links) if (l.t[0] === id) deps(l.f[0], seen); return seen; };
    if (deps(from[0]).has(to[0])) return this.app.ui.toast('Esa unión haría un círculo');
    this.g.links = this.g.links.filter(l => !(l.t[0] === to[0] && l.t[1] === to[1]));
    this.g.links.push({ f: from, t: to }); this.render(); this.schedule();
  }
  /** un valor cambió: el BSDF sin conectar actualiza el material al instante; el resto se hornea */
  changed(n, rerender = false) {
    if (n?.type === 'bsdf') this.syncScalars();
    if (rerender) this.render(); else this.refreshPreviews(n);
    this.schedule();
  }
  refreshPreviews() {
    clearTimeout(this._pv); this._pv = setTimeout(() => {
      for (const n of this.g?.nodes || []) { if (!defOf(n).preview) continue; const el = this.nodeEls?.get(n.id); const old = el?.querySelector('.ne-prev'); try { const pv = previewNode(this.g, this.images, n, 64); if (pv && el) { pv.className = 'ne-prev'; old ? old.replaceWith(pv) : el.append(pv); } } catch { /* */ } }
    }, 120);
  }
  syncScalars() {
    const m = MAT.getMat(this.matId), b = this.g?.nodes.find(n => n.type === 'bsdf'); if (!m || !b) return;
    const L = (nm) => this.linkedIn(b, nm), p = b.p, patch = {};
    patch.color = L('Color base') ? '#ffffff' : p['Color base']; patch.metal = L('Metálico') ? 1 : +p['Metálico']; patch.rough = L('Rugosidad') ? 1 : +p['Rugosidad'];
    patch.spec = +p['Especular']; patch.emissive = L('Emisión') ? '#ffffff' : p['Emisión']; patch.emissiveStrength = +p['Fuerza de emisión'];
    patch.opacity = L('Alfa') ? 1 : +p['Alfa'];
    if (L('Alfa') && m.blend === 'opaco') patch.blend = 'recorte';
    MAT.updateMat(this.matId, patch, this.app);
  }
  schedule(ms = 220) { clearTimeout(this._bk); this._bk = setTimeout(() => this.preview(), ms); clearTimeout(this._cm); this._cm = setTimeout(() => this.commit(), 2500); this.status.textContent = '● sin guardar'; }
  /** horneado rápido (256 px) para ver el cambio en 3D */
  preview() {
    if (!this.g?.on || !this.matId) return;
    const t0 = performance.now(), res = Math.min(256, this.g.res || 512);
    const r = bake(this.g, this.images, res); if (!r) return;
    this.syncScalars();
    for (const ch of ['color', 'metal', 'rough', 'emissive', 'normal']) {
      const cv = r.maps[ch];
      if (!cv) { if (this.live[ch]) { MAT.setLiveMap(this.matId, ch, null); delete this.live[ch]; } continue; }
      let t = this.live[ch];
      if (!t || t.image.width !== cv.width) { t = new THREE.CanvasTexture(cv); t.colorSpace = ch === 'color' || ch === 'emissive' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; this.live[ch] = t; }
      else { t.image.getContext('2d').drawImage(cv, 0, 0); }
      t.needsUpdate = true; MAT.setLiveMap(this.matId, ch, t);
    }
    // mapas que ya no se usan: el material no debe seguir con los del horneado anterior
    const m = MAT.getMat(this.matId), unused = {};
    for (const [ch, key] of Object.entries(KEYS)) if (!r.maps[ch] && m[key] && m.nodes?.baked?.[ch] && m[key] === 'img:' + m.nodes.baked[ch]) unused[key] = '';
    if (Object.keys(unused).length) MAT.updateMat(this.matId, unused, this.app);
    this.status.textContent = `${Math.round(performance.now() - t0)} ms`;
  }
  clearLive() { for (const ch of Object.keys(this.live)) MAT.setLiveMap(this.matId, ch, null); this.live = {}; }
  /** horneado final: guarda las imágenes en Recursos › Texturas de nodos y las conecta al material */
  async commit() {
    clearTimeout(this._cm);
    const m = MAT.getMat(this.matId), g = m?.nodes; if (!g?.on) return;
    this.status.textContent = 'horneando…';
    const r = bake(g, this.images, g.res || 512); if (!r) return;
    g.baked = g.baked || {}; const patch = {};
    const safe = (s) => s.replace(/[^\wÀ-ſ -]/g, '').trim() || 'material';
    for (const [ch, key] of Object.entries(KEYS)) {
      const cv = r.maps[ch];
      if (!cv) { if (g.baked[ch] && m[key] === 'img:' + g.baked[ch]) patch[key] = ''; continue; }
      const blob = await new Promise(ok => cv.toBlob(ok, 'image/png')); if (!blob) continue;
      const name = `${safe(m.name)}_nodos_${ch}.png`, old = g.baked[ch] && assets.get(g.baked[ch]);
      const id = old ? (await assets.put({ ...old, name, size: blob.size, type: 'image/png' }, await blob.arrayBuffer()), old.id) : (await assets.add(new File([blob], name, { type: 'image/png' }), 'Texturas de nodos')).id;
      g.baked[ch] = id; MAT.forgetTexture('img:' + id); patch[key] = 'img:' + id;
    }
    this.syncScalars();
    MAT.updateMat(this.matId, patch, this.app);
    this.clearLive();
    this.app.changed(); this.status.textContent = '✓ guardado';
  }
  // ---------------- entrada ----------------
  bind() {
    const ptrs = new Map(); let act = null;
    const z0 = () => parseFloat(document.documentElement.style.zoom) || 1;
    this.viewEl.addEventListener('pointerdown', (e) => {
      if (!this.g) return;
      if (e.target.closest('input,select,button')) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.viewEl.setPointerCapture(e.pointerId); } catch { /* */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; act = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, v: { ...this.view } }; return; }
      const sock = e.target.closest('.ne-sock'), node = e.target.closest('.ne-node');
      if (sock) {
        e.preventDefault();
        const id = sock.dataset.node, name = sock.dataset.name;
        if (sock.dataset.io === 'out') act = { link: true, from: [id, name], start: this.sockPos(id, 'out', name) };
        else { const l = this.g.links.find(q => q.t[0] === id && q.t[1] === name); if (l) { this.g.links = this.g.links.filter(q => q !== l); this.render(); act = { link: true, from: l.f, start: this.sockPos(l.f[0], 'out', l.f[1]), wasLinked: true }; this.schedule(); } }
        return;
      }
      if (node && e.target.closest('.ne-head')) { const n = this.g.nodes.find(q => q.id === node.dataset.id); this.select(n.id); act = { move: n, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y }; return; }
      if (node) { this.select(node.dataset.id); return; }
      this.select(null); act = { pan: true, x: e.clientX, y: e.clientY, v: { ...this.view } };
    });
    this.viewEl.addEventListener('pointermove', (e) => {
      const P = ptrs.get(e.pointerId); if (P) { P.x = e.clientX; P.y = e.clientY; }
      if (!act) return;
      if (act.pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = this.viewEl.getBoundingClientRect(), z = Math.max(0.25, Math.min(2.5, act.v.z * d / Math.max(1, act.d)));
        const lx = (act.cx - r.left) / z0(), ly = (act.cy - r.top) / z0(), wx = (lx - act.v.x) / act.v.z, wy = (ly - act.v.y) / act.v.z;
        this.view = { z, x: ((a.x + b.x) / 2 - r.left) / z0() - wx * z, y: ((a.y + b.y) / 2 - r.top) / z0() - wy * z }; this.applyView(); return;
      }
      if (act.pan) { this.view.x = act.v.x + (e.clientX - act.x) / z0(); this.view.y = act.v.y + (e.clientY - act.y) / z0(); this.applyView(); return; }
      if (act.move) { const k = z0() * this.view.z; act.move.x = Math.round(act.nx + (e.clientX - act.x) / k); act.move.y = Math.round(act.ny + (e.clientY - act.y) / k); const el = this.nodeEls.get(act.move.id); el.style.left = act.move.x + 'px'; el.style.top = act.move.y + 'px'; this.drawLinks(); return; }
      if (act.link) this.drawLinks([act.start, this.toWorld(e.clientX, e.clientY)]);
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (act?.link) {
        const el = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ne-sock[data-io="in"]');
        if (el) this.link(act.from, [el.dataset.node, el.dataset.name]);
        else { const node = document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.ne-node');   // soltar sobre un bloque: primera entrada libre
          const n = node && this.g.nodes.find(q => q.id === node.dataset.id), free = n && defOf(n).ins.find(i => !this.linkedIn(n, i[0]));
          if (free) this.link(act.from, [n.id, free[0]]); else this.drawLinks(); }
      }
      if (act?.move) this.app.changed();
      if (!ptrs.size || act?.pinch) act = null;
    };
    this.viewEl.addEventListener('pointerup', up); this.viewEl.addEventListener('pointercancel', up);
    this.viewEl.addEventListener('wheel', (e) => {
      if (!this.g || e.target.closest('select')) return; e.preventDefault();
      const r = this.viewEl.getBoundingClientRect(), lx = (e.clientX - r.left) / z0(), ly = (e.clientY - r.top) / z0(), wx = (lx - this.view.x) / this.view.z, wy = (ly - this.view.y) / this.view.z;
      const z = Math.max(0.25, Math.min(2.5, this.view.z * Math.exp(-e.deltaY * 0.0015))); this.view = { z, x: lx - wx * z, y: ly - wy * z }; this.applyView();
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (!this.isOpen || !this.hover || e.target.closest?.('input,textarea,select')) return;
      if (e.key === 'Delete' || e.key === 'x' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); this.delSel(); }
      if (e.key === 'f' || e.key === 'F') { e.preventDefault(); e.stopImmediatePropagation(); this.fit(); }
      if (e.key === 'a' && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); this.addMenu(this.addBtn); }
    }, true);
    this.el.addEventListener('pointerenter', () => { this.hover = true; }); this.el.addEventListener('pointerleave', () => { this.hover = false; });
  }
  select(id) { this.sel = id; this.nodeEls?.forEach((el, k) => el.classList.toggle('sel', k === id)); }
}
export { rgb2hex };
