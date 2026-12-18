#!/usr/bin/env node
// Moves old rows out of `docs/Business Requirements.md` so the BRD stays small (D-3345):
//   §3 Decision Log rows  → docs/archive/decisions/D-<from>-<to>.md  (one file per 500 numbers)
//   Change log rows       → docs/archive/brd-changelog.md
// The newest rows stay in the BRD. Rows are moved as they are, only the padding at the end of a row is cut.
// Safe to run again: rows are appended to the archive files that exist, and a row whose ID a file already
// holds is not added twice.
//
//   node tools/brd-archive.mjs [--keep-decisions 150] [--keep-versions 20] [--dry-run]

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const num = (flag, fallback) => {
  const i = args.indexOf(flag);
  if (i < 0) return fallback;
  const n = Number(args[i + 1]);
  if (!Number.isInteger(n) || n < 0) throw new Error(`${flag} needs a whole number`);
  return n;
};
const keepDecisions = num('--keep-decisions', 150);
const keepVersions = num('--keep-versions', 20);
const dryRun = args.includes('--dry-run');

const BUCKET = 500;
const brdFile = path.join(root, 'docs', 'Business Requirements.md');
const archive = path.join(root, 'docs', 'archive');
const trimRow = (row) => row.replace(/\s+\|\s*$/, ' |');
const pad = (n) => String(n).padStart(4, '0');

const lines = fs.readFileSync(brdFile, 'utf8').split('\n');

/** The data rows of the first table after the heading that starts with `heading`: [first, end). */
function tableRows(heading, rowPattern) {
  const start = lines.findIndex((l) => l.startsWith(heading));
  if (start < 0) throw new Error(`heading not found: ${heading}`);
  let first = start + 1;
  while (first < lines.length && !rowPattern.test(lines[first])) {
    if (/^#{1,3} /.test(lines[first])) throw new Error(`no table rows under: ${heading}`);
    first++;
  }
  let end = first;
  while (end < lines.length && rowPattern.test(lines[end])) end++;
  return { first, end };
}

/** Rows to add to an archive file: those whose ID (first cell) the file doesn't hold yet. */
const writes = [];
function plan(file, header, rows) {
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const have = new Set(old.split('\n').map((l) => /^\| (\S+) /.exec(l)?.[1]).filter(Boolean));
  const fresh = rows.filter((r) => !have.has(/^\| (\S+) /.exec(r)[1]));
  if (fresh.length < rows.length) console.warn(`${path.relative(root, file)}: ${rows.length - fresh.length} row(s) were already archived and are only removed from the BRD`);
  const base = old.trim() === '' ? header : old.replace(/\n+$/, '\n');
  writes.push([file, base + fresh.join('\n') + (fresh.length > 0 ? '\n' : '')]);
}

// The change log comes first in the file, so cut the decision rows first: the line numbers above them stay valid.
const dec = tableRows('## 3. Decision Log', /^\| D-\d+ /);
const moveDec = Math.max(0, dec.end - dec.first - keepDecisions);
const decRows = lines.splice(dec.first, moveDec).map(trimRow);

const buckets = new Map();
for (const row of decRows) {
  const n = Number(/^\| D-(\d+) /.exec(row)[1]);
  const from = Math.floor(n / BUCKET) * BUCKET;
  if (!buckets.has(from)) buckets.set(from, []);
  buckets.get(from).push(row);
}
for (const [from, rows] of buckets) {
  const to = from + BUCKET - 1;
  plan(
    path.join(archive, 'decisions', `D-${pad(from)}-${pad(to)}.md`),
    `# Decisions D-${from}…D-${to}\n\nMoved out of the BRD §3 Decision Log by \`tools/brd-archive.mjs\`. The rows are in the order they were written. They are still in force unless a later decision says otherwise.\n\n| # | Topic | Decision |\n| --- | --- | --- |\n`,
    rows,
  );
}

const log = tableRows('### Change log', /^\| v\d/);
const moveLog = Math.max(0, log.end - log.first - keepVersions);
const logRows = lines.splice(log.first, moveLog).map(trimRow);
if (logRows.length > 0) {
  plan(
    path.join(archive, 'brd-changelog.md'),
    `# BRD change log, older versions\n\nMoved out of \`docs/Business Requirements.md\` by \`tools/brd-archive.mjs\`. The newest versions are in the BRD.\n\n| Version | Date | Changes |\n| --- | --- | --- |\n`,
    logRows,
  );
}

// Everything is worked out before the first write, so a failure above leaves all files as they were.
if (!dryRun) {
  for (const [file, text] of writes) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
  }
  fs.writeFileSync(brdFile, lines.join('\n'));
}
console.log(`${dryRun ? 'would move' : 'moved'} ${decRows.length} decisions into ${buckets.size} files and ${logRows.length} change log rows`);
