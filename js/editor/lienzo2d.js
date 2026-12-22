// Lienzo 2D (v3.15), espacio "Lienzo 2D". Dos modos:
//   Dibujo — imágenes con capas (lápiz, pincel, borrador, relleno, gotero, línea, rectángulo,
//            elipse, mover, texto, mano), modos de mezcla, opacidad, capas de texto con estilo
//            (contorno, sombra, degradado, brillo, pixelado) y ventana de tiempo para videos.
//   Fuente — letras dibujadas en una rejilla que se guardan como fuente .ttf de verdad.
// v3.21: Clonar (Ctrl/Alt + clic marca el origen y se pinta la copia en otro lugar). El Lienzo 2D es para sprites,
// gráficos de UI e imágenes sueltas; las texturas de los objetos 3D se pintan en el Editor de texturas.
// Todo botón pasa por act(): si algo falla, avisa y el panel se vuelve a dibujar entero.
import { h } from './dom.js';
import { assets } from '../core/assets.js';
import * as LZ from '../core/lienzo.js';
import { crearTTF, fuenteNueva, desdeFuente, JUEGOS, TODOS } from '../core/ttf.js';
import { mando } from '../core/gamepad.js';
import { BUILTIN_FONTS } from '../ui/model.js';
import { registerFonts, fontOptions, recargarFuente } from '../ui/canvas.js';
import { aCanvas } from '../core/render.js';

