// Render por imagen (v3.13): fotografía un objeto o la escena a un PNG, por pasadas.
//
// Pensado para el flujo de los carteles: un árbol de miles de caras se fotografía
// solo, con cámara ortográfica y fondo transparente; se sacan su color y su mapa
// normal (con un MatCap de normales) y se reemplaza por un plano con esas imágenes.
//
// Reglas de celular que sigue (REGLAS-MOVIL.md):
//  · El render se hace por MOSAICOS de tamaño según el nivel del aparato (alto 2048,
//    medio 1024, bajo 512, seguro 256): nunca se pide un render target gigante.
//  · Render targets de 8 bits (nada de media precisión) y un solo render target
//    reutilizado para todos los mosaicos; se destruye al terminar.
//  · Una lectura de la GPU por mosaico y pasada, con pausa entre mosaicos.
//  · Todo cambio de estado (materiales, fondo, niebla, exposición) se pone y se
//    repone en cada mosaico dentro de try/finally: el editor nunca ve la escena a
//    medio cambiar, aunque dibuje entre dos mosaicos.
//  · El aislamiento usa una capa de la cámara (no se esconde nada ni se cambia la
//    "forma" de la escena), y las luces de estudio solo existen en esa capa: el
//    editor no las cuenta y no se recompila ningún sombreador suyo.
//  · Si algo se recorta (muestras, resolución) se avisa en `avisos`.
import * as THREE from 'three';
import { guardarPoses, restaurarPoses, aplicarEscena, duracionEscena } from './animation.js';
import { crearVideo } from './webm.js';
import { writeZip } from './zip.js';
import { abrirDoc, componer } from './lienzo.js';

const CAPA = 30;   // capa de cámara reservada para el render
const nada = () => {};
const pausa = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

export const RENDER_DEFAULTS = {
  objetivo: 'seleccion',      // seleccion | escena | vista
  aislar: true,               // solo el objetivo (el resto de la escena no sale)
  lente: 'orto',              // persp | orto | pano
  focal: 50,                  // mm (sensor de 24 mm de alto)
  auto: true,                 // encuadre automático
  margen: 4,                  // % alrededor del objeto
  escalaOrto: 6,              // m del lado mayor (si no es automático)
  distancia: 10,              // m (perspectiva sin encuadre automático)
  shiftX: 0, shiftY: 0,       // desplazamiento del cuadro (fracción del lado mayor)
  clipIni: 0.1, clipFin: 1000,
  dir: 'frente',              // frente | atras | izquierda | derecha | arriba | abajo | iso | vista
  giro: 0, elev: 0,           // grados extra alrededor del objeto
  resX: 1024, resY: 1024, pct: 100,
  proporcion: 'objeto',       // objeto | libre | 1:1 | 16:9 | 9:16 | 2:1
  muestras: 4,                // 1, 4, 9 o 16 (supermuestreo)
  exposicion: 1,
  fondo: 'transparente',      // transparente | mundo | color
  fondoColor: '#3a3a3a',
  niebla: false,
  luz: 'escena',              // escena | estudio | matcap | plana
  matcap: 'arcilla', rotEstudio: 0,
  color: 'material',          // material | textura | aleatorio | personalizado | vertices
  colorFijo: '#d0d0d0',
  carasTraseras: false,       // ocultar las caras de atrás
  especular: true,
  contorno: false, contornoColor: '#ff8a00', contornoAncho: 2,
  cavidad: false, cavidadFuerza: 1,
  pasadas: { color: true, albedo: false, normal: true, alfa: false, profundidad: false },
  normalDX: false,            // mapa normal con el verde invertido
  vistas: 8,                  // vistas del giro (hoja de sprites)
  anim: { desde: 0, hasta: 47, fps: 24, paso: 1, formato: 'webm', camFija: true },   // animación (fotogramas)
  lienzo: '',                 // id de un lienzo 2D que va encima (títulos, marcos); '' = ninguno
  cartel: { tipo: 'vertical', metodo: 'recorte', corte: 0.5, normal: 0.36, dobleCara: true, sinLuz: false, reemplazar: 'no' },
};
export const PASADAS = { color: 'Color', albedo: 'Albedo', normal: 'Normal', alfa: 'Alfa', profundidad: 'Profundidad' };

// tamaño de mosaico y techo de píxeles por nivel del aparato
const MOSAICO = { alto: 2048, medio: 1024, bajo: 512, seguro: 256 };
const TECHO = { alto: 64e6, medio: 32e6, bajo: 16e6, seguro: 4e6 };       // píxeles supermuestreados por pasada
const LADO_MAX = { alto: 8192, medio: 4096, bajo: 4096, seguro: 2048 };

export function cfgCompleta(c = {}) {
  const d = structuredClone(RENDER_DEFAULTS);
  return { ...d, ...c, pasadas: { ...d.pasadas, ...(c.pasadas || {}) }, cartel: { ...d.cartel, ...(c.cartel || {}) }, anim: { ...d.anim, ...(c.anim || {}) } };
}

