// Sistema de audio (Web Audio API) — pensado para gama baja:
// · sonidos procedurales generados una sola vez (no requieren archivos)
// · audio 3D con paneo "equalpower" (más barato que HRTF) y atenuación lineal
// · límite de voces simultáneas · buses: efectos, música y ambiente
import { assets } from './assets.js';

export const SOUND_LABELS = {
  disparo: 'Disparo', paso: 'Paso', salto: 'Salto', aterrizar: 'Aterrizar', dolor: 'Dolor (jugador)',
  demonio_grito: 'Demonio: grito', demonio_dolor: 'Demonio: dolor', demonio_muere: 'Demonio: muere', bola: 'Bola de fuego',
  zombi_grito: 'Quejido: alerta', zombi_dolor: 'Quejido: dolor', zombi_muere: 'Quejido: cae', latido: 'Latido (bucle)', campana: 'Campana',
  pickup: 'Recoger', puerta: 'Puerta', explosion: 'Explosión', interruptor: 'Interruptor', error: 'Error / bloqueado',
  trueno: 'Trueno', fuego: 'Fuego (bucle)', lluvia: 'Lluvia (bucle)', viento: 'Viento (bucle)', zumbido: 'Zumbido máquina (bucle)',
motor: 'Motor de auto (bucle)', sirena: 'Sirena de policía (bucle)', bocina: 'Bocina', choque: 'Choque', moneda: 'Moneda / dinero',
    ambiente_oscuro: 'Música: ambiente oscuro (bucle)', ambiente_tension: 'Música: tensión (bucle)',
};
export const AUDIO_DEFAULTS = { src: 'proc:fuego', volume: 0.8, loop: true, spatial: true, range: 12, playOnStart: true };
export const AUDIO_SETTINGS = { master: 0.9, sfx: 1, music: 0.45, amb: 0.7, musicTrack: '' };
const MAX_VOICES = 20;

// ---------------- síntesis procedural ----------------
const SR = 22050;   // frecuencia baja = menos memoria y CPU, suficiente para sonidos retro
function make(dur, fn) {
  const n = Math.floor(dur * SR), out = new Float32Array(n);
  const st = { lp: 0, lp2: 0, brown: 0, ph: 0, ph2: 0 };
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i / n, st);
  let max = 0; for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(out[i]));
  if (max > 0) for (let i = 0; i < n; i++) out[i] /= max * 1.05;
  return out;
}
const rnd = () => Math.random() * 2 - 1;
const lp = (st, x, a, key = 'lp') => (st[key] += a * (x - st[key]));
const brown = (st) => (st.brown = (st.brown + 0.02 * rnd()) / 1.02) * 3.5;
const sine = (st, f, key = 'ph') => { st[key] += f / SR; return Math.sin(st[key] * Math.PI * 2); };
const saw = (st, f, key = 'ph') => { st[key] = (st[key] + f / SR) % 1; return st[key] * 2 - 1; };
const env = (k, a, d) => (k < a ? k / a : Math.exp(-(k - a) * d));
// fundido en los bordes para bucles sin "clic"
const loopFade = (k) => Math.min(1, k * 40, (1 - k) * 40);

