// Slice GL, L5 (WebKit + fake core): the graph's layout in the full view (1,440 × 980), the panel at 240, 288 and 480 px
// and the tall panel (400 px wide, canvas 372 × 1,250) (docs/acceptance/graph.md part six, R257…R259): FR-GRP-01 AC-74
// (1), (2), (5), AC-75 (1)…(6), AC-76 (5), AC-77 (1)…(6), AC-79 (1)…(5); FR-GRP-05 AC-16. Interface
// docs/contracts/v1-graph.md §21.6, §21.7 (`svg[data-layout-fill]`, `svg[data-hub-mode]`, the app's `buildModel` and
// `layoutWithInfo` run in the page through the built bundle's EXPOSED list, so labels are measured with the real font),
// §20.9 (`svg[data-layout-size]`, `svg[data-zoom]`, `g[data-graph-node]`'s `translate(x y)` in layout units with the
// canvas's centre at (0, 0)). Fixtures tests/fixtures/vaults/graph (the hub, Třicítka), the overlay graph-hubs and its
// runtime sets Souhvězdí and Přístav. D-1164's rule: `preview.mode = click` stored. Written from the ACs and the contract
// only (D-61); every lookup goes through `must`/`seen` and node:assert (TS-I1).
//
// Readings (reported as RT points): positions are the nodes' `translate(x y)` (layout units, the canvas's centre at
// (0, 0)); a ring's radii are AC-70's least-squares fit; R257's caps are computed here from the app's footprints
// (`room.ts footprint`, run in the page), the rest of R257 from the canvas size in `data-layout-size`. AC-79's "reload of
// the route" is a new page on the edited files (the fake core resets its files on a reload, D-1022). The `#účty` (tag)
// graphs are checked in the full view only: the panel isn't shown on `tag/<key>` (D-127, D-1040).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  GL, P, TRICITKA, canvasRect, closestGap, drawnEdges, drawnKeys, eventually, fillOnScreen, graphLabels, graphVault, lastGraphResult, layoutInPage,
  layoutPoints, layoutReport, layoutSizeOf, markBoxes, markCount, must, nfc, openGraph, original, ringFit, screenBoxes, sleep, startGraph, waitDrawn,
  withHubs, writePristav, writeSouhvezdi, writeTricitka, zoomOf, type FakeCoreHandle, type LaidOut, type Scope,
} from './graph-helpers';
import { graphPanel, noteRoute, openPanel, panelUi } from './graph-panel-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

type Pt = { x: number; y: number };
type Box = { l: number; t: number; r: number; b: number };
type F = { w: number; top: number; bottom: number; lw: number; lbelow: number };
type ViewName = 'full' | 'p240' | 'p288' | 'p480' | 'tall';
const LIVE = 2000;
const HUB = { paprsek: 'Pages/Hub/Paprsek 01.md', uzel: 'Pages/Hub/Uzel 01-a.md' } as const;
const D = GL.d;
const PANEL_W: Record<ViewName, number> = { full: 0, p240: 240, p288: 288, p480: 480, tall: 400 };
const MARGIN = (v: ViewName) => (v === 'full' ? 24 : 12);
const DISTANCE = (v: ViewName) => (v === 'full' ? 140 : 72);
const scaleOf = (v: ViewName): 'full' | 'panel' => (v === 'full' ? 'full' : 'panel');
const centreKey = (c: string) => (c === P.fUcty ? nfc('tag:účty') : nfc(c));

/** The graph vault with the overlay; the hub, Třicítka, Souhvězdí and Přístav where a case needs them. */
const vaultGL = (o: { hub?: boolean; tricitka?: boolean; souhvezdi?: boolean; pristav?: boolean; edit?: (f: Record<string, string>) => void } = {}) => graphVault({
  hub: o.hub,
  edit: (f) => {
    withHubs(f);
    if (o.tricitka) writeTricitka(f);
    if (o.souhvezdi) writeSouhvezdi(f);
    if (o.pristav) writePristav(f);
    o.edit?.(f);
  },
});
const needsOf = (c: string) => ({
  hub: [HUB.paprsek, HUB.uzel, P.rozcestnik, P.siroky].includes(c as never), tricitka: c === TRICITKA.centre,
  souhvezdi: c === GL.souhvezdi, pristav: c === GL.pristav,
});

// ------------------------------------------------------------------------------------------------ opening

