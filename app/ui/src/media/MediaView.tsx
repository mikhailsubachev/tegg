// Slice 6A (docs/contracts/ms6-trash-media.md §6; R74, R77): a block embed of a file, for the editor and the read view:
// an image figure, a PDF card, another file's card, `Can't find "<name>"`, or the trashed placeholder with Restore.
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import type { LinkTargetDto } from '../ipc/types';
import { Icon } from '../shell/Icon';
import { isImageFile, isPdfFile } from './format';
import { MediaFigure } from './MediaFigure';
import { PdfCard } from './PdfCard';
import { isAndroid } from '../platform';
import { AttachmentPlaceholder, remoteOnlyFile } from '../phone/AttachmentPlaceholder';
import { fetchedPath, useSyncState } from '../phone/syncStore';

export type MediaInfo = Pick<LinkTargetDto, 'kind' | 'path' | 'title' | 'type'> & { object?: string | null };

export function MediaView({ target, info, onOpen, text, width }: { target: string; info: MediaInfo | null | undefined; onOpen?: (p: string) => void;
  /** Slice SM-1 (standard-markdown §5): a standard image's own text, its accessible name, and its width. */
  text?: string; width?: string | null }) {
  const name = target.split('/').pop() ?? target;
  // Slice AND-4 (android-sync §12.6): on the phone a file that is on Google Drive only shows the placeholder, never the
  // missing-file state; once it is down it shows as the image.
  const sync = useSyncState();
  const remote = isAndroid() && info?.kind !== 'trashed' && (isImageFile(target) || isPdfFile(target) || info?.kind === 'media')
    ? remoteOnlyFile(sync?.remoteOnly, target, info?.kind === 'media' ? info.path : null) : null;
  if (remote) return <AttachmentPlaceholder file={remote} />;
  const fetched = isAndroid() && (!info || info.kind !== 'media') && isImageFile(target) ? fetchedPath(target) : null;
  if (fetched) return <MediaFigure path={fetched} title={text || name} width={width} object={null} onOpen={onOpen} />;
  if (info?.kind === 'trashed') {
    const title = info.title ?? name;
    return (
      <section className="embed embed-trashed" data-embed-state="trashed" data-embed-target={info.path ?? ''}>
        <p className="embed-trashed-text">
          {t('trash.placeholder', { title })}{' '}
          <button type="button" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (info.path) void ipc.trashRestore(info.path).catch(() => {}); }}>{t('cmd.trashRestore')}</button>
        </p>
      </section>
    );
  }
  const path = info?.kind === 'media' && info.path ? info.path : null;
  // D-630: a file of another type is a card with its name and `Reveal in Finder`, found or not.
  if (!isImageFile(target) && !isPdfFile(target) && (!path || (info?.type !== 'image' && info?.type !== 'pdf'))) {
    const at = path ?? target;
    return (
      <div className="media-file-card" data-media-path={at.normalize('NFC')}>
        <Icon name="file" size={18} />
        <span className="media-file-name" data-user-content>{name}</span>
        <button type="button" tabIndex={0} onClick={(e) => { e.preventDefault(); e.stopPropagation(); void ipc.mediaReveal(at).catch(() => {}); }}>{t('media.reveal')}</button>
      </div>
    );
  }
  if (!path || !info) {
    return <p className="media-missing" data-embed-state="broken">{t('media.missing', { name })}</p>;
  }
  const object = info.object ?? null;
  const title = info.title ?? name;
  if (info.type === 'image' || (!info.type && isImageFile(path))) return <MediaFigure path={path} title={text || title} width={width} object={object} onOpen={onOpen} />;
  return <PdfCard path={path} title={title} object={object} onOpen={onOpen} />;
}
