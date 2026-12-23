// Offline cache aplikace. Při změně souborů zvyš verzi.
const CACHE = 'rezistor-v21';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'analyzer.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
// síť napřed (ať se projeví aktualizace), cache jako záloha offline
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    // no-cache: vždy se zeptat serveru (GitHub Pages jinak drží starou verzi až 10 minut)
    fetch(e.request, { cache: 'no-cache' })
      .then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return r; })
      // bez sítě: uložená verze (i pro adresu s ?parametry), jinak běžná chyba sítě
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || Response.error()))
  );
});
