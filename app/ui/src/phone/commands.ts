// Slice AND-2 (docs/contracts/android-phone.md §10; FR-UX-03 AC-58, AR-03 AC-13, D-2405): the command registry on the
// phone. The phone has no palette; every control still runs a registered command, and none of RA11's hidden commands
// is listed.
import type { Command, ShellContext } from '../shell/commands';
import { pageCommandIds } from './contentCommands';
import { isAndroid } from '../platform';
import { graphTabCommand, noteTabCommandsOffered } from './noteTabs';
import { sortSheetMoves } from '../queries/SortLevels';

/** The frame's commands, new or kept (`goto.type:<key>` stands for each type entry). */
export const PHONE_FRAME_COMMANDS: readonly string[] = [
  'nav.back', 'object.new', 'phone.menu', 'phone.more', 'phone.properties', 'phone.sheet.close', 'note.toggleSource',
  'goto.inbox', 'goto.search', 'goto.conflicts', 'goto.settings', 'goto.settings/appearance', 'goto.settings/date-time',
  'goto.settings/vault', 'goto.settings/storage', 'daily.today', 'daily.previous', 'daily.next', 'daily.pickDate',
  'tasks.go', 'tags.go', 'queries.go', 'goto.type:<key>', 'vault.switch', 'vault.recent.1', 'vault.recent.2',
  'vault.recent.3', 'vault.recent.4', 'vault.recent.5', 'vault.recent.6', 'vault.recent.7', 'vault.recent.8',
  'vault.recent.9', 'vault.openFolder', 'vault.create', 'app.logoMenu', 'theme.system', 'theme.light', 'theme.dark',
  'app.themeMenu', 'theme.cream', 'theme.anthracite', 'theme.whenLight.light', 'theme.whenLight.cream', 'theme.whenDark.anthracite', 'theme.whenDark.dark',
  'mindmap.showMap', 'mindmap.showList', 'mindmap.zoomIn', 'mindmap.zoomOut', 'mindmap.fit', 'mindmap.fullScreen',
  'mindmap.closeFullScreen', 'android.openSettings',
];

/** RA11: commands not listed on the phone (exact ids; an entry ending in `*` is a prefix). */
export const PHONE_HIDDEN_COMMANDS: readonly string[] = [
  'app.palette', 'help.shortcuts', 'nav.forward', 'view.toggleSidebar', 'view.toggleRightPanel', 'view.toggleFocus',
  'note.toggleProperties', 'note.width.*', 'edit.*', 'editor.insertQuery', 'mindmap.layoutRight', 'mindmap.layoutSpider',
  'preview.*', 'link.edit', 'link.remove', 'outline.*', 'panel.*', 'related.toggleLinked', 'graph.*',
  'sidebar.pinned.moveUp', 'sidebar.pinned.moveDown', 'tags.new', 'tag.*', 'queries.new', 'query.edit',
  'query.rename', 'query.trash', 'query.saveAs', 'query.columns', 'views.new', 'views.menu', 'views.remove', 'views.edit',
  'views.moveLeft', 'views.moveRight', 'board.*', 'sort.*', 'columns.*', 'typePage.*', 'task.*',
  'tasks.schedule', 'tasks.kanban', 'tasks.search', 'types.restoreDefaultViews', 'note.changeType', 'note.editProperties',
  'media.add', 'trash.*', 'goto.trash', 'goto.brokenLinks', 'goto.duplicateTitles',
  'goto.settings/shortcuts', 'goto.settings/menu-bar', 'goto.settings/trash-history', 'goto.settings/previews',
  'settings.backups', 'job.*', 'capture.*', 'import.open', 'inbox.*', 'duplicates.merge', 'vault.open',
  'vault.addStarterTypes', 'vault.convertMarkdown', 'app.about', 'nav.newTab', 'edit.copyBlockLink', 'panel.editRecurrence',
  'settings.font', 'settings.fontSize', 'settings.accentColor', 'settings.changeShortcut',
  // Slice MM3: no folds on the phone (D-2622, D-2655).
  'mindmap.toggleFold', 'mindmap.addChild',
];

