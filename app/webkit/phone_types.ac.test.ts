// D-3615, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-types.md, managing types on the phone:
// FR-TYP-01 AC-50…AC-53, FR-TYP-03 AC-15, AC-16, FR-TYP-11 AC-30, FR-TYP-04 AC-15…AC-18, FR-TYP-05 AC-11, FR-TYP-12 AC-19,
// FR-UX-04 AC-28, FR-UX-03 AC-75, FR-UX-05 AC-49. Contract docs/contracts/android-types.md; the rules of names, keys, jobs
// and dialogs are the Mac's (types.md, type-moves.md, cards.md), so the fake core's type and job commands are the desktop's.
//
// The vault is `phoneVault()` (17 Books) plus a property ISBN without values, the type Sbírka without objects and the page
// Cesta, which links to Noční vlak by path. A complete vault is `syncFake({ canRename: true })`, another one
// `syncFake({ route: 'shared' })` or `canRename: false` (AC "Words used below").
//
// Red-test readings (reported): `Key` is the Mac's field `Key in frontmatter`; "a list opens as a sheet" means its listbox
// is in a layer that reaches the bottom of the screen; "overlaps" means a control's centre is covered by something else, or
// two texts are drawn over each other; the names under the icons in the picker may end in an ellipsis; the links inside the example card are a picture, not controls of the page.
// Every lookup goes through `must`/`needCommand`/node:assert, so a missing element fails an assertion (TS-I1). Synthetic
// data only (D-62). Written from the ACs and the contract only (D-61).
import { test, type Browser, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { addOptions, addPopover, cardList, cardRemove, cardRow, cardRowKeys, exampleRegion, picker, pickerOption, pickerSearch } from './cards-helpers';
import { absent, runCommand } from './helpers';
import {
  B, FRAME, INSETS, NOW, SMALL, appBar, bottomBar, controls, desktopPage, eventually, flat, goNote, h1Is, h1Text, keyboard, loadVault, main, menuPage, must, needBody, nfc,
  openMenu, phonePage, phoneVault, rect, runById, rx, seen, sidewaysOverflow, sleep, startDesktop, systemBack, tap, ui, type PhoneOptions, type Size,
} from './phone-helpers';
import { needCommand, startSyncPhone, syncFake, type SyncFake, type SyncHandle } from './phone-sync';
import { needTabs, propField, propRow, routeNow, tapTab, typeChipOf } from './phone-tabs-helpers';
import { registry } from './phone-views-helpers';
import { axeContrast, colourLeaks } from './read-helpers';
import { args, callsOf, fileEventually, jobStatus } from './rename-helpers';
import { append, description, fixture, isDisabled } from './types-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const BOOK = '.tegg/types/book.yml';
const SBIRKA = '.tegg/types/sbírka.yml';
const CESTA = 'Pages/Cesta.md';
const VLAK = B('Noční vlak');
const MAC = 'Do this on the Mac. This phone may not have every note.';
const ISBN_ITEM = '  - key: isbn\n    name: ISBN\n    type: text\n';
const UNDO_PROP = 'Undo restores the values and the property, until you close the message or quit Tegg.';
const UNDO_TYPE = 'Undo brings the books and the type back, until you close the message or quit Tegg.';
const UNDO_REVIEW = 'You can undo this until you close the message or quit Tegg.';
const SECTIONS = ['General', 'Properties', 'Built in on every type', 'Card', 'Hidden properties', 'Embeds', 'Review workflow', 'Delete type'];

const vault = (edit?: (f: Record<string, string>) => void) => phoneVault((f) => {
  f[BOOK] += ISBN_ITEM;
  f[SBIRKA] = '# Tegg type definition (FR-TYP-01, FR-STO-06, D-90). Edit it in Tegg\'s type settings.\nversion: 1\nname: Sbírka\nplural: Sbírky\nsystem: false\nfolder: Sbírky\nicon: file-text\ncolor: gray\nreview: false\npreview: []\nattributes: []\n';
  f[CESTA] = '---\nid: 01JBTYP000000000000000T001\ntype: page\ntitle: Cesta\n---\nČtu [[Books/Noční vlak]] ve vlaku.\n';
  edit?.(f);
});
const COMPLETE = () => syncFake({ canRename: true });
const SHARED = () => syncFake({ route: 'shared' });
/** How long a job over the 17 Books may take in the fake core (one step per note, slow on a loaded machine). */
const JOB_MS = 20_000;
const books = (files: Record<string, string>) => Object.keys(files).filter((p) => p.startsWith('Books/')).sort();
const withKey = (files: Record<string, string>, key: string) => books(files).filter((p) => new RegExp(`^${key}:`, 'm').test(files[p]));

type Start = PhoneOptions & { sync?: SyncFake };
const start = (page: Page, route: string, o: Start = {}) => startSyncPhone(page, { vault: vault(), now: NOW, sync: COMPLETE(), route, ...o });
/** The phone on the settings of `key`, with `<name> type settings` in the app bar. */
async function settings(page: Page, o: Start & { key?: string; name?: string } = {}): Promise<SyncHandle> {
  const { key = 'book', name = 'Book', ...rest } = o;
  const core = await start(page, `type-settings/${key}`, rest);
  await onSettings(page, name);
  return core;
}
async function onSettings(page: Page, name = 'Book') {
  const want = `${name} type settings`;
  await h1Is(page, want, 6000);
  assert.equal(await h1Text(page), want, `the app bar's title is "${want}"`);
  await must(section(page, 'General'), 'the section General', 4000);
}
const section = (page: Page, name: string) => main(page).getByRole('region', { name: rx(name) });
const field = (scope: Locator, name: string) => scope.getByRole('textbox', { name: rx(name) });
const button = (scope: Page | Locator, name: string) => scope.getByRole('button', { name: rx(name) });
const dialog = (page: Page, name: string) => page.getByRole('dialog', { name: rx(name) }).or(page.getByRole('alertdialog', { name: rx(name) }));
const property = (page: Page, name: string) => section(page, 'Properties').getByRole('group', { name: rx(name) });
const color = (page: Page, name: string) => section(page, 'General').getByRole('radio', { name: rx(name) });
const reviewSwitch = (page: Page) => section(page, 'Review workflow').getByRole('switch', { name: rx('Review workflow') });
const embedMode = (page: Page, name: string) => section(page, 'Embeds').getByRole('radio', { name: rx(name) });
const fileOf = async (core: SyncHandle, path: string) => (await core.files())[nfc(path)];
const patches = async (core: SyncHandle) => (await callsOf(core, 'type_patch')).map((c) => ({ ok: c.ok, ...(args(c) as { key: string; base: unknown; ops: any[] }) }));
/** Runs `act` and returns the single `type_patch` it sent, which the core accepted. */
async function onePatch(core: SyncHandle, what: string, act: () => Promise<unknown>) {
  const n = (await patches(core)).length;
  await act();
  await eventually(() => patches(core), (p) => p.length > n && p.slice(n).every((x) => x.ok !== undefined), 3000);
  await sleep(300); // fixed-wait: no second write may follow (a blur after Enter)
  const sent = (await patches(core)).slice(n);
  assert.equal(sent.length, 1, `${what}: exactly one type_patch (${JSON.stringify(sent.map((x) => x.ops))})`);
  assert.ok(sent[0].base, `${what}: with the version last read`);
  assert.equal(sent[0].ok, true, `${what}: the core accepts it (the version is the current one)`);
  return sent[0];
}
async function noPatch(core: SyncHandle, what: string, act: () => Promise<unknown>) {
  const n = (await patches(core)).length;
  await act();
  await sleep(500); // fixed-wait: no write may follow
  assert.deepEqual((await patches(core)).slice(n).map((x) => x.ops), [], `${what}: no type_patch`);
}
/** Only the type file `path` was written, and every other file is as in `before`. */
async function onlyFile(core: SyncHandle, before: Record<string, string>, path: string, what: string) {
  const now = await core.files();
  const changed = [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((p) => before[p] !== now[p]);
  assert.deepEqual(changed.filter((p) => nfc(p) !== nfc(path)), [], `${what}: no other file changed`);
  assert.deepEqual((await core.writesTo()).map(nfc).filter((p) => p !== nfc(path)), [], `${what}: no other file was written`);
}
async function unchanged(core: SyncHandle, before: Record<string, string>, what: string, ms = 0) {
  const diff = async () => { const now = await core.files(); return [...new Set([...Object.keys(before), ...Object.keys(now)])].filter((p) => before[p] !== now[p]); };
  assert.deepEqual(await eventually(diff, (d) => d.length === 0, ms), [], `${what}: every file as before`);
}
/** Taps a text field, replaces its text; the commit is the caller's. */
async function type(page: Page, f: Locator, text: string, what: string) {
  await tap(page, f, what);
  assert.ok(await eventually(() => f.evaluate((e) => e === document.activeElement), (v) => v, 2000), `${what}: a tap focuses it`);
  await f.fill(text);
}
const enter = async (page: Page, f: Locator, text: string, what: string) => { await type(page, f, text, what); await f.press('Enter'); };
const activeName = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  const by = (a?.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean).map((i) => document.getElementById(i)?.textContent ?? '').join(' ');
  return (a?.getAttribute('aria-label') ?? (by || ((a as HTMLInputElement | null)?.labels?.[0]?.textContent ?? a?.innerText ?? ''))).replace(/\s+/g, ' ').trim();
});
const focusOn = async (page: Page, name: string, what: string) => assert.equal(await eventually(() => activeName(page), (n) => n === name, 2000), name, what);
async function back(page: Page, what: string) { assert.equal(await systemBack(page), 'handled', `${what}: system Back is handled`); }
async function routeIs(page: Page, core: SyncHandle, want: string, what: string) {
  assert.equal(await eventually(() => routeNow(page, core), (r) => r === nfc(want), 4000), nfc(want), what);
}
/** Opens the property `name` (one tap on its `Edit <name>`). */
async function openProperty(page: Page, name: string): Promise<Locator> {
  const g = await must(property(page, name), `the property ${name}`);
  const edit = button(g, `Edit ${name}`);
  if ((await (await must(edit, `Edit ${name}`)).getAttribute('aria-expanded')) !== 'true') await tap(page, edit, `Edit ${name}`);
  assert.equal(await eventually(() => edit.getAttribute('aria-expanded'), (v) => v === 'true', 2000), 'true', `${name} is open`);
  return g;
}
/** `layer` is a panel at the bottom of the screen, full width. */
async function atBottom(page: Page, layer: Locator, what: string) {
  const r = await rect(await must(layer, what));
  const v = page.viewportSize()!;
  assert.ok(r && r.left <= 1 && r.right >= v.width - 1, `${what}: full width (${JSON.stringify(r)})`);
  assert.ok(r!.bottom >= v.height - INSETS.bottom - 1, `${what}: at the bottom of the screen (${r!.bottom} of ${v.height})`);
}
/** Taps above `layer`, on what is outside it. */
async function tapOutside(page: Page, layer: Locator, what: string) {
  const r = await rect(layer);
  assert.ok(r && r.top > 70, `${what}: there is an area outside it (${JSON.stringify(r)})`);
  await page.touchscreen.tap(206, 60);
}
/** The open listbox lies in a sheet; returns it. */
async function listSheet(page: Page, what: string): Promise<Locator> {
  const list = await must(page.getByRole('listbox'), `${what}: its list`);
  const bottom = await list.first().evaluate((e) => {
    let low = e.getBoundingClientRect().bottom;
    for (let a: Element | null = e; a && a.tagName !== 'MAIN' && a !== document.body; a = a.parentElement) {
      if (getComputedStyle(a).position === 'fixed' || a.getAttribute('role') === 'dialog') low = Math.max(low, a.getBoundingClientRect().bottom);
    }
    return low;
  });
  assert.ok(bottom >= page.viewportSize()!.height - INSETS.bottom - 1, `${what}: the list opens as a sheet at the bottom of the screen (its bottom is at ${bottom})`);
  return list;
}
async function choose(page: Page, opener: Locator, option: string, what: string) {
  await tap(page, opener, what);
  await tap(page, (await listSheet(page, what)).getByRole('option', { name: rx(option) }), `${what}: ${option}`);
}
async function askDeleteProperty(page: Page, name: string): Promise<Locator> {
  const g = await openProperty(page, name);
  const del = await must(button(g, 'Delete property…'), `${name}: Delete property…`);
  assert.equal(await eventually(() => isDisabled(del), (d) => !d, 3000), false, `${name}: Delete property… is enabled`);
  await tap(page, del, 'Delete property…');
  return must(dialog(page, `Delete property "${name}"?`), `the question "Delete property "${name}"?"`);
}
async function askDeleteType(page: Page, name: string): Promise<Locator> {
  const del = await must(button(section(page, 'Delete type'), `Delete ${name} type…`), `Delete ${name} type…`);
  assert.equal(await eventually(() => isDisabled(del), (d) => !d, 3000), false, `Delete ${name} type… is enabled`);
  await tap(page, del, `Delete ${name} type…`);
  return must(dialog(page, `Delete type "${name}"?`), `the question "Delete type "${name}"?"`);
}
async function askReview(page: Page): Promise<Locator> {
  const sw = await must(reviewSwitch(page), 'the switch Review workflow');
  assert.equal(await eventually(() => isDisabled(sw), (d) => !d, 3000), false, 'the switch is enabled');
  await tap(page, sw, 'the switch Review workflow');
  return must(dialog(page, 'Turn on review for Books?'), 'the question "Turn on review for Books?"');
}
async function saveFolder(page: Page, folder: string) {
  const f = await must(field(section(page, 'General'), 'Folder in the vault'), 'Folder in the vault');
  assert.equal(await eventually(() => isDisabled(f), (d) => !d, 3000), false, 'Folder in the vault is enabled');
  await type(page, f, folder, 'Folder in the vault');
}
const noBackups = (text: string, what: string) => assert.ok(!/Backups|backup/i.test(text), `${what}: names no backup and no Settings › Backups: ${text}`);

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-50

