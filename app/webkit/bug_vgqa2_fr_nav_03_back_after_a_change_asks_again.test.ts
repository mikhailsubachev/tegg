// Regression (slice VG, second QA review): Back or Forward to the vault graph restored the kept answer even when the
// vault had changed since, so the drawing stayed out of date. R273 / D-3361 (FR-NAV-03 AC-24, FR-GRP-04 AC-9): the kept
// answer is reused only when the vault didn't change; otherwise Back asks again.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, click, clickNode, drawn, eventually, main, must, nfc, routeReady } from './graph-helpers';
import { callIndex, graphEntry, localGraphBtn, startVault, vaultReqs } from './graph-vault-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const NOVY = 'Pages/Nový most.md';
const NOVY_TEXT = '---\nid: 01JBGR0000000000000000R040\ntype: page\ntitle: Nový most\n---\n[[Osamělá]] a [[Plán čtvrtletí]].\n';

test('bug_vgqa2_fr_nav_03_back_after_a_vault_change_asks_again', async ({ page }) => {
  const core = await startVault(page, { route: `note/${P.plan}`, previewMode: 'click', realTime: true });
  await must(main(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  await click(graphEntry(page), 'Graph');
  const keys = async () => (await drawn(page)).map((n) => n.key);
  assert.equal((await eventually(keys, (k) => k.length === 25, 4000)).length, 25, 'the vault graph: 25 nodes');
  await clickNode(page, P.rozpocet);
  await click(localGraphBtn(page), 'Local graph');
  assert.ok(await routeReady(core, `graph/${P.rozpocet}`, 4000), 'Rozpočet\'s local graph');
  // A new note lands while the vault graph isn't shown.
  await core.setFile(NOVY, NOVY_TEXT);
  await page.waitForTimeout(600);
  const i0 = await callIndex(core);
  await page.goBack();
  assert.ok(await routeReady(core, 'graph', 4000), 'Back: the route is graph');
  const after = await eventually(keys, (k) => k.length === 26, 4000);
  assert.ok(after.includes(nfc(NOVY)), `Back after a change shows Nový most (drawn: ${after.length})`);
  assert.ok((await vaultReqs(core, i0)).length >= 1, 'Back after a change asks graph_vault again');
});
