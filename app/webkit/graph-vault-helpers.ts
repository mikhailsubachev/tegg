// Slice VG (docs/acceptance/graph-vault.md R271…R275; docs/contracts/v1-graph.md §24): probes of the vault graph on the
// Mac (route `graph`) for the L5 tests. Built on graph-helpers.ts; the vault graph's own locators (its canvas is the
// `group` `Graph of the vault: …`, its page `[data-graph-page][data-graph-scope="vault"]`), the fake core's
// `graph_vault` calls and answers, and the app's own `buildModel` + `layoutOnArea` run in the page (EXPOSED modules).
// No AC assertions here except `must`-based lookups (TS-I1).
import type { Locator, Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { sidebar } from './helpers';
import { P, VAULT_PATH, callsOf, eventually, graphVault, main, must, nfc, seen, startGraph, ui, type FakeCoreHandle, type StartGraph } from './graph-helpers';

export const VAULT_NAME = 'Graf';
/** The 25 nodes' keys of the fixture (README; graph-vault.md AC-1). */
export const ALL25 = [
  P.plan, P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, P.recept, P.faktury, P.vylet, P.jana, P.vydaje, P.petr, P.smlouva, P.bez, P.chybna,
  P.beta, P.nakup, P.osamela, 'tag:účty', 'tag:nápad', 'tag:finance', 'tag:cestování', 'tag:archiv', 'tag:zdraví',
].map(nfc).sort();
export const TAGS6 = ['tag:účty', 'tag:nápad', 'tag:finance', 'tag:cestování', 'tag:archiv', 'tag:zdraví'];
/** Every type key of the fixture's D-977 list (graph-vault.md AC-8). */
export const TYPE_KEYS = ['page', 'task', 'quick-note', 'daily-note', 'cesta', 'osoba', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'];
/** AC-8 (1)'s rows. */
export const TYPE_ROWS = ['Pages 8', 'Tasks 1', 'Quick Notes 1', 'Daily Notes 1', 'Cesty 0', 'Osoby 2', 'Projekty 2', 'Schůzky 1', 'Images 1', 'PDFs 1', 'Tags 6', 'recept 1'];

/** The vault graph's page (§24.4). */
export const vaultPage = (page: Page) => page.locator('[data-graph-page][data-graph-scope="vault"]');
/** The vault graph's canvas: the `group` `Graph of the vault: <n> objects` (R272, FR-UX-08 AC-45). */
export const vaultCanvas = (page: Page) => main(page).getByRole('group', { name: /^⟦?Graph of the vault: / });
export const vaultHeading = (page: Page) => main(page).getByRole('heading', { level: 1 }).filter({ hasText: /Graph of the vault/ });
export async function vaultHeadingText(page: Page, ms = 3000): Promise<string> {
  const h = await must(vaultHeading(page), 'the vault graph\'s h1', ms);
  return nfc((await h.first().innerText()).replace(/\s+/g, ' ').replace(/\s*·\s*/g, ' · ').trim());
}
/** The sidebar's `Graph` entry (§24.5). */
export const graphEntry = (page: Page) => sidebar(page).locator('a.entry[data-command="graph.vault"]');
/** The states of AP-2714 and the loading / error states (R272). */
export const emptyState = (page: Page) => main(page).getByText('There are no objects in this vault yet.', { exact: true });
export const allHiddenState = (page: Page) => main(page).getByText(/^All [\d,  ]+ objects are hidden by the type filter\.$/);
export const showAllTypes = (page: Page) => main(page).getByRole('button', { name: 'Show all types', exact: true });
export const errorAlert = (page: Page) => main(page).getByRole('alert').filter({ hasText: 'Couldn\'t draw the graph. Try again.' });
export const localGraphBtn = (page: Page) => page.getByRole('dialog', { name: /^⟦?Preview: / }).getByRole('button', { name: 'Local graph', exact: true });
export const previewOpenBtn = (page: Page) => page.getByRole('dialog', { name: /^⟦?Preview: / }).getByRole('button', { name: /^Open\b/ });

export type VaultStart = StartGraph & { hub?: boolean; edit?: (files: Record<string, string>) => void; vaultState?: Record<string, unknown>; fullState?: Record<string, unknown> };
/** Starts the main window on the graph vault; with `graph: true` the route is `graph` (bare, §24.3). The stored
 *  `graph.vault` / `graph.full` go into ui-state when given. */
export async function startVault(page: Page, o: VaultStart & { onGraph?: boolean } = {}): Promise<FakeCoreHandle> {
  const extra: Record<string, unknown> = {};
  if (o.previewMode || o.hoverDelay) extra.preview = { ...(o.previewMode ? { mode: o.previewMode } : {}), ...(o.hoverDelay ? { hoverDelay: o.hoverDelay } : {}) };
  if (o.vaultState || o.fullState) extra.vaults = { [nfc(VAULT_PATH)]: { graph: { ...(o.vaultState ? { vault: o.vaultState } : {}), ...(o.fullState ? { full: o.fullState } : {}) } } };
  return startGraph(page, {
    ...o,
    route: o.onGraph ? 'graph' : o.route,
    vault: o.vault ?? graphVault({ hub: o.hub, edit: o.edit }),
    uiState: o.uiState ?? ui({ theme: o.theme, extra }),
  });
}
/** Starts on `graph` and waits for the vault graph's h1 or one of its states. */
export async function openVault(page: Page, o: VaultStart = {}): Promise<FakeCoreHandle> {
  const core = await startVault(page, { ...o, onGraph: true });
  await must(vaultHeading(page).or(emptyState(page)).or(allHiddenState(page)), 'the vault graph (R272 heading or an AP-2714 state)', 10_000);
  return core;
}
/** The `graph_vault` requests (`args.req`) since call index `from`. */
export async function vaultReqs(core: FakeCoreHandle, from = 0): Promise<Record<string, unknown>[]> {
  return (await core.calls()).slice(from).filter((c) => c.cmd === 'graph_vault').map((c) => ((c.args as any)?.req ?? c.args) as Record<string, unknown>);
}
export const callIndex = async (core: FakeCoreHandle) => (await core.calls()).length;
/** The last `graph_vault` answer the fake core gave. */
export async function lastVaultResult(core: FakeCoreHandle): Promise<unknown> {
  const c = [...(await callsOf(core, 'graph_vault'))].reverse().find((x) => x.ok);
  assert.ok(c && (c.result as any)?.nodes, 'the fake core answered graph_vault');
  return c!.result;
}
/** The app's `layoutOnArea(buildModel(result, { sizeByLinks, scale: 'full' }), size, undefined, { scale: 'full' })` in
 *  the page (§24.4), mapped to page keys, the canvas's centre at (0, 0) as `layoutPoints`. */
export async function vaultLayoutInPage(page: Page, result: unknown, size: { width: number; height: number }, sizeByLinks = true): Promise<{ positions: Record<string, { x: number; y: number }>; error: string | null }> {
  return page.evaluate(async ({ result, size, sizeByLinks }) => {
    try {
      const gm = await import('/src/graph/graphModel.ts' as string);
      const lay = await import('/src/graph/layout.ts' as string);
      const vm = gm.buildModel(result, { sizeByLinks, scale: 'full' });
      const out = lay.layoutOnArea(vm, size, undefined, { scale: 'full' });
      const positions: Record<string, { x: number; y: number }> = {};
      for (const n of vm.nodes as any[]) {
        const p = (out.positions as Map<string, { x: number; y: number }>).get(n.key);
        if (p) positions[(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path).normalize('NFC')] = { x: p.x - size.width / 2, y: p.y - size.height / 2 };
      }
      return { positions, error: null };
    } catch (e) {
      return { positions: {}, error: String((e as Error)?.message ?? e) };
    }
  }, { result, size, sizeByLinks });
}
/** The stored `graph.<which>` of the graph vault in the fake's ui-state. */
export async function storedGraph(core: FakeCoreHandle, which: 'vault' | 'full' | 'panel'): Promise<unknown> {
  const s = (await core.uiState()) as any;
  return s?.vaults?.[nfc(VAULT_PATH)]?.graph?.[which] ?? null;
}
/** The ui_state_set calls' `graph` of the graph vault since `from`. */
export async function uiGraphWrites(core: FakeCoreHandle, from = 0): Promise<any[]> {
  return (await core.calls()).slice(from).filter((c) => c.cmd === 'ui_state_set').map((c) => ((c.args as any)?.state ?? (c.args as any)?.ui ?? c.args)?.vaults?.[nfc(VAULT_PATH)]?.graph ?? null);
}
/** The labels of the sidebar's entries, in order (first line of each). */
export async function sidebarLabels(page: Page): Promise<string[]> {
  return sidebar(page).locator('a.entry').evaluateAll((es) => es.map((e) => ((e as HTMLElement).innerText ?? '').split('\n')[0].replace(/\s+\d[\d,  ]*$/, '').trim()));
}
/** The keys of the drawn nodes in document order. */
export async function docOrder(page: Page, at?: Locator): Promise<string[]> {
  return (at ?? main(page)).evaluate((m) => ([...m.querySelectorAll('[data-graph-node]')] as Element[]).map((g) => (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'))).catch(() => []);
}
/** Clicks an empty spot of the vault canvas: a point of the canvas farther than 40 px from every mark. */
export async function clickEmptyVault(page: Page) {
  const c = await must(vaultCanvas(page), 'the vault canvas');
  const r = await c.boundingBox();
  assert.ok(r, 'the canvas has a box');
  const marks = await main(page).evaluate(() => ([...document.querySelectorAll('[data-graph-node] [data-node-mark]')] as Element[]).map((e) => { const b = e.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; }));
  for (let y = r!.y + 20; y < r!.y + r!.height - 20; y += 20) {
    for (let x = r!.x + 20; x < r!.x + r!.width - 20; x += 20) {
      if (marks.every((m) => Math.hypot(m.x - x, m.y - y) > 40)) { await page.mouse.click(x, y); return; }
    }
  }
  assert.fail('an empty point of the vault canvas');
}
export async function waitFor<T>(f: () => Promise<T>, ok: (v: T) => boolean, ms = 2000): Promise<T> { return eventually(f, ok, ms); }
export { seen };