const newType = (page: Page) => page.getByRole('dialog', { name: rx('New type') });
async function openNewType(page: Page): Promise<Locator> {
  await openMenu(page);
  await tap(page, button(menuPage(page), 'New type'), 'the button New type on the Menu page');
  return must(newType(page), 'the sheet "New type"');
}
async function fillNewType(d: Locator, name: string, plural: string) {
  await (await must(field(d, 'Name'), 'Name')).fill(name);
  await (await must(field(d, 'Plural name'), 'Plural name')).fill(plural);
  await (await must(button(d, 'Create'), 'Create')).click();
}
/** The messages of refused names, in order. */
async function refusals(d: Locator, what: string): Promise<string[]> {
  const out: string[] = [];
  for (const [name, plural] of [['', 'Prázdné'], ['Kniha', '   '], ['Page', 'Stránky'], ['BOOK', 'Knihy'], ['a/b', 'Ab'], ['Kniha', 'books']]) {
    await fillNewType(d, name, plural);
    await d.page().evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))))); // the last name's message may still show
    out.push(flat(await (await must(d.getByRole('alert'), `${what}: "${name}" / "${plural}" shows a message`)).first().innerText()));
  }
  return out;
}

test('fr_typ_01_ac50_new_type_on_the_phone', async ({ browser }) => {
  test.setTimeout(180_000);
  for (const [what, sync] of [['complete', COMPLETE()], ['shared', SHARED()]] as const) {
    const page = await phonePage(browser);
    const core = await start(page, 'inbox', { sync });
    const before = await core.files();
    await openMenu(page);
    const btn = (await rect(await must(button(menuPage(page), 'New type'), `${what}: the button New type on the Menu page`)))!;
    const list = (await rect(menuPage(page).getByRole('list', { name: rx('Types') })))!;
    const heading = (await rect(await must(menuPage(page).getByText('Types', { exact: true }), 'the heading Types')))!;
    assert.ok(btn.top < heading.bottom && btn.bottom > heading.top && btn.bottom <= list.top + 12, `it is in the heading Types (${JSON.stringify({ btn, heading, list })})`);

    for (const how of ['Cancel', 'Close', 'the scrim', 'system Back'] as const) {
      const d = await openNewType(page);
      await atBottom(page, d, 'the sheet New type');
      await focusOn(page, 'Name', `${how}: Name is focused`);
      await must(button(d, 'Create'), 'Create');
      await (await must(field(d, 'Plural name'), 'Plural name')).fill('Zrušené');
      if (how === 'the scrim') await tapOutside(page, d, 'the sheet');
      else if (how === 'system Back') await back(page, 'the sheet');
      else await tap(page, button(d, how), how);
      assert.ok(await absent(newType(page), 2000), `${how} closes the sheet`);
      await routeIs(page, core, 'menu', `${how}: the Menu page stays`);
    }
    await unchanged(core, before, 'closing the sheet');

    const d = await openNewType(page);
    const got = await refusals(d, 'the phone');
    assert.ok(got.every((t) => t !== ''), 'every refusal names its reason');
    if (what === 'complete') {
      const { page: desk, context } = await desktopPage(browser);
      await startDesktop(desk, { vault: vault(), route: 'inbox' });
      await runCommand(desk, 'New type…');
      assert.deepEqual(got, await refusals(await must(newType(desk), 'the Mac\'s dialog'), 'the Mac'), 'the same messages as on the Mac');
      await context.close();
    }
    assert.deepEqual(await callsOf(core, 'type_create'), [], 'a refused name sends nothing');
    await fillNewType(d, 'Čajovna', 'Čajovny');
    await onSettings(page, 'Čajovna');
    await routeIs(page, core, 'type-settings/čajovna', 'the type\'s settings open');
    assert.equal((await callsOf(core, 'type_create')).length, 1, 'one type_create');
    assert.equal(await fileOf(core, '.tegg/types/čajovna.yml'), fixture('types/expected/čajovna.yml'), 'the file is the Mac\'s, byte for byte');
    await onlyFile(core, before, '.tegg/types/čajovna.yml', what);
    await back(page, 'the settings');
    await routeIs(page, core, 'menu', 'Back goes to the Menu page');
    await must(menuPage(page).getByRole('list', { name: rx('Types') }).getByRole('listitem').filter({ hasText: 'Čajovny' }), 'the Types list has Čajovny');
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-51

const headings = (page: Page) => main(page).getByRole('region').getByRole('heading', { level: 2 });
/** The General fields whose visible label isn't above the control. */
const labelsBeside = (page: Page) => section(page, 'General').first().evaluate((sec) => {
  const out: string[] = [];
  const named: [string, string][] = [['Name', ''], ['Plural name', ''], ['Icon', 'button[data-command="type.changeIcon"]'], ['Color', '[role="radiogroup"]'], ['Folder in the vault', ''], ['Description', '']];
  const nameOf = (e: Element) => (e.getAttribute('aria-label') ?? ((e.getAttribute('aria-labelledby') ?? '').split(/\s+/).map((i) => document.getElementById(i)?.textContent ?? '').join(' ').trim() || ((e as HTMLInputElement).labels?.[0]?.textContent ?? ''))).replace(/\s+/g, ' ').trim();
  for (const [label, sel] of named) {
    const ctl = sel ? sec.querySelector(sel) : [...sec.querySelectorAll('input, textarea')].find((e) => nameOf(e) === label);
    const text = [...sec.querySelectorAll('*')].find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim() === label) && e.getBoundingClientRect().height > 2);
    if (!ctl || !text) { out.push(`${label}: ${ctl ? 'no visible label' : 'no control'}`); continue; }
    const range = document.createRange();
    range.selectNodeContents([...text.childNodes].find((n) => n.nodeType === 3 && (n.textContent ?? '').trim() === label)!);
    const [l, c] = [range.getBoundingClientRect(), ctl.getBoundingClientRect()];
    if (l.bottom > c.top + 1) out.push(`${label}: label ${Math.round(l.top)}–${Math.round(l.bottom)}, control from ${Math.round(c.top)}`);
  }
  return out;
});

test('fr_typ_01_ac51_type_settings_on_the_phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await start(page, 'type/book', { viewport: SMALL });
  const open = await needCommand(page, 'type.openSettings', 'the button Type settings');
  assert.equal(await button(page, 'Type settings').count(), 1, 'one button Type settings');
  const firstTab = await rect(main(page).getByRole('tablist'));
  assert.ok((await rect(open))!.bottom <= (firstTab?.top ?? Infinity) + 1, 'it is in the page\'s header, above the view tabs');
  await tap(page, open, 'Type settings');
  await onSettings(page);
  await routeIs(page, core, 'type-settings/book', 'the route');
  assert.equal(await appBar(page).getByRole('heading', { level: 1 }).count(), 1, 'the heading is in the app bar');

  assert.deepEqual((await headings(page).allInnerTexts()).map(flat), SECTIONS, 'the sections in order, without Views and Templates');
  assert.equal(await page.getByRole('navigation', { name: rx('Settings sections') }).count(), 0, 'no section list');
  const tops = await main(page).getByRole('region').filter({ has: page.getByRole('heading', { level: 2 }) }).evaluateAll((es) => es.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left }; }));
  assert.ok(tops.every((t, i) => i === 0 || (t.top >= tops[i - 1].bottom - 1 && Math.abs(t.left - tops[0].left) <= 1)), `one below the other (${JSON.stringify(tops)})`);

  assert.deepEqual(await labelsBeside(page), [], 'every label of General stands above its control');
  const g = await openProperty(page, 'Status');
  const key = (await rect(await must(field(g, 'Name'), 'Status: Name')))!;
  const label = (await rect(g.getByText('Name', { exact: true })))!;
  assert.ok(label && label.bottom <= key.top + 1, `a property's labels too (${JSON.stringify({ label, key })})`);
  const o = await sidewaysOverflow(page);
  assert.deepEqual([o.scrollWidth, o.offenders], [SMALL.width, []], 'no sideways scroll at 360 × 800 with a property open');

  // the line and the save state, below the heading
  await onePatch(core, 'Teal', () => tap(page, color(page, 'Teal'), 'Teal'));
  await main(page).evaluate((m) => { for (const e of [m, ...m.querySelectorAll('*')]) e.scrollTop = 0; });
  const bar = (await rect(appBar(page)))!;
  const general = (await rect(headings(page).first()))!;
  for (const [what, loc] of [['the line "Applies to …"', main(page).getByText(/^⟦?Applies to 17 objects/)], ['the save state', page.getByRole('status', { name: rx('Save state') })]] as const) {
    const r = (await rect(await must(loc, what)))!;
    assert.ok(r.top >= bar.bottom - 1 && r.bottom <= general.top + 1, `${what} is between the app bar and General (${JSON.stringify(r)})`);
  }
  assert.equal(await eventually(async () => flat(await page.getByRole('status', { name: rx('Save state') }).first().innerText()), (t) => t === 'Saved', 2000), 'Saved', 'the save state says Saved');
  await back(page, 'the settings');
  await routeIs(page, core, 'type/book', 'Back goes back to the type page');
  await page.close();

  const tag = await phonePage(browser);
  await settings(tag, { key: 'tag', name: 'Tag' });
  assert.deepEqual((await headings(tag).allInnerTexts()).map(flat), SECTIONS.filter((s) => s !== 'Card' && s !== 'Hidden properties'), 'Tag: no Card and no Hidden properties');
  await tag.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-52

