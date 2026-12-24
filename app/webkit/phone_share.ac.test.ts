// Slice SH, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-share.md (FR-CAP-08), the sheet
// and the messages on the phone with the fake core, through docs/contracts/android-share.md §9, §10, §11
// (`PhoneOptions.shares`, `window.__teggShare`). Shares come from tests/fixtures/share/shares.json with bytes from
// tests/fixtures/media/; the vault is new-empty + share/vault with two synthetic tags and notes. Clock: 2026-12-23
// 10:15 in Prague. Written from the ACs and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FakeShare } from '../ui/test/fake-core';
import { axeContrast } from './read-helpers';
import { pseudoLocale } from './helpers';
import { ime } from './phone-ime';
import { S as ANDROID_STRINGS } from './android-helpers';
import {
  FRAME, LANDSCAPE, REPO, SMALL, VAULT_PATH, eventually, fileStateOf, flat, loadVault, main, must, nfc, openMenu, rect, seen, sleep, startPhone, systemBack, tap,
  touchDrag, ui, unwrappedTexts, writesSeen, type PhoneHandle, type PhoneOptions, type Size,
} from './phone-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const NOW = '2026-12-23T10:15:00+01:00';
const CASES = JSON.parse(readFileSync(resolve(REPO, 'tests/fixtures/share/shares.json'), 'utf8')).cases as Record<string, any>;
const media = (name: string) => readFileSync(resolve(REPO, 'tests/fixtures/media', name)).toString('base64');
const PSANI = nfc('Pages/Psaní ž.md');
const PSANI_TEXT = '---\nid: 01JSHNOTE0000000000000001\ntype: page\ntitle: Psaní ž\ncreated: 2026-12-01T10:00:00+01:00\nmodified: 2026-12-01T10:00:00+01:00\n---\nPrvní odstavec.\n';
const INBOX_STRING = 'Lands in the Inbox · unreviewed';

function shareVault(edit?: (files: Record<string, string>) => void, name = 'Zahrada') {
  return loadVault(name, ['new-empty', '../share/vault'], (files) => {
    files[nfc('Tags/zahrádka.md')] = '---\nid: 01JSHTAG00000000000000001\ntype: tag\ntitle: zahrádka\n---\n';
    files[nfc('Pages/Plán webu.md')] = '---\nid: 01JSHNOTE0000000000000002\ntype: page\ntitle: Plán webu\n---\nPlán.\n';
    files[PSANI] = PSANI_TEXT;
    edit?.(files);
  });
}

/** A `FakeShare` of a shares.json case. */
function fake(name: string, o: { files?: FakeShare['files']; intent?: Partial<FakeShare['intent']> } = {}): FakeShare {
  const c = CASES[name];
  assert.ok(c, `setup: case ${name}`);
  const { readOnly: _ro, ...intent } = c.intent;
  const files = o.files ?? (c.files ?? []).map((f: any) => ({ name: f.name, b64: media(f.from), ...(f.from.endsWith('.pdf') ? { pages: 3 } : {}) }));
  return { intent: { ...intent, ...o.intent }, ...(files.length ? { files } : {}) };
}
const textShare = (text: string): FakeShare => ({ intent: { action: 'android.intent.action.SEND', type: 'text/plain', text } });

async function start(page: Page, o: PhoneOptions = {}): Promise<PhoneHandle> {
  return startPhone(page, { vault: shareVault(), now: NOW, wait: 'none', ...o });
}

// ------------------------------------------------------------------------------------------------ locators

