// Tráfico de las calles dibujadas (v3.28). Usa la red de game/calles.js.
// - Los autos son vehículos de verdad y los peatones son NPC: se les puede subir, disparar, hablar, y pueden ser copias de una clase con su lógica.
//   Se crean al empezar (con tope) y se reutilizan: el que queda lejos aparece en otra calle donde no lo estás mirando.
// - Auto: sigue su carril, guarda distancia con el de adelante y pide permiso para entrar al cruce. El cruce lo da si el semáforo lo deja,
//   nadie viene por donde va a pasar, y al otro lado hay lugar. Así un taco no bloquea la esquina.
// - Peatón: camina por la vereda y en el paso espera a que los autos puedan parar.
import * as THREE from 'three';
import { buildObject, buildVisual, defaultData } from '../core/gameobject.js';
import { conGrafo } from '../core/elementos.js';
import { clase, copiaDe } from '../core/reutilizar.js';
import { datosCalle, SEMAFORO_DEFAULTS } from '../game/calles.js';
import { encender } from '../game/callesmalla.js';
import { CAR_COLORS, Vehicle, VEHICLE_KINDS } from '../game/vehicles.js';

export const TOPE_AUTOS = 32, TOPE_GENTE = 32;            // en toda la escena a la vez
const LEJOS_A = 140, LEJOS_G = 85;                         // más allá se reutilizan
const S0 = 1.6, TIEMPO = 1.1, FRENO = 2.6, LINEA = 2.3;    // separación (m), segundos de distancia, frenada cómoda (m/s²)
const H = Math.hypot, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ult = (a) => a[a.length - 1];
const azar = (l) => l[Math.random() * l.length | 0], gira = (de, a, k) => de + Math.atan2(Math.sin(a - de), Math.cos(a - de)) * k;
const NADIE = [], _o = {}, _q = {}, _w = {};
export const CLASES_AUTO = ['vehiculo', 'modelo', 'malla'];

// ======================= preparar =======================
/** cuántos hay que tener listos: lo que pide cada calle y lo más que piden sus bloques */
function cuantos(app, calles, campo, bloque) {
  const m = new Map(calles.map(k => [k, Math.max(0, Math.round(+k.d[campo] || 0))])); let otros = 0;
  for (const g of app.objects.values()) for (const n of g.userData.entity.logic?.nodes || []) {
    if (n.t !== bloque) continue; const propio = calles.find(k => k.g === g && (!n.target || n.target === 'self')), cable = g.userData.entity.logic.links?.some(l => l.t[0] === n.id && l.t[1] === 'cantidad'), v = cable ? 12 : parseFloat(n.p?.cantidad) || 0;
    if (propio) m.set(propio, Math.max(m.get(propio), v)); else otros = Math.max(otros, v);
  }
  return [m, otros];
}
/** crea los autos y peatones antes de que la partida arme sus objetos */
export async function prepararTransito(P) {
  const app = P.app, R = app.calles?.armar(); P.transito = null; if (!R?.carriles.length && !R?.sendas.length) return;
  const calles = R.calles.map(K => { const g = app.objects.get(K.id), d = datosCalle(g.userData.entity); return { g, d, K, vel: d.velocidad, alto: false, autos: 0, gente: 0, atasco: false }; }).filter(k => k.g);
  for (const k of calles) k.K.k = k;
  const T = new Transito(P, R, calles), hacer = async (campo, bloque, tope, cual) => {
    const [m, otros] = cuantos(app, calles, campo, bloque); let pide = otros; for (const v of m.values()) pide += v; if (!pide) return [];
    if (pide > tope) T.aviso(`Las calles piden ${pide} ${campo === 'autos' ? 'autos' : 'peatones'}: se usan ${tope} a la vez, cerca del jugador.`);
    const n = Math.min(pide, tope), l = []; let resto = n; const orden = [...m].sort((a, b) => b[1] - a[1]); if (otros && orden.length) orden[0][1] += otros;
    for (const [k, v] of orden) { let c = Math.min(resto, Math.max(v ? 1 : 0, Math.round(n * v / pide))); while (c-- > 0) { resto--; l.push(cual(k, l.length)); } } while (resto-- > 0 && orden.length) l.push(cual(orden[0][0], l.length));
    return Promise.all(l.map(async d => { const g = await buildObject(d); app.engine.root.add(g); app.objects.set(d.id, g); app.applyVisibility(g); return g; }));
  };
  const autos = await hacer('autos', 't_autos', TOPE_AUTOS, (k, i) => {
    const c = k.d.claseAuto && clase(k.d.claseAuto), id = 'tr_a' + i; let d; if (c && CLASES_AUTO.includes(c.d.type)) d = copiaDe(c, id);
    else { const t = i % 9 === 8 && k.d.ancho >= 3 ? 'micro' : azar(['sedan', 'sedan', 'sedan', 'taxi', 'camioneta', 'deportivo']); d = defaultData('vehiculo', { id, vehicle: { kind: t, color: t === 'taxi' || t === 'micro' ? '' : azar(CAR_COLORS), locked: false } }); d.name = `Auto ${i + 1}`; }
    return Object.assign(d, { deCalle: k.d.claseAuto || '-', pos: [i * 12, -600, 0], rot: [0, 0, 0], visible: true, physics: null, parent: null });
  });
  const gente = R.sendas.length ? await hacer('gente', 't_gente', TOPE_GENTE, (k, i) => {
    const c = k.d.claseGente ? clase(k.d.claseGente) : null, id = 'tr_p' + i; let d; if (c?.d?.type === 'npc') d = copiaDe(c, id);
    else { d = defaultData('npc', { id }); d.logic = null; d.name = `Peatón ${i + 1}`; Object.assign(d.npc, { velocidad: 1.1 + Math.random() * 0.6, ropa: azar(['#2f6fb5', '#a33b2e', '#3c7a4b', '#d9c9a0', '#5b4a7d', '#333842', '#c77f2b', '#8fa7b5']), pantalon: azar(['#26314a', '#2b2c31', '#5a4a3a', '#6b7078']), piel: azar(['#d9a77c', '#c48d63', '#8a5a3c', '#ecc7a2']), pelo: azar(['#3b2a1c', '#1a1512', '#7a5230', '#8c8c8c']) }); }
    return Object.assign(d, { deCalle: k.d.claseGente || '-', pos: [i * 3, -600, 10], rot: [0, 0, 0], visible: true, physics: null, parent: null });
  }) : [];
  T.listaAutos = autos; T.listaGente = gente; P.transito = T;
}

