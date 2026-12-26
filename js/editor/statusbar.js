// Barra de estado (abajo del todo): qué hace cada botón del ratón, tecla o gesto con la herramienta actual,
// los avisos recientes y los datos de la escena. Cambia sola según el espacio, la herramienta y la operación en curso.
import { h } from './dom.js';
import { prefs } from './prefs.js';
import { Monitor } from './monitor.js';
import { iconoPad } from '../ui/padui.js';

const NS = 'http://www.w3.org/2000/svg';
/** ícono de ratón con el botón resaltado: 'izq' | 'der' | 'central' | 'rueda' | 'mover' */
function mouseIcon(btn) {
  const sv = document.createElementNS(NS, 'svg'); sv.setAttribute('viewBox', '0 0 12 16'); sv.setAttribute('width', '10'); sv.setAttribute('height', '14'); sv.setAttribute('aria-hidden', 'true'); sv.classList.add('sb-mouse');
  const P = (d, on) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); p.setAttribute('fill', on ? 'currentColor' : 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.1'); sv.append(p); };
  P('M1 6h10v4a5 5 0 0 1-10 0z', btn === 'mover');
  P('M1 6V5a5 5 0 0 1 5-5v6z', btn === 'izq');
  P('M11 6V5a5 5 0 0 0-5-5v6z', btn === 'der');
  P('M5 2.5h2v3H5z', btn === 'central' || btn === 'rueda');
  return sv;
}
const finger = (n) => h('span', { class: 'sb-finger', 'aria-hidden': 'true' }, n === 2 ? '✌' : n === 'hold' ? '☝⏱' : '☝');

export class StatusBar {
  constructor(app) {
    this.app = app; this.input = matchMedia('(pointer:fine)').matches ? 'mouse' : 'touch';
    this.keys = h('div', { class: 'sb-keys' }); this.msg = h('div', { class: 'sb-msg', 'aria-live': 'polite' }); this.stats = h('div', { class: 'sb-stats' });
    this.el = h('footer', { id: 'statusbar', 'aria-label': 'Barra de estado' }, this.keys, this.msg, this.stats);
    document.getElementById('editor-ui').append(this.el);
    // tocar los números abre el monitor de rendimiento
    this.monitor = new Monitor(app);
    this.stats.setAttribute('role', 'button'); this.stats.setAttribute('tabindex', '0'); this.stats.title = 'Monitor de rendimiento';
    this.stats.addEventListener('click', () => this.monitor.toggle());
    // ¿ratón o dedo? (lo último que se usó; los Ajustes pueden fijarlo)
    addEventListener('pointerdown', (e) => { if (e.nxPad) return; const t = e.pointerType === 'mouse' ? 'mouse' : 'touch'; if (t !== this.input) { this.input = t; this._key = ''; } }, true);
    addEventListener('keydown', () => { if (this.input !== 'mouse') { this.input = 'mouse'; this._key = ''; } }, true);
    // qué hay bajo el ratón (editor UV, Lógica, vista 3D…)
    addEventListener('pointerover', (e) => { const z = e.target.closest?.('#nodeed') ? 'nodos' : e.target.closest?.('#tpaint') ? 'tpaint' : e.target.closest?.('#uved') ? 'uv' : e.target.closest?.('#logic') ? 'logica' : e.target.closest?.('.dock,#sheet') ? 'panel' : 'vista'; if (z !== this.zone) { this.zone = z; this._key = ''; } }, true);
    let acc = 0;
    app.engine.updaters.add((dt) => { acc += dt; if (acc < 0.2) return; acc = 0; this.update(); });
  }
  mode() { return prefs.kbm === 'si' ? 'mouse' : prefs.kbm === 'no' ? 'touch' : this.input; }
  /** aviso en el centro de la barra (también lo usan los toasts) */
  message(text, ms = 5000) { this.msg.textContent = text; this.msg.classList.add('on'); clearTimeout(this._mt); this._mt = setTimeout(() => this.msg.classList.remove('on'), ms); }

