// Vehículos: modelos low-poly estilo retro hechos por código (un solo mesh con colores por vértice)
// y física arcade (acelerar, frenar, doblar, choques contra edificios, subir cerros).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { r32Material } from '../map/retro32.js';

export const VEHICLE_KINDS = {
  sedan:     { label: 'Auto', len: 4.2, wid: 1.8, speed: 24, acc: 9, radius: 1.5 },
  taxi:      { label: 'Taxi colectivo', len: 4.3, wid: 1.8, speed: 25, acc: 9.5, radius: 1.5 },
  policia:   { label: 'Patrulla de policía', len: 4.4, wid: 1.85, speed: 30, acc: 11, radius: 1.55 },
  camioneta: { label: 'Camioneta', len: 4.8, wid: 1.95, speed: 22, acc: 8, radius: 1.6 },
  micro:     { label: 'Micro (bus)', len: 9, wid: 2.4, speed: 17, acc: 5, radius: 2.1 },
  deportivo: { label: 'Deportivo', len: 4.1, wid: 1.85, speed: 36, acc: 14, radius: 1.5 },
};
export const CAR_COLORS = ['#c8332b', '#2f6fb5', '#e8e2d0', '#3f3f46', '#e0a22a', '#4d8f5a', '#8a3f8f', '#9fb7c9', '#d96a2b', '#f2efe6', '#1f2a44', '#7a1e22'];
export const VEHICLE_DEFAULTS = { kind: 'sedan', color: '', locked: false, traffic: false };

