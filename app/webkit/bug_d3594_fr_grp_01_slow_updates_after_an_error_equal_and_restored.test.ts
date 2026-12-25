// D-3594 (FR-GRP-01 AC-106), found by the QA review of its build: a request counts as an update of the graph on screen
// only while that graph is there. After an error (D-2903) the canvas is gone, so a slow retry shows the loading state
// again, as before D-3594. An update with an equal result and one of a picture that Back brought back keep the graph.
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { P, atDepth, click, eventually, loadingStatus, main, must, openGraph, original, waitDrawn, clickNode } from './graph-helpers';
import { ALL25, localGraphBtn, openVault } from './graph-vault-helpers';
import { SLOW, newNoteStays, now, read, recordedPast, requestFrom, slowFromHere, writeNova } from './graph-update-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });
test.describe.configure({ timeout: 120_000 });
const base = { previewMode: 'click', realTime: true } as const;

test('bug_d3594_fr_grp_01_a_slow_retry_after_an_error_shows_the_loading_state', async ({ page }) => {
  const core = await openGraph(page, P.plan, { ...base, graph: { depth: 1 } });
  await waitDrawn(page, 10, 15_000);
  await core.graphFail('Io');
  await core.setFile(P.shrnuti, `${original(P.shrnuti).trimEnd()}\n\nDalší řádek.\n`);
  await must(main(page).getByRole('alert'), 'the error in place of the graph', 10_000);
  await core.graphFail(null);
  await core.graphDelay(SLOW);
  const t0 = await writeNova(page, core);
  await requestFrom(core, 'graph_neighbourhood', t0, 'the next change asks again');
  await must(loadingStatus(page), 'the loading state while the retry runs', SLOW);
  assert.equal((await waitDrawn(page, 11, 15_000)).length, 11, 'then the graph with the new note');
  assert.equal(await eventually(() => main(page).getByRole('alert').count(), (n) => n === 0, 5000), 0, 'and no error');
});

test('bug_d3594_fr_grp_01_a_slow_update_with_an_equal_result_keeps_the_graph', async ({ page }) => {
  const core = await openGraph(page, P.plan, { ...base, graph: { depth: 1 } }), old = atDepth(1);
  await waitDrawn(page, 10, 15_000);
  const v = { page, core, cmd: 'graph_neighbourhood', old } as const;
  await slowFromHere(v);
  const t0 = await now(page);
  await core.setFile(P.shrnuti, `${original(P.shrnuti).trimEnd()}\n\nDalší řádek bez odkazu.\n`);
  const asked = await requestFrom(core, v.cmd, t0, 'the write is followed by a request');
  await recordedPast(page, asked.at + SLOW + 500);
  const r = await read(page);
  assert.deepEqual(r.shots.map((s) => s.keys.length), [old.length], 'the same graph in every frame');
  assert.deepEqual(r.loads, [], 'no loading element at any time');
});

test('bug_d3594_fr_grp_01_a_slow_update_after_back_keeps_the_vault_graph', async ({ page }) => {
  const core = await openVault(page, base);
  await waitDrawn(page, 25, 15_000);
  await clickNode(page, P.rozpocet);
  await click(localGraphBtn(page), 'Local graph');
  assert.ok(await eventually(async () => (await waitDrawn(page, 25, 200)).length, (n) => n > 0 && n !== 25, 10_000), 'setup: Rozpočet\'s local graph');
  await page.goBack();
  assert.deepEqual(await waitDrawn(page, 25, 15_000), ALL25, 'setup: Back: the vault graph again');
  await newNoteStays({ page, core, cmd: 'graph_vault', old: ALL25 });
});
