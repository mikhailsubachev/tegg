// Slice GL real-app tests (L6, Appium mac2 on the built test app, D-382): docs/acceptance/graph.md part six "Real-app
// tests": FR-GRP-01 AC-74 (1) in the panel (Tři sousedé in a window as tall as the screen allows, the size printed) and
// in the full view, AC-79 (1) with the helper process. (AC-77 and NFR-PERF-11 AC-6, above 14 nodes, were replaced with
// slice GC, D-3440.) The overlay graph-hubs is copied over the temporary copy of the graph vault;
// TEGG_TEST=1 with the graph test clock and a temporary Application Support (D-62). Keys go only to Tegg (D-799).
// Written from the ACs and the contract only (D-61).
//
// AC-79's order round the ring: the old order, or one with fewer crossing links (D-3444, D-3446; test/graph-ring-order.ts).
//
// Readings (RT points): a node's position is its accessibility frame's centre. The frame holds the mark and the label
// below it, so its centre sits a fixed distance below the mark's for marks of one size and one-line labels: Tři
// sousedé's ring is checked as the circle through Balkon, Půda and Sklep (a common offset leaves the radius and the
// angles unchanged), with the canvas's size from the `Local graph: …` group's frame.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { appiumDown, ready, shown, sleep, support, tmp, waitFor } from './helpers/capture.ts';
import { cleanupGraph, externalWrite, graphCopy, graphRoute, launchOn, noteRoute, type GraphCtx } from './helpers/graph.ts';
import { orderProblems } from '../test/graph-ring-order.ts';
import { canvasFrame, circleThrough, copyHubs, nodeCentres, nodeFrame, screenSize, windowTo } from './helpers/graph_gl.ts';

after(appiumDown);
process.on('exit', appiumDown);

const TRI = 'Pages/Tři sousedé/Tři sousedé.md';
const DOM = 'Pages/Domácnost/Domácnost.md';
const SKLEP = 'Pages/Tři sousedé/Sklep.md';
const ringMinOf = (w: number, h: number) => Math.min(140, Math.max(90, 0.25 * Math.min(w, h)));
type Pt = { x: number; y: number };
const angleOf = (p: Pt, c: Pt) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI;
const angleOff = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

function fresh(name: string, o: { full?: Record<string, unknown>; panel?: Record<string, unknown>; panelWidth?: number } = {}): GraphCtx {
  const base = tmp(`gl-${name}`);
  const vault = graphCopy(base);
  copyHubs(vault);
  const graph = { ...(o.full ? { full: o.full } : {}), ...(o.panel ? { panel: o.panel } : {}) };
  const sup = support(base, {
    ui: {
      rightPanel: { open: true, tab: 'graph', width: o.panelWidth ?? 288 }, preview: { mode: 'click' },
      ...(o.full || o.panel ? { vaults: { [realpathSync(vault).normalize('NFC')]: { graph } } } : {}),
    },
  });
  return { base, vault, sup, log: join(base, 'perf-0.jsonl'), runs: 0 };
}
/** The graph of Domácnost and its neighbours as `orderProblems` reads it, with the links the vault's files hold now. */
function ringOf(vault: string, titles: string[]) {
  const path = (t: string) => (t === 'Sklep' ? SKLEP : `Pages/Domácnost/${t}.md`);
  const all = ['Domácnost', ...titles];
  const edges = all.flatMap((a) => [...readFileSync(join(vault, path(a)), 'utf8').matchAll(/\[\[([^\]|#]+)/g)]
    .map((m) => m[1].normalize('NFC')).filter((b) => b !== a && all.includes(b)).map((b) => ({ a: { path: path(a) }, b: { path: path(b) } })));
  assert.ok(edges.length >= titles.length, `setup: Domácnost links its ${titles.length} neighbours (${edges.length} links read)`);
  return { centre: 'Domácnost', nodes: all.map((t) => ({ key: t, node: { id: { path: path(t) }, depth: t === 'Domácnost' ? 0 : 1 } })), edges };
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
    const check = async (old: string[], what: string): Promise<string[]> => {
      const bad: string[] = [];
      const pts = await nodeCentres(d, ['Domácnost', ...old]);
      const cc = pts['Domácnost'];
      if (!cc || old.some((t) => !pts[t])) return [`${what}: every node has a frame`];
      // The drawn order, clockwise from the node nearest the top; D-3444 says which orders are right.
      const fromTop = (t: string) => (angleOf(pts[t], cc) + 450) % 360;
      const order = [...old].sort((a, b) => fromTop(a) - fromTop(b));
      if (360 - fromTop(order[order.length - 1]) < fromTop(order[0])) order.unshift(order.pop()!);
      bad.push(...orderProblems(what, ringOf(c.vault, old), order, old));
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
