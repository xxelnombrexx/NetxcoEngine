// Memoria de la partida (v3.25). Con "Las escenas recuerdan lo que pasó" (Ajustes › Jugador), al volver a una escena
// siguen abiertas las puertas, tomados los objetos y caídos los enemigos. También guarda y carga la partida.
// app.memoria: { [id de escena]: { obj: { [id]: {…} }, dis: [disparadores ya usados], var: { [id]: variables propias } } }
import * as THREE from 'three';

const CLAVE = 'nextco_partida_';
const simple = (v) => ['number', 'string', 'boolean'].includes(typeof v);

export class Recuerdo {
  constructor(P) { this.P = P; this.app = P.app; }
  get activo() { return !!this.P.game?.recordar && !this.P.menuMode; }
  objetos() { return [...this.app.engine.root.children].filter(g => g.userData.entity && !g.userData.entity.deCalle); }
  /** anota cómo quedó la escena actual */
  anotar() {
    const P = this.P; if (!this.activo || !P.events) return;
    const obj = {}, dis = [], vars = {};
    for (const g of this.objetos()) {
      const d = g.userData.entity, rt = g.userData.rt, o = {}, visto = d.visible !== false, ve = !g.userData.hidden && (g.visible || !!g.userData.fondo);
      if (visto !== ve) o.v = ve ? 1 : 0;
      const b = P.events.tweens.get(g)?.to || g.position;   // una puerta a medio abrir queda abierta
      if (!['objeto', 'pickup', 'particulas', 'npc'].includes(d.type) && g.userData.basePos && b.distanceToSquared(g.userData.basePos) > 1e-4) o.p = b.toArray().map(x => +x.toFixed(3));
      if (d.type === 'enemigo' && rt) { if (rt.sm.is('muerto')) { o.m = 1; o.p = g.position.toArray(); } else if (rt.hp !== (d.enemy?.hp ?? 3)) o.h = rt.hp; }
      if (d.type === 'pickup' && rt?.taken) o.t = 1;
      if (Object.keys(o).length) obj[d.id] = o;
    }
    for (const h of P.events.handlers) if (h.ev.once && h.fired && h.bloque) dis.push(h.g.userData.entity.id + ' ' + h.bloque.id);
    for (const [id, G] of P.events.grafos) {
      for (const c of G.nodos.values()) if (c.paso) dis.push(id + ' ' + c.id);
      const v = {}; for (const n in G.L.val) if (simple(G.L.val[n])) v[n] = G.L.val[n]; if (Object.keys(v).length) vars[id] = v;
    }
    (this.app.memoria ||= {})[this.app.playSceneId] = { obj, dis, var: vars };
  }
  /** deja la escena recién cargada como estaba. Lo llama EventSystem.init antes de "Al iniciar la partida" */
  aplicar(E) {
    const P = this.P, M = this.activo && this.app.memoria?.[this.app.playSceneId]; if (!M) return;
    for (const g of this.objetos()) {
      const o = M.obj[g.userData.entity.id]; if (!o) continue;
      const rt = g.userData.rt;
      if (o.v !== undefined) { g.visible = !!o.v; g.userData.hidden = !o.v; if (!o.v) g.userData.emitter?.stop(); }
      if (o.p) g.position.fromArray(o.p);
      if (o.m && rt) { rt.mudo = true; rt.hp = 0; rt.fin = true; rt.sm.go('muerto'); rt.mudo = false; rt.caido = 1; }
      if (o.h !== undefined && rt) rt.hp = o.h;
      if (o.t && rt) { rt.taken = true; g.visible = false; }
      g.userData.moved = true;
    }
    const dis = new Set(M.dis);
    for (const h of E.handlers) if (h.bloque && dis.has(h.g.userData.entity.id + ' ' + h.bloque.id)) h.fired = true;
    for (const [id, G] of E.grafos) { for (const c of G.nodos.values()) if (c.n.t === 'una_vez' && dis.has(id + ' ' + c.id)) c.paso = true; Object.assign(G.L.val, M.var[id]); }
  }

  // ---------------- guardar y cargar ----------------
  get clave() { return CLAVE + (this.app.projectName || 'juego'); }
  leer() { try { return JSON.parse(localStorage.getItem(this.clave)); } catch { return null; } }
  hay() { return !!this.leer(); }
  guardar() {
    const P = this.P; if (P.menuMode) return;
    this.anotar();
    const vars = {}; for (const k in P.events.vars) { const v = P.events.vars[k]; if (simple(v)) vars[k] = v; }
    const x = { escena: this.app.playSceneId, pos: P.pos.toArray(), yaw: P.yaw, lleva: { ...P.carryState(), vars }, memoria: this.app.memoria || {} };
    try { localStorage.setItem(this.clave, JSON.stringify(x)); P.message('Partida guardada', 2000); } catch { P.message('No se pudo guardar la partida', 2400); }
  }
  cargar() {
    const x = this.leer(); if (!x || !this.app.sceneById(x.escena)) { this.P.message('No hay una partida guardada', 2200); return; }
    this.app.gotoScene(x.escena, { partida: x });
  }
  /** pone al jugador en un lugar de la escena: el nombre de un objeto o { pos, yaw } */
  llegar(ref) {
    const P = this.P; if (!ref) return;
    let pos, yaw;
    if (typeof ref === 'string') {
      const g = this.objetos().find(o => o.userData.entity.name === ref); if (!g) return this.app.console?.log?.(`⚠ No hay ningún objeto llamado "${ref}" en esta escena: se usa el Spawn.`, 'warn');
      pos = g.position; yaw = g.rotation.y;
    } else { pos = new THREE.Vector3().fromArray(ref.pos); yaw = ref.yaw; }
    P.pos.copy(pos); P.yaw = P.tYaw = yaw; P.vel.set(0, 0, 0); P.vy = 0; P.eyeY = P.pos.y + 1.58;
    P.placeCamera(0);
  }
}
