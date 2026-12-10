// Slice GP, L5 (WebKit + fake core): the layout's room (docs/acceptance/graph.md part five R254): FR-GRP-01 AC-69 (the
// fill), AC-70 (the ring on an ellipse), AC-71 (room for the labels), AC-72 (seeded per size, relaid on resize); FR-GRP-05
// AC-13 (every label up to 30 nodes in the full view), AC-14 (every depth-1 label in the panel at 288 px). Interface
// docs/contracts/v1-graph.md §20.6, §20.9 (`svg[data-zoom]`, `svg[data-layout-size]`, `g[data-graph-node]`'s
// `translate(x y)` in layout units, the `graph-ready` and `graph-relayout` marks). Fixture tests/fixtures/vaults/graph,
// the hub (make-hub.mjs) and the runtime set Třicítka (`writeTricitka`). Written from the ACs and the contract only (D-61).
// Every lookup goes through `must`/`seen` and node:assert, so a missing element is an AssertionError (TS-I1).
//
// RT: AC-70's "one rx and one ry (± 1 px, layout units)" is measured from the depth-1 nodes' `translate(x y)` with the
// centre's at (0, 0): rx = |x| of the node at θ = 0° or 180° when there is one, else solved from two nodes; the test fits
// rx, ry by least squares on x = rx·cos θk, y = ry·sin θk and checks every node within 1 px of the fitted ellipse point.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  CUT, P, TRICITKA, boxesHit, canvasRect, click, clickNode, depthBtn, drawnKeys, eventually, fillOnScreen, fitBtn, graphLabels, graphVault, labelInvariants, layoutPoints,
  layoutSizeOf, markCount, must, nfc, openGraph, previewOf, screenBoxes, seen, sleep, typeBox, waitDrawn, writeCutNotes, writeTricitka, zoomOf, type FakeCoreHandle,
} from './graph-helpers';
import { graphPanel, openPanel, startPanel } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

const HUB = { paprsek: 'Pages/Hub/Paprsek 01.md', uzel: 'Pages/Hub/Uzel 01-a.md' } as const;
/** R121's order for Plán at depth 1, clockwise from the top (AC-70 (1)). */
const RING_PLAN = [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol].map(nfc);
const vaultAll = () => graphVault({ hub: true, edit: (f) => { writeTricitka(f); writeCutNotes(f); } });

/** Least-squares rx, ry for points on (rx cos θk, ry sin θk) around (0, 0); and the worst distance from them. */
function ellipseFit(pts: { x: number; y: number }[], n = pts.length) {
  const th = pts.map((_, k) => (-90 + (k * 360) / n) * (Math.PI / 180));
  const cx = th.map(Math.cos), sy = th.map(Math.sin);
  const sc = cx.reduce((a, c) => a + c * c, 0), ss = sy.reduce((a, s) => a + s * s, 0);
  const rx = sc > 1e-9 ? pts.reduce((a, p, k) => a + p.x * cx[k], 0) / sc : NaN;
  const ry = ss > 1e-9 ? pts.reduce((a, p, k) => a + p.y * sy[k], 0) / ss : NaN;
  const worst = Math.max(...pts.map((p, k) => Math.hypot(p.x - (Number.isNaN(rx) ? 0 : rx) * cx[k], p.y - (Number.isNaN(ry) ? 0 : ry) * sy[k])));
  return { rx, ry, worst };
}
/** Positions relative to the centre's. */
async function rel(page: Page, centre: string, at?: ReturnType<typeof graphPanel>) {
  const pts = await layoutPoints(page, at);
  const c = pts[nfc(centre)];
  assert.ok(c, `the centre ${centre} is drawn`);
  return Object.fromEntries(Object.entries(pts).map(([k, p]) => [k, { x: p.x - c.x, y: p.y - c.y }]));
}

