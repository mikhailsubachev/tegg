// Slice AND-5a, the L5p graph harness (docs/contracts/android-graph.md §15.2): the graph fixture on the phone layout,
// on top of ./phone-helpers.ts (AND-2's `startPhone`, `__TEGG_PLATFORM__ = 'android'`, the insets) and ./graph-helpers.ts
// (the graph vault, its runtime hub, node keys, probes of the drawn SVG).
//
// Slice AND-6 (android-note-tabs §9, D-3061) removed §15.1's two last-note commands from the app and the fake core.
//
// Taps on the canvas are synthetic pointer events of type `touch` (§15.2): CDP touch on Chromium (the engine makes the
// pointer events), dispatched `PointerEvent`s on WebKit. No AC outcome is asserted here except through `must` and the
// `need*` lookups, which turn a missing element or test hook into an AssertionError (TS-I1).
// Written from the ACs and the contract only (D-61).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { loadFixtureVault, type FakeVault, type UiStateDto } from '../ui/test/fake-core';
import { graphVault, lastGraphResult, layoutInPage, nodeOf, P, presetsText, type GraphState } from './graph-helpers';
import {
  bottomBar, eventually, flat, isChromium, main, must, nfc, rx, seen, sheet, sleep, startPhone, type PhoneHandle, type PhoneOptions,
} from './phone-helpers';

export { P };

/** §15.2: the graph vault's path on the phone, graph.md's clock and zone. */
export const GRAPH_VAULT_PATH = '/storage/emulated/0/Documents/Graf';
export const SHELL_VAULT_PATH = '/storage/emulated/0/Documents/Trezor';
export const NEW_VAULT_PATH = '/storage/emulated/0/Documents/Nový';
export const GRAPH_NOW = '2026-10-28T10:00:00+01:00';
export const ZONE = 'Europe/Prague';

/** The ACs' runtime note **Dlouhý záznam** ("Fixtures"). */
export const DLOUHY = 'Pages/Dlouhý záznam.md';
export function dlouhyText(): string {
  const paras = Array.from({ length: 40 }, (_, i) => `Odstavec ${i + 1}: Poznámka k plánu na čtvrtletí.`);
  return `---\nid: 01JBGR0000000000000000R0D1\ntype: page\ntitle: Dlouhý záznam\n---\nSouvisí s [[Plán čtvrtletí]].\n\n${paras.join('\n\n')}\n`;
}
/** The hub's short paths (graph README "Hub"). */
export const HUB = {
  rozcestnik: 'Pages/Hub/Rozcestník.md', siroky: 'Pages/Hub/Široký rozcestník.md',
  paprsek: (n: number) => `Pages/Hub/Paprsek ${String(n).padStart(2, '0')}.md`,
  uzel: (n: number, x: 'a' | 'b' | 'c') => `Pages/Hub/Uzel ${String(n).padStart(2, '0')}-${x}.md`,
} as const;

export type PresetsName = 'valid' | 'unknown-keys' | 'entries' | 'invalid-yaml' | 'newer-version';
export type GraphPhoneOptions = PhoneOptions & {
  hub?: boolean;
  long?: boolean;
  presets?: PresetsName;
  /** The stored `graph.full` of the graph vault (default: no `graph` entry). */
  graph?: GraphState;
  /** The stored `preview.mode` (default `click`, the ACs' "Test clock and state"). */
  previewMode?: 'click' | 'hover' | 'off';
  theme?: UiStateDto['theme'];
  /** Registers `tests/fixtures/vaults/shell/` (+ the `graph-second/` overlay, D-3036 BP-8, and `new-empty/.tegg/`) as a second vault in `dirs` and `recent`. */
  second?: boolean;
  /** Registers an empty new vault (`new-empty/.tegg/` only) as `Nový` in `dirs` and `recent`. */
  fresh?: boolean;
  /** Extra edits of the graph vault's files. */
  edit?: (files: Record<string, string>) => void;
};

