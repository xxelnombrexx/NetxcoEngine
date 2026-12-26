// Ciudad viva (modo mundo abierto): red de calles del mapa, tráfico, peatones, vehículos
// manejables, policía con nivel de búsqueda (estrellas), dinero y misiones encadenadas.
// Funciona sobre cualquier Mapa OSM (o sin mapa: solo vehículos y misiones).
import * as THREE from 'three';
import { buildVehicleMesh, Vehicle, VEHICLE_KINDS, CAR_COLORS } from '../game/vehicles.js';
import { buildPersona as buildPed, andarPersona } from '../game/personas.js';
import { Emitter, presetConfig } from '../core/particles.js';
import { conGrafo } from '../core/elementos.js';
import { audio } from '../core/audio.js';
import { mapImage } from '../map/minimap.js';

export const LIFE_DEFAULTS = { traffic: 12, peds: 24, police: true, money: 18, startMoney: 50, heatMul: 1 };
export const MISSION_DEFAULTS = { order: 1, title: 'Misión', text: 'Llega al punto marcado', kind: 'llegar', reward: 100, time: 0, radius: 6, stars: 2, goal: 500, final: false };
export const MISSION_KINDS = { llegar: 'Llegar al punto', conducir: 'Llegar en un vehículo', escapar: 'Escapar de la policía', dinero: 'Juntar dinero' };

const isCar = (k) => ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'residential', 'unclassified', 'living_street', 'service'].includes(k);
const RW = { motorway: 14, trunk: 12, primary: 11, secondary: 9, tertiary: 8, residential: 6, unclassified: 6, living_street: 5, service: 4, pedestrian: 5, footway: 2.4, path: 2, steps: 3 };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.random() * a.length | 0];
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
export const fmtMoney = (n) => '$' + Math.round(n).toLocaleString('es-CL');

// ---------------------------------------------------------------- red de calles
class RoadNet {
  constructor(city) {
    const m = city.root.matrixWorld, v = new THREE.Vector3();
    this.roads = []; this.nodes = new Map();
    for (const r of city.data.roads || []) {
      if (r.pts.length < 2 || r.kind === 'rail') continue;
      const pts = r.pts.map(p => { v.set(p[0], 0, p[1]).applyMatrix4(m); return [v.x, v.z]; });
      const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const ri = this.roads.length;
      this.roads.push({ pts, cum, len: cum[cum.length - 1], kind: r.kind, w: r.w || RW[r.kind] || 5, car: isCar(r.kind) });
      pts.forEach((p, i) => { const k = Math.round(p[0]) + '|' + Math.round(p[1]); if (!this.nodes.has(k)) this.nodes.set(k, []); this.nodes.get(k).push({ ri, i }); });
    }
    this.carIdx = this.roads.map((r, i) => r.car && r.len > 12 ? i : -1).filter(i => i >= 0);
    this.walkIdx = this.roads.map((r, i) => r.len > 8 ? i : -1).filter(i => i >= 0);
  }
  segOf(R, s) { let i = 0; while (i < R.pts.length - 2 && s > R.cum[i + 1]) i++; return i; }
  place(list, near, minD, maxD) {
    for (let t = 0; t < 30; t++) {
      const ri = pick(list), R = this.roads[ri], s = Math.random() * R.len, seg = this.segOf(R, s);
      const a = { ri, s, seg, dir: Math.random() < 0.5 ? 1 : -1 }, p = this.at(a);
      const d = near ? Math.hypot(p.x - near.x, p.z - near.z) : minD;
      if (d >= minD && d <= maxD) return a;
    }
    return null;
  }
  at(a) {
    const R = this.roads[a.ri], i = Math.min(a.seg, R.pts.length - 2), p0 = R.pts[i], p1 = R.pts[i + 1];
    const L = (R.cum[i + 1] - R.cum[i]) || 1, t = Math.max(0, Math.min(1, (a.s - R.cum[i]) / L));
    const dx = (p1[0] - p0[0]) / L * a.dir, dz = (p1[1] - p0[1]) / L * a.dir;
    return { x: p0[0] + (p1[0] - p0[0]) * t, z: p0[1] + (p1[1] - p0[1]) * t, dx, dz, w: R.w };
  }
  turn(a, vi, ok, force) {
    const R = this.roads[a.ri], p = R.pts[vi], list = this.nodes.get(Math.round(p[0]) + '|' + Math.round(p[1]));
    if (!list) return false;
    const opts = list.filter(c => c.ri !== a.ri && ok(this.roads[c.ri]));
    if (!opts.length || (!force && Math.random() > 0.4)) return false;
    const c = pick(opts), R2 = this.roads[c.ri], last = R2.pts.length - 1;
    a.ri = c.ri; a.dir = c.i === 0 ? 1 : c.i === last ? -1 : (Math.random() < 0.5 ? 1 : -1);
    a.s = R2.cum[c.i]; a.seg = a.dir > 0 ? Math.min(c.i, last - 1) : Math.max(0, c.i - 1);
    return true;
  }
  advance(a, ds, ok) {
    let R = this.roads[a.ri];
    a.s += ds * a.dir;
    for (let g = 0; g < 4; g++) {
      if (a.dir > 0 && a.seg < R.pts.length - 2 && a.s > R.cum[a.seg + 1]) { a.seg++; if (this.turn(a, a.seg, ok)) R = this.roads[a.ri]; continue; }
      if (a.dir < 0 && a.seg > 0 && a.s < R.cum[a.seg]) { a.seg--; if (this.turn(a, a.seg + 1, ok)) R = this.roads[a.ri]; continue; }
      break;
    }
    if (a.s >= R.len || a.s <= 0) {
      const vi = a.s >= R.len ? R.pts.length - 1 : 0;
      if (!this.turn(a, vi, ok, true)) { a.dir *= -1; a.s = Math.max(0, Math.min(R.len, a.s)); a.seg = this.segOf(R, a.s); }
    }
  }
}