const HERR = [['lapiz', '✏', 'Lápiz (píxeles duros)'], ['pincel', '🖌', 'Pincel suave'], ['borrador', '⌫', 'Borrador'], ['clonar', '⧉', 'Clonar (Ctrl/Alt + clic: origen)'], ['relleno', '🪣', 'Relleno'], ['gotero', '💧', 'Gotero (tomar color)'], ['linea', '／', 'Línea'], ['rect', '▭', 'Rectángulo'], ['elipse', '◯', 'Elipse'], ['mover', '✥', 'Mover capa'], ['texto', 'T', 'Texto (toca donde va)'], ['mano', '✋', 'Mano (mover la vista)']];
const PALETA = ['#000000', '#ffffff', '#7f7f7f', '#c3c3c3', '#e0383e', '#ff9a1a', '#ffcf3a', '#4caf50', '#2f6fb0', '#3d7bff', '#6a4fb0', '#ff6fb5', '#7a4a2a', '#1d3b2a', '#0b1e3a', '#f2e6c9'];
const KEY = 'nextco_lienzo2d';
const MEM_DESHACER = { alto: 96e6, medio: 64e6, bajo: 32e6, seguro: 12e6 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const H0 = (T) => T.herr;
const pref = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export class Lienzo2D {
  constructor(app) {
    this.app = app; this.isOpen = false;
    const P = pref();
    this.modo = 'dibujo'; this.herr = HERR.some(x => x[0] === P.herr) ? P.herr : 'pincel';
    this.op = { tam: 12, opacidad: 1, dureza: 0.6, relleno: false, grosor: 4, tolerancia: 24, todo: false, clonModo: 'alineado', clonDe: 'capa', ...(P.op || {}) };
    this.clon = { src: null, off: null, armado: false };   // Clonar: punto de origen y desfase
    this.color = /^#[0-9a-f]{6}$/i.test(P.color) ? P.color : '#ffffff'; this.recientes = P.recientes || [];
    this.doc = null; this.docId = null; this.capaSel = 0; this.sucio = false;
    this.zoom = 1; this.ox = 0; this.oy = 0; this.undo = []; this.redo = []; this.ref = null;
    this.fuente = null; this.fuenteId = null; this.glifo = 'A'; this.fUndo = []; this.clipG = null; this.fHerr = 'lapiz';
    this.el = h('div', { id: 'lienzo2d', class: 'hidden', 'aria-label': 'Lienzo 2D' });
    document.getElementById('editor-ui').append(this.el);
    this.bar = h('div', { class: 'lz-bar' });
    this.tools = h('div', { class: 'lz-tools' });
    this.cv = h('canvas', { class: 'lz-cv' });
    this.info = h('div', { class: 'lz-info' });
    this.view = h('div', { class: 'lz-view' }, this.cv, this.info);
    this.side = h('div', { class: 'lz-side' });
    this.main = h('div', { class: 'lz-main' }, this.tools, this.view, this.side);
    this.el.append(this.bar, this.main);
    this.cache = LZ.lienzoCanvas(1, 1); this._compSucio = true;
    this.eventos();
    // teclado: mientras el lienzo está abierto, las teclas son suyas (Ctrl+Z no deshace la escena 3D)
    const ATAJOS = { p: 'lapiz', b: 'pincel', e: 'borrador', g: 'relleno', i: 'gotero', l: 'linea', u: 'rect', o: 'elipse', v: 'mover', t: 'texto', h: 'mano' };
    addEventListener('keydown', (e) => {
      if (!this.isOpen || this.app.playing || /^F\d+$/.test(e.key) || e.target.closest?.('input,textarea,select,[contenteditable],.nx-dialogo')) return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey, F = this.modo === 'fuente';
      if (ctrl && k === 'z') { e.preventDefault(); this.act(() => F ? this.fDeshacer() : e.shiftKey ? this.rehacer() : this.deshacer()); }
      else if (ctrl && k === 'y') { e.preventDefault(); if (!F) this.act(() => this.rehacer()); }
      else if (ctrl && k === 's') { e.preventDefault(); this.act(() => F ? this.guardarFuente() : this.guardar()); }
      else if (!ctrl && !F && ATAJOS[k]) { this.herr = ATAJOS[k]; this.guardarPref(); this.act(() => this.render()); }
      else if (!ctrl && !F && (k === '+' || k === '=')) this.zoomPor(1.5);
      else if (!ctrl && !F && k === '-') this.zoomPor(1 / 1.5);
      else if (!ctrl && !F && k === '0') this.encajar();
      else if (!ctrl && !F && (k === '[' || k === ']')) { this.op.tam = clamp(Math.round(this.op.tam * (k === ']' ? 1.25 : 0.8)), 1, 200); this.guardarPref(); this.act(() => this.lateral()); }
      else if (k !== 'escape' && k !== 'tab') return void e.stopImmediatePropagation();
      e.stopImmediatePropagation();
    }, true);
    new ResizeObserver(() => { if (this.isOpen) this.pintarVista(); }).observe(this.view);
  }
  guardarPref() { try { localStorage.setItem(KEY, JSON.stringify({ herr: this.herr, op: this.op, color: this.color, recientes: this.recientes.slice(0, 10) })); } catch { /* */ } }
  act(fn) { try { const r = fn(); if (r?.catch) r.catch(e => this.fallo(e)); } catch (e) { this.fallo(e); } }
  fallo(e) { console.error(e); window.nxLog?.('lienzo falló', e?.message || String(e)); this.app.ui.toast('No se pudo: ' + (e?.message || e)); try { this.render(); } catch { /* */ } }
  btn(txt, fn, { t = '', on = false, cls = '', dis = false } = {}) { return h('button', { class: (on ? 'on ' : '') + cls, title: t, 'aria-label': t || txt, disabled: dis || null, onclick: () => this.act(fn) }, txt); }
  get nivel() { return this.app.engine.nivel || 'medio'; }
  get capa() { return this.doc?.capas[this.capaSel] || null; }

  async open() {
    if (this.isOpen) return;
    this.isOpen = true; this.el.classList.remove('hidden'); document.body.classList.add('lz-on');
    await registerFonts().catch(() => {});
    if (!this.doc) {
      const ult = LZ.listaDocs()[0];
      if (ult) { try { await this.abrir(ult.id); } catch (e) { console.warn(e); this.doc = null; } }
      if (!this.doc) { this.doc = LZ.docNuevo('Lienzo 1', 512, 512); this.docId = null; this.sucio = true; }
      this.capaSel = this.doc.capas.length - 1;
    }
    this.render(); requestAnimationFrame(() => this.encajar());
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false; this.el.classList.add('hidden'); document.body.classList.remove('lz-on');
    this.trazo = null;
    if (this.sucio && this.doc) this.guardar(true).catch(e => console.warn(e));
    if (this.fSucio && this.fuente) this.guardarFuente(true).catch(e => console.warn(e));
  }

  // ------------------------------------------------------------ dibujar el panel
  render() {
    if (!this.isOpen) return;
    this.el.dataset.modo = this.modo;
    if (this.modo === 'fuente') return this.renderFuente();
    this.barra(); this.herramientas(); this.lateral(); this.recomponer();
  }
  barra() {
    const docs = LZ.listaDocs();
    const sel = h('select', { title: 'Lienzos guardados', onchange: (e) => this.act(async () => { const id = e.target.value; if (!id) return; if (this.sucio) await this.guardar(true); await this.abrir(id); this.render(); this.encajar(); }) },
      h('option', { value: '', selected: !this.docId || null }, this.docId ? '—' : (this.doc?.nombre || 'Lienzo') + ' (sin guardar)'),
      ...docs.map(d => h('option', { value: d.id, selected: d.id === this.docId || null }, d.name.replace(/\.lienzo$/, ''))));
    this.bar.replaceChildren(
      h('div', { class: 'lz-seg' }, this.btn('Dibujo', () => { this.modo = 'dibujo'; this.render(); this.encajar(); }, { on: this.modo === 'dibujo' }), this.btn('Fuente', () => this.abrirModoFuente(), { on: this.modo === 'fuente' })),
      h('span', { class: 'lz-sep' }), sel,
      this.btn('＋ Nuevo', () => this.dialogoNuevo(), { t: 'Lienzo nuevo' }),
      this.btn('💾', () => this.guardar(), { t: 'Guardar el lienzo (con sus capas)', on: this.sucio }),
      this.btn('🖼 A Archivos', () => this.exportar(), { t: 'Guardar la imagen aplanada como PNG en Archivos (para texturas y sprites)' }),
      this.btn('⬇', () => this.descargar(), { t: 'Descargar PNG' }),
      this.btn('🎬 Ref.', () => this.alternarRef(), { t: 'Ver el último render debajo, como guía (no se guarda)', on: !!this.ref }),
      h('span', { class: 'lz-sep' }),
      this.btn('↶', () => this.deshacer(), { t: 'Deshacer', dis: !this.undo.length }),
      this.btn('↷', () => this.rehacer(), { t: 'Rehacer', dis: !this.redo.length }),
      h('span', { class: 'lz-sep' }),
      this.btn('−', () => this.zoomPor(1 / 1.5), { t: 'Alejar' }), this.btn('+', () => this.zoomPor(1.5), { t: 'Acercar' }),
      this.btn('⤢', () => this.encajar(), { t: 'Ver todo' }), this.btn('1:1', () => { this.zoom = 1; this.centrar(); }, { t: 'Tamaño real' }));
  }
  herramientas() {
    this.tools.replaceChildren(...HERR.map(([k, ic, t]) => h('button', { class: 'lz-tool' + (k === this.herr ? ' on' : ''), title: t, 'aria-label': t, onclick: () => this.act(() => { this.herr = k; this.guardarPref(); this.herramientas(); this.lateral(); this.pintarVista(); }) }, ic)),
      h('button', { class: 'lz-color', title: 'Color', style: `background:${this.color}`, onclick: () => this.side.querySelector('input[type=color]')?.click() }));
  }
  fila(lab, ...c) { return h('div', { class: 'lz-row' }, h('label', {}, lab), h('div', { class: 'lz-ctl' }, ...c)); }
  rango(obj, k, min, max, step, fmt = (v) => v, alCambiar = null) {
    const out = h('output', {}, fmt(obj[k]));
    return [h('input', { type: 'range', min, max, step, value: obj[k], oninput: (e) => this.act(() => { obj[k] = +e.target.value; out.textContent = fmt(obj[k]); alCambiar?.(false); }), onchange: () => this.act(() => alCambiar?.(true)) }), out];
  }
  lateral() {
    const S = this.side, o = this.op, c = this.capa;
    const sec = (t, ...k) => h('details', { class: 'lz-sec', open: true }, h('summary', {}, t), ...k.filter(Boolean));
    const opPref = () => this.guardarPref();
    const herrOps = [];
    if (this.herr === 'clonar') herrOps.push(
      h('p', { class: 'lz-hint' }, this.clon.src ? 'Pinta donde quieres la copia. El círculo amarillo muestra de dónde se copia.' : 'Primero marca el punto que se copia (Ctrl + clic, Alt + clic o «Elegir origen»). Después pinta donde va la copia.'),
      h('div', { class: 'lz-acts' }, this.btn(this.clon.armado ? '◎ Toca el origen…' : '◎ Elegir origen', () => { this.clon.armado = !this.clon.armado; this.lateral(); if (this.clon.armado) this.app.ui.toast('Toca el punto que quieres copiar'); }, { on: this.clon.armado }),
        this.clon.src ? this.btn('Reiniciar desfase', () => { this.clon.off = null; this.app.ui.toast('El próximo trazo vuelve a empezar en el origen'); this.pintarVista(); }) : null),
      this.fila('Modo', h('select', { onchange: (e) => this.act(() => { o.clonModo = e.target.value; this.clon.off = null; opPref(); }) }, ...[['alineado', 'Alineado'], ['fijo', 'Fijo (cada trazo desde el origen)']].map(([v, t]) => h('option', { value: v, selected: o.clonModo === v || null }, t)))),
      this.fila('Copiar de', h('select', { onchange: (e) => this.act(() => { o.clonDe = e.target.value; opPref(); }) }, ...[['capa', 'Esta capa'], ['todo', 'Lo visible (todas)']].map(([v, t]) => h('option', { value: v, selected: o.clonDe === v || null }, t)))));
    if (['lapiz', 'pincel', 'borrador', 'clonar'].includes(this.herr)) herrOps.push(this.fila('Tamaño', ...this.rango(o, 'tam', 1, 200, 1, v => v + ' px', opPref)), this.fila('Opacidad', ...this.rango(o, 'opacidad', 0.05, 1, 0.05, v => Math.round(v * 100) + ' %', opPref)));
    if (['pincel', 'borrador', 'clonar'].includes(this.herr)) herrOps.push(this.fila('Dureza', ...this.rango(o, 'dureza', 0, 1, 0.05, v => Math.round(v * 100) + ' %', opPref)));
    if (['linea', 'rect', 'elipse'].includes(this.herr)) herrOps.push(this.fila('Grosor', ...this.rango(o, 'grosor', 1, 64, 1, v => v + ' px', opPref)), this.fila('Opacidad', ...this.rango(o, 'opacidad', 0.05, 1, 0.05, v => Math.round(v * 100) + ' %', opPref)));
    if (['rect', 'elipse'].includes(this.herr)) herrOps.push(h('label', { class: 'lz-chk' }, h('input', { type: 'checkbox', checked: o.relleno || null, onchange: (e) => { o.relleno = e.target.checked; opPref(); } }), 'Relleno'));
    if (this.herr === 'relleno') herrOps.push(this.fila('Tolerancia', ...this.rango(o, 'tolerancia', 0, 255, 1, v => v, opPref)), h('label', { class: 'lz-chk' }, h('input', { type: 'checkbox', checked: o.todo || null, onchange: (e) => { o.todo = e.target.checked; opPref(); } }), 'Mirar todas las capas'));
    if (this.herr === 'texto') herrOps.push(h('p', { class: 'lz-hint' }, 'Toca el lienzo donde va el texto. Después escribe y dale estilo abajo, en la capa.'));
    if (this.herr === 'mover') herrOps.push(h('p', { class: 'lz-hint' }, 'Arrastra para mover la capa elegida (o el texto).'));
    if (this.herr === 'mano') herrOps.push(h('p', { class: 'lz-hint' }, 'Arrastra para mover la vista. Con dos dedos también se mueve y se hace zoom.'));
    const colorIn = h('input', { type: 'color', value: this.color, onchange: (e) => this.act(() => this.ponerColor(e.target.value)) });
    S.replaceChildren(
      sec(HERR.find(x => x[0] === this.herr)?.[2] || 'Herramienta', ...herrOps),
      sec('Color', h('div', { class: 'lz-colrow' }, colorIn, h('code', {}, this.color)),
        h('div', { class: 'lz-pal' }, ...[...this.recientes.slice(0, 8), ...PALETA].filter((v, i, a) => a.indexOf(v) === i).slice(0, 24).map(col => h('button', { class: 'lz-sw' + (col === this.color ? ' on' : ''), style: `background:${col}`, title: col, 'aria-label': 'Color ' + col, onclick: () => this.act(() => this.ponerColor(col)) })))),
      sec(`Capas (${this.doc?.capas.length || 0})`, this.listaCapas(),
        h('div', { class: 'lz-acts' },
          this.btn('＋ Capa', () => this.nuevaCapa('pixel'), { t: 'Capa de píxeles nueva' }),
          this.btn('＋ T', () => this.nuevaCapa('texto'), { t: 'Capa de texto nueva' }),
          this.btn('＋ 🖼', () => this.elegirImagen(), { t: 'Imagen de Archivos o del aparato como capa' }),
          this.btn('⧉', () => this.duplicarCapa(), { t: 'Duplicar capa', dis: !c }),
          this.btn('⤓', () => this.combinarAbajo(), { t: 'Combinar con la de abajo', dis: !c || this.capaSel === 0 }),
          this.btn('↑', () => this.moverCapa(1), { t: 'Subir', dis: !c || this.capaSel >= this.doc.capas.length - 1 }),
          this.btn('↓', () => this.moverCapa(-1), { t: 'Bajar', dis: !c || this.capaSel === 0 }),
          this.btn('🗑', () => this.borrarCapa(), { t: 'Borrar capa', dis: !c || this.doc.capas.length <= 1 }))),
      c ? this.propsCapa(c) : null,
      h('p', { class: 'lz-hint lz-para' }, 'Lienzo 2D: sprites, gráficos de la interfaz e imágenes sueltas. Las texturas de los objetos 3D se pintan en el espacio Texturas (editor de texturas).'));
  }
  listaCapas() {
    const L = h('div', { class: 'lz-capas' });
    const capas = this.doc?.capas || [];
    for (let i = capas.length - 1; i >= 0; i--) {   // la de arriba primero, como se ven
      const c = capas[i];
      L.append(h('div', { class: 'lz-capa' + (i === this.capaSel ? ' sel' : ''), onclick: () => this.act(() => { this.capaSel = i; this.lateral(); this.pintarVista(); }) },
        h('button', { class: 'lz-ojo' + (c.visible ? '' : ' off'), title: c.visible ? 'Ocultar' : 'Mostrar', onclick: (e) => { e.stopPropagation(); this.act(() => { this.antesEstructura(); c.visible = !c.visible; this.marcar(); this.lateral(); }); } }, c.visible ? '●' : '○'),
        h('span', { class: 'lz-tipo' }, c.tipo === 'texto' ? 'T' : '▦'),
        h('span', { class: 'lz-nom' }, c.nombre),
        c.video && (c.video.desde || c.video.hasta !== '' || c.video.fundido) ? h('span', { class: 'lz-tipo', title: 'Tiene tiempo de video' }, '⏱') : null,
        c.modo !== 'normal' ? h('span', { class: 'lz-tipo' }, LZ.MODO_NOMBRES[c.modo]?.slice(0, 4)) : null));
    }
    return L;
  }
  propsCapa(c) {
    const sec = (t, ...k) => h('details', { class: 'lz-sec', open: true }, h('summary', {}, t), ...k.filter(Boolean));
    const cambio = (fin) => { this.marcar(); if (fin) this.lateral(); };
    const porFin = (fn) => (fin) => { if (fin) { this.antesEstructura(); } fn?.(); cambio(fin); };
    const out = [
      this.fila('Nombre', h('input', { type: 'text', value: c.nombre, onchange: (e) => this.act(() => { this.antesEstructura(); c.nombre = e.target.value.slice(0, 40) || c.nombre; cambio(true); }) })),
      this.fila('Opacidad', ...this.rango(c, 'opacidad', 0, 1, 0.01, v => Math.round(v * 100) + ' %', (fin) => cambio(fin))),
      this.fila('Mezcla', h('select', { onchange: (e) => this.act(() => { this.antesEstructura(); c.modo = e.target.value; cambio(true); }) }, ...Object.entries(LZ.MODO_NOMBRES).map(([k, t]) => h('option', { value: k, selected: k === c.modo || null }, t)))),
    ];
    if (c.tipo === 'texto') {
      const T = c.texto, lista = [...BUILTIN_FONTS, ...fontOptions().filter(f => !BUILTIN_FONTS.some(b => b.value === f.value))];
      const tc = (fin) => { this.marcar(); if (fin) this.lateral(); };
      out.push(
        h('textarea', { class: 'lz-texto', rows: 2, value: T.contenido, oninput: (e) => this.act(() => { T.contenido = e.target.value; this.marcar(); }), onchange: () => this.act(() => { this.antesEstructura(); this.lateral(); }) }),
        this.fila('Fuente', h('select', { onchange: (e) => this.act(() => { if (e.target.value === '*') return this.importarFuente(); this.antesEstructura(); T.fuente = e.target.value; tc(true); }) }, ...lista.map(f => h('option', { value: f.value, selected: f.value === T.fuente || null }, f.label)), h('option', { value: '*' }, '＋ Importar fuente (.ttf, .otf)…'))),
        this.fila('Tamaño', ...this.rango(T, 'tam', 6, 400, 1, v => v + ' px', tc)),
        this.fila('Color', h('input', { type: 'color', value: T.color, onchange: (e) => this.act(() => { this.antesEstructura(); T.color = e.target.value; tc(true); }) })),
        h('div', { class: 'lz-acts' },
          this.btn('N', () => { this.antesEstructura(); T.negrita = !T.negrita; tc(true); }, { on: T.negrita, t: 'Negrita' }),
          this.btn('K', () => { this.antesEstructura(); T.cursiva = !T.cursiva; tc(true); }, { on: T.cursiva, t: 'Cursiva' }),
          ...[['izquierda', '⇤'], ['centro', '↔'], ['derecha', '⇥']].map(([k, ic]) => this.btn(ic, () => { this.antesEstructura(); const b = LZ.cajaTexto(c); T.alinear = k; c.x = k === 'izquierda' ? b.x : k === 'centro' ? b.x + b.w / 2 : b.x + b.w; tc(true); }, { on: T.alinear === k, t: 'Alinear ' + k })),
          this.btn('▦', () => { this.antesEstructura(); T.pixelado = !T.pixelado; tc(true); }, { on: T.pixelado, t: 'Pixelado (sin suavizado, estilo retro)' })),
        this.fila('Interlineado', ...this.rango(T, 'interlineado', 0.6, 3, 0.05, v => (+v).toFixed(2), tc)),
        this.fila('Espaciado', ...this.rango(T, 'espaciado', -10, 60, 1, v => v + ' px', tc)),
        this.estilo('Contorno', T.contorno, [['color', 'color'], ['ancho', 'rango', 1, 40, 1]], tc),
        this.estilo('Sombra', T.sombra, [['color', 'color'], ['x', 'rango', -60, 60, 1], ['y', 'rango', -60, 60, 1], ['desenfoque', 'rango', 0, 60, 1]], tc),
        this.estilo('Degradado', T.degradado, [['color2', 'color']], tc),
        this.estilo('Brillo', T.brillo, [['color', 'color'], ['fuerza', 'rango', 1, 80, 1]], tc),
        this.btn('Pasar a píxeles', () => this.rasterizar(), { t: 'Convierte el texto en una capa de píxeles para pintarla encima' }));
    }
    // ventana de tiempo para componer videos
    const V = c.video || (c.video = { desde: 0, hasta: '', fundido: 0 });
    out.push(sec('Tiempo en video',
      h('p', { class: 'lz-hint' }, 'Cuando el lienzo va encima de una animación (Render › Salida › Lienzo encima), la capa aparece solo en este tramo.'),
      this.fila('Desde (s)', h('input', { type: 'number', min: 0, step: 0.1, value: V.desde ?? 0, onchange: (e) => this.act(() => { const v = +e.target.value; V.desde = isFinite(v) ? Math.max(0, v) : 0; cambio(true); }) })),
      this.fila('Hasta (s)', h('input', { type: 'number', min: 0, step: 0.1, value: V.hasta ?? '', placeholder: 'hasta el final', onchange: (e) => this.act(() => { const v = e.target.value === '' ? '' : +e.target.value; V.hasta = v === '' || !isFinite(v) ? '' : Math.max(0, v); cambio(true); }) })),
      this.fila('Fundido (s)', h('input', { type: 'number', min: 0, step: 0.1, value: V.fundido ?? 0, onchange: (e) => this.act(() => { const v = +e.target.value; V.fundido = isFinite(v) ? Math.max(0, v) : 0; cambio(true); }) }))));
    return h('details', { class: 'lz-sec', open: true }, h('summary', {}, 'Capa «' + c.nombre + '»'), ...out);
  }
  estilo(titulo, E, campos, tc) {
    const cont = [h('label', { class: 'lz-chk' }, h('input', { type: 'checkbox', checked: E.on || null, onchange: (e) => this.act(() => { this.antesEstructura(); E.on = e.target.checked; tc(true); }) }), titulo)];
    if (E.on) for (const [k, tipo, a, b, s] of campos) {
      if (tipo === 'color') cont.push(h('input', { type: 'color', value: E[k], title: titulo + ' color', onchange: (e) => this.act(() => { this.antesEstructura(); E[k] = e.target.value; tc(true); }) }));
      else cont.push(h('span', { class: 'lz-mini' }, h('i', {}, k), ...this.rango(E, k, a, b, s, v => v, tc)));
    }
    return h('div', { class: 'lz-estilo' }, ...cont);
  }

  // ------------------------------------------------------------ vista
  recomponer() { this._compSucio = true; this.pintarVista(); }
  marcar() { this.sucio = true; this.recomponer(); }
  componerCache() {
    if (!this.doc) return;
    if (this.cache.width !== this.doc.w || this.cache.height !== this.doc.h) { this.cache.width = this.doc.w; this.cache.height = this.doc.h; }
    const x = this.cache.getContext('2d'); x.clearRect(0, 0, this.doc.w, this.doc.h);
    const T = this.trazo;
    LZ.componer(this.doc, { destino: this.cache, extra: T && T.buffer ? { capa: T.capa, dibujar: (ctx) => { ctx.globalAlpha *= T.opacidad; ctx.drawImage(T.buffer, 0, 0); } } : null });
    this._compSucio = false;
  }
  pintarVista() {
    if (!this.isOpen || this.modo !== 'dibujo' || this._rafV) return;
    this._rafV = requestAnimationFrame(() => {
      this._rafV = 0;
      if (!this.doc) return;
      if (this._compSucio) this.componerCache();
      const r = this.view.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1;
      const W = Math.max(1, r.width / z), H = Math.max(1, r.height / z), dpr = Math.min(2, devicePixelRatio || 1);
      if (this.cv.width !== Math.round(W * dpr) || this.cv.height !== Math.round(H * dpr)) { this.cv.width = Math.round(W * dpr); this.cv.height = Math.round(H * dpr); }
      const x = this.cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
      x.fillStyle = '#1b1c1f'; x.fillRect(0, 0, W, H);
      const dw = this.doc.w * this.zoom, dh = this.doc.h * this.zoom;
      // tablero de transparencia
      x.save(); x.beginPath(); x.rect(this.ox, this.oy, dw, dh); x.clip();
      const T = 10; for (let j = Math.floor(Math.max(0, -this.oy) / T); j * T < Math.min(dh, H - this.oy); j++) for (let i = Math.floor(Math.max(0, -this.ox) / T); i * T < Math.min(dw, W - this.ox); i++) { x.fillStyle = (i + j) % 2 ? '#3a3a3e' : '#2c2c30'; x.fillRect(this.ox + i * T, this.oy + j * T, T, T); }
      if (this.ref) { x.globalAlpha = 0.5; x.imageSmoothingEnabled = true; x.drawImage(this.ref, this.ox, this.oy, dw, dh); x.globalAlpha = 1; }
      x.imageSmoothingEnabled = this.zoom < 2;
      x.drawImage(this.cache, this.ox, this.oy, dw, dh);
      x.restore();
      // rejilla de píxeles
      if (this.zoom >= 10) { x.strokeStyle = 'rgba(255,255,255,.08)'; x.lineWidth = 1; x.beginPath(); for (let i = Math.max(0, Math.floor(-this.ox / this.zoom)); i <= Math.min(this.doc.w, (W - this.ox) / this.zoom); i++) { const px = Math.round(this.ox + i * this.zoom) + 0.5; x.moveTo(px, Math.max(0, this.oy)); x.lineTo(px, Math.min(H, this.oy + dh)); } for (let j = Math.max(0, Math.floor(-this.oy / this.zoom)); j <= Math.min(this.doc.h, (H - this.oy) / this.zoom); j++) { const py = Math.round(this.oy + j * this.zoom) + 0.5; x.moveTo(Math.max(0, this.ox), py); x.lineTo(Math.min(W, this.ox + dw), py); } x.stroke(); }
      x.strokeStyle = '#000'; x.strokeRect(this.ox - 0.5, this.oy - 0.5, dw + 1, dh + 1);
      // caja de la capa de texto elegida
      const c = this.capa;
      if (c?.tipo === 'texto' && c.visible) { const b = LZ.cajaTexto(c); x.setLineDash([4, 3]); x.strokeStyle = '#ff9a1a'; x.strokeRect(this.ox + b.x * this.zoom - 2, this.oy + b.y * this.zoom - 2, b.w * this.zoom + 4, b.h * this.zoom + 4); x.setLineDash([]); }
      if (this.padVisible()) {   // pincel del mando
        const P = this.pc, sx = this.ox + P.x * this.zoom, sy = this.oy + P.y * this.zoom, herr = this.trazo?.herr || this.herr;
        const r = ['lapiz', 'pincel', 'borrador', 'clonar'].includes(herr) ? Math.max(3, this.op.tam * this.zoom / 2 * (this.trazo?.presion ?? 1)) : 6;
        x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.65)'; x.beginPath(); x.arc(sx, sy, r, 0, 7); x.stroke();
        x.lineWidth = 1.5; x.strokeStyle = herr === 'borrador' ? '#ff6f6f' : '#fff'; x.beginPath(); x.arc(sx, sy, r, 0, 7); x.stroke();
        x.beginPath(); x.moveTo(sx - 5, sy); x.lineTo(sx + 5, sy); x.moveTo(sx, sy - 5); x.lineTo(sx, sy + 5); x.stroke();
        if (herr !== 'borrador' && herr !== 'mano' && herr !== 'mover') { x.fillStyle = this.color; x.strokeStyle = '#000'; x.lineWidth = 1; x.beginPath(); x.arc(sx + r + 7, sy - r - 7, 4.5, 0, 7); x.fill(); x.stroke(); }
      } else if (this.cursor && ['lapiz', 'pincel', 'borrador', 'clonar'].includes(this.herr)) { x.strokeStyle = 'rgba(255,255,255,.8)'; x.beginPath(); x.arc(this.cursor[0], this.cursor[1], Math.max(2, this.op.tam * this.zoom / 2), 0, 7); x.stroke(); }
      if (this.herr === 'clonar' && this.clon.src) {   // de dónde se está copiando
        const T = this.trazo, off = T?.off || (this.op.clonModo === 'alineado' ? this.clon.off : null);
        const aqui = this.padVisible() ? [this.pc.x, this.pc.y] : this.cursor ? [(this.cursor[0] - this.ox) / this.zoom, (this.cursor[1] - this.oy) / this.zoom] : null;
        const q = off && aqui ? [aqui[0] - off[0], aqui[1] - off[1]] : this.clon.src, cx = this.ox + q[0] * this.zoom, cy = this.oy + q[1] * this.zoom, rr = Math.max(5, this.op.tam * this.zoom / 2);
        for (const [col, w] of [['rgba(0,0,0,.7)', 3], ['#ffd84a', 1.4]]) { x.strokeStyle = col; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, rr, 0, 7); x.moveTo(cx - rr - 6, cy); x.lineTo(cx - rr * 0.4, cy); x.moveTo(cx + rr * 0.4, cy); x.lineTo(cx + rr + 6, cy); x.moveTo(cx, cy - rr - 6); x.lineTo(cx, cy - rr * 0.4); x.moveTo(cx, cy + rr * 0.4); x.lineTo(cx, cy + rr + 6); x.stroke(); }
      }
      this.info.textContent = `${this.doc.w}×${this.doc.h} · ${Math.round(this.zoom * 100)} %${this.pos ? ` · ${this.pos[0]}, ${this.pos[1]}` : ''}`;
    });
  }
  medidas() { const r = this.view.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1; return [r.width / z, r.height / z]; }
  encajar() { if (!this.doc) return; const [W, H] = this.medidas(); if (W < 20) { requestAnimationFrame(() => this.isOpen && this.encajar()); return; } this.zoom = clamp(Math.min((W - 24) / this.doc.w, (H - 24) / this.doc.h), 0.05, 64); this.centrar(); }
  centrar() { const [W, H] = this.medidas(); this.ox = Math.round((W - this.doc.w * this.zoom) / 2); this.oy = Math.round((H - this.doc.h * this.zoom) / 2); this.pintarVista(); }
  zoomPor(k, cx, cy) {
    const [W, H] = this.medidas(); cx ??= W / 2; cy ??= H / 2;
    const dx = (cx - this.ox) / this.zoom, dy = (cy - this.oy) / this.zoom;
    this.zoom = clamp(this.zoom * k, 0.05, 64); this.ox = cx - dx * this.zoom; this.oy = cy - dy * this.zoom; this.pintarVista();
  }
  aDoc(e) { const r = this.cv.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1; const px = (e.clientX - r.left) / z, py = (e.clientY - r.top) / z; return [(px - this.ox) / this.zoom, (py - this.oy) / this.zoom, px, py]; }

  // ------------------------------------------------------------ eventos de la vista
  eventos() {
    const cv = this.cv, ptrs = new Map(); let gesto = null;
    cv.addEventListener('pointerdown', (e) => this.act(() => {
      try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (this.modo !== 'dibujo' || !this.doc) return;
      if (ptrs.size === 2) {   // dos dedos: mover y zoom; si recién empezaba un trazo, se descarta
        if (this.trazo && performance.now() - this.trazo.t0 < 400) this.cancelarTrazo(); else if (this.trazo) this.terminarTrazo();
        const [a, b] = [...ptrs.values()]; gesto = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), c: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z: this.zoom, o: [this.ox, this.oy] }; return;
      }
      if (e.button === 1 || e.button === 2 || this.herr === 'mano') { gesto = { pan: true, p: [e.clientX, e.clientY], o: [this.ox, this.oy] }; return; }
      this.empezarTrazo(e);
    }));
    cv.addEventListener('pointermove', (e) => {
      const [dx, dy, px, py] = this.aDoc(e);
      this.cursor = [px, py]; this.pos = [Math.floor(dx), Math.floor(dy)];
      if (!ptrs.has(e.pointerId)) { this.pintarVista(); return; }
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      this.act(() => {
        const z = parseFloat(document.documentElement.style.zoom) || 1;
        if (gesto && ptrs.size >= 2 && gesto.d) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; const k = d / Math.max(10, gesto.d); const r = cv.getBoundingClientRect(); const cx = (gesto.c[0] - r.left) / z, cy = (gesto.c[1] - r.top) / z; const ddx = (cx - gesto.o[0]) / gesto.z, ddy = (cy - gesto.o[1]) / gesto.z; this.zoom = clamp(gesto.z * k, 0.05, 64); this.ox = cx - ddx * this.zoom + (c[0] - gesto.c[0]) / z; this.oy = cy - ddy * this.zoom + (c[1] - gesto.c[1]) / z; this.pintarVista(); return; }
        if (gesto?.pan) { this.ox = gesto.o[0] + (e.clientX - gesto.p[0]) / z; this.oy = gesto.o[1] + (e.clientY - gesto.p[1]) / z; this.pintarVista(); return; }
        if (this.trazo) this.seguirTrazo(e); else this.pintarVista();
      });
    });
    const fin = (e) => this.act(() => { ptrs.delete(e.pointerId); if (ptrs.size === 0) { gesto = null; if (this.trazo) this.terminarTrazo(); } });
    cv.addEventListener('pointerup', fin);
    cv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); gesto = null; if (this.trazo) this.act(() => this.cancelarTrazo()); });
    cv.addEventListener('pointerleave', () => { this.cursor = null; this.pintarVista(); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1; if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.zoomPor(e.deltaY < 0 ? 1.15 : 1 / 1.15, (e.clientX - r.left) / z, (e.clientY - r.top) / z); else { this.ox -= e.deltaX; this.pintarVista(); } }, { passive: false });
  }

  // ------------------------------------------------------------ trazos y herramientas
  ponerColor(c) { if (!/^#[0-9a-f]{6}$/i.test(c)) return; c = c.toLowerCase(); this.color = c; this.recientes = [c, ...this.recientes.filter(x => x !== c)].slice(0, 10); this.guardarPref(); this.herramientas(); this.lateral(); }
  capaPixelElegida() {
    const c = this.capa;
    if (!c) return null;
    if (c.tipo === 'texto') { this.app.ui.toast('Esa es una capa de texto: elige una de píxeles o toca «Pasar a píxeles»'); return null; }
    if (!c.visible) { this.app.ui.toast('La capa está oculta'); return null; }
    return c;
  }
  empezarTrazo(e) {
    const [x, y] = this.aDoc(e), H = this.herr;
    if (H === 'gotero') { this.componerCache(); const d = this.cache.getContext('2d').getImageData(clamp(Math.floor(x), 0, this.doc.w - 1), clamp(Math.floor(y), 0, this.doc.h - 1), 1, 1).data; if (d[3] === 0) return this.app.ui.toast('Ahí no hay color (transparente)'); return this.ponerColor('#' + [d[0], d[1], d[2]].map(v => v.toString(16).padStart(2, '0')).join('')); }
    if (H === 'texto') { const c = LZ.capaTexto(this.doc, Math.round(x), Math.round(y), 'Texto'); c.texto.color = this.color; c.texto.tam = Math.max(12, Math.round(this.doc.h / 10)); this.insertarCapa(c); this.herr = 'mover'; this.render(); setTimeout(() => { const t = this.side.querySelector('textarea'); t?.focus(); t?.select(); }, 50); return; }
    if (H === 'mover') { const c = this.capa; if (!c) return; this.antesEstructura(); this.trazo = { t0: performance.now(), mover: true, capa: c, p0: [x, y], o0: [c.x, c.y] }; return; }
    if (H === 'clonar' && (e.ctrlKey || e.altKey || this.clon.armado || !this.clon.src)) {   // marcar el origen
      this.clon = { src: [x, y], off: null, armado: false }; this.app.ui.toast('Origen fijado: ahora pinta donde va la copia'); this.lateral(); this.pintarVista(); return;
    }
    const c = this.capaPixelElegida(); if (!c) return;
    const lx = x - c.x, ly = y - c.y;
    if (H === 'relleno') { this.antesPixeles(c); this.rellenar(c, Math.floor(lx), Math.floor(ly)); this.marcar(); this.barra(); return; }
    this.antesPixeles(c);
    const buffer = H === 'borrador' ? null : LZ.lienzoCanvas(this.doc.w, this.doc.h);
    this.trazo = { t0: performance.now(), capa: c, herr: H, p0: [lx, ly], ult: [lx, ly], buffer, opacidad: this.op.opacidad, moved: false };
    if (H === 'clonar') {   // la fuente es una copia de cómo estaba todo al empezar (así no se copia lo que se va pintando)
      const T = this.trazo; T.deTodo = this.op.clonDe === 'todo';
      if (T.deTodo) { this.componerCache(); T.fuente = LZ.lienzoCanvas(this.doc.w, this.doc.h); T.fuente.getContext('2d').drawImage(this.cache, 0, 0); }
      else { T.fuente = LZ.lienzoCanvas(c.cv.width, c.cv.height); T.fuente.getContext('2d').drawImage(c.cv, 0, 0); }
      if (this.op.clonModo === 'fijo' || !this.clon.off) this.clon.off = [x - this.clon.src[0], y - this.clon.src[1]];
      T.off = this.clon.off;
    }
    if (['lapiz', 'pincel', 'borrador', 'clonar'].includes(H)) this.punto(lx, ly, lx, ly);
    this.recomponer();
  }
  seguirTrazo(e) {
    const T = this.trazo, [x, y] = this.aDoc(e);
    if (T.mover) { T.capa.x = Math.round(T.o0[0] + x - T.p0[0]); T.capa.y = Math.round(T.o0[1] + y - T.p0[1]); T.moved = true; this.recomponer(); return; }
    const lx = x - T.capa.x, ly = y - T.capa.y;
    if (['lapiz', 'pincel', 'borrador', 'clonar'].includes(T.herr)) { this.punto(T.ult[0], T.ult[1], lx, ly); T.ult = [lx, ly]; }
    else { const b = T.buffer.getContext('2d'); b.clearRect(0, 0, this.doc.w, this.doc.h); this.forma(b, T.herr, T.p0, [lx, ly]); }
    T.moved = true; this.recomponer();
  }
  /** pinta del punto a al punto b (lápiz cuadrado, pincel/borrador suave) */
  punto(ax, ay, bx, by) {
    const T = this.trazo, s = Math.max(1, this.op.tam * (H0(T) === 'lapiz' ? 1 : (T.presion ?? 1))), H = T.herr;
    const ctx = H === 'borrador' ? T.capa.cv.getContext('2d') : T.buffer.getContext('2d');
    ctx.save();
    if (H === 'borrador') { ctx.globalCompositeOperation = 'destination-out'; ctx.globalAlpha = this.op.opacidad; }
    const d = Math.hypot(bx - ax, by - ay), paso = H === 'lapiz' ? 0.5 : Math.max(0.5, s * 0.12), n = Math.max(1, Math.ceil(d / paso));
    const col = H === 'borrador' ? '#000000' : /^#[0-9a-f]{6}$/i.test(this.color) ? this.color : '#ffffff';
    const n6 = parseInt(col.slice(1), 16), transp = `rgba(${n6 >> 16},${(n6 >> 8) & 255},${n6 & 255},0)`;
    for (let i = 0; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n, y = ay + ((by - ay) * i) / n;
      if (H === 'lapiz') { ctx.fillStyle = col; ctx.fillRect(Math.floor(x - s / 2 + 0.5), Math.floor(y - s / 2 + 0.5), Math.ceil(s), Math.ceil(s)); }
      else if (H === 'clonar') {   // círculo suave lleno con los píxeles del origen
        const r = s / 2, W = Math.ceil(s) + 2, cx = W / 2, D = this._dab || (this._dab = LZ.lienzoCanvas(8, 8));
        if (D.width < W) { D.width = D.height = W; }
        const dx = D.getContext('2d'), dur = clamp(this.op.dureza, 0, 0.99); dx.globalCompositeOperation = 'source-over'; dx.clearRect(0, 0, D.width, D.height);
        const g = dx.createRadialGradient(cx, cx, 0, cx, cx, r); g.addColorStop(0, '#fff'); g.addColorStop(dur, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)');
        dx.fillStyle = g; dx.beginPath(); dx.arc(cx, cx, r, 0, Math.PI * 2); dx.fill();
        dx.globalCompositeOperation = 'source-in';
        const sx = x + (T.deTodo ? T.capa.x : 0) - T.off[0], sy = y + (T.deTodo ? T.capa.y : 0) - T.off[1];
        dx.drawImage(T.fuente, cx - sx, cx - sy);
        dx.globalCompositeOperation = 'source-over';
        ctx.drawImage(D, 0, 0, W, W, x - cx, y - cx, W, W);
      } else {
        const r = s / 2, g = ctx.createRadialGradient(x, y, 0, x, y, r), dur = clamp(this.op.dureza, 0, 0.99);
        g.addColorStop(0, col); g.addColorStop(dur, col); g.addColorStop(1, transp);
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }
  forma(ctx, H, a, b) {
    ctx.save(); ctx.strokeStyle = this.color; ctx.fillStyle = this.color; ctx.lineWidth = this.op.grosor; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (H === 'linea') { ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
    else if (H === 'rect') { const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(b[0] - a[0]), hh = Math.abs(b[1] - a[1]); if (this.op.relleno) ctx.fillRect(x, y, w, hh); else ctx.strokeRect(x, y, w, hh); }
    else if (H === 'elipse') { ctx.beginPath(); ctx.ellipse((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.abs(b[0] - a[0]) / 2 || 0.5, Math.abs(b[1] - a[1]) / 2 || 0.5, 0, 0, Math.PI * 2); if (this.op.relleno) ctx.fill(); else ctx.stroke(); }
    ctx.restore();
  }
  terminarTrazo() {
    const T = this.trazo; this.trazo = null; if (!T) return;
    if (T.mover) { if (!T.moved) this.undo.pop(); else this.sucio = true; this.recomponer(); this.barra(); return; }
    if (T.buffer) { const ctx = T.capa.cv.getContext('2d'); ctx.save(); ctx.globalAlpha = T.opacidad; ctx.drawImage(T.buffer, 0, 0); ctx.restore(); }
    if (T.fuente) { T.fuente.width = T.fuente.height = 0; }
    this.marcar(); this.barra();
  }
  cancelarTrazo() {
    const T = this.trazo; this.trazo = null; if (!T) return;
    const u = this.undo.pop();   // vuelve a como estaba antes de empezar
    if (u) this.aplicarEntrada(u);
    this.recomponer(); this.barra();
  }
  rellenar(c, x, y) {
    const W = this.doc.w, H = this.doc.h; if (x < 0 || y < 0 || x >= W || y >= H) return;
    const ctx = c.cv.getContext('2d', { willReadFrequently: true }), img = ctx.getImageData(0, 0, W, H), D = img.data;
    let M = D; if (this.op.todo) { this.componerCache(); M = this.cache.getContext('2d').getImageData(0, 0, W, H).data; }
    const i0 = (y * W + x) * 4, base = [M[i0], M[i0 + 1], M[i0 + 2], M[i0 + 3]], tol = this.op.tolerancia;
    const col = [parseInt(this.color.slice(1, 3), 16), parseInt(this.color.slice(3, 5), 16), parseInt(this.color.slice(5, 7), 16), 255];
    const igual = (i) => Math.abs(M[i] - base[0]) <= tol && Math.abs(M[i + 1] - base[1]) <= tol && Math.abs(M[i + 2] - base[2]) <= tol && Math.abs(M[i + 3] - base[3]) <= tol;
    const visto = new Uint8Array(W * H), pila = [x, y];
    let n = 0;
    while (pila.length) {
      const py = pila.pop(), px = pila.pop();
      let lx = px; while (lx > 0 && !visto[py * W + lx - 1] && igual((py * W + lx - 1) * 4)) lx--;
      let rx = px; while (rx < W - 1 && !visto[py * W + rx + 1] && igual((py * W + rx + 1) * 4)) rx++;
      for (let k = lx; k <= rx; k++) {
        const p = py * W + k; if (visto[p]) continue; visto[p] = 1; const i = p * 4; D[i] = col[0]; D[i + 1] = col[1]; D[i + 2] = col[2]; D[i + 3] = 255; n++;
        if (py > 0 && !visto[p - W] && igual((p - W) * 4)) pila.push(k, py - 1);
        if (py < H - 1 && !visto[p + W] && igual((p + W) * 4)) pila.push(k, py + 1);
      }
      if (n > W * H) break;
    }
    ctx.putImageData(img, 0, 0);
  }

  // ------------------------------------------------------------ deshacer
  bytesDeshacer() { return this.undo.reduce((s, u) => s + (u.img ? u.img.data.length : 0), 0); }
  recortarDeshacer() {
    const tope = MEM_DESHACER[this.nivel] || 32e6, maxN = Math.max(6, (this.app.engine.pol?.pinturaDeshacer || 16) * 2);
    while (this.undo.length > maxN || (this.undo.length > 1 && this.bytesDeshacer() > tope)) this.undo.shift();
  }
  antesPixeles(c) { this.undo.push({ tipo: 'px', id: c.id, img: c.cv.getContext('2d').getImageData(0, 0, c.cv.width, c.cv.height) }); this.redo = []; this.recortarDeshacer(); }
  foto() { return { tipo: 'doc', capas: this.doc.capas.map(c => ({ ...structuredClone({ ...c, cv: undefined }), cv: c.cv })), sel: this.capaSel, w: this.doc.w, h: this.doc.h }; }
  antesEstructura() { if (!this.doc) return; this.undo.push(this.foto()); this.redo = []; this.recortarDeshacer(); }
  aplicarEntrada(u) {
    if (u.tipo === 'px') { const c = this.doc.capas.find(x => x.id === u.id); if (c?.cv && c.cv.width === u.img.width && c.cv.height === u.img.height) c.cv.getContext('2d').putImageData(u.img, 0, 0); }
    else if (u.tipo === 'doc') { this.doc.capas = u.capas.map(c => ({ ...structuredClone({ ...c, cv: undefined }), cv: c.cv })); this.doc.w = u.w; this.doc.h = u.h; this.capaSel = clamp(u.sel, 0, this.doc.capas.length - 1); }
    else if (u.tipo === 'grupo') for (const x of [...u.items].reverse()) this.aplicarEntrada(x);
  }
  inversa(u) {
    if (u.tipo === 'px') { const c = this.doc.capas.find(x => x.id === u.id); return c?.cv ? { tipo: 'px', id: u.id, img: c.cv.getContext('2d').getImageData(0, 0, c.cv.width, c.cv.height) } : null; }
    if (u.tipo === 'doc') return this.foto();
    if (u.tipo === 'grupo') return { tipo: 'grupo', items: u.items.map(x => this.inversa(x)).filter(Boolean) };
    return null;
  }
  deshacer() { const u = this.undo.pop(); if (!u) return; const inv = this.inversa(u); this.aplicarEntrada(u); if (inv) this.redo.push(inv); this.sucio = true; this.render(); }
  rehacer() { const u = this.redo.pop(); if (!u) return; const inv = this.inversa(u); this.aplicarEntrada(u); if (inv) this.undo.push(inv); this.sucio = true; this.render(); }

  // ------------------------------------------------------------ capas
  insertarCapa(c) {
    if (this.doc.capas.length >= LZ.MAX_CAPAS) { this.app.ui.toast(`Máximo ${LZ.MAX_CAPAS} capas`); return false; }
    this.antesEstructura();
    this.doc.capas.splice(this.capaSel + 1, 0, c); this.capaSel = this.capaSel + 1;
    this.marcar(); return true;
  }
  nuevaCapa(tipo) {
    if (tipo === 'texto') { const c = LZ.capaTexto(this.doc, Math.round(this.doc.w * 0.08), Math.round(this.doc.h * 0.4), 'Título'); c.texto.color = this.color; c.texto.tam = Math.max(12, Math.round(this.doc.h / 8)); if (this.insertarCapa(c)) this.render(); return; }
    if (this.insertarCapa(LZ.capaPixel(this.doc, 'Capa ' + (this.doc.capas.length + 1)))) this.render();
  }
  duplicarCapa() {
    const c = this.capa; if (!c) return;
    const n = { ...structuredClone({ ...c, cv: undefined }), id: 'k' + Date.now().toString(36), nombre: c.nombre + ' copia' };
    if (c.cv) { n.cv = LZ.lienzoCanvas(c.cv.width, c.cv.height); n.cv.getContext('2d').drawImage(c.cv, 0, 0); }
    if (this.insertarCapa(n)) this.render();
  }
  moverCapa(d) { const i = this.capaSel, j = i + d, C = this.doc.capas; if (j < 0 || j >= C.length) return; this.antesEstructura(); [C[i], C[j]] = [C[j], C[i]]; this.capaSel = j; this.marcar(); this.render(); }
  borrarCapa() {
    if (this.doc.capas.length <= 1) return this.app.ui.toast('Debe quedar al menos una capa');
    const c = this.capa; if (!c) return;
    this.antesEstructura(); this.doc.capas.splice(this.capaSel, 1); this.capaSel = clamp(this.capaSel - 1, 0, this.doc.capas.length - 1);
    this.app.ui.toast(`Capa «${c.nombre}» borrada (↶ para recuperarla)`); this.marcar(); this.render();
  }
  /** pinta la capa elegida sobre la de abajo y quita la de arriba */
  combinarAbajo() {
    const i = this.capaSel; if (i <= 0) return;
    const arriba = this.doc.capas[i], abajo = this.doc.capas[i - 1];
    if (abajo.tipo === 'texto') return this.app.ui.toast('La capa de abajo es de texto: pásala a píxeles primero');
    const fotoDoc = this.foto(), fotoPx = { tipo: 'px', id: abajo.id, img: abajo.cv.getContext('2d').getImageData(0, 0, abajo.cv.width, abajo.cv.height) };
    const tmp = LZ.lienzoCanvas(this.doc.w, this.doc.h);
    LZ.componer({ ...this.doc, fondo: 'transparente', capas: [{ ...arriba, visible: true }] }, { destino: tmp, fondo: false });
    const ctx = abajo.cv.getContext('2d'); ctx.save(); ctx.translate(-abajo.x, -abajo.y); ctx.drawImage(tmp, 0, 0); ctx.restore();
    this.doc.capas.splice(i, 1); this.capaSel = i - 1;
    this.undo.push({ tipo: 'grupo', items: [fotoDoc, fotoPx] }); this.redo = []; this.recortarDeshacer();
    this.marcar(); this.render();
  }
  rasterizar() {
    const c = this.capa; if (c?.tipo !== 'texto') return;
    const n = LZ.capaPixel(this.doc, c.nombre);
    LZ.componer({ ...this.doc, fondo: 'transparente', capas: [{ ...c, visible: true, opacidad: 1, modo: 'normal' }] }, { destino: n.cv, fondo: false });
    n.opacidad = c.opacidad; n.modo = c.modo; n.video = c.video;
    this.antesEstructura(); this.doc.capas[this.capaSel] = n; this.marcar(); this.render();
  }
  async elegirImagen() {
    const imgs = assets.list('image');
    const usar = async (src, nombre) => { const im = await new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo leer la imagen')); i.src = src; }); if (this.insertarCapa(LZ.capaImagen(this.doc, im, nombre))) this.render(); };
    const desdeAparato = () => { const inp = h('input', { type: 'file', accept: 'image/*' }); inp.onchange = () => this.act(async () => { const f = inp.files?.[0]; if (!f) return; const u = URL.createObjectURL(f); try { await usar(u, f.name.replace(/\.[^.]+$/, '')); } finally { URL.revokeObjectURL(u); } }); inp.click(); };
    if (!imgs.length) return desdeAparato();
    const botones = imgs.slice(-8).reverse().map(a => [a.name.slice(0, 22), () => this.act(async () => usar(await assets.url(a.id), a.name.replace(/\.[^.]+$/, '')))]);
    this.app.ui.dialogo('Imagen como capa', 'Elige una imagen de Archivos (las 8 más nuevas) o una del aparato.', [...botones, ['Del aparato…', desdeAparato], ['Cancelar', () => {}]]);
  }
  async importarFuente() {
    const inp = h('input', { type: 'file', accept: '.ttf,.otf,.woff,.woff2' });
    inp.onchange = () => this.act(async () => {
      const f = inp.files?.[0]; if (!f) return;
      const meta = await assets.add(f, 'Fuentes'); await registerFonts();
      const c = this.capa; if (c?.tipo === 'texto') { this.antesEstructura(); c.texto.fuente = `"uf_${meta.id}"`; await document.fonts.ready; this.marcar(); }
      this.app.ui.toast(`Fuente «${f.name}» importada: ya sirve aquí y en Lienzo UI`); this.render();
    });
    inp.click(); this.lateral();
  }

  // ------------------------------------------------------------ documentos
  async abrir(id) { this.doc = await LZ.abrirDoc(id); this.docId = id; this.capaSel = this.doc.capas.length - 1; this.undo = []; this.redo = []; this.sucio = false; this._compSucio = true; }
  async guardar(silencio = false) {
    if (!this.doc) return;
    this.docId = await LZ.guardarDoc(this.doc, this.docId); this.sucio = false;
    if (!silencio) { this.app.ui.toast('Lienzo guardado en Archivos › Lienzos'); this.render(); }
    window.nxLog?.('lienzo guardado', `${this.doc.w}×${this.doc.h} ${this.doc.capas.length} capas`);
  }
  async exportar() {
    const id = await LZ.exportarPNG(this.doc); this.sucio = true; await this.guardar(true);
    // lo que ya usaba esta imagen (texturas, sprites, carteles) se vuelve a construir con la versión nueva
    let n = 0;
    for (const g of [...this.app.objects.values()]) { const d = g.userData.entity; if (d && JSON.stringify(d).includes(id)) { await this.app.updateEntity(d.id, { rebuild: true }); n++; } }
    this.app.engine.invalidate?.();
    this.app.ui.toast(n ? `Imagen actualizada en Archivos y en ${n} objeto${n > 1 ? 's' : ''} que la usa${n > 1 ? 'n' : ''}` : 'Imagen guardada en Archivos › Lienzos: úsala como textura o sprite'); this.render(); return id;
  }
  async descargar() {
    const cv = LZ.componer(this.doc), blob = await new Promise(ok => cv.toBlob(ok, 'image/png'));
    const a = h('a', { href: URL.createObjectURL(blob), download: (this.doc.nombre || 'lienzo').replace(/[^\p{L}\p{N} _-]+/gu, '') + '.png' });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  dialogoNuevo() {
    const lado = LZ.LADO_MAX[this.nivel] || 1024, rc = this.app.renderPanel?.cfg;
    const crear = (w, h2) => this.act(async () => {
      if (this.sucio && this.doc) await this.guardar(true);
      const W = clamp(Math.round(w), 1, lado), H = clamp(Math.round(h2), 1, lado);
      if (W < w || H < h2) this.app.ui.toast(`Este aparato llega hasta ${lado} px por lado: el lienzo quedó de ${W}×${H}`);
      let n = 1; const nombres = new Set(LZ.listaDocs().map(d => d.name)); while (nombres.has(`Lienzo ${n}.lienzo`)) n++;
      this.doc = LZ.docNuevo('Lienzo ' + n, W, H); this.docId = null; this.capaSel = 0; this.undo = []; this.redo = []; this.sucio = true; this._compSucio = true;
      this.render(); this.encajar();
    });
    const rw = rc ? Math.round(+rc.resX * (+rc.pct || 100) / 100) : 1024, rh = rc ? Math.round(+rc.resY * (+rc.pct || 100) / 100) : 1024;
    this.app.ui.dialogo('Lienzo nuevo', 'Elige el tamaño. Para títulos encima de un render, usa el tamaño del render.', [
      ['64 × 64 (píxel)', () => crear(64, 64)], ['256 × 256', () => crear(256, 256)], ['512 × 512', () => crear(512, 512)], ['1024 × 1024', () => crear(1024, 1024)],
      ['1280 × 720 (video)', () => crear(1280, 720)], [`Tamaño del render (${rw} × ${rh})`, () => crear(rw, rh)], ['Cancelar', () => {}]]);
  }
  alternarRef() {
    if (this.ref) { this.ref = null; this.render(); return; }
    const R = this.app.renderPanel?.res, img = R?.imagenes?.color || R?.imagenes && Object.values(R.imagenes)[0] || this.app.renderPanel?.resAnim?.primero;
    if (!img) return this.app.ui.toast('Todavía no hay render: haz uno en el espacio Render');
    this.ref = aCanvas(img); this.render();
  }

  // ------------------------------------------------------------ mando (v3.16)
  padVisible() { return mando.activo && performance.now() - (this._padT || 0) < 400; }
  /** coordenadas de pantalla del pincel del mando, como si fuera un dedo */
  padEv() {
    const r = this.cv.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1;
    return { clientX: r.left + (this.ox + this.pc.x * this.zoom) * z, clientY: r.top + (this.oy + this.pc.y * this.zoom) * z, button: 0 };
  }
  padIniciar() { if (!this.pc && this.doc) this.pc = { x: this.doc.w / 2, y: this.doc.h / 2 }; if (!this.fc) this.fc = { i: 2, y: 2 }; }
  padTick(dt) {
    if (!this.isOpen) return;
    this._padT = performance.now(); this.padIniciar();
    const m = mando;
    if (this.modo === 'fuente') {   // la palanca salta de cuadro en cuadro
      const g = this.filasDe(this.glifo), now = performance.now();
      const dx = Math.abs(m.lx) > 0.5 ? Math.sign(m.lx) : 0, dy = Math.abs(m.ly) > 0.5 ? Math.sign(m.ly) : 0;
      if ((dx || dy) && now >= (this._fcRep || 0)) { this._fcRep = now + (this._fcMov ? 90 : 230); this._fcMov = true; this.padCelda(dx, dy); }
      if (!dx && !dy) this._fcMov = false;
      if (this._fPint && (m.b.sur || m.b.r2 || m.b.oeste)) this.padPintarCelda(this._fPint.v);
      if (!this._fcVisto) { this._fcVisto = true; this.pintarRejilla(); }
      void g; return;
    }
    if (!this.doc) return;
    // ¿dibujar? R2 (con presión), L2 (borrar) o ✕
    const r2 = m.v.r2, l2 = m.v.l2, quiere = r2 > 0.15 || l2 > 0.15 || this._padX;
    if (quiere && !this.trazo && !this._padEsperar) {
      if (l2 > 0.15 && !this._padX) { this._herrAntes = this.herr; this.herr = 'borrador'; }
      if (['lapiz', 'pincel', 'borrador', 'clonar', 'linea', 'rect', 'elipse', 'mover'].includes(this.herr)) { this.empezarTrazo(this.padEv()); this._padTrazo = !!this.trazo; if (!this.trazo && this.herr === 'clonar') this._padEsperar = true; }
      else { this._padEsperar = true; if (this.herr !== 'mano') this.empezarTrazo(this.padEv()); }
    }
    if (this.trazo && this._padTrazo) this.trazo.presion = this.trazo.herr === 'lapiz' || this._padX && r2 < 0.15 ? 1 : Math.max(0.25, Math.max(r2, l2));
    if (!quiere) { this._padEsperar = false; if (this.trazo && this._padTrazo) this.padTerminar(); }
    // mover el pincel con la palanca izquierda (en píxeles de pantalla, más lento con zoom)
    const v = 480 * m.prefs.sens, ax = m.curva(m.lx) * v * dt, ay = m.curva(m.ly) * v * dt;
    if (ax || ay) {
      this.pc.x = clamp(this.pc.x + ax / this.zoom, 0, this.doc.w); this.pc.y = clamp(this.pc.y + ay / this.zoom, 0, this.doc.h);
      if (this.trazo) this.seguirTrazo(this.padEv());
      // la vista sigue al pincel si se acerca al borde
      const [W, H] = this.medidas(), sx = this.ox + this.pc.x * this.zoom, sy = this.oy + this.pc.y * this.zoom, mg = 36;
      if (sx < mg) this.ox += mg - sx; else if (sx > W - mg) this.ox -= sx - (W - mg);
      if (sy < mg) this.oy += mg - sy; else if (sy > H - mg) this.oy -= sy - (H - mg);
      this.pos = [Math.floor(this.pc.x), Math.floor(this.pc.y)];
    }
    // palanca derecha: mover la vista
    if (m.rx || m.ry) { this.ox -= m.curva(m.rx) * 700 * dt; this.oy -= m.curva(m.ry) * 700 * dt; }
    this.pintarVista();
  }
  padTerminar() {
    this.terminarTrazo(); this._padTrazo = false;
    if (this._herrAntes) { this.herr = this._herrAntes; this._herrAntes = null; this.herramientas(); }
  }
  padSoltar() { this._padX = false; if (this.trazo) this.act(() => this.padTerminar()); this._fPint = null; this._padT = 0; this.pintarVista(); }
  padBoton(n, down) {
    if (!this.isOpen) return;
    this.padIniciar();
    this.act(() => {
      if (this.modo === 'fuente') return this.padBotonFuente(n, down);
      if (n === 'sur') { this._padX = down; if (!down && this.trazo && this._padTrazo && mando.v.r2 < 0.15 && mando.v.l2 < 0.15) this.padTerminar(); return; }
      if (!down) return;
      if (n === 'este') { if (this.trazo) { this.cancelarTrazo(); this._padTrazo = false; if (this._herrAntes) { this.herr = this._herrAntes; this._herrAntes = null; } return; } this.deshacer(); this.app.ui.toast('↶ Deshecho'); return; }
      if (n === 'oeste') { const h = this.herr; this.herr = 'gotero'; this.empezarTrazo(this.padEv()); this.herr = h; this.herramientas(); return; }
      if (n === 'l1' || n === 'r1') { const i = HERR.findIndex(x => x[0] === this.herr), k = HERR[(i + (n === 'r1' ? 1 : -1) + HERR.length) % HERR.length]; this.herr = k[0]; this.guardarPref(); this.herramientas(); this.lateral(); this.app.ui.toast(k[1] + ' ' + k[2]); return; }
      if (n === 'r3') { this.encajar(); return; }
      if (n === 'l3') { this.pc = { x: this.doc.w / 2, y: this.doc.h / 2 }; return; }
    });
  }
  padNav(dir, rep) {
    this.act(() => {
      if (this.modo === 'fuente') return this.padCelda(dir === 'izq' ? -1 : dir === 'der' ? 1 : 0, dir === 'arriba' ? -1 : dir === 'abajo' ? 1 : 0);
      if (dir === 'arriba' || dir === 'abajo') { this.op.tam = clamp(Math.round(this.op.tam * (dir === 'arriba' ? 1.18 : 0.85) + (dir === 'arriba' ? 1 : -1) * 0.4), 1, 200); this.guardarPref(); if (!rep) this.lateral(); else clearTimeout(this._latT), this._latT = setTimeout(() => this.lateral(), 250); this.pintarVista(); return; }
      const [W, H] = this.medidas(); void W; void H;
      const sx = this.ox + (this.pc?.x ?? 0) * this.zoom, sy = this.oy + (this.pc?.y ?? 0) * this.zoom;
      this.zoomPor(dir === 'der' ? 1.25 : 1 / 1.25, sx, sy);
    });
  }
  padRueda() {
    if (this.modo === 'fuente') return [
      { icono: '💾', label: 'Guardar .ttf', fn: () => this.act(() => this.guardarFuente()) },
      { icono: '✎', label: 'Calcar letras', fn: () => this.act(() => this.calcar()) },
      { icono: '⟲', label: 'Limpiar letra', fn: () => this.act(() => { const g = this.filasDe(this.glifo); this.fEditar(() => ({ ancho: g.ancho, filas: g.filas.map(f => '0'.repeat(f.length)) })); }) },
      { icono: '⧉', label: 'Copiar letra', fn: () => { this.clipG = structuredClone(this.filasDe(this.glifo)); this.app.ui.toast('Letra copiada'); } },
      { icono: '📥', label: 'Pegar letra', off: !this.clipG, fn: () => this.act(() => this.fEditar(() => structuredClone(this.clipG))) },
      { icono: '⇄', label: 'Espejo', fn: () => this.act(() => { const g = this.filasDe(this.glifo); this.fEditar(() => ({ ancho: g.ancho, filas: g.filas.map(f => [...f].reverse().join('')) })); }) },
      { icono: '↔', label: 'Más ancha', fn: () => this.act(() => this.padAncho(1)) },
      { icono: '↕', label: 'Más angosta', fn: () => this.act(() => this.padAncho(-1)) },
      { icono: '↶', label: 'Deshacer', fn: () => this.act(() => this.fDeshacer()) },
      { icono: '🎨', label: 'Volver a Dibujo', fn: () => this.act(() => { this.modo = 'dibujo'; this.render(); this.encajar(); }) },
      { icono: '▦', label: 'Espacios', fn: () => setTimeout(() => this.app.pad?.ruedaEspacios(), 0) },
    ];
    const tools = HERR.filter(x => x[0] !== 'mano').map(([k, ic, t]) => ({ icono: ic, label: t.split(' (')[0], fn: () => { this.herr = k; this.guardarPref(); this.herramientas(); this.lateral(); this.pintarVista(); } }));
    return [...tools, { icono: '🎨', label: 'Colores', fn: () => setTimeout(() => this.padColores(), 0) }, { icono: '⋯', label: 'Más', fn: () => setTimeout(() => this.padMas(), 0) }];
  }
  padColores() {
    const cols = [...this.recientes.slice(0, 4), ...PALETA].filter((v, i, a) => a.indexOf(v) === i).slice(0, 12);
    this.app.pad?.rueda.abrir(cols.map(c => ({ color: c, label: c, fn: () => this.act(() => this.ponerColor(c)) })), { titulo: 'Color' });
  }
  padMas() {
    const c = this.capa, i = this.capaSel, n = this.doc?.capas.length || 0;
    this.app.pad?.rueda.abrir([
      { icono: '＋', label: 'Capa nueva', fn: () => this.act(() => this.nuevaCapa('pixel')) },
      { icono: 'T', label: 'Texto nuevo', fn: () => this.act(() => this.nuevaCapa('texto')) },
      { icono: '▲', label: 'Capa de arriba', off: i >= n - 1, fn: () => this.act(() => { this.capaSel = i + 1; this.lateral(); this.app.ui.toast('Capa: ' + this.capa.nombre); }) },
      { icono: '▼', label: 'Capa de abajo', off: i <= 0, fn: () => this.act(() => { this.capaSel = i - 1; this.lateral(); this.app.ui.toast('Capa: ' + this.capa.nombre); }) },
      { icono: c?.visible ? '●' : '○', label: c?.visible ? 'Ocultar capa' : 'Mostrar capa', off: !c, fn: () => this.act(() => { this.antesEstructura(); c.visible = !c.visible; this.marcar(); this.lateral(); }) },
      { icono: '↷', label: 'Rehacer', off: !this.redo.length, fn: () => this.act(() => this.rehacer()) },
      { icono: '💾', label: 'Guardar', fn: () => this.act(() => this.guardar()) },
      { icono: '🖼', label: 'A Archivos', fn: () => this.act(() => this.exportar()) },
      { icono: '＋', label: 'Lienzo nuevo', fn: () => { this.dialogoNuevo(); } },
      { icono: 'Aa', label: 'Modo Fuente', fn: () => this.act(() => this.abrirModoFuente()) },
      { icono: '⤢', label: 'Ver todo', fn: () => this.encajar() },
      { icono: '▦', label: 'Espacios', fn: () => setTimeout(() => this.app.pad?.ruedaEspacios(), 0) },
    ], { titulo: 'Más' });
  }
  padCelda(dx, dy) {
    if (!this.fuente) return; this.padIniciar();
    const g = this.filasDe(this.glifo);
    this.fc.i = clamp(this.fc.i + dx, 0, g.ancho - 1); this.fc.y = clamp(this.fc.y + dy, 0, this.G - 1);
    if (this._fPint) this.padPintarCelda(this._fPint.v);
    this.pintarRejilla();
  }
  padPintarCelda(v) {
    const g = this.filasDe(this.glifo), i = this.fc.i, y = this.fc.y;
    if (i >= g.ancho || y >= this.G || g.filas[y][i] === v) return;
    g.filas[y] = g.filas[y].slice(0, i) + v + g.filas[y].slice(i + 1);
    this.ponerGlifo(this.glifo, g); this.pintarRejilla(); this.pintarPrueba();
  }
  padBotonFuente(n, down) {
    if (n === 'sur' || n === 'r2' || n === 'oeste') {
      if (down) {
        const g = this.filasDe(this.glifo), cur = g.filas[this.fc.y]?.[this.fc.i];
        this.fUndo.push({ c: this.glifo, g: structuredClone(g) }); if (this.fUndo.length > 80) this.fUndo.shift();
        this._fPint = { v: n === 'oeste' ? '0' : cur === '1' ? '0' : '1' }; this.padPintarCelda(this._fPint.v);
      } else if (this._fPint) { this._fPint = null; this.renderFuente(); }
      return;
    }
    if (!down) return;
    if (n === 'este') { this.fDeshacer(); return; }
    if (n === 'l1' || n === 'r1') { const T = [...TODOS], i = T.indexOf(this.glifo), c = T[(i + (n === 'r1' ? 1 : -1) + T.length) % T.length]; this.glifo = c; this.renderFuente(); this.app.ui.toast('Letra «' + c + '»'); return; }
  }
  padAncho(d) { const g = this.filasDe(this.glifo), w = clamp(g.ancho + d, 1, this.G * 2); this.fEditar(() => ({ ancho: w, filas: g.filas.map(f => (f + '0'.repeat(64)).slice(0, w)) })); }
  padHints() {
    const t = '🎮 ' + (this.modo === 'fuente' ? 'Letras' : 'Dibujo');
    if (this.modo === 'fuente') return { title: t + ' «' + this.glifo + '»', hints: [['p:ls', 'Mover el cuadro'], ['p:sur', 'Pintar o borrar'], ['p:oeste', 'Borrar'], [['p:l1', 'p:r1'], 'Letra'], ['p:l1', 'Mantener + cruceta: paneles'], ['p:este', 'Deshacer'], ['p:norte', 'Guardar y más'], [['p:select', 'p:start'], 'Deshacer/rehacer'], ['p:start', 'Mantener: paneles']] };
    const T = HERR.find(x => x[0] === this.herr)?.[2]?.split(' (')[0] || '';
    return { title: t + ' · ' + T, hints: [['p:ls', 'Mover el pincel'], ['p:r2', 'Dibujar (presión)'], ['p:l2', 'Borrar'], ['p:sur', ['relleno', 'gotero', 'texto'].includes(this.herr) ? 'Usar' : 'Dibujar'], ['p:rs', 'Mover la vista'], ['p:dpad', 'Barras y paneles'], [['p:r1', 'p:dpadv'], 'Tamaño'], [['p:r1', 'p:dpadh'], 'Zoom'], [['p:l1', 'p:r1'], 'Tocar: herramienta'], ['p:oeste', 'Tomar color'], ['p:este', 'Deshacer'], ['p:norte', 'Herramientas y colores'], [['p:select', 'p:start'], 'Deshacer/rehacer'], ['p:start', 'Mantener: paneles']] };
  }

  // ------------------------------------------------------------ modo Fuente
  async abrirModoFuente() {
    this.modo = 'fuente';
    if (!this.fuente) {
      const ult = assets.list('fuente').at(-1);
      if (ult) { try { const t = new TextDecoder().decode(await assets.buffer(ult.id)); this.fuente = JSON.parse(t); this.fuenteId = ult.id; } catch (e) { console.warn(e); } }
      if (!this.fuente?.glifos) { this.fuente = fuenteNueva('Mi fuente', 12); this.fuenteId = null; this.fSucio = true; }
    }
    this.render();
  }
  get G() { return this.fuente.rejilla; }
  filasDe(c) {
    const g = this.fuente.glifos[c], G = this.G;
    const w = g?.ancho || Math.round(G * 0.6);
    const filas = []; for (let y = 0; y < G; y++) filas.push(((g?.filas?.[y] || '') + '0'.repeat(64)).slice(0, w));
    return { ancho: w, filas };
  }
  ponerGlifo(c, g) { this.fuente.glifos[c] = g; this.fSucio = true; }
  renderFuente() {
    const F = this.fuente, fuentes = assets.list('fuente');
    const fams = [...BUILTIN_FONTS, ...fontOptions().filter(f => !BUILTIN_FONTS.some(b => b.value === f.value))];
    this.famBase ||= 'sans-serif';
    this.bar.replaceChildren(
      h('div', { class: 'lz-seg' }, this.btn('Dibujo', () => { this.modo = 'dibujo'; this.render(); this.encajar(); }), this.btn('Fuente', () => {}, { on: true })),
      h('span', { class: 'lz-sep' }),
      h('select', { title: 'Fuentes dibujadas', onchange: (e) => this.act(async () => { const id = e.target.value; if (!id) return; if (this.fSucio) await this.guardarFuente(true); this.fuente = JSON.parse(new TextDecoder().decode(await assets.buffer(id))); this.fuenteId = id; this.fUndo = []; this.fSucio = false; this.render(); }) },
        h('option', { value: '', selected: !this.fuenteId || null }, this.fuenteId ? '—' : F.nombre + ' (sin guardar)'), ...fuentes.map(a => h('option', { value: a.id, selected: a.id === this.fuenteId || null }, a.name.replace(/\.fuente$/, '')))),
      this.btn('＋ Nueva', () => { if (this.fSucio) this.guardarFuente(true).catch(() => {}); this.fuente = fuenteNueva('Mi fuente ' + (fuentes.length + 1), 12); this.fuenteId = null; this.fUndo = []; this.fSucio = true; this.glifo = 'A'; this.render(); }),
      this.btn('💾 Guardar fuente (.ttf)', () => this.guardarFuente(), { cls: 'lz-go', on: this.fSucio }),
      h('span', { class: 'lz-sep' }),
      h('select', { title: 'Fuente de partida', onchange: (e) => { this.famBase = e.target.value; } }, ...fams.map(f => h('option', { value: f.value, selected: f.value === this.famBase || null }, f.label))),
      this.btn('Calcar letras', () => this.calcar(), { t: 'Dibuja todas las letras con la fuente elegida como punto de partida' }),
      h('span', { class: 'lz-sep' }),
      this.btn('↶', () => this.fDeshacer(), { t: 'Deshacer', dis: !this.fUndo.length }));
    // caracteres
    const chars = h('div', { class: 'lz-chars' });
    for (const [grupo, txt] of Object.entries(JUEGOS)) { chars.append(h('div', { class: 'lz-chg' }, grupo)); for (const c of txt) chars.append(h('button', { class: 'lz-ch' + (c === this.glifo ? ' on' : '') + (F.glifos[c]?.filas?.some(f => f.includes('1')) ? ' lleno' : ''), title: c, onclick: () => this.act(() => { this.glifo = c; this.renderFuente(); }) }, c)); }
    this.tools.replaceChildren(chars);
    // rejilla del glifo
    const g = this.filasDe(this.glifo);
    this.view.replaceChildren(this.rejilla = h('canvas', { class: 'lz-grid' }), h('div', { class: 'lz-info' }, `«${this.glifo}» · ${g.ancho}×${this.G} · línea base en la fila ${F.base}`));
    this.eventosRejilla(); requestAnimationFrame(() => this.pintarRejilla());
    // propiedades
    const out = h('output', {}, String(g.ancho));
    const sec = (t, ...k) => h('details', { class: 'lz-sec', open: true }, h('summary', {}, t), ...k);
    this.side.replaceChildren(
      sec('Letra «' + this.glifo + '»',
        h('div', { class: 'lz-acts' }, this.btn('✏', () => { this.fHerr = 'lapiz'; this.renderFuente(); }, { on: this.fHerr === 'lapiz', t: 'Dibujar' }), this.btn('⌫', () => { this.fHerr = 'borrar'; this.renderFuente(); }, { on: this.fHerr === 'borrar', t: 'Borrar' }),
          this.btn('⟲', () => this.fEditar(() => ({ ancho: g.ancho, filas: g.filas.map(f => '0'.repeat(f.length)) })), { t: 'Limpiar' }),
          this.btn('⧉', () => { this.clipG = structuredClone(this.filasDe(this.glifo)); this.app.ui.toast('Letra copiada'); this.renderFuente(); }, { t: 'Copiar' }),
          this.btn('📥', () => this.fEditar(() => structuredClone(this.clipG)), { t: 'Pegar', dis: !this.clipG }),
          this.btn('⇄', () => this.fEditar(() => ({ ancho: g.ancho, filas: g.filas.map(f => [...f].reverse().join('')) })), { t: 'Espejo' })),
        h('div', { class: 'lz-acts' }, ...[['←', -1, 0], ['→', 1, 0], ['↑', 0, -1], ['↓', 0, 1]].map(([ic, dx, dy]) => this.btn(ic, () => this.fEditar(() => this.desplazar(g, dx, dy)), { t: 'Mover la letra' }))),
        this.fila('Ancho', h('input', { type: 'range', min: 1, max: this.G * 2, step: 1, value: g.ancho, oninput: (e) => this.act(() => { const w = +e.target.value; out.textContent = w; const gg = this.filasDe(this.glifo); this.ponerGlifo(this.glifo, { ancho: w, filas: gg.filas.map(f => (f + '0'.repeat(64)).slice(0, w)) }); this.pintarRejilla(); this.pintarPrueba(); }), onchange: () => this.renderFuente() }), out)),
      sec('Fuente',
        this.fila('Nombre', h('input', { type: 'text', value: F.nombre, onchange: (e) => this.act(() => { F.nombre = e.target.value.slice(0, 40) || F.nombre; this.fSucio = true; this.renderFuente(); }) })),
        this.fila('Rejilla', h('select', { onchange: (e) => this.act(() => this.cambiarRejilla(+e.target.value)) }, ...[8, 10, 12, 16, 20, 24, 32].map(v => h('option', { value: v, selected: v === this.G || null }, v + ' px')))),
        this.fila('Línea base', h('input', { type: 'number', min: 1, max: this.G, step: 1, value: F.base, onchange: (e) => this.act(() => { const v = +e.target.value; F.base = isFinite(v) ? clamp(Math.round(v), 1, this.G) : F.base; this.fSucio = true; this.renderFuente(); }) })),
        this.fila('Espacio', h('input', { type: 'number', min: 1, max: this.G * 2, step: 1, value: F.espacio, onchange: (e) => this.act(() => { const v = +e.target.value; F.espacio = isFinite(v) ? clamp(Math.round(v), 1, this.G * 2) : F.espacio; this.fSucio = true; this.pintarPrueba(); }) }))),
      sec('Probar', this.prueba = h('textarea', { class: 'lz-texto', rows: 2, value: this.textoPrueba ?? 'Hola Nextco ¿Qué tal? 123', oninput: (e) => { this.textoPrueba = e.target.value; this.pintarPrueba(); } }), this.pruebaCv = h('canvas', { class: 'lz-prueba' }),
        h('p', { class: 'lz-hint' }, 'Al guardar se crea un archivo .ttf en Archivos › Fuentes. Después aparece en la lista de fuentes del texto del lienzo y de Lienzo UI.')));
    requestAnimationFrame(() => this.pintarPrueba());
  }
  desplazar(g, dx, dy) {
    const G = this.G, W = g.ancho, f = g.filas.map(r => [...r]);
    const n = Array.from({ length: G }, () => Array(W).fill('0'));
    for (let y = 0; y < G; y++) for (let x = 0; x < W; x++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && nx < W && ny >= 0 && ny < G) n[ny][nx] = f[y]?.[x] || '0'; }
    return { ancho: W, filas: n.map(r => r.join('')) };
  }
  fEditar(fn) { const antes = structuredClone(this.filasDe(this.glifo)); const g = fn(); if (!g) return; this.fUndo.push({ c: this.glifo, g: antes }); if (this.fUndo.length > 80) this.fUndo.shift(); this.ponerGlifo(this.glifo, g); this.renderFuente(); }
  fDeshacer() { const u = this.fUndo.pop(); if (!u) return; this.glifo = u.c; this.ponerGlifo(u.c, u.g); this.renderFuente(); }
  cambiarRejilla(G) {
    const F = this.fuente, viejo = F.rejilla; if (G === viejo) return;
    const dy = Math.round((G - viejo) * (F.base / viejo));
    for (const [c, g] of Object.entries(F.glifos)) {
      const filas = []; for (let y = 0; y < G; y++) { const src = g.filas?.[y - dy]; filas.push(src ? src : '0'.repeat(g.ancho)); }
      F.glifos[c] = { ancho: g.ancho, filas };
    }
    F.base = clamp(F.base + dy, 1, G); F.rejilla = G; this.fSucio = true; this.fUndo = [];
    this.app.ui.toast(`Rejilla de ${G} px (las letras se conservaron)`); this.renderFuente();
  }
  calcar() {
    const F = this.fuente, fam = this.famBase || 'sans-serif';
    const hacer = () => this.act(async () => { try { await document.fonts.load(`${F.rejilla}px ${fam}`); } catch { /* */ } this.fUndo = []; desdeFuente(F, fam); this.fSucio = true; this.app.ui.toast('Letras calcadas: ahora retócalas a mano'); this.renderFuente(); });
    if (Object.keys(F.glifos).length) this.app.ui.dialogo('¿Calcar todas las letras?', 'Se reemplazan las letras ya dibujadas por las de la fuente elegida.', [['Calcar', hacer], ['Cancelar', () => {}]]);
    else hacer();
  }
  pintarRejilla() {
    const cv = this.rejilla; if (!cv?.isConnected) return;
    const g = this.filasDe(this.glifo), G = this.G, F = this.fuente;
    const r = this.view.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1, W = r.width / z, H = r.height / z;
    const celda = Math.max(4, Math.floor(Math.min((W - 20) / Math.max(g.ancho, 4), (H - 30) / G)));
    const dpr = Math.min(2, devicePixelRatio || 1), cw = celda * g.ancho, ch = celda * G;
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, cw, ch);
    x.fillStyle = 'rgba(61,123,255,.12)'; x.fillRect(0, F.base * celda, cw, ch - F.base * celda);   // bajo la línea base
    x.fillStyle = '#111';
    for (let y = 0; y < G; y++) for (let i = 0; i < g.ancho; i++) if (g.filas[y][i] === '1') x.fillRect(i * celda, y * celda, celda, celda);
    x.strokeStyle = 'rgba(0,0,0,.15)'; x.lineWidth = 1; x.beginPath();
    for (let i = 0; i <= g.ancho; i++) { x.moveTo(i * celda + 0.5, 0); x.lineTo(i * celda + 0.5, ch); }
    for (let y = 0; y <= G; y++) { x.moveTo(0, y * celda + 0.5); x.lineTo(cw, y * celda + 0.5); }
    x.stroke();
    x.strokeStyle = '#3d7bff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, F.base * celda); x.lineTo(cw, F.base * celda); x.stroke();
    if (this.padVisible() && this.fc) { const fi = clamp(this.fc.i, 0, g.ancho - 1), fy = clamp(this.fc.y, 0, G - 1); x.strokeStyle = '#ff9a1a'; x.lineWidth = 3; x.strokeRect(fi * celda + 1.5, fy * celda + 1.5, celda - 3, celda - 3); }
    this._celda = celda;
  }
  eventosRejilla() {
    const cv = this.rejilla; let pintando = null;
    const celdaEn = (e) => { const r = cv.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1; const c = this._celda || 10; return [Math.floor((e.clientX - r.left) / z / c), Math.floor((e.clientY - r.top) / z / c)]; };
    const poner = (e) => {
      const [i, y] = celdaEn(e), g = this.filasDe(this.glifo);
      if (i < 0 || y < 0 || i >= g.ancho || y >= this.G) return;
      const v = pintando.valor;
      if (g.filas[y][i] === v) return;
      g.filas[y] = g.filas[y].slice(0, i) + v + g.filas[y].slice(i + 1);
      this.ponerGlifo(this.glifo, g); this.pintarRejilla(); this.pintarPrueba();
    };
    cv.addEventListener('pointerdown', (e) => this.act(() => {
      try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      const [i, y] = celdaEn(e), g = this.filasDe(this.glifo);
      const actual = g.filas[y]?.[i];
      this.fUndo.push({ c: this.glifo, g: structuredClone(g) }); if (this.fUndo.length > 80) this.fUndo.shift();
      pintando = { valor: this.fHerr === 'borrar' ? '0' : (this.fHerr === 'lapiz' && actual === '1' && !e.shiftKey ? '0' : '1') };
      if (this.fHerr === 'lapiz' && actual !== '1') pintando.valor = '1';
      poner(e);
    }));
    cv.addEventListener('pointermove', (e) => { if (pintando) this.act(() => poner(e)); });
    const fin = () => { if (pintando) { pintando = null; this.renderFuente(); } };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
  }
  /** vista previa con las letras tal como están (sin esperar al .ttf) */
  pintarPrueba() {
    const cv = this.pruebaCv; if (!cv?.isConnected) return;
    const F = this.fuente, G = F.rejilla, texto = this.textoPrueba ?? 'Hola Nextco ¿Qué tal? 123', k = Math.max(1, Math.floor(28 / G * 1.4));
    const lineas = texto.split('\n').slice(0, 4);
    const anchoL = (l) => [...l].reduce((s, c) => s + (c === ' ' ? F.espacio : (F.glifos[c]?.ancho || Math.round(G * 0.5)) + 1), 0);
    const W = Math.max(40, ...lineas.map(anchoL)) * k + 8, H = lineas.length * (G + 2) * k + 8;
    cv.width = W; cv.height = H; cv.style.width = Math.min(W, 260) + 'px';
    const x = cv.getContext('2d'); x.fillStyle = '#f4f4f4'; x.fillRect(0, 0, W, H); x.fillStyle = '#111';
    lineas.forEach((l, li) => { let px = 4; for (const c of l) { if (c === ' ') { px += F.espacio * k; continue; } const g = F.glifos[c]; if (!g) { x.strokeRect(px + 0.5, 4 + li * (G + 2) * k + 0.5, G * 0.5 * k - 1, G * k - 1); px += (Math.round(G * 0.5) + 1) * k; continue; } for (let y = 0; y < G; y++) for (let i = 0; i < g.ancho; i++) if (g.filas[y]?.[i] === '1') x.fillRect(px + i * k, 4 + li * (G + 2) * k + y * k, k, k); px += (g.ancho + 1) * k; } });
  }
  async guardarFuente(silencio = false) {
    const F = this.fuente; if (!F) return;
    const vacias = Object.entries(F.glifos).filter(([, g]) => !g.filas?.some(f => f.includes('1'))).map(([c]) => c);
    for (const c of vacias) delete F.glifos[c];
    if (!Object.keys(F.glifos).length) { if (!silencio) this.app.ui.toast('Dibuja al menos una letra antes de guardar'); return; }
    // .ttf (mismo id en cada guardado: lo que la usa se actualiza)
    const bytes = crearTTF(F), nombre = (F.nombre || 'Mi fuente').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 40) || 'Mi fuente';
    let ttfId = F.ttf && assets.get(F.ttf) ? F.ttf : null;
    if (ttfId) { const m = assets.get(ttfId); await assets.put({ ...m, name: nombre + '.ttf', size: bytes.length }, bytes); }
    else ttfId = (await assets.add(new File([bytes], nombre + '.ttf', { type: 'font/ttf' }), 'Fuentes')).id;
    F.ttf = ttfId;
    try { await recargarFuente(ttfId); } catch (e) { console.warn(e); throw new Error('El navegador no aceptó la fuente generada'); }
    const blob = new Blob([JSON.stringify(F)], { type: 'application/json' });
    if (this.fuenteId && assets.get(this.fuenteId)) { const m = assets.get(this.fuenteId); await assets.put({ ...m, name: nombre + '.fuente', size: blob.size }, await blob.arrayBuffer()); }
    else this.fuenteId = (await assets.add(new File([blob], nombre + '.fuente', { type: 'application/json' }), 'Fuentes')).id;
    this.fSucio = false;
    window.nxLog?.('fuente guardada', `${Object.keys(F.glifos).length} letras ${bytes.length} B`);
    if (!silencio) { this.app.ui.toast(`Fuente «${nombre}» guardada (${Object.keys(F.glifos).length} letras): ya aparece en la lista de fuentes`); this.render(); }
    return ttfId;
  }
}
