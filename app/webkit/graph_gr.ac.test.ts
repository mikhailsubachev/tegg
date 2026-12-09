// Slice GR-1, L5 (WebKit + fake core): the redrawn local graph in the full view (docs/acceptance/graph.md part four,
// R242…R246; docs/contracts/v1-graph.md §19). Tiles up to 14 drawn nodes and dots above (FR-GRP-05 AC-7, AC-8), labels
// (AC-9, AC-10), size by links on by default (FR-GRP-07 AC-5, AC-6), pills (FR-GRP-08 AC-7), quiet edges in two tiers
// (FR-GRP-01 AC-51), the ring (AC-52), the cap's banner (AC-53), no overlaps (AC-54), the walk without kinds (AC-55), the
// highlight (FR-GRP-03 AC-10), no connection toggles and presets of types (FR-GRP-02 AC-36…AC-41), the hover ring
// (FR-LNK-12 AC-22), no List (FR-UX-08 AC-33, AC-34, FR-UX-03 AC-64), no writes from old state (FR-SYN-06 AC-62), themes
// (FR-UX-05 AC-33) and strings (NFR-OTH-02 AC-31). D-1164's rule: `preview.mode = click` stored unless a test says
// otherwise. Full view: Plán at depth 1, 820 × 640 canvas at 100 %. Written from the ACs and the contract only (D-61);
// every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  CUT, P, VAULT_PATH, banner, canvas, checked, click, clickEmpty, clickNode, closestGap, depthBtn, drawn, drawnEdges, edgeInfos,
  eventually, expectedGrText, filters, filtersBtn, flat, fullState, graphLabels, graphVault, hoverRing, labelInvariants, labelOf, main, markBox, markBoxes,
  must, nfc, nodeDescription, nodeOf, noneBtn, openGraph, openPresetMenu, choosePreset, pauseClock, pointAt, presetBtn, presetIs, presetState, presetsText,
  presetsVault, ringAnimations, ringCentre, saveAs, saveDialog, seen, sizeBox, sleep, tokenColour, typeBox, typesGroup, uiG3, uiWrites, updateBtn, waitDrawn,
  writeCutNotes, zoomIn, zoomOut, graphYml, presetWrites, edgeTier, type MarkBox,
} from './graph-helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';
import { hubFiles } from '../../tests/fixtures/vaults/graph/make-hub.mjs';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const FX = { previewMode: 'click' as const };
const PRESETS = (text: string | null, edit?: (f: Record<string, string>) => void) => presetsVault(text, edit);
const D1_OBJECTS = [P.plan, P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, P.recept];
const D2_DEPTH2 = [P.jana, P.vydaje, P.petr, P.smlouva, P.bez, P.chybna];
const sizeOf = (b: MarkBox[], k: string) => b.find((x) => x.k === nfc(k));
/** Waits until the canvas draws `n` marks (`[data-node-mark]`), returns them. */
async function marksDrawn(page: Page, n: number, ms = 4000, at?: Parameters<typeof markBoxes>[1]): Promise<MarkBox[]> {
  return eventually(() => markBoxes(page, at), (b) => b.length === n && b.every((x) => x.w > 0), ms);
}
async function depth(page: Page, d: 1 | 2 | 3, n: number) {
  await click(depthBtn(page, d), `Depth ${d}`);
  await waitDrawn(page, n, 4000);
}
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol;
async function hubAt(page: Page, path: string, d: 1 | 2 | 3, o: Record<string, unknown> = {}) {
  return openGraph(page, path, { ...FX, vault: graphVault({ hub: true }), graph: { depth: d }, ...o });
}

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-7

test('fr_grp_05_ac7_tiles_up_to_fourteen_nodes', async ({ page }) => {
  const core = await openGraph(page, P.plan, FX);
  const b1 = await marksDrawn(page, 10);
  assert.deepEqual(b1.filter((b) => !b.k.startsWith('tag:')).map((b) => [b.k, b.shape, b.icon]).sort(),
    D1_OBJECTS.map((k) => [nfc(k), 'tile', true]).sort(), '(1) every object node a tile with its [data-icon]');
  assert.deepEqual(D1_OBJECTS.map((k) => [sizeOf(b1, k)?.step, Math.round(sizeOf(b1, k)?.w ?? -1)]),
    [['centre', 38], ['medium', 32], ['medium', 32], ['small', 28], ['small', 28], ['small', 28], ['small', 28], ['small', 28]], '(2) 38 / 32 / 28 px');
  assert.equal(sizeOf(b1, P.plan)?.centreRing, true, '(2) Plán has [data-centre-ring]');
  for (const t of ['tag:účty', 'tag:nápad']) assert.deepEqual([sizeOf(b1, t)?.shape, near(sizeOf(b1, t)?.h ?? 0, 26, 0.5)], ['pill', true], `(2) ${t} a 26 px pill`);
  const zf = await nodeOf(page, P.zapis).first().evaluate((g) => {
    const m = g.querySelector('[data-node-mark]') as SVGElement | null;
    const shape = (m?.matches('rect, circle') ? m : m?.querySelector('rect, circle')) as SVGElement | null;
    return shape ? { fill: getComputedStyle(shape).fill, stroke: getComputedStyle(shape).stroke } : null;
  });
  assert.deepEqual(zf, { fill: await tokenColour(page, 'type-teal-bg'), stroke: await tokenColour(page, 'type-teal') }, '(1) Zápis\'s tile: --type-teal-bg fill, --type-teal border');
  // (3) Depth 2 with Tags hidden: 14 drawn, tiles.
  await click(typeBox(page, 'Tags'), 'the Tags type');
  await depth(page, 2, 14);
  const b3 = await marksDrawn(page, 14);
  assert.deepEqual(b3.filter((b) => b.shape !== 'tile').map((b) => b.k), [], '(3) every node a tile at 14 drawn');
  // (4) Osamělá links to Plán: 15 drawn, dots within 2 s.
  await core.setFile(P.osamela, '---\nid: 01JBGR0000000000000000R018\ntype: page\ntitle: Osamělá\ncreated: 2026-10-11T09:00:00+02:00\nmodified: 2026-10-11T09:00:00+02:00\n---\nJen [[Osamělá]], [[Nikde]] a [[2026-10-30]].\nViz [[Plán čtvrtletí]].\n');
  const b4 = await eventually(() => markBoxes(page), (b) => b.length === 15 && b.every((x) => x.shape === 'dot'), 2000);
  assert.deepEqual(b4.filter((b) => b.shape !== 'dot').map((b) => `${b.k}: ${b.shape}`), [], '(4) 15 drawn: every node a dot');
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, P.jana].map((k) => Math.round(sizeOf(b4, k)?.w ?? -1)), [16, 14, 14, 10], '(4) 16 / 14 / 10');
});

