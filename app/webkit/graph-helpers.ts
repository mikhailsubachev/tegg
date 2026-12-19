// Helpers for the slice G1 WebKit tests (L5): the graph fixture in the fake core (docs/contracts/v1-graph.md §8), the
// test clock, zone and region of docs/acceptance/graph.md, locators from R109…R113 and probes of the drawn SVG. No AC
// assertions here except `must` and `click` (re-exported), `node`/`clickNode`, which turn a missing element into an
// AssertionError instead of a Playwright timeout (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';
import { type FakeVault, type UiStateDto } from '../ui/test/fake-core';
import {
  absent, callsOf, click as clickShown, eventually, flat, isDisabled, main, mainName, must as mustShow, nfc, runCommand, seen, sleep, textOf, type FakeCoreHandle,
} from './capture-helpers';
import { start, type StartOptions } from './helpers';
import { dlouhyStitekFiles, hubsFiles, pristavFiles, souhvezdiFiles } from '../test/graph-data';

export { absent, callsOf, eventually, flat, isDisabled, main, mainName, nfc, runCommand, seen, sleep, textOf };
export type { FakeCoreHandle, FakeVault };

export const REPO = resolve(import.meta.dirname, '../..');
const FX = resolve(REPO, 'tests/fixtures/vaults');

/** The G1 test clock (graph.md): Wednesday 28 Oct 2026, 10:00 in Prague. */
export const NOW = '2026-10-28T10:00:00+01:00';
export const NFD = (s: string) => s.normalize('NFD');

/** The fixture's paths (tests/fixtures/vaults/graph/README.md). */
export const P = {
  plan: 'Pages/Plán čtvrtletí.md', rozpocet: 'Projekty/Rozpočet 2027.md', zapis: 'Schůzky/Zápis z porady.md', jana: 'Osoby/Jana Nováková.md',
  petr: 'Osoby/Petr Dvořák.md', beta: 'Projekty/Projekt Beta.md', shrnuti: 'Pages/Shrnutí.md', vydaje: 'Pages/Výdaje 2026.md',
  bez: 'Pages/Bez hlavičky.md', ukol: 'Tasks/Zaplatit fakturu.md', den: 'Daily/2026-10-07.md', nakup: 'Pages/Nákupní seznam.md',
  graf: 'Images/Graf výdajů.md', smlouva: 'PDFs/Smlouva.md', faktury: 'Pages/Faktury.md', vylet: 'Quick Notes/Nápad na výlet.md',
  recept: 'Pages/Recept na koláč.md', osamela: 'Pages/Osamělá.md', chybna: 'Pages/Chybná hlavička.md', fUcty: 'Tags/Účty.md',
  fFinance: 'Tags/Finance.md', fZdravi: 'Tags/Zdraví.md', fArchiv: 'Tags/Archiv.md', fCestovani: 'Tags/Cestování.md',
  sablona: '_templates/Page/Šablona.md', smazana: '.trash/Pages/Smazaná.md',
  rozcestnik: 'Pages/Hub/Rozcestník.md', siroky: 'Pages/Hub/Široký rozcestník.md',
} as const;
export const TITLE: Record<string, string> = {
  [P.plan]: 'Plán čtvrtletí', [P.rozpocet]: 'Rozpočet 2027', [P.zapis]: 'Zápis z porady', [P.jana]: 'Jana Nováková', [P.petr]: 'Petr Dvořák',
  [P.beta]: 'Projekt Beta', [P.shrnuti]: 'Shrnutí', [P.vydaje]: 'Výdaje 2026', [P.bez]: 'Bez hlavičky', [P.ukol]: 'Zaplatit fakturu',
  [P.den]: '2026-10-07', [P.nakup]: 'Nákupní seznam', [P.graf]: 'Graf výdajů', [P.smlouva]: 'Smlouva', [P.faktury]: 'Faktury',
  [P.vylet]: 'Nápad na výlet', [P.recept]: 'Recept na koláč', [P.osamela]: 'Osamělá', [P.chybna]: 'Chybná hlavička',
  [P.rozcestnik]: 'Rozcestník', [P.siroky]: 'Široký rozcestník',
};
/** Slice GT (R262, D-978; fixture README "The hub"): the 1,000 objects kept of Rozcestník's 1,361 at depth 3: depths
 *  0…2 (161), the `List` of degree 2 (160), then 679 of the others by path. */
export const KEPT_1000: string[] = (() => {
  const nn = Array.from({ length: 40 }, (_, i) => String(i + 1).padStart(2, '0'));
  const all = [P.rozcestnik, ...nn.map((n) => `Pages/Hub/Paprsek ${n}.md`), ...nn.flatMap((n) => ['a', 'b', 'c'].map((x) => `Pages/Hub/Uzel ${n}-${x}.md`))];
  const lists = nn.flatMap((n) => ['a', 'b'].flatMap((x) => Array.from({ length: 15 }, (_, m) => ({ m: m + 1, path: `Pages/Hub/List ${n}-${x}-${String(m + 1).padStart(2, '0')}.md` }))));
  const two = lists.filter((l) => l.m <= 2).map((l) => l.path), one = lists.filter((l) => l.m > 2).map((l) => l.path);
  return [...all, ...two, ...one.slice(0, 1000 - all.length - two.length)].map((k) => k.normalize('NFC')).sort();
})();
/** Depth of each node from Plán (README). */
export const FROM_PLAN: Record<string, number> = {
  [P.plan]: 0, [P.rozpocet]: 1, [P.zapis]: 1, [P.shrnuti]: 1, [P.graf]: 1, [P.ukol]: 1, [P.den]: 1, 'tag:účty': 1, 'tag:nápad': 1, [P.recept]: 1,
  [P.faktury]: 2, [P.vylet]: 2, // slice GT: through #účty and #nápad (D-3140)
  [P.jana]: 2, [P.vydaje]: 2, 'tag:finance': 2, [P.petr]: 2, [P.smlouva]: 2, 'tag:cestování': 2, 'tag:archiv': 2, [P.bez]: 2, [P.chybna]: 2,
  [P.beta]: 3, 'tag:zdraví': 3,
};
export const atDepth = (d: number) => Object.entries(FROM_PLAN).filter(([, x]) => x <= d).map(([k]) => nfc(k)).sort();

const b64 = (p: string) => readFileSync(p).toString('base64');
/** The graph fixture plus `new-empty/.tegg` and the two runtime attachments; `hub` adds the README's hub. */
export function graphVault(o: { hub?: boolean; edit?: (files: Record<string, string>) => void } = {}): FakeVault {
  const files: Record<string, string> = {};
  const walk = (root: string, d: string, prefix: string) => {
    for (const name of readdirSync(d)) {
      const p = join(d, name);
      if (statSync(p).isDirectory()) { walk(root, p, prefix); continue; }
      const rel = (prefix + relative(root, p)).normalize('NFC');
      if (rel === 'README.md' || rel.startsWith('make-hub.')) continue;
      files[rel] = readFileSync(p, 'utf8');
    }
  };
  walk(join(FX, 'graph'), join(FX, 'graph'), '');
  walk(join(FX, 'new-empty/.tegg'), join(FX, 'new-empty/.tegg'), '.tegg/');
  if (o.hub) Object.assign(files, hubFiles());
  o.edit?.(files);
  return {
    name: 'Graf', files,
    bin: { '_attachments/graf.png': b64(join(FX, 'trash-media/_attachments/záhon.png')), '_attachments/Smlouva.pdf': b64(join(FX, 'trash-media/_attachments/Rozpočet.pdf')) },
  };
}
export const original = (path: string) => graphVault().files[nfc(path)];
export function swap(text: string | undefined, from: string, to: string): string {
  assert.ok(text !== undefined && text.includes(from), `setup: ${JSON.stringify(from)} in the text`);
  return text!.replace(from, to);
}
export const VAULT_PATH = '/fake/Graf';

export type GraphState = { depth?: unknown; hiddenTypes?: unknown; hiddenKinds?: unknown; sizeByLinks?: unknown; view?: unknown; preset?: unknown };
export const ui = (o: { theme?: UiStateDto['theme']; graph?: GraphState; vault?: string; extra?: Record<string, unknown> } = {}): UiStateDto =>
  ({
    version: 1, theme: o.theme ?? 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' },
    ...(o.graph ? { vaults: { [nfc(o.vault ?? VAULT_PATH)]: { graph: { full: o.graph } } } } : {}),
    ...(o.extra ?? {}),
  } as UiStateDto);

export type StartGraph = StartOptions & {
  vault?: FakeVault;
  /** Start on this route (`window.__TEGG_ROUTE__`), e.g. `graph/Pages/Plán čtvrtletí.md`. */
  route?: string;
  /** Land on this note path (`vault_last`). */
  at?: string;
  region?: string;
  theme?: UiStateDto['theme'];
  graph?: GraphState;
  /** The stored Object preview mode (missing = click stored, D-1164's test rule; see `FakeOptions.previewStored`). */
  previewMode?: 'click' | 'hover' | 'off';
  /** Real time (no fixed clock): for tests that measure delays. */
  realTime?: boolean;
  /** G3: the preview's hover delay (slice P `preview.hoverDelay`, D-923). */
  hoverDelay?: number;
  /** G3: `page.clock.install` at NOW instead of a fixed time (hover tests advance it with `page.clock.runFor`). */
  install?: boolean;
  /** G3: `prefers-reduced-motion`. */
  reducedMotion?: 'reduce' | 'no-preference';
};
/** `graph/<path>` (D-914: the path NFC, as `note/<path>`). */
export const graphRoute = (path: string) => `graph/${nfc(path)}`;

