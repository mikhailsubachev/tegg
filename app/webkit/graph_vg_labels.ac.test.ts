// Slice VG, L5 (WebKit + fake core): no titles at rest on dots in the full local view and the side panel
// (docs/acceptance/graph-vault.md R270, FR-GRP-05 AC-18, AC-19; docs/contracts/v1-graph.md §25; D-3354…D-3357). In dot
// mode (more than 14 drawn nodes) a local graph shows only its centre's label at rest at any zoom; a hovered or selected
// node shows its label and its neighbours' as room allows; the selection lasts until Esc, a click on empty canvas or
// `Close preview`. Tile mode is unchanged. Click mode (D-1164's rule), 1,440 × 980. The candidates are worked out from
// the drawn edges (graph-labels-helpers.ts). Written from the criteria and the contract only (D-61); every lookup goes
// through `must`/`seen` and node:assert (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  P, click, clickEmpty, clickNode, eventually, fitBtn, graphLabels, graphVault, labelOf, must, nfc, openGraph, pointAt, previewOf, seen, sleep,
  waitDrawn, zoomIn, zoomOf, zoomOut, type Scope,
} from './graph-helpers';
import { graphPanel, openPanel } from './graph-panel-helpers';
import { candidatesOf, drawnNeighbours, nextFrame, r270Check, shownLabels } from './graph-labels-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US', viewport: { width: 1440, height: 980 } });

const FX = { previewMode: 'click' as const };
const ROZ_SET = [P.plan, P.rozpocet, P.jana, P.vydaje, 'tag:účty', 'tag:finance', P.zapis].map(nfc).sort();
const PAPRSEK = 'Pages/Hub/Paprsek 01.md';
const PAPRSEK_SET = [P.rozcestnik, PAPRSEK, 'Pages/Hub/Uzel 01-a.md', 'Pages/Hub/Uzel 01-b.md', 'Pages/Hub/Uzel 01-c.md'].map(nfc).sort();

/** At rest: exactly the centre's label shown (rank 1), and R270's invariants. */
async function onlyCentre(page: Page, centre: string, what: string, at?: Scope) {
  const shown = await eventually(() => shownLabels(page, at), (s) => s.length === 1 && s[0] === nfc(centre), 1000);
  assert.deepEqual(shown, [nfc(centre)], `${what}: only the centre's label is shown at rest (D-3355)`);
  assert.equal((await labelOf(page, centre, at))?.rank, 1, `${what}: the centre's label has rank 1 (R243)`);
  assert.deepEqual(await r270Check(page, { centre }, at), [], `${what}: R270 at rest`);
}
/** Zooms out to the lowest step, fits, then in to 400 %, checking the rest state at every step and naming the zooms seen. */
async function restAtEveryZoom(page: Page, centre: string, what: string): Promise<number[]> {
  const seenZ: number[] = [];
  const check = async (step: string) => {
    await sleep(120);
    seenZ.push(await zoomOf(page));
    await onlyCentre(page, centre, `${what} (${step}, zoom ${seenZ.at(-1)})`);
  };
  await check('first paint');
  for (let i = 0; i < 12; i++) {
    const z = await zoomOf(page);
    await click(zoomOut(page), 'Zoom out').catch(() => {});
    await check('zoom out');
    if (Math.abs((await zoomOf(page)) - z) < 1e-6) break;
  }
  await click(fitBtn(page), 'Fit to screen');
  await check('Fit to screen');
  for (let i = 0; i < 16; i++) {
    const z = await zoomOf(page);
    await click(zoomIn(page), 'Zoom in').catch(() => {});
    await check('zoom in');
    if (Math.abs((await zoomOf(page)) - z) < 1e-6) break;
  }
  return seenZ;
}

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-18

