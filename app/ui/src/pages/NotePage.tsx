// The note route. Slice 3B read view (D-117) and, from 3C, the editor: the body is @tegg/editor with autosave
// (FR-EDT-01, FR-EDT-08), the title is editable (D-173), external changes reload a clean note and open the merge
// dialog for a dirty one (FR-SYN-03 AC-12…AC-18), and files the editor can't open safely stay read-only (NFR-REL-03
// AC-6…AC-9, D-117). Opening a note writes nothing (FR-FMT-07 AC-8).
import { noteScroller } from '../phone/scroller';
import { listen } from '@tauri-apps/api/event';
import { MediaObjectView } from '../media/MediaObjectView';
import { useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode, type Ref } from 'react';
import { EmbedStore, setScrollRestoring } from '../embeds/store';
import { Embed } from '../embeds/Embed';
import { restampDraft } from '../daily/stamp';
import { noteReady } from '../readiness';
import { localIso } from '../zone';
import { fixDailyTitle, parse, parseDate, removeAttribute, setAttribute, setValue, transform, type TextOp } from '@tegg/doc';
import { lastJobOf, moveNotes, onMoved, onRewritten, redoLast, renameNote, undoLast, undoMove } from '../jobs/jobs';
import { ChangeTypeDialog, type TypeMovePlanDto } from '../types/ChangeTypeDialog';
import { registerLive } from '../jobs/bridge';
import { typeMatch } from '@tegg/schema';
import type { TeggEditor } from '@tegg/editor';
import { t } from '../i18n/catalog';
import { errorKind, events, ipc } from '../ipc/client';
import { openUrl } from '../links/external';
import { syncEvents } from '../ipc/sync';
import { isAndroid } from '../platform';
import type { LinkTargetDto, TypeDefDto, VersionDto } from '../ipc/types';
import { Saver, type ConflictInfo, type Failure, type SaveState } from '../edit/autosave';
import { Compare } from '../edit/Compare';
import { EditorPane, type EditAction, type EditorPaneApi } from '../edit/EditorPane';
import { linkTargets, noteTitle, ReadView } from '../read/ReadView';
import { clearAlerts } from '../convert/alerts';
import { PageAlerts } from '../convert/PageAlerts';
import { Properties } from '../read/PropertiesStrip';
import { NoteTags, type NoteTagsApi } from '../types/NoteTags';
import type { NoteDates } from '../types/noteDates';
import { freshTabState, NoteTabsBar, noteTabHooks, type NoteTabState, type PhoneTabsHost } from '../phone/NoteTabs.tsx';
import { backTab, graphTabCommand, noteTabsFor, type LinksTab as LinksSub, type NoteTab } from '../phone/noteTabs';
import { PropertiesTab } from '../phone/PropertiesTab';
import { commitFocusedProperty } from '../phone/back';

/** The phone's Properties tab turns read-only under the merge banner and the deleted alert: the field being typed in
 *  commits first (QA review of AND-6). The desktop's panel stays as it was. */
const commitPhoneProperty = () => { if (isPhone()) commitFocusedProperty(); };
import { OutlineTab } from '../phone/OutlineTab';
import { LinksTab } from '../phone/LinksTab';
import { GraphTab } from '../phone/GraphTab';
import { colorName } from '../types/util';
import { typeIconName } from '../shell/Icon';
import type { BacklinksPanelDto } from '../ipc/types';
import { SourceView, WarningBanner } from '../read/SourceView';
import { frontmatterWarning } from '../read/warning';
import { Icon } from '../shell/Icon';
import { WidthSwitch, pageWidthOf, type PageWidth } from '../edit/WidthSwitch';
import { AttributePanel, type Commit, type PanelApi } from '../types/AttributePanel';
import { TypeChip, type TypeChipApi } from '../types/ChangeTypeMenu';
import { ReviewCheck } from '../shell/ReviewCheck';
import { pageFallback, typeOfValue } from '../types/util';
import { reviewable } from '../review';
import { DailyHeader, type DailyInfo } from '../daily/DailyHeader';
import { ContextSections } from '../daily/ContextSections';
import { headingForFragment, outlineHeadings, outlineTree, type OutlineHeading, type OutlineNode } from '@tegg/doc';
import type { Caret } from '../shell/history';
import { jumpTop, REFRESH_MS } from '../outline/model';
import { startFlash } from '../outline/jump';
import { getCurrent, getOutline, isHeld, publishOutline, useCurrent, type OutlineSource } from '../outline/store';
import { rendered, syncTracker, trackCurrent, viewportTop } from '../outline/tracker';
import { PageHeading } from '../phone/PageHeading';
import { isPhone } from '../phone/layout';
import { useStatusSlot } from '../phone/PageHeading';
import { useSyncState } from '../phone/syncStore';
import { dropRecovery, keepForRecovery, recoveryVault as vaultRoot, takeRecovery } from '../phone/recovery';
import { MergeBanner } from '../phone/MergeBanner';
import { hideKeyboard } from '../phone/native';
import { chooseType, closeTypeChooser } from '../phone/chooser';
import { createPortal, flushSync } from 'react-dom';
import { formatStateOf } from '../phone/format';

/** `review`: the raw value, `hasFrontmatter` for D-591's review toggle and commands. */
export type NoteMeta = { title: string; type: string; review?: unknown; hasFrontmatter?: boolean };
/** D-520 (ms5-tasks §12.2): an unsaved new object. */
export type DraftInfo = { text: string; stamp: string; onCreate: (text: string) => Promise<{ path: string; version: VersionDto }> };

/** Title and type from the frontmatter (untyped files are Pages, D-103), else the file name. */
export function noteMeta(path: string, text: string): NoteMeta {
  const doc = parse(text.replace(/^﻿/, ''));
  const type = doc.frontmatter?.data?.type;
  return { title: noteTitle(doc, path), type: typeMatch(type).key.normalize('NFC'), review: doc.frontmatter?.data?.review, hasFrontmatter: !!doc.frontmatter };
}

const nfc = (s: string) => s.normalize('NFC');

/** Scrolls to `#Heading` or `#^block` inside the note; a missing target leaves the note at the top (D-140). A heading
 *  lands where the outline's jump puts it, 24 px below the pane's top (D-1625); in the editor it is resolved with the
 *  outline's heading list, by position (`headingForFragment`). */
