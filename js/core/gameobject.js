// GameObjects: datos serializables (JSON) -> objetos 3D
import { CALLE_DEFAULTS, SEMAFORO_DEFAULTS } from '../game/calles.js';
import { NPC_DEFAULTS, ponerLogica, ENEMIGO_COLORES } from './elementos.js';
import { buildPersona } from '../game/personas.js';
import { threeMaterial, ensureMats, objectMaterials } from './materials.js';
import { buildVehicleMesh, VEHICLE_DEFAULTS } from '../game/vehicles.js';
import { LIFE_DEFAULTS, MISSION_DEFAULTS } from '../play/citylife.js';
import * as THREE from 'three';
import { aplicarEsqueleto } from './skeleton.js';
import { getProcTexture, getSprite, getSpriteSource } from './textures.js';
import { presetConfig } from './particles.js';
import { controllerFromPreset } from '../play/controller.js';
import { itemTexture, itemDef } from '../game/items.js';
import { assets } from './assets.js';
import { r32Material } from '../map/retro32.js';
import { buildCity, MAP_DEFAULTS, BLD_DEFAULTS } from '../map/city.js';
import { MapStreamer, STREAM_DEFAULTS } from '../map/stream.js';
import { QUAD_PRESETS, quadTexture } from './quads.js';
import { tileGet } from '../map/tilecache.js';
import { buildTerrain, TERRAIN_DEFAULTS } from '../world/surface.js';
import { meshGeometry, MESH_DEFAULT, evaluate } from '../world/meshdata.js';
import { CITY_CFG } from '../map/city.js';

// paquetes de mapa (JSON en la biblioteca de assets), leídos una sola vez
const MAP_CACHE = new Map();
export function loadMapData(id) {
  if (!MAP_CACHE.has(id)) {
    const pr = assets.buffer(id).then(b => { if (!b) throw new Error('Mapa no encontrado'); return JSON.parse(new TextDecoder().decode(b)); });
    pr.catch(() => MAP_CACHE.delete(id));
    MAP_CACHE.set(id, pr);
  }
  return MAP_CACHE.get(id);
}

export const TYPES = {
  cubo:     { label: 'Cubo',      icon: '■' },
  plano:    { label: 'Plano',     icon: '▭' },
  cilindro: { label: 'Cilindro',  icon: '▮' },
  esfera:   { label: 'Esfera',    icon: '●' },
  cono:     { label: 'Cono',      icon: '▲' },
  piramide: { label: 'Pirámide',  icon: '◭' },
  prisma:   { label: 'Prisma',    icon: '⬢' },
  capsula:  { label: 'Cápsula',   icon: '💊' },
  toroide:  { label: 'Toroide',   icon: '◯' },
  icosaedro:{ label: 'Icosaedro', icon: '◆' },
  rampa:    { label: 'Rampa',     icon: '◢' },
  escalera: { label: 'Escalera',  icon: '𝌆' },
  arco:     { label: 'Arco',      icon: '∩' },
  luz:      { label: 'Luz',       icon: '💡' },
  spawn:    { label: 'Spawn',     icon: '🚩' },
  enemigo:  { label: 'Enemigo',   icon: '👹' },
  npc:      { label: 'NPC (personaje)', icon: '🧑' },
  pickup:   { label: 'Pickup',    icon: '✚' },
  objeto:   { label: 'Objeto recogible', icon: '◇' },
  salida:   { label: 'Salida',    icon: '🏁' },
  vacio:    { label: 'Objeto vacío', icon: '✳' },
  trigger:  { label: 'Zona de evento', icon: '⬚' },
  particulas: { label: 'Partículas', icon: '✺' },
  modelo:   { label: 'Modelo 3D', icon: '🧊' },
  sprite:   { label: 'Sprite',    icon: '🖼' },
  video:    { label: 'Video',     icon: '🎬' },
  mapa:     { label: 'Mapa OSM',  icon: '🗺' },
  quad:     { label: 'Quad (imagen)', icon: '◫' },
  terreno:  { label: 'Terreno esculpible', icon: '⛰' },
  malla:    { label: 'Malla editable', icon: '◇' },
  camara:   { label: 'Cámara fija', icon: '🎥' },
  vehiculo: { label: 'Vehículo', icon: '🚗' },
  calle:    { label: 'Calle', icon: '🛣' },
  semaforo: { label: 'Semáforo', icon: '🚦' },
  vida:     { label: 'Ciudad viva (tráfico, peatones, policía)', icon: '🏙' },
  mision:   { label: 'Misión', icon: '❗' },
};
export const MESH_TYPES = ['cubo', 'plano', 'cilindro', 'esfera', 'cono', 'piramide', 'prisma', 'capsula', 'toroide', 'icosaedro', 'rampa', 'escalera', 'arco'];
export const TAGS = ['Untagged', 'Player', 'Enemigo', 'NPC', 'Pared', 'Suelo', 'Techo', 'Interactuable', 'Trigger', 'Decoración'];

