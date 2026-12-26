// Texturas propias de "Camanchaca · la noche larga". Las demás son las de tools/demo2/tex.js.
import { ctx, rng } from '../demo/tex.js';
const S = 128;
/** baldosa de la conservera: blanca, trizada y con mugre en las juntas */
export function baldosa() {
  const [c, x] = ctx(S), r = rng(211), n = 4, q = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const v = r() * 22 - 11; x.fillStyle = `rgb(${142 + v},${152 + v},${146 + v})`; x.fillRect(i * q, j * q, q, q);
    if (r() < 0.25) { x.strokeStyle = 'rgba(40,48,46,0.6)'; x.beginPath(); x.moveTo(i * q + r() * q, j * q); x.lineTo(i * q + r() * q, j * q + q); x.stroke(); }
    x.fillStyle = `rgba(74,66,44,${r() * 0.35})`; x.fillRect(i * q, j * q + q * 0.6, q, q * 0.4);
  }
  x.fillStyle = 'rgba(34,38,36,0.85)'; for (let i = 0; i <= n; i++) { x.fillRect(i * q - 1, 0, 2, S); x.fillRect(0, i * q - 1, S, 2); }
  return c;
}
/** papel mural de la posada, a rayas y despegado */
export function mural() {
  const [c, x] = ctx(S), r = rng(223);
  x.fillStyle = '#6a4a42'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 16) { x.fillStyle = '#7c5a4c'; x.fillRect(i, 0, 8, S); x.fillStyle = 'rgba(214,180,130,0.4)'; x.fillRect(i + 3, 0, 1, S); }
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(40,28,24,${0.05 + r() * 0.18})`; x.beginPath(); x.ellipse(r() * S, r() * S, 4 + r() * 18, 3 + r() * 10, r() * 3, 0, 6.3); x.fill(); }
  for (let i = 0; i < 5; i++) { x.fillStyle = '#a89c86'; const a = r() * S, b = r() * S; x.beginPath(); x.moveTo(a, b); x.lineTo(a + 6 + r() * 12, b + 3); x.lineTo(a + r() * 6, b + 8 + r() * 14); x.fill(); }
  return c;
}
/** tierra apisonada y ripio de la caleta */
export function tierra() {
  const [c, x] = ctx(S), r = rng(227);
  x.fillStyle = '#4b463c'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 1700; i++) { const v = r() * 34 - 17; x.fillStyle = `rgba(${78 + v},${72 + v},${60 + v},0.6)`; x.fillRect(r() * S | 0, r() * S | 0, 1 + r() * 3, 1 + r() * 2); }
  return c;
}
/** letrero de madera pintada */
export function letrero(texto, fondo = '#26333a', tinta = '#d9d2b8') {
  const [c, x] = ctx(256, 64), r = rng(texto.length * 31 + 7);
  x.fillStyle = fondo; x.fillRect(0, 0, 256, 64); x.strokeStyle = tinta; x.lineWidth = 3; x.strokeRect(5, 5, 246, 54);
  x.fillStyle = tinta; x.font = 'bold 30px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texto, 128, 34, 230);
  for (let i = 0; i < 90; i++) { x.fillStyle = fondo; x.globalAlpha = r() * 0.7; x.fillRect(r() * 256, r() * 64, 2 + r() * 9, 1 + r() * 2); } x.globalAlpha = 1;
  return c;
}
