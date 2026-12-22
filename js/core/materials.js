// Materiales (v3.4): biblioteca del proyecto, igual que en los programas de modelado.
// Cada material es un "BSDF principal": color base, metálico, rugosidad, especular, normal, emisión, alfa,
// capa transparente, brillo de tela y transmisión, cada uno con su mapa opcional.
// Los objetos guardan ranuras (d.mats = [id, …]); en una malla editable cada cara elige su ranura (mesh.fmat).
// Un mismo material se comparte entre todos los objetos que lo usan: cambiarlo los cambia a todos.
import * as THREE from 'three';
import { assets } from './assets.js';
import { getProcTexture } from './textures.js';
import { r32Material } from '../map/retro32.js';

export const MAT_DEFAULT = {
  name: 'Material', color: '#cccccc', map: '',
  metal: 0, rough: 0.5, metalMap: '', roughMap: '',
  spec: 0.5, specColor: '#ffffff', ior: 1.5,
  normalMap: '', normalScale: 1, aoMap: '', aoStrength: 1,
  emissive: '#000000', emissiveStrength: 1, emissiveMap: '',
  opacity: 1, blend: 'opaco', alphaCut: 0.5,
  clearcoat: 0, clearcoatRough: 0.03, sheen: 0, sheenColor: '#ffffff', sheenRough: 0.5,
  transmission: 0, thickness: 0.2,
  tile: [1, 1], offset: [0, 0], side: 'frente', flat: false, unlit: false,
};
// mapas que se pueden pintar y el valor que toman en el material cuando se pintan
export const CHANNELS = {
  color: { label: 'Color base', key: 'map', color: true },
  rough: { label: 'Rugosidad', key: 'roughMap' },
  metal: { label: 'Metálico', key: 'metalMap' },
  emissive: { label: 'Emisión', key: 'emissiveMap', color: true },
  ao: { label: 'Oclusión', key: 'aoMap' },
};

let lib = {};            // proj.materials
let defId = null;
const cache = new Map(); // id → { mat: THREE.Material, unlit, sig }
const listeners = new Set();
export const onMaterials = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (id) => { for (const fn of listeners) try { fn(id); } catch { /* */ } };

export function bindLibrary(proj) {
  proj.materials = proj.materials && typeof proj.materials === 'object' ? proj.materials : {};
  lib = proj.materials; defId = null;
  for (const c of cache.values()) c.mat.dispose();
  cache.clear();
  for (const [id, m] of Object.entries(lib)) lib[id] = normalize({ ...m, id });
}
function normalize(m) {
  const o = { ...structuredClone(MAT_DEFAULT), ...m };
  if (!Array.isArray(o.tile)) o.tile = [+o.tile || 1, +o.tile || 1];
  if (!Array.isArray(o.offset)) o.offset = [0, 0];
  return o;
}
const mid = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const getMat = (id) => lib[id] || null;
export const matList = () => Object.values(lib).sort((a, b) => a.name.localeCompare(b.name));
function uniqueName(base) { const names = new Set(Object.values(lib).map(m => m.name)); if (!names.has(base)) return base; let i = 1; while (names.has(`${base}.${String(i).padStart(3, '0')}`)) i++; return `${base}.${String(i).padStart(3, '0')}`; }
export function newMat(props = {}) {
  const id = mid(), m = normalize({ ...props, id });
  m.name = uniqueName(props.name || 'Material');
  lib[id] = m; emit(id); return m;
}
/** copia de un material. conPintura: la copia se lleva las capas pintadas y el grafo de nodos; las imágenes se
 *  comparten hasta que se editen (copia al escribir: la primera vez que se guarda, se guardan como imágenes nuevas) */
