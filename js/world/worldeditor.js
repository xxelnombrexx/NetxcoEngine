// Editor de malla: esculpir terreno, pintar texturas, editar mallas (vértices/aristas/caras) y arquitectura.
// La pantalla completa, el teclado/ratón y la selección avanzada están en meshworkspace.js.
// Un dedo = pincel; dos dedos = mover la cámara; ✋ = navegar con un dedo.
import { mando } from '../core/gamepad.js';
import { objectMaterials } from '../core/materials.js';
import * as MAT from '../core/materials.js';
import { materialGroup } from '../editor/matpanel.js';
import * as THREE from 'three';
import { h, cell, group, btn, bar, select, num, chk, color, range, txt } from '../editor/dom.js';
import { SCULPT_TOOLS, FALLOFFS, PAINT_MATERIALS, materialURL, sculptDab, paintDab } from './brushes.js';
import * as MD from './meshdata.js';
import { defaultData } from '../core/gameobject.js';
import { MeshWorkspace } from './meshworkspace.js';
import { MeshPaint } from './meshpaint.js';

const TABS = { esculpir: '⛰ Esculpir', pintar: '🎨 Pintar', malla: '◇ Malla', arq: '🏛 Arquitectura' };
const ARCH_TEX = { pared: 'ladrillo', losa: 'piso', escalera: 'piedra', columna: 'piedra', arco: 'piedra', techo: 'techo', baranda: '', marco: '', habitacion: 'ladrillo' };
const ARCH_COL = { baranda: '#2b2b2e', marco: '#f2efe6' };

