// Controles táctiles editables: joystick (flotante o fijo), botones integrados (posición, tamaño,
// imagen, color, ícono, visible) y botones nuevos con acciones. Posiciones en fracción de pantalla.
import { UI_ACTIONS } from './model.js';

export const CTL_BUTTONS = {
  fire:   { label: 'Disparo / golpe', id: 'btn-fire', icon: '✸' },
  jump:   { label: 'Salto', id: 'btn-jump', icon: '⤒' },
  sprint: { label: 'Correr / dash', id: 'btn-sprint', icon: '»' },
  crouch: { label: 'Agacharse', id: 'btn-crouch', icon: '⤓' },
  use:    { label: 'Usar (aparece al mirar algo)', id: 'btn-use', icon: '✋' },
  inv:    { label: 'Inventario', id: 'btn-inv', icon: '◉' },
  pause:  { label: 'Pausa', id: 'btn-pause', icon: '❚❚' },
};
// acciones de los botones nuevos: entradas del jugador + las mismas del lienzo UI
const INPUT_ACTIONS = {
  disparar:   { label: '✸ Disparar / golpear (mantener)', hold: true },
  saltar:     { label: '⤒ Saltar' },
  agacharse:  { label: '⤓ Agacharse (mantener)', hold: true },
  correr:     { label: '» Correr (alternar)' },
  dash:       { label: '⇥ Dash' },
  usar:       { label: '✋ Usar / interactuar' },
  inventario: { label: '◉ Abrir inventario' },
  linterna:   { label: '🔦 Encender/apagar linterna' },
};
// (función para evitar el import circular con model.js)
export const ctlActions = () => ({ ...INPUT_ACTIONS, ...UI_ACTIONS });
export const JOY_DEFAULTS = { show: true, mode: 'flotante', at: [0.17, 0.7], size: 110, zone: 0.45, img: '', knobImg: '', color: '#ffffff' };
export const CUSTOM_DEFAULTS = { label: '★', at: [0.62, 0.78], size: 56, img: '', color: '#a070ff', sound: 'click', action: { do: 'saltar', p: {} }, show: true };
export function normalizeCtl(c) {
  return {
    joy: { ...JOY_DEFAULTS, ...(c?.joy || {}) },
    btn: Object.fromEntries(Object.keys(CTL_BUTTONS).map(k => [k, { show: true, at: null, size: 0, img: '', color: '', label: '', ...(c?.btn?.[k] || {}) }])),
    custom: (c?.custom || []).map(b => ({ ...CUSTOM_DEFAULTS, ...b, action: { ...CUSTOM_DEFAULTS.action, ...(b.action || {}) } })),
  };
}
const q = (root, id) => root.querySelector(`#${id}, .pid-${id}`);
const hex2 = (c, a) => { const m = /^#?([0-9a-f]{6})/i.exec(c || ''); return m ? '#' + m[1] + a : c; };
export const ctlEl = (root, key) => key === 'joy' ? q(root, 'joy') : key.startsWith('c:') ? root.querySelector(`.ctl-custom[data-cid="${key.slice(2)}"]`) : CTL_BUTTONS[key] ? q(root, CTL_BUTTONS[key].id) : null;

function place(el, at, size) {
  if (at) Object.assign(el.style, { left: at[0] * 100 + '%', top: at[1] * 100 + '%', right: 'auto', bottom: 'auto', margin: '0', transform: 'translate(-50%,-50%)' });
  if (size) Object.assign(el.style, { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.38) + 'px', padding: '0' });
}
function skin(el, img, color, urlOf, keepText) {
  if (color && !img) { el.style.background = `radial-gradient(circle at 50% 30%, ${hex2(color, 'dd')}, ${hex2(color, '88')})`; el.style.borderColor = hex2(color, 'cc'); }
  if (img) urlOf(img).then(u => { if (!u) return; Object.assign(el.style, { background: `url("${u}") center/contain no-repeat`, border: 'none', boxShadow: 'none', borderRadius: '0' }); if (!keepText) el.style.color = 'transparent'; }).catch(() => {});
}
/**
 * Aplica la configuración a #play-ui (juego) o a la vista previa del editor.
 * opts: { urlOf(assetId)→Promise<url>, onCustom(btn, down), preview }
 */
