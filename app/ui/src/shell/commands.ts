// The command registry (FR-UX-03, docs/contracts/ms3-shell.md §3.3, §10). Every action of the frame is a command;
// controls reference theirs with `data-command`, and one key handler runs them by shortcut.
import { DARK_THEMES, LIGHT_THEMES, THEME_CHOICES, type ThemeChoice, type ThemePair } from '../theme/apply';
import type { TableAction } from '@tegg/editor';
import { runMapCommand } from '../mindmap/active';
import { ANDROID_HIDDEN_COMMANDS } from '../ipc/android';
import { newObjectDialog } from '../edit/newObjectCommands';
import { isAndroid } from '../platform';
import { phoneCommands } from '../phone/commands';
import { isPhone } from '../phone/layout';
import { columnsRequest } from '../types/columns';
import type { TypeDefDto, VaultInfo } from '../ipc/types';
import { t } from '../i18n/catalog';
import { reviewable } from '../review';
import { focusedWallReview } from '../views/wallReviewFocus';
import { DISABLED_CONTROLS, ROUTES, SHORTCUTS, type Due } from './registry';
import type { Route } from './routes';
import { typeEntries } from './types';

export type { ThemeChoice } from '../theme/apply';

export type ShellActions = {
  go: (r: Route) => void;
  openPalette: () => void;
  /** D-760: the `search` route with the caret in its field and the query selected (⇧⌘F, the sidebar `Search`). */
  openSearch: () => void;
  newObject: (anchor?: HTMLElement | null) => void;
  toggleSidebar: () => void;
  toggleRightPanel: () => void;
  toggleFocus: () => void;
  toggleSource: () => void;
  back: () => void;
  forward: () => void;
  /** Slice PW (page-width.md, AP-756): the open note page's width; nothing off a note route. */
  setPageWidth?: (width: 'normal' | 'wide') => void;
  openChooser: (form: boolean) => void;
  /** D-219: open the n-th recent vault (1-based); nothing for the open, a missing or an absent entry. */
  openRecent: (n: number) => void;
  /** D-3609: the vault menu opens with the vaults not found removed. */
  removeMissingVaults: () => void;
  /** D-219: the folder picker, then open that folder as the vault. */
  openFolder: () => void;
  /** D-220: the standard About panel. */
  about: () => void;
  setTheme: (t: ThemeChoice) => void;
  /** D-3611: one of the two themes `system` switches between. */
  setThemePair: (p: Partial<ThemePair>) => void;
  /** Runs an R8 editor action on the note route's editor; a no-op elsewhere (editor.md R8). */
  edit?: (action: EditAction) => void;
  /** 5A-2 (FR-CNV-01 AC-5): why `Turn into object` can't run on the note now (read view, read-only, a nested editor,
   *  a template), or null. */
  convertBlocked?: () => string | null;
  /** D-3607 (tables.md §2): why the table commands can't run now (the caret isn't in a table), or null. */
  tableBlocked?: () => string | null;
  // 3D (R13, ms3-shell §14.7.2).
  newType?: () => void;
  openTypeSettings?: () => void;
  newObjectOfType?: (key: string) => void;
  changeType?: () => void;
  editProperties?: () => void;
  addStarterTypes?: () => void;
  /** Slice SM-3: the question before the vault conversion. */
  convertVault?: () => void;
  /** 4A (R16): opens the Context panel on Backlinks and focuses its first entry. */
  showBacklinks?: () => void;
  /** 4B (R17): the calendar of the open daily route (or of today), and the review toggle. */
  pickDate?: () => void;
  setReviewed?: (reviewed: boolean) => void;
  /** Slice AND-2 (android-phone §10): the phone frame's own commands (menu, sheets, map zoom, …) by id. */
  phone?: (id: string) => void;
  /** Slice AND-5a (android-graph §11.2): the phone graph page's type keys (the keyed command forms); slice GP: no presets. */
  phoneGraphStatus?: () => { types: string[] };
  /** D-1284, Q2-T §30.4: `Filter tasks` (opens `type/task` when elsewhere, focuses the current tab's `Filter Tasks…`). */
  filterTasks?: () => void;
  /** Slice Q2-T (v1-views §30.4, R202): `Restore default views`, and why it can't run now (null: it can). */
  restoreDefaultViews?: () => void;
  restoreDefaultViewsState?: () => string | null;
  /** 4C (ms4-jobs §10): undo the last rename; open the "Links not updated" list. */
  undoRename?: () => void;
  /** 4E-1 (R100, D-830): undo the last undoable job of `kind`, if it is the last undoable job. */
  undoJob?: (kind: 'type-move' | 'folder-move' | 'value-remove' | 'type-delete' | 'review-switch') => void;
  showNotUpdated?: () => void;
  /** 5B (inbox.md R62, D-578): open the capture window (`default` or `task`). */
  capture?: (kind: 'default' | 'task') => void;
  /** 4D-lite (tags.md R87): `New tag…`; a tag page command on `tag/<key>`; `Merge…` of the focused duplicate group. */
  newTag?: () => void;
  tagCommand?: (id: string) => void;
  mergeFocused?: () => void;
  /** 5B (R62): run an Inbox command on the focused card or the selection; nothing without either. */
  inboxCommand?: (id: string) => void;
  /** 5B (D-562): mark the open note reviewed or unreviewed. */
  setNoteReviewed?: (reviewed: boolean) => void;
  /** 6A (R75): move the open note, the focused card or row to the trash; why it can't, or null. */
  trashObject?: () => void;
  /** Slice EX-1: the dialog `Export note`, and why it can't open now. */
  exportNote?: () => void;
  exportBlocked?: () => string | null;
  trashBlocked?: () => string | null;
  /** 6A (R75): the Trash page's Restore and Delete permanently… on the focused row. */
  trashCommand?: (id: 'restore' | 'delete') => void;
  /** 6A (R75): the file picker, then add the files at the editor's caret. */
  addMedia?: () => void;
  /** Slice P (R106): the focused reference's or the editor chip's preview; the Object preview setting; the link at the
   *  caret's `Edit link` dialog and `Remove link`. Each does nothing without a reference or a chip (FR-UX-03 AC-19). */
  showPreview?: () => void;
  setPreviewMode?: (mode: 'click' | 'hover' | 'off') => void;
  editLink?: () => void;
  removeLink?: () => void;
  /** Slice G1 (graph.md FR-UX-03 AC-20, D-918): the full view of the current object; a graph route command. */
  openGraph?: () => void;
  graphCommand?: (id: GraphCommandId) => void;
  /** Slice G3 (R123), GP (§20.5): the shown graph's state. */
  graphStatus?: () => GraphStatus | null;
  /** Slice G2 (FR-NAV-05 AC-2, D-918): opens the Context panel on the Graph tab, focus on `Depth and filters`. */
  showLocalGraph?: () => void;
  /** Slice REL (R183, FR-NAV-05 AC-6): opens the Context panel on the Related tab, focus on the first entry (else the switch). */
  showRelated?: () => void;
  /** Slice REL (R183): flips `Show linked notes` (one `ui_state_set`); never opens the panel. */
  toggleRelatedLinked?: () => void;
  /** Slice PIN (v1-pinned §3.4, R136): the current route's pin state (null: nothing pinnable here), pin or unpin it, and
   *  move the focused pinned row; whether a pinned row has the focus (D-1395). */
  pinStatus?: () => { pinned: boolean; disabled: string | null } | null;
  pinCurrent?: () => void;
  unpinCurrent?: () => void;
  movePinned?: (dir: -1 | 1) => void;
  pinnedRowFocused?: () => boolean;
  /** Slice Q (v1-queries §4.6): the query of `query/<name>` or of the note's selected query block (null: none); whether
   *  it can be written (not unreadable, not newer). */
  queryStatus?: () => { name: string; editable: boolean } | null;
  editQuery?: () => void;
  renameQuery?: () => void;
  trashQuery?: () => void;
  /** `Insert query` (R144): the `Choose a query` picker at the editor's caret. */
  insertQuery?: () => void;
  /** `New query…` (R144): the `New query` dialog. */
  newQuery?: () => void;
  /** Whether the note's editor had the focus (before the palette opened): `Insert query` is listed only then. */
  editorFocused?: () => boolean;
  /** Slice OL (v1-outline §6; D-1675): ⌘J, `Toggle outline rail`. */
  outlineJump?: () => void;
  toggleOutlineRail?: () => void;
  /** Slice I2 (v1-import-window §4.2): shows the Import window (brings it forward, or a new one at step 0). */
  openImport?: () => void;
  /** Slice Q2 (v1-views §4.7, D-1771, D-1789): set by `TypeViews`, `QueryPage` and a selected `QueryBlock`. */
  views?: { status(): ViewsStatus | null; run(id: string): void };
  /** Slice OC (v1-cards §11): the shown type settings' `Add property` and `Reset to default` (with why they can't run),
   *  and the picker for the type icon (type settings or the type page header). */
  cards?: { add(): void; reset(): void; changeIcon(): void; addDisabled?(): string | null; resetDisabled?(): string | null };
};

