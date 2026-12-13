// Entrega segura de archivos exportados.
// El navegador integrado de Acode (Android WebView) le pasa las descargas al DownloadManager de
// Android, que solo acepta http/https: un enlace blob: hace que Acode se cierre. Por eso aquí NUNCA
// se descarga dentro de un WebView; se ofrecen caminos que sí funcionan: compartir (si existe),
// guardar en Recursos, enviar por el portapapeles a Nextco en Chrome, o abrir Nextco en Chrome.
import { assets } from './assets.js';
import { BRAND } from './brand.js';
import { startSend, startReceive, isOffer, isAnswer, p2pSupported } from './p2p.js';

const UA = navigator.userAgent;
const NATIVE = typeof window !== 'undefined' && window.NextcoNative;
export const ENV = {
  native: !!NATIVE,   // app Android de Nextco (plantilla): guarda e instala con el puente nativo
  webview: !NATIVE && (/; wv\)/.test(UA) || (/Android/.test(UA) && /Version\/\d+\.\d+ Chrome\//.test(UA))),
  get acode() { return this.webview && location.hostname === 'localhost'; },
  canShare(file) { try { return !!navigator.canShare?.({ files: [file] }); } catch { return false; } },
};
export const appURL = () => location.origin + location.pathname.replace(/index\.html$/, '');
const fmtSize = (n) => n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const el = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else e.setAttribute(k, v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
const toast = (t) => window.app?.ui?.toast?.(t, 2600);

function modal(title, body, onClose) {
  const close = () => { wrap.remove(); onClose?.(); };
  const wrap = el('div', { class: 'nx-modal' }, el('div', { class: 'nx-win' },
    el('div', { class: 'titlebar' }, el('button', { class: 'closebox', title: 'Cerrar', onclick: close }), el('span', { class: 'tb-title' }, el('b', {}, title))),
    el('div', { class: 'nx-body' }, body)));
  wrap.addEventListener('pointerdown', (e) => { if (e.target === wrap) close(); });
  document.body.append(wrap);
  return close;
}
export async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; } catch { /* sin permiso: método antiguo */ }
  const ta = el('textarea', { style: 'position:fixed;left:-9999px;top:0' }); ta.value = t; document.body.append(ta); ta.select();
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } ta.remove(); return ok;
}
// descarga directa: solo fuera de un WebView
function download(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}

/** Muestra el centro de entrega. Devuelve: 'descargado' | 'compartido' | 'guardado' | 'portapapeles' | 'cerrado' */
export function deliver(blob, name, { saved = false, note = '', apk = false } = {}) {
  return new Promise((resolve) => {
    let result = 'cerrado';
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    const done = (r) => { result = r; close(); };
    const btn = (label, sub, fn, cls = '') => el('button', { class: 'nx-opt ' + cls, onclick: fn }, el('b', {}, label), el('small', {}, sub));
    const opts = [];
    if (ENV.native) {
      if (apk || /\.apk$/i.test(name)) opts.push(btn('📲 Instalar ahora', 'Abre el instalador de Android con esta app', async () => { const r = await nativeSend(blob, name, 'install'); if (r === 'ok') { toast('Sigue los pasos del instalador'); done('instalado'); } else if (r === 'permiso') toast('Permite "Instalar apps desconocidas" para Nextco y vuelve a tocar Instalar', 5000); else toast(r, 5000); }, 'main'));
      opts.push(btn('💾 Guardar en Descargas', 'Queda en Descargas › Nextco', async () => { const r = await nativeSend(blob, name, 'save'); if (r.startsWith('error')) toast(r, 5000); else { toast('Guardado en ' + r, 4000); done('descargado'); } }, apk ? '' : 'main'));
    }
    if (!ENV.webview && !ENV.native) opts.push(btn('⬇ Descargar', 'Se guarda en la carpeta Descargas', () => { download(blob, name); done('descargado'); }, 'main'));
    if (ENV.canShare(file)) opts.push(btn('↗ Compartir…', 'Drive, Archivos, WhatsApp, correo…', async () => { try { await navigator.share({ files: [file], title: name }); done('compartido'); } catch (e) { if (e?.name !== 'AbortError') toast('No se pudo compartir'); } }, ENV.webview ? 'main' : ''));
    if (!saved) opts.push(btn('💾 Guardar en Recursos', 'Queda en Recursos › Exportados de este navegador', async () => { try { await assets.add(file, 'Exportados'); toast('Guardado en Recursos › Exportados'); done('guardado'); } catch (e) { toast('No se pudo guardar: ' + e.message); } }));
    if (p2pSupported() && !ENV.native) opts.push(btn('⚡ Pasar directo a otra app', 'Para la app de Nextco o Chrome en este celular: 2 códigos y listo, sin importar el tamaño', () => { close(); result = null; sendDirect(blob, name).then(r => resolve(r)); }, ENV.webview && !ENV.canShare(file) ? 'main' : ''));
    if (!ENV.native) opts.push(btn('📋 Enviar por portapapeles', blob.size > 3e6 ? `En partes (~${Math.ceil(blob.size * 1.37 / PART)}): mejor usa "Pasar directo"` : 'En partes, para pegarlo en Nextco abierto en Chrome', () => { close(); sendByClipboard(blob, name).then(r => resolve(r)); result = null; }));
    if (ENV.webview) opts.push(btn('🌐 Abrir Nextco en Chrome', 'Ahí sí se puede descargar e instalar como app', () => { close(); showOpenInChrome(); result = null; }));
    const warn = ENV.webview ? el('div', { class: 'nx-warn' }, el('b', {}, 'Este navegador no puede guardar archivos.'), ' Es el navegador integrado de Acode (WebView de Android): una descarga aquí cierra Acode. Usa una de estas opciones.') : null;
    const close = modal('Exportar archivo', [el('div', { class: 'nx-file' }, el('b', {}, name), el('small', {}, fmtSize(blob.size) + (note ? ' · ' + note : ''))), warn, el('div', { class: 'nx-opts' }, opts)], () => { if (result !== null) resolve(result); });
  });
}

