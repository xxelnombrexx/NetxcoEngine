// Ventanas de componentes: Partículas, Eventos, Máquina de estados, Animación (línea de tiempo), Física y Sprite
import { duenoDe } from '../core/elementos.js';
import * as THREE from 'three';
import { h, cell, group, footer, btn, bar, select, num, chk, txt, color, range, pair, vec3 } from './dom.js';
import { PARTICLE_PRESETS, PARTICLE_DEFAULTS, presetConfig } from '../core/particles.js';
import { PARTICLE_TEXTURES, SPRITE_SOURCES } from '../core/textures.js';
import { EVENT_TRIGGERS, EVENT_ACTIONS, EVENT_PRESETS, emptyEvent } from '../core/events.js';
import { FSM_ACTIONS, FSM_EVENTS, FSM_TEMPLATES, emptyFsm } from '../core/fsm.js';
import { TRACKS, EASES, emptyAnimator, emptyClip, applyClip, setKey, removeKeysAt, snapshot } from '../core/animation.js';
import { PHYSICS_DEFAULTS } from '../core/physics.js';
import { SPRITE_DEFAULTS, BILLBOARDS, TAGS } from '../core/gameobject.js';
import { assets } from '../core/assets.js';
import { ITEMS } from '../game/items.js';
import { audio, SOUND_LABELS, PROC_SOUNDS, AUDIO_DEFAULTS } from '../core/audio.js';
import { CONTROLLER_DEFAULTS, CONTROLLER_PRESETS, CONTROLLER_LABELS, controllerFromPreset } from '../play/controller.js';

// ======================= Controlador del jugador (en el Spawn) =======================
export function playerGroup(ui, d, upd) {
  const c = d.player = { ...CONTROLLER_DEFAULTS, ...(d.player || {}) };
  const set = (k, v) => { c[k] = v; c.preset = 'personalizado'; upd(); };
  const n = (k, step, min = 0) => cell(CONTROLLER_LABELS[k], num(c[k], (v) => set(k, Math.max(min, v)), step));
  const b = (k, label) => cell(label, chk(c[k], (v) => { set(k, v); ui.renderInspector(); }));
  const cells = [
    h('div', { class: 'chips' }, ...Object.entries(CONTROLLER_PRESETS).map(([k, p]) => btn(p.label, () => { d.player = controllerFromPreset(k); upd(); ui.renderInspector(); }, 'mini' + (c.preset === k ? ' blue' : '')))),
    h('div', { class: 'sub' }, 'Desplazamiento'), n('speed', 0.1, 0.5), n('sprint', 0.05, 1), n('crouchSpeed', 0.05), n('accel', 0.5, 0.5), n('decel', 0.5, 0.2), n('airControl', 0.05), n('airDrag', 0.05),
    h('div', { class: 'sub' }, 'Salto y gravedad'), n('jump', 0.1, 1), n('gravity', 0.5, 1), n('fallGravity', 0.05, 0.5), n('coyote', 0.01), n('jumpBuffer', 0.01),
    b('doubleJump', 'Doble salto'),
    h('div', { class: 'sub' }, 'Habilidades'),
    b('slide', 'Deslizarse (agachado al correr)'), c.slide ? n('slideBoost', 0.05, 1) : null, c.slide ? n('slideFriction', 0.1, 0.1) : null,
    b('mantle', 'Trepar bordes'), c.mantle ? n('mantleHeight', 0.05, 0.5) : null,
    cell('Escalar paredes', select([{ value: 'no', label: 'No' }, { value: 'escalable', label: 'Solo tag "Escalable"' }, { value: 'todo', label: 'Cualquier pared' }], c.climb, (v) => { set('climb', v); ui.renderInspector(); })),
    c.climb !== 'no' ? n('climbSpeed', 0.1, 0.2) : null, c.climb !== 'no' ? n('climbCost', 1) : null, c.climb !== 'no' ? b('wallJump', 'Salto desde la pared') : null,
    b('dash', 'Dash en el aire'), c.dash ? n('dashForce', 0.5, 1) : null, c.dash ? n('dashCount', 1, 1) : null,
    b('fallDamage', 'Daño por caída'), c.fallDamage ? n('fallSafe', 0.5, 1) : null,
    h('div', { class: 'sub' }, 'Cámara'), n('lookSmooth', 1), n('sens', 0.05, 0.1), n('bob', 0.1), n('tilt', 0.1), n('fovKick', 1), n('weight', 0.1, 0.2), n('apuntar', 5),
    h('div', { class: 'gf' }, 'Controles: ⤒ saltar (también salto en pared) · ⤓ agacharse / deslizarse corriendo · » correr (en el aire: dash) · empuja hacia una pared en el aire para agarrarte. Arrastra el dedo sobre cualquier botón para seguir apuntando.'),
  ];
  return group('🏃 Controlador del jugador', ...cells);
}