const dialog = (page: Page, name = 'Save to Tegg') => page.getByRole('dialog', { name, exact: true });
const titleBox = (page: Page) => dialog(page).getByRole('textbox', { name: 'Title', exact: true });
const textBox = (page: Page) => dialog(page).getByRole('textbox', { name: 'Text', exact: true });
const typeButton = (page: Page) => dialog(page).getByRole('button', { name: /^Type: / });
const typeMenu = (page: Page) => page.getByRole('menu', { name: 'Type', exact: true });
const tagBox = (page: Page) => dialog(page).getByRole('combobox', { name: 'Add tag…', exact: true });
const tagList = (page: Page) => page.getByRole('listbox', { name: 'Tags', exact: true });
const cancelButton = (page: Page) => dialog(page).getByRole('button', { name: 'Cancel', exact: true });
const saveButton = (page: Page) => dialog(page).getByRole('button', { name: /^(Save|Saving|Try again)$/ });
const fileRemove = (page: Page) => dialog(page).getByRole('button', { name: /^Remove (?!#)/ });
const chipRemove = (page: Page) => dialog(page).getByRole('button', { name: /^Remove #/ });

const sheetUp = async (page: Page) => must(dialog(page), 'the dialog "Save to Tegg"', 10_000);
const value = async (loc: Locator, what: string) => (await must(loc, what)).evaluate((e) => ((e as HTMLInputElement).value ?? (e as HTMLElement).innerText).normalize('NFC'));
const names = async (loc: Locator, strip: RegExp) => (await loc.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? (e as HTMLElement).innerText))).map((n) => nfc(n).replace(strip, ''));
async function values(page: Page) {
  return { title: await value(titleBox(page), 'textbox Title'), text: await value(textBox(page), 'textbox Text'), tags: await names(chipRemove(page), /^Remove #/), files: await names(fileRemove(page), /^Remove /) };
}
const sheetOf = (name: string) => { const { refused: _r, ...s } = CASES[name].sheet; return s; };
/** Waits until the sheet on screen is the one whose title is `title`. */
async function titled(page: Page, title: string) {
  assert.equal(await eventually(() => value(titleBox(page), 'Title'), (v) => v === nfc(title), 5000), nfc(title), `the sheet of "${title}"`);
}
const arrive = (page: Page, s: FakeShare) => page.evaluate((x) => (window as any).__teggShare.arrive(x), s);
const pending = (page: Page) => page.evaluate(() => (window as any).__teggShare.pending() as any[]);
const done = (page: Page) => page.evaluate(() => (window as any).__teggShare.done as { saved: boolean }[]);
const gone = async (page: Page, what: string, name?: string) => assert.equal(await eventually(() => dialog(page, name).count(), (n) => n === 0, 5000), 0, `${what}: the dialog is gone`);
async function choose(page: Page, type: string) {
  await (await must(typeButton(page), 'button "Type: …"')).click();
  await must(typeMenu(page), 'menu "Type"');
  await (await must(typeMenu(page).getByRole('menuitemradio', { name: type, exact: true }), `menuitemradio ${type}`)).click();
}
async function tapSave(page: Page) {
  await (await must(saveButton(page), 'button "Save"')).click();
}
/** The files added or changed since `before` (text and binary). */
async function added(core: PhoneHandle, before: Awaited<ReturnType<typeof fileStateOf>>): Promise<string[]> {
  const now = await fileStateOf(core);
  const keys = new Set([...Object.keys(before.files), ...Object.keys(now.files), ...Object.keys(before.bin), ...Object.keys(now.bin)]);
  return [...keys].filter((k) => before.files[k] !== now.files[k] || before.bin[k] !== now.bin[k]).map(nfc).sort();
}
/** Saves and returns the one new note's path and bytes with the id masked. */
async function savedNote(page: Page, core: PhoneHandle, folder: string): Promise<{ path: string; text: string; added: string[] }> {
  const before = await fileStateOf(core);
  await tapSave(page);
  await eventually(() => added(core, before), (a) => a.some((p) => p.startsWith(`${folder}/`)), 5000);
  // The note is written last, so a look taken after it is complete; the one above can read the attachments before them.
  const got = await added(core, before);
  const notes = got.filter((p) => p.startsWith(`${folder}/`));
  assert.equal(notes.length, 1, `one new note in ${folder}: ${got}`);
  const text = (await core.files())[notes[0]] ?? '';
  return { path: notes[0], text: text.replace(/^id: [0-9A-HJKMNP-TV-Z]{26}/m, 'id: {ID}'), added: got };
}
const note = (title: string, body: string, o: { type?: string; extra?: string; review?: boolean } = {}) =>
  `---\nid: {ID}  \ntype: ${o.type ?? 'quick-note'}  \ntitle: ${title}  \n${o.extra ?? ''}${o.review === false ? '' : 'review: unreviewed  \n'}created: ${NOW}  \nmodified: ${NOW}  \n\n---\n${body}`;
const inViewport = async (loc: Locator, view: Size, what: string) => {
  const r = await rect(await must(loc, what));
  assert.ok(r && r.top >= -0.5 && r.bottom <= view.height + 0.5 && r.left >= -0.5 && r.right <= view.width + 0.5, `${what}: fully visible in ${view.width}×${view.height} (${JSON.stringify(r)})`);
  const hit = await loc.first().evaluate((e) => { const b = e.getBoundingClientRect(); const t = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return !!t && (t === e || e.contains(t)); });
  assert.ok(hit, `${what}: not covered`);
};

// ------------------------------------------------------------------------------------------------ AC-11 … AC-15

test('fr_cap_08_ac11_sheet_elements', async ({ page }) => {
  const core = await start(page, { shares: [fake('pictures')] });
  await sheetUp(page);
  assert.equal(await dialog(page).getAttribute('aria-modal'), 'true');
  const vaultName = dialog(page).getByText('Zahrada', { exact: true });
  await must(vaultName, 'the vault name');
  assert.equal(await dialog(page).getByRole('button', { name: /Zahrada|vault/i }).count(), 0, 'the vault name is plain text: no button, no menu (D-3560)');
  const inOrder: [string, Locator][] = [
    ['type button', typeButton(page)], ['vault name', vaultName], ['Title', titleBox(page)], ['Text', textBox(page)], ['file list', dialog(page).getByRole('list').filter({ has: page.getByRole('button', { name: /^Remove (?!#)/ }) })],
    ['tag field', tagBox(page)], ['footer', dialog(page).getByText(INBOX_STRING, { exact: true })], ['Cancel', cancelButton(page)], ['Save', saveButton(page)],
  ];
  const handles = [];
  for (const [what, loc] of inOrder) handles.push([what, await (await must(loc, what)).elementHandle()] as const);
  for (let i = 1; i < handles.length; i++) {
    const follows = await page.evaluate(([a, b]) => !!(a!.compareDocumentPosition(b!) & Node.DOCUMENT_POSITION_FOLLOWING), [handles[i - 1][1], handles[i][1]] as const);
    assert.ok(follows, `${handles[i - 1][0]} comes before ${handles[i][0]}`);
  }
  assert.equal(await titleBox(page).getAttribute('placeholder'), 'Title');
  assert.equal(await textBox(page).getAttribute('placeholder'), 'Text');
  assert.equal(await dialog(page).getByRole('textbox').count(), 2, 'no Due, Priority or url field');
  assert.equal(await dialog(page).getByText(/^(Due|Priority|URL)$/i).count(), 0);
  // The owner switched vaults before sharing: the sheet names the vault opened last.
  await (await must(cancelButton(page), 'Cancel')).click();
  await gone(page, 'Cancel');
  await core.setVault(shareVault(undefined, 'Dílna'));
  await arrive(page, fake('text'));
  await sheetUp(page);
  await must(dialog(page).getByText('Dílna', { exact: true }), 'the new vault\'s name');
});

test('fr_cap_08_ac12_type_default_and_change', async ({ page }) => {
  const core = await start(page, { shares: [fake('text-and-picture')] });
  await sheetUp(page);
  assert.equal(flat(await typeButton(page).getAttribute('aria-label') ?? await typeButton(page).innerText()), 'Type: Quick Note', 'the vault\'s default type');
  await (await must(typeButton(page), 'Type')).click();
  await must(typeMenu(page), 'menu "Type"');
  const items = (await typeMenu(page).getByRole('menuitemradio').allInnerTexts()).map(flat).sort();
  assert.deepEqual(items, ['Odkaz', 'Page', 'Quick Note', 'Task'], 'Quick Capture\'s list: no Daily Note, Tag, Image, PDF');
  await systemBack(page);
  const before = await values(page);
  await choose(page, 'Task');
  assert.deepEqual(await values(page), before, 'changing the type keeps title, text, tags and files');
  await (await must(fileRemove(page), 'Remove the picture')).click();
  await (await must(titleBox(page), 'Title')).fill('Koupit květináč tomorrow !high');
  await (await must(textBox(page), 'Text')).fill('');
  const got = await savedNote(page, core, 'Tasks');
  assert.equal(got.path, nfc('Tasks/Koupit květináč tomorrow !high.md'));
  assert.equal(got.text, note('Koupit květináč tomorrow !high', '', { type: 'task', extra: 'status: To do  \n', review: false }), 'the title as typed, status To do, no due or priority');
});

test('fr_cap_08_ac12_unusable_default_type_gives_quick_note', async ({ page }) => {
  await start(page, { vault: shareVault((f) => { f['.tegg/vault.yml'] = f['.tegg/vault.yml'].replace('default-type: Quick Note', 'default-type: Daily Note'); }), shares: [fake('text')] });
  await sheetUp(page);
  await eventually(() => typeButton(page).count(), (n) => n === 1, 3000);
  assert.equal(flat((await typeButton(page).getAttribute('aria-label')) ?? (await typeButton(page).innerText())), 'Type: Quick Note');
});

test('fr_cap_08_ac13_footer_line_follows_type', async ({ page }) => {
  await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  const footer = (s: string) => dialog(page).getByText(s, { exact: true });
  await must(footer(INBOX_STRING), 'Quick Note: the Inbox line');
  for (const [type, line] of [['Task', 'Saves to Tasks'], ['Odkaz', 'Saves to Odkazy'], ['Page', 'Saves to Pages'], ['Quick Note', INBOX_STRING]]) {
    await choose(page, type);
    await must(footer(line), `${type}: "${line}"`);
    assert.equal(await dialog(page).getByText(/^(Lands in the Inbox|Saves to)/).count(), 1, `${type}: one footer line`);
  }
});

test('fr_cap_08_ac14_tag_field', async ({ page }) => {
  const core = await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => names(chipRemove(page), /^Remove #/), (c) => c.length === 1), ['zahrada'], 'the text\'s tag is a chip before Save');
  const box = await must(tagBox(page), 'Add tag…');
  await box.click();
  await box.pressSequentially('zahrádk');
  await (await must(tagList(page).getByRole('option', { name: /zahrádka/ }), 'the suggestion zahrádka')).click();
  await box.pressSequentially('doma,');
  await box.pressSequentially('DOMA ');
  for (const again of ['Zahrádka', 'zahrádka']) {
    await box.pressSequentially(again.normalize('NFD'));
    await box.press('Enter');
  }
  // 8: the field is emptied once the last tag is taken; then the chips are read.
  await eventually(() => box.inputValue(), (v) => v === '');
  assert.deepEqual(await eventually(() => names(chipRemove(page), /^Remove #/), (c) => c.length === 3), ['zahrada', 'zahrádka', 'doma'], 'no duplicate by case or NFC');
  await (await must(dialog(page).getByRole('button', { name: 'Remove #zahrada', exact: true }), 'Remove #zahrada')).click();
  const got = await savedNote(page, core, 'Quick Notes');
  assert.match(got.text, /^tags: \[zahrádka, doma\]  $/m, 'the removed tag is not written');
});

test('fr_cap_08_ac15_edits_are_saved_as_shown', async ({ page }) => {
  const core = await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  await (await must(titleBox(page), 'Title')).fill('Zalít mátu #slovo');
  await (await must(textBox(page), 'Text')).fill('Viz [[Plán webu]] v pátek');
  const got = await savedNote(page, core, 'Quick Notes');
  assert.match(got.text, /^title: "Zalít mátu #slovo"  $/m, 'the #slovo typed into the title stays in it');
  assert.match(got.text, /^tags: \[zahrada\]  $/m, 'the chips as shown');
  assert.match(got.text, /\n---\nViz \[Plán webu\]\((\.\.\/)?Pages\/Plán%20webu\.md\) v pátek\n$/, 'the body as typed, the wikilink written as a standard link (AP-SH30)');
  // An emptied title.
  await gone(page, 'after the first Save');
  await arrive(page, fake('link-in-sentence'));
  await sheetUp(page);
  await titled(page, CASES['link-in-sentence'].sheet.title);
  await (await must(titleBox(page), 'Title')).fill('');
  const second = await savedNote(page, core, 'Quick Notes');
  assert.equal(second.path, 'Quick Notes/Untitled.md');
  assert.equal(second.text, note('Untitled', `${CASES['link-in-sentence'].sheet.text}`), 'saved as Untitled; the first line is not taken a second time');
});

test('fr_cap_08_ac21_sheet_saves_the_expected_bytes', async ({ page }) => {
  const core = await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => values(page), (v) => v.title !== ''), sheetOf('text'));
  const got = await savedNote(page, core, 'Quick Notes');
  assert.equal(got.path, nfc(CASES.text.expected.path));
  assert.equal(got.text, CASES.text.expected.bytes.replaceAll('{NOW}', NOW));
  assert.deepEqual(got.added, [got.path], 'no Tags/ file and no .tegg/ change');
  await gone(page, 'after Save');
  assert.deepEqual(await eventually(() => done(page), (d) => d.length === 1), [{ saved: true }]);
});

// ------------------------------------------------------------------------------------------------ AC-16, AC-17

test('fr_cap_08_ac16_keyboard_keeps_buttons_visible', async ({ page }) => {
  test.setTimeout(120_000);
  const long = Array.from({ length: 40 }, (_, i) => `řádek ${i + 1} o mátě`).join('\n');
  const core = await start(page, { shares: [textShare(`Dlouhý zápisník\n${long}`)] });
  await sheetUp(page);
  for (const [view, up] of [[FRAME, { width: 412, height: 520 }], [SMALL, { width: 360, height: 450 }], [LANDSCAPE, { width: 915, height: 200 }]] as [Size, Size][]) {
    await page.setViewportSize(view);
    const box = await must(textBox(page), 'Text');
    await box.click();
    await box.evaluate((e: HTMLTextAreaElement) => { e.focus(); e.setSelectionRange(e.value.length, e.value.length); });
    await page.setViewportSize(up);
    await page.evaluate(() => (window as any).__TEGG_TEST__.keyboard(true));
    await box.pressSequentially('!');
    await inViewport(cancelButton(page), up, `${view.width}×${view.height}: Cancel above the keyboard`);
    await inViewport(saveButton(page), up, `${view.width}×${view.height}: Save above the keyboard`);
    // The caret is at the end: its line is the last one of the field.
    const caret = () => box.evaluate((e: HTMLTextAreaElement) => {
      const s = getComputedStyle(e);
      const line = parseFloat(s.lineHeight) || parseFloat(s.fontSize) * 1.4;
      // The last line's bottom edge in the viewport, and whether the field's own box shows it.
      const mirror = document.createElement('div');
      for (const p of ['font', 'letterSpacing', 'lineHeight', 'padding', 'border', 'boxSizing', 'whiteSpace', 'wordBreak', 'overflowWrap'] as const) (mirror.style as any)[p] = s[p as any];
      mirror.style.cssText += `;position:absolute;visibility:hidden;left:0;top:0;height:auto;width:${e.offsetWidth}px;white-space:pre-wrap`;
      mirror.textContent = e.value;
      document.body.appendChild(mirror);
      const end = mirror.offsetHeight - parseFloat(s.paddingBottom) - parseFloat(s.borderBottomWidth);
      mirror.remove();
      const r = e.getBoundingClientRect();
      const bottom = r.top + Math.min(end, e.scrollHeight - parseFloat(s.paddingBottom)) - e.scrollTop;
      const hit = document.elementFromPoint(r.left + 20, bottom - line / 2);
      return { top: bottom - line, bottom, shown: hit === e };
    });
    const c = await eventually(caret, (v) => v.shown, 3000);
    const footerTop = (await rect(cancelButton(page)))!.top;
    assert.ok(c.shown && c.top >= -1 && c.bottom <= footerTop + 1, `${view.width}×${view.height}: the caret line is visible above Cancel and Save (${JSON.stringify(c)}, buttons at ${footerTop})`);
    const before = await values(page);
    const calls = (await core.imeCalls()).length;
    assert.equal(await systemBack(page), 'handled', 'the first Back');
    assert.ok((await eventually(() => core.imeCalls(), (x) => x.slice(calls).includes(false))).slice(calls).includes(false), `${view.width}×${view.height}: this Back hides the keyboard`);
    await page.evaluate(() => (window as any).__TEGG_TEST__.keyboard(false));
    await page.setViewportSize(view);
    await sheetUp(page);
    assert.deepEqual(await values(page), before, 'and keeps the sheet and its values');
  }
});

test('fr_cap_08_ac17_only_cancel_and_back_discard', async ({ page }) => {
  const core = await start(page, { shares: [fake('text'), fake('selection')] });
  await sheetUp(page);
  const before = await fileStateOf(core);
  const shown = await eventually(() => values(page), (v) => v.title !== '');
  const still = async (what: string) => { await sheetUp(page); assert.deepEqual(await values(page), shown, `${what}: the sheet stays with its values`); };
  const box = await rect(dialog(page));
  assert.ok(box && box.top > 40, `the sheet leaves scrim above it (${JSON.stringify(box)})`);
  await page.touchscreen.tap(FRAME.width / 2, box!.top / 2);
  await still('a tap on the scrim');
  await touchDrag(page, { x: FRAME.width / 2, y: box!.top / 2 }, 0, 400);
  await still('a swipe from the scrim');
  const head = await rect(await must(dialog(page).getByRole('heading', { name: 'Save to Tegg', exact: true }), 'heading'));
  await touchDrag(page, { x: head!.x + head!.width / 2, y: head!.y + head!.height / 2 }, 0, 450);
  await still('a swipe on the heading');
  const tb = await rect(textBox(page));
  await touchDrag(page, { x: tb!.x + tb!.width / 2, y: tb!.top + 10 }, 0, 400);
  await still('a swipe inside the scrolled-to-top text field');
  await sleep(500); // fixed-wait: nothing may close it afterwards
  await still('a moment later');

  await (await must(typeButton(page), 'Type')).click();
  await must(typeMenu(page), 'the type list');
  assert.equal(await systemBack(page), 'handled');
  assert.equal(await eventually(() => typeMenu(page).count(), (n) => n === 0), 0, 'Back closes the type list');
  await still('Back with the type list open');
  const tag = await must(tagBox(page), 'Add tag…');
  await tag.click();
  await tag.pressSequentially('zahr');
  await must(tagList(page), 'tag suggestions');
  assert.equal(await systemBack(page), 'handled');
  assert.equal(await eventually(() => tagList(page).count(), (n) => n === 0), 0, 'Back closes only the suggestions');
  await still('Back with the suggestions open');

  assert.equal(await systemBack(page), 'handled', 'Back with nothing open');
  // The second share follows, as after a discard.
  assert.equal(await eventually(() => titleBox(page).inputValue().catch(() => ''), (v) => v === CASES.selection.sheet.title), CASES.selection.sheet.title, 'Back discarded the first share');
  await (await must(cancelButton(page), 'Cancel')).click();
  await gone(page, 'Cancel');
  assert.deepEqual(await eventually(() => done(page), (d) => d.length === 2), [{ saved: false }, { saved: false }]);
  assert.deepEqual(await eventually(() => pending(page), (q) => q.length === 0), [], 'both are discarded');
  assert.deepEqual(await added(core, before), [], 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ AC-18, AC-19

test('fr_cap_08_ac18_save_disabled_when_nothing_is_left', async ({ page }) => {
  const core = await start(page, { shares: [fake('pictures')] });
  await sheetUp(page);
  const before = await fileStateOf(core);
  const disabled = async () => (await (await must(saveButton(page), 'Save')).getAttribute('aria-disabled')) === 'true';
  assert.equal(await eventually(disabled, (d) => !d), false, 'two pictures: enabled');
  await (await must(fileRemove(page), 'Remove')).click();
  await (await must(fileRemove(page), 'Remove')).click();
  assert.equal(await eventually(disabled, (d) => d), true, 'the last file removed: disabled');
  const box = await must(tagBox(page), 'Add tag…');
  await box.click();
  await box.pressSequentially('doma,');
  await (await must(textBox(page), 'Text')).fill('  \n \n');
  assert.equal(await disabled(), true, 'chips and white space don\'t count');
  await saveButton(page).click({ force: true });
  await sleep(500); // fixed-wait: nothing may be written
  assert.deepEqual(await writesSeen(core), [], 'a tap while disabled writes nothing');
  assert.deepEqual(await added(core, before), []);
  await (await must(titleBox(page), 'Title')).pressSequentially('a');
  assert.equal(await eventually(disabled, (d) => !d), false, 'one character in Title enables it');
});

test('fr_cap_08_ac19_file_list_and_remove', async ({ page }) => {
  const pics = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => ({ name: `Záhon ${i}.jpg`, b64: media('plain.jpg') }));
  const mixed = [...pics, { name: 'Rozpočet.pdf', b64: media('tri-strany.pdf'), pages: 3 }, { name: 'IMG_1.heic', b64: media('header.heic') }];
  const core = await start(page, { shares: [fake('pictures', { files: mixed })] });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => names(fileRemove(page), /^Remove /), (n) => n.length === 10), mixed.map((f) => f.name), 'each file has Remove {name}, in share order');
  const imgs = dialog(page).getByRole('img', { name: /^Záhon / });
  assert.deepEqual(await imgs.evaluateAll((e) => e.map((i) => (i as HTMLImageElement).alt.normalize('NFC'))), pics.map((p) => p.name), 'the pictures, in share order');
  assert.ok(decodeURIComponent(await imgs.first().evaluate((i) => (i as HTMLImageElement).src)).includes('.share/0000000001/0'), 'the preview comes from the pending share (§5.4)');
  assert.ok((await eventually(() => imgs.first().evaluate((i) => (i as HTMLImageElement).naturalWidth), (w) => w > 0, 5000)) > 0, 'the preview is loaded and shown');
  const scrolls = await imgs.first().evaluate((i) => {
    for (let e = i.parentElement; e; e = e.parentElement) if (/(auto|scroll)/.test(getComputedStyle(e).overflowX) && e.scrollWidth > e.clientWidth + 1) return true;
    return false;
  });
  assert.ok(scrolls, 'the row scrolls sideways');
  await must(dialog(page).getByText('8 pictures · 1.3 KB', { exact: true }), 'the pictures line');
  await must(dialog(page).getByText('3 pages · 1.1 KB', { exact: true }), 'the PDF row');
  await must(dialog(page).getByText('Rozpočet.pdf', { exact: true }), 'the PDF\'s name');
  await must(dialog(page).getByText('IMG_1.heic', { exact: true }), 'the HEIC row');
  await must(dialog(page).getByText('105 bytes', { exact: true }), 'its size');
  assert.equal(await dialog(page).getByRole('img', { name: 'IMG_1.heic' }).count(), 0, 'no broken image for HEIC');
  for (const i of [2, 3, 4, 5, 6, 7, 8]) await (await must(dialog(page).getByRole('button', { name: `Remove Záhon ${i}.jpg`, exact: true }), `Remove Záhon ${i}`)).click();
  await must(dialog(page).getByText('1 picture · 159 bytes', { exact: true }), 'the line follows the removals');
  await (await must(dialog(page).getByRole('button', { name: 'Remove IMG_1.heic', exact: true }), 'Remove HEIC')).click();
  const got = await savedNote(page, core, 'Quick Notes');
  assert.deepEqual(got.added.filter((p) => p.startsWith('_attachments/')), [nfc('_attachments/Rozpočet.pdf'), nfc('_attachments/Záhon 1.jpg')].sort(), 'a removed file is not written');
});

test('fr_cap_08_ac19_a_picture_over_20_mb_shows_a_file_row', async ({ page }) => {
  // D-3588. The fake serves the small fixture's bytes; only the declared size makes a picture large.
  const limit = 20 * 1024 * 1024;
  const pics = [
    { name: 'Malý záhon.jpg', b64: media('plain.jpg') },
    { name: 'Přesně 20 MB.jpg', b64: media('plain.jpg'), size: limit },
    { name: 'Velká fotka.jpg', b64: media('plain.jpg'), size: limit + 1 },
  ];
  const requests: string[] = [];
  page.on('request', (r) => requests.push(decodeURIComponent(r.url())));
  const core = await start(page, { shares: [fake('pictures', { files: pics })] });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => names(fileRemove(page), /^Remove /), (n) => n.length === 3), pics.map((p) => p.name), 'each file has Remove {name}, in share order');

  const imgs = dialog(page).locator('img');
  const alts = () => imgs.evaluateAll((e) => e.map((i) => (i as HTMLImageElement).alt.normalize('NFC')));
  assert.deepEqual(await alts(), ['Malý záhon.jpg', 'Přesně 20 MB.jpg'], 'previews up to exactly 20 MB, none for the picture over it');
  for (const i of [0, 1]) assert.ok((await eventually(() => imgs.nth(i).evaluate((e) => (e as HTMLImageElement).naturalWidth), (w) => w > 0, 5000)) > 0, `preview ${i} is loaded`);
  assert.ok(requests.some((u) => u.includes('.share/0000000001/0')), 'the preview requests are seen');
  assert.deepEqual(requests.filter((u) => u.includes('.share/0000000001/2')), [], 'the large picture is not loaded at all');

  // Its row: a file icon, the name and the size.
  const remove = await must(dialog(page).getByRole('button', { name: 'Remove Velká fotka.jpg', exact: true }), 'Remove Velká fotka.jpg');
  const row = await remove.evaluate((button) => {
    let e: Element | null = button.parentElement;
    while (e && !(e as HTMLElement).innerText.normalize('NFC').includes('Velká fotka.jpg')) e = e.parentElement;
    const inner = e as HTMLElement | null;
    return inner && { text: inner.innerText.normalize('NFC'), icons: [...inner.querySelectorAll('svg')].filter((s) => !s.closest('button')).length, imgs: inner.querySelectorAll('img').length };
  });
  assert.ok(row, 'the row shows the name');
  assert.ok(row!.text.includes('21.0 MB'), `and the size: ${row!.text}`);
  assert.equal(row!.imgs, 0, 'no preview in the row');
  assert.ok(row!.icons >= 1, 'a file icon');
  await must(dialog(page).getByText('2 pictures · 21.0 MB', { exact: true }), 'the pictures line counts only the pictures shown as pictures');

  // It is saved as any other.
  const got = await savedNote(page, core, 'Quick Notes');
  assert.deepEqual(got.added.filter((p) => p.startsWith('_attachments/')), pics.map((p) => nfc(`_attachments/${p.name}`)).sort(), 'all three are written');
  assert.equal(got.text.match(/!\[[^\]]*\]\(\.\.\/_attachments\//g)?.length, 3, 'and embedded in the note');
});

// ------------------------------------------------------------------------------------------------ AC-20

async function openPsani(page: Page) {
  const core = await start(page, { route: `note/${PSANI}`, wait: 'frame' });
  const body = await must(page.locator('[aria-label="Note body"]'), 'the note\'s editor', 8000);
  await body.getByText('První odstavec.').click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  return { core, body };
}

for (const how of ['Cancel', 'Save'] as const) {
  test(`fr_cap_08_ac20_open_note_keeps_unsaved_typing_${how.toLowerCase()}`, async ({ page }) => {
    const { core, body } = await openPsani(page);
    await page.keyboard.type('Psaní bez uložení ž');
    await arrive(page, fake('selection'));
    await sheetUp(page);
    await titled(page, CASES.selection.sheet.title);
    assert.ok((await body.innerText()).normalize('NFC').includes(nfc('Psaní bez uložení ž')), 'the same note stays behind the sheet, with the typed text');
    if (how === 'Cancel') await (await must(cancelButton(page), 'Cancel')).click();
    else await tapSave(page);
    await gone(page, how);
    assert.ok((await body.innerText()).normalize('NFC').includes(nfc('Psaní bez uložení ž')), 'the typed text is still shown');
    const file = await eventually(async () => (await core.files())[PSANI], (f) => f.includes('uložení'), 8000);
    assert.ok(file.includes(nfc('Psaní bez uložení ž')), `the note's file holds it: ${file}`);
    assert.ok(!file.includes('Sázejte'), 'the share never changes that note\'s file');
    assert.ok(file.includes('První odstavec.'), 'the rest of the note is there');
  });
}

test('fr_cap_08_ac20_composing_word_is_kept', async ({ page }) => {
  const { core, body } = await openPsani(page);
  await ime(page, [{ compose: 'květináč' }]);
  await arrive(page, fake('selection'));
  await sheetUp(page);
  await (await must(cancelButton(page), 'Cancel')).click();
  await gone(page, 'Cancel');
  assert.ok((await body.innerText()).normalize('NFC').includes(nfc('květináč')), 'the composing word is kept');
  const file = await eventually(async () => (await core.files())[PSANI], (f) => f.includes(nfc('květináč')), 8000);
  assert.ok(file.includes(nfc('květináč')), `and saved: ${file}`);
});

// ------------------------------------------------------------------------------------------------ AC-28 … AC-30

const REFUSED = (n: string) => `“${n}” isn’t an image or PDF Tegg can add.`;
const TOO_LARGE = (n: string) => `“${n}” is larger than 200 MB. Tegg takes files up to 200 MB.`;
const REST = 'The rest can be saved.';
const YOU_CAN = 'You can share text, links, pictures and PDFs.';

test('fr_cap_08_ac28_partial_refusal', async ({ page }) => {
  const core = await start(page, { shares: [fake('one-unsupported')] });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => names(fileRemove(page), /^Remove /), (n) => n.length === 4), CASES['one-unsupported'].sheet.files, 'four files listed');
  await must(dialog(page).getByText(REFUSED('Skica zahrady.tiff'), { exact: true }), 'the refusal line');
  await must(dialog(page).getByText(REST, { exact: true }), REST);
  const got = await savedNote(page, core, 'Quick Notes');
  assert.equal(got.added.filter((p) => p.startsWith('_attachments/')).length, 4, 'four pairs');
  assert.equal(got.added.filter((p) => p.startsWith('Images/')).length, 4);
  assert.equal(got.text.match(/\]\(\.\.\/_attachments\//g)?.length, 4, 'four embeds');
  assert.ok(!got.added.some((p) => p.includes('Skica')), 'nothing of the fifth');

  await arrive(page, fake('pictures', { files: [{ name: 'Fotka.jpg', b64: media('plain.jpg') }, { name: 'Rozbitá.jpg', error: 'unreadable' }] }));
  await sheetUp(page);
  await must(dialog(page).getByText('“Rozbitá.jpg” couldn’t be read.', { exact: true }), 'the unreadable line (AP-SH28)');
  await must(dialog(page).getByText(REST, { exact: true }), REST);
});

test('fr_cap_08_ac29_over_200_mb_has_its_own_message', async ({ page }) => {
  const big = { name: 'Velké video.jpg', size: 200 * 1024 * 1024 + 1, error: 'tooLarge' as const };
  const core = await start(page, { shares: [fake('pictures', { files: [{ name: 'Fotka.jpg', b64: media('plain.jpg') }, big] })] });
  await sheetUp(page);
  await must(dialog(page).getByText(TOO_LARGE('Velké video.jpg'), { exact: true }), 'its own message');
  await must(dialog(page).getByText(REST, { exact: true }), REST);
  assert.equal(await dialog(page).getByText(REFUSED('Velké video.jpg'), { exact: true }).count(), 0, 'it doesn\'t say the format is unknown');
  await (await must(cancelButton(page), 'Cancel')).click();
  await gone(page, 'Cancel');
  const before = await fileStateOf(core);
  await arrive(page, fake('pictures', { files: [big] }));
  const m1 = await must(dialog(page, 'Tegg can’t take this'), 'M1');
  for (const line of [TOO_LARGE('Velké video.jpg'), YOU_CAN]) await must(m1.getByText(line, { exact: true }), line);
  assert.equal(await m1.getByText(REST, { exact: true }).count(), 0, 'nothing is left');
  await (await must(m1.getByRole('button', { name: 'Close', exact: true }), 'Close')).click();
  await gone(page, 'Close', 'Tegg can’t take this');
  assert.deepEqual(await added(core, before), []);
});

test('fr_cap_08_ac30_unsupported_content_message', async ({ page }) => {
  const textFile: FakeShare = { intent: { action: 'android.intent.action.SEND', type: 'text/plain' }, files: [{ name: 'poznámky.txt', b64: Buffer.from('obsah').toString('base64') }] };
  const nothing: FakeShare = { intent: { action: 'android.intent.action.SEND', type: 'text/plain' } };
  const core = await start(page, { shares: [textFile, nothing] });
  const before = await fileStateOf(core);
  const m1 = () => dialog(page, 'Tegg can’t take this');
  await must(m1(), 'M1 for a text file (AP-SH26)', 10_000);
  await must(m1().getByText(REFUSED('poznámky.txt'), { exact: true }), 'its line');
  await must(m1().getByText(YOU_CAN, { exact: true }), YOU_CAN);
  assert.equal(await dialog(page).count(), 0, 'no sheet');
  await (await must(m1().getByRole('button', { name: 'Close', exact: true }), 'Close')).click();
  assert.equal(await eventually(async () => (await pending(page)).length, (n) => n === 1), 1, 'Close discards');
  assert.equal(await eventually(() => m1().getByText(REFUSED('poznámky.txt'), { exact: true }).count(), (n) => n === 0, 5000), 0, 'the first message is gone');
  await must(m1(), 'M1 for neither text nor a file');
  assert.equal(await m1().getByText(/isn’t an image/).count(), 0);
  assert.equal(await systemBack(page), 'handled');
  await gone(page, 'Back', 'Tegg can’t take this');
  assert.deepEqual(await eventually(() => done(page), (d) => d.length === 2), [{ saved: false }, { saved: false }]);
  assert.deepEqual(await eventually(() => pending(page), (q) => q.length === 0), []);
  assert.deepEqual(await added(core, before), [], 'nothing is written');
});

// ------------------------------------------------------------------------------------------------ AC-31, AC-32

const NO_VAULT = 'Open a vault in Tegg first';

test('fr_cap_08_ac31_no_vault_message', async ({ page }) => {
  const core = await start(page, { start: { state: 'none' }, shares: [fake('text'), fake('selection'), fake('text')] });
  const m2 = () => dialog(page, NO_VAULT);
  await must(m2(), 'M2', 10_000);
  for (const line of ['There is no vault on this phone to save to yet.', 'Choose or create one. What you shared is kept until you save it or cancel.']) await must(m2().getByText(line, { exact: true }), line);
  await (await must(m2().getByRole('button', { name: 'Choose a vault', exact: true }), 'Choose a vault')).click();
  await must(page.getByRole('main', { name: 'Choose a vault' }), 'the chooser');
  await gone(page, 'the chooser is open', NO_VAULT);
  assert.equal(await systemBack(page), 'handled', 'Back inside the chooser');
  await must(m2(), 'returns to M2');
  assert.equal((await pending(page)).length, 3, 'without discarding');
  await (await must(m2().getByRole('button', { name: 'Choose a vault', exact: true }), 'Choose a vault')).click();
  await must(page.getByRole('main', { name: 'Choose a vault' }), 'the chooser again');
  assert.deepEqual(await writesSeen(core), [], 'nothing is written while the message shows');
  await core.setStart({ state: 'open' });
  await sheetUp(page);
  assert.deepEqual(await eventually(() => values(page), (v) => v.title !== ''), sheetOf('text'), 'the filled sheet with the same content');
  await must(dialog(page).getByText('Zahrada', { exact: true }), 'that vault\'s name');
  assert.match((await typeButton(page).getAttribute('aria-label')) ?? (await typeButton(page).innerText()), /Quick Note/, 'and default type');
});

test('fr_cap_08_ac31_cancel_back_and_a_gone_vault', async ({ page }) => {
  const core = await start(page, { start: { state: 'none' }, shares: [fake('text'), fake('selection')] });
  const before = await fileStateOf(core);
  const m2 = () => dialog(page, NO_VAULT);
  await must(m2(), 'M2', 10_000);
  await (await must(m2().getByRole('button', { name: 'Cancel', exact: true }), 'Cancel')).click();
  assert.equal(await eventually(async () => (await pending(page)).length, (n) => n === 1), 1, 'Cancel discards');
  // Both messages look the same: the next one is up once `share_done` was followed by the next `share_current`.
  assert.equal((await eventually(() => done(page), (d) => d.length === 1)).length, 1, 'share_done after Cancel');
  const asked = async () => {
    const calls = await core.calls();
    const at = calls.findIndex((c) => c.cmd === 'share_done');
    return at >= 0 && calls.slice(at + 1).some((c) => c.cmd === 'share_current');
  };
  assert.ok(await eventually(asked, (x) => x), 'the next share is asked for');
  await must(m2(), 'M2 for the next one');
  assert.equal(await systemBack(page), 'handled');
  await gone(page, 'Back on M2', NO_VAULT);
  assert.deepEqual(await pending(page), [], 'Back discards');
  assert.deepEqual(await added(core, before), []);
  // The remembered vault's folder is gone.
  await page.evaluate(() => (window as any).__teggShare.vaultMissing(true));
  await core.setStart({ state: 'open' });
  await arrive(page, fake('text'));
  await must(m2(), 'M2 when the vault\'s folder is gone');
  assert.equal(await dialog(page).count(), 0, 'no sheet');
});

test('fr_cap_08_ac32_no_file_access_message', async ({ page }) => {
  const core = await start(page, { start: { state: 'needsAccess', path: VAULT_PATH }, granted: false, shares: [fake('text')] });
  const m3 = () => dialog(page, ANDROID_STRINGS.accessTitle);
  await must(m3(), 'M3', 10_000);
  for (const line of [
    'Your vault is a folder on this phone. Android lets Tegg save there only when “All files access” is on.', `Vault: ${VAULT_PATH}`, 'What you shared is kept until you save it or cancel.',
  ]) await must(m3().getByText(line, { exact: true }), line);
  await must(m3().getByRole('button', { name: 'Cancel', exact: true }), 'Cancel');
  await (await must(m3().getByRole('button', { name: 'Open settings', exact: true }), 'Open settings')).click();
  assert.ok((await eventually(() => core.calls(), (c) => c.some((x) => x.cmd === 'storage_access_settings'))).some((x) => x.cmd === 'storage_access_settings'), 'opens the system screen');
  await core.visibility('hidden');
  await core.visibility('visible');
  await must(m3(), 'M3 again with access still off');
  assert.equal(await dialog(page).count(), 0);
  await core.setStart({ state: 'open' });
  await core.visibility('visible');
  await sheetUp(page);
  assert.deepEqual(await eventually(() => values(page), (v) => v.title !== ''), sheetOf('text'), 'the filled sheet');
  assert.deepEqual(await writesSeen(core), []);
});

test('fr_cap_08_ac32_synced_vault_needs_no_access', async ({ page }) => {
  await start(page, { vaultPath: '/data/user/0/app.tegg.preview/files/synced/Zahrada', granted: false, shares: [fake('text')] });
  await sheetUp(page);
  assert.equal(await dialog(page, ANDROID_STRINGS.accessTitle).count(), 0, 'no M3 for a synced vault in app storage');
});

// ------------------------------------------------------------------------------------------------ AC-33, AC-34, AC-38, AC-39

test('fr_cap_08_ac33_retry_after_failure_makes_no_duplicate', async ({ page }) => {
  const core = await start(page, { shares: [fake('text-and-picture')] });
  await sheetUp(page);
  await (await must(titleBox(page), 'Title')).fill('Truhlík po opravě');
  await choose(page, 'Page');
  const before = await fileStateOf(core);
  const shown = await values(page);
  await core.writeControl({ fail: 'Io' });
  await tapSave(page);
  await must(dialog(page).getByRole('alert').getByText('Couldn’t save. Your text is kept.', { exact: true }), 'the failure message');
  await must(dialog(page).getByRole('button', { name: 'Try again', exact: true }), 'Save reads Try again');
  assert.deepEqual(await values(page), shown, 'title, text, tags and files are kept');
  assert.match((await typeButton(page).getAttribute('aria-label')) ?? (await typeButton(page).innerText()), /Page/, 'and the type');
  assert.deepEqual(await added(core, before), []);
  await core.writeControl({ fail: null });
  const got = await savedNote(page, core, 'Pages');
  assert.equal(got.added.length, 3, `one note, one attachment and one object: ${got.added}`);
  await gone(page, 'after Try again');
  assert.deepEqual(await eventually(() => done(page), (d) => d.length === 1), [{ saved: true }]);
});

test('fr_cap_08_ac34_one_save_per_share', async ({ page }) => {
  const core = await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  await eventually(() => values(page), (v) => v.title !== '');
  await core.writeControl({ hold: true });
  const save = await must(saveButton(page), 'Save');
  await save.evaluate((e: HTMLElement) => { e.click(); setTimeout(() => e.click(), 50); });
  await must(dialog(page).getByRole('status').getByText('Keep Tegg open until it’s done.', { exact: true }), 'the status');
  assert.equal(flat(await save.innerText()), 'Saving');
  assert.equal(await save.getAttribute('aria-disabled'), 'true');
  assert.equal(await cancelButton(page).getAttribute('aria-disabled'), 'true', 'Cancel is disabled');
  await cancelButton(page).click({ force: true });
  assert.equal(await systemBack(page), 'handled', 'Back does nothing');
  await sleep(500); // fixed-wait: nothing may happen while saving
  await sheetUp(page);
  assert.equal((await core.calls()).filter((c) => c.cmd === 'share_discard').length, 0, 'no discard while saving');
  await core.release();
  await gone(page, 'after the save');
  assert.equal((await core.calls()).filter((c) => c.cmd === 'capture_create').length, 1, 'two taps within 100 ms write one capture');
  assert.equal(Object.keys(await core.files()).filter((p) => p.startsWith('Quick Notes/')).length, 1);
});

test('fr_cap_08_ac34_rotation_and_recreation_keep_the_sheet', async ({ page }) => {
  await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  await (await must(titleBox(page), 'Title')).fill('Po otočení');
  await page.setViewportSize(LANDSCAPE);
  await sheetUp(page);
  assert.equal(await value(titleBox(page), 'Title'), 'Po otočení', 'rotation keeps the values');
  await eventually(async () => (await pending(page))[0]?.draft?.title, (t) => t === 'Po otočení', 3000);
  await page.reload(); // the activity is recreated
  await sheetUp(page);
  assert.equal(await eventually(() => value(titleBox(page), 'Title'), (v) => v === 'Po otočení'), 'Po otočení', 'the sheet keeps its values');
  assert.equal((await pending(page)).length, 1, 'still one pending share');
});

test('fr_cap_08_ac38_pending_share_survives_process_death', async ({ page }) => {
  const core = await start(page, { shares: [fake('one-unsupported')] });
  await sheetUp(page);
  await (await must(titleBox(page), 'Title')).fill('Záhony');
  await (await must(textBox(page), 'Text')).fill('Na jaře přesadit.');
  await choose(page, 'Page');
  const tag = await must(tagBox(page), 'Add tag…');
  await tag.click();
  await tag.pressSequentially('zahrádka,');
  await (await must(dialog(page).getByRole('button', { name: 'Remove Záhon 2.jpg', exact: true }), 'Remove')).click();
  const shown = await values(page);
  const draft = await eventually(async () => (await pending(page))[0]?.draft, (d) => d?.title === 'Záhony' && d.removed.length === 1 && d.tags.includes('zahrádka'), 3000);
  assert.equal(draft?.title, 'Záhony', 'the edits are stored with the pending share about 500 ms after the last change (AP-SH24)');
  await page.reload();
  await sheetUp(page);
  assert.deepEqual(await eventually(() => values(page), (v) => v.title === 'Záhony'), shown, 'title, text, chips and removed files are kept');
  assert.match((await typeButton(page).getAttribute('aria-label')) ?? (await typeButton(page).innerText()), /Page/, 'the type is kept');
  assert.deepEqual(await writesSeen(core), []);
});

test('fr_cap_08_ac39_second_share_waits', async ({ page }) => {
  const core = await start(page, { shares: [fake('text')] });
  await sheetUp(page);
  await (await must(titleBox(page), 'Title')).fill('První upravený');
  await arrive(page, fake('selection'));
  await arrive(page, fake('bare-link'));
  await sleep(500); // fixed-wait: nothing may replace the first sheet
  assert.equal(await dialog(page).count(), 1, 'one sheet');
  assert.equal(await value(titleBox(page), 'Title'), 'První upravený', 'the first sheet keeps its values');
  await (await must(cancelButton(page), 'Cancel')).click();
  assert.equal(await eventually(() => value(titleBox(page), 'Title'), (v) => v === CASES.selection.sheet.title), CASES.selection.sheet.title, 'then the second');
  await eventually(async () => (await pending(page)).length, (n) => n === 2);
  await page.reload(); // a process kill
  await sheetUp(page);
  assert.equal(await eventually(() => value(titleBox(page), 'Title'), (v) => v !== ''), CASES.selection.sheet.title, 'none is lost across a kill');
  await tapSave(page);
  assert.equal(await eventually(() => value(titleBox(page), 'Title'), (v) => v === 'zahradnik.example'), 'zahradnik.example', 'then the third, in arrival order');
  assert.equal(await value(textBox(page), 'Text'), CASES['bare-link'].sheet.text, 'with its own content');
  await (await must(cancelButton(page), 'Cancel')).click();
  await gone(page, 'after the last one');
  assert.deepEqual(await eventually(() => done(page), (d) => d.length === 3), [{ saved: false }, { saved: true }, { saved: false }]);
  assert.ok((await core.calls()).some((c) => c.cmd === 'capture_create'));
});

// ------------------------------------------------------------------------------------------------ AC-41, AC-43

test('fr_cap_08_ac41_capture_is_in_the_inbox', async ({ page }) => {
  await start(page, { shares: [] , wait: 'frame' });
  await openMenu(page);
  const inbox = () => page.locator('[data-command="goto.inbox"]').first();
  const count = async () => Number(/(\d+)\s*$/.exec(flat(await (await must(inbox(), 'Inbox on the Menu page')).innerText()))?.[1] ?? 0);
  const before = await count();
  await arrive(page, fake('selection'));
  await sheetUp(page);
  await eventually(() => values(page), (v) => v.title !== '');
  await tapSave(page);
  await gone(page, 'after Save');
  assert.equal(await eventually(count, (n) => n === before + 1, 3000), before + 1, 'the Inbox count is raised by one');
  await inbox().click();
  await must(main(page).getByText(CASES.selection.sheet.title, { exact: true }), 'the capture is in the Inbox', 3000);
  await arrive(page, fake('text'));
  await sheetUp(page);
  await titled(page, CASES.text.sheet.title);
  await choose(page, 'Page');
  await tapSave(page);
  await gone(page, 'after the Page capture');
  await sleep(500); // fixed-wait: it must not appear
  assert.equal(await main(page).getByText(CASES.text.sheet.title, { exact: true }).count(), 0, 'a Page capture is not in the Inbox');
});

test('fr_cap_08_ac43_share_makes_no_connection', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  const img = textShare('Obrázek z webu\n![x](https://example.org/a.png)\nhttps://zahradnik.example/bylinky-na-balkone');
  const core = await start(page, { shares: [fake('page'), fake('highlight'), img] });
  const app = new URL(page.url()).origin;
  for (const name of ['page', 'highlight']) {
    await sheetUp(page);
    await eventually(() => titleBox(page).inputValue().catch(() => ''), (v) => v === CASES[name].sheet.title);
    await choose(page, 'Odkaz');
    const got = await savedNote(page, core, 'Odkazy');
    assert.equal(got.text, CASES[name].expected.bytes.replaceAll('{NOW}', NOW), `${name}: the bytes of shares.json (D-3545: url, no source app)`);
  }
  await sheetUp(page);
  await eventually(() => titleBox(page).inputValue().catch(() => ''), (v) => v === 'Obrázek z webu');
  const remote = await dialog(page).locator('img, iframe, video, [style*="url("]').evaluateAll((els) => els.map((e) => e.getAttribute('src') ?? e.getAttribute('style') ?? '').filter((s) => /example\.org|zahradnik/.test(s)));
  assert.deepEqual(remote, [], 'the sheet renders no remote image');
  const got = await savedNote(page, core, 'Quick Notes');
  assert.ok(got.text.includes('![x](https://example.org/a.png)\n'), 'the body keeps the image line');
  assert.deepEqual(requests.filter((u) => /^(https?|wss?):/.test(u) && new URL(u).origin !== app), [], 'no request leaves the app');
  assert.deepEqual((await core.calls()).filter((c) => c.cmd === 'open_external' || c.cmd === 'android_open_url'), []);
});

// ------------------------------------------------------------------------------------------------ AC-45, AC-46

/** Buttons, fields and Removes of `dlg` smaller than 44 × 44 CSS px. */
async function small(dlg: Locator): Promise<string[]> {
  return dlg.locator('button, input, textarea, [role="button"], [role="combobox"], [role="textbox"]').evaluateAll((els) => els.flatMap((e) => {
    const r = e.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return [];
    return r.width < 44 || r.height < 44 ? [`${e.getAttribute('aria-label') ?? (e as HTMLElement).innerText} ${Math.round(r.width)}×${Math.round(r.height)}`] : [];
  }));
}
/** Elements of the dialog that stick out sideways, outside a row that scrolls itself. */
async function sideways(dlg: Locator): Promise<string[]> {
  return dlg.evaluate((d) => [...d.querySelectorAll('*')].flatMap((e) => {
    for (let p = e.parentElement; p && p !== d; p = p.parentElement) if (/(auto|scroll|hidden)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return [];
    const r = e.getBoundingClientRect();
    return r.width > 0 && (r.right > window.innerWidth + 1 || r.left < -1) ? [`${e.tagName}.${(e as HTMLElement).className} ${Math.round(r.left)}…${Math.round(r.right)}`] : [];
  }));
}
const luminance = (dlg: Locator) => dlg.evaluate((e) => {
  const [r, g, b] = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number);
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
});
/** `checkLook` at 412 × 915, 360 × 800 and 915 × 412, then back to 412 × 915. */
async function checkSizes(page: Page, dlg: Locator, theme: 'light' | 'dark', what: string) {
  for (const view of [FRAME, SMALL, LANDSCAPE]) {
    await page.setViewportSize(view);
    await checkLook(page, dlg, theme, `${what} ${view.width}×${view.height}`);
  }
  await page.setViewportSize(FRAME);
}
async function checkLook(page: Page, dlg: Locator, theme: 'light' | 'dark', what: string) {
  await must(dlg, what, 10_000);
  const l = await luminance(dlg);
  assert.ok(theme === 'light' ? l > 0.6 : l < 0.35, `${what}: follows the ${theme} theme (background luminance ${l.toFixed(2)})`);
  assert.deepEqual(await axeContrast(page), [], `${what}, ${theme}: axe color-contrast`);
  assert.deepEqual(await small(dlg), [], `${what}: targets at least 44 × 44`);
  assert.deepEqual(await sideways(dlg), [], `${what}: nothing is cut off sideways`);
}

for (const theme of ['light', 'dark'] as const) {
  test(`fr_cap_08_ac45_themes_and_touch_targets_sheet_${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    const long = Array.from({ length: 60 }, (_, i) => `řádek ${i + 1} s poměrně dlouhým textem o bylinkách`).join('\n');
    const files = [1, 2, 3, 4, 5, 6].map((i) => ({ name: `Velmi dlouhý název obrázku ze zahrady číslo ${i}.jpg`, b64: media('plain.jpg') }));
    files.push({ name: 'Skica zahrady.tiff', b64: media('zprava.docx') });
    const core = await start(page, { uiState: ui({ theme }), shares: [{ intent: { action: 'android.intent.action.SEND', type: '*/*', text: `Zápis #zahrada\n${long}` }, files }] });
    for (const view of [FRAME, SMALL, LANDSCAPE]) {
      await page.setViewportSize(view);
      await checkLook(page, dialog(page), theme, `sheet ${view.width}×${view.height}`);
      await inViewport(cancelButton(page), view, `long text, ${view.width}×${view.height}: Cancel`);
      await inViewport(saveButton(page), view, `long text, ${view.width}×${view.height}: Save`);
    }
    await page.setViewportSize(FRAME);
    await core.writeControl({ hold: true });
    await tapSave(page);
    await must(dialog(page).getByText('Keep Tegg open until it’s done.', { exact: true }), 'saving');
    assert.deepEqual(await axeContrast(page), [], `saving state, ${theme}`);
    await core.release();
  });

  test(`fr_cap_08_ac45_themes_and_touch_targets_messages_${theme}`, async ({ page }) => {
    test.setTimeout(120_000);
    const nothing: FakeShare = { intent: { action: 'android.intent.action.SEND', type: 'text/plain' }, files: [{ name: 'poznámky ze schůzky zahrádkářů.txt', b64: Buffer.from('x').toString('base64') }] };
    const core = await start(page, { uiState: ui({ theme }), start: { state: 'none' }, shares: [nothing, fake('text')] });
    await checkSizes(page, dialog(page, 'Tegg can’t take this'), theme, 'M1');
    await (await must(dialog(page, 'Tegg can’t take this').getByRole('button', { name: 'Close', exact: true }), 'Close')).click();
    await checkSizes(page, dialog(page, NO_VAULT), theme, 'M2');
    await core.setStart({ state: 'needsAccess', path: VAULT_PATH });
    await checkSizes(page, dialog(page, ANDROID_STRINGS.accessTitle), theme, 'M3');
    await core.setStart({ state: 'open' });
    await sheetUp(page);
    await core.writeControl({ fail: 'Io' });
    await eventually(() => values(page), (v) => v.title !== '');
    await tapSave(page);
    await must(dialog(page).getByRole('alert'), 'M4');
    await checkSizes(page, dialog(page), theme, 'M4');
  });
}

test('fr_cap_08_ac46_strings_are_externalized', async ({ page }) => {
  await start(page, { prelude: pseudoLocale, shares: [fake('pictures', { files: [{ name: 'Fotka.jpg', b64: media('plain.jpg') }, { name: 'Plán.pdf', b64: media('tri-strany.pdf'), pages: 1 }, { name: 'Skica.tiff', b64: media('zprava.docx') }] })] });
  const dlg = page.getByRole('dialog', { name: '⟦Save to Tegg⟧', exact: true });
  await must(dlg, 'the pseudo-localized sheet', 10_000);
  assert.ok(await seen(dlg.getByText(/⟦1 page⟧/), 3000), 'plural category: 1 page');
  assert.ok(await seen(dlg.getByText(/⟦1 picture · /), 3000), 'plural category: 1 picture');
  assert.deepEqual(await unwrappedTexts(dlg), [], 'every visible text comes from the catalog');
  const labels = await dlg.locator('[aria-label], [placeholder]').evaluateAll((els) => els.filter((e) => !e.closest('[data-user-content]'))
    .flatMap((e) => [e.getAttribute('aria-label'), e.getAttribute('placeholder')]).filter((s): s is string => !!s && !/⟦/.test(s) && !/\.(jpg|pdf)$/i.test(s)));
  assert.deepEqual(labels, [], 'every accessible name and placeholder too');
  assert.equal(await dlg.evaluate((d) => document.activeElement === d), true, 'focus starts on the dialog, not in a field');
  assert.equal(await dlg.getByRole('button').evaluateAll((els) => els.filter((e) => !(e.getAttribute('aria-label') || (e as HTMLElement).innerText.trim())).length), 0, 'every button has a name');
});

test('fr_cap_08_ac46_messages_have_names_and_no_keyboard', async ({ page }) => {
  const core = await start(page, { prelude: pseudoLocale, start: { state: 'none' }, shares: [fake('text')] });
  const m2 = page.getByRole('dialog', { name: '⟦Open a vault in Tegg first⟧', exact: true });
  await must(m2, 'M2', 10_000);
  assert.deepEqual(await unwrappedTexts(m2), [], 'M2\'s texts');
  assert.equal(await m2.evaluate((d) => document.activeElement === d), true, 'focus on the dialog');
  assert.ok(!(await core.imeCalls()).includes(true), 'no keyboard until the owner taps a field');
});
