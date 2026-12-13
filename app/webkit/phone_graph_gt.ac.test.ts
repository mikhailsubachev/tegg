// Slice GT, L5p (projects `phone-webkit`, `phone-chromium`): the phone's Graph tab and its full-screen graph go through
// tags and draw every object up to 1,000 (docs/acceptance/graph.md part seven, R261…R263: FR-GRP-01 AC-86…AC-89).
// Interface docs/contracts/v1-graph.md §22 (`cap: 1000`; the phone page's line and its `Filters` as before:
// `[data-graph-banner]` with `phone.graph.capped`), docs/contracts/android-graph.md §8.3 (a node's `translate(x y)` is
// its layout point minus half the canvas), §14.1 (`graphCamera()`), docs/contracts/android-note-tabs.md §5.5 (the tab).
// Kept sets are written out from D-978's rule. Written from the ACs and the contracts only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { KEPT_1000, lastGraphResult, layoutInPage } from './graph-helpers';
import {
  HUB, P, banner, camera, canvasBox, edgeCount, eventually, flat, graphReqs, layoutPositions, markRects, must, nfc, nodeKeys, openPhoneGraph, rx, sleep,
  subtitleIs, subtitleText, waitNodes, zoomButton,
} from './phone-graph-helpers';
import { tapTab, depthButton, needTabs, startTabs } from './phone-tabs-helpers';
import { FRAME, type PhoneHandle } from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

type Where = 'tab' | 'page';
/** Opens `centre` at `depth` in the note's Graph tab or on the full-screen page (412 × 915) and waits for `n` nodes. */
async function open(browser: Browser, where: Where, centre: string, depth: 1 | 2 | 3, n: number, hub = false): Promise<{ page: Page; core: PhoneHandle }> {
  const page = await browser.newPage({ viewport: FRAME, hasTouch: true });
  let core: PhoneHandle;
  if (where === 'page') core = await openPhoneGraph(page, centre, { hub, graph: { depth } });
  else {
    core = await startTabs(page, { fixture: 'graph', hub, route: `note/${centre}` });
    await needTabs(page, centre);
    await tapTab(page, 'graph');
    if (depth > 1) await (await must(depthButton(page, depth), `depth ${depth}`, 5000)).click();
  }
  const k = await waitNodes(page, n, 12_000);
  assert.equal(k.length, n, `${where}, ${centre} at depth ${depth}: ${n} nodes`);
  return { page, core };
}
async function noLine(page: Page, what: string) {
  assert.equal(await banner(page).count(), 0, `${what}: no banner`);
  assert.equal(await page.getByRole('status').filter({ hasText: /Showing/ }).count(), 0, `${what}: no \`Showing …\` status`);
  assert.equal(await page.getByRole('button', { name: rx('Show all') }).count(), 0, `${what}: no \`Show all\``);
  assert.equal(await page.getByText('Too many to show here').count(), 0, `${what}: no \`Too many to show here\``);
}

