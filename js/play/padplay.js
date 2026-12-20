// El juego con mando (v3.16): menús, inventario en rueda, cambio de arma, vibración y leyenda con los íconos.
// Caminar, mirar, saltar, usar, disparar, correr y agacharse los lee input.js.
import { mando } from '../core/gamepad.js';
import { Foco, leyenda, iconoPad } from '../ui/padui.js';
import { itemDef } from '../game/items.js';

const CODIGO = { arriba: 'ArrowUp', abajo: 'ArrowDown', izq: 'ArrowLeft', der: 'ArrowRight' };

export class PadJuego {
  constructor(play) {
    this.p = play;
    this.foco = new Foco({ raiz: () => document.getElementById('play-ui'), id: 'pad-foco-juego' });
    this.ley = document.getElementById('pad-leyenda'); this.aviso = document.getElementById('pad-aviso');
    this._key = ''; this.verHasta = 0;
    mando.on('down', (n) => this.act(() => this.down(n)));
    mando.on('nav', (d, rep) => this.act(() => this.nav(d, rep)));
    mando.on('activo', (on) => { if (on) this.verHasta = performance.now() + 9000; });
  }
  act(fn) { try { fn(); } catch (e) { console.error(e); } }
  get on() { return this.p.active && mando.activo && !!this.p.fsm && !this.p.app.console?.open; }
  menu() { return this.p.fsm.is('menu', 'pausa', 'muerto', 'victoria'); }
  down(n) {
    if (!this.on) return;
    const P = this.p, F = P.fsm;
    if (F.is('inventario')) {
      const i = P.hudG.sel;
      if (n === 'sur') { if (P.inventory.slots[i]) { P.useItem(i); mando.vibrar(0.2, 0.4, 60); } }
      else if (n === 'oeste') { if (P.inventory.slots[i]) P.dropItem(i); }
      else if (n === 'este' || n === 'norte' || n === 'panel' || n === 'start') P.toggleInventory(false);
      return;
    }
    if (F.is('jugando')) {
      if (n === 'norte' || n === 'panel') P.toggleInventory(true);
      else if (n === 'l1' || n === 'r1') this.cambiarArma(n === 'r1' ? 1 : -1);
      else if (n === 'select') this.verHasta = performance.now() + 7000;
      return;
    }
    if (this.menu()) {
      if (n === 'sur') this.aceptar();
      else if ((n === 'este' || n === 'start') && F.is('pausa')) P.resume();
    }
  }
  nav(dir, rep) {
    if (!this.on) return;
    const P = this.p, F = P.fsm;
    if (F.is('inventario')) { const n = 12, d = dir === 'der' || dir === 'abajo' ? 1 : -1; P.hudG.select(((P.hudG.sel < 0 ? 0 : P.hudG.sel) + d + n) % n); return; }
    if (!this.menu()) return;
    if (P.canvas.key(CODIGO[dir])) return;
    this.foco.mostrar(true); this.foco.mover(dir);
  }
  aceptar() {
    const P = this.p;
    if (P.canvas.key('Enter')) return;
    this.foco.mostrar(true); this.foco.revisar();
    if (this.foco.actual) this.foco.activar();
  }
  /** L1/R1: arma anterior o siguiente (también manos libres) */
  cambiarArma(d) {
    const P = this.p, inv = P.inventory; if (!inv) return;
    const armas = [-1, ...inv.slots.map((s, i) => (s && itemDef(s.id)?.use === 'equip' ? i : null)).filter(i => i !== null)];
    if (armas.length < 2) { P.hudG?.note('NO TIENES OBJETOS PARA EQUIPAR'); return; }
    const k = armas.indexOf(inv.equipped), sig = armas[((k < 0 ? 0 : k) + d + armas.length) % armas.length];
    inv.equipped = sig; P.syncInvVars?.(); P.hands?.play('equip'); P.sfx?.('interruptor', 0.5, 0.8);
    const s = inv.slots[sig]; P.hudG?.note(sig >= 0 && s ? `EQUIPADO: ${itemDef(s.id).name}` : 'MANOS LIBRES', s?.id || null);
    mando.vibrar(0.15, 0.35, 50);
  }
  /** cada cuadro: rueda del inventario, foco de los menús, leyenda y aviso de "usar" */
  tick() {
    const P = this.p, F = P.fsm, on = this.on;
    if (!F) return;
    P.input.conduciendo = !!P.life?.driving;
    if (on && F.is('inventario') && Math.hypot(mando.lx, mando.ly) > 0.55) {
      const a = Math.atan2(mando.lx, -mando.ly), i = ((Math.round(a / (Math.PI / 6)) % 12) + 12) % 12;
      if (i !== P.hudG.sel) P.hudG.select(i);
    }
    const enMenu = on && this.menu();
    if (!enMenu && this.foco.visible) this.foco.mostrar(false);
    if (enMenu && this.foco.visible) this.foco.revisar();
    // leyenda abajo: siempre en menús e inventario; jugando, unos segundos (SHARE la vuelve a mostrar)
    let ctx = '', pares = [];
    if (on) {
      if (F.is('inventario')) { ctx = 'inv'; pares = [['ls', 'Elegir'], ['sur', 'Usar'], ['oeste', 'Soltar'], ['este', 'Cerrar']]; }
      else if (this.menu()) { ctx = 'menu' + F.current; pares = [['dpad', 'Elegir'], ['sur', 'Aceptar'], ...(F.is('pausa') ? [['este', 'Seguir jugando']] : [])]; }
      else if (F.is('jugando') && P.life?.driving) { ctx = 'auto'; pares = [['r2', 'Acelerar'], ['l2', 'Frenar'], ['ls', 'Volante'], ['oeste', 'Bajarse'], ['este', 'Freno de mano'], ['sur', 'Bocina']]; if (this._ctxAnt !== 'auto') this.verHasta = performance.now() + 7000; }
      else if (F.is('jugando') && performance.now() < this.verHasta) { ctx = 'juego'; pares = [['ls', 'Caminar'], ['rs', 'Mirar'], ['sur', 'Saltar'], ['oeste', 'Usar'], ['r2', 'Disparar'], ['l2', 'Correr'], ['este', 'Agacharse'], ['norte', 'Inventario'], [['l1', 'r1'], 'Arma'], ['start', 'Pausa']]; }
      if (ctx === 'auto' && performance.now() > this.verHasta) { ctx = ''; pares = []; }
    }
    this._ctxAnt = P.life?.driving ? 'auto' : F.current;
    const key = ctx + mando.estilo;
    if (key !== this._key) { this._key = key; this.ley?.replaceChildren(leyenda(pares)); if (this.ley) this.ley.style.visibility = pares.length ? 'visible' : 'hidden'; }
    // aviso "□ Usar" cuando hay algo para usar delante
    const use = P.el.use, ver = on && F.is('jugando') && use && !use.classList.contains('hidden');
    const txt = !ver ? '' : use.dataset.car === 'salir' ? 'Bajarse' : use.dataset.car === 'subir' ? 'Subir al auto' : 'Usar';
    if (txt !== this._aviso) { this._aviso = txt; if (this.aviso) { this.aviso.classList.toggle('on', !!txt); this.aviso.replaceChildren(...(txt ? [iconoPad('oeste'), document.createTextNode(txt)] : [])); } }
  }
}
