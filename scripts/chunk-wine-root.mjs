#!/usr/bin/env node
// Download and split the BoxedWine root ZIP into Cloudflare Pages-safe files.
// Usage: node scripts/chunk-wine-root.mjs [source-url]
// Output: public/fs-parts/fullWine1.7.55-v8.part-000.bin, ...
//         public/fs-parts/manifest.json
//
// Keep each part below Pages' 25 MiB individual asset limit. The default is
// 20 MiB to leave comfortable headroom. This script streams the download and
// never holds the entire 50+ MiB ZIP in memory.

import { createWriteStream } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "fs-parts");
const FILE_NAME = "fullWine1.7.55-v8";
const SOURCE = process.argv[2] ||
  `https://www.boxedwine.org/boxedwine/fs/${FILE_NAME}.zip`;
const PART_SIZE = 20 * 1024 * 1024;

function hashBuffer(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

async function main() {
  console.log(`Fetching ${SOURCE}`);
  const response = await fetch(SOURCE);
  if (!response.ok || !response.body) {
    throw new Error(`Download failed: HTTP ${response.status}`);
  }

  const expectedLength = Number(response.headers.get("content-length")) || null;
  await rm(OUT_DIR, { recursive: true, force: true });
  await mkdir(OUT_DIR, { recursive: true });

  const reader = response.body.getReader();
  const parts = [];
  let pending = Buffer.alloc(0);
  let total = 0;
  let index = 0;

  async function writePart(buffer) {
    const name = `${FILE_NAME}.part-${String(index).padStart(3, "0")}.bin`;
    const target = path.join(OUT_DIR, name);
    await pipeline(Readable.from(buffer), createWriteStream(target));
    parts.push({
      name,
      size: buffer.length,
      sha256: hashBuffer(buffer),
      offset: total - buffer.length
    });
    console.log(`Wrote ${name} (${(buffer.length / 1048576).toFixed(2)} MiB)`);
    index++;
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const next = Buffer.from(value);
    total += next.length;
    pending = pending.length ? Buffer.concat([pending, next]) : next;

    while (pending.length >= PART_SIZE) {
      const part = pending.subarray(0, PART_SIZE);
      await writePart(part);
      pending = pending.subarray(PART_SIZE);
    }
  }

  if (pending.length) await writePart(pending);
  if (!parts.length) throw new Error("The source returned an empty file.");
  if (expectedLength !== null && total !== expectedLength) {
    throw new Error(`Incomplete download: received ${total} of ${expectedLength} bytes.`);
  }

  const manifest = {
    version: 1,
    file: `${FILE_NAME}.zip`,
    size: total,
    partSize: PART_SIZE,
    sha256: null,
    parts
  };

  // The full-file hash is calculated from the parts in order without
  // reassembling them into one large in-memory buffer.
  const fullHash = createHash("sha256");
  for (const part of parts) {
    const { readFile } = await import("node:fs/promises");
    fullHash.update(await readFile(path.join(OUT_DIR, part.name)));
  }
  manifest.sha256 = fullHash.digest("hex");

  await writeFile(path.join(OUT_DIR, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Done: ${total} bytes in ${parts.length} parts.`);
  console.log(`Full ZIP SHA-256: ${manifest.sha256}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
