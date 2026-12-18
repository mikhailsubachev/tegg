// Slice AND-7, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-views.md RA39, RA40
// - FR-TYP-09 AC-43 (the line shows the sort in force and opens the sheet), AC-44 (`All <plural>` keeps its sort in
//   `typeSort`);
// - FR-QRY-07 AC-52 (the sheet's parts), AC-53 (the choosers open in place), AC-54 (add, reorder, remove, change),
//   AC-55 (`Clear` brings back the saved sort), AC-56 (each tab keeps its own sort), AC-57 (only the sort can change);
// - FR-STO-07 AC-26, its L5p part (other ui-state writes keep `phoneViewSort`) and its L5 part (the desktop ignores it).
// Contract docs/contracts/android-views.md §1 (storage), §2 (the sort in force), §3 (the line), §4 (the sheet), §5
// (commands); android-phone §8.4 (sheets), §12.2 (hooks), §14.1.
// Red-test readings (reported): "a page reload" is a fresh page started with the ui-state the fake core stored (the
// fake core keeps no state across a reload); "within 300 ms" is measured from the end of the tap to the observed state;
// the scrim is tapped above the sheet; the grip's description is read as starting with `Sort level <n>` (RA39 names it
// `Sort level <n>`, the reused key `sort.level` is `Sort level {n}, {order}`).
// Written from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { groupChevron, groupsIn } from './views-display-helpers';
import { ALL_BOOKS, P26_ROWS, ROZ_LANES, board, lanes, lanesOf } from './views-helpers';
import {
  INSETS, LANDSCAPE, SMALL, assertZeroWrites, desktopPage, eventually, fileStateOf, flat, h1Text, main, mainName, must, seen, sleep, startDesktop, startPhone, systemBack,
  tap, touchDrag, WRITE_COMMANDS, type PhoneHandle,
} from './phone-helpers';
import {
  B, NFD, P26, P26_KEY, ROZ, VYB, ZANR, baseVault, bookViewsLine, callCount, choose, displayOverlay, headersAre, levelGroups, lineIs, listboxIn, lv, nfc, noSet, oneSet,
  openChooser, openSheet, optionNames, orderAt, panelHeaders, panelOf, panelRows, phoneSortStored, propAt, rect, registry, rowsAre, selectTabByTap, sheetButton, sheetLevels, sheetLevelsAre,
  sortLineButton, sortSheet, stored, swapIn, tabKey, uiSets, uiWith, EN_US, type Level,
} from './phone-views-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const VYB_ROWS = ['Cizí přístavy', 'Čarovná mapa', 'Mapa bez severu'];
const P26_HEADERS = ['Title ↑³', 'Author', 'Rating ↑²', 'Finished ↓¹'];
const P26_LEVELS: [string, string][] = [['Sort by: Finished', 'Order: Newest first'], ['then by: Rating', 'Order: Excellent first'], ['then by: Title', 'Order: A → Z']];
const TITLE_DESC = ['Zahrada v dešti', 'Tiché město', 'Šest cest k moři', 'Sto zimních dní', 'Mapa bez severu', 'Kniha o čaji', 'Čarovná mapa', 'Cizí přístavy'];
const TITLE_ASC = [...TITLE_DESC].reverse();
const ALL_BY_TITLE = ['Cizí přístavy', 'Čarovná mapa', 'Čtvrtá zima', 'Dům u řeky', 'Kniha o čaji', 'Kniha o horách', 'Mapa bez severu', 'Noční vlak', 'Ostrov bez jména', 'Písně z dálky',
  'Sto zimních dní', 'Světla přístavu', 'Šest cest k moři', 'Tiché město', 'Účetní ze Žižkova', 'Zahrada v dešti', 'Zápisník z Tater'];
const h1Is = (page: Page, want: string, ms = 3000) => eventually(() => h1Text(page), (t) => t === nfc(want), ms);
const focusIsLine = (page: Page) => eventually(() => page.evaluate(() => !!document.activeElement?.matches('button.phone-sort-line')), (x) => x, 1000);
const closed = (page: Page) => eventually(async () => await sortSheet(page).count(), (n) => n === 0, 1500).then((n) => n === 0);
/** A fresh phone page (a "reload") on `vault` with the ui-state `core` stored. */
async function reload(browser: import('@playwright/test').Browser, core: PhoneHandle, o: Parameters<typeof startPhone>[1] = {}) {
  const p = await browser.newPage();
  const c = await startPhone(p, { route: 'type/book', ...o, uiState: (await stored(core)) as any });
  return { p, c };
}

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-43

