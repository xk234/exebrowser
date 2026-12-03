/*! coi-serviceworker v0.1.7 — https://github.com/gzuidhof/coi-serviceworker (MIT)
 *
 * Why it's here: the wasm64-mt build needs SharedArrayBuffer (pthreads/Workers),
 * which browsers only expose to *cross-origin-isolated* pages — i.e. pages served
 * with `Cross-Origin-Opener-Policy: same-origin` + `Cross-Origin-Embedder-Policy:
 * require-corp`. GitHub Pages cannot set response headers, so locally we use
 * `node server.mjs` (which DOES set them) but on Pages there's no server hook.
 *
 * This service worker fills that gap entirely client-side: on first load it
 * registers itself and reloads once; thereafter it intercepts every same-origin
 * fetch and re-emits the response with COOP/COEP (and adds CORP: same-origin to
 * subresources) so the page becomes cross-origin-isolated. Because ALL our rootfs
 * assets (including the split wine64.zip parts) are same-origin on Pages, the SW
 * can re-header them and COEP require-corp is satisfied without any cross-origin
 * fetch. Load this BEFORE the Emscripten module script in the page.
 */
/* eslint-disable */
let coepCredentialless = false;
if (typeof window === 'undefined') {
    self.addEventListener("install", () => self.skipWaiting());
    self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

    self.addEventListener("message", (ev) => {
        if (!ev.data) {
            return;
        } else if (ev.data.type === "deregister") {
            self.registration
                .unregister()
                .then(() => self.clients.matchAll())
                .then((clients) => clients.forEach((client) => client.navigate(client.url)));
        } else if (ev.data.type === "coepCredentialless") {
            coepCredentialless = ev.data.value;
        }
    });

    const BW64_CACHE = "boxedwine64-offline-v3";
    const BW64_MANIFEST_CACHE = "boxedwine64-manifests-v3";

    function addIsolationHeaders(response) {
        if (!response || response.status === 0) return response;
        const headers = new Headers(response.headers);
        headers.set("Cross-Origin-Embedder-Policy",
            coepCredentialless ? "credentialless" : "require-corp");
        headers.set("Cross-Origin-Resource-Policy", "same-origin");
        headers.set("Cross-Origin-Opener-Policy", "same-origin");
        return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers
        });
    }

    async function readManifest(url) {
        const cache = await caches.open(BW64_MANIFEST_CACHE);
        let response;
        try {
            const network = await fetch(url, { cache: "no-cache" });
            if (network.ok) {
                await cache.put(url, network.clone());
                response = network;
            } else {
                response = await cache.match(url);
                if (!response) throw new Error("manifest HTTP " + network.status);
            }
        } catch (error) {
            response = await cache.match(url);
            if (!response) throw new Error("manifest unavailable: " + error.message);
        }
        return response.json();
    }

    async function assembleWasm64(requestUrl) {
        const manifestUrl = new URL("boxedwine64.wasm.manifest.json", self.registration.scope).href;
        const manifest = await readManifest(manifestUrl);
        const requestedHash = new URL(requestUrl).searchParams.get("v");
        // Emscripten's locateFile() supplies the JS-pinned wasm hash as ?v=.
        // Refuse to instantiate a different manifest's binary if caches/CDN
        // ever hand us a mixed deployment.
        if (requestedHash && requestedHash.toLowerCase() !== String(manifest.sha256 || "").toLowerCase()) {
            throw new Error("WASM version mismatch: page requested " + requestedHash +
                " but the deployed manifest is " + manifest.sha256);
        }
        if (!Number.isSafeInteger(manifest.totalBytes) || manifest.totalBytes <= 0 ||
            !Array.isArray(manifest.parts) || !manifest.parts.length ||
            !Array.isArray(manifest.partSizes) || manifest.partSizes.length !== manifest.parts.length ||
            manifest.partSizes.reduce((sum, size) => sum + size, 0) !== manifest.totalBytes ||
            typeof manifest.sha256 !== "string" || !/^[a-f0-9]{64}$/i.test(manifest.sha256)) {
            throw new Error("boxedwine64.wasm manifest is invalid");
        }

        const cache = await caches.open(BW64_CACHE + "-" + manifest.sha256.toLowerCase());
        for (let i = 0; i < manifest.parts.length; i++) {
            const part = manifest.parts[i];
            if (typeof part !== "string" || !/^[a-zA-Z0-9._-]+\.part[0-9]+$/.test(part)) {
                throw new Error("Invalid wasm chunk name in manifest");
            }
            const partUrl = new URL(part, self.registration.scope).href;
            if (await cache.match(partUrl)) continue;
            const response = await fetch(partUrl);
            if (!response.ok) throw new Error("WASM chunk " + part + " returned HTTP " + response.status);
            const declared = Number(response.headers.get("Content-Length"));
            if (declared && declared !== manifest.partSizes[i]) {
                throw new Error("WASM chunk size mismatch for " + part);
            }
            await cache.put(partUrl, response);
        }

        let index = 0, reader = null, total = 0;
        const body = new ReadableStream({
            async pull(controller) {
                try {
                    while (true) {
                        if (!reader) {
                            if (index >= manifest.parts.length) {
                                if (total !== manifest.totalBytes) throw new Error("Assembled WASM size mismatch");
                                controller.close();
                                return;
                            }
                            const partUrl = new URL(manifest.parts[index++], self.registration.scope).href;
                            const response = await cache.match(partUrl);
                            if (!response || !response.body) throw new Error("Cached WASM chunk is missing");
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
        });
        return new Response(body, {
            status: 200,
            headers: {
                "Content-Type": "application/wasm",
                "Content-Length": String(manifest.totalBytes),
                "Cache-Control": "no-store",
                "Cross-Origin-Resource-Policy": "same-origin"
            }
        });
    }

    async function cachedRangeResponse(request) {
        const range = request.headers.get("Range");
        const keyUrl = new URL(request.url);
        keyUrl.searchParams.set("__bw64_range", range);
        const key = new Request(keyUrl.href, { method: "GET" });
        const rangeCache = await caches.open("boxedwine64-range-cache-v4");
        const fullCache = await caches.open(BW64_CACHE);

        function makePartial(bytes, start, end, total, sourceHeaders) {
            const headers = new Headers({
                "Content-Type": sourceHeaders.get("Content-Type") || "application/octet-stream",
                "Content-Length": String(bytes.byteLength),
                "Content-Range": "bytes " + start + "-" + end + "/" + total,
                "Accept-Ranges": "bytes",
                "Cache-Control": "public, max-age=31536000, immutable",
                "Cross-Origin-Resource-Policy": "same-origin"
            });
            return addIsolationHeaders(new Response(bytes, { status: 206, headers }));
        }

        function parseRange(value, total) {
            const match = /^bytes=(\\d*)-(\\d*)$/.exec(value || "");
            if (!match || (!match[1] && !match[2])) return null;
            let start, end;
            if (!match[1]) {
                const suffix = Number(match[2]);
                if (!Number.isSafeInteger(suffix) || suffix <= 0) return null;
                start = Math.max(0, total - suffix);
                end = total - 1;
            } else {
                start = Number(match[1]);
                end = match[2] ? Number(match[2]) : total - 1;
            }
            if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
                start < 0 || end < start || start >= total) return null;
            return { start, end: Math.min(end, total - 1) };
        }

        async function fromFullResponse(response) {
            const bytes = await response.arrayBuffer();
            const parsed = parseRange(range, bytes.byteLength);
            if (!parsed) {
                return new Response(null, {
                    status: 416,
                    headers: { "Content-Range": "bytes */" + bytes.byteLength }
                });
            }
            const slice = bytes.slice(parsed.start, parsed.end + 1);
            return makePartial(slice, parsed.start, parsed.end, bytes.byteLength, response.headers);
        }

        const cachedRange = await rangeCache.match(key);
        if (cachedRange) {
            const bytes = await cachedRange.arrayBuffer();
            const contentRange = cachedRange.headers.get("X-BW64-Content-Range") || "";
            const match = /^bytes (\\d+)-(\\d+)\\/(\\d+)$/.exec(contentRange);
            if (match) return makePartial(bytes, Number(match[1]), Number(match[2]), Number(match[3]), cachedRange.headers);
        }

        // Prefer a previously downloaded complete chunk. Cloudflare Pages may
        // answer Range requests with HTTP 200 (full object) instead of 206;
        // slicing that cached object here gives Boxedwine the 206 it requires.
        const cachedFull = await fullCache.match(new Request(request.url, { method: "GET" }));
        if (cachedFull) return fromFullResponse(cachedFull);

        const response = await fetch(request);
        if (response.status === 206) {
            const contentRange = response.headers.get("Content-Range");
            if (contentRange) {
                const bytes = await response.clone().arrayBuffer();
                const storedHeaders = new Headers({
                    "Content-Type": response.headers.get("Content-Type") || "application/octet-stream",
                    "Content-Length": String(bytes.byteLength),
                    "X-BW64-Content-Range": contentRange
                });
                await rangeCache.put(key, new Response(bytes, { status: 200, headers: storedHeaders }));
            }
            return addIsolationHeaders(response);
        }

        if (response.status === 200) {
            // Cache the whole <=20 MiB chunk once. This is also the fallback
            // for the final, shorter chunk when the static host ignores Range.
            await fullCache.put(new Request(request.url, { method: "GET" }), response.clone());
            return fromFullResponse(response);
        }
        return addIsolationHeaders(response);
    }

    self.addEventListener("fetch", function (event) {
        const request = event.request;
        if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
        const url = new URL(request.url);

        if (url.pathname === new URL("boxedwine64.wasm", self.registration.scope).pathname) {
            event.respondWith(assembleWasm64(request.url).then(addIsolationHeaders).catch(error => {
                console.error("Boxedwine64 WASM assembly failed:", error);
                return new Response("Boxedwine64 WASM unavailable: " + error.message, {
                    status: 503,
                    headers: { "Content-Type": "text/plain; charset=utf-8" }
                });
            }));
            return;
        }

        // Cache individual byte ranges from the lazy Wine ZIP. Cache API cannot
        // store native 206 responses, so each range is stored as a synthetic 200
        // under a range-specific key and reconstructed as 206 on a cache hit.
        if (request.headers.has("Range")) {
            event.respondWith(cachedRangeResponse(request).catch(error => {
                console.error("Boxedwine64 range fetch failed:", error);
                return new Response("Wine filesystem range unavailable: " + error.message, {
                    status: 503,
                    headers: { "Content-Type": "text/plain; charset=utf-8" }
                });
            }));
            return;
        }

        event.respondWith((async () => {
            const cache = await caches.open(BW64_CACHE);
            const cached = await cache.match(request);
            const immutable = /\.part[0-9]+$/.test(url.pathname) ||
                url.pathname.endsWith("/boxedwine64.js") ||
                url.pathname.endsWith("/boxedwine.css");
            if (cached && immutable) return addIsolationHeaders(cached);

            try {
                const response = await fetch(request);
                if (response.ok && response.type === "basic") {
                    await cache.put(request, response.clone());
                }
                return addIsolationHeaders(response);
            } catch (error) {
                if (cached) return addIsolationHeaders(cached);
                if (request.mode === "navigate") {
                    return new Response("<!doctype html><title>Offline</title><p>64-bit ExeBrowser is offline and this page has not been cached yet.</p>", {
                        status: 503,
                        headers: { "Content-Type": "text/html; charset=utf-8" }
                    });
                }
                throw error;
            }
        })());
    });

} else {
    (() => {
        const reloadedBySelf = window.sessionStorage.getItem("coiReloadedBySelf");
        window.sessionStorage.removeItem("coiReloadedBySelf");
        const coepDegrading = (reloadedBySelf == "coepdegrade");

        // You can customize the behavior of this script through a global `coi` variable.
        const coi = {
            shouldRegister: () => !reloadedBySelf,
            shouldDeregister: () => false,
            coepCredentialless: () => true,
            coepDegrade: () => true,
            doReload: () => window.location.reload(),
            quiet: false,
            ...window.coi
        };

        const n = navigator;
        const controlling = n.serviceWorker && n.serviceWorker.controller;

        // Record the failure if the page is served by serviceWorker.
        if (controlling && !window.crossOriginIsolated) {
            window.sessionStorage.setItem("coiCoepHasFailed", "true");
        }
        const coepHasFailed = window.sessionStorage.getItem("coiCoepHasFailed");

        if (controlling) {
            // Reload only on the first failure.
            const reloadToDegrade = coi.coepDegrade() && !(
                coepDegrading || window.crossOriginIsolated
            );
            n.serviceWorker.controller.postMessage({
                type: "coepCredentialless",
                value: (reloadToDegrade || coepHasFailed && coi.coepDegrade())
                    ? false
                    : coi.coepCredentialless(),
            });
            if (reloadToDegrade) {
                !coi.quiet && console.log("Reloading page to degrade COEP.");
                window.sessionStorage.setItem("coiReloadedBySelf", "coepdegrade");
                coi.doReload("coepdegrade");
            }

            if (coi.shouldDeregister()) {
                n.serviceWorker.controller.postMessage({ type: "deregister" });
            }
        }

        // Even when Cloudflare Pages already supplies COOP/COEP, install this
        // more-specific /64/ worker: it assembles split wasm and caches rootfs
        // chunks. A root-scope PWA worker may already control the page, so check
        // the controller script rather than just controller presence.
        const ownWorkerPath = new URL(window.document.currentScript.src).pathname;
        const controllerPath = controlling ? new URL(controlling.scriptURL).pathname : "";
        if (window.crossOriginIsolated === true && n.serviceWorker &&
            controllerPath !== ownWorkerPath &&
            !window.sessionStorage.getItem("coi64ScopedWorkerReloaded")) {
            n.serviceWorker.register(window.document.currentScript.src).then((registration) => {
                const reloadForScope = () => {
                    if (!registration.active) return;
                    window.sessionStorage.setItem("coi64ScopedWorkerReloaded", "1");
                    window.location.reload();
                };
                if (registration.active) {
                    reloadForScope();
                } else {
                    const worker = registration.installing || registration.waiting;
                    if (worker) worker.addEventListener("statechange", () => {
                        if (worker.state === "activated") reloadForScope();
                    });
                }
            }).catch((err) => {
                !coi.quiet && console.error("64-bit offline worker failed to register:", err);
            });
            return;
        }
        if (controllerPath === ownWorkerPath) {
            window.sessionStorage.removeItem("coi64ScopedWorkerReloaded");
        }

        // If we're already coi: do nothing. Perhaps it's due to this script doing its job, or COOP/COEP are
        // already set from the origin server. Also if the browser has no notion of crossOriginIsolated, just give up here.
        if (window.crossOriginIsolated !== false || !coi.shouldRegister()) return;

        if (!window.isSecureContext) {
            !coi.quiet && console.log("COOP/COEP Service Worker not registered, a secure context is required.");
            return;
        }

        // In some environments (e.g. Firefox private mode) this won't be available
        if (!n.serviceWorker) {
            !coi.quiet && console.error("COOP/COEP Service Worker not registered, perhaps due to private mode.");
            return;
        }

        n.serviceWorker.register(window.document.currentScript.src).then(
            (registration) => {
                !coi.quiet && console.log("COOP/COEP Service Worker registered", registration.scope);

                registration.addEventListener("updatefound", () => {
                    !coi.quiet && console.log("Reloading page to make use of updated COOP/COEP Service Worker.");
                    window.sessionStorage.setItem("coiReloadedBySelf", "updatefound");
                    coi.doReload();
                });

                // If the registration is active, but it's not controlling the page
                if (registration.active && !n.serviceWorker.controller) {
                    !coi.quiet && console.log("Reloading page to make use of COOP/COEP Service Worker.");
                    window.sessionStorage.setItem("coiReloadedBySelf", "notcontrolling");
                    coi.doReload();
                }
            },
            (err) => {
                !coi.quiet && console.error("COOP/COEP Service Worker failed to register:", err);
            }
        );
    })();
}
