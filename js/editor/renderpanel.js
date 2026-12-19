// Ventana de Render por imagen (v3.13), espacio "Render".
// Izquierda: el resultado y los ajustes (lente, salida, película, sombreado, pasadas, cartel).
// Derecha: la vista 3D con el cuadro naranja de lo que va a salir.
import * as THREE from 'three';
import { h } from './dom.js';
import { assets } from '../core/assets.js';
import * as MAT from '../core/materials.js';
import { defaultData } from '../core/gameobject.js';
import { RENDER_DEFAULTS, PASADAS, MATCAP_LISTA, cfgCompleta, renderizar, renderizarGiro, encuadre, matcapURL, aCanvas, aPNG, renderizarAnimacion, duracionEscena, FORMATOS_ANIM } from '../core/render.js';
import { videoDisponible } from '../core/webm.js';

const KEY = 'nextco_render';
const PESTANAS = [['resultado', 'Resultado'], ['camara', 'Cámara'], ['salida', 'Salida'], ['sombreado', 'Sombreado'], ['pasadas', 'Pasadas'], ['animacion', 'Animación'], ['cartel', 'Cartel']];
const leer = () => { try { return cfgCompleta(JSON.parse(localStorage.getItem(KEY)) || {}); } catch { return cfgCompleta(); } };

export class RenderPanel {
  constructor(app) {
    this.app = app; this.isOpen = false; this.cfg = leer(); this.tab = 'camara';
    this.res = null; this.pasada = 'color'; this.zoom = 0; this.pan = [0, 0]; this.ocupado = false; this.guardados = {};
    this.el = h('div', { id: 'render', class: 'hidden', 'aria-label': 'Render por imagen' });
    document.getElementById('editor-ui').append(this.el);
    this.build();
    // el cuadro naranja se rehace al cambiar la selección o los ajustes (con freno)
    app.on?.('select', () => { if (this.isOpen) this.marcoLuego(); });
    app.on?.('transform', () => { if (this.isOpen) this.marcoLuego(); });
  }
  guardarCfg() { try { localStorage.setItem(KEY, JSON.stringify(this.cfg)); } catch { /* */ } }
  open() {
    if (this.isOpen) return;
    this.isOpen = true; this.el.classList.remove('hidden'); document.body.classList.add('rd-on');
    if (!this.app.selected && this.cfg.objetivo === 'seleccion') {   // algo que fotografiar
      const g = [...this.app.objects.values()].find(o => o.visible && !['luz', 'spawn', 'camara', 'trigger', 'vacio', 'terreno', 'mapa'].includes(o.userData.entity?.type));
      if (g) this.app.select(g.userData.entity.id);
    }
    this.pintar(); this.marcoLuego();
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false; this.el.classList.add('hidden'); document.body.classList.remove('rd-on');
    this.quitarMarco();
  }

  // ------------------------------------------------------------ estructura
  build() {
    const top = h('div', { class: 'rd-top' },
      this.bRender = h('button', { class: 'rd-go', onclick: () => this.render() }, '▶ Renderizar'),
      h('button', { title: 'Renderiza N vistas alrededor del objeto y las junta en una hoja de sprites', onclick: () => this.render('giro') }, '↻ Giro'),
      h('button', { title: 'Foto de la vista 3D tal como se ve ahora', onclick: () => this.render('vista') }, '▣ Vista'),
      this.bAnim = h('button', { title: 'Renderiza la animación de la escena fotograma a fotograma', onclick: () => this.renderAnim() }, '🎞 Animación'),
      this.prog = h('span', { class: 'rd-prog' }, ''));
    this.tabs = h('div', { class: 'rd-tabs', role: 'tablist' });
    this.body = h('div', { class: 'rd-body' });
    this.el.append(top, this.tabs, this.body);
  }
  pintar() {
    this.tabs.replaceChildren(...PESTANAS.map(([k, t]) => h('button', { class: 'rd-tab' + (k === this.tab ? ' on' : ''), role: 'tab', 'aria-selected': k === this.tab ? 'true' : 'false', onclick: () => { this.tab = k; this.pintar(); } }, t)));
    this.body.replaceChildren(this['pag_' + this.tab]());
    if (this.tab === 'resultado') requestAnimationFrame(() => this.dibujarVista());
  }
  set(k, v, repintar = false) {
    const ruta = k.split('.'); let o = this.cfg;
    for (let i = 0; i < ruta.length - 1; i++) o = o[ruta[i]];
    o[ruta.at(-1)] = v; this.guardarCfg(); this.marcoLuego();
    if (repintar) this.pintar();
  }
  get(k) { return k.split('.').reduce((o, p) => o?.[p], this.cfg); }