const SYNTH = {
  disparo: () => make(0.4, (t, k, st) => lp(st, rnd(), 0.5) * env(t, 0.002, 14) + sine(st, 70 - t * 80) * env(t, 0.003, 10) * 0.9),
  paso: () => make(0.09, (t, k, st) => lp(st, rnd(), 0.12) * env(t, 0.004, 45)),
  salto: () => make(0.18, (t, k, st) => lp(st, rnd(), 0.08 + k * 0.2) * Math.sin(k * Math.PI)),
  aterrizar: () => make(0.16, (t, k, st) => (lp(st, rnd(), 0.06) + sine(st, 55) * 0.6) * env(t, 0.003, 25)),
  dolor: () => make(0.3, (t, k, st) => lp(st, saw(st, 190 - k * 70 + Math.sin(t * 60) * 8), 0.25, 'lp2') * env(t, 0.01, 9)),
  demonio_grito: () => make(0.7, (t, k, st) => (lp(st, saw(st, 120 - k * 50 + Math.sin(t * 40) * 10), 0.2, 'lp2') + rnd() * 0.25) * env(t, 0.05, 4)),
  demonio_dolor: () => make(0.3, (t, k, st) => (saw(st, 160 - k * 60) * 0.7 + rnd() * 0.3) * env(t, 0.01, 10)),
  demonio_muere: () => make(1.0, (t, k, st) => (lp(st, saw(st, 140 * (1 - k * 0.7)), 0.15, 'lp2') + lp(st, rnd(), 0.1) * 0.6) * env(t, 0.02, 3)),
  zombi_grito: () => make(1.5, (t, k, st) => (lp(st, saw(st, 74 + Math.sin(t * 7) * 9 + Math.sin(t * 31) * 5 - k * 14), 0.09, 'lp2') + lp(st, rnd(), 0.05) * 0.5) * Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.7),
  zombi_dolor: () => make(0.5, (t, k, st) => (lp(st, saw(st, 98 - k * 30 + Math.sin(t * 50) * 6), 0.12, 'lp2') + lp(st, rnd(), 0.08) * 0.5) * env(t, 0.02, 6)),
  zombi_muere: () => make(1.6, (t, k, st) => (lp(st, saw(st, 86 * (1 - k * 0.55) + Math.sin(t * 24) * 6), 0.08, 'lp2') + lp(st, rnd(), 0.06) * 0.6) * env(t, 0.06, 2.1)),
  latido: () => make(1.0, (t, k, st) => sine(st, 46) * (Math.exp(-((t - 0.1) ** 2) * 500) + 0.7 * Math.exp(-((t - 0.34) ** 2) * 500))),
  campana: () => make(2.6, (t, k, st) => (sine(st, 392) * 0.6 + sine(st, 941, 'ph2') * 0.35) * env(t, 0.003, 1.7)),
  bola: () => make(0.6, (t, k, st) => lp(st, rnd(), 0.05 + 0.25 * Math.sin(k * Math.PI)) * Math.sin(k * Math.PI)),
  pickup: () => make(0.22, (t, k, st) => sine(st, k < 0.45 ? 880 : 1320) * env(t, 0.005, 9) * (k < 0.45 || k > 0.5 ? 1 : 0)),
  puerta: () => make(1.0, (t, k, st) => (brown(st) * 0.8 + sine(st, 48 + Math.sin(t * 9) * 4) * 0.5) * Math.min(1, k * 8) * (1 - k)),
  explosion: () => make(1.4, (t, k, st) => (lp(st, rnd(), 0.18 * (1 - k) + 0.02) + brown(st) * 0.6) * env(t, 0.004, 3.2)),
  interruptor: () => make(0.06, (t, k, st) => (rnd() * 0.5 + sine(st, 2200) * 0.5) * env(t, 0.001, 90)),
  error: () => make(0.22, (t, k, st) => Math.sign(sine(st, 110)) * 0.6 * (k < 0.9 ? 1 : (1 - k) * 10)),
  trueno: () => make(2.6, (t, k, st) => (brown(st) + lp(st, rnd(), 0.05) * (t < 0.15 ? 2 : 0.4)) * env(t, 0.02, 1.4)),
  fuego: () => make(2.0, (t, k, st) => (lp(st, rnd(), 0.15) * 0.5 + (Math.random() < 0.0015 ? rnd() * 3 : 0)) * loopFade(k)),
  lluvia: () => make(2.0, (t, k, st) => (lp(st, rnd(), 0.6) * 0.6 + lp(st, rnd(), 0.08, 'lp2') * 0.5) * loopFade(k)),
  viento: () => make(3.0, (t, k, st) => lp(st, brown(st), 0.05 + 0.04 * Math.sin(t * 2.1)) * (0.6 + 0.4 * Math.sin(t * 1.3)) * loopFade(k)),
  zumbido: () => make(1.0, (t, k, st) => (sine(st, 60) * 0.6 + sine(st, 120, 'ph2') * 0.3 + rnd() * 0.05) * loopFade(k)),
  motor: () => make(1.0, (t, k, st) => lp(st, saw(st, 50) * 0.7 + saw(st, 100.5, 'ph2') * 0.4 + rnd() * 0.15, 0.12) * (0.72 + 0.28 * Math.sign(Math.sin(t * Math.PI * 2 * 25))) * loopFade(k)),
  sirena: () => make(2.0, (t, k, st) => (sine(st, 820 + 380 * Math.sin(k * Math.PI * 2)) * 0.8 + sine(st, 1640 + 760 * Math.sin(k * Math.PI * 2), 'ph2') * 0.15) * loopFade(k)),
  bocina: () => make(0.45, (t, k, st) => (Math.sign(sine(st, 392)) * 0.5 + Math.sign(sine(st, 494, 'ph2')) * 0.5) * Math.min(1, k * 30, (1 - k) * 12)),
  choque: () => make(0.6, (t, k, st) => (lp(st, rnd(), 0.35) * env(t, 0.002, 7) + sine(st, 45) * env(t, 0.002, 9) + (Math.random() < 0.02 ? rnd() : 0) * (1 - k))),
  moneda: () => make(0.3, (t, k, st) => sine(st, k < 0.3 ? 1568 : 2093) * env(t, 0.003, 7)),
  ambiente_oscuro: () => make(8.0, (t, k, st) => {
    const f = [55, 65.4, 82.4][Math.floor(t / 2.67) % 3];
    return (lp(st, saw(st, f) + saw(st, f * 1.005, 'ph2') * 0.8, 0.03, 'lp2') * 0.8 + brown(st) * 0.15) * loopFade(k) * (0.75 + 0.25 * Math.sin(t * 0.8));
  }),
  ambiente_tension: () => make(4.0, (t, k, st) => (sine(st, 73.4) * 0.5 + sine(st, 77.8, 'ph2') * 0.5) * (0.5 + 0.5 * Math.abs(Math.sin(t * Math.PI))) * loopFade(k)),
};
export const PROC_SOUNDS = Object.keys(SYNTH);

