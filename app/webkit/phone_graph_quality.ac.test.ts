// Slice AND-5a, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-graph.md
// - FR-GRP-05 AC-12 (GR's marks and labels at 412 and 360 px);
// - FR-UX-08 AC-39 (every node named and in R121's order), AC-40 (activation selects; the sheet takes the focus);
// - FR-UX-05 AC-36 (the graph's surfaces in both themes);
// - NFR-OTH-02 AC-34 (L5p: the pseudo-locale on the graph's surfaces);
// - FR-SYN-06 AC-65 (a graph tour leaves the vault untouched; T1);
// - FR-STO-07 AC-20 (the graph's state in private storage, per vault).
// Contract docs/contracts/android-graph.md §4.6 (node names), §6.1 (ui-state keys), §8.3 (`nodeRole: 'button'`, no
// `aria-description`, `tabindex="-1"`), §8.4 (a bare `click` selects), §9.3 (focus), §12, §13, §15.2.
// Red-test readings (reported as RT points): R121's full depth-1 order isn't restated in the ACs, so AC-39's order is
// checked at its named ends (Plán 1st, Rozpočet 2nd, Úkol 10th at depth 1, Jana 11th at depth 2) and against the
// first paint's document order on both widths; label rank classes (AC-12) are checked as "every rank of a class is lower
// than every rank of the next class"; the zoom levels 50 % / 250 % are three `Zoom out` / four `Zoom in` taps from the
// first paint; "every type, every preset" in the tour (FR-SYN-06 AC-65) is each type checkbox toggled twice and each
// menu item chosen once.
// Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { colourLeaks } from './read-helpers';
import { dotOf } from './graph-clusters-helpers';
import { appBar, bottomBar, fileStateOf, isChromium, systemBack, unwrappedTexts, writesSeen, goNote, SMALL, FRAME, type PhoneHandle } from './phone-helpers';
import { CUT, graphLabels, labelInvariants, markBoxes, edgeInfos, tokenColour, type GraphState } from './graph-helpers';

/** graph.md part four's runtime note **Dvě otázky** alone (it links Plán), so Rozpočet keeps its 6 connections. */
const writeDve = (f: Record<string, string>) => { f[nfc(CUT.dve)] = '---\ntype: page\ntitle: Dvě otázky před rozhodnutím o rozpočtu\n---\nSouvisí s [[Plán čtvrtletí]].\n'; };
import {
  banner, callCount, callIndex, camera, canvasBox, centreOf, controlDepth, depthIn, doubleTap, drag, emptyPage, emptyPoint, eventually, filtersButton,
  filtersSheet, flat, GRAPH_VAULT_PATH, graphRoute, HUB, main, markRect, must, nfc, nodeKeys, nodeNames, openPhoneGraph, P, pinchAt, presetButton,
  pressAt, previewSheet, routeIs, rx, selection, sheetButton, sheetShows, sizeBox, sleep, startPhoneGraph, storedFull, switchVault, tapAt,
  tapGraph, tapNode, typeBox, typesGroup, uiStateWrites, waitNodes, zoomButton, SHELL_VAULT_PATH, DLOUHY, seen,
} from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

async function zoomTimes(page: Page, name: 'Zoom in' | 'Zoom out', n: number) {
  for (let i = 0; i < n; i++) { await (await must(zoomButton(page, name), name)).click(); await sleep(60); }
  await sleep(200);
}

// ------------------------------------------------------------------------------------------------ FR-GRP-05 AC-12

