// Slice AND-5a, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-graph.md
// - FR-UX-04 AC-13 (the graph page's frame);
// - FR-GRP-01 AC-57 (`Full screen` opens the shown note's graph), AC-61 (depth per vault), AC-62 (the 60 cap and its
//   banner), AC-65 (states), AC-66 (live updates);
// Slice AND-6 (D-3041, android-note-tabs.md "Existing criteria AND-6 changes"): FR-UX-04 AC-12 and FR-GRP-01 AC-58…AC-60
// are retired and their tests deleted; the graph opens from a note's Graph tab (`tapGraph`: the tab, then `Full screen`)
// (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
// - FR-NAV-03 AC-20 (L5p: RA29's Back order through `__TEGG_TEST__.systemBack()`);
// - FR-UX-03 AC-67 (every graph control a command), AR-03 AC-17 (the `'android'` tour and the `'macos'` part).
// Contract docs/contracts/android-graph.md §2.4 (the calls), §3 (routes), §4.5 (the last note), §7 (the bar), §8 (the
// page), §11 (commands), §14.1 (hooks), §15.2 (the harness). Fixtures: tests/fixtures/vaults/graph/ + new-empty/.tegg/,
// its runtime hub, tests/fixtures/vaults/shell/ as the second vault, graph.md's clock (2026-10-28 10:00, Prague, en-US).
// Red-test readings (reported as RT points): the route shown is read from `route-ready:<route>` marks (AND-2 §12.3's
// repeating marks) when no `__TEGG_TEST__.route()` hook exists; "zoomed to 200 %" (AC-60) is three `Zoom in` taps from
// the first paint (≈ 195 % of it); "a new vault" (AC-59) is a second vault holding only `new-empty/.tegg/`, switched to
// through the Menu page; the cold starts of AC-58 and AC-61 are LA's (app/e2e-android/android_graph.ac.test.ts).
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, assertZeroWrites, backButton, bottomBar, desktopPage, fileStateOf, firstVisibleBlock, keyboard, LANDSCAPE, FRAME, SMALL, runById,
  sidewaysOverflow, startDesktop, systemBack, mainName, controls, goNote, type PhoneHandle,
} from './phone-helpers';
import {
  absentParts, ariaDisabled, banner, callCount, callIndex, camera, canvasBox, controlDepth, controlRow, depthIn, drag, emptyPage, EMPTY_TEXT,
  emptyPoint, eventually, filtersButton, filtersSheet, firstCamera, flat, GRAPH_VAULT_PATH, graphBarButton, graphReqs, graphRoute, graphSvg, HUB, main,
  markRect, must, nfc, nodeKeys, openPhoneGraph, P, pressedDepth, previewSheet, routeIs, routeNow, rx, sameCamera, seen, selection, sheetButton,
  sheetDepth, sheetShows, sleep, startPhoneGraph, storedFull, subtitle, subtitleIs, subtitleText, switchVault, tapGraph, tapNode, typeBox,
  typesGroup, underInsets, uiStateWrites, waitNodes, zoomButton, zoomGroup, edgeCount, SHELL_VAULT_PATH, ZONE, GRAPH_NOW, phoneGraphVault,
} from './phone-graph-helpers';

test.use({ timezoneId: ZONE, locale: 'en-US' });


