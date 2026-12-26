// HUD tipo lentes inteligentes: paneles flotantes con perspectiva 3D que reaccionan al movimiento,
// recuadro AR sobre lo que miras, notificaciones, potenciadores activos y la rueda de inventario de 12 ranuras.
import * as THREE from 'three';
import { CATEGORIES, itemDef, itemIconURL } from '../game/items.js';
import { SLOTS } from '../game/inventory.js';

const EFFECT_INFO = {
  velocidad: { name: 'Velocidad', icon: 'botas' }, salto: { name: 'Super salto', icon: 'resorte' }, gravedad: { name: 'Gravedad baja', icon: 'pluma' },
  escudo: { name: 'Escudo', icon: 'escudo' }, fuerza: { name: 'Furia', icon: 'furia' }, sigilo: { name: 'Sigilo', icon: 'sombra' },
  lentitud: { name: 'Tiempo lento', icon: 'reloj_arena' }, estamina: { name: 'Estamina ∞', icon: 'pulmon' }, iman: { name: 'Imán', icon: 'iman' }, vision: { name: 'Visión nocturna', icon: 'vision' },
};
const $ = (id) => document.getElementById(id);
const _box = new THREE.Box3(), _v = new THREE.Vector3();

export class GlassHUD {
  constructor(play) {
    this.play = play;
    this.root = $('glass'); this.ar = $('ar-box'); this.arLabel = $('look-info');
    this.notes = $('g-notes'); this.buffs = $('g-buffs');
    this.inv = $('inv'); this.ring = $('inv-ring'); this.center = $('inv-center');
    this.equipIcon = $('g-equip-icon'); this.equipName = $('g-equip-name');
    this.sel = -1; this.open = false;
    this.buildRing();
    $('inv-close').addEventListener('click', () => play.toggleInventory(false));
    $('btn-inv').addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); play.toggleInventory(); });
    this.inv.addEventListener('pointerdown', (e) => { if (e.target === this.inv || e.target.classList.contains('inv-bg')) play.toggleInventory(false); });
  }

  // ---------- rueda de inventario ----------
  buildRing() {
    this.slotEls = [];
    const R = this.ring.querySelector('.inv-slots');
    R.replaceChildren();
    for (let i = 0; i < SLOTS; i++) {
      const el = document.createElement('button');
      el.className = 'inv-slot'; el.style.setProperty('--i', i);
      el.innerHTML = '<img alt=""><b class="q"></b><i class="eq">E</i>';
      el.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.select(i); });
      el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') this.select(i); });
      R.append(el); this.slotEls.push(el);
    }
  }
  renderSlots() {
    const inv = this.play.inventory;
    inv.slots.forEach((s, i) => {
      const el = this.slotEls[i], img = el.querySelector('img'), q = el.querySelector('.q');
      el.classList.toggle('empty', !s); el.classList.toggle('sel', i === this.sel); el.classList.toggle('equipped', i === inv.equipped);
      if (s) { img.src = itemIconURL(s.id); img.style.visibility = 'visible'; q.textContent = s.qty > 1 ? '×' + s.qty : ''; el.style.setProperty('--cat', CATEGORIES[itemDef(s.id).cat].color); }
      else { img.style.visibility = 'hidden'; q.textContent = ''; el.style.removeProperty('--cat'); }
    });
    this.ring.style.setProperty('--sel', this.sel >= 0 ? this.sel : 0);
    this.ring.classList.toggle('has-sel', this.sel >= 0);
    this.renderCenter();
  }
  select(i) { this.sel = i; this.renderSlots(); this.play.sfx('interruptor', 0.25, 1.4); }
  renderCenter() {
    const inv = this.play.inventory, s = inv.slots[this.sel], c = this.center;
    c.replaceChildren();
    const add = (tag, cls, txt) => { const e = document.createElement(tag); e.className = cls; e.textContent = txt; c.append(e); return e; };
    if (!s) {
      add('div', 'inv-name', this.sel < 0 ? 'INVENTARIO' : 'RANURA VACÍA');
      add('div', 'inv-desc', `${inv.freeSlots()} de ${SLOTS} libres`);
      add('div', 'inv-hint', 'Toca una ranura');
      return;
    }
    const d = itemDef(s.id), cat = CATEGORIES[d.cat];
    const big = document.createElement('img'); big.className = 'inv-big'; big.src = itemIconURL(s.id); c.append(big);
    add('div', 'inv-name', d.name + (s.qty > 1 ? ` ×${s.qty}` : ''));
    add('div', 'inv-cat', cat.label.toUpperCase()).style.color = cat.color;
    add('div', 'inv-desc', d.desc);
    const acts = add('div', 'inv-acts', '');
    const btn = (label, fn, primary) => { const b = document.createElement('button'); b.textContent = label; if (primary) b.className = 'pri'; b.addEventListener('pointerdown', (e) => { e.stopPropagation(); fn(); }); acts.append(b); };
    const P = this.play, i = this.sel;
    const main = { equip: inv.equipped === i ? 'GUARDAR' : 'EQUIPAR', heal: 'USAR', stamina: 'USAR', buff: 'ACTIVAR', throw: 'LANZAR', toggle: P.flashOn ? 'APAGAR' : 'ENCENDER', random: 'USAR', sound: 'USAR', examine: 'EXAMINAR', compass: 'USAR', key: 'EXAMINAR' }[d.use];
    if (main) btn(main, () => P.useItem(i), true);
    btn('SOLTAR', () => P.dropItem(i));
  }
  show(on) {
    this.open = on;
    if (on) {
      if (this.sel < 0) this.sel = this.play.inventory.slots.findIndex(Boolean);
      this.renderSlots();
      this.inv.classList.remove('hidden');
      requestAnimationFrame(() => requestAnimationFrame(() => this.inv.classList.add('open')));
    } else {
      this.inv.classList.remove('open');
      clearTimeout(this._hideT); this._hideT = setTimeout(() => { if (!this.open) this.inv.classList.add('hidden'); }, 260);
    }
  }

  // ---------- notificaciones ----------
  note(text, icon = null, color = '#dff6ff') {
    const n = document.createElement('div'); n.className = 'g-note';
    n.style.setProperty('--c', color);
    n.innerHTML = (icon ? `<img src="${itemIconURL(icon)}">` : '<i>◆</i>') + '<span></span>';
    n.querySelector('span').textContent = text;
    this.notes.prepend(n);
    while (this.notes.children.length > 4) this.notes.lastChild.remove();
    setTimeout(() => n.classList.add('out'), 2600);
    setTimeout(() => n.remove(), 3000);
  }

  // ---------- por frame ----------
  update(dt) {
    const P = this.play, inv = P.inventory;
    // paralaje 3D de los paneles (como si flotaran dentro del visor)
    const sx = THREE.MathUtils.clamp(P.sway.x, -30, 30), sy = THREE.MathUtils.clamp(P.sway.y, -30, 30);
    const bob = Math.sin(P.bob * 2) * P.amp;
    this.root.style.setProperty('--sx', (sx * 0.12).toFixed(2) + 'deg');
    this.root.style.setProperty('--sy', (-sy * 0.12 + bob * 0.6).toFixed(2) + 'deg');
    this.root.style.setProperty('--tx', (-sx * 0.25).toFixed(1) + 'px');
    this.root.style.setProperty('--ty', (bob * 3 + P.land * 30).toFixed(1) + 'px');
    // arma equipada
    const wid = inv.weaponId;
    if (this._wid !== wid) {
      this._wid = wid;
      this.equipName.textContent = wid ? itemDef(wid).name.toUpperCase() : 'PUÑOS';
      this.equipIcon.style.visibility = wid ? 'visible' : 'hidden';
      if (wid) this.equipIcon.src = itemIconURL(wid);
    }
    P.el.ammo.textContent = inv.weapon?.w?.ammo ? `${inv.count(inv.weapon.w.ammo)}` : '';
    // potenciadores
    const keys = Object.keys(inv.effects).sort().join();
    if (keys !== this._bk) {
      this._bk = keys;
      this.buffs.replaceChildren(...Object.keys(inv.effects).map(k => {
        const d = document.createElement('div'); d.className = 'g-buff'; d.dataset.k = k;
        d.innerHTML = `<img src="${itemIconURL(EFFECT_INFO[k]?.icon || 'gema')}"><span>${EFFECT_INFO[k]?.name || k}</span><i></i>`;
        return d;
      }));
    }
    for (const el of this.buffs.children) { const e = inv.effects[el.dataset.k]; if (e) el.querySelector('i').style.width = (e.t / e.dur * 100).toFixed(1) + '%'; }
    this.updateAR();
  }

  // recuadro AR que encierra lo que estás mirando
  updateAR() {
    const P = this.play, t = P.target, cam = P.app.engine.gameCam;
    // solo marca cosas relevantes (no paredes ni suelos)
    const relevant = t && (t.enemy || t.usable || t.brain || t.d.type === 'objeto' || t.d.type === 'pickup' || t.g.userData.body || t.d.events?.length);
    if (!relevant || t.dist > 28 || !P.showRay) { this.ar.classList.remove('on'); return; }
    _box.setFromObject(t.g);
    if (_box.isEmpty()) { this.ar.classList.remove('on'); return; }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, behind = false;
    for (let i = 0; i < 8; i++) {
      _v.set(i & 1 ? _box.max.x : _box.min.x, i & 2 ? _box.max.y : _box.min.y, i & 4 ? _box.max.z : _box.min.z).project(cam);
      if (_v.z > 1) behind = true;
      x0 = Math.min(x0, _v.x); x1 = Math.max(x1, _v.x); y0 = Math.min(y0, _v.y); y1 = Math.max(y1, _v.y);
    }
    if (behind) { this.ar.classList.remove('on'); return; }
    const W = innerWidth, H = innerHeight;
    let L = (x0 * 0.5 + 0.5) * W, R = (x1 * 0.5 + 0.5) * W, T = (1 - (y1 * 0.5 + 0.5)) * H, B = (1 - (y0 * 0.5 + 0.5)) * H;
    L = Math.max(8, L); R = Math.min(W - 8, R); T = Math.max(8, T); B = Math.min(H - 8, B);
    if (R - L < 24) { const c = (L + R) / 2; L = c - 12; R = c + 12; }
    if (B - T < 24) { const c = (T + B) / 2; T = c - 12; B = c + 12; }
    const s = this.ar.style;
    s.left = L + 'px'; s.top = T + 'px'; s.width = (R - L) + 'px'; s.height = (B - T) + 'px';
    const d = t.d, item = d.type === 'objeto' ? itemDef(d.item?.id) : null;
    const color = t.enemy ? '#ff5a4a' : item ? CATEGORIES[item.cat].color : t.usable ? '#7aff9a' : '#9adfff';
    this.ar.style.setProperty('--c', color);
    const name = item ? item.name : d.name;
    const sub = t.enemy ? `HOSTIL · ${t.enemy.sm.current.toUpperCase()}` : item ? CATEGORIES[item.cat].label.toUpperCase() : (d.tag || '').toUpperCase();
    const txt = `${name}\n${sub} · ${t.dist.toFixed(1)}M${t.usable ? '  ✋' : ''}`;
    if (this.arLabel.textContent !== txt) this.arLabel.textContent = txt;
    this.ar.classList.add('on');
  }
}
