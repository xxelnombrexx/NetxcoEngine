// Sistema de eventos programables (tipo UnityEvent / Trigger):
// CUANDO pasa algo (disparador) → SI se cumple una condición → HACER una lista de acciones sobre objetivos.
import * as THREE from 'three';

export const EVENT_TRIGGERS = {
  inicio:   'Al iniciar la partida',
  entrar:   'El jugador entra en la zona',
  salir:    'El jugador sale de la zona',
  usar:     'Al usar (E / ✋)',
  disparo:  'Al recibir un disparo',
  muerte:   'Al morir (enemigo)',
  tiempo:   'Tras N segundos de juego',
  global:   'Evento global (nombre)',
  variable: 'Cuando la condición se cumple',
};
export const EVENT_ACTIONS = {
  mensaje:    { label: 'Mostrar mensaje', params: ['texto'] },
  variable:   { label: 'Variable (=, +, -)', params: ['nombre', 'op', 'valor'] },
  ocultar:    { label: 'Ocultar', target: true },
  mostrar:    { label: 'Mostrar', target: true },
  destruir:   { label: 'Destruir', target: true },
  mover:      { label: 'Mover (desplazamiento)', target: true, params: ['x', 'y', 'z', 'seg'] },
  volver:     { label: 'Volver a su posición', target: true, params: ['seg'] },
  animar:     { label: 'Reproducir animación', target: true, params: ['clip'] },
  particulas: { label: 'Partículas', target: true, params: ['modo'] },
  impulso:    { label: 'Impulso físico', target: true, params: ['x', 'y', 'z'] },
  estado:     { label: 'Enviar evento a su máquina', target: true, params: ['evento'] },
  sonido:     { label: 'Reproducir sonido (en el objetivo)', target: true, params: ['sonido', 'volumen'] },
  emitir:     { label: 'Emitir evento global', params: ['evento'] },
  comando:    { label: 'Comando de consola', params: ['comando'] },
  salud:      { label: 'Salud del jugador (+/-)', params: ['valor'] },
  teleport:   { label: 'Teletransportar jugador', params: ['x', 'y', 'z'] },
  victoria:   { label: 'Ganar el nivel' },
  dar_objeto: { label: 'Dar objeto al jugador', params: ['objeto', 'cantidad'] },
  quitar_objeto: { label: 'Quitar objeto al jugador', params: ['objeto', 'cantidad'] },
  escena:     { label: 'Cargar escena', params: ['escena'] },
  ui:         { label: 'Lienzo UI: mostrar/ocultar/alternar', params: ['accion', 'elemento'] },
  ui_texto:   { label: 'Lienzo UI: cambiar texto', params: ['elemento', 'texto'] },
};
export const EVENT_PRESETS = {
  zonaMensaje: { label: '💬 Mensaje al entrar', ev: { on: 'entrar', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'Algo se mueve en la oscuridad…' } }] } },
  llave: { label: '🔑 Recoger llave (usar)', ev: { on: 'usar', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'variable', target: 'self', p: { nombre: 'llaves', op: '+', valor: '1' } }, { do: 'mensaje', target: 'self', p: { texto: 'Tienes una llave' } }, { do: 'ocultar', target: 'self', p: {} }] } },
  puertaLlave: { label: '🚪 Abrir solo con llave', ev: { on: 'usar', value: '', once: true, delay: 0, cond: 'llaves >= 1', actions: [{ do: 'mover', target: 'self', p: { x: '0', y: '2.9', z: '0', seg: '1' } }, { do: 'variable', target: 'self', p: { nombre: 'llaves', op: '-', valor: '1' } }] } },
  emboscada: { label: '👹 Emboscada (zona)', ev: { on: 'entrar', value: '', once: true, delay: 0.3, cond: '', actions: [{ do: 'mostrar', target: 'tag:Emboscada', p: {} }, { do: 'comando', target: 'self', p: { comando: 'weather tormenta' } }, { do: 'mensaje', target: 'self', p: { texto: '¡Emboscada!' } }] } },
  explotar: { label: '💥 Explota al disparar', ev: { on: 'disparo', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'particulas', target: 'self', p: { modo: 'rafaga' } }, { do: 'impulso', target: 'tag:Física', p: { x: '0', y: '6', z: '0' } }, { do: 'ocultar', target: 'self', p: {} }] } },
};
export function emptyEvent() { return { on: 'usar', value: '', once: false, delay: 0, cond: '', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'Hola' } }] }; }

