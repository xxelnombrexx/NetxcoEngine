// Service worker de Nextco Engine: la app funciona sin conexión (y fuera de Acode, instalada desde
// Chrome). Estrategia "primero la red": mientras desarrollas siempre ves los archivos nuevos; sin red
// usa la copia guardada.
const CACHE = 'nextco-3.10.1';
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);   // se guardan uno a uno: un archivo que falle no deja el caché vacío
    try { const m = await (await fetch('build-manifest.json', { cache: 'no-cache' })).json(); for (const f of ['./', 'build-manifest.json', ...m.files, 'apk/plantilla.apk', 'apk/plantilla.json']) { try { await c.add(new Request(f, { cache: 'no-cache' })); } catch { /* se guarda al usar */ } } } catch { /* sin lista: se guarda al usar */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('nextco-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    try {
      const res = await fetch(r.mode === 'navigate' ? r.url : r, { cache: 'no-cache' });   // revalida: nunca un archivo viejo del caché HTTP
      if (res.ok) { const c = await caches.open(CACHE); c.put(r, res.clone()); }
      return res;
    } catch {
      return (await caches.match(r)) || (await caches.match(r, { ignoreSearch: true })) || (u.pathname.endsWith('/') ? caches.match('./') : Response.error());
    }
  })());
});