export function scrollToFragment(root: HTMLElement | null, fragment: string, ed?: TeggEditor | null) {
  if (!root) return;
  const f = nfc(fragment.replace(/^#/, ''));
  // The note body: the read view's article, else the editor (not the title field, which comes first).
  const art = root.querySelector('article.read-view') ?? root.querySelector('.editor-host [contenteditable]');
  if (!art) return;
  // The read view gives a block its `^id` as the element id; the editor keeps the id in the block's text (D-1197).
  const block = () => art.querySelector(`[id="${CSS.escape(f)}"]`)
    ?? [...art.querySelectorAll<HTMLElement>(':scope > *, li')].find((b) => nfc(b.textContent ?? '').trimEnd().toLowerCase().endsWith(` ${f.toLowerCase()}`));
  if (f.startsWith('^')) {
    const b = block();
    const main = noteScroller(root);
    // The read view (a test fallback, D-215) keeps its own landing. In the editor the block lands at the viewport's top,
    // below the sticky note toolbar (D-1673), as far as the pane scrolls; `scrollIntoView` put it behind the toolbar.
    if (!b || !main || !ed || root.querySelector('article.read-view')) { b?.scrollIntoView({ block: 'start' }); return; }
    // Placed again on the next two frames, as the heading jump does: the toolbar can still be mounting and move it.
    const place = () => {
      if (!b.isConnected) return;
      const top = b.getBoundingClientRect().top - viewportTop(main);
      main.scrollTop = Math.max(0, Math.min(main.scrollTop + top, main.scrollHeight - main.clientHeight));
    };
    place();
    requestAnimationFrame(() => { place(); requestAnimationFrame(place); });
    return;
  }
  const byText = () => [...art.querySelectorAll<HTMLElement>('[data-heading], h1, h2, h3, h4, h5, h6')].find((h) => nfc(h.dataset.heading ?? h.textContent ?? '').trim().toLowerCase() === f.toLowerCase()) ?? null;
  // The read view (a test fallback, D-215) keeps its own landing at the top (read-view FR-EDT-02 AC-7).
  if (!ed || root.querySelector('article.read-view')) { byText()?.scrollIntoView({ block: 'start' }); return; }
  const o = ed.outline();
  const i = headingForFragment(o.headings, f);
  const el = (i !== null ? rendered(ed.view.nodeDOM(o.pos[i]) as HTMLElement | null) : null) ?? byText();
  const main = noteScroller(root);
  if (!el || !main) return;
  const top = el.getBoundingClientRect().top - viewportTop(main);
  main.scrollTop = jumpTop(top, main.scrollTop, main.scrollHeight - main.clientHeight);
}

/** What the page shows: the editor, or a read-only view with the reason (R9 "Read-only"). */
type Mode = 'edit' | 'invalidFrontmatter' | 'utf8' | 'editorFailed' | 'readView';
type Loaded = { text: string; version: VersionDto; mode: Mode; links: Map<string, LinkTargetDto>; nfd?: boolean };
export type Merge = { mine: string; theirs: string; theirsVersion: VersionDto; compare: boolean;
  /** Slice AND-3 (§10.6): the title of a recovery copy this merge offers (its text is `mine`). */
  recovered?: string;
  /** Slice AND-4 (android-sync §12.7, FR-SYN-03 AC-47): the conflict copy a sync run made of this note (`theirs`). */
  syncCopy?: { path: string; version: VersionDto } };

export type NotePageApi = {
  flush: () => Promise<void>;
  /** Slice AND-3 (android-edit §11.1, §11.2): the phone went to the background: a typed draft title is committed, the
   *  note saved as shown (a composing word included); edits that can't be written are kept as a recovery copy. */
  flushHidden?: () => Promise<void>;
  /** D-3605 (FR-VLT-05 AC-19): before a sync run: as `flush`, but an unsaved draft whose title is still being typed stays
   *  unsaved (it has no file to sync, and saving it would fix its title and type). */
  flushForSync?: () => Promise<void>;
  /** Slice AND-3 (§7.1): why the note is read-only on the phone (null when editable), and whether by its NFD name. */
  readOnly?: () => { reason: string; nfd: boolean } | null;
  /** Slice NH (FR-TYP-08 AC-19): Created and Modified as the note has them now; null without a file. */
  dates?: () => NoteDates | null;
  edit: (a: EditAction) => void;
  pending: () => boolean;
  /** The merge dialog is open (FR-SYN-03 AC-19). */
  mergeOpen: () => boolean;
  /** `Keep both`, for quitting with the merge dialog open (D-176). */
  keepBoth: () => Promise<void>;
  /** 3D (R13): the `Change type` menu and `Edit properties`. */
  changeType: () => void;
  /** Gives the object this type, as its `Change type…` menu does. */
  toType: (key: string) => void;
  editProperties: () => void;
  /** D-247, D-255: put the focus where an opened note wants it (after navigation; App calls it instead of focusing
   *  the heading): a new note's title, else the start of the first editable body block, else the heading (D-130). */
  placeFocus: () => void;
  /** 4B: the user changed the note (or a save is pending) since it opened (D-326 needs an untouched virtual note). */
  touched: () => boolean;
  /** Slice PW (AP-756): the palette's `Page width: …` commands. */
  setWidth: (w: PageWidth) => void;
  /** 4B (D-330): the review toggle, also from the palette. */
  setReviewed: (reviewed: boolean) => void;
  /** 5A-2 (FR-CNV-01 AC-5): why `Turn into object` can't run now, or null. */
  convertBlocked: () => string | null;
  /** D-3607: the caret is in an editable table (tables.md §2). */
  inTable: () => boolean;
  /** 5B (FR-VLT-05 AC-4): the title as typed (an unwritten draft keeps it when its type changes). */
  title: () => string;
  /** 5B (FR-VLT-05 AC-4): drop an unwritten draft without writing it (its type changes). */
  discardDraft: () => void;
  /** 6A (FR-HIS-01 AC-1, D-196): saves first, then what Move to trash needs; null when the save failed or there is
   *  no file (a virtual Daily Note, an unsaved object). */
  trashTarget: () => Promise<{ path: string; base: VersionDto; title: string } | null>;
  /** The editor's selection (Back restores it), or null outside the editor; `follow` maps it through later edits (D-1610). */
  caret: () => Caret | null;
  /** Slice OL (v1-outline §4): a step between two history entries of this route, in place: the selection (followed
   *  through edits, clamped; the focus in the body) and then the scroll, now and on the next frame. Source view: the
   *  scroll only. */
  restorePlace: (scrollTop: number, caret: Caret | null) => void;
  /** Slice EX-1 (FR-EXP-01 AC-3): saves first; the note's path, or null when it isn't saved (its own message shows). */
  exportSource: () => Promise<string | null>;
  /** 6A (FR-HIS-01 AC-3): why there is nothing to trash, or null. */
  trashBlocked: () => string | null;
  /** 6A (FR-HIS-01 AC-2): re-reads the file after a refused trash. */
  reload: () => void;
};

const headOf = (text: string): string => text.slice(0, parse(text).bodyStart);

/** D-330: a missing or unknown `review` counts as unreviewed. */
const reviewOf = (fm: unknown): boolean => String((fm as Record<string, unknown> | null)?.review ?? '').trim() === 'reviewed';

function stamp(): string {
  const t = localIso(Date.now()); // the app's zone (zone.ts)
  return `${t.slice(0, 10)} ${t.slice(11, 13)}-${t.slice(14, 16)}`;
}

export function NotePage({ phoneTabs, syncMark, apiRef, path, fragment, at, attr, selectEmbedOf, onOpenSource, restoreScroll, restoreCaret, types, heading, onType, onDraftType, onMeta, onOpen, onTag, onRenamed, toggleSource, focusMode, onTogglePanel, onFocus, onRestored, knownId, onId, created, otherOpen = false, onToggleOther, onTypeSaved, onWritten, daily, onDaily, draft, widths, defaultWidth = 'normal', onWidth, onRekeyWidth }: {
  /** Slice AND-6 (android-note-tabs §4, §5): the phone's note tabs (App's part); absent on the desktop. */
  phoneTabs?: PhoneTabsHost;
  apiRef?: Ref<NotePageApi>;
  /** Android (D-3592): `Syncing`, drawn beside `Save state` in the Note tab's title line. */
  syncMark?: ReactNode;
  path: string;
  fragment?: string;
  /** ms4-links §5.4: the caret at the link starting there (a backlinks excerpt, FR-LNK-01 AC-6). */
  at?: { line: number; byte: number };
  /** ms4-links §5.4: the focus on this property's value control. */
  attr?: string;
  /** 5A-1 (D-486, FR-TSK-08 AC-2): select the first block embed of this path, at the top of the pane. */
  selectEmbedOf?: string;
  /** 5A-1 (FR-TSK-08 AC-3): open a note with this note's embed selected. */
  onOpenSource?: (path: string) => void;
  restoreScroll?: number;
  /** Back/Forward: the caret the entry was left with (graph.md FR-GRP-01 AC-11, graph-panel.md AC-34). */
  restoreCaret?: { anchor: number; head: number };
  types: TypeDefDto[];
  heading: React.RefObject<HTMLHeadingElement | null>;
  onType: (key: string) => void;
  /** An unwritten new object becomes one of another type (a new draft that keeps the title). */
  onDraftType?: (key: string) => void;
  onMeta: (m: NoteMeta | null) => void;
  onOpen: (path: string, fragment?: string) => void;
  onTag: (key: string) => void;
  onRenamed: (path: string) => void;
  toggleSource: number;
  focusMode: boolean;
  onTogglePanel: () => void;
  onFocus: () => void;
  onRestored?: () => void;
  knownId?: string;
  onId?: (id: string) => void;
  /** A note just created (⌘N, switcher Create, `New <Type>`): the title is in edit mode (D-247, D-255). */
  created?: boolean;
  /** 3D: Other properties expanded (machine-local UI state, FR-EDT-07 AC-2). */
  otherOpen?: boolean;
  onToggleOther?: () => void;
  /** 3D: a save changed the note's type (sidebar counts follow, FR-TYP-07 AC-5). */
  onTypeSaved?: () => void;
  /** Slice G2 (v1-graph §15.7): the page's own save landed (the panel graph re-asks). */
  onWritten?: () => void;
  /** 4B (ms4-daily §4.1, R17, R19): this page shows a Daily Note (virtual while `daily.virtual` is set). */
  daily?: DailyInfo;
  /** 4B: a note route opened a Daily Note (type daily-note with a valid date). */
  onDaily?: (date: string) => void;
  /** D-520 (ms5-tasks §12.2): an unsaved new object, opened on `text` (stamped `stamp`) and written by `onCreate`. */
  draft?: DraftInfo;
  /** Slice PW (page-width.md, AP-753): the per-note widths of `ui-state.json`, keyed by `id`, else by the NFC path. */
  widths?: Record<string, PageWidth>;
  /** AP-754: the vault default for notes without an entry. */
  defaultWidth?: PageWidth;
  onWidth?: (key: string, width: PageWidth) => void;
  /** AP-753, AP-758: the entry moves from the path (or nothing) to the id the first write assigned. */
  onRekeyWidth?: (from: string | null, to: string, width: PageWidth) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // 4F (ms4-embeds §6): the embeds of this page (tree, nested editors and their save states).
  const embeds = useMemo(() => new EmbedStore(path, true), []);
  embeds.path = path;
  embeds.types = types;
  useSyncExternalStore(embeds.subscribe, embeds.getSnapshot);
  const [, setEmbedTick] = useState(0);
  useEffect(() => embeds.onState(() => setEmbedTick((n) => n + 1)), []);
  const [gone, setGone] = useState(false);
  /** Slice AND-3 (§7.2): the draft's first write landed; on the phone its title is fixed from then on. */
  const [draftDone, setDraftDone] = useState(false);
  const datesNow = useRef<NoteDates | null>(null);
  const tagsApi = useRef<NoteTagsApi | null>(null);
  const statusSlot = useStatusSlot();
  /** Slice AND-3 (§11.2): a recovery copy found when the note loaded, shown once the editor is ready. */
  const recovered = useRef<{ text: string; title: string } | null>(null);
  // Slice PW (AP-753, AP-758): the id of the file on disk (none for an unwritten draft or virtual note), and the choice
  // made on an unwritten draft, kept for the page until its first write keys it.
  const [savedId, setSavedId] = useState<string | null>(null);
  const [draftWidth, setDraftWidth] = useState<PageWidth | null>(null);
  const [source, setSource] = useState<boolean | null>(null);
  const [save, setSave] = useState<{ state: SaveState; failure: Failure }>({ state: 'saved', failure: null });
  const [merge, setMerge] = useState<Merge | null>(null);
  const [deleted, setDeleted] = useState(false);
  // Bug 183: on the phone `Restore file` failed for another reason than a taken name: the desktop's `io` alert, and
  // the exclusive create is tried again every 5 s while the deleted alert stays.
  const [restoreIo, setRestoreIo] = useState(false);
  const restoreRetry = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRestoreRetry = () => { if (restoreRetry.current) clearTimeout(restoreRetry.current); restoreRetry.current = null; setRestoreIo(false); };
  useEffect(() => () => { if (restoreRetry.current) clearTimeout(restoreRetry.current); }, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [title, setTitle] = useState<string>('');
  const titleRef = useRef('');
  titleRef.current = title;
  const [diskText, setDiskText] = useState<string>('');
  const [mapping, setMapping] = useState<{ plan: TypeMovePlanDto; names: Record<string, string>; key: string; toName: string } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  // QA N2: while a type move of this note runs, nothing changes its text (body, title, panel, chip, review, source):
  // that text would carry the old frontmatter to the new path. It ends once the moved note is reloaded.
  const [moving, setMoving] = useState(false);
  const movingDone = useRef<(() => void) | null>(null);
  const mergeOpen = useRef(false);
  useEffect(() => { mergeOpen.current = !!merge; }, [merge]);
  useEffect(() => { if (!moveError) return; const h = setTimeout(() => setMoveError(null), 5000); return () => clearTimeout(h); }, [moveError]);
  const root = useRef<HTMLDivElement | null>(null);
  // D-247, D-255: where the focus went when the note opened (`data-focus-target`, ms3-shell §15.2).
  const [focusTarget, setFocusTarget] = useState<'body' | 'title' | 'heading' | null>(null);
  // Test build only (D-751): the core sends `tegg://test-focus-title` under TEGG_TEST_FOCUS_TITLE once the note is ready,
  // for the L6 tests that type a new title without Appium (FR-LNK-03 AC-17, FR-UX-07 AC-11).
  useEffect(() => {
    const un = listen('tegg://test-focus-title', () => (heading.current as HTMLElement | null)?.focus());
    return () => void un.then((f) => f());
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const wantFocus = useRef(false);
  const editorReady = useRef(false);
  const placeFocus = useRef<() => void>(() => {});
  const createdAtOpen = useRef(!!created);
  const titleId = useId();
  const sync = useSyncState();
  /** The editable title field (a draft's `Title` on the phone, the title on the desktop). */
  const titleEl = useRef<HTMLElement | null>(null);
  /** Slice AND-3 (CP-5): the draft's keyboard is asked for once per page. */
  const imeAsked = useRef(false);
  /** D-3605: the type sheet of this draft's type button is open; its choice counts only while this is set. */
  const choosingType = useRef(false);
  /** Slice AND-3 (§7.2): a draft's title commit moves the caret to the body once the file exists. */
  const titleCommitted = useRef<number | null>(null);
  /** That commit put the caret into the body already: the first write's result must not move it again. */
  const caretMoved = useRef(false);
  const pane = useRef<EditorPaneApi | null>(null);
  const edRef = useRef<TeggEditor | null>(null);
  /** The `__TEGG_TEST__.editor` hook this page installed (§13.6). */
  const edHook = useRef<unknown>(null);
  const saver = useRef<Saver | null>(null);
  const savedTitle = useRef('');
  /** The title when the current title edit started (D-394); null when no edit is open. */
  const titleFrom = useRef<string | null>(null);
  const fresh = useRef(false);
  /** The editor's history depth when the note last moved: deeper means it was edited since. */
  const freshDepth = useRef(0);
  const liveFragment = useRef(fragment);
  liveFragment.current = fragment;
  const liveRestore = useRef(restoreScroll);
  liveRestore.current = restoreScroll;
  const chooseWidthRef = useRef<(w: PageWidth) => void>(() => {});
  const live = useRef({ path, loaded, merge, deleted, daily, draft });
  live.current = { path, loaded, merge, deleted, daily, draft };
  /** D-522: still an unwritten draft (typing its title writes nothing until the commit). */
  const changeTypeRef = useRef<(key: string) => Promise<void>>(async () => {});
  const isDraft = () => !!(live.current.draft && saver.current?.create);
  // 3D: the frontmatter in effect in the editor (saved or committed by the panel, §14.6), for the panel and the chip.
  const [head, setHead] = useState<string>('');

  // ------------------------------------------------------------------ slice AND-6: the note tabs (phone only)
  // §2, §4 (D-3040…D-3044, D-3048, D-3059): a note or a day with a file shows five tabs; the state is per history entry.
  const tabsHasFile = !gone && !daily?.virtual && !(draft && !draftDone);
  const tabsOn = isPhone() && !!phoneTabs && noteTabsFor(daily ? `daily/${daily.date}` : `note/${path}`, tabsHasFile);
  const [noteTabs, setNoteTabs] = useState<NoteTabState>(() => (phoneTabs?.initial ? { ...phoneTabs.initial, scroll: { ...phoneTabs.initial.scroll } } : freshTabState()));
  const noteTabsRef = useRef(noteTabs);
  const tabsOnRef = useRef(tabsOn);
  tabsOnRef.current = tabsOn;
  const phoneTabsRef = useRef(phoneTabs);
  phoneTabsRef.current = phoneTabs;
  const outlineCurrent = useCurrent();
  // §5.4 (D-3058): one backlinks read feeds the badge and the Backlinks sub-tab; again on each vault change.
  const [phoneLinks, setPhoneLinks] = useState<BacklinksPanelDto | null>(null);
  useEffect(() => {
    if (!tabsOn) { setPhoneLinks(null); return undefined; }
    let live = true;
    (daily ? ipc.dailyBacklinks(daily.date) : ipc.backlinks(path)).then((r) => { if (live) setPhoneLinks(r); }, () => {});
    return () => { live = false; };
  }, [tabsOn, path, daily?.date, phoneTabs?.refresh]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveTabs = (next: NoteTabState) => { noteTabsRef.current = next; phoneTabsRef.current?.onState(next); };
  /** §4.2: selecting a tab adds no history entry and writes nothing; leaving Note commits a composition and hides the
   *  keyboard, leaving Properties commits a typed value (D-3062). */
  const selectTab = useRef<(k: NoteTab, focus?: 'tab' | 'page' | null) => void>(() => {});
  selectTab.current = (k, focus = null) => {
    const cur = noteTabsRef.current;
    const inPanel = (name: NoteTab) => {
      const a = document.activeElement as HTMLElement | null;
      return a && root.current?.querySelector(`[data-note-panel="${name}"]`)?.contains(a) ? a : null;
    };
    if (cur.tab === 'note' && k !== 'note') {
      const view = edRef.current?.view;
      (view as unknown as { domObserver?: { flush?: () => void } } | undefined)?.domObserver?.flush?.();
      // §4.2 (FR-SYN-06 AC-69): a composing word is committed as shown and saved once, as leaving the note does.
      if (view?.composing) void saver.current?.flush({ composing: true });
      inPanel('note')?.blur();
      hideKeyboard();
    }
    if (cur.tab === 'properties' && k !== 'properties') inPanel('properties')?.blur();
    // QA review of AND-6 (FR-EDT-11 AC-22): the Outline tab opens on the section of the Note tab's scroll now, not the
    // last frame's (a tap right after a scroll found the previous section).
    if (k === 'outline') syncTracker();
    const next: NoteTabState = { ...cur, tab: k, links: cur.tab === 'links' && k !== 'links' ? 'backlinks' : cur.links, scroll: { ...cur.scroll } };
    if (cur.tab !== k || next.links !== cur.links) flushSync(() => setNoteTabs(next));
    saveTabs(next);
    if (focus === 'tab') document.getElementById(`note-tab-${k}`)?.focus();
    else if (focus === 'page') root.current?.querySelector<HTMLElement>(`[data-note-panel="${k}"] h1`)?.focus({ preventScroll: true });
  };
  /** android-menu §5 (D-3153): Back on another tab shows the note's content, where it was left. */
  const tabBack = (): boolean => {
    const to = backTab(noteTabsRef.current.tab);
    if (!to) return false;
    selectTab.current(to, 'page');
    return true;
  };
  const selectLinks = (sub: LinksSub) => {
    const cur = noteTabsRef.current;
    const next: NoteTabState = { ...cur, tab: 'links', links: sub, scroll: { ...cur.scroll } };
    flushSync(() => setNoteTabs(next));
    saveTabs(next);
  };
  // §4.3, §8.1: the test hook and the tab commands while the tabs are shown.
  useEffect(() => {
    if (!tabsOn) return undefined;
    const state = () => ({ tab: noteTabsRef.current.tab, links: noteTabsRef.current.links });
    const command = (id: string): boolean => {
      const m = /^phone\.tab\.(note|properties|outline|links|graph)$/.exec(id);
      if (m) { selectTab.current(m[1] as NoteTab, 'page'); return true; }
      if (id === 'phone.links.backlinks' || id === 'phone.links.related') { selectLinks(id === 'phone.links.related' ? 'related' : 'backlinks'); return true; }
      if (id === 'phone.graph.fullScreen') { phoneTabsRef.current?.graph.fullScreen(live.current.path); return true; }
      if (/^graph\.(depth[123]|recenter)$/.test(id) && graphTabCommand.run) return graphTabCommand.run(id);
      return false;
    };
    noteTabHooks.state = state;
    noteTabHooks.command = command;
    noteTabHooks.back = tabBack;
    return () => {
      if (noteTabHooks.state === state) noteTabHooks.state = null;
      if (noteTabHooks.command === command) noteTabHooks.command = null;
      if (noteTabHooks.back === tabBack) noteTabHooks.back = null;
    };
  }, [tabsOn]); // eslint-disable-line react-hooks/exhaustive-deps
  // §4.2: each panel's scroll position is kept on the entry; Back puts it back once the panel is tall enough.
  useEffect(() => {
    const box = root.current?.querySelector('.phone-note-panels');
    if (!tabsOn || !box) return undefined;
    const on = (e: Event) => {
      const tg = e.target as HTMLElement | null;
      const sec = tg?.closest?.('section[data-note-panel]');
      const k = sec?.getAttribute('data-note-panel') as NoteTab | null;
      if (!k || !tg) return;
      const cur = noteTabsRef.current;
      saveTabs({ ...cur, scroll: { ...cur.scroll, [k]: tg.scrollTop } });
    };
    box.addEventListener('scroll', on, true);
    const first = phoneTabsRef.current?.initial;
    let n = 0;
    let raf = 0;
    // A panel's content can still grow (or the browser clamp it) for a while after the first paint: the position is put
    // back each frame until it held for a short while, or the user touched the page.
    let held = 0;
    let user = false;
    const touched = () => { user = true; };
    const put = () => {
      if (user) return;
      let ok = true;
      for (const k of ['properties', 'outline', 'links'] as NoteTab[]) {
        const want = first?.scroll[k] ?? 0;
        const sec = root.current?.querySelector<HTMLElement>(`section[data-note-panel="${k}"]`);
        if (!want || !sec || Math.abs(sec.scrollTop - want) <= 1) continue;
        sec.scrollTop = want;
        if (Math.abs(sec.scrollTop - want) > 1) ok = false;
      }
      held = ok ? held + 1 : 0;
      if (held < 10 && n++ < 120) raf = requestAnimationFrame(put);
    };
    box.addEventListener('touchstart', touched, { passive: true });
    box.addEventListener('wheel', touched, { passive: true });
    if (first) put();
    return () => {
      box.removeEventListener('scroll', on, true); cancelAnimationFrame(raf);
      box.removeEventListener('touchstart', touched); box.removeEventListener('wheel', touched);
    };
  }, [tabsOn, !!loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const panelApi = useRef<PanelApi | null>(null);
  const chipApi = useRef<TypeChipApi | null>(null);
  const syncHead = useCallback(() => {
    const ed = edRef.current;
    if (!ed) return;
    const h = ed.editor.state.doc.attrs.frontmatter;
    setHead(typeof h === 'string' ? h : headOf(ed.text()));
  }, []);

  // ------------------------------------------------------------------ load
  const loadedOnce = useRef(false);
  const load = useCallback(async () => {
    try {
      // 4B (ms4-daily §4.1): a virtual Daily Note opens on its draft; nothing is read or written.
      const v = live.current.daily?.virtual ?? live.current.draft;
      const n = v ? { text: v.text, version: null as unknown as VersionDto, utf8: true } : await ipc.noteRead(path);
      const doc = parse(n.text.replace(/^﻿/, ''));
      // D-215: a test-only switch shows the read view (the fallback view of D-117) instead of the editor.
      const readView = !!(window as { __TEGG_TEST__?: { readView?: boolean } }).__TEGG_TEST__?.readView;
      // 6A (FR-HIS-01 AC-6): an object in the trash is shown read-only, never edited.
      // Slice AND-3 (android-edit §7.1, CP-7): on the phone a file stored under an NFD name is read-only (D-2512).
      const nfd = isPhone() && 'nfdName' in n && n.nfdName;
      const mode: Mode = !n.utf8 ? 'utf8' : frontmatterWarning(doc) ? 'invalidFrontmatter' : readView || nfd || path.startsWith('.trash/') ? 'readView' : 'edit';
      // The read-only views resolve their links here; the editor resolves its own chips. Slice AND-3 (android-edit
      // §10.5): on the phone the Properties strip stays outside the editor, so its chips resolve here in every mode.
      let links = new Map<string, LinkTargetDto>();
      if (mode !== 'edit' || isPhone()) {
        const targets = linkTargets(n.text);
        const resolved = targets.length ? await ipc.linkResolve(path, targets).catch(() => [] as LinkTargetDto[]) : [];
        links = new Map(resolved.map((r) => [r.target, r]));
      }
      // Slice AND-3 (§11.2): edits the phone kept when it went to the background come back as the recovered banner.
      if (isPhone() && !v && mode === 'edit') {
        const copy = await takeRecovery(path, parse(n.text).frontmatter?.data?.id);
        if (copy && copy.text !== n.text) recovered.current = { text: copy.text, title: copy.title };
        else if (copy) void dropRecovery(path);
      }
      if (live.current.path !== path) return;
      setLoaded({ text: n.text, version: n.version, mode, links, nfd });
      setDiskText(n.text);
      const meta = noteMeta(path, n.text);
      // D-520: a draft's title starts empty (its planned file name is no title), unless the draft carries the title typed
      // before its type changed (FR-VLT-05 AC-4).
      const carried = live.current.draft ? String(doc.frontmatter?.data?.title ?? '').normalize('NFC') : '';
      const shownTitle = live.current.draft ? carried : meta.title;
      setTitle(shownTitle);
      savedTitle.current = live.current.draft ? '' : shownTitle;
      const id = doc.frontmatter?.data?.id;
      if (typeof id === 'string' && id) onId?.(id);
      if (typeof id === 'string' && id && !live.current.draft && !live.current.daily?.virtual) setSavedId(id);
      const day = meta.type === 'daily-note' ? parseDate(String(doc.frontmatter?.data?.date ?? '').trim().slice(0, 10)) : null;
      onMeta(day ? { ...meta, title: day } : meta); // D-320: a Daily Note's title is its date
      if (day && !live.current.daily) onDaily?.(day);
      if (mode !== 'edit') setSave({ state: 'readOnly', failure: null });
    } catch {
      if (live.current.path !== path) return;
      if (!(await followRename(knownId))) { setGone(true); onMeta(null); }
    }
  }, [path]);

  /** A note gone from its path that still exists under its `id` was renamed (FR-SYN-03 AC-5, AC-18). */
  const followRename = async (id: string | undefined | null): Promise<boolean> => {
    if (typeof id !== 'string' || !id) return false;
    const [r] = await ipc.linkResolve(path, [id]).catch(() => [] as LinkTargetDto[]);
    if (r?.path && r.kind === 'note' && nfc(r.path) !== nfc(path)) {
      onRenamed(r.path);
      return true;
    }
    return false;
  };

  useEffect(() => {
    if (!loadedOnce.current) {
      loadedOnce.current = true;
      void load();
    }
  }, []);

  // A rename keeps this page (and its editor): saving goes on at the new path (FR-SYN-03 AC-18). A note that hadn't
  // loaded yet (found by its id after a rename, FR-NAV-03 AC-5) loads from the new path.
  const firstPath = useRef(path);
  useEffect(() => {
    if (saver.current) saver.current.path = path;
    if (path !== firstPath.current && (!live.current.loaded || live.current.loaded.mode !== 'edit')) void load();
  }, [path]);

  // ------------------------------------------------------------------ the editor and autosave
  const onEditor = useCallback((ed: TeggEditor) => {
    edRef.current = ed;
    // Slice OL (§3.3): every doc change (loads, undo, merges, the draft's typing) schedules the outline's refresh; a
    // composition's end schedules one too.
    ed.onVersion(() => scheduleOutline.current());
    (ed.view.dom as HTMLElement).addEventListener('compositionend', () => scheduleOutline.current());
    const l = live.current.loaded!;
    saver.current?.dispose();
    const fromDraft = !!live.current.draft; // the route may drop the draft before the first write's result arrives
    const s = new Saver(path, ed, l.version, {
      state: (state, failure) => setSave({ state, failure }),
      // QA review of AND-6 (FR-EDT-07 AC-28, NFR-REL-02): the banner and the alert make the Properties tab read-only,
      // removing a field mid-typing; its value is committed to the editor first, so `Your version` holds it.
      conflict: (c: ConflictInfo) => { commitPhoneProperty(); setMerge({ mine: edRef.current?.text() ?? c.mine, theirs: c.theirs, theirsVersion: c.theirsVersion, compare: false }); },
      gone: () => { commitPhoneProperty(); setDeleted(true); },
      written: (text) => {
        const writtenId = parse(text).frontmatter?.data?.id;
        if (typeof writtenId === 'string' && writtenId) setSavedId(writtenId);
        const before = noteMeta(live.current.path, diskTextRef.current || text).type;
        diskTextRef.current = text; // at once: a watcher event can arrive before the next render (FR-SYN-03 AC-21)
        setDiskText(text);
        syncHead();
        if (noteMeta(live.current.path, text).type !== before) onTypeSaved?.();
        onWrittenRef.current?.();
        savedTitle.current = noteMeta(live.current.path, text).title;
        const written = savedTitle.current;
        setTitle((cur) => (cur.trim() === '' ? written : cur)); // D-523: an empty title was written as `Untitled`
        if (fromDraft) onMeta(noteMeta(s.path, text)); // D-520: the page now shows this note (its name, its type)
        if (fromDraft) setDraftDone(true);
        if (choosingType.current) { choosingType.current = false; closeTypeChooser(); } // a retried first write landed: the type is fixed (D-2007)
        // Slice AND-3 (§7.2, §15.2): a draft's title commit on the phone: the caret to the start of the body (unless the
        // commit put it there), and the time from the commit to the created file.
        const committed = titleCommitted.current;
        if (committed !== null && isPhone()) {
          titleCommitted.current = null;
          void ipc.perfTimed('first-write', performance.now() - committed).catch(() => {});
          // Back in `Title` meanwhile: the field goes away now, so the caret goes to the body all the same.
          const inTitle = !!titleEl.current?.contains(document.activeElement);
          if (!caretMoved.current || inTitle) requestAnimationFrame(() => pane.current?.caretToStart());
        }
        if (isPhone()) void dropRecovery(s.path);
        void ipc.perfMark('note-saved').catch(() => {});
      },
    }, () => !!pane.current?.slashOpen());
    saver.current = s;
    const d = live.current.daily;
    if (d) {
      s.transform = fixDailyTitle; // D-334
      if (d.virtual) {
        const stamp = d.virtual.stamp;
        s.create = (text) => live.current.daily!.onCreate(text);
        // ms4-daily §3: the first write carries the write time, not the time the virtual note opened.
        s.transform = (text) => fixDailyTitle(s.create ? restampDraft(text, stamp, localIso(Date.now())) : text);
      }
    }
    const dr = live.current.draft;
    if (dr) {
      // D-520, D-523: the first write goes through the creation path, stamped at the write time, `Untitled` when the
      // title is still empty.
      s.create = (text) => live.current.draft!.onCreate(text);
      s.transform = (text) => {
        if (!s.create) return text;
        const out = restampDraft(text, dr.stamp, localIso(Date.now()));
        const tt = parse(out).frontmatter?.data?.title;
        return typeof tt === 'string' && tt.trim() !== '' ? out : setAttribute(parse(out), 'title', t('newObject.untitled'));
      };
    }
    const rc = recovered.current;
    if (rc && l.version) {
      recovered.current = null;
      s.block();
      setMerge({ mine: rc.text, theirs: l.text, theirsVersion: l.version, compare: false, recovered: rc.title });
    }
    const w = window as { __TEGG_TEST__?: Record<string, unknown> };
    // Slice AND-6 (BP): `undoDepth` names the same count for the tab tests.
    edHook.current = { text: () => ed.text(), dirty: () => ed.dirty() || !!saver.current?.pending, historyDepth: () => ed.historyDepth(), undoDepth: () => ed.historyDepth() };
    w.__TEGG_TEST__ = { ...(w.__TEGG_TEST__ ?? {}), queryBlocks: () => ed.queryBlocks(), editor: edHook.current, embeds: () => embeds.nested().map((e) => ({ path: e.path, depth: e.depth, editable: e.editable, text: () => e.text(), dirty: () => e.dirty(), historyDepth: () => e.historyDepth() })) };
    // Slice AND-3 (§15.1): the bar's state of the shown note's editor.
    if (isPhone()) w.__TEGG_TEST__ = { ...w.__TEGG_TEST__, formatState: () => (edRef.current === ed && ed.view.dom.isConnected ? formatStateOf(ed) : null) };
    syncHead();
    requestAnimationFrame(() => {
      // D-140: `#Heading` scrolls once the editor's content exists (the link or embed `Open` that opened it).
      if (liveFragment.current && liveRestore.current === undefined) scrollToFragment(root.current, liveFragment.current, ed);
      placeFocus.current(); // D-247: the caret goes in once the editor is ready
      refreshOutline.current(true); // slice OL: the outline of the editor's text, at once
      void ipc.perfMark('note-ready').catch(() => {}); // NFR-PERF-05 AC-4: mounted, editable, caret placed
      noteReady();
    });
  }, [path]);

  /** A committed panel edit (FR-EDT-07 AC-4, D-240): the next note text from @tegg/doc, one undo step, autosaved. */
  const commit: Commit = useCallback((edit) => {
    const ed = edRef.current;
    if (!ed || live.current.merge || live.current.deleted) return false;
    try {
      const cur = ed.text();
      const next = edit(parse(cur));
      if (next !== cur) ed.applyFrontmatter(next);
    } catch {
      return false;
    }
    saver.current?.changed();
    syncHead();
    return true;
  }, []);

  useEffect(() => () => saver.current?.dispose(), []);
  // A note route that turned out to be a Daily Note (D-334) gets the title fix once known.
  useEffect(() => { if (saver.current && !saver.current.create) saver.current.transform = daily ? fixDailyTitle : null; }, [!!daily]);

  /** D-330, D-562: writes only `review` (and `modified`) through the editor's save path; a virtual Daily Note has no
   *  file yet. */
  const setReviewedRef = useRef<(r: boolean) => void>(() => {});
  setReviewedRef.current = (r: boolean) => {
    if (live.current.daily?.virtual) return;
    const only = !saver.current?.pending; // nothing else waits to be saved: only `review` and `modified` change
    commit((d) => setValue(d, 'review', r ? 'reviewed' : 'unreviewed'));
    if (only && saver.current) saver.current.skipTransform = true;
  };

  const flush = useCallback(async (o?: { typing?: boolean }) => {
    const s = saver.current;
    // D-522 (FR-VLT-05 AC-19): a title carried over a change of type is in the draft as it opened, so only this makes
    // leaving it a write.
    if (s && isDraft() && titleRef.current.trim() !== '') s.forceFirst = true;
    // A rename may wait for the word being composed (below, `onMoved`), and this flush waits for the rename: the word ends
    // here, so that the page isn't left without it (FR-EDT-08 AC-7, D-3601). `Save now` and a sync run's flush let the user type on.
    const v = edRef.current?.view;
    if (!o?.typing && s?.renaming && v?.composing) v.dom.blur();
    // D-421: leaving the page saves every file it edits (FR-EMB-03 AC-7).
    await Promise.all([s ? s.flush() : Promise.resolve(), embeds.flush()]);
  }, []);

  useEffect(() => () => clearAlerts(), [path]);

  const readOnlyNow = useRef<string | null>(null);
  useImperativeHandle(apiRef, () => ({
    flush: () => flush(),
    dates: () => datesNow.current,
    readOnly: () => (readOnlyNow.current ? { reason: readOnlyNow.current, nfd: !!live.current.loaded?.nfd } : null),
    flushForSync: async () => {
      const s = saver.current;
      if (s && isDraft() && s.state === 'saved' && !s.busy) return;
      await flush({ typing: true });
    },
    flushHidden: async () => {
      const s = saver.current, ed = edRef.current;
      if (!s || !ed) return;
      const keep = () => {
        const l = live.current.loaded;
        const vault = vaultRoot();
        if (!vault || !l) return;
        const id = parse(ed.text()).frontmatter?.data?.id;
        void keepForRecovery({ vault, path: live.current.path, id: typeof id === 'string' ? id : null, title: titleRef.current.trim() || noteMeta(live.current.path, ed.text()).title, text: ed.text(), base: s.base ?? null });
      };
      // Edits that can't be written now: the merge banner, the deleted alert, a failed write.
      if (s.isBlocked() || live.current.merge || live.current.deleted || s.state === 'failed') {
        if (ed.dirty() || s.pending || live.current.merge || live.current.deleted) keep();
        return;
      }
      // §11.1 step 1: a value typed into the Properties sheet but not committed is committed now (its field commits on
      // blur), so the flush below writes it (FR-EDT-08 AC-16 (c)). Bug 182: synchronously (the blur handler commits to
      // the editor at once; `flushSync` runs any state it sets), so the write starts within this task.
      const a = document.activeElement as HTMLElement | null;
      if (a && a.matches('input, textarea, [contenteditable="true"]') && a.closest('[data-attribute-panel]')) flushSync(() => a.blur());
      // A draft with a typed title: its commit is the first write (D-522).
      if (isDraft() && titleRef.current.trim() !== '') {
        // FR-VLT-05 AC-19: written with the type it has now, so its type sheet closes and chooses nothing any more.
        if (choosingType.current) { choosingType.current = false; closeTypeChooser(); }
        s.forceFirst = true;
        s.changed();
      }
      await Promise.all([s.flush({ composing: true }), embeds.flush()]);
      // Bug 178 (§11.2, D-2570 (3)): edits still unsaved after the flush (the `/` panel open pauses the Saver, a rename
      // holds it, a write failed or was refused) are kept as a recovery copy.
      if ((s.state as string) === 'failed' || s.isBlocked() || s.pending) keep();
    },
    edit: (a) => {
      if (a === 'saveNow') { void flush({ typing: true }); return; }
      pane.current?.run(a);
    },
    pending: () => !!saver.current?.pending || !!live.current.merge || live.current.deleted || embeds.pending(),
    mergeOpen: () => !!live.current.merge,
    keepBoth: () => keepBothRef.current(),
    changeType: () => chipApi.current?.open(),
    toType: (key) => void changeTypeRef.current(key),
    editProperties: () => panelApi.current?.focusFirst(),
    placeFocus: () => { wantFocus.current = true; placeFocus.current(); },
    setWidth: (w) => chooseWidthRef.current(w),
    touched: () => !!saver.current?.pending || !!edRef.current?.dirty() || !!(saver.current && !saver.current.create && (live.current.daily?.virtual || live.current.draft)),
    setReviewed: (r) => setReviewedRef.current(r),
    title: () => titleRef.current,
    trashTarget: async () => {
      if (live.current.daily?.virtual || live.current.draft) return null;
      await flush();
      if (saver.current?.pending) return null;
      const base = saver.current?.base ?? live.current.loaded?.version ?? null;
      if (!base) return null;
      const stem = path.split('/').pop()!.replace(/\.md$/i, '');
      return { path, base, title: live.current.daily?.date ?? (titleRef.current.trim() || stem) };
    },
    exportSource: async () => {
      if (live.current.daily?.virtual || live.current.draft) return null;
      await flush();
      const s = saver.current;
      return s?.pending || s?.isBlocked() || live.current.merge || live.current.deleted || embeds.pending() ? null : live.current.path;
    },
    trashBlocked: () => (live.current.daily?.virtual || live.current.draft ? t('trash.nothing') : null),
    caret: () => {
      const ed = pane.current?.ed;
      if (!ed || live.current.loaded?.mode !== 'edit') return null;
      const s = ed.view.state.selection;
      const sel = { anchor: s.anchor, head: s.head };
      return { ...sel, follow: ed.followSelection(sel) };
    },
    restorePlace: (scrollTop, caret) => {
      const ed = pane.current?.ed;
      const main = noteScroller(root.current);
      if (ed && caret && live.current.loaded?.mode === 'edit' && !showSourceRef.current) {
        const c = caret.follow?.() ?? caret;
        const size = ed.view.state.doc.content.size;
        const clamp = (n: number) => Math.max(0, Math.min(n, size));
        (ed.view.dom as HTMLElement).focus({ preventScroll: true });
        ed.editor.commands.setTextSelection({ from: clamp(c.anchor), to: clamp(c.head) });
      }
      if (!main) return;
      main.scrollTop = scrollTop;
      requestAnimationFrame(() => { main.scrollTop = scrollTop; });
    },
    reload: () => { void externalRef.current(); },
    discardDraft: () => { if (isDraft()) saver.current?.discard(); },
    inTable: () => !!pane.current?.ed?.editor.isEditable && live.current.loaded?.mode === 'edit' && pane.current.ed.tableInfo() !== null,
    // D-494: only the note's own editor converts; the read view, the source view and read-only files don't.
    convertBlocked: () => (pane.current && live.current.loaded?.mode === 'edit' ? pane.current.convertBlocked() : t('convert.readOnly')),
  }), [flush]);

  // ------------------------------------------------------------------ external changes (FR-SYN-03)
  const external = useCallback(async () => {
    const l = live.current.loaded;
    if (!l) return;
    if (saver.current?.create) return; // a virtual Daily Note: a file at its planned path isn't this note (D-326)
    let n: { text: string; version: VersionDto; utf8: boolean } | null = null;
    try { n = await ipc.noteRead(live.current.path); } catch { n = null; }
    // QA review of AND-6: a value typed into a Properties field counts as an edit here (merge banner, deleted alert).
    commitPhoneProperty();
    const ed = edRef.current;
    const s = saver.current;
    if (!n) {
      const id = parse(diskText || l.text).frontmatter?.data?.id;
      if (await followRename(typeof id === 'string' ? id : knownId)) return;
      if (ed && s && (s.pending || ed.dirty())) { s.block(); setDeleted(true); }
      else { setGone(true); onMeta(null); }
      return;
    }
    if (live.current.merge) {
      // The dialog always compares with the newest disk version (FR-SYN-03 AC-15).
      setMerge((m) => (m ? { ...m, theirs: n!.text, theirsVersion: n!.version } : m));
      return;
    }
    if (l.mode !== 'edit' || !ed || !s) {
      setLoaded({ ...l, text: n.text, version: n.version });
      setDiskText(n.text);
      return;
    }
    if (n.text === diskTextRef.current) {
      // Same bytes with a new mtime: nothing changed (D-175); keep the newest version as base.
      // Also while an edit waits: Docs can save a note again with other bytes that read the same once cleaned (FR-FMT-14
      // AC-10), and the edit must not meet that as a conflict. A write on its way sets the base itself.
      if (!s.isBlocked() && s.writing === null) s.base = n.version;
      return;
    }
    // FR-SYN-03 AC-21 (v0.52 H9, H10): the watcher reporting this page's own save, on its way or just landed; the
    // write's result sets the base. Taking it as external opened the merge dialog or reloaded the editor (caret jump).
    if (n.text === s.writing || n.text === s.lastWritten) return;
    const doc = parse(n.text.replace(/^﻿/, ''));
    const dirty = s.pending || ed.dirty();
    if (dirty) {
      if (n.text === ed.text()) {
        ed.markSaved(n.text);
        s.resume(n.version);
        setDiskText(n.text);
        return;
      }
      s.block();
      setMerge({ mine: ed.text(), theirs: n.text, theirsVersion: n.version, compare: false });
      return;
    }
    if (frontmatterWarning(doc)) {
      setLoaded({ ...l, text: n.text, version: n.version, mode: 'invalidFrontmatter' });
      setDiskText(n.text);
      setSave({ state: 'readOnly', failure: null });
      return;
    }
    ed.reload(n.text);
    s.base = n.version;
    setDiskText(n.text);
    syncHead();
    const meta = noteMeta(live.current.path, n.text);
    savedTitle.current = meta.title;
    setTitle(meta.title);
    onMeta(meta);
  }, [diskText, knownId]);
  /** Rebuilds the embed tree: the editor re-resolves its embed targets; the read view resolves its links again. */
  const refreshEmbedsRef = useRef<() => void>(() => {});
  refreshEmbedsRef.current = () => {
    const l = live.current.loaded;
    if (!l) return;
    const edit = l.mode === 'edit';
    if (edit) embeds.refresh?.();
    if (edit && !isPhone()) return;
    void (async () => {
      const targets = linkTargets(l.text);
      const resolved = targets.length ? await ipc.linkResolve(live.current.path, targets).catch(() => [] as LinkTargetDto[]) : [];
      const links = new Map(resolved.map((r) => [r.target, r]));
      setLoaded((x) => (x && x.text === l.text ? { ...x, links } : x));
      // Slice AND-3: on the phone's editor only the strip's links are refreshed; the editor keeps its embeds.
      if (!edit) void embeds.build(l.text, links);
    })();
  };
  // The read view's tree: its links are resolved in one batch with the embeds (load()).
  useEffect(() => {
    if (!loaded) return;
    embeds.editable = loaded.mode === 'edit';
    if (loaded.mode !== 'edit') void embeds.build(loaded.text, loaded.links);
  }, [loaded]);
  // Back restores the scroll position again once the embeds have their height (FR-EMB-02 AC-9).
  const embedSnap = embeds.getSnapshot();
  const restoredAfterEmbeds = useRef(false);
  const onWrittenRef = useRef(onWritten);
  onWrittenRef.current = onWritten;
  const restoreAtOpen = useRef(restoreScroll); // the App clears its value once restored the first time
  const caretAtOpen = useRef(restoreCaret); // likewise: the caret to restore once, when the editor is ready
  // Issue 102: once the reader scrolls, clicks, touches or presses a key, the late restores below stop; moving the page
  // back under the pointer sent a double-click's second click to another embed and closed an open preview.
  const readerActed = useRef(false);
  // FR-EDT-02 AC-7: a `#^block` / `#Heading` open lands again once the read view's embeds have their height (below).
  const fragmentAtOpen = useRef(restoreScroll === undefined ? fragment : undefined);
  useEffect(() => {
    if (restoreAtOpen.current === undefined && !fragmentAtOpen.current) return;
    const acted = () => { readerActed.current = true; };
    const inputs = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;
    for (const e of inputs) window.addEventListener(e, acted, { capture: true, passive: true });
    return () => { for (const e of inputs) window.removeEventListener(e, acted, { capture: true }); };
  }, []);
  // Issue 112 c: until the last of those restores (or the reader's first action) the embeds' own scroll correction
  // (D-456) stays out: it would move the note off the position being restored.
  const restoreDone = useRef(false);
  useLayoutEffect(() => {
    if (restoreAtOpen.current === undefined) return;
    const restoring = () => !readerActed.current && !restoreDone.current;
    setScrollRestoring(restoring);
    return () => setScrollRestoring(null);
  }, []);
  useEffect(() => {
    const target = restoreAtOpen.current;
    if (restoredAfterEmbeds.current || target === undefined || !embedSnap.tree) return;
    restoredAfterEmbeds.current = true;
    const apply = () => {
      const main = noteScroller(root.current);
      if (!readerActed.current && main && Math.abs(main.scrollTop - target) > 1) main.scrollTop = target;
    };
    requestAnimationFrame(() => {
      apply();
      requestAnimationFrame(apply);
      for (const ms of [100, 300]) setTimeout(apply, ms);
      setTimeout(() => { apply(); restoreDone.current = true; }, 600);
    });
  }, [embedSnap.version]);
  // FR-EDT-02 AC-7 (FR-LNK-11 AC-17): the read view lands on `#^block` / `#Heading` before its embeds have loaded; an
  // embed below the target that gets its height later lets the pane scroll further, so the target is placed again
  // (once per open, as Back's restore above), unless the reader has scrolled, clicked or typed since.
  const landedAfterEmbeds = useRef(false);
  useEffect(() => {
    const f = fragmentAtOpen.current;
    if (landedAfterEmbeds.current || !f || restoreAtOpen.current !== undefined || !embedSnap.tree || !loaded || loaded.mode === 'edit') return;
    landedAfterEmbeds.current = true;
    const apply = () => {
      if (readerActed.current || nfc(liveFragment.current ?? '') !== nfc(f)) return;
      scrollToFragment(root.current, f, null);
    };
    requestAnimationFrame(() => {
      apply();
      requestAnimationFrame(apply);
      for (const ms of [100, 300, 600]) setTimeout(apply, ms);
    });
  }, [embedSnap.version]);
  // A type's default changed (FR-EMB-02 AC-7, AC-10).
  const typesSig = types.map((x) => `${x.key}:${(x as { embed?: string }).embed ?? ''}:${x.icon}:${x.preview.join(',')}`).join('|');
  const firstTypes = useRef(true);
  useEffect(() => {
    if (firstTypes.current) { firstTypes.current = false; return; }
    refreshEmbedsRef.current();
  }, [typesSig]);
  const diskTextRef = useRef(diskText);
  diskTextRef.current = diskText;
  const externalRef = useRef(external);
  externalRef.current = external;
  // QA 4E-1 4 M1′: a type change (or its undo) written in place on disk: reloaded when clean, the merge dialog otherwise.
  useEffect(() => onRewritten((p) => { if (nfc(p) === nfc(live.current.path)) void externalRef.current(); }), []);
  useEffect(() => {
    const un = events.changed((c) => {
      if (c.paths.some((p) => nfc(p) === nfc(live.current.path))) void externalRef.current();
      // 4F (FR-EMB-02 AC-10): embedded notes, created targets and type files change what the embeds show.
      if (c.paths.some((p) => nfc(p) !== nfc(live.current.path))) refreshEmbedsRef.current();
    });
    return () => void un.then((f) => f());
  }, []);

  // Slice AND-3 (android-edit §7.1; FR-EDT-10 AC-12): in a read-only mode on the phone every write control of the note
  // (checkboxes, the review box, embeds' boxes) is aria-disabled with the reason.
  const readOnlyReason = !loaded || loaded.mode === 'edit' ? null
    : loaded.nfd ? t('phone.nfdReadOnly') : loaded.mode === 'utf8' ? t('readOnly.utf8') : loaded.mode === 'editorFailed' ? t('readOnly.editorFailed')
    : path.startsWith('.trash/') ? t('trash.readOnly') : t('save.readOnly');
  readOnlyNow.current = readOnlyReason;
  useEffect(() => {
    const el = root.current;
    if (!isPhone() || !readOnlyReason || !el) return undefined;
    const mark = () => el.querySelectorAll<HTMLElement>('[role="checkbox"], input[type="checkbox"]').forEach((b) => {
      if (b.getAttribute('aria-disabled') !== 'true') b.setAttribute('aria-disabled', 'true');
      if (b.getAttribute('aria-description') !== readOnlyReason) b.setAttribute('aria-description', readOnlyReason);
    });
    mark();
    const mo = new MutationObserver(mark);
    mo.observe(el, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, [readOnlyReason]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slice AND-4 (android-sync §10.3, §12.7; FR-SYN-03 AC-47): a sync run that kept both versions of the open note shows
  // the merge banner, the note as `Your version` and the copy as the other.
  useEffect(() => {
    if (!isAndroid() || !isPhone()) return;
    let on = true;
    const un = syncEvents.conflict((p) => {
      if (p.kind !== 'both' || !p.copy || p.path.normalize('NFC') !== live.current.path.normalize('NFC')) return;
      const copy = p.copy;
      void ipc.noteRead(copy).then((n) => {
        const ed = edRef.current;
        if (!on || !ed || live.current.merge) return;
        commitPhoneProperty();
        setMerge({ mine: ed.text(), theirs: n.text, theirsVersion: n.version, compare: false, syncCopy: { path: copy, version: n.version } });
      }, () => {});
    });
    return () => { on = false; void un.then((f) => f()); };
  }, []);

  // The editor takes no input while the merge dialog or the deleted alert is open (FR-SYN-03 AC-13).
  useEffect(() => {
    edRef.current?.editor.setEditable(!merge);
    // Slice AND-3 (§10.6, CP-5): the merge banner hides the keyboard.
    if (merge && isPhone()) { (document.activeElement as HTMLElement | null)?.blur?.(); hideKeyboard(); }
  }, [!!merge]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------------ merge dialog and deleted alert
  const keepMine = async () => {
    const m = merge, ed = edRef.current, s = saver.current;
    if (!m || !ed || !s) return;
    // Slice AND-4 (§12.7): the note is already this version; the sync copy goes to the trash.
    if (m.syncCopy) {
      const c = m.syncCopy;
      setMerge(null);
      await ipc.objectTrash(c.path, c.version).catch(() => {});
      return;
    }
    // A recovered copy (§10.6): its text is `mine`, written with the disk version as base.
    const text = m.recovered !== undefined ? m.mine : (await ed.save()) ?? ed.text();
    try {
      const r = await ipc.noteWrite(live.current.path, text, m.theirsVersion);
      if (m.recovered !== undefined) ed.reload(text);
      ed.markSaved(text);
      setDiskText(text);
      setMerge(null);
      s.resume(r.version);
      if (isPhone()) void dropRecovery(live.current.path);
    } catch (e) {
      const x = e as { kind?: string; theirs?: string; theirsVersion?: VersionDto };
      if (x.kind === 'Conflict' && x.theirsVersion) setMerge({ ...m, theirs: x.theirs ?? m.theirs, theirsVersion: x.theirsVersion });
    }
  };
  const keepTheirs = () => {
    const m = merge, ed = edRef.current, s = saver.current;
    if (!m || !ed || !s) return;
    // Slice AND-4 (§12.7): the copy's text into the note (base: the note's version), then the copy to the trash.
    if (m.syncCopy) {
      const c = m.syncCopy;
      void (async () => {
        try {
          const r = await ipc.noteWrite(live.current.path, m.theirs, s.base);
          ed.reload(m.theirs);
          ed.markSaved(m.theirs);
          setDiskText(m.theirs);
          syncHead();
          setMerge(null);
          s.resume(r.version);
        } catch {
          return;
        }
        await ipc.objectTrash(c.path, c.version).catch(() => {});
      })();
      return;
    }
    ed.reload(m.theirs);
    setDiskText(m.theirs);
    syncHead();
    setMerge(null);
    s.resume(m.theirsVersion);
    if (isPhone()) void dropRecovery(live.current.path);
  };
  const keepBoth = async () => {
    const m = merge, ed = edRef.current, s = saver.current;
    if (!m || !ed || !s) return;
    // Slice AND-4 (§12.7): both versions stay as they are (the note and its sync copy).
    if (m.syncCopy) { setMerge(null); return; }
    const mine = m.recovered !== undefined ? m.mine : (await ed.save()) ?? ed.text();
    if (isPhone()) void dropRecovery(live.current.path);
    const p = live.current.path;
    const dir = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
    const stem = p.slice(dir.length).replace(/\.md$/, '');
    const base = `${dir}${stem} (conflict ${stamp()})`;
    for (let n = 1; n < 50; n++) {
      try {
        await ipc.noteCreateExact(`${base}${n > 1 ? ` (${n})` : ''}.md`, mine);
        break;
      } catch (e) {
        if ((e as { kind?: string }).kind !== 'NameTaken') return;
      }
    }
    ed.reload(m.theirs);
    setDiskText(m.theirs);
    syncHead();
    setMerge(null);
    s.resume(m.theirsVersion);
  };
  const keepBothRef = useRef(keepBoth);
  keepBothRef.current = keepBoth;
  const restore = async () => {
    const ed = edRef.current, s = saver.current;
    if (!ed || !s) return;
    const text = (await ed.save()) ?? ed.text();
    // Slice AND-3 (§2.4 row 12, FR-SYN-03 AC-43): on the phone an exclusive create; a file that appeared meanwhile opens
    // the merge banner against it.
    if (isPhone()) {
      stopRestoreRetry();
      try {
        const v = await ipc.noteCreateExact(live.current.path, text);
        ed.markSaved(text);
        setDiskText(text);
        setDeleted(false);
        s.resume(v);
        void dropRecovery(live.current.path);
      } catch (e) {
        if (errorKind(e) !== 'NameTaken' && errorKind(e) !== 'Exists') {
          setRestoreIo(true);
          restoreRetry.current = setTimeout(() => { restoreRetry.current = null; if (live.current.deleted) void restoreRef.current(); }, 5000);
          return;
        }
        const n = await ipc.noteRead(live.current.path).catch(() => null);
        setDeleted(false);
        if (n) setMerge({ mine: text, theirs: n.text, theirsVersion: n.version, compare: false });
      }
      return;
    }
    try {
      const r = await ipc.noteWrite(live.current.path, text, null);
      ed.markSaved(text);
      setDiskText(text);
      setDeleted(false);
      s.resume(r.version);
    } catch (e) {
      const x = e as { kind?: string; theirs?: string; theirsVersion?: VersionDto };
      setDeleted(false);
      if (x.kind === 'Conflict' && x.theirsVersion) setMerge({ mine: text, theirs: x.theirs ?? '', theirsVersion: x.theirsVersion, compare: false });
    }
  };
  const restoreRef = useRef(restore);
  restoreRef.current = restore;
  const discard = () => {
    stopRestoreRetry();
    if (isPhone()) void dropRecovery(live.current.path);
    saver.current?.dispose();
    setDeleted(false);
    setGone(true);
    onMeta(null);
  };

  // ------------------------------------------------------------------ source toggle (FR-EDT-10 AC-9: saves first)
  const showSource = source ?? (loaded ? loaded.mode === 'invalidFrontmatter' : false);
  const showSourceRef = useRef(showSource);
  showSourceRef.current = showSource;
  /** D-146 with slice OL: the heading of the current section keeps its place in the viewport across the toggle. */
  const sourceCaret = useRef<{ anchor: number; head: number } | null>(null);
  const readingAnchor = useRef<{ i: number; top: number; view: 'editor' | 'source' } | null>(null);
  // Toggles run one after another, each from the view the previous one left (GitHub issue 175): a toggle that came while
  // an earlier one waited for its save read the view from before that save and showed the source a second time.
  const toggleQueue = useRef<Promise<void>>(Promise.resolve());
  const toggle = (): Promise<void> => {
    const run = toggleQueue.current.then(() => toggleNow()).catch(() => {});
    toggleQueue.current = run;
    return run;
  };
  const toggleNow = async () => {
    const showSource = showSourceRef.current;
    if (!showSource) await flush();
    const src = getOutline();
    const main = noteScroller(root.current);
    const i = getCurrent();
    const el = src && i !== null ? rendered(src.element(i)) : null;
    readingAnchor.current = src && el && main && i !== null ? { i, top: el.getBoundingClientRect().top - main.getBoundingClientRect().top, view: src.view } : null;
    // Slice AND-3 (§7.4): on the phone `Show formatted note` puts the caret back where it was.
    const ed = edRef.current;
    if (isPhone() && ed) {
      if (!showSource) sourceCaret.current = { anchor: ed.view.state.selection.anchor, head: ed.view.state.selection.head };
      else if (sourceCaret.current) {
        const c = sourceCaret.current;
        sourceCaret.current = null;
        // The editor is shown first (synchronously, outside the effect that ran the toggle), then gets its caret back
        // before the next frame.
        // After the menu that ran it has closed and given its focus back.
        await new Promise((r) => setTimeout(r, 0));
        showSourceRef.current = false;
        flushSync(() => setSource(false));
        const put = () => {
          const e2 = edRef.current;
          if (!e2 || e2.view.isDestroyed) return;
          const size = e2.view.state.doc.content.size;
          const clamp = (n: number) => Math.max(0, Math.min(n, size));
          e2.editor.commands.setTextSelection({ from: clamp(c.anchor), to: clamp(c.head) });
          // ProseMirror's own focus draws its selection into the DOM at once; a bare DOM focus leaves the browser's
          // caret at the body's start until ProseMirror reads the focus event, as the selection itself didn't change.
          e2.view.focus();
        };
        put();
        requestAnimationFrame(put);
        return;
      }
    }
    showSourceRef.current = !showSource;
    setSource(!showSource);
  };
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (!loaded) return;
    void toggle();
  }, [toggleSource]);

  // ------------------------------------------------------------------ title (FR-EDT-01 AC-10, D-173)
  const onTitle = (v: string) => {
    // D-394: links compare with this title. Only once the note has loaded: an input event while it opens (a key of
    // the navigation landing in the field) must not start an edit from an empty title (PR #45 gate run).
    if (titleFrom.current === null && live.current.loaded && savedTitle.current.trim() !== '') titleFrom.current = savedTitle.current;
    fresh.current = false;
    setTitle(v);
    const ed = edRef.current;
    if (!ed) return;
    const tt = v.normalize('NFC');
    ed.setTitle(tt.trim() === '' ? null : tt.trim()); // FR-FMT-08 AC-7: the title is stored trimmed
    if (tt.trim() !== '' && !isDraft()) saver.current?.changed(); // D-522: a draft's title is written on its commit
  };
  const onTitleBlur = (to?: HTMLElement | null) => {
    // FR-VLT-05 AC-4 (D-550): a draft's title isn't committed by the palette or a menu taking the focus for a moment
    // (`Change type…` writes nothing); leaving the draft still flushes it (D-522).
    // D-3605: nor by the phone's type button and its sheet.
    if (isDraft() && (choosingType.current || to?.closest('.palette, [role="menu"], .type-menu, .phone-draft-type'))) return;
    const from = titleFrom.current;
    titleFrom.current = null;
    if (title.trim() === '') {
      setTitle(savedTitle.current);
      edRef.current?.setTitle(null);
      return;
    }
    // D-522: committing a draft's title is its first write.
    if (isDraft()) { saver.current!.forceFirst = true; saver.current!.changed(); void saver.current!.flush(); return; }
    // D-268: the commit (↩, Tab, leaving the field) renames the file and moves the links; typing only autosaves
    // `title:` (D-394). Templates and trashed notes keep their file name (D-391); a Daily Note's title is read-only.
    const next = title.trim().normalize('NFC');
    if (from === null || from.trim() === '' || next === from.trim().normalize('NFC')) return;
    const p = live.current.path;
    if (live.current.daily || live.current.loaded?.mode !== 'edit' || p.startsWith('_templates/') || p.startsWith('.trash/')) return;
    const sv = saver.current;
    if (!sv) return;
    void (async () => {
      // ms4-jobs §9: no write to the old path while the job moves the note; an edit made elsewhere shows its merge banner
      // instead of a rename (D-3601).
      if (!await sv.holdForRename(next)) return;
      await renameNote(p, next, from, (r) => { if (!r?.renamed) sv.release(); }).catch(() => sv.release());
    })();
  };

  /** The phone's draft title: `Next` (or Enter) commits it (android-edit §7.2). The caret goes to the body at once, not once
   *  the file exists: creating it takes a moment on a phone, and what was typed in that moment went into the committed
   *  title and disappeared with its field (FR-VLT-05 AC-17, T1). Leaving the field commits it (`onTitleBlur`). */
  const commitDraftTitle = () => {
    titleCommitted.current = performance.now();
    caretMoved.current = title.trim() !== '' && !!pane.current?.caretToStart();
    if (!caretMoved.current) onTitleBlur();
  };

  // ------------------------------------------------------------------ rename (4C, ms4-jobs §9, §10)
  /** True from a rename, undo or redo of this note until the next edit: ⌘Z / ⇧⌘Z then undo / redo it (FR-LNK-03 AC-14). */
  const onRenameKey = (e: React.KeyboardEvent) => {
    if (!e.metaKey || e.key.toLowerCase() !== 'z' || !fresh.current || (edRef.current?.historyDepth() ?? 0) > freshDepth.current) return;
    const l = lastJobOf(live.current.path);
    if (!l) return;
    // 4E-1 (D-812): right after a type change, ⌘Z / ⇧⌘Z undo / redo its job.
    if (!e.shiftKey && !l.undone) { e.preventDefault(); e.stopPropagation(); void (l.move ? undoMove(l.jobId, true) : undoLast()); }
    else if (e.shiftKey && l.undone) { e.preventDefault(); e.stopPropagation(); void (l.move ? undoMove(l.jobId, false) : redoLast()); }
  };
  // A job moved this note (rename, undo, redo): the page stays, its editor saves at the new path; unsaved text gets
  // the same title and self-link change (FR-FMT-08 AC-5, FR-LNK-03 AC-18).
  const moves = useRef(0);
  useEffect(() => onMoved((m) => {
    const here = live.current.path.normalize('NFC');
    // The page may have followed the file by its id already (FR-SYN-03 AC-18 path); the editor still needs the move.
    if (m.from !== here && m.to !== here) return;
    const nth = ++moves.current;
    void (async () => {
      const n = await ipc.noteRead(m.to).catch(() => null);
      if (!n) { saver.current?.release(); return; }
      // Edits kept while the app was in the background during the rename follow the note (D-3601); its next write drops them.
      if (isPhone()) await takeRecovery(m.to, parse(n.text).frontmatter?.data?.id);
      const ed = edRef.current;
      const s = saver.current;
      if (ed && s) {
        const dirty = ed.dirty() || s.pending;
        if (dirty) {
          const toTitle = noteMeta(m.to, n.text).title;
          const stemOf = (x: string) => x.split('/').pop()!.replace(/\.md$/i, '');
          const ops: TextOp[] = [
            { op: 'set-title', title: toTitle, now: localIso(Date.now()) },
            { op: 'retarget-links', fromPath: m.from, fromStem: stemOf(m.from), fromTitle: savedTitle.current, toPath: m.to, toStem: stemOf(m.to), toTitle, paths: [m.from] },
          ];
          const moved = () => { const r = transform(m.to, ed.text(), ops); return r.kind === 'bytes' ? r.text : ed.text(); };
          const body = (x: string) => x.slice(headOf(x).length);
          // A changed body (the note links to itself) replaces the text: not under a word still being composed, which the
          // keyboard would commit a second time (FR-EDT-01 AC-19). No write runs meanwhile either (the rename's hold).
          while (ed.view.composing && !ed.view.isDestroyed && body(moved()) !== body(ed.text())) await new Promise((r) => setTimeout(r, 50));
          if (ed.view.isDestroyed) { s.moved(m.to, n.version); return; }
          if (nth !== moves.current) return; // moved again meanwhile (an undo): that move takes the text
          s.moved(m.to, n.version);
          ed.reload(moved());
          ed.markSaved(n.text);
          s.changed();
        } else {
          s.moved(m.to, n.version);
          ed.reload(n.text);
        }
        syncHead(); // a type move changed the frontmatter the panel and the chip read (4E-1)
      }
      setDiskText(n.text);
      const meta = noteMeta(m.to, n.text);
      setTitle(meta.title);
      savedTitle.current = meta.title;
      titleFrom.current = null;
      fresh.current = true;
      freshDepth.current = edRef.current?.historyDepth() ?? 0;
      onRenamed(m.to);
      onMeta(meta);
      movingDone.current?.(); // QA N2: a type move of this note ends once its new text is in the editor
    })();
  }), []);
  // D-386: while this note is open, a job changes it through this editor, never on disk behind it.
  const editing = loaded?.mode === 'edit' && !daily?.virtual;
  useEffect(() => {
    if (!editing) return;
    const p = path;
    void ipc.editorOpen(p).catch(() => {});
    const un = registerLive(p, (ops) => {
      const ed = edRef.current;
      const s = saver.current;
      if (!ed || !s) return;
      const cur = ed.text();
      const r = transform(p, cur, ops as TextOp[]);
      if (r.kind !== 'bytes') return;
      // 4D-lite: a change of the frontmatter only (a tag in `tags:`) is one frontmatter edit, as the attribute panel's.
      if (r.text.slice(headOf(r.text).length) === cur.slice(headOf(cur).length)) {
        ed.applyFrontmatter(r.text);
        setHead(headOf(r.text));
        s.changed();
        return;
      }
      ed.reload(r.text);
      ed.markSaved(diskTextRef.current);
      s.changed();
    });
    return () => { un(); void ipc.editorClose(p).catch(() => {}); };
  }, [path, editing]);

  // ------------------------------------------------------------------ note-ready and the first focus
  // D-520, D-255: a new note's title holds the caret before it is painted, so keys typed right after ⌘N land in it.
  // The App's own placeFocus call comes frames later (after the meta); until then nothing else has the focus.
  useLayoutEffect(() => {
    if (!loaded || loaded.mode !== 'edit' || showSource || !createdAtOpen.current || live.current.daily || !heading.current) return;
    const a = document.activeElement;
    if ((a && a !== document.body) || document.querySelector('[role="dialog"]')) return;
    wantFocus.current = true;
    placeFocus.current();
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  const readyFor = useRef<string | null>(null);
  useEffect(() => {
    if (!loaded) return;
    const key = `${path}#${fragment ?? ''}`;
    if (readyFor.current === key) return;
    readyFor.current = key;
    requestAnimationFrame(() => {
      const main = noteScroller(root.current);
      if (restoreScroll !== undefined && main) { if (!readerActed.current) main.scrollTop = restoreScroll; }
      else if (fragment) scrollToFragment(root.current, fragment, edRef.current);
      onRestored?.();
      placeFocus.current();
      // NFR-PERF-05 AC-4 (D-247): an editable note is ready once the editor is mounted and the caret placed (onEditor).
      if (loaded.mode !== 'edit') {
        void ipc.perfMark('note-ready').catch(() => {});
        noteReady();
      }
    });
  }, [loaded, fragment, path]);

  /** Back's scroll position, now and again a frame later, unless the reader has scrolled, clicked or typed since the
   *  note opened (issue 110, as the late restores of issue 102). */
  const keepRestored = (main: Element, top: number) => {
    if (readerActed.current) return;
    main.scrollTop = top;
    requestAnimationFrame(() => { if (!readerActed.current) main.scrollTop = top; });
  };
  const caretToTitleEnd = (tf: HTMLElement) => {
    tf.focus({ preventScroll: true });
    const r = document.createRange();
    r.selectNodeContents(tf);
    r.collapse(false);
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
    setFocusTarget('title');
  };
  placeFocus.current = () => {
    if (!wantFocus.current || !loaded) return;
    if (document.querySelector('[role="dialog"]')) { wantFocus.current = false; return; }
    const edit = loaded.mode === 'edit' && !showSource;
    // A new note: the title in edit mode, caret at its end, nothing selected (D-255). The title field exists before the
    // editor mounts, so it takes the focus at once: what is typed right after ⌘N lands in it (D-520).
    // Slice AND-3 (§7.5, D-520): on the phone a draft's Title takes the caret before the editor mounts, so the first
    // letters typed after choosing the type land in it (the editor's readiness doesn't move it again).
    const early = isPhone() && edit && !!live.current.draft && !!titleEl.current?.isConnected && !edRef.current;
    if (edit && !edRef.current && !early) return; // again when the editor is ready
    wantFocus.current = false;
    // Slice AND-3 (android-edit §7.5; FR-EDT-01 AC-16, D-2502): on the phone an opened note puts no caret anywhere (no
    // keyboard); a draft from New gets the caret in Title with the keyboard (CP-5).
    if (isPhone()) {
      const tf = titleEl.current;
      if (edit && (isDraft() || early) && tf?.isConnected) {
        caretToTitleEnd(tf);
        if (!imeAsked.current) { imeAsked.current = true; void ipc.androidIme(true).catch(() => {}); }
        return;
      }
      heading.current?.focus({ preventScroll: true });
      setFocusTarget('heading');
      const main = noteScroller(root.current);
      if (restoreScroll !== undefined && main) keepRestored(main, restoreScroll);
      return;
    }
    // D-367: a new object whose title is fixed (a Daily Note, D-320) gets the caret at the start of its first block.
    if (edit && createdAtOpen.current && live.current.daily && pane.current?.caretToStart()) {
      setFocusTarget('body');
      return;
    }
    if (edit && createdAtOpen.current) {
      const el = heading.current;
      if (el) {
        el.focus({ preventScroll: true });
        const r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
        setFocusTarget('title');
        return;
      }
    }
    // FR-LNK-01 AC-6 (D-280): from a backlinks excerpt, the property or the link itself.
    if (attr) {
      const row = [...(root.current?.querySelectorAll<HTMLElement>('[data-key]') ?? [])].find((r) => r.dataset.key?.normalize('NFC') === attr.normalize('NFC'));
      const ctl = row?.querySelector<HTMLElement>('input, textarea, [role="combobox"], [role="textbox"], button:not([aria-disabled="true"]), [tabindex="0"]');
      if (ctl) {
        row!.scrollIntoView({ block: 'nearest' });
        ctl.focus({ preventScroll: true });
        setFocusTarget('body');
        return;
      }
    }
    if (selectEmbedOf && edit && pane.current) {
      const p = pane.current;
      const blocks = p.embedBlocks();
      setFocusTarget('body');
      if (!blocks.length) { p.caretToStart(); return; }
      void ipc.linkResolve(path, blocks.map((b) => b.target)).then((rs) => {
        const i = rs.findIndex((r) => (r.path ?? '').normalize('NFC') === selectEmbedOf.normalize('NFC'));
        if (i < 0 || !p.selectBlockAtTop(blocks[i].index)) p.caretToStart();
      }, () => p.caretToStart());
      return;
    }
    if (at && !edit) {
      const line = root.current?.querySelector<HTMLElement>(`[data-line="${at.line}"]`);
      if (line) line.scrollIntoView({ block: 'center' });
    }
    if (at && edit && pane.current?.caretAtLink(at, loaded.text)) {
      setFocusTarget('body');
      return;
    }
    if (edit && live.current.daily?.virtual && pane.current?.caretToEnd()) {
      setFocusTarget('body');
      return;
    }
    // Back/Forward: the caret the entry was left with.
    const restoreCaretNow = caretAtOpen.current;
    if (edit && restoreCaretNow && !fragment && pane.current?.ed) {
      caretAtOpen.current = undefined;
      const restoreCaret = restoreCaretNow;
      const ed = pane.current.ed;
      const size = ed.view.state.doc.content.size;
      const clamp = (n: number) => Math.max(0, Math.min(n, size));
      // D-255: the caret never scrolls; the focus first, without scrolling, then the selection.
      ed.view.dom.focus({ preventScroll: true });
      if (ed.editor.commands.setTextSelection({ from: clamp(restoreCaret.anchor), to: clamp(restoreCaret.head) })) {
        setFocusTarget('body');
        const main = noteScroller(root.current);
        if (restoreScroll !== undefined && main) keepRestored(main, restoreScroll);
        return;
      }
    }
    if (edit && pane.current?.caretToStart(fragment)) {
      setFocusTarget('body');
      // Back/Forward restore a scroll position: the caret never moves it (D-255).
      const main = noteScroller(root.current);
      if (restoreScroll !== undefined && main) {
        keepRestored(main, restoreScroll);
      } else if (fragment) {
        // D-1189 b: the caret keeps the scroll position it found, which can still be the previous note's (clamped); a
        // `#Heading` / `#^id` open lands on its target, after the caret's own restore in the next frame.
        scrollToFragment(root.current, fragment, edRef.current);
        requestAnimationFrame(() => scrollToFragment(root.current, fragment, edRef.current));
      }
      return;
    }
    heading.current?.focus({ preventScroll: true });
    setFocusTarget('heading');
  };

  // Slice PW: the page width. The key is the file's id, else its NFC path; an unwritten draft has no key (AP-758); a
  // virtual Daily Note is keyed by its path until its first write (`savedId` is set only for a file on disk).
  const widthKey = savedId ?? (draft ? null : nfc(path));
  const stored = widthKey ? widths?.[widthKey] : undefined;
  // A stored value is read as `wide` or `normal` only (a hand-edited or newer ui-state.json never breaks the radios).
  const pageWidth: PageWidth = stored !== undefined ? pageWidthOf(stored) : (draft ? draftWidth ?? undefined : undefined) ?? defaultWidth;
  const chooseWidth = (w: PageWidth) => {
    if (w === pageWidth) return; // AP-760: a click on the checked value sends nothing
    if (!widthKey) { setDraftWidth(w); return; }
    onWidth?.(widthKey, w);
  };
  chooseWidthRef.current = chooseWidth;
  // The key moved to the id the first write assigned: the entry follows it (AC-5, AC-8), one `ui_state_set`.
  const prevKey = useRef<string | null>(widthKey);
  useEffect(() => {
    const from = prevKey.current;
    prevKey.current = widthKey;
    if (!widthKey || from === widthKey) return;
    if (from && widths?.[from] !== undefined && widths?.[widthKey] === undefined) onRekeyWidth?.(from, widthKey, widths[from]);
    else if (!from && draftWidth && widths?.[widthKey] === undefined) { onRekeyWidth?.(null, widthKey, draftWidth); setDraftWidth(null); }
  }, [widthKey]);

  // ------------------------------------------------------------------ slice OL: the outline source (v1-outline §3.3)
  // The editor's outline is refreshed REFRESH_MS after the last doc-changing transaction (never during a composition),
  // the source view's on each text it shows; the read view and a page without text publish nothing (D-1619).
  const outlineKey = useRef<string | null>(widthKey);
  outlineKey.current = widthKey;
  const [outline, setOutline] = useState<OutlineSource | null>(null);
  const outlineRef = useRef(outline);
  outlineRef.current = outline;
  type Snap = { version: number; headings: OutlineHeading[]; pos: number[]; heading: boolean[]; tree: OutlineNode[]; key: string | null };
  const snap = useRef<Snap | null>(null);
  const outlineTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastKey = useRef<number | null>(null);
  const editorSource = (sn: Snap): OutlineSource => ({
    view: 'editor', key: sn.key, version: sn.version, tree: sn.tree,
    element: (i) => {
      const ed = edRef.current;
      if (!ed || sn.pos[i] === undefined) return null;
      const p = ed.headingPos(sn.version, sn.pos[i]);
      return p === null ? null : (ed.view.nodeDOM(p) as HTMLElement | null);
    },
    jump: (i, _v, o) => (sn.pos[i] === undefined ? 'stale' : pane.current?.jumpToHeading(sn.version, sn.pos[i], o) ?? 'stale'),
    refocus: () => pane.current?.refocus(),
    refresh: () => refreshOutline.current(true),
  });
  const refreshOutline = useRef<(force?: boolean) => void>(() => {});
  refreshOutline.current = (force = false) => {
    if (outlineTimer.current) { clearTimeout(outlineTimer.current); outlineTimer.current = null; }
    const ed = edRef.current;
    if (!ed || live.current.loaded?.mode !== 'edit' || showSourceRef.current || gone) return;
    if (!force && (isHeld() || ed.view.composing)) return;
    const o = ed.outline();
    const prev = snap.current;
    const same = !!prev && prev.key === outlineKey.current && outlineRef.current?.view === 'editor' && prev.headings.length === o.headings.length
      && prev.headings.every((h, i) => h.level === o.headings[i].level && h.text === o.headings[i].text && h.from === o.headings[i].from)
      && prev.pos.every((p, i) => p === o.pos[i]) && prev.heading.every((x, i) => x === o.heading[i]);
    if (same) return;
    const sn: Snap = { ...o, tree: outlineTree(o.headings), key: outlineKey.current };
    snap.current = sn;
    setOutline(editorSource(sn));
    // §8: the perf line of test builds, from the last printable key to the frame that paints the new rows.
    const t0 = lastKey.current;
    if (t0 !== null && probeOn()) {
      lastKey.current = null;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const ms = performance.now() - t0;
        void ipc.perfOutline(Math.max(1, Math.round(ms / (1000 / 60))), ms).catch(() => {});
      }));
    }
  };
  const scheduleOutline = useRef(() => {
    if (outlineTimer.current) clearTimeout(outlineTimer.current);
    outlineTimer.current = setTimeout(() => { outlineTimer.current = null; refreshOutline.current(false); }, REFRESH_MS);
  });
  useEffect(() => () => { if (outlineTimer.current) clearTimeout(outlineTimer.current); }, []);
  const sourceVersion = useRef(0);
  useEffect(() => {
    if (!loaded || gone) { snap.current = null; setOutline(null); return; }
    if (showSource) {
      snap.current = null;
      const text = diskText || loaded.text;
      const tree = outlineTree(outlineHeadings(text));
      const lines = tree.map((h) => 1 + (text.slice(0, h.from).match(/\n/g)?.length ?? 0));
      const el = (i: number) => (lines[i] === undefined ? null : root.current?.querySelector<HTMLElement>(`.source-line[data-line="${lines[i]}"]`) ?? null);
      sourceVersion.current++;
      setOutline({
        view: 'source', key: outlineKey.current, version: sourceVersion.current, tree, element: el,
        jump: (i) => {
          const line = el(i);
          const main = noteScroller(root.current);
          if (!line || !main) return 'stale';
          const place = () => { main.scrollTop = jumpTop(line.getBoundingClientRect().top - viewportTop(main), main.scrollTop, main.scrollHeight - main.clientHeight); };
          place();
          requestAnimationFrame(place);
          startFlash((phase) => {
            line.toggleAttribute('data-outline-flash', phase === 'on');
            line.toggleAttribute('data-outline-fade', phase === 'fade');
            if (phase === 'on') void getComputedStyle(line).backgroundColor; // resolved now: the fade is a transition from it
          });
          return 'ok';
        },
        // CP-9 (D-1636): the source view's section, without scrolling.
        refocus: () => root.current?.querySelector<HTMLElement>('.source-view')?.focus({ preventScroll: true }),
        refresh: () => {},
      });
      return;
    }
    if (loaded.mode !== 'edit') { snap.current = null; setOutline(null); return; }
    // A save (a new `loaded`) or a width change refreshes like typing does: a test hold (D-1644) or IME composition
    // keeps the shown outline; a new note, or leaving the source view, always gets its outline at once.
    refreshOutline.current(!snap.current || snap.current.key !== outlineKey.current || outlineRef.current?.view !== 'editor');
  }, [loaded, showSource, diskText, gone, widthKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { publishOutline(outline); }, [outline]);
  useEffect(() => () => { if (getOutline() === outlineRef.current) publishOutline(null); }, []);
  useEffect(() => {
    const main = noteScroller(root.current);
    if (!outline || !main) return;
    const a = readingAnchor.current;
    if (a && a.view !== outline.view) {
      readingAnchor.current = null;
      const el = rendered(outline.element(a.i));
      if (el) main.scrollTop += el.getBoundingClientRect().top - main.getBoundingClientRect().top - a.top;
    }
    return trackCurrent(main, outline, root.current?.querySelector('.note-column') ?? null);
  }, [outline]);
  // §8: the time of the last printable key (test builds with the latency probe).
  const probeOn = () => {
    const w = window as { __TEGG_TEST__?: { latencyProbe?: boolean }; __TEGG_TEST_MODE__?: boolean };
    return !!w.__TEGG_TEST__?.latencyProbe || !!w.__TEGG_TEST_MODE__;
  };
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => { if (probeOn() && !e.metaKey && !e.ctrlKey && e.key.length === 1) lastKey.current = performance.now(); };
    el.addEventListener('keydown', onKey, true);
    return () => el.removeEventListener('keydown', onKey, true);
  }, [!!loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  if (gone) {
    datesNow.current = null;
    // Slice OL (FR-EDT-11 AC-18): a page that shows no note text has no editor; its test hook goes with it.
    const w = window as { __TEGG_TEST__?: { editor?: unknown } };
    if (w.__TEGG_TEST__?.editor && edHook.current === w.__TEGG_TEST__.editor) delete w.__TEGG_TEST__.editor;
    return (
      <div className="note-column">
        <PageHeading ref={heading} tabIndex={-1} className="note-title sr-only">{t('note.gone')}</PageHeading>
        <p role="status" aria-label={t('note.gone')} className="note-gone">{t('note.gone')}</p>
      </div>
    );
  }
  if (!loaded) return null;
  const meta = noteMeta(path, diskText || loaded.text);
  const editable = loaded.mode === 'edit';
  const phone = isPhone();
  const phoneDraft = phone && !!draft && !draftDone && editable && !showSource;
  const warning = loaded.mode === 'invalidFrontmatter' ? frontmatterWarning(parse(loaded.text.replace(/^﻿/, ''))) : null;
  // D-421: the Save state covers every file of the page (host and editable embeds).
  const embedState = embeds.saveState();
  const RANK: Record<string, number> = { saved: 0, saving: 1, failed: 2, conflict: 3 };
  const shownState = save.state === 'readOnly' ? save.state : (RANK[embedState] ?? 0) > (RANK[save.state] ?? 0) ? embedState : save.state;
  const saveText = t(`save.${shownState}`);
  // Slice AND-3 (§7.3): the phone's Save state in the app bar; Saved and Saving… as an icon with hidden text.
  const quiet = shownState === 'saved' || shownState === 'saving';
  const saveStatus = (
    <span role="status" aria-live="polite" aria-label={t('save.label')} className={`save-state ${shownState}`}>
      {shownState === 'saved' && <Icon name="check" size={phone && tabsOn ? 20 : 16} />}
      {shownState === 'saving' && <span className="save-dot" aria-hidden="true" />}
      <span className={quiet ? 'sr-only visually-hidden' : undefined}>{saveText}</span>
    </span>
  );
  // 3D: the type in effect (FR-TYP-13): the panel's frontmatter in the editor, else the file.
  const fmDoc = parse(editable ? head : (diskText || loaded.text));
  const fmData = fmDoc.frontmatter?.data ?? {};
  // Slice NH (RA37): the tags row under the title and the dates of the `⋯` menu.
  const unsaved = !!daily?.virtual || (!!draft && !draftDone);
  const header = fmData as Record<string, unknown>;
  datesNow.current = unsaved ? null : { created: header.created, modified: header.modified };
  // D-3311: on the phone a new object has no row until its first save, where its title gets fixed (D-2503).
  const noteTags = showSource || daily?.virtual || (phone && unsaved) ? null : (
    <NoteTags apiRef={tagsApi} raw={header.tags} editable={editable && !merge && !deleted && !moving} onTag={onTag}
      onValue={(v) => commit((d) => setValue(d, 'tags', v))} onBack={phone ? undefined : () => heading.current?.focus()}
      onNext={phone ? undefined : () => { if (!panelApi.current) return false; panelApi.current.focusFirst(); return true; }} />
  );
  const typed = typeOfValue(types, (fmData as Record<string, unknown>).type);
  const chipType = typed.single ? typed.type : pageFallback(types);
  const chipKey = typed.single ? typed.key : 'page';
  // 4E-1 (D-804, ms4-jobs §14.7): a type change is a `type-move` job: the core's R101 plan, the mapping dialog when a
  // property needs an answer, then the move. Templates and unsaved drafts keep the in-place change (D-829, D-520).
  const changeType = async (key: string) => {
    const p = live.current.path;
    // FR-VLT-05 AC-4: the new type's own draft; one with text (its first save failed) keeps it and only changes its type.
    if (isDraft() && onDraftType && !edRef.current?.historyDepth()) { onDraftType(key); return; }
    if (isDraft()) {
      // D-3341: its review state follows the type, as in a type move.
      const reviews = types.find((x) => x.key === key)?.review;
      commit((d) => {
        const next = parse(setValue(d, 'type', key));
        const has = (next.frontmatter?.data as Record<string, unknown> | undefined)?.review !== undefined;
        return reviews === 'off' ? (has ? removeAttribute(next, 'review') : next.text) : has ? next.text : setValue(next, 'review', 'unreviewed');
      });
      return;
    }
    if (p.startsWith('_templates/')) { commit((d) => setValue(d, 'type', key)); return; }
    const plan = await ipc.typeMovePlan([p], key).catch(() => null);
    if (!plan) { setMoveError(t('typeMove.failed')); return; } // never a silent in-place change (QA 4E-1)
    const toName = types.find((x) => x.key === key)?.name ?? key;
    if (plan.needsDialog) setMapping({ plan: { rows: plan.rows, needsDialog: true }, names: {}, key, toName });
    else void startMove(key, toName, []);
  };
  changeTypeRef.current = changeType;
  /** D-3605 (FR-VLT-05 AC-19): the unsaved draft's type button on the phone. Nothing is written by opening the sheet or by
   *  a choice; closed without one, the caret is in `Title` again. */
  const chooseDraftType = () => {
    const s = saver.current;
    if (!s || !isDraft()) return;
    // Text typed a moment ago is on its way to its first write, which fixes the type (D-2007): save it, don't offer.
    if (s.state === 'saving' || s.busy) { void flush(); return; }
    const toTitle = (tries = 0) => {
      const tf = titleEl.current;
      if (!isDraft() || !tf?.isConnected) return;
      if (tf.closest('[inert]')) { if (tries < 30) requestAnimationFrame(() => toTitle(tries + 1)); return; } // the sheet is still closing
      caretToTitleEnd(tf);
      void ipc.androidIme(true).catch(() => {});
    };
    const done = () => { choosingType.current = false; setTimeout(() => toTitle(), 0); };
    choosingType.current = chooseType((key) => {
      if (!choosingType.current) return;
      // The first write is on its way (a retry of a failed one): the type is fixed with it.
      if (saver.current?.busy) { choosingType.current = false; return; }
      if (key === chipKey) { done(); return; }
      choosingType.current = false;
      const kept = s.state === 'failed'; // a draft whose first save failed can change its type in place, on this page
      void changeType(key);
      if (kept) setTimeout(() => toTitle(), 0);
    }, { current: chipKey, onClose: () => { if (choosingType.current) done(); } });
  };
  const startMove = async (key: string, toName: string, map: { from: string; to: string }[]) => {
    const p = live.current.path;
    const sv = saver.current;
    commitPhoneProperty();
    await sv?.flush();
    sv?.hold(); // ms4-jobs §9: no write to the old path while the job moves the note
    // Nothing is typed while the job moves the note: its text would carry the old frontmatter (QA 4E-1).
    const tiptap = edRef.current?.editor;
    tiptap?.setEditable(false);
    setMoving(true);
    let ended = false;
    const unblock = () => {
      if (ended) return;
      ended = true;
      movingDone.current = null;
      setMoving(false);
      if (!mergeOpen.current) tiptap?.setEditable(true); // the merge dialog keeps the editor read-only (FR-SYN-03 AC-13)
    };
    const reload = async () => {
      // The type changed in place (the note was already in its new type's folder): the editor takes the new bytes.
      const n = await ipc.noteRead(p).catch(() => null);
      if (n && sv) { sv.moved(p, n.version); edRef.current?.reload(n.text); syncHead(); setDiskText(n.text); onMeta(noteMeta(p, n.text)); }
      else sv?.release();
    };
    void moveNotes([p], key, toName, map, false, (r) => {
      // N12: "nothing was written" only when nothing was; a job that wrote files lists what it skipped instead.
      if (r && r.phase !== 'done' && r.written.length === 0) setMoveError(t('typeMove.failed'));
      // A moved note is reloaded by `onMoved`, which ends the block; the timer only guards a lost event.
      if (!r?.renamed) void reload().finally(unblock);
      else { movingDone.current = unblock; setTimeout(unblock, 10_000); }
    }).catch(() => { sv?.release(); unblock(); setMoveError(t('typeMove.failed')); });
  };
  const panelType = typed.type && typed.single ? typed.type : pageFallback(types);
  // D-591, D-607: the review control at the right end of the type row (the daily header has its own, D-330).
  const reviewShown = !daily && !draft && editable && !showSource && !moving && reviewable({ path, type: chipKey, hasFrontmatter: !!fmDoc.frontmatter, review: (fmData as Record<string, unknown>).review, typeReview: (chipType as { review?: string } | undefined)?.review });
  const reviewed = reviewOf(fmData);
  // ms4-daily §14 (D-3465, D-3486, D-3495): the daily header's control follows `reviewable` too.
  const dailyReviewShown = !!daily && reviewable({ path, type: 'daily-note', hasFrontmatter: !!fmDoc.frontmatter, review: (fmData as Record<string, unknown>).review, typeReview: (chipType as { review?: string } | undefined)?.review });
  const reviewToggle = reviewShown && !isPhone() ? (
    <ReviewCheck reviewed={reviewed} onToggle={(r) => setReviewedRef.current(r)} commands={['note.markReviewed', 'note.markUnreviewed']} />
  ) : null;
  // Slice AND-3 (android-edit §20, D-2553): on the phone the editor page stays an `article` named by the note's title,
  // as AND-2's read view was, so the note is found the same way.
  const bodyFrame = (el: React.ReactElement) => (phone
    ? <article className="phone-note-body" aria-label={(daily ? daily.date : title.trim() || meta.title) || undefined}>{el}</article>
    : el);

  if (phone) {
    // Slice AND-6 (android-note-tabs §5; RA31, RA32): with tabs every panel is a `section role="tabpanel"` under the app
    // bar, the selected one shown; the Note panel holds the type chip, the title row and the body exactly as AND-3 had
    // them. Without tabs (a draft, a virtual day) the page is AND-3's, its h1 in the app bar. The Note panel is the same
    // element either way, so the editor stays mounted when the first write brings the tabs.
    const tab = noteTabs.tab;
    const name = daily ? daily.date : (title.trim() || meta.title);
    // android-sync §27.3 (D-3601): in a vault whose notes can be renamed here, the Note tab's title is a field.
    const canRename = sync?.route === 'builtIn' && sync.canRename;
    const titleEditable = canRename && editable && !daily && !showSource && !merge && !deleted && !moving && !path.startsWith('_templates/');
    const fixedDesc = editable && !daily && !canRename ? t('phone.title.fixed') : undefined;
    const panel = (k: NoteTab) => (tabsOn
      ? { role: 'tabpanel', id: `note-panel-${k}`, 'aria-labelledby': `note-tab-${k}`, hidden: tab !== k, inert: tab !== k ? true : undefined, 'data-note-panel': k }
      : { 'data-note-panel': k });
    const titleRow = (k: NoteTab) => (
      <div className="phone-title-row" data-title-line={k === 'note' ? undefined : ''}>
        {k !== 'note' && <Icon name={typeIconName(chipKey, chipType?.icon)} size={18} typeColor={colorName(chipType?.color)} />}
        <h1 ref={k === tab ? heading : undefined} tabIndex={-1} className="note-title" id={k === 'note' && editable ? titleId : undefined} aria-description={fixedDesc}>
          {k === 'note' && titleEditable ? (
            <TitleField
              elRef={(el) => { titleEl.current = el; }}
              value={title}
              label={t('editor.title')}
              enterHint
              onChange={onTitle}
              onLeave={onTitleBlur}
              onDown={() => { onTitleBlur(); pane.current?.caretToStart(); }}
            />
          ) : <span data-user-content>{name}</span>}
        </h1>
        {k !== 'note' && saveStatus}
      </div>
    );
    // §5.3: the outline the Note tab shows; the read view's headings in their order (a page the editor doesn't show).
    const readTree = tabsOn && !outline && loaded.mode !== 'edit' && !showSource ? outlineTree(outlineHeadings(diskText || loaded.text)) : null;
    const readHeadings = () => [...(root.current?.querySelectorAll<HTMLElement>('section[data-note-panel="note"] article.read-view :is(h1, h2, h3, h4, h5, h6)') ?? [])];
    const focusHeading = (el: HTMLElement | null) => {
      if (!el || !/^H[1-6]$/.test(el.tagName)) return;
      const obs = (edRef.current?.view as unknown as { domObserver?: { stop(): void; start(): void } } | undefined)?.domObserver;
      const quiet = (f: () => void) => { if (obs && el.closest('.ProseMirror')) { obs.stop(); f(); obs.start(); } else f(); };
      if (!el.hasAttribute('tabindex')) {
        quiet(() => el.setAttribute('tabindex', '-1'));
        el.addEventListener('blur', () => quiet(() => el.removeAttribute('tabindex')), { once: true });
      }
      el.focus({ preventScroll: true });
    };
    const jump = (i: number) => {
      selectTab.current('note');
      const src = outlineRef.current;
      if (src) {
        if (src.jump(i, src.version, { caret: false }) !== 'ok') { src.refresh(); return; }
        focusHeading(rendered(src.element(i)));
        return;
      }
      const el = readHeadings()[i];
      const sc = noteScroller(root.current);
      if (!el || !sc) return;
      const place = () => { sc.scrollTop = jumpTop(el.getBoundingClientRect().top - viewportTop(sc), sc.scrollTop, sc.scrollHeight - sc.clientHeight); };
      place();
      requestAnimationFrame(place);
      startFlash((phase) => {
        el.toggleAttribute('data-outline-flash', phase === 'on');
        el.toggleAttribute('data-outline-fade', phase === 'fade');
      });
      focusHeading(el);
    };
    const host = phoneTabs;
    const typeName = chipType?.name ?? chipKey;
    // FR-INB-02 AC-20 (D-3326): the review button at the right end of the title line; Save state moves beside the chip.
    const onTop = editable && !merge && !deleted && !moving && !showSource && !draft && !daily?.virtual
      && reviewable({ path, type: chipKey, hasFrontmatter: !!fmDoc.frontmatter, review: header.review, typeReview: (chipType as { review?: string } | undefined)?.review });
    return (
      <div ref={root} className={`note-root phone-note-root${tabsOn ? ' phone-tabs-root' : ''}`} data-focus-target={focusTarget ?? undefined} onKeyDownCapture={onRenameKey}>
        {merge && (
          <MergeBanner merge={{ ...merge, sync: !!merge.syncCopy }}
            onCompare={() => setMerge({ ...merge, compare: true })} onCloseCompare={() => setMerge({ ...merge, compare: false })}
            onMine={() => void keepMine()} onTheirs={keepTheirs} onBoth={() => void keepBoth()} />
        )}
        {deleted && restoreIo && (
          <div role="alert" className="save-alert">
            <span>{t('save.ioFailed')}</span>
            <button type="button" data-command="phone.deleted.restore" onClick={() => void restore()}>{t('save.tryAgain')}</button>
          </div>
        )}
        {deleted && (
          <div role="alert" className="save-alert phone-deleted" tabIndex={-1}>
            <span><strong>{t('deleted.title')}</strong> {t('deleted.body')}</span>
            <button type="button" data-command="phone.deleted.restore" onClick={() => void restore()}>{t('deleted.restore')}</button>
            <button type="button" data-command="phone.deleted.discard" onClick={discard}>{t('deleted.discard')}</button>
          </div>
        )}
        <div className="phone-note-panels">
          <section key="note" {...panel('note')} data-note-scroller={tabsOn ? '' : undefined} className="phone-note-panel">
            <div className="note-column" data-width={pageWidth}>
              {tabsOn && (
                <div className={`phone-type-row${onTop ? ' phone-type-row-review' : ''}`} data-title-line="">
                  <a href="#" className="type-chip" aria-label={t('panel.typeChip', { name: typeName })} data-command="note.openType"
                    style={{ ['--type' as string]: `var(--type-${colorName(chipType?.color)})` }}
                    onClick={(e) => { e.preventDefault(); onType(chipKey); }}>
                    <Icon name={typeIconName(chipKey, chipType?.icon)} size={13} />
                    <span data-user-content>{typeName}</span>
                  </a>
                  {/* D-3592: after Save state, or before it where it ends the line, so Save state keeps its place. */}
                  {!onTop && syncMark}
                  {saveStatus}
                  {onTop && syncMark}
                  {onTop && (
                    <ReviewCheck reviewed={reviewed} onToggle={(r) => setReviewedRef.current(r)}
                      commands={daily ? ['daily.markReviewed', 'daily.markUnreviewed'] : ['note.markReviewed', 'note.markUnreviewed']} />
                  )}
                </div>
              )}
              {daily && (
                <DailyHeader info={daily} review={reviewOf(fmData)} written={!daily.virtual && editable && dailyReviewShown}
                  onReview={(r) => setReviewedRef.current(r)} />
              )}
              {tabsOn ? titleRow('note') : phoneDraft ? (
                <PageHeading ref={heading} tabIndex={-1} className="note-title">{t('cmd.newOfType', { name: chipType?.name ?? chipKey })}</PageHeading>
              ) : (
                <PageHeading ref={heading} tabIndex={-1} className="note-title" id={editable ? titleId : undefined} aria-description={fixedDesc}>
                  <span data-user-content>{name}</span>
                </PageHeading>
              )}
              {phoneDraft && (
                <div className="phone-type-row phone-draft-type-row">
                  <button type="button" className="type-chip phone-draft-type" aria-haspopup="dialog" aria-label={t('capture.type', { name: typeName })}
                    data-command="phone.draft.type" style={{ ['--type' as string]: `var(--type-${colorName(chipType?.color)})` }}
                    onMouseDown={(e) => e.preventDefault()} onClick={chooseDraftType}>
                    <Icon name={typeIconName(chipKey, chipType?.icon)} size={13} />
                    <span data-user-content>{typeName}</span>
                    <Icon name="chevron-down" size={13} />
                  </button>
                </div>
              )}
              {phoneDraft && (
                <div className="note-title-row phone-draft-title">
                  <TitleField
                    id={titleId}
                    elRef={(el) => { titleEl.current = el; }}
                    value={title}
                    label={t('editor.title')}
                    enterHint
                    onChange={onTitle}
                    onLeave={onTitleBlur}
                    onDown={commitDraftTitle}
                  />
                </div>
              )}
              {noteTags}
              {(chipKey === 'image' || chipKey === 'pdf') && !draft && (
                <MediaObjectView path={path} type={chipKey} title={meta.title} data={fmData as Record<string, unknown>} />
              )}
              {draft && saver.current?.create !== null && !daily && <p role="status" className="daily-virtual">{t('newObject.notSaved')}</p>}
              {loaded.mode === 'utf8' && (
                <div role="alert" className="fm-warning"><strong>{t('readOnly.utf8')}</strong> {t('readOnly.utf8Body')}</div>
              )}
              {loaded.mode === 'editorFailed' && <div role="alert" className="fm-warning">{t('readOnly.editorFailed')}</div>}
              <PageAlerts />
              {path.startsWith('.trash/') && (
                <div role="status" className="banner trash-banner">
                  <span>{t('trash.readOnly')}</span>
                  <button type="button" onClick={() => { void ipc.trashRestore(path).then((m) => { const to = m[0]?.to; if (to) onOpen(to); }, () => {}); }}>{t('cmd.trashRestore')}</button>
                </div>
              )}
              {save.state === 'failed' && save.failure === 'io' && (
                <div role="alert" className="save-alert">
                  <span>{t('save.ioFailed')}</span>
                  <button type="button" onClick={() => saver.current?.retryNow()}>{t('save.tryAgain')}</button>
                </div>
              )}
              {save.state === 'failed' && save.failure === 'verify' && (
                <div role="alert" className="save-alert">
                  <span>{t('save.verifyFailed')}</span>
                  <button type="button" onClick={() => { edRef.current?.commands.undo(); saver.current?.changed(); }}>{t('save.undo')}</button>
                </div>
              )}
              {notice && <div role="status" className="paste-notice">{notice}</div>}
              {showSource && <SourceView text={diskText || loaded.text} warning={warning} />}
              {!showSource && loaded.mode !== 'edit' && (
                <>
                  {warning && <WarningBanner warning={warning} />}
                  {/* Slice AND-3 (android-edit §7.1; FR-FMT-12 AC-18): why a note with an NFD file name is read-only here. */}
                  {loaded.nfd && <div role="alert" className="save-alert phone-nfd">{t('phone.nfdReadOnly')}</div>}
                  <ReadView text={loaded.text} path={path} links={loaded.links} onOpen={onOpen} onTag={onTag}
                    onExternal={openUrl} onScrollInNote={(f) => scrollToFragment(root.current, f)}
                    renderEmbed={(value, line, inline) => {
                      const n = embeds.getSnapshot().tree?.embeds.find((x) => x.line === line && x.inline === inline && nfc(x.value) === nfc(value));
                      return n ? <Embed node={n} host={path} editable={false} modeDisabled={t('embed.cantEdit')} onOpen={(p, f) => onOpen(p, f)} onTag={onTag}
                        onExternal={openUrl} /> : null;
                    }} />
                </>
              )}
              {editable && (
                <div hidden={showSource}>
                  {!typed.single && <p role="status" className="type-warning">{t('panel.typeWarning')}</p>}
                  {bodyFrame(
                  <EditorPane
                    embeds={embeds}
                    apiRef={pane}
                    text={loaded.text}
                    path={path}
                    types={types}
                    labelBody={t('editor.body')}
                    onReady={onEditor}
                    onSaveNow={() => void flush({ typing: true })}
                    flush={flush}
                    daily={daily?.date ?? null}
                    describedBy={titleId}
                    onChange={() => {
                      if (saver.current && document.activeElement?.closest('.ProseMirror')) saver.current.skipTransform = false;
                      if (!(isDraft() && document.activeElement === (titleEl.current ?? heading.current))) saver.current?.changed(); // D-522
                      syncHead();
                    }}
                    onOpen={onOpen}
                    onTag={onTag}
                    onExternal={openUrl}
                    onImagePaste={() => { setNotice(t('phone.imagesLater')); setTimeout(() => setNotice(null), 4000); }}
                    onFailedLoad={() => { setLoaded((l) => (l ? { ...l, mode: 'editorFailed' } : l)); setSave({ state: 'readOnly', failure: null }); }}
                  />)}
                </div>
              )}
              {daily && <ContextSections date={daily.date} onOpen={(p) => onOpen(p)} />}
            </div>
          </section>
          {tabsOn && host && (
            <>
              <section key="properties" {...panel('properties')} className="phone-note-panel phone-properties-panel">
                {titleRow('properties')}
                <PropertiesTab text={editable ? (head || loaded.text) : (diskText || loaded.text)} type={panelType} types={types} path={path}
                  editable={editable && !merge && !deleted && !moving} readOnlyReason={editable ? null : readOnlyReason} reviewOnTop={onTop}
                  onCommit={commit} onOpen={(p) => onOpen(p)} onOpenSource={onOpenSource} />
              </section>
              <section key="outline" {...panel('outline')} className="phone-note-panel phone-outline-panel">
                {titleRow('outline')}
                <OutlineTab tree={outline?.tree ?? readTree} current={outline ? outlineCurrent : null} shown={tab === 'outline'} onJump={jump} />
              </section>
              <section key="links" {...panel('links')} className="phone-note-panel phone-links-panel">
                {titleRow('links')}
                <LinksTab sub={noteTabs.links} onSub={selectLinks} count={phoneLinks?.objects ?? 0} path={path} date={daily?.date} types={types}
                  data={phoneLinks} onOpen={host.onBacklinkOpen} related={tab === 'links' && noteTabs.links === 'related' ? host.related(path) : null} />
              </section>
              <section key="graph" {...panel('graph')} className="phone-note-panel phone-graph-panel">
                {titleRow('graph')}
                {tab === 'graph' && <GraphTab path={path} view={host.graph.view} onView={host.graph.onView} nav={host.graph.nav} onFullScreen={() => host.graph.fullScreen(path)} />}
              </section>
            </>
          )}
        </div>
        {tabsOn && <NoteTabsBar tab={tab} backlinks={phoneLinks?.objects ?? 0} onSelect={(k, focus) => selectTab.current(k, focus)} />}
        {!tabsOn && statusSlot && createPortal(saveStatus, statusSlot)}
      </div>
    );
  }
  return (
    <div ref={root} className="note-root" data-focus-target={focusTarget ?? undefined} onKeyDownCapture={onRenameKey}>
      {merge && phone && (
        <MergeBanner merge={{ ...merge, sync: !!merge.syncCopy }}
          onCompare={() => setMerge({ ...merge, compare: true })} onCloseCompare={() => setMerge({ ...merge, compare: false })}
          onMine={() => void keepMine()} onTheirs={keepTheirs} onBoth={() => void keepBoth()} />
      )}
      {!focusMode && !isPhone() && (
        <div className="note-toolbar" data-sticky-top role="toolbar" aria-label={t('note.toolbar')}>
          <button tabIndex={0} type="button" className="icon-button source-toggle" aria-pressed={showSource} aria-label={t(showSource ? 'note.showFormatted' : 'note.showSource')} title={t(showSource ? 'note.showFormatted' : 'note.showSource')} data-command="note.toggleSource" disabled={moving} onMouseDown={(e) => e.preventDefault()} onClick={() => void toggle()}>
            <Icon name="source" />
          </button>
          <span role="status" aria-live="polite" aria-label={t('save.label')} className={`save-state ${shownState}`}>
            {shownState === 'saved' && <Icon name="check" size={14} />}
            <span>{saveText}</span>
          </span>
          <span className="spacer" />
          <WidthSwitch value={pageWidth} onChange={chooseWidth} commands="note.width" keepFocus />
          <button tabIndex={0} type="button" className="icon-button" aria-label={t('frame.focusMode')} data-command="view.toggleFocus" onClick={onFocus}>
            <Icon name="focus" />
          </button>
          <button tabIndex={0} type="button" className="icon-button" aria-label={t('cmd.toggleRightPanel')} data-command="view.toggleRightPanel" onClick={onTogglePanel}>
            <Icon name="panel" />
          </button>
        </div>
      )}
      <div className="note-column" data-width={pageWidth}>
        {!isPhone() && <div className="note-type-row">
          <TypeChip dates={datesNow.current} apiRef={chipApi} type={chipType} typeKey={chipKey} types={types} readOnly={!editable || showSource || moving}
            pin={{ request: daily?.virtual || draft ? 'unsaved' : { kind: 'object', path: path.normalize('NFC') }, label: title || (daily?.date ?? path.split('/').pop()!.replace(/\.md$/, '')) }}
            canExport={!phone && !path.startsWith('.trash/') && (daily?.virtual || draft ? 'unsaved' : true)}
            onChange={(key) => { void changeType(key); }} onOpenType={onType} />
          {moveError && <span className="warning-text" role="alert">{moveError}</span>}
          {mapping && (
            <ChangeTypeDialog plan={mapping.plan} fromName={chipType?.name ?? chipKey} toName={mapping.toName} targetNames={mapping.names}
              targets={types.filter((x) => !['daily-note', 'tag', 'image', 'pdf', chipKey].includes(x.key)).map((x) => ({ key: x.key, name: x.name }))}
              onTarget={(k) => { setMapping(null); void changeType(k); }}
              onCancel={() => setMapping(null)}
              onConfirm={(m) => { const x = mapping; setMapping(null); void startMove(x.key, x.toName, m); }} />
          )}
          {reviewToggle && <span className="spacer" />}
          {reviewToggle}
        </div>}
        {daily && (
          <DailyHeader info={daily} review={reviewOf(fmData)} written={!daily.virtual && editable && dailyReviewShown}
            onReview={(r) => setReviewedRef.current(r)} />
        )}
        {phone ? (
          // Slice AND-3 (android-edit §7.2; FR-EDT-01 AC-18, D-2503): the app bar's h1 is fixed once a file exists; a
          // draft's h1 reads `New <Type>` and its `Title` field comes first in `main`.
          <>
            {phoneDraft ? (
              <PageHeading ref={heading} tabIndex={-1} className="note-title">{t('cmd.newOfType', { name: chipType?.name ?? chipKey })}</PageHeading>
            ) : (
              <PageHeading ref={heading} tabIndex={-1} className="note-title" id={editable ? titleId : undefined}
                aria-description={editable && !daily ? t('phone.title.fixed') : undefined}>
                <span data-user-content>{daily ? daily.date : (title.trim() || meta.title)}</span>
              </PageHeading>
            )}
            {phoneDraft && (
              <div className="note-title-row phone-draft-title">
                <TitleField
                  id={titleId}
                  elRef={(el) => { titleEl.current = el; }}
                  value={title}
                  label={t('editor.title')}
                  enterHint
                  onChange={onTitle}
                  onLeave={onTitleBlur}
                  onDown={commitDraftTitle}
                />
              </div>
            )}
          </>
        ) : daily ? (
          <PageHeading className="note-title">
            <span ref={(el) => { (heading as React.MutableRefObject<HTMLElement | null>).current = el; }} id={titleId}
              role="textbox" aria-label={t('editor.title')} aria-readonly="true" aria-description={t('daily.titleReadonly')} aria-level={1}
              tabIndex={-1} className="title-field readonly" data-user-content
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); pane.current?.focus(); } else if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete') e.preventDefault(); }}>
              {daily.date}
            </span>
          </PageHeading>
        ) : editable && !showSource && !moving ? (
          <div className="note-title-row">
          <PageHeading className="note-title" aria-label={title.trim() || undefined}>
            <TitleField
              id={titleId}
              elRef={(el) => { (heading as React.MutableRefObject<HTMLElement | null>).current = el; titleEl.current = el; }}
              value={title}
              label={t('editor.title')}
              onChange={onTitle}
              onLeave={onTitleBlur}
              onDown={() => { onTitleBlur(); pane.current?.focus(); }}
              onTab={() => { onTitleBlur(); if (tagsApi.current?.focusFirst()) return; panelApi.current?.focusFirst(); }}
            />
          </PageHeading>
          </div>
        ) : (
          <PageHeading ref={heading} tabIndex={-1} className="note-title">
            <span data-user-content>{meta.title}</span>
          </PageHeading>
        )}
        {noteTags}
        {(chipKey === 'image' || chipKey === 'pdf') && !draft && (
          <MediaObjectView path={path} type={chipKey} title={meta.title} data={fmData as Record<string, unknown>} />
        )}
        {draft && saver.current?.create !== null && !daily && <p role="status" className="daily-virtual">{t('newObject.notSaved')}</p>}
        {loaded.mode === 'utf8' && (
          <div role="alert" className="fm-warning"><strong>{t('readOnly.utf8')}</strong> {t('readOnly.utf8Body')}</div>
        )}
        {loaded.mode === 'editorFailed' && <div role="alert" className="fm-warning">{t('readOnly.editorFailed')}</div>}
        <PageAlerts />
        {path.startsWith('.trash/') && (
          <div role="status" className="banner trash-banner">
            <span>{t('trash.readOnly')}</span>
            <button type="button" onClick={() => { void ipc.trashRestore(path).then((m) => { const to = m[0]?.to; if (to) onOpen(to); }, () => {}); }}>{t('cmd.trashRestore')}</button>
          </div>
        )}
        {save.state === 'failed' && save.failure === 'io' && (
          <div role="alert" className="save-alert">
            <span>{t('save.ioFailed')}</span>
            <button type="button" onClick={() => saver.current?.retryNow()}>{t('save.tryAgain')}</button>
          </div>
        )}
        {save.state === 'failed' && save.failure === 'verify' && (
          <div role="alert" className="save-alert">
            <span>{t('save.verifyFailed')}</span>
            <button type="button" onClick={() => { edRef.current?.commands.undo(); saver.current?.changed(); }}>{t('save.undo')}</button>
          </div>
        )}
        {deleted && restoreIo && (
          <div role="alert" className="save-alert">
            <span>{t('save.ioFailed')}</span>
            <button type="button" data-command="phone.deleted.restore" onClick={() => void restore()}>{t('save.tryAgain')}</button>
          </div>
        )}
        {deleted && (
          <div role="alert" className={`save-alert ${phone ? 'phone-deleted' : ''}`} tabIndex={phone ? -1 : undefined}>
            <span><strong>{t('deleted.title')}</strong> {t('deleted.body')}</span>
            <button type="button" data-command={phone ? 'phone.deleted.restore' : undefined} onClick={() => void restore()}>{t('deleted.restore')}</button>
            <button type="button" data-command={phone ? 'phone.deleted.discard' : undefined} onClick={discard}>{t('deleted.discard')}</button>
          </div>
        )}
        {notice && <div role="status" className="paste-notice">{notice}</div>}
        {showSource && <SourceView text={diskText || loaded.text} warning={warning} />}
        {!showSource && loaded.mode !== 'edit' && (
          <>
            {warning && <WarningBanner warning={warning} />}
            {/* Slice AND-3 (android-edit §7.1; FR-FMT-12 AC-18): why a note with an NFD file name is read-only here. */}
            {isPhone() && loaded.nfd && <div role="alert" className="save-alert phone-nfd">{t('phone.nfdReadOnly')}</div>}
            <Properties text={loaded.text} links={loaded.links} onOpen={(p: string) => onOpen(p)} onTag={onTag} />
            <ReadView text={loaded.text} path={path} links={loaded.links} onOpen={onOpen} onTag={onTag}
              onExternal={openUrl} onScrollInNote={(f) => scrollToFragment(root.current, f)}
              renderEmbed={(value, line, inline) => {
                const n = embeds.getSnapshot().tree?.embeds.find((x) => x.line === line && x.inline === inline && nfc(x.value) === nfc(value));
                return n ? <Embed node={n} host={path} editable={false} modeDisabled={t('embed.cantEdit')} onOpen={(p, f) => onOpen(p, f)} onTag={onTag}
                  onExternal={openUrl} /> : null;
              }} />
          </>
        )}
        {editable && (
          <div hidden={showSource}>
            {!typed.single && <p role="status" className="type-warning">{t('panel.typeWarning')}</p>}
            {!phone && <AttributePanel apiRef={panelApi} text={head} type={panelType} types={types} path={path} editable={!merge && !deleted && !moving}
              otherOpen={otherOpen} onToggleOther={() => onToggleOther?.()} onCommit={commit} onOpen={(p) => onOpen(p)} onOpenSource={onOpenSource}
              onLeaveLast={() => pane.current?.focus()} />}
            {bodyFrame(
            <EditorPane
              embeds={embeds}
              apiRef={pane}
              text={loaded.text}
              path={path}
              types={types}
              labelBody={t('editor.body')}
              onReady={onEditor}
              onSaveNow={() => void flush({ typing: true })}
              flush={flush}
              daily={daily?.date ?? null}
              describedBy={titleId}
              onChange={() => {
                if (saver.current && document.activeElement?.closest('.ProseMirror')) saver.current.skipTransform = false;
                if (!(isDraft() && document.activeElement === (titleEl.current ?? heading.current))) saver.current?.changed(); // D-522
                syncHead();
              }}
              onOpen={onOpen}
              onTag={onTag}
              onExternal={openUrl}
              onImagePaste={() => { setNotice(t(phone ? 'phone.imagesLater' : 'paste.images')); setTimeout(() => setNotice(null), 4000); }}
              onFailedLoad={() => { setLoaded((l) => (l ? { ...l, mode: 'editorFailed' } : l)); setSave({ state: 'readOnly', failure: null }); }}
            />)}
          </div>
        )}
        {daily && <ContextSections date={daily.date} onOpen={(p) => onOpen(p)} />}
      </div>
      {phone && statusSlot && createPortal(saveStatus, statusSlot)}
      {merge && !phone && (
        <MergeDialog merge={merge}
          onCompare={() => setMerge({ ...merge, compare: true })}
          onMine={() => void keepMine()} onTheirs={keepTheirs} onBoth={() => void keepBoth()} />
      )}
    </div>
  );
}

/** The title as editable plain text (FR-EDT-01 AC-10, D-173): it is what the page heading shows, gets the focus after
 *  navigation (D-130) and writes only `title:` (the file name changes with renames in MS4). ⏎, ↓ and Tab go to the body. */
function TitleField({ id, elRef, value, label, onChange, onLeave, onDown, onTab, enterHint = false }: {
  id?: string;
  /** Slice AND-3 (android-edit §7.2): the phone's draft title: `enterkeyhint="next"`, and Enter from the keyboard's
   *  `beforeinput` (key 229) commits it like the Enter key. */
  enterHint?: boolean;
  elRef: (el: HTMLElement | null) => void;
  value: string;
  label: string;
  onChange: (v: string) => void;
  onLeave: (to?: HTMLElement | null) => void;
  onDown: () => void;
  /** Tab: the first property, else the body (FR-EDT-07 AC-10; no description subtitle, D-313). */
  onTab?: () => void;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && el.textContent !== value) el.textContent = value;
  }, [value]);
  const down = useRef(onDown);
  down.current = onDown;
  useEffect(() => {
    const el = ref.current;
    if (!enterHint || !el) return undefined;
    const before = (e: InputEvent) => {
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); down.current(); }
    };
    el.addEventListener('beforeinput', before);
    return () => el.removeEventListener('beforeinput', before);
  }, [enterHint]);
  return (
    <span
      ref={(el) => { ref.current = el; elRef(el); }}
      id={id} role="textbox" aria-label={label} tabIndex={-1} className="title-field" data-user-content
      data-placeholder={t('newObject.untitled')} aria-placeholder={t('newObject.untitled')}
      contentEditable="plaintext-only" suppressContentEditableWarning spellCheck={false} autoCorrect="off"
      enterKeyHint={enterHint ? 'next' : undefined}
      onInput={(e) => onChange((e.currentTarget.textContent ?? '').replace(/\n/g, ' '))}
      onBlur={(e) => onLeave(e.relatedTarget as HTMLElement | null)}
      // An accessibility press (VoiceOver, UI automation) clicks without focusing the field: focus it, caret at the end.
      onClick={(e) => {
        const el = e.currentTarget;
        if (document.activeElement === el) return;
        el.focus();
        const r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(r);
      }}
      onPaste={(e) => {
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain').replace(/\s*\n\s*/g, ' ');
        document.execCommand('insertText', false, text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Tab' && !e.shiftKey && onTab) { e.preventDefault(); onTab(); return; }
        if (e.key === 'Enter' || e.key === 'ArrowDown' || (e.key === 'Tab' && !e.shiftKey)) { e.preventDefault(); onDown(); }
      }}
    />
  );
}

/** The merge dialog (FR-SYN-03 AC-13); an embed's dialog names its note as the description (FR-EMB-03 AC-3). */
export function MergeDialog({ merge, onCompare, onMine, onTheirs, onBoth, description }: { merge: Merge; onCompare: () => void; onMine: () => void; onTheirs: () => void; onBoth: () => void; description?: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    ref.current?.querySelector<HTMLElement>('button')?.focus();
  }, []);
  return (
    <div className="dialog-backdrop">
      <div ref={ref} role="dialog" aria-modal="true" aria-label={t('mergeNote.title')} aria-description={description} className="dialog merge-dialog"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') e.preventDefault(); // Esc doesn't close it (D-176)
          if (e.key === 'Tab') {
            const bs = [...(ref.current?.querySelectorAll<HTMLElement>('button') ?? [])];
            const i = bs.indexOf(document.activeElement as HTMLElement);
            e.preventDefault();
            bs[(i + (e.shiftKey ? -1 : 1) + bs.length) % bs.length]?.focus();
          }
        }}>
        <h2>{t('mergeNote.title')}</h2>
        <p>{t('merge.body')}</p>
        {merge.compare && <Compare left={merge.mine} right={merge.theirs} leftLabel={t('compare.mine')} rightLabel={t('compare.theirs')} />}
        <div className="dialog-buttons">
          <button type="button" onClick={onMine}>{t('merge.keepMine')}</button>
          <button type="button" onClick={onTheirs}>{t('merge.keepTheirs')}</button>
          <button type="button" onClick={onBoth}>{t('merge.keepBoth')}</button>
          {!merge.compare && <button type="button" onClick={onCompare}>{t('merge.compare')}</button>}
        </div>
      </div>
    </div>
  );
}