test('fr_grp_05_ac12_marks_and_labels_on_the_phone', async ({ browser }) => {
  test.setTimeout(150_000);
  for (const size of [FRAME, SMALL]) {
    const how = `${size.width} px`;
    let page = await browser.newPage();
    await page.setViewportSize(size);
    await openPhoneGraph(page, P.plan, { viewport: size, edit: writeDve });
    await waitNodes(page, 11);
    const d1 = Object.fromEntries((await markBoxes(page, canvasBox(page))).map((b) => [b.k, b]));
    assert.ok(d1[nfc(P.plan)] && Math.abs(d1[nfc(P.plan)].w - 38) <= 0.5 && d1[nfc(P.plan)].centreRing, `${how} d1: the centre is a 38 px tile with [data-centre-ring]`);
    for (const k of [P.rozpocet, P.zapis]) assert.ok(Math.abs(d1[nfc(k)]?.w - 32) <= 0.5, `${how} d1: ${k} is a 32 px tile (${d1[nfc(k)]?.w})`);
    for (const k of [P.shrnuti, P.graf, P.ukol, P.den, P.recept]) assert.ok(Math.abs(d1[nfc(k)]?.w - 28) <= 0.5, `${how} d1: ${k} is a 28 px tile (${d1[nfc(k)]?.w})`);
    // Slice GL (R260, D-2981, D-2982; AC-Test-Change approved by the owner): `#účty`, `#nápad` are 28 px tiles, not pills.
    for (const k of ['tag:účty', 'tag:nápad']) assert.ok(d1[k]?.shape === 'tile' && Math.abs(d1[k]?.w - 28) <= 0.5 && Math.abs(d1[k]?.h - 28) <= 0.5, `${how} d1: ${k} is a 28 px tile (${d1[k]?.shape} ${d1[k]?.w} × ${d1[k]?.h})`);
    // labels: 11.5 px on screen at 50 %, 100 % and 250 %; cut at 22 / 18; FR-GRP-05 AC-10's invariants 2 and 3
    const dve = await graphLabels(page, canvasBox(page)).then((ls) => ls.find((l) => l.k === nfc(CUT.dve)));
    assert.equal(dve?.text, 'Dvě otázky před rozho…', `${how}: Dvě otázky's label is cut at 22 characters`);
    for (const [z, go] of [['100 %', async () => undefined], ['50 %', () => zoomTimes(page, 'Zoom out', 3)], ['250 %', async () => { await (await must(zoomButton(page, 'Fit to screen'), 'Fit')).click(); await zoomTimes(page, 'Zoom in', 4); }]] as const) {
      await go();
      const ls = await graphLabels(page, canvasBox(page));
      const off = ls.filter((l) => l.shown === 'true' && Math.abs(l.screenPx - 11.5) > 0.25).map((l) => `${l.k} ${l.screenPx}`);
      assert.deepEqual(off, [], `${how}, ${z}: labels are 11.5 px on screen`);
      const inv = labelInvariants(ls, [nfc(P.plan)]).filter((x) => !/always-shown/.test(x));
      assert.deepEqual(inv, [], `${how}, ${z}: no two shown labels intersect; every hidden label intersects a higher-ranked shown one`);
    }
    const muted = await tokenColour(page, 'muted');
    await page.close();

    page = await browser.newPage();
    await page.setViewportSize(size);
    await openPhoneGraph(page, P.plan, { viewport: size, graph: { depth: 2 } });
    await waitNodes(page, 21);
    const d2 = await markBoxes(page, canvasBox(page));
    const dots = Object.fromEntries(d2.map((b) => [b.k, b]));
    assert.ok(Math.abs(dots[nfc(P.plan)]?.w - 16) <= 0.5, `${how} d2: the centre is a 16 px dot`);
    // Slice GC (D-3428, D-3434; AC-Test-Change approved by the owner): a dot's size follows its links, and above 14 nodes
    // the edges are spoke 0.3 and rest 0.2, still 1 px --muted without an arrowhead.
    for (const k of [P.rozpocet, P.zapis, P.jana, P.shrnuti, P.graf]) assert.ok(Math.abs(dots[nfc(k)]?.w - dotOf(k)) <= 0.1, `${how} d2: ${k} is a ${dotOf(k).toFixed(1)} px dot (${dots[nfc(k)]?.w})`);
    assert.equal(await canvasBox(page).locator('[data-graph-node] [data-icon]').count(), 0, `${how} d2: no [data-icon]`);
    const es = await edgeInfos(page, canvasBox(page));
    assert.ok(es.length === 24, `${how} d2: 24 edges`);
    const badEdge = es.filter((e) => e.width !== 1 || e.stroke !== muted || e.markers > 0 || !((e.tier === 'spoke' && Math.abs(e.strokeOpacity * e.opacity - 0.3) <= 0.01) || (e.tier === 'rest' && Math.abs(e.strokeOpacity * e.opacity - 0.2) <= 0.01)));
    assert.deepEqual(badEdge.map((e) => `${e.pair} ${e.tier} ${e.width} ${e.stroke} ${e.strokeOpacity}×${e.opacity}`).slice(0, 4), [], `${how} d2: spoke 0.3, rest 0.2, 1 px --muted, no arrowhead`);
    // label ranks: the centre; the selected node and its neighbours; the other depth-1 nodes; the rest
    await tapNode(page, P.jana);
    await sleep(300);
    const ls = await graphLabels(page, canvasBox(page));
    const rank = (k: string) => ls.find((l) => l.k === nfc(k))?.rank ?? NaN;
    const classes = [[P.plan], [P.jana, P.rozpocet, P.zapis, 'Projekty/Projekt Beta.md'].filter((k) => ls.some((l) => l.k === nfc(k))), [P.shrnuti, P.graf, P.ukol, P.den, P.recept, 'tag:účty', 'tag:nápad'], [P.vydaje, P.petr, P.smlouva, P.bez, P.chybna, P.faktury, P.vylet, 'tag:finance', 'tag:cestování', 'tag:archiv']];
    for (let i = 0; i + 1 < classes.length; i++) {
      // Slice GL (R260, D-2984; AC-Test-Change approved by the owner): tag nodes rank like every node (D-3036 BP-6's
      // exemption goes).
      const hi = Math.max(...classes[i].map(rank)), lo = Math.min(...classes[i + 1].map(rank));
      assert.ok(hi < lo, `${how}: label rank class ${i + 1} (${classes[i].join(', ')}) ranks above class ${i + 2} (${hi} < ${lo})`);
    }
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-39

test('fr_ux_08_ac39_talkback_names_every_node', async ({ browser }) => {
  for (const size of [FRAME, SMALL]) {
    const page = await browser.newPage();
    await page.setViewportSize(size);
    await openPhoneGraph(page, P.plan, { viewport: size, edit: writeDve });
    await waitNodes(page, 11);
    const n = await nodeNames(page);
    const by = Object.fromEntries(n.map((x) => [x.key, x]));
    assert.equal(by[nfc(P.plan)]?.name, 'Plán čtvrtletí, Page, 10 connections, centre of the graph', 'Plán\'s name (Dvě otázky links it too)');
    assert.equal(by[nfc(P.rozpocet)]?.name, 'Rozpočet 2027, Projekt, 6 connections, 1 step from the centre', 'Rozpočet\'s name');
    assert.equal(by['tag:účty']?.name, '#Účty, Tag, 3 connections, 1 step from the centre', '#Účty\'s name');
    assert.equal(by[nfc(P.ukol)]?.name, 'Zaplatit fakturu, Task, 1 connection, 1 step from the centre', 'Úkol\'s name (the one form)');
    assert.equal(by[nfc(CUT.dve)]?.name, 'Dvě otázky před rozhodnutím o rozpočtu, Page, 1 connection, 1 step from the centre', 'a cut label never changes a name');
    assert.ok(n.every((x) => x.role === 'button' && x.tabindex === '-1' && !x.desc), `every node is role button, tabindex -1, no description (D-3032): ${JSON.stringify(n.find((x) => x.role !== 'button' || x.tabindex !== '-1' || x.desc))}`);
    assert.equal(n[0]?.key, nfc(P.plan), 'Plán is first in document order');
    assert.equal(n[1]?.key, nfc(P.rozpocet), 'Rozpočet is second (R121)');
    // the named controls
    const depth = await must(controlDepth(page), 'the Depth group');
    for (const d of [1, 2, 3] as const) assert.ok(['true', 'false'].includes(String(await depthIn(depth, d).getAttribute('aria-pressed'))), `depth ${d} has aria-pressed`);
    await must(filtersButton(page), 'Filters');
    for (const z of ['Zoom in', 'Zoom out', 'Fit to screen'] as const) await must(zoomButton(page, z), z);
    await page.close();
  }
  // plain Plán: 9 connections, Úkol 10th; depth 2: Jana 11th
  const page = await browser.newPage();
  await openPhoneGraph(page, P.plan);
  await waitNodes(page, 10);
  const n1 = await nodeNames(page);
  assert.equal(n1[0]?.name, 'Plán čtvrtletí, Page, 9 connections, centre of the graph', 'Plán\'s name');
  assert.equal(n1[9]?.key, nfc(P.ukol), 'Úkol is 10th at depth 1');
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  await waitNodes(page, 21);
  const n2 = await nodeNames(page);
  assert.equal(n2[10]?.key, nfc(P.jana), 'Jana is 11th at depth 2');
  assert.equal(n2[10]?.name, 'Jana Nováková, Osoba, 3 connections, 2 steps from the centre', 'Jana\'s name');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-40

const focusedNodeKey = (page: Page) => page.evaluate(() => {
  const a = document.activeElement;
  const g = a?.closest('[data-graph-node]');
  return g ? (g.getAttribute('data-path') ?? `tag:${g.getAttribute('data-tag-key') ?? ''}`).normalize('NFC') : null;
});
const focusedText = (page: Page) => page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a ? { tag: a.tagName.toLowerCase(), text: (a.innerText ?? '').trim().normalize('NFC') } : null; });

test('fr_ux_08_ac40_activation_selects_and_focuses_the_sheet', async ({ page }) => {
  const core = await openPhoneGraph(page, P.plan, { graph: { depth: 2 } });
  await waitNodes(page, 21);
  const bare = (k: string) => page.evaluate((key) => {
    const g = [...document.querySelectorAll('[data-graph-node]')].find((e) => (e.getAttribute('data-path') ?? '').normalize('NFC') === key) as HTMLElement | undefined;
    if (!g) return false;
    g.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, composed: true }));
    return true;
  }, nfc(k));
  assert.ok(await bare(P.rozpocet), 'Rozpočet\'s node element');
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'a bare click selects Rozpočet and shows the sheet');
  assert.deepEqual((await selection(page)).selected, [nfc(P.rozpocet)], 'Rozpočet is selected');
  assert.deepEqual(await eventually(() => focusedText(page), (f) => f?.tag === 'h2', 1000), { tag: 'h2', text: 'Rozpočet 2027' }, 'the focus moves to the sheet\'s heading');
  await systemBack(page);
  assert.equal(await previewSheet(page).count(), 0, 'Back closes the sheet');
  assert.equal(await eventually(() => focusedNodeKey(page), (k) => k !== null, 1000), nfc(P.rozpocet), 'and returns the focus to Rozpočet\'s node');
  await bare(P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'the sheet again');
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'Rozpočet\'s graph');
  assert.equal(await eventually(() => focusedNodeKey(page), (k) => k === nfc(P.rozpocet), 3000), nfc(P.rozpocet), 'Center graph here moves the focus to the new centre\'s node');
  await bare(P.zapis);
  assert.ok(await sheetShows(page, 'Zápis z porady'), 'Zápis\'s sheet');
  await (await must(sheetButton(page, 'Open'), 'Open')).click();
  assert.ok(await routeIs(page, core, `note/${P.zapis}`), 'Open opens Zápis');
  assert.deepEqual(await eventually(() => focusedText(page), (f) => f?.tag === 'h1', 2000), { tag: 'h1', text: 'Zápis z porady' }, 'the focus moves to the opened page\'s h1 (D-130)');
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-36