let TALL_H: number | null = null;
/** The viewport height that makes the 400 px panel's canvas 1,250 px tall (± 2), measured once. */
async function tallHeight(browser: Browser): Promise<number> {
  if (TALL_H !== null) return TALL_H;
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await startGraph(p, { vault: vaultGL(), route: noteRoute(GL.tri), uiState: panelUi({ panel: { depth: 1 }, width: 400 }), previewMode: 'click' });
  await must(graphPanel(p), 'the panel', 8000);
  const c = await eventually(() => canvasRect(p, graphPanel(p)), (r) => !!r, 6000);
  assert.ok(c, 'setup: the panel\'s canvas');
  TALL_H = Math.round(980 + 1250 - (c!.b - c!.t));
  await p.close();
  return TALL_H;
}
type Opened = { page: Page; core: FakeCoreHandle; at?: Scope; view: ViewName };
/** Opens `centre` at `depth` in a view on a new page; waits until `n` nodes are drawn (or any). */
async function open(browser: Browser, view: ViewName, centre: string, depth: 1 | 2 | 3, n?: number, o: { edit?: (f: Record<string, string>) => void; hiddenTypes?: string[]; realTime?: boolean } = {}): Promise<Opened> {
  const vault = vaultGL({ ...needsOf(centre), edit: o.edit });
  const graph = { depth, ...(o.hiddenTypes ? { hiddenTypes: o.hiddenTypes } : {}) };
  let page: Page, core: FakeCoreHandle, at: Scope | undefined;
  if (view === 'full') {
    page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    core = await openGraph(page, centre, { vault, graph, previewMode: 'click', realTime: o.realTime });
  } else if (view === 'tall') {
    const h = await tallHeight(browser);
    page = await browser.newPage({ viewport: { width: 1440, height: h } });
    core = await startGraph(page, { vault, route: noteRoute(centre), uiState: panelUi({ panel: graph, width: 400 }), previewMode: 'click', realTime: o.realTime });
    await must(graphPanel(page), `${centre}: the tall panel`, 8000);
    at = graphPanel(page);
  } else {
    page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    const daily = /^Daily\/(\d{4}-\d{2}-\d{2})\.md$/.exec(centre);
    if (daily) {
      core = await startGraph(page, { vault, route: `daily/${daily[1]}`, uiState: panelUi({ panel: graph, width: PANEL_W[view] }), previewMode: 'click', realTime: o.realTime });
      await must(graphPanel(page), `${centre}: the panel`, 8000);
    } else core = await openPanel(page, centre, { vault, panel: graph, width: PANEL_W[view], previewMode: 'click', realTime: o.realTime });
    at = graphPanel(page);
  }
  if (n) await waitDrawn(page, n, 8000, at);
  else await eventually(() => drawnKeys(page, at), (k) => k.length > 0, 8000);
  await sleep(200);
  return { page, core, at, view };
}
async function sizeOf(x: Opened): Promise<{ width: number; height: number }> {
  const s = await layoutSizeOf(x.page, x.at);
  assert.ok(s, `${x.view}: svg[data-layout-size]`);
  return s!;
}
/** The app's layout of the drawn result at the drawn size, run in the page. */
async function fresh(x: Opened, size?: { width: number; height: number }): Promise<LaidOut> {
  const out = await layoutInPage(x.page, await lastGraphResult(x.core), size ?? (await sizeOf(x)), scaleOf(x.view));
  return out;
}
const ringMinOf = (s: { width: number; height: number }) => Math.min(140, Math.max(90, 0.25 * Math.min(s.width, s.height)));
const theta = (k: number, n: number) => ((-90 + (k * 360) / n) * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const near = (a: Pt | undefined, b: Pt | undefined, tol: number) => !!a && !!b && Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
const gapOf = (a: Box, b: Box) => Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
const union = (bs: Box[]): Box => ({ l: Math.min(...bs.map((b) => b.l)), t: Math.min(...bs.map((b) => b.t)), r: Math.max(...bs.map((b) => b.r)), b: Math.max(...bs.map((b) => b.b)) });
const inside = (x: Box, c: Box, tol = 0.5) => x.l >= c.l - tol && x.t >= c.t - tol && x.r <= c.r + tol && x.b <= c.b + tol;
/** R257's capped room on screen, from the canvas box and the view's margin (below 260 px: the room's height tall,
 *  that ÷ 1.4 wide, centred). */
function cappedOnScreen(c: Box, margin: number): Box {
  const rr = { l: c.l + margin, t: c.t + margin, r: c.r - margin, b: c.b - margin };
  const W = rr.r - rr.l, H = rr.b - rr.t, cx = (rr.l + rr.r) / 2, cy = (rr.t + rr.b) / 2;
  let w = W, h = H;
  if (c.r - c.l < 260) { h = H; w = H / 1.4; } else if (W > 1.4 * H) w = 1.4 * H; else if (H > 1.4 * W) h = 1.4 * W;
  return { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
}

/** The app's footprints in the page (`room.ts footprint`), and the ring's box gaps at each pair of radii. */
async function ringGeometry(x: Opened, slots: string[], centre: string, radii: [number, number][]): Promise<{ fps: F[]; centreFp: F; gaps: { adjacent: number; centre: number }[]; error: string | null }> {
  const result = await lastGraphResult(x.core);
  return x.page.evaluate(async ({ result, scale, slots, centre, radii }) => {
    try {
      const gm = await import('/src/graph/graphModel.ts' as string);
      const rm = await import('/src/graph/room.ts' as string);
      const vm = gm.buildModel(result, { sizeByLinks: true, scale });
      const byPage = new Map<string, any>(vm.nodes.map((n: any) => [(n.node.tagKey ? `tag:${n.node.tagKey}` : n.node.path).normalize('NFC'), n]));
      const fps = slots.map((k: string) => rm.footprint(byPage.get(k), scale));
      const centreFp = rm.footprint(byPage.get(centre), scale);
      const gap = (a: any, b: any) => Math.max(b.l - a.r, a.l - b.r, b.t - a.b, a.t - b.b);
      const n = slots.length;
      const th = (k: number) => ((-90 + (k * 360) / n) * Math.PI) / 180;
      const gaps = radii.map(([rx, ry]: [number, number]) => {
        const at = (k: number) => rm.footRect({ x: rx * Math.cos(th(k)), y: ry * Math.sin(th(k)) }, fps[k]);
        let adjacent = Infinity, toCentre = Infinity;
        const c = rm.footRect({ x: 0, y: 0 }, centreFp);
        for (let k = 0; k < n; k++) {
          if (n >= 2 && !(n === 2 && k === 1)) adjacent = Math.min(adjacent, gap(at(k), at((k + 1) % n)));
          toCentre = Math.min(toCentre, gap(at(k), c));
        }
        return { adjacent, centre: toCentre };
      });
      return { fps, centreFp, gaps, error: null };
    } catch (e) {
      return { fps: [], centreFp: { w: 0, top: 0, bottom: 0, lw: 0, lbelow: 0 }, gaps: [], error: String((e as Error)?.message ?? e) };
    }
  }, { result, scale: scaleOf(x.view), slots, centre, radii });
}

/** R257's ring rules on a drawn ring (≤ 14 nodes); returns problems. */
async function ringProblems(name: string, x: Opened, centre: string): Promise<string[]> {
  const bad: string[] = [];
  const size = await sizeOf(x);
  const lay = await fresh(x, size);
  if (lay.error || !lay.info) return [`${name}: layoutWithInfo in the page (${lay.error})`];
  const ring = lay.info.ring;
  if (!ring) return [`${name}: info.ring is reported for a ring graph`];
  const pts = await layoutPoints(x.page, x.at);
  const ck = centreKey(centre);
  if (!near(pts[ck], { x: 0, y: 0 }, 0.5)) bad.push(`${name}: the centre at the canvas's centre (${JSON.stringify(pts[ck])})`);
  const off = Object.keys(lay.positions).filter((k) => !near(pts[k], lay.positions[k], 0.01));
  if (off.length) bad.push(`${name}: the drawn positions equal layoutWithInfo's (± 0.01): ${off.slice(0, 3).join(', ')}`);
  const fit = ringFit(pts, ck, ring.slots);
  if (fit.worst > 1 || (ring.slots.length >= 3 && (Math.abs(fit.rx - ring.rx) > 1 || Math.abs(fit.ry - ring.ry) > 1))) bad.push(`${name}: the depth-1 marks on the ellipse rx ${ring.rx.toFixed(1)}, ry ${ring.ry.toFixed(1)} (± 1; fit ${JSON.stringify(fit)})`);
  const g = await ringGeometry(x, ring.slots, ck, [[ring.r, ring.r], [ring.r - 1, ring.r - 1], [ring.rx, ring.ry], [ring.rx, ring.ry - 1], [ring.rx - 1, ring.ry]]);
  if (g.error) return [...bad, `${name}: footprints in the page (${g.error})`];
  const narrow = size.width < 260;
  const deeper = Object.keys(pts).length > ring.slots.length + 1;
  const s = deeper ? 0.75 : 1;
  const W = size.width - 2 * MARGIN(x.view), H = size.height - 2 * MARGIN(x.view);
  const capX = narrow ? Infinity : Math.max(0, (W / 2 - Math.max(...g.fps.map((f) => Math.max(f.w, f.lw))) / 2) * s);
  const capY = Math.max(0, (H / 2 - Math.max(...g.fps.map((f) => Math.max(f.top, f.bottom + f.lbelow)))) * s);
  const hv = lay.info.heavy.filter((k) => ring.slots.includes(k)).length;
  const lower = Math.max(ringMinOf(size), hv >= 2 ? (hv * 2.2 * DISTANCE(x.view)) / (2 * Math.PI) : 0);
  const [atR, atR1, atRxy, atRy1, atRx1] = g.gaps;
  if (ring.r < lower - 0.5) bad.push(`${name}: r ${ring.r.toFixed(2)} ≥ its lower bound ${lower.toFixed(2)}`);
  if (atR.adjacent < 7.5 || atR.centre < 7.5) bad.push(`${name}: at r every gap ≥ 8 (adjacent ${atR.adjacent.toFixed(2)}, centre ${atR.centre.toFixed(2)})`);
  if (ring.r > lower + 0.5 && !(atR1.adjacent < 8 || atR1.centre < 8)) bad.push(`${name}: at r − 1 some gap is below 8 (the natural radius is the smallest)`);
  if (!narrow && ring.rx > capX + 1) bad.push(`${name}: rx ${ring.rx.toFixed(1)} ≤ capX ${capX.toFixed(1)}`);
  if (ring.ry > capY + 1) bad.push(`${name}: ry ${ring.ry.toFixed(1)} ≤ capY ${capY.toFixed(1)}`);
  if (ring.r <= capX + 0.01 && ring.r <= capY + 0.01) {
    if (Math.abs(fit.rx - ring.r) > 1 || Math.abs(fit.ry - ring.r) > 1) bad.push(`${name}: no cap binds, a circle of radius r ${ring.r.toFixed(1)} (fit ${fit.rx.toFixed(1)}, ${fit.ry.toFixed(1)})`);
  } else {
    const lo = Math.min(ring.rx, ring.ry), hi = Math.max(ring.rx, ring.ry);
    if (hi > 1.4 * lo + 1) {
      const shortIsX = ring.rx <= ring.ry;
      const shortCapped = Math.abs(lo - (shortIsX ? capX : capY)) <= 1;
      const longAtCap = Math.abs(hi - (shortIsX ? capY : capX)) <= 1;
      const less = shortIsX ? atRy1 : atRx1;
      if (!(shortCapped && ((atRxy.adjacent >= 7.5 && less.adjacent < 8) || longAtCap))) bad.push(`${name}: past 1.4 (${ring.rx.toFixed(1)} × ${ring.ry.toFixed(1)}) only with the shorter radius at its cap and the longer the smallest that keeps adjacent footprints 8 px apart`);
    }
  }
  const rep = await layoutReport(x.page, x.at);
  if (rep.fill !== 'none') bad.push(`${name}: svg[data-layout-fill] is "none" for a ring (got ${rep.fill})`);
  if (rep.hubMode !== (lay.info.hubMode ? 'on' : 'off')) bad.push(`${name}: svg[data-hub-mode] "${lay.info.hubMode ? 'on' : 'off'}" (got ${rep.hubMode})`);
  return bad;
}
/** AC-75 (6): every footprint inside the room on screen, and the scale exactly 1. Slice GS (R276, D-3401; AC-Test-Change
 *  approved by the owner): the footprint is the mark box and the label box (shown or not) in tile mode and for the
 *  centre; a dot other than the centre (`data-mode="dot"`) has its mark box alone. */
async function roomProblems(name: string, x: Opened): Promise<string[]> {
  const bad: string[] = [];
  const z = await zoomOf(x.page, x.at);
  if (Math.abs(z - 1) > 0.0005) bad.push(`${name}: the first-paint scale is exactly 1 (got ${z})`);
  const c = await canvasRect(x.page, x.at);
  if (!c) return [...bad, `${name}: the canvas`];
  const m = MARGIN(x.view);
  const rr = { l: c.l + m, t: c.t + m, r: c.r - m, b: c.b - m };
  const mode = new Map((await markBoxes(x.page, x.at)).map((m) => [m.k, { dot: m.mode === 'dot', centre: m.step === 'centre' }]));
  for (const b of await screenBoxes(x.page, x.at)) {
    const md = mode.get(b.k);
    const markOnly = !!md && md.dot && !md.centre;
    const f = (markOnly ? [b.mark] : [b.mark, b.label]).filter(Boolean) as Box[];
    if (f.length && !inside(union(f), rr)) bad.push(`${name}: ${b.k}'s footprint leaves the room`);
  }
  return bad;
}
/** R257 Fill on screen for a force layout. */
async function fillProblems(name: string, x: Opened): Promise<string[]> {
  const bad: string[] = [];
  const rep = await layoutReport(x.page, x.at);
  const lay = await fresh(x);
  if (lay.info && rep.fill !== lay.info.fill) bad.push(`${name}: svg[data-layout-fill] "${rep.fill}" is the layout's report "${lay.info.fill}"`);
  const c = await canvasRect(x.page, x.at);
  const f = await fillOnScreen(x.page, MARGIN(x.view), x.at); // R276 (D-3401, D-3378 reversed): shown labels only
  if (!c || !f.union) return [...bad, `${name}: the canvas and the drawing`];
  const cap = cappedOnScreen(c, MARGIN(x.view));
  const u = f.union;
  if (c.r - c.l < 260) {
    if (rep.fill !== 'capped') bad.push(`${name}: below 260 px svg[data-layout-fill] is "capped" (got ${rep.fill})`);
    const h = (u.b - u.t) / (cap.b - cap.t);
    if (!(h >= 0.8 && u.t >= cap.t - 0.5 && u.b <= cap.b + 0.5)) bad.push(`${name}: height only: ≥ 80 % of the capped room's height and inside it vertically (${h.toFixed(3)})`);
    const z = await zoomOf(x.page, x.at);
    if (Math.abs(z - 1) > 0.0005) bad.push(`${name}: the camera fits the height at 100 % (got ${z})`);
  } else if (rep.fill === 'capped') {
    const w = (u.r - u.l) / (cap.r - cap.l), h = (u.b - u.t) / (cap.b - cap.t);
    if (!(w >= 0.8 && h >= 0.8 && inside(u, cap))) bad.push(`${name}: inside the capped room, ≥ 80 % both ways (${w.toFixed(3)} × ${h.toFixed(3)}, union ${JSON.stringify(u)}, capped ${JSON.stringify(cap)})`);
  } else if (rep.fill === 'room') {
    if (!(f.width >= 0.8 && f.height >= 0.8 && f.inside)) bad.push(`${name}: after the fallback part five's measure (${f.width.toFixed(3)} × ${f.height.toFixed(3)}, outside ${JSON.stringify(f.outside.slice(0, 3))})`);
  } else bad.push(`${name}: svg[data-layout-fill] is "capped" or "room" for a fresh force layout (got ${rep.fill})`);
  return bad;
}

// ================================================================================================ FR-GRP-01 AC-74

test('fr_grp_01_ac74_small_graphs_keep_a_natural_size', async ({ browser }) => {
  test.setTimeout(300_000);
  const bad: string[] = [];
  // (1) Tři sousedé at depth 1: Balkon, Půda, Sklep on one circle at −90°, 30°, 150°, radius ringMin (93, 90, 140).
  for (const [view, want] of [['tall', 93], ['p288', 90], ['full', 140]] as const) {
    const x = await open(browser, view, GL.tri, 1, 4);
    const size = await sizeOf(x);
    console.log(`AC-74 (1) ${view}: canvas laid out at ${size.width} × ${size.height}`);
    if (Math.abs(ringMinOf(size) - want) > 0.5) bad.push(`${view}: setup: ringMin for ${size.width} × ${size.height} is ${want}`);
    const b = await markBoxes(x.page, x.at);
    const c = b.find((m) => m.k === nfc(GL.tri));
    for (const [k, a] of [[GL.balkon, -90], [GL.pud, 30], [GL.sklep, 150]] as const) {
      const m = b.find((y) => y.k === nfc(k));
      if (!c || !m) { bad.push(`${view}: ${k} drawn`); continue; }
      const ang = deg(Math.atan2(m.cy - c.cy, m.cx - c.cx)), dist = Math.hypot(m.cx - c.cx, m.cy - c.cy);
      if (Math.abs(((ang - a + 540) % 360) - 180) > 1) bad.push(`(1) ${view}: ${k} at ${a}° (got ${ang.toFixed(1)}°)`);
      if (Math.abs(dist - ringMinOf(size)) > 1) bad.push(`(1) ${view}: ${k} at radius ringMin ${ringMinOf(size)} (got ${dist.toFixed(1)})`);
    }
    if (view === 'tall') {
      // (2) The tall panel: 139.5 px vertically, the centre at the canvas's centre, nothing in the top or bottom 500 px.
      const ys = [GL.balkon, GL.pud, GL.sklep].map((k) => b.find((y) => y.k === nfc(k))?.cy ?? NaN);
      const span = Math.max(...ys) - Math.min(...ys);
      if (Math.abs(span - 139.5) > 2) bad.push(`(2) tall: the three span 139.5 px vertically (got ${span.toFixed(1)})`);
      const cr = await canvasRect(x.page, x.at);
      const sb = await screenBoxes(x.page, x.at);
      const cm = sb.find((y) => y.k === nfc(GL.tri))?.mark;
      if (!cr || !cm || Math.abs((cm.t + cm.b) / 2 - (cr.t + cr.b) / 2) > 0.5 || Math.abs((cm.l + cm.r) / 2 - (cr.l + cr.r) / 2) > 0.5) bad.push('(2) tall: Tři sousedé\'s mark at the canvas\'s centre (± 0.5)');
      if (cr) for (const y of sb) for (const box of [y.mark, y.shown ? y.label : null]) if (box && (box.t < cr.t + 500 || box.b > cr.b - 500)) bad.push(`(2) tall: ${y.k} drawn in the canvas's top or bottom 500 px`);
      const p1 = await layoutPoints(x.page, x.at);
      for (const d of [2, 3] as const) {
        const y = await open(browser, 'tall', GL.tri, d, 4);
        const pd = await layoutPoints(y.page, y.at);
        const moved = Object.keys(p1).filter((k) => !near(p1[k], pd[k], 0.01));
        if (Object.keys(pd).length !== 4 || moved.length) bad.push(`(2) tall: depth ${d} draws the same 4 nodes and picture (${moved.join(', ')})`);
        await y.page.close();
      }
    }
    bad.push(...(await ringProblems(`Tři sousedé d1 (${view})`, x, GL.tri)));
    await x.page.close();
  }
  // (5) Plán at depth 1 in the full view: a circle of the natural radius, Rozpočet at the top, R121's order clockwise, r
  // below capY, the scale exactly 1.
  {
    const x = await open(browser, 'full', P.plan, 1, 10);
    const lay = await fresh(x);
    const ring = lay.info?.ring;
    if (!ring) bad.push(`(5) Plán d1: info.ring (${lay.error})`);
    else {
      const fit = ringFit(await layoutPoints(x.page), P.plan, ring.slots);
      if (Math.abs(fit.rx - fit.ry) > 1 || Math.abs(fit.rx - ring.r) > 1 || fit.worst > 1) bad.push(`(5) Plán d1: a circle of the natural radius ${ring.r.toFixed(1)} (fit ${JSON.stringify(fit)})`);
      const order = [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol].map(nfc);
      if (JSON.stringify(ring.slots) !== JSON.stringify(order)) bad.push(`(5) Plán d1: Rozpočet at the top and R121's order clockwise (got ${JSON.stringify(ring.slots)})`);
      if (!(ring.r < ring.capY)) bad.push(`(5) Plán d1: r ${ring.r.toFixed(1)} below capY ${ring.capY.toFixed(1)}`);
    }
    if (Math.abs((await zoomOf(x.page)) - 1) > 0.0005) bad.push('(5) Plán d1: the first-paint scale is exactly 1');
    bad.push(...(await ringProblems('(5) Plán d1 (full)', x, P.plan)));
    await x.page.close();
  }
  assert.deepEqual(bad, [], 'R257: small graphs keep a natural size (AC-74 (1), (2), (5))');
});

// ================================================================================================ FR-GRP-01 AC-75

type RingCase = { name: string; centre: string; depth: 1 | 2; n: number; hiddenTypes?: string[]; tag?: boolean };
const RINGS: RingCase[] = [
  { name: 'Plán d1', centre: P.plan, depth: 1, n: 10 }, { name: 'Plán d2 without Tags', centre: P.plan, depth: 2, n: 14, hiddenTypes: ['tag'] },
  { name: '#účty d1', centre: P.fUcty, depth: 1, n: 0, tag: true }, { name: '#účty d2', centre: P.fUcty, depth: 2, n: 14, tag: true },
  { name: 'Den d1', centre: P.den, depth: 1, n: 3 }, { name: 'Den d2', centre: P.den, depth: 2, n: 11 }, { name: 'Rozpočet d1', centre: P.rozpocet, depth: 1, n: 7 },
  { name: 'Paprsek 01 d1', centre: HUB.paprsek, depth: 1, n: 5 }, { name: 'Domácnost d1', centre: GL.domacnost, depth: 1, n: 8 },
  { name: 'Tři sousedé d1', centre: GL.tri, depth: 1, n: 4 }, { name: 'Přístav d1', centre: GL.pristav, depth: 1, n: 12 },
];
type ForceCase = { name: string; centre: string; depth: 1 | 2 | 3; panel: boolean };
const FORCES: ForceCase[] = [
  { name: 'Rozcestník d1', centre: P.rozcestnik, depth: 1, panel: true }, { name: 'Rozcestník d2', centre: P.rozcestnik, depth: 2, panel: false },
  { name: 'Uzel 01-a d1', centre: HUB.uzel, depth: 1, panel: true }, { name: 'Uzel 01-a d2', centre: HUB.uzel, depth: 2, panel: true },
  { name: 'Třicítka d1', centre: TRICITKA.centre, depth: 1, panel: true }, { name: 'Plán d2', centre: P.plan, depth: 2, panel: true },
  { name: 'Plán d3', centre: P.plan, depth: 3, panel: true }, { name: 'Domácnost d2', centre: GL.domacnost, depth: 2, panel: true },
  { name: 'Souhvězdí d2', centre: GL.souhvezdi, depth: 2, panel: false },
];

for (const view of ['tall', 'p288', 'p480', 'p240', 'full'] as const) {
  test(`fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts_rings_${view}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const bad: string[] = [];
    for (const c of RINGS) {
      if (c.tag && view !== 'full') continue;
      const x = await open(browser, view, c.centre, c.depth, c.n || undefined, { hiddenTypes: c.hiddenTypes });
      const what = `(1) ${c.name} (${view})`;
      bad.push(...(await ringProblems(what, x, c.centre)));
      if (view !== 'p240') bad.push(...(await roomProblems(`(6) ${c.name} (${view})`, x)));
      await x.page.close();
    }
    // (2) In the panel at 288 px, Plán and Rozpočet at depth 1: capped across, taller than 1.4 × rx, every depth-1
    // label shown at the first paint at scale 1 (AP-2325).
    if (view === 'p288') {
      for (const [centre, n] of [[P.plan, 10], [P.rozpocet, 7]] as const) {
        const x = await open(browser, 'p288', centre, 1, n);
        const lay = await fresh(x);
        const ring = lay.info?.ring;
        const fit = ring ? ringFit(await layoutPoints(x.page, x.at), centre, ring.slots) : null;
        if (!ring || !fit) bad.push(`(2) ${centre}: info.ring (${lay.error})`);
        else {
          if (Math.abs(fit.rx - ring.capX) > 1) bad.push(`(2) ${centre}: capped across (rx ${fit.rx.toFixed(1)}, capX ${ring.capX.toFixed(1)})`);
          if (!(fit.ry > 1.4 * fit.rx)) bad.push(`(2) ${centre}: taller than 1.4 × rx (${fit.rx.toFixed(1)} × ${fit.ry.toFixed(1)})`);
        }
        const hidden = (await screenBoxes(x.page, x.at)).filter((b) => b.depth === 1 && !b.shown && !(nfc(centre) === nfc(P.plan) && b.k === nfc('tag:nápad'))).map((b) => b.k); // D-2998: no room for `#nápad` on Plán
        if (hidden.length) bad.push(`(2) ${centre}: every depth-1 label shown (${hidden.join(', ')})`);
        if (Math.abs((await zoomOf(x.page, x.at)) - 1) > 0.0005) bad.push(`(2) ${centre}: scale 1`);
        await x.page.close();
      }
    }
    assert.deepEqual(bad, [], `R257 Ring, Caps, Aspect on the ring graphs (${view}; AC-75 (1), (2), (6))`);
  });
}

