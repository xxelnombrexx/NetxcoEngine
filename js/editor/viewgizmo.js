// Gizmo de vista: toca un eje para ver desde arriba, frente, costados…;
// toca el cubo o "Persp/Iso" para cambiar a vista ortográfica; arrástralo para girar la cámara.
// Pestaña 3D / 2D: en 2D la vista es ortográfica, no se rota y un dedo desplaza el plano.
// La vista ortográfica se simula con un teleobjetivo (cámara muy lejos + zoom): no cambia la cámara
// del motor, así que selección, gizmos, niveles de detalle y pinceles siguen funcionando igual.
import { uiZoom } from './prefs.js';
import * as THREE from 'three';

const AXES = [
  { key: 'x', v: [1, 0, 0], col: '#e8463c', name: 'Derecha' }, { key: '-x', v: [-1, 0, 0], col: '#9a9a9a', name: 'Izquierda' },
  { key: 'y', v: [0, 1, 0], col: '#7fd13b', name: 'Arriba' }, { key: '-y', v: [0, -1, 0], col: '#9a9a9a', name: 'Abajo' },
  { key: 'z', v: [0, 0, 1], col: '#3d8bff', name: 'Frente' }, { key: '-z', v: [0, 0, -1], col: '#9a9a9a', name: 'Atrás' },
];
const K = 40;                    // factor de teleobjetivo de la vista ortográfica
const POLAR_3D = Math.PI * 0.495;

