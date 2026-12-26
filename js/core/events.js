// Sistema de eventos programables (disparadores y acciones):
// CUANDO pasa algo (disparador) → SI se cumple una condición → HACER una lista de acciones sobre objetivos.
import * as THREE from 'three';
import { prepararGrafo, TOPE_PASOS } from './logicrun.js';
import { J_ACCIONES, J_EVENTOS, hacerJugador } from './jugador.js';
import { EL_ACCIONES, EL_EVENTOS, hacerElemento } from './elementos.js';
import { S_ACCIONES, S_EVENTOS } from './sucesos.js';
import { clase, esDeClase, funciones } from './reutilizar.js';
import { JUGADOR, LECTURAS, aNum, aTexto, compilarCondicion, declaradas, nombresUsados, posDe, valorDe } from './logicdata.js';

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
  // v3.22
  cuadro:   'En cada cuadro (úsalo poco)',
  // v3.23: controles y sucesos del jugador (en el Spawn)
  ...J_EVENTOS,
  // v3.24: lo que les pasa a los demás elementos
  ...EL_EVENTOS,
  // v3.25: golpes, ruidos, lo que hay delante y rutas (en cualquier elemento)
  ...S_EVENTOS,
  // v3.26: mensajes con datos entre objetos
  recibe:   'Al recibir un mensaje',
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
  escena:     { label: 'Cargar escena', params: ['escena', 'llegada'], help: 'Para aparecer en un lugar distinto del Spawn, escribe el nombre de un objeto de la otra escena.' },
  guardar_partida: { label: 'Guardar la partida' },
  cargar_partida:  { label: 'Cargar la partida guardada' },
  ui:         { label: 'Lienzo UI: mostrar/ocultar/alternar', params: ['accion', 'elemento'] },
  ui_texto:   { label: 'Lienzo UI: cambiar texto', params: ['elemento', 'texto'] },
  esperar:    { label: 'Esperar (segundos)', params: ['seg'] },
  video:      { label: 'Video', target: true, params: ['modo'] },
  ...J_ACCIONES,
  ...EL_ACCIONES,
  ...S_ACCIONES,
  enviar:     { label: 'Enviar un mensaje a', target: true, cables: true, params: ['mensaje'], help: 'Lo reciben los objetos que tengan "Al recibir un mensaje".' },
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

/** disparadores que hay que mirar en cada cuadro; los demás no gastan nada mientras esperan */
const VIGILAR = ['entrar', 'salir', 'tocar', 'objeto_entra', 'tiempo', 'cada', 'cuadro', 'cerca', 'lejos', 've_jugador', 'fin_animacion', 'variable', 'delante', 'libre'];
const _pt = new THREE.Vector3(), _de = new THREE.Vector3(), _dir = new THREE.Vector3(), _hit = new THREE.Vector3(), _ray = new THREE.Ray();

const VACIO = [];
export class EventSystem {
  // ctx: { play, app }
  constructor(ctx) {
    this.ctx = ctx; this.vars = {}; this.handlers = []; this.timers = []; this.tweens = new Map(); this.time = 0; this.dt = 0; this.steps = 0; this.lecturas = 0; this.hondura = 0; this.cuadro = 0;
    this.grafos = new Map();      // id del objeto → grafo preparado (el editor lo mira para iluminar los bloques)
    this.vistas = new Map();      // id de función → cuántas veces pasó por cada bloque, sumando todas sus llamadas
    this.por = Object.create(null); this.vigilados = []; this.deObjeto = new Map();
    this.def = Object.create(null); this.usados = new Set(); this.avisos = []; this.conds = new Map();
    this.ms = 0; this.msCuadro = 0; this.bloques = 0; this._hondo = 0; this._ac = 0;
  }

