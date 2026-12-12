// Transferencia directa entre dos copias de Nextco en el mismo celular (por ejemplo Acode → app
// instalada desde Chrome). Cada app guarda sus datos por separado y el navegador de Acode no puede
// descargar, así que se abre un canal WebRTC local: solo se copian y pegan dos códigos cortos
// (oferta y respuesta) y el archivo viaja directo, sin internet ni servidores.
const OFFER = 'NXO1|', ANSWER = 'NXA1|', CHUNK = 64 * 1024;

async function pack(obj) {
  const s = JSON.stringify(obj);
  if (typeof CompressionStream === 'undefined') return 'j' + btoa(unescape(encodeURIComponent(s)));
  const b = await new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
  let bin = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return 'g' + btoa(bin);
}
async function unpack(str) {
  const t = str[0], d = str.slice(1).replace(/\s+/g, '');
  if (t === 'j') return JSON.parse(decodeURIComponent(escape(atob(d))));
  const bin = atob(d), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return JSON.parse(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
}
function gathered(pc, ms = 4000) {
  return new Promise((res) => {
    if (pc.iceGatheringState === 'complete') return res();
    const t = setTimeout(res, ms);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } });
  });
}
export const isOffer = (t) => typeof t === 'string' && t.trim().startsWith(OFFER);
export const isAnswer = (t) => typeof t === 'string' && t.trim().startsWith(ANSWER);
export const p2pSupported = () => typeof RTCPeerConnection !== 'undefined';

/** Emisor: crea la oferta. Devuelve { code, accept(answerText), close } y avisa el progreso. */
export async function startSend(blob, name, { onStatus = () => {}, onProgress = () => {} } = {}) {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const ch = pc.createDataChannel('nextco', { ordered: true });
  ch.binaryType = 'arraybuffer';
  let done;
  const finished = new Promise((r) => { done = r; });
  ch.onopen = async () => {
    onStatus('Conectado · enviando…');
    ch.send(JSON.stringify({ name, type: blob.type || '', size: blob.size }));
    ch.bufferedAmountLowThreshold = 1 << 20;
    let off = 0;
    while (off < blob.size) {
      if (ch.readyState !== 'open') return onStatus('Se cortó la conexión');
      if (ch.bufferedAmount > 4 << 20) { await new Promise((r) => { ch.onbufferedamountlow = r; }); continue; }
      ch.send(await blob.slice(off, off + CHUNK).arrayBuffer());
      off += CHUNK; onProgress(Math.min(1, off / blob.size));
    }
    ch.send(JSON.stringify({ end: true }));
  };
  ch.onmessage = (e) => { if (typeof e.data === 'string' && JSON.parse(e.data).ok) { onStatus('✓ Recibido en la otra app'); done(true); setTimeout(() => pc.close(), 500); } };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { onStatus('No se pudo conectar'); done(false); } };
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  const code = OFFER + await pack({ sdp: pc.localDescription.sdp, name, size: blob.size });
  return {
    code, finished,
    async accept(text) {
      const a = await unpack(text.trim().slice(ANSWER.length));
      await pc.setRemoteDescription({ type: 'answer', sdp: a.sdp });
      onStatus('Conectando…');
    },
    close: () => pc.close(),
  };
}

/** Receptor: toma la oferta pegada, devuelve { code (respuesta), name, size } y entrega el archivo con onFile */
export async function startReceive(text, { onFile, onStatus = () => {}, onProgress = () => {} }) {
  const o = await unpack(text.trim().slice(OFFER.length));
  const pc = new RTCPeerConnection({ iceServers: [] });
  pc.ondatachannel = ({ channel: ch }) => {
    ch.binaryType = 'arraybuffer';
    let head = null, parts = [], got = 0;
    ch.onopen = () => onStatus('Conectado · recibiendo…');
    ch.onmessage = (e) => {
      if (typeof e.data === 'string') {
        const m = JSON.parse(e.data);
        if (m.end) { const blob = new Blob(parts, { type: head?.type || '' }); parts = []; ch.send(JSON.stringify({ ok: true })); onStatus('✓ Recibido'); onFile(blob, head?.name || o.name); setTimeout(() => pc.close(), 1500); }
        else head = m;
        return;
      }
      parts.push(e.data); got += e.data.byteLength; onProgress(head ? got / head.size : 0);
    };
  };
  pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') onStatus('No se pudo conectar'); };
  await pc.setRemoteDescription({ type: 'offer', sdp: o.sdp });
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { code: ANSWER + await pack({ sdp: pc.localDescription.sdp }), name: o.name, size: o.size, close: () => pc.close() };
}
