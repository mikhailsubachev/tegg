// Lists and headings in a table cell on the phone, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/
// android-edit.md FR-EDT-02 AC-47, D-3608 (what each does to the line is editor FR-EDT-02 AC-45). Contract
// docs/contracts/tables.md §4. Written from the ACs and the contract only (D-61). Every lookup is an assertion (TS-I1).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import {
  EDIT_NOW, PE, blockTypeGroup, editVault, eventually, formatBar, formatButton, keyboard, must, needBody, nfc, panel, setCaret, startPhone, tap, tapToEdit, type PhoneHandle,
} from './phone-helpers';
import { ime } from './phone-ime';
import { absent } from './helpers';

test.use({ timezoneId: 'Europe/Prague' });

const HEAD = '---\nid: 01JBAN3000000000000000E003\ntype: page\ntitle: Tabulka\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\n';
const TOP = '| Místo | Cena |\n|---|---|\n| Žižkov  | ';
const note = (cell: string) => `${HEAD}Úvod.\n\n${TOP}${cell} |\n| Čáslav  | 9 |\n`;

async function open(page: Page, cell: string): Promise<PhoneHandle> {
  const vault = editVault((files) => { files[nfc(PE.tabulka)] = note(cell); });
  const core = await startPhone(page, { vault, route: `note/${PE.tabulka}`, now: EDIT_NOW });
  await needBody(page, PE.tabulka);
  await tapToEdit(page, 'Úvod');
  await keyboard(page, true);
  await must(formatBar(page), 'the formatting bar');
  return core;
}
async function press(page: Page, name: string) {
  await tap(page, (await must(formatButton(page, name), `the bar's ${name}`)).first(), `the bar's ${name}`);
}
/** The bar's state of a button settles with the caret; `want` is its `aria-pressed` or `aria-disabled`. */
async function bar(page: Page, name: string, attr: 'aria-pressed' | 'aria-disabled', want: string, what: string) {
  assert.equal(await eventually(async () => (await formatButton(page, name).getAttribute(attr)) ?? 'false', (x) => x === want, 1500), want, `${what}: ${name} ${attr}`);
}
/** Waits until the file holds `cell` in the table, and nothing else of the note changed. */
async function saves(core: PhoneHandle, cell: string, what: string) {
  const want = note(cell).replace(/ +\|/g, ' |').replace(/^modified: .*$/m, `modified: ${EDIT_NOW}`);
  const read = async () => ((await core.files())[nfc(PE.tabulka)] ?? '');
  // the edited row may be written with other cell padding; the other lines may not
  const flat = (t: string) => t.replace(/ +\|/g, ' |');
  const t = await eventually(read, (x) => flat(x) === want, 4000);
  assert.equal(flat(t), want, what);
  assert.ok(t.endsWith('\n| Čáslav  | 9 |\n'), `${what}: the other row is byte-identical`);
}

test('fr_edt_02_ac47_headings_and_lists_from_the_bar', async ({ page }) => {
  const core = await open(page, 'Hala<br>Sál<br>Dvůr');
  await setCaret(page, 'Sál');
  await press(page, 'Heading');
  await tap(page, (await must(blockTypeGroup(page), 'the row Block type')).getByRole('radio', { name: 'Heading 2', exact: true }), 'Heading 2');
  await saves(core, 'Hala<h2>Sál</h2>Dvůr', 'Heading 2 on the caret\'s line');
  await bar(page, 'Heading', 'aria-pressed', 'true', 'in a heading');
  await setCaret(page, 'Dvůr');
  await bar(page, 'Heading', 'aria-pressed', 'false', 'in text');
  await press(page, 'Bulleted list');
  await saves(core, 'Hala<h2>Sál</h2><ul><li>Dvůr</li></ul>', 'Bulleted list');
  await bar(page, 'Bulleted list', 'aria-pressed', 'true', 'in an item');
  await bar(page, 'Checklist', 'aria-disabled', 'true', 'in a cell');
  await formatButton(page, 'Checklist').dispatchEvent('click');
  await ime(page, [{ enter: true }, { text: 'Žofín' }]); // the keyboard's Enter
  await saves(core, 'Hala<h2>Sál</h2><ul><li>Dvůr</li><li>Žofín</li></ul>', 'Checklist did nothing, Enter makes the next item');
  await press(page, 'Indent');
  await saves(core, 'Hala<h2>Sál</h2><ul><li>Dvůr<ul><li>Žofín</li></ul></li></ul>', 'Indent nests');
  await press(page, 'Outdent');
  await saves(core, 'Hala<h2>Sál</h2><ul><li>Dvůr</li><li>Žofín</li></ul>', 'Outdent un-nests');
  await press(page, 'Bulleted list');
  await saves(core, 'Hala<h2>Sál</h2><ul><li>Dvůr</li></ul>Žofín', 'a second tap turns the item into text');
  await bar(page, 'Bulleted list', 'aria-pressed', 'false', 'in text again');
  await setCaret(page, 'Úvod.');
  await bar(page, 'Checklist', 'aria-disabled', 'false', 'outside the table');
});

test('fr_edt_02_ac47_the_slash_panel_in_a_cell', async ({ page }) => {
  const core = await open(page, '<ul><li>Hala</li></ul>');
  await setCaret(page, 'Hala');
  await ime(page, [{ enter: true }, { text: '/' }]);
  const rows = (await must(panel(page, 'Insert block'), 'the panel Insert block')).getByRole('option');
  assert.deepEqual(await rows.evaluateAll((os) => os.map((o) => (o.getAttribute('aria-label') ?? (o as HTMLElement).innerText).split('\n')[0].trim())),
    ['Text', 'Heading 1', 'Heading 2', 'Heading 3', 'Bulleted list', 'Numbered list'], 'only the six rows');
  await tap(page, rows.filter({ hasText: 'Numbered list' }).first(), 'Numbered list');
  assert.ok(await absent(panel(page, 'Insert block'), 1500), 'a choice closes the panel');
  await ime(page, [{ text: 'Sál' }]);
  await saves(core, '<ol><li>Hala</li><li>Sál</li></ol>', 'Enter made the next item, the choice changes the list');
});