/** Slice Q2 (v1-views §4.7): what the view, sort and board commands depend on. */
export type ViewsStatus = {
  /** `writable`: the type file can be written (tab changes); `viewWritable`: the shown query can be (sort, lanes);
   *  missing = `writable`. */
  typeKey: string | null; tab: string | null; writable: boolean; viewWritable?: boolean;
  /** AND-2 (D-2463): the view tabs' names on the phone ('' is `All <plural>`), each a `views.tab:<name>` command. */
  phoneTabs?: string[];
  /** Q2-T (§30.4): `taskFocused` = the focused card is a Task card (`task.complete`, `task.setStatus`). */
  board: { lanes: 'vertical' | 'horizontal'; laneOrder: boolean; cardFocused: boolean; laneFocused: boolean; taskFocused?: boolean } | null;
  sortable: boolean;
  /** Slice Q2.1 (v1-views §19.4): the shown tab's or selected block's usage (null or absent: `query/<name>`,
   *  `All <plural>`, inline blocks); `ownSort` / `ownColumns`: the usage has the key, valid or broken (D-1856). */
  usage?: { kind: 'tab' | 'block'; ownSort: boolean; ownColumns: boolean } | null;
  /** Slice Q3 (v1-views §42.4): the shown display and grouping (null or absent: an inline block, nothing shown). */
  /** Slice GR-2 (§58.4): `value` is the shown display; `offered` the displays the place offers (missing: List, Table,
   *  Wall). */
  display?: { value: 'list' | 'table' | 'wall' | 'graph'; offered?: ('list' | 'table' | 'wall' | 'graph')[]; grouped: boolean; wall: boolean; writable: boolean; ownView: boolean; ownGroup: boolean; laneOrder: boolean; groupFocused: boolean; all: boolean } | null;
};

/** Slice G1 and G3 (v1-graph §4, §16.3): the graph route's commands, run by the shown graph page. */
export type GraphCommandId = 'depth1' | 'depth2' | 'depth3' | 'recenter';
/** Slice GP (v1-graph §20.5; D-2913): no preset state (`stored`, `modified`, `file`) any more. */
export type GraphStatus = {
  /** Slice "G3 in the panel" (D-1145): the panel graph's state (absent for the full view). */
  state?: 'noFile' | 'deleted' | 'pending' | 'noLinks' | 'ready' | null;
};

/** D-3607: every table action, in the palette's order. */
const TABLE_ACTIONS: readonly TableAction[] = [
  'addRowAbove', 'addRowBelow', 'moveRowUp', 'moveRowDown', 'duplicateRow', 'clearRow', 'deleteRow',
  'sortAscending', 'sortDescending', 'addColumnLeft', 'addColumnRight', 'moveColumnLeft', 'moveColumnRight', 'alignLeft', 'alignCenter', 'alignRight',
  'duplicateColumn', 'clearColumn', 'deleteColumn', 'appendRow', 'appendColumn',
];

export type EditAction =
  | 'undo' | 'redo' | 'bold' | 'italic' | 'strike' | 'code' | 'highlight' | 'link' | 'moveBlockUp' | 'moveBlockDown'
  | 'blockMenu' | 'selectBlock' | 'openOrToggle' | 'pastePlain' | 'saveNow' | 'embedObject' | 'openEmbed' | 'displayEmbedAs'
  | 'turnIntoTask' | 'turnIntoObject' | 'addMedia' | 'mindmapMap' | 'mindmapList' | 'mindmapLayoutRight' | 'mindmapLayoutSpider' | 'insertQuery' | `table.${TableAction}`;

export type ShellContext = {
  vault: VaultInfo | null;
  types: TypeDefDto[];
  counts: Record<string, number>;
  actions?: ShellActions;
  /** The current route (3D: R13 commands depend on it); `param` is the type key or note path. */
  route?: { id: string; param?: string; key?: string; type?: string; date?: string; path?: string | null; review?: unknown; hasFrontmatter?: boolean } | null;
  /** Slice G2 (D-1045): the right panel as drawn on the current route. */
  panel?: { open: boolean; tab: 'backlinks' | 'related' | 'graph' };
  /** Slice REL (R183): the stored `Show linked notes` choice; `related.toggleLinked`'s title follows it. */
  related?: { showLinked: boolean };
};

export type Command = {
  id: string;
  title: string;
  vars?: Record<string, string>;
  section: 'navigate' | 'create' | 'view' | 'vault' | 'app' | 'edit' | 'file';
  shortcut?: string;
  due?: Due;
  /** 5A-2 (FR-CNV-01 AC-5): why the command can't run here now, or null; listed disabled with the reason. */
  disabled?: () => string | null;
  needsVault: boolean;
  run: (ctx: ShellContext) => void | Promise<void>;
};

const shortcutOf = (id: string) => SHORTCUTS.find((s) => s.command === id)?.keys;