// ======================= semáforo =======================
class Semaforo {
  constructor(T, g, D) {
    this.T = T; this.g = g; this.D = D; this.d = { ...SEMAFORO_DEFAULTS, ...(g.userData.entity.semaforo || {}) }; this.vis = g.userData.semaforo; this.modo = 'inter'; this.i = 0; this.fase = 'v'; this.t = 0; this.v = this.d.verde; this.a = this.d.amarillo; this.r = 1; this.reloj = 0;
    if (D.n) {
      const l = D.n.brazos.filter(b => b.e.car[b.f ? 0 : 1].length); this.fases = [];
      while (l.length) { const a = l.shift(), F = [a]; let j = -1, m = 2.4; l.forEach((b, k) => { const x = Math.abs(Math.atan2(Math.sin(b.ang - a.ang), Math.cos(b.ang - a.ang))); if (x > m) { m = x; j = k; } }); if (j >= 0) F.push(...l.splice(j, 1)); this.fases.push(F); }
      if (this.fases.length < 2) this.fases.push([]); D.n.sem = this;
    } else { this.fases = [[0, 1], []]; D.p.semaforo = this; }
    this.pinta();
  }
  empieza() { if (conGrafo(this.g.userData.entity)) this.T.P.events.trigger(this.g, 'l_empieza'); else if (this.d.modo === 'turnos') this.turnos(this.d.verde, this.d.amarillo); else this.poner(this.d.modo); }
  dur(i) { return this.fases[i].length ? this.v : Math.min(this.v, 9); }
  turnos(v, a) { this.v = Math.max(2, v); this.a = clamp(a, 1, 10); if (this.modo !== 'turnos') { this.modo = 'turnos'; this.fase = 'v'; this.t = this.dur(this.i); this.pinta(); } }
  poner(m) { this.modo = m === 'rojo' ? 'rojo' : 'inter'; this.pinta(); }
  sigue() { if (this.modo !== 'turnos') { this.i = (this.i + 1) % this.fases.length; this.turnos(this.v, this.a); } else if (this.fase === 'v') this.t = 0; }
  luz(c) { if (this.modo === 'rojo') return 'r'; if (this.modo === 'inter') return this.reloj % 1 < 0.5 ? 'a' : ''; return this.fases[this.i].includes(c) ? this.fase : 'r'; }
  /** segundos que le quedan en rojo a ese lado (0 si no está en rojo) */
  enRojo(c) {
    if (this.modo === 'rojo') return 99; if (this.modo !== 'turnos' || this.luz(c) !== 'r') return 0; const n = this.fases.length;
    let t = this.t + (this.fase === 'v' ? this.a + this.r : this.fase === 'a' ? this.r : 0); for (let k = 1; k <= n; k++) { const i = (this.i + k) % n; if (this.fases[i].includes(c)) return t; t += this.dur(i) + this.a + this.r; } return 99;
  }
  pinta() { if (this.vis?.malla) encender(this.vis, (c) => c === null ? '' : this.luz(c)); }
  update(dt) {
    this.reloj += dt; if (this.modo === 'inter') { const b = this.reloj % 1 < 0.5; if (b !== this._b) { this._b = b; this.pinta(); } return; } if (this.modo !== 'turnos') return;
    if ((this.t -= dt) > 0) return;
    if (this.fase === 'v') { this.fase = 'a'; this.t = this.fases[this.i].length ? this.a : 0; } else if (this.fase === 'a') { this.fase = 'r'; this.t = this.r; }
    else { this.fase = 'v'; this.i = (this.i + 1) % this.fases.length; this.t = this.dur(this.i); this.pinta(); this.T.P.events.trigger(this.g, 'l_cambia'); return; }
    this.pinta();
  }
}