/** Starts the main window on the graph vault (zone from `test.use({ timezoneId })`, region `en-US` by default). */
export async function startGraph(page: Page, o: StartGraph = {}): Promise<FakeCoreHandle> {
  await page.addInitScript((r) => { (window as any).__TEGG_REGION__ = r; }, o.region ?? 'en-US');
  if (o.route) await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, o.route);
  if (o.reducedMotion) await page.emulateMedia({ reducedMotion: o.reducedMotion });
  if (o.install) await page.clock.install({ time: new Date(NOW) });
  else if (!o.realTime) await page.clock.setFixedTime(new Date(NOW));
  const vault = o.vault ?? graphVault();
  const last = o.at ? { path: nfc(o.at), id: /^id: (\S+)$/m.exec(vault.files[nfc(o.at)] ?? '')?.[1] ?? null } : null;
  const prelude = o.region && o.region !== 'cs' ? `import { setCollationLocale as __tcl } from '/src/i18n/collate.ts'; __tcl(${JSON.stringify(o.region)});` : undefined;
  const extra = o.previewMode || o.hoverDelay ? { preview: { ...(o.previewMode ? { mode: o.previewMode } : {}), ...(o.hoverDelay ? { hoverDelay: o.hoverDelay } : {}) } } : undefined;
  return start(page, { ...(prelude ? { prelude } : {}), ...o, vault, last, uiState: o.uiState ?? ui({ theme: o.theme, graph: o.graph, extra }) });
}
/** Starts on `graph/<path>` and waits for the canvas (or a state). */
export async function openGraph(page: Page, path: string, o: StartGraph = {}): Promise<FakeCoreHandle> {
  const core = await startGraph(page, { ...o, route: graphRoute(path) });
  await must(graphHeading(page).or(stateText(page)), `graph/${path}: the full view (R109 heading or an R110 state)`, 8000);
  return core;
}

// ------------------------------------------------------------------------------------------------ R109 locators

export const graphHeading = (page: Page) => main(page).getByRole('heading', { level: 1 }).filter({ hasText: /Local graph of/ });
/** The heading's text with spaces around `·` normalized. */
export async function headingText(page: Page, ms = 3000): Promise<string> {
  return (await textOf(graphHeading(page), ms)).replace(/\s*·\s*/g, ' · ');
}
export async function headingIs(page: Page, want: string, ms = 3000): Promise<boolean> {
  return (await eventually(() => headingText(page, 200), (t) => t === want, ms)) === want;
}
export const depthGroup = (page: Page) => main(page).getByRole('group', { name: 'Depth', exact: true });
export const depthBtn = (page: Page, d: 1 | 2 | 3) => depthGroup(page).getByRole('button', { name: String(d), exact: true });
export const hiddenStatus = (page: Page) => main(page).getByRole('status').filter({ hasText: /^\s*\d[\d,  ]* hidden\s*$/ });
export const recenterBtn = (page: Page) => main(page).getByRole('button', { name: 'Recenter', exact: true });
/** D-3155: the filters are a popover behind `Filters` in the full view too, closed until it is pressed. A locator made by
 *  `inFilters` is looked up there: `must` opens the popover, `click` and `checked` open it and close it again. */
const filterLocators = new WeakSet<Locator>();
const inFilters = (l: Locator): Locator => { filterLocators.add(l); return l; };
const fullFiltersBtn = (page: Page) => page.locator('.graph-page [data-graph-filters-button]');
/** Opens the full view's filters; `true` when this call opened them (already open, or not on the full view: `false`). */
export async function openFilters(page: Page): Promise<boolean> {
  const b = fullFiltersBtn(page);
  if (!(await b.count()) || (await b.getAttribute('aria-expanded')) !== 'false' || (await b.getAttribute('aria-disabled')) === 'true') return false;
  await b.click();
  await mustShow(filters(page), 'the Filters popover');
  return true;
}
export async function closeFilters(page: Page) {
  const b = fullFiltersBtn(page);
  if ((await b.count()) && (await b.getAttribute('aria-expanded')) === 'true') await b.click();
}
export async function must(loc: Locator, what: string, ms = 3000): Promise<Locator> {
  if (filterLocators.has(loc)) await openFilters(loc.page());
  return mustShow(loc, what, ms);
}
export async function click(loc: Locator, what: string, ms = 3000) {
  const opened = filterLocators.has(loc) && await openFilters(loc.page());
  await clickShown(loc, what, ms);
  if (opened) await closeFilters(loc.page());
}
/** The full view's `Filters` popover. */
export const filters = (page: Page) => inFilters(page.getByRole('dialog', { name: 'Filters', exact: true }));
export const filtersBtn = (page: Page) => page.getByRole('button', { name: 'Filters', exact: true });
export const typesGroup = (page: Page) => inFilters(page.getByRole('group', { name: 'Types', exact: true }));
export const kindsGroup = (page: Page) => page.getByRole('group', { name: 'Connections', exact: true });
export const typeBox = (page: Page, plural: string) => inFilters(typesGroup(page).getByRole('checkbox', { name: new RegExp(`^${plural.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`) }));
export const kindBox = (page: Page, label: 'Links' | 'Relations' | 'Embeds' | 'Tags') => kindsGroup(page).getByRole('checkbox', { name: label, exact: true });
export const allBtn = (page: Page) => inFilters(typesGroup(page).getByRole('button', { name: 'All', exact: true }));
export const noneBtn = (page: Page) => inFilters(typesGroup(page).getByRole('button', { name: 'None', exact: true }));
export const sizeBox = (page: Page) => inFilters(page.getByRole('checkbox', { name: 'Size nodes by links', exact: true }));
/** `at`: the area the graph is drawn in (default: the main area; slice G2 passes the panel's `tabpanel` `Graph`). */
export type Scope = Locator;
const within = (page: Page, at?: Scope) => at ?? main(page);
export const canvas = (page: Page, at?: Scope) => within(page, at).getByRole('group', { name: /^⟦?Local graph: / });
export const nodes = (page: Page, at?: Scope) => within(page, at).locator('[data-graph-node]');
export const edges = (page: Page, at?: Scope) => within(page, at).locator('[data-graph-edge]');
const attrEsc = (s: string) => nfc(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
export const nodeAt = (page: Page, path: string, at?: Scope) => within(page, at).locator(`[data-graph-node][data-path="${attrEsc(path)}"]`);
export const tagNode = (page: Page, key: string, at?: Scope) => within(page, at).locator(`[data-graph-node][data-tag-key="${attrEsc(key)}"]`);
/** A node by its README short key: a path, or `tag:<key>`. */
export const nodeOf = (page: Page, k: string, at?: Scope) => (k.startsWith('tag:') ? tagNode(page, k.slice(4), at) : nodeAt(page, k, at));
export const zoomIn = (page: Page) => main(page).getByRole('button', { name: 'Zoom in', exact: true });
export const zoomOut = (page: Page) => main(page).getByRole('button', { name: 'Zoom out', exact: true });
export const fitBtn = (page: Page) => main(page).getByRole('button', { name: 'Fit to screen', exact: true });
/** GP (R253; D-2915): the full view's node preview is slice P's popover (`dialog` `Preview: <title>`); the column is gone. */
export const previewCol = (page: Page) => page.getByRole('dialog', { name: /^⟦?Preview: / });
export const centerHereBtn = (page: Page) => previewCol(page).getByRole('button', { name: 'Center graph here', exact: true });
export const openBtn = (page: Page, title: string) => previewCol(page).getByRole('button', { name: `Open ${title}`, exact: true });
export const banner = (page: Page) => main(page).getByRole('status').filter({ hasText: /objects at depth|Showing / });
export const loadingStatus = (page: Page) => page.getByRole('status').filter({ hasText: 'Building the graph…' });
/** An R110 state's text (no links, all hidden, deleted). */
export const stateText = (page: Page) => main(page).getByText(/^(No links yet|This object was deleted|All \d+ linked objects? (is|are) hidden)/);
export const titleTab = (page: Page, name: string) => page.getByRole('tab', { name, exact: true });

// ------------------------------------------------------------------------------------------------ probes

export type DrawnNode = { key: string; path: string | null; tag: string | null; type: string | null; depth: number | null; step: string | null; selected: boolean; name: string; icon: string | null };
/** Every drawn node: `data-path` (or `tag:<data-tag-key>`) as its key, NFC. */
export async function drawn(page: Page, at?: Scope): Promise<DrawnNode[]> {
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as SVGElement[]).map((e) => {
    const path = e.getAttribute('data-path');
    const tag = e.getAttribute('data-tag-key');
    const sel = e.getAttribute('data-selected');
    const icon = e.getAttribute('data-icon') ?? e.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null;
    return {
      key: (path ?? `tag:${tag ?? ''}`).normalize('NFC'), path: path?.normalize('NFC') ?? null, tag: tag?.normalize('NFC') ?? null,
      type: e.getAttribute('data-type'), depth: e.hasAttribute('data-depth') ? Number(e.getAttribute('data-depth')) : null,
      step: e.getAttribute('data-size-step'), selected: sel !== null && sel !== 'false',
      name: (e.getAttribute('aria-label') ?? '').normalize('NFC'), icon,
    };
  })).catch(() => []);
}
export async function drawnKeys(page: Page, at?: Scope): Promise<string[]> {
  return (await drawn(page, at)).map((n) => n.key).sort();
}
/** Waits until `n` nodes are drawn; returns the keys. */
export async function waitDrawn(page: Page, n: number, ms = 3000, at?: Scope): Promise<string[]> {
  const keys = await eventually(() => drawnKeys(page, at), (k) => k.length === n, ms);
  if (keys.length === n) await waitFinal(page, at);
  return keys;
}
/** Slice GC (D-3425, D-3437; contract §27.5): the final picture, whose nodes rest; at once where the graph has no quick
 *  picture, or where the test holds the final one back. */
