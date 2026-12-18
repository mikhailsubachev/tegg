// Slice GS, L5 (WebKit + fake core): dots take room for their mark only and a shown name stays inside the canvas
// (docs/acceptance/graph-spread.md R276; FR-GRP-01 AC-90 (5) in the side panel at 288 px, FR-GRP-05 AC-21 (2) and (3));
// docs/contracts/v1-graph.md §26.2 (`fillOnScreen` counts the marks and the shown labels only), §26.4 (each label's
// contents in an inner `<g data-label-shift="">`, `data-label-above="true"` on a label drawn above its mark). The phone's
// parts (AC-90 (5) at 360 × 800, AC-21 (4)) are in phone_graph_gs.ac.test.ts (the L5p projects). D-1164's rule:
// `preview.mode = click` stored. Written from the criteria and the contract only (D-61); every lookup goes through
// `must`/`seen`/`eventually` and node:assert (TS-I1).
//
// Readings: "the canvas" is the canvas `svg[role="group"]`'s box on screen (§26.4); the capped room on screen is R257's,
// from the `[data-graph-canvas]` box less the panel's 12 px margin (as graph_gp_layout's AC-69 check); a label's box is its
// text's box (`graphLabels`).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  P, canvasSvg, eventually, fillOnScreen, graphLabels, graphVault, labelOf, layoutPoints, must, nfc, nodeOf, openGraph, screenBoxes, sleep, waitDrawn,
  type ScreenBox, type Scope,
} from './graph-helpers';
import { graphPanel, openPanel } from './graph-panel-helpers';
import { nextFrame } from './graph-labels-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

const FX = { previewMode: 'click' as const };
const UZEL = 'Pages/Hub/Uzel 01-a.md';
const EDGE = 4; // LABEL_EDGE (D-3404)

/** R257's capped room on screen: the canvas less `m`, centred, the longer side cut to 1.4 × the shorter; below a 260 px
 *  canvas the room's height tall and that ÷ 1.4 wide. */
function cappedOnScreen(c: ScreenBox, m: number): ScreenBox {
  const W = c.r - c.l - 2 * m, H = c.b - c.t - 2 * m, cx = (c.l + c.r) / 2, cy = (c.t + c.b) / 2;
  let w = W, h = H;
  if (c.r - c.l < 260) w = H / 1.4; else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}
/** The canvas `svg`'s box on screen. */
async function svgBox(page: Page, at?: Scope): Promise<ScreenBox> {
  const b = await (await must(canvasSvg(page, at), 'the canvas svg')).first().boundingBox();
  assert.ok(b, 'the canvas svg has a box');
  return { l: b!.x, t: b!.y, r: b!.x + b!.width, b: b!.y + b!.height };
}
const fmt = (x: ScreenBox | null | undefined) => (x ? `{l ${x.l.toFixed(1)}, t ${x.t.toFixed(1)}, r ${x.r.toFixed(1)}, b ${x.b.toFixed(1)}}` : 'null');

// ================================================================================================ FR-GRP-01 AC-90 (5)

test('fr_grp_01_ac90_dots_take_room_for_their_mark_only', async ({ browser }) => {
  test.setTimeout(120_000);
  const bad: string[] = [];
  // The side panel at 288 px: Uzel 01-a at depth 1 (17 dots) and Rozcestník at depth 1 (41), at the first paint.
  for (const [centre, n] of [[UZEL, 17], [P.rozcestnik, 41]] as const) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await openPanel(p, centre, { ...FX, vault: graphVault({ hub: true }), panel: { depth: 1 }, width: 288 });
    const at = graphPanel(p);
    await waitDrawn(p, n, 8000, at);
    await sleep(300);
    const f = await fillOnScreen(p, 12, at);
    if (!f.canvas || !f.union) { bad.push(`${centre}: the canvas and the drawing`); await p.close(); continue; }
    const cap = cappedOnScreen(f.canvas, 12), u = f.union;
    const w = (u.r - u.l) / (cap.r - cap.l), h = (u.b - u.t) / (cap.b - cap.t);
    if (!(w >= 0.8 && h >= 0.8)) bad.push(`panel 288, ${centre} d1: the marks and shown labels cover ≥ 80 % of the capped room both ways (${w.toFixed(3)} × ${h.toFixed(3)}, union ${fmt(u)}, capped ${fmt(cap)}, canvas ${fmt(f.canvas)})`);
    await p.close();
  }
  assert.deepEqual(bad, [], 'R276 Fill in the side panel at 288 px (FR-GRP-01 AC-90 (5))');
});

// ================================================================================================ FR-GRP-05 AC-21 (2), (3)

