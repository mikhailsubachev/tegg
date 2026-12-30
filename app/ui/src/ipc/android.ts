// Slice AND-1 (docs/contracts/android-shell.md §9.1, RA2; D-2024, D-2026): the commands the Android shell doesn't
// register. The client refuses them on Android without calling the shell; app/test/android_platform.ac.test.ts ties this
// list to the shell's `commands::DESKTOP − ANDROID` (CP-3 → D-2038).
import { invoke as tauriInvoke, type InvokeArgs, type InvokeOptions } from '@tauri-apps/api/core';
import { isAndroid } from '../platform';

export const ANDROID_EXCLUDED: readonly string[] = [
  // P1 capture. `capture_context`, `capture_create` and `capture_links` are the phone's since slice SH (D-3575).
  'capture_ready', 'capture_hide', 'capture_resize', 'capture_open_main', 'capture_draft_get',
  'capture_draft_set', 'capture_saved_show', 'capture_saved_hover', 'capture_suggest', 'capture_open', 'capture_media_add',
  // P2 status item, hotkeys
  'hotkeys', 'hotkeys_retry', 'shell_settings', 'shell_settings_set',
  // P3 import window
  'import_pick_source', 'import_scan', 'import_cancel', 'import_where', 'import_check_target', 'import_plan', 'import_start', 'import_status',
  'import_discard', 'import_transform_result',
  // Slice EX-1: the Mac's export; the phone has its own commands (D-3602).
  'export_pick', 'export_write', 'export_pdf', 'export_reveal', 'export_page_get', 'export_page_ready',
  // P4 dialogs
  'vault_pick_dir', 'media_pick',
  // P5 macOS system
  'vault_reveal', 'media_reveal', 'backup_reveal', 'media_open', 'open_external', 'app_about', 'app_quit',
  // J bulk jobs, schema (D-2007). `note_rename`, `job_undo` and `job_redo` left J with D-3601 (android-sync §27).
  'tag_rename', 'tag_delete', 'merge_start', 'type_move_plan', 'type_move', 'folder_move_preview', 'tidy_now', 'value_remove_start', 'review_switch_start',
  'type_delete_start', 'inbox_bulk', 'starter_add', 'backup_restore', 'convert_check', 'convert_dismiss', 'vault_convert', 'type_create', 'type_patch', 'type_delete',
  // V views, queries (D-2006)
  'query_apply', 'query_revert', 'query_create', 'query_duplicate', 'query_rename', 'query_trash', 'query_restore', 'task_views_restore',
  // O not in this version (`trash_restore` left O in AND-3: the phone's Undo of Move to trash, android-edit §2.1, D-2514;
  // `graph_neighbourhood` left O in AND-5a: the phone's graph, android-graph §2.1, D-3000, D-3008; slice GP removed the
  // preset commands, v1-graph §20.7, D-2913; `index_related` left O in AND-6: the Links tab's Related, android-note-tabs §9)
  'trash_delete', 'trash_empty',
  // Slice GR-2 (v1-views §55.2, §60 "the phone doesn't register `graph_among`"): the Graph display is a Table there.
  'graph_among',
];

const EXCLUDED = new Set(ANDROID_EXCLUDED);
/** Reads the desktop UI makes on its own (no user action): refused without the alert. */
const QUIET = new Set(['hotkeys', 'shell_settings', 'capture_draft_get', 'import_status']);

/** Palette commands whose only action is a refused command: not listed on Android (AR-03 AC-11). */
export const ANDROID_HIDDEN_COMMANDS: ReadonlySet<string> = new Set([
  'import.open', 'capture.quick', 'capture.task', 'app.about',
  'type.new', 'vault.addStarterTypes', 'vault.convertMarkdown', 'tag.rename', 'tag.delete', 'duplicates.merge', 'note.changeType',
  'job.undoRename', 'job.undo.typeChange', 'job.undo.move', 'job.undo.valueRemove', 'job.undo.typeDelete', 'job.undo.reviewSwitch', 'settings.backups',
  'queries.new', 'views.new', 'query.edit', 'query.rename', 'query.trash',
  // Views and sort controls that write the type or query file (D-2006).
  'views.moveLeft', 'views.moveRight', 'views.edit', 'board.switchLanes', 'board.resetLaneOrder', 'sort.addLevel', 'sort.useQuery', 'columns.useQuery',
  'graph.open', 'panel.graph', 'panel.related',
  'trash.restore', 'trash.delete',
]);

type Listener = () => void;
const listeners = new Set<Listener>();

/** The page shows `error.unsupported` each time a refused command was asked for (D-2026). */
export function onUnsupported(f: Listener): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** `invoke`, except that on Android an RA2 command is refused here with kind `Unsupported` and never reaches the shell. */
export function invoke<T>(cmd: string, args?: InvokeArgs, options?: InvokeOptions): Promise<T> {
  if (EXCLUDED.has(cmd) && isAndroid()) {
    console.warn(`[tegg] ${cmd} isn't available on Android`);
    if (!QUIET.has(cmd)) for (const f of listeners) f();
    return Promise.reject({ kind: 'Unsupported', message: '' });
  }
  return tauriInvoke<T>(cmd, args, options);
}
