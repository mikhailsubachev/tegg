// Slice NH, part three (NH-3), L5 (WebKit, 1440 × 900, the fake core): Aliases and Source are properties a type can be
// without. docs/acceptance/note-header.md RA38: FR-TYP-08 AC-21 (an existing vault keeps both and nothing is written; T1),
// AC-22 (a type without them: the notes, the lists, the Search page, `Turn into task` with the type changed), AC-23 (a new type), FR-TYP-04
// AC-11 (removing one with its values, Undo, Cancel, a skipped note; T1), AC-12 (built-in types), AC-13 (adding again),
// AC-14 (like any other property), FR-TYP-06 AC-6 (Task). The phone is app/webkit/phone_optional_props.ac.test.ts.
// Interface: docs/contracts/note-header.md §3.3…§3.6, docs/contracts/ms4-jobs.md §14.9.6, §14.9.8, ms3-shell.md §14.7.
// Written from the criteria and the contracts only (D-61). Synthetic fixtures only; every note with `aliases:` or
// `source:` is written into the test's own copy.
// Readings (reported):
// - The card's `Add property`, the Columns menu and `Hidden properties` are checked for presence, not for a place.
// - Moving is tested from a renamed Source (it has an item then) to above the type's last own property.
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { type FakeVault } from '../ui/test/fake-core';
import { focused, goToQuery, mustBeDraft, mustBeOn, start } from './helpers';
import {
  P, append, callsOf, commit, description, dialog, eventually, fileText, fileWhen, gotoSettings, gotoTypePage, isDisabled, main, must, newTypeDialog, nfc, noModified,
  nonReadCalls, openNoteByTitle, openTypes, otherProps, property, props, section, seen, settingsHeading, sidebar, sleep, swap, typeFile, typesList, typesVault, writtenOutside,
  type FakeCoreHandle,
} from './types-helpers';
import { M, jobStatus, movesVault, notUpdatedList, openMoves } from './type-moves-helpers';
import { addOptions, addProperty as addCardProperty, cardRowKeys, picker, pickerOption, pickerSearch, propertyIcon } from './cards-helpers';
import * as Q from './queries-helpers';
import { C, ZAVOLAT, bodyOf, convertAt, convertVault, embedTargets, fm, needFile, openConvert, saved } from './convert-helpers';

test.use({ timezoneId: 'Europe/Prague' });

// ------------------------------------------------------------------------------------------------ setup

const CESTA = 'Projekty/Cesta na Šumavu.md';
const CESTA_TEXT = '---\nid: 01JB0T0000000000000000N301\ntype: projekt\ntitle: Cesta na Šumavu\naliases: [Alfa]\nstav: Běží\nsource: kniha\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-01T08:00:00+02:00\n---\nTrasa přes Kvildu.\n';
const PROJEKT = typeFile('projekt');
const PREVIEW = 'preview: [stav, období]\n';
const BOTH = 'removed: [aliases, source]\n';
/** The types fixture as an existing vault, with Cesta na Šumavu; `edit` last. */
const vaultWith = (edit?: (f: Record<string, string>) => void) => typesVault((f) => { f[CESTA] = CESTA_TEXT; edit?.(f); });
const projektWith = (line: string) => (f: Record<string, string>) => { f[PROJEKT] = swap(f[PROJEKT], PREVIEW, `${PREVIEW}${line}`); };
const movesWith = (edit: (f: Record<string, string>) => void) => movesVault((f) => { edit(f); });
/** The fixture's own files (before any edit of the test). */
const old = (path: string) => vaultWith().files[nfc(path)];

/** Starts on `route` (previews and jobs as the app has them). */
async function go(page: Page, route: string, vault: FakeVault): Promise<FakeCoreHandle> {
  await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, nfc(route));
  return start(page, { vault, last: null });
}
async function another(page: Page): Promise<Page> {
  return page.context().newPage();
}
const unchanged = async (core: FakeCoreHandle, vault: FakeVault) => {
  const files = await core.files();
  return Object.keys({ ...files, ...vault.files }).filter((p) => files[p] !== vault.files[p]).sort();
};