export async function waitFinal(page: Page, at?: Scope, ms = 15_000): Promise<void> {
  if (await page.evaluate(() => '__TEGG_TEST_HOLD_FINAL__' in window)) return;
  await eventually(() => within(page, at).locator('[data-graph-state="quick"]').count(), (c) => c === 0, ms);
}
export type DrawnEdge = { pair: string; a: string; b: string; kinds: string[]; style: string | null };
/** Every drawn edge, its ends as written in `data-a` / `data-b` (sorted into a pair key `a|b`). */
export async function drawnEdges(page: Page, at?: Scope): Promise<DrawnEdge[]> {
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-edge]')] as SVGElement[]).map((e) => {
    const a = (e.getAttribute('data-a') ?? '').normalize('NFC'), b = (e.getAttribute('data-b') ?? '').normalize('NFC');
    const [x, y] = a <= b ? [a, b] : [b, a];
    return { pair: `${x}|${y}`, a, b, kinds: (e.getAttribute('data-kinds') ?? '').split(/[\s,]+/).filter(Boolean).sort(), style: e.getAttribute('data-style') };
  })).catch(() => []);
}
/** A pair key from two README keys; `data-a` / `data-b` may spell a tag node as `tag:<key>` or by its key. */
export function pairOf(edgesNow: DrawnEdge[], x: string, y: string): DrawnEdge | undefined {
  const alt = (k: string) => [nfc(k), k.startsWith('tag:') ? nfc(k.slice(4)) : nfc(k)];
  return edgesNow.find((e) => alt(x).some((p) => alt(y).some((q) => (e.a === p && e.b === q) || (e.a === q && e.b === p))));
}
/** Centres of the drawn nodes' marks (the tile or the dot), in page pixels. */
export async function positions(page: Page, at?: Scope): Promise<Record<string, { x: number; y: number }>> {
  await waitFinal(page, at);
  return within(page, at).evaluate((m) => {
    const out: Record<string, { x: number; y: number }> = {};
    for (const e of [...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]) {
      const key = (e.getAttribute('data-path') ?? `tag:${e.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
      const shape = (e.querySelector('circle, rect, ellipse') as SVGGraphicsElement | null) ?? e;
      const r = shape.getBoundingClientRect();
      out[key] = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    return out;
  }).catch(() => ({}));
}
export async function canvasCentre(page: Page, at?: Scope): Promise<{ x: number; y: number } | null> {
  const c = await must(canvas(page, at), 'the canvas (R109)');
  const r = await c.boundingBox();
  return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null;
}
export function samePlaces(a: Record<string, { x: number; y: number }>, b: Record<string, { x: number; y: number }>, tol: number, keys = Object.keys(a)): string[] {
  return keys.filter((k) => !b[k] || !a[k] || Math.abs(a[k].x - b[k].x) > tol || Math.abs(a[k].y - b[k].y) > tol);
}
/** Clicks (or double-clicks) a node at its shape's centre. */
export async function clickNode(page: Page, k: string, how: { double?: boolean; meta?: boolean } = {}, at?: Scope) {
  await waitFinal(page, at);
  const el = await must(nodeOf(page, k, at), `node ${k}`);
  const shape = el.locator('circle, rect, ellipse').first();
  const box = await ((await shape.count()) ? shape : el).boundingBox();
  assert.ok(box, `node ${k} has a box`);
  const x = box!.x + box!.width / 2, y = box!.y + box!.height / 2;
  if (how.meta) await page.keyboard.down('Meta');
  if (how.double) await page.mouse.dblclick(x, y); else await page.mouse.click(x, y);
  if (how.meta) await page.keyboard.up('Meta');
}
/** Clicks an empty spot of the canvas (its top-left corner area). */
export async function clickEmpty(page: Page, at?: Scope) {
  const c = await must(canvas(page, at), 'the canvas');
  const r = await c.boundingBox();
  assert.ok(r, 'the canvas has a box');
  await page.mouse.click(r!.x + 6, r!.y + 6);
}
export async function opacity(page: Page, k: string, at?: Scope): Promise<number | null> {
  if (!(await seen(nodeOf(page, k, at), 500))) return null;
  return nodeOf(page, k, at).first().evaluate((e) => {
    let o = 1;
    for (let x: Element | null = e; x && x.tagName.toLowerCase() !== 'svg'; x = x.parentElement) o *= Number(getComputedStyle(x).opacity || '1');
    return Math.round(o * 100) / 100;
  });
}
export async function edgeStyle(page: Page, x: string, y: string, at?: Scope): Promise<{ stroke: string; width: string; dash: string; opacity: number } | null> {
  const all = await drawnEdges(page, at);
  const e = pairOf(all, x, y);
  if (!e) return null;
  return within(page, at).evaluate((_m, [a, b]) => {
    const el = ([...document.querySelectorAll('[data-graph-edge]')] as SVGElement[]).find((n) => (n.getAttribute('data-a') ?? '').normalize('NFC') === a && (n.getAttribute('data-b') ?? '').normalize('NFC') === b);
    if (!el) return null;
    const s = getComputedStyle(el);
    let o = 1;
    for (let p: Element | null = el; p && p.tagName.toLowerCase() !== 'svg'; p = p.parentElement) o *= Number(getComputedStyle(p).opacity || '1');
    return { stroke: s.stroke, width: s.strokeWidth, dash: s.strokeDasharray, opacity: Math.round(o * 100) / 100 };
  }, [e.a, e.b] as const);
}
/** A CSS custom property resolved to a computed colour (`rgb(…)`) in the page's current theme. */
export async function tokenColour(page: Page, name: string): Promise<string> {
  return page.evaluate((n) => {
    const probe = document.createElement('div');
    probe.style.color = `var(--${n})`;
    document.body.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  }, name);
}
/** The shape's fill and stroke and the icon's colour of a node. */
export async function nodePaint(page: Page, k: string, at?: Scope): Promise<{ fill: string; stroke: string; icon: string | null; text: string | null; strokeWidth: string } | null> {
  if (!(await seen(nodeOf(page, k, at), 500))) return null;
  return nodeOf(page, k, at).first().evaluate((e) => {
    const shape = (e.querySelector('circle, rect, ellipse') as SVGElement | null) ?? (e as SVGElement);
    const s = getComputedStyle(shape);
    const icon = e.querySelector('[data-icon]') as SVGElement | null;
    const text = e.querySelector('text') as SVGElement | null;
    const ic = icon ? getComputedStyle(icon) : null;
    return {
      fill: s.fill, stroke: s.stroke, strokeWidth: s.strokeWidth,
      icon: ic ? (ic.stroke && ic.stroke !== 'none' ? ic.stroke : ic.color) : null,
      text: text ? getComputedStyle(text).fill : null,
    };
  });
}
/** `route-ready:<route>` and other marks the page sent (`perf_mark`). */
export async function marks(core: FakeCoreHandle): Promise<string[]> {
  return (await callsOf(core, 'perf_mark')).map((c) => String((c.args as any)?.mark ?? (c.args as any)?.name ?? ''));
}
export async function routeReady(core: FakeCoreHandle, route: string, ms = 3000): Promise<boolean> {
  const want = `route-ready:${nfc(route)}`;
  return (await eventually(() => marks(core), (m) => m.map(nfc).includes(want), ms)).map(nfc).includes(want);
}
/** The full view's stored state for the vault (D-993). */
export async function fullState(core: FakeCoreHandle, vault = VAULT_PATH): Promise<GraphState | null> {
  const s = (await core.uiState()) as any;
  return s?.vaults?.[nfc(vault)]?.graph?.full ?? null;
}
export async function uiWrites(core: FakeCoreHandle): Promise<unknown[]> {
  return (await callsOf(core, 'ui_state_set')).map((c) => (c.args as any)?.state);
}
export async function pressed(loc: Locator): Promise<string | null> {
  await must(loc, 'a toggle button');
  return loc.first().getAttribute('aria-pressed');
}
export async function checked(loc: Locator): Promise<boolean> {
  const opened = filterLocators.has(loc) && await openFilters(loc.page());
  await mustShow(loc, 'a checkbox');
  const on = await loc.first().evaluate((e) => (e as HTMLInputElement).checked === true || e.getAttribute('aria-checked') === 'true');
  if (opened) await closeFilters(loc.page());
  return on;
}
/** The R110 / R111 texts present in the main area (flattened). */
export async function mainText(page: Page): Promise<string> {
  return flat(await main(page).innerText().catch(() => ''));
}
/** Types fieldset rows: plural name and count, in order (each checkbox's accessible name, e.g. `Pages 2`). */
export async function typeRows(page: Page): Promise<string[]> {
  const opened = await openFilters(page);
  if (!(await seen(typesGroup(page), 1000))) return [];
  const rows = await typesGroup(page).evaluate((g) => ([...g.querySelectorAll('input[type="checkbox"], [role="checkbox"]')] as HTMLElement[]).map((e) => {
    const id = e.getAttribute('id');
    const lab = e.getAttribute('aria-label') ?? (id ? document.querySelector(`label[for="${id}"]`)?.textContent : null) ?? e.closest('label')?.textContent ?? '';
    return lab.replace(/\s+/g, ' ').trim().normalize('NFC');
  }));  if (opened) await closeFilters(page);
  return rows;
}
export const READMEROWS = ['Pages', 'Tasks', 'Quick Notes', 'Daily Notes', 'Cesty', 'Osoby', 'Projekty', 'Schůzky', 'Images', 'PDFs', 'Tags', 'recept'];

// ------------------------------------------------------------------------------------------------ G3 (graph.md part two)
// Slice G3 helpers (docs/acceptance/graph.md R118…R124; docs/contracts/v1-graph.md §16): the presets fixtures as
// `.tegg/graph.yml` of the fake vault (inputs only since slice GP removed the presets, D-2913), locators of R122, focus
// and description probes. No AC assertions here except `must`-based lookups (TS-I1).

export const PRESETS_FX = resolve(REPO, 'tests/fixtures/graph-presets');
export const GRAPH_YML = '.tegg/graph.yml';
/** `tests/fixtures/graph-presets/<name>.yml` as text (inputs only; slice GP never writes graph.yml, D-2913). */
export const presetsText = (name: string) => readFileSync(join(PRESETS_FX, `${name}.yml`), 'utf8');
/** The graph vault with `text` as `.tegg/graph.yml` (null: no file). */
export function presetsVault(text: string | null, edit?: (files: Record<string, string>) => void): FakeVault {
  return graphVault({ edit: (f) => { if (text !== null) f[GRAPH_YML] = text; edit?.(f); } });
}
/** The stored UI state with per-view graph states (`full`, `panel`) for the vault, and the preview setting (without a
 *  mode the fake stores `click`, D-1164's test rule). */
export const uiG3 = (o: { theme?: UiStateDto['theme']; full?: GraphState; panel?: GraphState; vault?: string; preview?: { mode?: 'click' | 'hover' | 'off'; hoverDelay?: number }; more?: Record<string, unknown> } = {}): UiStateDto =>
  ({
    version: 1, theme: o.theme ?? 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' },
    vaults: { [nfc(o.vault ?? VAULT_PATH)]: { graph: { ...(o.full ? { full: o.full } : {}), ...(o.panel ? { panel: o.panel } : {}) } }, ...(o.more ?? {}) },
    ...(o.preview ? { preview: o.preview } : {}),
  } as UiStateDto);
/** The panel view's stored state (G2's key; G3 writes `preset` there on a rename or delete). */
export async function panelState(core: FakeCoreHandle, vault = VAULT_PATH): Promise<GraphState | null> {
  const s = (await core.uiState()) as any;
  return s?.vaults?.[nfc(vault)]?.graph?.panel ?? null;
}
export async function graphYml(core: FakeCoreHandle): Promise<string | undefined> {
  return (await core.files())[GRAPH_YML];
}
/** Paths written by the fake (successful writes). */
export async function graphWrites(core: FakeCoreHandle): Promise<string[]> {
  return (await core.writesTo()).map(nfc);
}

export const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// R122 locators.
export const viewGroup = (page: Page) => main(page).getByRole('group', { name: 'View', exact: true });
export const viewBtn = (page: Page, v: 'Graph' | 'List') => viewGroup(page).getByRole('button', { name: v, exact: true });
export const listTree = (page: Page) => main(page).getByRole('tree', { name: 'Local graph as a list', exact: true });
export const treeRows = (page: Page) => listTree(page).getByRole('treeitem');
export const treeRow = (page: Page, title: string) => listTree(page).getByRole('treeitem', { name: new RegExp(`^${escRe(nfc(title))}, `) });
export type Row = { name: string; level: number; expanded: string | null; selected: string | null; tabindex: string | null; text: string; desc: string; visible: boolean };
/** Every treeitem in DOM order: name, `aria-level`, `aria-expanded`, `aria-selected`, tabindex, its own row text (not its
 *  children's) and description. */
export async function rows(page: Page): Promise<Row[]> {
  if (!(await seen(listTree(page), 1000))) return [];
  return listTree(page).evaluate((t) => ([...t.querySelectorAll('[role="treeitem"]')] as HTMLElement[]).map((e) => {
    const ids = (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    const parts: string[] = [];
    const walker = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (p && p.closest('[role="treeitem"]') === e && !(p.closest('[role="group"]') && e.contains(p.closest('[role="group"]')))) parts.push(n.textContent ?? '');
    }
    const r = e.getBoundingClientRect();
    return {
      name: (e.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'),
      level: Number(e.getAttribute('aria-level') ?? '0'),
      expanded: e.getAttribute('aria-expanded'), selected: e.getAttribute('aria-selected'), tabindex: e.getAttribute('tabindex'),
      text: parts.join('').replace(/\s+/g, ' ').replace(/\s*·\s*/g, ' · ').trim().normalize('NFC'),
      desc: (e.getAttribute('aria-description') ?? ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim().normalize('NFC'),
      visible: r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden',
    };
  }));
}

// Focus and hover probes.
export type Focused = { key: string | null; role: string; name: string; tag: string; inGraph: boolean };
/** The focused element: a graph node's key (`data-path` or `tag:<data-tag-key>`), a treeitem's name, its role. */
export async function focused(page: Page): Promise<Focused> {
  return page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || a === document.body) return { key: null, role: '', name: '', tag: 'body', inGraph: false };
    const n = a.closest('[data-graph-node]');
    const key = n ? (n.getAttribute('data-path') ?? `tag:${n.getAttribute('data-tag-key') ?? ''}`).normalize('NFC') : null;
    return {
      key, role: a.getAttribute('role') ?? '', tag: a.tagName.toLowerCase(),
      name: (a.getAttribute('aria-label') ?? (a as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'),
      inGraph: !!a.closest('svg[role="group"], [role="tree"]'),
    };
  });
}
/** The node keys with `tabindex="0"`. */
export async function tabStops(page: Page): Promise<string[]> {
  return main(page).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as Element[])
    .filter((e) => e.getAttribute('tabindex') === '0' || e.querySelector('[tabindex="0"]'))
    .map((e) => (e.getAttribute('data-path') ?? `tag:${e.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'))).catch(() => []);
}
/** A node's accessible description (aria-description or aria-describedby). */
export async function nodeDescription(page: Page, k: string): Promise<string> {
  if (!(await seen(nodeOf(page, k), 1000))) return '';
  return nodeOf(page, k).first().evaluate((e) => {
    const el = (e.getAttribute('aria-label') ? e : e.querySelector('[aria-label]')) ?? e;
    const ids = (el.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    return (el.getAttribute('aria-description') ?? ids.map((i) => document.getElementById(i)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim().normalize('NFC');
  });
}
export const hoverRing = (page: Page) => main(page).locator('[data-hover-ring]');
/** Moves the pointer onto a node's shape (two small moves, as a resting pointer). */
/** D-2937 BP-4: R254's ring is an ellipse about the centre. `pts` are offsets from the centre; rx, ry by least squares
 *  on A·x² + B·y² = 1 (A = 1/rx², B = 1/ry²), and the worst distance of a point from that ellipse (px). */
export function ellipseOf(pts: { x: number; y: number }[]): { rx: number; ry: number; worst: number } {
  let xx = 0, yy = 0, xy = 0, x1 = 0, y1 = 0;
  for (const p of pts) { const a = p.x * p.x, b = p.y * p.y; xx += a * a; yy += b * b; xy += a * b; x1 += a; y1 += b; }
  const det = xx * yy - xy * xy;
  const A = (x1 * yy - y1 * xy) / det, B = (y1 * xx - x1 * xy) / det;
  const rx = 1 / Math.sqrt(A), ry = 1 / Math.sqrt(B);
  const worst = Math.max(...pts.map((p) => { const t = Math.atan2(p.y / ry, p.x / rx); return Math.hypot(p.x - rx * Math.cos(t), p.y - ry * Math.sin(t)); }));
  return { rx, ry, worst };
}
/** D-2937 BP-7: axe findings outside slice GP's scope that the graph's axe runs leave out: the app frame's older
 *  findings (`.titlebar-tabs` aria-required-children; the sidebar links' and `.logo`'s label-content-name-mismatch; the
 *  duplicate banner `.titlebar`; meta-viewport; the Backlinks tab badge) and the `Filters` pill's
 *  label-content-name-mismatch. Each entry is `<rule id> <target>` as the tests print a violation. */
export function axeKnown(v: string): boolean {
  const [rule, ...rest] = v.split(' ');
  const target = rest.join(' ');
  if (rule === 'aria-required-children' && target === '.titlebar-tabs') return true;
  if ((rule === 'landmark-no-duplicate-banner' || rule === 'landmark-unique') && target === '.titlebar') return true;
  if (rule === 'meta-viewport' && target === 'meta[name="viewport"]') return true;
  if (rule === 'label-content-name-mismatch') {
    if (target === '.logo' || target === '.sidebar-new' || /^a\[data-command="[a-z.]+"\]$/.test(target)) return true; // sidebar
    if (target === 'button[data-tab="backlinks"]') return true; // the Backlinks tab badge
    if (target === '.graph-panel-filters' || target.includes('[data-graph-filters-button]')) return true; // the `Filters` pill
  }
  return false;
}
/** D-2937 BP-12: when an open preview popover covers node `k`'s mark centre, Esc closes it first (a click or a
 *  pointer on the popover stays the popover's). Returns whether it closed one. */
export async function closeCovering(page: Page, k: string, at?: Scope): Promise<boolean> {
  const el = await must(nodeOf(page, k, at), `node ${k}`);
  const shape = el.locator('circle, rect, ellipse').first();
  const box = await ((await shape.count()) ? shape : el).boundingBox();
  assert.ok(box, `node ${k} has a box`);
  const covered = await page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[data-preview-popover]'), { x: box!.x + box!.width / 2, y: box!.y + box!.height / 2 });
  if (!covered) return false;
  await page.keyboard.press('Escape');
  await eventually(() => page.locator('[data-preview-popover]').count(), (n) => n === 0, 1000);
  return true;
}
export async function pointAt(page: Page, k: string) {
  await waitFinal(page);
  const el = await must(nodeOf(page, k), `node ${k}`);
  const shape = el.locator('circle, rect, ellipse').first();
  const box = await ((await shape.count()) ? shape : el).boundingBox();
  assert.ok(box, `node ${k} has a box`);
  await page.mouse.move(box!.x + box!.width / 2 - 2, box!.y + box!.height / 2);
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
}
/** The running animations of the hover ring: count and durations (ms). */
export async function ringAnimations(page: Page): Promise<number[]> {
  return main(page).evaluate((m) => {
    const r = m.querySelector('[data-hover-ring]');
    if (!r) return [];
    const all = [r, ...r.querySelectorAll('*')].flatMap((e) => (e as Element).getAnimations());
    return all.filter((a) => a.playState === 'running').map((a) => Number(a.effect?.getComputedTiming().duration ?? 0));
  }).catch(() => []);
}
/** Pauses an installed clock 1 s ahead (as slice P's hover tests), so `runFor` alone advances it. */
export async function pauseClock(page: Page) {
  const t = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(new Date(t + 1000));
}
export const hint = (page: Page, text: string) => main(page).getByText(text, { exact: true });
/** The palette's option for `title`: whether it is listed, aria-disabled and its description (reason). */
export async function paletteEntry(page: Page, title: string): Promise<{ listed: boolean; disabled: boolean; text: string }> {
  await page.keyboard.press('Meta+k');
  await must(page.getByRole('dialog', { name: 'Command palette' }), 'the command palette');
  await page.getByRole('combobox', { name: 'Command query' }).fill(title);
  await sleep(250);
  const opt = page.getByRole('listbox', { name: 'Commands' }).getByRole('option').filter({ hasText: title });
  const listed = (await opt.count()) > 0;
  const out = listed
    ? await opt.first().evaluate((e) => ({ disabled: e.getAttribute('aria-disabled') === 'true', text: (e.textContent ?? '').replace(/\s+/g, ' ').trim() }))
    : { disabled: false, text: '' };
  await page.keyboard.press('Escape');
  return { listed, ...out };
}

// ------------------------------------------------------------------------------------------------ slice GR-1
// Slice GR-1 (docs/acceptance/graph.md part four R242…R245; docs/contracts/v1-graph.md §19.7, §19.10): probes of the
// redrawn marks, labels and edges. `k` is a node key as elsewhere here (an NFC path, or `tag:<key>`). Boxes in layout
// units divide page pixels by the canvas's current scale (the mark's screen width over its `getBBox()` width), so a zoom
// doesn't change them. No AC assertions here except `must`-based lookups (TS-I1).

export type MarkBox = { k: string; shape: string | null; step: string | null; mode: string | null; w: number; h: number; cx: number; cy: number; scale: number; icon: boolean; centreRing: boolean };
/** Every drawn node's `[data-node-mark]`: its shape, size step, layout-unit size (`getBBox()`), centre (layout units) and icon. */
export async function markBoxes(page: Page, at?: Scope): Promise<MarkBox[]> {
  await waitFinal(page, at);
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]).map((g) => {
    const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    if (!mark) return { k, shape: g.getAttribute('data-shape'), step: g.getAttribute('data-size-step'), mode: null, w: -1, h: -1, cx: NaN, cy: NaN, scale: NaN, icon: false, centreRing: false };
    const bb = mark.getBBox();
    const r = mark.getBoundingClientRect();
    const scale = bb.width > 0 ? r.width / bb.width : 1;
    return {
      k, shape: g.getAttribute('data-shape') ?? mark.getAttribute('data-shape'), step: g.getAttribute('data-size-step'), mode: g.getAttribute('data-mode'),
      w: Math.round(bb.width * 100) / 100, h: Math.round(bb.height * 100) / 100, cx: (r.left + r.width / 2) / scale, cy: (r.top + r.height / 2) / scale, scale,
      icon: !!mark.querySelector('[data-icon]') || !!g.querySelector('[data-node-mark] [data-icon], [data-node-mark] ~ [data-icon]'),
      centreRing: !!g.querySelector('[data-centre-ring]'),
    };
  })).catch(() => []);
}
export async function markBox(page: Page, k: string, at?: Scope): Promise<MarkBox | null> {
  return (await markBoxes(page, at)).find((b) => b.k === nfc(k)) ?? null;
}
/** The closest gap (layout units) between two mark boxes, and the pair. */
export function closestGap(boxes: MarkBox[]): { gap: number; pair: string } {
  let gap = Infinity, pair = '';
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const a = boxes[i], b = boxes[j];
    const g = Math.max(Math.abs(a.cx - b.cx) - (a.w + b.w) / 2, Math.abs(a.cy - b.cy) - (a.h + b.h) / 2);
    if (g < gap) { gap = g; pair = `${a.k} / ${b.k}`; }
  }
  return { gap, pair };
}
export type LabelInfo = {
  k: string; shown: string | null; rank: number | null; text: string; box: { l: number; t: number; r: number; b: number } | null; fontPx: number; screenPx: number;
  weight: string; fill: string; stroke: string; strokeWidth: string; paintOrder: string; visibility: string; icon: string | null; dimmed: boolean; opacity: number;
};
/** Every `[data-graph-label]` (R243) of the drawn nodes. */
export async function graphLabels(page: Page, at?: Scope): Promise<LabelInfo[]> {
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]).flatMap((g) => {
    const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
    const l = g.querySelector('[data-graph-label]') as SVGGraphicsElement | null;
    if (!l) return [];
    const s = getComputedStyle(l);
    const t = l.querySelector('text') as SVGGraphicsElement | null;
    const r = (t ?? l).getBoundingClientRect();
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    const scale = mark && mark.getBBox().width > 0 ? mark.getBoundingClientRect().width / mark.getBBox().width : 1;
    let o = 1;
    for (let p: Element | null = l; p && p.tagName.toLowerCase() !== 'svg'; p = p.parentElement) o *= Number(getComputedStyle(p).opacity || '1');
    const fontPx = parseFloat(getComputedStyle(t ?? l).fontSize);
    return [{
      k, shown: l.getAttribute('data-label-shown'), rank: l.hasAttribute('data-label-rank') ? Number(l.getAttribute('data-label-rank')) : null,
      text: (t?.textContent ?? '').normalize('NFC'), box: r.width > 0 ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null, fontPx, screenPx: fontPx * scale,
      weight: s.fontWeight, fill: s.fill, stroke: s.stroke, strokeWidth: s.strokeWidth, paintOrder: s.paintOrder, visibility: getComputedStyle(t ?? l).visibility,
      icon: l.querySelector('[data-icon]')?.getAttribute('data-icon') ?? null, dimmed: l.closest('[data-dimmed="true"]') !== null, opacity: Math.round(o * 100) / 100,
    }];
  })).catch(() => []);
}
export async function labelOf(page: Page, k: string, at?: Scope): Promise<LabelInfo | null> {
  return (await graphLabels(page, at)).find((l) => l.k === nfc(k)) ?? null;
}
const hit = (a: { l: number; t: number; r: number; b: number }, b: { l: number; t: number; r: number; b: number }) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
/** FR-GRP-05 AC-10 invariants 1…3 on the drawn labels; `always` are the always-shown keys (the centre, hovered/focused). */
export function labelInvariants(ls: LabelInfo[], always: string[]): string[] {
  const out: string[] = [];
  const on = ls.filter((l) => l.shown === 'true' && l.box);
  for (const a of always) if (!ls.some((l) => l.k === nfc(a) && l.shown === 'true')) out.push(`${a}: always-shown label not shown`);
  for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
    if (always.map(nfc).includes(on[i].k) && always.map(nfc).includes(on[j].k)) continue;
    if (hit(on[i].box!, on[j].box!)) out.push(`shown labels overlap: ${on[i].k} / ${on[j].k}`);
  }
  for (const h of ls.filter((l) => l.shown !== 'true')) {
    if (!h.box) { out.push(`${h.k}: hidden label has no box (visibility: hidden keeps it laid out)`); continue; }
    if (!on.some((s) => hit(s.box!, h.box!) && ((s.rank ?? 1e9) < (h.rank ?? -1) || always.map(nfc).includes(s.k)))) out.push(`${h.k} (rank ${h.rank}) hidden without a higher-ranked overlap`);
  }
  if (!ls.length) out.push('no [data-graph-label]');
  return out;
}
export type EdgeInfo = { pair: string; a: string; b: string; tier: string | null; highlighted: string | null; dimmed: string | null; stroke: string; width: number; dash: string; strokeOpacity: number; opacity: number; markers: number };
/** Every `[data-graph-edge]` with R244's attributes and computed paint. */
export async function edgeInfos(page: Page, at?: Scope): Promise<EdgeInfo[]> {
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-edge]')] as SVGElement[]).map((e) => {
    const a = (e.getAttribute('data-a') ?? '').normalize('NFC'), b = (e.getAttribute('data-b') ?? '').normalize('NFC');
    const s = getComputedStyle(e);
    let o = 1;
    for (let p: Element | null = e; p && p.tagName.toLowerCase() !== 'svg'; p = p.parentElement) o *= Number(getComputedStyle(p).opacity || '1');
    return {
      pair: a <= b ? `${a}|${b}` : `${b}|${a}`, a, b, tier: e.getAttribute('data-edge-tier'), highlighted: e.getAttribute('data-highlighted'), dimmed: e.getAttribute('data-dimmed'),
      stroke: s.stroke, width: parseFloat(s.strokeWidth), dash: s.strokeDasharray, strokeOpacity: Math.round(Number(s.strokeOpacity) * 100) / 100, opacity: Math.round(o * 100) / 100,
      markers: [s.markerStart, s.markerEnd, e.getAttribute('marker-start'), e.getAttribute('marker-end')].filter((x) => x && x !== 'none').length,
    };
  })).catch(() => []);
}
/** One edge's tier (`data-edge-tier`) between two README keys, or null. */
export async function edgeTier(page: Page, x: string, y: string, at?: Scope): Promise<string | null> {
  const all = await edgeInfos(page, at);
  const alt = (k: string) => [nfc(k), k.startsWith('tag:') ? nfc(k.slice(4)) : nfc(k)];
  const e = all.find((d) => alt(x).some((p) => alt(y).some((q) => (d.a === p && d.b === q) || (d.a === q && d.b === p))));
  return e ? e.tier : null;
}
/** The centre node's mark centre (layout units). */
export async function ringCentre(page: Page, at?: Scope): Promise<{ x: number; y: number } | null> {
  const c = (await markBoxes(page, at)).find((b) => b.step === 'centre');
  return c ? { x: c.cx, y: c.cy } : null;
}
/** The two runtime notes of graph.md part four "Fixtures" (cut lengths), written into a vault's files. */
export const CUT = { dve: 'Pages/Dvě otázky před rozhodnutím o rozpočtu.md', kratke: 'Pages/Krátké eseje o učení a paměti.md' } as const;
export function writeCutNotes(files: Record<string, string>, o: { nfd?: boolean } = {}) {
  const t = (s: string) => (o.nfd ? s.normalize('NFD') : s);
  files[nfc(CUT.dve)] = `---\ntype: page\ntitle: ${t('Dvě otázky před rozhodnutím o rozpočtu')}\n---\nSouvisí s [[Plán čtvrtletí]].\n`;
  files[nfc(CUT.kratke)] = `---\ntype: page\ntitle: ${t('Krátké eseje o učení a paměti')}\n---\nViz [[Rozpočet 2027]].\n`;
}

