// Android v0.14.0 feedback, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-menu.md FR-SRC-03
// AC-23 (the field and the filter chips), AC-24 (the rows), AC-25 (count, create and no results); boards `Mobile` N7 and
// `Mobile2` N19 (D-3124, AP-2603, AP-2604, AP-2606). Contract docs/contracts/android-menu.md §3 (no `Back` on `search`),
// §6 (the DOM), §7 (strings). Vault `search/` + `search-page/` (search-page-helpers `pageVault`), its clock, region `cs`;
// the duplicate titles of AC-24 are the `backlinks/` fixture's (FR-LNK-14 AC-6, region `en-US`).
// Red-test readings (reported): "the excerpt" is the snippet with a match in it (the body's lead without a match says
// nothing about why a row matched, FR-SRC-01 AC-20, so `High` shows `Priority: High`); "over the full width" is the list
// item from edge to edge, as N7 draws it; "no second clear control" is checked by tapping along the field's right end;
// the fake core has no typo matching, so the test marks one result `typo` itself.
// Written from the ACs and the contract only (D-61); every lookup goes through `must` or node:assert (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { linksVault } from './links-helpers';
import { NOW as SEARCH_NOW, T, pageVault } from './search-page-helpers';
import {
  FRAME, SMALL, appBar, assertZeroWrites, backButton, desktopPage, eventually, fileStateOf, flat, main, mainName, moreButton, must, nfc, phonePage, rect,
  runById, searchField, seen, sheet, sleep, startDesktop, startPhone, systemBack, typeSheet, type PhoneHandle, type PhoneOptions,
} from './phone-helpers';
import { hitBox, overlap } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const start = (page: Page, o: PhoneOptions = {}) => startPhone(page, { vault: pageVault(), route: 'search', now: SEARCH_NOW, ...o });
const group = (page: Page) => page.locator('div.phone-search-chips[role="group"][aria-label="Filters"]');
/** By `data-command`, since a chip under an open sheet is out of the accessibility tree. */
const typeChip = (page: Page) => group(page).locator('button.phone-chip[data-command="search.type"]');
const tagsChip = (page: Page) => group(page).locator('button.phone-chip[data-command="search.tags"]');
const chip = (loc: Locator) => loc.first().evaluate((b) => ({
  text: ((b as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().normalize('NFC'), name: (b.getAttribute('aria-label') ?? '').normalize('NFC'),
  active: b.hasAttribute('data-active'), icon: !!b.querySelector('svg'), popup: b.getAttribute('aria-haspopup'), bg: getComputedStyle(b).backgroundColor,
}));
const chipIs = async (loc: Locator, text: string, what: string) => {
  const got = await eventually(() => chip(loc), (c) => c.text === nfc(text), 2000);
  assert.equal(got.text, nfc(text), what);
  return got;
};
const clearFilters = (page: Page) => group(page).getByRole('button', { name: 'Clear filters', exact: true });
const results = (page: Page) => main(page).getByRole('list', { name: 'Search results' });
const count = (page: Page) => main(page).locator('div.count-line div.count[role="status"]');
const countText = async (page: Page) => ((await seen(count(page), 200)) ? flat(await count(page).first().textContent()) : '');
const countIs = async (page: Page, want: string, what: string) => assert.equal(await eventually(() => countText(page), (t) => t === want, 3000), want, what);
async function query(page: Page, text: string) { await (await must(searchField(page), 'the field Search query')).fill(text); }
/** Computed colours of theme tokens. */
async function tokens(page: Page, names: string[]): Promise<Record<string, string>> {
  return page.evaluate((ns) => {
    const e = document.createElement('i');
    document.body.append(e);
    const out: Record<string, string> = {};
    for (const n of ns) { e.style.color = `var(${n})`; out[n] = getComputedStyle(e).color; }
    e.remove();
    return out;
  }, names);
}

// ------------------------------------------------------------------------------------------------ FR-SRC-03 AC-23

test('fr_src_03_ac23_phone_search_field_and_chips', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const size of [SMALL, FRAME]) {
    const how = `${size.width} × ${size.height}`;
    const page = await phonePage(browser);
    const core = await start(page, { viewport: size });
    const before = await fileStateOf(core);
    const banner = await must(appBar(page), 'the app bar');
    // the field
    const box = await must(banner.locator('div[role="search"].search-field'), `${how}: the search region in the app bar`);
    const b = await rect(box);
    assert.ok(b && Math.abs(b.left - 16) <= 1 && Math.abs(b.right - (size.width - 16)) <= 1, `${how}: the field is 16 px from both edges (${b?.left}, ${b?.right})`);
    assert.ok(Math.abs(b!.height - 52) <= 1, `${how}: 52 px high (${b!.height})`);
    const style = await box.evaluate((e) => { const s = getComputedStyle(e); return { radius: parseFloat(s.borderTopLeftRadius), pct: s.borderTopLeftRadius.endsWith('%'), bg: s.backgroundColor }; });
    assert.ok(style.pct ? style.radius >= 50 : style.radius >= 26, `${how}: fully rounded (${style.radius})`);
    assert.equal(style.bg, (await tokens(page, ['--hover']))['--hover'], `${how}: on --hover`);
    assert.equal(await box.locator('svg[data-icon="search"]').count(), 1, `${how}: the search icon`);
    assert.equal(await backButton(page).count(), 0, `${how}: no Back`);
    assert.equal(await moreButton(page).count(), 0, `${how}: no More actions`);
    assert.equal(await banner.locator('button, [role="button"], a').count(), 0, `${how}: without text no button at all`);
    await query(page, 'rozpočet');
    await countIs(page, '5 results', `${how}: rozpočet`);
    const btns = await banner.locator('button, [role="button"], a').evaluateAll((bs) => bs.map((x) => x.getAttribute('aria-label') ?? (x as HTMLElement).innerText));
    assert.deepEqual(btns, ['Clear search'], `${how}: with text exactly one button, Clear search`);
    const clear = banner.getByRole('button', { name: 'Clear search', exact: true });
    const ch = await hitBox(clear);
    assert.ok(ch.right - ch.left >= 47.5 && ch.bottom - ch.top >= 47.5, `${how}: Clear search is at least 48 × 48`);
    // the browser's own clear control would sit at the right end of the input and empty it
    const input = await rect(searchField(page));
    const cr = await rect(clear);
    assert.ok(input && cr && cr.left >= input.right - 1, `${how}: Clear search follows the input`);
    for (const dx of [4, 10, 16, 24]) {
      await page.touchscreen.tap(input!.right - dx, input!.top + input!.height / 2);
      await sleep(50);
      assert.equal(await searchField(page).inputValue(), 'rozpočet', `${how}: a tap ${dx} px from the input's right end clears nothing`);
    }
    await clear.click();
    assert.equal(await searchField(page).inputValue(), '', `${how}: Clear search empties the field`);

    // the chips
    await must(group(page), `${how}: the group Filters`);
    assert.equal(await group(page).getByRole('button').count(), 2, `${how}: two chips`);
    const type0 = await chip(typeChip(page));
    const tags0 = await chip(tagsChip(page));
    assert.deepEqual([type0.text, type0.name, type0.icon, type0.active], ['All types', 'Type: all', true, false], `${how}: the chip All types`);
    assert.deepEqual([tags0.text, tags0.name, tags0.icon, tags0.active, tags0.popup], ['Tags', 'Filter by tag', true, false, 'dialog'], `${how}: the chip Tags`);
    const hs = [await hitBox(typeChip(page)), await hitBox(tagsChip(page))];
    assert.ok(hs.every((h) => h.bottom - h.top >= 47.5), `${how}: the chips' hit areas are at least 48 px high`);
    assert.ok(!overlap(hs[0], hs[1]), `${how}: and don't overlap`);
    const [r1, r2, fr] = [await rect(typeChip(page)), await rect(tagsChip(page)), await rect(box)];
    assert.ok(r1 && r2 && fr && Math.abs(r1.top - r2.top) <= 1 && r2.left >= r1.right && r1.top >= fr.bottom, `${how}: in one row below the field, All types first`);
    assert.equal(await main(page).getByRole('combobox').count(), 0, `${how}: no tag field in the page`);

    // Tags: the sheet
    await tagsChip(page).click();
    const s = await must(sheet(page, 'Tags'), `${how}: the sheet Tags`);
    await sleep(300);
    const combo = await must(s.getByRole('combobox', { name: 'Filter by tag', exact: true }), `${how}: the sheet's search field`);
    assert.equal(await combo.evaluate((e) => e === document.activeElement), false, `${how}: the field doesn't take the focus`);
    assert.ok(!(await core.imeCalls()).includes(true), `${how}: no keyboard shows`);
    const list = await must(s.getByRole('listbox', { name: 'Tags', exact: true }), `${how}: the list of tags, open at once`);
    const options = () => list.getByRole('option').evaluateAll((os) => os.map((o) => `${(o.getAttribute('aria-label') ?? '').normalize('NFC')} ${(document.getElementById(o.getAttribute('aria-describedby') ?? '')?.textContent ?? '').trim()}`));
    assert.deepEqual(await options(), ['#hory 3', '#cestování 1', '#finance 1', '#knihy 1', '#účty 1', '#zima 1'], `${how}: every tag with its count, most used first`);
    const option = (t: string) => list.getByRole('option', { name: `#${t}`, exact: true });
    await option('finance').click();
    await chipIs(tagsChip(page), '#finance', `${how}: the chip reads #finance`);
    assert.ok((await chip(tagsChip(page))).active, `${how}: and is marked as set`);
    assert.ok(await seen(s, 300), `${how}: the sheet stays open`);
    await option('finance').click();
    await chipIs(tagsChip(page), 'Tags', `${how}: a second tap removes the tag`);
    assert.ok(await seen(s, 300), `${how}: the sheet still stays open`);
    await combo.fill('zim');
    assert.deepEqual(await eventually(options, (o) => o.length === 1, 1500), ['#zima 1'], `${how}: typing narrows the list`);
    await combo.fill('');
    await option('hory').click();
    await chipIs(tagsChip(page), '#hory', `${how}: #hory`);
    await option('zima').click();
    await chipIs(tagsChip(page), '#hory +1', `${how}: two tags read #hory +1`);
    assert.equal(await systemBack(page), 'handled', `${how}: Back with the sheet open`);
    assert.equal(await eventually(() => sheet(page, 'Tags').count(), (n) => n === 0, 2000), 0, `${how}: closes the sheet`);
    assert.equal(await mainName(page), 'Search', `${how}: and stays on Search`);
    await countIs(page, '1 object with #hory #zima', `${how}: the filter applies`);
    const order = (await group(page).getByRole('button').allInnerTexts()).map(flat);
    assert.deepEqual(order, ['All types', '#hory +1', 'Clear filters'], `${how}: Clear filters follows the chips`);
    await clearFilters(page).click();
    await chipIs(tagsChip(page), 'Tags', `${how}: Clear filters clears the tags`);
    assert.equal(await clearFilters(page).count(), 0, `${how}: and goes`);

    // All types: the type menu
    await typeChip(page).click();
    const menu = await must(page.getByRole('menu', { name: 'Type', exact: true }), `${how}: the type menu`);
    assert.deepEqual((await menu.getByRole('menuitemradio').allInnerTexts()).map(flat), ['All types', 'Page 6', 'Quick Note 2', 'Task 1'], `${how}: its entries`);
    await menu.getByRole('menuitemradio', { name: /^Task/ }).click();
    const t1 = await chipIs(typeChip(page), 'Task', `${how}: the chip shows Task`);
    assert.deepEqual([t1.name, t1.active], ['Type: Task', true], `${how}: named Type: Task, marked as set`);
    assert.notEqual(t1.bg, type0.bg, `${how}: and looks selected`);
    await must(clearFilters(page), `${how}: Clear filters with a type`);
    await countIs(page, '1 object of type Task', `${how}: the type applies`);
    // the command behind the chip
    assert.equal(await runById(page, 'search.tags'), 'ok', `${how}: the command search.tags runs`);
    await must(sheet(page, 'Tags'), `${how}: and opens the sheet`);
    await systemBack(page);
    await assertZeroWrites(core, before, `${how}: the field and the chips`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SRC-03 AC-24

type PhoneRow = {
  path: string; left: number; right: number; height: number; divider: number; icon: string | null; iconColor: string; title: string; titleMarks: string[];
  typo: string; why: string[]; whyMarks: string[]; description: string; extras: string[]; titleBottom: number; whyTop: number;
};
async function rowsOf(page: Page): Promise<PhoneRow[]> {
  return results(page).first().evaluate((ul) => [...ul.querySelectorAll(':scope > li')].map((li) => {
    const t = (e: Element | null) => (e?.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
    const marks = (e: Element | null) => (e ? [...e.querySelectorAll('mark')].map(t) : []);
    const a = li.querySelector('a.result');
    const title = li.querySelector('.phone-result-text .title');
    const why = [...li.querySelectorAll('.phone-result-text .phone-result-why')];
    const r = li.getBoundingClientRect();
    const svg = li.querySelector('.icon svg');
    return {
      path: (a?.getAttribute('data-path') ?? '').normalize('NFC'), left: r.left, right: r.right, height: r.height,
      divider: Math.max(parseFloat(getComputedStyle(li).borderBottomWidth) || 0, a ? parseFloat(getComputedStyle(a).borderBottomWidth) || 0 : 0),
      icon: svg?.getAttribute('data-icon') ?? null, iconColor: svg ? getComputedStyle(svg).color : '',
      title: t(title), titleMarks: marks(title), typo: t(li.querySelector('.phone-result-text .typo')), why: why.map(t), whyMarks: marks(why[0] ?? null),
      description: (a?.getAttribute('aria-description') ?? '').normalize('NFC'),
      extras: [...li.querySelectorAll('time, button, .type, .tags, .meta')].map((e) => e.outerHTML.slice(0, 60)),
      titleBottom: title?.getBoundingClientRect().bottom ?? -1, whyTop: why[0]?.getBoundingClientRect().top ?? -1,
    };
  }));
}
async function rowsFor(page: Page, text: string, n: number): Promise<PhoneRow[]> {
  // Empty first: the last query's rows stay until the new answer, and may have the same count.
  await query(page, '');
  assert.equal(await eventually(() => results(page).getByRole('listitem').count(), (c) => c === 0, 3000), 0, `${text}: the last rows are gone`);
  await query(page, text);
  await countIs(page, n === 1 ? '1 result' : `${n} results`, `${text}: ${n} results`);
  await must(results(page), `${text}: the list Search results`);
  return rowsOf(page);
}

test('fr_src_03_ac24_phone_search_rows', async ({ browser }) => {
  test.setTimeout(180_000);
  const LONG = `Předlouhý ${'název poznámky o cestování '.repeat(6).trim()}`;
  const vault = () => pageVault((f) => {
    f['Pages/Dlouhý název.md'] = `---\nid: 01JA0S0000000000000000S0P1\ntype: page\ntitle: ${LONG}\n---\nText s ostružiníkem ${'a ještě delším pokračováním '.repeat(5).trim()}.\n`;
    f['Pages/Ostrov.md'] = '---\nid: 01JA0S0000000000000000S0P2\ntype: page\ntitle: Pevnina\n---\nNic dalšího.\n';
  });
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { vault: vault(), route: 'search', now: SEARCH_NOW });
  await (await must(searchField(desk), 'desktop: Search query')).fill('rozpočet');
  const deskList = desk.getByRole('list', { name: 'Search results' });
  const deskOrder = await eventually(async () => (await deskList.locator('a.result').evaluateAll((as) => as.map((a) => (a.getAttribute('data-path') ?? '').normalize('NFC')))), (x) => x.length === 5, 3000);
  assert.equal(deskOrder.length, 5, 'setup: the desktop\'s five results');
  await context.close();

  for (const size of [SMALL, FRAME]) {
    const how = `${size.width} × ${size.height}`;
    const page = await phonePage(browser);
    const core = await start(page, {
      vault: vault(), viewport: size,
      // the fake core has no typo matching: the result of the query `Pozdní` is marked as a typo match (D-101)
      beforeGoto: async () => {
        await page.addInitScript(() => {
          const x = (window as any).__teggFake;
          const find = x?.handlers?.index_search;
          if (!find) return;
          const mark = (v: any): any => (Array.isArray(v) ? v.map(mark) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, y]) => [k, k === 'typo' ? true : mark(y)])) : v);
          x.handlers.index_search = async (a: any) => { const r = await find(a); return String(a?.query?.text ?? '').normalize('NFC').trim() === 'Pozdní' ? mark(r) : r; };
        });
      },
    });
    const before = await fileStateOf(core);
    const rows = await rowsFor(page, 'rozpočet', 5);
    assert.deepEqual(rows.map((r) => r.path), deskOrder, `${how}: the five rows in the desktop's order`);
    const c = await tokens(page, ['--type-gray', '--type-yellow', '--type-blue']);
    const want: Record<string, [string, string, string, string[], string, string]> = {
      [T.rozpocet]: ['file-text', c['--type-gray'], 'Plán na rok 2026: rozpočet projektu je schválený.', ['Rozpočet'], 'Page · 20. 9. 2026', 'rozpočet'],
      [T.projekt]: ['file-text', c['--type-gray'], 'Slova jsou tu oddělená: projektu se týká jiný rozpočet.', ['rozpočet'], 'Page · 2. 7. 2026', 'rozpočet'],
      [T.obycejna]: ['file-text', c['--type-gray'], 'Poznámka z Obsidianu bez frontmatteru. Zmiňuje rozpočet jen jednou.', [], 'Page', 'rozpočet'],
      [T.napad]: ['zap', c['--type-yellow'], 'Výlet do Krkonoš, rozpočet malý.', [], 'Quick Note · 6. 10. 2026', 'rozpočet'],
      [T.tomas]: ['check-square', c['--type-blue'], 'Probrat rozpočet projektu a termín výletu.', [], 'Task · 1. 10. 2026', 'rozpočet'],
    };
    for (const r of rows) {
      const w = want[r.title];
      assert.ok(w, `${how}: the first line is the title (${r.title})`);
      assert.deepEqual([r.icon, r.iconColor], [w[0], w[1]], `${how}, ${r.title}: the type's icon in its colour`);
      assert.deepEqual(r.titleMarks, w[3], `${how}, ${r.title}: the title's matches are highlighted`);
      assert.deepEqual(r.why, [w[2]], `${how}, ${r.title}: the second line is the excerpt`);
      assert.deepEqual(r.whyMarks, [w[5]], `${how}, ${r.title}: with its match highlighted`);
      assert.equal(r.description, w[4], `${how}, ${r.title}: the accessible description has the type and the date`);
      assert.deepEqual(r.extras, [], `${how}, ${r.title}: no date, no tag chips, no type name`);
      assert.equal(r.typo, '', `${how}, ${r.title}: no typo mark`);
      assert.ok(r.whyTop >= r.titleBottom - 2, `${how}, ${r.title}: the second line is below the first`);
      assert.ok(r.height >= 61.5, `${how}, ${r.title}: at least 62 px high (${r.height})`);
      assert.ok(r.left <= 1 && r.right >= size.width - 1, `${how}, ${r.title}: over the full width (${r.left}…${r.right})`);
      assert.ok(r.divider > 0.5 && r.divider <= 1.2, `${how}, ${r.title}: a 1 px divider below (${r.divider})`);
    }
    // the other reasons, in the contract's order
    const reasons: [string, string, string, string[]][] = [
      ['High', T.tomas, 'Priority: High', ['High']],
      ['mlyn', T.chata, 'místo: Špindlerův Mlýn', ['Mlýn']],
      ['reading', T.cteni, 'Alias: Reading list', ['Reading']],
      ['ostrov', 'Pevnina', 'File name: Ostrov', ['Ostrov']],
      ['Tomášovi', T.tomas, 'Task · title match', []],
    ];
    for (const [q, title, why, marks] of reasons) {
      const [r] = await rowsFor(page, q, 1);
      assert.equal(r.title, title, `${how}, ${q}: ${title}`);
      assert.deepEqual(r.why, [why], `${how}, ${q}: the second line says ${why}`);
      assert.deepEqual(r.whyMarks, marks, `${how}, ${q}: its highlight`);
    }
    // a typo match: the mark after the title
    const [ty] = await rowsFor(page, 'Pozdní', 1);
    assert.equal(ty.title, T.pozdni, `${how}: Pozdní zápis`);
    assert.equal(ty.typo, 'similar spelling', `${how}: a typo match keeps its mark`);
    const beside = await results(page).locator('li').first().evaluate((li) => { const a = li.querySelector('.title')!.getBoundingClientRect(); const b = li.querySelector('.typo')!.getBoundingClientRect(); return b.left >= a.left && Math.abs(b.top + b.height / 2 - (a.top + a.height / 2)) <= a.height; });
    assert.ok(beside, `${how}: on the first line, after the title`);
    // long lines are cut with …
    await rowsFor(page, 'ostružiníkem', 1);
    const cut = await results(page).locator('li').first().evaluate((li) => ['.title', '.phone-result-why'].map((sel) => {
      const e = li.querySelector(sel) as HTMLElement | null;
      if (!e) return { sel, lines: 0, ellipsis: false };
      const host = li.querySelector('.phone-result-text') as HTMLElement;
      let ellipsis = false;
      for (let x: HTMLElement | null = e; x && host.contains(x); x = x.parentElement) { const s = getComputedStyle(x); if (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible' && x.scrollWidth > x.clientWidth) ellipsis = true; }
      const range = document.createRange();
      range.selectNodeContents(e);
      const tops = new Set([...range.getClientRects()].filter((r) => r.width > 0).map((r) => Math.round(r.bottom / 6)));
      return { sel, lines: tops.size, ellipsis };
    }));
    assert.deepEqual(cut, [{ sel: '.title', lines: 1, ellipsis: true }, { sel: '.phone-result-why', lines: 1, ellipsis: true }], `${how}: a long title and a long excerpt are one line each, cut with …`);
    // filters only: the type's name
    await query(page, '');
    await typeChip(page).click();
    await (await must(page.getByRole('menu', { name: 'Type', exact: true }), 'the type menu')).getByRole('menuitemradio', { name: /^Quick Note/ }).click();
    await countIs(page, '2 objects of type Quick Note', `${how}: filters only`);
    assert.deepEqual((await rowsOf(page)).map((r) => [r.title, r.why]), [[T.pozdni, ['Quick Note']], [T.napad, ['Quick Note']]], `${how}: without text the second line is the type's name, newest first`);
    await assertZeroWrites(core, before, `${how}: the rows`);
    await page.close();
  }

  // the same title twice: the duplicate details (FR-LNK-14 AC-6)
  const page = await phonePage(browser);
  await startPhone(page, { vault: linksVault(), route: 'search', now: '2026-10-19T10:00:00+02:00', region: 'en-US' });
  await query(page, 'senior');
  await must(results(page).locator('li').nth(4), 'senior: five results', 3000);
  const dup = Object.fromEntries((await rowsOf(page)).map((r) => [r.path, r.why]));
  const details = Object.values(dup).filter((w) => w.length === 1 && / · /.test(w[0])).map((w) => w[0]).sort();
  assert.deepEqual(details, [
    'Osoba · Oct 3, 2026 · Alfa s.r.o. · Nábor · SPM Alfa', 'Page · Oct 2, 2026 · Senior Product Manager (2)', 'Page · Sep 1, 2026', 'Quick Note · SPM velkými',
  ].sort(), 'the objects titled Senior Product Manager show their duplicate details, and nothing else, on the second line');
  assert.equal(Object.keys(dup).length, 5, 'and Odkaz na SPM, whose title is its own,');
  const own = (await rowsOf(page)).find((r) => r.title === 'Odkaz na SPM');
  assert.ok(own && own.why.length === 1 && own.why[0].includes('Senior Product Manager'), 'shows its excerpt');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-SRC-03 AC-25

const Q = 'borůvkový koláč';

test('fr_src_03_ac25_phone_search_count_create_empty', async ({ browser }) => {
  for (const size of [SMALL, FRAME]) {
    const how = `${size.width} × ${size.height}`;
    const page = await phonePage(browser);
    const core: PhoneHandle = await start(page, { viewport: size });
    const before = await fileStateOf(core);
    // nothing to search
    await must(searchField(page), `${how}: the field`);
    await must(typeChip(page), `${how}: the chip All types`);
    await must(tagsChip(page), `${how}: the chip Tags`);
    await must(main(page).getByText('Search all your objects', { exact: true }), `${how}: the hint`);
    assert.equal(await main(page).locator('.count-line').count(), 0, `${how}: no count line`);
    assert.equal(await main(page).getByRole('button', { name: /^Create “/ }).count(), 0, `${how}: no create button`);
    assert.equal(await results(page).getByRole('listitem').count(), 0, `${how}: no rows`);

    // the count line
    await query(page, 'rozpočet');
    await countIs(page, '5 results', `${how}: the count reads 5 results`);
    const line = main(page).locator('div.count-line');
    const look = await count(page).evaluate((e) => { const s = getComputedStyle(e); return { size: parseFloat(s.fontSize), weight: Number(s.fontWeight) }; });
    assert.ok(look.size <= 13 && look.weight >= 600, `${how}: small and bold (${JSON.stringify(look)})`);
    const create = await must(line.getByRole('button', { name: 'Create “rozpočet”', exact: true }), `${how}: Create “rozpočet” by its accessible name`);
    const as = await must(line.getByRole('button', { name: 'as…', exact: true }), `${how}: as…`);
    assert.equal(flat(await create.innerText()), '+ Create', `${how}: its text is + Create`);
    assert.equal(flat(await as.innerText()), 'as…', `${how}: as…`);
    const [cb, cr, ar] = [await rect(count(page)), await rect(create), await rect(as)];
    assert.ok(cb && cr && ar && cr.left >= cb.left && ar.left >= cr.right - 1, `${how}: the count, + Create, as… from left to right`);
    assert.ok(ar!.right >= size.width - 24 && ar!.right <= size.width, `${how}: at the line's right end (${ar!.right})`);
    assert.ok(Math.abs(cr!.top + cr!.height / 2 - (cb!.top + cb!.height / 2)) <= 4, `${how}: on the count's line`);
    for (const [n, b] of [['+ Create', create], ['as…', as]] as const) { const h = await hitBox(b); assert.ok(h.right - h.left >= 47.5 && h.bottom - h.top >= 47.5, `${how}: ${n}'s hit area is at least 48 × 48`); }
    await as.click();
    await must(typeSheet(page), `${how}: as… opens the type sheet (FR-NAV-01 AC-25)`);
    await systemBack(page);

    // nothing matches
    await query(page, Q);
    const empty = await must(main(page).locator('section.search-empty'), `${how}: the empty state`);
    const title = await must(empty.getByText(`No results for “${Q}”`, { exact: true }), `${how}: No results for “${Q}”`);
    const body = await must(empty.getByText(`No matches. Create “${Q}”?`, { exact: true }), `${how}: No matches. Create “${Q}”?`);
    for (const [n, loc] of [['the title', title], ['the body', body]] as const) {
      const l = await loc.first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); const rs = [...r.getClientRects()].filter((x) => x.width > 0); return Math.min(...rs.map((x) => x.left)); });
      assert.ok(Math.abs(l - 16) <= 1.5, `${how}: ${n} is aligned left, 16 px from the edge (${l})`);
    }
    const big = await must(empty.getByRole('button', { name: `Create “${Q}”`, exact: true }), `${how}: Create “${Q}”`);
    const bas = await must(empty.getByRole('button', { name: 'as…', exact: true }), `${how}: as…`);
    assert.equal(flat(await big.innerText()), `Create “${Q}”`, `${how}: with its full text`);
    const [b1, b2, bb] = [await rect(big), await rect(bas), await rect(body)];
    for (const [n, r, loc] of [['Create', b1, big], ['as…', b2, bas]] as const) {
      assert.ok(r && Math.abs(r.left - 16) <= 1 && Math.abs(r.right - (size.width - 16)) <= 1, `${how}: ${n} is full width (${r?.left}…${r?.right})`);
      assert.ok(r!.height >= 47.5, `${how}: ${n} is at least 48 px high (${r!.height})`);
      const radius = await loc.evaluate((e) => parseFloat(getComputedStyle(e).borderTopLeftRadius));
      assert.ok(radius >= 8, `${how}: ${n} is rounded (${radius})`);
    }
    assert.ok(b1!.top >= bb!.bottom - 1 && b2!.top >= b1!.bottom - 0.5, `${how}: one under the other, below the text`);
    assert.equal(await main(page).locator('.count-line').count(), 0, `${how}: no count line`);
    await assertZeroWrites(core, before, `${how}: count, as…, no results`);
    await page.close();
  }
});
