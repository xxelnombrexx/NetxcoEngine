// El editor con mando (v3.17): un sistema de comandos por capas, para que los botones no se mezclen.
//   Botones de sistema (siempre):  SHARE = deshacer · OPTIONS = rehacer
//                                  mantener OPTIONS = Paneles · mantener SHARE o apretar el panel táctil = Puntero
//                                  △ = menú rápido · △ mantenido + L1/R1 = espacio · △ mantenido + cruceta = vistas de cámara
//   Vista    — palancas = cámara, ✕ elige en la mira, R1 mantenido mueve el objeto, L1 mantenido = comandos
//   Paneles  — cruceta salta entre controles, L2/R2 control anterior/siguiente del panel, L1/R1 panel
//   Puntero  — un solo puntero (palanca o panel táctil). Se adapta a lo que tiene debajo:
//              lienzos 2D (UV, textura, nodos, lógica, Lienzo 2D): palanca derecha mueve la vista, L2/R2 zoom
//              vista 3D: palanca derecha gira, L2/R2 zoom · paneles: palanca derecha desplaza, L2/R2 saltan entre controles
// En Malla: R1 + ✕/□/△/○ = mover/girar/escalar/extruir (y la cruceta fija el eje), L1 + botón = selección.
// La barra de estado muestra la capa que está activa (al mantener L1, R1 o △ cambia a esos comandos).
import * as THREE from 'three';
import { mando } from '../core/gamepad.js';
import { Foco, Puntero, Rueda, iconoPad, leyenda, modsPad, COMANDOS } from '../ui/padui.js';
import { prefs, WS_ALL } from './prefs.js';

