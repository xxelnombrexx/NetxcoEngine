// Reutilizar (v3.26): funciones propias, mensajes con datos y clases. Viven en el proyecto, no en una escena:
//   proj.funciones = [{ id, n, ins: [{ n, t, v }], outs: [{ n, t }], nodes, links, vars }]
//   proj.mensajes  = [{ id, n, datos: [{ n, t }] }]
//   proj.clases    = [{ id, n, padre, ajustes, d }]     d = objeto modelo completo
// Cada copia de una clase guarda sus datos completos (d.clase = id): al jugar no hay nada que resolver, y cuesta
// lo mismo que un objeto suelto. d.ajustes dice en qué se aparta de su clase; lo demás se actualiza con ella.
// Un proyecto que no usa nada de esto no guarda ninguna lista nueva.

import { ponerLogica } from './elementos.js';
import { ponerLogicaJugador } from './jugador.js';

let proj = null;
/** el proyecto abierto (lo llama main.js al abrir) */
export function enlazar(p) { proj = p || {}; }
export const funciones = () => proj?.funciones || [];
export const mensajes = () => proj?.mensajes || [];
export const clases = () => proj?.clases || [];
export const funcion = (id) => funciones().find(f => f.id === id) || null;
export const mensaje = (id) => mensajes().find(m => m.id === id) || null;
export const clase = (id) => id ? clases().find(c => c.id === id) || null : null;
const LISTAS = ['funciones', 'mensajes', 'clases'];
let seq = 0;
const nuevoId = (p) => p + Date.now().toString(36) + (seq++).toString(36);
const libre = (lista, n) => { let q = n, i = 2; while (lista.some(x => x.n.toLowerCase() === q.toLowerCase())) q = `${n} ${i++}`; return q; };
export const nombreLibre = (cual, n, menos = null) => libre((proj?.[cual] || []).filter(x => x !== menos), String(n || '').trim() || 'Sin nombre');

/** copia de lo que se reutiliza, para deshacer (null si el proyecto no usa nada) */
export function foto() { const o = {}; for (const k of LISTAS) if (proj?.[k]?.length) o[k] = proj[k]; return Object.keys(o).length ? o : null; }
export function reponer(o) { for (const k of LISTAS) if (o?.[k]) proj[k] = structuredClone(o[k]); else delete proj[k]; }

// ---------------- funciones y mensajes ----------------
export function crearFuncion(n = 'Función') {
  const f = { id: nuevoId('fn'), n: nombreLibre('funciones', n), ins: [], outs: [], vars: [], nodes: [
    { id: 'F_in', k: 'cuando', t: 'fn_entrada', x: 20, y: 40, p: {}, fn: '' }, { id: 'F_out', k: 'hacer', t: 'fn_salida', x: 420, y: 40, p: {}, fn: '' }], links: [{ f: ['F_in', '▶'], t: ['F_out', 'in'] }] };
  for (const n of f.nodes) n.fn = f.id; (proj.funciones ||= []).push(f); return f;
}
export function crearMensaje(n = 'mensaje') { const m = { id: nuevoId('ms'), n: nombreLibre('mensajes', n), datos: [] }; (proj.mensajes ||= []).push(m); return m; }
export function borrarDe(cual, id) { proj[cual] = proj[cual].filter(x => x.id !== id); if (!proj[cual].length) delete proj[cual]; }
/** ¿la función `a` termina llamando a `b`? (no se permite que una función se llame a sí misma) */
export function llama(a, b, visto = new Set()) {
  if (a === b) return true; if (visto.has(a)) return false; visto.add(a);
  return (funcion(a)?.nodes || []).some(n => n.k === 'fn' && llama(n.t, b, visto));
}
/** todos los grafos del proyecto: escenas guardadas, escena abierta, clases y funciones */
export function* grafos(app) {
  const abierta = app.playing ? app.playSceneId : app.sceneId;
  for (const g of app.objects?.values() || []) { const d = g.userData.entity; if (d?.logic) yield [d.logic, d.name, d]; }
  for (const s of app.scenes || []) if (s.id !== abierta) for (const d of s.entities || []) if (d.logic) yield [d.logic, `${d.name} (${s.name})`, d];
  for (const c of clases()) if (c.d.logic) yield [c.d.logic, `clase ${c.n}`, c.d];
  for (const f of funciones()) yield [f, `función ${f.n}`, f];
}
/** cambió el nombre de un dato: sus cables y lo escrito en los bloques lo siguen. lado: 'in' | 'out' | 'msj' */
export function renombrarDato(app, id, lado, viejo, nuevo) {
  for (const [G] of grafos(app)) {
    const deLlamada = new Set(G.nodes.filter(n => lado === 'msj' ? n.t === 'enviar' && n.p?.mensaje === id : n.k === 'fn' && n.t === id).map(n => n.id));
    const deOrigen = new Set(G.nodes.filter(n => lado === 'msj' ? n.t === 'recibe' && n.p?.value === id : G.id === id && n.t === (lado === 'in' ? 'fn_entrada' : 'fn_salida')).map(n => n.id));
    const pon = (n) => { if (n.p && 'd:' + viejo in n.p) { n.p['d:' + nuevo] = n.p['d:' + viejo]; delete n.p['d:' + viejo]; } };
    for (const n of G.nodes) if (lado === 'out' ? deOrigen.has(n.id) : deLlamada.has(n.id)) pon(n);
    for (const l of G.links) {
      if (l.t[1] === 'd:' + viejo && (lado === 'out' ? deOrigen : deLlamada).has(l.t[0])) l.t[1] = 'd:' + nuevo;
      if (l.f[1] === viejo && (lado === 'out' ? deLlamada : deOrigen).has(l.f[0])) l.f[1] = nuevo;
    }
  }
}
/** lo que un objeto necesita para funcionar en otro proyecto: funciones (con las que ellas llaman), mensajes y su clase */
export function dependencias(G, cl = null) {
  const cs = linaje(cl), fs = new Map(), ms = new Map(), ver = (g) => { for (const n of g?.nodes || []) {
    if (n.k === 'fn' && !fs.has(n.t) && funcion(n.t)) { const f = funcion(n.t); fs.set(n.t, f); ver(f); }
    const m = mensaje(n.t === 'enviar' ? n.p?.mensaje : n.t === 'recibe' ? n.p?.value : null); if (m) ms.set(m.id, m);
  } }; ver(G); for (const c of cs) ver(c.d.logic);
  return fs.size || ms.size || cs.length ? structuredClone({ funciones: [...fs.values()], mensajes: [...ms.values()], clases: cs }) : null;
}
/** agrega al proyecto lo que falte; devuelve las clases nuevas */
export function traer(dep) {
  const nuevas = [];
  for (const k of LISTAS) for (const x of dep?.[k] || []) if (!(proj[k] || []).some(y => y.id === x.id)) { const y = { ...structuredClone(x), n: nombreLibre(k, x.n) }; (proj[k] ||= []).push(y); if (k === 'clases') nuevas.push(y); }
  return nuevas;
}

