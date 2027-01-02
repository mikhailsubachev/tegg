// Slice AND-4, the L5p sync harness (docs/contracts/android-sync.md §13.2): the fake core (AND-2 §14.1) answers RA26's
// sync commands (§10.1) from an in-page `SyncFake`, and sends §10.3's events. `startSyncPhone(page, { sync })` is
// `startPhone` with `sync = syncFake({ … })` installed before the app loads (red-test reading, RT: a wrapper instead of a
// `sync` option on `startPhone`, so the AND-2 harness stays as it is).
//
// The handle adds: `set(patch)` (then `sync:status`), `emit(event, payload)`, `holdFetch(path)` / `releaseFetch(path)`
// (`sync:fetched`), `calls()` (each sync command with its arguments), `run(start, plan)` (a run: `sync:flush`, the wait
// for `sync_signal flushed` up to 1,000 ms, then `sync:status` counting down, then `upToDate`), `state()`.
// No AC outcome is asserted here except through `must`, which turns a missing element into an AssertionError (TS-I1).
// Synthetic data only (D-62): the account is `test@example.invalid`, folders and files are the `sync/` fixture's.
// Written from the ACs and the contract only (D-61).
import type { Locator, Page } from '@playwright/test';
import { loadVault, must, rx, startPhone, type PhoneHandle, type PhoneOptions } from './phone-helpers';
import type { FakeVault } from '../ui/test/fake-core';

export type SyncStatus = 'upToDate' | 'syncing' | 'offline' | 'retrying' | 'paused' | 'needsSignIn' | 'folderGone' | 'driveFull' | 'signedOut' | 'deletionsHeld';
export type SyncConflictDto = { kind: 'both' | 'deletedElsewhere' | 'deletedHere' | 'settings'; path: string; copy: string | null; foundAt: string };
export type SkippedItemDto = { name: string; path: string; kind: 'doc' | 'sheet' | 'slides' | 'form' | 'drawing' | 'shortcut' | 'googleOther' | 'name' };
export type RemoteFileDto = { path: string; size: number };
export type SyncStateDto = {
  route: 'builtIn' | 'shared'; status: SyncStatus; remaining: number; lastSynced: string | null;
  files: number; notDownloaded: number; skipped: number; pending: number;
  account: string | null; folderPath: string | null; auto: boolean; allAttachments: boolean;
  conflicts: SyncConflictDto[]; skippedItems: SkippedItemDto[]; remoteOnly: RemoteFileDto[];
  /** §23.1 (D-2792): the held deletions, 0 when nothing is held. */
  held: number;
  /** §25.4 (D-2820): the notes that iCloud stubs on Drive stand for. */
  icloudStubs: number;
  /** §27.2 (D-3601): notes can be renamed: `route: builtIn` and the vault's first run has finished. */
  canRename: boolean;
};
export type DriveFolderDto = { id: string; name: string; isVault: boolean };
/** My Drive as `sync_folders` lists it: parent id (`root` for My Drive) → its folders, with each folder's path. */
export type DriveTree = Record<string, { path: string; folders: DriveFolderDto[] }>;

export type SyncFakeOptions = Partial<Omit<SyncStateDto, 'conflicts' | 'skippedItems' | 'remoteOnly' | 'skipped'>> & {
  conflicts?: SyncConflictDto[]; skipped?: SkippedItemDto[] | number; remoteOnly?: RemoteFileDto[];
  /** Signed in to Google at start (default: `account` is set). */
  signedIn?: boolean;
  drive?: DriveTree;
  /** §26.2: Drive's Computers on the first page; their folders are in `drive` under their ids. */
  computers?: DriveFolderDto[];
  /** `sync_preview`'s `files` per folder id. */
  preview?: Record<string, { name: string; files: number }>;
  /** Milliseconds `sync_pair` takes (the first run). */
  pairMs?: number;
  /** Paths whose `sync_fetch` is held from the page's first load until `releaseFetch(path)` (D-2785). */
  holdFetch?: string[];
  /** §23.3 (D-2796): `sync_remove_vault` can't read the pending count and refuses with `CantCheck`. */
  cantCheck?: boolean;
  /** §28 (D-3609): what isn't on Google Drive of a synced vault that isn't open, for `sync_remove_vault { path }`. */
  closedPending?: number;
  /** D-3616: the vault's Drive folder is gone: `sync_remove_vault` refuses with `FolderGone` unless `anyway`. */
  driveGone?: boolean;
};
export type SyncFake = { init: SyncStateDto; signedIn: boolean; drive: DriveTree; computers: DriveFolderDto[]; preview: Record<string, { name: string; files: number }>; pairMs: number; holdFetch: string[]; cantCheck: boolean; closedPending: number; driveGone: boolean };

