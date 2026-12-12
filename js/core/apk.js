// Compilador de APK de Nextco: arma una app Android completa dentro del navegador, sin servidores.
// Parte de una plantilla (apk/plantilla.apk, compilada una vez por GitHub Actions desde android/)
// y la convierte en la app del juego:
//  1. reemplaza assets/www/ por el motor + el juego,
//  2. reescribe el AndroidManifest binario: paquete, nombre, versión, orientación y permisos,
//  3. cambia los íconos,
//  4. arma el zip alineado (zipalign) y lo firma con el esquema APK v2 usando WebCrypto.
// Funciona igual en el navegador y en Node 22 (las pruebas de GitHub Actions lo usan así).
import { readZip, crc32, toU8 } from './zip.js';

export const TEMPLATE_PACKAGE = 'com.nextco.plantilla.juego';
const enc = new TextEncoder(), dec = new TextDecoder();
const subtle = globalThis.crypto.subtle;

// ======================================================================
// AndroidManifest.xml binario (AXML)
// ======================================================================
const RES = { label: 0x01010001, versionCode: 0x0101021b, versionName: 0x0101021c, screenOrientation: 0x0101001e, name: 0x01010003 };
export const ORIENTATION = { libre: 10, horizontal: 6, vertical: 7, sensor: 4 };
const TYPE_STRING = 0x03, TYPE_INT_DEC = 0x10;

function parsePool(buf, off) {
  const v = new DataView(buf.buffer, buf.byteOffset);
  const headerSize = v.getUint16(off + 2, true), size = v.getUint32(off + 4, true);
  const count = v.getUint32(off + 8, true), styles = v.getUint32(off + 12, true), flags = v.getUint32(off + 16, true);
  const strStart = v.getUint32(off + 20, true), styleStart = v.getUint32(off + 24, true);
  const utf8 = !!(flags & 0x100), strings = [];
  for (let i = 0; i < count; i++) {
    let p = off + strStart + v.getUint32(off + headerSize + i * 4, true);
    if (utf8) {
      let n = buf[p++]; if (n & 0x80) p++;                       // largo en caracteres (se ignora)
      let len = buf[p++]; if (len & 0x80) len = ((len & 0x7f) << 8) | buf[p++];
      strings.push(dec.decode(buf.subarray(p, p + len)));
    } else {
      let len = v.getUint16(p, true); p += 2;
      if (len & 0x8000) { len = ((len & 0x7fff) << 16) | v.getUint16(p, true); p += 2; }
      let s = ''; for (let k = 0; k < len; k++) s += String.fromCharCode(v.getUint16(p + k * 2, true));
      strings.push(s);
    }
  }
  const styleBytes = styles ? buf.slice(off + headerSize + count * 4, off + headerSize + count * 4 + styles * 4) : null;
  const styleData = styles ? buf.slice(off + styleStart, off + size) : null;
  return { size, flags, strings, styles, styleBytes, styleData };
}

function buildPool(pool) {
  const utf8 = !!(pool.flags & 0x100), parts = [], offsets = [];
  let pos = 0;
  for (const s of pool.strings) {
    offsets.push(pos);
    let b;
    if (utf8) {
      const bytes = enc.encode(s), chars = s.length;
      const lenField = (n) => n > 0x7f ? [0x80 | (n >> 8), n & 0xff] : [n];
      b = new Uint8Array([...lenField(chars), ...lenField(bytes.length), ...bytes, 0]);
    } else {
      b = new Uint8Array(2 + s.length * 2 + 2); const v = new DataView(b.buffer);
      v.setUint16(0, s.length, true); for (let k = 0; k < s.length; k++) v.setUint16(2 + k * 2, s.charCodeAt(k), true);
    }
    parts.push(b); pos += b.length;
  }
  const strData = new Uint8Array((pos + 3) & ~3); let p = 0; for (const b of parts) { strData.set(b, p); p += b.length; }
  const n = pool.strings.length, headerSize = 28;
  const strStart = headerSize + n * 4 + pool.styles * 4;
  const styleStart = pool.styles ? strStart + strData.length : 0;
  const size = strStart + strData.length + (pool.styles ? pool.styleData.length : 0);
  const out = new Uint8Array(size), v = new DataView(out.buffer);
  v.setUint16(0, 0x0001, true); v.setUint16(2, headerSize, true); v.setUint32(4, size, true);
  v.setUint32(8, n, true); v.setUint32(12, pool.styles, true); v.setUint32(16, pool.flags & ~0x1 /* sin "ordenado" */, true);
  v.setUint32(20, strStart, true); v.setUint32(24, styleStart, true);
  offsets.forEach((o, i) => v.setUint32(headerSize + i * 4, o, true));
  if (pool.styles) out.set(pool.styleBytes, headerSize + n * 4);
  out.set(strData, strStart);
  if (pool.styles) out.set(pool.styleData, styleStart);
  return out;
}

