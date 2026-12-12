// Sistema de partículas ligero (CPU + un solo draw call por emisor). Pensado para gama baja:
// tope de partículas por emisor, multiplicador por perfil de calidad y simulación con arreglos planos.
import * as THREE from 'three';
import { getParticleTexture } from './textures.js';
import { assets } from './assets.js';

export const PARTICLE_DEFAULTS = {
  enabled: true, preset: '', max: 80, rate: 20, burst: 0, life: [0.8, 1.4], speed: [0.5, 1.5], spread: 25, dir: [0, 1, 0],
  gravity: 0, drag: 0.2, size: [0.3, 0.05], color1: '#ffffff', color2: '#ffffff', alpha: [1, 0],
  shape: 'punto', radius: 0.2, texture: 'suave', additive: true, loop: true, duration: 2, playOnStart: true,
};

export const PARTICLE_PRESETS = {
  fuego:     { label: '🔥 Fuego',     max: 90,  rate: 38, life: [0.45, 0.9], speed: [0.6, 1.3], spread: 16, gravity: 1.2, drag: 0.6, size: [0.55, 0.08], color1: '#ffd25a', color2: '#ff2a00', alpha: [0.95, 0], shape: 'esfera', radius: 0.15, texture: 'suave', additive: true },
  humo:      { label: '💨 Humo',      max: 45,  rate: 7,  life: [2, 3.4], speed: [0.3, 0.6], spread: 18, gravity: 0.3, drag: 0.3, size: [0.4, 1.7], color1: '#8a8a8a', color2: '#3a3a3a', alpha: [0.5, 0], shape: 'esfera', radius: 0.2, texture: 'humo', additive: false },
  chispas:   { label: '✨ Chispas',   max: 60,  rate: 22, life: [0.4, 0.9], speed: [2, 4], spread: 55, gravity: -9, drag: 0.1, size: [0.09, 0.02], color1: '#ffffaa', color2: '#ff8800', alpha: [1, 0.3], texture: 'cuadrado', additive: true },
  polvo:     { label: '🌫 Polvo',     max: 50,  rate: 8,  life: [4, 7], speed: [0.02, 0.12], spread: 180, gravity: 0, drag: 0, size: [0.06, 0.06], color1: '#fff4d0', color2: '#fff4d0', alpha: [0.6, 0], shape: 'caja', radius: 3, texture: 'cuadrado', additive: true },
  magia:     { label: '🔮 Magia',     max: 80,  rate: 30, life: [0.8, 1.5], speed: [0.4, 1], spread: 180, gravity: 0.8, drag: 0.4, size: [0.22, 0], color1: '#66ffff', color2: '#aa44ff', alpha: [1, 0], shape: 'esfera', radius: 0.4, texture: 'estrella', additive: true },
  lluvia:    { label: '🌧 Lluvia local', max: 120, rate: 90, life: [0.7, 0.9], speed: [7, 9], spread: 3, dir: [0, -1, 0], gravity: -4, drag: 0, size: [0.12, 0.12], color1: '#aabbff', color2: '#aabbff', alpha: [0.7, 0.4], shape: 'caja', radius: 3, texture: 'gota', additive: false },
  explosion: { label: '💥 Explosión', max: 70,  rate: 0,  burst: 70, loop: false, life: [0.35, 0.85], speed: [3, 7], spread: 180, gravity: -2, drag: 2.2, size: [0.9, 0.1], color1: '#fff2a0', color2: '#ff3300', alpha: [1, 0], shape: 'esfera', radius: 0.2, texture: 'suave', additive: true },
  electricidad: { label: '⚡ Electricidad', max: 50, rate: 30, life: [0.08, 0.25], speed: [3, 7], spread: 180, gravity: 0, drag: 3, size: [0.1, 0.02], color1: '#e0f4ff', color2: '#4aa8ff', alpha: [1, 0.3], shape: 'esfera', radius: 0.15, texture: 'cuadrado', additive: true },
  nieve:     { label: '❄ Nieve local', max: 120, rate: 35, life: [3, 5], speed: [0.3, 0.7], spread: 25, dir: [0, -1, 0], gravity: -0.4, drag: 0.4, size: [0.09, 0.09], color1: '#ffffff', color2: '#dfefff', alpha: [0.9, 0.2], shape: 'caja', radius: 4, texture: 'suave', additive: false },
  hojas:     { label: '🍂 Hojas', max: 40, rate: 4, life: [4, 7], speed: [0.2, 0.6], spread: 180, gravity: -0.5, drag: 1.2, size: [0.16, 0.12], color1: '#a8b83a', color2: '#7a4a1a', alpha: [1, 0.6], shape: 'caja', radius: 3, texture: 'cuadrado', additive: false },
  burbujas:  { label: '🫧 Burbujas', max: 40, rate: 6, life: [2, 4], speed: [0.3, 0.8], spread: 15, gravity: 0.6, drag: 0.6, size: [0.12, 0.25], color1: '#c8f0ff', color2: '#ffffff', alpha: [0.8, 0], shape: 'esfera', radius: 0.4, texture: 'burbuja', additive: true },
  luciernagas: { label: '✨ Luciérnagas', max: 30, rate: 4, life: [3, 6], speed: [0.1, 0.4], spread: 180, gravity: 0.05, drag: 0.2, size: [0.07, 0.07], color1: '#e8ff70', color2: '#90ff40', alpha: [0, 1], shape: 'caja', radius: 3, texture: 'suave', additive: true },
  vapor:     { label: '♨ Vapor', max: 50, rate: 14, life: [1, 1.8], speed: [1.5, 2.5], spread: 10, gravity: 0.5, drag: 1.2, size: [0.15, 0.9], color1: '#ffffff', color2: '#aaaaaa', alpha: [0.45, 0], texture: 'humo', additive: false },
  cenizas:   { label: '🌋 Cenizas', max: 70, rate: 15, life: [2, 4], speed: [0.4, 1.2], spread: 35, gravity: 0.4, drag: 0.5, size: [0.06, 0.03], color1: '#ffb040', color2: '#401000', alpha: [1, 0], shape: 'esfera', radius: 0.6, texture: 'cuadrado', additive: true },
  portal:    { label: '🌀 Portal', max: 90, rate: 45, life: [0.6, 1.2], speed: [0.2, 0.6], spread: 10, gravity: 0, drag: 0.2, size: [0.18, 0], color1: '#c070ff', color2: '#40e0ff', alpha: [1, 0], shape: 'anillo', radius: 1, texture: 'estrella', additive: true },
  confeti:   { label: '🎉 Confeti', max: 80, rate: 0, burst: 80, loop: false, life: [1.5, 2.5], speed: [3, 6], spread: 40, gravity: -6, drag: 1.2, size: [0.12, 0.12], color1: '#ff4080', color2: '#40c0ff', alpha: [1, 1], texture: 'cuadrado', additive: false },
  cascada:   { label: '🌊 Cascada', max: 140, rate: 70, life: [0.8, 1.2], speed: [1, 2], spread: 8, dir: [0, 0, 1], gravity: -9, drag: 0.1, size: [0.2, 0.45], color1: '#d8f0ff', color2: '#5a9ad0', alpha: [0.8, 0], shape: 'caja', radius: 0.5, texture: 'humo', additive: false },
  sangre:    { label: '🩸 Salpicadura', max: 30, rate: 0, burst: 25, loop: false, life: [0.3, 0.6], speed: [1.5, 3.5], spread: 70, gravity: -12, drag: 0.5, size: [0.12, 0.04], color1: '#c01010', color2: '#600000', alpha: [1, 0.6], texture: 'cuadrado', additive: false },
};
export function presetConfig(name) { return { ...structuredClone(PARTICLE_DEFAULTS), ...structuredClone(PARTICLE_PRESETS[name] || {}), preset: name }; }