test('fr_grp_05_ac7_tiles_up_to_fourteen_nodes_depth_two_dots', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  const b = await marksDrawn(page, 19);
  assert.deepEqual(b.filter((x) => !x.k.startsWith('tag:') && x.shape !== 'dot').map((x) => x.k), [], '(5) 19 drawn: every object node a dot');
  assert.equal(b.filter((x) => x.shape === 'pill').length, 5, '(5) 5 pills');
  await depth(page, 1, 10);
  const t = await marksDrawn(page, 10);
  assert.deepEqual(t.filter((x) => !x.k.startsWith('tag:') && x.shape !== 'tile').map((x) => x.k), [], '(5) depth 1 again: tiles');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-8

test('fr_grp_05_ac8_dots_without_icons_hover_label_with_icon', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  const fill = (k: string) => nodeOf(page, k).first().evaluate((g) => {
    const m = g.querySelector('[data-node-mark]') as SVGElement | null;
    const s = (m?.matches('circle, rect') ? m : m?.querySelector('circle, rect')) as SVGElement | null;
    return s ? getComputedStyle(s).fill : null;
  }).catch(() => null);
  for (const [k, c] of [[P.rozpocet, 'orange'], [P.zapis, 'teal'], [P.jana, 'purple'], [P.ukol, 'blue'], [P.recept, 'gray']] as const) {
    assert.equal(await fill(k), await tokenColour(page, `type-${c}`), `(1) ${k}: --type-${c}`);
  }
  for (const step of ['zoom out', 'zoom out', 'zoom out', 'zoom in', 'zoom in', 'zoom in', 'zoom in', 'zoom in', 'zoom in', 'zoom in', 'zoom in', 'zoom in']) {
    await click(step === 'zoom in' ? zoomIn(page) : zoomOut(page), step).catch(() => {});
    const icons = (await markBoxes(page)).filter((b) => b.shape === 'dot' && b.icon).map((b) => b.k);
    assert.deepEqual(icons, [], `(2) no dot carries a [data-icon] (after ${step})`);
  }
});

test('fr_grp_05_ac8_dots_without_icons_hover_label_with_icon_hover', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  await pointAt(page, P.jana);
  const l = await eventually(() => labelOf(page, P.jana), (x) => x?.icon === 'user', 1500);
  assert.deepEqual([l?.icon, l?.text, l?.shown], ['user', 'Jana Nováková', 'true'], '(3) hovering Jana: the user icon before her label');
  await page.mouse.move(5, 5);
  assert.equal((await eventually(() => labelOf(page, P.jana), (x) => x?.icon === null, 1500))?.icon, null, '(3) leaving: no icon');
  await clickNode(page, P.jana);
  const prev = page.getByRole('complementary', { name: 'Preview', exact: true });
  await must(prev.locator('[data-icon="user"]'), '(4) the preview column with her type icon', 3000);
  await depth(page, 1, 10);
  const withIcon = (await graphLabels(page)).filter((x) => x.icon !== null).map((x) => x.k);
  assert.deepEqual(withIcon, [], '(5) tile mode: no label carries an icon');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-9

test('fr_grp_05_ac9_label_text_style_and_halo', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  const ls = await graphLabels(page);
  assert.ok(ls.length >= 14, `every object node has a [data-graph-label] (${ls.length})`);
  const text = await tokenColour(page, 'text'), muted = await tokenColour(page, 'muted'), canvasC = await tokenColour(page, 'canvas');
  for (const l of ls) {
    const d = l.k === nfc(P.plan) || [P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, P.recept].map(nfc).includes(l.k) ? 1 : 2;
    assert.deepEqual([l.fill, l.weight], d === 1 ? [text, '500'] : [muted, '400'], `(2) ${l.k}: ${d === 1 ? '--text 500' : '--muted 400'}`);
    assert.deepEqual([l.stroke, parseFloat(l.strokeWidth), l.paintOrder.startsWith('stroke')], [canvasC, 3.5, true], `(3) ${l.k}: the --canvas halo 3.5 px, paint-order stroke`);
  }
  const zooms: number[] = [];
  for (const step of ['out', 'out', 'out', 'in', 'in', 'in', 'in', 'in', 'in', 'in']) {
    await click(step === 'in' ? zoomIn(page) : zoomOut(page), `zoom ${step}`).catch(() => {});
    await sleep(80);
    for (const l of (await graphLabels(page)).filter((x) => x.shown === 'true')) {
      assert.ok(near(l.screenPx, 11.5, 0.1), `(1) ${l.k}: 11.5 px on screen at every zoom (got ${l.screenPx.toFixed(2)})`);
    }
    zooms.push((await markBox(page, P.plan))?.scale ?? NaN);
  }
  assert.ok(zooms.some((z) => z <= 0.55) && zooms.some((z) => z >= 2.4), `(1) checked at ≤ 50 % and ≥ 250 % (${zooms.map((z) => z.toFixed(2)).join(', ')})`);
});

