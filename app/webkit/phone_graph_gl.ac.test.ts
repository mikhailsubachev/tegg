// Slice GL, L5p (projects `phone-webkit`, `phone-chromium`): the phone's graph page draws the new layout
// (docs/acceptance/graph.md part six, R257…R259; FR-GRP-01 AC-74 (1), AC-75 at the phone's sizes, AC-77 (b), (c), (4),
// AC-80). Interface docs/contracts/v1-graph.md §21.6, §21.7 and docs/contracts/android-graph.md §8.3 (a node's
// `translate(x y)` is its layout point minus half the canvas size), §14.1 (`graphCamera()` gives the canvas size).
// The phone passes the full view's options with margin 24 (D-2947) and cap 1,000 (slice GT, D-3141). Positions are compared with the app's
// own `buildModel` + `layoutWithInfo` run in the same page on the result the fake core answered (so labels are measured
// with the same font, ± 0.01), never with fixed positions. Sizes: 412 × 915 (the projects' phone), 360 × 800 and the
// landscape 915 × 412. Written from the ACs and the contracts only (D-61); every lookup is asserted (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { GL, closestGap, lastGraphResult, layoutInPage, markBoxes, ringFit, withHubs, writePristav, type LaidOut } from './graph-helpers';
import { P, camera, canvasBox, graphSvg, layoutPositions, markRects, must, nfc, nodeKeys, eventually, openPhoneGraph, sleep, waitNodes, type GraphPhoneHandle } from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

type Pt = { x: number; y: number };
const D = GL.d;
const SIZES = [{ width: 412, height: 915 }, { width: 360, height: 800 }, { width: 915, height: 412 }] as const;
const near = (a: Pt | undefined, b: Pt | undefined, tol: number) => !!a && !!b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
const ringMinOf = (s: { width: number; height: number }) => Math.min(140, Math.max(90, 0.25 * Math.min(s.width, s.height)));

async function openAt(page: Page, vp: { width: number; height: number }, centre: string, depth: 1 | 2, n: number): Promise<GraphPhoneHandle> {
  await page.setViewportSize(vp);
  const core = await openPhoneGraph(page, centre, { graph: { depth } as never, edit: (f) => { withHubs(f); writePristav(f); } });
  if (n) await waitNodes(page, n, 8000);
  else await eventually(() => nodeKeys(page), (k) => k.length > 14, 8000);
  await sleep(300);
  return core;
}
/** The app's fresh layout of the drawn result at the canvas size `graphCamera()` reports. */
async function freshOf(page: Page, core: GraphPhoneHandle): Promise<{ lay: LaidOut; size: { width: number; height: number } }> {
  const cam = await camera(page);
  assert.ok(cam && cam.width && cam.height, 'graphCamera() gives the canvas size');
  const size = { width: cam!.width!, height: cam!.height! };
  return { lay: await layoutInPage(page, await lastGraphResult(core as never), size, 'full'), size };
}
/** The drawn positions equal the fresh layout's (± 0.01) and the svg reports its fill and hub mode (§21.6). */
async function drawnIsFresh(name: string, page: Page, core: GraphPhoneHandle): Promise<{ bad: string[]; lay: LaidOut; size: { width: number; height: number } }> {
  const bad: string[] = [];
  const { lay, size } = await freshOf(page, core);
  if (lay.error || !lay.info) return { bad: [`${name}: layoutWithInfo in the page (${lay.error})`], lay, size };
  const got = await layoutPositions(page);
  const off = Object.keys(lay.positions).filter((k) => !near(got[k], lay.positions[k], 0.01));
  if (off.length) bad.push(`${name}: the drawn positions are the layout's (± 0.01): ${off.slice(0, 3).join(', ')}`);
  const svg = graphSvg(page).first();
  const fill = await svg.getAttribute('data-layout-fill').catch(() => null);
  const hub = await svg.getAttribute('data-hub-mode').catch(() => null);
  if (fill !== lay.info.fill) bad.push(`${name}: svg[data-layout-fill] "${lay.info.fill}" (got ${fill})`);
  if (hub !== (lay.info.hubMode ? 'on' : 'off')) bad.push(`${name}: svg[data-hub-mode] "${lay.info.hubMode ? 'on' : 'off'}" (got ${hub})`);
  // AC-80: every mark inside the canvas with a 24 px margin.
  const box = (await canvasBox(page).first().boundingBox())!;
  const out = (await markRects(page)).filter((m) => m.rect.left < box.x + 24 - 0.5 || m.rect.top < box.y + 24 - 0.5 || m.rect.right > box.x + box.width - 24 + 0.5 || m.rect.bottom > box.y + box.height - 24 + 0.5).map((m) => m.key);
  if (out.length) bad.push(`${name}: every mark inside the canvas with a 24 px margin (${out.slice(0, 3).join(', ')})`);
  const gap = closestGap(await markBoxes(page, canvasBox(page)));
  if (gap.gap < 2 - 0.01) bad.push(`${name}: no two marks closer than 2 px (${gap.gap.toFixed(2)} ${gap.pair})`);
  return { bad, lay, size };
}

