// QA review of slice GR (qa/reviews/slice-gr-build.md finding 2; D-2902, D-2903; R246 in graph.md, R251 in views.md,
// contract v1-views §57.2 (5)): an error of `graph_neighbourhood` or `graph_among` other than `Cancelled` and
// `NotReady` showed nothing (an empty canvas). It now shows `graph.error` `Couldn't draw the graph. Try again.` as
// `role="alert"` in place of the canvas: in the Graph display (the footer hidden), the full view and the panel.
// The fake core's `graphFail(kind)` makes both commands answer an error of that kind.
import { test, type Page, type Locator } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, canvas, must, seen, sleep, startGraph } from './graph-helpers';
import { graphPanel, graphTab, noteRoute, pCanvas, startPanel } from './graph-panel-helpers';
import { VYB, graphFooter, graphViewsVault, selectTab, startViews, tab, typeRoute, viewCanvas, viewPanel } from './views-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const TEXT = /^⟦?Couldn't draw the graph\. Try again\.⟧?$/;
const alertIn = (scope: Locator | Page) => scope.getByRole('alert').filter({ hasText: TEXT });

test('bug_qagr_fr_grp_01_full_view_shows_the_graph_error', async ({ page }) => {
  const core = await startGraph(page, { at: P.shrnuti });
  await sleep(500);
  await core.graphFail('Io');
  await page.keyboard.press('Meta+Shift+g');
  await must(alertIn(page), 'the full view: graph.error as role="alert" (D-2903)', 3000);
  assert.equal(await seen(canvas(page), 300), false, 'no canvas in its place');
});

test('bug_qagr_fr_grp_01_panel_shows_the_graph_error', async ({ page }) => {
  const core = await startPanel(page, noteRoute(P.shrnuti), { tab: 'backlinks' });
  await must(graphTab(page), 'the panel\'s Graph tab', 8000);
  await core.graphFail('Io');
  await graphTab(page).click();
  await must(alertIn(graphPanel(page)), 'the panel: graph.error as role="alert" (D-2903)', 3000);
  assert.equal(await seen(pCanvas(page), 300), false, 'no canvas in its place');
});

test('bug_qagr_fr_qry_07_graph_display_shows_the_graph_error', async ({ page }) => {
  const core = await startViews(page, { route: typeRoute('book'), vault: graphViewsVault() });
  await core.graphFail('Io');
  await must(tab(page, VYB), 'tab Výborné knihy', 8000);
  await selectTab(page, VYB);
  await must(alertIn(viewPanel(page)), 'the Graph display: graph.error as role="alert" (D-2902, D-2903)', 3000);
  assert.equal(await seen(viewCanvas(viewPanel(page)), 300), false, 'no canvas in its place');
  assert.equal(await graphFooter(viewPanel(page)).count(), 0, 'the footer hidden');
});
