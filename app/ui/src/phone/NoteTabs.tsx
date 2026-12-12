// Slice AND-6 (docs/contracts/android-note-tabs.md §4; FR-UX-04 AC-15…AC-16, FR-UX-08 AC-43; D-3040…D-3049, D-3059,
// D-3060): the note's tab bar, portalled into the app bar's title slot, and the tab state kept per history entry.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../i18n/catalog';
import { region } from '../i18n/collate';
import { Icon } from '../shell/Icon';
import { fmt } from '../graph/viewState';
import { badgeText, NOTE_TABS, selectedNameFits, type LinksTab, type NoteTab } from './noteTabs';
import { useHeadingSlot } from './PageHeading';
import type { OpenMention } from '../links/BacklinksPanel';
import type { RelatedPanelProps } from '../related/RelatedPanel';
import type { GraphViewStateDto } from '../graph/types';
import type { PhoneGraphNav } from './PhoneGraphPage';

/** §4.2: in memory only, per history entry. */
export type NoteTabState = { tab: NoteTab; links: LinksTab; scroll: Partial<Record<NoteTab, number>>; trail: NoteTab[]; jumps?: { at: number; scroll: number }[] };
export const freshTabState = (): NoteTabState => ({ tab: 'note', links: 'backlinks', scroll: {}, trail: [] });

/** §10: each tab's catalog name. */
export const TAB_NAME_KEY: Record<NoteTab, string> = {
  note: 'phone.tab.note', properties: 'phone.properties', outline: 'phone.tab.outline', links: 'phone.tab.links', graph: 'phone.graph',
};
const TAB_ICON: Record<NoteTab, string> = { note: 'file-text', properties: 'sliders', outline: 'slash-bullet-list', links: 'link', graph: 'graph' };

/** §4.3: what `__TEGG_TEST__.noteTab()` and `noteTabFit()` read (App installs them on Android); the shown note's tab
 *  commands (§8.1), run by `actions.phone(id)`. */
export const noteTabHooks: {
  state: (() => { tab: NoteTab; links: LinksTab }) | null;
  fit: (() => { available: number; nameWidth: number; nameShown: boolean }) | null;
  command: ((id: string) => boolean) | null;
  /** android-menu §5: shows the tab before this one; false when there is none. */
  back: (() => boolean) | null;
} = { state: null, fit: null, command: null, back: null };

/** What the note page needs from App for its tabs (phone only). */
export type PhoneTabsHost = {
  /** Back: the state the history entry had when it was left. */
  initial?: NoteTabState;
  /** The state, kept on the history entry. */
  onState: (s: NoteTabState) => void;
  /** Changes on every vault change (the desktop panels' refresh rule). */
  refresh: number;
  onBacklinkOpen: OpenMention;
  related: (path: string) => RelatedPanelProps | null;
  graph: { view: GraphViewStateDto | undefined; onView: (next: GraphViewStateDto) => void; nav: PhoneGraphNav; fullScreen: (path: string) => void };
};

const locale = () => region() ?? (typeof navigator !== 'undefined' ? navigator.language : 'en');

