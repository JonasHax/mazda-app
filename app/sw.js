// Caches the app's own files so it opens full-screen and offline. Map tiles, routes,
// weather and Spotify always go to the network.
var CACHE = 'mazda-app-v2';
var SHELL = [
  './', 'index.html', 'app.css', 'manifest.json', 'config.js',
  'js/net.js', 'js/geo.js', 'js/vehicle.js', 'js/nav.js', 'js/map.js', 'js/weather.js', 'js/music.js', 'js/spotify.js', 'js/channel.js', 'js/app.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'
];
self.addEventListener('install', function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); }).catch(function () {}));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { return k === CACHE ? null : caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  var url = e.request.url;
  // Only our own files come from the cache; everything else (tiles, APIs) is live.
  if (url.indexOf(self.registration.scope) !== 0) return;
  e.respondWith(
    caches.match(e.request).then(function (hit) {
      return hit || fetch(e.request).then(function (res) {
        if (res && res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, copy); }); }
        return res;
      });
    })
  );
});
