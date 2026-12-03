#!/usr/bin/env node
// Build the static 64-bit Boxedwine payload for Cloudflare Pages.
//
// The compiled wasm and Wine rootfs are intentionally not committed. Pages
// builds fetch the public upstream wasm64 build + its matching glue, fetch the
// pinned rootfs-pages release, and split every large artifact below Pages'
// per-file limit. The /64/ service worker reassembles the wasm response;
// wine64-launcher.js already reassembles the three ZIPs from their manifests.

import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, readdir, rename, writeFile } from "node:fs/promises";
import { once } from "node:events";
import path from "node:path";

const OUT = path.resolve("public/64");
const CHUNK_BYTES = 20 * 1024 * 1024; // safely below Cloudflare Pages' 25 MiB cap
const PAGES_BASE = process.env.BOXEDWINE64_PAGES_BASE || "https://andrewnakas.github.io/Boxedwine64";
const RELEASE_API = "https://api.github.com/repos/andrewnakas/Boxedwine64/releases/tags/rootfs-pages";

function sha256() { return createHash("sha256"); }

async function fetchOk(url, label) {
  console.log("Fetching " + label + ": " + url);
  const response = await fetch(url, {
    redirect: "follow",
    headers: { "User-Agent": "xk234-exebrowser-static-build" }
  });
  if (!response.ok) {
    throw new Error(label + " returned HTTP " + response.status + " (" + url + ")");
  }
  if (!response.body) throw new Error(label + " returned an empty response body.");
  return response;
}

function digestValue(asset) {
  return typeof asset.digest === "string" && asset.digest.startsWith("sha256:")
    ? asset.digest.slice("sha256:".length).toLowerCase()
    : null;
}

async function cleanParts(name) {
  for (const entry of await readdir(OUT)) {
    if (entry.startsWith(name + ".") && entry.includes(".part")) {
      const candidate = path.join(OUT, entry);
      const { unlink } = await import("node:fs/promises");
      await unlink(candidate);
    }
  }
}

async function writeChunked(name, sources, expectedTotal = null) {
  await cleanParts(name);
  const temporary = [];
  const finalParts = [];
  const wholeHash = sha256();
  let totalBytes = 0;
  let partIndex = 0;
  let partBytes = 0;
  let stream = null;
  let tempPath = null;

  async function beginPart() {
    tempPath = path.join(OUT, name + ".tmp.part" + String(partIndex).padStart(3, "0"));
    stream = createWriteStream(tempPath, { flags: "w" });
    temporary.push(tempPath);
    partBytes = 0;
  }

  async function finishPart() {
    if (!stream) return;
    const current = stream;
    stream = null;
    await new Promise((resolve, reject) => {
      current.once("error", reject);
      current.once("finish", resolve);
      current.end();
    });
    finalParts.push({ tempPath, size: partBytes });
    partIndex++;
    tempPath = null;
  }

  async function writeBytes(value) {
    const bytes = Buffer.from(value);
    let offset = 0;
    while (offset < bytes.length) {
      if (!stream) await beginPart();
      const take = Math.min(CHUNK_BYTES - partBytes, bytes.length - offset);
      const slice = bytes.subarray(offset, offset + take);
      if (!stream.write(slice)) await once(stream, "drain");
      wholeHash.update(slice);
      partBytes += take;
      totalBytes += take;
      offset += take;
      if (partBytes === CHUNK_BYTES) await finishPart();
    }
  }

  try {
    for (const source of sources) {
      const response = source.response || await fetchOk(source.url, source.label || name);
      const sourceHash = sha256();
      let sourceBytes = 0;
      for await (const chunk of response.body) {
        const bytes = Buffer.from(chunk);
        sourceHash.update(bytes);
        sourceBytes += bytes.length;
        await writeBytes(bytes);
      }
      if (source.size != null && sourceBytes !== source.size) {
        throw new Error(source.label + " size mismatch: expected " + source.size + ", got " + sourceBytes);
      }
      const expectedDigest = source.digest || null;
      const actualDigest = sourceHash.digest("hex");
      if (expectedDigest && actualDigest !== expectedDigest) {
        throw new Error(source.label + " SHA-256 mismatch: expected " + expectedDigest + ", got " + actualDigest);
      }
      console.log("  received " + source.label + " (" + sourceBytes.toLocaleString() + " bytes)");
    }

    if (stream) await finishPart();
    if (!totalBytes || !finalParts.length) throw new Error(name + " download was empty.");
    if (expectedTotal != null && totalBytes !== expectedTotal) {
      throw new Error(name + " total size mismatch: expected " + expectedTotal + ", got " + totalBytes);
    }

    const wholeDigest = wholeHash.digest("hex");
    const hashTag = wholeDigest.slice(0, 16);
    const names = [];
    for (let i = 0; i < finalParts.length; i++) {
      const partName = name + "." + hashTag + ".part" + String(i).padStart(3, "0");
      await rename(finalParts[i].tempPath, path.join(OUT, partName));
      names.push(partName);
    }

    const manifest = {
      version: 1,
      name,
      totalBytes,
      chunkBytes: CHUNK_BYTES,
      sha256: wholeDigest,
      parts: names,
      partSizes: finalParts.map(part => part.size)
    };
    await writeFile(path.join(OUT, name + ".manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
    console.log("Built " + name + ": " + totalBytes.toLocaleString() + " bytes in " + names.length + " parts (sha256 " + wholeDigest + ").");
    return manifest;
  } catch (error) {
    if (stream) {
      try { stream.destroy(); } catch (_) {}
    }
    for (const file of temporary) {
      try {
        const { unlink } = await import("node:fs/promises");
        await unlink(file);
      } catch (_) {}
    }
    throw error;
  }
}

async function downloadSmallAsset(name, asset) {
  const response = await fetchOk(asset.browser_download_url, name);
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk);
    chunks.push(bytes);
    size += bytes.length;
  }
  if (size !== asset.size) throw new Error(name + " size mismatch: expected " + asset.size + ", got " + size);
  const expected = digestValue(asset);
  if (expected) {
    const actual = createHash("sha256").update(Buffer.concat(chunks)).digest("hex");
    if (actual !== expected) throw new Error(name + " SHA-256 mismatch.");
  }
  if (size > CHUNK_BYTES) {
    throw new Error(name + " unexpectedly exceeds the direct-file size threshold; split it instead.");
  }
  await writeFile(path.join(OUT, name), Buffer.concat(chunks));
  console.log("Downloaded " + name + " (" + size.toLocaleString() + " bytes).");
}