// ------------------------------------------------------------------------------------------------ slice GP
// Slice GP (docs/acceptance/graph.md part five R252…R256; docs/contracts/v1-graph.md §20.9): the canvas box, the camera
// (`svg[data-zoom]`), the laid-out size (`svg[data-layout-size]`), the fill on screen, the layout positions and the
// runtime set Třicítka. No AC assertions here except `must`-based lookups (TS-I1).

/** The canvas's box `[data-graph-canvas]` (full view `.graph-canvas`, panel `.graph-panel-canvas`). */
export const canvasBox = (page: Page, at?: Scope) => within(page, at).locator('[data-graph-canvas]');
/** The canvas `svg[role="group"]` with `data-zoom` / `data-layout-size` (§20.3.1). */
export const canvasSvg = (page: Page, at?: Scope) => within(page, at).locator('svg[role="group"]');
/** The camera's zoom (`svg[data-zoom]`), or NaN when the attribute is missing. */
export async function zoomOf(page: Page, at?: Scope): Promise<number> {
  await waitFinal(page, at);
  if (!(await seen(canvasSvg(page, at), 1500))) return NaN;
  const z = await canvasSvg(page, at).first().getAttribute('data-zoom').catch(() => null);
  return z === null ? NaN : Number(z);
}
/** The size the drawn positions were laid out for (`svg[data-layout-size]`, `<w>x<h>`), or null. */
export async function layoutSizeOf(page: Page, at?: Scope): Promise<{ width: number; height: number } | null> {
  if (!(await seen(canvasSvg(page, at), 1500))) return null;
  const s = await canvasSvg(page, at).first().getAttribute('data-layout-size').catch(() => null);
  const m = s ? /^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/.exec(s) : null;
  return m ? { width: Number(m[1]), height: Number(m[2]) } : null;
}
export type ScreenBox = { l: number; t: number; r: number; b: number };
/** The canvas box on screen (`[data-graph-canvas]`), or null. */
export async function canvasRect(page: Page, at?: Scope): Promise<ScreenBox | null> {
  if (!(await seen(canvasBox(page, at), 1500))) return null;
  const b = await canvasBox(page, at).first().boundingBox();
  return b ? { l: b.x, t: b.y, r: b.x + b.width, b: b.y + b.height } : null;
}
export type Fill = { width: number; height: number; inside: boolean; canvas: ScreenBox | null; union: ScreenBox | null; outside: string[] };
/** R254's measure on screen: the union of every `[data-node-mark]` box and every shown `[data-graph-label]` box, as
 *  fractions of the canvas's width and height, and whether it lies inside the canvas less `margin` (± 0.5 px). A hidden
 *  label's box does not count; there is no `laid` mode (slice GS: R276, D-3401; v1-graph.md §26.2; D-3378 reversed). */
