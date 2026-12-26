// Lógica de los elementos (v3.24). Igual que el Spawn con el jugador (jugador.js), cada elemento con comportamiento
// propio (enemigo, NPC, pickup, objeto, salida, vehículo, misión…) trae su grafo a la vista: lo que le pasa es un
// bloque CUANDO y lo que hace es un bloque HACER que llama a una función del motor.
// - Los números viven solo en los datos del elemento (d.enemy, d.npc, d.mission…), los mismos del inspector.
// - Sin la marca `logic.propia` (proyectos anteriores) el motor usa su código directo. El grafo original hace lo mismo.
import { VEHICLE_KINDS } from '../game/vehicles.js';
import { CALLE_DEFAULTS, SEMAFORO_DEFAULTS } from '../game/calles.js';

export const NPC_DEFAULTS = { velocidad: 1.3, radio: 6, espera: 3, cerca: 4, frase: '¡Hola!|Ten cuidado por ahí.', ropa: '#2f6fb5', pantalon: '#26314a', piel: '#d9a77c', pelo: '#3b2a1c' };
/** colores del enemigo con cuerpo de persona */
export const ENEMIGO_COLORES = { ropa: '#5a5648', pantalon: '#2b2c31', piel: '#8d9a7c', pelo: '#2a2620' };
const carro = (campo) => (d) => VEHICLE_KINDS[d.vehicle?.kind]?.[campo] ?? VEHICLE_KINDS.sedan[campo];
const TIPO_MISION = [['llegar', 'llegar al punto'], ['conducir', 'llegar en un vehículo'], ['escapar', 'escapar de la policía'], ['dinero', 'juntar dinero']];

/**
 * dato: dónde guarda sus números · campos: [mínimo, máximo] · {op} lista de valores · {txt} texto
 * def: valor cuando el proyecto no lo trae · filas: cadenas del grafo original, CUANDO → HACER → HACER
 * (un HACER con cable de datos se escribe [bloque, { entrada: 'salida del CUANDO' }])
 */
export const ELEMENTOS = {
  enemigo: {
    titulo: 'Lógica del enemigo', dato: 'enemy', def: { hp: 3, speed: 2.2, damage: 10, range: 16 },
    campos: { hp: [1, 9999], speed: [0, 40], damage: [0, 999], range: [0, 200] },
    filas: [
      ['e_vigila', 'e_vigilar'], ['e_ve', 'e_gritar', 'e_perseguir'], ['e_persigue', 'e_acercarse', 'e_lanzar'], ['e_junto', 'e_atacar'], ['e_golpe', 'e_golpear'],
      ['e_aleja', 'e_perseguir'], ['e_dano', ['e_perder', { valor: 'Daño' }], 'e_herir'], ['e_repone', 'e_perseguir'], ['e_muere', 'e_morir'],
    ],
  },
  npc: {
    titulo: 'Lógica del NPC', dato: 'npc', def: NPC_DEFAULTS,
    campos: { velocidad: [0, 20], radio: [0.5, 200], espera: [0, 600], cerca: [0.5, 100], frase: { txt: true } },
    filas: [['inicio', 'n_esperar'], ['n_espera', 'n_patrullar'], ['n_llega', 'n_esperar'], ['n_cerca', 'n_mirar'], ['n_lejos', 'n_esperar'], ['usar', 'n_hablar'], ['n_calla', 'n_esperar']],
  },
  pickup: {
    titulo: 'Lógica del pickup', dato: 'pickup', def: { kind: 'salud', amount: 25 },
    campos: { kind: { op: [['salud', 'salud'], ['municion', 'munición']] }, amount: [0, 9999] },
    filas: [['p_toca', 'p_dar', 'p_quitar']],
  },
  objeto: {
    titulo: 'Lógica del objeto', dato: 'item', def: { qty: 1 }, campos: { qty: [1, 999] },
    filas: [['o_toca', 'o_guardar'], ['o_usa', 'o_guardar']],
  },
  salida: { titulo: 'Lógica de la salida', filas: [['s_llega', 'victoria']] },
  vehiculo: {
    titulo: 'Lógica del vehículo', dato: 'vehicle', def: { locked: false, speed: carro('speed'), acc: carro('acc') },
    campos: { locked: { op: [[false, 'abierto'], [true, 'con llave']] }, speed: [1, 90], acc: [0.5, 60] },
    filas: [['v_subir', 'v_sube'], ['v_conduce', 'v_maneja'], ['v_bajar', 'v_baja'], ['v_choca', ['v_perder', { valor: 'Daño' }]], ['v_rompe', 'v_explota']],
  },
  mision: {
    titulo: 'Lógica de la misión', dato: 'mission', def: { text: 'Llega al punto marcado', kind: 'llegar', radius: 6, reward: 100, time: 0 },
    campos: { text: { txt: true }, kind: { op: TIPO_MISION }, radius: [1, 500], reward: [0, 1e6], time: [0, 36000] },
    filas: [['m_empieza', 'm_anuncia'], ['m_activa', 'm_revisa'], ['m_cumple', 'm_premia', 'm_sigue'], ['m_tiempo', 'm_reinicia']],
  },
  vida: {
    titulo: 'Lógica de la ciudad viva', dato: 'life', def: { traffic: 12, peds: 24, money: 18, heatMul: 1 },
    campos: { traffic: [0, 40], peds: [0, 60], money: [0, 60], heatMul: [0, 10] },
    filas: [['c_empieza', 'c_trafico', 'c_peatones', 'c_dinero', 'c_policia']],
  },
  calle: {
    titulo: 'Lógica de la calle', dato: 'calle', def: CALLE_DEFAULTS, campos: { autos: [0, 40], gente: [0, 40], velocidad: [1, 40] },
    filas: [['t_empieza', 't_autos', 't_gente']],
  },
  semaforo: {
    titulo: 'Lógica del semáforo', dato: 'semaforo', def: SEMAFORO_DEFAULTS, campos: { verde: [2, 120], amarillo: [1, 10] },
    filas: [['l_empieza', 'l_turnos']],
  },
  camara: { titulo: 'Lógica de la cámara', filas: [['cam_entra', 'cam_usar']] },
  particulas: { titulo: 'Lógica de las partículas', filas: (d) => [['inicio', ['particulas', null, { modo: d.particles?.playOnStart === false ? 'desactivar' : 'activar' }]]] },
  video: { titulo: 'Lógica del video', filas: [['inicio', ['video', null, { modo: 'reproducir' }]]] },
};