// selector de sonido: procedurales + audios importados
export function soundSelect(value, onset, withPrefix = false) {
  const opts = [{ value: '', label: '— elige —' },
    { group: 'Procedurales', items: PROC_SOUNDS.map(n => ({ value: withPrefix ? 'proc:' + n : n, label: SOUND_LABELS[n] || n })) },
    { group: 'Mis audios', items: assets.list('audio').map(a => ({ value: 'asset:' + a.id, label: a.name })) }];
  return select(opts, value, onset);
}

export const COMPONENTS = {
  physics:   { label: 'Física (Rigidbody)', icon: '⚙', make: () => ({ ...PHYSICS_DEFAULTS }) },
  particles: { label: 'Sistema de partículas', icon: '✺', make: () => presetConfig('fuego') },
  animator:  { label: 'Animación', icon: '🎞', make: () => emptyAnimator() },
  events:    { label: 'Eventos', icon: '⚡', make: () => [emptyEvent()] },
  fsm:       { label: 'Máquina de estados', icon: '🧠', make: () => emptyFsm() },
  audio:     { label: 'Fuente de audio', icon: '🔊', make: () => ({ ...AUDIO_DEFAULTS }) },
};

// ======================= Fuente de audio (en el inspector) =======================
export function audioGroup(ui, d, upd) {
  const a = d.audio = { ...AUDIO_DEFAULTS, ...d.audio };
  return group('🔊 Fuente de audio',
    cell('Sonido', soundSelect(a.src, (v) => { a.src = v; upd(); }, true), btn('▶', () => audio.play(a.src, { volume: a.volume }).then(v => a.loop && setTimeout(() => v?.stop(), 3000)), 'mini')),
    cell('Volumen', ...range(a.volume, 0, 1, 0.05, (v, fin) => { a.volume = v; if (fin) upd(); })),
    cell('Repetir (bucle)', chk(a.loop, (v) => { a.loop = v; upd(); })),
    cell('Sonido 3D', chk(a.spatial, (v) => { a.spatial = v; upd(); })),
    cell('Alcance', num(a.range, (v) => { a.range = Math.max(1, v); upd(); }, 1), h('span', { class: 'val' }, 'm')),
    cell('Al iniciar', chk(a.playOnStart, (v) => { a.playOnStart = v; upd(); })),
    bar(btn('Quitar audio', () => { d.audio = null; upd(); ui.renderInspector(); })),
    h('div', { class: 'gf' }, 'El sonido 3D se escucha más fuerte cerca y se desvanece hasta el alcance. También puedes dispararlo con la acción "Reproducir sonido" en Eventos o Estados.'));
}

const selected = (ui) => { const g = ui.app.objects.get(ui.app.selected); return g ? { g, d: g.userData.entity } : null; };
const none = (body, msg = 'Selecciona un objeto primero (toca uno en la vista o en la Jerarquía).') => body.append(group(null, h('p', { class: 'dim' }, msg)));

