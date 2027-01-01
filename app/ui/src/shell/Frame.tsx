// The frame (FR-UX-02, docs/contracts/ms3-shell.md §3.7): title bar with one tab, sidebar, context panel.
import { isAndroid } from '../platform';
import type { ThemeChoice, ThemeSetting } from '../theme/apply';
import { FootButtons } from './ThemeMenu';
import { PopupMenu, type MenuEntry } from './Menu';
import { RemovedLine, RemoveVaultButton, useRecentVaults, vaultMenuCommand } from './recentVaults';
import { vaultColor } from './vaultColor';
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '../i18n/catalog';
import { ipc } from '../ipc/client';
import type { ProgressDto, RecentVaultDto, TypeDefDto, VaultInfo } from '../ipc/types';
import { Disabled } from './Disabled';
import { Icon, typeIconName } from './Icon';
import { Placeholder } from './Placeholder';
import { JobStatus } from '../jobs/status';
import { ImportStatus } from '../import/ImportStatus';
import { NotUpdatedEntry } from '../jobs/notUpdated';
import { BacklinksPanel, useBacklinkCount, type OpenMention } from '../links/BacklinksPanel';
import { GraphPanel, type GraphPanelProps } from '../graph/GraphPanel';
import { RelatedPanel, type RelatedPanelProps } from '../related/RelatedPanel';
import { localDate } from '../zone';
import { longDate } from '../daily/Calendar';
import { PANEL_TABS, ROUTES, SHORTCUTS, showDue } from './registry';

const keysOf = (command: string) => t('shortcut.keys', { keys: SHORTCUTS.find((s) => s.command === command)?.keys ?? '' });
import type { Route } from './routes';
import type { TypeEntry } from './types';
import { PinnedSection } from '../pinned/PinnedSection';
import { PinContextMenu } from '../pinned/PinMenu';
import { pinDragSource } from '../pinned/drag';
import { typePinnable } from '../pinned/model';
import { useTags } from '../tags/store';
import { useQueries } from '../queries/store';

/** D-219: the open vault in the title bar; its menu lists the recent vaults and the vault actions (FR-VLT-01 AC-16). */
export type VaultSwitcherProps = {
  vault: VaultInfo;
  onOpenPath: (path: string) => void;
  onOpenFolder: () => void;
  onCreate: () => void;
  onSettings: () => void;
  /** Slice AND-2 (android-phone §9.10): the phone's `Switch vault…` button on settings/vault opens the same menu. */
  label?: string;
};

