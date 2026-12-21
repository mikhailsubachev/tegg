// Slice SM-2, L5 (WebKit, fake core with the real @tegg/doc): FR-FMT-14 AC-17 (every way to add text in the editor, Quick
// Capture and the Inbox), AC-18 (old text keeps its form), AC-19 (links without a target), AC-24 (text that moves) of
// docs/acceptance/standard-markdown-writing.md; contract docs/contracts/standard-markdown-writing.md §1, §4; D-3205, D-3206.
// Written from the ACs and the contract only (D-61).
//
// Readings (reported): "Link to…" is the Inbox's command; a callout that is only a title ends with two spaces (SM3); an old
// link that moves keeps its form (AC-24 uses links that are already in the new form).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { I, NOW as INBOX_NOW, creates, openTriage, original as inboxOriginal, startCapture, startInbox, triageMenu, typeInCapture } from './capture-helpers';
import { click as clickConvert, convertButton, needPopover, selectBlocks, typeRadio } from './convert-helpers';
import { caretIn, copyOrCut, linkSuggestions } from './editor-helpers';
import {
  callsOf, click, editorBody, eventually, fileText, fileWhen, gotoNote, main, must, mustBeOn, mustCaret, noModified, openMm, paste,
  slashMenu, sleep, swap, turnInto, type FakeCoreHandle, type FakeVault,
} from './mindmap-helpers';
import { draftStatus, pressNewObject } from './helpers';
import { dialogTitle, newDialog } from './new-object-helpers';
import { NOW, PSANI, W, body, headerFault, oldText, oldVault, sm4 } from './standard-writing-helpers';
import { fixtureBytes } from './trash-media-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const open = (page: Page, path: string = W.psani, o: { vault?: FakeVault; files?: Record<string, Uint8Array>; now?: string } = {}) =>
  openMm(page, path, { now: NOW, ...o, vault: o.vault ?? oldVault() } as Parameters<typeof openMm>[2]);
const end = (page: Page, text = 'První věta.') => mustCaret(editorBody(page), text, `after "${text}"`);
const pWith = (extra: string) => swap(PSANI, 'První věta.', `První věta.${extra}`);
/** The note is saved with exactly `want` (its `modified` left out). */
async function savedIs(core: FakeCoreHandle, path: string, want: string, what: string) {
  const t = await fileWhen(core, path, (x) => noModified(x) === noModified(want), 4000);
  assert.equal(noModified(t), noModified(want), what);
}

// ------------------------------------------------------------------------------------------------ AC-17

test('fr_fmt_14_ac17_new_text_uses_standard_forms', async ({ page }) => {
  for (const [what, typed, choose, want] of [
    ['[[ and a choice', ' [[Čajo', true, ' [Čajovna](./Čajovna.md)'],
    ['@ and a choice', ' @Koupit', true, ' [Koupit lístky](../Tasks/Koupit%20lístky.md)'],
    ['[[…]] typed in full', ' [[Zahrada]]', false, ' [Zahrada](./Zahrada.md)'],
    ['with its own text', ' [[Balení (2)|co s sebou]]', false, ' [co s sebou](./Balení%20%282%29.md)'],
    ['to a heading', ' [[Koupit lístky#Postup]]', false, ' [Koupit lístky](../Tasks/Koupit%20lístky.md#Postup)'],
    ['a day without a note', ' [[2026-12-20]]', false, ' [2026-12-20](../Daily/2026-12-20.md)'],
  ] as const) {
    const core = await open(page);
    await end(page);
    await page.keyboard.type(typed);
    if (choose) {
      await must(linkSuggestions(page), `${what}: listbox "Link suggestions"`);
      await sleep(200);
      await page.keyboard.press('Enter');
    }
    await savedIs(core, W.psani, pWith(want), what);
  }
});

