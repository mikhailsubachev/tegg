// D-3592 (docs/contracts/android-sync.md §12.5, FR-UX-07 AC-20): `Syncing` with a small turning icon beside `Save state`
// in the Note tab's title line while files move. The line keeps its height, so nothing in the note moves when it comes
// or goes. A tap opens Settings › Sync, where the file count is.
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';
import { filesMoving } from './sync';
import { useSyncState } from './syncStore';

export function SyncMark({ onOpen }: { onOpen: () => void }) {
  if (!filesMoving(useSyncState())) return null;
  return (
    <span role="status" aria-live="polite" aria-label={t('sync.progress')} className="sync-mark" data-command="sync.open" tabIndex={0}
      onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(); } }}>
      <Icon name="refresh" size={16} />
      <span>{t('sync.short')}</span>
    </span>
  );
}
