// Slice NH, part three (NH-3), L5p (projects `phone-webkit`, `phone-chromium`): the phone follows the type file.
// docs/acceptance/note-header.md RA38: FR-TYP-08 AC-22 (a type without Aliases and Source: the Properties tab of a note and
// of a new unsaved note; T1: opening writes nothing and an edit keeps both lines). Interface: docs/contracts/note-header.md
// §3.4, docs/contracts/android-note-tabs.md §6. Written from the criteria and the contracts only (D-61). 412 × 915.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, eventually, fileStateOf, flat, must, needBody, phonePage, seen, setCaret, sleep } from './phone-helpers';
import { needTabs, panelOf, propRow, propsList, startTabs, tabEl, tapTab, type TabsHandle } from './phone-tabs-helpers';

test.use({ timezoneId: 'Europe/Prague' });

const CESTA = 'Projekty/Cesta na Šumavu.md';
const TEXT = '---\nid: 01JB0T0000000000000000N301\ntype: projekt\ntitle: Cesta na Šumavu\naliases: [Alfa]\nstav: Běží\nsource: kniha\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-01T08:00:00+02:00\n---\nTrasa přes Kvildu.\n';
const PROJEKT = '.tegg/types/projekt.yml';
const PREVIEW = 'preview: [stav, období]\n';
const noModified = (t: string | undefined) => (t ?? '').replace(/^modified: .*$/m, 'modified: <x>');
const edit = (removed: string) => (f: Record<string, string>) => {
  assert.ok(f[PROJEKT].includes(PREVIEW), 'setup: projekt.yml has its preview line');
  f[PROJEKT] = f[PROJEKT].replace(PREVIEW, `${PREVIEW}${removed}`);
  f[CESTA] = TEXT;
};
async function openCesta(page: Page, removed: string): Promise<TabsHandle> {
  const core = await startTabs(page, { fixture: 'types', route: `note/${CESTA}`, edit: edit(removed), previewMode: 'off' });
  await needTabs(page, 'Cesta na Šumavu');
  return core;
}
const rowKeys = (page: Page) => propsList(page).first().evaluate((l) => [...l.querySelectorAll(':scope > li')].map((li) => li.getAttribute('data-row') ?? ''));

test('fr_typ_08_ac22_a_type_without_aliases_and_source', async ({ browser }) => {
  const page = await phonePage(browser);
  const core = await openCesta(page, 'removed: [aliases, source]\n');
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  await must(propRow(page, 'stav'), 'the row Stav', 4000);
  for (const k of ['aliases', 'source']) assert.equal(await propRow(page, k).count(), 0, `no row ${k}: ${(await rowKeys(page)).join(', ')}`);
  const other = await must(panelOf(page, 'properties').getByRole('button', { name: /Other properties \(2\)/ }), 'Other properties (2): aliases and source', 4000);
  await other.click();
  const list = panelOf(page, 'properties');
  const text = await eventually(async () => flat(await list.innerText()), (t) => t.includes('Alfa') && t.includes('kniha'));
  for (const s of ['aliases', 'Alfa', 'source', 'kniha']) assert.ok(text.includes(s), `Other properties shows ${s}: ${text}`);
  assert.equal(await list.locator('[data-row="other"], [data-row^="other"]').locator('input, textarea, select, [contenteditable="true"]').count(), 0, 'read-only');
  await assertZeroWrites(core, before, 'opening the note and its Properties tab');
  // An edit of the body keeps both lines byte for byte.
  await tapTab(page, 'note');
  await needBody(page, 'Cesta na Šumavu');
  await setCaret(page, 'Trasa přes Kvildu.', 'end');
  await page.keyboard.type(' A Modravu.');
  const after = await eventually(async () => (await core.files())[CESTA], (t) => !!t?.includes('Modravu'), 5000);
  assert.equal(noModified(after), noModified(TEXT.replace('Trasa přes Kvildu.', 'Trasa přes Kvildu. A Modravu.')), 'only the body and modified');
  assert.equal((await core.files())[PROJEKT], before.files[PROJEKT], 'the type file is untouched');
  await page.close();
});

test('fr_typ_08_ac22_a_type_with_them_keeps_both_rows', async ({ browser }) => {
  // The control of the test above, and FR-TYP-08 AC-21 on the phone: no `removed` line, or only one of them.
  const page = await phonePage(browser);
  const core = await openCesta(page, '');
  const before = await fileStateOf(core);
  await tapTab(page, 'properties');
  await must(propRow(page, 'source'), 'the row Source', 4000);
  assert.deepEqual((await rowKeys(page)).filter((k) => ['aliases', 'source'].includes(k)), ['aliases', 'source'], 'Aliases, then Source');
  await assertZeroWrites(core, before, 'an existing vault');
  await page.close();
  const one = await phonePage(browser);
  await openCesta(one, 'removed: [source]\n');
  await tapTab(one, 'properties');
  await must(propRow(one, 'aliases'), 'the row Aliases', 4000);
  assert.equal(await propRow(one, 'source').count(), 0, 'without Source: no row');
  await must(panelOf(one, 'properties').getByRole('button', { name: /Other properties \(1\)/ }), 'its value under Other properties (1)', 4000);
  await one.close();
});

test('fr_typ_08_ac22_a_new_unsaved_note_has_neither', async ({ browser }) => {
  const page = await phonePage(browser);
  const core = await startTabs(page, { fixture: 'types', route: 'new/projekt', edit: edit('removed: [aliases, source]\n'), previewMode: 'off' });
  await needBody(page, 'a new Projekt', 8000);
  const before = await fileStateOf(core);
  // A draft without note tabs shows its properties nowhere; with them, on the Properties tab.
  if (await seen(tabEl(page, 'properties'), 1500)) {
    await tapTab(page, 'properties');
    await must(propRow(page, 'stav'), 'a new Projekt: the row Stav', 4000);
  }
  await sleep(300);
  for (const k of ['aliases', 'source']) assert.equal(await page.locator(`[data-row="${k}"]`).count(), 0, `a new Projekt: no row ${k}`);
  assert.equal(await page.getByRole('textbox', { name: /^(Aliases|Source)$/ }).count(), 0, 'and no field');
  await assertZeroWrites(core, before, 'a new Projekt');
  await page.close();
});
