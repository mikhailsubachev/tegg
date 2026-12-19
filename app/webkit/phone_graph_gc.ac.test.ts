// Slice GC, L5p (projects `phone-webkit`, `phone-chromium`): graphs show clusters on the phone's graph pages
// (docs/acceptance/graph-clusters.md): FR-GRP-01 AC-91, AC-98, AC-99, AC-101, FR-GRP-04 AC-13, FR-GRP-05 AC-22, FR-GRP-07
// AC-8, FR-UX-08 AC-50. The Mac's parts and the readings are in graph_gc.ac.test.ts. Contract docs/contracts/v1-graph.md
// §27. Written from the ACs and the contract only (D-61); lookups go through `must`/`eventually` and node:assert (TS-I1).
//
// Reading: "the phone" is its full-screen graph page (the local graph and the graph of the vault).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { convexHull, groupsOf, hubKey, k8, k8g, outsideHull, type Pair } from '../test/graph-clusters-data';
import { GL, TRICITKA, drawnEdges, edgeInfos, focused, layoutPoints, markBoxes, marks, nodeOf, positions, samePlaces, zoomOf, type FakeVault } from './graph-helpers';
import { GRAPH_VAULT_PATH, P, canvasBox, eventually, must, nfc, sleep, startPhoneGraph, waitNodes, zoomButton } from './phone-graph-helpers';
import { FRAME, writesSeen, type PhoneHandle } from './phone-helpers';
import {
  canvasSize, focusNode, framesOf, fromQuick, glideProblems, holdFinal, localVault, marksOf, movedNodes, offCentre, outsideCanvas, recordFrames, reducedProblems, releaseFinal,
  sharedLayout, synthVault, waitState,
} from './graph-clusters-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });
test.describe.configure({ timeout: 240_000 });

const NARROW = { width: 360, height: 640 };
type Graph = { centre: string; depth: 1 | 2 | 3; n: number } | { n: number };
type Open = { page: Page; core: PhoneHandle; local: boolean; n: number };
const PLAN3 = { centre: P.plan, depth: 3, n: 23 } as const, TRI1 = { centre: TRICITKA.centre, depth: 1, n: 30 } as const;
const SOUH2 = { centre: GL.souhvezdi, depth: 2, n: 150 } as const, ROZ2 = { centre: P.rozcestnik, depth: 2, n: 161 } as const;
const HUB1 = hubKey(1);
const K8_LOCAL = { centre: HUB1, depth: 3, n: 87 } as const;
const VAULT25 = { n: 25 } as const;
const all = (page: Page) => page.locator('body');

async function open(browser: Browser, name: string, g: Graph, o: {
  vault?: FakeVault; viewport?: { width: number; height: number }; hold?: boolean; record?: boolean; reduce?: boolean; theme?: 'light' | 'dark'; graph?: Record<string, unknown>; hiddenVaultTypes?: string[];
} = {}): Promise<Open> {
  const viewport = o.viewport ?? FRAME;
  const page = await browser.newPage({ viewport, hasTouch: true, isMobile: name === 'chromium' });
  if (o.hold) await holdFinal(page);
  if (o.record) await recordFrames(page);
  const local = 'centre' in g;
  const core = await startPhoneGraph(page, {
    route: local ? `graph/${nfc(g.centre)}` : 'graph', viewport, theme: o.theme, ...(o.reduce ? { reducedMotion: 'reduce' as const } : {}),
    ...(o.vault ?? local ? { vault: o.vault ?? localVault() } : {}), ...(local ? { graph: { depth: g.depth, ...(o.graph ?? {}) } } : {}),
    ...(o.hiddenVaultTypes ? { uiState: vaultUi(o.hiddenVaultTypes) } : {}),
  });
  await must(canvasBox(page), 'the phone\'s graph page', 10_000);
  assert.equal((await waitNodes(page, g.n, 15_000)).length, g.n, `setup: ${g.n} nodes drawn`);
  return { page, core, local, n: g.n };
}
/** A stored `graph.vault` with hidden types (§24.6). */
function vaultUi(hiddenTypes: string[]) {
  return {
    version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'click', hoverDelay: 1000 },
    vaults: { [nfc(GRAPH_VAULT_PATH)]: { graph: { vault: { hiddenTypes } } } },
  } as never;
}
async function shared(x: Open) {
  const cmd = x.local ? 'graph_neighbourhood' : 'graph_vault';
  const c = [...(await x.core.calls())].reverse().find((y) => y.cmd === cmd && y.ok);
  assert.ok(c, `the fake core answered ${cmd}`);
  const s = await sharedLayout(x.page, c!.result, await canvasSize(x.page, all(x.page)));
  assert.equal(s.error, null, 'the shared layout runs in the page (§27.1, §27.8)');
  return s;
}
const settled = (x: Open, ms?: number) => waitState(x.page, 'settled', all(x.page), ms);
const quick = (x: Open) => waitState(x.page, 'quick', all(x.page));