// ---------------- clases ----------------
/** lo que es de cada copia y nunca viene de la clase */
const PROPIO = new Set(['id', 'name', 'pos', 'rot', 'parent', 'geo', 'clase', 'ajustes', 'editorHidden', 'locked', 'baseY']);
const esObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
/** la posición de un bloque en el lienzo no cuenta como diferencia */
const firma = (v, nodo) => v === undefined ? '' : JSON.stringify(nodo ? { ...v, x: 0, y: 0 } : v);
const claveCable = (l) => l.f.join('\n') + '\n' + l.t.join('\n');
/** partes de un objeto: ruta → valor. Los grupos (enemy, npc, luz…) van campo por campo, y la lógica bloque por bloque */
function partes(d) {
  const m = new Map();
  for (const k in d) {
    if (PROPIO.has(k)) continue; const v = d[k];
    if (k === 'logic' && v) {
      for (const n of v.nodes || []) m.set('logic/n/' + n.id, n);
      for (const l of v.links || []) m.set('logic/l/' + claveCable(l), l);
      for (const q of v.vars || []) m.set('logic/v/' + q.n, q);
      for (const x in v) if (!['nodes', 'links', 'vars'].includes(x)) m.set('logic/x/' + x, v[x]);
    } else if (esObj(v)) { m.set(k + '/', true); for (const q in v) m.set(k + '/' + q, v[q]); }
    else m.set(k, v ?? null);
  }
  return m;
}
/** la lógica original del motor puede estar a la vista (sembrada) en uno y no en el otro: es la misma, así que no cuenta */
function parejo(d, otro) {
  if (d.logic?.propia === otro.logic?.propia && d.logic?.jugador === otro.logic?.jugador || !(otro.logic?.propia || otro.logic?.jugador)) return d;
  const c = { ...d, logic: structuredClone(d.logic) }; if (d.type === 'spawn') ponerLogicaJugador(c); else ponerLogica(c); return c;
}
/** rutas en que `d` se aparta del modelo `base` */
export function diferencias(d, base) {
  [d, base] = [parejo(d, base), parejo(base, d)];
  const a = partes(d), b = partes(base), out = [];
  for (const k of new Set([...a.keys(), ...b.keys()])) {
    const x = a.get(k), y = b.get(k); if (x === y || (x ?? null) === null && (y ?? null) === null) continue;
    if (firma(x, k.startsWith('logic/n/')) !== firma(y, k.startsWith('logic/n/'))) out.push(k);
  }
  return out;
}
/** deja `d` igual al modelo, salvo lo suyo y las rutas de `ajustes`. Devuelve si algo cambió */
export function mezclar(d, base, ajustes = []) {
  if (ajustes.some(k => k.startsWith('logic/'))) base = parejo(base, d);
  const sobra = new Set(ajustes); if (!diferencias(d, base).some(k => !sobra.has(k))) { if (sobra.size) d.ajustes = [...sobra]; else delete d.ajustes; return false; }   // ya está como debe
  const mio = partes(d), res = partes(base), antes = JSON.stringify(d), sigue = new Set(ajustes);
  for (const k of sigue) { if (mio.has(k)) res.set(k, mio.get(k)); else res.delete(k); }
  const o = {}, G = { nodes: [], links: [], vars: [] }; let hayG = 'logic' in base && !!base.logic || !!d.logic && [...sigue].some(k => k.startsWith('logic/')), extraG = {};
  for (const [k, v0] of res) {
    const v = v0 && typeof v0 === 'object' ? structuredClone(v0) : v0, i = k.indexOf('/');
    if (k.startsWith('logic/')) { const q = k[6], r = k.slice(8); if (q === 'n') G.nodes.push(v); else if (q === 'l') G.links.push(v); else if (q === 'v') G.vars.push(v); else extraG[r] = v; }
    else if (i < 0) o[k] = v; else if (i === k.length - 1) o[k.slice(0, i)] ||= {}; else (o[k.slice(0, i)] ||= {})[k.slice(i + 1)] = v;
  }
  if (hayG) {
    const ids = new Set(G.nodes.map(n => n.id)); G.links = G.links.filter(l => ids.has(l.f[0]) && ids.has(l.t[0]));   // sin cables sueltos
    o.logic = { nodes: G.nodes, links: G.links, ...(G.vars.length || base.logic?.vars ? { vars: G.vars } : {}), ...extraG };
  }
  for (const k in d) if (!PROPIO.has(k) && !(k in o)) delete d[k];
  for (const k in o) if (k === 'logic' && d.logic) { for (const q in d.logic) if (!(q in o.logic)) delete d.logic[q]; Object.assign(d.logic, o.logic); } else d[k] = o[k];
  if (sigue.size) d.ajustes = [...sigue]; else delete d.ajustes;
  return JSON.stringify(d) !== antes;
}
/** anota en una copia (o en una clase hija) en qué se aparta de su modelo */
export function anotar(d) { const c = clase(d.clase); if (!c) return; const a = diferencias(d, c.d); if (a.length) d.ajustes = a; else delete d.ajustes; }
const anotarHija = (c) => { const m = clase(c.padre); if (!m) return; const a = diferencias(c.d, m.d); if (a.length) c.ajustes = a; else delete c.ajustes; };

