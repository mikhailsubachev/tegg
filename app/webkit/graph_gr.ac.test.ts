// Slice GR-1, L5 (WebKit + fake core): the redrawn local graph in the full view (docs/acceptance/graph.md part four,
// R242…R246; docs/contracts/v1-graph.md §19). Tiles up to 14 drawn nodes and dots above (FR-GRP-05 AC-7, AC-8), labels
// (AC-9, AC-10), size by links on by default (FR-GRP-07 AC-5, AC-6), quiet edges in two tiers
// (FR-GRP-01 AC-51), the ring (AC-52), the cap's banner (AC-53), no overlaps (AC-54), the walk without kinds (AC-55), the
// highlight (FR-GRP-03 AC-10), no connection toggles and presets of types (FR-GRP-02 AC-36…AC-41), the hover ring
// (FR-LNK-12 AC-22), no List (FR-UX-08 AC-33, AC-34, FR-UX-03 AC-64), no writes from old state (FR-SYN-06 AC-62), themes
// (FR-UX-05 AC-33) and strings (NFR-OTH-02 AC-31). D-1164's rule: `preview.mode = click` stored unless a test says
// otherwise. Full view: Plán at depth 1, 820 × 640 canvas at 100 %. Written from the ACs and the contract only (D-61);
// every lookup goes through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  CUT, P, VAULT_PATH, banner, canvas, checked, click, clickEmpty, clickNode, closestGap, depthBtn, drawn, drawnEdges,
  edgeInfos, eventually, closeFilters, filters, filtersBtn, flat, fullState, graphLabels, graphVault, hoverRing, labelInvariants,
  labelOf, main, markBox, markBoxes, must, nfc, nodeDescription, nodeOf, noneBtn, openGraph, pauseClock, pointAt,
  fitBtn, presetsText, presetsVault, ringAnimations, ringCentre, seen, sizeBox, sleep, tokenColour, typeBox, typesGroup, uiG3,
  uiWrites, waitDrawn, writeCutNotes, zoomIn, zoomOut, graphYml, graphWrites, edgeTier, lastGraphResult, layoutInPage, layoutSizeOf, type MarkBox,
} from './graph-helpers';
import { nextFrame, r270Check } from './graph-labels-helpers';
import { dotOf } from './graph-clusters-helpers';
import { CENTRE_DOT } from '../test/graph-clusters-data';
import { drawnRing } from '../test/graph-ring-order';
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
  // Slice GL (R260, D-2982; AC-Test-Change approved by the owner): `#účty` and `#nápad` are 28 px tiles, not 26 px pills.
  for (const t of ['tag:účty', 'tag:nápad']) assert.deepEqual([sizeOf(b1, t)?.shape, near(sizeOf(b1, t)?.w ?? 0, 28, 0.5), near(sizeOf(b1, t)?.h ?? 0, 28, 0.5)], ['tile', true, true], `(2) ${t} a 28 px tile`);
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
  // Slice GC (D-3434, D-3442): 16 px for the centre, every other dot by its number of links.
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, P.jana].filter((k) => !near(sizeOf(b4, k)?.w ?? -1, k === P.plan ? CENTRE_DOT : dotOf(k), 0.1)), [], '(4) the centre 16 px, the others by their links');
});

