// NPC (v3.24): personaje que no pelea. El motor sabe esperar, caminar, mirar, hablar, seguir y huir;
// cuándo hace cada cosa lo deciden los bloques de su lógica (core/elementos.js).
import { NPC_DEFAULTS } from '../core/elementos.js';
import { Guia } from './caminos.js';
import { andarPersona, tumbar } from '../game/personas.js';

const LEJOS = 90, PASO = 0.45;   // más allá de 90 m se queda quieto (ahorra trabajo al celular)
const gira = (de, a, k) => { const d = Math.atan2(Math.sin(a - de), Math.cos(a - de)); return de + d * k; };

export class Npc {
  constructor(P, g, d) {
    this.P = P; this.g = g; this.d = d; this.c = { ...NPC_DEFAULTS, ...(d.npc || {}) };
    this.base = g.position.clone(); this.dest = g.position.clone();
    this.estado = 'quieto'; this.t = 0; this.vel = this.c.velocidad; this.cerca = false; this.nFrase = 0;
    this.atasco = 0; this.fase = 0; this.paso = 0; this.caido = 0; this.persona = g.children.find(o => o.userData.legs) || null;
  }
  avisa(t) { this.P.events.trigger(this.g, t); }
  ir(estado, vel) { this.estado = estado; if (vel !== undefined) this.vel = vel; this.atasco = 0; }
  esperar(seg) { this.ir('espera'); this.t = Math.max(0, seg); }
  patrullar(vel, radio) {
    if (this.peaton) { this.peaton.vel = Math.max(0.3, vel); return this.ir('acera'); }
    this.ir('patrulla', vel);
    const a = Math.random() * Math.PI * 2, r = radio * Math.sqrt(Math.random());
    this.dest.set(this.base.x + Math.cos(a) * r, this.base.y, this.base.z + Math.sin(a) * r);
  }
  hablar(frase) {
    const l = String(frase ?? '').split('|').map(s => s.trim()).filter(Boolean); this.ir('habla'); this.t = 0;
    if (!l.length) return;
    const dice = this.P.events.text(l[this.nFrase++ % l.length]);
    this.t = Math.min(7, 1.4 + dice.length * 0.05);
    this.P.message(`${this.d.name}: ${dice}`, this.t * 1000);
  }
  /** un paso en esa dirección; devuelve false si algo lo tapa o hay un vacío delante */
  andar(dx, dz, dt) {
    const g = this.g, m = Math.hypot(dx, dz) || 1, L = this.vel * dt, y = g.position.y;
    g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-9 * dt));
    if (L <= 0) return true;
    const p = this.P._npcP.set(g.position.x + dx / m * L, y, g.position.z + dz / m * L);
    this.P.collide(p, 0.32, y, 1.7);
    const gy = this.P.groundAt(p.x, p.z, 0.2, y + PASO), hecho = Math.hypot(p.x - g.position.x, p.z - g.position.z);
    if (gy > -Infinity && gy < y - 1.2) return false;
    g.position.x = p.x; g.position.z = p.z; if (gy > -Infinity) g.position.y = gy;
    g.userData.moved = true; this.paso = hecho / dt;
    return hecho > L * 0.3;
  }
  /** un paso hacia un punto, rodeando lo que estorba. false = no hay cómo acercarse más */
  haciaPunto(q, dt) {
    const g = this.g, G = this.guia ||= new Guia(this.P.caminos, 0.32, 1.7);
    if (!G.hacia(g.position, g.position.y, q.x, q.y, q.z, dt, this.vel * dt)) return G.modo === 'sin' ? false : null;
    this.atasco = this.andar(G.x - g.position.x, G.z - g.position.z, dt) ? 0 : this.atasco + dt;
    if (this.atasco > 1) { this.atasco = 0; G.falla(); }
    return true;
  }
  update(dt) {
    const g = this.g, P = this.P;
    if (!g.visible || g.userData.hidden) return;
    if (this.peaton && this.estado === 'quieto') this.estado = 'acera';   // peatón de una calle: si nada más lo ocupa, sigue su camino
    const cae = this.estado === 'caido' ? 1 : 0;   // tendido en el suelo
    if (this.caido !== cae) { this.caido += Math.sign(cae - this.caido) * Math.min(Math.abs(cae - this.caido), dt * 2.5); tumbar(g, this.caido); }
    if (cae) return;
    const dx = P.pos.x - g.position.x, dz = P.pos.z - g.position.z, dist = Math.hypot(dx, dz);
    if (dist > LEJOS && this.estado !== 'va') return;
    this.paso = 0;
    if (this.estado !== 'habla') {   // mientras habla no se interrumpe
      if (!this.cerca && dist <= this.c.cerca && Math.abs(P.pos.y - g.position.y) < 3) { this.cerca = true; this.avisa('n_cerca'); }
      else if (this.cerca && dist > this.c.cerca + 1) { this.cerca = false; this.avisa('n_lejos'); }
    }
    switch (this.estado) {
      case 'espera': if ((this.t -= dt) <= 0) { this.estado = 'quieto'; this.avisa('n_espera'); } break;
      case 'patrulla': {
        const x = this.dest.x - g.position.x, z = this.dest.z - g.position.z;
        if (Math.hypot(x, z) < 0.25 || this.atasco > 0.8) { this.estado = 'quieto'; this.avisa('n_llega'); break; }
        if (P.game.rodear) { if (this.haciaPunto(this.dest, dt) === false) { this.estado = 'quieto'; this.avisa('n_llega'); } break; }
        this.atasco = this.andar(x, z, dt) ? 0 : this.atasco + dt; break;
      }
      case 'habla':
        if ((this.t -= dt) <= 0) { this.estado = 'quieto'; this.cerca = false; this.avisa('n_calla'); break; }   // si sigues ahí, vuelve a notarte
      // falls through
      case 'mira': if (dist > 0.1) g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-7 * dt)); break;
      case 'acera': P.transito.pasoPeaton(this, dt); break;
      case 'ruta': P.rutas.pasoNpc(this, dt); break;
      case 'va': P.caminos.pasoNpc(this, dt); break;
      case 'sigue': if (P.game.rodear && (dist > 1.9 || Math.abs(P.pos.y - g.position.y) > 1.7)) { this.haciaPunto(P.caminos.jugador(0.32, 1.7), dt); if (!this.paso) g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-7 * dt)); } else if (dist > 1.9) this.andar(dx, dz, dt); else g.rotation.y = gira(g.rotation.y, Math.atan2(-dx, -dz), 1 - Math.exp(-7 * dt)); break;
      case 'huye': {
        const v = this.vel; this.vel = v * 3;
        if (P.game.rodear) {   // busca por dónde salir en vez de apretarse contra la pared
          this.tHuye = (this.tHuye || 0) - dt; const q = this.escape;
          if (!q || this.tHuye <= 0 || Math.hypot(q[0] - g.position.x, q[1] - g.position.z) < 0.4) { this.tHuye = 0.7; this.escape = P.caminos.salida(g.position, g.position.y, 0.32, 1.7, P.pos); }
          const s = this.escape; this.atasco = s && this.andar(s[0] - g.position.x, s[1] - g.position.z, dt) ? 0 : this.atasco + dt; this.vel = v;
          if (dist > 18 || this.atasco > 1.5) { this.escape = null; this.estado = 'quieto'; this.avisa('n_llega'); }
          break;
        }
        this.atasco = this.andar(-dx, -dz, dt) ? 0 : this.atasco + dt; this.vel = v;
        if (dist > 18 || this.atasco > 1.5) { this.estado = 'quieto'; this.avisa('n_llega'); }
        break;
      }
    }
    if (dist < 0.6 && this.estado !== 'acera' && Math.abs(P.pos.y - g.position.y) < 1.7) {   // el jugador lo empuja un poco
      const p = P._npcP.set(g.position.x - dx * 0.3, g.position.y, g.position.z - dz * 0.3);
      if (this.paso && (P.game.rodear || this.estado === 'va')) {   // va caminando: te esquiva por el lado que le queda más a mano
        const hx = -Math.sin(g.rotation.y), hz = -Math.cos(g.rotation.y), s = hx * dz - hz * dx < 0 ? 1 : -1, k = this.vel * dt / Math.max(dist, 0.05); p.x -= dz * s * k; p.z += dx * s * k;
      }
      P.collide(p, 0.32, g.position.y, 1.7); g.position.x = p.x; g.position.z = p.z;
    }
    if (this.persona && (this.paso > 0 || this.andaba)) { if (!this.paso) this.fase = 0; this.fase = andarPersona(this.persona, this.fase, this.paso, dt); this.andaba = this.paso > 0; }
  }
}