/** la clase y las que ella parte: [Jefe, Zombi, …] */
export function linaje(id) { const out = []; let c = clase(id); while (c && !out.includes(c)) { out.push(c); c = clase(c.padre); } return out; }
export const hijas = (id) => clases().filter(c => c.padre === id);
/** ¿la clase `id` es `cual` (por id o por nombre) o nace de ella? */
export function esDeClase(id, cual) { const q = String(cual || '').toLowerCase(); return linaje(id).some(c => c.id === cual || c.n.toLowerCase() === q); }

/** el objeto como modelo, sin lo que es de cada copia */
function modelo(d) { const m = structuredClone(d); for (const k of PROPIO) delete m[k]; m.id = 'modelo'; m.name = d.name; m.pos = [0, 0, 0]; m.rot = [0, 0, 0]; return m; }
export function crearClase(d, n, padre = null) {
  const c = { id: nuevoId('cl'), n: nombreLibre('clases', n), d: modelo(d) }; if (typeof d.baseY === 'number') c.alto = +(d.pos[1] - d.baseY).toFixed(3);
  if (padre) { c.padre = padre; c.alto ??= clase(padre)?.alto; } (proj.clases ||= []).push(c); anotarHija(c); return c;
}
/** una copia nueva de la clase, lista para agregar a la escena */
export function copiaDe(c, id) { const d = structuredClone(c.d); d.id = id; d.name = c.n; d.clase = c.id; return d; }

