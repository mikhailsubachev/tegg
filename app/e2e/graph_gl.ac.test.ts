// Slice GL real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph.md part six "Real-app
// tests": FR-GRP-01 AC-74 (1) in the panel (Tři sousedé in a window as tall as the screen allows, the size printed) and
// in the full view, AC-77 in the full view (Domácnost at depth 2, positions from the nodes' accessibility frames), AC-79
// (1) with the helper process; NFR-PERF-11 AC-6 (2)'s Souhvězdí report (graph-request → graph-ready, 20 runs, no
// target). The overlay graph-hubs is copied over the temporary copy of the graph vault, Souhvězdí written at run time;
// TEGG_TEST=1 with the graph test clock and a temporary Application Support (D-62). Keys go only to Tegg (D-799).
// Written from the ACs and the contract only (D-61).
//
// Readings (RT points): a node's position is its accessibility frame's centre. The frame holds the mark and the label
// below it, so its centre sits a fixed distance below the mark's for marks of one size and one-line labels: Tři
// sousedé's ring is checked as the circle through Balkon, Půda and Sklep (a common offset leaves the radius and the
// angles unchanged), with the canvas's size from the `Local graph: …` group's frame. AC-77's comparisons are between
// frame centres (± 3 px for the offset between mark sizes).
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { appiumDown, needInGroup, ready, shown, sleep, support, tmp, waitFor } from './helpers/capture.ts';
import { cleanupGraph, externalWrite, graphCopy, graphRoute, launchOn, noteRoute, type GraphCtx } from './helpers/graph.ts';
import { canvasFrame, circleThrough, copyHubs, nodeCentres, nodeFrame, screenSize, windowTo, writeSouhvezdi } from './helpers/graph_gl.ts';
import { lastRequestToReady, p95, readMarks } from './perf_graph.ts';

after(appiumDown);
process.on('exit', appiumDown);