async function main() {
  await mkdir(OUT, { recursive: true });

  // Pin the glue + wasm pair to one upstream source revision. Query-string
  // cache-busters prevent a Pages/CDN edge from mixing an older JS glue file
  // with a newer wasm binary served under the same stable filenames.
  const revisionResponse = await fetch("https://api.github.com/repos/andrewnakas/Boxedwine64/commits/master", {
    headers: { "User-Agent": "xk234-exebrowser-static-build", "Accept": "application/vnd.github+json" }
  });
  if (!revisionResponse.ok) throw new Error("Could not resolve upstream Boxedwine64 revision: HTTP " + revisionResponse.status);
  const upstreamRevision = (await revisionResponse.json()).sha;
  if (typeof upstreamRevision !== "string" || !/^[a-f0-9]{40}$/i.test(upstreamRevision)) {
    throw new Error("Upstream Boxedwine64 revision response was invalid.");
  }
  const assetVersion = "?v=" + upstreamRevision;
  const jsResponse = await fetchOk(PAGES_BASE + "/boxedwine64.js" + assetVersion, "upstream boxedwine64.js");
  const jsChunks = [];
  let jsSize = 0;
  const jsHash = sha256();
  for await (const chunk of jsResponse.body) {
    const bytes = Buffer.from(chunk);
    jsChunks.push(bytes);
    jsHash.update(bytes);
    jsSize += bytes.length;
    if (jsSize > CHUNK_BYTES) throw new Error("boxedwine64.js exceeds the 20 MiB direct-file limit.");
  }
  if (!jsSize) throw new Error("upstream boxedwine64.js was empty.");
  const jsSha256 = jsHash.digest("hex");
  await writeFile(path.join(OUT, "boxedwine64.js"), Buffer.concat(jsChunks));
  console.log("Updated boxedwine64.js (" + jsSize.toLocaleString() + " bytes, sha256 " + jsSha256 + ").");

  const wasmManifest = await writeChunked("boxedwine64.wasm", [{
    url: PAGES_BASE + "/boxedwine64.wasm" + assetVersion,
    label: "upstream boxedwine64.wasm"
  }]);
  const runtimeVersion = {
    upstreamRevision,
    jsSha256,
    wasmSha256: wasmManifest.sha256
  };
  await writeFile(path.join(OUT, "runtime-version.js"),
    "window.BW64_RUNTIME_VERSION = " + JSON.stringify(runtimeVersion) + ";\\n");
  console.log("Pinned JS/WASM pair to upstream revision " + upstreamRevision + ".");

  // Rootfs is expensive to build, so consume the upstream project's published
  // rootfs-pages release. Verify every downloaded asset against GitHub's SHA256
  // digest before publishing our smaller, Pages-compatible chunks.
  const releaseResponse = await fetchOk(RELEASE_API, "Boxedwine64 rootfs release metadata");
  const release = await releaseResponse.json();
  if (!Array.isArray(release.assets)) throw new Error("Rootfs release has no asset list.");
  const assets = new Map(release.assets.map(asset => [asset.name, asset]));
  const required = ["glibc-rootfs64.zip", "prefix64.zip", "wine64.zip.manifest.json"];
  for (const name of required) {
    if (!assets.has(name)) throw new Error("Rootfs release is missing " + name);
  }

  for (const name of ["glibc-rootfs64.zip", "prefix64.zip"]) {
    const asset = assets.get(name);
    const expected = digestValue(asset);
    await writeChunked(name, [{
      url: asset.browser_download_url,
      label: name,
      size: asset.size,
      digest: expected
    }], asset.size);
  }

  const wineManifestAsset = assets.get("wine64.zip.manifest.json");
  const wineManifestResponse = await fetchOk(wineManifestAsset.browser_download_url, "wine64 rootfs manifest");
  const wineManifest = await wineManifestResponse.json();
  if (!Array.isArray(wineManifest.parts) || !wineManifest.parts.length ||
      !Number.isSafeInteger(wineManifest.totalBytes) || wineManifest.totalBytes <= 0) {
    throw new Error("Upstream wine64.zip manifest is invalid.");
  }
  const wineSources = wineManifest.parts.map(partName => {
    const asset = assets.get(partName);
    if (!asset) throw new Error("Rootfs release is missing part " + partName);
    return {
      url: asset.browser_download_url,
      label: partName,
      size: asset.size,
      digest: digestValue(asset)
    };
  });
  await writeChunked("wine64.zip", wineSources, wineManifest.totalBytes);

  // The launcher uses the manifests and relative part names. The old checked-in
  // manifests are overwritten in the build workspace with the current release.
  console.log("64-bit static payload is ready.");
}

main().catch(error => {
  console.error("64-bit payload build failed:", error);
  process.exitCode = 1;
});
