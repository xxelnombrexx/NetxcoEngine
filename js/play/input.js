// Entrada unificada: joystick virtual + arrastre para mirar (táctil), WASD + ratón (PC) y mando (v3.16)
import * as THREE from 'three';
import { mando } from '../core/gamepad.js';

// joystick configurable desde el Lienzo UI: flotante (aparece donde tocas) o fijo
export const JOY = { mode: 'flotante', size: 110, zone: 0.45 };
const joyR = () => JOY.size * 0.45;

export class Input {
  constructor(root) {
    this.root = root;
    this.layer = root.querySelector('#touch-layer');
    this.joy = root.querySelector('#joy');
    this.knob = root.querySelector('#joy-knob');
    this.btnFire = root.querySelector('#btn-fire');
    this.btnJump = root.querySelector('#btn-jump');
    this.btnSprint = root.querySelector('#btn-sprint');
    this.btnUse = root.querySelector('#btn-use');
    this.btnCrouch = root.querySelector('#btn-crouch');

    this.move = new THREE.Vector2();   // x: derecha, y: adelante
    this.look = new THREE.Vector2();   // radianes acumulados desde el último frame
    this.fire = false;
    this.jump = false;
    this.sprint = false; this.sprintHeld = false; this.sprintTap = false;
    this.crouch = false; this.dash = false;
    this.use = false;
    this.pause = false;
    this.enabled = true;
    this.touchSens = 0.0065;
    this.mouseSens = 0.0025;

    this._joy = null;        // {id, ox, oy, x, y}
    this._looks = new Map(); // pointerId -> {x, y}
    this._keys = new Set();
    this._fireBtn = false; this._mouseFire = false; this._jumpQ = false;
    this._bound = false;

    this._onDown = this.onDown.bind(this);
    this._onMove = this.onMove.bind(this);
    this._onUp = this.onUp.bind(this);
    this._onKey = (e) => {
      if (!this.enabled) return;
      if (e.type === 'keydown') {
        this._keys.add(e.code);
        if (e.code === 'Space') this._jumpQ = true;
        if (e.code === 'KeyE') this._useQ = true;
        if (e.code === 'KeyQ') this._dashQ = true;
        if (e.code === 'Escape' || e.code === 'KeyP') this._pauseQ = true;
      }
      else this._keys.delete(e.code);
    };
    this._onMouse = (e) => {
      if (document.pointerLockElement !== this.layer) return;
      this.look.x += e.movementX * this.mouseSens;
      this.look.y += e.movementY * this.mouseSens;
    };
    // botones táctiles: si arrastras el dedo sobre ellos TAMBIÉN giras la cámara
    // (así puedes disparar, saltar o agacharte y apuntar con el mismo pulgar)
    const press = (el, on, off, look = true) => {
      let last = null;
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ } last = { x: e.clientX, y: e.clientY }; on(); el.classList.add('down'); });
      el.addEventListener('pointermove', (e) => {
        if (!last || !look || !this.enabled) return;
        this.look.x += (e.clientX - last.x) * this.touchSens; this.look.y += (e.clientY - last.y) * this.touchSens;
        last.x = e.clientX; last.y = e.clientY;
      });
      const rel = (e) => { e.stopPropagation(); last = null; off(); el.classList.remove('down'); };
      el.addEventListener('pointerup', rel); el.addEventListener('pointercancel', rel);
    };
    press(this.btnFire, () => { this._fireBtn = true; }, () => { this._fireBtn = false; });
    press(this.btnJump, () => { this._jumpQ = true; }, () => {});
    press(this.btnUse, () => { this._useQ = true; }, () => {}, false);
    press(this.btnCrouch, () => { this._crouchBtn = true; }, () => { this._crouchBtn = false; });
    // sprint: toque = alternar (en el aire hace dash si el controlador lo permite)
    press(this.btnSprint, () => { this._sprintTapQ = true; }, () => {});
    // mando: ✕ saltar · □ usar · ○ agacharse · R2 disparar · L2 correr · L3 alternar correr · R3 impulso · OPTIONS pausa
    this.conduciendo = false;
    mando.on('down', (n) => {
      if (!this._bound || !this.enabled) return;
      if (n === 'sur') this._jumpQ = true;
      else if (n === 'oeste') this._useQ = true;
      else if (n === 'r3') this._dashQ = true;
      else if (n === 'l3') this._sprintTapQ = true;
      else if (n === 'start') this._pauseQ = true;
    });
  }

  attach() {
    if (this._bound) return; this._bound = true;
    this.layer.addEventListener('pointerdown', this._onDown);
    this.layer.addEventListener('pointermove', this._onMove);
    this.layer.addEventListener('pointerup', this._onUp);
    this.layer.addEventListener('pointercancel', this._onUp);
    window.addEventListener('keydown', this._onKey);
    window.addEventListener('keyup', this._onKey);
    document.addEventListener('mousemove', this._onMouse);
  }
  detach() {
    if (!this._bound) return; this._bound = false;
    this.layer.removeEventListener('pointerdown', this._onDown);
    this.layer.removeEventListener('pointermove', this._onMove);
    this.layer.removeEventListener('pointerup', this._onUp);
    this.layer.removeEventListener('pointercancel', this._onUp);
    window.removeEventListener('keydown', this._onKey);
    window.removeEventListener('keyup', this._onKey);
    document.removeEventListener('mousemove', this._onMouse);
    if (document.pointerLockElement) document.exitPointerLock?.();
    this.reset();
  }
  reset() {
    this._joy = null; this._looks.clear(); this._keys.clear();
    this._fireBtn = this._mouseFire = this._jumpQ = this._useQ = this._pauseQ = this._sprintToggle = false;
    this.btnSprint?.classList.remove('on');
    this._crouchBtn = this._sprintTapQ = this._dashQ = false;
    this.move.set(0, 0); this.look.set(0, 0);
    this.joy.style.display = JOY.mode === 'fijo' && !this.joy.classList.contains('ctl-off') ? 'block' : 'none';
    this.knob.style.transform = 'translate(0,0)';
  }

  onDown(e) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      if (document.pointerLockElement !== this.layer) { this.layer.requestPointerLock?.(); return; }
      if (e.button === 0) this._mouseFire = true;
      return;
    }
    try { this.layer.setPointerCapture(e.pointerId); } catch { /* puntero sintético */ }
    const w = this.layer.clientWidth, off = this.joy.classList.contains('ctl-off');
    if (JOY.mode === 'fijo' && !off && !this._joy) {
      const r = this.joy.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      if (Math.hypot(e.clientX - cx, e.clientY - cy) < JOY.size * 0.85) { this._joy = { id: e.pointerId, ox: cx, oy: cy, x: 0, y: 0 }; this.onMove(e); return; }
    }
    if (JOY.mode !== 'fijo' && !off && e.clientX < w * JOY.zone && !this._joy) {
      this._joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: 0, y: 0 };
      this.joy.style.display = 'block';
      this.joy.style.left = e.clientX + 'px'; this.joy.style.top = e.clientY + 'px';
      this.knob.style.transform = 'translate(0,0)';
    } else {
      this._looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
  }
  onMove(e) {
    if (this._joy && e.pointerId === this._joy.id) {
      let dx = e.clientX - this._joy.ox, dy = e.clientY - this._joy.oy;
      const len = Math.hypot(dx, dy), R = joyR();
      if (len > R) { dx *= R / len; dy *= R / len; }
      this._joy.x = dx / R; this._joy.y = -dy / R;
      this.knob.style.transform = `translate(${dx}px,${dy}px)`;
      return;
    }
    const l = this._looks.get(e.pointerId);
    if (l) {
      this.look.x += (e.clientX - l.x) * this.touchSens;
      this.look.y += (e.clientY - l.y) * this.touchSens;
      l.x = e.clientX; l.y = e.clientY;
    }
  }
  onUp(e) {
    if (e.pointerType === 'mouse') { if (e.button === 0) this._mouseFire = false; return; }
    if (this._joy && e.pointerId === this._joy.id) { this._joy = null; if (JOY.mode === 'fijo') this.knob.style.transform = 'translate(0,0)'; else this.joy.style.display = 'none'; }
    this._looks.delete(e.pointerId);
  }

  // Llamar una vez por frame
  poll() {
    const k = this._keys;
    const kx = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const ky = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    // mando
    const m = mando, now = performance.now(), dtp = Math.min(0.05, Math.max(0, (now - (this._tPad || now)) / 1000)); this._tPad = now;
    const pad = this.enabled && this._bound && m.conectado && m.activo;
    if (pad && (m.rx || m.ry)) { const k = 2.7 * m.prefs.sens * dtp; this.look.x += m.curva(m.rx) * k; this.look.y += m.curva(m.ry) * k * (m.prefs.invertirY ? -1 : 1); }
    if (kx || ky) this.move.set(kx, ky);
    else if (pad && this.conduciendo && (m.v.r2 > 0.05 || m.v.l2 > 0.05)) this.move.set(m.lx, m.v.r2 - m.v.l2);
    else if (pad && (m.lx || m.ly)) this.move.set(m.lx, -m.ly);
    else if (this._joy) {
      // zona muerta pequeña
      const jx = Math.abs(this._joy.x) < 0.12 ? 0 : this._joy.x, jy = Math.abs(this._joy.y) < 0.12 ? 0 : this._joy.y;
      this.move.set(jx, jy);
    } else this.move.set(0, 0);
    if (this.move.lengthSq() > 1) this.move.normalize();
    this.fire = this._fireBtn || this._mouseFire || k.has('KeyF') || k.has('ControlLeft') || (pad && (this.conduciendo ? m.b.este : m.v.r2 > 0.3));
    this.jump = this._jumpQ; this._jumpQ = false;
    this.use = this._useQ; this._useQ = false;
    this.pause = this._pauseQ; this._pauseQ = false;
    this.sprintHeld = k.has('ShiftLeft') || k.has('ShiftRight') || (pad && !this.conduciendo && m.v.l2 > 0.3);
    this.sprintTap = this._sprintTapQ; this._sprintTapQ = false;
    this.dash = this._dashQ; this._dashQ = false;
    this.crouch = this._crouchBtn || k.has('KeyC') || k.has('KeyX') || (pad && !this.conduciendo && m.b.este);
  }
}
