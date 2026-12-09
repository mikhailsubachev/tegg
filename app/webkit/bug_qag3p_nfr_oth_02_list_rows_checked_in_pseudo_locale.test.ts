// QA review of slice "G3 in the panel" (NFR-OTH-02 AC-15, D-1163; docs/contracts/v1-graph.md §16.3, §17): in the List
// view only a row's title is user content. `data-user-content` on the whole `treeitem` hid its catalog strings (the
// connection phrase, `graph.connectionsCount`, the row's aria-description) from the pseudo-locale leak check, so it
// checked nothing; the same held for the canvas nodes. Their names go through `graph.a11y.name` (D-1163).
// Slice GR-1 removes the List view (D-2832, graph.md R246): the List-rows test is deleted, the canvas test stays.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { P } from './graph-helpers';
import { GP, VIEWPORT, openPanel } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: VIEWPORT });

test('bug_qag3p_nfr_oth_02_canvas_nodes_checked_in_pseudo_locale', async ({ page }) => {
  await openPanel(page, P.plan, { prelude: pseudoLocale });
  const nodes = await GP(page).locator('[data-graph-node]').evaluateAll((es) => es.map((e) => ({
    key: e.getAttribute('data-node-key'),
    marked: !!e.closest('[data-user-content]'),
    name: e.getAttribute('aria-label') ?? '',
    description: e.getAttribute('aria-description') ?? '',
    labels: [...e.querySelectorAll('text')].map((x) => !!x.closest('[data-user-content]')),
  })));
  assert.ok(nodes.length >= 10, `Plán's nodes (${nodes.length})`);
  assert.deepEqual(nodes.filter((n) => n.marked).map((n) => n.key), [], 'no node is marked as user content as a whole');
  assert.deepEqual(nodes.filter((n) => n.labels.length === 0 || n.labels.some((x) => !x)).map((n) => n.key), [], 'each node\'s label text is user content');
  assert.deepEqual(nodes.filter((n) => !/^⟦[\s\S]*⟧$/.test(n.name)).map((n) => n.name), [], 'every node name comes from `graph.a11y.name`');
  assert.deepEqual(nodes.filter((n) => !n.description.includes('⟦')).map((n) => n.key), [], 'every node description is pseudo-localised');
});
