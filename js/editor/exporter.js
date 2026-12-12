// Exportar la escena a GLB (glTF 2.0 binario), el formato abierto que leen los programas 3D
// · Convierte los materiales del motor (retro 32 bits, Lambert) a materiales estándar de glTF con su textura y colores.
// · De cada objeto con niveles de detalle exporta solo el de máximo detalle.
// · Las instancias (casas lejanas, árboles, postes) pueden desarmarse en mallas normales.
// · Unidades en metros, Y hacia arriba (los programas con Z arriba lo convierten solos). Las coordenadas reales del mapa
//   quedan en los "extras" de la escena (lat/lon del origen) para alinear con otros datos.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mapRef } from '../map/georef.js';

export const EXPORT_DEFAULTS = { scope: 'todo', far: false, fill: false, sea: false, cables: true, trees: true, logic: false, instances: 'expandir', maxTex: 2048 };
const SKIP_TYPES = ['spawn', 'trigger', 'camara', 'vacio', 'particulas', 'sprite', 'video', 'salida'];
const FAR_NAMES = { 'Relieve lejano': 'far', 'Casas lejanas': 'fill', 'Mar': 'sea', 'Postes': 'cables', 'Faroles': 'cables', 'Cables': 'cables', 'Árboles': 'trees' };

export async function exportGLB(app, opts = {}, log = () => {}) {
  const o = { ...EXPORT_DEFAULTS, ...opts };
  const temp = [], matCache = new Map(), stats = { meshes: 0, tris: 0, instances: 0, textures: new Set() };
  const conv = (m) => {
    if (!m) return null;
    if (matCache.has(m)) return matCache.get(m);
    let out;
    const map = m.map && !m.map.isVideoTexture && m.map.image ? m.map : null;
    if (map) stats.textures.add(map.uuid);
    if (m.isLineBasicMaterial) out = new THREE.LineBasicMaterial({ color: m.color });
    else if (m.isMeshBasicMaterial) out = new THREE.MeshBasicMaterial({ color: m.color, map, vertexColors: m.vertexColors, side: m.side, alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity });
    else out = new THREE.MeshStandardMaterial({ color: m.color || new THREE.Color(1, 1, 1), map, vertexColors: m.vertexColors, side: m.side, alphaTest: m.alphaTest, transparent: m.transparent, opacity: m.opacity, roughness: 0.95, metalness: 0, emissive: m.emissive && m.emissive.getHex() ? m.emissive : undefined });
    out.name = m.name || (map ? 'tex_' + (map.name || map.uuid.slice(0, 6)) : 'color');
    matCache.set(m, out); return out;
  };
  const bakeInstances = (im) => {
    const parts = [], g0 = im.geometry, M = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < im.count; i++) {
      im.getMatrixAt(i, M);
      const g = g0.clone(); g.applyMatrix4(M);
      if (im.instanceColor) {
        im.getColorAt(i, col);
        const n = g.attributes.position.count, arr = new Float32Array(n * 3);
        for (let k = 0; k < n; k++) { arr[k * 3] = col.r; arr[k * 3 + 1] = col.g; arr[k * 3 + 2] = col.b; }
        g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
      }
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      parts.push(g.index ? g.toNonIndexed() : g);
    }
    const merged = parts.length ? mergeGeometries(parts, false) : null;
    parts.forEach(p => p.dispose());
    if (!merged) return null;
    temp.push(merged);
    const mat = conv(im.material); if (im.instanceColor) { mat.vertexColors = true; }
    return new THREE.Mesh(merged, mat);
  };
  // copia exportable de un objeto (recursiva)
  const clone = (src) => {
    if (src.userData.editorOnly || src.userData.skybox) return null;
    const cat = FAR_NAMES[src.name]; if (cat && !o[cat]) return null;
    if (src.name === 'Lejos' && !o.far && !o.fill) return null;
    let dst = null;
    if (src.isLOD) { dst = new THREE.Group(); const top = src.levels[0]?.object; const c = top && clone(top); if (c) { c.visible = true; dst.add(c); } }
    else if (src.isInstancedMesh) {
      stats.instances += src.count;
      if (o.instances === 'expandir') dst = bakeInstances(src);
      else { dst = new THREE.InstancedMesh(src.geometry, conv(src.material), src.count); dst.instanceMatrix.copy(src.instanceMatrix); if (src.instanceColor) dst.instanceColor = src.instanceColor.clone(); }
    }
    else if (src.isSkinnedMesh) {   // personajes con huesos: se exportan en su pose de reposo
      const g = src.geometry.clone(); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); temp.push(g);
      dst = new THREE.Mesh(g, Array.isArray(src.material) ? src.material.map(conv) : conv(src.material));
    }
    else if (src.isMesh) { dst = new THREE.Mesh(src.geometry, Array.isArray(src.material) ? src.material.map(conv) : conv(src.material)); }
    else if (src.isLineSegments) dst = new THREE.LineSegments(src.geometry, conv(src.material));
    else if (src.isLine) dst = new THREE.Line(src.geometry, conv(src.material));
    else if (src.isPoints || src.isSprite || src.isLight || src.isCamera) return null;
    else dst = new THREE.Group();
    if (!dst) return null;
    if (dst.isMesh && dst.geometry) { stats.meshes++; const g = dst.geometry; stats.tris += (g.index ? g.index.count : g.attributes.position.count) / 3 * (dst.isInstancedMesh ? dst.count : 1); }
    if (!dst.isMesh || !(src.isInstancedMesh && o.instances === 'expandir')) { dst.position.copy(src.position); dst.quaternion.copy(src.quaternion); dst.scale.copy(src.scale); }
    dst.name = src.name || '';
    if (!src.isLOD && !src.isMesh && !src.isLine) for (const ch of src.children) { const c = clone(ch); if (c) dst.add(c); }
    return dst;
  };
  const root = new THREE.Group(); root.name = app.projectName || 'Escena';
  const ents = [...app.objects.values()].filter(g => {
    const d = g.userData.entity; if (!d || d.visible === false) return false;
    if (o.scope === 'seleccion') return d.id === app.selected;
    if (o.scope === 'mapa') return d.type === 'mapa' || d.type === 'terreno';
    if (o.scope === 'arquitectura') return ['malla', 'terreno', 'modelo', 'quad'].includes(d.type) || (d.type !== 'mapa' && !SKIP_TYPES.includes(d.type) && !['enemigo', 'objeto', 'pickup', 'luz'].includes(d.type));
    if (!o.logic && SKIP_TYPES.includes(d.type)) return false;
    return true;
  });
  if (!ents.length) throw new Error(o.scope === 'seleccion' ? 'No hay nada seleccionado' : 'No hay objetos para exportar');
  for (const g of ents) {
    const d = g.userData.entity;
    if (d.type === 'luz') {   // luces como KHR_lights_punctual
      const L = new THREE.PointLight(d.color || 0xffffff, d.light?.intensity ?? 1, d.light?.distance ?? 0); L.name = d.name; L.position.copy(g.position); root.add(L); continue;
    }
    const c = clone(g); if (!c) continue;
    c.name = d.name; c.userData = { tipo: d.type, id: d.id, ...(d.geo ? { lat: d.geo.lat, lon: d.geo.lon } : {}) };
    root.add(c);
    log(`· ${d.name}`);
  }
  const ref = mapRef(app);
  root.userData = { generador: 'Nextco Engine', proyecto: app.projectName, unidades: 'metros', ...(ref ? { lat: ref.center.lat, lon: ref.center.lon, origen: 'el origen (0,0,0) corresponde a lat/lon del mapa' } : {}) };
  log(`Convirtiendo ${stats.meshes} mallas · ${Math.round(stats.tris / 1000)}k triángulos · ${stats.textures.size} texturas…`);
  const buf = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: false, maxTextureSize: o.maxTex });
  const blob = new Blob([buf], { type: 'model/gltf-binary' });
  // limpiar materiales y geometrías temporales (las originales se comparten, no se tocan)
  for (const m of matCache.values()) m.dispose();
  for (const g of temp) g.dispose();
  return { blob, stats: { meshes: stats.meshes, tris: Math.round(stats.tris), textures: stats.textures.size, instances: stats.instances, bytes: blob.size } };
}

// entregar el archivo: compartir (Android) o descargar, según lo que permita el navegador
export async function deliverFile(blob, name) {
  // nunca un <a download> con blob: en el navegador de Acode cierra la app (ver core/deliver.js)
  const { deliver } = await import('../core/deliver.js');
  const r = await deliver(blob, name);
  return r === 'cerrado' ? 'cancelado' : r;
}
