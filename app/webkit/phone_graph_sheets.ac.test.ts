// Slice AND-5a, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-graph.md
// - FR-GRP-06 AC-14 (what the preview sheet shows), AC-15 (`Open` and `Center graph here`), AC-16 (the sheet follows
//   the files);
// - FR-GRP-02 AC-42 (the `Depth and filters` sheet), AC-43 (presets: choose only; T1);
// - FR-GRP-07 AC-7 (size by links on the phone).
// Contract docs/contracts/android-graph.md §9 (the preview sheet: `aside[aria-label="Preview"][data-graph-sheet]`, its
// `h2`, `p[data-sheet-line="1"]`, `p[data-sheet-line="2"]`, `article[data-sheet-body]`, the footer's two buttons), §10
// (the filters sheet, `PresetControl` read-only), §6.1 (`ui-state.json`), §15.2.
// Red-test readings (reported as RT points): "zoomed to 200 %" (AC-15) is three `Zoom in` taps from the first paint; the
// sheet body's scroll by a drag (AC-14) is asserted on Chromium, whose CDP touch scrolls natively (AND-2's reading,
// D-2452), and on both engines the canvas's camera must not move; "the menu updates within 2 s" (AC-43) is observed as
// a new `graph_presets_get` and the changed preset's effect when it is chosen afterwards.
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { appBar, assertZeroWrites, fileStateOf, isChromium, systemBack, touchDrag, type PhoneHandle } from './phone-helpers';
import { markBoxes, presetsText } from './graph-helpers';
import {
  callCount, callIndex, camera, canvasBox, edgeCount, eventually, filtersButton, filtersSheet, firstCamera, flat, GRAPH_VAULT_PATH, graphRoute, must,
  nfc, nodeKeys, openPhoneGraph, P, HUB, presetButton, presetMenu, pressedDepth, previewSheet, routeIs, rx, sameCamera, selection, sheetButton,
  sheetDepth, sheetShows, sizeBox, sleep, startPhoneGraph, subtitleIs, subtitleText, tapGraph, tapNode, typeBox, typesGroup, uiStateWrites, waitNodes,
  zoomButton, DLOUHY, ariaDisabled, seen,
} from './phone-graph-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

const line = (page: Page, n: 1 | 2) => previewSheet(page).locator(`[data-sheet-line="${n}"]`);
const body = (page: Page) => previewSheet(page).locator('[data-sheet-body]');
const lineText = async (page: Page, n: 1 | 2) => ((await line(page, n).count()) ? flat(await line(page, n).first().innerText()).replace(/\s*·\s*/g, ' · ') : null);
async function graphFromNote(page: Page, o: Parameters<typeof startPhoneGraph>[1] = {}): Promise<PhoneHandle> {
  const core = await startPhoneGraph(page, { route: `note/${P.plan}`, ...o });
  await must(appBar(page).getByRole('heading', { level: 1, name: 'Plán čtvrtletí' }), 'Plán\'s note', 5000);
  await tapGraph(page);
  await eventually(() => nodeKeys(page), (k) => k.length > 0, 5000);
  return core;
}

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-14

