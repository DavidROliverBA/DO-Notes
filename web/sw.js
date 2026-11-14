// Commonplace's service worker (F4): the app opens with no signal. Network first for everything,
// so online you always get the latest; the copy here is used only when the network fails. Notes'
// text and edits offline live in IndexedDB (y-indexeddb, NoteView), not here; this keeps the app
// itself and the reads it needs to start: session, vaults, note lists, note metadata, pictures.
//
// The app's own scripts and styles (/assets/, built by src/assets.ts) have names that carry a hash of
// their contents, so a cached one is always right: they are served from the cache first and only
// fetched on a miss, and the ones a new page no longer names are dropped when it is installed.
//
// Never cached: writes, the live socket, the event stream, AI, search, exports and backups.
// Signing out clears everything this worker stored (web/lib/offline.ts forgetEverything), and
// someone else signing in on this browser clears the cached reads (claimDevice). If API is renamed,
// rename it there too.

const SHELL = "cp-shell-v1";
const API = "cp-api-v1";
const ASSETS = "/assets/";

// GET /api/… reads worth keeping for offline: enough to open a vault and its notes.
const API_KEEP = [
  /^\/api\/session$/,
  /^\/api\/vaults$/,
  /^\/api\/vaults\/\d+\/(notes|tags|folders|types)$/,
  /^\/api\/vaults\/\d+\/notes\/\d+(\/links)?$/,
  /^\/api\/vaults\/\d+\/types\/[^/]+$/,
  /^\/api\/vaults\/\d+\/days\/\d{4}-\d{2}-\d{2}$/,
  /^\/api\/vaults\/\d+\/files$/,
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL);
      const res = await fetch("/", { cache: "no-store" });
      if (!res.ok) return;
      const html = await res.clone().text();
      // The same page again (an update of this worker only) needs no rewriting.
      const before = await cache.match("/");
      if (!before || (await before.text()) !== html) await cache.put("/", res);
      // The page's scripts, styles and icons, as the HTML names them.
      const urls = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => new URL(m[1], self.location.origin)).filter((u) => u.origin === self.location.origin);
      const keep = new Set(["/"]);
      // Scripts name the chunks they load later (the map's layout, the emoji table); those are
      // fetched too, so they work offline. Chunks refer to chunks, so keep going until none are new.
      const queue = [...urls];
      while (queue.length) {
        const u = queue.pop();
        const key = u.pathname + u.search;
        if (keep.has(key)) continue;
        keep.add(key);
        let r = u.pathname.startsWith(ASSETS) ? await cache.match(key) : undefined;
        if (!r) {
          r = await fetch(u, { cache: "no-store" }).catch(() => undefined);
          if (!r?.ok) continue;
          await cache.put(key, r.clone());
        }
        if (u.pathname.startsWith(ASSETS) && u.pathname.endsWith(".js")) {
          for (const m of (await r.text()).matchAll(/chunk-[a-z0-9]+\.js/g)) queue.push(new URL(ASSETS + m[0], self.location.origin));
        }
      }
      // Drop the hashed files this page no longer uses.
      for (const k of await cache.keys()) {
        const p = new URL(k.url).pathname;
        if (p.startsWith(ASSETS) && !keep.has(p)) await cache.delete(k);
      }
    })(),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const k of await caches.keys()) if (k !== SHELL && k !== API) await caches.delete(k);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "forget") event.waitUntil(Promise.all([caches.delete(API), caches.delete(SHELL)]));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.method !== "GET") {
    // Signing out: forget this person's cached reads.
    if (url.pathname === "/api/logout") event.waitUntil(caches.delete(API));
    return;
  }
  // Published sites (F18) are not the app: never served from, or kept in, its caches.
  if (url.pathname.startsWith("/ws/") || url.pathname.startsWith("/p/") || url.pathname === "/sw.js") return;

  if (url.pathname.startsWith("/api/")) {
    if (!API_KEEP.some((r) => r.test(url.pathname))) return;
    event.respondWith(networkFirst(req, API, req.url));
    return;
  }
  // Hashed files never change: the cache answers first.
  if (url.pathname.startsWith(ASSETS)) {
    event.respondWith(cacheFirst(req, url.pathname));
    return;
  }
  // Pages: the app is one page; any path opens the cached shell when offline.
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, SHELL, "/"));
    // A deploy changes the page's files but not this worker, so install doesn't run again: once
    // the new page's own files have had time to arrive, the old version's are dropped.
    event.waitUntil(new Promise((done) => setTimeout(done, 20000)).then(prune).catch(() => {}));
    return;
  }
  event.respondWith(networkFirst(req, SHELL, url.pathname + url.search));
});

async function networkFirst(req, cacheName, key) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(req);
    // Keep good answers only; an error page or a 401 must never become the offline copy.
    if (res.ok && res.type === "basic") await cache.put(key, res.clone());
    // On the Mac, a cloud collection whose cloud can't be reached (F23): offline, like no signal.
    if (res.status === 503 && res.headers.get("X-Cloud-Unreachable")) return (await cache.match(key)) ?? res;
    return res;
  } catch {
    const hit = await cache.match(key);
    if (hit) return hit;
    if (cacheName === API) return new Response(JSON.stringify({ error: "You're offline, and this hasn't been opened on this device yet." }), { status: 503, headers: { "Content-Type": "application/json" } });
    return Response.error();
  }
}

async function cacheFirst(req, key) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.type === "basic") await cache.put(key, res.clone());
  return res;
}

/** Drops the hashed files the stored page no longer uses: those it names, and the chunks they
 *  name in turn, stay. Nothing is dropped unless the page's own files are all here. */
async function prune() {
  const cache = await caches.open(SHELL);
  const page = await cache.match("/");
  if (!page) return;
  const named = [...(await page.text()).matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]);
  if (!named.length) return;
  const keep = new Set();
  const queue = [...named];
  while (queue.length) {
    const key = queue.pop();
    if (keep.has(key)) continue;
    const hit = await cache.match(key);
    if (!hit) {
      if (named.includes(key)) return; // the new page hasn't finished arriving: leave everything
      continue;
    }
    keep.add(key);
    if (key.endsWith(".js")) for (const m of (await hit.text()).matchAll(/chunk-[a-z0-9]+\.js/g)) queue.push(ASSETS + m[0]);
  }
  for (const k of await cache.keys()) {
    const p = new URL(k.url).pathname;
    if (p.startsWith(ASSETS) && !keep.has(p)) await cache.delete(k);
  }
}
