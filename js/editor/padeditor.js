// El editor con mando (v3.16). Tres maneras de usarlo, y la barra de estado siempre dice qué botón hace qué:
//   Vista     — las palancas mueven la cámara, ✕ elige lo que está en la mira, R1 mueve el objeto elegido
//   Paneles   — la cruceta salta entre botones, listas y deslizadores; ✕ toca, ○ vuelve
//   Puntero   — un puntero libre que toca, arrastra y gira la rueda como un ratón (para lienzos y nodos)
// △ abre el menú rápido del espacio actual. OPTIONS va a Paneles; SHARE o el panel táctil, al Puntero.
// Los menús y diálogos que se abren toman el control solos y lo devuelven al cerrarse.
import * as THREE from 'three';
import { mando } from '../core/gamepad.js';
import { Foco, Puntero, Rueda, iconoPad } from '../ui/padui.js';
import { prefs, WS_ALL } from './prefs.js';

const DEF_MODO = { escena: 'vista', malla: 'vista', animacion: 'vista', render: 'vista', dibujo: 'vista', uv: 'cursor', pintura: 'cursor', material: 'cursor', logica: 'cursor', lienzo: 'cursor', mapas: 'cursor' };
const NOMBRE_MODO = { vista: 'Vista', interfaz: 'Paneles', cursor: 'Puntero', lienzo: 'Dibujo', rueda: 'Menú rápido' };
const ZONAS = ['#menubar', '#toolbar', '#dock-left', '#sheet', '#lienzo2d', '#animed', '#render', '#tpaint', '#uved', '#nodeed', '#logic', '#uied', '#dock-right', '#wsbar'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const _off = new THREE.Vector3(), _sph = new THREE.Spherical(), _f = new THREE.Vector3(), _r = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _w = new THREE.Vector3();

export class PadEditor {
  constructor(app) {
    this.app = app; this.modo = 'vista'; this.previo = 'vista'; this.porEspacio = {};
    this.foco = new Foco({ onCanvas: (cv, x, y) => this.canvasTocado(cv, x, y), ignorar: '#pad-foco,#pad-foco-juego,#pad-puntero,#pad-rueda,#statusbar .sb-keys,#viewport canvas,#viewport' });
    this.puntero = new Puntero(); this.rueda = new Rueda();
    const abrir = this.rueda.abrir.bind(this.rueda), cerrar = this.rueda.cerrar.bind(this.rueda);
    this.rueda.abrir = (...a) => { abrir(...a); this.visuales(); };   // también los submenús (colores, espacios…)
    this.rueda.cerrar = () => { cerrar(); this.visuales(); };
    this.mira = document.createElement('div'); this.mira.id = 'pad-mira'; this.mira.className = 'hidden'; document.body.append(this.mira);
    this.turbo = false; this.lento = false; this._ws = null; this._ruedaT = 0; this._ruedaAcc = 0;
    // cada botón vuelve a mirar si hay un menú o diálogo abierto (y después de actuar, otra vez)
    const fresco = (fn) => (...a) => this.act(() => { this._capaT = 0; fn(...a); this._capaT = 0; this.visuales(); });
    mando.on('down', fresco((n) => this.down(n)));
    mando.on('up', fresco((n) => this.up(n)));
    mando.on('nav', fresco((d, rep, pal) => this.nav(d, rep, pal)));
    mando.on('activo', (on) => this.act(() => this.alActivar(on)));
    mando.on('conexion', (on) => { if (on && !app.playing) this.avisoConexion(); });
    app.engine.updaters.add((dt) => this.act(() => this.tick(dt)));
  }
  get activo() { return mando.activo && !this.app.playing; }
  act(fn) { try { fn(); } catch (e) { console.error(e); window.nxLog?.('mando falló', e?.message || String(e)); } }
  toast(t) { this.app.ui?.toast?.(t); }
  avisoConexion() {
    const E = (n) => mando.etiqueta(n);
    this.toast(`🎮 Mando conectado — ${E('norte')}: menú rápido · ${E('start')}: paneles · ${E('panel')} o ${E('select')}: puntero libre`);
  }

  // ------------------------------------------------------------ en qué estamos
  get ws() { return this.app.ui?.ws?.cur || 'escena'; }
  modoEf() {
    if (this.rueda.abierta) return 'rueda';
    const now = performance.now();
    if (!this._capaT || now - this._capaT > 120) { this._capaT = now; this._modal = this.foco.esCapaModal(); }
    if (this._modal) return 'interfaz';
    if (this.modo === 'vista' && this.app.lienzo2d?.isOpen) return 'lienzo';
    return this.modo;
  }
  ponerModo(m, { recordar = true } = {}) {
    if (m === this.modo) return;
    if (this.modo === 'cursor') this.puntero.soltarTodo();
    if (this._manip) this.finManipular();
    if (m === 'interfaz' && this.modo !== 'interfaz') this.previo = this.modo;
    if (m === 'cursor' && this.modo !== 'cursor') { this.previoCursor = this.modo; if (this.modo === 'interfaz' && this.foco.actual) { const r = this.foco.actual.getBoundingClientRect(); this.puntero.colocar((r.left + r.right) / 2, (r.top + r.bottom) / 2); } else if (this.modo === 'vista') { const c = this.centroVista(); this.puntero.colocar(c.x, c.y); } }
    this.modo = m;
    if (recordar) this.porEspacio[this.ws] = m;
    this.visuales();
  }
  alActivar(on) {
    if (on && this._ws !== this.ws) this.cambioEspacio();
    if (!on) { this.puntero.soltarTodo(); if (this._manip) this.finManipular(); this.rueda.cerrar(); this.app.lienzo2d?.padSoltar?.(); }
    this.visuales();
  }
  cambioEspacio() {
    this._ws = this.ws;
    if (this.modo === 'cursor') this.puntero.soltarTodo();
    if (this._mantener) { this.modo = this._mantener; this.previo = DEF_MODO[this._ws] === 'cursor' ? 'cursor' : 'vista'; this._mantener = null; }
    else this.modo = this.porEspacio[this._ws] || DEF_MODO[this._ws] || 'vista';
    this.visuales();
  }
  visuales() {
    const a = this.activo, m = a ? this.modoEf() : null; this._m = m;
    this.foco.mostrar(a && m === 'interfaz');
    this.puntero.mostrar(a && m === 'cursor');
    const mira = a && m === 'vista' && !this.app.uiEd?.active && document.getElementById('viewport')?.offsetWidth;
    this.mira.classList.toggle('hidden', !mira);
    if (mira) { const c = this.centroVista(), k = parseFloat(document.documentElement.style.zoom) || 1; this.mira.style.transform = `translate(${c.x / k}px,${c.y / k}px)`; this.mira.classList.toggle('manip', !!this._manip); }
  }
  centroVista() { const r = this.app.engine.renderer.domElement.getBoundingClientRect(); return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }

  // ------------------------------------------------------------ botones
  down(n) {
    if (!this.activo) return;
    this._dn = this._dn || {}; this._dn[n] = performance.now();
    const m = this.modoEf();
    if (m === 'rueda') {
      if (n === 'sur') this.rueda.elegir();
      else if (n === 'este' || n === 'norte' || n === 'start') this.rueda.cerrar();
      return;
    }
    if (n === 'norte') { this.abrirRueda(); return; }
    if (n === 'start') { if (m === 'interfaz') { if (this._modal) this.volver(); else this.ponerModo(this.previo === 'interfaz' ? 'vista' : this.previo); } else this.ponerModo('interfaz'); return; }
    if (n === 'select' || n === 'panel') { if (this._modal) return; this.ponerModo(this.modo === 'cursor' ? (this.previoCursor && this.previoCursor !== 'cursor' ? this.previoCursor : DEF_MODO[this.ws] === 'cursor' ? 'interfaz' : 'vista') : 'cursor'); return; }
    if (m === 'interfaz') return this.downPaneles(n);
    if (m === 'cursor') return this.downPuntero(n);
    if (m === 'lienzo') return this.app.lienzo2d.padBoton(n, true);
    return this.downVista(n);
  }
  up(n) {
    if (!this.activo) return;
    const m = this.modoEf(), t0 = this._dn?.[n] || 0;
    if (m === 'rueda' && n === 'norte' && performance.now() - t0 > 280 && this.rueda.sel >= 0) { this.rueda.elegir(); return; }
    if (m === 'cursor') {
      if (n === 'sur' || n === 'r2') { if (!(mando.b.sur || mando.b.r2)) this.puntero.soltar(0); }
      else if (n === 'este') this.puntero.soltar(2);
      else if (n === 'oeste') this.puntero.soltar(1);
      this.alSoltarModal();
      return;
    }
    if (m === 'lienzo') return this.app.lienzo2d.padBoton(n, false);
    if (n === 'r1' && this._manip) this.finManipular();
  }
  nav(dir, rep, pal) {
    if (!this.activo) return;
    const m = this.modoEf();
    if (m === 'rueda') { if (!pal) this.rueda.mover(dir); return; }
    if (m === 'interfaz') {
      if ((dir === 'izq' || dir === 'der') && this.foco.ajustable()) { this.foco.ajustar(dir, rep); return; }
      if (!this.foco.mover(dir) && !rep) this.foco.revisar();
      return;
    }
    if (pal) return;   // en los otros modos la palanca no salta: mueve
    if (m === 'cursor') { const k = 4; this.puntero.mover(dir === 'izq' ? -k : dir === 'der' ? k : 0, dir === 'arriba' ? -k : dir === 'abajo' ? k : 0); return; }
    if (m === 'lienzo') return this.app.lienzo2d.padNav(dir, rep);
    // Vista
    if (this.ws === 'animacion' && this.app.animEd?.isOpen && this.app.animEd.g) {
      const A = this.app.animEd;
      if (dir === 'izq' || dir === 'der') { A.playing = false; A.irA(A.t + (dir === 'der' ? 1 : -1) / A.fps); }
      else if (dir === 'arriba' && !rep) A.act(() => A.insertarClave());
      else if (dir === 'abajo' && !rep) { A.playing = !A.playing; if (A.playing && A.t >= A.dur - 1e-6) A.t = 0; A.render(); }
      return;
    }
    if (dir === 'izq') this.tecla('z', { ctrlKey: true });
    else if (dir === 'der') this.tecla('y', { ctrlKey: true });
  }

  downVista(n) {
    const app = this.app, ed = app.editor, w = app.worldEd;
    if (n === 'sur') { const c = this.centroVista(); ed.pick(c.x, c.y); this.app.engine.invalidate(); return; }
    if (n === 'este') {
      if (w?.modal) return w.cancelModal();
      if (app.ui.placing) return app.ui.cancelPlace();
      if (app.selected) app.select(null);
      return;
    }
    if (n === 'oeste') { const sig = { translate: 'rotate', rotate: 'scale', scale: 'translate' }[ed.mode] || 'translate'; app.ui.tool(sig); this.toast({ translate: '✥ Mover', rotate: '⟳ Girar', scale: '⤢ Escalar' }[sig]); return; }
    if (n === 'r1') { if (ed.gizmo.object) this._manip = { g: ed.gizmo.object }; else this.toast('Primero elige un objeto con ' + mando.etiqueta('sur')); this.visuales(); return; }
    if (n === 'l1') return this.siguienteObjeto();
    if (n === 'l3') { this.turbo = !this.turbo; this.toast(this.turbo ? '⏩ Cámara rápida' : 'Cámara normal'); return; }
    if (n === 'r3') { const g = app.objects.get(app.selected); if (g) ed.focus(g); else { ed.orbit.target.set(0, 0, 0); ed.orbit.update(); } return; }
  }
  downPaneles(n) {
    if (n === 'sur') { this.foco.revisar(); this.foco.activar(); return; }
    if (n === 'este') { this.volver(); return; }
    if (n === 'oeste') { if (this.foco.actual) this.ponerModo('cursor'); return; }
    if ((n === 'l1' || n === 'r1') && !this._modal) return this.espacio(n === 'r1' ? 1 : -1);
    if ((n === 'l2' || n === 'r2') && !this._modal) return this.zona(n === 'r2' ? 1 : -1);
  }
  downPuntero(n) {
    if (n === 'sur' || n === 'r2') { this.puntero.presionar(0, n === 'r2' ? Math.max(0.2, mando.v.r2) : 0.5); return; }
    if (n === 'este') { this.puntero.presionar(2); return; }
    if (n === 'oeste') { this.puntero.presionar(1); return; }
    if (n === 'l1' || n === 'r1') return this.espacio(n === 'r1' ? 1 : -1);
    if (n === 'l3') { this.lento = !this.lento; this.toast(this.lento ? 'Puntero preciso' : 'Puntero normal'); }
  }

  /** ○ en Paneles: cierra lo que esté abierto; si no hay nada, vuelve al modo anterior */
  volver() {
    const capa = this.foco.capa(), ui = this.app.ui;
    if (document.activeElement?.matches?.('input,textarea,select')) { document.activeElement.blur(); return; }
    if (this._modal) {
      if (capa.id === 'menu-drop') return ui.closeMenu();
      if (capa.id === 'pad-opciones') return capa.remove();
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
    this.ponerModo(this.previo && this.previo !== 'interfaz' ? this.previo : 'vista');
  }
  espacio(d) {
    const ws = this.app.ui.ws; if (!ws) return;
    const lista = prefs.wsOrder.filter(k => WS_ALL.includes(k) && k !== 'jugar' && !prefs.wsHidden.includes(k));
    const i = lista.indexOf(ws.cur), k = lista[(i + d + lista.length) % lista.length];
    this._mantener = this.modo; setTimeout(() => { this._mantener = null; }, 1500); ws.go(k);
  }
  zona(d) {
    const C = this.foco.candidatos().filter(c => !c.porScroll);
    const zonas = ZONAS.map(s => document.querySelector(s)).filter(z => z && C.some(c => z.contains(c.e)));
    if (!zonas.length) return;
    const act = zonas.findIndex(z => this.foco.actual && z.contains(this.foco.actual));
    const zz = zonas[(act + d + zonas.length) % zonas.length];
    const recordado = this._zonaRec?.get(zz);
    const e = recordado && C.some(c => c.e === recordado) ? recordado : C.filter(c => zz.contains(c.e)).sort((a, b) => (a.r.top - b.r.top) * 2 + (a.r.left - b.r.left))[0]?.e;
    if (this.foco.actual) { (this._zonaRec ||= new Map()).set(zonas[act], this.foco.actual); }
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
    if (this.app.playing) { if (this._vis) { this._vis = false; this.foco.mostrar(false); this.puntero.mostrar(false); this.mira.classList.add('hidden'); } return; }
    if (!mando.activo) { if (this._vis) { this._vis = false; this.visuales(); } return; }
    this._vis = true;
    if (this._ws !== this.ws) this.cambioEspacio();
    const m = this.modoEf();
    if (m !== this._m) { this._m = m; this.visuales(); }
    const eng = this.app.engine;
    if (m === 'rueda') { this.rueda.apuntar(mando.lx, mando.ly); return; }
    if (m === 'interfaz') {
      this.foco.revisar();
      if (mando.rx || mando.ry) this.foco.desplazar(mando.rx * 900 * dt, mando.ry * 900 * dt);
      return;
    }
    if (m === 'cursor') {
      const k = (this.lento ? 0.35 : 1) * (this.app.worldEd?.modal ? 0.4 : 1) * (1 - 0.65 * mando.v.l2) * 950 * mando.prefs.sens;   // al mover vértices, más preciso
      const dx = mando.curva(mando.lx) * k * dt, dy = mando.curva(mando.ly) * k * dt;
      if (dx || dy) { this.puntero.mover(dx, dy); eng._ultInput = performance.now(); }
      if (this.puntero.botones & 1 && (mando.b.r2 || mando.b.sur)) this.puntero.presion = mando.b.r2 ? Math.max(0.15, mando.v.r2) : 0.5;
      // rueda del ratón con la palanca derecha
      this._ruedaAcc += mando.ry * 1400 * dt; this._ruedaH = (this._ruedaH || 0) + mando.rx * 1400 * dt;
      if (Math.abs(this._ruedaAcc) >= 40 || Math.abs(this._ruedaH) >= 40) { this.puntero.rueda(Math.round(this._ruedaH), Math.round(this._ruedaAcc)); this._ruedaAcc = 0; this._ruedaH = 0; eng._ultInput = performance.now(); }
      this.alSoltarModal();
      return;
    }
    if (m === 'lienzo') { this.app.lienzo2d.padTick(dt); return; }
    // Vista
    if (this._manip) this.manipular(dt); else this.camara(dt);
    this.visuales();
  }
  camara(dt) {
    const ed = this.app.editor, o = ed.orbit, cam = ed.camera, P = mando.prefs;
    const rx = mando.curva(mando.rx), ry = mando.curva(mando.ry) * (P.invertirY ? -1 : 1);
    const lx = mando.curva(mando.lx), ly = mando.curva(mando.ly), zz = mando.v.r2 - mando.v.l2;
    const sube = this.ws !== 'animacion' ? (mando.b.arriba ? 1 : 0) - (mando.b.abajo ? 1 : 0) : 0;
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
    } else {
      const k = Math.exp(-(ly + ry) * 1.1 * dt * P.sens); g.scale.multiplyScalar(k);
      if (Math.abs(rx) > 0.2 && !ly && !ry) { /* sin cambio: escala pareja */ }
    }
    this._manip.movido = true;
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
  siguienteObjeto() {
    const app = this.app, cam = app.editor.camera; cam.getWorldDirection(_f);
    const L = [];
    for (const [id, g] of app.objects) {
      const d = g.userData.entity; if (!d || d.editorHidden || g.visible === false) continue;
      g.getWorldPosition(_w); _w.sub(cam.position); const dist = _w.length(); if (dist < 1e-3) continue;
      const ang = Math.acos(clamp(_w.dot(_f) / dist, -1, 1));
      if (ang > 1.3) continue;
      L.push({ id, s: ang * 3 + Math.log(1 + dist) * 0.3 });
    }
    if (!L.length) return this.toast('No hay objetos a la vista');
    L.sort((a, b) => a.s - b.s);
    const i = L.findIndex(o => o.id === app.selected);
    app.select(L[(i + 1) % L.length].id);
    this.app.engine.invalidate();
  }
  /** en Malla: al terminar de mover, girar o escalar con el puntero, vuelve a la Vista */
  alSoltarModal() {
    const w = this.app.worldEd;
    if (this._volverTrasModal && !w?.modal) { this._volverTrasModal = false; this.ponerModo('vista'); }
  }
  modalMalla(key, mods = {}) {
    const w = this.app.worldEd; if (!w?.active || !w.meshG) return this.toast('Entra a editar una malla primero');
    const c = this.centroVista();
    this.ponerModo('cursor', { recordar: false }); this.puntero.colocar(c.x, c.y); this.puntero.mover(1, 0);
    this.tecla(key, mods);
    if (w.modal) this._volverTrasModal = true;
  }

  // ------------------------------------------------------------ menú rápido (△)
  abrirRueda() {
    const items = this.app.lienzo2d?.isOpen && this.modo !== 'interfaz' ? this.app.lienzo2d.padRueda() : this.itemsRueda();
    this.rueda.abrir(items, { titulo: 'Menú rápido', onCerrar: () => this.visuales() });
    this.visuales();
  }
  itemsRueda() {
    const app = this.app, ws = this.ws, w = app.worldEd, sel = !!app.selected, T = (k, m) => () => this.tecla(k, m);
    const comun = [
      { icono: '▦', label: 'Espacios', fn: () => setTimeout(() => this.ruedaEspacios(), 0) },
      this.modo === 'cursor' ? { icono: '🎥', label: DEF_MODO[ws] === 'cursor' ? 'Paneles' : 'Vista', fn: () => this.ponerModo(DEF_MODO[ws] === 'cursor' ? 'interfaz' : 'vista') } : { icono: '➚', label: 'Puntero libre', fn: () => this.ponerModo('cursor') },
    ];
    if (ws === 'malla' && w?.active) return [
      { icono: '✥', label: 'Mover (G)', fn: () => this.modalMalla('g') }, { icono: '⟳', label: 'Rotar (R)', fn: () => this.modalMalla('r') },
      { icono: '⤢', label: 'Escalar (S)', fn: () => this.modalMalla('s') }, { icono: '⇪', label: 'Extruir (E)', fn: () => this.modalMalla('e') },
      { icono: '◫', label: 'Elegir todo (A)', fn: T('a') }, { icono: '⌒', label: 'Biselar', fn: () => this.modalMalla('b', { ctrlKey: true }) },
      { icono: '↶', label: 'Deshacer', fn: T('z', { ctrlKey: true }) }, { icono: '↷', label: 'Rehacer', fn: T('y', { ctrlKey: true }) },
      { icono: '◀', label: 'Salir de la malla', fn: () => app.ui.ws.go('escena') }, ...comun,
    ];
    if (DEF_MODO[ws] === 'cursor') {
      const extra = ws === 'pintura' && w?.tp ? [['pincel', '🖌', 'Pincel'], ['borrar', '⌫', 'Borrador'], ['rellenar', '🪣', 'Rellenar'], ['gotero', '💉', 'Gotero'], ['mano', '✋', 'Mover la vista']].map(([k, i, l]) => ({ icono: i, label: l, fn: () => w.tp.setTool(k) }))
        : ws === 'material' || ws === 'logica' ? [{ icono: '＋', label: 'Agregar bloque', fn: T('a', { shiftKey: true }) }, { icono: '⌖', label: 'Encuadrar', fn: T('f') }]
        : ws === 'uv' ? [{ icono: '✥', label: 'Mover (G)', fn: T('g') }, { icono: '⟳', label: 'Rotar (R)', fn: T('r') }, { icono: '⤢', label: 'Escalar (S)', fn: T('s') }, { icono: '◫', label: 'Todo (A)', fn: T('a') }]
        : [];
      return [...extra, { icono: '↶', label: 'Deshacer', fn: T('z', { ctrlKey: true }) }, { icono: '↷', label: 'Rehacer', fn: T('y', { ctrlKey: true }) }, { icono: '▶', label: 'Jugar', fn: () => app.startPlay() }, ...comun];
    }
    const L = [
      { icono: '＋', label: 'Crear objeto', fn: () => { app.ui.open('create'); this.ponerModo('interfaz'); } },
      { icono: '⧉', label: 'Duplicar', off: !sel, fn: () => app.duplicate(app.selected) },
      { icono: '🗑', label: 'Borrar', off: !sel, fn: () => app.ui.tool('del') },
      { icono: '◎', label: 'Enfocar', off: !sel, fn: () => app.ui.tool('focus') },
      { icono: '↶', label: 'Deshacer', fn: () => app.undo() }, { icono: '↷', label: 'Rehacer', fn: () => app.redo() },
      { icono: '🧲', label: app.editor.snap ? 'Imán: sí' : 'Imán: no', fn: () => app.ui.tool('snap') },
      { icono: '▶', label: 'Jugar', fn: () => app.startPlay() },
    ];
    if (ws === 'animacion' && app.animEd?.isOpen) {
      const A = app.animEd;
      L.splice(1, 3, { icono: '◆', label: 'Poner clave', off: !A.g, fn: () => A.act(() => A.insertarClave()) }, { icono: A.auto ? '●' : '○', label: A.auto ? 'Auto: sí' : 'Auto: no', off: !A.g, fn: () => { A.auto = !A.auto; A.render(); } }, { icono: A.playing ? '❚❚' : '▶', label: A.playing ? 'Pausa' : 'Reproducir', off: !A.g, fn: () => { A.playing = !A.playing; A.render(); } });
    }
    if (ws === 'render' && app.renderPanel?.isOpen) L.splice(0, 1, { icono: '📷', label: 'Renderizar', off: app.renderPanel.cfg?.objetivo === 'seleccion' && !sel, desc: app.renderPanel.cfg?.objetivo === 'seleccion' && !sel ? 'Primero elige un objeto' : '', fn: () => app.renderPanel.render() });
    if (sel && app.objects.get(app.selected)?.userData.entity.type === 'malla') L.splice(1, 0, { icono: '◇', label: 'Editar malla', fn: () => app.ui.ws.go('malla') });
    return [...L, ...comun].slice(0, 12);
  }
  ruedaEspacios() {
    const ws = this.app.ui.ws, I = this.app.ui.ws.constructor?.INFO || {};
    const lista = prefs.wsOrder.filter(k => WS_ALL.includes(k) && !prefs.wsHidden.includes(k)).slice(0, 12);
    const nombres = { escena: 'Escena', malla: 'Malla', uv: 'UV', pintura: 'Pintura', material: 'Material', lienzo: 'Lienzo UI', dibujo: 'Lienzo 2D', mapas: 'Mapas', logica: 'Lógica', animacion: 'Animación', render: 'Render', jugar: 'Jugar' };
    this.rueda.abrir(lista.map(k => ({ icono: k === ws.cur ? '●' : '○', label: nombres[k] || I[k]?.label || k, fn: () => ws.go(k) })), { titulo: 'Espacios', onCerrar: () => this.visuales() });
  }

  // ------------------------------------------------------------ barra de estado
  hints() {
    const m = this.modoEf(), app = this.app, w = app.worldEd, titulo = '🎮 ' + (NOMBRE_MODO[m] || m);
    if (m === 'rueda') return { title: 'Menú rápido', hints: [['p:ls', 'Elegir'], ['p:sur', 'Aceptar'], ['p:este', 'Cerrar']] };
    if (m === 'interfaz') return { title: titulo, hints: [['p:dpad', 'Elegir'], ['p:sur', 'Tocar'], ['p:este', this._modal ? 'Cerrar' : 'Volver'], ...(this.foco.ajustable() ? [['p:dpadh', 'Cambiar valor']] : []), ['p:rs', 'Desplazar'], ...(this._modal ? [] : [[['p:l1', 'p:r1'], 'Espacio'], [['p:l2', 'p:r2'], 'Saltar de panel'], ['p:oeste', 'Puntero aquí']])] };
    if (m === 'cursor') {
      if (w?.modal) return { title: titulo + ' · ' + ({ G: 'Mover', R: 'Rotar', S: 'Escalar', B: 'Biselar' }[w.modal.type] || ''), hints: [['p:ls', 'Mover'], ['p:sur', 'Confirmar'], ['p:este', 'Cancelar']] };
      return { title: titulo, hints: [['p:ls', 'Mover el puntero'], [['p:sur', 'p:r2'], 'Tocar o arrastrar'], ['p:este', 'Clic derecho'], ['p:oeste', 'Botón central'], ['p:rs', 'Rueda y zoom'], ['p:l2', 'Lento'], [['p:l1', 'p:r1'], 'Espacio'], ['p:norte', 'Menú rápido'], ['p:start', 'Paneles']] };
    }
    if (m === 'lienzo') return app.lienzo2d.padHints();
    if (this._manip) {
      const mo = app.editor.mode;
      return { title: '🎮 ' + ({ translate: 'Moviendo', rotate: 'Girando', scale: 'Escalando' }[mo]) + ' el objeto', hints: mo === 'translate' ? [['p:ls', 'Mover en el suelo'], ['p:rs', 'Subir y bajar'], ['p:r1', 'Soltar: listo']] : mo === 'rotate' ? [['p:ls', 'Girar'], ['p:rs', 'Inclinar'], ['p:r1', 'Soltar: listo']] : [['p:ls', 'Agrandar o achicar'], ['p:r1', 'Soltar: listo']] };
    }
    const sel = !!app.selected, anim = this.ws === 'animacion' && app.animEd?.isOpen;
    return { title: titulo, hints: [
      ['p:ls', 'Mover'], ['p:rs', 'Girar'], [['p:l2', 'p:r2'], 'Zoom'], ['p:sur', w?.active ? 'Tocar en la mira' : 'Elegir (mira)'],
      ...(sel ? [['p:r1', 'Mantener: mover objeto'], ['p:oeste', { translate: 'Mover', rotate: 'Girar', scale: 'Escalar' }[app.editor.mode] + ' → cambiar'], ['p:este', 'Soltar']] : [['p:l1', 'Siguiente objeto']]),
      ...(anim ? [['p:dpadh', 'Fotograma'], ['p:arriba', 'Clave'], ['p:abajo', 'Reproducir']] : [['p:dpadv', 'Subir/bajar'], ['p:dpadh', 'Deshacer/rehacer']]),
      ['p:norte', 'Menú rápido'], ['p:start', 'Paneles'], ['p:select', 'Puntero'],
    ] };
  }
}
export { iconoPad };
