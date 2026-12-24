// QA review of slice GC (FR-GRP-01 AC-102, AC-103; contract §27.5, §27.6): a vault change between the quick and the final
// picture keeps what the user did meanwhile, and one during the glide leaves the camera at the glide's end.
import { test, type Browser } from '@playwright/test';
import assert from 'node:assert/strict';
import { GL, clickNode, drawn, eventually, nfc, openGraph, sleep, waitDrawn } from './graph-helpers';
import { cameraOf, fitToScreen, holdFinal, localVault, movedNodes, outsideCanvas, releaseFinal, sameCamera, waitState, wheelPan } from './graph-clusters-helpers';
import { layoutPoints } from './graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });
test.describe.configure({ timeout: 120_000 });

const N = 150, STAR = 'Pages/Souhvězdí/Hvězda 03.md', NOVA = 'Pages/Nová zastávka.md';
const text = '---\nid: 01JBGC0000000000000000R103\ntype: page\ntitle: Nová zastávka\n---\nViz [[Hvězda 03]].\n';
// The 15 s waits for the new picture are limits on a hang only: under a gate's load it can take more than 3 s.
async function open(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await holdFinal(page);
  const core = await openGraph(page, GL.souhvezdi, { previewMode: 'click', realTime: true, vault: localVault(), graph: { depth: 2 } });
  assert.equal((await waitDrawn(page, N, 15_000)).length, N, 'setup: drawn');
  await waitState(page, 'quick');
  await sleep(300);
  return { page, core };
}

test('bug_gcqa_fr_grp_01_pan_then_live_update_keeps_the_camera', async ({ browser }) => {
  const { page, core } = await open(browser);
  const first = await cameraOf(page);
  await wheelPan(page, 45, -30);
  const mine = await eventually(() => cameraOf(page), (c) => Math.abs(c.panX - first.panX - 45) < 1, 1500);
  await core.setFile(NOVA, text);
  assert.equal((await waitDrawn(page, N + 1, 15_000)).length, N + 1);
  await releaseFinal(page);
  await waitState(page, 'settled');
  assert.ok(sameCamera(mine, await cameraOf(page)), `the pan stays: ${JSON.stringify(mine)} → ${JSON.stringify(await cameraOf(page))}`);
  await page.close();
});

test('bug_gcqa_fr_grp_01_select_then_live_update_keeps_the_camera', async ({ browser }) => {
  const { page, core } = await open(browser);
  await clickNode(page, STAR);
  assert.ok((await eventually(() => drawn(page), (d) => d.some((n) => n.selected), 1500)).some((n) => n.selected && n.key === nfc(STAR)), 'setup: selected');
  const mine = await cameraOf(page);
  await core.setFile(NOVA, text);
  assert.equal((await waitDrawn(page, N + 1, 15_000)).length, N + 1);
  await releaseFinal(page);
  await waitState(page, 'settled');
  assert.ok(sameCamera(mine, await cameraOf(page)), 'the camera stays after a selection');
  await page.close();
});

test('bug_gcqa_fr_grp_01_fit_on_the_quick_picture_still_fits_the_final_one', async ({ browser }) => {
  const { page } = await open(browser);
  await wheelPan(page, 45, -30);
  await fitToScreen(page, GL.souhvezdi);
  await sleep(300);
  await releaseFinal(page);
  await waitState(page, 'settled');
  const got = await cameraOf(page);
  await fitToScreen(page, GL.souhvezdi);
  await sleep(300);
  assert.ok(sameCamera(got, await cameraOf(page)), 'the final picture is fitted after Fit to screen');
  await page.close();
});

test('bug_gcqa_fr_grp_01_live_update_during_the_glide_ends_at_the_fit', async ({ browser }) => {
  const { page, core } = await open(browser);
  const before = await layoutPoints(page);
  // the glide's clock stops after 100 ms, so that the change comes while it runs
  await page.evaluate(() => { const t = performance.now(); let calls = 0; performance.now = () => t + (calls++ ? 100 : 0); });
  await releaseFinal(page);
  assert.ok((await eventually(async () => movedNodes(before, await layoutPoints(page), 0.6).length, (n) => n > 0, 5000)) > 0, 'setup: the glide runs');
  await core.setFile(NOVA, text);
  assert.equal((await waitDrawn(page, N + 1, 15_000)).length, N + 1);
  await waitState(page, 'settled');
  await sleep(300);
  assert.deepEqual(await outsideCanvas(page, N + 1), [], 'every mark is inside the canvas');
  const got = await cameraOf(page);
  await fitToScreen(page, GL.souhvezdi);
  await sleep(300);
  assert.ok(sameCamera(got, await cameraOf(page), 3, 0.01), `the camera is at the fit: ${JSON.stringify(got)}, Fit to screen gives ${JSON.stringify(await cameraOf(page))}`);
  await page.close();
});
