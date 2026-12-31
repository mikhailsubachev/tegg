// Slice AND-4, LA helpers over `DirRemote` (docs/contracts/android-sync.md §9.3, §13.3): "Google Drive" is a folder in
// the test APK's private storage, changed with `run-as` (D-2706). `test-env.json`'s `TEGG_TEST_REMOTE` names it (§10.9).
// Layout (§9.3): `drive/` My Drive (`cp` over a file = an update in place, `mv` = a move, a new file = a create),
// `trash/<id>` trashed files, `meta.json`, `revisions/`, `snap/`, `ctl.json` (test control), `requests.jsonl` (one line
// per call, no token). Ids are `d<inode>`. Test infrastructure only (TS-I1); written from the contract only (D-61).
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { adb, eventually, quote, REPO, runAs, sh, sleep, TEST_ID, uiDump, type WebView } from './device.ts';

/** The remote's folder, relative to the app's data dir (`run-as` starts there) and absolute (for `test-env.json`). */
export const REMOTE = 'files/drive-remote';
export const REMOTE_ABS = `/data/user/0/${TEST_ID}/${REMOTE}`;
/** Where synced vaults live (§10.4, CP-2) and where their sync state lives (§6.1). */
export const SYNCED = 'files/synced';
export const syncedAbs = (name: string) => `/data/user/0/${TEST_ID}/${SYNCED}/${name}`;
export const SYNC_STATE = 'files/sync';
/** The fake account (§9.3) and the fixture's fake tokens (NFR-SEC-01 AC-8). */
export const ACCOUNT = 'test@example.invalid';
export const TOKENS = ['ya29.TEST-ACCESS', '1//TEST-REFRESH'];

/** The `sync/` vault as the ACs build it: `shell/`, `new-empty/.tegg/`, `sync/` (README and `make-media.mjs` removed). */
export const SYNC_FIXTURE = ['tests/fixtures/vaults/shell', 'tests/fixtures/vaults/new-empty/.tegg', 'tests/fixtures/vaults/sync'];

/** §9.3's `ctl.json`; 0.11.1 (§24.3, D-2812): `delayMs` (each download, create and update waits that long) and a
 *  `fail` item's `after` (the rule applies from that many calls of `op` on). */
export type Ctl = {
  offline: boolean; full: boolean; revoked: boolean; folderGone: boolean;
  fail: { op: string; status: number | string; times?: number; after?: number }[]; holdDownload: string | null;
  delayMs?: number;
};
const CTL0: Ctl = { offline: false, full: false, revoked: false, folderGone: false, fail: [], holdDownload: null };

/** Copies local bytes into the app's private storage at `target` (relative to the data dir): `adb push` to
 *  `/data/local/tmp`, then `run-as cp` (the app's uid can read a world-readable file there). */
function pushPrivate(local: string | Buffer, target: string, dir = false): void {
  const tmp = `/data/local/tmp/tegg-drive-${Math.random().toString(36).slice(2, 10)}`;
  if (Buffer.isBuffer(local)) {
    const r = adb(['shell', `cat > ${quote(tmp)} && chmod 644 ${quote(tmp)}`], local);
    assert.equal(r.status, 0, `write ${tmp}: ${r.stderr}`);
  } else {
    const r = adb(['push', dir ? `${local}/.` : local, tmp]);
    assert.equal(r.status, 0, `adb push ${local}: ${r.stderr || r.stdout}`);
    adb(['shell', `chmod -R a+rX ${quote(tmp)}`]);
  }
  runAs(TEST_ID, dir ? `mkdir -p ${quote(target)} && cp -R ${quote(tmp)}/. ${quote(target)}/` : `mkdir -p ${quote(target.replace(/\/[^/]*$/, ''))} && cp ${quote(tmp)} ${quote(target)}`);
  adb(['shell', `rm -rf ${quote(tmp)}`]);
}

/** A fresh remote: `drive/<folder>/` holds the fixture folders (the first is the vault; a later folder whose name starts
 *  with `.` goes inside it under that name), `ctl.json` all off. Call after `clearPrivate`. */
