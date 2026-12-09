// Slice AND-5a, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-graph.md
// - FR-UX-04 AC-12 (the five-item bottom bar), AC-13 (the graph page's frame);
// - FR-GRP-01 AC-57 (`Graph` opens the shown object's graph), AC-58 (elsewhere, the last note's), AC-59 (the empty page),
//   AC-60 (`Graph` on the graph does nothing), AC-61 (depth per vault), AC-62 (the 60 cap and its banner), AC-65 (states),
//   AC-66 (live updates);
// - FR-NAV-03 AC-20 (L5p: RA29's Back order through `__TEGG_TEST__.systemBack()`);
// - FR-UX-03 AC-67 (every graph control a command), AR-03 AC-17 (the `'android'` tour and the `'macos'` part).
// Contract docs/contracts/android-graph.md §2.4 (the calls), §3 (routes), §4.5 (the last note), §7 (the bar), §8 (the
// page), §11 (commands), §14.1 (hooks), §15.2 (the harness). Fixtures: tests/fixtures/vaults/graph/ + new-empty/.tegg/,
// its runtime hub, tests/fixtures/vaults/shell/ as the second vault, graph.md's clock (2026-10-28 10:00, Prague, en-US).
// Red-test readings (reported as RT points): the route shown is read from `route-ready:<route>` marks (AND-2 §12.3's
// repeating marks) when no `__TEGG_TEST__.route()` hook exists; "zoomed to 200 %" (AC-60) is three `Zoom in` taps from
// the first paint (≈ 195 % of it); "a new vault" (AC-59) is a second vault holding only `new-empty/.tegg/`, switched to
// through the drawer; the cold starts of AC-58 and AC-61 are LA's (app/e2e-android/android_graph.ac.test.ts).
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, assertZeroWrites, backButton, bottomBar, desktopPage, fileStateOf, firstVisibleBlock, keyboard, LANDSCAPE, FRAME, SMALL, runById,
  sidewaysOverflow, startDesktop, systemBack, mainName, controls, type PhoneHandle,
} from './phone-helpers';
import {
  absentParts, ariaDisabled, banner, callCount, callIndex, camera, canvasBox, controlDepth, controlRow, depthIn, drag, emptyPage, EMPTY_TEXT,
  emptyPoint, eventually, filtersButton, filtersSheet, firstCamera, flat, GRAPH_VAULT_PATH, graphBarButton, graphReqs, graphRoute, graphSvg, HUB, main,
  markRect, must, nfc, nodeKeys, openPhoneGraph, P, pressedDepth, previewSheet, routeIs, routeNow, rx, sameCamera, seen, selection, sheetButton,
  sheetDepth, sheetShows, sleep, startPhoneGraph, storedFull, subtitle, subtitleIs, subtitleText, switchVault, tapGraph, tapNode, typeBox,
  typesGroup, underInsets, uiStateWrites, waitNodes, zoomButton, zoomGroup, edgeCount, SHELL_VAULT_PATH, ZONE, GRAPH_NOW, phoneGraphVault,
} from './phone-graph-helpers';

test.use({ timezoneId: ZONE, locale: 'en-US' });

const ROZ_ID = '01JBGR0000000000000000R002';
const ZAPIS_ID = '01JBGR0000000000000000R003';
const lastRoz = { [GRAPH_VAULT_PATH]: { path: P.rozpocet, id: ROZ_ID } };