export const SPRITE_DEFAULTS = { proc: '', cols: 1, rows: 1, frames: 1, fps: 8, loop: true, billboard: 'completo' };
export const BILLBOARDS = { completo: 'Siempre de frente', vertical: 'Gira solo en Y (sprite clásico)', fijo: 'Fijo (plano)' };

export function uid() { return 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

export function defaultData(type, extra = {}) {
  const d = {
    id: uid(), name: TYPES[type]?.label || type, type, tag: 'Untagged',
    pos: [0, 0, 0], rot: [0, 0, 0], scl: [1, 1, 1],
    color: '#ffffff', texture: '', tile: [1, 1], uvMundo: true,
    solid: false, visible: true, editorHidden: false, props: {}, fsm: null,
    physics: null, particles: null, animator: null, events: null,
  };
  switch (type) {
    case 'cubo': d.solid = true; d.pos = [0, 0.5, 0]; d.texture = 'ladrillo'; break;
    case 'plano': d.solid = true; d.rot = [-90, 0, 0]; d.scl = [10, 10, 1]; d.texture = 'piso'; break;
    case 'cilindro': d.solid = true; d.pos = [0, 1, 0]; d.scl = [1, 2, 1]; d.texture = 'metal'; d.tile = [3, 2]; break;
    case 'esfera': d.pos = [0, 1, 0]; d.color = '#88aaff'; break;
    case 'cono': d.solid = true; d.pos = [0, 0.75, 0]; d.scl = [1.2, 1.5, 1.2]; d.texture = 'metal'; d.tile = [3, 1]; break;
    case 'piramide': d.solid = true; d.pos = [0, 0.75, 0]; d.scl = [2, 1.5, 2]; d.texture = 'piedra'; d.tile = [2, 1]; break;
    case 'prisma': d.solid = true; d.pos = [0, 1, 0]; d.scl = [1, 2, 1]; d.texture = 'tecno'; d.tile = [3, 2]; break;
    case 'capsula': d.solid = true; d.pos = [0, 1, 0]; d.scl = [1, 2, 1]; d.color = '#c8d0ff'; break;
    case 'toroide': d.pos = [0, 1.5, 0]; d.color = '#ffcc33'; d.texture = 'metal'; d.tile = [6, 1]; break;
    case 'icosaedro': d.solid = true; d.pos = [0, 0.6, 0]; d.scl = [1.2, 1.2, 1.2]; d.texture = 'lava'; break;
    case 'rampa': d.solid = true; d.scl = [2, 1, 4]; d.texture = 'metal'; d.tile = [1, 2]; break;
    case 'escalera': d.solid = true; d.scl = [2, 1, 3]; d.texture = 'piedra'; d.steps = 5; break;
    case 'arco': d.solid = true; d.scl = [3, 3, 0.6]; d.texture = 'ladrillo'; break;
    case 'luz': d.pos = [0, 2.6, 0]; d.color = '#ffcc88'; d.light = { intensity: 3, distance: 14 }; break;
    case 'spawn': d.tag = 'Player'; d.player = controllerFromPreset('inercia'); break;
    case 'enemigo': d.tag = 'Enemigo'; d.scl = [1.4, 1.8, 1]; d.enemy = { hp: 3, speed: 2.2, damage: 10, range: 16 }; d.asset = ''; d.sprite = { ...SPRITE_DEFAULTS, proc: 'demonio_andar', billboard: 'vertical' }; break;
    case 'npc': d.tag = 'NPC'; d.name = 'NPC'; d.npc = { ...NPC_DEFAULTS }; d.asset = ''; ponerLogica(d); break;
    case 'pickup': d.pickup = { kind: 'salud', amount: 25 }; d.scl = [0.7, 0.7, 0.7]; d.sprite = { ...SPRITE_DEFAULTS }; break;
    case 'objeto': d.tag = 'Recogible'; d.item = { id: 'botiquin_obj', qty: 1 }; d.scl = [0.6, 0.6, 0.6]; break;
    case 'trigger': d.tag = 'Trigger'; d.pos = [0, 1, 0]; d.scl = [3, 2, 3]; d.color = '#ff9a2a'; d.events = []; break;
    case 'particulas': d.pos = [0, 0.3, 0]; d.particles = presetConfig('fuego'); d.tag = 'Efecto'; break;
    case 'salida': d.tag = 'Trigger'; d.scl = [2, 0.15, 2]; d.pos = [0, 0.08, 0]; d.color = '#33ff77'; break;
    case 'modelo': d.asset = ''; d.anim = ''; break;
    case 'sprite': d.asset = ''; d.tag = 'Decoración'; d.sprite = { ...SPRITE_DEFAULTS, proc: 'antorcha', billboard: 'vertical' }; break;
    case 'video': d.asset = ''; d.pos = [0, 1.5, 0]; d.scl = [3.2, 1.8, 1]; d.video = { loop: true, muted: true }; break;
    case 'terreno': d.tag = 'Suelo'; d.terrain = { ...TERRAIN_DEFAULTS }; break;
    case 'malla': d.mesh = structuredClone(MESH_DEFAULT); d.pos = [0, 0, 0]; d.texture = ''; d.tile = 1; d.solid = true; break;
    case 'quad': { d.tag = 'Decoración'; d.texture = 'q:arbol'; d.pos = [0, 0, 0]; d.scl = [3, 4.5, 1]; d.quad = { billboard: 'vertical', cutout: 0.5, unlit: false }; break; }
    case 'mapa': d.tag = 'Suelo'; d.map = { asset: '', ...MAP_DEFAULTS, ...STREAM_DEFAULTS, bld: { ...BLD_DEFAULTS }, over: {} }; break;
    case 'vehiculo': d.tag = 'Vehiculo'; d.vehicle = { ...VEHICLE_DEFAULTS }; break;
    case 'calle': d.tag = 'Suelo'; d.calle = structuredClone(CALLE_DEFAULTS); ponerLogica(d); break;
    case 'semaforo': d.semaforo = { ...SEMAFORO_DEFAULTS }; ponerLogica(d); break;
    case 'vida': d.tag = 'Untagged'; d.pos = [0, 2, 0]; d.life = { ...LIFE_DEFAULTS }; break;
    case 'mision': d.tag = 'Trigger'; d.mission = { ...MISSION_DEFAULTS }; break;
    case 'camara': d.tag = 'Untagged'; d.pos = [0, 4, 6]; d.rot = [-22, 0, 0]; d.cam = { fov: 55, zone: '', hiRes: true, detail: true }; break;
  }
  return Object.assign(d, structuredClone(extra));
}

// ---------------- geometrías ----------------
const SHARED = {
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 18),
  sph: new THREE.SphereGeometry(0.5, 18, 12),
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1),
  cone: new THREE.ConeGeometry(0.25, 0.6, 8),
  ico: new THREE.OctahedronGeometry(0.25),
  bulb: new THREE.SphereGeometry(0.15, 8, 6),
  cono: new THREE.ConeGeometry(0.5, 1, 20),
  piramide: new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4),
  prisma: new THREE.CylinderGeometry(0.5, 0.5, 1, 6),
  capsula: new THREE.CapsuleGeometry(0.3, 0.4, 6, 14),
  toroide: new THREE.TorusGeometry(0.4, 0.13, 10, 28),
  icosaedro: new THREE.IcosahedronGeometry(0.5, 0),
  rampa: wedgeGeometry(),
  billboard: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
};
for (const g of Object.values(SHARED)) g.userData.shared = true;

