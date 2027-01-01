// QA review of D-3609 (qa/reviews/vault-list-remove.md, findings 3, 4 and 9), L5: FR-VLT-01 AC-37, AC-39 with a core
// that answers late: clicks made before the answer don't lose or misplace `Undo`, and the focus stays in the menu.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, must, start } from './helpers';
import { linesSoon, listedSoon, removals, removeButton, removeWithMouse, undoButton, vaultRadio, vaultsMenu } from './vault-remove';

const ALL = ['Trezor', 'Knihovna', 'Recepty', 'Čtení'];
const at = (n: string) => `/Vaults/${n}`;
const line = (n: string) => [`Removed “${n}” from the list`];
const without = (...gone: string[]) => ALL.filter((n) => !gone.includes(n));

async function open(page: Page, slow: string, ms = 400) {
  const core = await start(page, { vaultPath: at('Trezor'), recent: ALL.map((name) => ({ name, path: at(name), exists: true })) });
  await showMenu(page);
  await core.delayCommand(slow, ms);
  return core;
}
async function showMenu(page: Page) {
  await page.getByRole('button', { name: 'Vault: Trezor. Switch vault', exact: true }).click();
  await must(vaultsMenu(page), 'menu "Vaults"');
}

test('bug_3609_fr_vlt_01_ac37_a_double_click_on_the_x_keeps_undo', async ({ page }) => {
  const core = await open(page, 'vault_recent_remove');
  await vaultRadio(page, 'Recepty').hover();
  await removeButton(vaultsMenu(page), 'Recepty').dblclick();
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_recent_remove' && c.ok !== undefined).length, (n) => n === 2, 3000);
  assert.deepEqual(await listedSoon(page, ALL, without('Recepty')), without('Recepty'));
  assert.deepEqual(await linesSoon(vaultsMenu(page), line('Recepty')), line('Recepty'), 'the line of the first click stays');
  await undoButton(page).click();
  assert.deepEqual(await listedSoon(page, ALL, ALL), ALL, 'and its Undo works');
});

test('bug_3609_fr_vlt_01_ac37_undo_during_a_later_removal_leaves_that_one_its_undo', async ({ page }) => {
  const core = await open(page, 'vault_recent_remove');
  await removeWithMouse(page, 'Recepty');
  await linesSoon(vaultsMenu(page), line('Recepty'));
  await removeWithMouse(page, 'Knihovna');
  await undoButton(page).click(); // the core hasn't answered yet
  assert.deepEqual(await linesSoon(vaultsMenu(page), line('Knihovna')), line('Knihovna'));
  assert.deepEqual(await listedSoon(page, ALL, without('Recepty', 'Knihovna')), without('Recepty', 'Knihovna'));
  await undoButton(page).click();
  assert.deepEqual(await listedSoon(page, ALL, without('Recepty')), without('Recepty'), 'only the latest removal is taken back');
  assert.equal((await core.calls()).filter((c) => c.cmd === 'vault_recent_restore').length, 1);
});

test('bug_3609_fr_vlt_01_ac37_closing_the_menu_during_a_removal_drops_its_line', async ({ page }) => {
  const core = await open(page, 'vault_recent_remove');
  await removeWithMouse(page, 'Recepty');
  await page.keyboard.press('Escape');
  await eventually(async () => (await core.calls()).filter((c) => c.cmd === 'vault_recent_remove' && c.ok !== undefined).length, (n) => n === 1, 3000);
  await showMenu(page);
  assert.deepEqual(await listedSoon(page, ALL, without('Recepty')), without('Recepty'));
  assert.equal(await undoButton(page).count(), 0, 'no Undo in the menu opened again');
});

test('bug_3609_fr_vlt_01_ac39_two_quick_removals_keep_the_focus_in_the_menu', async ({ page }) => {
  const core = await open(page, 'vault_recent_remove', 200);
  await removeWithMouse(page, 'Knihovna');
  await removeWithMouse(page, 'Recepty');
  assert.deepEqual(await listedSoon(page, ALL, without('Knihovna', 'Recepty')), without('Knihovna', 'Recepty'));
  assert.deepEqual(await removals(core), [[at('Knihovna')], [at('Recepty')]]);
  await page.keyboard.press('Escape');
  assert.ok(await eventually(async () => await vaultsMenu(page).count() === 0, Boolean, 2000), 'the menu still gets the keys');
});
