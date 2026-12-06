// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md RA23, RA24:
// - FR-SET-01 AC-15 (Settings › Sync: the row after Vault, the page's parts in order, Sync now, the statuses, a Drive
//   folder rename, the switches, zero vault writes);
// - FR-SET-01 AC-16 (Sign out of Google, Remove from this phone: the confirmations, the refusal with the count);
// - FR-SYN-21 AC-1 (L5p: a vault in shared storage shows only `sync.sharedVault`);
// - FR-SYN-20 AC-11 (L5p: the list of items Tegg doesn't sync, names and kinds);
// - FR-SYN-20 AC-13 (L5p: the page's part of RA21: `visible`/`hidden` signals, the flush before a run, the switch);
// - after the QA review (contract §23, D-2792, D-2796): FR-SYN-20 AC-16 (L5p: `Deletions held` on the card and the
//   status line, `Move to Drive's trash`, `Download them again`), FR-SET-01 AC-16 (`Remove` refused with `CantCheck`).
// Contract docs/contracts/android-sync.md §10.1…§10.5, §12.2, §12.3, §13.2; fixture tests/fixtures/vaults/sync/ over
// shell/ + new-empty/.tegg/. `{count} files` is the fake's 26, the fixture's Full files (D-2765; AC-Test-Change
// D-2784, approved by the owner). Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { assertZeroWrites, eventually, fileStateOf, flat, h1Is, main, must, nfc, sleep } from './phone-helpers';
import { chooser } from './android-helpers';
import { needCommand, P, startSyncPhone, statusLine, switchNamed, syncFake, T, type SyncStatus } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const mainText = async (page: Page) => flat(await main(page).first().innerText().catch(() => ''));
async function inOrder(page: Page, parts: string[], what: string) {
  const text = await eventually(() => mainText(page), (t) => parts.every((p) => t.includes(nfc(p))), 4000);
  const at = parts.map((p) => text.indexOf(nfc(p)));
  assert.deepEqual(parts.filter((_, i) => at[i] < 0), [], `${what}: every part is shown (main: "${text.slice(0, 400)}")`);
  assert.deepEqual([...at].sort((a, b) => a - b), at, `${what}: in this order: ${parts.join(' | ')}`);
}
const settled = (page: Page, text: string, ms = 3000) => eventually(() => mainText(page), (t) => t.includes(nfc(text)), ms).then((t) => t.includes(nfc(text)));

// ------------------------------------------------------------------------------------------------ FR-SET-01 AC-15

