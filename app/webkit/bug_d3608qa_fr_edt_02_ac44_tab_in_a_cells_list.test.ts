// D-3608's QA review: the app's own Tab handling nested the item of a list in a cell instead of going to the next cell
// (docs/acceptance/editor.md FR-EDT-02 AC-44).
import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { editorBody, editorVault, eventually, fileText, openEditor } from './editor-helpers';

const PATH = 'Pages/Tabulka.md';
const text = '---\nid: 01JB0E0000000000000000T368\ntype: page\ntitle: Tabulka\ncreated: 2026-10-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\nÚvod.\n\n| á | č |\n|---|---|\n| <ul><li>Hala</li><li>Sál</li></ul> | ž |\n\nKonec.\n';

test('bug_d3608qa_fr_edt_02_ac44_tab_leaves_the_cell_and_not_the_list', async ({ page }) => {
  const vault = editorVault();
  vault.files[PATH] = text;
  const core = await openEditor(page, PATH, { vault });
  const item = editorBody(page).locator('td li').nth(1);
  for (const [key, typed, want] of [['Tab', 'x', '| <ul><li>Hala</li><li>Sál</li></ul> | x |'], ['Shift+Tab', 'y', '| á | y |']]) {
    await item.click();
    await page.keyboard.press(key);
    await page.keyboard.type(typed); // Tab selects the cell's text
    const t = await eventually(() => fileText(core, PATH), (x) => (x ?? '').includes(want), 4000);
    assert.ok(t?.includes(want), `${key}, then ${typed}:\n${t}`);
    assert.ok(t!.includes('| <ul><li>Hala</li><li>Sál</li></ul> |'), `${key}: the list stays:\n${t}`);
  }
});