/** Slice AND-3 (android-edit §13.2): the editing commands the phone shows inside hidden prefixes, with their `:` forms. */
const PHONE_EDIT = ['task.complete', 'edit.undo', 'edit.redo', 'edit.bold', 'edit.italic', 'edit.link', 'edit.blockType', 'edit.tag', 'edit.bulletList', 'edit.checklist', 'edit.indent', 'edit.outdent'];

/** Slice AND-5a (android-graph §11.1): the desktop graph commands the phone's graph page shows. */
/** Slice GP (v1-graph §20.5; D-2913): no `graph.preset.apply`. */
export const PHONE_GRAPH: readonly string[] = ['graph.depth1', 'graph.depth2', 'graph.depth3', 'graph.recenter'];

/** Exceptions inside hidden prefixes: `inbox.open`, the board's folds (§10), AND-3's editing commands and AND-5a's
 *  `PHONE_GRAPH` stay. */
export function phoneHidden(id: string): boolean {
  if (id === 'inbox.open' || /^board\..*(fold|collapse|expand)/i.test(id)) return false;
  if (PHONE_GRAPH.includes(id)) return false;
  // Slice VG (graph-vault.md R273, v1-graph §24.5): the vault graph's command is listed on the phone too.
  if (id === 'graph.vault') return false;
  // Slice AND-6 (android-note-tabs §8.2): the Links tab's Related shows `Show linked notes`.
  if (id === 'related.toggleLinked') return false;
  // D-3607: the table actions are listed while the sheet shows them (`pageCommandIds`), not from the desktop's list.
  if (id.startsWith('table.')) return true;
  // D-3615 (android-types §3): a type page has no `New <Type>` button on the phone; the bar's New has the type button.
  if (id === 'type.newObject') return true;
  if (PHONE_EDIT.some((e) => id === e || id.startsWith(`${e}:`))) return false;
  if (PHONE_VIEW_HIDDEN.some((h) => id.startsWith(h))) return true;
  return PHONE_HIDDEN_COMMANDS.some((h) => (h.endsWith('*') ? id.startsWith(h.slice(0, -1)) : id === h));
}

/** Slice AND-7 (android-views §6, D-3385): the view's display and grouping controls, which the phone never lists
 *  (the sort is the phone's only view change). Kept apart from `PHONE_HIDDEN_COMMANDS`, whose list AND-2 and AND-3 fix. */
export const PHONE_VIEW_HIDDEN: readonly string[] = ['display.', 'group.'];

/** Routes whose `goto.*` command the phone never lists: not offered (§7) or the desktop's right-panel tabs. */
const NO_PHONE_GOTO = new Set(['goto.backlinks', 'goto.related', 'goto.graph', 'goto.embed-image', 'goto.chooser', 'goto.home']);

const a = (c: ShellContext) => c.actions;

/** Slice AND-4 (RA26): the sync controls' ids, with whether they need an open vault. */
const SYNC_COMMANDS: readonly [string, boolean][] = [
  ['sync.now', true], ['sync.signIn', false], ['sync.signOut', true], ['sync.auto', true], ['sync.allAttachments', true], ['sync.skipped', true],
  ['sync.remove', true], ['sync.open', true], ['sync.setup', false], ['sync.useFolder', false], ['sync.start', false],
  ['sync.heldTrash', true], ['sync.heldDownload', true],
];
const NUMBERED: readonly [string, string][] = [
  ['attachment.download', 'cmd.attachment.download'], ['phone.conflict.keepFile', 'cmd.conflict.keepFile'], ['phone.conflict.trashFile', 'cmd.conflict.trashFile'],
];
/** Taps the first shown control whose command is `<id>:<n>`. */
function firstOf(id: string): void {
  if (typeof document === 'undefined') return;
  const el = [...document.querySelectorAll<HTMLElement>(`[data-command^="${id}:"]`)].find((e) => e.getClientRects().length > 0);
  el?.click();
}

/** Slice AND-7: the type page's sort line is drawn (its tab shows results). Without a page (a listing outside the app)
 *  the route decides alone. */
