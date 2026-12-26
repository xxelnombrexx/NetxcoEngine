// Preparación de la lógica con cables (v3.22). Al pulsar Jugar, cada grafo se convierte UNA vez en
// funciones ya conectadas: mientras se juega no se buscan cables, ni se vuelven a leer textos,
// ni se crean objetos. (Antes, cada paso recorría la lista completa de cables y de bloques.)
import { EVENT_ACTIONS } from './events.js';
import { dataIns, outsOf } from './logic.js';
import { J_LEER } from './jugador.js';
import { EL_LEER } from './elementos.js';
import { S_DATOS } from './sucesos.js';
import { DATOS, conversion, valorDe, compilarCondicion } from './logicdata.js';

/** disparador → { salida: [tipo, función] } */
const LEER = { ...S_DATOS };
for (const [t, lee] of Object.entries({ ...J_LEER, ...EL_LEER })) LEER[t] = typeof lee === 'function' ? { 'Daño': ['num', lee] } : lee;
export const TOPE_PASOS = 4000;   // bloques por cuadro antes de cortar un círculo sin Esperar

/** prepara el grafo G del objeto g. Devuelve { nodos: Map id → bloque listo, vars } */
export function prepararGrafo(E, g, G) {
  const d = g.userData.entity;
  // variables propias del objeto: cada objeto tiene las suyas, aunque el grafo sea una copia
  const L = { def: Object.create(null), val: Object.create(null), dueno: g };
  for (const v of G.vars || []) if (v.n) { L.def[v.n] = v; L.val[v.n] = v.t === 'obj' ? E.refObjeto(v.v || '', g) : valorDe(v.t, v.v); }

  const nodos = new Map(), turno = new Map(), dato = new Map();
  for (const n of G.nodes) nodos.set(n.id, { n, id: n.id, veces: 0, ultimo: -99, sale: Object.create(null), correr: null });
  for (const l of G.links) {
    if (!nodos.has(l.f[0]) || !nodos.has(l.t[0])) continue;
    if (l.t[1] === 'in') { const k = l.f[0] + '\n' + l.f[1]; turno.has(k) ? turno.get(k).push(l.t[0]) : turno.set(k, [l.t[0]]); }
    else dato.set(l.t[0] + '\n' + l.t[1], l.f);
  }
  for (const c of nodos.values()) for (const o of outsOf(c.n)) c.sale[o] = (turno.get(c.id + '\n' + o) || []).map(id => nodos.get(id));
  const seguir = (lista) => { if (lista.length === 1) return lista[0].correr?.(); for (let i = 0; i < lista.length; i++) lista[i].correr?.(); };

  // ---------- valores ----------
  const listos = new Map();
  /** funciones de salida de un bloque DATO (se arman una vez y se comparten) */
  const salidas = (c) => {
    if (listos.has(c)) return listos.get(c);
    const D = DATOS[c.n.t], out = Object.create(null); listos.set(c, out);
    if (!D) return out;
    const x = Object.create(null);
    for (const [k, , t, dv] of D.ins) x[k] = entrada(c.n, k, t, c.n.p?.[k] ?? dv);
    const fs = D.hacer(E, x, c.n.p || {}, g, L);
    D.outs.forEach(([nombre], i) => { const f = fs[i]; out[nombre] = () => { E.lecturas++; c.veces++; c.ultimo = E.cuadro; return f(); }; });
    return out;
  };
  /** función que entrega el valor de una entrada: lo que llega por el cable, o lo escrito en el bloque */
  const entrada = (n, k, tipo, escrito) => {
    const f = dato.get(n.id + '\n' + k), c = f && nodos.get(f[0]);
    if (c?.n.k === 'dato') {
      const def = DATOS[c.n.t]?.outs.find(o => o[0] === f[1]), get = salidas(c)[f[1]];
      const de = def?.[1] === 'var' ? E.tipoVar(c.n.p?.nombre, L) : def?.[1];
      const conv = get && conversion(de, tipo);
      if (conv) return de === tipo ? get : () => conv(get());
      E.avisar(`"${d.name}": un cable de datos no calza con la entrada "${k}"`);
    }
    if (c?.n.k === 'cuando' && LEER[c.n.t]?.[f[1]]) {   // dato que trae el propio disparador (cuánto daño, a quién…)
      const [de, lee] = LEER[c.n.t][f[1]], P = E.ctx.play, conv = conversion(de, tipo);
      if (conv) return tipo === de ? () => lee(P, g) : () => conv(lee(P, g));
    }
    if (tipo === 'obj') { const o = E.refObjeto(escrito, g); return () => o; }
    if (typeof escrito === 'string' && escrito.includes('{')) return tipo === 'text' ? () => E.text(escrito, L) : () => valorDe(tipo, E.text(escrito, L));
    const v = valorDe(tipo, escrito); return () => v;
  };
  const conCable = (n, k) => dato.has(n.id + '\n' + k);
  const condicion = (n, k) => {
    if (conCable(n, k)) return entrada(n, k, 'bool', false);
    const c = compilarCondicion(n.p?.[k], (nombre) => E.lectorNum(nombre, L));
    if (c.error) E.avisar(`"${d.name}": ${c.error}. La condición se toma como "No".`);
    return c.f;
  };

  // ---------- bloques con turno ----------
  const accion = (c) => {
    const n = c.n, A = EVENT_ACTIONS[n.t], p0 = n.p || {}, sigue = c.sale['▶'];
    if (!A) return () => seguir(sigue);
    if (n.t === 'esperar') { const seg = entrada(n, 'seg', 'num', p0.seg); return () => E.esperar(seg(), () => seguir(sigue)); }
    if (n.t === 'variable') {
      if (!p0.nombre) return () => seguir(sigue);
      const tipo = E.tipoVar(p0.nombre, L), pone = E.escritorVar(p0.nombre, L, p0.op || '=');
      // sin cable, el valor escrito también puede ser el nombre de otra variable de número
      const txt = String(p0.valor ?? '').trim();
      const val = tipo === 'num' && !conCable(n, 'valor') && txt && !txt.includes('{') && isNaN(parseFloat(txt)) ? E.lectorNum(txt, L) : entrada(n, 'valor', tipo, p0.valor);
      return () => { pone(val()); seguir(sigue); };
    }
    // las demás acciones reciben sus valores en un solo objeto, que se reutiliza
    const p = { ...p0 }, vivos = [], T = new Map(dataIns(n).map(([k, , t]) => [k, t]));
    for (const k of A.params || []) {
      const v = p0[k];
      if (conCable(n, k) && T.has(k)) vivos.push([k, entrada(n, k, T.get(k), v)]);
      else if (typeof v === 'string' && v.includes('{')) vivos.push([k, () => E.text(v, L)]);
    }
    if (conCable(n, 'vec')) { const f = entrada(n, 'vec', 'vec', null); vivos.push(['x', () => f().x], ['y', () => f().y], ['z', () => f().z]); }
    const uno = A.target && conCable(n, 'target') ? entrada(n, 'target', 'obj', null) : null, lista = uno ? [null] : null;
    const donde = n.target || 'self', propio = [E.quien(g)];
    return () => {
      for (let i = 0; i < vivos.length; i++) p[vivos[i][0]] = vivos[i][1]();
      if (lista) lista[0] = uno();
      if (E.hacer(g, n.t, p, lista || (!A.target ? null : donde === 'self' ? propio : E.resolve(donde, g))) === false) return;   // p. ej. mochila llena
      seguir(sigue);
    };
  };
  const flujo = (c) => {
    const n = c.n, p = n.p || {}, S = c.sale;
    switch (n.t) {
      case 'si': { const f = condicion(n, 'cond'), si = S['Sí'], no = S['No']; return () => seguir(f() ? si : no); }
      case 'esperar': { const seg = entrada(n, 'seg', 'num', p.seg), luego = () => seguir(S['▶']); return () => E.esperar(seg(), luego); }
      case 'una_vez': return () => { if (c.paso) return; c.paso = true; seguir(S['▶']); };
      case 'azar': { const con = ['A', 'B', 'C'].filter(o => S[o].length); return () => { if (con.length) seguir(S[con[Math.floor(Math.random() * con.length)]]); }; }
      case 'repetir': {
        const veces = entrada(n, 'veces', 'num', p.veces), cada = entrada(n, 'cada', 'num', p.cada), una = S['Cada vez'], fin = S['Al terminar'];
        return () => {
          const N = Math.max(0, Math.min(100000, Math.trunc(veces()) || 0)), s = Math.max(0, cada() || 0);
          if (s <= 0) { for (let i = 0; i < Math.min(N || 1, 1000); i++) seguir(una); seguir(fin); return; }
          let i = 0; const paso = () => { if (N && i >= N) return seguir(fin); i++; seguir(una); E.esperar(s, paso); };
          paso();
        };
      }
    }
    return () => {};
  };
  for (const c of nodos.values()) {
    if (c.n.k === 'dato') continue;
    const f = c.n.k === 'hacer' ? accion(c) : c.n.k === 'flujo' ? flujo(c) : () => seguir(c.sale['▶']);
    c.correr = () => {
      if (++E.steps > TOPE_PASOS || E.hondura > 1200) return E.demasiados();   // el segundo tope evita que un círculo agote la pila
      c.veces++; c.ultimo = E.cuadro; E.hondura++; f(); E.hondura--;
    };
  }
  /** condición de un disparador (texto escrito o cable de sí/no) */
  const condDe = (n) => condicion(n, 'value');
  return { nodos, L, condDe };
}
