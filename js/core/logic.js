// Lógica con cables (v3.7): cada objeto puede tener un grafo de bloques unidos por cables.
//   CUANDO (disparador)  ──▶  FLUJO (si / esperar / repetir / al azar / una vez)  ──▶  HACER (acciones)
// Los cables llevan "el turno": cuando un bloque termina, sigue por el cable de su salida.
// Cables de datos (v3.22): llevan un valor (número, sí/no, texto, vector u objeto) desde un bloque DATO
// hasta una entrada de otro bloque. Se guardan igual, pero llegan a una entrada con nombre: t: [id, 'seg'].
// Datos: d.logic = { nodes: [{ id, k: 'cuando'|'flujo'|'hacer', t, x, y, p, target }], links: [{ f: [id, salida], t: [id, 'in'] }],
//                    vars: [{ n, t, v }] }  ← variables propias del objeto (las globales: settings.game.vars)
import { EVENT_TRIGGERS, EVENT_ACTIONS } from './events.js';
import { DATOS } from './logicdata.js';
import { EL_ACTION_GROUPS, EL_ETIQUETA, EL_EVENTO_CTRL, EL_SALIDAS, EL_TRIGGER_GROUPS, EL_ACCIONES } from './elementos.js';
import { S_ACCIONES, S_CAMPOS, S_DATOS, S_ETIQUETA, S_INICIAL } from './sucesos.js';
import { funcion, mensaje } from './reutilizar.js';
import { J_ETIQUETA, J_EVENTO_CTRL, J_SALIDAS } from './jugador.js';
export { DATOS };

/** qué significa el "valor" de cada disparador (vacío = no usa valor) */
export const TRIGGER_VALUE = {
  tiempo: ['segundos', '5'], cada: ['segundos', '2'], global: ['nombre del evento', 'alarma'], variable: ['condición', 'llaves >= 1'],
  tecla: ['tecla (q, espacio, enter, arriba…)', 'q'], boton_ui: ['nombre del botón (vacío = cualquiera)', ''],
  objeto_entra: ['nombre o tag:Etiqueta (vacío = con física)', 'tag:Caja'], cerca: ['metros', '5'], lejos: ['metros', '8'], ve_jugador: ['metros', '15'],
  cambia_var: ['variable (vacío = cualquiera)', 'llaves'], fin_animacion: ['animación (vacío = cualquiera)', ''],
};
export const TRIGGER_GROUPS = [
  ['Partida', ['inicio', 'tiempo', 'cada', 'cuadro', 'tecla', 'boton_ui', 'global']],
  ['Jugador', ['entrar', 'salir', 'tocar', 'cerca', 'lejos', 've_jugador', 'usar', 'pega']],
  ['Objeto', ['recibe', 'golpe', 'objeto_entra', 'disparo', 'muerte', 'fin_animacion']],
  ['Sentidos y camino', ['oye', 'delante', 'libre', 'ir_llega', 'ir_no', 'ruta_punto', 'ruta_fin']],
  ['Variables', ['cambia_var', 'variable']],
  ['Controles y sucesos del jugador', ['j_mover', 'j_saltar', 'j_correr', 'j_agachar', 'j_impulso', 'j_usar', 'j_atacar', 'j_caida', 'j_dano', 'j_vacio', 'j_morir']],
  ...EL_TRIGGER_GROUPS,
];
export const FLOW = {
  si:      { label: 'Si…', icon: '◇', outs: ['Sí', 'No'], params: [['cond', 'condición', 'llaves >= 1']], help: 'Sigue por "Sí" o por "No". Ej.: llaves >= 1 · vida < 20 y llaves > 0 · puntos >= meta' },
  esperar: { label: 'Esperar', icon: '⏱', outs: ['▶'], params: [['seg', 'segundos', '1']], help: 'Hace una pausa antes de seguir. Lo demás del juego sigue andando.' },
  repetir: { label: 'Repetir', icon: '🔁', outs: ['Cada vez', 'Al terminar'], params: [['veces', 'veces (0 = siempre)', '3'], ['cada', 'cada (segundos)', '1']], help: 'Pasa N veces por "Cada vez", esperando entre una y otra; luego sigue por "Al terminar".' },
  azar:    { label: 'Al azar', icon: '🎲', outs: ['A', 'B', 'C'], params: [], help: 'Elige una de las salidas que tengan cable.' },
  una_vez: { label: 'Solo una vez', icon: '①', outs: ['▶'], params: [], help: 'Deja pasar la primera vez; las siguientes se detiene.' },
};
/** acciones que van en el menú Hacer (esperar va en Flujo) */
export const ACTION_GROUPS = [
  ['Objetos', ['enviar', 'mostrar', 'ocultar', 'destruir', 'mover', 'volver', 'animar', 'particulas', 'impulso', 'sonido', 'video', 'estado', 'golpear', 'ruido']],
  ['Camino', ['ir_a', 'ruta', 'ruta_parar', 'ruta_seguir']],
  ['Jugador', ['mensaje', 'salud', 'teleport', 'dar_objeto', 'quitar_objeto']],
  ['Funciones del jugador', ['j_caminar', 'j_salto', 'j_corre', 'j_agacha', 'j_dash', 'j_usa', 'j_ataca', 'j_herir', 'j_perder', 'j_reaparecer', 'j_terminar']],
  ...EL_ACTION_GROUPS,
  ['Partida', ['variable', 'emitir', 'comando', 'ui', 'ui_texto', 'escena', 'guardar_partida', 'cargar_partida', 'victoria']],
];
export const KIND_COLOR = { cuando: '#a33', flujo: '#2f4f9a', hacer: '#2b6e3a', dato: '#6a4a8a', fn: '#8a4a1e' };