type Case = { centre: string; depth: 1 | 2 | 3; n?: number; edit?: 'dve' | 'kratke' };
const FULL_FILL: Case[] = [
  { centre: P.plan, depth: 1, n: 10 }, { centre: P.plan, depth: 2, n: 19 }, { centre: P.plan, depth: 3, n: 22 }, { centre: P.fUcty, depth: 2, n: 14 }, { centre: P.den, depth: 2, n: 11 },
  { centre: P.rozpocet, depth: 1, n: 7 }, { centre: HUB.paprsek, depth: 1, n: 5 }, { centre: HUB.uzel, depth: 1, n: 17 }, { centre: HUB.uzel, depth: 2, n: 21 },
  { centre: TRICITKA.centre, depth: 1, n: 30 }, { centre: P.rozcestnik, depth: 1, n: 41 }, { centre: P.rozcestnik, depth: 2 },
];
const PANEL_FILL: Case[] = [
  { centre: P.plan, depth: 1, n: 10 }, { centre: P.plan, depth: 2, n: 19 }, { centre: P.plan, depth: 3, n: 22 }, { centre: P.rozpocet, depth: 1, n: 7 },
  { centre: HUB.uzel, depth: 1, n: 17 }, { centre: HUB.uzel, depth: 2, n: 21 }, { centre: P.rozcestnik, depth: 1, n: 41 },
];
const FULL_LABELS: Case[] = [
  { centre: P.plan, depth: 1, n: 10 }, { centre: P.plan, depth: 2, n: 19 }, { centre: P.plan, depth: 3, n: 22 }, { centre: P.plan, depth: 1, n: 11, edit: 'dve' },
  { centre: P.plan, depth: 2, n: 20, edit: 'kratke' }, { centre: P.fUcty, depth: 1 }, { centre: P.fUcty, depth: 2, n: 14 }, { centre: P.den, depth: 1, n: 3 },
  { centre: P.den, depth: 2, n: 11 }, { centre: P.rozpocet, depth: 1, n: 7 }, { centre: HUB.paprsek, depth: 1, n: 5 }, { centre: HUB.uzel, depth: 1, n: 17 },
  { centre: HUB.uzel, depth: 2, n: 21 }, { centre: TRICITKA.centre, depth: 1, n: 30 },
];
const PANEL_LABELS: Case[] = [
  { centre: P.plan, depth: 1, n: 10 }, { centre: P.plan, depth: 2, n: 19 }, { centre: P.plan, depth: 3, n: 22 }, { centre: P.rozpocet, depth: 1, n: 7 },
  // RT: R254's `#účty` at depth 2 is left out here: the right panel isn't shown on `tag/<key>` (D-127, D-1040), so the
  // panel can't be centred on a tag.
  { centre: P.den, depth: 2, n: 11 }, { centre: HUB.paprsek, depth: 1, n: 5 }, { centre: HUB.uzel, depth: 1, n: 17 }, { centre: HUB.uzel, depth: 2, n: 21 },
];
const label = (c: Case) => `${c.centre} d${c.depth}${c.edit ? ` (${c.edit})` : ''}`;
/** The vault for a case: the hub only for its centres, Třicítka only for its centre, Dvě otázky or Krátké eseje only when
 *  the case names it. */