// ---------------- puente con la app Android (android/…/MainActivity.java) ----------------
async function nativeSend(blob, name, mode) {
  const N = window.NextcoNative, id = N.fileBegin(name), u8 = new Uint8Array(await blob.arrayBuffer()), STEP = 384 * 1024;
  for (let i = 0; i < u8.length; i += STEP) {
    let s = ''; const part = u8.subarray(i, i + STEP);
    for (let k = 0; k < part.length; k += 0x8000) s += String.fromCharCode.apply(null, part.subarray(k, k + 0x8000));
    if (!N.fileAppend(id, btoa(s))) return 'error: no se pudo escribir el archivo';
    if (i % (STEP * 8) === 0) await new Promise(r => setTimeout(r, 0));
  }
  return mode === 'install' ? N.fileInstall(id) : N.fileSave(id, name, blob.type || '');
}
if (NATIVE) {
  window.nxNativeEvent = (type, status, msg) => { if (type === 'install') toast(status === 'ok' ? 'App instalada ✔' : 'No se instaló' + (msg ? ': ' + msg : ''), 4000); };
  // botón Atrás de Android: cierra ventanas, sale del juego… y si no hay nada, deja la app en segundo plano
  window.nxBack = () => {
    const m = document.querySelector('.nx-modal'); if (m) { m.querySelector('.closebox')?.click(); return true; }
    const a = window.app; if (!a) return false;
    if (a.playing) {
      if (a.play?.fsm?.is('pausa')) { a.play.resume(); return true; }
      if (a.play?.fsm?.is('jugando') && (!a.player || a.play.canvas.hasState('pausa'))) { a.play.pause(); return true; }
      if (!a.player) { a.stopPlay(); return true; }
      return false;   // juego publicado sin pantalla de pausa: Atrás deja la app en segundo plano
    }
    if (a.hub?.open) return false;
    return false;
  };
}

export function showOpenInChrome() {
  const url = appURL();
  modal('Abrir Nextco en Chrome', [
    el('p', {}, 'En Chrome, Nextco puede descargar archivos, compartirlos e instalarse como app propia (funciona sin conexión, aunque cierres Acode).'),
    el('ol', { class: 'nx-steps' },
      el('li', {}, 'Copia esta dirección: ', el('code', {}, url)),
      el('li', {}, 'Pégala en Chrome (con el servidor de Acode encendido la primera vez).'),
      el('li', {}, 'Menú ⋮ › "Instalar app" o "Agregar a la pantalla principal".'),
      el('li', {}, 'Para llevar tus proyectos: aquí usa ', el('b', {}, 'Archivo › Exportar proyecto completo › Enviar por portapapeles'), ' y en Chrome ', el('b', {}, 'Hub › Recibir'), '.')),
    el('div', { class: 'nx-opts' }, el('button', { class: 'nx-opt main', onclick: async () => toast(await copyText(url) ? 'Dirección copiada' : 'Cópiala a mano') }, el('b', {}, '📋 Copiar dirección'), el('small', {}, url))),
  ]);
}

// ---------------- transferencia directa (WebRTC local) ----------------
function progressBar() { const fill = el('div', { class: 'nx-fill' }); const box = el('div', { class: 'nx-prog' }, fill); box.set = (f) => { fill.style.width = Math.round(f * 100) + '%'; }; return box; }
// lee el portapapeles al volver a esta app (ahorra tocar "Pegar"); si no hay permiso, no pasa nada
function onReturn(fn) { const h = () => { if (document.visibilityState === 'visible') navigator.clipboard?.readText?.().then(fn).catch(() => {}); }; document.addEventListener('visibilitychange', h); window.addEventListener('focus', h); return () => { document.removeEventListener('visibilitychange', h); window.removeEventListener('focus', h); }; }