test('fr_fmt_14_ac17_pasted_wikilink_text_is_a_standard_link', async ({ page }) => {
  const core = await open(page);
  await end(page);
  await paste(page, { plain: ' viz [[Čajovna]] a [[Koupit lístky|nákup]]' });
  await savedIs(core, W.psani, pWith(' viz [Čajovna](./Čajovna.md) a [nákup](../Tasks/Koupit%20lístky.md)'), 'the pasted text');
  assert.equal(await editorBody(page).getByText('[[', { exact: false }).count(), 0, 'shown as links, not as text');
});

test('fr_fmt_14_ac17_a_new_objects_link', async ({ page }) => {
  for (const [trigger, type, title, file, want] of [
    [' +page', 'Page', 'Nový plán', 'Pages/Nový plán.md', ' [Nový plán](./Nový%20plán.md)'],
    [' /task', 'Task', 'Vzít [deku]', 'Tasks/Vzít deku.md', ' [Vzít \\[deku\\]](../Tasks/Vzít%20deku.md)'],
  ] as const) {
    const core = await open(page);
    await end(page);
    await page.keyboard.type(trigger);
    await must(slashMenu(page), `${trigger}: the menu`);
    await sleep(200);
    await page.keyboard.press('Enter');
    await must(dialogTitle(await must(newDialog(page, type), `dialog "New ${type}"`)), 'its Title');
    await page.keyboard.insertText(title);
    await page.keyboard.press('Enter');
    await savedIs(core, W.psani, pWith(want), `${trigger}: the link`);
    assert.equal(headerFault(await fileText(core, file)), null, `${file}: SM4's header (AC-22)`);
  }
});

test('fr_fmt_14_ac17_added_images_and_pdfs', async ({ page }) => {
  const desk = '/Users/tester/Plocha';
  const core = await open(page, W.psani, { files: { [`${desk}/Záhon 2.png`]: fixtureBytes('_attachments/záhon.png'), [`${desk}/Cena (1).pdf`]: fixtureBytes('_attachments/Rozpočet.pdf') } });
  await end(page);
  await core.paste(page, { files: [{ name: 'image.png', type: 'image/png', bytes: fixtureBytes('_attachments/záhon.png') }] });
  const pasted = swap(PSANI, 'První věta.\n', 'První věta.\n\n![Psaní 1](../_attachments/Pasted%20image%2020261213100000.png)\n');
  await savedIs(core, W.psani, pasted, 'a pasted image: its object\'s title and its path');
  const r = await (await must(editorBody(page).getByText('Poslední věta.', { exact: true }), 'the last paragraph')).boundingBox();
  assert.ok(r, 'the last paragraph has a box');
  await core.dropFiles([`${desk}/Záhon 2.png`, `${desk}/Cena (1).pdf`], { x: Math.round(r!.x + 20), y: Math.round(r!.y + r!.height / 2) });
  const media = '![Záhon 2](../_attachments/Záhon%202.png)\n\n[Cena (1).pdf](../_attachments/Cena%20%281%29.pdf)';
  const t = await fileWhen(core, W.psani, (x) => !!x?.includes(media), 4000);
  assert.ok(t?.includes(media), `dropped files, in their order: ${JSON.stringify(body(t))}`);
  assert.ok(!t!.includes('[['), 'no old form in the note');
});

test('fr_fmt_14_ac17_callouts_and_mindmaps', async ({ page }) => {
  // `/callout` and its title.
  let core = await open(page);
  await end(page, 'Poslední věta.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/callout');
  await must(slashMenu(page), 'the / menu');
  await sleep(200);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Důležité');
  await savedIs(core, W.psani, PSANI + '\n> **Note: Důležité**  \n', '/callout');
  // `/mindmap`, two topics.
  core = await open(page);
  await end(page, 'Poslední věta.');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/mindmap');
  await must(slashMenu(page), 'the / menu');
  await sleep(200);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Kořen');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await page.keyboard.type('Větev');
  await savedIs(core, W.psani, PSANI + '\n**Mindmap**\n\n- Kořen\n  - Větev\n', '/mindmap');
  // A list wrapped in a mindmap, then another layout.
  core = await open(page);
  await end(page, 'Hrad');
  await turnInto(page, 'Mindmap');
  const wrapped = swap(PSANI, '- Praha\n  - Hrad\n', '**Mindmap**\n\n- Praha\n  - Hrad\n');
  await savedIs(core, W.psani, wrapped, 'wrap in mindmap');
  const spider = await must(main(page).getByRole('radio', { name: 'Spider: branches on both sides', exact: true }), 'the layout control');
  await spider.click();
  await savedIs(core, W.psani, swap(wrapped, '**Mindmap**', '**Mindmap: spider**'), 'the layout');
});