let seq = 0;
const nid = () => 'L' + Date.now().toString(36).slice(-4) + (seq++).toString(36);
export function emptyLogic() { return { nodes: [], links: [] }; }

export function labelOf(n) {
  if (n.t === 'fn_entrada') return 'Empieza la función'; if (n.t === 'fn_salida') return 'Termina la función';
  if (n.k === 'fn') return funcion(n.t)?.n || 'Función borrada';
  if (n.k === 'cuando') return EVENT_TRIGGERS[n.t] || n.t;
  if (n.k === 'flujo') return FLOW[n.t]?.label || n.t;
  if (n.k === 'dato') return DATOS[n.t]?.label || n.t;
  return EVENT_ACTIONS[n.t]?.label || n.t;
}
/** salidas de turno (los DATO no tienen: solo entregan valores) */
export function outsOf(n) { return n.k === 'dato' || n.t === 'fn_salida' ? [] : n.k === 'flujo' ? FLOW[n.t]?.outs || ['▶'] : ['▶']; }
export function hasIn(n) { return n.k !== 'cuando' && n.k !== 'dato'; }
/** campos editables del bloque: [clave, etiqueta, valor por defecto] */
export function paramsOf(n) {
  const E = escritos(n); if (E) return [...(n.t === 'enviar' ? [['mensaje', 'cuál', '']] : []), ...E.map(q => ['d:' + q.n, q.n, q.v ?? ''])];
  if (n.t === 'recibe') return [['value', 'cuál', '']]; if (n.t === 'fn_entrada') return [];
  if (n.k === 'cuando') { if (J_EVENTO_CTRL[n.t]) return [['value', 'a partir de (m/s)', '']]; if (EL_EVENTO_CTRL[n.t]) return [['value', 'a menos de (m)', '']]; if (S_CAMPOS[n.t]) return S_CAMPOS[n.t]; const v = TRIGGER_VALUE[n.t]; return v ? [['value', v[0], v[1]]] : []; }
  if (n.k === 'flujo') return FLOW[n.t]?.params || [];
  if (n.k === 'dato') { const D = DATOS[n.t]; return D ? [...D.opts, ...D.ins].map(([k, l, , dv]) => [k, l, dv ?? '']) : []; }
  return (EVENT_ACTIONS[n.t]?.params || []).map(k => [k, n.t in EL_ACCIONES ? EL_ETIQUETA[k] || k : n.t.startsWith('j_') ? J_ETIQUETA[k] || k : n.t in S_ACCIONES ? S_ETIQUETA[k] || k : k === 'llegada' ? 'aparece en' : k, S_INICIAL[n.t]?.[k] ?? (n.t === 'j_herir' ? '10' : n.t === 'e_danar' ? '1' : n.t === 'e_levantar' ? '2' : '')]);
}
/** datos que se le escriben (o llegan por cable) a una función, a su final o a un mensaje: [{ n, t }] o null */
export const escritos = (n) => n.k === 'fn' ? funcion(n.t)?.ins || [] : n.t === 'fn_salida' ? funcion(n.fn)?.outs || [] : n.t === 'enviar' ? mensaje(n.p?.mensaje)?.datos || [] : null;
export function addNode(G, k, t, x, y) {
  const n = { id: nid(), k, t, x: Math.round(x), y: Math.round(y), p: {} };
  for (const [key, , dv] of paramsOf(n)) if (dv !== '') n.p[key] = structuredClone(dv);
  if (k === 'hacer' && EVENT_ACTIONS[t]?.target) n.target = 'self';
  if (k === 'hacer' && t === 'mensaje') n.p.texto = 'Hola';
  G.nodes.push(n); return n;
}
// ---------------- cables de datos ----------------
const TIPO_PARAM = { texto: 'text', x: 'num', y: 'num', z: 'num', seg: 'num', valor: 'num', volumen: 'num', cantidad: 'num', velocidad: 'num', fuerza: 'num', por: 'num', evento: 'text', rango: 'num', dano: 'num', radio: 'num', acel: 'num', dinero: 'num', frase: 'text', objetivo: 'text', alcance: 'num', lugar: 'obj', llega: 'num' };
/** acciones que además aceptan un vector entero en vez de x, y, z */
const CON_VECTOR = ['ir_a', 'mover', 'impulso', 'teleport'];
/** entradas que aceptan un cable de datos: [clave, etiqueta, tipo]. tipoVar(nombre) dice el tipo de una variable */
export function dataIns(n, tipoVar = () => 'num') {
  const suyos = escritos(n)?.map(q => ['d:' + q.n, q.n, q.t]); if (suyos) return n.t === 'enviar' ? [['target', 'sobre', 'obj'], ...suyos] : suyos;
  if (n.k === 'dato') return (DATOS[n.t]?.ins || []).map(([k, l, t]) => [k, l, t]);
  if (n.k === 'cuando') return n.t === 'variable' ? [['value', 'condición', 'bool']] : [];
  if (n.k === 'flujo') return n.t === 'si' ? [['cond', 'condición', 'bool']] : (FLOW[n.t]?.params || []).map(([k, l]) => [k, l, 'num']);
  const A = EVENT_ACTIONS[n.t]; if (!A) return [];
  const out = A.target ? [['target', 'sobre', 'obj']] : [];
  if (CON_VECTOR.includes(n.t)) out.push(['vec', 'vector (x, y, z)', 'vec']);
  for (const k of A.params || []) { const t = n.t === 'variable' && k === 'valor' ? tipoVar(n.p?.nombre) : TIPO_PARAM[k]; if (t) out.push([k, k, t]); }
  return out;
}
/** salidas de datos: [nombre, tipo] */
export function dataOuts(n, tipoVar = () => 'num') {
  if (n.k === 'fn') return (funcion(n.t)?.outs || []).map(q => [q.n, q.t]);
  if (n.t === 'fn_entrada') return (funcion(n.fn)?.ins || []).map(q => [q.n, q.t]);
  if (n.t === 'recibe') { const m = mensaje(n.p?.value); return m ? [['Quién', 'obj'], ...m.datos.map(q => [q.n, q.t])] : []; }
  if (n.k === 'cuando') return S_DATOS[n.t] ? Object.entries(S_DATOS[n.t]).map(([k, [t]]) => [k, t]) : J_SALIDAS[n.t] || EL_SALIDAS[n.t] || [];
  if (n.k !== 'dato') return [];
  return (DATOS[n.t]?.outs || []).map(([nm, t]) => [nm, t === 'var' ? tipoVar(n.p?.nombre) : t]);
}
/** ¿unir el dato de `from` con `to` formaría un círculo? */
export function circulo(G, from, to) {
  const visto = new Set(), sube = (id) => { if (id === to) return true; if (visto.has(id)) return false; visto.add(id); return G.links.some(l => l.t[0] === id && l.t[1] !== 'in' && sube(l.f[0])); };
  return sube(from);
}