/** AC-52's writes of General that every vault allows. */
async function generalWrites(page: Page, core: SyncHandle, what: string) {
  const general = section(page, 'General');
  const p = await onePatch(core, `${what}: Name on Enter`, () => enter(page, field(general, 'Name'), 'Kniha', 'Name'));
  assert.deepEqual(p.ops, [{ op: 'set', field: 'name', value: 'Kniha' }], `${what}: the op sets the name`);
  await onSettings(page, 'Kniha');
  await onePatch(core, `${what}: Name back`, () => enter(page, field(general, 'Name'), 'Book', 'Name'));
  await onePatch(core, `${what}: a colour`, () => tap(page, color(page, 'Teal'), 'Teal'));
}

test('fr_typ_01_ac52_general_settings_on_the_phone', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await start(page, 'type/book');
  const before = await core.files();
  const reopen = async (name: string) => { await tap(page, await needCommand(page, 'type.openSettings'), 'Type settings'); await onSettings(page, name); };
  await reopen('Book');
  const general = section(page, 'General');
  let name = 'Book';
  const fields: [string, string, [string, string, string]][] = [
    ['Name', 'name', ['Kniha', 'Svazek', 'Knížka']], ['Plural name', 'plural', ['Knihy', 'Svazky', 'Knížky']], ['Description', 'description', ['Co čtu.', 'Co jsem četl.', 'Čtení na cesty.']],
  ];
  for (const [label, key, values] of fields) {
    for (const [i, how] of (['Enter', 'leaving the field', 'system Back'] as const).entries()) {
      const what = `${label}, ${how}`;
      const p = await onePatch(core, what, async () => {
        await type(page, field(general, label), values[i], label);
        if (how === 'Enter') await field(general, label).press('Enter');
        else if (how === 'leaving the field') await tap(page, field(general, label === 'Name' ? 'Plural name' : 'Name'), 'another field');
        else await back(page, what);
      });
      assert.deepEqual([p.key, p.ops], ['book', [{ op: 'set', field: key, value: values[i] }]], `${what}: the op`);
      assert.match((await fileOf(core, BOOK))!, new RegExp(`^${key}: ${values[i].replace(/\./g, '\\.')}$`, 'm'), `${what}: the type file has it`);
      if (label === 'Name') name = values[i];
      if (how === 'system Back') { await routeIs(page, core, 'type/book', `${what}: the page closes`); await reopen(name); }
    }
    await noPatch(core, `${label} unchanged`, async () => { await tap(page, field(general, label), label); await field(general, label).press('Enter'); await tap(page, field(general, label === 'Name' ? 'Plural name' : 'Name'), 'another field'); });
  }
  await noPatch(core, 'a refused name', () => enter(page, field(general, 'Name'), 'Kni:ha', 'Name'));
  assert.notEqual(flat(await (await must(general.getByRole('alert'), 'a refused name shows its message')).first().innerText()), '', 'the message has a text');
  await onePatch(core, 'a good name after it', () => enter(page, field(general, 'Name'), 'Book', 'Name'));

  const teal = await onePatch(core, 'a colour', () => tap(page, color(page, 'Teal'), 'Teal'));
  assert.deepEqual(teal.ops, [{ op: 'set', field: 'color', value: 'teal' }], 'the colour\'s op');
  const openPicker = async () => {
    await tap(page, await needCommand(page, 'type.changeIcon'), 'Change icon');
    await atBottom(page, picker(page), 'the icon picker');
    await must(pickerSearch(page), 'its search field');
    assert.equal(await pickerSearch(page).evaluate((e) => e === document.activeElement), false, 'the search field isn\'t focused');
  };
  await noPatch(core, 'Back in the icon picker', async () => {
    await openPicker();
    await back(page, 'the icon picker');
    assert.ok(await absent(picker(page), 2000), 'Back closes the picker');
    await routeIs(page, core, 'type-settings/book', 'and the page stays');
  });
  const icon = await onePatch(core, 'an icon', async () => { await openPicker(); await type(page, pickerSearch(page), 'briefcase', 'the search field'); await tap(page, pickerOption(page, 'briefcase'), 'briefcase'); });
  assert.deepEqual(icon.ops, [{ op: 'set', field: 'icon', value: 'briefcase' }], 'the icon\'s op');
  await onlyFile(core, before, BOOK, 'General');

  // changed on disk since it was read
  const theirs = (await fileOf(core, BOOK))!.replace('color: teal\n', 'color: red\n');
  await core.setFile(BOOK, theirs, { silent: true });
  await tap(page, color(page, 'Green'), 'Green');
  await must(page.getByRole('alert').filter({ hasText: 'Changed outside Tegg. Your change to Color wasn\'t saved.' }), 'the alert that names Color');
  assert.equal(await fileOf(core, BOOK), theirs, 'the version on disk stays');
  assert.ok(await eventually(() => color(page, 'Red').getAttribute('aria-checked').then(async (a) => a === 'true' || (a === null && await color(page, 'Red').isChecked())), (v) => v, 2000), 'and the page shows it');
  await page.close();

  const sys = await phonePage(browser);
  await settings(sys, { key: 'task', name: 'Task' });
  for (const l of ['Name', 'Plural name']) assert.equal(await isDisabled(await must(field(section(sys, 'General'), l), l)), true, `Task: ${l} is disabled`);
  await sys.close();
  const types = () => loadVault('Typy', ['types', 'new-empty/.tegg']);
  for (const [key, notice] of [['budoucí', 'Made by a newer version of Tegg. Read-only.'], ['rozbitý', /^⟦?Line 4: /]] as const) {
    const p = await phonePage(browser);
    const c = await start(p, `type-settings/${key}`, { vault: types() });
    const was = await c.files();
    await must(main(p).getByRole('status').filter({ hasText: notice }), `${key}: its notice`, 6000);
    const enabled = (await controls(p, main(p))).filter((x) => !x.inert && x.role !== 'link');
    const open: string[] = [];
    for (const e of await main(p).locator('button, input, textarea, select, [role="radio"], [role="switch"], [role="combobox"]').all()) {
      if (await e.isVisible() && !(await isDisabled(e)) && !(await e.evaluate((x) => x.matches('fieldset:disabled *, [aria-disabled="true"] *')))) open.push(flat((await e.getAttribute('aria-label')) ?? (await e.innerText())));
    }
    assert.deepEqual(open, [], `${key}: read-only, no control of ${enabled.length} is enabled`);
    await unchanged(c, was, key);
    await p.close();
  }
});

