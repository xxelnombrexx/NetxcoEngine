// Física ligera para gama baja: cuerpos AABB (cajas) y esferas (que ruedan visualmente),
// gravedad, rebote, fricción, empuje del jugador, impactos de bala y "sueño" de cuerpos en reposo.
// Paso fijo (30 o 60 Hz según calidad) con máximo 3 sub-pasos por frame.
import * as THREE from 'three';

export const PHYSICS_DEFAULTS = { body: 'dinamico', shape: 'caja', mass: 1, bounce: 0.25, friction: 0.5, gravity: true };
const MAX_BODIES = 48;
const _axis = new THREE.Vector3(), _c = new THREE.Vector3(), _s = new THREE.Vector3();

export class Physics {
  constructor() { this.bodies = []; this.statics = []; this.gravity = -18; this.hz = 60; this.acc = 0; }

  // statics: cajas fijas del nivel (las del juego); los cuerpos crean sus propias cajas
  reset(statics, hz = 60) { this.bodies = []; this.statics = statics; this.hz = hz; this.acc = 0; }

  add(g, d, box) {
    if (this.bodies.length >= MAX_BODIES) return null;
    const p = { ...PHYSICS_DEFAULTS, ...(d.physics || {}) };
    const size = box.getSize(new THREE.Vector3()), center = box.getCenter(new THREE.Vector3());
    const b = {
      g, d, box, half: size.multiplyScalar(0.5), pos: center.clone(), offset: g.position.clone().sub(center), vel: new THREE.Vector3(),
      mass: Math.max(0.05, +p.mass || 1), bounce: +p.bounce || 0, friction: +p.friction || 0, gravity: p.gravity !== false,
      sphere: p.shape === 'esfera', kinematic: p.body === 'cinematico', asleep: false, still: 0, ground: false,
    };
    b.radius = Math.max(b.half.x, b.half.y, b.half.z);
    this.bodies.push(b);
    g.userData.body = b;
    return b;
  }

  wake(b) { if (b) { b.asleep = false; b.still = 0; } }
  impulse(b, v) { if (!b || b.kinematic) return; b.vel.addScaledVector(v, 1 / b.mass); this.wake(b); }

  step(dt) {
    this.acc += dt;
    const h = 1 / this.hz;
    let n = 0;
    while (this.acc >= h && n < 3) { this.sub(h); this.acc -= h; n++; }
    if (n === 3) this.acc = 0;
    for (const b of this.bodies) {
      if (b.kinematic) { b.box.setFromObject(b.g); continue; }
      b.g.position.copy(b.pos).add(b.offset);
      b.g.userData.moved = true;
    }
  }

