// Mando (v3.16): lee el mando conectado y avisa qué botón se apretó o soltó.
// Los botones se nombran por su LUGAR, no por su dibujo, así sirve para cualquier mando:
//   sur, este, oeste, norte  = los cuatro de la derecha (abajo, derecha, izquierda, arriba)
//   l1 r1 = gatillos superiores · l2 r2 = gatillos inferiores (analógicos, 0..1)
//   select = botón pequeño de la izquierda · start = el de la derecha
//   l3 r3 = apretar las palancas · arriba abajo izq der = cruceta · home · panel = panel táctil
// El estilo de los íconos (símbolos o letras) se elige solo según el mando, o a mano en Ajustes.
const KEY = 'nextco_mando';
export const BOTONES = ['sur', 'este', 'oeste', 'norte', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'l3', 'r3', 'arriba', 'abajo', 'izq', 'der', 'home', 'panel'];
export const DIRS = ['arriba', 'abajo', 'izq', 'der'];
export const PAD_DEF = { iconos: 'auto', sens: 1, invertirY: false, vibrar: true, zona: 0.18, panelVista: false };
const SIMBOLOS = { sur: '✕', este: '○', oeste: '□', norte: '△', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', select: 'SHARE', start: 'OPTIONS', l3: 'L3', r3: 'R3', panel: 'Panel táctil', home: 'Inicio' };
const LETRAS = { sur: 'A', este: 'B', oeste: 'X', norte: 'Y', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', select: 'Vista', start: 'Menú', l3: 'LS', r3: 'RS', panel: 'Panel', home: 'Inicio' };

function cargar() { try { return { ...PAD_DEF, ...(JSON.parse(localStorage.getItem(KEY)) || {}) }; } catch { return { ...PAD_DEF }; } }

class Mando {
  constructor() {
    this.prefs = cargar();
    this.conectado = false; this.activo = false; this.id = ''; this.indice = -1;
    this.b = Object.fromEntries(BOTONES.map(n => [n, false]));   // apretado ahora
    this.v = Object.fromEntries(BOTONES.map(n => [n, 0]));       // valor analógico
    this.lx = 0; this.ly = 0; this.rx = 0; this.ry = 0;          // palancas con zona muerta (y hacia abajo = +)
    this.oyentes = { down: new Set(), up: new Set(), nav: new Set(), activo: new Set(), conexion: new Set() };
    this._rep = {}; this._raf = 0; this._ult = 0; this._t0 = 0; this._ultBoton = {};
    if (typeof window === 'undefined') return;
    addEventListener('gamepadconnected', () => this.arrancar());
    addEventListener('gamepaddisconnected', () => setTimeout(() => this.revisarConexion(), 50));
    // tocar la pantalla o escribir en el teclado deja de lado el mando (los íconos vuelven a ser de dedo o ratón)
    addEventListener('pointerdown', (e) => { if (!this.activo || e.nxPad) return; if (e.pointerType === 'touch' || e.pointerType === 'pen' || (!this.conectado && e.pointerType === 'mouse')) this.ponerActivo(false); }, true);
    // Algunos sistemas convierten la cruceta y los botones del mando en teclas (flechas, Enter, Escape, "atrás").
    // Esas teclas repetidas no deben sacar del modo mando ni hacer la acción dos veces: se descartan.
    const DEL_MANDO = { ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izq', ArrowRight: 'der', Enter: 'sur', ' ': 'sur', Escape: 'este', GoBack: 'este', BrowserBack: 'este' };
    addEventListener('keydown', (e) => {
      if (!e.isTrusted || !this.conectado) return;
      // el botón central del mando: algunos sistemas no lo dan como botón sino como tecla "inicio"
      if (e.key === 'GoHome' || e.key === 'BrowserHome' || (e.key === 'Home' && this.activo)) {
        e.preventDefault(); e.stopImmediatePropagation();
        if (!e.repeat && performance.now() - (this._ultBoton.home || 0) > 300) { this._ultBoton.home = performance.now(); this.emit('down', 'home'); this.emit('up', 'home'); }
        return;
      }
      const b = DEL_MANDO[e.key], reciente = performance.now() - (this._ultBoton[b] || 0) < 160;
      if (/^Gamepad/.test(e.key) || e.key === 'Unidentified' || (b && (reciente || this.b[b]))) { e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    addEventListener('keydown', (e) => {
      if (!this.activo || !e.isTrusted || ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key) || /^Gamepad/.test(e.key) || e.key === 'Unidentified') return;
      this.ponerActivo(false);
    }, true);
    // el botón "atrás" del sistema (a veces lo manda el mando) no debe cerrar el editor
    addEventListener('popstate', () => { if (this.conectado) try { history.pushState({ nxMando: 1 }, ''); } catch { /* */ } });
    // algunos navegadores no avisan la conexión hasta que se aprieta algo: miramos cada tanto
    setInterval(() => { if (!this._raf && this.leer()) this.arrancar(); }, 1500);
  }
  on(tipo, fn) { this.oyentes[tipo].add(fn); return () => this.oyentes[tipo].delete(fn); }
  emit(tipo, ...a) { for (const fn of [...this.oyentes[tipo]]) { try { fn(...a); } catch (e) { console.error(e); } } }
  guardarPrefs() { try { localStorage.setItem(KEY, JSON.stringify(this.prefs)); } catch { /* */ } }
  ponerPref(k, v) { this.prefs[k] = v; this.guardarPrefs(); this.emit('conexion', this.conectado); }

  /** símbolos (cruz, círculo, cuadrado, triángulo) o letras (A B X Y) */
  get estilo() {
    if (this.prefs.iconos === 'simbolos' || this.prefs.iconos === 'letras') return this.prefs.iconos;
    return /054c|wireless controller/i.test(this.id) ? 'simbolos' : this.id ? 'letras' : 'simbolos';
  }
  etiqueta(n) { return (this.estilo === 'letras' ? LETRAS : SIMBOLOS)[n] || { arriba: '↑', abajo: '↓', izq: '←', der: '→' }[n] || n; }

  leer() {
    let lista = []; try { lista = [...(navigator.getGamepads?.() || [])]; } catch { return null; }
    const pads = lista.filter(p => p && p.connected !== false);
    return pads.find(p => p.index === this.indice) || pads.find(p => p.mapping === 'standard') || pads[0] || null;
  }
  arrancar() {
    if (this._raf) return;
    const tick = () => { this._raf = requestAnimationFrame(tick); try { this.sondear(); } catch (e) { console.error(e); } };
    this._raf = requestAnimationFrame(tick);
  }
  revisarConexion() {
    const p = this.leer();
    if (!p && this.conectado) {
      this.conectado = false; this.id = ''; this.indice = -1;
      for (const n of BOTONES) { if (this.b[n]) { this.b[n] = false; this.emit('up', n); } this.v[n] = 0; }
      this.lx = this.ly = this.rx = this.ry = 0;
      this.ponerActivo(false); this.emit('conexion', false);
    }
  }
  ponerActivo(on) {
    if (on === this.activo) return;
    this.activo = on;
    document.body.classList.toggle('pad-on', on);
    this.emit('activo', on);
  }
  zona(x, y) {   // zona muerta redonda, con la salida reescalada para no perder precisión
    const z = this.prefs.zona, m = Math.hypot(x, y);
    if (m < z) return [0, 0];
    const k = Math.min(1, (m - z) / (1 - z)) / m;
    return [x * k, y * k];
  }
  sondear() {
    if (document.hidden) return;
    const p = this.leer();
    if (!p) { this.revisarConexion(); if (!this.conectado) { cancelAnimationFrame(this._raf); this._raf = 0; } return; }
    if (!this.conectado || p.index !== this.indice) {
      this.conectado = true; this.id = p.id || 'mando'; this.indice = p.index;
      if (!this._historia) { this._historia = true; try { history.pushState({ nxMando: 1 }, ''); } catch { /* */ } }
      this.emit('conexion', true);
    }
    const now = performance.now(), B = p.buttons || [], A = p.axes || [];
    let mov = false;
    for (let i = 0; i < BOTONES.length; i++) {
      const n = BOTONES[i], bt = B[i];
      const val = bt ? (typeof bt === 'number' ? bt : (+bt.value || (bt.pressed ? 1 : 0))) : 0;
      const umbral = n === 'l2' || n === 'r2' ? 0.25 : 0.5;
      const on = val >= umbral || (bt?.pressed && n !== 'l2' && n !== 'r2');
      this.v[n] = val;
      if (on !== this.b[n]) {
        this.b[n] = on; mov = true; this._ultBoton[n] = now;
        if (on && !this.activo) this.ponerActivo(true);
        this.emit(on ? 'down' : 'up', n);
        if (DIRS.includes(n)) { if (on) { this._rep[n] = now + 380; this.emit('nav', n, false); } else delete this._rep[n]; }
      }
    }
    // cruceta mantenida: se repite
    for (const n of DIRS) if (this.b[n] && this._rep[n] && now >= this._rep[n]) { this._rep[n] = now + 95; this.emit('nav', n, true); }
    const [lx, ly] = this.zona(+A[0] || 0, +A[1] || 0), [rx, ry] = this.zona(+A[2] || 0, +A[3] || 0);
    this.lx = lx; this.ly = ly; this.rx = rx; this.ry = ry;
    if (lx || ly || rx || ry || this.v.l2 > 0.1 || this.v.r2 > 0.1) { mov = true; if (!this.activo) this.ponerActivo(true); }
    // la palanca izquierda también "salta" entre opciones como la cruceta (para menús)
    const dir = Math.hypot(lx, ly) > 0.6 ? (Math.abs(lx) > Math.abs(ly) ? (lx > 0 ? 'der' : 'izq') : (ly > 0 ? 'abajo' : 'arriba')) : null;
    if (dir !== this._palDir) { this._palDir = dir; if (dir) { this._palRep = now + 420; this.emit('nav', dir, false, true); } }
    else if (dir && now >= this._palRep) { this._palRep = now + 140; this.emit('nav', dir, true, true); }
    if (mov) this._ult = now;
  }
  /** vibración (si el mando y el navegador la tienen) */
  vibrar(fuerte = 0.6, debil = 0.4, ms = 120) {
    if (!this.prefs.vibrar || !this.activo) return;
    const p = this.leer(), a = p?.vibrationActuator;
    try { a?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, fuerte), weakMagnitude: Math.min(1, debil) })?.catch?.(() => {}); } catch { /* */ }
  }
  /** curva suave: movimientos chicos precisos, al fondo rápido */
  curva(v) { return Math.sign(v) * Math.pow(Math.abs(v), 1.6); }
}

export const mando = new Mando();
if (typeof window !== 'undefined') window.nxMando = mando;