// ======================= Física (en el inspector) =======================
export function physicsGroup(ui, d, upd) {
  const p = d.physics;
  return group('⚙ Física (Rigidbody)',
    cell('Tipo', select([{ value: 'dinamico', label: 'Dinámico' }, { value: 'cinematico', label: 'Cinemático' }], p.body, (v) => { p.body = v; upd(); })),
    cell('Forma', select([{ value: 'caja', label: 'Caja' }, { value: 'esfera', label: 'Esfera (rueda)' }], p.shape, (v) => { p.shape = v; upd(); })),
    cell('Masa', num(p.mass, (v) => { p.mass = Math.max(0.05, v); upd(); }, 0.5), h('span', { class: 'val' }, 'kg')),
    cell('Rebote', ...range(p.bounce, 0, 1, 0.05, (v, fin) => { p.bounce = v; if (fin) upd(); })),
    cell('Fricción', ...range(p.friction, 0, 1, 0.05, (v, fin) => { p.friction = v; if (fin) upd(); })),
    cell('Gravedad', chk(p.gravity !== false, (v) => { p.gravity = v; upd(); })),
    h('div', { class: 'gf' }, 'El jugador empuja los cuerpos y los disparos los golpean. Sin rotación (cajas) para rendir en gama baja.'));
}

// ======================= Sprite renderer (en el inspector) =======================
export function spriteGroup(ui, d, upd) {
  d.sprite = { ...SPRITE_DEFAULTS, ...(d.sprite || {}) };
  const sp = d.sprite;
  const images = assets.list('image');
  const src = d.asset ? 'img:' + d.asset : (sp.proc || '');
  const cells = [
    cell('Imagen', select([{ value: '', label: 'Por defecto' }, { group: 'Procedurales', items: SPRITE_SOURCES.map(s => ({ value: s, label: s })) }, { group: 'Mis imágenes', items: images.map(a => ({ value: 'img:' + a.id, label: a.name })) }],
      src, (v) => { if (v.startsWith('img:')) { d.asset = v.slice(4); sp.proc = ''; } else { d.asset = ''; sp.proc = v; } upd(true); ui.renderInspector(); })),
    cell('Orientación', select(Object.entries(BILLBOARDS).map(([k, l]) => ({ value: k, label: l })), sp.billboard, (v) => { sp.billboard = v; upd(true); })),
  ];
  if (d.asset) cells.push(
    cell('Hoja: columnas', num(sp.cols, (v) => { sp.cols = Math.max(1, Math.round(v)); upd(true); }, 1)),
    cell('Hoja: filas', num(sp.rows, (v) => { sp.rows = Math.max(1, Math.round(v)); upd(true); }, 1)),
    cell('Cuadros', num(sp.frames, (v) => { sp.frames = Math.max(1, Math.round(v)); upd(true); }, 1)),
    cell('Velocidad', num(sp.fps, (v) => { sp.fps = Math.max(0, v); upd(true); }, 1), h('span', { class: 'val' }, 'fps')),
    cell('Repetir', chk(sp.loop, (v) => { sp.loop = v; upd(true); })));
  else cells.push(h('div', { class: 'gf' }, 'Las hojas procedurales (fuego, antorcha, moneda, demonio_andar) ya traen su animación. Para tu propia hoja importa un PNG en Assets e indica columnas, filas y cuadros.'));
  return group('🖼 Sprite', ...cells);
}

// ======================= tarjeta resumen de componente (en el inspector) =======================
export function componentCard(ui, d, key, summary, openPanel) {
  return group(`${COMPONENTS[key].icon} ${COMPONENTS[key].label}`,
    h('div', { class: 'cell' }, h('span', { class: 'grow small' }, summary)),
    bar(btn('Editar…', () => ui.open(openPanel), 'blue'), btn('Quitar', () => { if (confirm(`¿Quitar ${COMPONENTS[key].label}?`)) { d[key] = null; ui.app.updateEntity(d.id); ui.renderInspector(); } })));
}

