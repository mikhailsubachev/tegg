// Slice SH (docs/contracts/android-share.md §10, board MobileShare; FR-CAP-08, AC-11…AC-19, AC-45, AC-46): the sheet and
// the messages M1…M3. Its own layer, not `Sheet`: the scrim and swipes do nothing, only Cancel and Back discard (D-3554).
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { shareCanSave, type ShareFile } from '@tegg/doc';
import { TagField } from '../capture/TagField';
import { pluralOf } from '../capture/util';
import { t } from '../i18n/catalog';
import { mediaUrl } from '../ipc/media';
import type { CaptureTagDto, CaptureTypeDto } from '../ipc/types';
import { pdfMeta, sizeText } from '../media/format';
import { Icon, typeIconName } from '../shell/Icon';
import { pushLayer } from './back';
import { hideKeyboard, nativeState } from './native';

export type ShareValues = { type: string; title: string; text: string; tags: string[]; removed: number[]; noteId: string };

/** A modal dialog over a scrim: the focus on the dialog itself (no keyboard until a field is tapped), the rest of the
 *  page inert, system Back handled by `onBack`. */
function ShareLayer({ label, box, onBack, children }: { label: string; box: RefObject<HTMLDivElement | null>; onBack: () => void; children: ReactNode }) {
  const layer = useRef<HTMLDivElement>(null);
  const back = useRef(onBack);
  back.current = onBack;
  useLayoutEffect(() => {
    const pop = pushLayer(() => back.current());
    const mine = layer.current;
    const made: Element[] = [];
    const block = (el: Element) => {
      if (el === mine || el.hasAttribute('inert') || el.tagName === 'SCRIPT') return;
      el.setAttribute('inert', '');
      made.push(el);
    };
    [...document.body.children].forEach(block);
    const added = new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => { if (n instanceof Element) block(n); })));
    added.observe(document.body, { childList: true });
    box.current?.focus({ preventScroll: true });
    return () => {
      pop();
      added.disconnect();
      made.forEach((el) => el.removeAttribute('inert'));
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div ref={layer} className="phone-sheet-layer share-layer">
      <div className="phone-scrim" />
      <div ref={box} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} className="share-dialog">
        <div className="share-grip" aria-hidden="true" />
        {children}
      </div>
    </div>,
    document.body,
  );
}

const refusalLine = (f: ShareFile) => t(f.error === 'tooLarge' ? 'share.tooLarge' : f.error === 'unreadable' ? 'share.unreadable' : 'share.refused', { name: f.name });

