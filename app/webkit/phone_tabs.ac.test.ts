// Slice AND-6, L5p (projects `phone-webkit`, `phone-chromium`; D-2009): docs/acceptance/android-note-tabs.md
// - FR-UX-04 AC-15 (five tabs between Back and ⋯), AC-16 (48 px targets, the name fit rule), AC-17 (four bottom-bar
//   items), AC-18 (tabs only on notes), AC-19 (switching keeps each tab's place), AC-20 (`More actions`), AC-21 (title
//   and save state on the tab pages);
// - FR-NAV-03 AC-21 (Back with tabs, L5p order with `systemBack()`); FR-UX-03 AC-70 (tab controls are commands);
//   AR-03 AC-19 (L5p DOM walk and IPC tour; L5 with 'macos'); FR-UX-08 AC-43 (names, roles, states); FR-UX-05 AC-38
//   (contrast in both themes); NFR-OTH-02 AC-36 (pseudo-locale); FR-SYN-06 AC-68 (a tab tour writes nothing), AC-69
//   (a switch never loses or doubles an edit); FR-STO-07 AC-22 (no tab is stored).
// Contract docs/contracts/android-note-tabs.md §2…§10; harness ./phone-tabs-helpers.ts.
// Red-test readings (reported): "Neplatná (`editor/`, read view)" is read as the backlinks fixture's
// `Pages/Neplatná hlavička.md` (invalid frontmatter, read view; `editor/` has no note of that name); "a pinned item" in
// AC-15 is a `.tegg/pinned.yml` written at runtime into the test's copy; the ui-state diff of FR-SYN-06 AC-68 /
// FR-STO-07 AC-22 compares each `ui_state_set` with the state before it.
// Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  appBar, assertZeroWrites, backButton, barButton, bottomBar, controls, desktopPage, eventually, fileStateOf, flat, formatButton, keyboard, mainName, menuPage,
  moreButton, moreMenu, must, nfc, noteBody, phonePage, rect, runById, seen, setCaret, sidewaysOverflow, sleep, startDesktop, unwrappedTexts,
  writeCalls, FRAME, LANDSCAPE, RA9_ROUTES, SMALL, WRITE_COMMANDS, mergeBanner, touchDrag, rx,
} from './phone-helpers';
import {
  callIndex, callsSince, czechCatalog, fullScreenButton, hitBox, historyState, linksTablist, needTabs, noteTabFit, noteTabHook, noteTabs, openFromSearch,
  openNote, overlap, panelH1, panelOf, panelScroll, propRow, routeIs, routeNow, scrollNoteTo, scrollPanel, selectedIs, selectedTabs, shownPanel,
  shownTitleIs, startTabs, subTab, systemBack, tabEl, tabSaveState, tapSubTab, tapTab, T, TAB_KEYS, TAB_NAME, uiSets, firstVisibleInNote, outlineItems,
  depthButton, tabCanvas, FIXTURES, manyLinking, propField, titleH1Count, backlinksPage, graphControls, outlineTree, propsList, type TabKey, type TabsHandle,
} from './phone-tabs-helpers';
import { nodeNames, previewSheet, tapNode, nodeKeys, doubleTap, pressAt, markRect, centreOf } from './phone-graph-helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { pseudoLocale } from './helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

const NOTE_VIEWS = 'Note views';
/** The banner's direct controls in DOM order: `Back`, the tablist, `More actions` (names or roles). */
async function bannerOrder(page: Page): Promise<string[]> {
  return appBar(page).first().evaluate((b) => {
    const out: string[] = [];
    for (const e of b.querySelectorAll('button, [role="tablist"], h1, h2, [role="heading"]') as NodeListOf<HTMLElement>) {
      if (e.closest('[role="tablist"]') && e.getAttribute('role') !== 'tablist') continue;
      if (e.getClientRects().length === 0) continue;
      const role = e.getAttribute('role') ?? (/^H\d$/.test(e.tagName) ? 'heading' : 'button');
      out.push(role === 'tablist' ? `tablist:${e.getAttribute('aria-label') ?? ''}` : role === 'heading' ? 'heading' : (e.getAttribute('aria-label') ?? e.innerText ?? '').trim());
    }
    return out;
  });
}
/** Every tab's name, selection, icon and visible text. */
async function tabInfo(page: Page) {
  return noteTabs(page).first().evaluate((l) => ([...l.querySelectorAll('[role="tab"]')] as HTMLElement[]).map((t) => {
    const svg = t.querySelector('svg');
    return {
      key: t.getAttribute('data-note-tab'), name: (t.getAttribute('aria-label') ?? '').normalize('NFC'), selected: t.getAttribute('aria-selected'),
      controls: t.getAttribute('aria-controls'), icon: !!svg && svg.getAttribute('aria-hidden') === 'true',
      // the Links badge (RA31, `aria-hidden`) is text inside an unselected tab; the name is what must not show (D-3065)
      visibleText: [...t.querySelectorAll('*')].filter((e) => e.closest('.phone-tab-badge') === null && e.getClientRects().length > 0 && [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim()))
        .map((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? '').join('')).join(' ').replace(/\s+/g, ' ').trim(),
      command: t.getAttribute('data-command'), tabindex: t.getAttribute('tabindex'), description: t.getAttribute('aria-description') ?? '',
    };
  })).catch(() => []);
}
/** Each panel's key and whether it is `hidden` (out of the accessibility tree). */
async function panelsHidden(page: Page): Promise<Record<string, boolean>> {
  return page.evaluate(() => Object.fromEntries([...document.querySelectorAll('section[role="tabpanel"][data-note-panel]')].map((p) => [p.getAttribute('data-note-panel'), (p as HTMLElement).hidden || getComputedStyle(p).display === 'none'])));
}
async function startCil(page: Page, o: { viewport?: { width: number; height: number }; prelude?: string; theme?: 'light' | 'dark' } = {}): Promise<TabsHandle> {
  const core = await startTabs(page, { fixture: 'links', viewport: o.viewport, prelude: o.prelude, theme: o.theme });
  await openNote(page, 'Cíl');
  return core;
}
const writesOf = async (core: TabsHandle) => (await core.calls()).filter((c) => WRITE_COMMANDS.includes(c.cmd)).map((c) => c.cmd);

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-15

test('fr_ux_04_ac15_five_note_tabs_in_the_app_bar', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const size of [FRAME, SMALL]) {
    const page = await phonePage(browser);
    const how = `${size.width} × ${size.height}`;
    const core = await startCil(page, { viewport: size });
    assert.deepEqual(await bannerOrder(page), ['Back', `tablist:${NOTE_VIEWS}`, 'More actions'], `${how}: the banner holds Back, the tablist Note views, More actions, in this order, and no heading`);
    const info = await tabInfo(page);
    assert.deepEqual(info.map((t) => t.name), ['Note', 'Properties', 'Outline', 'Links', 'Graph'], `${how}: exactly five tabs in order`);
    assert.deepEqual(info.map((t) => t.selected), ['true', 'false', 'false', 'false', 'false'], `${how}: Note is the only selected tab`);
    assert.ok(info.every((t) => t.icon), `${how}: each tab has an svg icon with aria-hidden="true"`);
    assert.deepEqual(info.filter((t) => t.selected !== 'true' && t.visibleText !== '').map((t) => t.name), [], `${how}: an unselected tab has no visible text`);
    assert.deepEqual(await panelsHidden(page), { note: false, properties: true, outline: true, links: true, graph: true }, `${how}: only the Note panel is shown`);
    assert.equal(await page.getByRole('tabpanel', { name: 'Properties' }).count(), 0, `${how}: hidden panels are not in the accessibility tree`);
    // the shown panel fills the space between the app bar and the bottom bar
    const bar = await rect(appBar(page)), nav = await rect(bottomBar(page)), p = await rect(shownPanel(page));
    assert.ok(bar && nav && p, `${how}: the banner, the bottom bar and the panel have boxes`);
    const vw = await page.evaluate(() => innerWidth);
    assert.ok(Math.abs(p!.top - bar!.bottom) <= 1, `${how}: the panel's top equals the banner's bottom (${p!.top} vs ${bar!.bottom})`);
    assert.ok(Math.abs(p!.bottom - nav!.top) <= 1, `${how}: the panel's bottom equals the bottom bar's top (${p!.bottom} vs ${nav!.top})`);
    assert.ok(Math.abs(p!.width - vw) <= 1, `${how}: the panel is the viewport's width (${p!.width} vs ${vw})`);
    const side = await sidewaysOverflow(page);
    assert.ok(side.scrollWidth <= side.innerWidth, `${how}: no sideways page scroll (FR-UX-04 AC-6)`);
    // tapping each tab: selection and panel follow, the route, history and nav_opened don't
    const hist = await historyState(page);
    const from = await callIndex(core);
    for (const k of ['properties', 'outline', 'links', 'graph', 'note'] as TabKey[]) {
      await tapTab(page, k);
      assert.ok(await selectedIs(page, k), `${how}: tapping ${TAB_NAME[k]} selects it`);
      const hidden = await panelsHidden(page);
      assert.deepEqual(Object.entries(hidden).filter(([, h]) => !h).map(([key]) => key), [k], `${how}: only ${TAB_NAME[k]}'s panel is shown`);
    }
    assert.deepEqual(await historyState(page), hist, `${how}: the route (location) and the history length are unchanged`);
    assert.equal((await callsSince(core, 'nav_opened', from)).length, 0, `${how}: no nav_opened for a tab switch`);
    // reopening Cíl shows Note whatever was selected before (D-3044): from search, from a chip, from a pinned item
    await tapTab(page, 'links');
    await openNote(page, 'Cíl');
    assert.ok(await selectedIs(page, 'note'), `${how}: Cíl from search opens on Note`);
    await page.close();
  }
  // from a chip in Odkazy v textu
  const page = await phonePage(browser);
  await startTabs(page, { fixture: 'links', route: `note/${T.odkazy}` });
  await needTabs(page, 'Odkazy v textu');
  await tapTab(page, 'outline');
  // the chips are in the Note panel: back to it, then the chip in the shown panel (D-3065)
  await tapTab(page, 'note');
  await (await must(shownPanel(page).locator('a[data-link-kind="note"], [data-wikilink]').filter({ hasText: /^Cíl$/ }).first(), 'a chip of Cíl in Odkazy v textu')).click();
  assert.ok(await shownTitleIs(page, 'Cíl'), 'the chip opens Cíl');
  assert.ok(await selectedIs(page, 'note'), 'Cíl from a chip opens on Note');
  await page.close();
  // from a pinned item and a cold start landing on Cíl (FR-HOM-04 AC-1)
  const pinned = await phonePage(browser);
  const core = await startTabs(pinned, {
    fixture: 'links', route: 'inbox',
    edit: (f) => { f['.tegg/pinned.yml'] = `# Tegg sidebar pins (FR-HOM-02). Pin, unpin and reorder them in the sidebar.\nversion: 1\npins:\n  - id: ${/^id: (\S+)$/m.exec(f[nfc(T.cil)] ?? '')?.[1]}\n    path: ${T.cil}\n`; },
  });
  void core;
  await (await must(barButton(pinned, 'Menu'), 'Menu')).click();
  // the Menu page replaced the drawer (D-3121)
  await (await must(menuPage(pinned).getByRole('link', { name: /^Cíl$/ }), 'the pinned Cíl on the Menu page')).click();
  await needTabs(pinned, 'Cíl from a pin');
  assert.ok(await selectedIs(pinned, 'note'), 'Cíl from a pinned item opens on Note');
  await pinned.close();
  const cold = await phonePage(browser);
  await startTabs(cold, { fixture: 'links', route: `note/${T.cil}` });
  await needTabs(cold, 'Cíl at a cold start');
  assert.ok(await selectedIs(cold, 'note'), 'a cold start landing on Cíl shows Note');
  await cold.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-16