/** Command ids of the R3 controls (D-130), in registry order. */
export const CONTROL_COMMANDS: Record<string, string> = {
  'ctl.newTab': 'nav.newTab',
  'ctl.copyBlockLink': 'edit.copyBlockLink',
  'ctl.newTemplate': 'typeSettings.newTemplate',
  'ctl.editTemplate': 'typeSettings.editTemplate',
  'ctl.rowRecurrence': 'panel.editRecurrence',
  'ctl.font': 'settings.font',
  'ctl.fontSize': 'settings.fontSize',
  'ctl.accentColor': 'settings.accentColor',
  'settings.shortcuts.change': 'settings.changeShortcut',
  // Slice OC (v1-cards §11, D-2107): the Card section's and the property icons' controls, reached by Tab.
  'card.move': 'card.move',
  'property.icon': 'property.icon',
  'card.add': 'card.add',
  'card.reset': 'card.reset',
};

const NO_GOTO = new Set(['queries', 'query/<name>', 'tags', 'tag/<key>', 'settings/backups', 'help/shortcuts', 'tasks', 'tasks/kanban', 'chooser', 'type/<type>', 'type-settings/<type>', 'note/<path>', 'new/<type>', 'broken-links', 'duplicate-titles', 'today', 'daily/YYYY-MM-DD', 'graph/<path>', 'graph']);
const gotoKey = (id: string) => `cmd.goto.${id.replace(/^settings\//, 'settings.').replace(/-(\w)/g, (_, c: string) => c.toUpperCase())}`;