export class WorldEditor {
  constructor(app) {
    this.app = app; this.active = false; this.tab = 'esculpir'; this.nav = false;
    this.S = { tool: 'subir', radius: 6, strength: 0.5, falloff: 'suave', levelH: 10, terraceH: 3, flatH: 0 };
    this.MP = { tool: 'pincel', color: '#c94f4f', radius: 0.15, opacity: 0.8, hardness: 0.3, res: 1024, paint3d: false };
    this.P = { tool: 'material', mat: 'adoquin', color: '#c94f4f', radius: 3, opacity: 0.7, hardness: 0.4, scale: 1 };
    this.M = { mode: 'cara', add: false, sel: new Set(), dist: 0.5, tool: 'tocar', cuts: 1, bevel: 0.1 };
    this.A = { kind: 'pared', params: {}, drawing: false, pts: [], alto: 2.8, grosor: 0.2, point: null };
    this.undo = []; this.stroke = null; this.pickHeight = false;
    const sc = app.engine.scene;
    // cursor del pincel (anillo que se pega al terreno)
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(65 * 3), 3));
    this.cursor = new THREE.Line(cg, new THREE.LineBasicMaterial({ color: 0xffd24a, depthTest: false, transparent: true, opacity: 0.9 }));
    this.cursor.renderOrder = 998; this.cursor.frustumCulled = false; this.cursor.visible = false; sc.add(this.cursor);
    // superposición de la malla (vértices, aristas y selección)
    this.overlay = new THREE.Group(); this.overlay.renderOrder = 997; sc.add(this.overlay);
    this.pivot = new THREE.Object3D(); sc.add(this.pivot);
    const gz = app.editor.gizmo;
    gz.addEventListener('mouseDown', () => { if (gz.object === this.pivot) this.beginVertDrag(); });
    gz.addEventListener('objectChange', () => { if (gz.object === this.pivot) this.dragVerts(); });
    gz.addEventListener('mouseUp', () => { if (gz.object === this.pivot) this.endVertDrag(); });
    // línea de paredes en dibujo
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(300), 3));
    this.wallLine = new THREE.Line(lg, new THREE.LineBasicMaterial({ color: 0x55ddff, depthTest: false })); this.wallLine.frustumCulled = false; this.wallLine.visible = false; sc.add(this.wallLine);
    this.ray = new THREE.Raycaster();
    this.bindInput();
    this.buildHud();
    this.initWorkspace();
    app.engine.updaters.add(() => this.frame());
    app.on('select', () => { if (this.active && this.tab === 'malla') { this.M.sel.clear(); this.refreshMesh(); } });
    app.on('scene', () => { if (this.active && this.tab === 'malla' && !this._drag) { const m = this.meshG?.userData.entity.mesh; if (m) for (const s of [...this.M.sel]) if (typeof s === 'number' && s >= (this.M.mode === 'cara' ? m.f.length : m.v.length / 3)) this.M.sel.delete(s); this.refreshMesh(); } });
  }

  // ---------------- abrir / cerrar ----------------
  open(tab) {
    if (tab) this.tab = tab;
    this.active = true; this.enterFull(); this.applyNav(); this.updateHud();
    document.body.classList.add('world-on');
    if (this.tab !== 'malla') this.app.editor.attach(null);
    this.refreshMesh(); this.app.ui.renderInspector(true);
  }
  close() {
    if (this.modal) this.cancelModal();
    this.active = false; this.cursor.visible = false; this.cancelWall(); this.clearOverlay();
    document.body.classList.remove('world-on'); this.exitFull(); if (this.uv?.open) this.uv.toggle(false);
    const ed = this.app.editor; this.applyNav();
    const g = this.app.objects.get(this.app.selected); ed.attach(g || null);
    this.updateHud(); this.app.ui.renderInspector(true);
  }
  setTab(t) { if (this.modal) this.cancelModal(); this.tab = t; this.cancelWall(); this.cursor.visible = false; if (t !== 'malla') { this.clearOverlay(); this.app.editor.attach(null); } this.applyNav(); this.refreshMesh(); this.updateHud(); this.updateShelf(); this.updateStatus(); this.app.ui.renderInspector(true); }
  get brushMode() { return this.active && !this.nav && (this.tab === 'esculpir' || (this.tab === 'pintar' && !(this.mpActive() && !this.MP.paint3d))); }
  applyNav() {
    const o = this.app.editor.orbit, brush = this.active && !this.nav && (this.tab === 'esculpir' || (this.tab === 'pintar' && !(this.mpActive() && !this.MP.paint3d)) || (this.tab === 'arq' && this.A.drawing));
    const V = this.app.view, baseT = V ? V.touches() : { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }, baseM = V ? V.mouse() : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    const meshTool = this.active && !this.nav && this.tab === 'malla' && ['caja', 'corte', 'bucle', 'cuchillo'].includes(this.M.tool);
    o.touches = brush || meshTool ? { ONE: null, TWO: THREE.TOUCH.DOLLY_PAN } : baseT;
    // con ratón (como en los programas de modelado): central gira, Mayús + central desplaza, izquierdo selecciona o pinta
    if (this.active && this.kbm) o.mouseButtons = { LEFT: null, MIDDLE: V?.mode2d ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, RIGHT: null };
    else o.mouseButtons = brush ? { LEFT: null, MIDDLE: V?.mode2d ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.PAN } : baseM;
  }
  // ¿el toque corto lo maneja el editor de malla? (lo llama Editor.pick)
  handleTap(x, y) {
    if (!this.active || this.nav) return false;
    if (this._skipTap && performance.now() - this._skipTap < 400) return true;   // ya lo manejó la selección con ratón
    if (this.tab === 'malla') { if (this.M.tool === 'corte') { this.cutAt(x, y); return true; } if (this.M.tool === 'bucle') { this.loopAt(x, y, this.M.add); return true; } return this.meshTap(x, y); }
    if (this.tab === 'arq') { const hit = this.rayAll(x, y); if (!hit) return true; if (this.A.drawing) this.addWallPoint(hit); else { this.A.point = hit; this.app.ui.toast('Punto elegido: toca "Colocar aquí"'); this.showCursorAt(hit, 0.6); } return true; }
    return true;   // en esculpir/pintar los toques ya se usaron como pincel
  }

  // ---------------- superficies y rayos ----------------
  surfaces() {
    const out = [];
    for (const g of this.app.objects.values()) {
      const c = g.userData.city; if (!c) continue;
      if (c.isStreamer) for (const t of c.readyTiles()) { if (t.city.surface) out.push(t.city.surface); }
      else if (c.surface) out.push(c.surface);
    }
    return out;
  }
  setRay(x, y) {
    const r = this.app.engine.renderer.domElement.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), this.app.engine.camera);
  }
  raySurface(x, y) {
    this.setRay(x, y);
    const meshes = []; for (const s of this.surfaces()) for (const m of s.meshes()) if (m.visible) meshes.push(m);
    const hit = this.ray.intersectObjects(meshes, false)[0];
    return hit ? { point: hit.point, surf: hit.object.userData.sculpt } : null;
  }
  rayAll(x, y) {
    this.setRay(x, y);
    const hits = this.ray.intersectObjects(this.app.engine.root.children, true).filter(h => !h.object.userData.editorOnly && h.object.visible && (h.object.isMesh));
    if (hits[0]) return hits[0].point.clone();
    const p = new THREE.Vector3(); return this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p) ? p : null;
  }

  // ---------------- entrada ----------------
  bindInput() {
    const dom = this.app.engine.renderer.domElement;
    let id = null, last = null, holdT = null;
    let mpLast = null;
    const down = (e) => {
      if (!this.brushMode) return;
      if (this.mpActive()) {   // pintar sobre una malla (usa sus UV)
        if (e.button > 0 || this._skipBrush) return;
        if (!this.mp || this.mp.g !== this.mpGroup()) { this.mpEnsure().then(() => this.updateShelf()); return; }
        const hit = this.mpRay(e.clientX, e.clientY); if (!hit) return;
        id = e.pointerId; mpLast = [e.clientX, e.clientY]; this.mpBegin(); this.mpDabHit(hit); this.mpCursor(hit); this.uv?.draw(); return;
      }
      if (id !== null) { this.endStroke(); id = null; return; }   // segundo dedo: navegar
      const hit = this.raySurface(e.clientX, e.clientY);
      if (!hit) return;
      if (this.pickHeight) { this.S.levelH = Math.round(hit.point.y * 10) / 10; this.pickHeight = false; this.app.ui.toast(`Altura: ${this.S.levelH} m`); this.app.ui.renderInspector(); return; }
      id = e.pointerId; last = hit.point.clone();
      this.beginStroke(hit); this.dabAt(hit.point);
      clearInterval(holdT);
      if (this.tab === 'esculpir' && SCULPT_TOOLS[this.S.tool]?.hold) holdT = setInterval(() => { if (id !== null && last) this.dabAt(last); }, 70);
    };
    const move = (e) => {
      if (!this.active) return;
      if (this.brushMode && this.mpActive()) {
        const hv = this.mpRay(e.clientX, e.clientY); if (hv) this.mpCursor(hv); else this.cursor.visible = false;
        if (e.pointerId !== id || !mpLast) return;
        const dx = e.clientX - mpLast[0], dy = e.clientY - mpLast[1], n = Math.min(24, Math.max(1, Math.floor(Math.hypot(dx, dy) / 4)));
        for (let i = 1; i <= n; i++) this.mpDabHit(this.mpRay(mpLast[0] + dx * i / n, mpLast[1] + dy * i / n));
        mpLast = [e.clientX, e.clientY]; this.uv?.draw(); return;
      }
      if (this.brushMode && e.pointerType === 'mouse' && id === null) { const hv = this.raySurface(e.clientX, e.clientY); if (hv) this.showCursorAt(hv.point, this.tab === 'pintar' ? this.P.radius : this.S.radius); }
      if (e.pointerId !== id) return;
      const hit = this.raySurface(e.clientX, e.clientY); if (!hit) return;
      const R = this.tab === 'pintar' ? this.P.radius : this.S.radius, step = Math.max(0.2, R * 0.28), d = hit.point.distanceTo(last);
      if (d < step) { this.showCursorAt(hit.point, R); return; }
      const n = Math.min(12, Math.floor(d / step));
      for (let i = 1; i <= n; i++) this.dabAt(last.clone().lerp(hit.point, i / n));
      last = hit.point.clone();
    };
    const up = (e) => { if (e.pointerId !== id) return; id = null; clearInterval(holdT); if (mpLast) { mpLast = null; this.mpEnd(); this.uv?.draw(); return; } this.endStroke(); };
    dom.addEventListener('pointerdown', down, true);
    dom.addEventListener('pointermove', move, true);
    dom.addEventListener('pointerup', up, true);
    dom.addEventListener('pointercancel', up, true);
    window.addEventListener('keydown', (e) => {
      if (!this.active || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && (this.tab === 'esculpir' || this.tab === 'pintar')) { e.preventDefault(); e.stopImmediatePropagation(); this.undoLast(); }
    }, true);
  }

  // ---------------- trazos (esculpir / pintar) ----------------
  beginStroke(hit) {
    this.stroke = { type: this.tab, surfs: new Map(), touched: new Set() };
    if (this.tab === 'esculpir' && this.S.tool === 'aplanar') {   // altura media bajo el pincel al empezar
      const s = hit.surf, l = s.root.worldToLocal(hit.point.clone()); let sum = 0, n = 0;
      for (let a = 0; a < 8; a++) { const r = this.S.radius * 0.6; sum += s.getH(l.x + Math.cos(a) * r, l.z + Math.sin(a) * r); n++; }
      this.S.flatH = (sum / n + s.getH(l.x, l.z)) / 2;
    }
  }
  dabAt(p) {
    const st = this.stroke; if (!st) return;
    const R = this.tab === 'pintar' ? this.P.radius : this.S.radius;
    this.showCursorAt(p, R);
    for (const s of this.surfaces()) {
      const l = s.root.worldToLocal(p.clone());
      if (!s.contains(l.x, l.z, R)) continue;
      if (!st.surfs.has(s)) st.surfs.set(s, this.tab === 'pintar' ? [] : new Map());
      if (this.tab === 'esculpir') {
        const rect = sculptDab(s.hf, (x, z) => s.getH(x, z), l.x, l.z, this.S, st.surfs.get(s));
        if (rect) { s.markDirty(rect); st.touched.add(s); }
      } else if (s.paint) {
        if (paintDab(s.paint, l.x, l.z, this.P, st.surfs.get(s))) { s._texDirty = true; st.touched.add(s); }
      }
    }
  }
  endStroke() {
    const st = this.stroke; if (!st) return; this.stroke = null;
    for (const s of st.touched) { s.flush(true); if (s.paint && s._texDirty) { s.paint.tex.needsUpdate = true; s._texDirty = false; } s.scheduleSave(); }
    if (st.touched.size) { this.undo.push(st); if (this.undo.length > 25) this.undo.shift(); this.updateHud(); }
  }
  undoLast() {
    if (this.mpActive() && this.mp) { if (!this.mpUndo()) this.app.ui.toast('Nada que deshacer en la pintura'); return; }
    const st = this.undo.pop(); if (!st) return this.app.ui.toast('Nada que deshacer en el terreno');
    for (const [s, data] of st.surfs) {
      if (st.type === 'esculpir') {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const [k, v] of data) { s.hf.h[k] = v; const i = k % s.hf.cols, j = Math.floor(k / s.hf.cols), x = s.hf.x0 + i * s.hf.cell, z = s.hf.z0 + j * s.hf.cell; x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
        if (data.size) { s.markDirty([x0, z0, x1, z1]); s.flush(true); }
      } else {
        for (let i = data.length - 1; i >= 0; i--) s.paint.ctx.putImageData(data[i].img, data[i].x, data[i].y);
        s.paint.tex.needsUpdate = true;
      }
      s.scheduleSave();
    }
    this.updateHud();
  }
  frame() {
    if (!this.active) return;
    if (this.stroke) for (const s of this.stroke.touched) { s.flush(false); if (s._texDirty) { s.paint.tex.needsUpdate = true; s._texDirty = false; } }
    if (this.tab === 'malla' && this.overlay.children.length) this.syncOverlayMatrix();
  }
  showCursorAt(p, R) {
    const c = this.cursor, a = c.geometry.attributes.position, surfs = this.surfaces();
    const hAt = (x, z) => { for (const s of surfs) { const l = s.root.worldToLocal(new THREE.Vector3(x, 0, z)); if (s.contains(l.x, l.z)) return s.getH(l.x, l.z) + s.root.getWorldPosition(new THREE.Vector3()).y; } return p.y; };
    for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2, x = p.x + Math.cos(t) * R, z = p.z + Math.sin(t) * R; a.setXYZ(i, x, hAt(x, z) + 0.15, z); }
    a.needsUpdate = true; c.visible = true;
    c.material.color.set(this.tab === 'pintar' ? 0x66ddff : this.S.tool === 'bajar' ? 0xff6655 : 0xffd24a);
  }

  // ---------------- malla editable ----------------
  get meshG() { const g = this.app.objects.get(this.app.selected); return g?.userData.entity?.type === 'malla' ? g : null; }
  setMeshMode(m) { this.M.mode = m; this.M.sel.clear(); this.refreshMesh(); this.updateShelf?.(); this.app.ui.renderInspector(); }
  clearOverlay() { for (const o of [...this.overlay.children]) { this.overlay.remove(o); o.geometry?.dispose(); o.material?.dispose(); } }
  syncOverlayMatrix() { const g = this.meshG; if (g) { g.updateWorldMatrix(true, false); this.overlay.matrix.copy(g.matrixWorld); this.overlay.matrixAutoUpdate = false; this.overlay.matrixWorldNeedsUpdate = true; } }
  refreshMesh() {
    this.clearOverlay();
    const g = this.meshG, ed = this.app.editor;
    if (!this.active || this.tab !== 'malla' || !g) { if (this.active && this.tab === 'malla') ed.attach(null); return; }
    const m = g.userData.entity.mesh, M = this.M, sel = M.sel;
    // aristas
    const E = MD.edges(m), ep = [], es = [];
    for (const [a, b] of E) { const on = M.mode === 'arista' ? sel.has(a + '_' + b) : M.mode === 'vertice' ? sel.has(a) && sel.has(b) : false; (on ? es : ep).push(...MD.V(m, a), ...MD.V(m, b)); }
    const line = (arr, col) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.85 })); l.renderOrder = 997; this.overlay.add(l); };
    if (ep.length) line(ep, 0x111111); if (es.length) line(es, 0xff9a1a);
    if (m.seams?.length) { const sp = []; for (const k of m.seams) { const [a, b] = k.split('_').map(Number); if (a * 3 < m.v.length && b * 3 < m.v.length) sp.push(...MD.V(m, a), ...MD.V(m, b)); } if (sp.length) line(sp, 0xff2a2a); }   // costuras UV en rojo
    // vértices
    if (M.mode === 'vertice') {
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(m.v, 3));
      const cols = new Float32Array(m.v.length); for (let i = 0; i < m.v.length / 3; i++) { const on = sel.has(i); cols[i * 3] = on ? 1 : 0.1; cols[i * 3 + 1] = on ? 0.6 : 0.1; cols[i * 3 + 2] = on ? 0.1 : 0.1; }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, vertexColors: true, depthTest: false })); pts.renderOrder = 998; this.overlay.add(pts);
    }
    // caras seleccionadas
    if (M.mode === 'cara' && sel.size) {
      const sub = { v: m.v, f: [...sel].map(i => m.f[i]).filter(Boolean) };
      const fg = MD.meshGeometry(sub);
      const fm = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: 0xff9a1a, transparent: true, opacity: 0.35, depthTest: false, side: THREE.DoubleSide })); fm.renderOrder = 996; this.overlay.add(fm);
    }
    this.syncOverlayMatrix();
    // gizmo sobre el centro de la selección
    const vs = MD.vertsFromSel(m, M.mode, sel);
    if (vs.length) {
      const c = new THREE.Vector3(); for (const i of vs) c.add(new THREE.Vector3(...MD.V(m, i))); c.divideScalar(vs.length);
      g.updateWorldMatrix(true, false); c.applyMatrix4(g.matrixWorld);
      this.pivot.position.copy(c); this.pivot.rotation.set(0, 0, 0); this.pivot.scale.set(1, 1, 1); this.pivot.updateMatrixWorld();
      ed.attach(this.pivot);
    } else ed.attach(null);
    this.uv?.draw();
  }
  meshTap(x, y) {
    const g = this.meshG; if (!g) return false;
    const m = g.userData.entity.mesh, M = this.M, cam = this.app.engine.camera, r = this.app.engine.renderer.domElement.getBoundingClientRect();
    g.updateWorldMatrix(true, false);
    const scr = (i) => { const p = new THREE.Vector3(...MD.V(m, i)).applyMatrix4(g.matrixWorld).project(cam); return [(p.x + 1) / 2 * r.width + r.left, (1 - p.y) / 2 * r.height + r.top, p.z]; };
    let pick = null;
    if (M.mode === 'vertice') {
      let bd = 30; for (let i = 0; i < m.v.length / 3; i++) { const [sx, sy, sz] = scr(i); if (sz > 1) continue; const d = Math.hypot(sx - x, sy - y); if (d < bd) { bd = d; pick = i; } }
    } else if (M.mode === 'arista') {
      let bd = 22;
      for (const [a, b] of MD.edges(m)) {
        const A = scr(a), B = scr(b); if (A[2] > 1 || B[2] > 1) continue;
        const dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - A[0]) * dx + (y - A[1]) * dy) / L));
        const d = Math.hypot(x - A[0] - dx * t, y - A[1] - dy * t); if (d < bd) { bd = d; pick = a + '_' + b; }
      }
    } else {
      this.setRay(x, y);
      const mesh = g.children.find(o => o.userData.pickMesh) || g.children.find(o => o.userData.editMesh), hit = mesh && this.ray.intersectObject(mesh, false)[0];
      if (hit) pick = mesh.geometry.userData.triFace?.[hit.faceIndex] ?? null;
    }
    if (pick === null) { if (!M.sel.size) return false; if (!M.add) { M.sel.clear(); this.refreshMesh(); this.app.ui.renderInspector(); } return true; }
    if (M.add) { M.sel.has(pick) ? M.sel.delete(pick) : M.sel.add(pick); } else { M.sel.clear(); M.sel.add(pick); }
    this.refreshMesh(); this.app.ui.renderInspector();
    return true;
  }
  beginVertDrag() {
    const g = this.meshG; if (!g) return;
    const m = g.userData.entity.mesh;
    this._drag = { verts: MD.vertsFromSel(m, this.M.mode, this.M.sel), orig: m.v.slice(), p0: this.pivot.position.clone(), q0: this.pivot.quaternion.clone(), s0: this.pivot.scale.clone(), inv: g.matrixWorld.clone().invert(), mw: g.matrixWorld.clone() };
  }
  dragVerts() {
    const D = this._drag, g = this.meshG; if (!D || !g) return;
    const m = g.userData.entity.mesh, P = this.pivot, snap = this.app.editor.snap;
    const dq = P.quaternion.clone().multiply(D.q0.clone().invert()), ds = P.scale.clone().divide(D.s0), v = new THREE.Vector3();
    for (const i of D.verts) {
      v.set(D.orig[i * 3], D.orig[i * 3 + 1], D.orig[i * 3 + 2]).applyMatrix4(D.mw).sub(D.p0).multiply(ds).applyQuaternion(dq).add(P.position).applyMatrix4(D.inv);
      if (snap && this.app.editor.mode === 'translate') { v.x = Math.round(v.x * 4) / 4; v.y = Math.round(v.y * 4) / 4; v.z = Math.round(v.z * 4) / 4; }
      m.v[i * 3] = v.x; m.v[i * 3 + 1] = v.y; m.v[i * 3 + 2] = v.z;
    }
    this.rebuildMeshVisual(g, false);
  }
  endVertDrag() { if (!this._drag) return; this._drag = null; this.commitMesh(); }
  rebuildMeshVisual(g, overlay = true) {
    const d = g.userData.entity, mesh = g.children.find(o => o.userData.editMesh); if (!mesh) return;
    const old = mesh.geometry; mesh.geometry = MD.meshGeometry(MD.evaluate(d), 1); old.dispose();
    const mats = objectMaterials(d); mesh.material = mesh.geometry.groups.length ? mats : mats[0];   // ranuras de material por cara
    // malla base invisible para tocar caras cuando hay modificadores
    let pick = g.children.find(o => o.userData.pickMesh);
    const mods = d.modifiers?.some(x => x.on !== false);
    if (mods && !pick) { pick = new THREE.Mesh(MD.meshGeometry(d.mesh, 1), new THREE.MeshBasicMaterial({ visible: false })); pick.userData.pickMesh = true; pick.userData.editorOnly = true; g.add(pick); }
    else if (pick && !mods) { g.remove(pick); pick.geometry.dispose(); pick.material.dispose(); pick = null; }
    else if (pick) { pick.geometry.dispose(); pick.geometry = MD.meshGeometry(d.mesh, 1); }
    if (overlay) this.refreshMesh(); else { this.clearOverlay(); const E = MD.edges(d.mesh), ep = []; for (const [a, b] of E) ep.push(...MD.V(d.mesh, a), ...MD.V(d.mesh, b)); const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(ep, 3)); const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xff9a1a, depthTest: false })); l.renderOrder = 997; this.overlay.add(l); this.syncOverlayMatrix(); }
  }
  commitMesh() {
    const g = this.meshG; if (!g) return;
    if (this._uvSnap) { MD.uvRestore(g.userData.entity.mesh, this._uvSnap); this._uvSnap = null; }   // las caras que no cambiaron conservan sus UV y costuras
    this.rebuildMeshVisual(g, true); this.app.changed(); this.app.ui.renderInspector(); this.uv?.draw();
  }
  meshOp(op) {
    const g = this.meshG; if (!g) return this.app.ui.toast('Selecciona una malla editable');
    const d = g.userData.entity, m = d.mesh, M = this.M;
    const faces = MD.facesFromSel(m, M.mode, M.sel), verts = MD.vertsFromSel(m, M.mode, M.sel);
    if (!['todo', 'nada', 'invertir', 'conectado', 'suavizar'].includes(op)) this._uvSnap = MD.uvSnapshot(m);
    const need = (n, what) => { if (n) return true; this.app.ui.toast('Selecciona ' + what + ' primero'); return false; };
    switch (op) {
      case 'todo': M.sel = new Set(M.mode === 'cara' ? m.f.map((_, i) => i) : M.mode === 'vertice' ? [...Array(m.v.length / 3).keys()] : MD.edges(m).map(([a, b]) => a + '_' + b)); break;
      case 'nada': M.sel.clear(); break;
      case 'extruir': if (!need(faces.length, 'caras')) return; MD.extrude(m, faces, M.dist); M.mode = 'cara'; M.sel = new Set(faces); break;
      case 'inset': if (!need(faces.length, 'caras')) return; MD.inset(m, faces, 0.25); M.mode = 'cara'; M.sel = new Set(faces); break;
      case 'subdividir': MD.subdivide(m, faces.length ? faces : m.f.map((_, i) => i)); M.sel.clear(); break;
      case 'borrar': if (M.mode === 'cara') { if (!need(faces.length, 'caras')) return; MD.removeFaces(m, faces); } else { if (!need(verts.length, 'vértices o aristas')) return; MD.removeVerts(m, verts); } M.sel.clear(); break;
      case 'unir': if (!need(verts.length > 1, 'dos o más vértices')) return; MD.mergeVerts(m, verts); M.sel.clear(); break;
      case 'rellenar': if (!need(verts.length > 2, 'tres o más vértices')) return; MD.fill(m, verts); M.mode = 'cara'; M.sel = new Set([m.f.length - 1]); break;
      case 'voltear': MD.flip(m, faces.length ? faces : m.f.map((_, i) => i)); break;
      case 'duplicar': if (!need(faces.length, 'caras')) return; M.mode = 'cara'; M.sel = new Set(MD.duplicateFaces(m, faces)); break;
      case 'invertir': { const all = M.mode === 'cara' ? m.f.map((_, i) => i) : M.mode === 'vertice' ? [...Array(m.v.length / 3).keys()] : MD.edges(m).map(([a, b]) => a + '_' + b); M.sel = new Set(all.filter(k => !M.sel.has(k))); break; }
      case 'conectado': { if (!need(faces.length || verts.length, 'algo')) return; const fs = MD.linkedFaces(m, faces.length ? faces : m.f.map((f, i) => f.some(v => verts.includes(v)) ? i : -1).filter(i => i >= 0)); if (M.mode === 'cara') M.sel = new Set(fs); else { const vs = new Set(fs.flatMap(fi => m.f[fi])); M.sel = M.mode === 'vertice' ? vs : new Set(MD.edges(m).filter(([a, b]) => vs.has(a) && vs.has(b)).map(([a, b]) => a + '_' + b)); } break; }
      case 'suavizar': MD.smoothVerts(m, verts.length ? verts : [...Array(m.v.length / 3).keys()], 0.5, 1); break;
      case 'espejoX': case 'espejoY': case 'espejoZ': MD.mirror(m, { espejoX: 0, espejoY: 1, espejoZ: 2 }[op]); M.sel.clear(); break;
      case 'biselar': { const ek = this.bevelEdgesFromSel(); if (!need(ek.length, 'aristas (o caras)')) return; const s = new THREE.Vector3(); g.getWorldScale(s); M.sel = new Set(MD.bevelEdges(m, ek, (M.bevel || 0.1) / (((Math.abs(s.x) + Math.abs(s.y) + Math.abs(s.z)) / 3) || 1))); M.mode = 'cara'; break; }
      case 'unirDist': { const n = MD.mergeByDistance(m, 0.01, verts.length ? verts : null); this.app.ui.toast(n ? `${n} vértice(s) unidos` : 'No había vértices duplicados'); M.sel.clear(); break; }
    }
    if (m.f.length === 0) { MD.addBox(m, -0.5, 0, -0.5, 0.5, 1, 0.5); this.app.ui.toast('La malla quedó vacía: se puso un cubo'); }
    this.commitMesh();
  }
  async convertSelected() {
    const app = this.app, g = app.objects.get(app.selected); if (!g) return app.ui.toast('Selecciona un objeto');
    const d = g.userData.entity;
    if (d.type === 'malla') return app.ui.toast('Ya es una malla editable');
    const r = await this.aMalla(g); if (!r) return;
    this.setTab('malla');
    app.ui.toast(`Convertido: ${r.v} vértices · ${r.f} caras`);
  }
  /** convierte una figura en malla editable (el mismo objeto: conserva id, material, física, lógica e hijos) */
  async aMalla(g) {
    const app = this.app, d = g?.userData.entity; if (!d || d.type === 'malla') return null;
    g.updateWorldMatrix(true, true);
    const inv = g.matrixWorld.clone().invert(), out = { v: [], f: [] };
    g.traverse(o => {
      if (!o.isMesh || o.userData.editorOnly || !o.geometry?.attributes.position) return;
      const geo = o.geometry.clone(); geo.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      // la escala del objeto se hornea en los vértices
      geo.scale(g.scale.x, g.scale.y, g.scale.z);
      const part = MD.fromGeometry(geo), off = out.v.length / 3; out.v.push(...part.v); out.f.push(...part.f.map(f => f.map(i => i + off))); geo.dispose();
    });
    if (!out.f.length) { app.ui.toast('Este objeto no tiene caras que editar'); return null; }
    try { MD.smartProject(out, out.f.map((_, i) => i)); } catch (e) { console.warn('UV automáticas', e); }   // v3.21: nace con UV (para pintarla o ajustarla en UV)
    // Se convierte EL MISMO objeto: conserva su id (la lógica y los cables que lo
    // nombran siguen funcionando), su material (antes se creaba uno nuevo en cada
    // conversión), su física, sus etiquetas, sus hijos y su lugar en la jerarquía.
    const base = defaultData('malla', {});
    const tieneHijos = app.tree.descendants(d.id).length > 0;
    if (tieneHijos) {   // con hijos la escala no se hornea: cambiarla movería a los hijos
      const s = g.scale; for (let i = 0; i < out.v.length; i += 3) { out.v[i] /= s.x || 1; out.v[i + 1] /= s.y || 1; out.v[i + 2] /= s.z || 1; }
    }
    const antes = { type: d.type };
    for (const k of Object.keys(d)) if (!(k in base) && !['id', 'name', 'parent', 'mats', 'physics', 'tags', 'logic', 'events', 'fsm', 'animator', 'shadow', 'visible', 'solid', 'pos', 'rot', 'scl', 'tag'].includes(k)) delete d[k];
    Object.assign(d, { type: 'malla', mesh: out, tile: d.tile ?? 1, texture: d.texture || '', solid: d.solid !== false });
    if (!tieneHijos) d.scl = [1, 1, 1];
    if (!Array.isArray(d.mats) || !d.mats.length || d.mats.some(id => MAT.getMat(id)?.isDefault)) MAT.materialAlCrear(d);
    if (!Array.isArray(d.mats) || !d.mats.length) MAT.ensureMats(d);
    d.texture = '';   // la textura ya vive en el material
    await app.updateEntity(d.id, { rebuild: true });
    app.select(d.id);
    window.nxLog?.('a malla', `${antes.type} → malla · ${d.name}`);
    return { v: out.v.length / 3, f: out.f.length };
  }

  // ---------------- modificadores ----------------
  modifiersGroup(g) {
    const d = g.userData.entity, list = d.modifiers || (d.modifiers = []);
    const redo = () => { this.rebuildMeshVisual(g, this.active && this.tab === 'malla'); this.app.changed(); this.app.ui.renderInspector(); };
    const AXES = [{ value: 0, label: 'X' }, { value: 1, label: 'Y' }, { value: 2, label: 'Z' }];
    const rows = list.map((md, i) => {
      const def = MD.MODIFIERS[md.type]; if (!def) return null;
      const params = md.type === 'espejo' ? cell('Eje', select(AXES, md.eje | 0, (v) => { md.eje = +v; redo(); }))
        : md.type === 'subdividir' ? cell('Niveles', select([1, 2, 3].map(n => ({ value: n, label: String(n) })), md.niveles || 1, (v) => { md.niveles = +v; redo(); }))
        : cell('Grosor', num(md.grosor ?? 0.1, (v) => { md.grosor = v; redo(); }, 0.02), h('span', { class: 'val' }, 'm'));
      return h('div', { class: 'wmod' + (md.on === false ? ' off' : '') },
        h('div', { class: 'wmod-h' }, chk(md.on !== false, (v) => { md.on = v; redo(); }), h('b', {}, `${def.icon} ${def.name}`),
          h('span', { class: 'wmod-b' },
            btn('↑', () => { if (i > 0) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; redo(); } }, 'mini'),
            btn('↓', () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; redo(); } }, 'mini'),
            btn('Aplicar', () => { MD.applyModifiers(d, i); this.M.sel.clear(); redo(); this.app.ui.toast(`${def.name} aplicado a la malla`); }, 'mini'),
            btn('✕', () => { list.splice(i, 1); redo(); }, 'mini red'))),
        params);
    });
    const fin = MD.evaluate(d);
    return group('🔧 Modificadores',
      ...rows,
      cell('Agregar', select([{ value: '', label: '＋ Elegir…' }, ...Object.entries(MD.MODIFIERS).map(([k, m]) => ({ value: k, label: `${m.icon} ${m.name}` }))], '', (v) => { if (!v) return; list.push(MD.newModifier(v)); redo(); })),
      h('div', { class: 'gf' }, list.length ? `Resultado: ${fin.v.length / 3} vértices · ${fin.f.length} caras. Editas la malla base (las líneas negras); el resultado se actualiza solo. "Aplicar" lo vuelve permanente.` : 'Los modificadores cambian la forma sin tocar la malla base: Espejo copia la mitad al otro lado, Subdivisión suave redondea y Grosor da volumen a superficies planas.'));
  }

  // ---------------- arquitectura ----------------
  archParams(kind) { return (this.A.params[kind] ||= { ...MD.ARCH[kind].params }); }
  async placeArch() {
    const app = this.app, k = this.A.kind, p = this.archParams(k);
    const at = this.A.point || app.editor.orbit.target.clone();
    if (app.editor.snap) { at.x = Math.round(at.x * 4) / 4; at.z = Math.round(at.z * 4) / 4; }
    const nd = defaultData('malla', { name: MD.ARCH[k].name, pos: [at.x, at.y, at.z].map(v => Math.round(v * 100) / 100), mesh: MD.ARCH[k].build(p), texture: ARCH_TEX[k] ?? '', color: ARCH_COL[k] || '#ffffff', solid: true });
    if (k === 'fachada') {   // una ranura de material por parte: frente, costados, molduras, fierro y fondo de los vanos
      const mk = (name, props) => MAT.newMat({ name, ...props }).id;
      nd.mats = [mk('Fachada', { color: '#e9c46a', rough: 0.85 }), mk('Muro', { color: '#d8b45e', rough: 0.9 }), mk('Molduras', { color: '#efe8d8', rough: 0.7 }), mk('Hierro', { color: '#262626', metal: 0.6, rough: 0.5 }), mk('Vanos', { color: '#2c3440', rough: 0.3 })];
      nd.texture = '';
    }
    await app.addEntity(nd, { select: true });
    app.ui.toast(MD.ARCH[k].name + ' colocada: muévela con el gizmo o edítala en "Malla"');
  }
  startWall() { this.A.drawing = true; this.A.pts = []; this.applyNav(); this.updateWallLine(); this.app.ui.renderInspector(); this.app.ui.toast('Toca puntos en el suelo para trazar las paredes'); }
  addWallPoint(p) {
    if (this.app.editor.snap) { p.x = Math.round(p.x * 4) / 4; p.z = Math.round(p.z * 4) / 4; }
    this.A.pts.push(p.clone()); this.updateWallLine(); this.app.ui.renderInspector();
  }
  updateWallLine() {
    const l = this.wallLine, a = l.geometry.attributes.position, pts = this.A.pts;
    pts.slice(0, 100).forEach((p, i) => a.setXYZ(i, p.x, p.y + 0.1, p.z));
    l.geometry.setDrawRange(0, Math.min(100, pts.length)); a.needsUpdate = true; l.visible = this.A.drawing && pts.length > 0;
  }
  cancelWall() { this.A.drawing = false; this.A.pts = []; this.wallLine.visible = false; this.applyNav(); }
  async finishWall(closed) {
    const pts = this.A.pts;
    if (pts.length < 2) return this.app.ui.toast('Faltan puntos (mínimo 2)');
    const o = pts[0], local = pts.map(p => [p.x - o.x, p.z - o.z]);
    const mesh = MD.wallPath(local, this.A.alto, this.A.grosor, closed && pts.length > 2);
    const nd = defaultData('malla', { name: 'Paredes', pos: [o.x, Math.min(...pts.map(p => p.y)), o.z].map(v => Math.round(v * 100) / 100), mesh, texture: 'ladrillo', color: '#ffffff', solid: true });
    this.cancelWall();
    await this.app.addEntity(nd, { select: true });
    this.app.ui.renderInspector();
  }

  // ---------------- barra flotante (siempre visible en el visor) ----------------
  buildHud() {
    const el = h('div', { id: 'wbar', class: 'hidden' });
    document.getElementById('editor-ui').appendChild(el);
    this.hud = el;
  }
  updateHud() {
    const el = this.hud; el.classList.toggle('hidden', !this.active);
    if (!this.active) return;
    el.replaceChildren(
      ...Object.entries(TABS).map(([k, t]) => h('button', { class: 'wb' + (this.tab === k ? ' on' : ''), title: t, onclick: () => this.setTab(k) }, t.split(' ')[0])),
      h('span', { class: 'wsep' }),
      ...(this.tab === 'esculpir' || this.tab === 'pintar' ? [
        h('span', { class: 'wlab' }, this.tab === 'esculpir' ? (SCULPT_TOOLS[this.S.tool]?.icon || '') : '🖌'),
        h('input', { type: 'range', min: 0.5, max: 60, step: 0.5, value: this.tab === 'pintar' ? this.P.radius : this.S.radius, title: 'Radio', oninput: (e) => { (this.tab === 'pintar' ? this.P : this.S).radius = +e.target.value; } }),
        h('input', { type: 'range', min: 0.02, max: 1, step: 0.02, value: this.tab === 'pintar' ? this.P.opacity : this.S.strength, title: 'Fuerza', oninput: (e) => { if (this.tab === 'pintar') this.P.opacity = +e.target.value; else this.S.strength = +e.target.value; } }),
        h('button', { class: 'wb' + (this.nav ? ' on' : ''), title: 'Navegar con un dedo', onclick: () => { this.nav = !this.nav; this.applyNav(); this.updateHud(); } }, '✋'),
        h('button', { class: 'wb', title: 'Deshacer trazo', disabled: !this.undo.length, onclick: () => this.undoLast() }, '↶'),
      ] : []),
      h('button', { class: 'wb' + (this.app.ui.dockOpen('right') ? ' on' : ''), title: 'Panel de propiedades (N)', onclick: () => { this.toggleNPanel(); this.updateHud(); } }, '⚙'),
      h('button', { class: 'wb wx', title: 'Salir del editor de malla (Tab)', onclick: () => this.close() }, '✕'));
  }

  // ---------------- panel (en el Inspector) ----------------
  renderPanel(body) {
    const tabs = h('div', { class: 'wtabs' }, ...Object.entries(TABS).map(([k, t]) => h('button', { class: 'wt' + (this.tab === k ? ' on' : ''), onclick: () => this.setTab(k) }, t)));
    body.append(tabs);
    const surfs = this.surfaces();
    if (this.tab === 'esculpir' || this.tab === 'pintar') {
      if (!surfs.length && !this.mpActive()) body.append(group('Sin terreno', h('p', { class: 'dim' }, 'Esta escena no tiene nada que esculpir. Crea un Terreno o genera un mapa en el Editor de mapas.'), bar(btn('＋ Crear terreno (128 m)', async () => { await this.app.addEntity(defaultData('terreno'), { select: false }); this.app.ui.renderInspector(); }, 'blue'))));
    }
    if (this.tab === 'esculpir') {
      const S = this.S;
      body.append(group('⛰ Pinceles',
        h('div', { class: 'wtools' }, ...Object.entries(SCULPT_TOOLS).map(([k, t]) => h('button', { class: 'wtool' + (S.tool === k ? ' on' : ''), title: t.name, onclick: () => { S.tool = k; this.updateHud(); this.app.ui.renderInspector(); } }, h('b', {}, t.icon), h('small', {}, t.name)))),
        cell('Radio', ...range(S.radius, 0.5, 60, 0.5, (v) => { S.radius = v; this.updateHud(); }, (v) => v.toFixed(1) + ' m')),
        cell('Fuerza', ...range(S.strength, 0.02, 1, 0.02, (v) => { S.strength = v; this.updateHud(); }, (v) => Math.round(v * 100) + '%')),
        cell('Caída', select(Object.entries(FALLOFFS).map(([k, f]) => ({ value: k, label: f.name })), S.falloff, (v) => { S.falloff = v; })),
        S.tool === 'nivelar' ? cell('Altura', num(S.levelH, (v) => { S.levelH = v; }, 0.5), btn('Tomar', () => { this.pickHeight = true; this.app.ui.toast('Toca el terreno para copiar su altura'); }, 'mini')) : null,
        S.tool === 'terrazas' ? cell('Alto de escalón', num(S.terraceH, (v) => { S.terraceH = Math.max(0.25, v); }, 0.25), h('span', { class: 'val' }, 'm')) : null,
        h('div', { class: 'gf' }, 'Un dedo esculpe; dos dedos mueven la cámara (o activa ✋). Subir, Bajar y Ruido siguen actuando si mantienes el dedo quieto. Los cambios se guardan solos.')));
    }
    if (this.tab === 'pintar' && this.mpActive()) {   // pintura de texturas: pincel, color, capas (texpaint.js)
      if (!this.tp.isOpen || this.tp.g !== this.mpGroup()) this.mpEnsure();
      body.append(h('div', { class: 'tp-side tp-endock' }, ...this.tp.secciones()));   // v3.21: con la forma del cajón del Lienzo 2D
      return;
    }
    if (this.tab === 'pintar') {
      const P = this.P;
      body.append(group('🎨 Pintura',
        h('div', { class: 'wtools' }, ...[['material', '▦', 'Material'], ['color', '●', 'Color'], ['borrar', '⌫', 'Borrar']].map(([k, ic, nm]) => h('button', { class: 'wtool' + (P.tool === k ? ' on' : ''), onclick: () => { P.tool = k; this.app.ui.renderInspector(); } }, h('b', {}, ic), h('small', {}, nm)))),
        P.tool === 'material' ? h('div', { class: 'wmats' }, ...Object.entries(PAINT_MATERIALS).map(([k, mm]) => h('button', { class: 'wmat' + (P.mat === k ? ' on' : ''), title: mm.name, onclick: () => { P.mat = k; this.app.ui.renderInspector(); } }, h('img', { src: materialURL(k), alt: '' }), h('small', {}, mm.name)))) : null,
        P.tool === 'color' ? cell('Color', color(P.color, (v) => { P.color = v; })) : null,
        cell('Radio', ...range(P.radius, 0.3, 40, 0.1, (v) => { P.radius = v; this.updateHud(); }, (v) => v.toFixed(1) + ' m')),
        cell('Opacidad', ...range(P.opacity, 0.02, 1, 0.02, (v) => { P.opacity = v; this.updateHud(); }, (v) => Math.round(v * 100) + '%')),
        cell('Dureza del borde', ...range(P.hardness, 0, 0.95, 0.05, (v) => { P.hardness = v; }, (v) => Math.round(v * 100) + '%')),
        P.tool === 'material' ? cell('Escala de textura', ...range(P.scale, 0.25, 4, 0.25, (v) => { P.scale = v; }, (v) => '×' + v)) : null,
        h('div', { class: 'gf' }, '"Borrar" devuelve el suelo original del mapa. La pintura queda guardada en el teléfono.')));
    }
    if (this.tab === 'malla') {
      const g = this.meshG, M = this.M;
      if (!g) {
        const sel = this.app.objects.get(this.app.selected)?.userData.entity;
        body.append(group('◇ Edición de malla',
          h('p', { class: 'dim' }, sel ? `"${sel.name}" no es una malla editable.` : 'Selecciona una malla editable (◇) o conviértela desde un objeto.'),
          bar(sel && sel.type !== 'malla' ? btn('Convertir en malla editable', () => this.convertSelected(), 'blue') : null, btn('＋ Cubo editable', async () => { const at = this.app.editor.orbit.target; await this.app.addEntity(defaultData('malla', { pos: [at.x, at.y, at.z] }), { select: true }); this.refreshMesh(); this.app.ui.renderInspector(); }))));
      } else {
        const m = g.userData.entity.mesh;
        body.append(group('◇ ' + g.userData.entity.name,
          h('div', { class: 'wtools' }, ...[['vertice', '•', 'Vértice'], ['arista', '╱', 'Arista'], ['cara', '■', 'Cara']].map(([k, ic, nm]) => h('button', { class: 'wtool' + (M.mode === k ? ' on' : ''), onclick: () => this.setMeshMode(k) }, h('b', {}, ic), h('small', {}, nm)))),
          cell('Sumar a la selección', chk(M.add, (v) => { M.add = v; })),
          cell('🎮 Panel táctil del mando: mover la vista', chk(!!mando.prefs.panelVista, (v) => { mando.ponerPref('panelVista', v); this.app.ui.toast(v ? 'Panel táctil: un dedo gira, dos dedos desplazan, tocar elige' : 'Panel táctil: mueve el puntero'); })),
          h('div', { class: 'gf' }, `${m.v.length / 3} vértices · ${m.f.length} caras · seleccionado: ${M.sel.size}. Toca para elegir; mueve, rota o escala con el gizmo (W/E/R).`),
          h('b', { class: 'wsub' }, 'Seleccionar'),
          h('div', { class: 'wops' }, ...[['todo', 'Todo (A)'], ['nada', 'Nada (Alt+A)'], ['invertir', 'Invertir (Ctrl+I)'], ['conectado', 'Conectado (L)']].map(([k, nm]) => btn(nm, () => this.meshOp(k))),
            btn('⬚ Caja (B)', () => this.setMeshTool('caja')), btn('⟲ Bucle (Alt+clic)', () => this.setMeshTool('bucle'))),
          h('b', { class: 'wsub' }, 'Modelar'),
          h('div', { class: 'wops' }, ...[['extruir', 'Extruir (E)'], ['inset', 'Inset (I)'], ['subdividir', 'Subdividir'], ['suavizar', 'Suavizar'], ['rellenar', 'Rellenar (F)'], ['unir', 'Unir (M)'], ['unirDist', 'Unir por distancia'], ['duplicar', 'Duplicar (Mayús+D)'], ['voltear', 'Voltear normales'], ['borrar', 'Borrar (X)']].map(([k, nm]) => btn(nm, () => this.meshOp(k), k === 'borrar' ? 'red' : '')),
            btn('✂ Corte en bucle (Ctrl+R)', () => this.setMeshTool('corte'), 'blue'), btn('◢ Biselar (Ctrl+B)', () => this.meshOp('biselar'), 'blue'), btn('🔪 Cuchillo (K)', () => this.setMeshTool('cuchillo'), 'blue')),
          cell('Ancho del bisel', num(M.bevel || 0.1, (v) => { M.bevel = Math.max(0.005, v); }, 0.025), h('span', { class: 'val' }, 'm')),
          cell('Cortes en bucle', num(M.cuts || 1, (v) => { M.cuts = Math.max(1, Math.min(16, Math.round(v))); }, 1)),
          h('b', { class: 'wsub' }, 'Espejo (une la costura)'),
          h('div', { class: 'wops' }, btn('X', () => this.meshOp('espejoX')), btn('Y', () => this.meshOp('espejoY')), btn('Z', () => this.meshOp('espejoZ'))),
          cell('Distancia al extruir', num(M.dist, (v) => { M.dist = v; }, 0.1), h('span', { class: 'val' }, 'm')),
          h('div', { class: 'gf' }, this.kbm ? 'Con teclado: G/R/S mueven, rotan y escalan siguiendo el ratón; X/Y/Z fija el eje y puedes escribir el valor. E extruye y desliza. Tab sale.' : 'Con teclado y ratón conectados aparecen los atajos abajo (G, R, S, E, Ctrl+R…).')));
        body.append(group('🗺 UV y costuras',
          h('div', { class: 'wops' }, ...[['desplegar', '🗺 Desplegar (U)'], ['inteligente', '✨ Inteligente'], ['cubica', '▣ Cúbica'], ['cilindrica', '◍ Cilíndrica'], ['esferica', '◯ Esférica'], ['vista', '👁 Desde la vista'], ['reset', '⬜ Restablecer'], ['costura', '✂ Marcar costura (Ctrl+E)'], ['sinCostura', '⌫ Quitar costura'], ['autoCosturas', '🤖 Costuras automáticas'], ['quitarUV', '↺ Quitar UV']].map(([k, nm]) => btn(nm, () => this.uvOp(k), k === 'desplegar' ? 'blue' : ''))),
          bar(btn(this.uv?.open ? 'Cerrar el editor UV' : '🖼 Abrir el editor UV', () => { this.uv.toggle(); this.app.ui.renderInspector(); })),
          h('div', { class: 'gf' }, `${m.fuv ? m.fuv.filter(Boolean).length + ' cara(s) con UV propias' : 'Sin UV propias (proyección automática)'} · ${(m.seams || []).length} costura(s). Marca costuras en las aristas (rojo) donde quieres "cortar" la piel, y luego Desplegar. Se aplica a las caras elegidas, o a toda la malla.`)));
        body.append(this.modifiersGroup(g));
        body.append(...materialGroup(this.app.ui, g, g.userData.entity));   // materiales y ranuras: asignar a las caras elegidas
      }
    }
    if (this.tab === 'arq') {
      const A = this.A;
      if (A.drawing) {
        body.append(group('✏ Dibujando paredes',
          h('p', {}, `${A.pts.length} punto(s). Toca el suelo para agregar esquinas.`),
          cell('Alto', num(A.alto, (v) => { A.alto = Math.max(0.2, v); }, 0.1), h('span', { class: 'val' }, 'm')),
          cell('Grosor', num(A.grosor, (v) => { A.grosor = Math.max(0.05, v); }, 0.05), h('span', { class: 'val' }, 'm')),
          bar(btn('Terminar', () => this.finishWall(false), 'blue'), btn('Cerrar y terminar', () => this.finishWall(true)), btn('Quitar punto', () => { A.pts.pop(); this.updateWallLine(); this.app.ui.renderInspector(); }), btn('Cancelar', () => { this.cancelWall(); this.app.ui.renderInspector(); }))));
      } else {
        const k = A.kind, p = this.archParams(k), def = MD.ARCH[k];
        const fields = Object.entries(p).map(([key, val]) => {
          const NOMBRES = { altoBajo: 'Alto del 1er piso', anchoVentana: 'Ancho de ventana', altoVentana: 'Alto de ventana', anchoArco: 'Ancho de arco', anchoPuerta: 'Ancho de la puerta', arranque: 'Arranque del arco', paraFoto: 'Frente para una foto', ejesArriba: 'Ejes arriba (m)', ejesAbajo: 'Ejes abajo (m)', local: 'Local bajo 2 arcos', puerta: 'Puerta en el último' };
          const label = NOMBRES[key] || key.charAt(0).toUpperCase() + key.slice(1).replace(/([A-Z])/g, ' $1').toLowerCase().replace('anchovano', 'ancho del vano');
          if (typeof val === 'boolean') return cell(label, chk(val, (v) => { p[key] = v; }));
          if (typeof val === 'string' && /^ejes/.test(key)) return cell(label, txt(val, (v) => { p[key] = v; }, 'parejos (ej.: 1.7, 4, 6.2)'));
          if (key === 'vano') return cell('Vano', select([{ value: 'ninguno', label: 'Ninguno' }, { value: 'puerta', label: 'Puerta' }, { value: 'ventana', label: 'Ventana' }], val, (v) => { p[key] = v; this.app.ui.renderInspector(); }));
          if (k === 'pared' && p.vano === 'ninguno' && /Vano|antepecho/.test(key)) return null;
          return cell(label, num(val, (v) => { p[key] = ['ventanas', 'arcos'].includes(key) ? Math.max(0, Math.round(v)) : Math.max(0.01, v); }, ['peldanos', 'lados', 'tramos', 'ventanas', 'arcos'].includes(key) ? 1 : 0.05));
        });
        body.append(group('🏛 Elementos',
          h('div', { class: 'wtools' }, ...Object.entries(MD.ARCH).map(([kk, a]) => h('button', { class: 'wtool' + (k === kk ? ' on' : ''), onclick: () => { A.kind = kk; this.app.ui.renderInspector(); } }, h('b', {}, a.icon), h('small', {}, a.name)))),
          ...fields,
          h('div', { class: 'gf' }, A.point ? `Se colocará en el punto que tocaste (${A.point.x.toFixed(1)}, ${A.point.z.toFixed(1)}).` : 'Toca la vista para elegir dónde colocarlo (si no, va al centro de la cámara).'),
          bar(btn('＋ Colocar ' + def.name.toLowerCase(), () => this.placeArch(), 'blue'))));
        body.append(group('✏ Paredes a mano',
          h('p', { class: 'dim' }, 'Traza paredes tocando esquinas sobre el suelo, como en un programa de planos.'),
          cell('Alto', num(A.alto, (v) => { A.alto = Math.max(0.2, v); }, 0.1), h('span', { class: 'val' }, 'm')),
          cell('Grosor', num(A.grosor, (v) => { A.grosor = Math.max(0.05, v); }, 0.05), h('span', { class: 'val' }, 'm')),
          bar(btn('Empezar a dibujar', () => this.startWall(), 'blue'))));
      }
      body.append(h('div', { class: 'gf', style: 'padding:6px 8px' }, 'Todo lo que se crea aquí es una malla editable: después puedes mover sus vértices, extruir caras o cambiar su textura en el Inspector.'));
    }
  }
}
for (const src of [MeshWorkspace, MeshPaint]) Object.defineProperties(WorldEditor.prototype, Object.getOwnPropertyDescriptors(src));   // con sus getters
