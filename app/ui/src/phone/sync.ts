// Slice AND-4 (docs/contracts/android-sync.md §12.1; RA24, RA25, FR-UX-07 AC-19, FR-SYN-04 AC-17, FR-ATT-01 AC-18): the
// pure functions of the sync surfaces on the phone. No IPC here (L1).
import { t } from '../i18n/catalog';
import { region } from '../i18n/collate';
import { formatDateTime, type DateTimeSetting } from '../i18n/dates';
import type { ConflictRowDto } from '../ipc/types';
import type { SyncConflictDto, SyncStateDto } from '../ipc/sync';

export type StatusView = { title: string; text: string | null; line: string | null; action: 'signIn' | 'held' | null };

/** RA24: the card's title and extra text, the status line's text (null: no line) and the card's button. */
export function statusView(s: Pick<SyncStateDto, 'status' | 'remaining'> & { held?: number }): StatusView {
  switch (s.status) {
    case 'syncing': {
      // D-3593: no line, which would move the page; a note shows `Syncing` beside its Save state (`SyncMark`).
      return { title: t('sync.syncing', { count: s.remaining }), text: null, line: null, action: null };
    }
    case 'offline': return { title: t('sync.offline'), text: t('sync.offlineText'), line: null, action: null };
    case 'retrying': return { title: t('sync.retrying'), text: null, line: null, action: null };
    case 'paused': return { title: t('sync.paused'), text: null, line: null, action: null };
    case 'needsSignIn': return { title: t('sync.signInAgain'), text: null, line: t('sync.signInAgain'), action: 'signIn' };
    case 'folderGone': return { title: t('sync.folderGone'), text: null, line: t('sync.folderGone'), action: null };
    case 'driveFull': return { title: t('sync.full'), text: t('sync.fullText'), line: t('sync.full'), action: null };
    case 'signedOut': return { title: t('sync.signedOut'), text: null, line: null, action: 'signIn' };
    // FR-SYN-20 AC-16 (D-2792): the card and the status line until the owner chooses.
    case 'deletionsHeld': {
      const line = t('sync.deletionsHeld', { count: s.held ?? 0 });
      return { title: line, text: null, line, action: 'held' };
    }
    default: return { title: t('sync.upToDate'), text: null, line: null, action: null };
  }
}

/** D-3592: whether a run is transferring files, when a note shows `Syncing`. */
export const filesMoving = (s: Pick<SyncStateDto, 'route' | 'status' | 'remaining'> | null): boolean =>
  !!s && s.route === 'builtIn' && s.status === 'syncing' && s.remaining > 0;

/** A row of the phone's `conflicts` list: an engine row (FR-SYN-20) or one pair of the index's (FR-SYN-04). The paths
 *  identify it (D-2762). */
export type ConflictRow =
  | { source: 'sync'; kind: SyncConflictDto['kind']; path: string; copy: string | null; foundAt: string }
  | { source: 'index'; kind: string; primary: string; other: string; row: ConflictRowDto };

const nfc = (s: string) => s.normalize('NFC');

/** §12.1: the engine's rows first, in `foundAt` order; then the index's pairs, without any whose files are all in one
 *  engine row (a conflict copy keeps the `id`, so the index also sees it as `duplicateId`). */
export function phoneConflictRows(index: ConflictRowDto[], sync: SyncConflictDto[]): ConflictRow[] {
  const engine: ConflictRow[] = [...sync]
    .map((c, i) => ({ c, i, at: Date.parse(c.foundAt) }))
    .sort((a, b) => (Number.isNaN(a.at) || Number.isNaN(b.at) || a.at === b.at ? a.i - b.i : a.at - b.at))
    .map(({ c }) => ({ source: 'sync', kind: c.kind, path: c.path, copy: c.copy, foundAt: c.foundAt }));
  const sets = sync.map((c) => new Set([c.path, ...(c.copy ? [c.copy] : [])].map(nfc)));
  const pairs: ConflictRow[] = [];
  for (const r of index) {
    for (const o of r.others) {
      const files = [r.primary, o].map(nfc);
      if (sets.some((s) => files.every((f) => s.has(f)))) continue;
      pairs.push({ source: 'index', kind: r.kind, primary: r.primary, other: o, row: r });
    }
  }
  return [...engine, ...pairs];
}

/** `41 KB`, `3 MB`, `120 MB`: base 1,000, as the board. */
export function formatSize(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Math.max(0, bytes);
  let u = 0;
  while (v >= 1000 && u < units.length - 1) { v /= 1000; u++; }
  const n = v >= 10 || u === 0 ? Math.round(v) : Math.round(v * 10) / 10;
  return `${n} ${units[u]}`;
}

/** The placeholder's line (§12.6): `{name} · {size} · Not downloaded`, or offline `Available when online`. */
export function attachmentLabel(name: string, size: number, offline: boolean): string {
  return offline ? t('attachment.offline') : t('attachment.notDownloaded', { name, size: formatSize(size) });
}

/** A time shown on the sync surfaces (RA23's `Last synced at {time}`, RA25's `{time}`): the time in the Date & time
 *  setting, with the date when it isn't today. */
export function syncTime(instant: string, setting?: DateTimeSetting, now: number = Date.now()): string {
  const ms = Date.parse(instant);
  if (Number.isNaN(ms)) return instant;
  const day = (x: number) => { const d = new Date(x); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  if (day(ms) !== day(now)) return formatDateTime(instant, setting);
  const hour12 = setting?.time === '12' ? true : setting?.time === '24' ? false : undefined;
  const loc = hour12 === true ? 'en-US' : hour12 === false ? 'en-GB' : (region() ?? (typeof navigator !== 'undefined' ? navigator.language : 'en'));
  return new Intl.DateTimeFormat(loc, { hour: hour12 === false ? '2-digit' : 'numeric', minute: '2-digit', ...(hour12 === undefined ? {} : { hour12 }) }).format(ms);
}
