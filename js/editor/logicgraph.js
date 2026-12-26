// Editor de lógica con cables (v3.7, espacio Lógica). Bloques CUANDO / FLUJO / HACER unidos arrastrando
// con el dedo o el ratón desde una salida (●, derecha) hasta la entrada (●, izquierda) de otro bloque.
// Soltar un cable en el vacío abre el menú para crear ahí el bloque siguiente, ya unido.
import { h } from './dom.js';
import { EVENT_TRIGGERS, EVENT_ACTIONS } from '../core/events.js';
import { COMO, RUTA_MODOS, S_QUIEN } from '../core/sucesos.js';
import { TRIGGER_GROUPS, FLOW, ACTION_GROUPS, KIND_COLOR, DATOS, labelOf, outsOf, hasIn, paramsOf, addNode, escritos, emptyLogic, dataIns, dataOuts, circulo } from '../core/logic.js';
import { TIPOS, DATOS_CATS, LECTURAS, conversion, declaradas, leerCondicion, nombresUsados, valorDe } from '../core/logicdata.js';
import { J_ACCIONES, J_EVENTOS, J_EVENTO_CTRL, J_TOPES } from '../core/jugador.js';
import { ELEMENTOS, EL_ACCIONES, EL_EVENTO_CTRL, EL_EVENTOS, campo, duenoDe, ponerCampo } from '../core/elementos.js';
import { clase, clases, funciones, llama, mensajes } from '../core/reutilizar.js';
import { Estados, esEstado } from './estados.js';
import { CONTROLLER_DEFAULTS } from '../play/controller.js';
import { ITEMS } from '../game/items.js';

const KIND_TXT = { cuando: '⚡ CUANDO', flujo: 'FLUJO ·', hacer: '▶ HACER', dato: '● DATO ·', fn: 'ƒ FUNCIÓN ·' };
const OPS = [['=', '= poner'], ['+', '+ sumar'], ['-', '− restar'], ['*', '× multiplicar'], ['/', '÷ dividir'], ['azar', 'al azar (0 a valor)']];
const UI_ACC = ['mostrar', 'ocultar', 'alternar'];
const PART = ['rafaga', 'activar', 'desactivar'];