export function dupMat(id, { conPintura = false } = {}) {
  const s = lib[id]; if (!s) return null; const c = structuredClone(s); delete c.isDefault;
  if (!conPintura) delete c.paint;
  else if (c.paint) for (const k of Object.keys(c.paint)) { if (c.paint[k]) c.paint[k].cow = true; if (s.paint[k]) s.paint[k].cow = true; }   // los dos guardan aparte la próxima vez
  if (c.nodes) { c.nodes.baked = {}; if (s.nodes) s.nodes.baked = {}; }   // horneados aparte (si no, uno pisaría las imágenes del otro)
  return newMat({ ...c, name: s.name });
}
export function deleteMat(id) { delete lib[id]; const c = cache.get(id); if (c) { c.mat.dispose(); cache.delete(id); } emit(id); }
/** el material de siempre (como el que trae un cubo nuevo): gris, rugosidad media */
// Un material por defecto que ya tiene pintura o texturas dejó de ser "el de
// siempre": si se siguiera usando, cada objeto nuevo nacería con la pintura de
// otro. Se le quita la marca (los objetos que lo usan no cambian) y se crea uno limpio.
const limpio = (m) => !m.paint && !m.map && !m.normalMap && !m.roughMap && !m.metalMap && !m.emissiveMap && !m.aoMap && !m.nodes?.on;
export function defaultMat() {
  if (defId && lib[defId] && limpio(lib[defId])) return defId;
  for (const m of Object.values(lib)) if (m.isDefault && !limpio(m)) { m.isDefault = false; if (m.name === 'Material') m.name = uniqueName('Material pintado'); emit(m.id); }
  const f = Object.values(lib).find(m => m.isDefault); if (f) return (defId = f.id);
  const m = newMat({ name: 'Material', isDefault: true }); return (defId = m.id);
}
/** ¿cuántos objetos de TODO el proyecto (todas las escenas) usan este material? */
export function usuariosEnProyecto(id, app) {
  const vistos = new Set(); let n = 0;
  for (const g of app.objects.values()) { const d = g.userData.entity; vistos.add(d.id); if (d.mats?.includes(id)) n++; }
  for (const sc of app.proj?.scenes || []) for (const d of sc.entities || []) if (!vistos.has(d.id) && d.mats?.includes(id)) n++;
  return n;
}
/** le da a este objeto su propia copia del material de la ranura (la pintura deja de ser compartida) */
export function materialPropio(app, d, slot) {
  const viejo = d.mats[slot], c = dupMat(viejo, { conPintura: true }); if (!c) return viejo;
  d.mats[slot] = c.id;
  if (d.type === 'malla' && Array.isArray(d.mesh?.fmat)) { /* las caras siguen apuntando a la misma ranura */ }
  return c.id;
}
// v3.21: cada objeto 3D nuevo nace con su propio material (antes compartían "el de siempre" y las figuras traían una
// textura suelta, aparte del material). Así la pintura, los nodos y los ajustes de un objeto nunca tocan a otro.
export const TIPOS_CON_MATERIAL = new Set(['malla', 'cubo', 'plano', 'cilindro', 'esfera', 'cono', 'piramide', 'prisma', 'capsula', 'toroide', 'icosaedro', 'rampa', 'escalera', 'arco']);
const NOMBRE_TIPO = { malla: 'Malla', cubo: 'Cubo', plano: 'Plano', cilindro: 'Cilindro', esfera: 'Esfera', cono: 'Cono', piramide: 'Pirámide', prisma: 'Prisma', capsula: 'Cápsula', toroide: 'Toroide', icosaedro: 'Icosaedro', rampa: 'Rampa', escalera: 'Escalera', arco: 'Arco' };
/** al crear un objeto: si no trae materiales propios, se le hace uno con su color y su textura (la textura pasa a ser el mapa del material) */
export function materialAlCrear(d) {
  if (!d || !TIPOS_CON_MATERIAL.has(d.type)) return false;
  const tiene = Array.isArray(d.mats) && d.mats.length && d.mats.every(id => lib[id]);
  if (tiene && !d.mats.some(id => lib[id].isDefault)) return false;
  const tex = typeof d.texture === 'string' ? d.texture : '';
  const t = Array.isArray(d.tile) ? [+d.tile[0] || 1, +d.tile[1] || 1] : [+d.tile || 1, +d.tile || 1];
  const props = {
    name: d.name && d.name !== NOMBRE_TIPO[d.type] ? d.name : NOMBRE_TIPO[d.type] || 'Material',
    color: tex ? (d.color && d.color.toLowerCase() !== '#cccccc' ? d.color : '#ffffff') : (d.color || '#cccccc'),
    map: tex, rough: tex ? 0.8 : 0.5, tile: t,
    side: d.type === 'plano' || (tex.startsWith('img:') && d.cutout !== 0) ? 'ambas' : 'frente',
    flat: d.type === 'icosaedro' || d.type === 'piramide',
    blend: tex.startsWith('img:') && d.cutout !== 0 && d.type !== 'malla' ? 'recorte' : 'opaco', alphaCut: d.cutout ?? 0.4,
  };
  if (tiene) d.mats = d.mats.map(id => lib[id].isDefault ? newMat({ ...props }).id : id);
  else d.mats = [newMat(props).id];
  if (tex) d.texture = '';   // la textura quedó dentro del material: ya no hay una suelta aparte
  return true;
}
/** al duplicar un objeto: la copia recibe copias de sus materiales (con su pintura y sus nodos), para ajustarlos aparte */
export function copiarMateriales(d) {
  if (!Array.isArray(d.mats) || !d.mats.length) return false;
  const ya = new Map();
  d.mats = d.mats.map(id => { if (!lib[id]) return id; if (!ya.has(id)) ya.set(id, dupMat(id, { conPintura: true })?.id || id); return ya.get(id); });
  return true;
}
/** objetos que usan cada material (para la etiqueta "3 usuarios" y para no borrar uno en uso) */
export function usersOf(id, entities) { return entities.filter(d => d.mats?.includes(id)).length; }