function buildCash() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), new THREE.MeshBasicMaterial({ color: '#3fbf5a' }));
  const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.15, 0.31), new THREE.MeshBasicMaterial({ color: '#e8e2b0' }));
  const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.05, 12), new THREE.MeshBasicMaterial({ color: '#7affc8', transparent: true, opacity: 0.35, depthWrite: false }));
  glow.position.y = -0.55; g.add(m, band, glow); return g;
}

// ---------------------------------------------------------------- Ciudad viva
export class CityLife {
  constructor(play, cfg, vehicles, missions, cfgG = null) {
    this.p = play; play.life = this; this.cfg = { ...LIFE_DEFAULTS, ...(cfg || {}) };
    const propia = cfgG && conGrafo(cfgG.userData.entity);   // con su lógica a la vista, cada cosa la activa un bloque
    if (propia) { cfgG.userData.rt = { life: this, d: this.cfg }; this.cfg = { ...this.cfg, traffic: 0, peds: 0, money: 0, police: false }; }
    this.scene = play.app.engine.scene; this.root = new THREE.Group(); this.root.name = 'CiudadViva'; this.scene.add(this.root);
    this.net = play.mapCity && !play.mapCity.isStreamer && play.mapCity.data?.roads?.length ? new RoadNet(play.mapCity) : null;
    this.cars = []; this.peds = []; this.police = []; this.cash = []; this.wrecks = [];
    this.driving = null; this.heat = 0; this.lastSeen = 99; this.bustT = 0; this.spawnCd = 0; this.camOff = 0; this.t = 0;
    this.vars = play.events.vars; if (this.vars.dinero === undefined) this.vars.dinero = this.cfg.startMoney;
    // vehículos colocados en el editor (estacionados, se pueden manejar)
    this.parked = vehicles.map(g => { const d = g.userData.entity, v = new Vehicle(g, d.vehicle?.kind || 'sedan', { speed: +d.vehicle?.speed, acc: +d.vehicle?.acc, log: conGrafo(d) }); g.userData.rt = v; v.parked = true; v.locked = !!d.vehicle?.locked; return v; });
    // misiones en orden
    this.missions = missions.map(g => (g.userData.rt = { g, life: this, log: conGrafo(g.userData.entity), d: { ...MISSION_DEFAULTS, ...(g.userData.entity.mission || {}) } })).sort((a, b) => a.d.order - b.d.order);
    for (const m of this.missions) m.g.visible = false;
    this.mi = -1; this.mTime = 0; this.mDone = false;
    // efectos
    const q = Math.max(0.5, 1);
    this.boom = new Emitter({ ...presetConfig('explosion') }, q); this.smoke = new Emitter({ ...presetConfig('humo'), rate: 0, loop: false, max: 60 }, q);
    this.scene.add(this.boom.points, this.smoke.points);
    this.q = new THREE.Quaternion(); this.light = new THREE.PointLight('#ffb060', 0, 30); this.scene.add(this.light);
    this.world = { collide: (p, r, f, h) => { play.collide(p, r, f, h, true); this.pushOut(p, r, this._self); play.transito?.empuja(p, r, this._self); }, ground: (x, z, y) => play.groundAt(x, z, 0.3, y + 1.3) };
    this.voices = {};
    if (propia) play.events.trigger(cfgG, 'c_empieza');
    this.startMission(0);
  }
  dispose() {
    this.scene.remove(this.root, this.boom.points, this.smoke.points, this.light);
    this.boom.dispose?.(); this.smoke.dispose?.();
    for (const v of Object.values(this.voices)) v?.stop?.();
    for (const m of this.missions) m.g.visible = true;
    this.p.ui.classList.remove('driving');
  }
  get stars() { return Math.min(5, Math.floor(this.heat)); }
  get money() { return +this.vars.dinero || 0; }
  addMoney(n) { this.vars.dinero = Math.max(0, this.money + n); }
  crime(n) { if (this.cfg.police) { this.heat = Math.min(5.99, this.heat + n * this.cfg.heatMul); this.lastSeen = 0; } }
  async loop(key, name, vol, rate) {
    let v = this.voices[key];
    if (vol <= 0.01) { if (v && v !== 'loading') { v.stop(); this.voices[key] = null; } return; }
    if (!v) { this.voices[key] = 'loading'; this.voices[key] = await audio.play('proc:' + name, { loop: true, volume: vol }); return; }
    if (v === 'loading') return;
    v.g.gain.value = vol * (audio.volumes?.sfx ?? 1); v.s.playbackRate.value = rate;
  }