const C = new THREE.Color();
function box(w, h, l, x, y, z, color, geos) {
  const g = new THREE.BoxGeometry(w, h, l).toNonIndexed(); g.translate(x, y, z);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  C.set(color); const nor = g.attributes.normal;
  for (let i = 0; i < n; i++) {   // sombreado plano barato: caras de arriba más claras, de abajo más oscuras
    const k = nor.getY(i) > 0.5 ? 1.12 : nor.getY(i) < -0.5 ? 0.55 : Math.abs(nor.getX(i)) > 0.5 ? 0.82 : 0.95;
    col[i * 3] = Math.min(1, C.r * k); col[i * 3 + 1] = Math.min(1, C.g * k); col[i * 3 + 2] = Math.min(1, C.b * k);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.deleteAttribute('uv');
  geos.push(g);
}
const MATS = {};
function mats() {
  if (MATS.body) return MATS;
  MATS.body = r32Material(new THREE.MeshLambertMaterial({ vertexColors: true }), { affine: false });
  MATS.lights = new THREE.MeshBasicMaterial({ vertexColors: true });
  MATS.sirenR = new THREE.MeshBasicMaterial({ color: '#ff2a2a' }); MATS.sirenB = new THREE.MeshBasicMaterial({ color: '#2a6aff' });
  return MATS;
}
const GEO_CACHE = new Map();
/** Modelo de un vehículo (frente hacia -Z, origen en el suelo). */
export function buildVehicleMesh(kind = 'sedan', color = '') {
  const K = VEHICLE_KINDS[kind] || VEHICLE_KINDS.sedan, L = K.len, W = K.wid, M = mats();
  const col = color || (kind === 'taxi' ? '#1b1b1d' : kind === 'policia' ? '#1e5a3c' : kind === 'micro' ? '#f2efe6' : CAR_COLORS[0]);
  const key = kind + col;
  let pair = GEO_CACHE.get(key);
  if (!pair) {
    const g = [], lg = [], glass = '#2a3a4a', tire = '#151515', dark = '#2b2b2b';
    if (kind === 'micro') {
      box(W, 2.2, L, 0, 1.55, 0, col, g);
      box(W + 0.02, 0.35, L * 0.98, 0, 1.0, 0, '#2e8a4a', g);           // franja de color (micros de Valparaíso)
      box(W + 0.03, 0.8, L * 0.82, 0, 2.05, 0.2, glass, g);            // ventanas laterales
      box(W * 0.9, 0.9, 0.05, 0, 2.0, -L / 2 - 0.01, glass, g);        // parabrisas
      box(W * 0.6, 0.25, 0.06, 0, 2.55, -L / 2 - 0.02, '#111', g);     // letrero de recorrido
      box(W * 0.5, 0.16, 0.07, 0, 2.55, -L / 2 - 0.03, '#ffb020', lg);
    } else {
      const bodyH = kind === 'camioneta' ? 0.85 : kind === 'deportivo' ? 0.55 : 0.7, y0 = kind === 'deportivo' ? 0.3 : 0.38;
      box(W, bodyH, L, 0, y0 + bodyH / 2, 0, col, g);
      const cabL = kind === 'camioneta' ? L * 0.38 : kind === 'deportivo' ? L * 0.4 : L * 0.5, cabZ = kind === 'camioneta' ? -L * 0.12 : L * 0.02;
      const cabH = kind === 'deportivo' ? 0.42 : 0.6, cy = y0 + bodyH + cabH / 2;
      box(W * 0.88, cabH, cabL, 0, cy, cabZ, kind === 'policia' ? '#f2f2ee' : col, g);
      box(W * 0.9, cabH * 0.72, cabL * 0.9, 0, cy + 0.02, cabZ, glass, g);   // vidrios (sobresalen un poco)
      box(W * 0.86, cabH * 0.9, 0.02, 0, cy, cabZ - cabL / 2 - 0.01, glass, g);
      if (kind === 'policia') { box(W + 0.02, 0.32, L * 0.5, 0, y0 + bodyH * 0.5, 0.1, '#f2f2ee', g); box(W * 0.7, 0.12, 0.35, 0, cy + cabH / 2 + 0.06, cabZ, dark, g); }
      if (kind === 'taxi') box(W * 0.88, 0.04, cabL * 0.98, 0, cy + cabH / 2 + 0.02, cabZ, '#f2c230', g);   // techo amarillo del colectivo
      if (kind === 'camioneta') { box(W, 0.45, L * 0.4, 0, y0 + bodyH + 0.22, L * 0.28, col, g); box(W * 0.86, 0.46, L * 0.36, 0, y0 + bodyH + 0.25, L * 0.28, '#222', g); }
      if (kind === 'deportivo') box(W * 0.9, 0.06, 0.3, 0, y0 + bodyH + 0.28, L / 2 - 0.2, dark, g);   // alerón
      box(W * 0.9, 0.18, 0.1, 0, y0 + 0.2, -L / 2 - 0.02, dark, g); box(W * 0.9, 0.18, 0.1, 0, y0 + 0.2, L / 2 + 0.02, dark, g);   // parachoques
    }
    const wr = kind === 'micro' ? 0.5 : 0.36, wy = wr, wx = W / 2 - 0.12, wz = L / 2 - (kind === 'micro' ? 1.5 : 0.85);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(0.3, wr * 2, wr * 2, sx * wx, wy, sz * wz, tire, g);
    // focos (sin luz: brillan solos)
    const fy = kind === 'micro' ? 0.8 : 0.62;
    for (const sx of [-1, 1]) { box(0.36, 0.14, 0.05, sx * (W / 2 - 0.3), fy, -L / 2 - 0.05, '#fff6d0', lg); box(0.3, 0.12, 0.05, sx * (W / 2 - 0.3), fy, L / 2 + 0.05, '#d81818', lg); }
    pair = [mergeGeometries(g), mergeGeometries(lg)];
    GEO_CACHE.set(key, pair);
  }
  const root = new THREE.Group();
  const body = new THREE.Mesh(pair[0], M.body), lights = new THREE.Mesh(pair[1], M.lights);
  body.castShadow = true;
  root.add(body, lights);
  if (kind === 'policia') {   // baliza (parpadea en juego)
    const top = 0.38 + 0.7 + 0.6 + 0.1, sr = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.3), M.sirenR.clone()), sb = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.12, 0.3), M.sirenB.clone());
    sr.position.set(-0.2, top, 0.1); sb.position.set(0.2, top, 0.1); root.add(sr, sb); root.userData.siren = [sr, sb];
  }
  root.userData.kind = kind;
  return root;
}

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
/**
 * Física arcade. world: { collide(p, r, feet, h), ground(x, z, y) }
 * Convención del motor: yaw 0 mira hacia -Z.
 */
