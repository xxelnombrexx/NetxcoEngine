// Piezas de interfaz para usar Nextco con mando (v3.16), compartidas por el editor y el juego:
//   iconoPad()  — íconos propios de cada botón (dibujos geométricos simples, sin logos ni marcas)
//   Foco        — saltar entre botones, listas y deslizadores con la cruceta, como en una consola
//   Puntero     — puntero libre movido con la palanca; "toca" y arrastra igual que un dedo o un ratón
//   Rueda       — menú circular (se elige con la palanca)
//   abrirOpciones() — lista grande para elegir una opción de un <select> sin el menú del sistema
import { mando } from '../core/gamepad.js';

export const PAD_ID = 91;   // número de puntero de los toques que hace el mando
const NS = 'http://www.w3.org/2000/svg';
const z = () => parseFloat(document.documentElement.style.zoom) || 1;

// ------------------------------------------------------------------ íconos
function svg(w, h, titulo) {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('width', w); s.setAttribute('height', h);
  s.setAttribute('class', 'pad-ico'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', titulo);
  const t = document.createElementNS(NS, 'title'); t.textContent = titulo; s.append(t);
  return s;
}
function el(s, tag, attrs) { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) { if (k === 'fill' && v === FONDO) e.setAttribute('style', 'fill:var(--padbg,#1f2024)'); else e.setAttribute(k, v); } s.append(e); return e; }
function texto(s, x, y, txt, tam = 8) { const t = el(s, 'text', { x, y, 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-size': tam, 'font-weight': '700', 'font-family': 'system-ui,sans-serif', fill: '#f4f4f4' }); t.textContent = txt; return t; }
const FONDO = '#1f2024', TRAZO = '#f4f4f4';

/** ícono de un botón del mando. n: sur este oeste norte l1 r1 l2 r2 ls rs l3 r3 dpad arriba abajo izq der dpadv dpadh select start panel home */
export function iconoPad(n, estilo = mando.estilo) {
  const tit = mando.etiqueta(n.replace(/^(ls|rs)$/, (m) => m === 'ls' ? 'l3' : 'r3')) || n;
  if (['sur', 'este', 'oeste', 'norte'].includes(n)) {
    const s = svg(16, 16, { ls: '', rs: '' }[n] ?? tit);
    el(s, 'circle', { cx: 8, cy: 8, r: 7.4, fill: FONDO });
    if (estilo === 'letras') texto(s, 8, 8.4, mando.etiqueta(n), 8.5);
    else if (n === 'sur') { el(s, 'path', { d: 'M5 5l6 6M11 5l-6 6', stroke: TRAZO, 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none' }); }
    else if (n === 'este') el(s, 'circle', { cx: 8, cy: 8, r: 3.3, stroke: TRAZO, 'stroke-width': 1.5, fill: 'none' });
    else if (n === 'oeste') el(s, 'rect', { x: 5, y: 5, width: 6, height: 6, stroke: TRAZO, 'stroke-width': 1.4, fill: 'none', rx: 0.4 });
    else el(s, 'path', { d: 'M8 4.4L11.6 10.6H4.4Z', stroke: TRAZO, 'stroke-width': 1.4, 'stroke-linejoin': 'round', fill: 'none' });
    return s;
  }
  if (['l1', 'r1', 'l2', 'r2'].includes(n)) {
    const s = svg(22, 16, tit), gat = n.endsWith('2');
    el(s, 'path', { d: gat ? 'M2 15V7Q2 1.5 11 1.5Q20 1.5 20 7V15Z' : 'M1.5 13V6Q1.5 3 4.5 3H17.5Q20.5 3 20.5 6V13Z', fill: FONDO });
    texto(s, 11, gat ? 9 : 8.2, mando.etiqueta(n), 7);
    return s;
  }
  if (['ls', 'rs', 'l3', 'r3'].includes(n)) {
    const s = svg(16, 16, n === 'ls' ? 'Palanca izquierda' : n === 'rs' ? 'Palanca derecha' : tit);
    el(s, 'circle', { cx: 8, cy: 8, r: 7.4, fill: FONDO });
    el(s, 'circle', { cx: 8, cy: 8, r: 4.6, fill: n.endsWith('3') ? TRAZO : 'none', stroke: TRAZO, 'stroke-width': 1.1 });
    texto(s, 8, 8.4, n[0].toUpperCase(), 6.5).setAttribute('fill', n.endsWith('3') ? FONDO : TRAZO);
    return s;
  }
  if (['dpad', 'arriba', 'abajo', 'izq', 'der', 'dpadv', 'dpadh'].includes(n)) {
    const s = svg(16, 16, { dpad: 'Cruceta', arriba: 'Cruceta arriba', abajo: 'Cruceta abajo', izq: 'Cruceta izquierda', der: 'Cruceta derecha', dpadv: 'Cruceta arriba y abajo', dpadh: 'Cruceta izquierda y derecha' }[n]);
    el(s, 'path', { d: 'M5.6 1h4.8v4.6H15v4.8h-4.6V15H5.6v-4.6H1V5.6h4.6z', fill: FONDO });
    const on = { arriba: ['M8 2.4L9.6 4.6H6.4Z'], abajo: ['M8 13.6L9.6 11.4H6.4Z'], izq: ['M2.4 8L4.6 6.4V9.6Z'], der: ['M13.6 8L11.4 6.4V9.6Z'] };
    const marcar = n === 'dpad' ? [] : n === 'dpadv' ? [...on.arriba, ...on.abajo] : n === 'dpadh' ? [...on.izq, ...on.der] : on[n];
    for (const d of n === 'dpad' ? [...on.arriba, ...on.abajo, ...on.izq, ...on.der] : marcar) el(s, 'path', { d, fill: TRAZO, opacity: n === 'dpad' ? 0.55 : 1 });
    return s;
  }
  if (n === 'select' || n === 'start') {
    const t = mando.etiqueta(n), w = Math.max(18, t.length * 4.6 + 6), s = svg(w, 16, t);
    el(s, 'rect', { x: 0.5, y: 3.5, width: w - 1, height: 9, rx: 4.5, fill: FONDO });
    texto(s, w / 2, 8.2, t.toUpperCase(), 5.6);
    return s;
  }
  if (n === 'panel') {
    const s = svg(24, 16, 'Panel táctil');
    el(s, 'rect', { x: 1, y: 2, width: 22, height: 12, rx: 2.5, fill: FONDO });
    el(s, 'rect', { x: 3.5, y: 4.2, width: 17, height: 7.6, rx: 1.5, fill: 'none', stroke: TRAZO, 'stroke-width': 0.8, opacity: 0.7 });
    el(s, 'circle', { cx: 12, cy: 8, r: 1.5, fill: TRAZO });
    return s;
  }
  const s = svg(16, 16, tit); el(s, 'circle', { cx: 8, cy: 8, r: 7, fill: FONDO }); texto(s, 8, 8.4, '⌂', 8); return s;
}
export const iconoHTML = (n) => iconoPad(n).outerHTML;
/** "✕ Saltar  □ Usar" como elementos (para leyendas del juego y la barra de estado) */
export function leyenda(pares) {
  const frag = document.createDocumentFragment();
  for (const [bs, txt] of pares) {
    const s = document.createElement('span'); s.className = 'pad-k';
    [].concat(bs).forEach((b, i) => {
      if (i) { const o = document.createElement('i'); o.className = 'pad-o'; o.textContent = '/'; s.append(o); }
      String(b).split('+').forEach((c, j) => { if (j) { const m = document.createElement('i'); m.className = 'pad-mas'; m.textContent = '+'; s.append(m); } s.append(iconoPad(c)); });
    });
    const t = document.createElement('span'); t.textContent = txt; s.append(t); frag.append(s);
  }
  return frag;
}

// ------------------------------------------------------------------ eventos sintéticos
const capturas = new Map();   // captura de puntero emulada para los toques del mando
if (typeof Element !== 'undefined' && !Element.prototype._nxPad) {
  const P = Element.prototype, set = P.setPointerCapture, rel = P.releasePointerCapture, has = P.hasPointerCapture;
  P.setPointerCapture = function (id) { if (id === PAD_ID) { capturas.set(id, this); return; } return set.call(this, id); };
  P.releasePointerCapture = function (id) { if (id === PAD_ID) { if (capturas.get(id) === this) capturas.delete(id); return; } return rel.call(this, id); };
  P.hasPointerCapture = function (id) { if (id === PAD_ID) return capturas.get(id) === this; return has.call(this, id); };
  P._nxPad = true;
}
/** teclas modificadoras que acompañan a los toques del mando (R1 = Mayús para sumar a la selección) */
export const modsPad = { shift: false, ctrl: false, alt: false };
function ev(Clase, tipo, x, y, extra = {}) {
  const e = new Clase(tipo, { clientX: x, clientY: y, screenX: x, screenY: y, bubbles: true, cancelable: true, composed: true, view: window, shiftKey: modsPad.shift, ctrlKey: modsPad.ctrl, altKey: modsPad.alt, ...(Clase === PointerEvent ? { pointerId: PAD_ID, pointerType: 'mouse', isPrimary: true, width: 1, height: 1 } : {}), ...extra });
  Object.defineProperty(e, 'nxPad', { value: true });
  return e;
}
const PRESION = (b) => (b ? 0.5 : 0);
/** toque completo (bajar, subir y clic) sobre un elemento */
export function tocarElemento(t, x, y) {
  if (!t?.isConnected) return;
  t.dispatchEvent(ev(PointerEvent, 'pointerover', x, y)); t.dispatchEvent(ev(PointerEvent, 'pointerdown', x, y, { button: 0, buttons: 1, pressure: 0.5 }));
  t.dispatchEvent(ev(MouseEvent, 'mousedown', x, y, { button: 0, buttons: 1 }));
  if (!t.isConnected) return;
  t.dispatchEvent(ev(PointerEvent, 'pointerup', x, y, { button: 0, buttons: 0 })); t.dispatchEvent(ev(MouseEvent, 'mouseup', x, y, { button: 0 }));
  if (t.isConnected) t.dispatchEvent(ev(MouseEvent, 'click', x, y, { button: 0, detail: 1 }));
  capturas.delete(PAD_ID);
}
function scrollable(p, eje = 'y') {
  const cs = getComputedStyle(p), o = eje === 'y' ? cs.overflowY : cs.overflowX;
  return (o === 'auto' || o === 'scroll') && (eje === 'y' ? p.scrollHeight > p.clientHeight + 1 : p.scrollWidth > p.clientWidth + 1);
}
export function contenedorScroll(e, eje = 'y') { for (let p = e; p && p !== document.documentElement; p = p.parentElement) if (p.nodeType === 1 && scrollable(p, eje)) return p; return null; }

// ------------------------------------------------------------------ foco (cruceta entre controles)
const SEL = 'button,[role=button],[role=tab],[role=menuitem],a[href],input:not([type=hidden]),select,textarea,summary,canvas,.mi,.mt,.wsb,.hrow,.h-eye,.h-tri,.lz-capa,.lz-ch,.ae-row,.tp-layer,.hub-card,.uroot,.ws-badge,.rd-chk,.sb-stats,.inv-slot,.gb-head,.pf-cats button,.ne-sock,[tabindex]:not([tabindex="-1"])';
// capas que se quedan con el foco mientras están abiertas (de la más importante a la menos)
const CAPAS = ['#pad-opciones', '#pad-color', '#pad-ayuda', '.nx-dialogo', '.nx-modal', '#menu-drop', '#hub', '#prefs', '#monitor', '#console', '.ae-pop', '#inv', '#pause-menu', '#overlay'];
const visibleEl = (e) => e && e.isConnected && !e.classList.contains('hidden') && getComputedStyle(e).display !== 'none' && getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0;
function cortar(a, b) { const l = Math.max(a.left, b.left), t = Math.max(a.top, b.top), r = Math.min(a.right, b.right), bt = Math.min(a.bottom, b.bottom); return r > l && bt > t ? { left: l, top: t, right: r, bottom: bt, width: r - l, height: bt - t } : null; }

export class Foco {
  constructor({ raiz = null, ignorar = '#pad-foco,#pad-foco-juego,#pad-puntero,#pad-rueda,#statusbar .sb-keys', onCanvas = null, id = 'pad-foco' } = {}) {
    this.raiz = raiz; this.ignorar = ignorar; this.onCanvas = onCanvas;
    this.actual = null; this.recuerdo = new WeakMap();
    this.marco = document.createElement('div'); this.marco.id = id; this.marco.className = 'hidden';
    document.body.append(this.marco);
    this._cambio = 0;
  }
  capa() {
    for (const s of CAPAS) { const all = [...document.querySelectorAll(s)].filter(visibleEl); if (all.length) return all.at(-1); }
    return (typeof this.raiz === 'function' ? this.raiz() : this.raiz) || document.body;
  }
  esCapaModal(c = this.capa()) { return CAPAS.some(s => c.matches?.(s)); }
  /** controles alcanzables de la capa (también los que quedaron fuera del panel y se pueden desplazar) */
  candidatos(capa = this.capa()) {
    const vw = innerWidth, vh = innerHeight, cache = new Map(), out = [];
    const clip = (p) => {   // rectángulo visible de un contenedor (null = no corta)
      if (cache.has(p)) return cache.get(p);
      const cs = getComputedStyle(p); const v = cs.overflowX !== 'visible' || cs.overflowY !== 'visible' ? p.getBoundingClientRect() : null;
      cache.set(p, v); return v;
    };
    const lim = this.limite && this.limite.isConnected && !this.esCapaModal(capa) && capa.contains(this.limite) ? this.limite : null;
    for (const e of (lim || capa).querySelectorAll(SEL)) {
      if (e.disabled || e.closest(this.ignorar) || e.closest('.hidden,[aria-hidden="true"],[inert]')) continue;
      if (e.tagName !== 'BUTTON' && e.parentElement?.closest('button')) continue;   // lo que va dentro de un botón (la muestra de un pincel) es parte del botón
      if (e.tagName === 'INPUT' && e.closest('label') && e.type !== 'range' && e.type !== 'text' && e.type !== 'number' && e.type !== 'search') { /* el input dentro de su etiqueta: se usa la etiqueta entera */ }
      const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue;
      if (e.checkVisibility && !e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
      let vis = { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }, porScroll = false;
      for (let p = e.parentElement; p && p !== document.body && vis; p = p.parentElement) {
        const c = clip(p); if (!c) continue;
        const cut = cortar(vis, c);
        if (!cut) { if (scrollable(p) || scrollable(p, 'x')) { porScroll = cortar(c, { left: 0, top: 0, right: vw, bottom: vh }) ? p : false; } vis = null; break; }
        vis = cut;
      }
      if (vis) vis = cortar(vis, { left: 0, top: 0, right: vw, bottom: vh });
      if (vis) {
        const hit = document.elementFromPoint((vis.left + vis.right) / 2, (vis.top + vis.bottom) / 2);
        if (!hit || !(hit === e || e.contains(hit) || hit.contains(e) && hit.closest('label'))) continue;
        out.push({ e, r });
      } else if (porScroll) out.push({ e, r, porScroll });
    }
    return out;
  }
  valido(e) { return e?.isConnected && this.capa().contains(e) && this.candidatos().some(c => c.e === e); }
  poner(e, { scroll = true } = {}) {
    if (this.actual === e) return;
    this.actual = e; this._cambio = performance.now();
    if (e) this._firma = this.firma(e);
    if (e) { this.recuerdo.set(this.capa(), e); if (scroll) try { e.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* */ } }
    this.dibujar();
  }
  primero(capa = this.capa()) {
    const recordado = this.recuerdo.get(capa); const C = this.candidatos(capa);
    if (recordado && C.some(c => c.e === recordado)) return recordado;
    const en = C.filter(c => !c.porScroll);
    // en un diálogo o menú, el botón principal; si no, el de más arriba a la izquierda
    const pri = en.find(c => c.e.matches('[data-pad-inicio]')) || en.find(c => c.e.matches('.primary,.pri,.on.primary'));
    return (pri || en.sort((a, b) => (a.r.top - b.r.top) * 2 + (a.r.left - b.r.left))[0] || C[0])?.e || null;
  }
  /** salta al control más cercano en esa dirección */
  mover(dir) {
    const capa = this.capa();
    if (!this.actual || !capa.contains(this.actual) || !this.actual.isConnected) { this.poner(this.primero(capa)); return !!this.actual; }
    const C = this.candidatos(capa), a = this.actual.getBoundingClientRect();
    const acx = (a.left + a.right) / 2, acy = (a.top + a.bottom) / 2;
    let mejor = null, ms = Infinity;
    for (const estricto of [true, false]) {
    for (const c of C) {
      if (c.e === this.actual || c.e.contains(this.actual) || this.actual.contains(c.e)) continue;
      const r = c.r, cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2;
      // primero, solo los que quedan enteros hacia ese lado; si no hay, los que tienen el centro hacia ese lado
      // (si se montan un poco, como en una barra apretada, vale que su centro ya quede del otro lado del borde)
      if (estricto && (dir === 'abajo' ? r.top < a.bottom - 4 && cy <= a.bottom : dir === 'arriba' ? r.bottom > a.top + 4 && cy >= a.top : dir === 'der' ? r.left < a.right - 4 && cx <= a.right : r.right > a.left + 4 && cx >= a.left)) continue;
      let prim, gap, orto, ovl;
      if (dir === 'abajo' || dir === 'arriba') {
        prim = dir === 'abajo' ? cy - acy : acy - cy; if (prim < 4) continue;
        gap = Math.max(0, dir === 'abajo' ? r.top - a.bottom : a.top - r.bottom);
        ovl = Math.min(a.right, r.right) - Math.max(a.left, r.left); orto = ovl > 0 ? 0 : -ovl;
      } else {
        prim = dir === 'der' ? cx - acx : acx - cx; if (prim < 4) continue;
        gap = Math.max(0, dir === 'der' ? r.left - a.right : a.left - r.right);
        ovl = Math.min(a.bottom, r.bottom) - Math.max(a.top, r.top); orto = ovl > 0 ? 0 : -ovl;
      }
      const s = gap + prim * 0.25 + orto * 2.5 + Math.abs(dir === 'abajo' || dir === 'arriba' ? cx - acx : cy - acy) * 0.12 + (c.porScroll ? 30 : 0);
      if (s < ms) { ms = s; mejor = c.e; }
    }
    if (mejor) break;
    }
    if (mejor) { this.poner(mejor); return true; }
    return false;
  }
  /** control anterior/siguiente en orden de lectura dentro de un panel (como Tab) */
  ordenados(cont, capa = this.capa()) {
    const C = this.candidatos(capa).filter(c => !cont || cont.contains(c.e));
    const fila = (r) => Math.round((r.top + r.bottom) / 2 / 14);
    return C.sort((a, b) => (fila(a.r) - fila(b.r)) || (a.r.left - b.r.left));
  }
  /** en una columna (inspector, jerarquía): ↑↓ van a la fila de arriba o de abajo, sin saltarse ninguna
   *  (como recorrer una lista en el sistema); dentro de la fila se elige el control más cercano en horizontal */
  fila(dir, cont = null) {
    const a = this.actual; if (!a || !a.isConnected) return false;
    const r0 = a.getBoundingClientRect(), cx0 = (r0.left + r0.right) / 2, abajo = dir === 'abajo';
    const C = this.candidatos().filter(c => c.e !== a && !c.e.contains(a) && !a.contains(c.e) && (!cont || cont.contains(c.e)));
    const fuera = C.filter(c => abajo ? c.r.top >= r0.top + Math.min(r0.height, 16) * 0.6 && (c.r.top + c.r.bottom) / 2 > r0.bottom - 2
                                     : c.r.bottom <= r0.bottom - Math.min(r0.height, 16) * 0.6 && (c.r.top + c.r.bottom) / 2 < r0.top + 2);
    if (!fuera.length) return false;
    const borde = abajo ? Math.min(...fuera.map(c => c.r.top)) : Math.max(...fuera.map(c => c.r.bottom));
    const fila = fuera.filter(c => abajo ? c.r.top < borde + 9 : c.r.bottom > borde - 9);
    const dx = (c) => c.r.left <= cx0 && c.r.right >= cx0 ? 0 : Math.min(Math.abs(c.r.left - cx0), Math.abs(c.r.right - cx0));
    fila.sort((p, q) => dx(p) - dx(q) || p.r.left - q.r.left);
    this.poner(fila[0].e); return true;
  }
  siguiente(d, cont) {
    const L = this.ordenados(cont); if (!L.length) return false;
    const i = L.findIndex(c => c.e === this.actual);
    const k = i < 0 ? (d > 0 ? 0 : L.length - 1) : Math.max(0, Math.min(L.length - 1, i + d));
    if (L[k].e === this.actual) return false;
    this.poner(L[k].e); return true;
  }
  /** los deslizadores, listas y números cambian con izquierda/derecha */
  /** ¿el control está en una barra horizontal (varias cosas en fila, poca altura)? Ahí ←→ recorren la barra
   *  y los valores (deslizador, número, lista) se cambian con ↑↓; en las columnas es al revés. */
  enBarra(e = this.actual) {
    if (!e) return false;
    if (e._nxBarra !== undefined && e._nxBarraT > performance.now() - 1500) return e._nxBarra;
    let r = false;
    for (let p = e.parentElement, k = 0; p && k < 4 && p !== document.body; p = p.parentElement, k++) {
      const cs = getComputedStyle(p); if (!/flex/.test(cs.display) || /column/.test(cs.flexDirection)) continue;
      const b = p.getBoundingClientRect(); if (b.height > 64 || b.width < b.height * 3) continue;
      const n = [...p.querySelectorAll(SEL)].filter(x => x.offsetWidth > 0 && !x.disabled).length;
      if (n >= 4) { r = true; break; }
    }
    e._nxBarra = r; e._nxBarraT = performance.now();
    return r;
  }
  ajustable(e = this.actual) { return !!e && ((e.tagName === 'INPUT' && ['range', 'number'].includes(e.type)) || e.tagName === 'SELECT'); }
  ajustar(dir, rapido = false) {
    const e = this.actual; if (!this.ajustable(e)) return false;
    const s = dir === 'der' || dir === 'arriba' ? 1 : -1;
    if (e.tagName === 'SELECT') {
      const ops = [...e.options]; let i = e.selectedIndex;
      for (let k = 0; k < ops.length; k++) { i = (i + s + ops.length) % ops.length; if (!ops[i].disabled && ops[i].value !== '*') break; }
      if (i === e.selectedIndex) return true;
      e.selectedIndex = i; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    }
    const min = e.min === '' ? -Infinity : +e.min, max = e.max === '' ? Infinity : +e.max;
    let paso = e.step === 'any' || !e.step ? (isFinite(max - min) ? (max - min) / 100 : 1) : +e.step;
    if (e.type === 'range' && isFinite(max - min) && (max - min) / paso > 60) paso *= rapido ? 4 : 2;
    const v0 = e.value === '' ? (isFinite(min) ? min : 0) : +e.value, v = Math.min(max, Math.max(min, v0 + s * paso));
    // sin colas de decimales (1.9000000000000001 → 1.9): tantos decimales como el paso
    const dec = Math.min(6, Math.max((String(paso).split('.')[1] || '').length, e.step === 'any' || !e.step ? 3 : 0));
    e.value = String(+v.toFixed(dec));
    e.dispatchEvent(new Event('input', { bubbles: true }));
    clearTimeout(this._chT); this._chT = setTimeout(() => e.isConnected && e.dispatchEvent(new Event('change', { bubbles: true })), 260);
    return true;
  }
  /** ✕ sobre el control elegido */
  activar() {
    const e = this.actual; if (!e?.isConnected) return false;
    const r = e.getBoundingClientRect(), x = (r.left + r.right) / 2, y = (r.top + r.bottom) / 2;
    if (e.tagName === 'SELECT') { abrirOpciones(e); return true; }
    if (e.tagName === 'INPUT' && ['text', 'number', 'search', 'email', 'url', 'password'].includes(e.type) || e.tagName === 'TEXTAREA') { e.focus(); return true; }
    if (e.tagName === 'INPUT' && e.type === 'range') return true;
    if (e.tagName === 'INPUT' && e.type === 'color') { abrirColor(e); return true; }
    if (e.tagName === 'INPUT' && ['checkbox', 'radio', 'file'].includes(e.type)) { e.click(); return true; }
    if (e.tagName === 'SUMMARY') { e.click(); return true; }
    if (e.tagName === 'CANVAS') { this.onCanvas?.(e, x, y); return true; }
    tocarElemento(e, x, y);
    return true;
  }
  desplazar(dx, dy) {
    const base = this.actual || this.capa();
    const sy = dy && contenedorScroll(base, 'y'), sx = dx && contenedorScroll(base, 'x');
    if (sy) sy.scrollTop += dy; if (sx) sx.scrollLeft += dx;
    if (sy || sx) this.dibujar();
  }
  dibujar() {
    const e = this.actual, m = this.marco;
    if (!e?.isConnected || !this.visible) { m.classList.add('hidden'); return; }
    const r = e.getBoundingClientRect(), k = z();
    if (r.width < 1) { m.classList.add('hidden'); return; }
    m.classList.remove('hidden');
    Object.assign(m.style, { left: (r.left - 3) / k + 'px', top: (r.top - 3) / k + 'px', width: (r.width + 6) / k + 'px', height: (r.height + 6) / k + 'px' });
    // cartelito con lo que hace ✕ (como "Pulse 1 para editar" en el sistema)
    const pares = this.tip?.(e) || null, clave = pares ? JSON.stringify(pares) + mando.estilo : '';
    if (clave !== this._tipK) {
      this._tipK = clave; this._tipEl?.remove(); this._tipEl = null;
      if (pares) { this._tipEl = document.createElement('span'); this._tipEl.className = 'pf-tip'; this._tipEl.append(leyenda(pares)); m.append(this._tipEl); }
    }
    if (this._tipEl) {
      this._tipEl.classList.toggle('arriba', r.bottom + 26 > innerHeight - 24);
      // que no se salga por los lados de la pantalla
      const hw = this._tipEl.offsetWidth * k / 2, cx = (r.left + r.right) / 2;
      const dx = cx - hw < 4 ? 4 - (cx - hw) : cx + hw > innerWidth - 4 ? innerWidth - 4 - (cx + hw) : 0;
      this._tipEl.style.marginLeft = dx / k + 'px';
    }
  }
  mostrar(on) { this.visible = on; if (on && !this.actual) this.poner(this.primero()); this.dibujar(); }
  /** dónde está un control (para reencontrarlo si el panel se vuelve a dibujar: p. ej. el inspector al cambiar un valor) */
  firma(e) {
    const base = this.limite && this.limite.isConnected && this.limite.contains(e) ? this.limite : this.capa();
    let sc = null; for (let p = e.parentElement; p && p !== base.parentElement; p = p.parentElement) if (scrollable(p)) { sc = p; break; }
    const T = [...base.querySelectorAll(SEL)];
    return { base, i: T.indexOf(e), n: T.length, sc, top: sc?.scrollTop || 0, txt: (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().slice(0, 30), tag: e.tagName + (e.type || '') };
  }
  reencontrar() {
    const f = this._firma; if (!f || !f.base.isConnected) return null;
    if (f.sc?.isConnected && Math.abs(f.sc.scrollTop - f.top) > 1) f.sc.scrollTop = f.top;
    const T = [...f.base.querySelectorAll(SEL)], ok = (e) => e && e.tagName + (e.type || '') === f.tag;
    if (T.length === f.n && ok(T[f.i])) return T[f.i];
    // la lista cambió de largo (apareció o se fue una sección): el más cercano en orden con el mismo tipo y texto
    let mejor = null, d = Infinity;
    T.forEach((e, i) => { if (!ok(e)) return; const t = (e.getAttribute('aria-label') || e.title || e.textContent || '').trim().slice(0, 30), dd = Math.abs(i - f.i) + (t === f.txt ? 0 : 6); if (dd < d) { d = dd; mejor = e; } });
    return d < 12 ? mejor : null;
  }
  revisar() {
    if (!this.visible) return;
    const capa = this.capa();
    if (this._capa !== capa) { this._capa = capa; this.actual = null; this.poner(this.primero(capa), { scroll: false }); return; }
    if (!this.actual || !this.actual.isConnected || !capa.contains(this.actual) || this.actual.closest('.hidden') || this.actual.disabled) {
      const viejo = this._ultRect; this.actual = null;
      const otra = this.reencontrar();
      if (otra && capa.contains(otra) && this.candidatos(capa).some(c => c.e === otra)) this.poner(otra, { scroll: true });
      else if (viejo) {
        const C = this.candidatos(capa).filter(c => !c.porScroll); let mejor = null, d = Infinity;
        for (const c of C) { const dd = Math.hypot((c.r.left + c.r.right) / 2 - viejo.x, (c.r.top + c.r.bottom) / 2 - viejo.y); if (dd < d) { d = dd; mejor = c.e; } }
        this.poner(mejor || this.primero(capa), { scroll: false });
      } else this.poner(this.primero(capa), { scroll: false });
    }
    if (this.actual) { const r = this.actual.getBoundingClientRect(); this._ultRect = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }; }
    this.dibujar();
  }
}

// ------------------------------------------------------------------ puntero libre
export class Puntero {
  constructor() {
    this.x = innerWidth / 2; this.y = innerHeight / 2; this.visible = false;
    this.botones = 0; this.blanco = null; this.sobre = null; this.slider = null;
    this.el = document.createElement('div'); this.el.id = 'pad-puntero'; this.el.className = 'hidden';
    this.el.innerHTML = '<svg viewBox="0 0 20 24" width="20" height="24" aria-hidden="true"><path d="M2 2L2 19L6.6 14.8L9.6 21.6L12.6 20.3L9.6 13.6L16 13.4Z" fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.body.append(this.el);
  }
  mostrar(on) { this.visible = on; this.el.classList.toggle('hidden', !on); if (on) this.colocar(this.x, this.y); else if (this.botones) this.soltarTodo(); }
  colocar(x, y) {
    this.x = Math.max(0, Math.min(innerWidth - 1, x)); this.y = Math.max(0, Math.min(innerHeight - 1, y));
    const k = z(); this.el.style.transform = `translate(${this.x / k}px,${this.y / k}px)`;
  }
  debajo() { return document.elementFromPoint(this.x, this.y); }
  /** lleva el puntero a un lugar exacto (panel táctil, saltos entre controles) */
  irA(x, y) { this.mover(x - this.x, y - this.y, true); }
  mover(dx, dy, forzar = false) {
    if (!dx && !dy && !forzar) return;
    this.colocar(this.x + dx, this.y + dy);
    if (this.slider) { this.arrastrarSlider(); return; }
    const t = capturas.get(PAD_ID) || this.debajo(); if (!t) return;
    const bajo = this.debajo();
    if (bajo !== this.sobre) { this.sobre?.isConnected && this.sobre.dispatchEvent(ev(PointerEvent, 'pointerout', this.x, this.y)); bajo?.dispatchEvent(ev(PointerEvent, 'pointerover', this.x, this.y)); this.sobre = bajo; }
    t.dispatchEvent(ev(PointerEvent, 'pointermove', this.x, this.y, { button: -1, buttons: this.botones, pressure: this.presion ?? PRESION(this.botones), movementX: dx, movementY: dy }));
    t.dispatchEvent(ev(MouseEvent, 'mousemove', this.x, this.y, { buttons: this.botones, movementX: dx, movementY: dy }));
  }
  /** b: 0 izquierdo (✕), 1 central, 2 derecho (○) */
  presionar(b = 0, presion = 0.5) {
    const t = this.debajo(); if (!t) return;
    const mask = { 0: 1, 1: 4, 2: 2 }[b];
    if (this.botones & mask) return;
    this.botones |= mask; this.presion = presion;
    if (b === 0 && t.tagName === 'INPUT' && t.type === 'range') { this.slider = t; this.arrastrarSlider(); return; }
    if (b === 0 && (t.tagName === 'SELECT' || (t.tagName === 'INPUT' && t.type === 'color'))) { this._select = t; return; }
    this.blanco = t;
    t.dispatchEvent(ev(PointerEvent, 'pointerdown', this.x, this.y, { button: b, buttons: this.botones, pressure: presion }));
    t.dispatchEvent(ev(MouseEvent, 'mousedown', this.x, this.y, { button: b, buttons: this.botones }));
    if (b === 0 && (t.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=file]),textarea'))) t.focus();
  }
  soltar(b = 0) {
    const mask = { 0: 1, 1: 4, 2: 2 }[b];
    if (!(this.botones & mask)) return;
    this.botones &= ~mask;
    if (b === 0 && this.slider) { this.slider.dispatchEvent(new Event('change', { bubbles: true })); this.slider = null; return; }
    if (b === 0 && this._select) { const s = this._select; this._select = null; if (s.isConnected && this.debajo() === s) (s.tagName === 'SELECT' ? abrirOpciones : abrirColor)(s); return; }
    const t = capturas.get(PAD_ID) || this.debajo();
    if (t) {
      t.dispatchEvent(ev(PointerEvent, 'pointerup', this.x, this.y, { button: b, buttons: this.botones }));
      t.dispatchEvent(ev(MouseEvent, 'mouseup', this.x, this.y, { button: b, buttons: this.botones }));
      const bajo = this.debajo(), ini = this.blanco;
      if (b === 0 && bajo && ini && (bajo === ini || ini.contains(bajo) || bajo.contains(ini))) { const c = ini.contains(bajo) ? bajo : ini; c.isConnected && c.dispatchEvent(ev(MouseEvent, 'click', this.x, this.y, { button: 0, detail: 1 })); }
      if (b === 2 && bajo) bajo.dispatchEvent(ev(MouseEvent, 'contextmenu', this.x, this.y, { button: 2 }));
      if (b === 0 && bajo?.matches?.('input[type=checkbox],input[type=radio],input[type=color]') && bajo !== ini) bajo.click();
    }
    if (!this.botones) { capturas.delete(PAD_ID); this.blanco = null; }
  }
  soltarTodo() { for (const b of [0, 1, 2]) this.soltar(b); }
  arrastrarSlider() {
    const s = this.slider; if (!s?.isConnected) { this.slider = null; return; }
    const r = s.getBoundingClientRect(), min = +s.min || 0, max = s.max === '' ? 100 : +s.max, f = Math.max(0, Math.min(1, (this.x - r.left) / Math.max(1, r.width)));
    const paso = s.step === 'any' || !s.step ? 0 : +s.step; let v = min + f * (max - min); if (paso) v = Math.round((v - min) / paso) * paso + min;
    if (String(v) !== s.value) { s.value = String(+v.toFixed(4)); s.dispatchEvent(new Event('input', { bubbles: true })); }
  }
  rueda(dx, dy) {
    const t = this.debajo(); if (!t) return;
    const e = ev(WheelEvent, 'wheel', this.x, this.y, { deltaX: dx, deltaY: dy, deltaMode: 0 });
    t.dispatchEvent(e);
    if (!e.defaultPrevented) { const sy = dy && contenedorScroll(t, 'y'), sx = dx && contenedorScroll(t, 'x'); if (sy) sy.scrollTop += dy; if (sx) sx.scrollLeft += dx; }
  }
}

// ------------------------------------------------------------------ rueda (menú circular)
export class Rueda {
  constructor() {
    this.el = document.createElement('div'); this.el.id = 'pad-rueda'; this.el.className = 'hidden';
    document.body.append(this.el); this.items = []; this.sel = -1; this.abierta = false;
  }
  abrir(items, { titulo = '', onCerrar = null } = {}) {
    this.items = items.filter(Boolean).slice(0, 12); this.sel = -1; this.abierta = true; this.onCerrar = onCerrar; this.titulo = titulo;
    const n = this.items.length, R = n > 8 ? 108 : 96;
    this.el.replaceChildren();
    const disco = document.createElement('div'); disco.className = 'pr-disco'; this.el.append(disco);
    this.botones = this.items.map((it, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      const b = document.createElement('div'); b.className = 'pr-it' + (it.off ? ' off' : '');
      b.style.transform = `translate(${Math.cos(a) * R}px,${Math.sin(a) * R}px)`;
      const ic = document.createElement('i'); if (it.color) { ic.className = 'pr-color'; ic.style.background = it.color; } else ic.textContent = it.icono || '•';
      const t = document.createElement('span'); t.textContent = it.label;
      b.append(ic, t); this.el.append(b); return b;
    });
    this.centro = document.createElement('div'); this.centro.className = 'pr-centro'; this.el.append(this.centro);
    this.el.classList.remove('hidden'); this.pintar();
  }
  apuntar(x, y) {   // palanca: elige el más cercano a la dirección
    if (Math.hypot(x, y) < 0.5 || !this.items.length) return;
    const n = this.items.length, a = Math.atan2(y, x) + Math.PI / 2, i = ((Math.round(a / (Math.PI * 2) * n) % n) + n) % n;
    if (i !== this.sel) { this.sel = i; this.pintar(); }
  }
  mover(dir) { const n = this.items.length; if (!n) return; this.sel = this.sel < 0 ? 0 : (this.sel + (dir === 'der' || dir === 'abajo' ? 1 : -1) + n) % n; this.pintar(); }
  pintar() {
    this.botones.forEach((b, i) => b.classList.toggle('sel', i === this.sel));
    const it = this.items[this.sel];
    this.centro.replaceChildren();
    const t = document.createElement('b'); t.textContent = it ? it.label : this.titulo || 'Elige con la palanca'; this.centro.append(t);
    if (it?.desc) { const d = document.createElement('small'); d.textContent = it.desc; this.centro.append(d); }
    else if (!it) { const d = document.createElement('small'); d.append(leyenda([['ls', 'elegir'], ['sur', 'aceptar'], ['este', 'cerrar']])); this.centro.append(d); }
  }
  elegir() {
    const it = this.items[this.sel]; if (!it || it.off) return false;
    this.cerrar(); try { it.fn?.(); } catch (e) { console.error(e); }
    return true;
  }
  cerrar() { if (!this.abierta) return; this.abierta = false; this.el.classList.add('hidden'); const f = this.onCerrar; this.onCerrar = null; f?.(); }
}

// ------------------------------------------------------------------ elegir un color con el mando (el selector del sistema no se maneja con mando)
const PALETA_PAD = ['#000000', '#3a3a3a', '#7f7f7f', '#bfbfbf', '#ffffff', '#5a3a22', '#8b5a2b', '#c08a52', '#e8d3a8', '#f2e6c9', '#7a1f1f', '#e0383e', '#ff6f6f', '#ff9a1a', '#ffcf3a', '#1d3b2a', '#2e7d32', '#4caf50', '#9ccc65', '#0b1e3a', '#2f6fb0', '#3d7bff', '#7fb3ff', '#6a4fb0', '#ff6fb5'];
const hex2hsv = (h) => { const n = parseInt(h.slice(1), 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255, mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0; if (d) hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return [((hh * 60) + 360) % 360, mx ? d / mx : 0, mx]; };
const hsv2hex = (h, s, v) => { const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); }; return '#' + [f(5), f(3), f(1)].map(x => Math.round(x * 255).toString(16).padStart(2, '0')).join(''); };
export function abrirColor(inp) {
  document.getElementById('pad-color')?.remove();
  const orig = inp.value || '#ffffff'; let [H, S, V] = hex2hsv(/^#[0-9a-f]{6}$/i.test(orig) ? orig : '#ffffff');
  const caja = document.createElement('div'); caja.id = 'pad-color';
  const panel = document.createElement('div'); panel.className = 'po-panel pc-panel';
  const tit = document.createElement('b'); tit.textContent = inp.title || inp.getAttribute('aria-label') || inp.closest('label,.pf-row,.row,.lz-row')?.querySelector('label,span')?.textContent?.trim().slice(0, 30) || 'Color'; panel.append(tit);
  const prev = document.createElement('div'); prev.className = 'pc-prev';
  const claro = (h) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) || 0); return r * 0.3 + g * 0.59 + b * 0.11 > 150; };
  const poner = (hex, fin) => { inp.value = hex; prev.style.background = hex; prev.textContent = hex; prev.classList.toggle('claro', claro(hex)); inp.dispatchEvent(new Event('input', { bubbles: true })); if (fin) inp.dispatchEvent(new Event('change', { bubbles: true })); };
  const grid = document.createElement('div'); grid.className = 'pc-grid';
  for (const c of PALETA_PAD) { const b = document.createElement('button'); b.className = 'pc-sw'; b.style.background = c; b.title = c; b.setAttribute('aria-label', 'Color ' + c); b.addEventListener('click', () => { [H, S, V] = hex2hsv(c); sync(); poner(c, true); }); grid.append(b); }
  const sl = (txt, max, get, set) => { const l = document.createElement('label'); l.className = 'pc-sl'; const t = document.createElement('span'); t.textContent = txt; const r = document.createElement('input'); r.type = 'range'; r.min = 0; r.max = max; r.step = max / 50; r.value = get(); r.setAttribute('aria-label', txt); r.addEventListener('input', () => { set(+r.value); poner(hsv2hex(H, S, V), false); prev.dataset.v = 1; }); r.addEventListener('change', () => poner(hsv2hex(H, S, V), true)); l.append(t, r); return [l, r, get]; };
  const S1 = sl('Tono', 360, () => H, v => { H = v; }), S2 = sl('Saturación', 1, () => S, v => { S = v; }), S3 = sl('Brillo', 1, () => V, v => { V = v; });
  const sync = () => { for (const [, r, g] of [S1, S2, S3]) r.value = g(); };
  const acts = document.createElement('div'); acts.className = 'pc-acts';
  const ok = document.createElement('button'); ok.className = 'primary'; ok.textContent = 'Listo'; ok.addEventListener('click', () => { inp.dispatchEvent(new Event('change', { bubbles: true })); caja.remove(); });
  const no = document.createElement('button'); no.className = 'po-x'; no.textContent = 'Cancelar'; no.addEventListener('click', () => { poner(orig, true); caja.remove(); });
  acts.append(ok, no);
  panel.append(prev, grid, S1[0], S2[0], S3[0], acts); caja.append(panel);
  caja.addEventListener('pointerdown', (e) => { if (e.target === caja) caja.remove(); });
  prev.style.background = orig; prev.textContent = orig; prev.classList.toggle('claro', claro(orig));
  // el mando empieza en la muestra más parecida al color actual
  const rgb = (h) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) || 0), o = rgb(/^#[0-9a-f]{6}$/i.test(orig) ? orig : '#ffffff');
  let cerca = null, dm = Infinity; for (const b of grid.children) { const c = rgb(b.title), d = c.reduce((s, v, i) => s + (v - o[i]) ** 2, 0); if (d < dm) { dm = d; cerca = b; } }
  if (cerca) { cerca.dataset.padInicio = '1'; cerca.classList.add('on'); }
  document.body.append(caja);
  return caja;
}

// ------------------------------------------------------------------ lista para elegir una opción
export function abrirOpciones(sel) {
  document.getElementById('pad-opciones')?.remove();
  const caja = document.createElement('div'); caja.id = 'pad-opciones';
  const panel = document.createElement('div'); panel.className = 'po-panel';
  const tit = sel.closest('label')?.textContent?.trim().slice(0, 40) || sel.title || sel.getAttribute('aria-label') || 'Elegir';
  const h = document.createElement('b'); h.textContent = tit; panel.append(h);
  const lista = document.createElement('div'); lista.className = 'po-lista'; panel.append(lista);
  [...sel.options].forEach((o, i) => {
    const b = document.createElement('button'); b.textContent = o.textContent; b.disabled = o.disabled;
    if (i === sel.selectedIndex) b.className = 'on primary';
    b.addEventListener('click', () => {
      caja.remove();
      if (o.value === '*' || i !== sel.selectedIndex) { sel.selectedIndex = i; sel.dispatchEvent(new Event('input', { bubbles: true })); sel.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    lista.append(b);
  });
  const c = document.createElement('button'); c.className = 'po-x'; c.textContent = 'Cancelar'; c.addEventListener('click', () => caja.remove()); panel.append(c);
  caja.append(panel); caja.addEventListener('pointerdown', (e) => { if (e.target === caja) caja.remove(); });
  document.body.append(caja);
  return caja;
}

// la hoja de comandos (también se ve en Ajustes › Mando)
export const COMANDOS = [
  ['Siempre', [['select', 'Deshacer'], ['start', 'Rehacer'], ['start', 'Mantener: paneles'], ['select', 'Mantener: puntero'], ['panel', 'Deslizar: puntero (o la vista)'], ['norte', 'Menú rápido'], ['norte+l1', 'Espacio anterior'], ['norte+r1', 'Espacio siguiente'], ['norte+dpad', 'Vistas de cámara'], [['home', 'l3'], 'Volver a la mira (desde Puntero, Paneles o un menú)']]],
  ['Vista', [['ls', 'Mover la cámara'], ['rs', 'Girar'], [['l2', 'r2'], 'Alejar/acercar'], ['sur', 'Elegir en la mira'], ['este', 'Soltar'], ['oeste', 'Mover/girar/escalar'], ['r1', 'Mantener: mover el objeto'], ['l1', 'Toque: pestaña siguiente (sin pestañas: objeto siguiente)'], ['l1+ls', 'Subir/bajar la cámara'], ['l1+sur', 'Duplicar'], ['l1+este', 'Borrar'], ['l1+oeste', 'Imán'], ['l1+norte', 'Crear'], ['der', 'Inspector'], ['izq', 'Jerarquía'], ['arriba', 'Herramientas'], ['abajo', 'Espacios'], ['l1+dpad', 'Paneles (en Animación, Dibujo y Puntero)'], ['l3', 'Cámara rápida'], ['r3', 'Enfocar']]],
  ['Malla', [['oeste', 'Vértice/arista/cara'], ['r1+sur', 'Mover'], ['r1+oeste', 'Girar'], ['r1+norte', 'Escalar'], ['r1+este', 'Extruir'], ['izq', 'Eje X (al mover)'], ['arriba', 'Eje Y'], ['der', 'Eje Z'], ['l1+sur', 'Elegir todo'], ['l1+este', 'Nada'], ['l1+oeste', 'Invertir'], ['l1+norte', 'Conectado']]],
  ['Lienzo 2D', [['dpad', 'Barras y paneles (← herramientas, → opciones, ↑ barra)'], ['r1+dpadv', 'Tamaño del pincel'], ['r1+dpadh', 'Zoom'], [['l1', 'r1'], 'Tocar: herramienta'], ['r2', 'Dibujar (presión)'], ['l2', 'Borrar'], ['norte', 'Herramientas y colores']]],
  ['Nodos', [['r1', 'Mantener sobre un bloque: sacar un cable'], ['dpad', 'Elegir la entrada'], ['ls', 'Elegir la entrada'], ['r1', 'Soltar: conectar'], ['este', 'Cancelar el cable']]],
  ['Paneles', [['dpad', 'Elegir (hacia la vista: volver)'], ['sur', 'Tocar'], ['este', 'Volver'], [['l2', 'r2'], 'Control anterior/siguiente'], [['l1', 'r1'], 'Otro panel'], ['rs', 'Desplazar'], ['oeste', 'Puntero aquí'], [['home', 'l3'], 'Volver a la mira']]],
  ['Puntero', [['ls', 'Mover'], ['sur', 'Tocar/arrastrar'], ['este', 'Clic derecho'], ['oeste', 'Botón central'], ['r1', 'Mantener: Mayús (sumar)'], ['l1', 'Toque: pestaña · mantener: fino'], [['home', 'l3'], 'Volver a la mira'], ['rs', 'Lienzos: mover la vista · 3D: girar · paneles: desplazar'], [['l2', 'r2'], 'Lienzos: zoom · paneles: control anterior/siguiente'], ['dpad', 'Panel: entrar · UV: mover lo elegido · Textura: tamaño y herramienta'], ['r3', 'Ver todo']]],
];
