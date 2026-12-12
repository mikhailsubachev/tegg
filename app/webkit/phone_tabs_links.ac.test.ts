// Slice AND-6, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-note-tabs.md, the Links tab:
// - FR-LNK-01 AC-28 (the badge counts backlinks), AC-29 (the Backlinks sub-tab), AC-30 (a chip opens its source), AC-31
//   (live while shown);
// - FR-LNK-15 AC-36 (the Related sub-tab), AC-37 (the `Show linked notes` switch), AC-38 (worked out only while shown).
// Contract docs/contracts/android-note-tabs.md §8 (the Links tab), §5 (`badgeText`), §10 (hooks).
// Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, eventually, fileStateOf, flat, must, nfc, phonePage, rect, sleep, sidewaysOverflow, SMALL, FRAME } from './phone-helpers';
import { pressAt } from './phone-graph-helpers';
import {
  backlinksPage, callIndex, callsSince, czechCatalog, hitBox, linksTablist, manyLinking, needTabs, noteTabHook, openNote, panelOf, panelScroll, relatedPage,
  moveFile, routeIs, scrollPanel, selectedIs, shownTitleIs, startTabs, subTab, systemBack, T, tabEl, tapSubTab, tapTab, uiSets, FIXTURES, type TabsHandle,
} from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const badge = (page: Page) => tabEl(page, 'links').locator('.phone-tab-badge');
const badgeText = (page: Page) => badge(page).first().innerText().then((t) => t.trim()).catch(() => '');
const chips = (page: Page) => backlinksPage(page).locator('a[data-link-kind="note"]');
const subCount = (page: Page) => subTab(page, 'backlinks').locator('[data-count], .count').first().innerText().then((t) => t.trim()).catch(() => '');
async function openLinks(page: Page) { await tapTab(page, 'links'); await must(linksTablist(page), 'the tablist Links'); }

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-28