export function commands(ctx: ShellContext): Command[] {
  const a = (ctx2: ShellContext) => ctx2.actions;
  const list: Command[] = [
    { id: 'app.palette', title: 'cmd.palette', section: 'app', shortcut: '⌘K', needsVault: false, run: (c) => a(c)?.openPalette() },
    { id: 'nav.back', title: 'cmd.goBack', section: 'navigate', shortcut: shortcutOf('nav.back'), needsVault: true, run: (c) => a(c)?.back() },
    { id: 'nav.forward', title: 'cmd.goForward', section: 'navigate', shortcut: shortcutOf('nav.forward'), needsVault: true, run: (c) => a(c)?.forward() },
    { id: 'object.new', title: 'cmd.newObjectPick', section: 'create', shortcut: shortcutOf('object.new'), needsVault: true, run: (c) => a(c)?.newObject() },
    { id: 'help.shortcuts', title: 'cmd.keyboardShortcuts', section: 'app', shortcut: shortcutOf('help.shortcuts'), needsVault: false, run: (c) => a(c)?.go({ id: 'help/shortcuts' }) },
  ];
  for (const r of ROUTES) {
    if (NO_GOTO.has(r.id)) continue;
    const id = `goto.${r.id}`;
    list.push({ id, title: gotoKey(r.id), section: 'navigate', shortcut: shortcutOf(id), needsVault: r.id !== 'settings/appearance', run: (c) => (r.id === 'search' ? a(c)?.openSearch() : a(c)?.go({ id: r.id })) });
  }
  for (const e of typeEntries(ctx.types, ctx.counts)) {
    list.push({ id: `goto.type:${e.key}`, title: 'cmd.gotoType', vars: { plural: e.plural }, section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'type/<type>', param: e.key }) });
  }
  list.push(
    { id: 'view.toggleSidebar', title: 'cmd.toggleSidebar', section: 'view', shortcut: shortcutOf('view.toggleSidebar'), needsVault: true, run: (c) => a(c)?.toggleSidebar() },
    { id: 'view.toggleRightPanel', title: 'cmd.toggleRightPanel', section: 'view', shortcut: shortcutOf('view.toggleRightPanel'), needsVault: true, run: (c) => a(c)?.toggleRightPanel() },
    { id: 'view.toggleFocus', title: 'cmd.toggleFocus', section: 'view', shortcut: shortcutOf('view.toggleFocus'), needsVault: true, run: (c) => a(c)?.toggleFocus() },
    { id: 'note.toggleSource', title: 'cmd.toggleSource', section: 'view', shortcut: shortcutOf('note.toggleSource'), needsVault: true, run: (c) => a(c)?.toggleSource() },
    { id: 'vault.open', title: 'cmd.openVault', section: 'vault', needsVault: false, run: (c) => a(c)?.openChooser(false) },
    { id: 'vault.create', title: 'cmd.createVault', section: 'vault', needsVault: false, run: (c) => a(c)?.openChooser(true) },
    { id: 'vault.openFolder', title: 'cmd.openFolderAsVault', section: 'vault', needsVault: true, run: (c) => a(c)?.openFolder() },
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n): Command => ({ id: `vault.recent.${n}`, title: `cmd.openRecentVault${n}`, section: 'vault', shortcut: shortcutOf(`vault.recent.${n}`), needsVault: true, run: (c) => a(c)?.openRecent(n) })),
    { id: 'vault.removeMissing', title: 'cmd.removeMissingVaults', section: 'vault', needsVault: true, run: (c) => a(c)?.removeMissingVaults() },
    { id: 'app.about', title: 'cmd.about', section: 'app', needsVault: false, run: (c) => a(c)?.about() },
    // Slice I2 (R154, D-1531, D-137): `File › Import…`, also with no vault open.
    { id: 'import.open', title: 'cmd.import', section: 'file', needsVault: false, run: (c) => a(c)?.openImport?.() },
    ...THEME_CHOICES.map((x): Command => ({ id: `theme.${x}`, title: `cmd.theme.${x}`, section: 'app', needsVault: false, run: (c) => a(c)?.setTheme(x) })),
    ...LIGHT_THEMES.map((x): Command => ({ id: `theme.whenLight.${x}`, title: `cmd.theme.whenLight.${x}`, section: 'app', needsVault: false, run: (c) => a(c)?.setThemePair({ light: x }) })),
    ...DARK_THEMES.map((x): Command => ({ id: `theme.whenDark.${x}`, title: `cmd.theme.whenDark.${x}`, section: 'app', needsVault: false, run: (c) => a(c)?.setThemePair({ dark: x }) })),
  );
  // Slice PW (page-width.md FR-UX-03 AC-17, AP-756): on note routes only, no shortcut.
  if (ctx.route?.id === 'note/<path>' || ctx.route?.id === 'daily/YYYY-MM-DD' || ctx.route?.id === 'new/<type>') {
    list.push(
      { id: 'note.width.normal', title: 'cmd.width.normal', section: 'view', needsVault: true, run: (c) => a(c)?.setPageWidth?.('normal') },
      { id: 'note.width.wide', title: 'cmd.width.wide', section: 'view', needsVault: true, run: (c) => a(c)?.setPageWidth?.('wide') },
    );
  }
  // 4C (ms4-jobs §10, FR-UX-03).
  list.push(
    { id: 'job.undoRename', title: 'cmd.undoRename', section: 'edit', needsVault: true, run: (c) => a(c)?.undoRename?.() },
    { id: 'job.showNotUpdated', title: 'cmd.showNotUpdated', section: 'view', needsVault: true, run: (c) => a(c)?.showNotUpdated?.() },
    // 4E-1 (R100, D-830): always listed; each runs only while a job of its kind is the last undoable one.
    { id: 'job.undo.typeChange', title: 'cmd.undoTypeChange', section: 'edit', needsVault: true, run: (c) => a(c)?.undoJob?.('type-move') },
    { id: 'job.undo.move', title: 'cmd.undoMove', section: 'edit', needsVault: true, run: (c) => a(c)?.undoJob?.('folder-move') },
    { id: 'job.undo.valueRemove', title: 'cmd.undoValueRemove', section: 'edit', needsVault: true, run: (c) => a(c)?.undoJob?.('value-remove') },
    { id: 'job.undo.typeDelete', title: 'cmd.undoTypeDelete', section: 'edit', needsVault: true, run: (c) => a(c)?.undoJob?.('type-delete') },
    { id: 'job.undo.reviewSwitch', title: 'cmd.undoReviewSwitch', section: 'edit', needsVault: true, run: (c) => a(c)?.undoJob?.('review-switch') },
  );
  // R207 (Q2-T, v1-views §30.4; D-1771, D-1905, D-1922): palette only, no shortcut. The Tasks page is `type/task`;
  // the card commands run on the focused Task card of any board through the shown views (one write queue, §26).
  const taskType = ctx.types.find((x) => x.key.normalize('NFC') === 'task') as (typeof ctx.types)[number] & { views?: string[] | null } | undefined;
  const taskViews = (taskType?.views ?? []).map((n) => n.normalize('NFC').trim().toLowerCase());
  const goTask = (tab?: string) => (c: ShellContext) => a(c)?.go(tab === undefined ? { id: 'type/task' } : { id: 'type/task', tab });
  list.push(
    { id: 'tasks.go', title: 'cmd.goto.tasks', section: 'navigate', needsVault: true, run: goTask() },
    ...(taskViews.includes('schedule') ? [{ id: 'tasks.schedule', title: 'cmd.tasks.schedule', section: 'view', needsVault: true, run: goTask('Schedule') } as Command] : []),
    ...(taskViews.includes('kanban') ? [{ id: 'tasks.kanban', title: 'cmd.tasks.kanban', section: 'view', needsVault: true, run: goTask('Kanban') } as Command] : []),
    { id: 'tasks.search', title: 'cmd.tasks.search', section: 'navigate', needsVault: true, run: (c) => a(c)?.filterTasks?.() },
  );
  const tv = a(ctx)?.views;
  if (typeof tv?.status === 'function' && tv.status()?.board?.taskFocused) {
    list.push(
      { id: 'task.complete', title: 'cmd.task.complete', section: 'edit', needsVault: true, run: (c) => a(c)?.views?.run('task.complete') },
      { id: 'task.setStatus', title: 'cmd.task.setStatus', section: 'edit', needsVault: true, run: (c) => a(c)?.views?.run('task.setStatus') },
    );
  }
  {
    const r = ctx.route ?? null;
    const k = r ? (r.param ?? r.key ?? r.type ?? '').normalize('NFC') : '';
    const onTask = r?.id === 'type/task' || r?.id === 'type-settings/task' || ((r?.id === 'type/<type>' || r?.id === 'type-settings/<type>') && k === 'task');
    if (onTask) {
      list.push({ id: 'types.restoreDefaultViews', title: 'cmd.restoreDefaultViews', section: 'edit', needsVault: true,
        disabled: () => a(ctx)?.restoreDefaultViewsState?.() ?? null, run: (c) => a(c)?.restoreDefaultViews?.() });
    }
  }
  // Slice OC (cards.md R217, v1-cards §11; D-2107): palette only, no shortcut.
  {
    const r = ctx.route ?? null;
    const typeKey = !r ? '' : (r.id === 'note/<path>' ? (r.type ?? '') : r.id === 'type/<type>' || r.id === 'type-settings/<type>' ? (r.param ?? r.key ?? '') : '').normalize('NFC');
    const def = typeKey ? ctx.types.find((x) => x.key.normalize('NFC') === typeKey) : undefined;
    const onSettings = r?.id === 'type-settings/<type>';
    if (def && typeKey !== 'tag' && (onSettings || r?.id === 'type/<type>' || r?.id === 'note/<path>')) {
      list.push({ id: 'card.edit', title: 'cmd.card.edit', section: 'navigate', needsVault: true,
        run: (c) => a(c)?.go({ id: 'type-settings/<type>', param: typeKey, section: 'card', focus: 'card.add' }) });
    }
    if (def && typeKey !== 'tag' && onSettings) {
      list.push({ id: 'card.add', title: 'cmd.card.add', section: 'navigate', needsVault: true, disabled: () => a(ctx)?.cards?.addDisabled?.() ?? null, run: (c) => a(c)?.cards?.add() });
      if (def.cardDefault === false && !def.cardUnreadable) {
        list.push({ id: 'card.reset', title: 'cmd.card.reset', section: 'navigate', needsVault: true, disabled: () => a(ctx)?.cards?.resetDisabled?.() ?? null, run: (c) => a(c)?.cards?.reset() });
      }
    }
    if (def && (onSettings || r?.id === 'type/<type>')) {
      list.push({ id: 'type.changeIcon', title: 'cmd.type.changeIcon', section: 'navigate', needsVault: true, run: (c) => a(c)?.cards?.changeIcon() });
    }
  }
  // Slice PIN (R136): `Pin to sidebar` / `Unpin from sidebar` on a pinnable route (one of the two); ⌥⌘↑ / ⌥⌘↓ only while
  // a pinned row has the focus (D-1386, D-1395).
  const pin = a(ctx)?.pinStatus?.() ?? null;
  if (pin) {
    list.push(pin.pinned
      ? { id: 'sidebar.unpin', title: 'cmd.unpin', section: 'edit', needsVault: true, run: (c) => a(c)?.unpinCurrent?.() }
      : { id: 'sidebar.pin', title: 'cmd.pin', section: 'edit', needsVault: true, disabled: () => a(ctx)?.pinStatus?.()?.disabled ?? null, run: (c) => a(c)?.pinCurrent?.() });
  }
  if (a(ctx)?.pinnedRowFocused?.()) {
    list.push(
      { id: 'sidebar.pinned.moveUp', title: 'pinned.moveUp', section: 'edit', shortcut: shortcutOf('sidebar.pinned.moveUp'), needsVault: true, run: (c) => a(c)?.movePinned?.(-1) },
      { id: 'sidebar.pinned.moveDown', title: 'pinned.moveDown', section: 'edit', shortcut: shortcutOf('sidebar.pinned.moveDown'), needsVault: true, run: (c) => a(c)?.movePinned?.(1) },
    );
  }
  // 4D-lite (tags.md R87, D-234: no shortcuts): Tags, New tag and Backups everywhere; tag page commands run on
  // `tag/<key>` only (elsewhere they do nothing); Merge… on `duplicate-titles`.
  const onTag = (id: string) => (c: ShellContext) => (c.route?.id === 'tag/<key>' ? a(c)?.tagCommand?.(id) : undefined);
  list.push(
    { id: 'tags.go', title: 'cmd.tagsGo', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'tags' }) },
    { id: 'tags.new', title: 'cmd.tagsNew', section: 'create', needsVault: true, run: (c) => a(c)?.newTag?.() },
    { id: 'settings.backups', title: 'cmd.settingsBackups', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'settings/backups' }) },
  );
  if (ctx.route?.id === 'tag/<key>') {
    list.push(
      ...([
        ['tag.rename', 'cmd.tagRename', 'edit'], ['tag.delete', 'cmd.tagDelete', 'edit'], ['tag.colour', 'cmd.tagColour', 'edit'],
        ['tag.groupType', 'cmd.tagGroupType', 'view'], ['tag.groupNone', 'cmd.tagGroupNone', 'view'],
      ] as const).map(([id, title, section]): Command => ({ id, title, section, needsVault: true, run: onTag(id) })),
    );
  }
  // Slice Q (queries.md R144, v1-queries §4.6; no shortcuts): Queries and New query… everywhere with a vault; Insert query
  // on a note or daily route with the editor focused; the query commands on `query/<name>` (Edit query also on a note
  // with a selected query block).
  list.push(
    { id: 'queries.go', title: 'cmd.goQueries', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'queries' }) },
    // Slice VG (v1-graph §24.5, D-3350): no shortcut; ⇧⌘G stays the local graph.
    { id: 'graph.vault', title: 'cmd.graph.openVault', section: 'navigate', needsVault: true, run: (c) => { if (c.route?.id !== 'graph') a(c)?.go({ id: 'graph' }); } }, // R273: again while shown does nothing
    { id: 'queries.new', title: 'cmd.newQuery', section: 'create', needsVault: true, run: (c) => a(c)?.newQuery?.() },
  );
  const onNoteQ = ctx.route?.id === 'note/<path>' || ctx.route?.id === 'daily/YYYY-MM-DD';
  if (onNoteQ && a(ctx)?.insertQuery && (a(ctx)?.editorFocused?.() ?? true)) {
    list.push({ id: 'editor.insertQuery', title: 'cmd.insertQuery', section: 'edit', needsVault: true, run: (c) => a(c)?.insertQuery?.() });
  }
  const qs = a(ctx)?.queryStatus?.() ?? null;
  if (ctx.route?.id === 'query/<name>' || (onNoteQ && qs)) {
    const readOnly = () => (a(ctx)?.queryStatus?.()?.editable === false ? t('query.block.readOnly') : null);
    list.push({ id: 'query.edit', title: 'query.edit', section: 'edit', needsVault: true, disabled: () => null, run: (c) => a(c)?.editQuery?.() });
    if (ctx.route?.id === 'query/<name>') {
      list.push(
        { id: 'query.rename', title: 'cmd.renameQuery', section: 'edit', needsVault: true, disabled: readOnly, run: (c) => a(c)?.renameQuery?.() },
        { id: 'query.trash', title: 'cmd.trashQuery', section: 'edit', needsVault: true, disabled: () => null, run: (c) => a(c)?.trashQuery?.() },
      );
    }
  }
  // Slice Q2 (R191, v1-views §4.7; D-1771 no shortcut): listed by the shown view, query page or selected block.
  const va = a(ctx)?.views;
  const vs = typeof va?.status === 'function' ? va.status() : null;
  if (vs) {
    const vr = (id: string) => (c: ShellContext) => a(c)?.views?.run(id);
    const cmd = (id: string, title: string, section: Command['section'] = 'view'): Command => ({ id, title, section, needsVault: true, run: vr(id) });
    const onType = ctx.route?.id === 'type/<type>' && vs.typeKey !== null;
    if (onType && vs.writable) list.push(cmd('views.new', 'cmd.newView', 'create'));
    if (onType && vs.tab !== null) list.push(cmd('views.edit', 'cmd.editView'));
    if (onType) list.push(cmd('views.next', 'cmd.nextView'), cmd('views.previous', 'cmd.previousView'));
    if (onType) for (const n of vs.phoneTabs ?? []) list.push({ ...cmd(`views.tab:${n}`, 'cmd.selectView'), vars: { name: n } });
    if (onType && vs.tab !== null && vs.writable) list.push(cmd('views.moveLeft', 'cmd.moveViewLeft'), cmd('views.moveRight', 'cmd.moveViewRight'));
    const b = vs.board;
    const vw = vs.viewWritable ?? vs.writable;
    // Slice Q3 (R227, v1-views §42.4; FR-UX-03 AC-56): display and grouping, palette only.
    const d = vs.display ?? null;
    // Slice GR-2 (§58.4, FR-UX-03 AC-66): by the shown display; `display.graph` only where Graph is offered; while
    // Graph shows, no grouping, lane, sort or column command.
    const graphShown = d?.value === 'graph';
    if (d && d.writable && vw) {
      const offered = d.offered ?? ['list', 'table', 'wall'];
      const titles = { list: 'cmd.displayList', table: 'cmd.displayTable', wall: 'cmd.displayWall', graph: 'cmd.displayGraph' } as const;
      for (const v of ['list', 'table', 'wall', 'graph'] as const) if (offered.includes(v) && d.value !== v) list.push(cmd(`display.${v}`, titles[v]));
      if (!graphShown) list.push(cmd('group.open', 'cmd.groupBy'));
      if (d.grouped && !graphShown) list.push(cmd('group.remove', 'cmd.removeGrouping'));
      if (!d.all && vs.usage !== null && vs.usage !== undefined && d.ownView) list.push(cmd('display.useQuery', 'cmd.useQueryDisplay'));
      // D-2900: not while Graph shows (the grouping is hidden and kept, FR-QRY-07 AC-47).
      if (!d.all && !graphShown && vs.usage !== null && vs.usage !== undefined && d.ownGroup) list.push(cmd('group.useQuery', 'cmd.useQueryGrouping'));
    }
    if (b && vw && !graphShown && (!d || (d.writable && d.wall && d.grouped))) list.push(cmd('board.switchLanes', 'cmd.switchLanes'));
    if (vs.sortable && vw && !graphShown) list.push(cmd('sort.addLevel', 'cmd.addSortLevel'));
    if (vw && !d?.all && !graphShown && (d ? d.writable && d.grouped && (d.laneOrder || !!b?.laneOrder) : !!b?.laneOrder)) list.push(cmd('board.resetLaneOrder', 'cmd.resetLaneOrder'));
    // Slice Q2.1 (R199, v1-views §19.4; D-1856, D-1864): on a usage that has the key and can be written; no shortcut.
    const u = vs.usage ?? null;
    if (u && vs.writable && vs.viewWritable !== false && !graphShown) { // D-2900: not while Graph shows
      if (u.ownSort) list.push(cmd('sort.useQuery', 'cmd.useQuerySort'));
      if (u.ownColumns) list.push(cmd('columns.useQuery', 'cmd.useQueryColumns'));
    }
    if (b && b.cardFocused) list.push(cmd('board.cardNext', 'cmd.cardNext'), cmd('board.cardPrevious', 'cmd.cardPrevious'));
    if (b && !graphShown && (b.cardFocused || b.laneFocused)) {
      if (b.lanes === 'vertical') list.push(cmd('board.laneLeft', 'cmd.laneLeft'), cmd('board.laneRight', 'cmd.laneRight'));
      else list.push(cmd('board.laneUp', 'cmd.laneUp'), cmd('board.laneDown', 'cmd.laneDown'));
    }
    // Slice Q3 (§42.4, D-2194 (d)): a focused group header of a grouped Table or List.
    if (!b && d && !graphShown && d.groupFocused && d.grouped && !d.wall && d.writable && vw && !d.all) list.push(cmd('board.laneUp', 'cmd.laneUp'), cmd('board.laneDown', 'cmd.laneDown'));
  }
  if (ctx.route?.id === 'duplicate-titles') {
    list.push({ id: 'duplicates.merge', title: 'duplicates.merge', section: 'edit', needsVault: true, run: (c) => a(c)?.mergeFocused?.() });
  }
  // 5B (inbox.md R62): capture from the palette (D-578); Inbox commands on `inbox` (D-561); review on notes (D-562).
  list.push(
    { id: 'capture.quick', title: 'cmd.quickCapture', section: 'create', needsVault: true, run: (c) => a(c)?.capture?.('default') },
    { id: 'capture.task', title: 'cmd.captureTask', section: 'create', needsVault: true, run: (c) => a(c)?.capture?.('task') },
  );
  if (ctx.route?.id === 'inbox') {
    const ic = (id: string) => (c: ShellContext) => a(c)?.inboxCommand?.(id);
    list.push(
      ...([
        ['inbox.markReviewed', 'cmd.markReviewed'], ['inbox.markUnreviewed', 'cmd.markUnreviewed'], ['inbox.convert', 'cmd.inbox.convert'],
        ['inbox.append', 'cmd.inbox.append'], ['inbox.link', 'cmd.inbox.link'], ['inbox.tags', 'cmd.inbox.tags'],
        ['inbox.selectAll', 'cmd.inbox.selectAll'], ['inbox.clearSelection', 'cmd.inbox.clearSelection'],
        ['inbox.markAll', 'cmd.inbox.markAll'], ['inbox.showAll', 'cmd.inbox.showAll'],
      ] as const).map(([id, title]): Command => ({ id, title, section: 'edit', needsVault: true, run: ic(id) })),
    );
  }
  // v1-views §66 (FR-INB-02 AC-23, D-562): with the focus on a Wall card that shows a review pill, the review commands
  // act on that card (also inside a note's query block).
  const wallCard = isPhone() ? null : focusedWallReview();
  if (wallCard) {
    list.push(
      { id: 'note.markReviewed', title: 'cmd.markReviewed', section: 'edit', needsVault: true, run: () => wallCard.act('reviewed') },
      { id: 'note.markUnreviewed', title: 'cmd.markUnreviewed', section: 'edit', needsVault: true, run: () => wallCard.act('unreviewed') },
    );
  } else if (ctx.route?.id === 'note/<path>') {
    const key = (ctx.route.type ?? '').normalize('NFC');
    const typeReview = ctx.types.find((x) => x.key.normalize('NFC') === key)?.review;
    // D-591: the objects with the review toggle (before the note is read, the type decides).
    if (reviewable({ path: ctx.route.path ?? '', type: key, hasFrontmatter: ctx.route.hasFrontmatter ?? true, review: ctx.route.review, typeReview })) {
      list.push(
        { id: 'note.markReviewed', title: 'cmd.markReviewed', section: 'edit', needsVault: true, run: (c) => a(c)?.setNoteReviewed?.(true) },
        { id: 'note.markUnreviewed', title: 'cmd.markUnreviewed', section: 'edit', needsVault: true, run: (c) => a(c)?.setNoteReviewed?.(false) },
      );
    }
  }
  // Slice G1 (graph.md FR-UX-03 AC-20, D-918, D-987): ⌘⇧G on a route with an object file; the graph route's commands.
  const r = ctx.route;
  const hasObject = r?.id === 'note/<path>' || r?.id === 'graph/<path>' || ((r?.id === 'daily/YYYY-MM-DD' || r?.id === 'tag/<key>') && !!r.path);
  list.push({ id: 'graph.open', title: 'cmd.graph.open', section: 'navigate', shortcut: shortcutOf('graph.open'), needsVault: true,
    disabled: () => (hasObject ? null : t('cmd.needsObject')), run: (c) => a(c)?.openGraph?.() });
  // Slice G2 (D-1035, D-1045): `Graph: Depth n` also while the panel shows the Graph tab; `Recenter` only on the route.
  const panelGraph = !!ctx.panel?.open && ctx.panel.tab === 'graph';
  if (r?.id === 'graph/<path>' || panelGraph) {
    // "G3 in the panel" (AP-972 = D-1142), slice GP (§20.2.2, §20.5; D-2913): the preset commands are gone; in the
    // panel's No file, Deleted and pending states the depth commands need an object, in No links they say so (the
    // stepper is aria-disabled there too).
    const stateReason = () => {
      const s = a(ctx)?.graphStatus?.()?.state;
      if (s === 'noFile' || s === 'deleted' || s === 'pending') return t('cmd.needsObject');
      if (s === 'noLinks') return t('graph.noLinks');
      return null;
    };
    list.push(
      ...((r?.id === 'graph/<path>' ? ['depth1', 'depth2', 'depth3', 'recenter'] : ['depth1', 'depth2', 'depth3']) as ('depth1' | 'depth2' | 'depth3' | 'recenter')[]).map((id): Command => ({ id: `graph.${id}`, title: `cmd.graph.${id}`, section: 'navigate', needsVault: true, disabled: stateReason, run: (c) => a(c)?.graphCommand?.(id) })),
    );
  }
  // R16 (backlinks.md): no shortcuts (D-281).
  list.push(
    { id: 'goto.brokenLinks', title: 'commands.gotoBrokenLinks', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'broken-links' }) },
    { id: 'goto.duplicateTitles', title: 'commands.gotoDuplicateTitles', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'duplicate-titles' }) },
  );
  // R17 (daily-notes.md, D-329, D-330): Go to Today and Go to date… everywhere; the rest on daily routes only.
  list.push(
    { id: 'daily.today', title: 'cmd.goto.today', section: 'navigate', shortcut: shortcutOf('daily.today'), needsVault: true, run: (c) => a(c)?.go({ id: 'today' }) },
    { id: 'daily.pickDate', title: 'daily.goToDate', section: 'navigate', needsVault: true, run: (c) => a(c)?.pickDate?.() },
  );
  const dailyDate = ctx.route?.id === 'daily/YYYY-MM-DD' ? (ctx.route.date ?? ctx.route.param) : undefined;
  if (dailyDate) {
    const step = (n: number) => (c: ShellContext) => {
      const [y, m, d] = dailyDate.split('-').map(Number);
      const t = new Date(Date.UTC(y, m - 1, d + n));
      const iso = `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(t.getUTCDate()).padStart(2, '0')}`;
      a(c)?.go({ id: 'daily/YYYY-MM-DD', param: iso });
    };
    list.push(
      { id: 'daily.previous', title: 'daily.previous', section: 'navigate', shortcut: shortcutOf('daily.previous'), needsVault: true, run: step(-1) },
      { id: 'daily.next', title: 'daily.next', section: 'navigate', shortcut: shortcutOf('daily.next'), needsVault: true, run: step(1) },
    );
    // ms4-daily §14 (D-3465, D-3486, D-3495): the review commands follow `reviewable`; never on a virtual note.
    const typeReview = ctx.types.find((x) => x.key.normalize('NFC') === 'daily-note')?.review;
    const dailyPath = ctx.route?.path ?? null;
    if (dailyPath && reviewable({ path: dailyPath, type: 'daily-note', hasFrontmatter: ctx.route?.hasFrontmatter ?? true, review: ctx.route?.review, typeReview })) {
      list.push(
        { id: 'daily.markReviewed', title: 'daily.markReviewed', section: 'edit', needsVault: true, run: (c) => a(c)?.setReviewed?.(true) },
        { id: 'daily.markUnreviewed', title: 'daily.markUnreviewed', section: 'edit', needsVault: true, run: (c) => a(c)?.setReviewed?.(false) },
      );
    }
  }
  if (ctx.route?.id === 'note/<path>' || ctx.route?.id === 'new/<type>' || dailyDate) {
    list.push({ id: 'panel.backlinks', title: 'commands.showBacklinks', section: 'view', needsVault: true, run: (c) => a(c)?.showBacklinks?.() });
    // Slice REL (related.md R183, FR-UX-03 AC-48): no shortcuts; the toggle's title follows the stored choice.
    list.push(
      { id: 'panel.related', title: 'cmd.related.show', section: 'view', needsVault: true, run: (c) => a(c)?.showRelated?.() },
      { id: 'related.toggleLinked', title: ctx.related?.showLinked ? 'cmd.related.hideLinked' : 'cmd.related.showLinked', section: 'view', needsVault: true, run: (c) => a(c)?.toggleRelatedLinked?.() },
    );
    // Slice G2 (FR-NAV-05 AC-2, FR-UX-03 AC-21): no shortcut.
    list.push({ id: 'panel.graph', title: 'cmd.graph.showLocal', section: 'view', needsVault: true, run: (c) => a(c)?.showLocalGraph?.() });
    // Slice OL (outline.md R175, D-1617, D-1618; D-1675: no `Show outline`, no fold commands).
    list.push({ id: 'outline.jump', title: 'cmd.outline.jump', section: 'view', shortcut: shortcutOf('outline.jump'), needsVault: true, run: (c) => a(c)?.outlineJump?.() });
  }
  // Slice OL (D-1601): every route with a vault.
  if (ctx.vault) list.push({ id: 'outline.toggleRail', title: 'cmd.outline.toggleRail', section: 'view', needsVault: true, run: (c) => a(c)?.toggleOutlineRail?.() });
  // R13 (types.md, ms3-shell §14.7.2): no shortcuts (D-234).
  const route = ctx.route ?? null;
  const routeKey = route ? (route.param ?? route.key ?? route.type ?? '').normalize('NFC') : '';
  const definedType = route?.id === 'type/<type>' ? ctx.types.find((x) => x.key.normalize('NFC') === routeKey) : undefined;
  list.push(
    { id: 'type.new', title: 'cmd.newType', section: 'create', needsVault: true, run: (c) => a(c)?.newType?.() },
    { id: 'vault.addStarterTypes', title: 'cmd.addStarterTypes', section: 'vault', needsVault: true, run: (c) => a(c)?.addStarterTypes?.() },
    { id: 'vault.convertMarkdown', title: 'cmd.vaultConvert', section: 'vault', needsVault: true, run: (c) => a(c)?.convertVault?.() },
  );
  const onNote = route?.id === 'note/<path>' || route?.id === 'new/<type>' || route?.id === 'daily/YYYY-MM-DD';
  if (definedType || onNote) {
    list.push({ id: 'type.openSettings', title: 'cmd.openTypeSettings', section: 'navigate', needsVault: true, run: (c) => a(c)?.openTypeSettings?.() });
  }
  // FR-TSK-04 AC-17, Q2-T (D-1906): `New Task` from anywhere opens the `new/task` draft (on `type/task` the type's own
  // `New Task` is that command).
  if (!(definedType && definedType.key === 'task') && ctx.types.some((x) => x.key === 'task')) {
    list.push({ id: 'task.new', title: 'cmd.newOfType', vars: { name: ctx.types.find((x) => x.key === 'task')!.name }, section: 'create', needsVault: true, run: (c) => a(c)?.newObjectOfType?.('task') });
  }
  // Type-page columns (type-columns §4, D-1249): `Choose columns…` on defined types, `Reset column widths` on every
  // type page.
  if (definedType) list.push({ id: 'typePage.chooseColumns', title: 'typePage.chooseColumns', section: 'navigate', needsVault: true, run: () => columnsRequest.current?.('choose') });
  if (route?.id === 'type/<type>') list.push({ id: 'typePage.resetWidths', title: 'typePage.resetWidths', section: 'navigate', needsVault: true, run: () => columnsRequest.current?.('reset') });
  if (definedType) {
    const key = definedType.key;
    list.push({ id: 'type.newObject', title: 'cmd.newOfType', vars: { name: definedType.name }, section: 'create', needsVault: true, run: (c) => a(c)?.newObjectOfType?.(key) });
  }
  // 6A (trash-media.md R75): Move to trash (⌘⌫) wherever there is an object to trash; Add image or PDF… in an editor.
  list.push({ id: 'object.trash', title: 'cmd.trash', section: 'edit', shortcut: shortcutOf('object.trash'), needsVault: true, run: (c) => a(c)?.trashObject?.(),
    disabled: () => a(ctx)?.trashBlocked?.() ?? null });
  if (onNote) list.push({ id: 'media.add', title: 'cmd.mediaAdd', section: 'create', shortcut: shortcutOf('media.add'), needsVault: true, run: (c) => a(c)?.addMedia?.() });
  if (route?.id === 'trash') {
    list.push(
      { id: 'trash.restore', title: 'cmd.trashRestore', section: 'edit', needsVault: true, run: (c) => a(c)?.trashCommand?.('restore') },
      { id: 'trash.delete', title: 'cmd.trashDelete', section: 'edit', needsVault: true, run: (c) => a(c)?.trashCommand?.('delete') },
    );
  }
  if (onNote) {
    list.push(
      { id: 'note.changeType', title: 'cmd.changeType', section: 'edit', needsVault: true, run: (c) => a(c)?.changeType?.() },
      { id: 'note.editProperties', title: 'cmd.editProperties', section: 'edit', needsVault: true, run: (c) => a(c)?.editProperties?.() },
    );
  }
  // Slice EX-1 (v1-export §6.1; D-3521): a note, a day or a tag's own note, not one in the trash. The phone's is in its
  // `More actions` (phone/commands.ts, D-3602).
  if ((onNote || route?.id === 'tag/<key>') && !route?.param?.startsWith('.trash/') && !isPhone() && !isAndroid()) {
    list.push({ id: 'note.export', title: 'cmd.exportNote', section: 'edit', needsVault: true, run: (c) => a(c)?.exportNote?.(), disabled: () => a(ctx)?.exportBlocked?.() ?? null });
  }
  const EDIT: [string, EditAction, string][] = [
    ['edit.undo', 'undo', 'cmd.edit.undo'], ['edit.redo', 'redo', 'cmd.edit.redo'], ['edit.bold', 'bold', 'cmd.edit.bold'],
    ['edit.italic', 'italic', 'cmd.edit.italic'], ['edit.strike', 'strike', 'cmd.edit.strike'], ['edit.code', 'code', 'cmd.edit.code'],
    ['edit.highlight', 'highlight', 'cmd.edit.highlight'], ['edit.link', 'link', 'cmd.edit.link'],
    ['edit.moveBlockUp', 'moveBlockUp', 'cmd.edit.moveBlockUp'], ['edit.moveBlockDown', 'moveBlockDown', 'cmd.edit.moveBlockDown'],
    ['edit.blockMenu', 'blockMenu', 'cmd.edit.blockMenu'], ['edit.selectBlock', 'selectBlock', 'cmd.edit.selectBlock'],
    ['edit.openOrToggle', 'openOrToggle', 'cmd.edit.openOrToggle'], ['edit.pastePlain', 'pastePlain', 'cmd.edit.pastePlain'],
    ['edit.saveNow', 'saveNow', 'cmd.edit.saveNow'],
    // 4F (R32, D-428): no shortcuts.
    ['edit.embedObject', 'embedObject', 'commands.embedObject'], ['edit.openEmbed', 'openEmbed', 'commands.openEmbed'],
    ['edit.displayEmbedAs', 'displayEmbedAs', 'commands.displayEmbedAs'],
    // 5A-2 (R53): ⇧⌘T, ⇧⌘O.
    ['edit.turnIntoTask', 'turnIntoTask', 'cmd.edit.turnIntoTask'], ['edit.turnIntoObject', 'turnIntoObject', 'cmd.edit.turnIntoObject'],
    // Slice MM (R94, D-770): no shortcuts.
    ['mindmap.showMap', 'mindmapMap', 'cmd.mindmap.showMap'], ['mindmap.showList', 'mindmapList', 'cmd.mindmap.showList'],
    // Slice MM2 (R97, D-792): the layout switch's commands, no shortcuts.
    ['mindmap.layoutRight', 'mindmapLayoutRight', 'cmd.mindmap.layoutRight'], ['mindmap.layoutSpider', 'mindmapLayoutSpider', 'cmd.mindmap.layoutSpider'],
  ];
  for (const [id, action, title] of EDIT) {
    const convert = action === 'turnIntoTask' || action === 'turnIntoObject';
    list.push({ id, title, section: 'edit', shortcut: shortcutOf(id), needsVault: true, run: (c) => a(c)?.edit?.(action),
      ...(convert && onNote ? { disabled: () => a(ctx)?.convertBlocked?.() ?? null } : {}) });
  }
  // D-3607 (tables.md §2): the row and column actions at the caret.
  for (const action of TABLE_ACTIONS) {
    list.push({ id: `table.${action}`, title: `cmd.table.${action}`, section: 'edit', needsVault: true, run: (c) => a(c)?.edit?.(`table.${action}`), disabled: () => a(ctx)?.tableBlocked?.() ?? null });
  }
  // Slice MM3 (R233, D-2623): the map's fold control and `+` as commands, on the focused node of the focused map.
  list.push(
    { id: 'mindmap.toggleFold', title: 'cmd.mindmap.toggleFold', section: 'edit', needsVault: true, run: () => runMapCommand('toggleFold') },
    { id: 'mindmap.addChild', title: 'cmd.mindmap.addChild', section: 'edit', needsVault: true, run: () => runMapCommand('addChild') },
  );
  // Slice P (previews.md R106, D-928): ⌥Space acts only at a reference or a chip; the mode on every route with a vault.
  list.push(
    { id: 'preview.show', title: 'cmd.preview.show', section: 'navigate', shortcut: shortcutOf('preview.show'), needsVault: true, run: (c) => a(c)?.showPreview?.() },
    { id: 'preview.mode.click', title: 'cmd.preview.mode.click', section: 'view', needsVault: true, run: (c) => a(c)?.setPreviewMode?.('click') },
    { id: 'preview.mode.hover', title: 'cmd.preview.mode.hover', section: 'view', needsVault: true, run: (c) => a(c)?.setPreviewMode?.('hover') },
    { id: 'preview.mode.off', title: 'cmd.preview.mode.off', section: 'view', needsVault: true, run: (c) => a(c)?.setPreviewMode?.('off') },
    { id: 'link.edit', title: 'cmd.link.edit', section: 'edit', shortcut: '⇧⌘K', needsVault: true, run: (c) => a(c)?.editLink?.() }, // ⇧⌘K at a chip (R4's edit.link)
    { id: 'link.remove', title: 'linkField.remove', section: 'edit', needsVault: true, run: (c) => a(c)?.removeLink?.() },
  );
  // new-object-menu.md R238 (D-2634): the `New <type>` dialog's buttons, only while it is open; no shortcut.
  if (newObjectDialog()) {
    list.push(
      { id: 'newObject.create', title: 'newObject.create', section: 'edit', needsVault: true, run: () => newObjectDialog()?.create() },
      { id: 'newObject.cancel', title: 'newObject.cancel', section: 'edit', needsVault: true, run: () => newObjectDialog()?.cancel() },
    );
  }
  for (const ctl of DISABLED_CONTROLS) {
    const id = CONTROL_COMMANDS[ctl.label];
    list.push({ id, title: ctl.label, section: 'app', shortcut: shortcutOf(id), due: ctl.due, needsVault: true, run: () => {} });
  }
  // Slice AND-1 (AR-03 AC-11, D-2026): on Android, no command whose only action the shell refuses.
  const android = isAndroid() ? list.filter((c) => !ANDROID_HIDDEN_COMMANDS.has(c.id)) : list;
  // Slice AND-2 (android-phone §10, D-2405): the phone layout's registry.
  if (isPhone()) return phoneCommands(android, ctx);
  if (isAndroid()) return android;
  return list;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().normalize('NFC');