test('fr_grp_05_ac18_no_titles_on_dots_full_view', async ({ page, browser }) => {
  test.setTimeout(180_000);
  // (1) Plán at depth 2 (21 dots) and depth 3 (23): only Plán's label at 25 %…400 % and after Fit to screen.
  for (const [d, n] of [[2, 21], [3, 23]] as const) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await openGraph(p, P.plan, { ...FX, graph: { depth: d } });
    await waitDrawn(p, n, 6000);
    const zs = await restAtEveryZoom(p, P.plan, `(1) Plán d${d}`);
    assert.ok(zs.some((z) => z <= 0.25 + 1e-6) && zs.some((z) => Math.abs(z - 1) < 0.05) && zs.some((z) => z >= 2.5) && zs.some((z) => z >= 4 - 1e-6),
      `(1) Plán d${d}: checked at 25 %, about 100 %, 250 % and 400 % (${zs.map((z) => z.toFixed(2)).join(', ')})`);
    await p.close();
  }
  // Plán d2 at the first paint for (2) and (3).
  await openGraph(page, P.plan, { ...FX, graph: { depth: 2 } });
  await waitDrawn(page, 21, 6000);
  await onlyCentre(page, P.plan, 'Plán d2');
  const nb = await drawnNeighbours(page);
  assert.deepEqual([...candidatesOf(nb, { centre: P.plan, shown: [P.rozpocet] })].sort(), ROZ_SET, 'setup: Rozpočet\'s drawn neighbours are Plán, Jana, Výdaje, #účty, #finance, Zápis');

  // (2) Hovering Rozpočet: its label within one frame, with the folder icon; only its set's labels; leaving: only Plán's.
  await pointAt(page, P.rozpocet);
  await nextFrame(page);
  const rl = await labelOf(page, P.rozpocet);
  assert.equal(rl?.shown, 'true', '(2) the hovered Rozpočet\'s label is shown within one frame (R270 (v))');
  assert.equal((await eventually(() => labelOf(page, P.rozpocet), (l) => l?.icon === 'folder', 1000))?.icon, 'folder', '(2) Rozpočet\'s label holds its type\'s folder icon');
  const hov = await shownLabels(page);
  assert.deepEqual(hov.filter((k) => !ROZ_SET.includes(k)), [], `(2) only labels of Rozpočet's set are shown (${JSON.stringify(hov)})`);
  assert.deepEqual(await r270Check(page, { centre: P.plan, pointed: P.rozpocet }), [], '(2) R270\'s invariants (ii)…(iv) with Rozpočet hovered');
  await page.mouse.move(3, 3);
  await onlyCentre(page, P.plan, '(2) leaving Rozpočet');

  // (3) A click on Rozpočet keeps its set after the pointer leaves and while the popover is open.
  const selectRozpocet = async (what: string) => {
    await clickNode(page, P.rozpocet);
    await must(previewOf(page, P.rozpocet), `${what}: Rozpočet's popover`, 3000);
    const withPointer = await shownLabels(page);
    await page.mouse.move(3, 3);
    await sleep(200);
    assert.ok(await seen(previewOf(page, P.rozpocet), 300), `${what}: the popover is still open`);
    const kept = await shownLabels(page);
    assert.deepEqual(kept.filter((k) => !ROZ_SET.includes(k)), [], `${what}: only labels of Rozpočet's set (${JSON.stringify(kept)})`);
    assert.ok(kept.some((k) => k !== nfc(P.plan)), `${what}: the selection's labels stay after the pointer leaves (${JSON.stringify(kept)}; with the pointer ${JSON.stringify(withPointer)})`);
    assert.deepEqual(await r270Check(page, { centre: P.plan, selected: P.rozpocet }), [], `${what}: R270 with Rozpočet selected`);
  };
  await selectRozpocet('(3) click');
  await page.keyboard.press('Escape');
  await onlyCentre(page, P.plan, '(3) after Esc');
  await selectRozpocet('(3) click again');
  await clickEmpty(page);
  await onlyCentre(page, P.plan, '(3) after a click on empty canvas');
  await selectRozpocet('(3) a third click');
  await click(previewOf(page, P.rozpocet).getByRole('button', { name: 'Close preview', exact: true }), '`Close preview`');
  await page.mouse.move(3, 3);
  await onlyCentre(page, P.plan, '(3) after Close preview');
  // The tile-mode check runs here, after the red steps, so the file's every test is red before the build (TS-I AC-2).
  // (5) Tile mode unchanged: Plán d1 (10), Rozpočet d1 (7), #účty d2 (14) show every label at the first paint.
  for (const [centre, d, n] of [[P.plan, 1, 10], [P.rozpocet, 1, 7], [P.fUcty, 2, 14]] as const) {
    const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    await openGraph(p, centre, { ...FX, graph: { depth: d } });
    await waitDrawn(p, n, 6000);
    await sleep(150);
    const ls = await graphLabels(p);
    assert.equal(ls.length, n, `(5) ${centre} d${d}: ${n} labels`);
    assert.deepEqual(ls.filter((l) => l.shown !== 'true').map((l) => l.k), [], `(5) ${centre} d${d} (tiles): every label shown at the first paint`);
    await p.close();
  }
});