test('fr_typ_09_ac43_sort_line_shows_the_sort_and_opens_the_sheet', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  const lines: [string, string][] = [['', 'Modified: Newest first'], [ROZ, 'Status: To read first +1'], [P26, 'Finished: Newest first +2'], [VYB, 'Title: A → Z']];
  for (const [t, want] of lines) {
    if (t) await selectTabByTap(page, t);
    else await tap(page, main(page).locator('[role="tab"][data-view-tab=""]'), 'All Books');
    assert.equal(await lineIs(page, want), want, `${t || 'All Books'}: the line reads ${want}`);
    assert.doesNotMatch(flat(await main(page).innerText()), /View only on the phone/, `${t || 'All Books'}: no "View only on the phone" (D-3384)`);
  }
  // the line is a button that opens the sheet within 300 ms; opening and closing writes nothing
  const line = sortLineButton(page);
  assert.equal(await line.getAttribute('aria-haspopup'), 'dialog', 'aria-haspopup="dialog"');
  const n = await callCount(core);
  await tap(page, line, 'the line');
  const t0 = Date.now();
  assert.ok(await seen(sortSheet(page), 300), `the dialog Sort opens within 300 ms (${Date.now() - t0} ms)`);
  assert.equal(await line.getAttribute('aria-expanded'), 'true', 'aria-expanded="true" while the sheet is open');
  await tap(page, sheetButton(sortSheet(page), 'Close'), 'Close');
  assert.ok(await closed(page), 'Close closes it');
  assert.equal(await line.getAttribute('aria-expanded'), 'false', 'aria-expanded="false" again');
  await noSet(core, n, 'opening and closing the sheet');
  await assertZeroWrites(core, before, 'the lines');
  await page.close();

  // a phone sort on Přečtené 2026 changes only that tab's line
  const p = await browser.newPage();
  await startPhone(p, { route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('title desc') } }) });
  const withSort: [string, string][] = [[P26, 'Title: Z → A'], ['', 'Modified: Newest first'], [ROZ, 'Status: To read first +1'], [VYB, 'Title: A → Z']];
  for (const [t, want] of withSort) {
    if (t) await selectTabByTap(p, t);
    else await tap(p, main(p).locator('[role="tab"][data-view-tab=""]'), 'All Books');
    assert.equal(await lineIs(p, want), want, `with the phone sort on Přečtené 2026: ${t || 'All Books'} reads ${want}`);
  }
  await p.close();

  // a trashed tab has no line and no Sort this view…
  const q = await browser.newPage();
  await startPhone(q, {
    route: 'type/book', vault: baseVault((f) => {
      const from = '.tegg/queries/Výborné knihy.yml';
      f[nfc(`.trash/${from}`)] = f[nfc(from)]!;
      delete f[nfc(from)];
    }),
  });
  await selectTabByTap(q, VYB);
  await must(main(q).getByText('The query “Výborné knihy” is in the trash.'), 'R186\'s trashed text');
  assert.equal(await sortLineButton(q).count(), 0, 'the trashed tab has no sort line (AP-2729)');
  const reg = await registry(q);
  assert.ok(reg.size > 0 && !reg.has('phone.sortView'), 'phone.sortView isn\'t listed on a trashed tab');
  await selectTabByTap(q, P26);
  assert.ok((await registry(q)).has('phone.sortView'), 'phone.sortView is listed on a tab that shows results (FR-UX-03 AC-74)');
  await q.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-09 AC-44