test('fr_set_01_ac15_settings_sync', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings' });
  const before = await fileStateOf(core);
  assert.ok(await h1Is(page, 'Settings'), 'settings opens');
  const links = (await main(page).getByRole('link').allInnerTexts()).map(flat);
  const vault = links.indexOf('Vault');
  assert.ok(vault >= 0 && links[vault + 1] === T.title, `settings lists Sync right after Vault: ${links.join(', ')}`);
  await main(page).getByRole('link', { name: T.title, exact: true }).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync opens with the title Sync');
  await inOrder(page, [T.upToDate, `${T.last('11:58')} · ${T.files(26)}`, T.now, T.account, 'test@example.invalid', T.folder, 'My Drive/Tegg/sync', T.auto, T.allAttachments, T.explain, T.privateNote, T.signOut, T.remove], 'RA23\'s parts');
  for (const user of ['test@example.invalid', 'My Drive/Tegg/sync']) {
    const el = await must(main(page).getByText(user, { exact: true }), user);
    assert.equal(await el.evaluate((e) => !!e.closest('[data-user-content]')), true, `${user} is user content`);
  }
  const auto = await must(switchNamed(page, T.auto), `the switch ${T.auto}`);
  const all = await must(switchNamed(page, T.allAttachments), `the switch ${T.allAttachments}`);
  assert.equal(await auto.getAttribute('aria-checked'), 'true', 'Sync on start and after saving: on by default');
  assert.equal(await all.getAttribute('aria-checked'), 'false', 'Download all attachments: off by default');
  // the switches: machine-local (sync_settings_set), never the vault
  await auto.click();
  assert.equal(await eventually(() => auto.getAttribute('aria-checked'), (v) => v === 'false', 2000), 'false', 'the switch turns off');
  const set = (await core.syncCalls()).filter((c) => c.cmd === 'sync_settings_set');
  assert.deepEqual(set.map((c) => c.args), [{ auto: false }], 'one sync_settings_set { auto: false }');
  await auto.click();
  await sleep(300);
  await assertZeroWrites(core, before, 'Settings › Sync (reading, the switches)');
  // the statuses of RA24
  const titles: [SyncStatus, number, string][] = [
    ['offline', 0, T.offline], ['retrying', 0, T.retrying], ['paused', 0, T.paused], ['needsSignIn', 0, T.signInAgain], ['folderGone', 0, T.folderGone],
    ['driveFull', 0, T.full], ['signedOut', 0, T.signedOut], ['syncing', 4, T.syncing(4)], ['upToDate', 0, T.upToDate],
  ];
  for (const [status, remaining, title] of titles) {
    await core.set({ status, remaining });
    assert.ok(await settled(page, title), `status ${status}: the card shows "${title}"`);
  }
  await core.set({ status: 'offline' });
  assert.ok(await settled(page, T.offlineText), 'Offline shows sync.offlineText');
  await core.set({ status: 'driveFull' });
  assert.ok(await settled(page, T.fullText), 'Drive full shows sync.fullText');
  await core.set({ status: 'upToDate' });
  // Sync now with one file changed on Drive: Syncing 1 file…, then Up to date
  await (await needCommand(main(page), 'sync.now', T.now)).click();
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_now'), (v) => v, 2000), 'Sync now calls sync_now');
  const seenOne = core.run('full', { files: 1, stepMs: 800 });
  seenOne.catch(() => undefined); // awaited below; a failed assertion before that closes the page
  assert.ok(await settled(page, T.syncing(1), 2500), 'Syncing 1 file… (the one form)');
  await seenOne;
  assert.ok(await settled(page, T.upToDate), 'then Up to date');
  // a Drive rename of the folder shows after the next run
  await core.set({ folderPath: 'My Drive/Tegg/Osobní' });
  assert.ok(await settled(page, 'My Drive/Tegg/Osobní'), 'the renamed folder\'s path');
});

test('fr_set_01_ac15_switches_after_a_cold_start', async ({ page }) => {
  await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ auto: false, allAttachments: true, status: 'paused' }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  assert.equal(await (await must(switchNamed(page, T.auto), T.auto)).getAttribute('aria-checked'), 'false', 'auto stays off (read from the sync state)');
  assert.equal(await (await must(switchNamed(page, T.allAttachments), T.allAttachments)).getAttribute('aria-checked'), 'true', 'all attachments stays on');
  assert.ok(await settled(page, T.paused), 'the status Automatic sync is off');
});

// ------------------------------------------------------------------------------------------------ FR-SET-01 AC-16

test('fr_set_01_ac16_sign_out_and_remove', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ pending: 2, conflicts: [{ kind: 'both', path: P.vylet, copy: 'Pages/Výlet (conflict 2026-10-14 12-00).md', foundAt: '2026-10-14T12:00:00+02:00' }] }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  // Remove from this phone with pending changes and an open conflict: refused with the count 3
  await (await needCommand(main(page), 'sync.remove', T.remove)).click();
  assert.ok(await eventually(async () => flat(await page.locator('body').innerText()), (t) => t.includes(T.removeRefused(3)), 3000).then((t) => t.includes(T.removeRefused(3))), `refused: "${T.removeRefused(3)}"`);
  await page.keyboard.press('Escape').catch(() => undefined);
  assert.equal(await core.seenChooser(), false, 'nothing removed: no chooser');
  // Sign out of Google: the confirmation, then Signed out and no request
  await (await needCommand(main(page), 'sync.signOut', T.signOut)).click();
  const dialog = await must(page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: T.signOutConfirm }), `the confirmation "${T.signOutConfirm}"`);
  await dialog.getByRole('button', { name: T.signOut }).or(dialog.getByRole('button', { name: /sign out/i })).first().click();
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_sign_out'), (v) => v, 2000), 'sync_sign_out is called');
  assert.ok(await settled(page, T.signedOut), 'the status is Signed out');
  const n = (await core.syncCalls()).length;
  await sleep(1500);
  assert.deepEqual((await core.syncCalls()).slice(n).filter((c) => !['sync_state', 'sync_signal'].includes(c.cmd)).map((c) => c.cmd), [], 'after sign-out the page asks for no run, fetch or folder');
  // Remove with nothing pending: the confirmation names the vault, then the chooser
  await core.set({ pending: 0, conflicts: [] });
  await (await needCommand(main(page), 'sync.remove', T.remove)).click();
  const confirm = await must(page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: T.removeConfirm('sync') }), `the confirmation "${T.removeConfirm('sync')}"`);
  await confirm.getByRole('button', { name: T.remove }).or(confirm.getByRole('button', { name: /remove/i })).first().click();
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_remove_vault' && c.ok), (v) => v, 2000), 'sync_remove_vault is called and succeeds');
  await must(chooser(page), 'the chooser shows', 5000);
});

