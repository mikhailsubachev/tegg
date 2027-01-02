// Slice AND-4 (docs/contracts/android-sync.md §12.3; RA23, RA24, board Mobile Y1; FR-SET-01 AC-15, AC-16, FR-SYN-21 AC-1,
// FR-SYN-20 AC-11): Settings › Sync on the phone and its list of the items Tegg doesn't sync. Nothing here writes the
// vault: the switches are the sync state's (machine-local, FR-STO-07 AC-18).
import { useState } from 'react';
import { t } from '../i18n/catalog';
import { dateTimeSetting } from '../i18n/dates';
import { errorKind } from '../ipc/client';
import { syncIpc, type SyncStateDto } from '../ipc/sync';
import { Icon } from '../shell/Icon';
import { PageHeading } from './PageHeading';
import { Sheet } from './Sheet';
import { statusView, syncTime } from './sync';
import { refreshSync, useSyncState } from './syncStore';

type Heading = React.RefObject<HTMLHeadingElement | null>;
type Ask = { title: string; body: string; ok: string | null; run?: () => Promise<void> };

const ICONS: Record<SyncStateDto['status'], string> = {
  upToDate: 'check', syncing: 'refresh', offline: 'cloud-off', retrying: 'refresh', paused: 'cloud', needsSignIn: 'warning',
  folderGone: 'warning', driveFull: 'warning', signedOut: 'cloud-off', deletionsHeld: 'warning',
};

function Switch({ on, label, command, onFlip }: { on: boolean; label: string; command: string; onFlip: () => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="phone-switch-row" data-command={command} onClick={onFlip}>
      <span aria-hidden="true">{label}</span>
      <span className={`switch${on ? ' on' : ''}`} aria-hidden="true"><span className="switch-knob" /></span>
    </button>
  );
}