// ---------------------------------------------------------------- MatCaps
// Esferas pintadas en un lienzo: el color de cada punto de la esfera es la luz que
// recibe una cara que mira en esa dirección. "normal" pinta la dirección misma.
const MATCAPS = {
  arcilla: { nombre: 'Arcilla', c: ['#ffffff', '#e2e2e4', '#9a9a9e', '#4c4c52', '#2a2a2e'] },
  oscuro: { nombre: 'Oscuro', c: ['#9a9aa0', '#55555b', '#2c2c30', '#18181b', '#0c0c0e'] },
  cera: { nombre: 'Cera', c: ['#fff4e6', '#e9cfa8', '#b08a62', '#6b4c33', '#3a281c'] },
  rojo: { nombre: 'Rojo', c: ['#ffd0c8', '#ff5a44', '#c21d12', '#6d0b06', '#2c0402'] },
  jade: { nombre: 'Jade', c: ['#e8fff4', '#8fe0bb', '#3b9c76', '#1d5a43', '#0b281e'] },
  cromo: { nombre: 'Cromo', cromo: true },
  normal: { nombre: 'Normales', normal: true },
};
export const MATCAP_LISTA = Object.entries(MATCAPS).map(([k, v]) => ({ id: k, nombre: v.nombre }));
const _mc = new Map();
function matcapCanvas(id) {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), M = MATCAPS[id] || MATCAPS.arcilla;
  if (M.normal) {
    const img = x.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const nx = ((i + 0.5) / S - 0.5) / 0.5, ny = -(((j + 0.5) / S - 0.5) / 0.5), r2 = nx * nx + ny * ny, o = (j * S + i) * 4;
      const k = r2 > 1 ? 1 / Math.sqrt(r2) : 1, nz = r2 > 1 ? 0 : Math.sqrt(1 - r2);
      img.data[o] = Math.round((nx * k * 0.5 + 0.5) * 255); img.data[o + 1] = Math.round((ny * k * 0.5 + 0.5) * 255); img.data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255); img.data[o + 3] = 255;
    }
    x.putImageData(img, 0, 0); return c;
  }
  x.fillStyle = '#111'; x.fillRect(0, 0, S, S);
  if (M.cromo) {
    let g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, '#f4f8ff'); g.addColorStop(0.45, '#8a96a8'); g.addColorStop(0.52, '#2d2a26'); g.addColorStop(0.7, '#b9a98e'); g.addColorStop(1, '#3a3630');
    x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, 7); x.fill();
    g = x.createRadialGradient(S * 0.35, S * 0.3, 1, S * 0.35, S * 0.3, S * 0.18); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S); return c;
  }
  const g = x.createRadialGradient(S * 0.38, S * 0.32, S * 0.02, S * 0.5, S * 0.5, S * 0.5);
  [0, 0.18, 0.55, 0.86, 1].forEach((p, i) => g.addColorStop(p, M.c[i]));
  x.fillStyle = g; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, 7); x.fill();
  return c;
}
export function matcapURL(id) { return matcapCanvas(id).toDataURL(); }
function matcapTex(id) {
  if (!_mc.has(id)) { const t = new THREE.CanvasTexture(matcapCanvas(id)); t.colorSpace = MATCAPS[id]?.normal ? THREE.NoColorSpace : THREE.SRGBColorSpace; _mc.set(id, t); }
  return _mc.get(id);
}

// ---------------------------------------------------------------- materiales de cada pasada
const real = (o) => o.userData.origMat || o.material;   // el material de verdad (la vista Sólido pone uno de arcilla encima)
const tieneAlfa = (m) => !!m && (m.alphaTest > 0 || m.transparent || m.alphaHash);
/** el mapa de color solo aporta su alfa (para recortar hojas sin teñir el resultado) */
function soloAlfa(mat, extra = '') {
  mat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\n\tdiffuseColor.a *= texture2D( map, vMapUv ).a;\n#endif');
    if (extra === 'normal') sh.fragmentShader = sh.fragmentShader.replace('vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;', 'vec3 outgoingLight = normalize( normal ) * 0.5 + 0.5;');
    if (extra === 'prof') {   // distancia lineal a la cámara entre el recorte de inicio y el de fin (vale igual en ortográfica)
      sh.uniforms.nxCerca = mat.userData.cerca; sh.uniforms.nxLejos = mat.userData.lejos;
      sh.fragmentShader = 'uniform float nxCerca;\nuniform float nxLejos;\n' + sh.fragmentShader.replace('vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;', 'float nxZ = clamp( ( vViewPosition.z - nxCerca ) / max( 1e-6, nxLejos - nxCerca ), 0.0, 1.0 );\n\tvec3 outgoingLight = vec3( 1.0 - nxZ );');
    }
  };
  mat.customProgramCacheKey = () => 'nx-render-alfa-' + extra;
  return mat;
}
function hashColor(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return new THREE.Color().setHSL(((h >>> 0) % 360) / 360, 0.55, 0.6); }

class Materiales {
  constructor(cfg) { this.cfg = cfg; this.cache = new Map(); this.cerca = { value: 0.1 }; this.lejos = { value: 100 }; }
  /** material de la pasada para una malla (null = dejar el suyo) */
  para(pasada, o) {
    const cfg = this.cfg, src = real(o);
    const one = (m) => this.uno(pasada, m, o);
    if (pasada === 'color' && cfg.luz === 'escena' && !cfg.carasTraseras) return src;
    return Array.isArray(src) ? src.map(one) : one(src);
  }
  uno(pasada, m, o) {
    const cfg = this.cfg;
    const ent = o.userData.entId || '';
    const k = [pasada, m?.uuid, cfg.luz, cfg.color, cfg.matcap, cfg.especular, cfg.carasTraseras, cfg.color === 'aleatorio' ? ent : '', cfg.colorFijo].join('|');
    if (this.cache.has(k)) return this.cache.get(k);
    const lado = cfg.carasTraseras ? THREE.FrontSide : (m?.side ?? THREE.FrontSide);
    const corte = m?.alphaTest > 0 ? m.alphaTest : (tieneAlfa(m) && m?.map ? 0.5 : 0);
    const comun = { side: lado, alphaTest: corte, transparent: !!m?.transparent && !m?.alphaTest, opacity: m?.opacity ?? 1, vertexColors: !!m?.vertexColors && cfg.color === 'vertices' };
    let r;
    if (pasada === 'normal') {
      r = soloAlfa(new THREE.MeshMatcapMaterial({ ...comun, map: m?.map || null, normalMap: m?.normalMap || null, vertexColors: false }), 'normal');
      if (m?.normalScale) r.normalScale.copy(m.normalScale);
      r.toneMapped = false;
    } else if (pasada === 'profundidad') {
      r = new THREE.MeshMatcapMaterial({ ...comun, map: m?.map || null, vertexColors: false });
      r.userData.cerca = this.cerca; r.userData.lejos = this.lejos;
      soloAlfa(r, 'prof'); r.toneMapped = false;
    } else if (pasada === 'albedo') {
      r = new THREE.MeshBasicMaterial({ ...comun, color: m?.color ? m.color.clone() : 0xcccccc, map: m?.map || null, vertexColors: !!m?.vertexColors });
      r.toneMapped = false;
    } else if (pasada === 'color' && cfg.luz === 'plana') {
      r = new THREE.MeshBasicMaterial({ ...comun, color: this.color(m, o), map: this.mapa(m), vertexColors: !!m?.vertexColors && cfg.color !== 'personalizado' });
      if (!this.usaTextura() && m?.map && tieneAlfa(m)) { r.map = m.map; soloAlfa(r); }
    } else if (cfg.luz === 'matcap') {
      r = new THREE.MeshMatcapMaterial({ ...comun, matcap: matcapTex(cfg.matcap), color: cfg.matcap === 'normal' ? 0xffffff : this.color(m, o), map: this.mapa(m), normalMap: m?.normalMap || null });
      if (cfg.matcap === 'normal') { r.toneMapped = false; if (m?.map && tieneAlfa(m)) { r.map = m.map; soloAlfa(r); } }
      else if (!this.usaTextura() && m?.map && tieneAlfa(m)) { r.map = m.map; soloAlfa(r); }
    } else if (cfg.luz === 'estudio') {
      const P = { ...comun, color: this.color(m, o), map: this.mapa(m), normalMap: m?.normalMap || null };
      r = cfg.especular ? new THREE.MeshPhongMaterial({ ...P, shininess: 40, specular: 0x333333 }) : new THREE.MeshLambertMaterial(P);
      if (!this.usaTextura() && m?.map && tieneAlfa(m)) { r.map = m.map; soloAlfa(r); }
    } else {   // escena + ocultar caras traseras: el suyo, copiado, con otro lado
      r = m.clone(); r.side = THREE.FrontSide;
    }
    r.userData.nxRender = true;
    this.cache.set(k, r);
    return r;
  }
  usaTextura() { return this.cfg.color === 'textura' || (this.cfg.color === 'material' && this.cfg.luz === 'plana'); }
  mapa(m) { return this.usaTextura() ? (m?.map || null) : null; }
  color(m, o) {
    const c = this.cfg.color;
    if (c === 'personalizado') return new THREE.Color(this.cfg.colorFijo);
    if (c === 'aleatorio') return hashColor(o.userData.entId || o.uuid);
    if (c === 'vertices') return new THREE.Color(1, 1, 1);
    return m?.color ? m.color.clone() : new THREE.Color(0.8, 0.8, 0.8);
  }
  dispose() { for (const m of this.cache.values()) m.dispose(); this.cache.clear(); }
}

