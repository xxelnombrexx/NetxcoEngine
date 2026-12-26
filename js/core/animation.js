// Sistema de animación por fotogramas clave (v3.14: capas, huesos e interpolación por clave).
//
// Datos (todo opcional salvo clips, para que los proyectos viejos sigan iguales):
//   d.animator = {
//     autoplay: 'clip1' | '*capas*' | '',     // qué suena al iniciar el juego
//     fps: 24,                                // solo para mostrar y ajustar a fotogramas
//     activo: 'clip1',                        // el que se edita
//     clips: [{ name, duration, loop, ease, tracks: { pos, rot, scl, color, visible },
//               huesos: { <nombre>: { pos, rot, scl } } }],
//     capas: [{ id, nombre, clip, peso, modo: 'mezclar'|'sumar', silencio, desfase }],
//   }
//   clave: { t (s), v (valor), e? (interpolación hasta la siguiente clave) }
import * as THREE from 'three';

export const CAPAS = '*capas*';
export const TRACKS = {
  pos: { label: 'Posición', kind: 'vec' },
  rot: { label: 'Rotación', kind: 'vec' },
  scl: { label: 'Escala', kind: 'vec' },
  color: { label: 'Color', kind: 'color' },
  visible: { label: 'Visible', kind: 'bool' },
};
export const TRACKS_HUESO = { pos: 'Posición', rot: 'Rotación', scl: 'Escala' };

const bounce = (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
export const EASES = {
  lineal: (t) => t,
  suave: (t) => t * t * (3 - 2 * t),
  entrada: (t) => t * t,
  salida: (t) => 1 - (1 - t) * (1 - t),
  'entrada-salida': (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  atras: (t) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); },
  rebote: bounce,
  elastico: (t) => (t === 0 || t === 1 ? t : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1),
  escalon: () => 0,
};
export const EASE_NOMBRES = { lineal: 'Lineal', suave: 'Suave (curva)', entrada: 'Acelera', salida: 'Frena', 'entrada-salida': 'Acelera y frena', atras: 'Se pasa y vuelve', rebote: 'Rebote', elastico: 'Elástico', escalon: 'Constante (salto)' };

export function emptyAnimator() { return { autoplay: 'clip1', fps: 24, activo: 'clip1', clips: [emptyClip('clip1')] }; }
export function emptyClip(name) { return { name, duration: 2, loop: true, ease: 'suave', tracks: {} }; }
export const clipDe = (an, nombre) => an?.clips?.find(c => c.name === nombre) || null;

const _ca = new THREE.Color(), _cb = new THREE.Color();
export function sampleTrack(keys, t, ease, kind) {
  if (!keys?.length) return null;
  if (t <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (t >= last.t) return last.v;
  let i = 0; while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1];
  if (kind === 'bool') return a.v;
  const k = (EASES[a.e || ease] || EASES.lineal)((t - a.t) / Math.max(1e-6, b.t - a.t));
  if (kind === 'color') return '#' + _ca.set(a.v).lerp(_cb.set(b.v), Math.max(0, Math.min(1, k))).getHexString();
  return a.v.map((x, j) => x + (b.v[j] - x) * k);
}
/** tiempo dentro del clip (con repetición) */
export function tiempoClip(clip, t) {
  const d = Math.max(0.01, clip.duration || 0.01);
  return clip.loop ? ((t % d) + d) % d : Math.max(0, Math.min(d, t));
}

// ------------------------------------------------------------- huesos del objeto
/** huesos del objeto por nombre (los del esqueleto propio y los de un modelo con esqueleto) */
export function huesosDe(g) {
  if (!g) return new Map();
  if (g.userData.huesos) return g.userData.huesos;
  const m = new Map();
  g.traverse(o => { if (o.isBone && o.name && !m.has(o.name)) m.set(o.name, o); });
  return m;
}
/** pose de reposo del hueso (se guarda la primera vez que se toca) */
export function reposo(b) {
  if (!b.userData.reposo) b.userData.reposo = { pos: b.position.toArray(), rot: [b.rotation.x, b.rotation.y, b.rotation.z].map(THREE.MathUtils.radToDeg), scl: b.scale.toArray() };
  return b.userData.reposo;
}