const COND = /^\s*([\wáéíóúñ]+)\s*(>=|<=|==|!=|>|<|=)\s*(-?[\d.]+)\s*$/i;

export class EventSystem {
  // ctx: { play, app }
  constructor(ctx) { this.ctx = ctx; this.vars = {}; this.handlers = []; this.timers = []; this.tweens = new Map(); this.time = 0; }

  init(objects) {
    this.handlers = []; this.timers = []; this.tweens.clear(); this.time = 0;
    for (const g of objects) {
      g.userData.basePos = g.position.clone();
      for (const ev of g.userData.entity?.events || []) {
        const h = { g, ev, fired: false, inside: false, condWas: false, zone: null };
        if (ev.on === 'entrar' || ev.on === 'salir') h.zone = this.zoneOf(g);
        this.handlers.push(h);
      }
    }
    for (const h of this.handlers) if (h.ev.on === 'inicio') this.fire(h);
  }
  zoneOf(g) {
    const d = g.userData.entity;
    const b = new THREE.Box3();
    if (d.type === 'trigger') { b.setFromCenterAndSize(g.position, g.scale.clone()); return b; }
    return b.setFromObject(g).expandByScalar(0.6);
  }

  cond(str) {
    if (!str || !str.trim()) return true;
    const m = COND.exec(str); if (!m) return false;
    const a = +(this.vars[m[1]] || 0), b = +m[3];
    switch (m[2]) { case '>=': return a >= b; case '<=': return a <= b; case '>': return a > b; case '<': return a < b; case '!=': return a !== b; default: return a === b; }
  }

  fire(h) {
    if (h.ev.once && h.fired) return;
    if (h.ev.on !== 'variable' && !this.cond(h.ev.cond)) return;
    h.fired = true;
    const run = () => this.run(h.g, h.ev.actions || []);
    const delay = +h.ev.delay || 0;
    if (delay > 0) this.timers.push({ t: delay, run }); else run();
  }

  // eventos puntuales desde el juego
  trigger(g, type) { for (const h of this.handlers) if (h.g === g && h.ev.on === type) this.fire(h); }
  global(name) { for (const h of this.handlers) if (h.ev.on === 'global' && h.ev.value === name) this.fire(h); }
  hasUse(g) { return this.handlers.some(h => h.g === g && h.ev.on === 'usar' && !(h.ev.once && h.fired)); }

  setVar(name, op, val) {
    const v = parseFloat(val) || 0, cur = +(this.vars[name] || 0);
    this.vars[name] = op === '+' ? cur + v : op === '-' ? cur - v : v;
  }

  resolve(target, self) {
    if (!target || target === 'self') return [self];
    const objs = [...this.ctx.app.objects.values()];
    if (target.startsWith('nombre:')) { const n = target.slice(7); return objs.filter(g => g.userData.entity.name === n); }
    if (target.startsWith('tag:')) { const t = target.slice(4); return objs.filter(g => g.userData.entity.tag === t); }
    return [];
  }

