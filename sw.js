// Minimal service worker: caches the app shell so it opens fast.
// Music and lyrics always come live from the internet.
const V = "btl-v16", SHELL = ["./", "index.html", "style.css", "songs.js", "songs-choices.js", "songs-kids.js", "songs-xmas.js", "avatars.js", "net.js", "common.js", "tv.js", "phone.js", "vendor/peerjs.min.js", "vendor/qrcode.js", "manifest.webmanifest", "icon-192.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // network first, so updates show up right away; cache when offline
  e.respondWith(fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
