// Slice AND-6, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-note-tabs.md, the Properties tab:
// - FR-EDT-07 AC-27 (every property as a row with its icon), AC-28 (edited in place, one write), AC-29 (what stays
//   read-only, no `Add property`), AC-30 (the Note tab keeps only the type chip);
// - FR-INB-02 AC-19 (the review control is the `Review` row).
// Contract docs/contracts/android-note-tabs.md §6 (the Properties tab), §3 (DOM), §10 (test hooks).
// Red-test readings (reported): "Neplatná" is the backlinks fixture's `Pages/Neplatná hlavička.md`; "the NFD-named
// Poznámka" is a runtime `Pages/Poznámka.md` written with an NFD name; the desktop panel's rows are read from
// the 'macos' render's region `Properties` (label, value text and icon name per row, as the contract's §6.2 names them).
// Written from the ACs and the contract only (D-61).
import { test, type Browser, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  assertZeroWrites, desktopPage, eventually, fileStateOf, flat, keyboard, mergeBanner, must, nfc, phonePage, rect, seen, sleep, startDesktop,
  sidewaysOverflow, systemBack, visibility, writeCalls, SMALL,
} from './phone-helpers';
import {
  commitProp, FIXTURES, needTabs, openNote, panelH1, panelOf, propField, propRow, propsList, routeIs, selectedIs, shownTitleIs, startTabs, T, tapTab,
  typeChipOf, routeNow, type TabsHandle,
} from './phone-tabs-helpers';
import { ime } from './phone-ime';

test.use({ timezoneId: 'Europe/Prague' });

const writesOf = async (core: TabsHandle, cmd = 'note_write') => (await core.calls()).filter((c) => c.cmd === cmd);
const textOf = (c: { args: unknown }) => String((c.args as any)?.text ?? (c.args as any)?.bytes ?? '');
type Row = { key: string; label: string; value: string; icon: string | null; height: number; name: string };
/** The Properties list's rows: `data-row`, the label, the value text, the icon's name (`data-icon` or `data-lucide`). */
async function rowsOf(page: Page): Promise<Row[]> {
  return propsList(page).first().evaluate((l) => ([...l.querySelectorAll(':scope > li')] as HTMLElement[]).map((li) => {
    const labelEl = li.querySelector('[data-row-label], .phone-prop-label, dt, label') as HTMLElement | null;
    // the attribute's icon is the svg before or inside the label, never the value editor's own (chevron-down, user; D-3065)
    // (the Type row's icon is the type's, beside its name)
    const svg = li.getAttribute('data-row') === 'type' ? li.querySelector('svg') : [...li.querySelectorAll('svg')].find((g) => !labelEl || labelEl.contains(g) || !!(g.compareDocumentPosition(labelEl) & Node.DOCUMENT_POSITION_FOLLOWING)) ?? null;
    const label = labelEl?.innerText ?? '';
    const value = (li.querySelector('[data-row-value], .phone-prop-value, dd') as HTMLElement | null)?.innerText ?? '';
    return {
      key: li.getAttribute('data-row') ?? '', label: label.replace(/\s+/g, ' ').trim(), value: value.replace(/\s+/g, ' ').trim(),
      icon: svg ? (svg.getAttribute('data-icon') ?? svg.getAttribute('data-lucide') ?? [...svg.classList].find((c) => c.startsWith('lucide-'))?.slice(7) ?? '?') : null,
      height: li.getBoundingClientRect().height, name: (li.getAttribute('aria-label') ?? '').trim(),
    };
  })).catch(() => []);
}
/** The desktop attribute panel's rows ('macos', 1440 × 900): label, value text, icon name. */
async function desktopRows(browser: Browser, route: string): Promise<{ label: string; value: string; icon: string | null }[]> {
  const { page, context } = await desktopPage(browser);
  await startDesktop(page, { vault: FIXTURES.cards.vault({}), route, now: FIXTURES.cards.now, region: 'en-US' } as any);
  const region = await must(page.getByRole('region', { name: 'Properties' }), 'desktop: the attribute panel', 8000);
  await sleep(500);
  const rows = await region.evaluate((r) => ([...r.querySelectorAll('[data-row], [role="row"], li')] as HTMLElement[]).map((li) => {
    const labelEl = li.querySelector('[data-row-label], label, dt, th, .prop-label') as HTMLElement | null;
    const svg = [...li.querySelectorAll('svg')].find((g) => !labelEl || labelEl.contains(g) || !!(g.compareDocumentPosition(labelEl) & Node.DOCUMENT_POSITION_FOLLOWING)) ?? null;
    const label = labelEl?.innerText ?? '';
    const value = (li.querySelector('[data-row-value], dd, td, .prop-value') as HTMLElement | null)?.innerText ?? '';
    return { label: label.replace(/\s+/g, ' ').trim(), value: value.replace(/\s+/g, ' ').trim(), icon: svg ? (svg.getAttribute('data-icon') ?? svg.getAttribute('data-lucide') ?? [...svg.classList].find((c) => c.startsWith('lucide-'))?.slice(7) ?? '?') : null };
  }).filter((r) => r.label));
  await context.close();
  return rows;
}

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-27