export const EL_EVENTOS = {
  e_vigila: 'Mientras vigila', e_ve: 'Al ver al jugador', e_persigue: 'Mientras persigue', e_junto: 'Al alcanzar al jugador', e_golpe: 'En cada golpe (1 por segundo)',
  e_aleja: 'Cuando el jugador se aparta', e_dano: 'Al recibir daño', e_repone: 'Al reponerse del golpe', e_muere: 'Cuando la vida llega a 0',
  n_espera: 'Al terminar de esperar', n_llega: 'Al llegar al punto', n_cerca: 'Cuando el jugador está cerca', n_lejos: 'Cuando el jugador se va', n_calla: 'Al terminar de hablar',
  p_toca: 'Cuando el jugador lo toca', o_toca: 'Al pasar por encima', o_usa: 'Al tomarlo con ✋',
  s_llega: 'Cuando el jugador llega',
  v_subir: 'Al pulsar Subir', v_conduce: 'Mientras se conduce', v_bajar: 'Al pulsar Bajar', v_choca: 'Al recibir un golpe', v_rompe: 'Cuando la resistencia llega a 0',
  m_empieza: 'Al empezar la misión', m_activa: 'Mientras la misión está activa', m_cumple: 'Cuando se cumple el objetivo', m_tiempo: 'Cuando se acaba el tiempo',
  c_empieza: 'Al empezar la ciudad', t_empieza: 'Al empezar el tráfico', t_choca: 'Cuando un auto golpea al jugador', t_atasco: 'Cuando se forma un atasco',
  l_empieza: 'Al encenderse', l_cambia: 'Cuando da verde a otro lado',
  v_frena: 'Cuando se detiene en el tráfico', v_anda: 'Cuando vuelve a andar en el tráfico', n_cruza: 'Al empezar a cruzar la calle', cam_entra: 'Cuando el jugador entra en su zona',
};
// ctrl: qué campo del elemento edita cada entrada · solo: solo tiene sentido dentro de ese tipo de elemento
export const EL_ACCIONES = {
  e_vigilar:   { label: 'Buscar al jugador', params: ['rango'], ctrl: { rango: 'range' }, solo: true, help: 'Mira si el jugador está a la vista. Las paredes lo tapan.' },
  e_gritar:    { label: 'Gritar', help: 'Solo suena la primera vez.' },
  e_perseguir: { label: 'Perseguir al jugador' },
  e_acercarse: { label: 'Avanzar hacia el jugador', params: ['velocidad'], ctrl: { velocidad: 'speed' }, solo: true },
  e_lanzar:    { label: 'Lanzar bolas de fuego a ratos', solo: true, help: 'Si ve al jugador a menos de 13 m. El golpe es el 80 % del daño.' },
  e_bola:      { label: 'Lanzar una bola de fuego' },
  e_atacar:    { label: 'Pasar a atacar', solo: true },
  e_golpear:   { label: 'Golpear al jugador', params: ['dano'], ctrl: { dano: 'damage' }, solo: true },
  e_perder:    { label: 'Perder vida', params: ['valor'], solo: true, help: 'La vida total está en el inspector.' },
  e_herir:     { label: 'Quedar herido', solo: true, help: 'Se queja y se detiene un instante.' },
  e_danar:     { label: 'Hacer daño a un enemigo', params: ['valor'], help: 'Activa "Al recibir daño" en ese enemigo.' },
  e_calmar:    { label: 'Volver a vigilar' },
  e_morir:     { label: 'Caer muerto' },
  e_levantar:  { label: 'Levantarse de nuevo', params: ['valor'], help: 'Solo si había caído. El número es la vida con que vuelve.' },
  n_esperar:   { label: 'Esperar en el lugar', params: ['seg'], ctrl: { seg: 'espera' } },
  n_patrullar: { label: 'Caminar a otro punto', params: ['velocidad', 'radio'], ctrl: { velocidad: 'velocidad', radio: 'radio' }, help: 'Elige un punto al azar alrededor de donde lo pusiste.' },
  n_mirar:     { label: 'Mirar al jugador' },
  n_hablar:    { label: 'Hablar', params: ['frase'], ctrl: { frase: 'frase' }, help: 'Separa varias frases con | y dirá una distinta cada vez.' },
  n_seguir:    { label: 'Seguir al jugador', params: ['velocidad'], ctrl: { velocidad: 'velocidad' } },
  n_huir:      { label: 'Huir del jugador', params: ['velocidad'], ctrl: { velocidad: 'velocidad' }, help: 'Corre al triple de su velocidad hasta quedar lejos.' },
  n_caer:      { label: 'Caer al suelo', help: 'Queda tendido hasta que otro bloque lo mueva.' },
  p_dar:       { label: 'Dar al jugador', params: ['que', 'cantidad'], ctrl: { que: 'kind', cantidad: 'amount' }, solo: true, help: 'Si al jugador no le cabe, se detiene aquí.' },
  p_quitar:    { label: 'Desaparecer del mapa', solo: true },
  o_guardar:   { label: 'Guardar en la mochila', params: ['cantidad'], ctrl: { cantidad: 'qty' }, solo: true, help: 'Si la mochila está llena, se detiene aquí.' },
  v_sube:      { label: 'Subir al vehículo', params: ['puerta'], ctrl: { puerta: 'locked' }, solo: true, help: 'Con llave no deja subir y se detiene aquí.' },
  v_maneja:    { label: 'Conducir', params: ['velocidad', 'acel'], ctrl: { velocidad: 'speed', acel: 'acc' }, solo: true, help: 'Los controles mueven el vehículo. El turbo suma 25 %.' },
  v_baja:      { label: 'Bajar del vehículo', solo: true },
  v_perder:    { label: 'Perder resistencia', params: ['valor'], solo: true, help: 'Empieza en 100.' },
  v_explota:   { label: 'Explotar' },
  m_anuncia:   { label: 'Mostrar el aviso', params: ['objetivo'], ctrl: { objetivo: 'text' }, solo: true },
  m_revisa:    { label: 'Revisar el objetivo', params: ['tipo', 'radio'], ctrl: { tipo: 'kind', radio: 'radius' }, solo: true },
  m_premia:    { label: 'Dar la recompensa', params: ['dinero'], ctrl: { dinero: 'reward' }, solo: true },
  m_sigue:     { label: 'Pasar a la misión siguiente', solo: true, help: 'Si era la última, gana el juego.' },
  m_reinicia:  { label: 'Fallar y empezar el tiempo de nuevo', params: ['seg'], ctrl: { seg: 'time' }, solo: true },
  m_cumplir:   { label: 'Dar la misión por cumplida', help: 'Solo si es la misión activa.' },
  c_trafico:   { label: 'Poner autos en las calles', params: ['cantidad'], ctrl: { cantidad: 'traffic' }, solo: true },
  c_peatones:  { label: 'Poner peatones', params: ['cantidad'], ctrl: { cantidad: 'peds' }, solo: true },
  c_dinero:    { label: 'Poner billetes en la calle', params: ['cantidad'], ctrl: { cantidad: 'money' }, solo: true },
  c_policia:   { label: 'Activar la policía', params: ['por'], ctrl: { por: 'heatMul' }, solo: true, help: 'La sensibilidad dice qué tan rápido suben las estrellas.' },
  t_autos:     { label: 'Poner autos en la calle', params: ['cantidad'], ctrl: { cantidad: 'autos' }, help: 'Los que sobran se van cuando no los estás mirando.' },
  t_gente:     { label: 'Poner peatones en la calle', params: ['cantidad'], ctrl: { cantidad: 'gente' } },
  t_veloc:     { label: 'Cambiar el límite de velocidad', params: ['velocidad'], ctrl: { velocidad: 'velocidad' } },
  t_parar:     { label: 'Detener los autos de la calle' },
  t_seguir:    { label: 'Dejar pasar los autos de la calle' },
  l_turnos:    { label: 'Dar el paso por turnos', params: ['verde', 'amarillo'], ctrl: { verde: 'verde', amarillo: 'amarillo' }, help: 'Un lado en verde, después el otro. Los peatones cruzan la calle que está en rojo.' },
  l_sigue:     { label: 'Pasar al turno siguiente', help: 'Sirve para un botón de peatones: el lado en verde pasa a amarillo y después a rojo.' },
  l_rojo:      { label: 'Poner todo en rojo', help: 'Nadie avanza hasta que otro bloque lo cambie. Los peatones pueden cruzar.' },
  l_inter:     { label: 'Dejarlo en amarillo intermitente', help: 'Cada auto cruza cuando puede, como si no hubiera semáforo.' },
  v_para:      { label: 'Detener este auto del tráfico' },
  v_sigue:     { label: 'Que este auto siga su camino' },
  cam_usar:    { label: 'Usar esta cámara', solo: true },
};
/** a qué tipo de elemento pertenece cada bloque, según su prefijo */
const PREFIJO = { e: 'enemigo', n: 'npc', p: 'pickup', o: 'objeto', s: 'salida', v: 'vehiculo', m: 'mision', c: 'vida', cam: 'camara', t: 'calle', l: 'semaforo' };
export const duenoDe = (t) => t in EL_EVENTOS || t in EL_ACCIONES ? PREFIJO[t.slice(0, t.indexOf('_'))] : null;
for (const t in EL_ACCIONES) EL_ACCIONES[t].target = !EL_ACCIONES[t].solo;   // las demás se pueden pedir sobre otro objeto

