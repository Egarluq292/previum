/* Prévium · service worker: la app abre sin conexión. Los datos van aparte (hoja de Google). */
const CACHE = 'previum-1.5.11';
const ARCHIVOS = [
  './', 'index.html', 'styles.css', 'js/app.js', 'js/importador.js', 'js/google.js', 'js/banco.js', 'js/config.js', 'manifest.webmanifest',
  'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-maskable-512.png', 'iconos/apple-touch-icon.png', 'iconos/favicon.png',
  'vendor/xlsx.full.min.js'
];

self.addEventListener('install', e => {
  // cache: 'reload' para no coger copias viejas de la caché del navegador.
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('previum-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  // Solo se guardan los archivos de la propia app y las fuentes; nunca las llamadas a Google (datos y acceso).
  const propia = url.origin === location.origin;
  const fuente = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!propia && !fuente) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: propia }).then(r => {
    const red = fetch(e.request).then(resp => {
      if (resp && resp.ok && (propia || fuente)) { const copia = resp.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
      return resp;
    }).catch(() => r);
    return r || red;
  }));
});