for (const vp of SIZES) {
  const tag = `${vp.width}x${vp.height}`;

  const portrait = vp.width < vp.height; // AC-74 (1), AC-75 and AC-77 name 412 × 915 and 360 × 800; AC-80 adds 915 × 412

  if (portrait) test(`fr_grp_01_ac74_small_graphs_keep_a_natural_size_phone_${tag}`, async ({ page }) => {
    test.setTimeout(120_000);
    const core = await openAt(page, vp, GL.tri, 1, 4);
    const { bad, lay, size } = await drawnIsFresh(`Tři sousedé d1 (${tag})`, page, core);
    const want = ringMinOf(size);
    const pos = await layoutPositions(page);
    const fit = ringFit(pos, GL.tri, [GL.balkon, GL.pud, GL.sklep]);
    if (Math.abs(fit.rx - want) > 1 || Math.abs(fit.ry - want) > 1 || fit.worst > 1) bad.push(`(1) Balkon, Půda, Sklep at −90°, 30°, 150° on a circle of radius ringMin ${want} (± 1): ${JSON.stringify(fit)}`);
    if (!lay.info?.ring || Math.abs(lay.info.ring.r - want) > 0.5) bad.push(`(1) the layout reports the natural radius ringMin ${want} (${JSON.stringify(lay.info?.ring)})`);
    assert.deepEqual(bad, [], `AC-74 (1) on the phone at ${tag}`);
  });

  if (portrait) test(`fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts_phone_${tag}`, async ({ page }) => {
    test.setTimeout(240_000);
    const bad: string[] = [];
    for (const [name, centre, depth, n] of [['Plán d1', P.plan, 1, 10], ['Den d2', P.den, 2, 11], ['Domácnost d1', GL.domacnost, 1, 8], ['Přístav d1', GL.pristav, 1, 12], ['Plán d2', P.plan, 2, 0]] as const) {
      const core = await openAt(page, vp, centre, depth, n);
      const r = await drawnIsFresh(`${name} (${tag})`, page, core);
      bad.push(...r.bad);
      const info = r.lay.info;
      if (n && info) {
        if (!info.ring) bad.push(`${name} (${tag}): info.ring for a ring graph`);
        else {
          const lo = Math.min(info.ring.rx, info.ring.ry), hi = Math.max(info.ring.rx, info.ring.ry);
          if (hi > 1.4 * lo + 1 && Math.abs(lo - (info.ring.rx <= info.ring.ry ? info.ring.capX : info.ring.capY)) > 1) bad.push(`${name} (${tag}): past 1.4 only with the shorter radius at its cap (${JSON.stringify(info.ring)})`);
          const fit = ringFit(await layoutPositions(page), centre, info.ring.slots);
          if (fit.worst > 1) bad.push(`${name} (${tag}): the depth-1 marks on the reported ellipse (± 1)`);
        }
        if (info.fill !== 'none') bad.push(`${name} (${tag}): fill 'none' for a ring (got ${info.fill})`);
      }
      if (!n && info && !['capped', 'room'].includes(info.fill)) bad.push(`${name} (${tag}): a force layout's fill 'capped' or 'room' (got ${info.fill})`);
      await page.goto('about:blank');
    }
    assert.deepEqual(bad, [], `AC-75 at the phone's size ${tag}`);
  });

  if (portrait) test(`fr_grp_01_ac77_hubs_keep_apart_phone_${tag}`, async ({ page }) => {
    test.setTimeout(120_000);
    const core = await openAt(page, vp, GL.domacnost, 2, 47);
    const { bad, lay } = await drawnIsFresh(`Domácnost d2 (${tag})`, page, core);
    if (!lay.info?.hubMode) bad.push('hub mode on');
    const pts = await layoutPositions(page);
    const at = (n: string) => pts[nfc(D(n))] ?? { x: NaN, y: NaN };
    const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    for (const h of GL.hubs) for (let i = 1; i <= GL.leaves[h]; i++) {
      const leaf = `${h} ${String(i).padStart(2, '0')}`;
      const other = GL.hubs.filter((x) => x !== h).find((x) => !(dist(at(leaf), at(x)) > dist(at(leaf), at(h))));
      if (other) bad.push(`(b) ${leaf} nearer ${other} than ${h}`);
    }
    const zk = dist(at('Zahrada'), at('Kuchyně')), dg = dist(at('Dílna'), at('Garáž'));
    if (!(dist(at('Bylinky'), at('Zahrada')) < zk && dist(at('Bylinky'), at('Kuchyně')) < zk)) bad.push('(c) Bylinky between Zahrada and Kuchyně');
    if (!(dist(at('Nářadí'), at('Dílna')) < dg && dist(at('Nářadí'), at('Garáž')) < dg)) bad.push('(c) Nářadí between Dílna and Garáž');
    const t = ['Knihovna', 'Dílna', 'Garáž'];
    const closest = Math.min(dist(at(t[0]), at(t[1])), dist(at(t[0]), at(t[2])), dist(at(t[1]), at(t[2])));
    for (const h of t) if (!(dist(at('Katalog'), at(h)) < closest)) bad.push(`(c) Katalog nearer ${h} than the closest two of the three`);
    const c = pts[nfc(GL.domacnost)];
    const order = ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map((x) => at(x));
    if (!near(c, { x: 0, y: 0 }, 0.5)) bad.push(`(4) the centre at the canvas's centre (${JSON.stringify(c)})`);
    if (!(Math.abs(order[0].x - (c?.x ?? 0)) <= 1 && order[0].y < (c?.y ?? 0))) bad.push('(4) Dílna directly above the centre');
    const a0 = Math.atan2(order[0].y - (c?.y ?? 0), order[0].x - (c?.x ?? 0));
    const rel = order.map((p) => ((((Math.atan2(p.y - (c?.y ?? 0), p.x - (c?.x ?? 0)) - a0) * 180) / Math.PI) + 360) % 360);
    for (let i = 1; i < rel.length; i++) if (!(rel[i] > rel[i - 1])) bad.push(`(4) the hub ring clockwise Dílna, Knihovna, Zahrada, Garáž, Kuchyně (${rel.map((v) => v.toFixed(1)).join(', ')})`);
    assert.deepEqual(bad, [], `AC-77 (b), (c), (4) on the phone at ${tag}`);
  });

  test(`fr_grp_01_ac80_phone_draws_the_new_layout_${tag}`, async ({ page }) => {
    test.setTimeout(120_000);
    const bad: string[] = [];
    // AC-80's graphs: positions equal the layout's for the canvas size (± 0.01), every mark inside 24 px, and
    // Tři sousedé on a circle of radius ringMin (103, 90, 90).
    for (const [centre, depth, n] of [[GL.tri, 1, 4], [GL.domacnost, 1, 8], [GL.domacnost, 2, 47], [P.plan, 1, 10], [P.plan, 2, 0], [GL.pristav, 1, 12]] as const) {
      const core = await openAt(page, vp, centre, depth, n);
      const r = await drawnIsFresh(`${centre} d${depth} (${tag})`, page, core);
      bad.push(...r.bad);
      if (centre === GL.pristav && r.lay.info && !r.lay.info.hubMode) bad.push(`${centre} d${depth}: hub mode on (Kotva and Maják heavy)`);
      if (centre === GL.tri) {
        const want = ringMinOf(r.size);
        const fit = ringFit(await layoutPositions(page), GL.tri, [GL.balkon, GL.pud, GL.sklep]);
        if (Math.abs(fit.rx - want) > 1 || Math.abs(fit.ry - want) > 1 || fit.worst > 1) bad.push(`Tři sousedé (${tag}): a circle of radius ringMin ${want} (± 1): ${JSON.stringify(fit)}`);
      }
      const cam = await camera(page);
      if (!cam || cam.zoom > 1 + 1e-9) bad.push(`${centre} d${depth} (${tag}): the first paint at most 100 % (${cam?.zoom})`);
      await must(graphSvg(page), 'the graph svg');
      await page.goto('about:blank');
    }
    assert.deepEqual(bad, [], `AC-80: the phone draws the new layout at ${tag}`);
  });
}
