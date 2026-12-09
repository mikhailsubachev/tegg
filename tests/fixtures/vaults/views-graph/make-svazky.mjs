#!/usr/bin/env node
// The Svazky generator of the views-graph overlay (README "The Svazky generator"; docs/contracts/v1-views.md §59.1):
// N books `Books/Svazek NNN.md` written at runtime into a temporary vault copy, never committed. Deterministic: the same
// bytes on every run (LF, NFC, one final newline). Test code, used by the L5 and L6 Graph-display tests; the L4 tests
// use its Rust twin (crates/tegg-index/tests/support/svazky.rs).
//
//   node tests/fixtures/vaults/views-graph/make-svazky.mjs <vault-dir> <n>    writes the files
//   import { svazkyFiles, makeSvazky } from '.../make-svazky.mjs'             vault path → text / write
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** `001`…`999` with 3 digits, `1000`… with 4. */
export const svazekNo = (n) => (n <= 999 ? String(n).padStart(3, '0') : String(n));
const idOf = (n) => `01JB5V0000000000000000${n <= 999 ? `1${String(n).padStart(3, '0')}` : `2${String(n).slice(-3)}`}`;
function body(n) {
  if (n === 1) return Array.from({ length: 40 }, (_, i) => `[[Svazek ${svazekNo(i + 2)}]]`).join(' ');
  if (n <= 41) return `[[Svazek ${svazekNo(n + 40)}]]`;
  if (n <= 81) return 'Konec.';
  if (n <= 150) return '[[Svazek 001]]';
  return 'Bez odkazů.';
}
/** Vault path (NFC) → file text for Svazek 1…n, in order. */
export function svazkyFiles(n) {
  const out = {};
  for (let k = 1; k <= n; k++) {
    const t = `Svazek ${svazekNo(k)}`;
    out[`Books/${t}.md`.normalize('NFC')] = `---\nid: ${idOf(k)}\ntype: book\ntitle: ${t}\nstatus: To read\ntags: [svazek]\ncreated: 2026-11-01T09:00:00+01:00\nmodified: 2026-11-01T09:00:00+01:00\n---\n${body(k)}\n`.normalize('NFC');
  }
  return out;
}
/** Writes Svazek 1…n into `dir`; returns the written vault paths. */
export function makeSvazky(dir, n) {
  const files = svazkyFiles(n);
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  }
  return Object.keys(files);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [dir, n] = process.argv.slice(2);
  if (!dir || !n) { console.error('usage: make-svazky.mjs <vault-dir> <n>'); process.exit(2); }
  console.log(`${makeSvazky(dir, Number(n)).length} files`);
}