const otherList = (page: Page) => page.getByRole('list', { name: 'Other properties' });
/** The attribute panel's own lines (labels and shown texts), without the Other properties list, in order. */
async function panelLines(page: Page): Promise<string[]> {
  const region = await must(props(page), 'region "Properties"', 5000);
  return region.evaluate((r) => {
    const out: string[] = [];
    const walk = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const el = n.parentElement;
      if (!el || el.getClientRects().length === 0 || [...r.querySelectorAll('[aria-label^="Other properties"]')].some((l) => l.contains(el) && l.tagName !== 'BUTTON')) continue;
      const t = (n.textContent ?? '').trim().normalize('NFC');
      if (t) out.push(t);
    }
    return out;
  });
}
const field = (page: Page, name: string) => props(page).getByRole('textbox', { name, exact: true });
async function bothRows(page: Page, what: string) {
  const l = await panelLines(page);
  for (const n of ['Aliases', 'Source']) {
    assert.equal(l.filter((x) => x === n).length, 1, `${what}: one row ${n}: ${l.join(' | ')}`);
    assert.equal(await field(page, n).count(), 1, `${what}: ${n} has its control`);
  }
}
async function noRows(page: Page, what: string, names = ['Aliases', 'Source']) {
  const l = await panelLines(page);
  for (const n of names) {
    assert.ok(!l.includes(n), `${what}: no row ${n}: ${l.join(' | ')}`);
    assert.equal(await field(page, n).count(), 0, `${what}: no control ${n}`);
  }
}
async function expand(page: Page, name: string): Promise<Locator> {
  const g = await must(property(page, name), `Type settings › Properties: the property ${name}`);
  const edit = g.getByRole('button', { name: `Edit ${name}`, exact: true });
  if (await seen(edit, 500) && (await edit.getAttribute('aria-expanded')) !== 'true') await edit.click();
  return g;
}
/** `Delete property…` on `name`; returns its dialog. */
async function deleteProperty(page: Page, name: string): Promise<Locator> {
  const g = await expand(page, name);
  const b = await must(g.getByRole('button', { name: 'Delete property…', exact: true }), `${name}: Delete property…`);
  assert.equal(await isDisabled(b), false, `${name}: Delete property… is enabled`);
  await b.click();
  const title = `Delete property "${name}"?`;
  const d = await must(dialog(page, title).or(page.getByRole('alertdialog', { name: title })), `dialog Delete property "${name}"?`);
  assert.equal((await focused(page)).label, 'Cancel', 'Cancel is the default');
  return d;
}
const flat = async (l: Locator) => (await l.innerText()).replace(/\s+/g, ' ').trim().normalize('NFC');
async function press(scope: Locator, name: string) {
  await (await must(scope.getByRole('button', { name, exact: true }), `button "${name}"`)).click();
}
async function addProperty(page: Page, name: string) {
  await press(section(page, 'Properties'), 'Add property');
  assert.equal((await focused(page)).label, 'Name', 'Name focused in the new row');
  await page.keyboard.type(name);
}
const newKey = (page: Page) => section(page, 'Properties').getByRole('textbox', { name: 'Key in frontmatter', exact: true }).last();

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-21

test('fr_typ_08_ac21_existing_vaults_keep_both', async ({ page }) => {
  const vault = vaultWith();
  const core = await openTypes(page, P.obycejna, { vault });
  await bothRows(page, 'a Page');
  for (const [title, what] of [['2026-10-07 Porada', 'a Schůzka'], ['Cesta na Šumavu', 'a Projekt'], ['Zavolat Janě', 'a Task'], ['Jana Nováková', 'an Osoba']] as const) {
    await openNoteByTitle(page, title);
    await bothRows(page, what);
  }
  for (const [plural, name] of [['Projekty', 'Projekt'], ['Schůzky', 'Schůzka'], ['Pages', 'Page'], ['Tasks', 'Task']] as const) {
    await gotoSettings(page, plural, name);
    for (const n of ['Aliases', 'Source']) await must(property(page, n), `${name} type settings: ${n} is a row of Properties`);
    const names = await section(page, 'Properties').getByRole('group').evaluateAll((gs) => gs.map((g) => g.getAttribute('aria-label') ?? '').filter(Boolean));
    assert.deepEqual(names.filter((n) => ['Aliases', 'Source'].includes(n)), ['Aliases', 'Source'], `${name}: Aliases, then Source`);
    const last = await section(page, 'Properties').getByRole('button', { name: /^Edit / }).evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? (b as HTMLElement).innerText));
    assert.deepEqual(last.slice(-2).map((x) => x.trim()), ['Edit Aliases', 'Edit Source'], `${name}: the last two until moved`);
  }
  assert.deepEqual(await nonReadCalls(core), [], 'opening notes and type settings sends no write');
  assert.deepEqual(await unchanged(core, vault), [], 'every file keeps its bytes');
});

