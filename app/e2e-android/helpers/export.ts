// Slice EX-P, LA helpers (docs/contracts/android-export.md §3…§5): the sheet `Export note` over CDP, Android's own share
// sheet and file window (`uiautomator dump` and `input tap`), what the test app got (tools/android/test-share, `.Receive`),
// the saved files on this computer, and what is in a PDF (app/e2e/helpers/pdfinfo.swift, PDFKit). Test infrastructure only:
// no AC outcome is asserted here except by the lookups, which fail as assertions (TS-I1). Written from the contract only (D-61).
//
// The system's own ids and labels used here: the file window is DocumentsUI, its name field `android:id/title` (an
// EditText), its `SAVE` and the confirmation's `OK` `android:id/button1`, its drawer `Show roots`.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { adb, back, eventually, fileState, foregroundPackage, pushVault, quote, REPO, runAs, sh, TEST_ID, uiDump, type FileState, type WebView } from './device.ts';
import { launchPhone, swipe, systemFrames, tap } from './phone.ts';
import { dialogGone, dialogShown, dialogText, press, SENDER, uiNodes } from './share.ts';

export const NOW = '2026-12-22T10:00:00+01:00';
export const PLAN = 'Pages/Plán zahrady.md';
export const JEN = 'Pages/Jen text.md';
export const SHEET = 'Export note';
export type Format = 'md' | 'txt' | 'pdf';
const FX = resolve(REPO, 'tests/fixtures/vaults');
export const fixture = (rel: string) => readFileSync(join(FX, 'export', rel));
export const expected = (name: string) => readFileSync(join(FX, 'export-expected', name));

// ------------------------------------------------------------------------------------------------ the vault and the sheet

