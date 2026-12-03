# /64/ — experimental 64-bit Wine64 runtime

This page runs the 64-bit Boxedwine/Wine64 WebAssembly build. It is separate
from the 32-bit emulator at the site root.

## Static Cloudflare Pages deployment

The binary payloads are intentionally not committed to Git. The Pages build
runs `scripts/build-wine64-runtime.mjs`, which:

- Downloads the matching `boxedwine64.js` + `boxedwine64.wasm` from the
  upstream Boxedwine64 public Pages build.
- Downloads the public `rootfs-pages` release from
  `andrewnakas/Boxedwine64`.
- Verifies release asset sizes and SHA-256 digests.
- Splits the wasm and all three rootfs archives into content-hash-named 20 MiB
  parts, below Cloudflare Pages' per-file upload limit.
- Writes manifests consumed by the launcher and the /64 service worker.

No Pages Functions, Worker proxy, or local-only binary upload is required.
The checked-in launcher uses lazy Wine ZIP mounting by default: it requests
small byte ranges as DLLs are needed rather than downloading the whole 205 MB
Wine archive up front.

## Offline behavior

The /64-scoped service worker:

- Assembles the split wasm into the normal `boxedwine64.wasm` response expected
  by Emscripten.
- Caches wasm parts and the small rootfs archives.
- Caches each successfully fetched Wine ZIP byte range, so DLLs already used
  can be loaded again offline.
- Keeps the COOP/COEP response headers required by the pthreads/SharedArrayBuffer
  build.

The first visit still needs a network connection to fetch the runtime and
initial system files. Subsequent visits reuse cached files/ranges. Unrequested
Wine DLLs are intentionally not downloaded just to fill the cache.

## Local build / deploy

Run `npm run build` from the repository root, then deploy the `public`
directory to Cloudflare Pages. The build downloads the 64-bit payloads into
`public/64/`; those generated binary files remain ignored by Git.
