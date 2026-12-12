// Sistema de animación por fotogramas clave (tipo "Animation" de Unity).
// Cada objeto puede tener un Animator con clips; cada clip tiene pistas (pos, rot, scl, color, visible).
import * as THREE from 'three';

export const TRACKS = {
  pos: { label: 'Posición', kind: 'vec' },
  rot: { label: 'Rotación', kind: 'vec' },
  scl: { label: 'Escala', kind: 'vec' },
  color: { label: 'Color', kind: 'color' },
  visible: { label: 'Visible', kind: 'bool' },
};
export const EASES = {
  lineal: (t) => t,
  suave: (t) => t * t * (3 - 2 * t),
  entrada: (t) => t * t,
  salida: (t) => 1 - (1 - t) * (1 - t),
  escalon: () => 0,
};
export function emptyAnimator() { return { autoplay: 'clip1', clips: [emptyClip('clip1')] }; }
export function emptyClip(name) { return { name, duration: 2, loop: true, ease: 'suave', tracks: {} }; }

const _ca = new THREE.Color(), _cb = new THREE.Color();
export function sampleTrack(keys, t, ease, kind) {
  if (!keys?.length) return null;
  if (t <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (t >= last.t) return last.v;
  let i = 0; while (i < keys.length - 1 && keys[i + 1].t <= t) i++;
  const a = keys[i], b = keys[i + 1];
  if (kind === 'bool') return a.v;
  const k = (EASES[ease] || EASES.lineal)((t - a.t) / Math.max(1e-6, b.t - a.t));
  if (kind === 'color') return '#' + _ca.set(a.v).lerp(_cb.set(b.v), k).getHexString();
  return a.v.map((x, j) => x + (b.v[j] - x) * k);
}

// aplica el clip en el tiempo t al objeto 3D (no modifica los datos guardados)
export function applyClip(clip, t, g) {
  const tr = clip.tracks || {};
  const p = sampleTrack(tr.pos, t, clip.ease, 'vec'); if (p) g.position.fromArray(p);
  const r = sampleTrack(tr.rot, t, clip.ease, 'vec'); if (r) g.rotation.set(...r.map(THREE.MathUtils.degToRad));
  const s = sampleTrack(tr.scl, t, clip.ease, 'vec'); if (s) g.scale.fromArray(s);
  const c = sampleTrack(tr.color, t, clip.ease, 'color');
  if (c) g.traverse(o => { if (o.material?.color && !o.userData.editorOnly) o.material.color.set(c); });
  const v = sampleTrack(tr.visible, t, clip.ease, 'bool'); if (v !== null) { g.visible = !!v; g.userData.hidden = !v; }
  g.userData.moved = true;
}

export function setKey(clip, track, t, v) {
  t = Math.round(Math.max(0, Math.min(clip.duration, t)) * 100) / 100;
  const keys = (clip.tracks[track] ||= []);
  const k = keys.find(k => Math.abs(k.t - t) < 0.015);
  if (k) k.v = v; else { keys.push({ t, v }); keys.sort((a, b) => a.t - b.t); }
}
export function removeKeysAt(clip, t) {
  let n = 0;
  for (const name of Object.keys(clip.tracks)) {
    const before = clip.tracks[name].length;
    clip.tracks[name] = clip.tracks[name].filter(k => Math.abs(k.t - t) >= 0.015);
    n += before - clip.tracks[name].length;
    if (!clip.tracks[name].length) delete clip.tracks[name];
  }
  return n;
}
export function snapshot(g) {
  const r2 = (n) => Math.round(n * 1000) / 1000;
  return {
    pos: g.position.toArray().map(r2),
    rot: [g.rotation.x, g.rotation.y, g.rotation.z].map(v => Math.round(THREE.MathUtils.radToDeg(v) * 100) / 100),
    scl: g.scale.toArray().map(r2),
  };
}

// Reproductor en juego
export class Animator {
  constructor(g, d) { this.g = g; this.d = d; this.clip = null; this.time = 0; this.playing = false; this.speed = 1; }
  play(name) {
    const clip = this.d.animator?.clips.find(c => c.name === name) || (name ? null : this.d.animator?.clips[0]);
    if (!clip) return false;
    this.clip = clip; this.time = 0; this.playing = true; return true;
  }
  stop() { this.playing = false; }
  update(dt) {
    if (!this.playing || !this.clip) return;
    this.time += dt * this.speed;
    const dur = Math.max(0.01, this.clip.duration);
    if (this.time > dur) { if (this.clip.loop) this.time %= dur; else { this.time = dur; this.playing = false; } }
    applyClip(this.clip, this.time, this.g);
  }
}