/** `new-empty` + `export` as `Zahrada`, in `Documents` or `Download`. */
export function pushExport(where: 'Documents' | 'Download' = 'Documents'): string {
  const vault = pushVault(['tests/fixtures/vaults/new-empty', 'tests/fixtures/vaults/export'], 'Zahrada');
  sh(`rm -f ${quote(`${vault}/README.md`)}`);
  if (where === 'Documents') return vault;
  const to = vault.replace('/Documents/', '/Download/');
  const base = (p: string) => quote(p.slice(0, p.lastIndexOf('/')));
  sh(`mv ${base(vault)} ${base(to)}`);
  return to;
}
export async function openNote(vault: string, path: string, views: WebView[], env: Record<string, string> = {}): Promise<WebView> {
  const { v } = await launchPhone(vault, { TEGG_ROUTE: `note/${path}`, TEGG_NOW: NOW, ...env }, views);
  assert.ok(await v.waitFor('header[role="banner"] button[aria-label="More actions"]', 20_000), 'setup: the note is open');
  return v;
}
/** `More actions` → `Export…`, the format, and the other choices. */
export async function openSheet(v: WebView, format: Format, o: { letter?: boolean } = {}): Promise<void> {
  await v.click('header[role="banner"] button[aria-label="More actions"]');
  assert.ok(await v.waitFor('[role="menu"] [data-command="note.export"]', 5000), 'More actions has Export… (note.export)');
  await v.click('[role="menu"] [data-command="note.export"]');
  await dialogShown(v, SHEET);
  await v.click(`[data-command="phone.export.format:${format}"]`);
  assert.ok(await v.waitFor(`[data-command="phone.export.format:${format}"][aria-checked="true"]`), `the format ${format} is chosen`);
  if (o.letter) {
    await v.click('[data-command="phone.export.page:letter"]');
    assert.ok(await v.waitFor('[data-command="phone.export.page:letter"][aria-checked="true"]'), 'Letter is chosen');
  }
}
export const share = (v: WebView) => press(v, 'Share…', SHEET);
export const save = (v: WebView) => press(v, 'Save…', SHEET);
export const sheetGone = (v: WebView, ms = 20_000) => dialogGone(v, SHEET, ms);
/** Waits for the sheet to hold `text`. */
export async function sheetSays(v: WebView, text: string): Promise<void> {
  const got = await eventually(() => dialogText(v, SHEET), (t) => t.includes(text), 20_000, 200);
  assert.ok(got.includes(text), `the sheet says "${text}": ${got}`);
}
const texts = (v: WebView, selector: string) => v.eval<string>(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((e) => e.innerText).join('\\n').normalize('NFC')`);
/** Waits for the notice (or the alert) above the bottom bar to hold `text`; answers the whole of it. */
export async function says(v: WebView, text: string, kind: 'notice' | 'alert' = 'notice'): Promise<string> {
  const got = await eventually(() => texts(v, kind === 'notice' ? 'div.phone-notice[role="status"]' : '[role="alert"]'), (t) => t.includes(text), 30_000, 200);
  assert.ok(got.includes(text), `the ${kind} "${text}" shows; got "${got}"`);
  return got;
}
export const noticeText = (v: WebView) => texts(v, 'div.phone-notice[role="status"]');

// ------------------------------------------------------------------------------------------------ the system's screens

type Node = { text: string; desc: string; id: string; cls: string; box: [number, number, number, number] };
const unxml = (s: string) => s.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
export function nodes(): Node[] {
  return [...uiDump().matchAll(/<node [^>]*>/g)].flatMap(([n]) => {
    const at = (a: string) => unxml(new RegExp(` ${a}="([^"]*)"`).exec(n)?.[1] ?? '').normalize('NFC');
    const b = /bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/.exec(n);
    return b ? [{ text: at('text').trim(), desc: at('content-desc').trim(), id: at('resource-id'), cls: at('class'), box: b.slice(1).map(Number) as Node['box'] }] : [];
  });
}
const middle = (n: Node) => [(n.box[0] + n.box[2]) / 2, (n.box[1] + n.box[3]) / 2] as const;
const visible = (n: Node, h: number) => n.box[3] > n.box[1] && middle(n)[1] < h - 60;
/** Taps the first node `ok` accepts, scrolling the list up to it if needed. */
async function tapNode(what: string, ok: (n: Node) => boolean, tries = 8): Promise<void> {
  const { width, height } = systemFrames().screen;
  for (let i = 0; i < tries; i++) {
    const hit = nodes().find((n) => ok(n) && visible(n, height));
    if (hit) { tap(...middle(hit)); return; }
    // The first two tries wait for the screen to come; then the list may go on below.
    if (i >= 2) swipe(width / 2, height * 0.7, width / 2, height * 0.35, 400);
    else await eventually(() => nodes().some((n) => ok(n) && visible(n, height)), (x) => x, 3000, 500);
  }
  assert.fail(`${what} is on the screen; it shows:\n${uiNodes()}`);
}