export const EL_EVENTO_CTRL = { n_cerca: { value: 'cerca' } };
/** datos que entrega un disparador por un cable: [nombre, tipo], y cómo se leen */
export const EL_SALIDAS = { e_dano: [['Daño', 'num']], v_choca: [['Daño', 'num']] };
const dano = (P, g) => g.userData.rt?.golpe || 0;
export const EL_LEER = { e_dano: dano, v_choca: dano };
export const EL_ETIQUETA = { rango: 'hasta (m)', velocidad: 'velocidad (m/s)', dano: 'daño', valor: 'cuánto', radio: 'radio (m)', seg: 'segundos', frase: 'frase', que: 'qué', cantidad: 'cantidad', puerta: 'puerta', acel: 'aceleración', objetivo: 'objetivo', tipo: 'tipo', dinero: 'dinero', por: 'sensibilidad ×', verde: 'verde (s)', amarillo: 'amarillo (s)' };
export const EL_GRUPOS_CUANDO = [['Enemigo', 'enemigo'], ['NPC', 'npc'], ['Pickup', 'pickup'], ['Objeto', 'objeto'], ['Salida', 'salida'], ['Vehículo', 'vehiculo'], ['Misión', 'mision'], ['Ciudad viva', 'vida'], ['Calle', 'calle'], ['Semáforo', 'semaforo'], ['Cámara', 'camara']];
const lista = (O) => EL_GRUPOS_CUANDO.map(([n, tipo]) => [n, Object.keys(O).filter(t => duenoDe(t) === tipo)]).filter(q => q[1].length);
export const EL_TRIGGER_GROUPS = lista(EL_EVENTOS), EL_ACTION_GROUPS = lista(EL_ACCIONES);