test('fr_edt_07_ac27_properties_tab_rows_and_icons', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'cards', route: `note/${T.snezka}` });
  await needTabs(page, 'Sněžka z Pece');
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  const order = await panelOf(page, 'properties').first().evaluate((p) => {
    const h = p.querySelector('h1'), l = p.querySelector('ul[role="list"], [role="list"]');
    return !!h && !!l && l.getAttribute('aria-label') !== null && !!(h.compareDocumentPosition(l) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  assert.ok(order, 'the tab shows the h1, then the list Properties');
  const rows = await rowsOf(page);
  assert.ok(rows.length > 0, 'the list Properties has rows');
  assert.equal(rows[0].key, 'type', 'the first row is Type');
  assert.match(rows[0].value, /Výlet/, 'Type shows Výlet');
  // Slice NH (docs/acceptance/note-header.md FR-EDT-07 AC-31, D-3301): the row's own icon is `shapes`, the type's is in its
  // value chip, and a property without an icon of its own shows its kind's
  assert.equal(rows[0].icon, 'shapes', 'the Type row starts with the shapes icon');
  assert.equal(await propRow(page, 'type').locator('[data-row-value] svg[data-icon="map"]').count(), 1, 'Type shows the type\'s map icon in its value');
  const want = await desktopRows(browser, `note/${T.snezka}`);
  const got = rows.slice(1).map((r) => ({ label: r.label, value: r.value, icon: r.icon }));
  assert.deepEqual(got.map((r) => r.label), want.map((r) => r.label), 'the same rows as the desktop panel, in its order');
  assert.deepEqual(got.map((r) => r.value), want.map((r) => r.value), 'the same displayed values as the desktop panel');
  const labels = got.map((r) => r.label);
  // the labels are the attributes' names in cards/.tegg/types/výlet.yml (`Stav`, …; D-3065)
  for (const l of ['Stav', 'Náročnost', 'Kraj', 'Vybavení', 'Délka v km', 'Termín', 'Odkaz', 'Průvodce', 'Poznámka', 'Aliases', 'Source']) assert.ok(labels.includes(l), `the row ${l}`);
  // Slice NH (docs/acceptance/note-header.md FR-TYP-08 AC-18): the tags stand on the Note tab, the dates in `More actions`
  for (const l of ['Tags', 'Created', 'Modified']) assert.ok(!labels.includes(l), `no row ${l}`);
  const iconOf = (l: string) => got.find((r) => r.label === l)?.icon ?? null;
  assert.deepEqual([iconOf('Stav'), iconOf('Kraj'), iconOf('Vybavení'), iconOf('Termín'), iconOf('Odkaz')], ['circle-dot', 'map-pin', 'backpack', 'calendar', 'link'], 'rows with icon: start with that icon');
  assert.deepEqual([iconOf('Náročnost'), iconOf('Délka v km'), iconOf('Průvodce'), iconOf('Poznámka')], ['circle-dot', 'hash', 'link-2', 'align-left'], 'rows without a known icon: show their kind\'s icon');
  assert.deepEqual(got.filter((r) => !r.icon).map((r) => r.label), [], 'every row has an icon');
  const hiddenIcons = await propsList(page).locator('li svg:not([aria-hidden="true"])').count();
  assert.equal(hiddenIcons, 0, 'every icon is aria-hidden');
  assert.deepEqual(rows.filter((r) => r.name !== r.label && r.key !== 'type').map((r) => r.key), [], 'a row\'s accessible name is its label');
  assert.deepEqual(rows.filter((r) => r.height < 47.5).map((r) => r.key), [], 'every row is at least 48 px high');
  // the Type link opens type/výlet
  await (await must(propRow(page, 'type').getByRole('link'), 'the Type row\'s link')).click();
  assert.ok(await routeIs(page, core, 'type/výlet'), 'Type opens type/výlet');
  await systemBack(page);
  await needTabs(page, 'Sněžka z Pece again');
  // the relation chip Eva Lindová opens her note on its Note tab
  await tapTab(page, 'properties');
  await (await must(propsList(page).getByRole('link', { name: /Eva Lindová/ }).first(), 'the relation chip Eva Lindová')).click();
  assert.ok(await shownTitleIs(page, 'Eva Lindová'), 'the chip opens Eva Lindová');
  assert.ok(await selectedIs(page, 'note'), 'on its Note tab');
  await systemBack(page);
  // a tag chip opens tag/<key>; slice NH (note-header.md RA37): the chips stand on the Note tab, under the title
  await needTabs(page, 'Sněžka z Pece again');
  await tapTab(page, 'note');
  await (await must(panelOf(page, 'note').locator('[data-note-tags]').getByRole('link').first(), 'a tag chip under the title')).click();
  // the route is read from `__TEGG_TEST__.route()` (contract §10), not the hash (D-3065)
  assert.match(await eventually(() => routeNow(page, core), (r) => r.startsWith('tag/'), 3000), /^tag\//, 'a tag chip opens tag/<key>');
  await systemBack(page);
  await assertZeroWrites(core, before, 'showing the Properties tab');
  await page.close();
  // with the zone America/Los_Angeles termín still shows 14 February 2026
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, hasTouch: true, isMobile: true, timezoneId: 'America/Los_Angeles' });
  const la = await ctx.newPage();
  await startTabs(la, { fixture: 'cards', route: `note/${T.snezka}` });
  await needTabs(la, 'Sněžka z Pece (Los Angeles)');
  await tapTab(la, 'properties');
  assert.match((await rowsOf(la)).find((r) => r.label === 'Termín')?.value ?? '', /14|Feb/, 'Termín still shows 14 February 2026 in Los Angeles');
  assert.match((await rowsOf(la)).find((r) => r.label === 'Termín')?.value ?? '', /\b14\b/, 'the day is 14');
  await ctx.close();
  // at 360 × 800 the ten vybavení values wrap inside the row
  const small = await phonePage(browser);
  await startTabs(small, { fixture: 'cards', route: `note/${T.snezka}`, viewport: SMALL });
  await needTabs(small, 'Sněžka z Pece at 360');
  await tapTab(small, 'properties');
  const r = await rect(propRow(small, 'vybavení'));
  assert.ok(r && r.right <= 360.5, 'the vybavení row stays inside the page');
  const side = await sidewaysOverflow(small);
  assert.ok(side.scrollWidth <= side.innerWidth, 'no sideways scroll');
  await small.close();
  // Porada: the last row is Other properties (1), collapsed; expanded it lists nálada read-only
  const p = await phonePage(browser);
  await startTabs(p, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(p, 'Porada');
  await tapTab(p, 'properties');
  const last = (await rowsOf(p)).at(-1);
  assert.match(last?.label ?? last?.value ?? '', /Other properties \(1\)/, 'the last row is Other properties (1)');
  const other = await must(panelOf(p, 'properties').getByRole('button', { name: /Other properties \(1\)/ }), 'the Other properties button');
  assert.equal(await other.getAttribute('aria-expanded'), 'false', 'collapsed');
  await other.click();
  await must(panelOf(p, 'properties').getByText('nálada', { exact: true }), 'nálada listed');
  assert.equal(await panelOf(p, 'properties').getByRole('textbox', { name: 'nálada' }).count(), 0, 'nálada is read-only');
  await p.close();
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-28

test('fr_edt_07_ac28_properties_edited_in_place', async ({ browser }) => {
  test.setTimeout(240_000);
  let page = await phonePage(browser);
  let core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  await tapTab(page, 'properties');
  // a text value becomes a field inside the row with the focus
  const f = await propField(page, 'Místo');
  // the field is rendered in place (AND-3): a tap on it gives it the focus (D-3065)
  const fr = await rect(f);
  assert.ok(fr, 'the field Místo has a box');
  await page.touchscreen.tap(fr!.x + Math.min(fr!.width / 2, 120), fr!.y + fr!.height / 2);
  await sleep(150);
  const inRow = await f.evaluate((e) => !!e.closest('li[data-row]') && document.activeElement === e);
  assert.ok(inRow, 'the field is inside the row and has the focus');
  await f.fill('Praha 1');
  await f.press('Enter');
  await sleep(1200);
  const phone = (await core.files())[nfc(T.porada)];
  const w = await writesOf(core);
  assert.equal(w.length, 1, 'one note_write');
  assert.ok((w[0].args as any).base, 'with the note\'s version as base');
  assert.deepEqual(await (async () => { const sel = await page.evaluate(() => [...document.querySelectorAll('[role="tab"][data-note-tab][aria-selected="true"]')].map((t) => t.getAttribute('data-note-tab'))); return sel; })(), ['properties'], 'the Properties tab stays shown');
  // the value is the field's (an input's value is not its innerText; D-3065)
  assert.match((await propRow(page, 'místo').locator('input, textarea').first().inputValue().catch(async () => propRow(page, 'místo').innerText())).normalize('NFC'), /Praha 1/, 'the new value is shown in the row');
  // the same bytes as the desktop panel
  const { page: desk, context } = await desktopPage(browser);
  const dc = await startDesktop(desk, { vault: FIXTURES.types.vault({}), route: `note/${T.porada}`, now: FIXTURES.types.now } as any);
  const df = await must(desk.getByRole('region', { name: 'Properties' }).getByRole('textbox', { name: 'Místo', exact: true }), 'desktop: Místo', 8000);
  await df.click();
  await df.fill('Praha 1');
  await df.press('Enter');
  const deskFile = await eventually(async () => (await dc.files())[nfc(T.porada)], (t) => !!t && t.includes('Praha 1'), 3000);
  assert.equal(phone, deskFile, 'Praha 1: the same bytes as the desktop panel');
  await context.close();
  // a Select opens AND-3's list over the tab
  await openNote(page, 'Rozpočet 2027');
  await tapTab(page, 'properties');
  await (await must(propRow(page, 'stav').locator('[data-command^="phone.prop:"], button, [role="button"]').first(), 'the stav row\'s control')).click();
  await (await must(page.getByRole('listbox').getByRole('option', { name: 'Hotovo' }).first(), 'Hotovo')).click();
  await sleep(1200);
  assert.match((await core.files())[nfc(T.tRozpocet)] ?? '', /^stav: Hotovo$/m, 'stav: Hotovo written');
  assert.ok(await selectedIs(page, 'properties'), 'closing returns to the Properties tab');
  // a Date opens the one date picker
  await openNote(page, 'Prázdná schůzka');
  await tapTab(page, 'properties');
  await (await must(propRow(page, 'datum').locator('[data-command^="phone.prop:"], button, [role="button"]').first(), 'the datum row\'s control')).click();
  const picker = await must(page.getByRole('dialog').filter({ has: page.getByRole('grid') }).last(), 'the date picker (D-763)');
  await (await must(picker.getByRole('gridcell', { name: /(^|\D)8\D/ }).first(), '8 Oct')).click();
  await sleep(1200);
  assert.match((await core.files())[nfc(T.prazdna)] ?? '', /^datum: 2026-10-08$/m, 'datum: 2026-10-08');
  const rowR = await rect(propRow(page, 'datum'));
  assert.ok(rowR && rowR.top >= 0 && rowR.bottom <= 915, 'the edited row is in view');
  await page.close();
  // a property change and a body edit within 1 s: one note_write
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  const { setCaret } = await import('./phone-helpers');
  await setCaret(page, 'příští rok.', 'end');
  await ime(page, [{ text: ' Ještě.' }]);
  await tapTab(page, 'properties');
  await commitProp(page, 'Místo', 'Sál D', 1500);
  const both = await writesOf(core);
  assert.equal(both.length, 1, 'one note_write for a property and a body edit within 1 s');
  assert.ok(textOf(both[0]).includes('místo: Sál D') && textOf(both[0]).includes('příští rok. Ještě.'), 'it holds both');
  await page.close();
  // a refused Conflict: the merge banner with the value kept
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  const ext = (await core.files())[nfc(T.porada)]!.replace('nálada: dobrá', 'nálada: skvělá');
  await core.setFile(T.porada, ext, { silent: true });
  await tapTab(page, 'properties');
  await commitProp(page, 'Místo', 'Sál C');
  assert.equal((await core.files())[nfc(T.porada)], ext, 'Conflict: nothing written');
  const banner = await must(mergeBanner(page), 'the merge banner', 2500);
  await banner.getByRole('button', { name: 'Compare' }).click();
  assert.ok((await (await must(page.getByRole('dialog', { name: 'Compare versions' }), 'Compare versions')).innerText()).includes('Sál C'), 'the value is kept as Your version');
  await page.close();
  // Sál B typed, not committed: Note, Back, background each commit it first, once
  for (const how of ['Note', 'Back', 'hidden'] as const) {
    page = await phonePage(browser);
    core = await startTabs(page, { fixture: 'types', route: 'search' });
    await openNote(page, '2026-10-07 Porada', 'Porada');
    await tapTab(page, 'properties');
    const field = await propField(page, 'Místo');
    await field.fill('Sál B');
    if (how === 'Note') await tapTab(page, 'note');
    else if (how === 'Back') { await systemBack(page); await systemBack(page); }
    else await visibility(page, 'hidden');
    await eventually(() => writesOf(core), (x) => x.length >= 1, 2500);
    await sleep(1200);
    const ws = await writesOf(core);
    assert.equal(ws.length, 1, `${how}: exactly one note_write`);
    assert.equal(((await core.files())[nfc(T.porada)] ?? '').split('místo: Sál B').length - 1, 1, `${how}: the file holds místo: Sál B once`);
    await page.close();
  }
  // Back with the field open closes the keyboard first and keeps the text
  page = await phonePage(browser);
  core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  await tapTab(page, 'properties');
  const fld = await propField(page, 'Místo');
  await fld.fill('Sál E');
  await keyboard(page, true);
  await systemBack(page);
  assert.equal(await fld.inputValue(), 'Sál E', 'the first Back keeps the typed text in the field');
  assert.equal((await writesOf(core)).length, 0, 'and writes nothing yet');
  assert.ok(await selectedIs(page, 'properties'), 'and stays on the tab');
  await page.close();
  void writeCalls;
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-29

test('fr_edt_07_ac29_read_only_rows_and_no_add_property', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'types', route: `note/${T.porada}` });
  await needTabs(page, 'Porada');
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  assert.equal(await propRow(page, 'type').locator('input, textarea, select, [contenteditable="true"], [role="listbox"], [role="combobox"]').count(), 0, 'type: no control');
  // Slice NH (docs/acceptance/note-header.md FR-TYP-08 AC-18): the tags and both dates have no row
  for (const key of ['tags', 'created', 'modified']) assert.equal(await propRow(page, key).count(), 0, `${key}: no row`);
  assert.equal(await propsList(page).count(), 1, 'the list Properties');
  const other = panelOf(page, 'properties').locator('li[data-row="other"], [data-row^="other"]');
  assert.equal(await other.locator('input, textarea, select, [contenteditable="true"]').count(), 0, 'Other properties has no control');
  for (const name of ['Add property', 'Change type…', 'Delete property', 'Add to type']) {
    assert.equal(await page.getByRole('button', { name }).count() + await page.getByRole('menuitem', { name }).count(), 0, `no ${name}`);
  }
  assert.equal(await panelOf(page, 'properties').locator('[data-command^="type."], [data-command*="schema"]').count(), 0, 'no control whose command is a schema change');
  await (await must(propRow(page, 'type').getByRole('link'), 'Type\'s link')).click();
  assert.ok(await routeIs(page, core, 'type/schůzka'), 'a tap on Type opens type/schůzka');
  assert.deepEqual((await core.calls()).filter((c) => ['type_patch', 'type_create', 'type_delete'].includes(c.cmd)).map((c) => c.cmd), [], 'no type_patch, type_create or type_delete');
  await assertZeroWrites(core, before, 'the read-only rows');
  await page.close();
  // Neplatná hlavička (invalid frontmatter) and the NFD-named Poznámka: every row read-only, aria-disabled with the reason
  for (const [fixture, route, nfd] of [['links', 'note/Pages/Neplatná hlavička.md', undefined], ['edit', 'note/Pages/Poznámka.md', ['Pages/Poznámka.md']]] as const) {
    const p = await phonePage(browser);
    const c = await startTabs(p, {
      fixture, route, nfdNames: nfd as string[] | undefined,
      edit: nfd ? (f) => { f['Pages/Poznámka.md'] = '---\nid: 01JBAN3000000000000000P001\ntype: page\ntitle: Poznámka\nzdroj: kniha\n---\nText poznámky.\n'; } : undefined,
    });
    await needTabs(p, route);
    const b = await fileStateOf(c);
    await tapTab(p, 'properties');
    await must(propsList(p), `${route}: the list Properties`);
    const ctl = await propsList(p).locator('input, textarea, select, [contenteditable="true"], [data-command^="phone.prop:"], button:not([aria-disabled="true"])').evaluateAll((es) => es.filter((e) => !e.closest('a') && e.getAttribute('aria-disabled') !== 'true').map((e) => e.outerHTML.slice(0, 60)));
    assert.deepEqual(ctl, [], `${route}: every value control is aria-disabled`);
    const disabled = propsList(p).locator('[aria-disabled="true"]');
    assert.ok((await disabled.count()) > 0, `${route}: value controls carry aria-disabled`);
    const reason = (await disabled.first().getAttribute('aria-description')) ?? '';
    assert.ok(reason.length > 0, `${route}: with the reason the Note tab shows (${reason})`);
    await disabled.first().click({ force: true });
    await sleep(300);
    await assertZeroWrites(c, b, `${route}: a tap writes nothing`);
    await p.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-EDT-07 AC-30

test('fr_edt_07_ac30_note_tab_shows_only_the_type_chip', async ({ browser }) => {
  test.setTimeout(120_000);
  for (const [fixture, path, title, typeName, typeRoute] of [
    ['phone', T.mapaBezSeveru, 'Mapa bez severu', 'Book', 'type/book'],
    ['cards', T.snezka, 'Sněžka z Pece', 'Výlet', 'type/výlet'],
  ] as const) {
    const page = await phonePage(browser);
    const core = await startTabs(page, { fixture, route: `note/${path}` });
    await needTabs(page, title);
    const chip = await must(typeChipOf(page), `${title}: the type chip`);
    assert.match(flat(await chip.innerText()), new RegExp(`^${typeName}$`), `${title}: the chip reads ${typeName}`);
    assert.equal(await chip.locator('svg').count(), 1, `${title}: with its icon`);
    // between the app bar and the body: the chip, the h1, Save state and slice NH's tags row (note-header.md RA37), nothing else
    const between = await panelOf(page, 'note').first().evaluate((p) => {
      const body = p.querySelector('[role="textbox"][aria-label="Note body"], .read-view, [data-read-view]');
      const out: string[] = [];
      for (const e of p.querySelectorAll('a, button, [role="button"], [role="checkbox"], [role="link"], h1, [role="status"]') as NodeListOf<HTMLElement>) {
        if (body && (body === e || body.contains(e) || !(e.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
        if (e.getClientRects().length === 0 || e.closest('[data-note-tags]')) continue;
        out.push(e.tagName === 'H1' ? 'h1' : e.getAttribute('role') === 'status' ? 'status' : e.classList.contains('type-chip') ? 'chip' : `other:${(e.getAttribute('aria-label') ?? e.innerText ?? '').trim().slice(0, 30)}`);
      }
      return [...new Set(out)];
    });
    assert.deepEqual(between.filter((x) => x.startsWith('other:')), [], `${title}: nothing but the chip, the h1, Save state and the tags row before the body`);
    assert.ok(between.includes('chip') && between.includes('h1'), `${title}: the chip and the h1 are there`);
    assert.equal(await panelOf(page, 'note').getByRole('button', { name: /^\+.*propert(y|ies)$/ }).count(), 0, `${title}: no +N properties`);
    assert.equal(await panelOf(page, 'note').locator('[data-command^="phone.prop.show:"]').count(), 0, `${title}: no property value`);
    if (title === 'Mapa bez severu') {
      assert.equal(await panelOf(page, 'note').getByText('Eva Lindová', { exact: true }).count(), 0, 'no Eva Lindová chip');
    }
    await chip.click();
    assert.ok(await routeIs(page, core, typeRoute), `${title}: the chip opens ${typeRoute}`);
    assert.equal(await page.getByRole('dialog', { name: 'Properties' }).count(), 0, 'no dialog Properties');
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-INB-02 AC-19

test('fr_inb_02_ac19_review_row_on_the_properties_tab', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'inbox', route: 'inbox' });
  const row = await must(page.getByRole('main').getByRole('link', { name: /Koupit mléko/ }).first(), 'Q1\'s Inbox row');
  await row.click();
  await needTabs(page, 'Q1');
  // D-3326: the control is the button on the Note tab's title line, no longer the Properties tab's row
  const onNote = (name: string) => panelOf(page, 'note').getByRole('checkbox', { name, exact: true });
  const box = await must(onNote('Mark reviewed'), 'the Note tab\'s checkbox Mark reviewed');
  const r = await rect(box);
  const { hitBox } = await import('./phone-tabs-helpers');
  const h = await hitBox(box);
  assert.ok(r && h.right - h.left >= 47.5 && h.bottom - h.top >= 47.5, 'a 48 × 48 hit area');
  await tapTab(page, 'properties');
  const keys = await propsList(page).locator(':scope > li').evaluateAll((ls) => ls.map((l) => l.getAttribute('data-row')));
  // Slice NH (note-header.md FR-TYP-08 AC-18): no Created row follows it any more
  assert.ok(keys.includes('source') && !keys.includes('review') && !keys.includes('created'), `no Review and no Created row (${keys.join()})`);
  await tapTab(page, 'note');
  await box.click();
  await sleep(1300);
  const w = await writesOf(core);
  assert.equal(w.length, 1, 'one note_write');
  assert.match((await core.files())[nfc(T.q1)] ?? '', /^review: reviewed$/m, 'review: reviewed');
  await must(onNote('Reviewed'), 'the checkbox becomes Reviewed');
  await onNote('Reviewed').click();
  await sleep(1300);
  assert.match((await core.files())[nfc(T.q1)] ?? '', /^review: unreviewed$/m, 'unchecking writes review: unreviewed');
  await page.close();
  // a Daily Note with a file has the button; Cíl has none
  const d = await phonePage(browser);
  await startTabs(d, { fixture: 'links', route: 'daily/2026-10-07' });
  await needTabs(d, 'the day');
  const dayBox = panelOf(d, 'note').getByRole('checkbox', { name: /^(Mark reviewed|Reviewed)$/ });
  await must(dayBox, 'the Daily Note has the review button');
  await openNote(d, 'Cíl');
  await eventually(() => dayBox.count(), (n) => n === 0, 2000);
  assert.equal(await dayBox.count(), 0, 'Cíl has no review button');
  await tapTab(d, 'properties');
  await must(propsList(d), 'Cíl\'s list');
  assert.equal(await propRow(d, 'review').count(), 0, 'Cíl has no Review row');
  await d.close();
});