export function VaultSwitcher({ vault, onOpenPath, onOpenFolder, onCreate, onSettings, label }: VaultSwitcherProps) {
  const button = useRef<HTMLButtonElement>(null);
  const vaults = useRecentVaults(vault.path);
  const { list: recent, removed } = vaults;
  const open = recent !== null;
  const close = () => vaults.close();
  const toggle = () => { if (open) close(); else void vaults.load(); };
  const menu = () => button.current?.parentElement?.querySelector<HTMLElement>('[data-popup="vaults"]') ?? null;
  const undoButton = () => menu()?.querySelector<HTMLElement>('[data-command="vault.undoRemove"]') ?? null;
  const rows = () => [...(menu()?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? [])];
  const rowOf = (path: string | undefined) => path === undefined ? undefined : rows().find((e) => e.dataset.key?.normalize('NFC') === path.normalize('NFC'));
  // D-3609: the vault whose row gets the focus once the changed list is drawn.
  const focusNext = useRef<string | null>(null);
  useLayoutEffect(() => {
    const next = focusNext.current;
    focusNext.current = null;
    if (next !== null) (rowOf(next) ?? rows()[0])?.focus();
  }, [recent]);
  /** The vault that takes the place of the first of `gone`, or the one before when it was the last (AC-39). */
  const neighbour = (gone: RecentVaultDto[]) => {
    const keys = rows().map((e) => e.dataset.key ?? '');
    const left = keys.filter((k) => !gone.some((g) => g.path === k));
    const first = keys.findIndex((k) => gone.some((g) => g.path === k));
    focusNext.current = keys.slice(first + 1).find((k) => left.includes(k)) ?? left[left.length - 1] ?? null;
  };
  const remove = (r: RecentVaultDto) => vaults.remove(r, neighbour, rowOf(r.path));
  const removeMissing = (l: RecentVaultDto[] | null) => {
    const gone = vaults.missing(l);
    if (gone.length) void vaults.unlist(gone, () => { focusNext.current = vault.path; });
  };
  const undo = () => { void vaults.undo((first) => { focusNext.current = first; }); };
  const command = useRef(() => {});
  // A dialog opened meanwhile (the palette again) keeps the focus: nothing opens over it and nothing is removed.
  command.current = () => { void vaults.load(() => !document.querySelector('[role="dialog"]')).then((l) => removeMissing(l)); };
  useEffect(() => {
    if (label) return undefined;
    const run = () => command.current();
    vaultMenuCommand.removeMissing = run;
    return () => { if (vaultMenuCommand.removeMissing === run) vaultMenuCommand.removeMissing = null; };
  }, [label]);
  // ⌫ and ⌦ do what the row's × does; ⇥ goes to Undo and back (AC-39).
  const lastRow = useRef<HTMLElement | null>(null);
  const onKey = (e: React.KeyboardEvent, focused: HTMLElement | null): boolean => {
    const r = focused?.getAttribute('role') === 'menuitemradio' ? recent?.find((x) => x.path === focused.dataset.key) : undefined;
    if ((e.key === 'Backspace' || e.key === 'Delete') && r) {
      e.preventDefault();
      if (!e.repeat) remove(r);
      return true;
    }
    if (e.key === 'Tab') {
      const u = undoButton();
      if (!u) return false;
      e.preventDefault();
      if (focused === u) (lastRow.current?.isConnected ? lastRow.current : rows()[0])?.focus();
      else if (r) { lastRow.current = focused; u.focus(); }
      return true;
    }
    return false;
  };
  const entries: MenuEntry[] = [];
  for (const [i, r] of (recent ?? []).slice(0, 9).entries()) {
    const current = vaults.isOpen(r);
    // D-2910 (FR-VLT-01 AC-35): a synced vault reads as on the Android chooser (FR-VLT-01 AC-32): no private path, the mark.
    const synced = r.synced === true;
    entries.push({
      kind: 'radio',
      key: r.path,
      checked: current,
      disabled: !r.exists,
      content: (
        <>
          <span className="vault-dot" aria-hidden="true" style={{ background: `var(--type-${vaultColor(r.path)})` }} />
          <span className="menu-text">
            <span className="menu-title" data-user-content>{r.name}</span>
            {synced
              ? <span className="menu-sub">{t('chooser.android.ownStorage')}</span>
              : <span className="menu-sub" data-user-content>{r.path}</span>}
          </span>
          {synced && <span className="vault-mark"><Icon name="cloud" size={12} />{t('sync.mark')}</span>}
          {!r.exists && <span className="menu-note">{t('vault.notFound')}</span>}
          <kbd>{`⌃⌘${i + 1}`}</kbd>
        </>
      ),
      shortcuts: current ? undefined : 'Backspace Delete',
      beside: current ? undefined : <RemoveVaultButton name={r.name} tabIndex={-1} disabled={vaults.isLeaving(r)} onRemove={() => remove(r)} />,
      onChoose: () => { close(); if (current) { button.current?.focus(); return; } onOpenPath(r.path); },
    });
  }
  const gone = vaults.missing(recent).length;
  entries.push(
    { kind: 'line', key: 'removed', content: <RemovedLine removed={removed} onUndo={undo} /> },
    { kind: 'separator' },
    ...(gone > 1 ? [{ kind: 'item', key: 'removeMissing', command: 'vault.removeMissing', content: <span className="menu-title">{t('vault.removeMissing', { count: gone })}</span>, onChoose: () => removeMissing(recent) } as MenuEntry] : []),
    { kind: 'item', key: 'open', content: <span className="menu-title">{t('cmd.openFolderAsVault')}</span>, onChoose: () => { close(); onOpenFolder(); } },
    { kind: 'item', key: 'create', content: <span className="menu-title">{t('cmd.createVault')}</span>, onChoose: () => { close(); onCreate(); } },
    { kind: 'item', key: 'settings', content: <span className="menu-title">{t('vault.settings')}</span>, onChoose: () => { close(); onSettings(); } },
  );
  return (
    <>
      {label ? (
        <button ref={button} tabIndex={0} type="button" className="phone-button" aria-haspopup="menu" aria-expanded={open} data-command="vault.switch" onClick={toggle}>{label}</button>
      ) : <button ref={button} tabIndex={0} type="button" className="vault-switcher" aria-label={t('vault.switch', { name: vault.name })}
        aria-haspopup="menu" aria-expanded={open} data-command="vault.switch" onClick={toggle}>
        <span className="vault-dot" aria-hidden="true" style={{ background: `var(--type-${vaultColor(vault.path)})` }} />
        <span className="vault-name" data-user-content>{vault.name}</span>
      </button>}
      {open && <PopupMenu label={t('vault.menu')} anchor={button.current} entries={entries} onClose={close} popupId="vaults" disabledFocusable onKeyDownExtra={onKey}
        keepOpenOn={() => [document.querySelector<HTMLElement>('.phone-sheet-layer')]} />}
      {vaults.question}
    </>
  );
}

