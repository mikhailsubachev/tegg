// A popup menu opened from a button (D-219 vault switcher, D-220 logo menu; ms3-shell §12.5): arrow keys move,
// Enter/Space choose, Esc or a click outside closes it and returns focus to the opener.
import { isPhone } from '../phone/layout';
import { pushLayer } from '../phone/back';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePopupPlacement, type PopupOpener } from './usePopupPlacement';

export type MenuEntry =
  | { kind: 'separator' }
  | { kind: 'note'; key: string; content: React.ReactNode }
  /** Drawn as given, outside the arrow keys' order (the vault menu's `Undo` line, D-3609). */
  | { kind: 'line'; key: string; content: React.ReactNode }
  | { kind: 'item' | 'radio' | 'checkbox'; key: string; content: React.ReactNode; label?: string; checked?: boolean; disabled?: boolean; description?: string; onChoose: () => void; /** The item's registered command (FR-UX-03 AC-8). */ command?: string; /** A control beside the item, in one row with it (a vault's ×, D-3609). */ beside?: React.ReactNode; shortcuts?: string };

export function PopupMenu({ label, anchor, entries, onClose, placement = 'below', restoreFocus = true, disabledFocusable = false, scrollable = false, fit = false, popupId, openerKind = 'menu', at, head, onItemHover, keepOpenOn, onKeyDownExtra, describedBy }: {
  label: string;
  /** The id of a line in the menu that describes it (the note's dates, FR-TYP-08 AC-19). */
  describedBy?: string;
  anchor: HTMLElement | null;
  entries: MenuEntry[];
  /** Called with whether focus should go back to the opener (always, except when a chosen item moves it). */
  onClose: () => void;
  placement?: 'below' | 'above';
  /** False: the caller puts the focus back itself in `onClose` (slice P's `Link` menu: the caret after the chip). */
  restoreFocus?: boolean;
  /** Arrow keys also stop on disabled items (WAI-ARIA; the type page's Columns menu, whose first item is Title). */
  disabledFocusable?: boolean;
  /** Capped at the window's height and scrolling (the type page's Columns menu, which has no limit, D-1240). */
  scrollable?: boolean;
  /** Slice Q2.1 (v1-views §20; D-1848, D-1861): placed inside the window by `placePopup`, in a body portal. */
  fit?: boolean;
  /** §19.1 `data-popup` id. */
  popupId?: string;
  /** §20's opener kind: `context` opens from `at` (the pointer), `submenu` beside its item. */
  openerKind?: 'menu' | 'context' | 'submenu';
  at?: { x: number; y: number } | null;
  /** Rows before the items (a scope line, §19.1). */
  head?: React.ReactNode;
  /** An item under the pointer (a submenu opener). */
  onItemHover?: (key: string, el: HTMLElement) => void;
  /** A mousedown inside these elements doesn't close the menu (its open submenu). */
  keepOpenOn?: () => (HTMLElement | null)[];
  /** Keys the menu doesn't handle itself (→ opens a submenu). Return true when handled. */
  onKeyDownExtra?: (e: React.KeyboardEvent, focused: HTMLElement | null) => boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  // Slice AND-2 (android-phone §8.5, RA12): on the phone, system Back closes an open menu first.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => (isPhone() ? pushLayer(() => closeRef.current()) : undefined), []);
  const [pos, setPos] = useState<{ left: number; bottom: number }>({ left: 0, bottom: 0 });

  const opener: PopupOpener = openerKind === 'context' && at ? at : anchor;
  // Every menu below its button stays in the window (issue 225); `fit` also puts it in a body portal.
  const placed = fit || placement === 'below';
  const fitStyle = usePopupPlacement(placed ? ref : { current: null }, placed ? opener : null, openerKind);
  useLayoutEffect(() => {
    if (!anchor || placed) return;
    const r = anchor.getBoundingClientRect();
    setPos({ left: r.left, bottom: window.innerHeight - r.top + 4 });
  }, [anchor, placed]);

  const items = () => [...(ref.current?.querySelectorAll<HTMLElement>(disabledFocusable ? '[role="menuitem"], [role="menuitemradio"], [role="menuitemcheckbox"]'
    : '[role="menuitem"]:not([aria-disabled="true"]), [role="menuitemradio"]:not([aria-disabled="true"]), [role="menuitemcheckbox"]:not([aria-disabled="true"])') ?? [])];

  useEffect(() => {
    // A radio menu opens on its checked item (the Search page's Type filter, FR-SRC-03 AC-17).
    const list = items();
    (list.find((e) => e.getAttribute('aria-checked') === 'true' && e.getAttribute('role') === 'menuitemradio') ?? list[0])?.focus();
    const outside = (e: MouseEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor?.contains(t)) return;
      if (keepOpenOn?.().some((x) => x?.contains(t))) return;
      onClose();
      // After the click's own focus change.
      if (restoreFocus) setTimeout(() => anchor?.focus(), 0);
    };
    document.addEventListener('mousedown', outside, true);
    return () => document.removeEventListener('mousedown', outside, true);
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof Node && !ref.current?.contains(e.target)) return;
    if (onKeyDownExtra?.(e, document.activeElement as HTMLElement | null)) return;
    const list = items();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const n = list.length;
      if (!n) return;
      list[e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n].focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      list[e.key === 'Home' ? 0 : list.length - 1]?.focus();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      if (restoreFocus) anchor?.focus();
    } else if (e.key === 'Tab') {
      e.preventDefault();
    }
  };

  const menu = (
    // A scrollable menu taller than the window scrolls; focusing an item keeps it in view.
    <div ref={ref} className="popup-menu" role="menu" aria-label={label} aria-describedby={describedBy} onKeyDown={onKeyDown} data-popup={popupId}
      style={placed ? fitStyle : { left: pos.left, bottom: pos.bottom, ...(scrollable ? { maxHeight: `calc(100vh - ${pos.bottom + 8}px)`, overflowY: 'auto' as const } : {}) }}>
      {head}
      {entries.map((m, i) => {
        if (m.kind === 'separator') return <div key={`sep${i}`} role="separator" className="menu-sep" />;
        if (m.kind === 'note') return <div key={m.key} className="menu-note" onMouseDown={(e) => e.preventDefault() /* the focus stays on its item */}>{m.content}</div>;
        if (m.kind === 'line') return <Fragment key={m.key}>{m.content}</Fragment>;
        const choose = () => { if (!m.disabled) m.onChoose(); };
        const item = (
          <div
            key={m.key}
            data-key={m.key}
            aria-keyshortcuts={m.shortcuts}
            role={m.kind === 'radio' ? 'menuitemradio' : m.kind === 'checkbox' ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={m.kind === 'radio' || m.kind === 'checkbox' ? !!m.checked : undefined}
            aria-disabled={m.disabled || undefined}
            aria-description={m.description}
            aria-label={m.label}
            data-command={m.command}
            tabIndex={-1}
            className={`menu-item${m.checked ? ' checked' : ''}`}
            onClick={choose}
            onMouseEnter={onItemHover ? (e) => onItemHover(m.key, e.currentTarget) : undefined}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } }}
          >
            {m.content}
          </div>
        );
        return m.beside ? <div key={m.key} role="none" className="menu-row">{item}{m.beside}</div> : item;
      })}
    </div>
  );
  return fit ? createPortal(menu, document.body) : menu;
}