// ======================= PARTÍCULAS =======================
export function renderParticles(ui, body) {
  const s = selected(ui); if (!s) return none(body);
  const { g, d } = s, app = ui.app;
  if (!d.particles) {
    body.append(group(null, h('p', {}, `"${d.name}" no tiene sistema de partículas.`)), bar(btn('＋ Añadir partículas', () => { d.particles = presetConfig('fuego'); app.changed(); ui.refresh(); }, 'blue')));
    return;
  }
  const p = d.particles = { ...structuredClone(PARTICLE_DEFAULTS), ...d.particles };
  const save = (re = false) => { app.changed(); if (re) ui.refresh(); };
  body.append(group('Preajustes', h('div', { class: 'chips' }, ...Object.entries(PARTICLE_PRESETS).map(([k, pr]) =>
    h('button', { class: 'abtn mini' + (p.preset === k ? ' blue' : ''), onclick: () => { d.particles = { ...presetConfig(k), enabled: p.enabled }; save(true); } }, pr.label)))));
  const images = assets.list('image');
  body.append(
    group('Emisión',
      cell('Activo', chk(p.enabled, (v) => { p.enabled = v; save(); })),
      cell('Máx. partículas', num(p.max, (v) => { p.max = Math.max(1, Math.min(400, Math.round(v))); save(); }, 10)),
      cell('Por segundo', num(p.rate, (v) => { p.rate = Math.max(0, v); save(); }, 1)),
      cell('Ráfaga inicial', num(p.burst, (v) => { p.burst = Math.max(0, Math.round(v)); save(); }, 5)),
      cell('Repetir', chk(p.loop, (v) => { p.loop = v; save(); })),
      cell('Duración', num(p.duration, (v) => { p.duration = Math.max(0.1, v); save(); }, 0.5), h('span', { class: 'val' }, 's')),
      cell('Al iniciar', chk(p.playOnStart, (v) => { p.playOnStart = v; save(); }))),
    group('Forma y movimiento',
      cell('Forma', select([{ value: 'punto', label: 'Punto' }, { value: 'esfera', label: 'Esfera' }, { value: 'caja', label: 'Caja' }, { value: 'anillo', label: 'Anillo' }], p.shape, (v) => { p.shape = v; save(); })),
      cell('Radio', num(p.radius, (v) => { p.radius = Math.max(0, v); save(); }, 0.1)),
      cell('Dirección', vec3(p.dir, () => save(), 0.1)),
      cell('Dispersión', ...range(p.spread, 0, 180, 1, (v, fin) => { p.spread = v; if (fin) save(); }, (v) => Math.round(v) + '°')),
      cell('Velocidad', pair(p.speed, () => save(), 0.1)),
      cell('Vida', pair(p.life, () => save(), 0.1)),
      cell('Gravedad', num(p.gravity, (v) => { p.gravity = v; save(); }, 0.5)),
      cell('Arrastre', num(p.drag, (v) => { p.drag = Math.max(0, v); save(); }, 0.1))),
    group('Apariencia',
      cell('Tamaño', pair(p.size, () => save(), 0.05, 'inicio', 'fin')),
      cell('Color inicio', color(p.color1, (v) => { p.color1 = v; save(); })),
      cell('Color final', color(p.color2, (v) => { p.color2 = v; save(); })),
      cell('Opacidad', pair(p.alpha, () => save(), 0.1, 'inicio', 'fin')),
      cell('Textura', select([{ group: 'Integradas', items: PARTICLE_TEXTURES.map(t => ({ value: t, label: t })) }, { group: 'Mis imágenes', items: images.map(a => ({ value: 'img:' + a.id, label: a.name })) }], p.texture, (v) => { p.texture = v; save(); })),
      cell('Aditivo (brillo)', chk(p.additive, (v) => { p.additive = v; save(); }))),
    bar(btn('💥 Ráfaga de prueba', () => g.userData.emitter?.burst(), 'blue'), btn('↻ Reiniciar', () => app.particles.remove(g)), btn('Quitar componente', () => { d.particles = null; save(); ui.back(); })),
    footer('Consejo gama baja: mantén menos de 150 partículas por emisor y usa "Calidad: Gama baja" en Mundo y cielo.'));
}