// ================================================================================================ FR-GRP-01 AC-91

for (const [name, g, vault] of [['k8_vault', { n: 136 }, () => synthVault(k8())], ['k8g_vault', { n: 154 }, () => synthVault(k8g())], ['k8', K8_LOCAL, () => synthVault(k8())], ['plan', PLAN3, localVault]] as const) {
  test(`fr_grp_01_ac91_one_layout_for_every_view_phone_${name}`, async ({ browser, browserName }) => {
    const x = await open(browser, browserName, g, { vault: vault(), hold: true });
    await quick(x);
    const want = await shared(x);
    assert.deepEqual(movedNodes(want.quick, await layoutPoints(x.page, all(x.page)), 0.6), [], '(1) the quick picture is the shared function\'s (± 0.6 px)');
    await releaseFinal(x.page);
    await settled(x);
    assert.deepEqual(movedNodes(want.final, await layoutPoints(x.page, all(x.page)), 0.6), [], '(1) the final picture is the shared function\'s (± 0.6 px)');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-01 AC-98

test('fr_grp_01_ac98_centre_pinned_and_drawing_centred_phone', async ({ browser, browserName }) => {
  const x = await open(browser, browserName, K8_LOCAL, { vault: synthVault(k8()), hold: true });
  const bad: string[] = [];
  for (const step of ['quick', 'settled'] as const) {
    if (step === 'settled') await releaseFinal(x.page);
    await waitState(x.page, step, all(x.page));
    const at = (await layoutPoints(x.page, all(x.page)))[nfc(HUB1)];
    if (!(Math.abs(at.x) <= 0.01 && Math.abs(at.y) <= 0.01)) bad.push(`${step}: the centre at (0, 0) in drawing units (${at.x}, ${at.y})`);
    const off = await offCentre(x.page, all(x.page));
    if (off) bad.push(`${step}: ${off}`);
    const c = (await markBoxes(x.page, all(x.page))).find((b) => b.k === nfc(HUB1))!;
    if (!c.centreRing || Math.abs(c.w - 16) > 0.1) bad.push(`${step}: the centre has its ring and is 16 px (${JSON.stringify(c)})`);
    const out = await outsideCanvas(x.page, x.n, all(x.page));
    if (out.length) bad.push(`${step}: every mark inside the canvas: ${out.slice(0, 4).join(', ')}`);
  }
  assert.deepEqual(bad, [], 'the centre is pinned and the whole drawing centred');
  await x.page.close();
});

// ================================================================================================ FR-GRP-01 AC-99

for (const [size, viewport] of [['412x915', FRAME], ['360x640', NARROW]] as const) {
  for (const [name, g] of [['plan', PLAN3], ['tricitka', TRI1], ['souhvezdi', SOUH2], ['rozcestnik', ROZ2]] as const) {
    test(`fr_grp_01_ac99_whole_drawing_inside_the_canvas_phone_${size}_${name}`, async ({ browser, browserName }) => {
      const x = await open(browser, browserName, g, { viewport, hold: true });
      await quick(x);
      assert.deepEqual(await outsideCanvas(x.page, x.n, all(x.page)), [], 'the quick picture: every mark inside the canvas');
      await releaseFinal(x.page);
      await settled(x);
      assert.deepEqual(await outsideCanvas(x.page, x.n, all(x.page)), [], 'the final picture: every mark inside the canvas');
      const z0 = await zoomOf(x.page, all(x.page));
      await (await must(zoomButton(x.page, 'Zoom in'), 'Zoom in')).first().click();
      assert.ok((await eventually(() => zoomOf(x.page, all(x.page)), (z) => z > z0 * 1.2, 1500)) > z0 * 1.2, 'setup: zoomed in');
      await (await must(zoomButton(x.page, 'Fit to screen'), 'Fit to screen')).first().click();
      const z1 = await eventually(() => zoomOf(x.page, all(x.page)), (z) => Math.abs(z - z0) <= 0.01, 1500);
      assert.ok(Math.abs(z1 - z0) <= 0.01, `Fit to screen gives the final picture's zoom again (${z0} → ${z1})`);
      await x.page.close();
    });
  }
}

// ================================================================================================ FR-GRP-01 AC-101

for (const [name, g, links] of [['souhvezdi', SOUH2, 158], ['vault', VAULT25, 27]] as const) {
  test(`fr_grp_01_ac101_quick_picture_then_one_glide_phone_${name}`, async ({ browser, browserName }) => {
    const x = await open(browser, browserName, g, { record: true });
    await settled(x);
    const places = await positions(x.page, all(x.page));
    await sleep(1000);
    assert.deepEqual(samePlaces(places, await positions(x.page, all(x.page)), 0.05), [], '(3) nothing moves in the 1,000 ms after the final mark');
    const f = fromQuick(await framesOf(x.page), x.n);
    assert.equal(f[0]?.edges, links, `(1) the quick picture draws all ${x.n} nodes and ${links} links`);
    assert.deepEqual(glideProblems(f, name), [], '(2) one glide to the final positions');
    assert.deepEqual(movedNodes((await shared(x)).final, await layoutPoints(x.page, all(x.page)), 0.6), [], '(2) which are the final pass\'s');
    const m = await marks(x.core);
    assert.deepEqual([m.filter((y) => y === 'graph-ready').length, m.filter((y) => y === 'graph-settled').length], [1, 1], '`graph-ready` and `graph-settled` are marked once each');
    const sent = (await x.core.calls()).map((c) => c.cmd).filter((c) => c === 'graph_neighbourhood' || c === 'graph_vault');
    assert.deepEqual(sent, [x.local ? 'graph_neighbourhood' : 'graph_vault'], '(4) one request');
    assert.deepEqual(await writesSeen(x.core), [], '(4) nothing is written');
    await x.page.close();
  });
}

// ================================================================================================ FR-GRP-04 AC-13

test('fr_grp_04_ac13_small_groups_and_unlinked_notes_outside_phone', async ({ browser, browserName }) => {
  const x = await open(browser, browserName, { n: 19 }, { hiddenVaultTypes: ['tag'] });
  await settled(x);
  const pts = await layoutPoints(x.page, all(x.page)), links = (await drawnEdges(x.page, all(x.page))).map((e) => [e.a, e.b] as Pair);
  const groups = groupsOf(Object.keys(pts).sort(), links), hull = convexHull(groups[0].map((k) => pts[k]));
  const fill = (k: string) => nodeOf(x.page, k, all(x.page)).first().locator('[data-node-mark]').first().evaluate((e) => getComputedStyle(e).fill);
  for (const k of [P.osamela, P.faktury].map(nfc)) {
    assert.ok(!groups[0].includes(k), `setup: ${k} isn't in the largest group`);
    assert.ok(outsideHull(pts[k], hull), `(2) ${k} lies outside the hull of the largest group`);
    assert.equal(await fill(k), await fill(P.vydaje), `(2) ${k} has the colour of any Page`);
  }
  await x.page.close();
});

// ================================================================================================ FR-GRP-05 AC-22

for (const theme of ['light', 'dark'] as const) {
  test(`fr_grp_05_ac22_lighter_links_above_fourteen_phone_${theme}`, async ({ browser, browserName }) => {
    for (const [what, g, spoke, rest] of [['Plán d3', PLAN3, 0.3, 0.2], ['the vault graph', VAULT25, 0.2, 0.2], ['Plán d1', { centre: P.plan, depth: 1, n: 10 }, 0.5, 0.22]] as const) {
      const x = await open(browser, browserName, g, { theme });
      await settled(x);
      const centre = 'centre' in g ? nfc(g.centre) : null, es = await edgeInfos(x.page, all(x.page));
      assert.ok(es.length > 0, `${what}: links are drawn`);
      assert.deepEqual(es.filter((e) => e.strokeOpacity !== (centre && (e.a === centre || e.b === centre) ? spoke : rest)).map((e) => `${e.pair} ${e.strokeOpacity}`), [], `${theme}, ${what}: ${spoke} on links to the centre, ${rest} on the others`);
      await x.page.close();
    }
  });
}

// ================================================================================================ FR-GRP-07 AC-8

test('fr_grp_07_ac8_dots_grow_smoothly_with_a_minimum_phone_of_a_thousand', async ({ browser, browserName }) => {
  const x = await open(browser, browserName, { centre: P.rozcestnik, depth: 3, n: 1000 }, { viewport: NARROW });
  await settled(x, 120_000);
  const thin = async () => (await marksOf(x.page, all(x.page))).filter((m) => m.box.r - m.box.l < 3.9).map((m) => `${m.k} ${(m.box.r - m.box.l).toFixed(2)}`);
  assert.deepEqual((await thin()).slice(0, 5), [], '(3) at the first camera no dot is narrower than 4 px on screen (± 0.1)');
  const out = await must(zoomButton(x.page, 'Zoom out'), 'Zoom out');
  for (let i = 0; i < 25 && (await out.first().isEnabled()); i++) await out.first().click();
  await sleep(500);
  assert.deepEqual((await thin()).slice(0, 5), [], '(3) nor at the furthest zoom out');
  await x.page.close();
});

// ================================================================================================ FR-UX-08 AC-50

for (const [name, g, node] of [['souhvezdi', SOUH2, 'Pages/Souhvězdí/Hvězda 03.md'], ['vault', VAULT25, P.rozpocet]] as const) {
  test(`fr_ux_08_ac50_no_glide_under_reduce_motion_phone_${name}`, async ({ browser, browserName }) => {
    const x = await open(browser, browserName, g, { record: true, reduce: true });
    await settled(x);
    await sleep(500);
    assert.deepEqual(reducedProblems(fromQuick(await framesOf(x.page), x.n), name), [], 'the quick picture, then the final one, and no third place');
    await x.page.close();
  });
  test(`fr_ux_08_ac50_no_glide_under_reduce_motion_phone_${name}_focus`, async ({ browser, browserName }) => {
    for (const reduce of [true, false]) {
      const x = await open(browser, browserName, g, { hold: true, reduce });
      await quick(x);
      await focusNode(x.page, node, all(x.page));
      assert.equal((await focused(x.page)).key, nfc(node), 'setup: the keyboard focus is on the node');
      await releaseFinal(x.page);
      await settled(x);
      assert.equal((await focused(x.page)).key, nfc(node), `Reduce motion ${reduce ? 'on' : 'off'}: the focus stays on it`);
      await x.page.close();
    }
  });
}
