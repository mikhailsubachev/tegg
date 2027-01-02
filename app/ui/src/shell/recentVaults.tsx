// D-3609 (ms3-shell §12.6; FR-VLT-01 AC-36…AC-43): the recent-vaults list with removal and Undo, shared by the vault
// menu (Frame.tsx) and the Android chooser. Only the machine-local list changes, except for a synced vault on the phone,
// whose copy is removed after the question of Settings › Sync (D-2728).
import { useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { errorKind, ipc } from '../ipc/client';
import { syncIpc } from '../ipc/sync';
import type { RecentPlaceDto, RecentVaultDto } from '../ipc/types';
import { Sheet } from '../phone/Sheet';
import { Icon } from './Icon';

const same = (a: string, b: string) => a.normalize('NFC') === b.normalize('NFC');

/** The latest removal, which `Undo` takes back. */
type Removed = { text: string; entries: RecentPlaceDto[] };
/** `anyway`: the second question, about a vault whose Drive folder is gone (D-3616). */
type Ask = { body: string; remove: RecentVaultDto | null; anyway?: boolean; before?: Before; opener?: HTMLElement | null };

/** The palette's `Remove vaults not found`: set by the mounted vault menu. */
export const vaultMenuCommand: { removeMissing: (() => void) | null } = { removeMissing: null };

/** `before` runs just before the rows leave the list (they are still drawn): the caller picks where the focus goes. */
type Before = (gone: RecentVaultDto[]) => void;

export function useRecentVaults(openPath: string | null) {
  const [list, setList] = useState<RecentVaultDto[] | null>(null);
  const [removed, setRemovedState] = useState<Removed | null>(null);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** Synced vaults being removed (it waits for a sync that is still finishing): their × is off. */
  const [leaving, setLeaving] = useState<string[]>([]);
  const latest = useRef<Removed | null>(null);
  const setRemoved = (r: Removed | null) => { latest.current = r; setRemovedState(r); };
  // Raised when the list closes: what finishes after that changes nothing that is shown (AC-37).
  const shown = useRef(0);
  // One change of the list at a time, in the order of the clicks: `Undo` is for the latest one.
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = <T,>(f: () => Promise<T>): Promise<T> => {
    const p = queue.current.then(f, f);
    queue.current = p.catch(() => {});
    return p;
  };
  const isOpen = (r: RecentVaultDto) => openPath !== null && same(r.path, openPath);
  const isLeaving = (r: RecentVaultDto) => leaving.some((p) => same(p, r.path));
  const without = (paths: string[]) => setList((l) => l && l.filter((r) => !paths.some((p) => same(p, r.path))));

  /** Shows the list, unless it was closed or `wanted` says no by the time the core answers (null then). */
  const load = async (wanted?: () => boolean): Promise<RecentVaultDto[] | null> => {
    const at = shown.current;
    const l = await ipc.vaultRecent().catch(() => [] as RecentVaultDto[]);
    if (at !== shown.current || (wanted && !wanted())) return null;
    setList(l);
    return l;
  };
  const close = () => { shown.current += 1; setList(null); setRemoved(null); setAsk(null); };
  /** The vaults `Remove <n> vaults not found` takes: never the open one or a synced one. */
  const missing = (l: RecentVaultDto[] | null) => (l ?? []).filter((r) => !r.exists && !r.synced && !isOpen(r));

  const unlist = (rows: RecentVaultDto[], before?: Before): Promise<void> => {
    const at = shown.current;
    return inTurn(async () => {
      let entries: RecentPlaceDto[];
      try {
        entries = await ipc.vaultRecentRemove(rows.map((r) => r.path));
      } catch {
        return; // the row stays (AC-36)
      }
      // Nothing was listed any more: a second click on the same ×, whose first one keeps its line.
      if (at !== shown.current || !entries.length) return;
      before?.(rows);
      without(rows.map((r) => r.path));
      setRemoved({ entries, text: rows.length === 1 ? t('vault.removed', { name: rows[0].name }) : t('vault.removedCount', { count: entries.length }) });
    });
  };
  /** What a vault's × does. A synced vault is asked about first; `opener` gets the focus back from the question. */
  const remove = (r: RecentVaultDto, before?: Before, opener?: HTMLElement | null): void => {
    if (isOpen(r) || isLeaving(r)) return;
    if (r.synced) setAsk({ body: t('sync.removeConfirm', { name: r.name }), remove: r, before, opener });
    else void unlist([r], before);
  };
  // Not in turn: it can wait for a sync that is still finishing, and the other rows stay usable meanwhile.
  const removeSynced = async (r: RecentVaultDto, anyway: boolean, before?: Before, opener?: HTMLElement | null) => {
    const at = shown.current;
    setLeaving((l) => [...l, r.path]);
    try {
      await syncIpc.removeVault(r.path, anyway);
      if (at !== shown.current) return;
      before?.([r]);
      without([r.path]);
      setRemoved(null); // this removal is the latest one, and it has no Undo
    } catch (e) {
      if (at !== shown.current) return;
      const kind = errorKind(e);
      const count = Number((e as { message?: string }).message) || 1;
      if (kind === 'NotSynced') setAsk({ body: t('sync.removeRefused', { count }), remove: null, opener });
      else if (kind === 'FolderGone') setAsk({ body: t('sync.removeGone', { name: r.name }), remove: r, anyway: true, before, opener });
      else if (kind === 'CantCheck') setAsk({ body: t('sync.removeCantCheck'), remove: null, opener });
      else await load(); // it isn't there any more, or not synced: show what is true
    } finally {
      setLeaving((l) => l.filter((p) => p !== r.path));
    }
  };
  /** Takes the latest removal back; `before` gets the first vault that comes back. */
  const undo = (before?: (first: string) => void): Promise<void> => {
    const at = shown.current;
    const what = latest.current;
    return inTurn(async () => {
      // A later removal came first: its own Undo is the one that shows.
      if (!what || what !== latest.current) return;
      try {
        await ipc.vaultRecentRestore(what.entries);
      } catch {
        return; // the line and its Undo stay
      }
      if (at !== shown.current) return;
      const l = await ipc.vaultRecent().catch(() => null);
      if (at !== shown.current) return;
      before?.(what.entries[0].path);
      if (l) setList(l);
      if (latest.current === what) setRemoved(null);
    });
  };

  const question = ask && (
    <Sheet title={t('sync.remove')} opener={ask.opener} onClose={() => setAsk(null)}>
      <p>{ask.body}</p>
      <div className="phone-sheet-buttons">
        <button type="button" data-command="sync.cancel" onClick={() => setAsk(null)}>{t(ask.remove ? 'sync.cancel' : 'dialog.close')}</button>
        {ask.remove && (
          <button type="button" className="primary" data-command="sync.confirm" onClick={() => { const { remove: r, anyway, before, opener } = ask; setAsk(null); void removeSynced(r!, !!anyway, before, opener); }}>{t(ask.anyway ? 'sync.removeAnyway' : 'sync.removeButton')}</button>
        )}
      </div>
    </Sheet>
  );
  return { list, removed, question, load, close, isOpen, isLeaving, missing, unlist, remove, undo };
}

/** The × of a vault's row. */
export function RemoveVaultButton({ name, tabIndex, disabled, onRemove }: { name: string; tabIndex: number; disabled?: boolean; onRemove: (x: HTMLElement) => void }) {
  return (
    <button type="button" tabIndex={tabIndex} className="vault-remove" data-command="vault.remove" aria-label={t('vault.remove', { name })} title={t('vault.removeTip')} disabled={disabled} onClick={(e) => onRemove(e.currentTarget)}>
      <Icon name="x" size={14} />
    </button>
  );
}

/** The line under the vaults; empty without a removal, so a screen reader announces the text when it comes. */
export function RemovedLine({ removed, onUndo }: { removed: { text: string } | null; onUndo: () => void }) {
  return (
    <div role="status" className={removed ? 'vault-removed' : undefined}>
      {removed && (
        <>
          <span data-user-content>{removed.text}</span>
          <button type="button" tabIndex={0} data-command="vault.undoRemove" onClick={onUndo}>{t('vault.undoRemove')}</button>
        </>
      )}
    </div>
  );
}