export const ACCOUNT = 'test@example.invalid';
export const FOLDER = 'My Drive/Tegg/sync';
/** `files/synced/<name>/` (CP-2 → D-2734). */
export const SYNCED_PATH = '/data/user/0/app.tegg.desktop/files/synced/sync';
export const SYNC_NOW = '2026-10-14T12:00:00+02:00';
export const LAST = '2026-10-14T11:58:00+02:00';
export const P = { vylet: 'Pages/Výlet.md', rozpocet: 'Pages/Rozpočet výletu.md', bezId: 'Pages/Bez id.md', mapa: 'Images/Mapa.md', png: '_attachments/mapa.png', pins: '.tegg/pinned.yml' } as const;

/** `shell/` + `new-empty/.tegg/` + the AND-4 overlay `sync/` (docs/contracts/android-sync.md §14.1). */
export const syncVault = (edit?: (files: Record<string, string>, bin: Record<string, string>) => void): FakeVault =>
  loadVault('sync', ['shell', 'new-empty/.tegg', 'sync'], edit);

/** My Drive with `Tegg/sync` (a vault), `Tegg/Archiv` (not a vault) and `Fotky`. */
export const DRIVE: DriveTree = {
  root: { path: 'My Drive', folders: [{ id: 'TEST-tegg', name: 'Tegg', isVault: false }, { id: 'TEST-fotky', name: 'Fotky', isVault: false }] },
  'TEST-tegg': { path: 'My Drive/Tegg', folders: [{ id: 'TEST-vault', name: 'sync', isVault: true }, { id: 'TEST-archiv', name: 'Archiv', isVault: false }, { id: 'TEST-cesta', name: 'Čeština', isVault: true }] },
  'TEST-vault': { path: 'My Drive/Tegg/sync', folders: [{ id: 'TEST-pages', name: 'Pages', isVault: false }] },
  'TEST-archiv': { path: 'My Drive/Tegg/Archiv', folders: [] },
  'TEST-fotky': { path: 'My Drive/Fotky', folders: [] },
  'TEST-cesta': { path: 'My Drive/Tegg/Čeština', folders: [] },
  'TEST-pages': { path: 'My Drive/Tegg/sync/Pages', folders: [] },
};

export function syncFake(o: SyncFakeOptions = {}): SyncFake {
  const skippedItems = Array.isArray(o.skipped) ? o.skipped : [];
  const remoteOnly = o.remoteOnly ?? [];
  const init: SyncStateDto = {
    route: o.route ?? 'builtIn', status: o.status ?? 'upToDate', remaining: o.remaining ?? 0, lastSynced: o.lastSynced === undefined ? LAST : o.lastSynced,
    files: o.files ?? 26, notDownloaded: o.notDownloaded ?? remoteOnly.length, skipped: typeof o.skipped === 'number' ? o.skipped : skippedItems.length, pending: o.pending ?? 0,
    account: o.account === undefined ? ACCOUNT : o.account, folderPath: o.folderPath === undefined ? FOLDER : o.folderPath,
    auto: o.auto ?? true, allAttachments: o.allAttachments ?? false, conflicts: o.conflicts ?? [], skippedItems, remoteOnly,
    held: o.held ?? 0,
    icloudStubs: o.icloudStubs ?? 0,
    canRename: o.canRename ?? true, // §27.4 (D-3601)
  };
  if (init.route === 'shared') Object.assign(init, { canRename: false, status: 'signedOut', account: null, folderPath: null, files: 0, lastSynced: null });
  return { init, signedIn: o.signedIn ?? !!init.account, drive: o.drive ?? DRIVE, computers: o.computers ?? [], preview: o.preview ?? { 'TEST-vault': { name: 'sync', files: 26 }, 'TEST-cesta': { name: 'Čeština', files: 4 } }, pairMs: o.pairMs ?? 300, holdFetch: o.holdFetch ?? [], cantCheck: o.cantCheck ?? false, closedPending: o.closedPending ?? 0, driveGone: o.driveGone ?? false };
}