/** The tab bar (§4.1). `onSelect` selects a tab; the focus follows the selection. */
export function NoteTabsBar({ tab, onSelect, backlinks }: { tab: NoteTab; onSelect: (k: NoteTab, focus: 'tab' | 'page') => void; backlinks: number }) {
  const slot = useHeadingSlot();
  const list = useRef<HTMLDivElement | null>(null);
  const measure = useRef<HTMLSpanElement | null>(null);
  const pointer = useRef('');
  const [fit, setFit] = useState<{ available: number; nameWidth: number; nameShown: boolean }>({ available: 0, nameWidth: 0, nameShown: false });
  const name = t(TAB_NAME_KEY[tab]);
  // D-3049: the selected tab's name only when the four other tabs, its icon, the name and NAME_PAD fit.
  useLayoutEffect(() => {
    const el = list.current;
    const host = el?.parentElement;
    if (!el || !host) return undefined;
    const run = () => {
      // §3.3: between Back's right edge (the row's content edge without Back) and More actions' left edge.
      const row = host.parentElement;
      const prev = row?.querySelector<HTMLElement>(':scope > .phone-back') ?? null;
      const next = row?.querySelector<HTMLElement>(':scope > .phone-more') ?? null;
      const rr = row?.getBoundingClientRect();
      const cs = row ? getComputedStyle(row) : null;
      const left = prev ? prev.getBoundingClientRect().right : (rr?.left ?? 0) + parseFloat(cs?.paddingLeft ?? '0');
      const right = next ? next.getBoundingClientRect().left : (rr?.right ?? 0) - parseFloat(cs?.paddingRight ?? '0');
      const available = Math.floor(right - left);
      const nameWidth = Math.ceil(measure.current?.getBoundingClientRect().width ?? 0);
      const nameShown = selectedNameFits(available, nameWidth);
      setFit((f) => (f.available === available && f.nameWidth === nameWidth && f.nameShown === nameShown ? f : { available, nameWidth, nameShown }));
    };
    run();
    const ro = new ResizeObserver(run);
    ro.observe(host);
    if (host.parentElement) ro.observe(host.parentElement);
    return () => ro.disconnect();
  }, [slot, name]);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    const f = () => ({ ...fitRef.current });
    noteTabHooks.fit = f;
    return () => { if (noteTabHooks.fit === f) noteTabHooks.fit = null; };
  }, []);
  const badge = badgeText(backlinks, locale());
  const onKey = (e: React.KeyboardEvent) => {
    const i = NOTE_TABS.indexOf(tab);
    const to = e.key === 'ArrowRight' ? NOTE_TABS[(i + 1) % NOTE_TABS.length] : e.key === 'ArrowLeft' ? NOTE_TABS[(i + NOTE_TABS.length - 1) % NOTE_TABS.length]
      : e.key === 'Home' ? NOTE_TABS[0] : e.key === 'End' ? NOTE_TABS[NOTE_TABS.length - 1] : null;
    if (!to) return;
    e.preventDefault();
    onSelect(to, 'tab');
  };
  const bar = (
    <div ref={list} role="tablist" aria-label={t('phone.tabs')} className="phone-note-tabs" data-note-tabs="" onKeyDown={onKey}>
      {NOTE_TABS.map((k) => {
        const selected = k === tab;
        const links = k === 'links';
        return (
          <button key={k} type="button" role="tab" id={`note-tab-${k}`} aria-controls={`note-panel-${k}`} aria-selected={selected}
            data-note-tab={k} data-command={`phone.tab.${k}`} aria-label={t(TAB_NAME_KEY[k])} tabIndex={selected ? 0 : -1}
            className={`phone-note-tab${selected ? ' selected' : ''}`} data-selected={selected ? '' : undefined}
            aria-description={links && backlinks > 0 ? t('backlinks.count', { count: backlinks }, fmt) : undefined}
            data-badge={links ? backlinks : undefined}
            // A touch tap focuses the tab; an activation (TalkBack's bare click) the shown page's h1 (FR-UX-08 AC-43).
            onPointerDown={(e) => { pointer.current = e.pointerType; }}
            onClick={() => { const touch = pointer.current === 'touch'; pointer.current = ''; onSelect(k, touch ? 'tab' : 'page'); }}>
            <span className="phone-note-tab-icon">
              <Icon name={TAB_ICON[k]} size={22} />
              {links && badge !== null && <span className="phone-tab-badge" aria-hidden="true">{badge}</span>}
            </span>
            {selected && fit.nameShown && <span className="phone-note-tab-name" aria-hidden="true">{t(TAB_NAME_KEY[k])}</span>}
          </button>
        );
      })}
      <span ref={measure} className="phone-note-tab-name phone-note-tab-measure" aria-hidden="true">{name}</span>
    </div>
  );
  return slot ? createPortal(bar, slot) : null;
}