for (const view of ['full', 'tall', 'p288', 'p480', 'p240'] as const) {
  test(`fr_grp_01_ac75_aspect_limit_for_rings_and_force_layouts_forces_${view}`, async ({ browser }) => {
    test.setTimeout(600_000);
    const bad: string[] = [];
    for (const c of FORCES) {
      if (view !== 'full' && !c.panel) continue; // the panel shows Too many above 60
      const x = await open(browser, view, c.centre, c.depth);
      const what = `${view === 'p240' ? '(5)' : '(3)'} ${c.name} (${view})`;
      bad.push(...(await fillProblems(what, x)));
      if (view !== 'p240') bad.push(...(await roomProblems(`(6) ${c.name} (${view})`, x)));
      // (4) The tall panel, Rozcestník at depth 1: unless the fallback ran, at most 487 px tall, in the capped room
      // centred on the canvas (RT-1).
      if (view === 'tall' && c.centre === P.rozcestnik && c.depth === 1 && (await layoutReport(x.page, x.at)).fill === 'capped') {
        const f = await fillOnScreen(x.page, 12, x.at);
        const cr = await canvasRect(x.page, x.at);
        if (!f.union || !cr) bad.push('(4) tall Rozcestník d1: the drawing');
        else {
          if (f.union.b - f.union.t > 487.2 + 1) bad.push(`(4) tall Rozcestník d1: at most 487 px tall (got ${(f.union.b - f.union.t).toFixed(1)})`);
          const cap = cappedOnScreen(cr, 12);
          if (Math.abs((cap.t + cap.b) / 2 - (cr.t + cr.b) / 2) > 0.5 || !inside(f.union, cap)) bad.push('(4) tall Rozcestník d1: centred vertically on the canvas\'s centre, inside the capped room');
        }
      }
      await x.page.close();
    }
    assert.deepEqual(bad, [], `R257 Above 14 and Fill (${view}; AC-75 (3)…(6))`);
  });
}