  // ------------------------------------------------------------ controles
  fila(label, ...ctl) { return h('div', { class: 'rd-row' }, h('label', {}, label), h('div', { class: 'rd-ctl' }, ...ctl)); }
  sel(k, ops, rep = true) {
    return h('select', { onchange: (e) => this.set(k, e.target.value, rep) }, ...ops.map(([v, t]) => h('option', { value: v, selected: String(this.get(k)) === String(v) || null }, t)));
  }
  seg(k, ops, rep = true) {
    return h('div', { class: 'rd-seg' }, ...ops.map(([v, t]) => h('button', { class: String(this.get(k)) === String(v) ? 'on' : '', onclick: () => this.set(k, v, rep) }, t)));
  }
  num(k, min, max, step = 1, rep = false) {
    return h('input', { type: 'number', min, max, step, value: this.get(k), onchange: (e) => { let v = +e.target.value; if (!isFinite(v)) v = RENDER_DEFAULTS[k] ?? min; v = Math.max(min, Math.min(max, v)); e.target.value = v; this.set(k, v, rep); } });
  }
  rango(k, min, max, step) {
    const out = h('output', {}, String(this.get(k)));
    return [h('input', { type: 'range', min, max, step, value: this.get(k), oninput: (e) => { out.textContent = e.target.value; this.set(k, +e.target.value); } }), out];
  }
  chk(k, texto, rep = true) {
    return h('label', { class: 'rd-chk' }, h('input', { type: 'checkbox', checked: !!this.get(k) || null, onchange: (e) => this.set(k, e.target.checked, rep) }), texto);
  }
  color(k) { return h('input', { type: 'color', value: this.get(k), onchange: (e) => this.set(k, e.target.value) }); }
  seccion(titulo, ...hijos) { return h('details', { class: 'rd-sec', open: true }, h('summary', {}, titulo), ...hijos.filter(Boolean)); }

