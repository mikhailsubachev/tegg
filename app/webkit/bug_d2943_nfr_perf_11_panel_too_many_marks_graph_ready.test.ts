// D-2943 (NFR-PERF-11 AC-3; docs/contracts/v1-graph.md §15.7): the panel marked `graph-ready` only after a layout, so
// in the Too many state (total > 60, nothing laid out) a request was never followed by `graph-ready` and the L6 bench's
// Too many report waited 20 s for it. The Too many state marks `graph-ready` too, once per result, after two frames.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, graphVault, must, type FakeCoreHandle } from './graph-helpers';
import { GP, P, VIEWPORT, chooseDepth, closePopover, openPanel } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

const tooMany = (page: Page) => GP(page).getByText('Too many to show here', { exact: true });

/** The `perf_mark` names in order. */
const marks = async (core: FakeCoreHandle) => (await core.perfMarks()).map((m) => m.name);
/** The marks after the last `graph-request`. The tests count `graph-ready` only: under load a `graph-relayout` of the
 *  drawing before the request can land after it. */
const afterLastRequest = (names: string[]) => names.slice(names.lastIndexOf('graph-request') + 1);

test('bug_d2943_nfr_perf_11_the_panel_opened_on_too_many_marks_graph_ready', async ({ page }) => {
  const core = await openPanel(page, P.rozcestnik, { vault: graphVault({ hub: true }), panel: { depth: 2 } });
  await must(tooMany(page), 'Rozcestník at depth 2: Too many (161 objects)', 8000);
  const after = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 2000);
  assert.ok((await marks(core)).includes('graph-request'), 'the panel asked for the graph');
  assert.deepEqual(after.filter((n) => n === 'graph-ready'), ['graph-ready'], `one graph-ready follows the last graph-request: ${JSON.stringify(await marks(core))}`);
});

test('bug_d2943_nfr_perf_11_a_depth_click_into_too_many_marks_graph_ready', async ({ page }) => {
  const core = await openPanel(page, P.rozcestnik, { vault: graphVault({ hub: true }) });
  await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 8000); // depth 1: laid out
  await chooseDepth(page, 2);
  await closePopover(page);
  await must(tooMany(page), 'Rozcestník at depth 2: Too many (161 objects)', 5000);
  const after = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 2000);
  assert.deepEqual(after.filter((n) => n === 'graph-ready'), ['graph-ready'], `one graph-ready follows the depth click's request: ${JSON.stringify(await marks(core))}`);
  // Another Too many result (depth 3) marks once more.
  await chooseDepth(page, 3);
  await closePopover(page);
  const after3 = await eventually(async () => afterLastRequest(await marks(core)), (a) => a.includes('graph-ready'), 4000);
  assert.deepEqual(after3.filter((n) => n === 'graph-ready'), ['graph-ready'], `depth 3 (Too many again): one graph-ready: ${JSON.stringify(await marks(core))}`);
  await must(tooMany(page), 'Rozcestník at depth 3: Too many', 2000);
});
