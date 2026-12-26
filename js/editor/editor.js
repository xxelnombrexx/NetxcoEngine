// Interacción 3D del editor: cámara orbital, selección por toque y gizmo de transformación
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';

const r3 = (n) => Math.round(n * 1000) / 1000;
const r2 = (n) => Math.round(n * 100) / 100;

export class Editor {
  constructor(app) {
    this.app = app;
    const { camera, renderer, scene } = app.engine;
    this.camera = camera;
    this.dom = renderer.domElement;
    this.enabled = true;
    this.snap = false;

    this.orbit = new OrbitControls(camera, this.dom);
    this.orbit.enableDamping = true;
    this.orbit.dampingFactor = 0.12;
    this.orbit.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    this.orbit.maxPolarAngle = Math.PI * 0.495;
    this.orbit.target.set(0, 0, 0);
    this.orbit.update();

    this.gizmo = new TransformControls(camera, this.dom);
    this.gizmo.setSize(1.25);
    this.gizmoHelper = this.gizmo.getHelper();
    scene.add(this.gizmoHelper);
    this.gizmo.addEventListener('dragging-changed', (e) => {
      this.orbit.enabled = this.enabled && !e.value;
      if (!e.value) this.onGizmoEnd();
    });
    this.gizmo.addEventListener('objectChange', () => this.syncFromObject());
    this.gizmo.addEventListener('mouseDown', () => { this._gizmoUsed = true; });

    this.grid = new THREE.GridHelper(100, 50, 0x5a6678, 0x2a323d);
    this.grid.material.transparent = true;
    this.grid.material.opacity = 0.55;
    this.grid.position.y = 0.002;
    scene.add(this.grid);

    this.ray = new THREE.Raycaster();
    this._down = null;
    this._pointers = 0;
    this.dom.addEventListener('pointerdown', (e) => {
      this._pointers++;
      this._down = this._pointers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null;
    });
    const up = (e) => {
      this._pointers = Math.max(0, this._pointers - 1);
      const d = this._down; this._down = null;
      const used = this._gizmoUsed; this._gizmoUsed = false;
      if (!this.enabled || !d || used || e.type === 'pointercancel') return;
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8 && performance.now() - d.t < 500) this.pick(e.clientX, e.clientY);
    };
    this.dom.addEventListener('pointerup', up);
    this.dom.addEventListener('pointercancel', up);

    app.engine.updaters.add(() => { if (this.enabled) this.orbit.update(); });
  }

  setEnabled(on) {
    this.enabled = on;
    this.orbit.enabled = on;
    this.gizmo.enabled = on;
    this.grid.visible = on;
    if (!on) this.gizmo.detach();
    this.gizmoHelper.visible = on && !!this.gizmo.object;
  }

  attach(g) { if (g && this.enabled) this.gizmo.attach(g); else this.gizmo.detach(); this.gizmoHelper.visible = !!(g && this.enabled); }
  setMode(m) { this.gizmo.setMode(m); }
  get mode() { return this.gizmo.mode; }

  setSnap(on) {
    this.snap = on;
    this.gizmo.setTranslationSnap(on ? 0.5 : null);
    this.gizmo.setRotationSnap(on ? THREE.MathUtils.degToRad(15) : null);
    this.gizmo.setScaleSnap(on ? 0.25 : null);
  }

  syncFromObject() {
    const g = this.gizmo.object; if (!g) return;
    if (g === this.app.traza?.mango) return this.app.traza.mueve();   // punto de una calle
    const d = g.userData.entity; if (!d) return;
    if (this.app.ui?.animRecording(g)) return;   // modo grabación de animación: escribe fotogramas clave
    d.pos = g.position.toArray().map(r3);
    d.rot = [g.rotation.x, g.rotation.y, g.rotation.z].map(v => r2(THREE.MathUtils.radToDeg(v)));
    d.scl = g.scale.toArray().map(r3);
    this.app.tree?.propagate(d.id);   // los hijos acompañan al padre
    this.app.emit('transform', d.id);
  }

  onGizmoEnd() {
    const g = this.gizmo.object; if (!g) return;
    if (g === this.app.traza?.mango) return this.app.traza.fin();
    const d = g.userData.entity; if (!d) return;
    if (this.app.ui?.anim?.recording || this.app.animEd?.grabando(g)) return;
    const rebuild = this.gizmo.mode === 'scale' && d.uvMundo && (d.type === 'cubo' || d.type === 'plano');
    this.app.updateEntity(d.id, { rebuild });
  }

  pick(x, y) {
    const rect = this.dom.getBoundingClientRect();
    const ndc = new THREE.Vector2(((x - rect.left) / rect.width) * 2 - 1, -((y - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    this.ray.camera = this.camera;
    // editor de malla: pinceles, puntos de paredes y selección de vértices/aristas/caras
    if (this.app.worldEd?.handleTap(x, y)) return;
    if (this.app.traza?.toque(x, y)) return;   // dibujando una calle
    const hits = this.ray.intersectObjects(this.app.engine.root.children, true);
    // modo "editar edificio": el toque elige un edificio del mapa
    if (this.app.ui?.pickingBuilding) {
      for (const h of hits) {
        let o = h.object, ent = null;
        while (o && o !== this.app.engine.root) { if (o.userData.entity) ent = o; o = o.parent; }
        if (ent?.userData.entity.type !== 'mapa') continue;
        const p = h.point.clone();
        if (h.face) p.addScaledVector(h.face.normal.clone().transformDirection(h.object.matrixWorld), -0.35);
        this.app.ui.finishPickBuilding(ent, p);
        return;
      }
      this.app.ui.finishPickBuilding(null, null);
      return;
    }
    // modo "colocar" del explorador de recursos: el toque elige el punto de la escena
    if (this.app.ui?.placing) {
      let pt = null;
      for (const h of hits) {
        let o = h.object, ok = !o.userData.editorOnly;
        while (o && o !== this.app.engine.root) { if (!o.visible) { ok = false; break; } o = o.parent; }
        if (ok) { pt = h.point.clone(); break; }
      }
      if (!pt) pt = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()) || this.orbit.target.clone();
      this.app.ui.finishPlace(pt);
      return;
    }
    for (const h of hits) {
      let o = h.object, ent = null, visible = true;
      while (o && o !== this.app.engine.root) {
        if (!o.visible) { visible = false; break; }
        if (o.userData.entity) ent = o;
        o = o.parent;
      }
      if (visible && ent) { this.app.select(ent.userData.entity.id); return; }
    }
    this.app.select(null);
  }

  focus(g) {
    if (!g) return;
    const box = new THREE.Box3().setFromObject(g);
    const c = box.isEmpty() ? g.position.clone() : box.getCenter(new THREE.Vector3());
    const size = box.isEmpty() ? 1 : box.getSize(new THREE.Vector3()).length();
    const dir = this.camera.position.clone().sub(this.orbit.target).normalize();
    this.orbit.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, Math.max(3, size * 1.6));
    this.orbit.update();
  }
}
