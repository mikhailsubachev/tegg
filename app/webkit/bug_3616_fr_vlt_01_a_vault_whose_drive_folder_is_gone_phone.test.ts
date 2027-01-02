// Bug 3616 (D-3616; FR-VLT-01 AC-45): a synced vault whose Google Drive folder was deleted could not be removed from the
// phone. Tegg now says that the phone may hold the only copy, and `Remove anyway` removes it.
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { absent } from './helpers';
import { SHARED } from './android-helpers';
import { eventually, loadVault, main, must, openMenu, phonePage, tap, vaultSwitcher } from './phone-helpers';
import { needCommand, startSyncPhone, SYNCED_PATH, syncFake, T, type SyncHandle } from './phone-sync';
import { listedSoon, removeButton, undoButton, vaultsMenu } from './vault-remove';

test.use({ timezoneId: 'Europe/Prague' });

const [KNIHOVNA, SYNC] = ['Knihovna', 'sync'];
const dialog = (page: Page, text: string) => page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: text });
const removals = async (core: SyncHandle) => (await core.syncCalls()).filter((c) => c.cmd === 'sync_remove_vault').map((c) => [c.args, c.ok]);

test('bug_3616_fr_vlt_01_a_closed_vault_whose_drive_folder_is_gone', async ({ browser }) => {
  const page = await phonePage(browser);
  const core = await startSyncPhone(page, {
    vault: loadVault(KNIHOVNA, ['phone', 'new-empty/.tegg']), vaultPath: `${SHARED}/Documents/${KNIHOVNA}`, start: { state: 'open' },
    sync: syncFake({ route: 'shared', driveGone: true, closedPending: 3 }),
    recent: [{ name: KNIHOVNA, path: `${SHARED}/Documents/${KNIHOVNA}`, exists: true, synced: false }, { name: SYNC, path: SYNCED_PATH, exists: true, synced: true }],
  });
  await openMenu(page);
  await tap(page, vaultSwitcher(page), 'the vault switcher');
  const first = async () => {
    await tap(page, removeButton(vaultsMenu(page), SYNC), 'the × of sync');
    await tap(page, (await must(dialog(page, T.removeConfirm(SYNC)), 'the first question')).getByRole('button', { name: 'Remove', exact: true }), '"Remove"');
    return must(dialog(page, T.removeGone(SYNC)), 'the question about the folder that is gone');
  };
  await tap(page, (await first()).getByRole('button', { name: 'Cancel', exact: true }), '"Cancel"');
  assert.ok(await absent(dialog(page, T.removeGone(SYNC)), 3000), 'Cancel closes it');
  assert.deepEqual(await listedSoon(page, [KNIHOVNA, SYNC], [KNIHOVNA, SYNC]), [KNIHOVNA, SYNC], 'Cancel keeps the row');
  assert.deepEqual(await removals(core), [[{ path: SYNCED_PATH }, false]], 'asked once, nothing removed');
  await tap(page, (await first()).getByRole('button', { name: 'Remove anyway', exact: true }), '"Remove anyway"');
  assert.deepEqual(await listedSoon(page, [KNIHOVNA, SYNC], [KNIHOVNA]), [KNIHOVNA], 'the row goes, also with changes that never synced');
  assert.deepEqual((await removals(core)).at(-1), [{ path: SYNCED_PATH, anyway: true }, true], 'removed with the owner\'s answer');
  assert.equal(await undoButton(page).count(), 0, 'no Undo');
  await page.close();
});

test('bug_3616_fr_vlt_01_the_open_vault_whose_drive_folder_is_gone', async ({ browser }) => {
  // The page knows it already, or only the core finds out.
  for (const known of [true, false]) {
    const page = await phonePage(browser);
    const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ driveGone: true, ...(known ? { status: 'folderGone', pending: 3 } : { pending: 0 }) }) });
    await (await needCommand(main(page), 'sync.remove', T.remove)).click();
    if (!known) await (await must(dialog(page, T.removeConfirm(SYNC)), 'the first question')).getByRole('button', { name: 'Remove', exact: true }).click();
    const gone = await must(dialog(page, T.removeGone(SYNC)), 'the question about the folder that is gone');
    assert.equal((await removals(core)).filter(([, ok]) => ok).length, 0, 'nothing is removed yet');
    await gone.getByRole('button', { name: 'Remove anyway', exact: true }).click();
    assert.deepEqual(await eventually(async () => (await removals(core)).at(-1), (v) => v?.[1] === true, 3000), [{ anyway: true }, true], `removed (known: ${known})`);
    await page.close();
  }
});