// Cuña (rampa): base en y=0, sube hacia -Z (z=-0.5 alto, z=+0.5 bajo)
function wedgeGeometry() {
  const P = [], U = [];
  const tri = (a, b, c, ua, ub, uc) => { P.push(...a, ...b, ...c); U.push(...ua, ...ub, ...uc); };
  const quad = (a, b, c, d, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) => { tri(a, b, c, uv[0], uv[1], uv[2]); tri(a, c, d, uv[0], uv[2], uv[3]); };
  const A = [-0.5, 0, 0.5], B = [0.5, 0, 0.5], C = [0.5, 0, -0.5], D = [-0.5, 0, -0.5], E = [0.5, 1, -0.5], F = [-0.5, 1, -0.5];
  quad(A, B, E, F);            // pendiente
  quad(D, C, B, A);            // base
  quad(C, D, F, E);            // respaldo
  tri(B, C, E, [0, 0], [1, 0], [1, 1]);   // lado +X
  tri(D, A, F, [0, 0], [1, 0], [0, 1]);   // lado -X
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.computeVertexNormals();
  return g;
}

// UV "en mundo": la textura se repite según el tamaño real (1 repetición cada 2 unidades)
function worldBox(s, k = 0.5) {
  const g = new THREE.BoxGeometry(1, 1, 1), uv = g.attributes.uv;
  const x = Math.abs(s[0]), y = Math.abs(s[1]), z = Math.abs(s[2]);
  const dims = [[z, y], [z, y], [x, z], [x, z], [x, y], [x, y]]; // px nx py ny pz nz
  for (let f = 0; f < 6; f++) for (let i = 0; i < 4; i++) {
    const j = f * 4 + i;
    uv.setXY(j, uv.getX(j) * dims[f][0] * k, uv.getY(j) * dims[f][1] * k);
  }
  return g;
}
function worldPlane(s, k = 0.5) {
  const g = new THREE.PlaneGeometry(1, 1), uv = g.attributes.uv;
  for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) * Math.abs(s[0]) * k, uv.getY(j) * Math.abs(s[1]) * k);
  return g;
}

