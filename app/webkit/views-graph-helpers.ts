// Helpers for the slice GR-2 WebKit tests (L5): the Graph display on type-page views (docs/contracts/v1-views.md part
// six §56…§59; docs/acceptance/views.md part seven). The base views vault with the overlay
// tests/fixtures/vaults/views-graph/ (its README and the Svazky generator left out), the generator's files
// (`make-svazky.mjs`), the expected bytes tests/fixtures/queries-files/expected/views-graph/, locators of §58.1 and the
// probes `window.__TEGG_TEST__.viewGraph()` and the fake core's `graphAmongCalls()` (§59.1). No AC assertions here except
// `must`, `click` and `expectedGraph`, which turn a missing element, hook or file into an AssertionError (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { type FakeVault } from '../ui/test/fake-core';
import { svazkyFiles } from '../../tests/fixtures/vaults/views-graph/make-svazky.mjs';
import { REPO, callsOf, eventually, main, nfc, viewsVault, type FakeCoreHandle } from './views-helpers';

export * from './views-display-helpers';
export { svazkyFiles };

const OVERLAY = resolve(REPO, 'tests/fixtures/vaults/views-graph');
const EXPECTED = resolve(REPO, 'tests/fixtures/queries-files/expected/views-graph');
const SKIP = new Set(['README.md', 'make-svazky.mjs', 'make-svazky.d.mts']);
export const GRAF = 'Pages/Graf v poznámce.md';
export const GRAF_ID = '01JB5V00000000000000000043';
export const PROP = 'Propojené knihy';
export const SVAZKY = 'Svazky';
export const VYB = 'Výborné knihy';
export const ROZ = 'Rozečtené';
export const ATLAS = 'Books/Atlas mlhy.md';
export const MLHY = 'Books/Mlhy nad Vltavou.md';
/** R250: the 19 books of the overlay, in title order. */
export const BOOKS19 = ['Atlas mlhy', 'Cizí přístavy', 'Čarovná mapa', 'Čtvrtá zima', 'Dům u řeky', 'Kniha o čaji', 'Kniha o horách', 'Mapa bez severu', 'Mlhy nad Vltavou',
  'Noční vlak', 'Ostrov bez jména', 'Písně z dálky', 'Sto zimních dní', 'Světla přístavu', 'Šest cest k moři', 'Tiché město', 'Účetní ze Žižkova', 'Zahrada v dešti', 'Zápisník z Tater'];
export const bp = (title: string) => `Books/${nfc(title)}.md`;
/** R250's 6 edges among all 19 books (sorted pairs of paths). */
export const EDGES6: [string, string][] = ([
  ['Atlas mlhy', 'Mapa bez severu'], ['Atlas mlhy', 'Noční vlak'], ['Atlas mlhy', 'Čarovná mapa'], ['Atlas mlhy', 'Cizí přístavy'], ['Atlas mlhy', 'Mlhy nad Vltavou'], ['Dům u řeky', 'Mlhy nad Vltavou'],
] as [string, string][]).map(([a, b]) => [bp(a), bp(b)].sort() as [string, string]).sort((x, y) => (x.join('|') < y.join('|') ? -1 : 1));
export const HINT = { click: 'click to preview, double-click to open', hover: 'hover to preview, click to open', off: 'click to open' };

/** `tests/fixtures/queries-files/expected/views-graph/<rel>`; a missing file is an assertion failure (TS-I1). */
export function expectedGraph(rel: string): string {
  const p = join(EXPECTED, rel);
  assert.ok(existsSync(p), `expected bytes tests/fixtures/queries-files/expected/views-graph/${rel} exist`);
  return readFileSync(p, 'utf8');
}
export const graphFile = (rel: string) => readFileSync(join(OVERLAY, rel), 'utf8');

/** The base views vault, then the overlay views-graph/ (README and generator excluded), the Svazky generator's `svazky`
 *  books when > 0, then `edit`. */