  run(self, actions) {
    const play = this.ctx.play;
    for (const a of actions) {
      const p = a.p || {}, num = (k, d = 0) => { const n = parseFloat(p[k]); return isNaN(n) ? d : n; };
      const targets = EVENT_ACTIONS[a.do]?.target ? this.resolve(a.target, self) : [self];
      switch (a.do) {
        case 'mensaje': play.message(p.texto || '', 2200); break;
        case 'variable': if (p.nombre) this.setVar(p.nombre, p.op || '=', p.valor); break;
        case 'comando': if (p.comando) this.ctx.app.console.exec(p.comando, true); break;
        case 'emitir': if (p.evento) play.emitGlobal(p.evento); break;
        case 'salud': play.setHp(play.hp + num('valor')); break;
        case 'teleport': play.pos.set(num('x'), num('y'), num('z')); play.vel.set(0, 0, 0); break;
        case 'victoria': play.fsm.go('victoria'); break;
        case 'escena': if (p.escena) this.ctx.app.gotoScene(p.escena); else this.ctx.app.nextScene(); break;
        case 'ui': if (p.elemento) play.canvas?.act(['mostrar', 'ocultar', 'alternar'].includes(p.accion) ? p.accion : 'alternar', p.elemento); break;
        case 'ui_texto': if (p.elemento) play.canvas?.setTextOf(p.elemento, p.texto || ''); break;
        case 'dar_objeto': if (p.objeto) { const n = Math.max(1, parseInt(p.cantidad) || 1); const left = play.inventory?.add(p.objeto, n) ?? n; if (left < n) play.hudG?.note(`+ ${p.objeto}`, p.objeto); } break;
        case 'quitar_objeto': if (p.objeto) play.inventory?.consume(p.objeto, Math.max(1, parseInt(p.cantidad) || 1)); break;
        default:
          for (const g of targets) this.act(a.do, g, p, num);
      }
    }
  }

  act(kind, g, p, num) {
    const play = this.ctx.play;
    switch (kind) {
      case 'ocultar': case 'destruir':
        g.visible = false; g.userData.hidden = true; g.userData.moved = true;
        if (kind === 'destruir' && g.userData.emitter) g.userData.emitter.stop();
        break;
      case 'mostrar': g.visible = true; g.userData.hidden = false; g.userData.moved = true; play.wakeBody(g); break;
      case 'mover': {
        play.sound(g, 'puerta', 0.8);
        const base = g.userData.basePos || g.position;
        this.tweens.set(g, { from: g.position.clone(), to: base.clone().add(new THREE.Vector3(num('x'), num('y'), num('z'))), t: 0, dur: Math.max(0.01, num('seg', 1)) });
        break;
      }
      case 'volver': this.tweens.set(g, { from: g.position.clone(), to: (g.userData.basePos || g.position).clone(), t: 0, dur: Math.max(0.01, num('seg', 1)) }); break;
      case 'animar': play.animate(g, p.clip); break;
      case 'particulas': {
        const em = g.userData.emitter; if (!em) break;
        const m = (p.modo || 'rafaga').toLowerCase();
        if (m.startsWith('act') || m === 'on') em.play(); else if (m.startsWith('des') || m === 'off') em.stop(); else em.burst();
        break;
      }
      case 'impulso': play.impulse(g, new THREE.Vector3(num('x'), num('y'), num('z'))); break;
      case 'estado': g.userData.brain?.event('global', p.evento); break;
      case 'sonido': play.sound(g, p.sonido, num('volumen', 1)); break;
    }
  }

  update(dt, playerPos) {
    this.time += dt;
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.run(); } }
    const pt = new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z);
    for (const h of this.handlers) {
      const on = h.ev.on;
      if (h.zone) {
        if (h.g.userData.moved) h.zone = this.zoneOf(h.g);
        const inside = h.zone.containsPoint(pt);
        if (inside && !h.inside && on === 'entrar') this.fire(h);
        if (!inside && h.inside && on === 'salir') this.fire(h);
        h.inside = inside;
      } else if (on === 'tiempo') { if (!h.fired && this.time >= (+h.ev.value || 0)) this.fire(h); }
      else if (on === 'variable') {
        const ok = this.cond(h.ev.cond || h.ev.value);
        if (ok && !h.condWas) this.fire(h);
        h.condWas = ok;
      }
    }
    for (const [g, tw] of this.tweens) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = tw.t * tw.t * (3 - 2 * tw.t);
      g.position.lerpVectors(tw.from, tw.to, k); g.userData.moved = true;
      if (tw.t >= 1) this.tweens.delete(g);
    }
  }
}
