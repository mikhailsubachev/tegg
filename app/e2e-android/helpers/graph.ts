// Slice AND-5a, the LA graph harness (docs/contracts/android-graph.md §15.3), on top of device.ts and phone.ts:
// the graph fixture in shared storage (+ `new-empty/.tegg/`, the runtime hub from make-hub.mjs on the host, a presets
// file), the page's §14.1 hooks over CDP, real touches through `input tap` / `input swipe`, the two-point CDP pinch
// (D-3031), the app's private `last-note.json` and `ui-state.json` through `run-as`, and the perf log's graph pairs.
// Written from the ACs and the contract only (D-61). Synthetic data only (D-62).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { adb, eventually, perfMarks, pushVault, quote, REPO, runAs, sh, TEST_ID, writeShared, type Mark, type WebView } from './device.ts';
import { cssRect, swipe, tap, tapEl, toDevice } from './phone.ts';

export const P = {
  plan: 'Pages/Plán čtvrtletí.md', rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', jana: 'Osoby/Jana Nováková.md',
  osamela: 'Pages/Osamělá.md', graf: 'Images/Graf výdajů.md', den: 'Daily/2026-10-07.md', ukol: 'Tasks/Zaplatit fakturu.md', shrnuti: 'Pages/Shrnutí.md',
};
export const HUB = { rozcestnik: 'Pages/Hub/Rozcestník.md' };
export type Presets = 'valid' | 'unknown-keys' | 'entries' | 'invalid-yaml' | 'newer-version';

/** The graph fixture as the vault `Graf` in shared storage; `hub` adds the runtime hub, `presets` a `.tegg/graph.yml`. */
export function pushGraphVault(o: { hub?: boolean; presets?: Presets; name?: string } = {}): string {
  const root = pushVault(['tests/fixtures/vaults/graph', 'tests/fixtures/vaults/new-empty/.tegg'], o.name ?? 'Graf');
  sh(`rm -f ${quote(`${root}/README.md`)} ${quote(`${root}/make-hub.mjs`)}`, false);
  if (o.hub) {
    const local = mkdtempSync(join(tmpdir(), 'tegg-la-hub-'));
    try {
      const g = spawnSync('node', [join(REPO, 'tests/fixtures/vaults/graph/make-hub.mjs'), local], { encoding: 'utf8' });
      assert.equal(g.status, 0, `make-hub.mjs runs: ${g.stderr}`);
      const r = adb(['push', `${local}/.`, root]);
      assert.equal(r.status, 0, `adb push the hub: ${r.stderr}`);
    } finally {
      rmSync(local, { recursive: true, force: true });
    }
  }
  if (o.presets) writeShared(`${root}/.tegg/graph.yml`, readFileSync(join(REPO, 'tests/fixtures/graph-presets', `${o.presets}.yml`)));
  return root;
}
/** The shell fixture as the second vault `Trezor`. */
export function pushSecond(): string {
  // D-3036 BP-8: the graph-second overlay gives Úvodní stránka a link.
  return pushVault(['tests/fixtures/vaults/shell', 'tests/fixtures/vaults/graph-second', 'tests/fixtures/vaults/new-empty/.tegg'], 'Trezor');
}

