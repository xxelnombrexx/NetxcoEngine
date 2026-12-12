// ZIP mínimo (escribir y leer) sin librerías: "deflate-raw" nativo del navegador (CompressionStream)
// o sin comprimir. Sirve para paquetes .nextco y para el compilado web.
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
export function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
const enc = new TextEncoder(), dec = new TextDecoder();
export const toU8 = async (d) => d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? enc.encode(d) : new Uint8Array(await d.arrayBuffer());
async function pipe(u8, Stream, mode) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new Stream(mode))).arrayBuffer()); }
const canDeflate = typeof CompressionStream !== 'undefined';
// archivos que ya vienen comprimidos: no vale la pena
const STORED = /\.(png|jpe?g|webp|gif|mp4|webm|ogg|mp3|m4a|glb|zip|kmz|woff2?)$/i;

/** files: [{ name, data (Uint8Array|ArrayBuffer|Blob|string) }] → Blob (application/zip) */
export async function writeZip(files, { onProgress } = {}) {
  const parts = [], central = []; let offset = 0, i = 0;
  const now = new Date(), dt = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xffff, dd = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;
  for (const f of files) {
    const raw = await toU8(f.data), name = enc.encode(f.name), crc = crc32(raw);
    let body = raw, method = 0;
    if (canDeflate && raw.length > 256 && !STORED.test(f.name)) { const z = await pipe(raw, CompressionStream, 'deflate-raw'); if (z.length < raw.length * 0.95) { body = z; method = 8; } }
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, method, true);
    lh.setUint16(10, dt, true); lh.setUint16(12, dd, true); lh.setUint32(14, crc, true); lh.setUint32(18, body.length, true); lh.setUint32(22, raw.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    parts.push(new Uint8Array(lh.buffer), name, body);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(10, method, true);
    ch.setUint16(12, dt, true); ch.setUint16(14, dd, true); ch.setUint32(16, crc, true); ch.setUint32(20, body.length, true); ch.setUint32(24, raw.length, true);
    ch.setUint16(28, name.length, true); ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + body.length;
    onProgress?.(++i, files.length, f.name);
  }
  const csize = central.reduce((n, c) => n + c.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, offset, true);
  return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: 'application/zip' });
}

/** → Map(nombre → Uint8Array) */
export async function readZip(data) {
  const u8 = await toU8(data), v = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = new Map();
  let e = u8.length - 22; while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('No es un archivo ZIP válido');
  const n = v.getUint16(e + 10, true); let p = v.getUint32(e + 16, true);
  for (let i = 0; i < n; i++) {
    if (v.getUint32(p, true) !== 0x02014b50) break;
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true), nl = v.getUint16(p + 28, true), xl = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lo = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
    const start = lo + 30 + v.getUint16(lo + 26, true) + v.getUint16(lo + 28, true), body = u8.subarray(start, start + csize);
    if (!name.endsWith('/')) out.set(name, method === 8 ? await pipe(body, DecompressionStream, 'deflate-raw') : method === 0 ? body.slice() : (() => { throw new Error('Compresión no soportada en ' + name); })());
    p += 46 + nl + xl + cl;
  }
  return out;
}
export const u8text = (u8) => dec.decode(u8);
