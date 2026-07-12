// Offline support for the venue (conference Wi-Fi is unreliable): static
// assets cache-first; pages and plan/card data network-first with cache
// fallback, so your matches, plan, and QR card still open with no signal.
const CACHE = "ghc-connect-v1";
const OFFLINE_PATHS = [/^\/$/, /^\/matches\//, /^\/plan\//, /^\/me\//, /^\/c\//, /^\/directory/, /^\/api\/plan/, /^\/api\/card/, /^\/api\/files\//, /^\/api\/directory\//];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/manifest.webmanifest", "/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Build assets are content-hashed: cache-first is always safe.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icon-")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => cachePut(req, res)))
    );
    return;
  }

  if (OFFLINE_PATHS.some((re) => re.test(url.pathname))) {
    // Network-first: fresh when online, cached copy when the venue Wi-Fi dies.
    event.respondWith(
      fetch(req)
        .then((res) => cachePut(req, res))
        .catch(() => caches.match(req))
    );
  }
});

function cachePut(req, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}