function sortLineShown(): boolean {
  if (typeof document === 'undefined' || !document.querySelector('[role="tablist"]')) return true;
  return !!document.querySelector('button.phone-sort-line');
}

/** The phone's own commands (§10), run through `actions.phone(id)` or the shared actions. */
function own(ctx: ShellContext): Command[] {
  const p = (id: string) => (c: ShellContext) => a(c)?.phone?.(id);
  const route = ctx.route?.id;
  const list: Command[] = [
    { id: 'phone.menu', title: 'cmd.phone.menu', section: 'navigate', needsVault: true, run: p('phone.menu') },
    { id: 'phone.sheet.close', title: 'cmd.phone.closeSheet', section: 'view', needsVault: true, run: p('phone.sheet.close') },
    // The Menu page's Pinned header and rows (§10: kept page controls).
    { id: 'sidebar.pinned.toggle', title: 'pinned.section', section: 'view', needsVault: true, run: p('sidebar.pinned.toggle') },
    { id: 'sidebar.pinned.open', title: 'pinned.section', section: 'navigate', needsVault: true, run: p('sidebar.pinned.open') },
    { id: 'goto.settings', title: 'cmd.goto.settings', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'settings' }) },
    { id: 'goto.settings/storage', title: 'cmd.goto.settings.storage', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'settings/storage' }) },
    // Slice AND-4 (docs/contracts/android-sync.md §12.2, §12.8; RA26, FR-UX-03 AC-63): Settings › Sync and the sync
    // surfaces' controls; each runs its control's tap. `sync.setup`, `sync.useFolder` and `sync.start` also run before a
    // vault is open (the chooser, the permission screen and the setup).
    ...(isAndroid() ? [
      { id: 'goto.settings/sync', title: 'cmd.goto.settings.sync', section: 'navigate', needsVault: true, run: (c) => a(c)?.go({ id: 'settings/sync' }) } as Command,
      ...SYNC_COMMANDS.map(([id, needsVault]): Command => ({ id, title: `cmd.${id}`, section: 'vault', needsVault, run: p(id) })),
      // The numbered controls (`attachment.download:<n>`, `phone.conflict.keepFile:<n>`, `phone.conflict.trashFile:<n>`)
      // are registered while shown; the bare id runs the first one.
      ...NUMBERED.map(([id, title]): Command => ({ id, title, section: 'view', needsVault: true, run: () => firstOf(id) })),
    ] : []),
    { id: 'vault.switch', title: 'cmd.switchVault', section: 'vault', needsVault: true, run: p('vault.switch') },
    { id: 'app.logoMenu', title: 'cmd.logoMenu', section: 'app', needsVault: false, run: p('app.logoMenu') },
    { id: 'app.themeMenu', title: 'theme.button', section: 'app', needsVault: false, run: p('app.themeMenu') },
    { id: 'android.openSettings', title: 'cmd.android.openSettings', section: 'app', needsVault: false, run: p('android.openSettings') },
    // The read view's Map / List switch: the desktop's commands act on the editor (PHONE_REPLACES).
    { id: 'mindmap.showMap', title: 'cmd.mindmap.showMap', section: 'view', needsVault: true, run: p('mindmap.showMap') },
    { id: 'mindmap.showList', title: 'cmd.mindmap.showList', section: 'view', needsVault: true, run: p('mindmap.showList') },
    { id: 'mindmap.zoomIn', title: 'cmd.mindmap.zoomIn', section: 'view', needsVault: true, run: p('mindmap.zoomIn') },
    { id: 'mindmap.zoomOut', title: 'cmd.mindmap.zoomOut', section: 'view', needsVault: true, run: p('mindmap.zoomOut') },
    { id: 'mindmap.fit', title: 'cmd.mindmap.fit', section: 'view', needsVault: true, run: p('mindmap.fit') },
    { id: 'mindmap.fullScreen', title: 'cmd.mindmap.fullScreen', section: 'view', needsVault: true, run: p('mindmap.fullScreen') },
    { id: 'mindmap.closeFullScreen', title: 'cmd.mindmap.closeFullScreen', section: 'view', needsVault: true, run: p('mindmap.closeFullScreen') },
    // Kept page controls (§10, FR-UX-03 AC-58): All tags' sort, the tag page's breadcrumb, sort and grouping, Search's
    // Type filter; each runs the control it is on.
    { id: 'tagsPage.c4', title: 'tag.sortMenu', section: 'view', needsVault: true, run: p('tagsPage.c4') },
    { id: 'tagPage.c12', title: 'tag.breadcrumbAll', section: 'navigate', needsVault: true, run: p('tagPage.c12') },
    { id: 'tagPage.c6', title: 'tag.sortMenu', section: 'view', needsVault: true, run: p('tagPage.c6') },
    { id: 'tagPage.c5', title: 'tag.noGrouping', section: 'view', needsVault: true, run: p('tagPage.c5') },
    { id: 'search.type', title: 'search.typeLabel', section: 'view', needsVault: true, run: p('search.type') },
    ...(route === 'search' ? [{ id: 'search.tags', title: 'tasks.tagFilter', section: 'view', needsVault: true, run: p('search.tags') } as Command] : []),
    // Slice AND-7 (android-views §5; RA40, D-3392): `Sort this view…` on a type page, while its tab shows results (the
    // sort line is drawn); it runs the line's tap.
    ...(isAndroid() && route === 'type/<type>' && sortLineShown() ? [{ id: 'phone.sortView', title: 'cmd.phoneSortView', section: 'view', needsVault: true, run: p('phone.sortView') } as Command] : []),
  ];
  // D-2474, D-2475: the page-local commands the shown page's controls carry (content folds and embeds, board cards,
  // lane folds, view tabs), each running its control's tap.
  const titles: Record<string, string> = {
    // Slice AND-3 (android-edit §13.3).
    'task.complete:': 'cmd.task.complete', 'note.markReviewed': 'cmd.markReviewed', 'note.markUnreviewed': 'cmd.markUnreviewed',
    'daily.markReviewed': 'cmd.markReviewed', 'daily.markUnreviewed': 'cmd.markUnreviewed', 'phone.prop': 'cmd.phone.editProperty',
    'edit.blockType': 'cmd.edit.blockType', 'edit.tag': 'cmd.edit.tag', 'edit.bulletList': 'cmd.edit.bulletList', 'edit.checklist': 'cmd.edit.checklist',
    'edit.table': 'slash.table', 'table.tab:row': 'table.row', 'table.tab:column': 'table.column',
    ...Object.fromEntries(['addRowAbove', 'addRowBelow', 'moveRowUp', 'moveRowDown', 'duplicateRow', 'clearRow', 'deleteRow', 'sortAscending', 'sortDescending', 'addColumnLeft', 'addColumnRight', 'moveColumnLeft', 'moveColumnRight', 'alignLeft', 'alignCenter', 'alignRight', 'duplicateColumn', 'clearColumn', 'deleteColumn'].map((x) => [`table.${x}`, `cmd.table.${x}`])),
    'edit.indent': 'cmd.edit.indent', 'edit.outdent': 'cmd.edit.outdent', 'edit.bold': 'toolbar.bold', 'edit.italic': 'toolbar.italic', 'edit.link': 'toolbar.link',
    'edit.undo': 'phone.edit.undo', 'edit.redo': 'phone.edit.redo', 'phone.link.remove': 'linkField.remove', 'phone.merge.compare': 'merge.compare',
    'phone.merge.close': 'phone.close', 'phone.merge.keepMine': 'merge.keepMine', 'phone.merge.keepTheirs': 'merge.keepTheirs', 'phone.merge.keepBoth': 'merge.keepBoth',
    'phone.deleted.restore': 'deleted.restore', 'phone.deleted.discard': 'deleted.discard', 'phone.offer.create': 'createLink.title', 'phone.offer.type': 'createLink.typeLabel', 'phone.draft.type': 'createLink.typeLabel',
    'phone.conflict.keep:': 'phone.keepThis', 'phone.conflict.merge': 'conflicts.merge', 'phone.conflict.newId': 'conflicts.newId',
    'phone.conflict.confirm': 'conflicts.move', 'phone.conflict.cancel': 'conflicts.cancel', 'phone.conflictMerge.done': 'conflicts.done',
    'phone.conflictMerge.cancel': 'conflicts.cancel', 'phone.notice.undo': 'save.undo',
    'attachment.download:': 'cmd.attachment.download', 'phone.conflict.keepFile:': 'cmd.conflict.keepFile', 'phone.conflict.trashFile:': 'cmd.conflict.trashFile',
    'vault.remove': 'vault.removeTip', 'vault.undoRemove': 'vault.undoRemove', // D-3609
    'sync.confirm': 'cmd.sync.confirm', 'sync.cancel': 'cmd.sync.cancel',
    'read.fold:': 'cmd.phone.fold', 'read.openEmbed:': 'cmd.phone.openEmbed', 'board.openCard:': 'cmd.phone.openCard', 'board.openSource:': 'cmd.phone.openSource', 'views.tab:': 'cmd.phone.viewTab', 'board.toggleLane': 'cmd.phone.foldLane',
    'phone.links.group:': 'cmd.phone.foldGroup',
    // Slice AND-7 (android-views §5): the sort sheet's controls while it is open.
    'phone.sort.property:': 'sort.by', 'phone.sort.order:': 'sort.orderLabel', 'phone.sort.remove:': 'phone.sortRemove', 'phone.sort.moveUp:': 'phone.sortMoveUp',
    'phone.sort.moveDown:': 'phone.sortMoveDown', 'phone.sort.add': 'sort.add', 'phone.sort.clear': 'sort.clear',
    // Slice EX-P (android-export §4): the export sheet and its message while they show.
    'phone.export.format:': 'export.format', 'phone.export.properties': 'export.properties', 'phone.export.page:': 'export.pageSize', 'phone.export.share': 'export.share',
    'phone.export.save': 'export.save', 'phone.export.again': 'export.chooseAgain', 'phone.export.open': 'export.open', 'phone.export.dismiss': 'export.dismiss' };
  // Slice AND-7 (android-views §5, D-3392): the sort sheet's move commands while it is open with two or more levels.
  for (let n = 1; n <= sortSheetMoves.count && sortSheetMoves.count > 1; n++) {
    if (n >= 2) list.push({ id: `phone.sort.moveUp:${n}`, title: 'phone.sortMoveUp', section: 'view', needsVault: true, run: () => sortSheetMoves.run?.(n - 1, n - 2) });
    if (n === 1) list.push({ id: `phone.sort.moveDown:${n}`, title: 'phone.sortMoveDown', section: 'view', needsVault: true, run: () => sortSheetMoves.run?.(n - 1, n) });
  }
  const known = new Set(list.map((c) => c.id));
  for (const id of pageCommandIds()) {
    if (known.has(id)) continue;
    const title = Object.entries(titles).find(([k]) => id.startsWith(k))?.[1] ?? 'cmd.phone.more';
    // `Remove sort level {n}` gets its level number (no raw placeholder in a listed title).
    const n = id.startsWith('phone.sort.remove:') ? id.slice('phone.sort.remove:'.length) : null;
    list.push({ id, title, section: 'view', needsVault: true, run: p(id), ...(n ? { vars: { n } } : {}) });
  }
  // Slice AND-5a (android-graph §11.2): the graph page's controls on `graph/<path>` (a route with a centre), each
  // running its control's tap through `actions.phone(id)`; the listing context's actions when a run gets none.
  if (onGraphPage(ctx) || onVaultGraph(ctx)) list.push(...graphCommands(ctx, (id) => (c) => { (a(c) ?? a(ctx))?.phone?.(id); }, onVaultGraph(ctx)));
  if (route === 'note/<path>' || route === 'daily/YYYY-MM-DD' || route === 'today') {
    list.push({ id: 'phone.more', title: 'cmd.phone.more', section: 'view', needsVault: true, run: p('phone.more') });
  }
  // Slice AND-6 (android-note-tabs §8.1; D-3061): the note tabs' commands on a route with tabs.
  // A day has a file when the route carries its path (App's context, as for `note.markReviewed`).
  const r = ctx.route;
  const shown = route === 'note/<path>' ? `note/${r?.param ?? ''}` : route === 'daily/YYYY-MM-DD' || route === 'today' ? `daily/${r?.date ?? r?.param ?? ''}` : (route ?? '');
  const hasFile = route === 'note/<path>' ? !!r?.param : !!r?.path;
  const tabs = noteTabCommandsOffered(shown, hasFile);
  // §8.2: `Show linked notes` is listed while the Links tab's Related shows its switch (its tap), not on every note.
  if (tabs.length && relatedSwitchShown()) {
    list.push({ id: 'related.toggleLinked', title: ctx.related?.showLinked ? 'cmd.related.hideLinked' : 'cmd.related.showLinked', section: 'view', needsVault: true, run: (c) => { (a(c) ?? a(ctx))?.phone?.('related.toggleLinked'); } });
  }
  // Slice EX-P (D-3602): the note's export, as in `More actions`.
  if (tabs.length) list.push({ id: 'note.export', title: 'cmd.exportNote', section: 'edit', needsVault: true, run: (c) => (a(c) ?? a(ctx))?.exportNote?.(), disabled: () => a(ctx)?.exportBlocked?.() ?? null });
  // `phone.properties` (AND-2's frame command) now selects the Properties tab.
  if (tabs.length) list.push({ id: 'phone.properties', title: 'cmd.phone.properties', section: 'view', needsVault: true, run: (c) => { (a(c) ?? a(ctx))?.phone?.('phone.tab.properties'); } });
  // §5.3: the Note tab's type chip opens `type/<key>` (its tap).
  if (tabs.length) list.push({ id: 'note.openType', title: 'cmd.phone.openType', section: 'navigate', needsVault: true, run: (c) => { (a(c) ?? a(ctx))?.phone?.('note.openType'); } });
  for (const id of tabs) {
    list.push({ id, title: TAB_TITLES[id], section: id.startsWith('phone.tab.') ? 'navigate' : 'view', needsVault: true, run: (c) => { (a(c) ?? a(ctx))?.phone?.(id); } });
  }
  // §8.2 (FR-UX-03 AC-70): the shown Graph tab's depth buttons and `Center graph here`, each running its tap.
  if (tabs.length && graphTabCommand.run) {
    for (const id of PHONE_GRAPH) list.push({ id, title: PHONE_GRAPH_TITLES[id], section: 'view', needsVault: true, run: (c) => { (a(c) ?? a(ctx))?.phone?.(id); } });
  }
  return list;
}