/** axe color-contrast violations outside `[data-dimmed="true"]`. */
async function contrastOutsideDimmed(page: Page): Promise<string[]> {
  const { createRequire } = await import('node:module');
  const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
  if (!(await page.evaluate(() => 'axe' in window))) await page.addScriptTag({ path: AXE });
  return page.evaluate(async () => {
    const r = await (window as any).axe.run(document, { runOnly: { type: 'rule', values: ['color-contrast'] } });
    return r.violations.flatMap((v: any) => v.nodes.map((n: any) => n.target.join(' '))).filter((t: string) => { const e = document.querySelector(t); return !e || !e.closest('[data-dimmed="true"]'); });
  });
}
/** FR-UX-05 AC-33's token rules on the drawn graph. Slice GL (D-2983, D-2984; AC-Test-Change approved by the owner): a
 *  tag's label is in its colour (`--type-<c>`) or `--muted`; tag dots are part of the 3:1 dot check. */
async function tokenRules(page: Page): Promise<string[]> {
  const out: string[] = [];
  const [text, muted, canvas, accent] = await Promise.all(['text', 'muted', 'canvas', 'hl'].map((t) => tokenColour(page, t)));
  const tagInks = await Promise.all(['gray', 'blue', 'green', 'orange', 'purple', 'red', 'teal', 'yellow'].map((c) => tokenColour(page, `type-${c}`)));
  for (const l of (await graphLabels(page, canvasBox(page))).filter((x) => x.shown === 'true')) {
    if (!(l.k.startsWith('tag:') ? [...tagInks, muted] : [text, muted]).includes(l.fill)) out.push(`label ${l.k} fill ${l.fill}`);
    if (l.stroke !== canvas) out.push(`label ${l.k} halo ${l.stroke}`);
  }
  for (const e of await edgeInfos(page, canvasBox(page))) if (![muted, accent].includes(e.stroke)) out.push(`edge ${e.pair} ${e.stroke}`);
  const low = await canvasBox(page).evaluate((m, bg) => {
    const lum = (c: string) => { const [r, g, b] = (c.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).slice(0, 3).map(Number).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const cr = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    return ([...m.querySelectorAll('[data-graph-node][data-mode="dot"] [data-node-mark]')] as Element[]).filter((e) => !e.closest('[data-dimmed="true"]')).map((e) => getComputedStyle(e).fill).filter((f) => f && f !== 'none' && cr(f, bg) < 3);
  }, canvas);
  for (const f of low) out.push(`dot ${f} on --canvas under 3:1`);
  return out;
}

test('fr_ux_05_ac36_graph_on_the_phone_in_both_themes', async ({ browser }) => {
  test.setTimeout(400_000);
  for (const theme of ['light', 'dark'] as const) {
    const check = async (page: Page, how: string, drawn = true) => {
      assert.deepEqual(await contrastOutsideDimmed(page), [], `${theme}, ${how}: axe color-contrast reports no violation outside dimmed nodes`);
      assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${how}: no colour from the other theme (FR-UX-05 AC-5)`);
      if (drawn) assert.deepEqual(await tokenRules(page), [], `${theme}, ${how}: FR-UX-05 AC-33's token rules`);
    };
    let page = await browser.newPage();
    await openPhoneGraph(page, P.plan, { theme, presets: 'valid' });
    await waitNodes(page, 10);
    await check(page, 'Plán d1');
    await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
    await waitNodes(page, 21);
    await tapNode(page, P.rozpocet);
    await must(previewSheet(page), 'the sheet');
    await check(page, 'Plán d2, Rozpočet selected');
    await (await must(filtersButton(page), 'Filters')).click();
    await must(filtersSheet(page), 'the filters sheet');
    await check(page, 'the Depth and filters sheet', false);
    // Slice GP (FR-UX-05 AC-36 changed; D-2913; AC-Test-Change approved by the owner): no preset menu.
    assert.equal(await presetButton(page).count(), 0, 'no preset button');
    await page.close();
    page = await browser.newPage();
    await openPhoneGraph(page, HUB.rozcestnik, { theme, hub: true, graph: { depth: 3 } }); // slice GT: the banner shows above 1,000
    await must(banner(page), 'the banner', 12_000);
    await check(page, 'Rozcestník d3 with its banner');
    await page.close();
    for (const [path, how, prep] of [
      [P.osamela, 'No links yet', null], [P.plan, 'all hidden', { hiddenTypes: ['page', 'task', 'quick-note', 'daily-note', 'cesta', 'osoba', 'projekt', 'schůzka', 'image', 'pdf', 'tag', 'recept'] }],
      ['Pages/Neexistuje.md', 'deleted', null],
    ] as const) {
      page = await browser.newPage();
      await openPhoneGraph(page, path, { theme, graph: (prep ?? undefined) as GraphState | undefined });
      await sleep(500);
      await check(page, how, false);
      await page.close();
    }
    page = await browser.newPage();
    const core = await startPhoneGraph(page, { theme, route: `note/${P.plan}` });
    await sleep(800);
    await core.graphFail('Io');
    await tapGraph(page);
    await must(main(page).getByRole('alert'), 'the error state');
    await check(page, 'the error state', false);
    await page.close();
    // Slice AND-6 (D-3041): no empty page (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-34 (L5p)

test('nfr_oth_02_ac34_graph_strings_on_the_phone', async ({ browser }) => {
  test.setTimeout(240_000);
  const wrapped = async (page: Page, how: string) => {
    for (const [what, loc] of [['the app bar', appBar(page)], ['the bottom bar', bottomBar(page)], ['main', main(page)], ['a sheet', page.getByRole('dialog')], ['the preview sheet', previewSheet(page)], ['a menu', page.getByRole('menu')]] as const) {
      if (!(await seen(loc, 100))) continue;
      assert.deepEqual(await unwrappedTexts(loc), [], `${how}, ${what}: every visible text is inside ⟦ ⟧ (user content aside)`);
    }
    const names = await page.evaluate(() => ([...document.querySelectorAll('button[aria-label], [role="group"][aria-label], [role="complementary"][aria-label], [role="dialog"][aria-label], nav[aria-label]')] as HTMLElement[])
      .filter((e) => e.getClientRects().length > 0 && !e.closest('[data-graph-node], [data-user-content]') && !/^(Preset: |Vault: )/.test(e.getAttribute('aria-label') ?? ''))
      .map((e) => e.getAttribute('aria-label') ?? '').filter((n) => n && !/^⟦[\s\S]*⟧$/.test(n) && !/^⟦?\d⟧?$/.test(n)));
    assert.deepEqual(names, [], `${how}: every accessible name is inside ⟦ ⟧`);
  };
  let page = await browser.newPage();
  await openPhoneGraph(page, P.plan, { prelude: pseudoLocale, presets: 'valid' });
  await waitNodes(page, 10);
  await wrapped(page, 'graph/Plán');
  await tapNode(page, P.rozpocet);
  await must(previewSheet(page), 'the preview sheet');
  await wrapped(page, 'the preview sheet');
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'the filters sheet');
  await wrapped(page, 'the Depth and filters sheet');
  // Slice GP (NFR-OTH-02 AC-34 changed; D-2913; AC-Test-Change approved by the owner): no preset menu.
  assert.equal(await presetButton(page).count(), 0, 'no preset button');
  await page.close();
  page = await browser.newPage();
  await openPhoneGraph(page, HUB.rozcestnik, { prelude: pseudoLocale, hub: true, graph: { depth: 3 } });
  await must(banner(page), 'the banner', 12_000);
  await wrapped(page, 'the banner');
  await page.close();
  for (const path of [P.osamela, 'Pages/Neexistuje.md']) {
    page = await browser.newPage();
    await openPhoneGraph(page, path, { prelude: pseudoLocale });
    await sleep(500);
    await wrapped(page, `graph/${path}`);
    await page.close();
  }
  // Slice AND-6 (D-3041): `phone.graph.empty` and the empty page are gone (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-65 (L5p)

async function tour(browser: Browser, page: Page, core: PhoneHandle) {
  const uiCalls = async () => callCount(core, 'ui_state_set');
  const step = async (what: string, f: () => Promise<void>, writes: 'none' | 'some') => {
    const n0 = await uiCalls();
    await f();
    await sleep(250);
    const n1 = await uiCalls();
    if (writes === 'none') assert.equal(n1, n0, `${what}: ui-state.json is not written`);
  };
  // open the graph from Plán's note
  await step('Graph from Plán', async () => { await tapGraph(page); await eventually(() => nodeKeys(page), (k) => k.length > 0, 5000); }, 'none');
  // the first user change drops view and hiddenKinds (D-2855)
  const f0 = await callIndex(core);
  await step('depth 1', async () => { await depthIn(controlDepth(page), 1).click(); await sleep(400); }, 'some');
  const first = (await uiStateWrites(core, f0))[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full;
  assert.ok(first && !('view' in first) && !('hiddenKinds' in first), `the first write drops view and hiddenKinds: ${JSON.stringify(first)}`);
  for (const d of [2, 3, 1] as const) { await depthIn(controlDepth(page), d).click(); await sleep(400); }
  await filtersButton(page).click();
  await must(filtersSheet(page), 'the filters sheet');
  const boxes = typesGroup(page).getByRole('checkbox');
  for (let i = 0; i < (await boxes.count()); i++) { await boxes.nth(i).click(); await sleep(120); await boxes.nth(i).click(); await sleep(120); }
  await typesGroup(page).getByRole('button', { name: rx('All') }).click();
  await typesGroup(page).getByRole('button', { name: rx('None') }).click();
  await sleep(300);
  await systemBack(page);
  await (await must(main(page).getByRole('button', { name: rx('Show all types') }), 'Show all types')).click();
  await filtersButton(page).click();
  await sizeBox(page).click();
  await sleep(200);
  await sizeBox(page).click();
  // Slice GP (FR-SYN-06 AC-65 changed to AC-67; D-2913; AC-Test-Change approved by the owner): the preset steps go.
  await systemBack(page);
  await waitNodes(page, 11);
  // taps, double-taps, long presses, pans, pinches, zooms, Fit
  await step('touch on the canvas', async () => {
    await tapNode(page, P.rozpocet);
    await doubleTap(page, centreOf(await markRect(page, P.zapis)), 150);
    const z = centreOf(await markRect(page, P.graf));
    await pressAt(page, z.x, z.y, 800);
    const e = await emptyPoint(page);
    if (e) { await tapAt(page, e.x, e.y); await doubleTap(page, e, 150); await pressAt(page, e.x, e.y, 800); await drag(page, e, 60, 40); }
    if (isChromium(page) && e) await pinchAt(page, e, 100, 180);
    await zoomTimes(page, 'Zoom in', 2);
    await zoomTimes(page, 'Zoom out', 3);
    await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
  }, 'none');
  // every kind of node's sheet, Dlouhý záznam's body, Center graph here twice, Open, Back
  await step('sheets', async () => {
    // D-2940 BP-b (AC-Test-Change, approved by the owner): a node the open preview sheet covers is tapped after closing
    // the sheet and `Fit`, as D-3036 BP-4, so the tap never lands on the sheet (a real touch clicks its controls).
    for (const k of [P.rozpocet, P.den, P.graf, 'tag:účty', 'tag:nápad', P.ukol, P.plan, DLOUHY]) {
      const sh = await previewSheet(page).boundingBox().catch(() => null);
      if (sh && (await markRect(page, k)).bottom > sh.y) {
        await systemBack(page);
        await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
        await sleep(200);
      }
      await tapNode(page, k);
      await sleep(250);
    }
    await previewSheet(page).locator('[data-sheet-body]').evaluate((e) => { (e as HTMLElement).scrollTop = 600; });
    // D-3036 BP-4 (AC-Test-Change, approved by the owner): close the sheet and Fit, so Rozpočet isn't under the sheet.
    await systemBack(page);
    await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
    await sleep(200);
    await tapNode(page, P.rozpocet);
    await sheetButton(page, 'Center graph here').click();
    await waitNodes(page, 7);
    await tapNode(page, P.jana);
    await sheetButton(page, 'Center graph here').click();
    await sleep(600);
    await systemBack(page);
    await systemBack(page);
    await waitNodes(page, 11);
    await tapNode(page, 'tag:nápad');
    await sheetButton(page, 'Open').click();
    assert.ok(await routeIs(page, core, 'tag/nápad'), 'Open on #nápad opens tag/nápad');
    // a tag page has no tabs (D-3059), so no graph from it: back to the graph (AC-65 as changed by AND-6; AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet and the app bar's title on notes with note tabs (D-3040…D-3048); approved-by: owner)
    await sleep(600);
    await systemBack(page);
  }, 'none');
  // the graph from Den, tag/účty, Graf, Osamělá, Rozcestník, and inbox (the last note); the empty page
  // (tag/účty left the list: tag pages have no tabs, D-3059; AC-65 as changed by AND-6)
  for (const route of ['daily/2026-10-07', `note/${P.graf}`, `note/${P.osamela}`, `note/${HUB.rozcestnik}`]) {
    const p2 = await browser.newPage();
    const c2 = await startPhoneGraph(p2, { route, hub: true, presets: 'unknown-keys', graph: { depth: 2, view: 'list', hiddenKinds: ['relation'] } });
    const b2 = await fileStateOf(c2);
    await sleep(700);
    const n0 = await callCount(c2, 'ui_state_set');
    await tapGraph(p2);
    await sleep(1200);
    assert.equal(await callCount(c2, 'ui_state_set'), n0, `${route}: opening the graph writes no ui-state.json`);
    assert.ok(await routeIs(p2, c2, graphRoute(route === 'daily/2026-10-07' ? P.den : route === 'tag/účty' ? P.fUcty : route.slice(5))), `${route}: Graph opens its graph`);
    assert.deepEqual(await writesSeen(c2), [], `${route}: zero writes`);
    const now = await c2.files();
    assert.deepEqual(Object.keys(now).filter((k) => b2.files[k] !== now[k]), [], `${route}: the vault is untouched`);
    assert.equal(await callCount(c2, 'graph_presets_apply'), 0, `${route}: no graph_presets_apply`);
    await p2.close();
  }
}

test('fr_syn_06_ac65_graph_on_the_phone_writes_nothing', async ({ browser }) => {
  test.setTimeout(400_000);
  const page = await browser.newPage();
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, hub: true, long: true, presets: 'unknown-keys', graph: { depth: 2, view: 'list', hiddenKinds: ['relation'] } });
  await must(page.getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
  const before = await fileStateOf(core);
  const yml = (await core.files())['.tegg/graph.yml'];
  const v0 = await core.version('.tegg/graph.yml');
  await tour(browser, page, core);
  // Slice AND-6 (FR-SYN-06 AC-65 as changed, D-3041): no empty page and no last note (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
  assert.deepEqual(await writesSeen(core), [], 'zero writes (WRITE_COMMANDS)');
  assert.deepEqual(await core.writesTo(), [], 'nothing written');
  const now = await core.files();
  const changed = [...new Set([...Object.keys(before.files), ...Object.keys(now)])].filter((k) => before.files[k] !== now[k]);
  assert.deepEqual(changed, [], 'every vault file is unchanged');
  assert.equal(now['.tegg/graph.yml'], yml, 'graph.yml keeps its bytes');
  assert.deepEqual(await core.version('.tegg/graph.yml'), v0, 'graph.yml keeps its version');
  assert.ok(!('Tags/nápad.md' in now), 'no Tags/nápad.md');
  assert.deepEqual(Object.keys(now).filter((k) => k.startsWith('Daily/') && !(k in before.files)), [], 'no Daily/ file');
  assert.equal(await callCount(core, 'graph_presets_apply'), 0, 'no graph_presets_apply');
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-20 (L5p)

test('fr_sto_07_ac20_graph_state_in_private_storage', async ({ page }) => {
  const core = await openPhoneGraph(page, P.plan, { presets: 'valid', second: true });
  await waitNodes(page, 10);
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  await waitNodes(page, 21);
  await (await must(filtersButton(page), 'Filters')).click();
  // Slice GP (FR-STO-07 AC-20 changed to AC-21; D-2914; AC-Test-Change approved by the owner): no preset; untick Tags.
  await (await must(typeBox(page, 'Tags'), 'the Tags checkbox')).click();
  await sleep(300);
  await (await must(sizeBox(page), 'Size nodes by links')).click();
  await sleep(300);
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await zoomTimes(page, 'Zoom in', 2);
  const full = await storedFull(core);
  assert.ok(full, 'graph.full is stored');
  assert.deepEqual(Object.keys(full!).sort(), ['depth', 'hiddenTypes', 'sizeByLinks'], `exactly depth, hiddenTypes, sizeByLinks (no preset): ${JSON.stringify(full)}`);
  assert.deepEqual([full!.depth, full!.hiddenTypes, full!.sizeByLinks], [2, ['tag'], false], 'the chosen values');
  const ui = (await core.uiState()) as any;
  assert.equal(ui?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.panel, undefined, 'graph.panel is never written on the phone');
  // the shell vault has its own entry
  await switchVault(page, 'Graf', 'Trezor');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n > 0, 3000);
  await sleep(600);
  // Slice AND-6 (D-3041): no last note; Úvodní stránka's graph opens from its Graph tab (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
  await goNote(page, 'Úvodní stránka');
  await tapGraph(page);
  await eventually(() => nodeKeys(page), (k) => k.length > 0, 5000);
  await (await must(depthIn(controlDepth(page), 3), 'depth 3 in Trezor')).click();
  await sleep(500);
  assert.equal((await storedFull(core, SHELL_VAULT_PATH))?.depth, 3, 'Trezor has its own graph.full');
  assert.equal((await storedFull(core, GRAPH_VAULT_PATH))?.depth, 2, 'Graf keeps its own');
  assert.deepEqual(await writesSeen(core), [], 'no file under the vault holds any of it (zero writes)');
});
