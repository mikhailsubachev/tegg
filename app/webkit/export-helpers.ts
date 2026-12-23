// Helpers for the slice EX-1 WebKit tests (L5, L5p): docs/contracts/v1-export.md §5…§7, docs/acceptance/export.md. The
// fixture vault tests/fixtures/vaults/export/ in the fake core, the dialog `Export note`, what reaches `export_write` and
// `export_pdf`, and the print page `/export.html` measured at the width of its text area. No AC assertions here except
// `must`, `click` and the lookups named `need…`/`open…`, which fail as assertions (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { installFakeCore, type FakeOptions, type UiStateDto } from '../ui/test/fake-core';
import type { ExportDoc, FakeExportOptions } from '../ui/test/fake-export';
import { bodyAt, chybiObrazek, docOf, dotazy, expectedFile, planZahrady, QUERIES, rozbita, sirokaMapa, vaultFile, vlozeni } from '../../packages/doc/test/export-data';
import { callsOf, click, eventually, main, must, nfc, runCommand, seen, sleep, type FakeCoreHandle, type FakeVault } from './capture-helpers';
import { absent, start } from './helpers';
import { flat, loadVault, rx } from './phone-helpers';

export { bodyAt, chybiObrazek, docOf, dotazy, expectedFile, planZahrady, QUERIES, rozbita, sirokaMapa, vaultFile, vlozeni };
export { callsOf, click, eventually, flat, main, must, nfc, runCommand, rx, seen, sleep };
export type { ExportDoc, FakeCoreHandle, FakeVault };

/** The notes of the fixture (its README). */
export const EX = {
  plan: 'Pages/Plán zahrady.md', jen: 'Pages/Jen text.md', vlozeni: 'Pages/Vložení.md', dotazy: 'Pages/Dotazy.md', dlouha: 'Pages/Dlouhá.md',
  chybi: 'Pages/Chybí obrázek.md', rozbita: 'Pages/Rozbitá hlavička.md', plot: 'Projekty/Nový plot.md', kos: '.trash/Pages/Stará zahrada.md',
} as const;
/** The fixture's Image and PDF objects that are exported themselves (FR-EXP-02 AC-13), and how their file is written. */
export const MEDIA = [
  { path: 'Images/Záhon.md', title: 'Záhon', name: 'Záhon.png', markdown: '![Záhon.png](attachments/Záhon.png)', plain: '[Image: Záhon.png]', saves: '1 image' },
  { path: 'PDFs/Rozpočet.md', title: 'Rozpočet', name: 'Rozpočet.pdf', markdown: '[Rozpočet.pdf](attachments/Rozpočet.pdf)', plain: '[PDF: Rozpočet.pdf]', saves: '1 PDF' },
] as const;
/** The test clock: Tuesday 22 Dec 2026, 10:00 in Prague (`test.use({ timezoneId: 'Europe/Prague' })`). */
export const NOW = '2026-12-22T10:00:00+01:00';
export const PLANTS_YML = '.tegg/queries/Všechny rostliny.yml';

/** `new-empty/.tegg/` and the fixture over it, as its README says. */
export const exportVault = (edit?: (files: Record<string, string>, bin: Record<string, string>) => void): FakeVault => loadVault('Zahrada', ['new-empty/.tegg', 'export'], edit);
export function swap(files: Record<string, string>, path: string, from: string, to: string) {
  const p = nfc(path);
  assert.ok(files[p]?.includes(from), `setup: ${p} holds ${JSON.stringify(from)}`);
  files[p] = files[p].replace(from, () => to);
}
export const ui = (theme: UiStateDto['theme'] = 'light'): UiStateDto =>
  ({ version: 1, theme, sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, dateTime: { date: 'iso', time: '24', week: 'monday' } });

// ------------------------------------------------------------------------------------------------ the note and the dialog

