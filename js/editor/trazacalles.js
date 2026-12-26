// Dibujar calles (v3.28): se toca el suelo para poner puntos y se arrastran con el dedo, el mouse o el mando.
// Una calle que toca a otra forma un cruce: los cruces se marcan con un rombo y ahí se pone el semáforo.
import * as THREE from 'three';
import { h } from './dom.js';
import { defaultData } from '../core/gameobject.js';
import { destinoSemaforo } from '../game/callesmalla.js';

const TOQUE = 26, IMAN = 3.2;   // px alrededor de un punto que cuentan como tocarlo; metros a los que se pega a otra calle
const r2 = (n) => Math.round(n * 100) / 100, _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class TrazaCalles {
  constructor(app) {
    this.app = app; this.on = false; this.id = null; this.sel = null; this.mas = true; this.libre = false;
    this.root = new THREE.Group(); this.root.name = 'TrazaCalles'; this.root.userData.editorOnly = true; this.root.visible = false; app.engine.scene.add(this.root);
    this.mango = new THREE.Object3D(); this.root.add(this.mango);
    const m = (color) => new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, fog: false, toneMapped: false });
    this.geo = { punto: new THREE.SphereGeometry(1, 14, 10), cruce: new THREE.OctahedronGeometry(1.25) };
    this.mat = { punto: m(0xffffff), paso: m(0x5ab4ff), sel: m(0xffc400), cruce: m(0x35e0c0) };
    this.bar = h('div', { id: 'trazabar', class: 'hidden', role: 'toolbar', 'aria-label': 'Dibujar calles' }); this.tip = h('div', { id: 'traza-tip', class: 'hidden' });
    document.getElementById('editor-ui')?.append(this.bar, this.tip);
    addEventListener('pointerdown', (e) => this.down(e), true); addEventListener('pointermove', (e) => this.move(e), true);
    for (const t of ['pointerup', 'pointercancel']) addEventListener(t, (e) => this.up(e), true);
    app.on('select', (id) => { if (!this.on || this._yo) return; if (id === this.id) this.refrescar(); else if (this.dato(id)) this.abrir(id); else this.salir(); });
    app.on('scene', () => { if (this.on) { if (this.dato(this.id)) this.refrescar(); else this.salir(); } });
    app.engine.updaters.add(() => this.tick());
  }
  g(id = this.id) { return this.app.objects.get(id); }
  dato(id) { const d = this.app.objects.get(id)?.userData.entity; return d?.type === 'calle' ? d : null; }
  get pts() { const c = (this.dato(this.id).calle ||= {}); return (c.pts ||= []); }

  // ---------------- abrir y cerrar ----------------
  abrir(id = this.app.selected) {
    const d = this.dato(id); if (!d) return;
    const antes = this.on; if (antes && this.id !== id) this.limpiaVacia();
    this.on = true; this.id = id; this.sel = this.pts.length ? { i: this.pts.length - 1 } : null;
    if (this.app.selected !== id) this.elige(id);
    if (!antes) { this.app.ui.close?.(); if (this.app.ui.drawer) { this.app.ui.drawer = null; this.app.ui.layout(); } }
    document.body.classList.add('traza-on'); this.root.visible = true; this.refrescar();
  }
  elige(id) { this._yo = true; try { this.app.select(id); } finally { this._yo = false; } }
  /** una calle nueva que quedó con menos de dos puntos no sirve: se quita */
  limpiaVacia() { const d = this.dato(this.id); if (d && (d.calle?.pts || []).length < 2) { this._yo = true; try { this.app.removeEntity(d.id); } finally { this._yo = false; } } }
  salir() {
    if (!this.on) return; const ed = this.app.editor; this.on = false; this.arrastra = null; this.limpiaVacia();
    this.root.visible = false; document.body.classList.remove('traza-on'); this.bar.classList.add('hidden'); this.tip.classList.add('hidden');
    ed.gizmo.enabled = ed.enabled; ed.attach(this.app.objects.get(this.app.selected) || null); this.app.engine.invalidate(); this.app.ui.renderInspector?.(true);
  }
  async nueva() {
    this.limpiaVacia(); const v = this.dato(this.id), d = defaultData('calle', {}), t = this.app.editor.orbit.target;
    if (v) { d.calle = structuredClone(v.calle); d.pos[1] = v.pos[1]; } d.calle.pts = []; d.pos[0] = r2(t.x); d.pos[2] = r2(t.z);
    const n = [...this.app.objects.values()].filter(g => g.userData.entity.type === 'calle').length; d.name = `Calle ${n + 1}`;
    this._yo = true; try { await this.app.addEntity(d, { select: true }); } finally { this._yo = false; }
    this.id = d.id; this.sel = null; this.mas = true; this.refrescar();
  }

  // ---------------- puntos ----------------
  mundo(i, o = new THREE.Vector3()) { const p = this.pts[i], g = this.g(); g.updateMatrixWorld(); return o.set(p[0], 0, p[1]).applyMatrix4(g.matrixWorld); }
  suelo(x, z, y) { const R = this.app.calles; let m = y; for (const g of this.app.objects.values()) { const c = ['terreno', 'mapa'].includes(g.userData.entity.type) && g.userData.city?.collide; if (c) m = Math.max(m, c.heightAt(x, z)); } return m; }
  /** el lugar del suelo que se toca en la pantalla */
  donde(cx, cy) {
    const ed = this.app.editor, r = ed.dom.getBoundingClientRect(), ndc = new THREE.Vector2((cx - r.left) / r.width * 2 - 1, -(cy - r.top) / r.height * 2 + 1); ed.ray.setFromCamera(ndc, ed.camera); ed.ray.camera = ed.camera;
    const T = [...this.app.objects.values()].filter(g => g.visible && ['terreno', 'mapa'].includes(g.userData.entity.type)), hit = T.length ? ed.ray.intersectObjects(T, true).find(q => !q.object.userData.editorOnly) : null; if (hit) return hit.point.clone();
    const y = this.g().position.y, p = ed.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), new THREE.Vector3()); return p && p.distanceTo(ed.camera.position) < 1500 ? p : null;
  }
  /** se pega a otra calle cercana o a una dirección recta */
  iman(p, i, ref) {
    const R = this.app.calles.red; let m = null, d0 = IMAN;
    for (const n of R?.nodos || []) { if (n.brazos.length && n.brazos.every(b => b.e.K.id === this.id)) continue; const d = Math.hypot(n.x - p.x, n.z - p.z); if (d < d0 + 1) { d0 = d; m = n; } }
    if (!m) for (const K of R?.calles || []) { if (K.id === this.id) continue; const c = K.L.cerca(p.x, p.z); if (c.d < d0) { d0 = c.d; m = K.L.en(c.s, {}); } }
    const L = this.pts; if (!m && L.length > 3 && (i === 0 || i === L.length - 1 || i === -1)) { const o = this.mundo(i === 0 ? L.length - 1 : 0, _w); if (Math.hypot(o.x - p.x, o.z - p.z) < IMAN) m = o.clone(); }   // cerrar la vuelta
    if (m) { p.x = m.x; p.z = m.z; return p; }
    if (ref) { const dx = p.x - ref.x, dz = p.z - ref.z, l = Math.hypot(dx, dz), a = Math.atan2(dz, dx), q = Math.round(a / (Math.PI / 4)) * Math.PI / 4; if (l > 2 && Math.abs(a - q) < 0.13) { p.x = ref.x + Math.cos(q) * l; p.z = ref.z + Math.sin(q) * l; } }
    if (this.app.editor.snap) { p.x = Math.round(p.x * 2) / 2; p.z = Math.round(p.z * 2) / 2; }
    return p;
  }
  local(p) { const g = this.g(); g.updateMatrixWorld(); return g.worldToLocal(_v.copy(p)); }
  agregar(p) {
    const L = this.pts, s = this.sel, i = s?.i ?? L.length - 1, alInicio = i === 0 && L.length > 1; this.iman(p, -1, L.length ? this.mundo(i) : null);
    const q = this.local(p), n = [r2(q.x), r2(q.z)], k = alInicio ? 0 : i + 1;
    if (L.length && Math.hypot(L[i][0] - n[0], L[i][1] - n[1]) < 1) return this.app.ui.toast('Ese punto queda encima del anterior');
    if (L.length >= 200) return this.app.ui.toast('Esta calle ya tiene 200 puntos: sigue con una nueva');
    L.splice(k, 0, n); this.sel = { i: k }; this.guarda();
  }
  quitar() {
    const L = this.pts, i = this.sel?.i; if (i === undefined) return this.app.ui.toast('Toca primero un punto de la calle'); if (L.length <= 2) return this.app.ui.toast('Una calle necesita al menos 2 puntos');
    L.splice(i, 1); this.sel = { i: Math.max(0, i - 1) }; this.guarda();
  }
  paso() {
    const i = this.sel?.i; if (i === undefined) return this.app.ui.toast('Toca el punto donde quieres el paso de peatones');
    if (!(this.app.calles.red?.calles.find(k => k.id === this.id)?.c.vereda > 0)) return this.app.ui.toast('Esta calle no tiene vereda: dale ancho en el Inspector');
    if (i === 0 || i === this.pts.length - 1) return this.app.ui.toast('Elige un punto intermedio. En los cruces, los pasos se ponen solos'); const p = this.pts[i]; if (p[2]) p.length = 2; else p[2] = 1; this.guarda();
    if (p[2] && !this.app.calles.armar()?.pasos.some(q => { const o = q.e.eje.en(q.s, {}), m = this.mundo(i); return Math.hypot(o.x - m.x, o.z - m.z) < 5; })) this.app.ui.toast('Aquí no cabe un paso: está muy cerca de un cruce');
  }
  async semaforo() {
    const R = this.app.calles.armar(), s = this.sel, p = s?.n ? s.n : s?.i !== undefined ? this.mundo(s.i) : null; if (!p) return this.app.ui.toast('Toca el cruce (el rombo verde) donde va el semáforo');
    const D = destinoSemaforo(R, p.x, p.z, p.y); if (!D) return this.app.ui.toast('Aquí no hay un cruce. Haz que dos calles se toquen o marca un paso de peatones');
    const ya = this.semaforoDe(D), q = D.n || D.p.e.eje.en(D.p.s, {}); this._yo = true;
    try { if (ya) { this.app.removeEntity(ya.userData.entity.id); this.app.ui.toast('Semáforo quitado'); } else { const d = defaultData('semaforo', {}); d.pos = [r2(q.x), r2(q.y), r2(q.z)]; await this.app.addEntity(d); this.app.ui.toast('Semáforo puesto. Sus tiempos están en el Inspector y en su Lógica'); } } finally { this._yo = false; }
    this.elige(this.id); this.refrescar();
  }
  semaforoDe(D) { const o = D.n || D.p; return [...this.app.objects.values()].find(g => { const s = g.userData.semaforo?.destino; return s && (s.n || s.p) === o; }); }
  guarda() { this.app.updateEntity(this.id); this.refrescar(); }
  siguiente(d = 1) { const n = this.pts.length; if (!n) return; this.sel = { i: ((this.sel?.i ?? -1) + d + n) % n }; this.refrescar(); }

  // ---------------- tocar y arrastrar ----------------
  px(o) { const ed = this.app.editor, r = ed.dom.getBoundingClientRect(); _v.copy(o).project(ed.camera); return _v.z > 1 ? null : [r.left + (_v.x + 1) / 2 * r.width, r.top + (1 - _v.y) / 2 * r.height]; }
  cual(x, y) {
    let m = null, d0 = TOQUE; for (const o of this.root.children) { if (!o.userData.que) continue; const p = this.px(o.position); if (!p) continue; const d = Math.hypot(p[0] - x, p[1] - y) - (o.userData.que.i !== undefined ? 6 : 0); if (d < d0) { d0 = d; m = o.userData.que; } }
    return m;
  }
  down(e) {
    if (!this.on || !this.app.editor.enabled || e.target !== this.app.editor.dom || e.button > 0) return;
    if (this.arrastra) { e.stopImmediatePropagation(); return; }
    const q = this.cual(e.clientX, e.clientY); if (!q) return; e.stopImmediatePropagation();
    this.sel = q; this.arrastra = { id: e.pointerId, x: e.clientX, y: e.clientY, movido: false }; try { e.target.setPointerCapture(e.pointerId); } catch { /* */ } this.refrescar();
  }
  move(e) {
    const A = this.arrastra; if (!A || e.pointerId !== A.id) return; e.stopImmediatePropagation(); if (this.sel?.i === undefined) return;
    if (!A.movido) { if (Math.hypot(e.clientX - A.x, e.clientY - A.y) < 6) return; A.movido = true; if (this.app.history?._t) this.app.history.capture(); }
    const p = this.donde(e.clientX, e.clientY); if (p) this.pon(this.sel.i, p);
  }
  up(e) { const A = this.arrastra; if (!A || e.pointerId !== A.id) return; e.stopImmediatePropagation(); this.arrastra = null; if (A.movido) this.guarda(); }
  pon(i, p) {
    const L = this.pts, v = L[i - 1] ? i - 1 : i + 1; this.iman(p, i, L[v] ? this.mundo(v) : null); const q = this.local(p); L[i][0] = r2(q.x); L[i][1] = r2(q.z);
    this.app.calles.pedir(); this.lugares(); this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  /** un toque en la escena (dedo, mouse o la mira del mando). true si ya se usó */
  toque(x, y) {
    if (!this.on) return false; const q = this.cual(x, y); if (q) { this.sel = q; this.refrescar(); return true; }
    if (this.mas) { const p = this.donde(x, y); if (p) this.agregar(p); return true; }
    return false;   // sin «Añadir», tocar otra calle la elige
  }
  /** el mando mueve el mango con R1 */
  mueve() { if (this.sel?.i !== undefined) { const i = this.sel.i, p = this.local(this.mango.position), L = this.pts; L[i][0] = r2(p.x); L[i][1] = r2(p.z); this.app.calles.pedir(); this.lugares(true); } }
  fin() { if (this.sel?.i !== undefined) { this.pon(this.sel.i, this.mundo(this.sel.i)); this.guarda(); } }

  // ---------------- lo que se ve ----------------
  refrescar() {
    if (!this.on) return; const R = this.app.calles.armar(), quiere = this.pts.map((p, i) => ({ i })); if (this.sel?.i >= quiere.length) this.sel = quiere.length ? { i: quiere.length - 1 } : null;
    for (const n of R?.nodos || []) if (n.brazos.length > 2) quiere.push({ n }); if (this.sel?.n) { const s = this.sel.n, n = R?.nodos.find(o => o.brazos.length > 2 && Math.hypot(o.x - s.x, o.z - s.z) < 1); this.sel = n ? { n } : null; }
    const K = this.root.children.filter(o => o.userData.que); while (K.length > quiere.length) this.root.remove(K.pop());
    quiere.forEach((q, k) => { let o = K[k]; if (!o) { o = new THREE.Mesh(); o.raycast = () => {}; o.renderOrder = 60; this.root.add(o); } o.userData.que = q; o.geometry = q.n ? this.geo.cruce : this.geo.punto; const s = this.sel && (q.n ? q.n === this.sel.n : q.i === this.sel.i); o.material = s ? this.mat.sel : q.n ? this.mat.cruce : this.pts[q.i][2] ? this.mat.paso : this.mat.punto; o.renderOrder = s ? 62 : 60; });
    this.lugares(); this.barra();
    const ed = this.app.editor; ed.gizmo.enabled = false; if (ed.mode !== 'translate') ed.setMode('translate'); if (this.sel?.i !== undefined) ed.gizmo.attach(this.mango); else ed.gizmo.detach(); ed.gizmoHelper.visible = false; this.app.engine.invalidate();
  }
  lugares(mando = false) {
    for (const o of this.root.children) { const q = o.userData.que; if (!q) continue; if (q.n) o.position.set(q.n.x, q.n.y + 0.4, q.n.z); else { this.mundo(q.i, o.position); o.position.y = this.suelo(o.position.x, o.position.z, o.position.y) + 0.3; } }
    if (!mando && this.sel?.i !== undefined) this.mundo(this.sel.i, this.mango.position);
  }
  tick() {
    if (!this.on) return; if (this.app.playing) return this.salir();
    const c = this.app.editor.camera, alto = this.app.editor.dom.clientHeight || 600;
    for (const o of this.root.children) if (o.userData.que) { const k = c.isOrthographicCamera ? (c.top - c.bottom) / c.zoom / alto : 2 * Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * o.position.distanceTo(c.position) / alto; o.scale.setScalar(k * 9); }
  }
  barra() {
    const s = this.sel, D = s && this.app.calles.red && (s.n ? { n: s.n } : null), b = (ic, t, fn, on = false, cls = '') => h('button', { class: 'cx ' + cls + (on ? ' on' : ''), title: t, 'aria-label': t, 'aria-pressed': on ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); fn(); } }, h('i', {}, ic), h('small', {}, t));
    this.bar.replaceChildren(
      b('✚', 'Añadir', () => { this.mas = !this.mas; this.barra(); }, this.mas),
      b('🚶', 'Paso', () => this.paso(), !!(s?.i !== undefined && this.pts[s.i]?.[2])),
      b('🚦', 'Semáforo', () => this.semaforo(), !!(D && this.semaforoDe(D))),
      b('⌫', 'Quitar', () => this.quitar(), false, 'red'), h('span', { class: 'cx-sep' }),
      b('🛣', 'Otra calle', () => this.nueva()), b('✓', 'Listo', () => this.salir()));
    this.bar.classList.remove('hidden'); this.tip.classList.remove('hidden');
    this.tip.textContent = !this.pts.length ? 'Toca el suelo donde empieza la calle' : this.app.calles.red?.nodos.some(n => n.agudo && n.brazos.some(b => b.e.K.id === this.id)) ? '⚠ Aquí dos calles van casi encima una de la otra. Sepáralas o haz que se crucen más de frente' : s?.n ? 'Cruce elegido: 🚦 le pone o le quita el semáforo' : this.mas ? 'Toca el suelo para alargar la calle. Arrastra un punto para moverlo' : 'Arrastra los puntos. Toca otra calle para editarla';
  }
}
