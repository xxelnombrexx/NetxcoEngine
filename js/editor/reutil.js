// Reutilizar en el editor (v3.26): panel de funciones y mensajes del espacio Lógica, y edición de clases.
// Una clase no tiene un editor aparte: se elige una de sus copias, se pulsa "Editar la clase" y todo lo que se
// cambie en ella (inspector o Lógica) pasa a la clase, a sus clases hijas y a las demás copias.
import { Box3 } from 'three';
import { h, group, btn, bar } from './dom.js';
import { TIPOS } from '../core/logicdata.js';
import { addNode, labelOf } from '../core/logic.js';
import { applyTransform, buildVisual, uid } from '../core/gameobject.js';
import { materialAlCrear } from '../core/materials.js';
import * as R from '../core/reutilizar.js';

const INICIAL = { num: 0, bool: false, text: '', vec: [0, 0, 0], obj: 'self' };
const NOMBRE = /^[^\n:{}"]{1,40}$/;
const plural = (n, uno, otros) => `${n} ${n === 1 ? uno : otros}`;

// ======================= funciones y mensajes =======================
export class PanelFunciones {
  /** vista = el espacio Lógica (LogicView): abre las funciones en el lienzo */
  constructor(app, lg, vista) { this.app = app; this.lg = lg; this.vista = vista; this.abierto = false; this.el = h('div', { class: 'lgv hidden', role: 'dialog', 'aria-label': 'Funciones y mensajes' }); }
  toggle(v = !this.abierto) { this.abierto = v; this.render(); }
  guardar() { this.app.changed(); this.lg.changed(true); this.render(); }
  /** en cuántos bloques se usa (lo que una copia trae de su clase se cuenta una vez, en la clase) */
  usos(si) { let n = 0; for (const [G, , d] of R.grafos(this.app)) { const M = R.clase(d.clase)?.d.logic?.nodes; n += G.nodes.filter(q => si(q) && !M?.some(m => m.id === q.id)).length; } return n; }

  nuevaFuncion() { const f = R.crearFuncion('Función nueva'); this.app.changed(); this.vista.abrirFuncion(f.id); this.toggle(true); }
  nuevoMensaje() { const m = R.crearMensaje('mensaje nuevo'); this.guardar(); return m; }
  /** nombre que se escribe en una fila; devuelve null si no sirve */
  nombre(txt, lista, actual) {
    const n = String(txt || '').trim();
    if (!NOMBRE.test(n)) { this.app.ui.toast('Escribe un nombre corto, sin dos puntos, comillas ni llaves'); return null; }
    if (lista.some(q => q !== actual && q.n.toLowerCase() === n.toLowerCase())) { this.app.ui.toast(`Ya existe "${n}"`); return null; }
    return n;
  }
  entradaNombre(q, lista, listo) {
    return h('input', { type: 'text', class: 'lgv-n', 'aria-label': 'Nombre', value: q.n, onchange: (e) => { const n = this.nombre(e.target.value, lista, q), v = q.n; if (n === null) return this.render(); q.n = n; listo?.(v, n); this.guardar(); } });
  }
  /** fila de un dato (entrada, salida o dato de un mensaje). lado: 'in' | 'out' | 'msj' */
  dato(id, q, lista, lado) {
    return h('div', { class: 'lgv-f lgv-sub' }, h('i', { class: 'lgv-c', style: `background:${TIPOS[q.t].color}` }),
      this.entradaNombre(q, lista, (v, n) => R.renombrarDato(this.app, id, lado, v, n)),
      h('select', { 'aria-label': 'Tipo', onchange: (e) => { q.t = e.target.value; if (lado === 'in') q.v = structuredClone(INICIAL[q.t]); this.guardar(); } }, ...Object.entries(TIPOS).map(([k, t]) => h('option', { value: k, selected: k === q.t || null }, t.label))),
      lado === 'in' ? h('span', { class: 'lgv-v', title: 'Valor si no se escribe otro' }, this.lg.valorInput(q.t, q.v, (x) => { q.v = q.t === 'num' ? parseFloat(x) || 0 : x; this.guardar(); })) : null,
      h('button', { title: 'Borrar', 'aria-label': 'Borrar', onclick: () => { lista.splice(lista.indexOf(q), 1); this.guardar(); } }, '✕'));
  }
  masDato(lista, nombre, txt, conValor) { return h('button', { class: 'lgv-mas', onclick: () => { let i = 1; while (lista.some(q => q.n === nombre + i)) i++; lista.push({ n: nombre + i, t: 'num', ...(conValor ? { v: 0 } : {}) }); this.guardar(); } }, txt); }
  poner(k, t, p = {}) {
    if (!this.lg.G) return this.app.ui.toast('Elige un objeto en la escena o en la Jerarquía');
    const [x, y] = this.lg.spot(), n = addNode(this.lg.G, k, t, x, y); Object.assign(n.p, p); this.lg.sel = n.id; this.guardar();
  }
  borrar(cual, x, usos, que) {
    if (usos && !confirm(`"${x.n}" se usa en ${plural(usos, 'bloque', 'bloques')}. Si borras ${que}, esos bloques dejan de hacer algo. ¿Borrar igual?`)) return;
    R.borrarDe(cual, x.id); if (this.vista.fnId === x.id) this.vista.cerrarFuncion(); this.guardar();
  }
  render() {
    const ver = this.abierto && !this.app.playing; this.el.classList.toggle('hidden', !ver); if (!ver) return;
    const F = R.funciones(), M = R.mensajes(), aqui = R.funcion(this.vista.fnId), kids = [];
    kids.push(h('div', { class: 'lgv-h' }, h('b', {}, aqui ? `Función «${aqui.n}»` : 'Funciones y mensajes'), h('button', { onclick: () => this.nuevaFuncion() }, '＋ Función'), h('button', { onclick: () => this.nuevoMensaje() }, '＋ Mensaje'), h('button', { 'aria-label': 'Cerrar', onclick: () => this.toggle(false) }, '✕')));
    if (aqui) kids.push(h('h4', {}, 'Recibe'), ...aqui.ins.map(q => this.dato(aqui.id, q, aqui.ins, 'in')), this.masDato(aqui.ins, 'dato', '＋ Entrada', true),
      h('h4', {}, 'Entrega'), ...aqui.outs.map(q => this.dato(aqui.id, q, aqui.outs, 'out')), this.masDato(aqui.outs, 'resultado', '＋ Salida'));
    kids.push(h('h4', {}, 'Funciones del proyecto'));
    if (!F.length) kids.push(h('p', {}, 'Una función guarda varios bloques con un nombre, para usarlos en cualquier objeto. Recibe datos y entrega un resultado. Si la cambias, cambia en todos los lugares donde se usa.'));
    for (const f of F) {
      const usos = this.usos(n => n.k === 'fn' && n.t === f.id), ciclo = aqui && R.llama(f.id, aqui.id);
      kids.push(h('div', { class: 'lgv-f' }, h('i', { class: 'lgv-c', style: 'background:#e08a3c' }), this.entradaNombre(f, F), h('small', {}, usos ? plural(usos, 'uso', 'usos') : 'sin usar'),
        f === aqui ? h('small', {}, 'abierta') : h('button', { onclick: () => this.vista.abrirFuncion(f.id) }, 'Abrir'),
        this.lg.G && !ciclo ? h('button', { title: 'Poner un bloque que la usa', onclick: () => this.poner('fn', f.id) }, 'ƒ＋ Usar') : null,
        h('button', { title: 'Borrar', 'aria-label': 'Borrar', onclick: () => this.borrar('funciones', f, usos, 'la función') }, '✕')));
    }
    kids.push(h('h4', {}, 'Mensajes entre objetos'));
    if (!M.length) kids.push(h('p', {}, 'Un mensaje lleva datos de un objeto a otro: por ejemplo, un guardia avisa a los demás dónde vio al jugador.'));
    for (const m of M) {
      const usos = this.usos(n => n.t === 'enviar' && n.p?.mensaje === m.id || n.t === 'recibe' && n.p?.value === m.id);
      kids.push(h('div', { class: 'lgv-f' }, h('i', { class: 'lgv-c', style: 'background:#5cc88a' }), this.entradaNombre(m, M), h('small', {}, usos ? plural(usos, 'uso', 'usos') : 'sin usar'),
        this.lg.G ? h('button', { title: 'Poner un bloque que lo envía', onclick: () => this.poner('hacer', 'enviar', { mensaje: m.id }) }, 'Enviar') : null,
        this.lg.G && !aqui ? h('button', { title: 'Poner un bloque que lo recibe', onclick: () => this.poner('cuando', 'recibe', { value: m.id }) }, 'Recibir') : null,
        h('button', { title: 'Borrar', 'aria-label': 'Borrar', onclick: () => this.borrar('mensajes', m, usos, 'el mensaje') }, '✕')),
        ...m.datos.map(q => this.dato(m.id, q, m.datos, 'msj')), this.masDato(m.datos, 'dato', '＋ Dato'));
    }
    const y = this.el.scrollTop; this.el.replaceChildren(...kids.filter(Boolean)); this.el.scrollTop = y;
  }
}

// ======================= clases =======================
export class Clases {
  constructor(app) {
    this.app = app; this.id = null; this.copia = null;
    this.aviso = h('div', { id: 'clase-modo', class: 'hidden', role: 'status' }); document.getElementById('editor-ui').append(this.aviso);
    app.on('select', (id) => this.elegido(id)); app.on('scene', () => { if (this.id && !this.dato()) this.salir(); });
    app.on('reusar', () => { if (this.id && !R.clase(this.id)) this.salir(); else this.partir(); });
  }
  /** datos de la copia con que se está editando la clase */
  dato() { const d = this.app.objects.get(this.copia)?.userData.entity; return d && d.clase === this.id ? d : null; }
  partir() { const d = this.dato(); this.antes = d ? structuredClone(d) : null; }
  cuantas(id) { let n = 0; const ids = new Set([id]); for (const c of R.clases()) if (R.esDeClase(c.id, id)) ids.add(c.id); for (const _ of R.copias(this.app, ids)) n++; return n; }

  editar(d) {
    const c = R.clase(d?.clase); if (!c) return; if (this.app.playing) return this.app.ui.toast('Detén el juego para editar la clase');
    this.aplicar(); this.id = c.id; this.copia = d.id; this.partir(); this.pintar(); this.app.ui.renderInspector(true);
  }
  salir(avisar = false) {
    if (!this.id) return; this.aplicar(); const c = R.clase(this.id); this.id = this.copia = this.antes = null; this.pintar();
    if (avisar && c) this.app.ui.toast(`Listo. Lo que cambies ahora queda solo en cada copia de «${c.n}»`, 3200);
    this.app.ui.renderInspector(true);
  }
  elegido(id) {
    if (!this.id || id === this.copia) return;
    this.aplicar(); const d = this.app.objects.get(id)?.userData.entity;
    if (d?.clase === this.id) { this.copia = id; this.partir(); this.pintar(); } else this.salir(true);
  }
  /** en la barra de la pestaña Lógica: si lo que se cambia es de esta copia o de la clase */
  chapa(d) {
    const c = R.clase(d.clase); if (!c) return null;
    return this.id === c.id ? h('span', { class: 'lg-clase on' }, `⬡ Editas la clase «${c.n}» (${plural(this.cuantas(c.id), 'copia', 'copias')})`, h('button', { onclick: () => this.salir(true) }, 'Listo'))
      : h('span', { class: 'lg-clase' }, `⬡ Copia de «${c.n}»`, h('button', { onclick: () => this.editar(d) }, 'Editar la clase'));
  }
  pintar() {
    const L = this.app.ui?.ws?.logic; if (L?.isOpen) L.render();
    const c = R.clase(this.id); this.aviso.classList.toggle('hidden', !c); document.body.classList.toggle('clase-on', !!c); if (!c) return;
    const n = this.cuantas(c.id);
    this.aviso.replaceChildren(h('span', {}, '⬡ Editas la clase ', h('b', {}, `«${c.n}»`), `: cambia en ${plural(n, 'copia', 'copias')}`), h('button', { class: 'abtn mini blue', onclick: () => this.salir(true) }, 'Listo'));
  }
  /** cambió algo en el editor (lo llama app.changed): si se edita una clase, se le pasa en un momento */
  tocado() { if (!this.id || this.app.playing) return; clearTimeout(this._t); this._t = setTimeout(() => this.aplicar(), 160); }
  aplicar() {
    clearTimeout(this._t); this._t = null; const d = this.dato(); if (!d || !this.antes || this.app.playing) return;
    const rutas = R.diferencias(d, this.antes); if (!rutas.length) return;
    const tocados = R.subirAClase(this.app, d, rutas); this.partir(); this.rehacer(tocados.filter(id => id !== d.id));
  }
  /** vuelve a armar en la escena las copias que cambiaron */
  async rehacer(ids) {
    for (const id of ids) { const g = this.app.objects.get(id); if (!g) continue; const d = g.userData.entity; await buildVisual(g, d); applyTransform(g, d); this.app.applyVisibility(g); }
    if (ids.length) { this.app.engine.invalidate(); this.app.changed(); }
  }

  crear(d, padre = null) {
    const p = R.clase(padre), n = prompt(p ? `Nombre de la clase que nace de «${p.n}»` : 'Nombre de la clase', p ? '' : d.name); if (!n?.trim()) return null;
    const g = this.app.objects.get(d.id); this.aplicar();
    const c = R.crearClase({ ...d, baseY: g ? baseDe(g) : undefined }, n.trim(), padre); d.clase = c.id; delete d.ajustes;
    this.app.changed(); this.app.emit('scene'); this.app.ui.toast(`Clase «${c.n}» creada. Está en Recursos › Clases`, 3200); return c;
  }
  /** la elige en la escena para editarla; si no hay ninguna copia a mano, la coloca */
  async abrir(c) {
    const d = [...this.app.objects.values()].map(g => g.userData.entity).find(e => e.clase === c.id);
    if (d) { this.app.select(d.id); this.app.ui.open('inspector'); return this.editar(d); }
    this.colocar(c, (x) => this.editar(x));
  }
  colocar(c, luego) {
    this.app.ui.place(c.n, async (pt) => { const d = R.copiaDe(c, uid()); d.pos = [pt.x, pt.y + (c.alto ?? 0), pt.z]; await this.app.addEntity(d, { select: true }); luego?.(d); });
  }
  borrar(c) {
    const n = this.cuantas(c.id), H = R.hijas(c.id).length;
    if (!confirm(`¿Borrar la clase «${c.n}»?` + (n ? ` Sus copias quedan en la escena como objetos sueltos.` : '') + (H ? ' Las clases que nacen de ella se conservan.' : ''))) return;
    if (this.id === c.id) this.salir(); R.borrarClase(this.app, c.id); this.app.changed(); this.app.emit('scene');
  }
  renombrar(c) { const n = prompt('Nuevo nombre', c.n); if (!n?.trim()) return; c.n = R.nombreLibre('clases', n.trim(), c); this.app.changed(); this.app.emit('scene'); this.pintar(); }

  /** grupo del inspector de una copia */
  grupo(d) {
    const c = R.clase(d.clase); if (!c) return null; const app = this.app, padre = R.clase(c.padre), editando = this.id === c.id;
    const lista = h('div', { class: 'cl-aj' }), fin = () => { app.changed(); app.emit('entity', d.id); app.ui.renderInspector(true); const L = app.ui.ws?.logic; if (L?.isOpen) { L._loaded = null; L.tick(); } };
    let firma = null;
    const pinta = () => {
      const rutas = R.diferencias(d, c.d), f = rutas.join('\n'); if (f === firma) return; firma = f;
      const G = new Map(); for (const k of rutas) { const t = R.decirRuta(k, d, labelOf); G.has(t) ? G.get(t).push(k) : G.set(t, [k]); }
      const solo = rutas.length ? h('p', { class: 'dim' }, 'Ajustado solo en esta copia:') : h('p', { class: 'dim' }, 'Esta copia es igual a su clase.');
      lista.replaceChildren(solo, ...[...G].slice(0, 40).map(([t, ks]) => h('div', { class: 'cl-f' }, h('span', { title: t }, t),
        btn('↺ Quitar', () => { R.volverAClase(d, ks); this.partir(); this.rehacer([d.id]).then(fin); }, 'mini'), btn('A la clase', () => { const q = R.subirAClase(app, d, ks); this.partir(); this.rehacer(q).then(fin); }, 'mini'))),
        rutas.length > 1 ? bar(btn('↺ Quitar todo', () => { R.volverAClase(d); this.partir(); this.rehacer([d.id]).then(fin); }), btn('Llevar todo a la clase', () => { const q = R.subirAClase(app, d); this.partir(); this.rehacer(q).then(fin); })) : '');
    };
    const mira = () => { if (!lista.isConnected) return; pinta(); setTimeout(mira, 700); };   // se actualiza mientras se ve
    if (!editando) { pinta(); setTimeout(mira, 700); }
    const hermanas = this.cuantas(c.id);
    return group('⬡ Clase', h('p', { class: 'muted' }, h('b', {}, `«${c.n}»`), padre ? ` · nace de «${padre.n}»` : '', ` · ${plural(hermanas, 'copia', 'copias')} en el proyecto`),
      bar(editando ? btn('✓ Listo', () => this.salir(true), 'blue') : btn('✎ Editar la clase', () => this.editar(d), 'blue'), btn('Nueva a partir de esta', () => { if (this.crear(d, c.id)) app.ui.renderInspector(true); }),
        btn('Soltar', () => { if (!confirm(`¿Soltar "${d.name}"? Queda igual, pero deja de cambiar con la clase «${c.n}».`)) return; if (editando) this.salir(); delete d.clase; delete d.ajustes; fin(); })),
      editando ? h('p', { class: 'dim' }, 'Lo que cambies en este objeto pasa a la clase y a todas sus copias. La posición y el giro son de cada copia.') : lista);
  }
}
const baseDe = (g) => { const b = new Box3().setFromObject(g); return b.isEmpty() ? g.position.y : b.min.y; };

/** lo que lleva un prefab para funcionar en otro proyecto: su clase, sus funciones y sus mensajes */
export function empacar(d) { return R.dependencias(d.logic, d.clase); }
export function desempacar(d, dep) { for (const c of R.traer(dep)) materialAlCrear(c.d); if (d.clase && !R.clase(d.clase)) { delete d.clase; delete d.ajustes; } }