export type StartEX = FakeOptions & { vault?: FakeVault; route?: string; theme?: UiStateDto['theme'] };
export async function startAt(page: Page, route: string, o: StartEX = {}): Promise<FakeCoreHandle> {
  const { theme, vault, ...rest } = o;
  await page.addInitScript((r) => { const w = window as any; w.__TEGG_REGION__ = 'cs'; w.__TEGG_ROUTE__ = r; }, nfc(route));
  await page.clock.setFixedTime(new Date(NOW));
  return start(page, { ...rest, vault: vault ?? exportVault(), uiState: ui(theme) });
}
export const body = (page: Page) => main(page).getByRole('textbox', { name: rx('Note body') });
/** Opens a note of the fixture and waits for its editor. */
export async function openNoteAt(page: Page, path: string, o: StartEX = {}): Promise<FakeCoreHandle> {
  const core = await startAt(page, `note/${path}`, o);
  await must(body(page), `setup: the editor of ${path}`, 8000);
  return core;
}
export const dialog = (page: Page) => page.getByRole('dialog', { name: rx('Export note') });
/** `Export…` from the palette, then the dialog. */
export async function openExport(page: Page): Promise<Locator> {
  await runCommand(page, 'Export…');
  return must(dialog(page), 'dialog "Export note" (v1-export §6.1)');
}
export type Format = 'Markdown' | 'Plain text' | 'PDF';
export const format = (page: Page, name: Format) => dialog(page).getByRole('radiogroup', { name: rx('Format') }).getByRole('radio', { name: rx(name) });
export const size = (page: Page, name: 'A4' | 'Letter') => dialog(page).getByRole('radiogroup', { name: rx('Page size') }).getByRole('radio', { name: rx(name) });
export const properties = (page: Page) => dialog(page).getByRole('checkbox', { name: rx('Include properties') });
export const exportBtn = (page: Page) => dialog(page).getByRole('button', { name: rx('Export…') });
export const cancelBtn = (page: Page) => dialog(page).getByRole('button', { name: rx('Cancel') });
export const savesAs = (page: Page) => dialog(page).locator('p.export-saves-as');
export const alertIn = (page: Page, text: string) => dialog(page).getByRole('alert').filter({ hasText: text });
/** In the window, after the dialog has closed (§6.1): `Exporting…`, the failure, `Exported to…`. */
export const running = (page: Page) => page.getByRole('status').filter({ hasText: 'Exporting…' });
export const failure = (page: Page) => page.getByRole('alert').filter({ hasText: 'The note couldn\'t be exported.' });
export const done = (page: Page) => page.getByRole('status').filter({ hasText: 'Exported to' });

export const isChecked = (loc: Locator) => loc.isChecked({ timeout: 1000 }).catch(() => null);
export async function mustBeChecked(loc: Locator, want: boolean, what: string) {
  assert.equal(await eventually(() => isChecked(loc), (v) => v === want, 2000), want, what);
}
export async function choose(page: Page, name: Format) {
  await click(format(page, name), `radio "${name}"`);
  await mustBeChecked(format(page, name), true, `"${name}" is chosen`);
}
export async function setProperties(page: Page, on: boolean) {
  await must(properties(page), 'checkbox "Include properties"');
  if ((await isChecked(properties(page))) !== on) await click(properties(page), 'checkbox "Include properties"');
  await mustBeChecked(properties(page), on, `"Include properties" is ${on ? 'on' : 'off'}`);
}
export async function savesAsIs(page: Page, want: string) {
  await must(savesAs(page), 'the line "Saves as…"');
  assert.equal(await eventually(async () => flat(await savesAs(page).innerText()), (t) => t === want), want, 'the line "Saves as…"');
}

export const EXPORT_CALLS = ['export_pick', 'export_write', 'export_pdf', 'export_reveal'];
export async function exportCalls(core: FakeCoreHandle): Promise<{ cmd: string; args: any }[]> {
  return (await core.calls()).filter((c) => EXPORT_CALLS.includes(c.cmd)).map((c) => ({ cmd: c.cmd, args: c.args as any }));
}
/** The `n`th call of `cmd` (from 1), waited for. */
export async function needCall(core: FakeCoreHandle, cmd: string, n = 1, ms = 5000) {
  const calls = await eventually(() => callsOf(core, cmd), (c) => c.length >= n, ms);
  assert.equal(calls.length, n, `${cmd} is called ${n === 1 ? 'once' : `${n} times`}`);
  return calls[n - 1] as unknown as { cmd: string; args: any; seq: number; endSeq?: number; ok?: boolean };
}
/** The dialog from the palette, the format, the properties when given, `Export…`, and the message at the end. */
export async function exportAs(page: Page, core: FakeCoreHandle, name: Format, o: { properties?: boolean } = {}): Promise<any> {
  const cmd = name === 'PDF' ? 'export_pdf' : 'export_write';
  const before = (await callsOf(core, cmd)).length;
  await openExport(page);
  await choose(page, name);
  if (o.properties !== undefined) await setProperties(page, o.properties);
  await click(exportBtn(page), 'button "Export…"');
  const call = await needCall(core, cmd, before + 1);
  // The message of an earlier export may still show: this one has ended when its call has answered and nothing runs.
  assert.equal(await eventually(async () => (await callsOf(core, cmd))[before]?.ok, (ok) => ok !== undefined), true, `${cmd} succeeds`);
  assert.ok(await absent(running(page)), 'nothing runs any more');
  await must(done(page), 'the message "Exported to…"');
  return call.args;
}

