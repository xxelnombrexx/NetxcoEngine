// Máquinas de estados del motor
// 1) StateMachine: genérica, usada por el programa (editor/juego), la partida (jugando/pausa/...) y los enemigos.
// 2) EntityBrain: máquina de estados definida por DATOS desde el editor (pestaña "Estados" de cada objeto).
import * as THREE from 'three';

export class StateMachine {
  constructor(owner, states, initial, name = 'fsm') {
    this.owner = owner; this.states = states; this.name = name;
    this.current = null; this.previous = null; this.time = 0;
    this.history = [];
    this.listeners = new Set();
    if (initial) this.go(initial);
  }
  go(next, ...args) {
    if (!this.states[next]) { console.warn(`[${this.name}] estado inexistente: ${next}`); return false; }
    const prev = this.current;
    if (prev && this.states[prev].exit) this.states[prev].exit.call(this.owner, next);
    this.previous = prev; this.current = next; this.time = 0;
    this.history.push(next); if (this.history.length > 24) this.history.shift();
    this.states[next].enter?.call(this.owner, prev, ...args);
    for (const fn of this.listeners) fn(next, prev);
    return true;
  }
  update(dt) {
    this.time += dt;
    this.states[this.current]?.update?.call(this.owner, dt, this.time);
  }
  is(...names) { return names.includes(this.current); }
  onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
}

// ---------------- Máquina de estados por datos ----------------
export const FSM_ACTIONS = {
  ninguna: { label: 'Nada', params: [] },
  mover:   { label: 'Mover (desplazamiento)', params: ['x', 'y', 'z', 'seg'] },
  volver:  { label: 'Volver a posición inicial', params: ['seg'] },
  girar:   { label: 'Girar continuo (°/s)', params: ['vel'] },
  ocultar: { label: 'Ocultar (sin colisión)', params: [] },
  mostrar: { label: 'Mostrar', params: [] },
  color:   { label: 'Cambiar color', params: ['color'] },
  mensaje: { label: 'Mostrar mensaje', params: ['texto'] },
  emitir:  { label: 'Emitir evento global', params: ['evento'] },
  comando: { label: 'Ejecutar comando de consola', params: ['comando'] },
  animar:  { label: 'Reproducir animación', params: ['clip'] },
  particulas: { label: 'Partículas (activar/desactivar/rafaga)', params: ['modo'] },
  sonido:  { label: 'Reproducir sonido', params: ['sonido', 'volumen'] },
};
export const FSM_EVENTS = {
  usar:    'Al usar (E / ✋)',
  disparo: 'Al recibir un disparo',
  cerca:   'Jugador a menos de (m)',
  lejos:   'Jugador a más de (m)',
  tiempo:  'Tras N segundos en el estado',
  global:  'Evento global (nombre)',
  hora:    'Hora del día ≥',
};

export function emptyFsm() { return { enabled: true, initial: 'inicio', states: [{ name: 'inicio', action: 'ninguna', params: {} }], transitions: [] }; }

export const FSM_TEMPLATES = {
  puerta: {
    label: '🚪 Puerta (se abre al usar)',
    fsm: { enabled: true, initial: 'cerrada',
      states: [{ name: 'cerrada', action: 'volver', params: { seg: '0.8' } }, { name: 'abierta', action: 'mover', params: { x: '0', y: '2.9', z: '0', seg: '0.9' } }],
      transitions: [{ from: 'cerrada', event: 'usar', value: '', to: 'abierta' }, { from: 'abierta', event: 'lejos', value: '3.5', to: 'cerrada' }] },
  },
  interruptor: {
    label: '🔘 Interruptor de clima',
    fsm: { enabled: true, initial: 'apagado',
      states: [{ name: 'apagado', action: 'comando', params: { comando: 'weather despejado' } }, { name: 'encendido', action: 'comando', params: { comando: 'weather tormenta' } }],
      transitions: [{ from: 'apagado', event: 'usar', value: '', to: 'encendido' }, { from: 'encendido', event: 'usar', value: '', to: 'apagado' }] },
  },
  giratorio: {
    label: '🌀 Giratorio',
    fsm: { enabled: true, initial: 'girando', states: [{ name: 'girando', action: 'girar', params: { vel: '60' } }], transitions: [] },
  },
  destructible: {
    label: '💥 Destructible (disparo)',
    fsm: { enabled: true, initial: 'entero',
      states: [{ name: 'entero', action: 'ninguna', params: {} }, { name: 'roto', action: 'ocultar', params: {} }],
      transitions: [{ from: 'entero', event: 'disparo', value: '', to: 'roto' }] },
  },
  plataforma: {
    label: '🛗 Plataforma móvil (vaivén)',
    fsm: { enabled: true, initial: 'abajo',
      states: [{ name: 'abajo', action: 'volver', params: { seg: '2' } }, { name: 'arriba', action: 'mover', params: { x: '0', y: '2', z: '0', seg: '2' } }],
      transitions: [{ from: 'abajo', event: 'tiempo', value: '3', to: 'arriba' }, { from: 'arriba', event: 'tiempo', value: '3', to: 'abajo' }] },
  },
  alarma: {
    label: '🚨 Sensor de proximidad',
    fsm: { enabled: true, initial: 'espera',
      states: [{ name: 'espera', action: 'color', params: { color: '#44ff66' } }, { name: 'alerta', action: 'mensaje', params: { texto: '¡Intruso detectado!' } }],
      transitions: [{ from: 'espera', event: 'cerca', value: '4', to: 'alerta' }, { from: 'alerta', event: 'lejos', value: '6', to: 'espera' }] },
  },
};

