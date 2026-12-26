// Ver por dónde se puede caminar (v3.27): pinta en verde el suelo al que llega el elemento elegido (o el jugador, desde su Spawn)
// y dibuja el recorrido de sus bloques "Ir a" y "Seguir una ruta". Usa las mismas cajas y reglas que la partida.
import * as THREE from 'three';
import { CELDA, Mundo, Rejilla, Guia, colisionesDe } from '../play/caminos.js';
import { NON_COLLIDING } from '../play/play.js';
import { MultiCollision } from '../world/surface.js';

const TOPE = 14000, TANDA = 500;   // celdas (unos 2.200 m²) y cuántas se miran por cuadro
const CUERPO = { npc: [0.32, 1.7], enemigo: [0.4, 1.6], spawn: [0.35, 1.7] };

export class VerCaminar {
  constructor(app) {
    this.app = app; this.on = false; this.g = new THREE.Group(); this.g.userData.editorOnly = true; this.g.visible = false; app.engine.scene.add(this.g);
    app.engine.updaters.add(() => this.tick());
    const otra = () => { if (this.on) { clearTimeout(this._t); this._t = setTimeout(() => this.empezar(), 500); } };
    for (const e of ['scene', 'entity', 'transform', 'select']) app.on(e, otra);
  }
  alternar(v = !this.on) {
    this.on = v; this.g.visible = v; if (v) this.empezar(true); else { clearTimeout(this._t); this.limpiar(); }
    this.app.engine.invalidate();
  }
  limpiar() { this.R = null; for (const o of [...this.g.children]) { o.removeFromParent(); o.geometry.dispose(); o.material.dispose(); } }
  /** el elemento cuyos pasos se muestran: el elegido si camina; si no, el último mostrado o el Spawn */
  quien() {
    const O = this.app.objects, s = O.get(this.app.selected), camina = (g) => g && (CUERPO[g.userData.entity.type] || this.bloques(g).length);
    if (camina(s)) return s; const u = O.get(this.ult); if (camina(u)) return u;
    return [...O.values()].find(g => g.userData.entity.type === 'spawn');
  }
  bloques(g) { return (g.userData.entity.logic?.nodes || []).filter(n => n.k === 'hacer' && (n.t === 'ir_a' || n.t === 'ruta') && (!n.target || n.target === 'self')); }
  empezar(avisa = false) {
    this.limpiar(); if (this.app.playing) return;
    const g = this.quien(); if (!g) { if (avisa) this.app.ui.toast('Elige un NPC, un enemigo o pon un Spawn'); return; }
    const d = g.userData.entity, S = { colliders: [], boxOwner: new Map(), dynamic: [], mallas: [], ramps: [], city: null, life: null }, ciudad = [];
    this.app.engine.root.updateMatrixWorld(true);
    for (const o of this.app.engine.root.children) {
      const e = o.userData.entity; if (!e || e.visible === false) continue;
      colisionesDe(o, e, NON_COLLIDING, S);
      if ((e.type === 'mapa' || e.type === 'terreno') && o.userData.city) { o.userData.city.collide.sync(o.userData.city.root); ciudad.push(o.userData.city.collide); }
    }
    { const s = this.app.calles.suelo(); if (s) ciudad.push(s); }
    S.city = ciudad.length > 1 ? new MultiCollision(ciudad) : ciudad[0] || null;
    const [r, alto] = CUERPO[d.type] || [0.4, 1.6], M = new Mundo(S), p = g.position, omite = CUERPO[d.type] ? null : g, y = M.suelo(p.x, p.z, p.y + 0.45, omite);
    this.ult = d.id; this.avisa = avisa;
    if (y === -Infinity) { if (avisa) this.app.ui.toast(`Debajo de "${d.name}" no hay suelo sólido`); return; }
    this.R = new Rejilla(M, p.x, y, p.z, r - 0.02, alto, omite); this.R.inicio.fin = true; this.cola = [this.R.inicio]; this.k = 0; this.M = M; this.d = d; this.S = S; this.tope = false;
    this.lineas(g, y, r, alto, omite); this.app.engine.invalidate();
  }
  tick() {
    if (this.app.playing) { if (this.g.visible) { this.g.visible = false; this.limpiar(); } return; }
    if (this.on && !this.g.visible) { this.g.visible = true; this.empezar(); }
    const R = this.R; if (!R) return;
    let n = 0; const c = this.cola;
    while (this.k < c.length && n < TANDA) { n++; R.vecinas(c[this.k++], (v) => { if (c.length < TOPE) { v.fin = true; c.push(v); } else this.tope = true; }); }
    if (this.k < c.length) return;
    this.R = null; this.pintar(c); this.app.engine.invalidate();
    if (this.avisa) this.app.ui.toast(this.tope ? `Desde "${this.d.name}" se alcanza más de lo que se muestra (tope: ${Math.round(TOPE * CELDA * CELDA)} m²)` : `Desde "${this.d.name}" se alcanzan ${Math.max(1, Math.round(c.length * CELDA * CELDA))} m²`, 3500);
    this.total = c.length; this.avisa = false;
  }
  pintar(celdas) {
    const a = new Float32Array(celdas.length * 12), ix = new Uint32Array(celdas.length * 6), h = CELDA / 2 - 0.025;
    celdas.forEach((n, i) => {
      const y = n.y + 0.04; a.set([n.x - h, y, n.z - h, n.x - h, y, n.z + h, n.x + h, y, n.z + h, n.x + h, y, n.z - h], i * 12);
      ix.set([0, 1, 2, 0, 2, 3].map(q => q + i * 4), i * 6);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setIndex(new THREE.BufferAttribute(ix, 1));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x39d06a, transparent: true, opacity: 0.38, depthWrite: false, fog: false, side: THREE.DoubleSide })); m.renderOrder = 40; m.raycast = () => {}; this.g.add(m);
  }
  /** recorrido de los bloques "Ir a" y "Seguir una ruta" del elemento: verde si llega, rojo si no */
  lineas(g, y0, r, alto, omite) {
    const M = this.M, pos = [], col = [], O = [...this.app.objects.values()], pinta = (l, ok) => { for (let i = 1; i < l.length; i++) { pos.push(l[i - 1].x, l[i - 1].y + 0.12, l[i - 1].z, l[i].x, l[i].y + 0.12, l[i].z); for (let k = 0; k < 2; k++) col.push(...(ok ? [1, 0.85, 0.2] : [1, 0.25, 0.2])); } };
    const va = (de, o) => {   // tramo de `de` hasta el objeto; devuelve dónde termina
      const b = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3()), p = o.position, m = M.libre(p.x, p.y, p.z, r - 0.02, alto, o, Math.max(b.x, b.z, 0) / 2, de); if (!m) { pinta([de, p], false); return null; }
      const l = Guia.camino(M, de, m, r, alto, omite); pinta(l.pts, l.llego); return l.llego ? m : null;
    };
    const uno = (ref) => ref.startsWith('nombre:') ? O.filter(o => o.userData.entity.name === ref.slice(7)) : ref.startsWith('tag:') ? O.filter(o => o.userData.entity.tag === ref.slice(4)) : ref === 'jugador' ? O.filter(o => o.userData.entity.type === 'spawn') : [];
    const de = new THREE.Vector3(g.position.x, y0, g.position.z);
    for (const n of this.bloques(g).slice(0, 6)) {
      const l = uno(String(n.p[n.t === 'ruta' ? 'puntos' : 'lugar'] || '')).filter(o => o !== g); if (!l.length) continue;
      if (n.t === 'ir_a') { l.sort((a, b) => a.position.distanceToSquared(g.position) - b.position.distanceToSquared(g.position)); va(de, l[0]); continue; }
      l.sort((a, b) => a.userData.entity.name.localeCompare(b.userData.entity.name, 'es', { numeric: true }));
      let i = 0, min = Infinity; l.forEach((o, k) => { const q = o.position.distanceToSquared(g.position); if (q < min) { min = q; i = k; } });
      let q = va(de, l[i]); const N = Math.min(l.length, 24), pasos = (n.p.modo || 'vuelta') === 'vuelta' ? N : N - 1 - i;
      if (N > 1) for (let k = 0; k < pasos; k++) { const o = l[(i + k + 1) % l.length]; q = va(q || l[(i + k) % l.length].position.clone(), o); }
    }
    if (!pos.length) return;
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const s = new THREE.LineSegments(f, new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true, fog: false, toneMapped: false })); s.renderOrder = 41; s.raycast = () => {}; this.g.add(s);
  }
}