export function TitleBar({ name, icon, progress, onToggleSidebar, canBack, canForward, onBack, onForward, switcher }: {
  switcher?: VaultSwitcherProps;
  name: React.ReactNode;
  icon: string;
  progress: ProgressDto | null;
  onToggleSidebar: () => void;
  canBack: boolean;
  canForward: boolean;
  onBack: () => void;
  onForward: () => void;
}) {
  return (
    <header className="titlebar" data-tauri-drag-region>
      <div className="titlebar-controls">
        <button tabIndex={0} type="button" className="icon-button" aria-label={t('cmd.toggleSidebar')} data-command="view.toggleSidebar" onClick={onToggleSidebar}>
          <Icon name="sidebar" />
        </button>
        {switcher && <VaultSwitcher {...switcher} />}
        {/* FR-NAV-03 (D-165): without history in a direction the button is aria-disabled, with no "Coming in" note. */}
        <button tabIndex={0} type="button" className="icon-button" aria-label={t('ctl.back')} aria-disabled={!canBack || undefined} data-command="nav.back" onClick={() => canBack && onBack()}>
          <Icon name="back" />
        </button>
        <button tabIndex={0} type="button" className="icon-button" aria-label={t('ctl.forward')} aria-disabled={!canForward || undefined} data-command="nav.forward" onClick={() => canForward && onForward()}>
          <Icon name="forward" />
        </button>
      </div>
      <div className="titlebar-tabs" role="tablist" aria-label={t('frame.tabs')} data-tauri-drag-region>
        <span className="tab" role="tab" aria-selected="true" tabIndex={0} data-command="tab.current">
          <Icon name={icon} />
          <span className="tab-name">{name}</span>
        </span>
        <Disabled control="ctl.newTab" ariaLabel={t('ctl.newTab')} className="icon-button"><Icon name="plus" /></Disabled>
      </div>
      <div className="titlebar-status" data-tauri-drag-region>
        <ImportStatus />
        <JobStatus />
        <NotUpdatedEntry />
        {progress && progress.state === 'running' && (
          <span className="progress" role="status" aria-label={t('progress.label')}>
            <progress max={progress.total || 1} value={progress.done} />
            {t('progress.running', { done: progress.done, total: progress.total })}
          </span>
        )}
        {progress && progress.state === 'cancelled' && (
          <span className="progress" role="status" aria-label={t('progress.label')}>{t('progress.cancelled')}</span>
        )}
      </div>
    </header>
  );
}

type Entry = { id: string; label: string; icon: string; kbd?: string };
// `kbd` holds a command id; its keys are rendered through the catalog at render time.
const TOP: Entry[] = [
  { id: 'inbox', label: 'route.inbox', icon: 'inbox' },
  { id: 'today', label: 'route.today', icon: 'calendar', kbd: 'daily.today' },
  { id: 'tasks', label: 'route.tasks', icon: 'task' },
];
const BOTTOM: Entry[] = [
  // 6A (D-618): the Trash, last, without a count.
  { id: 'trash', label: 'route.trash', icon: 'trash' },
];

let savedScroll = 0;