// ---------------------------------------------------------------- qué se fotografía
function objetivos(app, cfg) {
  if (cfg.objetivo === 'seleccion') {
    const g = app.objects.get(app.selected);
    if (!g) throw new Error('Elige un objeto para renderizar (o cambia "Qué" a Escena completa)');
    return [g];
  }
  return [...app.objects.values()].filter(g => g.visible && !g.userData.entity?.editorHidden);
}
function mallasDe(grupos) {
  const out = [];
  for (const g of grupos) g.traverse(o => {
    if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || o.userData.editorOnly || o.userData.pickMesh || o.userData.pickOnly) return;
    let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
    if (!vis) return;
    if (o.material && (Array.isArray(o.material) ? false : o.material.visible === false) && !o.userData.origMat) return;
    o.userData.entId = g.userData.entity?.id || '';
    out.push(o);
  });
  return out;
}
const _v = new THREE.Vector3();
/** puntos que de verdad se dibujan (vértices usados por los triángulos), en el mundo.
 *  La caja de la geometría no sirve: una malla editada puede guardar vértices sueltos
 *  lejos, que no se ven pero inflaban el cuadro. Mallas enormes se muestrean. */
function puntos(mallas) {
  const P = [];
  for (const o of mallas) {
    const g = o.geometry, pos = g?.attributes?.position; if (!pos) continue;
    if (o.isInstancedMesh || o.isSkinnedMesh) {   // instancias y esqueletos: caja (aproximada pero segura)
      o.computeBoundingBox?.(); const b = o.isInstancedMesh ? o.boundingBox : (g.boundingBox || (g.computeBoundingBox(), g.boundingBox));
      if (b) for (let i = 0; i < 8; i++) P.push(new THREE.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).applyMatrix4(o.matrixWorld));
      continue;
    }
    const idx = g.index, n = idx ? idx.count : pos.count, paso = Math.max(1, Math.floor(n / 60000));
    const ini = g.drawRange?.start || 0, fin = Math.min(n, ini + (isFinite(g.drawRange?.count) ? g.drawRange.count : n));
    for (let i = ini; i < fin; i += paso) { const v = idx ? idx.getX(i) : i; P.push(new THREE.Vector3(pos.getX(v), pos.getY(v), pos.getZ(v)).applyMatrix4(o.matrixWorld)); }
  }
  return P;
}
const DIRS = {
  frente: [0, 0, -1], atras: [0, 0, 1], izquierda: [1, 0, 0], derecha: [-1, 0, 0],
  arriba: [0, -1, 0], abajo: [0, 1, 0], iso: [-1, -0.82, -1],
};
/** dirección en que mira la cámara (desde la cámara hacia el objeto) */
export function direccion(app, cfg, giroExtra = 0) {
  const d = cfg.dir === 'vista' ? app.engine.camera.getWorldDirection(new THREE.Vector3()) : new THREE.Vector3(...(DIRS[cfg.dir] || DIRS.frente)).normalize();
  const giro = THREE.MathUtils.degToRad((+cfg.giro || 0) + giroExtra), elev = THREE.MathUtils.degToRad(+cfg.elev || 0);
  if (elev) { const der = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)); if (der.lengthSq() > 1e-6) d.applyAxisAngle(der.normalize(), -elev); }
  if (giro) d.applyAxisAngle(new THREE.Vector3(0, 1, 0), giro);
  return d.normalize();
}
function base(dir) {
  const up0 = Math.abs(dir.y) > 0.98 ? new THREE.Vector3(0, 0, dir.y > 0 ? 1 : -1) : new THREE.Vector3(0, 1, 0);
  const der = new THREE.Vector3().crossVectors(dir, up0).normalize(), up = new THREE.Vector3().crossVectors(der, dir).normalize();
  return { der, up };
}

