// Slice AND-4, LA (the test APK on the emulator with `DirRemote`; contract docs/contracts/android-sync.md §9.3, §10.4,
// §10.9, §11.2, §13.3): docs/acceptance/android-sync.md
// - FR-SYN-21 AC-1 (a synced vault lives under `files/synced/<name>/`; a shared-storage vault can't be paired; a paired
//   one can't be paired again), AC-2 (moving from the sync app leaves the shared vault untouched and in Recent vaults);
// - FR-VLT-01 AC-30 (setup from the chooser with `DirRemote`; Back before `Sync` creates nothing), AC-31 (a first run
//   never writes to Drive; a kill after half resumes without downloading again), AC-32 (no storage access needed);
// - FR-VLT-03 AC-7 (opening Výlet fetches `mapa.png` through a temp file; `Download all attachments`; 120 MB only from
//   a tap; offline `Available when online`);
// - FR-SYN-06 AC-61 (the sync tour: only the two edited notes and Drive's change; two updates, no other write);
// - FR-FMT-08 AC-12 (LA: a note renamed in the synced vault, its links and Drive follow; D-3601, contract §27.2);
// - FR-SYN-07 AC-4 (three offline sessions ended by kills, then every edit is uploaded; the pending count);
// - FR-STO-07 AC-18 (the sync state in `files/sync/<key>/`, nothing in the vault or on Drive; deleting `state.json`
//   resyncs with zero transfers; deleting the folder unpairs);
// - FR-SET-01 AC-15, AC-16 (LA once), FR-UX-07 AC-19 with AC-20 (LA once), FR-UX-08 AC-32 (uiautomator), FR-SYN-20 AC-13 (no
//   request in 10 minutes after HOME), NFR-SEC-01 AC-7 (no socket of the app's uid), AC-8 (no token outside the store),
//   AR-08 AC-9 (the release build ignores `TEGG_TEST_REMOTE`). FR-SYN-20 AC-13's 10 minutes run in
//   nightly_android_sync.ac.test.ts (D-2778; AC-Test-Change D-2784, approved by the owner).
// Every test starts with `ready()` (requireDevice): without an emulator it fails, never skips. "Drive" is changed only
// through `run-as` (helpers/drive.ts). No test touches the network or a Google account (D-60, D-62).
// Red-test readings (reported): Drive's write requests are `requests.jsonl` lines whose `op` is a create, update, move
// or trash (§4's `RemoteOp` names, any case); notes are opened through the Search page; the chooser is reached from an
// open vault by the Menu page's `Vault: <name>. Switch vault` → `Open folder as vault…` (AND-2 FR-VLT-01 AC-29); a
// shared-storage vault is named to `sync_pair` by its path. Written from the ACs and the contract only (D-61).
// 0.11.1 (D-2812, contract §24.1, §24.3; AC-Test-Change D-2812, approved by the owner): FR-SYN-20 AC-17 (a run keeps
// going in the background under the foreground service `app.tegg.android.SyncService` with the notification
// `Syncing {count} files…` on the channel `sync`; it stops within 2 s of the run's end, after an error too; with
// notifications refused the run still ends in the background; the first pairing asks for notifications once).
// Red-test readings (reported): the run's end is the moment `state.json` records every note (§6.2 writes it at the end
// of a settled run) or `sync_state` reports `offline`; "refused" is POST_NOTIFICATIONS denied with the user-fixed flag
// (no dialog); the dialog is the system's `com.android.permissioncontroller` window in `uiautomator dump`.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  adb, adbRoot, appops, back, clearPrivate, eventually, fileState, forceStop, foregroundPackage, home, install, pushShell, quote, RELEASE_ID, releaseApk,
  requireDevice, resume, runAs, sh, SHARED, sleep, socketsOf, start, TEST_APK, TEST_ID, uiDump, uidOf, webview, writeTestEnv, type WebView,
} from './helpers/device.ts';
import { amKill, caretIn, FRAME, ipcLogPath, ipcWrites, logcatMark, logcatSince, menuGo, openMenu, SWITCHER, tapEl, titleIs } from './helpers/phone.ts';
import {
  ACCOUNT, appNotifications, driveCtl, driveInit, driveMove, drivePut, driveRequests, driveTrashed, driveTree, notificationPermission, pairVault,
  permissionDialogWithin, privateState, readPrivate, REMOTE, REMOTE_ABS, shaTree, SYNC_FIXTURE, syncedAbs, syncService, syncState,
  syncStateDir, TOKENS, waitSynced, writeRequests, type DriveRequest,
} from './helpers/drive.ts';

const views: WebView[] = [];
let installed = false;
const temps: string[] = [];
function ready() {
  requireDevice();
  if (!installed) { install(TEST_APK); installed = true; }
}
after(() => {
  for (const v of views) v.close();
  for (const t of temps) rmSync(t, { recursive: true, force: true });
  adb(['shell', `rm -rf ${SHARED}/Documents/tegg-la-*`]);
});

const CHOOSER = 'main[aria-label="Choose a vault"]';
const ACCESS = 'main[aria-label="Allow access to your notes"]';
const SYNCED = 'files/synced/sync';
const VYLET = 'Pages/Výlet.md';
const ROZPOCET = 'Pages/Rozpočet výletu.md';
const BEZ_ID = 'Pages/Bez id.md';
const PNG = '_attachments/mapa.png';
const ON_DRIVE = (p: string) => `Tegg/sync/${p}`;
const T = {
  sharedVault: 'Built-in sync works for vaults that Tegg keeps in its own storage. Set one up from Google Drive in the vault chooser.',
  opening: (name: string) => `Opening ${name}…`,
  upToDate: 'Up to date',
  syncingOne: 'Syncing 1 file…',
  pending: (n: number) => `${n} changes aren't on Google Drive yet`,
  removeRefused: (n: number) => `${n} changes aren't on Google Drive yet. Sync first.`,
  removeConfirm: 'Remove “sync” from this phone? The vault stays on Google Drive.',
  signOutConfirm: 'Sign out of Google? This phone keeps the vault. Sync stops until you sign in again.',
  folderGone: "The vault's Drive folder can't be found",
  offlineMedia: 'Available when online',
  auto: 'Sync on start and after saving',
  allAttachments: 'Download all attachments',
  now: 'Sync now',
};

type Launch = { vault?: string; access?: 'allow' | 'deny'; env?: Record<string, string>; keepPrivate?: boolean; drive?: string[]; folder?: string };
/** A start of the test APK with `TEGG_TEST_REMOTE` (§10.9) and the IPC log; a fresh private dir and a fresh remote unless
 *  `keepPrivate`. */
