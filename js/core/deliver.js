// Entrega segura de archivos exportados.
// El navegador integrado de Acode (Android WebView) le pasa las descargas al DownloadManager de
// Android, que solo acepta http/https: un enlace blob: hace que Acode se cierre. Por eso aquí NUNCA
// se descarga dentro de un WebView; se ofrecen caminos que sí funcionan: compartir (si existe),
// guardar en Recursos, enviar por el portapapeles a Nextco en Chrome, o abrir Nextco en Chrome.
import { assets } from './assets.js';
import { BRAND } from './brand.js';

const UA = navigator.userAgent;
export const ENV = {
  webview: /; wv\)/.test(UA) || (/Android/.test(UA) && /Version\/\d+\.\d+ Chrome\//.test(UA)),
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
export function deliver(blob, name, { saved = false, note = '' } = {}) {
  return new Promise((resolve) => {
    let result = 'cerrado';
    const file = new File([blob], name, { type: blob.type || 'application/octet-stream' });
    const done = (r) => { result = r; close(); };
    const btn = (label, sub, fn, cls = '') => el('button', { class: 'nx-opt ' + cls, onclick: fn }, el('b', {}, label), el('small', {}, sub));
    const opts = [];
    if (!ENV.webview) opts.push(btn('⬇ Descargar', 'Se guarda en la carpeta Descargas', () => { download(blob, name); done('descargado'); }, 'main'));
    if (ENV.canShare(file)) opts.push(btn('↗ Compartir…', 'Drive, Archivos, WhatsApp, correo…', async () => { try { await navigator.share({ files: [file], title: name }); done('compartido'); } catch (e) { if (e?.name !== 'AbortError') toast('No se pudo compartir'); } }, ENV.webview ? 'main' : ''));
    if (!saved) opts.push(btn('💾 Guardar en Recursos', 'Queda en Recursos › Exportados de este navegador', async () => { try { await assets.add(file, 'Exportados'); toast('Guardado en Recursos › Exportados'); done('guardado'); } catch (e) { toast('No se pudo guardar: ' + e.message); } }));
    opts.push(btn('📋 Enviar por portapapeles', 'En partes, para pegarlo en Nextco abierto en Chrome', () => { close(); sendByClipboard(blob, name).then(r => resolve(r)); result = null; }));
    if (ENV.webview) opts.push(btn('🌐 Abrir Nextco en Chrome', 'Ahí sí se puede descargar e instalar como app', () => { close(); showOpenInChrome(); result = null; }));
    const warn = ENV.webview ? el('div', { class: 'nx-warn' }, el('b', {}, 'Este navegador no puede guardar archivos.'), ' Es el navegador integrado de Acode (WebView de Android): una descarga aquí cierra Acode. Usa una de estas opciones.') : null;
    const close = modal('Exportar archivo', [el('div', { class: 'nx-file' }, el('b', {}, name), el('small', {}, fmtSize(blob.size) + (note ? ' · ' + note : ''))), warn, el('div', { class: 'nx-opts' }, opts)], () => { if (result !== null) resolve(result); });
  });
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
  const status = el('div', { class: 'nx-file' }, el('b', {}, 'Esperando la primera parte…'), el('small', {}, 'Copia una parte en el otro navegador y pégala aquí'));
  const ta = el('textarea', { class: 'nx-paste', placeholder: 'O mantén presionado aquí y elige Pegar', rows: 3 });
  const take = async (txt) => {
    txt = (txt || '').trim(); if (!txt.startsWith(TAG + '|')) { if (txt) toast('Eso no es una parte de Nextco'); return; }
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
  ta.addEventListener('input', () => take(ta.value));
  const close = modal('Recibir por portapapeles', [status,
    el('div', { class: 'nx-opts' }, el('button', { class: 'nx-opt main', onclick: async () => { try { take(await navigator.clipboard.readText()); } catch { toast('Sin permiso para leer: pega en el cuadro'); ta.focus(); } } }, el('b', {}, '📋 Pegar parte'), el('small', {}, 'Lee el portapapeles'))),
    ta, el('p', { class: 'nx-dim' }, `Viene de "Enviar por portapapeles" en otro navegador con ${BRAND.product}.`)]);
}