export async function sendDirect(blob, name) {
  const status = el('b', {}, 'Preparando…'), prog = progressBar();
  const ta = el('textarea', { class: 'nx-paste', rows: 2, placeholder: 'Si no se pega solo: mantén presionado aquí › Pegar la respuesta' });
  const copyBtn = el('button', { class: 'nx-opt main', disabled: '' }, el('b', {}, '1 · 📋 Copiar código de conexión'), el('small', {}, 'Preparando…'));
  const pasteBtn = el('button', { class: 'nx-opt' }, el('b', {}, '3 · 📥 Pegar respuesta'), el('small', {}, 'El código que te dio la otra app'));
  let tx = null, accepted = false, stop = () => {};
  const accept = async (t) => {
    if (accepted || !tx || !isAnswer(t)) { if (t && !isAnswer(t) && !isOffer(t) && t.length > 4) toast('Eso no es la respuesta de Nextco'); return; }
    accepted = true; ta.value = '';
    try { await tx.accept(t); } catch (e) { accepted = false; toast('Respuesta no válida: ' + e.message); }
  };
  return new Promise(async (resolve) => {
    const close = modal('Pasar directo a otra app', [
      el('div', { class: 'nx-file' }, el('b', {}, name), el('small', {}, fmtSize(blob.size))),
      el('ol', { class: 'nx-steps' },
        el('li', {}, 'Toca ', el('b', {}, 'Copiar código de conexión'), '.'),
        el('li', {}, 'Abre la otra app de Nextco (la instalada, o Chrome) › ', el('b', {}, 'Hub › 📥 Recibir'), ' › Pegar. Te dará un código de respuesta: cópialo.'),
        el('li', {}, 'Vuelve aquí y toca ', el('b', {}, 'Pegar respuesta'), '. El archivo pasa solo; deja esta pantalla abierta hasta que termine.')),
      el('div', { class: 'nx-opts' }, copyBtn, pasteBtn), ta,
      el('div', { class: 'nx-file' }, status, prog)], () => { stop(); if (!accepted) tx?.close(); resolve('directo'); });
    try {
      tx = await startSend(blob, name, { onStatus: (t) => { status.textContent = t; }, onProgress: (f) => prog.set(f) });
    } catch (e) { status.textContent = 'Este navegador no permite la conexión directa: usa el portapapeles'; return; }
    status.textContent = 'Esperando la respuesta…';
    copyBtn.removeAttribute('disabled'); copyBtn.lastChild.textContent = `${tx.code.length} letras · luego pégalo en la otra app`;
    copyBtn.onclick = async () => { if (await copyText(tx.code)) { copyBtn.firstChild.textContent = '1 · ✓ Código copiado'; } else toast('No se pudo copiar'); };
    pasteBtn.onclick = async () => { try { accept(await navigator.clipboard.readText()); } catch { toast('Sin permiso para leer: pega en el cuadro'); ta.focus(); } };
    ta.addEventListener('input', () => accept(ta.value));
    stop = onReturn((t) => { if (isAnswer(t)) accept(t); });
    tx.finished.then((ok) => { if (ok) { stop(); setTimeout(() => { close(); }, 1200); } });
  });
}

// ---------------- transferencia por portapapeles (en partes) ----------------
// Android limita el portapapeles a ~1 MB por copia: se comprime (gzip) y se divide en partes.
const PART = 300000, TAG = 'NXT1';
async function b64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob); }); }
async function gzip(blob) { return typeof CompressionStream === 'undefined' ? blob : new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).blob(); }
async function gunzip(blob) { return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).blob(); }

export async function sendByClipboard(blob, name) {
  const data = await b64(await gzip(blob)), id = Math.random().toString(36).slice(2, 8), n = Math.max(1, Math.ceil(data.length / PART));
  const parts = Array.from({ length: n }, (_, i) => `${TAG}|${id}|${i + 1}|${n}|${encodeURIComponent(name)}|${encodeURIComponent(blob.type || '')}|${data.slice(i * PART, (i + 1) * PART)}`);
  return new Promise((resolve) => {
    const rows = parts.map((p, i) => {
      const b = el('button', { class: 'nx-part', onclick: async () => { if (await copyText(p)) { b.classList.add('ok'); b.firstChild.textContent = `✓ Parte ${i + 1} de ${n} copiada`; } else toast('No se pudo copiar: prueba de nuevo'); } }, el('b', {}, `📋 Copiar parte ${i + 1} de ${n}`), el('small', {}, fmtSize(p.length)));
      return b;
    });
    modal('Enviar por portapapeles', [
      el('div', { class: 'nx-file' }, el('b', {}, name), el('small', {}, `${fmtSize(blob.size)} → ${n} parte(s) comprimida(s)`)),
      el('ol', { class: 'nx-steps' }, el('li', {}, 'Abre Nextco en Chrome › Hub › 📥 Recibir.'), el('li', {}, 'Copia aquí una parte, cambia a Chrome y toca "Pegar parte". Repite con cada parte, en cualquier orden.'), el('li', {}, 'Al completar, Chrome lo importa (proyectos) o lo descarga (otros archivos).')),
      el('div', { class: 'nx-parts' }, rows),
    ], () => resolve('portapapeles'));
  });
}