  update() {
    if (!prefs.statusBar) return;
    const ctx = this.context(), key = JSON.stringify(ctx.hints) + '|' + ctx.title;
    if (key !== this._key) { this._key = key; this.render(ctx); }
    const st = this.statsText(); if (st !== this._st) { this._st = st; this.stats.textContent = st; }
  }
  render({ title, hints }) {
    const items = [];
    if (title) items.push(h('b', { class: 'sb-title' }, title));
    for (const [how, what] of hints) {
      const parts = [];
      for (const tok of [].concat(how)) {
        if (tok.startsWith('p:')) parts.push(iconoPad(tok.slice(2)));
        else if (tok.startsWith('m:')) parts.push(mouseIcon(tok.slice(2)));
        else if (tok.startsWith('t:')) parts.push(finger(tok === 't:2' ? 2 : tok === 't:hold' ? 'hold' : 1));
        else parts.push(h('kbd', {}, tok));
      }
      items.push(h('span', { class: 'sb-k' }, ...parts, h('span', {}, what)));
    }
    this.keys.replaceChildren(...items);
  }
  statsText() {
    const app = this.app, w = app.worldEd, out = [];
    if (w?.active && w.meshG) { const m = w.meshG.userData.entity.mesh, M = w.M, n = M?.sel?.size || 0; out.push(`Vértices ${m.v.length / 3}`, `Caras ${m.f.length}`); if (n) out.push(`Elegidos ${n}`); }
    else if (app.proj) {
      out.push(app.sceneName || '');
      out.push(`Objetos ${app.objects.size}`);
      const sel = app.objects.get(app.selected)?.userData.entity; if (sel) out.push(`▸ ${sel.name}`);
    }
    if (prefs.statusStats) { const c = this.monitor.compacto(); this.stats.style.setProperty('--mn', c.color); out.push(c.texto); }
    return out.filter(Boolean).join('  |  ');
  }

