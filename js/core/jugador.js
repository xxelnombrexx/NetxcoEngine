// Lógica del jugador (v3.23). El Spawn trae su grafo a la vista: cada control (palanca, Saltar, Usar…) y cada
// suceso (daño, caída, muerte) es un bloque CUANDO, y lo que pasa es un bloque HACER que llama a una función
// del motor. El motor sigue calculando choques, gravedad e inercia (js/play/controller.js).
// - Los números (velocidad, fuerza de salto…) no se copian en el bloque: se leen y se escriben en d.player,
//   el mismo dato que muestra el inspector.
// - Un Spawn sin `logic.jugador` (proyectos anteriores) usa directamente el código del motor.
import * as THREE from 'three';

export const J_EVENTOS = {
  j_mover:   'Mientras se mueve la palanca',
  j_saltar:  'Al pulsar Saltar',
  j_correr:  'Al pulsar Correr',
  j_agachar: 'Al pulsar Agacharse',
  j_impulso: 'Al pulsar Impulso',
  j_usar:    'Al pulsar Usar',
  j_atacar:  'Mientras se pulsa Disparar',
  j_caida:   'Al caer desde muy alto',
  j_dano:    'Al recibir daño',
  j_vacio:   'Al caer al vacío',
  j_morir:   'Cuando la salud llega a 0',
};
// ctrl: qué número del controlador (d.player) edita cada campo · solo: solo tiene sentido en el Spawn
export const J_ACCIONES = {
  j_caminar:    { label: 'Mover al jugador', params: ['velocidad'], ctrl: { velocidad: 'speed' }, solo: true, help: 'Camina hacia donde apunta la palanca. Va junto a "Mientras se mueve la palanca".' },
  j_salto:      { label: 'Saltar', params: ['fuerza'], ctrl: { fuerza: 'jump' }, help: 'Salta si está en el suelo; en el aire o en una pared hace lo que permita el inspector.' },
  j_corre:      { label: 'Correr', params: ['por'], ctrl: { por: 'sprint' }, solo: true, help: 'Un toque lo activa o lo apaga; en el aire hace el impulso.' },
  j_agacha:     { label: 'Agacharse o deslizarse', params: ['por'], ctrl: { por: 'crouchSpeed' }, solo: true, help: 'Mientras se mantiene el botón. Corriendo, se desliza.' },
  j_dash:       { label: 'Impulso en el aire', params: ['fuerza'], ctrl: { fuerza: 'dashForce' }, solo: true },
  j_usa:        { label: 'Usar lo que está delante', solo: true },
  j_ataca:      { label: 'Disparar o golpear', solo: true },
  j_herir:      { label: 'Hacer daño al jugador', params: ['valor'], help: 'Activa "Al recibir daño" en el Spawn.' },
  j_perder:     { label: 'Perder salud', params: ['valor'], solo: true, help: 'Baja la salud, sacude la cámara y suena el quejido.' },
  j_reaparecer: { label: 'Volver al Spawn', help: 'Si la salud estaba en 0, vuelve llena.' },
  j_terminar:   { label: 'Terminar la partida (has muerto)' },
};
/** número del controlador que se edita dentro de un disparador */
export const J_EVENTO_CTRL = { j_caida: { value: 'fallSafe' } };
/** datos que entrega un disparador por un cable: [nombre, tipo] */
export const J_SALIDAS = { j_dano: [['Daño', 'num'], ['Quién', 'obj']], j_caida: [['Daño', 'num']] };
export const J_LEER = { j_dano: { 'Daño': ['num', (P) => P._dano || 0], 'Quién': ['obj', (P) => P._quien || null] }, j_caida: (P) => P._danoCaida || 0 };
export const J_ETIQUETA = { velocidad: 'velocidad (m/s)', por: 'velocidad ×', fuerza: 'fuerza', valor: 'cuánto' };
/** topes de los números del controlador: [mínimo, máximo] */
export const J_TOPES = { speed: [0.5, 60], jump: [1, 60], sprint: [1, 10], crouchSpeed: [0.05, 1], dashForce: [1, 80], fallSafe: [1, 200] };

