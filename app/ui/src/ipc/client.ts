// The only module that talks to the shell (architecture §10: UI ↔ core through one client).
// Commands: docs/contracts/ms2-shell.md §2, ms3-shell.md §2.
import { undocs, type ExportDoc } from '@tegg/doc';
import { invoke } from './android';
import { isAndroid } from '../platform';
import { openUrlAllowed } from '../phone/links';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type { GraphAmongRequestDto, GraphAmongResultDto, GraphRequestDto, GraphResultDto, GraphVaultRequestDto } from '../graph/types';
import type { PinOpDto, PinsDto } from './pins';
import type { RecoveryDto } from './types';
import type { ImportProgressDto, ImportResultDto, ImportStatusDto, ImportTransformEvent, Mapping, NewVaultDto, PlanResultDto, ScanInfo, TargetArg, WhereDto } from './import';
import type { QueryDefDto, QueryDto, QueryEnvDto, QueryResultDto, QuerySourceDto, QueryStaleDto, QuerySummaryDto, QueryUsageDto, TaskViewsRestoreDto, ViewUsageDto } from './queries';
import type {
  ChangedDto, ConflictDto, ConflictRowDto, LastOpenedDto, LinkTargetDto, NoteDto, ObjectRowDto, ProgressDto, RecentPlaceDto, RecentVaultDto, SearchPageDto,
  SearchQueryDto, StarterPlanDto, SwitcherItemDto, ConvertCheckDto, TagRowDto, TagObjectRowDto, TagUsageDto, TagNewPathDto, JobStartDto, JobPlanDto, BackupDto, TypeDefDto, TypeDto, TypeOpDto, TypeRowDto, TypeTemplateDto, TypeUsageDto,
  AttributeInputDto, UiStateDto, VaultInfo, VersionDto, WriteResultDto, BacklinksPanelDto, BrokenLinksDto, DuplicateGroupDto,
  LinkCreatePlanDto, LinkCreatedDto, DailyViewDto, DailyDraftDto, DailyCreatedDto, DailyContextDto, EmbedNoteDto,
  NoteRenameDto, JobIdDto, JobReportDto, JobProgressDto, RetryDto, InterruptedDto, TaskListDto, DailyTasksDto,
  InboxRowDto, VaultSettingsDto, ShellSettingsDto, HotkeyStateDto,
  TrashEntryDto, MovedDto, TrashRemovalDto, MediaAddedDto, MediaAddResultDto, StagedMediaResultDto, RelatedDto, CardExampleDto,
  StartStateDto, FoundVaultDto, StorageAccessDto,
  WindowStateDto,
} from './types';

/** Standard-markdown §1: what Google Docs added to a note it saved is taken out where its text enters the UI, with the
 *  file's own version beside it. Nothing after this knows about Docs. */
const cleaned = <T extends { text: string | null }>(n: T): T => (n.text === null ? n : { ...n, text: undocs(n.text) });
const cleanTheirs = <T>(c: T): T => {
  const x = c as { theirs?: unknown } | null;
  return x && typeof x === 'object' && typeof x.theirs === 'string' ? { ...x, theirs: undocs(x.theirs) } as T : c;
};
const conflictCleaned = (e: unknown): never => { throw cleanTheirs(e); };