const TAB_TITLES: Record<string, string> = {
  'phone.tab.note': 'cmd.phone.tab.note', 'phone.tab.properties': 'cmd.phone.tab.properties', 'phone.tab.outline': 'cmd.phone.tab.outline',
  'phone.tab.links': 'cmd.phone.tab.links', 'phone.tab.graph': 'cmd.phone.tab.graph', 'phone.links.backlinks': 'cmd.phone.links.backlinks',
  'phone.links.related': 'cmd.phone.links.related', 'phone.graph.fullScreen': 'cmd.phone.graph.fullScreen',
};

/** The Related sub-tab's `Show linked notes` switch is on screen (not in a hidden tab). */
function relatedSwitchShown(): boolean {
  if (typeof document === 'undefined') return false;
  return [...document.querySelectorAll<HTMLElement>('[data-command="related.toggleLinked"]')].some((e) => !e.closest('[hidden]') && e.getClientRects().length > 0);
}

/** `graph/<path>`: the route `parseRoute` gives, or `graph` with a centre. */
const onGraphPage = (ctx: ShellContext) => ctx.route?.id === 'graph/<path>' || (ctx.route?.id === 'graph' && !!ctx.route.param);
/** Slice VG: `graph` with no centre, the vault graph (FR-UX-03: its controls are commands too; QA review). */
const onVaultGraph = (ctx: ShellContext) => ctx.route?.id === 'graph' && !ctx.route.param;