// Escala de punto compartida por todos los emisores (depende del alto del lienzo y del FOV)
export const POINT_SCALE = { value: 400 };

const VERT = /* glsl */`
attribute vec3 aColor; attribute float aAlpha; attribute float aSize;
uniform float uScale;
varying vec3 vColor; varying float vAlpha;
#include <fog_pars_vertex>
void main() {
  vColor = aColor; vAlpha = aAlpha;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = max(1.0, aSize * uScale / -mvPosition.z);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const FRAG = /* glsl */`
uniform sampler2D map;
varying vec3 vColor; varying float vAlpha;
#include <fog_pars_fragment>
void main() {
  vec4 t = texture2D(map, vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y));
  gl_FragColor = vec4(vColor * t.rgb, t.a * vAlpha);
  if (gl_FragColor.a < 0.01) discard;
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

const _v2 = new THREE.Vector2();
const _dir = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _o = new THREE.Vector3();
const rnd = (r) => r[0] + Math.random() * (r[1] - r[0]);

export class Emitter {
  constructor(cfg, quality = 1) {
    const c = this.cfg = { ...PARTICLE_DEFAULTS, ...cfg };
    this.max = Math.max(1, Math.round(c.max * quality));
    this.rateMul = quality;
    const n = this.max;
    this.pos = new Float32Array(n * 3); this.vel = new Float32Array(n * 3);
    this.age = new Float32Array(n); this.life = new Float32Array(n);
    this.col = new Float32Array(n * 3); this.alp = new Float32Array(n); this.siz = new Float32Array(n);
    const g = this.geometry = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alp, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    g.setDrawRange(0, 0);
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { map: { value: getParticleTexture('suave') } }]);
    uniforms.uScale = POINT_SCALE;
    this.material = new THREE.ShaderMaterial({
      uniforms, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, fog: true,
      blending: c.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.setTexture(c.texture);
    this.points = new THREE.Points(g, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.c1 = new THREE.Color(c.color1); this.c2 = new THREE.Color(c.color2);
    this.alive = 0; this.acc = 0; this.time = 0;
    this.active = c.playOnStart !== false;
    this.pendingBurst = c.playOnStart !== false ? (c.burst || 0) : 0;
  }
  async setTexture(key) {
    let t = null;
    if (key?.startsWith('img:')) t = await assets.texture(key.slice(4)).catch(() => null);
    this.material.uniforms.map.value = t || getParticleTexture(key);
  }
  play() { this.active = true; this.time = 0; this.pendingBurst += this.cfg.burst || 0; }
  stop() { this.active = false; }
  burst(n) { this.pendingBurst += n ?? (this.cfg.burst || Math.ceil(this.max * 0.5)); }

  spawn(count, origin, quat) {
    const c = this.cfg;
    _dir.fromArray(c.dir); if (_dir.lengthSq() < 1e-6) _dir.set(0, 1, 0);
    _dir.normalize().applyQuaternion(quat);
    // base ortonormal alrededor de la dirección
    _a.set(Math.abs(_dir.y) < 0.99 ? 0 : 1, Math.abs(_dir.y) < 0.99 ? 1 : 0, 0).cross(_dir).normalize();
    _b.crossVectors(_dir, _a);
    const cosMax = Math.cos(THREE.MathUtils.degToRad(Math.min(180, c.spread)));
    for (let k = 0; k < count && this.alive < this.max; k++) {
      const i = this.alive++, i3 = i * 3;
      const cosT = 1 - Math.random() * (1 - cosMax), sinT = Math.sqrt(1 - cosT * cosT), ph = Math.random() * Math.PI * 2;
      const sp = rnd(c.speed);
      const vx = (_a.x * Math.cos(ph) + _b.x * Math.sin(ph)) * sinT + _dir.x * cosT;
      const vy = (_a.y * Math.cos(ph) + _b.y * Math.sin(ph)) * sinT + _dir.y * cosT;
      const vz = (_a.z * Math.cos(ph) + _b.z * Math.sin(ph)) * sinT + _dir.z * cosT;
      this.vel[i3] = vx * sp; this.vel[i3 + 1] = vy * sp; this.vel[i3 + 2] = vz * sp;
      _o.set(0, 0, 0);
      if (c.shape === 'esfera') { do { _o.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1); } while (_o.lengthSq() > 1); _o.multiplyScalar(c.radius); }
      else if (c.shape === 'anillo') { const a = Math.random() * Math.PI * 2; _o.set(Math.cos(a) * c.radius, Math.sin(a) * c.radius, 0).applyQuaternion(quat); }
      else if (c.shape === 'caja') _o.set((Math.random() * 2 - 1) * c.radius, (Math.random() * 2 - 1) * c.radius * 0.5, (Math.random() * 2 - 1) * c.radius);
      this.pos[i3] = origin.x + _o.x; this.pos[i3 + 1] = origin.y + _o.y; this.pos[i3 + 2] = origin.z + _o.z;
      this.age[i] = 0; this.life[i] = Math.max(0.05, rnd(c.life));
    }
  }

  update(dt, origin, quat) {
    const c = this.cfg;
    this.time += dt;
    if (this.active) {
      if (!c.loop && this.time > c.duration) this.active = false;
      else { this.acc += c.rate * this.rateMul * dt; const n = Math.floor(this.acc); if (n > 0) { this.acc -= n; this.spawn(n, origin, quat); } }
    }
    if (this.pendingBurst > 0) { this.spawn(Math.round(this.pendingBurst * this.rateMul), origin, quat); this.pendingBurst = 0; }
    const drag = Math.max(0, 1 - c.drag * dt), gdt = c.gravity * dt;
    const s0 = c.size[0], s1 = c.size[1], a0 = c.alpha[0], a1 = c.alpha[1], c1 = this.c1, c2 = this.c2;
    for (let i = 0; i < this.alive; i++) {
      this.age[i] += dt;
      if (this.age[i] >= this.life[i]) { // eliminar intercambiando con la última
        const last = --this.alive;
        if (i !== last) {
          this.age[i] = this.age[last]; this.life[i] = this.life[last];
          for (let k = 0; k < 3; k++) { this.pos[i * 3 + k] = this.pos[last * 3 + k]; this.vel[i * 3 + k] = this.vel[last * 3 + k]; }
          i--;
        }
        continue;
      }
      const i3 = i * 3;
      this.vel[i3 + 1] += gdt;
      this.vel[i3] *= drag; this.vel[i3 + 1] *= drag; this.vel[i3 + 2] *= drag;
      this.pos[i3] += this.vel[i3] * dt; this.pos[i3 + 1] += this.vel[i3 + 1] * dt; this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = this.age[i] / this.life[i];
      this.siz[i] = s0 + (s1 - s0) * t;
      this.alp[i] = a0 + (a1 - a0) * t;
      this.col[i3] = c1.r + (c2.r - c1.r) * t; this.col[i3 + 1] = c1.g + (c2.g - c1.g) * t; this.col[i3 + 2] = c1.b + (c2.b - c1.b) * t;
    }
    const g = this.geometry;
    g.setDrawRange(0, this.alive);
    if (this.alive) for (const k of ['position', 'aColor', 'aAlpha', 'aSize']) g.attributes[k].needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

// Mantiene un emisor por cada objeto con componente de partículas (en editor y en juego)
export class ParticleManager {
  constructor(engine) { this.engine = engine; this.map = new Map(); this.quality = 1; this.paused = false; }
  sync(objects) {
    for (const [g, em] of this.map) {
      const d = g.userData.entity;
      if (!g.parent || !d?.particles || !d.particles.enabled || em.sig !== JSON.stringify(d.particles) || em.q !== this.quality) this.remove(g);
    }
    for (const g of objects) {
      const d = g.userData.entity;
      if (!d?.particles?.enabled || this.map.has(g)) continue;
      const em = new Emitter(d.particles, this.quality);
      em.sig = JSON.stringify(d.particles); em.q = this.quality;
      this.engine.scene.add(em.points);
      this.map.set(g, em); g.userData.emitter = em;
    }
  }
  remove(g) { const em = this.map.get(g); if (!em) return; this.engine.scene.remove(em.points); em.dispose(); this.map.delete(g); if (g.userData.emitter === em) g.userData.emitter = null; }
  clear() { for (const g of [...this.map.keys()]) this.remove(g); }
  restart() { for (const em of this.map.values()) { em.alive = 0; em.time = 0; em.active = em.cfg.playOnStart !== false; em.pendingBurst = em.active ? (em.cfg.burst || 0) : 0; } }
  update(dt, camera, renderer) {
    const h = renderer.getDrawingBufferSize(_v2).y;
    POINT_SCALE.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    if (this.paused) return;
    for (const [g, em] of this.map) {
      g.getWorldPosition(_o); g.getWorldQuaternion(_q);
      em.points.visible = g.visible || em.alive > 0;
      const wasActive = em.active;
      if (!g.visible) em.active = false;
      em.update(dt, _o.clone(), _q);
      if (!g.visible) em.active = wasActive;
    }
  }
}
