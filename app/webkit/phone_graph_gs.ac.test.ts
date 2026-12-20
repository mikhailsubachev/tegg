// Slice GS, L5p (projects `phone-webkit`, `phone-chromium`): a shown name stays inside the canvas on the phone's graph
// page (docs/acceptance/graph-spread.md R276; FR-GRP-05 AC-21 (4)); docs/contracts/v1-graph.md §26.4. The desktop parts
// are in graph_gs.ac.test.ts; FR-GRP-01 AC-90's test went with slice GC (D-3440). Written from the criteria and the
// contract only (D-61); lookups go through `must`/`eventually` and node:assert (TS-I1).
//
// Reading: "the canvas" of the edge rule is the canvas `svg`'s box (§26.4).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { SMALL } from './phone-helpers';
import { graphLabels, type ScreenBox } from './graph-helpers';
import { P, canvasBox, eventually, graphSvg, markRects, must, nfc, openPhoneGraph, sleep, tapNode, waitNodes } from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const EDGE = 4; // LABEL_EDGE (D-3404)

async function svgBox(page: Page): Promise<ScreenBox> {
  const b = await (await must(graphSvg(page), 'the canvas svg')).first().boundingBox();
  assert.ok(b, 'the canvas svg has a box');
  return { l: b!.x, t: b!.y, r: b!.x + b!.width, b: b!.y + b!.height };
}
const fmt = (x: ScreenBox | null | undefined) => (x ? `{l ${x.l.toFixed(1)}, t ${x.t.toFixed(1)}, r ${x.r.toFixed(1)}, b ${x.b.toFixed(1)}}` : 'null');

// ================================================================================================ FR-GRP-05 AC-21 (4)

test('fr_grp_05_ac21_shown_names_stay_inside_the_canvas_phone', async ({ browser, browserName }) => {
  test.setTimeout(120_000);
  const page = await browser.newPage({ viewport: SMALL, hasTouch: true, isMobile: browserName === 'chromium' });
  await openPhoneGraph(page, P.rozcestnik, { hub: true, graph: { depth: 1 }, viewport: SMALL });
  await waitNodes(page, 41, 8000);
  await sleep(300);
  const centre = nfc(P.rozcestnik);
  const dots = (await markRects(page)).filter((m) => m.key !== centre);
  assert.equal(dots.length, 40, 'setup: 40 dots besides the centre');
  const rightmost = dots.reduce((a, b) => (b.rect.right > a.rect.right ? b : a));
  await tapNode(page, rightmost.key);
  const l = await eventually(async () => (await graphLabels(page, canvasBox(page))).find((x) => x.k === rightmost.key) ?? null, (x) => x?.shown === 'true' && !!x.box, 2000);
  assert.equal(l?.shown, 'true', `the tapped rightmost dot ${rightmost.key} shows its label`);
  await sleep(200);
  const lb = (await graphLabels(page, canvasBox(page))).find((x) => x.k === rightmost.key)?.box ?? null;
  const c = await svgBox(page);
  const bad: string[] = [];
  if (!lb) bad.push('the label has a box');
  else {
    if (lb.l < c.l + EDGE - 0.5) bad.push(`the label ${fmt(lb)} lies ≥ 4 px inside the canvas's left edge ${c.l.toFixed(1)}`);
    if (lb.r > c.r - EDGE + 0.5) bad.push(`the label ${fmt(lb)} lies ≥ 4 px inside the canvas's right edge ${c.r.toFixed(1)}`);
    if (lb.b > c.b - EDGE + 0.5) bad.push(`the label ${fmt(lb)} lies ≥ 4 px inside the canvas's bottom ${c.b.toFixed(1)}`);
  }
  // The case is one the rule has to act on: the label was moved (§26.4's inner group has a transform).
  const tr = await canvasBox(page).locator(`[data-graph-node][data-path="${rightmost.key}"] [data-graph-label] > [data-label-shift]`).first().getAttribute('transform', { timeout: 1000 }).catch(() => null);
  if (!tr) bad.push(`the rightmost dot's unmoved label would leave the canvas, so it is moved (g[data-label-shift] has a transform; got ${JSON.stringify(tr)})`);
  assert.deepEqual(bad, [], 'R276 Name inside the canvas on the phone: the tapped rightmost dot\'s name lies 4 px inside the canvas (FR-GRP-05 AC-21 (4))');
  await page.close();
});