export const ipc = {
  vaultCurrent: () => invoke<VaultInfo | null>('vault_current'),
  // Slice AND-1 (android-shell §2.2): Android only.
  vaultStart: () => invoke<StartStateDto>('vault_start'),
  vaultFind: () => invoke<FoundVaultDto[]>('vault_find'),
  storageAccess: () => invoke<StorageAccessDto>('storage_access'),
  storageAccessSettings: () => invoke<void>('storage_access_settings'),
  // Slice AND-2 (android-phone §2.2; D-2420, D-2432).
  androidOpenUrl: (url: string) => invoke<void>('android_open_url', { url }),
  androidWindow: (dark: boolean) => invoke<WindowStateDto>('android_window', { dark }),
  // Slice AND-3 (android-edit §2.2; FR-EDT-08 AC-17, CP-4, CP-5): private recovery copies and the keyboard.
  androidRecoveryPut: (copy: RecoveryDto) => invoke<void>('android_recovery_put', { copy }),
  androidRecoveryGet: (path: string, id?: string | null) => invoke<RecoveryDto | null>('android_recovery_get', id ? { path, id } : { path }),
  androidRecoveryDrop: (path: string) => invoke<void>('android_recovery_drop', { path }),
  androidIme: (show: boolean) => invoke<void>('android_ime', { show }),
  // Slice AND-5a (android-graph §2.2, D-3030): the phone's last note, machine-local.
  vaultOpen: (path: string) => invoke<VaultInfo>('vault_open', { path }),
  vaultCreate: (parent: string, name: string, kind: 'empty' | 'starter') => invoke<VaultInfo>('vault_create', { parent, name, kind }),
  vaultPickDir: () => invoke<string | null>('vault_pick_dir'),
  vaultRecent: () => invoke<RecentVaultDto[]>('vault_recent'),
  /** D-3609 (ms3-shell §12.6): off the recent-vaults list, and back at their places. */
  vaultRecentRemove: (paths: string[]) => invoke<RecentPlaceDto[]>('vault_recent_remove', { paths }),
  vaultRecentRestore: (entries: RecentPlaceDto[]) => invoke<void>('vault_recent_restore', { entries }),
  appAbout: () => invoke<void>('app_about'),
  vaultLast: () => invoke<LastOpenedDto | null>('vault_last'),
  vaultTypes: () => invoke<TypeDefDto[]>('vault_types'),
  typeCounts: () => invoke<Record<string, number>>('index_type_counts'),
  list: (type: string) => invoke<ObjectRowDto[]>('index_list', { type }),
  search: (query: SearchQueryDto) => invoke<SearchPageDto>('index_search', { query }),
  switcher: (q: string, limit = 30) => invoke<SwitcherItemDto[]>('index_switcher', { q, limit }),
  noteRead: (path: string) => invoke<NoteDto>('note_read', { path }).then(cleaned),
  /** 3D (ms3-shell §14.3): the one creation path's write; the core picks the type's folder and the file name. */
  noteCreate: (type: string, title: string, text: string) => invoke<string>('note_create', { type, title, text }),
  navOpened: (path: string | null, route?: string) => invoke<void>('nav_opened', route ? { path, route } : { path }),
  /** D-1511 (ms3-shell §12.2): macOS's `Swipe between pages` scrolls with two fingers; asked at start and at window focus. */
  navSwipeScroll: () => invoke<boolean>('nav_swipe_scroll'),
  uiStateGet: () => invoke<UiStateDto>('ui_state_get'),
  uiStateSet: (state: UiStateDto) => invoke<void>('ui_state_set', { state }),
  perfMark: (name: string) => invoke<void>('perf_mark', { name }),
  /** A mark in the `frame`/`ms` form (android-phone §12.3: `mindmap-zoom`). */
  perfMarkFrame: (name: string, frame: number, ms: number) => invoke<void>('perf_mark', { name, frame, ms }),
  /** NFR-PERF-06 AC-3 (D-199): one typing-latency record per keystroke. */
  /** A timed mark (`TEGG_PERF_LOG`, FR-MMP-02 AC-14 `mindmap-layout`). */
  perfTimed: (mark: string, ms: number) => invoke<void>('perf_mark', { name: mark, mark, ms }),
  perfKey: (frame: number, ms: number) => invoke<void>('perf_mark', { name: 'key', mark: 'key', frame, ms }),
  /** Slice OL (v1-outline §8): a refresh's rows painted, `ms` after the last printable key. */
  perfOutline: (frame: number, ms: number) => invoke<void>('perf_mark', { name: 'outline', mark: 'outline', frame, ms }),
  // 3C (ms3-shell §13.2).
  noteWrite: (path: string, text: string, base: VersionDto | null) => invoke<WriteResultDto>('note_write', { path, text, base }).catch(conflictCleaned),
  noteCreateExact: (path: string, text: string) => invoke<VersionDto>('note_create_exact', { path, text }),
  noteTrash: (path: string, base: VersionDto) => invoke<string>('note_trash', { path, base }),
  // 6A (ms6-trash-media §4).
  trashList: () => invoke<TrashEntryDto[]>('trash_list'),
  objectTrash: (path: string, base: VersionDto) => invoke<MovedDto[]>('object_trash', { path, base }),
  trashRestore: (path: string) => invoke<MovedDto[]>('trash_restore', { path }),
  trashDelete: (paths: string[]) => invoke<TrashRemovalDto>('trash_delete', { paths }),
  trashEmpty: () => invoke<TrashRemovalDto>('trash_empty'),
  mediaAdd: (bytes: Uint8Array, name: string, owner: { path: string; title: string } | null, date: string) =>
    invoke<MediaAddedDto>('media_add', bytes, { headers: { 'x-tegg-name': encodeURIComponent(name), 'x-tegg-date': date, ...(owner ? { 'x-tegg-owner': encodeURIComponent(owner.path), 'x-tegg-owner-title': encodeURIComponent(owner.title) } : {}) } }),
  mediaAddPaths: (paths: string[], owner: { path: string; title: string } | null, date: string) =>
    invoke<MediaAddResultDto[]>('media_add_paths', { paths, owner: owner?.path ?? null, ownerTitle: owner?.title ?? null, date }),
  mediaPick: (kind: 'any' | 'image' | 'pdf') => invoke<string[]>('media_pick', { kind }),
  mediaOpen: (path: string) => invoke<void>('media_open', { path }),
  mediaReveal: (path: string) => invoke<void>('media_reveal', { path }),
  captureMediaBytes: (bytes: Uint8Array, name: string) => invoke<StagedMediaResultDto[]>('capture_media_add', bytes, { headers: { 'x-tegg-name': encodeURIComponent(name) } }),
  captureMediaPaths: (paths: string[]) => invoke<StagedMediaResultDto[]>('capture_media_add', { paths }),
  captureMediaPick: () => invoke<StagedMediaResultDto[]>('capture_media_add', { pick: true }),
  /** ms5-tasks §11.6 (D-492): deletes a note only while it is still `base` (a conversion's undo). */
  noteDiscard: (path: string, base: VersionDto) => invoke<void>('note_discard', { path, base }),
  tags: () => invoke<TagRowDto[]>('index_tags'),
  // 4D-lite (ms4-tags §3, §4.4, §5.2).
  tagObjects: (key: string) => invoke<TagObjectRowDto[]>('tag_objects', { key }),
  /** D-784 (ms4-tags §1.6): All tags' `<m> tagged objects` in one read. */
  taggedObjects: () => invoke<number>('index_tagged_objects'),
  tagUsage: (key: string) => invoke<TagUsageDto>('tag_usage', { key }),
  tagNewPath: (name: string) => invoke<TagNewPathDto>('tag_new_path', { name }),
  tagRename: (from: string, to: string) => invoke<JobStartDto>('tag_rename', { from, to }),
  tagDelete: (key: string) => invoke<JobStartDto>('tag_delete', { key }),
  // 4E-2 (ms4-jobs §14.9.6): both stop in `confirm`; the dialogs read `jobPlan`.
  valueRemoveStart: (type: string, key: string) => invoke<JobStartDto>('value_remove_start', { type, key }),
  /** ms4-jobs §15.5: stops in `confirm`; `job_plan` has the count. */
  reviewSwitchStart: (type: string, on: boolean) => invoke<JobStartDto>('review_switch_start', { type, on }),
  /** ms4-jobs §16.4: the one-off review backfill; `jobId` null when it doesn't run (done mark, the phone). */
  reviewBackfillStart: () => invoke<{ jobId: number | null }>('review_backfill_start'),
  typeDeleteStart: (type: string) => invoke<JobStartDto>('type_delete_start', { type }),
  // Slice SM-3 (standard-markdown-writing §5).
  /** `atOpen`: the check the app makes on its own; a vault whose question was answered isn't counted. */
  convertCheck: (atOpen = false) => invoke<ConvertCheckDto>('convert_check', { atOpen }),
  convertDismiss: () => invoke<void>('convert_dismiss'),
  vaultConvert: () => invoke<JobStartDto>('vault_convert'),
  mergeStart: (keep: string, others: string[]) => invoke<JobStartDto>('merge_start', { keep, others }),
  jobPlan: (jobId: number) => invoke<JobPlanDto | null>('job_plan', { jobId }),
  backupReveal: (name: string) => invoke<void>('backup_reveal', { name }),
  conflicts: () => invoke<ConflictRowDto[]>('index_conflicts'),
  /** The open note is saved, or the user chose to quit anyway (D-196). */
  appQuit: () => invoke<void>('app_quit'),
  linkResolve: (from: string, targets: string[]) => invoke<LinkTargetDto[]>('link_resolve', { from, targets }),
  // Slice AND-2 (android-phone §2.2, NFR-SEC-01 AC-4): on Android a link leaves through the system, percent-encoded;
  // `open_external` is never invoked there, and other schemes do nothing.
  openExternal: (url: string): Promise<void> => {
    if (!isAndroid()) return invoke<void>('open_external', { url });
    if (!openUrlAllowed(url)) return Promise.resolve();
    return invoke<void>('android_open_url', { url: new URL(url.trim()).href });
  },
  // 3D (ms3-shell §14.3).
  typeGet: (key: string) => invoke<TypeDto | null>('type_get', { key }),
  typeCreate: (name: string, plural: string, folder?: string) => invoke<TypeDto>('type_create', { name, plural, folder: folder ?? null }),
  typePatch: (key: string, base: VersionDto | null, ops: TypeOpDto[]) => invoke<TypeDto>('type_patch', { key, base, ops }),
  // 4E-1 (ms4-jobs §14.7).
  typeMovePlan: (paths: string[], toType: string) => invoke<{ rows: { from: string; name: string; kind: string; value: string | null; default: string; offered: { key: string; name: string }[]; fixed: boolean }[]; needsDialog: boolean }>('type_move_plan', { paths, toType }),
  typeMove: (paths: string[], toType: string, mapping: { from: string; to: string }[], review: boolean, bulk = false) => invoke<{ jobId: number | null }>('type_move', bulk && paths.length === 1 ? { paths, toType, mapping, review, bulk } : { paths, toType, mapping, review }), // more than one path is bulk anyway
  folderMovePreview: (type: string, folder: string) => invoke<{ count: number }>('folder_move_preview', { type, folder }),
  tidyNow: () => invoke<{ jobId: number | null }>('tidy_now', {}),
  jobsReady: () => invoke<null>('jobs_ready', {}),
  typeDelete: (key: string, base: VersionDto) => invoke<string[]>('type_delete', { key, base }),
  typeTemplate: (key: string) => invoke<TypeTemplateDto | null>('type_template', { key }),
  typeUsage: (type: string) => invoke<TypeUsageDto>('type_usage', { type }),
  typeRows: (type: string) => invoke<TypeRowDto[]>('index_type_rows', { type }),
  starterPlan: () => invoke<StarterPlanDto>('starter_plan'),
  starterAdd: () => invoke<StarterPlanDto>('starter_add'),
  // 4A (ms4-links §4).
  backlinks: (path: string) => invoke<BacklinksPanelDto>('index_backlinks', { path }),
  /** Slice REL (v1-related §2): the Related list of the object at `path` (NFC); read-only. */
  related: (path: string, showLinked: boolean) => invoke<RelatedDto>('index_related', { path, showLinked }),
  /** Slice OC (v1-cards §4.1): the type's example card (its most recently modified object, every candidate key). */
  typeCardExample: (key: string) => invoke<CardExampleDto | null>('type_card_example', { key }),
  brokenLinks: () => invoke<BrokenLinksDto>('index_broken_links'),
  duplicateTitles: () => invoke<DuplicateGroupDto[]>('index_duplicate_titles'),
  linkCreatePlan: (from: string, target: string, relationTo: string[] | null) => invoke<LinkCreatePlanDto>('link_create_plan', { from, target, relationTo }),
  linkCreate: (from: string, target: string, expect: LinkCreatePlanDto, text: string, asType?: string) => invoke<LinkCreatedDto>('link_create', { from, target, expect, text, ...(asType ? { asType } : {}) }),
  // 4B (ms4-daily §4).
  dailyView: (date: string) => invoke<DailyViewDto>('daily_view', { date }),
  dailyDates: (year: number, month: number) => invoke<string[]>('daily_dates', { year, month }),
  dailyDraft: (date: string) => invoke<DailyDraftDto>('daily_draft', { date }),
  dailyCreate: (date: string, text: string) => invoke<DailyCreatedDto>('daily_create', { date, text }),
  dailyBacklinks: (date: string) => invoke<BacklinksPanelDto>('daily_backlinks', { date }),
  dailyContext: (date: string, start: string, end: string, limit: number) => invoke<DailyContextDto>('daily_context', { date, start, end, limit }),
  // 5A-1 (ms5-tasks §3).
  taskList: () => invoke<TaskListDto>('task_list'),
  dailyTasks: (date: string, start: string, end: string, today: string, limit: number) => invoke<DailyTasksDto>('daily_tasks', { date, start, end, today, limit }),
  // 4C (ms4-jobs §4).
  noteRename: (path: string, title: string, fromTitle: string) => invoke<NoteRenameDto>('note_rename', { path, title, fromTitle }),
  jobReport: (jobId: number) => invoke<JobReportDto | null>('job_report', { jobId }),
  jobRetry: (jobId: number, path: string) => invoke<RetryDto>('job_retry', { jobId, path }),
  jobUndo: (jobId: number) => invoke<JobIdDto>('job_undo', { jobId }),
  jobRedo: (jobId: number) => invoke<JobIdDto>('job_redo', { jobId }),
  jobCancel: (jobId: number) => invoke<void>('job_cancel', { jobId }),
  jobConfirm: (jobId: number) => invoke<void>('job_confirm', { jobId }),
  backupsList: () => invoke<BackupDto[]>('backups_list'),
  backupRestore: (name: string) => invoke<JobIdDto>('backup_restore', { name }),
  jobTransformResult: (requestId: number, result: unknown) => invoke<void>('job_transform_result', { requestId, result }),
  jobInterrupted: () => invoke<InterruptedDto[]>('job_interrupted'),
  jobResolveInterrupted: (jobId: number, choice: 'finish' | 'undo') => invoke<JobIdDto>('job_resolve_interrupted', { jobId, choice }),
  editorOpen: (path: string) => invoke<void>('editor_open', { path }),
  editorClose: (path: string) => invoke<void>('editor_close', { path }),
  // 4F (ms4-embeds §4): one call per nesting level; records no recency.
  embedLoad: (paths: string[], media = false) => invoke<EmbedNoteDto[]>('embed_load', media ? { paths, media } : { paths }).then((l) => l.map(cleaned)),
  /** Slice P (v1-previews §2, D-935): a previewed object's path after a rename, by its `id`. */
  indexPathById: (id: string) => invoke<string | null>('index_path_by_id', { id }),
  /** Slice G1 (v1-graph §2): the neighbourhood of an object; read-only, no recency. A newer call cancels this one. */
  graphNeighbourhood: (req: GraphRequestDto) => invoke<GraphResultDto>('graph_neighbourhood', { req }),
  /** Slice VG (v1-graph §24.2): every object of the vault and its links; read-only, no recency; Mac and Android. Shares
   *  the window's slot with `graphNeighbourhood`: a newer call of either cancels this one. */
  graphVault: (req: GraphVaultRequestDto) => invoke<GraphResultDto>('graph_vault', { req }),
  /** Slice GR-2 (v1-views §55.1, D-2845): the graph among a view's results; read-only, no recency. A newer call from
   *  the window cancels this one (§53.4); errors `Cancelled`, `NotReady`. */
  graphAmong: (req: GraphAmongRequestDto) => invoke<GraphAmongResultDto>('graph_among', { req }),
  /** Slice PIN (v1-pinned §2): `.tegg/pinned.yml` resolved in one call; never writes, never creates. */
  pinsGet: () => invoke<PinsDto>('pins_get'),
  /** Slice PIN (§2): one pin operation, at most one atomic write; `base` is the version last read. Errors `Conflict` (with
   *  `disk`), `Gone`, `NewerVersion`, `Unreadable`, `NotPinnable`, `NoSuchPin`, `Io`. */
  pinsApply: (base: VersionDto | null, op: PinOpDto) => invoke<PinsDto>('pins_apply', { base, op }),
  // 5B (ms5-capture §5, §7; D-578).
  inboxList: () => invoke<InboxRowDto[]>('inbox_list'),
  inboxCount: () => invoke<number>('inbox_count'),
  inboxBulk: (paths: string[], change: unknown) => invoke<JobIdDto>('inbox_bulk', { paths, change }),
  indexVersions: (paths: string[]) => invoke<(VersionDto | null)[]>('index_versions', { paths }),
  vaultSettings: () => invoke<VaultSettingsDto>('vault_settings'),
  vaultSettingsPatch: (base: VersionDto | null, key: 'default-type' | 'daily-format' | 'attachments' | 'page-width', value: string) =>
    invoke<VaultSettingsDto>('vault_settings_patch', { base, key, value }),
  vaultReveal: () => invoke<void>('vault_reveal'),
  shellSettings: () => invoke<ShellSettingsDto>('shell_settings'),
  shellSettingsSet: (settings: ShellSettingsDto) => invoke<void>('shell_settings_set', { settings }),
  hotkeys: () => invoke<HotkeyStateDto[]>('hotkeys'),
  hotkeysRetry: (id: string) => invoke<HotkeyStateDto[]>('hotkeys_retry', { id }),
  captureOpen: (kind: 'default' | 'task') => invoke<void>('capture_open', { kind }),
  // Slice Q (v1-queries §2): saved queries and the query block. Reads never write; each write is one atomic write.
  queriesList: () => invoke<QuerySummaryDto[]>('queries_list'),
  queryGet: (name: string) => invoke<QueryDto>('query_get', { name }),
  queryRun: (source: QuerySourceDto, host: string | null, env: QueryEnvDto) => invoke<QueryResultDto>('query_run', { source, host, env }),
  queryApply: (name: string, base: VersionDto | null, def: QueryDefDto, now: string) => invoke<{ query: QueryDto; undo: string | null }>('query_apply', { name, base, def, now }),
  queryRevert: (name: string, base: VersionDto | null, text: string) => invoke<QueryDto>('query_revert', { name, base, text }),
  queryCreate: (title: string, def: QueryDefDto | null, fence: string | null, free: boolean, now: string) => invoke<QueryDto>('query_create', { title, def, fence, free, now }),
  queryDuplicate: (name: string, now: string) => invoke<QueryDto>('query_duplicate', { name, now }),
  queryRename: (name: string, title: string) => invoke<JobIdDto>('query_rename', { name, title }),
  queryTrash: (name: string) => invoke<{ trashed: string }>('query_trash', { name }),
  queryRestore: (name: string) => invoke<QueryDto>('query_restore', { name }),
  queryUsages: (name: string) => invoke<QueryUsageDto[]>('query_usages', { name }),
  // Slice Q2 (v1-views §2, D-1804): the type files whose `views:` list the query (read-only).
  queryViewUsages: (name: string) => invoke<ViewUsageDto[]>('query_view_usages', { name }),
  // Slice Q2-T (v1-views §25.3, §27.1): `Restore default views` (creates the missing default files, then `views:`).
  taskViewsRestore: (base: VersionDto | null, now: string) => invoke<TaskViewsRestoreDto>('task_views_restore', { base, now }),
  // Slice EX-1 (v1-export §5): `id` is the place chosen in the save dialog.
  exportPick: (name: string, format: 'md' | 'zip' | 'txt' | 'pdf') => invoke<{ id: number; name: string } | null>('export_pick', { name, format }),
  exportWrite: (id: number, note: string, text: string, files: { path: string; name: string }[]) => invoke<void>('export_write', { id, note, text, files }),
  exportPdf: (id: number, doc: ExportDoc, properties: boolean, page: 'a4' | 'letter') => invoke<void>('export_pdf', { id, doc, properties, page }),
  exportReveal: (id: number) => invoke<void>('export_reveal', { id }),
  // Slice EX-P (android-export §1), the phone only: `id` is the file made for this export.
  phoneExportMake: (name: string, format: 'md' | 'zip' | 'txt', note: string, text: string, files: { path: string; name: string }[]) => invoke<{ id: number }>('phone_export_make', { name, format, note, text, files }),
  phoneExportPdf: (name: string, doc: ExportDoc, properties: boolean, page: 'a4' | 'letter') => invoke<{ id: number }>('phone_export_pdf', { name, doc, properties, page }),
  phoneExportShare: (id: number) => invoke<void>('phone_export_share', { id }),
  phoneExportSave: (id: number) => invoke<{ name: string } | { kept: number } | null>('phone_export_save', { id }),
  phoneExportOpen: (id: number) => invoke<void>('phone_export_open', { id }),
  // Slice I2 (v1-import-window §2.1): the Import window's session. Only `import_start` writes.
  importPickSource: (kind: 'zip' | 'folder') => invoke<string | null>('import_pick_source', { kind }),
  importScan: (path: string) => invoke<ScanInfo>('import_scan', { path }),
  importCancel: () => invoke<{ stopped: 'scan' | 'plan' | 'run' | 'nothing' }>('import_cancel'),
  importWhere: (space: string) => invoke<WhereDto>('import_where', { space }),
  importCheckTarget: (parent: string, name: string) => invoke<NewVaultDto>('import_check_target', { parent, name }),
  importPlan: (space: string, target: TargetArg, mapping: Mapping) => invoke<PlanResultDto>('import_plan', { space, target, mapping }),
  importStart: (token: number, reportStrings: Record<string, string>) => invoke<{ job: number }>('import_start', { token, reportStrings }),
  importStatus: () => invoke<ImportStatusDto | null>('import_status'),
  importDiscard: () => invoke<void>('import_discard'),
  importTransformResult: (requestId: number, result: unknown) => invoke<void>('import_transform_result', { requestId, result }),
};

