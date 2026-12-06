// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md
// - FR-VLT-01 AC-30 (`Sync a vault from Google Drive` from the chooser and the permission screen; `sync/setup`'s steps:
//   sign-in, the folder list by name with `Tegg vault` marks, `Use this folder` only on a vault, the name with the
//   count, `Sync`, `Opening <name>…` with `Syncing {count} files…`, then the vault; Back before `Sync` creates nothing);
// - FR-VLT-01 AC-32 (L5p: a synced vault in `Recent vaults` carries the mark `Google Drive`; a synced vault opens with
//   access denied and no permission screen).
// Contract docs/contracts/android-sync.md §10.1, §10.4, §12.4, §13.2. Red-test readings (reported): the folder list is
// sorted by name with the Czech collation of the fixture (`Archiv`, `Čeština`, `sync`); the typed private path's
// refusal (D-2015) stays AND-1's FR-VLT-01 AC-25 test. Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { accessScreen, chooser } from './android-helpers';
import { bottomBar, eventually, flat, must, nfc, sleep, systemBack } from './phone-helpers';
import { needCommand, startSyncPhone, syncFake, SYNCED_PATH, T } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
async function stepIs(page: Page, title: string, ms = 4000): Promise<boolean> {
  const t = await eventually(async () => (await h1(page).allInnerTexts()).map(flat), (xs) => xs.includes(nfc(title)), ms);
  return t.includes(nfc(title));
}
/** The folder rows of `sync/setup`, as their visible lines. */
const folderRows = async (page: Page) => (await page.getByRole('main').getByRole('listitem').allInnerTexts()).map((t) => flat(t));

test('fr_vlt_01_ac30_set_up_a_synced_vault', async ({ page }) => {
  const core = await startSyncPhone(page, { vault: null, start: { state: 'none' }, wait: 'chooser', sync: syncFake({ account: null, status: 'signedOut', signedIn: false, folderPath: null, files: 0, lastSynced: null }) });
  const setup = await needCommand(chooser(page), 'sync.setup', T.setup);
  assert.equal(flat(await setup.innerText()), T.setup, `the chooser's button "${T.setup}"`);
  await setup.click();
  // sign-in
  assert.ok(await stepIs(page, T.signIn), `step 1: "${T.signIn}" (level-1 heading)`);
  await (await needCommand(page, 'sync.signIn', T.signIn)).click();
  assert.ok(await eventually(async () => (await core.syncCalls()).some((c) => c.cmd === 'sync_sign_in'), (v) => v, 2000), 'sync_sign_in');
  // My Drive's folders by name
  assert.ok(await stepIs(page, T.chooseFolder), `step 2: "${T.chooseFolder}"`);
  const top = await eventually(() => folderRows(page), (r) => r.length >= 2, 3000);
  assert.deepEqual(top.map((r) => r.split(' ')[0]), ['Fotky', 'Tegg'], `My Drive's folders by name: ${top.join(' | ')}`);
  const use = await needCommand(page, 'sync.useFolder', T.useFolder);
  assert.equal(await use.isDisabled(), true, 'Use this folder is disabled in My Drive (not a vault)');
  await page.getByRole('main').getByRole('listitem').filter({ hasText: 'Tegg' }).first().click();
  const inTegg = await eventually(() => folderRows(page), (r) => r.some((x) => x.startsWith('Archiv')), 3000);
  assert.deepEqual(inTegg.map((r) => r.replace(` ${T.teggVault}`, '').trim()), ['Archiv', 'Čeština', 'sync'], `Tegg's folders by name: ${inTegg.join(' | ')}`);
  assert.deepEqual(inTegg.map((r) => r.includes(T.teggVault)), [false, true, true], 'vault rows carry "Tegg vault"');
  // a folder that isn't a vault
  await page.getByRole('main').getByRole('listitem').filter({ hasText: 'Archiv' }).first().click();
  assert.ok(await eventually(async () => flat(await page.getByRole('main').innerText()), (t) => t.includes(T.notAVault), 3000).then((t) => t.includes(T.notAVault)), `"${T.notAVault}" on another folder`);
  assert.equal(await (await needCommand(page, 'sync.useFolder', T.useFolder)).isDisabled(), true, 'Use this folder is disabled off a vault');
  await systemBack(page);
  // the vault
  await page.getByRole('main').getByRole('listitem').filter({ hasText: /^sync/ }).first().click();
  const u = await needCommand(page, 'sync.useFolder', T.useFolder);
  assert.equal(await eventually(() => u.isDisabled(), (d) => d === false, 3000), false, 'Use this folder is enabled on a Tegg vault');
  await u.click();
  assert.ok(await stepIs(page, T.vaultName), `step 3: "${T.vaultName}"`);
  const name = await must(page.getByRole('textbox', { name: T.vaultName }), `the field "${T.vaultName}"`);
  assert.equal(await name.inputValue(), 'sync', 'the Drive folder\'s name (sync_preview)');
  assert.ok(await eventually(async () => flat(await page.getByRole('main').innerText()), (t) => t.includes(T.firstRun(26)), 3000).then((t) => t.includes(T.firstRun(26))), `"${T.firstRun(26)}"`);
  assert.deepEqual((await core.syncCalls()).filter((c) => c.cmd === 'sync_pair'), [], 'nothing is created before Sync');
  // Back before Sync creates nothing
  await systemBack(page);
  await sleep(300);
  assert.deepEqual((await core.syncCalls()).filter((c) => c.cmd === 'sync_pair'), [], 'Back before Sync: no sync_pair');
  await (await needCommand(page, 'sync.useFolder', T.useFolder)).click();
  await (await needCommand(page, 'sync.start', T.start)).click();
  // the first run
  const opening = await eventually(async () => flat(await page.locator('body').innerText()), (t) => t.includes('Opening sync…'), 3000);
  assert.ok(opening.includes('Opening sync…'), '"Opening sync…" while the first run goes');
  assert.match(opening, /Syncing \d+ files?…/, '"Syncing {count} files…" while it goes');
  const pair = (await core.syncCalls()).filter((c) => c.cmd === 'sync_pair');
  assert.deepEqual(pair.map((c) => c.args), [{ folderId: 'TEST-vault', name: 'sync' }], 'one sync_pair { folderId, name }');
  await must(bottomBar(page), 'the vault opens when the first run is done', 8000);
});

