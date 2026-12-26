// Preparación de la lógica con cables (v3.22). Al pulsar Jugar, cada grafo se convierte UNA vez en
// funciones ya conectadas: mientras se juega no se buscan cables, ni se vuelven a leer textos,
// ni se crean objetos. (Antes, cada paso recorría la lista completa de cables y de bloques.)
import { EVENT_ACTIONS } from './events.js';
import { dataIns, outsOf } from './logic.js';
import { J_LEER } from './jugador.js';
import { EL_LEER } from './elementos.js';
import { S_DATOS } from './sucesos.js';
import { funcion, mensaje } from './reutilizar.js';
import * as THREE from 'three';
import { DATOS, conversion, valorDe, compilarCondicion } from './logicdata.js';

/** disparador → { salida: [tipo, función] } */
const LEER = { ...S_DATOS };
for (const [t, lee] of Object.entries({ ...J_LEER, ...EL_LEER })) LEER[t] = typeof lee === 'function' ? { 'Daño': ['num', lee] } : lee;
export const TOPE_PASOS = 4000;   // bloques por cuadro antes de cortar un círculo sin Esperar

/** casillero donde queda un dato mientras corre una cadena de bloques: lo que recibe o entrega una función,
 *  una variable suya, o lo que trajo un disparador. Los vectores se copian (quien los calcula reutiliza el suyo) */
const casilla = (tipo, lee = null) => ({ lee, fija: false, v: tipo === 'vec' ? new THREE.Vector3() : valorDe(tipo, null) });
const poner = (s, v) => { if (s.v?.isVector3) s.v.copy(v); else s.v = v; };
const copia = (v) => v?.isVector3 ? v.clone() : v;
const igual = (a, b) => a === b || !!a?.isVector3 && a.equals(b);

/** prepara el grafo G del objeto g. Devuelve { nodos: Map id → bloque listo, L: sus variables, condDe }.
 *  Con `dentro` prepara el cuerpo de una función para un bloque que la llama: { L, casillas, en, sale, sigue, pila } */