  // ------------------------------------------------------------ páginas
  pag_camara() {
    const c = this.cfg, orto = c.lente === 'orto', pano = c.lente === 'pano';
    return h('div', {},
      this.seccion('Objetivo',
        this.fila('Qué', this.seg('objetivo', [['seleccion', 'Seleccionado'], ['escena', 'Escena'], ['vista', 'Vista 3D']])),
        c.objetivo !== 'vista' && !pano ? this.fila('', this.chk('aislar', 'Solo el objetivo (fondo vacío)')) : null,
        c.objetivo === 'seleccion' ? h('p', { class: 'rd-hint' }, this.app.objects.get(this.app.selected)?.userData.entity?.name ? '◆ ' + this.app.objects.get(this.app.selected).userData.entity.name : 'Toca un objeto en la vista 3D o en la jerarquía') : null),
      this.seccion('Lente',
        this.fila('Tipo', this.seg('lente', [['persp', 'Perspectiva'], ['orto', 'Ortográfica'], ['pano', 'Panorámica 360°']])),
        !pano && c.objetivo !== 'vista' ? this.fila('', this.chk('auto', 'Encuadre automático')) : null,
        !pano && c.auto && c.objetivo !== 'vista' ? this.fila('Margen %', ...this.rango('margen', 0, 40, 1)) : null,
        orto && !c.auto ? this.fila('Escala ortográfica (m)', this.num('escalaOrto', 0.01, 10000, 0.01)) : null,
        c.lente === 'persp' && c.objetivo !== 'vista' ? this.fila('Distancia focal (mm)', this.num('focal', 8, 300, 1)) : null,
        c.lente === 'persp' && !c.auto && c.objetivo !== 'vista' ? this.fila('Distancia (m)', this.num('distancia', 0.1, 10000, 0.1)) : null,
        !pano && c.objetivo !== 'vista' ? this.fila('Desplazamiento X', this.num('shiftX', -2, 2, 0.01)) : null,
        !pano && c.objetivo !== 'vista' ? this.fila('Desplazamiento Y', this.num('shiftY', -2, 2, 0.01)) : null,
        (!c.auto && c.lente === 'persp') || pano ? this.fila('Recorte inicio (m)', this.num('clipIni', 0.001, 1000, 0.01)) : null,
        (!c.auto && c.lente === 'persp') || pano ? this.fila('Recorte fin (m)', this.num('clipFin', 0.1, 100000, 1)) : null),
      !pano && c.objetivo !== 'vista' ? this.seccion('Dirección',
        this.fila('Desde', this.sel('dir', [['frente', 'Frente'], ['atras', 'Atrás'], ['izquierda', 'Izquierda'], ['derecha', 'Derecha'], ['arriba', 'Arriba'], ['abajo', 'Abajo'], ['iso', 'Isométrica'], ['vista', 'Como la vista 3D']])),
        this.fila('Giro °', ...this.rango('giro', -180, 180, 1)),
        this.fila('Elevación °', ...this.rango('elev', -89, 89, 1))) : null);
  }
  pag_salida() {
    const c = this.cfg, nv = this.app.engine.nivel || 'medio';
    return h('div', {},
      this.seccion('Formato',
        this.fila('Resolución X', this.num('resX', 8, 8192, 1)),
        this.fila('Resolución Y', this.num('resY', 8, 8192, 1)),
        this.fila('%', this.sel('pct', [[25, '25 %'], [50, '50 %'], [100, '100 %'], [200, '200 %']], false)),
        this.fila('Proporción', this.sel('proporcion', [['objeto', 'Ajustada al objeto'], ['libre', 'Libre (X × Y)'], ['1:1', '1:1'], ['16:9', '16:9'], ['9:16', '9:16'], ['2:1', '2:1']])),
        h('div', { class: 'rd-pre' }, ...[256, 512, 1024, 2048].map(n => h('button', { onclick: () => { this.cfg.resX = this.cfg.resY = n; this.guardarCfg(); this.pintar(); this.marcoLuego(); } }, n + ' px'))),
        h('p', { class: 'rd-hint' }, c.proporcion === 'objeto' ? 'El lado mayor usa la resolución más grande; el otro sigue la forma del objeto.' : '')),
      this.seccion('Muestreo',
        this.fila('Muestras', this.seg('muestras', [[1, '1'], [4, '4'], [9, '9'], [16, '16']], false)),
        h('p', { class: 'rd-hint' }, `Suaviza los bordes dibujando más grande y promediando. Aparato de nivel ${nv}: se dibuja por mosaicos para no llenar la memoria de video.`)),
      this.seccion('Película',
        this.fila('Exposición', ...this.rango('exposicion', 0.1, 4, 0.05)),
        this.fila('Fondo', this.seg('fondo', [['transparente', 'Transparente'], ['mundo', 'Mundo'], ['color', 'Color']])),
        c.fondo === 'color' ? this.fila('Color de fondo', this.color('fondoColor')) : null,
        this.fila('', this.chk('niebla', 'Con niebla'))),
      this.seccionLienzo());
  }
  /** lienzo 2D encima del render (títulos, marcos, logos); en animación, cada capa con su tramo de tiempo */
  seccionLienzo() {
    const docs = assets.list('lienzo'), id = this.cfg.lienzo || '';
    const existe = !id || docs.some(d => d.id === id);
    return this.seccion('Lienzo encima',
      this.fila('Lienzo', h('select', { onchange: (e) => this.set('lienzo', e.target.value, false) },
        h('option', { value: '', selected: !id || null }, 'Ninguno'),
        ...docs.map(d => h('option', { value: d.id, selected: d.id === id || null }, d.name.replace(/\.lienzo$/, ''))),
        !existe ? h('option', { value: id, selected: true }, '(borrado)') : null)),
      h('div', { class: 'rd-pre' }, h('button', { onclick: () => this.app.ui.ws?.go('dibujo') }, '✎ Abrir Lienzo 2D')),
      h('p', { class: 'rd-hint' }, docs.length ? 'Se dibuja encima de la imagen y de cada fotograma de la animación, sin deformarse. Las capas con «Tiempo en video» aparecen solo en su tramo.' : 'Crea un lienzo en el espacio Lienzo 2D (títulos, marcos, logos) y elígelo aquí.'));
  }
  pag_sombreado() {
    const c = this.cfg;
    return h('div', {},
      this.seccion('Iluminación',
        this.seg('luz', [['escena', 'Escena'], ['estudio', 'Estudio'], ['matcap', 'MatCap'], ['plana', 'Plana']]),
        c.luz === 'matcap' ? h('div', { class: 'rd-mc' }, ...MATCAP_LISTA.map(m => h('button', { class: c.matcap === m.id ? 'on' : '', title: m.nombre, onclick: () => this.set('matcap', m.id, true) }, h('img', { src: matcapURL(m.id), alt: m.nombre }), h('span', {}, m.nombre)))) : null,
        c.luz === 'estudio' ? this.fila('Rotación °', ...this.rango('rotEstudio', -180, 180, 1)) : null,
        h('p', { class: 'rd-hint' }, { escena: 'Las luces, el cielo y las sombras de la escena, como en el juego.', estudio: 'Luz de estudio fija (tres luces), igual para todo objeto.', matcap: 'Una esfera pintada da la luz. "Normales" pinta la dirección de cada cara: así se saca un mapa normal.', plana: 'Sin luz: solo el color.' }[c.luz])),
      c.luz !== 'escena' && !(c.luz === 'matcap' && c.matcap === 'normal') ? this.seccion('Color',
        this.seg('color', [['material', 'Material'], ['textura', 'Textura'], ['aleatorio', 'Aleatorio'], ['personalizado', 'Fijo'], ['vertices', 'Vértices']]),
        c.color === 'personalizado' ? this.fila('Color', this.color('colorFijo')) : null) : null,
      this.seccion('Opciones',
        this.fila('', this.chk('carasTraseras', 'Ocultar caras traseras')),
        c.luz === 'estudio' ? this.fila('', this.chk('especular', 'Brillo especular')) : null,
        this.fila('', this.chk('contorno', 'Contorno')),
        c.contorno ? this.fila('Color y ancho', this.color('contornoColor'), this.num('contornoAncho', 1, 8, 1)) : null,
        this.fila('', this.chk('cavidad', 'Cavidad (huecos y cantos)')),
        c.cavidad ? this.fila('Fuerza', ...this.rango('cavidadFuerza', 0.2, 3, 0.1)) : null));
  }
  pag_pasadas() {
    return h('div', {},
      this.seccion('Imágenes que salen',
        ...Object.entries(PASADAS).map(([k, t]) => this.fila('', this.chk('pasadas.' + k, t + ({ color: ' (con luz)', albedo: ' (color sin luz)', normal: ' (mapa normal)', alfa: ' (máscara)', profundidad: ' (cerca = blanco)' }[k] || ''), false))),
        this.fila('Mapa normal', this.seg('normalDX', [[false, 'OpenGL (Y+)'], [true, 'DirectX (Y−)']], false))),
      this.seccion('Giro (hoja de sprites)',
        this.fila('Vistas', this.seg('vistas', [[4, '4'], [8, '8'], [12, '12'], [16, '16']], false)),
        h('p', { class: 'rd-hint' }, 'El botón ↻ Giro fotografía el objeto desde N ángulos alrededor, con el mismo tamaño, y arma una sola imagen en cuadrícula.')));
  }
  pag_animacion() {
    const A = this.cfg.anim, dur = duracionEscena(this.app), fps = +A.fps || 24;
    const animados = [...this.app.objects.values()].filter(g => g.userData.entity?.animator?.clips?.length).map(g => g.userData.entity);
    const tot = Math.floor((Math.max(A.desde, A.hasta) - A.desde) / Math.max(1, A.paso)) + 1;
    return h('div', {},
      this.seccion('Fotogramas',
        this.fila('Desde (fotograma)', this.num('anim.desde', 0, 100000, 1)),
        this.fila('Hasta (fotograma)', this.num('anim.hasta', 0, 100000, 1)),
        this.fila('Fotogramas por segundo', this.sel('anim.fps', [[12, '12'], [15, '15'], [24, '24'], [25, '25'], [30, '30'], [60, '60']], true)),
        this.fila('Paso', this.sel('anim.paso', [[1, 'Todos'], [2, '1 de cada 2'], [3, '1 de cada 3'], [4, '1 de cada 4']], true)),
        h('div', { class: 'rd-pre' }, h('button', { onclick: () => { this.cfg.anim.desde = 0; this.cfg.anim.hasta = Math.max(1, Math.round((dur || 2) * fps) - 1); this.guardarCfg(); this.pintar(); } }, `Toda la animación (${(dur || 0).toFixed(2)} s)`)),
        h('p', { class: 'rd-hint' }, `${tot} fotograma(s) · ${(tot * Math.max(1, A.paso) / fps).toFixed(2)} s de video. Objetos animados: ${animados.length ? animados.map(d => d.name).slice(0, 6).join(', ') + (animados.length > 6 ? '…' : '') : 'ninguno (anima algo en el espacio Animación)'}.`)),
      this.seccion('Salida',
        this.fila('Formato', this.seg('anim.formato', Object.entries(FORMATOS_ANIM))),
        A.formato === 'webm' && !videoDisponible() ? h('p', { class: 'rd-aviso' }, '⚠ Este navegador no codifica video: elige Secuencia PNG u Hoja de sprites.') : null,
        this.fila('', this.chk('anim.camFija', 'Cámara fija (encuadre del primer fotograma)')),
        h('p', { class: 'rd-hint' }, { webm: 'Video para la web o para un objeto de video del juego. Con fondo transparente guarda el alfa si el navegador puede.', png: 'Un PNG por fotograma, en un .zip. Sirve para editar en otro programa.', hoja: 'Todos los fotogramas en una sola imagen en cuadrícula, para usar como sprite animado.' }[A.formato] || ''),
        h('p', { class: 'rd-hint' }, 'Usa la cámara, la salida, la película y el sombreado de las otras pestañas.')),
      h('div', { class: 'rd-acts' }, h('button', { class: 'rd-go', onclick: () => this.renderAnim() }, '🎞 Renderizar animación')));
  }
  pag_cartel() {
    const c = this.cfg.cartel, sel = this.app.objects.get(this.app.selected)?.userData.entity;
    const copias = sel ? this.copiasDe(sel).length : 0;
    return h('div', {},
      this.seccion('Plano con la imagen',
        this.fila('Tipo', this.sel('cartel.tipo', [['vertical', 'Mira a la cámara (gira en Y)'], ['fijo', 'Plano fijo'], ['cruzado', 'Cruzado (2 planos)'], ['estrella', 'Estrella (3 planos)']], false)),
        this.fila('Método de alfa', this.seg('cartel.metodo', [['recorte', 'Recorte'], ['tramado', 'Tramado'], ['mezcla', 'Mezcla']], false)),
        this.fila('Umbral de recorte', ...this.rango('cartel.corte', 0.05, 0.95, 0.05)),
        this.fila('Intensidad del normal', ...this.rango('cartel.normal', 0, 2, 0.01)),
        this.fila('', this.chk('cartel.dobleCara', 'Dos caras', false)),
        this.fila('', this.chk('cartel.sinLuz', 'Sin luz (la luz ya viene en la imagen)', false))),
      this.seccion('Reemplazar',
        this.seg('cartel.reemplazar', [['no', 'No (al lado)'], ['este', 'Este objeto'], ['copias', `Todas las copias${copias ? ' (' + copias + ')' : ''}`]], true),
        h('p', { class: 'rd-hint' }, 'Los originales no se borran: quedan ocultos en la jerarquía, por si quieres volver atrás.')),
      h('div', { class: 'rd-acts' }, h('button', { class: 'rd-go', onclick: () => this.crearCartel() }, '🌲 Crear cartel con el último render')),
      h('p', { class: 'rd-hint' }, 'Usa la imagen de Color (y la de Normal si salió). Para árboles: cámara Ortográfica, fondo Transparente, pasadas Color + Normal.'));
  }
  pag_resultado() {
    if (this.resAnim && this.resAnimNuevo) return this.pag_resAnim();
    const R = this.res;
    this.lienzo = h('canvas', { class: 'rd-canvas' });
    const chips = R ? h('div', { class: 'rd-chips' }, ...Object.keys(R.imagenes).map(k => h('button', { class: k === this.pasada ? 'on' : '', onclick: () => { this.pasada = k; this.pintar(); } }, PASADAS[k] || (k === 'giro' ? 'Giro' : k)))) : null;
    const info = R ? h('div', { class: 'rd-info' }, `${R.W}×${R.H} px · ${R.s ? R.s * R.s + ' muestras · ' : ''}${(R.ms / 1000).toFixed(1)} s${R.hoja ? ` · ${R.hoja.vistas} vistas en ${R.hoja.cols}×${R.hoja.filas}` : ''}`) : h('div', { class: 'rd-info' }, 'Todavía no hay render. Ajusta la cámara y toca ▶ Renderizar.');
    const avisos = R?.avisos?.length ? h('div', { class: 'rd-aviso' }, ...R.avisos.map(a => h('div', {}, '⚠ ' + a))) : null;
    const vista = h('div', { class: 'rd-view' }, this.lienzo,
      h('div', { class: 'rd-zoom' },
        h('button', { title: 'Ajustar', onclick: () => { this.zoom = 0; this.pan = [0, 0]; this.dibujarVista(); } }, '⤢'),
        h('button', { title: 'Tamaño real', onclick: () => { this.zoom = 1; this.pan = [0, 0]; this.dibujarVista(); } }, '1:1'),
        h('button', { title: 'Acercar', onclick: () => { this.zoom = (this.zoom || this.ajuste()) * 1.5; this.dibujarVista(); } }, '+'),
        h('button', { title: 'Alejar', onclick: () => { this.zoom = (this.zoom || this.ajuste()) / 1.5; this.dibujarVista(); } }, '−')));
    this.arrastre(this.lienzo);
    return h('div', { class: 'rd-res' }, chips, vista, info, avisos,
      R ? h('div', { class: 'rd-acts' },
        h('button', { onclick: () => this.guardar() }, '💾 Guardar en Archivos'),
        h('button', { onclick: () => this.descargar() }, '⬇ Descargar'),
        R.imagenes.color && R.tam ? h('button', { class: 'rd-go', onclick: () => this.crearCartel() }, '🌲 Crear cartel') : null) : null);
  }