/** Calcula la cámara y el cuadro sin dibujar nada (también sirve para el marco en la vista 3D). */
export function encuadre(app, cfg, giroExtra = 0, extra = null) {
  const avisos = [];
  const nivel = app.engine.nivel || 'medio';
  let W = Math.max(8, Math.round(+cfg.resX * (+cfg.pct || 100) / 100)), H = Math.max(8, Math.round(+cfg.resY * (+cfg.pct || 100) / 100));
  if (cfg.lente === 'pano') { H = Math.max(8, Math.round(Math.max(W / 2, H))); W = H * 2; }
  const vista = cfg.objetivo === 'vista';
  const grupos = vista || cfg.lente === 'pano' ? [...app.objects.values()].filter(g => g.visible) : objetivos(app, cfg);
  const mallas = mallasDe(grupos);
  const P = puntos(mallas);
  if (extra?.length) P.push(...extra);   // puntos de otras poses (animación con cámara fija)
  let cam, dir, centro = new THREE.Vector3(), rect, tam = null;

  if (vista && cfg.lente !== 'pano') {   // la vista del editor tal cual
    const ec = app.engine.camera;
    const asp = ec.aspect || (W / H);
    if (cfg.proporcion !== 'libre') { H = Math.round(W / asp); }
    cam = ec.clone(); cam.aspect = W / H; cam.updateProjectionMatrix();
    const t = cam.near * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2), r = t * cam.aspect;
    rect = { l: -r, r, t, b: -t, near: cam.near, far: cam.far };
    dir = cam.getWorldDirection(new THREE.Vector3());
  } else if (cfg.lente === 'pano') {
    const pos = vista ? app.engine.camera.position.clone() : (P.length ? new THREE.Box3().setFromPoints(P).getCenter(new THREE.Vector3()) : new THREE.Vector3());
    cam = new THREE.PerspectiveCamera(90, 1, Math.max(0.01, +cfg.clipIni || 0.1), Math.max(10, +cfg.clipFin || 1000));
    cam.position.copy(pos); centro.copy(pos);
    rect = null; dir = new THREE.Vector3(0, 0, -1);
  } else {
    if (!P.length) throw new Error('El objeto no tiene nada visible que fotografiar');
    dir = direccion(app, cfg, giroExtra);
    const { der, up } = base(dir);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity, w0 = Infinity, w1 = -Infinity;
    for (const p of P) { const u = p.dot(der), v = p.dot(up), w = p.dot(dir); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); w0 = Math.min(w0, w); w1 = Math.max(w1, w); }
    const m = 1 + Math.max(0, +cfg.margen || 0) / 100;
    let hw = Math.max(1e-3, (u1 - u0) / 2 * m), hh = Math.max(1e-3, (v1 - v0) / 2 * m);
    const hd = Math.max(1e-3, (w1 - w0) / 2);
    centro.copy(der).multiplyScalar((u0 + u1) / 2).addScaledVector(up, (v0 + v1) / 2).addScaledVector(dir, (w0 + w1) / 2);
    // proporción de la imagen
    const largo = Math.max(W, H);
    if (cfg.proporcion === 'objeto' && cfg.auto) { if (hw >= hh) { W = largo; H = Math.max(8, Math.round(largo * hh / hw)); } else { H = largo; W = Math.max(8, Math.round(largo * hw / hh)); } }
    else if (cfg.proporcion !== 'libre' && cfg.proporcion !== 'objeto') { const [a, b] = cfg.proporcion.split(':').map(Number); if (a >= b) H = Math.round(W * b / a); else W = Math.round(H * a / b); }
    const asp = W / H;
    if (cfg.lente === 'orto') {
      if (!cfg.auto) { const s = Math.max(0.01, +cfg.escalaOrto || 6) / 2; if (asp >= 1) { hw = s; hh = s / asp; } else { hh = s; hw = s * asp; } }
      else if (hw / hh > asp) hh = hw / asp; else hw = hh * asp;
      const lado = Math.max(hw, hh) * 2;
      const B = hd + Math.max(5, lado * 50);   // lejos: el MatCap ve una dirección casi constante
      cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 0.01, 10);
      cam.position.copy(centro).addScaledVector(dir, -B);
      const pad = Math.max(0.01, hd * 0.05);
      // la cámara está lejos a propósito: el recorte se ajusta siempre a la profundidad del objeto
      const near = Math.max(0.001, B - hd - pad), far = B + hd + pad;
      const sx = (+cfg.shiftX || 0) * lado, sy = (+cfg.shiftY || 0) * lado;
      rect = { l: -hw + sx, r: hw + sx, t: hh + sy, b: -hh + sy, near, far, orto: true };
      tam = { w: hw * 2, h: hh * 2, centro: centro.clone(), der: der.clone(), up: up.clone(), dir: dir.clone() };
    } else {
      const fov = 2 * Math.atan(12 / Math.max(1, +cfg.focal || 50));
      const R = Math.max(1e-3, Math.hypot(hw, hh, hd));
      const fh = 2 * Math.atan(Math.tan(fov / 2) * asp);
      const d = cfg.auto ? R / Math.sin(Math.min(fov, fh) / 2) : Math.max(0.1, +cfg.distancia || 10);
      cam = new THREE.PerspectiveCamera(THREE.MathUtils.radToDeg(fov), asp, 0.01, 10);
      cam.position.copy(centro).addScaledVector(dir, -d);
      const near = cfg.auto ? Math.max(0.01, d - R * 1.2) : Math.max(0.001, +cfg.clipIni || 0.1);
      const far = cfg.auto ? d + R * 1.2 : Math.max(near + 0.01, +cfg.clipFin || 1000);
      const t = near * Math.tan(fov / 2), r = t * asp, lado = Math.max(r, t) * 2;
      const sx = (+cfg.shiftX || 0) * lado, sy = (+cfg.shiftY || 0) * lado;
      rect = { l: -r + sx, r: r + sx, t: t + sy, b: -t + sy, near, far };
      const k = d / near;   // tamaño del cuadro a la distancia del objeto
      tam = { w: (rect.r - rect.l) * k, h: (rect.t - rect.b) * k, centro: centro.clone(), der: der.clone(), up: up.clone(), dir: dir.clone() };
    }
    cam.up.copy(up); cam.lookAt(centro);
  }
  const lmax = LADO_MAX[nivel] || 4096;
  if (W > lmax || H > lmax) { const k = lmax / Math.max(W, H); W = Math.round(W * k); H = Math.round(H * k); avisos.push(`Resolución bajada a ${W}×${H}: este aparato llega hasta ${lmax} px por lado`); }
  // muestras: supermuestreo s×s, con techo por nivel (y aviso si se recorta)
  let s = Math.max(1, Math.round(Math.sqrt(+cfg.muestras || 1)));
  const techo = TECHO[nivel] || 16e6, px = cfg.lente === 'pano' ? 6 * (H / 2) * (H / 2) : W * H;
  while (s > 1 && px * s * s > techo) s--;
  if (s * s < (+cfg.muestras || 1)) avisos.push(`Muestras bajadas a ${s * s}: con ${W}×${H} no caben más en la memoria de este aparato`);
  cam.updateMatrixWorld(true);
  return { W, H, s, cam, rect, dir, centro, mallas, grupos, tam, avisos, nivel };
}

// ---------------------------------------------------------------- render
/**
 * Renderiza y devuelve { imagenes: { color: {w,h,data}, … }, W, H, ms, avisos, cuadro }.
 * `opt.giro` añade grados alrededor del objeto (para el giro de N vistas).
 */