for (const where of ['tab', 'page'] as const) {
  test(`fr_grp_01_ac86_walk_goes_through_tags_phone_${where}`, async ({ browser }) => {
    const { page } = await open(browser, where, P.plan, 2, 21);
    const k = await nodeKeys(page);
    assert.ok(k.includes(nfc(P.faktury)) && k.includes(nfc(P.vylet)), 'Faktury through #účty and Výlet through #nápad');
    assert.equal(await edgeCount(page), 24, '24 edges');
    assert.ok((await subtitleText(page)).endsWith('21 objects'), `the subtitle: ${await subtitleText(page)}`);
    await page.close();
  });

  test(`fr_grp_01_ac87_every_object_is_drawn_phone_${where}`, async ({ browser }) => {
    const { page, core } = await open(browser, where, HUB.rozcestnik, 2, 161, true);
    assert.equal(await edgeCount(page), 160, '160 edges');
    await noLine(page, `${where}, Rozcestník at depth 2`);
    assert.deepEqual([...new Set((await graphReqs(core)).map((r) => `${r.cap} ${r.showAll}`))], ['1000 false'], 'every request has cap 1000, showAll false');
    await page.close();
  });

  test(`fr_grp_01_ac88_above_a_thousand_phone_${where}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const { page } = await open(browser, where, HUB.rozcestnik, 3, 1000, true);
    assert.deepEqual((await nodeKeys(page)).slice().sort(), KEPT_1000, 'the 1,000 kept of 1,361');
    if (where === 'page') {
      const b = await must(banner(page), 'the line', 3000);
      assert.equal(await b.getAttribute('role'), 'status', 'its role is status');
      assert.ok(flat(await b.innerText()).replace(/\s*·\s*/g, ' · ').startsWith('Showing 1,000 of 1,361 · most connected first'), `its text: ${flat(await b.innerText())}`);
      assert.ok(await subtitleIs(page, 'Rozcestník · 1,000 of 1,361 objects'), `the subtitle: ${await subtitleText(page)}`);
    } else assert.equal(await subtitleText(page), '1,000 of 1,361 objects', 'the subtitle');
    await page.close();
  });

  for (const [depth, n] of [[2, 161], [3, 1000]] as const) {
    test(`fr_grp_01_ac89_large_graph_drawing_area_phone_${where}_d${depth}`, async ({ browser }) => {
      test.setTimeout(180_000);
      const bad: string[] = [];
      const { page, core } = await open(browser, where, HUB.rozcestnik, depth, n, true);
      await sleep(300);
      const c = (await canvasBox(page).first().boundingBox())!;
      const ms = await markRects(page);
      const out = ms.filter((m) => m.rect.left < c.x - 0.5 || m.rect.top < c.y - 0.5 || m.rect.right > c.x + c.width + 0.5 || m.rect.bottom > c.y + c.height + 0.5).map((m) => m.key);
      if (ms.length !== n) bad.push(`${ms.length} marks, want ${n}`);
      if (out.length) bad.push(`after the first paint ${out.length} marks outside the canvas (${out.slice(0, 3).join(', ')})`);
      let hits = 0, first = '';
      for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) {
        const a = ms[i].rect, b = ms[j].rect;
        if (a.left + 0.1 < b.right && b.left + 0.1 < a.right && a.top + 0.1 < b.bottom && b.top + 0.1 < a.bottom) { hits++; first ||= `${ms[i].key} / ${ms[j].key}`; }
      }
      if (hits) bad.push(`${hits} pairs of marks overlap (${first})`);
      // The phone's fit centres the drawing, not its centre node (D-3014, android-graph §4.4); labels hang below the marks.
      const ext = { l: Math.min(...ms.map((m) => m.rect.left)), r: Math.max(...ms.map((m) => m.rect.right)), t: Math.min(...ms.map((m) => m.rect.top)), b: Math.max(...ms.map((m) => m.rect.bottom)) };
      if (Math.abs((ext.l + ext.r) / 2 - (c.x + c.width / 2)) > 24 || Math.abs((ext.t + ext.b) / 2 - (c.y + c.height / 2)) > 24) bad.push(`the drawing is centred in the canvas ± 24 px (${JSON.stringify(ext)} in ${JSON.stringify(c)})`);
      // §22.4: the positions are layout()'s on the drawing area of the canvas's size, about its centre.
      const cam = await camera(page);
      assert.ok(cam?.width && cam?.height, 'graphCamera() gives the canvas size');
      const k = Math.max(1, Math.sqrt((1500 * n) / (cam!.width! * cam!.height!)));
      const size = { width: cam!.width!, height: cam!.height! };
      const area = k > 1 ? { width: Math.round(size.width * k), height: Math.round(size.height * k) } : size;
      const lay = await layoutInPage(page, await lastGraphResult(core as never), area, 'full');
      assert.equal(lay.error, null, 'layoutWithInfo in the page');
      const pos = await layoutPositions(page);
      const off = Object.keys(lay.positions).filter((key) => !pos[key] || Math.abs(pos[key].x - lay.positions[key].x) > 0.6 || Math.abs(pos[key].y - lay.positions[key].y) > 0.6);
      if (off.length) bad.push(`${off.length} positions aren't the layout's on the drawing area (${off.slice(0, 3).join(', ')})`);
      const z0 = cam!.zoom;
      const zoom = async () => (await camera(page))?.zoom ?? NaN;
      // The Graph tab has no zoom buttons (android-note-tabs): the zoom steps are the full-screen page's.
      if (where === 'page') {
      await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click();
      const z1 = await eventually(zoom, (z) => z > z0 * 1.1, 1500);
      if (!(z1 > z0 * 1.1)) bad.push(`Zoom in zooms (${z0} → ${z1})`);
      await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
      const z2 = await eventually(zoom, (z) => Math.abs(z - z0) <= 0.01, 1500);
      if (!(Math.abs(z2 - z0) <= 0.01)) bad.push(`Fit gives the first zoom again (${z0} → ${z2})`);
      }
      await page.close();
      const again = await open(browser, where, HUB.rozcestnik, depth, n, true);
      await sleep(300);
      const pos2 = await layoutPositions(again.page);
      const moved = Object.keys(pos).filter((key) => !pos2[key] || Math.abs(pos2[key].x - pos[key].x) > 0.01 || Math.abs(pos2[key].y - pos[key].y) > 0.01);
      if (moved.length) bad.push(`opened twice: ${moved.length} other positions`);
      await again.page.close();
      assert.deepEqual(bad, [], `AC-89, the phone's ${where}, Rozcestník at depth ${depth}`);
    });
  }
}