// ---------------- números del elemento ----------------
/** valor de un campo del elemento (el mismo que muestra el inspector) */
export function campo(d, c) { const T = ELEMENTOS[d.type], v = d[T.dato]?.[c]; if (v !== undefined && v !== '') return v; const f = T.def?.[c]; return typeof f === 'function' ? f(d) : f; }
export function ponerCampo(d, c, v) {
  const T = ELEMENTOS[d.type], K = T.campos[c];
  if (Array.isArray(K)) { v = parseFloat(String(v).replace(',', '.')); if (isNaN(v)) return false; v = Math.max(K[0], Math.min(K[1], v)); }
  (d[T.dato] ||= {})[c] = v; return true;
}

// ---------------- grafo original ----------------
const ID = 'O_';
export const tieneOriginal = (d) => !!d && d.type in ELEMENTOS;
/** pone el grafo original en el elemento si todavía no lo tiene (o lo repone). Los bloques agregados a mano se conservan */
export function ponerLogica(d, reponer = false) {
  const T = ELEMENTOS[d?.type]; if (!T) return false;
  const G = d.logic ||= { nodes: [], links: [] };
  if (G.propia && !reponer) return false;
  G.nodes = G.nodes.filter(n => !String(n.id).startsWith(ID));
  const hay = new Set(G.nodes.map(n => n.id)); G.links = G.links.filter(l => hay.has(l.f[0]) && hay.has(l.t[0]));
  const filas = typeof T.filas === 'function' ? T.filas(d) : T.filas, y0 = G.nodes.length ? Math.max(...G.nodes.map(n => n.y)) + 220 : 20;
  const porCol = filas.length > 5 ? Math.ceil(filas.length / 2) : filas.length, ancho = Math.max(...filas.slice(0, porCol).map(f => f.length)) * 270 + 40;
  filas.forEach((f, i) => {
    const col = Math.floor(i / porCol), y = y0 + (i % porCol) * 205; let prev = null;
    f.forEach((q, j) => {
      const [t, cables, p] = Array.isArray(q) ? q : [q];
      const n = { id: `${ID}${f[0]}_${j}`, k: j ? 'hacer' : 'cuando', t, x: 20 + col * ancho + j * 270, y, p: { ...p } };
      if (j && (EL_ACCIONES[t]?.target || t === 'particulas' || t === 'video')) n.target = 'self';
      G.nodes.push(n);
      if (prev) G.links.push({ f: [prev.id, '▶'], t: [n.id, 'in'] });
      for (const k in cables || {}) G.links.push({ f: [`${ID}${f[0]}_0`, cables[k]], t: [n.id, k] });
      prev = n;
    });
  });
  G.propia = 1; return true;
}
/** ¿este elemento se maneja con su grafo? (si no, con el código directo del motor) */
export const conGrafo = (d) => !!d.logic?.propia;

