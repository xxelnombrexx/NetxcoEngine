// Panel de material del Inspector (v3.4): ranuras, elegir o crear un material y sus propiedades
// (como el "BSDF principal": color base, metálico, rugosidad, especular, normal, emisión, alfa y extras).
import { h, cell, group, btn, bar, select, chk, color, range } from './dom.js';
import { PROC_TEXTURES } from '../core/textures.js';
import { assets } from '../core/assets.js';
import * as MAT from '../core/materials.js';
import * as MD from '../world/meshdata.js';
import { PROP, bsdfDirecto } from '../core/matnodes.js';
import { normalDesdeColor } from '../core/bake.js';

const pct = (v) => Math.round(v * 100) + ' %', f2 = (v) => (+v).toFixed(2);

/** elegir una imagen para un mapa: ninguna, procedurales, mis imágenes, pintadas o subir una */
function mapPicker(value, onset, { color: isColor = true } = {}) {
  const imgs = assets.list('image'), painted = imgs.filter(a => /pintad|capas de pintura/i.test(a.folder || ''));
  const mine = imgs.filter(a => !painted.includes(a));
  const opts = [{ value: '', label: 'Ninguna' }];
  if (isColor) opts.push({ group: 'Procedurales', items: PROC_TEXTURES.map(t => ({ value: t, label: t })) });
  if (mine.length) opts.push({ group: 'Mis imágenes', items: mine.map(a => ({ value: 'img:' + a.id, label: a.name })) });
  if (painted.length) opts.push({ group: 'Pintadas', items: painted.filter(a => !/capas de pintura/i.test(a.folder || '')).map(a => ({ value: 'img:' + a.id, label: a.name })) });
  opts.push({ value: '__subir', label: '＋ Subir imagen…' });
  return select(opts, value || '', async (v) => {
    if (v !== '__subir') return onset(v);
    const inp = h('input', { type: 'file', accept: 'image/*' });
    inp.onchange = async () => { const f = inp.files?.[0]; if (!f) return; const meta = await assets.add(f, 'Texturas'); onset('img:' + meta.id); };
    inp.click();
  });
}

