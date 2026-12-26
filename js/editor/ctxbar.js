// Barra de íconos contextual (v3.6): flota abajo de la vista 3D y cambia según lo elegido.
// Reúne lo que más se usa con ese tipo de objeto, para no tener que buscarlo en menús o en el Inspector.
import { h } from './dom.js';
import { prefs } from './prefs.js';

const PRIMS = ['cubo', 'plano', 'cilindro', 'esfera', 'cono', 'piramide', 'prisma', 'capsula', 'toroide', 'icosaedro', 'rampa', 'escalera', 'arco'];

export class CtxBar {
  constructor(app) {
    this.app = app; this.key = '';
    this.el = h('div', { id: 'ctxbar', class: 'hidden', role: 'toolbar', 'aria-label': 'Acciones del objeto elegido' });
    document.getElementById('editor-ui')?.append(this.el);
    app.on('select', () => this.refresh(true));
    app.engine.updaters.add(() => this.refresh());
  }
  visible() {
    const a = this.app, ws = a.ui?.ws?.cur;
    return prefs.ctxBar !== false && !a.playing && a.selected && a.objects.has(a.selected) && (!ws || ws === 'escena')
      && !a.worldEd?.active && !a.traza?.on && !a.uiEd?.active && document.body.classList.contains('editing')
      && (document.getElementById('viewport')?.clientWidth || 999) > 250;   // con la vista muy angosta no cabe
  }
  refresh(force) {
    const on = this.visible();
    this.el.classList.toggle('hidden', !on); if (!on) { this.key = ''; return; }
    const d = this.app.objects.get(this.app.selected).userData.entity;
    const key = d.id + '|' + d.type + '|' + (d.visible === false) + '|' + !!d.light?.shadow + '|' + (d.shadow?.cast ?? true);
    if (!force && key === this.key) return; this.key = key;
    this.render(d);
  }
  render(d) {
    const app = this.app, ui = app.ui, id = d.id;
    const b = (ic, label, fn, cls = '') => h('button', { class: 'cx ' + cls, title: label, 'aria-label': label, onclick: (e) => { e.stopPropagation(); fn(); } }, h('i', {}, ic), h('small', {}, label));
    const sep = () => h('span', { class: 'cx-sep' });
    const items = [h('b', { class: 'cx-name', title: d.name }, d.name)];
    // propias del tipo
    if (d.type === 'malla') items.push(b('◆', 'Editar malla', () => ui.ws?.go('malla')), b('▦', 'UV', () => ui.ws?.go('uv')), b('🖌', 'Pintar', () => ui.ws?.go('pintura')), b('◍', 'Material', () => ui.ws?.go('material')), sep());
    else if (PRIMS.includes(d.type)) items.push(b('◆', 'A malla', () => { if (confirm(`¿Convertir "${d.name}" en una malla editable? (podrás modelarla, desplegar sus UV y pintarla)`)) app.worldEd?.convertSelected(); }), sep());
    else if (d.type === 'calle') items.push(b('✎', 'Dibujar', () => app.traza.abrir(id)));
    else if (d.type === 'luz') items.push(b('◐', d.light?.shadow ? 'Sin sombra' : 'Con sombra', () => { d.light = { ...(d.light || {}), shadow: !d.light?.shadow }; app.updateEntity(id); app.changed(); ui.renderInspector(true); this.refresh(true); }), sep());
    if (['malla', 'modelo', 'terreno', ...PRIMS].includes(d.type)) {
      const cast = d.shadow?.cast ?? true;
      items.push(b('◑', cast ? 'Da sombra' : 'Sin sombra', () => { d.shadow = { ...(d.shadow || {}), cast: !cast }; app.changed(); ui.renderInspector(true); this.refresh(true); ui.toast(cast ? 'Ya no proyecta sombra' : 'Proyecta sombra (se ve en la vista Render)'); }, cast ? 'on' : ''));
    }
    // comunes
    items.push(
      b('◎', 'Enfocar', () => app.editor.focus(app.objects.get(id))),
      b('⧉', 'Duplicar', () => app.duplicate(id)),
      b(d.visible === false ? '◌' : '👁', d.visible === false ? 'Mostrar' : 'Ocultar', () => { d.visible = d.visible === false; app.updateEntity(id); ui.renderHierarchy?.(); this.refresh(true); }),
      b('ⓘ', 'Inspector', () => { ui.toggleDock('right', true); ui.renderInspector(true); }),
      b('🗑', 'Eliminar', () => { if (confirm(`¿Eliminar "${d.name}"?`)) app.removeEntity(id); }, 'red'),
      b('×', 'Soltar', () => app.select(null), 'cx-x'));
    this.el.replaceChildren(...items);
  }
}