test('fr_typ_09_ac44_all_plural_sort_on_the_phone', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  await tap(page, main(page).locator('[role="tab"][data-view-tab=""]'), 'All Books');
  await openSheet(page);
  assert.deepEqual(await sheetLevelsAre(page, [['Sort by: Modified', 'Order: Newest first']]), [['Sort by: Modified', 'Order: Newest first']], 'one row: Sort by: Modified, Order: Newest first');
  await oneSet(core, 'Title in the property chooser', 'typeSort', () => choose(page, propAt(page, 0), 'Title', 'Sort by: Modified'));
  await oneSet(core, 'A → Z in the order chooser', 'typeSort', () => choose(page, orderAt(page, 0), 'A → Z', 'the order chooser'));
  const s = await stored(core);
  assert.deepEqual(s?.typeSort?.book, lv('title asc'), 'typeSort.book = [title asc]');
  assert.equal(s?.phoneViewSort === undefined || Object.keys(s.phoneViewSort).length === 0, true, 'no phoneViewSort key is created');
  assert.deepEqual(await rowsAre(page, ALL_BY_TITLE), ALL_BY_TITLE.map(nfc), 'the 17 rows by title');
  const heads = (await panelHeaders(page)).map(flat);
  assert.ok(heads.includes('Title ↑'), `the header Title ↑ (${heads.join(', ')})`);
  assert.ok(!heads.some((h) => /^Modified\s*[↑↓]/.test(h)), 'no marker on Modified');
  assert.equal(await lineIs(page, 'Title: A → Z'), 'Title: A → Z', 'the line');
  // a reload keeps it
  let r = await reload(browser, core);
  await tap(r.p, main(r.p).locator('[role="tab"][data-view-tab=""]'), 'All Books');
  assert.deepEqual(await rowsAre(r.p, ALL_BY_TITLE), ALL_BY_TITLE.map(nfc), 'after a reload: still by title');
  await r.p.close();
  // Clear removes typeSort.book
  await oneSet(core, 'Clear', 'typeSort', () => tap(page, sheetButton(sortSheet(page), 'Clear'), 'Clear'));
  assert.equal((await stored(core))?.typeSort?.book, undefined, 'typeSort.book is removed');
  assert.deepEqual(await rowsAre(page, ALL_BOOKS), ALL_BOOKS.map(nfc), 'R193\'s All Books rows');
  const h2 = (await panelHeaders(page)).map(flat);
  assert.ok(h2.includes('Modified ↓'), `Modified ↓ again (${h2.join(', ')})`);
  assert.equal(await lineIs(page, 'Modified: Newest first'), 'Modified: Newest first', 'the line');
  r = await reload(browser, core);
  await tap(r.p, main(r.p).locator('[role="tab"][data-view-tab=""]'), 'All Books');
  assert.deepEqual(await rowsAre(r.p, ALL_BOOKS), ALL_BOOKS.map(nfc), 'after a reload: R193\'s order');
  await r.p.close();
  await assertZeroWrites(core, before, 'All Books');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-52

test('fr_qry_07_ac52_sort_sheet_parts', async ({ page }) => {
  const core = await startPhone(page, { route: 'type/book', viewport: SMALL });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  const s = await openSheet(page);
  const desc = await s.evaluate((e) => (e.getAttribute('aria-description') ?? '').trim());
  assert.equal(desc, 'Sort of this page on this phone', 'described "Sort of this page on this phone"');
  assert.equal(await s.getAttribute('aria-modal'), 'true', 'aria-modal');
  assert.deepEqual(await sheetLevelsAre(page, P26_LEVELS), P26_LEVELS, 'three levels: Finished, Rating, Title');
  assert.equal(await levelGroups(page).count(), 3, 'one group per level');
  for (let i = 0; i < 3; i++) {
    const g = levelGroups(page).nth(i);
    await must(g.getByRole('button', { name: /^⟦?Drag to change the order⟧?$/ }), `level ${i + 1}: the grip`);
    await must(g.getByRole('button', { name: new RegExp(`^⟦?Remove sort level ${i + 1}⟧?$`) }), `level ${i + 1}: Remove sort level ${i + 1}`);
  }
  for (const b of ['+ Add sort', 'Clear', 'Close']) await must(sheetButton(s, b), b);
  // nothing else: 3 × (property, order, grip, remove) + Add sort, Clear, Close
  const names = await s.getByRole('button').evaluateAll((bs) => bs.filter((b) => b.getClientRects().length > 0).map((b) => (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText).replace(/\s+/g, ' ').trim()));
  assert.equal(names.length, 15, `exactly the sheet's 15 buttons (${names.join(' | ')})`);
  for (const role of ['combobox', 'radio', 'menuitemradio', 'checkbox', 'switch', 'searchbox', 'textbox']) assert.equal(await s.getByRole(role as any).count(), 0, `no ${role} (no grouping, display, lanes, columns or filter)`);
  assert.doesNotMatch(flat(await s.innerText()), /Group|Display|Lanes|Columns|Filter|Use the query/, 'no grouping, display, lanes, columns or filter control');
  // within the viewport and its insets, at 360 × 800 and in landscape (scrolling inside itself)
  for (const vp of [SMALL, LANDSCAPE]) {
    await page.setViewportSize(vp);
    await sleep(300);
    const r = await rect(s);
    assert.ok(r && r.top >= INSETS.top - 0.5 && r.bottom <= vp.height - INSETS.bottom + 0.5 && r.left >= -0.5 && r.right <= vp.width + 0.5, `${vp.width} × ${vp.height}: inside the viewport and its insets (${JSON.stringify(r)})`);
  }
  const scrolls = await s.evaluate((e) => [e, ...e.querySelectorAll('*')].some((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1));
  assert.ok(scrolls, 'landscape: the sheet scrolls inside itself');
  await page.setViewportSize(SMALL);
  await sleep(300);
  // Close, the scrim, Esc and system Back each close it; the focus returns to the line
  const ways: [string, () => Promise<void>][] = [
    ['Close', () => tap(page, sheetButton(sortSheet(page), 'Close'), 'Close')],
    ['the scrim', async () => { const r = await rect(sortSheet(page)); assert.ok(r && r.top > INSETS.top + 24, 'the scrim shows above the sheet'); await page.touchscreen.tap(SMALL.width / 2, (INSETS.top + r!.top) / 2); }],
    ['Esc', () => page.keyboard.press('Escape')],
    ['system Back', async () => { assert.equal(await systemBack(page), 'handled', 'Back is handled'); }],
  ];
  for (const [how, act] of ways) {
    if (!(await seen(sortSheet(page), 200))) await openSheet(page);
    await act();
    assert.ok(await closed(page), `${how} closes the sheet`);
    assert.ok(await focusIsLine(page), `${how}: the focus returns to the line`);
  }
  await assertZeroWrites(core, before, 'the sheet');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-53

test('fr_qry_07_ac53_property_and_order_choosers', async ({ page, browser }) => {
  // the desktop popover's column list for level 1 of the same tab (L5)
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { route: 'type/book' });
  await (await must(desk.getByRole('main').locator(`[role="tab"][data-view-tab="${P26}"]`), 'desktop: the tab')).click();
  await (await must(desk.getByRole('main').locator('button[data-command="sort.open"]'), 'desktop: the sort button', 5000)).click();
  const dd = await must(desk.getByRole('dialog', { name: 'Sort' }), 'desktop: the popover');
  await (await must(dd.locator('[role="group"][data-sort-level]').first().getByRole('combobox'), 'desktop: level 1\'s column combobox')).click();
  const deskCols = await eventually(() => desk.getByRole('option').evaluateAll((os) => os.map((o) => (o.getAttribute('aria-label') ?? (o as HTMLElement).innerText).replace(/\s+/g, ' ').trim().normalize('NFC'))), (x) => x.length > 0, 2000);
  await context.close();
  assert.ok(deskCols.includes('Finished') && !deskCols.includes('Rating') && !deskCols.includes('Title'), `setup: the desktop list (${deskCols.join(', ')})`);

  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  const s = await openSheet(page);
  const prop = propAt(page, 0);
  const list = await openChooser(page, prop, 'Sort by: Finished');
  assert.equal(await page.getByRole('dialog').count(), 1, 'no second sheet');
  assert.equal(await page.getByRole('menu').count(), 0, 'no menu over the page');
  const pr = await rect(prop);
  const lr = await rect(list);
  assert.ok(pr && lr && lr.top >= pr.bottom - 1, 'the listbox opens below its row');
  assert.equal(await prop.getAttribute('aria-expanded'), 'true', 'aria-expanded on the chooser');
  assert.deepEqual(await optionNames(list), deskCols, 'exactly the desktop popover\'s column list for level 1');
  const sel = await list.getByRole('option').evaluateAll((os) => os.filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => (o as HTMLElement).innerText.trim()));
  assert.deepEqual(sel, ['Finished'], 'Finished is aria-selected');
  const hs = await list.getByRole('option').evaluateAll((os) => os.map((o) => o.getBoundingClientRect().height));
  assert.ok(hs.every((h) => h >= 48 - 0.5), `every option at least 48 px (${hs.map(Math.round)})`);
  // Esc closes only the list, a second Esc the sheet
  await page.keyboard.press('Escape');
  assert.equal(await eventually(() => listboxIn(s).count(), (n) => n === 0, 1000), 0, 'Esc closes the list');
  assert.ok(await seen(sortSheet(page), 300), 'and only the list');
  // the order lists
  const orders: [number, string[]][] = [[0, ['Oldest first', 'Newest first']], [1, ['Excellent first', 'Bad first']], [2, ['A → Z', 'Z → A']]];
  for (const [i, want] of orders) {
    const l = await openChooser(page, orderAt(page, i), `level ${i + 1}'s order chooser`);
    assert.deepEqual(await optionNames(l), want, `level ${i + 1}: ${want.join(', ')}`);
    const oh = await l.getByRole('option').evaluateAll((os) => os.map((o) => o.getBoundingClientRect().height));
    assert.ok(oh.every((h) => h >= 48 - 0.5), `level ${i + 1}: options at least 48 px`);
    assert.ok(await systemBack(page) === 'handled' && (await eventually(() => listboxIn(s).count(), (n) => n === 0, 1000)) === 0, `level ${i + 1}: system Back closes only the list`);
    assert.ok(await seen(sortSheet(page), 300), `level ${i + 1}: the sheet stays`);
  }
  // only one list at a time
  await openChooser(page, propAt(page, 0), 'Sort by: Finished');
  await orderAt(page, 1).click({ force: true });
  await sleep(300);
  assert.ok((await listboxIn(s).count()) <= 1, 'only one list is open at a time');
  await page.keyboard.press('Escape');
  await sleep(200);
  if (await listboxIn(s).count()) await page.keyboard.press('Escape');
  // choosing an option closes the list and applies it
  await oneSet(core, 'Oldest first', 'phoneViewSort', () => choose(page, orderAt(page, 0), 'Oldest first', 'level 1\'s order'));
  assert.equal(await listboxIn(s).count(), 0, 'choosing closes the list');
  assert.equal((await sheetLevels(page))[0]?.[1], 'Order: Oldest first', 'and applies it');
  await page.keyboard.press('Escape');
  assert.ok(await closed(page), 'a second Esc closes the sheet');
  await assertZeroWrites(core, before, 'the choosers');
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-54

test('fr_qry_07_ac54_add_reorder_remove_change', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  const s = await openSheet(page);
  const step = async (what: string, act: () => Promise<void>, levels: Level[], rows: string[], headers: string[], line: string, sheet: [string, string][]) => {
    const st = await oneSet(core, what, 'phoneViewSort', act);
    assert.deepEqual(st?.phoneViewSort?.[P26_KEY], levels, `${what}: stored`);
    assert.deepEqual(await rowsAre(page, rows, 300), rows.map(nfc), `${what}: the table re-sorts within 300 ms`);
    assert.deepEqual(await headersAre(page, headers, 300), headers, `${what}: the headers`);
    assert.equal(await lineIs(page, line, 300), line, `${what}: the line`);
    assert.deepEqual(await sheetLevelsAre(page, sheet, 300), sheet, `${what}: the sheet shows the stored levels in order`);
  };
  // (a) + Add sort
  await step('(a) + Add sort', () => tap(page, sheetButton(s, '+ Add sort'), '+ Add sort'), lv('finished desc, rating asc, title asc, created asc'), P26_ROWS, P26_HEADERS, 'Finished: Newest first +3',
    [...P26_LEVELS, ['then by: Created', 'Order: Oldest first']]);
  // (b) a touch drag of Title's grip above Sort by
  await step('(b) drag Title first', async () => {
    const grip = levelGroups(page).nth(2).getByRole('button', { name: /^⟦?Drag to change the order⟧?$/ });
    const g = await rect(await must(grip, 'Title\'s grip'));
    const top = await rect(levelGroups(page).first());
    await touchDrag(page, { x: g!.x + g!.width / 2, y: g!.y + g!.height / 2 }, 0, top!.top - (g!.y + g!.height / 2) - 6);
  }, lv('title asc, finished desc, rating asc, created asc'), TITLE_ASC, ['Title ↑¹', 'Author', 'Rating ↑³', 'Finished ↓²'], 'Title: A → Z +3',
  [['Sort by: Title', 'Order: A → Z'], ['then by: Finished', 'Order: Newest first'], ['then by: Rating', 'Order: Excellent first'], ['then by: Created', 'Order: Oldest first']]);
  // (c) Remove sort level 4, then 3
  await step('(c1) Remove sort level 4', () => tap(page, sheetButton(s, 'Remove sort level 4'), 'Remove sort level 4'), lv('title asc, finished desc, rating asc'), TITLE_ASC,
    ['Title ↑¹', 'Author', 'Rating ↑³', 'Finished ↓²'], 'Title: A → Z +2', [['Sort by: Title', 'Order: A → Z'], ['then by: Finished', 'Order: Newest first'], ['then by: Rating', 'Order: Excellent first']]);
  await step('(c2) Remove sort level 3', () => tap(page, sheetButton(s, 'Remove sort level 3'), 'Remove sort level 3'), lv('title asc, finished desc'), TITLE_ASC,
    ['Title ↑¹', 'Author', 'Rating', 'Finished ↓²'], 'Title: A → Z +1', [['Sort by: Title', 'Order: A → Z'], ['then by: Finished', 'Order: Newest first']]);
  // (d) Order: Z → A on Title
  await step('(d) Z → A', () => choose(page, orderAt(page, 0), 'Z → A', 'Title\'s order'), lv('title desc, finished desc'), TITLE_DESC,
    ['Title ↓¹', 'Author', 'Rating', 'Finished ↓²'], 'Title: Z → A +1', [['Sort by: Title', 'Order: Z → A'], ['then by: Finished', 'Order: Newest first']]);
  // (e) level 2's chooser no longer offers Title; + Add sort offers Created
  const l2 = await openChooser(page, propAt(page, 1), 'then by: Finished');
  const offered = await optionNames(l2);
  assert.ok(!offered.includes('Title') && offered.includes('Finished'), `(e) level 2 doesn't offer Title (${offered.join(', ')})`);
  await page.keyboard.press('Escape');
  await eventually(() => listboxIn(s).count(), (n) => n === 0, 1000);
  await oneSet(core, '(e) + Add sort', 'phoneViewSort', () => tap(page, sheetButton(s, '+ Add sort'), '+ Add sort'));
  assert.deepEqual((await sheetLevels(page))[2], ['then by: Created', 'Order: Oldest first'], '(e) + Add sort appends Created');
  await assertZeroWrites(core, before, 'add, reorder, remove, change');

  // (C) en-US: (b)'s order starts with Čarovná mapa
  const p = await browser.newPage();
  await startPhone(p, { route: 'type/book', ...EN_US, uiState: uiWith({ phone: { [P26_KEY]: lv('title asc, finished desc, rating asc, created asc') } }) });
  await selectTabByTap(p, P26);
  const rows = await eventually(() => panelRows(p), (r) => r.length === 8 && r[0] === nfc('Čarovná mapa'), 2000);
  assert.deepEqual(rows.slice(0, 2), ['Čarovná mapa', 'Cizí přístavy'].map(nfc), '(C) en-US: Čarovná mapa first');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-55

test('fr_qry_07_ac55_clear_brings_back_the_saved_sort', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('title desc, finished desc') } }) });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  assert.deepEqual(await rowsAre(page, TITLE_DESC), TITLE_DESC.map(nfc), 'setup: AC-54\'s end state');
  const s = await openSheet(page);
  const st = await oneSet(core, 'Clear', 'phoneViewSort', () => tap(page, sheetButton(s, 'Clear'), 'Clear'));
  assert.equal(st?.phoneViewSort?.[P26_KEY], undefined, 'the key tab:book/přečtené 2026 is removed');
  assert.ok(await seen(sortSheet(page), 300), 'the sheet stays open');
  assert.deepEqual(await sheetLevelsAre(page, P26_LEVELS), P26_LEVELS, 'and shows the saved three levels');
  assert.deepEqual(await rowsAre(page, P26_ROWS), P26_ROWS.map(nfc), 'R193\'s rows');
  assert.deepEqual(await headersAre(page, P26_HEADERS), P26_HEADERS, 'R193\'s headers');
  assert.equal(await lineIs(page, 'Finished: Newest first +2'), 'Finished: Newest first +2', 'android-phone FR-QRY-05 AC-50\'s line');
  // Clear on a tab without a phone sort writes nothing
  let n = await callCount(core);
  await tap(page, sheetButton(s, 'Clear'), 'Clear again');
  await noSet(core, n, 'Clear without a phone sort');
  await tap(page, sheetButton(s, 'Close'), 'Close');
  // Výborné knihy: Z → A and back to A → Z leaves no entry (AP-2727)
  await selectTabByTap(page, VYB);
  await openSheet(page);
  await oneSet(core, 'Výborné knihy: Z → A', 'phoneViewSort', () => choose(page, orderAt(page, 0), 'Z → A', 'Title\'s order'));
  assert.deepEqual(await phoneSortStored(core, tabKey('book', VYB)), lv('title desc'), 'stored while it differs');
  await oneSet(core, 'Výborné knihy: back to A → Z', 'phoneViewSort', () => choose(page, orderAt(page, 0), 'A → Z', 'Title\'s order'));
  assert.equal(await phoneSortStored(core, tabKey('book', VYB)), undefined, 'equal to the saved sort: no entry');
  assert.deepEqual(await rowsAre(page, VYB_ROWS), VYB_ROWS.map(nfc), 'Výborné knihy\'s saved order');
  await assertZeroWrites(core, before, 'Clear');

  // the overlay with an item sort: Clear shows the item's sort, not the query file's
  const p = await browser.newPage();
  const c2 = await startPhone(p, {
    route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('finished asc') } }),
    vault: displayOverlay((f) => swapIn(f, '.tegg/types/book.yml', '  - name: Přečtené 2026\n    view: wall\n', '  - name: Přečtené 2026\n    view: wall\n    sort: { by: title, order: desc }\n')),
  });
  const b2 = await fileStateOf(c2);
  await selectTabByTap(p, P26);
  assert.equal(await lineIs(p, 'Finished: Oldest first'), 'Finished: Oldest first', 'overlay: the phone sort is in force');
  await openSheet(p);
  n = await callCount(c2);
  await tap(p, sheetButton(sortSheet(p), 'Clear'), 'Clear');
  assert.equal(await lineIs(p, 'Title: Z → A'), 'Title: Z → A', 'overlay: Clear shows the item\'s sort (views.md part two)');
  assert.equal((await uiSets(c2, n)).length, 1, 'overlay: one ui_state_set');
  await assertZeroWrites(c2, b2, 'overlay Clear');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-56

