// Slice NH, part two (NH-2), L5 (WebKit + fake core, 1440 × 900): docs/acceptance/note-header.md RA37 on the Mac
// - FR-TYP-08 AC-16 (the tags row under the title), AC-17 (editing tags there), AC-18 (no Tags, Created, Modified rows),
//   AC-19 (the dates at the end of the `More` menu), AC-20 (keyboard);
// - FR-TYP-17 AC-5 (hiding doesn't apply to the three).
// Contract docs/contracts/note-header.md §2. The phone is app/webkit/phone_note_tags.ac.test.ts, the row model and the
// date text app/test/note_header.ac.test.ts.
// Red-test readings (reported):
// - Neplatná hlavička's header can't be read, so the note has no tags and shows no `group` `Tags`; "read-only with tags"
//   is a note in `.trash/` and a note whose merge waits for an answer (RA37 "Read-only note").
// - AC-16 "left-aligned with the title" compares the first control's left edge with the left edge of the title's text.
// - AC-17 "⌫ on the focused chip": the focus is on the chip's link.
// - AC-20 doesn't say whether `Remove tag <name>` is a Tab stop of its own, so those stops are skipped.
// - Times are compared with every white space as a plain space (Intl writes U+202F before AM and PM).
// Written from the ACs and the contract only (D-61). Synthetic fixtures only (D-50, D-62). Every lookup goes through
// `must`/`seen` and node:assert, so a missing element is an AssertionError (TS-I1).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { setPreviewMode, type FakeVault, type UiStateDto } from '../ui/test/fake-core';
import { cardsVault, P as CP } from './cards-helpers';
import { focused, mainName, mustBeDraft, mustBeOn, start, type StartOptions } from './helpers';
import { R, sourceRegion, openAt, toFormattedButton, toSourceButton, propsRegion } from './read-helpers';
import { tagHeading } from './tags-helpers';
import {
  P, append, callsOf, description, eventually, fileWhen, gotoSettings, main, moreButton, moreMenu, must, nonReadCalls, original, otherProps,
  props, section, seen, sleep, swap, typeFile, typesVault, writtenOutside, type FakeCoreHandle,
} from './types-helpers';

test.use({ timezoneId: 'Europe/Prague', locale: 'en-US' });

/** AC-19's clock: 2026-10-20 09:30 in Prague. */
const NOW = '2026-10-20T09:30:00+02:00';
const KOS = '.trash/Pages/Stará cesta.md';
const KOS_BEZ = '.trash/Pages/Starý lístek.md';
const trashed = (title: string, n: string, tags: string) =>
  `---\nid: 01JB0T0000000000000000N${n}\ntype: page\ntitle: ${title}\n${tags}created: 2026-09-10T08:00:00+02:00\nmodified: 2026-09-11T18:05:00+02:00\n---\nText v koši.\n`;
/** One-line text; WebKit's Intl joins a medium date and a time with ` at `, Node's with `, `: both read the same. */
const flat = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').replace(/(\d{4}),? at (?=\d)/, '$1, ').trim().normalize('NFC');

// ------------------------------------------------------------------------------------------------ helpers (contract §2.1, §2.3)

const tagsRow = (page: Page) => main(page).locator('[role="group"][aria-label="Tags"][data-note-tags]');
const anyTagsGroup = (page: Page) => page.getByRole('group', { name: 'Tags', exact: true });
const chip = (page: Page, name: string) => tagsRow(page).locator('[data-tag-chip]').filter({ has: page.getByRole('link', { name: `#${name}`, exact: true }) });
const chipLink = (page: Page, name: string) => tagsRow(page).getByRole('link', { name: `#${name}`, exact: true });
const removeBtn = (page: Page, name: string) => tagsRow(page).getByRole('button', { name: `Remove tag ${name}`, exact: true });
const addBtn = (page: Page, name: 'Add tag' | 'Add tags' = 'Add tag') => tagsRow(page).getByRole('button', { name, exact: true });
const tagField = (page: Page) => page.getByRole('combobox', { name: 'Tag', exact: true });
const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Tag suggestions', exact: true });
const titleField = (page: Page) => page.getByRole('textbox', { name: 'Title', exact: true });
const editorBody = (page: Page) => page.getByRole('textbox', { name: 'Note body', exact: true });

