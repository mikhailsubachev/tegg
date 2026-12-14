// QA review of slice NH, part two (docs/acceptance/note-header.md FR-TYP-08 AC-17): regressions found before the merge.
// - After adding a tag the focus is on `Add tag`, so a second ⏎ doesn't open the new tag's page.
// - An item of `tags` that isn't text keeps its bytes when another tag is added or removed.
// - The add field closes when a merge starts and doesn't come back after it.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, focused, must, start } from './helpers';
import { P, typesVault } from './types-helpers';

const row = (page: Page) => page.locator('[data-note-tags]');
const field = (page: Page) => row(page).getByRole('combobox', { name: 'Tag', exact: true });
const PORADA = P.porada.normalize('NFC');

async function porada(page: Page, tags = 'tags: [finance, q4]') {
  await page.addInitScript((r) => { (window as any).__TEGG_ROUTE__ = r; }, `note/${PORADA}`);
  const vault = typesVault();
  vault.files[PORADA] = vault.files[PORADA].replace('tags: [finance, q4]', tags);
  const core = await start(page, { vault, last: null });
  await must(row(page), 'the tags row', 8000);
  return core;
}
async function add(page: Page, tag: string) {
  await row(page).getByRole('button', { name: 'Add tag', exact: true }).click();
  await (await must(field(page), 'the field')).fill(tag);
  await page.keyboard.press('Enter');
}

test('bug_nhqa_fr_typ_08_focus_after_adding_a_tag', async ({ page }) => {
  await porada(page);
  await add(page, 'rozpočet');
  await must(row(page).getByRole('link', { name: '#rozpočet', exact: true }), '#rozpočet');
  assert.equal(await eventually(async () => (await focused(page)).label, (l) => l === 'Add tag', 1500), 'Add tag');
});

test('bug_nhqa_fr_typ_08_other_items_keep_their_bytes', async ({ page }) => {
  const core = await porada(page, 'tags: [2024, q4, finance]');
  const file = (want: string) => eventually(async () => (await core.files())[PORADA].split('\n').find((l) => l.startsWith('tags:')), (l) => l === want, 3000);
  await add(page, 'dílna');
  assert.equal(await file('tags: [2024, q4, finance, dílna]'), 'tags: [2024, q4, finance, dílna]');
  await row(page).getByRole('link', { name: '#q4', exact: true }).focus();
  await page.keyboard.press('Backspace');
  assert.equal(await file('tags: [2024, finance, dílna]'), 'tags: [2024, finance, dílna]');
});

test('bug_nhqa_fr_typ_08_a_nested_value_makes_the_row_read_only', async ({ page }) => {
  await porada(page, 'tags: [finance, {a: b}]');
  await must(row(page).getByRole('link', { name: '#finance', exact: true }), '#finance');
  assert.equal(await row(page).getByRole('button').count(), 0, 'no × and no +');
});

test('bug_nhqa_fr_typ_08_field_closes_when_a_merge_starts', async ({ page }) => {
  const core = await porada(page);
  await page.getByRole('textbox', { name: 'Note body' }).click();
  await page.keyboard.type('!');
  await row(page).getByRole('button', { name: 'Add tag', exact: true }).click();
  await must(field(page), 'the field');
  await core.setFile(PORADA, (await core.files())[PORADA].replace('nálada: dobrá', 'nálada: skvělá'), { silent: true });
  const dialog = await must(page.getByRole('dialog', { name: 'Note changed outside Tegg', exact: true }), 'the merge dialog', 4000);
  assert.equal(await field(page).count(), 0, 'the field is closed');
  await dialog.getByRole('button', { name: 'Keep mine', exact: true }).click();
  await eventually(() => page.getByRole('dialog').count(), (n) => n === 0, 3000);
  await must(row(page).getByRole('button', { name: 'Add tag', exact: true }), 'Add tag is back');
  assert.equal(await field(page).count(), 0, 'and the field stays closed');
});