/** malla o figura sin material: le da el de siempre, o uno con sus colores y texturas antiguas */
export function ensureMats(d) {
  if (Array.isArray(d.mats) && d.mats.length && d.mats.every(id => lib[id])) return d.mats;
  const legacy = (d.color && d.color.toLowerCase() !== '#cccccc' && d.color.toLowerCase() !== '#ffffff') || d.texture || d.paintTex;
  if (!legacy) { d.mats = [defaultMat()]; return d.mats; }
  const t = d.type === 'malla' ? (typeof d.tile === 'number' ? d.tile : 1) : 1;
  const m = newMat({ name: d.name || 'Material', color: d.texture ? '#ffffff' : (d.color || '#cccccc'), map: d.texture || '', rough: 0.8, tile: [t, t], blend: d.texture?.startsWith('img:') && d.cutout !== 0 ? 'recorte' : 'opaco', alphaCut: d.cutout ?? 0.4, side: d.texture?.startsWith('img:') && d.cutout !== 0 ? 'ambas' : 'frente' });
  if (d.texture && d.color && d.color.toLowerCase() !== '#ffffff') m.color = d.color;
  d.mats = [m.id];
  return d.mats;
}

// ---------------- texturas ----------------
const texCache = new Map();   // clave+uso → Promise<Texture>
async function resolveTex(key) {
  if (!key) return null;
  if (key.startsWith('img:')) { try { return await assets.texture(key.slice(4)); } catch { return null; } }
  return getProcTexture(key);
}
/** textura lista para un mapa: color (sRGB) o datos (lineal), con la repetición del material */
async function mapTex(key, m, isColor) {
  if (!key) return null;
  const k = key + (isColor ? '|c' : '|d') + '|' + m.tile + '|' + m.offset;
  if (!texCache.has(k)) texCache.set(k, (async () => {
    const src = await resolveTex(key); if (!src) return null;
    const t = src.clone(); t.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(m.tile[0], m.tile[1]); t.offset.set(m.offset[0], m.offset[1]);
    t.needsUpdate = true; t.userData.shared = true; return t;
  })());
  return texCache.get(k);
}
export function forgetTexture(key) { for (const k of [...texCache.keys()]) if (k.startsWith(key + '|')) texCache.delete(k); }

// ---------------- calidad del sombreado (v3.10.1) ----------------
// 'pbr' = MeshPhysicalMaterial, el sombreador más grande de three.js.
// 'simple' = MeshPhongMaterial: brillo especular clásico, sin el modelo físico.
// En una GPU de celular de gama baja el físico tarda mucho más en compilarse y
// cada variante ocupa memoria del controlador; el simple se ve casi igual en el
// estilo retro del motor y se dibuja más rápido.
let sombreado = 'pbr';
export function setSombreado(modo) { sombreado = modo === 'simple' ? 'simple' : 'pbr'; }
export function getSombreado() { return sombreado; }

