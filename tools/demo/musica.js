// Música y ambiente de la demo, sintetizados aquí mismo y guardados como WAV en Recursos.
// Escala pentatónica japonesa (hirajōshi) con tres capas: koto punteado, shakuhachi (soplo) y un
// tambor taiko suave. Son archivos cortos en bucle: en un celular pesan poco y no necesitan internet.
import { assets } from '../../js/core/assets.js';

const SR = 22050;

/** cuerda punteada tipo koto: ataque duro y cola que decae */
function koto(out, inicio, freq, dur, vol = 0.5) {
  const n = Math.min(out.length - inicio, Math.floor(dur * SR));
  if (n <= 0) return;
  // cuerda de Karplus-Strong: ruido en un buffer circular que se promedia (suena a cuerda)
  const L = Math.max(2, Math.round(SR / freq)), buf = new Float32Array(L);
  for (let i = 0; i < L; i++) buf[i] = Math.random() * 2 - 1;
  let p = 0;
  for (let i = 0; i < n; i++) {
    const v = (buf[p] + buf[(p + 1) % L]) * 0.5 * 0.996;
    buf[p] = v; p = (p + 1) % L;
    const env = Math.exp(-i / SR * 2.6);
    out[inicio + i] += v * env * vol;
  }
}
/** flauta de bambú: seno con aire y vibrato */
function shakuhachi(out, inicio, freq, dur, vol = 0.22) {
  const n = Math.min(out.length - inicio, Math.floor(dur * SR));
  let fase = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, k = i / n;
    const vib = 1 + Math.sin(t * 2 * Math.PI * 4.5) * 0.006 * Math.min(1, t * 2);
    fase += (freq * vib) / SR;
    const aire = (Math.random() * 2 - 1);
    lp += (aire - lp) * 0.08;
    const env = Math.min(1, k * 7) * Math.min(1, (1 - k) * 5);
    out[inicio + i] += (Math.sin(fase * 2 * Math.PI) * 0.8 + lp * 0.35) * env * vol;
  }
}
/** golpe grave de taiko */
function taiko(out, inicio, vol = 0.5) {
  const n = Math.min(out.length - inicio, Math.floor(0.55 * SR));
  let fase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, f = 92 * Math.exp(-t * 7) + 46;
    fase += f / SR;
    const env = Math.exp(-t * 6.5);
    out[inicio + i] += (Math.sin(fase * 2 * Math.PI) * 0.9 + (Math.random() * 2 - 1) * 0.18 * Math.exp(-t * 30)) * env * vol;
  }
}

const WAV = (data) => {
  const n = data.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const txt = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  txt(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); txt(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, SR, true); v.setUint32(28, SR * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  txt(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, data[i])) * 32767, true);
  return new Blob([buf], { type: 'audio/wav' });
};
/** suaviza el principio y el final para que el bucle no haga "clic" */
function bucle(out) {
  const f = Math.floor(SR * 0.12);
  for (let i = 0; i < f; i++) { const k = i / f; out[i] *= k; out[out.length - 1 - i] *= k; }
  let max = 0; for (const v of out) max = Math.max(max, Math.abs(v));
  if (max > 0) for (let i = 0; i < out.length; i++) out[i] = out[i] / max * 0.86;
  return out;
}

// hirajōshi sobre re: re, mi, fa, la, si♭
const ESCALA = [293.66, 329.63, 349.23, 440.00, 466.16];
const nota = (grado, octava = 0) => ESCALA[((grado % 5) + 5) % 5] * Math.pow(2, octava + Math.floor(grado / 5));

/** tema del santuario: 24 s en bucle, lento y con aire */
export function temaKagura() {
  const dur = 24, out = new Float32Array(SR * dur);
  const frase = [0, 2, 1, 4, 3, 2, 0, -1];
  for (let c = 0; c < 8; c++) {
    const t0 = c * 3;
    koto(out, Math.floor(t0 * SR), nota(frase[c], -1), 3.2, 0.55);                       // bajo
    koto(out, Math.floor((t0 + 0.75) * SR), nota(frase[c] + 2, 0), 2.2, 0.32);
    if (c % 2 === 0) koto(out, Math.floor((t0 + 1.5) * SR), nota(frase[c] + 4, 0), 2, 0.22);
    if (c % 4 === 0) taiko(out, Math.floor(t0 * SR), 0.5);
    if (c === 2 || c === 6) shakuhachi(out, Math.floor((t0 + 0.4) * SR), nota(frase[c] + 3, 0), 2.4, 0.2);
  }
  shakuhachi(out, Math.floor(17 * SR), nota(2, 0), 3.4, 0.18);
  return WAV(bucle(out));
}
/** ambiente del bosque: viento entre el bambú y una campanilla lejana */
export function vientoBambu() {
  const dur = 12, out = new Float32Array(SR * dur);
  let lp = 0, lp2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR, r = Math.random() * 2 - 1;
    lp += (r - lp) * 0.05; lp2 += (lp - lp2) * 0.05;
    const soplo = 0.45 + 0.4 * Math.sin(t * 0.55) + 0.15 * Math.sin(t * 1.7);
    out[i] = lp2 * soplo * 1.6;
  }
  // cañas que chocan
  for (let k = 0; k < 9; k++) {
    const i0 = Math.floor((0.6 + Math.random() * (dur - 1.5)) * SR), f = 360 + Math.random() * 420;
    for (let i = 0; i < SR * 0.22; i++) {
      const t = i / SR, env = Math.exp(-t * 26);
      out[i0 + i] += Math.sin(t * f * 2 * Math.PI) * env * 0.12;
    }
  }
  return WAV(bucle(out));
}

export async function guardarMusica(carpeta = 'Audio de la demo') {
  const m = await assets.add(new File([temaKagura()], 'kagura_tema.wav', { type: 'audio/wav' }), carpeta);
  const v = await assets.add(new File([vientoBambu()], 'kagura_bambu.wav', { type: 'audio/wav' }), carpeta);
  return { tema: 'asset:' + m.id, viento: 'asset:' + v.id, temaId: m.id, vientoId: v.id };
}