export function graphViewsVault(o: { svazky?: number; edit?: (files: Record<string, string>) => void } = {}): FakeVault {
  return viewsVault((files) => {
    const walk = (d: string) => {
      for (const name of readdirSync(d)) {
        const p = join(d, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        const rel = relative(OVERLAY, p).normalize('NFC');
        if (SKIP.has(rel)) continue;
        files[rel] = readFileSync(p, 'utf8');
      }
    };
    walk(OVERLAY);
    if (o.svazky) Object.assign(files, svazkyFiles(o.svazky));
    o.edit?.(files);
  });
}

// ------------------------------------------------------------------------------------------------ §58.1 locators

export const viewCanvas = (scope: Locator) => scope.locator('svg[role="group"][data-view-graph]');
export const graphFooter = (scope: Locator) => scope.locator('[role="status"][data-graph-footer]');
export const graphBanner = (scope: Locator) => scope.locator('[role="status"][data-graph-banner]');
export const showAllBtn = (scope: Locator) => graphBanner(scope).locator('button[data-command="graph.showAll"]');
export const graphNodes = (scope: Locator) => viewCanvas(scope).locator('[data-graph-node]');
export const graphNode = (scope: Locator, path: string) => viewCanvas(scope).locator(`[data-graph-node][data-path="${nfc(path).replace(/"/g, '\\"')}"]`);
export const zoomBtn = (scope: Locator, name: 'Zoom in' | 'Zoom out' | 'Fit to screen') => scope.getByRole('button', { name: new RegExp(`^⟦?${name}⟧?$`) });
export const popover = (page: Page) => page.locator('[data-preview-path]');

// ------------------------------------------------------------------------------------------------ probes

export type ViewGraphProbe = { usageKey: string; nodes: string[]; edges: [string, string][]; unlinked: string[]; mode: 'tile' | 'dot'; truncated: boolean; total: number; showAll: boolean; zoom: number };
/** `window.__TEGG_TEST__.viewGraph()` (§59.1); an assertion failure when the hook is missing. */
export async function viewGraph(page: Page): Promise<ViewGraphProbe[]> {
  const r = await page.evaluate(() => { const t = (window as any).__TEGG_TEST__; return typeof t?.viewGraph === 'function' ? t.viewGraph() : null; });
  assert.ok(Array.isArray(r), 'window.__TEGG_TEST__.viewGraph() exists (v1-views §59.1)');
  return (r as ViewGraphProbe[]).map((g) => ({ ...g, nodes: g.nodes.map(nfc), unlinked: g.unlinked.map(nfc), edges: g.edges.map(([a, b]) => [nfc(a), nfc(b)].sort() as [string, string]).sort((x, y) => (x.join('|') < y.join('|') ? -1 : 1)) }));
}
/** The one mounted Graph display's probe when `ok` holds (or the last seen). */
export async function graphWhen(page: Page, ok: (g: ViewGraphProbe | null) => boolean, ms = 3000): Promise<ViewGraphProbe | null> {
  return eventually(async () => (await viewGraph(page).catch(() => [] as ViewGraphProbe[]))[0] ?? null, ok, ms);
}
/** The fake core's `graph_among` requests in call order (§59.1 `graphAmongCalls()`); an assertion failure when missing. */
export async function amongCalls(core: FakeCoreHandle): Promise<{ paths: string[]; cap: number }[]> {
  const h = core as unknown as { graphAmongCalls?: () => Promise<{ paths: string[]; cap: number }[]> };
  if (typeof h.graphAmongCalls === 'function') return (await h.graphAmongCalls()).map((r) => ({ ...r, paths: (r.paths ?? []).map(nfc) }));
  const c = await callsOf(core, 'graph_among');
  return c.map((x) => { const a = ((x.args as any)?.req ?? x.args ?? {}) as { paths?: string[]; cap?: number }; return { paths: (a.paths ?? []).map(nfc), cap: a.cap ?? 0 }; });
}
/** The canvas's drawn node paths and edge pairs from the DOM. */
export async function drawnGraph(scope: Locator): Promise<{ nodes: string[]; edges: string[]; unlinked: string[] }> {
  return viewCanvas(scope).evaluate((svg) => {
    const n = ([...svg.querySelectorAll('[data-graph-node]')] as Element[]);
    const e = ([...svg.querySelectorAll('[data-graph-edge]')] as Element[]);
    return {
      nodes: n.map((x) => (x.getAttribute('data-path') ?? '').normalize('NFC')).sort(),
      edges: e.map((x) => [(x.getAttribute('data-a') ?? '').normalize('NFC'), (x.getAttribute('data-b') ?? '').normalize('NFC')].sort().join('|')).sort(),
      unlinked: n.filter((x) => x.hasAttribute('data-unlinked')).map((x) => (x.getAttribute('data-path') ?? '').normalize('NFC')).sort(),
    };
  }).catch(() => ({ nodes: [], edges: [], unlinked: [] }));
}
export const pairText = (pairs: [string, string][]) => pairs.map(([a, b]) => [a, b].sort().join('|')).sort();
/** The main area's view panel (tab or `All <plural>`). */
export const viewPanel = (page: Page) => main(page).locator('div[role="tabpanel"]');