export function driveInit(fixture: string | string[] = SYNC_FIXTURE, folder = 'Tegg/sync'): void {
  runAs(TEST_ID, `rm -rf ${REMOTE} && mkdir -p ${REMOTE}/drive/${quote(folder)} ${REMOTE}/trash`);
  for (const d of Array.isArray(fixture) ? fixture : [fixture]) {
    const leaf = d.split('/').filter(Boolean).pop()!;
    const target = `${REMOTE}/drive/${folder}${leaf.startsWith('.') ? `/${leaf}` : ''}`;
    pushPrivate(resolve(REPO, d), target, true);
  }
  runAs(TEST_ID, `rm -f ${quote(`${REMOTE}/drive/${folder}/README.md`)} ${quote(`${REMOTE}/drive/${folder}/make-media.mjs`)}`);
  driveCtl(CTL0);
}

/** Writes `bytes` at `path` under My Drive (an update in place when the file exists, else a create). */
export function drivePut(path: string, bytes: string | Buffer): void {
  pushPrivate(typeof bytes === 'string' ? Buffer.from(bytes, 'utf8') : bytes, `${REMOTE}/drive/${path}`);
}
/** A move or rename on Drive (the id stays). */
export function driveMove(from: string, to: string): void {
  runAs(TEST_ID, `mkdir -p ${quote(`${REMOTE}/drive/${to}`.replace(/\/[^/]*$/, ''))} && mv ${quote(`${REMOTE}/drive/${from}`)} ${quote(`${REMOTE}/drive/${to}`)}`);
}
/** Trashes a file on Drive (`mv` into `trash/d<inode>`). */
export function driveTrash(path: string): void {
  const p = `${REMOTE}/drive/${path}`;
  const inode = runAs(TEST_ID, `stat -c %i ${quote(p)}`).trim();
  runAs(TEST_ID, `mv ${quote(p)} ${REMOTE}/trash/d${inode}`);
}
/** My Drive's files: path (under `drive/`) → SHA-256. */
export function driveTree(under = ''): Record<string, string> {
  return shaTree(`${REMOTE}/drive${under ? `/${under}` : ''}`);
}
/** The trashed files' SHA-256s (`trash/`). */
export function driveTrashed(): string[] {
  return Object.values(shaTree(`${REMOTE}/trash`)).sort();
}

export type DriveRequest = { op: string; id?: string; path?: string; bytes?: number; ms?: number; [k: string]: unknown };
/** `requests.jsonl`. */
export function driveRequests(): DriveRequest[] {
  return runAs(TEST_ID, `cat ${REMOTE}/requests.jsonl 2>/dev/null || true`, false).split('\n').filter((l) => l.trim()).flatMap((l) => {
    try { return [JSON.parse(l) as DriveRequest]; } catch { return []; }
  });
}
/** Write requests: anything but listing, reading and downloading (§9.3's `op`s; a red-test reading). */
export const WRITE_OPS = /^(create|update|upload|move|rename|trash|delete|mkdir|createFolder|copy|patch)/i;
export const writeRequests = (rs = driveRequests()) => rs.filter((r) => WRITE_OPS.test(r.op));

/** Merges `patch` into `ctl.json`. */
export function driveCtl(patch: Partial<Ctl>): void {
  const now = (() => { try { return JSON.parse(runAs(TEST_ID, `cat ${REMOTE}/ctl.json 2>/dev/null || echo {}`, false) || '{}') as Partial<Ctl>; } catch { return {}; } })();
  const json = JSON.stringify({ ...CTL0, ...now, ...patch });
  runAs(TEST_ID, `printf '%s' ${quote(json)} > ${REMOTE}/ctl.json`);
}

