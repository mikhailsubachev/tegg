// Android v0.14.0 feedback, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-menu.md
// - FR-UX-04 AC-22 (the bottom bar's items share the width), AC-23 (the note's tabs are centred);
// - FR-NAV-04 AC-16 (the menu is a page, RA35), AC-17 (its counts follow the files);
// - FR-HOM-04 AC-2 (the landing: the last note, else the Menu page);
// - FR-NAV-03 AC-22 (the Menu page is the root), AC-23 (Back goes to the note's content).
// Contract docs/contracts/android-menu.md §1…§5, §8. Search (FR-SRC-03 AC-23…AC-25) is in phone_search.ac.test.ts; the
// device parts are in app/e2e-android/android_menu.ac.test.ts; `reset`, `backTab` in
// app/test/phone_menu.ac.test.ts.
// Red-test readings (reported): "the group is centred between Back and More actions" is checked at a cold start too,
// where RA35 now shows `Back`; "the keyboard is gone" is `__TEGG_TEST__.keyboard(false)` before Back; "that vault's" last
// note is answered by the fake's `vault_last` after the switch; "the app bar's Back" does the edge gesture's part here.
// Written from the ACs and the contract only (D-61); every lookup goes through `must` or node:assert (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { I, inboxVault, inboxVault13, reviewedText } from './capture-helpers';
import {
  B, EDIT_NOW, FRAME, LANDSCAPE, PE, PH, SMALL, TODAY, appBar, assertZeroWrites, backButton, barButton, bottomBar, desktopPage, editVault, eventually,
  fileStateOf, flat, h1Is, injectInsets, keyboard, loadVault, main, mainName, mainScroll, menuEntry, menuPage, mergeBanner, moreButton, must, needBody, nfc,
  openMenu, phonePage, phoneVault, rect, scrollPage, setCaret, sleep, startDesktop, startPhone, systemBack, tapToEdit, vaultSwitcher, verticalScrollers,
  pageScrollerName, writeCalls, type Insets, type PhoneHandle, type PhoneOptions,
} from './phone-helpers';
import {
  fullScreenButton, needTabs, openNote, outlineItems, panelOf, panelScroll, propField, routeIs, scrollPanel, selectedIs, shownTitleIs, startTabs, T,
  TAB_KEYS, TAB_NAME, tapSubTab, tapTab, uiSets, type TabKey,
} from './phone-tabs-helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

