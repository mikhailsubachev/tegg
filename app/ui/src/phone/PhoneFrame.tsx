// Slice AND-2 (docs/contracts/android-phone.md §8.1, §8.2, §8.6; RA8, FR-UX-04 AC-2…AC-4, FR-UX-07 AC-18): the phone
// frame, rendered instead of the title bar, sidebar, context panel and palette: the app bar (Back, the page's heading,
// More actions), the indexing line, `main` (the only vertical scroller), the bottom bar and the notice.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../i18n/catalog';
import type { ProgressDto } from '../ipc/types';
import { Icon } from '../shell/Icon';
import { JobStatus } from '../jobs/status';
import { NotUpdatedEntry } from '../jobs/notUpdated';
import { setHistoryBack, systemBack } from './back';
import { nativeState, onNative, setBackHandler, type NativeState } from './native';
import { setHeadingSlot, setStatusSlot } from './PageHeading';
import { noteTabHooks } from './NoteTabs.tsx';
import { watchContent } from './contentCommands';
import { contextmenuAllowed } from './press';

/** §8.1: the insets as CSS variables on `<html>`, `data-keyboard` while the keyboard is shown. */
function applyNative(s: NativeState) {
  const r = document.documentElement;
  r.style.setProperty('--inset-top', `${s.insets.top}px`);
  r.style.setProperty('--inset-bottom', `${s.insets.bottom}px`);
  r.style.setProperty('--inset-left', `${s.insets.left}px`);
  r.style.setProperty('--inset-right', `${s.insets.right}px`);
  if (s.keyboard) r.setAttribute('data-keyboard', 'shown');
  else r.removeAttribute('data-keyboard');
}

/** The native state, kept current; the frame and the start screens use it. */
export function useNative(): NativeState {
  const [s, setS] = useState<NativeState>(() => ({ ...nativeState() }));
  useEffect(() => {
    applyNative(nativeState());
    return onNative((n) => { applyNative(n); setS({ ...n, insets: { ...n.insets } }); });
  }, []);
  return s;
}

/** The start screens (AND-1's access, opening and chooser screens; contract §8.2, §8.6, D-2468): the insets as CSS
 *  variables, and the focused field kept in view after each viewport resize (the keyboard). They render before any
 *  `PhoneFrame`. */
export function PhoneStartInsets(): null {
  useNative();
  useEffect(() => {
    const f = () => {
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) el.scrollIntoView({ block: 'nearest' });
    };
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  }, []);
  return null;
}

// Slice AND-6 (android-note-tabs §6, D-3041): the bar's items are Menu, Search, New and Today; no Graph item.
export type BarTab = 'menu' | 'search' | 'today' | null;

