// Slice AND-2 (docs/contracts/android-phone.md §8.4): the bottom sheet. A modal dialog over a scrim; the scrim, Close,
// Esc and system Back close it; the focus returns to the control that opened it.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { t } from '../i18n/catalog';
import { Icon } from '../shell/Icon';
import { pushLayer } from './back';

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(typeof document !== 'undefined' ? document.activeElement : null);
  const close = useRef(onClose);
  close.current = onClose;
  // A layout effect: the rest of the app is inert from the sheet's first paint until it unmounts, so the focus can go back
  // to the opener in the same task as the close (AND-5a FR-GRP-02 AC-42).
  useLayoutEffect(() => {
    const done = () => {
      close.current();
      const o = opener.current as HTMLElement | null;
      if (o?.isConnected) o.focus();
    };
    const pop = pushLayer(done);
    // Modal: the rest of the app is inert while the sheet is open.
    const layer = box.current?.parentElement;
    const root = layer?.parentElement;
    const others = root ? [...root.children].filter((c) => c !== layer) : [];
    for (const o of others) o.setAttribute('inert', '');
    box.current?.querySelector<HTMLElement>('button')?.focus();
    return () => {
      pop();
      for (const o of others) o.removeAttribute('inert');
    };
  }, []);
  const closeNow = () => {
    flushSync(() => onClose());
    const o = opener.current as HTMLElement | null;
    if (o?.isConnected) o.focus();
    else setTimeout(() => { if (o?.isConnected) o.focus(); }, 0);
  };
  return createPortal(
    <div className="phone-sheet-layer">
      <div className="phone-scrim" onClick={closeNow} />
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className="phone-sheet"
        onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeNow(); } }}>
        <div className="phone-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="icon-button" aria-label={t('phone.close')} data-command="phone.sheet.close" onClick={closeNow}>
            <Icon name="x" />
          </button>
        </div>
        <div className="phone-sheet-body">{children}</div>
      </div>
    </div>,
    document.querySelector('.app') ?? document.body,
  );
}