export async function renderizar(app, cfgIn, opt = {}) {
  const cfg = cfgCompleta(cfgIn);
  const avisar = opt.onProgress || nada;
  window.nxLog?.('render', `${cfg.lente} ${cfg.resX}×${cfg.resY} ${cfg.muestras} m`);
  const t0 = performance.now();
  const E = opt.E || encuadre(app, cfg, opt.giro || 0);   // opt.E: mismo cuadro para todos los fotogramas de una animación
  const { W, H, s, cam, rect, mallas } = E;
  const ren = app.engine.renderer, scene = app.engine.scene;
  let pasadas = Object.keys(PASADAS).filter(k => cfg.pasadas[k]);
  if (cfg.lente === 'pano') pasadas = pasadas.filter(k => k !== 'normal');
  if (!pasadas.length) pasadas = ['color'];
  const necesita = new Set(pasadas);
  if (cfg.cavidad && necesita.has('color')) necesita.add('normal');
  if (necesita.has('alfa') && !necesita.has('color')) necesita.add('albedo');
  const orden = ['color', 'albedo', 'normal', 'profundidad'].filter(k => necesita.has(k));

  const aislar = cfg.objetivo !== 'vista' && cfg.aislar && cfg.lente !== 'pano';
  // capa del render: los objetos que salen + las luces (o solo las de estudio)
  const conCapa = [];
  const marcar = (o) => { if (!o.layers.isEnabled(CAPA)) { o.layers.enable(CAPA); conCapa.push(o); } };
  const quienes = aislar ? E.grupos : [...app.objects.values()];
  for (const g of quienes) g.traverse(o => { if (!o.userData.editorOnly && !o.userData.pickMesh) marcar(o); });
  if (!aislar) {   // terreno y mapa del mundo (cuelgan de la raíz pero no son entidades)
    app.engine.root.traverse(o => { if (!o.userData.editorOnly && !o.userData.pickMesh && !o.userData.pickOnly) marcar(o); });
  }
  const luzEscena = cfg.luz === 'escena';
  if (luzEscena) scene.traverse(o => { if (o.isLight) marcar(o); });
  const sky = app.world?.skybox?.mesh;
  if (cfg.fondo === 'mundo' && sky) marcar(sky);
  // luces de estudio: solo viven en la capa del render
  const estudio = [];
  if (cfg.luz === 'estudio') {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x3c3c44, 1.1);
    const key = new THREE.DirectionalLight(0xffffff, 2.2), fill = new THREE.DirectionalLight(0xc8d4ff, 0.55);
    estudio.push(hemi, key, fill, key.target, fill.target);
    // llave arriba a la izquierda y un poco adelante; relleno abajo a la derecha (giran con "Rotación")
    const { der, up } = base(E.dir), rot = THREE.MathUtils.degToRad(+cfg.rotEstudio || 0), c = E.centro, R0 = 10;
    const desde = (x, y, z) => new THREE.Vector3().addScaledVector(der, x).addScaledVector(up, y).addScaledVector(E.dir, z).applyAxisAngle(up, rot).multiplyScalar(R0).add(c);
    key.position.copy(desde(-0.8, 1.1, -1)); key.target.position.copy(c);
    fill.position.copy(desde(1, -0.3, -0.6)); fill.target.position.copy(c);
    for (const l of estudio) { l.layers.set(CAPA); scene.add(l); l.updateMatrixWorld(true); }
  }
  const camR = cam.isOrthographicCamera ? new THREE.OrthographicCamera() : new THREE.PerspectiveCamera();
  camR.layers.set(CAPA);
  const mats = new Materiales(cfg);
  const imagenes = {};
  // un solo render target de 8 bits, reutilizado; el de color guarda sRGB
  const T = Math.max(64, Math.floor((MOSAICO[E.nivel] || 1024) / s) * s);
  // Para color y albedo el render target se hace pasar por "pantalla" (bandera XR de three):
  // así los materiales de la escena usan el MISMO sombreador que en el editor (mismo mapeo
  // de tonos y salida sRGB) y no se compila una variante nueva de cada uno. La memoria del
  // render target es RGBA8 lineal (se reserva antes de cambiar la bandera), así que el sRGB
  // lo escribe el sombreador una sola vez, igual que en la pantalla.
  const rt = new THREE.WebGLRenderTarget(T, T, { depthBuffer: true });
  ren.initRenderTarget(rt);
  const buf = new Uint8Array(T * T * 4);
  let caras = null;   // caras del cubo de la panorámica
  try {
    const caraDirs = cfg.lente === 'pano' ? [[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]] : [null];
    const F = cfg.lente === 'pano' ? Math.max(16, Math.round(H / 2)) : 0;
    let hechos = 0;
    const totalMos = orden.length * caraDirs.length * Math.ceil((cfg.lente === 'pano' ? F : W) * s / T) * Math.ceil((cfg.lente === 'pano' ? F : H) * s / T);
    for (const pasada of orden) {
      const lin = pasada === 'normal' || pasada === 'profundidad';
      rt.texture.colorSpace = lin ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      rt.isXRRenderTarget = !lin;
      const salidas = [];
      for (const cd of caraDirs) {
        let OW = W, OH = H, R = rect;
        const camCara = cam.clone();
        if (cd) {   // cara del cubo: 90°, mirando a un eje
          OW = OH = F;
          camCara.position.copy(cam.position); camCara.up.set(cd[3], cd[4], cd[5]);
          camCara.lookAt(cam.position.clone().add(new THREE.Vector3(cd[0], cd[1], cd[2])));
          const n = cam.near; R = { l: -n, r: n, t: n, b: -n, near: n, far: cam.far };
        }
        camCara.updateMatrixWorld(true);
        camR.position.copy(camCara.position); camR.quaternion.copy(camCara.quaternion); camR.updateMatrixWorld(true);
        const out = new Uint8ClampedArray(OW * OH * 4);
        const FW = OW * s, FH = OH * s;
        for (let ty = 0; ty < FH; ty += T) for (let tx = 0; tx < FW; tx += T) {
          const tw = Math.min(T, FW - tx), th = Math.min(T, FH - ty);
          // sub-cuadro de este mosaico
          const l = R.l + (R.r - R.l) * tx / FW, r = R.l + (R.r - R.l) * (tx + tw) / FW;
          const t = R.t - (R.t - R.b) * ty / FH, b = R.t - (R.t - R.b) * (ty + th) / FH;
          if (R.orto) camR.projectionMatrix.makeOrthographic(l, r, t, b, R.near, R.far);
          else camR.projectionMatrix.makePerspective(l, r, t, b, R.near, R.far);
          camR.projectionMatrixInverse.copy(camR.projectionMatrix).invert();
          camR.near = R.near; camR.far = R.far; mats.cerca.value = R.near; mats.lejos.value = R.far;
          dibujarMosaico(app, cfg, pasada, camR, rt, tw, th, mallas, mats, luzEscena);
          ren.readRenderTargetPixels(rt, 0, 0, tw, th, buf);
          reducir(buf, tw, th, s, out, OW, tx / s, ty / s);
          hechos++; avisar(hechos, totalMos, pasada);
          await pausa();
        }
        salidas.push(out);
      }
      if (cd0(caraDirs)) { caras = caras || {}; caras[pasada] = { F, salidas }; }
      else imagenes[pasada] = { w: W, h: H, data: salidas[0] };
    }
    if (caras) for (const [k, c] of Object.entries(caras)) imagenes[k] = { w: W, h: H, data: aEquirect(c.salidas, c.F, W, H) };
  } finally {
    rt.isXRRenderTarget = false; rt.texture.colorSpace = THREE.NoColorSpace;
    rt.dispose();
    for (const o of conCapa) o.layers.disable(CAPA);
    for (const l of estudio) { scene.remove(l); l.dispose?.(); }
    mats.dispose();
    app.engine.invalidate?.();
  }
  // --- la imagen se termina en la CPU
  for (const k of Object.keys(imagenes)) despremultiplicar(imagenes[k].data);
  if (imagenes.normal && cfg.normalDX) { const d = imagenes.normal.data; for (let i = 1; i < d.length; i += 4) d[i] = 255 - d[i]; }
  if (imagenes.normal) { const d = imagenes.normal.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] === 0) { d[i] = 128; d[i + 1] = 128; d[i + 2] = 255; } }
  if (imagenes.color && cfg.cavidad && imagenes.normal) cavidad(imagenes.color, imagenes.normal, +cfg.cavidadFuerza || 1);
  if (imagenes.color && cfg.contorno) contorno(imagenes.color, cfg.contornoColor, Math.max(1, Math.min(8, +cfg.contornoAncho || 2)));
  const avisosL = [];
  if (imagenes.color && cfg.lienzo) {   // lienzo 2D encima (opt.lienzoDoc: ya abierto, para no leerlo en cada fotograma)
    const doc = opt.lienzoDoc !== undefined ? opt.lienzoDoc : await abrirDoc(cfg.lienzo).catch(() => null);
    if (doc) lienzoEncima(imagenes.color, doc, opt.t ?? null); else avisosL.push('No se encontró el lienzo que va encima (¿lo borraste?)');
  }
  if (necesita.has('alfa')) {
    const fuente = imagenes.color || imagenes.albedo, a = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < a.length; i += 4) { const v = fuente.data[i + 3]; a[i] = a[i + 1] = a[i + 2] = v; a[i + 3] = 255; }
    imagenes.alfa = { w: W, h: H, data: a };
  }
  if (imagenes.profundidad) {   // 1 = cerca (blanco), 0 = lejos; fuera del objeto, negro
    const d = imagenes.profundidad.data;
    for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; const v = a ? d[i] : 0; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
  }
  for (const k of Object.keys(imagenes)) if (!pasadas.includes(k)) delete imagenes[k];
  const ms = Math.round(performance.now() - t0);
  return { imagenes, W, H, s, ms, avisos: avisosL.length ? [...E.avisos, ...avisosL] : E.avisos, tam: E.tam, cfg, dir: E.dir, E };
}
const cd0 = (c) => c.length === 6;