export function ShareMessage(props:
  | { kind: 'm1'; refused: ShareFile[]; onCancel: () => void }
  | { kind: 'm2'; onCancel: () => void; onAct: () => void }
  | { kind: 'm3'; path?: string; onCancel: () => void; onAct: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const heading = t(props.kind === 'm1' ? 'share.cantTake' : props.kind === 'm2' ? 'share.noVaultHeading' : 'share.accessHeading');
  return (
    <ShareLayer label={heading} box={box} onBack={props.onCancel}>
      <div className="share-body share-message">
        <span className="share-tile"><Icon name={props.kind === 'm1' ? 'file' : 'folder'} size={20} /></span>
        <h2>{heading}</h2>
        {props.kind === 'm1' && (
          <>
            {props.refused.map((f) => <p key={f.index}>{refusalLine(f)}</p>)}
            <p>{t('share.youCanShare')}</p>
          </>
        )}
        {props.kind === 'm2' && (
          <>
            <p>{t('share.noVault')}</p>
            <p>{t('share.noVaultHelp')}</p>
          </>
        )}
        {props.kind === 'm3' && (
          <>
            <p>{t('share.accessBody')}</p>
            <p className="share-path">{t('share.vaultPath', { path: props.path ?? '' })}</p>
            <p>{t('share.kept')}</p>
          </>
        )}
      </div>
      <div className="share-foot">
        <div className="share-buttons">
          {props.kind === 'm1'
            ? <button type="button" className="share-primary" onClick={props.onCancel}>{t('share.close')}</button>
            : (
              <>
                <button type="button" className="share-secondary" onClick={props.onCancel}>{t('share.cancel')}</button>
                <button type="button" className="share-primary" onClick={props.onAct}>{t(props.kind === 'm2' ? 'share.chooseVault' : 'share.openSettings')}</button>
              </>
            )}
        </div>
      </div>
    </ShareLayer>
  );
}

/** D-3588: a larger picture loads no preview, its bytes would not fit in the WebView's Java heap; it is a file row. */
const MAX_PREVIEW_BYTES = 20 * 1024 * 1024;
const isPicture = (f: ShareFile) => !!f.mediaType?.startsWith('image/') && f.mediaType !== 'image/heic' && f.size <= MAX_PREVIEW_BYTES;

export function ShareSheet({ shareId, vault, types, type, tags, values, files, refused, saving, failed, onChange, onSave, onCancel }: {
  shareId: string;
  vault: string;
  /** Quick Capture's list, in its order (capture.md R55). */
  types: CaptureTypeDto[];
  type: CaptureTypeDto;
  tags: CaptureTagDto[];
  values: ShareValues;
  /** The accepted files still listed, in share order. */
  files: ShareFile[];
  refused: ShareFile[];
  saving: boolean;
  failed: boolean;
  onChange: (patch: Partial<ShareValues>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const typeRef = useRef<HTMLButtonElement>(null);
  const [menu, setMenu] = useState(false);
  const tagsOpen = useRef(false);
  const clearTags = useRef<(() => void) | null>(null);

  // §10.2: first match.
  const back = () => {
    if (menu) setMenu(false);
    else if (tagsOpen.current) clearTags.current?.();
    else if (nativeState().keyboard) hideKeyboard();
    else if (!saving) onCancel();
  };

  // The text field grows with its text up to its CSS limit, then scrolls.
  const fit = () => {
    const el = textRef.current;
    if (!el) return;
    const at = el.scrollTop;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    el.scrollTop = at;
  };
  useLayoutEffect(fit, [values.text]);
  // AC-16: the focused field stays in view when the keyboard resizes the page.
  useEffect(() => {
    const resized = () => {
      fit();
      const a = document.activeElement as HTMLElement | null;
      if (a && box.current?.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) a.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (key: string) => {
    onChange({ type: key });
    setMenu(false);
    typeRef.current?.focus();
  };
  const menuKeys = (e: KeyboardEvent<HTMLDivElement>) => {
    const items = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="menuitemradio"]')];
    const i = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); items[(i + 1) % items.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); items[(i - 1 + items.length) % items.length]?.focus(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setMenu(false); typeRef.current?.focus(); }
  };

  const pictures = files.filter(isPicture);
  const rows = files.filter((f) => !isPicture(f));
  const canSave = shareCanSave(values.title, values.text, files.length);
  const remove = (index: number) => { if (!saving) onChange({ removed: [...values.removed, index] }); };
  const removeButton = (f: ShareFile) => (
    <button type="button" className="share-remove" aria-label={t('share.removeFile', { name: f.name })} aria-disabled={saving || undefined} onClick={() => remove(f.index)}>
      <span><Icon name="x" size={14} /></span>
    </button>
  );
  const colors = Object.fromEntries(tags.map((x) => [x.name.normalize('NFC').toLowerCase(), x.color]));

  return (
    <ShareLayer label={t('share.heading')} box={box} onBack={back}>
      <div className="share-body" onPointerDown={(e) => { if (menu && !(e.target as HTMLElement).closest('.share-type')) setMenu(false); }}>
        <h2>{t('share.heading')}</h2>
        <div className="share-head">
          <div className="share-type">
            <button ref={typeRef} type="button" className="share-type-button" aria-haspopup="menu" aria-expanded={menu} aria-disabled={saving || undefined}
              aria-label={t('capture.type', { name: type.name })} onClick={() => { if (!saving) setMenu((m) => !m); }}>
              <span className="share-type-icon" style={type.color ? { color: `var(--type-${type.color})` } : undefined}><Icon name={typeIconName(type.key, type.icon)} size={16} /></span>
              <span data-user-content>{type.name}</span>
              <Icon name="chevron-down" size={12} />
            </button>
            {menu && (
              <div role="menu" aria-label={t('capture.typeMenu')} className="share-menu" onKeyDown={menuKeys}
                ref={(el) => { if (el && !el.contains(document.activeElement)) el.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true }); }}>
                {types.map((x) => (
                  <button key={x.key} type="button" role="menuitemradio" aria-checked={x.key === type.key} aria-label={x.name} tabIndex={-1} onClick={() => pick(x.key)}>
                    <Icon name={typeIconName(x.key, x.icon)} size={16} />
                    <span data-user-content>{x.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="share-vault">
            <span className="share-vault-dot" aria-hidden="true" />
            <span data-user-content>{vault}</span>
          </span>
        </div>
        <input type="text" className="share-title" aria-label={t('share.title')} placeholder={t('share.title')} autoComplete="off"
          value={values.title} readOnly={saving} onChange={(e) => onChange({ title: e.target.value })} />
        <textarea ref={textRef} className="share-text" rows={2} aria-label={t('share.text')} placeholder={t('share.text')} data-user-content=""
          value={values.text} readOnly={saving} onChange={(e) => onChange({ text: e.target.value })} />
        {refused.length > 0 && (
          <div className="share-refused">
            <Icon name="warning" size={16} />
            <p>
              {refused.map((f) => <span key={f.index}>{refusalLine(f)} </span>)}
              <span>{t('share.restCanBeSaved')}</span>
            </p>
          </div>
        )}
        {pictures.length > 0 && (
          <>
            <ul className="share-pictures">
              {pictures.map((f) => (
                <li key={f.index}>
                  <img src={mediaUrl(`.share/${shareId}/${f.index}`)} alt={f.name} draggable={false} />
                  {removeButton(f)}
                </li>
              ))}
            </ul>
            <p className="share-count">{t('share.pictures', { count: pictures.length, size: sizeText(pictures.reduce((n, f) => n + f.size, 0)) })}</p>
          </>
        )}
        {rows.length > 0 && (
          <ul className="share-rows">
            {rows.map((f) => (
              <li key={f.index}>
                <span className="share-row-icon"><Icon name={f.mediaType === 'application/pdf' ? 'pdf' : 'image'} size={20} /></span>
                <span className="share-row-text">
                  <span className="share-row-name" data-user-content>{f.name}</span>
                  <span className="share-row-meta">{f.mediaType === 'application/pdf' ? pdfMeta(f.pages, f.size) : sizeText(f.size)}</span>
                </span>
                {removeButton(f)}
              </li>
            ))}
          </ul>
        )}
        <div className="share-tags">
          <TagField chips={values.tags} onChange={(next) => { if (!saving) onChange({ tags: next }); }} tags={tags.map((x) => x.name)} colors={colors}
            clearRef={clearTags} onOpenChange={(open) => { tagsOpen.current = open; }} />
        </div>
      </div>
      <div className="share-foot">
        {failed && !saving && (
          <div role="alert" className="share-failed"><Icon name="warning" size={16} /><span>{t('share.failed')}</span></div>
        )}
        {!saving && <p className="share-footer-line">{type.review === 'off' ? t('share.footerType', { plural: pluralOf(type) }) : t('share.footerInbox')}</p>}
        <p role="status" className="share-status">{saving ? t('share.keepOpen') : ''}</p>
        <div className="share-buttons">
          <button type="button" className="share-secondary" aria-disabled={saving || undefined} onClick={() => { if (!saving) onCancel(); }}>{t('share.cancel')}</button>
          <button type="button" className="share-primary" aria-disabled={saving || !canSave || undefined} onClick={() => { if (!saving && canSave) onSave(); }}>
            {saving && <span className="share-spinner" aria-hidden="true" />}
            {saving ? t('share.saving') : failed ? t('share.tryAgain') : t('share.save')}
          </button>
        </div>
      </div>
    </ShareLayer>
  );
}