test('fr_qry_07_ac56_sort_kept_per_view_tab', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  const s = await openSheet(page);
  // title desc on Přečtené 2026: Remove level 1 twice, then Z → A
  await oneSet(core, 'Remove sort level 1', 'phoneViewSort', () => tap(page, sheetButton(s, 'Remove sort level 1'), 'Remove sort level 1'));
  await oneSet(core, 'Remove sort level 1 again', 'phoneViewSort', () => tap(page, sheetButton(s, 'Remove sort level 1'), 'Remove sort level 1'));
  await oneSet(core, 'Z → A', 'phoneViewSort', () => choose(page, orderAt(page, 0), 'Z → A', 'Title\'s order'));
  assert.deepEqual(await phoneSortStored(core, P26_KEY), lv('title desc'), 'stored title desc');
  await tap(page, sheetButton(s, 'Close'), 'Close');
  // the other tabs keep their saved order and lines
  await selectTabByTap(page, ROZ);
  const b = await must(board(page, ROZ), 'the Rozečtené board');
  assert.deepEqual(await eventually(async () => (await lanes(b)).map((x) => ({ id: x.id, cards: x.cards })), (x) => x.length === 3, 2000), lanesOf(ROZ_LANES), 'Rozečtené: R193\'s board');
  assert.equal(await lineIs(page, 'Status: To read first +1'), 'Status: To read first +1', 'Rozečtené\'s line');
  await selectTabByTap(page, VYB);
  assert.deepEqual(await rowsAre(page, VYB_ROWS), VYB_ROWS.map(nfc), 'Výborné knihy: its saved order');
  assert.equal(await lineIs(page, 'Title: A → Z'), 'Title: A → Z', 'Výborné knihy\'s line');
  await tap(page, main(page).locator('[role="tab"][data-view-tab=""]'), 'All Books');
  assert.deepEqual(await rowsAre(page, ALL_BOOKS), ALL_BOOKS.map(nfc), 'All Books: R193');
  assert.equal(await lineIs(page, 'Modified: Newest first'), 'Modified: Newest first', 'All Books\'s line');
  await selectTabByTap(page, P26);
  assert.deepEqual(await rowsAre(page, TITLE_DESC), TITLE_DESC.map(nfc), 'back on Přečtené 2026: still title desc');
  // leaving for a note and coming back
  await page.locator(`[data-query-result="${B('Tiché město')}"]`).first().locator('td').first().click();
  assert.equal(await eventually(() => mainName(page), (x) => x === 'Tiché město', 3000), 'Tiché město', 'a note');
  await systemBack(page);
  assert.equal(await h1Is(page, 'Books'), 'Books', 'back on type/book');
  assert.deepEqual(await rowsAre(page, TITLE_DESC), TITLE_DESC.map(nfc), 'after a note: still title desc');
  // a reload
  const r = await reload(browser, core);
  await selectTabByTap(r.p, P26);
  assert.deepEqual(await rowsAre(r.p, TITLE_DESC), TITLE_DESC.map(nfc), 'after a reload: still title desc');
  await r.p.close();
  assert.deepEqual(Object.keys((await stored(core))?.phoneViewSort ?? {}), [P26_KEY], 'exactly one phoneViewSort key, tab:book/přečtené 2026');
  await assertZeroWrites(core, before, 'per tab');
  // the query page doesn't use it
  const q = await browser.newPage();
  await startPhone(q, { route: 'query/Přečtené 2026', uiState: (await stored(core)) as any });
  const qr = await eventually(() => main(q).locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC').split('/').pop()!.replace(/\.md$/, ''))), (x) => x.length === 8, 3000);
  assert.deepEqual(qr, P26_ROWS.map(nfc), 'query/Přečtené 2026 keeps R193\'s order');
  await q.close();
  // an NFD name in book.yml: the same stored sort, no second key
  const p = await browser.newPage();
  const c2 = await startPhone(p, {
    route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('title desc') } }),
    vault: baseVault((f) => bookViewsLine(f, `views: [Rozečtené, ${NFD(P26)}, Výborné knihy]\n`)),
  });
  await selectTabByTap(p, P26);
  assert.deepEqual(await rowsAre(p, TITLE_DESC), TITLE_DESC.map(nfc), 'NFD in views: the NFC key\'s sort');
  await openSheet(p);
  await choose(p, orderAt(p, 0), 'A → Z', 'Title\'s order');
  await eventually(async () => (await stored(c2))?.phoneViewSort?.[P26_KEY], (v) => JSON.stringify(v) === JSON.stringify(lv('title asc')), 1500);
  assert.deepEqual(Object.keys((await stored(c2))?.phoneViewSort ?? {}), [P26_KEY], 'the key stays NFC; no second key');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-57

