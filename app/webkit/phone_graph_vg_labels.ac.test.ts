// Slice VG, L5p (projects `phone-webkit`, `phone-chromium`; the pinch on Chromium only): no titles at rest on dots on
// the phone's graph page and in a note's Graph tab (docs/acceptance/graph-vault.md R270, FR-GRP-05 AC-20;
// docs/contracts/v1-graph.md §25; D-3354…D-3357). At 412 × 915 and 360 × 800, Plán at depth 2 (21 dots): only Plán's
// label at rest, also after `Zoom in` ×5 and a pinch to 400 %; a tap on Rozpočet shows its set (no hover step) while the
// sheet is open; a tap on empty canvas, or Back closing the sheet, leaves only Plán's. Depth 1 (tiles) unchanged.
// Written from the criteria and the contract only (D-61); lookups go through `must` and node:assert (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { FRAME, SMALL, isChromium } from './phone-helpers';
import { graphLabels, labelInvariants } from './graph-helpers';
import {
  P, camera, canvasBox, emptyPoint, eventually, must, nfc, openPhoneGraph, pinchAt, previewSheet, selection, sheetShows, sleep, tapAt, tapNode,
  waitNodes, zoomButton,
} from './phone-graph-helpers';
import { depthButton, needTabs, startTabs, systemBack, T, tabCanvas, tapTab } from './phone-tabs-helpers';
import { candidatesOf, drawnNeighbours, r270Check, shownLabels } from './graph-labels-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const ROZ_SET = [P.plan, P.rozpocet, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(nfc).sort();

