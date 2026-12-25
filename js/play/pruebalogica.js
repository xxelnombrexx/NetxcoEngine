// Prueba de rendimiento de los bloques (v3.22). Se juega 5 minutos en el celular y dice si los
// bloques caben en el presupuesto (2 ms por cuadro). Se crea desde el Hub › Nuevo proyecto.
import { defaultData } from '../core/gameobject.js';
import { emptyLogic, addNode } from '../core/logic.js';
import { DEFAULT_GAME } from '../core/projects.js';
import { resumenGPU } from '../core/gpu.js';
import { h } from '../editor/dom.js';

export const OBJETOS = 110, META_MS = 2, DURA = 300;

/** 20 bloques que se ejecutan completos en cada cuadro: leen el juego, comparan, calculan y guardan */
export function grafoPrueba() {
  const G = emptyLogic(); G.vars = [{ n: 'cuenta', t: 'num', v: 0 }, { n: 'cerca', t: 'bool', v: false }, { n: 'lugar', t: 'vec', v: [0, 0, 0] }];
  const n = (k, t, x, y, p = {}) => { const q = addNode(G, k, t, x, y); Object.assign(q.p, p); return q; };
  const luego = (a, b, o = '▶') => G.links.push({ f: [a.id, o], t: [b.id, 'in'] }), da = (a, o, b, k) => G.links.push({ f: [a.id, o], t: [b.id, k] });
  const t = n('cuando', 'cuadro', 0, 0);
  const guarda1 = n('hacer', 'variable', 260, 0, { nombre: 'cerca', op: '=' }), guarda2 = n('hacer', 'variable', 520, 0, { nombre: 'lugar', op: '=' }), guarda3 = n('hacer', 'variable', 780, 0, { nombre: 'cuenta', op: '=' });
  const si = n('flujo', 'si', 1040, 0), siB = n('flujo', 'si', 1300, 0), rein = n('hacer', 'variable', 1560, 0, { nombre: 'cuenta', op: '=', valor: '0' });
  luego(t, guarda1); luego(guarda1, guarda2); luego(guarda2, guarda3); luego(guarda3, si); luego(si, siB, 'Sí'); luego(si, siB, 'No'); luego(siB, rein, 'Sí');
  const dist = n('dato', 'distancia', 0, 260), comp = n('dato', 'comparar', 260, 260, { op: '<', b: '12' }); da(dist, 'Metros', comp, 'a'); da(comp, 'Sí/No', guarda1, 'valor');
  const pos = n('dato', 'posicion', 0, 460), arma = n('dato', 'vec_hacer', 0, 620, { y: '1' }), suma = n('dato', 'vec_mate', 260, 460, { k: '0.5' }); da(pos, 'Posición', suma, 'a'); da(arma, 'Vector', suma, 'b'); da(suma, 'Vector', guarda2, 'valor');
  const cta = n('dato', 'variable', 520, 260, { nombre: 'cuenta' }), dt = n('dato', 'tiempo', 520, 420), mas = n('dato', 'mate', 780, 260, { op: '+' }); da(cta, 'Valor', mas, 'a'); da(dt, 'Duración del cuadro', mas, 'b'); da(mas, 'Resultado', guarda3, 'valor');
  const cer = n('dato', 'variable', 1040, 260, { nombre: 'cerca' }), sal = n('dato', 'salud', 1040, 420), vive = n('dato', 'comparar', 1300, 420, { op: '>', b: '0' }), yo = n('dato', 'y_o', 1300, 600, { op: 'y' }); da(cer, 'Valor', yo, 'a'); da(sal, 'Salud', vive, 'a'); da(vive, 'Sí/No', yo, 'b'); da(yo, 'Sí/No', si, 'cond');
  const lim = n('dato', 'comparar', 1560, 260, { op: '>', b: '5' }); da(cta, 'Valor', lim, 'a'); da(lim, 'Sí/No', siB, 'cond');
  return G;
}
export function escenaPrueba() {
  const ents = [defaultData('plano', { name: 'Suelo', scl: [40, 40, 1], tag: 'Suelo' }), defaultData('spawn', { pos: [0, 0, 16] }), defaultData('luz', { pos: [0, 6, 0], light: { intensity: 8, distance: 40 } })];
  for (let i = 0; i < OBJETOS; i++) ents.push(defaultData('cubo', { name: `Prueba ${i + 1}`, scl: [0.7, 0.7, 0.7], pos: [(i % 10 - 4.5) * 2, 0.35, (Math.floor(i / 10) - 5.5) * 2], logic: grafoPrueba() }));
  return { format: 'nextco', version: 2, settings: { game: { ...DEFAULT_GAME, pruebaLogica: true, fallDamage: false } }, entities: ents };
}

/** cuadro con las mediciones mientras se juega */
export class PruebaLogica {
  constructor(play) {
    this.play = play; this.t = 0; this.min = []; this.fin = false; this._p = 0; this.nuevo();
    this.txt = h('div', {}); this.el = h('div', { id: 'prueba-logica' }, this.txt);
    document.getElementById('play-ui').append(this.el);
  }
  nuevo() { this.a = { n: 0, ms: 0, bloques: 0, seg: 0, peor: 0 }; }
  update(real) {
    if (this.fin || !(real > 0) || real > 1) return;   // un corte largo (app en segundo plano) no cuenta
    const E = this.play.events, a = this.a; this.t += real; if (this.t < 1) return;   // el primer segundo es de arranque
    a.n++; a.ms += E.msCuadro; a.bloques += E.bloques; a.seg += real; a.peor = Math.max(a.peor, E.msCuadro);
    if (a.seg >= 60 || this.t >= DURA) { this.min.push(a); this.nuevo(); }
    if ((this._p -= real) <= 0) { this._p = 0.5; this.pintar(); }
    if (this.t >= DURA) this.terminar();
  }
  linea(a) { return `${(a.n / a.seg).toFixed(0)} FPS · bloques ${(a.ms / a.n).toFixed(2)} ms`; }
  pintar() {
    const a = this.a, m = Math.floor(this.t / 60), s = String(Math.floor(this.t % 60)).padStart(2, '0');
    this.txt.textContent = `Prueba de bloques ${m}:${s} de 5:00` + (a.n ? `\n${this.linea(a)} · ${Math.round(a.bloques / a.n)} bloques por cuadro` : '');
  }
  informe() {
    const e = this.play.app.engine, peor = Math.max(...this.min.map(a => a.ms / a.n));
    return [`Prueba de bloques · Nextco ${this.play.app.version}`, resumenGPU(e.gpuInfo) + ` · nivel ${e.nivel}`,
      ...this.min.map((a, i) => `Minuto ${i + 1}: ${this.linea(a)} (pico ${a.peor.toFixed(1)} ms)`),
      `Bloques por cuadro: ${Math.round(this.min[0].bloques / this.min[0].n)}`,
      peor <= META_MS ? `RESULTADO: cumple (el peor minuto usó ${peor.toFixed(2)} de ${META_MS} ms)` : `RESULTADO: no cumple (el peor minuto usó ${peor.toFixed(2)} ms y la meta es ${META_MS})`].join('\n');
  }
  terminar() {
    this.fin = true; const t = this.informe(); this.txt.textContent = t;
    this.el.append(h('button', { onclick: () => navigator.clipboard?.writeText(t).then(() => this.play.message('Resultado copiado', 1500)).catch(() => this.play.message('No se pudo copiar: saca una captura', 2500)) }, 'Copiar resultado'));
  }
  dispose() { this.el.remove(); }
}
