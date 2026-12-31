// Slice 6A (docs/contracts/ms6-trash-media.md §6.2; R76, D-622): above the body of an Image or PDF object's page: the
// image at its natural size (or the PDF card), the file's name and metadata, `Open in Preview` and `Reveal in Finder`.
import { isPhone } from '../phone/layout';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { MediaFigure } from './MediaFigure';
import { PdfCard } from './PdfCard';
import { PdfRegion } from './PdfRegion';
import { sizeText } from './format';
import { isAndroid } from '../platform';
import { AttachmentPlaceholder, remoteOnlyFile } from '../phone/AttachmentPlaceholder';
import { fetchedPath, useSyncState } from '../phone/syncStore';

const num = (v: unknown) => (typeof v === 'number' ? v : typeof v === 'string' && /^\d+$/.test(v.trim()) ? Number(v) : null);

// D-3606: pdf.js is loaded with the first PDF page; a web view too old for it gets the message instead.
const PdfPages = lazy<ComponentType<{ path: string; title: string }>>(() => import('./PdfPages').catch(() => ({ default: ({ title }: { path: string; title: string }) => <PdfRegion title={title} state="failed" /> })));

export function MediaObjectView({ path, type, title, data }: { path: string; type: string; title: string; data: Record<string, unknown> }) {
  const raw = typeof data.file === 'string' ? data.file : '';
  const target = raw.replace(/^!?\[\[|\]\]$/g, '').split('|')[0].split('#')[0].trim();
  const [file, setFile] = useState<string | null>(null);
  useEffect(() => {
    if (!target) return;
    let live = true;
    void ipc.linkResolve(path, [target]).then((r) => { if (live) setFile(r[0]?.kind === 'media' || r[0]?.kind === 'trashed' ? r[0].path ?? null : null); }, () => {});
    return () => { live = false; };
  }, [path, target]);
  // Slice AND-4 (android-sync §12.6): on the phone a file on Google Drive only shows the placeholder, then the image
  // or the PDF (FR-ATT-02 AC-6).
  const sync = useSyncState();
  if (!target) return null;
  const remote = isAndroid() && !file ? remoteOnlyFile(sync?.remoteOnly, target) : null;
  const down = isAndroid() && !file && !remote ? fetchedPath(target) : null;
  const here = file ?? down;
  const size = num(data.size);
  const w = num(data.width);
  const h = num(data.height);
  const meta = [target.split('/').pop(), typeof data['media-type'] === 'string' ? data['media-type'] : null, size !== null ? sizeText(size) : null, w !== null && h !== null ? `${w} × ${h}` : null].filter(Boolean).join(' · ');
  return (
    <div className="media-object">
      {here && (type === 'pdf' ? <PdfCard path={here} title={title} object={path} /> : <MediaFigure path={here} title={title} object={null} />)}
      {remote && <AttachmentPlaceholder file={remote} />}
      {!here && !remote && <p className="media-missing">{t('media.missing', { name: target.split('/').pop() ?? target })}</p>}
      <p className="muted media-object-meta" data-user-content>{meta}</p>
      {here && type === 'pdf' && <Suspense fallback={<PdfRegion title={title} state="loading" />}><PdfPages path={here} title={title} /></Suspense>}
      {file && !isPhone() && (
        <div className="media-object-actions">
          <button type="button" tabIndex={0} onClick={() => void ipc.mediaOpen(file).catch(() => {})}>{t('media.openPreview')}</button>
          <button type="button" tabIndex={0} onClick={() => void ipc.mediaReveal(file).catch(() => {})}>{t('media.reveal')}</button>
        </div>
      )}
    </div>
  );
}