  init(objects) {
    this.dispose();
    this.handlers = []; this.timers = []; this.tweens.clear(); this.time = 0; this.dt = 0; this.avisos = []; this.grafos.clear(); this.vistas.clear(); this.conds.clear();
    this.por = Object.create(null); this.vigilados = []; this.deObjeto = new Map(); this.loopWarned = false;
    const all = [...objects], ents = all.map(g => g.userData.entity).filter(Boolean), decl = declaradas(this.ctx.app);
    // variables globales declaradas; las que nadie declara siguen siendo números que empiezan en 0
    this.def = Object.create(null);
    for (const v of decl) if (v.n) { this.def[v.n] = v; if (!(v.n in this.vars)) this.vars[v.n] = valorDe(v.t, v.v); }
    this.usados = nombresUsados([...ents, ...funciones().map(f => ({ logic: f }))], this.ctx.app?.sceneUI, decl);
    for (const g of all) g.userData.basePos = g.position.clone();
    for (const g of all) {
      const d = g.userData.entity;
      for (const ev of d?.events || []) this.addHandler({ g, ev });
      // lógica con cables: se prepara una vez; cada bloque CUANDO es un disparador
      const G = d?.logic;
      if (!G?.nodes?.length) continue;
      const pr = prepararGrafo(this, g, G); this.grafos.set(d.id, pr);
      for (const n of G.nodes) if (n.k === 'cuando')
        this.addHandler({ g, bloque: pr.nodos.get(n.id), L: pr.L, cond: n.t === 'variable' ? pr.condDe(n) : null, ev: { on: n.t, value: n.p?.value ?? '', once: !!n.p?.once, delay: 0, cond: '', p: n.p } });
    }
    for (const h of this.de('objeto_entra')) h.cands = this.candidates(h.ev.value, h.g, all);
    if (this.de('tecla').length) { this._key = (e) => this.key(e); addEventListener('keydown', this._key); }
    if (this.avisos.length) for (const a of this.avisos) this.ctx.app?.console?.log?.('⚠ Lógica · ' + a, 'warn');
    this.ctx.play?.recuerdo?.aplicar(this);   // lo que ya había pasado en esta escena (antes de "Al iniciar")
    for (const h of this.de('inicio')) this.fire(h);
  }
  de(tipo) { return this.por[tipo] || VACIO; }
  avisar(t) { if (this.avisos.length < 50 && !this.avisos.includes(t)) this.avisos.push(t); }
  addHandler(o) {
    const h = { fired: false, inside: false, condWas: false, zone: null, near: false, n: parseFloat(o.ev.value) || 0, ...o };
    const on = h.ev.on;
    if (ZONE.includes(on)) h.zone = this.zoneOf(h.g, on === 'tocar' ? 0.4 : 0.6);
    if (on === 'cada') h.next = Math.max(0.05, h.n || 1);
    if (on === 'variable' && !h.cond) h.cond = this.leerCond(h.ev.cond || h.ev.value);
    if (on === 'objeto_entra') { h.dentro = new Set(); h.antes = new Set(); }
    this.handlers.push(h); (this.por[on] ||= []).push(h);
    let suyos = this.deObjeto.get(h.g); if (!suyos) this.deObjeto.set(h.g, suyos = Object.create(null)); (suyos[on] ||= []).push(h);
    if (VIGILAR.includes(on)) this.vigilados.push(h);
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
    const list = !v ? all.filter(g => g.userData.body || g.userData.entity?.type === 'enemigo') : v.startsWith('tag:') || v.startsWith('nombre:') || v.startsWith('clase:') ? this.buscar(v, self) : all.filter(g => g.userData.entity?.name === v);
    return list.filter(g => g !== self);
  }