// ---------------- grafo original ----------------
const FILAS = [
  ['j_mover', 'j_caminar'], ['j_saltar', 'j_salto'], ['j_correr', 'j_corre'], ['j_agachar', 'j_agacha'], ['j_impulso', 'j_dash'], ['j_usar', 'j_usa'],
  ['j_atacar', 'j_ataca'], ['j_caida', 'j_herir'], ['j_dano', 'j_perder'], ['j_vacio', 'j_herir', 'j_reaparecer'], ['j_morir', 'j_terminar'],
];
/** pone el grafo original en el Spawn si todavía no lo tiene (o lo repone). Los bloques agregados a mano se conservan */
export function ponerLogicaJugador(d, reponer = false) {
  const G = d.logic ||= { nodes: [], links: [] };
  if (G.jugador && !reponer) return false;
  G.nodes = G.nodes.filter(n => !String(n.id).startsWith('J_'));
  const hay = new Set(G.nodes.map(n => n.id)); G.links = G.links.filter(l => hay.has(l.f[0]) && hay.has(l.t[0]));
  const y0 = G.nodes.length ? Math.max(...G.nodes.map(n => n.y)) + 220 : 20;
  FILAS.forEach((f, i) => {
    const col = i < 6 ? 0 : 1, y = y0 + (i - col * 6) * 170; let prev = null;
    f.forEach((t, j) => {
      const n = { id: `J_${f[0].slice(2)}_${j}`, k: j ? 'hacer' : 'cuando', t, x: 20 + col * 520 + j * 240, y, p: {} };
      G.nodes.push(n);
      if (prev) G.links.push({ f: [prev.id, '▶'], t: [n.id, 'in'] });
      if (j === 1 && J_SALIDAS[f[0]]) G.links.push({ f: [prev.id, 'Daño'], t: [n.id, 'valor'] });
      else if (t === 'j_herir') n.p.valor = '25';
      prev = n;
    });
  });
  G.jugador = 1; return true;
}

// ---------------- al jugar ----------------
/** estado inicial; P.jug queda en null si el Spawn usa el código directo del motor */
export function iniciarJugador(P) {
  P.jug = P.spawnG?.userData.entity.logic?.jugador ? { mover: false, correr: false, agachar: false } : null;
  P._ov = {}; P._ctrlJ = {}; P._salta = P._corre = P._dash = P._pulsa = P._corrPrev = P._agPrev = P._sinSalud = P._vacio = false;
  P._dano = P._danoCaida = 0;
}
export const avisa = (P, t) => P.events.trigger(P.spawnG, t);
/** antes de moverse: cada control pasa por su bloque CUANDO y solo sigue si algún bloque HACER lo permite */
export function controlesJugador(P, inp) {
  const J = P.jug;
  if (P.hp > 0) P._sinSalud = false;
  if (P.pos.y > -40) P._vacio = false;
  if (J) {
    if (inp.move.x || inp.move.y) { J.mover = false; avisa(P, 'j_mover'); if (!J.mover) inp.move.set(0, 0); }
    if (inp.jump) avisa(P, 'j_saltar');
    // botones que se mantienen: se pregunta al pulsar y el permiso dura hasta soltar
    if (inp.sprintHeld) { if (!P._corrPrev) { J.correr = false; P._pulsa = true; avisa(P, 'j_correr'); P._pulsa = false; } P._corrPrev = true; inp.sprintHeld = J.correr; } else P._corrPrev = false;
    if (inp.sprintTap) avisa(P, 'j_correr');
    if (inp.crouch) { if (!P._agPrev) { J.agachar = false; avisa(P, 'j_agachar'); } P._agPrev = true; inp.crouch = J.agachar; } else P._agPrev = false;
    if (inp.dash) avisa(P, 'j_impulso');
    inp.jump = inp.sprintTap = inp.dash = false;
  }
  // saltos pedidos por los bloques (de este objeto o de otro)
  if (P._salta) inp.jump = true; if (P._corre) inp.sprintTap = true; if (P._dash) inp.dash = true;
  P._salta = P._corre = P._dash = false;
}
/** controlador con los números que llegaron por un cable (sin cable manda el inspector) */
export function ctrlConCables(P, base) {
  for (const k in P._ov) return Object.assign(P._ctrlJ, base, P._ov);
  return base;
}
/** una función del motor pedida por un bloque */
export function hacerJugador(P, tipo, p, num) {
  const A = J_ACCIONES[tipo];
  for (const k in A.ctrl) { const c = A.ctrl[k], v = p[k]; if (typeof v === 'number' && isFinite(v)) P._ov[c] = Math.max(J_TOPES[c][0], Math.min(J_TOPES[c][1], v)); else if (c in P._ov) delete P._ov[c]; }
  switch (tipo) {
    case 'j_caminar': if (P.jug) P.jug.mover = true; break;
    case 'j_salto': P._salta = true; break;
    case 'j_corre': if (P._pulsa) P.jug.correr = true; else P._corre = true; break;
    case 'j_agacha': if (P.jug) P.jug.agachar = true; break;
    case 'j_dash': P._dash = true; break;
    case 'j_usa': if (P.fsm.is('jugando')) P.use(); break;
    case 'j_ataca': if (P.fsm.is('jugando') && P.fireCd <= 0) P.attack(new THREE.Vector3(P.pos.x, P.eyeY, P.pos.z)); break;
    case 'j_herir': P.damage(num('valor', 10)); break;
    case 'j_perder': P.perderSalud(num('valor', P._dano)); break;
    case 'j_reaparecer': if (!P.fsm.is('jugando', 'inventario')) break; P.respawn(); if (P.hp <= 0) { P.hp = P.game.hpMax; P._sinSalud = false; P.hud(); } break;
    case 'j_terminar': if (P.fsm.is('jugando', 'inventario')) P.fsm.go('muerto'); break;
  }
}