export class LogicGraph {
  constructor(app) {
    this.app = app; this.d = null; this.G = null; this.view = { x: 30, y: 30, z: 1 }; this.sel = null; this.est = new Estados(this);
    this.links = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); this.links.setAttribute('class', 'ne-links lgc-links');
    this.world = h('div', { class: 'ne-world' }); this.world.append(this.links);
    this.viewEl = h('div', { class: 'ne-view lgc-view' }, this.world);
    this.hint = h('div', { class: 'ne-hint hidden' });
    this.ghost = h('span', { class: 'lgc-ghost' });
    this.el = h('div', { class: 'ne-main lgc' }, this.viewEl, this.hint, this.ghost);
    this.bind();
  }
  // ---------------- cargar ----------------
  load(d) {
    this.d = d; this._con = null; this.G = d ? (d.logic ||= emptyLogic()) : null; this.sel = null; this.est.nuevo();
    this.render();
    requestAnimationFrame(() => { if (this.bloques().length) this.fit(); else { this.view = { x: 30, y: 30, z: 1 }; this.applyView(); } });
  }
  // ---------------- variables ----------------
  /** variables que se pueden usar aquí: propias del objeto, globales y las que ya nombra algún bloque */
  contexto() {
    if (this._con) return this._con;
    const ents = [...this.app.objects.values()].map(g => g.userData.entity), glob = declaradas(this.app), prop = this.G?.vars || [];
    const usados = nombresUsados([...ents, ...funciones().map(f => ({ logic: f }))], this.app.sceneUI, glob), tipos = new Map([...glob, ...prop].map(v => [v.n, v.t]));
    const conocidos = new Set([...usados, ...tipos.keys(), ...Object.keys(LECTURAS), 'dinero', ...Object.values(ITEMS).map(i => i.varName).filter(Boolean)]);
    return this._con = { tipos, conocidos, nombres: [...new Set([...prop.map(v => v.n), ...glob.map(v => v.n), ...usados])], tipo: (n) => tipos.get(n) || 'num' };
  }
  ins(n) { return dataIns(n, this.contexto().tipo); }
  outs(n) { return dataOuts(n, this.contexto().tipo); }
  cableDe(id, k) { return this.G.links.find(l => l.t[0] === id && l.t[1] === k); }
  /** aviso de una condición escrita: error (rojo) o variable que nadie cambia (amarillo) */
  revisar(str) {
    const c = leerCondicion(str); if (c.error) return { mal: true, txt: c.error };
    const x = c.nombres.filter(n => !this.contexto().conocidos.has(n) && !/^item_/.test(n));
    return x.length ? { txt: `Nada le da valor a «${x.join('», «')}»: vale 0` } : null;
  }
  changed(rerender = true) { this._con = null; this.app.changed(); if (rerender) this.render(); }
  // ---------------- dibujar ----------------
  render() {
    this.world.querySelectorAll('.ne-node').forEach(n => n.remove()); this.nodeEls = new Map();
    if (!this.G) { this.links.replaceChildren(); return; }
    this._con = null;
    this.G.links = this.G.links.filter(l => l.t[1] === 'in' || this.vale(l));   // cables de datos que dejaron de calzar
    if (this.app.objects.get(this.d.id)?.userData.entity === this.d && this.d.logic !== this.G) this.G = this.d.logic;
    this.hint.classList.toggle('hidden', !!this.bloques().length);
    this.hint.replaceChildren(h('b', {}, `"${this.d.name}" no tiene lógica todavía`), h('br'),
      'Pulsa ', h('b', {}, '＋ Cuando'), ' para elegir qué la dispara (entrar en una zona, una tecla, cada 2 segundos…). Después arrastra desde su ● hacia la derecha y suelta en el vacío para elegir qué pasa.');
    for (const n of this.G.nodes) { const el = this.nodeEl(n); this.world.append(el); this.nodeEls.set(n.id, el); }
    for (const b of this.est.bloques()) { const el = this.est.el(b); this.world.append(el); this.nodeEls.set(b.id, el); }
    this.applyView(); requestAnimationFrame(() => this.drawLinks());
  }
  /** todo lo que ocupa lugar en el lienzo: bloques y estados */
  bloques() { return this.G ? [...this.G.nodes, ...this.est.bloques()] : []; }
  nodeEl(n) {
    const ch = (re = false) => this.changed(re);
    const rows = [];
    // tipo del bloque (se puede cambiar sin rehacer los cables)
    if (n.t === 'fn_entrada' || n.t === 'fn_salida') rows.push(h('div', { class: 'lgc-help' }, n.t === 'fn_entrada' ? 'Aquí llegan los datos que recibe.' : 'Lo que entrega al que la usa. Después sigue por su cable.'));
    else if (n.k === 'fn') rows.push(h('div', { class: 'ne-row opt' }, h('button', { class: 'lgc-ini', onclick: () => this.app.ui.ws.logic.abrirFuncion(n.t) }, 'Abrir la función')));
    else if (n.k === 'cuando') rows.push(h('div', { class: 'ne-row opt' }, h('select', { class: 'lgc-type', 'aria-label': 'Disparador', onchange: (e) => { n.t = e.target.value; n.p = { once: n.p?.once }; for (const [k, , dv] of paramsOf(n)) if (dv !== '') n.p[k] = dv; ch(true); } },
      ...this.grupos(TRIGGER_GROUPS, n.t).map(([g, list]) => h('optgroup', { label: g }, ...list.map(t => h('option', { value: t, selected: n.t === t || null }, EVENT_TRIGGERS[t])))))));
    else if (n.k === 'hacer') rows.push(h('div', { class: 'ne-row opt' }, h('select', { class: 'lgc-type', 'aria-label': 'Acción', onchange: (e) => { n.t = e.target.value; n.p = {}; for (const [k, , dv] of paramsOf(n)) if (dv !== '') n.p[k] = dv; if (n.t === 'mensaje') n.p.texto = 'Hola'; if (EVENT_ACTIONS[n.t]?.target) n.target ||= 'self'; else delete n.target; ch(true); } },
      ...this.grupos(ACTION_GROUPS, n.t).map(([g, list]) => h('optgroup', { label: g }, ...list.map(t => h('option', { value: t, selected: n.t === t || null }, EVENT_ACTIONS[t].label)))))));
    else if (FLOW[n.t]?.help) rows.push(h('div', { class: 'lgc-help' }, FLOW[n.t].help));
    else if (n.k === 'dato' && DATOS[n.t]?.help) rows.push(h('div', { class: 'lgc-help' }, DATOS[n.t].help));
    if (n.k === 'hacer' && EVENT_ACTIONS[n.t]?.help) rows.push(h('div', { class: 'lgc-help' }, EVENT_ACTIONS[n.t].help));
    const DI = new Map(this.ins(n).map(([k, l, t]) => [k, t]));
    const enchufe = (k) => DI.has(k) ? h('i', { class: 'ne-sock lgc-sock lgc-din', 'data-io': 'din', 'data-node': n.id, 'data-name': k, title: TIPOS[DI.get(k)].label, style: `background:${TIPOS[DI.get(k)].color}` }) : null;
    const fila = (k, label, ctl) => { const c = DI.has(k) && this.cableDe(n.id, k); return h('div', { class: 'ne-row opt lgc-fila' + (c ? ' linked' : ''), 'data-k': k }, enchufe(k), h('span', { title: label }, label), c ? h('small', { class: 'lgc-llega' }, '● ' + TIPOS[DI.get(k)].label) : ctl); };
    // objetivo
    if (n.k === 'hacer' && EVENT_ACTIONS[n.t]?.target) rows.push(fila('target', 'sobre', this.targetInput(n)));
    if (DI.has('vec')) rows.push(fila('vec', 'vector', h('small', { class: 'lgc-llega' }, n.t === 'ir_a' ? 'un punto, por cable' : 'o escribe x, y, z')));
    // parámetros
    for (const [k, label] of paramsOf(n)) {
      rows.push(fila(k, label, this.paramInput(n, k)));
      if ((n.t === 'si' && k === 'cond' || n.k === 'cuando' && n.t === 'variable') && !this.cableDe(n.id, k)) { const a = this.revisar(n.p[k]); if (a) rows.push(h('div', { class: 'lgc-aviso' + (a.mal ? ' mal' : '') }, '⚠ ' + a.txt)); }
    }
    for (const [o, t] of this.outs(n)) rows.push(h('div', { class: 'ne-row out' }, h('span', {}, o), h('i', { class: 'ne-sock lgc-sock lgc-dout', 'data-io': 'dout', 'data-node': n.id, 'data-name': o, title: TIPOS[t].label, style: `background:${TIPOS[t].color}` })));
    if (n.k === 'cuando' && n.t !== 'fn_entrada') rows.push(h('div', { class: 'ne-row opt' }, h('label', { class: 'lgc-chk' }, h('input', { type: 'checkbox', checked: n.p?.once || null, onchange: (e) => { n.p.once = e.target.checked; ch(false); } }), 'solo la primera vez')));
    // salidas
    for (const o of outsOf(n)) rows.push(h('div', { class: 'ne-row out' }, h('span', {}, o === '▶' ? 'luego' : o), h('i', { class: 'ne-sock lgc-sock', 'data-io': 'out', 'data-node': n.id, 'data-name': o })));
    const head = h('div', { class: 'ne-head', style: `background:${KIND_COLOR[n.k]}` },
      hasIn(n) ? h('i', { class: 'ne-sock lgc-sock lgc-in', 'data-io': 'in', 'data-node': n.id, 'data-name': 'in' }) : null,
      h('small', {}, KIND_TXT[n.k]), ' ', n.k === 'flujo' ? `${FLOW[n.t]?.icon || ''} ${labelOf(n)}` : n.k === 'dato' || n.k === 'fn' || n.t === 'fn_entrada' || n.t === 'fn_salida' ? labelOf(n) : '', h('em', { class: 'lgc-n' }));
    return h('div', { class: 'ne-node lgc-node lgc-' + n.k + (n.id === this.sel ? ' sel' : ''), 'data-id': n.id, style: `left:${n.x}px;top:${n.y}px` }, head, ...rows);
  }
  esSpawn() { return this.d?.type === 'spawn'; }
  /** menús: los controles del jugador solo aparecen en el Spawn (o si el bloque ya es de esos) */
  grupos(G, actual) {
    const spawn = this.esSpawn(), tipo = this.d?.type;
    const cabe = (t) => t === actual || (t in EL_EVENTOS || EL_ACCIONES[t]?.solo ? duenoDe(t) === tipo : spawn || !(t in J_EVENTOS) && !J_ACCIONES[t]?.solo);
    const suyo = ([, l]) => l.some(t => spawn ? t in J_EVENTOS || t in J_ACCIONES : duenoDe(t) === tipo) ? 0 : 1;   // lo propio del elemento va primero
    return G.map(([g, l]) => [g, l.filter(cabe)]).filter(q => q[1].length).sort((a, b) => suyo(a) - suyo(b));
  }
  /** número del controlador (velocidad, fuerza de salto…): es el mismo dato que muestra el inspector */
  ctrlInput(c) {
    const d = this.d, [min, max] = J_TOPES[c];
    return h('input', { type: 'text', inputmode: 'decimal', class: 'lgc-num', title: 'Es el mismo número del inspector', value: d.player?.[c] ?? CONTROLLER_DEFAULTS[c], onchange: (e) => {
      const v = parseFloat(String(e.target.value).replace(',', '.')); if (isNaN(v)) return this.render();
      d.player = { ...CONTROLLER_DEFAULTS, ...(d.player || {}), [c]: Math.max(min, Math.min(max, v)), preset: 'personalizado' };
      this.changed(true); this.app.ui.renderInspector();
    } });
  }
  /** número, texto u opción del elemento (vida del enemigo, frase del NPC…): el mismo dato del inspector */
  campoInput(c) {
    const d = this.d, K = ELEMENTOS[d.type].campos[c], v = campo(d, c);
    const pon = (x) => { if (!ponerCampo(d, c, x)) return this.render(); this.app.updateEntity(d.id, { rebuild: c === 'kind' || c === 'radius' }); this.changed(true); this.app.ui.renderInspector(); };
    if (K.op) return h('select', { onchange: (e) => pon(K.op[+e.target.value][0]) }, ...K.op.map(([x, l], i) => h('option', { value: i, selected: x === v || null }, l)));
    return h('input', { type: 'text', inputmode: K.txt ? 'text' : 'decimal', class: K.txt ? '' : 'lgc-num', title: 'Es el mismo dato del inspector', value: v ?? '', onchange: (e) => pon(e.target.value) });
  }
  paramInput(n, k) {
    if (k.startsWith('d:')) { const q = escritos(n).find(x => x.n === k.slice(2)); return this.valorInput(q.t, n.p[k] ?? q.v, (v) => { n.p[k] = v; this.changed(false); }); }
    if (n.t === 'enviar' || n.t === 'recibe') return this.recadoInput(n, k);
    const ce = n.k === 'cuando' ? EL_EVENTO_CTRL[n.t]?.[k] : n.k === 'hacer' ? EL_ACCIONES[n.t]?.ctrl?.[k] : null;
    if (ce) return duenoDe(n.t) === this.d.type && (!n.target || n.target === 'self') ? this.campoInput(ce) : h('small', { class: 'lgc-llega' }, 'el del objetivo');
    const set = (v, re = false) => { n.p[k] = v; this.changed(re); };
    const c = n.k === 'cuando' ? J_EVENTO_CTRL[n.t]?.[k] : n.k === 'hacer' ? J_ACCIONES[n.t]?.ctrl?.[k] : null;
    if (c) return this.esSpawn() ? this.ctrlInput(c) : h('small', { class: 'lgc-llega' }, 'la del jugador');
    if (n.k === 'dato') return this.datoInput(n, k, set);
    if (n.t === 'variable' && n.k === 'hacer') {
      const t = this.contexto().tipo(n.p.nombre);
      if (k === 'nombre') return this.varInput(n, k);
      if (k === 'op' && t !== 'num') return h('small', { class: 'lgc-llega' }, 'poner');
      if (k === 'valor' && t !== 'num') return this.valorInput(t, n.p.valor, set);
    }
    if (n.k === 'cuando' && n.t === 'cambia_var') return this.varInput(n, k, true);
    const sel = (opts) => h('select', { onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v, selected: (n.p[k] ?? opts[0][0]) === v || null }, l)));
    if (n.t === 'variable' && n.k === 'hacer' && k === 'op') return sel(OPS);
    if (n.t === 'ui' && k === 'accion') return sel(UI_ACC.map(a => [a, a]));
    if (n.t === 'video' && k === 'modo') return sel(['reproducir', 'pausar', 'reiniciar'].map(a => [a, a]));
    if (n.t === 'particulas' && k === 'modo') return sel(PART.map(a => [a, a]));
    if (n.k === 'cuando' && S_QUIEN[n.t] === k) return this.quienInput(n.p[k], set);
    if (n.k === 'cuando' && k === 'como') return sel(COMO);
    if (n.t === 'ruta' && k === 'modo') return sel(RUTA_MODOS);
    if (n.t === 'ruta' && k === 'puntos') return this.quienInput(n.p[k], set, '— elige —', false);
    if (n.t === 'ir_a' && k === 'lugar') return this.lugarInput(n, set);
    if (n.t === 'escena' && k === 'escena') { const e = sel([['', 'la siguiente'], ...(this.app.scenes || []).map(s => [s.name, s.name]), ...(n.p.escena && !(this.app.scenes || []).some(s => s.name === n.p.escena) ? [[n.p.escena, n.p.escena]] : [])]); e.addEventListener('change', () => this.render()); return e; }
    if (n.t === 'escena' && k === 'llegada') return this.llegadaInput(n, set);
    const num = /^(seg|veces|cada|x|y|z|valor|volumen|cantidad|dano|alcance|velocidad|llega)$/.test(k) && !(n.t === 'variable' && k === 'valor');
    return h('input', { type: 'text', inputmode: num ? 'decimal' : 'text', class: num ? 'lgc-num' : '', value: n.p[k] ?? '', placeholder: k === 'texto' ? 'usa {variable} para mostrar valores' : '', onchange: (e) => set(e.target.value, k === 'cond' || k === 'value') });
  }
  /** cuál de los mensajes del proyecto */
  recadoInput(n, k) {
    const cur = n.p[k] || '', l = mensajes();
    return h('select', { class: 'lgc-tgt', 'aria-label': 'Mensaje', onchange: (e) => { let v = e.target.value; if (v === '\n') { v = this.app.ui.ws.logic.fn.nuevoMensaje().id; this.app.ui.ws.logic.verFunciones(true); } n.p[k] = v; this.changed(true); } },
      h('option', { value: '' }, '— elige —'), ...l.map(m => h('option', { value: m.id, selected: m.id === cur || null }, m.n)), cur && !l.some(m => m.id === cur) ? h('option', { value: cur, selected: true }, 'mensaje borrado') : null, h('option', { value: '\n' }, '＋ Nuevo…'));
  }
  /** opciones "de la clase…" para las listas de objetos */
  deClases(txt = '⬡ ') { return clases().map(c => ['clase:' + c.id, txt + c.n]); }
  /** elegir una variable (o escribir el nombre de una nueva) */
  varInput(n, k, vacia = false) {
    const C = this.contexto(), cur = n.p[k] || '', ns = C.nombres.includes(cur) || !cur ? C.nombres : [cur, ...C.nombres];
    return h('select', { class: 'lgc-tgt', 'aria-label': 'Variable', onchange: (e) => {
      let v = e.target.value;
      if (v === '\n') { v = (prompt('Nombre de la variable (sin espacios)', '') || '').trim().replace(/\s+/g, '_').replace(/[^\wáéíóúñ]/gi, ''); if (!v) return this.render(); }
      n.p[k] = v; this.changed(true);
    } }, h('option', { value: '' }, vacia ? 'cualquiera' : '— elige —'), ...ns.map(v => h('option', { value: v, selected: v === cur || null }, `${v} · ${TIPOS[C.tipo(v)].label}`)), h('option', { value: '\n' }, '＋ Otra…'));
  }
  /** control para escribir un valor según su tipo */
  valorInput(t, v, set) {
    if (t === 'bool') return h('input', { type: 'checkbox', checked: valorDe('bool', v) || null, onchange: (e) => set(e.target.checked) });
    if (t === 'vec') { const a = Array.isArray(v) ? [...v] : [0, 0, 0]; return h('span', { class: 'lgc-vec' }, ...a.map((x, i) => h('input', { type: 'text', inputmode: 'decimal', class: 'lgc-num', 'aria-label': 'XYZ'[i], value: x, onchange: (e) => { a[i] = parseFloat(e.target.value) || 0; set([...a]); } }))); }
    if (t === 'obj') return this.objInput(v, set);
    return h('input', { type: 'text', inputmode: t === 'num' ? 'decimal' : 'text', class: t === 'num' ? 'lgc-num' : '', value: v ?? '', onchange: (e) => set(e.target.value) });
  }
  datoInput(n, k, set) {
    const D = DATOS[n.t], o = D.opts.find(q => q[0] === k);
    if (!o) return this.valorInput(D.ins.find(q => q[0] === k)[2], n.p[k], set);
    if (Array.isArray(o[2])) return h('select', { onchange: (e) => set(e.target.value) }, ...o[2].map(([v, l]) => h('option', { value: v, selected: (n.p[k] ?? o[3]) === v || null }, l)));
    if (o[2] === 'var') return this.varInput(n, k);
    if (o[2] === 'clase') { const l = clases().map(c => [c.id, c.n]), v = n.p[k] || ''; return h('select', { class: 'lgc-tgt', onchange: (e) => set(e.target.value) }, ...[['', '— elige —'], ...l, ...(v && !clase(v) ? [[v, 'clase borrada']] : [])].map(([a, b]) => h('option', { value: a, selected: a === v || null }, b))); }
    if (o[2] === 'item') return h('select', { onchange: (e) => set(e.target.value) }, ...Object.entries(ITEMS).map(([id, x]) => h('option', { value: id, selected: n.p[k] === id || null }, x.name)));
    return this.valorInput(o[2], n.p[k], set);
  }
  objInput(cur, set) {
    const objs = [...this.app.objects.values()].map(g => g.userData.entity).filter(e => e.id !== this.d.id).slice(0, 200), tags = [...new Set(objs.map(e => e.tag).filter(t => t && t !== 'Untagged'))];
    const opts = [['self', this.esSpawn() ? 'este objeto (el jugador)' : 'este objeto'], ['jugador', '☺ el jugador'], ...tags.map(t => ['tag:' + t, '🏷 primero de ' + t]), ...this.deClases('⬡ primero de '), ...objs.map(e => ['nombre:' + e.name, e.name])];
    cur = cur || 'self'; if (!opts.some(o => o[0] === cur)) opts.push([cur, cur]);
    return h('select', { class: 'lgc-tgt', onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur || null }, l)));
  }
  /** a dónde ir: el jugador, un objeto, o el más cercano de una etiqueta o clase */
  lugarInput(n, set) {
    if (this.G.links.some(l => l.t[0] === n.id && l.t[1] === 'vec')) return h('small', { class: 'lgc-llega' }, 'el punto del cable');
    return this.quienInput(n.p.lugar, set, '— elige —', true, false);
  }
  /** a quién se refiere un disparador: cualquiera, el jugador, una etiqueta o un objeto */
  quienInput(cur, set, vacio = 'cualquier cosa', jugador = true, ciudad = jugador) {
    const objs = [...this.app.objects.values()].map(g => g.userData.entity).filter(e => e.id !== this.d.id), tags = [...new Set(objs.map(e => e.tag).filter(t => t && t !== 'Untagged'))];
    const opts = [['', vacio], ...(jugador ? [['jugador', '☺ el jugador']] : []), ...tags.map(t => ['tag:' + t, '🏷 ' + t]), ...this.deClases(), ...(ciudad && objs.some(e => e.type === 'vida') ? ['Peatón', 'Auto', 'Policía'].map(t => [t, '🏙 ' + t]) : []), ...objs.slice(0, 200).map(e => ['nombre:' + e.name, e.name])];
    cur = cur || ''; if (!opts.some(o => o[0] === cur)) opts.push([cur, cur]);
    return h('select', { class: 'lgc-tgt', onchange: (e) => set(e.target.value) }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur || null }, l)));
  }
  /** en qué objeto de la otra escena aparece el jugador (primero los puntos vacíos) */
  llegadaInput(n, set) {
    const s = (this.app.scenes || []).find(q => q.name === n.p.escena || q.id === n.p.escena), l = (s?.entities || []).filter(e => ['vacio', 'trigger', 'salida', 'spawn'].includes(e.type) && e.name).sort((a, b) => (b.type === 'vacio') - (a.type === 'vacio')).map(e => e.name), cur = n.p.llegada || '';
    const opts = [['', 'el Spawn'], ...[...new Set(cur && !l.includes(cur) ? [cur, ...l] : l)].slice(0, 200).map(x => [x, x])];
    return h('select', { class: 'lgc-tgt', onchange: (e) => set(e.target.value) }, ...opts.map(([v, t]) => h('option', { value: v, selected: v === cur || null }, t)));
  }
  targetInput(n) {
    const objs = [...this.app.objects.values()].map(g => g.userData.entity), tags = [...new Set(objs.map(e => e.tag).filter(t => t && t !== 'Untagged'))];
    const opts = [['self', this.esSpawn() ? '☺ el jugador' : 'este objeto'], ...(this.esSpawn() ? [] : [['jugador', '☺ el jugador']]), ...tags.map(t => ['tag:' + t, '🏷 ' + t]), ...this.deClases('⬡ todos los de '), ...objs.filter(e => e.id !== this.d.id).slice(0, 200).map(e => ['nombre:' + e.name, e.name])];
    const cur = n.target || 'self';
    if (!opts.some(o => o[0] === cur)) opts.splice(1, 0, [cur, cur]);
    return h('select', { class: 'lgc-tgt', onchange: (e) => { n.target = e.target.value; this.changed(false); } }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur || null }, l)));
  }
  sockPos(id, io, name) {
    const el = this.nodeEls?.get(id)?.querySelector(`.lgc-sock[data-io="${io}"][data-name="${CSS.escape(name)}"]`); if (!el) return null;
    const r = el.getBoundingClientRect(); return this.toWorld(r.left + r.width / 2, r.top + r.height / 2);
  }
  wire(a, b, col, cls = '') {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path'), dx = Math.max(40, Math.abs(b[0] - a[0]) * 0.5);
    p.setAttribute('d', `M${a[0]} ${a[1]} C${a[0] + dx} ${a[1]} ${b[0] - dx} ${b[1]} ${b[0]} ${b[1]}`); p.setAttribute('stroke', col); p.setAttribute('stroke-width', '3'); p.setAttribute('fill', 'none'); if (cls) p.setAttribute('class', cls);
    return p;
  }
  drawLinks(temp) {
    if (!this.G) return;
    const paths = [];
    this.G.links.forEach((l, i) => {
      const dt = l.t[1] !== 'in';
      const a = this.sockPos(l.f[0], dt ? 'dout' : 'out', l.f[1]), b = this.sockPos(l.t[0], dt ? 'din' : 'in', l.t[1]); if (!a || !b) return;
      const col = dt ? TIPOS[this.tipoSalida(l.f)]?.color || '#ccc' : l.f[1] === 'No' ? '#ff8a7a' : l.f[1] === 'Sí' ? '#8fe08f' : '#f2f2f2';
      const p = this.wire(a, b, col, 'lgc-w' + (dt ? ' lgc-wd' : '')); if (dt) p.setAttribute('stroke-width', '2'); p.dataset.i = i; paths.push(p);
    });
    paths.push(...this.est.cables());
    if (temp) paths.push(this.wire(temp[0], temp[1], temp[2] || '#66ddff', 'tmp'));
    this.links.replaceChildren(...paths);
  }
  // ---------------- cables de datos ----------------
  nodo(id) { return this.G.nodes.find(q => q.id === id); }
  tipoSalida([id, nombre]) { const n = this.nodo(id); return n && this.outs(n).find(o => o[0] === nombre)?.[1]; }
  vale(l) { const a = this.tipoSalida(l.f), n = this.nodo(l.t[0]), b = n && this.ins(n).find(i => i[0] === l.t[1])?.[2]; return !!(a && b && conversion(a, b)); }
  /** entrada de `n` donde cabe un dato de tipo t (la libre primero) */
  entradaPara(n, t) { const c = this.ins(n).filter(i => conversion(t, i[2])), igual = c.filter(i => i[2] === t), l = igual.length ? igual : c; return (l.find(i => !this.cableDe(n.id, i[0])) || l[0])?.[0]; }
  unirDato(from, to) {
    const t = this.tipoSalida(from), n = this.nodo(to[0]), k = to[1] || (n && this.entradaPara(n, t)), e = n && this.ins(n).find(i => i[0] === k);
    if (!t || !e || !conversion(t, e[2])) { this.app.ui.toast(e ? `Una salida de ${TIPOS[t].label} no entra en ${TIPOS[e[2]].label}` : 'Ese bloque no recibe ese tipo de dato'); return this.render(); }
    if (circulo(this.G, from[0], n.id)) { this.app.ui.toast('Ese cable formaría un círculo de datos'); return this.render(); }
    this.G.links = this.G.links.filter(l => !(l.t[0] === n.id && l.t[1] === k));   // una entrada recibe un solo dato
    this.G.links.push({ f: [...from], t: [n.id, k] }); this.changed();
  }
  /** con el juego andando: ilumina los bloques que se acaban de ejecutar */
  vivo() {
    const E = this.app.playing && this.d ? this.app.play?.events : null, pr = this.d?.type === 'funcion' ? E && E.vistas.has(this.d.id) && { nodos: E.vistas.get(this.d.id) } : E?.grafos.get(this.d.id);
    const ahora = E ? this.est.actual() : null, algo = !!(pr || ahora);
    if (!algo && !this._vivo) return;
    this._vivo = algo; this.el.classList.toggle('lgc-vivo', algo);
    this.nodeEls?.forEach((el, id) => {
      const c = pr?.nodos.get(id), on = id === ahora || !!c && c.veces > 0 && E.cuadro - c.ultimo < 15, v = c?.veces || 0;
      if (el._on !== on) { el._on = on; el.classList.toggle('vivo', on); }
      if (c && el._v !== v || !c && el._v && !esEstado(id)) { el._v = v; el.querySelector('.lgc-n').textContent = v ? '×' + (v > 9999 ? Math.round(v / 1000) + ' k' : v) : ''; }
    });
  }
  applyView() { this.world.style.transform = `translate(${this.view.x}px,${this.view.y}px) scale(${this.view.z})`; }
  fit() {
    const todos = this.bloques(); if (!todos.length) return;
    const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1, W = r.width / z0, H = r.height / z0; if (!W) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const n of todos) { const el = this.nodeEls?.get(n.id); x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + (el?.offsetWidth || 200)); y1 = Math.max(y1, n.y + (el?.offsetHeight || 120)); }
    // en pantallas angostas no se achica de más: se ve el comienzo legible y el resto se desplaza con el dedo
    const zMin = W < 600 ? 0.62 : 0.4, z = Math.max(zMin, Math.min(1.1, Math.min(W / (x1 - x0 + 60), H / (y1 - y0 + 60))));
    const cw = (x1 - x0) * z, ch = (y1 - y0) * z;
    this.view = { z, x: cw > W - 40 ? 24 - x0 * z : (W - cw) / 2 - x0 * z, y: ch > H - 40 ? 24 - y0 * z : (H - ch) / 2 - y0 * z }; this.applyView();
  }
  toWorld(cx, cy) { const r = this.viewEl.getBoundingClientRect(), z0 = parseFloat(document.documentElement.style.zoom) || 1; return [((cx - r.left) / z0 - this.view.x) / this.view.z, ((cy - r.top) / z0 - this.view.y) / this.view.z]; }
  // ---------------- crear ----------------
  /** lugar libre a la vista para un bloque nuevo */
  spot() { const r = this.viewEl.getBoundingClientRect(); const [x, y] = this.toWorld(r.left + r.width * 0.3, r.top + r.height * 0.25); return [x + (this.G.nodes.length % 4) * 16, y + (this.G.nodes.length % 4) * 16]; }
  menuItems(kinds, at, from) {
    const items = [], make = (k, t) => () => {
      const n = addNode(this.G, k, t, at[0], at[1]); this.sel = n.id;
      const de = k === 'hacer' && EL_ACCIONES[t]?.target ? duenoDe(t) : null;   // una función de otro elemento apunta al primero que haya
      if (de && de !== this.d.type) { const o = [...this.app.objects.values()].map(g => g.userData.entity).find(e => e.type === de); if (o) n.target = 'nombre:' + o.name; }
      if (from?.dato) { this._con = null; return this.unirDato(from.dato, [n.id]); }
      if (from?.hacia) { this._con = null; const o = this.outs(n).find(q => conversion(q[1], from.tipo)); return o ? this.unirDato([n.id, o[0]], from.hacia) : this.changed(); }
      if (from) this.G.links.push({ f: from, t: [n.id, 'in'] });
      this.changed();
    };
    // al soltar un cable de datos solo se ofrecen bloques donde ese dato sirve
    const sirve = (k, t) => { if (!from?.dato && !from?.hacia) return true; const q = { k, t, p: {} }; return from.dato ? dataIns(q).some(i => conversion(from.tipo, i[2])) : DATOS[t].outs.some(o => o[1] === 'var' || conversion(o[1], from.tipo)); };
    if (kinds.includes('dato')) for (const cat of DATOS_CATS) { const l = Object.entries(DATOS).filter(([t, D]) => D.cat === cat && sirve('dato', t)); if (l.length) items.push({ label: `● Dato · ${cat}`, disabled: true, fn() { } }, ...l.map(([t, D]) => ({ label: D.label, fn: make('dato', t) }))); }
    if (kinds.includes('cuando')) for (const [g, list] of this.grupos(TRIGGER_GROUPS)) { items.push({ label: `⚡ Cuando · ${g}`, disabled: true, fn() { } }); for (const t of list) items.push({ label: EVENT_TRIGGERS[t], fn: make('cuando', t) }); }
    if (kinds.includes('flujo')) { items.push({ label: '◇ Flujo', disabled: true, fn() { } }); for (const [t, f] of Object.entries(FLOW)) if (sirve('flujo', t)) items.push({ label: `${f.icon}  ${f.label}`, fn: make('flujo', t) }); }
    if (kinds.includes('hacer') || kinds.includes('fn')) { const l = funciones().filter(f => sirve('fn', f.id) && !(this.d.type === 'funcion' && llama(f.id, this.d.id))); if (l.length) items.push({ label: 'ƒ Funciones', disabled: true, fn() { } }, ...l.map(f => ({ label: f.n, fn: make('fn', f.id) }))); }
    if (kinds.includes('hacer')) for (const [g, l0] of this.grupos(ACTION_GROUPS)) { const list = l0.filter(t => sirve('hacer', t)); if (!list.length) continue; items.push({ label: `▶ Hacer · ${g}`, disabled: true, fn() { } }); for (const t of list) items.push({ label: EVENT_ACTIONS[t].label, fn: make('hacer', t) }); }
    return items;
  }
  addMenu(kind, anchor) {
    if (this.app.playing) return this.app.ui.toast('Detén el juego para cambiar la lógica');
    if (!this.G) return this.app.ui.toast('Elige un objeto');
    this.app.ui.openMenu('lgc-' + kind, anchor, this.menuItems([kind], this.spot()));
  }
  /** soltar un cable en el vacío: menú para crear el bloque siguiente ya unido */
  dropMenu(from, cx, cy) {
    const z0 = parseFloat(document.documentElement.style.zoom) || 1;
    Object.assign(this.ghost.style, { left: cx / z0 + 'px', top: cy / z0 + 'px' });
    const at = this.toWorld(cx, cy);
    this.app.ui.openMenu('lgc-drop', this.ghost, this.menuItems(from?.hacia ? ['dato'] : from?.dato ? ['dato', 'flujo', 'hacer'] : from ? ['flujo', 'hacer'] : this.d.type === 'funcion' ? ['flujo', 'hacer', 'dato'] : ['cuando', 'flujo', 'hacer', 'dato'], [at[0] + 10, at[1] - 20], from));
  }
  /** bloque que lee una variable, a la vista */
  ponerVar(nombre) {
    if (!this.G || this.app.playing) return;
    const [x, y] = this.spot(), n = addNode(this.G, 'dato', 'variable', x, y); n.p.nombre = nombre; this.sel = n.id; this.changed();
  }
  delSel() {
    if (this.app.playing) return this.app.ui.toast('Detén el juego para cambiar la lógica');
    if (!this.G || !this.sel) return this.app.ui.toast('Toca un bloque para elegirlo');
    if (esEstado(this.sel)) { this.est.borrar(this.sel); this.sel = null; return this.changed(); }
    const q = this.nodo(this.sel); if (q?.t === 'fn_entrada' || q?.t === 'fn_salida' && this.G.nodes.filter(n => n.t === 'fn_salida').length < 2) return this.app.ui.toast('La función necesita su comienzo y su final');
    this.G.nodes = this.G.nodes.filter(n => n.id !== this.sel); this.G.links = this.G.links.filter(l => l.f[0] !== this.sel && l.t[0] !== this.sel);
    this.sel = null; this.changed();
  }
  dupSel() {
    if (this.app.playing) return this.app.ui.toast('Detén el juego para cambiar la lógica');
    if (this.G && esEstado(this.sel)) { this.est.duplicar(this.sel); return this.changed(); }
    const n = this.G?.nodes.find(q => q.id === this.sel); if (!n) return this.app.ui.toast('Toca un bloque para elegirlo');
    if (n.t === 'fn_entrada') return this.app.ui.toast('Una función empieza en un solo lugar');
    const c = addNode(this.G, n.k, n.t, n.x + 30, n.y + 40); if (n.fn) c.fn = n.fn; c.p = structuredClone(n.p || {}); if (n.target) c.target = n.target;
    for (const l of this.G.links.filter(l => l.t[0] === n.id && l.t[1] !== 'in')) this.G.links.push({ f: [...l.f], t: [c.id, l.t[1]] });   // la copia lee los mismos datos
    this.sel = c.id; this.changed();
  }
  link(from, toId) {
    if (from[0] === toId) return this.app.ui.toast('Un bloque no se puede unir consigo mismo');
    if (this.G.links.some(l => l.f[0] === from[0] && l.f[1] === from[1] && l.t[0] === toId)) return this.drawLinks();
    this.G.links.push({ f: from, t: [toId, 'in'] }); this.changed();
  }
  select(id) { this.sel = id; this.nodeEls?.forEach((el, k) => el.classList.toggle('sel', k === id)); }
  // ---------------- entrada ----------------
  bind() {
    const ptrs = new Map(); let act = null;
    const z0 = () => parseFloat(document.documentElement.style.zoom) || 1;
    this.viewEl.addEventListener('pointerdown', (e) => {
      if (!this.G) return;
      if (e.target.closest('input,select,button,label')) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { this.viewEl.setPointerCapture(e.pointerId); } catch { /* */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; act = { pinch: true, d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, v: { ...this.view } }; return; }
      const sock = e.target.closest('.lgc-sock'), node = e.target.closest('.ne-node');
      if (sock) {
        e.preventDefault();
        const id = sock.dataset.node;
        if (this.app.playing) return;
        const nom = sock.dataset.name;
        if (sock.dataset.io === 'sin') return;
        if (sock.dataset.io === 'sout') { act = { link: true, estado: id, cual: nom, col: '#ffc04d', start: this.sockPos(id, 'sout', nom) }; return; }
        if (sock.dataset.io === 'dout') { const t = this.tipoSalida([id, nom]); act = { link: true, dato: [id, nom], tipo: t, col: TIPOS[t].color, start: this.sockPos(id, 'dout', nom) }; return; }
        if (sock.dataset.io === 'din') {
          const i = this.G.links.findIndex(l => l.t[0] === id && l.t[1] === nom), t = this.ins(this.nodo(id)).find(q => q[0] === nom)[2];
          if (i >= 0) { const l = this.G.links.splice(i, 1)[0], tf = this.tipoSalida(l.f); this.drawLinks(); act = { link: true, dato: l.f, tipo: tf, col: TIPOS[tf].color, start: this.sockPos(l.f[0], 'dout', l.f[1]), detached: true }; }
          else act = { link: true, hacia: [id, nom], tipo: t, col: TIPOS[t].color, start: this.sockPos(id, 'din', nom) };
          return;
        }
        if (sock.dataset.io === 'out') act = { link: true, from: [id, sock.dataset.name], start: this.sockPos(id, 'out', sock.dataset.name) };
        else { const i = this.G.links.map(l => l.t[1] === 'in' ? l.t[0] : null).lastIndexOf(id); if (i >= 0) { const l = this.G.links.splice(i, 1)[0]; this.drawLinks(); act = { link: true, from: l.f, start: this.sockPos(l.f[0], 'out', l.f[1]), detached: true }; } }
        return;
      }
      if (node) { const n = this.bloques().find(q => q.id === node.dataset.id); if (!n) return; this.select(n.id); if (e.target.closest('.ne-head')) act = { move: n, x: e.clientX, y: e.clientY, nx: n.x, ny: n.y }; return; }
      // tocar un cable lo borra (con confirmación corta: segundo toque)
      const w = e.target.closest?.('.lgc-w');
      if (w && !this.app.playing) { const s = w.dataset.s, l = s !== undefined ? this.d.fsm?.transitions[+s] : this.G.links[+w.dataset.i]; if (l) { if (this._wireArm === l) { if (s !== undefined) this.est.quitarCable(+s); else this.G.links.splice(+w.dataset.i, 1); this._wireArm = null; this.changed(); } else { this._wireArm = l; w.classList.add('arm'); this.app.ui.toast('Toca otra vez el cable para quitarlo'); } } return; }
      this.select(null); act = { pan: true, x: e.clientX, y: e.clientY, v: { ...this.view } };
    });
    this.viewEl.addEventListener('pointermove', (e) => {
      const P = ptrs.get(e.pointerId); if (P) { P.x = e.clientX; P.y = e.clientY; }
      if (!act) return;
      if (act.pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = this.viewEl.getBoundingClientRect(), z = Math.max(0.25, Math.min(2.5, act.v.z * d / Math.max(1, act.d)));
        const wx = ((act.cx - r.left) / z0() - act.v.x) / act.v.z, wy = ((act.cy - r.top) / z0() - act.v.y) / act.v.z;
        this.view = { z, x: ((a.x + b.x) / 2 - r.left) / z0() - wx * z, y: ((a.y + b.y) / 2 - r.top) / z0() - wy * z }; this.applyView(); return;
      }
      if (act.pan) { this.view.x = act.v.x + (e.clientX - act.x) / z0(); this.view.y = act.v.y + (e.clientY - act.y) / z0(); this.applyView(); return; }
      if (act.move) { const k = z0() * this.view.z; act.move.x = Math.round(act.nx + (e.clientX - act.x) / k); act.move.y = Math.round(act.ny + (e.clientY - act.y) / k); const el = this.nodeEls.get(act.move.id); el.style.left = act.move.x + 'px'; el.style.top = act.move.y + 'px'; this.drawLinks(); return; }
      if (act.link) { act.moved = true; const m = this.toWorld(e.clientX, e.clientY); this.drawLinks(act.hacia ? [m, act.start, act.col] : [act.start, m, act.col]); }
    });
    const up = (e) => {
      ptrs.delete(e.pointerId);
      if (act?.link) {
        const tgt = document.elementFromPoint(e.clientX, e.clientY);
        const node = tgt?.closest?.('.ne-node');
        const sk = tgt?.closest?.('.lgc-sock') || (tgt?.closest?.('.lgc-fila')?.querySelector('.lgc-din'));
        if (act.estado) {
          if (node && esEstado(node.dataset.id)) this.est.unir(act.estado, act.cual, node.dataset.id);
          else if (!node && this.viewEl.contains(tgt) && act.moved) { const [x, y] = this.toWorld(e.clientX, e.clientY), st = this.est.agregar(x + 10, y - 20); this.est.unir(act.estado, act.cual, 'S:' + st.name); }   // en el vacío: un estado nuevo
          else { if (node) this.app.ui.toast('Los estados solo se unen con otros estados'); this.drawLinks(); }
        }
        else if (act.dato || act.hacia) {
          if (node && node.dataset.id !== (act.dato || act.hacia)[0]) {
            if (act.dato) this.unirDato(act.dato, [node.dataset.id, sk?.dataset.io === 'din' ? sk.dataset.name : undefined]);
            else { const n = this.nodo(node.dataset.id), o = sk?.dataset.io === 'dout' ? sk.dataset.name : this.outs(n).find(q => conversion(q[1], act.tipo))?.[0]; if (o) this.unirDato([n.id, o], act.hacia); else { this.app.ui.toast('Ese bloque no entrega ese tipo de dato'); this.drawLinks(); } }
          } else if (!node && this.viewEl.contains(tgt) && act.moved) { if (act.detached) this.changed(); this.dropMenu(act.dato ? { dato: act.dato, tipo: act.tipo } : { hacia: act.hacia, tipo: act.tipo }, e.clientX, e.clientY); this.drawLinks(); }
          else if (act.detached) this.changed(); else this.drawLinks();
        }
        else if (node && esEstado(node.dataset.id)) { this.app.ui.toast('Para cambiar de estado desde un bloque usa "Enviar evento a su máquina"'); if (act.detached) this.changed(); else this.drawLinks(); }
        else if (node && node.dataset.id !== act.from[0]) { const n = this.G.nodes.find(q => q.id === node.dataset.id); if (n && hasIn(n)) this.link(act.from, n.id); else { this.app.ui.toast(n?.k === 'dato' ? 'Los bloques DATO no reciben el turno: solo entregan un valor' : 'Los bloques CUANDO no tienen entrada: son el comienzo'); this.drawLinks(); } }
        else if (!node && this.viewEl.contains(tgt) && act.moved) this.dropMenu(act.from, e.clientX, e.clientY);
        else if (act.detached) this.changed(); else this.drawLinks();
      }
      if (act?.move) this.app.changed();
      if (!ptrs.size || act?.pinch) act = null;
    };
    this.viewEl.addEventListener('pointerup', up); this.viewEl.addEventListener('pointercancel', up);
    this.viewEl.addEventListener('wheel', (e) => {
      if (!this.G || e.target.closest('select')) return; e.preventDefault();
      const r = this.viewEl.getBoundingClientRect(), lx = (e.clientX - r.left) / z0(), ly = (e.clientY - r.top) / z0(), wx = (lx - this.view.x) / this.view.z, wy = (ly - this.view.y) / this.view.z;
      const z = Math.max(0.25, Math.min(2.5, this.view.z * Math.exp(-e.deltaY * 0.0015))); this.view = { z, x: lx - wx * z, y: ly - wy * z }; this.applyView();
    }, { passive: false });
    addEventListener('keydown', (e) => {
      if (!this.hover || !this.el.isConnected || e.target.closest?.('input,textarea,select')) return;
      if (e.key === 'Delete' || e.key === 'x' || e.key === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); this.delSel(); }
      else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); e.stopImmediatePropagation(); this.fit(); }
      else if ((e.key === 'd' || e.key === 'D') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); this.dupSel(); }
      else if ((e.key === 'a' || e.key === 'A') && e.shiftKey) { e.preventDefault(); e.stopImmediatePropagation(); const r = this.viewEl.getBoundingClientRect(); this.dropMenu(null, r.left + r.width / 2, r.top + r.height / 3); }
    }, true);
    this.el.addEventListener('pointerenter', () => { this.hover = true; }); this.el.addEventListener('pointerleave', () => { this.hover = false; });
  }
}