export const uiGraph = (o: { theme?: UiStateDto['theme']; graph?: GraphState; previewMode?: 'click' | 'hover' | 'off'; vault?: string } = {}): UiStateDto =>
  ({
    version: 1, theme: o.theme ?? 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true,
    preview: { mode: o.previewMode ?? 'click', hoverDelay: 1000 },
    ...(o.graph ? { vaults: { [nfc(o.vault ?? GRAPH_VAULT_PATH)]: { graph: { full: o.graph } } } } : {}),
  } as UiStateDto);

export function phoneGraphVault(o: { hub?: boolean; long?: boolean; presets?: PresetsName; edit?: (files: Record<string, string>) => void } = {}): FakeVault {
  return graphVault({
    hub: o.hub,
    edit: (f) => {
      if (o.long) f[nfc(DLOUHY)] = dlouhyText();
      if (o.presets) f['.tegg/graph.yml'] = presetsText(o.presets);
      o.edit?.(f);
    },
  });
}

export type GraphPhoneHandle = PhoneHandle;

/** `startPhone` on the graph vault (§15.2), region `en-US`, graph.md's clock. */
export async function startPhoneGraph(page: Page, o: GraphPhoneOptions = {}): Promise<GraphPhoneHandle> {
  const vault = o.vault === undefined ? phoneGraphVault({ hub: o.hub, long: o.long, presets: o.presets, edit: o.edit }) : o.vault;
  const dirs: Record<string, FakeVault | null> = { ...(o.dirs ?? {}) };
  const recent = [{ name: 'Graf', path: GRAPH_VAULT_PATH, exists: true }];
  if (o.second) {
    dirs[SHELL_VAULT_PATH] = { ...loadFixtureVault('tests/fixtures/vaults/shell', 'tests/fixtures/vaults/graph-second', 'tests/fixtures/vaults/new-empty/.tegg'), name: 'Trezor' };
    recent.push({ name: 'Trezor', path: SHELL_VAULT_PATH, exists: true });
  }
  if (o.fresh) {
    dirs[NEW_VAULT_PATH] = { ...loadFixtureVault('tests/fixtures/vaults/new-empty/.tegg'), name: 'Nový' };
    recent.push({ name: 'Nový', path: NEW_VAULT_PATH, exists: true });
  }
  const core = await startPhone(page, {
    region: 'en-US', now: GRAPH_NOW, vaultPath: GRAPH_VAULT_PATH, recent, dirs,
    uiState: o.uiState ?? uiGraph({ theme: o.theme, graph: o.graph, previewMode: o.previewMode }),
    ...o,
    vault,
  });
  return core;
}

/** `graph/<path>` (NFC). */
export const graphRoute = (path: string) => `graph/${nfc(path)}`;

// ------------------------------------------------------------------------------------------------ locators (§15.2)

export const graphBarButton = (page: Page) => bottomBar(page).getByRole('button', { name: rx('Graph') });
export const subtitle = (page: Page) => page.locator('[data-graph-subtitle]');
export const controlRow = (page: Page) => main(page).locator('.phone-graph-controls');
export const controlDepth = (page: Page) => controlRow(page).getByRole('group', { name: rx('Depth') });
export const filtersSheet = (page: Page) => sheet(page, 'Depth and filters');
export const sheetDepth = (page: Page) => filtersSheet(page).getByRole('group', { name: rx('Depth') });
export const depthIn = (group: Locator, d: 1 | 2 | 3) => group.getByRole('button', { name: rx(String(d)) });
export const filtersButton = (page: Page) => controlRow(page).getByRole('button', { name: rx('Filters') });
export const banner = (page: Page) => page.locator('[data-graph-banner]');
export const canvasBox = (page: Page) => page.locator('[data-graph-canvas]');
export const graphSvg = (page: Page) => canvasBox(page).getByRole('group', { name: /^⟦?Local graph: / });
export const zoomGroup = (page: Page) => page.locator('[data-graph-zoom]');
export const zoomButton = (page: Page, name: 'Zoom in' | 'Zoom out' | 'Fit to screen') => zoomGroup(page).getByRole('button', { name: rx(name) });
export const previewSheet = (page: Page) => page.getByRole('complementary', { name: rx('Preview') });
export const sheetButton = (page: Page, name: 'Center graph here' | 'Open') => previewSheet(page).getByRole('button', { name: rx(name) });
export const presetMenu = (page: Page) => page.getByRole('menu', { name: rx('Presets') });
export const presetButton = (page: Page) => page.getByRole('button', { name: /^⟦?Preset: / });
export const typesGroup = (page: Page) => filtersSheet(page).getByRole('group', { name: rx('Types') });
export const typeBox = (page: Page, plural: string) => typesGroup(page).getByRole('checkbox', { name: new RegExp(`^⟦?${nfc(plural).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}⟧?\\s+\\d`) });
export const sizeBox = (page: Page) => filtersSheet(page).getByRole('checkbox', { name: rx('Size nodes by links') });
export const EMPTY_TEXT = 'Open a note to see its graph.';
export const emptyPage = (page: Page) => main(page).getByText(EMPTY_TEXT, { exact: true });
export const nodesIn = (page: Page) => canvasBox(page).locator('[data-graph-node]');
export const node = (page: Page, k: string) => nodeOf(page, k, canvasBox(page));