/** Waits for the phone's graph route with `title`'s subtitle and `n` objects. */
async function onGraph(page: Page, core: PhoneHandle, path: string, sub: string, ms = 5000) {
  assert.ok(await routeIs(page, core, graphRoute(path), ms), `the route is ${graphRoute(path)} (now ${await routeNow(page, core)})`);
  assert.ok(await subtitleIs(page, sub, ms), `the subtitle reads "${sub}" (now "${await subtitleText(page)}")`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-13

test('fr_ux_04_ac13_graph_page_frame', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const size of [FRAME, SMALL, LANDSCAPE]) {
    const page = await browser.newPage();
    try {
      await page.setViewportSize(size);
      // D-3036 BP-1 (AC-Test-Change, approved by the owner): the graph is reached through `Graph` from Plán's note, so
      // Back shows (RA8: Back only with history).
      await startPhoneGraph(page, { viewport: size, route: `note/${P.plan}` });
      await must(page.getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
      await tapGraph(page);
      await must(canvasBox(page), 'Plán\'s graph', 8000);
      const how = `${size.width} × ${size.height}`;
      await must(backButton(page), `${how}: the app bar's Back`);
      assert.equal(flat(await appBar(page).getByRole('heading', { level: 1 }).first().innerText()), 'Graph', `${how}: the h1 Graph`);
      assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 10 objects'), `${how}: the subtitle (now "${await subtitleText(page)}")`);
      assert.equal(await appBar(page).locator('[data-graph-subtitle]').count(), 1, `${how}: the subtitle is in the app bar`);
      await must(controlDepth(page), `${how}: the Depth group in the control row`);
      await must(filtersButton(page), `${how}: Filters in the control row`);
      await must(graphSvg(page), `${how}: the canvas (svg group "Local graph: …")`);
      const rows = await page.evaluate(() => {
        const r = (s: string) => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, width: b.width }; };
        return { bar: r('header[role="banner"]'), controls: r('.phone-graph-controls'), canvas: r('[data-graph-canvas]'), nav: r('nav[aria-label="Main"]'), zoom: r('[data-graph-zoom]') };
      });
      assert.ok(rows.bar && rows.controls && rows.canvas && rows.nav && rows.zoom, `${how}: app bar, control row, canvas, bottom bar and the zoom group: ${JSON.stringify(rows)}`);
      assert.ok(rows.bar!.bottom <= rows.controls!.top + 1, `${how}: the control row is below the app bar`);
      assert.ok(Math.abs(rows.canvas!.top - rows.controls!.bottom) <= 1, `${how}: the canvas's top is the control row's bottom (${rows.canvas!.top} vs ${rows.controls!.bottom})`);
      assert.ok(Math.abs(rows.canvas!.bottom - rows.nav!.top) <= 1, `${how}: the canvas's bottom is the bottom bar's top (${rows.canvas!.bottom} vs ${rows.nav!.top})`);
      assert.ok(Math.abs(rows.canvas!.width - size.width) <= 1, `${how}: the canvas is the viewport's width (${rows.canvas!.width})`);
      const scroll = await main(page).first().evaluate((m) => ({ sh: m.scrollHeight, ch: m.clientHeight }));
      assert.ok(scroll.sh <= scroll.ch, `${how}: main doesn't scroll (${scroll.sh} > ${scroll.ch})`);
      const side = await sidewaysOverflow(page);
      assert.ok(side.scrollWidth <= side.innerWidth && side.offenders.length === 0, `${how}: no sideways page scroll ${JSON.stringify(side)}`);
      const midX = rows.canvas!.left + rows.canvas!.width / 2;
      const midY = rows.canvas!.top + (rows.canvas!.bottom - rows.canvas!.top) / 2;
      for (const name of ['Zoom in', 'Zoom out', 'Fit to screen'] as const) {
        const b = await (await must(zoomButton(page, name), `${how}: ${name}`)).first().boundingBox();
        assert.ok(b && b.x >= midX - 0.5 && b.y >= midY - 0.5 && b.x + b.width <= rows.canvas!.right + 0.5 && b.y + b.height <= rows.canvas!.bottom + 0.5, `${how}: ${name} lies fully in the canvas's bottom-right quarter ${JSON.stringify(b)}`);
      }
      assert.deepEqual(await absentParts(page), [], `${how}: RA28's absent parts are not in the DOM`);
      assert.deepEqual(await underInsets(page, { top: 36, bottom: 24 }), [], `${how}: nothing with text or a role under the insets`);
    } finally {
      await page.close();
    }
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-57

test('fr_grp_01_ac57_full_screen_opens_the_shown_notes_graph', async ({ browser }) => {
  // Slice AND-6 (FR-GRP-01 AC-57 as changed, D-3040, D-3041): from the Graph tab of Plán's note, `Full screen`
  // (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
  test.setTimeout(120_000);
  let page = await browser.newPage();
  let core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(page.getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  const before = await fileStateOf(core);
  // nav_opened counted from here: the opening route's own nav_opened is not the graph's (D-3065)
  const from = (await core.calls()).length;
  await tapGraph(page);
  await onGraph(page, core, P.plan, 'Plán čtvrtletí · 10 objects');
  await waitNodes(page, 10);
  const reqs = await graphReqs(core);
  assert.deepEqual(reqs.at(-1), { centre: nfc(P.plan), depth: 1, hiddenTypes: [], cap: 60, showAll: false }, 'the request, cap 60');
  assert.equal(await callCount(core, 'nav_opened', from), 0, 'opening the graph calls nav_opened zero times (D-138)');
  await must(backButton(page), 'Back after Full screen (a new history entry)');
  assert.equal(await systemBack(page), 'handled', 'Back is handled');
  assert.ok(await routeIs(page, core, `note/${P.plan}`), 'Back returns to Plán\'s note');
  // the note's tabs are drawn once the note loads again (D-3065)
  assert.equal(await eventually(() => page.locator('[role="tab"][data-note-tab="graph"][aria-selected="true"]').count(), (n) => n === 1, 3000), 1, 'on its Graph tab');
  await assertZeroWrites(core, before, 'Full screen and Back');
  await page.close();
  for (const [route, path, sub] of [
    ['daily/2026-10-07', P.den, '2026-10-07 · 3 objects'], [`note/${P.graf}`, P.graf, 'Graf výdajů · 2 objects'], [`note/${P.smlouva}`, P.smlouva, 'Smlouva · 2 objects'],
  ] as const) {
    page = await browser.newPage();
    core = await startPhoneGraph(page, { route });
    await sleep(800);
    const f2 = (await core.calls()).length;
    await tapGraph(page);
    assert.ok(await routeIs(page, core, graphRoute(path), 5000), `Full screen on ${route} opens ${graphRoute(path)} (now ${await routeNow(page, core)})`);
    assert.equal((await graphReqs(core)).map((r) => nfc(String(r.centre))).pop(), nfc(path), `${route}: the request's centre`);
    assert.ok((await subtitleText(page)).startsWith(sub.split(' · ')[0]), `${route}: the subtitle names the centre (${await subtitleText(page)})`);
    assert.equal(await callCount(core, 'nav_opened', f2), 0, `${route}: no nav_opened`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-61

test('fr_grp_01_ac61_depth_remembered_per_vault_on_the_phone', async ({ page }) => {
  const core = await startPhoneGraph(page, { route: graphRoute(P.plan), second: true });
  await waitNodes(page, 10);
  assert.deepEqual(await pressedDepth(controlDepth(page)), ['true', 'false', 'false'], 'the control row presses 1');
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'the Depth and filters sheet');
  assert.deepEqual(await pressedDepth(sheetDepth(page)), ['true', 'false', 'false'], 'the sheet presses 1');
  const from = await callIndex(core);
  await (await must(depthIn(sheetDepth(page), 2), 'the sheet\'s 2')).click();
  await waitNodes(page, 19);
  assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 19 objects'), 'the subtitle reads 19 objects');
  assert.deepEqual(await pressedDepth(sheetDepth(page)), ['false', 'true', 'false'], 'the sheet presses 2');
  await systemBack(page);
  assert.deepEqual(await pressedDepth(controlDepth(page)), ['false', 'true', 'false'], 'the control row presses 2');
  const writes = await uiStateWrites(core, from);
  assert.equal(writes.length, 1, `one ui_state_set (${writes.length})`);
  assert.equal(writes[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full?.depth, 2, 'it stores graph.full.depth = 2');
  const full = await storedFull(core);
  for (const k of ['zoom', 'panX', 'panY', 'pan', 'selected', 'selection', 'camera', 'centre']) assert.ok(!(full && k in full), `no ${k} is stored (D-3013)`);
  // the next graph opened (Rozpočet's Graph tab) starts at depth 2 (AC-61 as changed by AND-6; AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner)
  await goNote(page, 'Rozpočet 2027');
  const f2 = await callIndex(core);
  await page.locator('[role="tab"][data-note-tab="graph"]').first().click();
  await eventually(() => graphReqs(core, f2), (r) => r.length > 0, 3000);
  assert.equal((await graphReqs(core, f2))[0]?.depth, 2, 'Rozpočet\'s Graph tab starts at depth 2');
  // the shell vault starts at depth 1
  await switchVault(page, 'Graf', 'Trezor');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n > 0, 3000);
  await sleep(600);
  await goNote(page, 'Úvodní stránka');
  const f3 = await callIndex(core);
  await page.locator('[role="tab"][data-note-tab="graph"]').first().click();
  await eventually(() => graphReqs(core, f3), (r) => r.length > 0, 3000);
  assert.equal((await graphReqs(core, f3))[0]?.depth, 1, 'the shell vault starts at depth 1');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-62

const KEPT_60 = [
  HUB.rozcestnik, ...Array.from({ length: 40 }, (_, i) => HUB.paprsek(i + 1)),
  ...Array.from({ length: 9 }, (_, i) => [HUB.uzel(i + 1, 'a'), HUB.uzel(i + 1, 'b')]).flat(), HUB.uzel(10, 'a'),
].map(nfc).sort();

test('fr_grp_01_ac62_sixty_most_connected_with_a_banner', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  const core = await openPhoneGraph(page, HUB.rozcestnik, { hub: true });
  await waitNodes(page, 41, 8000);
  assert.equal(await edgeCount(page), 40, 'Rozcestník d1: 40 edges');
  assert.equal(await banner(page).count(), 0, 'd1: no banner');
  const from = await callIndex(core);
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  const keys = await waitNodes(page, 60, 8000);
  assert.equal((await graphReqs(core, from))[0]?.cap, 60, 'the request has cap: 60');
  assert.deepEqual(keys.slice().sort(), KEPT_60, 'the 60 most connected: Rozcestník, 40 Paprsek, Uzel 01-a … 09-b, 10-a');
  assert.equal(await edgeCount(page), 59, 'd2: 59 edges');
  assert.ok(await subtitleIs(page, 'Rozcestník · 60 of 161 objects'), `the subtitle (now "${await subtitleText(page)}")`);
  const b = await must(banner(page), 'the banner (D-3005)');
  assert.equal(await b.getAttribute('role'), 'status', 'the banner is a status');
  assert.equal(flat(await b.evaluate((e) => [...e.childNodes].filter((n) => !(n as Element).matches?.('button')).map((n) => n.textContent).join(' '))).replace(/\s*·\s*/g, ' · '), 'Showing 60 of 161 · most connected first', 'its text');
  for (const gone of ['Show all', 'Filter types…']) assert.equal(await page.getByRole('button', { name: rx(gone) }).count(), 0, `no ${gone}`);
  assert.equal(await page.getByText(/Depth 1 · 41/).count(), 0, 'no "Depth 1 · 41"');
  await (await must(b.getByRole('button', { name: rx('Filters') }), 'the banner\'s Filters')).click();
  await must(filtersSheet(page), 'the banner\'s Filters opens Depth and filters');
  await systemBack(page);
  await (await must(depthIn(controlDepth(page), 3), 'depth 3')).click();
  await eventually(async () => flat(await banner(page).innerText().catch(() => '')), (t) => t.includes('1,361'), 8000);
  assert.deepEqual((await nodeKeys(page)).sort(), KEPT_60, 'd3: the same 60 nodes');
  assert.ok(flat(await banner(page).innerText()).replace(/\s*·\s*/g, ' · ').startsWith('Showing 60 of 1,361 · most connected first'), 'd3: Showing 60 of 1,361');
  // Hiding Pages from Rozcestník at depth 2: the centre only, the all-hidden state, no banner.
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  await waitNodes(page, 60, 8000);
  await (await must(filtersButton(page), 'Filters')).click();
  await (await must(typeBox(page, 'Pages'), 'the Pages checkbox')).click();
  await systemBack(page);
  await must(main(page).getByText(/^⟦?All \d+ linked objects are hidden by the type filter\.⟧?$/), 'the all-hidden state');
  assert.equal(await banner(page).count(), 0, 'no banner in the all-hidden state');
  await page.close();

  // region cs groups 1 361
  const cs = await browser.newPage();
  await openPhoneGraph(cs, HUB.rozcestnik, { hub: true, region: 'cs', graph: { depth: 3 } });
  const t = await eventually(async () => flat(await banner(cs).innerText().catch(() => '')), (x) => /1\s361/.test(x), 8000);
  assert.ok(/Showing 60 of 1\s361/.test(t), `region cs: 1 361 (${t})`);
  await cs.close();

  // Uzel 01-a at depth 2: 21 dots, no banner; Široký at depth 1: 161, no banner; depth 2: 161 with the banner.
  const u = await browser.newPage();
  await openPhoneGraph(u, HUB.uzel(1, 'a'), { hub: true, graph: { depth: 2 } });
  await waitNodes(u, 21, 8000);
  assert.equal(await banner(u).count(), 0, 'Uzel 01-a d2: no banner');
  await u.close();
  const s = await browser.newPage();
  await openPhoneGraph(s, HUB.siroky, { hub: true });
  await waitNodes(s, 161, 10_000);
  assert.equal(await banner(s).count(), 0, 'Široký d1: 161 nodes, never cut (D-978, D-3015), no banner');
  await (await must(depthIn(controlDepth(s), 2), 'depth 2')).click();
  await eventually(async () => flat(await banner(s).innerText().catch(() => '')), (x) => x.includes('241'), 8000);
  assert.equal((await nodeKeys(s)).length, 161, 'Široký d2: the same 161');
  assert.ok(flat(await banner(s).innerText()).replace(/\s*·\s*/g, ' · ').startsWith('Showing 161 of 241 · most connected first'), 'Široký d2: Showing 161 of 241');
  await s.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-65

test('fr_grp_01_ac65_states_on_the_phone', async ({ browser }) => {
  test.setTimeout(180_000);
  let page = await browser.newPage();
  await openPhoneGraph(page, P.osamela);
  await must(main(page).getByText(/^⟦?No links yet⟧?$/), 'Osamělá: No links yet');
  await must(canvasBox(page).getByRole('group', { name: /^⟦?Local graph: Osamělá has no links/ }), 'the canvas named "Local graph: Osamělá has no links"');
  for (const d of [1, 2, 3] as const) assert.ok(await ariaDisabled(depthIn(controlDepth(page), d)), `depth ${d} is aria-disabled`);
  assert.ok(await ariaDisabled(filtersButton(page)), 'Filters is aria-disabled');
  await page.close();

  page = await browser.newPage();
  await openPhoneGraph(page, P.plan);
  await waitNodes(page, 10);
  await (await must(filtersButton(page), 'Filters')).click();
  await (await must(typesGroup(page).getByRole('button', { name: rx('None') }), 'None')).click();
  await systemBack(page);
  await must(main(page).getByText(/^⟦?All 9 linked objects are hidden by the type filter\.⟧?$/), 'All 9 linked objects are hidden');
  assert.deepEqual(await nodeKeys(page), [nfc(P.plan)], 'the centre alone');
  await (await must(main(page).getByRole('button', { name: rx('Show all types') }), 'Show all types')).click();
  await waitNodes(page, 10);
  await page.close();

  for (const [ms, shown] of [[800, true], [250, false]] as const) {
    page = await browser.newPage();
    const core = await startPhoneGraph(page, { route: `note/${P.plan}`, now: null });
    await core.graphDelay(ms);
    await sleep(800);
    await tapGraph(page);
    const t0 = Date.now();
    const seenLoading = await eventually(() => page.getByRole('status').filter({ hasText: 'Building the graph…' }).count(), (n) => n > 0, ms + 200);
    if (shown) {
      assert.ok(seenLoading > 0, `fake answer after ${ms} ms: Building the graph… is shown`);
      assert.ok(Date.now() - t0 >= 250, 'and not before 300 ms');
    } else assert.equal(seenLoading, 0, `fake answer after ${ms} ms: no loading text`);
    await page.close();
  }

  page = await browser.newPage();
  let core = await openPhoneGraph(page, P.plan);
  await waitNodes(page, 10);
  await core.renameFile(P.plan, `.trash/${P.plan}`);
  await must(main(page).getByText(/^⟦?This object was deleted⟧?$/), 'This object was deleted, within 2 s', 2000);
  await must(main(page).getByText('“Plán čtvrtletí” is in the trash, so there is no graph to show.'), 'the trash text');
  await must(main(page).getByRole('button', { name: rx('Back') }), 'the state\'s Back');
  for (const d of [1, 2, 3] as const) assert.ok(await ariaDisabled(depthIn(controlDepth(page), d)), `deleted: depth ${d} aria-disabled`);
  assert.ok(await ariaDisabled(filtersButton(page)), 'deleted: Filters aria-disabled');
  for (const z of ['Zoom in', 'Zoom out', 'Fit to screen'] as const) assert.ok(await ariaDisabled(zoomButton(page, z)), `deleted: ${z} aria-disabled`);
  await page.close();

  page = await browser.newPage();
  await openPhoneGraph(page, 'Pages/Neexistuje.md');
  await must(main(page).getByText('“Neexistuje” no longer exists, so there is no graph to show.'), 'the gone text');
  await page.close();

  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await sleep(800);
  await core.graphFail('Io');
  await tapGraph(page);
  const alert = await must(main(page).getByRole('alert'), 'an alert for an Io error');
  assert.equal(flat(await alert.innerText()), 'Couldn\'t draw the graph. Try again.', 'graph.error');
  await page.close();

  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await sleep(800);
  await core.graphNotReady(true);
  await tapGraph(page);
  await must(page.getByRole('status').filter({ hasText: 'Building the graph…' }), 'NotReady: the loading state', 3000);
  await core.graphNotReady(false);
  await core.emit('index:progress', { phase: 'done', done: 1, total: 1 });
  await waitNodes(page, 10, 5000);
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-66

test('fr_grp_01_ac66_live_updates_on_the_phone', async ({ page }) => {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await sleep(800);
  await tapGraph(page);
  await onGraph(page, core, P.plan, 'Plán čtvrtletí · 10 objects');
  await waitNodes(page, 10);
  const files = await core.files();
  await core.setFile(P.osamela, `${files[nfc(P.osamela)]}Viz [[Plán čtvrtletí]].\n`);
  const keys = await waitNodes(page, 11, 2000);
  assert.ok(keys.includes(nfc(P.osamela)), 'Osamělá is added within 2 s');
  assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 11 objects'), '11 objects');
  const tiles = await canvasBox(page).locator('[data-graph-node][data-mode="tile"]').count();
  assert.equal(tiles, 11, 'still tiles (R242)');
  // ten changes within 500 ms: at most 3 requests, and the final graph equals a fresh request
  const from = await callIndex(core);
  const plan = (await core.files())[nfc(P.plan)];
  for (let i = 0; i < 10; i++) { await core.setFile(P.plan, `${plan}\nZměna ${i}.\n`); await sleep(40); }
  await sleep(1500);
  assert.ok((await callCount(core, 'graph_neighbourhood', from)) <= 3, `at most 3 graph_neighbourhood calls (${await callCount(core, 'graph_neighbourhood', from)})`);
  assert.equal((await nodeKeys(page)).length, 11, 'the final graph equals a fresh request (11 nodes)');
  // Shrnutí selected at depth 2, moved to .trash/: removed, selection cleared, sheet closed
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  await eventually(() => nodeKeys(page), (k) => k.length > 11, 3000);
  await tapNode(page, P.shrnuti);
  assert.ok(await sheetShows(page, 'Shrnutí'), 'Shrnutí\'s sheet');
  await core.renameFile(P.shrnuti, `.trash/${P.shrnuti}`);
  assert.ok(!(await eventually(() => nodeKeys(page), (k) => !k.includes(nfc(P.shrnuti)), 2000)).includes(nfc(P.shrnuti)), 'Shrnutí is removed within 2 s');
  assert.deepEqual((await selection(page)).selected, [], 'the selection is cleared');
  assert.equal(await previewSheet(page).count(), 0, 'the sheet is closed');
  // another program renames Plán (same id): the route is replaced, Back still leads to the note
  await core.renameFile(P.plan, 'Pages/Plán Q4.md');
  const moved = (await core.files())['Pages/Plán Q4.md'];
  await core.setFile('Pages/Plán Q4.md', moved.replace('title: Plán čtvrtletí', 'title: Plán Q4'));
  assert.ok(await routeIs(page, core, graphRoute('Pages/Plán Q4.md'), 2000), 'the route becomes graph/Pages/Plán Q4.md within 2 s');
  assert.ok((await eventually(() => subtitleText(page), (t) => t.startsWith('Plán Q4 · '), 2000)).startsWith('Plán Q4 · '), 'the subtitle shows Plán Q4');
  await systemBack(page);
  // D-2938 BP-27: wait for the `note/` route after Back instead of reading it once.
  const backTo = await eventually(() => routeNow(page, core), (r) => r.startsWith('note/'), 3000);
  assert.ok(backTo.startsWith('note/'), `Back still leads to the note (the entry was replaced; now ${backTo})`);
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-20 (L5p)

test('fr_nav_03_ac20_back_through_the_graph', async ({ page }) => {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(page.getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  const before = await fileStateOf(core);
  await tapGraph(page);
  await waitNodes(page, 10);
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet\'s sheet');
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'Rozpočet\'s graph');
  await waitNodes(page, 7);
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'Depth and filters');
  assert.equal(await systemBack(page), 'handled', 'Back 1');
  assert.equal(await filtersSheet(page).count(), 0, '1. closes Depth and filters');
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet), 300), 'the route stays');
  await tapNode(page, P.jana);
  assert.ok(await sheetShows(page, 'Jana Nováková'), 'a tap on Jana shows her sheet');
  await systemBack(page);
  assert.equal(await previewSheet(page).count(), 0, 'one Back closes the sheet');
  assert.deepEqual((await selection(page)).selected, [], 'and clears the selection');
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet), 300), 'without leaving the route');
  await systemBack(page);
  assert.ok(await routeIs(page, core, graphRoute(P.plan)), '2. returns to Plán\'s graph');
  assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
  await (await must(backButton(page), 'the app bar\'s Back')).click();
  assert.ok(await routeIs(page, core, `note/${P.plan}`), '3. the app bar\'s Back returns to Plán\'s note');
  assert.equal(await page.locator('[role="tab"][data-note-tab="graph"][aria-selected="true"]').count(), 1, '3. on its Graph tab (AND-6)');
  // a horizontal drag over the canvas pans and never navigates
  await tapGraph(page);
  await waitNodes(page, 10);
  const p = await emptyPoint(page);
  assert.ok(p, 'an empty spot');
  await drag(page, { x: 5, y: p!.y }, 250, 0);
  assert.ok(await routeIs(page, core, graphRoute(P.plan), 500), 'a horizontal drag never navigates (RA12)');
  await assertZeroWrites(core, before, 'Back through the graph');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-67

// Slice AND-6 (D-3041): no phone.graph and no empty page (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
const GRAPH_COMMANDS = ['phone.graph.filters', 'phone.graph.zoomIn', 'phone.graph.zoomOut', 'phone.graph.fit', 'phone.graph.types.all', 'phone.graph.types.none', 'phone.graph.type', 'phone.graph.sizeByLinks', 'phone.graph.showAllTypes', 'phone.graph.open', 'graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter']; // GP (D-2913): no preset ids
const HIDDEN = ['graph.open', 'panel.graph'];

test('fr_ux_03_ac67_graph_controls_are_commands', async ({ page }) => {
  const core = await openPhoneGraph(page, P.plan, { presets: 'valid' });
  await waitNodes(page, 10);
  const registered = async () => new Set(await page.evaluate(() => ((window as any).__TEGG_TEST__?.commands?.() ?? []) as string[]));
  const check = async (how: string, scope?: ReturnType<Page['locator']>) => {
    const reg = await registered();
    assert.ok(reg.size > 0, `${how}: __TEGG_TEST__.commands() lists the registry`);
    const ctl = (await controls(page, scope)).filter((c) => !c.inert && !c.text && ['button', 'link', 'tab', 'menuitem', 'menuitemradio', 'checkbox', 'radio', 'switch'].includes(c.role))
      .filter((c) => !/data-graph-node/.test(c.html));
    const missing = ctl.filter((c) => !c.command || (!reg.has(c.command) && !reg.has(c.command.split(':')[0]))).map((c) => `${c.role} "${c.name.slice(0, 30)}" → ${c.command ?? '(none)'}`);
    assert.deepEqual(missing, [], `${how}: every control carries a registered command`);
    for (const h of HIDDEN) assert.ok(!reg.has(h), `${how}: ${h} is not offered on the phone`);
    return reg;
  };
  const reg = await check('graph/Plán');
  for (const c of GRAPH_COMMANDS) assert.ok(reg.has(c) || [...reg].some((r) => r.startsWith(`${c}:`)), `graph/Plán registers ${c}`);
  assert.ok(!reg.has('phone.graph'), 'phone.graph is not registered (AND-6)');
  for (const d of [1, 2, 3] as const) assert.equal(await depthIn(controlDepth(page), d).getAttribute('data-command'), `graph.depth${d}`, `depth ${d} carries graph.depth${d}`);
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'Depth and filters');
  await check('the Depth and filters sheet', filtersSheet(page));
  // Slice GP (FR-UX-03 AC-67 changed; D-2913; AC-Test-Change approved by the owner): no preset button, so no preset command.
  assert.equal(await page.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, 'no preset button');
  assert.deepEqual([...(await registered())].filter((c) => /preset/i.test(c)), [], 'no preset command is registered');
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await must(previewSheet(page), 'the preview sheet');
  await check('the preview sheet', previewSheet(page));
  assert.equal(await sheetButton(page, 'Center graph here').getAttribute('data-command'), 'graph.recenter', 'Center graph here carries graph.recenter');
  // running commands by id has the tap's effect
  assert.equal(await runById(page, 'graph.depth2'), 'ok', 'run graph.depth2');
  await waitNodes(page, 19);
  void core;
  const note = await page.context().newPage();
  const c2 = await startPhoneGraph(note, { route: `note/${P.plan}` });
  await sleep(800);
  assert.equal(await runById(note, 'phone.graph.fullScreen'), 'ok', 'run phone.graph.fullScreen');
  assert.ok(await routeIs(note, c2, graphRoute(P.plan)), 'phone.graph.fullScreen on Plán\'s note opens its graph');
  await note.close();
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-17 (L5p, L5)

test('ar_03_ac17_graph_commands_on_android', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await browser.newPage();
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, presets: 'valid' });
  await sleep(800);
  await tapGraph(page);
  await waitNodes(page, 10);
  // Slice GP (AR-03 AC-17 changed to AC-18; D-2913; AC-Test-Change approved by the owner): no preset to choose.
  await (await must(filtersButton(page), 'Filters')).click();
  assert.equal(await page.getByRole('button', { name: /^⟦?Preset: / }).count(), 0, 'no preset button in the sheet');
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  await waitNodes(page, 7).catch(() => undefined);
  const cmds = (await core.calls()).map((c) => c.cmd);
  assert.ok(cmds.includes('graph_neighbourhood'), 'graph_neighbourhood is invoked on Android');
  assert.deepEqual(cmds.filter((c) => c === 'graph_presets_get' || c === 'graph_presets_apply' || c === 'graph_among'), [], 'graph_presets_get, graph_presets_apply and graph_among are never invoked');
  // AR-03 AC-13's DOM walk on RA28's surfaces: no control offers an excluded or desktop-only action
  const bad = (await controls(page)).filter((c) => c.command && (HIDDEN.includes(c.command) || /^graph\.(showAll|lowerDepth|filterTypes)/.test(c.command))).map((c) => c.command);
  assert.deepEqual(bad, [], 'no control on the graph page offers a desktop-only graph command');
  await page.close();
  // 'macos': the desktop graph is unchanged, no phone layout, no phone.graph* text
  const { page: desk, context } = await desktopPage(browser);
  try {
    await startDesktop(desk, { vault: phoneGraphVault(), vaultPath: GRAPH_VAULT_PATH, route: graphRoute(P.plan), now: GRAPH_NOW, region: 'en-US' });
    await must(desk.getByRole('heading', { level: 1 }).filter({ hasText: /Local graph of/ }), 'the desktop graph heading', 8000);
    assert.equal(await desk.locator('[data-layout="phone"]').count(), 0, 'no [data-layout="phone"] on macos');
    assert.equal(await desk.getByText(EMPTY_TEXT).count(), 0, 'no phone.graph.empty text');
    assert.equal(await desk.locator('[data-graph-subtitle], [data-graph-banner]').count(), 0, 'no phone graph parts on macos');
  } finally {
    await context.close();
  }
});