async function resolveTexture(key) {
  if (!key) return null;
  if (key.startsWith('img:')) { try { return await assets.texture(key.slice(4)); } catch { return null; } }
  return getProcTexture(key);
}
function ownClone(tex, tile) {
  const t = tex.clone();
  t.repeat.set(tile?.[0] ?? 1, tile?.[1] ?? 1);
  t.userData.owned = true;
  return t;
}
function editorOnly(o) { o.userData.editorOnly = true; return o; }

async function meshMaterial(d) {
  if (Array.isArray(d.mats) && d.mats.length) return threeMaterial(ensureMats(d)[0]);   // material del proyecto (compartido)
  const m = r32Material(new THREE.MeshLambertMaterial({ color: d.color }));
  const tex = await resolveTexture(d.texture);
  if (tex) { m.map = ownClone(tex, d.tile); }
  if (d.texture?.startsWith('img:') && d.cutout !== 0) { m.alphaTest = d.cutout ?? 0.4; m.side = THREE.DoubleSide; }   // PNG con transparencia: sin fondo negro
  return m;
}
async function spriteMaterial(d, fallback) {
  let tex = null;
  if (d.asset) { try { tex = await assets.texture(d.asset); } catch { tex = null; } }
  if (!tex && fallback) tex = getSprite(fallback);
  return new THREE.SpriteMaterial({ map: tex, color: d.color, transparent: true, alphaTest: 0.35 });
}

// ---------------- construcción ----------------
export async function buildObject(d) {
  const g = new THREE.Group();
  g.userData.entity = d;
  g.name = d.name;
  await buildVisual(g, d);
  applyTransform(g, d);
  return g;
}