/** dibuja un mosaico con todo el estado puesto y lo repone al tiro */
function dibujarMosaico(app, cfg, pasada, cam, rt, tw, th, mallas, mats, luzEscena) {
  const ren = app.engine.renderer, scene = app.engine.scene;
  const prevRT = ren.getRenderTarget(), prevCol = ren.getClearColor(new THREE.Color()), prevA = ren.getClearAlpha();
  const prevExp = ren.toneMappingExposure, prevBg = scene.background, prevAuto = ren.autoClear;
  const fog = scene.fog, prevDens = fog?.density, prevNear = fog?.near, prevFar = fog?.far;
  const cambiados = [];
  try {
    for (const o of mallas) {
      if (!o.material || !o.isMesh) continue;
      const m = mats.para(pasada, o);
      if (m && m !== o.material) { cambiados.push([o, o.material]); o.material = m; }
    }
    const datos = pasada === 'normal' || pasada === 'profundidad' || pasada === 'albedo';
    if (datos || cfg.fondo !== 'mundo') scene.background = null;
    if (fog && (datos || !cfg.niebla)) { if ('density' in fog) fog.density = 0; else { fog.near = 1e9; fog.far = 2e9; } }
    ren.toneMappingExposure = +cfg.exposicion || 1;
    if (cfg.fondo === 'color' && !datos) ren.setClearColor(cfg.fondoColor, 1);
    else if (pasada === 'normal') ren.setClearColor(new THREE.Color(0.5, 0.5, 1), 0);
    else ren.setClearColor(0x000000, 0);
    rt.viewport.set(0, 0, tw, th); rt.scissor.set(0, 0, tw, th); rt.scissorTest = true;
    ren.setRenderTarget(rt);
    ren.autoClear = false;
    ren.clear(true, true, true);
    ren.render(scene, cam);
  } finally {
    for (const [o, m] of cambiados) o.material = m;
    ren.setRenderTarget(prevRT);
    ren.setClearColor(prevCol, prevA);
    ren.toneMappingExposure = prevExp; ren.autoClear = prevAuto;
    scene.background = prevBg;
    if (fog) { if ('density' in fog) fog.density = prevDens; else { fog.near = prevNear; fog.far = prevFar; } }
  }
}

/** promedia s×s píxeles del mosaico (de abajo hacia arriba) a la imagen de salida (de arriba hacia abajo) */
function reducir(src, tw, th, s, out, OW, ox, oy) {
  const ow = tw / s, oh = th / s, n = s * s;
  for (let j = 0; j < oh; j++) for (let i = 0; i < ow; i++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let dy = 0; dy < s; dy++) {
      const fila = (th - 1 - (j * s + dy)) * tw;
      for (let dx = 0; dx < s; dx++) { const p = (fila + i * s + dx) * 4; r += src[p]; g += src[p + 1]; b += src[p + 2]; a += src[p + 3]; }
    }
    const o = ((oy + j) * OW + ox + i) * 4;
    out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = a / n;
  }
}
/** el render guarda el color multiplicado por su alfa; el PNG lo quiere sin multiplicar */
function despremultiplicar(d) {
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; if (a > 0 && a < 255) { const k = 255 / a; d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k); } }
}
/** cavidad de pantalla: oscurece los huecos y aclara los cantos según cuánto cambian las normales */
function cavidad(col, nor, fuerza) {
  const { w, h } = col, c = col.data, n = nor.data;
  const nx = (i) => n[i] / 127.5 - 1, ny = (i) => n[i + 1] / 127.5 - 1;
  const k = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = (y * w + x) * 4; if (!n[i + 3]) continue;
    const div = (nx(i + 4) - nx(i - 4)) - (ny(i - w * 4) - ny(i + w * 4)) * -1;
    k[y * w + x] = div;
  }
  for (let p = 0; p < w * h; p++) {
    const i = p * 4; if (!c[i + 3]) continue;
    const f = Math.max(0.35, Math.min(1.6, 1 + k[p] * 0.9 * fuerza));
    c[i] = Math.min(255, c[i] * f); c[i + 1] = Math.min(255, c[i + 1] * f); c[i + 2] = Math.min(255, c[i + 2] * f);
  }
}
/** contorno de la silueta (por el alfa), del ancho pedido */
function contorno(img, color, ancho) {
  const { w, h } = img, d = img.data, col = new THREE.Color(color);
  const R = Math.round(col.r * 255), G = Math.round(col.g * 255), B = Math.round(col.b * 255);
  const dentro = new Uint8Array(w * h); for (let p = 0; p < w * h; p++) dentro[p] = d[p * 4 + 3] > 127 ? 1 : 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; if (dentro[p]) continue;
    let cerca = false;
    for (let dy = -ancho; dy <= ancho && !cerca; dy++) { const yy = y + dy; if (yy < 0 || yy >= h) continue; for (let dx = -ancho; dx <= ancho; dx++) { const xx = x + dx; if (xx < 0 || xx >= w || dx * dx + dy * dy > ancho * ancho) continue; if (dentro[yy * w + xx]) { cerca = true; break; } } }
    if (cerca) { const i = p * 4; d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255; }
  }
}
/** seis caras de cubo → panorámica equirrectangular (2:1), con la convención de
 *  three.js (u = atan(z, x)), así sirve directo como cielo */