/** Every vault file, text and binary, and the number of vault writes. */
export async function vaultState(core: FakeCoreHandle): Promise<unknown> {
  const bin = await core.binary();
  return { files: await core.files(), bin: Object.fromEntries(Object.entries(bin).map(([k, v]) => [k, Buffer.from(v).toString('base64')])), writes: await core.writes() };
}

// ------------------------------------------------------------------------------------------------ the print page (§6.3)

const MM = 96 / 25.4;
/** The text area at 96 dpi: the paper less 20 mm on each side. */
export const AREA = { a4: { w: 170 * MM, h: 257 * MM }, letter: { w: 175.9 * MM, h: 239.4 * MM } } as const;
export type Paper = keyof typeof AREA;
export type PrintOptions = { page?: Paper; properties?: boolean; vault?: FakeVault; dark?: boolean; beforeGoto?: () => Promise<void>; wait?: boolean };

export const paper = (page: Page) => page.locator('main.export-page');
export const readyCalls = (core: FakeCoreHandle) => callsOf(core, 'export_page_ready');
/** `/export.html` in a window as wide as the text area; waits for `data-ready` unless `wait` is false. */
export async function openPrint(page: Page, doc: ExportDoc, o: PrintOptions = {}): Promise<FakeCoreHandle> {
  const size = o.page ?? 'a4';
  await page.setViewportSize({ width: Math.ceil(AREA[size].w), height: 900 });
  await page.emulateMedia({ colorScheme: o.dark ? 'dark' : 'light' });
  await page.clock.setFixedTime(new Date(NOW));
  const answers: FakeExportOptions = { page: { doc, properties: o.properties ?? false, page: size } };
  const core = await installFakeCore(page, o.vault ?? exportVault(), { uiState: ui(o.dark ? 'dark' : 'light'), export: answers });
  await o.beforeGoto?.();
  await page.goto('/export.html');
  if (o.wait !== false) await needReady(page, core);
  return core;
}
export async function needReady(page: Page, core: FakeCoreHandle, ms = 8000) {
  await must(page.locator('main.export-page[data-ready]'), 'the print page is ready (main.export-page[data-ready], v1-export §6.3)', ms);
  const calls = await eventually(() => readyCalls(core), (c) => c.length > 0, 2000);
  assert.deepEqual(calls.map((c) => c.args), [{ ok: true }], 'export_page_ready { ok: true }, once');
}
export const pageText = async (page: Page) => flat(await paper(page).innerText());
/** Each of `parts` is in `text`, after the one before it. */
export function inOrder(text: string, parts: string[], what: string) {
  let at = 0;
  for (const p of parts) {
    const i = text.indexOf(p, at);
    assert.ok(i >= 0, `${what}: ${JSON.stringify(p)} comes after ${JSON.stringify(text.slice(Math.max(0, at - 40), at))}`);
    at = i + p.length;
  }
}

export type Box = { kind: 'line' | 'image' | 'map' | 'row'; top: number; bottom: number; left: number; right: number; text: string; heading: boolean; head: boolean };
export type Layout = { width: number; starts: number[]; boxes: Box[] };
/** What is drawn, from the top of the page's `main`: every line of text, image, map and table row, and where the
 *  elements with `data-page-start` begin. */
