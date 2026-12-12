// Mini librería de interfaz del editor (controles estilo Macintosh clásico)
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return el;
}
export const cell = (label, ...ctrl) => h('div', { class: 'cell' }, h('label', {}, label), h('div', { class: 'ctrl' }, ...ctrl));
// grupo plegable (en el Inspector se ve como componente de Unity: ▾ icono título)
const FOLD_KEY = 'doomed_fold';
const folded = new Set((() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY)) || []; } catch { return []; } })());
export function group(title, ...cells) {
  if (!title) return h('section', { class: 'gbox nohead' }, h('div', { class: 'gb-body' }, ...cells));
  const key = String(title), sec = h('section', { class: 'gbox' + (folded.has(key) ? ' folded' : '') });
  const head = h('div', { class: 'gb-head', onclick: () => {
    const f = sec.classList.toggle('folded');
    f ? folded.add(key) : folded.delete(key);
    try { localStorage.setItem(FOLD_KEY, JSON.stringify([...folded])); } catch {}
  } }, h('span', { class: 'gb-tri' }, '▾'), h('span', { class: 'gb-t' }, title));
  sec.append(head, h('div', { class: 'gb-body' }, ...cells));
  return sec;
}
export const footer = (txt) => h('div', { class: 'gf' }, txt);
export const btn = (txt, fn, cls = '') => h('button', { class: 'abtn ' + cls, onclick: fn }, txt);
export const bar = (...b) => h('div', { class: 'bar' }, ...b);
export const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
export const fmtDate = (t) => new Date(t).toLocaleString('es-CL', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const stripExt = (n) => n.replace(/\.[^.]+$/, '');

export function select(options, value, onchange) {
  const s = h('select', { onchange: () => onchange(s.value) });
  for (const o of options) {
    if (o.group) { const g = h('optgroup', { label: o.group }); for (const i of o.items) g.append(h('option', { value: i.value }, i.label)); s.append(g); }
    else s.append(h('option', { value: o.value }, o.label));
  }
  s.value = value ?? '';
  return h('span', { class: 'popup' }, s);
}
export const num = (val, onset, step = 0.1, cls = '') => h('input', { type: 'number', class: cls, step, value: val, inputmode: 'decimal', onchange: (e) => { const v = parseFloat(e.target.value); if (!isNaN(v)) onset(v); } });
export const chk = (val, onset) => h('input', { type: 'checkbox', class: 'switch', checked: !!val, onchange: (e) => onset(e.target.checked) });
export const txt = (val, onset, ph = '') => h('input', { type: 'text', value: val ?? '', placeholder: ph, onchange: (e) => onset(e.target.value) });
export const color = (val, onset) => h('input', { type: 'color', value: val || '#ffffff', onchange: (e) => onset(e.target.value) });
export function range(val, min, max, step, onset, fmt = (v) => (+v).toFixed(2)) {
  const out = h('span', { class: 'val' }, fmt(val));
  return [h('input', { type: 'range', min, max, step, value: val, oninput: (e) => { out.textContent = fmt(+e.target.value); onset(+e.target.value, false); }, onchange: (e) => onset(+e.target.value, true) }), out];
}
// par de números [a, b]
export function pair(arr, onset, step = 0.1, la = 'mín', lb = 'máx') {
  return h('div', { class: 'vec' }, h('span', { class: 'axis' }, la), num(arr[0], (v) => { arr[0] = v; onset(); }, step), h('span', { class: 'axis' }, lb), num(arr[1], (v) => { arr[1] = v; onset(); }, step));
}
export function vec3(arr, onset, step = 0.1) {
  return h('div', { class: 'vec' }, ...arr.flatMap((v, i) => [h('span', { class: 'axis a' + i }, 'XYZ'[i]), num(v, (nv) => { arr[i] = nv; onset(i, nv); }, step)]));
}