/**
 * Modifica el manifiesto binario.
 * opts: { package, label, versionCode, versionName, orientation (número), dropInstallPermission }
 * Devuelve { data, info } con los valores encontrados (para verificar).
 */
export function patchManifest(axml, opts) {
  const buf = new Uint8Array(axml), v = new DataView(buf.buffer);
  if (v.getUint16(0, true) !== 0x0003) throw new Error('El AndroidManifest de la plantilla no es XML binario');
  const poolOff = v.getUint16(2, true);
  const pool = parsePool(buf, poolOff);
  const S = pool.strings, oldPkg = opts.templatePackage || TEMPLATE_PACKAGE;
  const add = (s) => { const i = S.indexOf(s); if (i >= 0) return i; S.push(s); return S.length - 1; };
  // el mapa de recursos dice qué índice de texto corresponde a qué atributo android:
  let resMap = [];
  const rest = buf.subarray(poolOff + pool.size);
  // 1) textos con el paquete: el propio paquete y permisos/autoridades que empiezan con él
  const newPkg = opts.package || oldPkg;
  for (let i = 0; i < S.length; i++) {
    if (S[i] === oldPkg) S[i] = newPkg;
    else if (S[i].startsWith(oldPkg + '.')) S[i] = newPkg + S[i].slice(oldPkg.length);
    else if (opts.dropInstallPermission && S[i] === 'android.permission.REQUEST_INSTALL_PACKAGES') S[i] = newPkg + '.SIN_INSTALADOR';
  }
  // 2) recorrer los elementos y cambiar atributos (sobre una copia del resto del archivo)
  const body = rest.slice(), bv = new DataView(body.buffer);
  const info = { seen: { permissions: [] } };
  let p = 0, current = '';
  const patches = [];
  while (p + 8 <= body.length) {
    const type = bv.getUint16(p, true), hsz = bv.getUint16(p + 2, true), size = bv.getUint32(p + 4, true);
    if (!size) break;
    if (type === 0x0180) { const n = (size - hsz) / 4; resMap = Array.from({ length: n }, (_, k) => bv.getUint32(p + hsz + k * 4, true)); }
    if (type === 0x0102) {                                         // inicio de elemento
      const ext = p + hsz, nameIdx = bv.getUint32(ext + 4, true);
      current = S[nameIdx];
      const attrStart = bv.getUint16(ext + 8, true), attrSize = bv.getUint16(ext + 10, true), attrCount = bv.getUint16(ext + 12, true);
      for (let a = 0; a < attrCount; a++) {
        const at = ext + attrStart + a * attrSize;
        const aName = bv.getUint32(at + 4, true), res = resMap[aName];
        const set = (dataType, data, raw = 0xffffffff) => patches.push({ at, dataType, data, raw });
        if (current === 'application' && res === RES.label && opts.label != null) { const i = add(opts.label); set(TYPE_STRING, i, i); info.label = opts.label; }
        if (current === 'manifest' && res === RES.versionCode && opts.versionCode != null) { set(TYPE_INT_DEC, opts.versionCode >>> 0); info.versionCode = opts.versionCode; }
        if (current === 'manifest' && res === RES.versionName && opts.versionName != null) { const i = add(String(opts.versionName)); set(TYPE_STRING, i, i); info.versionName = opts.versionName; }
        if (current === 'activity' && res === RES.screenOrientation && opts.orientation != null) { set(TYPE_INT_DEC, opts.orientation | 0); info.orientation = opts.orientation; }
        if (current === 'manifest' && S[aName] === 'package') info.package = S[bv.getUint32(at + 8, true)];
        const dt = body[at + 15], data = bv.getUint32(at + 16, true), seen = info.seen;
        if (current === 'application' && res === RES.label) seen.label = dt === TYPE_STRING ? S[data] : '@' + data.toString(16);
        if (current === 'manifest' && res === RES.versionCode) seen.versionCode = data;
        if (current === 'manifest' && res === RES.versionName) seen.versionName = S[data];
        if (current === 'activity' && res === RES.screenOrientation) seen.orientation = data;
        if (current === 'uses-permission' && res === RES.name) seen.permissions.push(S[data]);
      }
    }
    p += size;
  }
  for (const { at, dataType, data, raw } of patches) {
    bv.setUint32(at + 8, raw, true);                                // rawValue
    bv.setUint16(at + 12, 8, true); body[at + 14] = 0; body[at + 15] = dataType;
    bv.setUint32(at + 16, data, true);
  }
  if (!info.package) throw new Error('No se encontró el paquete en el manifiesto de la plantilla');
  const newPool = buildPool(pool);
  const out = new Uint8Array(poolOff + newPool.length + body.length), ov = new DataView(out.buffer);
  out.set(buf.subarray(0, poolOff)); out.set(newPool, poolOff); out.set(body, poolOff + newPool.length);
  ov.setUint32(4, out.length, true);
  return { data: out, info };
}