export async function fillOnScreen(page: Page, margin: number, at?: Scope): Promise<Fill> {
  const canvasR = await canvasRect(page, at);
  const boxes = await within(page, at).evaluate((m) => {
    const out: { k: string; l: number; t: number; r: number; b: number }[] = [];
    for (const g of [...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]) {
      const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
      const mark = g.querySelector('[data-node-mark]');
      if (mark) { const r = mark.getBoundingClientRect(); out.push({ k, l: r.left, t: r.top, r: r.right, b: r.bottom }); }
      const lab = g.querySelector('[data-graph-label][data-label-shown="true"]');
      if (lab) { const t = (lab.querySelector('text') ?? lab) as Element; const r = t.getBoundingClientRect(); if (r.width > 0) out.push({ k: `${k} (label)`, l: r.left, t: r.top, r: r.right, b: r.bottom }); }
    }
    return out;
  }).catch(() => []);
  if (!canvasR || !boxes.length) return { width: 0, height: 0, inside: false, canvas: canvasR, union: null, outside: [] };
  const u = { l: Math.min(...boxes.map((b) => b.l)), t: Math.min(...boxes.map((b) => b.t)), r: Math.max(...boxes.map((b) => b.r)), b: Math.max(...boxes.map((b) => b.b)) };
  const W = canvasR.r - canvasR.l, H = canvasR.b - canvasR.t;
  const outside = boxes.filter((b) => b.l < canvasR.l + margin - 0.5 || b.t < canvasR.t + margin - 0.5 || b.r > canvasR.r - margin + 0.5 || b.b > canvasR.b - margin + 0.5).map((b) => b.k);
  return { width: (u.r - u.l) / W, height: (u.b - u.t) / H, inside: outside.length === 0, canvas: canvasR, union: u, outside };
}
/** Layout units of every drawn node: its `g[data-graph-node]`'s `translate(x y)` (centre at (0, 0), §20.9). */
export async function layoutPoints(page: Page, at?: Scope): Promise<Record<string, { x: number; y: number }>> {
  await waitFinal(page, at);
  return within(page, at).evaluate((m) => {
    const out: Record<string, { x: number; y: number }> = {};
    for (const g of [...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]) {
      const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
      const tr = g.getAttribute('transform') ?? '';
      const mm = /translate\(\s*(-?[\d.e+-]+)[\s,]+(-?[\d.e+-]+)\s*\)/.exec(tr);
      if (mm) out[k] = { x: Number(mm[1]), y: Number(mm[2]) };
    }
    return out;
  }).catch(() => ({}));
}
/** Screen boxes of every `[data-node-mark]` and every shown label (`getBoundingClientRect()`), by node key. */
export async function screenBoxes(page: Page, at?: Scope): Promise<{ k: string; mark: ScreenBox | null; label: ScreenBox | null; shown: boolean; depth: number | null }[]> {
  return within(page, at).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as SVGGraphicsElement[]).map((g) => {
    const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
    const mk = g.querySelector('[data-node-mark]');
    const mr = mk ? mk.getBoundingClientRect() : null;
    const lab = g.querySelector('[data-graph-label]');
    const shown = lab?.getAttribute('data-label-shown') === 'true';
    const lr = lab ? ((lab.querySelector('text') ?? lab) as Element).getBoundingClientRect() : null;
    return {
      k, mark: mr ? { l: mr.left, t: mr.top, r: mr.right, b: mr.bottom } : null, label: lr && lr.width > 0 ? { l: lr.left, t: lr.top, r: lr.right, b: lr.bottom } : null, shown,
      depth: g.hasAttribute('data-depth') ? Number(g.getAttribute('data-depth')) : null,
    };
  })).catch(() => []);
}
export const boxesHit = (a: ScreenBox, b: ScreenBox) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
/** The count of `perf_mark` calls named `name` (`graph-ready`, `graph-relayout`, §20.9). */
export async function markCount(core: FakeCoreHandle, name: string): Promise<number> {
  return (await marks(core)).filter((m) => m === name).length;
}
/** Waits until `graph-ready` was marked more than `before` times; returns the count. */
export async function graphReadyAfter(core: FakeCoreHandle, before: number, ms = 5000): Promise<number> {
  return eventually(() => markCount(core, 'graph-ready'), (n) => n > before, ms);
}
/** A preview popover (`dialog` named `Preview: …`) whose own `data-preview-path` is `path` (v1-previews §3.3). */
export const previewOf = (page: Page, path: string) => page.locator(`[role="dialog"][data-preview-path="${attrEsc(path)}"]`);
/** Every preview popover in the window. */
export const previewDialogs = (page: Page) => page.getByRole('dialog', { name: /^⟦?Preview: / });
/** The old full-view `complementary` `Preview` column (R109; gone with slice GP, D-2915). */
export const previewColumn = (page: Page) => page.getByRole('complementary', { name: /^⟦?Preview⟧?$/ });

