// FR-VLT-01 AC-33, AC-34 (D-2821, D-2824), L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md
// through docs/contracts/android-sync.md §26.2, §26.3.
// - AC-33: `Choose the vault's folder on Google Drive` lists My Drive's folders, then a level-2 heading `Computers`
//   (`sync.computers`) with one row per computer (icon `laptop`, the name, no `Tegg vault` mark), sorted by name. A
//   computer row opens it like a folder; the path line reads from the computer; Back returns to the first page; a
//   folder page and a computer's page show no `Computers`; no computer, no heading.
// - AC-34 (the path line): in `Trezor` the path line reads `My Mac/Trezor`; pairing sends `sync_pair` for it; Settings ›
//   Sync shows `My Mac/Trezor`, and `My Mac/Trezor 2` after a Drive rename.
// Red-test readings (reported): the computer icon is `[data-icon="laptop"]` inside the row (LucideIcon's `data-icon`,
// v1-cards §6.1); the path line is a `data-user-content` element in `main` whose text is exactly the path; the rows
// are `main`'s list items, as in phone_sync_setup.ac.test.ts. Synthetic data only (D-62). Written from the ACs and the
// contract only (D-61).
import { test, type Locator, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { chooser } from './android-helpers';
import { bottomBar, eventually, flat, must, nfc, sleep, systemBack } from './phone-helpers';
import { DRIVE, needCommand, startSyncPhone, syncFake, syncVault, T, type DriveTree } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const COMPUTERS = 'Computers';
const MAC = { id: 'TEST-mymac', name: 'My Mac', isVault: false };
const LAPTOP = { id: 'TEST-laptop', name: 'My Laptop', isVault: false };
/** DRIVE plus the computers' folders: `My Mac` holds `Trezor` (a vault) and `Dokumenty`; `My Laptop` holds `Škola`. */
const TREE: DriveTree = {
  ...DRIVE,
  'TEST-mymac': { path: 'My Mac', folders: [{ id: 'TEST-trezor', name: 'Trezor', isVault: true }, { id: 'TEST-dokumenty', name: 'Dokumenty', isVault: false }] },
  'TEST-trezor': { path: 'My Mac/Trezor', folders: [{ id: 'TEST-trezor-pages', name: 'Pages', isVault: false }] },
  'TEST-dokumenty': { path: 'My Mac/Dokumenty', folders: [] },
  'TEST-trezor-pages': { path: 'My Mac/Trezor/Pages', folders: [] },
  'TEST-laptop': { path: 'My Laptop', folders: [{ id: 'TEST-skola', name: 'Škola', isVault: false }] },
  'TEST-skola': { path: 'My Laptop/Škola', folders: [] },
};
const PREVIEW = { 'TEST-vault': { name: 'sync', files: 26 }, 'TEST-trezor': { name: 'Trezor', files: 26 } };
const TREZOR_PATH = '/data/user/0/app.tegg.desktop/files/synced/Trezor';

const h1 = (page: Page) => page.getByRole('heading', { level: 1 });
const main = (page: Page) => page.getByRole('main');
const rows = (page: Page) => main(page).getByRole('listitem');
const rowTexts = async (page: Page) => (await rows(page).allInnerTexts()).map(flat);
const computersHeading = (page: Page) => main(page).getByRole('heading', { level: 2, name: COMPUTERS, exact: true });

async function stepIs(page: Page, title: string, ms = 4000): Promise<boolean> {
  const t = await eventually(async () => (await h1(page).allInnerTexts()).map(flat), (xs) => xs.includes(nfc(title)), ms);
  return t.includes(nfc(title));
}
/** The chooser's folder step, signed in. */
async function openChooser(page: Page, computers: (typeof MAC)[]) {
  const core = await startSyncPhone(page, {
    vault: null, start: { state: 'none' }, wait: 'chooser',
    dirs: { [TREZOR_PATH]: syncVault() },
    sync: syncFake({ status: 'upToDate', signedIn: true, folderPath: null, files: 0, lastSynced: null, drive: TREE, computers, preview: PREVIEW }),
  });
  await (await needCommand(chooser(page), 'sync.setup', T.setup)).click();
  assert.ok(await stepIs(page, T.chooseFolder), `the step "${T.chooseFolder}" (signed in: no sign-in step)`);
  return core;
}
/** The path line: a user-content element in `main` whose whole text is `path`. */
async function pathLineIs(page: Page, path: string, ms = 3000): Promise<boolean> {
  const has = () => main(page).locator('[data-user-content]').evaluateAll((els, p) => els.some((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().normalize('NFC') === p), nfc(path));
  return eventually(has, (v) => v, ms);
}
const row = (page: Page, name: string) => rows(page).filter({ hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }).first();
/** a precedes b in the document. */
async function before(a: Locator, b: Locator): Promise<boolean> {
  const other = await b.elementHandle();
  return a.evaluate((x, y) => !!y && !!(x.compareDocumentPosition(y as Node) & Node.DOCUMENT_POSITION_FOLLOWING), other);
}

test('fr_vlt_01_ac33_computers_in_the_chooser', async ({ page }) => {
  await openChooser(page, [MAC, LAPTOP]);
  // The first page: My Drive's folders, then `Computers` with My Laptop and My Mac, sorted by name.
  const first = await eventually(() => rowTexts(page), (r) => r.length >= 4, 3000);
  assert.deepEqual(first, ['Fotky', 'Tegg', 'My Laptop', 'My Mac'], `My Drive's folders, then the computers by name: ${first.join(' | ')}`);
  const heading = await must(computersHeading(page), `the level-2 heading "${COMPUTERS}"`);
  assert.equal(await before(row(page, 'Tegg'), heading), true, `"${COMPUTERS}" comes after My Drive's folders`);
  assert.equal(await before(heading, row(page, 'My Laptop')), true, `"${COMPUTERS}" comes before the computer rows`);
  for (const name of ['My Laptop', 'My Mac']) {
    const r = row(page, name);
    assert.equal(await r.locator('[data-icon="laptop"]').count(), 1, `${name}: the computer icon \`laptop\``);
    assert.equal(flat(await r.innerText()).includes(T.teggVault), false, `${name}: no "${T.teggVault}" mark`);
    assert.equal(await r.evaluate((e) => !!e.closest('[data-user-content]') || !!e.querySelector('[data-user-content]')), true, `${name}: the row's name is user content`);
  }
  // A tap on My Mac: its folders, Trezor marked; the path line `My Mac`; no `Computers` there.
  await (await must(row(page, 'My Mac'), 'the computer row "My Mac"')).click();
  const inMac = await eventually(() => rowTexts(page), (r) => r.some((x) => x.startsWith('Dokumenty')), 3000);
  assert.deepEqual(inMac, ['Dokumenty', `Trezor ${T.teggVault}`], `My Mac's folders by name, Trezor marked: ${inMac.join(' | ')}`);
  assert.ok(await pathLineIs(page, 'My Mac'), 'the path line reads "My Mac"');
  assert.equal(await computersHeading(page).count(), 0, `a computer's page has no "${COMPUTERS}"`);
  // On My Mac itself `Use this folder` is disabled with the not-a-vault text.
  assert.equal(await (await needCommand(page, 'sync.useFolder', T.useFolder)).isDisabled(), true, 'Use this folder is disabled on My Mac');
  assert.ok((await eventually(async () => flat(await main(page).innerText()), (t) => t.includes(T.notAVault), 3000)).includes(T.notAVault), `"${T.notAVault}" on My Mac`);
  // Back returns to the first page.
  await systemBack(page);
  const back = await eventually(() => rowTexts(page), (r) => r.includes('Fotky'), 3000);
  assert.deepEqual(back, ['Fotky', 'Tegg', 'My Laptop', 'My Mac'], `Back returns to the first page: ${back.join(' | ')}`);
  // In Trezor: the path line `My Mac/Trezor`, `Use this folder` enabled.
  await (await must(row(page, 'My Mac'), 'the computer row "My Mac"')).click();
  await (await must(row(page, 'Trezor'), 'the folder row "Trezor"')).click();
  assert.ok(await pathLineIs(page, 'My Mac/Trezor'), 'the path line reads "My Mac/Trezor"');
  const use = await needCommand(page, 'sync.useFolder', T.useFolder);
  assert.equal(await eventually(() => use.isDisabled(), (d) => d === false, 3000), false, 'Use this folder is enabled in Trezor');
  assert.equal(await computersHeading(page).count(), 0, `a folder under a computer has no "${COMPUTERS}"`);
  // A folder page below My Drive shows no `Computers`.
  await systemBack(page);
  await systemBack(page);
  await eventually(() => rowTexts(page), (r) => r.includes('Tegg'), 3000);
  await row(page, 'Tegg').click();
  await eventually(() => rowTexts(page), (r) => r.some((x) => x.startsWith('Archiv')), 3000);
  assert.equal(await computersHeading(page).count(), 0, `a folder page below My Drive has no "${COMPUTERS}"`);
  assert.equal((await rowTexts(page)).some((x) => x.startsWith('My Mac') || x.startsWith('My Laptop')), false, 'no computer rows below My Drive');
});

test('fr_vlt_01_ac33_no_computers_no_heading', async ({ page }) => {
  await openChooser(page, []);
  const first = await eventually(() => rowTexts(page), (r) => r.length >= 2, 3000);
  assert.deepEqual(first, ['Fotky', 'Tegg'], `My Drive's folders only: ${first.join(' | ')}`);
  await sleep(300);
  assert.equal(await computersHeading(page).count(), 0, `no computer on Drive: no "${COMPUTERS}" heading`);
  // A positive control on the same page: with computers the heading shows (the UI reads `computers`).
  const other = await page.context().newPage();
  await openChooser(other, [MAC]);
  assert.equal(await eventually(() => computersHeading(other).count(), (n) => n === 1, 3000), 1, `with a computer the heading "${COMPUTERS}" shows`);
  await other.close();
});

test('fr_vlt_01_ac34_vault_under_a_computer_syncs', async ({ page }) => {
  const core = await openChooser(page, [MAC, LAPTOP]);
  await (await must(row(page, 'My Mac'), 'the computer row "My Mac" on the first page')).click();
  await (await must(row(page, 'Trezor'), 'the folder row "Trezor" on My Mac\'s page')).click();
  assert.ok(await pathLineIs(page, 'My Mac/Trezor'), 'the chooser\'s path line reads "My Mac/Trezor"');
  const use = await needCommand(page, 'sync.useFolder', T.useFolder);
  assert.equal(await eventually(() => use.isDisabled(), (d) => d === false, 3000), false, 'Use this folder is enabled in Trezor');
  await use.click();
  assert.ok(await stepIs(page, T.vaultName), `step "${T.vaultName}"`);
  await (await needCommand(page, 'sync.start', T.start)).click();
  const pair = await eventually(async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_pair'), (p) => p.length > 0, 3000);
  assert.deepEqual(pair.map((c) => c.args), [{ folderId: 'TEST-trezor', name: 'Trezor' }], 'one sync_pair for the folder under the computer');
  await must(bottomBar(page), 'the vault opens when the first run is done', 8000);
  // Settings › Sync shows the folder from the computer, and follows a Drive rename.
  const settings = await page.context().newPage();
  const s = await startSyncPhone(settings, { route: 'settings/sync', sync: syncFake({ folderPath: 'My Mac/Trezor' }) });
  const el = await must(main(settings).getByText('My Mac/Trezor', { exact: true }), 'Settings › Sync: "My Mac/Trezor"');
  assert.equal(await el.evaluate((e) => !!e.closest('[data-user-content]')), true, 'the folder is user content');
  await s.set({ folderPath: 'My Mac/Trezor 2' });
  await must(main(settings).getByText('My Mac/Trezor 2', { exact: true }), 'Settings › Sync after the rename: "My Mac/Trezor 2"');
  await settings.close();
});