test('fr_lnk_01_ac28_links_badge_counts_backlinks', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'links', route: `note/${T.cil}` });
  await needTabs(page, 'Cíl');
  for (const k of ['note', 'properties', 'outline', 'graph'] as const) {
    await tapTab(page, k);
    assert.equal(await badgeText(page), '9', `${k}: the Links badge reads 9`);
    assert.equal(await tabEl(page, 'links').getAttribute('aria-description'), '9 objects link here', `${k}: the description`);
  }
  await openLinks(page);
  assert.equal(await subCount(page), '9', 'the Backlinks sub-tab shows 9');
  assert.equal(flat(await (await must(backlinksPage(page).getByRole('heading', { level: 2 }).first(), 'the heading')).innerText()), '9 objects link here', 'the heading');
  assert.equal(await chips(page).count(), 9, 'the sub-tab draws 9 chips');
  // Osamělá: no badge, no description, no count
  await openNote(page, 'Osamělá');
  assert.equal(await badge(page).count(), 0, 'Osamělá: no badge');
  assert.equal(await tabEl(page, 'links').getAttribute('aria-description'), null, 'Osamělá: no description');
  await openLinks(page);
  assert.equal(await subCount(page), '', 'Osamělá: no sub-tab count');
  // Denní: the badge equals daily_backlinks' sources
  await page.close();
  const d = await phonePage(browser);
  const dc = await startTabs(d, { fixture: 'links', route: 'daily/2026-10-07' });
  await needTabs(d, 'Denní');
  const res = await eventually(async () => [...(await dc.calls())].reverse().find((c) => c.cmd === 'daily_backlinks' && c.ok)?.result as any, (r) => !!r, 3000);
  // BacklinksPanelDto: groups of BacklinkGroupDto, each with its `entries` (ipc/types.ts; D-3065)
  const n = Array.isArray(res?.groups) ? res.groups.reduce((a: number, g: any) => a + (Array.isArray(g.entries) ? g.entries.length : 0), 0) : -1;
  assert.ok(n >= 0, 'daily_backlinks answered');
  assert.equal(await badgeText(d), n > 0 ? String(n) : '', `Denní: the badge equals ${n}`);
  await d.close();
  // live: Osamělá links Cíl, then not
  const l = await phonePage(browser);
  const lc = await startTabs(l, { fixture: 'links', route: `note/${T.cil}` });
  await needTabs(l, 'Cíl');
  const orig = (await lc.files())[nfc(T.osamela)] ?? '';
  await lc.setFile(T.osamela, orig + '\nViz [[Cíl]].\n');
  assert.equal(await eventually(() => badgeText(l), (t) => t === '10', 2000), '10', 'the badge changes to 10 within 2 s');
  await lc.setFile(T.osamela, orig);
  assert.equal(await eventually(() => badgeText(l), (t) => t === '9', 2000), '9', 'and back to 9 within 2 s');
  await l.close();
  // Czech plurals
  for (const [cnt, text] of [[1, '1 objekt sem odkazuje'], [3, '3 objekty sem odkazují'], [5, '5 objektů sem odkazuje']] as const) {
    const c = await phonePage(browser);
    await startTabs(c, { fixture: 'links', prelude: czechCatalog, route: 'note/Pages/Cíl mnoha.md', edit: (f) => manyLinking(f, 'Cíl mnoha', cnt) });
    await needTabs(c, `Cíl mnoha (${cnt})`);
    assert.equal(await eventually(() => tabEl(c, 'links').getAttribute('aria-description'), (x) => x === text, 4000), text, `${cnt}: ${text}`);
    await c.close();
  }
  // 100 and 1,250 sources: 99+
  for (const [cnt, desc] of [[100, '100 objects link here'], [1250, '1,250 objects link here']] as const) {
    const c = await phonePage(browser);
    await startTabs(c, { fixture: 'links', route: 'note/Pages/Cíl mnoha.md', edit: (f) => manyLinking(f, 'Cíl mnoha', cnt) });
    await needTabs(c, `Cíl mnoha (${cnt})`);
    assert.equal(await eventually(() => badgeText(c), (t) => t === '99+', 6000), '99+', `${cnt}: the badge reads 99+`);
    assert.equal(await tabEl(c, 'links').getAttribute('aria-description'), desc, `${cnt}: ${desc}`);
    const b = await rect(badge(c)), t = await rect(tabEl(c, 'links'));
    assert.ok(b && t && b.left >= t.left - 0.5 && b.right <= t.right + 0.5 && b.top >= t.top - 0.5 && b.bottom <= t.bottom + 0.5, `${cnt}: the badge stays inside the tab's box`);
    await c.close();
  }
  void core;
});

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-29