/** The row's links and buttons in document order, by accessible name. */
const controlsOf = (page: Page): Promise<string[]> => tagsRow(page).first().evaluate((g) =>
  ([...g.querySelectorAll('a, button, [role="link"], [role="button"]')] as HTMLElement[]).map((e) => (e.getAttribute('aria-label') ?? e.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC')));
async function needRow(page: Page, what: string): Promise<Locator> {
  const row = await must(tagsRow(page), `${what}: the group "Tags" under the title ([data-note-tags], RA37)`, 5000);
  assert.equal(await anyTagsGroup(page).count(), 1, `${what}: at most one group "Tags" on the page`);
  return row;
}
/** No `group` `Tags` on the page, once its title or text is shown. */
async function noRow(page: Page, what: string) {
  await sleep(300);
  assert.equal(await tagsRow(page).count(), 0, `${what}: no tags row`);
  assert.equal(await anyTagsGroup(page).count(), 0, `${what}: no group "Tags"`);
}

type Go = StartOptions & { vault?: FakeVault; region?: string; now?: string; dateTime?: unknown };
/** Starts on `route`, at `now`, with the previews off (D-943: a click on a chip opens its page). */
async function go(page: Page, route: string, o: Go = {}): Promise<FakeCoreHandle> {
  await page.addInitScript(([r, g]) => { const w = window as any; w.__TEGG_ROUTE__ = r; w.__TEGG_REGION__ = g; }, [route.normalize('NFC'), o.region ?? 'en-US']);
  await page.clock.setFixedTime(new Date(o.now ?? NOW));
  const uiState = {
    version: 1, theme: 'light', sidebarOpen: true, rightPanel: { open: false, tab: 'backlinks' }, propertiesOpen: true, preview: { mode: 'off', hoverDelay: 1000 },
    ...(o.dateTime ? { dateTime: o.dateTime } : {}),
  } as unknown as UiStateDto;
  return start(page, { ...setPreviewMode('off', { uiState }), vault: o.vault ?? typesVault(), last: null, ...o });
}
async function goNote(page: Page, path: string, o: Go = {}): Promise<FakeCoreHandle> {
  const core = await go(page, `note/${path}`, o);
  const title = /^title: (.*)$/m.exec((o.vault ?? typesVault()).files[path.normalize('NFC')] ?? '')?.[1];
  if (title && !title.startsWith('"')) await mustBeOn(page, title, `note/${path}`, 8000);
  return core;
}
/** `text` with `modified:` set to the clock. */
const stamped = (text: string, at = NOW) => swap(text, /^modified: .*$/m.exec(text)![0], `modified: ${at}`);
const TAGS = 'tags: [finance, q4]\n';

/** Runs `act` and asserts it is exactly one `note_write` of `path`, with the note's version as base and these bytes. */
async function oneWrite(core: FakeCoreHandle, path: string, want: string, what: string, act: () => Promise<void>) {
  const n = (await callsOf(core, 'note_write')).length;
  const base = await core.version(path.normalize('NFC'));
  await act();
  await eventually(() => callsOf(core, 'note_write'), (c) => c.length > n, 2500);
  await sleep(1200);
  const got = (await callsOf(core, 'note_write')).slice(n);
  assert.equal(got.length, 1, `${what}: exactly one note_write`);
  assert.equal((got[0].args as any).path.normalize('NFC'), path.normalize('NFC'), `${what}: of the note`);
  assert.deepEqual((got[0].args as any).base, base, `${what}: with the note's version as base`);
  assert.equal((await core.files())[path.normalize('NFC')], want, `${what}: only the tags entry and modified change`);
}
async function noWrite(core: FakeCoreHandle, what: string, act: () => Promise<void>) {
  const n = (await nonReadCalls(core)).length;
  await act();
  await sleep(1300);
  assert.deepEqual((await nonReadCalls(core)).slice(n), [], `${what}: writes nothing`);
}
async function openField(page: Page, name: 'Add tag' | 'Add tags' = 'Add tag'): Promise<Locator> {
  if (await seen(tagField(page), 200)) return tagField(page).first();
  await (await must(addBtn(page, name), `the button "${name}"`)).click();
  await must(suggestions(page), 'the listbox "Tag suggestions"');
  return must(tagField(page), 'the combobox "Tag"');
}
async function addTyped(page: Page, text: string, name: 'Add tag' | 'Add tags' = 'Add tag') {
  const f = await openField(page, name);
  await f.fill(text);
  await page.keyboard.press('Enter');
}
async function closeField(page: Page) {
  if (await seen(tagField(page), 200)) await page.keyboard.press('Escape');
}
/** What holds the focus: the chip's tag when it is inside one, else the label. */
const focusAt = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body) return 'body';
  const c = a.closest('[data-tag-chip]');
  return (c ? `chip ${c.querySelector('a, [role="link"]')?.textContent ?? ''}` : (a.getAttribute('aria-label') ?? a.textContent ?? '')).replace(/\s+/g, ' ').trim().normalize('NFC');
});
const focusIs = (page: Page, want: string) => eventually(() => focusAt(page), (f) => f === want, 1500);

/** The left edge of the title's text (its box's content edge in a form field). */
const titleLeft = (page: Page) => titleField(page).first().evaluate((e) => {
  if (!(e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement)) {
    const r = document.createRange();
    r.selectNodeContents(e);
    const b = r.getClientRects()[0];
    if (b) return b.left;
  }
  const s = getComputedStyle(e);
  return e.getBoundingClientRect().left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
});
const box = async (loc: Locator, what: string) => {
  const b = await (await must(loc, what)).boundingBox();
  assert.ok(b, `${what} has a box`);
  return b!;
};

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-16

test('fr_typ_08_ac16_tags_row_under_the_title', async ({ page }) => {
  const vault = typesVault((f) => { f[P.porada] = swap(f[P.porada], 'Úkoly rozdělí Jana.\n', 'Úkoly rozdělí Jana, štítek #schůze je v textu.\n'); });
  const core = await goNote(page, P.porada, { vault });
  const row = await needRow(page, 'Porada');
  assert.deepEqual((await controlsOf(page)).filter((n) => !n.startsWith('Remove tag ')), ['#finance', '#q4', 'Add tag'], 'the chips in file order, then Add tag');
  assert.deepEqual((await controlsOf(page)).filter((n) => n.startsWith('Remove tag ')), ['Remove tag finance', 'Remove tag q4'], 'each chip holds its Remove tag button');
  const [t, r, p] = [await box(titleField(page), 'the title'), await box(row, 'the tags row'), await box(props(page), 'the properties')];
  assert.ok(r.y >= t.y + t.height - 1 && r.y + r.height <= p.y + 1, `below the title and above the properties (title ${t.y}+${t.height}, row ${r.y}+${r.height}, properties ${p.y})`);
  const first = await box(chip(page, 'finance'), 'the chip #finance');
  const left = await titleLeft(page);
  assert.ok(Math.abs(first.x - left) <= 2, `left-aligned with the title (± 2 px): chip ${first.x}, title ${left}`);
  assert.equal(await chipLink(page, 'schůze').count(), 0, 'an inline #tag isn\'t in the row (D-229)');
  assert.ok((await editorBody(page).innerText()).includes('#schůze'), 'and stays in the text');
  await chipLink(page, 'finance').click();
  await must(tagHeading(page, 'finance'), 'the chip opens its tag\'s page', 5000);
  await page.keyboard.press('Meta+BracketLeft');
  await mustBeOn(page, '2026-10-07 Porada', 'Back to Porada');
  await needRow(page, 'Porada again');
  assert.deepEqual(await nonReadCalls(core), [], 'opening the note, the chip\'s page and back writes nothing');

  const p2 = await page.context().newPage();
  const c2 = await goNote(p2, P.obycejna);
  await needRow(p2, 'Obyčejná stránka');
  assert.deepEqual(await controlsOf(p2), ['Add tags'], 'without tags: one button');
  assert.equal(flat(await addBtn(p2, 'Add tags').innerText()), 'Add tags', 'with visible text');
  assert.deepEqual(await nonReadCalls(c2), [], 'opening writes nothing');
});