  // ---------------- variables y condiciones ----------------
  /** condición escrita de la lista de eventos antigua (se lee una vez y se guarda lista) */
  leerCond(str) {
    str = String(str ?? '');
    let f = this.conds.get(str);
    if (!f) { const c = compilarCondicion(str, (n) => this.lectorNum(n, null)); if (c.error) this.avisar(c.error); this.conds.set(str, f = c.f); }
    return f;
  }
  cond(str) { return this.leerCond(str)(); }
  /** de quién es la variable: de la función, del objeto que la llama, o null si es de todo el juego */
  duenoVar(n, L) { while (L && !L.def[n]) L = L.sube; return L || null; }
  tipoVar(n, L) { return this.duenoVar(n, L)?.def[n].t || this.def[n]?.t || 'num'; }
  /** función que lee una variable: primero las propias del objeto, después las globales */
  lectorVar(n, L) {
    L = this.duenoVar(n, L);
    if (L) { const V = L.val; return () => V[n]; }
    const V = this.vars;
    if (this.def[n]) return () => V[n];
    // "salud", "tiempo"… leen el juego, salvo que el proyecto use ese nombre para una variable suya
    const lee = !this.usados.has(n) && Object.hasOwn(LECTURAS, n) ? LECTURAS[n] : null;
    if (lee) return () => n in V ? aNum(V[n]) : lee(this);
    return () => { const v = V[n]; return typeof v === 'number' ? v : aNum(v ?? 0); };
  }
  lectorNum(n, L) { const f = this.lectorVar(n, L); return this.tipoVar(n, L) === 'num' ? f : () => aNum(f()); }
  /** función que cambia una variable y avisa a quien espera "Cuando cambia una variable" */
  escritorVar(n, L, op = '=') {
    L = this.duenoVar(n, L);
    const def = L?.def[n] || this.def[n], tipo = def?.t || 'num', propia = !!L, V = propia ? L.val : this.vars;
    const cambio = () => {
      const hs = this.de('cambia_var');
      for (let i = 0; i < hs.length; i++) { const h = hs[i], q = String(h.ev.value || '').trim(); if ((!q || q === n) && (propia ? h.L === L : !(q && h.L?.def[n]))) this.fire(h); }
    };
    if (tipo === 'vec') return (v) => { if (!V[n]?.isVector3) V[n] = new THREE.Vector3(); if (V[n].equals(v)) return; V[n].copy(v); cambio(); };
    if (tipo !== 'num') return (v) => { if (V[n] === v) return; V[n] = v; cambio(); };
    return (v) => {
      const old = V[n], cur = aNum(old ?? 0);
      V[n] = op === '+' ? cur + v : op === '-' ? cur - v : op === '*' ? cur * v : op === '/' ? (v ? cur / v : cur) : op === 'azar' ? Math.floor(Math.random() * (v + 1)) : v;
      if (old !== V[n]) cambio();
    };
  }

  fire(h) {
    if (h.ev.once && h.fired) return;
    if (h.ev.cond && h.ev.on !== 'variable' && !this.cond(h.ev.cond)) return;
    h.fired = true;
    // se mide cuánto cuestan los bloques (solo la llamada de más afuera)
    const t0 = this._hondo++ ? 0 : performance.now();
    try {
      if (h.bloque) h.bloque.correr();
      else {
        const run = () => this.run(h.g, h.ev.actions || []), delay = +h.ev.delay || 0;
        if (delay > 0) this.esperar(delay, run); else run();
      }
    } finally { if (!--this._hondo) this._ac += performance.now() - t0; }
  }
  esperar(seg, run) { this.timers.push({ t: Math.max(0, seg || 0), run }); }
  demasiados() { if (this.loopWarned) return; this.loopWarned = true; this.ctx.app?.console?.log?.(`⚠ Lógica: más de ${TOPE_PASOS} bloques en un cuadro (¿un círculo sin Esperar?). Se detuvo.`, 'warn'); }