export class ViewGizmo {
  constructor(app) {
    this.app = app; this.ortho = false; this.mode2d = false; this.view = null; this.anim = null; this._q = new THREE.Quaternion(1, 1, 1, 1);
    const el = document.createElement('div'); el.id = 'vgizmo';
    el.innerHTML = '<div class="vg-grip" title="Arrastra para mover · desliza a un borde para esconder">⠿⠿</div><canvas class="vg-c"></canvas><button class="vg-lab"></button><div class="vg-tabs"><button data-m="3d">3D</button><button data-m="2d">2D</button></div><div class="vg-shade" role="group" aria-label="Modo de vista"><button data-s="solido" title="Sólido: formas en gris (Mayús+Z cambia)" aria-label="Vista Sólido"><i class="sh-solid"></i></button><button data-s="material" title="Material: materiales con reflejos de estudio" aria-label="Vista Material"><i class="sh-mat"></i></button><button data-s="render" title="Render: como en el juego" aria-label="Vista Render"><i class="sh-ren"></i></button></div>';
    document.getElementById('editor-ui').appendChild(el);
    this.tab = document.createElement('button'); this.tab.id = 'vg-tab'; this.tab.className = 'hidden'; this.tab.textContent = '🧭';
    this.tab.title = 'Mostrar el orientador de vistas';
    document.getElementById('editor-ui').appendChild(this.tab);
    this.el = el; this.cv = el.querySelector('.vg-c'); this.lab = el.querySelector('.vg-lab');
    this.lab.onclick = () => this.setOrtho(!this.ortho);
    el.querySelectorAll('.vg-tabs button').forEach(b => b.onclick = () => this.set2D(b.dataset.m === '2d'));
    el.querySelectorAll('.vg-shade button').forEach(b => b.onclick = () => this.app.shading?.set(b.dataset.s));
    window.addEventListener('keydown', (e) => {   // Mayús+Z: siguiente modo de vista
      if (this.app.playing || !e.shiftKey || e.ctrlKey || e.key.toLowerCase() !== 'z' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      const L = ['solido', 'material', 'render'], sh = this.app.shading; if (!sh) return;
      e.preventDefault(); sh.set(L[(L.indexOf(sh.mode) + 1) % 3]);
    });
    this.bindCanvas();
    this.bindMove();
    requestAnimationFrame(() => { this.syncShading(); this.app.shading?.apply(); });
    // las funciones que mueven la cámara respetan la vista ortográfica
    const ed = app.editor, f = ed.focus.bind(ed), fa = app.frameAll.bind(app);
    ed.focus = (g) => { f(g); this.afterJump(); };
    app.frameAll = () => { fa(); this.afterJump(); };
    app.engine.updaters.add((dt) => this.frame(dt));
    window.addEventListener('keydown', (e) => {
      if (this.app.playing || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return;
      const m = { Numpad7: 'y', Numpad1: 'z', Numpad3: 'x', Numpad9: '-y' }[e.code];
      if (m) { e.preventDefault(); this.snapTo(m, e.ctrlKey); }
      if (e.code === 'Numpad5') { e.preventDefault(); this.setOrtho(!this.ortho); }
    });
    this.updateUI();
  }
  // ---------------- mover / esconder deslizando ----------------
  // Se arrastra desde ⠿⠿. Si se suelta pasado un borde (o se lanza rápido hacia él) se esconde
  // y queda una pestaña 🧭 en ese borde; tocarla (o arrastrarla hacia adentro) lo trae de vuelta.
  syncShading() { const m = this.app.shading?.mode; this.el.querySelectorAll('.vg-shade button').forEach(b => b.classList.toggle('on', b.dataset.s === m)); }
  bindMove() {
    const KEY = 'nextco_vgizmo', grip = this.el.querySelector('.vg-grip');
    try { this.pos = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { this.pos = {}; }
    const save = () => { try { localStorage.setItem(KEY, JSON.stringify(this.pos)); } catch { /* sin espacio */ } };
    const clampPos = () => {
      if (this.pos.x == null) return;
      // dentro de la vista 3D (así no queda encima de la Jerarquía, el Inspector o la barra de espacios)
      const w = this.el.offsetWidth || 96, hh = this.el.offsetHeight || 150, z = uiZoom();
      const vr = document.getElementById('viewport')?.getBoundingClientRect() || { left: 0, top: 40, right: innerWidth, bottom: innerHeight };
      this.pos.x = Math.min(Math.max(vr.left / z, this.pos.x), vr.right / z - w); this.pos.y = Math.min(Math.max(vr.top / z, this.pos.y), vr.bottom / z - hh);
    };
    this.applyPos = () => {
      const hidden = !!this.pos.hidden;
      this.el.classList.toggle('vg-hidden', hidden); this.tab.classList.toggle('hidden', !hidden);
      if (hidden) { this.tab.style.top = Math.min(innerHeight - 50, Math.max(50, this.pos.ty ?? 120)) + 'px'; this.tab.classList.toggle('left', this.pos.side === 'l'); }
      if (this.pos.x != null) { clampPos(); Object.assign(this.el.style, { left: this.pos.x + 'px', top: this.pos.y + 'px', right: 'auto' }); }
      else Object.assign(this.el.style, { left: '', top: '', right: '' });
    };
    let d = null;
    grip.addEventListener('pointerdown', (e) => {
      e.preventDefault(); grip.setPointerCapture(e.pointerId);
      const r = this.el.getBoundingClientRect();
      d = { ox: e.clientX - r.left, oy: e.clientY - r.top, t: performance.now(), x: e.clientX, vx: 0, w: r.width };
      this.el.classList.add('vg-drag');
    });
    grip.addEventListener('pointermove', (e) => {
      if (!d) return;
      const now = performance.now(); d.vx = (e.clientX - d.x) / Math.max(1, now - d.t); d.x = e.clientX; d.t = now;
      const z = uiZoom(); this.pos.x = (e.clientX - d.ox) / z; this.pos.y = (e.clientY - d.oy) / z;
      Object.assign(this.el.style, { left: this.pos.x + 'px', top: this.pos.y + 'px', right: 'auto' });   // sin límites mientras se arrastra: así se "saca" de la pantalla
    });
    const up = () => {
      if (!d) return;
      const r = this.el.getBoundingClientRect(), cx = r.left + r.width / 2;
      const offR = r.right > innerWidth + r.width * 0.25 || (d.vx > 1.2 && innerWidth - cx < 140);   // pasado del borde, o lanzado con fuerza cerca de él
      const offL = r.left < -r.width * 0.25 || (d.vx < -1.2 && cx < 140);
      d = null; this.el.classList.remove('vg-drag');
      if (offR || offL) { this.pos.hidden = true; this.pos.side = offL ? 'l' : 'r'; this.pos.ty = (r.top + r.height / 2) / uiZoom(); this.pos.x = offL ? 0 : (innerWidth - r.width) / uiZoom(); this.app.ui?.toast?.('Orientador escondido: toca 🧭 en el borde para traerlo'); }
      save(); this.applyPos();
    };
    grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
    // pestaña: tocar = mostrar; arrastrar = moverla por el borde
    let td = null;
    this.tab.addEventListener('pointerdown', (e) => { td = { y: e.clientY, x: e.clientX, moved: false }; this.tab.setPointerCapture(e.pointerId); });
    this.tab.addEventListener('pointermove', (e) => { if (!td) return; if (Math.abs(e.clientY - td.y) > 6) td.moved = true; if (td.moved) { this.pos.ty = e.clientY; this.tab.style.top = e.clientY + 'px'; } });
    this.tab.addEventListener('pointerup', (e) => {
      if (!td) return; const inward = this.pos.side === 'l' ? e.clientX - td.x > 30 : td.x - e.clientX > 30;
      if (!td.moved || inward) { this.pos.hidden = false; this.pos.y = (this.pos.ty ?? 120) - 60; }
      td = null; save(); this.applyPos();
    });
    // doble toque en el agarre: vuelve a su lugar de siempre
    let last = 0;
    grip.addEventListener('click', () => { const n = performance.now(); if (n - last < 350) { this.pos = {}; save(); this.applyPos(); } last = n; });
    addEventListener('resize', () => this.applyPos());
    this.applyPos();
  }
  get cam() { return this.app.engine.camera; }
  get orbit() { return this.app.editor.orbit; }
  dist() { return this.cam.position.distanceTo(this.orbit.target); }

  // ---------------- modos ----------------
  setOrtho(on) {
    if (on === this.ortho) return this.updateUI();
    if (this.mode2d && !on) return this.set2D(false);
    const c = this.cam, t = this.orbit.target, dir = c.position.clone().sub(t);
    this.ortho = on;
    if (on) { c.position.copy(t).addScaledVector(dir, K); c.zoom = K; this.orbit.maxDistance = Infinity; this.orbit.maxPolarAngle = Math.PI; }
    else {
      c.position.copy(t).addScaledVector(dir, 1 / K); c.zoom = 1; c.near = 0.05; c.far = Math.max(200, this.app.settings.drawDistance || 600);
      if (!this.view || this.view === 'y') this.orbit.maxPolarAngle = POLAR_3D;
    }
    c.updateProjectionMatrix(); this.orbit.update(); this.updateUI();
  }
  set2D(on) {
    this.mode2d = on;
    if (on) { if (!this.ortho) this.setOrtho(true); if (!this.view || this.view === 'iso') this.snapTo('y', false, true); }
    else { this.orbit.maxPolarAngle = POLAR_3D; this.setOrtho(false); this.view = null; }
    this.applyNav(); this.updateUI();
  }
  // configuración táctil base (el editor de malla la usa cuando no está pintando)
  touches() { return { ONE: this.mode2d ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }; }
  mouse() { return { LEFT: this.mode2d ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }; }
  applyNav() {
    const o = this.orbit;
    o.enableRotate = !this.mode2d;
    const we = this.app.worldEd;
    if (we?.active) { we.applyNav(); return; }
    o.touches = this.touches(); o.mouseButtons = this.mouse();
    o.screenSpacePanning = true;
  }
  // ---------------- vistas desde un eje ----------------
  snapTo(key, opposite = false, instant = false) {
    if (opposite) key = key.startsWith('-') ? key.slice(1) : '-' + key;
    const a = AXES.find(x => x.key === key); if (!a) return;
    this.view = key;
    const dir = new THREE.Vector3(...a.v);
    if (key === 'y') dir.set(0, 1, 0.0006).normalize();          // desde arriba: el norte (-Z) queda arriba en pantalla
    if (key === '-y') dir.set(0, -1, 0.0006).normalize();
    this.orbit.maxPolarAngle = Math.PI;
    if (!this.mode2d && !this.ortho && key !== 'y') this.setOrtho(true);   // las vistas laterales se ven mejor en ortográfica
    const d = this.dist(), from = this.cam.position.clone().sub(this.orbit.target).normalize();
    if (instant) { this.cam.position.copy(this.orbit.target).addScaledVector(dir, d); this.orbit.update(); this.updateUI(); return; }
    this.anim = { from, to: dir, d, t: 0 };
    this.updateUI();
  }
  afterJump() {   // tras enfocar/encuadrar: aplicar el teleobjetivo si estamos en ortográfica
    if (!this.ortho) return;
    const c = this.cam, t = this.orbit.target, dir = c.position.clone().sub(t);
    c.position.copy(t).addScaledVector(dir, K); this.orbit.update();
  }
  frame(dt) {
    const c = this.cam, t = this.orbit.target;
    if (this.app.world) this.app.world.orthoView = this.ortho && !this.app.playing;   // la niebla depende de la distancia: con el teleobjetivo de la vista ortográfica lo cubriría todo
    if (this.app.playing) {   // el juego usa la cámara normal
      if (c.zoom !== 1) { c.zoom = 1; c.near = 0.05; c.far = Math.max(200, this.app.settings.drawDistance || 600); c.updateProjectionMatrix(); }
      this.app.world?.skybox?.mesh?.scale.setScalar(1);
      return;
    }
    if (this.anim) {   // giro suave hacia la vista elegida
      const A = this.anim; A.t = Math.min(1, A.t + dt / 0.28);
      const k = A.t < 0.5 ? 2 * A.t * A.t : 1 - (-2 * A.t + 2) ** 2 / 2;
      const q = new THREE.Quaternion().setFromUnitVectors(A.from, A.to), qk = new THREE.Quaternion().slerp(q, k);
      const dir = A.from.clone().applyQuaternion(qk).normalize();
      c.position.copy(t).addScaledVector(dir, A.d); c.lookAt(t); this.orbit.update();
      if (A.t >= 1) this.anim = null;
    }
    if (this.ortho) {   // planos de corte ajustados a la distancia (buena precisión de profundidad)
      const D = this.dist(), span = Math.max(60, (D / K) * 12);
      const near = Math.max(0.05, D - span), far = D + span + Math.max(400, this.app.settings.drawDistance || 600);
      if (Math.abs(c.near - near) > 0.5 || Math.abs(c.far - far) > 1 || c.zoom !== K) { c.near = near; c.far = far; c.zoom = K; c.updateProjectionMatrix(); }
    }
    // la esfera del cielo (radio 400) debe quedar entre los planos de corte de la cámara lejana
    const sky = this.app.world?.skybox?.mesh;
    if (sky) sky.scale.setScalar(this.ortho ? Math.max(1, (c.near + 30) / 400) : 1);
    // si el usuario gira con el dedo, ya no está en una vista de eje
    if (this.view && !this.anim) {
      const a = AXES.find(x => x.key === this.view), dir = c.position.clone().sub(t).normalize();
      if (a && dir.dot(new THREE.Vector3(...a.v)) < 0.995) { this.view = null; this.updateUI(); }
    }
    if (!this._q.equals(c.quaternion)) { this._q.copy(c.quaternion); this.draw(); }
  }
  // ---------------- dibujo del gizmo ----------------
  layout() {
    const cv = this.cv, s = cv.clientWidth || 92, dpr = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(s * dpr)) { cv.width = cv.height = Math.round(s * dpr); }
    return { s, dpr };
  }
  project() {
    const inv = this.cam.quaternion.clone().invert();
    return AXES.map(a => { const v = new THREE.Vector3(...a.v).applyQuaternion(inv); return { ...a, x: v.x, y: v.y, z: v.z }; });
  }
  draw() {
    const { s, dpr } = this.layout(), x = this.cv.getContext('2d'), c = s / 2, R = s * 0.4;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, s, s);
    const P = this.project().sort((a, b) => a.z - b.z);
    const cone = (a, front) => {
      const bx = c + a.x * R, by = c - a.y * R, tx = c + a.x * R * 0.32, ty = c - a.y * R * 0.32;
      const len = Math.hypot(bx - tx, by - ty);
      const w = s * 0.11;
      // base elíptica según cuánto apunta hacia la cámara
      const nx = len > 0.5 ? -(by - ty) / len : 1, ny = len > 0.5 ? (bx - tx) / len : 0;
      x.beginPath(); x.moveTo(tx, ty); x.lineTo(bx + nx * w, by + ny * w);
      x.ellipse(bx, by, w, Math.max(2, w * Math.abs(a.z)), Math.atan2(ny, nx), 0, Math.PI, a.z < 0);
      x.closePath();
      const g = x.createLinearGradient(tx, ty, bx, by); g.addColorStop(0, a.col); g.addColorStop(1, shade(a.col, front ? 0.85 : 0.6));
      x.fillStyle = g; x.fill(); x.strokeStyle = 'rgba(0,0,0,.35)'; x.lineWidth = 1; x.stroke();
      if (!a.key.startsWith('-')) { x.fillStyle = '#fff'; x.font = `bold ${Math.round(s * 0.12)}px Geneva,Verdana,sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.strokeStyle = 'rgba(0,0,0,.6)'; x.lineWidth = 3; const lx = c + a.x * R * 1.18, ly = c - a.y * R * 1.18; x.strokeText(a.key, lx, ly); x.fillText(a.key, lx, ly); }
    };
    for (const a of P) if (a.z < 0) cone(a, false);
    // cubo central (toca = ortográfica/perspectiva)
    const q = s * 0.13; x.fillStyle = this.ortho ? '#ffd24a' : '#f2f2f2'; x.strokeStyle = 'rgba(0,0,0,.5)'; x.lineWidth = 1;
    x.beginPath(); x.roundRect ? x.roundRect(c - q, c - q, q * 2, q * 2, 3) : x.rect(c - q, c - q, q * 2, q * 2); x.fill(); x.stroke();
    for (const a of P) if (a.z >= 0) cone(a, true);
    this._hit = P.map(a => ({ key: a.key, x: c + a.x * R, y: c - a.y * R, z: a.z }));
  }
  bindCanvas() {
    const cv = this.cv; let st = null;
    cv.addEventListener('pointerdown', (e) => { e.stopPropagation(); st = { x: e.clientX, y: e.clientY, moved: false }; try { cv.setPointerCapture(e.pointerId); } catch {} });
    cv.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.x, dy = e.clientY - st.y;
      if (!st.moved && Math.hypot(dx, dy) < 6) return;
      st.moved = true; st.x = e.clientX; st.y = e.clientY;
      if (this.mode2d) return;                       // en 2D no se rota
      // arrastrar el gizmo gira la cámara alrededor del objetivo
      const c = this.cam, t = this.orbit.target, off = c.position.clone().sub(t), sp = new THREE.Spherical().setFromVector3(off);
      sp.theta -= dx * 0.012; sp.phi = Math.min(this.orbit.maxPolarAngle, Math.max(0.0005, sp.phi - dy * 0.012));
      c.position.copy(t).add(new THREE.Vector3().setFromSpherical(sp)); c.lookAt(t); this.orbit.update();
    });
    cv.addEventListener('pointerup', (e) => {
      if (!st) return; const moved = st.moved; st = null; if (moved) return;
      const r = cv.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, s = r.width;
      if (Math.hypot(px - s / 2, py - s / 2) < s * 0.15) return this.setOrtho(!this.ortho);
      let best = null, bd = s * 0.2;
      for (const h of this._hit || []) { const d = Math.hypot(px - h.x, py - h.y) - h.z * 2; if (d < bd) { bd = d; best = h; } }
      if (best) this.snapTo(best.key);
    });
    cv.addEventListener('pointercancel', () => { st = null; });
  }
  updateUI() {
    const name = this.view ? AXES.find(a => a.key === this.view).name : null;
    this.lab.textContent = (this.ortho ? '≡ ' : '◁ ') + (name || (this.ortho ? 'Iso' : 'Persp'));
    this.lab.title = this.ortho ? 'Vista ortográfica: toca para volver a perspectiva' : 'Perspectiva: toca para vista ortográfica';
    this.el.querySelectorAll('.vg-tabs button').forEach(b => b.classList.toggle('on', (b.dataset.m === '2d') === this.mode2d));
    this.el.classList.toggle('is2d', this.mode2d);
    this._q.set(1, 1, 1, 1); this.draw();
  }
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); return `rgb(${((n >> 16) & 255) * k | 0},${((n >> 8) & 255) * k | 0},${(n & 255) * k | 0})`; }
