// Slice AND-4, L5p (projects `phone-webkit`, `phone-chromium`): docs/acceptance/android-sync.md
// - FR-ATT-01 AC-18 (a not-downloaded `mapa.png`: the figure `mapa.png, not downloaded` with `mapa.png · 41 KB · Not
//   downloaded` and `Download`, in Výlet and on `Images/Mapa.md`, within the column; never R77's broken placeholder;
//   `Download` starts it; zero vault writes);
// - FR-VLT-03 AC-7 (L5p: opening Výlet fetches `mapa.png` within 1 s, the image shows on `sync:fetched` without
//   reloading the note; `Download all attachments`; a 120 MB file only from `Download (120 MB)`; offline `Available
//   when online`).
// Contract docs/contracts/android-sync.md §10.1 (`sync_fetch`), §10.3 (`sync:fetched`), §12.1, §12.6, §13.2. The vault
// is the `sync/` fixture without `_attachments/mapa.png` (it is on Drive only). Red-test reading (reported): "zero
// vault writes" is no written path and no changed file; `sync_fetch` itself is the shell's download, not a vault write
// by the page. Written from the ACs and the contract only (D-61).
import { test, type Page } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { drawerEntry, eventually, fileStateOf, flat, goNote, h1Is, main, must, REPO, rect, sleep } from './phone-helpers';
import { P, startSyncPhone, switchNamed, syncFake, syncVault, T } from './phone-sync';

test.use({ timezoneId: 'Europe/Prague' });

const PNG = readFileSync(resolve(REPO, 'tests/fixtures/vaults/sync/_attachments/mapa.png'));
const BIG = '_attachments/velký.png';
const vault = () => syncVault((files, bin) => {
  delete bin[P.png];
  files['Pages/Velký snímek.md'] = '---\nid: 01JBAN4000000000000000S020\ntitle: Velký snímek\n---\nPanorama:\n\n![[velký.png]]\n';
});
const remote = [{ path: P.png, size: 41_000 }, { path: BIG, size: 120_000_000 }];
const figure = (page: Page, name: string) => page.locator(`figure[aria-label="${name}, not downloaded"]`);
const fetches = async (core: Awaited<ReturnType<typeof startSyncPhone>>, path: string) => (await core.syncCalls()).filter((c) => c.cmd === 'sync_fetch' && c.args?.path === path).map((c) => c.args);

// ------------------------------------------------------------------------------------------------ FR-ATT-01 AC-18