// ================================================================================================ FR-GRP-01 AC-76 (5)

/** The parametric angles θ of the given nodes on the fitted ellipse around the centre, in degrees. */
async function slotAngles(x: Opened, centre: string, order: string[]): Promise<{ fit: ReturnType<typeof ringFit>; angles: number[] }> {
  const pts = await layoutPoints(x.page, x.at);
  const fit = ringFit(pts, centre, order);
  const c = pts[centreKey(centre)] ?? { x: NaN, y: NaN };
  return { fit, angles: order.map((k) => deg(Math.atan2((pts[nfc(k)].y - c.y) / fit.ry, (pts[nfc(k)].x - c.x) / fit.rx))) };
}

test('fr_grp_01_ac76_heavy_nodes_and_hub_mode', async ({ browser }) => {
  test.setTimeout(300_000);
  const bad: string[] = [];
  const bo = (n: number) => `Pages/Přístav/Bóje ${n}.md`;
  // Přístav at depth 1 (12, tiles): Kotva in slot 0, Maják in slot 5, Bóje 1…4 in slots 1…4, Bóje 5…9 in 6…10.
  const order = [GL.kotva, bo(1), bo(2), bo(3), bo(4), GL.majak, bo(5), bo(6), bo(7), bo(8), bo(9)];
  for (const view of ['full', 'p288'] as const) {
    const x = await open(browser, view, GL.pristav, 1, 12);
    const { angles, fit } = await slotAngles(x, GL.pristav, order);
    angles.forEach((a, k) => { const want = deg(theta(k, 11)); if (Math.abs(((a - want + 540) % 360) - 180) > 1) bad.push(`Přístav (${view}): ${order[k]} in slot ${k} at ${want.toFixed(1)}° (got ${a.toFixed(1)}°)`); });
    if (fit.worst > 1) bad.push(`Přístav (${view}): on one ellipse (± 1; ${JSON.stringify(fit)})`);
    if ((await layoutReport(x.page, x.at)).hubMode !== 'on') bad.push(`Přístav (${view}): svg[data-hub-mode] "on"`);
    await x.page.close();
  }
  // #účty at depth 2 (n = 3, h = 2): Plán −90°, Rozpočet 30°, Faktury 150°; Den at depth 2 (one heavy): Plán −90°, Nákup 90°.
  for (const [centre, depth, n, ord] of [[P.fUcty, 2, 14, [P.plan, P.rozpocet, P.faktury]], [P.den, 2, 11, [P.plan, P.nakup]]] as const) {
    const x = await open(browser, 'full', centre, depth, n);
    const { angles } = await slotAngles(x, centre, [...ord]);
    angles.forEach((a, k) => { const want = deg(theta(k, ord.length)); if (Math.abs(((a - want + 540) % 360) - 180) > 1) bad.push(`${centre} d${depth}: ${ord[k]} at ${want.toFixed(1)}° (got ${a.toFixed(1)}°)`); });
    await x.page.close();
  }
  assert.deepEqual(bad, [], 'R257 Order: heavy depth-1 nodes in slots ⌊j·n/h⌋ (AC-76 (5))');
});