// ---------------- material de three ----------------
const live = new Map();   // id → { canal: CanvasTexture } (pintura en curso: el editor pone su lienzo)
export function setLiveMap(id, channel, tex) {
  const L = live.get(id) || {}; if (tex) L[channel] = tex; else delete L[channel]; live.set(id, L);
  const c = cache.get(id); if (c) applyMaps(c.mat, lib[id]);
}
/** el material compartido de three para un id (se crea una vez y se actualiza en el lugar) */
export function threeMaterial(id, opts = {}) {
  const m = lib[id] || lib[defaultMat()];
  id = m.id;
  let c = cache.get(id);
  if (!c || c.unlit !== !!m.unlit) {
    if (c) c.mat.dispose();
    const base = m.unlit ? new THREE.MeshBasicMaterial() : sombreado === 'simple' ? new THREE.MeshPhongMaterial() : new THREE.MeshPhysicalMaterial();
    const mat = opts.retro === false ? base : r32Material(base);
    mat.userData.sharedMat = id;
    c = { mat, unlit: !!m.unlit };
    cache.set(id, c);
    applyProps(mat, m);
  }
  return c.mat;
}
/** copia las propiedades del material del proyecto al de three (rápido: se usa al mover un deslizador) */
export function applyProps(mat, m) {
  mat.name = m.name;
  mat.color.set(m.color);
  mat.side = m.side === 'ambas' ? THREE.DoubleSide : THREE.FrontSide;
  mat.transparent = m.blend === 'mezcla'; mat.depthWrite = m.blend !== 'mezcla';
  mat.opacity = m.opacity; mat.alphaTest = m.blend === 'recorte' ? m.alphaCut : 0;
  mat.alphaHash = m.blend === 'tramado';   // tramado: puntos opacos o vacíos según el alfa (sin ordenar, sin bordes duros)
  if (!m.unlit && mat.isMeshPhongMaterial) {
    // rugoso → brillo ancho y débil; liso → brillo chico e intenso; el metal tiñe el brillo con su color
    const liso = 1 - Math.min(1, Math.max(0, m.rough));
    mat.shininess = 4 + liso * liso * 120;
    const spec = Math.min(1, (m.spec ?? 0.5) * 0.35 * liso + m.metal * 0.6 * liso);
    mat.specular.set(m.color).lerp(new THREE.Color(1, 1, 1), 1 - Math.min(1, m.metal)).multiplyScalar(spec);
    if (m.metal > 0.5) mat.color.set(m.color).multiplyScalar(1 - (m.metal - 0.5) * 0.8);   // el metal casi no tiene difuso
    mat.flatShading = !!m.flat;
    mat.emissive.set(m.emissive); mat.emissiveIntensity = m.emissiveStrength;
    mat.normalScale.set(m.normalScale, m.normalScale); mat.aoMapIntensity = m.aoStrength;
  } else if (!m.unlit) {
    mat.metalness = m.metal; mat.roughness = m.rough; mat.flatShading = !!m.flat;
    mat.emissive.set(m.emissive); mat.emissiveIntensity = m.emissiveStrength;
    mat.normalScale.set(m.normalScale, m.normalScale); mat.aoMapIntensity = m.aoStrength;
    if (mat.isMeshPhysicalMaterial) {
      mat.specularIntensity = m.spec * 2; mat.specularColor.set(m.specColor); mat.ior = m.ior;
      mat.clearcoat = m.clearcoat; mat.clearcoatRoughness = m.clearcoatRough;
      mat.sheen = m.sheen; mat.sheenColor.set(m.sheenColor); mat.sheenRoughness = m.sheenRough;
      mat.transmission = m.transmission; mat.thickness = m.thickness;
    }
  }
  mat.needsUpdate = true;
  applyMaps(mat, m);
}
let mapToken = 0;
async function applyMaps(mat, m) {
  const tok = (mat.userData.mapTok = ++mapToken), L = live.get(m.id) || {};
  const want = { map: [m.map, true, 'color'], roughnessMap: [m.roughMap, false, 'rough'], metalnessMap: [m.metalMap, false, 'metal'], normalMap: [m.normalMap, false, 'normal'], emissiveMap: [m.emissiveMap, true, 'emissive'], aoMap: [m.aoMap, false, 'ao'] };
  const got = {};
  for (const [slot, [key, isColor, ch]] of Object.entries(want)) {
    if (m.unlit && slot !== 'map') continue;
    if (!(slot in mat)) continue;   // el Phong no tiene roughnessMap ni metalnessMap
    got[slot] = ch && L[ch] ? L[ch] : await mapTex(key, m, isColor);
  }
  if (mat.userData.mapTok !== tok) return;   // llegó otro cambio mientras cargaban las imágenes
  let changed = false;
  for (const [slot, t] of Object.entries(got)) {
    if (t && t.isCanvasTexture) { t.repeat.set(m.tile[0], m.tile[1]); t.offset.set(m.offset[0], m.offset[1]); }
    if ((mat[slot] || null) !== (t || null)) { mat[slot] = t || null; changed = true; }
  }
  if (changed) mat.needsUpdate = true;
}
/** actualiza un material en vivo (deslizadores del panel); estructural = sin luz, que cambia el tipo */
export function updateMat(id, patch, app) {
  const m = lib[id]; if (!m) return;
  const unlitChanged = 'unlit' in patch && !!patch.unlit !== !!m.unlit;
  Object.assign(m, patch);
  if (Object.keys(patch).some(k => /Map$|^map$|^tile$|^offset$/.test(k))) { /* las texturas se resuelven solas */ }
  const c = cache.get(id);
  if (unlitChanged) { threeMaterial(id); app?.rebuildUsers?.(id); }
  else if (c) applyProps(c.mat, m);
  emit(id);
}
/** materiales de three para un objeto: uno por ranura (o uno solo) */
export function objectMaterials(d) {
  const ids = ensureMats(d);
  return ids.map(id => threeMaterial(id));
}