export type Camera = { zoom: number; panX: number; panY: number; width?: number; height?: number };
export const graphCamera = (v: WebView) => v.eval<Camera | null>(`(window.__TEGG_TEST__?.graphCamera?.() ?? null)`);
export const graphFirstCamera = (v: WebView) => v.eval<Camera | null>(`(window.__TEGG_TEST__?.graphFirstCamera?.() ?? null)`);
export type MarkRect = { key: string; left: number; top: number; right: number; bottom: number };
/** `[data-node-mark]` rectangles (CSS px) by node key (path, NFC, or `tag:<key>`), in document order. */
export const markRects = (v: WebView) => v.eval<MarkRect[]>(`(() => [...document.querySelectorAll('[data-graph-node]')].map((g) => {
  const m = g.querySelector('[data-node-mark]') || g; const r = m.getBoundingClientRect();
  const key = g.getAttribute('data-path') ? g.getAttribute('data-path').normalize('NFC') : 'tag:' + (g.getAttribute('data-tag-key') || '').normalize('NFC');
  return { key, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
}))()`);
export const nodeKeys = async (v: WebView) => (await markRects(v)).map((m) => m.key);
export const subtitle = (v: WebView) => v.eval<string>(`((document.querySelector('[data-graph-subtitle]')?.textContent ?? '').replace(/\\s+/g, ' ').trim())`);
/** A real tap at the centre of a node's mark. */
export async function tapNode(v: WebView, key: string): Promise<void> {
  const m = (await markRects(v)).find((x) => x.key === key.normalize('NFC'));
  assert.ok(m, `${key} has a mark on the canvas`);
  const p = await toDevice(v, (m!.left + m!.right) / 2, (m!.top + m!.bottom) / 2);
  tap(p.x, p.y);
}
/** `input swipe` from a CSS point by (dx, dy) CSS px. */
export async function swipeOn(v: WebView, from: { x: number; y: number }, dx: number, dy: number, ms = 400): Promise<void> {
  const a = await toDevice(v, from.x, from.y);
  const b = await toDevice(v, from.x + dx, from.y + dy);
  swipe(a.x, a.y, b.x, b.y, ms);
}
/** D-3031: a two-point pinch by CDP `Input.dispatchTouchEvent` around `centre` (CSS px), fingers `from` → `to` px apart. */
export async function pinch(v: WebView, centre: { x: number; y: number }, from: number, to: number, steps = 10): Promise<void> {
  const send = (v as unknown as { send?: (method: string, params: Record<string, unknown>) => Promise<unknown> }).send;
  assert.equal(typeof send, 'function', 'the LA WebView sends raw CDP commands for the pinch (contract §15.3, D-3031)');
  const pts = (d: number) => [{ x: centre.x - d / 2, y: centre.y, id: 0 }, { x: centre.x + d / 2, y: centre.y, id: 1 }];
  await send!.call(v, 'Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(from) });
  for (let i = 1; i <= steps; i++) await send!.call(v, 'Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(from + ((to - from) * i) / steps) });
  await send!.call(v, 'Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
/** The control row's depth buttons' `aria-pressed`, in order. */
export const pressedDepth = (v: WebView) => v.eval<string[]>(`(() => { const g = document.querySelector('.phone-graph-controls [role="group"][aria-label="Depth"]'); return g ? [...g.querySelectorAll('button')].map((b) => b.getAttribute('aria-pressed') ?? '') : []; })()`);
/** Taps a depth button, after waiting up to 10 s for the graph page's controls (a test may call it right after launch). */
export const clickDepth = async (v: WebView, d: 1 | 2 | 3) => {
  const sel = `.phone-graph-controls [data-command="graph.depth${d}"]`;
  await v.waitFor(sel, 10_000);
  await v.click(sel);
};
/** Slice GC (D-3425, v1-graph §27.5): waits for the final picture (`data-graph-state="settled"`), after which no node or
 *  camera moves. Up to 14 nodes it comes with the first one. */
export async function graphSettled(v: WebView, ms = 60_000): Promise<void> {
  const state = () => v.eval<string | null>(`(document.querySelector('[data-graph-canvas] svg[data-graph-state]')?.getAttribute('data-graph-state') ?? null)`);
  assert.equal(await eventually(state, (s) => s === 'settled', ms), 'settled', 'the graph reaches its final picture (data-graph-state)');
}
export const centreOf = (r: { left: number; top: number; right: number; bottom: number }) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });
export { cssRect };

/** The app's private `last-note.json` (§6.2), parsed, or null. */
export function lastNoteFile(id = TEST_ID): { path: string; id: string | null } | null {
  const out = runAs(id, `find files -name last-note.json -exec cat {} \\; 2>/dev/null || true`, false).trim();
  try { return out ? JSON.parse(out) : null; } catch { return null; }
}
/** The app's private `ui-state.json`, parsed (`{}` when missing). */
export function uiState(id = TEST_ID): Record<string, any> {
  const out = runAs(id, `find files -name ui-state.json -exec cat {} \\; 2>/dev/null || true`, false).trim();
  try { return out ? JSON.parse(out) : {}; } catch { return {}; }
}
/** `vaults[<vault path, NFC>].graph` of the private `ui-state.json`. */
export const uiStateGraph = (vault: string, id = TEST_ID) => uiState(id)?.vaults?.[vault.normalize('NFC')]?.graph as Record<string, any> | undefined;
/** `graph-request` → `graph-ready` pairs (in order) of the perf log since mark index `since`, in ms. */
export function graphMarks(since = 0, id = TEST_ID): { all: Mark[]; durations: number[] } {
  const all = perfMarks(id);
  const out: number[] = [];
  let start: number | null = null;
  for (const m of all.slice(since)) {
    if (m.mark === 'graph-request') start = m.ms;
    else if (m.mark === 'graph-ready' && start !== null) { out.push(m.ms - start); start = null; }
  }
  return { all, durations: out };
}

/** Slice AND-6 (D-3040, D-3041; AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip
 *  and sheet (D-3041, D-3043, D-3061); approved-by: owner): the bottom bar's `Graph` is gone; the shown note's graph
 *  opens from its Graph tab's `Full screen` (android-graph.md FR-GRP-01 AC-57 as changed). `touch` uses `input tap`. */
export async function openFullScreen(v: WebView, touch = false): Promise<void> {
  const tab = 'header[role="banner"] [role="tab"][data-note-tab="graph"]';
  const fs = 'section[data-note-panel="graph"] [data-command="phone.graph.fullScreen"]';
  assert.ok(await v.waitFor(tab, 8000), 'the note\'s Graph tab (android-note-tabs.md RA31)');
  if (touch) await tapEl(v, tab); else await v.click(tab);
  assert.ok(await v.waitFor(fs, 8000), 'the Graph tab\'s Full screen');
  if (touch) await tapEl(v, fs); else await v.click(fs);
}