test('fr_typ_08_ac16_tags_row_under_the_title_on_every_object_with_a_file', async ({ page }) => {
  // the written Daily Note
  const core = await go(page, 'daily/2026-10-07');
  await must(editorBody(page), 'the Daily Note 2026-10-07', 8000);
  await needRow(page, 'Daily Note 2026-10-07');
  assert.deepEqual(await controlsOf(page), ['Add tags'], 'the Daily Note has no tags');
  assert.deepEqual(await nonReadCalls(core), [], 'opening it writes nothing');
  // an image and a PDF: the row stands above the file itself
  for (const [path, want, media] of [[CP.vyhlidka, ['Add tags'], 'img'], [CP.pravidla, ['#tábor', 'Remove tag tábor', 'Add tag'], null]] as const) {
    const p = await page.context().newPage();
    const c = await goNote(p, path, { vault: cardsVault(), now: '2026-11-19T10:00:00+01:00' });
    const r = await box(await needRow(p, path), `${path}: the tags row`);
    assert.deepEqual(await controlsOf(p), [...want], `${path}: the row's controls`);
    if (media) {
      const m = await box(main(p).getByRole(media, { name: /Vyhlídka/ }).first(), `${path}: the image`);
      assert.ok(r.y + r.height <= m.y + 1, 'the row is above the image');
    }
    assert.deepEqual(await nonReadCalls(c), [], `${path}: opening writes nothing`);
    await p.close();
  }
  // a new unsaved object: above its `Not saved yet…` line
  const d = await page.context().newPage();
  const cd = await go(d, 'new/page');
  await mustBeDraft(d, 'new/page', 8000);
  const r = await box(await needRow(d, 'new/page'), 'new/page: the tags row');
  assert.deepEqual(await controlsOf(d), ['Add tags'], 'new/page: Add tags');
  const note = await box(main(d).getByText('Not saved yet. Start typing to create this note.', { exact: true }), 'the Not saved yet line');
  const t = await box(titleField(d), 'the draft\'s title');
  assert.ok(r.y >= t.y + t.height - 1 && r.y + r.height <= note.y + 1, 'below the title and above the Not saved yet line');
  assert.deepEqual(await nonReadCalls(cd), [], 'opening the draft writes nothing');
});

test('fr_typ_08_ac16_tags_row_under_the_title_not_on_a_day_without_a_file', async ({ page }) => {
  const core = await go(page, 'daily/2026-10-15');
  await must(editorBody(page), 'daily/2026-10-15', 8000);
  await noRow(page, 'a day without a file');
  await editorBody(page).click();
  await page.keyboard.type('Večer přijede Žofie.');
  await fileWhen(core, 'Daily/2026-10-15.md', (t) => !!t?.includes('Žofie'), 4000);
  await needRow(page, 'after the first typed text and its save');
  assert.deepEqual(await controlsOf(page), ['Add tags'], 'with Add tags');
  assert.ok((await editorBody(page).innerText()).includes('Večer přijede Žofie.'), 'the typed text stays');
});

test('fr_typ_08_ac16_tags_row_under_the_title_read_only', async ({ page }) => {
  // a note in .trash/ with tags: the chips without × and +
  const vault = () => typesVault((f) => { f[KOS] = trashed('Stará cesta', '101', 'tags: [cesty, léto]\n'); f[KOS_BEZ] = trashed('Starý lístek', '102', ''); });
  const core = await go(page, `note/${KOS}`, { vault: vault() });
  await must(main(page).getByText('Text v koši.'), 'the trashed note', 8000);
  await needRow(page, 'a trashed note with tags');
  assert.deepEqual(await controlsOf(page), ['#cesty', '#léto'], 'the chips without × and without +');
  assert.deepEqual(await nonReadCalls(core), [], 'nothing written');
  for (const [path, text] of [[KOS_BEZ, 'Text v koši.'], [P.neplatna, 'Tělo s chybnou hlavičkou.']] as const) {
    const p = await page.context().newPage();
    const c = await go(p, `note/${path}`, { vault: vault() });
    await must(main(p).getByText(text), path, 8000);
    await noRow(p, `${path} (read-only, no tags)`);
    assert.deepEqual(await nonReadCalls(c), [], `${path}: nothing written`);
    await p.close();
  }
  // a note whose merge waits for an answer
  const m = await page.context().newPage();
  const cm = await goNote(m, P.porada);
  await needRow(m, 'Porada');
  await cm.setFile(P.porada, swap(original(P.porada), 'nálada: dobrá', 'nálada: skvělá'), { silent: true });
  await editorBody(m).click();
  await m.keyboard.type('x');
  await must(m.getByRole('dialog', { name: 'Note changed outside Tegg', exact: true }), 'the merge dialog', 4000);
  const left = await eventually(() => controlsOf(m), (c) => c.length === 2, 1500);
  assert.deepEqual(left, ['#finance', '#q4'], 'while the merge waits: the chips without × and without +');
});