test('fr_fmt_14_ac17_quick_capture', async ({ page }) => {
  const core = await startCapture(page);
  await typeInCapture(page, 'Schůzka k webu\nProjít [[Plán webu]] do [[2026-10-20]], pak [[Ještě nenapsaná]].');
  await page.keyboard.press('Meta+Enter');
  const c = await eventually(() => creates(core), (x) => x.length > 0, 3000);
  assert.equal(c.length, 1, 'one capture_create');
  assert.equal(body(c[0].text), 'Projít [Plán webu](../Pages/Plán%20webu.md) do [2026-10-20](../Daily/2026-10-20.md), pak [[Ještě nenapsaná]].\n', 'links from Quick Notes/; one without a note stays (AC-19)');
  assert.equal(headerFault(c[0].text), null, 'SM4\'s header (AC-22)');
});

test('fr_fmt_14_ac17_inbox_link_to', async ({ page }) => {
  const core = await startInbox(page);
  await openTriage(page, 'Koupit mléko');
  await click(triageMenu(page).getByRole('menuitem', { name: 'Link to…', exact: true }), 'Link to…');
  const d = await must(page.getByRole('dialog', { name: 'Link "Koupit mléko" to…', exact: true }), 'the picker');
  await (await must(d.getByRole('combobox', { name: 'Find an object', exact: true }), 'Find an object')).fill('Plán');
  await sleep(200);
  await click(d.getByRole('option', { name: /Plán webu/ }).first(), 'Plán webu');
  const want = inboxOriginal(I.Q1).replace(/^modified: .*$/m, `modified: ${INBOX_NOW}`) + '\n[Plán webu](../Pages/Plán%20webu.md)\n';
  assert.equal(await fileWhen(core, I.Q1, (t) => t === want), want, 'only the new link; the old header keeps its layout (D-3206)');
});

// ------------------------------------------------------------------------------------------------ AC-18

test('fr_fmt_14_ac18_editing_keeps_the_old_form', async ({ page }) => {
  const old = oldText(W.vylet);
  for (const [after, typed, from, to, what] of [
    ['Jedeme vlakem', ' rychle', 'Jedeme vlakem', 'Jedeme vlakem rychle', 'a paragraph with three links'],
    ['Vyzvednout', ' určitě', 'Vyzvednout', 'Vyzvednout určitě', 'a callout'],
    ['první bod', ' dnes', 'první bod', 'první bod dnes', 'a list in a callout'],
  ] as const) {
    const core = await open(page, W.vylet);
    await end(page, after);
    await page.keyboard.type(typed);
    await savedIs(core, W.vylet, swap(old, from, to), `${what}: only the typed word`);
    const lines = (t: string | undefined) => (t ?? '').split('\n').slice(0, 7);
    assert.deepEqual(lines(noModified(await fileText(core, W.vylet))), lines(noModified(old)), 'the old header keeps its layout');
  }
  const core = await open(page, W.vylet);
  await end(page, 'Vyzvednout');
  await page.keyboard.type(' [[Zahrada]]');
  await savedIs(core, W.vylet, swap(old, 'Vyzvednout', 'Vyzvednout [Zahrada](./Zahrada.md)'), 'a link added in an old callout is new, the callout and the old link beside it stay');
});