test('fr_lnk_01_ac29_backlinks_sub_tab', async ({ browser }) => {
  test.setTimeout(240_000);
  for (const size of [FRAME, SMALL]) {
    const how = `${size.width} × ${size.height}`;
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture: 'links', viewport: size });
    const before = await fileStateOf(core);
    await openNote(page, 'Cíl');
    const from = await callIndex(core);
    await openLinks(page);
    assert.equal(await subTab(page, 'backlinks').getAttribute('aria-selected'), 'true', `${how}: Backlinks is selected`);
    await must(linksTablist(page).getByRole('tab', { name: /^Related$/ }), `${how}: Related`);
    await tapSubTab(page, 'related');
    await tapTab(page, 'note');
    await tapTab(page, 'links');
    assert.equal(await subTab(page, 'backlinks').getAttribute('aria-selected'), 'true', `${how}: Links again shows Backlinks`);
    await openNote(page, 'Cíl');
    await tapTab(page, 'links');
    assert.equal(await subTab(page, 'backlinks').getAttribute('aria-selected'), 'true', `${how}: reopening Cíl shows Backlinks`);
    assert.deepEqual(await uiSets(core, from), [], `${how}: no ui_state_set`);
    // groups and order
    // the header's text in one form: `<group>, <count>` from its visible text (`Pages 4`; neznámý's header adds the line
    // `No type definition`, D-3065)
    const groups = (await backlinksPage(page).getByRole('button', { expanded: true }).allInnerTexts()).map((g) => flat(g).replace(/^(.*?),?\s+(\d+)(\s.*)?$/, '$1, $2'));
    assert.deepEqual(groups, ['Pages, 4', 'Quick Notes, 1', 'Daily Notes, 1', 'Schůzky, 2', 'neznámý, 1'], `${how}: the groups in order`);
    const g0 = backlinksPage(page).getByRole('button', { name: /^Pages/ }).first();
    await g0.click();
    assert.equal(await g0.getAttribute('aria-expanded'), 'false', `${how}: a tap collapses`);
    await g0.click();
    assert.equal(await g0.getAttribute('aria-expanded'), 'true', `${how}: and expands`);
    for (const t of ['Show', 'Unlinked mentions']) assert.equal(await backlinksPage(page).getByRole('button', { name: new RegExp(`^${t}`) }).count(), 0, `${how}: no ${t}`);
    assert.equal(await backlinksPage(page).locator('[data-excerpt], .backlink-excerpt').count(), 0, `${how}: no excerpt`);
    const small = [];
    for (const l of [...(await backlinksPage(page).getByRole('button').all()), ...(await chips(page).all())]) { const h = await hitBox(l); if (h.bottom - h.top < 47.5) small.push(await l.innerText()); }
    assert.deepEqual(small, [], `${how}: every header and chip is ≥ 48 px high`);
    const side = await sidewaysOverflow(page);
    assert.ok(side.scrollWidth <= side.innerWidth, `${how}: no sideways scroll`);
    // Osamělá: empty state and hint
    await openNote(page, 'Osamělá');
    await tapTab(page, 'links');
    await must(backlinksPage(page).getByText('No backlinks yet', { exact: true }), `${how}: No backlinks yet`);
    await must(backlinksPage(page).getByText('Link to this note with [[ or @ from another note.', { exact: true }), `${how}: the hint`);
    await assertZeroWrites(core, before, `${how}: the Backlinks sub-tab`);
    await page.close();
  }
  // 300 runtime sources: at most 100 entries drawn, the last chip whole at the end
  const page = await phonePage(browser);
  await startTabs(page, { fixture: 'links', route: 'note/Pages/Cíl mnoha.md', edit: (f) => manyLinking(f, 'Cíl mnoha', 300) });
  await needTabs(page, 'Cíl mnoha');
  await openLinks(page);
  let max = 0;
  for (let i = 0; i < 30; i++) {
    max = Math.max(max, await chips(page).count());
    await scrollPanel(page, 'links', { by: 600 });
    await sleep(60);
  }
  await scrollPanel(page, 'links', { to: 'end' });
  await sleep(300);
  max = Math.max(max, await chips(page).count());
  assert.ok(max > 0 && max <= 100, `at most 100 entries drawn (${max})`);
  const last = await rect(chips(page).last()), pr = await rect(panelOf(page, 'links'));
  assert.ok(last && pr && last.bottom <= pr.bottom + 0.5, 'the last chip is whole at the end');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-30