// ======================================================================
// ZIP alineado (como zipalign -p 4): los archivos sin comprimir empiezan en múltiplos de 4
// ======================================================================
const STORE_EXT = /\.(png|jpe?g|webp|gif|ogg|mp3|m4a|wav|mp4|webm|glb|zip|nextco|woff2?|arsc)$/i;
async function deflate(u8) { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); }

async function writeAlignedZip(entries, onProgress) {
  const chunks = [], central = [];
  let off = 0, i = 0;
  const DOS_TIME = 0, DOS_DATE = (1 << 5) | 1 | ((2009 - 1980) << 9);   // fecha fija: el mismo juego da el mismo APK
  for (const e of entries) {
    const name = enc.encode(e.name), data = e.data;
    const crc = crc32(data);
    let method = 0, payload = data;
    if (!e.store && !STORE_EXT.test(e.name) && data.length > 64) { const z = await deflate(data); if (z.length < data.length * 0.95) { method = 8; payload = z; } }
    let extraLen = 0;
    if (method === 0) { const dataStart = off + 30 + name.length; extraLen = (4 - (dataStart % 4)) % 4; }
    const h = new Uint8Array(30 + name.length + extraLen), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, method ? 20 : 10, true); v.setUint16(6, 0x0800, true); v.setUint16(8, method, true);
    v.setUint16(10, DOS_TIME, true); v.setUint16(12, DOS_DATE, true); v.setUint32(14, crc, true);
    v.setUint32(18, payload.length, true); v.setUint32(22, data.length, true); v.setUint16(26, name.length, true); v.setUint16(28, extraLen, true);
    h.set(name, 30);
    const c = new Uint8Array(46 + name.length), cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, method ? 20 : 10, true); cv.setUint16(8, 0x0800, true); cv.setUint16(10, method, true);
    cv.setUint16(12, DOS_TIME, true); cv.setUint16(14, DOS_DATE, true); cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true); cv.setUint32(24, data.length, true); cv.setUint16(28, name.length, true);
    cv.setUint32(42, off, true); c.set(name, 46);
    chunks.push(h, payload); central.push(c);
    off += h.length + payload.length;
    if (onProgress && ++i % 25 === 0) onProgress(i, entries.length);
  }
  const cdOff = off, cdLen = central.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22), ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdLen, true); ev.setUint32(16, cdOff, true);
  return { body: concat(chunks), central: concat(central), eocd };
}