export async function buildVisual(g, d) {
  for (const c of [...g.children]) { g.remove(c); disposeObject(c); }
  const oldVid = g.userData.video;
  if (oldVid) { oldVid.pause(); oldVid.removeAttribute('src'); oldVid.load(); }
  g.userData.clips = null; g.userData.video = null; g.userData.sprite = null; g.userData.spriteAnim = null; g.userData.billboardY = null;

  switch (d.type) {
    case 'cubo': case 'plano': case 'cilindro': case 'esfera': {
      let geo;
      if (d.type === 'cubo') geo = d.uvMundo ? worldBox(d.scl) : SHARED.box;
      else if (d.type === 'plano') geo = d.uvMundo ? worldPlane(d.scl) : SHARED.plane;
      else if (d.type === 'cilindro') geo = SHARED.cyl;
      else geo = SHARED.sph;
      const mat = await meshMaterial(d);
      if (d.type === 'plano' && !mat.userData.sharedMat) mat.side = THREE.DoubleSide;
      g.add(new THREE.Mesh(geo, mat));
      break;
    }
    case 'cono': case 'piramide': case 'prisma': case 'capsula': case 'toroide': case 'icosaedro': case 'rampa': {
      const mat = await meshMaterial(d);
      if ((d.type === 'icosaedro' || d.type === 'piramide') && !mat.userData.sharedMat) mat.flatShading = true;
      g.add(new THREE.Mesh(SHARED[d.type], mat));
      break;
    }
    case 'escalera': {
      const n = Math.max(2, Math.min(40, Math.round(d.steps || 5))), mat = await meshMaterial(d);
      for (let i = 0; i < n; i++) {
        const h = (i + 1) / n, m = new THREE.Mesh(SHARED.box, mat);
        m.scale.set(1, h, 1 / n);
        m.position.set(0, h / 2, 0.5 - (i + 0.5) / n);      // sube hacia -Z
        g.add(m);
      }
      break;
    }
    case 'arco': {
      const mat = await meshMaterial(d);
      for (const [x, y, sx, sy] of [[-0.4, 0.42, 0.2, 0.84], [0.4, 0.42, 0.2, 0.84], [0, 0.92, 1, 0.16]]) {
        const m = new THREE.Mesh(SHARED.box, mat); m.scale.set(sx, sy, 1); m.position.set(x, y, 0); g.add(m);
      }
      break;
    }
    case 'luz': {
      const L = new THREE.PointLight(d.color, d.light?.intensity ?? 3, d.light?.distance ?? 14, 1);
      if (d.light?.shadow) { L.castShadow = true; L.shadow.mapSize.set(512, 512); L.shadow.bias = -0.002; L.shadow.normalBias = 0.03; }   // caro: 6 vistas por luz
      g.add(L);
      g.add(editorOnly(new THREE.Mesh(SHARED.bulb, new THREE.MeshBasicMaterial({ color: d.color }))));
      break;
    }
    case 'spawn': {
      const cone = new THREE.Mesh(SHARED.cone, new THREE.MeshBasicMaterial({ color: 0x3ddc84 }));
      cone.rotation.x = -Math.PI / 2; cone.position.set(0, 0.9, -0.2);   // apunta hacia -Z (frente)
      const body = new THREE.Mesh(SHARED.cyl, new THREE.MeshBasicMaterial({ color: 0x3ddc84, wireframe: true }));
      body.scale.set(0.7, 1.7, 0.7); body.position.y = 0.85;
      g.add(editorOnly(cone), editorOnly(body));
      break;
    }
    case 'npc':
      if (!d.asset) { g.add(buildPersona({ ...NPC_DEFAULTS, ...(d.npc || {}) })); break; }
    // falls through (con una imagen propia se dibuja como sprite)
    case 'enemigo':
      if (d.type === 'enemigo' && d.enemy?.cuerpo === 'persona') { g.add(buildPersona({ ...ENEMIGO_COLORES, ...d.enemy, brazos: true })); break; }
    // falls through
    case 'pickup': case 'sprite': {
      const sp = { ...SPRITE_DEFAULTS, ...(d.sprite || {}) };
      let src = null;
      if (d.asset && d.type !== 'pickup') {
        const t = await assets.texture(d.asset).catch(() => null);
        if (t) src = { tex: t, cols: Math.max(1, +sp.cols || 1), rows: Math.max(1, +sp.rows || 1), frames: Math.max(1, +sp.frames || 1), fps: +sp.fps || 0 };
      }
      if (!src) {
        const name = d.type === 'pickup' ? (d.pickup?.kind === 'municion' ? 'municion' : 'botiquin') : (sp.proc || (d.type === 'enemigo' ? 'demonio_andar' : 'antorcha'));
        src = getSpriteSource(name);
      }
      let tex = src?.tex || null;
      const sheet = !!src && src.cols * src.rows > 1;
      if (tex && sheet) { tex = tex.clone(); tex.userData.owned = true; tex.repeat.set(1 / src.cols, 1 / src.rows); }
      const iw = tex?.image?.width || 1, ih = tex?.image?.height || 1;
      const aspect = src ? (iw / src.cols) / (ih / src.rows) : 1;
      let obj, mat;
      if (sp.billboard === 'completo' || d.type === 'pickup') {
        mat = new THREE.SpriteMaterial({ map: tex, color: d.color, transparent: true, alphaTest: 0.35 });
        obj = new THREE.Sprite(mat); obj.center.set(0.5, 0);
      } else {
        mat = new THREE.MeshBasicMaterial({ map: tex, color: d.color, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide });
        obj = new THREE.Mesh(SHARED.billboard, mat);
        if (sp.billboard === 'vertical') g.userData.billboardY = obj;
      }
      if (d.type === 'sprite') obj.scale.x = aspect;
      if (d.type === 'npc') obj.scale.set(1.75 * aspect, 1.75, 1);
      if (!tex) mat.color.set('#ff00ff');
      g.add(obj);
      g.userData.sprite = obj;
      if (sheet) {
        const a = g.userData.spriteAnim = { tex, cols: src.cols, rows: src.rows, frames: Math.min(src.frames, src.cols * src.rows), fps: d.asset ? +sp.fps || 0 : src.fps, loop: sp.loop !== false, t: Math.random() * 2, frame: -1 };
        setFrame(a, 0);
      }
      break;
    }
    case 'objeto': {
      const id = itemDef(d.item?.id) ? d.item.id : 'gema';
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: itemTexture(id), color: d.color, transparent: true, alphaTest: 0.3 }));
      s.center.set(0.5, 0);
      g.add(s); g.userData.sprite = s;
      // anillo de brillo en el suelo (se ve como "detectable" por los lentes)
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7adfff, transparent: true, opacity: 0.35, depthWrite: false }));
      ring.position.y = 0.02 / Math.max(0.01, d.scl[1]); g.add(ring);
      break;
    }
    case 'trigger': {
      const m = new THREE.Mesh(SHARED.box, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.18, depthWrite: false }));
      const w = new THREE.Mesh(SHARED.box, new THREE.MeshBasicMaterial({ color: d.color, wireframe: true }));
      g.add(editorOnly(m), editorOnly(w));
      break;
    }
    case 'particulas': {
      g.add(editorOnly(new THREE.Mesh(SHARED.ico, new THREE.MeshBasicMaterial({ color: 0xff8a2a, wireframe: true }))));
      break;
    }
    case 'salida': {
      const m = new THREE.Mesh(SHARED.box, new THREE.MeshBasicMaterial({ color: d.color, transparent: true, opacity: 0.55, depthWrite: false }));
      g.add(m);
      break;
    }
    case 'vacio': {
      g.add(editorOnly(new THREE.Mesh(SHARED.ico, new THREE.MeshBasicMaterial({ color: 0xffd24a, wireframe: true }))));
      g.add(editorOnly(new THREE.AxesHelper(0.6)));
      break;
    }
    case 'modelo': {
      let m = null;
      if (d.asset) { try { m = await assets.model(d.asset); } catch (e) { console.warn('Modelo', e); } }
      if (m) {
        const s = m.scene;
        const box = new THREE.Box3().setFromObject(s);
        if (!box.isEmpty()) { const c = box.getCenter(new THREE.Vector3()); s.position.sub(new THREE.Vector3(c.x, box.min.y, c.z)); }
        s.traverse(o => { if (o.isMesh) o.userData.noDispose = true; });
        g.add(s);
        g.userData.clips = m.animations;
      } else {
        g.add(new THREE.Mesh(SHARED.box, new THREE.MeshBasicMaterial({ color: 0xff3355, wireframe: true })));
      }
      break;
    }
    case 'mapa': {
      let data = null;
      if (d.map?.asset) { try { data = await loadMapData(d.map.asset); } catch (e) { console.warn('Mapa', e); } }
      if (data?.stream) {          // mapa por chunks: se carga alrededor del jugador
        const st = await new MapStreamer(data, d.map).init();
        g.add(st.root); g.userData.city = st;
      } else if (data) {
        const editKey = 'edit|' + d.map.asset + '|zona', edit = await tileGet(editKey);
        const city = await buildCity(data, { ...d.map, edit, editKey }, (t) => { g.userData.mapStatus = t; });
        g.add(city.root); g.userData.city = city;
      } else {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(40, 40, 8, 8), new THREE.MeshBasicMaterial({ color: 0x55aaff, wireframe: true }));
        m.rotation.x = -Math.PI / 2; g.add(editorOnly(m));
      }
      break;
    }
    case 'vehiculo': {
      const v = d.vehicle || VEHICLE_DEFAULTS;
      g.add(buildVehicleMesh(v.kind, v.color));
      break;
    }
    case 'vida': {
      g.add(editorOnly(new THREE.Mesh(SHARED.ico, new THREE.MeshBasicMaterial({ color: 0x5fe08a, wireframe: true }))));
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.5), new THREE.MeshBasicMaterial({ color: 0x5fe08a, wireframe: true })); s.position.set(0.7, -0.3, 0); g.add(editorOnly(s));
      break;
    }
    case 'calle': case 'semaforo': break;   // los dibuja game/callesmalla.js, con todas las calles a la vez
    case 'mision': {
      const r = d.mission?.radius || 6, col = '#ffd24a';
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 40, 20, 1, true), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
      beam.position.y = 20;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.85, r, 28), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false }));
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.15;
      const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.8, 1.6, 4), new THREE.MeshBasicMaterial({ color: col }));
      arrow.rotation.x = Math.PI; arrow.position.y = 4;
      g.add(beam, ring, arrow);
      break;
    }
    case 'terreno': {
      const tc = await buildTerrain(d, CITY_CFG.quality);
      g.add(tc.root); g.userData.city = tc;
      break;
    }
    case 'malla': {
      // materiales del proyecto: uno por ranura; cada cara usa el de su ranura (mesh.fmat)
      const mats = objectMaterials(d);
      const geo = meshGeometry(evaluate(d), 1);   // con los modificadores aplicados; la repetición la da el material
      const mesh = new THREE.Mesh(geo, geo.groups.length ? mats : mats[0]); mesh.userData.editMesh = true;
      g.add(mesh);
      if (d.modifiers?.some(x => x.on !== false)) {   // la malla base (invisible) sirve para tocar caras al editar
        const pick = new THREE.Mesh(meshGeometry(d.mesh || MESH_DEFAULT, 1), new THREE.MeshBasicMaterial({ visible: false }));
        pick.userData.pickMesh = true; pick.userData.editorOnly = true; g.add(pick);
      }
      break;
    }
    case 'quad': {
      const q = d.quad || {}, key = d.texture || 'q:arbol';
      let tex = null;
      if (key.startsWith('q:')) tex = quadTexture(key.slice(2));
      else if (key.startsWith('img:')) { try { tex = await assets.texture(key.slice(4)); } catch { tex = null; } }
      else tex = getProcTexture(key);
      let mat;
      if (q.lib && d.mats?.[0]) mat = threeMaterial(d.mats[0]);   // cartel hecho en Render: material del proyecto (color + normal)
      else {
        const base = q.unlit ? new THREE.MeshBasicMaterial({ color: d.color || '#ffffff' }) : new THREE.MeshLambertMaterial({ color: d.color || '#ffffff' });
        mat = r32Material(base, { affine: false });
        if (tex) { mat.map = tex; }
        mat.alphaTest = q.cutout ?? 0.5; mat.side = THREE.DoubleSide;
      }
      const geo = new THREE.PlaneGeometry(1, 1); geo.translate(0, 0.5, 0);    // pivote abajo: crece desde el suelo
      const planos = Math.max(1, Math.min(4, q.planos || 1));
      for (let k = 0; k < planos; k++) {   // cruzado (2) o estrella (3): planos girados alrededor del eje vertical
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.y = (k * Math.PI) / planos;
        if (planos === 1 && q.billboard === 'vertical') g.userData.billboardY = mesh;
        else if (planos === 1 && q.billboard === 'completo') g.userData.billboardFull = mesh;
        g.add(mesh);
      }
      break;
    }
    case 'camara': {
      const mat = new THREE.MeshBasicMaterial({ color: 0x222222 }), line = new THREE.LineBasicMaterial({ color: 0xffd24a });
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.6), mat); body.position.z = 0.3;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.25, 8), mat); lens.rotation.x = Math.PI / 2; lens.position.z = -0.1;
      const f = Math.tan(THREE.MathUtils.degToRad((d.cam?.fov || 55) / 2)) * 2, w = f * 16 / 9, L = 2;
      const c = [[-w, -f], [w, -f], [w, f], [-w, f]].map(([x, y]) => [x * L / 2, y * L / 2, -L]);
      const pts = []; for (const p of c) pts.push(0, 0, 0, ...p); for (let i = 0; i < 4; i++) pts.push(...c[i], ...c[(i + 1) % 4]);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      g.add(editorOnly(body), editorOnly(lens), editorOnly(new THREE.LineSegments(lg, line)));
      break;
    }
    case 'video': {
      let tex = null, vid = null;
      if (d.asset) { try { vid = await assets.video(d.asset); } catch { vid = null; } }
      if (vid) {
        vid.loop = d.video?.loop !== false; vid.muted = d.video?.muted !== false;
        tex = new THREE.VideoTexture(vid); tex.colorSpace = THREE.SRGBColorSpace; tex.userData.owned = true;
        g.userData.video = vid;
        vid.play().catch(() => {});
      }
      const mat = new THREE.MeshBasicMaterial({ map: tex, color: tex ? 0xffffff : 0x223344, side: THREE.DoubleSide });
      g.add(new THREE.Mesh(SHARED.plane, mat));
      break;
    }
  }
  // huesos propios (v3.14): las mallas pasan a tener piel atada al esqueleto
  if (d.esqueleto?.huesos?.length) { try { aplicarEsqueleto(g, d); } catch (e) { console.warn('Esqueleto', e); window.nxLog?.('esqueleto falló', e.message); } }
  else g.userData.huesos = null;
}