async function fitChecks(page: Page, how: string, positive: TabKey[] | 'all' | null) {
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    await sleep(150);
    const w = `${how}, ${TAB_NAME[k]} selected`;
    const tabs = await Promise.all(TAB_KEYS.map((x) => hitBox(tabEl(page, x))));
    const hasBack = await seen(backButton(page), 200);
    const back = hasBack ? await hitBox(backButton(page)) : null;
    const more = await hitBox(moreButton(page));
    const all = [...tabs, ...(back ? [back] : []), more];
    const small = all.filter((b) => b.right - b.left < 48 - 0.5 || b.bottom - b.top < 48 - 0.5);
    assert.deepEqual(small, [], `${w}: every tab, Back and More actions has a hit area of at least 48 × 48`);
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.ok(!overlap(all[i], all[j]), `${w}: hit areas ${i} and ${j} don't overlap`);
    const list = await rect(noteTabs(page));
    const backR = hasBack ? await rect(backButton(page)) : null;
    const moreR = await rect(moreButton(page));
    assert.ok(list && moreR, `${w}: the tablist and More actions have boxes`);
    if (backR) assert.ok(list!.left >= backR.right - 0.5, `${w}: the tablist starts after Back's right edge`);
    assert.ok(list!.right <= moreR!.left + 0.5, `${w}: the tablist ends before More actions' left edge`);
    const sc = await noteTabs(page).first().evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
    assert.ok(sc.sw <= sc.cw, `${w}: the tablist never scrolls (${sc.sw} ≤ ${sc.cw})`);
    const name = await tabEl(page, k).first().evaluate((t) => {
      const n = t.querySelector('.phone-note-tab-name') as HTMLElement | null;
      if (!n || n.getClientRects().length === 0) return null;
      const lines = n.getClientRects().length;
      return { text: (n.innerText ?? '').trim(), sw: n.scrollWidth, cw: n.clientWidth, lines, ellipsis: /…/.test(n.innerText ?? '') };
    });
    if (name) {
      assert.ok(name.sw <= name.cw + 0.5 && name.lines === 1 && !name.ellipsis, `${w}: a shown name is whole on one line (${JSON.stringify(name)})`);
    }
    const fit = await noteTabFit(page);
    assert.ok(fit && fit !== 'no hook', `${w}: __TEGG_TEST__.noteTabFit() answers (contract §4.3)`);
    const f = fit as { available: number; nameWidth: number; nameShown: boolean };
    assert.equal(f.nameShown, 4 * 48 + 48 + f.nameWidth + 12 <= f.available, `${w}: the name is shown exactly when the tablist then fits (D-3049: ${JSON.stringify(f)})`);
    assert.equal(!!name, f.nameShown, `${w}: the name is rendered iff noteTabFit says it is shown (not merely hidden)`);
    if (positive === 'all' || (positive && positive.includes(k))) assert.ok(name, `${w}: the selected ${TAB_NAME[k]} shows its name (positive control)`);
  }
}

test('fr_ux_04_ac16_tab_targets_and_the_name_fit_rule', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const pseudo of [false, true]) {
    const page = await phonePage(browser);
    await startCil(page, { prelude: pseudo ? pseudoLocale : undefined });
    const lang = pseudo ? 'pseudo-locale' : 'English';
    await fitChecks(page, `412 × 915, ${lang}`, pseudo ? null : ['note', 'links', 'graph']);
    await page.setViewportSize(SMALL);
    await sleep(300);
    await fitChecks(page, `360 × 800, ${lang}`, null);
    await page.setViewportSize(LANDSCAPE);
    await sleep(300);
    await fitChecks(page, `915 × 412, ${lang}`, pseudo ? null : 'all');
    await page.close();
  }
  // a cold start landing on Cíl has Back too, to the Menu page (RA35, FR-NAV-03 AC-22): the rules hold
  const page = await phonePage(browser);
  await startTabs(page, { fixture: 'links', route: `note/${T.cil}` });
  await needTabs(page, 'Cíl at a cold start');
  assert.equal(await backButton(page).count(), 1, 'setup: Back at a cold start');
  await fitChecks(page, 'a cold start, 412 × 915', ['note', 'links', 'graph']);
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-17