// §23.3 (D-2796): a pending count that can't be read refuses Remove with `CantCheck`.
test('fr_set_01_ac16_remove_refused_when_it_cant_check', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ pending: 0, cantCheck: true }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  await (await needCommand(main(page), 'sync.remove', T.remove)).click();
  // The page may confirm first (nothing pending in its state); the core then refuses.
  const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog')).filter({ hasText: T.removeConfirm('sync') });
  if (await confirm.first().isVisible().catch(() => false) || (await eventually(() => confirm.count(), (n) => n > 0, 1000)) > 0) {
    await confirm.first().getByRole('button', { name: T.remove }).or(confirm.first().getByRole('button', { name: /remove/i })).first().click();
  }
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_remove_vault' && c.ok === false), (v) => v, 3000), 'sync_remove_vault is asked and refuses (CantCheck)');
  const shown = await eventually(async () => flat(await page.locator('body').innerText()), (t) => t.includes(T.removeCantCheck), 3000);
  assert.ok(shown.includes(T.removeCantCheck), `refused: "${T.removeCantCheck}"`);
  await sleep(500);
  assert.equal(await core.seenChooser(), false, 'nothing removed: no chooser');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-16 (L5p)

test('fr_syn_20_ac16_brake_on_mass_deletes', async ({ page }) => {
  // The card on Settings › Sync, and `Move to Drive's trash`.
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ status: 'deletionsHeld', held: 21 }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  assert.ok(await settled(page, T.deletionsHeld(21)), `the card: "${T.deletionsHeld(21)}"`);
  const trash = await needCommand(main(page), 'sync.heldTrash', T.heldTrash);
  assert.equal(flat(await trash.innerText()), T.heldTrash, `the button reads "${T.heldTrash}"`);
  const download = await needCommand(main(page), 'sync.heldDownload', T.heldDownload);
  assert.equal(flat(await download.innerText()), T.heldDownload, `the button reads "${T.heldDownload}"`);
  await trash.click();
  const held = await eventually(async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_held').map((c) => c.args), (x) => x.length > 0, 2000);
  assert.deepEqual(held, [{ choice: 'trash' }], 'Move to Drive\'s trash: sync_held { choice: "trash" }, once');
  assert.ok(await settled(page, T.upToDate), 'then the card is Up to date');
  assert.equal(await page.locator('[data-command="sync.heldTrash"], [data-command="sync.heldDownload"]').count(), 0, 'and the buttons are gone');
  // The status line on a note, until resolved; a tap opens Settings › Sync; `Download them again`.
  const other = await page.context().newPage();
  const c2 = await startSyncPhone(other, { route: `note/${P.vylet}`, sync: syncFake({ status: 'deletionsHeld', held: 21 }) });
  assert.ok(await h1Is(other, 'Výlet', 5000), 'Výlet opens');
  const line = await eventually(async () => flat(await statusLine(other).first().innerText().catch(() => '')), (t) => t.includes(T.deletionsHeld(21)), 3000);
  assert.ok(line.includes(T.deletionsHeld(21)), `the status line: "${T.deletionsHeld(21)}" (got "${line}")`);
  await sleep(1200);
  assert.ok(flat(await statusLine(other).first().innerText().catch(() => '')).includes(T.deletionsHeld(21)), 'it stays until resolved');
  await (await needCommand(other, 'sync.open', 'the status line')).click();
  assert.ok(await h1Is(other, T.title), 'a tap on the line opens settings/sync');
  await (await needCommand(main(other), 'sync.heldDownload', T.heldDownload)).click();
  const held2 = await eventually(async () => (await c2.syncCalls()).filter((c) => c.cmd === 'sync_held').map((c) => c.args), (x) => x.length > 0, 2000);
  assert.deepEqual(held2, [{ choice: 'download' }], 'Download them again: sync_held { choice: "download" }, once');
  assert.equal(await eventually(() => statusLine(other).count(), (n) => n === 0, 2000), 0, 'the status line goes once resolved');
  await other.close();
});