export function applyTransform(g, d) {
  g.position.fromArray(d.pos);
  g.rotation.set(...d.rot.map(THREE.MathUtils.degToRad));
  g.scale.fromArray(d.scl);
  g.name = d.name;
}

export function disposeObject(o) {
  o.traverse(c => {
    if (c.userData?.noDispose) return;
    if (c.geometry && !c.isSprite && !c.geometry.userData?.shared) c.geometry.dispose();
    const mats = Array.isArray(c.material) ? c.material : (c.material ? [c.material] : []);
    for (const m of mats) {
      if (m.userData?.sharedMat) continue;   // material del proyecto: lo usan otros objetos
      if (m.map && m.map.userData?.owned) m.map.dispose();
      m.dispose();
    }
  });
  const v = o.userData?.video;
  if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
}

// ---------------- sprites animados y billboards (se llama cada frame, en editor y en juego) ----------------
function setFrame(a, f) {
  a.frame = f;
  const c = f % a.cols, r = Math.floor(f / a.cols);
  a.tex.offset.set(c / a.cols, 1 - (r + 1) / a.rows);
}
const _wp = new THREE.Vector3();
const _wq = new THREE.Quaternion();
export function updateSprites(objects, cam, dt) {
  for (const g of objects) {
    const a = g.userData.spriteAnim;
    if (a && a.fps > 0) {
      a.t += dt;
      let f = Math.floor(a.t * a.fps);
      f = a.loop ? f % a.frames : Math.min(f, a.frames - 1);
      if (f !== a.frame) setFrame(a, f);
    }
    const b = g.userData.billboardY;
    if (b && g.visible) { g.getWorldPosition(_wp); b.rotation.y = Math.atan2(cam.position.x - _wp.x, cam.position.z - _wp.z) - g.rotation.y; }
    const bf = g.userData.billboardFull;
    if (bf && g.visible) { g.getWorldQuaternion(_wq); bf.quaternion.copy(_wq.invert()).multiply(cam.quaternion); }
  }
}
