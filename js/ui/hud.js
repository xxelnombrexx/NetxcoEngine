// HUD integrado del jugador (lentes inteligentes): partes visibles, colores, escala, inclinación,
// posición de cada panel y estilo de mira. Se guarda por escena en sceneUI.hud y se aplica con
// variables CSS sobre #play-ui (juego) o sobre la vista previa del editor del lienzo.
export const HUD_PARTS = {
  salud:     { label: 'Salud y estamina', icon: '❤', sel: '.g-tl', move: true },
  info:      { label: 'Reloj y objetivos', icon: '🕑', sel: '.g-tr', move: true },
  arma:      { label: 'Arma equipada', icon: '🗡', sel: '.g-bl', move: true },
  efectos:   { label: 'Potenciadores activos', icon: '✦', sel: '.g-l', move: true },
  notas:     { label: 'Notificaciones', icon: '💬', sel: '.pid-g-notes,#g-notes', move: true },
  mira:      { label: 'Mira', icon: '⊕', sel: '.pid-crosshair,#crosshair', move: true },
  ar:        { label: 'Recuadro AR (lo que miras)', icon: '⌜⌟', sel: '.pid-ar-box,#ar-box' },
  borde:     { label: 'Borde de los lentes', icon: '◯', sel: '.g-edge' },
  guantes:   { label: 'Guantes (manos)', icon: '🧤', sel: '#hands' },
  controles: { label: 'Botones táctiles', icon: '🎮', sel: '#btn-fire' },
};
export const CROSSHAIRS = { lentes: 'Lentes (original)', punto: 'Punto', cruz: 'Cruz', circulo: 'Círculo' };
export const HUD_DEFAULTS = {
  show: Object.fromEntries(Object.keys(HUD_PARTS).map(k => [k, true])),
  color: '#dff8ff', glow: '#50c8ff', bar: '#7affc8', scale: 1, opacity: 1, tilt: 1, controls: 1,
  mira: 'lentes', miraColor: '#dff8ff', off: {}, size: {},
};
export function normalizeHud(h, legacyHide = false) {
  const out = { ...HUD_DEFAULTS, ...(h || {}) };
  out.show = { ...HUD_DEFAULTS.show, ...(h?.show || {}) };
  if (legacyHide && !h) for (const k of ['salud', 'info', 'arma', 'mira']) out.show[k] = false;
  out.off = { ...(h?.off || {}) }; out.size = { ...(h?.size || {}) };
  out.ctl = structuredClone(h?.ctl || {});
  out.hands = { scale: 1, all: '', img: {}, ...(h?.hands || {}) }; out.hands.img = { ...(h?.hands?.img || {}) };
  return out;
}
const rgba = (hex, a) => { const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex || ''); return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : hex; };
export function applyHud(root, hud) {
  if (!root) return;
  const H = normalizeHud(hud), st = root.style;
  for (const k of Object.keys(HUD_PARTS)) root.classList.toggle('hud-off-' + k, H.show[k] === false);
  for (const c of Object.keys(CROSSHAIRS)) root.classList.toggle('m-' + c, H.mira === c);
  st.setProperty('--h-cy', H.color); st.setProperty('--h-gl', rgba(H.glow, 0.55)); st.setProperty('--h-glw', rgba(H.glow, 0.7));
  st.setProperty('--h-bar', H.bar); st.setProperty('--h-s', H.scale); st.setProperty('--h-op', H.opacity); st.setProperty('--h-tilt', H.tilt);
  st.setProperty('--h-ctl', H.controls); st.setProperty('--h-mc', H.miraColor);
  for (const k of Object.keys(HUD_PARTS)) {
    const o = H.off[k]; if (o) st.setProperty('--o-' + k, `${o[0]}px ${o[1]}px`); else st.removeProperty('--o-' + k);
    const s = H.size[k]; if (s && s !== 1) st.setProperty('--s-' + k, s); else st.removeProperty('--s-' + k);
  }
}
export function clearHud(root) {
  if (!root) return;
  root.className = root.className.split(' ').filter(c => !c.startsWith('hud-off-') && !c.startsWith('m-')).join(' ');
  for (const v of ['--h-cy', '--h-gl', '--h-glw', '--h-bar', '--h-s', '--h-op', '--h-tilt', '--h-ctl', '--h-mc', ...Object.keys(HUD_PARTS).flatMap(k => ['--o-' + k, '--s-' + k])]) root.style.removeProperty(v);
}
