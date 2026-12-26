// Uses the latest files when online and the saved copy when offline.
const CACHE = 'orions-belt-v22';
const FILES = ['./', './index.html', './style.css', './core.js', './zip.js', './viz.js', './layout.js', './net.js', './online.js', './secp256k1.js', './app.js', './manifest.webmanifest', './hanken-grotesk.woff2', './tilt-neon.woff2', './favicon.png', './icon-maskable.png', './icon-192.png', './icon-512.png'];
// Only handle this app's own files, so other projects on the same address are left alone.
const OWN = new Set(FILES.map(f => new URL(f, self.registration.scope).href));
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^(songpath|hypnosphere|orions-belt)-/.test(k) && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !OWN.has(e.request.url.split(/[?#]/)[0])) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(e.request, copy))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
