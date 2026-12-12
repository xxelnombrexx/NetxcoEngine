// Inventario de 12 ranuras + efectos temporales (potenciadores)
import { ITEMS, itemDef, stackOf } from './items.js';

export const SLOTS = 12;

export class Inventory {
  constructor() { this.slots = new Array(SLOTS).fill(null); this.equipped = -1; this.effects = {}; this.listeners = new Set(); }
  onChange(fn) { this.listeners.add(fn); }
  emit() { for (const fn of this.listeners) fn(); }

  count(id) { return this.slots.reduce((n, s) => n + (s?.id === id ? s.qty : 0), 0); }
  freeSlots() { return this.slots.filter(s => !s).length; }
  // agrega; devuelve cuántas unidades NO cupieron
  add(id, qty = 1) {
    if (!ITEMS[id]) return qty;
    const max = stackOf(id);
    for (const s of this.slots) if (s && s.id === id && s.qty < max && qty > 0) { const k = Math.min(qty, max - s.qty); s.qty += k; qty -= k; }
    for (let i = 0; i < SLOTS && qty > 0; i++) if (!this.slots[i]) { const k = Math.min(qty, max); this.slots[i] = { id, qty: k }; qty -= k; }
    this.emit();
    return qty;
  }
  take(index, qty = 1) {
    const s = this.slots[index]; if (!s) return null;
    const k = Math.min(qty, s.qty); s.qty -= k;
    if (s.qty <= 0) { this.slots[index] = null; if (this.equipped === index) this.equipped = -1; }
    this.emit();
    return { id: s.id, qty: k };
  }
  consume(id, qty = 1) {
    for (let i = 0; i < SLOTS && qty > 0; i++) { const s = this.slots[i]; if (s?.id === id) { const k = Math.min(qty, s.qty); this.take(i, k); qty -= k; } }
    return qty === 0;
  }
  get weapon() { const s = this.slots[this.equipped]; return s ? itemDef(s.id) : null; }
  get weaponId() { return this.slots[this.equipped]?.id || null; }

  // ---- efectos ----
  addEffect(effect, mult, dur) { this.effects[effect] = { mult, t: dur, dur }; this.emit(); }
  mult(effect, def = 1) { return this.effects[effect] ? this.effects[effect].mult : def; }
  has(effect) { return !!this.effects[effect]; }
  update(dt) {
    let changed = false;
    for (const [k, e] of Object.entries(this.effects)) { e.t -= dt; if (e.t <= 0) { delete this.effects[k]; changed = true; this.onExpire?.(k); } }
    if (changed) this.emit();
  }
}
