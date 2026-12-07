// Garde l'app sur l'appareil pour qu'elle s'ouvre même sans internet.
// Changer VERSION à chaque mise à jour : les appareils téléchargent alors la nouvelle version.
const VERSION = 'cucina-web-1.1-2';
const FILES = ['./', "css/app.css", "img/apple-touch-icon.png", "img/favicon.png", "img/icon-192.png", "img/moma.png", "index.html", "js/app.js", "js/db.js", "js/editor.js", "js/exchange.js", "js/icons.js", "js/images.js", "js/model.js", "js/print.js", "js/reorder.js", "js/scaler.js", "js/shopping.js", "js/textparser.js", "js/ui.js", "js/vendor/hooks.module.js", "js/vendor/htm.module.js", "js/vendor/preact.module.js", "manifest.webmanifest"];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Réseau d'abord (pour recevoir les mises à jour), sinon la copie gardée sur l'appareil.
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request, { ignoreSearch: true }).then((hit) => hit || caches.match('./'))),
  );
});