test('fr_grp_05_ac7_tiles_up_to_fourteen_nodes_depth_two_dots', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  const b = await marksDrawn(page, 21);
  assert.deepEqual(b.filter((x) => !x.k.startsWith('tag:') && x.shape !== 'dot').map((x) => x.k), [], '(5) 21 drawn: every object node a dot');
  // Slice GL (R260, D-2982; AC-Test-Change approved by the owner): 14 object nodes and 5 tag dots.
  assert.equal(b.filter((x) => x.k.startsWith('tag:') && x.shape === 'dot').length, 5, '(5) 5 tag dots');
  // Slice GC (D-3434; AC-Test-Change approved by the owner): the dots' sizes follow their vault-wide links.
  assert.deepEqual(b.filter((x) => !near(x.w, x.k === nfc(P.plan) ? CENTRE_DOT : dotOf(x.k), 0.1)).map((x) => `${x.k} ${x.w}`), [], '(5) the centre 16 px, every other dot the size of its links (± 0.1 px)');
  await depth(page, 1, 10);
  const t = await marksDrawn(page, 10);
  assert.deepEqual(t.filter((x) => !x.k.startsWith('tag:') && x.shape !== 'tile').map((x) => x.k), [], '(5) depth 1 again: tiles');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-8

test('fr_grp_05_ac8_dots_without_icons_hover_label_with_icon', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 21);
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
  await marksDrawn(page, 21);
  await pointAt(page, P.jana);
  const l = await eventually(() => labelOf(page, P.jana), (x) => x?.icon === 'user', 1500);
  assert.deepEqual([l?.icon, l?.text, l?.shown], ['user', 'Jana Nováková', 'true'], '(3) hovering Jana: the user icon before her label');
  await page.mouse.move(5, 5);
  assert.equal((await eventually(() => labelOf(page, P.jana), (x) => x?.icon === null, 1500))?.icon, null, '(3) leaving: no icon');
  await clickNode(page, P.jana);
  // D-2937 BP-16: the full view's preview is the popover beside the node (D-2915), not a column.
  const prev = page.getByRole('dialog', { name: /^Preview: Jana Nováková/ });
  await must(prev.locator('[data-icon="user"]'), '(4) the preview popover with her type icon', 3000);
  await depth(page, 1, 10);
  const withIcon = (await graphLabels(page)).filter((x) => x.icon !== null).map((x) => x.k);
  assert.deepEqual(withIcon, [], '(5) tile mode: no label carries an icon');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-9

test('fr_grp_05_ac9_label_text_style_and_halo', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 21);
  const ls = await graphLabels(page);
  assert.ok(ls.length >= 14, `every object node has a [data-graph-label] (${ls.length})`);
  const text = await tokenColour(page, 'text'), muted = await tokenColour(page, 'muted'), canvasC = await tokenColour(page, 'canvas');
  const tagFill: Record<string, string> = { [nfc('tag:účty')]: await tokenColour(page, 'type-blue'), 'tag:finance': await tokenColour(page, 'type-orange') };
  for (const l of ls) {
    const d = l.k === nfc(P.plan) || [P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, P.recept, 'tag:účty', 'tag:nápad'].map(nfc).includes(l.k) ? 1 : 2;
    // D-2999 (BP-5; D-2983, D-2987): a tag's label takes the tag's colour (neutral: --muted) at every depth.
    const fill = l.k.startsWith('tag:') ? tagFill[l.k] ?? muted : d === 1 ? text : muted;
    assert.deepEqual([l.fill, l.weight], [fill, d === 1 ? '500' : '400'], `(2) ${l.k}: ${d === 1 ? '--text 500' : '--muted 400'}, a tag in its own colour`);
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
/** D-3363 (graph-vault.md R270; AC-Test-Change approved by the owner): in dot mode at rest only the centre's label is
 *  shown at every zoom, R270's invariants (i)…(iv) hold and the centre keeps rank 1. */
async function restAtZooms(page: Page, centre: string, what: string) {
  for (const step of ['', 'out', 'out', 'in', 'in', 'in', 'in', 'in']) {
    if (step) await click(step === 'in' ? zoomIn(page) : zoomOut(page), `zoom ${step}`).catch(() => {});
    await sleep(120);
    const ls = await graphLabels(page);
    assert.deepEqual([ls.find((l) => l.k === nfc(centre))?.rank, ls.find((l) => l.k === nfc(centre))?.shown], [1, 'true'], `${what} ${step}: the centre's label is shown with rank 1`);
    assert.deepEqual(await r270Check(page, { centre }), [], `${what} after zoom ${step || 'none'}: R270 at rest`);
  }
}

test('fr_grp_05_ac10_labels_by_priority_never_overlap', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  await invariantsAtZooms(page, 'Plán d1');
  await depth(page, 2, 21);
  await restAtZooms(page, P.plan, 'Plán d2');
  await depth(page, 3, 23);
  await restAtZooms(page, P.plan, 'Plán d3');
});

test('fr_grp_05_ac10_labels_by_priority_never_overlap_hub', async ({ page, browser }) => {
  await hubAt(page, P.rozcestnik, 1);
  await waitDrawn(page, 41, 6000);
  await restAtZooms(page, P.rozcestnik, 'Rozcestník d1');
  const p2 = await browser.newPage();
  await hubAt(p2, P.rozcestnik, 2);
  await waitDrawn(p2, 161, 8000);
  await restAtZooms(p2, P.rozcestnik, 'Rozcestník d2');
  assert.deepEqual((await graphLabels(p2)).filter((l) => l.shown === 'true').map((l) => l.k), [nfc(P.rozcestnik)], '(7) Rozcestník d2 at rest: only the centre\'s label');
  // (5) Hovering a node (its label hidden at rest) shows it within one frame; leaving leaves only the centre's.
  const spoke = 'Pages/Hub/Paprsek 01.md';
  assert.equal((await graphLabels(p2)).find((l) => l.k === nfc(spoke))?.shown, 'false', 'setup: Paprsek 01\'s label hidden at rest');
  // D-3377: back to the whole drawing first; zoomed in, Paprsek 01 is above the window and can't be hovered.
  await click(fitBtn(p2), 'Fit');
  await sleep(300);
  await pointAt(p2, spoke);
  await nextFrame(p2);
  assert.equal((await graphLabels(p2)).find((l) => l.k === nfc(spoke))?.shown, 'true', '(5) the hovered label is shown within one frame');
  assert.deepEqual(await r270Check(p2, { centre: P.rozcestnik, pointed: spoke }), [], '(5) R270 with the hovered label always shown');
  await p2.mouse.move(3, 3);
  assert.deepEqual(await eventually(async () => (await graphLabels(p2)).filter((l) => l.shown === 'true').map((l) => l.k).sort(), (s) => s.length === 1, 1000), [nfc(P.rozcestnik)], '(5) leaving: only the centre\'s label');
  await p2.close();
});

test('fr_grp_05_ac10_labels_by_priority_never_overlap_selection', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 21);
  await clickNode(page, P.rozpocet);
  const ls = await eventually(() => graphLabels(page), (x) => x.find((l) => l.k === nfc(P.rozpocet))?.rank === 2, 1500);
  // Slice GL (R260, D-2984; AC-Test-Change approved by the owner): tag labels take ranks; invariants include them.
  assert.deepEqual([P.plan, P.rozpocet, P.zapis, 'tag:účty', P.jana, P.vydaje, 'tag:finance'].map((k) => ls.find((l) => l.k === nfc(k))?.rank), [1, 2, 3, 4, 5, 6, 7],
    '(6) d2: Plán 1, Rozpočet 2, Zápis 3, #účty 4, Jana 5, Výdaje 6, #finance 7');
  // D-3363 (R270; AC-Test-Change approved by the owner): the checks run over Rozpočet's candidates.
  await page.mouse.move(3, 3);
  await sleep(150);
  assert.deepEqual(await r270Check(page, { centre: P.plan, selected: P.rozpocet }), [], '(6) R270 with Rozpočet selected');
  await depth(page, 1, 10);
  await clickNode(page, P.rozpocet);
  const l1 = await eventually(() => graphLabels(page), (x) => x.find((l) => l.k === nfc(P.zapis))?.rank === 3, 1500);
  assert.deepEqual([P.rozpocet, P.zapis, 'tag:účty'].map((k) => l1.find((l) => l.k === nfc(k))?.rank), [2, 3, 4], '(6) d1: Rozpočet 2, Zápis 3, #účty 4');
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
  assert.deepEqual(h.filter((x) => x.k !== nfc(P.rozcestnik) && !(x.step === 'small' && near(x.w, dotOf(x.k), 0.1))).map((x) => x.k), [], '(3) every Paprsek a small dot of its 4 links\' size (D-3434)');
  await click(depthBtn(p3, 2), 'Depth 2');
  const h2 = await marksDrawn(p3, 161, 8000);
  assert.deepEqual(h2.filter((x) => /Uzel \d\d-[ab]\.md$/.test(x.k) && !(x.step === 'medium' && near(x.w, dotOf(x.k), 0.1))).map((x) => x.k), [], '(3) every Uzel a/b medium, a dot of its 16 links\' size (D-3434)');
  await p3.close();
  const p4 = await browser.newPage();
  await hubAt(p4, 'Pages/Hub/List 01-a-01.md', 1);
  const l = await marksDrawn(p4, 3);
  assert.deepEqual([sizeOf(l, P.siroky)?.step, Math.round(sizeOf(l, P.siroky)?.w ?? -1)], ['large', 36], '(4) Široký large, a 36 px tile');
  await p4.close();
  // Slice GC (D-3434; AC-Test-Change approved by the owner): above 14 nodes Rozpočet's dot follows its 6 links.
  for (const [d, n, w] of [[1, 10, 32], [2, 21, dotOf(P.rozpocet)], [3, 23, dotOf(P.rozpocet)]] as const) {
    await depth(page, d, n);
    const m = await marksDrawn(page, n);
    assert.deepEqual([sizeOf(m, P.rozpocet)?.step, near(sizeOf(m, P.rozpocet)?.w ?? -1, w, 0.1)], ['medium', true], `(5) Rozpočet medium, ${w.toFixed(1)} px at d${d} (got ${sizeOf(m, P.rozpocet)?.w})`);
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
  const b = await eventually(() => markBoxes(page), (x) => x.filter((y) => y.step === 'default').length === 9, 2000);
  assert.deepEqual(b.filter((x) => x.k !== nfc(P.plan)).map((x) => [x.step, Math.round(x.w)]), Array(9).fill(['default', 28]), 'off, d1: 28 px default tiles, tags included (D-2996)');
  assert.equal(Math.round(sizeOf(b, P.plan)?.w ?? -1), 38, 'the centre stays 38');
  await depth(page, 2, 21);
  const b2 = await marksDrawn(page, 21);
  assert.deepEqual(b2.filter((x) => x.k !== nfc(P.plan) && !(x.step === 'default' && near(x.w, 10, 0.5))).map((x) => x.k), [], 'off, d2: 10 px default dots');
  assert.equal(Math.round(sizeOf(b2, P.plan)?.w ?? -1), 16, 'the centre stays 16');
});

