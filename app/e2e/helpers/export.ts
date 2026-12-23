// Setup for the slice EX-1 real-app tests (L6): docs/contracts/v1-export.md §5…§7 (hooks `TEGG_TEST_PICK_SAVE`,
// `TEGG_TEST_EXPORT_TIMEOUT_MS`, `TEGG_TEST_EXPORT_NOT_READY`, `TEGG_TEST_REVEAL`). Exports are slow through the
// accessibility tree, so one launch makes many (`runEverything` in the test file) and each test reads its results. `pdfInfo` reads a PDF with
// PDFKit (pdfinfo.swift). No AC assertions here except the lookups, which fail as assertions (TS-I1). Synthetic fixtures only
// (D-62); every key goes through `press`/`paste`/`palette` of capture.ts, so only to Tegg (D-799).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { FX, changedPaths, end, marks, need, nfc, palette, paste, press, session, shown, support, testEnv, textContains, tmp, tree, waitFor, type Driver, type Env } from './capture.ts';

/** The test clock: Tuesday 22 Dec 2026, 10:00 in Prague (testEnv's TZ). */
export const NOW_EX = '2026-12-22T10:00:00+01:00';
export type Format = 'Markdown' | 'Plain text' | 'PDF';

export type ExportCtx = { base: string; vault: string; out: string; sup: string; log: string; reveal: string; d?: Driver };
/** A temporary copy of the fixture `export` with `new-empty/.tegg`, a folder for the exports next to it, and a temporary
 *  Application Support. The paths are resolved, since the app resolves the chosen folder (§4). */
export function freshExport(name: string): ExportCtx {
  const base = realpathSync(tmp(`exp-${name}`));
  const vault = join(base, 'Zahrada');
  const src = join(FX, 'export');
  cpSync(join(FX, 'new-empty/.tegg'), join(vault, '.tegg'), { recursive: true });
  cpSync(src, vault, { recursive: true, filter: (s) => relative(src, s) !== 'README.md' });
  const out = join(base, 'Exporty');
  mkdirSync(out);
  return { base, vault, out, sup: support(base), log: join(base, 'perf.jsonl'), reveal: join(base, 'reveal.txt') };
}
/** Launches on `note/<path>`; `picks` are the save dialog's answers in turn (`''` = cancel). */
export async function launchExport(c: ExportCtx, path: string, picks: string[], extra: Env = {}): Promise<Driver> {
  c.d = await session(testEnv(c.sup, c.log, { TEGG_VAULT: c.vault, TEGG_ROUTE: `note/${path}`, TEGG_NOW: NOW_EX, TEGG_TEST_REGION: 'cs-CZ', TEGG_TEST_REVEAL: c.reveal, TEGG_TEST_PICK_SAVE: picks.join('|'), ...extra }));
  assert.ok(await waitFor(() => marks(c.log).includes(`route-ready:note/${path}`), 20_000), `setup: note/${path} is shown`);
  assert.ok(await shown(c.d, 'Note body', 8000), 'setup: the editor');
  return c.d;
}
export async function cleanupExport(c: ExportCtx) {
  await end(c.d);
  c.d = undefined;
  rmSync(c.base, { recursive: true, force: true });
}
/** Opens another note of the vault through the Search page (its title pasted, ⏎). */
export async function goToNote(c: ExportCtx, path: string) {
  const title = path.split('/').pop()!.replace(/\.md$/, '');
  press('f', ['command', 'shift']);
  assert.ok(await shown(c.d!, 'Search query', 5000), `setup: the Search page, for ${title}`);
  paste(title);
  assert.ok(await waitFor(async () => (await c.d!.$$(`-ios predicate string:elementType == 42 AND ${textContains(title)}`).catch(() => [] as any[])).length > 0, 8000), `setup: a result for ${title}`);
  press('enter');
  assert.ok(await waitFor(() => marks(c.log).includes(`route-ready:note/${path}`), 10_000), `setup: note/${path} is shown`);
}
export async function textShown(d: Driver, text: string, ms = 5000): Promise<boolean> {
  return waitFor(async () => {
    for (const e of await d.$$(`-ios predicate string:${textContains(text)}`).catch(() => [] as any[])) if (await e.isDisplayed().catch(() => false)) return true;
    return false;
  }, ms);
}
/** Waits for `mark` written after index `from` (§7: each is written every time). */
export const markAfter = (c: ExportCtx, mark: string, from: number, ms: number) => waitFor(() => marks(c.log).slice(from).includes(mark), ms);
/** `Export…` from the palette, the format, the page size, then the button `Export…`. Returns the number of marks before
 *  that click. */