// ================================================================================================ FR-GRP-01 AC-77

/** AC-77 (a)…(c) and (4) on Domácnost at depth 2, from layout units. */
function hubProblems(name: string, pts: Record<string, Pt>, o: { apart: boolean; distance: number; panel?: boolean }): string[] {
  const bad: string[] = [];
  const at = (n: string) => pts[nfc(D(n))] ?? { x: NaN, y: NaN };
  const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  if (o.apart) for (let i = 0; i < GL.hubs.length; i++) for (let j = i + 1; j < GL.hubs.length; j++) {
    const d = dist(at(GL.hubs[i]), at(GL.hubs[j]));
    if (!(d >= 1.5 * o.distance)) bad.push(`${name} (a): ${GL.hubs[i]}–${GL.hubs[j]} ${d.toFixed(1)} px apart (< ${1.5 * o.distance})`);
  }
  for (const h of GL.hubs) for (let i = 1; i <= GL.leaves[h]; i++) {
    const leaf = `${h} ${String(i).padStart(2, '0')}`;
    const own = dist(at(leaf), at(h));
    const other = GL.hubs.filter((x) => x !== h).find((x) => !(dist(at(leaf), at(x)) > own));
    if (other) bad.push(`${name} (b): ${leaf} nearer ${other} than ${h}`);
  }
  const zk = dist(at('Zahrada'), at('Kuchyně')), dg = dist(at('Dílna'), at('Garáž'));
  if (!(dist(at('Bylinky'), at('Zahrada')) < zk && dist(at('Bylinky'), at('Kuchyně')) < zk)) bad.push(`${name} (c): Bylinky between Zahrada and Kuchyně`);
  if (!(dist(at('Nářadí'), at('Dílna')) < dg && dist(at('Nářadí'), at('Garáž')) < dg)) bad.push(`${name} (c): Nářadí between Dílna and Garáž`);
  const t = ['Knihovna', 'Dílna', 'Garáž'];
  const closest = Math.min(dist(at(t[0]), at(t[1])), dist(at(t[0]), at(t[2])), dist(at(t[1]), at(t[2])));
  // D-2975 (BP-2): in the panels Katalog's three-hub rule is printed, not required.
  for (const h of t) if (!(dist(at('Katalog'), at(h)) < closest)) {
    if (o.panel) console.log(`FR-GRP-01 AC-77 (c), printed: ${name}: Katalog nearer ${h} than the closest two of the three`);
    else bad.push(`${name} (c): Katalog nearer ${h} than the closest two of the three`);
  }
  bad.push(...clockwise(name, pts, D('Domácnost'), ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map(D)));
  return bad;
}
function clockwise(name: string, pts: Record<string, Pt>, centre: string, order: string[]): string[] {
  const bad: string[] = [];
  const c = pts[nfc(centre)];
  if (!near(c, { x: 0, y: 0 }, 0.5)) bad.push(`${name} (4): the centre at the canvas's centre (${JSON.stringify(c)})`);
  const q = order.map((k) => pts[nfc(k)] ?? { x: NaN, y: NaN });
  if (!(c && Math.abs(q[0].x - c.x) <= 1 && q[0].y < c.y)) bad.push(`${name} (4): ${order[0]} directly above the centre (${JSON.stringify(q[0])})`);
  const a0 = deg(Math.atan2(q[0].y - (c?.y ?? 0), q[0].x - (c?.x ?? 0)));
  const rel = q.map((p) => (deg(Math.atan2(p.y - (c?.y ?? 0), p.x - (c?.x ?? 0))) - a0 + 360) % 360);
  for (let i = 1; i < rel.length; i++) if (!(rel[i] > rel[i - 1])) bad.push(`${name} (4): ${order[i]} after ${order[i - 1]} clockwise (${rel.map((v) => v.toFixed(1)).join(', ')})`);
  return bad;
}

