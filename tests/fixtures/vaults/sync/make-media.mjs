#!/usr/bin/env node
// Generates `_attachments/mapa.png` of the AND-4 overlay (docs/acceptance/android-sync.md "Fixtures",
// docs/contracts/android-sync.md §14.1) byte-exact, without dependencies, with the PNG routine of
// `../trash-media/make-media.mjs` (an RGB PNG, filter 0, zlib level 9, padded with a `tEXt` chunk to an exact size).
// Synthetic content only (D-50): a green field with a blue river, 600 × 400 px, 41,000 bytes (`41 KB` in base 1,000,
// FR-ATT-01 AC-18). Run from anywhere: `node tests/fixtures/vaults/sync/make-media.mjs`; the output is committed.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const HERE = import.meta.dirname;

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(w, h, px, size) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 3)] = 0;
    for (let x = 0; x < w; x++) raw.set(px(x, y), y * (1 + w * 3) + 1 + x * 3);
  }
  const head = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 }))];
  const iend = chunk('IEND', Buffer.alloc(0));
  const free = size - Buffer.concat(head).length - iend.length - 12 - 'Comment\0'.length;
  if (free < 0) throw new Error(`mapa.png: the image needs more than ${size} bytes`);
  const filler = 'Tegg AND-4 synthetic fixture. '.repeat(Math.ceil(free / 30)).slice(0, free);
  head.push(chunk('tEXt', Buffer.from(`Comment\0${filler}`, 'latin1')));
  return Buffer.concat([...head, iend]);
}

const river = (x, y) => Math.abs(y - (200 + 80 * Math.sin(x / 70))) < 14;
const bytes = png(600, 400, (x, y) => (river(x, y) ? [0x30, 0x60, 0xc8] : [0x5c, 0xa0, 0x48]), 41_000);
const out = join(HERE, '_attachments/mapa.png');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, bytes);
process.stdout.write(`${bytes.length}  _attachments/mapa.png\n`);