export function materialGroup(ui, g, d) {
  const app = ui.app, isMesh = d.type === 'malla';
  MAT.ensureMats(d);
  const slot = Math.min(ui._matSlot?.[d.id] ?? 0, d.mats.length - 1);
  let id = d.mats[slot]; const m = MAT.getMat(id);
  // El material por defecto es el de todo objeto nuevo: no se edita. Al primer
  // cambio, este objeto recibe su copia propia y el de por defecto queda limpio.
  const propio = () => {
    if (!MAT.getMat(id)?.isDefault) return id;
    id = MAT.materialPropio(app, d, slot);
    app.updateEntity(d.id, { rebuild: true });
    ui.toast(`«${MAT.getMat(id).name}» es ahora el material propio de este objeto: el de por defecto no se modifica`, 4500);
    setTimeout(() => ui.renderInspector(true), 0);
    return id;
  };
  const entities = [...app.objects.values()].map(o => o.userData.entity);
  const rebuild = () => app.updateEntity(d.id, { rebuild: true });
  const setSlot = (i) => { (ui._matSlot ||= {})[d.id] = i; ui.renderInspector(true); };
  // con nodos activos, los valores del panel también van al bloque BSDF (si esa entrada no está conectada)
  const NK = Object.fromEntries(Object.entries(PROP).map(([nm, k]) => [k, nm]));
  const conNodos = !!m.nodes?.on, directo = conNodos ? bsdfDirecto(m.nodes) : null;
  const toNodes = (patch) => { if (!directo) return; for (const [k, v] of Object.entries(patch)) if (NK[k] && !m.nodes.links.some(l => l.t[0] === directo.id && l.t[1] === NK[k])) directo.p[NK[k]] = v; };
  const set = (patch, re = false) => { toNodes(patch); MAT.updateMat(propio(), patch, app); app.changed(); if (re) ui.renderInspector(true); else refreshPrev(); };
  const we = app.worldEd, editing = isMesh && we?.active && we.meshG === g && we.tab === 'malla';

  // vista previa (esfera)
  const prevImg = h('img', { class: 'mat-prev', alt: 'Vista previa del material' });
  const refreshPrev = () => { clearTimeout(ui._mpT); ui._mpT = setTimeout(() => { try { app.env?.studio(); const u = MAT.previewMaterial(app.engine.renderer, id); if (u) prevImg.src = u; } catch { /* */ } }, 120); };
  refreshPrev();

  // ranuras (como la lista de materiales de un objeto)
  const slots = h('div', { class: 'mat-slots' }, ...d.mats.map((sid, i) => {
    const sm = MAT.getMat(sid);
    return h('button', { class: 'mat-slot' + (i === slot ? ' on' : ''), onclick: () => setSlot(i) },
      h('span', { class: 'mat-dot', style: `background:${sm?.color || '#888'}` }), h('span', {}, sm?.name || '—'));
  }));
  const slotBtns = isMesh ? bar(
    btn('＋ Ranura', () => { d.mats.push(d.mats[slot]); setSlot(d.mats.length - 1); app.changed(); }),
    btn('− Ranura', () => {
      if (d.mats.length < 2) return ui.toast('La malla necesita al menos un material');
      d.mats.splice(slot, 1); const mm = d.mesh;
      if (Array.isArray(mm.fmat)) mm.fmat = mm.fmat.map(s => s === slot ? Math.max(0, slot - 1) : s > slot ? s - 1 : s);
      (ui._matSlot ||= {})[d.id] = Math.max(0, slot - 1); rebuild(); ui.renderInspector(true);
    })) : null;
  const assignBtns = editing ? bar(
    btn('Asignar a lo elegido', () => {
      const mm = d.mesh, faces = MD.facesFromSel(mm, we.M.mode, we.M.sel);
      if (!faces.length) return ui.toast('Elige caras primero');
      if (!Array.isArray(mm.fmat) || mm.fmat.length !== mm.f.length) mm.fmat = mm.f.map((_, i) => mm.fmat?.[i] | 0);
      for (const fi of faces) mm.fmat[fi] = slot;
      we.rebuildMeshVisual(g, true); app.changed(); ui.toast(`${faces.length} cara(s) con "${m.name}"`);
    }, 'blue'),
    btn('Seleccionar', () => { const mm = d.mesh; we.M.mode = 'cara'; we.M.sel = new Set(mm.f.map((_, i) => i).filter(i => (mm.fmat?.[i] | 0) === slot)); we.refreshMesh(); ui.renderInspector(true); })) : null;

  // elegir / crear material
  const users = MAT.usersOf(id, entities);
  const picker = h('div', { class: 'mat-pick' },
    select(MAT.matList().map(x => ({ value: x.id, label: x.name })), id, (v) => { d.mats[slot] = v; rebuild(); ui.renderInspector(true); }),
    h('button', { class: 'mini', title: 'Material nuevo', 'aria-label': 'Material nuevo', onclick: () => { const n = MAT.newMat({ name: 'Material' }); d.mats[slot] = n.id; rebuild(); app.changed(); ui.renderInspector(true); } }, '＋'),
    h('button', { class: 'mini', title: 'Duplicar (copia propia para este objeto)', 'aria-label': 'Duplicar material', onclick: () => { const n = MAT.dupMat(id); d.mats[slot] = n.id; rebuild(); app.changed(); ui.renderInspector(true); } }, '⧉'),
    users > 1 ? h('span', { class: 'mat-users', title: 'Objetos que comparten este material' }, users) : null);
  const name = h('input', { type: 'text', class: 'mat-name', value: m.name, onchange: (e) => { set({ name: e.target.value || 'Material' }, true); } });

  // propiedades
  const R = (label, key, min, max, step, fmt = f2, extra) => cell(label, ...range(m[key], min, max, step, (v, fin) => { toNodes({ [key]: v }); MAT.updateMat(propio(), { [key]: v }, app); if (fin) { app.changed(); refreshPrev(); } }, fmt), extra || null);
  const M = (label, key, isColor) => cell(label, mapPicker(m[key], (v) => { MAT.forgetTexture(v); set({ [key]: v }, true); }, { color: isColor }));
  const paint = (ch) => h('button', { class: 'mini', title: 'Pintar este mapa', 'aria-label': 'Pintar ' + MAT.CHANNELS[ch].label, onclick: () => { if (we) we.paintTarget = { mat: id, ch }; app.ui.ws?.go('pintura'); } }, '🖌');
  const modoAlfa = [cell('Modo de alfa', select([{ value: 'opaco', label: 'Opaco' }, { value: 'recorte', label: 'Recorte (hojas, rejas)' }, { value: 'tramado', label: 'Tramado (carteles, pelo)' }, { value: 'mezcla', label: 'Mezcla (vidrio, humo)' }], m.blend, (v) => set({ blend: v }, true))),
    m.blend === 'recorte' ? R('  Umbral de recorte', 'alphaCut', 0, 1, 0.01) : null];
  // el material mezcla shaders: sus valores salen de varios nodos y no de uno solo, así que se editan allá
  const surface = conNodos && !directo ? group('◐ Superficie',
    h('div', { class: 'gf' }, 'Este material combina varios shaders. Sus colores y valores se editan en los nodos.'),
    bar(btn('Abrir los nodos', () => app.ui.ws?.go('material'))), ...modoAlfa) : group('◐ Superficie',
    cell('Color base', color(m.color, (v) => set({ color: v })), paint('color')), M('  Textura', 'map', true),
    R('Metálico', 'metal', 0, 1, 0.01, f2, paint('metal')), M('  Mapa metálico', 'metalMap', false),
    R('Rugosidad', 'rough', 0, 1, 0.01, f2, paint('rough')), M('  Mapa de rugosidad', 'roughMap', false),
    R('Especular', 'spec', 0, 1, 0.01), cell('Tinte especular', color(m.specColor, (v) => set({ specColor: v }))), R('IOR', 'ior', 1, 2.5, 0.01),
    M('Mapa normal', 'normalMap', false), m.normalMap ? R('  Fuerza del relieve', 'normalScale', 0, 3, 0.05) : null,
    // 7 · relieve sin polígonos: el brillo de la textura de color se lee como altura
    !m.normalMap && m.map?.startsWith('img:') ? bar(btn('Generar normales desde el color', async (e) => {
      const b = e?.target; if (b) { b.disabled = true; b.textContent = 'Calculando…'; }
      try {
        const ref = await normalDesdeColor(m.map, 1.6, (m.name || 'material').replace(/\s+/g, '_'));
        set({ normalMap: ref, normalScale: 1 }, true);
        ui.toast('Mapa de normales listo: el relieve ya se ve sin un polígono más');
      } catch (err) { ui.toast('No se pudo: ' + err.message); if (b) { b.disabled = false; b.textContent = 'Generar normales desde el color'; } }
    }, 'mini')) : null,
    cell('Emisión', color(m.emissive, (v) => set({ emissive: v })), paint('emissive')), R('  Fuerza', 'emissiveStrength', 0, 20, 0.1), M('  Mapa de emisión', 'emissiveMap', true),
    R('Alfa', 'opacity', 0, 1, 0.01, pct),
    ...modoAlfa);
  const extras = conNodos && !directo ? null : group('✦ Más (capa transparente, tela, vidrio)',
    R('Capa transparente', 'clearcoat', 0, 1, 0.01), m.clearcoat > 0 ? R('  Rugosidad de la capa', 'clearcoatRough', 0, 1, 0.01) : null,
    R('Brillo de tela', 'sheen', 0, 1, 0.01), m.sheen > 0 ? cell('  Color de la tela', color(m.sheenColor, (v) => set({ sheenColor: v }))) : null,
    R('Transmisión (vidrio)', 'transmission', 0, 1, 0.01), m.transmission > 0 ? R('  Grosor', 'thickness', 0, 5, 0.05) : null,
    m.transmission > 0 ? h('div', { class: 'gf' }, 'La transmisión dibuja la escena dos veces: úsala poco en celulares de gama baja.') : null,
    M('Oclusión (AO)', 'aoMap', false), m.aoMap ? R('  Fuerza AO', 'aoStrength', 0, 1, 0.01) : null);
  const tiling = group('▦ Mapeo y opciones',
    cell('Repetición', h('div', { class: 'vec' }, h('span', { class: 'axis' }, 'U'), numIn(m.tile[0], (v) => set({ tile: [v, m.tile[1]] }, true)), h('span', { class: 'axis' }, 'V'), numIn(m.tile[1], (v) => set({ tile: [m.tile[0], v] }, true)))),
    cell('Desplazamiento', h('div', { class: 'vec' }, h('span', { class: 'axis' }, 'U'), numIn(m.offset[0], (v) => set({ offset: [v, m.offset[1]] }, true), 0.05), h('span', { class: 'axis' }, 'V'), numIn(m.offset[1], (v) => set({ offset: [m.offset[0], v] }, true), 0.05))),
    cell('Ambas caras', chk(m.side === 'ambas', (v) => set({ side: v ? 'ambas' : 'frente' }))),
    cell('Sombreado plano', chk(m.flat, (v) => set({ flat: v }))),
    cell('Sin iluminación', chk(m.unlit, (v) => set({ unlit: v }, true))),
    m.nodes?.on ? h('div', { class: 'gf' }, 'Este material usa nodos: sus mapas se arman en el espacio Material (los valores sin conectar se editan también aquí).') : null,
    m.paint ? h('div', { class: 'gf' }, `Mapas pintados: ${Object.keys(m.paint).map(k => MAT.CHANNELS[k]?.label || k).join(', ')}. Se editan en el espacio Texturas (editor de texturas).`) : null);

  const head = group('● Material',
    h('div', { class: 'mat-head' }, prevImg, h('div', { class: 'mat-headr' }, slots, picker, name)),
    slotBtns, assignBtns,
    !isMesh ? bar(btn('Volver a color simple', () => { delete d.mats; rebuild(); ui.renderInspector(true); })) : null);
  return [head, surface, extras, tiling].filter(Boolean);
}
const numIn = (v, onset, step = 0.1) => h('input', { type: 'number', step, value: v, inputmode: 'decimal', onchange: (e) => { const x = parseFloat(e.target.value); if (!isNaN(x)) onset(x); } });