// ------------------------------------------------------------------------------------------------ AC-19

test('fr_fmt_14_ac19_unresolved_links_keep_their_form', async ({ page }) => {
  const core = await open(page, W.psani, { vault: oldVault((f) => { f['.trash/Pages/Starý plán.md'] = sm4('0009', 'page', 'Starý plán') + 'Zahozeno.\n'; }) });
  await end(page);
  await page.keyboard.type(' [[Ještě nenapsaná]] [[Starý plán]] [[Čajovna]]');
  const want = pWith(' [[Ještě nenapsaná]] [[Starý plán]] [Čajovna](./Čajovna.md)');
  await savedIs(core, W.psani, want, 'no note, and a note in the trash: `[[…]]` stays; a known note beside them is written in the new form');
  await core.setFile('Pages/Ještě nenapsaná.md', sm4('0008', 'page', 'Ještě nenapsaná') + 'Už je.\n');
  await sleep(500);
  await end(page, 'Poslední věta.');
  await page.keyboard.type(' A dál.');
  await savedIs(core, W.psani, swap(want, 'Poslední věta.', 'Poslední věta. A dál.'), 'the link stays so when its note appears');
});

// ------------------------------------------------------------------------------------------------ AC-24

const MOVE = 'Viz [Čajovna](./Čajovna.md), [úkol](../Tasks/Koupit%20lístky.md#Postup) a ![Záhon|200](../_attachments/záhon.png) tady.';
const MOVED = 'Viz [Čajovna](../Pages/Čajovna.md), [úkol](../Tasks/Koupit%20lístky.md#Postup) a ![Záhon|200](../_attachments/záhon.png) tady.';
const ZDROJ = 'Pages/Zdroj.md';
const CIL = 'Quick Notes/Cíl.md';
const moveVault = () => oldVault((f) => {
  f[ZDROJ] = sm4('0011', 'page', 'Zdroj') + `Začátek.\n\n${MOVE}\n\nKonec.\n`;
  f[CIL] = sm4('0012', 'quick-note', 'Cíl') + 'Sem.\n';
});

test('fr_fmt_14_ac24_moved_text_keeps_its_targets', async ({ page }) => {
  for (const kind of ['copy', 'cut'] as const) {
    const core = await open(page, ZDROJ, { vault: moveVault() });
    await caretIn(page, 2, 'Viz ');
    await page.keyboard.press('Escape'); // selects the block (FR-EDT-13)
    const clip = await copyOrCut(page, kind);
    assert.ok(clip.plain.includes('Čajovna'), `${kind}: the block is on the clipboard: ${clip.plain}`);
    if (kind === 'cut') await savedIs(core, ZDROJ, swap(moveVault().files[ZDROJ], `${MOVE}\n\n`, ''), 'cut from its note');
    await gotoNote(page, 'Cíl');
    await end(page, 'Sem.');
    await page.keyboard.press('Enter');
    await paste(page, clip);
    await savedIs(core, CIL, moveVault().files[CIL] + `\n${MOVED}\n`, `${kind} and paste into a note in another folder`);
  }
});

test('fr_fmt_14_ac24_text_turned_into_an_object', async ({ page }) => {
  const core = await open(page, ZDROJ, { vault: moveVault() });
  const before = await core.files();
  await selectBlocks(page, 'Začátek.', 1);
  await page.keyboard.press('Meta+Shift+t');
  await needPopover(page, '⇧⌘T on two blocks');
  await clickConvert(typeRadio(page, 'Task'), 'radio "Task"');
  await clickConvert(convertButton(page), 'button "Convert"');
  const t = await eventually(async () => Object.entries(await core.files()).find(([p]) => p.startsWith('Tasks/') && !(p in before)), (x) => x !== undefined, 4000);
  assert.ok(t, 'the new task is written');
  // The task lies in Tasks/, beside the task it links to (SM3: `./` in the same folder).
  assert.ok(body(t![1]).includes(MOVED.replace('../Tasks/', './')), `its links lead to the same notes: ${JSON.stringify(t![1])}`);
  assert.equal(headerFault(t![1]), null, 'SM4\'s header (AC-22)');
});