  // ---------------- tráfico, peatones y dinero ----------------
  spawnCar() {
    const a = this.net.place(this.net.carIdx, this.p.pos, 45, 140); if (!a) return;
    const kind = Math.random() < 0.12 ? 'taxi' : Math.random() < 0.1 ? 'micro' : Math.random() < 0.15 ? 'camioneta' : Math.random() < 0.05 ? 'deportivo' : 'sedan';
    const g = buildVehicleMesh(kind, kind === 'sedan' || kind === 'deportivo' ? pick(CAR_COLORS) : ''); this.root.add(g);
    const c = { g, a, kind, v: 0, vmax: rand(7, 12) * (kind === 'micro' ? 0.8 : 1), r: VEHICLE_KINDS[kind].radius, yaw: 0, hp: 60, stopT: 0 };
    this.cars.push(c); this.placeCar(c, 0, true);
  }
  placeCar(c, dt, snap) {
    const p = this.net.at(c.a), lane = Math.min(2.2, p.w / 4 + 0.6);
    const x = p.x - p.dz * lane, z = p.z + p.dx * lane, yaw = Math.atan2(-p.dx, -p.dz);
    c.yaw = snap ? yaw : c.yaw + angDiff(yaw, c.yaw) * (1 - Math.exp(-8 * dt));
    const y = this.p.city ? this.p.city.heightAt(x, z) : 0;
    const L = VEHICLE_KINDS[c.kind].len * 0.4, yF = this.p.city ? this.p.city.heightAt(x + p.dx * L, z + p.dz * L) : y, yB = this.p.city ? this.p.city.heightAt(x - p.dx * L, z - p.dz * L) : y;
    c.g.position.set(x, (yF + yB) / 2, z); c.g.rotation.set(Math.atan2(yF - yB, L * 2), c.yaw, 0, 'YXZ');
  }
  spawnPed(near = this.p.pos, min = 20, max = 110) {
    const a = this.net.place(this.net.walkIdx, near, min, max); if (!a) return;
    const g = buildPed(); this.root.add(g);
    this.peds.push({ g, a, side: Math.random() < 0.5 ? 1 : -1, v: rand(1.1, 1.6), state: 'walk', t: 0, ph: Math.random() * 6, hp: 1 });
  }
  spawnCash() {
    const a = this.net.place(this.net.walkIdx, this.p.pos, 25, 150); if (!a) return;
    const p = this.net.at(a), g = buildCash(), y = this.p.city ? this.p.city.heightAt(p.x, p.z) : 0;
    g.position.set(p.x, y + 0.7, p.z); this.root.add(g);
    this.cash.push({ g, amount: Math.round(rand(10, 60)) * 5 });
  }
  pedPos(pd) {
    const p = this.net.at(pd.a), R = this.net.roads[pd.a.ri], off = R.car ? R.w / 2 + 1.1 : 0.35;
    return { x: p.x - p.dz * off * pd.side, z: p.z + p.dx * off * pd.side, dx: p.dx, dz: p.dz };
  }
  updateTraffic(dt) {
    const P = this.p.pos, drv = this.driving;
    while (this.cars.length < this.cfg.traffic) { const n = this.cars.length; this.spawnCar(); if (this.cars.length === n) break; }
    for (const c of [...this.cars]) {
      const d = Math.hypot(c.g.position.x - P.x, c.g.position.z - P.z);
      if (d > 175) { this.root.remove(c.g); this.cars.splice(this.cars.indexOf(c), 1); continue; }
      c.g.visible = d < 150;
      // frenar si hay algo adelante (jugador, auto, peatón)
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), gx = c.g.position.x, gz = c.g.position.z;
      let block = false;
      const ahead = (x, z, rr) => { const dx = x - gx, dz = z - gz, f = dx * fx + dz * fz; return f > 0 && f < 9 + c.v * 0.6 && Math.abs(dx * fz - dz * fx) < rr; };
      if (ahead(P.x, P.z, 2.4)) block = true;
      for (const o of this.cars) if (o !== c && ahead(o.g.position.x, o.g.position.z, 2)) { block = true; break; }
      if (!block) for (const pd of this.peds) if (pd.state !== 'dead' && ahead(pd.g.position.x, pd.g.position.z, 1.6)) { block = true; break; }
      for (const pc of this.police) if (ahead(pc.v.pos.x, pc.v.pos.z, 2.2)) { block = true; break; }
      if (c.stopT > 0) { c.stopT -= dt; block = true; }
      c.v = damp(c.v, block ? 0 : c.vmax, block ? 5 : 1.2, dt);
      if (block && c.v < 0.3 && Math.random() < dt * 0.15) this.p.sfx('bocina', Math.max(0, 0.5 - d / 120), 0.9 + Math.random() * 0.2);
      this.net.advance(c.a, c.v * dt, (r) => r.car);
      this.placeCar(c, dt, false);
      // choque con el auto del jugador
      if (drv) {
        const dx = drv.pos.x - c.g.position.x, dz = drv.pos.z - c.g.position.z, dd = Math.hypot(dx, dz), rr = drv.r + c.r * 0.9;
        if (dd < rr && dd > 0.01) {
          const imp = Math.abs(drv.speed);
          drv.pos.x += dx / dd * (rr - dd); drv.pos.z += dz / dd * (rr - dd);
          if (imp > 4) { drv.hp -= imp * 0.8; this.p.sfx('choque', Math.min(1, imp / 15)); this.p.shakeAdd(Math.min(0.6, imp / 25)); c.stopT = 3; c.hp -= imp * 2; }
          drv.speed *= -0.3;
          if (c.hp <= 0) this.wreckTraffic(c);
        }
      } else if (c.v > 3 && d < c.r + 0.5) { this.p.damage(12); const k = 1.5 / Math.max(d, 0.3); P.x += (P.x - gx) * k * 0.3; P.z += (P.z - gz) * k * 0.3; c.stopT = 2; }
    }
  }
  updatePeds(dt) {
    const P = this.p.pos, drv = this.driving;
    while (this.peds.filter(p => p.state !== 'dead').length < this.cfg.peds) { const n = this.peds.length; this.spawnPed(); if (this.peds.length === n) break; }
    for (const pd of [...this.peds]) {
      const g = pd.g, d = Math.hypot(g.position.x - P.x, g.position.z - P.z);
      if (d > 140 || (pd.state === 'dead' && (pd.t += dt) > 25)) { this.root.remove(g); this.peds.splice(this.peds.indexOf(pd), 1); continue; }
      g.visible = d < 110;
      if (pd.state === 'dead') continue;
      if (pd.state === 'flee' && (pd.t -= dt) <= 0) { pd.state = 'walk'; pd.v = rand(1.1, 1.6); }
      this.net.advance(pd.a, pd.v * dt, () => true);
      const q = this.pedPos(pd), y = this.p.city ? this.p.city.heightAt(q.x, q.z) : 0;
      g.position.set(q.x, y, q.z);
      const yaw = Math.atan2(-q.dx, -q.dz); g.rotation.y += angDiff(yaw, g.rotation.y) * (1 - Math.exp(-10 * dt));
      pd.ph = andarPersona(g, pd.ph, pd.v, dt);
      // atropello
      if (drv && Math.abs(drv.speed) > 3.5) {
        const dd = Math.hypot(drv.pos.x - q.x, drv.pos.z - q.z);
        if (dd < drv.r + 0.35) { this.killPed(pd, 'auto'); drv.speed *= 0.9; this.p.sfx('choque', 0.6, 1.4); }
      } else if (!drv && d < 0.55) { g.position.x += (g.position.x - P.x) * 0.3; g.position.z += (g.position.z - P.z) * 0.3; }
    }
  }
  scare(at, radius = 30) {
    for (const pd of this.peds) if (pd.state === 'walk' && Math.hypot(pd.g.position.x - at.x, pd.g.position.z - at.z) < radius) {
      pd.state = 'flee'; pd.t = rand(6, 10); pd.v = rand(3.6, 4.6);
      const q = this.net.at(pd.a); if ((pd.g.position.x - at.x) * q.dx + (pd.g.position.z - at.z) * q.dz < 0) pd.a.dir *= -1;
    }
  }
  killPed(pd, how) {
    if (pd.state === 'dead') return;
    pd.state = 'dead'; pd.t = 0;
    const g = pd.g; g.rotation.x = -Math.PI / 2; g.position.y += 0.2; g.userData.legs.forEach(l => { l.rotation.x = 0; });
    const bp = g.position.clone(); bp.y += 0.3;
    this.p.pfx?.blood(bp, new THREE.Vector3(0, 1, 0));
    this.crime(how === 'auto' ? 0.8 : 1);
    this.scare(g.position, 35);
    if (Math.random() < 0.6) { const c = buildCash(); c.position.set(g.position.x + 0.6, g.position.y + 0.5, g.position.z); this.root.add(c); this.cash.push({ g: c, amount: Math.round(rand(2, 12)) * 5, drop: true }); }
  }
  updateCash(dt) {
    const P = this.p.pos;
    while (this.cash.filter(c => !c.drop).length < this.cfg.money) { const n = this.cash.length; this.spawnCash(); if (this.cash.length === n) break; }
    for (const c of [...this.cash]) {
      c.g.rotation.y += dt * 2.4; c.g.children[0].position.y = c.g.children[1].position.y = Math.sin(this.t * 3 + c.g.position.x) * 0.1;
      const d = Math.hypot(c.g.position.x - P.x, c.g.position.z - P.z);
      if (d > 200) { this.root.remove(c.g); this.cash.splice(this.cash.indexOf(c), 1); continue; }
      c.g.visible = d < 90;
      if (d < (this.driving ? 3 : 1.4) && Math.abs(c.g.position.y - 0.7 - P.y) < 2.5) {
        this.addMoney(c.amount); this.p.sfx('moneda', 0.8); this.p.hudG?.note?.(`+${fmtMoney(c.amount)}`, 'gema', '#7affc8');
        this.root.remove(c.g); this.cash.splice(this.cash.indexOf(c), 1);
      }
    }
  }
  // los vehículos empujan al jugador / a otros autos
  pushOut(p, r, self) {
    const list = [...this.parked, ...this.police.map(x => x.v), ...this.wrecks];
    if (this.driving && this.driving !== self) list.push(this.driving);
    for (const v of list) {
      if (v === self || (v.ia && !v.ia.fuera)) continue;   // los del tráfico los empuja play/transito.js
      const dx = p.x - v.pos.x, dz = p.z - v.pos.z, d = Math.hypot(dx, dz), rr = r + v.r * 0.85;
      if (d < rr && d > 1e-4) { p.x = v.pos.x + dx / d * rr; p.z = v.pos.z + dz / d * rr; }
    }
    if (!self) for (const c of this.cars) {   // a pie: el tráfico también es sólido
      const dx = p.x - c.g.position.x, dz = p.z - c.g.position.z, d = Math.hypot(dx, dz), rr = r + c.r * 0.85;
      if (d < rr && d > 1e-4) { p.x = c.g.position.x + dx / d * rr; p.z = c.g.position.z + dz / d * rr; }
    }
  }

  // ---------------- subir y bajar de vehículos ----------------
  nearestCar() {
    const P = this.p.pos; let best = null, bd = 3.6;
    for (const v of this.parked) { if (v.dead || (v.ia && (v.ia.oculto || v.ia.vel > 2.5))) continue; const d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z) - v.r + 1.5; if (d < bd) { bd = d; best = { v }; } }
    for (const c of this.cars) { const d = Math.hypot(c.g.position.x - P.x, c.g.position.z - P.z) - c.r + 1.5; if (d < bd) { bd = d; best = { c }; } }
    return best;
  }
  tryEnter() {
    if (this.driving) return false;
    const n = this.nearestCar(); if (!n) return false;
    let v = n.v;
    if (n.c) {   // robar un auto del tráfico: el conductor sale arrancando
      const c = n.c; this.cars.splice(this.cars.indexOf(c), 1);
      v = new Vehicle(c.g, c.kind); v.yaw = c.yaw; v.speed = 0;
      const pd = { g: buildPed(), a: this.net.place(this.net.walkIdx, c.g.position, 0, 25) || this.net.place(this.net.walkIdx, null, 0, 1e9), side: 1, v: 4.2, state: 'flee', t: 8, ph: 0, hp: 1 };
      if (pd.a) { this.root.add(pd.g); this.peds.push(pd); }
      this.p.message('¡Auto robado!', 1200);
      if (this.police.some(x => x.v.pos.distanceTo(this.p.pos) < 40)) this.crime(1);
    } else {
      if (v.log) { this.p.events.trigger(v.g, 'v_subir'); return true; }
      if (v.locked) { this.cerrado(); return true; }
    }
    this.alVolante(v); return true;
  }
  cerrado() { this.p.message('Está cerrado con llave', 1200); this.p.sfx('error', 0.5); }
  /** bloque "Subir al vehículo": false si no se puede */
  subir(v) {
    if (this.driving || v.dead || !this.p.fsm.is('jugando')) return false;
    if (v.locked) { this.cerrado(); return false; }
    this.alVolante(v);
  }
  alVolante(v) {
    const i = this.parked.indexOf(v); if (i >= 0) this.parked.splice(i, 1);
    this.driving = v; v.parked = false; if (v.ia) v.ia.T.toma(v.ia);
    this.p.ui.classList.add('driving');
    this.p.hands.clear?.();
    this.p.sfx('puerta', 0.4, 1.8);
    this.camOff = 0;
    const cam = this.p.app.engine.gameCam; cam.rotation.order = 'YXZ';
  }
  /** daño a un vehículo colocado: con su lógica a la vista, lo decide "Al recibir un golpe" */
  golpear(v, n) { if (!v.log) { v.hp -= n; return; } v.golpe = n; this.p.events.trigger(v.g, 'v_choca'); }
  romper(v) { if (v.exploded || v.roto) return; v.dead = v.roto = true; v.speed = 0; this.p.events.trigger(v.g, 'v_rompe'); }
  exitCar() {
    const v = this.driving; if (!v) return;
    if (Math.abs(v.speed) > 6) { this.p.message('Frena para bajarte', 900); return; }
    const P = this.p.pos, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    for (const side of [1, -1]) {   // lado del conductor primero
      const x = v.pos.x - c * (v.r + 0.9) * side, z = v.pos.z + s * (v.r + 0.9) * side;
      const t = new THREE.Vector3(x, v.pos.y, z); this.p.collide(t, 0.35, v.pos.y, 1.7, true);
      if (Math.hypot(t.x - x, t.z - z) < 0.3 || side === -1) { const y = this.p.groundAt(t.x, t.z, 0.3, v.pos.y + 1.5); P.set(t.x, y > -Infinity ? y : v.pos.y, t.z); break; }
    }
    this.p.yaw = this.p.tYaw = v.yaw; this.p.pitch = this.p.tPitch = 0; this.p.vel?.set(0, 0, 0); this.p.vy = 0; this.p.eyeY = P.y + 1.58;
    v.speed = 0; v.parked = true; this.parked.push(v); this.driving = null;
    this.loop('motor', 'motor', 0);
    this.p.ui.classList.remove('driving');
    this.p.sfx('puerta', 0.4, 1.8);
    const cam = this.p.app.engine.gameCam; if (cam.fov !== 72) { cam.fov = this.p.fov || 72; cam.updateProjectionMatrix(); }
  }
  // cuadro de conducción: reemplaza al movimiento a pie
  driveStep(dt) {
    const v = this.driving, inp = this.p.input, cam = this.p.app.engine.gameCam;
    if (inp.use) { if (!v.log) this.exitCar(); else this.p.events.trigger(v.g, 'v_bajar'); return; }
    let thr = inp.move.y, steer = inp.move.x, base = v.base; const hand = inp.fire;
    if (v.log) { v.maneja = false; this.p.events.trigger(v.g, 'v_conduce'); if (this.driving !== v) return; if (v.maneja) base = v.tope; else thr = steer = 0; }
    if (inp.jump) this.p.sfx('bocina', 0.8);
    const boost = (inp.sprintHeld || this.p.sprintOn) ? 1.25 : 1; v.max = base * boost;
    this._self = v; v.step(dt, thr, steer, hand, this.world); this._self = null;
    if (v.log && v.crash) { this.p.events.trigger(v.g, 'v_choca'); if (this.driving !== v) return; if (v.hp <= 0) { v.dead = true; v.hp = 0; } }
    if (v.crash > 7) { this.p.sfx('choque', Math.min(1, v.crash / 18)); this.p.shakeAdd(Math.min(0.7, v.crash / 20)); }
    if (v.hp < 35 && Math.random() < dt * 8) this.smoke.spawn(1, new THREE.Vector3(v.pos.x - Math.sin(v.yaw) * v.len * 0.4, v.pos.y + 1, v.pos.z - Math.cos(v.yaw) * v.len * 0.4), this.q);
    if (v.dead && !v.exploded) { if (!v.log) this.explode(v, true); else this.romper(v); if (this.driving !== v) return; }
    // cámara de persecución (se puede girar arrastrando; vuelve sola)
    const look = inp.look.x; inp.look.set(0, 0);
    if (Math.abs(look) > 1e-4) { this.camOff -= look * 1.4; this.camHold = 1.2; } else if ((this.camHold -= dt) <= 0) this.camOff = damp(this.camOff, 0, 2.5, dt);
    const yaw = v.yaw + this.camOff + (v.speed < -1 ? 0 : 0), dist = 5.2 + v.len * 0.45, hh = 2 + v.len * 0.12;
    const tx = v.pos.x + Math.sin(yaw) * dist, tz = v.pos.z + Math.cos(yaw) * dist;
    let ty = v.pos.y + hh; const gy = this.p.city ? this.p.city.heightAt(tx, tz) : 0; ty = Math.max(ty, gy + 1.2);
    const k = 1 - Math.exp(-7 * dt);
    if (!this._camInit) { cam.position.set(tx, ty, tz); this._camInit = true; } else cam.position.set(cam.position.x + (tx - cam.position.x) * k, cam.position.y + (ty - cam.position.y) * k, cam.position.z + (tz - cam.position.z) * k);
    cam.lookAt(v.pos.x - Math.sin(v.yaw) * 2, v.pos.y + 1.1, v.pos.z - Math.cos(v.yaw) * 2);
    const sk = (this.p.shake || 0) ** 2; cam.position.x += (Math.random() - 0.5) * sk * 0.3; cam.position.y += (Math.random() - 0.5) * sk * 0.3;
    this.p.shake = Math.max(0, (this.p.shake || 0) - dt * 2.2);
    const fov = 64 + Math.min(18, Math.abs(v.speed) * 0.55);
    if (Math.abs(cam.fov - fov) > 0.2) { cam.fov = damp(cam.fov, fov, 4, dt); cam.updateProjectionMatrix(); }
    // el "jugador" viaja con el auto (eventos, zonas, misiones)
    this.p.pos.set(v.pos.x, v.pos.y, v.pos.z); this.p.eyeY = v.pos.y + 1.4; this.p.yaw = this.p.tYaw = v.yaw;
    this.loop('motor', 'motor', 0.35, 0.55 + Math.min(1.6, Math.abs(v.speed) / v.K.speed * 1.4));
  }
  explode(v, withPlayer) {
    v.exploded = true; v.dead = true; v.speed = 0;
    const p = v.pos.clone(); p.y += 1;
    this.boom.spawn(70, p, this.q); this.smoke.spawn(20, p, this.q);
    this.light.position.copy(p); this.light.intensity = 40;
    this.p.sfx('explosion', 1); this.p.shakeAdd(Math.max(0, 1 - v.pos.distanceTo(this.p.pos) / 40));
    v.g.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.color?.set('#1a1716'); if (o.material.vertexColors) o.material.vertexColors = false; o.material.needsUpdate = true; } });
    if (v.g.userData.siren) for (const s of v.g.userData.siren) s.visible = false;
    if (withPlayer || this.driving === v) { this.driving = null; this.p.ui.classList.remove('driving'); this.loop('motor', 'motor', 0); this.p.damage(999); }
    else if (v.pos.distanceTo(this.p.pos) < 6) this.p.damage(40);
    for (const pd of this.peds) if (pd.state !== 'dead' && pd.g.position.distanceTo(p) < 6) this.killPed(pd, 'auto');
    this.wrecks.push(v);
    if (this.wrecks.length > 6) { const w = this.wrecks.shift(); w.g.parent?.remove(w.g); }
  }
  wreckTraffic(c) {
    this.cars.splice(this.cars.indexOf(c), 1);
    const v = new Vehicle(c.g, c.kind); v.yaw = c.yaw; this.explode(v, false);
  }

  // ---------------- policía ----------------
  updatePolice(dt) {
    const P = this.p.pos, stars = this.stars, want = this.cfg.police && stars > 0 ? Math.min(4, stars) : 0;
    this.spawnCd -= dt;
    if (this.net && this.police.filter(x => !x.v.dead).length < want && this.spawnCd <= 0) {
      const a = this.net.place(this.net.carIdx, P, 60, 120);
      if (a) {
        const q = this.net.at(a), g = buildVehicleMesh('policia'); this.root.add(g);
        const y = this.p.city ? this.p.city.heightAt(q.x, q.z) : P.y;
        g.position.set(q.x, y, q.z); const v = new Vehicle(g, 'policia', { hp: 90 }); v.yaw = Math.atan2(P.x - q.x, P.z - q.z) + Math.PI; v.sirenOn = true;
        this.police.push({ v, stuck: 0, rev: 0, shootT: 1.5 });
      }
      this.spawnCd = 3.5;
    }
    let seen = false, nearest = Infinity;
    const eye = new THREE.Vector3(P.x, P.y + 1.5, P.z);
    for (const pc of [...this.police]) {
      const v = pc.v;
      if (v.dead) { if (v.pos.distanceTo(P) > 150) { this.root.remove(v.g); this.police.splice(this.police.indexOf(pc), 1); } continue; }
      const dx = P.x - v.pos.x, dz = P.z - v.pos.z, d = Math.hypot(dx, dz);
      nearest = Math.min(nearest, d);
      if (stars === 0) {   // se van
        if (d > 90) { this.root.remove(v.g); this.police.splice(this.police.indexOf(pc), 1); continue; }
        v.sirenOn = false; for (const s of v.g.userData.siren || []) s.visible = true;
        this._self = v; v.step(dt, 0.6, 0, false, this.world); this._self = null; continue;
      }
      if (d > 190) { const a = this.net?.place(this.net.carIdx, P, 70, 110); if (a) { const q = this.net.at(a); v.pos.set(q.x, this.p.city ? this.p.city.heightAt(q.x, q.z) : P.y, q.z); } continue; }
      const want = Math.atan2(-dx, -dz), diff = angDiff(want, v.yaw);
      let steer = Math.max(-1, Math.min(1, -diff * 2.4)), thr = d > 12 || this.driving ? 1 : d > 6 ? 0.3 : -0.4;
      if (Math.abs(diff) > 2.2 && d < 25) { thr = -0.8; steer = -steer; }
      if (pc.rev > 0) { pc.rev -= dt; thr = -1; steer = -steer; }
      else if (thr > 0.5 && Math.abs(v.speed) < 1.2) { if ((pc.stuck += dt) > 1.3) { pc.rev = 1.1; pc.stuck = 0; } } else pc.stuck = 0;
      this._self = v; v.step(dt, thr, steer, false, this.world); this._self = null;
      if (v.dead) { this.explode(v, false); this.crime(1.2); continue; }
      // embestir al jugador
      if (this.driving) {
        const D = this.driving, ex = D.pos.x - v.pos.x, ez = D.pos.z - v.pos.z, dd = Math.hypot(ex, ez), rr = D.r + v.r;
        if (dd < rr && dd > 0.01) { D.pos.x += ex / dd * (rr - dd); D.pos.z += ez / dd * (rr - dd); const imp = Math.abs(v.speed - D.speed * Math.cos(angDiff(v.yaw, D.yaw))); if (imp > 3) { this.golpear(D, imp * 0.6); this.p.sfx('choque', 0.7); this.p.shakeAdd(0.3); } }
      }
      // disparar desde la patrulla
      const ce = new THREE.Vector3(v.pos.x, v.pos.y + 1.6, v.pos.z), los = d < 60 && !this.p.blocked(ce, eye);
      if (los) seen = true;
      if (los && d < 28 && (pc.shootT -= dt) <= 0) {
        pc.shootT = Math.max(0.6, 1.6 - stars * 0.15);
        this.p.sfx('disparo', Math.max(0.15, 0.7 - d / 50), 1.15);
        this.p.pfx?.muzzle(ce, eye.clone().sub(ce).normalize());
        if (Math.random() < 0.3 + stars * 0.06) { if (this.driving) this.golpear(this.driving, 5 + stars); else { if (this.p.spawnG) this.p.events.trigger(this.p.spawnG, 'disparo'); this.p.damage(4 + stars * 2); } }
      }
    }
    // sirena (una sola, por la patrulla más cercana)
    this.loop('sirena', 'sirena', stars > 0 && nearest < 140 ? Math.max(0.05, 0.45 - nearest / 320) : 0, 1);
    // perder la búsqueda: que no te vean un rato
    if (seen) this.lastSeen = 0; else this.lastSeen += dt;
    if (this.heat > 0 && this.lastSeen > 7) this.heat = Math.max(0, this.heat - dt * 0.22);
    // detenido: a pie, quieto junto a una patrulla
    if (!this.driving && stars > 0 && nearest < 6 && Math.hypot(this.p.vel?.x || 0, this.p.vel?.z || 0) < 1) {
      if ((this.bustT += dt) > 2.5) this.busted();
    } else this.bustT = 0;
  }
  busted() {
    this.bustT = 0;
    const lost = Math.round(this.money * 0.3);
    this.addMoney(-lost); this.heat = 0;
    for (const pc of this.police) this.root.remove(pc.v.g); this.police = [];
    this.p.message(`¡DETENIDO! Pagaste la fianza: -${fmtMoney(lost)}`, 3200);
    this.p.sfx('error', 0.8);
    this.p.respawn?.();
  }

  // ---------------- disparos y golpes contra la ciudad ----------------
  alarm(at) {
    this.scare(at, 35);
    if (this.police.some(pc => !pc.v.dead && pc.v.pos.distanceTo(at) < 45)) this.crime(0.5);
  }
  shoot(eye, yaw, maxD = 45) {
    const P = this.p.pos; let best = null, bd = Infinity;
    const test = (x, y, z, rad, obj) => {
      const ex = x - P.x, ez = z - P.z, dist = Math.hypot(ex, ez); if (dist > maxD || dist >= bd) return;
      const diff = Math.abs(angDiff(Math.atan2(-ex, -ez), yaw)); if (diff > Math.atan2(rad, dist) + 0.035) return;
      const c = new THREE.Vector3(x, y, z); if (this.p.blocked(eye, c)) return;
      bd = dist; best = { obj, point: c };
    };
    for (const pd of this.peds) if (pd.state !== 'dead') test(pd.g.position.x, pd.g.position.y + 1.1, pd.g.position.z, 0.35, pd);
    for (const pc of this.police) if (!pc.v.dead) test(pc.v.pos.x, pc.v.pos.y + 0.9, pc.v.pos.z, pc.v.r, pc);
    for (const c of this.cars) test(c.g.position.x, c.g.position.y + 0.9, c.g.position.z, c.r, c);
    for (const v of this.parked) if (!v.dead) test(v.pos.x, v.pos.y + 0.9, v.pos.z, v.r, v);
    if (!best) return null;
    const o = best.obj;
    this.ultimo = { g: o.log !== undefined && o.g?.userData.entity ? o.g : null, nombre: o.a && o.state !== undefined ? 'Peatón' : o.shootT !== undefined ? 'Policía' : 'Auto' };
    if (o.a && o.state !== undefined) { this.killPed(o, 'bala'); this.p.pfx?.blood(best.point, eye.clone().sub(best.point)); }
    else if (o.v && o.shootT !== undefined) { o.v.hp -= 14; this.crime(0.6); this.p.pfx?.impact(best.point, eye.clone().sub(best.point)); }
    else if (o.a) { o.hp -= 14; o.stopT = 4; if (o.hp <= 0) this.wreckTraffic(o); this.p.pfx?.impact(best.point, eye.clone().sub(best.point)); }
    else { this.golpear(o, 14); if (o.hp <= 0) { if (o.log) this.romper(o); else this.explode(o, false); } this.p.pfx?.impact(best.point, eye.clone().sub(best.point)); }
    return best.point;
  }
  melee(range, dmg) {
    const P = this.p.pos, fx = -Math.sin(this.p.yaw), fz = -Math.cos(this.p.yaw); let hit = false;
    for (const pd of this.peds) {
      if (pd.state === 'dead') continue;
      const dx = pd.g.position.x - P.x, dz = pd.g.position.z - P.z, d = Math.hypot(dx, dz);
      if (d > range + 0.5 || (dx * fx + dz * fz) / Math.max(d, 1e-4) < 0.5) continue;
      if ((pd.hp -= dmg) <= 0) this.killPed(pd, 'golpe'); else { pd.state = 'flee'; pd.t = 8; pd.v = 4.4; this.crime(0.35); }
      hit = true;
    }
    return hit;
  }

  // ---------------- misiones ----------------
  get mission() { return this.missions[this.mi] || null; }
  startMission(i) {
    for (const m of this.missions) m.g.visible = false;
    this.mi = i; this.mDone = false;
    const m = this.mission; if (!m) return;
    m.g.visible = true; this.mTime = m.d.time || 0;
    if (m.d.kind === 'escapar') this.heat = Math.max(this.heat, (m.d.stars || 2) + 0.5);
    m.agotado = false; m.radio = m.d.radius;
    if (m.log) this.p.events.trigger(m.g, 'm_empieza'); else this.anunciar(m, m.d.text);
  }
  anunciar(m, texto) {
    const i = this.missions.indexOf(m);
    setTimeout(() => { if (this.mission === m) { this.p.message(`MISIÓN ${i + 1}: ${m.d.title.toUpperCase()}\n${texto}`, 4200); this.p.sfx('interruptor', 0.7, 0.7); } }, i === 0 ? 1800 : 300);
  }
  updateMission(dt) {
    const m = this.mission; if (!m || this.mDone) return;
    const g = m.g, d = m.d, P = this.p.pos;
    g.rotation.y += dt * 1.5;
    if (m.log) { m.revisa = false; this.p.events.trigger(g, 'm_activa'); if (this.mDone || this.mission !== m) return; }
    const revisa = !m.log || m.revisa, near = Math.hypot(g.position.x - P.x, g.position.z - P.z) < m.radio && Math.abs(g.position.y - P.y) < 8;
    let ok = false;
    if (!revisa) { /* nadie pidió revisar el objetivo */ }
    else if (d.kind === 'llegar') ok = near;
    else if (d.kind === 'conducir') ok = near && !!this.driving;
    else if (d.kind === 'escapar') ok = this.stars === 0;
    else if (d.kind === 'dinero') ok = this.money >= d.goal;
    if (revisa && d.kind === 'conducir' && near && !this.driving && !this._warn) { this._warn = true; this.p.message('Tienes que llegar en un vehículo', 1500); setTimeout(() => { this._warn = false; }, 3000); }
    if (ok) return this.completeMission();
    if (d.time > 0 && !m.agotado) {
      this.mTime -= dt;
      if (this.mTime <= 0) { if (m.log) { this.mTime = 0; m.agotado = true; this.p.events.trigger(g, 'm_tiempo'); } else this.reintentar(m, d.time); }
    }
  }
  reintentar(m, seg) {
    if (this.mission !== m) return;
    this.p.message('MISIÓN FALLIDA · se acabó el tiempo', 2600); this.p.sfx('error', 0.7); this.mTime = seg; m.agotado = false;
  }
  completeMission() {
    const m = this.mission; this.mDone = true;
    if (m.log) this.p.events.trigger(m.g, 'm_cumple'); else this.premiar(m, m.d.reward);
    this.p.emitGlobal?.('mision_' + m.d.order);
    if (!m.log) this.siguiente(m);
  }
  premiar(m, dinero) {
    this.addMoney(dinero);
    this.p.sfx('pickup', 0.9, 0.7); setTimeout(() => this.p.sfx('moneda', 0.9), 180);
    this.p.message(`¡MISIÓN CUMPLIDA!\n+${fmtMoney(dinero)}`, 3000);
  }
  siguiente(m) {
    if (this.mission !== m || !this.mDone || m.sigue) return; m.sigue = true;
    const last = m.d.final || this.mi >= this.missions.length - 1;
    setTimeout(() => {
      if (!this.p.active) return;
      if (last) { this.p.message('¡VALPARAÍSO ES TUYO!', 3500); setTimeout(() => { if (this.p.active && this.p.fsm.is('jugando')) this.p.fsm.go('victoria'); }, 2500); }
      else this.startMission(this.mi + 1);
    }, 2600);
  }

  // ---------------- cuadro ----------------
  update(dt) {
    this.t += dt;
    if (this.net) { this.updateTraffic(dt); this.updatePeds(dt); this.updateCash(dt); }
    this.updatePolice(dt);
    this.updateMission(dt);
    for (const v of this.parked) if (!v.dead && v.hp <= 0) { if (v.log) this.romper(v); else this.explode(v, false); }
    this.boom.update(dt, this.p.pos, this.q); this.smoke.update(dt, this.p.pos, this.q);
    this.light.intensity = Math.max(0, this.light.intensity - dt * 60);
    for (const pc of this.police) pc.v.sync(0);
    // botón ✋/🚗 para subir y bajar
    const near = !this.driving && this.nearestCar();
    if (this.driving || near) { this.p.el.use.classList.remove('hidden'); this.p.el.use.dataset.car = this.driving ? 'salir' : 'subir'; }
    else delete this.p.el.use.dataset.car;
    if (this._hint !== !!near && near) this.p.message(window.matchMedia('(hover:hover)').matches ? 'E: subir al vehículo' : '✋ subir al vehículo', 900);
    this._hint = !!near;
  }
  // datos para el minimapa
  minimap() {
    const city = this.p.mapCity, img = city ? mapImage(city) : null, P = this.p.pos;
    const inv = city ? city.root.matrixWorld.clone().invert() : null, v = new THREE.Vector3();
    const L = (x, z) => inv ? (v.set(x, 0, z).applyMatrix4(inv), [v.x, v.z]) : [x, z];
    const [px, pz] = L(P.x, P.z), marks = [];
    const m = this.mission; if (m) { const [x, z] = L(m.g.position.x, m.g.position.z); marks.push({ x, z, color: '#ffd24a', edge: true, size: 6, label: '!' }); }
    const blink = (this.t * 4 | 0) % 2;
    for (const pc of this.police) if (!pc.v.dead) { const [x, z] = L(pc.v.pos.x, pc.v.pos.z); marks.push({ x, z, color: blink ? '#ff3030' : '#3060ff', edge: true, size: 4, shape: 'cuadro' }); }
    for (const c of this.cash) { const [x, z] = L(c.g.position.x, c.g.position.z); marks.push({ x, z, color: '#7affc8', size: 2.5 }); }
    for (const pv of this.parked) if (!pv.dead) { const [x, z] = L(pv.pos.x, pv.pos.z); marks.push({ x, z, color: '#ffffff', size: 3, shape: 'cuadro' }); }
    return { img, px, pz, yaw: this.driving ? this.driving.yaw : this.p.yaw, marks };
  }
  text(k) {
    const m = this.mission, v = this.driving;
    switch (k) {
      case 'dinero': return fmtMoney(this.money);
      case 'estrellas': return this.cfg.police ? '★'.repeat(this.stars) + '☆'.repeat(5 - this.stars) : '';
      case 'mision': return m && !this.mDone ? `${m.d.title}: ${m.d.text}` : this.mi >= this.missions.length - 1 && this.mDone ? 'Todas las misiones cumplidas' : '';
      case 'velocidad': return v ? `${Math.round(Math.abs(v.speed) * 3.6)} km/h` : '';
      case 'vehiculo': return v ? `${Math.max(0, Math.round(v.hp))}%` : '';
      case 'tiempoMision': return m && m.d.time > 0 && !this.mDone ? `${Math.floor(this.mTime / 60)}:${String(Math.floor(this.mTime % 60)).padStart(2, '0')}` : '';
      case 'distancia': return m && !this.mDone && m.d.kind !== 'escapar' && m.d.kind !== 'dinero' ? `${Math.round(Math.hypot(m.g.position.x - this.p.pos.x, m.g.position.z - this.p.pos.z))} m` : '';
    }
    return undefined;
  }
}
