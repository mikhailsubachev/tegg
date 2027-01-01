// D-3609, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md FR-VLT-01 AC-43: a synced
// vault that isn't open is removed from the menu `Vaults` and from the chooser only after the question, with
// `sync_remove_vault { path }`, and is refused with changes that aren't on Google Drive. Contract
// docs/contracts/android-sync.md §28, ms3-shell.md §12.6. That the core's `vault_recent_remove` refuses a synced vault
// can't be seen here (the fake answers). Written from the AC and the contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { absent } from './helpers';
import { chooser, SHARED } from './android-helpers';
import { eventually, loadVault, must, openMenu, phonePage, seen, tap, vaultSwitcher, type PhoneOptions } from './phone-helpers';
import { startSyncPhone, SYNCED_PATH, syncFake, T, type SyncFakeOptions, type SyncHandle } from './phone-sync';
import { actionItem, flat, linesSoon, listedSoon, opens, removals, removeButton, undoButton, vaultsMenu } from './vault-remove';

test.use({ timezoneId: 'Europe/Prague' });

const at = (name: string) => `${SHARED}/Documents/${name}`;
const [KNIHOVNA, SYNC, CTENI, SMAZANY, STARY] = ['Knihovna', 'sync', 'Čtení', 'Smazaný', 'Starý'];
const ALL = [KNIHOVNA, SYNC, CTENI, SMAZANY, STARY];
const local = (name: string) => ({ name, path: at(name), exists: ![SMAZANY, STARY].includes(name), synced: false });
const synced = (exists = true) => ({ name: SYNC, path: SYNCED_PATH, exists, synced: true });

/** `Knihovna` (shared storage) is open; the synced vault `sync` is only on the list. */
async function open(page: Page, o: { sync?: SyncFakeOptions; recent?: PhoneOptions['recent'] } = {}): Promise<SyncHandle> {
  const core = await startSyncPhone(page, {
    vault: loadVault(KNIHOVNA, ['phone', 'new-empty/.tegg']), vaultPath: at(KNIHOVNA), start: { state: 'open' }, sync: syncFake({ route: 'shared', ...o.sync }),
    recent: o.recent ?? [local(KNIHOVNA), synced(), local(CTENI)],
  });
  await showMenu(page);
  return core;
}
async function showMenu(page: Page) {
  if (await seen(vaultsMenu(page), 300)) return;
  await openMenu(page);
  await tap(page, vaultSwitcher(page), 'the vault switcher');
  await must(vaultsMenu(page), 'menu "Vaults"');
}
const question = (page: Page) => page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: T.removeConfirm(SYNC) });
/** Taps the × of `sync` in `scope` and returns the question. */
async function ask(page: Page, scope: Locator): Promise<Locator> {
  await tap(page, removeButton(scope, SYNC), `the button "Remove ${SYNC} from the list"`);
  return must(question(page), `the question "${T.removeConfirm(SYNC)}"`);
}
const syncRemovals = async (core: SyncHandle) => (await core.syncCalls()).filter((c) => c.cmd === 'sync_remove_vault').map((c) => c.args);
const answer = async (page: Page, dialog: Locator, name: 'Remove' | 'Cancel') => {
  await tap(page, dialog.getByRole('button', { name, exact: true }), `"${name}" in the question`);
  assert.ok(await absent(question(page), 3000), `"${name}" closes the question`);
};

