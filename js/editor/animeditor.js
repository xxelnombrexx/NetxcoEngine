// Editor de animación (v3.14), espacio "Animación".
// Panel abajo de la vista 3D con cuatro modos:
//   Hoja    — hoja de claves: resumen, objeto y huesos; mover, copiar, pegar, borrar claves
//   Curvas  — el valor de cada eje en el tiempo; arrastrar claves en tiempo y valor
//   Capas   — capas de animación (clips que se mezclan o se suman, con peso y desfase)
//   Huesos  — esqueleto del objeto: crear, editar, posar y grabar claves de hueso
// Todo botón pasa por act(): si algo falla, avisa y el panel se vuelve a dibujar entero.
import * as THREE from 'three';
import { h } from './dom.js';
import * as AN from '../core/animation.js';
import { vistaHuesos, huesosValidos, nombreLibre, esqueletoInicial, MAX_HUESOS } from '../core/skeleton.js';

const FILA = 22, REGLA = 24, KEY = 'nextco_animed';
const COL_EJE = ['#ff5a5a', '#6bd66b', '#5aa0ff'];
const EJES = ['X', 'Y', 'Z'];
const MODOS = [['hoja', 'Hoja'], ['curvas', 'Curvas'], ['capas', 'Capas'], ['huesos', 'Huesos']];
const leerPref = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const r3 = (v) => Math.round(v * 1000) / 1000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class AnimEditor {
  constructor(app) {
    this.app = app; this.isOpen = false;
    const P = leerPref();
    this.modo = MODOS.some(m => m[0] === P.modo) ? P.modo : 'hoja';
    this.altura = +P.altura || 0; this.max = false;
    this.t = 0; this.playing = false; this.auto = false; this.bucle = true;
    this.id = null; this.sel = new Set(); this.copia = null;
    this.zoom = 120; this.desde = -0.15;          // px por segundo y segundo del borde izquierdo
    this.vMin = -2; this.vMax = 2; this.eje = 'libre';
    this.visibles = new Set(); this.abiertos = new Set(['o']);
    this.huesoSel = null; this.subHueso = 'pose'; this.capaSel = 0; this.insertar = 'todo';
    this.mostrarHuesos = P.mostrarHuesos !== false;
    this.el = h('div', { id: 'animed', class: 'hidden', 'aria-label': 'Editor de animación' });
    document.getElementById('editor-ui').append(this.el);
    this.construir();
    app.on('select', () => { if (this.isOpen) this.act(() => this.cambiarObjeto(app.selected)); });
    app.on('scene', () => { if (this.isOpen) this.render(); });
    app.history?.onChange?.(() => { if (this.isOpen) setTimeout(() => this.render(), 0); });
    app.engine.updaters.add((dt) => this.tick(dt));
  }
  guardarPref() { try { localStorage.setItem(KEY, JSON.stringify({ modo: this.modo, altura: this.altura, mostrarHuesos: this.mostrarHuesos })); } catch { /* */ } }

  // ------------------------------------------------------------ objeto y datos
  get g() { return this.id ? this.app.objects.get(this.id) : null; }
  get d() { return this.g?.userData.entity || null; }
  get an() { return this.d?.animator || null; }
  get clip() { const an = this.an; if (!an?.clips?.length) return null; return AN.clipDe(an, an.activo) || an.clips[0]; }
  get fps() { return clamp(+this.an?.fps || 24, 1, 120); }
  get dur() { const an = this.an; if (!an) return 2; return an.capas?.length ? AN.duracion(an) : (this.clip?.duration || 2); }
  huesos() { return AN.huesosDe(this.g); }
  esPropio() { return !!this.d?.esqueleto?.huesos?.length; }

  open() {
    if (this.isOpen) return;
    this.isOpen = true; this.el.classList.remove('hidden');
    document.body.classList.add('an-on', 'ws-ansplit');
    this.ponerAltura();
    this.id = null;
    this.cambiarObjeto(this.app.selected);
    requestAnimationFrame(() => { this.app.engine.resize(); this.render(); });
  }
  close() {
    if (!this.isOpen) return;
    this.isOpen = false; this.playing = false; this.auto = false;
    this.soltar();
    this.el.classList.add('hidden');
    document.body.classList.remove('an-on', 'ws-ansplit');
    this.cerrarPop();
    requestAnimationFrame(() => this.app.engine.resize());
  }
  /** deja el objeto como está guardado (quita la pose de la vista previa y la vista de huesos) */
  soltar() {
    const g = this.g;
    this.quitarGizmoHueso();
    if (g) { vistaHuesos(g, this.d, null, false); this.app.updateEntity(this.id, { rebuild: true }); }
  }
  cambiarObjeto(id) {
    if (id === this.id) { this.render(); return; }
    this.soltar();
    this.id = id && this.app.objects.has(id) ? id : null;
    this.sel.clear(); this.playing = false; this.huesoSel = null; this.capaSel = 0;
    const an = this.an;
    if (an) { if (!an.activo || !AN.clipDe(an, an.activo)) an.activo = an.clips[0]?.name; this.t = clamp(this.t, 0, this.dur); this.verTodo(false); }
    this.render(); this.preview();
  }
  preview() {
    const g = this.g, d = this.d, an = this.an;
    if (!g || !an?.clips?.length) return;
    AN.aplicarEnTiempo(g, d, this.t, an.capas?.length ? null : this.clip?.name);
    if (this.mostrarHuesos) vistaHuesos(g, d, this.huesoSel, true);
    this.app.engine.invalidate?.();
  }
  cambio(redibujar = true) { this.app.changed(); if (redibujar) this.render(); }
  /** ejecuta una acción de botón sin dejar el panel roto si falla */
  act(fn) {
    try { const r = fn(); if (r?.catch) r.catch((e) => this.fallo(e)); }
    catch (e) { this.fallo(e); }
  }
  fallo(e) { console.error(e); window.nxLog?.('animación falló', e?.message || String(e)); this.app.ui.toast('No se pudo: ' + (e?.message || e)); try { this.render(); } catch { /* */ } }

  // ------------------------------------------------------------ estructura
  construir() {
    this.grip = h('div', { class: 'ae-grip', title: 'Arrastra para cambiar el alto' }, h('i'));
    this.bar = h('div', { class: 'ae-bar' });
    this.props = h('div', { class: 'ae-props' });
    this.lista = h('div', { class: 'ae-lista' });
    this.cabeza = h('div', { class: 'ae-cab' });
    this.regla = h('canvas', { class: 'ae-regla' });
    this.claves = h('canvas', { class: 'ae-claves' });
    this.filas = h('div', { class: 'ae-filas' }, this.lista, h('div', { class: 'ae-celda' }, this.claves));
    this.scroll = h('div', { class: 'ae-scroll' }, this.filas);
    this.over = h('canvas', { class: 'ae-over' });
    this.grafo = h('canvas', { class: 'ae-grafo' });
    this.vacio = h('div', { class: 'ae-vacio' });
    this.main = h('div', { class: 'ae-main' }, h('div', { class: 'ae-top' }, this.cabeza, this.regla), this.scroll, this.over, this.grafo, this.vacio);
    this.el.append(this.grip, this.bar, this.props, this.main);
    this.eventosGrip(); this.eventosRegla(); this.eventosClaves(); this.eventosGrafo();
    new ResizeObserver(() => { if (this.isOpen) this.dibujar(); }).observe(this.main);
  }
  ponerAltura() {
    const disp = innerHeight / (parseFloat(document.documentElement.style.zoom) || 1) - 60 - 80;
    const def = Math.round(disp * 0.62);
    const a = this.max ? Math.round(disp - 40) : clamp(this.altura || def, 120, Math.max(130, disp - 40));
    document.documentElement.style.setProperty('--anh', a + 'px');
  }
  eventosGrip() {
    let y0 = 0, a0 = 0;
    this.grip.addEventListener('pointerdown', (e) => { y0 = e.clientY; a0 = this.el.getBoundingClientRect().height; this.max = false; try { this.grip.setPointerCapture(e.pointerId); } catch { /* */ } this.grip.onpointermove = (ev) => { this.altura = Math.round(a0 + (y0 - ev.clientY) / (parseFloat(document.documentElement.style.zoom) || 1)); this.ponerAltura(); this.app.engine.resize(); }; });
    this.grip.addEventListener('pointerup', () => { this.grip.onpointermove = null; this.guardarPref(); this.dibujar(); });
  }

  // ------------------------------------------------------------ dibujar el panel
  render() {
    if (!this.isOpen) return;
    this.cerrarPop();
    if (this.id && !this.app.objects.has(this.id)) this.id = null;
    if (this.huesoSel && !this.huesos().has(this.huesoSel)) this.huesoSel = null;
    this.el.dataset.modo = this.modo;
    if (this.modo === 'curvas' && this.clip) this.autoVisibles();
    this.barra(); this.propiedades(); this.listar(); this.dibujar();
  }
  btn(txt, fn, { t = '', on = false, cls = '', dis = false } = {}) {
    return h('button', { class: (on ? 'on ' : '') + cls, title: t, 'aria-label': t || txt, disabled: dis || null, onclick: () => this.act(fn) }, txt);
  }
  barra() {
    const an = this.an, c = this.clip, hay = !!(this.g && an && c);
    const sep = () => h('span', { class: 'ae-sep' });
    const modos = h('div', { class: 'ae-seg' }, ...MODOS.map(([k, t]) => this.btn(t, () => { this.modo = k; this.guardarPref(); if (k !== 'huesos') this.quitarGizmoHueso(); this.render(); if (k === 'curvas') this.verTodo(true); }, { on: this.modo === k })));
    const items = [this.btn(this.max ? '⬓' : '⬒', () => { this.max = !this.max; this.ponerAltura(); requestAnimationFrame(() => { this.app.engine.resize(); this.dibujar(); }); this.render(); }, { t: this.max ? 'Alto normal' : 'Agrandar el panel' }), modos, sep()];
    if (hay) {
      items.push(
        this.btn('⏮', () => this.irA(0), { t: 'Al inicio' }),
        this.btn('◆◀', () => this.saltarClave(-1), { t: 'Clave anterior' }),
        this.btn('◀', () => this.irA(this.t - 1 / this.fps), { t: 'Fotograma anterior' }),
        this.btn(this.playing ? '❚❚' : '▶', () => { this.playing = !this.playing; if (this.playing && this.t >= this.dur - 1e-6) this.t = 0; this.render(); }, { t: this.playing ? 'Pausa' : 'Reproducir', on: this.playing, cls: 'ae-play' }),
        this.btn('▶', () => this.irA(this.t + 1 / this.fps), { t: 'Fotograma siguiente' }),
        this.btn('▶◆', () => this.saltarClave(1), { t: 'Clave siguiente' }),
        this.btn('⏭', () => this.irA(this.dur), { t: 'Al final' }),
        this.btn('🔁', () => { this.bucle = !this.bucle; this.render(); }, { t: 'Repetir al reproducir', on: this.bucle }),
        this.btn('● Auto', () => { this.auto = !this.auto; this.app.ui.toast(this.auto ? 'Grabación automática: mover, girar o escalar crea claves' : 'Grabación automática apagada'); this.render(); }, { t: 'Grabar claves al mover', on: this.auto, cls: 'ae-rec' }),
        sep(),
        this.btn('◆ Clave', () => this.insertarClave(), { t: 'Insertar clave en el tiempo actual', cls: 'ae-key' }),
        h('select', { class: 'ae-ins', title: 'Qué se graba', onchange: (e) => { this.insertar = e.target.value; } }, ...[['todo', 'Pos+Rot+Esc'], ['pos', 'Posición'], ['rot', 'Rotación'], ['scl', 'Escala'], ['color', 'Color'], ['visible', 'Visible'], ['hueso', 'Hueso elegido']].map(([v, t]) => h('option', { value: v, selected: v === this.insertar || null }, t))),
        sep(),
        this.tiempoCtl(),
        sep(),
        h('select', { class: 'ae-clip', title: 'Clip (acción) que se edita', onchange: (e) => this.act(() => { an.activo = e.target.value; this.sel.clear(); this.t = clamp(this.t, 0, this.dur); this.cambio(); this.preview(); }) }, ...an.clips.map(x => h('option', { value: x.name, selected: x === c || null }, x.name))),
        this.btn('＋', () => this.nuevoClip(), { t: 'Clip nuevo' }),
        this.btn('⧉', () => this.duplicarClip(), { t: 'Duplicar clip' }),
        this.btn('✕', () => this.borrarClip(), { t: 'Borrar clip' }),
        this.btn('⚙', (ev) => this.popClip(), { t: 'Ajustes del clip' }),
        sep(),
        h('select', { class: 'ae-interp', title: 'Interpolación de las claves elegidas', disabled: !this.sel.size || null, onchange: (e) => this.act(() => this.interp(e.target.value)) },
          h('option', { value: '' }, this.sel.size ? `Interp. (${this.sel.size})` : 'Interp.'), h('option', { value: '*' }, 'La del clip'), ...Object.entries(AN.EASE_NOMBRES).map(([k, t]) => h('option', { value: k }, t))),
        this.btn('📋', () => this.copiar(), { t: 'Copiar claves elegidas', dis: !this.sel.size }),
        this.btn('📥', () => this.pegar(), { t: 'Pegar en el tiempo actual', dis: !this.copia }),
        this.btn('🗑', () => this.borrarSel(), { t: 'Borrar claves elegidas', dis: !this.sel.size }),
        this.btn('▣', () => this.elegirTodo(), { t: 'Elegir todas / ninguna' }),
        sep(),
        this.btn('−', () => this.zoomPor(1 / 1.4), { t: 'Alejar' }),
        this.btn('+', () => this.zoomPor(1.4), { t: 'Acercar' }),
        this.btn('⤢', () => this.verTodo(true), { t: 'Ver todo' }));
      if (this.modo === 'curvas') items.push(h('div', { class: 'ae-seg' }, ...[['libre', '✥'], ['tiempo', '↔'], ['valor', '↕']].map(([k, t]) => this.btn(t, () => { this.eje = k; this.render(); }, { on: this.eje === k, t: { libre: 'Mover libre', tiempo: 'Mover solo en el tiempo', valor: 'Mover solo el valor' }[k] }))));
      if (this.modo === 'capas') items.push(this.btn('＋ Capa', () => this.nuevaCapa(), { cls: 'ae-key' }));
    } else items.push(h('span', { class: 'ae-hint' }, this.g ? '«' + this.d.name + '» no tiene animación' : 'Elige un objeto'));

    this.bar.replaceChildren(...items);
  }
  tiempoCtl() {
    const f = Math.round(this.t * this.fps);
    this.tiempoNum = h('input', { type: 'number', class: 'ae-frame', min: 0, step: 1, value: f, title: 'Fotograma actual', onchange: (e) => this.act(() => { const v = +e.target.value; if (!isFinite(v)) return this.render(); this.irA(Math.max(0, v) / this.fps); }) });
    this.tiempoLbl = h('span', { class: 'ae-time' }, this.t.toFixed(2) + ' s');
    return h('span', { class: 'ae-tc' }, h('span', { class: 'ae-hint' }, 'f'), this.tiempoNum, this.tiempoLbl);
  }

  // ------------------------------------------------------------ fila de propiedades (capas y huesos)
  propiedades() {
    const p = this.props;
    p.replaceChildren();
    const hay = !!(this.g && this.an);
    if (this.modo === 'capas' && hay) {
      const capas = this.capas(), c = capas[this.capaSel] || capas[0];
      if (!c) { p.append(h('span', { class: 'ae-hint' }, 'Sin capas')); return; }
      const virtual = !this.an.capas?.length;
      const pesoO = h('output', {}, (c.peso ?? 1).toFixed(2));
      const pesoR = h('input', { type: 'range', min: 0, max: c.modo === 'sumar' ? 2 : 1, step: 0.01, value: c.peso ?? 1, disabled: virtual || null,
        oninput: (e) => this.act(() => { c.peso = +e.target.value; pesoO.textContent = c.peso.toFixed(2); this.preview(); this.dibujar(); }), onchange: () => this.act(() => this.cambio(false)) });
      p.append(
        h('label', {}, 'Capa'), h('input', { type: 'text', value: c.nombre || '', disabled: virtual || null, onchange: (e) => this.act(() => { c.nombre = e.target.value.slice(0, 30) || c.nombre; this.cambio(); }) }),
        h('label', {}, 'Clip'), h('select', { onchange: (e) => this.act(() => { if (virtual) this.an.activo = e.target.value; else { c.clip = e.target.value; this.an.activo = c.clip; } this.cambio(); this.preview(); }) }, ...this.an.clips.map(x => h('option', { value: x.name, selected: x.name === c.clip || null }, x.name))),
        h('label', {}, 'Peso'), pesoR, pesoO,
        h('div', { class: 'ae-seg' }, ...[['mezclar', 'Mezclar'], ['sumar', 'Sumar']].map(([k, t]) => this.btn(t, () => { if (virtual) return this.app.ui.toast('Agrega una capa con ＋ Capa'); c.modo = k; if (k === 'mezclar') c.peso = Math.min(1, c.peso ?? 1); this.cambio(); this.preview(); }, { on: (c.modo || 'mezclar') === k }))),
        h('label', {}, 'Desfase (s)'), h('input', { type: 'number', step: 1 / this.fps, value: +c.desfase || 0, disabled: virtual || null, onchange: (e) => this.act(() => { const v = +e.target.value; c.desfase = isFinite(v) ? r3(v) : 0; this.cambio(); this.preview(); }) }),
        this.btn('↑', () => this.moverCapa(-1), { t: 'Subir capa', dis: virtual || this.capaSel === 0 }),
        this.btn('↓', () => this.moverCapa(1), { t: 'Bajar capa', dis: virtual || this.capaSel >= capas.length - 1 }),
        this.btn('✕', () => this.borrarCapa(), { t: 'Quitar capa', dis: virtual }));
      return;
    }
    if (this.modo === 'huesos' && this.g) {
      const hs = this.huesos(), propio = this.esPropio();
      const acc = [];
      if (!hs.size) {
        acc.push(h('span', { class: 'ae-hint' }, 'Este objeto no tiene huesos.'), this.btn('🦴 Crear esqueleto', () => this.crearEsqueleto(), { cls: 'ae-key' }));
        p.append(...acc); return;
      }
      acc.push(h('div', { class: 'ae-seg' }, ...[['editar', 'Editar'], ['pose', 'Pose']].map(([k, t]) => this.btn(t, () => { if (k === 'editar' && !propio) return this.app.ui.toast('Los huesos de un modelo importado no se editan, solo se posan'); this.subHueso = k; this.quitarGizmoHueso(); this.render(); }, { on: this.subHueso === k }))));
      if (propio) acc.push(this.btn('＋ Hueso', () => this.nuevoHueso(1)), this.btn('＋ Cadena', () => this.nuevoHueso(3), { t: 'Tres huesos seguidos' }), this.btn('✕', () => this.borrarHueso(), { t: 'Borrar hueso', dis: !this.huesoSel }));
      acc.push(h('label', { class: 'ae-chk' }, h('input', { type: 'checkbox', checked: this.mostrarHuesos || null, onchange: (e) => this.act(() => { this.mostrarHuesos = e.target.checked; this.guardarPref(); vistaHuesos(this.g, this.d, this.huesoSel, this.mostrarHuesos); this.app.engine.invalidate?.(); }) }), 'Ver'));
      const b = this.huesoSel ? hs.get(this.huesoSel) : null;
      if (!b) acc.push(h('span', { class: 'ae-hint' }, 'Elige un hueso de la lista'));
      else if (this.subHueso === 'editar' && propio) {
        const H = this.d.esqueleto.huesos, i = H.findIndex(x => x.n === this.huesoSel), x = H[i];
        if (x) {
          acc.push(h('label', {}, 'Nombre'), h('input', { type: 'text', value: x.n, onchange: (e) => this.act(() => this.renombrarHueso(i, e.target.value)) }),
            h('label', {}, 'Padre'), h('select', { onchange: (e) => this.act(() => this.cambiarPadre(i, +e.target.value)) }, h('option', { value: -1 }, '(ninguno)'), ...H.slice(0, i).map((y, j) => h('option', { value: j, selected: x.p === j || null }, y.n))),
            h('label', {}, 'Cabeza'), ...[0, 1, 2].map(k => this.numHueso(i, 'h', k)),
            h('label', {}, 'Cola'), ...[0, 1, 2].map(k => this.numHueso(i, 'c', k)),
            this.btn('Recalcular piel', () => this.reconstruir(), { t: 'Vuelve a calcular qué vértices sigue cada hueso' }));
        }
      } else {
        const rot = [b.rotation.x, b.rotation.y, b.rotation.z].map(THREE.MathUtils.radToDeg);
        acc.push(h('label', {}, 'Giro'), ...[0, 1, 2].map(k => {
          const out = h('output', {}, Math.round(rot[k]) + '°');
          return h('span', { class: 'ae-eje' }, h('b', { style: `color:${COL_EJE[k]}` }, EJES[k]), h('input', { type: 'range', min: -180, max: 180, step: 1, value: Math.round(rot[k]), oninput: (e) => this.act(() => { const r = [b.rotation.x, b.rotation.y, b.rotation.z]; r[k] = THREE.MathUtils.degToRad(+e.target.value); b.rotation.set(...r); out.textContent = e.target.value + '°'; this.app.engine.invalidate?.(); if (this.auto) this.claveHueso(['rot'], false); }), onchange: () => this.act(() => { if (this.auto) { this.claveHueso(['rot']); } }) }), out);
        }),
          this.btn('◆ Hueso', () => this.claveHueso(['rot', 'pos', 'scl']), { cls: 'ae-key', t: 'Clave de giro, posición y escala del hueso' }),
          this.btn(this.gizmoHueso ? '✥ Soltar gizmo' : '✥ Girar en 3D', () => this.alternarGizmoHueso(b), { on: !!this.gizmoHueso, t: 'Usa el gizmo de rotación sobre el hueso' }),
          this.btn('↺ Reposo', () => { const r = AN.reposo(b); b.position.fromArray(r.pos); b.rotation.set(...r.rot.map(THREE.MathUtils.degToRad)); b.scale.fromArray(r.scl); if (this.auto) this.claveHueso(['rot', 'pos', 'scl']); else this.render(); this.app.engine.invalidate?.(); }, { t: 'Vuelve el hueso a su pose de reposo' }));
        if (!this.auto) acc.push(h('span', { class: 'ae-hint' }, 'Enciende ● Auto o toca ◆ Hueso para guardar la pose'));
      }
      p.append(...acc);
    }
  }
  numHueso(i, campo, k) {
    const x = this.d.esqueleto.huesos[i];
    return h('input', { type: 'number', step: 0.05, value: x[campo][k], class: 'ae-n3', title: (campo === 'h' ? 'Cabeza ' : 'Cola ') + EJES[k], style: `border-bottom:2px solid ${COL_EJE[k]}`, onchange: (e) => this.act(() => { const v = +e.target.value; if (!isFinite(v)) return this.render(); x[campo][k] = r3(v); this.cambio(false); this.reconstruir(); }) });
  }

  // ------------------------------------------------------------ lista de la izquierda
  /** filas de la hoja / curvas: { tipo, id, label, arrs(), kind, nivel, eje? } */
  canales() {
    const c = this.clip, d = this.d; if (!c || !d) return [];
    const F = [];
    const todas = () => this.pistas().map(p => p.arr);
    F.push({ tipo: 'resumen', id: 'res', label: 'Resumen', arrs: todas });
    F.push({ tipo: 'grupo', id: 'o', label: d.name || 'Objeto', arrs: () => Object.values(c.tracks || {}) });
    if (this.abiertos.has('o')) for (const [k, tr] of Object.entries(AN.TRACKS)) {
      const arr = () => (c.tracks?.[k] ? [c.tracks[k]] : []);
      if (this.modo === 'curvas' && tr.kind === 'vec') { F.push({ tipo: 'pista', id: 'o:' + k, label: tr.label, arrs: arr, kind: tr.kind, nivel: 1, ruta: 'o:' + k }); for (let e = 0; e < 3; e++) F.push({ tipo: 'eje', id: `o:${k}:${e}`, label: EJES[e], arrs: arr, kind: 'vec', nivel: 2, eje: e, ruta: 'o:' + k }); }
      else F.push({ tipo: 'pista', id: 'o:' + k, label: tr.label, arrs: arr, kind: tr.kind, nivel: 1, ruta: 'o:' + k });
    }
    const nombres = new Set([...this.huesos().keys(), ...Object.keys(c.huesos || {})]);
    for (const n of nombres) {
      const hb = () => c.huesos?.[n] || {};
      F.push({ tipo: 'grupo', id: 'h:' + n, label: '🦴 ' + n, arrs: () => Object.values(hb()), hueso: n });
      if (!this.abiertos.has('h:' + n)) continue;
      for (const [k, lab] of Object.entries(AN.TRACKS_HUESO)) {
        const arr = () => (hb()[k] ? [hb()[k]] : []);
        F.push({ tipo: 'pista', id: `h:${n}:${k}`, label: lab, arrs: arr, kind: 'vec', nivel: 1, ruta: `h:${n}:${k}`, hueso: n });
        if (this.modo === 'curvas') for (let e = 0; e < 3; e++) F.push({ tipo: 'eje', id: `h:${n}:${k}:${e}`, label: EJES[e], arrs: arr, kind: 'vec', nivel: 2, eje: e, ruta: `h:${n}:${k}`, hueso: n });
      }
    }
    return F;
  }
  /** todas las pistas del clip: { ruta, arr, kind } */
  pistas(c = this.clip) {
    if (!c) return [];
    const out = [];
    for (const [k, arr] of Object.entries(c.tracks || {})) out.push({ ruta: 'o:' + k, arr, kind: AN.TRACKS[k]?.kind || 'vec' });
    for (const [n, hb] of Object.entries(c.huesos || {})) for (const [k, arr] of Object.entries(hb)) out.push({ ruta: `h:${n}:${k}`, arr, kind: 'vec' });
    return out;
  }
  /** lista de claves de una ruta (la crea si se pide) */
  arrDe(ruta, crear = false, c = this.clip) {
    if (!c) return null;
    const p = ruta.split(':');
    if (p[0] === 'o') { if (!c.tracks[p[1]] && crear) c.tracks[p[1]] = []; return c.tracks[p[1]] || null; }
    const k = p.pop(), n = p.slice(1).join(':');
    if (crear) { const hb = ((c.huesos ||= {})[n] ||= {}); return (hb[k] ||= []); }
    return c.huesos?.[n]?.[k] || null;
  }
  listar() {
    const L = this.lista; L.replaceChildren();
    this.cabeza.replaceChildren();
    if (!this.g || !this.an) return;
    if (this.modo === 'capas') {
      this.cabeza.append(h('span', {}, 'Capas'));
      this.capas().forEach((c, i) => L.append(h('div', { class: 'ae-row' + (i === this.capaSel ? ' sel' : ''), style: `height:${FILA}px`, onclick: () => this.act(() => { this.capaSel = i; if (c.clip) this.an.activo = c.clip; this.render(); this.preview(); }) },
        h('button', { class: 'ae-ojo' + (c.silencio ? ' off' : ''), title: c.silencio ? 'Capa silenciada' : 'Silenciar capa', onclick: (e) => { e.stopPropagation(); this.act(() => { if (!this.an.capas?.length) return this.app.ui.toast('Agrega una capa con ＋ Capa'); c.silencio = !c.silencio; this.cambio(); this.preview(); }); } }, c.silencio ? '◌' : '●'),
        h('button', { class: 'ae-ojo' + (c.solo ? ' solo' : ''), title: 'Solo esta capa', onclick: (e) => { e.stopPropagation(); this.act(() => { if (!this.an.capas?.length) return; const v = !c.solo; for (const x of this.an.capas) x.solo = false; c.solo = v; this.cambio(); this.preview(); }); } }, 'S'),
        h('span', { class: 'ae-lab' }, (c.nombre || 'Capa') + ' · ' + (c.clip || '—')))));
      return;
    }
    if (this.modo === 'huesos') {
      this.cabeza.append(h('span', {}, 'Huesos'));
      const hs = this.huesos();
      L.append(h('div', { class: 'ae-row ae-resumen', style: `height:${FILA}px;padding-left:4px` }, h('span', { class: 'ae-lab' }, 'Resumen')),
        h('div', { class: 'ae-row ae-grupo' + (!this.huesoSel ? ' sel' : ''), style: `height:${FILA}px;padding-left:4px`, onclick: () => this.act(() => { this.huesoSel = null; this.quitarGizmoHueso(); this.render(); this.preview(); }) }, h('span', { class: 'ae-lab' }, '◆ ' + (this.d?.name || 'Objeto'))));
      const prof = (b) => { let n = 0; for (let p = b.parent; p && p.isBone; p = p.parent) n++; return n; };
      for (const [n, b] of hs) L.append(h('div', { class: 'ae-row' + (n === this.huesoSel ? ' sel' : ''), style: `height:${FILA}px;padding-left:${4 + prof(b) * 10}px`, onclick: () => this.act(() => { this.huesoSel = n === this.huesoSel ? null : n; if (this.gizmoHueso && this.huesoSel) this.alternarGizmoHueso(hs.get(this.huesoSel), true); this.render(); this.preview(); }) }, h('span', { class: 'ae-lab' }, '🦴 ' + n)));
      return;
    }
    this.cabeza.append(h('span', {}, this.modo === 'curvas' ? 'Canales' : 'Pistas'));
    for (const f of this.canales()) {
      const abierto = this.abiertos.has(f.id);
      const row = h('div', { class: `ae-row ae-${f.tipo}` + (f.hueso && f.hueso === this.huesoSel ? ' hsel' : ''), style: `height:${FILA}px;padding-left:${4 + (f.nivel || 0) * 10}px` });
      if (f.tipo === 'grupo') row.append(h('button', { class: 'ae-tri', 'aria-label': abierto ? 'Cerrar' : 'Abrir', onclick: () => this.act(() => { if (abierto) this.abiertos.delete(f.id); else this.abiertos.add(f.id); if (f.hueso) this.huesoSel = f.hueso; this.render(); }) }, abierto ? '▾' : '▸'));
      if (f.tipo === 'eje') {
        const vis = this.visibles.has(f.id);
        row.append(h('button', { class: 'ae-ojo' + (vis ? '' : ' off'), style: `color:${COL_EJE[f.eje]}`, title: 'Ver esta curva', onclick: () => this.act(() => { if (vis) this.visibles.delete(f.id); else this.visibles.add(f.id); this.render(); }) }, vis ? '●' : '○'));
      }
      row.append(h('span', { class: 'ae-lab', style: f.tipo === 'eje' ? `color:${COL_EJE[f.eje]}` : '' }, f.label));
      if (f.tipo === 'pista' && this.modo === 'curvas' && f.kind === 'vec') row.addEventListener('click', (e) => { if (e.target.closest('button')) return; this.act(() => { const ids = [0, 1, 2].map(k => f.id + ':' + k); const todos = ids.every(x => this.visibles.has(x)); for (const x of ids) { if (todos) this.visibles.delete(x); else this.visibles.add(x); } this.verTodo(true); this.render(); }); });
      L.append(row);
    }
  }

  // ------------------------------------------------------------ geometría de la vista
  xDe(t) { return (t - this.desde) * this.zoom; }
  tDe(x) { return x / this.zoom + this.desde; }
  ajustarFrame(t) { return Math.round(t * this.fps) / this.fps; }
  ancho() { return Math.max(10, this.regla.clientWidth || 10); }
  verTodo(valores = true, intento = 0) {
    const W = this.ancho(), dur = Math.max(0.2, this.dur);
    if (W < 80 && intento < 20) { requestAnimationFrame(() => this.isOpen && this.verTodo(valores, intento + 1)); return; }
    this.zoom = clamp((W - 30) / (dur * 1.08), 4, 4000); this.desde = -dur * 0.03;
    if (valores) {
      let mn = Infinity, mx = -Infinity;
      for (const f of this.canales()) if (f.tipo === 'eje' && this.visibles.has(f.id)) for (const a of f.arrs()) for (const k of a) { const v = k.v[f.eje]; if (isFinite(v)) { mn = Math.min(mn, v); mx = Math.max(mx, v); } }
      if (!isFinite(mn)) { mn = -1; mx = 1; }
      if (mx - mn < 0.2) { mn -= 0.5; mx += 0.5; }
      const pad = (mx - mn) * 0.12; this.vMin = mn - pad; this.vMax = mx + pad;
    }
    this.dibujar();
  }
  zoomPor(k, xAncla) {
    const W = this.ancho(), xa = xAncla ?? (this.xDe(this.t) >= 0 && this.xDe(this.t) <= W ? this.xDe(this.t) : W / 2);
    const ta = this.tDe(xa);
    this.zoom = clamp(this.zoom * k, 4, 4000); this.desde = ta - xa / this.zoom;
    this.dibujar();
  }
  irA(t) {
    this.t = clamp(this.ajustarFrame(t), 0, Math.max(this.dur, 0));
    this.preview(); this.dibujarTiempo();
    if (this.modo === 'huesos') this.propiedades();
  }
  saltarClave(dir) {
    const ts = [...new Set(this.pistas().flatMap(p => p.arr.map(k => k.t)))].sort((a, b) => a - b);
    const t = dir > 0 ? ts.find(x => x > this.t + 1e-4) : [...ts].reverse().find(x => x < this.t - 1e-4);
    if (t === undefined) return this.app.ui.toast(dir > 0 ? 'No hay más claves adelante' : 'No hay claves antes');
    this.irA(t);
  }

  // ------------------------------------------------------------ lienzos
  lienzo(cv, w, hgt) {
    const dpr = Math.min(1.5, devicePixelRatio || 1);
    const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(hgt));
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    cv.style.width = W + 'px'; cv.style.height = H + 'px';
    const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, W, H);
    return x;
  }
  dibujar() {
    if (!this.isOpen) return;
    const hay = !!(this.g && this.an && this.clip);
    const vac = this.vacio;
    vac.replaceChildren();
    vac.hidden = hay;
    if (!hay) {
      if (!this.g) vac.append(h('p', {}, 'Toca un objeto en la vista 3D o en la jerarquía para animarlo.'));
      else vac.append(h('p', {}, `«${this.d.name}» todavía no tiene animación.`), h('button', { class: 'ae-key', onclick: () => this.act(() => this.crearAnimacion()) }, '＋ Crear animación'),
        h('p', { class: 'ae-hint' }, 'Después: mueve el tiempo, mueve el objeto y toca ◆ Clave (o enciende ● Auto).'));
    }
    const W = this.ancho();
    this.dibujarRegla(W);
    const curvas = this.modo === 'curvas' && hay;
    this.grafo.hidden = !curvas; this.claves.hidden = curvas;
    if (curvas) { const r = this.scroll.getBoundingClientRect(); this.dibujarGrafo(W, r.height); }
    else if (hay && this.modo === 'capas') this.dibujarCapas(W);
    else if (hay) this.dibujarHoja(W);
    else this.lienzo(this.claves, W, 10);
    this.dibujarTiempo();
  }
  pasoRegla() {
    // fotogramas entre marcas según el zoom
    const pxF = this.zoom / this.fps; const pasos = [1, 2, 5, 10, 12, 24, 30, 48, 60, 120, 240, 600, 1200];
    return pasos.find(p => p * pxF >= 46) || pasos.at(-1);
  }
  dibujarRegla(W) {
    const x = this.lienzo(this.regla, W, REGLA);
    x.fillStyle = '#1d1e21'; x.fillRect(0, 0, W, REGLA);
    if (!this.an) return;
    const paso = this.pasoRegla(), f0 = Math.floor(this.tDe(0) * this.fps / paso) * paso, f1 = Math.ceil(this.tDe(W) * this.fps);
    x.font = '10px system-ui,sans-serif'; x.textBaseline = 'top';
    // fuera del clip, más oscuro
    const xf = this.xDe(this.dur); if (xf < W) { x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(Math.max(0, xf), 0, W, REGLA); }
    for (let f = f0; f <= f1; f += paso) {
      const px = this.xDe(f / this.fps); if (px < -20) continue;
      x.fillStyle = '#5a5b60'; x.fillRect(Math.round(px), REGLA - 7, 1, 7);
      x.fillStyle = '#b8b9be'; x.fillText(String(f), Math.round(px) + 3, 3);
      const sub = paso >= 5 ? paso / 5 : 0;
      if (sub) for (let s = 1; s < 5; s++) { const sx = this.xDe((f + s * sub) / this.fps); x.fillStyle = '#3c3d42'; x.fillRect(Math.round(sx), REGLA - 4, 1, 4); }
    }
    // claves del clip en la regla (se ven en cualquier modo, como en una línea de tiempo)
    const tiempos = new Set(); for (const p of this.pistas()) for (const k of p.arr) tiempos.add(Math.round(k.t * 1000));
    for (const ms of tiempos) { const px = this.xDe(ms / 1000); if (px < -6 || px > W + 6) continue; this.rombo(x, px, REGLA - 6, 4, '#ffcf3a', '#3a2a00'); }
  }
  dibujarTiempo() {
    if (!this.isOpen) return;
    // cabezal sobre la regla y una línea encima de las filas
    const W = this.ancho();
    this.dibujarRegla(W);
    const x = this.regla.getContext('2d'), dpr = Math.min(1.5, devicePixelRatio || 1); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const px = Math.round(this.xDe(this.t)) + 0.5;
    if (this.an) {
      const f = Math.round(this.t * this.fps), lab = String(f), tw = x.measureText(lab).width + 10;
      x.fillStyle = '#3d7bff'; x.beginPath(); x.roundRect?.(px - tw / 2, 2, tw, 15, 4); if (!x.roundRect) x.rect(px - tw / 2, 2, tw, 15); x.fill();
      x.fillStyle = '#fff'; x.font = 'bold 10px system-ui,sans-serif'; x.textBaseline = 'top'; x.fillText(lab, px - tw / 2 + 5, 4);
    }
    const r = this.scroll.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1;
    const o = this.lienzo(this.over, W, Math.max(1, r.height / z));
    if (this.an) { o.strokeStyle = '#3d7bff'; o.lineWidth = 1.5; o.beginPath(); o.moveTo(px, 0); o.lineTo(px, r.height); o.stroke(); }
    if (this.caja) { o.strokeStyle = '#ff9a1a'; o.fillStyle = 'rgba(255,154,26,.12)'; const [a, b, c, d] = this.caja; o.fillRect(Math.min(a, c), Math.min(b, d) - this.scroll.scrollTop, Math.abs(c - a), Math.abs(d - b)); o.strokeRect(Math.min(a, c) + 0.5, Math.min(b, d) - this.scroll.scrollTop + 0.5, Math.abs(c - a), Math.abs(d - b)); }
    if (this.tiempoNum && document.activeElement !== this.tiempoNum) this.tiempoNum.value = Math.round(this.t * this.fps);
    if (this.tiempoLbl) this.tiempoLbl.textContent = this.t.toFixed(2) + ' s';
  }
  rombo(x, cx, cy, r, fill, borde = '#111') {
    x.beginPath(); x.moveTo(cx, cy - r); x.lineTo(cx + r, cy); x.lineTo(cx, cy + r); x.lineTo(cx - r, cy); x.closePath();
    x.fillStyle = fill; x.fill(); x.strokeStyle = borde; x.lineWidth = 1; x.stroke();
  }
  /** en modo Huesos, una fila por hueso (igual que la lista de la izquierda) */
  filasHuesos() {
    const c = this.clip; if (!c) return [];
    // el resumen y el objeto siempre a la vista: las claves del objeto también se graban en este modo
    return [
      { tipo: 'resumen', id: 'res', label: 'Resumen', arrs: () => this.pistas().map(p => p.arr) },
      { tipo: 'grupo', id: 'o', label: this.d?.name || 'Objeto', arrs: () => Object.values(c.tracks || {}) },
      ...[...this.huesos().keys()].map(n => ({ tipo: 'grupo', id: 'h:' + n, label: n, hueso: n, arrs: () => Object.values(c.huesos?.[n] || {}) })),
    ];
  }
  dibujarHoja(W) {
    const F = this.filasVisibles = this.modo === 'huesos' ? this.filasHuesos() : this.canales();
    const H = Math.max(F.length * FILA, 10);
    const x = this.lienzo(this.claves, W, H);
    const xf = this.xDe(this.dur);
    F.forEach((f, i) => {
      const y = i * FILA;
      x.fillStyle = f.tipo === 'resumen' ? '#2f3036' : f.tipo === 'grupo' ? '#2a2b30' : (i % 2 ? '#26272b' : '#232428'); x.fillRect(0, y, W, FILA);
      x.fillStyle = '#1b1c1f'; x.fillRect(0, y + FILA - 1, W, 1);
    });
    if (xf < W) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(Math.max(0, xf), 0, W, H); }
    // marcas de fotograma
    const paso = this.pasoRegla(); for (let f = Math.floor(this.tDe(0) * this.fps / paso) * paso; f <= this.tDe(W) * this.fps; f += paso) { const px = Math.round(this.xDe(f / this.fps)); x.fillStyle = 'rgba(255,255,255,.05)'; x.fillRect(px, 0, 1, H); }
    F.forEach((f, i) => {
      const cy = i * FILA + FILA / 2, arrs = f.arrs();
      if (f.tipo === 'pista') for (const a of arrs) for (let j = 0; j < a.length - 1; j++) {   // barras de "sin cambio"
        if (JSON.stringify(a[j].v) === JSON.stringify(a[j + 1].v)) { const x0 = this.xDe(a[j].t), x1 = this.xDe(a[j + 1].t); x.fillStyle = 'rgba(160,160,170,.35)'; x.fillRect(x0, cy - 2, x1 - x0, 4); }
      }
      const tiempos = new Map();
      for (const a of arrs) for (const k of a) { const key = Math.round(k.t * 1000); const prev = tiempos.get(key) || { t: k.t, sel: false, todos: true }; prev.sel = prev.sel || this.sel.has(k); prev.todos = prev.todos && this.sel.has(k); tiempos.set(key, prev); }
      for (const v of tiempos.values()) {
        const px = this.xDe(v.t); if (px < -8 || px > W + 8) continue;
        const r = f.tipo === 'pista' ? 5.5 : 5;
        this.rombo(x, px, cy, r, v.sel ? '#ff9a1a' : f.tipo === 'resumen' ? '#c9c9cf' : f.tipo === 'grupo' ? '#a9b4c9' : '#ececf0');
      }
    });
  }
  capas() { return AN.capasDe(this.an); }
  dibujarCapas(W) {
    const capas = this.capas(), H = Math.max(capas.length * FILA, 10);
    const x = this.lienzo(this.claves, W, H);
    capas.forEach((c, i) => {
      const y = i * FILA;
      x.fillStyle = i === this.capaSel ? '#30343e' : (i % 2 ? '#26272b' : '#232428'); x.fillRect(0, y, W, FILA);
      const clip = AN.clipDe(this.an, c.clip); if (!clip) return;
      const t0 = +c.desfase || 0, d = Math.max(0.01, clip.duration);
      const x0 = this.xDe(t0), x1 = this.xDe(t0 + d);
      x.fillStyle = c.silencio ? '#45464c' : c.modo === 'sumar' ? '#6a4fb0' : '#2f6fb0'; x.fillRect(x0, y + 3, x1 - x0, FILA - 6);
      if (clip.loop) { x.fillStyle = 'rgba(80,130,190,.25)'; for (let k = 1; k < 6; k++) { const a = this.xDe(t0 + d * k); if (a > W) break; x.fillRect(a, y + 5, Math.min(x1 - x0, W - a), FILA - 10); } }
      x.fillStyle = '#fff'; x.font = '11px system-ui,sans-serif'; x.textBaseline = 'middle';
      x.fillText(`${clip.name}${c.peso !== undefined && c.peso !== 1 ? ' · ' + (+c.peso).toFixed(2) : ''}${c.modo === 'sumar' ? ' · suma' : ''}`, Math.max(4, x0 + 5), y + FILA / 2);
    });
  }
  autoVisibles() {
    if ([...this.visibles].some(id => this.canales().some(f => f.id === id && f.arrs()[0]?.length))) return;
    for (const f of this.canales()) if (f.tipo === 'eje' && f.arrs()[0]?.length) this.visibles.add(f.id);
  }
  dibujarGrafo(W, Hpx) {
    this.autoVisibles();
    const z = parseFloat(document.documentElement.style.zoom) || 1, H = Math.max(40, Hpx / z);
    const x = this.lienzo(this.grafo, W, H);
    this.grafoH = H;
    x.fillStyle = '#232428'; x.fillRect(0, 0, W, H);
    const yDe = (v) => H - ((v - this.vMin) / (this.vMax - this.vMin)) * H;
    // rejilla
    const rango = this.vMax - this.vMin, paso = Math.pow(10, Math.floor(Math.log10(rango / 4)));
    const p2 = [1, 2, 5, 10].map(k => k * paso).find(p => rango / p <= 8) || paso * 10;
    x.font = '10px system-ui,sans-serif'; x.textBaseline = 'bottom';
    for (let v = Math.ceil(this.vMin / p2) * p2; v <= this.vMax; v += p2) { const y = Math.round(yDe(v)) + 0.5; x.strokeStyle = Math.abs(v) < 1e-9 ? '#55565c' : '#2f3035'; x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); x.fillStyle = '#86878d'; x.fillText(String(+v.toFixed(4)), 3, y - 1); }
    const pr = this.pasoRegla(); for (let f = Math.floor(this.tDe(0) * this.fps / pr) * pr; f <= this.tDe(W) * this.fps; f += pr) { const px = Math.round(this.xDe(f / this.fps)) + 0.5; x.strokeStyle = '#2b2c31'; x.beginPath(); x.moveTo(px, 0); x.lineTo(px, H); x.stroke(); }
    const xf = this.xDe(this.dur); if (xf < W) { x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(Math.max(0, xf), 0, W, H); }
    const c = this.clip;
    this.puntos = [];
    for (const f of this.canales()) {
      if (f.tipo !== 'eje' || !this.visibles.has(f.id)) continue;
      const arr = f.arrs()[0]; if (!arr?.length) continue;
      x.strokeStyle = COL_EJE[f.eje]; x.lineWidth = 1.6; x.beginPath();
      for (let px = 0; px <= W; px += 2) { const v = AN.sampleTrack(arr, this.tDe(px), c.ease, 'vec')?.[f.eje]; if (v === undefined) continue; const y = yDe(v); if (px === 0) x.moveTo(px, y); else x.lineTo(px, y); }
      x.stroke();
      for (const k of arr) {
        const px = this.xDe(k.t), py = yDe(k.v[f.eje]);
        this.puntos.push({ k, eje: f.eje, px, py, arr });
        if (px < -6 || px > W + 6) continue;
        x.beginPath(); x.arc(px, py, this.sel.has(k) ? 5 : 4, 0, 7); x.fillStyle = this.sel.has(k) ? '#ff9a1a' : '#f2f2f4'; x.fill(); x.strokeStyle = '#111'; x.stroke();
      }
    }
    if (!this.puntos.length) { x.fillStyle = '#86878d'; x.font = '12px system-ui,sans-serif'; x.textBaseline = 'middle'; x.fillText('Toca un eje (X, Y, Z) en la lista para ver su curva. Las curvas son de posición, giro y escala.', 12, H / 2); }
    this.yDe = yDe;
  }

  // ------------------------------------------------------------ eventos de los lienzos
  pos(e, el) { const r = el.getBoundingClientRect(), z = parseFloat(document.documentElement.style.zoom) || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }
  eventosRegla() {
    const cv = this.regla; let activo = false, pinch = null; const ptrs = new Map();
    cv.addEventListener('pointerdown', (e) => {
      ptrs.set(e.pointerId, e.clientX);
      try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = { d: Math.abs(a - b), z: this.zoom }; activo = false; return; }
      if (!this.an) return; activo = true; this.playing = false; this.act(() => this.irA(this.tDe(this.pos(e, cv)[0])));
    });
    cv.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, e.clientX);
      if (pinch && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const k = Math.abs(a - b) / Math.max(10, pinch.d); this.zoom = clamp(pinch.z * k, 4, 4000); this.dibujar(); return; }
      if (activo) this.act(() => this.irA(this.tDe(this.pos(e, cv)[0])));
    });
    const fin = (e) => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch = null; if (activo) { activo = false; this.render(); } };
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', fin);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > Math.abs(e.deltaX)) this.zoomPor(e.deltaY < 0 ? 1.2 : 1 / 1.2, this.pos(e, cv)[0]); else { this.desde += e.deltaX / this.zoom; this.dibujar(); } }, { passive: false });
  }
  /** clave bajo el punto (hoja): { fila, claves[] } */
  claveEn(px, py) {
    const F = this.filasVisibles || [], i = Math.floor(py / FILA), f = F[i]; if (!f) return null;
    let mejor = null, dmin = 9;
    for (const a of f.arrs()) for (const k of a) { const d = Math.abs(this.xDe(k.t) - px); if (d < dmin - 0.01) { dmin = d; mejor = k.t; } }
    if (mejor === null) return { fila: f, claves: [] };
    const claves = []; for (const a of f.arrs()) for (const k of a) if (Math.abs(k.t - mejor) < 0.0005) claves.push(k);
    return { fila: f, claves };
  }
  eventosClaves() {
    const cv = this.claves; let estado = null;
    cv.addEventListener('pointerdown', (e) => this.act(() => {
      if (!this.clip) return;
      const [px, py] = this.pos(e, cv);
      if (this.modo === 'capas') {
        const i = Math.floor(py / FILA), capas = this.capas(), c = capas[i]; if (!c) return;
        this.capaSel = i; if (c.clip) this.an.activo = c.clip;
        estado = { tipo: 'capa', c, x0: px, d0: +c.desfase || 0, movio: false, virtual: !this.an.capas?.length };
        try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
        this.render(); return;
      }
      const hit = this.claveEn(px, py);
      if (hit?.claves.length) {
        const yaSel = hit.claves.every(k => this.sel.has(k));
        if (!yaSel) { this.sel.clear(); hit.claves.forEach(k => this.sel.add(k)); }
        estado = { tipo: 'mover', x0: px, orig: new Map([...this.sel].map(k => [k, k.t])), movio: false };
        if (hit.fila.hueso) this.huesoSel = hit.fila.hueso;
      } else estado = { tipo: 'vacio', x0: px, y0: py + 0, d0: this.desde, movio: false, scroll0: this.scroll.scrollTop };
      try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      this.dibujar(); this.barra();
    }));
    cv.addEventListener('pointermove', (e) => {
      if (!estado) return;
      const [px, py] = this.pos(e, cv), dx = px - estado.x0;
      if (Math.abs(dx) > 4) estado.movio = true;
      if (!estado.movio) return;
      this.act(() => {
        if (estado.tipo === 'capa') { if (estado.virtual) return; estado.c.desfase = r3(Math.max(-600, this.ajustarFrame(estado.d0 + dx / this.zoom))); this.dibujar(); this.preview(); return; }
        if (estado.tipo === 'mover') { const dt = this.ajustarFrame(dx / this.zoom); for (const [k, t0] of estado.orig) k.t = r3(Math.max(0, t0 + dt)); this.dibujar(); return; }
        if (estado.tipo === 'vacio') { this.desde = estado.d0 - dx / this.zoom; this.dibujar(); }
      });
    });
    const fin = (e) => this.act(() => {
      const s = estado; estado = null; if (!s) return;
      if (s.tipo === 'capa') { if (s.movio && !s.virtual) this.cambio(); return; }
      if (s.tipo === 'mover') { if (s.movio) { this.ordenar(); this.cambio(); this.preview(); } return; }
      if (s.tipo === 'vacio' && !s.movio) { this.sel.clear(); this.irA(this.tDe(s.x0)); this.render(); }
    });
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', () => { estado = null; this.render(); });
    cv.addEventListener('wheel', (e) => { if (!(e.ctrlKey || e.metaKey || e.shiftKey)) return; e.preventDefault(); if (e.shiftKey) { this.desde += e.deltaY / this.zoom; this.dibujar(); } else this.zoomPor(e.deltaY < 0 ? 1.2 : 1 / 1.2, this.pos(e, cv)[0]); }, { passive: false });
    this.scroll.addEventListener('scroll', () => this.dibujarTiempo());
  }
  eventosGrafo() {
    const cv = this.grafo; let estado = null; const ptrs = new Map();
    cv.addEventListener('pointerdown', (e) => this.act(() => {
      if (!this.clip) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      try { cv.setPointerCapture(e.pointerId); } catch { /* */ }
      if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; estado = { tipo: 'pinch', d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.zoom, v: [this.vMin, this.vMax] }; return; }
      const [px, py] = this.pos(e, cv);
      let hit = null, dmin = 14;
      for (const p of this.puntos || []) { const d = Math.hypot(p.px - px, p.py - py); if (d < dmin) { dmin = d; hit = p; } }
      if (hit) {
        if (!this.sel.has(hit.k)) { this.sel.clear(); this.sel.add(hit.k); }
        estado = { tipo: 'mover', p: hit, x0: px, y0: py, t0: hit.k.t, v0: hit.k.v[hit.eje], movio: false };
      } else estado = { tipo: 'pan', x0: px, y0: py, d0: this.desde, v: [this.vMin, this.vMax], movio: false };
      this.dibujar(); this.barra();
    }));
    cv.addEventListener('pointermove', (e) => {
      if (!estado || !ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      this.act(() => {
        if (estado.tipo === 'pinch' && ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const k = Math.hypot(a[0] - b[0], a[1] - b[1]) / Math.max(10, estado.d); this.zoom = clamp(estado.z * k, 4, 4000); const m = (estado.v[0] + estado.v[1]) / 2, r = (estado.v[1] - estado.v[0]) / 2 / k; this.vMin = m - r; this.vMax = m + r; this.dibujar(); return; }
        const [px, py] = this.pos(e, cv), H = this.grafoH || 100;
        if (Math.hypot(px - estado.x0, py - estado.y0) > 4) estado.movio = true;
        if (!estado.movio) return;
        const dv = -(py - estado.y0) / H * (this.vMax - this.vMin);
        if (estado.tipo === 'mover') {
          const k = estado.p.k;
          if (this.eje !== 'valor') k.t = r3(Math.max(0, this.ajustarFrame(estado.t0 + (px - estado.x0) / this.zoom)));
          if (this.eje !== 'tiempo') { k.v = k.v.slice(); k.v[estado.p.eje] = r3(estado.v0 + dv); }
          this.dibujar(); this.preview(); return;
        }
        if (estado.tipo === 'pan') { this.desde = estado.d0 - (px - estado.x0) / this.zoom; this.vMin = estado.v[0] - dv; this.vMax = estado.v[1] - dv; this.dibujar(); }
      });
    });
    const fin = (e) => this.act(() => {
      ptrs.delete(e.pointerId);
      const s = estado; if (ptrs.size) return; estado = null; if (!s) return;
      if (s.tipo === 'mover' && s.movio) { this.ordenar(); this.cambio(); this.preview(); return; }
      if (s.tipo === 'pan' && !s.movio) { this.sel.clear(); this.irA(this.tDe(s.x0)); this.render(); }
    });
    cv.addEventListener('pointerup', fin); cv.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); estado = null; this.render(); });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const k = e.deltaY < 0 ? 1.2 : 1 / 1.2; if (e.shiftKey) this.zoomPor(k, this.pos(e, cv)[0]); else { const [, py] = this.pos(e, cv), H = this.grafoH || 100, va = this.vMax - (py / H) * (this.vMax - this.vMin); this.vMin = va - (va - this.vMin) / k; this.vMax = va + (this.vMax - va) / k; this.dibujar(); } }, { passive: false });
  }

  // ------------------------------------------------------------ edición de claves
  /** ordena las listas y junta claves que quedaron en el mismo fotograma (gana la movida) */
  ordenar() {
    const c = this.clip; if (!c) return;
    let maxT = 0;
    for (const p of this.pistas()) {
      p.arr.sort((a, b) => a.t - b.t || (this.sel.has(b) ? 1 : 0) - (this.sel.has(a) ? 1 : 0));
      for (let i = p.arr.length - 1; i > 0; i--) if (Math.abs(p.arr[i].t - p.arr[i - 1].t) < 0.0005) { const quita = this.sel.has(p.arr[i]) ? i - 1 : i; p.arr.splice(quita, 1); }
      for (const k of p.arr) maxT = Math.max(maxT, k.t);
    }
    if (maxT > c.duration) { c.duration = r3(maxT); this.app.ui.toast(`El clip ahora dura ${c.duration.toFixed(2)} s`); }
    // los elegidos que se perdieron al juntar ya no existen
    const vivos = new Set(this.pistas().flatMap(p => p.arr)); for (const k of [...this.sel]) if (!vivos.has(k)) this.sel.delete(k);
  }
  rutaDe(k) { for (const p of this.pistas()) if (p.arr.includes(k)) return p; return null; }
  insertarClave() {
    const g = this.g, c = this.clip; if (!g || !c) return;
    const t = this.t;
    if (t > c.duration) c.duration = r3(t);
    const que = this.insertar;
    if (que === 'hueso') return this.claveHueso(['rot', 'pos', 'scl']);
    const sn = AN.snapshot(g);
    if (que === 'todo') for (const k of ['pos', 'rot', 'scl']) AN.setKey(c, k, t, sn[k]);
    else if (que === 'color') AN.setKey(c, 'color', t, this.colorActual());
    else if (que === 'visible') AN.setKey(c, 'visible', t, g.visible !== false);
    else AN.setKey(c, que, t, sn[que]);
    window.nxLog?.('clave', `${que} f${Math.round(t * this.fps)}`);
    this.app.ui.toast(`◆ Clave en el fotograma ${Math.round(t * this.fps)} (${{ todo: 'posición, giro y escala', pos: 'posición', rot: 'giro', scl: 'escala', color: 'color', visible: 'visible' }[que] || que})`);
    this.cambio(); this.preview();
  }
  colorActual() { let col = this.d.color || '#ffffff'; this.g.traverse(o => { if (o.material?.color && !Array.isArray(o.material) && !o.userData.editorOnly && col === (this.d.color || '#ffffff')) col = '#' + o.material.color.getHexString(); }); return col; }
  claveHueso(qu, redibujar = true) {
    const c = this.clip, b = this.huesoSel ? this.huesos().get(this.huesoSel) : null;
    if (!c) return;
    if (!b) { this.app.ui.toast('Elige un hueso (modo Huesos)'); return; }
    if (this.t > c.duration) c.duration = r3(this.t);
    const sn = AN.snapshotHueso(b);
    for (const k of qu) AN.setKeyHueso(c, this.huesoSel, k, this.t, sn[k]);
    this.app.changed();
    if (redibujar) { this.render(); this.app.ui.toast(`◆ Clave del hueso «${this.huesoSel}» en el fotograma ${Math.round(this.t * this.fps)}`); } else this.dibujar();
  }
  /** llamado por el editor cuando el gizmo mueve un objeto: con ● Auto graba claves y no toca la pose guardada */
  grabar(g) {
    if (!this.isOpen || !this.auto || g.userData.entity?.id !== this.id || !this.clip) return false;
    const c = this.clip, sn = AN.snapshot(g);
    if (this.t > c.duration) c.duration = r3(this.t);
    for (const k of ['pos', 'rot', 'scl']) AN.setKey(c, k, this.t, sn[k]);
    this.app.changed();
    clearTimeout(this._recT); this._recT = setTimeout(() => this.isOpen && this.dibujar(), 120);
    const f = Math.round(this.t * this.fps);
    if (this._ultAviso !== f) { this._ultAviso = f; clearTimeout(this._avT); this._avT = setTimeout(() => this.app.ui.toast(`● Clave grabada en el fotograma ${f}`), 350); }
    return true;
  }
  grabando(g) { return this.isOpen && this.auto && g?.userData.entity?.id === this.id; }
  interp(v) {
    if (!v) return;
    for (const k of this.sel) { if (v === '*') delete k.e; else k.e = v; }
    this.app.ui.toast(`Interpolación cambiada en ${this.sel.size} clave(s)`);
    this.cambio(); this.preview();
  }
  copiar() {
    if (!this.sel.size) return;
    const t0 = Math.min(...[...this.sel].map(k => k.t));
    this.copia = [...this.sel].map(k => { const p = this.rutaDe(k); return p && { ruta: p.ruta, dt: k.t - t0, v: structuredClone(k.v), e: k.e }; }).filter(Boolean);
    this.app.ui.toast(`${this.copia.length} clave(s) copiadas`); this.barra();
  }
  pegar() {
    const c = this.clip; if (!c || !this.copia?.length) return;
    this.sel.clear();
    for (const it of this.copia) {
      const arr = this.arrDe(it.ruta, true); if (!arr) continue;
      const t = r3(this.t + it.dt); AN.ponerClave(arr, t, structuredClone(it.v), it.e);
      const k = arr.find(x => Math.abs(x.t - t) < 0.004); if (k) this.sel.add(k);
      if (t > c.duration) c.duration = r3(t);
    }
    this.app.ui.toast(`${this.copia.length} clave(s) pegadas en el fotograma ${Math.round(this.t * this.fps)}`);
    this.cambio(); this.preview();
  }
  borrarSel() {
    const c = this.clip; if (!c || !this.sel.size) return;
    const n = this.sel.size;
    for (const k of Object.keys(c.tracks)) { c.tracks[k] = c.tracks[k].filter(x => !this.sel.has(x)); if (!c.tracks[k].length) delete c.tracks[k]; }
    for (const [hn, hb] of Object.entries(c.huesos || {})) { for (const k of Object.keys(hb)) { hb[k] = hb[k].filter(x => !this.sel.has(x)); if (!hb[k].length) delete hb[k]; } if (!Object.keys(hb).length) delete c.huesos[hn]; }
    this.sel.clear();
    this.app.ui.toast(`${n} clave(s) borradas`);
    this.cambio(); this.preview();
  }
  elegirTodo() {
    const todas = this.pistas().flatMap(p => p.arr);
    if (this.sel.size && this.sel.size === todas.length) this.sel.clear(); else { this.sel.clear(); todas.forEach(k => this.sel.add(k)); }
    this.render();
  }

  // ------------------------------------------------------------ clips
  crearAnimacion() {
    const d = this.d; if (!d) return;
    d.animator = AN.emptyAnimator(); this.t = 0;
    this.cambio(); this.verTodo(false); this.preview();
  }
  nombreClip(base = 'clip') { const an = this.an; let n = an.clips.length + 1; while (an.clips.some(c => c.name === base + n)) n++; return base + n; }
  nuevoClip() { const an = this.an; const n = this.nombreClip(); an.clips.push(AN.emptyClip(n)); an.activo = n; this.sel.clear(); this.cambio(); this.preview(); }
  duplicarClip() { const an = this.an, c = this.clip; if (!c) return; const n = this.nombreClip(c.name.replace(/\d+$/, '') || 'clip'); const x = structuredClone(c); x.name = n; an.clips.push(x); an.activo = n; this.sel.clear(); this.cambio(); }
  borrarClip() {
    const an = this.an, c = this.clip; if (!c) return;
    if (an.clips.length <= 1) return this.app.ui.toast('Debe quedar al menos un clip');
    if (an.capas?.some(x => x.clip === c.name)) return this.app.ui.toast('Ese clip lo usa una capa: quita la capa primero');
    this.app.ui.dialogo('¿Borrar el clip?', `Se borra «${c.name}» con todas sus claves.`, [['Borrar', () => this.act(() => {
      an.clips = an.clips.filter(x => x !== c); if (an.autoplay === c.name) an.autoplay = an.clips[0].name; an.activo = an.clips[0].name; this.sel.clear(); this.cambio(); this.preview();
    })], ['Cancelar', () => {}]]);
  }
  popClip() {
    const an = this.an, c = this.clip; if (!c) return;
    const pop = h('div', { class: 'ae-pop' },
      h('b', {}, 'Clip «' + c.name + '»'),
      this.filaPop('Nombre', h('input', { type: 'text', value: c.name, onchange: (e) => this.act(() => { const v = e.target.value.trim().slice(0, 30); if (!v || an.clips.some(x => x.name === v && x !== c)) return this.app.ui.toast('Nombre vacío o repetido'); for (const x of an.capas || []) if (x.clip === c.name) x.clip = v; if (an.autoplay === c.name) an.autoplay = v; if (an.activo === c.name) an.activo = v; c.name = v; this.cambio(); }) })),
      this.filaPop('Duración (s)', h('input', { type: 'number', min: 0.05, step: 0.05, value: c.duration, onchange: (e) => this.act(() => { const v = +e.target.value; c.duration = isFinite(v) ? Math.max(0.05, r3(v)) : c.duration; this.t = clamp(this.t, 0, this.dur); this.cambio(); }) })),
      this.filaPop('Fotogramas por segundo', h('select', { onchange: (e) => this.act(() => { an.fps = +e.target.value; this.cambio(); }) }, ...[12, 15, 24, 25, 30, 48, 50, 60].map(v => h('option', { value: v, selected: v === this.fps || null }, String(v))))),
      this.filaPop('Repetir', h('input', { type: 'checkbox', checked: c.loop || null, onchange: (e) => this.act(() => { c.loop = e.target.checked; this.cambio(); }) })),
      this.filaPop('Interpolación', h('select', { onchange: (e) => this.act(() => { c.ease = e.target.value; this.cambio(); this.preview(); }) }, ...Object.entries(AN.EASE_NOMBRES).map(([k, t]) => h('option', { value: k, selected: k === c.ease || null }, t)))),
      this.filaPop('Al iniciar el juego', h('select', { onchange: (e) => this.act(() => { an.autoplay = e.target.value; this.cambio(); }) },
        h('option', { value: '', selected: !an.autoplay || null }, 'Nada'),
        ...an.clips.map(x => h('option', { value: x.name, selected: an.autoplay === x.name || null }, 'Clip ' + x.name)),
        an.capas?.length ? h('option', { value: AN.CAPAS, selected: an.autoplay === AN.CAPAS || null }, 'Todas las capas') : null)),
      h('div', { class: 'ae-pop-acts' },
        h('button', { onclick: () => this.act(() => { this.app.ui.dialogo('¿Quitar la animación?', 'Se borran todos los clips y capas de este objeto.', [['Quitar', () => this.act(() => { this.soltar(); this.d.animator = null; this.sel.clear(); this.cambio(); })], ['Cancelar', () => {}]]); }) }, 'Quitar animación'),
        h('button', { onclick: () => this.cerrarPop() }, 'Listo')));
    this.abrirPop(pop);
  }
  filaPop(label, ctl) { return h('label', { class: 'ae-pop-row' }, h('span', {}, label), ctl); }
  abrirPop(el) { this.cerrarPop(); this.pop = el; this.el.append(el); this._fuera = (e) => { if (this.pop && !this.pop.contains(e.target) && !e.target.closest('.ae-bar')) this.cerrarPop(); }; setTimeout(() => document.addEventListener('pointerdown', this._fuera, true), 0); }
  cerrarPop() { if (this.pop) { this.pop.remove(); this.pop = null; } if (this._fuera) { document.removeEventListener('pointerdown', this._fuera, true); this._fuera = null; } }

  // ------------------------------------------------------------ capas
  nuevaCapa() {
    const an = this.an; if (!an) return;
    if (!an.capas?.length) an.capas = [{ id: 'c1', nombre: 'Base', clip: this.clip?.name || an.clips[0].name, peso: 1, modo: 'mezclar', silencio: false, desfase: 0 }];
    if (an.capas.length >= 8) return this.app.ui.toast('Máximo 8 capas');
    const n = this.nombreClip('capa'); an.clips.push(AN.emptyClip(n));
    an.capas.push({ id: 'c' + Date.now().toString(36), nombre: 'Capa ' + an.capas.length, clip: n, peso: 1, modo: 'mezclar', silencio: false, desfase: 0 });
    this.capaSel = an.capas.length - 1; an.activo = n;
    this.app.ui.toast('Capa nueva con su propio clip: lo que grabes ahora va a esta capa');
    this.cambio(); this.preview();
  }
  moverCapa(dir) {
    const C = this.an?.capas; if (!C?.length) return;
    const i = this.capaSel, j = i + dir; if (j < 0 || j >= C.length) return;
    [C[i], C[j]] = [C[j], C[i]]; this.capaSel = j; this.cambio(); this.preview();
  }
  borrarCapa() {
    const an = this.an, C = an?.capas; if (!C?.length) return;
    const c = C[this.capaSel]; if (!c) return;
    C.splice(this.capaSel, 1);
    if (C.length <= 1) { if (C[0]) an.activo = C[0].clip; an.capas = undefined; delete an.capas; if (an.autoplay === AN.CAPAS) an.autoplay = an.activo; }
    this.capaSel = 0;
    this.app.ui.toast(`Capa «${c.nombre}» quitada (su clip «${c.clip}» se conserva)`);
    this.cambio(); this.preview();
  }

  // ------------------------------------------------------------ huesos
  async reconstruir() {
    const id = this.id; if (!id) return;
    this.quitarGizmoHueso();
    await this.app.updateEntity(id, { rebuild: true });
    if (this.id !== id) return;
    this.render(); this.preview();
  }
  crearEsqueleto() {
    const g = this.g, d = this.d; if (!g) return;
    let mallas = 0; g.traverse(o => { if (o.isMesh && !o.userData.editorOnly) mallas++; });
    if (!mallas) return this.app.ui.toast('Este objeto no tiene mallas que deformar');
    let conHuesos = false; g.traverse(o => { if (o.isBone) conHuesos = true; });
    if (conHuesos) return this.app.ui.toast('Este modelo ya trae su esqueleto: úsalo en modo Pose');
    d.esqueleto = { huesos: esqueletoInicial(g, 2) };
    this.huesoSel = d.esqueleto.huesos[0].n; this.subHueso = 'editar';
    if (d.type !== 'malla') this.app.ui.toast('Consejo: una malla editable con más caras se dobla mejor que una figura simple');
    this.cambio(false); return this.reconstruir();
  }
  nuevoHueso(n) {
    const d = this.d, H = d.esqueleto?.huesos; if (!H) return;
    if (H.length + n > MAX_HUESOS) return this.app.ui.toast(`Máximo ${MAX_HUESOS} huesos`);
    let pi = H.findIndex(x => x.n === this.huesoSel); if (pi < 0) pi = H.length - 1;
    for (let k = 0; k < n; k++) {
      const p = H[pi], dir = [p.c[0] - p.h[0], p.c[1] - p.h[1], p.c[2] - p.h[2]];
      const L = Math.hypot(...dir) || 0.3, u = dir.map(v => v / L), l2 = L * 0.8;
      const nuevo = { n: nombreLibre(H), p: pi, h: p.c.slice(), c: p.c.map((v, i) => r3(v + u[i] * l2)) };
      H.push(nuevo); pi = H.length - 1;
    }
    this.huesoSel = H[pi].n; this.subHueso = 'editar';
    this.cambio(false); return this.reconstruir();
  }
  borrarHueso() {
    const d = this.d, H = d.esqueleto?.huesos; if (!H || !this.huesoSel) return;
    const i = H.findIndex(x => x.n === this.huesoSel); if (i < 0) return;
    const quitado = H[i], padre = quitado.p;
    H.splice(i, 1);
    for (const x of H) { if (x.p === i) x.p = padre; else if (x.p > i) x.p--; }
    for (const c of this.an?.clips || []) if (c.huesos) delete c.huesos[quitado.n];
    if (!H.length) delete d.esqueleto;
    this.huesoSel = null; this.sel.clear();
    this.app.ui.toast(`Hueso «${quitado.n}» borrado`);
    this.cambio(false); return this.reconstruir();
  }
  renombrarHueso(i, v) {
    const H = this.d.esqueleto.huesos, x = H[i]; v = String(v).trim().slice(0, 40);
    if (!v || H.some((y, j) => y.n === v && j !== i)) { this.app.ui.toast('Nombre vacío o repetido'); return this.render(); }
    for (const c of this.an?.clips || []) if (c.huesos?.[x.n]) { c.huesos[v] = c.huesos[x.n]; delete c.huesos[x.n]; }
    x.n = v; this.huesoSel = v;
    this.cambio(false); return this.reconstruir();
  }
  cambiarPadre(i, p) {
    const H = this.d.esqueleto.huesos; if (!(p < i)) p = -1;
    H[i].p = p; this.cambio(false); return this.reconstruir();
  }
  alternarGizmoHueso(b, forzar = false) {
    if (this.gizmoHueso && !forzar) return this.quitarGizmoHueso(true);
    this.quitarGizmoHueso();
    const ed = this.app.editor; if (!ed?.gizmo || !b) return;
    ed.gizmo.attach(b); ed.gizmo.setMode('rotate'); ed.gizmoHelper.visible = true;
    this._gizmoCb = () => { if (ed.gizmo.object !== b) return; this.app.engine.invalidate?.(); if (this.auto) this.claveHueso(['rot'], false); };
    this._gizmoFin = () => { if (ed.gizmo.object === b) this.propiedades(); };
    ed.gizmo.addEventListener('objectChange', this._gizmoCb);
    ed.gizmo.addEventListener('mouseUp', this._gizmoFin);
    this.gizmoHueso = b; this.render();
  }
  quitarGizmoHueso(redibujar = false) {
    const ed = this.app.editor;
    if (this._gizmoCb && ed?.gizmo) { ed.gizmo.removeEventListener('objectChange', this._gizmoCb); ed.gizmo.removeEventListener('mouseUp', this._gizmoFin); }
    this._gizmoCb = null; this._gizmoFin = null;
    if (this.gizmoHueso && ed?.gizmo) { if (ed.gizmo.object === this.gizmoHueso) { const g = this.g; if (g) ed.attach(g); else ed.attach(null); ed.setMode('translate'); } }
    this.gizmoHueso = null;
    if (redibujar) this.render();
  }

  // ------------------------------------------------------------ reproducción
  tick(dt) {
    if (!this.isOpen) return;
    if (this.playing && this.an && this.clip) {
      this.t += dt;
      const dur = Math.max(0.01, this.dur);
      if (this.t > dur) { if (this.bucle) this.t %= dur; else { this.t = dur; this.playing = false; this.barra(); } }
      this.preview(); this.dibujarTiempo();
    }
    // si el objeto se reconstruyó, su vista de huesos se perdió: se vuelve a poner
    if (this.mostrarHuesos && this.g) { const hs = this.huesos(); const b = hs.values().next().value; if (b && !b.userData.vista) vistaHuesos(this.g, this.d, this.huesoSel, true); }
  }
}