test('fr_grp_05_ac9_label_text_style_and_halo_cut', async ({ page, browser }) => {
  const v = graphVault({ edit: (f) => writeCutNotes(f) });
  await openGraph(page, P.plan, { ...FX, vault: v, graph: { depth: 2 } });
  const dve = await eventually(() => labelOf(page, CUT.dve), (l) => !!l?.text, 4000);
  assert.equal(dve?.text, 'Dvě otázky před rozho…', '(4) depth 1: cut to 22');
  assert.equal((await labelOf(page, CUT.kratke))?.text, 'Krátké eseje o uč…', '(4) depth 2: cut to 18');
  const names = await drawn(page);
  assert.equal(names.find((n) => n.key === nfc(CUT.dve))?.name, 'Dvě otázky před rozhodnutím o rozpočtu, Page', '(4) the full title in the accessible name');
  assert.equal(names.find((n) => n.key === nfc(CUT.kratke))?.name, 'Krátké eseje o učení a paměti, Page', '(4) the full title in the accessible name');
  const p2 = await browser.newPage();
  await openGraph(p2, P.plan, { ...FX, vault: graphVault({ edit: (f) => writeCutNotes(f, { nfd: true }) }), graph: { depth: 2 } });
  assert.equal((await eventually(() => labelOf(p2, CUT.dve), (l) => !!l?.text, 4000))?.text, 'Dvě otázky před rozho…', '(5) NFD title: the same NFC label');
  assert.equal((await labelOf(p2, CUT.kratke))?.text, 'Krátké eseje o uč…', '(5) NFD title at depth 2');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-10

async function invariantsAtZooms(page: Page, what: string) {
  for (const step of ['', 'out', 'out', 'in', 'in', 'in', 'in', 'in']) {
    if (step) await click(step === 'in' ? zoomIn(page) : zoomOut(page), `zoom ${step}`).catch(() => {});
    await sleep(120);
    const ls = await graphLabels(page);
    const centre = ls.find((l) => l.rank === 1);
    assert.ok(centre && centre.shown === 'true', `${what} ${step}: the centre's label is shown with rank 1`);
    assert.deepEqual(labelInvariants(ls, [centre!.k]), [], `${what} after zoom ${step || 'none'}: invariants 2 and 3`);
  }
}

test('fr_grp_05_ac10_labels_by_priority_never_overlap', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  await invariantsAtZooms(page, 'Plán d1');
  await depth(page, 2, 19);
  await invariantsAtZooms(page, 'Plán d2');
  await depth(page, 3, 22);
  await invariantsAtZooms(page, 'Plán d3');
});

test('fr_grp_05_ac10_labels_by_priority_never_overlap_hub', async ({ page, browser }) => {
  await hubAt(page, P.rozcestnik, 1);
  await waitDrawn(page, 41, 6000);
  await invariantsAtZooms(page, 'Rozcestník d1');
  const p2 = await browser.newPage();
  await hubAt(p2, P.rozcestnik, 2);
  await waitDrawn(p2, 150, 8000);
  await invariantsAtZooms(p2, 'Rozcestník d2');
  const shown = (await graphLabels(p2)).filter((l) => l.shown === 'true').length;
  assert.ok(shown > 1, `(7) Rozcestník d2 shows more than the centre's label (${shown})`);
  // (5) Hovering a node whose label is hidden shows it at once; leaving restores the set. The hidden label is picked at
  // 100 % (D-2897, BP-6): the zoom steps above end at 195 %, where the hub's labels have room; three steps out return.
  for (let i = 0; i < 3; i++) await click(zoomOut(p2), 'zoom out to 100 %');
  await sleep(200);
  const hidden = (await graphLabels(p2)).find((l) => l.shown === 'false');
  assert.ok(hidden, 'setup: a hidden label at depth 2');
  const before = (await graphLabels(p2)).filter((l) => l.shown === 'true').map((l) => l.k).sort();
  await pointAt(p2, hidden!.k);
  assert.equal((await eventually(() => labelOf(p2, hidden!.k), (l) => l?.shown === 'true', 200))?.shown, 'true', '(5) the hovered label is shown at once');
  assert.deepEqual(labelInvariants(await graphLabels(p2), [nfc(P.rozcestnik), hidden!.k]), [], '(5) invariants with the hovered label always shown');
  await p2.mouse.move(3, 3);
  assert.deepEqual(await eventually(async () => (await graphLabels(p2)).filter((l) => l.shown === 'true').map((l) => l.k).sort(), (s) => JSON.stringify(s) === JSON.stringify(before), 1000), before, '(5) leaving restores the set');
  await p2.close();
});

test('fr_grp_05_ac10_labels_by_priority_never_overlap_selection', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  await clickNode(page, P.rozpocet);
  const ls = await eventually(() => graphLabels(page), (x) => x.find((l) => l.k === nfc(P.rozpocet))?.rank === 2, 1500);
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, P.jana, P.vydaje].map((k) => ls.find((l) => l.k === nfc(k))?.rank), [1, 2, 3, 4, 5], '(6) d2: Plán 1, Rozpočet 2, Zápis 3, Jana 4, Výdaje 5');
  assert.deepEqual(labelInvariants(ls, [nfc(P.plan)]), [], '(6) invariants with a selection');
  await depth(page, 1, 10);
  await clickNode(page, P.rozpocet);
  const l1 = await eventually(() => graphLabels(page), (x) => x.find((l) => l.k === nfc(P.zapis))?.rank === 3, 1500);
  assert.deepEqual([P.rozpocet, P.zapis].map((k) => l1.find((l) => l.k === nfc(k))?.rank), [2, 3], '(6) d1: Rozpočet 2, Zápis 3');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-5, AC-6

test('fr_grp_07_ac5_size_by_links_on_by_default', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, FX);
  assert.equal(await checked(sizeBox(page)), true, '(1) Size nodes by links is ticked with no stored state');
  await sleep(300);
  assert.equal((await uiWrites(core)).length, 0, '(1) reading the default writes nothing');
  const p2 = await browser.newPage();
  await hubAt(p2, 'Pages/Hub/Paprsek 01.md', 1);
  const b = await marksDrawn(p2, 5);
  assert.deepEqual([P.rozcestnik, 'Pages/Hub/Uzel 01-a.md', 'Pages/Hub/Uzel 01-b.md', 'Pages/Hub/Uzel 01-c.md', 'Pages/Hub/Paprsek 01.md'].map((k) => [sizeOf(b, k)?.step, Math.round(sizeOf(b, k)?.w ?? -1)]),
    [['large', 36], ['medium', 32], ['medium', 32], ['small', 28], ['centre', 38]], '(2) Paprsek 01 d1: 36 / 32 / 32 / 28 / 38');
  await p2.close();
  const p3 = await browser.newPage();
  await hubAt(p3, P.rozcestnik, 1);
  const h = await marksDrawn(p3, 41, 6000);
  assert.deepEqual([sizeOf(h, P.rozcestnik)?.step, Math.round(sizeOf(h, P.rozcestnik)?.w ?? -1)], ['centre', 16], '(3) Rozcestník d1: a 16 px centre dot');
  assert.deepEqual(h.filter((x) => x.k !== nfc(P.rozcestnik) && !(x.step === 'small' && near(x.w, 10, 0.5))).map((x) => x.k), [], '(3) every Paprsek a 10 px small dot');
  await click(depthBtn(p3, 2), 'Depth 2');
  const h2 = await marksDrawn(p3, 150, 8000);
  assert.deepEqual(h2.filter((x) => /Uzel \d\d-[ab]\.md$/.test(x.k) && !(x.step === 'medium' && near(x.w, 14, 0.5))).map((x) => x.k), [], '(3) every Uzel a/b 14 px medium');
  await p3.close();
  const p4 = await browser.newPage();
  await hubAt(p4, 'Pages/Hub/List 01-a-01.md', 1);
  const l = await marksDrawn(p4, 3);
  assert.deepEqual([sizeOf(l, P.siroky)?.step, Math.round(sizeOf(l, P.siroky)?.w ?? -1)], ['large', 36], '(4) Široký large, a 36 px tile');
  await p4.close();
  for (const [d, n, w] of [[1, 10, 32], [2, 19, 14], [3, 22, 14]] as const) {
    await depth(page, d, n);
    const m = await marksDrawn(page, n);
    assert.deepEqual([sizeOf(m, P.rozpocet)?.step, Math.round(sizeOf(m, P.rozpocet)?.w ?? -1)], ['medium', w], `(5) Rozpočet medium at d${d}`);
  }
});