// ------------------------------------------------------------------------------------------------ waits

/** Slice AND-6 (D-3040, D-3041; AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner): the bottom bar's `Graph` is gone; the shown note's graph
 *  opens from its Graph tab's `Full screen` (android-graph.md FR-GRP-01 AC-57 as changed). Taps the tab, then the button. */
export async function tapGraph(page: Page) {
  const tab = await must(page.locator('header[role="banner"] [role="tab"][data-note-tab="graph"]'), 'the note\'s Graph tab (android-note-tabs.md RA31)');
  const r = await tab.first().boundingBox();
  assert.ok(r, 'the Graph tab has a box');
  await page.touchscreen.tap(r!.x + r!.width / 2, r!.y + r!.height / 2);
  const fs = await must(page.locator('section[data-note-panel="graph"]').getByRole('button', { name: rx('Open graph full screen') }), 'the Graph tab\'s Full screen');
  const b = await fs.first().boundingBox();
  assert.ok(b, 'Full screen has a box');
  await page.touchscreen.tap(b!.x + b!.width / 2, b!.y + b!.height / 2);
}
/** The subtitle's text with spaces around `·` normalized. */
export async function subtitleText(page: Page): Promise<string> {
  if (!(await seen(subtitle(page), 200))) return '';
  return flat(await subtitle(page).first().innerText()).replace(/\s*·\s*/g, ' · ');
}
export async function subtitleIs(page: Page, want: string, ms = 3000): Promise<boolean> {
  return (await eventually(() => subtitleText(page), (t) => t === nfc(want), ms)) === nfc(want);
}
/** Waits for the phone's graph page with `n` drawn nodes; returns the keys. */
export async function waitNodes(page: Page, n: number, ms = 5000): Promise<string[]> {
  const keys = await eventually(() => nodeKeys(page), (k) => k.length === n, ms);
  // Slice GC (D-3425, D-3437): the final picture, whose nodes rest, unless the test holds it back.
  if (keys.length === n && !(await page.evaluate(() => '__TEGG_TEST_HOLD_FINAL__' in window))) {
    assert.ok((await eventually(() => canvasBox(page).locator('[data-graph-state="settled"]').count(), (c) => c > 0, 20_000)) > 0, 'the final picture comes within 20 s');
  }
  return keys;
}
export async function nodeKeys(page: Page): Promise<string[]> {
  return canvasBox(page).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as Element[])
    .map((e) => (e.getAttribute('data-path') ?? `tag:${e.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'))).catch(() => [] as string[]);
}
/** The drawn edge count. */
export const edgeCount = (page: Page) => canvasBox(page).locator('[data-graph-edge]').count().catch(() => -1);
/** The route as the page reports it (`__TEGG_TEST__.route()` when there, else the last `route-ready:` mark). */
export async function routeNow(page: Page, core: PhoneHandle): Promise<string> {
  const hook = await page.evaluate(() => { const r = (window as any).__TEGG_TEST__?.route; return typeof r === 'function' ? String(r()) : null; });
  if (hook !== null) return nfc(hook);
  const marks = (await core.calls()).filter((c) => c.cmd === 'perf_mark').map((c) => String((c.args as any)?.mark ?? (c.args as any)?.name ?? '')).filter((m) => m.startsWith('route-ready:'));
  return nfc((marks.pop() ?? '').slice('route-ready:'.length));
}
export async function routeIs(page: Page, core: PhoneHandle, want: string, ms = 3000): Promise<boolean> {
  return (await eventually(() => routeNow(page, core), (r) => r === nfc(want), ms)) === nfc(want);
}
/** Opens `graph/<path>` on the phone from the start (`__TEGG_ROUTE__`) and waits for the canvas or a state. */
export async function openPhoneGraph(page: Page, path: string, o: GraphPhoneOptions = {}): Promise<GraphPhoneHandle> {
  const core = await startPhoneGraph(page, { ...o, route: graphRoute(path) });
  await must(canvasBox(page).or(main(page).locator('.graph-state, .graph-deleted, [role="alert"]')), `graph/${path}: the phone's graph page (RA28)`, 8000);
  return core;
}
/** The graph calls since call index `from`. */
export async function graphReqs(core: PhoneHandle, from = 0): Promise<Record<string, unknown>[]> {
  return (await core.calls()).slice(from).filter((c) => c.cmd === 'graph_neighbourhood').map((c) => ((c.args as any)?.req ?? c.args) as Record<string, unknown>);
}
export const callCount = async (core: PhoneHandle, cmd: string, from = 0) => (await core.calls()).slice(from).filter((c) => c.cmd === cmd).length;
export const callIndex = async (core: PhoneHandle) => (await core.calls()).length;

// ------------------------------------------------------------------------------------------------ touch (§15.2)

type Pt = { x: number; y: number };
async function cdpTouch(page: Page, steps: { type: 'touchStart' | 'touchMove' | 'touchEnd'; points: Pt[]; waitMs?: number }[]) {
  const cdp = await page.context().newCDPSession(page);
  for (const s of steps) {
    await cdp.send('Input.dispatchTouchEvent', { type: s.type, touchPoints: s.points.map((p, i) => ({ x: p.x, y: p.y, id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
    if (s.waitMs) await sleep(s.waitMs);
  }
  await cdp.detach();
}
/** Synthetic pointer events (type `touch`) on WebKit: each step's points are the fingers (ids 11, 12, …). */
async function synthTouch(page: Page, steps: { type: 'down' | 'move' | 'up'; points: Pt[]; waitMs?: number }[]) {
  for (const s of steps) {
    await page.evaluate(([st]) => {
      st.points.forEach((p, i) => {
        const target = document.elementFromPoint(p.x, p.y) ?? document.body;
        const type = st.type === 'down' ? 'pointerdown' : st.type === 'move' ? 'pointermove' : 'pointerup';
        target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 11 + i, pointerType: 'touch', isPrimary: i === 0, clientX: p.x, clientY: p.y, buttons: st.type === 'up' ? 0 : 1 }));
      });
    }, [s] as const);
    if (s.waitMs) await sleep(s.waitMs);
  }
}
/** A tap at (x, y) (viewport px): one finger, no movement, lifted within 100 ms. */
export async function tapAt(page: Page, x: number, y: number) {
  if (isChromium(page)) await cdpTouch(page, [{ type: 'touchStart', points: [{ x, y }], waitMs: 40 }, { type: 'touchEnd', points: [] }]);
  else await synthTouch(page, [{ type: 'down', points: [{ x, y }], waitMs: 40 }, { type: 'up', points: [{ x, y }] }]);
  await sleep(60);
}
/** A press of `ms` at (x, y) without moving. */
export async function pressAt(page: Page, x: number, y: number, ms: number) {
  if (isChromium(page)) await cdpTouch(page, [{ type: 'touchStart', points: [{ x, y }], waitMs: ms }, { type: 'touchEnd', points: [] }]);
  else await synthTouch(page, [{ type: 'down', points: [{ x, y }], waitMs: ms }, { type: 'up', points: [{ x, y }] }]);
  await sleep(60);
}
/** Two taps at `at`, `gapMs` apart. */
export async function doubleTap(page: Page, at: Pt, gapMs: number) {
  await tapAt(page, at.x, at.y);
  await sleep(Math.max(0, gapMs - 100));
  await tapAt(page, at.x, at.y);
}
/** Two fingers down and up together 30 px apart around `at`, no movement. */
export async function twoFingerTap(page: Page, at: Pt) {
  const pts = [{ x: at.x - 15, y: at.y }, { x: at.x + 15, y: at.y }];
  if (isChromium(page)) await cdpTouch(page, [{ type: 'touchStart', points: pts, waitMs: 60 }, { type: 'touchEnd', points: [] }]);
  else await synthTouch(page, [{ type: 'down', points: pts, waitMs: 60 }, { type: 'up', points: pts }]);
  await sleep(60);
}
/** A one-finger drag of (dx, dy) from `from`, in `steps` moves, resting 150 ms before lifting. */
export async function drag(page: Page, from: Pt, dx: number, dy: number, steps = 12) {
  if (isChromium(page)) {
    const moves = Array.from({ length: steps }, (_, i) => ({ type: 'touchMove' as const, points: [{ x: from.x + (dx * (i + 1)) / steps, y: from.y + (dy * (i + 1)) / steps }], waitMs: 16 }));
    await cdpTouch(page, [{ type: 'touchStart', points: [from], waitMs: 16 }, ...moves, { type: 'touchMove', points: [{ x: from.x + dx, y: from.y + dy }], waitMs: 150 }, { type: 'touchEnd', points: [] }]);
  } else {
    // pointer capture keeps the moves on the canvas: dispatch every event on the element under the start point
    await page.evaluate(async ([f, ddx, ddy, n]) => {
      const target = document.elementFromPoint(f.x, f.y) ?? document.body;
      const fire = (type: string, x: number, y: number) => target.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, buttons: type === 'pointerup' ? 0 : 1 }));
      fire('pointerdown', f.x, f.y);
      for (let i = 1; i <= n; i++) { await new Promise((r) => setTimeout(r, 16)); fire('pointermove', f.x + (ddx * i) / n, f.y + (ddy * i) / n); }
      await new Promise((r) => setTimeout(r, 150));
      fire('pointerup', f.x + ddx, f.y + ddy);
    }, [from, dx, dy, steps] as const);
  }
  await sleep(80);
}
/** Two fingers around `centre` from `from` to `to` px apart (horizontal): CDP on Chromium, synthetic pointers on WebKit. */
export async function pinchAt(page: Page, centre: Pt, from: number, to: number, steps = 12) {
  const pts = (d: number) => [{ x: centre.x - d / 2, y: centre.y }, { x: centre.x + d / 2, y: centre.y }];
  if (isChromium(page)) {
    const moves = Array.from({ length: steps }, (_, i) => ({ type: 'touchMove' as const, points: pts(from + ((to - from) * (i + 1)) / steps), waitMs: 16 }));
    await cdpTouch(page, [{ type: 'touchStart', points: pts(from), waitMs: 16 }, ...moves, { type: 'touchEnd', points: [] }]);
  } else {
    const moves = Array.from({ length: steps }, (_, i) => ({ type: 'move' as const, points: pts(from + ((to - from) * (i + 1)) / steps), waitMs: 16 }));
    await synthTouch(page, [{ type: 'down', points: pts(from), waitMs: 16 }, ...moves, { type: 'up', points: pts(to) }]);
  }
  await sleep(80);
}