export function applyControls(root, ctl, opts = {}) {
  if (!root) return;
  const C = normalizeCtl(ctl), urlOf = opts.urlOf || (async () => '');
  for (const [k, def] of Object.entries(CTL_BUTTONS)) {
    const el = q(root, def.id); if (!el) continue;
    if (el.dataset.glyph === undefined) el.dataset.glyph = el.textContent;
    el.style.cssText = ''; el.textContent = el.dataset.glyph;
    const c = C.btn[k];
    el.classList.toggle('ctl-off', c.show === false);
    place(el, c.at, c.size);
    if (c.label) el.textContent = c.label;
    skin(el, c.img, c.color, urlOf);
  }
  // joystick
  const joy = q(root, 'joy'), knob = joy && (joy.querySelector('#joy-knob, .pid-joy-knob'));
  if (joy) {
    const J = C.joy;
    joy.style.cssText = ''; if (knob) knob.style.cssText = '';
    joy.classList.toggle('ctl-off', J.show === false);
    Object.assign(joy.style, { width: J.size + 'px', height: J.size + 'px', margin: `${-J.size / 2}px 0 0 ${-J.size / 2}px` });
    if (J.color && J.color !== '#ffffff') { joy.style.borderColor = hex2(J.color, '77'); joy.style.background = hex2(J.color, '22'); }
    if (knob) { const ks = Math.round(J.size * 0.45); Object.assign(knob.style, { width: ks + 'px', height: ks + 'px', margin: `${-ks / 2}px 0 0 ${-ks / 2}px` }); if (J.color && J.color !== '#ffffff') knob.style.background = `radial-gradient(circle at 40% 35%, ${hex2(J.color, 'ee')}, ${hex2(J.color, '66')})`; }
    if (J.img) urlOf(J.img).then(u => { if (u) Object.assign(joy.style, { background: `url("${u}") center/contain no-repeat`, border: 'none' }); });
    if (J.knobImg && knob) urlOf(J.knobImg).then(u => { if (u) knob.style.background = `url("${u}") center/contain no-repeat`; });
    if (J.mode === 'fijo' || opts.preview) Object.assign(joy.style, { display: J.show === false ? 'none' : 'block', left: J.at[0] * 100 + '%', top: J.at[1] * 100 + '%' });
    let zone = root.querySelector('.joy-zone');
    if (opts.preview) {
      if (!zone) { zone = document.createElement('div'); zone.className = 'joy-zone'; root.append(zone); }
      zone.style.width = (C.joy.zone * 100) + '%'; zone.style.display = J.mode === 'flotante' && J.show !== false ? '' : 'none';
    }
  }
  // botones nuevos
  for (const el of root.querySelectorAll('.ctl-custom')) el.remove();
  const anchor = root.querySelector('#pause-menu') || null;
  for (const b of C.custom) {
    const el = document.createElement('button');
    el.className = 'ctl-custom' + (b.show === false ? ' ctl-off' : ''); el.dataset.cid = b.id; el.textContent = b.label;
    place(el, b.at, b.size);
    skin(el, b.img, b.color, urlOf, false);
    if (!b.img) el.style.color = '#fff';
    if (opts.onCustom) {
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); try { el.setPointerCapture(e.pointerId); } catch {} el.classList.add('down'); opts.onCustom(b, true); });
      const up = (e) => { e.stopPropagation(); if (!el.classList.contains('down')) return; el.classList.remove('down'); opts.onCustom(b, false); };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    }
    if (anchor) root.insertBefore(el, anchor); else root.append(el);
  }
}
export function clearControls(root) {
  if (!root) return;
  for (const def of Object.values(CTL_BUTTONS)) { const el = q(root, def.id); if (el) { el.style.cssText = ''; if (el.dataset.glyph !== undefined) el.textContent = el.dataset.glyph; el.classList.remove('ctl-off'); } }
  const joy = q(root, 'joy'); if (joy) { joy.style.cssText = ''; joy.classList.remove('ctl-off'); const k = joy.querySelector('#joy-knob'); if (k) k.style.cssText = ''; }
  for (const el of root.querySelectorAll('.ctl-custom')) el.remove();
}