const GRAPH_BARE: readonly [string, string][] = [
  ['phone.graph.filters', 'cmd.phone.graph.filters'], ['phone.graph.zoomIn', 'cmd.phone.graph.zoomIn'], ['phone.graph.zoomOut', 'cmd.phone.graph.zoomOut'],
  ['phone.graph.fit', 'cmd.phone.graph.fit'], ['phone.graph.types.all', 'cmd.phone.graph.typesAll'], ['phone.graph.types.none', 'cmd.phone.graph.typesNone'],
  ['phone.graph.type', 'cmd.phone.graph.type'], ['phone.graph.sizeByLinks', 'cmd.phone.graph.sizeByLinks'], ['phone.graph.showAllTypes', 'cmd.phone.graph.showAllTypes'],
  ['phone.graph.open', 'cmd.phone.graph.open'],
];
const PHONE_GRAPH_TITLES: Record<string, string> = {
  'graph.depth1': 'cmd.graph.depth1', 'graph.depth2': 'cmd.graph.depth2', 'graph.depth3': 'cmd.graph.depth3', 'graph.recenter': 'cmd.graph.recenter',
};

/** §11.2: the graph page's commands; the keyed forms from `actions.phoneGraphStatus` while shown (slice GP: no preset
 *  forms, D-2913). */