  // ---------------- qué mostrar según el contexto ----------------
  context() {
    const app = this.app, w = app.worldEd, M = this.mode() === 'mouse', ws = app.ui.ws?.cur;
    if (app.pad?.activo) return app.pad.hints();   // con mando: los íconos de sus botones
    const nav = M ? [['m:central', 'Girar vista'], [['Mayús', 'm:central'], 'Desplazar'], ['m:rueda', 'Zoom']] : [['t:1', 'Girar'], ['t:2', 'Mover y zoom']];
    // operaciones en curso (mandan sobre todo lo demás)
    if (w?.active && w.modal) {
      const m = w.modal, name = { G: 'Mover', R: 'Rotar', S: 'Escalar', B: 'Biselar' }[m.type];
      return { title: `${name}${m.axisName ? ' · eje ' + m.axisName.toUpperCase() : ''}${m.typed ? ' · ' + m.typed : ''}`, hints: [['m:izq', 'Confirmar'], ['m:der', 'Cancelar'], [m.type === 'B' ? 'm:mover' : 'X Y Z', m.type === 'B' ? 'Ancho' : 'Eje'], ['0-9', 'Valor exacto'], ['Intro', 'Confirmar'], ['Esc', 'Cancelar']] };
    }
    if (w?.active && w.radiusModal) return { title: w.radiusModal.what === 'radio' ? 'Radio del pincel' : 'Fuerza del pincel', hints: [['m:mover', 'Ajustar'], ['m:izq', 'Confirmar'], ['Esc', 'Cancelar']] };
    if (app.editor?.gizmo?.dragging) return { title: 'Transformando', hints: M ? [['m:izq', 'Soltar para confirmar'], ['Ctrl+Z', 'Deshacer']] : [['t:1', 'Suelta para confirmar'], ['t:2', 'Tocar con 2 dedos: deshacer']] };
    // Lienzo 2D (dibujo y letras)
    if (app.lienzo2d?.isOpen) {
      const L = app.lienzo2d;
      if (L.modo === 'fuente') return { title: 'Letras', hints: [[M ? 'm:izq' : 't:1', 'Pintar o borrar cuadros'], ['Ctrl+Z', 'Deshacer'], ['Ctrl+S', 'Guardar .ttf']] };
      return { title: 'Lienzo 2D', hints: M
        ? [['m:izq', 'Dibujar'], ['m:central', 'Mover la vista'], ['m:rueda', 'Zoom'], ['B P E G', 'Pincel, lápiz, borrador, relleno'], ['[ ]', 'Tamaño'], ['Ctrl+Z', 'Deshacer']]
        : [['t:1', 'Dibujar'], ['t:2', 'Mover y zoom'], ['✋', 'Solo mover']] };
    }
    // nodos de material (espacio Material)
    if (app.nodeEd?.isOpen && (this.zone === 'nodos' || (!M && ws === 'material'))) return { title: 'Nodos de material', hints: M
      ? [['m:izq', 'Arrastrar salida → entrada: unir'], ['m:izq', 'Título: mover el bloque'], ['m:izq', 'Fondo: mover la vista'], ['m:rueda', 'Zoom'], ['Mayús+A', 'Agregar nodo'], ['V', 'Ver el nodo'], ['M', 'Silenciar'], ['Supr', 'Borrar nodo'], ['F', 'Encuadrar']]
      : [['t:1', 'Arrastra de un punto a otro: unir'], ['t:1', 'Título: mover'], ['t:2', 'Zoom y mover'], ['＋ Nodo', 'Agregar'], ['👁 Ver', 'Ver el nodo elegido']] };
    // editor de texturas (espacio Texturas)
    if (w?.tp?.isOpen && (this.zone === 'tpaint' || (!M && ws === 'pintura'))) {
      const T = { pincel: 'Pincel', borrar: 'Borrador', difuminar: 'Difuminar', clonar: 'Clonar', rellenar: 'Rellenar', gotero: 'Gotero', mano: 'Mover la vista' }[w.tp.tool];
      if (w.tp.tool === 'clonar') return { title: 'Texturas · Clonar', hints: M ? [[['Ctrl', 'm:izq'], 'Fijar el origen'], [['Alt', 'm:izq'], 'Fijar el origen'], ['m:izq', 'Pintar la copia'], ['m:rueda', 'Zoom'], ['[ ]', 'Tamaño'], ['1-0', 'Opacidad'], ['Ctrl+Z', 'Deshacer']]
        : [['◎', 'Origen: tócalo y luego el punto a copiar'], ['t:1', 'Pintar la copia'], ['t:2', 'Zoom y mover'], ['↶', 'Deshacer']] };
      return { title: `Texturas · ${T}`, hints: M ? [['m:izq', w.tp.tool === 'rellenar' ? 'Rellenar' : w.tp.tool === 'gotero' ? 'Tomar color' : 'Pintar'], [['Ctrl', 'm:izq'], 'Gotero'], ['m:central', 'Mover la vista'], ['Espacio', 'Mover la vista'], ['m:rueda', 'Zoom'], ['B E S C G I', 'Herramientas'], ['[ ]', 'Tamaño'], ['1-0', 'Opacidad'], ['X', 'Cambiar color'], ['F', 'Encuadrar'], ['Ctrl+Z', 'Deshacer']]
        : [['t:1', w.tp.tool === 'rellenar' ? 'Tocar: rellenar' : 'Pintar'], ['t:2', 'Zoom y mover'], ['✎', 'Lápiz: la presión cambia el tamaño'], ['↶', 'Deshacer']] };
    }
    // editor UV bajo el ratón (o en pantalla dividida con el dedo)
    if (w?.active && w.uv?.open && (this.zone === 'uv' || (!M && ws === 'uv'))) {
      if (w.mpActive?.()) return { title: 'Editor UV · pintar', hints: M ? [['m:izq', 'Pintar'], ['m:rueda', 'Zoom'], [['Alt', 'm:izq'], 'Desplazar']] : [['t:1', 'Pintar'], ['t:2', 'Zoom y desplazar']] };
      return { title: 'Editor UV', hints: M ? [['m:izq', 'Elegir'], [['Mayús', 'm:izq'], 'Sumar'], ['m:mover', 'Arrastrar: caja'], ['G R S', 'Mover, rotar, escalar'], ['A', 'Todo'], ['L', 'Isla'], ['P', 'Fijar'], ['Alt+P', 'Soltar'], ['V', 'Coser'], ['Y', 'Separar'], ['U', 'Menú UV'], ['m:rueda', 'Zoom'], [['Alt', 'm:izq'], 'Desplazar']]
        : [['t:1', 'Tocar: elegir'], ['t:1', 'Arrastrar punto: mover'], ['t:2', 'Zoom y desplazar'], ['📌', 'Fijar'], ['🧵', 'Coser'], ['✂', 'Separar']] };
    }
    if (w?.active) {
      const T = w.M?.tool || 'tocar';
      if (w.tab === 'malla') {
        if (!M) return { title: { tocar: 'Tocar', caja: 'Caja', bucle: 'Bucle', corte: 'Corte en bucle', cuchillo: 'Cuchillo' }[T] || 'Malla', hints: [['t:1', { tocar: 'Tocar: elegir', caja: 'Arrastrar: caja', bucle: 'Tocar arista: bucle', corte: 'Tocar arista: cortar', cuchillo: 'Trazar: cortar' }[T] || 'Elegir'], ['t:2', 'Mover y zoom'], ['t:hold', 'Menú'], ['☰', 'Herramientas a la izquierda'], ['Tab', 'Salir']] };
        const tool = { corte: [['m:izq', 'Cortar en bucle'], ['m:rueda', 'Cantidad de cortes']], cuchillo: [['m:izq', 'Trazar el corte']], bucle: [['m:izq', 'Elegir bucle']] }[T];
        return { title: '', hints: [...(tool || [['m:izq', 'Elegir'], [['Mayús', 'm:izq'], 'Sumar'], [['Alt', 'm:izq'], 'Bucle'], ['m:mover', 'Arrastrar: caja']]), ['G R S', 'Mover, rotar, escalar'], ['E', 'Extruir'], ['Ctrl+R', 'Corte en bucle'], ['Ctrl+B', 'Bisel'], ['K', 'Cuchillo'], ['U', 'UV'], ['1 2 3', 'Vért. / arista / cara'], ['X', 'Borrar'], ...nav, ['Tab', 'Salir']] };
      }
      if (w.tab === 'esculpir') return { title: 'Esculpir', hints: M ? [['m:izq', 'Esculpir'], [['Ctrl', 'm:izq'], 'Invertir'], [['Mayús', 'm:izq'], 'Suavizar'], ['F', 'Radio'], ['Mayús+F', 'Fuerza'], ['1-8', 'Pincel'], ...nav] : [['t:1', 'Esculpir'], ['t:2', 'Mover y zoom'], ['✋', 'Navegar con un dedo']] };
      if (w.tab === 'pintar') return { title: w.mpActive?.() ? 'Pintar la malla' : 'Pintar el terreno', hints: M ? [['m:izq', 'Pintar'], ['F', 'Radio'], ['Mayús+F', 'Opacidad'], ['[ ]', 'Radio'], ['Ctrl+Z', 'Deshacer trazo'], ...nav] : [['t:1', 'Pintar'], ['t:2', 'Mover y zoom'], ['✋', 'Navegar con un dedo'], ['↶', 'Deshacer']] };
      return { title: 'Editor de malla', hints: [[M ? 'm:izq' : 't:1', 'Elegir punto'], ...nav] };
    }
    if (ws === 'logica') return { title: 'Lógica', hints: M ? [['m:izq', 'Arrastrar de ● a un bloque: unir'], ['m:izq', 'Soltar en el vacío: bloque nuevo'], ['m:rueda', 'Zoom'], ['Mayús+A', 'Agregar'], ['Mayús+D', 'Duplicar'], ['Supr', 'Borrar'], ['F', 'Encuadrar']]
      : [['t:1', 'Arrastrar de ●: unir'], ['t:1', 'Soltar en el vacío: bloque nuevo'], ['t:2', 'Zoom y mover'], ['⚡◇▶', 'Agregar']] };
    if (ws === 'lienzo' || app.uiEd?.active) return { title: 'Lienzo UI', hints: M ? [['m:izq', 'Elegir y arrastrar'], [['Mayús', 'm:izq'], 'Sin imán'], ['Esquinas', 'Cambiar tamaño'], ['Supr', 'Borrar'], ['Ctrl+D', 'Duplicar'], ['Ctrl+Z', 'Deshacer']] : [['t:1', 'Tocar: elegir · arrastrar: mover'], ['Esquinas', 'Tamaño'], ['📏', 'Guías con medidas']] };
    if (ws === 'mapas' || app.ui.current === 'mapa') return { title: 'Mapas', hints: [[M ? 'm:izq' : 't:1', 'Arrastrar el mapa'], [M ? 'm:rueda' : 't:2', 'Zoom'], ['▦', 'Elige la zona y construye']] };
    // escena
    if (this.zone === 'panel') return { title: '', hints: M ? [['m:izq', 'Elegir / editar'], ['m:rueda', 'Desplazar el panel'], ['⠿', 'Arrastrar el título: mover el panel']] : [['t:1', 'Tocar: elegir'], ['⠿', 'Arrastra el título para mover el panel']] };
    const sel = app.objects.get(app.selected)?.userData.entity;
    if (!M) return { title: '', hints: [['t:1', 'Tocar: elegir'], ['t:1', 'Arrastrar: girar'], ['t:2', 'Mover y zoom'], ['t:2', 'Tocar con 2: deshacer'], ['t:hold', 'Menú'], ...(sel?.type === 'malla' ? [['◇', 'Editar malla']] : [])] };
    return { title: '', hints: [['m:izq', 'Elegir'], [['m:izq', 'm:mover'], 'Girar vista'], ['m:der', 'Desplazar'], ['m:rueda', 'Zoom'], ['W E R', 'Mover, rotar, escalar'], ['F', 'Enfocar'], ['Supr', 'Borrar'], ['Ctrl+D', 'Duplicar'], ...(sel?.type === 'malla' ? [['Tab', 'Editar malla']] : []), ['F1-F9', 'Espacios'], ['Mayús+Z', 'Modo de vista']] };
  }
}