/** R83 (D-700): the Tags header (`All <n> ›`, opens `tags`) and the five most recently used tags with their counts. */
/** D-761 (tags.md R83): one `Tags` entry with the number of tags; current on `tags` and every `tag/<key>`. */
function SidebarTags({ route, onGo }: { route: Route; onGo: (r: Route) => void }) {
  const count = useTags().length;
  const current = route.id === 'tags' || route.id === 'tag/<key>';
  return (
    <div className="sidebar-group">
      <a tabIndex={0} href="#" className={`entry ${current ? 'current' : ''}`} aria-current={current ? 'page' : undefined} data-command="tags.go"
        aria-label={t('frame.tags')} aria-description={t('tags.sidebarCount', { count })} onClick={(ev) => { ev.preventDefault(); onGo({ id: 'tags' }); }}>
        <Icon name="hash" dataIcon="tags" />
        <span className="entry-label">{t('frame.tags')}</span>
        <span className="count">{count}</span>
      </a>
    </div>
  );
}

/** Slice Q (queries.md R143, FR-NAV-04 AC-12): `Queries` with the number of listed queries (unreadable included, trash
 *  excluded), after Tags and before Trash; current on `queries` and every `query/<name>`. */
function SidebarQueries({ route, onGo }: { route: Route; onGo: (r: Route) => void }) {
  const count = useQueries()?.length ?? 0;
  const current = route.id === 'queries' || route.id === 'query/<name>';
  return (
    <div className="sidebar-group">
      <a tabIndex={0} href="#" className={`entry ${current ? 'current' : ''}`} aria-current={current ? 'page' : undefined} data-command="queries.go"
        aria-label={t('queries.title')} aria-description={t('queries.count', { count })} onClick={(ev) => { ev.preventDefault(); onGo({ id: 'queries' }); }}>
        <span className="query-entry-icon"><Icon name="query" dataIcon="query" /></span>
        <span className="entry-label">{t('queries.title')}</span>
        <span className="count">{count}</span>
      </a>
    </div>
  );
}

/** Slice VG (v1-graph §24.5; graph-vault.md R273; D-3351): `Graph` after `Queries`, the Lucide `network` icon, no count;
 *  current while the vault graph shows. On the Mac and on the phone's Menu page. */
function SidebarGraph({ route, onGo }: { route: Route; onGo: (r: Route) => void }) {
  const current = route.id === 'graph';
  return (
    <div className="sidebar-group">
      <a tabIndex={0} href="#" className={`entry ${current ? 'current' : ''}`} aria-current={current ? 'page' : undefined} data-command="graph.vault"
        onClick={(ev) => { ev.preventDefault(); if (!current) onGo({ id: 'graph' }); }}>
        <Icon name="network" dataIcon="graph" />
        <span className="entry-label">{t('nav.graph')}</span>
      </a>
    </div>
  );
}

/** Today's local date, re-read every 30 s so the sidebar follows midnight within 60 s (D-327). */
function useToday(): string {
  const [d, setD] = useState(() => localDate(Date.now()));
  useEffect(() => {
    const i = setInterval(() => setD(localDate(Date.now())), 30_000);
    return () => clearInterval(i);
  }, []);
  return d;
}

/** D-3611: the version's line also has `Theme` and `Vault settings`. D-220, D-597: the version at the bottom left opens About and Settings (FR-UX-01 AC-5); no logo in the app. */
function LogoMenu({ onAbout, onSettings, children }: { onAbout: () => void; onSettings: () => void; children: React.ReactNode }) {
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <div className="sidebar-foot">
      <button ref={button} tabIndex={0} type="button" className="logo" aria-label={t('logo.button')} aria-haspopup="menu" aria-expanded={open}
        data-command="app.logoMenu" onClick={() => setOpen((o) => !o)}>
        <span className="app-version">{t('logo.version', { version: __TEGG_VERSION__ })}</span>
      </button>
      {open && (
        <PopupMenu label={t('logo.menu')} anchor={button.current} placement="above" onClose={() => setOpen(false)} entries={[
          // AND-1 (AR-03 AC-11): the phone has no About panel (D-2026).
          ...(isAndroid() ? [] : [{ kind: 'item' as const, key: 'about', content: <span className="menu-title">{t('cmd.about')}</span>, onChoose: () => { setOpen(false); button.current?.focus(); onAbout(); } }]),
          { kind: 'item', key: 'settings', content: <span className="menu-title">{t('logo.settings')}</span>, onChoose: () => { setOpen(false); onSettings(); } },
        ]} />
      )}
      {children}
    </div>
  );
}

