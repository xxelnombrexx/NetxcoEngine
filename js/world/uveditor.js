// Editor UV: muestra cómo se pega la textura en cada cara de la malla (espacio 0..1) y deja
// seleccionar, mover, rotar y escalar los puntos UV. Se abre junto a la vista 3D en el editor de malla.
// Táctil: tocar = elegir (los puntos iguales del mismo vértice van juntos), arrastrar un punto
// elegido = moverlo, arrastrar en vacío = caja, dos dedos = mover / acercar la vista.
// Teclado y ratón: G R S, A todo, L isla, rueda = zoom, central = desplazar.
import * as MD from './meshdata.js';
import { h } from '../editor/dom.js';

const isTyping = () => /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');

export class UVEditor {
  constructor(we) {
    this.we = we; this.open = false; this.sel = new Set(); this.view = { x: 0, y: 0, z: 1 }; this.bg = 'cuadros';
    const ui = document.getElementById('editor-ui');
    this.cv = h('canvas', { class: 'uv-cv' });
    this.bar = h('div', { class: 'uv-bar' });
    this.el = h('div', { id: 'uved', class: 'hidden' }, this.bar, this.cv);
    ui.append(this.el);
    this.checker = this.makeChecker();
    this.bind();
    new ResizeObserver(() => this.draw()).observe(this.cv);
  }
  get g() { return this.we.meshG; }
  get m() { return this.g?.userData.entity.mesh; }
  toggle(on = !this.open) {
    this.open = on; this.el.classList.toggle('hidden', !on); document.body.classList.toggle('uv-on', on);
    if (on) { this.fit(); this.renderBar(); this.loadBg(); }
    this.we.updateShelf?.(); this.we.updateHud?.();
  }
  /** caras que se muestran: las elegidas en 3D o todas */
  faces() {
    const m = this.m; if (!m) return [];
    const f = MD.facesFromSel(m, this.we.M.mode, this.we.M.sel);
    return (f.length ? f : m.f.map((_, i) => i)).filter(fi => Array.isArray(m.fuv?.[fi]) && m.fuv[fi].length === m.f[fi].length);
  }
  renderBar() {
    const b = (t, title, fn, on) => h('button', { class: 'uvb' + (on ? ' on' : ''), title, onclick: fn }, t);
    this.bar.replaceChildren(
      h('b', { class: 'uv-t' }, 'UV'),
      b('☐', 'Todo / nada (A)', () => this.selectAll()),
      b('⬡', 'Isla de lo elegido (L)', () => this.selectIsland()),
      b('⟲', 'Rotar 90°', () => this.transform('rot', Math.PI / 2)),
      b('⇋', 'Voltear horizontal', () => this.transform('flip', 0)),
      b('⇅', 'Voltear vertical', () => this.transform('flip', 1)),
      b('＋', 'Agrandar', () => this.transform('scale', 1.1)),
      b('－', 'Achicar', () => this.transform('scale', 1 / 1.1)),
      b('▦', 'Empaquetar islas en 0..1', () => this.pack()),
      h('span', { class: 'uv-sep' }),
      b('📌', 'Fijar puntos (P): el despliegue los respeta', () => this.pin(true)),
      b('📍', 'Soltar puntos (Alt+P)', () => this.pin(false)),
      b('🗺', 'Desplegar de nuevo respetando los fijados', () => this.we.uvOp('desplegar')),
      b('〰', 'Relajar: reparte los puntos elegidos sin estirar', () => this.relax()),
      b('🧵', 'Coser (V): junta los puntos del mismo vértice', () => this.stitch()),
      b('✂', 'Separar (Y): despega las caras elegidas', () => this.split()),
      b('⇹', 'Alinear en horizontal', () => this.align(1)),
      b('⇳', 'Alinear en vertical', () => this.align(0)),
      h('span', { class: 'uv-sep' }),
      b(this.bg === 'cuadros' ? '▩' : '🖼', 'Fondo: cuadros / textura', () => { this.bg = this.bg === 'cuadros' ? 'textura' : 'cuadros'; this.loadBg(); this.renderBar(); }),
      b('⤢', 'Encuadrar', () => { this.fit(); this.draw(); }),
      b('✕', 'Cerrar el editor UV', () => this.toggle(false)));
  }
  // ---------------- vista ----------------
  rect() { return this.cv.getBoundingClientRect(); }
  fit() { const r = this.rect(), s = Math.min(r.width, r.height) * 0.86; this.view = { z: s || 300, x: (r.width - s) / 2, y: (r.height + s) / 2 }; }
  toScr(u, v) { return [this.view.x + u * this.view.z, this.view.y - v * this.view.z]; }
  toUV(x, y) { return [(x - this.view.x) / this.view.z, (this.view.y - y) / this.view.z]; }
  makeChecker() {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { g.fillStyle = (i + j) % 2 ? '#3d4650' : '#8a96a3'; g.fillRect(i * 32, j * 32, 32, 32); }
    g.fillStyle = '#fff'; g.font = 'bold 14px sans-serif'; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) g.fillText(String.fromCharCode(65 + i) + (8 - j), i * 32 + 7, j * 32 + 21);
    return c;
  }
  async loadBg() {
    this.bgImg = null;
    const d = this.g?.userData.entity, t = d?.texture || '';
    if (this.bg === 'textura') {
      const mesh = this.g?.children.find(o => o.userData.editMesh), img = (this.we.mp?.g === this.g && this.we.mp.cv) || mesh?.material?.map?.image;
      if (img) this.bgImg = img;
      else if (t.startsWith('img:')) { try { const { assets } = await import('../core/assets.js'); const url = await assets.url(t.slice(4)); if (url) { const im = new Image(); im.src = url; await im.decode(); this.bgImg = im; } } catch { /* sin imagen */ } }
    }
    this.draw();
  }
  // ---------------- dibujo ----------------
  draw() {
    if (!this.open) return;
    const cv = this.cv, r = this.rect(), dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) { cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); }
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#2a2d31'; g.fillRect(0, 0, r.width, r.height);
    const [x0, y0] = this.toScr(0, 1), Z = this.view.z;
    g.imageSmoothingEnabled = this.bg !== 'cuadros';
    g.globalAlpha = 0.9; g.drawImage(this.bgImg || this.checker, x0, y0, Z, Z); g.globalAlpha = 1;
    g.strokeStyle = '#000'; g.lineWidth = 1; g.strokeRect(x0, y0, Z, Z);
    const m = this.m;
    if (!m) { this.msg(g, r, 'Selecciona una malla editable'); return; }
    const faces = this.faces();
    if (!faces.length) { this.msg(g, r, 'Esta malla todavía no tiene UV. Toca "UV ▾" (o U) › Desplegar'); return; }
    const seams = new Set(m.seams || []);
    g.lineJoin = 'round';
    for (const fi of faces) {
      const f = m.f[fi], uv = m.fuv[fi];
      g.beginPath(); uv.forEach((p, k) => { const [x, y] = this.toScr(p[0], p[1]); k ? g.lineTo(x, y) : g.moveTo(x, y); }); g.closePath();
      g.fillStyle = 'rgba(255,154,26,.10)'; g.fill();
      for (let k = 0; k < f.length; k++) {
        const a = uv[k], b = uv[(k + 1) % f.length], seam = seams.has(MD.edgeKey(f[k], f[(k + 1) % f.length]));
        const [ax, ay] = this.toScr(a[0], a[1]), [bx, by] = this.toScr(b[0], b[1]);
        g.strokeStyle = seam ? '#ff3b3b' : '#111'; g.lineWidth = seam ? 2 : 1; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
      }
    }
    const pins = new Set(m.uvPins || []);
    for (const fi of faces) m.fuv[fi].forEach((p, k) => {
      const on = this.sel.has(fi + ':' + k), [x, y] = this.toScr(p[0], p[1]);
      if (pins.has(fi + ':' + k)) { g.fillStyle = '#e8192c'; g.beginPath(); g.arc(x, y, 5.5, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); }
      g.fillStyle = on ? '#ff9a1a' : '#e8e8e8'; g.fillRect(x - (on ? 3.5 : 2.5), y - (on ? 3.5 : 2.5), on ? 7 : 5, on ? 7 : 5);
    });
    if (this.boxR) { const b = this.boxR; g.strokeStyle = '#fff'; g.setLineDash([4, 3]); g.strokeRect(b[0], b[1], b[2] - b[0], b[3] - b[1]); g.setLineDash([]); }
    if (this.modal) { g.fillStyle = '#ffe14d'; g.font = 'bold 12px sans-serif'; g.fillText(this.modal.label || '', 10, r.height - 10); }
  }
  msg(g, r, t) { g.fillStyle = '#ddd'; g.font = '13px sans-serif'; g.textAlign = 'center'; g.fillText(t, r.width / 2, 24); g.textAlign = 'left'; }
  // ---------------- selección ----------------
  /** puntos iguales (mismo vértice y misma posición UV) se eligen juntos */
  sticky(fi, k) {
    const m = this.m, v = m.f[fi][k], p = m.fuv[fi][k], out = [];
    for (const fj of this.faces()) m.f[fj].forEach((w, j) => { const q = m.fuv[fj][j]; if (w === v && Math.abs(q[0] - p[0]) < 1e-5 && Math.abs(q[1] - p[1]) < 1e-5) out.push(fj + ':' + j); });
    return out;
  }
  pickAt(x, y, R = 14) {
    const m = this.m; let best = null, bd = R;
    for (const fi of this.faces()) m.fuv[fi].forEach((p, k) => { const [sx, sy] = this.toScr(p[0], p[1]), d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; best = [fi, k]; } });
    return best;
  }
  selectAll() { const all = this.faces().flatMap(fi => this.m.fuv[fi].map((_, k) => fi + ':' + k)); this.sel = this.sel.size >= all.length ? new Set() : new Set(all); this.draw(); }
  selectIsland() {
    const m = this.m; if (!this.sel.size) return;
    const faces = this.faces(), touched = new Set([...this.sel].map(s => +s.split(':')[0])), isl = MD.uvIslands(m, faces).filter(I => I.some(fi => touched.has(fi)));
    for (const I of isl) for (const fi of I) m.fuv[fi].forEach((_, k) => this.sel.add(fi + ':' + k));
    this.draw();
  }
  selPoints() { const m = this.m; return [...this.sel].map(s => { const [fi, k] = s.split(':').map(Number); return m.fuv[fi]?.[k]; }).filter(Boolean); }
  center(pts = this.selPoints()) { let u = 0, v = 0; for (const p of pts) { u += p[0]; v += p[1]; } return [u / (pts.length || 1), v / (pts.length || 1)]; }
  // ---------------- cambios ----------------
  commit() { this.we.rebuildMeshVisual(this.g, false); this.we.refreshMesh(); this.we.app.changed(); this.draw(); }
  transform(kind, val) {
    const pts = this.selPoints(); if (!pts.length) return this.we.app.ui.toast('Elige puntos UV primero (☐ = todo)');
    const [cu, cv] = this.center(pts);
    for (const p of pts) {
      const du = p[0] - cu, dv = p[1] - cv;
      if (kind === 'rot') { const c = Math.cos(val), s = Math.sin(val); p[0] = cu + du * c - dv * s; p[1] = cv + du * s + dv * c; }
      else if (kind === 'scale') { p[0] = cu + du * val; p[1] = cv + dv * val; }
      else if (kind === 'flip') { if (val === 0) p[0] = cu - du; else p[1] = cv - dv; }
    }
    this.commit();
  }
  // ---------- fijar, relajar, coser, separar, alinear ----------
  pin(on) {
    const m = this.m; if (!this.sel.size) return this.we.app.ui.toast('Elige puntos UV primero');
    const pins = new Set(m.uvPins || []); for (const s of this.sel) on ? pins.add(s) : pins.delete(s);
    m.uvPins = [...pins]; if (!m.uvPins.length) delete m.uvPins;
    this.we.app.changed(); this.draw();
    this.we.app.ui.toast(on ? `${this.sel.size} punto(s) fijados: "Desplegar" los dejará donde están` : 'Puntos soltados');
  }
  /** puntos UV de las caras visibles agrupados (mismo vértice + misma posición = un punto) */
  uvGraph() {
    const m = this.m, faces = this.faces(), key = (fi, k) => { const p = m.fuv[fi][k]; return m.f[fi][k] + '@' + p[0].toFixed(5) + ',' + p[1].toFixed(5); };
    const nodes = new Map(), edgesL = [];
    for (const fi of faces) { const f = m.f[fi]; f.forEach((v, k) => { const kk = key(fi, k); if (!nodes.has(kk)) nodes.set(kk, { v, corners: [] }); nodes.get(kk).corners.push([fi, k]); }); for (let k = 0; k < f.length; k++) edgesL.push([key(fi, k), key(fi, (k + 1) % f.length), f[k], f[(k + 1) % f.length]]); }
    return { nodes, edges: edgesL };
  }
  relax(iters = 40) {
    const m = this.m; if (!this.sel.size) return this.we.app.ui.toast('Elige los puntos a relajar (A = todos)');
    const { nodes, edges } = this.uvGraph(), pins = new Set(m.uvPins || []);
    const nb = new Map(); for (const [a, b, va, vb] of edges) { const L = Math.hypot(...[0, 1, 2].map(c => m.v[va * 3 + c] - m.v[vb * 3 + c])); (nb.get(a) || nb.set(a, []).get(a)).push([b, L]); (nb.get(b) || nb.set(b, []).get(b)).push([a, L]); }
    const pos = new Map([...nodes].map(([k, n]) => [k, [...m.fuv[n.corners[0][0]][n.corners[0][1]]]]));
    // escala uv/3D media para que los resortes tengan el largo correcto
    let su = 0, s3 = 0; for (const [a, b, va, vb] of edges) { const A = pos.get(a), B = pos.get(b); su += Math.hypot(A[0] - B[0], A[1] - B[1]); s3 += Math.hypot(...[0, 1, 2].map(c => m.v[va * 3 + c] - m.v[vb * 3 + c])); }
    const k = s3 > 0 ? su / s3 : 1;
    const movable = [...nodes].filter(([, n]) => n.corners.some(([fi, c]) => this.sel.has(fi + ':' + c)) && !n.corners.some(([fi, c]) => pins.has(fi + ':' + c))).map(([kk]) => kk);
    for (let it = 0; it < iters; it++) for (const kk of movable) {
      const P = pos.get(kk), list = nb.get(kk) || []; if (!list.length) continue;
      let x = 0, y = 0; for (const [o, L] of list) { const Q = pos.get(o), dx = P[0] - Q[0], dy = P[1] - Q[1], d = Math.hypot(dx, dy) || 1e-9; x += Q[0] + dx / d * L * k; y += Q[1] + dy / d * L * k; }
      P[0] = P[0] * 0.5 + x / list.length * 0.5; P[1] = P[1] * 0.5 + y / list.length * 0.5;
    }
    for (const kk of movable) for (const [fi, c] of nodes.get(kk).corners) { m.fuv[fi][c][0] = pos.get(kk)[0]; m.fuv[fi][c][1] = pos.get(kk)[1]; }
    this.commit(); this.we.app.ui.toast(`Relajados ${movable.length} punto(s)`);
  }
  stitch() {
    const m = this.m; if (!this.sel.size) return this.we.app.ui.toast('Elige puntos del borde de una isla para coserla');
    const faces = this.faces(), verts = new Set([...this.sel].map(s => { const [fi, k] = s.split(':').map(Number); return m.f[fi][k]; }));
    let joined = 0;
    for (const v of verts) {
      const cs = []; for (const fi of faces) m.f[fi].forEach((w, k) => { if (w === v) cs.push(m.fuv[fi][k]); });
      const distinct = new Set(cs.map(p => p[0].toFixed(5) + ',' + p[1].toFixed(5))); if (distinct.size < 2) continue;
      const u = cs.reduce((a, p) => a + p[0], 0) / cs.length, w2 = cs.reduce((a, p) => a + p[1], 0) / cs.length;
      for (const p of cs) { p[0] = u; p[1] = w2; } joined++;
    }
    // las costuras que ya no separan nada se quitan
    if (m.seams?.length) {
      const same = (a, b) => Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5;
      m.seams = m.seams.filter(k => {
        const [a, b] = k.split('_').map(Number), fs = faces.filter(fi => m.f[fi].includes(a) && m.f[fi].includes(b)); if (fs.length < 2) return true;
        const uv = (fi, v) => m.fuv[fi][m.f[fi].indexOf(v)];
        return !(same(uv(fs[0], a), uv(fs[1], a)) && same(uv(fs[0], b), uv(fs[1], b)));
      });
    }
    this.commit(); this.we.refreshMesh(); this.we.app.ui.toast(joined ? `Cosidos ${joined} vértice(s)` : 'Esos puntos ya estaban juntos');
  }
  split() {
    const m = this.m, faces = this.faces().filter(fi => m.fuv[fi].every((_, k) => this.sel.has(fi + ':' + k)));
    if (!faces.length) return this.we.app.ui.toast('Elige caras completas (todos sus puntos) para separarlas');
    const set = new Set(faces), seams = [];
    for (const fi of faces) { const f = m.f[fi]; for (let k = 0; k < f.length; k++) { const a = f[k], b = f[(k + 1) % f.length]; if (m.f.some((g, gi) => !set.has(gi) && g.includes(a) && g.includes(b))) seams.push(a + '_' + b); } }
    MD.setSeams(m, seams, true);
    for (const fi of faces) for (const p of m.fuv[fi]) { p[0] += 0.03; p[1] -= 0.03; }
    this.commit(); this.we.refreshMesh(); this.we.app.ui.toast(`Separadas ${faces.length} cara(s) (con costura en su borde)`);
  }
  align(axis) {
    const pts = this.selPoints(); if (pts.length < 2) return this.we.app.ui.toast('Elige 2 o más puntos');
    const c = this.center(pts)[axis]; for (const p of pts) p[axis] = c; this.commit();
  }
  pack() {
    const m = this.m, faces = this.faces(); if (!faces.length) return;
    MD.packIslands(m, MD.uvIslands(m, faces)); this.commit(); this.fit(); this.draw();
  }
  // modal G/R/S con el ratón (o arrastre táctil = G)
  startModal(type, x, y) {
    const pts = this.selPoints(); if (!pts.length) return;
    const r = this.rect(), c = this.center(pts), cs = this.toScr(...c);
    this.modal = { type, orig: pts.map(p => [...p]), pts, c, cs: [cs[0] + r.left, cs[1] + r.top], start: [x, y] };
  }
  updateModal(x, y) {
    const md = this.modal; if (!md) return;
    const Z = this.view.z;
    md.pts.forEach((p, i) => {
      const o = md.orig[i], du = o[0] - md.c[0], dv = o[1] - md.c[1];
      if (md.type === 'G') { p[0] = o[0] + (x - md.start[0]) / Z; p[1] = o[1] - (y - md.start[1]) / Z; md.label = `Mover ${((x - md.start[0]) / Z).toFixed(3)}, ${(-(y - md.start[1]) / Z).toFixed(3)}`; }
      else if (md.type === 'R') { const a = -(Math.atan2(y - md.cs[1], x - md.cs[0]) - Math.atan2(md.start[1] - md.cs[1], md.start[0] - md.cs[0])), c = Math.cos(a), s = Math.sin(a); p[0] = md.c[0] + du * c - dv * s; p[1] = md.c[1] + du * s + dv * c; md.label = `Rotar ${(a * 180 / Math.PI).toFixed(1)}°`; }
      else { const f = Math.hypot(x - md.cs[0], y - md.cs[1]) / (Math.hypot(md.start[0] - md.cs[0], md.start[1] - md.cs[1]) || 1); p[0] = md.c[0] + du * f; p[1] = md.c[1] + dv * f; md.label = `Escalar ×${f.toFixed(3)}`; }
    });
    this.we.rebuildMeshVisual(this.g, false); this.draw();
  }
  endModal(cancel) { const md = this.modal; if (!md) return; this.modal = null; if (cancel) md.pts.forEach((p, i) => { p[0] = md.orig[i][0]; p[1] = md.orig[i][1]; }); this.commit(); }
  // ---------------- entrada ----------------
  bind() {
    const cv = this.cv, ptrs = new Map();
    let act = null, pinch = null;
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault(); cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.modal) { this.endModal(e.button === 2); return; }
      if (ptrs.size === 2) { act = null; this.boxR = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], v: { ...this.view } }; return; }
      const r = this.rect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (e.button === 1 || (e.button === 0 && e.altKey)) { act = { pan: true, x: e.clientX, y: e.clientY, v: { ...this.view } }; return; }
      if (!this.m) return;
      if (false && this.we.mpActive() && this.we.mp && e.button === 0 && !e.shiftKey) {   // v3.4: la pintura se hace en el editor de texturas   // en modo Pintar: el editor UV es un lienzo
        const [u, v] = this.toUV(x, y); act = { paint: true, last: [u, v] }; this.we.mpBegin();
        this.we.mpDabUV(u, v, this.we.MP.radius * this.we.mp.pxPerM); this.draw(); return;
      }
      const hit = this.pickAt(x, y);
      if (hit && this.sel.has(hit[0] + ':' + hit[1]) && !e.shiftKey) { act = { move: true, x: e.clientX, y: e.clientY }; return; }
      act = { x, y, cx: e.clientX, cy: e.clientY, hit, shift: e.shiftKey || this.we.M.add, moved: false };
    });
    cv.addEventListener('pointermove', (e) => {
      this._mouse = [e.clientX, e.clientY];
      if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.modal && !act) { this.updateModal(e.clientX, e.clientY); return; }
      if (pinch && ptrs.size === 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], r = this.rect(), k = d / (pinch.d || 1);
        const px = pinch.c[0] - r.left, py = pinch.c[1] - r.top;
        this.view = { z: pinch.v.z * k, x: px - (px - pinch.v.x) * k + (c[0] - pinch.c[0]), y: py - (py - pinch.v.y) * k + (c[1] - pinch.c[1]) };
        this.draw(); return;
      }
      if (!act) return;
      if (act.pan) { this.view.x = act.v.x + e.clientX - act.x; this.view.y = act.v.y + e.clientY - act.y; this.draw(); return; }
      if (act.paint) {
        const r = this.rect(), [u, v] = this.toUV(e.clientX - r.left, e.clientY - r.top), rp = this.we.MP.radius * this.we.mp.pxPerM, step = Math.max(1, rp / 3) / this.we.mp.res;
        const du = u - act.last[0], dv = v - act.last[1], n = Math.min(40, Math.max(1, Math.ceil(Math.hypot(du, dv) / step)));
        for (let i = 1; i <= n; i++) this.we.mpDabUV(act.last[0] + du * i / n, act.last[1] + dv * i / n, rp);
        act.last = [u, v]; this.draw(); return;
      }
      if (act.move) { if (!this.modal) this.startModal('G', act.x, act.y); this.updateModal(e.clientX, e.clientY); return; }
      if (Math.hypot(e.clientX - act.cx, e.clientY - act.cy) > 6) act.moved = true;
      if (act.moved) { const r = this.rect(), x = e.clientX - r.left, y = e.clientY - r.top; this.boxR = [Math.min(act.x, x), Math.min(act.y, y), Math.max(act.x, x), Math.max(act.y, y)]; this.draw(); }
    });
    const up = (e) => {
      ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null;
      const a = act; act = null; if (!a) return;
      if (a.move) { this.endModal(false); return; }
      if (a.paint) { this.we.mpEnd(); return; }
      if (a.pan) return;
      if (a.moved && this.boxR) {   // caja
        const [x0, y0, x1, y1] = this.boxR; this.boxR = null;
        if (!a.shift) this.sel.clear();
        for (const fi of this.faces()) this.m.fuv[fi].forEach((p, k) => { const [x, y] = this.toScr(p[0], p[1]); if (x >= x0 && x <= x1 && y >= y0 && y <= y1) this.sel.add(fi + ':' + k); });
        this.draw(); return;
      }
      if (!a.shift) this.sel.clear();
      if (a.hit) { const st = this.sticky(...a.hit), on = this.sel.has(st[0]); for (const s of st) on && a.shift ? this.sel.delete(s) : this.sel.add(s); }
      this.draw();
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => {
      e.preventDefault(); const r = this.rect(), x = e.clientX - r.left, y = e.clientY - r.top, k = e.deltaY < 0 ? 1.15 : 1 / 1.15;
      this.view = { z: this.view.z * k, x: x - (x - this.view.x) * k, y: y - (y - this.view.y) * k }; this.draw();
    }, { passive: false });
    // teclas solo con el ratón encima del editor UV
    addEventListener('keydown', (e) => {
      if (!this.open || isTyping() || !this._mouse) return;
      const r = this.rect(), [mx, my] = this._mouse; if (mx < r.left || mx > r.right || my < r.top || my > r.bottom) return;
      const k = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopImmediatePropagation(); };
      if (this.modal) { stop(); if (e.key === 'Escape') this.endModal(true); if (e.key === 'Enter') this.endModal(false); return; }
      if (e.ctrlKey || e.metaKey) return;
      if ('grs'.includes(k) && k) { stop(); this.startModal(k.toUpperCase(), mx, my); return; }
      if (k === 'a') { stop(); this.selectAll(); }
      if (k === 'p') { stop(); this.pin(!e.altKey); }
      if (k === 'v') { stop(); this.stitch(); }
      if (k === 'y') { stop(); this.split(); }
      if (k === 'u') { stop(); this.we.uvMenu(); }
      if (k === 'l') { stop(); this.selectIsland(); }
    }, true);
  }
}