const HUB_CENTRES: string[] = [HUB.paprsek, HUB.uzel, P.rozcestnik];
const vaultFor = (c: Case) => graphVault({
  hub: HUB_CENTRES.includes(c.centre),
  edit: (f) => {
    if (c.centre === TRICITKA.centre) writeTricitka(f);
    if (c.edit) { const all: Record<string, string> = {}; writeCutNotes(all); const k = nfc(c.edit === 'dve' ? CUT.dve : CUT.kratke); f[k] = all[k]; }
  },
});
async function full(page: Page, c: Case): Promise<FakeCoreHandle> {
  const core = await openGraph(page, c.centre, { vault: vaultFor(c), graph: { depth: c.depth } });
  if (c.n) await waitDrawn(page, c.n, 6000);
  else await eventually(() => drawnKeys(page), (k) => k.length > 0, 6000);
  await sleep(150);
  return core;
}
async function panel(page: Page, c: Case, width = 288): Promise<FakeCoreHandle> {
  // A daily note's panel shows on `daily/<date>`; every other centre on its note.
  let core: FakeCoreHandle;
  const daily = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/.exec(c.centre);
  if (daily) {
    core = await startPanel(page, `daily/${daily[1]}`, { vault: vaultFor(c), panel: { depth: c.depth }, width });
    await must(graphPanel(page), `${c.centre}: the panel`, 8000);
  } else core = await openPanel(page, c.centre, { vault: vaultFor(c), panel: { depth: c.depth }, width });
  if (c.n) await waitDrawn(page, c.n, 6000, graphPanel(page));
  else await eventually(() => drawnKeys(page, graphPanel(page)), (k) => k.length > 0, 6000);
  await sleep(150);
  return core;
}
function centreAtCanvasCentre(c: { l: number; t: number; r: number; b: number } | null, m: { l: number; t: number; r: number; b: number } | null | undefined, what: string) {
  assert.ok(c && m, `${what}: the canvas and the centre's mark`);
  const dx = (m!.l + m!.r) / 2 - (c!.l + c!.r) / 2, dy = (m!.t + m!.b) / 2 - (c!.t + c!.b) / 2;
  assert.ok(Math.abs(dx) <= 0.5 && Math.abs(dy) <= 0.5, `${what}: the centre's mark at the canvas's centre (± 0.5 px): ${dx.toFixed(2)}, ${dy.toFixed(2)}`);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-69

test('fr_grp_01_ac69_drawing_fills_the_canvas', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  for (const c of FULL_FILL) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await full(p, c);
    const f = await fillOnScreen(p, 24);
    if (!(f.width >= 0.8 && f.height >= 0.8 && f.inside)) bad.push(`full ${label(c)}: ${f.width.toFixed(2)} × ${f.height.toFixed(2)}, outside ${JSON.stringify(f.outside.slice(0, 3))}`);
    await p.close();
  }
  for (const w of [240, 288, 480]) {
    for (const c of PANEL_FILL) {
      const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
      await panel(p, c, w);
      const f = await fillOnScreen(p, 12, graphPanel(p));
      // D-2939 BP-20: in the panel up to 288 px wide, a ring-only graph (the centre and its depth-1 ring) fills ≥ 75 % of
      // the width; the height stays ≥ 80 %.
      const ringOnly = w <= 288 && c.depth === 1;
      if (w < 288) {
        // D-2937 BP-3: below 288 px the fill binds the height only: ≥ 80 % of the height, inside the margin vertically
        // (and, for a ring-only graph, ≥ 75 % of the width, D-2939).
        const cr = f.canvas, u = f.union;
        const vInside = !!cr && !!u && u.t >= cr.t + 12 - 0.5 && u.b <= cr.b - 12 + 0.5;
        if (!(f.height >= 0.8 && vInside)) bad.push(`panel ${w} ${label(c)}: height ${f.height.toFixed(2)} (BP-3), inside vertically ${vInside}`);
        if (ringOnly && !(f.width >= 0.75)) bad.push(`panel ${w} ${label(c)}: ring-only width ${f.width.toFixed(2)} (< 0.75, D-2939)`);
      } else if (!(f.width >= (ringOnly ? 0.75 : 0.8) && f.height >= 0.8 && f.inside)) bad.push(`panel ${w} ${label(c)}: ${f.width.toFixed(2)} × ${f.height.toFixed(2)} (width ≥ ${ringOnly ? 0.75 : 0.8}), outside ${JSON.stringify(f.outside.slice(0, 3))}`);
      await p.close();
    }
  }
  assert.deepEqual(bad, [], 'the union covers ≥ 80 % × 80 % (≥ 75 % of the width for a ring-only graph in the panel up to 288 px, D-2939) and lies inside with the fit margin (R254)');
});

