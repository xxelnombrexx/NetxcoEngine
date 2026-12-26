// Datos de la lógica con cables (v3.22): tipos, variables, condiciones escritas y bloques DATO.
// Un bloque DATO no recibe el turno: calcula su valor cuando otro bloque se lo pide por el cable.
// Regla para el celular: al jugar no se crean objetos nuevos. Cada bloque que entrega un vector
// tiene uno propio y lo reutiliza; quien lo quiera guardar, lo copia.
import * as THREE from 'three';
import { esDeClase } from './reutilizar.js';

export const TIPOS = {
  num:  { label: 'número', color: '#7fd0ff' },
  bool: { label: 'sí / no', color: '#ff7d7d' },
  text: { label: 'texto', color: '#ff9af0' },
  vec:  { label: 'vector', color: '#ffd24a' },
  obj:  { label: 'objeto', color: '#a9a4ff' },
};
export const NOMBRE_VAR = /^[\wáéíóúñ]+$/i;
/** el jugador como "objeto" de los cables (su Spawn es solo la marca de inicio) */
export const JUGADOR = { esJugador: true };

const r2 = (v) => String(Math.round(v * 100) / 100);
/** cualquier valor como texto para mostrar */
export function aTexto(v) {
  if (typeof v === 'number') return r2(v);
  if (typeof v === 'boolean') return v ? 'sí' : 'no';
  if (v?.isVector3) return `${r2(v.x)}, ${r2(v.y)}, ${r2(v.z)}`;
  if (v === JUGADOR) return 'Jugador';
  if (v?.userData) return v.userData.entity?.name || '';
  return String(v ?? '');
}
export const aNum = (v) => typeof v === 'number' ? v : typeof v === 'boolean' ? +v : parseFloat(v) || 0;
const aBool = (v) => v !== 0 && !!v;
/** cómo pasar de un tipo a otro por un cable (null = no se pueden unir) */
export function conversion(de, a) {
  if (de === a) return (v) => v;
  if (a === 'text') return aTexto;
  if (de === 'num' && a === 'bool') return aBool;
  if (de === 'bool' && a === 'num') return aNum;
  return null;
}
/** valor inicial de una variable (o uno escrito a mano) en su tipo */
export function valorDe(tipo, v) {
  switch (tipo) {
    case 'bool': return typeof v === 'string' ? /^(1|s[ií]|true|verdadero)$/i.test(v.trim()) : !!v;
    case 'text': return aTexto(v);
    case 'vec': return v?.isVector3 ? v.clone() : new THREE.Vector3(...(Array.isArray(v) ? v : [0, 0, 0]).map(x => +x || 0));
    case 'obj': return v && typeof v === 'object' ? v : null;
    default: return aNum(v);
  }
}

