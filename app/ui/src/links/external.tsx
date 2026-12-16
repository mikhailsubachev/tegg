// URLs shown as links (docs/acceptance/property-links.md RL1; D-3327…D-3331): `http(s)` opens in the browser, a local
// `file:` URL in Finder. The phone can't open the Mac's files, so there a `file:` URL is text.
import type { SyntheticEvent } from 'react';
import { localFilePath, urlKind, urlParts, type UrlPart } from '@tegg/doc';
import { localItem, urlChipText } from '../cards/model';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import { isAndroid } from '../platform';
import { showToast } from '../trash/toast';

/** Opens a URL outside Tegg; a `file:` path that isn't there says so. */
export function openUrl(url: string): void {
  ipc.openExternal(url).catch((e: { kind?: string } | null) => {
    if (e?.kind === 'NotFound') showToast(t('link.fileMissing', { path: localFilePath(url) ?? url }));
  });
}

/** The URLs of a property value: a value that is one URL is that URL as a whole, else as they end in a sentence. */
export function valueUrls(text: string): UrlPart[] {
  const kind = urlKind(text);
  return kind ? [{ url: text.trim(), kind }] : urlParts(text);
}
export const hasUrl = (text: string) => valueUrls(text).some((p) => 'url' in p);

/** What to call a link's target for screen readers. */
export const linkHint = (kind: 'web' | 'file') => t(kind === 'file' ? 'link.finder' : 'link.external');

/** One URL of a property value (`value`: as written) or of a table cell (`cell`: `<host>/<last segment>`, D-2085). */
export function UrlLink({ url, kind, form, tabIndex }: { url: string; kind: 'web' | 'file'; form: 'value' | 'cell'; tabIndex?: number }) {
  const file = kind === 'file' ? localItem(url) : null;
  const shown = file ? file.text : form === 'cell' ? urlChipText(url) : url;
  const title = kind === 'file' ? localFilePath(url)! : url;
  if (kind === 'file' && isAndroid()) return <span title={title} data-user-content>{shown}</span>;
  const own = (e: SyntheticEvent) => e.stopPropagation(); // never the row's, the card's or the preview's click
  return (
    <a href="#" className={`external-link url-link${form === 'cell' ? ' cell-link' : ''}`} data-link-kind="external" title={title} tabIndex={tabIndex}
      aria-description={linkHint(kind)} data-user-content
      onMouseDown={(e) => { if (form === 'value') e.preventDefault(); }}
      onClick={(e) => { e.preventDefault(); own(e); if (e.detail <= 1) openUrl(url); }}
      onDoubleClick={own} onKeyDown={(e) => { if (e.key === 'Enter') own(e); }}>
      {shown}
    </a>
  );
}

/** A text with its URLs as links. `textHidden`: the text between them is read from the field under it. */
export function UrlText({ text, form, tabIndex, textHidden }: { text: string; form: 'value' | 'cell'; tabIndex?: number; textHidden?: boolean }) {
  return (
    <>
      {valueUrls(text).map((p, i) => ('url' in p
        ? <UrlLink key={i} url={p.url} kind={p.kind} form={form} tabIndex={tabIndex} />
        : <span key={i} aria-hidden={textHidden || undefined} data-user-content>{form === 'cell' ? p.text.replace(/\s+/g, ' ') : p.text}</span>))}
    </>
  );
}
