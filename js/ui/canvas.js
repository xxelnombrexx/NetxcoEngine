// Lienzo UI en tiempo de ejecución (y vista previa del editor): DOM posicionado con CSS calc().
// RectTransform → left/bottom/width/height en % del padre + px; la escala del lienzo se hace con
// transform: scale() sobre una raíz del tamaño de la resolución de referencia (Canvas Scaler).
import { assets } from '../core/assets.js';
import { richToHTML } from './richtext.js';
import { BUILTIN_FONTS, childrenOf, hasPart } from './model.js';
import { drawMinimap } from '../map/minimap.js';

const INTERACTIVE = ['boton', 'deslizador', 'casilla'];
const PH = /\{(\w+)(?::([\wáéíóúñ-]+))?\}/g;
export const SAMPLE_TEXT = { arma: 'KATANA', cargador: '12', salud: '100', saludMax: '100', estamina: '100', municion: '24', enemigos: '3', total: '7', tiempo: '1:23', hora: '13:00', clima: 'despejado', fps: '60', escena: 'Escena', proyecto: 'Proyecto' };

// ---------- fuentes importadas (.ttf/.otf/.woff) ----------
const loadedFonts = new Set();
export async function registerFonts() {
  for (const a of assets.list('font')) {
    if (loadedFonts.has(a.id)) continue;
    loadedFonts.add(a.id);
    try { const u = await assets.url(a.id); const f = new FontFace('uf_' + a.id, `url(${u})`); await f.load(); document.fonts.add(f); } catch (e) { console.warn('Fuente', a.name, e); }
  }
}
/** vuelve a cargar una fuente cuyo archivo cambió con el mismo id (las letras dibujadas en Lienzo 2D) */
export async function recargarFuente(id) {
  const fam = 'uf_' + id;
  for (const f of [...document.fonts]) if (f.family === fam || f.family === `"${fam}"`) document.fonts.delete(f);
  loadedFonts.add(id);
  const u = await assets.url(id); const f = new FontFace(fam, `url(${u})`); await f.load(); document.fonts.add(f);
}
export function fontOptions() {
  return [...BUILTIN_FONTS, ...assets.list('font').map(a => ({ value: `"uf_${a.id}"`, label: '🔤 ' + a.name.replace(/\.[^.]+$/, '') }))];
}
export function hexA(c, a = 1) {
  if (!c) return 'transparent';
  if (/^#[0-9a-f]{8}$/i.test(c)) { const n = parseInt(c.slice(7), 16) / 255; return hexA(c.slice(0, 7), a * n); }
  if (/^#[0-9a-f]{3}$/i.test(c)) c = '#' + [...c.slice(1)].map(x => x + x).join('');
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
  if (!m) return c;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${+a.toFixed(3)})`;
}
const f2 = (n) => +(+n || 0).toFixed(3);

export class UICanvas {
  /** @param host contenedor (pantalla completa en juego, marco en el editor) */
  constructor(host, { editor = false, ctx = {} } = {}) {
    this.host = host; this.editor = editor; this.ctx = ctx;
    this.root = document.createElement('div'); this.root.className = 'uic-root' + (editor ? ' ed' : '');
    host.append(this.root);
    this.nodes = new Map(); this.rtVis = new Map(); this.imgURL = new Map();
    this.state = editor ? 'todo' : 'jugando';
    this.doc = null; this.scale = 1; this._t = 0; this.focus = -1;
    this.ro = new ResizeObserver(() => this.layout()); this.ro.observe(host);
  }
  dispose() { this.ro.disconnect(); this.root.remove(); this.nodes.clear(); }

  setDoc(doc) { this.doc = doc; this.rtVis.clear(); this.rebuild(); }
  rebuild() {
    this.root.replaceChildren(); this.nodes.clear();
    if (!this.doc) return;
    this.layout(false);
    const build = (parentId, into) => { for (const e of childrenOf(this.doc, parentId)) { const n = this.make(e); into.append(n.outer); build(e.id, n.inner); } };
    build(null, this.root);
    for (const id of this.nodes.keys()) this.style(id);
    this.refreshVisibility(true);
    requestAnimationFrame(() => this.fitAll());
  }
  // Canvas Scaler: "escalar con la pantalla" (match ancho↔alto) o "píxeles constantes"
  layout(fit = true) {
    const d = this.doc; if (!d) return;
    const W = this.host.clientWidth || 1, H = this.host.clientHeight || 1;
    const [rw, rh] = d.ref;
    const s = d.mode === 'constante' ? 1 : Math.exp((1 - d.match) * Math.log(W / rw) + d.match * Math.log(H / rh));
    this.scale = s;
    Object.assign(this.root.style, { width: (W / s) + 'px', height: (H / s) + 'px', transform: `scale(${s})`, imageRendering: d.pixel ? 'pixelated' : '' });
    this.root.classList.toggle('pix', !!d.pixel);
    if (fit) this.fitAll();
  }

  make(e) {
    const outer = document.createElement('div'), inner = document.createElement('div');
    outer.className = 'uic-el t-' + e.type; outer.dataset.id = e.id; inner.className = 'uic-in';
    outer.append(inner);
    const n = { e, outer, inner };
    if (hasPart(e.type, 'text')) {
      n.txt = document.createElement('div'); n.txt.className = 'uic-txt';
      n.tc = document.createElement('div'); n.tc.className = 'uic-tc'; n.txt.append(n.tc);
    }
    if (e.type === 'casilla') { n.box = document.createElement('div'); n.box.className = 'uic-box'; n.mark = document.createElement('div'); n.mark.className = 'uic-mark'; n.box.append(n.mark); inner.append(n.box); }
    if (e.type === 'deslizador' || e.type === 'barra') {
      n.track = document.createElement('div'); n.track.className = 'uic-track';
      n.fill = document.createElement('div'); n.fill.className = 'uic-fill'; n.track.append(n.fill); inner.append(n.track);
      if (e.type === 'deslizador') { n.knob = document.createElement('div'); n.knob.className = 'uic-knob'; inner.append(n.knob); }
    }
    if (e.type === 'minimapa') { n.mm = document.createElement('canvas'); n.mm.className = 'uic-mm'; inner.append(n.mm); }
    if (n.txt) inner.append(n.txt);
    if (!this.editor && INTERACTIVE.includes(e.type)) this.bindInput(n);
    this.nodes.set(e.id, n);
    return n;
  }
  parentOf(e) { return e.parent ? this.nodes.get(e.parent)?.e : null; }

  // ---------- aplicar un elemento (transform + aspecto + texto) ----------
  style(id) {
    const n = this.nodes.get(id); if (!n) return;
    const e = n.e, o = n.outer.style, I = n.inner.style, s = e.style;
    const par = this.parentOf(e), lay = par?.layout && par.layout.mode !== 'libre' ? par.layout : null;
    if (lay) {
      const cell = lay.mode === 'cuadricula';
      Object.assign(o, { position: 'relative', left: '', bottom: '', flex: 'none', width: (cell ? lay.cell[0] : e.size[0]) + 'px', height: (cell ? lay.cell[1] : e.size[1]) + 'px' });
      if (lay.mode === 'vertical' && lay.align === 'stretch') o.width = 'auto';
      if (lay.mode === 'horizontal' && lay.align === 'stretch') o.height = 'auto';
    } else {
      const [mnx, mny] = e.anchor.min, [mxx, mxy] = e.anchor.max, [px, py] = e.pivot;
      const ax = mnx + (mxx - mnx) * px, ay = mny + (mxy - mny) * py;
      const w = `(${f2((mxx - mnx) * 100)}% + ${f2(e.size[0])}px)`, h = `(${f2((mxy - mny) * 100)}% + ${f2(e.size[1])}px)`;
      Object.assign(o, { position: 'absolute', flex: '', width: `calc${w}`, height: `calc${h}`,
        left: `calc(${f2(ax * 100)}% + ${f2(e.pos[0])}px - ${f2(px)} * ${w})`, bottom: `calc(${f2(ay * 100)}% + ${f2(e.pos[1])}px - ${f2(py)} * ${h})` });
    }
    o.transformOrigin = `${f2(e.pivot[0] * 100)}% ${f2((1 - e.pivot[1]) * 100)}%`;
    o.transform = (e.rot ? `rotate(${-e.rot}deg) ` : '') + (e.scale !== 1 ? `scale(${e.scale})` : '');
    o.opacity = e.opacity;
    // ---- imagen / panel
    const fill = this.btnColor(n) || s.fill;
    I.backgroundColor = hexA(fill, s.alpha);
    const layers = [];
    const img = s.img && this.imgURL.get(s.img);
    if (s.img && !this.imgURL.has(s.img)) { this.imgURL.set(s.img, null); assets.url(s.img).then(u => { this.imgURL.set(s.img, u); this.restyleImg(s.img); }).catch(() => {}); }
    const nine = img && s.fit === 'nueve' && s.slice > 0;
    if (img && !nine) layers.push(`url("${img}")`);
    if (s.fill2) layers.push(`linear-gradient(${s.gradAngle}deg, ${hexA(fill, s.alpha)}, ${hexA(s.fill2, s.alpha)})`);
    I.backgroundImage = layers.join(',');
    const sizeMode = { estirar: '100% 100%', contener: 'contain', cubrir: 'cover', mosaico: 'auto', nueve: '100% 100%' }[s.fit] || '100% 100%';
    I.backgroundSize = layers.map((_, i) => i === 0 && img && !nine ? sizeMode : '100% 100%').join(',');
    I.backgroundRepeat = s.fit === 'mosaico' ? 'repeat' : 'no-repeat'; I.backgroundPosition = 'center';
    // imagen teñida: multiplicar por el color sin perder su transparencia
    const tint = img && !nine && (fill || '').toLowerCase() !== '#ffffff' && s.alpha > 0;
    I.backgroundBlendMode = tint ? 'multiply' : '';
    I.webkitMaskImage = I.maskImage = tint ? `url("${img}")` : '';
    I.webkitMaskSize = I.maskSize = tint ? sizeMode : '';
    I.webkitMaskRepeat = I.maskRepeat = tint ? 'no-repeat' : ''; I.webkitMaskPosition = I.maskPosition = tint ? 'center' : '';
    if (img && !s.fill2 && !tint && s.fit !== 'nueve') I.backgroundColor = 'transparent';
    if (nine) { Object.assign(I, { borderStyle: 'solid', borderWidth: s.slice + 'px', borderImage: `url("${img}") ${s.slice} fill / ${s.slice}px stretch`, borderColor: '' }); if (!s.fill2) I.backgroundColor = 'transparent'; }
    else Object.assign(I, { borderImage: '', borderStyle: s.border ? 'solid' : '', borderWidth: s.border ? s.border + 'px' : '', borderColor: s.borderColor });
    if (s.imgBind) {   // imagen dinámica (ej. ícono del arma equipada)
      const u = this.editor ? this.ctx.icon?.('katana') : this.ctx.image?.(s.imgBind);
      n.bindImg = u;
      Object.assign(I, { backgroundImage: u ? `url("${u}")` : '', backgroundSize: 'contain', backgroundRepeat: 'no-repeat', backgroundPosition: 'center', imageRendering: 'pixelated' });
    }
    I.borderRadius = s.radius ? s.radius + 'px' : '';
    I.boxShadow = s.shadow ? `0 ${s.shadow / 2}px ${s.shadow}px ${hexA(s.shadowColor, 0.6)}` : '';
    I.backdropFilter = I.webkitBackdropFilter = s.frost ? `blur(${s.frost}px)` : '';
    I.overflow = s.clip ? 'hidden' : '';
    n.outer.classList.toggle('blk', !!s.block || INTERACTIVE.includes(e.type));
    // ---- diseño automático (Vertical/Horizontal/Grid Layout Group)
    const L = e.layout;
    if (L && L.mode !== 'libre') {
      const al = { start: 'flex-start', center: 'center', end: 'flex-end', stretch: 'stretch' }[L.align] || 'center';
      Object.assign(I, { display: L.mode === 'cuadricula' ? 'grid' : 'flex', flexDirection: L.mode === 'horizontal' ? 'row' : 'column', gap: L.gap + 'px', padding: L.pad + 'px',
        alignItems: al, justifyContent: L.mode === 'cuadricula' ? '' : 'center', gridTemplateColumns: L.mode === 'cuadricula' ? `repeat(auto-fill, ${L.cell[0]}px)` : '', alignContent: L.mode === 'cuadricula' ? 'center' : '', justifyItems: L.mode === 'cuadricula' ? 'center' : '' });
    } else Object.assign(I, { display: '', flexDirection: '', gap: '', padding: '', alignItems: '', justifyContent: '', gridTemplateColumns: '' });
    // ---- animación (entrada + bucle)
    this.applyAnim(n);
    if (n.txt) this.styleText(n);
    if (e.value) this.applyValue(n);
    if (n.mm) requestAnimationFrame(() => this.drawMap(n));
    if (e.type === 'casilla') { n.box.style.width = n.box.style.height = `min(100%, ${Math.max(10, e.size[1] - 6)}px)`; n.txt.style.left = `calc(${Math.max(14, e.size[1])}px)`; }
  }
  restyleImg(assetId) { for (const [id, n] of this.nodes) if (n.e.style.img === assetId) this.style(id); }
  btnColor(n) {
    const b = n.e.button; if (!b || n.e.type !== 'boton') return null;
    return n.pressed ? b.pressed : (n.hover || (this.focusId === n.e.id)) ? b.hover : b.normal;
  }
  applyAnim(n, replay = false) {
    const a = n.e.anim, I = n.inner.style, parts = [];
    if (a.enter !== 'ninguna') parts.push(`uic-in-${a.enter} ${a.dur}s ${a.delay}s both cubic-bezier(.2,.8,.25,1.1)`);
    if (a.loop !== 'ninguna') parts.push(`uic-lp-${a.loop} ${(2 / Math.max(0.05, a.speed)).toFixed(2)}s ${a.enter !== 'ninguna' ? a.dur + a.delay : 0}s infinite ${a.loop === 'girar' ? 'linear' : 'ease-in-out'}`);
    const want = parts.join(', ');
    if (replay || I.animation !== want) { I.animation = 'none'; void n.inner.offsetWidth; I.animation = want; }
  }
  // ---------- texto enriquecido ----------
  styleText(n) {
    const t = n.e.text, X = n.txt.style, C = n.tc.style;
    const font = t.font || this.doc.font || 'NextcoPixel';
    Object.assign(X, {
      fontFamily: font.includes(',') || font.startsWith('"') ? font : `"${font}", sans-serif`, color: t.color, fontWeight: t.bold ? 'bold' : 'normal', fontStyle: t.italic ? 'italic' : 'normal',
      textDecoration: t.underline ? 'underline' : 'none', textTransform: t.upper ? 'uppercase' : 'none', letterSpacing: t.spacing + 'px', lineHeight: t.lineH,
      textAlign: t.align, justifyContent: { top: 'flex-start', middle: 'center', bottom: 'flex-end' }[t.valign] || 'center',
      overflow: t.overflow === 'desbordar' ? 'visible' : 'hidden',
    });
    C.whiteSpace = t.overflow === 'elipsis' ? 'nowrap' : t.wrap ? 'pre-wrap' : 'pre';
    C.overflow = t.overflow === 'elipsis' ? 'hidden' : ''; C.textOverflow = t.overflow === 'elipsis' ? 'ellipsis' : '';
    // relleno degradado (vertex gradient de TMP)
    if (t.color2) Object.assign(C, { backgroundImage: `linear-gradient(180deg, ${t.color}, ${t.color2})`, webkitBackgroundClip: 'text', backgroundClip: 'text', webkitTextFillColor: 'transparent' });
    else Object.assign(C, { backgroundImage: '', webkitBackgroundClip: '', backgroundClip: '', webkitTextFillColor: '' });
    // contorno (outline), sombra y brillo (glow) con filtros: funcionan también sobre el degradado
    C.webkitTextStroke = t.outline ? `${t.outline * 2}px ${t.outlineColor}` : ''; C.paintOrder = t.outline ? 'stroke fill' : '';
    const fl = [];
    if (t.shadow) fl.push(`drop-shadow(${t.shadow / 2}px ${t.shadow / 2}px ${t.shadow / 3}px ${hexA(t.shadowColor, 0.85)})`);
    if (t.glow) fl.push(`drop-shadow(0 0 ${t.glow}px ${t.glowColor}) drop-shadow(0 0 ${t.glow / 2}px ${t.glowColor})`);
    X.filter = fl.join(' ');
    n.dyn = /\{\w+/.test(t.value);
    n.lastSrc = null;
    this.setText(n, true);
  }
  format(str) {
    return str.replace(PH, (m, k, arg) => {
      const v = this.editor ? (k === 'var' ? '0' : SAMPLE_TEXT[k]) : this.ctx.text?.(k, arg);
      return v === undefined || v === null ? m : String(v);
    });
  }
  setText(n, force = false) {
    const t = n.e.text, src = this.format(t.value);
    if (!force && src === n.lastSrc) return;
    n.lastSrc = src;
    n.tc.innerHTML = richToHTML(src, { rich: t.rich, effect: t.effect, icon: this.ctx.icon });
    if (t.effect === 'flotar') n.tc.classList.add('fx-float'); else n.tc.classList.remove('fx-float');
    n.tw = null;
    if (t.typewriter > 0 && !this.editor) this.startTypewriter(n);
    if (t.auto || t.overflow === 'ajustar') this.fit(n); else n.txt.style.fontSize = t.size + 'px';
  }
  startTypewriter(n) {
    const spans = [], walk = document.createTreeWalker(n.tc, NodeFilter.SHOW_TEXT), list = [];
    while (walk.nextNode()) list.push(walk.currentNode);
    for (const node of list) {
      if (node.parentElement.classList.contains('ch')) { spans.push(node.parentElement); continue; }
      const frag = document.createDocumentFragment();
      for (const c of node.data) { const sp = document.createElement('span'); sp.textContent = c; frag.append(sp); spans.push(sp); }
      node.replaceWith(frag);
    }
    for (const s of spans) s.style.visibility = 'hidden';
    n.tw = { spans, shown: 0, speed: n.e.text.typewriter };
  }
  // auto-tamaño: búsqueda binaria del tamaño de letra que cabe en la caja
  fit(n) {
    const t = n.e.text, X = n.txt;
    if (!(t.auto || t.overflow === 'ajustar') || !X.isConnected || n.outer.style.display === 'none') { if (!(t.auto || t.overflow === 'ajustar')) X.style.fontSize = t.size + 'px'; return; }
    const prev = X.style.overflow; X.style.overflow = 'hidden';
    let lo = Math.max(1, t.min), hi = Math.max(lo, t.max);
    const ok = (sz) => { X.style.fontSize = sz + 'px'; return n.tc.offsetHeight <= X.clientHeight + 1 && n.tc.scrollWidth <= X.clientWidth + 1; };
    if (!ok(lo)) { X.style.overflow = prev; return; }
    for (let k = 0; k < 9 && hi - lo > 0.5; k++) { const m = (lo + hi) / 2; if (ok(m)) lo = m; else hi = m; }
    X.style.fontSize = Math.floor(lo) + 'px'; X.style.overflow = prev;
  }
  fitAll() { for (const n of this.nodes.values()) if (n.txt && (n.e.text.auto || n.e.text.overflow === 'ajustar')) this.fit(n); }

  // ---------- valores: deslizador, barra, casilla ----------
  norm(n) {
    const v = n.e.value; let x;
    const b = v.bind;
    if (b && !this.editor && this.ctx.getValue) { const got = this.ctx.getValue(b, v.varName); if (got !== undefined && got !== null) { x = b.startsWith('var:') ? (got - v.min) / ((v.max - v.min) || 1) : got; } }
    if (x === undefined) x = (v.v - v.min) / ((v.max - v.min) || 1);
    return Math.max(0, Math.min(1, x));
  }
  applyValue(n) {
    const v = n.e.value, x = this.norm(n);
    if (n.e.type === 'casilla') {
      n.box.style.background = hexA(v.bgColor, 1); n.box.style.borderColor = v.fillColor;
      n.mark.style.background = v.fillColor; n.mark.style.opacity = x >= 0.5 ? 1 : 0;
      return;
    }
    n.track.style.background = v.bgColor; n.fill.style.background = v.fillColor;
    const vert = v.dir === 'arriba' || v.dir === 'abajo';
    Object.assign(n.fill.style, vert ? { width: '100%', height: (x * 100) + '%', left: '0', right: '', top: v.dir === 'abajo' ? '0' : '', bottom: v.dir === 'arriba' ? '0' : '' }
      : { height: '100%', width: (x * 100) + '%', top: '0', bottom: '', left: v.dir === 'izquierda' ? '' : '0', right: v.dir === 'izquierda' ? '0' : '' });
    if (n.knob) { n.knob.style.background = v.knobColor; n.knob.style.left = (v.dir === 'izquierda' ? 100 - x * 100 : x * 100) + '%'; }
    n.lastNorm = x;
  }

  drawMap(n) {
    const w = n.outer.offsetWidth, hh = n.outer.offsetHeight; if (!w || !hh) return;
    const k = Math.min(3, (this.scale || 1) * (window.devicePixelRatio || 1)), W = Math.min(512, Math.round(w * k)), H = Math.min(512, Math.round(hh * k));
    if (n.mm.width !== W || n.mm.height !== H) { n.mm.width = W; n.mm.height = H; }
    drawMinimap(n.mm, this.ctx.minimap?.() || null, n.e.map || {});
  }
  // ---------- visibilidad por estado (pantallas: HUD, pausa, muerte…) ----------
  isShown(e) {
    if (e.visible === false) return false;
    if (this.rtVis.has(e.id)) return this.rtVis.get(e.id);
    if (this.state === 'todo') return true;
    const st = this.state === 'inventario' ? 'jugando' : this.state;
    return e.show === 'siempre' || e.show === st || (st === 'menu' && e.show === 'jugando' && false);
  }
  setState(s) { if (s === this.state) return; this.state = s; this.refreshVisibility(); }
  hasState(s) { return !!this.doc?.elements.some(e => e.visible !== false && e.show === s); }
  refreshVisibility(first = false) {
    for (const n of this.nodes.values()) {
      const on = this.isShown(n.e), was = n.outer.style.display !== 'none' && !first;
      n.outer.style.display = on ? '' : 'none';
      if (on && !was) {
        if (!first) this.applyAnim(n, true);
        if (n.txt) { if (n.e.text.typewriter > 0 && !this.editor) this.setText(n, true); else if (n.e.text.auto || n.e.text.overflow === 'ajustar') requestAnimationFrame(() => this.fit(n)); }
      }
    }
    this.focus = -1; this.focusId = null;
  }
  find(ref) { return [...this.nodes.values()].filter(n => n.e.id === ref || n.e.name === ref); }
  act(cmd, ref) {
    const list = this.find(ref);
    for (const n of list) {
      const now = this.isShown(n.e);
      this.rtVis.set(n.e.id, cmd === 'mostrar' ? true : cmd === 'ocultar' ? false : !now);
    }
    this.refreshVisibility();
    return list.length;
  }
  setTextOf(ref, value) { for (const n of this.find(ref)) if (n.e.text) { n.e.text.value = value; this.setText(n, true); } }

  // ---------- por cuadro: textos dinámicos, máquina de escribir, valores enlazados ----------
  tick(dt) {
    if (!this.doc) return;
    this._t += dt;
    const slow = this._t > 0.12; if (slow) this._t = 0;
    for (const n of this.nodes.values()) {
      if (n.outer.style.display === 'none') continue;
      if (n.mm && !this.editor) { if ((n.mmT = (n.mmT || 0) + dt) > 0.05) { n.mmT = 0; this.drawMap(n); } }
      if (n.tw) {
        const k = Math.min(n.tw.spans.length, Math.floor(n.tw.shown += n.tw.speed * dt));
        for (let i = n.tw.revealed || 0; i < k; i++) n.tw.spans[i].style.visibility = '';
        n.tw.revealed = k; if (k >= n.tw.spans.length) n.tw = null;
      }
      if (!slow) continue;
      if (n.dyn) this.setText(n);
      if (n.e.style.imgBind && !this.editor) { const u = this.ctx.image?.(n.e.style.imgBind); if (u !== n.bindImg) { n.bindImg = u; n.inner.style.backgroundImage = u ? `url("${u}")` : ''; } }
      if (n.e.value?.bind && !n.dragging) { const x = this.norm(n); if (x !== n.lastNorm) this.applyValue(n); }
    }
  }

  // ---------- interacción (solo en juego) ----------
  interactives() { return [...this.nodes.values()].filter(n => INTERACTIVE.includes(n.e.type) && n.outer.offsetParent); }
  bindInput(n) {
    const el = n.outer, stop = (ev) => ev.stopPropagation();
    el.addEventListener('pointerenter', () => { n.hover = true; if (n.e.type === 'boton') this.style(n.e.id); });
    el.addEventListener('pointerleave', () => { n.hover = false; if (n.pressed) { n.pressed = false; this.pressFx(n, false); } if (n.e.type === 'boton') this.style(n.e.id); });
    el.addEventListener('pointerdown', (ev) => {
      stop(ev); ev.preventDefault();
      try { el.setPointerCapture(ev.pointerId); } catch {}
      n.pressed = true; this.pressFx(n, true);
      if (n.e.type === 'boton') this.style(n.e.id);
      if (n.e.type === 'deslizador') { n.dragging = true; this.slide(n, ev); }
    });
    el.addEventListener('pointermove', (ev) => { if (n.dragging) { stop(ev); this.slide(n, ev); } });
    const up = (ev, cancel) => {
      stop(ev);
      if (!n.pressed) return;
      n.pressed = false; this.pressFx(n, false);
      const r = el.getBoundingClientRect(), inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (n.e.type === 'deslizador') { n.dragging = false; this.ctx.sound?.(n.e.button.sound); this.fire(n); }
      else if (inside && !cancel) this.activate(n);
      if (n.e.type === 'boton') this.style(n.e.id);
    };
    el.addEventListener('pointerup', (ev) => up(ev, false));
    el.addEventListener('pointercancel', (ev) => up(ev, true));
    for (const t of ['touchstart', 'touchmove', 'touchend', 'mousedown', 'click']) el.addEventListener(t, stop);
  }
  pressFx(n, on) { const p = n.e.button?.press ?? 1; n.inner.style.scale = on && p !== 1 ? String(p) : ''; }
  slide(n, ev) {
    const r = n.track.getBoundingClientRect(), v = n.e.value;
    let x = (ev.clientX - r.left) / (r.width || 1); if (v.dir === 'izquierda') x = 1 - x;
    x = Math.max(0, Math.min(1, x));
    let val = v.min + x * (v.max - v.min);
    if (v.step > 0) val = Math.round(val / v.step) * v.step;
    v.v = val;
    if (v.bind) this.ctx.setValue?.(v.bind, v.bind.startsWith('var:') ? val : x, v.varName);
    this.applyValue(n);
  }
  activate(n) {
    const e = n.e;
    if (e.type === 'casilla') {
      const on = this.norm(n) < 0.5, v = e.value; v.v = on ? v.max : v.min;
      if (v.bind) this.ctx.setValue?.(v.bind, v.bind.startsWith('var:') ? v.v : (on ? 1 : 0), v.varName);
      this.applyValue(n);
    }
    this.ctx.sound?.(e.button?.sound);
    this.fire(n);
  }
  fire(n) { this.ctx.pressed?.(n.e); for (const a of n.e.button?.actions || []) this.ctx.action?.(a, n.e); }
  // navegación con teclado / mando: flechas para moverse, Enter para pulsar
  key(code) {
    const list = this.interactives(); if (!list.length) return false;
    const dirs = { ArrowDown: 1, ArrowRight: 1, KeyS: 1, KeyD: 1, ArrowUp: -1, ArrowLeft: -1, KeyW: -1, KeyA: -1 };
    const cur = list.findIndex(n => n.e.id === this.focusId);
    if (dirs[code]) {
      const n = list[(cur < 0 ? (dirs[code] > 0 ? 0 : list.length - 1) : (cur + dirs[code] + list.length) % list.length)];
      const prev = this.focusId; this.focusId = n.e.id;
      for (const id of [prev, n.e.id]) if (id) { this.style(id); this.nodes.get(id)?.outer.classList.toggle('focus', id === this.focusId); }
      return true;
    }
    if ((code === 'Enter' || code === 'Space') && cur >= 0) { this.activate(list[cur]); return true; }
    return false;
  }
}
