// Pintar sobre la malla (v3.4): la pintura vive en el editor 2D de texturas (texpaint.js), con capas y pinceles.
// Este módulo solo conecta la vista 3D con ese editor: el cursor sobre la malla y, si se activa
// "Pintar también en la vista 3D", los trazos hechos tocando la malla (se convierten a coordenadas UV).
import * as THREE from 'three';

export const MeshPaint = {
  /** ¿estamos pintando una malla? (Pintar + malla editable elegida) */
  mpActive() { return this.active && this.tab === 'pintar' && this.app.objects.get(this.app.selected)?.userData.entity?.type === 'malla'; },
  mpGroup() { return this.app.objects.get(this.app.selected); },
  /** compatibilidad: el documento abierto en el editor de texturas */
  get mp() { const d = this.tp?.doc; return d && this.tp.g ? { g: this.tp.g, res: d.res, cv: d.comp } : null; },
  async mpEnsure() { if (!this.tp.isOpen || this.tp.g !== this.mpGroup()) await this.tp.open(); return this.mp; },

  // ---------------- rayo sobre la malla ----------------
  mpRay(x, y) {
    const g = this.mpGroup(); if (!g) return null;
    this.setRay(x, y);
    const mesh = g.children.find(o => o.userData.editMesh); if (!mesh) return null;
    const hit = this.ray.intersectObject(mesh, false)[0];
    if (!hit || !hit.uv) return null;
    return { point: hit.point, uv: hit.uv.clone(), face: hit.face, mesh, normal: hit.face.normal.clone().transformDirection(mesh.matrixWorld) };
  },
  /** píxeles de la textura por metro en la cara tocada */
  mpDensity(hit) {
    const res = this.tp?.doc?.res || 1024;
    const geo = hit.mesh.geometry, P = geo.attributes.position, U = geo.attributes.uv, f = hit.face, mw = hit.mesh.matrixWorld;
    const a = new THREE.Vector3().fromBufferAttribute(P, f.a).applyMatrix4(mw), b = new THREE.Vector3().fromBufferAttribute(P, f.b).applyMatrix4(mw), c = new THREE.Vector3().fromBufferAttribute(P, f.c).applyMatrix4(mw);
    const aw = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).length() / 2;
    const ua = [U.getX(f.a), U.getY(f.a)], ub = [U.getX(f.b), U.getY(f.b)], uc = [U.getX(f.c), U.getY(f.c)];
    const au = Math.abs((ub[0] - ua[0]) * (uc[1] - ua[1]) - (uc[0] - ua[0]) * (ub[1] - ua[1])) / 2;
    const d = aw > 1e-9 ? Math.sqrt(au / aw) * res : 0;
    return d > 1e-6 ? d : res / 4;
  },
  // ---------------- trazos desde la vista 3D (opcional) ----------------
  mpBegin() { return this.tp?.begin3d(); },
  mpDabHit(hit) {
    const tp = this.tp; if (!hit || !tp?.doc) return;
    if (tp.tool === 'gotero') { const r = tp.doc.res; tp.setColor(tp.doc.pick(hit.uv.x * r, (1 - hit.uv.y) * r)); return; }
    tp.dab3d(hit.uv.x, hit.uv.y, tp.opt.size);
  },
  mpEnd() { this.tp?.end3d(); this.app.ui.renderInspector(true); },
  mpUndo() { if (!this.tp?.doc) return false; return this.tp.doc.undoStep() && (this.tp.draw(), true); },
  // cursor: anillo apoyado en la superficie (del tamaño del pincel)
  mpCursor(hit) {
    const c = this.cursor, a = c.geometry.attributes.position, n = hit.normal.clone().normalize();
    const t1 = new THREE.Vector3().crossVectors(n, Math.abs(n.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), t2 = new THREE.Vector3().crossVectors(n, t1);
    const R = (this.tp?.opt.size || 20) / this.mpDensity(hit), p = hit.point.clone().addScaledVector(n, 0.01);
    for (let i = 0; i <= 64; i++) { const t = (i / 64) * Math.PI * 2; const q = p.clone().addScaledVector(t1, Math.cos(t) * R).addScaledVector(t2, Math.sin(t) * R); a.setXYZ(i, q.x, q.y, q.z); }
    a.needsUpdate = true; c.geometry.computeBoundingSphere(); c.visible = true; c.material.color.set(this.tp?.tool === 'borrar' ? 0xff6655 : 0x66ddff);
  },
};
