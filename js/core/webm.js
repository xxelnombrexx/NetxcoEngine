// Video WebM a partir de fotogramas (v3.14).
// Usa el codificador de video del navegador (WebCodecs, VP8) y arma el archivo WebM a
// mano: cada fotograma lleva su tiempo exacto, así que el video dura lo que debe aunque
// el celular tarde en renderizar cada cuadro. Con fondo transparente intenta guardar el
// alfa (VP8 con canal alfa, como lo leen los navegadores); si no se puede, avisa.

export function videoDisponible() { return typeof VideoEncoder === 'function' && typeof VideoFrame === 'function'; }

// ---------------------------------------------------------------- EBML mínimo
const enc = new TextEncoder();
function vint(n) {   // tamaño de elemento
  for (let L = 1; L <= 8; L++) {
    if (n < Math.pow(2, 7 * L) - 1) {
      const b = new Uint8Array(L); let v = n;
      for (let i = L - 1; i >= 0; i--) { b[i] = v & 0xff; v = Math.floor(v / 256); }
      b[0] |= 1 << (8 - L); return b;
    }
  }
  throw new Error('tamaño EBML muy grande');
}
const idB = (id) => { const b = []; let v = id; while (v > 0) { b.unshift(v & 0xff); v = Math.floor(v / 256); } return Uint8Array.from(b); };
function uintB(n) { const b = []; let v = n; do { b.unshift(v & 0xff); v = Math.floor(v / 256); } while (v > 0); return Uint8Array.from(b); }
function floatB(x) { const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0, x); return b; }
function junta(partes) { let n = 0; for (const p of partes) n += p.length; const out = new Uint8Array(n); let o = 0; for (const p of partes) { out.set(p, o); o += p.length; } return out; }
function el(id, data) {
  const cuerpo = Array.isArray(data) ? junta(data) : data instanceof Uint8Array ? data : typeof data === 'string' ? enc.encode(data) : typeof data === 'number' && !Number.isInteger(data) ? floatB(data) : uintB(data);
  return junta([idB(id), vint(cuerpo.length), cuerpo]);
}

/** arma el archivo WebM con los bloques codificados */
function armarWebM({ w, h, fps, bloques, alfa }) {
  const durMs = bloques.length ? bloques.at(-1).ts / 1000 + 1000 / fps : 0;
  const cab = el(0x1A45DFA3, [el(0x4286, 1), el(0x42F7, 1), el(0x42F2, 4), el(0x42F3, 8), el(0x4282, 'webm'), el(0x4287, alfa ? 4 : 2), el(0x4285, 2)]);
  const info = el(0x1549A966, [el(0x2AD7B1, 1000000), el(0x4489, durMs + 0.0001), el(0x4D80, 'Nextco Engine'), el(0x5741, 'Nextco Engine')]);
  const video = [el(0xB0, w), el(0xBA, h)]; if (alfa) video.push(el(0x53C0, 1));
  const pista = el(0xAE, [el(0xD7, 1), el(0x73C5, 1), el(0x83, 1), el(0x86, 'V_VP8'), el(0x23E383, Math.round(1e9 / fps)), el(0xE0, video)]);
  const tracks = el(0x1654AE6B, [pista]);
  // grupos (clusters) de hasta ~2 s o desde cada clave
  const clusters = []; let actual = null, t0 = 0;
  for (const b of bloques) {
    const ms = Math.round(b.ts / 1000);
    if (!actual || b.clave || ms - t0 > 2000) { if (actual) clusters.push(el(0x1F43B675, actual)); actual = [el(0xE7, ms)]; t0 = ms; }
    const rel = ms - t0, cabB = new Uint8Array([0x81, (rel >> 8) & 0xff, rel & 0xff, b.clave ? 0x80 : 0x00]);
    if (b.alfa) {   // BlockGroup con el alfa en BlockAdditions
      const block = junta([new Uint8Array([0x81, (rel >> 8) & 0xff, rel & 0xff, 0x00]), b.datos]);
      const add = el(0x75A1, [el(0xA6, [el(0xEE, 1), el(0xA5, b.alfa)])]);
      const grupo = [el(0xA1, block), add]; if (!b.clave) grupo.push(el(0xFB, 0));
      actual.push(el(0xA0, grupo));
    } else actual.push(el(0xA3, junta([cabB, b.datos])));
  }
  if (actual) clusters.push(el(0x1F43B675, actual));
  const seg = junta([info, tracks, ...clusters]);
  return new Blob([cab, idB(0x18538067), vint(seg.length), seg], { type: 'video/webm' });
}

/**
 * Codificador por fotogramas: agregar(canvas) por cada cuadro, después cerrar() → Blob.
 * fondo: color para tapar la transparencia si el alfa no se puede guardar.
 */
export async function crearVideo({ w, h, fps, alfa = false, calidad = 1 }) {
  if (!videoDisponible()) throw new Error('Este navegador no codifica video (sin WebCodecs). Usa la secuencia de PNG o la hoja de sprites.');
  const W = w + (w & 1), H = h + (h & 1);   // VP8 quiere lados pares
  const base = { codec: 'vp8', width: W, height: H, framerate: fps, bitrate: Math.round(Math.min(12e6, Math.max(4e5, W * H * fps * 0.18 * calidad))) };
  let conAlfa = false, cfg = base;
  if (alfa) {
    try { const s = await VideoEncoder.isConfigSupported({ ...base, alpha: 'keep' }); if (s.supported) { cfg = { ...base, alpha: 'keep' }; conAlfa = true; } } catch { /* */ }
  }
  const s = await VideoEncoder.isConfigSupported(cfg);
  if (!s.supported) throw new Error('El codificador de video no acepta ' + W + '×' + H);
  const bloques = []; let error = null;
  const codif = new VideoEncoder({
    output: (chunk, meta) => {
      const datos = new Uint8Array(chunk.byteLength); chunk.copyTo(datos);
      const a = meta?.alphaSideData ? new Uint8Array(meta.alphaSideData instanceof ArrayBuffer ? meta.alphaSideData : meta.alphaSideData.buffer) : null;
      bloques.push({ ts: chunk.timestamp, clave: chunk.type === 'key', datos, alfa: a && a.length ? a : null });
    },
    error: (e) => { error = e; },
  });
  codif.configure(cfg);
  const lienzo = document.createElement('canvas'); lienzo.width = W; lienzo.height = H;
  const cx = lienzo.getContext('2d');
  let n = 0;
  return {
    conAlfa, W, H,
    async agregar(fuente, fondo) {
      if (error) throw error;
      cx.clearRect(0, 0, W, H);
      if (fondo && !conAlfa) { cx.fillStyle = fondo; cx.fillRect(0, 0, W, H); }
      cx.drawImage(fuente, 0, 0);
      const vf = new VideoFrame(lienzo, { timestamp: Math.round((n * 1e6) / fps), duration: Math.round(1e6 / fps), alpha: conAlfa ? 'keep' : 'discard' });
      codif.encode(vf, { keyFrame: n % Math.max(1, Math.round(fps * 2)) === 0 });
      vf.close(); n++;
      if (codif.encodeQueueSize > 4) await new Promise(r => setTimeout(r, 30));   // que la cola no crezca en el celular
    },
    async cerrar() {
      await codif.flush(); codif.close();
      if (error) throw error;
      bloques.sort((a, b) => a.ts - b.ts);
      return armarWebM({ w: W, h: H, fps, bloques, alfa: conAlfa && bloques.some(b => b.alfa) });
    },
    cancelar() { try { codif.close(); } catch { /* */ } },
  };
}
