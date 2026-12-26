// Jugabilidad de objetos: recoger, inventario (rueda), usar/equipar/soltar, combate cuerpo a cuerpo,
// arrojadizos, linterna y potenciadores. Se mezcla dentro de PlayMode.
import { conGrafo } from '../core/elementos.js';
import { mando } from '../core/gamepad.js';
import * as THREE from 'three';
import { ITEMS, CATEGORIES, itemDef, itemTexture } from '../game/items.js';
import { JUGADOR } from '../core/logicdata.js';
import { Inventory } from '../game/inventory.js';
import { defaultData, buildObject, disposeObject } from '../core/gameobject.js';
import { Hands } from './hands.js';
import { GlassHUD } from './glasshud.js';
import { audio } from '../core/audio.js';

const _f = new THREE.Vector3();

export const ItemPlay = {
  initItems() {
    const app = this.app;
    this.inventory = new Inventory();
    this.inventory.onChange(() => this.syncInvVars());
    this.inventory.onExpire = (k) => { this.hudG?.note(`${k.toUpperCase()} TERMINÓ`, null, '#9adfff'); if (k === 'vision') this.applyScreenFx(true); };
    this.hands = this.hands || new Hands(document.getElementById('hands'));
    this.hands.resize(); this.hands.weapon = null; this.hands.leftItem = null; this.hands.anim = null;
    this.hudG = this.hudG || new GlassHUD(this);
    this.hudG.sel = -1; this.hudG.show(false);
    this.items = []; this.runtime = []; this.thrown = []; this.flares = [];
    this.flashOn = false;
    if (!this.flashLight) { this.flashLight = new THREE.SpotLight(0xfff2d0, 0, 22, 0.5, 0.45, 1); this.flashLight.target = new THREE.Object3D(); }
    app.engine.scene.add(this.flashLight, this.flashLight.target);
    for (const g of app.engine.root.children) {
      const d = g.userData.entity;
      if (d?.type === 'objeto' && d.visible !== false) this.items.push(g.userData.rt = { g, d, baseY: g.position.y, t: Math.random() * 6, log: conGrafo(d) });
    }
    // objetos iniciales del proyecto (por defecto: nada)
    for (const part of String(this.game.startItems || '').split(',').map(s => s.trim()).filter(Boolean)) {
      const [id, n] = part.split(':'); if (ITEMS[id]) this.inventory.add(id, parseInt(n) || 1);
    }
    if (!(this.recuerdo?.activo && this._llegada)) this.hands.play('wave');   // al llegar desde otra escena se puede atacar de inmediato
  },
  stopItems() {
    const scene = this.app.engine.scene;
    if (this.worldStreamer) { this.worldStreamer.onReady = this.worldStreamer.onUnload = null; this.worldStreamer = null; }
    this.worldItems = new Map();
    for (const g of this.runtime || []) { g.parent?.remove(g); disposeObject(g); }
    for (const t of this.thrown || []) scene.remove(t.obj);
    for (const f of this.flares || []) { scene.remove(f.light); }
    this.runtime = []; this.thrown = []; this.flares = [];
    if (this.flashLight) { this.flashLight.intensity = 0; scene.remove(this.flashLight, this.flashLight.target); }
    this.hudG?.show(false);
    this.hands?.clear();
    this.app.engine.renderer.domElement.style.filter = '';
  },
  syncInvVars() {
    const ev = this.events; if (!ev) return;
    for (const id of Object.keys(ITEMS)) {
      const n = this.inventory.count(id);
      if (n || ev.vars['item_' + id] !== undefined) ev.vars['item_' + id] = n;
      const v = ITEMS[id].varName; if (v && (n || ev.vars[v] !== undefined)) ev.vars[v] = n;
    }
    this.hands.weapon = this.inventory.weaponId;
    if (this.hudG?.open) this.hudG.renderSlots();
  },

  // ---------- recoger ----------
  pickupObject(it, manual = false) {
    const id = it.d.item?.id, qty = it.d.item?.qty || 1, def = itemDef(id);
    if (!def) return false;
    const left = this.inventory.add(id, qty);
    if (left === qty) { it.lleno = true; if (manual) { this.hudG.note('INVENTARIO LLENO', null, '#ff8a6a'); this.sfx('error', 0.4); } return false; }
    it.d.item.qty = left;
    if (left <= 0) { it.g.visible = false; it.g.userData.hidden = true; it.taken = true; if (it.worldKey) this.worldPicked.add(it.worldKey); }
    this.hands.play('pickup', { item: id });
    this.sfx('pickup', 0.55, 1 + Math.random() * 0.1);
    this.hudG.note(`+ ${def.name}${qty - left > 1 ? ' ×' + (qty - left) : ''}`, id, CATEGORIES[def.cat].color);
    this.events?.trigger(it.g, 'usar');
    // armas: se equipan solas si tienes las manos vacías
    if (def.use === 'equip' && this.inventory.equipped < 0) { this.inventory.equipped = this.inventory.slots.findIndex(s => s?.id === id); this.syncInvVars(); this.hands.play('equip'); }
    return true;
  },
  updateItems(dt) {
    const p = this.pos, magnet = this.inventory.has('iman');
    for (const it of this.items) {
      if (it.taken || !it.g.visible) continue;
      it.t += dt;
      const g = it.g;
      if (magnet) {
        _f.set(p.x - g.position.x, 0, p.z - g.position.z);
        const d = _f.length();
        if (d < 7 && d > 0.3) { g.position.addScaledVector(_f.normalize(), Math.min(d, dt * 6)); it.baseY = THREE.MathUtils.lerp(it.baseY, p.y, dt * 3); }
      }
      g.position.y = it.baseY + 0.12 + Math.sin(it.t * 2.6) * 0.07;
      const dx = g.position.x - p.x, dz = g.position.z - p.z;
      const far = dx * dx + dz * dz > 2500;   // a más de 50 m no se dibuja (ahorra draw calls)
      if (it._far !== far) { it._far = far; for (const c of g.children) c.visible = !far; }
      if (this.game.autoPickup !== false && dx * dx + dz * dz < 0.8 && Math.abs(it.baseY - p.y) < 1.5) {
        if (!it.log) this.pickupObject(it);
        else if (!it.toca) { it.toca = true; it.otra = 0.5; this.events.trigger(g, 'o_toca'); }
        else if (it.lleno && (it.otra -= dt) <= 0) { it.otra = 0.5; it.lleno = false; this.events.trigger(g, 'o_toca'); }   // no cabía: vuelve a probar
      } else it.toca = it.lleno = false;
    }
    this.inventory.update(dt);
    this.updateThrown(dt);
    // linterna: sigue a la cámara
    if (this.flashOn) {
      const cam = this.app.engine.gameCam;
      this.flashLight.position.copy(cam.position);
      this.flashLight.target.position.copy(cam.position).add(_f.set(0, 0, -1).applyQuaternion(cam.quaternion));
    }
    for (let i = this.flares.length - 1; i >= 0; i--) {
      const f = this.flares[i]; f.t -= dt;
      f.light.intensity = Math.max(0, Math.min(1, f.t / 2)) * (3 + Math.random() * 1.5);
      if (Math.random() < dt * 25) this.pfx?.emit('chispas', f.light.position, new THREE.Vector3(0, 1, 0), 2);
      if (f.t <= 0) { this.app.engine.scene.remove(f.light); this.flares.splice(i, 1); }
    }
  },

  // ---------- inventario ----------
  toggleInventory(force) {
    if (!this.fsm) return;
    const open = force ?? !this.fsm.is('inventario');
    if (open && this.fsm.is('jugando')) {
      this.hands.play('glasses');
      this.sfx('interruptor', 0.4, 0.7);
      this.fsm.go('inventario');
      clearTimeout(this._invT); this._invT = setTimeout(() => this.hudG.show(true), 170);
    } else if (!open && this.fsm.is('inventario')) {
      this.hudG.show(false);
      this.hands.play('glassesOff');
      this.fsm.go('jugando');
      setTimeout(() => { this.input.reset(); this.input.enabled = true; }, 0);
    }
  },
  useItem(i) {
    const inv = this.inventory, s = inv.slots[i]; if (!s) return;
    const d = itemDef(s.id), H = this.hudG, id = s.id;
    switch (d.use) {
      case 'equip':
        inv.equipped = inv.equipped === i ? -1 : i; this.syncInvVars();
        this.hands.play('equip'); this.sfx('interruptor', 0.5, 0.8);
        H.note(inv.equipped === i ? `EQUIPADO: ${d.name}` : 'MANOS LIBRES', id);
        break;
      case 'heal':
        if (this.hp >= this.game.hpMax) { H.note('SALUD COMPLETA', id, '#8aff6a'); return; }
        inv.take(i); this.hp = Math.min(this.game.hpMax, this.hp + d.hp); this.hud();
        this.toggleInventory(false); this.hands.play('heal', { item: id }); this.sfx('pickup', 0.6, 0.8); H.note(`+${d.hp} SALUD`, id, '#8aff6a');
        break;
      case 'stamina':
        inv.take(i); this.stamina = this.game.staminaMax; this.toggleInventory(false); this.hands.play('heal', { item: id }); H.note('ESTAMINA LLENA', id, '#5affc8');
        break;
      case 'buff':
        inv.take(i); inv.addEffect(d.fx.effect, d.fx.mult, d.fx.dur);
        this.toggleInventory(false); this.hands.play('buff'); this.sfx('pickup', 0.7, 1.3);
        H.note(`${d.name.toUpperCase()} ACTIVO`, id, CATEGORIES.powerup.color);
        if (d.fx.effect === 'vision') this.applyScreenFx(true);
        break;
      case 'throw':
        this.toggleInventory(false);
        this.hands.play('throw', { onHit: () => { if (this.inventory.consume(id, 1)) this.throwItem(id); } });
        break;
      case 'toggle':
        this.flashOn = !this.flashOn; this.flashLight.intensity = this.flashOn ? 6 : 0;
        this.hands.leftItem = this.flashOn ? 'linterna' : null;
        this.sfx('interruptor', 0.6); H.note(this.flashOn ? 'LINTERNA ENCENDIDA' : 'LINTERNA APAGADA', id); H.renderSlots();
        break;
      case 'random': case 'sound': {
        const m = d.msgs[Math.floor(Math.random() * d.msgs.length)];
        this.toggleInventory(false); this.hands.play('examine', { item: id });
        if (d.snd) this.sfx(d.snd, 0.6, 0.9 + Math.random() * 0.3);
        this.message(m, 2200); H.note(d.name.toUpperCase(), id, CATEGORIES.curiosidad.color);
        break;
      }
      case 'compass': {
        const deg = ((-this.yaw * 180 / Math.PI) % 360 + 360) % 360;
        const dir = ['NORTE', 'NORESTE', 'ESTE', 'SURESTE', 'SUR', 'SUROESTE', 'OESTE', 'NOROESTE'][Math.round(deg / 45) % 8];
        this.toggleInventory(false); this.hands.play('examine', { item: id }); this.message(`Miras al ${dir} (${Math.round(deg)}°)`, 2200);
        break;
      }
      case 'examine': case 'key':
        this.toggleInventory(false); this.hands.play('examine', { item: id }); this.message(d.text || d.desc, 3000);
        break;
    }
  },
  dropItem(i) {
    const s = this.inventory.slots[i]; if (!s) return;
    const id = s.id, def = itemDef(id);
    if (id === 'linterna' && this.flashOn && this.inventory.count('linterna') <= 1) { this.flashOn = false; this.flashLight.intensity = 0; this.hands.leftItem = null; }
    this.inventory.take(i, 1);
    this.spawnDropped(id, 1);
    this.hands.play('throw');
    this.sfx('salto', 0.3, 1.4);
    this.hudG.note(`- ${def.name}`, id, '#9adfff');
    this.hudG.renderSlots();
  },
  async spawnDropped(id, qty) {
    const cam = this.app.engine.gameCam;
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion); _f.y = 0; _f.normalize();
    let x = this.pos.x + _f.x * 1.2, z = this.pos.z + _f.z * 1.2;
    const g0 = this.groundAt(x, z, 0.1, this.pos.y + 1);
    const d = defaultData('objeto', { name: itemDef(id).name, item: { id, qty }, pos: [x, g0 > -Infinity ? g0 : this.pos.y, z] });
    const g = await buildObject(d);
    if (!this.active) { disposeObject(g); return; }
    this.app.engine.root.add(g); this.runtime.push(g);
    g.traverse(o => { if (o.isMesh || o.isSprite) { o.userData.owner = g; this.pickables.push(o); } });
    const it = { g, d, baseY: g.position.y, t: 0 };
    this.items.push(it);
    // no se vuelve a recoger solo hasta que te alejes
    it.taken = true; setTimeout(() => { it.taken = false; }, 1500);
  },

  // ---------- objetos repartidos por los chunks del mapa ----------
  initWorldItems(st) {
    this.worldStreamer = st; this.worldItems = new Map(); this.worldPicked = this.worldPicked || new Set();
    st.onReady = (t) => this.spawnTileItems(t);
    st.onUnload = (t) => this.clearTileItems(t);
    for (const t of st.readyTiles()) this.spawnTileItems(t);
  },
  async spawnTileItems(t) {
    const st = this.worldStreamer, n = Math.max(0, Math.min(30, +(st?.opts.items ?? 6)));
    if (!st || !n || this.worldItems.has(t.key)) return;
    const list = []; this.worldItems.set(t.key, list);
    const spots = t.city.itemSpots || [];
    const pool = Object.entries(ITEMS).filter(([, d]) => d.cat !== 'llave' && !d.fueraMapa);
    const w = { curiosidad: 34, consumible: 24, arrojadizo: 18, municion: 5, powerup: 11, arma: 8 };
    let s = t.seed || 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const pick = (spotType) => {
      const tot = pool.reduce((a, [, d]) => a + (w[d.cat] || 5) * (spotType === 2 && d.cat === 'powerup' ? 2 : 1), 0);
      let r = rnd() * tot;
      for (const [id, d] of pool) { r -= (w[d.cat] || 5) * (spotType === 2 && d.cat === 'powerup' ? 2 : 1); if (r <= 0) return id; }
      return pool[0][0];
    };
    for (let i = 0; i < Math.min(n, spots.length); i++) {
      const key = t.key + ':' + i, id = pick(spots[i][3]);
      if (this.worldPicked.has(key)) continue;
      const p = st.root.localToWorld(new THREE.Vector3(spots[i][0], spots[i][1], spots[i][2]));
      const qty = ITEMS[id].cat === 'municion' ? 4 : 1;
      const d = defaultData('objeto', { name: itemDef(id).name, item: { id, qty }, pos: [p.x, p.y, p.z] });
      const g = await buildObject(d);
      if (!this.active || this.worldItems.get(t.key) !== list) { disposeObject(g); return; }
      this.app.engine.root.add(g); this.runtime.push(g);
      g.traverse(o => { if (o.isMesh || o.isSprite) { o.userData.owner = g; this.pickables.push(o); } });
      const it = { g, d, baseY: g.position.y, t: rnd() * 3, worldKey: key };
      this.items.push(it); list.push(it);
    }
  },
  clearTileItems(t) {
    const list = this.worldItems.get(t.key); if (!list) return;
    this.worldItems.delete(t.key);
    const gs = new Set(list.map(it => it.g));
    this.items = this.items.filter(it => !gs.has(it.g));
    this.pickables = this.pickables.filter(o => !gs.has(o.userData.owner));
    this.runtime = this.runtime.filter(g => !gs.has(g));
    for (const g of gs) { g.parent?.remove(g); disposeObject(g); }
  },

  // ---------- combate ----------
  attack(eye) {
    if (this.hands.busy) return;
    this.apuntar(eye);
    const w = this.inventory.weapon, inv = this.inventory, power = inv.mult('fuerza');
    if (!w) {
      this.hands.play('punch', { onHit: () => this.melee({ dmg: 0.5 * power, range: 1.45, knock: 2, anim: 'punch' }, eye) });
      this.sfx('salto', 0.35, 1.6); this.fireCd = 0.3; mando.vibrar(0.1, 0.3, 50); return;
    }
    if (w.w.anim === 'shoot') {
      const bala = w.w.ammo;
      if (!this.cheats.infAmmo && inv.count(bala) <= 0) { this.hudG.note('SIN ' + itemDef(bala).name.toUpperCase(), bala, '#ff8a6a'); this.sfx('error', 0.5); this.fireCd = 0.5; return; }
      if (!this.cheats.infAmmo) inv.consume(bala, 1);
      this.hands.play('shoot'); this.shoot(eye, w.w.tiro || 1); this.fireCd = w.w.cd; mando.vibrar(0.55, 0.8, 90); return;
    }
    this.hands.play(w.w.anim, { onHit: () => this.melee({ ...w.w, dmg: w.w.dmg * power }, eye) });
    this.sfx('salto', 0.4, 0.9 + Math.random() * 0.2);
    this.fireCd = w.w.cd;
  },
  melee(w, eye) {
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const wide = w.anim === 'slash' || w.anim === 'smash';
    const hits = [];
    for (const e of this.enemies) {
      if (e.sm.is('muerto') || e.g.userData.hidden) continue;
      const dx = e.g.position.x - this.pos.x, dz = e.g.position.z - this.pos.z, d = Math.hypot(dx, dz);
      if (d > w.range + 0.45) continue;
      const cos = (dx * fx + dz * fz) / Math.max(d, 1e-4);
      if (cos < (wide ? 0.45 : 0.72) && d > 0.7) continue;
      if (this.blocked(eye, new THREE.Vector3(e.g.position.x, e.g.position.y + 1, e.g.position.z))) continue;
      hits.push({ e, d, dx, dz });
    }
    hits.sort((a, b) => a.d - b.d);
    const list = wide ? hits.slice(0, 3) : hits.slice(0, 1);
    if (!list.length && this.life?.melee(w.range, w.dmg)) { this.acierta(null, w.dmg, 'golpe', this.pos, 'Peatón'); this.sfx('aterrizar', 0.9, 1.2); this.shakeAdd(0.18); return; }
    for (const h of list) {
      this.hitEnemy(h.e, w.dmg); this.acierta(h.e.g, w.dmg, 'golpe', h.e.g.position);
      const k = (w.knock || 1) * 0.12 / Math.max(h.d, 0.3);
      const p = h.e.g.position.clone(); p.x += h.dx * k; p.z += h.dz * k;
      this.collide(p, 0.4, h.e.g.position.y, 1.6); h.e.g.position.x = p.x; h.e.g.position.z = p.z;
      const bp = new THREE.Vector3(h.e.g.position.x, h.e.g.position.y + 1, h.e.g.position.z);
      this.pfx?.blood(bp, eye.clone().sub(bp));
    }
    if (list.length) { this.sfx('aterrizar', 0.9, 1.2); this.shakeAdd(0.18); this.recoil = Math.min(0.05, (this.recoil || 0) + 0.02); return; }
    let t = this.target; if (this.fixed?.active) t = this.enFrente(w.range + 0.3) || t;
    if (t && !t.enemy && t.dist <= w.range + 0.3) {
      t.brain?.event('disparo'); this.events?.trigger(t.g, 'disparo'); this.acierta(t.g, w.dmg, 'golpe', t.point);
      if (t.g.userData.body) this.physics.impulse(t.g.userData.body, t.point.clone().sub(eye).normalize().multiplyScalar(3 + (w.knock || 0)));
      this.pfx?.impact(t.point, eye.clone().sub(t.point));
      this.sfx('aterrizar', 0.7, 1.5); this.shakeAdd(0.1);
    }
  },

  // ---------- arrojadizos ----------
  throwItem(id) {
    const def = itemDef(id), cam = this.app.engine.gameCam;
    const dir = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const spr = new THREE.Sprite(new THREE.SpriteMaterial({ map: itemTexture(id) }));
    spr.scale.setScalar(0.4);
    spr.position.copy(cam.position).addScaledVector(dir, 0.5);
    const vel = dir.multiplyScalar(13).add(new THREE.Vector3(0, 3, 0)).add(new THREE.Vector3(this.vel.x, 0, this.vel.z));
    this.app.engine.scene.add(spr);
    this.thrown.push({ obj: spr, vel, nombre: def.name, kind: def.th.kind, th: def.th, life: 4 });
    this.sfx('salto', 0.5, 1.2);
  },
  updateThrown(dt) {
    for (let i = this.thrown.length - 1; i >= 0; i--) {
      const t = this.thrown[i], o = t.obj;
      t.life -= dt; t.vel.y -= 20 * dt; o.position.addScaledVector(t.vel, dt);
      o.material.rotation += dt * 12;
      let hit = t.life <= 0 || this.colliders.some(b => b.containsPoint(o.position));
      const g = this.groundAt(o.position.x, o.position.z, 0.05, o.position.y + 0.1);
      if (g > -Infinity && o.position.y <= g + 0.1) hit = true;
      let enemy = null;
      for (const e of this.enemies) if (!e.sm.is('muerto') && Math.hypot(e.g.position.x - o.position.x, e.g.position.z - o.position.z) < 0.6 && o.position.y < e.g.position.y + 1.9) { enemy = e; hit = true; break; }
      if (!hit) continue;
      this.app.engine.scene.remove(o); o.material.dispose(); this.thrown.splice(i, 1);
      const P = o.position.clone(), up = new THREE.Vector3(0, 1, 0); this._con = t.nombre;
      const caja = enemy ? null : this.colliders.find(b => b.containsPoint(P)), tocado = enemy?.g || (caja && this.boxOwner.get(caja)) || null;
      if (t.kind === 'petardo') {
        audio.play('proc:explosion', { pos: P, volume: 1 }); this.pfx?.emit('chispas', P, up, 24); this.pfx?.emit('polvo', P, up, 14);
        this.shakeAdd(Math.max(0.15, 0.9 - P.distanceTo(this.pos) * 0.08));
        for (const e of this.enemies) if (!e.sm.is('muerto') && e.g.position.distanceTo(P) < t.th.radius) { this.hitEnemy(e, t.th.dmg); this.acierta(e.g, t.th.dmg, 'explosion', P); }
        for (const g of this.events.deObjeto.keys()) if (g.userData.entity.type !== 'enemigo' && this.events.deObjeto.get(g).golpe && g.position.distanceTo(P) < t.th.radius) this.acierta(g, t.th.dmg, 'explosion', P);
        for (const b of this.physics.bodies) { const d = b.pos.distanceTo(P); if (d < t.th.radius) this.physics.impulse(b, b.pos.clone().sub(P).normalize().multiplyScalar(8 / Math.max(1, d)).add(new THREE.Vector3(0, 4, 0))); }
        if (this.pos.distanceTo(P) < t.th.radius * 0.7) this.damage(20);
      } else if (t.kind === 'bengala') {
        const L = new THREE.PointLight(0xff5530, 4, 12, 1); L.position.copy(P).add(new THREE.Vector3(0, 0.3, 0));
        this.app.engine.scene.add(L); this.flares.push({ light: L, t: 20 });
        audio.play('proc:fuego', { pos: P, volume: 0.6 }).then(v => setTimeout(() => v?.stop(), 2000));
      } else {
        audio.play(t.kind === 'botella' ? 'proc:interruptor' : 'proc:aterrizar', { pos: P, volume: 1, rate: t.kind === 'botella' ? 0.6 : 1.8 });
        this.pfx?.emit(t.kind === 'botella' ? 'chispas' : 'impacto', P, up, 10);
        // distracción: los enemigos cercanos van hacia el ruido
        for (const e of this.enemies) if (!e.sm.is('muerto') && e.g.position.distanceTo(P) < 10 && e.sm.is('idle')) e.sm.go('persecucion');
      }
      if (enemy && t.th.dmg) this.hitEnemy(enemy, t.th.dmg);
      if (tocado && t.kind !== 'petardo') this.acierta(tocado, t.th.dmg, 'lanzado', P);
      this.events.ruido(P, t.kind === 'petardo' ? 60 : 14, JUGADOR); this._con = null;
    }
  },
};