/** Třicítka (graph.md part five "Fixtures"; v1-graph §20.9): the centre and its 29 pages of exactly 22 characters. */
export const TRICITKA = {
  centre: 'Pages/Třicítka/Třicítka.md',
  page: (n: number) => `Pages/Třicítka/Body porady o plánu ${String(n).padStart(2, '0')}.md`,
  title: (n: number) => `Body porady o plánu ${String(n).padStart(2, '0')}`,
} as const;
/** Writes Třicítka into a vault's files (runtime only, never committed). */
export function writeTricitka(files: Record<string, string>) {
  const id = (n: number) => `01JBGP00000000000000T000${String(n).padStart(2, '0')}`;
  const links = Array.from({ length: 29 }, (_, i) => `[[${TRICITKA.title(i + 1)}]]`).join(' ');
  files[nfc(TRICITKA.centre)] = `---\nid: ${id(0)}\ntype: page\ntitle: Třicítka\ncreated: 2026-10-20T09:00:00+02:00\nmodified: 2026-10-20T09:00:00+02:00\n---\nBody porady: ${links}\n`;
  for (let n = 1; n <= 29; n++) {
    files[nfc(TRICITKA.page(n))] = `---\nid: ${id(n)}\ntype: page\ntitle: ${TRICITKA.title(n)}\ncreated: 2026-10-20T09:00:00+02:00\nmodified: 2026-10-20T09:00:00+02:00\n---\nBod ${n} porady.\n`;
  }
}