test('fr_grp_01_ac77_hubs_keep_apart', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  for (const [view, apart] of [['full', true], ['tall', true], ['p288', false]] as const) {
    const x = await open(browser, view, GL.domacnost, 2, 47);
    const pts = await layoutPoints(x.page, x.at);
    bad.push(...hubProblems(view, pts, { apart, distance: DISTANCE(view), panel: view !== 'full' }));
    const gap = closestGap(await markBoxes(x.page, x.at));
    if (gap.gap < 2 - 0.01) bad.push(`${view} (4): every pair of marks ≥ 2 px apart (${gap.gap.toFixed(2)} ${gap.pair})`);
    if ((await layoutReport(x.page, x.at)).hubMode !== 'on') bad.push(`${view}: svg[data-hub-mode] "on"`);
    // (6) a second page load gives the same positions (± 0.01).
    const y = await open(browser, view, GL.domacnost, 2, 47);
    const again = await layoutPoints(y.page, y.at);
    const moved = Object.keys(pts).filter((k) => !near(pts[k], again[k], 0.01));
    if (moved.length) bad.push(`${view} (6): ${moved.length} nodes differ after a second load (${moved.slice(0, 3).join(', ')})`);
    await y.page.close();
    await x.page.close();
  }
  // (5) Souhvězdí at depth 2 in the full view: Hvězda 02 directly above, the ten hubs clockwise; AC-54; (a)…(c) printed.
  {
    const x = await open(browser, 'full', GL.souhvezdi, 2, 150);
    const pts = await layoutPoints(x.page);
    const hv = (n: number) => `Pages/Souhvězdí/Hvězda ${String(n).padStart(2, '0')}.md`;
    bad.push(...clockwise('Souhvězdí d2', pts, GL.souhvezdi, [2, 3, 4, 5, 6, 7, 8, 9, 1, 10].map(hv)));
    const gap = closestGap(await markBoxes(x.page));
    if (gap.gap < 2 - 0.01) bad.push(`Souhvězdí d2: AC-54 (${gap.gap.toFixed(2)} ${gap.pair})`);
    const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    let minHub = Infinity, wrong = 0;
    for (let i = 1; i <= 10; i++) for (let j = i + 1; j <= 10; j++) minHub = Math.min(minHub, d(pts[nfc(hv(i))], pts[nfc(hv(j))]));
    for (let nn = 1; nn <= 10; nn++) for (let mm = 1; mm <= 13; mm++) {
      const leaf = pts[nfc(`Pages/Souhvězdí/Hvězda ${String(nn).padStart(2, '0')}-${String(mm).padStart(2, '0')}.md`)];
      if (leaf && [...Array(10).keys()].some((i) => i + 1 !== nn && d(leaf, pts[nfc(hv(i + 1))]) <= d(leaf, pts[nfc(hv(nn))]))) wrong++;
    }
    console.log(`FR-GRP-01 AC-77 (5), printed: Souhvězdí d2 (WebKit) closest hubs ${minHub.toFixed(1)} px, ${wrong} of 130 leaves nearer another hub`);
    await x.page.close();
  }
  assert.deepEqual(bad, [], 'AC-77 (a) in the full view and the tall panel, (b), (c), (4) also at 288 px, (5), (6)');
});