// FR-GRP-08 AC-7 (pills stay pills) is retired by slice GL (D-2981; AC-Test-Change approved by the owner): its count and
// filter parts moved to FR-GRP-08 AC-8 (6) in graph_gl_tags.ac.test.ts.

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-51

const SPOKES = [P.rozpocet, P.zapis, P.shrnuti, P.graf, P.ukol, P.den, 'tag:účty', 'tag:nápad', P.recept];

test('fr_grp_01_ac51_quiet_edges_in_two_tiers', async ({ page }) => {
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await marksDrawn(page, 21);
  const es = await edgeInfos(page);
  assert.equal(es.length, 24, '24 edges');
  const muted = await tokenColour(page, 'muted');
  assert.deepEqual(es.filter((e) => e.stroke !== muted || !near(e.width, 1, 0.01) || !(e.dash === 'none' || e.dash === '') || e.markers > 0).map((e) => `${e.pair}: ${e.stroke} ${e.width} ${e.dash} ${e.markers}`), [], '(1) --muted, 1 px, no dash, no marker');
  assert.equal(await canvas(page).locator('marker, [data-arrow]').count(), 0, '(1) no arrowhead element');
  const spoke = es.filter((e) => e.tier === 'spoke');
  assert.equal(spoke.length, 9, '(2) 9 spokes');
  for (const k of SPOKES) assert.equal(await edgeTier(page, P.plan, k), 'spoke', `(2) Plán–${k} is a spoke`);
  assert.deepEqual(spoke.filter((e) => e.strokeOpacity !== 0.3).map((e) => e.pair), [], '(2) spokes at 0.3 above 14 nodes (D-3428)');
  const rest = es.filter((e) => e.tier === 'rest');
  assert.equal(rest.length, 15, '(2) 15 rest edges');
  assert.deepEqual(rest.filter((e) => e.strokeOpacity !== 0.2).map((e) => e.pair), [], '(2) rest at 0.2 above 14 nodes (D-3428)');
  assert.equal(await edgeTier(page, P.zapis, P.rozpocet), 'rest', '(2) Zápis–Rozpočet (E16) is rest');
  const pr = (await drawnEdges(page)).find((e) => [e.a, e.b].includes(nfc(P.plan)) && [e.a, e.b].includes(nfc(P.rozpocet)));
  assert.deepEqual(pr?.kinds, ['link', 'relation'], '(4) data-kinds stays: Plán–Rozpočet link relation');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-52

const RING = [P.rozpocet, P.zapis, P.shrnuti, 'tag:účty', P.den, 'tag:nápad', P.graf, P.recept, P.ukol];
/** D-3445; AC-Test-Change approved by the owner: `old` is R121's order; the ring has it, or one with fewer crossings, and the ellipse is
 *  checked in the order drawn. */
async function ringOk(page: Page, core: Awaited<ReturnType<typeof openGraph>>, old: string[], what: string) {
  const b = await markBoxes(page);
  const c = await ringCentre(page);
  assert.ok(c, `${what}: the centre's mark`);
  assert.ok(old.every((k) => sizeOf(b, k)), `${what}: every ring node drawn`);
  const { order, problems } = drawnRing(what, await lastGraphResult(core), Object.fromEntries(b.map((m) => [m.k, { x: m.cx, y: m.cy }])), old);
  assert.deepEqual(problems, [], `${what}: the order of the ring (D-3444)`);
  const pts = order.map((k) => sizeOf(b, k));
  // D-2937 BP-4: the ring is R254's ellipse (FR-GRP-01 AC-70): one rx and one ry (a least-squares fit, ± 1 px), mark k
  // at (cx + rx·cos θk, cy + ry·sin θk) with θk = −90° + k·360°/n.
  const th = order.map((_, i) => ((-90 + (i * 360) / order.length) * Math.PI) / 180);
  const sc = th.reduce((a, t) => a + Math.cos(t) ** 2, 0), ss = th.reduce((a, t) => a + Math.sin(t) ** 2, 0);
  const rx = sc > 1e-9 ? pts.reduce((a, p, i) => a + (p!.cx - c!.x) * Math.cos(th[i]), 0) / sc : 0;
  const ry = ss > 1e-9 ? pts.reduce((a, p, i) => a + (p!.cy - c!.y) * Math.sin(th[i]), 0) / ss : 0;
  for (const [i, p] of pts.entries()) {
    const off = Math.hypot(p!.cx - (c!.x + rx * Math.cos(th[i])), p!.cy - (c!.y + ry * Math.sin(th[i])));
    assert.ok(off <= 1, `${what}: ${order[i]} on the ellipse rx ${rx.toFixed(1)}, ry ${ry.toFixed(1)} at ${((th[i] * 180) / Math.PI).toFixed(1)}° (off by ${off.toFixed(2)})`);
  }
  return { rx, ry, c: c!, b };
}
/** Slice GL (FR-GRP-01 AC-52 read with R257; D-2944, D-2959; AC-Test-Change approved by the owner): the drawn ring's
 *  radii are a fresh layout's (`layoutWithInfo` in the page, v1-graph §21.7), a circle of the natural radius where no
 *  cap binds. */
async function ringIsR257(page: Page, core: Awaited<ReturnType<typeof openGraph>>, fit: { rx: number; ry: number }, what: string) {
  const size = await layoutSizeOf(page);
  assert.ok(size, `${what}: svg[data-layout-size]`);
  const lay = await layoutInPage(page, await lastGraphResult(core), size!, 'full');
  const ring = lay.info?.ring;
  assert.ok(!lay.error && ring, `${what}: the fresh layout reports info.ring (${lay.error ?? JSON.stringify(lay.info)})`);
  if (fit.rx > 0) assert.ok(Math.abs(fit.rx - ring!.rx) <= 1, `${what}: rx ${fit.rx.toFixed(1)} is R257's ${ring!.rx.toFixed(1)} (± 1)`);
  assert.ok(Math.abs(fit.ry - ring!.ry) <= 1, `${what}: ry ${fit.ry.toFixed(1)} is R257's ${ring!.ry.toFixed(1)} (± 1)`);
  if (ring!.r <= ring!.capX + 0.01 && ring!.r <= ring!.capY + 0.01 && fit.rx > 0) assert.ok(Math.abs(fit.rx - fit.ry) <= 1, `${what}: no cap binds, a circle (${fit.rx.toFixed(1)}, ${fit.ry.toFixed(1)})`);
}

test('fr_grp_01_ac52_depth_one_on_a_ring_up_to_fourteen', async ({ page, browser }) => {
  const core = await openGraph(page, P.plan, FX);
  await marksDrawn(page, 10);
  const first = await ringOk(page, core, RING, '(1) Plán d1');
  await ringIsR257(page, core, first, '(1) Plán d1');
  await click(typeBox(page, 'Tags'), 'the Tags type');
  await depth(page, 2, 14);
  await sleep(200);
  const two = await ringOk(page, core, [P.rozpocet, P.zapis, P.shrnuti, P.den, P.graf, P.recept, P.ukol], '(2) scenario b');
  await ringIsR257(page, core, two, '(2) scenario b');
  for (const k of D2_DEPTH2) {
    const p = sizeOf(two.b, k);
    assert.ok(p && ((p.cx - two.c.x) / two.rx) ** 2 + ((p.cy - two.c.y) / two.ry) ** 2 > 1, `(2) ${k} outside the ring's ellipse`);
  }
  const p2 = await browser.newPage();
  const core2 = await openGraph(p2, P.den, FX);
  await eventually(() => markBoxes(p2), (x) => x.length === 3 && x.every((y) => y.w > 0), 4000);
  const den = await ringOk(p2, core2, [P.plan, P.nakup], '(3) Den d1');
  await ringIsR257(p2, core2, { rx: 0, ry: den.ry }, '(3) Den d1');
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
  // Slice GT (R262, D-3141): the line shows above 1,000 objects only.
  await hubAt(page, P.rozcestnik, 3);
  await waitDrawn(page, 1000, 10_000);
  assert.equal((await drawnEdges(page)).length, 999, '999 edges');
  const text = flat(await must(banner(page), 'the line', 3000).then((b) => b.innerText()));
  assert.ok(text.includes('Showing 1,000 of 1,361 · most connected first'), `the line: ${text}`);
  assert.ok(!/labels? hidden/i.test(text), `the banner says nothing about labels: ${text}`);
  for (const name of ['Depth 2 · 161', 'Filter types…']) await must(main(page).getByRole('button', { name, exact: true }), `banner button ${name}`);
  // D-3363 (R270; AC-Test-Change approved by the owner): labels follow R270, only the centre's at rest.
  assert.deepEqual(await r270Check(page, { centre: P.rozcestnik }), [], 'labels follow R270 (only the centre\'s at rest)');
  const p2 = await browser.newPage();
  await hubAt(p2, P.siroky, 1);
  await waitDrawn(p2, 161, 8000);
  assert.equal(await seen(banner(p2), 300), false, 'Široký d1: no banner');
  assert.deepEqual(await r270Check(p2, { centre: P.siroky }), [], 'Široký d1: labels follow R270 (only the centre\'s at rest)');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-54

test('fr_grp_01_ac54_no_two_marks_overlap', async ({ page }) => {
  await openGraph(page, P.plan, FX);
  for (const [d, n] of [[1, 10], [2, 21], [3, 23]] as const) {
    if (d > 1) await depth(page, d, n);
    const bs = await marksDrawn(page, n);
    assert.deepEqual(bs.filter((b) => !(b.w > 0)).map((b) => b.k), [], `Plán d${d}: every node has a [data-node-mark]`);
    const g = closestGap(bs);
    assert.ok(g.gap >= 2 - 0.05, `Plán d${d}: every pair ≥ 2 px apart (closest ${g.gap.toFixed(2)}: ${g.pair})`);
  }
});

test('fr_grp_01_ac54_no_two_marks_overlap_hub', async ({ page, browser }) => {
  const cases: [string, 1 | 2, number, boolean][] = [['Tags/Účty.md', 2, 14, false], [P.rozcestnik, 1, 41, true], [P.rozcestnik, 2, 161, true], [P.siroky, 1, 161, true]];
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
  await marksDrawn(p2, 21);
  assert.equal((await edgeInfos(p2)).length, 24, '(3) stored hiddenKinds ignored: 21 nodes, 24 edges');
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
  await marksDrawn(page, 21);
  await clickNode(page, P.rozpocet);
  const s = await eventually(() => highlightState(page), (x) => x.edges.some((e) => e.highlighted === 'true'), 1500);
  const hl = await tokenColour(page, 'hl');
  assert.deepEqual(s.edges.filter((e) => e.highlighted === 'true').map(epk).sort(), ROZ_EDGES.map(([a, b]) => pk(a, b)).sort(), '(1) its 6 edges highlighted');
  assert.deepEqual(s.edges.filter((e) => e.highlighted === 'true' && (e.stroke !== hl || !near(e.width, 1.4, 0.01) || e.strokeOpacity !== 0.85)).map(epk), [], '(1) the accent: --hl, 1.4 px, 0.85');
  assert.deepEqual(s.nodes.filter((n) => n.dimmed === 'true').map((n) => n.k).sort(), s.nodes.map((n) => n.k).filter((k) => !ROZ_NODES.map(nfc).includes(k)).sort(), '(1) the other 14 nodes dimmed');
  assert.deepEqual(s.nodes.filter((n) => n.dimmed === 'true' && n.opacity !== 0.25).map((n) => n.k), [], '(1) dimmed nodes at 0.25');
  assert.equal(s.edges.filter((e) => e.dimmed === 'true').length, 18, '(1) the other 18 edges dimmed');
  const dl = (await graphLabels(page)).filter((l) => l.dimmed && l.opacity > 0.25 + 1e-6).map((l) => l.k);
  assert.deepEqual(dl, [], '(1) the dimmed nodes\' labels with them');
  await clickEmpty(page);
  const c = await eventually(() => highlightState(page), (x) => x.edges.every((e) => e.highlighted === null && e.dimmed === null), 1500);
  assert.deepEqual([...c.nodes.filter((n) => n.dimmed !== null), ...c.edges.filter((e) => e.highlighted !== null || e.dimmed !== null)].length, 0, '(2) a click on empty canvas clears it');
  assert.deepEqual(c.edges.filter((e) => e.strokeOpacity !== (e.tier === 'spoke' ? 0.3 : 0.2)).map(epk), [], '(2) tier opacities again (above 14 nodes 0.3 and 0.2, D-3428)');
  // (5) Focus Jana by the arrows (nothing selected).
  await nodeOf(page, P.jana).first().evaluate((e) => { const t = (e.getAttribute('tabindex') !== null ? e : e.querySelector('[tabindex]')) as SVGElement | null; (t ?? (e as SVGElement)).focus(); });
  const j = await eventually(() => highlightState(page), (x) => x.edges.some((e) => e.highlighted === 'true'), 1500);
  assert.deepEqual(j.edges.filter((e) => e.highlighted === 'true').map(epk).sort(), [pk(P.rozpocet, P.jana), pk(P.zapis, P.jana)].sort(), '(5) Jana: E10 and E14');
  assert.deepEqual([P.jana, P.rozpocet, P.zapis].map((k) => j.nodes.find((n) => n.k === nfc(k))?.dimmed ?? null), [null, null, null], '(5) Rozpočet and Zápis undimmed');
});

test('fr_grp_03_ac10_highlight_in_the_accent_rest_at_a_quarter_hover', async ({ page }) => {
  await openGraph(page, P.plan, { previewMode: 'hover', graph: { depth: 2 }, install: true });
  await pauseClock(page);
  await marksDrawn(page, 21);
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
  const col = await must(filters(page), 'the Filters popover');
  const order = await col.evaluate((c) => ([...c.querySelectorAll('[data-graph-preset], fieldset, [role="group"], input[type="checkbox"], [role="checkbox"]')] as HTMLElement[])
    .filter((e) => !e.parentElement?.closest('fieldset, [role="group"]'))
    .map((e) => (e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? e.closest('label')?.textContent ?? e.getAttribute('data-graph-preset') ?? '').trim()));
  assert.equal(order.length >= 2 && order[order.length - 1].includes('Size nodes by links') && order.some((x) => /^Types/.test(x)), true, `(1) Types and Size nodes by links (${order.join(' | ')})`);
  assert.equal(await seen(page.getByRole('group', { name: 'Connections', exact: true }), 300), false, '(1) no Connections fieldset');
  // Slice GP (FR-GRP-02 AC-36 (1) changed; D-2913; AC-Test-Change approved by the owner): `Types` and `Size nodes by links`, no preset control.
  assert.equal(await col.locator('[data-graph-preset]').count() + await page.getByRole('button', { name: /^Preset: / }).count(), 0, '(1) no preset control');
  for (const n of ['Links', 'Relations', 'Embeds']) assert.equal(await page.getByRole('checkbox', { name: n, exact: true }).count(), 0, `(1) no ${n} checkbox`);
  assert.equal(await page.getByRole('checkbox', { name: /^Tags\b/ }).count(), 1, '(1) the only tags checkbox is the Tags type row');
  await closeFilters(page);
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
  await marksDrawn(p2, 21);
  await pointAt(p2, P.rozpocet);
  await p2.clock.runFor(50);
  const d = await (await must(hoverRing(p2), 'the ring at depth 2')).evaluate((r) => { const b = (r as SVGGraphicsElement).getBBox(); return { tag: r.tagName.toLowerCase(), w: b.width }; });
  assert.deepEqual([d.tag, near(d.w, dotOf(P.rozpocet) + 10, 0.1)], ['circle', true], `a circle 5 px outside Rozpočet's ${dotOf(P.rozpocet).toFixed(1)} px dot (D-3434; got ${d.w})`);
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
  const b = await marksDrawn(page, 21);
  assert.equal(sizeOf(b, P.jana)?.shape, 'dot', 'setup: dot mode');
  const jana = (await drawn(page)).find((n) => n.key === nfc(P.jana));
  assert.equal(jana?.name, 'Jana Nováková, Osoba', 'Jana\'s name');
  assert.equal(await nodeDescription(page, P.jana), '3 connections. Linked from Rozpočet 2027 by relation Vlastník. 11 of 21.', 'Jana\'s description');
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
  await marksDrawn(page, 21);
  await clickNode(page, P.rozpocet);
  await pointAt(page, P.jana);
  await click(zoomIn(page), 'Zoom in');
  await click(zoomIn(page), 'Zoom in');
  await page.keyboard.press('ArrowRight');
  await sleep(300);
  assert.equal((await uiWrites(core)).length, 0, 'ui-state.json isn\'t written by reading, hovering, selecting or zooming');
  assert.deepEqual(await graphWrites(core), [], 'graph.yml isn\'t written');
  assert.equal(await graphYml(core), presetsText('unknown-keys'), 'graph.yml keeps its bytes');
  assert.ok((await markBoxes(page)).length === 21, 'the canvas drew the marks (R242)');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-33

/** Slice GL (D-2983; AC-Test-Change approved by the owner): the dots' 3:1 check adds the tag colours (the `--type-<c>`
 *  tokens a tag dot takes) and `--muted` (a tag dot without a colour). */
async function dotFillsOk(page: Page, theme: 'light' | 'dark'): Promise<string[]> {
  return page.evaluate(async (th) => {
    const tok = (await import('/src/theme/tokens.ts' as string))[th] as Record<string, string>;
    const { ratio } = await import('/src/theme/contrast.ts' as string);
    return [...Object.keys(tok).filter((k) => /^type-[a-z]+$/.test(k)), 'muted'].filter((k) => !(ratio(tok[k], tok.canvas) >= 3)).map((k) => `${k} ${(ratio(tok[k], tok.canvas) as number).toFixed(2)}`);
  }, theme);
}

test('fr_ux_05_ac33_redesign_in_both_themes', async ({ page, browser }) => {
  for (const theme of ['light', 'dark'] as const) {
    const p = theme === 'light' ? page : await browser.newPage();
    await openGraph(p, P.plan, { ...FX, theme, graph: { depth: 2 } });
    await marksDrawn(p, 21);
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