// ctx: { play } — provee posición del jugador, hora, mensajes y consola
export class EntityBrain {
  constructor(g, d, ctx) {
    this.g = g; this.d = d; this.ctx = ctx;
    this.base = g.position.clone();
    this.tween = null; this.spin = 0;
    this.hidden = false; this.moved = false;
    const f = d.fsm;
    const states = {};
    for (const s of f.states) states[s.name] = { enter: () => this.run(s) };
    this.sm = new StateMachine(this, states, null, d.name);
    const initial = states[f.initial] ? f.initial : f.states[0]?.name;
    this.starting = true;            // el estado inicial no ejecuta acciones globales (comando/mensaje/emitir)
    if (initial) this.sm.go(initial);
    this.starting = false;
  }
  get state() { return this.sm.current; }

  num(v, def = 0) { const n = parseFloat(v); return isNaN(n) ? def : n; }

  run(s) {
    const p = s.params || {};
    this.spin = 0;
    if (this.starting && ['mensaje', 'emitir', 'comando'].includes(s.action)) return;
    switch (s.action) {
      case 'mover': {
        const to = this.base.clone().add(new THREE.Vector3(this.num(p.x), this.num(p.y), this.num(p.z)));
        this.tween = { from: this.g.position.clone(), to, t: 0, dur: Math.max(0.01, this.num(p.seg, 1)) };
        if (!this.starting && this.tween.dur >= 0.4) this.ctx.sound?.(this.g, 'puerta', 0.8);
        break;
      }
      case 'volver':
        if (!this.starting && this.g.position.distanceToSquared(this.base) > 0.01) this.ctx.sound?.(this.g, 'puerta', 0.8);
        this.tween = { from: this.g.position.clone(), to: this.base.clone(), t: 0, dur: Math.max(0.01, this.num(p.seg, 1)) }; break;
      case 'girar': this.spin = THREE.MathUtils.degToRad(this.num(p.vel, 45)); break;
      case 'ocultar': this.setHidden(true); break;
      case 'mostrar': this.setHidden(false); break;
      case 'color': this.g.traverse(o => { if (o.material?.color && !o.userData.editorOnly) o.material.color.set(p.color || '#ffffff'); }); break;
      case 'mensaje': this.ctx.message?.(p.texto || ''); break;
      case 'emitir': if (p.evento) this.ctx.emitGlobal?.(p.evento); break;
      case 'comando': if (p.comando) this.ctx.command?.(p.comando); break;
      case 'animar': this.ctx.animate?.(this.g, p.clip); break;
      case 'particulas': this.ctx.particles?.(this.g, p.modo); break;
      case 'sonido': this.ctx.sound?.(this.g, p.sonido, this.num(p.volumen, 1)); break;
    }
  }
  setHidden(h) { this.hidden = h; this.g.visible = !h; this.moved = true; this.g.userData.hidden = h; this.g.userData.moved = true; }

  // dispara transiciones por evento puntual
  event(type, value) {
    const cur = this.sm.current;
    for (const t of this.d.fsm.transitions) {
      if ((t.from === cur || t.from === '*') && t.event === type && t.to !== cur) {
        if (type === 'global' && t.value !== value) continue;
        this.sm.go(t.to); return true;
      }
    }
    return false;
  }
  hasEvent(type) { return this.d.fsm.transitions.some(t => t.event === type && (t.from === this.sm.current || t.from === '*')); }

  update(dt, playerPos, hour) {
    this.sm.update(dt);
    if (this.tween) {
      const tw = this.tween; tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = tw.t * tw.t * (3 - 2 * tw.t);
      this.g.position.lerpVectors(tw.from, tw.to, k);
      this.moved = true; this.g.userData.moved = true;
      if (tw.t >= 1) this.tween = null;
    }
    if (this.spin) { this.g.rotation.y += this.spin * dt; this.moved = true; this.g.userData.moved = true; }
    // condiciones continuas
    const cur = this.sm.current;
    const dx = playerPos.x - this.g.position.x, dz = playerPos.z - this.g.position.z, dist = Math.hypot(dx, dz);
    for (const t of this.d.fsm.transitions) {
      if (!(t.from === cur || t.from === '*') || t.to === cur) continue;
      const v = this.num(t.value, 0);
      if ((t.event === 'cerca' && dist < v) || (t.event === 'lejos' && dist > v) ||
          (t.event === 'tiempo' && this.sm.time >= v) || (t.event === 'hora' && hour >= v)) { this.sm.go(t.to); break; }
    }
  }
}