// ================================================================================================ FR-GRP-01 AC-79

/** The drawn ring equals a fresh layout of the drawn result (slots, radii and pins, ± 1 px; the centre ± 0.5). */
async function freshRing(name: string, x: Opened, centre: string, wantSlots?: string[]): Promise<string[]> {
  const bad: string[] = [];
  const lay = await fresh(x);
  if (!lay.info?.ring) return [`${name}: the fresh layout's info.ring (${lay.error})`];
  if (wantSlots && JSON.stringify(lay.info.ring.slots) !== JSON.stringify(wantSlots.map(nfc))) bad.push(`${name}: slots ${JSON.stringify(lay.info.ring.slots)}, want ${JSON.stringify(wantSlots.map(nfc))}`);
  const pts = await layoutPoints(x.page, x.at);
  for (const k of [centreKey(centre), ...lay.info.ring.slots]) if (!near(pts[k], lay.positions[k], 1)) bad.push(`${name}: ${k} at the fresh layout's place (± 1): ${JSON.stringify(pts[k])} vs ${JSON.stringify(lay.positions[k])}`);
  if (!near(pts[centreKey(centre)], { x: 0, y: 0 }, 0.5)) bad.push(`${name}: the centre stays at the canvas's centre`);
  return bad;
}

test('fr_grp_01_ac79_live_updates_and_resizes_on_the_new_layout', async ({ browser }) => {
  test.setTimeout(600_000);
  const bad: string[] = [];
  const domRing = ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'].map(D);
  // (1) Domácnost at depth 1: another program links Sklep to Domácnost, then removes the line again.
  for (const view of ['full', 'p288'] as const) {
    const x = await open(browser, view, GL.domacnost, 1, 8, { realTime: true });
    const text = (await x.core.files())[nfc(GL.sklep)]!;
    await x.core.setFile(GL.sklep, `${text.trimEnd()}\nViz [[Domácnost]].\n`);
    await waitDrawn(x.page, 9, LIVE, x.at);
    await sleep(400);
    bad.push(...(await freshRing(`(1) ${view} + Sklep`, x, GL.domacnost, [...domRing, GL.sklep, D('Adresa'), D('Klíče')])));
    // A reload of the route (a new page on the edited files) draws the same ring.
    const y = await open(browser, view, GL.domacnost, 1, 9, { edit: (f) => { f[nfc(GL.sklep)] = `${f[nfc(GL.sklep)].trimEnd()}\nViz [[Domácnost]].\n`; } });
    const a = await layoutPoints(x.page, x.at), b = await layoutPoints(y.page, y.at);
    const off = Object.keys(b).filter((k) => !near(a[k], b[k], 1));
    if (off.length) bad.push(`(1) ${view}: the re-spaced ring equals a reload's (± 1): ${off.slice(0, 3).join(', ')}`);
    await y.page.close();
    await x.core.setFile(GL.sklep, text);
    await waitDrawn(x.page, 8, LIVE, x.at);
    await sleep(400);
    bad.push(...(await freshRing(`(1) ${view} − Sklep`, x, GL.domacnost, [...domRing, D('Adresa'), D('Klíče')])));
    await x.page.close();
  }
  // (2) Plán at depth 1: Osamělá links Plán; the ring of 10 at 36° on a fresh layout's radii (full view and panel).
  for (const view of ['full', 'p288'] as const) {
    const x = await open(browser, view, P.plan, 1, 10, { realTime: true });
    await x.core.setFile(P.osamela, `${original(P.osamela).trimEnd()}\nViz [[Plán čtvrtletí]].\n`);
    await waitDrawn(x.page, 11, LIVE, x.at);
    await sleep(400);
    bad.push(...(await freshRing(`(2) ${view} Plán + Osamělá`, x, P.plan)));
    await x.page.close();
  }
  // (3) Den at depth 2: Osamělá becomes a depth-1 node; kept and placed deeper nodes (AP-2327).
  {
    const x = await open(browser, 'full', P.den, 2, 11, { realTime: true });
    const before = await screenBoxes(x.page);
    const p0 = await layoutPoints(x.page);
    await x.core.setFile(P.osamela, `${original(P.osamela).trimEnd()}\nViz [[2026-10-07]].\n`);
    await waitDrawn(x.page, 12, LIVE);
    await sleep(400);
    bad.push(...(await freshRing('(3) Den d2 + Osamělá', x, P.den, [P.plan, P.nakup, P.osamela])));
    const lay = await fresh(x);
    const ring = lay.info?.ring;
    const p1 = await layoutPoints(x.page);
    const after = await screenBoxes(x.page);
    if (ring) {
      const foot = (b: { mark: Box | null; label: Box | null }) => union([b.mark, b.label].filter(Boolean) as Box[]);
      const ringFoot = ring.slots.map((k) => foot(after.find((b) => b.k === k)!));
      for (const b of after.filter((y) => (y.depth ?? 0) >= 2)) {
        const q = p1[b.k];
        if ((q.x / ring.rx) ** 2 + (q.y / ring.ry) ** 2 <= 1) bad.push(`(3) ${b.k} outside the new ellipse`);
        const old = p0[b.k], ob = before.find((y) => y.k === b.k);
        if (!old || !ob) continue;
        const outside = (old.x / ring.rx) ** 2 + (old.y / ring.ry) ** 2 > 1;
        const clear = ringFoot.every((f) => gapOf(foot(ob), f) >= 8);
        if (outside && clear && !near(q, old, 0.5)) bad.push(`(3) ${b.k} was outside the new ellipse and 8 px from every ring footprint: it keeps its position (± 0.5)`);
      }
      const gap = closestGap(await markBoxes(x.page));
      if (gap.gap < 2 - 0.01) bad.push(`(3) no two marks closer than 2 px (${gap.gap.toFixed(2)} ${gap.pair})`);
    }
    await x.page.close();
  }
  // (4) The hub mode switch keeps the picture above 14: Rozcestník at depth 1 (41), Paprsek 01 gains 5 links.
  {
    const x = await open(browser, 'full', P.rozcestnik, 1, 41, { realTime: true });
    if ((await layoutReport(x.page)).hubMode !== 'off') bad.push('(4) Rozcestník d1: svg[data-hub-mode] "off" before');
    const e0 = (await drawnEdges(x.page)).length;
    const p0 = await layoutPoints(x.page);
    const add = ' [[Paprsek 02]] [[Paprsek 03]] [[Paprsek 04]] [[Paprsek 05]] [[Paprsek 06]]';
    const text = (await x.core.files())[nfc(HUB.paprsek)]!;
    await x.core.setFile(HUB.paprsek, `${text.trimEnd()}${add}\n`);
    const e1 = await eventually(async () => (await drawnEdges(x.page)).length, (n) => n === e0 + 5, LIVE);
    if (e1 !== e0 + 5) bad.push(`(4) 5 edges added within 2 s (${e0} → ${e1})`);
    await sleep(400);
    if ((await layoutReport(x.page)).hubMode !== 'on') bad.push('(4) hub mode turns on (svg[data-hub-mode] "on")');
    const p1 = await layoutPoints(x.page);
    const moved = Object.keys(p0).filter((k) => !near(p0[k], p1[k], 0.5));
    if (moved.length) bad.push(`(4) every node keeps its position (± 0.5): ${moved.slice(0, 3).join(', ')}`);
    await x.page.close();
    const y = await open(browser, 'full', P.rozcestnik, 1, 41, { edit: (f) => { f[nfc(HUB.paprsek)] = `${f[nfc(HUB.paprsek)].trimEnd()}${add}\n`; } });
    const lay = await fresh(y);
    const p2 = await layoutPoints(y.page);
    const off = Object.keys(lay.positions).filter((k) => !near(p2[k], lay.positions[k], 0.01));
    if (lay.error || off.length) bad.push(`(4) a reload draws the fresh hub-mode layout (± 0.01): ${lay.error ?? off.slice(0, 3).join(', ')}`);
    if (!Object.keys(p0).some((k) => !near(p0[k], p2[k], 0.5))) bad.push('(4) the reload\'s positions differ from those before the edit');
    await y.page.close();
  }
  // (5) Size changes: Tři sousedé in the panel, 288 → 480 px; Domácnost at depth 2, window 1,440 × 980 → 1,200 × 900.
  {
    const x = await open(browser, 'p288', GL.tri, 1, 4, { realTime: true });
    const sep = await must(x.page.getByRole('separator', { name: 'Resize panel', exact: true }), 'the separator `Resize panel`');
    const sb = (await sep.first().boundingBox())!;
    await x.page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2);
    await x.page.mouse.down();
    for (let i = 1; i <= 8; i++) { await x.page.mouse.move(sb.x + sb.width / 2 - (192 * i) / 8, sb.y + sb.height / 2); await sleep(30); }
    const r0 = await markCount(x.core, 'graph-relayout');
    await x.page.mouse.up();
    await sleep(100);
    if ((await markCount(x.core, 'graph-relayout')) !== r0) bad.push('(5) no relayout before 150 ms (± 50)');
    await eventually(() => markCount(x.core, 'graph-relayout'), (n) => n > r0, 1000);
    await sleep(400);
    const size = await sizeOf(x);
    if (Math.round(size.width) !== 452) bad.push(`(5) laid out for the 452 px canvas (got ${size.width})`);
    const b = await markBoxes(x.page, x.at);
    const c = b.find((m) => m.k === nfc(GL.tri));
    for (const k of [GL.balkon, GL.pud, GL.sklep]) {
      const m = b.find((y) => y.k === nfc(k));
      const r = c && m ? Math.hypot(m.cx - c.cx, m.cy - c.cy) : NaN;
      if (!(Math.abs(r - 113) <= 1)) bad.push(`(5) ${k} at radius ringMin 113 after the drag (got ${r.toFixed(1)})`);
    }
    await x.page.close();
    const y = await open(browser, 'full', GL.domacnost, 2, 47, { realTime: true });
    const rr = await markCount(y.core, 'graph-relayout');
    await y.page.setViewportSize({ width: 1200, height: 900 });
    await eventually(() => markCount(y.core, 'graph-relayout'), (n) => n > rr, 1500);
    await sleep(500);
    const ns = await sizeOf(y);
    const lay = await fresh(y, ns);
    const pts = await layoutPoints(y.page);
    const off = Object.keys(lay.positions).filter((k) => !near(pts[k], lay.positions[k], 0.01));
    if (lay.error || off.length) bad.push(`(5) 1,200 × 900: a fresh layout for ${ns.width} × ${ns.height} (± 0.01): ${lay.error ?? off.slice(0, 3).join(', ')}`);
    bad.push(...hubProblems('(5) 1,200 × 900', pts, { apart: false, distance: 140 }));
    await y.page.close();
  }
  assert.deepEqual(bad, [], 'R257 Live updates (D-2958, AP-2327) and size changes on the new layout (AC-79)');
});