function graphCommands(ctx: ShellContext, p: (id: string) => Command['run'], vault = false): Command[] {
  const out: Command[] = GRAPH_BARE.map(([id, title]): Command => ({ id, title, section: 'view', needsVault: true, run: p(id) }));
  const status = (a(ctx) as { phoneGraphStatus?: () => { types: string[] } } | undefined)?.phoneGraphStatus?.();
  if (status) {
    for (const key of status.types) out.push({ id: `phone.graph.type:${key.normalize('NFC')}`, title: 'cmd.phone.graph.type', section: 'view', needsVault: true, run: p(`phone.graph.type:${key.normalize('NFC')}`) });
  }
  // The vault graph has no depth and no centre (§24).
  if (!vault) for (const id of PHONE_GRAPH) out.push({ id, title: PHONE_GRAPH_TITLES[id], section: 'view', needsVault: true, run: p(id) });
  return out;
}

/** The desktop list minus the hidden commands and routes not offered, plus the phone's own commands. */
/** Desktop commands whose action needs the editor, which the phone's read view doesn't have: the phone's own command of
 *  the same id (its control's tap) replaces them (FR-UX-03 AC-58, D-2447; QA review of AND-2). */
const PHONE_REPLACES = new Set(['mindmap.showMap', 'mindmap.showList']);