/** Waits for the phone's graph route with `title`'s subtitle and `n` objects. */
async function onGraph(page: Page, core: PhoneHandle, path: string, sub: string, ms = 5000) {
  assert.ok(await routeIs(page, core, graphRoute(path), ms), `the route is ${graphRoute(path)} (now ${await routeNow(page, core)})`);
  assert.ok(await subtitleIs(page, sub, ms), `the subtitle reads "${sub}" (now "${await subtitleText(page)}")`);
}
async function onEmpty(page: Page, what: string, ms = 3000) {
  await must(emptyPage(page), `${what}: the empty page's text "${EMPTY_TEXT}" (RA28)`, ms);
  assert.equal(flat(await appBar(page).getByRole('heading', { level: 1 }).first().innerText()), 'Graph', `${what}: the h1 Graph`);
  await must(main(page).getByRole('button', { name: rx('Search') }), `${what}: the empty page's Search button`);
  assert.equal(await graphBarButton(page).getAttribute('aria-current'), 'page', `${what}: Graph is current`);
  assert.equal(await canvasBox(page).count(), 0, `${what}: no canvas`);
  assert.equal(await controlRow(page).count(), 0, `${what}: no control row`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-12

test('fr_ux_04_ac12_five_item_bottom_bar', async ({ browser }) => {
  test.setTimeout(300_000);
  const routes: [string, 'Graph' | 'Search' | 'Today' | null][] = [
    ['inbox', null], ['search', 'Search'], ['today', 'Today'], ['daily/2026-10-07', null], [`note/${P.plan}`, null], [`note/${P.graf}`, null],
    ['tag/účty', null], ['type/page', null], ['queries', null], ['settings', null], [graphRoute(P.plan), 'Graph'],
  ];
  for (const [route, current] of routes) {
    const page = await browser.newPage();
    try {
      await startPhoneGraph(page, { route });
      for (const size of [FRAME, SMALL, LANDSCAPE]) {
        await page.setViewportSize(size);
        await sleep(150);
        const how = `${route} at ${size.width} × ${size.height}`;
        const items = await bottomBar(page).getByRole('button').evaluateAll((bs) => bs.map((b) => ({
          name: (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText).replace(/\s+/g, ' ').trim(), icon: !!b.querySelector('svg'),
          label: ((b.querySelector('.phone-tab-label') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').trim(),
          cmd: b.getAttribute('data-command'), disabled: b.getAttribute('aria-disabled'), current: b.getAttribute('aria-current'),
        })));
        assert.deepEqual(items.map((i) => i.name), ['Menu', 'Search', 'New', 'Graph', 'Today'], `${how}: five buttons Menu, Search, New, Graph, Today`);
        assert.ok(items.every((i) => i.icon && i.label === i.name), `${how}: each an icon with a visible label: ${JSON.stringify(items)}`);
        const g = items[3];
        assert.equal(g.cmd, 'phone.graph', `${how}: Graph carries data-command="phone.graph"`);
        assert.notEqual(g.disabled, 'true', `${how}: Graph is never aria-disabled`);
        const cur = items.filter((i) => i.current === 'page').map((i) => i.name);
        assert.deepEqual(cur, current ? [current] : [], `${how}: aria-current="page" on ${current ?? 'no item'}`);
        const hits = await bottomBar(page).getByRole('button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.height]; }));
        assert.ok(hits.every(([w, h]) => w >= 48 - 0.5 && h >= 48 - 0.5), `${how}: each item's hit area is at least 48 × 48 (${JSON.stringify(hits)})`);
        if (size === SMALL) {
          const labels = await bottomBar(page).locator('.phone-tab-label').evaluateAll((ls) => ls.map((l) => {
            const e = l as HTMLElement;
            const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.2;
            return { whole: e.scrollWidth <= e.clientWidth, lines: Math.round(e.getBoundingClientRect().height / lh) };
          }));
          assert.ok(labels.length === 5 && labels.every((l) => l.whole && l.lines <= 2), `${how}: each label whole in at most two lines: ${JSON.stringify(labels)}`);
        }
      }
      if (route === 'search') {
        await page.setViewportSize(FRAME);
        await keyboard(page, true);
        assert.equal(await eventually(() => bottomBar(page).isVisible(), (v) => !v, 2000), false, 'the bar is hidden while the on-screen keyboard is shown');
        await keyboard(page, false);
      }
    } finally {
      await page.close();
    }
  }
  // the empty page: Graph current
  const page = await browser.newPage();
  await startPhoneGraph(page, { route: 'inbox' });
  await tapGraph(page);
  await onEmpty(page, 'Graph with no note');
  const items = await bottomBar(page).getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-current')));
  assert.deepEqual(items, [null, null, null, 'page', null], 'on the empty page only Graph is current');
  await page.close();
});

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
      await must(appBar(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 8000);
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

test('fr_grp_01_ac57_graph_opens_the_shown_objects_graph', async ({ browser }) => {
  test.setTimeout(120_000);
  let page = await browser.newPage();
  let core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(appBar(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  await page.evaluate(() => { const m = [...document.querySelectorAll('main')].find((e) => e.getClientRects().length > 0) as HTMLElement; m.scrollTop = 120; });
  await sleep(200);
  const block = await firstVisibleBlock(page);
  const before = await fileStateOf(core);
  const from = await callIndex(core);
  await tapGraph(page);
  await onGraph(page, core, P.plan, 'Plán čtvrtletí · 10 objects');
  await waitNodes(page, 10);
  assert.deepEqual(await graphReqs(core, from), [{ centre: nfc(P.plan), depth: 1, hiddenTypes: [], cap: 60, showAll: false }], 'exactly one request, cap 60, no hiddenKinds key');
  assert.equal(await callCount(core, 'nav_opened', from), 0, 'opening the graph calls nav_opened zero times (D-138)');
  await must(backButton(page), 'Back after Graph (a new history entry)');
  assert.equal(await systemBack(page), 'handled', 'Back is handled');
  assert.ok(await routeIs(page, core, `note/${P.plan}`), 'Back returns to Plán\'s note');
  const again = await eventually(() => firstVisibleBlock(page), (b) => b === block, 3000);
  assert.equal(again, block, 'with the same first visible block');
  await assertZeroWrites(core, before, 'Graph and Back');
  await page.close();
  for (const [route, path, sub] of [
    ['daily/2026-10-07', P.den, '2026-10-07 · 3 objects'], ['tag/účty', P.fUcty, '#Účty · 4 objects'], [`note/${P.graf}`, P.graf, 'Graf výdajů · 2 objects'],
    [`note/${P.smlouva}`, P.smlouva, 'Smlouva · 2 objects'],
  ] as const) {
    page = await browser.newPage();
    core = await startPhoneGraph(page, { route });
    await sleep(800);
    await tapGraph(page);
    assert.ok(await routeIs(page, core, graphRoute(path), 5000), `Graph on ${route} opens ${graphRoute(path)} (now ${await routeNow(page, core)})`);
    assert.equal((await graphReqs(core)).map((r) => nfc(String(r.centre))).pop(), nfc(path), `${route}: the request's centre`);
    assert.ok((await subtitleText(page)).startsWith(sub.split(' · ')[0]), `${route}: the subtitle names the centre (${await subtitleText(page)})`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-58

test('fr_grp_01_ac58_graph_elsewhere_opens_the_last_note', async ({ browser }) => {
  test.setTimeout(300_000);
  // Opening Rozpočet's note makes it the last note (stored with its id, §2.2).
  let page = await browser.newPage();
  let core = await startPhoneGraph(page, { route: `note/${P.rozpocet}` });
  await must(appBar(page).getByRole('heading', { level: 1, name: 'Rozpočet 2027' }), 'Rozpočet\'s note', 5000);
  const stored = await eventually(() => core.lastNote(), (l) => l?.path === nfc(P.rozpocet), 3000);
  assert.deepEqual(stored, { path: nfc(P.rozpocet), id: ROZ_ID }, 'android_last_note_set stored Rozpočet with its id');
  assert.equal(await runById(page, 'goto.search'), 'ok', 'goto.search');
  await sleep(500);
  await tapGraph(page);
  await onGraph(page, core, P.rozpocet, 'Rozpočet 2027 · 7 objects');
  // Center graph here on Zápis, Back to search, Graph: still Rozpočet's.
  await waitNodes(page, 7);
  await tapNode(page, P.zapis);
  assert.ok(await sheetShows(page, 'Zápis z porady'), 'the sheet shows Zápis');
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  assert.ok(await routeIs(page, core, graphRoute(P.zapis)), 'Center graph here pushes Zápis\'s graph');
  await systemBack(page);
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'Back to Rozpočet\'s graph');
  await systemBack(page);
  assert.ok(await routeIs(page, core, 'search'), 'Back to search');
  await tapGraph(page);
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'centring is not an open: Graph still opens Rozpočet\'s graph');
  // Open on Zápis makes it the last note.
  await waitNodes(page, 7);
  await tapNode(page, P.zapis);
  assert.ok(await sheetShows(page, 'Zápis z porady'), 'the sheet shows Zápis');
  await (await must(sheetButton(page, 'Open'), 'Open')).click();
  assert.ok(await routeIs(page, core, `note/${P.zapis}`), 'Open opens Zápis\'s note');
  assert.deepEqual(await eventually(() => core.lastNote(), (l) => l?.path === nfc(P.zapis), 3000), { path: nfc(P.zapis), id: ZAPIS_ID }, 'Zápis is the last note');
  assert.equal(await runById(page, 'goto.inbox'), 'ok', 'goto.inbox');
  await sleep(400);
  await tapGraph(page);
  assert.ok(await routeIs(page, core, graphRoute(P.zapis)), 'Graph on inbox opens Zápis\'s graph');
  await page.close();

  // From each route without an object, with Rozpočet stored as the last note.
  for (const route of ['type/page', 'queries', 'search', 'inbox', 'daily/2026-10-30', 'tag/nápad', 'settings', 'new/page']) {
    page = await browser.newPage();
    core = await startPhoneGraph(page, { route, lastNotes: lastRoz });
    await sleep(800);
    const from = await callIndex(core);
    await tapGraph(page);
    assert.ok(await routeIs(page, core, graphRoute(P.rozpocet), 5000), `Graph on ${route} opens Rozpočet's graph (now ${await routeNow(page, core)})`);
    assert.ok((await callCount(core, 'android_last_note_get', from)) >= 1, `${route}: the last note is asked for (android_last_note_get)`);
    await page.close();
  }

  // A template shown read-only is not a note for Graph and never becomes the last note.
  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: `note/${P.sablona}`, lastNotes: lastRoz });
  await sleep(1000);
  await tapGraph(page);
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet), 5000), 'Graph on the template opens the last note\'s graph');
  assert.deepEqual(await core.lastNote(), { path: nfc(P.rozpocet), id: ROZ_ID }, 'the template never becomes the last note');
  await page.close();

  // The second vault has its own last note.
  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: 'inbox', lastNotes: lastRoz, second: true });
  await switchVault(page, 'Graf', 'Trezor');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n > 0, 3000);
  await sleep(800);
  assert.equal(await runById(page, 'goto.inbox'), 'ok', 'goto.inbox in Trezor');
  await sleep(400);
  await tapGraph(page);
  await onEmpty(page, 'Trezor without a note');
  assert.equal(await core.lastNote(SHELL_VAULT_PATH), null, 'Trezor has no last note');
  assert.deepEqual(await core.lastNote(GRAPH_VAULT_PATH), { path: nfc(P.rozpocet), id: ROZ_ID }, 'Graf keeps its own');
  await page.close();

  // Another program renames the last note's file (same id): Graph follows the id.
  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: 'inbox', lastNotes: lastRoz });
  const renamed = 'Projekty/Rozpočet 2028.md';
  await core.renameFile(P.rozpocet, renamed);
  await sleep(600);
  await tapGraph(page);
  assert.ok(await routeIs(page, core, graphRoute(renamed), 5000), `Graph opens the renamed path (now ${await routeNow(page, core)})`);
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-59

test('fr_grp_01_ac59_no_note_shows_the_empty_page', async ({ browser }) => {
  test.setTimeout(180_000);
  // a fresh install on inbox, no note ever opened
  let page = await browser.newPage();
  let core = await startPhoneGraph(page, { route: 'inbox' });
  await must(page.getByRole('main', { name: rx('Inbox') }), 'inbox', 5000);
  const before = await fileStateOf(core);
  const from = await callIndex(core);
  await tapGraph(page);
  await onEmpty(page, 'a fresh install');
  assert.equal(await callCount(core, 'graph_neighbourhood', from), 0, 'no graph_neighbourhood call');
  assert.ok(await routeIs(page, core, 'graph'), 'the route graph (D-3016)');
  await (await must(main(page).getByRole('button', { name: rx('Search') }), 'the empty page\'s Search')).click();
  assert.ok(await routeIs(page, core, 'search'), 'Search opens search');
  await systemBack(page);
  assert.ok(await routeIs(page, core, 'graph'), 'search was a new entry: Back returns to the empty page');
  await systemBack(page);
  assert.equal(await eventually(() => mainName(page), (n) => n === 'Inbox', 3000), 'Inbox', 'Back from the empty page returns to inbox');
  await assertZeroWrites(core, before, 'the empty page');
  const files = Object.keys(await core.files());
  assert.ok(!files.some((f) => f.startsWith('Daily/2026-10-28') || f === 'Tags/nápad.md'), 'no note, Daily Note or folder is created');
  await page.close();

  // a new vault
  page = await browser.newPage();
  core = await startPhoneGraph(page, { route: 'inbox', lastNotes: lastRoz, fresh: true });
  await switchVault(page, 'Graf', 'Nový');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n > 0, 3000);
  await sleep(800);
  await tapGraph(page);
  await onEmpty(page, 'a new vault');
  await page.close();

  // the last note moved to .trash/ by another program, and deleted
  for (const how of ['trashed', 'deleted'] as const) {
    page = await browser.newPage();
    core = await startPhoneGraph(page, { route: 'inbox', lastNotes: lastRoz });
    if (how === 'trashed') await core.renameFile(P.rozpocet, `.trash/${P.rozpocet}`);
    else await core.setFile(P.rozpocet, null);
    await sleep(600);
    const f = await callIndex(core);
    await tapGraph(page);
    await onEmpty(page, `the last note ${how}`);
    assert.equal(await callCount(core, 'graph_neighbourhood', f), 0, `${how}: no graph_neighbourhood call`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-60

test('fr_grp_01_ac60_graph_on_the_graph_does_nothing', async ({ page }) => {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(appBar(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  await tapGraph(page);
  await onGraph(page, core, P.plan, 'Plán čtvrtletí · 10 objects');
  await (await must(depthIn(controlDepth(page), 2), 'depth 2')).click();
  await waitNodes(page, 19);
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet selected, its sheet shown');
  for (let i = 0; i < 3; i++) { await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click(); await sleep(80); }
  const p = await emptyPoint(page);
  assert.ok(p, 'an empty spot of the canvas');
  await drag(page, p!, 60, 40);
  const cam = await camera(page);
  assert.ok(cam, 'graphCamera()');
  const sel = await selection(page);
  const from = await callIndex(core);
  await tapGraph(page);
  await sleep(500);
  assert.ok(await routeIs(page, core, graphRoute(P.plan), 500), 'the route stays');
  assert.equal(await callCount(core, 'graph_neighbourhood', from), 0, 'no graph_neighbourhood');
  assert.ok(sameCamera(await camera(page), cam, 1e-6, 0.5), `the zoom and the pan stay (${JSON.stringify(await camera(page))} vs ${JSON.stringify(cam)})`);
  assert.deepEqual(await selection(page), sel, 'the selection stays');
  assert.ok(await sheetShows(page, 'Rozpočet 2027', 500), 'the sheet stays');
  await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
  await sleep(300);
  assert.ok(sameCamera(await camera(page), await firstCamera(page)), 'Fit to screen returns the camera to the first paint\'s (D-3027)');
  await systemBack(page); // closes the sheet
  await systemBack(page);
  assert.ok(await routeIs(page, core, `note/${P.plan}`), 'Graph added no history entry: Back still leads to the note');
  // the same on the empty page
  await runById(page, 'goto.inbox');
  await sleep(300);
  const p2 = await startEmptyFromInbox(page, core);
  await tapGraph(page);
  await sleep(300);
  assert.equal(await callCount(core, 'graph_neighbourhood', p2), 0, 'Graph on the empty page sends nothing');
  await systemBack(page);
  assert.equal(await eventually(() => mainName(page), (n) => n === 'Inbox', 3000), 'Inbox', 'Graph on the empty page added no entry');
});
/** On a page with no last note: Graph on inbox → the empty page; returns the call index before. */
async function startEmptyFromInbox(page: Page, core: PhoneHandle): Promise<number> {
  await page.evaluate(() => { (window as any).__teggLastNotes = {}; });
  const from = await callIndex(core);
  await tapGraph(page);
  await onEmpty(page, 'Graph with no last note');
  return from;
}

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
  // the next graph opened starts at depth 2
  await runById(page, 'goto.search');
  await sleep(300);
  assert.equal(await runById(page, 'goto.inbox'), 'ok', 'goto.inbox');
  await page.evaluate((p) => { (window as any).__teggLastNotes = { [p.v]: { path: p.p, id: p.id } }; }, { v: nfc(GRAPH_VAULT_PATH), p: nfc(P.rozpocet), id: ROZ_ID });
  const f2 = await callIndex(core);
  await tapGraph(page);
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'Rozpočet\'s graph');
  assert.equal((await graphReqs(core, f2))[0]?.depth, 2, 'Rozpočet\'s graph starts at depth 2');
  // the shell vault starts at depth 1
  await switchVault(page, 'Graf', 'Trezor');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n > 0, 3000);
  await sleep(600);
  await page.evaluate((p) => { (window as any).__teggLastNotes[p.v] = { path: 'Pages/Úvodní stránka.md', id: null }; }, { v: nfc(SHELL_VAULT_PATH) });
  const f3 = await callIndex(core);
  await tapGraph(page);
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
  assert.ok((await routeNow(page, core)).startsWith('note/'), 'Back still leads to the note (the entry was replaced)');
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-20 (L5p)

test('fr_nav_03_ac20_back_through_the_graph', async ({ page }) => {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}` });
  await must(appBar(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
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

const GRAPH_COMMANDS = ['phone.graph', 'phone.graph.filters', 'phone.graph.zoomIn', 'phone.graph.zoomOut', 'phone.graph.fit', 'phone.graph.types.all', 'phone.graph.types.none', 'phone.graph.type', 'phone.graph.sizeByLinks', 'phone.graph.showAllTypes', 'phone.graph.open', 'phone.graph.preset', 'graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter', 'graph.preset.apply'];
const HIDDEN = ['graph.open', 'graph.preset.save', 'graph.preset.update', 'graph.preset.revert', 'graph.preset.rename', 'graph.preset.delete', 'panel.graph'];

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
  assert.equal(await graphBarButton(page).getAttribute('data-command'), 'phone.graph', 'Graph carries phone.graph');
  for (const d of [1, 2, 3] as const) assert.equal(await depthIn(controlDepth(page), d).getAttribute('data-command'), `graph.depth${d}`, `depth ${d} carries graph.depth${d}`);
  await (await must(filtersButton(page), 'Filters')).click();
  await must(filtersSheet(page), 'Depth and filters');
  await check('the Depth and filters sheet', filtersSheet(page));
  assert.equal(await (await must(page.getByRole('button', { name: /^⟦?Preset: / }), 'the preset button')).getAttribute('data-command'), 'graph.preset.apply', 'the preset button carries graph.preset.apply');
  await page.getByRole('button', { name: /^⟦?Preset: / }).click();
  await must(page.getByRole('menu', { name: rx('Presets') }), 'the Presets menu');
  await check('the preset menu', page.getByRole('menu', { name: rx('Presets') }));
  await systemBack(page);
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await must(previewSheet(page), 'the preview sheet');
  await check('the preview sheet', previewSheet(page));
  assert.equal(await sheetButton(page, 'Center graph here').getAttribute('data-command'), 'graph.recenter', 'Center graph here carries graph.recenter');
  // running commands by id has the tap's effect
  assert.equal(await runById(page, 'graph.depth2'), 'ok', 'run graph.depth2');
  await waitNodes(page, 19);
  assert.equal(await runById(page, 'goto.inbox'), 'ok', 'goto.inbox');
  await sleep(300);
  await startEmptyFromInbox(page, core);
  await check('the empty page');
  assert.equal(await main(page).getByRole('button', { name: rx('Search') }).getAttribute('data-command'), 'goto.search', 'the empty page\'s Search carries goto.search');
  const note = await page.context().newPage();
  const c2 = await startPhoneGraph(note, { route: `note/${P.plan}` });
  await sleep(800);
  assert.equal(await runById(note, 'phone.graph'), 'ok', 'run phone.graph');
  assert.ok(await routeIs(note, c2, graphRoute(P.plan)), 'phone.graph on Plán\'s note opens its graph');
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
  await (await must(filtersButton(page), 'Filters')).click();
  await page.getByRole('button', { name: /^⟦?Preset: / }).click();
  await must(page.getByRole('menu', { name: rx('Presets') }), 'the Presets menu');
  await (await must(page.getByRole('menu', { name: rx('Presets') }).getByRole('menuitemradio', { name: /^⟦?Bez štítků/ }), 'Bez štítků')).click();
  await systemBack(page);
  await tapNode(page, P.rozpocet);
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  await waitNodes(page, 7).catch(() => undefined);
  const cmds = (await core.calls()).map((c) => c.cmd);
  assert.ok(cmds.includes('graph_neighbourhood') && cmds.includes('graph_presets_get'), 'graph_neighbourhood and graph_presets_get are invoked on Android');
  assert.deepEqual(cmds.filter((c) => c === 'graph_presets_apply' || c === 'graph_among'), [], 'graph_presets_apply and graph_among are never invoked');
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
