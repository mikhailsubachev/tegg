// Slice AND-7, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-views.md
// - FR-QRY-05 AC-59 (a List tab is link chips), AC-60 (query pages and blocks draw Lists as chips), AC-61 (a Table
//   follows the phone's sort), AC-62 (cards and grouped rows follow the sort, lanes and groups keep their order);
// - FR-TAG-06 AC-15 (tag-page rows are link chips);
// - FR-QRY-06 AC-31 (no sort control outside type pages);
// - FR-QRY-09 AC-12 (the sync app's changes show in the phone's order).
// Contract docs/contracts/android-views.md §2 (the sort in force), §3 (the line), §6 (link-chip Lists), §7; android-phone
// §14.1. Fixtures: the base (views/ + new-empty/.tegg + phone/), the overlay views-display/, the runtime List tab,
// views-tasks/, tags/, queries/ (android-views "Fixtures"); runtime writes go into the test's own vault copy only.
// Red-test readings (reported): "with the phone sort X on tab T" is `ui-state.json` seeded before the page opens
// (android-views "Test clock and state"), except FR-QRY-06 AC-31, which first sets the tab's sort in the sheet so the
// test shows the sort in force on the tab and not on the query page; a List row is the `li` holding a result
// (`data-query-result`, D-1819), its chip the first link in it; the desktop chip read for AC-59's look is the desktop's
// List chip `a[data-query-result]` of the overlay's `Podle žánru`; FR-QRY-09 AC-12 (a) also sets `status: Read` (as
// android-phone FR-QRY-09 AC-10's reading), since `Přečtené 2026` lists only Read books.
// Written from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { groupChevron, groupsIn } from './views-display-helpers';
import { P26_ROWS, board, lanes, lanesOf, queriesRow } from './views-helpers';
import { KANBAN, kanbanLanes, overlayVault as tasksOverlay } from './views-tasks-helpers';
import {
  FRAME, SMALL, assertZeroWrites, desktopPage, eventually, fileStateOf, flat, h1Text, isChromium, longPress, main, mainName, menuEntry, must, seen,
  sidewaysOverflow, sleep, startDesktop, startPhone, systemBack, tap, type PhoneHandle,
} from './phone-helpers';
import {
  B, EN_US, P26, P26_KEY, PORADA7, QUERIES_NOW, T123, TAGS_NOW, VYB, ZANR, anySortLine, baseVault, bookFile, callCount, chipLook, chipOf, chipRowProblems,
  displayOverlay, headerCell, headersAre, levelGroups, lineIs, listRows, lv, nfc, noSet, openSheet, orderAt, panelOf, panelRows, queriesVault, rect, registry, rowOf, rowsAre,
  runtimeListVault, selectTabByTap, sheetButton, sortLineButton, sortSheet, swapIn, tabKey, tabs, tagsVault, uiSets, uiWith, choose,
} from './phone-views-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const h1Is = (page: Page, want: string, ms = 3000) => eventually(() => h1Text(page), (t) => t === nfc(want), ms);
const titles = (paths: string[]) => paths.map((p) => nfc(p).split('/').pop()!.replace(/\.md$/, ''));
/** R228's `Podle žánru` groups (cs). */
const ZANR_GROUPS = [
  { id: 'option:Román', rows: ['Čarovná mapa', 'Dům u řeky', 'Mapa bez severu', 'Noční vlak', 'Sto zimních dní', 'Účetní ze Žižkova'] },
  { id: 'option:Detektivka', rows: ['Čtvrtá zima', 'Tiché město', 'Účetní ze Žižkova'] },
  { id: 'option:Poezie', rows: ['Písně z dálky', 'Zahrada v dešti'] },
  { id: 'option:Eseje', rows: ['Kniha o čaji', 'Sto zimních dní', 'Světla přístavu'] },
  { id: 'option:Cestopis', rows: ['Cizí přístavy', 'Čarovná mapa', 'Kniha o horách', 'Šest cest k moři', 'Zápisník z Tater'] },
  { id: 'none', rows: ['Ostrov bez jména'] },
];
const groupsOf = (g: { id: string; rows: string[] }[]) => g.map((x) => ({ id: nfc(x.id), rows: x.rows.map(B) }));
const groupsAre = (scope: Locator, want: { id: string; rows: string[] }[], ms = 3000) =>
  eventually(async () => (await groupsIn(scope)).map((g) => ({ id: g.id, rows: g.rows })), (g) => JSON.stringify(g) === JSON.stringify(groupsOf(want)), ms);
/** AC-61's rows (author asc, title desc). */
const AC61_ROWS = ['Mapa bez severu', 'Cizí přístavy', 'Šest cest k moři', 'Zahrada v dešti', 'Čarovná mapa', 'Kniha o čaji', 'Tiché město', 'Sto zimních dní'];