const SIZES = [SMALL, FRAME, LANDSCAPE];
const NONE: Insets = { top: 0, bottom: 0, left: 0, right: 0 };
const SIDES: Insets = { top: 0, bottom: 0, left: 24, right: 24 };
const isMenu = (page: Page, ms = 3000) => eventually(() => mainName(page), (n) => n === 'Menu', ms);
const shows = async (page: Page, name: string, what: string) => assert.equal(await eventually(() => mainName(page), (n) => n === name, 4000), name, what);
const CMD = (page: Page, cmd: string) => menuPage(page).locator(`[data-command="${cmd}"]`);
const countIn = (s: string) => { const m = /(\d+)\s*$/.exec(flat(s)); return m ? Number(m[1]) : null; };
const countOf = async (page: Page, cmd: string) => countIn(await (await must(CMD(page, cmd).first(), `the entry ${cmd}`)).innerText());
async function typeEntriesIn(scope: Locator): Promise<[string, number][]> {
  const items = await scope.getByRole('list', { name: 'Types' }).getByRole('listitem').allInnerTexts();
  return items.map((t) => { const s = flat(t); const m = /^(.*?)\s*(\d+)\s*$/.exec(s); return m ? [m[1].trim(), Number(m[2])] : [s, 0]; });
}
/** The scroll position within 1 px of `want` once Back's restore has settled (within 1 s, D-3073). */
async function scrollIs(read: () => Promise<number>, want: number, what: string) {
  const got = await eventually(read, (y) => Math.abs(y - want) <= 1, 1000);
  assert.ok(Math.abs(got - want) <= 1, `${what}: the scroll position it had (${want}, got ${got})`);
}
/** Shows the Menu page or fails. */
async function needMenu(page: Page, what: string) {
  assert.equal(await isMenu(page), 'Menu', `${what}: the Menu page shows`);
  await must(menuPage(page), `${what}: the navigation "Navigation" in main`);
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-22

type Item = { name: string; current: string | null; box: { left: number; right: number; top: number; bottom: number }; icon: number | null; label: number | null; pill: { width: number; bottom: number; bg: string; color: string } | null; labelTop: number | null; labelColor: string | null; iconName: string | null };
async function barItems(page: Page): Promise<Item[]> {
  return bottomBar(page).first().evaluate((nav) => [...nav.querySelectorAll('button')].map((b) => {
    const mid = (e: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return r.left + r.width / 2; };
    const r = b.getBoundingClientRect();
    const pill = b.querySelector('.phone-tab-pill');
    const svg = b.querySelector('svg');
    const label = b.querySelector('.phone-tab-label');
    const pr = pill?.getBoundingClientRect();
    return {
      name: b.getAttribute('aria-label') ?? b.innerText, current: b.getAttribute('aria-current'),
      box: { left: r.left, right: r.right, top: r.top, bottom: r.bottom }, icon: mid(svg), label: mid(label),
      pill: pill && pr ? { width: pr.width, bottom: pr.bottom, bg: getComputedStyle(pill).backgroundColor, color: svg ? getComputedStyle(svg).color : '' } : null,
      labelTop: label?.getBoundingClientRect().top ?? null, labelColor: label ? getComputedStyle(label).color : null, iconName: svg?.getAttribute('data-icon') ?? null,
    };
  }));
}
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

test('fr_ux_04_ac22_bottom_bar_is_centred', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const route of ['menu', 'inbox', 'search', `note/${PH.mapa}`]) {
    const page = await phonePage(browser);
    await startPhone(page, { route, insets: NONE });
    const name = route === 'menu' ? 'Menu' : route === 'inbox' ? 'Inbox' : route === 'search' ? 'Search' : 'Mapa výletu';
    await shows(page, name, `${route}: the route shows`);
    for (const size of SIZES) {
      await page.setViewportSize(size);
      for (const ins of [NONE, SIDES]) {
        await injectInsets(page, ins);
        await sleep(200);
        const how = `${route} at ${size.width} × ${size.height}, side insets ${ins.left}`;
        const items = await barItems(page);
        assert.deepEqual(items.map((i) => i.name), ['Menu', 'Search', 'New', 'Today'], `${how}: the four items`);
        const col = (size.width - ins.left - ins.right) / 4;
        for (const [n, i] of items.entries()) {
          const w = i.box.right - i.box.left;
          const c = (i.box.left + i.box.right) / 2;
          assert.ok(Math.abs(w - col) <= 1, `${how}: ${i.name} is a quarter of the bar wide (${w}, ${col})`);
          assert.ok(Math.abs(i.box.left - (ins.left + n * col)) <= 1, `${how}: ${i.name} fills column ${n + 1} (left ${i.box.left})`);
          assert.ok(i.icon !== null && Math.abs(i.icon - c) <= 1, `${how}: ${i.name}'s icon is centred (${i.icon}, ${c})`);
          assert.ok(i.label !== null && Math.abs(i.label - c) <= 1, `${how}: ${i.name}'s label is centred (${i.label}, ${c})`);
        }
      }
    }
    // the look (board N7, AP-2605; contract §3)
    const t = await tokens(page, ['--link-bg', '--link', '--text', '--bg']);
    const items = await barItems(page);
    const current = route === 'menu' ? 'Menu' : route === 'search' ? 'Search' : null;
    for (const i of items) {
      assert.ok(i.pill, `${route}: ${i.name}'s icon sits on span.phone-tab-pill`);
      assert.ok(i.labelTop !== null && i.labelTop >= i.pill!.bottom - 1, `${route}: ${i.name}'s label is below its pill`);
      assert.equal(i.current, i.name === current ? 'page' : null, `${route}: aria-current of ${i.name}`);
      if (i.name === 'New') assert.deepEqual([i.pill!.bg, i.pill!.color], [t['--text'], t['--bg']], `${route}: New on a dark pill`);
      else if (i.name === current) assert.deepEqual([i.pill!.bg, i.pill!.color, i.labelColor], [t['--link-bg'], t['--link'], t['--link']], `${route}: ${i.name} on a tinted pill, icon and label in the link colour`);
      else assert.equal(i.pill!.bg, 'rgba(0, 0, 0, 0)', `${route}: ${i.name} has no pill colour`);
    }
    assert.equal(items[0].iconName, 'menu', `${route}: Menu's icon is the three lines`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-23

async function tabsCentred(page: Page, how: string) {
  const back = await rect(backButton(page));
  const more = await rect(moreButton(page));
  assert.ok(back, `${how}: Back is in the app bar`);
  assert.ok(more, `${how}: More actions is in the app bar`);
  const boxes = await page.locator('[role="tab"][data-note-tab]').evaluateAll((ts) => ts.map((x) => { const r = x.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  assert.equal(boxes.length, 5, `${how}: five tabs`);
  const mid = (boxes[0].left + boxes[4].right) / 2;
  const want = (back!.right + more!.left) / 2;
  assert.ok(Math.abs(mid - want) <= 1, `${how}: the tabs are centred between Back and More actions (${mid}, ${want})`);
  assert.ok(boxes[0].left >= back!.right - 0.5 && boxes[4].right <= more!.left + 0.5, `${how}: inside Back and More actions`);
  assert.ok(boxes.every((b, i) => b.right - b.left >= 47.5 && (i === 0 || b.left >= boxes[i - 1].right - 0.5)), `${how}: each at least 48 px wide, none over another`);
}

test('fr_ux_04_ac23_note_tabs_are_centred', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const start of ['search', 'cold'] as const) {
    const page = await phonePage(browser);
    await startTabs(page, { fixture: 'links', route: start === 'search' ? 'search' : `note/${T.cil}` });
    if (start === 'search') await openNote(page, 'Cíl'); else await needTabs(page, 'Cíl at a cold start');
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await sleep(200);
      for (const k of TAB_KEYS) {
        await tapTab(page, k);
        assert.ok(await selectedIs(page, k), `${TAB_NAME[k]} is selected`);
        await sleep(100);
        await tabsCentred(page, `${start}, ${size.width} × ${size.height}, ${TAB_NAME[k]}`);
      }
    }
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-NAV-04 AC-16

/** RA35's content (RA10 items 2…6) in DOM order. */
const PARTS = ['goto.inbox', 'daily.today', 'tasks.go', 'Pinned', 'Types', 'tags.go', 'queries.go', 'goto.settings', 'app.logoMenu'];
async function menuOrder(page: Page): Promise<string[]> {
  return menuPage(page).first().evaluate((d) => {
    const out: string[] = [];
    for (const e of d.querySelectorAll('[data-command], [role="list"][aria-label="Types"], ul[aria-label="Types"], .sidebar-pinned') as NodeListOf<HTMLElement>) {
      if (e.matches('[aria-label="Types"]')) out.push('Types');
      else if (e.matches('.sidebar-pinned')) out.push('Pinned');
      else if (!e.closest('[aria-label="Types"], .sidebar-pinned')) out.push(e.getAttribute('data-command')!);
    }
    return out;
  });
}

test('fr_nav_04_ac16_menu_is_a_page', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startPhone(page, { route: 'inbox' });
  const before = await fileStateOf(core);
  const m = await openMenu(page);
  await needMenu(page, 'Menu');
  // a page, not a layer
  const bar = await rect(appBar(page));
  const bottom = await rect(bottomBar(page));
  const box = await rect(main(page));
  assert.ok(bar && bottom && box && Math.abs(box.left) <= 1 && Math.abs(box.right - FRAME.width) <= 1 && Math.abs(box.top - bar.bottom) <= 1 && Math.abs(box.bottom - bottom.top) <= 1,
    `it fills the area between the app bar and the bottom bar: ${JSON.stringify({ bar, box, bottom })}`);
  assert.equal(await page.getByRole('dialog').count(), 0, 'no dialog');
  assert.equal(await page.locator('.phone-scrim, .phone-drawer').count(), 0, 'no scrim and no drawer');
  assert.equal(await page.locator('[inert]').count(), 0, 'nothing is inert');
  // the heading, the app bar, the bottom bar
  const h1 = main(page).getByRole('heading', { level: 1 });
  assert.deepEqual((await h1.allInnerTexts()).map(flat), ['Menu'], 'one h1, Menu');
  const hb = await h1.evaluate((e) => { const r = e.getBoundingClientRect(); return r.width <= 2 && r.height <= 2 || e.classList.contains('sr-only'); });
  assert.ok(hb, 'the h1 is visually hidden');
  assert.ok(await eventually(() => h1.evaluate((e) => e === document.activeElement), (v) => v, 1500), 'the focus is on the h1 (D-130)');
  await must(appBar(page).getByRole('button', { name: 'Vault: Knihovna. Switch vault', exact: true }), 'the app bar holds "Vault: Knihovna. Switch vault"');
  assert.equal(await vaultSwitcher(page).getAttribute('data-command'), 'vault.switch', 'with data-command="vault.switch"');
  assert.equal(await backButton(page).count(), 0, 'no Back');
  assert.equal(await moreButton(page).count(), 0, 'no More actions');
  const menuBtn = barButton(page, 'Menu');
  assert.deepEqual(await menuBtn.evaluate((b) => [b.getAttribute('aria-current'), b.getAttribute('aria-haspopup'), b.getAttribute('aria-expanded')]), ['page', null, null], 'Menu: aria-current="page", no aria-haspopup, no aria-expanded');
  // the content
  assert.deepEqual((await menuOrder(page)).filter((x) => PARTS.includes(x)), PARTS, 'RA35\'s parts in order');
  assert.equal(await m.locator('[data-command="vault.switch"]').count(), 0, 'the switcher is not in the page');
  assert.equal(await countOf(page, 'queries.go'), 9, 'Queries shows 9');
  assert.ok((await countOf(page, 'goto.inbox')) !== null, 'Inbox shows its count');
  assert.deepEqual((await m.locator('.sidebar-pinned [data-pinned-row]').allInnerTexts()).map(flat), ['Mapa výletu', 'Rozečtené'], 'Pinned: Mapa výletu, Rozečtené');
  for (const cmd of ['goto.conflicts', 'object.new', 'goto.search', 'goto.trash']) assert.equal(await CMD(page, cmd).count(), 0, `no ${cmd}`);
  assert.equal(await CMD(page, 'type.new').count(), 1, 'New type is in the heading Types'); // AC-Test-Change: D-3615
  assert.doesNotMatch(await main(page).innerText(), /[⌘⇧⌥⌃]/, 'no shortcut hints');
  const rows = await m.locator('[data-command], [data-pinned-row]').evaluateAll((es) => es
    .filter((e) => e.getClientRects().length > 0 && !e.parentElement?.closest('[data-command], [data-pinned-row]') && !(e.closest('.sidebar-pinned') && e.hasAttribute('aria-expanded')))
    .map((e) => { const r = e.getBoundingClientRect(); return { what: e.getAttribute('data-command') ?? e.getAttribute('data-pinned-row'), h: r.height, w: r.width }; }));
  assert.ok(rows.length >= 10, `setup: the entries are measured (${rows.length})`);
  assert.deepEqual(rows.filter((r) => r.h < 47.5), [], 'every entry is at least 48 px high');
  for (const cmd of ['goto.inbox', 'daily.today', 'tasks.go', 'tags.go', 'queries.go', 'goto.settings']) {
    const w = rows.find((r) => r.what === cmd)?.w ?? 0;
    assert.ok(w >= FRAME.width - 40, `${cmd} is full width (${w})`);
  }
  // the same Types list as the desktop, cs and en
  for (const region of ['cs', 'en']) {
    const prelude = `import { setCollationLocale as __tcl } from '/src/i18n/collate.ts'; __tcl(${JSON.stringify(region)});`;
    const ph = await phonePage(browser);
    await startPhone(ph, { route: 'menu', region, prelude });
    await needMenu(ph, region);
    const { page: desk, context } = await desktopPage(browser);
    await startDesktop(desk, { route: 'inbox', region, prelude });
    const want = await typeEntriesIn(desk.getByRole('navigation', { name: 'Sidebar' }));
    assert.ok(want.length > 0, `setup (${region}): the desktop's Types list`);
    assert.deepEqual(await typeEntriesIn(menuPage(ph)), want, `${region}: the Types list equals the desktop sidebar's`);
    await ph.close();
    await context.close();
  }
  await assertZeroWrites(core, before, 'the Menu page');
  await page.close();

  // each entry opens its route; one Back returns with the scroll position (360 × 800, where the page scrolls)
  const p = await phonePage(browser);
  const pc = await startPhone(p, { route: 'menu', viewport: SMALL });
  const b2 = await fileStateOf(pc);
  await needMenu(p, 'the route menu');
  const max = await main(p).first().evaluate((e) => e.scrollHeight - e.clientHeight);
  assert.ok(max > 40, `360 × 800: the page scrolls (${max} px)`);
  assert.deepEqual(await verticalScrollers(p), [await pageScrollerName(p)], 'main is the only scroller');
  await scrollPage(p, { to: 100_000 });
  await sleep(150);
  const last = await menuPage(p).evaluate((n) => { const es = [...n.querySelectorAll('button, a, [role="button"], [role="link"]')].filter((e) => e.getClientRects().length > 0); const e = es[es.length - 1]; return { what: e.getAttribute('data-command') ?? e.closest('[data-command]')?.getAttribute('data-command') ?? null, bottom: e.getBoundingClientRect().bottom }; });
  assert.equal(last.what, 'goto.settings/vault', 'the version\'s row is the last one, `Vault settings` at its end (D-3611)');
  const nav = await rect(bottomBar(p));
  assert.ok(nav && last.bottom <= nav.top + 0.5, `the last row is fully above the bottom bar (${last.bottom}, ${nav?.top})`);
  const entries: [string, Locator, string][] = [
    ['Inbox', CMD(p, 'goto.inbox'), 'inbox'], ['Today', CMD(p, 'daily.today'), `daily/${TODAY}`], ['Tasks', CMD(p, 'tasks.go'), 'type/task'],
    ['the pin Mapa výletu', menuPage(p).locator('.sidebar-pinned [data-pinned-row]').first(), `note/${PH.mapa}`],
    ['the type Books', CMD(p, 'goto.type:book'), 'type/book'], ['Tags', CMD(p, 'tags.go'), 'tags'], ['Queries', CMD(p, 'queries.go'), 'queries'],
    ['Settings', CMD(p, 'goto.settings'), 'settings'],
  ];
  for (const [what, loc, route] of entries) {
    const el = (await must(loc, `the entry ${what}`)).first();
    await el.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await scrollPage(p, { by: 7 });
    await sleep(100);
    const pos = await mainScroll(p);
    await el.click();
    assert.ok(await routeIs(p, pc, route), `${what} opens ${route}`);
    assert.equal(await systemBack(p), 'handled', `Back from ${what}`);
    await needMenu(p, `Back from ${what}`);
    await scrollIs(() => mainScroll(p), pos, `Back from ${what}`);
  }
  await assertZeroWrites(pc, b2, 'opening every entry');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-04 AC-17

test('fr_nav_04_ac17_menu_counts_follow_files', async ({ browser }) => {
  const SHORT = { width: 360, height: 480 };
  const page = await phonePage(browser);
  const core = await startPhone(page, { vault: inboxVault13(), route: 'menu', now: EDIT_NOW, viewport: SHORT });
  await needMenu(page, 'the start route');
  assert.equal(await eventually(() => countOf(page, 'goto.inbox'), (n) => n === 13, 3000), 13, 'Inbox 13');
  const pos = await scrollPage(page, { to: 60 });
  assert.ok(Math.abs(pos - 60) <= 1, `setup: the page is scrolled (${pos})`);
  const quick = async () => (await typeEntriesIn(menuPage(page))).find(([n]) => n === 'Quick Notes')?.[1] ?? -1;
  const q0 = await quick();
  await core.setFile(I.Q1, reviewedText(I.Q1));
  assert.equal(await eventually(() => countOf(page, 'goto.inbox'), (n) => n === 12, 2000), 12, 'Q1 reviewed from outside: 12 within 2 s');
  await core.setFile('Quick Notes/Třetí nápad.md', '---\nid: 01JBAN2000000000000000N101\ntype: quick-note\ntitle: Třetí nápad\nreview: unreviewed\ncaptured: 2026-10-14T11:00:00+02:00\ncreated: 2026-10-14T11:00:00+02:00\n---\nČerstvý nápad.\n');
  assert.equal(await eventually(() => countOf(page, 'goto.inbox'), (n) => n === 13, 2000), 13, 'Třetí nápad created from outside: 13 within 2 s');
  assert.equal(await eventually(quick, (n) => n === q0 + 1, 2000), q0 + 1, `the Quick Notes count rises by one (${q0} → ${q0 + 1})`);
  assert.ok(Math.abs((await mainScroll(page)) - pos) <= 1, 'the page keeps its scroll position');
  assert.equal(await mainName(page), 'Menu', 'and still shows');
  await page.close();

  const views = await phonePage(browser);
  const vc = await startPhone(views, { route: 'menu', viewport: SMALL });
  await needMenu(views, 'views/ + phone/');
  assert.equal(await eventually(() => countOf(views, 'queries.go'), (n) => n === 9, 3000), 9, 'Queries 9');
  const at = await scrollPage(views, { to: 50 });
  assert.ok(Math.abs(at - 50) <= 1, `setup: the page is scrolled (${at})`);
  await vc.setFile('.tegg/queries/Nová.yml', '# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Nová.\nversion: 1\ntitle: Nová\ntypes: [book]\nmatch: all\nfilters: []\nsort: { by: title, order: asc }\nlimit: 50\nview: list\ncreated: 2026-11-19T09:00:00+01:00\nmodified: 2026-11-19T09:00:00+01:00\n');
  assert.equal(await eventually(() => countOf(views, 'queries.go'), (n) => n === 10, 2000), 10, 'a query file created from outside: 10');
  await vc.renameFile('.tegg/queries/Nová.yml', '.trash/.tegg/queries/Nová.yml');
  assert.equal(await eventually(() => countOf(views, 'queries.go'), (n) => n === 9, 2000), 9, 'moved into .trash/ from outside: 9');
  assert.ok(Math.abs((await mainScroll(views)) - at) <= 1, 'the page keeps its scroll position');
  await views.close();
});

// ------------------------------------------------------------------------------------------------ FR-HOM-04 AC-2

const startsWithoutWrites = async (core: PhoneHandle, how: string) => {
  assert.deepEqual(await writeCalls(core), [], `${how}: the start sends no write command`);
  assert.deepEqual(await core.writesTo(), [], `${how}: and writes nothing to the vault`);
};

test('fr_hom_04_ac2_landing_or_menu', async ({ browser }) => {
  test.setTimeout(120_000);
  const id = '01JBAN2000000000000000N001';
  const cases: [string, PhoneOptions, string][] = [
    ['the last note exists', { last: { path: PH.mapa, id } }, 'Mapa výletu'],
    ['the last note\'s file is gone', { last: { path: PH.mapa, id }, vault: phoneVault((f) => { delete f[nfc(PH.mapa)]; }) }, 'Menu'],
    ['no note was ever opened', { last: null }, 'Menu'],
  ];
  for (const [how, o, want] of cases) {
    const page = await phonePage(browser);
    const core = await startPhone(page, o);
    await shows(page, want, `${how}: ${want} shows`);
    await sleep(500);
    assert.equal(await mainName(page), want, `${how}: and stays`);
    assert.equal(await page.getByRole('alert').count(), 0, `${how}: no error`);
    await startsWithoutWrites(core, how);
    await page.close();
  }
  // another vault: its last note, else the Menu page
  const other = '/storage/emulated/0/Documents/Čtení';
  for (const last of [{ path: 'Pages/Bloky.md', id: null }, null]) {
    const how = last ? 'another vault with a last note' : 'another vault without a last note';
    const page = await phonePage(browser);
    const core = await startPhone(page, {
      route: 'menu', dirs: { [other]: loadVault('Čtení', ['read-view', 'new-empty/.tegg']) },
      recent: [{ name: 'Knihovna', path: '/storage/emulated/0/Documents/Knihovna', exists: true }, { name: 'Čtení', path: other, exists: true }],
      beforeGoto: async () => {
        await page.addInitScript((l) => {
          const x = (window as any).__teggFake;
          if (!x) return;
          let opened = false;
          const open = x.handlers.vault_open;
          const lastOf = x.handlers.vault_last;
          x.handlers.vault_open = async (a: any) => { const r = await open(a); opened = true; return r; };
          x.handlers.vault_last = (a: any) => (opened ? l : lastOf(a));
        }, last);
      },
    });
    await needMenu(page, how);
    await (await must(vaultSwitcher(page), 'the vault switcher in the app bar')).click();
    const menu = await must(page.getByRole('menu', { name: 'Vaults' }), 'menu "Vaults"');
    await menu.getByRole('menuitemradio', { name: /Čtení/ }).click();
    assert.equal(await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_open').length, (n) => n === 1, 3000), 1, `${how}: the vault opens`);
    if (last) {
      await shows(page, 'Bloky', `${how}: its last note shows`);
      assert.equal(await systemBack(page), 'handled', `${how}: one Back`);
    }
    await needMenu(page, how);
    await must(appBar(page).getByRole('button', { name: 'Vault: Čtení. Switch vault', exact: true }), `${how}: the switcher names Čtení`);
    assert.equal(await page.getByRole('alert').count(), 0, `${how}: no error`);
    assert.equal(await systemBack(page), 'handled', `${how}: Back on the Menu page stays in the app (D-3154)`);
    assert.equal(await mainName(page), 'Menu', `${how}: the Menu page is the root (the first vault's history is gone)`);
    await startsWithoutWrites(core, how);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-22

const MAPA_LAST = { last: { path: PH.mapa, id: '01JBAN2000000000000000N001' } };
const bookRow = (page: Page) => main(page).locator(`[data-query-result="${nfc(B('Mapa bez severu'))}"]`).first();
async function openBook(page: Page) {
  await menuEntry(page, 'Books');
  await shows(page, 'Books', 'the entry Books');
  await (await must(bookRow(page), 'the row Mapa bez severu')).locator('td').first().click(); // its title: the row's links act themselves (FR-QRY-05 AC-58)
  await shows(page, 'Mapa bez severu', 'the row opens the book');
}

test('fr_nav_03_ac22_menu_is_the_root', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const by of ['system Back', 'the app bar\'s Back'] as const) {
    const back = async (page: Page, what: string) => {
      if (by === 'system Back') assert.equal(await systemBack(page), 'handled', `${by}, ${what}: handled`);
      else await (await must(backButton(page), `${by}, ${what}`)).click();
    };
    const page = await phonePage(browser);
    const core = await startPhone(page, MAPA_LAST);
    const before = await fileStateOf(core);
    await shows(page, 'Mapa výletu', 'the cold start: Mapa výletu');
    await must(backButton(page), 'the cold start: the app bar has Back');
    await back(page, 'from the cold start');
    await needMenu(page, `${by} from the cold start`);
    assert.equal(await backButton(page).count(), 0, 'the Menu page has no Back');
    assert.equal(await systemBack(page), 'handled', 'one more: handled, the app stays in front (D-3154)');
    assert.equal(await mainName(page), 'Menu', 'still the Menu page');
    // menu → Books → Mapa bez severu → Back → Back
    await openBook(page);
    await back(page, 'from the book');
    await shows(page, 'Books', `${by} from the book: Books`);
    await back(page, 'from Books');
    await needMenu(page, `${by} from Books`);
    // Books → Mapa bez severu → Menu → Back
    await openBook(page);
    await openMenu(page);
    await needMenu(page, 'a tap on Menu');
    assert.equal(await backButton(page).count(), 0, 'after a tap on Menu there is nothing to go back to');
    assert.equal(await systemBack(page), 'handled', 'Back there stays in the app (D-3154)');
    assert.equal(await mainName(page), 'Menu', 'Menu starts over from the root: still the Menu page');
    await assertZeroWrites(core, before, 'Menu and Back');
    await page.close();
  }

  // a tap on Menu while the Menu page shows: to the top, nothing added
  const small = await phonePage(browser);
  await startPhone(small, { route: 'menu', viewport: SMALL });
  await needMenu(small, 'the start route');
  const pos = await scrollPage(small, { to: 60 });
  assert.ok(Math.abs(pos - 60) <= 1, `setup: the page is scrolled (${pos})`);
  await barButton(small, 'Menu').click();
  assert.equal(await eventually(() => mainScroll(small), (y) => y === 0, 1500), 0, 'Menu again: the page is at its top');
  assert.equal(await mainName(small), 'Menu', 'and still the Menu page');
  assert.equal(await systemBack(small), 'handled', 'Back there stays in the app (D-3154)');
  assert.equal(await mainName(small), 'Menu', 'it added nothing to the history');
  await small.close();

  // text typed right before leaving is saved once (T1)
  for (const how of ['Back', 'Menu'] as const) {
    const page = await phonePage(browser);
    const core = await startPhone(page, { vault: editVault(), route: `note/${PE.psani}`, now: EDIT_NOW });
    await needBody(page, 'Psaní');
    await tapToEdit(page, 'Konec');
    await setCaret(page, 'Konec.', 'end');
    await ime(page, [{ text: 'Ž' }]);
    await keyboard(page, false);
    if (how === 'Back') assert.equal(await systemBack(page), 'handled', 'Back: handled'); else await barButton(page, 'Menu').click();
    await needMenu(page, `${how} after typing`);
    await eventually(() => writeCalls(core), (w) => w.length >= 1, 3000);
    await sleep(1200);
    assert.deepEqual(await writeCalls(core), [{ cmd: 'note_write', path: nfc(PE.psani) }], `${how}: the text is saved by exactly one note_write`);
    assert.ok(((await core.files())[nfc(PE.psani)] ?? '').includes('Konec.Ž'), `${how}: with the typed text`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-23

/** One system Back that must show tab `k` of the note titled `title`. */
async function backToTab(page: Page, k: TabKey, title: string, what: string) {
  assert.equal(await systemBack(page), 'handled', `${what}: handled`);
  assert.ok(await shownTitleIs(page, title), `${what}: still on ${title}`);
  assert.ok(await selectedIs(page, k), `${what}: ${TAB_NAME[k]} is selected`);
}
const SAMPLE_CHIP = 'Odkazy v textu';

test('fr_nav_03_ac23_back_goes_to_the_note', async ({ browser }) => {
  test.setTimeout(300_000);
  // Links → Graph → Links, then two Backs, with Note's scroll position (360 × 800, where Note and Links scroll)
  let page = await phonePage(browser);
  let core = await startTabs(page, { fixture: 'links', route: 'search', viewport: SMALL });
  const before = await fileStateOf(core);
  await openNote(page, 'Cíl');
  const notePos = await scrollPanel(page, 'note', { to: 90 });
  await tapTab(page, 'links');
  await sleep(300);
  const linksPos = await scrollPanel(page, 'links', { to: 70 });
  assert.ok(notePos > 1 && linksPos > 1, `setup: Note and Links are scrolled (${notePos}, ${linksPos})`);
  await tapTab(page, 'graph');
  await tapTab(page, 'links');
  await scrollIs(() => panelScroll(page, 'links'), linksPos, 'Links again');
  await backToTab(page, 'note', 'Cíl', 'Back 1');
  assert.ok(await eventually(() => panelOf(page, 'note').getByRole('heading', { level: 1 }).first().evaluate((h) => h === document.activeElement), (v) => v, 1500), 'Back 1: the focus is on the shown page\'s h1 (contract §5)');
  await scrollIs(() => panelScroll(page, 'note'), notePos, 'Back 1, Note');
  assert.equal(await systemBack(page), 'handled', 'Back 2');
  assert.ok(await routeIs(page, core, 'search'), 'Back 2: search');

  // the same from every tab
  for (const k of ['properties', 'outline', 'links', 'graph'] as const) {
    await openNote(page, 'Cíl');
    await tapTab(page, k === 'graph' ? 'links' : 'graph');
    await tapTab(page, k);
    await backToTab(page, 'note', 'Cíl', `Back from ${k}`);
    assert.equal(await systemBack(page), 'handled', `Back from ${k}, then from Note`);
    assert.ok(await routeIs(page, core, 'search'), `Back from ${k}, then from Note: search`);
  }

  // from a Links sub-tab, also after a second tap on Links
  await openNote(page, 'Cíl');
  await tapTab(page, 'links');
  await tapTab(page, 'links');
  await tapSubTab(page, 'related');
  await backToTab(page, 'note', 'Cíl', 'Back from Links › Related (after a second tap on Links)');
  assert.equal(await systemBack(page), 'handled', 'the next Back');
  assert.ok(await routeIs(page, core, 'search'), 'the next Back: search');

  // Links → chip → Outline → Back three times
  await openNote(page, 'Cíl');
  await tapTab(page, 'links');
  await (await must(panelOf(page, 'links').locator('a[data-link-kind="note"]').filter({ hasText: new RegExp(`^${SAMPLE_CHIP}$`) }).first(), `the chip ${SAMPLE_CHIP}`)).click();
  assert.ok(await shownTitleIs(page, SAMPLE_CHIP), `the chip opens ${SAMPLE_CHIP}`);
  assert.ok(await selectedIs(page, 'note'), 'on its Note tab');
  await tapTab(page, 'outline');
  await backToTab(page, 'note', SAMPLE_CHIP, 'Back 1 after the chip');
  await backToTab(page, 'links', 'Cíl', 'Back 2 after the chip');
  await backToTab(page, 'note', 'Cíl', 'Back 3 after the chip');

  // a note opened from a chip starts on its Note tab
  await tapTab(page, 'links');
  await (await must(panelOf(page, 'links').locator('a[data-link-kind="note"]').filter({ hasText: new RegExp(`^${SAMPLE_CHIP}$`) }).first(), `the chip ${SAMPLE_CHIP} again`)).click();
  assert.ok(await shownTitleIs(page, SAMPLE_CHIP), `the chip opens ${SAMPLE_CHIP} again`);
  await backToTab(page, 'links', 'Cíl', 'one Back from the fresh note');
  await (await must(backButton(page), 'the app bar\'s Back')).click();
  assert.ok(await selectedIs(page, 'note'), 'the app bar\'s Back shows Note too');
  assert.ok(await shownTitleIs(page, 'Cíl'), 'on the same note');
  assert.deepEqual((await uiSets(core)).filter((s) => /trail/i.test(JSON.stringify(s ?? null))), [], 'the steps are stored nowhere (memory only)');
  await assertZeroWrites(core, before, 'the tab steps');
  await page.close();

  // after the outline's jump the Note tab shows, so Back leaves the note
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'outline', route: 'search' });
  await openNote(page, 'Plán offsitu 2026');
  const was = await scrollPanel(page, 'note', { to: 40 });
  assert.ok(was > 1, `setup: the Note tab is scrolled (${was})`);
  await tapTab(page, 'outline');
  await (await must(outlineItems(page).filter({ hasText: /^Den 2$/ }).first(), 'the row Den 2')).click();
  assert.ok(await selectedIs(page, 'note'), 'the jump selects Note');
  const at = await eventually(() => panelScroll(page, 'note'), (y) => Math.abs(y - was) > 20, 1500);
  assert.ok(Math.abs(at - was) > 20, `at the heading (${was} → ${at})`);
  await sleep(300);
  assert.equal(await systemBack(page), 'handled', 'Back after the jump');
  assert.ok(await routeIs(page, core, 'search'), 'leaves Plán to search');
  await page.close();

  // the graph's Full screen
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'graph', route: 'search' });
  await openNote(page, 'Plán čtvrtletí');
  await tapTab(page, 'properties');
  await tapTab(page, 'graph');
  await (await must(fullScreenButton(page), 'Full screen', 6000)).click();
  assert.ok(await routeIs(page, core, `graph/${T.gPlan}`), 'Full screen opens the graph page');
  await backToTab(page, 'graph', 'Plán čtvrtletí', 'Back from Full screen');
  await backToTab(page, 'note', 'Plán čtvrtletí', 'then Back to Note');
  await page.close();

  // a typed property value is committed once by Back (T2)
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'types', route: 'search' });
  await openNote(page, '2026-10-07 Porada', 'Porada');
  await tapTab(page, 'outline');
  await tapTab(page, 'properties');
  const field = await propField(page, 'Místo');
  await field.fill('Sál B');
  await keyboard(page, true);
  await keyboard(page, false);
  await backToTab(page, 'note', '2026-10-07 Porada', 'Back with Sál B typed');
  await eventually(() => writeCalls(core), (w) => w.length >= 1, 2500);
  await sleep(1200);
  assert.deepEqual(await writeCalls(core), [{ cmd: 'note_write', path: nfc(T.porada) }], 'Sál B is committed by exactly one note_write');
  assert.equal(((await core.files())[nfc(T.porada)] ?? '').split('místo: Sál B').length - 1, 1, 'the file holds místo: Sál B once');
  await page.close();

  // the merge banner and the deleted alert hold Back
  for (const what of ['the merge banner', 'the deleted alert'] as const) {
    page = await phonePage(browser);
    const ec = await startPhone(page, { vault: editVault(), route: `note/${PE.psani}`, now: EDIT_NOW });
    await needBody(page, 'Psaní');
    await tapTab(page, 'outline');
    await tapTab(page, 'note');
    await ec.writeControl({ hold: true });
    await tapToEdit(page, 'Konec');
    await setCaret(page, 'Konec.', 'end');
    await ime(page, [{ text: 'X' }]);
    await keyboard(page, false);
    const theirs = editVault().files[nfc(PE.psani)].replace('Konec.', 'Konec z jiného zařízení.');
    await ec.setFile(PE.psani, what === 'the merge banner' ? theirs : null);
    await ec.release();
    const alert = what === 'the merge banner' ? mergeBanner(page) : page.getByRole('alert').filter({ hasText: 'This note was deleted outside Tegg' });
    await must(alert, what, 3000);
    for (const n of [1, 2]) {
      assert.equal(await systemBack(page), 'handled', `${what}: Back ${n} is handled`);
      assert.ok(await h1Is(page, 'Psaní'), `${what}: Back ${n} keeps the route`);
      assert.ok(await selectedIs(page, 'note'), `${what}: Back ${n} keeps the tab`);
      assert.ok(await alert.evaluate((a) => a.contains(document.activeElement)), `${what}: Back ${n} focuses it`);
    }
    if (what === 'the merge banner') {
      await alert.getByRole('button', { name: 'Keep theirs', exact: true }).click();
      assert.equal(await eventually(() => alert.count(), (n) => n === 0, 3000), 0, 'Keep theirs ends the banner');
      assert.equal(await systemBack(page), 'handled', 'then Back from Note');
      await needMenu(page, 'Back from the start\'s note');
    }
    await page.close();
  }
});