// ------------------------------------------------------------------------------------------------ reads (§15.2, §14.1)

export type ScreenRect = { left: number; top: number; right: number; bottom: number; width: number; height: number };
/** Every node's `[data-node-mark]` screen rectangle by node key, in document (R121) order. */
export async function markRects(page: Page): Promise<{ key: string; rect: ScreenRect }[]> {
  return canvasBox(page).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as Element[]).flatMap((g) => {
    const mark = g.querySelector('[data-node-mark]');
    if (!mark) return [];
    const r = mark.getBoundingClientRect();
    return [{ key: (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'), rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height } }];
  })).catch(() => []);
}
export async function markRect(page: Page, k: string): Promise<ScreenRect> {
  const r = (await markRects(page)).find((m) => m.key === nfc(k));
  assert.ok(r, `node ${k} has a drawn mark ([data-node-mark])`);
  return r!.rect;
}
export const centreOf = (r: ScreenRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
/** §8.3: each node's `transform="translate(x y)"` (layout units, relative to the canvas centre) by node key. */
export async function layoutPositions(page: Page): Promise<Record<string, { x: number; y: number }>> {
  return canvasBox(page).evaluate((m) => {
    const out: Record<string, { x: number; y: number }> = {};
    for (const g of [...m.querySelectorAll('[data-graph-node]')] as Element[]) {
      const t = g.getAttribute('transform') ?? '';
      const mt = /translate\(\s*(-?[\d.e+-]+)[\s,]+(-?[\d.e+-]+)\s*\)/.exec(t);
      if (!mt) continue;
      out[(g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC')] = { x: Number(mt[1]), y: Number(mt[2]) };
    }
    return out;
  }).catch(() => ({}));
}
export type Camera = { zoom: number; panX: number; panY: number; width?: number; height?: number };
async function needGraphHook(page: Page, name: string) {
  const ok = await eventually(() => page.evaluate((n) => typeof (window as any).__TEGG_TEST__?.[n] === 'function', name).catch(() => false), (v) => v, 3000);
  assert.ok(ok, `the test hook window.__TEGG_TEST__.${name}() exists (contract §14.1)`);
}
/** `__TEGG_TEST__.graphCamera()` (§14.1). */
export async function camera(page: Page): Promise<Camera | null> {
  await needGraphHook(page, 'graphCamera');
  return page.evaluate(() => (window as any).__TEGG_TEST__.graphCamera());
}
/** FR-GRP-01 AC-64, AC-81: up to 14 nodes the page draws the app's layout of the core's last answer at the canvas's size.
 *  The layout runs in the page (D-3445), so both measure names with the real letters and every node, at any depth,
 *  matches within 0.01 px. */
export const LAYOUT_TOL = 0.01;
export async function compareLayout(page: Page, core: PhoneHandle, what: string) {
  const cam = await camera(page);
  assert.ok(cam && cam.width && cam.height, `${what}: graphCamera() gives the canvas size`);
  const lay = await layoutInPage(page, await lastGraphResult(core as never), { width: cam!.width!, height: cam!.height! }, 'full');
  assert.equal(lay.error, null, `${what}: layoutWithInfo runs in the page`);
  const got = await layoutPositions(page);
  assert.ok(Object.keys(got).length > 1, `${what}: nodes are drawn`);
  assert.deepEqual(Object.keys(got).sort(), Object.keys(lay.positions).sort(), `${what}: every node is drawn`);
  const off = Object.entries(lay.positions).filter(([k, p]) => !(Math.abs(got[k].x - p.x) <= LAYOUT_TOL && Math.abs(got[k].y - p.y) <= LAYOUT_TOL)).map(([k, p]) => `${k}: ${JSON.stringify(got[k])} vs ${JSON.stringify(p)}`);
  assert.deepEqual(off.slice(0, 5), [], `${what}: the node positions equal layout(buildModel(result), size) (± ${LAYOUT_TOL} px)`);
}
/** `__TEGG_TEST__.graphFirstCamera()` (§14.1). */
export async function firstCamera(page: Page): Promise<Camera | null> {
  await needGraphHook(page, 'graphFirstCamera');
  return page.evaluate(() => (window as any).__TEGG_TEST__.graphFirstCamera());
}
export function sameCamera(a: Camera | null, b: Camera | null, tolZoom = 0.001, tolPan = 0.5): boolean {
  return !!a && !!b && Math.abs(a.zoom - b.zoom) <= tolZoom && Math.abs(a.panX - b.panX) <= tolPan && Math.abs(a.panY - b.panY) <= tolPan;
}
/** Each node's accessible name (its `aria-label`) and role, in document order. */
export async function nodeNames(page: Page): Promise<{ key: string; name: string; role: string | null; tabindex: string | null; desc: string | null }[]> {
  return canvasBox(page).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as Element[]).map((g) => ({
    key: (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'),
    name: (g.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'),
    role: g.getAttribute('role'), tabindex: g.getAttribute('tabindex'), desc: g.getAttribute('aria-description') ?? g.getAttribute('aria-describedby'),
  }))).catch(() => []);
}
/** The selected node keys (`data-selected="true"`), and the counts of dimmed / highlighted elements. */
export async function selection(page: Page): Promise<{ selected: string[]; dimmedNodes: number; dimmedEdges: number; highlightedEdges: number }> {
  return canvasBox(page).evaluate((m) => ({
    selected: ([...m.querySelectorAll('[data-graph-node][data-selected="true"]')] as Element[]).map((g) => (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC')),
    dimmedNodes: m.querySelectorAll('[data-graph-node][data-dimmed="true"]').length,
    dimmedEdges: m.querySelectorAll('[data-graph-edge][data-dimmed="true"]').length,
    highlightedEdges: m.querySelectorAll('[data-graph-edge][data-highlighted="true"]').length,
  })).catch(() => ({ selected: [], dimmedNodes: -1, dimmedEdges: -1, highlightedEdges: -1 }));
}
/** The preview sheet's heading (its `h2`) text, or ''. */
export async function sheetTitle(page: Page): Promise<string> {
  if (!(await seen(previewSheet(page), 300))) return '';
  return flat(await previewSheet(page).locator('h2').first().innerText().catch(() => ''));
}
export async function sheetShows(page: Page, title: string, ms = 3000): Promise<boolean> {
  return (await eventually(() => sheetTitle(page), (t) => t === nfc(title), ms)) === nfc(title);
}
/** Taps the centre of node `k`'s mark (or `offset` from it). */
export async function tapNode(page: Page, k: string, offset: Pt = { x: 0, y: 0 }) {
  // slice GC: the graph's final picture first, as its dots glide there
  assert.ok((await eventually(() => canvasBox(page).locator('[data-graph-state="settled"]').count(), (c) => c > 0, 20_000)) > 0, 'the final picture comes within 20 s');
  const c = centreOf(await markRect(page, k));
  await tapAt(page, c.x + offset.x, c.y + offset.y);
}
/** A point of the canvas farther than 40 px from every mark (empty canvas), or null. */
export async function emptyPoint(page: Page, avoid: ScreenRect[] = []): Promise<Pt | null> {
  const box = await canvasBox(page).first().boundingBox();
  if (!box) return null;
  const marks = (await markRects(page)).map((m) => m.rect).concat(avoid);
  const zoom = await zoomGroup(page).first().boundingBox().catch(() => null);
  const dist = (p: Pt, r: ScreenRect) => Math.hypot(Math.max(r.left - p.x, 0, p.x - r.right), Math.max(r.top - p.y, 0, p.y - r.bottom));
  for (let y = box.y + 30; y < box.y + box.height - 30; y += 10) for (let x = box.x + 30; x < box.x + box.width - 30; x += 10) {
    const p = { x, y };
    if (zoom && x > zoom.x - 20 && y > zoom.y - 20) continue;
    if (marks.every((r) => dist(p, r) > 40)) return p;
  }
  return null;
}
/** `aria-pressed` of the three buttons of a `Depth` group. */
export async function pressedDepth(group: Locator): Promise<(string | null)[]> {
  if (!(await seen(group, 1000))) return [];
  return Promise.all(([1, 2, 3] as const).map((d) => depthIn(group, d).first().getAttribute('aria-pressed').catch(() => null)));
}
/** The vault's stored `graph.full` (or null). */
export async function storedFull(core: PhoneHandle, vault = GRAPH_VAULT_PATH): Promise<Record<string, unknown> | null> {
  const s = (await core.uiState()) as any;
  return s?.vaults?.[nfc(vault)]?.graph?.full ?? null;
}
export async function uiStateWrites(core: PhoneHandle, from = 0): Promise<any[]> {
  return (await core.calls()).slice(from).filter((c) => c.cmd === 'ui_state_set').map((c) => (c.args as any)?.state);
}
/** Switches to the vault named `name` through the Menu page's switcher, in the app bar (AND-2 FR-VLT-01 AC-29; RA35). */
export async function switchVault(page: Page, current: string, name: string) {
  const sw = page.getByRole('banner').getByRole('button', { name: `Vault: ${current}. Switch vault` });
  if (!(await seen(sw, 200))) await (await must(bottomBar(page).getByRole('button', { name: rx('Menu') }), 'the bottom bar\'s Menu')).click();
  await (await must(sw, 'the vault switcher in the app bar')).click();
  const menu = await must(page.getByRole('menu', { name: 'Vaults' }), 'menu "Vaults"');
  await (await must(menu.getByRole('menuitemradio', { name: new RegExp(name) }), `the vault ${name}`)).click();
}
/** The phone graph's absent parts (RA28 "Absent", §8.7) that are in the DOM now. */
export async function absentParts(page: Page): Promise<string[]> {
  const out: string[] = [];
  const named = async (role: Parameters<Page['getByRole']>[0], name: string | RegExp) => { if ((await page.getByRole(role, { name: typeof name === 'string' ? rx(name) : name }).count()) > 0) out.push(`${role} ${name}`); };
  for (const b of ['Recenter', 'Show all', 'Filter types…', 'Connections', 'Open full view', 'More actions']) await named('button', b);
  await named('button', /^⟦?Depth \d+ · /);
  for (const i of ['Save as new preset…', 'Update', 'Rename', 'Delete', 'Revert']) { await named('menuitem', i); await named('button', i); }
  await named('complementary', 'Graph filters');
  await named('group', 'View');
  await named('group', 'Connections');
  await named('tree', /Local graph as a list/);
  if ((await page.locator('[data-hover-ring]').count()) > 0) out.push('[data-hover-ring]');
  if ((await page.getByRole('heading', { name: /Local graph of/ }).count()) > 0) out.push('heading Local graph of');
  if ((await page.getByText(/^⟦?(Scroll to|Drag to|Click a node)/).count()) > 0) out.push('the hint line');
  return out;
}
export { flat, main, must, nfc, rx, seen, sleep, eventually };

/** Elements with text or a role whose box (clipped by clipping ancestors) lies under the top or bottom inset. */
export async function underInsets(page: Page, insets: { top: number; bottom: number }): Promise<string[]> {
  return page.evaluate((i) => {
    const out: string[] = [];
    const h = innerHeight;
    const ROLE = /^(button|link|heading|textbox|searchbox|combobox|tab|menuitem|menuitemradio|checkbox|radio|switch|option|group|status|alert)$/;
    for (const e of document.querySelectorAll('body *') as NodeListOf<HTMLElement>) {
      const s = getComputedStyle(e);
      if (s.visibility === 'hidden' || s.display === 'none' || e.closest('svg')) continue;
      const role = e.getAttribute('role') ?? ({ BUTTON: 'button', A: 'link', H1: 'heading', H2: 'heading', H3: 'heading', INPUT: 'textbox' } as Record<string, string>)[e.tagName] ?? '';
      const ownText = [...e.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim());
      if (!ownText && !ROLE.test(role)) continue;
      const b = e.getBoundingClientRect();
      const r = { top: b.top, bottom: b.bottom };
      for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) {
        if (getComputedStyle(a).overflowY === 'visible') continue;
        const c = a.getBoundingClientRect();
        r.top = Math.max(r.top, c.top); r.bottom = Math.min(r.bottom, c.bottom);
      }
      if (b.width === 0 || r.bottom - r.top <= 0 || r.bottom <= 0 || r.top >= h) continue;
      if (r.top < i.top - 0.5 || r.bottom > h - i.bottom + 0.5) out.push(`${e.tagName.toLowerCase()}${role ? `[${role}]` : ''} "${(e.getAttribute('aria-label') ?? e.innerText ?? '').trim().slice(0, 30)}" ${Math.round(r.top)}…${Math.round(r.bottom)}`);
    }
    return out.slice(0, 10);
  }, insets);
}
/** Whether a locator's first element is `aria-disabled="true"`. */
export const ariaDisabled = async (loc: Locator) => (await loc.first().getAttribute('aria-disabled').catch(() => null)) === 'true';

// Slice GL tags as nodes (docs/contracts/v1-graph.md §21.12.9): the runtime note Dlouhý štítek and the Tag type edits for L5p.
export { DLOUHY_STITEK, LONG_TAG, setTagType, writeDlouhyStitek } from './graph-helpers';
