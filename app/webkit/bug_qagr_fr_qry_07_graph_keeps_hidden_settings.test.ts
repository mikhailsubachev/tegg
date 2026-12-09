// QA review of slice GR (qa/reviews/slice-gr-build.md finding 1; D-2900, R251, FR-QRY-07 AC-47, D-2841): while Graph
// is the shown display, `Use the query's grouping`, `Use the query's sort` and `Use the query's columns` are not offered
// and do nothing, so the tab's hidden `group_by`, `sort` and `columns` stay. The palette listed them on a Graph tab
// with its own keys, and running them removed the item's lines. Fixture: the base views vault with the views-graph
// overlay; `Výborné knihy` (own `view: graph`, `group_by: author`) gains its own `sort` and `columns` here.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { paletteDialog, paletteOptions } from './helpers';
import { BOOK_YML, VYB, fileText, graphViewsVault, must, selectTab, startViews, tab, typeRoute, viewCanvas, viewPanel, writtenPaths } from './views-graph-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const OWN = '    view: graph\n    group_by: author\n';
const OWN_ALL = `${OWN}    sort:\n      - { by: rating, order: desc }\n    columns: [author, rating]\n`;
const COMMANDS = ["Use the query's grouping", "Use the query's sort", "Use the query's columns"];

test('bug_qagr_fr_qry_07_graph_tab_offers_and_runs_no_use_the_query_commands', async ({ page }) => {
  const core = await startViews(page, {
    route: typeRoute('book'),
    vault: graphViewsVault({ edit: (f) => { assert.ok(f[BOOK_YML].includes(OWN), 'setup: Výborné knihy\'s own keys'); f[BOOK_YML] = f[BOOK_YML].replace(OWN, OWN_ALL); } }),
  });
  await must(tab(page, VYB), 'tab Výborné knihy', 8000);
  await selectTab(page, VYB);
  await must(viewCanvas(viewPanel(page)), 'Výborné knihy draws a graph', 3000);
  const before = await fileText(core, BOOK_YML);
  assert.ok(before?.includes(OWN_ALL), 'setup: the item holds group_by, sort and columns');
  for (const c of COMMANDS) {
    await page.keyboard.press('Meta+k');
    await must(paletteDialog(page), `the palette (${c})`);
    await page.getByRole('combobox', { name: 'Command query' }).fill(c);
    await page.waitForTimeout(250);
    const listed = (await paletteOptions(page)).map((o) => o.split('\n')[0].trim());
    assert.ok(!listed.includes(c), `${c} is not listed on a Graph tab (D-2900): ${JSON.stringify(listed)}`);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
  }
  await page.waitForTimeout(300);
  assert.equal(await fileText(core, BOOK_YML), before, 'book.yml byte-identical: group_by, sort and columns stay (FR-QRY-07 AC-47)');
  assert.deepEqual((await writtenPaths(core)).filter((p) => p === BOOK_YML), [], 'book.yml never written');
});