// ================================================================================================ FR-GRP-05 AC-16

test('fr_grp_05_ac16_every_label_of_the_new_small_rings', async ({ browser }) => {
  test.setTimeout(300_000);
  const bad: string[] = [];
  const TITLES: Record<string, number> = { [GL.tri]: 4, [GL.domacnost]: 8, [GL.pristav]: 12 };
  for (const [centre, n] of Object.entries(TITLES)) {
    for (const view of ['full', 'p288', 'tall'] as const) {
      const x = await open(browser, view, centre, 1, n);
      const what = `${centre} (${view})`;
      // The labels are those of the new small ring (R257): the drawn ring is the fresh layout's.
      bad.push(...(await freshRing(`${what}: the new ring`, x, centre)));
      const z = await zoomOf(x.page, x.at);
      if (Math.abs(z - 1) > 0.0005) bad.push(`${what}: the first-paint scale is exactly 1.000 (got ${z})`);
      const ls = await graphLabels(x.page, x.at);
      const boxes = await screenBoxes(x.page, x.at);
      const depthOf = new Map(boxes.map((b) => [b.k, b.depth]));
      const want = view === 'full' ? ls : ls.filter((l) => depthOf.get(l.k) === 1);
      const hidden = want.filter((l) => l.shown !== 'true').map((l) => l.k);
      if (hidden.length) bad.push(`${what}: ${view === 'full' ? 'every label' : 'every depth-1 label'} shown (${hidden.join(', ')})`);
      const cut = ls.filter((l) => /…$/.test(l.text)).map((l) => `${l.k}: ${l.text}`);
      if (cut.length) bad.push(`${what}: no label cut (${cut.join(', ')})`);
      await x.page.close();
    }
  }
  assert.deepEqual(bad, [], 'Tři sousedé, Domácnost and Přístav at depth 1: every label shown at scale 1 (R254\'s targets, AP-2329)');
});
