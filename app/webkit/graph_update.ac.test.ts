// FR-GRP-01 AC-106, L5 (WebKit, fake core): a graph stays on screen while it updates (docs/acceptance/graph-clusters.md;
// D-3594), in the Mac's full view, side panel and vault graph. The phone's pages are in phone_graph_update.ac.test.ts, the
// recorder and the AC's points in graph-update-helpers.ts. Contract docs/contracts/v1-graph.md §6, §15.7.
// Written from the AC and the contract only (D-61).
//
// Readings: `small` graphs have 10 nodes (tiles, at most 14), `large` ones 21 (dots); the vault graph has the fixture's 25.
// The vault graph has no depth: its point (4) hides the type Tags, as AC-24 names depth and filter alike.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, atDepth, depthBtn, must, nfc, openFilters, openGraph, positions, previewOf, typeBox, waitDrawn, type Scope } from './graph-helpers';
import { graphPanel, moreBtn, openPanel } from './graph-panel-helpers';
import { ALL25, openVault } from './graph-vault-helpers';
import {
  newNoteStays, notReadyStays, onlyAt, otherWhileUpdating, pressSelects, read, updateBeforeLoading, updateWhileLoading,
  type Other, type Shot, type UpdateView,
} from './graph-update-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });
test.describe.configure({ timeout: 120_000 });

type View = UpdateView & { at?: Scope; other: Other };
const base = { previewMode: 'click', realTime: true } as const;

async function local(page: Page, view: 'full' | 'panel', depth: 1 | 2): Promise<View> {
  const next = (depth + 1) as 2 | 3, old = atDepth(depth), panel = view === 'panel';
  const core = panel ? await openPanel(page, P.plan, { ...base, panel: { depth }, width: 288 }) : await openGraph(page, P.plan, { ...base, graph: { depth } });
  const at = panel ? graphPanel(page) : undefined;
  assert.deepEqual(await waitDrawn(page, old.length, 15_000, at), old, `setup: ${view}, depth ${depth}`);
  const control = () => (panel ? moreBtn(page) : depthBtn(page, next));
  return { page, core, cmd: 'graph_neighbourhood', old, at, other: { control, next: atDepth(next), drawn: (s: Shot) => s.keys.includes(onlyAt(next)[0]) } };
}
async function vault(page: Page): Promise<View> {
  const core = await openVault(page, base);
  assert.deepEqual(await waitDrawn(page, 25, 15_000), ALL25, 'setup: the vault graph');
  const isTag = (k: string) => k.startsWith('tag:');
  return {
    page, core, cmd: 'graph_vault', old: ALL25,
    other: { control: () => typeBox(page, 'Tags'), next: ALL25.filter((k) => !isTag(k)), drawn: (s) => s.keys.length > 0 && !s.keys.some(isTag) },
  };
}
const VIEWS = {
  full_small: (p: Page) => local(p, 'full', 1), full_large: (p: Page) => local(p, 'full', 2),
  panel_small: (p: Page) => local(p, 'panel', 1), panel_large: (p: Page) => local(p, 'panel', 2),
  vault,
} as const;

for (const [name, open] of Object.entries(VIEWS)) {
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_new_note`, async ({ page }) => {
    await newNoteStays(await open(page));
  });

  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_click`, async ({ page }) => {
    const v = await open(page), k = nfc(P.rozpocet);
    const c = (await positions(page, v.at))[k];
    assert.ok(c, 'setup: Rozpočet is drawn');
    const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-graph-node]')?.getAttribute('data-path')?.normalize('NFC') ?? null, c);
    assert.equal(hit, k, 'setup: a click there hits Rozpočet at rest');
    await pressSelects(v, k, () => page.mouse.click(c.x, c.y), () => must(previewOf(page, k), '(2) and previews it, as at rest (preview mode click)'));
  });

  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_not_ready`, async ({ page }) => {
    await notReadyStays(await open(page));
  });
}

// (4) in each view once: a small graph in the full view, a large one in the panel. These tests passed before D-3594 was built:
// they keep the loading state of a graph that isn't the one asked for.
for (const name of ['full_small', 'panel_large', 'vault'] as const) {
  const openFor = async (page: Page) => {
    const v = await VIEWS[name](page);
    // The type's checkbox is behind `Filters`: open them first, so that the choice is one click.
    if (name === 'vault') await openFilters(page);
    return v;
  };
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_other_request_during_update`, async ({ page }) => {
    const v = await openFor(page);
    await otherWhileUpdating(v, v.other);
    // The recorder knows both parts of the Mac's loading state (AC-24, AC-38), so (1) and (3) can't miss one.
    assert.deepEqual([...new Set((await read(page)).loads.map((l) => l.kind))].sort(), ['skeleton', 'status'], '(4) skeleton nodes and the status');
  });
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_update_before_loading`, async ({ page }) => {
    const v = await openFor(page);
    await updateBeforeLoading(v, v.other);
  });
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_${name}_update_during_loading`, async ({ page }) => {
    const v = await openFor(page);
    await updateWhileLoading(v, v.other);
  });
}