test('fr_vlt_01_ac30_setup_from_the_permission_screen', async ({ page }) => {
  await startSyncPhone(page, { vault: null, start: { state: 'needsAccess' }, granted: false, wait: 'access', sync: syncFake({ account: null, status: 'signedOut', signedIn: false }) });
  const b = await needCommand(accessScreen(page), 'sync.setup', T.setup);
  assert.equal(flat(await b.innerText()), T.setup, `the permission screen offers "${T.setup}"`);
  await b.click();
  assert.ok(await stepIs(page, T.signIn), 'it opens sync/setup');
});

test('fr_vlt_01_ac32_synced_vaults_need_no_storage_access', async ({ page }) => {
  // a synced vault opens with access denied, without the permission screen
  const core = await startSyncPhone(page, { granted: false, start: { state: 'open' } });
  await must(bottomBar(page), 'the synced vault opens', 8000);
  assert.equal(await core.seenAccessScreen(), false, 'no permission screen for a synced vault');
  const other = await page.context().newPage();
  await startSyncPhone(other, {
    vault: null, start: { state: 'none' }, wait: 'chooser',
    recent: [{ name: 'sync', path: SYNCED_PATH, exists: true, synced: true } as any, { name: 'Knihovna', path: '/storage/emulated/0/Documents/Knihovna', exists: true, synced: false } as any],
  });
  const rows = chooser(other).locator('[data-command="vault.openRecent"]');
  const texts = (await eventually(() => rows.allInnerTexts(), (t) => t.length === 2, 3000)).map(flat);
  assert.equal(texts.length, 2, 'two recent vaults');
  assert.ok(texts[0].includes('sync') && texts[0].includes(T.mark), `the synced vault carries "${T.mark}": ${texts[0]}`);
  assert.ok(!texts[1].includes(T.mark), `a shared-storage vault has no mark: ${texts[1]}`);
  await other.close();
});