  pag_resAnim() {
    const R = this.resAnim;
    const vista = h('div', { class: 'rd-view' });
    if (R.tipo === 'webm' && R.blob) { this._urlVid && URL.revokeObjectURL(this._urlVid); this._urlVid = URL.createObjectURL(R.blob); vista.append(h('video', { class: 'rd-video', src: this._urlVid, controls: true, loop: true, muted: true, playsinline: true, autoplay: true })); }
    else if (R.tipo === 'hoja' && R.blob) { this._urlVid && URL.revokeObjectURL(this._urlVid); this._urlVid = URL.createObjectURL(R.blob); vista.append(h('img', { class: 'rd-video', src: this._urlVid, alt: 'Hoja de sprites' })); }
    else if (R.primero) { const cv = aCanvas(R.primero); cv.className = 'rd-video'; vista.append(cv); }
    const kb = R.blob ? (R.blob.size / 1024).toFixed(0) + ' KB' : '';
    return h('div', { class: 'rd-res' },
      h('div', { class: 'rd-chips' }, h('button', { class: 'on' }, FORMATOS_ANIM[R.tipo] || R.tipo), this.res ? h('button', { onclick: () => { this.resAnimNuevo = false; this.pintar(); } }, 'Ver la última imagen') : null),
      vista,
      h('div', { class: 'rd-info' }, `${R.W}×${R.H} px · ${R.n} fotogramas a ${R.fps} fps · ${(R.ms / 1000).toFixed(1)} s · ${kb}${R.tipo === 'webm' ? (R.alfa ? ' · con transparencia' : '') : ''}${R.hoja ? ` · ${R.hoja.cols}×${R.hoja.filas} cuadros de ${R.hoja.lado[0]}×${R.hoja.lado[1]}` : ''}`),
      R.avisos?.length ? h('div', { class: 'rd-aviso' }, ...R.avisos.map(a => h('div', {}, '⚠ ' + a))) : null,
      h('div', { class: 'rd-acts' },
        R.tipo !== 'png' ? h('button', { onclick: () => this.guardarAnim() }, '💾 Guardar en Archivos') : null,
        h('button', { onclick: () => this.descargarAnim() }, '⬇ Descargar'),
        R.tipo === 'webm' ? h('button', { class: 'rd-go', onclick: () => this.objetoVideo() }, '📺 Crear objeto de video') : null));
  }
  async renderAnim() {
    if (this.ocupado) return;
    const t = this.app.ui.toast;
    const animados = [...this.app.objects.values()].some(g => g.userData.entity?.animator?.clips?.length);
    if (!animados) { t('No hay nada animado: anima un objeto en el espacio Animación'); this.tab = 'animacion'; this.pintar(); return; }
    this.ocupado = true; this.cancelar = false; this.el.classList.add('rd-busy');
    const bAnim = this.bAnim, txt = bAnim.textContent;
    bAnim.textContent = '■ Detener'; bAnim.onclick = null;
    const parar = () => { this.cancelar = true; };
    bAnim.addEventListener('click', parar);
    this.bRender.disabled = true;
    try {
      const R = await renderizarAnimacion(this.app, structuredClone(this.cfg), { cancelado: () => this.cancelar, onProgress: (n, tot, f) => { this.prog.textContent = `Fotograma ${f} · ${n}/${tot}`; } });
      if (!R.blob) throw new Error('No salió ningún fotograma');
      this.resAnim = R; this.resAnimNuevo = true; this.resAnimGuardado = null;
      this.tab = 'resultado'; this.pintar();
      this.prog.textContent = `${R.n} f · ${(R.ms / 1000).toFixed(1)} s`;
      window.nxLog?.('render animación listo', `${R.n} f ${R.ms} ms`);
      if (R.avisos?.length) t(R.avisos[0]);
    } catch (e) { console.error(e); this.prog.textContent = ''; t('No se pudo renderizar la animación: ' + (e.message || e)); }
    finally {
      bAnim.removeEventListener('click', parar); bAnim.textContent = txt;
      this.ocupado = false; this.bRender.disabled = false; this.el.classList.remove('rd-busy');
    }
  }
  nombreAnim() { const R = this.resAnim; return `animacion_${R.W}x${R.H}_${R.fps}fps.${R.tipo === 'webm' ? 'webm' : R.tipo === 'png' ? 'zip' : 'png'}`; }
  async guardarAnim() {
    const R = this.resAnim; if (!R?.blob) return;
    if (this.resAnimGuardado) { this.app.ui.toast('Ya está en Archivos › Renders'); return this.resAnimGuardado; }
    const tipo = R.tipo === 'webm' ? 'video/webm' : 'image/png';
    const meta = await assets.add(new File([R.blob], this.nombreAnim(), { type: tipo }), 'Renders');
    this.resAnimGuardado = meta.id; this.app.emit?.('assets');
    this.app.ui.toast('Guardado en Archivos › Renders');
    return meta.id;
  }
  descargarAnim() {
    const R = this.resAnim; if (!R?.blob) return;
    const a = h('a', { href: URL.createObjectURL(R.blob), download: this.nombreAnim() });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async objetoVideo() {
    const R = this.resAnim; if (!R?.blob || R.tipo !== 'webm') return;
    try {
      const id = await this.guardarAnim();
      const asp = R.W / Math.max(1, R.H), alto = 1.8;
      const nd = defaultData('video', { name: 'Video del render', asset: id, scl: [alto * asp, alto, 1] });
      await this.app.addEntity(nd, { select: true });
      this.app.changed();
      this.app.ui.toast('Objeto de video creado en la escena');
    } catch (e) { console.error(e); this.app.ui.toast('No se pudo crear el objeto: ' + (e.message || e)); }
  }

  // ------------------------------------------------------------ visor
  ajuste() { const img = this.res?.imagenes[this.pasada]; if (!img || !this.lienzo) return 1; const r = this.lienzo.getBoundingClientRect(); return Math.min(r.width / img.w, r.height / img.h) || 1; }
  dibujarVista() {
    const cv = this.lienzo; if (!cv || !cv.isConnected) return;
    const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr));
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const T = 10; for (let j = 0; j * T < r.height; j++) for (let i = 0; i * T < r.width; i++) { x.fillStyle = (i + j) % 2 ? '#3a3a3e' : '#2c2c30'; x.fillRect(i * T, j * T, T, T); }
    const img = this.res?.imagenes[this.pasada] || (this.res && Object.values(this.res.imagenes)[0]);
    if (!img) return;
    if (!this._cache || this._cache.img !== img) this._cache = { img, cv: aCanvas(img) };
    const z = this.zoom || this.ajuste(), w = img.w * z, hh = img.h * z;
    x.imageSmoothingEnabled = z < 1;
    x.drawImage(this._cache.cv, (r.width - w) / 2 + this.pan[0], (r.height - hh) / 2 + this.pan[1], w, hh);
  }
  arrastre(cv) {
    let p0 = null;
    cv.addEventListener('pointerdown', (e) => { p0 = [e.clientX - this.pan[0], e.clientY - this.pan[1]]; try { cv.setPointerCapture(e.pointerId); } catch { /* */ } });
    cv.addEventListener('pointermove', (e) => { if (!p0) return; this.pan = [e.clientX - p0[0], e.clientY - p0[1]]; this.dibujarVista(); });
    cv.addEventListener('pointerup', () => { p0 = null; });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom = (this.zoom || this.ajuste()) * (e.deltaY < 0 ? 1.2 : 1 / 1.2); this.dibujarVista(); }, { passive: false });
  }

  // ------------------------------------------------------------ render
  async render(modo) {
    if (this.ocupado) return this.app.ui.toast('Espera a que termine el render');
    this.ocupado = true; this.bRender.disabled = true; this.el.classList.add('rd-busy');
    const t = this.app.ui.toast;
    try {
      const cfg = structuredClone(this.cfg);
      if (modo === 'vista') { cfg.objetivo = 'vista'; cfg.lente = 'persp'; cfg.proporcion = 'libre'; if (cfg.fondo === 'transparente') cfg.fondo = 'mundo'; }
      const progreso = (n, tot, p) => { this.prog.textContent = `${PASADAS[p] || (p === 'giro' ? 'Giro' : p)} ${n}/${tot}`; };
      const R = modo === 'giro' ? await renderizarGiro(this.app, cfg, { onProgress: progreso }) : await renderizar(this.app, cfg, { onProgress: progreso });
      this.res = R; this.guardados = {}; this._cache = null; this.resAnimNuevo = false;
      this.pasada = R.imagenes.color ? 'color' : Object.keys(R.imagenes)[0];
      this.zoom = 0; this.pan = [0, 0];
      this.tab = 'resultado'; this.pintar();
      this.prog.textContent = `${R.W}×${R.H} · ${(R.ms / 1000).toFixed(1)} s`;
      window.nxLog?.('render listo', `${R.W}×${R.H} ${R.ms} ms`);
      if (R.avisos?.length) t(R.avisos[0]);
    } catch (e) {
      console.error(e); this.prog.textContent = '';
      t('No se pudo renderizar: ' + (e.message || e));
    } finally {
      this.ocupado = false; this.bRender.disabled = false; this.el.classList.remove('rd-busy');
    }
  }
  nombreBase() {
    const d = this.app.objects.get(this.app.selected)?.userData.entity;
    const n = this.res?.cfg?.objetivo === 'seleccion' && d ? d.name : this.res?.cfg?.objetivo === 'vista' ? 'vista' : 'escena';
    return (n || 'render').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 30) || 'render';
  }
  /** guarda las pasadas en Archivos › Renders; devuelve { pasada: id } */
  async guardar(solo) {
    const R = this.res; if (!R) return {};
    const lista = (solo || Object.keys(R.imagenes)).filter(k => R.imagenes[k]);
    const base = this.nombreBase();
    for (const k of lista) {
      if (this.guardados[k]) continue;
      const blob = await aPNG(R.imagenes[k]);
      const meta = await assets.add(new File([blob], `${base}_${k}.png`, { type: 'image/png' }), 'Renders');
      this.guardados[k] = meta.id;
    }
    if (!solo) this.app.ui.toast(`Guardado en Archivos › Renders (${lista.length} imagen${lista.length === 1 ? '' : 'es'})`);
    this.app.emit?.('assets');
    return this.guardados;
  }
  async descargar() {
    const R = this.res; if (!R) return;
    const k = this.pasada, blob = await aPNG(R.imagenes[k]);
    const a = h('a', { href: URL.createObjectURL(blob), download: `${this.nombreBase()}_${k}.png` });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  // ------------------------------------------------------------ cartel
  copiasDe(d) {
    const todas = [...this.app.objects.values()].map(g => g.userData.entity).filter(Boolean);
    if (d.type === 'modelo') return todas.filter(x => x.type === 'modelo' && x.asset && x.asset === d.asset);
    if (d.type === 'malla') { const s = JSON.stringify(d.mesh); return todas.filter(x => x.type === 'malla' && x.mesh && JSON.stringify(x.mesh).length === s.length && JSON.stringify(x.mesh) === s && String(x.mats) === String(d.mats)); }
    return todas.filter(x => x.type === d.type && String(x.mats || '') === String(d.mats || '') && (x.texture || '') === (d.texture || '') && String(x.scl) === String(d.scl));
  }
  async crearCartel() {
    const app = this.app, R = this.res, t = app.ui.toast;
    if (!R?.imagenes.color || !R.tam || R.cfg.lente === 'pano') return t('Primero renderiza el objeto con la pasada Color (no panorámica)');
    if (R.cfg.objetivo !== 'seleccion') return t('El cartel se hace del objeto seleccionado: cambia "Qué" a Seleccionado y renderiza');
    const orig = app.objects.get(app.selected); if (!orig) return t('Selecciona el objeto que renderizaste');
    const d0 = orig.userData.entity, c = this.cfg.cartel;
    try {
      const ids = await this.guardar(R.imagenes.normal ? ['color', 'normal'] : ['color']);
      const m = MAT.newMat({
        name: 'Cartel ' + (d0.name || ''), color: '#ffffff', map: 'img:' + ids.color, normalMap: ids.normal ? 'img:' + ids.normal : '', normalScale: c.normal,
        blend: c.metodo, alphaCut: c.corte, side: c.dobleCara ? 'ambas' : 'frente', unlit: !!c.sinLuz, rough: 0.95, metal: 0, spec: 0.1,
      });
      // el plano ocupa exactamente el cuadro del render; su pie queda en el borde de abajo del cuadro
      const T = R.tam, pie = T.centro.clone().addScaledVector(T.up, -T.h / 2);
      const n = T.dir.clone().negate(); n.y = 0; if (n.lengthSq() < 1e-6) n.set(0, 0, 1); n.normalize();
      const yaw = Math.atan2(n.x, n.z);
      const mundo = new THREE.Matrix4().compose(pie, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0)), new THREE.Vector3(T.w, T.h, 1));
      orig.updateMatrixWorld(true);
      const rel = orig.matrixWorld.clone().invert().multiply(mundo);   // el cartel visto desde el objeto
      const quad = { billboard: c.tipo === 'vertical' ? 'vertical' : 'ninguno', cutout: c.corte, unlit: !!c.sinLuz, lib: true, planos: c.tipo === 'cruzado' ? 2 : c.tipo === 'estrella' ? 3 : 1 };
      const destinos = c.reemplazar === 'copias' ? this.copiasDe(d0) : [d0];
      const nuevos = [];
      for (const d of destinos) {
        const g = app.objects.get(d.id); if (!g) continue;
        g.updateMatrixWorld(true);
        const M = g.matrixWorld.clone().multiply(rel), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
        M.decompose(p, q, s);
        const e = new THREE.Euler().setFromQuaternion(q);
        const nd = defaultData('quad', {
          name: (d.name || 'Objeto') + ' (cartel)', texture: '', mats: [m.id], tag: 'Decoración', solid: false,
          pos: [p.x, p.y, p.z], rot: [e.x, e.y, e.z].map(THREE.MathUtils.radToDeg), scl: [Math.abs(s.x), Math.abs(s.y), 1], quad: { ...quad },
        });
        await app.addEntity(nd, { silent: true });
        nuevos.push(nd.id);
        if (c.reemplazar !== 'no') { d.visible = false; await app.updateEntity(d.id); }
      }
      if (c.reemplazar === 'no' && nuevos[0]) {   // al lado del original, para comparar
        const nd = app.objects.get(nuevos[0]).userData.entity; nd.pos[0] += T.w * 1.1; await app.updateEntity(nd.id);
      }
      app.emit('scene'); app.changed();
      if (nuevos.length) app.select(nuevos[0]);
      t(nuevos.length > 1 ? `${nuevos.length} carteles creados; los originales quedaron ocultos` : c.reemplazar === 'no' ? 'Cartel creado al lado del original' : 'Cartel creado; el original quedó oculto');
      window.nxLog?.('cartel', `${nuevos.length}`);
    } catch (e) { console.error(e); t('No se pudo crear el cartel: ' + (e.message || e)); }
  }

  // ------------------------------------------------------------ cuadro naranja en la vista 3D
  marcoLuego() { clearTimeout(this._mt); this._mt = setTimeout(() => this.marco(), 180); }
  quitarMarco() { if (this._marco) { this._marco.parent?.remove(this._marco); this._marco.geometry.dispose(); this._marco.material.dispose(); this._marco = null; this.app.engine.invalidate?.(); } }
  marco() {
    this.quitarMarco();
    if (!this.isOpen || this.cfg.lente === 'pano' || this.cfg.objetivo === 'vista') return;
    let E; try { E = encuadre(this.app, this.cfg); } catch { return; }
    if (!E.tam) return;
    const T = E.tam, c = T.centro, hw = T.w / 2, hh = T.h / 2;
    const P = (u, v, w = 0) => c.clone().addScaledVector(T.der, u).addScaledVector(T.up, v).addScaledVector(T.dir, w);
    const a = [P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh)];
    const ojo = P(0, 0, -Math.max(hw, hh) * 1.6), tri = [P(-hw * 0.35, hh * 1.08), P(hw * 0.35, hh * 1.08), P(0, hh * 1.35)];
    const pts = [];
    for (let i = 0; i < 4; i++) pts.push(a[i], a[(i + 1) % 4], a[i], ojo);
    pts.push(tri[0], tri[1], tri[1], tri[2], tri[2], tri[0]);
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    this._marco = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xff9a1a, depthTest: false, transparent: true }));
    this._marco.renderOrder = 999; this._marco.userData.editorOnly = true; this._marco.userData.noShade = true;
    this.app.engine.scene.add(this._marco);
    this.app.engine.invalidate?.();
  }
}
