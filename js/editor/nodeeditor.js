// Editor de nodos de material (v3.5, espacio Material): bloques que se unen arrastrando desde una salida
// (derecha del bloque) hasta una entrada (izquierda). El resultado se hornea en los mapas del material
// y se ve al instante en la vista 3D (modo de vista Material).
import * as THREE from 'three';
import { h } from './dom.js';
import { assets } from '../core/assets.js';
import { getProcTexture, PROC_TEXTURES } from '../core/textures.js';
import * as MAT from '../core/materials.js';
import { NODE_TYPES, NODE_CATS, defOf, newGraph, addNode, nodeId, previewNode, imageKeys, rgb2hex, migrar, ponerLineal, aLienzo, bsdfDirecto } from '../core/matnodes.js';
import * as MB from '../core/matbake.js';

const SOCK = { c: '#e8c547', f: '#a0a0a0', s: '#5fd35f' };
const sinTildes = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// el material suelta la imagen anterior un momento después (carga sus mapas aparte): si se destruye antes, three la vuelve a subir
const soltarLuego = (t) => { if (t) setTimeout(() => t.dispose(), 1500); };

export class NodeEditor {
  constructor(app) {
    this.app = app; this.isOpen = false; this.matId = null; this.view = { x: 20, y: 20, z: 1 }; this.sel = null; this.images = MB.imagenes; this.live = {};   // imágenes compartidas con el editor de texturas
    this.matSel = h('select', { 'aria-label': 'Material', onchange: (e) => this.load(e.target.value) });
    this.useChk = h('input', { type: 'checkbox', onchange: (e) => this.setUse(e.target.checked) });
    this.status = h('span', { class: 'ne-st' });
    this.bar = h('div', { class: 'ne-bar' }, h('b', {}, 'Nodos'), this.matSel, h('label', { class: 'tp-chk' }, this.useChk, 'Usar nodos'),
      this.addBtn = h('button', { title: 'Agregar un nodo', onclick: () => this.addMenu(this.addBtn) }, '＋ Nodo'),
      this.verBtn = h('button', { title: 'Ver el nodo elegido sobre el objeto (V)', 'aria-label': 'Ver nodo', 'aria-pressed': 'false', onclick: () => this.verNodo() }, '👁 Ver'),
      this.mudoBtn = h('button', { title: 'Silenciar el nodo elegido (M): se salta sin borrarlo', 'aria-label': 'Silenciar nodo', onclick: () => this.silenciar() }, '🔇'),
      h('button', { title: 'Duplicar el nodo elegido (Mayús+D)', 'aria-label': 'Duplicar nodo', onclick: () => this.duplicar() }, '⧉'),
      h('button', { title: 'Borrar el nodo elegido (Supr)', 'aria-label': 'Borrar nodo', onclick: () => this.delSel() }, '🗑'),
      h('button', { title: 'Encuadrar (F)', 'aria-label': 'Encuadrar', onclick: () => this.fit() }, '⤢'),
      this.linBtn = h('button', { class: 'hidden', title: 'Este grafo es de una versión anterior y mezcla los colores de otra forma. Al activarlo, las mezclas y rampas se calculan como en Blender y pueden verse más claras.', onclick: () => this.pasarLineal() }, 'Usar color como Blender'), this.status);
    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.links.setAttribute('class', 'ne-links');
    this.world = h('div', { class: 'ne-world' }); this.world.append(this.links);
    this.viewEl = h('div', { class: 'ne-view' }, this.world);
    this.hint = h('div', { class: 'ne-hint' }); this.buscador = h('div', { class: 'ne-busca hidden', role: 'dialog', 'aria-label': 'Agregar un nodo' });
    this.el = h('section', { id: 'nodeed', class: 'hidden', 'aria-label': 'Editor de nodos de material' }, this.bar, h('div', { class: 'ne-main' }, this.viewEl, this.hint, this.buscador));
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
  async close() { if (!this.isOpen) return; this.isOpen = false; this.cerrarBuscador(); this.quitarVisor(); this.el.classList.add('hidden'); document.body.classList.remove('ne-on'); await this.commit(); }
  empty(msg) { this.quitarVisor(); this.matId = null; this.g = null; this.world.querySelectorAll('.ne-node').forEach(n => n.remove()); this.links.replaceChildren(); this.hint.textContent = msg; this.hint.classList.remove('hidden'); this.matSel.replaceChildren(); }
  async load(id) {
    this.quitarVisor();
    if (this.matId && this.matId !== id) await this.commit();
    const m = MAT.getMat(id); if (!m) return;
    this.matId = id; const d = this.ent();
    this.matSel.replaceChildren(...(d?.mats || [id]).map((x, i) => h('option', { value: x, selected: x === id || null }, `${i + 1}. ${MAT.getMat(x)?.name || '—'}`)));
    this.useChk.checked = !!m.nodes?.on;
    if (!m.nodes) { this.g = null; this.render(); this.hint.textContent = 'Activa "Usar nodos" para armar este material con bloques: texturas de ruido, ladrillos, cuadros, imágenes, mezclas y rampas de color.'; this.hint.classList.remove('hidden'); return; }
    this.g = m.nodes; this.sel = null; this.hint.classList.add('hidden');
    if (m.nodes.on) migrar(m.nodes, m);   // grafo de antes de la v3.29: se le agrega el nodo de salida
    this.linBtn.classList.toggle('hidden', !!m.nodes.lineal);
    await this.loadImages(); this.render(); this.fit(); this.schedule(0);
  }
  setUse(on) {
    const m = MAT.getMat(this.matId); if (!m) return;
    if (on) {
      if (!m.nodes) { m.nodes = newGraph(m); m.nodes.prev = { map: m.map, metalMap: m.metalMap, roughMap: m.roughMap, emissiveMap: m.emissiveMap, normalMap: m.normalMap, color: m.color, metal: m.metal, rough: m.rough, emissive: m.emissive, emissiveStrength: m.emissiveStrength, spec: m.spec, opacity: m.opacity, blend: m.blend, ior: m.ior, transmission: m.transmission, thickness: m.thickness, clearcoat: m.clearcoat, clearcoatRough: m.clearcoatRough, sheen: m.sheen, sheenColor: m.sheenColor, sheenRough: m.sheenRough }; }
      m.nodes.on = true; this.load(this.matId);
    } else if (m.nodes) {
      this.quitarVisor(); m.nodes.on = false; clearTimeout(this._bk); clearTimeout(this._cm); this._tokPv = 0; this.clearLive(); delete m.nodes.autoBlend;
      if (m.nodes.prev) MAT.updateMat(this.matId, { datosMap: '', transMap: '', capaMap: '', ...m.nodes.prev }, this.app);
      this.g = null; this.render(); this.hint.textContent = 'Nodos apagados: el material volvió a sus valores y mapas anteriores. El grafo queda guardado.'; this.hint.classList.remove('hidden');
    }
    this.app.changed(); this.app.ui.renderInspector(true);
  }
  async loadImages() { await MB.cargarImagenes(imageKeys(this.g)); }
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
    const head = h('div', { class: 'ne-head', style: `background:${d.color}`, title: d.en || d.label }, n.titulo || d.label, d.en ? h('small', {}, d.en) : null);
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
    const mas = d.ins.some(i => i[3] === 'mas');
    for (const [name, t, dv, sec] of d.ins) {
      const linked = this.linkedIn(n, name);
      if (sec === 'mas' && !n.mas && !linked) continue;   // vidrio, capa y tela: plegadas, salvo las conectadas
      let ctl = null;
      if (!linked && t !== 's') ctl = t === 'c' ? h('input', { type: 'color', value: n.p[name] ?? dv, oninput: (e) => { n.p[name] = e.target.value; ch(); } })
        : h('input', { type: 'number', step: 0.05, value: +(n.p[name] ?? dv), onchange: (e) => { n.p[name] = +e.target.value; ch(); } });
      rows.push(h('div', { class: 'ne-row in' + (linked ? ' linked' : '') }, h('i', { class: 'ne-sock', 'data-io': 'in', 'data-node': n.id, 'data-name': name, style: `background:${SOCK[t]}` }), h('span', {}, name), ctl));
    }
    if (mas) rows.push(h('button', { class: 'ne-add ne-mas', 'aria-expanded': String(!!n.mas), onclick: () => { n.mas = !n.mas; this.render(); this.app.changed(); } }, n.mas ? '▴ Menos' : '▾ Vidrio, capa y tela'));
    const el = h('div', { class: 'ne-node' + (n.mudo ? ' mudo' : '') + (n.id === this.visorId ? ' viendo' : '') + (n.id === this.sel ? ' sel' : '') + (n.type === 'bsdf' || n.type === 'salida' ? ' ne-out' : ''), 'data-id': n.id, style: `left:${n.x}px;top:${n.y}px` }, head, ...rows);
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
  /** buscador de nodos: se escribe el nombre en español o el de Blender. enCable: { from } = al elegir, se une solo */
  addMenu(anchor, en = null, enCable = null) {
    if (!this.g) return this.app.ui.toast('Activa "Usar nodos" primero');
    if (!this.buscador.classList.contains('hidden') && !enCable) return this.cerrarBuscador();
    const r = this.viewEl.getBoundingClientRect(), pos = en || this.toWorld(r.left + r.width * 0.35, r.top + r.height * 0.3);
    const tipo = enCable && this.tipoSalida(enCable), sirve = (d) => !tipo || d.ins.some(i => tipo === 's' ? i[1] === 's' : i[1] !== 's');
    const lista = h('div', { class: 'ne-blista' }), campo = h('input', { type: 'search', placeholder: 'Buscar: mezclar, noise, glass…', 'aria-label': 'Buscar un nodo', autocomplete: 'off', oninput: () => pintar(), onkeydown: (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') this.cerrarBuscador();
      if (e.key === 'Enter') { e.preventDefault(); lista.querySelector('button')?.click(); }
      if (e.key === 'ArrowDown') { e.preventDefault(); lista.querySelector('button')?.focus(); }
    } });
    const elegir = async (k) => {
      this.cerrarBuscador();
      const n = addNode(this.g, k, Math.round(pos[0]), Math.round(pos[1])); this.sel = n.id;
      if (enCable) { const e = defOf(n).ins.find(i => i[1] === tipo) || defOf(n).ins.find(i => (i[1] === 's') === (tipo === 's')); if (e) this.link(enCable, [n.id, e[0]]); }
      await this.loadImages(); this.render(); this.changed(n);
    };
    const pintar = () => {
      const q = sinTildes(campo.value.trim()), hijos = [];
      for (const cat of NODE_CATS) {
        const de = Object.entries(NODE_TYPES).filter(([, d]) => d.cat === cat && sirve(d) && (!q || sinTildes(d.label + ' ' + (d.en || '')).includes(q)));
        if (de.length) hijos.push(h('div', { class: 'ne-bcat' }, cat), ...de.map(([k, d]) => h('button', { onclick: () => elegir(k) }, h('i', { style: `background:${d.color}` }), h('span', {}, d.label), h('small', {}, d.en || ''))));
      }
      lista.replaceChildren(...(hijos.length ? hijos : [h('p', {}, 'No hay un nodo con ese nombre')]));
    };
    lista.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); return this.cerrarBuscador(); }
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return; e.preventDefault(); e.stopPropagation();
      const bs = [...lista.querySelectorAll('button')], i = bs.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1); (i < 0 ? campo : bs[Math.min(i, bs.length - 1)])?.focus();
    });
    pintar();
    this.buscador.replaceChildren(h('div', { class: 'ne-bcab' }, campo, h('button', { 'aria-label': 'Cerrar', onclick: () => this.cerrarBuscador() }, '✕')), lista);
    this.buscador.classList.remove('hidden');
    if (!matchMedia('(pointer:coarse)').matches) campo.focus();   // en el celular no se abre el teclado hasta tocar el campo
  }
  cerrarBuscador() { this.buscador.classList.add('hidden'); this.buscador.replaceChildren(); }
  tipoSalida(from) { const n = this.g.nodes.find(q => q.id === from[0]); return defOf(n)?.outs.find(o => o[0] === from[1])?.[1] || 'f'; }
  tipoEntrada(to) { const n = this.g.nodes.find(q => q.id === to[0]); return defOf(n)?.ins.find(i => i[0] === to[1])?.[1] || 'f'; }
  elegido() { const n = this.g?.nodes.find(q => q.id === this.sel); if (!n) this.app.ui.toast('Toca un nodo para elegirlo'); return n; }
  silenciar() {
    const n = this.elegido(); if (!n) return;
    if (n.type === 'salida') return this.app.ui.toast('La salida del material no se puede silenciar');
    n.mudo = !n.mudo; if (!n.mudo) delete n.mudo; this.render(); this.schedule(); this.app.changed();
  }
  duplicar() {
    const n = this.elegido(); if (!n) return;
    if (n.type === 'salida' || n.type === 'capa' || n.p.pintura) return this.app.ui.toast('Este nodo es único en el material: no se duplica');
    const c = structuredClone(n); c.id = nodeId(); c.x += 40; c.y += 40; this.g.nodes.push(c);
    for (const l of this.g.links.filter(q => q.t[0] === n.id)) this.g.links.push({ f: [...l.f], t: [c.id, l.t[1]] });   // conserva lo que entra
    this.sel = c.id; this.render(); this.schedule(); this.app.changed();
  }
  pasarLineal() {
    if (!this.g) return;
    ponerLineal(this.g); this.linBtn.classList.add('hidden'); this.render(); this.schedule(0); this.app.changed();
    this.app.ui.toast('Este material ya mezcla los colores como Blender');
  }
  // ---------------- visor: la salida de un nodo sobre el objeto ----------------
  verNodo(id = this.sel) {
    if (!this.g) return;
    if (this.visorId && (this.visorId === id || !id)) return this.quitarVisor(true);
    const n = this.g.nodes.find(q => q.id === id); if (!n) return this.app.ui.toast('Toca un nodo para elegirlo');
    if (!defOf(n).outs.length) return this.quitarVisor(true);
    this.visorId = id; this.marcarVisor(); this.pintarVisor();
    if (this.app.shading?.active === 'solido') this.app.ui.toast('Cambia la vista a Material para ver el nodo sobre el objeto');
  }
  marcarVisor() { this.verBtn.classList.toggle('on', !!this.visorId); this.verBtn.setAttribute('aria-pressed', String(!!this.visorId)); this.nodeEls?.forEach((el, k) => el.classList.toggle('viendo', k === this.visorId)); }
  quitarVisor(aviso) {
    if (!this.visorId) return; this.visorId = null; this._tokVis = 0;
    MAT.setVisor(this.matId, null); for (const t of Object.values(this._visTex || {})) soltarLuego(t); this._visTex = null; this.marcarVisor();
    if (aviso) this.app.ui.toast('El objeto vuelve a mostrar el material completo');
  }
  async pintarVisor() {
    const id = this.visorId, mat = this.matId; if (!id) return;
    if (!this.g.nodes.some(n => n.id === id)) return this.quitarVisor();
    const tok = this._tokVis = (this._nTok = (this._nTok || 0) + 1);
    const r = await MB.calcularFuera(this.g, Math.min(256, this.g.res || 512), { ver: id });
    if (tok !== this._tokVis || !r || this.matId !== mat) return;
    const viejas = this._visTex, tex = this._visTex = {}; for (const [k, d] of Object.entries(r.mapas)) tex[k] = this.textura(aLienzo(d, r.R), k);
    MAT.setVisor(mat, { valores: { ...r.valores, blend: r.alfaVaria ? 'recorte' : r.valores.opacity < 1 ? 'mezcla' : 'opaco' }, mapas: tex });
    for (const t of Object.values(viejas || {})) soltarLuego(t);
  }
  textura(cv, ch) { const t = new THREE.CanvasTexture(cv); t.colorSpace = ch === 'color' || ch === 'emissive' ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; }
  delSel() {
    if (!this.g || !this.sel) return this.app.ui.toast('Toca un nodo para elegirlo');
    if (this.g.nodes.find(n => n.id === this.sel)?.type === 'salida') return this.app.ui.toast('La salida del material no se borra');
    this.g.nodes = this.g.nodes.filter(n => n.id !== this.sel); this.g.links = this.g.links.filter(l => l.f[0] !== this.sel && l.t[0] !== this.sel);
    this.sel = null; this.render(); this.schedule();
  }
  link(from, to) {
    if (from[0] === to[0]) return;
    if ((this.tipoSalida(from) === 's') !== (this.tipoEntrada(to) === 's')) return this.app.ui.toast(this.tipoSalida(from) === 's' ? 'El cable verde lleva un material completo: va a una entrada verde' : 'Una entrada verde necesita un shader (por ejemplo, BSDF principal)'), this.drawLinks();
    // sin ciclos: la salida no puede depender de la entrada
    const deps = (id, seen = new Set()) => { if (seen.has(id)) return seen; seen.add(id); for (const l of this.g.links) if (l.t[0] === id) deps(l.f[0], seen); return seen; };
    if (deps(from[0]).has(to[0])) return this.app.ui.toast('Esa unión haría un círculo');
    this.g.links = this.g.links.filter(l => !(l.t[0] === to[0] && l.t[1] === to[1]));
    this.g.links.push({ f: from, t: to }); this.render(); this.schedule();
  }
  /** un valor cambió: el BSDF sin conectar actualiza el material al instante; el resto se hornea */
  changed(n, rerender = false) {
    if (n && defOf(n).cat === 'Shader') this.syncScalars();
    if (rerender) this.render(); else this.refreshPreviews(n);
    this.schedule();
  }
  refreshPreviews() {
    clearTimeout(this._pv); this._pv = setTimeout(() => {
      for (const n of this.g?.nodes || []) { if (!defOf(n).preview) continue; const el = this.nodeEls?.get(n.id); const old = el?.querySelector('.ne-prev'); try { const pv = previewNode(this.g, this.images, n, 64); if (pv && el) { pv.className = 'ne-prev'; old ? old.replaceWith(pv) : el.append(pv); } } catch { /* */ } }
    }, 120);
  }
  syncScalars() { MB.escalares(this.app, this.matId); }
  schedule(ms = 220) {
    const dir = !!bsdfDirecto(this.g); if (this._dir !== dir) { this._dir = dir; this.app.ui.renderInspector(true); }   // el inspector muestra otra cosa si el material mezcla shaders
    clearTimeout(this._bk); this._bk = setTimeout(() => this.preview(), ms); clearTimeout(this._cm); this._cm = setTimeout(() => this.commit(), 2500); this.status.textContent = '● sin guardar'; }
  /** horneado rápido (256 px) para ver el cambio en 3D. Va en el Worker: si llega otro cambio mientras calcula, manda el último */
  async preview() {
    if (!this.g?.on || !this.matId) return;
    if (this._ocupado) { this._otra = true; return; }
    const id = this.matId, g = this.g, t0 = performance.now(), tok = this._tokPv = (this._nTok = (this._nTok || 0) + 1);
    this._ocupado = true; let r = null;
    try { r = await MB.calcularFuera(g, Math.min(256, g.res || 512)); if (this.visorId) await this.pintarVisor(); }
    catch (e) { console.error(e); this.status.textContent = '⚠ no se pudo calcular'; }
    finally { this._ocupado = false; if (this._otra) { this._otra = false; this.schedule(0); } }
    if (!r || tok !== this._tokPv || this.matId !== id || !this.isOpen || !g.on) return;   // mientras calculaba se cambió de material o se cerró
    this.syncScalars();
    for (const ch of Object.keys(MB.KEYS)) {
      const d = r.mapas[ch];
      if (!d) { if (this.live[ch]) { MAT.setLiveMap(id, ch, null); soltarLuego(this.live[ch]); delete this.live[ch]; } continue; }
      let t = this.live[ch];
      if (!t || t.image.width !== r.R) { soltarLuego(t); t = this.live[ch] = this.textura(aLienzo(d, r.R), ch); }
      else t.image.getContext('2d').putImageData(new ImageData(d, r.R, r.R), 0, 0);
      t.needsUpdate = true; MAT.setLiveMap(id, ch, t);
    }
    // mapas que ya no se usan: el material no debe seguir con los del horneado anterior
    const m = MAT.getMat(id), B = m.nodes?.baked || {}, unused = {};
    for (const [ch, key] of Object.entries(MB.KEYS)) if (!r.mapas[ch] && m[key] && B[ch] && m[key] === 'img:' + B[ch]) unused[key] = '';
    for (const [ch, key] of [['rough', 'roughMap'], ['metal', 'metalMap']]) if (m[key] && B[ch] && m[key] === 'img:' + B[ch]) unused[key] = '';
    if (Object.keys(unused).length) MAT.updateMat(id, unused, this.app);
    this.status.textContent = r.avisos.length ? `⚠ ${r.avisos.join(', ')}: vale un solo número para todo el material; se usa el promedio` : `${Math.round(performance.now() - t0)} ms`;
  }
  clearLive() { for (const ch of Object.keys(this.live)) { MAT.setLiveMap(this.matId, ch, null); soltarLuego(this.live[ch]); } this.live = {}; }
  /** horneado final: guarda las imágenes en Recursos › Texturas de nodos y las conecta al material */
  async commit() {
    clearTimeout(this._cm);
    const id = this.matId, m = MAT.getMat(id); if (!m?.nodes?.on) return;
    this.status.textContent = 'horneando…';
    const ok = await MB.hornear(this.app, id);   // v3.21: el mismo horneado que usa el editor de texturas
    if (this.matId === id) this.clearLive();
    this.status.textContent = ok ? '✓ guardado' : '⚠ no se pudo hornear';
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
          const n = node && this.g.nodes.find(q => q.id === node.dataset.id), ts = this.tipoSalida(act.from), free = n && defOf(n).ins.find(i => !this.linkedIn(n, i[0]) && (i[1] === 's') === (ts === 's'));
          if (free) this.link(act.from, [n.id, free[0]]);
          else { this.drawLinks(); const w = this.toWorld(e.clientX, e.clientY); if (!node && !act.wasLinked && this.viewEl.contains(document.elementFromPoint(e.clientX, e.clientY)) && Math.hypot(w[0] - act.start[0], w[1] - act.start[1]) > 60) this.addMenu(null, w, act.from); } }   // soltar en el vacío: elegir el nodo siguiente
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
      if (e.key === 'm' || e.key === 'M') { e.preventDefault(); e.stopImmediatePropagation(); this.silenciar(); }
      if (e.key === 'v' || e.key === 'V') { e.preventDefault(); e.stopImmediatePropagation(); this.verNodo(); }
      if ((e.key === 'd' || e.key === 'D') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); this.duplicar(); }
      if ((e.key === 'a' || e.key === 'A') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); this.addMenu(this.addBtn); }
    }, true);
    this.el.addEventListener('pointerenter', () => { this.hover = true; }); this.el.addEventListener('pointerleave', () => { this.hover = false; });
  }
  select(id) { this.sel = id; this.nodeEls?.forEach((el, k) => el.classList.toggle('sel', k === id)); }
}
export { rgb2hex };
