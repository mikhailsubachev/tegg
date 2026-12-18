// Slice AND-7, LA (the test APK on the arm64 emulator `tegg-and-35`; adb + CDP; contract docs/contracts/android-views.md
// §1, §7 and docs/contracts/android-phone.md §12.1, §14.2): docs/acceptance/android-views.md "Real-app tests":
// FR-STO-07 AC-27 (the phone's sort on the device, in the app's private `ui-state.json`, across cold starts; T1).
// The test pushes a fresh copy of the base + `phone/` to shared storage (D-62) and starts with `ready()`
// (requireDevice): without an emulator it fails, never skips. It runs only with the owner's OK right before the run.
// Red-test readings (reported): taps on the sort line, the choosers and the sheet's buttons are real touches (`input
// tap`); the tab is selected by a CDP click on its `data-view-tab`, as android-phone's LA tests do; "untouched" is
// AND-1's `fileState` (SHA-256, size, inode, mtime) and "zero writes" the IPC log.
// Written from the ACs and the contract only (D-61).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  adb, eventually, fileState, forceStop, install, quote, requireDevice, runAs, sh, sleep, start, TEST_APK, TEST_ID, webview, writeTestEnv, type WebView,
} from './helpers/device.ts';
import { FRAME, ipcLogPath, ipcWrites, launchPhone, pushPhone, tap, toDevice } from './helpers/phone.ts';

const views: WebView[] = [];
let installed = false;
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  adb(['shell', 'rm -rf /storage/emulated/0/Documents/tegg-la-*']);
});

