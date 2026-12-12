// D-2943 (NFR-PERF-11 AC-3; docs/contracts/v1-graph.md §15.7): the panel marked `graph-ready` only after a layout, so
// in the Too many state (total > 60, nothing laid out) a request was never followed by `graph-ready` and the L6 bench's
// Too many report waited 20 s for it. Slice GT (D-3141, D-3142; docs/contracts/v1-graph.md §22.3, §22.7) removes that
// state: the panel draws a large graph, and every drawn result marks `graph-ready` once.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, graphVault, waitDrawn, type FakeCoreHandle } from './graph-helpers';
import { GP, P, VIEWPORT, chooseDepth, closePopover, openPanel } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

/** The panel draws exactly `n` nodes. */
const draws = async (page: Page, n: number, what: string, ms: number) =>
  assert.equal((await waitDrawn(page, n, ms, GP(page))).length, n, what);

/** The `perf_mark` names in order. */
const marks = async (core: FakeCoreHandle) => (await core.perfMarks()).map((m) => m.name);
/** The marks after the last `graph-request`. The tests count `graph-ready` only: under load a `graph-relayout` of the
 *  drawing before the request can land after it. */
const afterLastRequest = (names: string[]) => names.slice(names.lastIndexOf('graph-request') + 1);

test('bug_d2943_nfr_perf_11_the_panel_opened_on_too_many_marks_graph_ready', async ({ page }) => {
  const core = await openPanel(page, P.rozcestnik, { vault: graphVault({ hub: true }), panel: { depth: 2 } });
  await draws(page, 161, 'Rozcestník at depth 2: 161 objects drawn', 8000);
  const after = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 2000);
  assert.ok((await marks(core)).includes('graph-request'), 'the panel asked for the graph');
  assert.deepEqual(after.filter((n) => n === 'graph-ready'), ['graph-ready'], `one graph-ready follows the last graph-request: ${JSON.stringify(await marks(core))}`);
});

test('bug_d2943_nfr_perf_11_a_depth_click_into_too_many_marks_graph_ready', async ({ page }) => {
  const core = await openPanel(page, P.rozcestnik, { vault: graphVault({ hub: true }) });
  await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 8000); // depth 1: laid out
  await chooseDepth(page, 2);
  await closePopover(page);
  await draws(page, 161, 'Rozcestník at depth 2: 161 objects drawn', 5000);
  const after = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 2000);
  assert.deepEqual(after.filter((n) => n === 'graph-ready'), ['graph-ready'], `one graph-ready follows the depth click's request: ${JSON.stringify(await marks(core))}`);
  // The next large result (depth 3, 1,000 of 1,361) marks once more.
  await chooseDepth(page, 3);
  await closePopover(page);
  const after3 = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 8000);
  assert.deepEqual(after3.filter((n) => n === 'graph-ready'), ['graph-ready'], `depth 3: one graph-ready: ${JSON.stringify(await marks(core))}`);
  await draws(page, 1000, 'Rozcestník at depth 3: 1,000 drawn', 2000);
});
