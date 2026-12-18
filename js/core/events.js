// Sistema de eventos programables (disparadores y acciones):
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
  // v3.7
  cada:     'Cada N segundos (se repite)',
  tecla:    'Al pulsar una tecla',
  boton_ui: 'Al pulsar un botón del Lienzo UI',
  tocar:    'El jugador lo toca',
  objeto_entra: 'Otro objeto entra en su zona',
  cerca:    'El jugador se acerca (a N m)',
  lejos:    'El jugador se aleja (más de N m)',
  ve_jugador: 'Ve al jugador (a N m, sin paredes)',
  cambia_var: 'Cuando cambia una variable',
  fin_animacion: 'Al terminar una animación',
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
  esperar:    { label: 'Esperar (segundos)', params: ['seg'] },
};
const ZONE = ['entrar', 'salir', 'tocar', 'objeto_entra'];
const KEY_ALIAS = { ' ': 'espacio', space: 'espacio', spacebar: 'espacio', intro: 'enter', return: 'enter', arrowup: 'arriba', arrowdown: 'abajo', arrowleft: 'izquierda', arrowright: 'derecha', escape: 'esc' };
const normKey = (k) => { k = String(k ?? '').toLowerCase(); return KEY_ALIAS[k] || k.trim() || (k === ' ' ? 'espacio' : k); };
export const EVENT_PRESETS = {
  zonaMensaje: { label: '💬 Mensaje al entrar', ev: { on: 'entrar', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'Algo se mueve en la oscuridad…' } }] } },
  llave: { label: '🔑 Recoger llave (usar)', ev: { on: 'usar', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'variable', target: 'self', p: { nombre: 'llaves', op: '+', valor: '1' } }, { do: 'mensaje', target: 'self', p: { texto: 'Tienes una llave' } }, { do: 'ocultar', target: 'self', p: {} }] } },
  puertaLlave: { label: '🚪 Abrir solo con llave', ev: { on: 'usar', value: '', once: true, delay: 0, cond: 'llaves >= 1', actions: [{ do: 'mover', target: 'self', p: { x: '0', y: '2.9', z: '0', seg: '1' } }, { do: 'variable', target: 'self', p: { nombre: 'llaves', op: '-', valor: '1' } }] } },
  emboscada: { label: '👹 Emboscada (zona)', ev: { on: 'entrar', value: '', once: true, delay: 0.3, cond: '', actions: [{ do: 'mostrar', target: 'tag:Emboscada', p: {} }, { do: 'comando', target: 'self', p: { comando: 'weather tormenta' } }, { do: 'mensaje', target: 'self', p: { texto: '¡Emboscada!' } }] } },
  explotar: { label: '💥 Explota al disparar', ev: { on: 'disparo', value: '', once: true, delay: 0, cond: '', actions: [{ do: 'particulas', target: 'self', p: { modo: 'rafaga' } }, { do: 'impulso', target: 'tag:Física', p: { x: '0', y: '6', z: '0' } }, { do: 'ocultar', target: 'self', p: {} }] } },
};
export function emptyEvent() { return { on: 'usar', value: '', once: false, delay: 0, cond: '', actions: [{ do: 'mensaje', target: 'self', p: { texto: 'Hola' } }] }; }

const COND = /^\s*([\wáéíóúñ]+)\s*(>=|<=|==|!=|>|<|=)\s*(-?[\d.]+|[\wáéíóúñ]+)\s*$/i;
const WORD = /^\s*(!|no\s+)?([\wáéíóúñ]+)\s*$/i;

export class EventSystem {
  // ctx: { play, app }
  constructor(ctx) { this.ctx = ctx; this.vars = {}; this.handlers = []; this.timers = []; this.tweens = new Map(); this.time = 0; this.once = new Set(); this.steps = 0; this.trace = []; }