test('fr_grp_07_ac6_size_by_links_off_is_remembered_per_view', async ({ page }) => {
  const core = await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  const n0 = (await uiWrites(core)).length;
  await click(sizeBox(page), 'Size nodes by links');
  const st = await eventually(() => fullState(core), (s) => s?.sizeByLinks === false, 2000);
  assert.equal(st?.sizeByLinks, false, 'graph.full.sizeByLinks: false');
  assert.equal((await uiWrites(core)).length - n0, 1, 'written once');
  assert.equal((await core.uiState() as any)?.vaults?.[nfc(VAULT_PATH)]?.graph?.panel, undefined, 'graph.panel isn\'t written by the full view');
  const b = await eventually(() => markBoxes(page), (x) => x.filter((y) => y.step === 'default').length === 7, 2000);
  assert.deepEqual(b.filter((x) => !x.k.startsWith('tag:') && x.k !== nfc(P.plan)).map((x) => [x.step, Math.round(x.w)]), Array(7).fill(['default', 28]), 'off, d1: 28 px default tiles');
  assert.equal(Math.round(sizeOf(b, P.plan)?.w ?? -1), 38, 'the centre stays 38');
  await depth(page, 2, 19);
  const b2 = await marksDrawn(page, 19);
  assert.deepEqual(b2.filter((x) => !x.k.startsWith('tag:') && x.k !== nfc(P.plan) && !(x.step === 'default' && near(x.w, 10, 0.5))).map((x) => x.k), [], 'off, d2: 10 px default dots');
  assert.equal(Math.round(sizeOf(b2, P.plan)?.w ?? -1), 16, 'the centre stays 16');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-08 AC-7

test('fr_grp_08_ac7_tag_pills_stay_pills', async ({ page, browser }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 3 } });
  const b = await marksDrawn(page, 22);
  const pills = b.filter((x) => x.k.startsWith('tag:'));
  assert.deepEqual(pills.map((x) => [x.k, x.shape, near(x.h, 26, 0.5)]).sort(), ['tag:archiv', 'tag:cestování', 'tag:finance', 'tag:nápad', 'tag:zdraví', 'tag:účty'].map((k) => [k, 'pill', true]).sort(), 'd3 (dots): six 26 px pills');
  await click(typeBox(page, 'Tags'), 'the Tags type');
  const after = await eventually(() => markBoxes(page), (x) => x.length > 0 && x.every((y) => !y.k.startsWith('tag:')), 3000);
  assert.deepEqual(after.filter((x) => x.shape === 'pill').map((x) => x.k), [], 'hiding the Tags type hides every pill');
  const p2 = await browser.newPage();
  await openGraph(p2, 'Tags/Účty.md', { ...FX, graph: { depth: 2 } });
  const u = await eventually(() => markBoxes(p2), (x) => x.length === 14 && x.every((y) => y.w > 0), 4000);
  assert.deepEqual(u.filter((x) => !x.k.startsWith('tag:') && x.shape !== 'tile').map((x) => x.k), [], '#účty d2 (14 drawn, pills included): tiles');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-51

const SPOKES = [P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, 'tag:účty', 'tag:nápad', P.recept];

test('fr_grp_01_ac51_quiet_edges_in_two_tiers', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  const es = await edgeInfos(page);
  assert.equal(es.length, 21, '21 edges');
  const muted = await tokenColour(page, 'muted');
  assert.deepEqual(es.filter((e) => e.stroke !== muted || !near(e.width, 1, 0.01) || !(e.dash === 'none' || e.dash === '') || e.markers > 0).map((e) => `${e.pair}: ${e.stroke} ${e.width} ${e.dash} ${e.markers}`), [], '(1) --muted, 1 px, no dash, no marker');
  assert.equal(await canvas(page).locator('marker, [data-arrow]').count(), 0, '(1) no arrowhead element');
  const spoke = es.filter((e) => e.tier === 'spoke');
  assert.equal(spoke.length, 9, '(2) 9 spokes');
  for (const k of SPOKES) assert.equal(await edgeTier(page, P.plan, k), 'spoke', `(2) Plán–${k} is a spoke`);
  assert.deepEqual(spoke.filter((e) => e.strokeOpacity !== 0.5).map((e) => e.pair), [], '(2) spokes at 0.5');
  const rest = es.filter((e) => e.tier === 'rest');
  assert.equal(rest.length, 12, '(2) 12 rest edges');
  assert.deepEqual(rest.filter((e) => e.strokeOpacity !== 0.22).map((e) => e.pair), [], '(2) rest at 0.22');
  assert.equal(await edgeTier(page, P.zapis, P.rozpocet), 'rest', '(2) Zápis–Rozpočet (E16) is rest');
  const pr = (await drawnEdges(page)).find((e) => [e.a, e.b].includes(nfc(P.plan)) && [e.a, e.b].includes(nfc(P.rozpocet)));
  assert.deepEqual(pr?.kinds, ['link', 'relation'], '(4) data-kinds stays: Plán–Rozpočet link relation');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-52

const RING = [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol];
async function ringOk(page: Page, order: string[], what: string) {
  const b = await markBoxes(page);
  const c = await ringCentre(page);
  assert.ok(c, `${what}: the centre's mark`);
  const pts = order.map((k) => sizeOf(b, k));
  assert.ok(pts.every(Boolean), `${what}: every ring node drawn`);
  const r = pts.map((p) => Math.hypot(p!.cx - c!.x, p!.cy - c!.y));
  for (const [i, d] of r.entries()) assert.ok(near(d, r[0], 1), `${what}: ${order[i]} on the ring (${d.toFixed(1)} vs ${r[0].toFixed(1)})`);
  for (const [i, p] of pts.entries()) {
    const want = -90 + (i * 360) / order.length;
    const got = (Math.atan2(p!.cy - c!.y, p!.cx - c!.x) * 180) / Math.PI;
    assert.ok(Math.abs(((got - want + 540) % 360) - 180) <= 1, `${what}: ${order[i]} at ${want.toFixed(1)}° (got ${got.toFixed(1)}°)`);
  }
  return { r: r[0], c: c!, b };
}

test('fr_grp_01_ac52_depth_one_on_a_ring_up_to_fourteen', async ({ page, browser }) => {
  await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  const first = await ringOk(page, RING, '(1) Plán d1');
  await click(typeBox(page, 'Tags'), 'the Tags type');
  await depth(page, 2, 14);
  await sleep(200);
  const two = await ringOk(page, [P.rozpocet, P.zapis, P.shrnuti, P.den, P.graf, P.recept, P.ukol], '(2) scenario b');
  for (const k of D2_DEPTH2) {
    const p = sizeOf(two.b, k);
    assert.ok(p && Math.hypot(p.cx - two.c.x, p.cy - two.c.y) > two.r, `(2) ${k} outside the ring`);
  }
  const p2 = await browser.newPage();
  await openGraph(p2, P.den, FX);
  await eventually(() => markBoxes(p2), (x) => x.length === 3 && x.every((y) => y.w > 0), 4000);
  await ringOk(p2, [P.plan, P.nakup], '(3) Den d1');
  // (5) A second page load gives the same positions.
  const p3 = await browser.newPage();
  await openGraph(p3, P.plan, FX);
  const again = await marksDrawn(p3, 10);
  for (const x of first.b) {
    const y = sizeOf(again, x.k);
    assert.ok(y && near(x.cx, y.cx, 0.01) && near(x.cy, y.cy, 0.01), `(5) ${x.k} at the same place after a reload`);
  }
  await p2.close();
  await p3.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-53

test('fr_grp_01_ac53_cap_banner_without_hidden_labels', async ({ page, browser }) => {
  await hubAt(page, P.rozcestnik, 2);
  await waitDrawn(page, 150, 8000);
  assert.equal((await drawnEdges(page)).length, 149, '149 edges');
  const text = flat(await must(banner(page), 'the cap banner', 3000).then((b) => b.innerText()));
  assert.ok(text.includes('161 objects at depth 2.') && text.includes('Showing the 150 most connected.'), `the banner: ${text}`);
  assert.ok(!/labels? hidden/i.test(text), `the banner says nothing about labels: ${text}`);
  for (const name of ['Depth 1 · 41', 'Filter types…', 'Show all']) await must(main(page).getByRole('button', { name, exact: true }), `banner button ${name}`);
  assert.deepEqual(labelInvariants(await graphLabels(page), [nfc(P.rozcestnik)]), [], 'labels follow R243');
  const p2 = await browser.newPage();
  await hubAt(p2, P.siroky, 1);
  await waitDrawn(p2, 161, 8000);
  assert.equal(await seen(banner(p2), 300), false, 'Široký d1: no banner');
  const ls = await graphLabels(p2);
  assert.deepEqual(labelInvariants(ls, [nfc(P.siroky)]), [], 'Široký d1: labels follow R243');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-54

test('fr_grp_01_ac54_no_two_marks_overlap', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  for (const [d, n] of [[1, 10], [2, 19], [3, 22]] as const) {
    if (d > 1) await depth(page, d, n);
    const bs = await marksDrawn(page, n);
    assert.deepEqual(bs.filter((b) => !(b.w > 0)).map((b) => b.k), [], `Plán d${d}: every node has a [data-node-mark]`);
    const g = closestGap(bs);
    assert.ok(g.gap >= 2 - 0.05, `Plán d${d}: every pair ≥ 2 px apart (closest ${g.gap.toFixed(2)}: ${g.pair})`);
  }
});

test('fr_grp_01_ac54_no_two_marks_overlap_hub', async ({ page, browser }) => {
  const cases: [string, 1 | 2, number, boolean][] = [['Tags/Účty.md', 2, 14, false], [P.rozcestnik, 1, 41, true], [P.rozcestnik, 2, 150, true], [P.siroky, 1, 161, true]];
  for (const [c, d, n, hub] of cases) {
    const p = await browser.newPage();
    await openGraph(p, c, { ...FX, vault: graphVault({ hub }), graph: { depth: d } });
    const bs = await marksDrawn(p, n, 8000);
    assert.deepEqual(bs.filter((b) => !(b.w > 0)).map((b) => b.k), [], `${c} d${d}: every node has a [data-node-mark]`);
    const g = closestGap(bs);
    assert.ok(g.gap >= 2 - 0.05, `${c} d${d}: every pair ≥ 2 px apart (closest ${g.gap.toFixed(2)}: ${g.pair})`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-55

test('fr_grp_01_ac55_walk_follows_every_kind', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, FX);
  await waitDrawn(page, 10);
  const reqs = (await core.graphCalls()) as Record<string, unknown>[];
  assert.ok(reqs.length >= 1, 'a graph_neighbourhood call');
  assert.deepEqual(reqs.filter((r) => 'hiddenKinds' in r).length, 0, '(1) no hiddenKinds key in any request');
  assert.deepEqual(Object.keys(reqs[0]).sort(), ['cap', 'centre', 'depth', 'hiddenTypes', 'showAll'], '(1) { centre, depth, hiddenTypes, cap, showAll }');
  const p2 = await browser.newPage();
  const c2 = await openGraph(p2, P.plan, { ...FX, graph: { depth: 2, hiddenKinds: ['relation'] } });
  await marksDrawn(p2, 19);
  assert.equal((await edgeInfos(p2)).length, 21, '(3) stored hiddenKinds ignored: 19 nodes, 21 edges');
  for (const k of [P.jana, P.petr, P.vydaje]) assert.ok(await seen(nodeOf(p2, k), 500), `(3) ${k} is drawn`);
  assert.equal(await seen(main(p2).getByRole('status').filter({ hasText: /hidden/ }), 300), false, '(3) no hidden status');
  assert.deepEqual(((await c2.graphCalls()) as Record<string, unknown>[]).filter((r) => 'hiddenKinds' in r).length, 0, '(3) no hiddenKinds sent');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-03 AC-10

const ROZ_EDGES: [string, string][] = [[P.plan, P.rozpocet], [P.rozpocet, P.jana], [P.rozpocet, P.vydaje], [P.rozpocet, 'tag:účty'], [P.rozpocet, 'tag:finance'], [P.zapis, P.rozpocet]];
const ROZ_NODES = [P.rozpocet, P.plan, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis];
const pk = (a: string, b: string) => { const x = nfc(a.replace(/^tag:/, '')), y = nfc(b.replace(/^tag:/, '')); return x <= y ? `${x}|${y}` : `${y}|${x}`; };
const epk = (e: { a: string; b: string }) => pk(e.a, e.b);
async function highlightState(page: Page) {
  const nodesNow = await nodeOf(page, P.plan).first().evaluate((g) => {
    const svg = g.closest('svg')!;
    return ([...svg.querySelectorAll('[data-graph-node]')] as SVGElement[]).map((n) => {
      let o = 1;
      for (let p: Element | null = n; p && p.tagName.toLowerCase() !== 'svg'; p = p.parentElement) o *= Number(getComputedStyle(p).opacity || '1');
      return { k: (n.getAttribute('data-path') ?? `tag:${n.getAttribute('data-tag-key') ?? ''}`).normalize('NFC'), dimmed: n.getAttribute('data-dimmed'), opacity: Math.round(o * 100) / 100 };
    });
  }).catch(() => []);
  return { nodes: nodesNow, edges: await edgeInfos(page) };
}

test('fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 19);
  await clickNode(page, P.rozpocet);
  const s = await eventually(() => highlightState(page), (x) => x.edges.some((e) => e.highlighted === 'true'), 1500);
  const hl = await tokenColour(page, 'hl');
  assert.deepEqual(s.edges.filter((e) => e.highlighted === 'true').map(epk).sort(), ROZ_EDGES.map(([a, b]) => pk(a, b)).sort(), '(1) its 6 edges highlighted');
  assert.deepEqual(s.edges.filter((e) => e.highlighted === 'true' && (e.stroke !== hl || !near(e.width, 1.4, 0.01) || e.strokeOpacity !== 0.85)).map(epk), [], '(1) the accent: --hl, 1.4 px, 0.85');
  assert.deepEqual(s.nodes.filter((n) => n.dimmed === 'true').map((n) => n.k).sort(), s.nodes.map((n) => n.k).filter((k) => !ROZ_NODES.map(nfc).includes(k)).sort(), '(1) the other 12 nodes dimmed');
  assert.deepEqual(s.nodes.filter((n) => n.dimmed === 'true' && n.opacity !== 0.25).map((n) => n.k), [], '(1) dimmed nodes at 0.25');
  assert.equal(s.edges.filter((e) => e.dimmed === 'true').length, 15, '(1) the other 15 edges dimmed');
  const dl = (await graphLabels(page)).filter((l) => l.dimmed && l.opacity > 0.25 + 1e-6).map((l) => l.k);
  assert.deepEqual(dl, [], '(1) the dimmed nodes\' labels with them');
  await clickEmpty(page);
  const c = await eventually(() => highlightState(page), (x) => x.edges.every((e) => e.highlighted === null && e.dimmed === null), 1500);
  assert.deepEqual([...c.nodes.filter((n) => n.dimmed !== null), ...c.edges.filter((e) => e.highlighted !== null || e.dimmed !== null)].length, 0, '(2) a click on empty canvas clears it');
  assert.deepEqual(c.edges.filter((e) => e.strokeOpacity !== (e.tier === 'spoke' ? 0.5 : 0.22)).map(epk), [], '(2) tier opacities again');
  // (5) Focus Jana by the arrows (nothing selected).
  await nodeOf(page, P.jana).first().evaluate((e) => { const t = (e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement | null; (t ?? (e as SVGElement)).focus(); });
  const j = await eventually(() => highlightState(page), (x) => x.edges.some((e) => e.highlighted === 'true'), 1500);
  assert.deepEqual(j.edges.filter((e) => e.highlighted === 'true').map(epk).sort(), [pk(P.rozpocet, P.jana), pk(P.zapis, P.jana)].sort(), '(5) Jana: E10 and E14');
  assert.deepEqual([P.jana, P.rozpocet, P.zapis].map((k) => j.nodes.find((n) => n.k === nfc(k))?.dimmed ?? null), [null, null, null], '(5) Rozpočet and Zápis undimmed');
});

test('fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter_hover', async ({ page }) => {
  await openGraph(page, P.plan, { previewMode: 'hover', graph: { depth: 2 }, install: true });
  await pauseClock(page);
  await marksDrawn(page, 19);
  await pointAt(page, P.rozpocet);
  await page.clock.runFor(100);
  const s = await eventually(() => highlightState(page), (x) => x.edges.some((e) => e.highlighted === 'true'), 1500);
  assert.deepEqual(s.edges.filter((e) => e.highlighted === 'true').map(epk).sort(), ROZ_EDGES.map(([a, b]) => pk(a, b)).sort(), '(3) hovering Rozpočet: the same sets');
  assert.deepEqual((await drawn(page)).filter((n) => n.selected).map((n) => n.key), [], '(3) without selecting');
  await page.mouse.move(3, 3);
  const c = await eventually(() => highlightState(page), (x) => x.edges.every((e) => e.highlighted === null), 1500);
  assert.equal(c.edges.filter((e) => e.highlighted !== null || e.dimmed !== null).length, 0, '(3) leaving removes them');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-36, AC-37

test('fr_grp_02_ac36_no_connection_toggles', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  const col = await must(filters(page), 'the filter column');
  const order = await col.evaluate((c) => ([...c.querySelectorAll('[data-graph-preset], fieldset, [role="group"], input[type="checkbox"], [role="checkbox"]')] as HTMLElement[])
    .filter((e) => !e.parentElement?.closest('fieldset, [role="group"]'))
    .map((e) => (e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? e.closest('label')?.textContent ?? e.getAttribute('data-graph-preset') ?? '').trim()));
  assert.equal(order.length >= 2 && order[order.length - 1].includes('Size nodes by links') && order.some((x) => /^Types/.test(x)), true, `(1) Types and Size nodes by links (${order.join(' | ')})`);
  assert.equal(await seen(page.getByRole('group', { name: 'Connections', exact: true }), 300), false, '(1) no Connections fieldset');
  for (const n of ['Links', 'Relations', 'Embeds']) assert.equal(await page.getByRole('checkbox', { name: n, exact: true }).count(), 0, `(1) no ${n} checkbox`);
  assert.equal(await page.getByRole('checkbox', { name: /^Tags\b/ }).count(), 1, '(1) the only tags checkbox is the Tags type row');
  await page.setViewportSize({ width: 800, height: 500 });
  await click(filtersBtn(page), 'Filters');
  await must(typesGroup(page), '(2) the Filters popover');
  assert.equal(await seen(page.getByRole('group', { name: 'Connections', exact: true }), 300), false, '(2) no Connections in the popover');
});

test('fr_grp_02_ac37_only_types_hide_everything', async ({ page, browser }) => {
  await openGraph(page, P.plan, FX);
  await click(noneBtn(page), 'None');
  await must(main(page).getByText('All 9 linked objects are hidden by the type filter.', { exact: true }), 'the type-filter state', 3000);
  await must(main(page).getByRole('button', { name: 'Show all types', exact: true }), 'Show all types');
  const p2 = await browser.newPage();
  await openGraph(p2, P.plan, { ...FX, graph: { depth: 1, hiddenKinds: ['link', 'relation', 'embed', 'tag'] } });
  await waitDrawn(p2, 10, 4000);
  assert.equal(await seen(main(p2).getByText(/hidden by the filters/), 300), false, 'a stored hiddenKinds covering every kind: no filters state');
  assert.equal(await seen(main(p2).getByRole('button', { name: 'Show everything', exact: true }), 300), false, 'no Show everything');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-38…AC-41

test('fr_grp_02_ac38_presets_apply_types_only', async ({ page }) => {
  const core = await openGraph(page, P.plan, { ...FX, vault: PRESETS(presetsText('valid')) });
  await waitDrawn(page, 10);
  const n0 = (await uiWrites(core)).length;
  await choosePreset(page, 'Jen vztahy');
  assert.equal((await waitDrawn(page, 10, 3000)).length, 10, '(1) Jen vztahy: 10 nodes');
  assert.equal((await drawnEdges(page)).length, 11, '(1) 11 edges');
  assert.ok(await presetIs(page, 'Jen vztahy'), '(1) Preset: Jen vztahy');
  assert.ok(!(await presetState(page)).text.includes('modified'), '(1) without · modified');
  const w = (await uiWrites(core)).slice(n0) as any[];
  assert.equal(w.length, 1, '(1) one ui_state_set');
  const full = w[0]?.vaults?.[nfc(VAULT_PATH)]?.graph?.full;
  assert.deepEqual([full?.hiddenTypes, full?.preset, full && 'hiddenKinds' in full], [[], 'Jen vztahy', false], '(1) hiddenTypes [], preset, no hiddenKinds');
  await click(typeBox(page, 'Tags'), 'Tags');
  assert.ok((await eventually(() => presetState(page), (s) => s.text.includes('modified'), 1500)).text.includes('modified'), '(3) hiding Tags: · modified');
  await click(typeBox(page, 'Tags'), 'Tags');
  assert.ok(!(await eventually(() => presetState(page), (s) => !s.text.includes('modified'), 1500)).text.includes('modified'), '(3) showing them again');
  await choosePreset(page, 'Bez štítků');
  assert.equal((await waitDrawn(page, 8, 3000)).length, 8, '(2) Bez štítků: 8 nodes');
  assert.equal(await graphYml(core), presetsText('valid'), '(6) graph.yml unchanged');
  assert.deepEqual(await presetWrites(core), [], '(6) no preset write');
});

test('fr_grp_02_ac38_presets_apply_types_only_entries', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, vault: PRESETS(presetsText('entries')) });
  await waitDrawn(page, 10);
  await choosePreset(page, 'Neznámé spoje');
  assert.equal((await waitDrawn(page, 10, 3000)).length, 10, '(4) Neznámé spoje: 10 nodes');
  assert.equal(await seen(page.getByRole('group', { name: 'Connections', exact: true }), 200), false, '(4) no Connections group');
  await choosePreset(page, 'Bez druhů');
  assert.equal((await waitDrawn(page, 9, 3000)).length, 9, '(4) Bez druhů hides Tasks: 9 nodes');
});

test('fr_grp_02_ac39_new_presets_hold_types_only', async ({ page }) => {
  const core = await openGraph(page, P.plan, { ...FX, vault: PRESETS(null) });
  await click(typeBox(page, 'Tags'), 'Tags');
  await openPresetMenu(page);
  await click(page.getByRole('menuitem', { name: 'Save as new preset…' }), 'Save as new preset…');
  const dlg = await must(saveDialog(page), 'the Save dialog');
  assert.ok(flat(await dlg.innerText()).includes('Saves the hidden types. Depth is not part of a preset.'), '(3) the note');
  await page.keyboard.press('Escape');
  await saveAs(page, 'Bez štítků');
  assert.equal(await eventually(() => graphYml(core), (t) => t !== undefined, 3000), expectedGrText('created'), '(1) expected-gr/created.yml');
});

test('fr_grp_02_ac40_update_keeps_the_kinds_line', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, { ...FX, vault: PRESETS(presetsText('valid')) });
  await choosePreset(page, 'Jen vztahy');
  await click(typeBox(page, 'Tags'), 'Tags');
  await click(updateBtn(page), 'Update');
  const want = expectedGrText('valid-after-update-jen-vztahy');
  assert.equal(await eventually(() => graphYml(core), (t) => t === want, 3000), want, '(1) only line 8 changes');
  assert.equal((await presetWrites(core)).length, 1, '(1) one write');
  const p2 = await browser.newPage();
  const c2 = await openGraph(p2, P.plan, { ...FX, vault: PRESETS(presetsText('entries')) });
  await choosePreset(p2, 'Bez druhů');
  await waitDrawn(p2, 9, 3000);
  await click(typeBox(p2, 'Pages'), 'Pages');
  await click(updateBtn(p2), 'Update');
  const want3 = expectedGrText('entries-after-update-bez-druhu');
  assert.equal(await eventually(() => graphYml(c2), (t) => t === want3, 3000), want3, '(3) line 25 changes; no hidden-kinds line added');
  await p2.close();
});


test('fr_grp_02_ac41_no_message_about_old_kinds', async ({ page, browser }) => {
  for (const name of ['valid', 'unknown-keys', 'entries']) {
    const p = await browser.newPage();
    await openGraph(p, P.plan, { ...FX, vault: PRESETS(presetsText(name)) });
    await waitDrawn(p, 10, 4000).catch(() => {});
    const bad = /\b(links|relations|embeds|kinds?|connections)\b/i;
    // D-2897 (BP-7): the `Size nodes by links` label (FR-GRP-07, R246) is not a word about kinds.
    const texts = [flat(await must(filters(p), 'the filter column').then((f) => f.innerText())).replace(/Size nodes by links/g, '')];
    await openPresetMenu(p);
    texts.push(flat(await p.getByRole('menu', { name: 'Presets' }).innerText()));
    await p.keyboard.press('Escape');
    assert.equal(await p.getByRole('alert').count(), 0, `${name}: no alert`);
    assert.deepEqual(texts.filter((t) => bad.test(t)), [], `${name}: no word about kinds`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-LNK-12 AC-22

test('fr_lnk_12_ac22_hover_ring_on_tiles_and_dots', async ({ page, browser }) => {
  await openGraph(page, P.plan, { previewMode: 'hover', install: true });
  await pauseClock(page);
  await marksDrawn(page, 10);
  await pointAt(page, P.rozpocet);
  await page.clock.runFor(50);
  const ring = await must(hoverRing(page), 'the hover ring');
  const g = await ring.evaluate((r) => { const b = (r as SVGGraphicsElement).getBBox(); return { tag: r.tagName.toLowerCase(), w: b.width, h: b.height, rx: r.getAttribute('rx'), stroke: getComputedStyle(r).stroke, sw: parseFloat(getComputedStyle(r).strokeWidth) }; });
  assert.deepEqual([g.tag, near(g.w, 42, 0.5), near(g.h, 42, 0.5), g.stroke, g.sw], ['rect', true, true, await tokenColour(page, 'hl'), 2.5], 'a rounded square 5 px outside the 32 px tile');
  assert.deepEqual(await ringAnimations(page), [1000], 'one 1,000 ms animation');
  const p2 = await browser.newPage();
  await openGraph(p2, P.plan, { previewMode: 'hover', install: true, graph: { depth: 2 } });
  await pauseClock(p2);
  await marksDrawn(p2, 19);
  await pointAt(p2, P.rozpocet);
  await p2.clock.runFor(50);
  const d = await (await must(hoverRing(p2), 'the ring at depth 2')).evaluate((r) => { const b = (r as SVGGraphicsElement).getBBox(); return { tag: r.tagName.toLowerCase(), w: b.width }; });
  assert.deepEqual([d.tag, near(d.w, 24, 0.5)], ['circle', true], 'a circle 5 px outside the 14 px dot');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-33, AC-34

test('fr_ux_08_ac33_no_list_view', async ({ page }) => {
  const core = await openGraph(page, P.plan, { ...FX, uiState: uiG3({ full: { depth: 1, view: 'list' }, panel: { view: 'list' }, preview: { mode: 'click' } }) });
  await must(canvas(page), '(3) a stored view: list still draws the canvas', 4000);
  assert.equal(await page.getByRole('group', { name: 'View', exact: true }).count(), 0, '(1) no View group');
  for (const n of ['Graph', 'List']) assert.equal(await main(page).getByRole('button', { name: n, exact: true }).count(), 0, `(1) no ${n} button`);
  assert.equal(await page.getByRole('tree').count(), 0, '(2) no tree');
  await sleep(300);
  assert.equal((await uiWrites(core)).length, 0, '(3) opening writes nothing');
  await click(depthBtn(page, 2), 'Depth 2');
  const w = await eventually(() => uiWrites(core), (x) => x.length > 0, 2000) as any[];
  const g = w[w.length - 1]?.vaults?.[nfc(VAULT_PATH)]?.graph;
  assert.equal(g && 'view' in (g.full ?? {}), false, '(3) the next write holds no view key');
  assert.deepEqual(g?.panel, { view: 'list' }, '(3) the panel\'s entry as it was');
  const desc = await canvas(page).first().evaluate((c) => c.getAttribute('aria-description') ?? (c.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ').trim());
  assert.equal(desc, 'Use the arrow keys to move between nodes.', '(4) the canvas description');
});

test('fr_ux_08_ac34_dots_are_read_like_tiles', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  const b = await marksDrawn(page, 19);
  assert.equal(sizeOf(b, P.jana)?.shape, 'dot', 'setup: dot mode');
  const jana = (await drawn(page)).find((n) => n.key === nfc(P.jana));
  assert.equal(jana?.name, 'Jana Nováková, Osoba', 'Jana\'s name');
  assert.equal(await nodeDescription(page, P.jana), '3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 19.', 'Jana\'s description');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-64

test('fr_ux_03_ac64_no_list_commands', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  await page.keyboard.press('Meta+k');
  await must(page.getByRole('dialog', { name: 'Command palette' }), 'the command palette');
  await page.getByRole('combobox', { name: 'Command query' }).fill('Show as');
  await sleep(250);
  const opts = await page.getByRole('listbox', { name: 'Commands' }).getByRole('option').allInnerTexts();
  assert.deepEqual(opts.filter((t) => /Graph/.test(t)), [], '(1) no graph command for Show as');
  await page.keyboard.press('Escape');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-62 (write counts)

test('fr_syn_06_ac62_gr1_reads_old_state_without_writing', async ({ page }) => {
  const core = await openGraph(page, P.plan, { vault: PRESETS(presetsText('unknown-keys'), (f) => Object.assign(f, hubFiles())), uiState: uiG3({ full: { depth: 2, view: 'list', hiddenKinds: ['relation'] }, panel: { view: 'list', hiddenKinds: ['tag'] }, preview: { mode: 'click' } }) });
  await marksDrawn(page, 19);
  await clickNode(page, P.rozpocet);
  await pointAt(page, P.jana);
  await click(zoomIn(page), 'Zoom in');
  await click(zoomIn(page), 'Zoom in');
  await page.keyboard.press('ArrowRight');
  await sleep(300);
  assert.equal((await uiWrites(core)).length, 0, 'ui-state.json isn\'t written by reading, hovering, selecting or zooming');
  assert.deepEqual(await presetWrites(core), [], 'graph.yml isn\'t written');
  assert.equal(await graphYml(core), presetsText('unknown-keys'), 'graph.yml keeps its bytes');
  assert.ok((await markBoxes(page)).length === 19, 'the canvas drew the marks (R242)');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-33

async function dotFillsOk(page: Page, theme: 'light' | 'dark'): Promise<string[]> {
  return page.evaluate(async (th) => {
    const tok = (await import('/src/theme/tokens.ts' as string))[th] as Record<string, string>;
    const { ratio } = await import('/src/theme/contrast.ts' as string);
    return Object.keys(tok).filter((k) => /^type-[a-z]+$/.test(k)).filter((k) => !(ratio(tok[k], tok.canvas) >= 3)).map((k) => `${k} ${(ratio(tok[k], tok.canvas) as number).toFixed(2)}`);
  }, theme);
}

test('fr_ux_05_ac33_redesign_in_both_themes', async ({ page, browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    const p = theme === 'light' ? page : await browser.newPage();
    await openGraph(p, P.plan, { ...FX, theme, graph: { depth: 2 } });
    await marksDrawn(p, 19);
    assert.deepEqual(await dotFillsOk(p, theme), [], `${theme}: each type colour against --canvas ≥ 3:1 (WCAG 1.4.11)`);
    const c = sizeOf(await markBoxes(p), P.plan);
    assert.equal(c?.centreRing, true, `${theme}: the centre ring`);
    const ring = await nodeOf(p, P.plan).locator('[data-centre-ring]').first().evaluate((r) => ({ stroke: getComputedStyle(r).stroke, w: parseFloat(getComputedStyle(r).strokeWidth) }));
    assert.deepEqual(ring, { stroke: await tokenColour(p, 'hl'), w: 1.5 }, `${theme}: the centre ring 1.5 px --hl`);
    const muted = await tokenColour(p, 'muted');
    assert.deepEqual((await edgeInfos(p)).filter((e) => e.stroke !== muted).map((e) => e.pair), [], `${theme}: edges --muted`);
    await clickNode(p, P.rozpocet);
    await sleep(150);
    const axe = (await axeContrast(p)) as any[];
    assert.deepEqual(axe.filter((v) => !JSON.stringify(v).includes('data-dimmed')), [], `${theme}: axe color-contrast outside dimmed elements`);
    assert.deepEqual(await colourLeaks(p, theme), [], `${theme}: only theme tokens`);
    if (p !== page) await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-31 (pseudo-locale)

test('nfr_oth_02_ac31_gr1_strings', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, prelude: pseudoLocale });
  await must(canvas(page), 'the canvas in the pseudo-locale', 4000);
  const desc = await canvas(page).first().evaluate((c) => c.getAttribute('aria-description') ?? (c.getAttribute('aria-describedby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ').trim());
  assert.equal(desc, '⟦Use the arrow keys to move between nodes.⟧', 'R246\'s canvas description, pseudo-localised');
  assert.equal(await page.getByRole('group', { name: /Connections/ }).count(), 0, 'no Connections group');
  const ls = await graphLabels(page);
  assert.ok(ls.length > 0 && ls.every((l) => !l.text.includes('⟦')), 'labels are titles (not wrapped)');
});