async function onlyPlan(page: Page, at: Locator, what: string) {
  const shown = await eventually(() => shownLabels(page, at), (s) => s.length === 1 && s[0] === nfc(P.plan), 1500);
  assert.deepEqual(shown, [nfc(P.plan)], `${what}: only Plán's label is shown at rest (D-3355)`);
  assert.deepEqual(await r270Check(page, { centre: P.plan }, at), [], `${what}: R270 at rest`);
}
/** Pinches about the canvas's centre until the camera is at 400 % (Chromium's CDP touch). */
async function pinchTo400(page: Page, at: Locator) {
  const box = await at.first().boundingBox();
  assert.ok(box, 'the canvas has a box');
  const mid = { x: box!.x + box!.width / 2, y: box!.y + box!.height / 3 };
  for (let i = 0; i < 6 && ((await camera(page))?.zoom ?? 0) < 4 - 1e-6; i++) { await pinchAt(page, mid, 60, 150); await sleep(150); }
  assert.equal((await camera(page))?.zoom, 4, 'setup: a pinch brings the camera to 400 %');
}
/** A tap on Rozpočet shows its set while the sheet is open; then `clear` leaves only Plán's label. */
async function tapRozpocet(page: Page, at: Locator, what: string) {
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), `${what}: the tap selects Rozpočet and shows its sheet`);
  await sleep(300);
  assert.deepEqual((await selection(page)).selected, [nfc(P.rozpocet)], `${what}: Rozpočet is selected`);
  const kept = await shownLabels(page, at);
  assert.deepEqual(kept.filter((k) => !ROZ_SET.includes(k)), [], `${what}: only labels of Rozpočet's set (${JSON.stringify(kept)})`);
  assert.ok(kept.some((k) => k !== nfc(P.plan)), `${what}: the selection shows labels of its set, no hover step (${JSON.stringify(kept)})`);
  assert.deepEqual(await r270Check(page, { centre: P.plan, selected: P.rozpocet }, at), [], `${what}: R270 with Rozpočet selected`);
}
async function tapEmpty(page: Page) {
  const sheet = await previewSheet(page).first().boundingBox().catch(() => null);
  const avoid = sheet ? [{ left: sheet.x, top: sheet.y, right: sheet.x + sheet.width, bottom: sheet.y + sheet.height, width: sheet.width, height: sheet.height }] : [];
  const pt = await emptyPoint(page, avoid);
  assert.ok(pt, 'an empty spot of the canvas');
  await tapAt(page, pt!.x, pt!.y);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-20

test('fr_grp_05_ac20_no_titles_on_dots_phone', async ({ browser, browserName }) => {
  test.setTimeout(240_000);
  for (const size of [FRAME, SMALL]) {
    const how = `${size.width} × ${size.height}`;
    const page = await browser.newPage({ viewport: size, hasTouch: true, isMobile: browserName === 'chromium' });
    await openPhoneGraph(page, P.plan, { graph: { depth: 2 }, viewport: size });
    await waitNodes(page, 21, 6000);
    await sleep(300);
    const at = canvasBox(page);
    await onlyPlan(page, at, `${how} page, first paint`);
    const nb = await drawnNeighbours(page, at);
    assert.deepEqual([...candidatesOf(nb, { centre: P.plan, shown: [P.rozpocet] })].sort(), ROZ_SET, `${how}: setup, Rozpočet's drawn neighbours`);
    for (let i = 0; i < 5; i++) { await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click(); await sleep(60); }
    await sleep(200);
    await onlyPlan(page, at, `${how} page, after Zoom in ×5`);
    if (isChromium(page)) {
      await pinchTo400(page, at);
      await onlyPlan(page, at, `${how} page, after a pinch to 400 %`);
    }
    await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
    await sleep(300);
    await tapRozpocet(page, at, `${how} page`);
    await tapEmpty(page);
    await onlyPlan(page, at, `${how} page, after a tap on empty canvas`);
    await tapRozpocet(page, at, `${how} page, again`);
    await systemBack(page);
    assert.equal(await eventually(() => previewSheet(page).count(), (n) => n === 0, 2000), 0, `${how}: Back closes the sheet`);
    await onlyPlan(page, at, `${how} page, after Back`);
    await page.close();

    // Depth 1 (tiles) unchanged: R243's invariants, labels by priority.
    const p1 = await browser.newPage({ viewport: size, hasTouch: true, isMobile: browserName === 'chromium' });
    await openPhoneGraph(p1, P.plan, { viewport: size });
    await waitNodes(p1, 10, 6000);
    await sleep(300);
    const ls1 = await graphLabels(p1, canvasBox(p1));
    assert.equal(ls1.find((l) => l.k === nfc(P.plan))?.shown, 'true', `${how} d1: Plán's label shown`);
    assert.deepEqual(labelInvariants(ls1, [nfc(P.plan)]).filter((x) => !/always-shown/.test(x)), [], `${how} d1 (tiles): R243 unchanged`);
    assert.ok(ls1.filter((l) => l.shown === 'true').length > 1, `${how} d1 (tiles): not only the centre's label (R270 applies to dots only)`);
    await p1.close();

    // The Graph tab of Plán's note at depth 2.
    const tp = await browser.newPage({ viewport: size, hasTouch: true, isMobile: browserName === 'chromium' });
    await startTabs(tp, { route: `note/${T.gPlan}`, fixture: 'graph', viewport: size });
    await needTabs(tp, 'Plán čtvrtletí');
    await tapTab(tp, 'graph');
    await must(tabCanvas(tp), `${how}: the Graph tab's canvas`, 6000);
    await waitNodes(tp, 10, 6000);
    await depthButton(tp, 2).click();
    await waitNodes(tp, 21, 6000);
    await sleep(300);
    const tat = tabCanvas(tp);
    await onlyPlan(tp, tat, `${how} tab, depth 2`);
    await tapRozpocet(tp, tat, `${how} tab`);
    await systemBack(tp);
    assert.equal(await eventually(() => previewSheet(tp).count(), (n) => n === 0, 2000), 0, `${how} tab: Back closes the sheet`);
    await onlyPlan(tp, tat, `${how} tab, after Back`);
    await tapRozpocet(tp, tat, `${how} tab, again`);
    await tapEmpty(tp);
    await onlyPlan(tp, tat, `${how} tab, after a tap on empty canvas`);
    // The tab has no zoom buttons (android-note-tabs.md AC-81): a pinch to 400 % shows no other label.
    if (isChromium(tp)) {
      await pinchTo400(tp, tat);
      await onlyPlan(tp, tat, `${how} tab, after a pinch to 400 %`);
    }
    await tp.close();
  }
});