export function prepararGrafo(E, g, G, dentro = null) {
  const d = g.userData.entity;
  // variables propias del objeto: cada objeto tiene las suyas, aunque el grafo sea una copia. Las de una función
  // empiezan de nuevo en cada llamada, y desde ella también se ven las del objeto (sube)
  const L = { def: Object.create(null), val: Object.create(null), dueno: g, sube: dentro?.L || null };
  /** datos que hay que conservar mientras una cadena espera */
  const casillas = dentro?.casillas || [];
  for (const v of G.vars || []) if (v.n) { L.def[v.n] = v; L.val[v.n] = v.t === 'obj' ? E.refObjeto(v.v || '', g) : valorDe(v.t, v.v); }

  const nodos = new Map(), turno = new Map(), dato = new Map(), suyas = new Map();
  for (const n of G.nodes) nodos.set(n.id, { n, id: n.id, veces: 0, ultimo: -99, sale: Object.create(null), correr: null });
  const vista = dentro ? E.vistaDe(G) : null;   // lo que ilumina el editor al mirar una función: suma todas sus llamadas
  for (const l of G.links) {
    if (!nodos.has(l.f[0]) || !nodos.has(l.t[0])) continue;
    if (l.t[1] === 'in') { const k = l.f[0] + '\n' + l.f[1]; turno.has(k) ? turno.get(k).push(l.t[0]) : turno.set(k, [l.t[0]]); }
    else dato.set(l.t[0] + '\n' + l.t[1], l.f);
  }
  for (const c of nodos.values()) for (const o of outsOf(c.n)) c.sale[o] = (turno.get(c.id + '\n' + o) || []).map(id => nodos.get(id));
  /** espera y sigue, con los datos tal como estaban al empezar a esperar (otro golpe o mensaje no los cambia) */
  const pausa = (seg, luego) => {
    if (!casillas.length) return E.esperar(seg, luego);
    const tenia = casillas.map(s => copia(s.lee && !s.fija ? s.lee() : s.v));
    E.esperar(seg, () => {
      const habia = casillas.map(s => [s.fija, copia(s.v)]);
      casillas.forEach((s, i) => { poner(s, tenia[i]); s.fija = true; });
      try { luego(); } finally { casillas.forEach((s, i) => { if (s.lee || igual(s.v, tenia[i])) { s.fija = habia[i][0]; poner(s, habia[i][1]); } }); }
    });
  };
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
  /** casilla de la salida de datos `k` de un bloque con turno: [tipo, casilla], o undefined si no tiene esa salida */
  const casillaDe = (c, k) => {
    const id = c.id + '\n' + k; if (suyas.has(id)) return suyas.get(id);
    const { n } = c, P = E.ctx.play; let r;
    if (n.t === 'fn_entrada') return dentro?.en[k];
    if (n.k === 'fn') { const o = funcion(n.t)?.outs.find(q => q.n === k); if (o) r = [o.t, casilla(o.t)]; }
    else if (n.t === 'recibe') {
      const m = mensaje(n.p?.value), t = k === 'Quién' ? 'obj' : m?.datos.find(q => q.n === k)?.t;
      if (t) { const nada = valorDe(t, null); r = [t, casilla(t, () => { const x = g.userData.recado?.[m.id]; return (k === 'Quién' ? x?.de : x?.v[k]) ?? nada; })]; }
    } else if (n.k === 'cuando' && LEER[n.t]?.[k]) { const [t, lee] = LEER[n.t][k]; r = [t, casilla(t, () => lee(P, g))]; }
    if (r) { suyas.set(id, r); casillas.push(r[1]); (c.trae ||= []).push(r[1]); }
    return r;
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
    const s = c && c.n.k !== 'dato' && casillaDe(c, f[1]);   // dato que trae un disparador (cuánto daño, a quién…), una función o un mensaje
    if (s) {
      const [de, q] = s, conv = conversion(de, tipo);
      if (conv) { const lee = q.lee ? () => q.fija ? q.v : q.lee() : () => q.v; return tipo === de ? lee : () => conv(lee()); }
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
    if (n.t === 'fn_salida') {
      if (!dentro) return () => {};
      const pone = dentro.f.outs.map(o => [dentro.sale[o.n], entrada(n, 'd:' + o.n, o.t, p0['d:' + o.n])]);
      return () => { for (let i = 0; i < pone.length; i++) if (pone[i][0]) poner(pone[i][0], pone[i][1]()); dentro.sigue(); };
    }
    if (!A) return () => seguir(sigue);
    if (n.t === 'enviar') return enviar(c);
    if (n.t === 'esperar') { const seg = entrada(n, 'seg', 'num', p0.seg); return () => pausa(seg(), () => seguir(sigue)); }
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
    if (conCable(n, 'vec')) { p.vec = true; const f = entrada(n, 'vec', 'vec', null); vivos.push(['x', () => f().x], ['y', () => f().y], ['z', () => f().z]); }
    const uno = A.target && conCable(n, 'target') ? entrada(n, 'target', 'obj', null) : null, lista = uno ? [null] : null;
    const donde = n.target || 'self', propio = [E.quien(g)];
    return () => {
      for (let i = 0; i < vivos.length; i++) p[vivos[i][0]] = vivos[i][1]();
      if (lista) lista[0] = uno();
      if (E.hacer(g, n.t, p, lista || (!A.target ? null : donde === 'self' ? propio : E.resolve(donde, g))) === false) return;   // p. ej. mochila llena
      seguir(sigue);
    };
  };
  /** mensaje con datos: cada objeto que lo espera lo recibe al momento, con quién lo envió */
  const enviar = (c) => {
    const n = c.n, p0 = n.p || {}, sigue = c.sale['▶'], m = mensaje(p0.mensaje);
    if (!m) { E.avisar(`"${d.name}": un bloque "Enviar un mensaje" no dice cuál`); return () => seguir(sigue); }
    const datos = m.datos.map(q => [q.n, q.t, entrada(n, 'd:' + q.n, q.t, p0['d:' + q.n])]);
    const uno = conCable(n, 'target') ? entrada(n, 'target', 'obj', null) : null, lista = [null], nuevo = () => ({ de: null, v: Object.fromEntries(m.datos.map(q => [q.n, valorDe(q.t, null)])) }), mio = nuevo();
    let ocupado = false;
    return () => {
      const r = ocupado ? nuevo() : mio, antes = ocupado; ocupado = true;   // si la respuesta vuelve a pasar por aquí, no pisa los datos
      r.de = E.quien(g);
      for (const [k, t, f] of datos) { const v = f(); if (t === 'vec') r.v[k].copy(v); else r.v[k] = v; }
      if (uno) lista[0] = uno();
      E.recado(m.id, r, uno ? lista : E.resolve(n.target || 'self', g));
      ocupado = antes; seguir(sigue);
    };
  };
  /** bloque que llama a una función: su cuerpo se prepara aparte para cada llamada, así dos no se mezclan */
  const llamada = (c) => {
    const n = c.n, f = funcion(n.t), sigue = c.sale['▶'], pila = dentro?.pila || [];
    if (!f) { E.avisar(`"${d.name}": un bloque llama a una función que ya no existe`); return () => seguir(sigue); }
    if (pila.includes(f.id) || pila.length > 12) { E.avisar(`La función "${f.n}" se llama a sí misma: esa llamada no hace nada`); return () => seguir(sigue); }
    const en = Object.create(null), sale = Object.create(null), pide = [];
    for (const q of f.ins) { const s = casilla(q.t); en[q.n] = [q.t, s]; casillas.push(s); pide.push([s, entrada(n, 'd:' + q.n, q.t, n.p?.['d:' + q.n] ?? q.v)]); }
    for (const q of f.outs) { const s = casillaDe(c, q.n); if (s) sale[q.n] = s[1]; }
    const pr = prepararGrafo(E, g, f, { f, L, casillas, en, sale, sigue: () => seguir(sigue), pila: [...pila, f.id] });
    for (const [id, x] of pr.nodos) nodos.set(x.id = c.id + '/' + id, x);
    const entra = [...pr.nodos.values()].find(x => x.n.t === 'fn_entrada'), propias = (f.vars || []).filter(v => v.n);
    for (const v of propias) casillas.push({ lee: null, fija: false, get v() { return pr.L.val[v.n]; }, set v(x) { pr.L.val[v.n] = x; } });
    return () => {
      for (let i = 0; i < pide.length; i++) poner(pide[i][0], pide[i][1]());
      for (const v of propias) { const x = v.t === 'obj' ? E.refObjeto(v.v || '', g) : v.t === 'vec' ? v.v || [0, 0, 0] : valorDe(v.t, v.v); if (v.t === 'vec') pr.L.val[v.n].fromArray(x); else pr.L.val[v.n] = x; }
      entra?.correr();
    };
  };
  const flujo = (c) => {
    const n = c.n, p = n.p || {}, S = c.sale;
    switch (n.t) {
      case 'si': { const f = condicion(n, 'cond'), si = S['Sí'], no = S['No']; return () => seguir(f() ? si : no); }
      case 'esperar': { const seg = entrada(n, 'seg', 'num', p.seg), luego = () => seguir(S['▶']); return () => pausa(seg(), luego); }
      case 'una_vez': return () => { if (c.paso) return; c.paso = true; seguir(S['▶']); };
      case 'azar': { const con = ['A', 'B', 'C'].filter(o => S[o].length); return () => { if (con.length) seguir(S[con[Math.floor(Math.random() * con.length)]]); }; }
      case 'repetir': {
        const veces = entrada(n, 'veces', 'num', p.veces), cada = entrada(n, 'cada', 'num', p.cada), una = S['Cada vez'], fin = S['Al terminar'];
        return () => {
          const N = Math.max(0, Math.min(100000, Math.trunc(veces()) || 0)), s = Math.max(0, cada() || 0);
          if (s <= 0) { for (let i = 0; i < Math.min(N || 1, 1000); i++) seguir(una); seguir(fin); return; }
          let i = 0; const paso = () => { if (N && i >= N) return seguir(fin); i++; seguir(una); pausa(s, paso); };
          paso();
        };
      }
    }
    return () => {};
  };
  /** un disparador: si llega en medio de una cadena que retomó datos guardados, sus datos son los de ahora */
  const dispara = (c) => {
    const sigue = c.sale['▶'];
    return () => {
      const T = c.trae; let fijas = null;
      if (T) for (let i = 0; i < T.length; i++) if (T[i].fija) { (fijas ||= []).push(T[i]); T[i].fija = false; }
      seguir(sigue);
      if (fijas) for (const s of fijas) s.fija = true;
    };
  };
  for (const c of [...nodos.values()]) {
    if (c.n.k === 'dato') continue;
    const f = c.n.k === 'hacer' ? accion(c) : c.n.k === 'fn' ? llamada(c) : c.n.k === 'flujo' ? flujo(c) : dispara(c), ve = vista?.get(c.id);
    if (ve) { c.correr = () => { if (++E.steps > TOPE_PASOS || E.hondura > 1200) return E.demasiados(); c.veces++; ve.veces++; ve.ultimo = E.cuadro; E.hondura++; f(); E.hondura--; }; continue; }
    c.correr = () => {
      if (++E.steps > TOPE_PASOS || E.hondura > 1200) return E.demasiados();   // el segundo tope evita que un círculo agote la pila
      c.veces++; c.ultimo = E.cuadro; E.hondura++; f(); E.hondura--;
    };
  }
  /** condición de un disparador (texto escrito o cable de sí/no) */
  const condDe = (n) => condicion(n, 'value');
  return { nodos, L, condDe };
}
