// Panel de variables del espacio Lógica (v3.22): nombre, tipo, de quién es y valor inicial.
// "Este objeto": cada objeto tiene la suya (d.logic.vars). "Todo el juego": una sola para todos
// (settings.game.vars), y conserva su valor al cambiar de escena.
import { h } from './dom.js';
import { funciones } from '../core/reutilizar.js';
import { TIPOS, NOMBRE_VAR, declaradas, valorDe } from '../core/logicdata.js';

const INICIAL = { num: 0, bool: false, text: '', vec: [0, 0, 0], obj: 'self' };

export class LogicVars {
  constructor(app, lg) { this.app = app; this.lg = lg; this.abierto = false; this.el = h('div', { class: 'lgv hidden', role: 'dialog', 'aria-label': 'Variables' }); }
  toggle(v = !this.abierto) { this.abierto = v; this.render(); }
  propias() { const G = this.lg.G; return G ? (G.vars ||= []) : []; }
  globales() { return this.app.settings.game.vars ||= []; }
  guardar() { this.app.changed(); this.lg.changed(true); this.render(); }

  /** cambia el nombre en los bloques que la usan (los de este objeto, o los de toda la escena) */
  renombrar(v, nuevo, global) {
    const viejo = v.n, objs = global ? [...this.app.objects.values()].map(g => g.userData.entity).filter(e => !(e.logic?.vars || []).some(q => q.n === viejo)) : [this.lg.d]; if (global) for (const f of funciones()) if (!(f.vars || []).some(q => q.n === viejo)) objs.push({ logic: f });
    for (const e of objs) for (const n of e.logic?.nodes || []) { if (n.p?.nombre === viejo) n.p.nombre = nuevo; if (n.t === 'cambia_var' && n.p?.value === viejo) n.p.value = nuevo; }
    v.n = nuevo;
  }
  nueva() {
    const t = this.lg.contexto().nombres; let i = 1; while (t.includes('variable' + i)) i++;
    this.propias().push({ n: 'variable' + i, t: 'num', v: 0 }); this.guardar();
  }
  fila(v, global) {
    const lista = global ? this.globales() : this.propias(), app = this.app;
    const sel = (opts, cur, fn, label) => h('select', { 'aria-label': label, onchange: (e) => fn(e.target.value) }, ...opts.map(([k, l]) => h('option', { value: k, selected: k === cur || null }, l)));
    return h('div', { class: 'lgv-f' },
      h('i', { class: 'lgv-c', style: `background:${TIPOS[v.t].color}` }),
      h('input', { type: 'text', class: 'lgv-n', 'aria-label': 'Nombre', value: v.n, onchange: (e) => {
        const n = e.target.value.trim().replace(/\s+/g, '_');
        if (!NOMBRE_VAR.test(n) || /^\d/.test(n)) { app.ui.toast('Usa letras, números y _ (sin empezar con un número)'); return this.render(); }
        if (n !== v.n && lista.some(q => q.n === n)) { app.ui.toast(`Ya existe "${n}"`); return this.render(); }
        this.renombrar(v, n, global); this.guardar();
      } }),
      sel(Object.entries(TIPOS).filter(([k]) => !global || k !== 'obj').map(([k, t]) => [k, t.label]), v.t, (t) => { v.t = t; v.v = structuredClone(INICIAL[t]); this.guardar(); }, 'Tipo'),
      sel([['p', this.lg.d.type === 'funcion' ? 'esta función' : 'este objeto'], ['g', 'todo el juego']], global ? 'g' : 'p', (a) => {
        if ((a === 'g') === global) return;
        if (a === 'g' && v.t === 'obj') { app.ui.toast('Una variable de objeto solo puede ser de este objeto'); return this.render(); }
        const otra = global ? this.propias() : this.globales();
        if (otra.some(q => q.n === v.n)) { app.ui.toast(`Ya existe "${v.n}" ahí`); return this.render(); }
        lista.splice(lista.indexOf(v), 1); otra.push(v); this.guardar();
      }, 'De quién es'),
      h('span', { class: 'lgv-v' }, this.lg.valorInput(v.t, v.t === 'bool' ? valorDe('bool', v.v) : v.v, (x) => { v.v = v.t === 'num' ? parseFloat(x) || 0 : x; this.guardar(); })),
      h('button', { title: 'Poner un bloque que la lee', 'aria-label': 'Poner un bloque que la lee', onclick: () => this.lg.ponerVar(v.n) }, '●＋'),
      h('button', { title: 'Borrar', 'aria-label': 'Borrar', onclick: () => {
        const usos = this.lg.G.nodes.filter(n => n.p?.nombre === v.n).length;
        if (usos && !confirm(`"${v.n}" se usa en ${usos} bloque(s) de aquí. ¿Borrarla igual?`)) return;
        lista.splice(lista.indexOf(v), 1); this.guardar();
      } }, '✕'));
  }
  render() {
    const ver = this.abierto && !!this.lg.G; this.el.classList.toggle('hidden', !ver); if (!ver) return;
    const P = this.propias(), Gl = this.globales(), otras = declaradas(this.app).filter(v => !Gl.some(q => q.n === v.n));
    this.el.replaceChildren(...[
      h('div', { class: 'lgv-h' }, h('b', {}, 'Variables'), h('button', { onclick: () => this.nueva() }, '＋ Nueva'), h('button', { 'aria-label': 'Cerrar', onclick: () => this.toggle(false) }, '✕')),
      ...P.map(v => this.fila(v, false)), ...Gl.map(v => this.fila(v, true)),
      otras.length ? h('p', {}, 'Declaradas en otra escena: ' + otras.map(v => `${v.n} (${TIPOS[v.t].label})`).join(', ')) : null,
      P.length || Gl.length ? null : h('p', {}, 'Todavía no hay variables. Una variable guarda un valor mientras se juega: puntos, si una puerta está abierta, un nombre…')].filter(Boolean));
  }
}