const CARAS = [[[1, 0, 0], [0, 1, 0]], [[-1, 0, 0], [0, 1, 0]], [[0, 1, 0], [0, 0, 1]], [[0, -1, 0], [0, 0, -1]], [[0, 0, 1], [0, 1, 0]], [[0, 0, -1], [0, 1, 0]]]
  .map(([f, u]) => { const F = new THREE.Vector3(...f), U = new THREE.Vector3(...u); return { f: F, u: U, r: new THREE.Vector3().crossVectors(F, U) }; });
function aEquirect(caras, F, W, H) {
  const out = new Uint8ClampedArray(W * H * 4), d = new THREE.Vector3();
  for (let j = 0; j < H; j++) {
    const lat = Math.PI / 2 - (j + 0.5) / H * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let i = 0; i < W; i++) {
      const a = ((i + 0.5) / W - 0.5) * Math.PI * 2;
      d.set(cl * Math.cos(a), sl, cl * Math.sin(a));
      let c = 0, best = -2;
      for (let k = 0; k < 6; k++) { const v = d.dot(CARAS[k].f); if (v > best) { best = v; c = k; } }
      const C = CARAS[c], x = d.dot(C.r) / best, y = d.dot(C.u) / best;
      const px = Math.min(F - 1, Math.max(0, (x + 1) / 2 * F - 0.5)), py = Math.min(F - 1, Math.max(0, (1 - y) / 2 * F - 0.5));
      const x0 = Math.floor(px), y0 = Math.floor(py), x1 = Math.min(F - 1, x0 + 1), y1 = Math.min(F - 1, y0 + 1), fx = px - x0, fy = py - y0, S = caras[c], o = (j * W + i) * 4;
      for (let k = 0; k < 4; k++) {
        const p00 = S[(y0 * F + x0) * 4 + k], p10 = S[(y0 * F + x1) * 4 + k], p01 = S[(y1 * F + x0) * 4 + k], p11 = S[(y1 * F + x1) * 4 + k];
        out[o + k] = (p00 * (1 - fx) + p10 * fx) * (1 - fy) + (p01 * (1 - fx) + p11 * fx) * fy;
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- giro de N vistas
/** renderiza N vistas alrededor del objeto con el mismo encuadre y las junta en una hoja */
export async function renderizarGiro(app, cfgIn, opt = {}) {
  const cfg = cfgCompleta(cfgIn);
  const N = Math.max(2, Math.min(16, +cfg.vistas || 8));
  // mismo tamaño para todas: se encuadra con la esfera que envuelve al objeto
  const c2 = { ...cfg, pasadas: { color: true }, proporcion: 'libre', cavidad: false, lienzo: '', lente: cfg.lente === 'pano' ? 'orto' : cfg.lente };
  // el lado del cuadro es el mayor de todas las vistas (encuadre automático de cada una)
  let r = 0;
  for (let k = 0; k < N; k++) { const E = encuadre(app, { ...c2, auto: true, proporcion: 'libre', resX: 512, resY: 512 }, (k * 360) / N); r = Math.max(r, (E.tam?.w || 1) / 2, (E.tam?.h || 1) / 2); }
  const lado = Math.max(32, Math.min(512, Math.round(Math.max(+cfg.resX, +cfg.resY) / Math.ceil(Math.sqrt(N)))));
  Object.assign(c2, { auto: false, escalaOrto: r * 2, resX: lado, resY: lado, pct: 100 });
  const cols = Math.ceil(Math.sqrt(N)), filas = Math.ceil(N / cols);
  const hoja = new Uint8ClampedArray(cols * lado * filas * lado * 4);
  const avisos = [];
  const t0 = performance.now();
  for (let k = 0; k < N; k++) {
    const R = await renderizar(app, c2, { giro: (k * 360) / N });
    avisos.push(...R.avisos);
    const img = R.imagenes.color, cx = (k % cols) * lado, cy = Math.floor(k / cols) * lado;
    for (let y = 0; y < Math.min(lado, img.h); y++) for (let x = 0; x < Math.min(lado, img.w); x++) {
      const s = (y * img.w + x) * 4, d = ((cy + y) * cols * lado + cx + x) * 4;
      hoja[d] = img.data[s]; hoja[d + 1] = img.data[s + 1]; hoja[d + 2] = img.data[s + 2]; hoja[d + 3] = img.data[s + 3];
    }
    opt.onProgress?.(k + 1, N, 'giro');
  }
  return { imagenes: { giro: { w: cols * lado, h: filas * lado, data: hoja } }, W: cols * lado, H: filas * lado, ms: Math.round(performance.now() - t0), avisos: [...new Set(avisos)], hoja: { cols, filas, vistas: N, lado }, cfg };
}

// ---------------------------------------------------------------- imágenes
export function aCanvas(img) {
  const c = document.createElement('canvas'); c.width = img.w; c.height = img.h;
  c.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
  return c;
}
/** compone un lienzo 2D sobre una imagen del render (t = segundo del video, o null = todas las capas) */
export function lienzoEncima(img, doc, t = null) {
  const cv = aCanvas(img);
  componer(doc, { destino: cv, w: img.w, h: img.h, t, fondo: false, ajuste: 'contener' });
  img.data = cv.getContext('2d').getImageData(0, 0, img.w, img.h).data;
  return img;
}
export function aPNG(img) { return new Promise((ok, mal) => aCanvas(img).toBlob(b => b ? ok(b) : mal(new Error('No se pudo crear el PNG')), 'image/png')); }

// ---------------------------------------------------------------- animación (fotogramas)
export { duracionEscena };
export const FORMATOS_ANIM = { webm: 'Video WebM', png: 'Secuencia PNG (.zip)', hoja: 'Hoja de sprites (PNG)' };
/**
 * Renderiza los fotogramas [desde, hasta] de la animación de la escena con la cámara de
 * render y los guarda en el formato pedido. Cada fotograma se codifica al tiro (no se
 * guardan todas las imágenes en memoria). Devuelve { blob, tipo, W, H, n, ms, avisos, primero }.
 * opt.cancelado() → true para parar.
 */
export async function renderizarAnimacion(app, cfgIn, opt = {}) {
  const cfg = cfgCompleta(cfgIn), A = cfg.anim;
  const fps = Math.max(1, Math.min(60, +A.fps || 24)), paso = Math.max(1, Math.round(+A.paso || 1));
  const f0 = Math.max(0, Math.round(+A.desde || 0)), f1 = Math.max(f0, Math.round(+A.hasta || 0));
  const cuadros = []; for (let f = f0; f <= f1; f += paso) cuadros.push(f);
  const tope = { alto: 2400, medio: 1200, bajo: 600, seguro: 240 }[app.engine.nivel || 'medio'] || 600;
  const avisos = [];
  let lienzoDoc = null;
  if (cfg.lienzo) { lienzoDoc = await abrirDoc(cfg.lienzo).catch(() => null); if (!lienzoDoc) avisos.push('No se encontró el lienzo que va encima'); }
  if (cuadros.length > tope) { cuadros.length = tope; avisos.push(`Se renderizan ${tope} fotogramas como máximo en este aparato`); }
  const solo = { ...cfg, pasadas: { color: true }, cavidad: cfg.cavidad, lente: cfg.lente === 'pano' ? 'persp' : cfg.lente };
  const t0 = performance.now();
  window.nxLog?.('render animación', `${cuadros.length} f ${A.formato}`);
  const poses = guardarPoses(app);
  // cámara fija con encuadre automático: el cuadro abarca todo el recorrido, no solo el primer fotograma
  let Ebase = null;
  if (A.camFija && solo.auto && solo.objetivo !== 'vista') {
    try {
      const extra = [], n = Math.min(16, cuadros.length);
      for (let k = 0; k < n; k++) {
        aplicarEscena(app, cuadros[Math.round((k * (cuadros.length - 1)) / Math.max(1, n - 1))] / fps);
        const E0 = encuadre(app, solo), caja = new THREE.Box3().setFromPoints(puntos(E0.mallas));
        if (!caja.isEmpty()) for (let i = 0; i < 8; i++) extra.push(new THREE.Vector3(i & 1 ? caja.max.x : caja.min.x, i & 2 ? caja.max.y : caja.min.y, i & 4 ? caja.max.z : caja.min.z));
      }
      aplicarEscena(app, cuadros[0] / fps);
      Ebase = encuadre(app, solo, 0, extra);
    } catch (e) { console.warn(e); Ebase = null; }
  }
  let video = null, zipF = [], hoja = null, hojaCx = null, cols = 1, lado = [0, 0], E = null, primero = null, W = 0, H = 0;
  try {
    for (let i = 0; i < cuadros.length; i++) {
      if (opt.cancelado?.()) { avisos.push('Render detenido: se guardó hasta el fotograma ' + cuadros[Math.max(0, i - 1)]); break; }
      aplicarEscena(app, cuadros[i] / fps);
      const R = await renderizar(app, solo, { E: A.camFija ? (E || Ebase) : null, lienzoDoc, t: cuadros[i] / fps });
      if (A.camFija && !E) E = R.E;
      if (i === 0) avisos.push(...R.avisos);
      const img = R.imagenes.color; W = img.w; H = img.h;
      const cv = aCanvas(img);
      if (!primero) primero = img;
      if (A.formato === 'webm') {
        if (!video) { video = await crearVideo({ w: W, h: H, fps: fps / paso, alfa: cfg.fondo === 'transparente' }); if (cfg.fondo === 'transparente' && !video.conAlfa) avisos.push('Este navegador no guarda video con transparencia: el fondo sale de color'); }
        await video.agregar(cv, cfg.fondo === 'color' ? cfg.fondoColor : '#000000');
      } else if (A.formato === 'png') {
        const b = await aPNG(img); zipF.push({ name: `fotograma_${String(cuadros[i]).padStart(4, '0')}.png`, data: b });
      } else {
        if (!hoja) {
          const n = cuadros.length, max = { alto: 8192, medio: 4096, bajo: 4096, seguro: 2048 }[app.engine.nivel || 'medio'] || 4096;
          cols = Math.ceil(Math.sqrt(n)); const filas = Math.ceil(n / cols);
          const k = Math.min(1, max / (cols * W), max / (filas * H));
          lado = [Math.max(1, Math.floor(W * k)), Math.max(1, Math.floor(H * k))];
          if (k < 1) avisos.push(`Cada cuadro de la hoja se achicó a ${lado[0]}×${lado[1]} para no pasar de ${max} px`);
          hoja = document.createElement('canvas'); hoja.width = cols * lado[0]; hoja.height = filas * lado[1]; hojaCx = hoja.getContext('2d');
        }
        hojaCx.drawImage(cv, (i % cols) * lado[0], Math.floor(i / cols) * lado[1], lado[0], lado[1]);
      }
      opt.onProgress?.(i + 1, cuadros.length, cuadros[i]);
    }
  } catch (e) { video?.cancelar(); throw e; }
  finally { restaurarPoses(app, poses); app.engine.invalidate?.(); }
  let blob = null, tipo = A.formato, extra = {};
  if (A.formato === 'webm' && video) { blob = await video.cerrar(); extra.alfa = video.conAlfa; }
  else if (A.formato === 'png' && zipF.length) blob = new Blob([await writeZip(zipF)], { type: 'application/zip' });
  else if (hoja) { blob = await new Promise((ok) => hoja.toBlob(ok, 'image/png')); extra.hoja = { cols, filas: Math.ceil(cuadros.length / cols), lado, n: cuadros.length, fps: fps / paso }; }
  return { blob, tipo, W, H, n: cuadros.length, fps: fps / paso, ms: Math.round(performance.now() - t0), avisos: [...new Set(avisos)], primero, ...extra };
}
