// FR-VLT-03 after 0.11.1, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md
// - FR-VLT-03 AC-8 (L5 on the fake: a vault whose core reports 2 placeholder notes shows the phone's banner naming 2
//   notes, never the Mac's text);
// - FR-VLT-03 AC-10 (L5p: 2 iCloud stubs on Drive: the region `Offline files` and Settings › Sync read
//   `banner.placeholdersPhone` with 2; after a run that leaves 1 stub, the singular; the count after a restart; a vault
//   in shared storage with one local stub).
// Contract docs/contracts/android-sync.md §25.4: the region shows when `vault.placeholders + icloudStubs > 0`, with that
// sum as `{count}`; the page re-reads `sync_state` after `sync:status` goes back to `upToDate`; Settings › Sync shows the
// same text as a line in `phone-sync-lines` when `icloudStubs > 0`. `vault.placeholders` is the fake core's
// `VaultInfo.placeholders` (the option `placeholders`), `icloudStubs` the sync fake's. Red-test readings (reported):
// a restart is a fresh start with the sync state the engine saved (`icloudStubs: 1`, no run); the line in Settings ›
// Sync is found by its class `phone-sync-lines`. Synthetic data only (D-62). Written from the ACs and the contract only
// (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { eventually, flat, h1Is, must, nfc } from './phone-helpers';
import { startSyncPhone, syncFake, T } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const region = (page: Page) => page.getByRole('region', { name: 'Offline files' });
const regionText = async (page: Page) => flat(await region(page).first().innerText({ timeout: 500 }).catch(() => ''));
const linesText = async (page: Page) => flat(await page.locator('.phone-sync-lines').first().innerText({ timeout: 500 }).catch(() => ''));

/** The region `Offline files` holds `text` within `ms`, and never the Mac's text. */
async function bannerReads(page: Page, text: string, what: string, ms = 4000) {
  const got = await eventually(() => regionText(page), (t) => t.includes(nfc(text)), ms);
  assert.ok(got.includes(nfc(text)), `${what}: the region "Offline files" reads "${text}" (got "${got}")`);
  assert.doesNotMatch(got, T.placeholdersMac, `${what}: not the Mac's text`);
}
async function linesRead(page: Page, text: string, what: string, ms = 4000) {
  const got = await eventually(() => linesText(page), (t) => t.includes(nfc(text)), ms);
  assert.ok(got.includes(nfc(text)), `${what}: Settings › Sync has the line "${text}" (got "${got}")`);
  assert.doesNotMatch(got, T.placeholdersMac, `${what}: Settings › Sync doesn't show the Mac's text`);
}

// ------------------------------------------------------------------------------------------------ FR-VLT-03 AC-8

test('fr_vlt_03_ac8_banner_counts_notes_only', async ({ page }) => {
  // The core reports 2 (`VaultInfo.placeholders`: the two notes of AC-8's six placeholders), in shared storage.
  await startSyncPhone(page, { route: 'inbox', placeholders: 2, sync: syncFake({ route: 'shared' }) });
  await bannerReads(page, T.placeholdersPhone(2), 'two placeholder notes');
  assert.doesNotMatch(flat(await page.locator('body').innerText()), T.placeholdersMac, 'the Mac\'s text shows nowhere on the phone');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-03 AC-10

test('fr_vlt_03_ac10_icloud_stubs_on_drive', async ({ page }) => {
  const core = await startSyncPhone(page, { route: 'settings/sync', placeholders: 0, sync: syncFake({ icloudStubs: 2 }) });
  assert.ok(await h1Is(page, T.title, 5000), 'settings/sync opens');
  await bannerReads(page, T.placeholdersPhone(2), '2 stubs on Drive');
  await linesRead(page, T.placeholdersPhone(2), '2 stubs on Drive');
  // `.Nápad.md.icloud` replaced by `Nápad.md` on Drive: the next run leaves 1 stub; the page reads it after `upToDate`.
  await core.run('full', { files: 1, before: () => page.evaluate(() => { (window as any).__teggSync.state.icloudStubs = 1; }) });
  await bannerReads(page, T.placeholdersPhone(1), 'after the run, 1 stub (the singular)');
  await linesRead(page, T.placeholdersPhone(1), 'after the run, 1 stub (the singular)');
});

test('fr_vlt_03_ac10_icloud_stubs_on_drive_after_a_restart', async ({ page }) => {
  // The engine loaded stubs.json at open: the sync state says 1 before any run.
  const core = await startSyncPhone(page, { route: 'inbox', placeholders: 0, sync: syncFake({ icloudStubs: 1 }) });
  await bannerReads(page, T.placeholdersPhone(1), 'after a restart without a run');
  assert.equal((await core.syncCalls()).some((c) => c.cmd === 'sync_now'), false, 'no run was asked for');
});

test('fr_vlt_03_ac10_icloud_stubs_on_drive_shared_storage', async ({ page }) => {
  // A phone vault in shared storage with one local stub `Pages/.Horská chata.md.icloud`: the core reports 1.
  await startSyncPhone(page, { route: 'inbox', placeholders: 1, sync: syncFake({ route: 'shared' }) });
  await bannerReads(page, T.placeholdersPhone(1), 'one local stub in shared storage');
  await must(region(page), 'the region "Offline files"');
});
