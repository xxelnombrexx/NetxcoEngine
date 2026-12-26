// Ventana "Escenas" (orden del juego): lista ordenada, escena inicial,
// incluir/excluir, crear, duplicar, renombrar y borrar. Se mezcla en la clase UI.
import { h, cell, group, btn, bar, select, chk, footer } from './dom.js';

export const ScenesUI = {
  render_escenas(body) {
    const app = this.app, list = app.scenes;
    if (!app.proj) { body.append(footer('Abre un proyecto primero.')); return; }
    body.append(group(`🎬 Escenas del juego (${list.length})`,
      h('div', { class: 'listview scenes' }, ...list.map((s, i) => {
        const cur = s.id === app.sceneId, start = s.id === app.proj.start;
        return h('div', { class: 'li sc-row' + (cur ? ' sel' : '') + (s.inBuild === false ? ' off' : '') },
          h('span', { class: 'sc-n' }, s.inBuild === false ? '—' : String(app.buildScenes.indexOf(s))),
          h('span', { class: 'ico', title: s.kind === 'menu' ? 'Menú' : 'Nivel' }, s.kind === 'menu' ? '🅼' : '🎮'),
          h('div', { class: 'two', onclick: () => { if (!cur) app.openScene(s.id); } }, h('b', {}, s.name), h('small', {}, `${start ? '★ inicial · ' : ''}${s.entities?.length || 0} objetos · ${s.ui?.elements?.length || 0} UI${cur ? ' · abierta' : ''}`)),
          h('label', { class: 'sc-in', title: 'Incluida en el juego' }, chk(s.inBuild !== false, (v) => app.setSceneProp(s.id, 'inBuild', v))),
          btn('↑', () => app.moveScene(s.id, -1), 'mini'), btn('↓', () => app.moveScene(s.id, 1), 'mini'),
          btn('⋯', (e) => this.sceneMenu(s, e.currentTarget), 'mini mt'));
      })),
      footer('El número es el orden en el juego: "Siguiente escena" avanza por esta lista y al terminar vuelve a la escena ★ inicial. Las escenas sin marcar no se incluyen.')));
    const nameIn = h('input', { type: 'text', placeholder: 'Nombre de la escena nueva', style: 'width:100%' });
    const nm = (d) => nameIn.value.trim() || d;
    body.append(group('✚ Nueva escena', h('div', { class: 'cell' }, nameIn),
      bar(btn('🎮 Nivel vacío', () => app.createScene(nm('Nivel ' + (list.filter(s => s.kind !== 'menu').length + 1)), 'nivel', 'vacio'), 'blue'),
        btn('🅼 Menú principal', () => app.createScene(nm('Menú principal'), 'menu', 'menu')),
        btn('👹 Nivel demo', () => app.createScene(nm('Nivel demo'), 'nivel', 'demo')),
        btn('⧉ Copia de la actual', () => app.createScene(nm(app.sceneName + ' (copia)'), app.currentScene()?.kind || 'nivel', 'copia'))),
      footer('"Menú principal" crea una escena de menú (sin jugador) con título, botones Jugar / Opciones / Salir y la deja como inicial.')));
    body.append(group('▶ Probar', bar(btn('▶ Jugar desde la escena inicial', () => app.startPlay(true), 'blue'), btn('▶ Jugar la escena abierta', () => app.startPlay())),
      cell('Escena inicial', select(list.map(s => ({ value: s.id, label: s.name })), app.proj.start, (v) => app.setSceneProp(v, 'start', true)))));
  },
  sceneMenu(s, anchor) {
    const app = this.app;
    this.openMenu('scene-ctx', anchor, [
      { label: 'Abrir', disabled: s.id === app.sceneId, fn: () => app.openScene(s.id) },
      { label: '★ Escena inicial', check: s.id === app.proj.start, fn: () => app.setSceneProp(s.id, 'start', true) },
      { label: s.kind === 'menu' ? '🎮 Convertir en nivel' : '🅼 Convertir en menú', fn: () => app.setSceneProp(s.id, 'kind', s.kind === 'menu' ? 'nivel' : 'menu') },
      '-',
      { label: 'Renombrar…', fn: () => { const n = prompt('Nombre de la escena', s.name); if (n?.trim()) app.renameScene(s.id, n); } },
      { label: 'Duplicar', fn: () => app.duplicateScene(s.id) },
      { label: 'Borrar…', disabled: app.scenes.length <= 1, fn: () => { if (confirm(`¿Borrar la escena "${s.name}"?`)) app.deleteScene(s.id); } },
    ]);
  },
  // menú "Escena" de la barra
  sceneMenuItems() {
    const app = this.app;
    if (!app.proj) return [{ label: 'Sin proyecto abierto', disabled: true, fn: () => {} }];
    return [
      { label: '🎬 Escenas (orden del juego)…', fn: () => this.open('escenas') },
      { label: '▣ Lienzo UI', check: !!app.uiEd?.active, fn: () => this.action('lienzo') },
      { label: '👣 Ver por dónde se puede caminar', check: !!app.verCaminar?.on, fn: () => app.verCaminar.alternar() },
      '-',
      ...app.scenes.map(s => ({ label: `${s.kind === 'menu' ? '🅼' : '🎮'}  ${s.name}${s.id === app.proj.start ? '  ★' : ''}`, check: s.id === app.sceneId, fn: () => app.openScene(s.id) })),
      '-',
      { label: '✚ Nuevo nivel', fn: () => app.createScene('Nivel ' + (app.scenes.filter(s => s.kind !== 'menu').length + 1), 'nivel', 'vacio') },
      { label: '✚ Nuevo menú principal', fn: () => app.createScene('Menú principal', 'menu', 'menu') },
      '-',
      { label: '▶ Jugar desde la escena inicial', fn: () => app.startPlay(true) },
    ];
  },
};