// ------------------------------------------------------------- evaluar
/** valores de un clip en el tiempo t (sin repetición: t ya debe venir ajustado) */
export function muestrearClip(clip, t) {
  const tr = clip.tracks || {}, out = { huesos: {} };
  for (const k of ['pos', 'rot', 'scl']) { const v = sampleTrack(tr[k], t, clip.ease, 'vec'); if (v) out[k] = v; }
  const c = sampleTrack(tr.color, t, clip.ease, 'color'); if (c) out.color = c;
  const vis = sampleTrack(tr.visible, t, clip.ease, 'bool'); if (vis !== null) out.visible = vis;
  for (const [n, hb] of Object.entries(clip.huesos || {})) {
    const o = {}; let algo = false;
    for (const k of ['pos', 'rot', 'scl']) { const v = sampleTrack(hb[k], t, clip.ease, 'vec'); if (v) { o[k] = v; algo = true; } }
    if (algo) out.huesos[n] = o;
  }
  return out;
}
/** capas efectivas: las del animator o, si no tiene, una sola con el clip pedido */
export function capasDe(an, clipNombre) {
  if (an?.capas?.length) return an.capas;
  const n = clipNombre || an?.activo || an?.autoplay || an?.clips?.[0]?.name;
  return n && n !== CAPAS ? [{ id: 'base', nombre: 'Base', clip: n, peso: 1, modo: 'mezclar', silencio: false, desfase: 0 }] : [];
}
/**
 * Pose combinada de todas las capas en el tiempo t.
 * base: { pos, rot, scl } del objeto; huesosBase: Map nombre → hueso (para su reposo).
 */
export function poseCapas(an, t, base, huesosBase, capas = capasDe(an)) {
  const out = { pos: base.pos.slice(), rot: base.rot.slice(), scl: base.scl.slice(), color: null, visible: null, huesos: {} };
  const solo = capas.find(c => c.solo);
  for (const c of capas) {
    if (c.silencio || (solo && c !== solo)) continue;
    const clip = clipDe(an, c.clip); if (!clip) continue;
    const s = muestrearClip(clip, tiempoClip(clip, t - (+c.desfase || 0)));
    const w = Math.max(0, Math.min(2, c.peso ?? 1)), sumar = c.modo === 'sumar';
    const mezcla = (dst, src, keys) => {
      if (!src) return dst;
      if (sumar) { const r0 = keys?.[0]?.v || src; return dst.map((x, i) => x + (src[i] - r0[i]) * w); }
      return dst.map((x, i) => x + (src[i] - x) * Math.min(1, w));
    };
    for (const k of ['pos', 'rot', 'scl']) out[k] = mezcla(out[k], s[k], clip.tracks?.[k]);
    if (s.color) out.color = w >= 0.999 || !out.color ? s.color : '#' + _ca.set(out.color).lerp(_cb.set(s.color), Math.min(1, w)).getHexString();
    if (s.visible !== undefined && w >= 0.5) out.visible = s.visible;
    for (const [n, hv] of Object.entries(s.huesos)) {
      const b = huesosBase?.get(n), r = b ? reposo(b) : null;
      const cur = out.huesos[n] || (out.huesos[n] = { pos: r ? r.pos.slice() : null, rot: r ? r.rot.slice() : null, scl: r ? r.scl.slice() : null });
      for (const k of ['pos', 'rot', 'scl']) {
        if (!hv[k]) continue;
        cur[k] = cur[k] ? mezcla(cur[k], hv[k], clip.huesos[n][k]) : hv[k].slice();
      }
    }
  }
  return out;
}
/** pone la pose en el objeto 3D (no toca los datos guardados) */
export function aplicarPose(g, pose) {
  g.position.fromArray(pose.pos);
  g.rotation.set(...pose.rot.map(THREE.MathUtils.degToRad));
  g.scale.fromArray(pose.scl);
  if (pose.color) g.traverse(o => { if (o.material?.color && !o.userData.editorOnly && !Array.isArray(o.material)) o.material.color.set(pose.color); });
  if (pose.visible !== null && pose.visible !== undefined) { g.visible = !!pose.visible; g.userData.hidden = !pose.visible; }
  const hs = huesosDe(g);
  for (const [n, hv] of Object.entries(pose.huesos || {})) {
    const b = hs.get(n); if (!b) continue;
    reposo(b);
    if (hv.pos) b.position.fromArray(hv.pos);
    if (hv.rot) b.rotation.set(...hv.rot.map(THREE.MathUtils.degToRad));
    if (hv.scl) b.scale.fromArray(hv.scl);
  }
  g.userData.moved = true;
}
const baseDe = (d) => ({ pos: (d.pos || [0, 0, 0]).slice(), rot: (d.rot || [0, 0, 0]).slice(), scl: (d.scl || [1, 1, 1]).slice() });