test('fr_fmt_14_ac24_notes_created_from_templates', async ({ page }) => {
  const core = await open(page, W.psani, { vault: oldVault((f) => {
    f['_templates/Quick Note/Quick Note.md'] = 'Z šablony: [Čajovna](../../Pages/Čajovna.md).\n';
    f['.tegg/types/quick-note.yml'] = swap(f['.tegg/types/quick-note.yml'], 'review: true\n', 'review: true\ntemplate: _templates/Quick Note/Quick Note.md\n');
    f['_templates/Daily Note/Daily Note.md'] = 'Dnes v [čajovně](../../Pages/Čajovna.md), včera [2026-12-12](../../Daily/2026-12-12.md).\n';
  }) });
  await pressNewObject(page, '⌘N', 'Quick Note');
  await must(draftStatus(page), 'the unsaved Quick Note');
  await page.keyboard.type('Ze šablony');
  await page.keyboard.press('Enter');
  const q = await fileWhen(core, 'Quick Notes/Ze šablony.md', (t) => t !== undefined, 4000);
  assert.equal(body(q), 'Z šablony: [Čajovna](../Pages/Čajovna.md).\n', 'a Quick Note from its template');
  assert.equal(headerFault(q), null, 'SM4\'s header (AC-22)');
  await page.keyboard.press('Meta+d');
  await mustBeOn(page, '2026-12-13', '⌘D');
  await must(editorBody(page).getByText('Dnes v'), 'the template in the new day');
  await end(page, 'Dnes v ');
  await page.keyboard.type('naší ');
  const d = await fileWhen(core, 'Daily/2026-12-13.md', (t) => !!t?.includes('naší'), 4000);
  assert.equal(body(d), 'Dnes v naší [čajovně](../Pages/Čajovna.md), včera [2026-12-12](./2026-12-12.md).\n', 'a Daily Note from its template');
  assert.equal(headerFault(d), null, 'SM4\'s header (AC-22)');
});

test('fr_fmt_14_ac24_captures_and_appended_notes', async ({ page }) => {
  // Appended from Quick Notes/ to a note in Pages/.
  const { inboxVault } = await import('./capture-helpers');
  // D-3463: only `review: unreviewed` is in the Inbox, so Q4 (no value in the fixture) is given one.
  const v = inboxVault((f) => { f[I.Q4] = swap(swap(f[I.Q4], 'Viz [[Dvojník]] a [[Plán webu]].', 'Viz [dvojníka](./Dvojník.md) a [plán](../Pages/Plán%20webu.md).'), 'title: Bez stavu\n', 'title: Bez stavu\nreview: unreviewed\n'); });
  const core = await startInbox(page, { vault: v });
  await openTriage(page, 'Bez stavu');
  await click(triageMenu(page).getByRole('menuitem', { name: 'Append to…', exact: true }), 'Append to…');
  const d = await must(page.getByRole('dialog', { name: 'Append "Bez stavu" to…', exact: true }), 'the picker');
  await (await must(d.getByRole('combobox', { name: 'Find an object', exact: true }), 'Find an object')).fill('Plán');
  await sleep(200);
  await click(d.getByRole('option', { name: /Plán webu/ }).first(), 'Plán webu');
  const want = inboxOriginal(I.P2).replace(/^modified: .*$/m, `modified: ${INBOX_NOW}`) + '\n## Bez stavu\n\nViz [dvojníka](../Quick%20Notes/Dvojník.md) a [plán](./Plán%20webu.md).\n';
  assert.equal(await fileWhen(core, I.P2, (t) => t === want), want, 'the appended links lead to the same notes');
  assert.equal((await callsOf(core, 'note_write')).length >= 1, true, 'written through the app');
});