// ------------------------------------------------------------------------------------------------ slice GL
// Slice GL (docs/acceptance/graph.md part six R257…R259; docs/contracts/v1-graph.md §21.6, §21.7): the overlay
// graph-hubs and the runtime sets Souhvězdí and Přístav in the fake core's files, the app's own `buildModel` and
// `layoutWithInfo` run in the page (the module is in the built bundle's EXPOSED list, so labels are measured with the
// real font), and AC-70's least-squares ring fit. No AC assertions here except `must`-based lookups (TS-I1).

/** Adds the overlay graph-hubs (without its README and `expected/`) to a vault's files. */
export function withHubs(files: Record<string, string>) { Object.assign(files, hubsFiles()); }
/** Writes Souhvězdí (graph-hubs README; runtime only, never committed). */
export function writeSouhvezdi(files: Record<string, string>) { Object.assign(files, souhvezdiFiles()); }
/** Writes Přístav (graph-hubs README, D-2961; runtime only, never committed). */
export function writePristav(files: Record<string, string>) { Object.assign(files, pristavFiles()); }

/** Part six's short names (graph-hubs README). */
export const GL = {
  domacnost: 'Pages/Domácnost/Domácnost.md', tri: 'Pages/Tři sousedé/Tři sousedé.md', sklep: 'Pages/Tři sousedé/Sklep.md',
  pud: 'Pages/Tři sousedé/Půda.md', balkon: 'Pages/Tři sousedé/Balkon.md', souhvezdi: 'Pages/Souhvězdí/Souhvězdí.md', pristav: 'Pages/Přístav/Přístav.md',
  kotva: 'Pages/Přístav/Kotva.md', majak: 'Pages/Přístav/Maják.md', d: (name: string) => `Pages/Domácnost/${name}.md`,
  hubs: ['Zahrada', 'Dílna', 'Knihovna', 'Kuchyně', 'Garáž'], leaves: { Zahrada: 8, Dílna: 7, Knihovna: 9, Kuchyně: 6, Garáž: 6 } as Record<string, number>,
  paprsek01: 'Pages/Hub/Paprsek 01.md', uzel01a: 'Pages/Hub/Uzel 01-a.md',
} as const;

export type LaidOut = {
  /** Positions by page key (an NFC path, or `tag:<key>`), in the drawn nodes' frame: the canvas's centre at (0, 0). */
  positions: Record<string, { x: number; y: number }>;
  info: {
    fill: string; hubMode: boolean; heavy: string[];
    ring: null | { r: number; capX: number; capY: number; rx: number; ry: number; slots: string[] };
    hubRing: null | { radius: number; slots: string[] };
  } | null;
  error: string | null;
};
/** The last `graph_neighbourhood` answer the fake core gave (the result the canvas drew). */
export async function lastGraphResult(core: FakeCoreHandle): Promise<unknown> {
  const c = [...(await core.calls())].reverse().find((x) => x.cmd === 'graph_neighbourhood' && x.ok);
  assert.ok(c && (c.result as any)?.nodes, 'the fake core answered graph_neighbourhood');
  return c!.result;
}
/** Runs the app's `buildModel(result, { sizeByLinks, scale })` and `layoutWithInfo(model, size, undefined, opts)` in the
 *  page (the view's options: the panel `{ distance: 72, charge: -150, scale: 'panel' }`, the full view and the phone
 *  none), and maps the model's keys to page keys. A missing export or a thrown error comes back in `error`. */
export async function layoutInPage(page: Page, result: unknown, size: { width: number; height: number }, view: 'full' | 'panel', o: { sizeByLinks?: boolean; extra?: Record<string, unknown> } = {}): Promise<LaidOut> {
  return page.evaluate(async ({ result, size, view, sizeByLinks, extra }) => {
    try {
      const gm = await import('/src/graph/graphModel.ts' as string);
      const lay = await import('/src/graph/layout.ts' as string);
      if (typeof lay.layoutWithInfo !== 'function') return { positions: {}, info: null, error: 'layout.ts has no layoutWithInfo' };
      const vm = gm.buildModel(result, { sizeByLinks, scale: view });
      const opts = { ...(view === 'panel' ? { distance: 72, charge: -150, scale: 'panel' } : {}), ...extra };
      const out = lay.layoutWithInfo(vm, size, undefined, opts);
      const keyOf = new Map<string, string>(vm.nodes.map((n: any) => [n.key, (n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path).normalize('NFC')]));
      const k = (x: string) => keyOf.get(x) ?? x;
      const positions: Record<string, { x: number; y: number }> = {};
      for (const [key, p] of out.positions as Map<string, { x: number; y: number }>) positions[k(key)] = { x: p.x - size.width / 2, y: p.y - size.height / 2 };
      const i = out.info ?? null;
      const info = i && {
        fill: i.fill, hubMode: i.hubMode, heavy: (i.heavy ?? []).map(k),
        ring: i.ring ? { ...i.ring, slots: i.ring.slots.map(k) } : null, hubRing: i.hubRing ? { ...i.hubRing, slots: i.hubRing.slots.map(k) } : null,
      };
      return { positions, info, error: null };
    } catch (e) {
      return { positions: {}, info: null, error: String((e as Error)?.message ?? e) };
    }
  }, { result, size, view, sizeByLinks: o.sizeByLinks ?? true, extra: o.extra ?? {} });
}
/** AC-70's least-squares radii for `slots` (θk = −90° + k·360°/n) around `centre`, and the worst distance (px). */
export function ringFit(positions: Record<string, { x: number; y: number }>, centre: string, slots: string[]): { rx: number; ry: number; worst: number } {
  const c = positions[nfc(centre)] ?? { x: NaN, y: NaN };
  const n = slots.length;
  const th = slots.map((_, k) => ((-90 + (k * 360) / n) * Math.PI) / 180);
  const sc = th.reduce((a, t) => a + Math.cos(t) ** 2, 0), ss = th.reduce((a, t) => a + Math.sin(t) ** 2, 0);
  const pts = slots.map((k) => positions[nfc(k)] ?? { x: NaN, y: NaN });
  const rx = sc > 1e-9 ? pts.reduce((a, p, i) => a + (p.x - c.x) * Math.cos(th[i]), 0) / sc : NaN;
  const ry = ss > 1e-9 ? pts.reduce((a, p, i) => a + (p.y - c.y) * Math.sin(th[i]), 0) / ss : NaN;
  const worst = Math.max(...pts.map((p, i) => Math.hypot(p.x - c.x - (Number.isNaN(rx) ? 0 : rx) * Math.cos(th[i]), p.y - c.y - (Number.isNaN(ry) ? 0 : ry) * Math.sin(th[i]))));
  return { rx, ry, worst };
}
/** The canvas `svg`'s GL attributes (§21.6): `data-layout-fill` and `data-hub-mode`, null when missing. */
export async function layoutReport(page: Page, at?: Scope): Promise<{ fill: string | null; hubMode: string | null }> {
  if (!(await seen(canvasSvg(page, at), 1500))) return { fill: null, hubMode: null };
  const s = canvasSvg(page, at).first();
  return { fill: await s.getAttribute('data-layout-fill').catch(() => null), hubMode: await s.getAttribute('data-hub-mode').catch(() => null) };
}