// aplica un clip solo en el tiempo t al objeto 3D (compatibilidad con la v3.13)
export function applyClip(clip, t, g) {
  const d = g.userData.entity || {};
  const an = { clips: [clip] };
  aplicarPose(g, poseCapas(an, t, baseDe(d), huesosDe(g), [{ clip: clip.name, peso: 1, modo: 'mezclar' }]));
}
/** pose del objeto en el tiempo t según lo que se editaría/reproduciría (capas o el clip) */
export function aplicarEnTiempo(g, d, t, clipNombre) {
  const an = d.animator; if (!an) return;
  const capas = clipNombre ? capasDe({ clips: an.clips }, clipNombre) : capasDe(an);
  aplicarPose(g, poseCapas(an, t, baseDe(d), huesosDe(g), capas));
}
/** duración total (capas con desfase) */
export function duracion(an, clipNombre) {
  let m = 0;
  for (const c of clipNombre ? capasDe({ clips: an.clips }, clipNombre) : capasDe(an)) { const clip = clipDe(an, c.clip); if (clip) m = Math.max(m, (+c.desfase || 0) + clip.duration); }
  return m || 2;
}

// ------------------------------------------------------------- toda la escena (para renderizar)
/** guarda lo que la animación puede cambiar, para dejarlo como estaba */
export function guardarPoses(app) {
  const s = [];
  for (const g of app.objects.values()) {
    const d = g.userData.entity; if (!d?.animator?.clips?.length) continue;
    const huesos = [...huesosDe(g).values()].map(b => [b, b.position.clone(), b.quaternion.clone(), b.scale.clone()]);
    s.push({ g, pos: g.position.clone(), q: g.quaternion.clone(), scl: g.scale.clone(), vis: g.visible, color: Object.values(d.animator.clips).some(c => c.tracks?.color?.length), huesos });
  }
  return s;
}
export function restaurarPoses(app, s) {
  for (const p of s) {
    p.g.position.copy(p.pos); p.g.quaternion.copy(p.q); p.g.scale.copy(p.scl); p.g.visible = p.vis; p.g.userData.hidden = !p.vis;
    for (const [b, pos, q, sc] of p.huesos) { b.position.copy(pos); b.quaternion.copy(q); b.scale.copy(sc); }
    if (p.color) app.updateEntity(p.g.userData.entity.id, { rebuild: true });
    p.g.updateMatrixWorld(true);
  }
}
/** qué clip/capas suenan en el render para un objeto */
export function quePara(d) {
  const an = d.animator; if (!an) return null;
  if (an.capas?.length && (an.autoplay === CAPAS || !an.autoplay)) return { capas: true };
  return { clip: an.autoplay && an.autoplay !== CAPAS ? an.autoplay : an.activo || an.clips[0]?.name };
}
/** pone toda la escena en el tiempo t */
export function aplicarEscena(app, t) {
  for (const g of app.objects.values()) {
    const d = g.userData.entity; if (!d?.animator?.clips?.length) continue;
    const q = quePara(d); if (!q) continue;
    aplicarEnTiempo(g, d, t, q.capas ? null : q.clip);
    g.updateMatrixWorld(true);
  }
}
/** duración de la animación de la escena (la más larga) */
export function duracionEscena(app) {
  let m = 0;
  for (const g of app.objects.values()) { const d = g.userData.entity; if (!d?.animator?.clips?.length) continue; const q = quePara(d); m = Math.max(m, duracion(d.animator, q?.capas ? null : q?.clip)); }
  return m;
}

