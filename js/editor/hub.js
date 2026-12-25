// Hub de proyectos: pantalla de inicio para abrir, crear, duplicar o borrar proyectos
// antes de entrar al editor. Se abre al iniciar (se puede desactivar) o desde Archivo › Hub de proyectos.
import { projects } from '../core/projects.js';
import { h, fmtDate, stripExt } from './dom.js';
import { BRAND, logoEl } from '../core/brand.js';

const TEMPLATES = [
  { k: 'vacio', icon: '◻', name: 'Vacío 3D', desc: 'Suelo, luz y punto de inicio. Para empezar desde cero.' },
  { k: 'menu', icon: '🅼', name: 'Juego con menú', desc: 'Escena de menú principal + Nivel 1 con pausa, muerte y victoria hechas con el Lienzo UI.' },
  { k: 'demo', icon: '👹', name: 'FPS retro', desc: 'El nivel de demostración con enemigos, objetos, eventos y física.' },
  { k: 'mundo', icon: '🚓', name: 'Valparaíso Libre (mundo abierto)', desc: 'Demo de mundo abierto: calles reales de Valparaíso, autos manejables, tráfico, peatones, policía con ★, dinero, 5 misiones, minimapa y menú.' },
  { k: 'mapa', icon: '🗺', name: 'Mapa real (OSM)', desc: 'Proyecto vacío que abre el editor de mapas de OpenStreetMap (ej. Valparaíso).' },
  { k: 'prueba', icon: '⏱', name: 'Prueba de bloques', desc: 'Mide 5 minutos la lógica en tu celular: 110 objetos y 2.000 bloques en cada cuadro. Crea el proyecto y pulsa ▶.' },
];
const VER = () => window.app?.version || '';