/** In-page (serialized): the sync commands of §10.1 on the fake core. */
function installSync(cfg: SyncFake) {
  const w = window as any;
  const x = w.__teggFake;
  if (!x) return;
  const clone = (v: unknown) => JSON.parse(JSON.stringify(v));
  const s = (w.__teggSync = {
    state: clone(cfg.init), signedIn: cfg.signedIn, held: {} as Record<string, (() => void)[]>, heldPaths: [...cfg.holdFetch] as string[], fetched: [] as string[],
    flushed: [] as number[], runId: 0, signals: [] as unknown[],
  });
  const emitStatus = () => x.emit('sync:status', { status: s.state.status, remaining: s.state.remaining });
  w.__teggSyncSet = (patch: any) => { Object.assign(s.state, patch); return emitStatus(); };
  for (const c of ['sync_state', 'sync_folders', 'sync_preview', 'sync_signal', 'sync_settings_set', 'sync_sign_in', 'sync_sign_out', 'sync_held']) x.reads.add(c);
  const h = x.handlers as Record<string, (a: any) => unknown>;
  const refuse = (kind: string, message = '') => { throw { kind, message }; };
  h.sync_state = () => clone(s.state);
  h.sync_now = () => {
    if (!s.signedIn || s.state.status === 'needsSignIn' || s.state.status === 'signedOut') refuse('NotSignedIn');
    return null;
  };
  h.sync_signal = (a: any) => {
    s.signals.push(clone(a ?? {}));
    if (a?.signal === 'flushed') s.flushed.push(Number(a.runId));
    return null;
  };
  h.sync_sign_in = () => {
    s.signedIn = true;
    s.state.account = 'test@example.invalid';
    if (s.state.status === 'signedOut' || s.state.status === 'needsSignIn') s.state.status = 'upToDate';
    emitStatus();
    return { email: 'test@example.invalid' };
  };
  h.sync_sign_out = () => {
    s.signedIn = false;
    s.state.status = 'signedOut';
    s.state.account = null;
    emitStatus();
    return null;
  };
  h.sync_folders = (a: any) => {
    if (!s.signedIn) refuse('NotSignedIn');
    const id = a?.parent ?? 'root';
    const node = cfg.drive[id] ?? { path: 'My Drive', folders: [] };
    const parentId = id === 'root' || cfg.computers.some((c) => c.id === id) ? null : (Object.entries(cfg.drive).find(([, v]) => v.folders.some((f) => f.id === id))?.[0] ?? 'root');
    return { path: node.path, parentId, folders: clone(node.folders), computers: id === 'root' ? clone(cfg.computers) : [] };
  };
  h.sync_preview = (a: any) => {
    const p = cfg.preview[a?.folderId];
    if (!p) refuse('NotATeggVault');
    return clone(p);
  };
  h.sync_pair = (a: any) => new Promise((resolve) => {
    let left = cfg.preview[a?.folderId]?.files ?? 0;
    s.state.status = 'syncing';
    s.state.remaining = left;
    emitStatus();
    const step = Math.max(10, Math.floor(cfg.pairMs / Math.max(1, left)));
    const tick = () => {
      left = Math.max(0, left - 1);
      s.state.remaining = left;
      emitStatus();
      if (left > 0) { setTimeout(tick, step); return; }
      s.state.status = 'upToDate';
      s.state.files = cfg.preview[a?.folderId]?.files ?? 0;
      emitStatus();
      // D-2785: the first run leaves the new vault open, as the Android shell does: the vault in
      // `files/synced/<name>/` (startSyncPhone offers `syncVault()` there), then `vault:start` with state `open`.
      const path = `/data/user/0/app.tegg.desktop/files/synced/${String(a?.name ?? 'sync')}`;
      Promise.resolve()
        .then(() => (h.vault_current({}) ? null : h.vault_open({ path })))
        .catch(() => null)
        .then(() => { if (w.__teggAndroidSet) w.__teggAndroidSet({ state: 'open' }); })
        .then(() => resolve(h.vault_current({})));
    };
    setTimeout(tick, step);
  });
  h.sync_settings_set = (a: any) => {
    if (typeof a?.auto === 'boolean') s.state.auto = a.auto;
    if (typeof a?.allAttachments === 'boolean') s.state.allAttachments = a.allAttachments;
    if (s.state.status === 'upToDate' && s.state.auto === false) s.state.status = 'paused';
    else if (s.state.status === 'paused' && s.state.auto) s.state.status = 'upToDate';
    emitStatus();
    return null;
  };
  h.sync_fetch = (a: any) => {
    const path = String(a?.path ?? '');
    const r = s.state.remoteOnly.find((f: any) => f.path === path);
    if (!r) refuse('NotRemoteOnly');
    if (s.state.status === 'offline') refuse('Offline');
    if (r.size > 100_000_000 && !a?.tap) refuse('TooLarge');
    const done = () => {
      s.state.remoteOnly = s.state.remoteOnly.filter((f: any) => f.path !== path);
      s.state.notDownloaded = s.state.remoteOnly.length;
      s.fetched.push(path);
      x.emit('sync:fetched', { path });
    };
    if (s.heldPaths.includes(path)) (s.held[path] ??= []).push(done);
    else setTimeout(done, 20);
    return null;
  };
  w.__teggSyncRelease = (path: string) => {
    s.heldPaths = s.heldPaths.filter((p) => p !== path);
    for (const f of s.held[path] ?? []) f();
    delete s.held[path];
  };
  // §23.1 (D-2792): the owner's choice for held deletions; the fake resolves them at once.
  h.sync_held = (a: any) => {
    if (a?.choice !== 'trash' && a?.choice !== 'download') refuse('BadChoice');
    s.state.held = 0;
    if (s.state.status === 'deletionsHeld') s.state.status = 'upToDate';
    emitStatus();
    return null;
  };
  h.sync_remove_vault = (a: any) => {
    // §28 (D-3609): another path than the open vault's: a vault in Tegg's own storage that isn't open. Its own pending
    // count, its entry of the recent list; the open vault and the start state stay.
    const nfc = (p: unknown) => String(p).normalize('NFC');
    if (a?.path != null && !(x.vault && nfc(a.path) === nfc(x.path))) {
      if (!nfc(a.path).startsWith('/data/user/0/app.tegg.desktop/files/synced/')) refuse('NotPaired');
      if (cfg.driveGone && !a.anyway) refuse('FolderGone');
      if (cfg.cantCheck && !a.anyway) refuse('CantCheck');
      if (cfg.closedPending > 0 && !a.anyway) refuse('NotSynced', String(cfg.closedPending));
      x.recent = x.recent.filter((r: any) => nfc(r.path) !== nfc(a.path));
      return null;
    }
    if (cfg.driveGone && !a?.anyway) refuse('FolderGone');
    if (cfg.cantCheck && !a?.anyway) refuse('CantCheck');
    const count = (s.state.pending ?? 0) + (s.state.conflicts?.length ?? 0);
    if (count > 0 && !a?.anyway) refuse('NotSynced', String(count));
    w.__teggSync.removed = true;
    if (w.__teggAndroidSet) w.__teggAndroidSet({ state: 'none' });
    return null;
  };
  h.sync_conflict_keep = (a: any) => {
    const path = String(a?.path ?? '');
    const before = s.state.conflicts.length;
    s.state.conflicts = s.state.conflicts.filter((c: any) => c.path !== path && c.copy !== path);
    if (s.state.conflicts.length === before) refuse('NotFound');
    emitStatus();
    return null;
  };
}