async function barChecks(page: Page, route: string, size: { width: number; height: number }) {
  const how = `${route} at ${size.width} × ${size.height}`;
  const nav = await must(bottomBar(page), `${how}: navigation "Main"`, 6000);
  const btns = await nav.getByRole('button').evaluateAll((bs) => bs.map((b) => ({ name: (b.getAttribute('aria-label') ?? (b as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim(), label: ((b as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim(), current: b.getAttribute('aria-current'), icon: !!b.querySelector('svg'), layer: b.hasAttribute('aria-haspopup') || b.hasAttribute('aria-expanded') })));
  assert.deepEqual(btns.map((b) => b.name), ['Menu', 'Search', 'New', 'Today'], `${how}: exactly Menu, Search, New, Today`);
  assert.ok(btns.every((b) => b.icon && b.label.length > 0), `${how}: each is an icon with a visible label`);
  assert.equal(btns[0].layer, false, `${how}: Menu has no aria-haspopup and no aria-expanded (RA35)`);
  for (const n of ['Menu', 'Search', 'New', 'Today'] as const) {
    const h = await hitBox(barButton(page, n));
    assert.ok(h.right - h.left >= 47.5 && h.bottom - h.top >= 47.5, `${how}: ${n}'s hit area is at least 48 × 48`);
    if (size.width === 360) {
      const lines = await barButton(page, n).first().evaluate((b) => { const l = [...b.querySelectorAll('span, div')].find((e) => (e as HTMLElement).innerText?.trim()) as HTMLElement | undefined; if (!l) return 0; const lh = parseFloat(getComputedStyle(l).lineHeight) || 16; return Math.round(l.getBoundingClientRect().height / lh); });
      assert.ok(lines <= 2, `${how}: ${n}'s label is whole in at most two lines`);
    }
  }
  const graphNamed = await page.evaluate(() => [...document.querySelectorAll('button, a, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [aria-label]')]
    .filter((e) => (e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '').trim() === 'Graph')
    // D-3377: the Menu page's Graph entry (the vault graph, D-3351) is named Graph too.
    .filter((e) => !e.closest('[role="tablist"][aria-label="Note views"]') && !(e.tagName === 'H1') && e.getAttribute('data-command') !== 'graph.vault')
    .map((e) => e.outerHTML.slice(0, 80)));
  assert.deepEqual(graphNamed, [], `${how}: no element is named Graph outside a note's tablist and the graph page's h1`);
  assert.equal(await page.locator('[data-command="phone.graph"]').count(), 0, `${how}: no control carries data-command="phone.graph"`);
  const current = btns.filter((b) => b.current === 'page').map((b) => b.name);
  return current;
}

test('fr_ux_04_ac17_four_item_bottom_bar', async ({ browser }) => {
  test.setTimeout(400_000);
  const routes = [...RA9_ROUTES];
  for (const size of [FRAME, SMALL, LANDSCAPE]) {
    for (const route of routes) {
      const page = await phonePage(browser);
      await startTabs(page, { fixture: 'phone', route, viewport: size });
      await sleep(300);
      const current = await barChecks(page, route, size);
      const want = route === 'menu' ? ['Menu'] : route === 'search' ? ['Search'] : route === 'today' || route === `daily/${'2026-11-19'}` ? ['Today'] : [];
      assert.deepEqual(current, want, `${route} at ${size.width}: aria-current="page" on ${want.join() || 'nothing'}`);
      await page.close();
    }
    // graph/<path>: no item is current
    const page = await phonePage(browser);
    await startTabs(page, { fixture: 'graph', route: 'graph/Pages/Plán čtvrtletí.md', viewport: size });
    await must(page.locator('[data-graph-canvas]'), 'the full-screen graph', 8000);
    assert.deepEqual(await barChecks(page, 'graph/Pages/Plán čtvrtletí.md', size), [], 'on graph/<path> no item is current');
    await page.close();
  }
  // a note: the tablist's Graph is the only Graph; the bar still has four items
  const note = await phonePage(browser);
  await startCil(note);
  await barChecks(note, 'note/Pages/Cíl.md', FRAME);
  await note.close();
  // Slice VG (D-3351, D-3379; was AP-2451's not-offered `graph`): the route `graph` opens the vault graph.
  const g = await phonePage(browser);
  await startTabs(g, { fixture: 'graph', route: 'graph' });
  assert.ok(await eventually(() => g.getByRole('heading', { name: 'Graph of the vault', exact: true }).count(), (n) => n > 0, 5000), 'graph opens the vault graph');
  assert.ok(await eventually(() => g.locator('[data-graph-canvas]').count(), (n) => n > 0, 5000), 'graph: the graph page');
  await g.close();
  // hidden while the keyboard is shown
  const k = await phonePage(browser);
  await startTabs(k, { fixture: 'edit', route: `note/${T.psani}` });
  await needTabs(k, 'Psaní');
  await keyboard(k, true);
  await sleep(300);
  assert.ok(!(await seen(bottomBar(k), 300)), 'the bar is hidden while the on-screen keyboard is shown (RA8)');
  await k.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-18

test('fr_ux_04_ac18_tabs_only_on_notes', async ({ browser }) => {
  test.setTimeout(400_000);
  const withTabs: [Parameters<typeof startTabs>[1]['fixture'], string, string[]?][] = [
    ['links', `note/${T.cil}`], ['links', `note/${T.osamela}`], ['links', 'daily/2026-10-07'], ['graph', 'note/Images/Graf výdajů.md'],
    ['links', 'note/Pages/Neplatná hlavička.md'], ['edit', 'note/Pages/Poznámka.md', ['Pages/Poznámka.md']],
  ];
  for (const [fixture, route, nfd] of withTabs) {
    const page = await phonePage(browser);
    await startTabs(page, {
      fixture, route, nfdNames: nfd,
      edit: nfd ? (f) => { f['Pages/Poznámka.md'] = '---\nid: 01JBAN3000000000000000P001\ntype: page\ntitle: Poznámka\n---\nText poznámky.\n'; } : undefined,
    });
    await needTabs(page, route);
    assert.equal(await tabEl(page, 'note').count(), 1, `${route}: the five tabs`);
    assert.equal(await appBar(page).getByRole('heading').count(), 0, `${route}: no heading in the app bar`);
    await page.close();
  }
  const without: [Parameters<typeof startTabs>[1]['fixture'], string][] = [
    ['inbox', 'inbox'], ['outline', 'daily/2026-11-13'], ['links', 'type/page'], ['phone', 'queries'], ['phone', 'query/Rozečtené'], ['phone', 'tags'],
    ['graph', 'tag/účty'], ['links', 'search'], ['links', 'conflicts'], ['links', 'settings'], ['graph', 'graph/Pages/Plán čtvrtletí.md'], ['links', 'new/page'],
  ];
  for (const [fixture, route] of without) {
    const page = await phonePage(browser);
    await startTabs(page, { fixture, route });
    // on `search` the app bar holds the search field instead of the h1 (as phone_frame's AC-3 accepts; D-3065)
    await must(route === 'search' ? appBar(page).getByRole('search') : appBar(page).getByRole('heading', { level: 1 }), `${route}: RA8's app bar with the h1`, 6000);
    assert.equal(await page.getByRole('tablist', { name: NOTE_VIEWS }).count(), 0, `${route}: no tablist Note views`);
    await page.close();
  }
  // new/page: the first write turns it into note/Pages/Výlet.md with the tabs, caret at the body's start, keyboard kept
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'links', route: 'new/page' });
  const title = await must(page.getByRole('main').getByRole('textbox', { name: /^⟦?Title⟧?$/ }), 'the draft\'s Title field', 6000);
  await title.click();
  await keyboard(page, true);
  await title.fill('Výlet');
  await title.press('Enter');
  assert.ok(await routeIs(page, core, 'note/Pages/Výlet.md', 5000), 'the route becomes note/Pages/Výlet.md');
  await needTabs(page, 'Výlet');
  assert.ok(await selectedIs(page, 'note'), 'Note is selected');
  const caret = await page.evaluate(() => { const s = getSelection(); const b = document.querySelector('[role="textbox"][aria-label="Note body"]'); return { inBody: !!s && s.rangeCount > 0 && !!b && b.contains(s.anchorNode), off: s?.anchorOffset ?? -1 }; });
  assert.ok(caret.inBody && caret.off === 0, `the caret stays at the start of the body (${JSON.stringify(caret)})`);
  const kb = await page.evaluate(() => (window as any).__TEGG_TEST__?.keyboardShown?.() ?? null);
  if (kb !== null) assert.equal(kb, true, 'the keyboard stays shown');
  await page.close();
  // the virtual day: the first keystroke creates it (daily_create) and shows the tabs
  const day = await phonePage(browser);
  const dcore = await startTabs(day, { fixture: 'outline', route: 'daily/2026-11-13' });
  const body = await must(noteBody(day), 'the virtual day\'s Note body', 6000);
  await body.click();
  await day.keyboard.type('X');
  await needTabs(day, 'the day after its first keystroke');
  assert.ok(await selectedIs(day, 'note'), 'the tabs show with Note selected');
  const created = await eventually(async () => (await dcore.calls()).filter((c) => c.cmd === 'daily_create').length, (n) => n >= 1, 3000);
  assert.equal(created, 1, 'one daily_create');
  const file = await eventually(async () => (await dcore.files())['Daily/2026-11-13.md'] ?? '', (t) => t.includes('X'), 3000);
  assert.ok(file.includes('X'), 'the typed character is in the file');
  await day.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-19

test('fr_ux_04_ac19_switching_keeps_each_tabs_place', async ({ page }) => {
  test.setTimeout(180_000);
  const core = await startTabs(page, { fixture: 'outline', route: `note/${T.plan}` });
  await needTabs(page, 'Plán');
  const before = await fileStateOf(core);
  await scrollNoteTo(page, 'Den 1');
  await setCaret(page, 'Den 1', 'end').catch(() => undefined);
  const first = await firstVisibleInNote(page);
  assert.match(first, /^Den 1/, `setup: Den 1 is the first visible block ("${first}")`);
  const editorNode = await page.evaluateHandle(() => document.querySelector('[role="textbox"][aria-label="Note body"]'));
  const docBefore = await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.text?.() ?? null);
  const undoBefore = await page.evaluate(() => { const e = (window as any).__TEGG_TEST__?.editor; return typeof e?.undoDepth === 'function' ? e.undoDepth() : 'no hook'; });
  assert.notEqual(undoBefore, 'no hook', '__TEGG_TEST__.editor.undoDepth() exists');
  for (const k of ['properties', 'links', 'graph', 'note'] as TabKey[]) await tapTab(page, k);
  assert.match(await firstVisibleInNote(page), /^(Den 1|Ráno: strategie|Program)/, 'Note again shows Den 1 as the first visible block (± one line)');
  assert.equal(await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.text?.() ?? null), docBefore, 'the editor\'s document is unchanged');
  assert.equal(await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.undoDepth?.()), undoBefore, 'the same undo depth');
  assert.ok(await page.evaluate((n) => n === document.querySelector('[role="textbox"][aria-label="Note body"]'), editorNode), 'the editor element is the same DOM node (not re-created)');
  // with the keyboard shown, another tab hides it; the app bar stays at the top; Note again shows no keyboard
  await keyboard(page, true);
  const ime0 = (await core.imeCalls()).length;
  await tapTab(page, 'outline');
  const hides = (await core.imeCalls()).slice(ime0);
  assert.ok(hides.includes(false), `leaving Note hides the keyboard (android_ime show:false; ${JSON.stringify(hides)})`);
  await keyboard(page, false);
  const bar = await rect(appBar(page));
  assert.ok(bar && Math.abs(bar.top) <= 1, `the app bar stays at the top (${bar?.top}; the 36 px status-bar inset is its padding)`);
  await tapTab(page, 'note');
  assert.ok(!(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Note body')), 'Note again: the body has no focus (no keyboard) until tapped');
  // the Outline tab scrolled to its end and the Links tab by 300 px keep their positions
  await tapTab(page, 'outline');
  const oEnd = await scrollPanel(page, 'outline', { to: 'end' });
  await tapTab(page, 'links');
  const lPos = await scrollPanel(page, 'links', { by: 300 });
  await tapTab(page, 'note');
  await tapTab(page, 'outline');
  assert.ok(Math.abs((await panelScroll(page, 'outline')) - oEnd) <= 1, 'the Outline tab keeps its scroll position');
  await tapTab(page, 'links');
  assert.ok(Math.abs((await panelScroll(page, 'links')) - lPos) <= 1, 'the Links tab keeps its scroll position');
  // a horizontal drag of 200 px either way never switches the tab
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    const p = await rect(shownPanel(page));
    for (const dx of [200, -200]) {
      const from = { x: dx > 0 ? 60 : 350, y: p!.top + p!.height / 2 };
      await page.mouse.move(from.x, from.y);
      await touchDrag(page, from, dx, 0);
      await sleep(150);
      assert.deepEqual(await selectedTabs(page), [k], `${TAB_NAME[k]}: a ${dx} px horizontal drag never switches the tab`);
    }
  }
  // rotation keeps the selected tab and its scroll position
  await tapTab(page, 'outline');
  const o2 = await scrollPanel(page, 'outline', { to: 100 });
  await page.setViewportSize(LANDSCAPE);
  await sleep(400);
  await page.setViewportSize(FRAME);
  await sleep(400);
  assert.deepEqual(await selectedTabs(page), ['outline'], 'a rotation keeps the selected tab');
  assert.ok(Math.abs((await panelScroll(page, 'outline')) - o2) <= 48, 'and its scroll position (± one line)');
  await assertZeroWrites(core, before, 'switching tabs');
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-20

test('fr_ux_04_ac20_more_actions_on_a_note', async ({ browser }) => {
  const page = await phonePage(browser);
  await startCil(page);
  const items = async () => {
    await (await must(moreButton(page), 'More actions')).click();
    const m = await must(moreMenu(page), 'menu More actions');
    const names = (await m.getByRole('menuitem').allInnerTexts()).map(flat);
    return names;
  };
  assert.deepEqual(await items(), ['Show Markdown source', 'Pin', 'Export…', 'Move to trash'], 'Cíl: More actions lists exactly Show Markdown source, Pin, Export…, Move to trash');
  await page.keyboard.press('Escape');
  assert.equal(await appBar(page).getByRole('button', { name: /Find in note/ }).count(), 0, 'no Find in note button in the app bar');
  // Show Markdown source from another tab selects Note and shows the source view
  await tapTab(page, 'links');
  await (await must(moreButton(page), 'More actions')).click();
  await (await must(moreMenu(page).getByRole('menuitem', { name: 'Show Markdown source' }), 'Show Markdown source')).click();
  assert.ok(await selectedIs(page, 'note'), 'Show Markdown source selects Note');
  await must(panelOf(page, 'note').getByRole('region', { name: /^⟦?Markdown source⟧?$/ }), 'the Note tab shows the source view');
  // no Properties dialog from any control
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    assert.equal(await page.getByRole('dialog', { name: 'Properties' }).count(), 0, `${TAB_NAME[k]}: no dialog Properties`);
  }
  await page.close();
  // Neplatná hlavička (invalid frontmatter: source view, read-only, NFR-REL-03): exactly Show formatted note (D-3065)
  const ro = await phonePage(browser);
  await startTabs(ro, { fixture: 'links', route: 'note/Pages/Neplatná hlavička.md' });
  await needTabs(ro, 'Neplatná hlavička');
  await (await must(moreButton(ro), 'More actions')).click();
  const names = (await (await must(moreMenu(ro), 'menu More actions')).getByRole('menuitem').allInnerTexts()).map(flat);
  assert.deepEqual(names, ['Show formatted note', 'Export…'], 'invalid frontmatter (source view, read-only): exactly Show formatted note and Export…');
  assert.ok(!names.some((n) => /Find in note|Properties/.test(n)), 'no Find in note or Properties item');
  await ro.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-21

test('fr_ux_04_ac21_title_and_save_state_on_tab_pages', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'edit', route: `note/${T.psani}` });
  await needTabs(page, 'Psaní');
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    const h1 = await must(panelH1(page, k), `${TAB_NAME[k]}: the h1`);
    assert.equal(flat(await h1.innerText()), 'Psaní', `${TAB_NAME[k]}: the page starts with the h1 Psaní`);
    assert.equal(await h1.getAttribute('aria-description'), 'Rename this note on the Mac.', `${TAB_NAME[k]}: its description`);
    assert.equal(await titleH1Count(page), 1, `${TAB_NAME[k]}: exactly one title h1 in the accessibility tree (the body's own h1s aside)`);
    const ime0 = (await core.imeCalls()).length;
    await h1.tap();
    await sleep(150);
    assert.ok(!(await core.imeCalls()).slice(ime0).includes(true), `${TAB_NAME[k]}: a tap on the title shows no keyboard`);
    const st = await must(tabSaveState(page, k), `${TAB_NAME[k]}: the status Save state`);
    // Slice NH (docs/acceptance/note-header.md RA36, FR-UX-04 AC-25): on Note, Save state is on the line above the h1
    const order = await panelOf(page, k).first().evaluate((p) => {
      const h = p.querySelector('h1'), s = p.querySelector('[role="status"][aria-label="Save state"]');
      return !h || !s ? 'missing' : h.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING ? 'h1, Save state' : 'Save state, h1';
    });
    assert.equal(order, k === 'note' ? 'Save state, h1' : 'h1, Save state', `${TAB_NAME[k]}: Save state ${k === 'note' ? 'is above' : 'follows'} the h1`);
    void st;
  }
  // on Note the h1 comes after the type chip
  await tapTab(page, 'note');
  const chipFirst = await panelOf(page, 'note').first().evaluate((p) => { const c = p.querySelector('a.type-chip'), h = p.querySelector('h1'); return !!c && !!h && !!(c.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING); });
  assert.ok(chipFirst, 'on Note the h1 follows the type chip');
  // a property edit on Properties: Saving… then Saved without leaving the tab
  await tapTab(page, 'properties');
  const field = propRow(page, 'aliases').getByRole('textbox').or(propRow(page, 'source').getByRole('textbox')).first();
  await (await must(field, 'an editable text row (Aliases or Source)')).fill('Psací text');
  await field.press('Enter');
  const seenStates = await eventually(async () => flat(await tabSaveState(page, 'properties').first().evaluate((e) => (e.getAttribute('aria-label') ?? '') + ' ' + (e.textContent ?? '') + ' ' + (e.querySelector('[data-state]')?.getAttribute('data-state') ?? ''))), (t) => /Saved/.test(t), 4000);
  assert.match(seenStates, /Saved/, 'after a property edit the Properties tab\'s Save state reads Saved');
  assert.deepEqual(await selectedTabs(page), ['properties'], 'without leaving the tab');
  // the merge banner shows below the app bar on whichever tab is shown, its choices work there
  await core.setFile(T.psani, ((await core.files())[nfc(T.psani)] ?? '').replace('Konec.', 'Konec jinde.'));
  await tapTab(page, 'outline');
  await page.getByRole('textbox', { name: 'Note body' }).count();
  const banner = await eventually(async () => (await seen(mergeBanner(page), 200)) || (await seen(page.getByRole('alert'), 200)), (v) => v, 4000);
  if (banner) {
    const a = await rect(page.getByRole('alert').first());
    const bar = await rect(appBar(page));
    assert.ok(a && bar && a.top >= bar.bottom - 1 && a.top <= bar.bottom + 60, 'the alert shows directly below the app bar on the Outline tab');
  }
  // a 120-character title wraps inside the page at 360 × 800 and never enters the app bar
  await page.close();
  const long = 'Velmi dlouhý název poznámky, který se nevejde na jeden řádek a musí se zalomit uvnitř stránky bez posouvání do strany ani';
  const p2 = await phonePage(browser);
  await startTabs(p2, { fixture: 'edit', viewport: SMALL, route: 'note/Pages/Dlouhý název.md', edit: (f) => { f['Pages/Dlouhý název.md'] = `---\nid: 01JBAN3000000000000000L120\ntype: page\ntitle: ${long.slice(0, 120)}\n---\nText.\n`; } });
  await needTabs(p2, 'the long title');
  for (const k of TAB_KEYS) {
    await tapTab(p2, k);
    const h = await rect(panelH1(p2, k));
    const bar = await rect(appBar(p2));
    assert.ok(h && bar && h.top >= bar.bottom - 0.5 && h.right <= 360 + 0.5, `${TAB_NAME[k]}: the long title wraps inside the page, below the app bar`);
    const side = await sidewaysOverflow(p2);
    assert.ok(side.scrollWidth <= side.innerWidth, `${TAB_NAME[k]}: no sideways scroll`);
  }
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ FR-NAV-03 AC-21 (L5p)
// As changed by AC-23 (D-3153, docs/acceptance/android-menu.md): Back on a tab shows Note, Back on Note leaves the note; the
// tabs are still no history entries. (AC-Test-Change: the phone's drawer becomes the Menu page, Back retraces tabs, Search follows board N7 (D-3120…D-3131); approved-by: owner).

test('fr_nav_03_ac21_back_with_tabs', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'links', route: 'inbox' });
  const before = await fileStateOf(core);
  await openNote(page, 'Cíl');
  await tapTab(page, 'links');
  const pos = await scrollPanel(page, 'links', { by: 120 });
  await (await must(panelOf(page, 'links').locator('a[data-link-kind="note"]').filter({ hasText: /^Odkazy v textu$/ }).first(), 'the chip Odkazy v textu')).click();
  assert.ok(await shownTitleIs(page, 'Odkazy v textu'), 'Odkazy v textu opens');
  const len = (await historyState(page)).length;
  await tapTab(page, 'outline');
  await tapTab(page, 'note');
  assert.equal((await historyState(page)).length, len, 'switching among Odkazy v textu\'s tabs adds no entry');
  await tapTab(page, 'outline');
  assert.equal(await systemBack(page), 'handled', 'Back 1');
  assert.ok(await selectedIs(page, 'note'), 'Back 1: Note selected');
  assert.ok(await shownTitleIs(page, 'Odkazy v textu'), 'Back 1: still on Odkazy v textu');
  assert.equal(await systemBack(page), 'handled', 'Back 2');
  assert.ok(await shownTitleIs(page, 'Cíl'), 'Back 2: Cíl');
  assert.ok(await selectedIs(page, 'links'), 'Back 2: Links selected');
  assert.equal((await noteTabHook(page) as any)?.links, 'backlinks', 'Back 2: Links › Backlinks');
  // D-3073: the restore runs each frame until the position holds (D-3066 point 14): read it once it has settled, within 1 s
  const back2 = await eventually(() => panelScroll(page, 'links'), (y) => Math.abs(y - pos) <= 1, 1000);
  assert.ok(Math.abs(back2 - pos) <= 1, `Back 2: with its scroll position (${pos}, got ${back2})`);
  assert.equal(await systemBack(page), 'handled', 'Back 3');
  assert.ok(await selectedIs(page, 'note'), 'Back 3: Cíl\'s Note tab');
  assert.ok(await shownTitleIs(page, 'Cíl'), 'Back 3: still on Cíl');
  assert.equal(await systemBack(page), 'handled', 'Back 4');
  assert.ok(await routeIs(page, core, 'search'), 'Back 4: search');
  assert.equal(await systemBack(page), 'handled', 'Back 5');
  assert.ok(await routeIs(page, core, 'inbox'), 'Back 5: inbox');
  await assertZeroWrites(core, before, 'Back with tabs');
  await page.close();
  // a jump from the Outline tab adds no history entry: the Note tab shows, so one Back leaves Plán
  const o = await phonePage(browser);
  const oc = await startTabs(o, { fixture: 'outline', route: 'search' });
  await openNote(o, 'Plán offsitu 2026');
  await tapTab(o, 'outline');
  await (await must(outlineItems(o).filter({ hasText: /^Den 2$/ }).first(), 'the row Den 2')).click();
  assert.ok(await selectedIs(o, 'note'), 'the jump selects Note');
  assert.equal(await systemBack(o), 'handled', 'Back after the jump');
  assert.ok(await routeIs(o, oc, 'search'), 'Back after the jump leaves Plán (the jump added no entry)');
  // with a menu, the keyboard or a sheet shown, Back first closes it
  await openNote(o, 'Plán offsitu 2026');
  await (await must(moreButton(o), 'More actions')).click();
  await must(moreMenu(o), 'the menu');
  await systemBack(o);
  assert.ok(!(await seen(moreMenu(o), 300)), 'Back closes the menu first');
  assert.ok(await routeIs(o, oc, `note/${T.plan}`), 'and stays on the note');
  // the app bar's Back does the same as system Back
  await (await must(backButton(o), 'the app bar\'s Back')).click();
  assert.ok(await routeIs(o, oc, 'search'), 'the app bar\'s Back leaves the note');
  await o.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-70

test('fr_ux_03_ac70_tab_controls_are_commands', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startCil(page);
  const want: Record<string, string> = { note: 'phone.tab.note', properties: 'phone.tab.properties', outline: 'phone.tab.outline', links: 'phone.tab.links', graph: 'phone.tab.graph' };
  for (const t of await tabInfo(page)) assert.equal(t.command, want[t.key ?? ''], `${t.name} carries ${want[t.key ?? '']}`);
  const check = async (how: string) => {
    const bad = (await controls(page)).filter((c) => !c.inert && !c.exempt && !c.row && !c.text && !c.command && !/data-link-kind|data-graph-node|role="treeitem"/.test(c.html))
      .map((c) => `${c.role} "${c.name.slice(0, 30)}"`);
    assert.deepEqual(bad, [], `${how}: every control carries a data-command (FR-UX-03 AC-58's rule)`);
  };
  for (const k of TAB_KEYS) { await tapTab(page, k); await sleep(300); await check(`Cíl, ${TAB_NAME[k]}`); }
  await tapTab(page, 'links');
  assert.equal(await subTab(page, 'backlinks').getAttribute('data-command'), 'phone.links.backlinks', 'Backlinks carries phone.links.backlinks');
  assert.equal(await subTab(page, 'related').getAttribute('data-command'), 'phone.links.related', 'Related carries phone.links.related');
  await tapSubTab(page, 'related');
  await check('Cíl, Links › Related');
  assert.equal(await panelOf(page, 'links').getByRole('switch').first().getAttribute('data-command'), 'related.toggleLinked', 'the switch carries related.toggleLinked');
  await tapTab(page, 'graph');
  for (const d of [1, 2, 3] as const) assert.equal(await depthButton(page, d).getAttribute('data-command'), `graph.depth${d}`, `depth ${d} carries graph.depth${d}`);
  assert.equal(await fullScreenButton(page).getAttribute('data-command'), 'phone.graph.fullScreen', 'Full screen carries phone.graph.fullScreen');
  // running each offered command by id has the tap's effect
  await tapTab(page, 'note');
  assert.equal(await runById(page, 'phone.tab.outline'), 'ok', 'run phone.tab.outline');
  assert.ok(await selectedIs(page, 'outline'), 'phone.tab.outline shows the Outline tab');
  const from = await callIndex(core);
  assert.equal(await runById(page, 'phone.links.related'), 'ok', 'run phone.links.related');
  assert.ok(await selectedIs(page, 'links'), 'phone.links.related selects Links');
  assert.equal((await eventually(() => callsSince(core, 'index_related', from), (c) => c.length >= 1, 3000)).length, 1, 'phone.links.related sends one index_related');
  for (const id of ['phone.tab.note', 'phone.tab.properties', 'phone.tab.graph', 'phone.links.backlinks', 'phone.tab.links']) assert.equal(await runById(page, id), 'ok', `run ${id}`);
  const reg = await page.evaluate(() => { const f = (window as any).__TEGG_TEST__?.commands; return typeof f === 'function' ? (f() as { id: string }[]).map((c) => c.id) : null; });
  assert.ok(reg, '__TEGG_TEST__.commands() lists the registry');
  assert.ok(!reg!.includes('phone.graph'), 'phone.graph is not registered');
  // on the Properties tab with an editor open, and on Plán čtvrtletí with the preview sheet open
  await page.close();
  const g = await phonePage(browser);
  await startTabs(g, { fixture: 'graph', route: `note/${T.gPlan}` });
  await needTabs(g, 'Plán čtvrtletí');
  await tapTab(g, 'graph');
  await must(tabCanvas(g).locator('[data-graph-node]').first(), 'the graph tab\'s nodes', 6000);
  await tapNode(g, T.gRozpocet);
  await must(previewSheet(g), 'the preview sheet');
  assert.equal(await previewSheet(g).getByRole('button', { name: 'Center graph here' }).getAttribute('data-command'), 'graph.recenter', 'Center graph here carries graph.recenter');
  const badG = (await controls(g)).filter((c) => !c.inert && !c.exempt && !c.row && !c.text && !c.command && !/data-link-kind|data-graph-node/.test(c.html)).map((c) => `${c.role} "${c.name.slice(0, 30)}"`);
  assert.deepEqual(badG, [], 'Plán čtvrtletí, Graph tab with the preview sheet: every control carries a command');
  await g.close();
  // not offered on routes without tabs
  const inbox = await phonePage(browser);
  await startTabs(inbox, { fixture: 'links', route: 'inbox' });
  await sleep(500);
  const ids = await inbox.evaluate(() => { const f = (window as any).__TEGG_TEST__?.commands; return typeof f === 'function' ? (f() as { id: string }[]).map((c) => c.id) : []; });
  assert.deepEqual(ids.filter((i: string) => /^phone\.(tab|links)\./.test(i)), [], 'inbox: no phone.tab.* or phone.links.* command offered');
  assert.notEqual(await runById(inbox, 'phone.tab.outline'), 'ok', 'inbox: running phone.tab.outline is refused');
  await inbox.close();
});

// ------------------------------------------------------------------------------------------------ AR-03 AC-19 (L5p, L5)

const RA2_EXCLUDED_O = ['graph_among', 'trash_delete', 'trash_empty'];

test('ar_03_ac19_related_on_android_and_no_last_note', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startCil(page);
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    if (k === 'links') { await tapSubTab(page, 'related'); await sleep(300); await tapSubTab(page, 'backlinks'); }
    const cmds = (await controls(page)).filter((c) => !c.inert && c.command).map((c) => c.command!);
    assert.deepEqual(cmds.filter((c) => c === 'phone.graph' || c.startsWith('panel.')), [], `${TAB_NAME[k]}: no control carries a hidden command`);
  }
  const invoked = (await core.calls()).map((c) => c.cmd);
  assert.deepEqual(invoked.filter((c) => RA2_EXCLUDED_O.includes(c) || c.startsWith('android_last_note')), [], 'the client never invokes an RA2-excluded or a last-note command during the tour');
  assert.ok(invoked.includes('index_related'), 'index_related is invoked on Android (Links › Related)');
  await page.close();
  // 'macos': no tablist, no phone.tab.* key, no [data-layout="phone"]
  const { page: mac, context } = await desktopPage(browser);
  await startDesktop(mac, { vault: FIXTURES.links.vault({}), route: `note/${T.cil}`, now: FIXTURES.links.now });
  await must(mac.getByRole('main'), 'the desktop note', 6000);
  await sleep(500);
  assert.equal(await mac.getByRole('tablist', { name: NOTE_VIEWS }).count(), 0, 'macos: no tablist Note views');
  assert.equal(await mac.locator('[data-layout="phone"], [data-note-tabs], [data-note-panel]').count(), 0, 'macos: no phone layout and no note tabs');
  // the positive control: the phone layout does render them
  const phone = await phonePage(browser);
  await startCil(phone);
  assert.equal(await phone.locator('[data-note-tabs]').count(), 1, 'android: the tab bar renders');
  await phone.close();
  await context.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-43

test('fr_ux_08_ac43_tabs_named_for_talkback', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  await startCil(page);
  const info = await tabInfo(page);
  assert.deepEqual(info.map((t) => t.name), ['Note', 'Properties', 'Outline', 'Links', 'Graph'], 'five tabs named Note, Properties, Outline, Links, Graph');
  assert.equal(info.find((t) => t.key === 'links')?.description, '9 objects link here', 'Links has the description 9 objects link here');
  assert.equal(await tabEl(page, 'links').locator('.phone-tab-badge').getAttribute('aria-hidden'), 'true', 'the badge is aria-hidden');
  for (const k of TAB_KEYS) {
    await tabEl(page, k).first().click();
    await sleep(200);
    const ctl = await tabEl(page, k).getAttribute('aria-controls');
    const shown = await shownPanel(page).first().getAttribute('id');
    assert.equal(ctl, shown, `${TAB_NAME[k]}: the shown tabpanel is the tab's aria-controls target`);
    await must(page.getByRole('tabpanel', { name: TAB_NAME[k], exact: true }), `${TAB_NAME[k]}: the tabpanel named after its tab`);
    const focus = await page.evaluate(() => { const a = document.activeElement; return a ? { tag: a.tagName, inShown: !!a.closest('section[role="tabpanel"]:not([hidden])') } : null; });
    assert.deepEqual(focus, { tag: 'H1', inShown: true }, `${TAB_NAME[k]}: a bare click moves the focus to the shown page's h1`);
    if (k !== 'note') assert.equal(await page.getByRole('textbox', { name: 'Note body' }).count(), 0, `${TAB_NAME[k]}: the Note tab's hidden editor is not in the accessibility tree`);
  }
  await tabEl(page, 'links').first().click();
  await must(linksTablist(page), 'the sub-tablist Links');
  assert.equal(await subTab(page, 'backlinks').getAttribute('aria-description'), '9 objects link here', 'Backlinks has the description 9 objects link here');
  await must(linksTablist(page).getByRole('tab', { name: /^Related$/ }), 'the sub-tab Related');
  // Back after Open from a chip: the focus is on the restored page's h1
  await (await must(panelOf(page, 'links').locator('a[data-link-kind="note"]').filter({ hasText: /^Odkazy v textu$/ }).first(), 'the chip Odkazy v textu')).click();
  assert.ok(await shownTitleIs(page, 'Odkazy v textu'), 'the chip opens its source');
  await systemBack(page);
  assert.ok(await shownTitleIs(page, 'Cíl'), 'Back returns to Cíl');
  await sleep(200);
  assert.equal(await page.evaluate(() => document.activeElement?.tagName), 'H1', 'Back puts the focus on the restored page\'s h1');
  // the outline's jump moves the focus to the target heading; Properties rows are named by their labels
  await tabEl(page, 'outline').first().click();
  const row = await must(outlineItems(page).first(), 'an outline row (treeitem)');
  assert.ok(await row.getAttribute('aria-level'), 'the treeitem has an aria-level');
  await row.click();
  await sleep(300);
  assert.equal(await page.evaluate(() => /^H[1-6]$/.test(document.activeElement?.tagName ?? '') && !!document.activeElement?.closest('section[data-note-panel="note"]')), true, 'the jump moves the focus to the target heading');
  await tabEl(page, 'properties').first().click();
  await must(propRow(page, 'type'), 'the Type row');
  const rows = await panelOf(page, 'properties').getByRole('listitem').evaluateAll((ls) => ls.map((l) => (l.getAttribute('aria-label') ?? '').trim()));
  assert.ok(rows.length >= 3 && rows.every((n) => n.length > 0), `the Properties rows are named by their labels (${JSON.stringify(rows)})`);
  // Osamělá: no description on Links
  await openNote(page, 'Osamělá');
  assert.equal((await tabInfo(page)).find((t) => t.key === 'links')?.description ?? '', '', 'Osamělá: no description on Links');
  await page.close();
  // Plán čtvrtletí: the graph's nodes are named as android-graph.md FR-UX-08 AC-39 says (title, type, connections, depth)
  const g = await phonePage(browser);
  await startTabs(g, { fixture: 'graph', route: `note/${T.gPlan}` });
  await needTabs(g, 'Plán čtvrtletí');
  await tabEl(g, 'graph').first().click();
  const names = await eventually(() => nodeNames(g), (n) => n.length === 10, 6000);
  assert.equal(names.length, 10, 'the Graph tab draws Plán čtvrtletí\'s 10 nodes');
  assert.match(names.find((n) => n.key === nfc(T.gPlan))?.name ?? '', /^Plán čtvrtletí, /, 'the centre is named by its title first');
  await g.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-38

test('fr_ux_05_ac38_tabs_in_both_themes', async ({ browser }) => {
  test.setTimeout(400_000);
  for (const theme of ['light', 'dark'] as const) {
    const check = async (page: Page, how: string) => {
      await sleep(250);
      assert.deepEqual(await axeContrast(page), [], `${theme}, ${how}: axe color-contrast reports no violation`);
      assert.deepEqual(await colourLeaks(page, theme), [], `${theme}, ${how}: no colour from the other theme`);
    };
    const tellApart = async (page: Page, k: TabKey, how: string) => {
      const bg = await page.evaluate((key) => {
        const sel = document.querySelector(`[role="tab"][data-note-tab="${key}"]`) as HTMLElement | null;
        const other = document.querySelector(`[role="tab"][data-note-tab]:not([data-note-tab="${key}"])`) as HTMLElement | null;
        return sel && other ? { sel: getComputedStyle(sel).backgroundColor, other: getComputedStyle(other).backgroundColor } : null;
      }, k);
      assert.ok(bg && bg.sel !== bg.other && bg.sel !== 'rgba(0, 0, 0, 0)', `${theme}, ${how}: the selected tab has its own filled background (${JSON.stringify(bg)})`);
    };
    const page = await phonePage(browser);
    await startCil(page, { theme });
    for (const k of TAB_KEYS) {
      await tapTab(page, k);
      if (k === 'graph') await sleep(800);
      await check(page, `Cíl, ${TAB_NAME[k]}`);
      await tellApart(page, k, `Cíl, ${TAB_NAME[k]}`);
      if (k === 'links') { await tapSubTab(page, 'related'); await sleep(500); await check(page, 'Cíl, Links › Related'); await tapSubTab(page, 'backlinks'); }
    }
    await openNote(page, 'Osamělá');
    await tapTab(page, 'links');
    await check(page, 'Osamělá, No backlinks yet');
    await tapTab(page, 'graph');
    await sleep(800);
    await check(page, 'Osamělá, No links yet');
    await page.close();
    // Svatba's empty Related
    const rel = await phonePage(browser);
    await startTabs(rel, { fixture: 'related', route: `note/${T.svatba}`, theme });
    await needTabs(rel, 'Svatba');
    await tapTab(rel, 'links');
    await tapSubTab(rel, 'related');
    await sleep(600);
    await check(rel, 'Svatba, No related notes');
    await rel.close();
    // Sněžka z Pece's Properties with a field and the date picker open
    const pr = await phonePage(browser);
    await startTabs(pr, { fixture: 'cards', route: `note/${T.snezka}`, theme });
    await needTabs(pr, 'Sněžka z Pece');
    await tapTab(pr, 'properties');
    await check(pr, 'Sněžka z Pece, Properties');
    await (await must(propRow(pr, 'termín').locator('button, [role="button"]').first(), 'the termín row\'s date opener')).click();
    // Slice NH (docs/acceptance/note-header.md FR-EDT-07 AC-32, contract §1.4): the picker is a sheet named by the property
    await must(pr.getByRole('dialog', { name: /^⟦?Termín⟧?$/ }).filter({ has: pr.getByRole('grid') }), 'the date picker\'s sheet Termín');
    await check(pr, 'Sněžka z Pece, the date picker');
    await pr.close();
    // Plán's Outline with a current row and during the jump's flash
    const ol = await phonePage(browser);
    await startTabs(ol, { fixture: 'outline', route: `note/${T.plan}`, theme });
    await needTabs(ol, 'Plán');
    await scrollNoteTo(ol, 'Ráno: strategie', -10);
    await tapTab(ol, 'outline');
    await check(ol, 'Plán, Outline with a current row');
    await (await must(outlineItems(ol).filter({ hasText: /^Den 2$/ }).first(), 'Den 2')).click();
    await sleep(200);
    await check(ol, 'Plán, the jump\'s flash');
    await ol.close();
    // Plán čtvrtletí's Graph tab with Rozpočet selected and its sheet
    const g = await phonePage(browser);
    await startTabs(g, { fixture: 'graph', route: `note/${T.gPlan}`, theme });
    await needTabs(g, 'Plán čtvrtletí');
    await tapTab(g, 'graph');
      await must(tabCanvas(g).locator('[data-graph-node]').first(), 'nodes', 6000);
    await tapNode(g, T.gRozpocet);
    await must(previewSheet(g), 'the preview sheet');
    await check(g, 'Plán čtvrtletí, Graph with Rozpočet selected');
    await g.close();
  }
});

// ------------------------------------------------------------------------------------------------ NFR-OTH-02 AC-36 (L5p)

test('nfr_oth_02_ac36_note_tab_strings', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'links', prelude: pseudoLocale });
  void core;
  await openNote(page, 'Cíl');
  // user content: the files' text and their names (a title taken from a file name, D-3065)
  const fx = FIXTURES.links.vault({}).files;
  const user = [...Object.values(fx), ...Object.keys(fx).map((k) => k.replace(/^.*\//, '').replace(/\.md$/, ''))].join('\n').normalize('NFC');
  const own = (t: string) => user.includes(nfc(t)) || /^[\d\s.,:·+…/-]+$/.test(t);
  for (const k of TAB_KEYS) {
    await tapTab(page, k);
    await sleep(400);
    const bad = [...(await unwrappedTexts(shownPanel(page))), ...(await unwrappedTexts(appBar(page)))].filter((t) => !own(t));
    assert.deepEqual(bad, [], `${TAB_NAME[k]}: every UI text is inside ⟦ ⟧ (user content aside)`);
    if (k === 'links') {
      await tapSubTab(page, 'related');
      await sleep(400);
      assert.deepEqual((await unwrappedTexts(shownPanel(page))).filter((t) => !own(t)), [], 'Links › Related: every UI text is inside ⟦ ⟧');
      await tapSubTab(page, 'backlinks');
    }
  }
  const names = await page.evaluate(() => [...document.querySelectorAll('[role="tab"][data-note-tab], [role="tablist"], [data-links-tab], section[data-note-panel] [aria-label]')]
    .map((e) => e.getAttribute('aria-label') ?? '').filter((n) => n.trim()));
  assert.deepEqual(names.filter((n) => !/^⟦[\s\S]*⟧$/.test(n) && !own(n)), [], 'every accessible name of the tabs shows inside ⟦ ⟧');
  assert.match(await tabEl(page, 'links').getAttribute('aria-description') ?? '', /^⟦/, 'the badge description is wrapped');
  await tapTab(page, 'graph');
  assert.match(await fullScreenButton(page).getAttribute('aria-label') ?? '', /^⟦Open graph full screen⟧$/, 'Full screen\'s name is wrapped');
  await tapTab(page, 'properties');
  // Slice NH (docs/acceptance/note-header.md FR-TYP-08 AC-16, AC-18, AC-19): the tags stand on the Note tab, the dates in `More actions`
  for (const label of ['Type', 'Aliases', 'Source']) await must(panelOf(page, 'properties').getByText(`⟦${label}⟧`, { exact: true }).first(), `the built-in row ${label} in the pseudo-locale`);
  await tapTab(page, 'note');
  await must(panelOf(page, 'note').getByRole('group', { name: '⟦Tags⟧', exact: true }), 'the tags row in the pseudo-locale');
  await (await must(appBar(page).getByRole('button', { name: '⟦More actions⟧', exact: true }), 'More actions')).click();
  for (const label of ['Created', 'Modified']) await must(page.getByRole('menu').locator('[data-note-dates]').getByText(`⟦${label}⟧`, { exact: true }).first(), `the line ${label} of More actions in the pseudo-locale`);
  await page.keyboard.press('Escape');
  await page.close();
  // the outline's empty state; Review on a Quick Note
  const o = await phonePage(browser);
  await startTabs(o, { fixture: 'outline', route: `note/${T.bez}`, prelude: pseudoLocale });
  await needTabs(o, 'Bez nadpisů');
  await tapTab(o, 'outline');
  await must(panelOf(o, 'outline').getByText('⟦No headings yet⟧', { exact: true }), 'No headings yet in the pseudo-locale');
  await o.close();
  const q = await phonePage(browser);
  await startTabs(q, { fixture: 'inbox', route: `note/${T.q1}`, prelude: pseudoLocale });
  await needTabs(q, 'Q1');
  await must(panelOf(q, 'note').getByText('⟦Review⟧', { exact: true }).first(), 'the Note tab\'s review button in the pseudo-locale'); // D-3326
  await q.close();
  // Czech test catalog: the Links description takes three forms
  for (const [n, text] of [[1, '1 objekt sem odkazuje'], [3, '3 objekty sem odkazují'], [5, '5 objektů sem odkazuje']] as const) {
    const c = await phonePage(browser);
    await startTabs(c, { fixture: 'links', prelude: czechCatalog, route: 'note/Pages/Cíl mnoha.md', edit: (f) => manyLinking(f, 'Cíl mnoha', n) });
    await needTabs(c, `Cíl mnoha with ${n}`);
    assert.equal(await eventually(() => tabEl(c, 'links').getAttribute('aria-description'), (d) => d === text, 4000), text, `${n}: ${text}`);
    await c.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-68

/** UiState fields whose missing value reads as a default (ipc/types.ts UiStateDto): a state written in full carries
 *  them, which is no change (D-3065). */
const UI_DEFAULTS: Record<string, unknown> = { typeSort: {}, otherPropertiesOpen: false, propertiesOpen: true };
const withDefaults = (s: any) => ({ ...UI_DEFAULTS, ...(s ?? {}) });
/** ui_state_set changes other than `related` and `vaults[*].graph.full`. */
function otherUiChanges(states: any[], start: any): string[] {
  const out: string[] = [];
  states = states.map(withDefaults);
  let prev = withDefaults(start);
  for (const s of states) {
    const keys = new Set([...Object.keys(prev ?? {}), ...Object.keys(s ?? {})]);
    for (const k of keys) {
      if (k === 'related') continue;
      if (k === 'vaults') {
        const vs = new Set([...Object.keys(prev?.vaults ?? {}), ...Object.keys(s?.vaults ?? {})]);
        for (const v of vs) {
          const a = prev?.vaults?.[v] ?? {}, b = s?.vaults?.[v] ?? {};
          for (const kk of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (kk === 'graph') { const ga = a.graph ?? {}, gb = b.graph ?? {}; for (const gk of new Set([...Object.keys(ga), ...Object.keys(gb)])) if (gk !== 'full' && JSON.stringify(ga[gk]) !== JSON.stringify(gb[gk])) out.push(`vaults.${v}.graph.${gk}`); continue; }
            if (JSON.stringify(a[kk]) !== JSON.stringify(b[kk])) out.push(`vaults.${v}.${kk}`);
          }
        }
        continue;
      }
      if (JSON.stringify(prev?.[k]) !== JSON.stringify(s?.[k])) out.push(k);
    }
    prev = s;
  }
  return [...new Set(out)];
}

/** FR-SYN-06 AC-68's per-note steps that depend on the fixture's data (D-3067: every step the AC names runs or the test
 *  fails). Outline rows to jump from by text (Okraje's folded callout `Skrytý nadpis` included; other notes: their first
 *  three rows); the Properties rows whose Select and date picker are opened and cancelled (only these notes of the tour
 *  have an editable Select or date: `graph/`'s Rozpočet 2027 (Projekt `termín`) and the task Zaplatit fakturu). */
const TOUR_OUTLINE: Record<string, string[]> = { Okraje: ['Nadpis podtržený', 'Skrytý nadpis', 'Poznámky'] };
const TOUR_PROPS: Record<string, { select?: string; date?: string }> = {
  'Rozpočet 2027': { date: 'termín' },
  'Zaplatit fakturu': { select: 'status', date: 'due' },
};
type TourCount = { groups: number; jumps: string[]; selects: number; dates: number; switches: number; depths: number; nodes: number; fullScreens: number; rotations: number };
const newTourCount = (): TourCount => ({ groups: 0, jumps: [], selects: 0, dates: 0, switches: 0, depths: 0, nodes: 0, fullScreens: 0, rotations: 0 });
const rowRx = (t: string) => new RegExp(`^${nfc(t).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);

async function tourNote(page: Page, core: TabsHandle, title: string, o: { switchOnce?: boolean; depth?: boolean; count?: TourCount } = {}) {
  const n = o.count ?? newTourCount();
  await openNote(page, title);
  const path = await routeNow(page, core);
  assert.match(path, /^(note|daily)\//, `${title}: a note's route (${path})`);
  const self = nfc(path.startsWith('note/') ? path.slice(5) : `Daily/${path.slice(6)}.md`);
  const select = async (k: TabKey) => { await tapTab(page, k); assert.ok(await selectedIs(page, k), `${title}: ${TAB_NAME[k]} is selected`); };
  /** Taps a Links sub-tab and checks it is selected; the Links page keeps its scroll place (FR-UX-04 AC-19), so the
   *  sub-tablist is brought into view first. */
  const toSubTab = async (s: 'backlinks' | 'related') => {
    // the restored place is held while the page settles after a switch (< 400 ms measured; D-3067 readings)
    await sleep(400);
    await subTab(page, s).evaluate((e) => e.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior }));
    await sleep(150);
    await tapSubTab(page, s);
    assert.equal(await eventually(() => subTab(page, s).getAttribute('aria-selected'), (v) => v === 'true', 2000), 'true', `${title}: the sub-tab ${s} is selected`);
  };
  for (let round = 0; round < 2; round++) {
    for (const k of TAB_KEYS) {
      await select(k);
      // the page scrolls after its sub-tabs are tapped (scrolled, the sub-tablist leaves the screen)
      if (k !== 'links') assert.notEqual(await scrollPanel(page, k, { by: 200 }), -1, `${title}: the ${TAB_NAME[k]} page scrolls`);
      if (k === 'links') {
        for (const s of ['related', 'backlinks'] as const) await toSubTab(s);
        if (round === 0) {
          // every backlinks group collapses and expands; a note with backlinks has groups, one without says so
          const bp = backlinksPage(page);
          const state = await must(bp.getByRole('heading', { level: 2 }).or(bp.getByText('No backlinks yet', { exact: true })).first(), `${title}: the Backlinks page (its h2 or No backlinks yet)`, 4000);
          const none = /No backlinks yet/.test(flat(await state.innerText()));
          const headers = bp.locator('button[aria-expanded]');
          const count = await headers.count();
          if (none) assert.equal(count, 0, `${title}: No backlinks yet and no group`);
          else assert.ok(count > 0, `${title}: the Backlinks page has groups (${flat(await state.innerText())})`);
          for (let i = 0; i < count; i++) {
            const h = headers.nth(i);
            await h.click();
            assert.equal(await eventually(() => h.getAttribute('aria-expanded'), (v) => v === 'false', 1500), 'false', `${title}: group ${i + 1} collapses`);
            await h.click();
            assert.equal(await eventually(() => h.getAttribute('aria-expanded'), (v) => v === 'true', 1500), 'true', `${title}: group ${i + 1} expands`);
            n.groups++;
          }
        }
        assert.notEqual(await scrollPanel(page, k, { by: 200 }), -1, `${title}: the Links page scrolls`);
      }
      if (k === 'outline' && round === 0) {
        const op = panelOf(page, 'outline');
        await must(outlineTree(page).or(op.getByText('No headings yet', { exact: true })).first(), `${title}: the Outline page (the tree or No headings yet)`, 4000);
        const rows = await outlineItems(page).allInnerTexts();
        const want = TOUR_OUTLINE[title] ?? rows.slice(0, 3).map((t) => flat(t));
        if (TOUR_OUTLINE[title]) assert.ok(rows.length >= want.length, `${title}: the outline lists the rows to jump from (${rows.length})`);
        for (const text of want) {
          await select('outline');
          await (await must(outlineItems(page).filter({ hasText: rowRx(text) }).first(), `${title}: the outline row ${text}`, 3000)).click();
          assert.ok(await selectedIs(page, 'note'), `${title}: the jump from ${text} selects Note`);
          await sleep(150);
          n.jumps.push(`${title}/${text}`);
        }
      }
      if (k === 'properties' && round === 0) {
        await must(propsList(page), `${title}: the list Properties`, 4000);
        const spec = TOUR_PROPS[title] ?? {};
        if (spec.select) {
          await (await must(propRow(page, spec.select).locator('[data-command^="phone.prop:"], button, [role="button"]').first(), `${title}: the ${spec.select} row's control`)).click();
          await must(page.getByRole('listbox'), `${title}: the ${spec.select} list`, 3000);
          await systemBack(page);
          assert.equal(await eventually(() => page.getByRole('listbox').count(), (c) => c === 0, 2000), 0, `${title}: Back cancels the ${spec.select} list`);
          assert.ok(await selectedIs(page, 'properties'), `${title}: back on Properties after the list`);
          n.selects++;
        }
        if (spec.date) {
          await (await must(propRow(page, spec.date).locator('[data-command^="phone.prop:"], button, [role="button"]').first(), `${title}: the ${spec.date} row's control`)).click();
          const picker = page.getByRole('dialog').filter({ has: page.getByRole('grid') });
          await must(picker.last(), `${title}: the date picker for ${spec.date} (D-763)`, 3000);
          await systemBack(page);
          assert.equal(await eventually(() => picker.count(), (c) => c === 0, 2000), 0, `${title}: Back cancels the date picker`);
          assert.ok(await selectedIs(page, 'properties'), `${title}: back on Properties after the date picker`);
          n.dates++;
        }
      }
      if (k === 'graph' && round === 0 && o.depth) {
        await must(graphControls(page), `${title}: the Graph tab's Depth group`, 4000);
        // The buttons turn disabled only once the graph's result is in: wait for it (another node, or No links yet).
        const loaded = await eventually(async () => (await nodeKeys(page)).some((y) => y !== self) || (await panelOf(page, 'graph').getByText('No links yet', { exact: true }).count()) > 0, (x) => x, 4000);
        assert.ok(loaded, `${title}: the graph's result is shown`);
        const lonely = (await depthButton(page, 2).getAttribute('aria-disabled')) === 'true';
        if (lonely) {
          // FR-GRP-01 AC-83: a note without links shows No links yet, the depth buttons disabled, no other node
          await must(panelOf(page, 'graph').getByText('No links yet', { exact: true }), `${title}: depth disabled, so No links yet`, 3000);
        } else {
          for (const d of [2, 3, 1] as const) {
            await depthButton(page, d).click();
            assert.equal(await eventually(() => depthButton(page, d).getAttribute('aria-pressed'), (v) => v === 'true', 2000), 'true', `${title}: depth ${d} is pressed`);
            await sleep(300);
            n.depths++;
          }
          // another node: a note if there is one, else a tag (Bez nadpisů links only #štítek)
          const keys = await eventually(() => nodeKeys(page), (x) => x.some((y) => y !== self), 4000);
          const other = keys.find((x) => !x.startsWith('tag:') && x !== self) ?? keys.find((x) => x !== self);
          assert.ok(other, `${title}: the graph has another node to tap (${keys.join(', ')})`);
          await tapNode(page, other!);
          await must(previewSheet(page), `${title}: a tap on ${other} shows its preview sheet`, 3000);
          await systemBack(page);
          assert.equal(await eventually(() => previewSheet(page).count(), (c) => c === 0, 2000), 0, `${title}: Back closes the sheet`);
          const c = centreOf(await markRect(page, other!));
          await doubleTap(page, c, 150);
          await pressAt(page, c.x, c.y, 800);
          await sleep(200);
          // a double-tap and a long press open nothing (the Graph tab's touch rules, FR-GRP-01): still this note's Graph tab
          assert.equal(await routeNow(page, core), path, `${title}: the double-tap and the long press open nothing`);
          assert.ok(await selectedIs(page, 'graph'), `${title}: still on the Graph tab`);
          if ((await previewSheet(page).count()) > 0) { await systemBack(page); await eventually(() => previewSheet(page).count(), (x) => x === 0, 2000); }
          n.nodes++;
        }
        await (await must(fullScreenButton(page), `${title}: Full screen`)).click();
        assert.match(await eventually(() => routeNow(page, core), (r) => r.startsWith('graph/'), 3000), /^graph\//, `${title}: Full screen opens graph/<path>`);
        await sleep(300);
        await systemBack(page);
        await needTabs(page, title);
        assert.equal(await eventually(() => routeNow(page, core), (r) => r === path, 3000), path, `${title}: Back returns to the note`);
        assert.ok(await selectedIs(page, 'graph'), `${title}: Back returns to the Graph tab`);
        n.fullScreens++;
      }
    }
  }
  if (o.switchOnce) {
    await select('links');
    await toSubTab('related');
    const sw = await must(panelOf(page, 'links').getByRole('switch', { name: rx('Show linked notes') }).first(), `${title}: the switch Show linked notes`, 3000);
    const was = await sw.getAttribute('aria-checked');
    await sw.click();
    assert.notEqual(await eventually(() => sw.getAttribute('aria-checked'), (v) => v !== was, 2000), was, `${title}: the switch turns`);
    await sw.click();
    assert.equal(await eventually(() => sw.getAttribute('aria-checked'), (v) => v === was, 2000), was, `${title}: and back`);
    n.switches++;
  }
  await page.setViewportSize(LANDSCAPE);
  await sleep(250);
  await page.setViewportSize(FRAME);
  await sleep(250);
  n.rotations++;
}

test('fr_syn_06_ac68_tab_tour_writes_nothing', async ({ browser }) => {
  test.setTimeout(900_000);
  const tours: [Parameters<typeof startTabs>[1]['fixture'], string[], boolean?][] = [
    ['links', ['Cíl', 'Osamělá', 'Odkazy v textu', '2026-10-07', 'Rychlá poznámka']],
    ['outline', ['Plán offsitu 2026', 'Okraje', 'Čtenářské poznámky', 'Bez nadpisů', '2026-11-12']],
    ['related', ['Rozpočet na offsite 2027', 'Souhvězdí', 'Svatba Petra a Lucie', 'Včelstvo na zimu', 'Hiking in the mountains']],
    // Zaplatit fakturu (a task: a Select and a date) in place of Osamělá, which the backlinks tour has (D-3067)
    ['graph', ['Plán čtvrtletí', 'Rozpočet 2027', 'Zaplatit fakturu', 'Graf výdajů', 'Rozcestník'], true],
  ];
  const count = newTourCount();
  for (const [fixture, notes, hub] of tours) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture, hub });
    const before = await fileStateOf(core);
    const ui0 = await core.uiState();
    const from = await callIndex(core);
    for (const [i, title] of notes.entries()) await tourNote(page, core, title, { switchOnce: i === 0, depth: true, count });
    await assertZeroWrites(core, before, `${fixture}: the tab tour`);
    assert.deepEqual(await writesOf(core), [], `${fixture}: no write command`);
    const sets = await uiSets(core, from);
    assert.deepEqual(otherUiChanges(sets, ui0), [], `${fixture}: ui-state.json is written only by the switch (related) and the depth (graph.full)`);
    await page.close();
  }
  // every step the AC names ran (D-3067)
  assert.ok(count.groups > 0, `backlinks groups were collapsed and expanded (${count.groups})`);
  assert.ok(count.jumps.includes('Okraje/Skrytý nadpis'), `the jump from Okraje's folded callout ran (${count.jumps.filter((j) => j.startsWith('Okraje/')).join(', ')})`);
  assert.equal(count.jumps.filter((j) => j.startsWith('Okraje/')).length, 3, 'three jumps on Okraje');
  assert.equal(count.selects, 1, 'a Select was opened and cancelled (Zaplatit fakturu\'s status)');
  assert.equal(count.dates, 2, 'the date picker was opened and cancelled (Rozpočet 2027\'s termín, Zaplatit fakturu\'s due)');
  assert.equal(count.switches, 4, 'Show linked notes was toggled on and off in each fixture');
  assert.ok(count.depths >= 3 && count.nodes > 0, `the depth went 1→2→3→1 and nodes were tapped, double-tapped and long-pressed (${count.depths}, ${count.nodes})`);
  assert.equal(count.fullScreens, 20, 'Full screen and Back on every note');
  assert.equal(count.rotations, 20, 'every note rotated');
  // opening a note or switching a tab writes no ui-state
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'links' });
  await sleep(500);
  const from = await callIndex(core);
  await openNote(page, 'Cíl');
  for (const k of TAB_KEYS) await tapTab(page, k);
  assert.deepEqual(await uiSets(core, from), [], 'opening a note and switching tabs send no ui_state_set');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-69

test('fr_syn_06_ac69_switching_tabs_never_loses_an_edit', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'edit', route: `note/${T.psani}` });
  await needTabs(page, 'Psaní');
  await setCaret(page, '#projekt.', 'end');
  const from = (await writeCalls(core)).length;
  await page.keyboard.type(' Doplněno.');
  await tapTab(page, 'properties');
  await sleep(2000);
  const text = (await core.files())[nfc(T.psani)] ?? '';
  assert.equal(text.split(' Doplněno.').length - 1, 1, 'after 2 s the file holds " Doplněno." once');
  assert.deepEqual((await writeCalls(core)).slice(from).map((w) => w.cmd), ['note_write'], 'exactly one note_write for it');
  // a composition, then Links: committed and saved once
  await tapTab(page, 'note');
  await setCaret(page, 'Konec.', 'end');
  const w0 = (await writeCalls(core)).length;
  await ime(page, [{ compose: ' slovo' }]);
  await tapTab(page, 'links');
  await sleep(2000);
  const t2 = (await core.files())[nfc(T.psani)] ?? '';
  assert.equal(t2.split(' slovo').length - 1, 1, 'the composition is committed and saved once');
  assert.equal((await writeCalls(core)).slice(w0).filter((w) => w.cmd === 'note_write').length, 1, 'one note_write for the composition');
  // Undo in the formatting bar after coming back to Note undoes the typed text
  await tapTab(page, 'note');
  await setCaret(page, 'Konec.', 'end');
  await keyboard(page, true);
  await (await must(formatButton(page, 'Undo'), 'the formatting bar\'s Undo')).click();
  await sleep(300);
  const after = await page.evaluate(() => (window as any).__TEGG_TEST__?.editor?.text?.() ?? '');
  assert.ok(!String(after).includes(' slovo'), 'Undo after the switch undoes the typed text (the history survived)');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-22

test('fr_sto_07_ac22_no_tab_is_stored', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'graph' });
  const before = await fileStateOf(core);
  await tourNote(page, core, 'Plán čtvrtletí', { switchOnce: true, depth: true });
  await tourNote(page, core, 'Rozpočet 2027', { depth: true });
  await tapTab(page, 'graph');
  await depthButton(page, 2).click();
  await sleep(500);
  await tapTab(page, 'links');
  await tapSubTab(page, 'related');
  const sw = await must(panelOf(page, 'links').getByRole('switch').first(), 'the switch Show linked notes');
  await sw.click();
  await sleep(500);
  const s = (await core.uiState()) as any;
  assert.ok(s, 'ui-state.json was written (the switch and the depth)');
  assert.equal(typeof s.related?.showLinked, 'boolean', 'it holds the top-level related.showLinked');
  const full = s.vaults?.[nfc(FIXTURES.graph.path)]?.graph;
  assert.ok(full && full.full, 'and vaults[<vault>].graph.full');
  assert.deepEqual(Object.keys(full).sort(), ['full'], 'graph holds only full (no graph.tab)');
  assert.deepEqual(Object.keys(full.full).filter((k) => !['depth', 'hiddenTypes', 'sizeByLinks'].includes(k)), [], 'graph.full has keys from depth, hiddenTypes, sizeByLinks only');
  const json = JSON.stringify(s);
  assert.ok(!/noteTab|"tab":"(note|properties|outline|links|graph)"|linksTab|scroll/i.test(json.replace(/"rightPanel":\{[^}]*\}/, '')), `no key for a selected tab, a Links sub-tab or a scroll position (${json.slice(0, 200)})`);
  await assertZeroWrites(core, before, 'the tour (nothing under the vault, .tegg/ included)');
  assert.deepEqual((await core.calls()).filter((c) => c.cmd.startsWith('android_last_note')).map((c) => c.cmd), [], 'no last-note.json is created or changed (no android_last_note_* call)');
  await page.close();
});
