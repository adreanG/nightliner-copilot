// Offline-Hülle: App-Dateien aus dem Cache, Live-Daten immer aus dem Netz.
const C = 'nightliner-v42';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.json', 'icon.svg', 'vendor/maplibre-gl.js', 'vendor/maplibre-gl.css', 'cams.json', 'sections.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C && !k.startsWith('nl-voices')).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  // KI-Stimme: große Dateien einmal laden und dauerhaft behalten
  if (/\/tts\/.*\.(wasm|data)$/.test(u.pathname)) { e.respondWith(caches.open('nl-voices-v1').then(c => c.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })))); return; }
  e.respondWith(fetch(e.request).then(r => { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request)));
});