// ------------------------------------------------------------- edición
const r2 = (t) => Math.round(t * 1000) / 1000;
/** clave en una lista (pista del objeto o de un hueso) */
export function ponerClave(keys, t, v, e) {
  t = r2(Math.max(0, t));
  const k = keys.find(k => Math.abs(k.t - t) < 0.004);
  if (k) { k.v = v; if (e) k.e = e; } else { const n = { t, v }; if (e) n.e = e; keys.push(n); keys.sort((a, b) => a.t - b.t); }
}
export function setKey(clip, track, t, v) {
  t = Math.max(0, Math.min(clip.duration, t));
  ponerClave((clip.tracks[track] ||= []), t, v);
}
export function setKeyHueso(clip, hueso, track, t, v) {
  t = Math.max(0, Math.min(clip.duration, t));
  const hb = ((clip.huesos ||= {})[hueso] ||= {});
  ponerClave((hb[track] ||= []), t, v);
}
export function removeKeysAt(clip, t) {
  let n = 0;
  const limpiar = (obj) => { for (const name of Object.keys(obj)) { const before = obj[name].length; obj[name] = obj[name].filter(k => Math.abs(k.t - t) >= 0.015); n += before - obj[name].length; if (!obj[name].length) delete obj[name]; } };
  limpiar(clip.tracks);
  for (const [h, hb] of Object.entries(clip.huesos || {})) { limpiar(hb); if (!Object.keys(hb).length) delete clip.huesos[h]; }
  return n;
}
export function snapshot(g) {
  const k = (n) => Math.round(n * 1000) / 1000;
  return {
    pos: g.position.toArray().map(k),
    rot: [g.rotation.x, g.rotation.y, g.rotation.z].map(v => Math.round(THREE.MathUtils.radToDeg(v) * 100) / 100),
    scl: g.scale.toArray().map(k),
  };
}
export function snapshotHueso(b) { return snapshot(b); }

// ------------------------------------------------------------- reproductor en juego
export class Animator {
  constructor(g, d) { this.g = g; this.d = d; this.clip = null; this.capas = false; this.time = 0; this.playing = false; this.speed = 1; this.base = null; }
  play(name) {
    const an = this.d.animator; if (!an?.clips?.length) return false;
    this.base = snapshot(this.g); this.mueve = (an.clips || []).some(c => c.tracks?.pos?.length);
    if (name === CAPAS || (!name && an.capas?.length)) { this.capas = true; this.clip = null; this.time = 0; this.playing = true; return true; }
    const clip = clipDe(an, name) || (name ? null : an.clips[0]);
    if (!clip) return false;
    this.capas = false; this.clip = clip; this.time = 0; this.playing = true; return true;
  }
  stop() { this.playing = false; }
  update(dt) {
    if (!this.playing) return;
    const an = this.d.animator; if (!an) return;
    this.time += dt * this.speed;
    if (!this.mueve && this.base) this.base.pos = this.g.position.toArray();   // ningún clip la mueve: no deshace lo que hizo un bloque
    if (this.capas) {
      const todasRepiten = (an.capas || []).every(c => clipDe(an, c.clip)?.loop !== false);
      const dur = duracion(an);
      if (!todasRepiten && this.time > dur) { this.time = dur; this.playing = false; }
      aplicarPose(this.g, poseCapas(an, this.time, this.base, huesosDe(this.g)));
      return;
    }
    if (!this.clip) return;
    const dur = Math.max(0.01, this.clip.duration);
    if (this.time > dur) { if (this.clip.loop) this.time %= dur; else { this.time = dur; this.playing = false; } }
    aplicarPose(this.g, poseCapas({ clips: [this.clip] }, this.time, this.base, huesosDe(this.g), [{ clip: this.clip.name, peso: 1, modo: 'mezclar' }]));
  }
}
