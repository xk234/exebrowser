#!/usr/bin/env node
// Stream the BoxedWine root ZIP into Cloudflare Pages-safe static parts.
// Usage: node scripts/chunk-wine-root.mjs [source-url]
// Output: public/fs-parts/*.part-NNN.bin and manifest.json

import { createWriteStream } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(ROOT, "public", "fs-parts");
const FILE_NAME = "fullWine1.7.55-v8";
const SOURCE = process.argv[2] ||
  `https://www.boxedwine.org/boxedwine/fs/${FILE_NAME}.zip`;
const PART_SIZE = 20 * 1024 * 1024;

async function writeChunk(stream, bytes) {
  if (!stream.write(bytes)) await once(stream, "drain");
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
  const fullHash = createHash("sha256");
  const parts = [];
  let total = 0;
  let index = 0;
  let partBytes = 0;
  let partHash = createHash("sha256");
  let stream = null;

  async function openPart() {
    const name = `${FILE_NAME}.part-${String(index).padStart(3, "0")}.bin`;
    stream = createWriteStream(path.join(OUT_DIR, name));
    partBytes = 0;
    partHash = createHash("sha256");
    return name;
  }

  let partName = await openPart();

  async function closePart() {
    stream.end();
    await once(stream, "finish");
    parts.push({
      name: partName,
      size: partBytes,
      offset: total - partBytes,
      sha256: partHash.digest("hex")
    });
    console.log(`Wrote ${partName} (${(partBytes / 1048576).toFixed(2)} MiB)`);
    index++;
  }

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    let cursor = 0;
    while (cursor < value.length) {
      const room = PART_SIZE - partBytes;
      const take = Math.min(room, value.length - cursor);
      const piece = Buffer.from(value.subarray(cursor, cursor + take));
      await writeChunk(stream, piece);
      fullHash.update(piece);
      partHash.update(piece);
      partBytes += take;
      total += take;
      cursor += take;

      if (partBytes === PART_SIZE) {
        await closePart();
        partName = await openPart();
      }
    }
  }

  if (partBytes > 0) {
    await closePart();
  } else if (stream) {
    stream.destroy();
    await rm(path.join(OUT_DIR, partName), { force: true });
  }

  if (!parts.length) throw new Error("The source returned an empty file.");
  if (expectedLength !== null && total !== expectedLength) {
    throw new Error(`Incomplete download: received ${total} of ${expectedLength} bytes.`);
  }

  const manifest = {
    version: 1,
    file: `${FILE_NAME}.zip`,
    size: total,
    partSize: PART_SIZE,
    sha256: fullHash.digest("hex"),
    parts
  };
  await writeFile(path.join(OUT_DIR, "manifest.json"),
    JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Done: ${total} bytes in ${parts.length} parts.`);
  console.log(`Full ZIP SHA-256: ${manifest.sha256}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
