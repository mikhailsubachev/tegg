// Slice AND-7, the L5p helpers of docs/acceptance/android-views.md (RA39, RA40) and docs/contracts/android-views.md:
// the base, overlay and runtime vaults of the criteria's "Fixtures", seeding `phoneViewSort` / `typeSort`, the sort line
// (contract §3), the sort sheet and its choosers (§4), the link-chip List rows (§6), and probes of the recorded
// `ui_state_set` calls. No AC outcome is asserted here except through `must` and the `need*` lookups, which turn a
// missing element into an AssertionError instead of a timeout (TS-I1). Written from the ACs and the contract (D-61).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { type FakeVault } from '../ui/test/fake-core';
import {
  B, PH, eventually, flat, loadVault, main, must, nfc, phoneVault, rect, rx, seen, sleep, tap, ui, type PhoneHandle,
} from './phone-helpers';
import { panelHeaders, panelOf, panelRows, tab, tablist, tabs } from './views-helpers';

export type Level = { by: string; order: 'asc' | 'desc' };
/** `title desc` → `{ by: 'title', order: 'desc' }` (the criteria's notation). */
export const lv = (s: string): Level[] => s.split(',').map((x) => x.trim()).filter(Boolean).map((x) => {
  const [by, order] = x.split(/\s+/);
  return { by, order: order === 'desc' ? 'desc' : 'asc' };
});
export const NFD = (s: string) => s.normalize('NFD');
/** RA39's storage key of a view tab: `tab:<type key>/<name key>`, NFC, lower case. */
export const tabKey = (type: string, name: string) => `tab:${nfc(type)}/${nfc(name).toLowerCase()}`;
export const P26 = 'Přečtené 2026';
export const ROZ = 'Rozečtené';
export const VYB = 'Výborné knihy';
export const ZANR = 'Podle žánru';
export const P26_KEY = tabKey('book', P26);

// ------------------------------------------------------------------------------------------------ fixtures

const BOOK_VIEWS_LINE = 'views: [Rozečtené, Přečtené 2026, Výborné knihy]\n';
export function swapIn(files: Record<string, string>, path: string, from: string, to: string) {
  const t = files[nfc(path)];
  assert.ok(t !== undefined && t.includes(from), `setup: ${path} holds ${JSON.stringify(from)}`);
  files[nfc(path)] = t.replace(from, to);
}
/** The base: `views/` + `new-empty/.tegg/` + `phone/` (android-views "Fixtures"). */
export const baseVault = (edit?: (f: Record<string, string>) => void): FakeVault => phoneVault((f) => edit?.(f));
/** The base + the overlay `views-display/` (its `book.yml` `views:` items, R228). */
export const displayOverlay = (edit?: (f: Record<string, string>) => void): FakeVault =>
  loadVault('Knihovna', ['views', 'new-empty/.tegg', 'phone', 'views-display'], (f) => edit?.(f));
/** The runtime List tab: `book.yml`'s line 13 as a block list with `Výborné knihy` an own List (R220). */
export const RUNTIME_LIST_VIEWS = 'views:\n  - Rozečtené\n  - Přečtené 2026\n  - name: Výborné knihy\n    view: list\n';
export const runtimeListVault = (edit?: (f: Record<string, string>) => void): FakeVault => baseVault((f) => {
  swapIn(f, PH.book, BOOK_VIEWS_LINE, RUNTIME_LIST_VIEWS);
  edit?.(f);
});
export const bookViewsLine = (f: Record<string, string>, line: string) => swapIn(f, PH.book, BOOK_VIEWS_LINE, line);
/** `tests/fixtures/vaults/tags/` + `new-empty/.tegg` (R80, R82). */
export const tagsVault = () => loadVault('Štítky', ['tags', 'new-empty/.tegg']);
export const TAGS_NOW = '2026-10-22T10:00:00+02:00';
/** `tests/fixtures/vaults/queries/` + `new-empty/.tegg` (queries.md). */
export const queriesVault = () => loadVault('Dotazy', ['queries', 'new-empty/.tegg']);
export const QUERIES_NOW = '2026-11-10T10:00:00+01:00';
export const PORADA7 = 'Schůzky/2026-10-07 Týdenní porada.md';
export const T123 = ['Tasks/Poslat návrh rozpočtu Janě.md', 'Tasks/Zarezervovat místo v Lisabonu.md', 'Tasks/Připravit program výjezdu.md'];
/** A runtime Book file (frontmatter as the fixture's books). */
export function bookFile(o: { id: string; title: string; author?: string; status?: string; rating?: string; genres?: string[]; finished?: string }): string {
  return [
    '---', `id: ${o.id}`, 'type: book', `title: ${o.title}`, ...(o.author ? [`author: "[[${o.author}]]"`] : []), `status: ${o.status ?? 'To read'}`,
    ...(o.rating ? [`rating: ${o.rating}`] : []), ...(o.genres ? [`genres: [${o.genres.join(', ')}]`] : []), ...(o.finished ? [`finished: ${o.finished}`] : []),
    'created: 2026-11-17T08:00:00+01:00', 'modified: 2026-11-17T08:00:00+01:00', '---', 'Text knihy.', '',
  ].join('\n');
}
/** The views fixture's clock (en-US collation for the (C) runs). */
export const EN_US = { region: 'en-US', prelude: `import { setCollationLocale as __tcl } from '/src/i18n/collate.ts'; __tcl('en-US');` };

