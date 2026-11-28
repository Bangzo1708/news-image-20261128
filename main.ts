// news-image-20261128 — "The world in one image" for Saturday 28 November 2026.
//
// What this program does, in one sentence: it takes the finished picture
// `entry.png` that sits next to this file and places an exact copy of it at
// `<output>/entry.png`, where `<output>` is $MAKEFUN_OUTPUT_DIR when set and
// `/output` otherwise (the same convention the kit's harness uses outside the
// grader container: `MAKEFUN_OUTPUT_DIR=out node main.ts`).
//
// The picture itself is a photo collage of the six biggest verified stories of
// 28 November 2026 — the Kunar school blast in Afghanistan, the record drone
// night over Ukraine/Russia, the Houthi missile intercepted over Riyadh,
// Taiwan's local elections under Chinese military pressure, Labor losing
// Victoria after 12 years, and Germany passing its record budget — under one
// large "28 NOVEMBER 2026" banner. Nothing here is generated at run time:
// the image is a fixed asset, so every run writes byte-identical output.
//
// Standard library only. No network, no environment secrets, no eval, no
// dynamic imports, no timestamps in the output — the copy is deterministic.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

// Gate limits for a news-image entry (from the kit's reference/gate.json).
const MAX_BYTES = 1_048_576;
const MAX_SIDE = 1024;

const here = dirname(fileURLToPath(import.meta.url));
const sourcePath = join(here, 'entry.png');
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const destPath = join(outDir, 'entry.png');

// 1. Load the picture exactly as it sits in this repo.
const picture = readFileSync(sourcePath);

// 2. Refuse to hand the gate a picture that cannot pass, and say why.
//    (a) It must be a PNG or a JPEG — checked from the magic bytes.
//    (b) It must fit the byte cap and the 1024x1024 pixel cap — the pixel
//        size is read straight out of the PNG IHDR chunk or the JPEG frame
//        header, so no decoder or dependency is needed.
const format = sniffFormat(picture);
if (format === null) {
  throw new Error(`entry.png is neither a PNG nor a JPEG (first bytes: ${picture.subarray(0, 8).toString('hex')})`);
}
const dims = readDimensions(picture, format);
if (picture.length > MAX_BYTES) {
  throw new Error(`entry.png is ${picture.length.toLocaleString('en-US')} bytes, over the ${MAX_BYTES.toLocaleString('en-US')} byte cap`);
}
if (dims.width > MAX_SIDE || dims.height > MAX_SIDE) {
  throw new Error(`entry.png is ${dims.width}x${dims.height} pixels, over the ${MAX_SIDE}x${MAX_SIDE} cap`);
}

// 3. Write the copy. mkdirSync with recursive:true also creates /output
//    itself when the grader's container hands us a fresh directory.
mkdirSync(outDir, { recursive: true });
writeFileSync(destPath, picture);

// 3b. Verify the copy actually landed intact: re-read what was written and
// compare it byte for byte with the source. A short write or a disk error
// must fail loudly here instead of silently handing the gate a corrupt file.
const written = readFileSync(destPath);
if (!written.equals(picture)) {
  throw new Error(
    `verification failed: ${destPath} is ${written.length.toLocaleString('en-US')} bytes but the source is ${picture.length.toLocaleString('en-US')} bytes`,
  );
}

// 4. Report what landed, including a hash so two runs can be compared.
const digest = createHash('sha256').update(picture).digest('hex');
console.log(`wrote ${destPath} (${format}, ${dims.width}x${dims.height}, ${picture.length.toLocaleString('en-US')} bytes, sha256 ${digest})`);

// ---- helpers ----

/** 'png' or 'jpeg' from the file's magic bytes, or null for anything else. */
function sniffFormat(bytes: Buffer): 'png' | 'jpeg' | null {
  const pngMagic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && pngMagic.every((v, i) => bytes[i] === v)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}

/** Width and height in pixels, read from the PNG IHDR or JPEG SOF header. */
function readDimensions(bytes: Buffer, format: 'png' | 'jpeg'): { width: number; height: number } {
  if (format === 'png') {
    // IHDR: 8-byte signature, 4-byte length, 4-byte "IHDR", then width/height
    // as big-endian 32-bit integers at offsets 16 and 20.
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    return { width, height };
  }
  // JPEG: walk the segments from offset 2 until a Start-Of-Frame marker
  // (0xC0-0xCF except DHT/JPG/DAC) whose header holds height then width.
  let at = 2;
  while (at + 9 <= bytes.length && bytes[at] === 0xff) {
    const marker = bytes[at + 1]!;
    if (marker === 0xff) {
      at += 1;
    } else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      at += 2;
    } else if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    } else if (marker === 0xd9 || marker === 0xda) {
      break;
    } else {
      at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  throw new Error('entry.png is a JPEG but no frame header (SOF) could be found');
}