function inOrder(q: string, s: string): number | null {
  let i = 0;
  let gaps = 0;
  let last = -1;
  for (let j = 0; j < s.length && i < q.length; j++) {
    if (s[j] === q[i]) {
      if (last >= 0) gaps += j - last - 1;
      last = j;
      i++;
    }
  }
  return i === q.length ? gaps : null;
}

/** Folded (case, diacritics, NFC/NFD) ranking: exact, prefix, word prefix, substring, then letters in order. */
export function rank<T extends { title: string }>(query: string, list: T[], text: (c: T) => string = (c) => c.title): T[] {
  const q = fold(query.trim());
  if (!q) return list;
  const scored: [number, number, number, T][] = [];
  list.forEach((c, idx) => {
    const s = fold(text(c));
    let tier = -1;
    let extra = 0;
    if (s === q) tier = 0;
    else if (s.startsWith(q)) tier = 1;
    else if (s.split(/[\s:]+/).some((w) => w.startsWith(q))) tier = 2;
    else if (s.includes(q)) tier = 3;
    else {
      const g = inOrder(q.replace(/\s+/g, ''), s.replace(/\s+/g, ''));
      if (g !== null) { tier = 4; extra = g; }
    }
    if (tier >= 0) scored.push([tier, extra, idx, c]);
  });
  scored.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]);
  return scored.map((x) => x[3]);
}