  // eventos puntuales desde el juego
  trigger(g, type) { const hs = this.deObjeto.get(g)?.[type]; if (hs) for (let i = 0; i < hs.length; i++) this.fire(hs[i]); }
  /** ¿este objeto es el que pide el bloque? (vacío = cualquiera, 'jugador', 'tag:…', 'nombre:…' o el nombre escrito) */
  calza(ref, g, nombre = '') {
    ref = String(ref || '').trim(); if (!ref) return true;
    if (ref === 'jugador') return g === JUGADOR;
    const d = g?.userData?.entity; if (!d) return ref === nombre;
    if (ref.startsWith('clase:')) return esDeClase(d.clase, ref.slice(6));
    return ref.startsWith('tag:') ? d.tag === ref.slice(4) : ref.startsWith('nombre:') ? d.name === ref.slice(7) : d.name === ref;
  }
  /** algo golpeó a algo. r: { que, de, dano, como, arma, punto, nombre } */
  impacto(r) {
    const pide = (h, quien) => (!h.ev.p?.como || h.ev.p.como === r.como) && this.calza(h.ev.value, quien, r.nombre);
    if (r.que?.userData) {
      const hs = this.deObjeto.get(r.que)?.golpe;
      if (hs) { r.que.userData.golpe = r; for (let i = 0; i < hs.length; i++) if (pide(hs[i], r.de)) this.fire(hs[i]); }
    }
    if (r.de !== JUGADOR) return;
    const hs = this.de('pega'); if (!hs.length) return;
    this.ctx.play._pega = r;
    for (let i = 0; i < hs.length; i++) if (pide(hs[i], r.que)) this.fire(hs[i]);
  }
  /** un ruido en un punto: lo oyen los que estén dentro de su alcance y del oído de cada uno */
  ruido(punto, alcance, de) {
    const hs = this.de('oye');
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i], g = h.g; if (g === de || g.userData.hidden) continue;
      if (posDe(this, g, _de).distanceTo(punto) > Math.min(h.n || 12, alcance)) continue;
      const r = g.userData.ruido ||= { punto: new THREE.Vector3(), de: null }; r.punto.copy(punto); r.de = de; this.fire(h);
    }
  }
  /** lo más cercano que hay delante de un objeto, en un pasillo de 1,4 m de ancho; null si está libre */
  mirarDelante(h) {
    const g = h.g, P = this.ctx.play, R = h.n || 4, ref = String(h.ev.p?.que || '').trim();
    const fx = -Math.sin(g.rotation.y), fz = -Math.cos(g.rotation.y); let min = R, que = null;
    const mira = (o, pos) => {
      const dx = pos.x - g.position.x, dz = pos.z - g.position.z, a = dx * fx + dz * fz;
      if (a > 0.05 && a < min && Math.abs(dx * fz - dz * fx) < 0.7 && Math.abs(pos.y - g.position.y) < 2.5) { min = a; que = o; }
    };
    const vivo = (o) => o !== g && (o.visible || o.userData.fondo) && !o.userData.hidden;
    if (!ref || ref === 'jugador') mira(JUGADOR, P.pos);
    if (ref && ref !== 'jugador') { h.cands ||= this.buscar(ref.includes(':') ? ref : 'nombre:' + ref, g); for (const o of h.cands) if (vivo(o)) mira(o, o.position); }
    else if (!ref) {
      for (const e of P.enemies) if (vivo(e.g) && !e.sm.is('muerto')) mira(e.g, e.g.position);
      for (const n of P.npcs) if (vivo(n.g)) mira(n.g, n.g.position);
      _ray.set(_de.set(g.position.x, g.position.y + 0.6, g.position.z), _dir.set(fx, 0, fz));
      for (const b of P.colliders) { const o = P.boxOwner.get(b); if (o === g || b.containsPoint(_de) || !_ray.intersectBox(b, _hit)) continue; const d = _hit.distanceTo(_de); if (d < min) { min = d; que = o || null; } }
    }
    if (!que && min >= R) return null;
    const r = g.userData.frente ||= { que: null, metros: 0 }; r.que = que; r.metros = min; return r;
  }
  /** entrega un mensaje con datos: lo reciben los bloques "Al recibir un mensaje" de cada objetivo */
  recado(id, r, objetivos) {
    for (const o of objetivos) {
      const g = o === JUGADOR ? this.ctx.play.spawnG : o, hs = g && this.deObjeto.get(g)?.recibe; if (!hs) continue;
      const R = g.userData.recado ||= Object.create(null), antes = R[id], aMedias = antes?.en > 0; R[id] = r; r.en = (r.en || 0) + 1;
      for (let i = 0; i < hs.length; i++) if (hs[i].ev.value === id) this.fire(hs[i]);
      r.en--; if (aMedias) R[id] = antes;   // la respuesta llegó en medio de otro mensaje igual: el primero sigue con sus datos
    }
  }
  vistaDe(f) { let v = this.vistas.get(f.id); if (!v) this.vistas.set(f.id, v = new Map(f.nodes.map(n => [n.id, { veces: 0, ultimo: -99 }]))); return v; }
  global(name) { for (const h of this.de('global')) if (h.ev.value === name) this.fire(h); }
  /** botón del Lienzo UI pulsado (por nombre; un disparador sin nombre responde a cualquiera) */
  uiButton(el) { const v = (x) => String(x || '').trim().toLowerCase(); for (const h of this.de('boton_ui')) if (!v(h.ev.value) || v(h.ev.value) === v(el?.name) || h.ev.value === el?.id) this.fire(h); }
  key(e) {
    if (e.repeat || e.target?.closest?.('input,textarea,select,[contenteditable]')) return;
    const k = normKey(e.key), c = String(e.code || '').toLowerCase();
    for (const h of this.de('tecla')) { const v = normKey(h.ev.value); if (v && (v === k || v === c || 'key' + v === c)) this.fire(h); }
  }

  /** ¿hay línea de vista entre a y b? (cajas de colisión del nivel) */
  sees(a, b) {
    const len = _dir.copy(b).sub(a).length(); if (len < 0.01) return true;
    _ray.set(a, _dir.divideScalar(len));
    for (const box of this.ctx.play?.colliders || []) { if (box.containsPoint(a)) continue; if (_ray.intersectBox(box, _hit) && _hit.distanceTo(a) < len - 0.4) return false; }
    return true;
  }
  hasUse(g) { return !!this.deObjeto.get(g)?.usar?.some(h => !(h.ev.once && h.fired)); }

  /** cambia una variable global desde fuera de los bloques (Lienzo UI, consola, eventos en lista) */
  setVar(name, op, val) {
    const t = this.tipoVar(name, null), n = parseFloat(val);
    const v = t !== 'num' ? (t === 'vec' && typeof val === 'string' ? valorDe('vec', val.split(/[ ,;]+/)) : valorDe(t, val)) : typeof val === 'boolean' ? +val : isNaN(n) ? this.lectorNum(String(val).trim(), null)() : n;   // el valor puede ser otra variable
    this.escritorVar(name, null, op)(v);
  }
  /** "{llaves}" dentro de un texto se cambia por el valor de la variable */
  text(s, L = null) { return String(s ?? '').replace(/\{([\wáéíóúñ]+)\}/gi, (m, k) => this.duenoVar(k, L) || k in this.vars || (!this.usados.has(k) && Object.hasOwn(LECTURAS, k)) ? aTexto(this.lectorVar(k, L)()) : m); }
  /** objeto elegido en un bloque ('self', 'jugador', 'nombre:…', 'tag:…'): el primero que calce, o null */
  /** de los objetos con esa etiqueta, clase o nombre, el que está más cerca (los ocultos no cuentan) */
  masCerca(ref, g) {
    let r = null, min = Infinity;
    for (const o of ref ? this.resolve(ref, g) : []) { if (!o || o === g) continue; if (o === JUGADOR) return o; if (o.userData.hidden) continue; const d = o.position.distanceToSquared(g.position); if (d < min) { min = d; r = o; } }
    return r;
  }
  refObjeto(ref, self) { return !ref ? null : this.resolve(ref, self)[0] || null; }
  /** el Spawn donde se empieza a jugar es solo una marca: en los bloques, ese objeto es el jugador */
  quien(g) { return g && g === this.ctx.play?.spawnG ? JUGADOR : g; }

  resolve(target, self) {
    if (target === 'jugador') return [JUGADOR];
    return this.buscar(target, self).map(g => this.quien(g));
  }
  buscar(target, self) {
    if (!target || target === 'self') return [self];
    const objs = [...this.ctx.app.objects.values()];
    if (target.startsWith('nombre:')) { const n = target.slice(7); return objs.filter(g => g.userData.entity.name === n); }
    if (target.startsWith('tag:')) { const t = target.slice(4); return objs.filter(g => g.userData.entity.tag === t); }
    if (target.startsWith('clase:')) { const c = target.slice(6); return clase(c) ? objs.filter(g => esDeClase(g.userData.entity.clase, c)) : []; }
    return [];
  }

  run(self, actions, from = 0) {
    for (let i = from; i < actions.length; i++) {
      const a = actions[i];
      if (a.do === 'esperar') { this.timers.push({ t: Math.max(0, parseFloat(a.p?.seg) || 0), run: () => this.run(self, actions, i + 1) }); return; }
      const p = Object.fromEntries(Object.entries(a.p || {}).map(([k, v]) => [k, typeof v === 'string' && v.includes('{') ? this.text(v) : v]));
      this.hacer(self, a.do, p, EVENT_ACTIONS[a.do]?.target ? this.resolve(a.target, self) : null);
    }
  }
  /** una acción, con sus valores ya listos */
  hacer(self, tipo, p, targets) {
    const play = this.ctx.play, num = (k, d = 0) => { const n = parseFloat(p[k]); return isNaN(n) ? d : n; };
    if (tipo in J_ACCIONES) return hacerJugador(play, tipo, p, num);
    if (tipo in EL_ACCIONES) return hacerElemento(this, self, tipo, p, targets, num);
    switch (tipo) {
      case 'mensaje': play.message(p.texto || '', 2200); break;
      case 'variable': if (p.nombre) this.setVar(p.nombre, p.op || '=', p.valor); break;
      case 'comando': if (p.comando) this.ctx.app.console.exec(p.comando, true); break;
      case 'emitir': if (p.evento) play.emitGlobal(p.evento); break;
      case 'salud': play.setHp(play.hp + num('valor')); break;
      case 'teleport': { const [tx, ty, tz] = play.lugarLibre ? play.lugarLibre(num('x'), num('y'), num('z')) : [num('x'), num('y'), num('z')]; play.pos.set(tx, ty, tz); play.vel.set(0, 0, 0); break; }
      case 'victoria': play.fsm.go('victoria'); break;
      case 'escena': if (p.escena) this.ctx.app.gotoScene(p.escena, { llegada: p.llegada || '' }); else this.ctx.app.nextScene(); break;
      case 'guardar_partida': play.recuerdo.guardar(); break;
      case 'cargar_partida': play.recuerdo.cargar(); break;
      case 'golpear': for (const g of targets || []) if (g) play.golpearA(g, this.quien(self), num('dano', 1)); break;
      case 'ruido': for (const g of targets || []) if (g) this.ruido(posDe(this, g, _pt).clone(), num('alcance', 12), g); break;
      case 'ui': if (p.elemento) play.canvas?.act(['mostrar', 'ocultar', 'alternar'].includes(p.accion) ? p.accion : 'alternar', p.elemento); break;
      case 'ui_texto': if (p.elemento) play.canvas?.setTextOf(p.elemento, p.texto || ''); break;
      case 'dar_objeto': if (p.objeto) { const n = Math.max(1, parseInt(p.cantidad) || 1); const left = play.inventory?.add(p.objeto, n) ?? n; if (left < n) play.hudG?.note(`+ ${p.objeto}`, p.objeto); } break;
      case 'quitar_objeto': if (p.objeto) play.inventory?.consume(p.objeto, Math.max(1, parseInt(p.cantidad) || 1)); break;
      default:
        for (const g of targets || []) if (g && g !== JUGADOR) this.act(tipo, g, p, num); else if (g === JUGADOR) this.actJugador(tipo, p, num);
    }
  }
  /** acciones de objetos aplicadas al jugador */
  actJugador(tipo, p, num) {
    const P = this.ctx.play;
    switch (tipo) {
      case 'mover': this.tweens.set(JUGADOR, { de: new THREE.Vector3(num('x'), num('y'), num('z')), k: 0, t: 0, dur: Math.max(0.01, num('seg', 1)) }); break;
      case 'volver': this.tweens.delete(JUGADOR); P.respawn(); break;
      case 'impulso': P.vel.x += num('x'); P.vel.z += num('z'); if (num('y')) { P.vy += num('y'); if (P.vy > 0) { P.onGround = false; P.moveState = 'aire'; } } break;
      case 'sonido': P.sound(null, p.sonido, num('volumen', 1)); break;
      default: this.avisarJugador(tipo);
    }
  }
  avisarTipo(tipo, dueno) { const k = 'tipo ' + tipo; if (!this.conds.has(k)) { this.conds.set(k, true); this.ctx.app?.console?.log?.(`⚠ Lógica: "${EVENT_ACTIONS[tipo].label}" solo funciona sobre un elemento de tipo ${dueno}.`, 'warn'); } return true; }
  avisarJugador(tipo) { if (this._avJ) return; this._avJ = true; this.ctx.app?.console?.log?.(`⚠ Lógica: "${EVENT_ACTIONS[tipo].label}" no se puede usar sobre el jugador.`, 'warn'); }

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
      case 'video': { const v = g.userData.video; if (!v) break; if (p.modo === 'pausar') v.pause(); else { if (p.modo === 'reiniciar') v.currentTime = 0; v.play().catch(() => {}); } break; }
      case 'impulso': play.impulse(g, new THREE.Vector3(num('x'), num('y'), num('z'))); break;
      case 'ruta': play.rutas.empezar(g, p.puntos, num('velocidad', 1.3), p.modo || 'vuelta'); break;
      case 'ruta_parar': play.caminos.parar(g); play.rutas.parar(g); break;
      case 'ruta_seguir': if (!play.caminos.seguir(g)) play.rutas.seguir(g); break;
      case 'ir_a': play.caminos.ir(g, p.vec ? [num('x'), num('y'), num('z')] : typeof p.lugar === 'string' ? this.masCerca(p.lugar, g) : p.lugar, num('velocidad', 1.5), num('llega', 1)); break;
      case 'estado': g.userData.brain?.event('global', p.evento); break;
      case 'sonido': play.sound(g, p.sonido, num('volumen', 1)); break;
    }
    // si lo que cambió es una luz, los fondos prerenderizados de las cámaras fijas se rehornean
    if (g.userData.entity?.type === 'luz' && ['mostrar', 'ocultar', 'mover', 'volver', 'destruir'].includes(kind)) play.fixed?.invalidate();
    else if (['mostrar', 'ocultar', 'destruir', 'mover', 'volver', 'ruta', 'ir_a'].includes(kind)) { g.userData.suelto = true; play.fixed?.cambia(g); }
  }

  update(dt, playerPos) {
    this.time += dt; this.dt = dt; this.bloques = this.steps + this.lecturas; this.steps = 0; this.lecturas = 0; this.hondura = 0; this.cuadro++;
    // costo del cuadro anterior (incluye lo que dispararon el jugador y los botones)
    this.msCuadro = this._ac; this._ac = 0; this.ms += (this.msCuadro - this.ms) * 0.05;
    const t0 = performance.now(); this._hondo++;
    try { this.vigilar(dt, playerPos); } finally { this._hondo--; this._ac += performance.now() - t0; }
  }
  vigilar(dt, playerPos) {
    for (let i = this.timers.length - 1; i >= 0; i--) { const t = this.timers[i]; t.t -= dt; if (t.t <= 0) { this.timers.splice(i, 1); t.run(); } }
    const pt = _pt.set(playerPos.x, playerPos.y + 0.9, playerPos.z);
    for (const h of this.vigilados) {
      const on = h.ev.on;
      if (h.zone) {
        if (h.g.userData.moved) h.zone = this.zoneOf(h.g, on === 'tocar' ? 0.4 : 0.6);
        if (on === 'objeto_entra') {
          const now = h.antes; now.clear(); for (const c of h.cands || []) if (!c.userData.hidden && h.zone.containsPoint(c.position)) now.add(c);
          for (const c of now) if (!h.dentro.has(c)) this.fire(h);
          h.antes = h.dentro; h.dentro = now; continue;
        }
        const inside = h.zone.containsPoint(pt);
        if (inside && !h.inside && (on === 'entrar' || on === 'tocar')) this.fire(h);
        if (!inside && h.inside && on === 'salir') this.fire(h);
        h.inside = inside;
      } else if (on === 'tiempo') { if (!h.fired && this.time >= h.n) this.fire(h); }
      else if (on === 'cada') { if (this.time >= h.next) { h.next = this.time + Math.max(0.05, h.n || 1); this.fire(h); } }
      else if (on === 'cuadro') this.fire(h);
      else if (on === 'cerca' || on === 'lejos' || on === 've_jugador') {
        if (h.g.userData.hidden) continue;
        const R = h.n || (on === 've_jugador' ? 15 : on === 'lejos' ? 8 : 5), from = h.g.getWorldPosition(_de);
        let near = from.distanceTo(pt) <= R;
        if (on === 've_jugador' && near) { h.losT = (h.losT || 0) - dt; if (h.losT <= 0) { h.losT = 0.2; h.los = this.sees(from.setY(from.y + 0.8), pt); } near = h.los; }
        if (near && !h.near && on !== 'lejos') this.fire(h);
        if (!near && h.near && on === 'lejos') this.fire(h);
        h.near = near;
      }
      else if (on === 'delante' || on === 'libre') {   // se mira 8 veces por segundo
        if (h.g.userData.hidden || (h.losT = (h.losT ?? Math.random() * 0.12) - dt) > 0) continue; h.losT = 0.12;
        const hay = !!this.mirarDelante(h);
        if (hay !== h.near) { h.near = hay; if (hay === (on === 'delante')) this.fire(h); }
      }
      else if (on === 'fin_animacion') {
        const an = h.g.userData.animator, playing = !!an?.playing;
        if (h.animWas && !playing && an?.clip && !an.clip.loop && (!String(h.ev.value || '').trim() || h.ev.value === an.clip.name)) this.fire(h);
        h.animWas = playing;
      }
      else if (on === 'variable') {
        const ok = !!h.cond();
        if (ok && !h.condWas) this.fire(h);
        h.condWas = ok;
      }
    }
    for (const [g, tw] of this.tweens) {
      tw.t = Math.min(1, tw.t + dt / tw.dur);
      const k = tw.t * tw.t * (3 - 2 * tw.t);
      if (g === JUGADOR) {   // el jugador se desplaza desde donde está, chocando con las paredes
        const P = this.ctx.play; P.pos.addScaledVector(tw.de, k - tw.k); tw.k = k; P.collide(P.pos, 0.35, P.pos.y, P.height);
        if (tw.de.y > 0) { P.onGround = false; P.vy = P.ctrl.gravity * dt; }   // compensa la gravedad mientras sube
        if (tw.t >= 1) this.tweens.delete(g);
        continue;
      }
      g.position.lerpVectors(tw.from, tw.to, k); g.userData.moved = true;
      if (tw.t >= 1) this.tweens.delete(g);
    }
  }
}
