// Service worker de Nextco Engine: la app funciona sin conexión (y fuera de Acode, instalada desde
// Chrome). Estrategia "primero la red": mientras desarrollas siempre ves los archivos nuevos; sin red
// usa la copia guardada.
const CACHE = 'nextco-2.3.1';
self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    try { const m = await (await fetch('build-manifest.json', { cache: 'no-cache' })).json(); await c.addAll(['./', ...m.files]); } catch { /* sin lista: se guarda al usar */ }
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