export async function layout(page: Page): Promise<Layout> {
  return paper(page).evaluate((root) => {
    const o = root.getBoundingClientRect();
    const boxes: any[] = [];
    const add = (kind: string, r: DOMRect, el: Element, text: string) => {
      if (r.width === 0 || r.height === 0) return;
      boxes.push({ kind, top: r.top - o.top, bottom: r.bottom - o.top, left: r.left - o.left, right: r.right - o.left, text: text.replace(/\s+/g, ' ').trim(), heading: !!el.closest('h1, h2, h3, h4, h5, h6'), head: !!el.closest('thead') });
    };
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement!;
      if (!(n.textContent ?? '').trim() || el.closest('svg, script, style')) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) add('line', r, el, n.textContent ?? '');
    }
    for (const e of root.querySelectorAll('img')) add('image', e.getBoundingClientRect(), e, e.alt);
    for (const e of root.querySelectorAll('figure.export-map > svg')) add('map', e.getBoundingClientRect(), e, '');
    for (const e of root.querySelectorAll('tr')) add('row', e.getBoundingClientRect(), e, e.innerText);
    const starts = [...root.querySelectorAll('[data-page-start]')].map((e) => e.getBoundingClientRect().top - o.top);
    return { width: o.width, starts, boxes: boxes.sort((a, b) => a.top - b.top || a.left - b.left) };
  });
}
/** The boxes page by page. The first page starts at the top; the start of a box decides its page (with 4 px, and 3 px
 *  below, since the box of a line of text can be a little taller than the line). */
export function pagesOf(l: Layout): { start: number; boxes: Box[] }[] {
  const first = Math.min(...l.boxes.map((b) => b.top));
  const starts = l.starts.length && l.starts[0] <= first + 1 ? l.starts : [0, ...l.starts];
  const out = starts.map((start) => ({ start, boxes: [] as Box[] }));
  for (const b of l.boxes) {
    let i = starts.length - 1;
    while (i > 0 && starts[i] > b.top + 4) i--;
    out[i].boxes.push(b);
  }
  return out;
}
/** No line, image, map or row goes over the end of its page, by the marked breaks and the page's height. A row taller
 *  than a page may (`tallRows`); its lines may not. */
export function assertNothingCut(l: Layout, size: Paper, o: { tallRows?: boolean } = {}) {
  const { h } = AREA[size];
  assert.deepEqual(l.starts, [...l.starts].sort((a, b) => a - b), 'the breaks are in reading order');
  pagesOf(l).forEach((p, i, all) => {
    const end = Math.min(p.start + h, all[i + 1]?.start ?? Infinity);
    const cut = p.boxes.filter((b) => b.bottom > end + 3 && !(o.tallRows && b.kind === 'row' && b.bottom - b.top > h));
    assert.deepEqual(cut.map((b) => `${b.kind} "${b.text.slice(0, 40)}" to ${Math.round(b.bottom - p.start)} of ${Math.round(end - p.start)} px`), [], `page ${i + 1}: nothing is cut by its end`);
  });
}

const link = (name: string) => ({ [name]: { kind: 'file' as const, path: `_attachments/${name}` } });
export const dlouha = () => docOf(EX.dlouha, 'Dlouhá', vaultFile(EX.dlouha), { links: { ...link('Široký plán.png'), ...link('Vysoký strom.png'), ...link('Záhon.png') } });
/** A synthetic note `Zkouška` with this body. */
export const noteOf = (text: string, o: Partial<ExportDoc> = {}) => docOf('Pages/Zkouška.md', 'Zkouška', text, { from: 0, ...o });
/** The 75 plants as the table of one query block. */
export function allPlants(): ExportDoc {
  const q = QUERIES()[1];
  const row = (i: number) => { const t = `Rostlina ${String(i + 1).padStart(2, '0')}`; return { path: `Rostliny/${t}.md`, cells: [t, ['Slunce', 'Polostín', 'Stín'][i % 3], String(10 + i)] }; };
  return noteOf('Tabulka:\n\n```query\nsaved: Všechny rostliny\nlimit: 200\n```\n', { queries: [{ ...q, more: null, groups: [{ name: null, rows: Array.from({ length: 75 }, (_, i) => row(i)) }] }] });
}
export const PLANTS = Array.from({ length: 75 }, (_, i) => `Rostlina ${String(i + 1).padStart(2, '0')}`);