// ---------------- condiciones escritas ----------------
// "llaves >= 1", "salud < meta", "tiene_llave", "!abierta", unidas con "y" / "o" (también && y ||)
const COND = /^\s*(-?[\wáéíóúñ.]+)\s*(>=|<=|==|!=|>|<|=)\s*(-?[\d.]+|[\wáéíóúñ]+)\s*$/i;
const WORD = /^\s*(!|no\s+)?([\wáéíóúñ]+)\s*$/i;
/** palabras que leen el juego, si nadie usa ese nombre para una variable */
export const LECTURAS = {
  salud: (E) => E.ctx.play.hp, vida: (E) => E.ctx.play.hp, salud_max: (E) => E.ctx.play.game?.hpMax ?? 100,
  estamina: (E) => E.ctx.play.stamina, enemigos: (E) => E.ctx.play.kills, tiempo: (E) => E.time, hora: (E) => E.ctx.app?.world?.hour ?? 0,
};
/** separa la condición; devuelve { ors, nombres, error } */
export function leerCondicion(str) {
  const nombres = new Set(); let error = '';
  const lado = (t) => { const n = parseFloat(t); if (!isNaN(n)) return n; nombres.add(t); return t; };
  const ors = String(str || '').trim() ? String(str).split(/\s+o\s+|\|\|/i).map(or => or.split(/\s+y\s+|&&/i).map(atom => {
    const m = COND.exec(atom); if (m) return { a: lado(m[1]), op: m[2], b: lado(m[3]) };
    const w = WORD.exec(atom);
    if (!w) { error ||= atom.trim() ? `No se entiende «${atom.trim()}»` : 'Falta algo al lado de "y" / "o"'; return { nunca: true }; }
    if (w[2].toLowerCase() === 'verdadero') return { a: 1, no: !!w[1], solo: true };
    return { a: lado(w[2]), no: !!w[1], solo: true };
  })) : [];
  return { ors, nombres: [...nombres], error };
}
/** deja la condición lista como función. leer(nombre) devuelve una función que entrega el número */
export function compilarCondicion(str, leer) {
  const { ors, error } = leerCondicion(str);
  if (!ors.length) return { f: () => true, error };
  const lado = (x) => typeof x === 'number' ? () => x : leer(x);
  const atomo = (t) => {
    if (t.nunca) return () => false;
    const a = lado(t.a);
    if (t.solo) return t.no ? () => !a() : () => !!a();
    const b = lado(t.b);
    switch (t.op) {
      case '>=': return () => a() >= b(); case '<=': return () => a() <= b(); case '>': return () => a() > b();
      case '<': return () => a() < b(); case '!=': return () => a() !== b(); default: return () => a() === b();
    }
  };
  const junta = (fs, y) => fs.length === 1 ? fs[0] : y ? () => { for (let i = 0; i < fs.length; i++) if (!fs[i]()) return false; return true; } : () => { for (let i = 0; i < fs.length; i++) if (fs[i]()) return true; return false; };
  return { f: junta(ors.map(o => junta(o.map(atomo), true)), false), error };
}
/** variables globales declaradas: las de la escena actual y después las de las otras escenas del proyecto */
export function declaradas(app) {
  const m = new Map();
  for (const v of app?.settings?.game?.vars || []) if (v.n && !m.has(v.n)) m.set(v.n, v);
  for (const s of app?.scenes || []) for (const v of s.settings?.game?.vars || []) if (v.n && !m.has(v.n)) m.set(v.n, v);
  return [...m.values()];
}
/** nombres de variable a los que algo del proyecto les da valor (bloques, eventos, Lienzo UI, consola) */
export function nombresUsados(entidades, extra = null, declaradas = []) {
  const s = new Set(declaradas.map(v => v.n));
  const accion = (t, p) => { if (t === 'variable' && p?.nombre) s.add(p.nombre); if (p?.comando) for (const m of String(p.comando).matchAll(/\bvar\s+([\wáéíóúñ]+)\s+\S/gi)) s.add(m[1]); };
  for (const d of entidades) {
    for (const n of d.logic?.nodes || []) if (n.k === 'hacer') accion(n.t, n.p);
    for (const ev of d.events || []) for (const a of ev.actions || []) accion(a.do, a.p);
    for (const st of d.fsm?.states || []) accion(st.action, st.params);
  }
  if (extra) { const j = JSON.stringify(extra); for (const m of j.matchAll(/"nombre":"([^"]+)"|\bvar:([\wáéíóúñ]+)/gi)) s.add(m[1] || m[2]); }
  return s;
}

// ---------------- lectura de objetos ----------------
const _p = new THREE.Vector3();
export function posDe(E, o, out) {
  if (!o) return out.set(0, 0, 0);
  if (o === JUGADOR) return out.copy(E.ctx.play.pos);
  // los objetos de la escena cuelgan directo de la raíz (sin mover): su posición ya es la del mundo
  return o.parent === E.ctx.app?.engine?.root ? out.copy(o.position) : o.getWorldPosition(out);
}
/** lo que el motor sabe de un elemento mientras se juega (vida, estado…) */
const rtDe = (o) => o?.userData?.rt || null;

const MATE = {
  '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '/': (a, b) => b ? a / b : 0, resto: (a, b) => b ? ((a % b) + b) % b : 0,
  menor: Math.min, mayor: Math.max, potencia: (a, b) => { const v = Math.pow(a, b); return isFinite(v) ? v : 0; },
};
const COMP = { '<': (a, b) => a < b, '<=': (a, b) => a <= b, '>': (a, b) => a > b, '>=': (a, b) => a >= b, '=': (a, b) => a === b, '!=': (a, b) => a !== b };
const op = (T, k, def) => T[k] || T[def];

// ---------------- bloques DATO ----------------
// ins: [clave, etiqueta, tipo, valor si no hay cable] · outs: [nombre, tipo] · opts: [clave, etiqueta, clase, valor]
// hacer(E, x, p, self): recibe las entradas ya listas (x.clave() da el valor) y devuelve una función por salida
const v3 = () => new THREE.Vector3();
export const DATOS = {
  // --- leer el juego
  salud:     { label: 'Salud de', cat: 'Leer', ins: [['de', 'de', 'obj', 'jugador']], outs: [['Salud', 'num'], ['Máxima', 'num']], opts: [], help: 'Del jugador, de un enemigo o la resistencia de un vehículo.',
    hacer: (E, x) => [() => { const o = x.de(); return o === JUGADOR ? E.ctx.play.hp : rtDe(o)?.hp ?? 0; }, () => { const o = x.de(); return o === JUGADOR ? E.ctx.play.game?.hpMax ?? 100 : rtDe(o)?.d?.enemy?.hp ?? (rtDe(o)?.K ? 100 : 0); }] },
  estamina:  { label: 'Estamina del jugador', cat: 'Leer', ins: [], outs: [['Estamina', 'num']], opts: [], hacer: (E) => [() => E.ctx.play.stamina] },
  posicion:  { label: 'Posición de', cat: 'Leer', ins: [['de', 'de', 'obj', 'self']], outs: [['Posición', 'vec']], opts: [], hacer: (E, x) => { const r = v3(); return [() => posDe(E, x.de(), r)]; } },
  distancia: { label: 'Distancia entre', cat: 'Leer', ins: [['a', 'desde', 'obj', 'self'], ['b', 'hasta', 'obj', 'jugador']], outs: [['Metros', 'num']], opts: [],
    hacer: (E, x) => { const r = v3(); return [() => { const a = x.a(), b = x.b(); return a && b ? posDe(E, a, r).distanceTo(posDe(E, b, _p)) : 1e6; }]; } },
  visible:   { label: '¿Está visible?', cat: 'Leer', ins: [['de', 'objeto', 'obj', 'self']], outs: [['Sí/No', 'bool']], opts: [], hacer: (E, x) => [() => { const o = x.de(); return o === JUGADOR || !!o && o.visible && !o.userData.hidden; }] },
  estado:    { label: 'Estado de', cat: 'Leer', ins: [['de', 'de', 'obj', 'self']], outs: [['Estado', 'text']], opts: [], help: 'El estado actual de su máquina, del enemigo (idle, persecucion, ataque, herido, muerto) o del jugador (suelo, aire…).',
    hacer: (E, x) => [() => { const o = x.de(); return o === JUGADOR ? E.ctx.play.moveState || '' : o?.userData.brain?.state || rtDe(o)?.sm?.current || rtDe(o)?.estado || ''; }] },
  inventario:{ label: 'Cuántos tiene el jugador', cat: 'Leer', ins: [], outs: [['Cantidad', 'num']], opts: [['objeto', 'objeto', 'item', 'llave_dorada']], hacer: (E, x, p) => [() => E.ctx.play.inventory?.count(p.objeto) ?? 0] },
  enemigos:  { label: 'Enemigos', cat: 'Leer', ins: [], outs: [['Eliminados', 'num'], ['Total', 'num']], opts: [], hacer: (E) => [() => E.ctx.play.kills, () => E.ctx.play.enemies.length] },
  tiempo:    { label: 'Tiempo', cat: 'Leer', ins: [], outs: [['Segundos de juego', 'num'], ['Hora del día', 'num'], ['Duración del cuadro', 'num']], opts: [], hacer: (E) => [() => E.time, () => E.ctx.app?.world?.hour ?? 0, () => E.dt] },
  // --- variables y valores
  variable:  { label: 'Variable', cat: 'Valores', ins: [], outs: [['Valor', 'var']], opts: [['nombre', 'nombre', 'var', '']], hacer: (E, x, p, self, L) => [E.lectorVar(p.nombre, L)] },
  numero:    { label: 'Número', cat: 'Valores', ins: [], outs: [['Valor', 'num']], opts: [['v', 'valor', 'num', '1']], hacer: (E, x, p) => { const v = aNum(p.v); return [() => v]; } },
  sino:      { label: 'Sí / No', cat: 'Valores', ins: [], outs: [['Valor', 'bool']], opts: [['v', 'valor', 'bool', true]], hacer: (E, x, p) => { const v = valorDe('bool', p.v); return [() => v]; } },
  texto:     { label: 'Texto', cat: 'Valores', ins: [], outs: [['Valor', 'text']], opts: [['v', 'texto', 'text', 'Hola']], hacer: (E, x, p, self, L) => [() => E.text(p.v, L)] },
  objeto:    { label: 'Objeto', cat: 'Valores', ins: [['de', 'cuál', 'obj', 'self']], outs: [['Objeto', 'obj']], opts: [], hacer: (E, x) => [x.de] },
  azar:      { label: 'Número al azar', cat: 'Valores', ins: [['a', 'desde', 'num', '0'], ['b', 'hasta', 'num', '10']], outs: [['Valor', 'num']], opts: [['entero', 'entero', 'bool', true]], help: 'Da un número distinto cada vez que se lee.',
    hacer: (E, x, p) => [valorDe('bool', p.entero) ? () => { const a = Math.ceil(x.a()), b = Math.floor(x.b()); return a + Math.floor(Math.random() * (Math.max(0, b - a) + 1)); } : () => { const a = x.a(); return a + Math.random() * (x.b() - a); }] },
  // --- calcular
  mate:      { label: 'Calcular', cat: 'Calcular', ins: [['a', 'A', 'num', '0'], ['b', 'B', 'num', '1']], outs: [['Resultado', 'num']], opts: [['op', 'operación', [['+', 'A + B'], ['-', 'A − B'], ['*', 'A × B'], ['/', 'A ÷ B'], ['resto', 'resto de A ÷ B'], ['menor', 'el menor'], ['mayor', 'el mayor'], ['potencia', 'A elevado a B']], '+']],
    hacer: (E, x, p) => { const f = op(MATE, p.op, '+'), a = x.a, b = x.b; return [() => f(a(), b())]; } },
  redondear: { label: 'Redondear', cat: 'Calcular', ins: [['a', 'número', 'num', '0']], outs: [['Entero', 'num'], ['Sin signo', 'num']], opts: [], hacer: (E, x) => [() => Math.round(x.a()), () => Math.abs(x.a())] },
  limitar:   { label: 'Limitar entre', cat: 'Calcular', ins: [['a', 'número', 'num', '0'], ['min', 'mínimo', 'num', '0'], ['max', 'máximo', 'num', '100']], outs: [['Resultado', 'num']], opts: [], hacer: (E, x) => [() => Math.max(x.min(), Math.min(x.max(), x.a()))] },
  elegir:    { label: 'Elegir número', cat: 'Calcular', ins: [['c', 'condición', 'bool', false], ['a', 'si sí', 'num', '1'], ['b', 'si no', 'num', '0']], outs: [['Resultado', 'num']], opts: [], hacer: (E, x) => [() => x.c() ? x.a() : x.b()] },
  // --- comparar
  comparar:  { label: 'Comparar', cat: 'Comparar', ins: [['a', 'A', 'num', '0'], ['b', 'B', 'num', '50']], outs: [['Sí/No', 'bool']], opts: [['op', 'comparación', [['<', 'A < B'], ['<=', 'A ≤ B'], ['>', 'A > B'], ['>=', 'A ≥ B'], ['=', 'A = B'], ['!=', 'A ≠ B']], '<']],
    hacer: (E, x, p) => { const f = op(COMP, p.op, '<'), a = x.a, b = x.b; return [() => f(a(), b())]; } },
  iguales:   { label: '¿Textos iguales?', cat: 'Comparar', ins: [['a', 'A', 'text', ''], ['b', 'B', 'text', '']], outs: [['Sí/No', 'bool']], opts: [], help: 'No distingue mayúsculas.', hacer: (E, x) => [() => String(x.a()).toLowerCase() === String(x.b()).toLowerCase()] },
  mismo:     { label: '¿Es el mismo objeto?', cat: 'Comparar', ins: [['a', 'A', 'obj', 'self'], ['b', 'B', 'obj', 'jugador']], outs: [['Sí/No', 'bool']], opts: [], hacer: (E, x) => [() => { const a = x.a(); return !!a && a === x.b(); }] },
  de_clase:  { label: '¿Es de la clase?', cat: 'Comparar', ins: [['de', 'objeto', 'obj', 'self']], outs: [['Sí/No', 'bool']], opts: [['clase', 'clase', 'clase', '']], help: 'También dice que sí con las clases que nacen de ella.', hacer: (E, x, p) => [() => esDeClase(x.de()?.userData?.entity.clase, p.clase)] },
  y_o:       { label: 'Y / O', cat: 'Comparar', ins: [['a', 'A', 'bool', false], ['b', 'B', 'bool', false]], outs: [['Sí/No', 'bool']], opts: [['op', 'unir con', [['y', 'A y B'], ['o', 'A o B']], 'y']], hacer: (E, x, p) => [p.op === 'o' ? () => x.a() || x.b() : () => x.a() && x.b()] },
  no:        { label: 'No (al revés)', cat: 'Comparar', ins: [['a', 'valor', 'bool', false]], outs: [['Sí/No', 'bool']], opts: [], hacer: (E, x) => [() => !x.a()] },
  // --- texto y vectores
  unir:      { label: 'Unir textos', cat: 'Texto y vectores', ins: [['a', 'A', 'text', ''], ['b', 'B', 'text', '']], outs: [['Texto', 'text']], opts: [], hacer: (E, x) => [() => x.a() + x.b()] },
  vec_hacer: { label: 'Armar vector', cat: 'Texto y vectores', ins: [['x', 'X', 'num', '0'], ['y', 'Y', 'num', '0'], ['z', 'Z', 'num', '0']], outs: [['Vector', 'vec']], opts: [], hacer: (E, x) => { const r = v3(); return [() => r.set(x.x(), x.y(), x.z())]; } },
  vec_separar: { label: 'Separar vector', cat: 'Texto y vectores', ins: [['v', 'vector', 'vec', [0, 0, 0]]], outs: [['X', 'num'], ['Y', 'num'], ['Z', 'num'], ['Largo', 'num']], opts: [], hacer: (E, x) => [() => x.v().x, () => x.v().y, () => x.v().z, () => x.v().length()] },
  vec_mate:  { label: 'Calcular vectores', cat: 'Texto y vectores', ins: [['a', 'A', 'vec', [0, 0, 0]], ['b', 'B', 'vec', [0, 0, 0]], ['k', 'multiplicar por', 'num', '1']], outs: [['Vector', 'vec']], opts: [['op', 'operación', [['+', 'A + B'], ['-', 'A − B']], '+']], help: 'Suma o resta A y B, y multiplica el resultado.',
    hacer: (E, x, p) => { const r = v3(), s = p.op === '-' ? -1 : 1; return [() => { r.copy(x.a()).addScaledVector(x.b(), s); return r.multiplyScalar(x.k()); }]; } },
};
export const DATOS_CATS = ['Leer', 'Valores', 'Comparar', 'Calcular', 'Texto y vectores'];