test('fr_vlt_01_ac43_remove_a_synced_vault_that_is_not_open', async ({ browser }) => {
  // In the menu, after an earlier removal that could be undone.
  const page = await phonePage(browser);
  const core = await open(page);
  await tap(page, removeButton(vaultsMenu(page), CTENI), `the × of ${CTENI}`);
  const earlier = [`Removed “${CTENI}” from the list`];
  assert.deepEqual(await linesSoon(vaultsMenu(page), earlier), earlier, 'setup: an earlier removal with its line');
  let q = await ask(page, vaultsMenu(page));
  assert.deepEqual(await syncRemovals(core), [], 'nothing is removed before Remove');
  await answer(page, q, 'Cancel');
  await showMenu(page);
  assert.deepEqual(await listedSoon(page, ALL, [KNIHOVNA, SYNC]), [KNIHOVNA, SYNC], 'Cancel keeps the row');
  q = await ask(page, vaultsMenu(page));
  assert.deepEqual(await syncRemovals(core), [], 'Cancel removed nothing');
  await answer(page, q, 'Remove');
  assert.deepEqual(await eventually(() => syncRemovals(core), (v) => v.length > 0, 3000), [{ path: SYNCED_PATH }], 'Remove sends one sync_remove_vault with its path');
  await showMenu(page);
  assert.deepEqual(await listedSoon(page, ALL, [KNIHOVNA]), [KNIHOVNA], 'the row goes');
  assert.deepEqual(await linesSoon(vaultsMenu(page), []), [], 'no line, also none of the earlier removal');
  assert.equal(await undoButton(page).count(), 0, 'no Undo, also none of the earlier removal');
  assert.deepEqual(await removals(core), [[at(CTENI)]], 'no vault_recent_remove for the synced vault');
  assert.equal(await vaultsMenu(page).getByRole('menuitemradio', { checked: true }).count(), 1, `${KNIHOVNA} stays open`);
  assert.equal(await core.seenChooser(), false, 'the chooser never showed');
  assert.deepEqual(await opens(core), [], 'no vault was opened');
  await page.close();

  // On the chooser, which stays: the line of an earlier removal goes too.
  const p2 = await phonePage(browser);
  const c2 = await startSyncPhone(p2, { vault: null, start: { state: 'none' }, wait: 'chooser', recent: [synced(), local(KNIHOVNA), local(CTENI)] });
  const rows = async () => (await chooser(p2).locator('[data-command="vault.openRecent"]').allInnerTexts()).map((t) => [SYNC, KNIHOVNA, CTENI].find((n) => flat(t).startsWith(n)) ?? flat(t));
  await tap(p2, removeButton(chooser(p2), CTENI), `the chooser: the × of ${CTENI}`);
  assert.deepEqual(await linesSoon(chooser(p2), earlier), earlier, 'the chooser: an earlier removal with its line');
  await answer(p2, await ask(p2, chooser(p2)), 'Cancel');
  assert.deepEqual(await rows(), [SYNC, KNIHOVNA], 'the chooser: Cancel keeps the row');
  q = await ask(p2, chooser(p2));
  assert.deepEqual(await syncRemovals(c2), [], 'the chooser: nothing is removed before Remove');
  await answer(p2, q, 'Remove');
  assert.deepEqual(await eventually(rows, (v) => v.length === 1, 3000), [KNIHOVNA], 'the chooser: the row goes');
  assert.deepEqual(await syncRemovals(c2), [{ path: SYNCED_PATH }], 'the chooser: one sync_remove_vault with its path');
  assert.deepEqual(await removals(c2), [[at(CTENI)]], 'the chooser: no vault_recent_remove for the synced vault');
  assert.deepEqual(await linesSoon(chooser(p2), []), [], 'the chooser: no line, also none of the earlier removal');
  assert.equal(await undoButton(p2).count(), 0, 'the chooser: no Undo');
  await p2.close();
});

test('fr_vlt_01_ac43_refused_with_changes_not_on_google_drive', async ({ browser }) => {
  for (const [sync, text] of [[{ closedPending: 3 }, T.removeRefused(3)], [{ cantCheck: true }, T.removeCantCheck]] as [SyncFakeOptions, string][]) {
    const page = await phonePage(browser);
    const core = await open(page, { sync });
    await tap(page, (await ask(page, vaultsMenu(page))).getByRole('button', { name: 'Remove', exact: true }), '"Remove" in the question');
    const body = await eventually(async () => flat(await page.locator('body').innerText()), (t) => t.includes(text), 3000);
    assert.ok(body.includes(text), `refused with "${text}"`);
    assert.deepEqual((await core.syncCalls()).filter((c) => c.cmd === 'sync_remove_vault').map((c) => [c.args, c.ok]), [[{ path: SYNCED_PATH }, false]], `${text}: asked once, for its path`);
    const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: text });
    if (await seen(dialog, 300)) { await page.keyboard.press('Escape'); assert.ok(await absent(dialog, 3000), `${text}: the refusal can be closed`); }
    await showMenu(page);
    assert.deepEqual(await listedSoon(page, ALL, [KNIHOVNA, SYNC, CTENI]), [KNIHOVNA, SYNC, CTENI], `${text}: the row stays`);
    assert.equal(await undoButton(page).count(), 0, `${text}: no Undo`);
    assert.deepEqual(await removals(core), [], `${text}: no vault_recent_remove`);
    assert.equal(await core.seenChooser(), false, `${text}: ${KNIHOVNA} stays open`);
    await page.close();
  }
});

test('fr_vlt_01_ac43_vaults_not_found_never_contain_a_synced_one', async ({ page }) => {
  const core = await open(page, { recent: [local(KNIHOVNA), synced(false), local(SMAZANY), local(STARY)] });
  await tap(page, actionItem(page, 'Remove 2 vaults not found'), 'menuitem "Remove 2 vaults not found" (the synced vault, not found too, isn\'t counted)');
  const want = [KNIHOVNA, SYNC];
  assert.deepEqual(await listedSoon(page, ALL, want), want, 'the two go, the synced vault stays');
  assert.deepEqual(await removals(core), [[at(SMAZANY), at(STARY)].sort()], 'one vault_recent_remove, without the synced vault');
  assert.deepEqual(await syncRemovals(core), [], 'no sync_remove_vault');
});