test('fr_grp_05_ac21_shown_names_stay_inside_the_canvas', async ({ page }) => {
  test.setTimeout(120_000);
  // (2) The side panel at 288 px, Rozcestník at depth 1 (41 dots), click mode: the leftmost and the rightmost dot as
  // laid out; then the lowest dot after a pan of the empty canvas puts its mark 12 px above the canvas's bottom (the
  // drawing sits mid-height in R257's capped room, D-3403, so as laid out no name meets the bottom).
  await openPanel(page, P.rozcestnik, { ...FX, vault: graphVault({ hub: true }), panel: { depth: 1 }, width: 288 });
  const at = graphPanel(page);
  await waitDrawn(page, 41, 8000, at);
  await sleep(300);
  const centre = nfc(P.rozcestnik);
  const bad: string[] = [];
  const dots = async () => (await screenBoxes(page, at)).filter((b) => b.k !== centre && b.mark);
  const before = await layoutPoints(page, at);
  const canvasBefore = await svgBox(page, at);
  const tour = async (what: 'leftmost' | 'rightmost' | 'lowest', b: Awaited<ReturnType<typeof dots>>[number], boxes: Awaited<ReturnType<typeof dots>>) => {
    const m = b.mark!;
    await page.mouse.move((m.l + m.r) / 2 - 2, (m.t + m.b) / 2);
    await page.mouse.move((m.l + m.r) / 2, (m.t + m.b) / 2);
    await nextFrame(page);
    const l = await eventually(() => labelOf(page, b.k, at), (x) => x?.shown === 'true' && !!x.box, 1000);
    if (l?.shown !== 'true' || !l.box) { bad.push(`(2) ${what} ${b.k}: the hovered dot's label is shown`); }
    else {
      await sleep(100);
      const lb = (await labelOf(page, b.k, at))!.box!;
      const c = await svgBox(page, at);
      if (lb.l < c.l + EDGE - 0.5) bad.push(`(2) ${what} ${b.k}: the label ${fmt(lb)} lies ≥ 4 px inside the canvas's left edge ${c.l.toFixed(1)}`);
      if (lb.r > c.r - EDGE + 0.5) bad.push(`(2) ${what} ${b.k}: the label ${fmt(lb)} lies ≥ 4 px inside the canvas's right edge ${c.r.toFixed(1)}`);
      if (lb.b > c.b - EDGE + 0.5) bad.push(`(2) ${what} ${b.k}: the label ${fmt(lb)} lies ≥ 4 px inside the canvas's bottom ${c.b.toFixed(1)}`);
      // The case is one the rule has to act on: the label was moved (§26.4's inner group has a transform).
      const tr = await nodeOf(page, b.k, at).locator('[data-graph-label] > [data-label-shift]').first().getAttribute('transform').catch(() => null);
      if (!tr) bad.push(`(2) ${what} ${b.k}: its unmoved label would leave the canvas, so it is moved (g[data-label-shift] has a transform; got ${JSON.stringify(tr)})`);
      if (what === 'lowest') {
        const mk = (await screenBoxes(page, at)).find((x) => x.k === b.k)?.mark;
        if (!mk || lb.b > mk.t + 0.5) bad.push(`(2) lowest ${b.k}: its label ${fmt(lb)} lies above its mark ${fmt(mk)}`);
        const above = await nodeOf(page, b.k, at).locator('[data-graph-label]').first().getAttribute('data-label-above').catch(() => null);
        if (above !== 'true') bad.push(`(2) lowest ${b.k}: data-label-above="true" on its label (§26.4; got ${JSON.stringify(above)})`);
      }
    }
    // The pointer leaves: the label is hidden again and nothing else moved.
    const c0 = await svgBox(page, at);
    await page.mouse.move(c0.l + 3, c0.t + 3);
    const gone = await eventually(() => labelOf(page, b.k, at), (x) => x?.shown !== 'true', 1000);
    if (gone?.shown === 'true') bad.push(`(2) ${what} ${b.k}: the label is hidden after the pointer leaves`);
    const after = await layoutPoints(page, at);
    const moved = Object.keys(before).filter((k) => !after[k] || Math.abs(after[k].x - before[k].x) > 0.5 || Math.abs(after[k].y - before[k].y) > 0.5);
    if (moved.length || Object.keys(before).length !== 41) bad.push(`(2) ${what}: no mark moved (± 0.5 px; ${moved.length} moved: ${moved.slice(0, 3).join(', ')})`);
    const marksNow = await screenBoxes(page, at);
    const shifted = boxes.filter((x) => { const y = marksNow.find((z) => z.k === x.k)?.mark; return !y || Math.abs(y.l - x.mark!.l) > 0.5 || Math.abs(y.t - x.mark!.t) > 0.5; });
    if (shifted.length) bad.push(`(2) ${what}: no mark moved on screen (${shifted.length}: ${shifted.slice(0, 3).map((x) => x.k).join(', ')})`);
    const c2 = await svgBox(page, at);
    if (Math.abs(c2.l - canvasBefore.l) > 0.5 || Math.abs(c2.r - canvasBefore.r) > 0.5 || Math.abs(c2.b - canvasBefore.b) > 0.5) bad.push(`(2) ${what}: the canvas didn't change`);
  };
  const laid = await dots();
  assert.equal(laid.length, 40, 'setup: 40 dots besides the centre');
  await tour('leftmost', laid.reduce((a, b) => (b.mark!.l < a.mark!.l ? b : a)), laid);
  await tour('rightmost', laid.reduce((a, b) => (b.mark!.r > a.mark!.r ? b : a)), laid);
  // Pan the empty canvas (top-left corner, D-985) so the lowest mark's bottom is 12 px above the canvas's bottom.
  const c = await svgBox(page, at);
  const low0 = laid.reduce((a, b) => (b.mark!.b > a.mark!.b ? b : a));
  const dy = c.b - 12 - low0.mark!.b;
  assert.ok(dy > 0, `setup: the lowest mark ${fmt(low0.mark!)} lies more than 12 px above the canvas's bottom ${c.b.toFixed(1)}`);
  await page.mouse.move(c.l + 6, c.t + 6);
  await page.mouse.down(); await page.mouse.move(c.l + 6, c.t + 6 + dy, { steps: 8 }); await page.mouse.up();
  await sleep(200);
  const panned = await dots();
  const low = panned.find((x) => x.k === low0.k)!;
  assert.ok(low && Math.abs(c.b - 12 - low.mark!.b) <= 2, `setup: after the pan the lowest mark's bottom is 12 px above the canvas's bottom (${low ? fmt(low.mark!) : 'none'})`);
  await tour('lowest', low, panned);
  assert.deepEqual(bad, [], 'R276 Name inside the canvas: a hovered dot\'s name lies 4 px inside the canvas, the lowest above its mark (FR-GRP-05 AC-21 (2))');

  // (3) The full view at 1,440 × 980, Plán at depth 1 (tiles): no label is moved when it fits. Every label's contents sit
  // in an inner `g[data-label-shift]` with no translation, no label is drawn above its mark, and each text box equals
  // its box with the shift group's transform cleared (± 0.5 px), i.e. its box before GS.
  const p3 = await page.context().newPage();
  await openGraph(p3, P.plan, { ...FX, graph: { depth: 1 } });
  await waitDrawn(p3, 10, 6000);
  await sleep(300);
  const ls = await graphLabels(p3);
  assert.equal(ls.length, 10, '(3) setup: 10 labels (tiles)');
  const probe = await canvasSvg(p3).first().evaluate((svg) => ([...svg.querySelectorAll('[data-graph-node]')] as Element[]).map((g) => {
    const k = (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC');
    const lab = g.querySelector('[data-graph-label]');
    const inner = lab?.querySelector('g[data-label-shift]') ?? null;
    const t = (lab?.querySelector('text') ?? lab) as Element | null;
    const now = t ? t.getBoundingClientRect() : null;
    const tr = inner ? inner.getAttribute('transform') : null;
    let cleared: DOMRect | null = null;
    if (inner && t) { inner.removeAttribute('transform'); cleared = t.getBoundingClientRect(); if (tr !== null) inner.setAttribute('transform', tr); }
    return {
      k, hasLabel: !!lab, hasShift: !!inner, transform: tr, above: lab?.getAttribute('data-label-above') ?? null,
      now: now ? { l: now.left, t: now.top, r: now.right, b: now.bottom } : null, cleared: cleared ? { l: cleared.left, t: cleared.top, r: cleared.right, b: cleared.bottom } : null,
    };
  })).catch(() => []);
  const bad3: string[] = [];
  const noMove = (tr: string | null) => tr === null || tr.trim() === '' || /^translate\(\s*-?0(\.0+)?(?:[\s,]+-?0(\.0+)?)?\s*\)$/.test(tr.trim());
  assert.equal(probe.length, 10, '(3) setup: 10 drawn nodes');
  for (const x of probe) {
    if (!x.hasLabel) { bad3.push(`(3) ${x.k}: a [data-graph-label]`); continue; }
    if (!x.hasShift) bad3.push(`(3) ${x.k}: the label's contents sit in an inner g[data-label-shift] (§26.4)`);
    else if (!noMove(x.transform)) bad3.push(`(3) ${x.k}: the label is not moved (transform ${JSON.stringify(x.transform)})`);
    if (x.above === 'true') bad3.push(`(3) ${x.k}: the label is not drawn above its mark`);
    if (x.now && x.cleared && (['l', 't', 'r', 'b'] as const).some((s) => Math.abs(x.now![s] - x.cleared![s]) > 0.5)) bad3.push(`(3) ${x.k}: the label's box ${fmt(x.now)} equals its unshifted box ${fmt(x.cleared)}`);
  }
  assert.deepEqual(bad3, [], 'R276: a label inside the canvas is not moved (FR-GRP-05 AC-21 (3))');
  await p3.close();
});
