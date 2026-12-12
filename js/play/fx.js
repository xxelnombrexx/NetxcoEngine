// Efectos de juego reutilizables: impactos de bala, chispas, sangre, polvo de aterrizaje/deslizamiento
// y destello del cañón. Un emisor compartido por tipo (pocos draw calls, ideal para gama baja).
import * as THREE from 'three';
import { Emitter } from '../core/particles.js';
import { QUALITY } from '../core/engine.js';

const CFG = {
  impacto: { max: 60, rate: 0, loop: false, playOnStart: false, life: [0.25, 0.6], speed: [0.6, 2], spread: 70, gravity: -4, drag: 2, size: [0.16, 0.04], color1: '#c8b8a0', color2: '#5a5048', alpha: [0.9, 0], texture: 'cuadrado', additive: false },
  chispas: { max: 50, rate: 0, loop: false, playOnStart: false, life: [0.15, 0.4], speed: [2.5, 5], spread: 55, gravity: -10, drag: 0.5, size: [0.07, 0.02], color1: '#ffffcc', color2: '#ff8800', alpha: [1, 0.2], texture: 'cuadrado', additive: true },
  sangre: { max: 50, rate: 0, loop: false, playOnStart: false, life: [0.3, 0.7], speed: [1, 3], spread: 60, gravity: -12, drag: 0.6, size: [0.14, 0.05], color1: '#d01818', color2: '#500000', alpha: [1, 0.7], texture: 'cuadrado', additive: false },
  polvo: { max: 60, rate: 0, loop: false, playOnStart: false, life: [0.4, 0.9], speed: [0.4, 1.4], spread: 85, gravity: 0.3, drag: 2.5, size: [0.25, 0.6], color1: '#9a8f80', color2: '#5a5550', alpha: [0.45, 0], texture: 'humo', additive: false },
  fogonazo: { max: 16, rate: 0, loop: false, playOnStart: false, life: [0.04, 0.09], speed: [1, 3], spread: 25, gravity: 0, drag: 0, size: [0.35, 0.1], color1: '#ffffff', color2: '#ffaa30', alpha: [1, 0], texture: 'suave', additive: true },
};
const UP = new THREE.Vector3(0, 1, 0);

export class PlayFX {
  constructor(play) {
    this.play = play;
    this.on = play.app.settings.fx?.impacts !== false;
    const q = (QUALITY[play.app.engine.quality] || QUALITY.media).particles;
    this.em = {};
    for (const [k, c] of Object.entries(CFG)) {
      const e = new Emitter(c, Math.max(0.5, q));
      play.app.engine.scene.add(e.points);
      this.em[k] = e;
    }
    this.q = new THREE.Quaternion();
  }
  dirQuat(dir) { return this.q.setFromUnitVectors(UP, dir.clone().normalize()); }
  emit(kind, point, dir, n) { if (!this.on) return; const e = this.em[kind]; e.spawn(Math.max(1, Math.round(n)), point, this.dirQuat(dir)); }
  impact(point, toEye) { this.emit('impacto', point, toEye, 8); this.emit('chispas', point, toEye, 5); }
  blood(point, toEye) { this.emit('sangre', point, toEye, 10); }
  dust(feetPos, amount = 1) { this.emit('polvo', new THREE.Vector3(feetPos.x, feetPos.y + 0.05, feetPos.z), UP, 6 * amount); }
  muzzle(eye, forward) { this.emit('fogonazo', eye.clone().addScaledVector(forward, 0.6).add(new THREE.Vector3(0, -0.18, 0)), forward, 6); }
  update(dt) { for (const e of Object.values(this.em)) e.update(dt, this.play.pos, this.q); }
  dispose() { for (const e of Object.values(this.em)) { this.play.app.engine.scene.remove(e.points); e.dispose(); } this.em = {}; }
}