const isPicker = (pkg: string) => /documentsui$/.test(pkg);
const isChooser = (pkg: string) => pkg === 'android' || pkg === 'com.android.intentresolver';
async function comes(ok: (pkg: string) => boolean, what: string, ms = 60_000): Promise<void> {
  const got = await eventually(() => foregroundPackage(), ok, ms, 300);
  assert.ok(ok(got), `${what} is in front; it is ${got}`);
}
export const pickerComes = (ms?: number) => comes(isPicker, 'Android\'s file window', ms);
export const teggComes = () => comes((p) => p === TEST_ID, 'Tegg', 20_000);
/** The name the file window has filled in. */
export async function pickerName(): Promise<string> {
  await pickerComes();
  const field = await eventually(() => nodes().find((n) => n.cls === 'android.widget.EditText' && n.id.endsWith(':id/title')), (n) => !!n?.text, 15_000, 500);
  assert.ok(field, `the file window has a name field:\n${uiNodes()}`);
  return field!.text;
}
const deviceNames = () => ['Internal storage', sh('settings get global device_name', false).trim(), sh('getprop ro.product.model', false).trim()];
/** Goes to a folder in the file window: `Documents/…` through the phone's storage, `Download/…` through the root Downloads. */
export async function goTo(folder: string): Promise<void> {
  // The root Downloads hides a file `adb shell` wrote until Android has indexed it, as it does an app's file by itself.
  sh(`content call --uri content://media --method scan_file --arg ${quote(folder)}`);
  const rel = folder.replace(/^\/storage\/emulated\/0\//, '').normalize('NFC').split('/');
  await tapNode('the file window\'s button for its drawer', (n) => n.desc === 'Show roots');
  const roots = rel[0] === 'Download' ? ['Downloads'] : deviceNames();
  await tapNode(`the drawer's entry ${roots.join(' or ')}`, (n) => roots.includes(n.text) && n.id === 'android:id/title');
  for (const name of rel[0] === 'Download' ? rel.slice(1) : rel) {
    await tapNode(`the folder ${name}`, (n) => n.text === name && n.cls !== 'android.widget.EditText' && !/breadcrumb|toolbar/.test(n.id));
    const shown = await eventually(() => nodes().some((n) => /breadcrumb|toolbar|title/.test(n.id) && n.text === name || n.desc.includes(name)), (x) => x, 8000, 500);
    assert.ok(shown, `the file window is in ${name}:\n${uiNodes()}`);
  }
}
/** `SAVE` in the file window; with `replace`, the file of that name there is chosen first and the question answered. */
export async function saveHere(o: { replace?: string } = {}): Promise<void> {
  if (o.replace) await tapNode(`the file ${o.replace}`, (n) => n.text === o.replace && n.cls !== 'android.widget.EditText');
  await tapNode('SAVE', (n) => n.id === 'android:id/button1');
  if (!o.replace) return;
  await tapNode('the answer OK to the question about replacing it', (n) => n.id === 'android:id/button1' && /^ok$/i.test(n.text));
}
/** Back until Tegg is in front (the keyboard, a folder, then the window). */
export async function leave(ok: (pkg: string) => boolean = isPicker): Promise<void> {
  for (let i = 0; i < 6 && foregroundPackage() !== TEST_ID; i++) {
    back();
    await eventually(() => foregroundPackage(), (p) => !ok(p), 2500, 300);
  }
  await teggComes();
}
/** A new empty folder outside every vault. */
export function outside(where: 'Documents' | 'Download' = 'Download'): string {
  const dir = `/storage/emulated/0/${where}/tegg-la-out-${Math.random().toString(36).slice(2, 8)}`;
  sh(`mkdir -p ${quote(dir)}`);
  return dir;
}

// ------------------------------------------------------------------------------------------------ the share sheet

const RECEIVER = 'Tegg test receiver';
export type Received = { type: string; name: string; size: number; write: string; beside: string; folder: string; error?: string };
/** Waits for the share sheet and answers every label in it, scrolled to its end. */
export async function chooserLabels(): Promise<string[]> {
  await comes(isChooser, 'Android\'s share sheet');
  const { width, height } = systemFrames().screen;
  const seen = new Set<string>();
  await eventually(() => nodes().some((n) => n.text === RECEIVER), (x) => x, 5000, 500);
  for (let i = 0; i < 4; i++) {
    const before = seen.size;
    for (const n of nodes()) for (const t of [n.text, n.desc]) if (t) seen.add(t);
    if (i > 0 && seen.size === before) break;
    swipe(width / 2, height * 0.75, width / 2, height * 0.35, 400);
  }
  // Back up to the test app's target, if the list was scrolled past it.
  for (let i = 0; i < 3 && !nodes().some((n) => n.text === RECEIVER && visible(n, height)); i++) swipe(width / 2, height * 0.45, width / 2, height * 0.75, 400);
  return [...seen];
}
export async function chooseReceiver(): Promise<{ info: Received; bytes: Buffer }> {
  runAs(SENDER, 'mkdir -p files; rm -f files/received.*', false);
  await tapNode(`the target "${RECEIVER}"`, (n) => n.text === RECEIVER);
  const json = await eventually(() => runAs(SENDER, 'cat files/received.json 2>/dev/null || true', false), (s) => s.trim().startsWith('{'), 20_000, 300);
  assert.ok(json.trim().startsWith('{'), 'the test app got what was shared');
  const b64 = runAs(SENDER, 'base64 files/received.bin 2>/dev/null || true', false);
  return { info: JSON.parse(json) as Received, bytes: Buffer.from(b64.replace(/\s/g, ''), 'base64') };
}
export const leaveChooser = () => leave(isChooser);

// ------------------------------------------------------------------------------------------------ files

/** The files in a folder of the phone (NFC names), and one's bytes. */
export const listed = (dir: string) => Object.keys(fileState(dir)).map((n) => n.normalize('NFC')).sort();
export function pull(path: string): Buffer {
  const dir = mkdtempSync(join(tmpdir(), 'tegg-exp-'));
  try {
    const r = adb(['pull', path, join(dir, 'file')]);
    assert.equal(r.status, 0, `adb pull ${path}: ${r.stderr || r.stdout}`);
    return readFileSync(join(dir, 'file'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
export async function saved(path: string, ms = 30_000): Promise<Buffer> {
  const size = () => Number(sh(`stat -c %s ${quote(path)} 2>/dev/null || echo 0`, false).trim());
  assert.ok((await eventually(size, (n) => n > 0, ms, 300)) > 0, `${path} is written`);
  return pull(path);
}
/** What is in a zip, unpacked by macOS's `ditto` (CLAUDE.md, "Test data"): NFC path → bytes. */
export function unzipped(zip: Buffer): Record<string, Buffer> {
  const dir = mkdtempSync(join(tmpdir(), 'tegg-exp-'));
  try {
    const out = join(dir, 'out');
    writeFileSync(join(dir, 'export.zip'), zip);
    execFileSync('ditto', ['-x', '-k', join(dir, 'export.zip'), out]);
    const all: Record<string, Buffer> = {};
    const walk = (d: string) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else all[relative(out, p).normalize('NFC')] = readFileSync(p); } };
    walk(out);
    return all;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/** Vault files whose bytes, size, inode or time differ, or that are only on one side. */
export function vaultChanges(vault: string, before: Record<string, FileState>): string[] {
  const now = fileState(vault);
  return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((k) => JSON.stringify(before[k]) !== JSON.stringify(now[k])).sort();
}

const FILL = '/data/local/tmp/tegg-la-fill';
/** Leaves about `leftMb` MB free on the phone (`/data` holds the cache and the shared storage), until `emptyDisk`. */
export function fillDisk(leftMb: number): void {
  const free = Number(sh('df -k /data | tail -1').trim().split(/\s+/)[3]);
  assert.ok(free > leftMb * 1024, `setup: ${free} KB are free`);
  sh(`fallocate -l ${(free - leftMb * 1024) * 1024} ${FILL}`);
  const left = Number(sh('df -k /data | tail -1').trim().split(/\s+/)[3]);
  assert.ok(left <= (leftMb + 4) * 1024, `setup: the disk is nearly full (${left} KB free)`);
}
export const emptyDisk = () => sh(`rm -f ${FILL}`, false);

// ------------------------------------------------------------------------------------------------ PDFs

type Placed = { x: number; y: number; w: number; h: number };
export type PdfPage = { width: number; height: number; text: string; lines: (Placed & { text: string })[]; images: (Placed & { pw: number; ph: number })[]; corner: [number, number, number]; ink: number };
export type Pdf = { title: string | null; pages: PdfPage[] };
let tool: string | undefined;
export function pdfInfo(bytes: Buffer): Pdf {
  if (!tool) {
    const bin = join(mkdtempSync(join(tmpdir(), 'tegg-pdfinfo-')), 'pdfinfo');
    execFileSync('swiftc', ['-O', resolve(REPO, 'app/e2e/helpers/pdfinfo.swift'), '-o', bin], { stdio: 'ignore' });
    tool = bin;
  }
  const file = `${tool}-${Math.random().toString(36).slice(2, 8)}.pdf`;
  writeFileSync(file, bytes);
  return JSON.parse(execFileSync(tool, [file], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).normalize('NFC')) as Pdf;
}
export function dropPdfTool(): void {
  if (tool) rmSync(join(tool, '..'), { recursive: true, force: true });
  tool = undefined;
}
/** Text without white space: PDFKit breaks lines where the page does. */
export const solid = (s: string) => s.normalize('NFC').replace(/\s+/g, '');
export const pdfText = (p: Pdf) => solid(p.pages.map((x) => x.text).join('\n'));
/** The first of `parts` that doesn't come after the one before it; null when all do. */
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