function concat(list) {
  const n = list.reduce((s, b) => s + b.length, 0), out = new Uint8Array(n);
  let p = 0; for (const b of list) { out.set(b, p); p += b.length; }
  return out;
}

// ======================================================================
// Firma APK v2 (https://source.android.com/docs/security/features/apksigning/v2)
// ======================================================================
const ALGO_RSA_SHA256 = 0x0103, V2_BLOCK_ID = 0x7109871a, CHUNK = 1 << 20;
const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n >>> 0, true); return b; };
const u64 = (n) => { const b = new Uint8Array(8); const v = new DataView(b.buffer); v.setUint32(0, n % 0x100000000, true); v.setUint32(4, Math.floor(n / 0x100000000), true); return b; };
const lp = (b) => concat([u32(b.length), b]);                       // con prefijo de largo
const sha256 = async (b) => new Uint8Array(await subtle.digest('SHA-256', b));

async function contentDigest(sections) {
  const digests = [];
  for (const s of sections) {
    for (let o = 0; o < s.length; o += CHUNK) {
      const part = s.subarray(o, Math.min(s.length, o + CHUNK));
      digests.push(await sha256(concat([new Uint8Array([0xa5]), u32(part.length), part])));
    }
  }
  return sha256(concat([new Uint8Array([0x5a]), u32(digests.length), ...digests]));
}

// ---------- ASN.1 / X.509 mínimo para un certificado propio ----------
const der = (tag, ...content) => {
  const body = concat(content.map(c => c instanceof Uint8Array ? c : new Uint8Array(c)));
  const n = body.length;
  const len = n < 0x80 ? [n] : n < 0x100 ? [0x81, n] : n < 0x10000 ? [0x82, n >> 8, n & 255] : [0x83, n >> 16, (n >> 8) & 255, n & 255];
  return concat([new Uint8Array([tag, ...len]), body]);
};
const SEQ = (...c) => der(0x30, ...c), SET = (...c) => der(0x31, ...c);
const OID = (s) => { const p = s.split('.').map(Number), out = [40 * p[0] + p[1]]; for (const n of p.slice(2)) { const st = []; let x = n; do { st.unshift(x & 127); x = Math.floor(x / 128); } while (x); st.forEach((b, i) => out.push(i < st.length - 1 ? b | 128 : b)); } return der(0x06, out); };
const INT = (bytes) => der(0x02, bytes[0] & 0x80 ? concat([new Uint8Array([0]), bytes]) : bytes);
const UTF8 = (s) => der(0x0c, enc.encode(s));
const time = (d, gen) => { const z = (n, l = 2) => String(n).padStart(l, '0'); const y = gen ? z(d.getUTCFullYear(), 4) : z(d.getUTCFullYear() % 100); return der(gen ? 0x18 : 0x17, enc.encode(`${y}${z(d.getUTCMonth() + 1)}${z(d.getUTCDate())}${z(d.getUTCHours())}${z(d.getUTCMinutes())}${z(d.getUTCSeconds())}Z`)); };
const SHA256_RSA = SEQ(OID('1.2.840.113549.1.1.11'), new Uint8Array([0x05, 0x00]));
const RSA_ALG = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };

/** Crea una firma nueva (clave RSA 2048 + certificado propio). Se guarda con el proyecto: con la misma firma, las versiones nuevas del juego se instalan encima de las viejas. */
export async function createSigningKey(owner = 'Nextco') {
  const kp = await subtle.generateKey({ ...RSA_ALG, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ['sign', 'verify']);
  const spki = new Uint8Array(await subtle.exportKey('spki', kp.publicKey));
  const name = SEQ(SET(SEQ(OID('2.5.4.3'), UTF8(owner))), SET(SEQ(OID('2.5.4.10'), UTF8('Nextco'))));
  const serial = globalThis.crypto.getRandomValues(new Uint8Array(8)); serial[0] &= 0x7f;
  const tbs = SEQ(der(0xa0, INT(new Uint8Array([2]))), INT(serial), SHA256_RSA, name,
    SEQ(time(new Date(Date.UTC(2026, 0, 1))), time(new Date(Date.UTC(2076, 0, 1)), true)), name, spki);
  const sig = new Uint8Array(await subtle.sign(RSA_ALG, kp.privateKey, tbs));
  const cert = SEQ(tbs, SHA256_RSA, der(0x03, concat([new Uint8Array([0]), sig])));
  return { v: 1, owner, jwk: await subtle.exportKey('jwk', kp.privateKey), spki: b64(spki), cert: b64(cert), created: new Date().toISOString() };
}
const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function signV2({ body, central, eocd }, key) {
  const priv = await subtle.importKey('jwk', key.jwk, RSA_ALG, false, ['sign']);
  const cert = unb64(key.cert), spki = unb64(key.spki);
  const digest = await contentDigest([body, central, eocd]);   // eocd todavía apunta al inicio del bloque (= fin de body)
  const signedData = concat([
    lp(lp(concat([u32(ALGO_RSA_SHA256), lp(digest)]))),          // digests
    lp(lp(cert)),                                                // certificados
    lp(new Uint8Array(0)),                                       // atributos adicionales
  ]);
  const signature = new Uint8Array(await subtle.sign(RSA_ALG, priv, signedData));
  const signer = concat([lp(signedData), lp(lp(concat([u32(ALGO_RSA_SHA256), lp(signature)]))), lp(spki)]);
  const value = lp(lp(signer));
  const pair = concat([u64(4 + value.length), u32(V2_BLOCK_ID), value]);
  const magic = enc.encode('APK Sig Block 42');
  const blockSize = pair.length + 8 + 16;                        // todo menos el primer campo de tamaño
  const block = concat([u64(blockSize), pair, u64(blockSize), magic]);
  const newEocd = eocd.slice(); new DataView(newEocd.buffer).setUint32(16, body.length + block.length, true);
  return concat([body, block, central, newEocd]);
}

// ======================================================================
// Armado completo
// ======================================================================
/**
 * template: bytes de apk/plantilla.apk · tpl: apk/plantilla.json (íconos)
 * files: [{ name: 'index.html' | 'js/…' | 'game/…', data }] → van a assets/www/
 * opts: { package, label, versionCode, versionName, orientation, icons: { [tamaño]: png }, key, editor }
 */
export async function buildApk(template, tpl, files, opts, log = () => {}) {
  log('Leyendo la plantilla Android…');
  const src = await readZip(template);
  if (!src.has('AndroidManifest.xml') || !src.has('classes.dex')) throw new Error('La plantilla APK no es válida');
  const entries = [];
  const iconPaths = new Map((tpl?.icons || []).map(i => [i.path, i.size]));
  log('Escribiendo el manifiesto…');
  const man = patchManifest(src.get('AndroidManifest.xml'), { ...opts, dropInstallPermission: !opts.editor });
  entries.push({ name: 'AndroidManifest.xml', data: man.data });
  for (const [name, data] of src) {
    if (name === 'AndroidManifest.xml' || name.startsWith('assets/www/') || name.startsWith('META-INF/')) continue;
    const size = iconPaths.get(name), icon = size && opts.icons?.[size];
    entries.push({ name, data: icon ? await toU8(icon) : data, store: name === 'resources.arsc' });
  }
  for (const f of files) entries.push({ name: 'assets/www/' + f.name, data: await toU8(f.data) });
  log(`Armando el APK (${entries.length} archivos)…`);
  const zip = await writeAlignedZip(entries, (i, t) => log(`Armando ${i}/${t}`));
  log('Firmando…');
  const apk = await signV2(zip, opts.key);
  return { data: apk, info: man.info };
}

/** Nombre de paquete válido a partir del título: com.nextco.<nombre> */
export function packageFor(title, prefix = 'com.nextco') {
  let s = String(title).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!s) s = 'juego';
  if (/^[0-9]/.test(s)) s = 'j' + s;
  return `${prefix}.${s.slice(0, 40)}`;
}
export const validPackage = (p) => /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(p) && p.length <= 100;
