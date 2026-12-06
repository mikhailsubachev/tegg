// Slice AND-4 (docs/contracts/android-sync.md §10.3, §12): the open vault's sync state on the phone, shared by the status
// line, Settings › Sync, Conflicts and the attachment placeholders. `sync:status` updates the status at once and reads
// `sync_state` again (a count it shows may have changed); `sync:fetched` drops the file from `remoteOnly`.
import { useSyncExternalStore } from 'react';
import { syncEvents, syncIpc, type SyncStateDto } from '../ipc/sync';

let state: SyncStateDto | null = null;
const listeners = new Set<() => void>();
let generation = 0;
/** Bumped by each event: a read issued before the last event gets that event's status on top. */
let eventSeq = 0;
let last: { status: SyncStateDto['status']; remaining: number } | null = null;
let reading = false;
let again = false;
/** Paths a placeholder already asked for by showing (§12.6: once). */
const shownFetch = new Set<string>();
/** Paths that came down this session (`sync:fetched`): shown as the file until the editor resolves its link again. */
const fetched = new Set<string>();

function set(next: SyncStateDto | null) {
  state = next;
  for (const f of listeners) f();
}

/** Reads `sync_state` again (coalesced while a read is on its way). */
export async function refreshSync(): Promise<void> {
  const gen = generation;
  if (reading) { again = true; return; }
  reading = true;
  try {
    do {
      again = false;
      const seq = eventSeq;
      let s: SyncStateDto | null = null;
      try { s = await syncIpc.state(); } catch { s = null; }
      if (gen !== generation) return;
      if (s && seq !== eventSeq && last) s = { ...s, ...last };
      if (s) set(s);
    } while (again && gen === generation);
  } finally {
    if (gen === generation) reading = false;
  }
}

/** Starts following the open vault's sync state (App, Android, a vault open); returns the stop function. */
export function startSync(): () => void {
  const gen = ++generation;
  reading = false;
  again = false;
  last = null;
  shownFetch.clear();
  fetched.clear();
  set(null);
  const un = [
    syncEvents.status((p) => {
      if (gen !== generation) return;
      eventSeq++;
      last = { status: p.status, remaining: p.remaining };
      if (state) set({ ...state, status: p.status, remaining: p.remaining });
      void refreshSync();
    }),
    syncEvents.fetched((p) => {
      if (gen !== generation || !state) return;
      const path = p.path.normalize('NFC');
      fetched.add(path);
      const remoteOnly = state.remoteOnly.filter((r) => r.path.normalize('NFC') !== path);
      set({ ...state, remoteOnly, notDownloaded: Math.min(state.notDownloaded, remoteOnly.length) });
      void refreshSync();
    }),
  ];
  void refreshSync();
  return () => {
    if (gen === generation) { generation++; set(null); }
    for (const u of un) void u.then((f) => f());
  };
}

export function syncState(): SyncStateDto | null {
  return state;
}

const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const get = () => state;

/** The open vault's sync state (null before the first read, on the desktop and with no vault). */
export function useSyncState(): SyncStateDto | null {
  return useSyncExternalStore(subscribe, get, get);
}

/** The vault syncs with the built-in route (FR-SYN-21). */
export const builtIn = (s: SyncStateDto | null = state): boolean => s?.route === 'builtIn';

/** §12.6: a placeholder shown for a file ≤ 100 MB asks for it once; a tap always asks (`tap: true`). */
export function fetchAttachment(path: string, tap: boolean): void {
  const p = path.normalize('NFC');
  if (!tap) {
    if (shownFetch.has(p)) return;
    shownFetch.add(p);
  }
  void syncIpc.fetch(p, tap).catch(() => {});
}

/** A path fetched this session that `target` (a path or a file name) names, or null. */
export function fetchedPath(target: string): string | null {
  const want = target.normalize('NFC');
  if (fetched.has(want)) return want;
  const name = want.split('/').pop() ?? want;
  for (const p of fetched) if ((p.split('/').pop() ?? '') === name) return p;
  return null;
}