  sub(h) {
    const B = this.bodies;
    for (const b of B) {
      if (b.kinematic || b.asleep || !b.g.visible) continue;
      if (b.gravity) b.vel.y += this.gravity * h;
      b.vel.multiplyScalar(1 - 0.05 * h);
      b.pos.addScaledVector(b.vel, h);
      b.ground = false;
      for (const s of this.statics) this.solve(b, s.min, s.max, h, null);
      if (this.heightFn) {   // terreno de un mapa (campo de alturas)
        const gy = this.heightFn(b.pos.x, b.pos.z), bot = b.pos.y - b.half.y;
        if (bot < gy) { b.pos.y = gy + b.half.y; if (b.vel.y < 0) b.vel.y = -b.vel.y * (b.bounce ?? 0.2); if (Math.abs(b.vel.y) < 0.5) b.vel.y = 0; b.ground = true; }
      }
      if (b.pos.y < -60) { b.vel.set(0, 0, 0); b.asleep = true; b.g.visible = false; }
    }
    // cuerpo contra cuerpo (n² con n pequeño)
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j];
      if ((a.asleep || a.kinematic) && (b.asleep || b.kinematic)) continue;
      if (!a.g.visible || !b.g.visible) continue;
      const dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y, dz = b.pos.z - a.pos.z;
      const px = a.half.x + b.half.x - Math.abs(dx), py = a.half.y + b.half.y - Math.abs(dy), pz = a.half.z + b.half.z - Math.abs(dz);
      if (px <= 0 || py <= 0 || pz <= 0) continue;
      const ia = a.kinematic ? 0 : 1 / a.mass, ib = b.kinematic ? 0 : 1 / b.mass, sum = ia + ib || 1;
      let ax = 'x', pen = px, sign = Math.sign(dx) || 1;
      if (py < pen) { ax = 'y'; pen = py; sign = Math.sign(dy) || 1; }
      if (pz < pen) { ax = 'z'; pen = pz; sign = Math.sign(dz) || 1; }
      a.pos[ax] -= sign * pen * ia / sum; b.pos[ax] += sign * pen * ib / sum;
      const rel = (b.vel[ax] - a.vel[ax]) * sign;
      if (rel < 0) {
        const e = Math.min(a.bounce, b.bounce), j2 = -(1 + e) * rel / sum;
        a.vel[ax] -= sign * j2 * ia; b.vel[ax] += sign * j2 * ib;
      }
      if (ax === 'y') { (sign > 0 ? b : a).ground = true; }
      this.wake(a); this.wake(b);
    }
    for (const b of B) {
      if (b.kinematic) continue;
      b.box.min.copy(b.pos).sub(b.half); b.box.max.copy(b.pos).add(b.half);
      if (b.asleep) continue;
      // fricción en el suelo + rodar (esferas)
      if (b.ground) { const f = Math.max(0, 1 - b.friction * 8 * h); b.vel.x *= f; b.vel.z *= f; }
      if (b.sphere) {
        const sp = Math.hypot(b.vel.x, b.vel.z);
        if (sp > 0.01) { _axis.set(b.vel.z, 0, -b.vel.x).normalize(); b.g.rotateOnWorldAxis(_axis, sp * h / Math.max(0.05, b.radius)); }
      }
      // dormir si está quieto
      if (b.vel.lengthSq() < 0.004 && b.ground) { b.still += h; if (b.still > 0.5) { b.asleep = true; b.vel.set(0, 0, 0); } } else b.still = 0;
    }
  }

  // resuelve un cuerpo contra una caja estática (min/max)
  solve(b, mn, mx) {
    if (mn.x > mx.x) return; // caja vacía (objeto oculto)
    _c.copy(mn).add(mx).multiplyScalar(0.5); _s.copy(mx).sub(mn).multiplyScalar(0.5);
    const dx = b.pos.x - _c.x, dy = b.pos.y - _c.y, dz = b.pos.z - _c.z;
    const px = b.half.x + _s.x - Math.abs(dx), py = b.half.y + _s.y - Math.abs(dy), pz = b.half.z + _s.z - Math.abs(dz);
    if (px <= 0 || py <= 0 || pz <= 0) return;
    if (py <= px && py <= pz) {
      const sg = Math.sign(dy) || 1;
      b.pos.y += sg * py;
      if (b.vel.y * sg < 0) b.vel.y = Math.abs(b.vel.y) > 1.2 ? -b.vel.y * b.bounce : 0;
      if (sg > 0) b.ground = true;
    } else if (px <= pz) {
      const sg = Math.sign(dx) || 1; b.pos.x += sg * px; if (b.vel.x * sg < 0) b.vel.x = -b.vel.x * b.bounce;
    } else {
      const sg = Math.sign(dz) || 1; b.pos.z += sg * pz; if (b.vel.z * sg < 0) b.vel.z = -b.vel.z * b.bounce;
    }
  }

  // El jugador (círculo) empuja cuerpos que toca en la dirección en que se mueve
  pushFromPlayer(pos, vel, r, feet, height) {
    for (const b of this.bodies) {
      if (b.kinematic || !b.g.visible) continue;
      const bx = b.box;
      if (bx.max.y <= feet + 0.05 || bx.min.y >= feet + height) continue;
      const cx = Math.max(bx.min.x, Math.min(pos.x, bx.max.x)), cz = Math.max(bx.min.z, Math.min(pos.z, bx.max.z));
      const dx = cx - pos.x, dz = cz - pos.z, d = Math.hypot(dx, dz);
      if (d > r + 0.08 || d < 1e-5) continue;
      const nx = dx / d, nz = dz / d, into = vel.x * nx + vel.z * nz;
      if (into <= 0.2) continue;
      const want = into * 1.1 / Math.sqrt(b.mass), cur = b.vel.x * nx + b.vel.z * nz;
      if (cur < want) { b.vel.x += (want - cur) * nx; b.vel.z += (want - cur) * nz; }
      this.wake(b);
    }
  }
}
