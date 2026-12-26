// Deshacer / rehacer: guarda instantáneas de la escena (JSON) y al restaurar solo reconstruye
// los objetos que cambiaron (rápido incluso en escenas grandes y celulares lentos).
import { foto } from './reutilizar.js';

export class History {
  constructor(app, max = 60) {
    this.app = app; this.max = max;
    this.stack = []; this.index = -1;
    this.applying = false; this._t = null;
    this.listeners = new Set();
  }
  onChange(fn) { this.listeners.add(fn); }
  emit() { for (const fn of this.listeners) fn(); }
  get canUndo() { return this.index > 0; }
  get canRedo() { return this.index < this.stack.length - 1; }

  reset() { clearTimeout(this._t); this._t = null; this.stack = [this.snap()]; this.index = 0; this.emit(); }
  snap() { const r = foto(); return JSON.stringify(r ? { ...this.app.serialize(), reusar: r } : this.app.serialize()); }

  // se llama en cada cambio; agrupa cambios seguidos (ej. arrastrar un deslizador) en un solo paso
  schedule() {
    if (this.applying || this.app.playing) return;
    clearTimeout(this._t);
    this._t = setTimeout(() => this.capture(), 350);
  }
  capture() {
    clearTimeout(this._t); this._t = null;
    if (this.applying || this.app.playing) return;
    const s = this.snap();
    if (s === this.stack[this.index]) return;
    this.stack.splice(this.index + 1);
    this.stack.push(s);
    if (this.stack.length > this.max) this.stack.shift();
    this.index = this.stack.length - 1;
    this.emit();
  }
  async undo() {
    if (this._t) this.capture();   // guarda primero el último cambio pendiente
    if (!this.canUndo) return false;
    this.index--; await this.apply(); return true;
  }
  async redo() {
    if (this._t) this.capture();
    if (!this.canRedo) return false;
    this.index++; await this.apply(); return true;
  }
  async apply() {
    this.applying = true;
    try { await this.app.applyState(JSON.parse(this.stack[this.index])); }
    finally { this.applying = false; this.emit(); }
  }
}