/** `ui-state.json` at start: light theme, with `phoneViewSort` and `typeSort` as given (absent when not given). */
export function uiWith(o: { phone?: Record<string, Level[]>; typeSort?: Record<string, Level[] | Level>; extra?: Record<string, unknown>; theme?: 'light' | 'dark' } = {}) {
  return ui({ theme: o.theme ?? 'light', extra: { ...(o.phone ? { phoneViewSort: o.phone } : {}), ...(o.typeSort ? { typeSort: o.typeSort } : {}), ...(o.extra ?? {}) } });
}

// ------------------------------------------------------------------------------------------------ the line and the sheet

/** Contract §3: the type page's sort line, a button. */
export const sortLineButton = (page: Page) => main(page).locator('button.phone-sort-line');
/** Any sort line (the query page's is a `p`). */
export const anySortLine = (page: Page) => main(page).locator('.phone-sort-line');
export async function lineText(page: Page): Promise<string> {
  return (await seen(sortLineButton(page), 1500)) ? flat(await sortLineButton(page).first().innerText()) : '';
}
/** Waits until the type page's line reads `want` (returns what it read). */
export async function lineIs(page: Page, want: string, ms = 2000): Promise<string> {
  return eventually(() => lineText(page), (t) => t === nfc(want), ms);
}
/** RA39: the `dialog` `Sort`. */
export const sortSheet = (page: Page) => page.getByRole('dialog', { name: rx('Sort') });
export const PROP = /^⟦*(Sort by|then by)⟧?: /;
export const ORDER = /^⟦*Order: /;
export const propButtons = (s: Locator) => s.getByRole('button', { name: PROP });
export const orderButtons = (s: Locator) => s.getByRole('button', { name: ORDER });
export const sheetButton = (s: Locator, name: string) => s.getByRole('button', { name: rx(name) });
/** The open chooser's `listbox` (inside the sheet, RA39). */
export const listboxIn = (s: Locator) => s.getByRole('listbox');

/** An element's accessible name as the harness reads it: `aria-label`, `aria-labelledby`, else its text. */
export async function nameOf(loc: Locator): Promise<string> {
  return loc.first().evaluate((e) => {
    const by = (e.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
    return (e.getAttribute('aria-label') ?? (by || (e as HTMLElement).innerText || '')).replace(/\s+/g, ' ').trim().normalize('NFC');
  });
}
async function namesOf(loc: Locator): Promise<string[]> {
  const out: string[] = [];
  for (let i = 0; i < (await loc.count()); i++) out.push(await nameOf(loc.nth(i)));
  return out;
}
/** The sheet's levels in DOM order as `[property chooser name, order chooser name]`. */
export async function sheetLevels(page: Page): Promise<[string, string][]> {
  const s = sortSheet(page);
  if (!(await seen(s, 500))) return [];
  const p = await namesOf(propButtons(s));
  const o = await namesOf(orderButtons(s));
  return p.map((x, i) => [x, o[i] ?? '']);
}
export async function sheetLevelsAre(page: Page, want: [string, string][], ms = 1500) {
  return eventually(() => sheetLevels(page), (l) => JSON.stringify(l) === JSON.stringify(want.map(([a, b]) => [nfc(a), nfc(b)])), ms);
}
/** Taps the sort line and waits for the sheet (RA39). */
export async function openSheet(page: Page): Promise<Locator> {
  await tap(page, sortLineButton(page), 'the sort line (button.phone-sort-line, contract §3)');
  return must(sortSheet(page), 'the dialog "Sort" (RA39)', 2000);
}
export const sheetOpen = (page: Page) => seen(sortSheet(page), 300);
/** Opens a chooser by its button and returns its listbox. */
export async function openChooser(page: Page, button: Locator, what: string): Promise<Locator> {
  await tap(page, button, what);
  return must(listboxIn(sortSheet(page)), `${what}: its listbox inside the sheet`, 1500);
}
export async function optionNames(list: Locator): Promise<string[]> {
  return namesOf(list.getByRole('option'));
}
/** Opens a chooser and taps an option. */
export async function choose(page: Page, button: Locator, option: string, what: string) {
  const l = await openChooser(page, button, what);
  await tap(page, l.getByRole('option', { name: rx(option) }), `${what}: the option ${option}`);
}
/** The level's property chooser (0-based). */
export const propAt = (page: Page, i: number) => propButtons(sortSheet(page)).nth(i);
export const orderAt = (page: Page, i: number) => orderButtons(sortSheet(page)).nth(i);
/** The level groups (RA39: one `group` per level). */
export const levelGroups = (page: Page) => sortSheet(page).getByRole('group').filter({ has: page.getByRole('button', { name: PROP }) });

// ------------------------------------------------------------------------------------------------ ui-state

/** The `ui_state_set` states recorded since call index `from`. */
export async function uiSets(core: PhoneHandle, from = 0): Promise<any[]> {
  return (await core.calls()).slice(from).filter((c) => c.cmd === 'ui_state_set').map((c) => (c.args as any)?.state);
}
export const callCount = async (core: PhoneHandle) => (await core.calls()).length;
export async function stored(core: PhoneHandle): Promise<any> {
  return (await core.uiState()) as any;
}
/** The stored phone sort of a tab key (undefined: no entry). */
export async function phoneSortStored(core: PhoneHandle, key: string): Promise<Level[] | undefined> {
  return (await stored(core))?.phoneViewSort?.[key];
}
/** Top-level keys that differ between two states. */
export const changedKeys = (a: Record<string, unknown> | null | undefined, b: Record<string, unknown> | null | undefined) =>
  [...new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})])].filter((k) => JSON.stringify((a ?? {})[k]) !== JSON.stringify((b ?? {})[k])).sort();