// ======================= tráfico =======================
export class Transito {
  constructor(P, R, calles) {
    this.P = P; this.R = R; this.calles = calles; this.autos = []; this.gente = []; this.semaforos = []; this.obst = []; this.t = 0; this.ia = 0; this.ig = 0; this.ms = 0; this._av = new Set();
    for (const l of R.carriles) l.autos = []; for (const n of R.nodos) { n.ocup = []; n.sem = null; for (const u of n.uniones) u.autos = []; } for (const p of R.pasos) { p.gente = p.espera = 0; p.semaforo = null; p.camina = null; }
    this.ver = new THREE.Frustum(); this._m = new THREE.Matrix4(); this._s = new THREE.Sphere();
  }
  aviso(t) { if (this._av.has(t)) return; this._av.add(t); this.P.app.console?.log?.('⚠ Tráfico: ' + t, 'warn'); }
  /** lo último antes de jugar: ya existen los vehículos, los NPC y la lógica */
  arranca() {
    const P = this.P, app = P.app;
    this.puestosA = this.R.carriles.flatMap(l => { const r = []; for (let s = 5; s < l.fin - 4; s += 13) { const q = l.L.en(s, {}); r.push({ l, s, x: q.x, z: q.z, y: q.y, k: l.K.k }); } return r; });
    this.puestosG = this.R.sendas.filter(s => s.tipo === 'vereda').flatMap(l => { const r = []; for (let s = Math.min(1, l.len / 2); s < l.len; s += 7) { const q = l.L.en(s, {}); r.push({ l, s, x: q.x, z: q.z, y: q.y, k: l.e.K.k }); } return r; });
    for (const k of this.calles) { k.nA = this.puestosA.filter(q => q.k === k).length || 1; k.nG = this.puestosG.filter(q => q.k === k).length || 1; }
    for (const g of this.listaAutos) {
      const d = g.userData.entity, v = g.userData.rt instanceof Vehicle ? g.userData.rt : null; let len = v?.len, wid = v?.K.wid;
      if (!v) { const b = new THREE.Box3().setFromObject(g).getSize(new THREE.Vector3()); len = Math.max(1, b.z); wid = Math.max(0.6, b.x); }
      const c = { T: this, g, d, v, len, wid, acc: d.vehicle?.kind === 'micro' ? 1.5 : 2.3, prisa: 0.88 + Math.random() * 0.24, tr: null, s: 0, vel: 0, con: null, ok: false, ocupa: [], espera: 0, llega: 0, quieto: 0, oculto: true, fuera: '', alto: false, muro: Infinity, odo: 0, tm: Math.random() * 0.3, yaw: 0, pitch: 0, bocina: 0, golpe: 0, clase: d.deCalle, log: !!d.logic?.nodes?.length, tras: null };
      if (v) { v.ia = c; v.parked = true; } this.autos.push(c);
    }
    for (const g of this.listaGente) { const n = g.userData.rt, p = { T: this, g, n, d: g.userData.entity, sd: null, s: 0, dir: 1, off: 0.35 + Math.random() * 0.3, vel: Math.max(0.3, n.c.velocidad), quiere: null, tEsp: 0, oculto: true, clase: g.userData.entity.deCalle, volver: false, y: 0 }; n.peaton = p; this.gente.push(p); }
    for (const g of app.objects.values()) { const D = g.userData.entity.type === 'semaforo' && g.userData.semaforo?.destino; if (g.userData.entity.type === 'semaforo' && g.userData.entity.visible !== false) { if (D) this.semaforos.push(g.userData.rt = new Semaforo(this, g, D)); else this.aviso(`"${g.userData.entity.name}" no está junto a un cruce ni a un paso de peatones.`); } }
    for (const k of this.calles) k.g.userData.rt = Object.assign(k, { T: this });
    for (const k of this.calles) if (conGrafo(k.g.userData.entity)) P.events.trigger(k.g, 't_empieza'); else { k.autos = k.d.autos; k.gente = k.d.gente; }
    for (const s of this.semaforos) s.empieza();
    for (const e of this.R.tramos) if (e.c.unico && e.n[1].grado === 1 && !e.corto && e.K.k.d.autos) this.aviso(`"${e.K.k.g.name}" es de un solo sentido y no llega a otra calle: los autos se detienen al final.`);
    this.camara(); for (const c of this.autos) if (this.falta(this.autos, c, 'autos')) this.colocaAuto(c, true); for (const p of this.gente) if (this.falta(this.gente, p, 'gente')) this.colocaPeaton(p, true);
  }
  poner(k, que, n) { k[que] = Math.max(0, Math.round(n)); }
  /** ¿hacen falta más de ese grupo (misma clase) en las calles? */
  falta(l, c, que) { return this.activos(l, c.clase) < this.quiere(que, c.clase); }
  activos(l, cl) { let n = 0; for (const c of l) if (!c.oculto && c.clase === cl) n++; return n; }
  quiere(que, cl) { let n = 0; for (const k of this.calles) if (((que === 'autos' ? k.d.claseAuto : k.d.claseGente) || '-') === cl) n += k[que]; return n; }
  camara() { const c = this.P.app.engine.gameCam; c.updateMatrixWorld(); this.ver.setFromProjectionMatrix(this._m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); }
  seVe(x, y, z, r = 3) { this._s.center.set(x, y + 1, z); this._s.radius = r; return this.ver.intersectsSphere(this._s); }
  /** un lugar al azar donde aparecer sin que se note */
  puesto(l, que, clase, min, max, libre, inicial) {
    const p = this.P.pos; let tot = 0, sel = null, tot2 = 0, sel2 = null;
    for (const q of l) {
      const k = q.k; if (!k[que] || ((que === 'autos' ? k.d.claseAuto : k.d.claseGente) || '-') !== clase) continue; const d = H(q.x - p.x, q.z - p.z); if (d < min * 0.7 || d > max || (!inicial && d < max && this.seVe(q.x, q.y, q.z) && d < 100) || !libre(q)) continue;
      const w = k[que] / (que === 'autos' ? k.nA : k.nG); if (d >= min) { tot += w; if (Math.random() * tot < w) sel = q; } else { tot2 += w; if (Math.random() * tot2 < w) sel2 = q; }
    }
    return sel || sel2;
  }