const TRI = 'Pages/Tři sousedé/Tři sousedé.md';
const DOM = 'Pages/Domácnost/Domácnost.md';
const SKLEP = 'Pages/Tři sousedé/Sklep.md';
const SOUHVEZDI = 'Pages/Souhvězdí/Souhvězdí.md';
const HUBS = ['Zahrada', 'Dílna', 'Knihovna', 'Kuchyně', 'Garáž'];
const LEAVES: Record<string, number> = { Zahrada: 8, Dílna: 7, Knihovna: 9, Kuchyně: 6, Garáž: 6 };
const ringMinOf = (w: number, h: number) => Math.min(140, Math.max(90, 0.25 * Math.min(w, h)));
type Pt = { x: number; y: number };
const angleOf = (p: Pt, c: Pt) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
const angleOff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function fresh(name: string, o: { full?: Record<string, unknown>; panel?: Record<string, unknown>; panelWidth?: number; souhvezdi?: boolean } = {}): GraphCtx {
  const base = tmp(`gl-${name}`);
  const vault = graphCopy(base);
  copyHubs(vault);
  if (o.souhvezdi) writeSouhvezdi(vault);
  const graph = { ...(o.full ? { full: o.full } : {}), ...(o.panel ? { panel: o.panel } : {}) };
  const sup = support(base, {
    ui: {
      rightPanel: { open: true, tab: 'graph', width: o.panelWidth ?? 288 }, preview: { mode: 'click' },
      ...(o.full || o.panel ? { vaults: { [realpathSync(vault).normalize('NFC')]: { graph } } } : {}),
    },
  });
  return { base, vault, sup, log: join(base, 'perf-0.jsonl'), runs: 0 };
}
/** AC-74 (1) from the frames: the circle through the three neighbours, its radius and angles. */
async function triRing(d: Awaited<ReturnType<typeof launchOn>>, where: string): Promise<string[]> {
  const bad: string[] = [];
  const pts = await nodeCentres(d, ['Balkon', 'Půda', 'Sklep']);
  const cv = await canvasFrame(d);
  if (!pts.Balkon || !pts['Půda'] || !pts.Sklep || !cv) return [`${where}: Balkon, Půda, Sklep and the canvas have accessibility frames`];
  console.log(`FR-GRP-01 AC-74 (1) ${where}: canvas ${cv.width} × ${cv.height}`);
  const want = ringMinOf(cv.width, cv.height);
  const c = circleThrough(pts.Balkon, pts['Půda'], pts.Sklep);
  if (Math.abs(c.r - want) > 1.5) bad.push(`${where}: radius ringMin ${want} for ${cv.width} × ${cv.height} (± 1; got ${c.r.toFixed(1)})`);
  for (const [t, a] of [['Balkon', -90], ['Půda', 30], ['Sklep', 150]] as const) {
    const got = angleOf(pts[t], c);
    if (angleOff(got, a) > 1.5) bad.push(`${where}: ${t} at ${a}° (got ${got.toFixed(1)}°)`);
  }
  const centre = await nodeFrame(d, 'Tři sousedé, Page');
  if (centre && Math.abs(centre.x + centre.width / 2 - c.x) > 2) bad.push(`${where}: the ring centred on Tři sousedé across (± 2; ${(centre.x + centre.width / 2).toFixed(1)} vs ${c.x.toFixed(1)})`);
  return bad;
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-74 (1)

test('fr_grp_01_ac74_small_graphs_keep_a_natural_size', { timeout: 600_000 }, async () => {
  await ready();
  const bad: string[] = [];
  {
    // The panel at 400 px in a window as tall as the screen allows (the tall panel's L6 form).
    const c = fresh('ac74-panel', { panel: { depth: 1 }, panelWidth: 400 });
    try {
      const d = await launchOn(c, noteRoute(TRI));
      const s = screenSize();
      windowTo(1440, s.height - 25);
      await sleep(1200);
      assert.ok(await shown(d, 'Balkon, Page', 5000), 'the panel draws Tři sousedé\'s graph');
      bad.push(...(await triRing(d, `the panel at 400 px (screen ${s.width} × ${s.height})`)));
    } finally {
      await cleanupGraph(c);
    }
  }
  {
    const c = fresh('ac74-full', { full: { depth: 1 } });
    try {
      const d = await launchOn(c, graphRoute(TRI));
      windowTo(1440, 980);
      await sleep(1200);
      assert.ok(await shown(d, 'Balkon, Page', 5000), 'the full view draws Tři sousedé\'s graph');
      bad.push(...(await triRing(d, 'the full view at 1,440 × 980')));
    } finally {
      await cleanupGraph(c);
    }
  }
  assert.deepEqual(bad, [], 'AC-74 (1): Balkon, Půda, Sklep on a circle of radius ringMin at −90°, 30°, 150°');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-77

test('fr_grp_01_ac77_hubs_keep_apart', { timeout: 600_000 }, async () => {
  await ready();
  const c = fresh('ac77', { full: { depth: 2 } });
  try {
    const d = await launchOn(c, graphRoute(DOM));
    windowTo(1440, 980);
    await sleep(1500);
    assert.ok(await shown(d, 'Zahrada 01, Page', 5000), 'the full view draws Domácnost at depth 2');
    const titles = ['Domácnost', ...HUBS, 'Bylinky', 'Nářadí', 'Katalog', ...HUBS.flatMap((h) => Array.from({ length: LEAVES[h] }, (_, i) => `${h} ${String(i + 1).padStart(2, '0')}`))];
    const pts = await nodeCentres(d, titles);
    const missing = titles.filter((t) => !pts[t]);
    assert.deepEqual(missing, [], 'every node of Domácnost at depth 2 has an accessibility frame');
    const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
    const bad: string[] = [];
    for (let i = 0; i < HUBS.length; i++) for (let j = i + 1; j < HUBS.length; j++) {
      const g = dist(pts[HUBS[i]], pts[HUBS[j]]);
      if (g < 210 - 3) bad.push(`(a) ${HUBS[i]}–${HUBS[j]} ${g.toFixed(1)} px apart (< 210)`);
    }
    for (const h of HUBS) for (let i = 1; i <= LEAVES[h]; i++) {
      const leaf = `${h} ${String(i).padStart(2, '0')}`;
      const other = HUBS.filter((x) => x !== h).find((x) => dist(pts[leaf], pts[x]) <= dist(pts[leaf], pts[h]));
      if (other) bad.push(`(b) ${leaf} nearer ${other} than ${h}`);
    }
    const zk = dist(pts.Zahrada, pts['Kuchyně']), dg = dist(pts['Dílna'], pts['Garáž']);
    if (!(dist(pts.Bylinky, pts.Zahrada) < zk && dist(pts.Bylinky, pts['Kuchyně']) < zk)) bad.push('(c) Bylinky between Zahrada and Kuchyně');
    if (!(dist(pts['Nářadí'], pts['Dílna']) < dg && dist(pts['Nářadí'], pts['Garáž']) < dg)) bad.push('(c) Nářadí between Dílna and Garáž');
    const t = ['Knihovna', 'Dílna', 'Garáž'];
    const closest = Math.min(dist(pts[t[0]], pts[t[1]]), dist(pts[t[0]], pts[t[2]]), dist(pts[t[1]], pts[t[2]]));
    for (const h of t) if (!(dist(pts.Katalog, pts[h]) < closest)) bad.push(`(c) Katalog nearer ${h} than the closest two of the three`);
    const cc = pts['Domácnost'];
    if (Math.abs(pts['Dílna'].x - cc.x) > 3 || !(pts['Dílna'].y < cc.y)) bad.push(`(4) Dílna directly above Domácnost (${JSON.stringify(pts['Dílna'])} vs ${JSON.stringify(cc)})`);
    const order = ['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně'];
    const a0 = angleOf(pts[order[0]], cc);
    const rel = order.map((x) => (angleOf(pts[x], cc) - a0 + 360) % 360);
    for (let i = 1; i < rel.length; i++) if (!(rel[i] > rel[i - 1])) bad.push(`(4) ${order[i]} after ${order[i - 1]} clockwise (${rel.map((v) => v.toFixed(1)).join(', ')})`);
    const cv = await canvasFrame(d);
    if (!cv || Math.abs(cv.x + cv.width / 2 - cc.x) > 3) bad.push(`(4) Domácnost at the canvas's centre across (± 3; ${JSON.stringify(cv)} vs ${JSON.stringify(cc)})`);
    assert.deepEqual(bad, [], 'AC-77 (a), (b), (c), (4) in the built app\'s full view, from the accessibility frames');
  } finally {
    await cleanupGraph(c);
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-79 (1)

test('fr_grp_01_ac79_live_updates_and_resizes_on_the_new_layout', { timeout: 600_000 }, async () => {
  await ready();
  const c = fresh('ac79', { full: { depth: 1 } });
  try {
    const d = await launchOn(c, graphRoute(DOM));
    windowTo(1440, 980);
    await sleep(1500);
    assert.ok(await shown(d, 'Klíče, Page', 5000), 'the full view draws Domácnost at depth 1');
    const text = readFileSync(join(c.vault, SKLEP), 'utf8');
    const check = async (order: string[], what: string): Promise<string[]> => {
      const bad: string[] = [];
      const pts = await nodeCentres(d, ['Domácnost', ...order]);
      const cc = pts['Domácnost'];
      if (!cc || order.some((t) => !pts[t])) return [`${what}: every node has a frame`];
      // the ring's angles in the order, 360/n apart from the top (an ellipse keeps the order, not the angle: checked
      // as each next node clockwise from the previous one, the first directly above)
      if (Math.abs(pts[order[0]].x - cc.x) > 3 || !(pts[order[0]].y < cc.y)) bad.push(`${what}: ${order[0]} directly above the centre`);
      const a0 = angleOf(pts[order[0]], cc);
      const rel = order.map((t) => (angleOf(pts[t], cc) - a0 + 360) % 360);
      for (let i = 1; i < rel.length; i++) if (!(rel[i] > rel[i - 1])) bad.push(`${what}: ${order[i]} after ${order[i - 1]} clockwise (${rel.map((v) => v.toFixed(1)).join(', ')})`);
      const cv = await canvasFrame(d);
      if (!cv || Math.abs(cv.x + cv.width / 2 - cc.x) > 3) bad.push(`${what}: the centre stays at the canvas's centre across`);
      // the circle through three slots of a ring with no cap binding (a natural ring: rx = ry)
      const k = order.length;
      const circ = circleThrough(pts[order[0]], pts[order[Math.floor(k / 3)]], pts[order[Math.floor((2 * k) / 3)]]);
      const off = order.filter((t) => Math.abs(Math.hypot(pts[t].x - circ.x, pts[t].y - circ.y) - circ.r) > 2);
      if (off.length) bad.push(`${what}: the ${k} on one circle of the natural radius (± 2): ${off.join(', ')}`);
      return bad;
    };
    const bad: string[] = [];
    externalWrite(join(c.vault, SKLEP), `${text.trimEnd()}\nViz [[Domácnost]].\n`);
    assert.ok(await waitFor(() => shown(d, 'Sklep, Page', 200), 2000), 'Sklep joins within 2 s');
    await sleep(800);
    bad.push(...(await check(['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně', 'Sklep', 'Adresa', 'Klíče'], '+ Sklep')));
    externalWrite(join(c.vault, SKLEP), text);
    assert.ok(await waitFor(async () => !(await shown(d, 'Sklep, Page', 200)), 3000), 'Sklep leaves');
    await sleep(800);
    bad.push(...(await check(['Dílna', 'Knihovna', 'Zahrada', 'Garáž', 'Kuchyně', 'Adresa', 'Klíče'], '− Sklep')));
    assert.deepEqual(bad, [], 'AC-79 (1): the ring re-spaces on a fresh layout with the helper process');
  } finally {
    await cleanupGraph(c);
  }
});

// ------------------------------------------------------------------------------------------------ NFR-PERF-11 AC-6 (2)

test('nfr_perf_11_ac6_layout_time_in_hub_mode', { timeout: 30 * 60_000 }, async () => {
  await ready();
  const c = fresh('perf', { full: { depth: 1 }, souhvezdi: true });
  try {
    const d = await launchOn(c, graphRoute(SOUHVEZDI));
    windowTo(1440, 980);
    await sleep(1000);
    const times: number[] = [];
    for (let i = 0; i < 20; i++) {
      const from1 = readMarks(c.log).length;
      await (await needInGroup(d, 'Depth', '1')).click();
      if (i > 0) assert.ok(await waitFor(() => lastRequestToReady(c.log, from1) !== null, 10_000), `run ${i}: depth 1 painted`);
      const from = readMarks(c.log).length;
      await (await needInGroup(d, 'Depth', '2')).click();
      assert.ok(await waitFor(() => lastRequestToReady(c.log, from) !== null, 10_000), `run ${i}: graph-request → graph-ready at depth 2`);
      times.push(lastRequestToReady(c.log, from)!);
    }
    // The run must be on GL's layout: Souhvězdí at depth 2 is in hub mode, Hvězda 02 directly above the centre.
    const pts = await nodeCentres(d, ['Souhvězdí', 'Hvězda 02']);
    assert.ok(pts['Souhvězdí'] && pts['Hvězda 02'] && Math.abs(pts['Hvězda 02'].x - pts['Souhvězdí'].x) <= 3 && pts['Hvězda 02'].y < pts['Souhvězdí'].y, `Souhvězdí d2 drawn on the hub ring: Hvězda 02 directly above (${JSON.stringify(pts)})`);
    console.log(`NFR-PERF-11 AC-6 (2): Souhvězdí d2 in the built app's full view, graph-request → graph-ready p95 ${p95(times).toFixed(1)} ms of 20 runs (${times.map((t) => t.toFixed(0)).join(', ')} ms), reported without a target`);
  } finally {
    await cleanupGraph(c);
  }
});