/** `job:transform` (ms4-jobs §2.2, §9): a file for the worker, or (`live`) for the editor that has it open. */
export type JobTransformEvent = { requestId: number; source: string; text: string; ops: unknown[]; live: boolean };

export const events = {
  progress: (f: (p: ProgressDto) => void): Promise<UnlistenFn> => listen<ProgressDto>('index:progress', (e) => f(e.payload)),
  /** Slice AND-1 (android-shell §2.3): the start state on Android. */
  vaultStart: (f: (s: StartStateDto) => void): Promise<UnlistenFn> => listen<StartStateDto>('vault:start', (e) => f(e.payload)),
  changed: (f: (c: ChangedDto) => void): Promise<UnlistenFn> => listen<ChangedDto>('vault:changed', (e) => f(e.payload)),
  trashChanged: (f: () => void): Promise<UnlistenFn> => listen('trash:changed', () => f()),
  conflict: (f: (c: ConflictDto) => void): Promise<UnlistenFn> => listen<ConflictDto>('note:conflict', (e) => f(cleanTheirs(e.payload))),
  /** The mouse's back/forward buttons, caught natively (WKWebView doesn't pass them to the page, FR-NAV-03). */
  navMouse: (f: (dir: 'back' | 'forward') => void): Promise<UnlistenFn> => listen<'back' | 'forward'>('nav:mouse', (e) => f(e.payload)),
  /** ⌘Q, the Quit Apple Event or closing the window: flush first (FR-EDT-08 AC-7). */
  quitRequested: (f: () => void): Promise<UnlistenFn> => listen('app:quit-requested', () => f()),
  jobProgress: (f: (p: JobProgressDto) => void): Promise<UnlistenFn> => listen<JobProgressDto>('job:progress', (e) => f(e.payload)),
  jobTransform: (f: (t: JobTransformEvent) => void): Promise<UnlistenFn> => listen<JobTransformEvent>('job:transform', (e) => f(e.payload)),
  // 5B (ms5-capture §1.4, §5.2, §7.1).
  inboxCount: (f: (n: number) => void): Promise<UnlistenFn> => listen<{ count: number }>('inbox:count', (e) => f(e.payload.count)),
  hotkeysState: (f: (s: HotkeyStateDto[]) => void): Promise<UnlistenFn> => listen<HotkeyStateDto[]>('hotkeys:state', (e) => f(e.payload)),
  shellRoute: (f: (route: string) => void): Promise<UnlistenFn> => listen<{ route: string }>('shell:route', (e) => f(e.payload.route)),
  /** Slice Q (v1-queries §1.7): objects changed; their types before and after. */
  queryStale: (f: (s: QueryStaleDto) => void): Promise<UnlistenFn> => listen<QueryStaleDto>('query:stale', (e) => f(e.payload)),
  // Slice I2 (v1-import-window §2.4).
  importProgress: (f: (p: ImportProgressDto) => void): Promise<UnlistenFn> => listen<ImportProgressDto>('import:progress', (e) => f(e.payload)),
  importDone: (f: (r: ImportResultDto) => void): Promise<UnlistenFn> => listen<ImportResultDto>('import:done', (e) => f(e.payload)),
  importTransform: (f: (t: ImportTransformEvent) => void): Promise<UnlistenFn> => listen<ImportTransformEvent>('import:transform', (e) => f(e.payload)),
  importOpen: (f: () => void): Promise<UnlistenFn> => listen('import:open', () => f()),
  /** Tauri's window drag-drop event (6A): paths and the drop position. */
  dragDrop: (f: (d: { paths: string[]; position: { x: number; y: number } }) => void): Promise<UnlistenFn> =>
    // The main window's drops only (the default target `Any` would also deliver the capture window's).
    listen<{ paths: string[]; position: { x: number; y: number } }>('tauri://drag-drop', (e) => f(e.payload), { target: { kind: 'AnyLabel', label: 'main' } }),
};

/** A core error's kind, for the catalog message `error.<kind>` (NFR-OTH-02 AC-2); never its message text. */
export function errorKind(e: unknown): string {
  const k = (e as { kind?: unknown } | null)?.kind;
  return typeof k === 'string' ? k : 'Unknown';
}