const P26 = 'Přečtené 2026';
const KEY = 'tab:book/přečtené 2026';
// Titles sort with the device's region (D-122): the order of `Cizí`/`Čarovná` and `Sto`/`Šest` depends on it (Czech puts
// Č after C, the en-US test emulator does not), so the lists are built with the page's own collation (D-3410).
let P26_ROWS: string[] = [];
let TITLE_DESC: string[] = [];
/** `titles` in the order of the page's name collation (`collator()`: the region, else the UI language; D-122). */
const collated = (v: WebView, titles: string[]) => v.eval<string[]>(`(() => { const c = new Intl.Collator(window.__TEGG_REGION__ || navigator.language, { sensitivity: 'base', numeric: true }); return ${JSON.stringify(titles)}.sort(c.compare); })()`);
async function deviceLists(v: WebView): Promise<void> {
  // R193: Cizí přístavy and Čarovná mapa tie on the view's sort and fall back to the title
  P26_ROWS = ['Mapa bez severu', 'Sto zimních dní', ...(await collated(v, ['Cizí přístavy', 'Čarovná mapa'])), 'Šest cest k moři', 'Kniha o čaji', 'Tiché město', 'Zahrada v dešti'];
  TITLE_DESC = (await collated(v, ['Zahrada v dešti', 'Tiché město', 'Šest cest k moři', 'Sto zimních dní', 'Mapa bez severu', 'Kniha o čaji', 'Čarovná mapa', 'Cizí přístavy'])).reverse();
}
const TAB = `main [role="tab"][data-view-tab="${P26}"]`;
const LINE = 'main button.phone-sort-line';
const SHEET = '[role="dialog"][aria-label="Sort"], [role="dialog"][aria-label="⟦Sort⟧"]';
const changed = (a: Record<string, unknown>, b: Record<string, unknown>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();

/** The private `ui-state.json` (`adb shell run-as <package> cat files/ui-state.json`). */
function uiStateFile(): Record<string, any> {
  const out = runAs(TEST_ID, 'cat files/ui-state.json 2>/dev/null || true', false).trim();
  try { return out ? JSON.parse(out) : {}; } catch { return {}; }
}
/** A cold start that keeps the private storage (`am force-stop`, then `am start`). */
async function coldStart(vault: string): Promise<WebView> {
  forceStop(TEST_ID);
  writeTestEnv(TEST_ID, { TEGG_VAULT: vault, TEGG_IPC_LOG: ipcLogPath(), TEGG_ROUTE: 'type/book' });
  start(TEST_ID, { cold: true, wait: true });
  const v = await webview(TEST_ID);
  views.push(v);
  assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens on the phone layout');
  return v;
}
/** Taps (a real touch) the first element in `scope` whose accessible name (aria-label, else text) matches `name`. */
async function tapNamed(v: WebView, scope: string, role: string, name: string, nth = 0): Promise<void> {
  const r = await v.eval<{ left: number; top: number; width: number; height: number } | null>(`(() => {
    const s = document.querySelector(${JSON.stringify(scope)});
    if (!s) return null;
    const sel = ${JSON.stringify(role)} === 'button' ? 'button, [role="button"]' : '[role="' + ${JSON.stringify(role)} + '"]';
    const want = ${JSON.stringify(name.normalize('NFC'))};
    const all = [...s.querySelectorAll(sel)].filter((e) => ((e.getAttribute('aria-label') ?? e.innerText) || '').replace(/\\s+/g, ' ').trim().normalize('NFC').replace(/[⟦⟧]/g, '') === want);
    const e = all[${nth}];
    if (!e) return null;
    e.scrollIntoView({ block: 'nearest' });
    const b = e.getBoundingClientRect();
    return { left: b.left, top: b.top, width: b.width, height: b.height };
  })()`);
  assert.ok(r, `${role} "${name}" in ${scope}`);
  const p = await toDevice(v, r!.left + r!.width / 2, r!.top + r!.height / 2);
  tap(p.x, p.y);
  await sleep(500);
}
const rows = (v: WebView) => v.eval<string[]>(`[...document.querySelectorAll('main div[role="tabpanel"] [data-query-result]')].map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC').split('/').pop().replace(/\\.md$/, ''))`);
const line = (v: WebView) => v.eval<string>(`(document.querySelector(${JSON.stringify(LINE)})?.innerText ?? '').replace(/\\s+/g, ' ').trim()`);
const selected = (v: WebView) => v.eval<string>(`(document.querySelector('main [role="tab"][aria-selected="true"]')?.getAttribute('data-view-tab') ?? '').normalize('NFC')`);
async function openSheet(v: WebView) {
  assert.ok(await v.waitFor(LINE, 5000), 'the sort line (button.phone-sort-line)');
  const r = await v.eval<{ left: number; top: number; width: number; height: number } | null>(`(() => { const b = document.querySelector(${JSON.stringify(LINE)})?.getBoundingClientRect(); return b ? { left: b.left, top: b.top, width: b.width, height: b.height } : null; })()`);
  const p = await toDevice(v, r!.left + r!.width / 2, r!.top + r!.height / 2);
  tap(p.x, p.y);
  assert.ok(await v.waitFor(SHEET, 3000), 'a tap on the line opens the dialog Sort');
}

test('fr_sto_07_ac27_phone_sort_on_the_device', async () => {
  ready();
  const vault = pushPhone();
  const before = fileState(vault);
  const { v } = await launchPhone(vault, { TEGG_ROUTE: 'type/book' }, views);
  assert.ok(await v.waitFor(TAB, 10_000), 'the view tab Přečtené 2026');
  await v.click(TAB);
  await deviceLists(v);
  assert.deepEqual(await eventually(() => rows(v), (r) => r.length === 8, 5000), P26_ROWS, 'setup: R193\'s order');
  // a tap on the line, Order: Z → A on the Title level, Remove sort level 1 twice → title desc
  await openSheet(v);
  await tapNamed(v, SHEET, 'button', 'Order: A → Z');
  assert.ok(await v.waitFor(`${SHEET} [role="listbox"]`, 3000), 'the order chooser opens in place');
  await tapNamed(v, `${SHEET} [role="listbox"]`, 'option', 'Z → A');
  await tapNamed(v, SHEET, 'button', 'Remove sort level 1');
  await tapNamed(v, SHEET, 'button', 'Remove sort level 1');
  const st = await eventually(() => uiStateFile()?.phoneViewSort?.[KEY], (x) => JSON.stringify(x) === JSON.stringify([{ by: 'title', order: 'desc' }]), 3000);
  assert.deepEqual(st, [{ by: 'title', order: 'desc' }], 'ui-state.json (private storage) holds phoneViewSort["tab:book/přečtené 2026"] = title desc');
  assert.deepEqual(await eventually(() => rows(v), (r) => JSON.stringify(r) === JSON.stringify(TITLE_DESC), 2000), TITLE_DESC, 'the rows follow');
  await tapNamed(v, SHEET, 'button', 'Close');
  // a cold start: the remembered tab with the phone's sort
  let w = await coldStart(vault);
  assert.equal(await eventually(() => selected(w), (s) => s === P26, 10_000), P26, 'type/book reopens on Přečtené 2026 (the remembered tab)');
  assert.deepEqual(await eventually(() => rows(w), (r) => r.length === 8, 5000), TITLE_DESC, 'Zahrada v dešti … Cizí přístavy');
  assert.equal(await eventually(() => line(w), (t) => t === 'Title: Z → A', 3000), 'Title: Z → A', 'the line Title: Z → A');
  // Clear, then a second cold start: R193's order, no key
  await openSheet(w);
  await tapNamed(w, SHEET, 'button', 'Clear');
  await tapNamed(w, SHEET, 'button', 'Close');
  assert.equal(await eventually(() => uiStateFile()?.phoneViewSort?.[KEY], (x) => x === undefined, 3000), undefined, 'Clear removes the key');
  w = await coldStart(vault);
  assert.equal(await eventually(() => selected(w), (s) => s === P26, 10_000), P26, 'still on Přečtené 2026');
  assert.deepEqual(await eventually(() => rows(w), (r) => r.length === 8, 5000), P26_ROWS, 'R193\'s order after the second cold start');
  assert.equal(uiStateFile()?.phoneViewSort?.[KEY], undefined, 'ui-state.json has no key for the tab');
  // throughout: the vault untouched, nothing of it in the vault
  assert.deepEqual(changed(before, fileState(vault)), [], 'every vault file is untouched (SHA-256, size, inode, mtime)');
  assert.equal(sh(`grep -rl phoneViewSort ${quote(vault)} || true`, false).trim(), '', 'grep -r phoneViewSort over the vault finds nothing');
  assert.deepEqual(ipcWrites(), [], 'zero writes');
});
