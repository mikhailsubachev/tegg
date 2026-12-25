// FR-GRP-01 AC-106, L5p (projects `phone-webkit`, `phone-chromium`): a graph stays on screen while it updates
// (docs/acceptance/graph-clusters.md; D-3594), on the phone's local graph page (`graph/<path>`) and its vault graph page
// (`graph`). The Mac's views are in graph_update.ac.test.ts, the recorder and the AC's points in graph-update-helpers.ts.
// Contract docs/contracts/android-graph.md §8.6, v1-graph.md §6. Written from the AC and the contract only (D-61).
//
// Points (1), (2) and (3) on both pages, (4) on the local page.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, atDepth, nfc } from './graph-helpers';
import { ALL25 } from './graph-vault-helpers';
import { ZONE, canvasBox, centreOf, controlDepth, depthIn, markRect, must, openPhoneGraph, sheetShows, startPhoneGraph, tapAt, waitNodes } from './phone-graph-helpers';
import { newNoteStays, notReadyStays, onlyAt, otherWhileUpdating, pressSelects, updateBeforeLoading, updateWhileLoading, type Other, type UpdateView } from './graph-update-helpers';

test.use({ timezoneId: ZONE, locale: 'en-US' });
test.describe.configure({ timeout: 120_000 });

async function local(page: Page, depth: 1 | 2): Promise<UpdateView & { other: Other }> {
  const next = (depth + 1) as 2 | 3, old = atDepth(depth);
  const core = await openPhoneGraph(page, P.plan, { graph: { depth }, now: null });
  assert.deepEqual((await waitNodes(page, old.length, 15_000)).sort(), old, `setup: the local graph page, depth ${depth}`);
  const control = () => depthIn(controlDepth(page), next);
  return { page, core, cmd: 'graph_neighbourhood', old, other: { control, next: atDepth(next), drawn: (s) => s.keys.includes(onlyAt(next)[0]) } };
}
async function vault(page: Page): Promise<UpdateView> {
  const core = await startPhoneGraph(page, { route: 'graph', now: null });
  await must(canvasBox(page), 'the vault graph page', 8000);
  assert.deepEqual((await waitNodes(page, 25, 15_000)).sort(), ALL25, 'setup: the vault graph page');
  return { page, core, cmd: 'graph_vault', old: ALL25 };
}

for (const [name, open] of Object.entries({ local_small: (p: Page) => local(p, 1), local_large: (p: Page) => local(p, 2), vault })) {
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_phone_${name}_new_note`, async ({ page }) => {
    await newNoteStays(await open(page));
  });
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_phone_${name}_not_ready`, async ({ page }) => {
    await notReadyStays(await open(page));
  });
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_phone_${name}_tap`, async ({ page }) => {
    const v = await open(page), k = nfc(P.rozpocet), c = centreOf(await markRect(page, k));
    await pressSelects(v, k, () => tapAt(page, c.x, c.y), async () => { assert.ok(await sheetShows(page, 'Rozpočet 2027'), '(2) and its preview sheet opens, as at rest'); });
  });
}

// (4) These passed before D-3594 was built: they keep the loading state of a graph that isn't the one asked for.
for (const [name, run] of [['depth_during_update', otherWhileUpdating], ['update_before_loading', updateBeforeLoading], ['update_during_loading', updateWhileLoading]] as const) {
  test(`fr_grp_01_ac106_graph_stays_while_it_updates_phone_local_${name}`, async ({ page }) => {
    const v = await local(page, 1);
    await run(v, v.other);
  });
}