export type SyncHandle = PhoneHandle & {
  set(patch: Partial<SyncStateDto>): Promise<void>;
  emitSync(event: 'sync:status' | 'sync:flush' | 'sync:fetched' | 'sync:conflict', payload: unknown): Promise<void>;
  holdFetch(path: string): Promise<void>;
  releaseFetch(path: string): Promise<void>;
  /** The sync commands the page sent, in order, with their arguments. */
  syncCalls(): Promise<{ cmd: string; args: any; ok?: boolean; at?: number }[]>;
  syncState(): Promise<SyncStateDto>;
  /** A run: `sync:flush { runId }`, the wait for `sync_signal flushed` (≤ 1,000 ms; answers whether it came), then
   *  `syncing` counting down from `plan.files` every `plan.stepMs`, then `plan.end` (default `upToDate`). */
  run(start: 'full' | 'uploadOnly', plan?: { files?: number; stepMs?: number; end?: SyncStatus; before?: () => Promise<void> }): Promise<{ flushed: boolean; runId: number }>;
};

export async function startSyncPhone(page: Page, o: PhoneOptions & { sync?: SyncFake } = {}): Promise<SyncHandle> {
  const sync = o.sync ?? syncFake();
  const shared = sync.init.route === 'shared';
  const core = await startPhone(page, {
    now: SYNC_NOW,
    vault: o.vault === undefined ? syncVault() : o.vault,
    vaultPath: shared ? '/storage/emulated/0/Documents/sync' : SYNCED_PATH,
    ...o,
    // D-2785: the folder `sync_pair` opens when a test starts without a vault.
    dirs: { [SYNCED_PATH]: syncVault(), ...o.dirs },
    beforeGoto: async () => {
      await page.addInitScript(installSync, sync);
      await o.beforeGoto?.();
    },
  });
  const handle: SyncHandle = Object.assign(core, {
    set: (patch: Partial<SyncStateDto>) => page.evaluate((p) => (window as any).__teggSyncSet(p), patch),
    emitSync: (event: string, payload: unknown) => page.evaluate(([e, p]) => (window as any).__teggFake.emit(e, p), [event, payload] as const),
    holdFetch: (path: string) => page.evaluate((p) => { (window as any).__teggSync.heldPaths.push(p); }, path),
    releaseFetch: (path: string) => page.evaluate((p) => (window as any).__teggSyncRelease(p), path),
    syncCalls: async () => (await core.calls()).filter((c) => c.cmd.startsWith('sync_')).map((c) => ({ cmd: c.cmd, args: c.args as any, ok: c.ok, at: c.at })),
    syncState: () => page.evaluate(() => JSON.parse(JSON.stringify((window as any).__teggSync.state))),
    run: async (start: 'full' | 'uploadOnly', plan: { files?: number; stepMs?: number; end?: SyncStatus; before?: () => Promise<void> } = {}) => {
      const runId = await page.evaluate(() => ++(window as any).__teggSync.runId);
      let flushed = false;
      if (start === 'full') {
        await page.evaluate((id) => (window as any).__teggFake.emit('sync:flush', { runId: id }), runId);
        const t0 = Date.now();
        while (Date.now() - t0 < 1000) {
          if (await page.evaluate((id) => (window as any).__teggSync.flushed.includes(id), runId)) { flushed = true; break; }
          await new Promise((r) => setTimeout(r, 25));
        }
      }
      await plan.before?.();
      const n = plan.files ?? 0;
      for (let left = n; left > 0; left--) {
        await handle.set({ status: 'syncing', remaining: left });
        await new Promise((r) => setTimeout(r, plan.stepMs ?? 100));
      }
      await handle.set({ status: plan.end ?? 'upToDate', remaining: 0 });
      return { flushed, runId };
    },
  });
  return handle;
}

