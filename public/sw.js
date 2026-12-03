// ExeBrowser service worker — offline-first static asset and Wine filesystem cache.
//
// The worker caches visited same-origin assets/pages and assembles the default
// Wine root from static chunks. /64/* and /apps/* are excluded because they
// have their own isolation/runtime behavior. /api/* stays untouched except for
// the one static Wine ZIP URL handled below.
//
// // Bump this when cache behavior changes. The separate content-addressed Wine
// filesystem cache is deliberately preserved across worker updates.
const CACHE = "exebrowser-shell-v5";
const ROOT_ZIP_PATH = "/api/fs/fullWine1.7.55-v8.zip";
const ROOT_MANIFEST_PATH = "/fs-parts/manifest.json";
const OFFLINE_URL = "/offline/index.html";

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(async c => {
        // Seed the app page and its offline fallback. Other same-origin assets
        // are cached automatically as the user visits/loads them.
        await Promise.allSettled([
          c.add(new Request(OFFLINE_URL, { cache: "reload" })),
          c.add(new Request("/", { cache: "reload" }))
        ]);
      })
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k.startsWith("exebrowser-shell-")).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function prepareRootZip() {
  const manifestCacheName = "exebrowser-filesystem-manifest-v1";
  const manifestCache = await caches.open(manifestCacheName);
  let manifestResponse;
  try {
    const networkManifest = await fetch(ROOT_MANIFEST_PATH, { cache: "no-cache" });
    if (networkManifest.ok) {
      await manifestCache.put(ROOT_MANIFEST_PATH, networkManifest.clone());
      manifestResponse = networkManifest;
    } else {
      manifestResponse = await manifestCache.match(ROOT_MANIFEST_PATH);
      if (!manifestResponse) throw new Error("Wine filesystem manifest unavailable (HTTP " + networkManifest.status + ").");
    }
  } catch (error) {
    manifestResponse = await manifestCache.match(ROOT_MANIFEST_PATH);
    if (!manifestResponse) throw new Error("Wine filesystem manifest is not cached and the network is unavailable: " + error.message);
  }
  if (!manifestResponse) throw new Error("Wine filesystem manifest is unavailable.");
  const manifest = await manifestResponse.json();
  if (manifest.version !== 1 || !Array.isArray(manifest.parts) || !manifest.parts.length ||
      !Number.isSafeInteger(manifest.size) || manifest.size <= 0 ||
      typeof manifest.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(manifest.sha256) ||
      manifest.parts.reduce((sum, part) => sum + (Number(part && part.size) || 0), 0) !== manifest.size) {
    throw new Error("Wine filesystem manifest is invalid.");
  }

  const filesystemCacheName = "exebrowser-filesystem-" + manifest.sha256.toLowerCase();
  const cache = await caches.open(filesystemCacheName);
  // Retain only the current content-addressed filesystem cache.
  const oldCaches = await caches.keys();
  await Promise.all(oldCaches.filter(name => name.startsWith("exebrowser-filesystem-") && name !== filesystemCacheName && name !== manifestCacheName).map(name => caches.delete(name)));

  // Cache one bounded part at a time; completed parts survive reloads.
  for (const part of manifest.parts) {
    if (!part || typeof part.name !== "string" || !/^[a-zA-Z0-9._-]+\.bin$/.test(part.name) ||
        !Number.isSafeInteger(part.size) || part.size <= 0) {
      throw new Error("Wine filesystem manifest contains an invalid part.");
    }
    const partUrl = new URL("/fs-parts/" + part.name, self.location.origin).href;
    if (await cache.match(partUrl)) continue;
    const response = await fetch(partUrl);
    if (!response.ok) throw new Error("Could not download " + part.name + " (HTTP " + response.status + ").");
    const declared = Number(response.headers.get("Content-Length"));
    if (declared && declared !== part.size) throw new Error("Incorrect size for " + part.name + ".");
    await cache.put(partUrl, response);
  }

  const headers = new Headers({
    "Content-Type": "application/zip",
    "Content-Length": String(manifest.size),
    "Cache-Control": "no-store"
  });
  let index = 0, reader = null, total = 0;
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        while (true) {
          if (!reader) {
            if (index >= manifest.parts.length) {
              if (total !== manifest.size) throw new Error("Assembled ZIP size does not match its manifest.");
              controller.close();
              return;
            }
            const part = manifest.parts[index++];
            const partUrl = new URL("/fs-parts/" + part.name, self.location.origin).href;
            const response = await cache.match(partUrl);
            if (!response || !response.body) throw new Error("A cached filesystem part is missing: " + part.name);
            reader = response.body.getReader();
          }
          const item = await reader.read();
          if (item.done) {
            reader = null;
            continue;
          }
          total += item.value.byteLength;
          controller.enqueue(item.value);
          return;
        }
      } catch (error) {
        controller.error(error);
      }
    }
  }), { status: 200, headers });
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Assemble the default Wine filesystem from static chunks. The completed
  // chunks are cached separately, so this remains usable without the network.
  if (url.pathname === ROOT_ZIP_PATH) {
    event.respondWith(prepareRootZip().catch(error => new Response(
      "Wine filesystem unavailable: " + error.message,
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } }
    )));
    return;
  }

  // Leave cross-origin-isolated apps, game frames, and dynamic API routes
  // alone. Everything else same-origin is cached for faster/offline revisits.
  if (/^\/(64|apps|api)\//.test(url.pathname)) return;
  if (req.headers.has("range")) return;

  const cachePromise = caches.open(CACHE);
  const responsePromise = cachePromise.then(async cache => {
    const cached = await cache.match(req);
    const cacheControl = cached && (cached.headers.get("Cache-Control") || "");
    // Long-lived immutable assets are cache-first. Short-lived app code and
    // documents are network-first so a deployment is never pinned stale.
    if (cached && /immutable|max-age=31536000/i.test(cacheControl)) return cached;
    try {
      const response = await fetch(req);
      if (response.ok && response.type === "basic" &&
          !/no-store/i.test(response.headers.get("Cache-Control") || "")) {
        await cache.put(req, response.clone());
      }
      return response;
    } catch (error) {
      if (cached) return cached;
      throw error;
    }
  });

  event.respondWith(responsePromise.catch(async error => {
    if (req.mode === "navigate") {
      const cache = await cachePromise;
      return (await cache.match("/")) || (await cache.match(OFFLINE_URL)) || new Response(
        "<!doctype html><title>Offline</title><p>You are offline.</p>",
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } }
      );
    }
    throw error;
  }));
});