test('fr_att_01_ac18_not_downloaded_image_on_the_phone', async ({ page }) => {
  // D-2785: mapa.png's fetch is held from the first load, so the placeholder stays while it is checked.
  const core = await startSyncPhone(page, { vault: vault(), route: `note/${P.vylet}`, sync: syncFake({ remoteOnly: remote, holdFetch: [P.png] }) });
  const before = await fileStateOf(core);
  assert.ok(await h1Is(page, 'Výlet', 5000), 'Výlet opens');
  for (const [where, route] of [['Výlet', null], ['the Image page', `note/${P.mapa}`]] as const) {
    if (route) await goNote(page, 'Mapa');
    const fig = await must(figure(page, 'mapa.png'), `${where}: the figure "mapa.png, not downloaded"`, 5000);
    assert.ok(flat(await fig.innerText()).includes(T.notDownloadedLine('mapa.png', '41 KB')), `${where}: "${T.notDownloadedLine('mapa.png', '41 KB')}"`);
    const dl = await must(fig.locator('[data-command^="attachment.download:"]'), `${where}: Download (attachment.download:<n>)`);
    assert.equal(flat(await dl.innerText()), T.download, `${where}: the button reads Download`);
    const [f, col] = [await rect(fig), await rect(main(page).first())];
    assert.ok(f && col && f.width <= col.width + 0.5, `${where}: never wider than the column (${f?.width} ≤ ${col?.width})`);
    const broken = await page.evaluate(() => [...document.querySelectorAll('img')].filter((i) => !!i.getAttribute('src') && i.getClientRects().length > 0 && i.complete && i.naturalWidth === 0).length); // D-2788: an img without src (ProseMirror's separator) isn't an image
    assert.equal(broken, 0, `${where}: no broken image`);
    assert.equal(await page.getByText(/can.t be found|not found|missing/i).count(), 0, `${where}: no broken-media placeholder (R77)`);
  }
  // rendering a ≤ 100 MB file fetches it once (tap: false); a tap asks again with tap: true
  const auto = await eventually(() => fetches(core, P.png), (x) => x.length >= 1, 2000);
  assert.deepEqual(auto[0], { path: P.png, tap: false }, 'the placeholder asks for the file (tap: false)');
  await (await must(figure(page, 'mapa.png').locator('[data-command^="attachment.download:"]'), 'Download')).click();
  const tapped = await eventually(() => fetches(core, P.png), (x) => x.some((a) => a.tap === true), 2000);
  assert.ok(tapped.some((a) => a.tap === true), 'Download asks at once with tap: true');
  assert.deepEqual(await core.writesTo(), [], 'zero vault writes until the download\'s own rename');
  const now = await fileStateOf(core);
  assert.deepEqual(now, before, 'every vault file is unchanged');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-03 AC-7 (L5p)

test('fr_vlt_03_ac7_opening_a_note_fetches_what_it_shows', async ({ page }) => {
  const core = await startSyncPhone(page, { vault: vault(), route: 'inbox', sync: syncFake({ remoteOnly: remote }) });
  await core.holdFetch(P.png);
  const t0 = Date.now();
  await goNote(page, 'Výlet');
  const first = await eventually(() => fetches(core, P.png), (x) => x.length >= 1, 1500);
  assert.ok(first.length >= 1 && Date.now() - t0 <= 1500, 'opening Výlet starts the download of mapa.png within 1 s');
  const reads = (await core.calls()).filter((c) => c.cmd === 'note_read').length;
  await core.setFile(P.png, new Uint8Array(PNG), { silent: true });
  await core.releaseFetch(P.png);
  const w = await eventually(() => page.evaluate(() => Math.max(0, ...[...document.querySelectorAll('img')].map((i) => (i as HTMLImageElement).naturalWidth))), (x) => x > 0, 3000);
  assert.ok(w > 0, 'the image shows when it is down (naturalWidth > 0)');
  assert.equal(await figure(page, 'mapa.png').count(), 0, 'the placeholder is gone');
  assert.equal((await core.calls()).filter((c) => c.cmd === 'note_read').length, reads, 'without reloading the note');
  // the 120 MB file: only from a tap on Download (120 MB)
  await goNote(page, 'Velký snímek');
  const big = await must(figure(page, 'velký.png'), 'the figure "velký.png, not downloaded"', 5000);
  await sleep(1200);
  assert.deepEqual(await fetches(core, BIG), [], 'a 120 MB file isn\'t fetched by showing it');
  const b = await must(big.locator('[data-command^="attachment.download:"]'), 'its Download button');
  assert.equal(flat(await b.innerText()), T.downloadSize('120 MB'), `the button reads "${T.downloadSize('120 MB')}"`);
  // D-2785: the download is held, so the placeholder is still there for the offline check below.
  await core.holdFetch(BIG);
  await b.click();
  assert.deepEqual(await eventually(() => fetches(core, BIG), (x) => x.length > 0, 2000), [{ path: BIG, tap: true }], 'the tap downloads it');
  // offline: Available when online, no error
  await core.set({ status: 'offline' });
  assert.ok(await eventually(async () => flat(await big.innerText().catch(() => '')), (t) => t.includes(T.offlineMedia), 2000).then((t) => t.includes(T.offlineMedia)), `offline: "${T.offlineMedia}"`);
  assert.equal(await page.getByRole('alertdialog').count(), 0, 'offline: no error');
  // Download all attachments: the switch on Settings › Sync
  await drawerEntry(page, 'Settings');
  await (await must(main(page).getByRole('link', { name: T.title, exact: true }), 'Settings lists Sync')).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  await (await must(switchNamed(page, T.allAttachments), T.allAttachments)).click();
  const set = await eventually(async () => (await core.syncCalls()).filter((c) => c.cmd === 'sync_settings_set').map((c) => c.args), (x) => x.length > 0, 2000);
  assert.deepEqual(set, [{ allAttachments: true }], 'Download all attachments on: sync_settings_set { allAttachments: true }');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-03 AC-9 (L5p)
// Contract §25.2, §25.4 (D-2819): files only on Google Drive aren't online-only. The core over the overlay reports 0
// (`VaultInfo.placeholders`, the fake core's option) and Drive holds no stubs (`icloudStubs` 0): no region `Offline
// files`, and Settings › Sync shows `3 attachments not downloaded`. Red-test reading (reported): on the fake the count
// is the test's own, so this test guards the page (it shows no banner for not-downloaded attachments); the count
// itself is checked at L4s.

test('fr_vlt_03_ac9_drive_only_files_are_not_online_only', async ({ page }) => {
  const three = [{ path: P.png, size: 41_000 }, { path: '_attachments/výlet.jpg', size: 52_000 }, { path: 'PDFs/plán.pdf', size: 120_000 }];
  const core = await startSyncPhone(page, { vault: vault(), route: 'inbox', placeholders: 0, sync: syncFake({ remoteOnly: three, icloudStubs: 0 }) });
  const offline = page.getByRole('region', { name: 'Offline files' });
  await sleep(800);
  assert.equal(await offline.count(), 0, 'no region "Offline files" for files only on Drive');
  // Settings › Sync: `3 attachments not downloaded`, and no iCloud line.
  await drawerEntry(page, 'Settings');
  await (await must(main(page).getByRole('link', { name: T.title, exact: true }), 'Settings lists Sync')).click();
  assert.ok(await h1Is(page, T.title), 'settings/sync');
  const text = await eventually(async () => flat(await main(page).first().innerText().catch(() => '')), (t) => t.includes(T.notDownloaded(3)), 3000);
  assert.ok(text.includes(T.notDownloaded(3)), `Settings › Sync shows "${T.notDownloaded(3)}" (main: "${text.slice(0, 300)}")`);
  assert.ok(!/iCloud placeholder/.test(text) && !T.placeholdersMac.test(text), 'no online-only line');
  assert.equal(await offline.count(), 0, 'still no region "Offline files"');
  // After mapa.png is downloaded, the banner stays at 0.
  await goNote(page, 'Výlet');
  await eventually(async () => (await core.syncState()).remoteOnly.length, (n) => n === 2, 3000);
  assert.equal((await core.syncState()).remoteOnly.length, 2, 'mapa.png is downloaded');
  await sleep(500);
  assert.equal(await offline.count(), 0, 'after mapa.png is downloaded, still no region "Offline files"');
});