// ------------------------------------------------------------------------------------------------ lookups

/** §12.5: the status line (a `div`; a note's `Syncing` is a `span`, `syncMark`). */
export const statusLine = (page: Page) => page.locator('div[role="status"][aria-live="polite"][aria-label="Sync progress"]');
/** §12.5: a note's `Syncing` (`SyncMark`, D-3592) in the title line of `scope` (the page or one tab panel). Its name and
 *  text aren't part of the lookup, so it also finds it under the pseudo-locale. */
export const syncMark = (scope: Page | Locator) => scope.locator('[data-title-line] span.sync-mark[role="status"]');
export const byCommand = (scope: Page | Locator, id: string) => scope.locator(`[data-command="${id}"]`);
export async function needCommand(scope: Page | Locator, id: string, what = id): Promise<Locator> {
  return must(byCommand(scope, id).first(), `${what} (data-command="${id}")`);
}
export const switchNamed = (page: Page, name: string) => page.getByRole('main').getByRole('switch', { name: rx(name) });

/** RA27's English texts (contract §12.9), for the tests' expectations. */
export const T = {
  title: 'Sync', setup: 'Sync a vault from Google Drive', signIn: 'Sign in to Google', chooseFolder: "Choose the vault's folder on Google Drive", teggVault: 'Tegg vault',
  useFolder: 'Use this folder', vaultName: 'Vault name', start: 'Sync',
  firstRun: (n: number) => `${n} files will be downloaded. Attachments download when a note that shows them opens.`,
  upToDate: 'Up to date', syncing: (n: number) => (n === 1 ? 'Syncing 1 file…' : `Syncing ${n} files…`), short: 'Syncing', offline: 'Offline',
  offlineText: 'Changes stay on this phone until Tegg can reach Google Drive.', retrying: 'Google Drive is busy. Tegg will try again.', paused: 'Automatic sync is off',
  signInAgain: 'Sign in to Google again', folderGone: "The vault's Drive folder can't be found", full: 'Google Drive is full',
  fullText: 'Changes stay on this phone until there is space on Google Drive.', signedOut: 'Signed out',
  last: (t: string) => `Last synced at ${t}`, files: (n: number) => (n === 1 ? '1 file' : `${n} files`),
  notDownloaded: (n: number) => (n === 1 ? '1 attachment not downloaded' : `${n} attachments not downloaded`),
  skippedCount: (n: number) => (n === 1 ? "1 item Tegg doesn't sync" : `${n} items Tegg doesn't sync`),
  pending: (n: number) => (n === 1 ? "1 change isn't on Google Drive yet" : `${n} changes aren't on Google Drive yet`),
  now: 'Sync now', account: 'Google Drive', folder: 'Drive folder', auto: 'Sync on start and after saving', allAttachments: 'Download all attachments',
  explain: 'Attachments download when a note that shows them opens. Sync runs only while Tegg is open. Tegg talks only to Google Drive.',
  signOut: 'Sign out of Google', signOutConfirm: 'Sign out of Google? This phone keeps the vault. Sync stops until you sign in again.',
  remove: 'Remove from this phone', removeConfirm: (name: string) => `Remove “${name}” from this phone? The vault stays on Google Drive.`,
  removeRefused: (n: number) => `${n} changes aren't on Google Drive yet. Sync first.`,
  removeGone: (name: string) => `The folder of “${name}” can't be found on Google Drive. This phone may hold the only copy of its notes, and removing the vault deletes it.`,
  removeCantCheck: "Tegg can't check this vault's changes. Nothing was removed.",
  deletionsHeld: (n: number) => (n === 1 ? "1 file would go to Drive's trash" : `${n} files would go to Drive's trash`),
  heldTrash: "Move to Drive's trash", heldDownload: 'Download them again',
  sharedVault: 'Built-in sync works for vaults that Tegg keeps in its own storage. Set one up from Google Drive in the vault chooser.',
  privateNote: "This vault lives in Tegg's own storage. Uninstalling Tegg or clearing its data removes it from this phone.",
  notDownloadedLine: (name: string, size: string) => `${name} · ${size} · Not downloaded`, download: 'Download', downloadSize: (size: string) => `Download (${size})`, offlineMedia: 'Available when online',
  conflictsCount: (n: number) => (n === 1 ? '1 note needs a choice' : `${n} notes need a choice`),
  footer: 'Nothing was overwritten. Open a note to compare the two versions and keep one, or both.',
  both: (t: string) => `Changed on this phone and elsewhere · ${t}`, deletedElsewhere: 'Deleted elsewhere, changed on this phone · kept',
  deletedHere: 'Changed elsewhere, deleted on this phone · kept', settings: 'Settings file changed on this phone and elsewhere', keep: 'Keep', trash: 'Move to trash',
  syncText: 'This note changed on this phone and elsewhere. Both versions are kept until you choose.',
  kind: { doc: 'Google Doc', sheet: 'Google Sheet', slides: 'Google Slides', form: 'Google Form', drawing: 'Google Drawing', shortcut: 'Shortcut', googleOther: 'Google Drive item', name: 'Name not allowed on the phone' },
  mark: 'Google Drive', notAVault: "This folder isn't a Tegg vault.",
  /** §25.4 (D-2820): `banner.placeholdersPhone`, the phone's online-only banner (region `Offline files`). */
  placeholdersPhone: (n: number) => (n === 1
    ? `1 note is only an iCloud placeholder, so its content isn't on this phone. Download it on the Mac that keeps it in iCloud.`
    : `${n} notes are only iCloud placeholders, so their content isn't on this phone. Download them on the Mac that keeps them in iCloud.`),
  /** The Mac's `banner.placeholders` (FR-VLT-03 AC-4), which the phone never shows (AC-10). */
  placeholdersMac: /online-only and not indexed|available offline in your sync app/i,
} as const;