/** Recibe partes pegadas; onFile(blob, name) cuando se completa */
export function receiveByClipboard(onFile) {
  const got = new Map(); let meta = null;
  const status = el('div', { class: 'nx-file' }, el('b', {}, 'Pega el código de conexión o la primera parte'), el('small', {}, 'Cópialo en la otra app de Nextco y pégalo aquí'));
  const ta = el('textarea', { class: 'nx-paste', placeholder: 'O mantén presionado aquí y elige Pegar', rows: 3 });
  const take = async (txt) => {
    txt = (txt || '').trim();
    if (isOffer(txt)) return direct(txt);
    if (!txt.startsWith(TAG + '|')) { if (txt) toast('Eso no es una parte ni un código de Nextco'); return; }
    const f = txt.split('|'), [, id, i, n, nm, type] = f, data = f.slice(6).join('|');
    if (meta && meta.id !== id) { got.clear(); toast('Empezó un envío nuevo'); }
    meta = { id, n: +n, name: decodeURIComponent(nm), type: decodeURIComponent(type) };
    got.set(+i, data);
    status.firstChild.textContent = `${meta.name}: ${got.size} de ${meta.n} parte(s)`;
    status.lastChild.textContent = got.size < meta.n ? `Faltan: ${Array.from({ length: meta.n }, (_, k) => k + 1).filter(k => !got.has(k)).join(', ')}` : 'Completo · procesando…';
    ta.value = '';
    if (got.size === meta.n) {
      const all = Array.from({ length: meta.n }, (_, k) => got.get(k + 1)).join('');
      try {
        const gz = await (await fetch('data:application/octet-stream;base64,' + all)).blob();
        const blob = new Blob([await gunzip(gz)], { type: meta.type });
        close(); onFile(blob, meta.name);
      } catch (e) { toast('Las partes no coinciden: ' + e.message); got.clear(); }
    }
  };
  let rx = null;
  const direct = async (txt) => {
    if (rx) return; ta.value = '';
    const prog = progressBar(), st = el('b', {}, 'Creando la respuesta…');
    status.replaceChildren(st, prog);
    try {
      rx = await startReceive(txt, { onStatus: (t) => { st.textContent = t; }, onProgress: (f) => prog.set(f), onFile: (blob, name) => { setTimeout(() => { close(); onFile(blob, name); }, 600); } });
    } catch (e) { rx = null; st.textContent = 'Código no válido: ' + e.message; return; }
    st.textContent = `${rx.name} (${fmtSize(rx.size)}) · copia la respuesta y pégala en la app que envía`;
    const b = el('button', { class: 'nx-opt main' }, el('b', {}, '📋 Copiar respuesta'), el('small', {}, 'Vuelve a la otra app y toca "Pegar respuesta"'));
    b.onclick = async () => { if (await copyText(rx.code)) b.firstChild.textContent = '✓ Respuesta copiada · vuelve a la otra app'; };
    pasteRow.replaceWith(el('div', { class: 'nx-opts' }, b));
    if (await copyText(rx.code)) b.firstChild.textContent = '✓ Respuesta copiada · vuelve a la otra app';
  };
  ta.addEventListener('input', () => take(ta.value));
  const stopReturn = onReturn((t) => { if (!rx && (isOffer(t) || (t || '').startsWith(TAG + '|'))) take(t); });
  const pasteRow = el('div', { class: 'nx-opts' }, el('button', { class: 'nx-opt main', onclick: async () => { try { take(await navigator.clipboard.readText()); } catch { toast('Sin permiso para leer: pega en el cuadro'); ta.focus(); } } }, el('b', {}, '📋 Pegar'), el('small', {}, 'Un código de "Pasar directo" o una parte del portapapeles')));
  const close = modal('Recibir', [status, pasteRow, ta,
    el('p', { class: 'nx-dim' }, `Desde otra copia de ${BRAND.product} en este celular: "Pasar directo a otra app" o "Enviar por portapapeles". Al volver aquí se pega solo si diste permiso.`)], () => stopReturn());
}