test('fr_grp_01_ac69_drawing_fills_the_canvas_four_or_fewer', async ({ page, browser }) => {
  // Den at depth 1 (3 nodes): on the ellipse, with radii as for 5 or more (the depth-1 footprints and the canvas).
  await full(page, { centre: P.den, depth: 1, n: 3 });
  const r = await rel(page, P.den);
  const pts = [r[nfc(P.plan)], r[nfc(P.nakup)]];
  assert.ok(pts[0] && pts[1], 'Plán and Nákup are drawn');
  const fit = ellipseFit(pts);
  assert.ok(fit.worst <= 1, `Den: the neighbours on one ellipse (± 1 px): ${JSON.stringify(fit)}`);
  // RT: "the radii are those R254's ring rule gives" is checked in L1 against `ringRadii`; here as its consequence: with no
  // deeper node the ring takes the canvas's height less the margin and the footprint, so ry ≥ 60 % of half the canvas.
  const cd = await canvasRect(page);
  const half = cd ? (cd.b - cd.t) / 2 / ((await zoomOf(page)) || 1) : NaN;
  assert.ok(fit.ry >= 0.6 * half, `Den: ry follows the canvas (${fit.ry} ≥ 0.6 × ${half})`);
  // Graf at depth 1 (2 nodes): on the ellipse too, and the same rx/ry rule (radii don't depend on the count).
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await full(p2, { centre: P.graf, depth: 1, n: 2 });
  const r2 = await rel(p2, P.graf);
  const other = Object.entries(r2).find(([k]) => k !== nfc(P.graf))![1];
  assert.ok(Math.abs(other.x) <= 1 && other.y < 0, `Graf: its one neighbour at θ = −90° (top): ${JSON.stringify(other)}`);
  const c = await canvasRect(p2);
  assert.ok(c && Math.abs(other.y) >= 0.6 * ((c.b - c.t) / 2) / ((await zoomOf(p2)) || 1), `Graf: the radius follows the canvas, not the count: ${other.y}`);
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-70

test('fr_grp_01_ac70_ring_on_an_ellipse', async ({ page, browser }) => {
  test.setTimeout(600_000);
  // (1), (2) full view: one rx, one ry, rx > ry
  await full(page, { centre: P.plan, depth: 1, n: 10 });
  const r = await rel(page, P.plan);
  const fit = ellipseFit(RING_PLAN.map((k) => r[k] ?? { x: NaN, y: NaN }));
  assert.ok(fit.worst <= 1, `(1) the 9 depth-1 centres on one ellipse in R121's order (± 1 px): ${JSON.stringify(fit)}`);
  assert.ok(fit.rx > fit.ry, `(2) in the full view rx > ry: ${fit.rx} vs ${fit.ry}`);
  // (2) the panel at 288 px: ry > rx
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await panel(p2, { centre: P.plan, depth: 1, n: 10 });
  const r2 = await rel(p2, P.plan, graphPanel(p2));
  const f2 = ellipseFit(RING_PLAN.map((k) => r2[k] ?? { x: NaN, y: NaN }));
  assert.ok(f2.worst <= 1 && f2.ry > f2.rx, `(2) in the panel the ring holds with ry > rx: ${JSON.stringify(f2)}`);
  await p2.close();
  // (3) depth 2 with Tags hidden (14 nodes): 7 on the ellipse, the deeper ones outside
  const p3 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await openGraph(p3, P.plan, { graph: { depth: 2, hiddenTypes: ['tag'] } });
  await waitDrawn(p3, 14, 6000);
  const r3 = await rel(p3, P.plan);
  const d1 = [P.rozpocet, P.zapis, P.shrnuti, P.den, P.graf, P.recept, P.ukol].map(nfc);
  const f3 = ellipseFit(d1.map((k) => r3[k] ?? { x: NaN, y: NaN }));
  assert.ok(f3.worst <= 1, `(3) the 7 depth-1 nodes on an ellipse (θk = −90° + k·360°/7): ${JSON.stringify(f3)}`);
  for (const k of [P.jana, P.vydaje, P.petr, P.smlouva, P.bez, P.chybna].map(nfc)) {
    const q = r3[k];
    assert.ok(q && (q.x / f3.rx) ** 2 + (q.y / f3.ry) ** 2 > 1, `(3) ${k} lies outside the ellipse`);
  }
  await p3.close();
  // (4) Den at depth 1: Plán at −90°, Nákup at 90°
  const p4 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await full(p4, { centre: P.den, depth: 1, n: 3 });
  const r4 = await rel(p4, P.den);
  assert.ok(Math.abs(r4[nfc(P.plan)].x) <= 1 && r4[nfc(P.plan)].y < 0, `(4) Plán at θ = −90°: ${JSON.stringify(r4[nfc(P.plan)])}`);
  assert.ok(Math.abs(r4[nfc(P.nakup)].x) <= 1 && r4[nfc(P.nakup)].y > 0, `(4) Nákup at θ = 90°: ${JSON.stringify(r4[nfc(P.nakup)])}`);
  await p4.close();
  // (5) another program links Osamělá to Plán: the ring re-spaces to 10 at 36° on the same rx, ry
  const p5 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const core = await full(p5, { centre: P.plan, depth: 1, n: 10 });
  const r5a = await rel(p5, P.plan);
  const fa = ellipseFit(RING_PLAN.map((k) => r5a[k]));
  const text = (await core.files())[nfc(P.osamela)]!;
  await core.setFile(P.osamela, `${text}\nViz [[Plán čtvrtletí]].\n`);
  await waitDrawn(p5, 11, 2500);
  await sleep(400);
  const r5 = await rel(p5, P.plan);
  // D-2937 BP-10: the angles are measured on the ellipse, atan2(y/ry, x/rx) (the 9's fitted rx, ry), not the circle's.
  const ten = Object.entries(r5).filter(([k]) => k !== nfc(P.plan)).map(([, q]) => Math.atan2(q.y / fa.ry, q.x / fa.rx) * (180 / Math.PI)).sort((a, b) => a - b);
  const steps = ten.map((a, i) => ((i ? a - ten[i - 1] : a + 360 - ten[ten.length - 1]) + 360) % 360);
  assert.ok(ten.length === 10 && steps.every((s) => Math.abs(s - 36) <= 0.5), `(5) 10 at 36° steps: ${steps.map((s) => s.toFixed(1)).join(', ')}`);
  const radii = Object.entries(r5).filter(([k]) => k !== nfc(P.plan)).map(([, q]) => (q.x / fa.rx) ** 2 + (q.y / fa.ry) ** 2);
  assert.ok(radii.every((v) => Math.abs(v - 1) <= 0.02), `(5) on the same rx, ry: ${radii.map((v) => v.toFixed(3)).join(', ')}`);
  await p5.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-71

function roomProblems(boxes: Awaited<ReturnType<typeof screenBoxes>>, what: string): string[] {
  const out: string[] = [];
  for (const a of boxes) {
    if (a.shown && a.label) for (const b of boxes) if (b.k !== a.k && b.mark && boxesHit(a.label, b.mark)) out.push(`${what}: ${a.k}'s label meets ${b.k}'s mark`);
    for (const b of boxes) {
      if (a.k >= b.k) continue;
      if (a.shown && b.shown && a.label && b.label && boxesHit(a.label, b.label)) out.push(`${what}: labels ${a.k} and ${b.k} meet`);
      if (a.mark && b.mark) {
        const gx = Math.max(a.mark.l - b.mark.r, b.mark.l - a.mark.r), gy = Math.max(a.mark.t - b.mark.b, b.mark.t - a.mark.b);
        if (Math.max(gx, gy) < 2) out.push(`${what}: marks ${a.k} and ${b.k} closer than 2 px`);
      }
    }
  }
  return out;
}

test('fr_grp_01_ac71_spacing_leaves_room_for_labels', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  for (const c of FULL_LABELS) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await full(p, c);
    bad.push(...roomProblems(await screenBoxes(p), `full ${label(c)}`));
    // D-2937 BP-2: a tag centre (`#účty`) is a pill without a label; its node's key is `tag:<key>`, not its file's path.
    const centreKey = c.centre === P.fUcty ? nfc('tag:účty') : nfc(c.centre);
    const centre = (await screenBoxes(p)).find((b) => b.k === centreKey);
    try { centreAtCanvasCentre(await canvasRect(p), centre?.mark, `full ${label(c)}`); } catch (e) { bad.push(String((e as Error).message)); }
    await p.close();
  }
  for (const c of PANEL_LABELS) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await panel(p, c);
    bad.push(...roomProblems(await screenBoxes(p, graphPanel(p)), `panel ${label(c)}`));
    await p.close();
  }
  assert.deepEqual(bad, [], 'no shown label meets another mark, no two labels meet, marks ≥ 2 px apart, the centre at the canvas\'s centre');
});

test('fr_grp_01_ac71_spacing_leaves_room_for_labels_rozcestnik', async ({ page }) => {
  await full(page, { centre: P.rozcestnik, depth: 2 });
  const ls = await graphLabels(page);
  assert.deepEqual(labelInvariants(ls, [nfc(P.rozcestnik)]), [], 'FR-GRP-05 AC-10\'s invariants 1…3 hold');
  assert.ok(ls.find((l) => l.k === nfc(P.rozcestnik))?.shown === 'true', 'the centre\'s label is shown');
  centreAtCanvasCentre(await canvasRect(page), (await screenBoxes(page)).find((b) => b.k === nfc(P.rozcestnik))?.mark, 'Rozcestník d2');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-72

test('fr_grp_01_ac72_seeded_per_size_and_relaid_on_resize', async ({ browser }) => {
  test.setTimeout(600_000);
  // (1) two page loads at the same size: the same positions (± 0.01 px), full view and panel
  const runs: Record<string, { x: number; y: number }>[] = [];
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await full(p, { centre: P.plan, depth: 2, n: 19 });
    runs.push(await layoutPoints(p));
    await p.close();
  }
  const diff = (a: Record<string, { x: number; y: number }>, b: Record<string, { x: number; y: number }>) =>
    Object.keys(a).filter((k) => !b[k] || Math.abs(a[k].x - b[k].x) > 0.01 || Math.abs(a[k].y - b[k].y) > 0.01);
  assert.ok(Object.keys(runs[0]).length === 19, `setup: 19 positions (got ${Object.keys(runs[0]).length})`);
  assert.deepEqual(diff(runs[0], runs[1]), [], '(1) the full view: the same positions in two loads');
  const pr: Record<string, { x: number; y: number }>[] = [];
  for (let i = 0; i < 2; i++) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await panel(p, { centre: P.plan, depth: 2, n: 19 });
    pr.push(await layoutPoints(p, graphPanel(p)));
    await p.close();
  }
  assert.deepEqual(diff(pr[0], pr[1]), [], '(1) the panel at 288 px: the same positions');
  // a fresh render at 480 px, for (2)
  const p480 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await panel(p480, { centre: P.plan, depth: 2, n: 19 }, 480);
  const fresh480 = await layoutPoints(p480, graphPanel(p480));
  await p480.close();
  // (2) drag the panel's width from 288 to 480
  const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const core = await panel(page, { centre: P.plan, depth: 2, n: 19 });
  const g0 = (await core.graphCalls()).length;
  const sep = await must(page.getByRole('separator', { name: 'Resize panel', exact: true }), 'the separator `Resize panel`');
  const sb = (await sep.first().boundingBox())!;
  const offsets = async () => {
    const bs = await screenBoxes(page, graphPanel(page));
    const c = bs.find((b) => b.k === nfc(P.plan))?.mark;
    return Object.fromEntries(bs.filter((b) => b.mark).map((b) => [b.k, { x: (b.mark!.l + b.mark!.r) / 2 - (c ? (c.l + c.r) / 2 : 0), y: (b.mark!.t + b.mark!.b) / 2 - (c ? (c.t + c.b) / 2 : 0) }]));
  };
  const o0 = await offsets();
  await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
  await page.mouse.down();
  const moved: string[] = [];
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(sb.x + sb.width / 2 - (192 * i) / 8, sb.y + sb.height / 2);
    await sleep(40);
    const o = await offsets();
    for (const k of Object.keys(o0)) if (!o[k] || Math.abs(o[k].x - o0[k].x) > 0.5 || Math.abs(o[k].y - o0[k].y) > 0.5) moved.push(`${i}: ${k}`);
  }
  assert.deepEqual(moved.slice(0, 5), [], '(2) while the drag lasts no on-screen offset from the centre changes (± 0.5 px)');
  const r0 = await markCount(core, 'graph-relayout');
  await page.mouse.up();
  await sleep(100);
  assert.equal(await markCount(core, 'graph-relayout'), r0, '(2) no relayout before 150 ms (± 50)');
  await eventually(() => markCount(core, 'graph-relayout'), (n) => n > r0, 1000);
  await sleep(400);
  assert.deepEqual(await layoutSizeOf(page, graphPanel(page)).then((s) => s && Math.round(s.width)), 452, '(2) laid out for the 452 px canvas');
  assert.deepEqual(diff(await layoutPoints(page, graphPanel(page)), fresh480), [], '(2) the layout of a fresh render at 480 px (± 0.01)');
  const f = await fillOnScreen(page, 12, graphPanel(page));
  assert.ok(f.width >= 0.8 && f.height >= 0.8 && f.inside, `(2) AC-69 holds at 480 px: ${JSON.stringify(f)}`);
  assert.equal((await core.graphCalls()).length, g0, '(2) no graph_neighbourhood');
  // (5) positions are stored nowhere
  const st = JSON.stringify(await core.uiState());
  assert.ok(!/"(positions|x|y|camera|zoom|layout)"/.test(st), `(5) no position key in ui-state.json: ${st.slice(0, 200)}`);
  await page.close();
});