export function PhoneFrame(props: {
  /** `Back` in the app bar (not on `search`, D-3128). */
  canBack: boolean;
  /** The history has an earlier entry. */
  canGoBack: boolean;
  onBack: () => void;
  /** `More actions` in the app bar (note routes and daily routes with a file, CP-10 → D-2438). */
  more: boolean;
  onMore: (anchor: HTMLElement) => void;
  moreOpen: boolean;
  progress: ProgressDto | null;
  /** The Menu page's app bar: the vault switcher (android-menu §3). */
  barContent?: ReactNode;
  onMenu: () => void;
  onSearch: () => void;
  onToday: () => void;
  /** D-3605 (android-edit §10.3): `New` opens an unsaved note of the default type. */
  onNew: () => void;
  current: BarTab;
  /** A full-screen map hides the bottom bar too (§8.2). */
  fullScreen: boolean;
  notice: string | null;
  mainName: string | undefined;
  mainClass: string;
  children: ReactNode;
  overlays?: ReactNode;
  /** Slice AND-4 (android-sync §12.5): the sync status line, below the indexing line. */
  syncLine?: ReactNode;
}) {
  const native = useNative();
  const slot = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    setHeadingSlot(slot.current);
    setStatusSlot(status.current);
    return () => { setHeadingSlot(null); setStatusSlot(null); };
  }, []);
  const back = useRef(props);
  back.current = props;
  useEffect(() => {
    // android-menu §4: the note's content first, then the history; on the Menu page Back does nothing and the app stays
    // in front (D-3154).
    setHistoryBack(() => { if (!noteTabHooks.back?.() && back.current.canGoBack) back.current.onBack(); return true; });
    setBackHandler(systemBack);
    // Without the frame (no vault open) Back leaves the app.
    return () => setHistoryBack(null);
  }, []);
  // §8.5: a long press does nothing: no WebView context menu anywhere on the phone.
  // The click that ends a long press is dropped too, so a long press on a row or card doesn't open it.
  useEffect(() => {
    let downAt = 0;
    let held = false;
    let swallowUntil = 0;
    // Slice AND-3 (android-edit §4.3): the body's text, a draft's Title and fields keep the system's selection menu.
    const menu = (e: Event) => { if (contextmenuAllowed(e.target as Element | null)) return; e.preventDefault(); held = true; };
    // A new press starts over: only the click that ends a long press is dropped.
    const down = (e: PointerEvent) => { downAt = performance.now(); held = false; swallowUntil = 0; void e; };
    const up = (e: PointerEvent) => { if (held || (e.pointerType === 'touch' && performance.now() - downAt >= 500)) swallowUntil = performance.now() + 700; held = false; };
    const click = (e: MouseEvent) => {
      if (performance.now() >= swallowUntil) return;
      swallowUntil = 0;
      e.preventDefault();
      e.stopPropagation();
    };
    // Slice AND-3: the mouse events a long touch ends with don't reach the editor either (it opens a chip on mouseup).
    const compat = (e: MouseEvent) => { if (performance.now() < swallowUntil) { e.preventDefault(); e.stopPropagation(); } };
    document.addEventListener('mousedown', compat, true);
    document.addEventListener('mouseup', compat, true);
    document.addEventListener('contextmenu', menu, true);
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('pointerup', up, true);
    document.addEventListener('click', click, true);
    return () => {
      document.removeEventListener('mousedown', compat, true);
      document.removeEventListener('mouseup', compat, true);
      document.removeEventListener('contextmenu', menu, true);
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', up, true);
      document.removeEventListener('click', click, true);
    };
  }, []);
  // §8.6: after each viewport resize the focused field stays in view; FR-UX-04 AC-7 (D-2417): a rotation keeps the first
  // visible block at the top.
  useEffect(() => {
    // Slice AND-6 (android-note-tabs §5): a note with tabs scrolls inside the shown tab's panel, not `main` (hidden
    // panels keep their layout, `visibility: hidden`, so the `hidden` attribute tells them apart).
    const m = () => document.querySelector<HTMLElement>('main.phone-main section[data-note-panel][role="tabpanel"]:not([hidden])')
      ?? document.querySelector<HTMLElement>('main.phone-main');
    let anchor: { el: Element; offset: number; col: Element | null } | null = null;
    const remember = () => {
      const main = m();
      if (!main) return;
      const top = main.getBoundingClientRect().top;
      const SEL = 'article > *, .page-column > *, li, tr, p, h1, h2, h3, h4, h5, h6';
      const blocks = main.querySelectorAll(SEL);
      anchor = null;
      for (const el of blocks) {
        const r = el.getBoundingClientRect();
        if (r.height <= 0 || r.bottom <= top + 1) continue;
        // The innermost visible block (its own candidates come next in document order): a wrapper holding the whole
        // page would keep only the scroll position (D-2467).
        if (el.querySelector(SEL)) continue;
        anchor = { el, offset: r.top - top, col: main.firstElementChild };
        break;
      }
    };
    // Only a rotation moves the place: a new viewport size, and the insets the plugin sends after it (the app bar's top,
    // the side padding). The scrolls a reflow fires meanwhile aren't the reader's and don't move the anchor; route
    // changes never restore it (D-2467).
    const sizeNow = () => `${innerWidth}x${innerHeight}`;
    let size = sizeNow();
    let pending = false;
    // At most one block walk per frame (QA review of AND-2: scroll events come in bursts, from every scroller).
    let queued = 0;
    const onScroll = () => {
      if (pending || sizeNow() !== size || queued) return;
      queued = requestAnimationFrame(() => { queued = 0; if (!pending && sizeNow() === size) remember(); });
    };
    document.addEventListener('scroll', onScroll, true);
    remember();
    const f = () => {
      size = sizeNow();
      pending = false;
      const el = document.activeElement as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA)$/.test(el.tagName)) { el.scrollIntoView({ block: 'nearest' }); return; }
      // Slice AND-3 (android-edit §9.3, FR-UX-04 AC-8, AC-9): while the caret is in the editor, the editor keeps it in
      // view after the resize and the insets (`keepCaretInView`). Restoring the reading place here, two frames after the
      // insets, ran after that and could put the caret under the bottom bar, where the next tap on its line found `Menu`.
      if (el?.isContentEditable) { remember(); return; }
      const main = m();
      const a = anchor;
      if (main && a && a.el.isConnected && a.col === main.firstElementChild) {
        const top = main.getBoundingClientRect().top;
        main.scrollTop += a.el.getBoundingClientRect().top - top - a.offset;
      } else {
        // Nothing to restore (the insets arrived after the page opened, and the reader's scrolls meanwhile were
        // ignored): the place is where the page is now, so the next rotation keeps it (FR-UX-04 AC-7).
        remember();
      }
    };
    let insets = JSON.stringify(nativeState().insets);
    const offInsets = onNative((n) => {
      const next = JSON.stringify(n.insets);
      if (next === insets) return;
      insets = next;
      pending = true;
      requestAnimationFrame(() => requestAnimationFrame(f));
    });
    window.addEventListener('resize', f);
    return () => { window.removeEventListener('resize', f); document.removeEventListener('scroll', onScroll, true); offInsets(); cancelAnimationFrame(queued); };
  }, []);
  // D-2474: the numbered commands of the controls inside the shown page's content.
  useEffect(() => watchContent(() => document.querySelector<HTMLElement>('main.phone-main')), []);
  const [indexing, setIndexing] = useState(false);
  const running = props.progress?.state === 'running';
  useEffect(() => {
    if (running) { setIndexing(true); return; }
    const h = setTimeout(() => setIndexing(false), 300);
    return () => clearTimeout(h);
  }, [running]);
  const showBar = !native.keyboard && !props.fullScreen;
  const tab = (name: 'Menu' | 'Search' | 'New' | 'Today', key: string, icon: string, cmd: string, extra: Record<string, unknown>, onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void) => (
    <button type="button" className="phone-tab" data-command={cmd} onClick={onClick} aria-label={t(key)} {...extra}>
      <span className="phone-tab-pill"><Icon name={icon} size={22} /></span>
      <span className="phone-tab-label" aria-hidden="true">{t(key)}</span>
    </button>
  );
  return (
    <>
      <header role="banner" className="phone-appbar" inert={props.fullScreen || undefined}>
        <div className="phone-appbar-row">
          {props.canBack && (
            <button type="button" className="icon-button phone-back" aria-label={t('phone.back')} data-command="nav.back" onClick={props.onBack}>
              <Icon name="back" />
            </button>
          )}
          <div className="phone-title" ref={slot} />
          {props.barContent}
          <div className="phone-status" ref={status} />
          {props.more && (
            <button type="button" className="icon-button phone-more" aria-label={t('phone.more')} aria-haspopup="menu" aria-expanded={props.moreOpen}
              data-command="phone.more" onClick={(e) => props.onMore(e.currentTarget)}>
              <Icon name="more-horizontal" />
            </button>
          )}
        </div>
      </header>
      {indexing && props.progress && (
        <div role="status" aria-label={t('progress.label')} className="phone-indexing">
          <progress max={props.progress.total || 1} value={props.progress.done} />
          <span>{t('progress.running', { done: props.progress.done, total: props.progress.total })}</span>
        </div>
      )}
      {props.syncLine}
      <main aria-label={props.mainName} className={`phone-main ${props.mainClass}`} inert={props.fullScreen || undefined}>
        {props.children}
      </main>
      {/* android-sync §27.3 (D-3601): a rename's progress with Undo, and the notes it couldn't update. */}
      <div className="phone-jobs"><JobStatus /><NotUpdatedEntry /></div>
      {showBar && (
        <nav aria-label={t('phone.bottomBar')} className="phone-bottombar">
          {tab('Menu', 'phone.menu', 'menu', 'phone.menu', props.current === 'menu' ? { 'aria-current': 'page' } : {}, () => props.onMenu())}
          {tab('Search', 'phone.search', 'search', 'goto.search', props.current === 'search' ? { 'aria-current': 'page' } : {}, () => props.onSearch())}
          {tab('New', 'phone.new', 'plus', 'object.new', {}, () => props.onNew())}
          {tab('Today', 'phone.today', 'calendar', 'daily.today', props.current === 'today' ? { 'aria-current': 'page' } : {}, () => props.onToday())}
        </nav>
      )}
      {props.notice && <div role="status" aria-live="polite" className="phone-notice">{props.notice}</div>}
      {props.overlays}
    </>
  );
}