/** The tab panel's List rows' chips: each a link named by the title, and the row holding nothing else. */
async function chipsOnly(scope: Locator, want: string[], how: string) {
  const rows = await eventually(() => listRows(scope), (r) => r.length === want.length, 3000);
  assert.deepEqual(rows.map((r) => r.path), want.map(nfc), `${how}: one listitem per result, in order`);
  for (const r of rows) {
    const title = titles([r.path])[0];
    assert.deepEqual(r.links, [title], `${how}: ${title}: the row holds one link, named by the title`);
    assert.equal(r.text, title, `${how}: ${title}: the chip shows the title and nothing else (no author, rating or date line)`);
  }
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-59

test('fr_qry_05_ac59_list_tab_is_link_chips', async ({ page, browser }) => {
  // the desktop's chip of Noční vlak in the same theme (L5 read in the same test)
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { route: 'type/book', vault: displayOverlay(), uiState: uiWith() });
  await (await must(desk.getByRole('main').locator(`[role="tab"][data-view-tab="${ZANR}"]`), 'desktop: the tab Podle žánru')).click();
  const deskChip = desk.getByRole('main').locator(`a[data-query-result="${B('Noční vlak')}"]`).first();
  await must(deskChip, 'desktop: the List chip of Noční vlak');
  const deskLook = await chipLook(deskChip);
  const deskIcon = await deskChip.getAttribute('data-icon');
  await context.close();

  for (const vp of [FRAME, SMALL]) {
    const how = `${vp.width} × ${vp.height}`;
    const p = vp === FRAME ? page : await browser.newPage();
    const core = await startPhone(p, { route: 'type/book', vault: displayOverlay(), viewport: vp });
    const before = await fileStateOf(core);
    await selectTabByTap(p, ZANR);
    const panel = panelOf(p);
    assert.deepEqual(await groupsAre(panel, ZANR_GROUPS), groupsOf(ZANR_GROUPS), `${how}: R228's groups in R228's order`);
    for (const g of ZANR_GROUPS) {
      const head = await must(panel.locator(`.group-header[data-group-id="${nfc(g.id)}"]`), `${how}: the header of ${g.id}`);
      assert.ok(await seen(head.getByRole('button'), 500), `${how}: ${g.id}: its header has its chevron button (R225)`);
    }
    // every result: one listitem holding one link chip (Book's icon, the title, nothing else)
    const rows = await listRows(panel);
    assert.equal(rows.length, 20, `${how}: 20 rows for 17 books`);
    for (const r of rows) {
      const title = titles([r.path])[0];
      assert.deepEqual(r.links, [title], `${how}: ${title}: one link, named by the title`);
      assert.equal(r.text, title, `${how}: ${title}: nothing but the title (no author, rating or date line)`);
    }
    const chip = chipOf(panel, B('Noční vlak'));
    await must(chip, `${how}: the chip of Noční vlak`);
    assert.equal(await chip.getAttribute('data-icon'), deskIcon ?? 'book', `${how}: Book's icon, as the desktop chip`);
    assert.deepEqual(await chipLook(chip), deskLook, `${how}: the desktop List chip's look (radius, background, padding, font)`);
    const row = rowOf(panel, B('Noční vlak'));
    const rr = await rect(row);
    const cr = await rect(chip);
    assert.ok(rr && cr && cr.width < rr.width / 2, `${how}: Noční vlak's chip is narrower than half its row (${cr?.width} of ${rr?.width})`);
    assert.deepEqual(await chipRowProblems(panel, how), [], `${how}: rows ≥ 48 px, chips as wide as their content, no row background or divider`);
    // folding works and is stored in usageFolded
    const n = await callCount(core);
    await tap(p, groupChevron(panel, 'option:Poezie'), `${how}: the chevron of Poezie`);
    assert.equal(await eventually(async () => (await groupsIn(panel)).find((g) => g.id === 'option:Poezie')?.folded ?? false, (f) => f, 2000), true, `${how}: Poezie folds`);
    const sets = await eventually(() => uiSets(core, n), (s) => s.length > 0, 2000);
    assert.ok(sets.length > 0 && /option:Poezie/.test(JSON.stringify(sets.at(-1)?.usageFolded ?? {})), `${how}: the fold is stored in usageFolded (private storage)`);
    await tap(p, groupChevron(panel, 'option:Poezie'), `${how}: the chevron of Poezie again`);
    // a tap on the row beside the chip opens the object, with one history entry (the row in view, clear of the app bar)
    await row.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const r2 = await rect(row);
    const c2 = await rect(chip);
    assert.ok(r2 && c2 && r2.right - c2.right > 24, `${how}: free space beside the chip`);
    await p.touchscreen.tap(r2!.right - 12, r2!.top + r2!.height / 2);
    assert.equal(await eventually(() => mainName(p), (x) => x === 'Noční vlak', 3000), 'Noční vlak', `${how}: a tap on the row beside the chip opens note/Books/Noční vlak.md`);
    assert.equal(await systemBack(p), 'handled', `${how}: Back`);
    assert.equal(await h1Is(p, 'Books'), 'Books', `${how}: one Back returns to the type page (one history entry)`);
    // a tap on the chip opens it; a long press does nothing
    await tap(p, chipOf(panelOf(p), B('Noční vlak')), `${how}: the chip`);
    assert.equal(await eventually(() => mainName(p), (x) => x === 'Noční vlak', 3000), 'Noční vlak', `${how}: a tap on the chip opens it`);
    await systemBack(p);
    await h1Is(p, 'Books');
    const c3 = await rect(chipOf(panelOf(p), B('Noční vlak')));
    await longPress(p, { x: c3!.x + c3!.width / 2, y: c3!.y + c3!.height / 2 }, 800);
    await sleep(400);
    assert.equal(await h1Text(p), 'Books', `${how}: a long press opens nothing`);
    assert.equal(await p.getByRole('menu').count() + await p.getByRole('dialog').count(), 0, `${how}: a long press shows no menu or sheet (RA12)`);
    await assertZeroWrites(core, before, `${how}: Podle žánru`);
    if (p !== page) await p.close();
  }

  // the runtime List tab: Výborné knihy as three chips, at both sizes
  for (const vp of [FRAME, SMALL]) {
    const p = await browser.newPage();
    const core = await startPhone(p, { route: 'type/book', vault: runtimeListVault(), viewport: vp });
    const before = await fileStateOf(core);
    await selectTabByTap(p, VYB);
    await chipsOnly(panelOf(p), ['Cizí přístavy', 'Čarovná mapa', 'Mapa bez severu'].map(B), `runtime List, ${vp.width} px`);
    assert.deepEqual(await chipRowProblems(panelOf(p), `runtime List, ${vp.width} px`), [], 'the look and target rules');
    await assertZeroWrites(core, before, 'the runtime List tab');
    await p.close();
  }

  // a 120-character Czech title wraps inside its row, no sideways scroll at 360 px
  const long = 'Příliš žluťoučký kůň úpěl ďábelské ódy, když se večer vracel přes louku k řece, kde čekala loďka s vesly z javorového dřeva';
  const title = long.slice(0, 120);
  assert.equal([...title].length, 120, 'setup: a 120-character title');
  const p = await browser.newPage();
  const core = await startPhone(p, { route: 'type/book', viewport: SMALL, vault: runtimeListVault((f) => { f[B(title)] = bookFile({ id: '01JB5V0000000000000000AND7', title, rating: 'Excellent', status: 'Read' }); }) });
  const before = await fileStateOf(core);
  await selectTabByTap(p, VYB);
  const ch = chipOf(panelOf(p), B(title));
  await must(ch, 'the long title\'s chip');
  const lh = await ch.evaluate((e) => parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.2);
  const cr = await rect(ch);
  const rr = await rect(rowOf(panelOf(p), B(title)));
  assert.ok(cr && cr.height >= lh * 1.8, `the title wraps (chip ${cr?.height} px, line ${lh} px)`);
  assert.ok(cr && rr && cr.right <= rr.right + 0.5 && rr.right <= SMALL.width + 0.5, 'inside its row and the page');
  const so = await sidewaysOverflow(p);
  assert.ok(so.scrollWidth <= so.innerWidth, `no sideways scroll of the page (${so.scrollWidth} > ${so.innerWidth}: ${so.offenders.join(', ')})`);
  await assertZeroWrites(core, before, 'the long title');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-60

test('fr_qry_05_ac60_query_lists_are_link_chips', async ({ page, browser }) => {
  // the desktop's chips for the icons and the Task chip's content
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { route: 'query/Knihy a autoři', uiState: uiWith() });
  const deskIcons = await eventually(() => desk.getByRole('main').locator('a[data-query-result]').evaluateAll((as) => as.map((a) => [(a.getAttribute('data-query-result') ?? '').normalize('NFC'), a.getAttribute('data-icon') ?? ''])), (x) => x.length > 0, 5000);
  await startDesktop(desk, { route: `note/${PORADA7}`, vault: queriesVault(), now: QUERIES_NOW, uiState: uiWith() });
  const deskTasks: string[] = [];
  for (const t of T123) deskTasks.push(flat(await (await must(desk.getByRole('main').locator(`a[data-query-result="${nfc(t)}"]`).first(), `desktop: ${t}`, 8000)).innerText()));
  await context.close();
  assert.ok(new Set(deskIcons.map(([, i]) => i)).size >= 2, 'setup: the desktop draws Book and Autor chips with their own icons');

  // query/Autoři: 5 chips with Autor's icon
  let core = await startPhone(page, { route: 'query/Autoři' });
  let before = await fileStateOf(core);
  const autori = ['Eva Lindová', 'Jana Brázdová', 'Lucie Horká', 'Marek Sova', 'Tomáš Rybář'].map((n) => `Autoři/${nfc(n)}.md`);
  await chipsOnly(main(page), autori, 'query/Autoři');
  const autorIcon = deskIcons.find(([p]) => p.startsWith('Autoři/'))?.[1] ?? '';
  for (const a of autori) assert.equal(await chipOf(main(page), a).getAttribute('data-icon'), autorIcon, `query/Autoři: ${a} has Autor's icon`);
  assert.deepEqual(await chipRowProblems(main(page), 'query/Autoři'), [], 'query/Autoři: the look and target rules');
  await tap(page, chipOf(main(page), autori[0]), 'Eva Lindová');
  assert.equal(await eventually(() => mainName(page), (n) => n === 'Eva Lindová', 3000), 'Eva Lindová', 'a tap opens the object');
  await assertZeroWrites(core, before, 'query/Autoři');

  // query/Knihy a autoři: each chip with its own type's icon
  let p = await browser.newPage();
  core = await startPhone(p, { route: 'query/Knihy a autoři' });
  before = await fileStateOf(core);
  await eventually(() => listRows(main(p)), (r) => r.length === deskIcons.length, 3000);
  const got = await Promise.all(deskIcons.map(async ([path]) => [path, (await chipOf(main(p), path).getAttribute('data-icon').catch(() => null)) ?? ''] as [string, string]));
  assert.deepEqual(got, deskIcons, 'query/Knihy a autoři: each chip with its own type icon (Book and Autor), as the desktop');
  assert.deepEqual(await chipRowProblems(main(p), 'query/Knihy a autoři'), [], 'query/Knihy a autoři: the look and target rules');
  await assertZeroWrites(core, before, 'query/Knihy a autoři');
  await p.close();

  // Čtení, block 3: Mapa bez severu and Noční vlak as chips inside the block
  p = await browser.newPage();
  core = await startPhone(p, { route: 'note/Pages/Čtení 2026.md' });
  before = await fileStateOf(core);
  const blocks = main(p).locator('figure[data-query-block]');
  assert.equal(await eventually(() => blocks.count(), (n) => n === 3, 5000), 3, 'Čtení: three query blocks');
  await chipsOnly(blocks.nth(2), [B('Mapa bez severu'), B('Noční vlak')], 'Čtení block 3');
  assert.deepEqual(await chipRowProblems(blocks.nth(2), 'Čtení block 3'), [], 'Čtení block 3: the look and target rules');
  await rowOf(blocks.nth(2), B('Noční vlak')).evaluate((e) => e.scrollIntoView({ block: 'center' }));
  const r = await rect(rowOf(blocks.nth(2), B('Noční vlak')));
  await p.touchscreen.tap(r!.right - 12, r!.top + r!.height / 2);
  assert.equal(await eventually(() => mainName(p), (n) => n === 'Noční vlak', 3000), 'Noční vlak', 'a tap on the row opens it');
  await assertZeroWrites(core, before, 'Čtení');
  await p.close();

  // Porada 7: T1, T2, T3 as the desktop's Task chips (box aria-disabled, title, due date, status; AP-2722)
  p = await browser.newPage();
  core = await startPhone(p, { route: `note/${PORADA7}`, vault: queriesVault(), now: QUERIES_NOW });
  before = await fileStateOf(core);
  const first = main(p).locator('figure[data-query-block]').first();
  const rows = await eventually(() => listRows(first), (x) => x.length === 3, 8000);
  assert.deepEqual(rows.map((x) => x.path), T123.map(nfc), 'Porada 7, block 1: T1, T2, T3');
  for (const [i, t] of T123.entries()) {
    assert.equal(flat(await chipOf(first, t).innerText()), deskTasks[i], `${t}: the desktop Task chip's content (title, due date, status)`);
    const box = rowOf(first, t).getByRole('checkbox');
    await must(box, `${t}: the task box`);
    assert.equal(await box.first().getAttribute('aria-disabled'), 'true', `${t}: the box is aria-disabled`);
  }
  assert.deepEqual(await chipRowProblems(first, 'Porada 7'), [], 'Porada 7: the look and target rules');
  await assertZeroWrites(core, before, 'Porada 7');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-61

test('fr_qry_05_ac61_table_follows_the_phone_sort', async ({ page, browser }) => {
  const seeded = uiWith({ phone: { [P26_KEY]: lv('author asc, title desc') } });
  for (const region of ['cs', 'en-US'] as const) {
    const p = region === 'cs' ? page : await browser.newPage();
    const core = await startPhone(p, { route: 'type/book', uiState: seeded, ...(region === 'en-US' ? EN_US : {}) });
    const before = await fileStateOf(core);
    await selectTabByTap(p, P26);
    assert.deepEqual(await rowsAre(p, AC61_ROWS), AC61_ROWS.map(nfc), `${region}: the rows by Author ↑, then Title ↓`);
    assert.deepEqual(await headersAre(p, ['Title ↓²', 'Author ↑¹', 'Rating', 'Finished']), ['Title ↓²', 'Author ↑¹', 'Rating', 'Finished'], `${region}: the header markers`);
    if (region === 'en-US') { await p.close(); continue; }
    const sorts = await panelOf(p).getByRole('columnheader').evaluateAll((hs) => hs.map((h) => h.getAttribute('aria-sort')));
    assert.deepEqual(sorts, [null, 'ascending', null, null], 'aria-sort="ascending" on Author only');
    const desc = await headerCell(p, 'Title').first().evaluate((e) => {
      const ids = (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
      return (e.getAttribute('aria-description') ?? ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim();
    });
    assert.equal(desc, 'Sort level 2, descending', 'Title is described "Sort level 2, descending"');
    for (const c of ['Rating', 'Finished']) {
      const d = await headerCell(p, c).first().evaluate((e) => (e.getAttribute('aria-description') ?? '') + (e.getAttribute('aria-describedby') ?? ''));
      assert.equal(d, '', `${c}: no marker description`);
    }
    assert.equal(await lineIs(p, 'Author: A → Z +1'), 'Author: A → Z +1', 'the line');
    // a tap and a long press on each header change nothing
    const n = await callCount(core);
    for (let i = 0; i < 4; i++) {
      const h = panelOf(p).getByRole('columnheader').nth(i);
      await h.click({ force: true });
      const r = await rect(h);
      await longPress(p, { x: r!.x + r!.width / 2, y: r!.y + r!.height / 2 }, 800);
      await sleep(200);
      if (await p.getByRole('menu').count()) await p.keyboard.press('Escape');
    }
    assert.deepEqual(await panelRows(p), AC61_ROWS.map(nfc), 'headers change nothing: the same rows');
    await noSet(core, n, 'header taps and long presses');
    assert.equal(await p.getByRole('menu').count(), 0, 'no menu');
    // Title stays sticky (android-phone FR-TYP-09 AC-38)
    const sticky = await panelOf(p).getByRole('table').first().evaluate(async (root) => {
      const all = [root, ...root.querySelectorAll('*')] as HTMLElement[];
      const c = [root.parentElement as HTMLElement, ...all].find((x) => x && x.scrollWidth > x.clientWidth + 1 && /(auto|scroll)/.test(getComputedStyle(x).overflowX));
      if (!c) return null;
      c.scrollLeft = 300;
      await new Promise((r) => setTimeout(r, 150));
      const th = root.querySelector('[role="columnheader"], th') as HTMLElement;
      const out = { scrolled: c.scrollLeft, cont: c.getBoundingClientRect().left, title: th.getBoundingClientRect().left };
      c.scrollLeft = 0;
      return out;
    }).catch(() => null);
    assert.ok(sticky && sticky.scrolled > 0 && Math.abs(sticky.title - sticky.cont) <= 1, `Title stays sticky (${JSON.stringify(sticky)})`);
    await p.locator(`[data-query-result="${B('Kniha o čaji')}"]`).first().locator('td').first().click();
    assert.equal(await eventually(() => mainName(p), (x) => x === 'Kniha o čaji', 3000), 'Kniha o čaji', 'a tap on a row opens it');
    await assertZeroWrites(core, before, 'Přečtené 2026 under the phone sort');
  }
  // query/Přečtené 2026 and Čtení's block 1 keep R193's order
  const q = await browser.newPage();
  await startPhone(q, { route: 'query/Přečtené 2026', uiState: seeded });
  const qr = await eventually(() => main(q).locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC'))), (x) => x.length === 8, 3000);
  assert.deepEqual(titles(qr), P26_ROWS.map(nfc), 'query/Přečtené 2026 shows R193\'s order');
  await q.close();
  const c = await browser.newPage();
  await startPhone(c, { route: 'note/Pages/Čtení 2026.md', uiState: seeded });
  const b1 = main(c).locator('figure[data-query-block]').first();
  const br = await eventually(() => b1.locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC'))), (x) => x.length === 8, 5000);
  assert.deepEqual(titles(br), P26_ROWS.map(nfc), 'Čtení\'s block 1 shows R193\'s order');
  await c.close();
});

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-62

test('fr_qry_05_ac62_cards_follow_the_sort_lanes_keep_their_order', async ({ page, browser }) => {
  // the base's Rozečtené with title desc
  let core: PhoneHandle = await startPhone(page, { route: 'type/book', uiState: uiWith({ phone: { [tabKey('book', 'Rozečtené')]: lv('title desc') } }) });
  let before = await fileStateOf(core);
  await selectTabByTap(page, 'Rozečtené');
  const b = await must(board(page, 'Rozečtené'), 'the Rozečtené board');
  const want = [
    { id: 'option:Reading', cards: ['Účetní ze Žižkova', 'Světla přístavu', 'Noční vlak'] },
    { id: 'option:To read', cards: ['Kniha o horách', 'Dům u řeky'] },
    { id: 'option:Read', cards: [] as string[] },
  ];
  const l = await eventually(async () => (await lanes(b)).map((x) => ({ id: x.id, cards: x.cards })), (x) => JSON.stringify(x) === JSON.stringify(lanesOf(want)), 3000);
  assert.deepEqual(l, lanesOf(want), 'the lanes keep R193\'s order and counts; the cards follow Title ↓');
  assert.equal((await lanes(b))[2]?.excluded, true, 'Read is still hatched');
  await must(b.locator('section[data-lane="option:Read"]').getByText('Not in this view'), 'Read: Not in this view');
  assert.equal(await lineIs(page, 'Title: Z → A'), 'Title: Z → A', 'the line');
  assert.equal(await b.locator('[draggable="true"], [data-command="board.laneDrag"]').count(), 0, 'no lane or card can be dragged');
  await assertZeroWrites(core, before, 'Rozečtené');

  // the overlay: Výborné knihy (a Table grouped by Author) and Podle žánru (a List grouped by Genres) with title desc
  for (const region of ['cs', 'en-US'] as const) {
    const p = await browser.newPage();
    core = await startPhone(p, {
      route: 'type/book', vault: displayOverlay(), ...(region === 'en-US' ? EN_US : {}),
      uiState: uiWith({ phone: { [tabKey('book', VYB)]: lv('title desc'), [tabKey('book', ZANR)]: lv('title desc') } }),
    });
    before = await fileStateOf(core);
    if (region === 'cs') {
      await selectTabByTap(p, VYB);
      const vyb = [{ id: `relation:Autoři/${nfc('Lucie Horká')}.md`, rows: ['Čarovná mapa'] }, { id: `relation:Autoři/${nfc('Eva Lindová')}.md`, rows: ['Mapa bez severu', 'Cizí přístavy'] }];
      assert.deepEqual(await groupsAre(panelOf(p), vyb), groupsOf(vyb), 'Výborné knihy: Lucie Horká first (lane_order), the rows by Title ↓');
    }
    await selectTabByTap(p, ZANR);
    const groups = await eventually(async () => (await groupsIn(panelOf(p))).map((g) => ({ id: g.id, rows: g.rows })), (g) => g.length === ZANR_GROUPS.length, 3000);
    assert.deepEqual(groups.map((g) => g.id), ZANR_GROUPS.map((g) => nfc(g.id)), `${region}: Podle žánru keeps R228's group order`);
    const roman = ['Účetní ze Žižkova', 'Sto zimních dní', 'Noční vlak', 'Mapa bez severu', 'Dům u řeky', 'Čarovná mapa'];
    const cestopis = region === 'cs'
      ? ['Zápisník z Tater', 'Šest cest k moři', 'Kniha o horách', 'Čarovná mapa', 'Cizí přístavy']
      : ['Zápisník z Tater', 'Šest cest k moři', 'Kniha o horách', 'Cizí přístavy', 'Čarovná mapa'];
    await eventually(async () => (await groupsIn(panelOf(p))).find((g) => g.id === 'option:Román')?.rows, (r) => JSON.stringify(r) === JSON.stringify(roman.map(B)), 2000);
    const now = await groupsIn(panelOf(p));
    assert.deepEqual(now.find((g) => g.id === 'option:Román')?.rows, roman.map(B), `${region}: Román by Title ↓`);
    assert.deepEqual(now.find((g) => g.id === 'option:Cestopis')?.rows, cestopis.map(B), `${region}: Cestopis by Title ↓`);
    await assertZeroWrites(core, before, `overlay (${region})`);
    await p.close();
  }

  // views-tasks: type/task › Kanban with title asc
  const tv = tasksOverlay();
  const titleOf = (path: string) => nfc(/^title: (.*)$/m.exec(tv.files[nfc(path)] ?? '')?.[1]?.replace(/^"|"$/g, '') ?? path.split('/').pop()!.replace(/\.md$/, ''));
  const coll = new Intl.Collator('cs');
  const kanban = kanbanLanes().map((x) => ({ id: nfc(x.id), cards: [...x.cards].map(nfc).sort((a, z) => coll.compare(titleOf(a), titleOf(z)) || (a < z ? -1 : 1)) }));
  const p = await browser.newPage();
  core = await startPhone(p, { route: 'type/task', vault: tv, now: '2026-10-14T12:00:00+02:00', uiState: uiWith({ phone: { [tabKey('task', KANBAN)]: lv('title asc') } }) });
  before = await fileStateOf(core);
  await selectTabByTap(p, KANBAN);
  const kb = await must(board(p, KANBAN), 'the Kanban board');
  const got = await eventually(async () => (await lanes(kb)).map((x) => ({ id: x.id, cards: x.cards })), (x) => JSON.stringify(x) === JSON.stringify(kanban), 3000);
  assert.deepEqual(got, kanban, 'R208\'s lanes in R208\'s order, each lane\'s cards by title (cs)');
  assert.equal(await kb.locator('[draggable="true"], [data-command="board.laneDrag"]').count(), 0, 'nothing can be dragged');
  if (isChromium(p)) {
    const s = await kb.evaluate((e) => { const all = [e, ...e.querySelectorAll('*')] as HTMLElement[]; return all.some((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowX) && x.scrollWidth > x.clientWidth + 1); });
    assert.ok(s, 'the lane row still scrolls sideways');
  }
  await assertZeroWrites(core, before, 'Kanban');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-TAG-06 AC-15

test('fr_tag_06_ac15_tag_page_rows_are_link_chips', async ({ page, browser }) => {
  const route = `tag/${encodeURIComponent('účty')}`;
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { vault: tagsVault(), route, now: TAGS_NOW });
  const paths = (p: Page) => p.getByRole('main').locator('[data-path]').evaluateAll((rs) => rs.map((r) => (r.getAttribute('data-path') ?? '').normalize('NFC')));
  const want = await eventually(() => paths(desk), (x) => x.length === 6, 3000);
  await context.close();
  for (const vp of [FRAME, SMALL]) {
    const p = vp === FRAME ? page : await browser.newPage();
    const core = await startPhone(p, { vault: tagsVault(), route, now: TAGS_NOW, viewport: vp });
    const before = await fileStateOf(core);
    assert.deepEqual(await eventually(() => paths(p), (x) => x.length === 6, 3000), want, `${vp.width} px: the 6 objects in android-phone FR-TAG-06 AC-14's order`);
    const probe = await main(p).locator('[data-path]').evaluateAll((rs) => rs.map((r) => {
      const links = [...r.querySelectorAll('a, [role="link"]')] as HTMLElement[];
      const box = r.getBoundingClientRect();
      const first = links[0]?.getBoundingClientRect();
      return {
        path: (r.getAttribute('data-path') ?? '').normalize('NFC'), height: box.height, width: box.width, right: box.right,
        first: links[0] ? (links[0].getAttribute('aria-label') ?? links[0].innerText).replace(/\s+/g, ' ').trim().normalize('NFC') : '', firstWidth: first?.width ?? 0,
        tags: links.slice(1).map((a) => ({ name: (a.innerText ?? '').trim(), right: a.getBoundingClientRect().right })),
      };
    }));
    for (const r of probe) {
      const title = r.path.split('/').pop()!.replace(/\.md$/, '');
      assert.ok(r.height >= 48 - 0.5, `${vp.width} px: ${title}: the row is at least 48 px high`);
      assert.ok(!r.first.startsWith('#') && r.first.includes(title), `${vp.width} px: ${title}: the row starts with the object's link chip (${r.first})`);
      assert.ok(r.firstWidth > 0 && r.firstWidth < r.width - 1, `${vp.width} px: ${title}: the chip is as wide as its content, not the row (${r.firstWidth} of ${r.width})`);
      for (const t of r.tags) {
        assert.match(t.name, /^#/, `${vp.width} px: ${title}: the other links are tag chips`);
        assert.ok(t.right <= r.right + 0.5, `${vp.width} px: ${title}: the tag chip ${t.name} wraps inside the row`);
      }
    }
    if (vp === SMALL) {
      const so = await sidewaysOverflow(p);
      assert.ok(so.scrollWidth <= so.innerWidth, `360 px: no sideways scroll (${so.offenders.join(', ')})`);
    }
    assert.equal(await anySortLine(p).count(), 0, `${vp.width} px: no sort line`);
    assert.equal(await main(p).locator('[aria-haspopup="dialog"]').count(), 0, `${vp.width} px: no sort control`);
    if (vp === FRAME) {
      // a tap on a tag chip opens its tag page; a tap on the row's free space opens the object
      const withTag = probe.find((r) => r.tags.length > 0);
      if (withTag) {
        const chip = main(p).locator(`[data-path="${withTag.path}"]`).getByRole('link', { name: /^#/ }).first();
        const tagName = flat(await chip.innerText());
        await tap(p, chip, `the tag chip ${tagName}`);
        assert.equal(await h1Is(p, tagName), nfc(tagName), 'a tag chip opens that tag\'s page');
        await systemBack(p);
        await h1Is(p, '#účty');
      }
      const row = main(p).locator(`[data-path="${want[0]}"]`).first();
      const rr = await rect(row);
      await p.touchscreen.tap(rr!.right - 6, rr!.bottom - 6);
      const t0 = want[0].split('/').pop()!.replace(/\.md$/, '');
      assert.equal(await eventually(() => mainName(p), (n) => n === t0, 3000), t0, 'a tap on the row\'s free space opens the object');
    }
    await assertZeroWrites(core, before, `tag/účty at ${vp.width} px`);
    if (p !== page) await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-06 AC-31

test('fr_qry_06_ac31_no_sort_on_query_pages_and_blocks', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  // the phone sort `title desc` on the tab Přečtené 2026, set in the sheet: Remove level 1 twice, then Z → A
  await selectTabByTap(page, P26);
  const s = await openSheet(page);
  await tap(page, sheetButton(s, 'Remove sort level 1'), 'Remove sort level 1');
  await eventually(() => levelGroups(page).count(), (n) => n === 2, 1500);
  await tap(page, sheetButton(s, 'Remove sort level 1'), 'Remove sort level 1 again');
  await eventually(() => levelGroups(page).count(), (n) => n === 1, 1500);
  await choose(page, orderAt(page, 0), 'Z → A', 'Order on Title');
  assert.deepEqual((await core.uiState() as any)?.phoneViewSort?.[P26_KEY], lv('title desc'), 'setup: the tab\'s phone sort is title desc');
  await tap(page, sheetButton(s, 'Close'), 'Close');
  // the query page: R193's rows and headers, the view-only line as text
  const desc = ['Zahrada v dešti', 'Tiché město', 'Šest cest k moři', 'Sto zimních dní', 'Mapa bez severu', 'Kniha o čaji', 'Čarovná mapa', 'Cizí přístavy'];
  assert.deepEqual(await rowsAre(page, desc), desc.map(nfc), 'setup: the tab shows title desc');
  await menuEntry(page, 'Queries');
  await (await must(queriesRow(page, P26).first(), 'the Queries page row Přečtené 2026')).click();
  assert.equal(await h1Is(page, P26), P26, 'query/Přečtené 2026');
  const rows = await eventually(() => main(page).locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC'))), (x) => x.length === 8, 3000);
  assert.deepEqual(titles(rows), P26_ROWS.map(nfc), 'R193\'s 8 rows in R193\'s order');
  const heads = await main(page).getByRole('columnheader').evaluateAll((hs) => hs.map((h) => (h as HTMLElement).innerText.replace(/\s+/g, ' ').trim()));
  assert.deepEqual(heads, ['Title ↑³', 'Author', 'Rating ↑²', 'Finished ↓¹'], 'R193\'s header markers');
  const line = await must(main(page).locator('p.phone-sort-line'), 'the line is a p');
  assert.equal(flat(await line.innerText()), 'Finished: Newest first +2 · View only on the phone', 'the line (AP-2723)');
  assert.equal(await sortLineButton(page).count(), 0, 'not a button');
  let n = await callCount(core);
  await line.click({ force: true });
  await main(page).getByRole('columnheader').nth(3).click({ force: true });
  await sleep(300);
  assert.equal(await sortSheet(page).count(), 0, 'a tap on the line or a header opens nothing');
  await noSet(core, n, 'query page taps');
  let reg = await registry(page);
  assert.ok(reg.size > 0 && !reg.has('phone.sortView'), 'phone.sortView isn\'t listed on query/<name>');
  await assertZeroWrites(core, before, 'query pages');
  const kept = (await core.uiState()) as any;
  // Čtení's block 1 (a fresh page with the stored ui-state)
  const c = await browser.newPage();
  const cc = await startPhone(c, { route: 'note/Pages/Čtení 2026.md', uiState: kept });
  const cb = await fileStateOf(cc);
  const b1 = main(c).locator('figure[data-query-block]').first();
  const br = await eventually(() => b1.locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC'))), (x) => x.length === 8, 5000);
  assert.deepEqual(titles(br), P26_ROWS.map(nfc), 'Čtení\'s block 1: the same order');
  const head = b1.locator('.query-header').first();
  assert.match(flat(await head.innerText()), /Přečtené 2026.*8|8.*Přečtené 2026/, 'its header has the title and the count');
  assert.equal(await b1.locator('[aria-haspopup="dialog"], .phone-sort-line, button[data-command="sort.open"], [data-command="phone.sortView"]').count(), 0, 'no sort control in the block');
  reg = await registry(c);
  assert.ok(reg.size > 0 && !reg.has('phone.sortView'), 'phone.sortView isn\'t listed on note/<path>');
  await assertZeroWrites(cc, cb, 'Čtení');
  await c.close();
  // query/Autoři and query/Rozečtené
  for (const name of ['Autoři', 'Rozečtené']) {
    const q = await browser.newPage();
    const qc = await startPhone(q, { route: `query/${name}`, uiState: kept });
    n = await callCount(qc);
    await eventually(() => h1Text(q), (t) => t === nfc(name), 3000);
    assert.equal(await sortLineButton(q).count(), 0, `query/${name}: no sort button`);
    if (await seen(anySortLine(q), 300)) await anySortLine(q).first().click({ force: true });
    await sleep(200);
    assert.equal(await sortSheet(q).count(), 0, `query/${name}: no sort sheet`);
    await noSet(qc, n, `query/${name}`);
    await q.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-QRY-09 AC-12

test('fr_qry_09_ac12_live_views_under_the_phone_sort', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('author asc, title desc') } }) });
  await selectTabByTap(page, P26);
  assert.deepEqual(await rowsAre(page, AC61_ROWS), AC61_ROWS.map(nfc), 'setup: AC-61\'s rows');
  const files = await core.files();
  const dum = nfc(B('Dům u řeky'));
  // (a) an external write gives Dům u řeky a 2026 finished date (and status Read): its row lands by AC-61's rule
  await core.setFile(dum, files[dum]!.replace('status: To read', 'status: Read').replace('genres: [Román]\n', 'genres: [Román]\nfinished: 2026-11-10\n'));
  const nine = ['Mapa bez severu', 'Cizí přístavy', 'Šest cest k moři', 'Zahrada v dešti', 'Dům u řeky', 'Čarovná mapa', 'Kniha o čaji', 'Tiché město', 'Sto zimních dní'];
  assert.deepEqual(await rowsAre(page, nine, 2000), nine.map(nfc), '(a) its row is added between Zahrada v dešti and Čarovná mapa within 2 s');
  // (b) an external rewrite of the query's sort keeps the tab's rows and line; the query page shows the new order
  const qf = '.tegg/queries/Přečtené 2026.yml';
  const q = files[nfc(qf)]!;
  const f2: Record<string, string> = { [qf]: q };
  swapIn(f2, qf, 'sort:\n  - { by: finished, order: desc }\n  - { by: rating, order: asc }\n  - { by: title, order: asc }\n', 'sort: { by: title, order: asc }\n');
  await core.setFile(nfc(qf), f2[qf]);
  await sleep(2000);
  assert.deepEqual(await panelRows(page), nine.map(nfc), '(b) the tab keeps its rows');
  assert.equal(await lineIs(page, 'Author: A → Z +1'), 'Author: A → Z +1', '(b) and its line');
  const byTitle = ['Cizí přístavy', 'Čarovná mapa', 'Dům u řeky', 'Kniha o čaji', 'Mapa bez severu', 'Sto zimních dní', 'Šest cest k moři', 'Tiché město', 'Zahrada v dešti'];
  await menuEntry(page, 'Queries');
  await (await must(queriesRow(page, P26).first(), 'the Queries page row Přečtené 2026')).click();
  const qr = await eventually(() => main(page).locator('[data-query-result]').evaluateAll((es) => es.map((e) => (e.getAttribute('data-query-result') ?? '').normalize('NFC'))), (x) => JSON.stringify(titles(x)) === JSON.stringify(byTitle.map(nfc)), 2000);
  assert.deepEqual(titles(qr), byTitle.map(nfc), '(b) query/Přečtené 2026 shows the new title order');
  // query page → Queries page → the Menu page, which Back doesn't leave (D-3153, D-3154); Books from there
  await systemBack(page);
  await systemBack(page);
  await menuEntry(page, 'Books');
  assert.equal(await h1Is(page, 'Books'), 'Books', 'back on type/book');
  await selectTabByTap(page, P26);
  await rowsAre(page, nine);
  await openSheet(page);
  await tap(page, sheetButton(sortSheet(page), 'Clear'), 'Clear');
  assert.deepEqual(await rowsAre(page, byTitle), byTitle.map(nfc), '(b) Clear shows the title order');
  assert.equal(await lineIs(page, 'Title: A → Z'), 'Title: A → Z', '(b) and the line Title: A → Z');
  await tap(page, sheetButton(sortSheet(page), 'Close'), 'Close');
  assert.deepEqual(await core.writesTo(), [], '(a), (b): nothing written by Tegg');
  // (c) the tab leaves book.yml: it goes within 2 s with no ui_state_set; named again, it comes back with its stored sort
  const p = await browser.newPage();
  const seed = await startPhone(p, {
    route: 'type/book', uiState: uiWith({ phone: { [P26_KEY]: lv('author asc, title desc') } }),
    vault: baseVault((f) => { f[dum] = (f[dum] ?? '').replace('status: To read', 'status: Read').replace('genres: [Román]\n', 'genres: [Román]\nfinished: 2026-11-10\n'); }),
  });
  await selectTabByTap(p, P26);
  await rowsAre(p, nine);
  const book = (await seed.files())[nfc(PH_BOOK)]!;
  const n = await callCount(seed);
  await seed.setFile(nfc(PH_BOOK), book.replace('views: [Rozečtené, Přečtené 2026, Výborné knihy]', 'views: [Rozečtené, Výborné knihy]'));
  const gone = await eventually(async () => (await tabNames(p)).includes(nfc(P26)), (x) => !x, 2000);
  assert.equal(gone, false, '(c) the tab is removed within 2 s');
  await noSet(seed, n, '(c) the removal (AP-2728)');
  await seed.setFile(nfc(PH_BOOK), book);
  assert.equal(await eventually(async () => (await tabNames(p)).includes(nfc(P26)), (x) => x, 2000), true, '(c) named again, the tab comes back');
  await selectTabByTap(p, P26);
  assert.deepEqual(await rowsAre(p, nine), nine.map(nfc), '(c) with author asc, title desc');
  assert.deepEqual((await seed.calls()).filter((c) => ['note_write', 'note_create', 'query_apply', 'type_patch'].includes(c.cmd)).map((c) => c.cmd), [], 'no write by Tegg');
  assert.deepEqual(await seed.writesTo(), [], 'nothing written');
  await p.close();
});

const PH_BOOK = '.tegg/types/book.yml';
const tabNames = async (page: Page) => (await tabs(page)).map((x) => nfc(x.name));