/** SHA-256 of every file under a private folder (relative to the data dir): relative path → hash. */
export function shaTree(dir: string): Record<string, string> {
  const out = runAs(TEST_ID, `cd ${quote(dir)} 2>/dev/null && find . -type f -exec sha256sum {} + 2>/dev/null || true`, false);
  const res: Record<string, string> = {};
  for (const line of out.split('\n').filter(Boolean)) {
    const m = /^([0-9a-f]{64})\s+\.\/(.*)$/.exec(line.trim());
    if (m) res[m[2].normalize('NFC')] = m[1];
  }
  return res;
}
/** SHA-256, size, inode and mtime of every file under a private folder (as AND-1's `fileState`, through `run-as`). */
export function privateState(dir: string): Record<string, { sha256: string; size: number; inode: number; mtime: number }> {
  const out = runAs(TEST_ID, `cd ${quote(dir)} 2>/dev/null && find . -type f | while IFS= read -r f; do printf '%s\\t%s\\t' "$f" "$(sha256sum "$f" | cut -d' ' -f1)"; stat -c '%s %i %Y' "$f"; done`, false);
  const res: Record<string, { sha256: string; size: number; inode: number; mtime: number }> = {};
  for (const line of out.split('\n').filter(Boolean)) {
    const [f, sha, st] = line.split('\t');
    const [size, inode, mtime] = (st ?? '').trim().split(' ').map(Number);
    res[f.replace(/^\.\//, '').normalize('NFC')] = { sha256: sha, size, inode, mtime };
  }
  return res;
}
/** The sync-state folder of the one paired vault (`files/sync/<vault key>/`), or '' when none. */
export function syncStateDir(): string {
  const keys = runAs(TEST_ID, `ls -1 ${SYNC_STATE} 2>/dev/null || true`, false).split('\n').map((l) => l.trim()).filter((l) => /^[0-9a-f]{16}$/.test(l));
  return keys.length === 1 ? `${SYNC_STATE}/${keys[0]}` : '';
}
export function readPrivate(path: string): string {
  return runAs(TEST_ID, `cat ${quote(path)} 2>/dev/null || true`, false);
}

// ------------------------------------------------------------------------------------------------ the page

export type SyncState = {
  route: 'builtIn' | 'shared'; status: string; remaining: number; lastSynced: string | null;
  files: number; notDownloaded: number; skipped: number; pending: number;
  account: string | null; folderPath: string | null; auto: boolean; allAttachments: boolean;
  conflicts: unknown[]; skippedItems: unknown[]; remoteOnly: { path: string; size: number }[];
  /** §27.2 (D-3601). */
  canRename: boolean;
};
/** `sync_state` through CDP; asserts the call succeeds. */
export async function syncState(v: WebView): Promise<SyncState> {
  const r = await v.invoke<{ ok: boolean; v?: SyncState; e?: unknown }>('sync_state');
  assert.ok(r?.ok, `sync_state answers: ${JSON.stringify(r?.e)}`);
  return r.v as SyncState;
}
/** Waits for status `upToDate` with nothing remaining, then for an idle worker (no new request for 1.5 s). */
export async function waitSynced(v: WebView, ms = 60_000): Promise<SyncState> {
  const s = await eventually(async () => { try { return await syncState(v); } catch { return null; } }, (x) => x?.status === 'upToDate' && x.remaining === 0, ms, 250);
  assert.equal(s?.status, 'upToDate', `sync settles to Up to date within ${ms} ms (status ${s?.status})`);
  let n = driveRequests().length;
  for (let i = 0; i < 40; i++) {
    await sleep(1500);
    const m = driveRequests().length;
    if (m === n) break;
    n = m;
  }
  return s!;
}

const clickText = (v: WebView, scope: string, text: string) => v.eval<boolean>(`(() => {
  const want = ${JSON.stringify(text.normalize('NFC'))};
  const els = [...document.querySelectorAll(${JSON.stringify(scope)})];
  const e = els.find((x) => (x.innerText ?? '').trim().normalize('NFC').split('\\n')[0].trim() === want);
  if (!e) return false; e.scrollIntoView({ block: 'center' }); e.click(); return true; })()`);
export const h1 = (v: WebView) => v.eval<string>(`[...document.querySelectorAll('h1')].map((h) => h.innerText.trim()).join(' | ')`);

/** Drives `sync/setup` from the chooser or the permission screen (§12.4): `Sync a vault from Google Drive`, the instant
 *  fake sign-in, the folders `path` (row by row), `Use this folder`, the name (kept, or typed when `name` is given),
 *  `Sync`; waits until the vault opens (the phone frame). */
export async function pairVault(v: WebView, o: { path?: string[]; name?: string; openMs?: number; stopBeforeStart?: boolean; noWait?: boolean } = {}): Promise<void> {
  assert.ok(await v.waitFor('[data-command="sync.setup"]', 15_000), 'Sync a vault from Google Drive (data-command="sync.setup") is shown');
  await v.click('[data-command="sync.setup"]');
  if (await v.waitFor('[data-command="sync.signIn"]', 3000)) await v.click('[data-command="sync.signIn"]');
  assert.ok(await eventually(() => h1(v), (t) => t.includes("Choose the vault's folder on Google Drive"), 10_000), 'the step "Choose the vault\'s folder on Google Drive"');
  for (const name of o.path ?? ['Tegg', 'sync']) {
    const ok = await eventually(() => clickText(v, 'main [role="listitem"], main li, main [role="row"], main a, main button', name), (x) => x, 10_000, 250);
    assert.ok(ok, `the folder row "${name}"`);
    await sleep(500);
  }
  assert.ok(await v.waitFor('[data-command="sync.useFolder"]:not([disabled]):not([aria-disabled="true"])', 5000), 'Use this folder is enabled on a Tegg vault');
  await v.click('[data-command="sync.useFolder"]');
  assert.ok(await v.waitFor('[data-command="sync.start"]', 10_000), 'the Vault name step with Sync');
  if (o.name !== undefined) {
    await v.eval(`(() => { const i = document.querySelector('main input'); i.focus(); i.select(); return true; })()`);
    await v.type(o.name);
  }
  if (o.stopBeforeStart) return;
  await v.click('[data-command="sync.start"]');
  if (o.noWait) return;
  assert.ok(await v.waitFor('nav[aria-label="Main"]', o.openMs ?? 120_000), 'the synced vault opens (the phone frame)');
}

// ------------------------------------------------------------------------------------------------ the sync service (§24.1)

export const SYNC_SERVICE = 'app.tegg.android.SyncService';
/** `dumpsys activity services <id>`: whether `app.tegg.android.SyncService` is listed, and as a foreground service. */
export function syncService(id = TEST_ID): { listed: boolean; foreground: boolean } {
  const out = sh(`dumpsys activity services ${id}`, false);
  const at = out.indexOf(SYNC_SERVICE);
  if (at < 0) return { listed: false, foreground: false };
  const rest = out.slice(at);
  const next = rest.indexOf('* ServiceRecord{', 1);
  return { listed: true, foreground: /isForeground=true/.test(next > 0 ? rest.slice(0, next) : rest) };
}
export type AppNotification = { channel: string; title: string };
/** The app's posted notifications from `dumpsys notification --noredact` (its "Notification List" only): each
 *  record's channel id and `android.title`. A red-test reading of the dump's text (reported). */
export function appNotifications(id = TEST_ID): AppNotification[] {
  const out = sh('dumpsys notification --noredact', false);
  const start = out.indexOf('Notification List:');
  if (start < 0) return [];
  let list = out.slice(start);
  const end = list.search(/\n\s*(Snoozed notifications|mEnqueuedNotifications|Archive|Notification history|ConditionProviders|mNotificationList)/i);
  if (end > 0) list = list.slice(0, end);
  return list.split('NotificationRecord(').slice(1).filter((r) => r.includes(`pkg=${id} `) || r.includes(`pkg=${id}\n`)).map((r) => ({
    channel: /channel=([^\s)]+)/.exec(r)?.[1] ?? '',
    title: /android\.title=\w*\s*\((.*)\)\s*$/m.exec(r)?.[1]?.trim() ?? '',
  }));
}
/** The system's permission dialog (Android 13+'s `POST_NOTIFICATIONS` request) is on the screen. */
export const permissionDialogShown = (): boolean => /com\.android\.permissioncontroller/.test(uiDump());
/** Whether the permission dialog shows at any moment within `ms`. */
export async function permissionDialogWithin(ms: number): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (permissionDialogShown()) return true;
    await sleep(250);
  }
  return false;
}
/** POST_NOTIFICATIONS: `granted` (as `adb install -g` leaves it), `refused` (denied and fixed, so no dialog shows), or
 *  `ask` (denied, flags cleared: a request shows the system dialog). Revoking a granted permission stops the app. */
export function notificationPermission(state: 'granted' | 'refused' | 'ask', id = TEST_ID): void {
  const p = 'android.permission.POST_NOTIFICATIONS';
  sh(`pm clear-permission-flags ${id} ${p} user-set user-fixed`, false);
  if (state === 'granted') { sh(`pm grant ${id} ${p}`, false); return; }
  sh(`pm revoke ${id} ${p}`, false);
  if (state === 'refused') sh(`pm set-permission-flags ${id} ${p} user-set user-fixed`, false);
}