export function Sidebar({ route, types, onGo, onSearch, onNewObject, onNewType, onAbout, conflicts = 0, taskCount = 0, inboxCount = 0, onTasks, pinnedCollapsed = false, onPinnedCollapse, onOpenPinned, theme, onTheme, variant }: {
  /** The phone's Menu page (android-menu §3, RA35; AND-2's drawer before): no New object, Search, New type, Trash, type
   *  menus or drags; Pinned is read-only; Settings after Queries. */
  variant?: 'page';
  /** D-3611: the stored theme and the footer's choice. */
  theme: ThemeSetting;
  onTheme: (c: ThemeChoice) => void;
  /** Slice PIN (FR-HOM-02 AC-3): opening a pinned row focuses the page heading (D-130). */
  onOpenPinned?: (r: Route) => void;
  /** Slice PIN (R132, D-1383): the Pinned section's collapsed state, stored per vault by the caller. */
  pinnedCollapsed?: boolean;
  onPinnedCollapse?: (collapsed: boolean) => void;
  /** 5A-1 (R45 R1, D-481): overdue + due today, hidden at 0; the entry opens the last task view. */
  taskCount?: number;
  /** 5B (FR-NAV-04 AC-2): the Inbox query's count; none at 0. */
  inboxCount?: number;
  onTasks?: () => void;
  onAbout: () => void;
  /** 3D: the New type dialog (FR-TYP-01 AC-1). */
  onNewType: () => void;
  route: Route;
  types: TypeEntry[];
  onGo: (r: Route) => void;
  /** D-759: the `Search` button opens the `search` route with the caret in its field. */
  onSearch: () => void;
  onNewObject: (anchor?: HTMLElement | null) => void;
  /** Open conflicts; the entry shows only while there are some (FR-SYN-04 AC-6, D-177). */
  conflicts?: number;
}) {
  const page = variant === 'page';
  const scroller = useRef<HTMLDivElement>(null);
  // Slice PIN (R134): the Types entries' `<Type> actions` menu (D-1392).
  const [typeMenu, setTypeMenu] = useState<{ entry: TypeEntry; anchor: HTMLElement } | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = savedScroll;
    const save = () => { savedScroll = el.scrollTop; };
    el.addEventListener('scroll', save);
    return () => el.removeEventListener('scroll', save);
  }, []);
  const today = useToday();
  const link = (e: Entry) => {
    // 4B (R17): Today is current on today's daily route, with the long date as its description (D-337).
    const isToday = e.id === 'today';
    const isTasks = e.id === 'tasks';
    const current = isToday ? route.id === 'daily/YYYY-MM-DD' && route.param === today : isTasks ? route.id === 'tasks' || route.id === 'tasks/kanban' || (route.id === 'type/<type>' && route.param?.normalize('NFC') === 'task') : route.id === e.id;
    const go = (ev: React.MouseEvent) => { ev.preventDefault(); if (isTasks && onTasks) onTasks(); else onGo({ id: e.id }); };
    // R62: the Inbox count's description is also hidden text after the entry, so the macOS accessibility tree (L6)
    // carries `13 items to review`; WebKit exposes `aria-description` to VoiceOver only.
    const described = e.id === 'inbox' && inboxCount > 0;
    const a = (
      <a tabIndex={0} key={e.id} href="#" className={`entry ${current ? 'current' : ''}`} aria-current={current ? 'page' : undefined} data-command={isToday ? 'daily.today' : isTasks ? 'tasks.go' : `goto.${e.id}`} onClick={go}
        {...(isToday ? { 'aria-label': t(e.label), 'aria-description': longDate(today) } : {})}
        {...(e.id === 'inbox' && inboxCount > 0 ? { 'aria-label': t(e.label), 'aria-description': t('sidebar.inboxCount', { count: inboxCount }) } : {})}
        {...(isTasks && taskCount > 0 ? { 'aria-label': t(e.label), 'aria-description': t('sidebar.tasksCount', { count: taskCount }) } : {})}
        {...(() => { const d = ROUTES.find((r) => r.id === e.id); return d && !d.status.built && d.status.due ? { 'aria-description': t('due.comingIn', { due: showDue(d.status.due) }) } : {}; })()}>
        <Icon name={e.icon} />
        {e.kbd && !page ? (
          <>
            <span className="entry-label">{t(e.label)}</span>
            <kbd>{keysOf(e.kbd)}</kbd>
          </>
        ) : (isTasks && taskCount > 0) || (e.id === 'inbox' && inboxCount > 0) ? (
          <>
            <span className="entry-label">{t(e.label)}</span>
            <span className="count">{isTasks ? taskCount : inboxCount}</span>
          </>
        ) : (
          t(e.label)
        )}
      </a>
    );
    return described ? (
      <Fragment key={e.id}>
        {a}
        <span className="sr-only">{t('sidebar.inboxCount', { count: inboxCount })}</span>
      </Fragment>
    ) : a;
  };
  return (
    <nav className="sidebar" aria-label={t(page ? 'phone.drawer' : 'frame.sidebar')}>
      <div className="sidebar-scroll" ref={scroller}>
        {/* D-759 (boards Main, TagsAll): a filled `New object` button and the `Search` icon button on one row. */}
        {!page && <div className="sidebar-top">
          <button tabIndex={0} type="button" className="sidebar-new" aria-label={t('cmd.newObject')} data-command="object.new" onClick={(e) => { e.currentTarget.focus(); onNewObject(e.currentTarget); }}>
            <Icon name="plus" size={14} />
            <span className="entry-label">{t('cmd.newObject')}</span>
            <kbd>{keysOf('object.new')}</kbd>
          </button>
          <button tabIndex={0} type="button" className="icon-button bordered search-button" aria-label={t('frame.search')} title={t('frame.searchTip', { keys: SHORTCUTS.find((s) => s.command === 'goto.search')?.keys ?? '' })}
            data-command="goto.search" onClick={onSearch}>
            <Icon name="search" size={15} />
          </button>
        </div>}
        <div className="sidebar-group">
          {TOP.map(link)}
          {conflicts > 0 && (
            <a tabIndex={0} href="#" className={`entry conflicts-entry ${route.id === 'conflicts' ? 'current' : ''}`} aria-current={route.id === 'conflicts' ? 'page' : undefined}
              data-command="goto.conflicts" onClick={(ev) => { ev.preventDefault(); onGo({ id: 'conflicts' }); }}>
              <Icon name="conflict" />
              <span className="entry-label">{t('route.conflicts')}</span>
              <span className="count">{conflicts}</span>
            </a>
          )}
        </div>
        {/* Slice PIN (R132, D-1375): Pinned between the top group and Types. */}
        <PinnedSection route={route} types={types} onGo={onOpenPinned ?? onGo} collapsed={pinnedCollapsed} onCollapse={(c) => onPinnedCollapse?.(c)} readOnly={page} />
        <div className="section-head">
          <span>{t('frame.types')}</span>
          {!page && <button tabIndex={0} type="button" className="icon-button small" aria-label={t('frame.newType')} title={t('frame.newType')} data-command="type.new"
            onClick={(e) => { e.currentTarget.focus(); onNewType(); }}>
            <Icon name="plus" size={14} />
          </button>}
        </div>
        <ul className="types" aria-label={t('frame.types')} role={page ? 'list' : undefined}>
          {types.map((e) => {
            const current = route.id === 'type/<type>' && route.param === e.key;
            return (
              <li key={e.key} aria-description={!e.defined ? t('frame.noTypeDefinition') : e.invalid ? t('frame.invalidType') : undefined}>
                <a
                  href="#"
                  tabIndex={0}
                  className={`entry type-entry ${current ? 'current' : ''}`}
                  aria-current={current ? 'page' : undefined}
                  aria-label={page ? undefined : t('frame.typeEntry', { plural: e.plural, count: e.count })}
                  aria-description={!e.defined ? t('frame.noTypeDefinition') : e.invalid ? t('frame.invalidType') : undefined}
                  data-command={`goto.type:${e.key}`}
                  data-type={e.key.normalize('NFC')}
                  style={{ ['--type' as string]: `var(--type-${e.color || 'gray'})` }}
                  onClick={(ev) => { ev.preventDefault(); onGo({ id: 'type/<type>', param: e.key }); }}
                  {...(page ? {} : {
                    onContextMenu: (ev: React.MouseEvent<HTMLAnchorElement>) => { ev.preventDefault(); setTypeMenu({ entry: e, anchor: ev.currentTarget }); },
                    onKeyDown: (ev: React.KeyboardEvent<HTMLAnchorElement>) => { if (ev.key === 'F10' && ev.shiftKey) { ev.preventDefault(); setTypeMenu({ entry: e, anchor: ev.currentTarget }); } },
                    ...(typePinnable(e.key) ? pinDragSource({ request: { kind: 'type', key: e.key }, label: e.plural, icon: typeIconName(e.key, e.icon), color: e.color }) : {}),
                  })}
                >
                  {/* Slice OC (D-2103, D-2110): `data-icon` is the type's icon as written. */}
                  <span className="type-icon"><Icon name={typeIconName(e.key, e.icon)} dataIcon={e.icon || undefined} /></span>
                  <span className="entry-label" data-user-content title={e.plural}>
                    {e.plural}
                    {!e.defined && <span className="undefined-mark" aria-hidden="true" title={t('frame.noTypeDefinition')} />}
                    <span className="count">{"\u00a0"}{e.count}</span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
        {typeMenu && (
          <PinContextMenu label={t('typeEntry.menu', { name: typeMenu.entry.name })} anchor={typeMenu.anchor}
            target={typePinnable(typeMenu.entry.key) ? { request: { kind: 'type', key: typeMenu.entry.key }, label: typeMenu.entry.plural } : null}
            onOpen={() => onGo({ id: 'type/<type>', param: typeMenu.entry.key })}
            onClose={() => { const a = typeMenu.anchor; setTypeMenu(null); if (a.isConnected) a.focus(); }} />
        )}
        <SidebarTags route={route} onGo={onGo} />
        <SidebarQueries route={route} onGo={onGo} />
        <SidebarGraph route={route} onGo={onGo} />
        {page ? (
          <div className="sidebar-group">
            <a tabIndex={0} href="#" className={`entry ${route.id === 'settings' || route.id.startsWith('settings/') ? 'current' : ''}`}
              aria-current={route.id === 'settings' ? 'page' : undefined} data-command="goto.settings"
              onClick={(ev) => { ev.preventDefault(); onGo({ id: 'settings' }); }}>
              <Icon name="gear" />
              <span className="entry-label">{t('phone.settings')}</span>
            </a>
          </div>
        ) : <div className="sidebar-group">{BOTTOM.map(link)}</div>}
      </div>
      <LogoMenu onAbout={onAbout} onSettings={() => onGo({ id: page ? 'settings' : 'settings/appearance' })}>
        <FootButtons theme={theme} onTheme={onTheme} onVaultSettings={() => onGo({ id: 'settings/vault' })} phone={page} />
      </LogoMenu>
    </nav>
  );
}

export function ContextPanel({ tab, onTab, backlinks, related, graph, width, room, limits, onWidth }: {
  tab: string; onTab: (t: 'backlinks' | 'related' | 'graph') => void;
  /** 4A: the Backlinks tab's content (FR-LNK-01). */
  backlinks?: { path: string; date?: string; types: TypeDefDto[]; refresh: number; onOpen: OpenMention; focusFirst: number };
  /** Slice REL (v1-related §3.1): the Related tab's content. */
  related?: RelatedPanelProps;
  /** G2 (v1-graph §15.2): the Graph tab's content; its canvas follows the drawn width. */
  graph?: Omit<GraphPanelProps, 'width'>;
  /** D-634: the stored width (clamped to the limits), the room the centre pane leaves, [min, max, default], and the
   * store, called when a drag ends or a key changes the width. */
  width: number; room: number; limits: [number, number, number]; onWidth: (w: number) => void;
}) {
  const current = PANEL_TABS.find((p) => p.id === tab) ?? PANEL_TABS[0];
  const [count, setCount] = useState(0);
  const [min, max, initial] = limits;
  const [dragging, setDragging] = useState<number | null>(null);
  const drag = useRef<{ x: number; w: number } | null>(null);
  const clamp = (w: number) => Math.min(Math.max(Math.round(w), min), max);
  const drawn = Math.min(dragging ?? width, room);
  const onKey = (e: { key: string; preventDefault: () => void }) => {
    const next = e.key === 'ArrowLeft' ? width + 16 : e.key === 'ArrowRight' ? width - 16 : e.key === 'Home' ? min : e.key === 'End' ? max : null;
    if (next === null) return;
    e.preventDefault();
    onWidth(clamp(next));
  };
  return (
    <aside className="context-panel" aria-label={t('frame.contextPanel')} data-preview-side="left" style={{ width: drawn }}
      data-resizing={dragging !== null ? '' : undefined}>
      <div role="separator" tabIndex={0} className="panel-resizer" aria-label={t('panel.resize')} aria-orientation="vertical"
        aria-valuemin={min} aria-valuemax={max} aria-valuenow={drawn}
        onKeyDown={onKey}
        onDoubleClick={() => onWidth(initial)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = { x: e.clientX, w: drawn };
        }}
        onPointerMove={(e) => { const d = drag.current; if (d) setDragging(clamp(d.w + d.x - e.clientX)); }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          setDragging(null);
          if (d && e.clientX !== d.x) onWidth(clamp(d.w + d.x - e.clientX));
        }}
        onPointerCancel={() => { drag.current = null; setDragging(null); }} />
      {/* Slice REL (D-1754, related.md FR-UX-03 AC-49): one Tab stop, the selected tab (the WAI-ARIA tabs pattern), so ⇧Tab
          from a tab panel reaches its own tab; ←/→, Home and End move to and select another tab. */}
      <div className="panel-tabs" role="tablist" onKeyDown={(e) => {
        const at = PANEL_TABS.findIndex((p) => p.id === (document.activeElement as HTMLElement | null)?.dataset.tab);
        if (at < 0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey) return;
        const n = PANEL_TABS.length;
        const to = e.key === 'ArrowRight' ? (at + 1) % n : e.key === 'ArrowLeft' ? (at + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
        if (to < 0) return;
        e.preventDefault();
        const next = PANEL_TABS[to];
        (e.currentTarget.querySelector(`[data-tab="${next.id}"]`) as HTMLElement | null)?.focus();
        if (next.id !== current.id) onTab(next.id);
      }}>
        {PANEL_TABS.map((p) => (
          <button tabIndex={p.id === current.id ? 0 : -1}
            key={p.id}
            data-tab={p.id}
            type="button"
            role="tab"
            aria-selected={p.id === current.id}
            aria-label={t(p.name)}
            aria-description={p.id === 'backlinks' && count > 0 ? t('backlinks.count', { count }) : !p.status.built && p.status.due ? t('due.comingIn', { due: showDue(p.status.due) }) : undefined}
            className={p.id === current.id ? 'on' : ''}
            data-command={`panel.${p.id}`}
            onClick={(e) => { e.currentTarget.focus(); onTab(p.id); }}
          >
            {t(p.name)}
            {p.id === 'backlinks' && count > 0 && <span className="tab-badge"> {t('backlinks.badge', { count })}</span>}
          </button>
        ))}
      </div>
      {current.id === 'backlinks' && current.status.built && backlinks
        ? <BacklinksPanel key="backlinks" {...backlinks} onCount={setCount} />
        : current.id === 'related' && current.status.built && related
          ? <RelatedPanel key="related" {...related} />
          : current.id === 'graph' && current.status.built && graph
            ? <GraphPanel key="graph" {...graph} width={drawn} />
            : <Placeholder def={current} compact />}
      {current.id !== 'backlinks' && backlinks && <BadgeCount path={backlinks.path} date={backlinks.date} refresh={backlinks.refresh} onCount={setCount} />}
    </aside>
  );
}

/** Keeps the Backlinks badge current while another tab is shown. */
function BadgeCount({ path, date, refresh, onCount }: { path: string; date?: string; refresh: number; onCount: (n: number) => void }) {
  const n = useBacklinkCount(path, refresh, date);
  useEffect(() => onCount(n), [n]);
  return null;
}