  // ---------------- autos ----------------
  colocaAuto(c, inicial = false) {
    this.saca(c); const q = this.puesto(this.puestosA, 'autos', c.clase, inicial ? 12 : 40, 125, (q) => q.s + c.len / 2 < q.l.fin && q.s > c.len / 2 && this.autos.every(o => o === c || o.oculto || H(o.g.position.x - q.x, o.g.position.z - q.z) > (o.len + c.len) / 2 + (o.tr === q.l ? 5 : 1)) && !this.obst.some(o => H(o.x - q.x, o.z - q.z) < o.r + c.len / 2 + 1), inicial);
    if (!q) { this.esconde(c); return false; }
    if (c.fuera === 'roto') { this.rehace(c); return false; }
    const l = q.l.autos; let i = l.findIndex(o => o.s < q.s); if (i < 0) i = l.length; l.splice(i, 0, c);
    Object.assign(c, { tr: q.l, s: q.s, vel: q.l.K.k.vel * 0.5, oculto: false, fuera: '', ok: false, espera: 0, llega: 0, quieto: 0, muro: Infinity, tm: 0, tras: null, alto: false }); this.elige(c); const e = q.l.L.en(q.s, _o); c.yaw = Math.atan2(-e.dx, -e.dz); c.pitch = 0; c.g.visible = true; if (c.v) { c.v.hp = 100; } this.pinta(c, 0); return true;
  }
  /** un auto destruido vuelve a la calle como nuevo */
  async rehace(c) {
    if (c.rehaciendo) return; c.rehaciendo = true; const L = this.P.life, v = c.v; await buildVisual(c.g, c.d); if (!this.P.active || this.P.transito !== this) return;
    if (!c.g.parent) this.P.app.engine.root.add(c.g); if (v) { for (const l of [L?.wrecks, L?.parked]) { const i = l?.indexOf(v) ?? -1; if (i >= 0) l.splice(i, 1); } Object.assign(v, { dead: false, exploded: false, roto: false, hp: 100, speed: 0 }); L?.parked.push(v); }
    c.g.traverse(o => { if (o.isMesh) { o.userData.owner = c.g; this.P.pickables.push(o); } }); c.fuera = ''; c.rehaciendo = false; this.esconde(c);
  }
  esconde(c) { this.saca(c); c.oculto = true; c.vel = 0; c.g.visible = false; c.g.position.set(0, -600, 0); }
  /** lo quita del carril y suelta el cruce */
  saca(c) { if (c.tr) { const i = c.tr.autos.indexOf(c); if (i >= 0) c.tr.autos.splice(i, 1); c.tr = null; } this.suelta(c); }
  suelta(c) { while (c.ocupa.length) this.libera(c, c.ocupa[0]); c.tras = null; }
  /** ocupa: los cruces que tiene pedidos, { c, u: por dónde pasa, hasta: el odómetro en que su cola ya salió } */
  libera(c, q) { c.ocupa.splice(c.ocupa.indexOf(q), 1); const l = q.u.n.ocup, i = l.indexOf(q); if (i >= 0) l.splice(i, 1); }
  /** el jugador se subió */
  toma(c) { this.saca(c); c.fuera = 'tomado'; c.vel = 0; }
  elige(c) {
    const l = c.tr.sal; let t = 0; c.con = null; for (const u of l) { const w = (u.giro === 'recto' ? 3 : u.giro === 'derecha' ? 1.6 : 1.3) * (u.a.sal.length ? 1 : 0.4) * (c.len > 6 && u.a.b.grado === 1 ? 0.1 : 1); t += w; if (Math.random() * t < w) c.con = u; }
  }
  prio(c) { const u = c.con, r = u.giro === 'recto' ? 2 : u.giro === 'derecha' ? 1.5 : 1; if (u.n.sem && u.n.sem.modo !== 'inter') return r; return u.n.iguales ? 0 : u.de.brazo.manda ? r + 10 : r; }   // entre calles iguales pasa el que llegó primero
  /** ¿puede entrar al cruce? dl: metros hasta la línea */
  pide(c, dl) {
    const u = c.con, n = u.n, a = u.a, sem = n.sem && n.sem.modo !== 'inter' ? n.sem : null; c.bloq = false;
    if (sem) { const L = sem.luz(u.de.brazo); if (L === 'r' || (L === 'a' && dl > c.vel * c.vel / (2 * 4))) return false; }
    if (n.grado > 1) {   // que haya lugar al otro lado
      const x = ult(a.autos); let esp = x ? x.s - x.len / 2 : 99; for (const o of n.ocup) if (o.u.a === a && o.c.tr !== a && o.c !== c) esp -= o.c.len + 2; if (esp < c.len + 2.2 && !(x && x.vel > 3)) { c.bloq = true; return false; }
      const p = a.pasos[0]; if (p && p.p.n === n && (p.p.gente > 0 || (p.p.espera > 0 && p.p.camina !== false && c.espera < 10))) { c.bloq = true; return false; }
    }
    if (!u.choca.size) return true;
    for (const o of n.ocup) if (u.choca.has(o.u) && o.c !== c) return false;
    const pc = this.prio(c), tc = (Math.max(dl, 0) + u.len + c.len) / Math.max(c.vel, 3.2) + 0.7;
    for (const b of n.brazos) for (const l of b.e.car[b.f ? 0 : 1] || NADIE) {
      const o = l.autos[0]; if (!o || o === c || o.ok || !o.con || !u.choca.has(o.con) || o.bloq || o.alto || o.tr.K.k.alto) continue; if (sem && sem.luz(b) === 'r') continue;
      const po = this.prio(o), d = Math.max(0, l.fin - o.s - o.len / 2), para = o.vel < 0.5 || d > o.vel * o.vel / (2 * 3.4); if (d > 60) continue;
      if (c.espera > 9 && para) continue;   // ya esperó mucho: pasa si el otro alcanza a frenar
      const gana = po > pc || (po === pc && (o.llega && c.llega ? o.llega < c.llega : !!o.llega && d < 3)); if (gana && (d < 2.5 ? o.espera < 9 || o.llega < c.llega : d / Math.max(o.vel, 2.5) < tc)) return false; if (!para && d / Math.max(o.vel, 2.5) < tc) return false;
    }
    return true;
  }
  mueve(c, dt) {
    const tr = c.tr, en = !!tr.carril, K = (en ? tr : tr.a).K.k, L = tr.L, punta = c.s + c.len / 2; let v = c.vel, a = 99, culpa = '';
    const detras = (gap, vo, s0, T, por) => { const dv = v - vo, S = s0 + Math.max(0, v * T + v * dv / (2 * Math.sqrt(c.acc * FRENO))), x = c.acc * (1 - Math.pow(v / v0, 4) - (S / Math.max(gap, 0.05)) ** 2); if (x < a) { a = x; culpa = por; } };
    // cuánto puede correr aquí: límite de la calle y la curva que viene
    let v0 = K.vel * c.prisa; const i = L.tramo(c.s), lim = (m, s) => { v0 = Math.min(v0, Math.sqrt(m * m + 4 * Math.max(0, s))); }; if (i < tr.vm.length - 1) lim(tr.vm[i + 1], L.p[i + 1].c - c.s); if (en && c.con) lim(c.con.vm[Math.min(1, c.con.vm.length - 1)], tr.len - c.s); else if (!en) lim(tr.a.vm[Math.min(1, tr.a.vm.length - 1)], tr.len - c.s);
    v0 = Math.max(v0, 0.5); a = v > v0 ? Math.max(-3.5, c.acc * (1 - Math.pow(v / v0, 4))) : c.acc * (1 - Math.pow(v / v0, 4));
    if (c.alto || (en && K.alto)) { a = -3; culpa = 'orden'; }
    // el de adelante
    const pos = tr.autos.indexOf(c), dd = tr.len - c.s; let hay = false;
    if (pos > 0) { const o = tr.autos[pos - 1]; detras(o.s - o.len / 2 - punta, o.vel, S0, TIEMPO, 'auto'); hay = true; }
    if (!hay && dd < 60) {
      if (en) { for (const u of tr.sal) { const o = ult(u.autos); if (o && (u === c.con || o.s - o.len / 2 < 4)) { detras(dd + o.s - o.len / 2 - c.len / 2, o.vel, S0, TIEMPO, 'auto'); hay = u === c.con || hay; } } }
      if (!hay && c.con) { const o = ult(c.con.a.autos); if (o) detras((en ? dd + c.con.len : dd) + o.s - o.len / 2 - c.len / 2, o.vel, S0, TIEMPO, 'auto'); }
    }
    // la línea del cruce
    if (en && c.con && !c.ok) {
      const dl = tr.fin - punta; if (dl < v * v / (2 * 2.2) + 7 && pos === 0) { if (dl < 12 && !c.llega) c.llega = this.t || 0.001; if (this.pide(c, dl)) { c.ok = true; c.duda = 0; const q = { c, u: c.con, hasta: Infinity }; c.ocupa.push(q); c.con.n.ocup.push(q); c.espera = 0; } }
      if (!c.ok) { detras(Math.max(dl + 0.35, 0.05), 0, 0.35, 0.35, 'cruce'); if (v < 0.4 && dl < 3) c.espera += dt; }
    } else if (en && c.ok && c.con) {   // le dieron el paso pero no avanzó (algo lo detiene): lo devuelve
      const dl = tr.fin - punta, sem = c.con.n.sem; c.duda = v < 0.5 && dl > 0.2 ? c.duda + dt : 0; if (c.duda > 1.5 || (dl > v * v / 6 + 0.3 && sem && sem.modo !== 'inter' && sem.luz(tr.brazo) === 'r')) { c.ok = false; this.libera(c, ult(c.ocupa)); }
    }
    // pasos de peatones
    const paso = (p, dl) => {
      if (dl < -0.6 || dl > v * v / 4.4 + 8) return; const s = p.semaforo && p.semaforo.modo !== 'inter' ? p.semaforo.luz(en ? tr.dir : tr.a.dir) : null, puede = dl > v * v / (2 * 3.6);
      if (p.gente > 0 || (s === 'r') || (s === 'a' && puede) || (p.espera > 0 && p.camina === null && puede && c.cede < 12)) { detras(Math.max(dl + 0.35, 0.05), 0, 0.35, 0.35, 'paso'); if (v < 0.4) c.cede += dt; } };
    if (c.cede === undefined) c.cede = 0; if (v > 2) c.cede = 0;
    if (en) { for (const q of tr.pasos) paso(q.p, q.s - LINEA - punta); } else for (const q of tr.a.pasos) paso(q.p, tr.len + q.s - LINEA - punta + (q.s < 4 ? 0.6 : 0));
    // lo que esté en el camino: el jugador, un enemigo, un auto detenido
    const R0 = v * v / 5 + v * 0.8 + c.len / 2 + 4, x0 = c.g.position.x, z0 = c.g.position.z; let jugador = false;
    for (const o of this.obst) {
      const ox = o.x - x0, oz = o.z - z0; if (Math.abs(ox) > R0 + o.r || Math.abs(oz) > R0 + o.r || o.c === c || Math.abs(o.y - c.g.position.y) > 2.2) continue; const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), ad = ox * fx + oz * fz; if (ad < c.len * 0.25) continue;
      const q = c.s + ad <= tr.len || !c.con ? L.en(c.s + ad, _q) : (en ? c.con : tr.a).L.en(c.s + ad - tr.len, _q); if (Math.abs((o.x - q.x) * -q.dz + (o.z - q.z) * q.dx) > c.wid / 2 + o.r + 0.3 || Math.abs((o.x - q.x) * q.dx + (o.z - q.z) * q.dz) > 4) continue;
      detras(Math.max(0.05, ad - c.len / 2 - o.r), 0, 1.3, 0.5, o.que); if (culpa === 'jugador') jugador = true;
    }
    if ((c.tm -= dt) <= 0) { c.tm = 0.25 + Math.random() * 0.1; c.muro = this.muro(c, Math.min(16, v * 2 + 5)); } if (c.muro < Infinity) detras(Math.max(0.05, c.muro - c.odo), 0, 0.9, 0.4, 'pared');
    // avanza
    a = clamp(a, -8.5, c.acc); v = Math.max(0, v + a * dt); if (v < 0.06 && a <= 0) v = 0; c.vel = v; c.s += v * dt; c.odo += v * dt; c.culpa = culpa;
    if (v < 0.3) { c.quieto += dt; if (jugador && c.quieto > 3 && c.bocina <= 0) { c.bocina = 5 + Math.random() * 4; this.P.sound(c.g, 'bocina', 0.5); } } else c.quieto = 0; c.bocina -= dt;
    if (c.log) { if (!c.para && c.quieto > 0.5) { c.para = true; this.P.events.trigger(c.g, 'v_frena'); } else if (c.para && v > 1) { c.para = false; this.P.events.trigger(c.g, 'v_anda'); } }
    while (c.tr && c.s >= c.tr.len) {
      const t = c.tr, u = t.carril ? c.con : t.a; if (!u) { c.s = t.len; c.fuera = 'fin'; c.vel = 0; break; }   // una calle de un sentido que termina
      const k = t.autos.indexOf(c); t.autos.splice(k, 1); c.s -= t.len; c.tras = t; c.tr = u; u.autos.push(c); if (u.carril) { c.ok = false; c.llega = 0; c.espera = 0; const q = c.ocupa.find(q => q.u === t); if (q) q.hasta = c.odo - c.s + c.len / 2 + 0.3; this.elige(c); }
    }
    for (let i = c.ocupa.length - 1; i >= 0; i--) if (c.odo > c.ocupa[i].hasta) this.libera(c, c.ocupa[i]);
    this.pinta(c, dt);
  }
  /** pone el modelo sobre la línea: la trompa y la cola siguen el camino, y con eso gira y se inclina */
  pinta(c, dt) {
    const t = c.tr, h = c.len * 0.32, en = (s, o) => { if (s > t.len) { const u = t.carril ? c.con : t.a; if (u && (!t.carril || c.ok)) return u.L.en(Math.min(s - t.len, u.len), o); } else if (s < 0 && c.tras) return c.tras.L.en(c.tras.len + s, o); return t.L.en(s, o); };
    const f = en(c.s + h, _o), b = en(c.s - h, _w), g = c.g; c.yaw = Math.atan2(-(f.x - b.x), -(f.z - b.z)); const p = Math.atan2(f.y - b.y, h * 2); c.pitch = dt ? c.pitch + (p - c.pitch) * Math.min(1, dt * 10) : p;
    g.position.set((f.x + b.x) / 2, (f.y + b.y) / 2, (f.z + b.z) / 2); g.userData.moved = true;
    if (c.v) { c.v.yaw = c.yaw; c.v.pitch = c.pitch; c.v.roll = 0; c.v.speed = c.vel; c.v.sync(dt); } else g.rotation.set(c.pitch, c.yaw, 0, 'YXZ');
  }
  /** a cuántos metros (en su odómetro) hay una pared, un portón o una caja en el carril */
  muro(c, max) {
    const M = this.P.caminos.M, t = c.tr, u = t.carril ? c.con : t.a, antes = M.autos; M.autos = NADIE;
    try { for (let d = c.len / 2 + 0.3; d < c.len / 2 + max; d += 0.8) { const s = c.s + d, q = s <= t.len || !u ? t.L.en(Math.min(s, t.len), _q) : u.L.en(Math.min(s - t.len, u.len), _q); if (M.tapado(q.x, q.z, q.y, 0.7, 1.4)) return c.odo + d - c.len / 2 - 0.5; } } finally { M.autos = antes; }
    return Infinity;
  }
  /** los autos son sólidos: saca un cuerpo redondo del rectángulo del auto */
  empuja(p, r, yo = null) {
    for (const c of this.autos) {
      if (c.oculto || c.fuera === 'tomado' || c.v === yo && yo) continue; const o = c.g.position, dx = p.x - o.x, dz = p.z - o.z, R = c.len / 2 + r; if (Math.abs(dx) > R || Math.abs(dz) > R || Math.abs(p.y - o.y) > 1.8) continue;
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), a = dx * fx + dz * fz, l = dx * -fz + dz * fx, A = c.len / 2 + r, W = c.wid / 2 + r; if (Math.abs(a) >= A || Math.abs(l) >= W) continue;
      if (W - Math.abs(l) < A - Math.abs(a)) { const k = (l < 0 ? -W : W) - l; p.x += -fz * k; p.z += fx * k; } else { const k = (a < 0 ? -A : A) - a; p.x += fx * k; p.z += fz * k; }
    }
  }
  golpea(c) {   // ¿le pega al jugador que va a pie?
    if ((c.golpe -= 0.016) > 0 || c.vel < 2.2) return; const P = this.P, dx = P.pos.x - c.g.position.x, dz = P.pos.z - c.g.position.z; if (Math.abs(dx) > 7 || Math.abs(dz) > 7 || Math.abs(P.pos.y - c.g.position.y) > 1.6) return;
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), a = dx * fx + dz * fz, l = dx * -fz + dz * fx; if (a < c.len * 0.2 || a > c.len / 2 + 0.5 || Math.abs(l) > c.wid / 2 + 0.3) return;
    c.golpe = 1; const k = c.vel; c.vel = 0; P.damage(Math.round(clamp(k * 2.4, 6, 40)), c.g); P.sfx('choque', Math.min(1, k / 12)); P.vel?.set?.(fx * k * 0.8, 0, fz * k * 0.8); const K = (c.tr.carril ? c.tr : c.tr.a).K.k; P.events.trigger(K.g, 't_choca');
  }

  // ---------------- peatones ----------------
  colocaPeaton(p, inicial = false) {
    this.sueltaP(p); const q = this.puesto(this.puestosG, 'gente', p.clase, inicial ? 4 : 24, 75, () => true, inicial); if (!q) { p.oculto = true; p.g.visible = false; p.g.position.set(0, -600, 0); return false; }
    p.sd = q.l; p.s = q.s; p.dir = Math.random() < 0.5 ? 1 : -1; p.oculto = false; p.volver = false; p.g.visible = true; p.n.estado = 'acera'; const o = this.lugar(p); p.g.position.set(o.x, o.y, o.z); p.g.rotation.y = Math.atan2(-o.dx * p.dir, -o.dz * p.dir); return true;
  }
  sueltaP(p) { if (p.quiere) { p.quiere[0].p.espera--; p.quiere = null; } if (p.sd?.tipo === 'paso') p.sd.p.gente--; p.sd = null; }
  lugar(p) { const o = p.sd.L.en(p.s, _o), m = p.sd.tipo === 'esquina' ? 0 : p.off; o.x -= o.dz * m * p.dir; o.z += o.dx * m * p.dir; return o; }
  /** ¿alcanza a cruzar? el semáforo, y si no hay, los autos que vienen */
  puedeCruzar(p, vel) {
    const e = p.e, T = e.c.h * 2 / vel + 0.6; if (p.camina === false) return false; if (p.camina !== null && p.camina !== true && p.camina < T) return false;
    for (const d of e.car) for (const l of d) { const q = l.pasos.find(q => q.p === p); for (const c of l.autos) { const dl = q.s - LINEA - c.s - c.len / 2; if (Math.abs(c.s - q.s) < c.len / 2 + 1.5) return false; if (c.s < q.s && c.vel > 0.5 && dl < c.vel * c.vel / (2 * 2.6) + 0.5 && dl / c.vel < T + 1) return false; } }
    if (p.n) for (const { c, u } of p.n.ocup) { if (u.a.e === e && u.a.a === p.n) return false; if (u.de.brazo === p.b && (c.tr === u.de || (c.tr === u && c.s - c.len / 2 < 1.5))) return false; }
    return true;
  }
  sigueP(p) {   // llegó a la punta: ¿por dónde sigue?
    const N = p.dir > 0 ? p.sd.fin : p.sd.ini; let t = 0, m = null; for (const x of N.s) { if (x[0] === p.sd) continue; const w = x[0].tipo === 'paso' ? (p.noCruza === x[0] ? 0 : 0.8) : 1; if (!w) continue; t += w; if (Math.random() * t < w) m = x; }
    if (!m) { p.dir = -p.dir; return; }
    if (m[0].tipo === 'paso') { p.quiere = m; p.tEsp = 0; m[0].p.espera++; return; } this.entra(p, m);
  }
  entra(p, m) { if (p.sd?.tipo === 'paso') p.sd.p.gente--; p.sd = m[0]; p.dir = m[1]; p.s = m[1] > 0 ? 0 : m[0].len; p.noCruza = p.sd.tipo === 'paso' ? null : p.noCruza; if (p.sd.tipo === 'paso') { p.sd.p.gente++; p.noCruza = p.sd; if (p.d.logic) this.P.events.trigger(p.g, 'n_cruza'); } }
  /** un cuadro de un peatón; lo llama Npc.update mientras camina por la calle */
  pasoPeaton(n, dt) {
    const p = n.peaton, g = n.g, P = this.P; if (p.oculto) return;
    if (!p.sd) { let m = null, d0 = Infinity; for (const q of this.puestosG) { const d = H(q.x - g.position.x, q.z - g.position.z); if (d < d0) { d0 = d; m = q; } } if (!m) return; const c = m.l.L.cerca(g.position.x, g.position.z); p.sd = m.l; p.s = c.s; p.volver = true; }
    let o = this.lugar(p); const falta = H(o.x - g.position.x, o.z - g.position.z); if (falta > 2.5) p.volver = true;
    if (p.volver) { if (falta < 0.35) p.volver = false; else { n.vel = p.vel; if (falta < 1.2) n.andar(o.x - g.position.x, o.z - g.position.z, dt); else if (n.haciaPunto({ x: o.x, y: o.y, z: o.z }, dt) === false) n.andar(o.x - g.position.x, o.z - g.position.z, dt); return; } }
    if (p.quiere) { const z = p.quiere[0]; p.tEsp += dt; if (p.tEsp > 0.4 && this.puedeCruzar(z.p, p.vel * 1.25)) { const m = p.quiere; z.p.espera--; p.quiere = null; this.entra(p, m); } else { if (p.tEsp > 28) { z.p.espera--; p.quiere = null; p.noCruza = z; p.dir = -p.dir; } const q = z.L.en(z.len / 2, _q); g.rotation.y = gira(g.rotation.y, Math.atan2(-(q.x - g.position.x), -(q.z - g.position.z)), 1 - Math.exp(-6 * dt)); return; } }
    const vel = p.vel * (p.sd.tipo === 'paso' ? 1.25 : 1); let av = vel * dt, corre = 0;
    if (!P.life?.driving) { const dx = P.pos.x - g.position.x, dz = P.pos.z - g.position.z, d = H(dx, dz); if (d < 1.5 && Math.abs(P.pos.y - g.position.y) < 1.5) { const e = p.sd.L.en(p.s, _q), hx = e.dx * p.dir, hz = e.dz * p.dir; if (dx * hx + dz * hz > 0) { corre = dx * -hz + dz * hx > 0 ? -0.8 : 0.8; if (d < 0.65) av *= 0.25; } } }   // te esquiva
    p.lado = (p.lado || 0) + (corre - (p.lado || 0)) * Math.min(1, dt * 5); if (falta < 0.8) p.s += av * p.dir;
    let vueltas = 0; while ((p.s >= p.sd.len && p.dir > 0) || (p.s <= 0 && p.dir < 0)) { p.s = clamp(p.s, 0, p.sd.len); const s = p.sd; this.sigueP(p); if (p.quiere || p.sd === s || ++vueltas > 2) break; }
    o = this.lugar(p); o.x -= o.dz * p.lado * p.dir; o.z += o.dx * p.lado * p.dir; const mx = o.x - g.position.x, mz = o.z - g.position.z, m = H(mx, mz), k = m > 1e-4 ? Math.min(1, vel * 1.7 * dt / m) : 0;
    g.position.x += mx * k; g.position.z += mz * k; g.position.y += (o.y - g.position.y) * Math.min(1, dt * 12); g.userData.moved = true; n.paso = Math.min(m * k / dt, vel * 1.7);
    if (m * k > 0.002) g.rotation.y = gira(g.rotation.y, Math.atan2(-mx, -mz), 1 - Math.exp(-8 * dt));
  }
  /** un disparo cerca: la gente sin lógica propia sale corriendo */
  susto(pos, r = 30) { for (const p of this.gente) if (!p.oculto && !p.d.logic && H(p.g.position.x - pos.x, p.g.position.z - pos.z) < r && p.n.estado !== 'huye') p.n.ir('huye', 1.5); }

  // ---------------- cuadro ----------------
  update(dt) {
    const t0 = performance.now(), P = this.P, L = P.life; dt = Math.min(dt, 0.05); this.t += dt; for (const s of this.semaforos) s.update(dt);
    for (const p of this.R.pasos) { const s = p.semaforo || p.n?.sem; p.camina = !s || s.modo === 'inter' ? null : p.semaforo ? (s.modo === 'rojo' ? 99 : s.enRojo(0)) || false : p.b.e.car[p.b.f ? 0 : 1].length ? s.enRojo(p.b) || false : null; }
    // lo que puede haber sobre la calzada
    const O = this.obst; O.length = 0; const x = P.pos.x, z = P.pos.z, pon = (g, r, que, c) => { const q = g.position; if (Math.abs(q.x - x) < LEJOS_A && Math.abs(q.z - z) < LEJOS_A) O.push({ x: q.x, y: q.y, z: q.z, r, que, c }); };
    if (L?.driving) pon(L.driving.g, L.driving.r * 0.9, 'jugador', L.driving.ia); else O.push({ x, y: P.pos.y, z, r: 0.35, que: 'jugador', c: null });
    for (const n of P.npcs) { if (!n.g.visible) continue; const p = n.peaton; if (p && (p.oculto || (p.sd && p.sd.tipo !== 'paso' && !p.volver && n.estado === 'acera'))) continue; pon(n.g, 0.35, 'npc', null); }
    for (const e of P.enemies) if (e.g.visible && !e.sm.is('muerto')) pon(e.g, 0.4, 'enemigo', null);
    if (L) { for (const v of L.parked) if (!v.ia || v.ia.fuera) pon(v.g, v.r * 0.85, 'auto', null); for (const v of L.wrecks) pon(v.g, v.r * 0.85, 'auto', null); for (const q of L.police) pon(q.v.g, q.v.r, 'auto', null); }
    for (const c of this.autos) {
      if (c.v) { if (c.v.exploded || c.v.dead) { if (c.fuera !== 'roto') { this.saca(c); c.fuera = 'roto'; c.quieto = 0; } } else if (L?.driving === c.v && c.fuera !== 'tomado') this.toma(c); }
      if (c.oculto) continue; if (c.fuera) { c.quieto += dt; continue; }
      this.mueve(c, dt); if (!L?.driving && c.tr) this.golpea(c);
    }
    for (const p of this.gente) if (p.sd && !['acera', 'mira', 'habla', 'espera', 'quieto'].includes(p.n.estado)) this.sueltaP(p);
    // reutilizar: uno por cuadro
    this.camara(); const nA = this.autos.length, nG = this.gente.length;
    if (nA) { const c = this.autos[this.ia = (this.ia + 1) % nA]; this.revisaAuto(c); }
    if (nG) { const p = this.gente[this.ig = (this.ig + 1) % nG], q = p.g.position; if (p.oculto) { if (this.falta(this.gente, p, 'gente')) this.colocaPeaton(p); } else { const d = H(q.x - x, q.z - z), ve = d < LEJOS_G && this.seVe(q.x, q.y, q.z, 1); if (!ve && (d > LEJOS_G || this.activos(this.gente, p.clase) > this.quiere('gente', p.clase))) this.colocaPeaton2(p); } }
    if ((this.tA = (this.tA || 0) + dt) > 2) { this.tA = 0; for (const k of this.calles) { let n = 0; for (const c of this.autos) if (c.quieto > 14 && !c.fuera && c.tr?.K === k.K) n++; if (n > 2 && !k.atasco) { k.atasco = true; P.events.trigger(k.g, 't_atasco'); } else if (!n) k.atasco = false; } }
    this.ms += (performance.now() - t0 - this.ms) * 0.05;
  }
  colocaPeaton2(p) { if (this.activos(this.gente, p.clase) > this.quiere('gente', p.clase)) { this.sueltaP(p); p.oculto = true; p.g.visible = false; p.g.position.set(0, -600, 0); } else this.colocaPeaton(p); }
  revisaAuto(c) {
    const P = this.P; if (c.oculto) { if (this.falta(this.autos, c, 'autos')) this.colocaAuto(c); return; }
    if (c.fuera === 'tomado' && P.life?.driving === c.v) return; const q = c.g.position, d = H(q.x - P.pos.x, q.z - P.pos.z); if (d < LEJOS_A && this.seVe(q.x, q.y, q.z, c.len / 2) && d < 110) return;
    const sobra = this.activos(this.autos, c.clase) > this.quiere('autos', c.clase);
    if (c.fuera === 'tomado' ? d > 80 && c.quieto > 20 : c.fuera === 'roto' ? d > 35 && c.quieto > 15 : c.fuera === 'fin' || d > LEJOS_A || sobra || (c.quieto > 25 && d > 30)) { if (sobra) { if (c.fuera === 'roto') this.rehace(c); else this.esconde(c); } else this.colocaAuto(c); }
  }
}
