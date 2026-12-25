// Slice AND-4 (docs/contracts/android-sync.md §12.5; RA24, board Mobile Y3, FR-UX-07 AC-19, D-2725): the status line
// directly below the app bar (below the indexing line when both show) for the states that need the owner; files moving
// show in the note only (`SyncMark`, D-3592, D-3593). A tap opens Settings › Sync. It never blocks input, and there is no sync icon in the app bar.
import { t } from '../i18n/catalog';
import { statusView } from './sync';
import { useSyncState } from './syncStore';

export function SyncStatusLine({ onOpen }: { onOpen: () => void }) {
  const s = useSyncState();
  if (!s || s.route !== 'builtIn') return null;
  const line = statusView(s).line;
  if (!line) return null;
  return (
    <div role="status" aria-live="polite" aria-label={t('sync.progress')} className={`phone-sync-status phone-sync-status-${s.status}`}
      data-command="sync.open" tabIndex={0} onClick={onOpen}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}>
      <span>{line}</span>
    </div>
  );
}