test('fr_typ_01_ac52_hiding_the_app_commits_the_field', async ({ page }) => {
  const core = await settings(page);
  const name = field(section(page, 'General'), 'Name');
  await name.fill('Kniha');
  assert.deepEqual((await onePatch(core, 'hiding the app', () => core.visibility('hidden'))).ops, [{ op: 'set', field: 'name', value: 'Kniha' }], 'the name is saved');
  await core.visibility('visible');
  const folder = field(section(page, 'General'), 'Folder in the vault');
  await folder.fill('Čet');
  await noPatch(core, 'hiding the app in the folder field', async () => { await core.visibility('hidden'); await core.visibility('visible'); });
  assert.equal(await folder.inputValue(), 'Čet', 'the half-typed folder is still there');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-01 AC-53

test('fr_typ_01_ac53_create_type_for_an_undefined_value_on_the_phone', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'type/recept', sync: SHARED() });
  const before = await core.files();
  await tap(page, await must(button(page, 'Create type "recept"'), 'the button Create type "recept"', 5000), 'Create type "recept"');
  const d = await must(newType(page), 'the sheet "New type"');
  await atBottom(page, d, 'the sheet New type');
  const name = await must(field(d, 'Name'), 'Name');
  assert.deepEqual([await name.inputValue(), await isDisabled(name)], ['Recept', true], 'Name is Recept and read-only');
  const folder = await must(field(d, 'Folder in the vault'), 'Folder in the vault');
  await field(d, 'Plural name').fill('Recepty');
  assert.equal(await folder.inputValue(), 'Recepty', 'the folder follows the plural');
  await tap(page, button(d, 'Create'), 'Create');
  await onSettings(page, 'Recept');
  assert.equal((await callsOf(core, 'type_create')).length, 1, 'one type_create');
  assert.equal(await fileOf(core, '.tegg/types/recept.yml'), fixture('types/expected/recept.yml'), 'the file is the Mac\'s, byte for byte');
  await onlyFile(core, before, '.tegg/types/recept.yml', 'creating it');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-03 AC-15

async function addProperty(page: Page, name: string): Promise<Locator> {
  const sec = section(page, 'Properties');
  await tap(page, button(sec, 'Add property'), 'Add property');
  await focusOn(page, 'Name', 'Name is focused');
  await field(sec, 'Name').last().fill(name);
  return sec;
}
const keyField = (sec: Locator) => sec.getByRole('textbox', { name: /^⟦?Key( in frontmatter)?⟧?$/ }).last();

test('fr_typ_03_ac15_add_and_edit_a_property_on_the_phone', async ({ browser }) => {
  test.setTimeout(180_000);
  const page = await phonePage(browser);
  const core = await start(page, 'type/book');
  const before = await core.files();
  await tap(page, await needCommand(page, 'type.openSettings'), 'Type settings');
  await onSettings(page);

  const sec = await addProperty(page, 'Místo vydání');
  assert.equal(await (await must(keyField(sec), 'Key')).inputValue(), 'místo-vydání', 'the key comes from the name');
  assert.equal(flat(await (await must(sec.getByRole('combobox', { name: rx('Type') }).last(), 'Type')).innerText()), 'Text', 'Type starts at Text');
  await noPatch(core, 'a taken or reserved key', async () => {
    for (const key of ['author', 'created']) {
      await keyField(sec).fill(key);
      await tap(page, button(sec, 'Add'), 'Add');
      assert.notEqual(flat(await (await must(sec.getByRole('alert'), `${key}: a message`)).first().innerText()), '', `${key}: the message has a text`);
    }
  });
  await keyField(sec).fill('místo-vydání');
  const add = await onePatch(core, 'Add', () => tap(page, button(sec, 'Add'), 'Add'));
  assert.deepEqual(add.ops.map((o) => [o.op, o.attribute?.key, o.attribute?.name]), [['addAttribute', 'místo-vydání', 'Místo vydání']], 'one addAttribute');
  assert.equal(await fileOf(core, BOOK), `${before[BOOK]}  - key: místo-vydání\n    name: Místo vydání\n    type: text\n`, 'the item is appended, nothing else changes');

  // a tap anywhere on the row
  const g = await must(property(page, 'Genres'), 'the property Genres');
  const edit = button(g, 'Edit Genres');
  const closed = { ...(await rect(g))!, y: 0 };
  const rowY = closed.height / 2;
  let open = false;
  for (const [what, x] of [['next to the icon', (await rect(button(g, 'Icon for Genres')))!.right + 10], ['the middle', closed.left + closed.width / 2], ['the right end', closed.right - 24], ['the middle again', closed.left + closed.width / 2]] as const) {
    await edit.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const top = (await rect(g))!.top;
    await page.touchscreen.tap(x, top + rowY);
    open = !open;
    assert.equal(await eventually(() => edit.getAttribute('aria-expanded'), (v) => v === String(open), 2000), String(open), `a tap on ${what} ${open ? 'opens' : 'closes'} the property`);
  }
  await tap(page, button(g, 'Icon for Genres'), 'the icon');
  await must(picker(page), 'a tap on the icon opens the icon picker');
  assert.equal(await edit.getAttribute('aria-expanded'), 'false', 'and doesn\'t open the property');
  await back(page, 'the icon picker');

  // what an open property offers, one write each
  const isbn = await openProperty(page, 'ISBN');
  const typeBox = isbn.getByRole('combobox', { name: rx('Type') });
  await noPatch(core, 'Back in the Type list', async () => {
    await tap(page, typeBox, 'Type');
    assert.deepEqual((await (await listSheet(page, 'Type')).getByRole('option').allInnerTexts()).map(flat), ['Text', 'Long text'], 'only the type and wider ones');
    await back(page, 'the Type list');
    assert.ok(await absent(page.getByRole('listbox'), 2000), 'Back closes the list');
    await routeIs(page, core, 'type-settings/book', 'and not the page');
  });
  await onePatch(core, 'a wider type', () => choose(page, typeBox, 'Long text', 'Type'));
  await onePatch(core, 'Required', () => tap(page, isbn.getByRole('checkbox', { name: rx('Required') }), 'Required'));
  await onePatch(core, 'the description', () => enter(page, field(isbn, 'Description'), 'Číslo na obálce', 'Description'));
  assert.match((await fileOf(core, BOOK))!, / {2}- key: isbn\n {4}name: ISBN\n {4}type: long-text\n/, 'the type is Long text');
  for (const line of ['    required: true\n', '    description: Číslo na obálce\n']) assert.ok((await fileOf(core, BOOK))!.includes(line), `the type file has ${line.trim()}`);
  const status = await openProperty(page, 'Status');
  await onePatch(core, 'the default', () => choose(page, status.getByRole('combobox', { name: rx('Default value') }), 'Read', 'Default value'));
  assert.ok((await fileOf(core, BOOK))!.includes('    default: Read\n'), 'the default is Read');
  await onePatch(core, 'a new option', async () => { await tap(page, button(status, 'Add option'), 'Add option'); await enter(page, field(status, 'Option label').last(), 'Odloženo', 'Option label'); });
  assert.ok((await fileOf(core, BOOK))!.includes('label: Odloženo'), 'the option is written');
  const author = await openProperty(page, 'Author');
  await onePatch(core, 'an allowed type', () => tap(page, author.getByRole('group', { name: rx('Allowed types') }).getByRole('checkbox', { name: rx('Book') }), 'Allowed types: Book'));

  // Back with a changed name still focused
  const rename = await onePatch(core, 'Back with the name focused', async () => { await type(page, field(author, 'Name'), 'Autor knihy', 'Author\'s Name'); await back(page, 'the settings'); });
  assert.deepEqual([rename.ops[0]?.op, rename.ops[0]?.key], ['updateAttribute', 'author'], 'it saves the name');
  await routeIs(page, core, 'type/book', 'and closes the page');
  assert.ok((await fileOf(core, BOOK))!.includes('  - key: author\n    name: Autor knihy\n'), 'the name is in the type file');
  await onlyFile(core, before, BOOK, 'editing properties');

  // a note of the type
  await goNote(page, 'Noční vlak');
  await needTabs(page, 'Noční vlak');
  await tapTab(page, 'properties');
  await must(propRow(page, 'místo-vydání'), 'the row Místo vydání in the note\'s Properties tab');
  assert.equal(await (await propField(page, 'Místo vydání')).inputValue(), '', 'it isn\'t set');
  await page.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-03 AC-16

const keysOf = (yml: string) => [...yml.slice(yml.indexOf('\nattributes:')).matchAll(/^ {2}- key: (.+)$/gm)].map((m) => nfc(m[1]));
const labelsOf = (yml: string, key: string) => [...(yml.split(`  - key: ${key}\n`)[1] ?? '').split('\n  - key: ')[0].matchAll(/label: ([^,}]+)/g)].map((m) => m[1].trim());

/** One move button: one write, the order on disk, the focus stays. */
async function move(page: Page, core: SyncHandle, scope: Locator, name: string, dir: 'up' | 'down', cmd: string, order: () => Promise<string[]>, want: string[]) {
  const label = `Move ${name} ${dir}`;
  const b = await must(button(scope, label), label);
  assert.equal(await b.getAttribute('data-command'), `${cmd}.move${dir === 'up' ? 'Up' : 'Down'}`, `${label}: its command`);
  const p = await onePatch(core, label, () => tap(page, b, label));
  assert.deepEqual(await eventually(order, (o) => o.join() === want.join(), 2000), want, `${label}: the order`);
  await focusOn(page, label, `${label} keeps the focus`);
  return p;
}
async function atEnd(page: Page, core: SyncHandle, scope: Locator, label: string) {
  const b = await must(button(scope, label), label);
  assert.equal(await eventually(() => b.getAttribute('aria-disabled'), (v) => v === 'true', 2000), 'true', `${label} is disabled at the end`);
  await noPatch(core, label, () => tap(page, b, label));
}

test('fr_typ_03_ac16_reorder_with_buttons_on_the_phone', async ({ page }) => {
  test.setTimeout(120_000);
  const core = await settings(page, { sync: SHARED() });
  const before = await core.files();
  const keys = async () => keysOf((await fileOf(core, BOOK))!);
  const k0 = await keys();
  const author = await openProperty(page, 'Author');
  await atEnd(page, core, author, 'Move Author up');
  const p = await move(page, core, author, 'Author', 'down', 'typeSettings', keys, [k0[1], k0[0], ...k0.slice(2)]);
  assert.equal(p.ops[0]?.op, 'moveAttribute', 'the op is moveAttribute');
  await move(page, core, author, 'Author', 'up', 'typeSettings', keys, k0);
  await focusOn(page, 'Move Author up', 'at the end the button still has the focus');
  await atEnd(page, core, author, 'Move Author up');

  const status = await openProperty(page, 'Status');
  const options = async () => labelsOf((await fileOf(core, BOOK))!, 'status');
  assert.deepEqual(await options(), ['To read', 'Reading', 'Read'], 'setup: the options');
  await atEnd(page, core, status, 'Move To read up');
  await atEnd(page, core, status, 'Move Read down');
  await move(page, core, status, 'Reading', 'up', 'typeSettings', options, ['Reading', 'To read', 'Read']);
  await move(page, core, status, 'To read', 'down', 'typeSettings', options, ['Reading', 'Read', 'To read']);

  const card = section(page, 'Card');
  const rows = () => cardRowKeys(page);
  assert.deepEqual(await rows(), ['title', 'tags', 'body', 'author', 'status', 'modified'], 'setup: the card');
  await atEnd(page, core, card, 'Move Tags up');
  await atEnd(page, core, card, 'Move Modified down');
  const c = await move(page, core, card, 'Author', 'up', 'card', rows, ['title', 'tags', 'author', 'body', 'status', 'modified']);
  assert.deepEqual(c.ops, [{ op: 'card', keys: ['tags', 'author', 'body', 'status', 'modified'] }], 'the op is card');
  await move(page, core, card, 'Tags', 'down', 'card', rows, ['title', 'author', 'tags', 'body', 'status', 'modified']);

  assert.equal(await page.getByRole('button', { name: /Drag to reorder/ }).count(), 0, 'no drag handle');
  assert.equal(await main(page).locator('[draggable="true"]').count(), 0, 'nothing can be dragged');
  await onlyFile(core, before, BOOK, 'moving');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-11 AC-30

/** AC-30's writes, each one type_patch. */
async function cardHiddenEmbeds(page: Page, core: SyncHandle) {
  const add = await needCommand(page, 'card.add');
  const tagged = await onePatch(core, 'Remove Tags from the card', () => tap(page, cardRemove(page, 'Tags'), 'Remove Tags from the card'));
  assert.deepEqual(tagged.ops, [{ op: 'card', keys: ['body', 'author', 'status', 'modified'] }], 'Tags leaves the card');
  await noPatch(core, 'Back in the add list', async () => {
    await tap(page, add, 'Add property');
    await atBottom(page, addPopover(page), 'the list Add property');
    assert.equal(await addPopover(page).evaluate((d) => d.querySelector('input') === document.activeElement), false, 'its search field isn\'t focused');
    await back(page, 'the add list');
    assert.ok(await absent(addPopover(page), 2000), 'Back closes it');
  });
  const added = await onePatch(core, 'a choice', async () => {
    await tap(page, add, 'Add property');
    assert.ok((await eventually(() => addOptions(page), (o) => o.length > 0, 2000)).includes('genres'), 'the list offers Genres');
    await tap(page, addPopover(page).locator('[role="option"][data-card-key="genres"]'), 'Genres');
  });
  assert.deepEqual(added.ops, [{ op: 'card', keys: ['body', 'author', 'status', 'modified', 'genres'] }], 'a choice adds it');
  await must(cardRow(page, 'genres'), 'its row');
  const reset = await onePatch(core, 'Reset to default', async () => tap(page, await needCommand(page, 'card.reset'), 'Reset to default'));
  assert.deepEqual(reset.ops, [{ op: 'card', keys: null }], 'Reset to default');
  const hidden = section(page, 'Hidden properties').getByRole('checkbox', { name: rx('Genres') });
  assert.deepEqual((await onePatch(core, 'hiding Genres', () => tap(page, hidden, 'Genres'))).ops, [{ op: 'hidden', keys: ['genres'] }], 'Hidden properties');
  assert.deepEqual((await onePatch(core, 'Embeds: Full', () => tap(page, embedMode(page, 'Full'), 'Full'))).ops, [{ op: 'embed', mode: 'full' }], 'Embeds');
}

test('fr_typ_11_ac30_card_hidden_and_embeds_on_the_phone', async ({ page }) => {
  const core = await settings(page, { viewport: SMALL });
  const before = await core.files();
  await must(cardList(page), 'the list Card properties');
  await cardHiddenEmbeds(page, core);
  await onlyFile(core, before, BOOK, 'the card, hidden properties and embeds');
  const ex = await must(exampleRegion(page), 'the example card');
  const card = await rect(await must(ex.locator('article'), 'its card'));
  assert.ok(card && card.left >= 0 && card.right <= SMALL.width, `the example card fits the width (${JSON.stringify(card)})`);
  assert.ok(await ex.locator('article').evaluate((e) => e.scrollWidth <= e.clientWidth + 1), 'and nothing in it is wider');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-15

test('fr_typ_04_ac15_delete_a_property_with_values_on_the_phone', async ({ page }) => {
  test.setTimeout(120_000);
  const core = await settings(page);
  const before = await core.files();
  const rated = withKey(before, 'rating');
  assert.equal(rated.length, 12, 'setup: 12 Books have a rating');
  for (const how of ['Cancel', 'outside', 'system Back'] as const) {
    const d = await askDeleteProperty(page, 'Rating');
    const text = flat(await d.innerText());
    assert.ok(text.includes('Removes the rating line from 12 books'), `the counts: ${text}`);
    assert.ok(text.includes(UNDO_PROP), `the sentence about Undo: ${text}`);
    noBackups(text, 'the question');
    const n = (await callsOf(core, 'job_cancel')).length;
    if (how === 'Cancel') await tap(page, button(d, 'Cancel'), 'Cancel');
    else if (how === 'outside') await tapOutside(page, d, 'the question');
    else await back(page, 'the question');
    assert.ok(await absent(dialog(page, 'Delete property "Rating"?'), 2000), `${how} closes the question`);
    assert.equal((await eventually(() => callsOf(core, 'job_cancel'), (c) => c.length > n, 2000)).length, n + 1, `${how} cancels the job`);
    await routeIs(page, core, 'type-settings/book', `${how}: the page stays`);
  }
  assert.deepEqual(await callsOf(core, 'job_confirm'), [], 'nothing was confirmed');
  await unchanged(core, before, 'the cancelled questions');

  const d = await askDeleteProperty(page, 'Rating');
  await tap(page, button(d, 'Delete from 12 notes'), 'Delete from 12 notes');
  await must(jobStatus(page, 'Deleted Rating · removed values from 12 notes'), 'the status', JOB_MS);
  const now = await core.files();
  for (const p of books(before)) assert.equal(now[p], before[p].replace(/^rating: .*\n/m, ''), `${p}: only the rating line is gone`);
  assert.deepEqual(keysOf(now[BOOK]), keysOf(before[BOOK]).filter((k) => k !== 'rating'), 'the property left the type file');
  const written = (await core.writesTo()).map(nfc);
  assert.equal(written.at(-1), BOOK, 'the type file is written last');
  assert.deepEqual([...new Set(written)].sort(), [BOOK, ...rated].sort(), 'nothing else is written');
  assert.ok(await absent(property(page, 'Rating'), 2000), 'its row is gone');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-16

/** The four changes that write notes; each returns when its job was started. */
const CHANGES: Record<string, { go: (page: Page) => Promise<void>; status: RegExp }> = {
  'a property': { go: async (p) => tap(p, button(await askDeleteProperty(p, 'Genres'), 'Delete from 16 notes'), 'Delete from 16 notes'), status: /^Deleted Genres/ },
  'a type': { go: async (p) => tap(p, button(await askDeleteType(p, 'Book'), 'Delete type and trash 17 books'), 'Delete type and trash 17 books'), status: /^Deleted Book/ },
  'the review switch': { go: async (p) => tap(p, button(await askReview(p), 'Turn on'), 'Turn on'), status: /^Review turned on/ },
  'the folder': { go: async (p) => { await saveFolder(p, 'Četba'); await p.keyboard.press('Enter'); }, status: /^Moved 17 books/ },
};

test('fr_typ_04_ac16_the_status_stays_on_the_phone', async ({ browser }) => {
  test.setTimeout(300_000);
  for (const [what, how] of [['a property', 'Undo'], ['a property', 'Close'], ['a type', 'Undo'], ['the review switch', 'Undo'], ['the folder', 'Undo']] as const) {
    const page = await phonePage(browser);
    const core = await settings(page);
    const before = await core.files();
    await CHANGES[what].go(page);
    const st = await must(jobStatus(page, CHANGES[what].status), `${what}: the status`, JOB_MS);
    await sleep(7000); // fixed-wait: the Mac's status goes after 5 s, the phone's must stay
    assert.ok(await seen(st, 100), `${what}: the status is still there after 7 s`);
    const [r, bar] = [(await rect(st))!, (await rect(bottomBar(page)))!];
    assert.ok(r.bottom <= bar.top + 0.5 && r.top > 0 && r.left >= -0.5 && r.right <= FRAME.width + 0.5, `${what}: it is above the bottom bar (${JSON.stringify(r)})`);
    for (const name of ['Undo', 'Close']) {
      const b = (await rect(await must(button(st, name), `${what}: ${name} in the status`)))!;
      assert.ok(b.width >= 47.5 && b.height >= 47.5, `${what}: ${name} is at least 48 × 48 px (${b.width} × ${b.height})`);
    }
    assert.equal(await button(st, 'Close').getAttribute('data-command'), 'job.status.close', 'Close\'s command');
    const after = await core.files();
    await tap(page, button(st, how), how);
    if (how === 'Undo') {
      await unchanged(core, before, `${what}: Undo`, JOB_MS);
      assert.equal((await callsOf(core, 'job_undo')).length, 1, 'one job_undo');
    } else {
      assert.ok(await absent(jobStatus(page, CHANGES[what].status), 2000), 'Close removes the status');
      await unchanged(core, after, 'Close');
      assert.deepEqual(await callsOf(core, 'job_undo'), [], 'and undoes nothing');
    }
    await page.close();
  }
  // the Mac
  const { page: desk, context } = await desktopPage(browser);
  await startDesktop(desk, { vault: vault(), route: 'type-settings/book' });
  await (await must(button(property(desk, 'Genres'), 'Edit Genres'), 'the Mac: Edit Genres', 6000)).click();
  await (await must(button(property(desk, 'Genres'), 'Delete property…'), 'the Mac: Delete property…')).click();
  const d = await must(dialog(desk, 'Delete property "Genres"?'), 'the Mac: the question');
  assert.ok(flat(await d.innerText()).includes('(Settings › Backups)'), 'the Mac\'s question still names Settings › Backups');
  await button(d, 'Delete from 16 notes').click();
  const st = await must(jobStatus(desk, /^Deleted Genres/), 'the Mac: the status', JOB_MS);
  assert.equal(await button(st, 'Close').count(), 0, 'the Mac: no Close');
  assert.ok(await absent(st, 8000), 'the Mac: the status goes after 5 s');
  await context.close();
});

test('fr_typ_04_ac16_a_later_result_does_not_take_an_undo_away', async ({ page }) => {
  const core = await settings(page);
  const before = await core.files();
  await CHANGES['a property'].go(page);
  await must(jobStatus(page, CHANGES['a property'].status), 'the first status', JOB_MS);
  const between = await core.files();
  await tap(page, button(await askDeleteProperty(page, 'Rating'), 'Delete from 12 notes'), 'Delete from 12 notes');
  const second = await must(jobStatus(page, /^Deleted Rating/), 'the second status', JOB_MS);
  assert.ok(await absent(jobStatus(page, CHANGES['a property'].status), 500), 'one status at a time');
  await tap(page, button(second, 'Undo'), 'Undo of the second');
  await unchanged(core, between, 'Undo of the second', JOB_MS);
  const first = await must(jobStatus(page, CHANGES['a property'].status), 'the first status shows again', JOB_MS);
  await tap(page, button(first, 'Undo'), 'Undo of the first');
  await unchanged(core, before, 'Undo of the first', JOB_MS);
  assert.ok(await absent(jobStatus(page, /Undo|Deleted/), 2000), 'nothing waits any more');
});

test('fr_typ_04_ac16_an_undo_says_which_notes_it_left', async ({ page }) => {
  const core = await settings(page);
  const before = await core.files();
  await CHANGES['a property'].go(page);
  const st = await must(jobStatus(page, CHANGES['a property'].status), 'the status', JOB_MS);
  const now = await core.files();
  const edited = books(before).find((p) => now[p] !== before[p])!;
  await core.setFile(edited, `${now[edited]}\nZ Macu.\n`);
  await tap(page, button(st, 'Undo'), 'Undo');
  const left = await must(jobStatus(page, /^1 note changed since and wasn't undone/), 'the Undo says so', JOB_MS);
  assert.equal(await fileOf(core, edited), `${now[edited]}\nZ Macu.\n`, 'the note keeps what came from outside');
  await sleep(6000); // fixed-wait: the Mac's statuses go after 5 s, this one must stay
  assert.ok(await seen(left, 100), 'it stays until it is closed');
  await tap(page, button(left, 'Show'), 'Show');
  await must(page.getByText(edited.split('/').pop()!.replace(/\.md$/, '')).last(), 'the list names the note');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-17

test('fr_typ_04_ac17_delete_an_empty_property_on_the_phone', async ({ browser }) => {
  for (const [what, sync] of [['complete', COMPLETE()], ['shared', SHARED()], ['the first run isn\'t finished', syncFake({ canRename: false })]] as const) {
    const page = await phonePage(browser);
    const core = await settings(page, { sync });
    const before = await core.files();
    const d = await askDeleteProperty(page, 'ISBN');
    const text = flat(await d.innerText());
    assert.ok(text.includes(what === 'complete' ? 'No book has a value. Only the type definition changes.' : 'No book on this phone has a value. Only the type definition changes.'), `${what}: the question says so: ${text}`);
    await onePatch(core, `${what}: Delete property`, () => tap(page, button(d, 'Delete property'), 'Delete property'));
    assert.equal(await fileOf(core, BOOK), before[BOOK].replace(ISBN_ITEM, ''), `${what}: the item left the type file`);
    await onlyFile(core, before, BOOK, what);
    assert.deepEqual(await callsOf(core, 'value_remove_start'), [], `${what}: no job`);
    await page.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-18

/** AC-18's four controls (Rating's row is open). */
const multiNote = (page: Page): [string, Locator][] => [
  ['Folder in the vault', field(section(page, 'General'), 'Folder in the vault')], ['the switch Review workflow', reviewSwitch(page)],
  ['Delete property…', button(property(page, 'Rating'), 'Delete property…')], ['Delete Book type…', button(section(page, 'Delete type'), 'Delete Book type…')],
];
const JOBS = ['value_remove_start', 'review_switch_start', 'type_delete_start', 'type_delete', 'folder_move_preview', 'type_patch', 'job_confirm'];
async function refused(page: Page, core: SyncHandle, how: string) {
  await openProperty(page, 'Rating');
  const sent = async () => (await core.calls()).filter((c) => JOBS.includes(c.cmd)).map((c) => c.cmd);
  const n = (await sent()).length;
  const lines = main(page).locator('[data-on-mac]');
  for (const [what, loc] of multiNote(page)) {
    const c = await must(loc, `${how}: ${what}`);
    assert.equal(await isDisabled(c), true, `${how}: ${what} is disabled`);
    assert.equal(await description(c), MAC, `${how}: ${what} has the Mac line as its description`);
    await c.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const at = (await rect(c))!;
    const below = (await lines.evaluateAll((es) => es.map((e) => ({ text: ((e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim(), top: e.getBoundingClientRect().top, h: e.getBoundingClientRect().height }))))
      .filter((l) => l.h > 0 && l.text === MAC && l.top >= at.bottom - 1 && l.top <= at.bottom + 120);
    assert.ok(below.length > 0, `${how}: the Mac line is visible below ${what}`);
    await tap(page, c, what);
  }
  await sleep(500); // fixed-wait: a tap on a disabled control may send nothing
  assert.deepEqual((await sent()).slice(n), [], `${how}: taps send nothing`);
  assert.equal(await page.getByRole('dialog').or(page.getByRole('alertdialog')).count(), 0, `${how}: and ask nothing`);
}

test('fr_typ_04_ac18_multi_note_changes_need_every_note', async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await phonePage(browser);
  const core = await settings(page, { sync: SHARED() });
  const before = await core.files();
  await refused(page, core, 'shared storage');
  // everything else works
  await generalWrites(page, core, 'shared storage');
  const sec = await addProperty(page, 'Nakladatel');
  await onePatch(core, 'adding a property', () => tap(page, button(sec, 'Add'), 'Add'));
  await openProperty(page, 'Author');
  await onePatch(core, 'moving a property', () => tap(page, button(property(page, 'Author'), 'Move Author down'), 'Move Author down'));
  await cardHiddenEmbeds(page, core);
  await onlyFile(core, before, BOOK, 'shared storage');
  await page.close();

  // the first run isn't finished, then it is
  const first = await phonePage(browser);
  const c2 = await settings(first, { sync: syncFake({ canRename: false }) });
  await refused(first, c2, 'the first run isn\'t finished');
  await c2.set({ canRename: true });
  for (const [what, loc] of multiNote(first)) {
    assert.equal(await eventually(() => isDisabled(loc), (d) => !d, 3000), false, `${what} becomes enabled when the vault is complete`);
    assert.notEqual(await description(loc), MAC, `${what}: no Mac line any more`);
  }
  assert.equal(await main(first).locator('[data-on-mac]').count(), 0, 'no Mac line on the page');
  await first.close();

  // before sync_state has answered
  const early = await phonePage(browser);
  const c3 = await settings(early, {
    beforeGoto: async () => { await early.addInitScript(() => {
      const w = window as any;
      const h = w.__teggFake?.handlers;
      if (!h) return;
      const answer = h.sync_state;
      const go = new Promise<void>((r) => { w.__answerSync = r; });
      h.sync_state = async (a: unknown) => { await go; return answer(a); };
    }); },
  });
  await refused(early, c3, 'before sync_state has answered');
  await early.evaluate(() => (window as any).__answerSync());
  for (const [what, loc] of multiNote(early)) assert.equal(await eventually(() => isDisabled(loc), (d) => !d, 3000), false, `${what} is enabled after the answer`);
  await early.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-05 AC-11

const typeItem = (page: Page, plural: string) => menuPage(page).getByRole('list', { name: rx('Types') }).getByRole('listitem').filter({ hasText: plural });

test('fr_typ_05_ac11_delete_a_type_on_the_phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await settings(page, { key: 'sbírka', name: 'Sbírka' });
  const d = await askDeleteType(page, 'Sbírka');
  assert.ok(flat(await d.innerText()).includes('No objects use this type.'), 'the question says that no objects use it');
  await tap(page, button(d, 'Delete type'), 'Delete type');
  await routeIs(page, core, 'type/page', 'the page of Page opens');
  assert.equal((await callsOf(core, 'type_delete')).length, 1, 'one type_delete');
  assert.deepEqual(await callsOf(core, 'job_confirm'), [], 'no job');
  assert.equal(await fileOf(core, SBIRKA), undefined, 'the type file is gone');
  await openMenu(page);
  await must(typeItem(page, 'Books'), 'setup: the Types list');
  assert.ok(await absent(typeItem(page, 'Sbírky'), 2000), 'the Menu page no longer lists Sbírky');
  await page.close();

  const full = await phonePage(browser);
  const c2 = await settings(full);
  const before = await c2.files();
  const q = await askDeleteType(full, 'Book');
  const text = flat(await q.innerText());
  assert.ok(text.includes('17 books go to the trash with the type'), `the count: ${text}`);
  assert.ok(text.includes(UNDO_TYPE), `the sentence about Undo: ${text}`);
  noBackups(text, 'the question');
  await tap(full, button(q, 'Delete type and trash 17 books'), 'Delete type and trash 17 books');
  await must(main(full).getByText('This type no longer exists.'), 'the page says that the type is gone', JOB_MS);
  const now = await c2.files();
  for (const p of books(before)) assert.deepEqual([now[p], now[`.trash/${p}`]], [undefined, before[p]], `${p} is in .trash/ with its bytes`);
  assert.equal(now[BOOK], undefined, 'the type file is gone');
  assert.equal(await button(full, 'Open Trash').count(), 0, 'no Open Trash');
  await tap(full, button(main(full), 'Undo'), 'Undo on the page');
  await unchanged(c2, before, 'Undo', JOB_MS);
  await openMenu(full);
  await must(typeItem(full, 'Books'), 'the Menu page lists Books again');
  await full.close();

  const sys = await phonePage(browser);
  await settings(sys, { key: 'page', name: 'Page' });
  await must(section(sys, 'Delete type').getByText('System types can\'t be deleted.'), 'Page: why it can\'t be deleted');
  assert.equal(await section(sys, 'Delete type').getByRole('button').count(), 0, 'Page: no delete button');
  await sys.close();
});

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-19

test('fr_typ_12_ac19_review_and_folder_on_the_phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await phonePage(browser);
  const core = await settings(page);
  const before = await core.files();
  const d = await askReview(page);
  const text = flat(await d.innerText());
  assert.ok(text.includes('Marks 17 books as Reviewed.'), `the count: ${text}`);
  assert.ok(text.includes(UNDO_REVIEW), `the sentence about Undo: ${text}`);
  noBackups(text, 'the question');
  await back(page, 'the question');
  assert.ok(await absent(dialog(page, 'Turn on review for Books?'), 2000), 'Back closes the question');
  await unchanged(core, before, 'Back');
  await tap(page, button(await askReview(page), 'Turn on'), 'Turn on');
  await must(jobStatus(page, 'Review turned on · 17 notes marked Reviewed'), 'the status', JOB_MS);
  const on = await core.files();
  for (const p of books(before)) assert.equal(on[p], append(before[p], 'review: reviewed\n'), `${p}: only review: reviewed is added`);
  assert.equal(on[BOOK], before[BOOK].replace('\nreview: false\n', '\nreview: true\n'), 'the type file has review: true');
  await page.close();

  const p2 = await phonePage(browser);
  const c2 = await start(p2, `note/${VLAK}`);
  const was = await c2.files();
  await needBody(p2, 'Noční vlak');
  await tap(p2, typeChipOf(p2), 'the type chip');
  await routeIs(p2, c2, 'type/book', 'the chip opens the type page');
  await tap(p2, await needCommand(p2, 'type.openSettings'), 'Type settings');
  await onSettings(p2);
  await saveFolder(p2, 'Četba');
  await must(section(p2, 'General').getByText(/Saving moves 17 books from Books\/ here/), 'the line that says how many move, while typing');
  await unchanged(c2, was, 'typing');
  await p2.keyboard.press('Enter');
  await must(jobStatus(p2, 'Moved 17 books · updated links in 1 note'), 'the status', JOB_MS);
  const now = await c2.files();
  for (const p of books(was)) assert.deepEqual([now[p], now[p.replace('Books/', 'Četba/')]], [undefined, was[p]], `${p} moved with its bytes`);
  assert.equal(now[CESTA], was[CESTA].replace('[[Books/Noční vlak]]', '[[Četba/Noční vlak]]'), 'the link by path follows');
  assert.equal(now[BOOK], was[BOOK].replace('\nfolder: Books\n', '\nfolder: Četba\n'), 'the type file has the folder');
  await back(p2, 'the settings');
  await routeIs(p2, c2, 'type/book', 'Back: the type page');
  await back(p2, 'the type page');
  await routeIs(p2, c2, 'note/Četba/Noční vlak.md', 'Back: the note at its new path');
  assert.ok(flat(await (await needBody(p2, 'Noční vlak at its new path')).innerText()).includes('Rozečteno, str. 120.'), 'with its text');
  await p2.close();
});

// ------------------------------------------------------------------------------------------------ the surfaces (AC-28, AC-44)

type Surface = { how: string; open: (page: Page, o: Start) => Promise<Locator> };
const onBook = (act: (page: Page) => Promise<Locator>) => async (page: Page, o: Start) => { await settings(page, o); return act(page); };
const SURFACES: Surface[] = [
  { how: 'the settings with Status open', open: onBook(async (p) => { await openProperty(p, 'Status'); return main(p); }) },
  { how: 'the settings with Author open, in another vault', open: (p, o) => onBook(async (q) => { await openProperty(q, 'Author'); return main(q); })(p, { ...o, sync: SHARED() }) },
  { how: 'a new property', open: onBook(async (p) => { await addProperty(p, 'Nakladatel'); return main(p); }) },
  { how: 'the New type sheet', open: async (p, o) => { await start(p, 'inbox', o); return openNewType(p); } },
  { how: 'the icon picker', open: onBook(async (p) => { await tap(p, await needCommand(p, 'type.changeIcon'), 'Change icon'); return must(picker(p), 'the icon picker'); }) },
  { how: 'the card\'s Add property list', open: onBook(async (p) => { await tap(p, await needCommand(p, 'card.add'), 'Add property'); return must(addPopover(p), 'the list Add property'); }) },
  { how: 'the Type list', open: onBook(async (p) => { const g = await openProperty(p, 'ISBN'); await tap(p, g.getByRole('combobox', { name: rx('Type') }), 'Type'); return listSheet(p, 'Type'); }) },
  { how: 'the Delete property question', open: onBook((p) => askDeleteProperty(p, 'Rating')) },
  { how: 'the review question', open: onBook((p) => askReview(p)) },
  { how: 'the Delete type question', open: onBook((p) => askDeleteType(p, 'Book')) },
];
async function eachSurface(browser: Browser, o: Start, fn: (page: Page, scope: Locator, how: string) => Promise<void>) {
  for (const s of SURFACES) {
    const page = await phonePage(browser);
    await fn(page, await s.open(page, o), s.how);
    await page.close();
  }
}

// ------------------------------------------------------------------------------------------------ FR-UX-04 AC-28

/** What breaks AC-28 in `scope`: small hit areas, small text in fields, controls off the screen or covered, cut and
 *  overlapping texts. Each control is scrolled into view first. */
const touchProblems = (scope: Locator) => scope.first().evaluate((root) => {
  const out: string[] = [];
  const shown = (e: Element) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden' && !e.closest('[inert]'); };
  const nameOf = (e: Element) => `${e.getAttribute('role') ?? e.tagName.toLowerCase()} "${(e.getAttribute('aria-label') ?? (e as HTMLElement).innerText ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)}"`;
  const picture = (e: Element) => !!e.closest('article');
  const sel = 'a[href], button, input, textarea, select, [role="button"], [role="option"], [role="radio"], [role="checkbox"], [role="switch"], [role="combobox"]';
  let n = 0;
  for (const e of [...root.querySelectorAll(sel)].filter((x) => shown(x) && !picture(x))) {
    n++;
    e.scrollIntoView({ block: 'center' });
    const text = e.matches('textarea, input:not([type]), input[type="text"], input[type="search"]');
    if (text && parseFloat(getComputedStyle(e).fontSize) < 16) out.push(`${nameOf(e)}: ${getComputedStyle(e).fontSize} text`);
    const label = e.matches('[role="checkbox"], [role="switch"], input[type="checkbox"]') ? e.closest('label') ?? (e as HTMLInputElement).labels?.[0] ?? null : null;
    const own = e.getBoundingClientRect();
    const boxes = [own, ...(label ? [label.getBoundingClientRect()] : [])];
    const r = { left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) };
    const mine = (t: Element | null) => !!t && (t === e || e.contains(t) || (!!label && label.contains(t)));
    const [cx, cy] = [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
    const [w, h] = [Math.max(48, r.right - r.left), Math.max(48, r.bottom - r.top)];
    if (r.right - r.left < 47.5 || r.bottom - r.top < 47.5) {
      const corners = [[cx - w / 2 + 0.5, cy - h / 2 + 0.5], [cx + w / 2 - 0.5, cy - h / 2 + 0.5], [cx - w / 2 + 0.5, cy + h / 2 - 0.5], [cx + w / 2 - 0.5, cy + h / 2 - 0.5]];
      if (!corners.every(([x, y]) => mine(document.elementFromPoint(x, y)))) out.push(`${nameOf(e)}: hit area ${Math.round(r.right - r.left)} × ${Math.round(r.bottom - r.top)}`);
    }
    if (own.left < -1 || own.right > innerWidth + 1) out.push(`${nameOf(e)}: off the screen (${Math.round(own.left)}…${Math.round(own.right)})`);
    const at = document.elementFromPoint(own.left + own.width / 2, own.top + own.height / 2);
    if (!mine(at)) out.push(`${nameOf(e)}: covered by ${at ? nameOf(at) : 'nothing'}`);
  }
  if (n === 0) out.push('no controls');
  // texts: none cut by its own box, none over another
  const leaves = ([...root.querySelectorAll('*')] as HTMLElement[]).filter((e) => shown(e) && !picture(e) && [...e.childNodes].some((c) => c.nodeType === 3 && (c.textContent ?? '').trim()));
  for (const e of leaves) if (!e.closest('[role="option"][data-icon]') && /(hidden|clip)/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) out.push(`text "${e.innerText.slice(0, 40)}" is cut off`);
  const scrolled = [...root.querySelectorAll('*'), root].some((e) => e !== root && e.scrollHeight > e.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(e).overflowY));
  if (!scrolled) { // text clipped by an inner scroller isn't drawn, so its place says nothing
    const rects = leaves.map((e) => { const g = document.createRange(); g.selectNodeContents(e); return { e, r: g.getBoundingClientRect() }; });
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i], rects[j]];
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue;
      const [x, y] = [Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)];
      if (x > 4 && y > 4) out.push(`text "${a.e.innerText.slice(0, 30)}" lies over "${b.e.innerText.slice(0, 30)}"`);
    }
  }
  return out;
});

test('fr_ux_04_ac28_type_settings_touch_targets', async ({ browser }) => {
  test.setTimeout(480_000);
  for (const size of [FRAME, SMALL] as Size[]) {
    await eachSurface(browser, { viewport: size }, async (page, scope, how) => {
      const what = `${how} at ${size.width} × ${size.height}`;
      assert.deepEqual(await touchProblems(scope), [], what);
      const o = await sidewaysOverflow(page);
      assert.deepEqual([o.scrollWidth, o.offenders], [size.width, []], `${what}: no sideways scroll`);
    });
    // with the keyboard up
    const inView = async (page: Page, f: Locator, top: number, what: string) => {
      await tap(page, f, what);
      await keyboard(page, true);
      await page.setViewportSize({ width: size.width, height: page.viewportSize()!.height });
      const height = page.viewportSize()!.height;
      const r = await eventually(() => rect(f), (x) => !!x && x.top >= top - 1 && x.bottom <= height + 1, 2000);
      assert.ok(r && r.top >= top - 1 && r.bottom <= height + 1, `${what} at ${size.width}: in view with the keyboard up (${JSON.stringify(r)}, ${height} px high)`);
      await keyboard(page, false, size);
    };
    const page = await phonePage(browser);
    await settings(page, { viewport: size });
    const bar = (await rect(appBar(page)))!.bottom;
    await inView(page, field(section(page, 'General'), 'Description'), bar, 'Description');
    await inView(page, field(await openProperty(page, 'ISBN'), 'Description'), bar, 'ISBN\'s Description');
    await page.close();
    const sheet = await phonePage(browser);
    await start(sheet, 'inbox', { viewport: size });
    await inView(sheet, field(await openNewType(sheet), 'Plural name'), 0, 'the sheet\'s Plural name');
    await sheet.close();
  }
});

// ------------------------------------------------------------------------------------------------ FR-UX-03 AC-75

/** `views.tab:<name>` is a tab of the type page, which the phone shows (D-2463). */
const LEFT_OUT = /^(views\.(?!tab:|next$|previous$).*|vault\.addStarterTypes|note\.changeType|job\.undo\..*)$/;
/** The registry on the page shown, once it has `want`. */
async function commandsWith(page: Page, want: string[], how: string): Promise<Set<string>> {
  const got = await eventually(() => registry(page), (s) => want.every((w) => s.has(w)), 3000);
  assert.deepEqual(want.filter((w) => !got.has(w)), [], `${how}: these are commands`);
  assert.deepEqual([...got].filter((id) => LEFT_OUT.test(id)), [], `${how}: what the phone leaves out stays hidden`);
  return got;
}
async function allRegistered(page: Page, scope: Locator, how: string) {
  const ids = await registry(page);
  const example = new Set((await seen(exampleRegion(page), 100)) ? (await controls(page, exampleRegion(page))).map((c) => c.html) : []);
  const list = (await controls(page, scope)).filter((c) => !c.inert && !c.text && c.role !== 'option' && !example.has(c.html));
  assert.ok(list.length > 0, `${how}: has controls`);
  assert.deepEqual(list.filter((c) => !c.command || (!ids.has(c.command) && !ids.has(c.command.split(':')[0]))).map((c) => `${c.role} "${c.name}" → ${c.command ?? '(none)'}`), [], `${how}: every control runs a registered command`);
}

test('fr_ux_03_ac75_type_commands_on_the_phone', async ({ browser }) => {
  test.setTimeout(120_000);
  const none = await phonePage(browser);
  await startSyncPhone(none, { vault: null, wait: 'chooser', sync: syncFake({ account: null, status: 'signedOut', signedIn: false }) });
  assert.ok(!(await registry(none)).has('type.new'), 'without a vault: no type.new');
  await none.close();

  const page = await phonePage(browser);
  const core = await start(page, 'inbox');
  const inbox = await commandsWith(page, ['type.new'], 'the Inbox');
  for (const id of ['type.openSettings', 'type.changeIcon', 'card.add', 'card.reset']) assert.ok(!inbox.has(id), `the Inbox: no ${id}`);
  assert.equal(await runById(page, 'type.new'), 'ok', 'type.new runs');
  await allRegistered(page, await must(newType(page), 'type.new opens the sheet'), 'the sheet New type');
  await back(page, 'the sheet');
  await openMenu(page);
  await tap(page, typeItem(page, 'Books').locator('a, button').first(), 'Books');
  await routeIs(page, core, 'type/book', 'the type page');
  await commandsWith(page, ['type.new', 'type.openSettings'], 'the type page');
  assert.equal(await runById(page, 'type.openSettings'), 'ok', 'type.openSettings runs');
  await onSettings(page);
  await commandsWith(page, ['type.new', 'type.changeIcon', 'card.add', 'card.reset'], 'the settings');
  for (const name of ['Status', 'Author', 'ISBN']) { await openProperty(page, name); await allRegistered(page, main(page), `the settings with ${name} open`); }
  assert.equal(await runById(page, 'type.changeIcon'), 'ok', 'type.changeIcon runs');
  await must(picker(page), 'type.changeIcon opens the icon picker');
  await back(page, 'the picker');
  await onePatch(core, 'setup: another card', () => tap(page, cardRemove(page, 'Tags'), 'Remove Tags from the card'));
  assert.deepEqual((await onePatch(core, 'card.reset', async () => assert.equal(await runById(page, 'card.reset'), 'ok', 'card.reset runs'))).ops, [{ op: 'card', keys: null }], 'card.reset resets the card');
  assert.equal(await runById(page, 'card.add'), 'ok', 'card.add runs');
  await must(addPopover(page), 'card.add opens the list');
  await back(page, 'the list');
  await CHANGES['a property'].go(page);
  await must(jobStatus(page, CHANGES['a property'].status), 'a done job', JOB_MS);
  await commandsWith(page, ['type.new', 'job.status.close'], 'after a job');
  await page.close();

  const undefinedType = await phonePage(browser);
  await startSyncPhone(undefinedType, { route: 'type/recept', sync: COMPLETE() });
  await must(button(undefinedType, 'Create type "recept"'), 'the page of an undefined type', 5000);
  assert.ok(!(await registry(undefinedType)).has('type.openSettings'), 'an undefined type: no type.openSettings');
  await undefinedType.close();
});

// ------------------------------------------------------------------------------------------------ FR-UX-05 AC-49

test('fr_ux_05_ac49_type_settings_in_both_themes', async ({ browser }) => {
  test.setTimeout(480_000);
  for (const theme of ['light', 'dark'] as const) {
    const check = async (page: Page, how: string) => {
      assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), theme, `${how}: the ${theme} theme`);
      assert.deepEqual(await axeContrast(page), [], `${theme}, ${how}: axe color-contrast reports no violation`);
      if (theme === 'dark') assert.deepEqual(await colourLeaks(page, 'dark'), [], `dark, ${how}: no light colour (FR-UX-05 AC-5)`);
    };
    await eachSurface(browser, { uiState: ui({ theme }) }, (page, _scope, how) => check(page, how));
    const page = await phonePage(browser);
    await settings(page, { uiState: ui({ theme }) });
    await CHANGES['a type'].go(page);
    await must(jobStatus(page, CHANGES['a type'].status), 'the status', JOB_MS);
    await check(page, 'the deleted type with its status');
    await page.close();
  }
});
