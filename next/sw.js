// Minimal service worker: caches the app shell so it opens fast.
// Music and lyrics always come live from the internet.
const V = "btl-next-202701012326", SHELL = ["./", "index.html", "style.css", "stage.css", "fonts/inter-500.woff2", "fonts/inter-700.woff2", "fonts/inter-800.woff2", "fonts/inter-900-italic.woff2", "songs.js", "songs-choices.js", "songs-kids.js", "songs-xmas.js", "songs-club.js", "songs-eighties.js", "songs-rock.js", "songs-screen.js", "songs-country.js", "songs-hiphop.js", "songs-punk.js", "songs-onehit.js", "songs-kidspop.js", "songs-cartoons.js", "songs-toons.js", "songs-from.js", "songs-levels.js", "songs-rewrite.js", "videos.js", "art/roster.js?r=2", "art.js", "looks.js", "trivia.js", "apple.js", "intro.js", "intro.css", "songs-apple.js", "beta/", "beta/index.html", "beta/config.js", "beta/manifest.webmanifest", "net.js", "common.js", "tv.js", "phone.js", "vendor/peerjs.min.js", "vendor/qrcode.js", "manifest.webmanifest", "icon-192.png"];
// Always ask the server for fresh files ("no-cache" revalidates), so a reopen never shows an old version.
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" }))))); self.skipWaiting(); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith("btl-next") && k !== V).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener("fetch", e => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin) return;
  // pictures never change within a version: keep them once downloaded (a new version starts its cache afresh). Not the
  // character list (art/roster.js): it changes with the game, so it comes fresh like the code (an old one had no kid pictures)
  if (u.pathname.includes("/art/") && !u.pathname.endsWith(".js")) {
    e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; })));
    return;
  }
  // network first, so updates show up right away; cache when offline
  e.respondWith(fetch(e.request, { cache: "no-cache" }).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
