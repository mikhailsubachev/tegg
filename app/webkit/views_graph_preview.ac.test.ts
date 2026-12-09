// Slice GR-2, L5 (WebKit + fake core): where the Graph display's preview sits (FR-QRY-07 AC-46; CP-3 → D-2888, D-2898
// BP-18; docs/contracts/v1-views.md §57.4, §61.1). The popover is right of the clicked node with an 8 px gap, left of
// it when the right has no room, its top aligned with the node, and always 8 px inside the window; the view's root
// carries `data-preview-side="beside"`. Fixture: the base tests/fixtures/vaults/views/ with the views-graph overlay.
// Lookups go through `must` (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  ATLAS, allTab, click, displayButton, graphNode, graphViewsVault, graphWhen, must, pressed, startViews, typeRoute, viewCanvas, viewPanel,
} from './views-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', viewport: { width: 1440, height: 900 } });
const ALL_GRAPH = { book: { view: 'graph', groupBy: null, groupPeriod: false, lanes: 'columns' } };
const CLICK = { mode: 'click', hoverDelay: 1000 };
const GAP = 8;

async function openAllAsGraph(page: Page) {
  await startViews(page, { route: typeRoute('book'), vault: graphViewsVault({}), ui: { allView: ALL_GRAPH, preview: CLICK } });
  await click(await must(allTab(page), 'All Books', 8000), 'All Books');
  if ((await pressed(viewPanel(page))) !== 'graph') await click(displayButton(viewPanel(page), 'graph' as any), 'All Books: Graph');
  await must(viewCanvas(viewPanel(page)), 'the Graph canvas', 3000);
  assert.ok(await graphWhen(page, (x) => !!x && x.nodes.length > 0), 'the Graph display is drawn');
}
const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });
/** The clicked node's mark box (the anchor of the preview). */
const markOf = (page: Page, path: string) => graphNode(viewPanel(page), path).locator('[data-node-mark]').first().evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; });

test('fr_qry_07_ac46_preview_sits_beside_the_node', async ({ page }) => {
  await openAllAsGraph(page);
  assert.equal(await page.locator('[data-view-graph-root][data-preview-side="beside"]').count(), 1, 'the view marks its previews as beside the node');
  // (1) A node with room on its right: the popover starts 8 px right of the node's box, its top at the node's top.
  await click(graphNode(viewPanel(page), ATLAS), 'Atlas');
  await must(page.locator(`[data-preview-path="${ATLAS}"]`), 'the popover Preview: Atlas mlhy');
  const node = await graphNode(viewPanel(page), ATLAS).evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; });
  const mark = await markOf(page, ATLAS);
  const pop = await rect(page, `[data-preview-path="${ATLAS}"]`);
  const W = page.viewportSize()!.width, H = page.viewportSize()!.height;
  const anchorRight = Math.max(node.right, mark.right);
  if (anchorRight + GAP + (pop.right - pop.left) <= W - GAP) {
    assert.ok(Math.abs(pop.left - (anchorRight + GAP)) <= 1.5, `(1) right of the node with an 8 px gap (node right ${anchorRight}, popover left ${pop.left})`);
  } else {
    assert.ok(Math.abs(pop.right - (Math.min(node.left, mark.left) - GAP)) <= 1.5, `(1) left of the node with an 8 px gap (popover right ${pop.right})`);
  }
  assert.ok(pop.top >= GAP - 0.5 && pop.bottom <= H - GAP + 0.5 && pop.left >= GAP - 0.5 && pop.right <= W - GAP + 0.5, `(1) 8 px inside the window: ${JSON.stringify(pop)}`);
  assert.ok(Math.abs(pop.top - Math.max(GAP, Math.min(node.top, H - GAP - (pop.bottom - pop.top)))) <= 1.5, `(1) top aligned with the node (node top ${node.top}, popover top ${pop.top})`);
  assert.ok(!(pop.left < anchorRight && pop.right > Math.min(node.left, mark.left) && pop.top < mark.bottom && pop.bottom > mark.top), '(1) the popover never covers the node');
  // (2) The rightmost node: the canvas fits its nodes 24 px inside, so its right has no room for the popover, which
  // goes left of it.
  await page.keyboard.press('Escape');
  const nodes = await viewPanel(page).locator('[data-view-graph] [data-graph-node]').evaluateAll((es) => es.map((e) => ({ path: e.getAttribute('data-path') ?? '', right: e.getBoundingClientRect().right })));
  const last = nodes.sort((a, b) => b.right - a.right)[0];
  assert.ok(last?.path, 'setup: a rightmost node');
  await click(graphNode(viewPanel(page), last.path), 'the rightmost node');
  const p2 = await rect(page, `[data-preview-path="${last.path}"]`);
  const n2 = await graphNode(viewPanel(page), last.path).evaluate((e) => { const r = e.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top }; });
  assert.ok(n2.right + GAP + (p2.right - p2.left) > W - GAP, `setup: no room right of ${last.path}`);
  assert.ok(Math.abs(p2.right - (n2.left - GAP)) <= 1.5, `(2) left of the node with an 8 px gap (popover right ${p2.right}, node left ${n2.left})`);
  assert.ok(p2.top >= GAP - 0.5 && p2.bottom <= H - GAP + 0.5 && p2.left >= GAP - 0.5, `(2) 8 px inside the window: ${JSON.stringify(p2)}`);
});