test('fr_qry_07_ac57_only_the_sort_changes_on_the_phone', async ({ page, browser }) => {
  const phone = { [P26_KEY]: lv('title desc'), [tabKey('book', ROZ)]: lv('title desc'), [tabKey('book', VYB)]: lv('title desc') };
  const runs: { vault?: ReturnType<typeof displayOverlay>; tabs: [string, string][]; ui: ReturnType<typeof uiWith> }[] = [
    { tabs: [['', 'Title: A → Z'], [ROZ, 'Title: Z → A'], [P26, 'Title: Z → A'], [VYB, 'Title: Z → A']], ui: uiWith({ phone, typeSort: { book: lv('title asc') } }) },
    { vault: displayOverlay(), tabs: [[ZANR, 'Title: Z → A']], ui: uiWith({ phone: { [tabKey('book', ZANR)]: lv('title desc') } }) },
  ];
  for (const [ri, run] of runs.entries()) {
    const p = ri === 0 ? page : await browser.newPage();
    const core = await startPhone(p, { route: 'type/book', vault: run.vault, uiState: run.ui });
    const before = await fileStateOf(core);
    for (const [t, line] of run.tabs) {
      const how = t || 'All Books';
      if (t) await selectTabByTap(p, t);
      else await tap(p, main(p).locator('[role="tab"][data-view-tab=""]'), 'All Books');
      assert.equal(await lineIs(p, line), line, `${how}: the sort line (the one control that replaces the sort button) shows the phone sort`);
      const gone: [string, Locator][] = [
        ['Type settings', main(p).getByRole('button', { name: 'Type settings' })], ['New Book', main(p).getByRole('button', { name: /^New Book/ })],
        ['Add view', main(p).locator('button[data-command="views.new"]')], ['View actions', p.getByRole('button', { name: 'View actions' }).or(main(p).locator('[data-command="views.menu"]'))],
        ['Filter Books…', main(p).getByRole('searchbox', { name: 'Filter Books…' })], ['Filter by tag', main(p).getByRole('button', { name: 'Filter by tag' })],
        ['the desktop sort button', main(p).locator('button[data-command="sort.open"]')], ['Columns', main(p).locator('[data-command="view.columns"]')],
        ['column resize separators', main(p).locator('[role="separator"]')], ['Lanes', main(p).locator('[data-command="board.switchLanes"]')],
        ['lane grips', main(p).locator('[data-command="board.laneDrag"]')], ['+ in lanes', main(p).locator('[data-command="board.newIn"]')],
        ['card More actions', main(p).getByRole('button', { name: /^More actions for / })], ['Restore', main(p).getByRole('button', { name: 'Restore' })],
        ['Remove from Books page', main(p).getByRole('button', { name: 'Remove from Books page' })],
      ];
      for (const [what, loc] of gone) assert.equal(await loc.count(), 0, `${how}: no ${what}`);
      const ths = await panelOf(p).getByRole('columnheader').evaluateAll((hs) => hs.map((h) => ({ tag: h.tagName, role: h.getAttribute('role'), click: typeof (h as HTMLElement).onclick === 'function' })));
      assert.ok(ths.every((h) => h.tag === 'TH' && h.role !== 'button' && !h.click), `${how}: headers are th without role="button" or a click handler`);
      if (ths.length) {
        const rowsBefore = await panelRows(p);
        const n = await callCount(core);
        await panelOf(p).getByRole('columnheader').nth(Math.min(1, ths.length - 1)).click({ force: true });
        await sleep(300);
        assert.deepEqual(await panelRows(p), rowsBefore, `${how}: a header tap sorts nothing`);
        await noSet(core, n, `${how}: a header tap`);
      }
      const reg = await registry(p);
      const writes = [...reg].filter((id) => id === 'sort.addLevel' || /^(display|group|columns)\./.test(id) || /^views\.(move|new|menu|remove|edit|useQuery)/.test(id) || id === 'board.switchLanes' || /^sort\.(?!.*phone)/.test(id));
      assert.deepEqual(writes, [], `${how}: the registry lists none of R191's, R199's and R227's write commands`);
      // the flow: the sheet opens and the order of level 1 flips
      await openSheet(p);
      const o = (await sheetLevels(p))[0]?.[1] ?? '';
      await choose(p, orderAt(p, 0), o.endsWith('Z → A') ? 'A → Z' : 'Z → A', `${how}: level 1's order`);
      await tap(p, sheetButton(sortSheet(p), 'Close'), 'Close');
    }
    const w = (await core.calls()).filter((c) => WRITE_COMMANDS.includes(c.cmd) || /^(query|type)_(apply|create|patch|rename|trash|restore|duplicate|revert|delete)/.test(c.cmd)).map((c) => c.cmd);
    assert.deepEqual(w, [], 'none of android-phone\'s write calls');
    await assertZeroWrites(core, before, `run ${ri + 1}`);
    const now = await core.files();
    assert.deepEqual(Object.keys(now).filter((k) => /^\.tegg\/(queries|types)\//.test(k) && now[k] !== before.files[k]), [], '.tegg/queries/ and .tegg/types/ untouched');
    if (p !== page) await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-26 (L5p; L5)

test('fr_sto_07_ac26_phone_view_sort_stays_in_private_storage', async ({ page, browser }) => {
  const sortOf = { [P26_KEY]: lv('title desc') };
  const core = await startPhone(page, { route: 'type/book', vault: displayOverlay(), uiState: uiWith({ phone: sortOf }) });
  const before = await fileStateOf(core);
  let n = await callCount(core);
  await selectTabByTap(page, P26);
  assert.equal(await lineIs(page, 'Title: Z → A'), 'Title: Z → A', 'the phone sort is in force on Přečtené 2026');
  const sets1 = await eventually(() => uiSets(core, n), (s) => s.length > 0, 2000);
  assert.ok(sets1.length > 0 && sets1.every((s) => JSON.stringify(s?.phoneViewSort) === JSON.stringify(sortOf)), 'selecting a tab (typeViews.lastTab) keeps phoneViewSort');
  assert.equal(sets1.at(-1)?.typeViews?.lastTab?.book, nfc(P26), 'the tab is remembered');
  n = await callCount(core);
  await selectTabByTap(page, ZANR);
  await tap(page, groupChevron(panelOf(page), 'option:Poezie'), 'fold Poezie');
  await eventually(async () => (await groupsIn(panelOf(page))).find((g) => g.id === 'option:Poezie')?.folded ?? false, (f) => f, 2000);
  const sets2 = await eventually(() => uiSets(core, n), (s) => s.some((x) => /option:Poezie/.test(JSON.stringify(x?.usageFolded ?? {}))), 2000);
  assert.ok(sets2.some((x) => /option:Poezie/.test(JSON.stringify(x?.usageFolded ?? {}))), 'the fold is stored (usageFolded)');
  assert.ok(sets2.every((s) => JSON.stringify(s?.phoneViewSort) === JSON.stringify(sortOf)), 'folding keeps phoneViewSort');
  assert.deepEqual((await stored(core))?.phoneViewSort, sortOf, 'phoneViewSort unchanged');
  await assertZeroWrites(core, before, 'tab and fold');

  // L5, the desktop: the same ui-state, Přečtené 2026 as before AND-7
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { route: 'type/book', uiState: uiWith({ phone: sortOf }) });
  await (await must(desk.getByRole('main').locator(`[role="tab"][data-view-tab="${P26}"]`), 'desktop: the tab')).click();
  const rows = await eventually(() => desk.getByRole('main').locator('div[role="tabpanel"] [data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC').split('/').pop()!.replace(/\.md$/, ''))), (x) => x.length === 8, 3000);
  assert.deepEqual(rows, P26_ROWS.map(nfc), 'desktop: R193\'s order');
  const btn = flat(await (await must(desk.getByRole('main').locator('button[data-command="sort.open"]'), 'desktop: the sort button')).innerText()).replace(/\s+/g, '');
  assert.equal(btn, 'Finished↓+2', 'desktop: the sort button Finished ↓ +2');
  await context.close();
});
