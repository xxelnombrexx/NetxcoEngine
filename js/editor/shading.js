// Modos de vista del editor (v3.5), como los tres botones de esfera de un programa 3D:
//  · Sólido: arcilla gris (o el color / la textura del material) con luz de estudio fija; rápido para modelar.
//  · Material: los materiales reales con reflejos de estudio, para revisar metal, rugosidad y pintura.
//  · Render: la escena como se verá en el juego (cielo, niebla, luces, sombras).
// Al jugar siempre se usa Render.
import * as THREE from 'three';

let matcapTex = null;
function matcap() {
  if (matcapTex) return matcapTex;
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
  x.fillStyle = '#1a1a1c'; x.fillRect(0, 0, S, S);
  let g = x.createRadialGradient(S * 0.38, S * 0.32, S * 0.02, S * 0.5, S * 0.5, S * 0.5);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, '#e2e2e4'); g.addColorStop(0.55, '#9a9a9e'); g.addColorStop(0.86, '#4c4c52'); g.addColorStop(1, '#2a2a2e');
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 1, 0, 7); x.fill();
  g = x.createRadialGradient(S * 0.5, S * 0.5, S * 0.4, S * 0.5, S * 0.5, S * 0.5);   // borde con luz de rebote
  g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(190,200,215,.35)');
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 1, 0, 7); x.fill();
  matcapTex = new THREE.CanvasTexture(c); matcapTex.colorSpace = THREE.SRGBColorSpace; return matcapTex;
}

export class ViewShading {
  constructor(app) {
    this.app = app; this.mode = 'material';
    try { const s = JSON.parse(localStorage.getItem('nextco_shading') || '{}'); this.mode = s.mode || 'material'; this.solidColor = s.color || 'material'; } catch { this.solidColor = 'material'; }
    this.cache = new Map(); this._t = 0;
    app.engine.updaters.add((dt) => { this._t += dt; if (this._t > 0.4) { this._t = 0; this.sweep(); } });
  }
  save() { try { localStorage.setItem('nextco_shading', JSON.stringify({ mode: this.mode, color: this.solidColor })); } catch { /* */ } }
  get active() { return this.app.playing ? 'render' : this.mode; }
  set(mode) {
    window.nxLog?.('vista', mode);
    if (mode === this.mode) return;
    this.mode = mode; this.save(); this.apply();
    this.app.ui?.toast({ solido: 'Vista Sólido: formas en gris, rápida para modelar', material: 'Vista Material: materiales con reflejos de estudio y luz pareja', render: 'Vista Render: luces, niebla y sombras como en el juego' }[mode]);
  }
  setSolidColor(c) { this.solidColor = c; this.cache.clear(); this.save(); this.restoreAll(); this.apply(); }
  apply() {
    const a = this.active, app = this.app;
    document.body.dataset.shading = a;
    if (app.world) app.world.solidView = a === 'solido';   // sin niebla
    app.env?.override(a === 'material' ? 'estudio' : a === 'solido' ? 'ninguno' : null, a === 'material' ? 1 : null);
    if (a !== 'solido') this.restoreAll();
    this.sweep(true);
    app.view?.syncShading?.();
  }
  /** material de arcilla para una malla (según "Color en Sólido": gris, material o textura) */
  solidFor(orig) {
    const o = Array.isArray(orig) ? orig[0] : orig;
    let col = '#bdbdc0', map = null;
    if (this.solidColor !== 'gris' && o) { if (o.color) col = '#' + o.color.getHexString(); if (this.solidColor === 'textura' && o.map) map = o.map; }
    const k = col + '|' + (map ? map.uuid : '');
    if (!this.cache.has(k)) { const m = new THREE.MeshMatcapMaterial({ matcap: matcap(), color: col, map }); m.userData.solidMat = true; this.cache.set(k, m); }
    return this.cache.get(k);
  }
  /** cambia (o devuelve) el material de las mallas de los objetos y del mundo */
  sweep() {
    const solid = this.active === 'solido';
    if (!solid && !this._swapped) return;
    this.app.engine.root.traverse(o => this.one(o, solid));   // objetos de la escena, terreno y mapa
    this._swapped = solid;
  }
  one(o, solid) {
    if (!o.isMesh || o.isSprite || o.userData.noShade) return;
    const cur = o.material;
    if (solid) {
      if (cur?.userData?.solidMat || (Array.isArray(cur) && cur[0]?.userData?.solidMat)) return;
      if (!cur || (cur.transparent && !cur.depthWrite) || cur.isShaderMaterial || cur.depthTest === false || o.userData.pickOnly || !o.visible && o.userData.editMesh === undefined) return;
      o.userData.origMat = cur;
      const sm = this.solidFor(cur); o.material = Array.isArray(cur) ? cur.map(() => sm) : sm;
    } else if (o.userData.origMat) { o.material = o.userData.origMat; delete o.userData.origMat; }
  }
  restoreAll() { this.app.engine.root.traverse(o => this.one(o, false)); this._swapped = false; }
}