export class AudioManager {
  constructor() {
    this.ctx = null; this.cache = new Map(); this.voices = []; this.loops = new Set();
    this.vol = { ...AUDIO_SETTINGS }; this.muted = false;
  }
  get ready() { return !!this.ctx; }

  // debe llamarse desde un toque del usuario (los navegadores bloquean el audio hasta entonces)
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination);
      this.bus = {};
      for (const b of ['sfx', 'music', 'amb']) { this.bus[b] = this.ctx.createGain(); this.bus[b].connect(this.master); }
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }
  setVolumes(v) { this.vol = { ...AUDIO_SETTINGS, ...(v || {}) }; this.applyVolumes(); }
  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = this.muted ? 0 : this.vol.master;
    this.bus.sfx.gain.value = this.vol.sfx; this.bus.music.gain.value = this.vol.music; this.bus.amb.gain.value = this.vol.amb;
  }
  suspend() { this.ctx?.suspend().catch(() => {}); }
  resume() { this.ctx?.resume().catch(() => {}); }

  async buffer(src) {
    if (!src) return null;
    if (this.cache.has(src)) return this.cache.get(src);
    const pr = (async () => {
      const ctx = this.ensure(); if (!ctx) return null;
      if (src.startsWith('proc:')) {
        const fn = SYNTH[src.slice(5)]; if (!fn) return null;
        const data = fn(), buf = ctx.createBuffer(1, data.length, SR);
        buf.copyToChannel(data, 0);
        return buf;
      }
      if (src.startsWith('asset:')) {
        const raw = await assets.buffer(src.slice(6)); if (!raw) return null;
        return await ctx.decodeAudioData(raw.slice(0));
      }
      return null;
    })();
    this.cache.set(src, pr);
    pr.catch(() => this.cache.delete(src));
    return pr;
  }

  // reproduce un sonido; pos = {x,y,z} para audio 3D
  async play(src, { volume = 1, loop = false, pos = null, range = 14, bus = 'sfx', rate = 1 } = {}) {
    const ctx = this.ensure(); if (!ctx) return null;
    if (!src.includes(':')) src = 'proc:' + src;
    const buf = await this.buffer(src).catch(() => null);
    if (!buf) return null;
    // límite de voces: corta la más antigua que no sea bucle
    if (this.voices.length >= MAX_VOICES) { const old = this.voices.find(v => !v.loop); old?.stop(); }
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = volume;
    let out = g, panner = null;
    if (pos) {
      panner = ctx.createPanner();
      panner.panningModel = 'equalpower'; panner.distanceModel = 'linear';
      panner.refDistance = 1; panner.maxDistance = Math.max(2, range); panner.rolloffFactor = 1;
      setPos(panner, pos);
      g.connect(panner); out = panner;
    }
    s.connect(g); out.connect(this.bus[bus] || this.bus.sfx);
    const v = { src, s, g, panner, loop, stop: () => { try { s.stop(); } catch { /* ya detenido */ } cleanup(); } };
    const cleanup = () => { this.voices = this.voices.filter(x => x !== v); this.loops.delete(v); };
    s.onended = cleanup;
    s.start();
    this.voices.push(v); if (loop) this.loops.add(v);
    return v;
  }
  setPos(v, pos) { if (v?.panner) setPos(v.panner, pos); }
  stopAll() { for (const v of [...this.voices]) v.stop(); }

  updateListener(cam) {
    if (!this.ctx) return;
    const L = this.ctx.listener, p = cam.position;
    const f = { x: 0, y: 0, z: -1 }, e = cam.matrixWorld.elements;
    f.x = -e[8]; f.y = -e[9]; f.z = -e[10];
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = f.x; L.forwardY.value = f.y; L.forwardZ.value = f.z;
      L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(f.x, f.y, f.z, 0, 1, 0); }
  }
}
function setPos(p, pos) {
  if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; }
  else p.setPosition(pos.x, pos.y, pos.z);
}

export const audio = new AudioManager();