export class ProjectHub {
  constructor(app) {
    this.app = app; this.tab = 'proyectos'; this.q = ''; this.sort = 'fecha';
    this.el = h('div', { id: 'hub', class: 'hidden' });
    document.body.append(this.el);
  }
  get open() { return !this.el.classList.contains('hidden'); }
  show(boot = false) {
    if (this.app.playing) return;
    this.boot = boot || !this.app.projectId;
    if (!this.boot) { this.app.captureThumb(); this.app.saveLocal(true); }
    this.el.classList.remove('hidden');
    document.body.classList.add('hub-open');
    this.render();
  }
  hide() {
    if (!this.app.projectId) return;   // sin proyecto abierto no hay editor al que volver
    this.el.classList.add('hidden'); document.body.classList.remove('hub-open');
  }
  async openProject(id) {
    this.el.querySelector('.hub-main')?.classList.add('busy');
    const same = id === this.app.projectId;
    const ok = same ? true : await this.app.openProject(id);
    if (ok !== false) this.hide();
    this.el.querySelector('.hub-main')?.classList.remove('busy');
  }
  render() {
    const side = h('nav', { class: 'hub-side' },
      h('div', { class: 'hub-logo' }, logoEl(40), h('div', {}, h('b', {}, BRAND.product), h('small', {}, BRAND.tagline + ' · Hub · v' + VER()))),
      ...[['proyectos', '📁 Proyectos'], ['nuevo', '✚ Nuevo proyecto'], ['aprender', '📖 Aprender']].map(([k, l]) => h('button', { class: 'hub-tab' + (this.tab === k ? ' on' : ''), onclick: () => { this.tab = k; this.render(); } }, l)),
      h('div', { class: 'hub-sp' }),
      h('label', { class: 'hub-start' }, h('input', { type: 'checkbox', checked: localStorage.getItem('nextco_hub') !== '0', onchange: (e) => localStorage.setItem('nextco_hub', e.target.checked ? '1' : '0') }), ' Mostrar el Hub al iniciar'),
      this.app.projectId ? h('button', { class: 'abtn', onclick: () => this.hide() }, '◀ Volver al editor') : null);
    const main = h('section', { class: 'hub-main' });
    if (this.tab === 'proyectos') this.renderProjects(main);
    else if (this.tab === 'nuevo') this.renderNew(main);
    else this.renderLearn(main);
    this.el.replaceChildren(h('div', { class: 'hub-win' }, h('div', { class: 'titlebar' }, h('span', { class: 'tb-title' }, h('b', {}, BRAND.product + ' · Hub'))), h('div', { class: 'hub-body' }, side, main)));
  }
  renderProjects(main) {
    const q = this.q.trim().toLowerCase();
    let list = projects.list().filter(p => !q || p.name.toLowerCase().includes(q));
    if (this.sort === 'nombre') list.sort((a, b) => a.name.localeCompare(b.name));
    const search = h('input', { type: 'search', placeholder: '🔍 Buscar proyecto', value: this.q, oninput: (e) => { this.q = e.target.value; clearTimeout(this._st); this._st = setTimeout(() => { this.render(); const s = this.el.querySelector('.hub-top input'); s?.focus(); s?.setSelectionRange(s.value.length, s.value.length); }, 200); } });
    main.append(h('div', { class: 'hub-top' }, h('h2', {}, 'Proyectos'), search,
      h('span', { class: 'popup' }, (() => { const s = h('select', { onchange: () => { this.sort = s.value; this.render(); } }, h('option', { value: 'fecha' }, 'Recientes'), h('option', { value: 'nombre' }, 'Nombre')); s.value = this.sort; return s; })()),
      h('button', { class: 'abtn blue', onclick: () => { this.tab = 'nuevo'; this.render(); } }, '✚ Nuevo'),
      h('button', { class: 'abtn', onclick: () => this.importJSON() }, 'Importar…'),
      h('button', { class: 'abtn', onclick: () => this.app.ui.receiveUI() }, '📥 Recibir')));
    if (!list.length) { main.append(h('div', { class: 'hub-empty' }, q ? 'Sin resultados' : 'Aún no hay proyectos. Crea uno nuevo.')); return; }
    main.append(h('div', { class: 'hub-grid' }, ...list.map(p => {
      const th = projects.thumb(p.id), cur = p.id === this.app.projectId;
      const more = h('button', { class: 'hub-more mt', title: 'Más', onclick: (e) => { e.stopPropagation(); this.menu(p, more); } }, '⋯');
      return h('div', { class: 'hub-card' + (cur ? ' cur' : ''), onclick: () => this.openProject(p.id) },
        h('div', { class: 'hub-th', style: th ? `background-image:url(${th})` : '' }, th ? null : logoEl(40, { mono: true }), cur ? h('i', { class: 'hub-badge' }, 'ABIERTO') : null),
        h('div', { class: 'hub-info' }, h('b', {}, p.name), h('small', {}, `${p.scenes || 1} escena${(p.scenes || 1) > 1 ? 's' : ''} · ${p.count || 0} objetos`), h('small', {}, fmtDate(p.modified))),
        more);
    })));
  }
  menu(p, anchor) {
    const ui = this.app.ui;
    ui.openMenu('hub', anchor, [
      { label: 'Abrir', fn: () => this.openProject(p.id) },
      { label: 'Renombrar…', fn: () => { const n = prompt('Nombre del proyecto', p.name); if (n?.trim()) { projects.rename(p.id, n.trim()); if (p.id === this.app.projectId) this.app.emit('project'); this.render(); } } },
      { label: 'Duplicar', fn: () => { if (p.id === this.app.projectId) this.app.saveLocal(true); projects.duplicate(p.id); this.render(); } },
      { label: '📦 Exportar (.nextco)…', fn: () => this.app.ui.exportPackageUI(p.id) },
      { label: '🌐 Compilar juego web…', fn: async () => { if (p.id !== this.app.projectId) await this.app.openProject(p.id, false); this.hide(); this.app.ui.open('compilar'); } },
      '-',
      { label: 'Borrar…', disabled: p.id === this.app.projectId, fn: () => { if (confirm(`¿Borrar "${p.name}" para siempre?`)) { projects.remove(p.id); this.render(); } } },
    ]);
    // el menú desplegable debe quedar sobre el Hub
    ui.drop.style.zIndex = 96;
  }
  renderNew(main) {
    let pick = this._pick || 'menu';
    const name = h('input', { type: 'text', placeholder: 'Nombre del proyecto', value: this._name || '', oninput: (e) => { this._name = e.target.value; } });
    main.append(h('div', { class: 'hub-top' }, h('h2', {}, 'Nuevo proyecto')),
      h('div', { class: 'hub-tpls' }, ...TEMPLATES.map(t => h('button', { class: 'hub-tpl' + (pick === t.k ? ' on' : ''), onclick: () => { this._pick = t.k; this.render(); } },
        h('span', { class: 'glyph big' }, t.icon), h('b', {}, t.name), h('small', {}, t.desc)))),
      h('div', { class: 'hub-create' }, name, h('button', { class: 'abtn blue', onclick: async () => {
        const n = (this._name || '').trim() || TEMPLATES.find(t => t.k === pick).name;
        this._name = '';
        if (pick === 'mundo') return this.buildOpenWorld(n);
        await this.app.newProject(n, pick === 'mapa' ? 'vacio' : pick);
        this.hide();
        if (pick === 'mapa') this.app.ui.open('mapa');
      } }, 'Crear proyecto')));
  }
  async buildOpenWorld(name) {
    const main = this.el.querySelector('.hub-main'), out = h('pre', { class: 'hub-log' });
    main.replaceChildren(h('div', { class: 'hub-top' }, h('h2', {}, '🚓 Construyendo "' + name + '"…')), out);
    const log = (t) => { out.textContent += t + '\n'; out.scrollTop = out.scrollHeight; };
    try {
      const { createOpenWorldProject } = await import('../demo/openworld.js');
      await createOpenWorldProject(this.app, { name, real: navigator.onLine !== false }, log);
      this.hide();
      this.app.ui.toast('▶ Juego › Jugar desde la escena inicial', 5000);
    } catch (e) { console.error(e); log('Error: ' + e.message); }
  }
  renderLearn(main) {
    const tip = (t, d) => h('div', { class: 'hub-tip' }, h('b', {}, t), h('p', {}, d));
    main.append(h('div', { class: 'hub-top' }, h('h2', {}, 'Cómo se arma un juego')),
      tip('1 · Proyecto y escenas', 'Un proyecto es tu juego. Tiene varias escenas: menús y niveles. En Archivo › Escenas eliges el orden y cuál se abre primero (la escena inicial).'),
      tip('2 · Lienzo UI', 'Botón ▣ de la barra: diseña menús, HUD y pantallas encima del mundo 3D. Anclas, pivote y tamaño; texto con contorno, degradado, sombra, efectos y etiquetas de texto enriquecido.'),
      tip('3 · Botones con acciones', '"Cargar escena", "Siguiente escena", "Continuar", "Mostrar/ocultar elemento"… Un botón Jugar en el menú carga el Nivel 1.'),
      tip('4 · Pantallas por estado', 'Cada elemento se muestra siempre, solo jugando (HUD), en pausa, al morir o al ganar. Si existe una pantalla de pausa propia, reemplaza a la integrada.'),
      tip('5 · Probar', '▶ juega la escena abierta. Juego › Jugar desde la escena inicial prueba el juego completo, con menú incluido.'));
  }
  importJSON() {
    const inp = h('input', { type: 'file', accept: '.nextco,.zip,.json,application/json,application/zip', style: 'display:none' });
    inp.onchange = async () => {
      const f = inp.files[0]; inp.remove(); if (!f) return;
      try {
        const { importPackage } = await import('../core/package.js');
        await importPackage(f, { name: stripExt(f.name).replace(/_web$/, '') }); this.render(); this.app.ui.toast('Proyecto importado');
      } catch (e) { this.app.ui.toast('Error: ' + e.message, 3500); }
    };
    document.body.append(inp); inp.click();
  }
}
