const CACHE = "pennywise-v27";
const ASSETS = ["app.html", "index.html", "app.js", "report.js", "features.js", "accounts.js", "upcoming.js", "pots.js", "goals.js", "sms.js", "i18n.js", "i18n-landing.js", "styles.css", "design.css", "public.css", "icons.js", "icon.svg", "favicon.ico", "favicon.svg", "favicon-32.png", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "manifest.webmanifest", "fonts/inter-Regular.woff2", "fonts/inter-Medium.woff2", "fonts/inter-SemiBold.woff2", "fonts/inter-Bold.woff2", "fonts/inter-ExtraBold.woff2", "fonts/noto-arabic-Regular.woff2", "fonts/noto-arabic-Bold.woff2"];
// "reload" skips the browser's HTTP cache, so a new version never installs yesterday's files.
self.addEventListener("install", event => { event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS.map(url => new Request(url, { cache: "reload" })))).then(() => self.skipWaiting())); });
self.addEventListener("activate", event => { event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  // Network first, always asking the server (GitHub Pages lets browsers keep pages for 10 minutes otherwise),
  // so an update shows the next time the app opens; fall back to the saved copy when offline.
  event.respondWith(fetch(event.request.url, { cache: "no-cache", credentials: "same-origin" }).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE).then(cache => cache.put(event.request, copy)); }
    return response;
  }).catch(() => caches.match(event.request, { ignoreSearch: true })));
});