// ======================= EVENTOS =======================
function targetOptions(app) {
  const names = [...new Set([...app.objects.values()].map(g => g.userData.entity.name))].sort();
  const tags = [...new Set([...TAGS, ...[...app.objects.values()].map(g => g.userData.entity.tag)])].sort();
  return [{ value: 'self', label: 'Este objeto' }, { group: 'Por tag', items: tags.map(t => ({ value: 'tag:' + t, label: 'tag: ' + t })) }, { group: 'Por nombre', items: names.map(n => ({ value: 'nombre:' + n, label: n })) }];
}
export function renderEvents(ui, body) {
  const s = selected(ui); if (!s) return none(body);
  const { d } = s, app = ui.app;
  const save = (re = false) => { app.changed(); if (re) ui.refresh(); };
  if (!d.events) d.events = [];
  const tOpts = targetOptions(app);
  d.events.forEach((ev, i) => {
    const needsValue = ['tiempo', 'global'].includes(ev.on);
    const acts = (ev.actions || []).map((a, j) => {
      const def = EVENT_ACTIONS[a.do] || {};
      a.p = a.p || {};
      return h('div', { class: 'action' },
        h('div', { class: 'ctrl' }, h('span', { class: 'badge' }, String(j + 1)),
          select(Object.entries(EVENT_ACTIONS).filter(([k, x]) => !k.startsWith('j_') && !x.cables && !duenoDe(k)).map(([k, x]) => ({ value: k, label: x.label })), a.do, (v) => { a.do = v; a.p = {}; save(true); }),
          btn('✕', () => { ev.actions.splice(j, 1); save(true); }, 'mini')),
        def.target ? h('div', { class: 'ctrl' }, h('small', { class: 'lbl' }, 'Sobre'), select(tOpts, a.target || 'self', (v) => { a.target = v; save(); })) : null,
        (def.params || []).length ? h('div', { class: 'params' }, ...def.params.map(k => h('div', { class: 'param' }, h('small', {}, k),
          k === 'op' ? select([{ value: '=', label: '=' }, { value: '+', label: '+' }, { value: '-', label: '−' }], a.p.op || '=', (v) => { a.p.op = v; save(); })
            : k === 'modo' ? select([{ value: 'rafaga', label: 'Ráfaga' }, { value: 'activar', label: 'Activar' }, { value: 'desactivar', label: 'Desactivar' }], a.p.modo || 'rafaga', (v) => { a.p.modo = v; save(); })
              : k === 'sonido' ? soundSelect(a.p.sonido, (v) => { a.p.sonido = v; save(); })
              : k === 'objeto' ? select([{ value: '', label: '— elige —' }, ...Object.entries(ITEMS).map(([id, x]) => ({ value: id, label: x.name }))], a.p.objeto, (v) => { a.p.objeto = v; save(); })
              : k === 'escena' ? select([{ value: '', label: '— siguiente de la lista —' }, ...ui.app.scenes.map(s => ({ value: s.name, label: s.name }))], a.p.escena || '', (v) => { a.p.escena = v; save(); })
              : k === 'accion' ? select([{ value: 'alternar', label: 'Alternar' }, { value: 'mostrar', label: 'Mostrar' }, { value: 'ocultar', label: 'Ocultar' }], a.p.accion || 'alternar', (v) => { a.p.accion = v; save(); })
              : k === 'elemento' ? select([{ value: '', label: '— elige —' }, ...ui.app.sceneUI.elements.map(e => ({ value: e.name, label: e.name }))], a.p.elemento || '', (v) => { a.p.elemento = v; save(); })
              : txt(a.p[k], (v) => { a.p[k] = v; save(); })))) : null);
    });
    body.append(group(`⚡ Evento ${i + 1}`,
      cell('Cuando', select(Object.entries(EVENT_TRIGGERS).filter(([k]) => !k.startsWith('j_') && k !== 'recibe' && !duenoDe(k)).map(([k, l]) => ({ value: k, label: l })), ev.on, (v) => { ev.on = v; save(true); })),
      needsValue ? cell(ev.on === 'tiempo' ? 'Segundos' : 'Nombre', txt(ev.value, (v) => { ev.value = v; save(); })) : null,
      cell(ev.on === 'variable' ? 'Condición' : 'Solo si', txt(ev.cond, (v) => { ev.cond = v; save(); }, 'ej: llaves >= 1')),
      cell('Una sola vez', chk(ev.once, (v) => { ev.once = v; save(); })),
      cell('Retraso', num(ev.delay || 0, (v) => { ev.delay = Math.max(0, v); save(); }, 0.5), h('span', { class: 'val' }, 's')),
      h('div', { class: 'sub' }, 'Hacer:'), ...acts,
      bar(btn('＋ Acción', () => { ev.actions.push({ do: 'mensaje', target: 'self', p: { texto: '' } }); save(true); }), btn('Eliminar evento', () => { d.events.splice(i, 1); save(true); }, 'red'))));
  });
  if (!d.events.length) body.append(group(null, h('p', {}, `"${d.name}" no tiene eventos. Añade uno o usa una receta.`)));
  body.append(bar(btn('＋ Evento', () => { d.events.push(emptyEvent()); save(true); }, 'blue')),
    group('Recetas', h('div', { class: 'chips' }, ...Object.values(EVENT_PRESETS).map(pr => btn(pr.label, () => { d.events.push(structuredClone(pr.ev)); if (pr.ev.on === 'usar' && d.tag === 'Untagged') d.tag = 'Interactuable'; save(true); }, 'mini')))),
    footer('Las zonas (Crear › Zona de evento) disparan "entra/sale". Las variables se ven con el comando var. Condición: nombre >= número.'));
}

