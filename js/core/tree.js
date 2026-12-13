// Jerarquía padre / hijo de la escena.
// Cada objeto guarda su transformación en coordenadas del mundo (así el juego, la física y la
// exportación no cambian) y además `parent`: el id de su padre. Cuando un padre se mueve, gira o
// escala, el mismo cambio se aplica a todos sus descendientes. El Inspector muestra los valores
// locales (relativos al padre), como en los editores de escritorio.
import * as THREE from 'three';

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _e = new THREE.Euler(), _q = new THREE.Quaternion();
const _p = new THREE.Vector3(), _s = new THREE.Vector3();
const r3 = (v) => Math.round(v * 1000) / 1000, r2 = (v) => Math.round(v * 100) / 100;
const deg = THREE.MathUtils.radToDeg, rad = THREE.MathUtils.degToRad;

export function matrixOf(d, out = new THREE.Matrix4()) {
  _e.set(rad(d.rot[0]), rad(d.rot[1]), rad(d.rot[2]));
  return out.compose(_p.fromArray(d.pos), _q.setFromEuler(_e), _s.fromArray(d.scl));
}
function writeTRS(m, d) {
  m.decompose(_p, _q, _s);
  _e.setFromQuaternion(_q);
  d.pos = _p.toArray().map(r3);
  d.rot = [_e.x, _e.y, _e.z].map(v => r2(deg(v)));
  d.scl = _s.toArray().map(r3);
}

export class SceneTree {
  constructor(app) { this.app = app; }
  get objs() { return this.app.objects; }
  ent(id) { return this.objs.get(id)?.userData.entity || null; }
  parentOf(id) { const p = this.ent(id)?.parent; return p && this.objs.has(p) && p !== id ? p : null; }
  children(id) { const out = []; for (const [cid, g] of this.objs) if (g.userData.entity.parent === id && cid !== id) out.push(cid); return out; }
  hasChildren(id) { for (const g of this.objs.values()) if (g.userData.entity.parent === id) return true; return false; }
  descendants(id) { const out = [], st = [id]; while (st.length) { for (const c of this.children(st.pop())) { out.push(c); st.push(c); } } return out; }
  ancestors(id) { const out = []; let p = this.parentOf(id); while (p && !out.includes(p)) { out.push(p); p = this.parentOf(p); } return out; }
  roots() { return [...this.objs.keys()].filter(id => !this.parentOf(id)); }
  /** filas en orden de árbol: [{ id, depth }] (respeta los plegados) */
  rows(folded = new Set()) {
    const out = [], walk = (id, depth) => { out.push({ id, depth }); if (!folded.has(id)) for (const c of this.children(id)) walk(c, depth + 1); };
    for (const id of this.roots()) walk(id, 0);
    return out;
  }
  hiddenByParent(id) { return this.ancestors(id).some(p => this.ent(p)?.visible === false); }

  // ---------- valores locales (Inspector) ----------
  local(d) {
    const p = this.parentOf(d.id); if (!p) return { pos: [...d.pos], rot: [...d.rot], scl: [...d.scl] };
    _inv.copy(matrixOf(this.ent(p))).invert();
    const out = {}; writeTRS(_m.multiplyMatrices(_inv, matrixOf(d)), out); return out;
  }
  setLocal(d, loc) {
    const p = this.parentOf(d.id);
    if (!p) { d.pos = [...loc.pos]; d.rot = [...loc.rot]; d.scl = [...loc.scl]; return; }
    writeTRS(_m.multiplyMatrices(matrixOf(this.ent(p)), matrixOf(loc)), d);
  }

  // ---------- propagación ----------
  /** guarda la matriz actual de cada objeto como punto de partida (tras cargar o deshacer) */
  resync() { for (const g of this.objs.values()) { g.updateMatrix(); g.userData._m = (g.userData._m || new THREE.Matrix4()).copy(g.matrix); } }
  /**
   * Si el objeto se movió desde la última vez, mueve igual a sus descendientes.
   * writeEntity: también actualiza los datos guardados (en el editor; en el juego solo se mueve lo visible).
   */
  propagate(id, writeEntity = true) {
    const g = this.objs.get(id); if (!g) return false;
    g.updateMatrix();
    const last = g.userData._m;
    if (!last) { g.userData._m = g.matrix.clone(); return false; }
    if (last.equals(g.matrix)) return false;
    const desc = this.descendants(id);
    if (desc.length) {
      const delta = _m.multiplyMatrices(g.matrix, _inv.copy(last).invert()).clone();
      for (const cid of desc) {
        const c = this.objs.get(cid); c.updateMatrix();
        const nm = new THREE.Matrix4().multiplyMatrices(delta, c.matrix);
        nm.decompose(c.position, c.quaternion, c.scale);
        c.updateMatrix(); c.userData._m = (c.userData._m || new THREE.Matrix4()).copy(c.matrix);
        if (writeEntity) writeTRS(c.matrix, c.userData.entity);
      }
    }
    last.copy(g.matrix);
    return desc.length > 0;
  }
  /** durante el juego: los padres que se movieron (animación, guiones) arrastran a sus hijos */
  step() { for (const [id, g] of this.objs) if (this.hasChildren(id)) this.propagate(id, false); }

  // ---------- edición ----------
  canParent(id, parent) { return !parent || (parent !== id && !this.ancestors(parent).includes(id)); }
  /** cambia el padre (mantiene la posición en el mundo) y, si se indica, lo ubica antes/después de otro */
  setParent(id, parent, { before = null, after = null } = {}) {
    const d = this.ent(id); if (!d || !this.canParent(id, parent)) return false;
    if (parent) d.parent = parent; else delete d.parent;
    if (before || after) this.move(id, before || after, !!after);
    return true;
  }
  /** reordena: pone `id` justo antes (o después) de `ref` en la lista de objetos */
  move(id, ref, afterRef = false) {
    if (id === ref || !this.objs.has(ref)) return;
    const entries = [...this.objs].filter(([k]) => k !== id), g = this.objs.get(id);
    let i = entries.findIndex(([k]) => k === ref);
    if (afterRef) { const sub = new Set(this.descendants(ref)); i++; while (i < entries.length && sub.has(entries[i][0])) i++; }
    entries.splice(i, 0, [id, g]);
    this.app.objects = new Map(entries);
  }
}
