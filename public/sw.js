// Offline support for the venue (conference Wi-Fi is unreliable): static
// assets cache-first; pages and card data network-first with cache
// fallback, so your QR card still opens with no signal.
//
// Two deliberate limits on what gets cached:
//
//   1. Uploaded files (/api/files/) are NEVER cached. Photos would be harmless,
//      but documents are resumes, and a resume sitting in a browser's Cache
//      Storage outlives signing out, survives on a borrowed phone, and is
//      invisible to the person who uploaded it. Unlocked documents are served
//      no-store precisely so they do not linger; caching them here would undo
//      that.
//   2. Everything owner-scoped that IS cached (people, profile, card) is
//      wiped by clearPrivateCaches() on sign-out, because a token-in-URL page
//      would otherwise still render for the next person holding the device.
//
// Bumping CACHE evicts everything the previous version stored, which is how
// entries cached by v1 (including files) disappear on the next visit. v3:
// the GHC matches/plan/directory pages were unlinked, and their cached copies
// would otherwise keep opening offline, showing a cancelled event.
const CACHE = "ghc-connect-v3";

// Owner-scoped pages: cached for offline use, purged on sign-out.
const PRIVATE_PATHS = [/^\/me\//, /^\/people\//, /^\/api\/card$/];
// Public pages: safe to keep until the cache version changes.
const PUBLIC_PATHS = [/^\/$/, /^\/c\//, /^\/about$/];

// Venue Wi-Fi usually does not fail, it hangs: a captive portal or a saturated
// AP holds the socket open until the browser gives up. A plain .catch() never
// fires in that case, so the page just spins. Race every network read against
// a short timer and fall back to the cached copy instead.
const NETWORK_TIMEOUT_MS = 3000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/manifest.webmanifest", "/icon-192.png"])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

// The app posts {type: "clear-private"} on sign-out.
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "clear-private") {
    event.waitUntil(clearPrivateCaches());
  }
});

async function clearPrivateCaches() {
  const cache = await caches.open(CACHE);
  const keys = await cache.keys();
  await Promise.all(
    keys.map((req) => {
      const path = new URL(req.url).pathname;
      return PRIVATE_PATHS.some((re) => re.test(path)) ? cache.delete(req) : Promise.resolve(false);
    })
  );
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Uploaded photos and documents: always straight to the network, never stored.
  if (url.pathname.startsWith("/api/files/")) return;

  // Build assets are content-hashed: cache-first is always safe.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icon-")) {
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => cachePut(req, res)))
    );
    return;
  }

  const cacheable = PRIVATE_PATHS.some((re) => re.test(url.pathname)) || PUBLIC_PATHS.some((re) => re.test(url.pathname));
  if (cacheable) {
    event.respondWith(networkFirst(req));
  }
});

function networkFirst(req) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };

    const timer = setTimeout(async () => {
      const hit = await caches.match(req);
      if (hit) finish(hit); // slow network, usable copy on disk: show it now
    }, NETWORK_TIMEOUT_MS);

    fetch(req)
      .then((res) => {
        clearTimeout(timer);
        finish(cachePut(req, res));
      })
      .catch(async () => {
        clearTimeout(timer);
        const hit = await caches.match(req);
        finish(hit || Response.error());
      });
  });
}

function cachePut(req, res) {
  if (res && res.ok) {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}
