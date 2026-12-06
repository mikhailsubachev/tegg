// Slice AND-4 (docs/contracts/android-sync.md §12.6; FR-ATT-01 AC-18, FR-VLT-03 AC-7, D-2712, D-2713): an attachment that
// is on Google Drive only. Shown for a file ≤ 100 MB it asks for the file once (`sync_fetch { tap: false }`); `Download`
// asks at once (`tap: true`); a larger file downloads only from its `Download ({size})`. `sync:fetched` swaps it for the
// image (the caller re-renders from the sync state). The Download button's `attachment.download:<n>` is set by the phone's
// numbering pass (contentCommands.ts), in document order.
import { useEffect } from 'react';
import { t } from '../i18n/catalog';
import type { RemoteFileDto } from '../ipc/sync';
import { Icon } from '../shell/Icon';
import { attachmentLabel, formatSize } from './sync';
import { fetchAttachment, useSyncState } from './syncStore';

/** Above this size a file downloads only from a tap (D-2713). */
export const AUTO_FETCH_MAX = 100_000_000;

/** The Drive-only file a media target names, when the open vault syncs (by path, else by file name). */
export function remoteOnlyFile(remoteOnly: RemoteFileDto[] | undefined, target: string, path?: string | null): RemoteFileDto | null {
  if (!remoteOnly?.length) return null;
  const want = (path ?? target).normalize('NFC');
  const exact = remoteOnly.find((r) => r.path.normalize('NFC') === want);
  if (exact) return exact;
  if (path) return null;
  const name = want.split('/').pop() ?? want;
  return remoteOnly.find((r) => (r.path.normalize('NFC').split('/').pop() ?? '') === name) ?? null;
}

export function AttachmentPlaceholder({ file }: { file: RemoteFileDto }) {
  const s = useSyncState();
  const name = file.path.split('/').pop() ?? file.path;
  const big = file.size > AUTO_FETCH_MAX;
  useEffect(() => { if (!big) fetchAttachment(file.path, false); }, [file.path, big]);
  return (
    <figure className="phone-attachment" aria-label={t('attachment.notDownloadedLabel', { name })} data-media-path={file.path.normalize('NFC')}>
      <Icon name="image" />
      <figcaption>{attachmentLabel(name, file.size, s?.status === 'offline')}</figcaption>
      <button type="button" className="phone-button" data-attachment-download=""
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); fetchAttachment(file.path, true); }}>
        {big ? t('attachment.downloadSize', { size: formatSize(file.size) }) : t('attachment.download')}
      </button>
    </figure>
  );
}