  init(objects) {
    this.dispose();
    this.handlers = []; this.timers = []; this.tweens.clear(); this.time = 0; this.once.clear(); this.trace = [];
    const all = [...objects];
    for (const g of all) {
      g.userData.basePos = g.position.clone();
      const d = g.userData.entity;
      for (const ev of d?.events || []) this.addHandler({ g, ev });
      // lógica con cables: cada bloque CUANDO es un disparador
      const G = d?.logic;
      if (G?.nodes?.length) for (const n of G.nodes) if (n.k === 'cuando')
        this.addHandler({ g, node: n, graph: G, ev: { on: n.t, value: n.p?.value ?? '', once: !!n.p?.once, delay: 0, cond: '' } });
    }
    for (const h of this.handlers) if (h.ev.on === 'objeto_entra') h.cands = this.candidates(h.ev.value, h.g, all);
    if (this.handlers.some(h => h.ev.on === 'tecla')) { this._key = (e) => this.key(e); addEventListener('keydown', this._key); }
    for (const h of this.handlers) if (h.ev.on === 'inicio') this.fire(h);
  }
  addHandler(o) {
    const h = { fired: false, inside: false, condWas: false, zone: null, near: false, ...o };
    if (ZONE.includes(h.ev.on)) h.zone = this.zoneOf(h.g, h.ev.on === 'tocar' ? 0.4 : 0.6);
    if (h.ev.on === 'cada') h.next = Math.max(0.05, +h.ev.value || 1);
    this.handlers.push(h);
  }
  dispose() { if (this._key) removeEventListener('keydown', this._key); this._key = null; }
  zoneOf(g, pad = 0.6) {
    const d = g.userData.entity;
    const b = new THREE.Box3();
    if (d.type === 'trigger') { b.setFromCenterAndSize(g.position, g.scale.clone()); return b; }
    return b.setFromObject(g).expandByScalar(pad);
  }
  /** objetos que cuentan para "otro objeto entra en su zona" */
  candidates(value, self, all) {
    const v = String(value || '').trim();
    const list = !v ? all.filter(g => g.userData.body || g.userData.entity?.type === 'enemigo') : v.startsWith('tag:') || v.startsWith('nombre:') ? this.resolve(v, self) : all.filter(g => g.userData.entity?.name === v);
    return list.filter(g => g !== self);
  }

  /** condiciones: "llaves >= 1", "vida < meta", "tiene_llave", "!abierta", unidas con "y" / "o" (también && y ||) */
  cond(str) {
    if (!str || !str.trim()) return true;
    return str.split(/\s+o\s+|\|\|/i).some(or => or.split(/\s+y\s+|&&/i).every(atom => this.atom(atom)));
  }
  atom(str) {
    const val = (t) => { const n = parseFloat(t); return isNaN(n) ? +(this.vars[t] || 0) : n; };
    const m = COND.exec(str);
    if (m) {
      const a = val(m[1]), b = val(m[3]);
      switch (m[2]) { case '>=': return a >= b; case '<=': return a <= b; case '>': return a > b; case '<': return a < b; case '!=': return a !== b; default: return a === b; }
    }
    const w = WORD.exec(str); if (!w) return false;
    const on = !!+(this.vars[w[2]] || 0) || (w[2] === 'verdadero');
    return w[1] ? !on : on;
  }

  fire(h) {
    if (h.ev.once && h.fired) return;
    if (h.ev.on !== 'variable' && !this.cond(h.ev.cond)) return;
    h.fired = true;
    if (h.node) { this.mark(h.g, h.node); this.flow(h.g, h.graph, h.node.id, '▶'); return; }
    const run = () => this.run(h.g, h.ev.actions || []);
    const delay = +h.ev.delay || 0;
    if (delay > 0) this.timers.push({ t: delay, run }); else run();
  }