export function phoneCommands(list: readonly Command[], ctx: ShellContext = { vault: null, types: [], counts: {} }): Command[] {
  // AND-5a: on the graph page PHONE_GRAPH runs the phone page's controls (its own entries replace the desktop's).
  // AND-6: likewise while a note's Graph tab is shown (§8.2).
  const graph = onGraphPage(ctx) || graphTabCommand.run !== null;
  const kept = list.filter((c) => !phoneHidden(c.id) && c.id !== 'related.toggleLinked' && !NO_PHONE_GOTO.has(c.id) && !PHONE_REPLACES.has(c.id) && !(graph && PHONE_GRAPH.includes(c.id)));
  const ids = new Set(kept.map((c) => c.id));
  const out = [...kept];
  for (const c of own(ctx)) if (!ids.has(c.id)) out.push(c);
  return out;
}

/** Slice AND-3 (android-edit §4.4; FR-EDT-03 AC-6, D-2505): the slash items the phone offers. */
export const PHONE_SLASH: readonly string[] = ['text', 'heading1', 'heading2', 'heading3', 'bulletList', 'orderedList', 'checklist', 'quote', 'callout', 'codeBlock', 'divider'];

/** `PHONE_SLASH`'s ids in `items`' order. */
export function phoneSlashItems<T extends { id: string }>(items: readonly T[]): T[] {
  return items.filter((i) => PHONE_SLASH.includes(i.id));
}