/** Runs `act` and asserts it made exactly one `ui_state_set` whose state differs from the previous only in `key`. */
export async function oneSet(core: PhoneHandle, what: string, key: string, act: () => Promise<void>): Promise<any> {
  const before = await stored(core);
  const n = await callCount(core);
  await act();
  const sets = await eventually(() => uiSets(core, n), (s) => s.length >= 1, 1500);
  await sleep(300);
  const all = await uiSets(core, n);
  assert.equal(all.length, 1, `${what}: one ui_state_set (${all.length}; ${sets.length} at first)`);
  // The app's first write also stores its read defaults (as phone_tabs.ac.test.ts's UI_DEFAULTS); those don't count.
  const DEFAULTS: Record<string, unknown> = { typeSort: {}, otherPropertiesOpen: false, propertiesOpen: true };
  assert.deepEqual(changedKeys({ ...DEFAULTS, ...(before ?? {}) }, { ...DEFAULTS, ...all[0] }), [key], `${what}: the stored ui-state differs only in ${key}`);
  return all[0];
}
/** Asserts no `ui_state_set` since call index `from`. */
export async function noSet(core: PhoneHandle, from: number, what: string) {
  await sleep(300);
  assert.equal((await uiSets(core, from)).length, 0, `${what}: no ui_state_set`);
}

// ------------------------------------------------------------------------------------------------ the view

export { panelHeaders, panelOf, panelRows, tab, tablist, tabs };
/** Selects a view tab by a tap; the tab is found by its NFC name, also when the page writes it NFD. */
export async function selectTabByTap(page: Page, name: string) {
  const all = await eventually(() => tabs(page), (t) => t.some((x) => nfc(x.name) === nfc(name) || nfc(x.text) === nfc(name)), 3000);
  const i = all.findIndex((x) => nfc(x.name) === nfc(name) || nfc(x.text) === nfc(name));
  assert.ok(i >= 0, `the tab ${name}`);
  await tap(page, tablist(page).locator('[role="tab"]').nth(i), `the tab ${name}`);
  const sel = await eventually(async () => (await tabs(page)).findIndex((t) => t.selected), (x) => x === i, 3000);
  assert.equal(sel, i, `${name} is selected`);
}
export async function rowsAre(page: Page, want: string[], ms = 1500): Promise<string[]> {
  return eventually(() => panelRows(page), (r) => JSON.stringify(r) === JSON.stringify(want.map(nfc)), ms);
}
export async function headersAre(page: Page, want: string[], ms = 1500): Promise<string[]> {
  return eventually(async () => (await panelHeaders(page)).map(flat), (h) => JSON.stringify(h) === JSON.stringify(want.map(nfc)), ms);
}
/** Header `th`s of the panel's table by their leading word. */
export const headerCell = (page: Page, column: string) => panelOf(page).getByRole('columnheader', { name: new RegExp(`^⟦?${column}`) });
/** The registered commands (`__TEGG_TEST__.commands()`, ms3-shell §3.7). */
export async function registry(page: Page): Promise<Set<string>> {
  const l = await page.evaluate(() => ((window as any).__TEGG_TEST__?.commands?.() ?? []) as string[]).catch(() => [] as string[]);
  return new Set(l.map((x) => String(x).normalize('NFC')));
}
/** `__TEGG_TEST__.run(id)` (android-phone §12.2): 'ok' or 'rejected: …'. */
export async function runId(page: Page, id: string): Promise<string> {
  return page.evaluate((cmd) => {
    const t = (window as any).__TEGG_TEST__;
    if (typeof t?.run !== 'function') return 'rejected: no __TEGG_TEST__.run';
    return Promise.resolve(t.run(cmd)).then(() => 'ok', (e: unknown) => `rejected: ${String((e as Error)?.message ?? e)}`);
  }, id);
}