/** convierte la lista de eventos antigua (CUANDO → SI → HACER en fila) en bloques con cables */
export function eventsToLogic(events, G = emptyLogic()) {
  let y = 20 + Math.max(-20, ...G.nodes.map(n => n.y + 120));
  for (const ev of events || []) {
    let x = 20;
    const trig = addNode(G, 'cuando', ev.on, x, y);
    trig.p = ev.value !== undefined && ev.value !== '' ? { value: ev.value } : {};
    if (ev.once) trig.p.once = true;
    let prev = [trig.id, '▶'];
    const chain = (n, out = '▶') => { x += 230; n.x = x; G.links.push({ f: prev, t: [n.id, 'in'] }); prev = [n.id, out]; };
    if (ev.cond && ev.on !== 'variable') { const s = addNode(G, 'flujo', 'si', 0, y); s.p.cond = ev.cond; chain(s, 'Sí'); }
    if (+ev.delay > 0) { const w = addNode(G, 'flujo', 'esperar', 0, y); w.p.seg = String(ev.delay); chain(w); }
    for (const a of ev.actions || []) {
      const n = a.do === 'esperar' ? addNode(G, 'flujo', 'esperar', 0, y) : addNode(G, 'hacer', a.do, 0, y);
      n.p = { ...(a.p || {}) }; if (a.target && EVENT_ACTIONS[a.do]?.target) n.target = a.target;
      chain(n);
    }
    y += 150;
  }
  return G;
}
/** resumen corto de un bloque para la vista */
export function summary(n) {
  const p = n.p || {};
  return Object.entries(p).filter(([k, v]) => k !== 'once' && v !== '' && v !== undefined).map(([k, v]) => `${k}: ${v}`).join(' · ');
}