export class Vehicle {
  constructor(g, kind = 'sedan', opts = {}) {
    const K = VEHICLE_KINDS[kind] || VEHICLE_KINDS.sedan;
    this.g = g; this.kind = kind; this.K = K;
    this.pos = g.position; this.yaw = g.rotation.y; this.pitch = 0; this.roll = 0;
    this.speed = 0; this.steer = 0; this.hp = opts.hp ?? 100; this.base = opts.speed || K.speed; this.max = this.base; this.acc = this.acc0 = opts.acc || K.acc;
    this.log = !!opts.log; this.golpe = 0;   // log: su lógica con bloques decide cuánta resistencia pierde
    this.r = K.radius; this.len = K.len; this.hit = 0; this.dead = false; this._p = new THREE.Vector3();
  }
  get fwd() { return { x: -Math.sin(this.yaw), z: -Math.cos(this.yaw) }; }
  /** thr: -1..1 (acelerar / frenar-retroceder), steer: -1..1 (izq/der), hand: freno de mano */
  step(dt, thr, steerIn, hand, world) {
    if (this.dead) { thr = 0; steerIn = 0; hand = true; }
    const s = this.speed, max = this.max;
    if (thr > 0.05) this.speed += (s < 0 ? this.acc * 2.2 : this.acc * (1 - Math.max(0, s) / max * 0.7)) * thr * dt;
    else if (thr < -0.05) this.speed += (s > 0.5 ? -this.acc * 2.4 : -this.acc * 0.7) * -thr * dt;
    else this.speed = damp(this.speed, 0, 0.55, dt);
    if (hand) this.speed = damp(this.speed, 0, 2.6, dt);
    this.speed = Math.max(-max * 0.35, Math.min(max, this.speed));
    this.steer = damp(this.steer, steerIn, 7, dt);
    const sp = this.speed, grip = hand ? 1.5 : 1;
    const turn = this.steer * 1.9 * grip * Math.max(-1, Math.min(1, sp / 5)) * (1 - 0.45 * Math.min(1, Math.abs(sp) / max));
    this.yaw -= turn * dt;
    const f = this.fwd, p = this._p.copy(this.pos);
    p.x += f.x * sp * dt; p.z += f.z * sp * dt;
    const bx = p.x, bz = p.z;
    world.collide(p, this.r, this.pos.y, 1.4);
    const pushed = Math.hypot(p.x - bx, p.z - bz);
    this.crash = 0;
    if (pushed > 0.02 && Math.abs(sp) > 1.5) { this.crash = Math.abs(sp); this.golpe = Math.max(0, Math.abs(sp) - 4) * 1.6; if (!this.log) this.hp -= this.golpe; this.speed *= -0.25; this.hit = 0.4; }
    else if (pushed > 0.02) this.speed *= 0.6;
    // terreno: altura del frente y de atrás → inclinación (los cerros de Valparaíso)
    const hl = this.len * 0.4;
    const yF = world.ground(p.x + f.x * hl, p.z + f.z * hl, this.pos.y), yB = world.ground(p.x - f.x * hl, p.z - f.z * hl, this.pos.y);
    const y = (yF + yB) / 2;
    this.pos.set(p.x, this.pos.y + Math.min(2.5, Math.max(-3, damp(this.pos.y, y, 14, dt) - this.pos.y)), p.z);
    if (this.pos.y < y) this.pos.y = y;
    this.pitch = damp(this.pitch, Math.atan2(yF - yB, hl * 2), 10, dt);
    this.roll = damp(this.roll, -this.steer * Math.min(1, Math.abs(sp) / max) * 0.06, 6, dt);
    if (this.hp <= 0 && !this.dead) { this.dead = true; this.hp = 0; }
    this.sync(dt);
  }
  sync(dt = 0) {
    this.g.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');
    this.hit = Math.max(0, this.hit - dt);
    const sir = this.g.userData.siren;
    if (sir && this.sirenOn) { const t = performance.now() / 120 | 0; sir[0].visible = t % 2 === 0; sir[1].visible = t % 2 === 1; }
  }
}