// ------------------------------------------------------------------------------------------------ link-chip Lists (§6)

const esc = (s: string) => nfc(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
/** The List row (`li`) of a result path. */
export const rowOf = (scope: Locator, path: string) => scope.locator(`li:has([data-query-result="${esc(path)}"]), li[data-query-result="${esc(path)}"]`).first();
/** The link chip of a result path inside its row. */
export const chipOf = (scope: Locator, path: string) => scope.locator(`a[data-query-result="${esc(path)}"], [data-query-result="${esc(path)}"] a, li:has([data-query-result="${esc(path)}"]) [role="link"]`).first();
export type RowProbe = { path: string; links: string[]; text: string; height: number; width: number; bg: string; borderTop: string; borderBottom: string; chipWidth: number; chipRight: number; rowRight: number };
/** Every List row (an `li` holding a result) in `scope`, in DOM order. */
export async function listRows(scope: Locator): Promise<RowProbe[]> {
  return scope.first().evaluate((root) => {
    const lis = [...root.querySelectorAll('li')].filter((li) => li.matches('[data-query-result]') || li.querySelector('[data-query-result]')) as HTMLElement[];
    return lis.filter((li) => li.getClientRects().length > 0).map((li) => {
      const res = (li.getAttribute('data-query-result') ?? li.querySelector('[data-query-result]')?.getAttribute('data-query-result') ?? '').normalize('NFC');
      const links = [...li.querySelectorAll('a[href], a[data-query-result], [role="link"]')] as HTMLElement[];
      const r = li.getBoundingClientRect();
      const s = getComputedStyle(li);
      const chip = links[0]?.getBoundingClientRect();
      return {
        path: res, links: links.map((a) => (a.getAttribute('aria-label') ?? a.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC')), text: (li.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'),
        height: r.height, width: r.width, bg: s.backgroundColor, borderTop: `${s.borderTopWidth} ${s.borderTopStyle}`, borderBottom: `${s.borderBottomWidth} ${s.borderBottomStyle}`,
        chipWidth: chip?.width ?? 0, chipRight: chip?.right ?? 0, rowRight: r.right,
      };
    });
  }).catch(() => []);
}
/** AC-59's look and target rules for every row of `scope`; returns the problems. */
export async function chipRowProblems(scope: Locator, how: string): Promise<string[]> {
  const rows = await listRows(scope);
  const bad: string[] = [];
  if (rows.length === 0) bad.push(`${how}: no List row (li) holding a result`);
  for (const r of rows) {
    if (r.height < 48 - 0.5) bad.push(`${how}: ${r.path}: row ${Math.round(r.height)} px high (< 48)`);
    if (r.chipWidth <= 0) bad.push(`${how}: ${r.path}: no link chip in the row`);
    else if (r.chipWidth >= r.width - 1) bad.push(`${how}: ${r.path}: the chip is as wide as its row (${Math.round(r.chipWidth)} of ${Math.round(r.width)} px), a full-width bar`);
    if (!/^(rgba\(0, 0, 0, 0\)|transparent)$/.test(r.bg)) bad.push(`${how}: ${r.path}: the row has its own background ${r.bg}`);
    for (const b of [r.borderTop, r.borderBottom]) if (!/^0px|none$/.test(b) && !/ none$/.test(b)) bad.push(`${how}: ${r.path}: the row has a divider (${b})`);
  }
  return bad;
}
/** The chip's look (AC-59: as the desktop's chip for the same object in the same theme). */
export async function chipLook(chip: Locator): Promise<Record<string, string>> {
  return chip.first().evaluate((a) => {
    const s = getComputedStyle(a);
    return {
      borderRadius: s.borderTopLeftRadius, backgroundColor: s.backgroundColor, padding: `${s.paddingTop} ${s.paddingRight} ${s.paddingBottom} ${s.paddingLeft}`,
      fontFamily: s.fontFamily, fontSize: s.fontSize, fontWeight: s.fontWeight,
    };
  });
}
export { B, nfc, rect };
