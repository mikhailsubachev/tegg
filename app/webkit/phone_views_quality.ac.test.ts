// Slice AND-7, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-views.md RA39, RA40
// - FR-SYN-06 AC-73 (a sorting tour leaves the vault untouched; T1);
// - FR-UX-03 AC-74 (`Sort this view…` and the sheet's controls are commands; L5p part);
// - FR-UX-08 AC-49 (names, focus and targets in the sheet and the chip Lists);
// - FR-UX-05 AC-43 (the sheet, the choosers and the chips in light and dark; L5p part);
// - NFR-OTH-02 AC-40 (the pseudo-locale on the sheet and a chooser; L5p part).
// Contract docs/contracts/android-views.md §3…§6; android-phone §12.2 (`__TEGG_TEST__.run`, `commands`), §14.1.
// Red-test readings (reported): "a reload" is a fresh page started with the ui-state the fake core stored; the tour's
// visits to `query/<name>` and Čtení are fresh pages with that ui-state; "running a sheet command by id has the tap's
// effect" compares, on two fresh pages, the stored `phoneViewSort`, the sheet's levels and the open listbox; user
// content under the pseudo-locale is what the harness's `unwrappedTexts` skips (`data-user-content`).
// Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { pseudoLocale } from './helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { groupChevron } from './views-display-helpers';
import { KANBAN, overlayVault as tasksOverlay } from './views-tasks-helpers';
import {
  SMALL, assertZeroWrites, controls, eventually, fileStateOf, flat, hitArea, main, must, seen, sleep, startPhone, systemBack, tap, unwrappedTexts, type PhoneHandle,
} from './phone-helpers';
import {
  P26, P26_KEY, ROZ, VYB, ZANR, changedKeys, choose, displayOverlay, headerCell, levelGroups, listboxIn, listRows, lv, nameOf, nfc, openChooser, openSheet, orderAt, orderButtons,
  panelOf, propAt, propButtons, registry, runId, runtimeListVault, selectTabByTap, sheetButton, sheetLevels, sortLineButton, sortSheet, stored, tagsVault, TAGS_NOW, uiSets,
  uiWith,
} from './phone-views-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const allTab = (page: Page) => main(page).locator('[role="tab"][data-view-tab=""]');
const ALLOWED = new Set(['phoneViewSort', 'typeSort', 'typeViews', 'usageFolded']);

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-73

/** Chooses level 1's other order, whatever its property (an option property's orders are `To read first` / …). */
async function otherOrder(p: Page, what: string) {
  const cur = (await sheetLevels(p))[0][1].replace(/^Order: /, '');
  const offered = await openChooser(p, orderAt(p, 0), what).then((l) => l.getByRole('option').allInnerTexts());
  await p.keyboard.press('Escape');
  await eventually(() => listboxIn(sortSheet(p)).count(), (n) => n === 0, 1000);
  await choose(p, orderAt(p, 0), offered.map((o) => o.trim()).find((o) => o !== cur)!, what);
}