// ---------------- al jugar ----------------
// Cada elemento deja en g.userData.rt lo que el motor sabe de él mientras se juega (vida, estado, posición…)
const numero = (v, def) => typeof v === 'number' && isFinite(v) ? v : def;
const vivo = (e) => !e.sm.is('muerto');
const HACER = {
  e_vigilar: (P, e, p) => { e.range = numero(p.rango, e.range); e.busca = true; },
  e_gritar: (P, e) => { if (vivo(e) && !e.yelled) { e.yelled = true; P.sound(e.g, 'demonio_grito', 0.8); } },
  e_perseguir: (P, e) => { if (vivo(e) && !e.sm.is('persecucion')) e.sm.go('persecucion'); },
  e_acercarse: (P, e, p) => { e.speed = numero(p.velocidad, e.speed); e.mov = true; },
  e_lanzar: (P, e) => { e.lanza = true; },
  e_bola: (P, e) => { if (vivo(e)) P.fireball(e); },
  e_atacar: (P, e) => { if (vivo(e)) e.sm.go('ataque'); },
  e_golpear: (P, e, p) => { if (vivo(e)) P.damage(numero(p.dano, e.damage)); },
  e_perder: (P, e, p, num) => { if (vivo(e)) P.enemyLose(e, num('valor')); },
  e_herir: (P, e) => { if (vivo(e) && e.hp > 0) e.sm.go('herido'); },
  e_danar: (P, e, p, num) => { P.hitEnemy(e, num('valor', 1)); },
  e_calmar: (P, e) => { if (vivo(e)) e.sm.go('idle'); },
  e_morir: (P, e) => { P.enemyDie(e); },
  e_levantar: (P, e, p, num) => P.enemyRise(e, num('valor', 2)),
  n_esperar: (P, n, p) => n.esperar(numero(p.seg, n.c.espera)),
  n_patrullar: (P, n, p) => n.patrullar(numero(p.velocidad, n.c.velocidad), numero(p.radio, n.c.radio)),
  n_mirar: (P, n) => n.ir('mira'),
  n_hablar: (P, n, p) => n.hablar(p.frase ?? n.c.frase),
  n_seguir: (P, n, p) => n.ir('sigue', numero(p.velocidad, n.c.velocidad)),
  n_huir: (P, n, p) => n.ir('huye', numero(p.velocidad, n.c.velocidad)),
  n_caer: (P, n) => n.ir('caido'),
  p_dar: (P, q, p) => P.pickupGive(q, numero(p.cantidad, q.d.pickup?.amount ?? 25)),
  p_quitar: (P, q) => { q.taken = true; q.g.visible = false; P.hud(); },
  o_guardar: (P, it, p) => { if (it.taken) return false; if (typeof p.cantidad === 'number') it.d.item.qty = Math.max(1, Math.round(p.cantidad)); return P.pickupObject(it, !!it.aMano); },
  v_sube: (P, v) => P.life.subir(v),
  v_maneja: (P, v, p) => { v.maneja = true; v.tope = numero(p.velocidad, v.base); v.acc = numero(p.acel, v.acc0); },
  v_baja: (P, v) => { if (P.life.driving === v) P.life.exitCar(); },
  v_perder: (P, v, p, num) => { v.hp -= num('valor'); },
  v_explota: (P, v) => { if (!v.exploded) P.life.explode(v, P.life.driving === v); },
  m_anuncia: (P, m, p) => m.life.anunciar(m, typeof p.objetivo === 'string' ? p.objetivo : m.d.text),
  m_revisa: (P, m, p) => { m.radio = numero(p.radio, m.d.radius); m.revisa = true; },
  m_premia: (P, m, p) => m.life.premiar(m, numero(p.dinero, m.d.reward)),
  m_sigue: (P, m) => m.life.siguiente(m),
  m_reinicia: (P, m, p) => m.life.reintentar(m, numero(p.seg, m.d.time)),
  m_cumplir: (P, m) => { if (m.life.mission === m && !m.life.mDone) m.life.completeMission(); },
  c_trafico: (P, c, p) => { c.life.cfg.traffic = numero(p.cantidad, c.d.traffic); },
  c_peatones: (P, c, p) => { c.life.cfg.peds = numero(p.cantidad, c.d.peds); },
  c_dinero: (P, c, p) => { c.life.cfg.money = numero(p.cantidad, c.d.money); },
  c_policia: (P, c, p) => { c.life.cfg.police = c.d.police !== false; c.life.cfg.heatMul = numero(p.por, c.d.heatMul); },
  t_autos: (P, k, p, num) => k.T.poner(k, 'autos', num('cantidad', k.d.autos)),
  t_gente: (P, k, p, num) => k.T.poner(k, 'gente', num('cantidad', k.d.gente)),
  t_veloc: (P, k, p, num) => { k.vel = Math.max(1, num('velocidad', k.d.velocidad)); },
  t_parar: (P, k) => { k.alto = true; },
  t_seguir: (P, k) => { k.alto = false; },
  l_turnos: (P, s, p, num) => s.turnos(num('verde', s.d.verde), num('amarillo', s.d.amarillo)),
  l_sigue: (P, s) => s.sigue(),
  l_rojo: (P, s) => s.poner('rojo'),
  l_inter: (P, s) => s.poner('inter'),
  v_para: (P, v) => { if (v.ia) v.ia.alto = true; },
  v_sigue: (P, v) => { if (v.ia) v.ia.alto = false; },
  cam_usar: (P, c) => { if (P.fixed?.zona === c) c.usa = true; },
};
/** una función del motor pedida por un bloque. Devuelve false si la cadena debe detenerse ahí */
export function hacerElemento(E, self, tipo, p, targets, num) {
  const P = E.ctx.play, T = duenoDe(tipo), f = HACER[tipo];
  if (EL_ACCIONES[tipo].solo) { const rt = self.userData.rt; return rt && self.userData.entity.type === T ? f(P, rt, p, num) !== false : E.avisarTipo(tipo, T); }
  for (const g of targets || []) {
    const rt = g?.userData?.rt;
    if (!rt || g.userData.entity.type !== T) E.avisarTipo(tipo, T); else f(P, rt, p, num);
  }
  return true;
}