test('fr_grp_06_ac14_what_the_sheet_shows', async ({ page }) => {
  const core = await openPhoneGraph(page, P.plan, { long: true });
  await waitNodes(page, 11);
  const before = await fileStateOf(core);
  const from = await callIndex(core);
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet\'s sheet: the title as its h2');
  assert.equal(await previewSheet(page).locator('header [data-icon]').first().getAttribute('data-icon'), 'folder', 'the folder type icon');
  assert.equal(await lineText(page, 1), 'Projekt · 6 connections', 'line 1');
  assert.equal(await lineText(page, 2), 'Links to Plán čtvrtletí by relation Podklady · Linked from Plán čtvrtletí', 'line 2 (D-982)');
  await must(body(page).getByText('Rozpočet na příští rok.'), 'the body drawn by the read view');
  const btns = await previewSheet(page).locator('footer button').evaluateAll((bs) => bs.map((b) => (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText).trim()));
  assert.deepEqual(btns, ['Center graph here', 'Open'], 'then Center graph here and Open');
  assert.ok((await callCount(core, 'embed_load', from)) >= 1, 'the content comes from embed_load');
  assert.equal(await callCount(core, 'note_read', from), 0, 'no note_read');
  assert.equal(await callCount(core, 'nav_opened', from), 0, 'no nav_opened');
  await tapNode(page, P.plan);
  assert.ok(await sheetShows(page, 'Plán čtvrtletí'), 'Plán\'s sheet');
  assert.equal(await line(page, 2).count(), 0, 'the centre: no second line');
  assert.ok(await ariaDisabled(sheetButton(page, 'Center graph here')), 'the centre: Center graph here aria-disabled');
  // D-3036 BP-4 (AC-Test-Change, approved by the owner): close the sheet and Fit, so Den isn't under the sheet.
  await systemBack(page);
  await (await must(zoomButton(page, 'Fit to screen'), 'Fit to screen')).click();
  await sleep(200);
  await tapNode(page, P.den);
  assert.ok(await sheetShows(page, '2026-10-07'), 'Den\'s sheet');
  assert.equal(await lineText(page, 1), 'Daily Note · 2 connections', 'Den: line 1');
  await must(body(page).getByText('Ráno: Nákupní seznam.'), 'Den: its body');
  await tapNode(page, P.graf);
  assert.ok(await sheetShows(page, 'Graf výdajů'), 'Graf\'s sheet');
  assert.equal(await lineText(page, 1), 'Image · 1 connection', 'Graf: line 1');
  await must(body(page).locator('img'), 'Graf: the image');
  await tapNode(page, 'tag:účty');
  await eventually(() => lineText(page, 1), (t) => t === 'Tag · 3 connections', 3000);
  assert.equal(await lineText(page, 1), 'Tag · 3 connections', '#účty: line 1');
  await must(body(page).getByText(/^3 objects$/), '#účty: 3 objects');
  assert.ok((await body(page).locator('a, [role="link"], [data-chip]').count()) >= 3, '#účty: the chips');
  await tapNode(page, 'tag:nápad');
  await eventually(() => sheetButton(page, 'Center graph here').getAttribute('aria-disabled'), (v) => v === 'true', 3000);
  assert.ok(await ariaDisabled(sheetButton(page, 'Center graph here')), '#nápad: Center graph here aria-disabled');
  // Dlouhý záznam: the body starts at its top, scrolls inside the sheet, windowed
  await tapNode(page, DLOUHY);
  assert.ok(await sheetShows(page, 'Dlouhý záznam'), 'Dlouhý záznam\'s sheet');
  const first = flat(await body(page).locator('p').first().innerText());
  assert.equal(first, 'Souvisí s Plán čtvrtletí.', 'the body starts at its top');
  assert.ok((await body(page).locator('p, li, h1, h2, h3, h4, h5, h6, pre, blockquote, table').count()) <= 300, 'at most 300 block elements (D-934)');
  const cam = await camera(page);
  const b = (await body(page).boundingBox())!;
  await touchDrag(page, { x: b.x + b.width / 2, y: b.y + b.height - 10 }, 0, -Math.min(150, b.height - 20));
  await sleep(300);
  if (isChromium(page)) assert.ok((await body(page).evaluate((e) => (e as HTMLElement).scrollTop)) > 0, 'a drag inside the sheet scrolls the body');
  assert.ok(sameCamera(await camera(page), cam), 'and not the canvas');
  // a tap on a link, chip or image inside the sheet opens nothing
  await tapNode(page, P.den);
  assert.ok(await sheetShows(page, '2026-10-07'), 'Den\'s sheet again');
  const f2 = await callIndex(core);
  const link = body(page).locator('a, [role="link"]').first();
  if (await seen(link, 500)) await link.tap();
  await tapNode(page, 'tag:účty');
  await sleep(300);
  const chip = body(page).locator('a, [role="link"], [data-chip]').first();
  await chip.tap();
  await tapNode(page, P.graf);
  await sleep(300);
  await body(page).locator('img').first().tap();
  await sleep(400);
  assert.ok(await routeIs(page, core, graphRoute(P.plan), 300), 'a tap inside the sheet changes no route');
  assert.equal(await callCount(core, 'nav_opened', f2), 0, 'and calls no nav_opened');
  await assertZeroWrites(core, before, 'the sheet');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-15

test('fr_grp_06_ac15_open_and_center_graph_here', async ({ browser }) => {
  test.setTimeout(120_000);
  let page = await browser.newPage();
  let core = await graphFromNote(page, { graph: { depth: 2, hiddenTypes: ['tag'] } });
  await waitNodes(page, 14);
  for (let i = 0; i < 3; i++) { await (await must(zoomButton(page, 'Zoom in'), 'Zoom in')).click(); await sleep(60); }
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet\'s sheet');
  const from = await callIndex(core);
  await (await must(sheetButton(page, 'Open'), 'Open')).click();
  assert.ok(await routeIs(page, core, `note/${P.rozpocet}`), 'Open opens Rozpočet\'s note');
  assert.equal(await eventually(() => callCount(core, 'nav_opened', from), (n) => n >= 1, 2000), 1, 'one nav_opened');
  await systemBack(page);
  assert.ok(await routeIs(page, core, graphRoute(P.plan)), 'Back shows Plán\'s graph');
  await waitNodes(page, 14);
  assert.deepEqual(await pressedDepth(page.locator('.phone-graph-controls').getByRole('group', { name: rx('Depth') })), ['false', 'true', 'false'], 'at depth 2');
  assert.ok(sameCamera(await camera(page), await firstCamera(page)), 'the camera equals a fresh first paint (D-3014)');
  assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
  assert.equal(await previewSheet(page).count(), 0, 'no sheet');
  await page.close();

  page = await browser.newPage();
  core = await graphFromNote(page);
  await waitNodes(page, 10);
  const before = await fileStateOf(core);
  for (const [k, route] of [['tag:nápad', 'tag/nápad'], [P.den, 'daily/2026-10-07'], [P.graf, `note/${P.graf}`]] as const) {
    await tapNode(page, k);
    await must(previewSheet(page), `${k}'s sheet`);
    await sleep(300);
    await (await must(sheetButton(page, 'Open'), 'Open')).click();
    assert.ok(await routeIs(page, core, route), `Open on ${k} opens ${route}`);
    await systemBack(page);
    await waitNodes(page, 10);
  }
  await assertZeroWrites(core, before, 'Open on #nápad, Den and Graf');
  // Center graph here on Rozpočet (depth 1)
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet\'s sheet');
  await (await must(sheetButton(page, 'Center graph here'), 'Center graph here')).click();
  assert.ok(await routeIs(page, core, graphRoute(P.rozpocet)), 'pushes graph/Projekty/Rozpočet 2027.md');
  assert.ok(await subtitleIs(page, 'Rozpočet 2027 · 7 objects'), `the subtitle (now "${await subtitleText(page)}")`);
  await waitNodes(page, 7);
  assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
  assert.equal(await previewSheet(page).count(), 0, 'the sheet closed');
  assert.ok(sameCamera(await camera(page), await firstCamera(page)), 'the camera at its first paint');
  await systemBack(page);
  assert.ok(await routeIs(page, core, graphRoute(P.plan)), 'Back returns to Plán\'s graph');
  assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 10 objects'), '10 objects');
  assert.ok(sameCamera(await camera(page), await firstCamera(page)), 'its camera at the first paint (D-3026)');
  assert.deepEqual((await selection(page)).selected, [], 'nothing selected');
  await systemBack(page);
  assert.ok(await routeIs(page, core, `note/${P.plan}`), 'a second Back returns to Plán\'s note');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-GRP-06 AC-16

test('fr_grp_06_ac16_sheet_updates_live', async ({ page }) => {
  const core = await openPhoneGraph(page, P.plan);
  await waitNodes(page, 10);
  await tapNode(page, P.rozpocet);
  assert.ok(await sheetShows(page, 'Rozpočet 2027'), 'Rozpočet\'s sheet');
  await body(page).evaluate((e) => { (e as HTMLElement).scrollTop = 0; });
  const files = await core.files();
  await core.setFile(P.rozpocet, files[nfc(P.rozpocet)].replace('Rozpočet na příští rok.', 'Rozpočet na rok 2027.'));
  await must(body(page).getByText('Rozpočet na rok 2027.'), 'the body updates within 2 s', 2000);
  await core.setFile(P.osamela, `${files[nfc(P.osamela)]}[[Rozpočet 2027]]\n`);
  assert.equal(await eventually(() => lineText(page, 1), (t) => t === 'Projekt · 7 connections', 2000), 'Projekt · 7 connections', 'line 1 becomes 7 connections within 2 s');
  assert.deepEqual((await selection(page)).selected, [nfc(P.rozpocet)], 'the selection stays');
  assert.equal(await body(page).evaluate((e) => (e as HTMLElement).scrollTop), 0, 'the scroll position stays');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-42

const ROWS_D1 = ['Pages 2', 'Tasks 1', 'Quick Notes 0', 'Daily Notes 1', 'Cesty 0', 'Osoby 0', 'Projekty 1', 'Schůzky 1', 'Images 1', 'PDFs 0', 'Tags 2', 'recept 1'];
const ROWS_D2 = ['Pages 5', 'Tasks 1', 'Quick Notes 0', 'Daily Notes 1', 'Cesty 0', 'Osoby 2', 'Projekty 1', 'Schůzky 1', 'Images 1', 'PDFs 1', 'Tags 5', 'recept 1'];
async function typeRowsIn(page: Page): Promise<string[]> {
  return typesGroup(page).evaluate((g) => ([...g.querySelectorAll('input[type="checkbox"], [role="checkbox"]')] as HTMLElement[]).map((e) => {
    const id = e.getAttribute('id');
    const lab = e.getAttribute('aria-label') ?? (id ? document.querySelector(`label[for="${id}"]`)?.textContent : null) ?? e.closest('label')?.textContent ?? '';
    return lab.replace(/\s+/g, ' ').trim().normalize('NFC');
  })).catch(() => []);
}

test('fr_grp_02_ac42_depth_and_filters_sheet', async ({ page }) => {
  const core = await graphFromNote(page);
  await waitNodes(page, 10);
  const filters = await must(filtersButton(page), 'Filters');
  assert.equal(await filters.getAttribute('aria-haspopup'), 'dialog', 'Filters has aria-haspopup="dialog"');
  await filters.click();
  const sh = await must(filtersSheet(page), 'the dialog Depth and filters');
  assert.equal(await sh.getAttribute('aria-modal'), 'true', 'aria-modal');
  assert.equal(await filters.getAttribute('aria-expanded'), 'true', 'Filters is aria-expanded while open');
  const order = await sh.evaluate((d) => {
    const out: string[] = [];
    for (const e of d.querySelectorAll('[role="group"][aria-label="Depth"], button[aria-label^="Preset:"], button, [role="group"][aria-label="Types"], fieldset, input[type="checkbox"], [role="checkbox"]') as NodeListOf<HTMLElement>) {
      const name = (e.getAttribute('aria-label') ?? e.innerText ?? '').replace(/\s+/g, ' ').trim();
      if (e.matches('[role="group"][aria-label="Depth"]')) out.push('Depth');
      else if (/^Preset: /.test(name)) out.push('Preset');
      else if (e.matches('[role="group"][aria-label="Types"], fieldset') && /Types/.test(e.getAttribute('aria-label') ?? e.querySelector('legend')?.textContent ?? '')) out.push('Types');
      else if (name === 'Size nodes by links') out.push('Size');
    }
    return [...new Set(out)];
  });
  assert.deepEqual(order, ['Depth', 'Preset', 'Types', 'Size'], `the body in order: Depth, the preset row, Types, Size nodes by links (${order})`);
  assert.deepEqual(await pressedDepth(sheetDepth(page)), ['true', 'false', 'false'], '1 pressed');
  assert.equal(flat(await (await must(presetButton(page), 'the preset button')).innerText()), 'Preset: Default', 'Preset: Default');
  await must(typesGroup(page).getByRole('button', { name: rx('All') }), 'All');
  await must(typesGroup(page).getByRole('button', { name: rx('None') }), 'None');
  assert.deepEqual(await typeRowsIn(page), ROWS_D1, 'the type rows in FR-GRP-02 AC-1\'s order with their depth-1 counts');
  assert.equal(await (await must(sizeBox(page), 'Size nodes by links')).isChecked(), true, 'Size nodes by links ticked');
  const head = sh.locator('h2').first();
  const close = await must(sh.getByRole('button', { name: rx('Close') }), 'the sheet\'s Close');
  const closeBeforeBody = await close.evaluate((c, h) => !!h && (h.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && !!c.closest('[role="dialog"]'), await head.elementHandle());
  assert.ok(closeBeforeBody, 'Close is in the sheet\'s head');
  for (const gone of ['Connections']) assert.equal(await sh.getByRole('group', { name: rx(gone) }).count(), 0, 'no Connections');
  for (const k of ['Links', 'Relations', 'Embeds']) assert.equal(await sh.getByRole('checkbox', { name: rx(k) }).count(), 0, `no ${k} checkbox`);
  // untick Tags
  const from = await callIndex(core);
  await (await must(typeBox(page, 'Tags'), 'the Tags checkbox')).click();
  await waitNodes(page, 8);
  assert.equal(await edgeCount(page), 8, '8 edges');
  assert.ok(await subtitleIs(page, 'Plán čtvrtletí · 8 objects · 2 hidden'), `the subtitle (now "${await subtitleText(page)}")`);
  assert.equal(flat(await presetButton(page).innerText()).replace(/\s*·\s*/g, ' · '), 'Preset: Default · modified', 'Preset: Default · modified');
  const w = await uiStateWrites(core, from);
  assert.equal(w.length, 1, 'one ui_state_set');
  const full = w[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full;
  assert.deepEqual(full?.hiddenTypes, ['tag'], 'hiddenTypes: ["tag"] under graph.full');
  assert.ok(full && !('hiddenKinds' in full) && !('view' in full), 'no hiddenKinds, no view key');
  // depth 2 in the sheet: the depth-2 counts
  await (await must(sheetDepth(page).getByRole('button', { name: rx('2') }), 'the sheet\'s 2')).click();
  assert.deepEqual(await eventually(() => typeRowsIn(page), (r) => r[0] === 'Pages 5', 3000), ROWS_D2, 'the depth-2 counts');
  // Close, the scrim and Back close it; the focus returns to Filters; no history entry
  await close.click();
  assert.equal(await eventually(() => filtersSheet(page).count(), (n) => n === 0, 1000), 0, 'Close closes it');
  assert.equal(await page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? (document.activeElement as HTMLElement | null)?.innerText ?? ''), 'Filters', 'the focus returns to Filters');
  await filtersButton(page).click();
  await must(filtersSheet(page), 'reopened');
  await page.touchscreen.tap(200, 120);
  assert.equal(await eventually(() => filtersSheet(page).count(), (n) => n === 0, 1000), 0, 'a tap on the scrim closes it');
  await filtersButton(page).click();
  await must(filtersSheet(page), 'reopened');
  await systemBack(page);
  assert.equal(await filtersSheet(page).count(), 0, 'Back closes it');
  await systemBack(page);
  assert.ok(await routeIs(page, core, `note/${P.plan}`), 'opening and closing added no history entry');
  // the hidden types apply to the next graph opened
  const f2 = await callIndex(core);
  await tapGraph(page);
  await eventually(async () => (await core.calls()).slice(f2).filter((c) => c.cmd === 'graph_neighbourhood').length, (n) => n > 0, 3000);
  const req = (await core.calls()).slice(f2).find((c) => c.cmd === 'graph_neighbourhood')!.args as any;
  assert.deepEqual((req?.req ?? req)?.hiddenTypes, ['tag'], 'the next graph opens with Tags hidden');
});

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-43

const presetMenuItems = (page: Page) => presetMenu(page).evaluate((m) => ([...m.querySelectorAll('[role="menuitemradio"], [role="menuitem"], [role="separator"], [role="presentation"]')] as HTMLElement[]).map((e) => ({
  role: e.getAttribute('role') ?? '', name: (e.getAttribute('aria-label') ?? e.innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), checked: e.getAttribute('aria-checked'),
})));
async function openMenu(page: Page) {
  if (!(await seen(filtersSheet(page), 200))) await (await must(filtersButton(page), 'Filters')).click();
  await (await must(presetButton(page), 'the preset button')).click();
  await must(presetMenu(page), 'the menu Presets');
}
async function choose(page: Page, name: string) {
  await openMenu(page);
  await (await must(presetMenu(page).getByRole('menuitemradio', { name: new RegExp(`^⟦?${name}`) }), `the item ${name}`)).click();
}
const EDITING = ['Save as new preset…', 'Update', 'Rename', 'Delete', 'Revert'];

test('fr_grp_02_ac43_presets_choose_only_on_the_phone', async ({ browser }) => {
  test.setTimeout(150_000);
  let page = await browser.newPage();
  let core = await openPhoneGraph(page, P.plan, { presets: 'valid' });
  await waitNodes(page, 10);
  await openMenu(page);
  const items = await presetMenuItems(page);
  assert.deepEqual(items.filter((i) => i.role === 'menuitemradio').map((i) => i.name.replace(/\s*built-in$/, '')), ['Default', 'Bez štítků', 'Jen vztahy', 'Lidé a schůzky'], 'exactly the four menuitemradios');
  assert.ok(/built-in/.test(items[0].name) || (await presetMenu(page).getByText('built-in').count()) > 0, 'Default is marked built-in');
  assert.equal(items[0].checked, 'true', 'Default is checked');
  assert.equal(items.filter((i) => i.role === 'separator').length, 0, 'no separator');
  for (const n of EDITING) assert.equal(await page.getByText(n, { exact: true }).count(), 0, `no ${n} anywhere on the page`);
  await systemBack(page);
  const from = await callIndex(core);
  await choose(page, 'Bez štítků');
  await waitNodes(page, 8);
  assert.equal(await edgeCount(page), 8, 'Bez štítků: 8 edges');
  assert.equal(flat(await presetButton(page).innerText()), 'Preset: Bez štítků', 'Preset: Bez štítků');
  const w = await uiStateWrites(core, from);
  assert.equal(w.length, 1, 'one ui_state_set');
  const full = w[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full;
  assert.equal(full?.preset, 'Bez štítků', 'preset: Bez štítků');
  assert.deepEqual(full?.hiddenTypes, ['tag', 'kniha'], 'hiddenTypes: ["tag", "kniha"]');
  await choose(page, 'Jen vztahy');
  await waitNodes(page, 10);
  assert.equal(await edgeCount(page), 11, 'Jen vztahy: Plán\'s 10 nodes and 11 edges (old kinds ignored, D-2831)');
  await choose(page, 'Bez štítků');
  await waitNodes(page, 8);
  await (await must(typeBox(page, 'Tags'), 'the Tags checkbox')).click();
  await waitNodes(page, 10);
  assert.equal(flat(await presetButton(page).innerText()).replace(/\s*·\s*/g, ' · '), 'Preset: Bez štítků · modified', 'Bez štítků · modified');
  await choose(page, 'Bez štítků');
  await waitNodes(page, 8);
  assert.equal(flat(await presetButton(page).innerText()), 'Preset: Bez štítků', 'choosing it again restores its types');
  // another program replaces the file: Bez štítků hides [page]
  const g0 = await callCount(core, 'graph_presets_get');
  await core.setFile('.tegg/graph.yml', presetsText('valid').replace('hidden-types: [tag, kniha]', 'hidden-types: [page]'));
  await eventually(() => callCount(core, 'graph_presets_get'), (n) => n > g0, 2000);
  assert.ok((await callCount(core, 'graph_presets_get')) > g0, 'the menu re-reads the file within 2 s');
  assert.equal((await nodeKeys(page)).length, 8, 'the drawn filters stay as they were');
  await choose(page, 'Bez štítků');
  const k = await waitNodes(page, 9);
  assert.ok(!k.includes(nfc(P.shrnuti)) && k.includes(nfc(P.plan)), 'the updated preset hides Pages (the centre stays)');
  await systemBack(page).catch(() => undefined);
  assert.equal(await callCount(core, 'graph_presets_apply'), 0, 'no graph_presets_apply');
  await page.close();

  // invalid-yaml, newer-version, unknown-keys: the file keeps its bytes, mtime and inode
  for (const name of ['invalid-yaml', 'newer-version', 'unknown-keys'] as const) {
    page = await browser.newPage();
    core = await openPhoneGraph(page, P.plan, { presets: name });
    await waitNodes(page, 10);
    const before = await fileStateOf(core);
    const v0 = await core.version('.tegg/graph.yml');
    await openMenu(page);
    if (name === 'invalid-yaml') {
      const its = await presetMenuItems(page);
      assert.deepEqual(its.filter((i) => i.role === 'menuitemradio').map((i) => i.name.replace(/\s*built-in$/, '')), ['Default'], 'invalid-yaml: Default only');
      await must(presetMenu(page).getByText('The presets file can\'t be read (line 5).'), 'invalid-yaml: the unreadable line');
      await systemBack(page);
    } else {
      await (await must(presetMenu(page).getByRole('menuitemradio', { name: /^⟦?Bez štítků/ }), `${name}: Bez štítků`)).click();
      await eventually(() => nodeKeys(page), (x) => x.length < 10, 3000);
      assert.equal(flat(await presetButton(page).innerText()), 'Preset: Bez štítků', `${name}: Bez štítků can be chosen`);
    }
    await assertZeroWrites(core, before, name);
    assert.deepEqual(await core.version('.tegg/graph.yml'), v0, `${name}: graph.yml keeps its version`);
    assert.equal(await callCount(core, 'graph_presets_apply'), 0, `${name}: no graph_presets_apply`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-7

test('fr_grp_07_ac7_size_by_links_on_the_phone', async ({ page }) => {
  const core = await openPhoneGraph(page, HUB.paprsek(1), { hub: true });
  await waitNodes(page, 5, 8000);
  const from = await callIndex(core);
  const sizes = async () => Object.fromEntries((await markBoxes(page, canvasBox(page))).map((b) => [b.k, Math.round(b.w)]));
  const s = await sizes();
  assert.deepEqual(
    [s[nfc(HUB.rozcestnik)], s[nfc(HUB.uzel(1, 'a'))], s[nfc(HUB.uzel(1, 'b'))], s[nfc(HUB.uzel(1, 'c'))], s[nfc(HUB.paprsek(1))]],
    [36, 32, 32, 28, 38], 'Rozcestník 36, Uzel 01-a and 01-b 32, Uzel 01-c 28, Paprsek 01 38',
  );
  await (await must(filtersButton(page), 'Filters')).click();
  const box = await must(sizeBox(page), 'Size nodes by links');
  assert.equal(await box.isChecked(), true, 'ticked by default');
  assert.deepEqual(await uiStateWrites(core, from), [], 'reading the default writes nothing');
  await box.click();
  await sleep(500);
  const w = await uiStateWrites(core, from);
  assert.equal(w.length, 1, 'one ui_state_set');
  assert.equal(w[0]?.vaults?.[nfc(GRAPH_VAULT_PATH)]?.graph?.full?.sizeByLinks, false, 'graph.full.sizeByLinks: false');
  const s2 = await sizes();
  const off = Object.entries(s2).filter(([k, v]) => k !== nfc(HUB.paprsek(1)) && v !== 28);
  assert.deepEqual(off, [], 'every non-centre node is default (28 px tiles)');
  const steps = (await markBoxes(page, canvasBox(page))).filter((b) => b.k !== nfc(HUB.paprsek(1))).map((b) => b.step);
  assert.ok(steps.every((x) => x === 'default'), `data-size-step default: ${steps}`);
});