test('fr_grp_01_ac72_seeded_per_size_and_relaid_on_resize_window', async ({ page, browser }) => {
  // (3) Rozpočet selected with its popover open; the window resizes from 1,440 × 980 to 1,200 × 900
  const core = await full(page, { centre: P.plan, depth: 1, n: 10 });
  await clickNode(page, P.rozpocet);
  await must(previewOf(page, P.rozpocet), 'the popover');
  const r0 = await markCount(core, 'graph-relayout');
  await page.setViewportSize({ width: 1200, height: 900 });
  await eventually(() => markCount(core, 'graph-relayout'), (n) => n > r0, 1500);
  await sleep(450);
  assert.ok(await seen(previewOf(page, P.rozpocet), 500), '(3) the popover stays open');
  const m = (await page.locator(`[data-graph-node][data-path="${nfc(P.rozpocet)}"] [data-node-mark]`).first().boundingBox())!;
  const pb = (await previewOf(page, P.rozpocet).first().boundingBox())!;
  assert.ok(Math.abs(pb.x - (m.x + m.width) - 8) <= 1 || Math.abs(m.x - (pb.x + pb.width) - 8) <= 1, '(3) re-placed beside Rozpočet');
  // (4) reduced motion: at once; otherwise nothing moves 300 ms after the relayout starts
  const p2 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await p2.emulateMedia({ reducedMotion: 'reduce' });
  const c2 = await full(p2, { centre: P.plan, depth: 1, n: 10 });
  const r2 = await markCount(c2, 'graph-relayout');
  await p2.setViewportSize({ width: 1200, height: 900 });
  await eventually(() => markCount(c2, 'graph-relayout'), (n) => n > r2, 1500);
  const anims = await p2.evaluate(() => document.querySelector('[data-graph-canvas]')?.getAnimations({ subtree: true }).length ?? -1);
  assert.equal(anims, 0, '(4) reduce: getAnimations() is empty');
  await p2.close();
  const p3 = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  const c3 = await full(p3, { centre: P.plan, depth: 1, n: 10 });
  const r3 = await markCount(c3, 'graph-relayout');
  await p3.setViewportSize({ width: 1200, height: 900 });
  await eventually(() => markCount(c3, 'graph-relayout'), (n) => n > r3, 1500);
  await sleep(300);
  const a = await layoutPoints(p3);
  await sleep(100);
  const b = await layoutPoints(p3);
  assert.deepEqual(Object.keys(a).filter((k) => Math.abs(a[k].x - b[k].x) > 0.01 || Math.abs(a[k].y - b[k].y) > 0.01), [], '(4) no node still moving 300 ms after');
  await p3.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-13

test('fr_grp_05_ac13_every_label_up_to_thirty_nodes', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  for (const c of FULL_LABELS) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await full(p, c);
    const z = await zoomOf(p);
    if (Math.abs(z - 1) > 0.0005) bad.push(`${label(c)}: scale ${z}`);
    const hidden = (await graphLabels(p)).filter((l) => l.shown !== 'true').map((l) => l.k);
    if (hidden.length) bad.push(`${label(c)}: hidden labels ${JSON.stringify(hidden.slice(0, 4))}`);
    if (c.centre === TRICITKA.centre) {
      const texts = (await graphLabels(p)).filter((l) => l.k !== nfc(TRICITKA.centre)).map((l) => l.text).sort();
      const want = Array.from({ length: 29 }, (_, i) => TRICITKA.title(i + 1)).sort();
      if (JSON.stringify(texts) !== JSON.stringify(want)) bad.push(`Třicítka: labels uncut ${JSON.stringify(texts.slice(0, 3))}`);
    }
    if (c.edit === 'dve') {
      const t = (await graphLabels(p)).find((l) => l.k === nfc(CUT.dve))?.text;
      if (t !== 'Dvě otázky před rozho…') bad.push(`Dvě otázky: ${t}`);
    }
    await p.close();
  }
  assert.deepEqual(bad, [], 'scale exactly 1 and every label shown (R254 full-view target list)');
});