  // eventos puntuales desde el juego
  trigger(g, type) { for (const h of this.handlers) if (h.g === g && h.ev.on === type) this.fire(h); }
  global(name) { for (const h of this.handlers) if (h.ev.on === 'global' && h.ev.value === name) this.fire(h); }
  /** botón del Lienzo UI pulsado (por nombre; un disparador sin nombre responde a cualquiera) */
  uiButton(el) { const v = (x) => String(x || '').trim().toLowerCase(); for (const h of this.handlers) if (h.ev.on === 'boton_ui' && (!v(h.ev.value) || v(h.ev.value) === v(el?.name) || h.ev.value === el?.id)) this.fire(h); }
  key(e) {
    if (e.repeat || e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    const k = normKey(e.key), c = String(e.code || '').toLowerCase();
    for (const h of this.handlers) if (h.ev.on === 'tecla') { const v = normKey(h.ev.value); if (v && (v === k || v === c || 'key' + v === c)) this.fire(h); }
  }

  // ---------------- lógica con cables ----------------
  /** sigue los cables que salen de [id, salida] */
  flow(g, G, id, out) {
    for (const l of G.links) {
      if (l.f[0] !== id || l.f[1] !== out) continue;
      if (++this.steps > 4000) { if (!this.loopWarned) { this.loopWarned = true; this.ctx.app?.console?.log?.('⚠ Lógica: demasiados pasos en un cuadro (¿un círculo sin Esperar?). Se detuvo.', 'warn'); } return; }
      const n = G.nodes.find(q => q.id === l.t[0]); if (n) this.exec(g, G, n);
    }
  }
  exec(g, G, n) {
    this.mark(g, n);
    const p = n.p || {};
    if (n.k === 'hacer') {
      if (n.t === 'esperar') return this.timers.push({ t: Math.max(0, +p.seg || 0), run: () => this.flow(g, G, n.id, '▶') });
      this.run(g, [{ do: n.t, target: n.target || 'self', p }]); this.flow(g, G, n.id, '▶'); return;
    }
    switch (n.t) {
      case 'si': this.flow(g, G, n.id, this.cond(p.cond) ? 'Sí' : 'No'); break;
      case 'esperar': this.timers.push({ t: Math.max(0, +p.seg || 0), run: () => this.flow(g, G, n.id, '▶') }); break;
      case 'una_vez': { const k = g.uuid + n.id; if (this.once.has(k)) return; this.once.add(k); this.flow(g, G, n.id, '▶'); break; }
      case 'azar': { const outs = ['A', 'B', 'C'].filter(o => G.links.some(l => l.f[0] === n.id && l.f[1] === o)); if (outs.length) this.flow(g, G, n.id, outs[Math.floor(Math.random() * outs.length)]); break; }
      case 'repetir': {
        const N = Math.max(0, Math.min(100000, parseInt(p.veces) || 0)), S = Math.max(0, +p.cada || 0);
        if (S <= 0) { for (let i = 0; i < Math.min(N || 1, 1000); i++) this.flow(g, G, n.id, 'Cada vez'); this.flow(g, G, n.id, 'Al terminar'); break; }
        let i = 0; const step = () => { if (N && i >= N) return this.flow(g, G, n.id, 'Al terminar'); i++; this.flow(g, G, n.id, 'Cada vez'); this.timers.push({ t: S, run: step }); };
        step(); break;
      }
    }
  }
  /** registro para ver la lógica en vivo (el editor ilumina el bloque) */
  mark(g, n) { this.trace.push({ id: g.userData.entity?.id, node: n.id, t: this.time }); if (this.trace.length > 200) this.trace.splice(0, 100); }
  /** ¿hay línea de vista entre a y b? (cajas de colisión del nivel) */
  sees(a, b) {
    const dir = b.clone().sub(a), len = dir.length(); if (len < 0.01) return true; dir.divideScalar(len);
    const ray = new THREE.Ray(a, dir), hit = new THREE.Vector3();
    for (const box of this.ctx.play?.colliders || []) { if (box.containsPoint(a)) continue; if (ray.intersectBox(box, hit) && hit.distanceTo(a) < len - 0.4) return false; }
    return true;
  }
  hasUse(g) { return this.handlers.some(h => h.g === g && h.ev.on === 'usar' && !(h.ev.once && h.fired)); }

  setVar(name, op, val) {
    const n = parseFloat(val), v = isNaN(n) ? +(this.vars[String(val).trim()] || 0) : n, cur = +(this.vars[name] || 0);   // el valor puede ser otra variable
    const old = this.vars[name];
    this.vars[name] = op === '+' ? cur + v : op === '-' ? cur - v : op === '*' ? cur * v : op === '/' ? (v ? cur / v : cur) : op === 'azar' ? Math.floor(Math.random() * (v + 1)) : v;
    if (old !== this.vars[name]) for (const h of this.handlers) if (h.ev.on === 'cambia_var' && (!String(h.ev.value || '').trim() || h.ev.value.trim() === name)) this.fire(h);
  }
  /** "{llaves}" dentro de un texto se cambia por el valor de la variable */
  text(s) { return String(s ?? '').replace(/\{([\wáéíóúñ]+)\}/gi, (m, k) => k in this.vars ? String(Math.round(this.vars[k] * 100) / 100) : m); }

  resolve(target, self) {
    if (!target || target === 'self') return [self];
    const objs = [...this.ctx.app.objects.values()];
    if (target.startsWith('nombre:')) { const n = target.slice(7); return objs.filter(g => g.userData.entity.name === n); }
    if (target.startsWith('tag:')) { const t = target.slice(4); return objs.filter(g => g.userData.entity.tag === t); }
    return [];
  }

  run(self, actions, from = 0) {
    const play = this.ctx.play;
    for (let i = from; i < actions.length; i++) {
      const a = actions[i];
      if (a.do === 'esperar') { this.timers.push({ t: Math.max(0, parseFloat(a.p?.seg) || 0), run: () => this.run(self, actions, i + 1) }); return; }
      const p = Object.fromEntries(Object.entries(a.p || {}).map(([k, v]) => [k, typeof v === 'string' && v.includes('{') ? this.text(v) : v])), num = (k, d = 0) => { const n = parseFloat(p[k]); return isNaN(n) ? d : n; };
      const targets = EVENT_ACTIONS[a.do]?.target ? this.resolve(a.target, self) : [self];
      switch (a.do) {
        case 'mensaje': play.message(p.texto || '', 2200); break;
        case 'esperar': break;
        case 'variable': if (p.nombre) this.setVar(p.nombre, p.op || '=', p.valor); break;
        case 'comando': if (p.comando) this.ctx.app.console.exec(p.comando, true); break;
        case 'emitir': if (p.evento) play.emitGlobal(p.evento); break;
        case 'salud': play.setHp(play.hp + num('valor')); break;
        case 'teleport': { const [tx, ty, tz] = play.lugarLibre ? play.lugarLibre(num('x'), num('y'), num('z')) : [num('x'), num('y'), num('z')]; play.pos.set(tx, ty, tz); play.vel.set(0, 0, 0); break; }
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
    // si lo que cambió es una luz, los fondos prerenderizados de las cámaras fijas se rehornean
    if (g.userData.entity?.type === 'luz' && ['mostrar', 'ocultar', 'mover', 'volver', 'destruir'].includes(kind)) play.fixed?.invalidate();
  }

  update(dt, playerPos) {
    this.time += dt; this.steps = 0;
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.run(); } }
    const pt = new THREE.Vector3(playerPos.x, playerPos.y + 0.9, playerPos.z);
    for (const h of this.handlers) {
      const on = h.ev.on;
      if (h.zone) {
        if (h.g.userData.moved) h.zone = this.zoneOf(h.g, on === 'tocar' ? 0.4 : 0.6);
        if (on === 'objeto_entra') {
          const now = new Set(); for (const c of h.cands || []) if (!c.userData.hidden && h.zone.containsPoint(c.position)) now.add(c);
          for (const c of now) if (!h.insideSet?.has(c)) this.fire(h);
          h.insideSet = now; continue;
        }
        const inside = h.zone.containsPoint(pt);
        if (inside && !h.inside && (on === 'entrar' || on === 'tocar')) this.fire(h);
        if (!inside && h.inside && on === 'salir') this.fire(h);
        h.inside = inside;
      } else if (on === 'tiempo') { if (!h.fired && this.time >= (+h.ev.value || 0)) this.fire(h); }
      else if (on === 'cada') { if (this.time >= h.next) { h.next = this.time + Math.max(0.05, +h.ev.value || 1); this.fire(h); } }
      else if (on === 'cerca' || on === 'lejos' || on === 've_jugador') {
        if (h.g.userData.hidden) continue;
        const R = +h.ev.value || (on === 've_jugador' ? 15 : on === 'lejos' ? 8 : 5), from = h.g.getWorldPosition(new THREE.Vector3());
        let near = from.distanceTo(pt) <= R;
        if (on === 've_jugador' && near) { h.losT = (h.losT || 0) - dt; if (h.losT <= 0) { h.losT = 0.2; h.los = this.sees(from.add(new THREE.Vector3(0, 0.8, 0)), pt); } near = h.los; }
        if (near && !h.near && on !== 'lejos') this.fire(h);
        if (!near && h.near && on === 'lejos') this.fire(h);
        h.near = near;
      }
      else if (on === 'fin_animacion') {
        const an = h.g.userData.animator, playing = !!an?.playing;
        if (h.animWas && !playing && an?.clip && !an.clip.loop && (!String(h.ev.value || '').trim() || h.ev.value === an.clip.name)) this.fire(h);
        h.animWas = playing;
      }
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