test('fr_grp_05_ac18_no_titles_on_dots_full_view_hub', async ({ page }) => {
  // (4) Rozcestník at depth 2 (161): only Rozcestník's label at rest; hovering Paprsek 01 shows its label and its candidates.
  await openGraph(page, P.rozcestnik, { ...FX, vault: graphVault({ hub: true }), graph: { depth: 2 } });
  await waitDrawn(page, 161, 8000);
  await onlyCentre(page, P.rozcestnik, '(4) Rozcestník d2');
  const nb = await drawnNeighbours(page);
  assert.deepEqual([...candidatesOf(nb, { centre: P.rozcestnik, shown: [PAPRSEK] })].sort(), PAPRSEK_SET, 'setup: Paprsek 01\'s drawn neighbours are Rozcestník, Uzel 01-a, 01-b, 01-c');
  await pointAt(page, PAPRSEK);
  await nextFrame(page);
  assert.equal((await labelOf(page, PAPRSEK))?.shown, 'true', '(4) the hovered Paprsek 01\'s label is shown within one frame');
  const on = await shownLabels(page);
  assert.deepEqual(on.filter((k) => !PAPRSEK_SET.includes(k)), [], `(4) only Paprsek 01's candidates are shown (${JSON.stringify(on)})`);
  assert.deepEqual(await r270Check(page, { centre: P.rozcestnik, pointed: PAPRSEK }), [], '(4) R270 with Paprsek 01 hovered');
  await page.mouse.move(3, 3);
  await onlyCentre(page, P.rozcestnik, '(4) leaving Paprsek 01');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-19

test('fr_grp_05_ac19_no_titles_on_dots_panel', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const width of [240, 288, 480]) {
    // Plán at depths 2 and 3, Rozcestník at depth 1 (41): at rest only the centre's label.
    for (const [centre, d, n, hub] of [[P.plan, 2, 21, false], [P.plan, 3, 23, false], [P.rozcestnik, 1, 41, true]] as const) {
      const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
      await openPanel(p, centre, { ...FX, vault: graphVault({ hub }), panel: { depth: d }, width });
      await waitDrawn(p, n, 8000, graphPanel(p));
      await onlyCentre(p, centre, `${width} px, ${centre} d${d}`, graphPanel(p));
      if (centre === P.plan && d === 2) {
        // A click on Rozpočet gives AC-18 (2)'s set and keeps it until Esc or a click on empty canvas.
        const at = graphPanel(p);
        const sel = async (what: string) => {
          await clickNode(p, P.rozpocet, {}, at);
          await p.mouse.move(3, 3);
          await sleep(200);
          const kept = await shownLabels(p, at);
          assert.deepEqual(kept.filter((k) => !ROZ_SET.includes(k)), [], `${width} px ${what}: only labels of Rozpočet's set (${JSON.stringify(kept)})`);
          assert.ok(kept.some((k) => k !== nfc(P.plan)), `${width} px ${what}: the selection's labels stay after the pointer leaves (${JSON.stringify(kept)})`);
          assert.deepEqual(await r270Check(p, { centre: P.plan, selected: P.rozpocet }, at), [], `${width} px ${what}: R270 with Rozpočet selected`);
        };
        await sel('click on Rozpočet');
        await p.keyboard.press('Escape');
        await onlyCentre(p, P.plan, `${width} px after Esc`, at);
        await sel('click on Rozpočet again');
        await clickEmpty(p, at);
        await onlyCentre(p, P.plan, `${width} px after a click on empty canvas`, at);
      }
      await p.close();
    }
  }
  // Plán at depth 1 (tiles) keeps graph.md FR-GRP-05 AC-14: every depth-1 label but `#nápad`'s shown.
  const p = await browser.newPage({ viewport: { width: 1440, height: 980 } });
  await openPanel(p, P.plan, { ...FX, panel: { depth: 1 } });
  await waitDrawn(p, 10, 6000, graphPanel(p));
  await sleep(150);
  const hidden = (await graphLabels(p, graphPanel(p))).filter((l) => l.shown !== 'true').map((l) => l.k).filter((k) => k !== nfc('tag:nápad'));
  assert.deepEqual(hidden, [], 'Plán d1 in the panel (tiles): every label but #nápad\'s shown (FR-GRP-05 AC-14)');
  await p.close();
});