test('fr_typ_08_ac16_tags_row_under_the_title_not_with_the_source_shown', async ({ page }) => {
  await goNote(page, P.porada);
  await needRow(page, 'Porada');
  await (await must(toSourceButton(page), 'Show Markdown source')).click();
  await must(sourceRegion(page), 'the Markdown source');
  await noRow(page, 'with the Markdown source shown');
  await (await must(toFormattedButton(page), 'Show formatted note')).click();
  await needRow(page, 'back in the formatted note');
});

/** Whether `Remove tag <name>` is drawn: shown, with a box, and no ancestor up to its chip is faded out. */
const drawn = (page: Page, name: string) => removeBtn(page, name).first().evaluate((e) => {
  const r = e.getBoundingClientRect();
  let o = 1;
  for (let x: Element | null = e; x; x = x.hasAttribute('data-tag-chip') ? null : x.parentElement) o *= parseFloat(getComputedStyle(x).opacity);
  const s = getComputedStyle(e);
  return r.width >= 8 && r.height >= 8 && o > 0.5 && s.visibility === 'visible' && s.clipPath === 'none' && s.color !== 'rgba(0, 0, 0, 0)';
});

test('fr_typ_08_ac16_tags_row_under_the_title_remove_shown_on_hover_and_focus', async ({ page }) => {
  await goNote(page, P.porada);
  await needRow(page, 'Porada');
  await page.mouse.move(2, 2);
  await titleField(page).focus();
  for (const n of ['finance', 'q4']) {
    assert.equal(await removeBtn(page, n).count(), 1, `Remove tag ${n} is in the accessibility tree`);
    assert.equal(await eventually(() => drawn(page, n), (v) => !v, 1000), false, `Remove tag ${n} isn't drawn at rest`);
  }
  const b = await box(chipLink(page, 'finance'), '#finance');
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  assert.equal(await eventually(() => drawn(page, 'finance'), (v) => v, 1000), true, 'drawn while the pointer is on the chip');
  assert.equal(await drawn(page, 'q4'), false, 'only on that chip');
  await page.mouse.move(2, 2);
  await chipLink(page, 'q4').focus();
  assert.equal(await eventually(() => drawn(page, 'q4'), (v) => v, 1000), true, 'drawn while the focus is in the chip');
  assert.equal(await eventually(() => drawn(page, 'finance'), (v) => !v, 1000), false, 'and no longer on the chip the pointer left');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-17

test('fr_typ_08_ac17_editing_tags_under_the_title_adding', async ({ page }) => {
  const core = await goNote(page, P.porada);
  await needRow(page, 'Porada');
  const withTags = (tags: string) => stamped(swap(original(P.porada), TAGS, `tags: [${tags}]\n`));
  await oneWrite(core, P.porada, withTags('finance, q4, rozpočet'), 'adding rozpočet by typing', () => addTyped(page, 'rozpočet'));
  await must(chipLink(page, 'rozpočet'), 'the chip #rozpočet');
  for (const [typed, what] of [['FINANCE', 'another case'], ['rozpočet'.normalize('NFD'), 'NFD'], ['#q4', 'with #']] as const) {
    await noWrite(core, `a tag already there (${what})`, () => addTyped(page, typed));
    await closeField(page);
  }
  assert.deepEqual((await controlsOf(page)).filter((n) => n.startsWith('#')), ['#finance', '#q4', '#rozpočet'], 'no chip twice');
  await oneWrite(core, P.porada, withTags('finance, q4, rozpočet, dílna'), 'Create tag "dílna", typed with #', async () => {
    const f = await openField(page);
    await f.fill('#dílna');
    await (await must(suggestions(page).getByRole('option', { name: 'Create tag "dílna"' }), 'the option Create tag "dílna" (# dropped)')).click();
  });
  assert.deepEqual(await writtenOutside(core, [P.porada]), [], 'no other file is written');
});

test('fr_typ_08_ac17_editing_tags_under_the_title_on_a_note_without_tags', async ({ page }) => {
  const core = await goNote(page, P.obycejna);
  await needRow(page, 'Obyčejná stránka');
  const withTags = (...tags: string[]) => stamped(append(original(P.obycejna), `tags:\n${tags.map((t) => `  - ${t}\n`).join('')}`));
  await oneWrite(core, P.obycejna, withTags('finance'), 'choosing the suggestion finance', async () => {
    const f = await openField(page, 'Add tags');
    await f.fill('fin');
    await (await must(suggestions(page).getByRole('option').filter({ hasText: /^#?finance/ }), 'the suggestion finance')).click();
  });
  await closeField(page);
  assert.equal(await addBtn(page, 'Add tags').count(), 0, 'with a tag the button is Add tag');
  await oneWrite(core, P.obycejna, withTags('finance', 'rozpočet'), 'a second tag', () => addTyped(page, 'rozpočet'));
});

test('fr_typ_08_ac17_editing_tags_under_the_title_removing', async ({ page }) => {
  const four = (tags: string) => swap(original(P.porada), TAGS, tags);
  const core = await goNote(page, P.porada, { vault: typesVault((f) => { f[P.porada] = four('tags: [finance, q4, rozpočet, dílna]\n'); }) });
  await needRow(page, 'Porada');
  await oneWrite(core, P.porada, stamped(four('tags: [finance, rozpočet, dílna]\n')), '× of q4', async () => {
    await chipLink(page, 'q4').hover();
    await (await must(removeBtn(page, 'q4'), 'Remove tag q4')).click();
  });
  assert.equal(await focusIs(page, 'chip #rozpočet'), 'chip #rozpočet', 'the focus goes to the next chip');
  await oneWrite(core, P.porada, stamped(four('tags: [finance, dílna]\n')), '⌫ on the focused chip rozpočet', async () => {
    await chipLink(page, 'rozpočet').focus();
    await page.keyboard.press('Backspace');
  });
  assert.equal(await focusIs(page, 'chip #dílna'), 'chip #dílna', 'the next chip has the focus');
  await oneWrite(core, P.porada, stamped(four('tags: [finance]\n')), '⌫ on the last chip', async () => {
    await chipLink(page, 'dílna').focus();
    await page.keyboard.press('Backspace');
  });
  assert.equal(await focusIs(page, 'Add tag'), 'Add tag', 'without a next chip: Add tag');
  await oneWrite(core, P.porada, stamped(four('')), 'removing the last tag removes the key', async () => {
    await chipLink(page, 'finance').hover();
    await removeBtn(page, 'finance').click();
  });
  assert.deepEqual(await controlsOf(page), ['Add tags'], 'then the one chip Add tags');
  assert.equal(await focusIs(page, 'Add tags'), 'Add tags', 'with the focus, not the page\'s start');
});

test('fr_typ_08_ac17_editing_tags_under_the_title_esc_closes_the_field', async ({ page }) => {
  const core = await goNote(page, P.porada);
  await needRow(page, 'Porada');
  for (const typed of ['', 'nedokonč']) {
    await noWrite(core, `Esc with ${JSON.stringify(typed)} typed`, async () => {
      const f = await openField(page);
      await f.fill(typed);
      await page.keyboard.press('Escape');
      assert.equal(await eventually(() => tagField(page).count(), (n) => n === 0, 1500), 0, 'the field is closed');
      assert.equal(await focusIs(page, 'Add tag'), 'Add tag', 'the focus is back on Add tag');
    });
  }
  assert.deepEqual((await controlsOf(page)).filter((n) => n.startsWith('#')), ['#finance', '#q4'], 'the tags are unchanged');
});

test('fr_typ_08_ac17_editing_tags_under_the_title_before_the_first_save', async ({ page }) => {
  const core = await go(page, 'new/page');
  await mustBeDraft(page, 'new/page', 8000);
  await needRow(page, 'new/page');
  const files = Object.keys(await core.files());
  await addTyped(page, 'dílna', 'Add tags');
  await must(chipLink(page, 'dílna'), 'the chip #dílna');
  // D-522: a property change is the first write of a new object
  const made = await eventually(async () => Object.entries(await core.files()).filter(([k]) => !files.includes(k)), (m) => m.length > 0, 4000);
  assert.equal(made.length, 1, 'the tag creates one file');
  assert.match(made[0][1], /^tags:(?: \[dílna\]|\n {2}- dílna)$/m, 'which holds the tag');
  assert.equal([...made[0][1].matchAll(/dílna/g)].length, 1, 'once');
  await sleep(1300);
  assert.deepEqual(await core.writesTo(), [made[0][0]], 'and that save is the only write');
});

test('fr_typ_08_ac17_editing_tags_under_the_title_with_a_body_edit_and_a_conflict', async ({ page }) => {
  const core = await goNote(page, P.porada);
  await needRow(page, 'Porada');
  const both = stamped(swap(swap(original(P.porada), TAGS, 'tags: [finance]\n'), 'Úkoly rozdělí Jana.', 'Úkoly rozdělí Jana.!'));
  await oneWrite(core, P.porada, both, 'a body edit and a tag edit within 1 s', async () => {
    await editorBody(page).click();
    await page.keyboard.press('Meta+ArrowDown');
    await page.keyboard.type('!');
    await chipLink(page, 'q4').focus();
    await page.keyboard.press('Backspace');
  });
  const theirs = swap(both, 'nálada: dobrá', 'nálada: skvělá');
  await core.setFile(P.porada, theirs, { silent: true });
  await chipLink(page, 'finance').focus();
  await page.keyboard.press('Backspace');
  await must(page.getByRole('dialog', { name: 'Note changed outside Tegg', exact: true }), 'the merge dialog (D-176)', 4000);
  assert.equal((await core.files())[P.porada.normalize('NFC')], theirs, 'the change on disk is never overwritten (NFR-REL-02)');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-18

const GONE = ['Tags', 'Created', 'Modified'];
/** The shown text of `loc`, one trimmed line per rendered text node. */
const linesOf = (loc: Locator): Promise<string[]> => loc.first().evaluate((r) => {
  const out: string[] = [];
  const w = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC');
    if (t && (n.parentElement?.getClientRects().length ?? 0) > 0) out.push(t);
  }
  return out;
});

test('fr_typ_08_ac18_no_rows_for_tags_and_dates', async ({ page }) => {
  const core = await goNote(page, P.porada);
  const region = await must(props(page), 'the region Properties');
  await must(region.getByRole('textbox', { name: 'Místo', exact: true }), 'the Místo row');
  const lines = await linesOf(region);
  assert.deepEqual(lines.filter((l) => GONE.includes(l)), [], 'no Tags, Created or Modified row');
  assert.equal(await region.getByRole('link', { name: '#finance' }).count(), 0, 'no tag chip in the properties');
  const order = ['Datum', 'Začátek', 'Účastníci', 'Projekt', 'Místo', 'Aliases', 'Source'];
  assert.deepEqual(lines.filter((l) => order.includes(l)), order, 'all other rows keep their order');
  const btn = await must(otherProps(page), 'Other properties (n)');
  assert.equal(flat(await btn.innerText()), 'Other properties (1)', 'only nálada is counted');
  await btn.click();
  const list = await must(page.getByRole('list', { name: 'Other properties' }), 'the list Other properties');
  assert.ok((await linesOf(list)).includes('nálada'), 'nálada is listed');
  assert.deepEqual((await linesOf(list)).filter((l) => /^(tags|created|modified)$/i.test(l)), [], 'Tags, Created and Modified aren\'t');
  assert.deepEqual(await nonReadCalls(core), [], 'nothing written');
});

test('fr_typ_08_ac18_no_rows_for_tags_and_dates_in_the_read_view', async ({ page }) => {
  await page.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; }); // D-215
  await openAt(page, R.vlastnosti);
  const strip = await must(propsRegion(page), 'Vlastnosti: the region Properties');
  const lines = await linesOf(strip);
  assert.ok(lines.includes('Aliases') && lines.includes('Source') && lines.includes('stav'), `the other rows are shown: ${lines.join(' | ')}`);
  assert.deepEqual(lines.filter((l) => GONE.includes(l)), [], 'no Tags, Created or Modified row');
  assert.equal(await strip.getByRole('link', { name: '#projekt' }).count(), 0, 'no tag chip in the strip');
  const p = await page.context().newPage();
  await p.addInitScript(() => { const w = window as any; w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), readView: true }; });
  await openAt(p, R.jenSys);
  await must(p.getByRole('article', { name: 'Jen systémové', exact: true }), 'Jen systémové', 5000);
  await sleep(300);
  assert.equal(await propsRegion(p).count(), 0, 'Jen systémové has no region Properties');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-19

const dates = (page: Page) => moreMenu(page).locator('[data-note-dates]');
const dateLine = (page: Page, k: 'created' | 'modified') => dates(page).locator(`[data-note-date="${k}"]`);
const dateValue = async (page: Page, k: 'created' | 'modified') => flat(await (await must(dateLine(page, k).locator('[data-note-date-value]'), `the ${k} line's value`)).innerText());
/** The menu's items, separators and dates in document order. */
const entriesOf = (page: Page): Promise<string[]> => moreMenu(page).first().evaluate((m) =>
  ([...m.querySelectorAll('[role^="menuitem"], [role="separator"], hr, [data-note-dates]')] as HTMLElement[])
    .map((e) => (e.hasAttribute('data-note-dates') ? 'dates' : /^menuitem/.test(e.getAttribute('role') ?? '') ? 'item' : 'separator')));
async function openMore(page: Page) {
  await (await must(moreButton(page), 'the button More')).click();
  await must(moreMenu(page), 'the menu More');
}
/** The element the menu's keyboard focus is on: the focused one, or its `aria-activedescendant`. */
const menuFocus = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  const e = (a?.getAttribute('aria-activedescendant') ? document.getElementById(a.getAttribute('aria-activedescendant')!) : a) as HTMLElement | null;
  return { role: e?.getAttribute('role') ?? '', name: (e?.getAttribute('aria-label') ?? e?.textContent ?? '').replace(/\s+/g, ' ').trim(), inDates: !!e?.closest('[data-note-dates]') };
});

test('fr_typ_08_ac19_dates_in_the_more_menu', async ({ page }) => {
  const core = await goNote(page, P.obycejna);
  await openMore(page);
  await must(dates(page), 'the dates at the end of the menu ([data-note-dates])');
  assert.deepEqual((await entriesOf(page)).slice(-3), ['item', 'separator', 'dates'], 'the menu ends with a separator and the dates');
  assert.deepEqual(await dates(page).locator('[data-note-date]').evaluateAll((es) => es.map((e) => e.getAttribute('data-note-date'))), ['created', 'modified'], 'Created, then Modified');
  assert.equal(flat(await dateLine(page, 'created').innerText()), 'Created Sep 10, 2026, 8:00 AM', 'the Created line');
  assert.equal(flat(await dateLine(page, 'modified').innerText()), 'Modified Sep 10, 2026, 8:00 AM', 'the Modified line');
  // not items, not focusable
  assert.equal(await dates(page).locator('[role^="menuitem"], a, button, [tabindex]').count(), 0, 'the dates hold no item and nothing focusable');
  const items = (await entriesOf(page)).filter((e) => e === 'item').length;
  for (const key of ['ArrowDown', 'ArrowUp']) {
    for (let i = 0; i <= items + 1; i++) {
      await page.keyboard.press(key);
      const f = await menuFocus(page);
      assert.ok(/^menuitem/.test(f.role) && !f.inDates, `${key} ${i + 1}: the focus is on an item, not on the dates (${JSON.stringify(f)})`);
    }
  }
  // a click does nothing
  for (const k of ['created', 'modified'] as const) {
    await dateLine(page, k).click();
    await sleep(200);
    assert.ok(await seen(moreMenu(page), 300), `a click on ${k} keeps the menu open`);
    assert.equal(await mainName(page), 'Obyčejná stránka', `a click on ${k} does nothing`);
  }
  // the menu's description
  const d = flat(await description(moreMenu(page)));
  for (const part of ['Created', 'Sep 10, 2026, 8:00 AM', 'Modified']) assert.ok(d.includes(part), `the menu's description holds ${part}: ${JSON.stringify(d)}`);
  assert.deepEqual(await nonReadCalls(core), [], 'opening the menu writes nothing');
  // after a saved edit, without reopening the note
  await page.keyboard.press('Escape');
  const src = await must(props(page).getByRole('textbox', { name: 'Source', exact: true }), 'the Source row');
  await src.fill('Kniha výletů');
  await src.press('Enter');
  await fileWhen(core, P.obycejna, (t) => !!t?.includes('source: Kniha výletů'), 3000);
  await openMore(page);
  assert.equal(await eventually(() => dateValue(page, 'modified'), (v) => v.startsWith('Today'), 1500), 'Today, 9:30 AM', 'Modified after the save');
  assert.equal(await dateValue(page, 'created'), 'Sep 10, 2026, 8:00 AM', 'Created is unchanged');
});

test('fr_typ_08_ac19_dates_in_the_more_menu_missing_and_odd_values', async ({ page }) => {
  const created = 'created: 2026-09-10T08:00:00+02:00\n';
  const at = async (p: Page, path: string, vault: FakeVault) => { const c = await goNote(p, path, { vault }); await openMore(p); return c; };
  await at(page, P.obycejna, typesVault((f) => { f[P.obycejna] = swap(f[P.obycejna], created, ''); }));
  assert.equal(await dateValue(page, 'modified'), 'Sep 10, 2026, 8:00 AM', 'Modified is shown');
  assert.equal(await dateLine(page, 'created').count(), 0, 'without created: no Created line');
  const p2 = await page.context().newPage();
  const c2 = await at(p2, P.obycejna, typesVault((f) => { f[P.obycejna] = swap(f[P.obycejna], created, 'created: včera\n'); }));
  assert.equal(await dateValue(p2, 'created'), 'včera', 'a value that is no date-time as written');
  assert.deepEqual(await nonReadCalls(c2), [], 'nothing written');
  // neither date, an unsaved object, a day without a file: no dates and no separator for them
  const p3 = await page.context().newPage();
  await at(p3, P.obycejna, typesVault((f) => { f[P.obycejna] = f[P.obycejna].replace(/^(created|modified): .*\n/gm, ''); }));
  assert.equal(await dates(p3).count(), 0, 'without both dates: none');
  assert.equal((await entriesOf(p3)).at(-1), 'item', 'and no separator at the end');
  for (const route of ['new/page', 'daily/2026-10-15']) {
    const p = await page.context().newPage();
    await go(p, route);
    await must(editorBody(p), route, 8000);
    if (await seen(moreButton(p), 500)) {
      await openMore(p);
      assert.equal((await entriesOf(p)).at(-1), 'item', `${route}: no separator at the end of the menu`);
    }
    assert.equal(await p.locator('[data-note-dates], [data-note-date]').count(), 0, `${route}: no dates`);
    await p.close();
  }
});

test('fr_typ_08_ac19_dates_in_the_more_menu_setting_zone_and_read_only', async ({ page, browser }) => {
  // the Date & time setting: ISO dates, 24-hour times
  const iso = { date: 'iso', time: '24', week: 'region' };
  await goNote(page, P.obycejna, { dateTime: iso, vault: typesVault((f) => { f[P.obycejna] = stamped(f[P.obycejna], '2026-10-20T07:05:00+02:00'); }) });
  await openMore(page);
  const c = await dateValue(page, 'created');
  assert.ok(c.includes('2026-09-10') && c.includes('08:00') && !/[AP]M/.test(c), `Created in ISO with 24-hour time: ${c}`);
  assert.match(await dateValue(page, 'modified'), /^Today, 0?7:05$/, 'Today with 24-hour time');
  // 00:30 in Prague is 22:30 UTC of the day before and 15:30 in Los Angeles: Today follows the app's zone, not UTC
  const late = () => typesVault((f) => { f[P.obycejna] = stamped(f[P.obycejna], '2026-10-19T23:45:00+02:00'); });
  for (const [zone, want, made] of [['Europe/Prague', 'Oct 19, 2026, 11:45 PM', 'Sep 10, 2026, 8:00 AM'], ['America/Los_Angeles', 'Today, 2:45 PM', 'Sep 9, 2026, 11:00 PM']] as const) {
    const ctx = await browser.newContext({ timezoneId: zone, locale: 'en-US', viewport: { width: 1440, height: 900 } });
    const p = await ctx.newPage();
    await goNote(p, P.obycejna, { vault: late(), now: '2026-10-20T00:30:00+02:00' });
    await openMore(p);
    assert.equal(await dateValue(p, 'modified'), want, `${zone}: Modified`);
    assert.equal(await dateValue(p, 'created'), made, `${zone}: Created`);
    await ctx.close();
  }
  // a read-only note shows them too
  const k = await page.context().newPage();
  const core = await go(k, `note/${KOS}`, { vault: typesVault((f) => { f[KOS] = trashed('Stará cesta', '101', 'tags: [cesty]\n'); }) });
  await must(main(k).getByText('Text v koši.'), 'the trashed note', 8000);
  await openMore(k);
  assert.equal(await dateValue(k, 'created'), 'Sep 10, 2026, 8:00 AM', 'a trashed note: Created');
  assert.equal(await dateValue(k, 'modified'), 'Sep 11, 2026, 6:05 PM', 'a trashed note: Modified');
  assert.deepEqual(await nonReadCalls(core), [], 'nothing written');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-20

/** Whether the focused element shows a ring of at least 2 px (an outline or a spread box shadow), itself or on its chip. */
const ringShown = (page: Page) => page.evaluate(() => {
  const a = document.activeElement as HTMLElement | null;
  if (!a || a === document.body) return false;
  return [a, a.closest('[data-tag-chip]')].some((e) => {
    if (!e) return false;
    const s = getComputedStyle(e);
    const shadow = s.boxShadow !== 'none' && (s.boxShadow.match(/(-?\d+(?:\.\d+)?)px/g) ?? []).map(parseFloat).some((v, i) => i >= 2 && v >= 2);
    return (s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 2) || shadow;
  });
});
const labelNow = async (page: Page) => flat((await focused(page)).label);
/** Presses `key` until the focus leaves a `Remove tag …` button; the label it lands on, with its ring checked. */
async function nextStop(page: Page, key: 'Tab' | 'Shift+Tab'): Promise<string> {
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press(key);
    const l = await labelNow(page);
    if (/^(#|Remove tag |Add tags?$)/.test(l)) assert.equal(await ringShown(page), true, `${l} shows its focus ring`);
    if (!l.startsWith('Remove tag ')) return l;
  }
  return labelNow(page);
}

test('fr_typ_08_ac20_tags_row_keyboard', async ({ page }) => {
  const core = await goNote(page, P.porada);
  await needRow(page, 'Porada');
  await titleField(page).focus();
  for (const want of ['#finance', '#q4', 'Add tag']) assert.equal(await nextStop(page, 'Tab'), want, `Tab from the title: ${want}`);
  const inProps = await nextStop(page, 'Tab');
  assert.ok(inProps.startsWith('Datum'), `then the properties (Datum): ${inProps}`);
  for (const want of ['Add tag', '#q4', '#finance', 'Title']) assert.equal(await nextStop(page, 'Shift+Tab'), want, `⇧Tab: ${want}`);
  for (const key of ['Enter', 'ArrowDown']) {
    await titleField(page).focus();
    await page.keyboard.press('End');
    await page.keyboard.press(key);
    assert.equal(await eventually(() => labelNow(page), (l) => l === 'Note body', 1500), 'Note body', `${key} in the title still goes to the body`);
  }
  await titleField(page).focus();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await must(tagHeading(page, 'finance'), '⏎ on #finance opens its page', 5000);
  assert.deepEqual(await nonReadCalls(core), [], 'the keyboard pass writes nothing');
  // without tags the first stop is Add tags
  const p = await page.context().newPage();
  await goNote(p, P.obycejna);
  await needRow(p, 'Obyčejná stránka');
  await titleField(p).focus();
  assert.equal(await nextStop(p, 'Tab'), 'Add tags', 'without tags: Tab from the title goes to Add tags');
  assert.ok(!/^(#|Add tag|Title)/.test(await nextStop(p, 'Tab')), 'then past the row');
  assert.equal(await p.evaluate(() => !!document.activeElement?.closest('[role="region"][aria-label="Properties"], section[aria-label="Properties"]')), true, 'into the properties');
});

// ------------------------------------------------------------------------------------------------ FR-TYP-17 AC-5

const hiddenBox = (page: Page, name: string) => section(page, 'Hidden properties').getByRole('checkbox', { name, exact: true });

test('fr_typ_17_ac5_hiding_skips_tags_and_dates', async ({ page }) => {
  const pageYml = typeFile('page');
  const HIDDEN = 'hidden: [created, tags, místo]\n';
  const vault = typesVault((f) => {
    f[pageYml] = swap(f[pageYml], 'preview: []\n', `preview: []\n${HIDDEN}`);
    f[P.obycejna] = swap(f[P.obycejna], 'nálada: klidná\n', 'nálada: klidná\ntags: [cesty]\n');
  });
  const before = vault.files[pageYml];
  const core = await goNote(page, P.obycejna, { vault });
  await needRow(page, 'with hidden: [created, tags, místo]');
  assert.deepEqual((await controlsOf(page)).filter((n) => !n.startsWith('Remove')), ['#cesty', 'Add tag'], 'the tags row is shown');
  const btn = await must(otherProps(page), 'Other properties (n)');
  assert.equal(flat(await btn.innerText()), 'Other properties (2)', 'místo and nálada; tags and created aren\'t counted as hidden rows');
  await openMore(page);
  assert.equal(await dateValue(page, 'created'), 'Sep 10, 2026, 8:00 AM', 'Created is shown');
  assert.equal(await dateValue(page, 'modified'), 'Sep 10, 2026, 8:00 AM', 'Modified is shown');
  await page.keyboard.press('Escape');
  await gotoSettings(page, 'Pages', 'Page');
  const sec = await must(section(page, 'Hidden properties'), 'the section Hidden properties');
  const items = await sec.getByRole('checkbox').evaluateAll((bs) => bs.map((b) => [(b.getAttribute('aria-label') ?? (b as HTMLInputElement).labels?.[0]?.textContent ?? b.closest('label')?.textContent ?? '').replace(/\s+/g, ' ').trim(), (b as HTMLInputElement).checked ?? b.getAttribute('aria-checked') === 'true']));
  assert.deepEqual(items, [['Aliases', false], ['Source', false], ['Review', false]], 'Aliases, Source, Review, no Tags, Created or Modified');
  assert.deepEqual(await nonReadCalls(core), [], 'opening the note and the settings writes nothing');
  await hiddenBox(page, 'Source').click();
  const on = swap(before, HIDDEN, 'hidden: [created, tags, místo, source]\n');
  assert.equal(await fileWhen(core, pageYml, (t) => t === on, 2500), on, 'ticking Source keeps the keys it doesn\'t show');
  await hiddenBox(page, 'Source').click();
  assert.equal(await fileWhen(core, pageYml, (t) => t === before, 2500), before, 'unticking it restores the bytes');
  assert.deepEqual(await writtenOutside(core, [pageYml]), [], 'no note is written');
  // Schůzka: its attributes first
  await gotoSettings(page, 'Schůzky', 'Schůzka');
  for (const n of ['Tags', 'Created', 'Modified']) assert.equal(await hiddenBox(page, n).count(), 0, `Schůzka: no checkbox ${n}`);
  assert.equal(await hiddenBox(page, 'Místo').count() + await hiddenBox(page, 'Review').count(), 2, 'Schůzka: Místo and Review are there');
});