test('fr_lnk_01_ac30_chip_opens_the_source', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const mode of ['click', 'hover', 'off'] as const) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture: 'links', previewMode: mode });
    const before = await fileStateOf(core);
    await openNote(page, 'Cíl');
    await openLinks(page);
    await scrollPanel(page, 'links', { by: 200 });
    const chip = chips(page).filter({ hasText: /^Odkazy v textu$/ }).first();
    await must(chip, 'the chip Odkazy v textu');
    // the 48 px chip must be fully in view before the scroll position is read, so the tap scrolls nothing (D-3065)
    await panelOf(page, 'links').first().evaluate((p, sel) => {
      const s = ([p, ...p.querySelectorAll('*')].find((x) => /(auto|scroll)/.test(getComputedStyle(x).overflowY) && x.scrollHeight > x.clientHeight + 1) as HTMLElement | undefined) ?? (p as HTMLElement);
      const c = [...p.querySelectorAll(sel)].find((e) => (e as HTMLElement).innerText.trim() === 'Odkazy v textu') as HTMLElement | undefined;
      if (!c) return;
      const sr = s.getBoundingClientRect(), cr = c.getBoundingClientRect();
      if (cr.top < sr.top + 8) s.scrollTop -= sr.top + 8 - cr.top;
      else if (cr.bottom > sr.bottom - 8) s.scrollTop += cr.bottom - (sr.bottom - 8);
    }, 'a[data-link-kind="note"]');
    await sleep(200);
    const pos = await panelScroll(page, 'links');
    const c = await rect(chip);
    await pressAt(page, c!.x + c!.width / 2, c!.y + c!.height / 2, 800);
    await sleep(300);
    assert.ok(await shownTitleIs(page, 'Cíl', 300), `${mode}: a long press does nothing`);
    assert.equal(await page.getByRole('dialog').count() + await page.getByRole('complementary', { name: 'Preview' }).count(), 0, `${mode}: no preview`);
    const from = await callIndex(core);
    const c2 = await rect(chip);
    assert.equal(await panelScroll(page, 'links'), pos, `${mode}: the long press scrolled nothing`);
    await page.touchscreen.tap(c2!.x + c2!.width / 2, c2!.y + c2!.height / 2);
    assert.ok(await routeIs(page, core, `note/${T.odkazy}`), `${mode}: the chip opens Odkazy v textu`);
    assert.ok(await selectedIs(page, 'note'), `${mode}: with Note selected`);
    assert.equal((await callsSince(core, 'nav_opened', from)).length, 1, `${mode}: one nav_opened`);
    assert.equal(await page.getByRole('complementary', { name: 'Preview' }).count(), 0, `${mode}: no preview opens`);
    await systemBack(page);
    assert.ok(await shownTitleIs(page, 'Cíl'), `${mode}: Back returns to Cíl`);
    assert.ok(await selectedIs(page, 'links'), `${mode}: on Links`);
    assert.equal((await noteTabHook(page) as any)?.links, 'backlinks', `${mode}: › Backlinks`);
    // the restore runs each frame until the position holds (D-3066 point 14): read it once it has settled, within 1 s
    const back = await eventually(() => panelScroll(page, 'links'), (y) => Math.abs(y - pos) <= 1, 1000);
    assert.ok(Math.abs(back - pos) <= 1, `${mode}: with the scroll position (${back} vs ${pos})`);
    await assertZeroWrites(core, before, `${mode}: the chip`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-LNK-01 AC-31

test('fr_lnk_01_ac31_backlinks_live_while_shown', async ({ page }) => {
  test.setTimeout(120_000);
  const core = await startTabs(page, { fixture: 'links', route: `note/${T.cil}` });
  await needTabs(page, 'Cíl');
  await openLinks(page);
  const max = await panelOf(page, 'links').first().evaluate((e) => e.scrollHeight - e.clientHeight);
  const pos = await scrollPanel(page, 'links', { to: Math.floor(max / 2) });
  const writes0 = (await core.calls()).filter((c) => /^(note_write|note_create|trash_)/.test(c.cmd)).length;
  const files = await core.files();
  const step = async (what: string, change: () => Promise<void>, want: string) => {
    await change();
    assert.equal(await eventually(() => badgeText(page), (t) => t === want, 2000), want, `${what}: the badge reads ${want} within 2 s`);
    assert.equal(String(await chips(page).count()), want, `${what}: the chips follow`);
    assert.ok(Math.abs((await panelScroll(page, 'links')) - pos) <= 1 || max < 2, `${what}: the scroll position is kept`);
  };
  await step('Osamělá links Cíl', () => core.setFile(T.osamela, (files[nfc(T.osamela)] ?? '') + '\nViz [[Cíl]].\n'), '10');
  // every link to Cíl: `[[Cíl…]]`, the lowercase `[[cíl]]` and the NFD-written link (D-3065)
  const toCil = new RegExp(`\\[\\[(?:${'Cíl'}|${'Cíl'.normalize('NFD')})[^\\]]*\\]\\]`, 'giu');
  await step('Rychlá poznámka\'s links removed', () => core.setFile(T.rychla, (files[nfc(T.rychla)] ?? '').replace(toCil, 'Cíl')), '9');
  await step('Starší porada trashed', async () => { await moveFile(core, T.starsi, `.trash/${T.starsi.split('/').pop()}`); }, '8');
  // `type: page` replaces the existing `type:` line (a second one would be a duplicate key, D-3065)
  const typed = (t: string) => (/^type:.*$/m.test(t) ? t.replace(/^type:.*$/m, 'type: page') : t.replace(/^---\n/, '---\ntype: page\n'));
  await step('Bez typu gets type: page', () => core.setFile(T.bezTypu, typed(files[nfc(T.bezTypu)] ?? '')), '8');
  // the count stays 8, so wait for the regrouping itself (within 2 s, as the other changes)
  const readGroups = async () => (await backlinksPage(page).getByRole('button', { expanded: true }).allInnerTexts()).map(flat);
  const groups = await eventually(readGroups, (gs) => !gs.some((g) => /^neznámý/.test(g)), 2000);
  assert.ok(!groups.some((g) => /^neznámý/.test(g)), `Bez typu moved out of neznámý (${groups.join(' | ')})`);
  assert.equal((await core.calls()).filter((c) => /^(note_write|note_create|trash_)/.test(c.cmd)).length, writes0, 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ FR-LNK-15 AC-36

const relItems = (page: Page) => relatedPage(page).getByRole('list', { name: 'Related notes' }).getByRole('listitem');

test('fr_lnk_15_ac36_related_sub_tab', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'related', route: `note/${T.rozpocet}` });
  await needTabs(page, 'Rozpočet');
  const from = await callIndex(core);
  await openLinks(page);
  await tapSubTab(page, 'related');
  const calls = await eventually(() => callsSince(core, 'index_related', from), (c) => c.length >= 1, 3000);
  await sleep(500);
  assert.deepEqual((await callsSince(core, 'index_related', from)).map((c) => c.args), [{ path: nfc(T.rozpocet), showLinked: false }], 'exactly one index_related with path and showLinked false');
  void calls;
  assert.deepEqual(await uiSets(core, from), [], 'no ui_state_set');
  const sw = await must(relatedPage(page).getByRole('switch', { name: 'Show linked notes' }), 'the switch');
  assert.equal(await sw.getAttribute('aria-checked'), 'false', 'unchecked');
  const h = await hitBox(sw);
  assert.ok(h.bottom - h.top >= 47.5, 'the switch is ≥ 48 px high');
  const items = await relItems(page).allInnerTexts();
  assert.equal(items.length, 2, 'exactly 2 items');
  // the items' titles as the fixture has them (D-3065): Den 30. 9. is the Daily Note `2026-09-30`, Úkol is
  // `Poslat návrh rozpočtu financím` (the README's names are nicknames)
  assert.match(flat(items[0]), /^2026-09-30/, 'Den 30. 9. (2026-09-30) first');
  assert.match(flat(items[1]), /^Poslat návrh rozpočtu financím/, 'then Úkol (Poslat návrh rozpočtu financím)');
  assert.equal(await relatedPage(page).getByRole('heading').filter({ hasText: /\d/ }).count(), 0, 'no heading with a number');
  const ex = relatedPage(page).locator('p[data-related-excerpt]');
  assert.equal(await ex.count(), 2, 'each item has an excerpt');
  const st = await ex.first().evaluate((e) => ({ clamp: getComputedStyle(e).webkitLineClamp ?? (getComputedStyle(e) as any).lineClamp, tab: e.getAttribute('tabindex'), role: e.getAttribute('role'), link: !!e.closest('a') }));
  assert.equal(String(st.clamp), '3', 'clamped to 3 lines');
  assert.deepEqual([st.tab, st.role, st.link], [null, null, false], 'no link role, no tabindex');
  await ex.first().click();
  await sleep(200);
  assert.ok(await shownTitleIs(page, 'Rozpočet na offsite 2027', 300), 'a tap on the excerpt does nothing');
  // Úkol's chip opens it with Note selected; Back returns to Links › Related with the scroll
  const pos = await scrollPanel(page, 'links', { by: 50 });
  const f2 = await callIndex(core);
  await relItems(page).nth(1).locator('a[data-link-kind="note"]').first().click();
  assert.ok(await selectedIs(page, 'note'), 'Úkol opens on Note');
  assert.equal((await callsSince(core, 'nav_opened', f2)).length, 1, 'one nav_opened');
  assert.equal(await page.getByRole('complementary', { name: 'Preview' }).count(), 0, 'no preview');
  await systemBack(page);
  assert.ok(await selectedIs(page, 'links'), 'Back returns to Links');
  assert.equal((await noteTabHook(page) as any)?.links, 'related', '› Related');
  assert.ok(Math.abs((await panelScroll(page, 'links')) - pos) <= 1, 'with the scroll position');
  await page.close();
  // the empty cases
  for (const [path, title, ui] of [[T.svatba, 'Svatba', undefined], [T.buben, 'Buben', undefined], [T.zahrada, 'Zahrada', { related: { showLinked: false } }]] as const) {
    const p = await phonePage(browser);
    await startTabs(p, { fixture: 'related', route: `note/${path}`, uiExtra: ui });
    await needTabs(p, title);
    await openLinks(p);
    await tapSubTab(p, 'related');
    await must(relatedPage(p).getByText('No related notes', { exact: true }), `${title}: No related notes`, 4000);
    await must(relatedPage(p).getByRole('switch', { name: 'Show linked notes' }), `${title}: the switch`);
    assert.equal(await p.getByText('Not enough text to find related notes').count(), 0, `${title}: no Not enough text`);
    await p.close();
  }
  // Svatba trashed by another program while its Related page is shown: still `No related notes`, never `Not enough text`
  const t = await phonePage(browser);
  const tc = await startTabs(t, { fixture: 'related', route: `note/${T.svatba}` });
  await needTabs(t, 'Svatba');
  await openLinks(t);
  await tapSubTab(t, 'related');
  await must(relatedPage(t).getByText('No related notes', { exact: true }), 'Svatba: No related notes');
  const f3 = await callIndex(tc);
  await moveFile(tc, T.svatba, `.trash/${T.svatba.split('/').pop()}`);
  await sleep(2000);
  assert.equal(await t.getByText('Not enough text to find related notes').count(), 0, 'after the trash: no Not enough text');
  void f3;
  await t.close();
});

// ------------------------------------------------------------------------------------------------ FR-LNK-15 AC-37

test('fr_lnk_15_ac37_show_linked_switch_on_the_phone', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'related', route: `note/${T.souhvezdi}` });
  await needTabs(page, 'Souhvězdí');
  await openLinks(page);
  await tapSubTab(page, 'related');
  const sw = await must(relatedPage(page).getByRole('switch', { name: 'Show linked notes' }), 'the switch');
  await eventually(() => relItems(page).count(), (n) => n > 0, 3000);
  const from = await callIndex(core);
  await sw.click();
  await sleep(800);
  const sets = await uiSets(core, from);
  assert.equal(sets.length, 1, 'one ui_state_set');
  assert.deepEqual(sets[0]?.related, { showLinked: true }, 'with the top-level related: { showLinked: true }');
  const rel = await callsSince(core, 'index_related', from);
  assert.deepEqual(rel.map((c) => (c.args as any).showLinked), [true], 'one index_related with showLinked true');
  const marked = await relItems(page).evaluateAll((ls) => ls.filter((l) => /Linked/.test((l as HTMLElement).innerText)).map((l) => ((l.querySelector('a') as HTMLElement | null)?.innerText ?? '').trim()));
  assert.deepEqual(marked.sort(), ['Hvězda 01', 'Hvězda 02'], 'the mark Linked on Hvězda 02 and Hvězda 01 only');
  for (const n of ['Hvězda 01', 'Hvězda 02']) assert.equal(await relatedPage(page).locator('a[data-link-kind="note"]').filter({ hasText: new RegExp(`^${n}$`) }).first().getAttribute('aria-description'), 'Linked with this note', `${n}'s chip is described Linked with this note`);
  // the choice holds on every note
  await openNote(page, 'Rozpočet na offsite 2027');
  await openLinks(page);
  await tapSubTab(page, 'related');
  assert.equal(await relatedPage(page).getByRole('switch', { name: 'Show linked notes' }).getAttribute('aria-checked'), 'true', 'the switch is on on another note');
  await page.close();
  // a missing value or "yes" reads as off and isn't rewritten
  for (const ui of [undefined, { related: { showLinked: 'yes' } }]) {
    const p = await phonePage(browser);
    const c = await startTabs(p, { fixture: 'related', route: `note/${T.souhvezdi}`, uiExtra: ui as any });
    await needTabs(p, 'Souhvězdí');
    await openLinks(p);
    await tapSubTab(p, 'related');
    const s = await must(relatedPage(p).getByRole('switch', { name: 'Show linked notes' }), 'the switch');
    assert.equal(await s.getAttribute('aria-checked'), 'false', `${JSON.stringify(ui)}: reads as off`);
    assert.deepEqual(await uiSets(c), [], `${JSON.stringify(ui)}: not rewritten`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-LNK-15 AC-38

test('fr_lnk_15_ac38_related_only_while_shown', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'related' });
  const from = await callIndex(core);
  for (const title of ['Rozpočet na offsite 2027', 'Souhvězdí', 'Svatba Petra a Lucie', 'Včelstvo na zimu', 'Hiking in the mountains']) {
    await openNote(page, title);
    for (const k of ['note', 'properties', 'outline', 'graph', 'links'] as const) await tapTab(page, k);
  }
  const files = await core.files();
  for (let i = 0; i < 3; i++) await core.setFile(T.ukol, (files[nfc(T.ukol)] ?? '') + `\nZměna ${i}.\n`);
  await sleep(2500);
  assert.equal((await callsSince(core, 'index_related', from)).length, 0, '0 index_related without Related shown');
  const f1 = await callIndex(core);
  await tapSubTab(page, 'related');
  await sleep(800);
  assert.equal((await callsSince(core, 'index_related', f1)).length, 1, 'selecting Related: exactly 1');
  await tapTab(page, 'note');
  const f2 = await callIndex(core);
  for (let i = 3; i < 6; i++) await core.setFile(T.ukol, (files[nfc(T.ukol)] ?? '') + `\nZměna ${i}.\n`);
  await sleep(2500);
  assert.equal((await callsSince(core, 'index_related', f2)).length, 0, 'after leaving Related: 0');
  await page.close();
  // Včelstvo: Prohlídka trashed and back
  const v = await phonePage(browser);
  const vc = await startTabs(v, { fixture: 'related', route: `note/${T.vcelstvo}` });
  await needTabs(v, 'Včelstvo');
  await openLinks(v);
  await tapSubTab(v, 'related');
  await eventually(() => relItems(v).count(), (n) => n >= 1, 3000);
  const trashPath = `.trash/${T.prohlidka.split('/').pop()}`;
  await moveFile(vc, T.prohlidka, trashPath);
  await must(relatedPage(v).getByText('No related notes', { exact: true }), 'No related notes within 2 s', 2000);
  await moveFile(vc, trashPath, T.prohlidka);
  assert.equal(await eventually(() => relItems(v).count(), (n) => n === 1, 2000), 1, '[Prohlídka] within 2 s');
  const f3 = await callIndex(vc);
  const vf = (await vc.files())[nfc(T.vcelstvo)] ?? '';
  for (let i = 0; i < 10; i++) await vc.setFile(T.vcelstvo, vf + `\n${'x'.repeat(i)}\n`);
  await sleep(2500);
  assert.ok((await callsSince(vc, 'index_related', f3)).length <= 3, 'ten changes within 500 ms cause at most 3 calls');
  await v.close();
  // a slow answer: only Hiking's list is drawn; Loading… no earlier than 300 ms
  const s = await phonePage(browser);
  const sc = await startTabs(s, { fixture: 'related', route: 'search' });
  await openNote(s, 'Rozpočet na offsite 2027');
  await sc.delayCommand('index_related', 800);
  await openLinks(s);
  await s.evaluate(() => {
    (window as any).__drawn = [] as string[];
    new MutationObserver(() => { const l = document.querySelector('[role="list"][aria-label="Related notes"]'); if (l) (window as any).__drawn.push((l as HTMLElement).innerText); }).observe(document.body, { subtree: true, childList: true, characterData: true });
  });
  const t0 = Date.now();
  await tapSubTab(s, 'related');
  const early = await relatedPage(s).getByText('Loading…').count();
  assert.ok(Date.now() - t0 >= 300 || early === 0, 'no Loading… before 300 ms');
  await systemBack(s);
  await openNote(s, 'Hiking in the mountains');
  await openLinks(s);
  await tapSubTab(s, 'related');
  await sleep(2000);
  const drawn: string[] = await s.evaluate(() => (window as any).__drawn);
  assert.ok(!drawn.some((d) => /Den 30|Úkol/.test(d)), 'no list of another note drawn on any frame');
  await s.close();
  void FIXTURES;
});