test('fr_syn_06_ac73_sorting_on_the_phone_writes_nothing', async ({ browser }) => {
  test.setTimeout(300_000);
  const sets: { how: string; from: any; to: any }[] = [];
  /** Starts a page; on close, records each ui_state_set against the state before it. */
  const visit = async (o: Parameters<typeof startPhone>[1], how: string, body: (p: Page, c: PhoneHandle) => Promise<void>) => {
    const p = await browser.newPage();
    const c = await startPhone(p, o);
    const before = await fileStateOf(c);
    let prev: any = o?.uiState ?? null;
    await body(p, c);
    for (const s of await uiSets(c)) { sets.push({ how, from: prev, to: s }); prev = s; }
    await assertZeroWrites(c, before, how);
    const st = await stored(c);
    await p.close();
    return st;
  };
  const closeWays = async (p: Page) => {
    await tap(p, sheetButton(sortSheet(p), 'Close'), 'Close');
    await openSheet(p);
    const r = await (await must(sortSheet(p), 'the sheet')).boundingBox();
    await p.touchscreen.tap(p.viewportSize()!.width / 2, Math.max(40, (r!.y + 36) / 2));
    await openSheet(p);
    await p.keyboard.press('Escape');
    await openSheet(p);
    await systemBack(p);
    assert.equal(await sortSheet(p).count(), 0, 'closed by Close, the scrim, Esc and system Back');
  };
  const choosers = async (p: Page) => {
    for (let i = 0; i < (await propButtons(sortSheet(p)).count()); i++) {
      await openChooser(p, propAt(p, i), `property ${i + 1}`);
      await p.keyboard.press('Escape');
      await eventually(() => listboxIn(sortSheet(p)).count(), (n) => n === 0, 1000);
      await openChooser(p, orderAt(p, i), `order ${i + 1}`);
      await p.keyboard.press('Escape');
      await eventually(() => listboxIn(sortSheet(p)).count(), (n) => n === 0, 1000);
    }
  };

  // the base + phone/: All Books (AC-44), each tab with views (AC-52…AC-56)
  let ui = uiWith();
  ui = await visit({ route: 'type/book', uiState: ui }, 'base, type/book', async (p) => {
    await tap(p, allTab(p), 'All Books');
    await openSheet(p);
    await choosers(p);
    await choose(p, propAt(p, 0), 'Title', 'All Books: Title');
    await choose(p, orderAt(p, 0), 'A → Z', 'All Books: A → Z');
    await tap(p, sheetButton(sortSheet(p), 'Clear'), 'Clear');
    await closeWays(p);
    for (const t of [ROZ, P26, VYB]) {
      await selectTabByTap(p, t);
      await openSheet(p);
      await choosers(p);
      await tap(p, sheetButton(sortSheet(p), '+ Add sort'), '+ Add sort');
      const n = await propButtons(sortSheet(p)).count();
      await tap(p, sheetButton(sortSheet(p), `Remove sort level ${n}`), `Remove sort level ${n}`);
      await otherOrder(p, `${t}: level 1's order`);
      if (t !== P26) await tap(p, sheetButton(sortSheet(p), 'Clear'), 'Clear');
      await closeWays(p);
    }
  }) ?? ui;
  // query/<name> and Čtení in between, then a reload
  for (const route of ['query/Přečtené 2026', 'note/Pages/Čtení 2026.md']) ui = (await visit({ route, uiState: ui }, route, async (p) => { await sleep(800); assert.ok(await seen(main(p), 1000), route); })) ?? ui;
  ui = await visit({ route: 'type/book', uiState: ui }, 'base, after a reload', async (p) => {
    await selectTabByTap(p, P26);
    assert.ok(await seen(sortLineButton(p), 2000), 'the line after a reload');
  }) ?? ui;
  // the overlay: a phone sort on each of its tabs
  await visit({ route: 'type/book', vault: displayOverlay(), uiState: uiWith() }, 'overlay', async (p) => {
    for (const t of [ROZ, P26, VYB, ZANR, 'Podle autora', 'Celá zeď']) {
      await selectTabByTap(p, t);
      await openSheet(p);
      await otherOrder(p, `overlay ${t}`);
      await tap(p, sheetButton(sortSheet(p), 'Close'), 'Close');
    }
    await selectTabByTap(p, ZANR);
    await tap(p, groupChevron(panelOf(p), 'option:Poezie'), 'fold Poezie');
  });
  // views-tasks: type/task's tabs
  await visit({ route: 'type/task', vault: tasksOverlay(), now: '2026-10-14T12:00:00+02:00', uiState: uiWith() }, 'views-tasks', async (p) => {
    for (const t of [KANBAN, 'Čeká na ostatní']) {
      await selectTabByTap(p, t);
      await openSheet(p);
      await otherOrder(p, `type/task ${t}`);
      await closeWays(p);
    }
  });
  // The app's first write also stores its read defaults (as phone_tabs.ac.test.ts's UI_DEFAULTS); those don't count.
  const DEFAULTS: Record<string, unknown> = { typeSort: {}, otherPropertiesOpen: false, propertiesOpen: true };
  const bad = sets.map((s) => ({ how: s.how, keys: changedKeys({ ...DEFAULTS, ...(s.from ?? {}) }, { ...DEFAULTS, ...(s.to ?? {}) }) })).filter((x) => x.keys.some((k) => !ALLOWED.has(k)));
  assert.deepEqual(bad, [], 'every ui_state_set changes only phoneViewSort, typeSort, typeViews.lastTab or usageFolded');
  const tv = sets.filter((s) => JSON.stringify(s.from?.typeViews) !== JSON.stringify(s.to?.typeViews)).flatMap((s) => changedKeys(s.from?.typeViews, s.to?.typeViews));
  assert.deepEqual([...new Set(tv)].filter((k) => k !== 'lastTab'), [], 'inside typeViews only lastTab changes');
  assert.ok(sets.some((s) => changedKeys(s.from, s.to).includes('phoneViewSort')), 'the tour stored phone sorts');
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-74 (L5p)

/** The state a sheet command leaves: the stored phone sort of the tab, the sheet's levels, the open listbox's name. */
async function sheetEffect(p: Page, c: PhoneHandle) {
  await sleep(400);
  const lb = listboxIn(sortSheet(p));
  return { stored: (await stored(c))?.phoneViewSort?.[P26_KEY] ?? null, levels: await sheetLevels(p), listbox: (await lb.count()) ? await nameOf(lb) : null, open: await sortSheet(p).count() };
}
async function onSheet(browser: Browser, ui: ReturnType<typeof uiWith>) {
  const p = await browser.newPage();
  const c = await startPhone(p, { route: 'type/book', uiState: ui });
  await selectTabByTap(p, P26);
  await openSheet(p);
  return { p, c };
}

test('fr_ux_03_ac74_sort_sheet_commands', async ({ page, browser }) => {
  test.setTimeout(240_000);
  const core = await startPhone(page, { route: 'type/book' });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  let reg = await registry(page);
  assert.ok(reg.has('phone.sortView'), 'phone.sortView is listed on type/book with a tab that shows results');
  assert.equal(await sortLineButton(page).getAttribute('data-command'), 'phone.sortView', 'the line carries phone.sortView');
  // running it opens the sheet as a tap on the line
  assert.equal(await runId(page, 'phone.sortView'), 'ok', 'run(phone.sortView) resolves');
  await must(sortSheet(page), 'the sheet opened by the command');
  const byRun = await sheetLevels(page);
  await page.keyboard.press('Escape');
  await openSheet(page);
  assert.deepEqual(await sheetLevels(page), byRun, 'the same content as a tap on the line');
  // every button carries a registered command, with the sheet open and with each chooser open
  const unregistered = async (how: string) => {
    const r = await registry(page);
    const ctl = (await controls(page, sortSheet(page))).filter((x) => !x.inert && x.role !== 'option' && ['button', 'link', 'tab', 'menuitem', 'checkbox', 'radio', 'switch'].includes(x.role));
    return ctl.filter((x) => !x.command || (!r.has(x.command) && !r.has(x.command.split(':')[0]))).map((x) => `${how}: ${x.role} "${x.name}" → ${x.command ?? '(none)'}`);
  };
  assert.deepEqual(await unregistered('sheet'), [], 'the sheet: every button carries a registered data-command');
  for (let i = 0; i < 3; i++) {
    for (const [what, b] of [['property', propAt(page, i)], ['order', orderAt(page, i)]] as const) {
      await openChooser(page, b, `${what} ${i + 1}`);
      assert.deepEqual(await unregistered(`${what} ${i + 1} open`), [], `${what} chooser ${i + 1} open: every button carries a registered data-command`);
      await page.keyboard.press('Escape');
      await eventually(() => listboxIn(sortSheet(page)).count(), (n) => n === 0, 1000);
    }
  }
  reg = await registry(page);
  for (const id of ['phone.sort.property:1', 'phone.sort.order:1', 'phone.sort.remove:1', 'phone.sort.moveUp:2', 'phone.sort.moveDown:1', 'phone.sort.add', 'phone.sort.clear']) {
    assert.ok(reg.has(id), `${id} is registered while the sheet is open (RA40)`);
  }
  await page.keyboard.press('Escape');
  await sleep(300);
  assert.ok(!(await registry(page)).has('phone.sort.add'), 'the sheet\'s commands leave the registry when it closes');
  await assertZeroWrites(core, before, 'commands');

  // moveUp:3 and moveDown:1
  let s = await onSheet(browser, uiWith());
  let n = (await s.c.calls()).length;
  assert.equal(await runId(s.p, 'phone.sort.moveUp:3'), 'ok', 'run(phone.sort.moveUp:3)');
  await eventually(() => uiSets(s.c, n), (x) => x.length > 0, 1500);
  await sleep(300);
  assert.equal((await uiSets(s.c, n)).length, 1, 'moveUp:3: one ui_state_set');
  assert.deepEqual((await stored(s.c))?.phoneViewSort?.[P26_KEY], lv('finished desc, title asc, rating asc'), 'moveUp:3 gives finished desc, title asc, rating asc');
  n = (await s.c.calls()).length;
  assert.equal(await runId(s.p, 'phone.sort.moveDown:1'), 'ok', 'run(phone.sort.moveDown:1)');
  await eventually(() => uiSets(s.c, n), (x) => x.length > 0, 1500);
  assert.deepEqual((await stored(s.c))?.phoneViewSort?.[P26_KEY], lv('title asc, finished desc, rating asc'), 'moveDown:1 moves level 1 below level 2');
  await s.p.close();

  // each sheet command by id has the tap's effect (data-driven over RA40)
  const seeded = uiWith({ phone: { [P26_KEY]: lv('title desc, finished desc, rating asc') } });
  for (const id of ['phone.sort.add', 'phone.sort.remove:3', 'phone.sort.clear', 'phone.sort.property:1', 'phone.sort.order:2', 'phone.sort.moveUp:2', 'phone.sort.moveDown:1']) {
    const a = await onSheet(browser, seeded);
    const el = sortSheet(a.p).locator(`[data-command="${id}"]`).first();
    await must(el, `${id}: a control in the sheet carries it`);
    await el.click({ force: true });
    const byTap = await sheetEffect(a.p, a.c);
    await a.p.close();
    const b = await onSheet(browser, seeded);
    assert.equal(await runId(b.p, id), 'ok', `${id}: run(id) resolves`);
    const byId = await sheetEffect(b.p, b.c);
    await b.p.close();
    assert.deepEqual(byId, byTap, `${id}: running it by id has the tap's effect`);
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-49

test('fr_ux_08_ac49_sort_sheet_and_chips_for_talkback', async ({ page, browser }) => {
  const core = await startPhone(page, { route: 'type/book', viewport: SMALL });
  const before = await fileStateOf(core);
  await selectTabByTap(page, P26);
  const line = await must(sortLineButton(page), 'the line');
  assert.equal(await nameOf(line), 'Finished: Newest first +2', 'the line\'s name is its text');
  assert.equal(await line.getAttribute('aria-haspopup'), 'dialog', 'aria-haspopup="dialog"');
  const lh = await hitArea(line);
  assert.ok(lh.width >= 48 && lh.height >= 48, `the line's hit area ≥ 48 × 48 (${lh.width} × ${lh.height})`);
  const s = await openSheet(page);
  assert.equal(await s.getAttribute('aria-modal'), 'true', 'aria-modal');
  assert.equal(await page.evaluate(() => !!document.querySelector('main')?.closest('[inert]') || !!document.querySelector('main[inert]')), true, 'the page behind is inert');
  assert.equal(await eventually(() => page.evaluate(() => (document.activeElement?.getAttribute('aria-label') ?? (document.activeElement as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' ').trim()), (x) => x === 'Sort by: Finished', 1000), 'Sort by: Finished', 'the focus moves to Sort by: Finished');
  // unique names
  const names = await s.getByRole('button').evaluateAll((bs) => bs.filter((b) => b.getClientRects().length > 0).map((b) => (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText).replace(/\s+/g, ' ').trim().normalize('NFC')));
  const grips = names.filter((x) => x === 'Drag to change the order').length;
  const rest = names.filter((x) => x !== 'Drag to change the order');
  assert.equal(new Set(rest).size, rest.length, `every control but the grips has a unique name (${rest.join(' | ')})`);
  for (const want of ['Sort by: Finished', 'Order: Newest first', 'Remove sort level 1']) assert.ok(names.includes(want), `the sheet names ${want}`);
  assert.equal(grips, 3, 'three grips');
  for (let i = 0; i < 3; i++) {
    const g = levelGroups(page).nth(i).getByRole('button', { name: /^⟦?Drag to change the order⟧?$/ });
    const d = await g.first().evaluate((e) => {
      const ids = (e.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
      return (e.getAttribute('aria-description') ?? ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim();
    });
    assert.match(d, new RegExp(`^Sort level ${i + 1}\\b`), `grip ${i + 1} is described Sort level ${i + 1}, distinct from the others`);
  }
  // an open chooser: aria-expanded, its listbox named after its button; every button and option ≥ 48 × 48
  const prop = propAt(page, 0);
  const lb = await openChooser(page, prop, 'Sort by: Finished');
  assert.equal(await prop.getAttribute('aria-expanded'), 'true', 'the open chooser is aria-expanded="true"');
  assert.equal(await nameOf(lb), await nameOf(prop), 'its listbox is named after its button');
  const small = (await controls(page, sortSheet(page))).filter((c) => !c.inert && (c.hitW < 48 || c.hitH < 48)).map((c) => `${c.role} "${c.name}" ${Math.round(c.hitW)} × ${Math.round(c.hitH)}`);
  assert.deepEqual(small, [], 'every button and option in the sheet has a hit area ≥ 48 × 48');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  assert.equal(await eventually(() => page.evaluate(() => !!document.activeElement?.matches('button.phone-sort-line')), (x) => x, 1000), true, 'closing returns the focus to the line');
  await assertZeroWrites(core, before, 'the sheet');

  // the chip Lists: rows ≥ 48 × 48, each chip a link named by its title
  const lists: [string, Parameters<typeof startPhone>[1], (p: Page) => Promise<void>][] = [
    ['the runtime List tab', { route: 'type/book', vault: runtimeListVault() }, (p) => selectTabByTap(p, VYB)],
    ['query/Autoři', { route: 'query/Autoři' }, async () => undefined],
    ['tag/účty', { route: `tag/${encodeURIComponent('účty')}`, vault: tagsVault(), now: TAGS_NOW }, async () => undefined],
  ];
  for (const [how, o, go] of lists) {
    const p = await browser.newPage();
    await startPhone(p, { ...o, viewport: SMALL });
    await go(p);
    const rows = how === 'tag/účty'
      ? await eventually(() => main(p).locator('[data-path]').evaluateAll((rs) => rs.map((r) => ({ path: r.getAttribute('data-path') ?? '', w: r.getBoundingClientRect().width, h: r.getBoundingClientRect().height, links: [...r.querySelectorAll('a, [role="link"]')].map((a) => (a.getAttribute('aria-label') ?? (a as HTMLElement).innerText).trim()) }))), (x) => x.length > 0, 3000)
      : (await eventually(() => listRows(main(p)), (x) => x.length > 0, 3000)).map((r) => ({ path: r.path, w: r.width, h: r.height, links: r.links }));
    assert.ok(rows.length > 0, `${how}: rows`);
    for (const r of rows) {
      const title = nfc(r.path).split('/').pop()!.replace(/\.md$/, '');
      assert.ok(r.w >= 48 && r.h >= 48 - 0.5, `${how}: ${title}: the row's hit area ≥ 48 × 48 (${Math.round(r.w)} × ${Math.round(r.h)})`);
      assert.ok(r.links[0] && nfc(r.links[0]).includes(title), `${how}: ${title}: the chip is a link named by its title (${r.links[0]})`);
    }
    await p.close();
  }
  // a Table under a phone sort: aria-sort and the descriptions of AC-61
  const t = await browser.newPage();
  await startPhone(t, { route: 'type/book', viewport: SMALL, uiState: uiWith({ phone: { [P26_KEY]: lv('author asc, title desc') } }) });
  await selectTabByTap(t, P26);
  const sorts = await eventually(() => panelOf(t).getByRole('columnheader').evaluateAll((hs) => hs.map((h) => h.getAttribute('aria-sort'))), (x) => x[1] === 'ascending', 2000);
  assert.deepEqual(sorts, [null, 'ascending', null, null], 'aria-sort on Author only');
  const d = await headerCell(t, 'Title').first().evaluate((e) => (e.getAttribute('aria-description') ?? (e.getAttribute('aria-describedby') ?? '').split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')).replace(/\s+/g, ' ').trim());
  assert.equal(d, 'Sort level 2, descending', 'Title: Sort level 2, descending');
  await t.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-43 (L5p)

test('fr_ux_05_ac43_sort_sheet_and_chips_in_both_themes', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const theme of ['light', 'dark'] as const) {
    const check = async (p: Page, how: string) => {
      assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), theme, `${how}: the ${theme} theme`);
      assert.deepEqual(await axeContrast(p), [], `${theme}, ${how}: axe color-contrast reports no violation`);
      if (theme === 'dark') assert.deepEqual(await colourLeaks(p, 'dark'), [], `dark, ${how}: no light colour (FR-UX-05 AC-5)`);
    };
    // type/book: the sheet, each chooser, an option pressed
    const p = await browser.newPage();
    await startPhone(p, { route: 'type/book', uiState: uiWith({ theme }) });
    await selectTabByTap(p, P26);
    await openSheet(p);
    await check(p, 'the sheet');
    for (let i = 0; i < 3; i++) {
      for (const [what, b] of [['property', propAt(p, i)], ['order', orderAt(p, i)]] as const) {
        const lb = await openChooser(p, b, `${what} ${i + 1}`);
        await check(p, `${what} chooser ${i + 1}`);
        if (i === 0 && what === 'order') {
          const o = await lb.getByRole('option').first().boundingBox();
          await p.mouse.move(o!.x + o!.width / 2, o!.y + o!.height / 2);
          await p.mouse.down();
          await check(p, 'an option pressed');
          await p.mouse.move(1, 1);
          await p.mouse.up();
        }
        await p.keyboard.press('Escape');
        await eventually(() => listboxIn(sortSheet(p)).count(), (n) => n === 0, 1000);
      }
    }
    await p.close();
    // the chips: the overlay's Podle žánru, query/Knihy a autoři, tag/účty
    const surfaces: [string, Parameters<typeof startPhone>[1], (q: Page) => Promise<void>][] = [
      ['Podle žánru', { route: 'type/book', vault: displayOverlay() }, (q) => selectTabByTap(q, ZANR)],
      ['query/Knihy a autoři', { route: 'query/Knihy a autoři' }, async () => undefined],
      ['tag/účty', { route: `tag/${encodeURIComponent('účty')}`, vault: tagsVault(), now: TAGS_NOW }, async () => undefined],
    ];
    for (const [how, o, go] of surfaces) {
      const q = await browser.newPage();
      await startPhone(q, { ...o, uiState: uiWith({ theme }) });
      await go(q);
      assert.ok((await eventually(() => listRows(main(q)), (r) => r.length > 0, 3000)).length > 0 || how === 'tag/účty', `${how}: its chips`);
      await check(q, how);
      await q.close();
    }
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-40 (L5p)

test('nfr_oth_02_ac40_phone_views_strings', async ({ page }) => {
  await startPhone(page, { route: 'type/book', prelude: pseudoLocale });
  const tabEl = main(page).locator(`[role="tab"][data-view-tab="${nfc(P26)}"]`);
  await tap(page, tabEl, 'the tab Přečtené 2026');
  await must(sortLineButton(page), 'the sort line under the pseudo-locale');
  assert.deepEqual(await unwrappedTexts(sortLineButton(page)), [], 'the line: every text inside ⟦ ⟧ (user content aside)');
  await tap(page, sortLineButton(page), 'the line');
  const s = await must(page.getByRole('dialog').first(), 'the sheet under the pseudo-locale');
  assert.deepEqual(await unwrappedTexts(s), [], 'the sheet: every visible text inside ⟦ ⟧, except user content');
  await (await must(orderButtons(s).first(), 'level 1\'s order chooser')).click();
  await must(s.getByRole('listbox'), 'an open chooser');
  assert.deepEqual(await unwrappedTexts(s), [], 'with a chooser open: every visible text inside ⟦ ⟧, except user content');
  await (await must(propButtons(s).first(), 'level 1\'s property chooser')).click();
  await must(s.getByRole('listbox'), 'the property chooser');
  assert.deepEqual(await unwrappedTexts(s), [], 'with the property chooser open (attribute names are user content)');
  assert.equal(flat(await sortLineButton(page).innerText()).includes('View only'), false, 'no view-only text on the type page');
});
