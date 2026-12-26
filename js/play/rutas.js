// Rutas (v3.25): cualquier objeto puede recorrer una lista de puntos. Los NPC y los enemigos caminan
// (chocan con las paredes); lo demás (autos, plataformas, barcos) se desplaza directo y gira hacia donde va.
import * as THREE from 'three';
import { Guia, pasoEnemigo } from './caminos.js';

const _p = new THREE.Vector3();
const gira = (de, a, k) => { const d = Math.atan2(Math.sin(a - de), Math.cos(a - de)); return de + d * k; };

export class Rutas {
  constructor(P) { this.P = P; this.m = new Map(); }
  empezar(g, ref, vel, modo) {
    const pts = this.P.events.buscar(ref || '', g).filter(o => o !== g).sort((a, b) => a.userData.entity.name.localeCompare(b.userData.entity.name, 'es', { numeric: true })).map(o => o.position.clone());
    if (!pts.length) { this.P.app.console?.log?.(`⚠ Lógica: la ruta de "${g.userData.entity.name}" no tiene puntos.`, 'warn'); return; }
    let i = 0, min = Infinity;   // parte por el punto más cercano
    pts.forEach((q, k) => { const d = q.distanceToSquared(g.position); if (d < min) { min = d; i = k; } });
    this.m.get(g)?.guia?.suelta(); this.P.caminos.parar(g); this.P.caminos.viajes.delete(g);
    this.m.set(g, { g, pts, i, paso: 1, vel: Math.max(0, vel), modo, quieto: false });
    this.npc(g)?.ir('ruta');
  }
  npc(g) { return g.userData.entity.type === 'npc' ? g.userData.rt : null; }
  /** ajuste de la escena: los que caminan rodean paredes y muebles entre punto y punto */
  rodea(r, n, dt) {
    const P = this.P, g = r.g, q = r.pts[r.i], L = r.vel * dt, G = r.guia ||= new Guia(P.caminos, n ? 0.32 : 0.4, n ? 1.7 : 1.6); if (n) n.vel = r.vel;
    const s = P.caminos.M.suelo(q.x, q.z, q.y + 0.45), hay = G.hacia(g.position, g.position.y, q.x, s < q.y - 4 ? g.position.y : s, q.z, dt, L);
    if (!hay) { if (G.modo === 'sin') this.llegar(r); return; }
    const dx = G.x - g.position.x, dz = G.z - g.position.z;
    r.atasco = (n ? n.andar(dx, dz, dt) : pasoEnemigo(P, g, dx, dz, L, dt)) ? 0 : (r.atasco || 0) + dt;
    if (r.atasco > 1) { r.atasco = 0; G.falla(); if ((r.fallos = (r.fallos || 0) + 1) > 2) this.llegar(r); }
  }
  parar(g) { const r = this.m.get(g); if (r) r.quieto = true; if (r && this.npc(g)?.estado === 'ruta') this.npc(g).ir('quieto'); }
  seguir(g) { const r = this.m.get(g); if (!r) return; r.quieto = false; this.npc(g)?.ir('ruta'); }
  update(dt) {
    for (const r of this.m.values()) {
      const g = r.g, t = g.userData.entity.type;
      if (r.quieto || t === 'npc' || (!g.visible && !g.userData.fondo) || g.userData.hidden) continue;   // los NPC avanzan en su propio turno
      if (t === 'enemigo' && !g.userData.rt?.sm.is('idle')) continue;             // si te persigue, la ruta espera
      this.avanzar(r, dt);
    }
  }
  /** un paso del NPC (lo pide npcs.js cuando su estado es "ruta") */
  pasoNpc(n, dt) { const r = this.m.get(n.g); if (r && !r.quieto) this.avanzar(r, dt, n); else n.ir('quieto'); }
  avanzar(r, dt, n = null) {
    const g = r.g, q = r.pts[r.i], dx = q.x - g.position.x, dz = q.z - g.position.z, d = Math.hypot(dx, dz), L = r.vel * dt;
    if (d <= Math.max(n ? 0.25 : 0.02, L)) return this.llegar(r);
    if (this.P.game.rodear && (n || g.userData.entity.type === 'enemigo')) return this.rodea(r, n, dt);
    if (n) { n.vel = r.vel; n.atasco = n.andar(dx, dz, dt) ? 0 : n.atasco + dt; if (n.atasco > 2) { n.atasco = 0; this.llegar(r); } return; }
    const P = this.P, k = L / d;
    g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-6 * dt));
    if (g.userData.entity.type === 'enemigo') {
      const y = g.position.y, p = _p.set(g.position.x + dx * k, y, g.position.z + dz * k); P.collide(p, 0.4, y, 1.6);
      const hecho = Math.hypot(p.x - g.position.x, p.z - g.position.z), gy = P.groundAt(p.x, p.z, 0.25, y + 0.45);
      g.position.set(p.x, gy > -Infinity ? gy : y, p.z);
      r.atasco = hecho > L * 0.3 ? 0 : (r.atasco || 0) + dt; if (r.atasco > 2) { r.atasco = 0; this.llegar(r); }
    } else {
      g.position.x += dx * k; g.position.z += dz * k; g.position.y += (q.y - g.position.y) * k;
      if (g.userData.rt?.K) g.userData.rt.yaw = g.rotation.y;   // vehículo
    }
    g.userData.moved = true;
  }
  llegar(r) {
    const N = r.pts.length; let fin = false; r.fallos = 0;
    if (r.modo === 'ida' && N > 1) { if (r.i + r.paso < 0 || r.i + r.paso >= N) r.paso = -r.paso; r.i += r.paso; }
    else if (r.modo === 'vuelta' && N > 1) r.i = (r.i + 1) % N;
    else if (r.i + 1 < N) r.i++;
    else { fin = true; r.guia?.suelta(); this.m.delete(r.g); if (this.npc(r.g)?.estado === 'ruta') this.npc(r.g).ir('quieto'); }
    this.P.events.trigger(r.g, 'ruta_punto');
    if (fin) this.P.events.trigger(r.g, 'ruta_fin');
  }
}