// ------------------------------------------------------------------------------------------------ FR-SYN-21 AC-1 (L5p)

test('fr_syn_21_ac1_built_in_sync_only_in_tegg_storage', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ route: 'shared' }) });
  assert.ok(await h1Is(page, T.title), 'settings/sync for a vault in shared storage');
  assert.ok(await settled(page, T.sharedVault), 'it shows sync.sharedVault');
  const text = await mainText(page);
  for (const absent of [T.now, T.signOut, T.remove, T.auto, T.allAttachments, T.signIn]) assert.ok(!text.includes(absent), `nothing else: no "${absent}"`);
  assert.equal(await main(page).getByRole('switch').count(), 0, 'no switches');
  await sleep(500);
  assert.deepEqual((await core.syncCalls()).filter((c) => c.cmd !== 'sync_state' && c.cmd !== 'sync_signal').map((c) => c.cmd), [], 'no sync command beyond reading the state');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-11 (L5p)

test('fr_syn_20_ac11_what_tegg_does_not_sync', async ({ page }) => {
  const skipped = [
    { name: 'Zápis z porady', path: 'Zápis z porady', kind: 'doc' as const },
    { name: 'Rozpočet tabulka', path: 'Rozpočet tabulka', kind: 'sheet' as const },
    { name: 'Zkratka', path: 'Zkratka', kind: 'shortcut' as const },
    { name: 'a/b.md', path: 'a/b.md', kind: 'name' as const },
  ];
  const core = await startSyncPhone(page, { route: 'settings/sync', sync: syncFake({ skipped }) });
  const before = await fileStateOf(core);
  assert.ok(await settled(page, T.skippedCount(4)), `the line "${T.skippedCount(4)}"`);
  await (await needCommand(main(page), 'sync.skipped', T.skippedCount(4))).click();
  assert.ok(await eventually(async () => flat(await main(page).getByRole('heading', { level: 1 }).first().innerText().catch(() => '')), (t) => t === T.skippedCount(4), 3000).then((t) => t === T.skippedCount(4)) || await h1Is(page, T.skippedCount(4)), 'settings/sync/skipped: h1 is the count');
  const text = await mainText(page);
  for (const s of skipped) {
    assert.ok(text.includes(nfc(s.name)), `the name ${s.name}`);
    assert.ok(text.includes(T.kind[s.kind]), `its kind ${T.kind[s.kind]}`);
    const el = await must(main(page).getByText(s.name, { exact: true }), s.name);
    assert.equal(await el.evaluate((e) => !!e.closest('[data-user-content]')), true, `${s.name} is user content`);
  }
  await assertZeroWrites(core, before, 'the skipped list');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-13 (L5p)

test('fr_syn_20_ac13_when_sync_runs', async ({ page }) => {
  const core = await startSyncPhone(page, { route: `note/${P.vylet}` });
  assert.ok(await h1Is(page, 'Výlet', 5000), 'Výlet opens');
  // hidden: the page flushes, then sends sync_signal hidden; visible: sync_signal visible
  const n0 = (await core.syncCalls()).length;
  await core.visibility('hidden');
  const hidden = await eventually(async () => (await core.syncCalls()).slice(n0).filter((c) => c.cmd === 'sync_signal').map((c) => c.args?.signal), (s) => s.includes('hidden'), 2000);
  assert.ok(hidden.includes('hidden'), 'hidden: sync_signal { signal: "hidden" }');
  await core.visibility('visible');
  const visible = await eventually(async () => (await core.syncCalls()).slice(n0).filter((c) => c.cmd === 'sync_signal').map((c) => c.args?.signal), (s) => s.includes('visible'), 2000);
  assert.ok(visible.includes('visible'), 'visible: sync_signal { signal: "visible" }');
  // sync:flush { runId } → the page answers sync_signal { flushed, runId } within 1 s
  const r = await core.run('full');
  assert.equal(r.flushed, true, 'the page answers sync:flush with sync_signal flushed and the runId');
  // a vault write: sync_signal wrote (or the shell's own trigger) — never a run started by the page itself
  assert.equal((await core.syncCalls()).filter((c) => c.cmd === 'sync_now').length, 0, 'the page starts no run on its own (only Sync now does)');
});
