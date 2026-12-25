// Máquina de estados dentro de la pestaña Lógica (v3.24): cada estado es un bloque y cada transición un cable.
// Los datos son los de siempre (d.fsm), así que la lista del panel "Máquina de estados" muestra lo mismo.
// Los bloques de estado usan ids "S:nombre"; "S:*" reúne las transiciones que salen desde cualquier estado.
import { h } from './dom.js';
import { FSM_ACTIONS, FSM_EVENTS, emptyFsm } from '../core/fsm.js';

const COLOR = '#8a5a14';
const SIN_VALOR = ['usar', 'disparo'];
const ANCHO = 290, ALTO = 300;
export const esEstado = (id) => String(id).startsWith('S:');

export class Estados {
  constructor(lg) { this.lg = lg; this.lugar = new Map(); }
  get f() { return this.lg.d?.fsm || null; }
  get jugando() { return this.lg.app.playing; }
  nuevo() { this.lugar.clear(); this.y0 = null; }   // otro objeto cargado
  /** bloques para dibujar, encuadrar y mover: { id, x, y } */
  bloques() {
    const f = this.f; if (!f) return [];
    this.y0 ??= Math.max(-210, ...(this.lg.G?.nodes || []).map(n => n.y)) + 230;
    const lista = f.states.map(st => this.bloque('S:' + st.name, st, 'x', 'y'));
    if (f.transitions.some(t => t.from === '*')) lista.push(this.bloque('S:*', f, 'cx', 'cy'));
    return lista;
  }
  bloque(id, o, kx, ky) {
    // sin posición guardada se ordenan en filas de tres; moverlos la guarda
    if (!this.lugar.has(id)) { const i = this.lugar.size; this.lugar.set(id, [20 + (i % 3) * ANCHO, this.y0 + Math.floor(i / 3) * ALTO]); }
    const p = this.lugar.get(id);
    return { id, o, get x() { return o[kx] ?? p[0]; }, set x(v) { o[kx] = v; }, get y() { return o[ky] ?? p[1]; }, set y(v) { o[ky] = v; } };
  }
  el(b) {
    const f = this.f, st = b.id === 'S:*' ? null : b.o, sel = this.lg.sel === b.id, ch = () => this.lg.changed(true);
    const opciones = (o, cur) => Object.entries(o).map(([k, l]) => h('option', { value: k, selected: k === cur || null }, l.label || l));
    const fila = (label, ctl) => h('div', { class: 'ne-row opt lgc-fila' }, h('span', { title: label }, label), ctl), rows = [];
    if (st) {
      rows.push(fila('nombre', h('input', { type: 'text', value: st.name, onchange: (e) => this.renombrar(st, e.target.value) })));
      rows.push(fila('hace', h('select', { class: 'lgc-type', 'aria-label': 'Acción del estado', onchange: (e) => { st.action = e.target.value; st.params = {}; ch(); } }, ...opciones(FSM_ACTIONS, st.action))));
      for (const p of FSM_ACTIONS[st.action]?.params || []) rows.push(fila(p, h('input', { type: p === 'color' ? 'color' : 'text', class: ['x', 'y', 'z', 'seg', 'vel', 'volumen'].includes(p) ? 'lgc-num' : '', value: st.params?.[p] ?? (p === 'color' ? '#ffffff' : ''), onchange: (e) => { (st.params ||= {})[p] = e.target.value; ch(); } })));
      if (st.name !== f.initial) rows.push(h('div', { class: 'ne-row opt' }, h('button', { class: 'lgc-ini', onclick: () => { if (this.jugando) return; f.initial = st.name; ch(); } }, 'Empezar en este estado')));
    } else rows.push(h('div', { class: 'lgc-help' }, 'Estos cambios valen sin importar en qué estado esté.'));
    f.transitions.forEach((t, i) => {
      if (t.from !== b.id.slice(2)) return;
      rows.push(h('div', { class: 'ne-row out lgc-tr' },
        h('select', { 'aria-label': 'Cuándo cambia', onchange: (e) => { t.event = e.target.value; t.value = ''; ch(); } }, ...opciones(FSM_EVENTS, t.event)),
        SIN_VALOR.includes(t.event) ? null : h('input', { type: 'text', class: t.event === 'global' ? '' : 'lgc-num', placeholder: t.event === 'global' ? 'nombre' : 'valor', value: t.value ?? '', onchange: (e) => { t.value = e.target.value; ch(); } }),
        h('i', { class: 'ne-sock lgc-sock', 'data-io': 'sout', 'data-node': b.id, 'data-name': String(i) })));
    });
    rows.push(h('div', { class: 'ne-row out' }, h('span', { class: 'lgc-llega' }, 'nuevo cambio: arrastra a otro estado'), h('i', { class: 'ne-sock lgc-sock lgc-mas', 'data-io': 'sout', 'data-node': b.id, 'data-name': 'mas' })));
    return h('div', { class: 'ne-node lgc-node lgc-estado' + (sel ? ' sel' : ''), 'data-id': b.id, style: `left:${b.x}px;top:${b.y}px` },
      h('div', { class: 'ne-head', style: `background:${COLOR}` },
        st ? h('i', { class: 'ne-sock lgc-sock lgc-in', 'data-io': 'sin', 'data-node': b.id, 'data-name': 'in' }) : null,
        h('small', {}, '🧠 ESTADO ·'), ' ', st ? st.name.replace(/_/g, ' ') : 'cualquiera', st?.name === f.initial ? h('em', { class: 'lgc-n' }, f.enabled === false ? 'apagada' : 'inicial') : null), ...rows);
  }
  /** cables: uno por transición */
  cables() {
    return (this.f?.transitions || []).map((t, i) => {
      const a = this.lg.sockPos('S:' + t.from, 'sout', String(i)), b = this.lg.sockPos('S:' + t.to, 'sin', 'in'); if (!a || !b) return null;
      const p = this.lg.wire(a, b, '#ffc04d', 'lgc-w'); p.dataset.s = i; return p;
    }).filter(Boolean);
  }
  nombreLibre() { const n = new Set((this.f?.states || []).map(s => s.name)); let i = 1; while (n.has('estado' + i)) i++; return 'estado' + i; }
  agregar(x, y) {
    const d = this.lg.d; let st;
    if (!d.fsm) { d.fsm = emptyFsm(); st = d.fsm.states[0]; } else d.fsm.states.push(st = { name: this.nombreLibre(), action: 'ninguna', params: {} });
    if (x !== undefined) { st.x = Math.round(x); st.y = Math.round(y); }
    this.lg.sel = 'S:' + st.name; return st;
  }
  renombrar(st, v) {
    v = v.trim().replace(/\s+/g, '_'); const f = this.f, viejo = st.name;
    if (!v || v === '*' || f.states.some(s => s !== st && s.name === v)) { this.lg.app.ui.toast('Nombre vacío o repetido'); return this.lg.render(); }
    const b = this.lugar.get('S:' + viejo); if (b) { this.lugar.delete('S:' + viejo); this.lugar.set('S:' + v, b); }
    st.name = v; if (f.initial === viejo) f.initial = v;
    for (const t of f.transitions) { if (t.from === viejo) t.from = v; if (t.to === viejo) t.to = v; }
    if (this.lg.sel === 'S:' + viejo) this.lg.sel = 'S:' + v;
    this.lg.changed(true);
  }
  borrar(id) {
    const f = this.f, n = id.slice(2); if (!f) return;
    f.transitions = f.transitions.filter(t => t.from !== n && t.to !== n);
    if (n !== '*') { f.states = f.states.filter(s => s.name !== n); if (!f.states.length) this.lg.d.fsm = null; else if (f.initial === n) f.initial = f.states[0].name; }
  }
  duplicar(id) {
    const st = this.f?.states.find(s => 'S:' + s.name === id); if (!st) return;
    const b = this.bloques().find(q => q.id === id), c = this.agregar(b.x + 30, b.y + 40); c.action = st.action; c.params = structuredClone(st.params || {});
  }
  /** soltar un cable: `i` es la transición que se mueve, o 'mas' para crear una nueva */
  unir(desde, i, hasta) {
    const f = this.f, de = desde.slice(2), a = hasta.slice(2);
    if (a === '*') return this.lg.drawLinks();
    if (a === de) { this.lg.app.ui.toast('Un estado no puede cambiar a sí mismo'); return this.lg.drawLinks(); }
    if (i === 'mas') f.transitions.push({ from: de, event: 'usar', value: '', to: a }); else f.transitions[+i].to = a;
    this.lg.changed(true);
  }
  quitarCable(i) { this.f.transitions.splice(i, 1); }
  /** estado en el que está ahora mismo, mientras se juega */
  actual() { const b = this.lg.app.objects.get(this.lg.d?.id)?.userData.brain; return this.f && b?.d.id === this.lg.d.id ? 'S:' + b.state : null; }
}