/** todas las copias de estas clases que hay en el proyecto: [datos, objeto 3D o null] */
export function* copias(app, ids = null) {
  for (const g of app.objects?.values() || []) { const d = g.userData.entity; if (d?.clase && (!ids || ids.has(d.clase))) yield [d, g]; }
  for (const s of app.scenes || []) if (s.id !== app.sceneId) for (const d of s.entities || []) if (d.clase && (!ids || ids.has(d.clase))) yield [d, null];
}
/** cambia el modelo de una clase con `cambia(modelo)` y lleva el cambio a sus hijas y a todas las copias. Devuelve los objetos de la escena abierta que cambiaron */
export function cambiarClase(app, id, cambia) {
  const c = clase(id); if (!c) return [];
  const ids = new Set([id]), orden = [c]; for (let i = 0; i < orden.length; i++) for (const h of hijas(orden[i].id)) if (!ids.has(h.id)) { ids.add(h.id); orden.push(h); }
  for (const h of orden) anotarHija(h);
  const lista = [...copias(app, ids)]; for (const [d, g] of lista) if (g) anotar(d);   // las de otras escenas quedaron anotadas al guardarlas
  cambia(c.d); anotarHija(c);
  for (const h of orden) if (h !== c) { mezclar(h.d, clase(h.padre).d, h.ajustes); anotarHija(h); }
  const tocados = [];
  for (const [d, g] of lista) { if (mezclar(d, clase(d.clase).d, d.ajustes) && g) tocados.push(d.id); anotar(d); }
  return tocados;
}
/** lleva a la clase los valores de estas rutas tal como están en la copia (null = todos sus ajustes) */
export function subirAClase(app, d, rutas = null) {
  const c = clase(d.clase); if (!c) return [];
  const R = rutas || diferencias(d, c.d); if (!R.length) return [];
  // primero el modelo recibe lo de la copia; el resto del modelo queda como estaba
  const nuevo = structuredClone(c.d); mezclar(nuevo, c.d, []); const src = { ...structuredClone(d) };
  return cambiarClase(app, c.id, (m) => { const t = { ...src, id: m.id, name: m.name, pos: m.pos, rot: m.rot }; delete t.clase; delete t.ajustes; delete t.parent; mezclar(t, nuevo, R); delete t.ajustes; for (const k in m) delete m[k]; Object.assign(m, t); });
}
/** quita ajustes de una copia: vuelve a lo que dice su clase */
export function volverAClase(d, rutas = null) { const c = clase(d.clase); if (!c) return false; anotar(d); const q = new Set(rutas || d.ajustes || []); return mezclar(d, c.d, (d.ajustes || []).filter(k => !q.has(k))); }
/** al borrar una clase, sus copias quedan sueltas y sus hijas pasan a la clase de más arriba */
export function borrarClase(app, id) {
  const c = clase(id); if (!c) return;
  for (const [d] of copias(app, new Set([id]))) { delete d.clase; delete d.ajustes; }
  for (const h of hijas(id)) { if (c.padre) h.padre = c.padre; else { delete h.padre; delete h.ajustes; } }
  const H = hijas(c.padre).filter(h => h !== c); borrarDe('clases', id); if (c.padre) for (const h of H) anotarHija(h);
}
/** después de deshacer: las copias de las otras escenas vuelven a calzar con sus clases */
export function sincronizar(app) { for (const s of app.scenes || []) if (s.id !== app.sceneId) for (const d of s.entities || []) { const c = clase(d.clase); if (c) mezclar(d, c.d, d.ajustes); } }

const GRUPO = { enemy: 'Enemigo', npc: 'NPC', player: 'Jugador', light: 'Luz', audio: 'Audio', physics: 'Física', particles: 'Partículas', sprite: 'Sprite', cam: 'Cámara', item: 'Objeto', pickup: 'Pickup', mission: 'Misión', vehicle: 'Vehículo', fsm: 'Estados', props: 'Propiedades', animator: 'Animación' };
const CAMPO = { hp: 'vida', speed: 'velocidad', damage: 'daño', range: 've a (m)', scl: 'Escala', color: 'Color', mats: 'Materiales', tag: 'Etiqueta', solid: 'Sólido', visible: 'Visible', texture: 'Textura', ropa: 'ropa', pantalon: 'pantalón', mesh: 'Forma', physics: 'Física', fsm: 'Estados', animator: 'Animación', particles: 'Partículas' };
/** una ruta en palabras, para el inspector */
export function decirRuta(k, d, etiqueta = (n) => n.t) {
  if (k.startsWith('logic/')) {
    const q = k[6], r = k.slice(8), n = q === 'n' && d.logic?.nodes?.find(x => x.id === r);
    return q === 'n' ? (n ? `Bloque «${etiqueta(n)}»` : 'Un bloque quitado') : q === 'v' ? `Variable «${r}»` : q === 'l' ? 'Cables' : 'Lógica';
  }
  const [a, b] = k.split('/'); return b === undefined ? CAMPO[a] || a : b === '' ? GRUPO[a] || a : `${GRUPO[a] || a} · ${CAMPO[b] || b}`;
}