test('fr_grp_05_ac13_every_label_after_fit_and_depth_change', async ({ page }) => {
  await full(page, { centre: P.plan, depth: 1, n: 10 });
  await click(fitBtn(page), 'Fit to screen');
  await sleep(300);
  assert.equal(await zoomOf(page), 1, 'after Fit to screen: scale 1');
  assert.deepEqual((await graphLabels(page)).filter((l) => l.shown !== 'true').map((l) => l.k), [], 'every label shown after Fit');
  await click(depthBtn(page, 2), 'depth 2');
  await waitDrawn(page, 19, 4000);
  await sleep(300);
  assert.equal(await zoomOf(page), 1, 'after a depth change to Plán d2: scale 1');
  assert.deepEqual((await graphLabels(page)).filter((l) => l.shown !== 'true').map((l) => l.k), [], 'every label shown after the depth change');
  void typeBox;
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-14

test('fr_grp_05_ac14_every_depth_one_label_in_the_panel', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  for (const c of PANEL_LABELS) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await panel(p, c);
    const z = await zoomOf(p, graphPanel(p));
    if (Math.abs(z - 1) > 0.0005) bad.push(`${label(c)}: scale ${z}`);
    const boxes = await screenBoxes(p, graphPanel(p));
    // D-2938 BP-22: tag pills have no label (D-2850), so `tag:` nodes are left out.
    const notShown = boxes.filter((b) => !b.k.startsWith('tag:') && (b.depth === 1 || b.k === nfc(c.centre)) && !b.shown).map((b) => b.k);
    if (notShown.length) bad.push(`${label(c)}: depth-1 or centre labels hidden ${JSON.stringify(notShown.slice(0, 4))}`);
    if (c.centre === HUB.uzel && c.depth === 1 && boxes.filter((b) => b.depth === 1 && b.shown).length !== 16) bad.push(`Uzel 01-a d1: ${boxes.filter((b) => b.depth === 1 && b.shown).length} depth-1 labels shown, want 16`);
    await p.close();
  }
  assert.deepEqual(bad, [], 'at 288 px: scale exactly 1, every depth-1 label and the centre\'s shown (R254 panel target list)');
  void vaultAll;
});