async function launch(o: Launch = {}): Promise<{ pid: number; v: WebView }> {
  forceStop(TEST_ID);
  if (!o.keepPrivate) {
    clearPrivate(TEST_ID);
    driveInit(o.drive ?? SYNC_FIXTURE, o.folder);
  }
  appops(TEST_ID, o.access ?? 'allow');
  writeTestEnv(TEST_ID, { TEGG_TEST_REMOTE: REMOTE_ABS, TEGG_IPC_LOG: ipcLogPath(), ...(o.vault ? { TEGG_VAULT: o.vault } : {}), ...(o.env ?? {}) });
  const pid = start(TEST_ID);
  const v = await webview(TEST_ID);
  views.push(v);
  return { pid, v };
}
/** The `sync/` vault paired from the chooser and settled. */
async function paired(o: Launch = {}): Promise<{ pid: number; v: WebView }> {
  const r = await launch(o);
  assert.ok(await r.v.waitFor(CHOOSER, 30_000), 'the chooser (no vault yet)');
  await pairVault(r.v);
  await waitSynced(r.v);
  return r;
}
/** A cold start keeping the private files (the synced vault, its state, the remote). */
async function cold(env: Record<string, string> = {}, access: 'allow' | 'deny' = 'allow'): Promise<{ pid: number; v: WebView }> {
  return launch({ keepPrivate: true, env, access });
}
const ok = <X>(r: { ok: boolean; v?: X; e?: unknown }, what: string): X => { assert.ok(r?.ok, `${what}: ${JSON.stringify(r?.e)}`); return r.v as X; };
// D-2799: right after a cold start the document may still be loading (no body yet).
const bodyHas = (v: WebView, t: string) => v.eval<boolean>(`(document.body?.innerText ?? '').normalize('NFC').includes(${JSON.stringify(t.normalize('NFC'))})`);
const waitText = async (v: WebView, t: string, ms = 5000) => eventually(() => bodyHas(v, t), (x) => x, ms, 150);
const fileExists = (p: string) => runAs(TEST_ID, `test -e ${quote(p)} && echo yes || echo no`, false).trim() === 'yes';
const changedKeys = <X>(a: Record<string, X>, b: Record<string, X>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();
const since = (n: number) => driveRequests().slice(n);
const downloadsOf = (rs: DriveRequest[], path: string) => rs.filter((r) => /^download/i.test(r.op) && (r.path ?? '').normalize('NFC').endsWith(path));
// D-2791: after a cold start the page may still be building; wait for the search field and for the note's result row
// before typing and clicking.
const SEARCH_INPUT = 'header[role="banner"] [role="search"] input';
async function openNote(v: WebView, title: string) {
  assert.ok(await v.waitFor(`${FRAME} [data-command="goto.search"]`, 10_000), `${title}: the Search button`);
  await v.click(`${FRAME} [data-command="goto.search"]`);
  assert.ok(await v.waitFor(SEARCH_INPUT, 5000), `${title}: the Search query`);
  // D-2799: the search field is replaced once while the vault settles, so the focus step is retried for up to 3 s.
  const focused = await eventually(() => v.eval<boolean>(`(() => { const i = document.querySelector('${SEARCH_INPUT}'); if (!i) return false; i.focus(); i.select(); return true; })()`), (x) => x, 3000, 150);
  assert.equal(focused, true, `${title}: the Search query takes the focus`);
  await v.type(title);
  const want = JSON.stringify(title.normalize('NFC'));
  const row = `[...document.querySelectorAll('main [aria-label="Search results"] a')].find((a) => (a.innerText ?? '').split('\\n')[0].trim().normalize('NFC') === ${want})`;
  assert.ok(await eventually(() => v.eval<boolean>(`!!${row}`), (x) => x, 8000, 150), `${title}: a search result`);
  await v.eval(`(() => { const a = ${row}; if (a) a.click(); return !!a; })()`);
  assert.equal((await titleIs(v, title, 5000)).normalize('NFC'), title.normalize('NFC'), `${title} opens`);
}
async function typeIn(v: WebView, anchor: string, text: string) {
  const n = ipcWrites().length;
  await caretIn(v, anchor, 'end');
  await v.type(text);
  assert.ok((await eventually(() => ipcWrites().length, (x) => x > n, 8000)) > n, `the edit after "${anchor}" saves`);
}
async function entryGo(v: WebView, cmd: string) {
  await menuGo(v, cmd);
  await sleep(600);
}
async function settingsSync(v: WebView) {
  await entryGo(v, 'goto.settings');
  assert.ok(await v.waitFor('[data-command="goto.settings/sync"]', 5000), 'settings lists Sync (goto.settings/sync)');
  await v.click('[data-command="goto.settings/sync"]');
  assert.ok(await v.waitFor('[data-command="sync.now"]', 5000), 'settings/sync with Sync now');
}
const switchState = (v: WebView, cmd: string) => v.eval<string | null>(`document.querySelector('[data-command="${cmd}"]')?.getAttribute('aria-checked') ?? null`);
async function confirmDialog(v: WebView, text: string, button: string) {
  assert.ok(await waitText(v, text, 3000), `the confirmation "${text}"`);
  const clicked = await v.eval<boolean>(`(() => { const d = document.querySelector('[role="alertdialog"], [role="dialog"]'); const b = d && [...d.querySelectorAll('button')].find((x) => x.innerText.trim() === ${JSON.stringify(button)}); if (!b) return false; b.click(); return true; })()`);
  assert.ok(clicked, `the dialog's "${button}" button`);
}
/** Local Full files of the synced vault compared with Drive's folder (the On demand image aside). */
function localVsDrive(): { local: Record<string, string>; drive: Record<string, string> } {
  const local = shaTree(SYNCED);
  const drive = Object.fromEntries(Object.entries(driveTree('Tegg/sync')).filter(([p]) => p !== PNG));
  return { local, drive };
}

// ------------------------------------------------------------------------------------------------ FR-SYN-21 AC-1 (LA)

test('fr_syn_21_ac1_built_in_sync_only_in_tegg_storage', async () => {
  ready();
  const { v } = await paired();
  assert.ok(fileExists(`${SYNCED}/.tegg/vault.yml`), 'the synced vault is under the private files dir (files/synced/sync/)');
  assert.equal((await syncState(v)).route, 'builtIn', 'sync_state: route builtIn');
  const again = await v.invoke<{ ok: boolean; e?: unknown }>('sync_pair', { folderId: 'd0', name: 'sync' });
  assert.equal(again.ok, false, 'a paired vault can\'t be paired again');
  // a shared-storage vault
  const shared = pushShell();
  const s = await launch({ vault: shared, env: { TEGG_ROUTE: 'settings/sync' } });
  assert.ok(await s.v.waitFor(FRAME, 30_000), 'the shared vault opens');
  assert.equal((await syncState(s.v)).route, 'shared', 'sync_state: route shared');
  assert.ok(await waitText(s.v, T.sharedVault), `settings/sync shows "${T.sharedVault}"`);
  assert.equal(await s.v.eval<number>(`document.querySelectorAll('[data-command="sync.now"], [data-command="sync.auto"], [data-command="sync.signIn"]').length`), 0, 'and nothing else');
  const m = driveRequests().length;
  const r = await s.v.invoke<{ ok: boolean; e?: unknown }>('sync_pair', { folderId: 'd0', name: shared });
  assert.equal(r.ok, false, 'sync_pair for a shared-storage vault is refused');
  assert.match(JSON.stringify(r.e), /Unsupported/, 'with Unsupported');
  assert.deepEqual(driveRequests().slice(m), [], 'and no request is sent');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-21 AC-2

test('fr_syn_21_ac2_moving_from_the_sync_app', async () => {
  ready();
  const shared = pushShell();
  const { v } = await launch({ vault: shared, drive: ['tests/fixtures/vaults/shell', 'tests/fixtures/vaults/new-empty/.tegg'], folder: 'Tegg/shell' });
  assert.ok(await v.waitFor(FRAME, 30_000), 'the shell vault is open from shared storage');
  await sleep(2000);
  const before = fileState(shared);
  const listing = sh(`ls -laR ${quote(shared)}`, false);
  await openMenu(v);
  await v.click(SWITCHER);
  const open = await eventually(() => v.eval<boolean>(`(() => { const m = [...document.querySelectorAll('[role="menuitem"]')].find((x) => x.innerText.trim() === 'Open folder as vault…'); if (!m) return false; m.click(); return true; })()`), (x) => x, 3000);
  assert.ok(open, 'Vaults: Open folder as vault…');
  await pairVault(v, { path: ['Tegg', 'shell'] });
  await waitSynced(v);
  assert.ok(fileExists('files/synced/shell/.tegg/vault.yml'), 'a second vault in private storage (files/synced/shell/)');
  const recent = ok(await v.invoke<{ ok: boolean; v?: { path: string; synced?: boolean }[] }>('vault_recent'), 'vault_recent') as { path: string; synced?: boolean }[];
  assert.ok(recent.some((e) => e.path.normalize('NFC') === shared.normalize('NFC')), 'the shared vault stays in Recent vaults');
  assert.ok(recent.some((e) => e.synced === true), 'the synced vault is in Recent vaults, marked synced');
  // the synced vault's runs: an edit, Sync now, a cold start
  await openNote(v, 'Úvodní stránka');
  await typeIn(v, 'Stránka pro zkoušku rozvržení aplikace.', ' Ze synchronizace.');
  await settingsSync(v);
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  const c = await cold();
  assert.ok(await c.v.waitFor(FRAME, 30_000), 'the synced vault reopens');
  await waitSynced(c.v);
  assert.deepEqual(fileState(shared), before, 'the shared folder is untouched (SHA-256, size, inode, mtime)');
  assert.equal(sh(`ls -laR ${quote(shared)}`, false), listing, 'and its listing');
  // both vaults open
  const s = await launch({ keepPrivate: true, vault: shared });
  assert.ok(await s.v.waitFor(FRAME, 30_000), 'the shared vault still opens');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-30 (LA)

test('fr_vlt_01_ac30_set_up_a_synced_vault', async () => {
  ready();
  // Back before Sync creates nothing
  const first = await launch();
  assert.ok(await first.v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(first.v, { stopBeforeStart: true });
  back();
  await sleep(1500);
  assert.equal(runAs(TEST_ID, 'ls -A files/synced 2>/dev/null; ls -A files/sync 2>/dev/null | grep -v -e "^token.bin$" -e "^account.json$" || true', false).trim(), '', 'Back before Sync: no vault folder and no sync state');
  // the whole setup
  const { v } = await launch();
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(v, { noWait: true });
  assert.ok(await waitText(v, T.opening('sync'), 10_000), `the page shows "${T.opening('sync')}"`);
  assert.ok(await v.waitFor(FRAME, 120_000), 'the vault opens');
  const { local, drive } = localVsDrive();
  for (const [p, sha] of Object.entries(drive)) assert.equal(local[p], sha, `${p}: down when the vault opens, with Drive's bytes`);
  assert.equal(local[PNG], undefined, 'mapa.png stays on Drive (On demand)');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-31

test('fr_vlt_01_ac31_first_run_never_writes_to_drive', async () => {
  ready();
  const extra = mkdtempSync(join(tmpdir(), 'tegg-la-sync-'));
  temps.push(extra);
  mkdirSync(join(extra, 'Pages'), { recursive: true });
  for (let i = 1; i <= 120; i++) writeFileSync(join(extra, 'Pages', `Poznámka ${String(i).padStart(3, '0')}.md`), `Řádek ${i}: ${'žluťoučký kůň '.repeat(400)}\n`);
  const { v } = await launch({ drive: [...SYNC_FIXTURE, extra] });
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser');
  await pairVault(v, { noWait: true });
  const total = Object.keys(driveTree('Tegg/sync')).length - 1;
  const half = await eventually(() => Object.keys(shaTree(SYNCED)).length, (x) => x >= total / 2, 120_000, 200);
  // BT-3 (D-2816, D-2817): with 4 transfers at once the first run could end before the kill lands; from the half point each
  // transfer waits 200 ms (contract §24.3), so the run is still going when it is killed.
  driveCtl({ delayMs: 200 });
  assert.ok(half >= total / 2 && half < total, `the first run is half way (${half} of ${total})`);
  amKill(TEST_ID);
  const done = shaTree(SYNCED);
  const n = driveRequests().length;
  const again = await cold();
  assert.ok(await waitText(again.v, T.opening('sync'), 15_000), `the next start shows "${T.opening('sync')}" again`);
  assert.ok(await again.v.waitFor(FRAME, 180_000), 'and the vault opens');
  await waitSynced(again.v);
  const repeated = Object.keys(done).filter((p) => downloadsOf(since(n), p).length > 0);
  assert.ok(repeated.length <= 1, `finished files aren't downloaded again (repeated: ${repeated.join(', ')})`);
  assert.deepEqual(writeRequests(), [], 'zero write requests to Drive: no upload, no trash, no folder');
  const { local, drive } = localVsDrive();
  assert.deepEqual(Object.keys(drive).filter((p) => local[p] !== drive[p]), [], 'every Full file is down with Drive\'s bytes');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-32 (LA)

test('fr_vlt_01_ac32_synced_vaults_need_no_storage_access', async () => {
  ready();
  await paired();
  const c = await cold({}, 'deny');
  const access = await c.v.observeNever(ACCESS);
  assert.ok(await c.v.waitFor(FRAME, 30_000), 'with access deny, the synced vault opens');
  assert.equal(await access(), false, 'with no permission screen');
  const recent = ok(await c.v.invoke<{ ok: boolean; v?: { path: string; synced?: boolean }[] }>('vault_recent'), 'vault_recent') as { path: string; synced?: boolean }[];
  assert.deepEqual(recent.filter((e) => e.synced === true).map((e) => e.path.normalize('NFC')), [syncedAbs('sync').replace(/^\/data\/user\/0\//, '/data/data/').normalize('NFC')], 'Recent vaults marks the synced vault (synced: true)'); // D-2791: opening a vault canonicalizes /data/user/0 to /data/data
  // a remembered shared-storage vault still shows the screen (D-2016)
  const shared = pushShell();
  const s = await launch({ vault: shared, access: 'deny' });
  assert.ok(await s.v.waitFor(ACCESS, 30_000), 'a shared-storage vault with access deny: the permission screen');
});

// ------------------------------------------------------------------------------------------------ FR-VLT-03 AC-7 (LA)

test('fr_vlt_03_ac7_opening_a_note_fetches_what_it_shows', async () => {
  ready();
  const { v } = await paired();
  assert.equal(fileExists(`${SYNCED}/${PNG}`), false, 'mapa.png isn\'t on the phone after pairing');
  const n = driveRequests().length;
  await openNote(v, 'Výlet');
  const t0 = Date.now();
  const dl = await eventually(() => downloadsOf(since(n), PNG), (x) => x.length > 0, 1500, 50);
  assert.ok(dl.length > 0, `opening Výlet starts the download of mapa.png within 1 s (${Date.now() - t0} ms)`);
  const w = await eventually(() => v.eval<number>(`Math.max(0, ...[...document.querySelectorAll('img')].map((i) => i.naturalWidth))`), (x) => x > 0, 10_000, 200);
  assert.ok(w > 0, 'the image shows (naturalWidth > 0)');
  assert.equal(shaTree(SYNCED)[PNG], driveTree('Tegg/sync')[PNG], 'mapa.png is down with Drive\'s bytes');
  assert.equal(runAs(TEST_ID, `find ${SYNCED} -name '*.tegg-tmp'`, false).trim(), '', 'no temp file is left');
  // Download all attachments: on, an On demand file ≤ 100 MB downloads; off, no new download
  const big = Buffer.alloc(3 * 1024 * 1024, 7);
  drivePut(ON_DRIVE('_attachments/fotka.png'), big);
  drivePut(ON_DRIVE('_attachments/druhá.png'), Buffer.alloc(1024, 9));
  await settingsSync(v);
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  assert.equal(fileExists(`${SYNCED}/_attachments/fotka.png`), false, 'switch off: fotka.png stays on Drive');
  await v.click('[data-command="sync.allAttachments"]');
  assert.ok(await eventually(() => fileExists(`${SYNCED}/_attachments/fotka.png`), (x) => x, 30_000, 500), 'switch on: fotka.png downloads while the app is open');
  await v.click('[data-command="sync.allAttachments"]');
  await sleep(500);
  drivePut(ON_DRIVE('_attachments/třetí.png'), Buffer.alloc(2048, 3));
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  assert.equal(fileExists(`${SYNCED}/_attachments/třetí.png`), false, 'switch off again: no new download');
  assert.ok(fileExists(`${SYNCED}/_attachments/fotka.png`), 'and what is down stays');
  // 120 MB: only from a tap
  runAs(TEST_ID, `head -c 120000000 /dev/zero > files/drive-remote/drive/Tegg/sync/_attachments/velký.png`);
  drivePut(ON_DRIVE('Pages/Velký snímek.md'), '---\nid: 01JBAN4000000000000000S021\ntitle: Velký snímek\n---\nPanorama:\n\n![[velký.png]]\n');
  drivePut(ON_DRIVE('Pages/Bez sítě.md'), '---\nid: 01JBAN4000000000000000S022\ntitle: Bez sítě\n---\n![[třetí.png]]\n');
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  const m = driveRequests().length;
  await openNote(v, 'Velký snímek');
  assert.ok(await v.waitFor('figure[aria-label="velký.png, not downloaded"]', 5000), 'the placeholder for velký.png');
  await sleep(2000);
  assert.deepEqual(downloadsOf(since(m), 'velký.png'), [], '120 MB isn\'t downloaded by showing it');
  assert.ok(await waitText(v, 'Download (120 MB)'), 'the button reads Download (120 MB)');
  await v.click('figure[aria-label="velký.png, not downloaded"] [data-command^="attachment.download"]');
  assert.ok((await eventually(() => downloadsOf(since(m), 'velký.png'), (x) => x.length > 0, 10_000)).length > 0, 'a tap downloads it');
  // offline: Available when online, no error
  driveCtl({ offline: true });
  await openNote(v, 'Bez sítě');
  assert.ok(await v.waitFor('figure[aria-label="třetí.png, not downloaded"]', 5000), 'the placeholder for třetí.png');
  assert.ok(await eventually(() => v.eval<string>(`document.querySelector('figure[aria-label="třetí.png, not downloaded"]')?.innerText ?? ''`), (t) => t.includes(T.offlineMedia), 10_000).then((t) => t.includes(T.offlineMedia)), `offline: "${T.offlineMedia}"`);
  assert.equal(await v.eval<number>(`document.querySelectorAll('[role="alertdialog"]').length`), 0, 'offline: no error');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-61

test('fr_syn_06_ac61_sync_tour_on_the_device', async () => {
  ready();
  const { v } = await paired();
  const before = privateState(SYNCED);
  const n = driveRequests().length;
  sh('touch /data/local/tmp/tegg-la-tour-mark');
  for (const t of ['Výlet', 'Rozpočet výletu', 'Bez id', 'Úvodní stránka', 'Svíčková']) await openNote(v, t);
  await openNote(v, 'Výlet');
  await typeIn(v, 'Plán cesty.', ' Na kole.');
  await openNote(v, 'Rozpočet výletu');
  await typeIn(v, 'Vlak 400 Kč.', ' Autobus 300 Kč.');
  home();
  await sleep(3000);
  resume(TEST_ID);
  await sleep(2000);
  drivePut(ON_DRIVE(BEZ_ID), 'Řádek z Drive.\n');
  await settingsSync(v);
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  for (const cmd of ['sync.auto', 'sync.auto', 'sync.allAttachments', 'sync.allAttachments']) { await v.click(`[data-command="${cmd}"]`); await sleep(400); }
  const c = await cold();
  assert.ok(await c.v.waitFor(FRAME, 30_000), 'the cold start opens the vault');
  await waitSynced(c.v);
  const after = privateState(SYNCED);
  // D-2777: turning `Download all attachments` on may download mapa.png; it is allowed with Drive's bytes.
  const changed = changedKeys(before, after).filter((p) => !(p === PNG && after[p]?.sha256 === driveTree('Tegg/sync')[PNG]));
  assert.deepEqual(changed, [BEZ_ID, ROZPOCET, VYLET].sort(), 'only the two edited notes and the file changed on Drive');
  const writes = writeRequests(since(n));
  assert.deepEqual(writes.map((r) => `${r.op.toLowerCase()} ${(r.path ?? '').normalize('NFC').replace(/^.*?Pages\//, 'Pages/')}`).sort(), [`update ${ROZPOCET}`, `update ${VYLET}`].sort(), 'Drive\'s log: exactly two updates and no other write');
  const sharedNew = sh(`find ${SHARED} -type f -newer /data/local/tmp/tegg-la-tour-mark 2>/dev/null | grep -v '/tegg-ui.xml$' || true`, false).trim();
  assert.equal(sharedNew, '', 'no file in shared storage was created or changed');
});

// ------------------------------------------------------------------------------------------------ FR-FMT-08 AC-12 (LA)
// D-3601 (contract §27.2): renaming a note in a synced vault, through the real core and shell; the new names and the
// rewritten link reach Drive without a tap on `Sync now` (a job that ends is a `Wrote` trigger).

const TITLE = 'section[role="tabpanel"][data-note-panel="note"]:not([hidden]) h1 [role="textbox"][aria-label="Title"]';
async function typeTitle(v: WebView, title: string) {
  assert.ok(await v.waitFor(TITLE, 5000), 'the Title field on the Note tab');
  await tapEl(v, TITLE);
  assert.ok(await eventually(() => v.eval<boolean>(`document.activeElement === document.querySelector('${TITLE}')`), (x) => x, 3000, 100), 'a tap focuses the Title');
  await v.eval(`(() => { const e = document.querySelector('${TITLE}'); if (typeof e.select === 'function') e.select(); else getSelection().selectAllChildren(e); return true; })()`);
  await v.type(title);
}

test('fr_fmt_08_ac12_commit_renames_on_the_phone', async () => {
  ready();
  const { v } = await paired();
  assert.equal((await syncState(v)).canRename, true, 'sync_state: canRename once the first run has finished');
  const RIP = 'Pages/Cesta na Říp.md';
  const NAKLADY = 'Pages/Náklady výletu.md';
  const old = localVsDrive().drive;
  const renames = () => ipcWrites().filter((c) => c === 'note_rename').length;

  // Enter commits; typing doesn't
  await openNote(v, 'Výlet');
  await typeTitle(v, 'Cesta na Říp');
  await sleep(1500); // fixed-wait: typing alone must not rename
  assert.equal(renames(), 0, 'typing sends no note_rename');
  assert.ok(fileExists(`${SYNCED}/${VYLET}`) && !fileExists(`${SYNCED}/${RIP}`), 'and leaves the path as it is');
  await v.key('Enter');
  assert.ok(await eventually(async () => fileExists(`${SYNCED}/${RIP}`) && !fileExists(`${SYNCED}/${VYLET}`), (x) => x, 10_000, 250), 'Enter renames the file');
  assert.match(readPrivate(`${SYNCED}/${RIP}`), /^title: Cesta na Říp\s*$/m, 'with its title');
  assert.equal(renames(), 1, 'one note_rename');

  // a tap on another tab commits; the link in the first note follows
  await openNote(v, 'Rozpočet výletu');
  await typeTitle(v, 'Náklady výletu');
  await tapEl(v, '[role="tab"][data-note-tab="properties"]');
  assert.ok(await eventually(async () => fileExists(`${SYNCED}/${NAKLADY}`) && !fileExists(`${SYNCED}/${ROZPOCET}`), (x) => x, 10_000, 250), 'the tab switch renames the file');
  assert.ok(await eventually(async () => readPrivate(`${SYNCED}/${RIP}`).includes('[[Náklady výletu]]'), (x) => x, 10_000, 250), 'the link to it follows');
  assert.equal((await titleIs(v, 'Náklady výletu')).normalize('NFC'), 'Náklady výletu', 'the Properties tab shows the new title');
  assert.equal(renames(), 2, 'one more note_rename');

  // Drive, without Sync now
  const uploaded = () => { const { local, drive } = localVsDrive(); return JSON.stringify(Object.entries(local).filter(([p]) => p !== PNG).sort()) === JSON.stringify(Object.entries(drive).sort()); };
  assert.ok(await eventually(async () => uploaded(), (x) => x, 60_000, 1000), 'Drive holds exactly the phone\'s files within 60 s');
  await waitSynced(v);
  const { local, drive } = localVsDrive();
  assert.ok(drive[RIP] && drive[NAKLADY] && !drive[VYLET] && !drive[ROZPOCET], 'Drive has the new names and not the old ones');
  assert.equal(drive[RIP], local[RIP], 'with the phone\'s bytes');
  assert.ok(driveTrashed().includes(old[ROZPOCET]), 'the old file is in Drive\'s trash');
  assert.deepEqual(Object.keys(drive).filter((p) => p.includes('(conflict ')), [], 'no conflict copy');
});

// ------------------------------------------------------------------------------------------------ FR-SYN-07 AC-4 (LA)

test('fr_syn_07_ac4_everything_works_offline', async () => {
  ready();
  await paired();
  driveCtl({ offline: true });
  const edits: [string, string, string][] = [['Výlet', 'Plán cesty.', ' První.'], ['Rozpočet výletu', 'Vlak 400 Kč.', ' Druhá.'], ['Bez id', 'Řádek 10.', ' Třetí.']];
  for (const [title, anchor, text] of edits) {
    const s = await cold();
    assert.ok(await s.v.waitFor(FRAME, 30_000), `${title}: the vault opens offline`);
    await openNote(s.v, title);
    await typeIn(s.v, anchor, text);
    assert.equal(await s.v.eval<number>(`document.querySelectorAll('[role="alertdialog"]').length`), 0, `${title}: no error dialog`);
    assert.equal((await eventually(async () => (await syncState(s.v)).status, (x) => x === 'offline', 15_000)), 'offline', `${title}: the status is Offline`);
    amKill(TEST_ID);
  }
  const s = await cold({ TEGG_ROUTE: 'settings/sync' });
  assert.ok(await waitText(s.v, T.pending(3), 10_000), `Settings › Sync: "${T.pending(3)}"`);
  const n = driveRequests().length;
  driveCtl({ offline: false });
  await s.v.click('[data-command="sync.now"]');
  await waitSynced(s.v);
  const ups = writeRequests(since(n)).filter((r) => /^update/i.test(r.op)).map((r) => (r.path ?? '').normalize('NFC').replace(/^.*?Pages\//, 'Pages/')).sort();
  assert.deepEqual(ups, [BEZ_ID, ROZPOCET, VYLET].sort(), 'the next run uploads every edit');
  const { local, drive } = localVsDrive();
  for (const p of [VYLET, ROZPOCET, BEZ_ID]) assert.equal(drive[p], local[p], `${p}: Drive holds the phone's bytes`);
});

// ------------------------------------------------------------------------------------------------ FR-STO-07 AC-18 (LA)

test('fr_sto_07_ac18_sync_state_is_machine_local', async () => {
  ready();
  const { v } = await paired();
  const dir = syncStateDir();
  assert.match(dir, /^files\/sync\/[0-9a-f]{16}$/, 'the sync state is in files/sync/<vault key>/');
  for (const f of ['pairing.json', 'settings.json', 'state.json']) assert.ok(fileExists(`${dir}/${f}`), `${dir}/${f}`);
  const { local, drive } = localVsDrive();
  assert.deepEqual(Object.keys(local).sort(), Object.keys(drive).sort(), 'the vault\'s listing equals Drive\'s synced listing');
  assert.deepEqual(Object.keys(local).filter((p) => /sync|state\.json|journal|pairing/i.test(p) && p.startsWith('.tegg/')), [], '.tegg/ holds no sync file');
  // deleting the records: zero transfers, the pairing and the switches stay
  await settingsSync(v);
  await v.click('[data-command="sync.auto"]');
  await sleep(500);
  const settings = readPrivate(`${dir}/settings.json`);
  runAs(TEST_ID, `rm -f ${dir}/state.json ${dir}/journal.jsonl`);
  const n = driveRequests().length;
  const c = await cold();
  assert.ok(await c.v.waitFor(FRAME, 30_000), 'the vault opens without state.json');
  await c.v.invoke('sync_now');
  await waitSynced(c.v);
  const rs = since(n);
  assert.deepEqual(rs.filter((r) => /^download/i.test(r.op) || writeRequests([r]).length > 0).map((r) => r.op), [], 'rebuilt with equal bytes: zero transfers');
  assert.ok(fileExists(`${dir}/pairing.json`), 'pairing.json stays');
  assert.equal(readPrivate(`${dir}/settings.json`), settings, 'settings.json stays');
  // deleting the whole folder unpairs the vault
  runAs(TEST_ID, `rm -rf ${dir}`);
  const d = await cold({ TEGG_ROUTE: 'settings/sync' });
  assert.ok(await waitText(d.v, T.folderGone, 15_000), `the folder deleted: "${T.folderGone}"`);
});

// ------------------------------------------------------------------------------------------------ FR-SET-01 AC-15 (LA once)

test('fr_set_01_ac15_settings_sync', async () => {
  ready();
  const { v } = await paired();
  const w0 = ipcWrites().length;
  await settingsSync(v);
  for (const t of [T.upToDate, ACCOUNT, 'My Drive/Tegg/sync', T.auto, T.allAttachments]) assert.ok(await waitText(v, t), `settings/sync shows "${t}"`);
  await v.eval(`(() => { window.__teggSeenTexts = []; new MutationObserver(() => window.__teggSeenTexts.push(document.body.innerText)).observe(document.body, { childList: true, subtree: true, characterData: true }); return true; })()`);
  drivePut(ON_DRIVE(BEZ_ID), 'Řádek z Drive.\n');
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  const seen = await v.eval<string[]>('window.__teggSeenTexts');
  assert.ok(seen.some((t) => t.includes(T.syncingOne)), `Sync now shows "${T.syncingOne}"`);
  assert.ok(await waitText(v, T.upToDate), 'then Up to date');
  driveMove('Tegg/sync', 'Tegg/Osobní');
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  assert.ok(await waitText(v, 'My Drive/Tegg/Osobní', 5000), 'the renamed folder: My Drive/Tegg/Osobní');
  await v.click('[data-command="sync.auto"]');
  await sleep(500);
  const c = await cold({ TEGG_ROUTE: 'settings/sync' });
  assert.ok(await c.v.waitFor('[data-command="sync.auto"]', 15_000), 'settings/sync after a cold start');
  assert.equal(await switchState(c.v, 'sync.auto'), 'false', 'the switch survives a cold start');
  assert.deepEqual(ipcWrites().slice(w0), [], 'nothing on the page writes the vault');
});

// ------------------------------------------------------------------------------------------------ FR-SET-01 AC-16 (LA once)

test('fr_set_01_ac16_sign_out_and_remove', async () => {
  ready();
  const { v } = await paired();
  assert.ok(fileExists('files/sync/token.bin'), 'the token store holds the sign-in (positive control)');
  // refused with pending changes
  driveCtl({ offline: true });
  for (const [t, a] of [['Výlet', 'Plán cesty.'], ['Rozpočet výletu', 'Vlak 400 Kč.'], ['Bez id', 'Řádek 10.']]) { await openNote(v, t); await typeIn(v, a, ' Čeká.'); }
  await settingsSync(v);
  await v.click('[data-command="sync.remove"]');
  assert.ok(await waitText(v, T.removeRefused(3)), `"${T.removeRefused(3)}"`);
  assert.ok(fileExists(`${SYNCED}/.tegg/vault.yml`), 'and nothing is removed');
  // sign out: no request follows
  driveCtl({ offline: false });
  await v.click('[data-command="sync.signOut"]');
  await confirmDialog(v, T.signOutConfirm, 'Sign out');
  assert.equal((await eventually(async () => (await syncState(v)).status, (s) => s === 'signedOut', 5000)), 'signedOut', 'the status is Signed out');
  const n = driveRequests().length;
  await openNote(v, 'Výlet');
  await typeIn(v, 'Čeká.', ' Odhlášeno.');
  await sleep(8000);
  assert.deepEqual(since(n).map((r) => r.op), [], 'signed out: no request follows');
  assert.equal(fileExists('files/sync/token.bin'), false, 'the token store\'s file is deleted');
  assert.ok(fileExists(`${SYNCED}/.tegg/vault.yml`) && syncStateDir() !== '', 'the vault and its sync state stay');
  // sign in again: only the pending changes
  await settingsSync(v);
  await v.click('[data-command="sync.signIn"]');
  await waitSynced(v);
  const ups = writeRequests(since(n)).map((r) => r.op.toLowerCase());
  assert.deepEqual(ups.filter((o) => !o.startsWith('update')), [], 'signing in again resumes with only the pending updates');
  assert.equal(downloadsOf(since(n), '.md').length, 0, 'with no full download');
  // D-2794: recovery copies of unsaved edits count in Remove's refusal (two copies, nothing else pending).
  const here = ok(await v.invoke<{ ok: boolean; v?: { path: string } }>('vault_current'), 'vault_current') as { path: string };
  const copies: [string, string][] = [[VYLET, 'Výlet'], [ROZPOCET, 'Rozpočet výletu']];
  for (const [path, title] of copies) {
    ok(await v.invoke<{ ok: boolean; e?: unknown }>('android_recovery_put', { copy: { vault: here.path, path, id: null, title, text: 'Neuložená úprava: žluťoučký kůň.', base: null, savedAt: '2026-10-14T12:00:00+02:00' } }), `android_recovery_put ${path}`);
  }
  await settingsSync(v);
  await v.click('[data-command="sync.remove"]');
  assert.ok(await waitText(v, T.removeRefused(2)), `two recovery copies: "${T.removeRefused(2)}"`);
  assert.ok(fileExists(`${SYNCED}/.tegg/vault.yml`), 'and nothing is removed');
  for (const [path] of copies) ok(await v.invoke<{ ok: boolean; e?: unknown }>('android_recovery_drop', { path }), `android_recovery_drop ${path}`);
  // remove from this phone
  const m = driveRequests().length;
  await v.click('[data-command="sync.remove"]');
  await confirmDialog(v, T.removeConfirm, 'Remove');
  assert.ok(await v.waitFor(CHOOSER, 15_000), 'the chooser shows');
  assert.equal(fileExists(SYNCED), false, 'the private vault folder is deleted');
  assert.equal(syncStateDir(), '', 'its sync state is deleted');
  assert.deepEqual(since(m), [], 'no request is sent');
});

// ------------------------------------------------------------------------------------------------ FR-UX-07 AC-19, AC-20 (LA once)

test('fr_ux_07_ac19_sync_status_line', async () => {
  ready();
  const { v } = await paired();
  await openNote(v, 'Výlet');
  for (let i = 1; i <= 12; i++) drivePut(ON_DRIVE(`Pages/Nová ${String(i).padStart(2, '0')}.md`), `Nová poznámka ${i}.\n${'ř'.repeat(200_000)}\n`);
  // D-3592, D-3593: `Syncing` beside `Save state` in the note's title line, and no line below the app bar
  await v.eval(`(() => {
    window.__teggSync19 = { marks: [], lines: 0 };
    const look = () => {
      const m = document.querySelector('section[data-note-panel="note"]:not([hidden]) [data-title-line] span[role="status"][aria-label="Sync progress"]');
      window.__teggSync19.marks.push(m ? m.innerText.trim() : null);
      if (document.querySelector('div[role="status"][aria-label="Sync progress"]')) window.__teggSync19.lines++;
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true });
    return true;
  })()`);
  await v.invoke('sync_now');
  const s = await waitSynced(v);
  const saw = await v.eval<{ marks: (string | null)[]; lines: number }>('window.__teggSync19');
  assert.deepEqual([...new Set(saw.marks.filter((x) => x !== null))], ['Syncing'], 'the note\'s title line showed "Syncing" while the files moved');
  assert.equal(saw.lines, 0, 'no line showed below the app bar');
  const gone = await eventually(() => v.eval<boolean>(`!document.querySelector('[role="status"][aria-label="Sync progress"]')`), (x) => x, 1500);
  assert.ok(gone, 'it is gone after the run (the 1 s limit is measured at L5p)');
  assert.equal(s.status, 'upToDate', 'Up to date');
});

// ------------------------------------------------------------------------------------------------ FR-UX-08 AC-32 (LA)

test('fr_ux_08_ac32_talkback_and_sync', async () => {
  ready();
  const { v } = await paired();
  await settingsSync(v);
  const esc = (name: string) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const nodeIn = (dump: string, name: string) => new RegExp(`<node[^>]*(?:text|content-desc)="${esc(name)}"[^>]*>`).exec(dump)?.[0] ?? '';
  // D-2791: the WebView builds its accessibility tree after a first read, so the dump is polled like the other LA tests.
  const dump = await eventually(() => uiDump(), (d) => [T.now, T.auto, T.allAttachments].every((n) => nodeIn(d, n) !== ''), 15_000, 500);
  assert.match(nodeIn(dump, T.now), /clickable="true"/, `uiautomator lists "${T.now}" as a clickable node`);
  // D-2791: this emulator's WebView never reports checkable/checked (not even for a plain checkbox), so each switch is
  // a clickable node, and its on/off state is read from the page.
  for (const [name, cmd, checked] of [[T.auto, 'sync.auto', 'true'], [T.allAttachments, 'sync.allAttachments', 'false']] as const) {
    assert.match(nodeIn(dump, name), /clickable="true"/, `uiautomator lists "${name}" as a clickable node`);
    assert.equal(await v.eval<string | null>(`document.querySelector('[data-command="${cmd}"]')?.getAttribute('role') ?? null`), 'switch', `"${name}" is a switch (role="switch")`);
    assert.equal(await switchState(v, cmd), checked, `"${name}" is aria-checked=${checked}`);
  }
});

// ------------------------------------------------------------------------------------------------ NFR-SEC-01 AC-7 (LA)

test('nfr_sec_01_ac7_opt_in_and_google_hosts_only', async () => {
  ready();
  const t0 = Date.now();
  const { v } = await paired();
  await openNote(v, 'Výlet');
  await typeIn(v, 'Plán cesty.', ' Bez sítě.');
  await settingsSync(v);
  await v.click('[data-command="sync.now"]');
  await waitSynced(v);
  const uid = uidOf(TEST_ID);
  assert.deepEqual(socketsOf(uid), [], 'no socket of the app\'s uid now');
  const log = process.env.TEGG_LA_SOCKET_LOG ?? '';
  assert.ok(log && existsSync(log), 'the step\'s socket monitor runs (TEGG_LA_SOCKET_LOG)');
  const samples = readFileSync(log, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as { at: number; sockets: string[] }).filter((s) => s.at >= t0);
  assert.ok(samples.length > 1, 'the monitor sampled during this test');
  assert.deepEqual(samples.filter((s) => s.sockets.length > 0).map((s) => s.sockets.join(' | ')), [], 'AC-3\'s monitor saw no socket of the app\'s uid while it synced');
});

// ------------------------------------------------------------------------------------------------ NFR-SEC-01 AC-8 (LA)

test('nfr_sec_01_ac8_token_stays_in_its_store', async () => {
  ready();
  const mark = logcatMark();
  const { v } = await paired();
  const tokenFile = runAs(TEST_ID, 'stat -c %s files/sync/token.bin 2>/dev/null || echo 0', false).trim();
  assert.ok(Number(tokenFile) > 12, 'the token store holds a ciphertext (files/sync/token.bin, IV + data)');
  const answers = JSON.stringify([await syncState(v), await v.invoke('vault_recent')]);
  for (const t of TOKENS) {
    assert.equal(answers.includes(t), false, `no IPC answer holds ${t}`);
    const hits = runAs(TEST_ID, `grep -rlF ${quote(t)} files 2>/dev/null || true`, false).trim();
    assert.equal(hits, '', `no private file (ui-state.json, perf log, IPC log, sync state, token store, vault) holds ${t}`);
    assert.deepEqual(logcatSince(mark, new RegExp(t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'))), [], `no logcat line holds ${t}`);
  }
  // sign out: the store's file goes; the vault and the sync state stay
  await settingsSync(v);
  await v.click('[data-command="sync.signOut"]');
  await confirmDialog(v, T.signOutConfirm, 'Sign out');
  await sleep(1000);
  assert.equal(fileExists('files/sync/token.bin'), false, 'Sign out deletes the store\'s file');
  assert.ok(fileExists(`${SYNCED}/.tegg/vault.yml`), 'the vault stays');
  assert.notEqual(syncStateDir(), '', 'the sync state stays');
});

// ------------------------------------------------------------------------------------------------ AR-08 AC-9 (LA)

test('ar_08_ac9_fake_remote_only_in_the_test_apk', async () => {
  ready();
  // the test APK uses DirRemote: the fake account signs in at once
  const { v } = await launch();
  assert.ok(await v.waitFor(CHOOSER, 30_000), 'the test APK: the chooser');
  await pairVault(v, { stopBeforeStart: true });
  assert.equal(await syncState(v).then((s) => s.account).catch(() => null), ACCOUNT, `the test APK: signed in as ${ACCOUNT} through TEGG_TEST_REMOTE`);
  // the release build: TEGG_TEST_REMOTE changes nothing
  install(releaseApk());
  adb(['shell', `pm clear ${RELEASE_ID}`]);
  appops(RELEASE_ID, 'allow');
  adbRoot();
  const files = `/data/user/0/${RELEASE_ID}/files`;
  const env = JSON.stringify({ TEGG_TEST: '1', TEGG_TEST_REMOTE: `${files}/drive-remote` });
  sh(`mkdir -p ${files}/drive-remote/drive/Tegg/sync/.tegg && printf 'version: 1\\n' > ${files}/drive-remote/drive/Tegg/sync/.tegg/vault.yml && printf '%s' ${quote(env)} > ${files}/test-env.json && chown -R $(stat -c %u ${files}/..):$(stat -c %g ${files}/..) ${files}`);
  sh(`am start -W -n ${RELEASE_ID}/.MainActivity`);
  const dump = await eventually(() => uiDump(), (x) => /Choose a vault/.test(x), 20_000, 500);
  assert.match(dump, /Sync a vault from Google Drive/, 'the release chooser offers Sync a vault from Google Drive');
  const before = sh(`ls -laR ${files}/drive-remote`, false);
  const tap = /<node[^>]*(?:text|content-desc)="Sync a vault from Google Drive"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(dump);
  assert.ok(tap, 'its node');
  sh(`input tap ${Math.round((Number(tap![1]) + Number(tap![3])) / 2)} ${Math.round((Number(tap![2]) + Number(tap![4])) / 2)}`);
  const setup = await eventually(() => uiDump(), (x) => /Sign in to Google|Choose the vault/.test(x), 10_000, 500);
  assert.match(setup, /Sign in to Google/, 'the release build asks to sign in to Google (no fake account)');
  assert.doesNotMatch(setup, new RegExp(ACCOUNT.replace(/\./g, '\\.')), `and isn't signed in as ${ACCOUNT}`);
  assert.equal(sh(`ls -laR ${files}/drive-remote`, false), before, 'the fake remote\'s folder is untouched');
  adb(['shell', `am force-stop ${RELEASE_ID}`]);
});

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-17 (LA)

const BG = (i: number) => `Pages/Na pozadí ${String(i).padStart(2, '0')}.md`;
const SIXTY = Array.from({ length: 60 }, (_, i) => BG(i + 1));
/** 60 notes on Drive that the phone doesn't have (one `run-as`). */
function driveSixty(): void {
  const dir = `${REMOTE}/drive/Tegg/sync`;
  runAs(TEST_ID, SIXTY.map((p, i) => `printf 'Poznámka na pozadí %s: Žluťoučký kůň úpěl ďábelské ódy.\\n' ${i + 1} > ${quote(`${dir}/${p}`)}`).join(' && '));
}
const SYNCING = /^Syncing \d+ files?…$/;
/** `state.json`'s record paths (NFC). */
function recordPaths(): string[] {
  const dir = syncStateDir();
  if (!dir) return [];
  try { return Object.keys((JSON.parse(readPrivate(`${dir}/state.json`) || '{}') as { records?: Record<string, unknown> }).records ?? {}).map((p) => p.normalize('NFC')); } catch { return []; }
}
const recordsAll = () => { const r = new Set(recordPaths()); return SIXTY.every((p) => r.has(p)); };
const bgDownloads = () => driveRequests().filter((r) => /^download/i.test(r.op) && /Na pozad/.test((r.path ?? '').normalize('NFC'))).length;
type Watch = { service: boolean; foreground: boolean; titles: string[]; channels: string[] };
/** Samples the service and the app's notifications until `done()` or `ms`; returns what it saw and when `done` held. */
async function watchRun(done: () => boolean | Promise<boolean>, ms: number): Promise<{ seen: Watch; endedAt: number | null }> {
  const seen: Watch = { service: false, foreground: false, titles: [], channels: [] };
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const s = syncService();
    seen.service ||= s.listed;
    seen.foreground ||= s.foreground;
    for (const n of appNotifications()) { seen.titles.push(n.title); seen.channels.push(n.channel); }
    if (await done()) return { seen, endedAt: Date.now() };
    await sleep(200);
  }
  return { seen, endedAt: null };
}
/** Neither the service nor a notification of the app within `ms` of `from`. */
async function goneWithin(from: number, ms: number, what: string): Promise<void> {
  const gone = await eventually(() => !syncService().listed && appNotifications().length === 0, (x) => x, ms + 1500, 150);
  assert.ok(gone, `${what}: the service and the notification are gone`);
  assert.ok(Date.now() - from <= ms + 1500, `${what}: within ${ms} ms after the run ended (${Date.now() - from} ms, sampling included)`);
}
function restoreNotifications() {
  notificationPermission('granted');
}

test('fr_syn_20_ac17_run_keeps_going_in_the_background', { timeout: 600_000 }, async () => {
  ready();
  restoreNotifications();
  const { v } = await paired();
  driveSixty();
  driveCtl({ delayMs: 250 });
  await v.invoke('sync_now');
  assert.ok((await eventually(bgDownloads, (n) => n >= 5, 30_000, 100)) >= 5, 'the run has made its 5th download');
  home();
  const tHome = Date.now();
  const { seen, endedAt } = await watchRun(recordsAll, 60_000);
  assert.notEqual(foregroundPackage(), TEST_ID, 'the app stayed in the background');
  assert.ok(endedAt !== null && endedAt - tHome <= 60_000, `within 60 s after HOME the run ends in the background (records ${recordPaths().filter((p) => p.includes('Na pozad')).length}/60)`);
  assert.ok(seen.service && seen.foreground, `while the run is going, dumpsys lists ${'app.tegg.android.SyncService'} as a foreground service (seen: ${JSON.stringify(seen)})`);
  assert.ok(seen.channels.length > 0 && seen.channels.every((c) => c === 'sync'), `the app's notification is on the channel sync (${[...new Set(seen.channels)].join(', ')})`);
  assert.ok(seen.titles.length > 0 && seen.titles.every((t) => SYNCING.test(t)), `its title is "Syncing {count} files…" (${[...new Set(seen.titles)].join(' | ')})`);
  await goneWithin(endedAt!, 2000, 'after the run');
  const local = shaTree(SYNCED);
  const drive = driveTree('Tegg/sync');
  assert.deepEqual(SIXTY.filter((p) => !local[p] || local[p] !== drive[p]), [], 'every note is in the vault with Drive\'s bytes');
  assert.deepEqual(SIXTY.filter((p) => !recordPaths().includes(p)), [], 'the sync state records all 60');
  const rs = driveRequests();
  assert.deepEqual(SIXTY.filter((p) => downloadsOf(rs, p).length === 0), [], 'DirRemote\'s request log holds every download');
  resume(TEST_ID);
  const line = await eventually(() => v.eval<string | null>(`document.querySelector('[role="status"][aria-label="Sync progress"]')?.innerText.trim() ?? null`), (x) => x === null, 5000, 200);
  assert.equal(line, null, 'back in the foreground, no "Sync progress" shows');
});

test('fr_syn_20_ac17_an_error_stops_the_service', { timeout: 600_000 }, async () => {
  ready();
  restoreNotifications();
  const { v } = await paired();
  driveSixty();
  driveCtl({ delayMs: 250, fail: [{ op: 'download', status: 'offline', times: 1000, after: 20 }] });
  await v.invoke('sync_now');
  const ended = async () => { try { return /offline/i.test((await syncState(v)).status); } catch { return false; } };
  const { seen, endedAt } = await watchRun(ended, 60_000);
  assert.ok(endedAt !== null, 'the run ends with an error (offline)');
  assert.ok(seen.service, `the service ran while the run was going (seen: ${JSON.stringify(seen)})`);
  await goneWithin(endedAt!, 2000, 'after the error');
  driveCtl({ delayMs: 0, fail: [] });
});

test('fr_syn_20_ac17_notifications_refused', { timeout: 600_000 }, async () => {
  ready();
  restoreNotifications();
  try {
    await paired();
    forceStop(TEST_ID);
    notificationPermission('refused');
    const { v } = await cold();
    assert.ok(await v.waitFor(FRAME, 30_000), 'the vault opens');
    await waitSynced(v);
    driveSixty();
    driveCtl({ delayMs: 250 });
    await v.invoke('sync_now');
    assert.ok((await eventually(bgDownloads, (n) => n >= 5, 30_000, 100)) >= 5, 'the run has made its 5th download');
    home();
    const tHome = Date.now();
    const { seen, endedAt } = await watchRun(recordsAll, 60_000);
    assert.notEqual(foregroundPackage(), TEST_ID, 'the app stayed in the background');
    assert.ok(endedAt !== null && endedAt - tHome <= 60_000, 'with notifications refused, the same run still ends in the background within 60 s');
    assert.deepEqual(seen.titles, [], 'and no notification is posted');
    const local = shaTree(SYNCED);
    const drive = driveTree('Tegg/sync');
    assert.deepEqual(SIXTY.filter((p) => local[p] !== drive[p]), [], 'every note is in the vault with Drive\'s bytes');
  } finally {
    forceStop(TEST_ID);
    restoreNotifications();
  }
});

test('fr_syn_20_ac17_asks_for_notifications_once', { timeout: 600_000 }, async () => {
  ready();
  assert.ok(Number(sh('getprop ro.build.version.sdk').trim()) >= 33, 'the emulator runs Android 13 or later (the POST_NOTIFICATIONS dialog)');
  try {
    forceStop(TEST_ID);
    notificationPermission('ask');
    const { v } = await launch();
    assert.ok(await v.waitFor(CHOOSER, 30_000), 'the chooser (no vault yet)');
    await pairVault(v, { noWait: true });
    assert.ok(await permissionDialogWithin(15_000), 'the first Sync of a pairing asks for notifications (the system dialog)');
    const dump = uiDump();
    const m = /resource-id="com\.android\.permissioncontroller:id\/permission_deny_button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(dump)
      ?? /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"[^>]*resource-id="com\.android\.permissioncontroller:id\/permission_deny_button"/.exec(dump);
    assert.ok(m, 'the dialog\'s Don\'t allow button');
    const [x1, y1, x2, y2] = m!.slice(1).map(Number);
    sh(`input tap ${Math.round((x1 + x2) / 2)} ${Math.round((y1 + y2) / 2)}`);
    assert.ok(await v.waitFor(FRAME, 120_000), 'the synced vault opens after the answer');
    await waitSynced(v);
    assert.ok(fileExists('files/sync/notifications-asked'), 'files/sync/notifications-asked is written after the dialog closes (§24.1)');
    // From here a request would show the dialog again: Tegg must not ask.
    notificationPermission('ask');
    await v.invoke('sync_now');
    assert.equal(await permissionDialogWithin(6000), false, 'Sync now doesn\'t ask again');
    const c = await cold();
    assert.ok(await c.v.waitFor(FRAME, 30_000), 'the vault opens after a cold start');
    assert.equal(await permissionDialogWithin(8000), false, 'a cold start doesn\'t ask again');
    runAs(TEST_ID, `cp -R ${REMOTE}/drive/Tegg/sync ${quote(`${REMOTE}/drive/Tegg/druhá`)}`);
    await openMenu(c.v);
    await c.v.click(SWITCHER);
    const open = await eventually(() => c.v.eval<boolean>(`(() => { const m = [...document.querySelectorAll('[role="menuitem"]')].find((x) => x.innerText.trim() === 'Open folder as vault…'); if (!m) return false; m.click(); return true; })()`), (x) => x, 3000);
    assert.ok(open, 'Vaults: Open folder as vault…');
    await pairVault(c.v, { path: ['Tegg', 'druhá'], noWait: true });
    assert.equal(await permissionDialogWithin(10_000), false, 'a later pairing doesn\'t ask again');
    assert.ok(await c.v.waitFor(FRAME, 120_000), 'the second synced vault opens');
  } finally {
    forceStop(TEST_ID);
    restoreNotifications();
  }
});