export function SyncSettings({ heading, vaultName, onGo }: { heading: Heading; vaultName: string; onGo: (id: string) => void }) {
  const s = useSyncState();
  const [ask, setAsk] = useState<Ask | null>(null);
  const head = <PageHeading ref={heading} tabIndex={-1}>{t('sync.title')}</PageHeading>;
  if (!s) return <div className="page-column phone-settings phone-sync">{head}</div>;
  if (s.route === 'shared') {
    return (
      <div className="page-column phone-settings phone-sync">
        {head}
        <p>{t('sync.sharedVault')}</p>
      </div>
    );
  }
  const v = statusView(s);
  const signIn = () => { void syncIpc.signIn().then(() => refreshSync(), () => {}); };
  // FR-SYN-20 AC-16 (D-2792): the owner's answer to held deletions.
  const held = (choice: 'trash' | 'download') => { void syncIpc.held(choice).then(() => refreshSync(), () => refreshSync()); };
  const flip = (patch: { auto?: boolean; allAttachments?: boolean }) => {
    void syncIpc.settingsSet(patch).then(() => refreshSync(), () => refreshSync());
  };
  const refused = (count: number): Ask => ({ title: t('sync.remove'), body: t('sync.removeRefused', { count }), ok: null });
  /** D-3616: the Drive folder is gone, so what isn't on Drive never will be: the owner decides. */
  const removeGone = (): Ask => ({
    title: t('sync.remove'), body: t('sync.removeGone', { name: vaultName }), ok: t('sync.removeAnyway'),
    run: async () => { try { await syncIpc.removeVault(undefined, true); } catch { await refreshSync(); } },
  });
  const remove = async () => {
    // A fresh read: the page's copy may predate the last save (FR-SET-01 AC-16), and the refusal must count it.
    const now = await syncIpc.state().catch(() => s);
    if (now.status === 'folderGone') { setAsk(removeGone()); return; }
    const count = now.pending + now.conflicts.length;
    if (count > 0) { setAsk(refused(count)); return; }
    setAsk({
      title: t('sync.remove'), body: t('sync.removeConfirm', { name: vaultName }), ok: t('sync.removeButton'),
      run: async () => {
        try { await syncIpc.removeVault(); } catch (e) {
          if (errorKind(e) === 'NotSynced') setAsk(refused(Number((e as { message?: string }).message) || 1));
          else if (errorKind(e) === 'FolderGone') setAsk(removeGone());
          // §23.3 (D-2796): the core can't read the pending count, so nothing was removed.
          else if (errorKind(e) === 'CantCheck') setAsk({ title: t('sync.remove'), body: t('sync.removeCantCheck'), ok: null });
        }
      },
    });
  };
  const signOut = () => setAsk({
    title: t('sync.signOut'), body: t('sync.signOutConfirm'), ok: t('sync.signOutButton'),
    run: async () => { try { await syncIpc.signOut(); } catch { /* the state says what is true */ } await refreshSync(); },
  });
  const lastLine = s.lastSynced ? `${t('sync.last', { time: syncTime(s.lastSynced, dateTimeSetting()) })} · ` : '';
  return (
    <div className="page-column phone-settings phone-sync">
      {head}
      <section className="phone-sync-card" data-status={s.status}>
        <div className="phone-sync-title">
          <Icon name={ICONS[s.status] ?? 'cloud'} />
          <strong>{v.title}</strong>
        </div>
        {v.text && <p className="phone-sync-text">{v.text}</p>}
        <p className="phone-sync-last">
          {lastLine && <span>{lastLine}</span>}
          <span>{t('sync.files', { count: s.files })}</span>
        </p>
        <div className="phone-sync-actions">
          {v.action === 'signIn' && (
            <button type="button" className="phone-button primary" data-command="sync.signIn" onClick={signIn}>{t('sync.signInAction')}</button>
          )}
          {v.action === 'held' && (
            <>
              <button type="button" className="phone-button danger" data-command="sync.heldTrash" onClick={() => held('trash')}>{t('sync.heldTrash')}</button>
              <button type="button" className="phone-button primary" data-command="sync.heldDownload" onClick={() => held('download')}>{t('sync.heldDownload')}</button>
            </>
          )}
          <button type="button" className="phone-button" data-command="sync.now" onClick={() => { void syncIpc.now().then(() => refreshSync(), () => refreshSync()); }}>
            {t('sync.now')}
          </button>
        </div>
      </section>
      {(s.notDownloaded > 0 || s.skipped > 0 || s.pending > 0 || s.icloudStubs > 0) && (
        <ul className="phone-list phone-sync-lines">
          {s.icloudStubs > 0 && <li className="phone-sync-line">{t('banner.placeholdersPhone', { count: s.icloudStubs })}</li>}
          {s.notDownloaded > 0 && <li className="phone-sync-line">{t('sync.notDownloaded', { count: s.notDownloaded })}</li>}
          {s.skipped > 0 && (
            <li>
              <button type="button" className="phone-row phone-sync-row" data-command="sync.skipped" onClick={() => onGo('settings/sync/skipped')}>
                <span>{t('sync.skippedCount', { count: s.skipped })}</span>
                <Icon name="chevron-right" />
              </button>
            </li>
          )}
          {s.pending > 0 && <li className="phone-sync-line">{t('sync.pending', { count: s.pending })}</li>}
        </ul>
      )}
      <dl className="phone-facts">
        <dt>{t('sync.account')}</dt>
        <dd data-user-content>{s.account ?? ''}</dd>
        <dt>{t('sync.folder')}</dt>
        <dd data-user-content>{s.folderPath ?? ''}</dd>
      </dl>
      <div className="phone-sync-switches">
        <Switch on={s.auto} label={t('sync.auto')} command="sync.auto" onFlip={() => flip({ auto: !s.auto })} />
        <Switch on={s.allAttachments} label={t('sync.allAttachments')} command="sync.allAttachments" onFlip={() => flip({ allAttachments: !s.allAttachments })} />
      </div>
      <p className="muted">{t('sync.explain')}</p>
      <p className="muted">{t('sync.privateNote')}</p>
      <div className="phone-sync-account">
        <button type="button" className="phone-button" data-command="sync.signOut" onClick={signOut}>{t('sync.signOut')}</button>
        <button type="button" className="phone-button danger" data-command="sync.remove" onClick={() => void remove()}>{t('sync.remove')}</button>
      </div>
      {ask && (
        <Sheet title={ask.title} onClose={() => setAsk(null)}>
          <p>{ask.body}</p>
          <div className="phone-sheet-buttons">
            <button type="button" data-command="sync.cancel" onClick={() => setAsk(null)}>{t(ask.ok ? 'sync.cancel' : 'dialog.close')}</button>
            {ask.ok && ask.run && (
              <button type="button" className="primary" data-command="sync.confirm" onClick={() => { const r = ask.run!; setAsk(null); void r(); }}>{ask.ok}</button>
            )}
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** `settings/sync/skipped`: one row per item, its name (user content) and its kind (FR-SYN-20 AC-11). */
export function SyncSkipped({ heading }: { heading: Heading }) {
  const s = useSyncState();
  const items = s?.skippedItems ?? [];
  return (
    <div className="page-column phone-settings phone-sync">
      <PageHeading ref={heading} tabIndex={-1}>{t('sync.skippedCount', { count: s?.skipped ?? items.length })}</PageHeading>
      <ul className="phone-list">
        {items.map((x) => (
          <li key={`${x.path}|${x.kind}`} className="phone-sync-skipped">
            <span data-user-content>{x.name}</span>
            <span className="muted">{t(`sync.kind.${x.kind}`)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