const DEF_MODO = { escena: 'vista', malla: 'vista', animacion: 'vista', render: 'vista', dibujo: 'vista', uv: 'cursor', pintura: 'cursor', material: 'cursor', logica: 'cursor', lienzo: 'cursor', mapas: 'cursor' };
const NOMBRE_MODO = { vista: 'Vista', interfaz: 'Paneles', cursor: 'Puntero', lienzo: 'Dibujo', rueda: 'Menú rápido' };
const ZONAS = ['#trazabar', '#menubar', '#toolbar', '#wbar', '#wshelf', '#vgizmo', '#dock-left', '#sheet', '.lz-tools', '.lz-side', '.lz-bar', '#lienzo2d', '#animed', '#render', '#tpaint', '#uved', '#nodeed', '#logic', '#uied', '#dock-right', '#wsbar'];
const NOMBRE_ZONA = { '#trazabar': 'Dibujar calle', '#menubar': 'Menú', '#toolbar': 'Herramientas', '#wbar': 'Barra del editor', '#wshelf': 'Herramientas', '#vgizmo': 'Vista', '.lz-tools': 'Herramientas de dibujo', '.lz-side': 'Opciones del dibujo', '.lz-bar': 'Barra del lienzo', '#wsbar': 'Espacios', '#lienzo2d': 'Lienzo 2D', '#animed': 'Animación', '#render': 'Render', '#tpaint': 'Editor de texturas', '.tp-rail': 'Herramientas de textura', '.tp-side': 'Opciones de textura', '.tp-bar': 'Barra de textura', '#uved': 'UV', '#nodeed': 'Nodos', '#logic': 'Lógica', '#uied': 'Lienzo UI', '#prefs': 'Ajustes', '#menu-drop': 'Menú', '#statusbar': 'Barra de estado' };
const MANTENER = 420;   // ms para que SHARE u OPTIONS cuenten como "mantener"
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const zr = () => parseFloat(document.documentElement.style.zoom) || 1;
const _off = new THREE.Vector3(), _sph = new THREE.Spherical(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _w = new THREE.Vector3();

export class PadEditor {
  constructor(app) {
    this.app = app; this.modo = 'vista'; this.previo = 'vista'; this.porEspacio = {};
    this.foco = new Foco({ onCanvas: (cv, x, y) => this.canvasTocado(cv, x, y), ignorar: '#pad-foco,#pad-foco-juego,#pad-puntero,#pad-rueda,#pad-ayuda-x,#statusbar .sb-keys,#viewport canvas,#viewport' });
    this.puntero = new Puntero(); this.rueda = new Rueda();
    this.foco.tip = (e) => this.tipFoco(e);
    const abrir = this.rueda.abrir.bind(this.rueda), cerrar = this.rueda.cerrar.bind(this.rueda);
    this.rueda.abrir = (...a) => { abrir(...a); this.visuales(); };   // también los submenús (colores, espacios…)
    this.rueda.cerrar = () => { cerrar(); this.visuales(); };
    this.mira = document.createElement('div'); this.mira.id = 'pad-mira'; this.mira.className = 'hidden'; document.body.append(this.mira);
    this.turbo = false; this.lento = false; this._ws = null; this._ruedaAcc = 0; this._ruedaH = 0;
    this.capas = { l1: null, r1: null, norte: null };   // botones que se están manteniendo como modificador
    // cada botón vuelve a mirar si hay un menú o diálogo abierto (y después de actuar, otra vez)
    const fresco = (fn) => (...a) => this.act(() => { this._capaT = 0; fn(...a); this._capaT = 0; this.visuales(); });
    mando.on('down', fresco((n) => this.down(n)));
    mando.on('up', fresco((n) => this.up(n)));
    mando.on('nav', fresco((d, rep, pal) => this.nav(d, rep, pal)));
    mando.on('activo', (on) => this.act(() => this.alActivar(on)));
    mando.on('conexion', (on) => { if (on && !app.playing) this.avisoConexion(); });
    app.engine.updaters.add((dt) => this.act(() => this.tick(dt)));
    this.panelTactil();
  }
  get activo() { return mando.activo && !this.app.playing; }
  act(fn) { try { fn(); } catch (e) { console.error(e); window.nxLog?.('mando falló', e?.message || String(e)); } }
  toast(t) { this.app.ui?.toast?.(t); }
  avisoConexion() {
    const E = (n) => mando.etiqueta(n);
    this.toast(`🎮 Mando conectado — ${E('norte')}: menú rápido · ${E('select')}/${E('start')}: deshacer/rehacer · mantener ${E('start')}: paneles · panel táctil: puntero`);
  }

  // ------------------------------------------------------------ en qué estamos
  get ws() { return this.app.ui?.ws?.cur || 'escena'; }
  modoEf() {
    if (this.rueda.abierta) return 'rueda';
    const now = performance.now();
    if (!this._capaT || now - this._capaT > 120) { this._capaT = now; this._modal = this.foco.esCapaModal(); }
    if (this._modal && this.modo !== 'cursor') return 'interfaz';   // con el puntero, los menús se tocan con el puntero
    if (this.modo === 'vista' && this.app.lienzo2d?.isOpen) return 'lienzo';
    return this.modo;
  }
  ponerModo(m, { recordar = true } = {}) {
    if (m === this.modo) return;
    if (this.modo === 'cursor') this.puntero.soltarTodo();
    if (this.modo === 'vista' && this.app.lienzo2d?.isOpen) this.app.lienzo2d.padSoltar?.();   // un trazo a medias no queda abierto
    this.cancelarCable();
    if (this._manip) this.finManipular();
    if (m === 'interfaz' && this.modo !== 'interfaz') this.previo = this.modo;
    if (m !== 'interfaz') { this.panelFijo = null; this.foco.limite = null; }
    if (m === 'cursor' && this.modo !== 'cursor') {
      this.previoCursor = this.modo;
      if (performance.now() - (this._tactilT || 0) > 400) {   // si vino del panel táctil, el puntero ya está donde va
        if (this.modo === 'interfaz' && this.foco.actual) { const r = this.foco.actual.getBoundingClientRect(); this.puntero.colocar((r.left + r.right) / 2, (r.top + r.bottom) / 2); }
        else if (this.modo === 'vista') { const c = this.centroVista(); this.puntero.colocar(c.x, c.y); }
      }
    }
    this.modo = m;
    if (recordar) this.porEspacio[this.ws] = m;
    this.visuales();
  }
  alternarPuntero() {
    if (this._modal) return;
    this.ponerModo(this.modo === 'cursor' ? (this.previoCursor && this.previoCursor !== 'cursor' ? this.previoCursor : DEF_MODO[this.ws] === 'cursor' ? 'interfaz' : 'vista') : 'cursor');
  }
  alternarPaneles() {
    if (this.modoEf() === 'interfaz') { if (this._modal) this.volver(); else this.ponerModo(this.previo === 'interfaz' ? 'vista' : this.previo); }
    else { this.ponerModo('interfaz'); const e = this.foco.actual; if (!e || e.closest('#menubar')) { const ins = document.getElementById('dock-right'); const L = ins && this.foco.ordenados(ins).filter(c => !c.porScroll); if (L?.length) this.foco.poner(L[0].e); } }
  }
  alActivar(on) {
    if (on && this._ws !== this.ws) this.cambioEspacio();
    if (!on) { this.cancelarCable(); this.puntero.soltarTodo(); if (this._manip) this.finManipular(); this.rueda.cerrar(); this.app.lienzo2d?.padSoltar?.(); this.soltarCapas(); this.salirBloqueo(); }
    this.visuales();
  }
  soltarCapas() { this.capas = { l1: null, r1: null, norte: null }; modsPad.shift = false; this.lentoL1 = false; this._dueno = {}; clearTimeout(this._tSel); clearTimeout(this._tStart); this._sistema = {}; }
  cambioEspacio() {
    this._ws = this.ws;
    this.cancelarCable();
    if (this.modo === 'cursor') this.puntero.soltarTodo();
    if (this._mantener) { this.modo = this._mantener; this.previo = DEF_MODO[this._ws] === 'cursor' ? 'cursor' : 'vista'; this._mantener = null; }
    else {   // al llegar a otro espacio se empieza en su modo de siempre (la mira o el puntero), nunca encerrado en un panel
      const m = this.porEspacio[this._ws];
      this.modo = m && m !== 'interfaz' ? m : DEF_MODO[this._ws] || 'vista';
      this.panelFijo = null; this.foco.limite = null;
    }
    this.visuales();
  }
  visuales() {
    const a = this.activo, m = a ? this.modoEf() : null; this._m = m;
    this.foco.mostrar(a && m === 'interfaz');
    this.puntero.mostrar(a && m === 'cursor');
    const mira = a && m === 'vista' && !this.app.uiEd?.active && document.getElementById('viewport')?.offsetWidth;
    this.mira.classList.toggle('hidden', !mira);
    if (mira) { const c = this.centroVista(), k = zr(); this.mira.style.transform = `translate(${c.x / k}px,${c.y / k}px)`; this.mira.classList.toggle('manip', !!this._manip); }
    if (!this.tactilVista() && document.pointerLockElement === this.app.engine.renderer.domElement) this.salirBloqueo();
  }
  centroVista() { const r = this.app.engine.renderer.domElement.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }

  // ------------------------------------------------------------ dónde está el puntero (para adaptar los botones)
  /** vistas 2D que se mueven y acercan directo (sin pasos de rueda): UV, textura, nodos, lógica, Lienzo 2D */
  vistas2D() {
    const app = this.app, w = app.worldEd, uv = w?.uv, tp = w?.tp, ne = app.nodeEd, lg = app.ui?.ws?.lg, L = app.lienzo2d;
    return [
      uv && { tipo: 'uv', nombre: 'Lienzo UV', el: uv.cv, pan: (dx, dy) => { const k = zr(); uv.view.x += dx * k; uv.view.y += dy * k; uv.draw(); }, zoom: (f, cx, cy) => { const r = uv.rect(), x = cx - r.left, y = cy - r.top, V = uv.view, z = clamp(V.z * f, 20, 40000), k = z / V.z; uv.view = { z, x: x - (x - V.x) * k, y: y - (y - V.y) * k }; uv.draw(); }, fit: () => { uv.fit(); uv.draw(); } },
      tp && { tipo: 'textura', nombre: 'Textura', el: tp.cv, pan: (dx, dy) => { tp.view.x += dx; tp.view.y += dy; tp.requestDraw(); }, zoom: (f, cx, cy) => { const r = tp.rect(), lx = (cx - r.left) / zr(), ly = (cy - r.top) / zr(), V = tp.view, z = clamp(V.z * f, 0.05, 40), ix = (lx - V.x) / V.z, iy = (ly - V.y) / V.z; tp.view = { z, x: lx - ix * z, y: ly - iy * z }; tp.requestDraw(); }, fit: () => { tp.fit(); tp.requestDraw(); } },
      ne && { tipo: 'nodos', nombre: 'Nodos', el: ne.viewEl, pan: (dx, dy) => { ne.view.x += dx; ne.view.y += dy; ne.applyView(); }, zoom: (f, cx, cy) => this.zoomVista(ne, f, cx, cy), fit: () => ne.fit?.() },
      lg && { tipo: 'logica', nombre: 'Lógica', el: lg.viewEl, pan: (dx, dy) => { lg.view.x += dx; lg.view.y += dy; lg.applyView(); }, zoom: (f, cx, cy) => this.zoomVista(lg, f, cx, cy), fit: () => lg.fit?.() },
      L?.isOpen && { tipo: 'lienzo2d', nombre: 'Lienzo 2D', el: L.modo === 'fuente' ? null : L.cv, pan: (dx, dy) => { L.ox += dx; L.oy += dy; L.pintarVista(); }, zoom: (f, cx, cy) => { const r = L.cv.getBoundingClientRect(); L.zoomPor(f, (cx - r.left) / zr(), (cy - r.top) / zr()); }, fit: () => L.encajar() },
    ].filter(v => v && v.el?.isConnected);
  }
  zoomVista(ed, f, cx, cy) {
    const r = ed.viewEl.getBoundingClientRect(), lx = (cx - r.left) / zr(), ly = (cy - r.top) / zr(), V = ed.view;
    const z = clamp(V.z * f, 0.25, 2.5), wx = (lx - V.x) / V.z, wy = (ly - V.y) / V.z;
    ed.view = { z, x: lx - wx * z, y: ly - wy * z }; ed.applyView();
  }
  /** qué hay bajo el puntero: { tipo: 'vista3d' | 'uv' | 'textura' | 'nodos' | 'logica' | 'lienzo2d' | 'panel' | 'barra' | 'otro', nombre, cont, v } */
  zonaPuntero() {
    const now = performance.now();
    if (this._zonaC && now - this._zonaC.t < 90 && this._zonaC.x === this.puntero.x && this._zonaC.y === this.puntero.y) return this._zonaC.z;
    const el = this.puntero.debajo(); let z = { tipo: 'otro', nombre: '' };
    if (el) {
      if (el === this.app.engine.renderer.domElement) z = { tipo: 'vista3d', nombre: 'Vista 3D' };
      else {
        const v = this.vistas2D().find(v => v.el === el || v.el.contains(el));
        if (v && !el.closest('button,input,select,textarea,.ne-node,.lgc-node')) z = { tipo: v.tipo, nombre: v.nombre, v };
        else {
          const s = ZONAS.concat(['#prefs', '#menu-drop', '.nx-dialogo', '#statusbar']).find(s => el.closest(s));
          const cont = s ? el.closest(s) : null;
          z = { tipo: ['#menubar', '#toolbar', '#wsbar', '#statusbar'].includes(s) ? 'barra' : cont ? 'panel' : 'otro', nombre: this.nombreZona(s, cont), cont };
        }
      }
    }
    this._zonaC = { t: now, x: this.puntero.x, y: this.puntero.y, z };
    return z;
  }
  nombreZona(s, cont) {
    if (!s) return '';
    if (s === '#dock-left' || s === '#dock-right') return cont?.querySelector('.dt-t')?.textContent?.replace(/^\W+\s*/u, '') || 'Panel';
    if (s === '#sheet') return document.getElementById('sheet-title')?.textContent || 'Ventana';
    if (s === '.nx-dialogo') return cont?.querySelector('b,h3,.dt')?.textContent?.slice(0, 24) || 'Diálogo';
    return NOMBRE_ZONA[s] || '';
  }
  zonaFoco() {
    const e = this.foco.actual; if (!e) return { nombre: '', cont: null };
    const s = ['.nx-dialogo', '#menu-drop', '#prefs', ...ZONAS].find(s => e.closest(s));
    return { nombre: this.nombreZona(s, s ? e.closest(s) : null), cont: s ? e.closest(s) : this.foco.capa() };
  }

  // ------------------------------------------------------------ panel táctil del mando = un solo cursor
  // En Android el panel táctil mueve un puntero de ratón del sistema. Mientras el modo mando está activo, ese puntero
  // se esconde (cursor:none) y todo lo que hace pasa por el puntero del motor: un solo cursor, con las mismas reglas.
  // Si en Ajustes (o en el panel de Malla) se elige "mover la vista", en Vista el panel táctil gira y desplaza la cámara.
  panelTactil() {
    const tipos = ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'mousedown', 'mouseup', 'mousemove', 'click', 'dblclick', 'auxclick', 'contextmenu', 'wheel'];
    for (const t of tipos) addEventListener(t, (e) => this.act(() => this.ratonReal(e)), { capture: true, passive: false });
  }
  tactilVista() { return !!mando.prefs.panelVista && this.activo && this.modoEf() === 'vista'; }
  ratonReal(e) {
    if (!e.isTrusted || e.nxPad || !mando.conectado || !mando.activo || this.app.playing) return;
    if (e.pointerType && e.pointerType !== 'mouse') return;
    if (e.type.startsWith('touch') || (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents)) return;
    const comer = () => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
    this._tactilT = performance.now();
    // modo "mover la vista": un dedo gira, dos dedos desplazan, pellizco acerca; tocar = elegir en la mira
    if (this.tactilVista()) {
      comer();
      const bloq = document.pointerLockElement === this.app.engine.renderer.domElement;
      if (e.type === 'pointermove') {
        const dx = bloq ? e.movementX : e.clientX - (this._tpx ?? e.clientX), dy = bloq ? e.movementY : e.clientY - (this._tpy ?? e.clientY);
        this._tpx = e.clientX; this._tpy = e.clientY;
        if (Math.abs(dx) < 200 && Math.abs(dy) < 200) this.orbitar(-dx / innerWidth * Math.PI * 2, -dy / innerHeight * Math.PI);
      } else if (e.type === 'pointerdown') {
        const c = this.centroVista(); this.app.editor.pick(c.x, c.y);
      } else if (e.type === 'wheel') {
        if (e.ctrlKey) this.dolly(Math.exp(e.deltaY * 0.01)); else this.panear(e.deltaX * 0.0016, e.deltaY * 0.0016);
      }
      return;
    }
    if (e.type === 'wheel') {   // dos dedos: se usa en el lugar del puntero del motor
      comer(); const z = this.zonaPuntero();
      if (z.v) { if (e.ctrlKey) z.v.zoom(Math.exp(-e.deltaY * 0.01), this.puntero.x, this.puntero.y); else z.v.pan(-e.deltaX, -e.deltaY); }
      else this.puntero.rueda(e.deltaX, e.deltaY);
      return;
    }
    comer();
    const m = this.modoEf();
    if (e.type === 'pointermove' || e.type === 'mousemove') {
      if (e.type === 'mousemove') return;
      // como un panel táctil de portátil: el puntero del motor se mueve lo mismo que el dedo (no salta a otro lado)
      const dx = e.movementX || e.clientX - (this._ox ?? e.clientX), dy = e.movementY || e.clientY - (this._oy ?? e.clientY);
      this._ox = e.clientX; this._oy = e.clientY;
      if (m === 'rueda' || this._cable) return;
      if (m !== 'cursor') {
        // solo un deslizamiento de verdad pasa al puntero: un roce o el dedo apoyado no cambian el modo (la mira no se pierde)
        const t = performance.now(); if (t - (this._accT || 0) > 250) this._acc = 0;
        this._accT = t; this._acc = (this._acc || 0) + Math.min(40, Math.hypot(dx, dy));
        if (this._acc < 30) return;
        this._acc = 0; this.ponerModo('cursor');
      }
      if (Math.abs(dx) < 300 && Math.abs(dy) < 300) this.puntero.mover(dx, dy);
      this.app.engine._ultInput = performance.now();
      return;
    }
    const b = e.button === 2 ? 2 : e.button === 1 ? 1 : 0;
    if (e.type === 'pointerdown') {
      if (m === 'interfaz') { this._tapPanel = true; this.foco.revisar(); this.foco.activar(); return; }   // tocar el panel táctil = tocar el control elegido
      if (m === 'vista' && b === 0) { this._tapPanel = true; const c = this.centroVista(); this.app.editor.pick(c.x, c.y); this.app.engine.invalidate(); return; }   // en la Vista: tocar = elegir en la mira (no cambia de modo)
      if (m !== 'cursor') { this._tapPanel = true; return; }   // en el menú rápido o en Dibujo, un toque suelto no cambia el modo
      this.puntero.presionar(b); return;
    }
    if (e.type === 'pointerup' || e.type === 'pointercancel') { if (this._tapPanel) { this._tapPanel = false; return; } this.puntero.soltar(b); this.alSoltarModal(); }
  }
  salirBloqueo() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch { /* */ } this._tpx = this._tpy = undefined; }

  // ------------------------------------------------------------ botones
  down(n) {
    if (!this.activo) return;
    const now = performance.now(), m = this.modoEf();
    if (n === 'home') return this.inicio();   // botón central: volver a la mira desde donde sea (también desde la Vista: cierra todo y la deja limpia)
    if (n === 'l3' && m !== 'vista' && m !== 'lienzo') return this.inicio();   // L3: volver al inicio (la mira) desde cualquier lado
    if (m === 'rueda') {
      if (n === 'sur') this.rueda.elegir();
      else if (n === 'este' || n === 'start') this.rueda.cerrar();
      else if (n === 'norte') { this.rueda.cerrar(); this.capas.norte = { t: now, combo: true }; }
      return;
    }
    if (this._cable) return this.botonCable(n);   // con un cable en la mano, solo ○ (cancelar) y soltar R1 (conectar)
    // --- botones de sistema: tocar = deshacer/rehacer, mantener = Puntero/Paneles
    if (n === 'select' || n === 'start') {
      (this._sistema ||= {})[n] = { t: now, usado: false };
      const T = n === 'select' ? '_tSel' : '_tStart';
      clearTimeout(this[T]);
      this[T] = setTimeout(() => this.act(() => { const s = this._sistema?.[n]; if (!s || s.usado || !mando.b[n]) return; s.usado = true; mando.vibrar(0.15, 0.3, 40); if (n === 'select') this.alternarPuntero(); else this.alternarPaneles(); this._capaT = 0; this.visuales(); }), MANTENER);
      return;
    }
    if (n === 'panel') {   // el clic del panel táctil también llega como ratón: solo cuenta si no llegó un toque del ratón
      clearTimeout(this._tPanel);
      this._tPanel = setTimeout(() => this.act(() => { if (performance.now() - (this._tactilT || 0) > 350 && !this._modal) { this.alternarPuntero(); this._capaT = 0; this.visuales(); } }), 160);
      return;
    }
    // --- △ mantenido + otro botón = combinación; △ solo = menú rápido (al soltar)
    if (this.capas.norte && ['l1', 'r1', 'arriba', 'abajo', 'izq', 'der'].includes(n)) { this.capas.norte.combo = true; return this.comboTriangulo(n); }
    if (n === 'norte' && !this.capas.l1 && !this.capas.r1) { this.capas.norte = { t: now, combo: false }; return; }
    (this._dueno ||= {})[n] = m;   // al soltar, el botón vuelve a quien lo recibió (aunque el modo haya cambiado entre medio)
    if (m === 'interfaz') return this.downPaneles(n);
    if (m === 'cursor') return this.downPuntero(n);
    if (m === 'lienzo') { if (n === 'l1' || n === 'r1') { this.capas[n] = { t: now, combo: false }; return; } return this.app.lienzo2d.padBoton(n, true); }   // L1/R1: tocar = herramienta; mantener = capa
    return this.downVista(n);
  }
  up(n) {
    if (!this.activo) return;
    let m = this.modoEf();
    const dueno = this._dueno?.[n]; if (dueno) delete this._dueno[n];
    if (dueno && n !== 'norte' && n !== 'select' && n !== 'start') m = dueno;
    if (this._cable && n === 'r1') return this.soltarCable();
    if (n === 'select' || n === 'start') {
      const s = this._sistema?.[n]; clearTimeout(n === 'select' ? this._tSel : this._tStart);
      if (s && !s.usado && performance.now() - s.t < MANTENER + 200) { s.usado = true; n === 'select' ? this.deshacer() : this.rehacer(); }
      return;
    }
    if (n === 'norte') {
      const c = this.capas.norte; this.capas.norte = null;
      if (m === 'rueda') { if (c?.rueda && this.rueda.sel >= 0) this.rueda.elegir(); return; }
      if (c && !c.combo) this.abrirRueda();
      return;
    }
    if (n === 'l1' || n === 'r1') {
      const c = this.capas[n]; this.capas[n] = null; if (n === 'r1') modsPad.shift = false;
      const toque = c && !c.combo && performance.now() - c.t < 380;
      if (m === 'vista' && n === 'l1' && toque) return this.siguientePestana(1) || (this.app.worldEd?.active ? this.toast('Aquí no hay pestañas') : this.siguienteObjeto(1));   // L1 tocado: pestaña siguiente (si no hay, el objeto siguiente)
      if (m === 'vista' && n === 'r1' && this._manip) return this.finManipular();
      if (m === 'cursor' && n === 'l1') { this.lentoL1 = false; if (toque && Math.hypot(this.puntero.x - c.x, this.puntero.y - c.y) < 8) this.siguientePestana(1); }
      if (m === 'lienzo' && (n === 'l1' || n === 'r1') && toque) return this.app.lienzo2d.padBoton(n, true);   // en Dibujo: herramienta anterior/siguiente (mantener = capa)
      return;
    }
    if (m === 'cursor') {
      if (n === 'sur') this.puntero.soltar(0);
      else if (n === 'este') { if (this._oCerro) this._oCerro = false; else this.puntero.soltar(2); }
      else if (n === 'oeste') this.puntero.soltar(1);
      this.alSoltarModal();
      return;
    }
    if (m === 'lienzo') return this.app.lienzo2d.padBoton(n, false);
  }
  nav(dir, rep, pal) {
    if (!this.activo) return;
    const m = this.modoEf();
    if (m === 'rueda') { if (!pal) this.rueda.mover(dir); return; }
    if (this._cable) { if (!rep || pal) this.moverCable(dir); return; }
    if (this.capas.norte && !pal) return;   // la combinación ya se atendió en down()
    if (m === 'interfaz') {
      if (this.foco.ajustable()) {   // en una columna los valores van con ←→; en una barra horizontal, con ↑↓ (←→ recorren la barra)
        const barra = this.foco.enBarra(), h = dir === 'izq' || dir === 'der';
        if (h !== barra) { this.foco.ajustar(dir, rep); return; }
      }
      // en una columna (inspector, jerarquía, ventanas) ↑↓ recorren fila por fila, sin saltarse ninguna
      const colCont = this.panelFijo && this.foco.limite ? null : this.foco.actual?.closest('#dock-left,#dock-right,#sheet,.lz-side,.tp-side');
      const col = (dir === 'abajo' || dir === 'arriba') && !!((this.panelFijo && this.foco.limite) || colCont);
      if (!(col ? this.foco.fila(dir, colCont) || (!this.panelFijo && this.foco.mover(dir)) : this.foco.mover(dir))) {
        // en un panel lateral: empujar hacia la vista vuelve a la vista (como salir de una columna en el sistema)
        if (!rep && this.panelFijo && !this._modal && dir === this.panelFijo._haciaVista) return this.salirPanel();
        if (!rep && this.panelFijo && (dir === 'abajo' || dir === 'arriba')) { this.foco.desplazar(0, dir === 'abajo' ? 120 : -120); if (!(col ? this.foco.fila(dir) : this.foco.mover(dir))) mando.vibrar(0.08, 0.15, 30); }
        else if (!rep) this.foco.revisar();
      }
      return;
    }
    if (pal) return;   // en los otros modos la palanca no salta: mueve
    if (this.capas.l1 && !rep) { this.capas.l1.combo = true; return this.entrarPanel(dir); }   // L1 + cruceta: ir al panel de ese lado
    if (m === 'cursor') {
      const w = this.app.worldEd;
      if (w?.modal && !rep) { const k = { izq: 'x', arriba: 'y', der: 'z' }[dir]; if (k) { this.tecla(k); this.toast('Eje ' + k.toUpperCase()); } return; }   // fijar eje
      const z = this.zonaPuntero();
      if ((z.tipo === 'panel' || z.tipo === 'barra') && z.cont && !rep) return this.entrarPanelAqui(z);
      if (z.tipo === 'uv' && this.dpadUV(dir)) return;
      if (z.tipo === 'textura' && this.dpadTextura(dir)) return;
      const k = 4; this.puntero.mover(dir === 'izq' ? -k : dir === 'der' ? k : 0, dir === 'arriba' ? -k : dir === 'abajo' ? k : 0); return;
    }
    if (m === 'lienzo') {
      const L = this.app.lienzo2d;
      if (L.modo === 'fuente' || this.capas.r1) { if (this.capas.r1) this.capas.r1.combo = true; return L.padNav(dir, rep); }   // R1 + cruceta: tamaño (↑↓) y zoom (←→); en Fuente la cruceta elige la letra
      if (!rep) this.entrarPanel(dir);   // Dibujo: la cruceta lleva a las barras, igual que en la Vista (← herramientas, → opciones, ↑ barra de arriba)
      return;
    }
    // Vista
    if (this.ws === 'animacion' && this.app.animEd?.isOpen && this.app.animEd.g) {
      const A = this.app.animEd;
      if (dir === 'izq' || dir === 'der') { A.playing = false; A.irA(A.t + (dir === 'der' ? 1 : -1) / A.fps); }
      else if (dir === 'arriba' && !rep) A.act(() => A.insertarClave());
      else if (dir === 'abajo' && !rep) { A.playing = !A.playing; if (A.playing && A.t >= A.dur - 1e-6) A.t = 0; A.render(); }
      return;
    }
    if (!rep) this.entrarPanel(dir);   // la cruceta lleva a los paneles: → inspector, ← jerarquía, ↑ herramientas, ↓ espacios
  }

  // ------------------------------------------------------------ paneles laterales con la cruceta
  /** el panel que está hacia ese lado de la vista 3D (si es un panel lateral cerrado, lo abre) */
  /** el rectángulo de la vista principal (la 3D, o el lienzo del Lienzo 2D): los paneles se buscan alrededor de él */
  rectVista() {
    const L = this.app.lienzo2d;
    if (L?.isOpen && L.view?.offsetWidth) return L.view.getBoundingClientRect();
    for (const e of [document.getElementById('viewport'), this.app.engine.renderer.domElement]) { if (e?.offsetWidth > 40) return e.getBoundingClientRect(); }
    return { left: 0, top: 0, right: innerWidth, bottom: innerHeight, width: innerWidth, height: innerHeight };
  }
  zonaEnDireccion(dir) {
    const V = this.rectVista();
    const SEL = ZONAS;
    const lim = this.foco.limite; this.foco.limite = null;
    const C = this.foco.candidatos().filter(c => !c.porScroll); this.foco.limite = lim;
    let mejor = null, md = Infinity;
    for (const s of SEL) {
      const el = document.querySelector(s); if (!el || !C.some(c => el.contains(c.e))) continue;
      const r = el.getBoundingClientRect(), cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      const ok = dir === 'der' ? r.left >= V.left + V.width * 0.5 && r.height > 60 : dir === 'izq' ? r.right <= V.left + V.width * 0.5 && r.height > 60 : dir === 'arriba' ? r.bottom <= V.top + V.height * 0.5 && r.width > r.height : r.top >= V.top + V.height * 0.5 && r.width > r.height;
      if (!ok) continue;
      const d = dir === 'der' ? r.left - V.left : dir === 'izq' ? V.right - r.right : dir === 'arriba' ? V.bottom - r.bottom : r.top - V.top;
      if (d < md) { md = d; mejor = el; }
      void cx; void cy;
    }
    return mejor;
  }
  entrarPanel(dir) {
    const ui = this.app.ui;
    let z = null;
    if ((dir === 'der' || dir === 'izq') && ui.toggleDock && !this.app.uiEd?.active && !this.app.lienzo2d?.isOpen) {   // en el Lienzo 2D los lados son sus herramientas y opciones   // los lados son el inspector y la jerarquía (se abren si están cerrados)
      const lado = dir === 'der' ? 'right' : 'left', d = document.getElementById('dock-' + lado);
      if (d && !(this.app.worldEd?.active && lado === 'left' && getComputedStyle(d).display === 'none')) {   // en el editor de malla el panel derecho es «Editor de malla»: se abre si estaba cerrado
        let abierto = false;
        if (!ui.dockOpen?.(lado)) { ui.toggleDock(lado, true); if (dir === 'izq') ui.renderHierarchy?.(); else ui.renderInspector?.(); abierto = true; }
        if (this.foco.ordenados(d).some(c => !c.porScroll)) z = d;
        else if ((abierto || getComputedStyle(d).transform !== 'none') && !this._esperaPanel) {   // el panel todavía entra deslizándose (celular vertical)
          this._esperaPanel = true; this.ponerModo('interfaz'); this.panelFijo = d; this.foco.limite = d;
          setTimeout(() => { this._esperaPanel = false; if (this.panelFijo === d) this.entrarPanel(dir); }, 320);
          return;
        }
      }
    }
    if (!z) z = this.zonaEnDireccion(dir);
    if (!z && this.app.lienzo2d?.isOpen && (dir === 'der' || dir === 'izq')) {   // celular vertical: las opciones quedan abajo y las herramientas arriba
      const q = document.querySelector(dir === 'der' ? '#lienzo2d .lz-side' : '#lienzo2d .lz-tools'); if (q?.offsetWidth && this.foco.ordenados(q).length) z = q;
    }
    if (!z) { this.toast('No hay un panel hacia ese lado'); mando.vibrar(0.1, 0.2, 40); return; }
    z._haciaVista = { der: 'izq', izq: 'der', arriba: 'abajo', abajo: 'arriba' }[dir];
    if (z.matches('.lz-tools,.lz-side,.lz-bar')) { const V = this.rectVista(), r = z.getBoundingClientRect(); z._haciaVista = r.left >= V.right - 2 ? 'izq' : r.right <= V.left + 2 ? 'der' : r.top >= V.bottom - 2 ? 'arriba' : 'abajo'; }
    this.panelFijo = z; this.foco.limite = z;
    if (this.modo !== 'interfaz') this.ponerModo('interfaz');
    this.panelFijo = z; this.foco.limite = z;
    const rec = this._zonaRec?.get(z), T = this.foco.ordenados(z), L = T.filter(c => !c.porScroll);
    const sel = z.querySelector('.hrow.sel');
    // lo último que se usó en ese panel; si el panel se rehízo (otro objeto), el control en el mismo lugar
    const vivo = rec && T.some(c => c.e === rec.e) ? rec.e : rec && rec.i >= 0 && T.length === rec.n ? T[rec.i]?.e : null;
    let e = (dir !== 'izq' && vivo) || (sel && L.some(c => c.e === sel) && sel) || vivo || L[0]?.e;
    if (z.id === 'tpaint' && !vivo) e = z.querySelector('.tp-tool.on') || e;   // editor de texturas: se entra en la herramienta elegida
    if (e) this.foco.poner(e);
    this.toast('🎮 ' + (this.nombreZona(z.id ? '#' + z.id : ZONAS.find(q => z.matches(q)), z) || 'Panel') + ' · ' + mando.etiqueta('este') + ' vuelve');
    this._capaT = 0; this.visuales();
  }
  /** desde el puntero: la cruceta sobre un panel entra a ese panel, en el control que está debajo */
  entrarPanelAqui(z) {
    const bajo = this.puntero.debajo(), L = this.foco.ordenados(z.cont).filter(c => !c.porScroll);
    const e = L.find(c => c.e === bajo || c.e.contains(bajo))?.e || L.sort((a, b) => Math.hypot((a.r.left + a.r.right) / 2 - this.puntero.x, (a.r.top + a.r.bottom) / 2 - this.puntero.y) - Math.hypot((b.r.left + b.r.right) / 2 - this.puntero.x, (b.r.top + b.r.bottom) / 2 - this.puntero.y))[0]?.e;
    const V = this.rectVista(), r = z.cont.getBoundingClientRect();
    z.cont._haciaVista = r.left > V.left + V.width / 2 && r.height > 60 ? 'izq' : r.right < V.left + V.width / 2 && r.height > 60 ? 'der' : r.top > V.top + V.height / 2 ? 'arriba' : 'abajo';
    this.ponerModo('interfaz'); this.panelFijo = z.cont; this.foco.limite = z.cont;
    if (e) this.foco.poner(e);
    this.previo = 'cursor';
    this._capaT = 0; this.visuales();
  }
  salirPanel() {
    const z = this.panelFijo; if (z && this.foco.actual) { const L = this.foco.ordenados(z); (this._zonaRec ||= new Map()).set(z, { e: this.foco.actual, i: L.findIndex(c => c.e === this.foco.actual), n: L.length }); }
    this.ponerModo(this.previo && this.previo !== 'interfaz' ? this.previo : 'vista');
  }
  /** abre una hoja (Crear objeto…) y pone el foco adentro, en su primer control: así ✕ elige de inmediato */
  abrirHoja(k) {
    this.app.ui.open(k); this.ponerModo('interfaz');
    requestAnimationFrame(() => this.act(() => {
      const sh = document.getElementById('sheet'); if (!sh || sh.classList.contains('hidden') || !sh.offsetWidth) return;
      this._capaT = 0; this.panelFijo = sh; this.foco.limite = sh; sh._haciaVista = null;
      const L = this.foco.ordenados(sh).filter(c => !c.porScroll && !c.e.matches('input[type=search],input[type=text]'));
      if (L.length) this.foco.poner(L[0].e);
      this.visuales();
    }));
  }

  // ------------------------------------------------------------ L3: volver al inicio
  /** el estado de inicio del espacio: la mira al centro si hay vista 3D (o Dibujo en el Lienzo 2D); si no, el puntero */
  modoInicio() {
    const v = document.getElementById('viewport');
    if (this.app.lienzo2d?.isOpen) return 'vista';
    return v && v.offsetWidth > 40 && v.offsetHeight > 40 && !this.app.uiEd?.active ? 'vista' : DEF_MODO[this.ws] === 'cursor' ? 'cursor' : 'vista';
  }
  /** L3 desde Puntero, Paneles, menú rápido o un menú abierto: cierra todo, suelta lo que se mantenía y vuelve a la mira */
  inicio() {
    this.cancelarCable();
    if (this.rueda.abierta) this.rueda.cerrar();
    try { if (document.activeElement?.matches?.('input,textarea,select')) document.activeElement.blur(); } catch { /* */ }
    for (let k = 0; k < 4; k++) { this._capaT = 0; if (!this.foco.esCapaModal()) break; this._modal = true; this.volver(); }
    if (this.app.ui.stack?.length && this.ws !== 'mapas') { try { this.app.ui.close(); } catch { /* */ } }   // una hoja abierta (Crear objeto, Ajustes…) también se cierra
    this.puntero.soltarTodo(); if (this._manip) this.finManipular();
    this.soltarCapas(); this._repL2R2 = null;
    const m = this.modoInicio();
    this.ponerModo(m); this.porEspacio[this.ws] = m;
    this._capaT = 0; this.visuales();
    mando.vibrar(0.12, 0.25, 40);
    this.toast(m === 'vista' ? (this.app.lienzo2d?.isOpen ? '🎨 Dibujo' : '⌖ Vista · mira al centro') : '➚ Puntero');
  }

  // ------------------------------------------------------------ L1 tocado: pestañas del editor
  /** las pestañas del editor que se ve ahora (Malla/Esculpir/Pintar/Arquitectura, Render, Animación, Pintura) */
  pestanas() {
    const vis = (e) => e && e.offsetWidth > 0 && e.offsetHeight > 0 && !e.closest('.hidden');
    const esTab = /^(⛰|🎨|◇|🏛)/u;   // las pestañas del editor de mundo también están en su barra de arriba
    const G = [['.wtabs', '.wt'], ['#wbar', '.wb', (b) => esTab.test(b.title || '')], ['.rd-tabs', '.rd-tab'], ['#animed .ae-seg', 'button'], ['.tp-tabs', 'button']];
    for (const [g, it, f] of G) {
      const cont = [...document.querySelectorAll(g)].find(vis); if (!cont) continue;
      const L = [...cont.querySelectorAll(it)].filter(b => vis(b) && !b.disabled && (!f || f(b))); if (L.length < 2) continue;
      return { L, i: L.findIndex(b => b.matches('.on,.sel,[aria-selected="true"]')) };
    }
    return null;
  }
  siguientePestana(d = 1, avisar = false) {
    const P = this.pestanas();
    if (!P) { if (avisar) this.toast('Aquí no hay pestañas'); return false; }
    const b = P.L[((P.i < 0 ? -d : P.i) + d + P.L.length) % P.L.length];
    b.click(); this.toast('▸ ' + (b.title || b.textContent).trim().slice(0, 28));
    this._capaT = 0; this.visuales(); return true;
  }

  // ------------------------------------------------------------ cables con el mando (editor de nodos del material)
  /** R1 mantenido sobre un bloque: sale un cable desde su salida; la cruceta o la palanca eligen la entrada; soltar R1 conecta, ○ cancela */
  empezarCable(fuente) {
    const ne = this.app.nodeEd; if (!ne?.isOpen || !ne.g) return false;
    const el = fuente === 'foco' ? this.foco.actual : this.puntero.debajo();
    const nodo = el?.closest?.('#nodeed .ne-node'); if (!nodo) return false;
    const sock = el.closest('.ne-sock');
    let from = null;
    if (sock?.dataset.io === 'in') {   // una entrada ya conectada: el cable se suelta de ahí y se vuelve a llevar
      const l = ne.g.links.find(q => q.t[0] === sock.dataset.node && q.t[1] === sock.dataset.name);
      if (l) { ne.g.links = ne.g.links.filter(q => q !== l); ne.render(); ne.schedule(); from = l.f; }
    }
    if (!from) {
      const outs = sock?.dataset.io === 'out' ? [sock] : [...nodo.querySelectorAll('.ne-sock[data-io="out"]')];
      if (!outs.length) { this.toast('Este bloque es el final: no tiene salida'); mando.vibrar(0.1, 0.2, 40); return true; }
      from = [outs[0].dataset.node, outs[0].dataset.name];
    }
    this._cable = { from, fuente, destino: null };
    this._cable.destino = this.destinoCable(null);
    this.dibujarCable(); mando.vibrar(0.1, 0.2, 30);
    const nom = ne.g.nodes.find(q => q.id === from[0]);
    this.toast('🔌 Cable desde ' + (nom ? (nom.label || nom.type) : 'el bloque') + ' · ' + from[1]);
    return true;
  }
  socketsCable() {
    const ne = this.app.nodeEd, C = this._cable; if (!ne?.nodeEls || !C) return [];
    const out = [], shader = ne.tipoSalida(C.from) === 's';   // el cable verde (shader) solo entra en entradas verdes
    for (const [id, el] of ne.nodeEls) { if (id === C.from[0]) continue; for (const s of el.querySelectorAll('.ne-sock[data-io="in"]')) { if ((ne.tipoEntrada([id, s.dataset.name]) === 's') !== shader) continue; const r = s.getBoundingClientRect(); if (r.width) out.push({ s, k: [id, s.dataset.name], x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }); } }
    return out;
  }
  elSocket(k) { return k && this.app.nodeEd?.nodeEls?.get(k[0])?.querySelector(`.ne-sock[data-io="in"][data-name="${CSS.escape(k[1])}"]`) || null; }
  /** el primer destino: la entrada más cercana a la derecha de la salida (mejor si es del mismo tipo); dir = mover desde el actual */
  destinoCable(dir) {
    const ne = this.app.nodeEd, C = this._cable, S = this.socketsCable(); if (!S.length) return null;
    const src = ne.nodeEls.get(C.from[0])?.querySelector(`.ne-sock[data-io="out"][data-name="${CSS.escape(C.from[1])}"]`);
    if (!dir) {
      const r = src?.getBoundingClientRect(), sx = r ? (r.left + r.right) / 2 : 0, sy = r ? (r.top + r.bottom) / 2 : 0, col = src?.style.background;
      let best = null, bs = Infinity;
      for (const c of S) { const d = Math.hypot(c.x - sx, c.y - sy) * (c.x > sx ? 1 : 3) * (c.s.style.background === col ? 0.7 : 1) * (ne.g.links.some(l => l.t[0] === c.k[0] && l.t[1] === c.k[1]) ? 1.4 : 1); if (d < bs) { bs = d; best = c; } }
      return best?.k || null;
    }
    const cur = this.elSocket(C.destino); if (!cur) return this.destinoCable(null);
    const r0 = cur.getBoundingClientRect(), x0 = (r0.left + r0.right) / 2, y0 = (r0.top + r0.bottom) / 2;
    let best = null, bs = Infinity;
    for (const c of S) {
      const dx = c.x - x0, dy = c.y - y0, prim = dir === 'der' ? dx : dir === 'izq' ? -dx : dir === 'abajo' ? dy : -dy, orto = dir === 'der' || dir === 'izq' ? Math.abs(dy) : Math.abs(dx);
      if (prim < 3) continue;
      const sc = prim + orto * 2.2; if (sc < bs) { bs = sc; best = c; }
    }
    return best?.k || null;
  }
  moverCable(dir) {
    const k = this.destinoCable(dir);
    if (!k) { mando.vibrar(0.08, 0.15, 30); return; }
    this._cable.destino = k; this.dibujarCable();
  }
  dibujarCable() {
    const ne = this.app.nodeEd, C = this._cable; if (!ne || !C) return;
    document.querySelectorAll('.ne-sock.pad-destino').forEach(e => e.classList.remove('pad-destino'));
    const a = ne.sockPos(C.from[0], 'out', C.from[1]), el = this.elSocket(C.destino);
    if (!a) return this.cancelarCable();
    if (el) {
      el.classList.add('pad-destino');
      try { el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* */ }
      const r = el.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
      ne.drawLinks([a, ne.toWorld(x, y)]);
      if (C.fuente === 'puntero') this.puntero.irA(x, y); else this.foco.poner(el, { scroll: false });
    } else ne.drawLinks();
  }
  soltarCable() {
    const ne = this.app.nodeEd, C = this._cable; this._cable = null;
    document.querySelectorAll('.ne-sock.pad-destino').forEach(e => e.classList.remove('pad-destino'));
    if (!ne || !C) return;
    if (!C.destino) { ne.drawLinks(); return this.toast('Sin entrada: no se conectó'); }
    const antes = ne.g.links.length;
    ne.link(C.from, C.destino);
    const ok = ne.g.links.some(l => l.f[0] === C.from[0] && l.f[1] === C.from[1] && l.t[0] === C.destino[0] && l.t[1] === C.destino[1]);
    if (ok) { mando.vibrar(0.2, 0.4, 50); this.toast('✓ Conectado a ' + C.destino[1]); this.app.changed?.(); }
    void antes;
    const el = this.elSocket(C.destino); if (el && C.fuente === 'foco' && this.modoEf() === 'interfaz') this.foco.poner(el, { scroll: false });
  }
  cancelarCable() {
    if (!this._cable) return;
    this._cable = null;
    document.querySelectorAll('.ne-sock.pad-destino').forEach(e => e.classList.remove('pad-destino'));
    this.app.nodeEd?.drawLinks?.();
  }
  botonCable(n) {
    if (n === 'este' || n === 'l3') { this.cancelarCable(); this.toast('Cable cancelado'); return; }
    if (n === 'sur') { /* ✕ mientras se mantiene R1: no hace nada (se conecta al soltar R1) */ }
  }

  /** UV: la cruceta mueve lo elegido (con R1: ←→ gira, ↑↓ escala) */
  dpadUV(dir) {
    const uv = this.app.worldEd?.uv; if (!uv?.sel?.size) return false;
    if (this.capas.r1) { if (dir === 'izq' || dir === 'der') uv.transform('rot', (dir === 'der' ? -1 : 1) * Math.PI / 12); else uv.transform('scale', dir === 'arriba' ? 1.1 : 1 / 1.1); return true; }
    const k = 1 / 128, du = dir === 'izq' ? -k : dir === 'der' ? k : 0, dv = dir === 'arriba' ? k : dir === 'abajo' ? -k : 0;
    for (const p of uv.selPoints()) { p[0] += du; p[1] += dv; }
    uv.commit(); return true;
  }
  /** Textura: ↑↓ tamaño del pincel, ←→ herramienta */
  dpadTextura(dir) {
    const tp = this.app.worldEd?.tp; if (!tp) return false;
    if (dir === 'arriba' || dir === 'abajo') {
      tp.opt.size = clamp(Math.round(tp.opt.size * (dir === 'arriba' ? 1.18 : 0.85) + (dir === 'arriba' ? 1 : -1)), 1, 300);
      if (tp.sizeIn) { tp.sizeIn.value = tp.opt.size; tp.sizeOut.textContent = tp.opt.size + ' px'; }
      tp.saveOpt?.(); tp.draw?.(); this.toast('Pincel ' + tp.opt.size + ' px'); return true;
    }
    const T = [['pincel', '🖌 Pincel'], ['borrar', '⌫ Borrador'], ['difuminar', '💧 Difuminar'], ['rellenar', '🪣 Rellenar'], ['gotero', '💉 Gotero'], ['mano', '✋ Mover la vista']];
    const i = T.findIndex(t => t[0] === tp.tool), k = T[(i + (dir === 'der' ? 1 : -1) + T.length) % T.length];
    tp.setTool(k[0]); this.toast(k[1]); return true;
  }
  /** cartelito junto al control elegido: qué hace ✕ y si la cruceta cambia el valor */
  tipFoco(e) {
    if (!e || !this.activo) return null;
    const t = e.tagName, ty = e.type, nom = etiquetaDe(e), N = (x) => nom ? nom + ': ' + x.toLowerCase() : x;
    if (this._cable) return [['r1', 'Soltar: conectar aquí'], ['este', 'Cancelar']];
    if (e.classList.contains('ne-sock')) return e.dataset.io === 'out' ? [['r1', 'Mantener: cable desde ' + e.dataset.name]] : [['r1', 'Mantener: mover el cable']];
    if (e.classList.contains('gb-head')) return [['sur', 'Abrir o cerrar']];
    if (e.classList.contains('pc-sw')) return [['sur', 'Usar este color']];
    const dv = this.foco.enBarra(e) ? 'dpadv' : 'dpadh', otro = [['l2', 'r2'], 'Control al lado'];
    if (t === 'SELECT') return [['sur', N('Elegir')], [dv, 'Cambiar'], ...(dv === 'dpadh' ? [otro] : [])];
    if (t === 'INPUT' && ty === 'range') return [[dv, N('Ajustar') + ' (' + (+e.value).toFixed(+e.step >= 1 ? 0 : 2) + ')'], ...(dv === 'dpadh' ? [otro] : [])];
    if (t === 'INPUT' && ty === 'number') return [[dv, N('Ajustar')], ['sur', 'Escribir'], ...(dv === 'dpadh' ? [otro] : [])];
    if (t === 'INPUT' && ty === 'color') return [['sur', N('Elegir color')]];
    if (t === 'INPUT' && (ty === 'checkbox' || ty === 'radio')) return [['sur', e.checked ? 'Quitar' : 'Marcar']];
    if (t === 'INPUT' || t === 'TEXTAREA') return [['sur', 'Escribir']];
    if (t === 'CANVAS') return [['sur', 'Usar con puntero']];
    if (e.classList.contains('hrow')) return [['sur', 'Elegir']];
    if (e.classList.contains('h-tri')) return [['sur', 'Abrir o cerrar']];
    if (e.closest?.('#nodeed .ne-node')) return [['sur', 'Tocar'], ['r1', 'Mantener: cable']];
    return [['sur', 'Tocar']];
  }
  deshacer() { if (this.ws === 'escena' && !this.app.worldEd?.active && !this.app.lienzo2d?.isOpen) this.app.undo(); else this.tecla('z', { ctrlKey: true }); this.toast('↶ Deshacer'); }
  rehacer() { if (this.ws === 'escena' && !this.app.worldEd?.active && !this.app.lienzo2d?.isOpen) this.app.redo(); else this.tecla('y', { ctrlKey: true }); this.toast('↷ Rehacer'); }

  /** △ mantenido + L1/R1 cambia de espacio; + cruceta cambia la vista de la cámara */
  comboTriangulo(n) {
    if (n === 'l1' || n === 'r1') return this.espacio(n === 'r1' ? 1 : -1);
    const V = this.app.view; if (!V?.snapTo) return;
    if (n === 'arriba') { V.snapTo('y'); this.toast('Vista desde arriba'); }
    else if (n === 'izq') { V.snapTo('z'); this.toast('Vista de frente'); }
    else if (n === 'der') { V.snapTo('x'); this.toast('Vista de lado'); }
    else if (n === 'abajo') { V.setOrtho(!V.ortho); this.toast(V.ortho ? 'Ortográfica' : 'Perspectiva'); }
    this.app.engine.invalidate();
  }

  downVista(n) {
    const app = this.app, ed = app.editor, w = app.worldEd, malla = w?.active && w.tab === 'malla' && w.meshG;
    if (n === 'l1') { this.capas.l1 = { t: performance.now(), combo: false }; return; }
    if (n === 'r1') {
      this.capas.r1 = { t: performance.now(), combo: false };
      if (!malla) { if (app.history?._t) app.history.capture();   // el 'antes' queda guardado: deshacer vuelve justo ahí
        if (ed.gizmo.object) this._manip = { g: ed.gizmo.object }; else this.toast('Primero elige un objeto con ' + mando.etiqueta('sur')); }
      return;
    }
    // L1 mantenido: comandos
    if (this.capas.l1) {
      this.capas.l1.combo = true;
      if (malla) { const op = { sur: 'todo', este: 'nada', oeste: 'invertir', norte: 'conectado' }[n]; if (op) { w.meshOp(op); this.toast({ todo: '◫ Todo', nada: '▢ Nada', invertir: '⇄ Invertir', conectado: '⛓ Conectado' }[op]); } return; }
      if (app.traza?.on && (n === 'sur' || n === 'este')) { if (n === 'este') app.traza.quitar(); return; }
      if (n === 'sur' && app.selected) { app.duplicate(app.selected); this.toast('⧉ Duplicado'); }
      else if (n === 'este' && app.selected) { app.ui.tool('del'); }
      else if (n === 'oeste') app.ui.tool('snap');
      else if (n === 'norte') this.abrirHoja('create');
      return;
    }
    // R1 mantenido en Malla: mover / girar / escalar / extruir con el puntero (la cruceta fija el eje)
    if (this.capas.r1 && malla) {
      this.capas.r1.combo = true;
      const k = { sur: 'g', oeste: 'r', norte: 's', este: 'e' }[n]; if (k) this.modalMalla(k);
      return;
    }
    if (n === 'sur') { const c = this.centroVista(); ed.pick(c.x, c.y); this.app.engine.invalidate(); return; }
    if (n === 'este') {
      if (w?.modal) return w.cancelModal();
      if (app.ui.placing) return app.ui.cancelPlace();
      if (app.traza?.on) return app.traza.salir();
      if (app.selected && !malla) app.select(null);
      else if (malla) w.meshOp('nada');
      return;
    }
    if (n === 'oeste' && malla) { const M = ['vertice', 'arista', 'cara'], k = M[(M.indexOf(w.M.mode) + 1) % 3]; w.setMeshMode(k); this.toast({ vertice: '• Vértices', arista: '╱ Aristas', cara: '■ Caras' }[k]); return; }
    if (n === 'oeste' && app.traza?.on) return app.traza.siguiente(1);
    if (n === 'oeste') { const sig = { translate: 'rotate', rotate: 'scale', scale: 'translate' }[ed.mode] || 'translate'; app.ui.tool(sig); this.toast({ translate: '✥ Mover', rotate: '⟳ Girar', scale: '⤢ Escalar' }[sig]); return; }
    if (n === 'l3') { this.turbo = !this.turbo; this.toast(this.turbo ? '⏩ Cámara rápida' : 'Cámara normal'); return; }
    if (n === 'r3') { const g = app.objects.get(app.selected); if (g) ed.focus(g); else { ed.orbit.target.set(0, 0, 0); ed.orbit.update(); } return; }
  }
  downPaneles(n) {
    if (n === 'sur') {
      this.foco.revisar();
      // en «Crear objeto»: al crear, la hoja se cierra y se vuelve a la mira con el objeto nuevo elegido (listo para moverlo con R1)
      const ui = this.app.ui, crear = ui.stack?.at?.(-1) === 'create' && this.foco.actual?.closest('#sheet'), antes = this.app.objects.size;
      this.foco.activar();
      if (crear) setTimeout(() => this.act(() => { if (this.app.objects.size > antes && ui.stack?.at?.(-1) === 'create') { ui.close(); this.panelFijo = null; this.foco.limite = null; this.ponerModo(this.modoInicio()); this.toast('▣ Creado · R1: moverlo'); } }), 250);
      return;
    }
    if (n === 'este') { this.volver(); return; }
    if (n === 'oeste') { if (this.foco.actual && !this._modal) this.ponerModo('cursor'); return; }
    if (n === 'l2' || n === 'r2') { this.foco.revisar(); if (!this.foco.siguiente(n === 'r2' ? 1 : -1, this.zonaFoco().cont)) mando.vibrar(0.1, 0.2, 30); this._repL2R2 = { n, t: performance.now() + 380 }; return; }
    if (n === 'r1' && !this._modal && this.empezarCable('foco')) return;   // en los nodos: R1 mantenido sobre un bloque = cable
    if ((n === 'l1' || n === 'r1') && !this._modal) return this.zona(n === 'r1' ? 1 : -1);
  }
  downPuntero(n) {
    if (n === 'sur') { this.puntero.presionar(0, 0.5); return; }
    if (n === 'este') { if (this._modal) { this._oCerro = true; this.volver(); return; } this.puntero.presionar(2); return; }
    if (n === 'oeste') { this.puntero.presionar(1); return; }
    if (n === 'r1' && this.empezarCable('puntero')) return;   // en los nodos: R1 sobre un bloque tira un cable
    if (n === 'r1') { this.capas.r1 = { t: performance.now() }; modsPad.shift = true; return; }   // Mayús: sumar a la selección
    if (n === 'l1') { this.capas.l1 = { t: performance.now(), x: this.puntero.x, y: this.puntero.y }; this.lentoL1 = true; return; }   // preciso mientras se mantiene; tocado = pestaña siguiente
    const z = this.zonaPuntero();
    if (n === 'r3') { if (z.v) z.v.fit(); else if (z.tipo === 'vista3d') this.downVista('r3'); return; }
    if ((n === 'l2' || n === 'r2') && (z.tipo === 'panel' || z.tipo === 'barra' || z.tipo === 'otro')) { this.saltarControl(n === 'r2' ? 1 : -1, z); this._repL2R2 = { n, t: performance.now() + 380 }; }
  }
  /** en Puntero sobre un panel: L2/R2 llevan el puntero al control anterior/siguiente de ese panel */
  saltarControl(d, z = this.zonaPuntero()) {
    const cont = z.cont || this.foco.capa(), L = this.foco.ordenados(cont).filter(c => !c.porScroll);
    if (!L.length) return;
    const x = this.puntero.x, y = this.puntero.y;
    let i = L.findIndex(c => x >= c.r.left && x <= c.r.right && y >= c.r.top && y <= c.r.bottom);
    if (i < 0) { let best = Infinity; L.forEach((c, k) => { const dd = Math.hypot((c.r.left + c.r.right) / 2 - x, (c.r.top + c.r.bottom) / 2 - y); if (dd < best) { best = dd; i = k; } }); i += d > 0 ? -1 : 1; }
    const k = clamp(i + d, 0, L.length - 1), c = L[k];
    this.puntero.irA(...puntoVisible(c.e));
  }

  /** ○ en Paneles: cierra lo que esté abierto; si no hay nada, vuelve al modo anterior */
  volver() {
    const capa = this.foco.capa(), ui = this.app.ui;
    if (document.activeElement?.matches?.('input,textarea,select')) { document.activeElement.blur(); return; }
    if (this._modal) {
      if (capa.id === 'menu-drop') return ui.closeMenu();
      if (capa.id === 'pad-opciones' || capa.id === 'pad-ayuda') return capa.remove();
      if (capa.id === 'hub') { if (this.app.projectId) this.app.hub.hide(); return; }
      if (capa.id === 'console') return this.app.console.toggle(false);
      if (capa.id === 'monitor') return this.app.ui.status?.monitor?.toggle();
      if (capa.classList.contains('ae-pop')) return this.app.animEd?.cerrarPop();
      const cerrar = capa.querySelector('.closebox,.mn-x,.po-x,.dt-x') || [...capa.querySelectorAll('button')].find(b => /^(✕|×|Cancelar|Cerrar|No|Volver)/i.test(b.textContent.trim()));
      if (cerrar) { cerrar.click(); return; }
      if (capa.classList.contains('nx-dialogo')) { capa.remove(); return; }
      return;
    }
    if (ui.stack?.length && !document.getElementById('sheet')?.classList.contains('hidden') && this.foco.actual?.closest('#sheet')) { if (ui.stack.length > 1) ui.back(); else ui.close(); return; }
    if (this.panelFijo) return this.salirPanel();
    this.ponerModo(this.previo && this.previo !== 'interfaz' ? this.previo : 'vista');
  }
  espacio(d) {
    const ws = this.app.ui.ws; if (!ws) return;
    const lista = prefs.wsOrder.filter(k => WS_ALL.includes(k) && k !== 'jugar' && !prefs.wsHidden.includes(k));
    const i = lista.indexOf(ws.cur), k = lista[(i + d + lista.length) % lista.length];
    if (this.modo === 'interfaz') { this._mantener = this.modo; setTimeout(() => { this._mantener = null; }, 1500); }
    ws.go(k);
  }
  zona(d) {
    const lim = this.foco.limite; this.foco.limite = null;
    const C = this.foco.candidatos().filter(c => !c.porScroll);
    const zonas = ZONAS.map(s => document.querySelector(s)).filter(z => z && C.some(c => z.contains(c.e)));
    if (!zonas.length) { this.foco.limite = lim; return; }
    const act = zonas.findIndex(z => this.foco.actual && z.contains(this.foco.actual));
    const zz = zonas[(act + d + zonas.length) % zonas.length];
    const recordado = this._zonaRec?.get(zz);
    const e = recordado && C.some(c => c.e === recordado) ? recordado : C.filter(c => zz.contains(c.e)).sort((a, b) => (a.r.top - b.r.top) * 2 + (a.r.left - b.r.left))[0]?.e;
    if (this.foco.actual) { (this._zonaRec ||= new Map()).set(zonas[act], this.foco.actual); }
    if (lim || this.panelFijo) { const V = this.rectVista(), r = zz.getBoundingClientRect(); zz._haciaVista = r.left > V.left + V.width / 2 && r.height > 60 ? 'izq' : r.right < V.left + V.width / 2 && r.height > 60 ? 'der' : r.top > V.top + V.height / 2 ? 'arriba' : 'abajo'; this.panelFijo = zz; this.foco.limite = zz; }
    else this.foco.limite = lim;
    if (e) this.foco.poner(e);
  }
  canvasTocado(cv, x, y) {
    if (cv === this.app.engine.renderer.domElement) { this.ponerModo(this.app.lienzo2d?.isOpen ? 'vista' : DEF_MODO[this.ws] === 'cursor' ? 'cursor' : 'vista'); return; }
    if (cv.classList.contains('lz-cv') || cv.classList.contains('lz-grid')) { this.ponerModo('vista'); return; }
    this.puntero.colocar(x, y); this.ponerModo('cursor');
  }
  /** tecla sintética (para las mismas acciones que el teclado) */
  tecla(key, mods = {}) {
    const code = key.length === 1 ? (/[a-z]/i.test(key) ? 'Key' + key.toUpperCase() : /\d/.test(key) ? 'Digit' + key : key) : key;
    const t = document.activeElement && document.activeElement !== document.body && !document.activeElement.matches('input,textarea') ? document.activeElement : document.body;
    t.dispatchEvent(new KeyboardEvent('keydown', { key: mods.shiftKey && key.length === 1 ? key.toUpperCase() : key, code, bubbles: true, cancelable: true, ...mods }));
    t.dispatchEvent(new KeyboardEvent('keyup', { key, code, bubbles: true, cancelable: true, ...mods }));
  }

  // ------------------------------------------------------------ cada cuadro
  tick(dt) {
    if (!mando.conectado) return;
    if (this.app.playing) { if (this._vis) { this._vis = false; this.foco.mostrar(false); this.puntero.mostrar(false); this.mira.classList.add('hidden'); this.soltarCapas(); } return; }
    if (!mando.activo) { if (this._vis) { this._vis = false; this.visuales(); } return; }
    this._vis = true;
    if (this._ws !== this.ws) this.cambioEspacio();
    const m = this.modoEf(), now = performance.now();
    if (m !== this._m) { this._m = m; this.visuales(); }
    const eng = this.app.engine;
    // △ mantenido y palanca: la rueda se abre y se elige al soltar
    if (this.capas.norte && !this.capas.norte.combo && m !== 'rueda' && Math.hypot(mando.lx, mando.ly) > 0.6) { this.capas.norte.combo = true; this.abrirRueda(); this.capas.norte.rueda = true; return; }
    if (m === 'rueda') { this.rueda.apuntar(mando.lx, mando.ly); return; }
    if (this._cable) { if (!mando.b.r1) this.soltarCable(); return; }   // si R1 se soltó sin que llegara el evento, conecta igual
    // L2/R2 mantenidos: repetir el salto entre controles
    const R = this._repL2R2;
    if (R && mando.b[R.n] && now >= R.t && (m === 'interfaz' || m === 'cursor')) { R.t = now + 140; if (m === 'interfaz') this.foco.siguiente(R.n === 'r2' ? 1 : -1, this.zonaFoco().cont); else { const z = this.zonaPuntero(); if (z.tipo === 'panel' || z.tipo === 'barra' || z.tipo === 'otro') this.saltarControl(R.n === 'r2' ? 1 : -1, z); } }
    if (R && !mando.b[R.n]) this._repL2R2 = null;
    if (m === 'interfaz') {
      // el panel donde estaba encerrado el foco se cerró (se eligió algo en Crear, se cerró un panel): vuelta al modo de antes
      const z = this.panelFijo;
      if (z && !this._esperaPanel && !this._modal && (!z.isConnected || !z.offsetWidth || z.classList.contains('hidden'))) {
        this.panelFijo = null; this.foco.limite = null;
        return this.ponerModo(this.previo && this.previo !== 'interfaz' ? this.previo : this.modoInicio());
      }
      this.foco.revisar();
      if (mando.rx || mando.ry) this.foco.desplazar(mando.rx * 900 * dt, mando.ry * 900 * dt);
      return;
    }
    if (m === 'cursor') return this.tickPuntero(dt);
    if (m === 'lienzo') { this.app.lienzo2d.padTick(dt); return; }
    // Vista
    if (this._manip) this.manipular(dt); else this.camara(dt);
    this.visuales();
  }
  tickPuntero(dt) {
    const eng = this.app.engine, P = mando.prefs;
    const k = (this.lentoL1 ? 0.3 : 1) * (this.app.worldEd?.modal ? 0.4 : 1) * 950 * P.sens;   // al mover vértices, más preciso
    const dx = mando.curva(mando.lx) * k * dt, dy = mando.curva(mando.ly) * k * dt;
    if (dx || dy) { this.puntero.mover(dx, dy); eng._ultInput = performance.now(); }
    const z = this.zonaPuntero(), rx = mando.curva(mando.rx), ry = mando.curva(mando.ry), zz = mando.v.r2 - mando.v.l2;
    if (z.v) {   // lienzo 2D: mover y acercar suave, sin saltos
      if (rx || ry) z.v.pan(-rx * 900 * P.sens * dt, -ry * 900 * P.sens * dt);
      if (Math.abs(zz) > 0.05) z.v.zoom(Math.exp(zz * 2.2 * dt), this.puntero.x, this.puntero.y);
      if (rx || ry || Math.abs(zz) > 0.05) eng._ultInput = performance.now();
    } else if (z.tipo === 'vista3d') {
      if (rx || ry) this.orbitar(-rx * 2.3 * P.sens * dt, -ry * 1.8 * P.sens * dt * (P.invertirY ? -1 : 1));
      if (Math.abs(zz) > 0.05) this.dolly(Math.exp(-zz * 1.7 * dt));
    } else if (rx || ry) {   // paneles: desplazar suave
      this._ruedaAcc += ry * 900 * dt; this._ruedaH += rx * 900 * dt;
      if (Math.abs(this._ruedaAcc) >= 6 || Math.abs(this._ruedaH) >= 6) { this.puntero.rueda(Math.round(this._ruedaH), Math.round(this._ruedaAcc)); this._ruedaAcc = 0; this._ruedaH = 0; eng._ultInput = performance.now(); }
    }
    this.alSoltarModal();
  }
  // --- cámara 3D (palancas, panel táctil y puntero sobre la vista)
  orbitar(dTheta, dPhi) {
    const ed = this.app.editor, o = ed.orbit, cam = ed.camera;
    _off.copy(cam.position).sub(o.target); _sph.setFromVector3(_off);
    _sph.theta += dTheta; _sph.phi = clamp(_sph.phi + dPhi, 0.05, o.maxPolarAngle);
    _off.setFromSpherical(_sph); cam.position.copy(o.target).add(_off); cam.lookAt(o.target); o.update();
    this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  panear(fx, fy) {   // fracciones de la distancia, en ejes de pantalla
    const ed = this.app.editor, o = ed.orbit, cam = ed.camera, d = cam.position.distanceTo(o.target);
    _r.setFromMatrixColumn(cam.matrixWorld, 0); _w.setFromMatrixColumn(cam.matrixWorld, 1);
    _f.set(0, 0, 0).addScaledVector(_r, fx * d).addScaledVector(_w, -fy * d);
    o.target.add(_f); cam.position.add(_f); o.update(); this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  dolly(f) {
    const ed = this.app.editor, o = ed.orbit, cam = ed.camera;
    _off.copy(cam.position).sub(o.target).multiplyScalar(f);
    _off.setLength(clamp(_off.length(), Math.max(0.3, o.minDistance || 0), Math.min(5000, o.maxDistance || 5000)));
    cam.position.copy(o.target).add(_off); o.update(); this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  camara(dt) {
    const ed = this.app.editor, o = ed.orbit, cam = ed.camera, P = mando.prefs;
    const rx = mando.curva(mando.rx), ry = mando.curva(mando.ry) * (P.invertirY ? -1 : 1);
    const lx = mando.curva(mando.lx), zz = mando.v.r2 - mando.v.l2; let ly = mando.curva(mando.ly);
    let sube = 0;
    if (this.capas.l1 && (Math.abs(ly) > 0 || Math.abs(lx) > 0)) { this.capas.l1.combo = true; sube = -ly; ly = 0; }   // L1 + palanca izquierda: subir y bajar la cámara
    if (!rx && !ry && !lx && !ly && Math.abs(zz) < 0.06 && !sube) return;
    _off.copy(cam.position).sub(o.target);
    const dist = _off.length(), vel = Math.max(1.5, dist) * 0.9 * dt * (this.turbo ? 3 : 1) * P.sens;
    if (rx || ry) {
      _sph.setFromVector3(_off);
      _sph.theta -= rx * 2.3 * P.sens * dt; _sph.phi = clamp(_sph.phi - ry * 1.8 * P.sens * dt, 0.05, o.maxPolarAngle);
      _off.setFromSpherical(_sph);
    }
    if (lx || ly || sube) {
      cam.getWorldDirection(_f); _f.y = 0; if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize();
      _r.crossVectors(_f, _up).normalize();
      _w.set(0, 0, 0).addScaledVector(_r, lx * vel).addScaledVector(_f, -ly * vel); _w.y += sube * vel;
      o.target.add(_w);
    }
    if (Math.abs(zz) >= 0.06) _off.multiplyScalar(Math.exp(-zz * 1.7 * dt));
    const L = clamp(_off.length(), Math.max(0.3, o.minDistance || 0), Math.min(5000, o.maxDistance || 5000)); _off.setLength(L);
    cam.position.copy(o.target).add(_off); cam.lookAt(o.target); o.update();
    this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  manipular(dt) {
    const ed = this.app.editor, g = this._manip.g;
    if (!g?.parent || ed.gizmo.object !== g) { this._manip = null; return; }
    const lx = mando.curva(mando.lx), ly = mando.curva(mando.ly), rx = mando.curva(mando.rx), ry = mando.curva(mando.ry);
    if (!lx && !ly && !rx && !ry) return;
    const cam = ed.camera, dist = cam.position.distanceTo(g.getWorldPosition(_w)), P = mando.prefs;
    const modo = ed.mode;
    if (modo === 'translate') {
      const v = Math.max(1, dist) * 0.6 * dt * P.sens;
      cam.getWorldDirection(_f); _f.y = 0; if (_f.lengthSq() < 1e-6) _f.set(0, 0, -1); _f.normalize(); _r.crossVectors(_f, _up).normalize();
      g.getWorldPosition(_w); _w.addScaledVector(_r, lx * v).addScaledVector(_f, -ly * v); _w.y -= ry * v;
      g.parent.worldToLocal(_w); g.position.copy(_w);
    } else if (modo === 'rotate') {
      g.rotation.y -= lx * 2 * dt * P.sens; g.rotation.x += ly * 2 * dt * P.sens; g.rotation.z -= rx * 2 * dt * P.sens;
    } else g.scale.multiplyScalar(Math.exp(-(ly + ry) * 1.1 * dt * P.sens));
    this._manip.movido = true; if (this.capas.r1) this.capas.r1.combo = true;
    ed.syncFromObject(); this.app.engine.invalidate(); this.app.engine._ultInput = performance.now();
  }
  finManipular() {
    const M = this._manip; this._manip = null; this.visuales();
    if (!M?.movido) return;
    const ed = this.app.editor, g = M.g; if (!g?.parent) return;
    if (ed.snap) {
      const s = ed.mode; if (s === 'translate') g.position.set(...g.position.toArray().map(v => Math.round(v * 2) / 2));
      else if (s === 'rotate') { const q = THREE.MathUtils.degToRad(15); g.rotation.set(Math.round(g.rotation.x / q) * q, Math.round(g.rotation.y / q) * q, Math.round(g.rotation.z / q) * q); }
      else g.scale.set(...g.scale.toArray().map(v => Math.max(0.25, Math.round(v * 4) / 4)));
    }
    ed.syncFromObject(); ed.onGizmoEnd();
  }
  siguienteObjeto(d = 1) {
    const app = this.app, cam = app.editor.camera; cam.getWorldDirection(_f);
    const L = [];
    for (const [id, g] of app.objects) {
      const dd = g.userData.entity; if (!dd || dd.editorHidden || g.visible === false) continue;
      g.getWorldPosition(_w); _w.sub(cam.position); const dist = _w.length(); if (dist < 1e-3) continue;
      const ang = Math.acos(clamp(_w.dot(_f) / dist, -1, 1));
      if (ang > 1.3) continue;
      L.push({ id, s: ang * 3 + Math.log(1 + dist) * 0.3 });
    }
    if (!L.length) return this.toast('No hay objetos a la vista');
    L.sort((a, b) => a.s - b.s);
    const i = L.findIndex(o => o.id === app.selected);
    app.select(L[((i < 0 ? (d > 0 ? -1 : 0) : i) + d + L.length) % L.length].id);
    this.app.engine.invalidate();
  }
  /** en Malla: al terminar de mover, girar o escalar con el puntero, vuelve a la Vista */
  alSoltarModal() {
    const w = this.app.worldEd;
    if (this._volverTrasModal && !w?.modal) { this._volverTrasModal = false; this.ponerModo('vista'); }
  }
  modalMalla(key, mods = {}) {
    const w = this.app.worldEd; if (!w?.active || !w.meshG) return this.toast('Entra a editar una malla primero');
    if (!w.M.sel.size) return this.toast('Elige algo primero (' + mando.etiqueta('sur') + ' en la mira, o ' + mando.etiqueta('l1') + ' + ' + mando.etiqueta('sur') + ' para todo)');
    const c = this.centroVista();
    this.ponerModo('cursor', { recordar: false }); this.puntero.colocar(c.x, c.y); this.puntero.mover(1, 0);
    this.tecla(key, mods);
    if (w.modal) this._volverTrasModal = true;
    else if (key === 'e' && w.modal == null) this._volverTrasModal = true;
  }

  // ------------------------------------------------------------ menú rápido (△) y ayuda
  abrirRueda() {
    if (this.app.lienzo2d?.isOpen && this.app.lienzo2d.trazo) this.app.lienzo2d.padSoltar?.();   // el trazo a medias se termina antes de abrir el menú
    const items = this.app.lienzo2d?.isOpen && this.modo !== 'interfaz' ? this.app.lienzo2d.padRueda() : this.itemsRueda();
    this.rueda.abrir(items, { titulo: 'Menú rápido', onCerrar: () => this.visuales() });
  }
  itemsRueda() {
    const app = this.app, ws = this.ws, w = app.worldEd, sel = !!app.selected, T = (k, m) => () => this.tecla(k, m);
    const comun = [
      { icono: '▦', label: 'Espacios', fn: () => setTimeout(() => this.ruedaEspacios(), 0) },
      { icono: '🎮', label: 'Comandos', fn: () => this.ayuda() },
      this.modo === 'cursor' ? { icono: '🎥', label: DEF_MODO[ws] === 'cursor' ? 'Paneles' : 'Vista', fn: () => this.ponerModo(DEF_MODO[ws] === 'cursor' ? 'interfaz' : 'vista') } : { icono: '➚', label: 'Puntero libre', fn: () => this.ponerModo('cursor') },
    ];
    if (ws === 'malla' && w?.active) return [
      { icono: '✥', label: 'Mover (G)', fn: () => this.modalMalla('g') }, { icono: '⟳', label: 'Rotar (R)', fn: () => this.modalMalla('r') },
      { icono: '⤢', label: 'Escalar (S)', fn: () => this.modalMalla('s') }, { icono: '⇪', label: 'Extruir (E)', fn: () => this.modalMalla('e') },
      { icono: '▣', label: 'Inset (I)', fn: T('i') }, { icono: '⌒', label: 'Biselar', fn: () => this.modalMalla('b', { ctrlKey: true }) },
      { icono: '🖐', label: mando.prefs.panelVista ? 'Panel táctil: vista' : 'Panel táctil: puntero', fn: () => { mando.ponerPref('panelVista', !mando.prefs.panelVista); this.toast(mando.prefs.panelVista ? 'El panel táctil mueve la vista' : 'El panel táctil mueve el puntero'); this.app.ui.renderInspector?.(); } },
      { icono: '◀', label: 'Salir de la malla', fn: () => app.ui.ws.go('escena') }, ...comun,
    ];
    if (DEF_MODO[ws] === 'cursor') {
      const extra = ws === 'pintura' && w?.tp ? [['pincel', '🖌', 'Pincel'], ['borrar', '⌫', 'Borrador'], ['rellenar', '🪣', 'Rellenar'], ['gotero', '💉', 'Gotero'], ['mano', '✋', 'Mover la vista']].map(([k, i, l]) => ({ icono: i, label: l, fn: () => w.tp.setTool(k) }))
        : ws === 'material' || ws === 'logica' ? [{ icono: '＋', label: 'Agregar bloque', fn: T('a', { shiftKey: true }) }, { icono: '⌖', label: 'Encuadrar', fn: T('f') }]
        : ws === 'uv' ? [{ icono: '✥', label: 'Mover (G)', fn: T('g') }, { icono: '⟳', label: 'Rotar (R)', fn: T('r') }, { icono: '⤢', label: 'Escalar (S)', fn: T('s') }, { icono: '◫', label: 'Todo (A)', fn: T('a') }]
        : [];
      const fit = this.vistas2D()[0];
      return [...extra, ...(fit ? [{ icono: '⤢', label: 'Ver todo', fn: () => fit.fit() }] : []), { icono: '▶', label: 'Jugar', fn: () => app.startPlay() }, ...comun].slice(0, 12);
    }
    const L = [
      { icono: '＋', label: 'Crear objeto', fn: () => this.abrirHoja('create') },
      { icono: '⧉', label: 'Duplicar', off: !sel, fn: () => app.duplicate(app.selected) },
      { icono: '🗑', label: 'Borrar', off: !sel, fn: () => app.ui.tool('del') },
      { icono: '◎', label: 'Enfocar', off: !sel, fn: () => app.ui.tool('focus') },
      { icono: '☷', label: 'Inspector', fn: () => this.entrarPanel('der') },
      { icono: '☰', label: 'Jerarquía', fn: () => this.entrarPanel('izq') },
      { icono: '▶', label: 'Jugar', fn: () => app.startPlay() },
    ];
    if (ws === 'animacion' && app.animEd?.isOpen) {
      const A = app.animEd;
      L.splice(1, 3, { icono: '◆', label: 'Poner clave', off: !A.g, fn: () => A.act(() => A.insertarClave()) }, { icono: A.auto ? '●' : '○', label: A.auto ? 'Auto: sí' : 'Auto: no', off: !A.g, fn: () => { A.auto = !A.auto; A.render(); } }, { icono: A.playing ? '❚❚' : '▶', label: A.playing ? 'Pausa' : 'Reproducir', off: !A.g, fn: () => { A.playing = !A.playing; A.render(); } });
    }
    if (ws === 'render' && app.renderPanel?.isOpen) L.splice(0, 1, { icono: '📷', label: 'Renderizar', off: app.renderPanel.cfg?.objetivo === 'seleccion' && !sel, desc: app.renderPanel.cfg?.objetivo === 'seleccion' && !sel ? 'Primero elige un objeto' : '', fn: () => app.renderPanel.render() });
    if (sel && app.objects.get(app.selected)?.userData.entity.type === 'malla') L.splice(1, 0, { icono: '◇', label: 'Editar malla', fn: () => app.ui.ws.go('malla') });
    return [...L, ...comun, { icono: '📈', label: 'Rendimiento', fn: () => this.abrirHoja('rendimiento') }].slice(0, 12);
  }
  ruedaEspacios() {
    const ws = this.app.ui.ws;
    const lista = prefs.wsOrder.filter(k => WS_ALL.includes(k) && !prefs.wsHidden.includes(k)).slice(0, 12);
    const nombres = { escena: 'Escena', malla: 'Malla', uv: 'UV', pintura: 'Texturas', material: 'Material', lienzo: 'Lienzo UI', dibujo: 'Lienzo 2D', mapas: 'Mapas', logica: 'Lógica', animacion: 'Animación', render: 'Render', jugar: 'Jugar' };
    this.rueda.abrir(lista.map(k => ({ icono: k === ws.cur ? '●' : '○', label: nombres[k] || k, fn: () => ws.go(k) })), { titulo: 'Espacios', onCerrar: () => this.visuales() });
  }
  /** hoja con todos los comandos (también en Ajustes › Mando) */
  ayuda() {
    document.getElementById('pad-ayuda')?.remove();
    const caja = document.createElement('div'); caja.id = 'pad-ayuda';
    const panel = document.createElement('div'); panel.className = 'pa-panel';
    const sec = (t, pares) => { const s = document.createElement('section'); const h = document.createElement('b'); h.textContent = t; const l = document.createElement('div'); l.className = 'pa-l'; l.append(leyenda(pares)); s.append(h, l); return s; };
    panel.append(...COMANDOS.map(([t, p]) => sec(t, p)));
    const x = document.createElement('button'); x.id = 'pad-ayuda-x'; x.className = 'po-x'; x.textContent = 'Cerrar'; x.addEventListener('click', () => caja.remove());
    panel.append(x); caja.append(panel); caja.addEventListener('pointerdown', (e) => { if (e.target === caja) caja.remove(); });
    document.body.append(caja); this._capaT = 0; this.visuales();
  }

  // ------------------------------------------------------------ barra de estado
  hints() {
    const m = this.modoEf(), app = this.app, w = app.worldEd;
    const sistema = [[['p:select', 'p:start'], 'Deshacer/rehacer'], ['p:norte', 'Menú rápido']];
    if (m === 'rueda') return { title: 'Menú rápido', hints: [['p:ls', 'Elegir'], ['p:sur', 'Aceptar'], ['p:este', 'Cerrar']] };
    if (this._cable) return { title: '🎮 Cable · elige la entrada', hints: [['p:dpad', 'Elegir entrada'], ['p:ls', 'Elegir entrada'], ['p:r1', 'Soltar: conectar'], ['p:este', 'Cancelar']] };
    if (this.capas.norte) return { title: '🎮 △ + …', hints: [[['p:l1', 'p:r1'], 'Espacio'], ['p:arriba', 'Desde arriba'], ['p:izq', 'De frente'], ['p:der', 'De lado'], ['p:abajo', 'Perspectiva/orto'], ['p:ls', 'Abrir menú y elegir']] };
    if (m === 'interfaz') {
      const z = this.zonaFoco(), aj = this.foco.ajustable(), e = this.foco.actual;
      const que = !e ? 'Tocar' : e.tagName === 'SELECT' ? 'Abrir lista' : e.matches?.('input[type=text],input[type=number],textarea,input[type=search]') ? 'Escribir' : e.matches?.('input[type=checkbox]') ? 'Marcar' : e.tagName === 'CANVAS' ? 'Usar con puntero' : 'Tocar';
      const vuelta = this.panelFijo && !this._modal ? [['p:' + this.panelFijo._haciaVista, 'Volver a la vista']] : [];
      return { title: '🎮 Paneles' + (z.nombre ? ' · ' + z.nombre : ''), hints: [['p:dpad', 'Elegir'], ...vuelta, ['p:sur', que], ['p:este', this._modal ? 'Cerrar' : 'Volver'], ...(aj ? [[this.foco.enBarra() ? 'p:dpadv' : 'p:dpadh', 'Cambiar valor']] : []), [['p:l2', 'p:r2'], 'Control anterior/siguiente'], ...(this._modal ? [] : [[['p:l1', 'p:r1'], 'Otro panel']]), ['p:rs', 'Desplazar'], [['p:home', 'p:l3'], 'Volver a la mira'], ...sistema, ['p:start', 'Mantener: salir']] };
    }
    if (m === 'cursor') {
      if (w?.modal || w?.uv?.modal) return { title: '🎮 ' + ({ G: 'Mover', R: 'Rotar', S: 'Escalar', B: 'Biselar' }[(w.modal || w.uv.modal)?.type] || 'Moviendo'), hints: [['p:ls', 'Mover'], ['p:sur', 'Confirmar'], ['p:este', 'Cancelar'], ...(w.modal ? [['p:izq', 'Eje X'], ['p:arriba', 'Eje Y'], ['p:der', 'Eje Z']] : []), ['p:l1', 'Mantener: fino']] };
      const z = this.zonaPuntero(), base = [['p:ls', 'Puntero'], ['p:sur', 'Tocar/arrastrar'], ['p:r1', 'Mantener: sumar'], ['p:este', 'Clic derecho']];
      const porZona = z.v ? [['p:rs', 'Mover la vista'], [['p:l2', 'p:r2'], 'Alejar/acercar'], ['p:r3', 'Ver todo'], ['p:oeste', 'Botón central']]
        : z.tipo === 'vista3d' ? [['p:rs', 'Girar'], [['p:l2', 'p:r2'], 'Zoom'], ['p:oeste', 'Botón central']]
        : [['p:rs', 'Desplazar'], [['p:l2', 'p:r2'], 'Control anterior/siguiente'], ['p:dpad', 'Entrar al panel']];
      if (z.tipo === 'uv') porZona.push(['p:dpad', 'Mover lo elegido'], ['p:r1', '+ cruceta: girar/escalar']);
      if (z.tipo === 'textura') porZona.push(['p:dpadv', 'Tamaño del pincel'], ['p:dpadh', 'Herramienta']);
      return { title: '🎮 Puntero' + (z.nombre ? ' · ' + z.nombre : ''), hints: [...base, ...porZona, [['p:home', 'p:l3'], 'Volver a la mira'], ['p:l1', 'Toque: pestaña · mantener: fino'], ...sistema, ['p:select', 'Mantener: salir']] };
    }
    if (m === 'lienzo') return app.lienzo2d.padHints();
    if (this._manip) {
      const mo = app.editor.mode;
      return { title: '🎮 ' + ({ translate: 'Moviendo', rotate: 'Girando', scale: 'Escalando' }[mo]) + ' el objeto', hints: mo === 'translate' ? [['p:ls', 'Mover en el suelo'], ['p:rs', 'Subir y bajar'], ['p:r1', 'Soltar: listo']] : mo === 'rotate' ? [['p:ls', 'Girar'], ['p:rs', 'Inclinar'], ['p:r1', 'Soltar: listo']] : [['p:ls', 'Agrandar o achicar'], ['p:r1', 'Soltar: listo']] };
    }
    if (app.traza?.on) return { title: '🎮 Dibujar calle', hints: [['p:sur', 'Poner punto en la mira'], ['p:oeste', 'Punto siguiente'], ['p:r1', 'Mantener: mover el punto'], ['p:ls', 'Mover'], ['p:rs', 'Girar'], [['p:l2', 'p:r2'], 'Zoom'], ['p:l1', '+ ○: quitar punto'], ['p:este', 'Listo'], ['p:dpadv', 'Barra de abajo'], ...sistema] };
    const malla = w?.active && w.tab === 'malla' && w.meshG;
    if (this.capas.l1) return { title: '🎮 L1 + …', hints: malla ? [['p:sur', 'Todo'], ['p:este', 'Nada'], ['p:oeste', 'Invertir'], ['p:norte', 'Conectado'], ['p:ls', 'Subir/bajar la cámara'], ['p:dpad', 'Paneles'], ['p:l1', 'Soltar rápido: pestaña']] : [['p:sur', 'Duplicar'], ['p:este', 'Borrar'], ['p:oeste', 'Imán'], ['p:norte', 'Crear objeto'], ['p:ls', 'Subir/bajar la cámara'], ['p:l1', 'Soltar rápido: pestaña u objeto siguiente']] };
    if (this.capas.r1 && malla) return { title: '🎮 R1 + …', hints: [['p:sur', 'Mover'], ['p:oeste', 'Girar'], ['p:norte', 'Escalar'], ['p:este', 'Extruir']] };
    const sel = !!app.selected, anim = this.ws === 'animacion' && app.animEd?.isOpen;
    const tv = mando.prefs.panelVista ? [['p:panel', 'Gira la vista']] : [];
    if (malla) return { title: '🎮 Malla · ' + ({ vertice: 'vértices', arista: 'aristas', cara: 'caras' }[w.M.mode] || ''), hints: [['p:ls', 'Mover'], ['p:rs', 'Girar'], [['p:l2', 'p:r2'], 'Zoom'], ['p:sur', 'Elegir (mira)'], ['p:oeste', 'Vértice/arista/cara'], ['p:r1', 'Mantener: mover/girar/escalar'], ['p:dpad', 'Paneles'], ['p:l1', 'Toque: pestaña · mantener: selección'], ['p:este', 'Nada'], ...tv, ...sistema] };
    return { title: '🎮 Vista', hints: [
      ['p:ls', 'Mover'], ['p:rs', 'Girar'], [['p:l2', 'p:r2'], 'Zoom'], ['p:sur', w?.active ? 'Tocar en la mira' : 'Elegir (mira)'],
      ...(sel ? [['p:r1', 'Mantener: mover objeto'], ['p:oeste', { translate: 'Mover', rotate: 'Girar', scale: 'Escalar' }[app.editor.mode] + ' → cambiar'], ['p:este', 'Soltar']] : []),
      ...(anim ? [['p:dpadh', 'Fotograma'], ['p:arriba', 'Clave'], ['p:abajo', 'Reproducir'], ['p:l1', '+ cruceta: paneles']] : [['p:der', 'Inspector'], ['p:izq', 'Jerarquía'], ['p:dpadv', 'Herramientas/espacios']]),
      ['p:l1', 'Toque: pestaña · mantener: comandos'], ['p:l3', 'Cámara rápida'], ...tv, ...sistema, ['p:start', 'Mantener: paneles'],
    ] };
  }
}


/** el centro de la parte visible de un control (lo desplaza a la vista si está tapado por una barra) */
function puntoVisible(e) {
  const centro = () => { const r = e.getBoundingClientRect(); let t = r.top, b = r.bottom, l = r.left, rr = r.right;
    for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const cs = getComputedStyle(p); if (cs.overflowY !== 'visible' || cs.overflowX !== 'visible') { const q = p.getBoundingClientRect(); t = Math.max(t, q.top); b = Math.min(b, q.bottom); l = Math.max(l, q.left); rr = Math.min(rr, q.right); } }
    return [(l + rr) / 2, (t + b) / 2]; };
  const ok = ([x, y]) => { const h = document.elementFromPoint(x, y); return h && (h === e || e.contains(h)); };
  try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* */ }
  let pt = centro(); if (ok(pt)) return pt;
  try { e.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch { /* */ }
  return centro();
}
/** el nombre que se ve junto a un control (para el cartelito del foco) */
function etiquetaDe(e) {
  const a = e.getAttribute('aria-label') || e.title; if (a) return a.slice(0, 22);
  const l = e.closest('label'); if (l) { const t = [...l.childNodes].filter(n => n !== e && n.textContent?.trim()).map(n => n.textContent.trim()).join(' '); if (t) return t.slice(0, 22); }
  for (let p = e.parentElement, k = 0; p && k < 3; p = p.parentElement, k++) {
    const c = [...p.children].find(c => c !== e && !c.contains(e) && /^(LABEL|SPAN|B|DIV)$/.test(c.tagName) && c.textContent.trim() && !c.querySelector('input,select,button'));
    if (c && !/^[-+\d.,\s%px°#]+$/i.test(c.textContent.trim())) return c.textContent.trim().slice(0, 22);
  }
  return '';
}
export { iconoPad };