// ------------------------------------------------------------------------------------------------ slice GL tags as nodes
// docs/acceptance/graph.md part six "Tags as nodes" (R260); docs/contracts/v1-graph.md §21.12.9: the runtime note
// Dlouhý štítek and the Tag type edits in the fake core's files, and lookups of a tag node's mark and label. No AC
// assertions here except `must`-based lookups (TS-I1).

export { DLOUHY_STITEK, LONG_TAG, setTagType } from '../test/graph-data';
/** Writes Dlouhý štítek into the fake core's files before the route opens (`nfd`: the `tags:` value in NFD bytes). */
export function writeDlouhyStitek(files: Record<string, string>, o: { nfd?: boolean } = {}) { Object.assign(files, dlouhyStitekFiles(o)); }

export type TagMark = {
  shape: string | null; step: string | null; mode: string | null; depth: number | null; path: string | null; type: string | null; name: string;
  /** The mark's box in layout units (`getBBox()`), its screen box and the canvas's scale. */
  w: number; h: number; screen: ScreenBox | null; scale: number;
  /** The tile's `rect` or the dot's `circle`: computed fill, stroke and stroke width. */
  element: string | null; fill: string | null; stroke: string | null; strokeWidth: number | null;
  /** Every `[data-icon]` inside the mark: its name, its size in layout units and its computed colour. */
  icons: { name: string; w: number; colour: string }[];
  centreRing: boolean; pill: boolean;
};
/** A tag node's `[data-node-mark]` (R260 DOM), or null when no node has `data-tag-key="<key>"`. */
export async function tagMark(page: Page, key: string, at?: Scope): Promise<TagMark | null> {
  if (!(await seen(tagNode(page, key, at), 500))) return null;
  return tagNode(page, key, at).first().evaluate((g) => {
    const mark = g.querySelector('[data-node-mark]') as SVGGraphicsElement | null;
    const bb = mark ? mark.getBBox() : null;
    const r = mark ? mark.getBoundingClientRect() : null;
    const scale = bb && bb.width > 0 && r ? r.width / bb.width : 1;
    const shape = (mark?.matches('rect, circle') ? mark : mark?.querySelector('rect, circle')) as SVGGraphicsElement | null;
    const s = shape ? getComputedStyle(shape) : null;
    const icons = mark ? ([...mark.querySelectorAll('[data-icon]')] as SVGGraphicsElement[]).map((i) => {
      // D-2999 (BP-3): WebKit gives a nested svg the bounds of its strokes, so the icon's size is its `width` attribute.
      const ir = i.getBoundingClientRect();
      const cs = getComputedStyle(i);
      const colour = cs.stroke && cs.stroke !== 'none' ? cs.stroke : cs.color;
      return { name: i.getAttribute('data-icon') ?? '', w: i.hasAttribute('width') ? Number(i.getAttribute('width')) : Math.round((ir.width / scale) * 100) / 100, colour };
    }) : [];
    return {
      shape: g.getAttribute('data-shape'), step: g.getAttribute('data-size-step'), mode: g.getAttribute('data-mode'),
      depth: g.hasAttribute('data-depth') ? Number(g.getAttribute('data-depth')) : null, path: g.getAttribute('data-path'), type: g.getAttribute('data-type'),
      name: (g.getAttribute('aria-label') ?? '').normalize('NFC'),
      w: bb ? Math.round(bb.width * 100) / 100 : -1, h: bb ? Math.round(bb.height * 100) / 100 : -1,
      screen: r ? { l: r.left, t: r.top, r: r.right, b: r.bottom } : null, scale,
      element: shape ? shape.tagName.toLowerCase() : null, fill: s ? s.fill : null, stroke: s ? s.stroke : null, strokeWidth: s ? parseFloat(s.strokeWidth) : null,
      icons, centreRing: !!g.querySelector('[data-centre-ring]'),
      pill: g.getAttribute('data-shape') === 'pill' || !!g.querySelector('.graph-pill, .graph-pill-text'),
    };
  }).catch(() => null);
}
/** A tag node's `[data-graph-label]` (shown, rank, text, computed style, the icon in it), or null. */
export async function tagLabel(page: Page, key: string, at?: Scope): Promise<(LabelInfo & { iconColour: string | null }) | null> {
  const l = await labelOf(page, `tag:${nfc(key)}`, at);
  if (!l) return null;
  const iconColour = await tagNode(page, key, at).first().evaluate((g) => {
    const i = g.querySelector('[data-graph-label] [data-icon]') as Element | null;
    if (!i) return null;
    const cs = getComputedStyle(i);
    return cs.stroke && cs.stroke !== 'none' ? cs.stroke : cs.color;
  }).catch(() => null);
  return { ...l, iconColour };
}
/** Whether any canvas element in the area is a pill (`.graph-pill`, `.graph-pill-text`, `data-shape="pill"`). */
export async function pillsIn(page: Page, at?: Scope): Promise<number> {
  return within(page, at).locator('.graph-pill, .graph-pill-text, [data-shape="pill"]').count().catch(() => -1);
}

// ------------------------------------------------------------------------------------------------ GL tags: the legend
// Slice GL, tags as nodes (docs/contracts/v1-graph.md §21.12.6; D-2989, D-2993): every Types row draws one
// `span.graph-swatch[data-swatch="type"]` holding the type's `[data-icon]`; no `data-swatch="pill"`.

export type LegendSwatch = { swatch: string | null; icon: string | null; bg: string; color: string; border: string };
/** The Types group's swatches in row order, and how many `[data-swatch="pill"]` / `.pill` elements it holds. */
export async function legendSwatches(group: Locator): Promise<{ swatches: LegendSwatch[]; pills: number }> {
  return group.evaluate((g) => ({
    swatches: ([...g.querySelectorAll('[data-swatch]')] as HTMLElement[]).map((e) => {
      const s = getComputedStyle(e);
      return { swatch: e.getAttribute('data-swatch'), icon: e.querySelector('[data-icon]')?.getAttribute('data-icon') ?? e.getAttribute('data-icon'), bg: s.backgroundColor, color: s.color, border: s.borderTopColor };
    }),
    pills: g.querySelectorAll('[data-swatch="pill"], .pill, .graph-swatch.pill').length,
  })).catch(() => ({ swatches: [], pills: -1 }));
}
/** The problems of the Tags row's swatch (row 11 of the D-977 order): a type swatch with `hash` on D-2986's neutral
 *  colours (`background` `--hover`, `color` and `border-color` `--muted`), and no pill swatch anywhere. */
export async function tagSwatchProblems(page: Page, group: Locator, icon = 'hash'): Promise<string[]> {
  const { swatches, pills } = await legendSwatches(group);
  const bad: string[] = [];
  if (pills !== 0) bad.push(`no data-swatch="pill" or .pill in the Types group (${pills})`);
  if (swatches.length !== READMEROWS.length || swatches.some((s) => s.swatch !== 'type')) bad.push(`one data-swatch="type" per row (${JSON.stringify(swatches.map((s) => s.swatch))})`);
  const t = swatches[READMEROWS.indexOf('Tags')];
  const want = { icon, bg: await tokenColour(page, 'hover'), color: await tokenColour(page, 'muted'), border: await tokenColour(page, 'muted') };
  const got = t && { icon: t.icon, bg: t.bg, color: t.color, border: t.border };
  if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`the Tags row: ${JSON.stringify(want)} (got ${JSON.stringify(got)})`);
  return bad;
}
