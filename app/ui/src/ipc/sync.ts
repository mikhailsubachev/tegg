// Slice AND-4 (docs/contracts/android-sync.md §10.1…§10.3): the client calls and event listeners of built-in Google Drive
// sync. Android only: none of these commands is registered on the desktop (FR-SYN-21 AC-1), and the page calls them only
// on the phone. The DTOs are §10.2's; `RecentVaultDto.synced` comes with the generated types.
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import { invoke } from './android';
import type { VaultInfo } from './types';

export type SyncStatus = 'upToDate' | 'syncing' | 'offline' | 'retrying' | 'paused' | 'needsSignIn' | 'folderGone' | 'driveFull' | 'signedOut' | 'deletionsHeld';
export type SyncConflictDto = { kind: 'both' | 'deletedElsewhere' | 'deletedHere' | 'settings'; path: string; copy: string | null; foundAt: string };
export type SkippedItemDto = { name: string; path: string; kind: 'doc' | 'sheet' | 'slides' | 'form' | 'drawing' | 'shortcut' | 'googleOther' | 'name' };
export type RemoteFileDto = { path: string; size: number };
export type SyncStateDto = {
  route: 'builtIn' | 'shared';
  status: SyncStatus; remaining: number;
  lastSynced: string | null;
  files: number; notDownloaded: number; skipped: number; pending: number;
  account: string | null; folderPath: string | null;
  auto: boolean; allAttachments: boolean;
  conflicts: SyncConflictDto[]; skippedItems: SkippedItemDto[]; remoteOnly: RemoteFileDto[];
  /** §23.1 (D-2792): the held deletions, 0 when nothing is held. */
  held: number;
  /** §25.4 (D-2820): the notes that iCloud stubs on Drive stand for; 0 for a shared-storage vault. */
  icloudStubs: number;
  /** §27.2 (D-3601): the open vault's notes can be renamed on the phone. */
  canRename: boolean;
};
export type DriveFolderDto = { id: string; name: string; isVault: boolean };
export type SyncFoldersDto = { path: string; parentId: string | null; folders: DriveFolderDto[]; computers: DriveFolderDto[] };
export type SyncSignal = 'flushed' | 'hidden' | 'visible' | 'wrote';

export const syncIpc = {
  state: () => invoke<SyncStateDto>('sync_state'),
  now: () => invoke<void>('sync_now'),
  signal: (signal: SyncSignal, runId?: number) => invoke<void>('sync_signal', runId === undefined ? { signal } : { signal, runId }),
  signIn: () => invoke<{ email: string }>('sync_sign_in'),
  folders: (parent?: string) => invoke<SyncFoldersDto>('sync_folders', parent === undefined ? {} : { parent }),
  preview: (folderId: string) => invoke<{ name: string; files: number }>('sync_preview', { folderId }),
  pair: (folderId: string, name: string) => invoke<VaultInfo | null>('sync_pair', { folderId, name }),
  settingsSet: (s: { auto?: boolean; allAttachments?: boolean }) => invoke<void>('sync_settings_set', s),
  signOut: () => invoke<void>('sync_sign_out'),
  fetch: (path: string, tap: boolean) => invoke<void>('sync_fetch', { path, tap }),
  /** §28 (D-3609): `path` is a synced vault that isn't open; without it, the open one. */
  /** `anyway`: the owner's answer to a `FolderGone` refusal (D-3616). */
  removeVault: (path?: string, anyway = false) => invoke<void>('sync_remove_vault', { ...(path === undefined ? {} : { path }), ...(anyway ? { anyway } : {}) }),
  /** §23.1 (D-2792): the owner's answer to held deletions; the core starts the run. */
  held: (choice: 'trash' | 'download') => invoke<void>('sync_held', { choice }),
  conflictKeep: (path: string, version?: 'file' | 'copy') => invoke<void>('sync_conflict_keep', version === undefined ? { path } : { path, version }),
};

export const syncEvents = {
  status: (f: (s: { status: SyncStatus; remaining: number }) => void): Promise<UnlistenFn> => listen<{ status: SyncStatus; remaining: number }>('sync:status', (e) => f(e.payload)),
  flush: (f: (p: { runId: number }) => void): Promise<UnlistenFn> => listen<{ runId: number }>('sync:flush', (e) => f(e.payload)),
  fetched: (f: (p: { path: string }) => void): Promise<UnlistenFn> => listen<{ path: string }>('sync:fetched', (e) => f(e.payload)),
  conflict: (f: (p: { path: string; copy: string | null; kind: SyncConflictDto['kind'] }) => void): Promise<UnlistenFn> =>
    listen<{ path: string; copy: string | null; kind: SyncConflictDto['kind'] }>('sync:conflict', (e) => f(e.payload)),
};