export async function startExport(c: ExportCtx, format: Format, o: { letter?: boolean } = {}): Promise<number> {
  const d = c.d!;
  const opened = marks(c.log).length;
  palette('Export…');
  assert.ok(await markAfter(c, 'export-dialog', opened, 5000), 'Export… opens the dialog (export-dialog)');
  if (format !== 'Markdown') await (await need(d, format)).click();
  if (format === 'PDF') assert.ok(await shown(d, 'Letter', 3000), 'PDF shows Page size');
  if (o.letter) await (await need(d, 'Letter')).click();
  const button = await need(d, 'Export…');
  const from = marks(c.log).length;
  await button.click();
  return from;
}
export const EXT: Record<Format, string> = { Markdown: 'md', 'Plain text': 'txt', PDF: 'pdf' };

/** The vault now against `before`: the paths added, removed, or with other bytes, modification time or inode. */
export const vaultChanges = (c: ExportCtx, before: ReturnType<typeof tree>) => changedPaths(before, tree(c.vault));
/** Waits for the finished file (written under another name and renamed, §4). */
export async function needFile(path: string, ms = 30_000): Promise<Buffer> {
  assert.ok(await waitFor(() => existsSync(path), ms), `${path.split('/').pop()} is saved`);
  return readFileSync(path);
}

// ------------------------------------------------------------------------------------------------ PDFs

export type Placed = { x: number; y: number; w: number; h: number };
export type PdfPage = {
  width: number; height: number; text: string; lines: (Placed & { text: string })[]; images: (Placed & { name: string; pw: number; ph: number })[]; links: string[];
  render: string; corner: [number, number, number]; ink: number;
};
export type Pdf = { title: string | null; pages: PdfPage[] };
let tool: string | undefined;
/** What is in a PDF (pdfinfo.swift, compiled once per file). */
export function pdfInfo(path: string): Pdf {
  if (!tool) {
    const bin = join(tmp('pdfinfo'), 'pdfinfo');
    execFileSync('swiftc', ['-O', resolve(import.meta.dirname, 'pdfinfo.swift'), '-o', bin], { stdio: 'ignore' });
    tool = bin;
  }
  return JSON.parse(nfc(execFileSync(tool, [path], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))) as Pdf;
}
export function dropPdfTool() {
  if (tool) rmSync(join(tool, '..'), { recursive: true, force: true });
  tool = undefined;
}
/** Text without white space: PDFKit breaks lines where the page does. */
export const solid = (s: string) => nfc(s).replace(/\s+/g, '');
export const pdfText = (p: Pdf) => solid(p.pages.map((x) => x.text).join('\n'));
/** 20 mm in points. */
export const MARGIN = (20 / 25.4) * 72;
/** The lines of a page from the top: PDFKit gives a table row as one line or as one per cell, so what is within 3 pt of the
 *  first of them in height is one line, from left to right. */
export function rowsOf(p: PdfPage): string[] {
  const rows: PdfPage['lines'][] = [];
  for (const l of [...p.lines].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1);
    if (row && l.y - row[0].y < 3) row.push(l);
    else rows.push([l]);
  }
  return rows.map((r) => r.sort((a, b) => a.x - b.x).map((l) => l.text.trim()).join(' '));
}
/** The first of `parts` that doesn't come after the one before it in the PDF's text, white space aside; null when all do. */
export function firstOutOfOrder(p: Pdf, parts: string[]): string | null {
  const text = pdfText(p);
  let at = 0;
  for (const part of parts) {
    const i = text.indexOf(solid(part), at);
    if (i < 0) return part;
    at = i + solid(part).length;
  }
  return null;
}
/** What is drawn over the margins of its page. To spare: 1.5 pt; for text at the top and bottom 4 pt, since PDFKit's box of a
 *  line can be taller than the line. */
export function overMargins(p: Pdf): string[] {
  return p.pages.flatMap((pg, i) => [...pg.lines.map((l) => ({ ...l, v: 4 })), ...pg.images.map((m) => ({ ...m, v: 1.5, text: `image ${m.pw} × ${m.ph}` }))]
    .filter((b) => b.x < MARGIN - 1.5 || b.y < MARGIN - b.v || b.x + b.w > pg.width - MARGIN + 1.5 || b.y + b.h > pg.height - MARGIN + b.v)
    .map((b) => `page ${i + 1}: "${b.text.slice(0, 40)}" at ${b.x}, ${b.y}, ${b.w} × ${b.h}`));
}