// ======================= MÁQUINA DE ESTADOS =======================
export function renderFsm(ui, body) {
  const s = selected(ui); if (!s) return none(body);
  const { d } = s, app = ui.app;
  const save = (re = false) => { app.changed(); if (re) ui.refresh(); };
  const templates = group('Plantillas', h('div', { class: 'chips' }, ...Object.entries(FSM_TEMPLATES).map(([k, t]) =>
    btn(t.label, () => { if (d.fsm && !confirm('¿Reemplazar la máquina actual por la plantilla?')) return; d.fsm = structuredClone(t.fsm); if (k === 'puerta' || k === 'interruptor') d.tag = 'Interactuable'; save(true); }, 'mini'))));
  if (!d.fsm) {
    body.append(group(null, h('p', {}, `"${d.name}" todavía no tiene máquina de estados.`)), bar(btn('＋ Crear máquina vacía', () => { d.fsm = emptyFsm(); save(true); }, 'blue')), templates,
      footer('Estados = qué hace el objeto. Transiciones = cuándo cambia. Ej: una puerta "cerrada" pasa a "abierta" al usarla.'));
    return;
  }
  const f = d.fsm, names = f.states.map(s => s.name), stOpts = names.map(n => ({ value: n, label: n }));
  body.append(group('General', cell('Activa', chk(f.enabled, (v) => { f.enabled = v; save(); })), cell('Estado inicial', select(stOpts, f.initial, (v) => { f.initial = v; save(); }))));
  body.append(group('Estados', ...f.states.map((st, i) => h('div', { class: 'action' },
    h('div', { class: 'ctrl' },
      h('span', { class: 'badge' + (st.name === f.initial ? ' on' : '') }, st.name === f.initial ? 'INICIAL' : `#${i + 1}`),
      txt(st.name, (v) => {
        v = v.trim().replace(/\s+/g, '_'); if (!v || names.includes(v)) { ui.toast('Nombre vacío o repetido'); ui.refresh(); return; }
        const old = st.name; st.name = v; if (f.initial === old) f.initial = v;
        for (const t of f.transitions) { if (t.from === old) t.from = v; if (t.to === old) t.to = v; }
        save(true);
      }),
      btn('✕', () => { if (f.states.length <= 1) return ui.toast('Debe quedar al menos un estado'); f.states.splice(i, 1); f.transitions = f.transitions.filter(t => t.from !== st.name && t.to !== st.name); if (f.initial === st.name) f.initial = f.states[0].name; save(true); }, 'mini')),
    h('div', { class: 'ctrl' }, h('small', { class: 'lbl' }, 'Acción'), select(Object.entries(FSM_ACTIONS).map(([k, a]) => ({ value: k, label: a.label })), st.action, (v) => { st.action = v; st.params = {}; save(true); })),
    (FSM_ACTIONS[st.action]?.params || []).length ? h('div', { class: 'params' }, ...FSM_ACTIONS[st.action].params.map(p => h('div', { class: 'param' }, h('small', {}, p),
      p === 'color' ? color(st.params?.[p], (v) => { st.params[p] = v; save(); }) : p === 'sonido' ? soundSelect(st.params?.[p], (v) => { st.params[p] = v; save(); }) : txt(st.params?.[p], (v) => { st.params[p] = v; save(); })))) : null)),
  bar(btn('＋ Estado', () => { let n = 1; while (names.includes('estado' + n)) n++; f.states.push({ name: 'estado' + n, action: 'ninguna', params: {} }); save(true); }))));
  body.append(group('Transiciones', ...(f.transitions.length ? f.transitions.map((t, i) => h('div', { class: 'action' },
    h('div', { class: 'ctrl' }, h('small', { class: 'lbl' }, 'De'), select([{ value: '*', label: '(cualquiera)' }, ...stOpts], t.from, (v) => { t.from = v; save(); }),
      h('small', { class: 'lbl' }, 'a'), select(stOpts, t.to, (v) => { t.to = v; save(); }), btn('✕', () => { f.transitions.splice(i, 1); save(true); }, 'mini')),
    h('div', { class: 'ctrl' }, h('small', { class: 'lbl' }, 'Cuando'), select(Object.entries(FSM_EVENTS).map(([k, l]) => ({ value: k, label: l })), t.event, (v) => { t.event = v; save(true); }),
      ['usar', 'disparo'].includes(t.event) ? null : h('input', { type: 'text', class: 'short', value: t.value ?? '', placeholder: t.event === 'global' ? 'nombre' : 'valor', onchange: (e) => { t.value = e.target.value; save(); } }))))
    : [h('p', { class: 'dim' }, 'Sin transiciones')]),
  bar(btn('＋ Transición', () => { f.transitions.push({ from: f.states[0].name, event: 'usar', value: '', to: f.states[Math.min(1, f.states.length - 1)].name }); save(true); }))));
  body.append(templates, bar(btn('Quitar máquina de estados', () => { if (confirm('¿Eliminar el comportamiento de este objeto?')) { d.fsm = null; save(); ui.back(); } }, 'red')));
}