// ---------------- vista previa (esfera) ----------------
let prev = null;
/** esfera pintada con el contexto 2D: cero GPU, para el modo seguro */
function previewPlano(m, size) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const x = cv.getContext('2d'), r = size * 0.39, c = size / 2;
  x.fillStyle = '#7a7a7a'; x.fillRect(0, 0, size, size);
  const g = x.createRadialGradient(c - r * 0.35, c - r * 0.4, r * 0.1, c, c, r);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.18, m.color || '#cccccc'); g.addColorStop(1, '#111111');
  x.fillStyle = g; x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.fill();
  return cv.toDataURL();
}

export function previewMaterial(renderer, id, size = 96) {
  if (!prev) {
    const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(30, 1, 0.1, 10); cam.position.set(0, 0, 3.4);
    const sph = new THREE.Mesh(new THREE.SphereGeometry(0.75, 48, 32), new THREE.MeshBasicMaterial());
    const k = new THREE.DirectionalLight(0xffffff, 2.2); k.position.set(2, 2.5, 3);
    const f = new THREE.DirectionalLight(0xbfd4ff, 0.7); f.position.set(-3, 0.5, 1);
    sc.add(sph, k, f, new THREE.AmbientLight(0xffffff, 0.35));
    // fondo a cuadros para ver la transparencia
    const cv = document.createElement('canvas'); cv.width = cv.height = 16; const x = cv.getContext('2d');
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { x.fillStyle = (i + j) % 2 ? '#6b6b6b' : '#8a8a8a'; x.fillRect(i * 4, j * 4, 4, 4); }
    const bg = new THREE.CanvasTexture(cv); bg.colorSpace = THREE.SRGBColorSpace; bg.magFilter = THREE.NearestFilter; sc.background = bg;
    const rt = new THREE.WebGLRenderTarget(size, size, { colorSpace: THREE.SRGBColorSpace });
    prev = { sc, cam, sph, rt, size, out: document.createElement('canvas') };
    prev.out.width = prev.out.height = size;
  }
  const m = lib[id]; if (!m) return null;
  const modo = renderer.__nxPol?.vistaPrevia || 'entorno';
  // modo seguro: ni siquiera la GPU; una esfera pintada en 2D con el color base
  if (modo === 'ninguna') return previewPlano(m, size);
  if (modo === 'luces') {
    // Nivel bajo: un material Lambert que copia color, textura y emisión. Su
    // sombreador es diminuto y solo existe en dos variantes (con o sin textura),
    // así que tocar objetos no compila un sombreador nuevo por cada material.
    const t = threeMaterial(id), b = prev.barato || (prev.barato = new THREE.MeshLambertMaterial());
    const conMapa = !!t.map;
    if (b.userData.conMapa !== conMapa) { b.userData.conMapa = conMapa; b.needsUpdate = true; }
    b.color.copy(t.color); b.map = t.map || null; b.emissive.copy(t.emissive || new THREE.Color(0)); b.emissiveIntensity = t.emissiveIntensity ?? 1;
    b.transparent = t.transparent; b.opacity = t.opacity; b.side = THREE.FrontSide;
    prev.sph.material = b;
    prev.sc.environment = null;
  } else {
    prev.sph.material = threeMaterial(id);
    if (!prev.sc.environment) prev.sc.environment = renderer.__nxStudioEnv || null;
  }
  const old = renderer.getRenderTarget();
  renderer.setRenderTarget(prev.rt); renderer.render(prev.sc, prev.cam); renderer.setRenderTarget(old);
  const px = new Uint8Array(prev.size * prev.size * 4); renderer.readRenderTargetPixels(prev.rt, 0, 0, prev.size, prev.size, px);
  const x = prev.out.getContext('2d'), img = x.createImageData(prev.size, prev.size);
  for (let y = 0; y < prev.size; y++) img.data.set(px.subarray((prev.size - 1 - y) * prev.size * 4, (prev.size - y) * prev.size * 4), y * prev.size * 4);
  x.putImageData(img, 0, 0);
  return prev.out.toDataURL();
}
