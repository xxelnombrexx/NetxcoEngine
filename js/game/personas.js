// Personas low-poly con colores por vértice: los peatones de la ciudad viva y los NPC.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { r32Material } from '../map/retro32.js';

const pick = (a) => a[Math.random() * a.length | 0];
const SKIN = ['#efcfae', '#d9a77c', '#a8714a', '#6e4630', '#f3dcc4'];
const SHIRT = ['#c8332b', '#2f6fb5', '#e8e2d0', '#4d8f5a', '#e0a22a', '#8a3f8f', '#2b2b2b', '#d96a2b', '#5fa7c7', '#f2efe6'];
const PANTS = ['#26314a', '#3a3a3a', '#5b4a3a', '#1f2a44', '#6b6b6b'];
const HAIR = ['#1a1410', '#3b2a1c', '#7a5a3a', '#d9c39a', '#2a2a2a'];
let PED_MAT = null;
function colorBox(w, h, d, x, y, z, color) {
  const g = new THREE.BoxGeometry(w, h, d).toNonIndexed(); g.translate(x, y, z); g.deleteAttribute('uv');
  const c = new THREE.Color(color), n = g.attributes.position.count, col = new Float32Array(n * 3), nor = g.attributes.normal;
  for (let i = 0; i < n; i++) { const k = nor.getY(i) > 0.5 ? 1.1 : nor.getY(i) < -0.5 ? 0.6 : Math.abs(nor.getX(i)) > 0.5 ? 0.85 : 1; col[i * 3] = Math.min(1, c.r * k); col[i * 3 + 1] = Math.min(1, c.g * k); col[i * 3 + 2] = Math.min(1, c.b * k); }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g;
}
/** una persona (frente hacia -Z, origen en los pies). Sin colores, salen al azar */
export function buildPersona(o = null) {
  PED_MAT ||= r32Material(new THREE.MeshLambertMaterial({ vertexColors: true }), { affine: false });
  PED_MAT.userData.sharedMat = true;   // lo comparten todas: no se libera al borrar una
  const skin = o ? o.piel : pick(SKIN), shirt = o ? o.ropa : pick(SHIRT), pants = o ? o.pantalon : pick(PANTS), hair = o ? o.pelo : pick(HAIR);
  const alza = !!o?.brazos;   // brazos aparte, estirados hacia adelante
  const body = mergeGeometries([
    colorBox(0.46, 0.6, 0.26, 0, 1.12, 0, shirt),
    ...(alza ? [] : [colorBox(0.13, 0.56, 0.15, -0.3, 1.12, 0, shirt), colorBox(0.13, 0.56, 0.15, 0.3, 1.12, 0, shirt), colorBox(0.11, 0.12, 0.12, -0.3, 0.8, 0, skin), colorBox(0.11, 0.12, 0.12, 0.3, 0.8, 0, skin)]),
    colorBox(0.26, 0.28, 0.26, 0, 1.58, 0, skin), colorBox(0.28, 0.09, 0.28, 0, 1.74, 0.01, hair), colorBox(0.4, 0.12, 0.24, 0, 0.86, 0, pants),
  ]);
  const leg = colorBox(0.17, 0.8, 0.19, 0, -0.4, 0, pants);
  const g = new THREE.Group(), b = new THREE.Mesh(body, PED_MAT), l1 = new THREE.Mesh(leg, PED_MAT), l2 = new THREE.Mesh(leg, PED_MAT);
  l1.position.set(-0.11, 0.82, 0); l2.position.set(0.11, 0.82, 0);
  g.add(b, l1, l2); g.userData.legs = [l1, l2];
  if (alza) {
    const br = mergeGeometries([colorBox(0.13, 0.5, 0.15, 0, -0.2, 0, shirt), colorBox(0.11, 0.2, 0.12, 0, -0.55, 0, skin)]);
    g.userData.brazos = [-0.3, 0.3].map((x, i) => { const m = new THREE.Mesh(br, PED_MAT); m.position.set(x, 1.36, 0); m.rotation.x = i ? 1.25 : 1.05; g.add(m); return m; });
  }
  return g;
}
/** mueve las piernas y el cuerpo según la velocidad. Devuelve la fase nueva */
export function andarPersona(g, fase, vel, dt) {
  const L = g.userData.legs; fase += dt * vel * 5.2;
  const sw = Math.sin(fase) * Math.min(0.75, vel * 0.32); L[0].rotation.x = sw; L[1].rotation.x = -sw;
  g.children[0].position.y = Math.abs(Math.cos(fase)) * 0.04 * vel;
  return fase;
}
/** deja a una persona de pie (0) o tendida de espaldas (1) */
export function tumbar(g, k) { const p = g.children.find(o => o.userData.legs); if (!p) return; p.rotation.x = k * k * Math.PI / 2; p.position.y = k * 0.14; }