// ======================= ANIMACIÓN (línea de tiempo) =======================
export function renderAnimation(ui, body) {
  const s = selected(ui); if (!s) return none(body, 'Selecciona un objeto para animarlo.');
  const { g, d } = s, app = ui.app, A = ui.anim;
  const save = (re = false) => { app.changed(); if (re) ui.refresh(); };
  if (!d.animator) {
    body.append(group(null, h('p', {}, `"${d.name}" no tiene Animator.`)), bar(btn('＋ Crear Animator', () => { d.animator = emptyAnimator(); save(true); }, 'blue')),
      footer('Graba movimientos con ● y el gizmo: cada vez que mueves, rotas o escalas el objeto se guarda un fotograma clave en el tiempo actual.'));
    return;
  }
  const an = d.animator;
  if (!an.clips.length) an.clips.push(emptyClip('clip1'));
  let clip = an.clips.find(c => c.name === A.clip) || an.clips[0];
  A.clip = clip.name; A.id = d.id;
  A.time = Math.min(A.time, clip.duration);

  // clip
  body.append(group('Clip',
    cell('Clip', select(an.clips.map(c => ({ value: c.name, label: c.name })), clip.name, (v) => { A.clip = v; A.time = 0; ui.refresh(); }),
      btn('＋', () => { let n = an.clips.length + 1; while (an.clips.some(c => c.name === 'clip' + n)) n++; an.clips.push(emptyClip('clip' + n)); A.clip = 'clip' + n; save(true); }, 'mini'),
      btn('✕', () => { if (an.clips.length <= 1) return ui.toast('Debe quedar un clip'); an.clips = an.clips.filter(c => c !== clip); A.clip = an.clips[0].name; save(true); }, 'mini')),
    cell('Nombre', txt(clip.name, (v) => { v = v.trim(); if (!v || an.clips.some(c => c.name === v && c !== clip)) return ui.toast('Nombre inválido'); if (an.autoplay === clip.name) an.autoplay = v; clip.name = v; A.clip = v; save(true); })),
    cell('Duración', num(clip.duration, (v) => { clip.duration = Math.max(0.1, v); save(true); }, 0.5), h('span', { class: 'val' }, 's')),
    cell('Repetir', chk(clip.loop, (v) => { clip.loop = v; save(); })),
    cell('Interpolación', select(Object.keys(EASES).map(k => ({ value: k, label: k })), clip.ease, (v) => { clip.ease = v; save(); })),
    cell('Al iniciar juego', chk(an.autoplay === clip.name, (v) => { an.autoplay = v ? clip.name : ''; save(); }))));

  // transporte
  const timeLbl = h('b', { class: 'timecode' }, A.time.toFixed(2) + ' s');
  const playBtn = btn(A.playing ? '❚❚' : '▶', () => { A.playing = !A.playing; if (A.playing) A.recording = false; ui.refresh(); }, A.playing ? 'blue' : '');
  const recBtn = btn('● Grabar', () => { A.recording = !A.recording; A.playing = false; ui.preview(); ui.refresh(); }, A.recording ? 'rec' : '');
  body.append(h('div', { class: 'transport' },
    btn('⏮', () => { A.time = 0; A.playing = false; ui.preview(); ui.refresh(); }), playBtn, recBtn,
    btn('＋ Clave', () => { const sn = snapshot(g); for (const k of ['pos', 'rot', 'scl']) setKey(clip, k, A.time, sn[k]); save(true); }),
    btn('− Clave', () => { const n = removeKeysAt(clip, A.time); ui.toast(n ? `${n} clave(s) borradas` : 'No hay claves en este tiempo'); save(true); }),
    timeLbl));

  // línea de tiempo
  const tl = h('div', { class: 'timeline' });
  const ruler = h('div', { class: 'ruler' });
  for (let t = 0; t <= clip.duration + 1e-6; t += clip.duration > 6 ? 1 : 0.5) ruler.append(h('span', { style: `left:${t / clip.duration * 100}%` }, t % 1 === 0 ? t.toFixed(0) : ''));
  tl.append(h('div', { class: 'trow' }, h('label', {}, ''), ruler));
  const head = h('div', { class: 'playhead' });
  const lanes = h('div', { class: 'lanes' });
  for (const [key, tr] of Object.entries(TRACKS)) {
    const lane = h('div', { class: 'lane' });
    for (const k of clip.tracks[key] || []) lane.append(h('i', { class: 'key' + (Math.abs(k.t - A.time) < 0.015 ? ' on' : ''), style: `left:${k.t / clip.duration * 100}%`, title: k.t + ' s', onclick: (e) => { e.stopPropagation(); A.time = k.t; A.playing = false; ui.preview(); ui.refresh(); } }));
    lanes.append(h('div', { class: 'trow' }, h('label', {}, tr.label), lane));
  }
  lanes.append(head);
  tl.append(lanes);
  const scrub = (e) => {
    const lane = lanes.querySelector('.lane'), r = lane.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, ((e.touches?.[0]?.clientX ?? e.clientX) - r.left) / r.width));
    A.time = Math.round(x * clip.duration * 100) / 100; A.playing = false;
    ui.preview(); ui.updatePlayhead();
  };
  lanes.addEventListener('pointerdown', (e) => { scrub(e); lanes.setPointerCapture(e.pointerId); lanes.onpointermove = scrub; });
  lanes.addEventListener('pointerup', () => { lanes.onpointermove = null; ui.refresh(); });
  body.append(tl);
  ui.animRefs = { head, timeLbl, clip };
  ui.updatePlayhead();

  // claves de color / visibilidad
  body.append(group('Otras pistas en ' + A.time.toFixed(2) + ' s',
    cell('Clave de color', color(d.color, (v) => { setKey(clip, 'color', A.time, v); save(true); })),
    cell('Clave de visible', btn('Visible', () => { setKey(clip, 'visible', A.time, true); save(true); }, 'mini'), btn('Oculto', () => { setKey(clip, 'visible', A.time, false); save(true); }, 'mini'))),
    bar(btn('Quitar Animator', () => { if (confirm('¿Quitar todas las animaciones de este objeto?')) { ui.stopPreview(); d.animator = null; save(); ui.back(); } }, 'red')),
    footer(A.recording ? '● GRABANDO: mueve, rota o escala con el gizmo; se crea una clave en el tiempo actual. La posición real del objeto no cambia.' : 'Toca la línea de tiempo para moverte. Usa "Reproducir animación" en Eventos o Máquina de estados para dispararla en el juego.'));
}
export { applyClip };
