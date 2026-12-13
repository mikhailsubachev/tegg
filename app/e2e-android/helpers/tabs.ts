// Slice AND-6, LA helpers: the note tabs on the device (docs/contracts/android-note-tabs.md §3 DOM, §10 hooks).
// Test infrastructure only (TS-I1): every check that can fail is in the test.
import assert from 'node:assert/strict';
import { eventually, pushVault, sh, quote, type WebView } from './device.ts';

export type TabKey = 'note' | 'properties' | 'outline' | 'links' | 'graph';
export const TAB_KEYS: TabKey[] = ['note', 'properties', 'outline', 'links', 'graph'];
export const TABLIST = 'header[role="banner"] [role="tablist"][aria-label="Note views"][data-note-tabs]';
export const tabSel = (k: TabKey) => `[role="tab"][data-note-tab="${k}"]`;
export const panelSel = (k: TabKey) => `section[role="tabpanel"][data-note-panel="${k}"]`;
export const subTabSel = (k: 'backlinks' | 'related') => `[role="tab"][data-links-tab="${k}"]`;

/** Fixtures in shared storage, READMEs and generators removed. */
function push(dirs: string[], name: string): string {
  const root = pushVault(dirs.map((d) => `tests/fixtures/vaults/${d}`), name);
  sh(`rm -f ${quote(`${root}/README.md`)} ${quote(`${root}/make-hub.mjs`)} ${quote(`${root}/make-phone.mjs`)}`, false);
  return root;
}
export const pushLinks = () => push(['backlinks', 'new-empty/.tegg'], 'Odkazy');
export const pushOutline = () => push(['outline', 'new-empty/.tegg'], 'Osnova');
export const pushRelated = () => push(['related', 'new-empty/.tegg'], 'Související');
export const pushTypes = () => push(['types', 'new-empty/.tegg'], 'Typy');
export const pushInbox = () => push(['inbox', 'new-empty/.tegg'], 'Schránka');

/** The selected tab keys (in DOM order). */
export const selectedTabs = (v: WebView) => v.eval<string[]>(`[...document.querySelectorAll('${TABLIST} [role="tab"][aria-selected="true"]')].map((t) => t.getAttribute('data-note-tab'))`).then((x) => x ?? []);
export async function selectedIs(v: WebView, k: TabKey, ms = 3000): Promise<boolean> {
  const s = await eventually(() => selectedTabs(v), (x) => x.length === 1 && x[0] === k, ms, 100);
  return s.length === 1 && s[0] === k;
}
/** Waits for the tablist `Note views`; asserts it (red while AND-6 is missing). */
export async function needTabs(v: WebView, what: string, ms = 10_000) {
  assert.ok(await v.waitFor(TABLIST, ms), `${what}: the tablist Note views (android-note-tabs.md RA31)`);
}
/** Selects a tab through its `data-command` (CDP click). */
export async function clickTab(v: WebView, k: TabKey) {
  await v.click(`${TABLIST} ${tabSel(k)}`);
  assert.ok(await selectedIs(v, k), `${k} is selected`);
}
/** The shown tab page's `h1`. */
export const shownH1 = (v: WebView) => v.eval<string>(`((document.querySelector('section[role="tabpanel"][data-note-panel]:not([hidden]) h1')?.innerText ?? '').trim())`).then((t) => (t ?? '').normalize('NFC'));
export async function shownH1Is(v: WebView, want: string, ms = 6000): Promise<boolean> {
  return (await eventually(() => shownH1(v), (t) => t === want.normalize('NFC'), ms, 150)) === want.normalize('NFC');
}
/** The Links sub-tab and scroll position (`__TEGG_TEST__.noteTab()`). */
export const noteTab = (v: WebView) => v.eval<{ tab: string; links: string } | null>('(window.__TEGG_TEST__?.noteTab?.() ?? null)');
export const panelScroll = (v: WebView, k: TabKey) => v.eval<number>(`(document.querySelector('${panelSel(k)}')?.scrollTop ?? -1)`);
export const scrollPanel = (v: WebView, k: TabKey, by: number) => v.eval<number>(`(() => { const p = document.querySelector('${panelSel(k)}'); if (!p) return -1; p.scrollTop += ${by}; return p.scrollTop; })()`);
/** The route through `__TEGG_TEST__.route()` (or the hash). */
export const routeOf = (v: WebView) => v.eval<string>(`(window.__TEGG_TEST__?.route?.() ?? decodeURIComponent(location.hash.replace(/^#\\/?/, '')))`).then((r) => (r ?? '').normalize('NFC'));
export async function routeIs(v: WebView, want: string, ms = 6000): Promise<boolean> {
  return (await eventually(() => routeOf(v), (r) => r === want.normalize('NFC'), ms, 150)) === want.normalize('NFC');
}
/** Opens a note from `search` by its title (the field, then the result). */
export async function openFromSearch(v: WebView, title: string) {
  await v.click('nav[aria-label="Main"] [data-command="nav.search"], nav[aria-label="Main"] button[aria-label="Search"]');
  assert.ok(await v.waitFor('[role="search"] input, input[type="search"]', 8000), 'the search field');
  await v.click('[role="search"] input, input[type="search"]');
  await v.type(title);
  const sel = `[role="main"] [role="option"], [role="main"] a[data-link-kind="note"], main [role="option"]`;
  assert.ok(await v.waitFor(sel, 8000), `search lists ${title}`);
  const ok = await v.eval<boolean>(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.innerText.normalize('NFC').trim().startsWith(${JSON.stringify(title.normalize('NFC'))})); if (!el) return false; el.click(); return true; })()`);
  assert.ok(ok, `the search result ${title}`);
}
/** Opens a note from `search` by its title: the field, then the row `a.result` with that name (docs/contracts/android-menu.md §6). */
export async function openResult(v: WebView, title: string) {
  await v.click('nav[aria-label="Main"] [data-command="goto.search"]');
  assert.ok(await v.waitFor('[role="search"] input', 8000), 'the search field');
  await v.eval(`(() => { const i = document.querySelector('[role="search"] input'); i.focus(); i.select(); return true; })()`);
  await v.type(title);
  const row = `main li a.result[aria-label="${title.normalize('NFC')}"]`;
  assert.ok(await v.waitFor(row, 8000), `search lists ${title}`);
  await v.click(row);
}
/** The badge on `Links` ('' when none). */
export const badge = (v: WebView) => v.eval<string>(`((document.querySelector('${tabSel('links')} .phone-tab-badge')?.textContent ?? '').trim())`).then((t) => t ?? '');