test('fr_typ_08_ac21_without_page_yml_a_page_has_both', async ({ page }) => {
  const page0 = old(typeFile('page'));
  const vault = vaultWith((f) => { delete f[typeFile('page')]; });
  const core = await openTypes(page, P.obycejna, { vault });
  await bothRows(page, 'a Page without page.yml');
  await gotoSettings(page, 'Pages', 'Page');
  for (const n of ['Aliases', 'Source']) await must(property(page, n), `Page type settings: ${n}`);
  assert.deepEqual(await unchanged(core, vault), [], 'nothing is written');
  await (await must(section(page, 'General').getByRole('radio', { name: 'Red', exact: true }), 'Red')).click();
  assert.equal(await fileWhen(core, typeFile('page'), (t) => t !== undefined), swap(page0, 'color: gray\n', 'color: red\n'), 'the file that is created has no `removed` line');
  await openNoteByTitle(page, 'Obyčejná stránka');
  await bothRows(page, 'a Page after the change');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-22

test('fr_typ_08_ac22_a_type_without_aliases_and_source', async ({ page }) => {
  const vault = vaultWith(projektWith(BOTH));
  const core = await go(page, `note/${CESTA}`, vault);
  await must(props(page), 'Cesta na Šumavu: region "Properties"', 8000);
  await noRows(page, 'Cesta na Šumavu');
  assert.ok((await panelLines(page)).includes('Stav'), 'the other rows stay');
  const btn = await must(otherProps(page), 'Other properties (n)');
  assert.equal((await btn.innerText()).trim(), 'Other properties (2)', 'aliases and source');
  await btn.click();
  const list = await must(otherList(page), 'the list Other properties');
  const text = await flat(list);
  for (const s of ['aliases', 'Alfa', 'source', 'kniha']) assert.ok(text.includes(s), `Other properties shows ${s}: ${text}`);
  assert.equal(await list.locator('input, textarea, select, [contenteditable="true"], [role="textbox"], [role="combobox"]').count(), 0, 'read-only');
  assert.deepEqual(await unchanged(core, vault), [], 'opening writes nothing');
  // An edit of the body keeps both lines byte for byte.
  const body = await must(page.getByRole('textbox', { name: 'Note body', exact: true }), 'the editor');
  await body.getByText('Trasa přes Kvildu.').click();
  await page.keyboard.press('End');
  await page.keyboard.type(' A Modravu.');
  const after = await fileWhen(core, CESTA, (t) => !!t?.includes('Modravu'), 5000);
  assert.equal(noModified(after), noModified(swap(CESTA_TEXT, 'Trasa přes Kvildu.', 'Trasa přes Kvildu. A Modravu.')), 'only the body and modified');
  assert.equal(await fileText(core, PROJEKT), vault.files[PROJEKT], 'the type file is untouched');
  // A new unsaved note of the type.
  const d = await another(page);
  const dc = await go(d, 'new/projekt', vaultWith(projektWith(BOTH)));
  await mustBeDraft(d, 'new/projekt', 8000);
  await noRows(d, 'a new Projekt');
  assert.ok((await panelLines(d)).includes('Stav'), 'a new Projekt: its own rows');
  assert.deepEqual(await nonReadCalls(dc), [], 'a new Projekt: nothing is written');
  // The Search page finds the note by its alias.
  await d.close();
  await openNoteByTitle(page, 'Rozpočet 2027');
  await goToQuery(page, 'Alfa');
  await page.keyboard.press('Enter');
  await mustBeOn(page, 'Cesta na Šumavu', 'the first result for Alfa', 5000);
});

test('fr_typ_08_ac22_the_lists_dont_offer_them', async ({ page }) => {
  // Entries naming an absent one are ignored and kept.
  const lists = 'preview: [stav, období]\ncard: [body, source, stav]\nhidden: [aliases, web]\nremoved: [aliases, source]\ncolumns: [stav, source, modified]\n';
  const edit = (f: Record<string, string>) => { f[PROJEKT] = swap(f[PROJEKT], PREVIEW, lists); };
  const vault = vaultWith(edit);
  const core = await openTypes(page, undefined, { vault });
  await gotoTypePage(page, 'Projekty');
  const headers = await main(page).getByRole('columnheader').evaluateAll((hs) => hs.map((h) => ((h as HTMLElement).innerText ?? '').replace(/[↑↓]/g, '').replace(/\s+/g, ' ').trim()));
  assert.deepEqual(headers, ['Title', 'Stav', 'Modified'], '`columns:` without Source');
  await press(main(page), 'Columns');
  const menu = await must(page.getByRole('menu', { name: 'Columns', exact: true }), 'menu Columns');
  const items = async () => (await menu.getByRole('menuitemcheckbox').evaluateAll((is) => is.map((i) => ((i as HTMLElement).innerText ?? '').split('\n')[0].trim())));
  assert.deepEqual((await items()).filter((n) => ['Aliases', 'Source'].includes(n)), [], 'the Columns menu offers neither');
  // A change of the columns keeps the entry.
  await menu.getByRole('menuitemcheckbox', { name: 'Web', exact: true }).click();
  const t = await fileWhen(core, PROJEKT, (x) => x !== vault.files[PROJEKT]);
  assert.equal(t, swap(vault.files[PROJEKT], 'columns: [stav, source, modified]\n', 'columns: [stav, source, modified, web]\n'), 'Web is added; `source` stays in the file');
  await page.keyboard.press('Escape');
  await gotoSettings(page, 'Projekty', 'Projekt');
  for (const n of ['Aliases', 'Source']) {
    assert.equal(await property(page, n).count(), 0, `Properties: no ${n}`);
    assert.equal(await section(page, 'Hidden properties').getByRole('checkbox', { name: n, exact: true }).count(), 0, `Hidden properties: no ${n}`);
    assert.equal(await main(page).getByRole('button', { name: `Add ${n}`, exact: true }).count(), 0, `no button "Add ${n}" of its own`);
  }
  await must(section(page, 'Hidden properties').getByRole('checkbox', { name: 'Web', exact: true }), 'Hidden properties: the others');
  assert.deepEqual(await cardRowKeys(page), ['title', 'body', 'stav'], 'the card: without Source');
  await (await must(addCardProperty(page), 'Card: Add property')).click();
  const offered = await eventually(() => addOptions(page), (o) => o.length > 0);
  assert.deepEqual(offered.filter((k) => ['aliases', 'source'].includes(k)), [], `the card's Add property offers neither: ${offered.join(', ')}`);
  // Control: the same page on a type that has them.
  const c = await another(page);
  await openTypes(c, undefined, { vault: vaultWith() });
  await gotoSettings(c, 'Projekty', 'Projekt');
  for (const n of ['Aliases', 'Source']) assert.equal(await section(c, 'Hidden properties').getByRole('checkbox', { name: n, exact: true }).count(), 1, `with them: Hidden properties lists ${n}`);
  await (await must(addCardProperty(c), 'Card: Add property')).click();
  const all = await eventually(() => addOptions(c), (o) => o.length > 0);
  assert.deepEqual(all.filter((k) => ['aliases', 'source'].includes(k)).sort(), ['aliases', 'source'], 'with them: the card offers each once');
});

test('fr_typ_08_ac22_a_saved_query_over_several_types_keeps_its_source_filter', async ({ page }) => {
  const NAME = 'Z říjnové porady';
  const vault = Q.queriesVault();
  const file = Q.queryText({ title: NAME, types: ['projekt', 'task'], filters: ['source: { links_to: "[[2026-10-07 Týdenní porada]]" }'], view: 'table', columns: ['type', 'source'] });
  vault.files[Q.qfile(NAME)] = file;
  const core = await Q.startQueries(page, { vault, route: Q.queryRoute(NAME) });
  const want = ['Poslat návrh rozpočtu Janě', 'Připravit program výjezdu', 'Uzavřít zápis z porady', 'Zeptat se Jany na limit cest'].map((n) => `Tasks/${n}.md`);
  assert.deepEqual((await Q.resultsAre(main(page), want, 8000)).slice().sort(), want.map(nfc).slice().sort(), 'the filter counts');
  assert.deepEqual((await Q.headers(main(page))).map((h) => h.replace(/[↑↓]/g, '').trim()), ['Title', 'Type', 'Source'], 'its Source column shows');
  await Q.click(Q.editQueryButton(page), 'Edit query');
  await must(Q.editor(page), 'the editor');
  assert.equal(await Q.filterRows(page).count(), 1, 'one filter row');
  const at = Q.attributeBox(Q.filterRows(page).first());
  const shown = await (await must(at, 'its Attribute')).evaluate((e) => ((e as HTMLInputElement).value || (e as HTMLElement).innerText || '').trim());
  assert.equal(shown.split('\n')[0].trim(), 'Source', 'the row shows Source as today');
  await Q.click(Q.editorButton(page, 'Add filter'), 'Add filter');
  await Q.click(Q.attributeBox(Q.filterRows(page).last()), 'Attribute of the new row');
  const options = (await page.getByRole('listbox').last().getByRole('option').allInnerTexts()).map((x) => x.split('\n')[0].trim());
  assert.ok(options.includes('Title'), `the list is open: ${options.join(', ')}`);
  assert.deepEqual(options.filter((o) => ['Aliases', 'Source'].includes(o)), [], 'a new row over two types is offered neither');
  assert.equal(await Q.queryFileText(core, NAME), file, 'the file keeps its bytes');
});

test('fr_typ_08_ac22_turn_into_task_writes_source_only_where_the_type_has_it', async ({ page }) => {
  const yml = typeFile('projekt');
  const at = `Projekty/${ZAVOLAT}.md`;
  const vault = (removed: boolean) => convertVault((f) => {
    if (removed) f[yml] = swap(f[yml], 'preview: [status, due]\n', 'preview: [status, due]\nremoved: [aliases, source]\n');
  });
  const core = await openConvert(page, C.bloky, { vault: vault(true), panel: true });
  const b0 = vault(true).files[C.bloky];
  // ⇧⌘T with the type changed: `Turn into object` never writes `source` (D-3598, FR-CNV-04 AC-4).
  await convertAt(page, ZAVOLAT, { type: 'Projekt' });
  const t = await needFile(core, at);
  assert.equal(fm(t, 'type'), 'projekt', 'a Projekt');
  assert.ok(!/^source:/m.test(t), `no source line: ${t}`);
  assert.equal(bodyOf(t), 'a domluvit termín.\n', 'its body');
  const b = await saved(page, core, C.bloky, (x) => x !== b0);
  assert.ok(embedTargets(b).includes(ZAVOLAT), 'Bloky embeds it');
  // The embed keeps Bloky in the new object's backlinks.
  await openNoteByTitle(page, ZAVOLAT);
  const panel = await must(page.getByRole('tabpanel', { name: 'Backlinks' }), 'Backlinks of the new Projekt', 5000);
  const links = () => panel.getByRole('link').evaluateAll((as) => as.map((a) => (a.getAttribute('aria-label') ?? (a as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim()));
  assert.ok((await eventually(links, (n) => n.includes('Bloky'), 3000)).includes('Bloky'), 'Bloky is in its backlinks');
  // Into a type with Source: as before.
  const w = await another(page);
  const wc = await openConvert(w, C.bloky, { vault: vault(false) });
  await convertAt(w, ZAVOLAT, { type: 'Projekt' });
  assert.equal(fm(await needFile(wc, at), 'source'), '"[[Bloky]]"', 'Projekt with Source: the source line');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-23

test('fr_typ_08_ac23_new_types_start_without_them', async ({ page }) => {
  const core = await openTypes(page, undefined, { vault: vaultWith() });
  await press(sidebar(page), 'New type');
  const d = await must(newTypeDialog(page), 'dialog New type');
  await d.getByRole('textbox', { name: 'Name', exact: true }).fill('Čajovna');
  await d.getByRole('textbox', { name: 'Plural name', exact: true }).fill('Čajovny');
  await press(d, 'Create');
  await must(settingsHeading(page, 'Čajovna'), 'Čajovna type settings', 3000);
  const t = await fileText(core, typeFile('čajovna'));
  assert.ok(t?.endsWith('\npreview: []\nremoved: [aliases, source]\nattributes: []\n'), `čajovna.yml: ${t}`);
  for (const n of ['Aliases', 'Source']) assert.equal(await property(page, n).count(), 0, `Properties: no ${n}`);
  assert.deepEqual(await writtenOutside(core, [typeFile('čajovna')]), [], 'one file');
  assert.ok(await seen(typesList(page).getByRole('listitem').filter({ hasText: 'Čajovny' })), 'listed in the sidebar');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-11

type Case = { key: 'source' | 'aliases'; name: string; duna: string; babicka: string; empty: string; yml: [string, string] };
/** Both keys in every list of kniha.yml, and what is left when the key goes. */
const LISTS = 'preview: [autor, source, aliases]\ncard: [body, source, aliases, stav]\nhidden: [aliases, source, isbn]\ncolumns: [source, aliases, stav]\n';
const CASES: Case[] = [
  { key: 'source', name: 'Source', duna: 'source: "[[Babička]]"\n', babicka: 'source:\n  - Antikvariát\n  - Trh v Brně\n', empty: 'source:\n',
    yml: [LISTS, 'preview: [autor, aliases]\ncard: [body, aliases, stav]\nhidden: [aliases, isbn]\nremoved: [source]\ncolumns: [aliases, stav]\n'] },
  { key: 'aliases', name: 'Aliases', duna: 'aliases: [Písek, Arrakis]\n', babicka: 'aliases:\n  - Bára\n  - Stará paní\n', empty: 'aliases: []\n',
    yml: [LISTS, 'preview: [autor, source]\ncard: [body, source, stav]\nhidden: [source, isbn]\nremoved: [aliases]\ncolumns: [source, stav]\n'] },
];
const T_KNIHA = '_templates/Kniha/Kniha.md';
const TRASHED = '.trash/Knihy/Smazaná kniha.md';
/** The type-moves vault with values: Duna (and Babička with `two`), an empty one, another type's, a template's, a trashed one. */
function knihy(c: Case, two = false): FakeVault {
  return movesWith((f) => {
    f[M.duna] = swap(f[M.duna], 'nálada: dobrá\n', `nálada: dobrá\n# odkud ji mám\n${c.duna}`);
    if (two) f[M.stary] = swap(f[M.stary], 'autor: Neznámý\n', `autor: Neznámý\n${c.babicka}`);
    f[M.bez] = append(f[M.bez], c.empty);
    f[M.clanek] = append(f[M.clanek], c.duna);
    f[T_KNIHA] = append(f[T_KNIHA], c.duna);
    f[TRASHED] = `---\nid: 01JB4E0000000000000000N301\ntype: kniha\ntitle: Smazaná kniha\n${c.duna}---\nV koši.\n`;
    f[M.knihaYml] = swap(f[M.knihaYml], 'preview: [autor, stav]\n', LISTS);
  });
}
const dunaAfter = (v: FakeVault, c: Case) => swap(v.files[M.duna], c.duna, '');
const starAfter = (v: FakeVault, c: Case) => swap(v.files[M.stary], c.babicka, '');
const knihaAfter = (v: FakeVault, c: Case) => swap(v.files[M.knihaYml], ...c.yml);
async function openKnihy(page: Page, vault: FakeVault): Promise<FakeCoreHandle> {
  const core = await openMoves(page, { at: M.odkazy, tidy: false, vault });
  await gotoSettings(page, 'Knihy', 'Kniha');
  return core;
}

for (const c of CASES) {
  test(`fr_typ_04_ac11_removing_${c.key}`, async ({ page }) => {
    const vault = knihy(c);
    const core = await openKnihy(page, vault);
    // The dialog, and Cancel.
    const d0 = await deleteProperty(page, c.name);
    const t = await flat(d0);
    assert.ok(t.includes(`Removes the ${c.key} line from 1 kniha; 1 has no value and is not touched.`), `the counts of AC-6: ${t}`);
    await press(d0, 'Cancel');
    await sleep(300);
    assert.deepEqual(await unchanged(core, vault), [], 'Cancel writes nothing');
    assert.deepEqual(await core.backups(), [], 'and makes no backup');
    // Delete from 1 note.
    await press(await deleteProperty(page, c.name), 'Delete from 1 note');
    const st = await must(jobStatus(page, `Deleted ${c.name} · removed values from 1 note`), `status "Deleted ${c.name} · …"`, 5000);
    assert.equal(await fileText(core, M.duna), dunaAfter(vault, c), 'Duna loses its line and nothing else');
    assert.equal(await fileText(core, M.knihaYml), knihaAfter(vault, c), 'kniha.yml: `removed`, and out of preview, card, hidden and columns');
    assert.deepEqual(await unchanged(core, vault), [M.duna, M.knihaYml].map(nfc).sort(), 'not the empty one, Článek, the template or the trashed one');
    assert.deepEqual((await core.backups()).map((b) => b.kind), ['value-remove'], 'one backup');
    const starts = (await callsOf(core, 'value_remove_start')).map((x) => x.args);
    assert.deepEqual(starts.at(-1), { type: 'kniha', key: c.key }, 'value_remove_start');
    assert.equal(await eventually(() => property(page, c.name).count(), (n) => n === 0, 2000), 0, `${c.name} left the Properties section`);
    // Undo.
    await press(st, 'Undo');
    await fileWhen(core, M.knihaYml, (x) => x === vault.files[M.knihaYml], 5000);
    assert.deepEqual(await eventually(() => unchanged(core, vault), (x) => x.length === 0, 3000), [], 'Undo brings back the exact bytes of the note and the type file');
    assert.ok(await seen(property(page, c.name), 3000), `${c.name} is back in Type settings`);
  });

  test(`fr_typ_04_ac11_cancel_while_writing_${c.key}`, async ({ page }) => {
    const vault = knihy(c, true);
    const core = await openKnihy(page, vault);
    const release = await core.holdJob('writing');
    await press(await deleteProperty(page, c.name), 'Delete from 2 notes');
    const st = await must(jobStatus(page, new RegExp(`^Deleting ${c.name} · \\d of 2`)), `status "Deleting ${c.name} · <done> of 2"`, 5000);
    await press(st, 'Cancel');
    await release();
    const j = await eventually(() => core.jobs(), (x) => x.some((r) => r.kind === 'value-remove' && r.phase === 'cancelled'), 5000);
    assert.equal(j.find((r) => r.kind === 'value-remove')?.phase, 'cancelled', 'the job is cancelled');
    assert.deepEqual(await eventually(() => unchanged(core, vault), (x) => x.length === 0, 3000), [], 'every note and the type file have their exact bytes');
  });
}

test('fr_typ_04_ac11_a_changed_note_is_skipped_and_listed', async ({ page }) => {
  const c = CASES[0];
  const vault = knihy(c, true);
  const core = await openKnihy(page, vault);
  await core.skipOnWrite(M.duna, 'changed');
  await press(await deleteProperty(page, 'Source'), 'Delete from 2 notes');
  const j = await eventually(() => core.jobs(), (x) => x.some((r) => r.kind === 'value-remove' && r.phase === 'done'), 5000);
  assert.deepEqual(j.find((r) => r.kind === 'value-remove')?.skipped, [{ path: M.duna, reason: 'changed' }], 'Duna is skipped');
  assert.equal(await fileText(core, M.duna), vault.files[M.duna], 'Duna keeps its bytes');
  assert.equal(await fileText(core, M.stary), starAfter(vault, c), 'Starý zápis loses the key with its value lines');
  assert.equal(await fileText(core, M.knihaYml), knihaAfter(vault, c), 'the type file still changes');
  await (await must(page.getByRole('status').getByRole('button', { name: 'Show', exact: true }), 'status Show', 5000)).click();
  const list = await must(notUpdatedList(page).or(page.getByRole('list', { name: 'Links not updated', exact: true })), 'the list of skipped notes');
  assert.ok((await flat(list)).includes('Duna'), 'Duna is listed');
  await press(list, 'Retry Duna');
  assert.equal(await fileWhen(core, M.duna, (x) => x === dunaAfter(vault, c)), dunaAfter(vault, c), 'Retry removes its line');
});

test('fr_typ_04_ac11_without_a_value_only_the_type_file_changes', async ({ page }) => {
  const vault = movesWith(() => {});
  const core = await openKnihy(page, vault);
  for (const [i, [name, removed]] of ([['Source', ['source']], ['Aliases', ['aliases', 'source']]] as const).entries()) {
    const d = await deleteProperty(page, name);
    assert.ok((await flat(d)).includes('No kniha has a value. Only the type definition changes.'), `${name}: the no-value text`);
    await press(d, 'Delete property');
    const line = (t: string | undefined) => /^removed: \[(.*)\]$/m.exec(t ?? '')?.[1].split(', ').sort() ?? [];
    const t = await fileWhen(core, M.knihaYml, (x) => line(x).length === i + 1);
    assert.deepEqual(line(t), [...removed], `${name}: in \`removed\``);
    assert.equal(t?.replace(/^removed: .*\n/m, ''), vault.files[M.knihaYml], `${name}: nothing else in kniha.yml`);
    assert.ok(t?.includes('preview: [autor, stav]\nremoved: ['), '`removed` follows `preview` (no `hidden` in the file)');
  }
  assert.equal((await callsOf(core, 'type_patch')).length, 2, 'one type_patch each');
  assert.deepEqual(await callsOf(core, 'value_remove_start'), [], 'no job');
  assert.deepEqual(await core.backups(), [], 'no backup');
  assert.deepEqual(await unchanged(core, vault), [M.knihaYml], 'only the type file');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-12, FR-TYP-06 AC-6

test('fr_typ_04_ac12_removing_on_built_in_types', async ({ page }) => {
  test.setTimeout(180_000);
  const builtIns: Record<string, [string, string[]]> = {
    page: ['Page', []], 'quick-note': ['Quick Note', []], 'daily-note': ['Daily Note', ['Date']], image: ['Image', ['Width', 'Height']], pdf: ['PDF', ['Pages']],
  };
  for (const [key, [name, own]] of Object.entries(builtIns)) {
    for (const missing of key === 'page' || key === 'image' ? [false, true] : [false]) {
      const what = `${name}${missing ? ' without its file' : ''}`;
      const p = await another(page);
      const rel = typeFile(key);
      const was = old(rel);
      const core = await go(p, `type-settings/${key}`, vaultWith((f) => { if (missing) delete f[rel]; }));
      await must(settingsHeading(p, name), `${what}: its type settings`, 8000);
      for (const n of own) {
        const g = await expand(p, n);
        const del = g.getByRole('button', { name: 'Delete property…', exact: true });
        assert.ok(!(await seen(del, 300)) || await isDisabled(del), `${what}: ${n} can't be deleted`);
      }
      for (const n of ['Aliases', 'Source']) {
        const g = await must(property(p, n), `${what}: ${n}`);
        assert.equal(await g.getByText('Built in', { exact: true }).count(), 0, `${what}: ${n} isn't marked Built in`);
      }
      await press(await deleteProperty(p, 'Source'), 'Delete property');
      const preview = /^preview: .*\n/m.exec(was)![0];
      assert.equal(await fileWhen(core, rel, (t) => !!t?.includes('removed:')), swap(was, preview, `${preview}removed: [source]\n`), `${what}: that one difference`);
      assert.deepEqual(await writtenOutside(core, [rel]), [], `${what}: nothing else is written`);
      assert.ok(await seen(property(p, 'Aliases'), 500), `${what}: Aliases stays`);
      await p.close();
    }
  }
});

test('fr_typ_06_ac6_source_can_be_removed_from_task', async ({ page }) => {
  const vault = vaultWith((f) => { f[P.ukol] = append(f[P.ukol], 'source: "[[2026-10-07 Porada]]"\naliases: [Telefon]\n'); });
  const core = await openTypes(page, undefined, { vault });
  await gotoSettings(page, 'Tasks', 'Task');
  for (const n of ['Status', 'Priority', 'Due date', 'Completed', 'Recurrence']) {
    const g = await expand(page, n);
    const del = g.getByRole('button', { name: 'Delete property…', exact: true });
    assert.ok(!(await seen(del, 300)) || await isDisabled(del), `${n} can't be deleted`);
  }
  const preview = 'preview: [status, priority, due]\n';
  const yml = typeFile('task');
  const d = await deleteProperty(page, 'Source');
  assert.ok((await flat(d)).includes('Removes the source line from 1 task'), 'the count');
  await press(d, 'Delete from 1 note');
  assert.equal(await fileWhen(core, yml, (t) => !!t?.includes('removed:'), 5000), swap(old(yml), preview, `${preview}removed: [source]\n`), 'task.yml');
  assert.equal(await fileText(core, P.ukol), swap(vault.files[P.ukol], 'source: "[[2026-10-07 Porada]]"\n', ''), 'the Task loses its source line only');
  await press(await deleteProperty(page, 'Aliases'), 'Delete from 1 note');
  await fileWhen(core, P.ukol, (t) => !t?.includes('aliases:'), 5000);
  assert.equal(await fileText(core, P.ukol), old(P.ukol), 'then its aliases line');
  assert.deepEqual(await unchanged(core, vault), [yml, P.ukol].map(nfc).sort(), 'nothing else');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-13

test('fr_typ_04_ac13_adding_aliases_or_source_again', async ({ page }) => {
  const vault = vaultWith(projektWith(BOTH));
  const core = await openTypes(page, undefined, { vault });
  await gotoSettings(page, 'Projekty', 'Projekt');
  const propsSection = section(page, 'Properties');
  // The other reserved keys stay refused, also when the type is without both.
  for (const k of ['tags', 'created', 'review', 'file']) {
    await addProperty(page, 'Nová');
    await newKey(page).fill(k);
    await press(propsSection, 'Add');
    assert.equal(await flat(await must(propsSection.getByRole('alert'), `${k}: an alert`)), `"${k}" is a built-in property`, `${k} is reserved`);
    await press(propsSection, 'Cancel');
  }
  assert.deepEqual(await unchanged(core, vault), [], 'the refusals write nothing');
  await addProperty(page, 'Source');
  assert.equal(await newKey(page).inputValue(), 'source', 'the key follows the Name');
  await press(propsSection, 'Add');
  const want = `${swap(vault.files[PROJEKT], BOTH, 'removed: [aliases]\n')}  - key: source\n    name: Source\n    type: text\n`;
  assert.equal(await fileWhen(core, PROJEKT, (t) => t === want), want, 'its item, and the key out of `removed`');
  assert.equal((await callsOf(core, 'type_patch')).filter((c) => c.ok).length, 1, 'one write of the type file');
  assert.deepEqual([await core.jobs(), await core.backups()], [[], []], 'no job, no backup');
  // While it is there: a key in use.
  await addProperty(page, 'Source');
  await press(propsSection, 'Add');
  assert.equal(await flat(await must(propsSection.getByRole('alert'), 'Source again: an alert')), 'Another property already uses this key.', 'a key in use');
  await press(propsSection, 'Cancel');
  assert.equal(await fileText(core, PROJEKT), want, 'nothing written');
  // The value moves from Other properties to its row.
  await openNoteByTitle(page, 'Cesta na Šumavu');
  assert.equal(await (await must(field(page, 'Source'), 'the Source row')).inputValue(), 'kniha', 'with the value of the note');
  await noRows(page, 'Aliases stays removed', ['Aliases']);
  assert.equal((await (await must(otherProps(page), 'Other properties (n)')).innerText()).trim(), 'Other properties (1)', 'only aliases is left there');
  await openNoteByTitle(page, 'Rozpočet 2027');
  assert.equal(await (await must(field(page, 'Source'), 'the Source row on every Projekt')).inputValue(), '', 'empty on a note without a value');
  assert.deepEqual(await unchanged(core, vault), [PROJEKT], 'no note is written');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-14

test('fr_typ_04_ac14_aliases_and_source_are_regular_properties', async ({ page }) => {
  const vault = vaultWith();
  const core = await openTypes(page, undefined, { vault });
  await gotoSettings(page, 'Projekty', 'Projekt');
  const base = vault.files[PROJEKT];
  // Name.
  await commit((await expand(page, 'Source')).getByRole('textbox', { name: 'Name', exact: true }), 'Zdroj');
  const named = `${base}  - key: source\n    name: Zdroj\n    type: text\n`;
  assert.equal(await fileWhen(core, PROJEKT, (t) => t !== base), named, 'renamed: its item is written, and nothing else');
  const g = await expand(page, 'Zdroj');
  const key = g.getByRole('textbox', { name: 'Key in frontmatter', exact: true });
  if (await seen(key, 500)) assert.equal(await key.inputValue(), 'source', 'the key stays source');
  // Icon.
  await (await must(propertyIcon(page, 'Zdroj'), 'Icon for Zdroj')).click();
  await (await must(pickerSearch(page), 'the icon picker', 5000)).fill('book-open');
  await (await must(pickerOption(page, 'book-open'), 'book-open')).click();
  const icon = `${named}    icon: book-open\n`;
  assert.equal(await fileWhen(core, PROJEKT, (t) => !!t?.includes('icon: book-open')), icon, 'the icon');
  if (await seen(picker(page), 200)) await page.keyboard.press('Escape');
  // Description.
  await commit((await expand(page, 'Zdroj')).getByRole('textbox', { name: 'Description', exact: true }), 'Odkud to je');
  const item = '  - key: source\n    name: Zdroj\n    type: text\n    icon: book-open\n    description: Odkud to je\n';
  assert.equal(await fileWhen(core, PROJEKT, (t) => !!t?.includes('Odkud to je')), `${base}${item}`, 'the description');
  // Above Poznámka, the last of the type's own.
  const handle = await must(section(page, 'Properties').getByRole('button', { name: 'Drag to reorder Zdroj', exact: true }), 'Drag to reorder Zdroj');
  await handle.focus();
  await page.keyboard.press('Alt+ArrowUp');
  const poznamka = '  - key: poznámka\n    name: Poznámka\n    type: long-text\n';
  const want = swap(base, poznamka, `${item}${poznamka}`);
  assert.equal(await fileWhen(core, PROJEKT, (t) => t === want, 3000), want, 'moved above Poznámka');
  assert.deepEqual(await unchanged(core, vault), [PROJEKT], 'only the type file');
  // The notes' rows follow.
  await openNoteByTitle(page, 'Cesta na Šumavu');
  const f = await must(field(page, 'Zdroj'), 'the row Zdroj');
  assert.equal(await f.inputValue(), 'kniha', 'with the value of `source`');
  assert.ok((await description(f)).startsWith('Odkud to je'), 'its description');
  const lines = await panelLines(page);
  assert.ok(!lines.includes('Source'), 'no row Source any more');
  await commit(f, 'článek');
  assert.equal(noModified(await fileWhen(core, CESTA, (t) => !!t?.includes('článek'), 3000)), noModified(swap(CESTA_TEXT, 'source: kniha\n', 'source: článek\n')), 'an edit writes the key `source`');
  const order = await props(page).evaluate((r) => {
    const at = (n: string) => ([...r.querySelectorAll('.attr-label')] as HTMLElement[]).find((e) => (e.textContent ?? '').trim().normalize('NFC') === n)?.getBoundingClientRect().top ?? null;
    return ['Web', 'Zdroj', 'Poznámka', 'Aliases'].map(at);
  });
  assert.ok(order.every((y) => y !== null) && order.every((y, i) => i === 0 || y! > order[i - 1]!), `the rows in the type's order Web, Zdroj, Poznámka, Aliases: ${order.join(', ')}`);
});
