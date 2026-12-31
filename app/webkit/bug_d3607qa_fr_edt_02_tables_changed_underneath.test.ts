// QA review of the table editing slice (D-3607), L5: the note changes on disk while a table menu is open or a handle is
// dragged (FR-EDT-02 AC-37), and the palette's table commands while the focus is in an embedded note (AC-38).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { blockMenu, caretIn, editorBody, editorVault, eventually, fileText, must, openEditor, type FakeCoreHandle } from './editor-helpers';
import { absent, paletteDialog } from './helpers';
import { embedBody, embedTextbox, embedsVault, mustCaret, needTop, main, openEmbeds } from './embeds-helpers';

const PATH = 'Pages/Tabulka.md';
const front = '---\nid: 01JB0E0000000000000000T361\ntype: page\ntitle: Tabulka\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\n';
const ROWS = ['| Casa | 40 |', '| Žižkov | 120 |', '| Hala | 80 |'];
const note = (rows: string[]) => `${front}Úvod.\n\n| Místo | Počet |\n| --- | --- |\n${rows.join('\n')}\n\nKonec.\n`;
const THEIRS = note(['| Nová | 7 |', ...ROWS]);
const table = (page: Page) => editorBody(page).locator('table').first();
const cell = (page: Page, r: number, c: number) => table(page).locator('tr').nth(r).locator('th, td').nth(c);
const handle = (page: Page) => page.getByRole('button', { name: 'Row actions', exact: true });
const menu = (page: Page) => page.getByRole('menu', { name: 'Row actions', exact: true });

async function open(page: Page): Promise<FakeCoreHandle> {
  const vault = editorVault();
  vault.files[PATH] = note(ROWS);
  return openEditor(page, PATH, { vault });
}
async function hover(page: Page, r: number) {
  const b = (await (await must(cell(page, r, 1), `row ${r}`)).boundingBox())!;
  await page.mouse.move(b.x + b.width / 2 - 2, b.y + b.height / 2);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  return (await (await must(handle(page), 'the row handle')).boundingBox())!;
}
const reloaded = async (page: Page, text: string) =>
  assert.ok((await eventually(() => editorBody(page).first().innerText(), (t) => t.normalize('NFC').includes(text), 4000)).normalize('NFC').includes(text), 'the note is reloaded');

test('bug_d3607qa_fr_edt_02_ac37_a_reload_closes_an_open_row_menu', async ({ page }) => {
  const core = await open(page);
  await hover(page, 2);
  await handle(page).click();
  await must(menu(page), 'the row menu');
  await core.setFile(PATH, THEIRS);
  await reloaded(page, 'Nová');
  assert.ok(await absent(menu(page), 2000), 'the menu closes');
  await hover(page, 1);
  await handle(page).click();
  await must(menu(page), 'the menu opens again');
  assert.equal(await fileText(core, PATH), THEIRS, 'nothing was written');
});

test('bug_d3607qa_fr_edt_02_ac37_a_menu_does_not_outlive_its_table', async ({ page }) => {
  const core = await open(page);
  await hover(page, 2);
  await handle(page).click();
  await must(menu(page), 'the row menu');
  await core.setFile(PATH, `${front}Bez tabulky.\n`);
  await reloaded(page, 'Bez tabulky.');
  assert.ok(await absent(menu(page), 2000), 'the menu closes');
  await core.setFile(PATH, THEIRS);
  await reloaded(page, 'Nová');
  await hover(page, 1);
  assert.equal(await menu(page).count(), 0, 'the menu does not come back by itself');
});

test('bug_d3607qa_fr_edt_02_ac37_a_reload_cancels_a_drag', async ({ page }) => {
  const core = await open(page);
  const h = await hover(page, 3);
  const to = (await cell(page, 1, 1).boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 4, to.y + 3, { steps: 10 });
  await must(page.locator('.table-drop-line'), 'the drop line');
  await core.setFile(PATH, THEIRS);
  await reloaded(page, 'Nová');
  assert.ok(await absent(page.locator('.table-drop-line'), 2000), 'the drop line goes');
  await page.mouse.move(to.x + 6, to.y + 5, { steps: 2 });
  await page.mouse.up();
  await page.keyboard.press('Meta+s');
  await new Promise((r) => setTimeout(r, 1500)); // fixed-wait: a wrong move would be saved within 1 s (D-179)
  assert.equal(await fileText(core, PATH), THEIRS, 'no row is moved');
});

test('bug_d3607qa_fr_edt_02_ac38_no_table_command_on_the_host_from_an_embed', async ({ page }) => {
  const vault = embedsVault();
  const text = note(ROWS).replace('Konec.\n', 'Konec.\n\n![[Upravitelná]]\n');
  vault.files[PATH] = text;
  const core = await openEmbeds(page, PATH, { vault });
  await cell(page, 2, 1).click();
  const embed = await needTop(main(page), 0, 'the embed');
  await must(embedBody(embed), 'its body');
  await mustCaret(await must(embedTextbox(embed, 'Upravitelná'), 'the embedded editor'), 'První odstavec k úpravě.', 'caret in the embed');
  await page.keyboard.press('Meta+k');
  const palette = await must(paletteDialog(page), 'the palette');
  await page.keyboard.type('Table: Delete row');
  const option = await must(palette.getByRole('option').filter({ hasText: 'Table: Delete row' }), 'the command');
  assert.equal(await option.getAttribute('aria-disabled'), 'true', 'it is disabled');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 1500)); // fixed-wait: a wrong edit would be saved within 1 s (D-179)
  assert.equal(await fileText(core, PATH), text, 'the host note is unchanged');
});

test('bug_d3607qa_fr_edt_02_ac38_the_block_menu_offers_no_delete_of_the_header', async ({ page }) => {
  await open(page);
  await caretIn(page, 2, 'Místo');
  await page.keyboard.press('Meta+/');
  const m = await must(blockMenu(page), 'the block menu');
  const off = (name: string) => m.getByRole('menuitem', { name, exact: true }).getAttribute('aria-disabled');
  assert.equal(await off('Delete row'), 'true', 'the header row is not deleted');
  assert.notEqual(await off('Delete column'), 'true', 'a column can be');
});
