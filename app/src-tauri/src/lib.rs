//! Tegg desktop shell (architecture §3.3): the main window, IPC commands mapped onto `tegg-core`, core events
//! forwarded to the UI. Thin by design: validate, call the core, map errors. Nothing here reads or writes vault
//! files; the perf log and the UI state are machine-local (docs/contracts/ms2-shell.md §1, ms3-shell.md §1, §2).

// android-shell §2.1: the phone compiles out the desktop-only commands, which leaves their helpers and imports unused
// there; the desktop build keeps every warning.
#![cfg_attr(mobile, allow(dead_code, unused_imports, unused_variables, unused_mut))]

mod dto;
#[cfg(mobile)]
mod mobile;
// docs/contracts/android-sync.md §1, §10 (slice AND-4): built-in Google Drive sync and its transport, Android only.
#[cfg(mobile)]
mod mobilesync;
#[cfg(mobile)]
mod shellshare;
// docs/contracts/android-export.md §1 (slice EX-P).
#[cfg(mobile)]
mod shellexportphone;
#[cfg(target_os = "android")]
mod transport;
// docs/contracts/android-shell.md §1: compiled on every target, host-tested.
pub mod commands;
pub mod external;
pub mod platform;
pub mod recent;
pub mod start;
pub mod vaultfind;
// docs/contracts/android-phone.md §1, §4.4: pure, compiled on every target (a red-commit stub until AND-2 is built).
pub mod phone;
// docs/contracts/android-sync.md §24.1 (D-2812): the sync service guard, compiled on every target so the host tests
// record its calls (FR-SYN-20 AC-17's L4s part; a red-commit stub until the service is built).
pub mod syncservice;
// docs/contracts/android-sync.md §28 (D-3609): compiled on every target, so the host tests run it.
pub mod syncremove;
// docs/contracts/ms3-shell.md §12.7 (D-3618): the pure part is compiled on every target, so the host tests run it.
pub mod winframe;
mod shell5b;
mod shell6a;
mod strings;

pub use shell5b::{acl_probe, AclProbe};
pub use shell6a::{media_scheme_probe, MediaResponse};
/// Slice AND-7 (android-views §1.1, D-3399): the ui-state types, public so `tests/ac_phone_view_sort.rs` can round-trip them.
pub use dto::{UiStateDto, UsageSortDto};
mod shell4d;
mod shell4e;
// Slice AND-5a (android-graph §2.1): `graph_neighbourhood` on every target; `graph_among` stays desktop-only.
mod shellg1;
mod shellimport;
#[cfg(desktop)]
mod shellexport;
#[cfg(desktop)]
mod shellpdf;
mod shellpin;
mod shellq;
// Slice AND-6 (android-note-tabs §9; D-3040): on the phone too, for the Links tab's Related.
mod shellrel;
mod shellcards;

use std::io::Write;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Emitter, Manager, State};
use tegg_core::{
    AppDirs, ConflictKind, Core, CoreError, CoreEvent, CoreOptions, DateRange, FileVersion, LinkKind, LinkTarget, MatchField, ProgressState, QueryTier,
    SearchQuery, StarterPlan, StarterSkip, SwitcherKind, TypeInfo, Vault, VaultError, WriteOutcome,
};
use tegg_schema::{AttrChange, AttrDef, AttrType, Field, OptionDef, RuleError, SchemaError, TypeOp};
use tegg_vault::{CreateError, OpenError, VaultKind};

use dto::*;

pub(crate) struct AppState {
    pub(crate) dirs: AppDirs,
    pub(crate) core: Mutex<Option<Arc<Core>>>,
    pub(crate) vault: Mutex<Option<VaultInfo>>,
    /// Slice I2 (v1-import-window §1.1): the one import session.
    pub(crate) import: Arc<shellimport::ImportShared>,
}

/// The test environment (contract §1): honoured only with `TEGG_TEST=1`. On the Android test APK the values come from
/// `test-env.json` first (android-shell §7.1, D-2032).
pub(crate) fn test_var(name: &str) -> Option<String> {
    if !crate::test_mode() {
        return None;
    }
    #[cfg(all(mobile, not(feature = "preview")))]
    if let Some(v) = mobile::test_env(name) {
        return Some(v).filter(|v| !v.is_empty());
    }
    std::env::var(name).ok().filter(|v| !v.is_empty())
}

/// `TEGG_TEST=1`: the environment's, or on the Android test APK `test-env.json`'s (android-shell §7.1).
pub(crate) fn test_mode() -> bool {
    #[cfg(all(mobile, not(feature = "preview")))]
    if mobile::test_env("TEGG_TEST").as_deref() == Some("1") {
        return true;
    }
    std::env::var("TEGG_TEST").as_deref() == Ok("1")
}

/// The app name shown in the window title and menus: Tegg in every build (D-1514).
pub(crate) const APP_NAME: &str = "Tegg";
/// The bundle identifier (tauri.conf.json, tauri.preview.conf.json): single instance is per bundle (D-71, D-549, D-1514).
pub(crate) const BUNDLE_ID: &str = if cfg!(feature = "preview") { "app.tegg.preview" } else { "app.tegg.desktop" };

/// The desktop's machine-local root (FR-STO-07 AC-12): `platform::app_dirs_for` from the environment. Android takes
/// its folder from the platform in `mobile_run` (android-shell §4.1).
#[cfg(desktop)]
fn app_dirs() -> AppDirs {
    platform::app_dirs_for(&platform::Platform::MacOs {
        home: PathBuf::from(std::env::var("HOME").unwrap_or_default()),
        preview: cfg!(feature = "preview"),
        test: test_mode(),
        app_support: std::env::var("TEGG_APP_SUPPORT").ok(),
    })
}

// ---------------------------------------------------------------- perf marks (test-strategy §9)

/// Milliseconds since this process started, by the OS start time (contract §1).
#[cfg(target_os = "macos")]
pub(crate) fn ms_since_process_start() -> f64 {
    // SAFETY: `info` is a plain C struct the call fills in; size passed matches its type.
    unsafe {
        let mut info: libc::proc_bsdinfo = std::mem::zeroed();
        let size = std::mem::size_of::<libc::proc_bsdinfo>() as i32;
        let n = libc::proc_pidinfo(libc::getpid(), libc::PROC_PIDTBSDINFO, 0, &mut info as *mut _ as *mut libc::c_void, size);
        if n != size {
            return f64::NAN;
        }
        let start = Duration::from_secs(info.pbi_start_tvsec) + Duration::from_micros(info.pbi_start_tvusec);
        let now = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        now.saturating_sub(start).as_secs_f64() * 1e3
    }
}

/// Android and Linux (android-shell §7.2): the process start (`/proc/self/stat` field 22, clock ticks since boot)
/// against `CLOCK_BOOTTIME` (apps may not read `/proc/uptime` on Android).
#[cfg(not(target_os = "macos"))]
pub(crate) fn ms_since_process_start() -> f64 {
    let start = std::fs::read_to_string("/proc/self/stat").ok().and_then(|s| {
        let rest = &s[s.rfind(')')? + 2..];
        rest.split_whitespace().nth(19)?.parse::<f64>().ok()
    });
    // SAFETY: `ts` is a plain C struct the call fills in; sysconf has no preconditions.
    let (now, hz) = unsafe {
        let mut ts: libc::timespec = std::mem::zeroed();
        let ok = libc::clock_gettime(libc::CLOCK_BOOTTIME, &mut ts) == 0;
        (ok.then(|| ts.tv_sec as f64 + ts.tv_nsec as f64 / 1e9), libc::sysconf(libc::_SC_CLK_TCK) as f64)
    };
    match (start, now) {
        (Some(start), Some(now)) if hz > 0.0 => (now - start / hz) * 1e3,
        _ => f64::NAN,
    }
}

static MARKS: Mutex<Vec<String>> = Mutex::new(Vec::new());

/// Bumped each time a vault opens: the capture window's vault token (ms5-capture §2.2, FR-CAP-01 AC-11).
pub(crate) static VAULT_GEN: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Set once the UI has saved (or the user chose to quit anyway): only then may the app exit (FR-EDT-08 AC-7, D-196).
static ALLOW_EXIT: std::sync::atomic::AtomicBool = std::sync::atomic::AtomicBool::new(false);

/// A native event the navigation monitor sees (FR-NAV-03).
#[derive(Clone, Copy, Debug)]
pub(crate) enum NavInput {
    /// `OtherMouseUp` with AppKit's button number (3 = back, 4 = forward).
    OtherMouseUp(isize),
    /// A navigation swipe (`NSEventTypeSwipe`) with its `deltaX`.
    Swipe(f64),
}

/// The `nav:mouse` direction for a native event, if any.
pub(crate) fn nav_of(input: NavInput) -> Option<&'static str> {
    match input {
        NavInput::OtherMouseUp(3) => Some("back"),
        NavInput::OtherMouseUp(4) => Some("forward"),
        // AppKit: deltaX > 0 is a swipe to the left of the content, which browsers treat as Back.
        NavInput::Swipe(dx) if dx > 0.0 => Some("back"),
        NavInput::Swipe(dx) if dx < 0.0 => Some("forward"),
        _ => None,
    }
}

/// The mouse's back and forward buttons (FR-NAV-03, D-165): WKWebView doesn't pass them to the page, so a local
/// event monitor turns them into `nav:mouse` events (`back` / `forward`) for the UI. Mouse utilities such as Logi
/// Options+ send them as the system's navigation swipe instead (5B feedback F1), which the monitor also maps.
#[cfg(target_os = "macos")]
fn watch_mouse_buttons(app: AppHandle) {
    use block2::RcBlock;
    use objc2_app_kit::{NSEvent, NSEventMask, NSEventType};
    use std::ptr::NonNull;
    let block = RcBlock::new(move |e: NonNull<NSEvent>| -> *mut NSEvent {
        // SAFETY: AppKit passes a valid event for the duration of the handler.
        let ev = unsafe { e.as_ref() };
        let input = if ev.r#type() == NSEventType::Swipe { NavInput::Swipe(ev.deltaX()) } else { NavInput::OtherMouseUp(ev.buttonNumber()) };
        if let Some(dir) = nav_of(input) {
            let _ = app.emit_to("main", "nav:mouse", dir);
        }
        e.as_ptr()
    });
    // SAFETY: called on the main thread during setup; the monitor lives as long as the app.
    let monitor = unsafe { NSEvent::addLocalMonitorForEventsMatchingMask_handler(NSEventMask::OtherMouseUp | NSEventMask::Swipe, &block) };
    std::mem::forget(monitor);
}

#[cfg(all(desktop, not(target_os = "macos")))]
fn watch_mouse_buttons(_app: AppHandle) {}

/// macOS's `Swipe between pages` set to scroll with two fingers (D-1511, FR-NAV-03 AC-14): only then the UI turns a
/// two-finger horizontal scroll into Back / Forward. Always `false` off macOS.
#[cfg(target_os = "macos")]
pub(crate) fn swipe_scroll_enabled() -> bool {
    objc2_app_kit::NSEvent::isSwipeTrackingFromScrollEventsEnabled()
}

#[cfg(not(target_os = "macos"))]
pub(crate) fn swipe_scroll_enabled() -> bool {
    false
}

/// D-1511 (ms3-shell §12.2): the UI asks at start and each time the window gets the focus.
#[tauri::command]
fn nav_swipe_scroll() -> bool {
    swipe_scroll_enabled()
}

/// The UI's answer to `app:quit-requested`: everything is saved, or the user confirmed (D-179, D-196).
#[cfg(desktop)]
#[tauri::command]
fn app_quit(app: AppHandle) {
    ALLOW_EXIT.store(true, std::sync::atomic::Ordering::SeqCst);
    app.exit(0);
}

/// Writes `{"mark", "ms"}` once per mark to `TEGG_PERF_LOG`; quits (exit code 0) after `TEGG_EXIT_AFTER`.
fn mark(app: &AppHandle, name: &str) {
    let Some(log) = test_var("TEGG_PERF_LOG") else { return };
    {
        let mut seen = MARKS.lock().unwrap_or_else(|p| p.into_inner());
        if seen.iter().any(|m| m == name) {
            return;
        }
        seen.push(name.to_string());
    }
    let line = serde_json::json!({ "mark": name, "ms": ms_since_process_start() });
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&log) {
        let _ = f.write_all(format!("{line}\n").as_bytes()); // one write per line: lines from parallel writers never interleave
    }
    if name == "note-ready" {
        test_drop(app);
        if test_var("TEGG_TEST_FOCUS_TITLE").is_some() {
            let app = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(std::time::Duration::from_millis(100));
                let _ = app.emit("tegg://test-focus-title", ());
            });
        }
    }
    if name.starts_with("route-ready:type-settings/") && test_var("TEGG_TEST_FOCUS_FOLDER").is_some() {
        let app = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(std::time::Duration::from_millis(100));
            let _ = app.emit("tegg://test-focus-folder", ());
        });
    }
    if test_var("TEGG_EXIT_AFTER").as_deref() == Some(name) {
        app.exit(0);
    }
}

/// The test hook `TEGG_TEST_DROP=<path>:<path>…@<x>,<y>` (ms6-trash-media test table, FR-ATT-01 AC-2, D-751; a real Finder drag isn't
/// automatable): once the first note is ready, the window gets the drag-drop event a Finder drop sends.
fn test_drop(app: &AppHandle) {
    let Some(spec) = test_var("TEGG_TEST_DROP") else { return };
    let Some((paths, at)) = spec.rsplit_once('@') else { return };
    let Some((x, y)) = at.split_once(',') else { return };
    let (Ok(x), Ok(y)) = (x.trim().parse::<f64>(), y.trim().parse::<f64>()) else { return };
    let paths: Vec<String> = paths.split(':').filter(|p| !p.is_empty()).map(String::from).collect();
    let app = app.clone();
    // The editor's listener is registered asynchronously after its first paint, so the drop comes a moment later.
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(700));
        let _ = app.emit("tauri://drag-drop", serde_json::json!({ "paths": paths, "position": { "x": x, "y": y } }));
    });
}

// ---------------------------------------------------------------- vault and events

pub(crate) fn err(kind: &str, message: impl ToString) -> IpcError {
    IpcError { kind: kind.into(), message: message.to_string(), conflict: None, reason: None, field: None, key: None, label: None, count: None, disk: None, path: None, now: None, error: None, char: None, name: None, pins: None, query: None, import: None }
}

pub(crate) fn version_dto(v: &FileVersion) -> VersionDto {
    VersionDto { mtime_ns: v.mtime_ns.to_string(), size: v.size, hash: v.hash.iter().map(|b| format!("{b:02x}")).collect() }
}

pub(crate) fn version_from(d: &VersionDto) -> Result<FileVersion, IpcError> {
    let bad = || err("Io", "malformed version");
    if d.hash.len() != 64 {
        return Err(bad());
    }
    let mut hash = [0u8; 32];
    for (i, h) in hash.iter_mut().enumerate() {
        *h = u8::from_str_radix(&d.hash[2 * i..2 * i + 2], 16).map_err(|_| bad())?;
    }
    Ok(FileVersion { mtime_ns: d.mtime_ns.parse().map_err(|_| bad())?, size: d.size, hash })
}

/// Repeatable marks (D-207 `index-idle`): one line per occurrence, unlike `mark`.
pub(crate) fn mark_repeat(name: &str) {
    let Some(log) = test_var("TEGG_PERF_LOG") else { return };
    let line = serde_json::json!({ "mark": name, "ms": ms_since_process_start() });
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&log) {
        let _ = f.write_all(format!("{line}\n").as_bytes()); // one write per line: lines from parallel writers never interleave
    }
}

pub(crate) fn core_err(e: CoreError) -> IpcError {
    match e {
        CoreError::Vault(VaultError::Conflict { .. }) => err("Conflict", "the file changed on disk"),
        CoreError::Vault(VaultError::Gone) => err("Gone", "the file was deleted"),
        CoreError::Vault(VaultError::NotFound) => err("NotFound", "no such file"),
        CoreError::Vault(VaultError::NameTaken) => err("NameTaken", "the name is taken"),
        // android-edit §2.3 (D-2512, CP-7): a write to a file stored under an NFD name, refused on Android only.
        CoreError::Vault(VaultError::Io(e)) if tegg_vault::is_read_only_name(&e) => err("ReadOnlyName", "this note's file name can't be written on this device"),
        // standard-markdown-writing §5: the vault was closed during the check.
        CoreError::Cancelled => err("Cancelled", "the vault was closed"),
        CoreError::NotUtf8 => err("NotUtf8", "the file isn't valid UTF-8"),
        // ms3-shell §14.3 (3D).
        CoreError::Schema(SchemaError::Rule(r)) => rule_err(r),
        CoreError::Schema(SchemaError::NewerVersion) => err("NewerVersion", "made by a newer version of Tegg"),
        CoreError::Schema(SchemaError::Invalid) => err("InvalidType", "the type definition can't be read"),
        CoreError::Schema(SchemaError::BuiltInChanged) => err("BuiltInChanged", "built-in properties can't be changed"),
        CoreError::Schema(SchemaError::SystemTypeName) | CoreError::SystemType => err("SystemType", "system types can't be renamed or deleted"),
        CoreError::HasObjects(n) => IpcError { count: Some(n as u32), ..err("HasObjects", format!("{n} objects have this type")) },
        CoreError::UnknownType => err("UnknownType", "no such type"),
        CoreError::Exists { path } => IpcError { path: Some(path), ..err("Exists", "the note exists now") },
        CoreError::PlanChanged { now } => IpcError { now: Some(Box::new(plan_dto(now))), ..err("PlanChanged", "the plan changed") },
        // ms4-daily §3 (4B).
        CoreError::UseDailyNote => err("UseDailyNote", "a Daily Note is created by typing in it"),
        CoreError::DailyMismatch => err("DailyMismatch", "the bytes aren't this date's Daily Note"),
        // ms5-tasks §11.6 (5A-2).
        CoreError::Protected => err("Protected", "only notes can be discarded"),
        other => err("Io", format!("{other:?}")),
    }
}

/// `Rule` errors with `reason`, `field` and `key` / `label` (ms3-shell §14.3).
fn rule_err(r: RuleError) -> IpcError {
    let field = |f: &Field| {
        match f {
            Field::Name => "name",
            Field::Plural => "plural",
            Field::Folder => "folder",
            Field::AttrKey => "attrKey",
            Field::AttrName => "attrName",
            Field::OptionLabel => "optionLabel",
        }
        .to_string()
    };
    let (reason, f, key, label) = match &r {
        RuleError::Empty { field: x } => ("empty", Some(field(x)), None, None),
        RuleError::ForbiddenChar { field: x } => ("forbiddenChar", Some(field(x)), None, None),
        RuleError::KeyTaken => ("keyTaken", Some("name".into()), None, None),
        RuleError::KeyTooLong => ("keyTooLong", Some("name".into()), None, None),
        RuleError::FolderTaken => ("folderTaken", Some("folder".into()), None, None),
        RuleError::FolderInvalid => ("folderInvalid", Some("folder".into()), None, None),
        RuleError::ReservedKey { key } => ("reservedKey", Some("attrKey".into()), Some(key.clone()), None),
        RuleError::AttrKeyTaken => ("attrKeyTaken", Some("attrKey".into()), None, None),
        RuleError::AttrKeyInvalid => ("attrKeyInvalid", Some("attrKey".into()), None, None),
        RuleError::RangeCollision => ("rangeCollision", Some("attrKey".into()), None, None),
        RuleError::OptionEmpty => ("optionEmpty", Some("optionLabel".into()), None, None),
        RuleError::OptionDuplicate => ("optionDuplicate", Some("optionLabel".into()), None, None),
        RuleError::OptionUsed { label } => ("optionUsed", Some("optionLabel".into()), None, Some(label.clone())),
        RuleError::PreviewFull => ("previewFull", None, None, None),
        RuleError::ColumnsUnreadable => ("columnsUnreadable", None, None, None),
        RuleError::ViewsUnreadable => ("viewsUnreadable", None, None, None),
        RuleError::ViewNotListed => ("viewNotListed", None, None, None),
        RuleError::NeedOpen => ("needOpen", Some("optionLabel".into()), None, None),
        RuleError::NeedDone => ("needDone", Some("optionLabel".into()), None, None),
        RuleError::CardUnreadable => ("cardUnreadable", None, None, None),
    };
    IpcError { reason: Some(reason.into()), field: f, key, label, ..err("Rule", format!("typeRule.{reason}")) }
}

pub(crate) fn open_vault(app: &AppHandle, path: PathBuf) -> Result<VaultInfo, IpcError> {
    let extras = || tegg_core::OpenExtras { bulk_jobs: cfg!(desktop) };
    open_vault_with(app, path, &|path, dirs| Core::open_ext(path, dirs, CoreOptions { watch: true, sync: None }, extras()))
}

/// `open_vault` with the `Core` made by `open`: android-sync §10.4 opens a synced vault with `Core::open_on` over the
/// engine's overlay and `DriveSync` (D-2025: no bulk jobs on the phone either way).
pub(crate) fn open_vault_with(
    app: &AppHandle,
    path: PathBuf,
    open: &dyn Fn(&std::path::Path, &AppDirs) -> Result<Core, CoreError>,
) -> Result<VaultInfo, IpcError> {
    let state = app.state::<AppState>();
    // FR-VLT-01 AC-4/AC-5, D-91: a folder that isn't a Tegg vault is refused before anything else (zero writes).
    let probe = match Vault::open(&path, &state.dirs) {
        Ok(v) => v,
        Err(e) => {
            return Err(match e {
                OpenError::NotATeggVault => err("NotATeggVault", "the folder has no .tegg/vault.yml"),
                OpenError::Missing => err("NotFound", "the folder doesn't exist"),
                other => err("Io", format!("{other:?}")),
            })
        }
    };
    // v1-import-window §1.2: one `Core` per vault root in the process, by the vault's identity.
    let key = probe.local_dir();
    let root = probe.root().to_path_buf();
    drop(probe);
    let current = state.core.lock().unwrap_or_else(|p| p.into_inner()).clone();
    if let Some(core) = current.filter(|c| shellimport::same_vault(c, &key, &root)) {
        let info = vault_info(&path, &core);
        *state.vault.lock().unwrap_or_else(|p| p.into_inner()) = Some(info.clone());
        return Ok(info);
    }
    let held = shellimport::held_core(app, &key, &root);
    // One vault at a time (D-35): the old core stops (and saves its recency) before the new one opens. A `Core` the
    // import session keeps alive goes on behind a closed gate (§1.2).
    if let Some(old) = state.core.lock().unwrap_or_else(|p| p.into_inner()).take() {
        if let Some(g) = shellimport::gate_of(&old) {
            g.close();
        }
    }
    shellimport::vault_switched(app);
    let core = match held {
        Some(core) => {
            // Reattach: the same `Core`, its forwarding thread's gate reopened; never a second `Core::events()`.
            if let Some(g) = shellimport::gate_of(&core) {
                g.reopen(app);
            }
            core
        }
        None => {
            // D-2025: no tidy job and no bulk job on the phone (`open_vault`'s extras).
            let core = Arc::new(open(&path, &state.dirs).map_err(core_err)?);
            core.set_clock(now_iso); // D-504 (issue 130)
            forward_events(app.clone(), &core);
            // v1-views §25.2 (R202, CP-27, D-1919): the default task views, once per newly opened core, before
            // `VaultInfo` is returned (`vault_create` comes through here too). Never alerts; the outcome is only logged.
            #[cfg(desktop)]
            if task_views_enabled() {
                let outcome = core.task_views_migrate(&now_iso());
                if !matches!(outcome, tegg_core::taskviews::TaskViewsMigration::NotNeeded) {
                    eprintln!("[tegg] task views migration: {outcome:?}");
                }
            }
            // D-207: `index-idle` each time the index queue drains (L6 waits on it).
            let weak = Arc::downgrade(&core);
            if test_var("TEGG_PERF_LOG").is_some() {
                std::thread::spawn(move || {
                    let mut was_idle = false;
                    while let Some(core) = weak.upgrade() {
                        let idle = core.wait_idle(Duration::ZERO);
                        if idle && !was_idle {
                            mark_repeat("index-idle");
                        }
                        was_idle = idle;
                        drop(core);
                        std::thread::sleep(Duration::from_millis(50));
                    }
                });
            }
            core
        }
    };
    let info = vault_info(&path, &core);
    *state.core.lock().unwrap_or_else(|p| p.into_inner()) = Some(core);
    *state.vault.lock().unwrap_or_else(|p| p.into_inner()) = Some(info.clone());
    VAULT_GEN.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
    let _ = app.emit_to(shell5b::CAPTURE, "capture:context-changed", ());
    shell5b::inbox_count_changed(app);
    Ok(info)
}

/// v1-views §25.2 (D-1913, D-1919): the task-views migration runs unless `TEGG_TEST=1`, where it needs
/// `TEGG_TEST_TASK_VIEWS=1`. Desktop only: the phone never migrates (android-phone §3, D-2408).
#[cfg(desktop)]
fn task_views_enabled() -> bool {
    std::env::var("TEGG_TEST").as_deref() != Ok("1") || std::env::var("TEGG_TEST_TASK_VIEWS").as_deref() == Ok("1")
}

/// v1-views §25.1: the instant of a write as `YYYY-MM-DDTHH:MM:SS±HH:MM` in the local zone (the format of `created` /
/// `modified`); with `TEGG_TEST=1` and a valid `TEGG_NOW` that instant in the process zone (`TZ`, D-504).
pub(crate) fn now_iso() -> String {
    let fmt = "%Y-%m-%dT%H:%M:%S%:z";
    match test_var("TEGG_NOW").and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok()) {
        Some(t) => t.with_timezone(&chrono::Local).format(fmt).to_string(),
        None => chrono::Local::now().format(fmt).to_string(),
    }
}

fn vault_info(path: &std::path::Path, core: &Core) -> VaultInfo {
    VaultInfo {
        name: path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(),
        path: core.vault().root().to_string_lossy().into_owned(),
        placeholders: core.placeholder_notes().len() as u32,
        page_width: Some(core.vault_settings().page_width),
        interrupted: {
            let i: Vec<InterruptedDto> = core
                .jobs()
                .interrupted()
                .into_iter()
                .map(|i| InterruptedDto { job_id: i.job as u32, kind: i.kind, title: i.title, from: i.from, to: i.to, done: i.done as u32, total: i.total as u32 })
                .collect();
            (!i.is_empty()).then_some(i)
        },
    }
}

/// Core events → UI events (contract §2). One thread per `Core`, started once; its gate (v1-import-window §1.2) drops
/// the vault's events and holds back `job:transform` while the `Core` isn't the open one.
fn forward_events(app: AppHandle, core: &Arc<Core>) {
    let rx = core.events();
    let gate = shellimport::register_core(core);
    let weak = Arc::downgrade(core);
    std::thread::spawn(move || {
        for e in rx {
            match e {
                // ms4-jobs §4 (4C); an import waiting in the queue also reaches `import:progress` (§2.4), gate or not.
                CoreEvent::JobProgress(p) => {
                    shellimport::job_progress(&app, &p);
                    // android-sync §27.2 (D-3601): a finished rename's last files are uploaded too.
                    #[cfg(mobile)]
                    if p.phase.is_final() {
                        mobilesync::wrote(&app);
                    }
                    if gate.is_open() {
                        let _ = app.emit_to("main", "job:progress", progress_dto(&p));
                    }
                }
                // Process-wide ids, routed back to this `Core` by `job_transform_result` (§1.2).
                CoreEvent::JobTransform { request, source, text, ops, live } => {
                    let id = shellimport::route_transform(weak.clone(), request);
                    let ops: Vec<serde_json::Value> = ops.iter().map(tegg_core::tegg_jobs::op_json).collect();
                    gate.transform(&app, serde_json::json!({ "requestId": id, "source": source, "text": text, "ops": ops, "live": live }));
                }
                _ if !gate.is_open() => {}
                CoreEvent::IndexProgress { done, total, state } => {
                    let s = match state {
                        ProgressState::Running => "running",
                        ProgressState::Done => "done",
                        ProgressState::Cancelled => "cancelled",
                    };
                    let _ = app.emit_to("main", "index:progress", ProgressDto { done: done as u32, total: total as u32, state: s.into() });
                    if state == ProgressState::Done {
                        mark(&app, "index-ready");
                    }
                }
                CoreEvent::VaultChanged { paths } => {
                    // The capture window gets no paths (NFR-SEC-03): only a hint to re-read its context (§2.2).
                    shell5b::context_maybe_changed(&app, &paths);
                    if paths.iter().any(|p| p == ".trash" || p.starts_with(".trash/")) {
                        shell6a::trash_changed(&app);
                    }
                    let _ = app.emit_to("main", "vault:changed", ChangedDto { paths });
                    shell5b::inbox_count_changed(&app);
                }
                CoreEvent::NoteConflict { path, mine, theirs, disk } => {
                    let c = ConflictDto {
                        path,
                        mine: String::from_utf8_lossy(&mine).into_owned(),
                        theirs: String::from_utf8_lossy(&theirs).into_owned(),
                        theirs_version: version_dto(&disk),
                    };
                    let _ = app.emit_to("main", "note:conflict", c);
                }
                CoreEvent::Placeholders { .. } => {}
                // v1-queries §1.7 (slice Q): the changed objects' types before and after.
                CoreEvent::QueryStale { types, paths } => {
                    let _ = app.emit_to("main", "query:stale", shellq::QueryStaleDto { types, paths });
                }
            }
        }
    });
}

pub(crate) fn core(state: &State<AppState>) -> Result<Arc<Core>, IpcError> {
    state.core.lock().unwrap_or_else(|p| p.into_inner()).clone().ok_or_else(|| err("NoVault", "no vault is open"))
}

/// The machine's time zone for date filters (D-104).
pub(crate) fn local_tz() -> chrono_tz::Tz {
    iana_time_zone::get_timezone().ok().and_then(|n| n.parse().ok()).unwrap_or(chrono_tz::UTC)
}

fn utf16(s: &str, byte: usize) -> u32 {
    s.get(..byte).map(|p| p.encode_utf16().count()).unwrap_or(0) as u32
}

// ---------------------------------------------------------------- commands

#[tauri::command]
fn vault_current(state: State<AppState>) -> Option<VaultInfo> {
    state.vault.lock().unwrap_or_else(|p| p.into_inner()).clone()
}

#[tauri::command]
async fn vault_open(app: AppHandle, path: String) -> Result<VaultInfo, IpcError> {
    // android-shell §2.2: on the phone the typed-path rules and the access check come first.
    #[cfg(mobile)]
    return mobile::open(&app, std::path::Path::new(&path));
    #[cfg(desktop)]
    open_vault(&app, PathBuf::from(path))
}

fn snippet_dto(s: tegg_core::Snippet) -> SnippetDto {
    SnippetDto { highlights: s.highlights.iter().map(|&(a, b)| (utf16(&s.text, a), utf16(&s.text, b))).collect(), line: s.line as u32, text: s.text }
}

#[tauri::command]
async fn index_search(state: State<'_, AppState>, query: SearchQueryDto) -> Result<SearchPageDto, IpcError> {
    let core = core(&state)?;
    let range = |r: &Option<DateRangeDto>| -> Result<Option<DateRange>, IpcError> {
        match r {
            None => Ok(None),
            Some(r) => {
                let d = |s: &str| tegg_format_date(s).ok_or_else(|| err("Io", format!("bad date {s}")));
                Ok(Some(DateRange { from: d(&r.from)?, to: d(&r.to)? }))
            }
        }
    };
    let mut q = SearchQuery::text(&query.text, local_tz());
    q.types = query.types.clone();
    q.tags = query.tags.clone();
    q.created = range(&query.created)?;
    q.modified = range(&query.modified)?;
    q.review = query.review.clone();
    q.offset = query.offset as usize;
    if query.limit > 0 {
        q.limit = query.limit as usize;
    }
    let page = core.search(&q).map_err(core_err)?;
    Ok(SearchPageDto {
        total: page.total as u32,
        results: page
            .results
            .into_iter()
            .map(|r| SearchResultDto {
                title_highlights: r.title_highlights.iter().map(|&(a, b)| (utf16(&r.title, a), utf16(&r.title, b))).collect(),
                path: r.path,
                type_key: r.r#type,
                title: r.title,
                matched_in: match r.matched_in {
                    MatchField::Title => "title",
                    MatchField::FileName => "fileName",
                    MatchField::Alias => "alias",
                    MatchField::Attribute => "attribute",
                    MatchField::Body => "body",
                }
                .into(),
                tier: match r.tier {
                    QueryTier::Phrase => "phrase",
                    QueryTier::AllWords => "allWords",
                    QueryTier::AnyWord => "anyWord",
                }
                .into(),
                typo: r.typo,
                snippet: r.snippet.map(snippet_dto),
                file_name: r.file_name.map(snippet_dto),
                modified: r.modified,
                tags: r.tags,
                alias: r.alias.map(snippet_dto),
                attribute: r.attribute.map(|h| AttributeHitDto { key: h.key, value: snippet_dto(h.value) }),
            })
            .collect(),
    })
}

fn tegg_format_date(s: &str) -> Option<chrono::NaiveDate> {
    chrono::NaiveDate::parse_from_str(s.trim(), "%Y-%m-%d").ok()
}

#[tauri::command]
async fn index_switcher(state: State<'_, AppState>, q: String, limit: u32) -> Result<Vec<SwitcherItemDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .switcher(&q, limit.max(1) as usize)
        .into_iter()
        .map(|i| SwitcherItemDto {
            created: i.path.as_deref().and_then(|p| core.object(p)).and_then(|o| o.attributes.get("created").and_then(|v| v.as_str()).map(str::to_string)),
            kind: if i.kind == SwitcherKind::Create { "create" } else { "object" }.into(),
            path: i.path,
            title: i.title,
            type_key: i.r#type,
            folder: i.folder,
            matched_alias: i.matched_alias,
            duplicate: i.duplicate.map(duplicate_dto),
        })
        .collect())
}

#[tauri::command]
async fn note_read(state: State<'_, AppState>, path: String) -> Result<NoteDto, IpcError> {
    let core = core(&state)?;
    let r = core.read_note_info(&path, SystemTime::now()).map_err(core_err)?;
    Ok(NoteDto { path, text: String::from_utf8_lossy(&r.bytes).into_owned(), version: version_dto(&r.version), utf8: r.utf8, nfd_name: r.nfd_name })
}

/// ms3-shell §13.2: the editor's save, through MS1's one write function (D-175 version rule).
#[tauri::command]
async fn note_write(app: AppHandle, state: State<'_, AppState>, path: String, text: String, base: Option<VersionDto>) -> Result<WriteResultDto, IpcError> {
    let core = core(&state)?;
    let base = base.as_ref().map(version_from).transpose()?;
    match core.write_note(&path, text.as_bytes(), base.as_ref()) {
        Ok(WriteOutcome::Written(v)) => {
            mark(&app, "note-saved");
            Ok(WriteResultDto { outcome: "written".into(), version: version_dto(&v) })
        }
        Ok(WriteOutcome::Unchanged) => {
            let v = core.vault().version(&path).ok().flatten().ok_or_else(|| err("Gone", "the file was deleted"))?;
            Ok(WriteResultDto { outcome: "unchanged".into(), version: version_dto(&v) })
        }
        Err(CoreError::Vault(VaultError::Conflict { disk })) => {
            let theirs = core.vault().read(&path).map(|(b, _)| String::from_utf8_lossy(&b).into_owned()).unwrap_or_default();
            let mut e = err("Conflict", "the file changed on disk");
            e.conflict = Some(ConflictDto { path, mine: text, theirs, theirs_version: version_dto(&disk) });
            Err(e)
        }
        Err(e) => Err(core_err(e)),
    }
}

/// D-194: `Keep both` creates exactly this path; `NameTaken` if it exists.
#[tauri::command]
async fn note_create_exact(state: State<'_, AppState>, path: String, text: String) -> Result<VersionDto, IpcError> {
    let core = core(&state)?;
    core.create_exact(&path, text.as_bytes()).map(|v| version_dto(&v)).map_err(core_err)
}

/// D-195: trash after a version check; Conflicts view only.
#[tauri::command]
async fn note_trash(state: State<'_, AppState>, path: String, base: VersionDto) -> Result<String, IpcError> {
    let core = core(&state)?;
    core.trash_note(&path, &version_from(&base)?).map_err(core_err)
}

/// ms5-tasks §11.6 (D-492): delete a just-created file after a version check (conversion undo).
#[tauri::command]
async fn note_discard(state: State<'_, AppState>, path: String, base: VersionDto) -> Result<(), IpcError> {
    let core = core(&state)?;
    core.discard_note(&path, &version_from(&base)?).map_err(core_err)
}

/// D-185, ms4-tags §1.2.
#[tauri::command]
async fn index_tags(state: State<'_, AppState>) -> Result<Vec<TagRowDto>, IpcError> {
    let core = core(&state)?;
    Ok(core.tag_rows().into_iter().map(shell4d::tag_row_dto).collect())
}

/// ms3-shell §13.2: `Core::conflicts()` with versions.
#[tauri::command]
async fn index_conflicts(state: State<'_, AppState>) -> Result<Vec<ConflictRowDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .conflicts()
        .into_iter()
        .map(|c| {
            let versions = std::iter::once(&c.primary)
                .chain(&c.others)
                .filter_map(|p| core.vault().version(p).ok().flatten().map(|v| (p.clone(), version_dto(&v))))
                .collect();
            ConflictRowDto {
                kind: match c.kind {
                    ConflictKind::DuplicateId => "duplicateId",
                    ConflictKind::PossibleCopy => "possibleCopy",
                    ConflictKind::NameNormalization => "nameNormalization",
                }
                .into(),
                primary: c.primary,
                others: c.others,
                versions,
            }
        })
        .collect())
}

/// ms3-shell §14.3 (3D): `note_create(type, title, text)` → `Core::create_object` (D-232, D-245). The bytes come
/// from `@tegg/doc` `newObject`; the core picks the folder and a free name and indexes the file.
#[tauri::command]
async fn note_create(state: State<'_, AppState>, r#type: String, title: String, text: String) -> Result<String, IpcError> {
    let core = core(&state)?;
    let path = core.create_object(&r#type, &title, text.as_bytes()).map_err(core_err)?;
    if test_var("TEGG_TEST_HOLD").as_deref() == Some("after-create") {
        hold("after-create"); // FR-CNV-03 AC-7: the new file is written and indexed, the source not yet saved
    }
    Ok(path)
}

/// ms5-tasks §11.6 (test build only): marks `hold:<point>` and blocks this thread forever, so the L6 test can kill
/// the app at that point (FR-CNV-03 AC-7).
fn hold(point: &str) {
    mark_repeat(&format!("hold:{point}"));
    loop {
        std::thread::sleep(Duration::from_secs(3600));
    }
}

/// A mark, or with `ms` a timed record written on every call: with `frame` a typing-latency record
/// `{"mark":"key","frame","ms"}` (NFR-PERF-06 AC-3, D-199), without it a duration such as `board-card-moved` (one per
/// drop, its `ms` from the drop to the card in the target lane's DOM; v1-views §4.8, D-1820, D-2226).
#[tauri::command]
fn perf_mark(app: AppHandle, name: String, frame: Option<u32>, ms: Option<f64>) {
    match ms {
        Some(ms) => {
            let Some(log) = test_var("TEGG_PERF_LOG") else { return };
            let line = timed_line(&name, frame, ms);
            if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&log) {
                let _ = f.write_all(format!("{line}\n").as_bytes()); // one write per line: lines from parallel writers never interleave
            }
        }
        None if repeatable_ui_mark(&name) => mark_repeat(&name),
        None => mark(&app, &name),
    }
}

/// A timed perf-log line: the caller's `ms` (a duration), with `frame` when given.
fn timed_line(name: &str, frame: Option<u32>, ms: f64) -> serde_json::Value {
    match frame {
        Some(frame) => serde_json::json!({ "mark": name, "frame": frame, "ms": ms }),
        None => serde_json::json!({ "mark": name, "ms": ms }),
    }
}

/// UI marks written on every occurrence; every other mark at most once per process (`mark`). v1-import-window §8:
/// `import-step:<step>` once per step change (a step can be shown again), `import-done` per import (the shell also
/// writes `import-done` itself). v1-related §1.13 (D-1759): `related-request` on every ask of the Related tab, which the
/// typing benchmark (NFR-PERF-06 AC-7) counts after Saved. v1-views §42.5 (D-2226): `board-*` / `rows-*` on every tab,
/// page or `All` selection.
fn repeatable_ui_mark(name: &str) -> bool {
    name.starts_with("import-step:")
        // Slice EX-1 (v1-export §7): every step of every export.
        || name.starts_with("export-")
        || matches!(name, "import-done" | "related-request" | "board-request" | "board-ready" | "rows-request" | "rows-ready")
        // Bug perf11 (D-2905): every graph selection, as the view marks (NFR-PERF-11 AC-1, AC-3, AC-4).
        || matches!(name, "graph-request" | "graph-ready" | "graph-settled")
}

/// Bug perf07 (NFR-PERF-07 AC-4, AC-5, AC-8; D-2226): `board-card-moved` came without a `frame`, so it was a plain mark
/// written once per process with the time since launch, and only a session's first drop reached the perf log; the
/// view marks were once per process too, so a second selection in one session marked nothing.
#[cfg(test)]
mod bug_perf07_nfr_perf_07_marks_per_selection_and_drop {
    use super::{repeatable_ui_mark, timed_line};

    #[test]
    fn bug_perf07_nfr_perf_07_board_card_moved_keeps_its_duration() {
        assert_eq!(timed_line("board-card-moved", None, 12.5), serde_json::json!({ "mark": "board-card-moved", "ms": 12.5 }));
        assert_eq!(timed_line("key", Some(3), 4.0), serde_json::json!({ "mark": "key", "frame": 3, "ms": 4.0 }));
    }

    #[test]
    fn bug_perf07_nfr_perf_07_view_marks_on_every_selection() {
        for m in ["board-request", "board-ready", "rows-request", "rows-ready"] {
            assert!(repeatable_ui_mark(m), "{m} is written on every selection (§42.5)");
        }
    }
}

/// Bug perf11 (NFR-PERF-11 AC-1, AC-3, AC-4; D-2905): `graph-request` and `graph-ready` were written once per process,
/// so a session's second graph selection (a depth click, a panel ask, a Graph tab) reached the perf log with no marks
/// and the benchmarks' run 1 found no `graph-request → graph-ready`.
#[cfg(test)]
mod bug_perf11_nfr_perf_11_graph_marks_per_selection {
    use super::repeatable_ui_mark;

    #[test]
    fn bug_perf11_nfr_perf_11_graph_marks_on_every_selection() {
        for m in ["graph-request", "graph-ready"] {
            assert!(repeatable_ui_mark(m), "{m} is written on every selection (NFR-PERF-11)");
        }
        assert!(!repeatable_ui_mark("route-ready:graph/a.md"), "a route's ready mark stays once per process");
    }

    /// Slice GC (D-3437): `graph-settled`, the final picture, was left out, so only a session's first one was logged.
    #[test]
    fn bug_gcl6_nfr_perf_11_the_final_picture_is_marked_on_every_selection() {
        assert!(repeatable_ui_mark("graph-settled"), "graph-settled is written on every selection (NFR-PERF-11 AC-10, AC-11)");
    }
}

/// Bug QA REL (NFR-PERF-06 AC-7): `related-request` was written once per process, so the re-asks after Saved never
/// reached the perf log and the benchmark saw none.
#[cfg(test)]
mod bug_qarel_nfr_perf_06_related_request_on_every_ask {
    use super::repeatable_ui_mark;

    #[test]
    fn bug_qarel_nfr_perf_06_related_request_is_written_on_every_ask() {
        assert!(repeatable_ui_mark("related-request"), "every ask of the Related tab is one line (D-1759)");
        for m in ["import-step:2", "import-done"] {
            assert!(repeatable_ui_mark(m), "{m}");
        }
        for m in ["note-ready", "note-saved", "related-ready", "ui-ready"] {
            assert!(!repeatable_ui_mark(m), "{m} stays once per process");
        }
    }
}

// ---------------------------------------------------------------- MS3 slice 3A (ms3-shell §2)

#[tauri::command]
async fn vault_create(app: AppHandle, parent: String, name: String, kind: String) -> Result<VaultInfo, IpcError> {
    // FR-VLT-02 AC-6 (D-238): the starter kind writes `tegg_schema::STARTER_FILES` on top of the empty vault.
    let kind = match kind.as_str() {
        "empty" => VaultKind::Empty,
        "starter" => VaultKind::Starter(tegg_schema::STARTER_FILES),
        other => return Err(err("Unsupported", format!("unknown vault kind {other}"))),
    };
    let dirs = app.state::<AppState>().dirs.clone();
    #[cfg(mobile)]
    let parent = mobile::create_parent(&app, &parent)?.to_string_lossy().into_owned();
    let vault = Vault::create(&PathBuf::from(&parent), &name, kind, &dirs).map_err(|e| match e {
        CreateError::NotEmpty => err("NotEmpty", "the target folder exists and isn't empty"),
        other => err("Io", format!("{other:?}")),
    })?;
    let root = vault.root().to_path_buf();
    drop(vault);
    // android-shell §5: on the phone every open goes through the start flow's gate.
    #[cfg(mobile)]
    return mobile::open(&app, &root);
    #[cfg(desktop)]
    open_vault(&app, root)
}

/// The folder dialog, or the test hook `TEGG_TEST_PICK_DIR` (empty = cancelled, D-135).
#[cfg(desktop)]
#[tauri::command]
async fn vault_pick_dir(app: AppHandle) -> Option<String> {
    if crate::test_mode() {
        if let Ok(dir) = std::env::var("TEGG_TEST_PICK_DIR") {
            return if dir.is_empty() { None } else { Some(dir) };
        }
    }
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = std::sync::mpsc::channel();
    app.dialog().file().pick_folder(move |p| {
        let _ = tx.send(p.and_then(|p| p.into_path().ok()).map(|p| p.to_string_lossy().into_owned()));
    });
    rx.recv().ok().flatten()
}

#[tauri::command]
async fn vault_last(state: State<'_, AppState>) -> Result<Option<LastOpenedDto>, IpcError> {
    let core = core(&state)?;
    Ok(core.last_opened().map(|(path, id)| LastOpenedDto { path, id }))
}

/// D-219: the recently opened vaults, most recent first (ms3-shell §12.5).
#[tauri::command]
async fn vault_recent(app: AppHandle, state: State<'_, AppState>) -> Result<Vec<RecentVaultDto>, IpcError> {
    Ok(Vault::recent(&state.dirs)
        .into_iter()
        .map(|r| {
            // android-sync §10.4: synced vaults carry the `Google Drive` mark; none on the desktop.
            #[cfg(mobile)]
            let synced = mobilesync::is_synced_root(&app, &r.path);
            #[cfg(desktop)]
            let synced = {
                let _ = &app;
                false
            };
            RecentVaultDto { name: r.name, path: r.path.to_string_lossy().into_owned(), exists: r.exists, synced }
        })
        .collect())
}

/// D-3609 (ms3-shell §12.6, FR-VLT-01 AC-36): takes vaults off the list; only the machine-local list changes. The whole
/// call is refused for the open vault and for one in Tegg's own storage (`sync_remove_vault` removes that one).
#[tauri::command]
async fn vault_recent_remove(app: AppHandle, state: State<'_, AppState>, paths: Vec<String>) -> Result<Vec<RecentPlaceDto>, IpcError> {
    // Under the phone's start gate: a vault that is being opened counts as open.
    #[cfg(mobile)]
    let mobile = app.state::<mobile::Mobile>();
    #[cfg(mobile)]
    let _gate = mobile.gate.lock().unwrap_or_else(|p| p.into_inner());
    let open = state.vault.lock().unwrap_or_else(|p| p.into_inner()).as_ref().map(|v| v.path.clone());
    #[cfg(mobile)]
    let private = Some(mobilesync::synced_root(&app));
    #[cfg(desktop)]
    let private: Option<PathBuf> = {
        let _ = &app;
        None
    };
    if let Some(kind) = recent::refusal(&paths, open.as_deref(), private.as_deref()) {
        return Err(err(kind, "the vault can't be taken off the list"));
    }
    let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
    let gone = Vault::unlist(&state.dirs, &paths).map_err(|e| err("Io", e))?;
    Ok(gone.into_iter().map(|e| RecentPlaceDto { path: e.path.to_string_lossy().into_owned(), index: e.index as u32 }).collect())
}

/// D-3609 (ms3-shell §12.6, FR-VLT-01 AC-37): `Undo` puts them back at their places.
#[tauri::command]
async fn vault_recent_restore(state: State<'_, AppState>, entries: Vec<RecentPlaceDto>) -> Result<(), IpcError> {
    let entries: Vec<tegg_vault::ListedAt> = entries.into_iter().map(|e| tegg_vault::ListedAt { path: PathBuf::from(e.path), index: e.index as usize }).collect();
    Vault::relist(&state.dirs, &entries).map_err(|e| err("Io", e))
}

/// D-220: the logo menu's `About Tegg` shows the standard macOS About panel.
#[cfg(desktop)]
#[tauri::command]
async fn app_about(app: AppHandle) -> Result<(), IpcError> {
    let _ = app.run_on_main_thread(|| {
        #[cfg(target_os = "macos")]
        if let Some(mtm) = objc2::MainThreadMarker::new() {
            let ns = objc2_app_kit::NSApplication::sharedApplication(mtm);
            ns.orderFrontStandardAboutPanel(None);
        }
    });
    Ok(())
}

#[tauri::command]
async fn vault_types(state: State<'_, AppState>) -> Result<Vec<TypeDto>, IpcError> {
    let core = core(&state)?;
    Ok(core.types().into_iter().map(type_dto).collect())
}

#[tauri::command]
async fn index_type_counts(state: State<'_, AppState>) -> Result<std::collections::BTreeMap<String, u32>, IpcError> {
    let core = core(&state)?;
    Ok(core.type_counts().into_iter().map(|(k, v)| (k, v as u32)).collect())
}

#[tauri::command]
async fn index_list(state: State<'_, AppState>, r#type: String) -> Result<Vec<ObjectRowDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .list_type(&r#type)
        .into_iter()
        .map(|o| {
            let modified = o.attributes.get("modified").and_then(|v| v.as_str()).map(str::to_string);
            ObjectRowDto { path: o.path, id: o.id, title: o.title, type_key: o.r#type, modified }
        })
        .collect())
}

#[tauri::command]
async fn nav_opened(state: State<'_, AppState>, path: Option<String>, route: Option<String>) -> Result<(), IpcError> {
    let core = core(&state)?;
    // D-349: a daily route is recorded by its route (virtual or not), so the launch landing can reopen it.
    if let Some(p) = &path {
        core.record_open(p, SystemTime::now());
    }
    // D-3619: the phone's Menu page is the last page too, but not an opened note.
    if route.as_deref() == Some("menu") {
        core.record_menu();
    }
    if let Some(r) = route.filter(|r| r.starts_with("daily/")) {
        core.record_open(&r, SystemTime::now());
    }
    Ok(())
}

/// `link_resolve` (ms3-shell §11.1): all targets of one note in one call (NFR-PERF-05 AC-3).
#[tauri::command]
async fn link_resolve(state: State<'_, AppState>, from: String, targets: Vec<String>) -> Result<Vec<LinkTargetDto>, IpcError> {
    let core = core(&state)?;
    // D-601: with the chip fields (review, task status, due, completed).
    Ok(core
        .resolve_links_with_fields(&from, &targets)
        .into_iter()
        .map(|(t, f)| LinkTargetDto { review: f.review, status: f.status, due: f.due, completed: f.completed, object: f.object, ..with_day(&core, link_dto(t)) })
        .collect())
}

/// `index_path_by_id` (v1-previews §2, D-935): a previewed object's path after a rename, by its `id`.
#[tauri::command]
async fn index_path_by_id(state: State<'_, AppState>, id: String) -> Result<Option<String>, IpcError> {
    let core = core(&state)?;
    Ok(core.path_by_id(&id))
}

/// `embed_load` (ms4-embeds §4, D-429): one call per nesting level; read-only, records no recency.
#[tauri::command]
async fn embed_load(state: State<'_, AppState>, paths: Vec<String>, media: Option<bool>) -> Result<Vec<EmbedNoteDto>, IpcError> {
    let core = core(&state)?;
    // Slice P (v1-previews §2): `media: true` also resolves the files the notes embed (a preview's images).
    Ok(core
        .embed_load_with(&paths, media.unwrap_or(false))
        .into_iter()
        .map(|n| EmbedNoteDto {
            path: n.path,
            state: match n.state {
                tegg_core::EmbedLoadState::Ok => "ok",
                tegg_core::EmbedLoadState::Missing => "missing",
                tegg_core::EmbedLoadState::Io => "io",
                tegg_core::EmbedLoadState::Trashed => "trashed", // ms6-trash-media §2 (6A)
            }
            .into(),
            text: n.text,
            version: n.version.as_ref().map(version_dto),
            utf8: n.utf8,
            links: n.links.into_iter().map(|t| with_day(&core, link_dto(t))).collect(),
            card: n.card.map(shellcards::card_dto),
            nfd_name: n.nfd_name,
        })
        .collect())
}

// ---------------------------------------------------------------- MS4 slice 4A (ms4-links §4)

fn mark_name(m: &tegg_core::Mark) -> String {
    use tegg_core::Mark::*;
    match m {
        Strong => "strong",
        Em => "em",
        Code => "code",
        Strike => "strike",
        Highlight => "highlight",
    }
    .into()
}

fn target_info_dto(t: tegg_core::LinkTargetInfo) -> LinkTargetDto {
    use tegg_core::TargetKind::*;
    let kind = match t.kind {
        Note => "note",
        Daily => "daily",
        DateMissing => "date-missing",
        Unresolved => "unresolved",
    };
    LinkTargetDto { target: t.target, kind: kind.into(), path: t.path, title: t.title, type_key: t.r#type, day_path: None, review: None, status: None, due: None, completed: None, object: None }
}

fn excerpt_dto(e: tegg_core::Excerpt) -> ExcerptDto {
    ExcerptDto {
        segments: e
            .segments
            .into_iter()
            .map(|g| match g {
                tegg_core::RSeg::Text { text, marks } => ExcerptSegDto::Text { text, marks: marks.iter().map(mark_name).collect() },
                tegg_core::RSeg::Link { text, target, here, marks } => {
                    ExcerptSegDto::Link { text, target: target_info_dto(target), here, marks: marks.iter().map(mark_name).collect() }
                }
            })
            .collect(),
        cut_start: e.cut_start,
        cut_end: e.cut_end,
    }
}

fn entry_dto(e: tegg_core::BacklinkEntry) -> BacklinkEntryDto {
    use tegg_core::OccurrenceKind::*;
    BacklinkEntryDto {
        source: e.source,
        title: e.title,
        type_key: e.type_key,
        modified: e.modified,
        read_only: e.read_only,
        occurrences: e
            .occurrences
            .into_iter()
            .map(|o| OccurrenceDto {
                kind: match o.kind {
                    Body => "body",
                    Attribute => "attribute",
                    Embed => "embed",
                }
                .into(),
                attribute: o.attribute,
                attribute_name: o.attribute_name,
                at: AtDto { line: o.at.line, byte: o.at.byte },
                excerpt: excerpt_dto(o.excerpt),
            })
            .collect(),
        review: e.review,
        status: e.status,
        due: e.due,
        completed: e.completed,
    }
}

fn plan_dto(p: tegg_core::LinkCreatePlan) -> LinkCreatePlanDto {
    use tegg_core::LinkCreatePlan::*;
    match p {
        Create { path, title, type_key, rewrite } => LinkCreatePlanDto::Create { path, title, type_key, rewrite },
        Exists { path } => LinkCreatePlanDto::Exists { path },
        Forbidden { reason: tegg_core::CreateRefusal::Folder } => LinkCreatePlanDto::Forbidden { reason: "folder".into() },
        Forbidden { reason: tegg_core::CreateRefusal::NeedsEdit } => LinkCreatePlanDto::Forbidden { reason: "needsEdit".into() },
    }
}

fn plan_from(p: LinkCreatePlanDto) -> tegg_core::LinkCreatePlan {
    match p {
        LinkCreatePlanDto::Create { path, title, type_key, rewrite } => tegg_core::LinkCreatePlan::Create { path, title, type_key, rewrite },
        LinkCreatePlanDto::Exists { path } => tegg_core::LinkCreatePlan::Exists { path },
        LinkCreatePlanDto::Forbidden { reason } => tegg_core::LinkCreatePlan::Forbidden {
            reason: if reason == "needsEdit" { tegg_core::CreateRefusal::NeedsEdit } else { tegg_core::CreateRefusal::Folder },
        },
    }
}

fn duplicate_dto(d: tegg_core::DuplicateDetails) -> DuplicateDetailsDto {
    DuplicateDetailsDto { created: d.created, preview: d.preview, stem: d.stem }
}

/// `index_backlinks` (FR-LNK-01, -02): one query per opened note, from the index.
#[tauri::command]
async fn index_backlinks(state: State<'_, AppState>, path: String) -> Result<BacklinksPanelDto, IpcError> {
    let core = core(&state)?;
    Ok(panel_dto(core.backlinks_panel(&path)))
}

fn panel_dto(p: tegg_core::BacklinksPanel) -> BacklinksPanelDto {
    BacklinksPanelDto {
        objects: p.objects as u32,
        groups: p
            .groups
            .into_iter()
            .map(|g| BacklinkGroupDto { type_key: g.type_key, defined: g.defined, raw: g.raw, entries: g.entries.into_iter().map(entry_dto).collect() })
            .collect(),
    }
}

/// `index_broken_links` (FR-LNK-04, D-284).
#[tauri::command]
async fn index_broken_links(state: State<'_, AppState>) -> Result<BrokenLinksDto, IpcError> {
    let core = core(&state)?;
    let b = core.broken_links();
    Ok(BrokenLinksDto {
        occurrences: b.occurrences as u32,
        objects: b.objects as u32,
        groups: b
            .groups
            .into_iter()
            .map(|g| BrokenGroupDto { key: g.key, label: g.label, count: g.count as u32, create: plan_dto(g.create), sources: g.sources.into_iter().map(entry_dto).collect() })
            .collect(),
    })
}

/// `index_duplicate_titles` (FR-LNK-14, D-284, D-290).
#[tauri::command]
async fn index_duplicate_titles(state: State<'_, AppState>) -> Result<Vec<DuplicateGroupDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .duplicate_titles()
        .into_iter()
        .map(|g| DuplicateGroupDto {
            key: g.key,
            label: g.label,
            objects: g
                .objects
                .into_iter()
                .map(|o| DuplicateObjectDto { path: o.path, title: o.title, type_key: o.type_key, folder: o.folder, details: duplicate_dto(o.details), backlinks: o.backlinks as u32 })
                .collect(),
        })
        .collect())
}

// ---------------------------------------------------------------- slice 4B (ms4-daily §4)

fn parse_day(date: &str) -> Result<chrono::NaiveDate, IpcError> {
    chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").map_err(|_| err("Io", format!("not a date: {date}")))
}
fn context_rows(rows: Vec<tegg_core::ContextRow>) -> Vec<ContextRowDto> {
    rows.into_iter().map(|r| ContextRowDto { path: r.path, title: r.title, type_key: r.r#type, at: r.at }).collect()
}

/// `daily_view` (FR-DLY-01, D-318, D-319): read-only.
#[tauri::command]
async fn daily_view(state: State<'_, AppState>, date: String) -> Result<DailyViewDto, IpcError> {
    let core = core(&state)?;
    let v = core.daily_view(parse_day(&date)?);
    Ok(DailyViewDto { date: v.date.format("%Y-%m-%d").to_string(), path: v.path, duplicates: v.duplicates, review: v.review })
}

/// `daily_dates` (FR-DLY-03 AC-3): read-only calendar marks.
#[tauri::command]
async fn daily_dates(state: State<'_, AppState>, year: i32, month: u32) -> Result<Vec<String>, IpcError> {
    let core = core(&state)?;
    Ok(core.daily_dates(year, month).into_iter().map(|d| d.format("%Y-%m-%d").to_string()).collect())
}

/// `daily_backlinks` (D-348, FR-DLY-08 AC-7): read-only; the panel of a date, virtual or not.
#[tauri::command]
async fn daily_backlinks(state: State<'_, AppState>, date: String) -> Result<BacklinksPanelDto, IpcError> {
    let core = core(&state)?;
    Ok(panel_dto(core.daily_backlinks(parse_day(&date)?)))
}

/// `daily_draft` (FR-DLY-02, FR-DLY-06): read-only.
#[tauri::command]
async fn daily_draft(state: State<'_, AppState>, date: String) -> Result<DailyDraftDto, IpcError> {
    let core = core(&state)?;
    let d = core.daily_draft(parse_day(&date)?).map_err(core_err)?;
    Ok(DailyDraftDto { text: d.text, body: d.body, template_invalid: d.template_invalid, path: d.path, format_fallback: d.format_fallback })
}

/// `daily_create` (FR-DLY-02 AC-2): the one write of a first keystroke.
#[tauri::command]
async fn daily_create(state: State<'_, AppState>, date: String, text: String) -> Result<DailyCreatedDto, IpcError> {
    let core = core(&state)?;
    let c = core.daily_create(parse_day(&date)?, text.as_bytes()).map_err(core_err)?;
    Ok(DailyCreatedDto { path: c.path, version: version_dto(&c.version), duplicates: c.duplicates })
}

/// `daily_context` (FR-DLY-04, D-271, D-328): read-only; `start` / `end` RFC 3339 with offset.
#[tauri::command]
async fn daily_context(state: State<'_, AppState>, date: String, start: String, end: String, limit: u32) -> Result<DailyContextDto, IpcError> {
    let core = core(&state)?;
    let t = |s: &str| chrono::DateTime::parse_from_rfc3339(s).map_err(|_| err("Io", format!("not an instant: {s}")));
    let w = tegg_core::DayWindow { date: parse_day(&date)?, start: t(&start)?, end: t(&end)? };
    let p = core.daily_context(&w, limit as usize);
    Ok(DailyContextDto {
        quick_notes: context_rows(p.sections.quick_notes),
        created: context_rows(p.sections.created),
        modified: context_rows(p.sections.modified),
        totals: [p.totals[0] as u32, p.totals[1] as u32, p.totals[2] as u32],
    })
}

// ---------------------------------------------------------------- slice 5A-1 (ms5-tasks §3)

/// `task_list` (R44): read-only, one call for the rows and the Task type's options.
#[tauri::command]
async fn task_list(state: State<'_, AppState>) -> Result<TaskListDto, IpcError> {
    let core = core(&state)?;
    let defs = task_defs_dto(core.task_defs());
    Ok(TaskListDto { tasks: core.tasks().into_iter().map(task_dto).collect(), defs })
}

/// ms5-tasks §3's `TaskDefsDto` (also `QueryResultDto.taskDefs`, v1-views §27.2).
pub(crate) fn task_defs_dto(d: tegg_core::TaskDefs) -> TaskDefsDto {
    TaskDefsDto {
        statuses: d.statuses.into_iter().map(|s| StatusOptionDto { label: s.label, color: s.color, state: task_state(s.state), state_raw: s.state_raw }).collect(),
        priorities: d.priorities.into_iter().map(option_dto).collect(),
        unknown_states: d.unknown_states.into_iter().map(|(label, state)| UnknownStateDto { label, state }).collect(),
    }
}

/// `daily_tasks` (FR-DLY-04 AC-9, D-485): read-only.
#[tauri::command]
async fn daily_tasks(state: State<'_, AppState>, date: String, start: String, end: String, today: String, limit: u32) -> Result<DailyTasksDto, IpcError> {
    let core = core(&state)?;
    let t = |s: &str| chrono::DateTime::parse_from_rfc3339(s).map_err(|_| err("Io", format!("not an instant: {s}")));
    let w = tegg_core::DayWindow { date: parse_day(&date)?, start: t(&start)?, end: t(&end)? };
    let d = core.daily_tasks(&w, parse_day(&today)?, limit as usize);
    let rows = |v: Vec<tegg_core::TaskRow>| v.into_iter().map(task_dto).collect();
    Ok(DailyTasksDto { overdue: rows(d.overdue), due: rows(d.due), completed: rows(d.completed), total: d.total as u32 })
}

// ---------------------------------------------------------------- slice 4C (ms4-jobs §4)

use tegg_core::tegg_jobs::{JobError, JobOp, JobProgress, JobReport, ResolveChoice, RetryOutcome};

pub(crate) fn job_err(e: JobError) -> IpcError {
    match e {
        JobError::NotRenamable => err("NotRenamable", "this note can't be renamed"),
        JobError::Busy => err("Busy", "another job is running"),
        JobError::NotCancellable => err("NotCancellable", "the job can't be cancelled now"),
        JobError::NotFound => err("NotFound", "no such job"),
        JobError::NotImplemented => err("NotImplemented", "not available"),
        JobError::Unsupported => err("Unsupported", "not available on this device"),
        JobError::BackupFailed(m) => err("BackupFailed", m),
        JobError::InvalidName { error, char } => IpcError { error: Some(error.clone()), char, ..err("InvalidName", error) },
        JobError::TagExists { name } => IpcError { name: Some(name.clone()), ..err("TagExists", format!("#{name} already exists")) },
        JobError::NothingToDo => err("NothingToDo", "nothing to do"),
        // ms4-jobs §14.2 (4E-1).
        JobError::NotMovable => err("NotMovable", "this note can't be moved"),
        JobError::UnknownType => err("UnknownType", "no such type"),
        JobError::NoChange => err("NoChange", "the note already has this type"),
        // ms4-jobs §14.9.1 (4E-2).
        JobError::SystemType => err("SystemType", "system types can't be changed this way"),
        JobError::BuiltIn => err("BuiltIn", "built-in properties can't be removed"),
        JobError::UnknownProperty => err("UnknownProperty", "no such property"),
        JobError::Core(m) => err("Io", m),
        // v1-queries §1.8 (slice Q).
        JobError::QueryExists { name } => err("NameTaken", format!("{name} already exists")),
        JobError::QueryUnreadable => err("Unreadable", "the query can't be read"),
        JobError::IndexNotReady => err("IndexNotReady", "the index is still loading"),
    }
}

fn progress_dto(p: &JobProgress) -> JobProgressDto {
    JobProgressDto {
        job_id: p.job as u32,
        kind: p.kind.as_str().into(),
        phase: p.phase.as_str().into(),
        done: p.done as u32,
        total: p.total as u32,
        counts: p.counts.map(|c| JobCountsDto { written: c.written as u32, unchanged: c.unchanged as u32, skipped: c.skipped as u32 }),
    }
}

fn report_dto(r: &JobReport) -> JobReportDto {
    JobReportDto {
        job_id: r.job as u32,
        kind: r.kind.as_str().into(),
        phase: r.phase.as_str().into(),
        renamed: r.renamed.as_ref().map(|(from, to)| RenamedDto { from: from.clone(), to: to.clone() }),
        written: r.written.clone(),
        unchanged: r.unchanged.clone(),
        skipped: r.skipped.iter().map(|s| SkippedDto { path: s.path.clone(), reason: s.reason.as_str().into() }).collect(),
        error: r.error.clone(),
        moved: r.moved.iter().map(|(from, to)| RenamedDto { from: from.clone(), to: to.clone() }).collect(),
        kept_type: r.kept_type,
    }
}

/// android-sync §27.2 (D-3601), android-types §2 (D-3615): on the phone a note is renamed, and a type change that can
/// touch notes made, only once every note is there (a vault with built-in sync, first run finished); on the desktop always.
#[cfg_attr(not(mobile), allow(unused_variables))]
pub(crate) fn every_note_here(app: &AppHandle) -> Result<(), IpcError> {
    #[cfg(mobile)]
    if !mobilesync::can_rename(app) {
        return Err(err("Unsupported", "this phone may not have every note of the vault"));
    }
    Ok(())
}

/// `note_rename` (FR-FMT-08, FR-LNK-03, D-268): starts a `note-rename` job; `toPath` is the planned path.
#[tauri::command]
async fn note_rename(app: AppHandle, state: State<'_, AppState>, path: String, title: String, from_title: String) -> Result<NoteRenameDto, IpcError> {
    every_note_here(&app)?;
    let core = core(&state)?;
    let job = core.jobs().start_note_rename(&path, &title, &from_title).map_err(job_err)?;
    // The plan is made on the job thread at once (one job at a time, D-393); wait for it briefly for `toPath`.
    let t0 = std::time::Instant::now();
    let mut to = path.clone();
    while t0.elapsed() < Duration::from_secs(2) {
        if let Some(p) = core.jobs().plan(job) {
            to = p.renames.first().map(|(_, t)| t.clone()).unwrap_or(path.clone());
            break;
        }
        if core.jobs().report(job).is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(5));
    }
    Ok(NoteRenameDto { job_id: job as u32, to_path: to })
}

#[tauri::command]
async fn job_cancel(state: State<'_, AppState>, job_id: u32) -> Result<(), IpcError> {
    core(&state)?.jobs().cancel(job_id as u64).map_err(job_err)
}

#[tauri::command]
async fn job_confirm(state: State<'_, AppState>, job_id: u32) -> Result<(), IpcError> {
    core(&state)?.jobs().confirm(job_id as u64).map_err(job_err)
}

#[tauri::command]
async fn job_report(state: State<'_, AppState>, job_id: u32) -> Result<Option<JobReportDto>, IpcError> {
    Ok(core(&state)?.jobs().report(job_id as u64).as_ref().map(report_dto))
}

#[tauri::command]
async fn job_retry(state: State<'_, AppState>, job_id: u32, path: String) -> Result<RetryDto, IpcError> {
    Ok(match core(&state)?.jobs().retry(job_id as u64, &path).map_err(job_err)? {
        RetryOutcome::Written => RetryDto { outcome: "written".into(), reason: None },
        RetryOutcome::Unchanged => RetryDto { outcome: "unchanged".into(), reason: None },
        RetryOutcome::Skipped(r) => RetryDto { outcome: "skipped".into(), reason: Some(r.as_str().into()) },
    })
}

#[tauri::command]
async fn job_undo(state: State<'_, AppState>, job_id: u32) -> Result<JobIdDto, IpcError> {
    let id = core(&state)?.jobs().start(JobOp::Undo { job: job_id as u64 }).map_err(job_err)?;
    Ok(JobIdDto { job_id: id as u32 })
}

#[tauri::command]
async fn job_redo(state: State<'_, AppState>, job_id: u32) -> Result<JobIdDto, IpcError> {
    let id = core(&state)?.jobs().start(JobOp::Redo { job: job_id as u64 }).map_err(job_err)?;
    Ok(JobIdDto { job_id: id as u32 })
}

/// The UI's worker answers a `job:transform` (ms4-jobs §2.2). The id is the process-wide one the forwarding thread
/// gave it; the answer goes to the `Core` that asked (v1-import-window §1.2), an unknown id is ignored.
#[tauri::command]
async fn job_transform_result(request_id: u64, result: TransformedDto) -> Result<(), IpcError> {
    shellimport::answer_transform(request_id, shellimport::transformed_from(result));
    Ok(())
}

#[tauri::command]
async fn job_interrupted(state: State<'_, AppState>) -> Result<Vec<InterruptedDto>, IpcError> {
    Ok(core(&state)?
        .jobs()
        .interrupted()
        .into_iter()
        .map(|i| InterruptedDto { job_id: i.job as u32, kind: i.kind, title: i.title, from: i.from, to: i.to, done: i.done as u32, total: i.total as u32 })
        .collect())
}

#[tauri::command]
async fn job_resolve_interrupted(app: AppHandle, state: State<'_, AppState>, job_id: u32, choice: String) -> Result<JobIdDto, IpcError> {
    every_note_here(&app)?;
    let c = if choice == "undo" { ResolveChoice::Undo } else { ResolveChoice::Finish };
    let id = core(&state)?.jobs().resolve_interrupted(job_id as u64, c).map_err(job_err)?;
    // android-sync §27.2 (D-3601): it ends without a `job:progress`, so its files are announced to sync here.
    #[cfg(mobile)]
    mobilesync::wrote(&app);
    Ok(JobIdDto { job_id: id as u32 })
}

/// Settings › Backups ships with 4D-lite (D-396); 4C makes no zip for a note rename (D-269).
#[tauri::command]
async fn backups_list(state: State<'_, AppState>) -> Result<Vec<BackupDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .backups()
        .into_iter()
        .map(|b| BackupDto { name: b.name, kind: b.kind, time: b.time, label: BackupLabelDto { key: b.label.key, args: b.label.args }, files: b.files as u32 })
        .collect())
}

#[cfg(desktop)]
#[tauri::command]
async fn backup_restore(state: State<'_, AppState>, name: String) -> Result<JobIdDto, IpcError> {
    let core = core(&state)?;
    let id = core.jobs().start(JobOp::Restore { name }).map_err(job_err)?;
    Ok(JobIdDto { job_id: id as u32 })
}

/// ms4-jobs §9 (D-386): the UI opened / closed `path` in an editor.
#[tauri::command]
async fn editor_open(state: State<'_, AppState>, path: String) -> Result<(), IpcError> {
    core(&state)?.jobs().editor_open(&path);
    Ok(())
}

#[tauri::command]
async fn editor_close(state: State<'_, AppState>, path: String) -> Result<(), IpcError> {
    core(&state)?.jobs().editor_close(&path);
    Ok(())
}

/// `link_create_plan` (FR-LNK-04, D-286…D-288): read-only, when the Create offer opens.
#[tauri::command]
async fn link_create_plan(state: State<'_, AppState>, from: String, target: String, relation_to: Option<Vec<String>>) -> Result<LinkCreatePlanDto, IpcError> {
    let core = core(&state)?;
    Ok(plan_dto(core.link_create_plan(&from, &target, relation_to.as_deref())))
}

/// `link_create` (FR-LNK-04 AC-5, AC-11): the one write of the Create offer; re-plans first.
#[tauri::command]
async fn link_create(state: State<'_, AppState>, from: String, target: String, expect: LinkCreatePlanDto, text: String, as_type: Option<String>) -> Result<LinkCreatedDto, IpcError> {
    let core = core(&state)?;
    // `asType`: the type picked in the offer's `Type` control (FR-VLT-05 AC-3, D-550).
    let made = core.link_create_as(&from, &target, &plan_from(expect), text.as_bytes(), as_type.as_deref()).map_err(core_err)?;
    Ok(LinkCreatedDto { path: made.path, rewrite: made.rewrite })
}

// ---------------------------------------------------------------- MS3 slice 3D (ms3-shell §14.3)

pub(crate) fn type_dto(t: TypeInfo) -> TypeDto {
    use tegg_schema::{Readability, Review};
    let (state, error) = match &t.readability {
        Readability::Ok => ("ok", None),
        Readability::Newer(_) => ("newer", None),
        Readability::Invalid { message, line } => ("invalid", Some(TypeFileErrorDto { message: message.clone(), line: *line as u32 })),
    };
    let d = t.def;
    // note-header.md §3.3 (D-3312): Aliases and Source are the type's properties, unless it is without them.
    let attributes = tegg_schema::effective_attributes(&d).into_iter().map(attribute_dto).collect();
    let resolved_icon = shellcards::icon_dto(Some(&t.icon));
    TypeDto {
        resolved_icon,
        key: t.key,
        name: t.name,
        plural: t.plural,
        folder: t.folder,
        icon: t.icon,
        color: t.color,
        system: t.system,
        invalid: t.invalid,
        exists: t.exists,
        version: t.version.as_ref().map(version_dto),
        state: state.into(),
        error,
        declared_version: d.declared_version,
        description: d.description,
        review: match d.review {
            Review::Off => "off",
            Review::On => "on",
        }
        .into(),
        preview: d.preview,
        preview_ignored: t.preview_ignored,
        hidden: d.hidden,
        columns: d.columns,
        columns_ignored: t.columns_ignored,
        columns_unreadable: t.columns_unreadable,
        views: d.views,
        views_unreadable: t.views_unreadable,
        view_items: t.view_items.map(|items| items.into_iter().map(view_item_dto).collect()),
        views_source: t.views_source,
        card_list: t.card.list,
        card_default: t.card.default,
        card_keys: t.card.keys,
        card_ignored: t.card_ignored,
        card_unreadable: t.card_unreadable,
        embed: t.embed.as_str().into(),
        embed_raw: t.embed_raw,
        template: d.template,
        attributes,
        removed: d.removed,
    }
}

/// v1-views §17.3 (R196): one `views:` item.
fn view_item_dto(i: tegg_schema::ViewItem) -> dto::ViewItemDto {
    use tegg_schema::UsageValue;
    let (sort, sort_broken) = match i.sort {
        UsageValue::Set(l) => (Some(l.into_iter().map(|x| dto::UsageSortDto { by: x.by, order: if x.order == tegg_schema::UsageOrder::Desc { "desc" } else { "asc" }.into() }).collect()), false),
        UsageValue::Broken => (None, true),
        UsageValue::Absent => (None, false),
    };
    let (columns, columns_broken) = match i.columns {
        UsageValue::Set(c) => (Some(c), false),
        UsageValue::Broken => (None, true),
        UsageValue::Absent => (None, false),
    };
    // Slice Q3 (v1-views §39.2): the five display and grouping keys, each with its `…Broken` flag.
    fn split<T, U>(v: UsageValue<T>, f: impl FnOnce(T) -> U) -> (Option<U>, bool) {
        match v {
            UsageValue::Set(x) => (Some(f(x)), false),
            UsageValue::Broken => (None, true),
            UsageValue::Absent => (None, false),
        }
    }
    let (view, view_broken) = split(i.view, |v| shellq::usage_view_str(v).to_string());
    let (group, group_broken) = split(i.group_by, shellq::usage_group_json);
    let (lanes, lanes_broken) = split(i.lanes, |l| shellq::usage_lanes_str(l).to_string());
    let (lane_order, lane_order_broken) = split(i.lane_order, |l| l);
    let (widths, widths_broken) = split(i.widths, |w| w);
    dto::ViewItemDto { name: i.name, sort, sort_broken, columns, columns_broken, plain: i.plain, view, view_broken, group, group_broken, lanes, lanes_broken, lane_order, lane_order_broken, widths, widths_broken }
}

/// v1-views §17.3: a usage sort level from the UI (`asc` | `desc`).
fn usage_sort(l: dto::UsageSortDto) -> Result<tegg_schema::UsageSort, IpcError> {
    let order = match l.order.as_str() {
        "asc" => tegg_schema::UsageOrder::Asc,
        "desc" => tegg_schema::UsageOrder::Desc,
        other => return Err(err("Io", format!("unknown sort order {other}"))),
    };
    Ok(tegg_schema::UsageSort { by: l.by, order })
}

pub(crate) fn attribute_dto(a: AttrDef) -> AttributeDto {
    let read_only_reason = match &a.r#type {
        AttrType::File => Some("file"),
        AttrType::Color => Some("color"),
        AttrType::Recurrence => Some("recurrence"),
        AttrType::Other(_) => Some("unsupported"),
        _ => None,
    };
    AttributeDto {
        key: a.key,
        name: a.name,
        type_key: a.r#type.as_str().to_string(),
        supported: a.r#type.editable(),
        read_only_reason: read_only_reason.map(str::to_string),
        default: a.default,
        required: a.required,
        options: a.options.into_iter().map(option_dto).collect(),
        to: a.to,
        multiple: a.multiple,
        description: a.description,
        built_in: a.built_in,
        resolved_icon: shellcards::icon_dto(a.icon.as_deref()),
        icon: a.icon,
    }
}

/// D-511: a status option's `state` travels both ways, so an options edit from the UI never drops it.
fn option_dto(o: OptionDef) -> OptionDto {
    let state = tegg_schema::option_state(&o).map(str::to_string);
    OptionDto { label: o.label, color: o.color, state }
}

fn option_def(o: OptionDto) -> OptionDef {
    let extra = o.state.filter(|s| !s.trim().is_empty()).map(|s| vec![("state".to_string(), serde_json::Value::String(s))]).unwrap_or_default();
    OptionDef { label: o.label, color: o.color, extra }
}

fn task_state(s: tegg_core::TaskState) -> String {
    s.as_str().to_string()
}

pub(crate) fn task_dto(r: tegg_core::TaskRow) -> TaskRowDto {
    TaskRowDto {
        path: r.path,
        id: r.id,
        title: r.title,
        status: r.status,
        state: task_state(r.state),
        status_known: r.status_known,
        priority: r.priority,
        priority_rank: r.priority_rank as u32,
        due_raw: r.due_raw,
        due: r.due.map(|d| d.format("%Y-%m-%d").to_string()),
        completed: r.completed,
        tags: r.tags,
        fm_tags: r.fm_tags,
        source: r.source.map(link_dto),
        excerpt: r.excerpt,
        created: r.created,
        modified: r.modified,
        version: version_dto(&r.version),
        read_only: r.read_only,
        card: shellcards::card_dto(r.card),
    }
}

fn attr_def(a: AttributeInputDto) -> AttrDef {
    AttrDef {
        key: a.key,
        name: a.name,
        r#type: AttrType::parse(&a.type_key),
        default: a.default.filter(|v| !v.is_null()),
        required: a.required,
        options: a.options.into_iter().map(option_def).collect(),
        to: a.to,
        multiple: a.multiple,
        description: a.description,
        built_in: false,
        icon: None, // v1-cards §4.2: addAttribute never writes an icon
    }
}

fn type_op(op: TypeOpDto) -> Result<TypeOp, IpcError> {
    Ok(match op {
        TypeOpDto::Set { field, value } => {
            let v = value.unwrap_or_default();
            match field.as_str() {
                "name" => TypeOp::SetName(v),
                "plural" => TypeOp::SetPlural(v),
                "folder" => TypeOp::SetFolder(v),
                "icon" => TypeOp::SetIcon(v),
                "color" => TypeOp::SetColor(v),
                "description" => TypeOp::SetDescription(Some(v).filter(|d| !d.trim().is_empty())),
                other => return Err(err("Io", format!("unknown type field {other}"))),
            }
        }
        TypeOpDto::Review { on } => TypeOp::SetReview(on),
        TypeOpDto::Preview { keys } => TypeOp::SetPreview(keys),
        TypeOpDto::Columns { keys } => TypeOp::SetColumns(keys),
        TypeOpDto::Views { names } => TypeOp::SetViews(names),
        TypeOpDto::ViewSort { name, sort } => TypeOp::SetViewSort { name, sort: sort.map(|l| l.into_iter().map(usage_sort).collect::<Result<Vec<_>, _>>()).transpose()? },
        TypeOpDto::ViewColumns { name, columns } => TypeOp::SetViewColumns { name, columns },
        TypeOpDto::ViewsSource { source } => TypeOp::SetViewsSource(source),
        // Slice Q3 (v1-views §39.2): the old words are accepted too (D-2179).
        TypeOpDto::ViewDisplay { name, view } => TypeOp::SetViewDisplay { name, view: view.map(|v| shellq::usage_view_from(&v)).transpose()? },
        TypeOpDto::ViewGroup { name, group } => TypeOp::SetViewGroup { name, group_by: group.map(|g| shellq::usage_group_from(&g)).transpose()? },
        TypeOpDto::ViewLanes { name, lanes } => TypeOp::SetViewLanes { name, lanes: lanes.map(|l| shellq::usage_lanes_from(&l)).transpose()? },
        TypeOpDto::ViewLaneOrder { name, lane_order } => TypeOp::SetViewLaneOrder { name, lane_order },
        TypeOpDto::ViewWidths { name, widths } => TypeOp::SetViewWidths { name, widths },
        TypeOpDto::ViewCopy { from, to } => TypeOp::CopyViewSettings { from, to },
        TypeOpDto::Hidden { keys } => TypeOp::SetHidden(keys),
        TypeOpDto::Embed { mode } => TypeOp::SetEmbed(match tegg_schema::EmbedMode::parse(&mode) {
            Some(m) => m,
            None => return Err(err("Io", format!("unknown embed mode {mode}"))),
        }),
        TypeOpDto::AddAttribute { attribute } => TypeOp::AddAttribute(attr_def(attribute)),
        TypeOpDto::UpdateAttribute { key, change } => TypeOp::UpdateAttribute {
            key,
            change: AttrChange {
                name: change.name,
                r#type: change.type_key.map(|t| AttrType::parse(&t)),
                default: change.default.map(|d| d.filter(|v| !v.is_null())),
                required: change.required,
                options: change.options.map(|o| o.into_iter().map(option_def).collect()),
                to: change.to,
                multiple: change.multiple,
                description: change.description,
            },
        },
        TypeOpDto::RemoveAttribute { key } => TypeOp::RemoveAttribute(key),
        TypeOpDto::MoveAttribute { key, to } => TypeOp::MoveAttribute { key, to: to as usize },
        // ms5-tasks §2.2 (5A-1).
        TypeOpDto::SetOptionState { attr, label, state } => TypeOp::SetOptionState { attr, label, state },
        TypeOpDto::AddOption { attr, option } => TypeOp::AddOption { attr, option: option_def(option) },
        TypeOpDto::SetOptionColor { attr, label, color } => TypeOp::SetOptionColor { attr, label, color },
        TypeOpDto::MoveOption { attr, label, to } => TypeOp::MoveOption { attr, label, to: to as usize },
        TypeOpDto::RemoveOption { attr, label } => TypeOp::RemoveOption { attr, label },
        TypeOpDto::RenameOption { attr, from, to } => TypeOp::RenameOption { attr, from, to },
        TypeOpDto::Card { keys } => TypeOp::SetCard(keys),
        TypeOpDto::AttributeIcon { key, icon } => TypeOp::SetAttributeIcon { key, icon },
    })
}

/// Slice SM-2: a day without a note gets the path its note would have.
pub(crate) fn with_day(core: &tegg_core::Core, t: LinkTargetDto) -> LinkTargetDto {
    let day_path = (t.kind == "date-missing").then(|| core.day_path(&t.target).unwrap_or_default());
    LinkTargetDto { day_path, ..t }
}

pub(crate) fn link_dto(t: LinkTarget) -> LinkTargetDto {
    LinkTargetDto {
        target: t.target,
        kind: match t.kind {
            LinkKind::Note => "note",
            LinkKind::Daily => "daily",
            LinkKind::DateMissing => "date-missing",
            LinkKind::Unresolved => "unresolved",
            // ms6-trash-media §2, §3.2 (6A).
            LinkKind::Trashed => "trashed",
            LinkKind::Media => "media",
        }
        .into(),
        path: t.path,
        title: t.title,
        day_path: None,
        type_key: t.r#type,
        review: None,
        status: None,
        due: None,
        completed: None,
        object: None,
    }
}

fn starter_dto(p: StarterPlan) -> StarterPlanDto {
    StarterPlanDto {
        add: p.add,
        skip: p
            .skip
            .into_iter()
            .map(|(key, why)| match why {
                StarterSkip::NameExists => StarterSkipDto { key, reason: "nameExists".into(), folder: None },
                StarterSkip::FolderUsed { folder } => StarterSkipDto { key, reason: "folderUsed".into(), folder: Some(folder) },
            })
            .collect(),
        skip_templates: p.skip_templates,
    }
}

/// A `Conflict` of a type write carries the type as on disk now (ms3-shell §14.3).
pub(crate) fn type_err(core: &Core, key: &str, e: CoreError) -> IpcError {
    let conflict = matches!(e, CoreError::Vault(VaultError::Conflict { .. }));
    let mut out = core_err(e);
    if conflict {
        out.disk = core.type_get(key).map(|t| Box::new(type_dto(t)));
    }
    out
}

#[tauri::command]
async fn type_get(state: State<'_, AppState>, key: String) -> Result<Option<TypeDto>, IpcError> {
    let core = core(&state)?;
    Ok(core.type_get(&key).map(type_dto))
}

#[tauri::command]
async fn type_create(state: State<'_, AppState>, name: String, plural: String, folder: Option<String>) -> Result<TypeDto, IpcError> {
    let core = core(&state)?;
    core.type_create_in(&name, &plural, folder.as_deref()).map(type_dto).map_err(core_err)
}

#[tauri::command]
async fn type_patch(app: AppHandle, state: State<'_, AppState>, key: String, base: Option<VersionDto>, ops: Vec<TypeOpDto>) -> Result<TypeDto, IpcError> {
    let core = core(&state)?;
    let base = base.as_ref().map(version_from).transpose()?;
    let ops = ops.into_iter().map(type_op).collect::<Result<Vec<_>, _>>()?;
    if ops.iter().any(TypeOp::needs_every_note) {
        every_note_here(&app)?;
    }
    // D-805, D-822: a new folder with objects to move is written by the folder-move job, after its zip.
    let (folders, ops): (Vec<_>, Vec<_>) = ops.into_iter().partition(|o| matches!(o, TypeOp::SetFolder(_)));
    // NFR-REL-02: a folder change is checked against the version the page read, as every type-file write (D-235).
    if !folders.is_empty() && ops.is_empty() {
        if let (Some(b), Some(disk)) = (base.as_ref(), core.type_get(&key).and_then(|t| t.version)) {
            if !b.same_content(&disk) {
                return Err(type_err(&core, &key, tegg_core::CoreError::Vault(VaultError::Conflict { disk })));
            }
        }
    }
    let mut t = if ops.is_empty() { core.type_get(&key).ok_or_else(|| err("UnknownType", "no such type"))? } else { core.type_patch(&key, base.as_ref(), &ops).map_err(|e| type_err(&core, &key, e))? };
    for op in folders {
        let TypeOp::SetFolder(f) = &op else { continue };
        if core.folder_move_count(&key, f) > 0 {
            core.jobs().start(tegg_core::tegg_jobs::JobOp::FolderMove { r#type: Some(key.clone()), to_folder: Some(f.clone()) }).map_err(job_err)?;
        } else {
            let base = t.version.clone();
            t = core.type_patch(&key, base.as_ref(), &[op]).map_err(|e| type_err(&core, &key, e))?;
        }
    }
    Ok(type_dto(t))
}

#[tauri::command]
async fn type_delete(app: AppHandle, state: State<'_, AppState>, key: String, base: VersionDto) -> Result<Vec<String>, IpcError> {
    every_note_here(&app)?;
    let core = core(&state)?;
    let base = version_from(&base)?;
    core.type_delete(&key, &base).map_err(|e| type_err(&core, &key, e))
}

#[tauri::command]
async fn type_template(state: State<'_, AppState>, key: String) -> Result<Option<TypeTemplateDto>, IpcError> {
    let core = core(&state)?;
    Ok(core.type_template(&key).map_err(core_err)?.map(|(path, bytes)| TypeTemplateDto { path, text: String::from_utf8_lossy(&bytes).into_owned() }))
}

#[tauri::command]
async fn type_usage(state: State<'_, AppState>, r#type: String) -> Result<TypeUsageDto, IpcError> {
    let core = core(&state)?;
    let u = core.type_usage(&r#type);
    Ok(TypeUsageDto {
        objects: u.objects as u32,
        values: u.values.into_iter().map(|(k, n)| (k, n as u32)).collect(),
        options: u.options.into_iter().map(|(k, m)| (k, m.into_iter().map(|(l, n)| (l, n as u32)).collect())).collect(),
    })
}

#[tauri::command]
async fn index_type_rows(state: State<'_, AppState>, r#type: String) -> Result<Vec<TypeRowDto>, IpcError> {
    let core = core(&state)?;
    Ok(core
        .type_rows(&r#type)
        .into_iter()
        .map(|r| TypeRowDto {
            path: r.path,
            id: r.id,
            title: r.title,
            created: r.created,
            modified: r.modified,
            values: r.values,
            links: r.links.into_iter().map(|t| with_day(&core, link_dto(t))).collect(),
            type_single: r.type_single,
            tags: r.tags,
        })
        .collect())
}

#[tauri::command]
async fn starter_plan(state: State<'_, AppState>) -> Result<StarterPlanDto, IpcError> {
    let core = core(&state)?;
    Ok(starter_dto(core.starter_plan()))
}

#[cfg(desktop)]
#[tauri::command]
async fn starter_add(state: State<'_, AppState>) -> Result<StarterPlanDto, IpcError> {
    let core = core(&state)?;
    core.starter_add().map(starter_dto).map_err(core_err)
}

/// `open_external` (ms3-shell §11.1, D-145, D-3327): the default macOS handler opens a web or mail URL, Finder opens a
/// local folder or selects any other local path; Tegg fetches and launches nothing (NFR-SEC-01 AC-9). With
/// `TEGG_TEST=1` nothing is opened.
#[cfg(desktop)]
#[tauri::command]
async fn open_external(url: String) -> Result<(), IpcError> {
    use external::{plan_open, OpenPlan, OpenRefusal};
    let plan = plan_open(&url).map_err(|e| match e {
        OpenRefusal::Unsupported => err("Unsupported", "only http, https, mailto and local file links are opened"),
        OpenRefusal::NotFound => err("NotFound", "nothing at this path"),
    })?;
    if crate::test_mode() {
        return Ok(());
    }
    let mut open = std::process::Command::new("/usr/bin/open");
    match plan {
        OpenPlan::Url(u) => open.arg(u),
        OpenPlan::Folder(p) => open.args(["-b", "com.apple.finder"]).arg(p),
        OpenPlan::Reveal(p) => open.arg("-R").arg(p),
    };
    open.spawn().map(|_| ()).map_err(|e| err("Io", e.to_string()))
}

/// D-511 (T2, AP-440): an options edit from the UI keeps each option's `state`, also for a renamed label.
#[cfg(test)]
mod bug_5a_fr_tsk_02_option_state_kept {
    use super::{option_def, option_dto, OptionDef};
    use tegg_schema::{patch, AttrChange, PatchContext, TypeOp};

    #[test]
    fn bug_5a_fr_tsk_02_option_state_kept() {
        let o = OptionDef { label: "Waiting".into(), color: Some("yellow".into()), extra: vec![("state".into(), serde_json::json!("open"))] };
        let back = option_def(option_dto(o.clone()));
        assert_eq!(back, o, "state survives the IPC round trip");
        let text = "version: 1\nname: Projekt\nplural: Projekty\nattributes:\n  - key: faze\n    name: Fáze\n    type: select\n    options:\n      - { label: Nápad, state: open, color: gray }\n      - { label: Hotovo, state: done, color: green }\n";
        let mut dtos: Vec<_> = tegg_schema::parse("projekt", text).def.attributes[0].options.clone().into_iter().map(option_dto).collect();
        dtos[0].label = "Myšlenka".into(); // a rename: the old label's extra can't be found by label
        let change = AttrChange { options: Some(dtos.into_iter().map(option_def).collect()), ..Default::default() };
        let out = patch("projekt", text, &[TypeOp::UpdateAttribute { key: "faze".into(), change }], &PatchContext { others: &[] });
        let out = out.expect("patch").expect("a change");
        assert!(out.contains("- { label: Myšlenka, state: open, color: gray }"), "the renamed option keeps its state:\n{out}");
    }
}

const UI_STATE_FILE: &str = "ui-state.json";

fn load_ui_state(dirs: &AppDirs) -> UiStateDto {
    tegg_vault::read_local_file(&dirs.root.join(UI_STATE_FILE)).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

#[tauri::command]
fn ui_state_get(state: State<AppState>) -> UiStateDto {
    load_ui_state(&state.dirs)
}

#[tauri::command]
fn ui_state_set(app: AppHandle, app_state: State<AppState>, state: UiStateDto) -> Result<(), IpcError> {
    let bytes = serde_json::to_vec_pretty(&state).map_err(|e| err("Io", e))?;
    tegg_vault::write_local_file(&app_state.dirs.root.join(UI_STATE_FILE), &bytes).map_err(|e| err("Io", e))?;
    // ms5-capture §4 (FR-CAP-01 AC-14): the pre-warmed capture windows re-apply the theme and the date format; they get
    // these choices only, never the rest of the state.
    let ui = serde_json::json!({ "theme": state.theme, "themeLight": state.theme_light, "themeDark": state.theme_dark, "dateTime": state.date_time });
    for w in [shell5b::CAPTURE, shell5b::SAVED] {
        let _ = app.emit_to(w, "ui:state", ui.clone());
    }
    Ok(())
}

/// The collation locale of this Mac (D-122): the explicit collation order if set, else the region locale.
fn region_locale() -> Option<String> {
    let read = |key: &str| {
        let out = std::process::Command::new("/usr/bin/defaults").args(["read", "-g", key]).output().ok()?;
        let s = String::from_utf8(out.stdout).ok()?.trim().to_string();
        (out.status.success() && !s.is_empty()).then_some(s)
    };
    let raw = read("AppleCollationOrder").or_else(|| read("AppleLocale"))?;
    let tag = raw.split('@').next().unwrap_or(&raw).replace('_', "-");
    Some(tag)
}

/// Set before the UI's first paint (ms3-shell §3.5, §3.6, §10): the stored theme, the region locale, and in the
/// test environment the start route and the time zone (`TZ`).
pub(crate) fn init_script(dirs: &AppDirs) -> String {
    let mut ui = load_ui_state(dirs);
    if let Some(theme) = test_var("TEGG_THEME").filter(|t| ["system", "light", "cream", "anthracite", "dark"].contains(&t.as_str())) {
        ui.theme = theme;
    }
    let route = test_var("TEGG_ROUTE");
    // D-504: with TEGG_TEST=1, `TEGG_NOW=<ISO 8601>` fixes the UI's clock (it starts there and runs on), so L6 tests run
    // on the criteria's test clock. Only a valid date-time with offset is used.
    let now_ms = test_var("TEGG_NOW").and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok()).map(|t| t.timestamp_millis());
    let clock = match now_ms {
        Some(ms) => format!(
            " (() => {{ const off = {ms} - Date.now(); const R = Date; class D extends R {{ constructor(...a) {{ if (a.length === 0) super(R.now() + off); else super(...a); }} static now() {{ return R.now() + off; }} }} window.Date = D; window.__TEGG_NOW__ = {ms}; }})();"
        ),
        None => String::new(),
    };
    // android-phone §6.1, §12.1 (D-2430, D-2434): the media URL base the WebView can reach, the native bridge, and the
    // test APK's forced layout. Empty on macOS, so its script is byte-identical to before.
    let android = if cfg!(target_os = "android") {
        let layout = test_var("TEGG_LAYOUT").filter(|l| l == "phone" || l == "desktop");
        format!(
            " window.__TEGG_MEDIA_BASE__ = location.protocol + '//tegg-media.localhost/'; window.__TEGG_NATIVE__ = {{ state: {{ insets: {{ top: 0, bottom: 0, left: 0, right: 0 }}, keyboard: false, systemDark: null, fontScale: 1 }}, receive(kind, p) {{ if (kind === 'window' && p) {{ Object.assign(this.state, p); window.dispatchEvent(new CustomEvent('tegg:native', {{ detail: this.state }})); }} }}, back() {{ return false; }} }};{}",
            layout.map(|l| format!(" window.__TEGG_LAYOUT__ = {};", serde_json::to_string(&l).unwrap_or_default())).unwrap_or_default()
        )
    } else {
        String::new()
    };
    format!(
        "window.__TEGG_UI_STATE__ = {}; window.__TEGG_REGION__ = {}; window.__TEGG_ROUTE__ = {}; window.__TEGG_TEST_MODE__ = {}; window.__TEGG_TZ__ = {}; window.__TEGG_PLATFORM__ = {};{clock}{android}",
        serde_json::to_string(&ui).unwrap_or_else(|_| "null".into()),
        // With TEGG_TEST=1, `TEGG_TEST_REGION=<tag>` gives the region, so L6 tests of day names don't depend on the Mac.
        serde_json::to_string(&test_var("TEGG_TEST_REGION").or_else(region_locale)).unwrap_or_else(|_| "null".into()),
        serde_json::to_string(&route).unwrap_or_else(|_| "null".into()),
        crate::test_mode(),
        // L6 time-zone runs: WebKit's content process doesn't inherit TZ, so the UI gets the zone here (D-382 run).
        serde_json::to_string(&test_var("TZ")).unwrap_or_else(|_| "null".into()),
        // android-shell §9.1 (D-2026).
        if cfg!(target_os = "android") { "\"android\"" } else { "\"macos\"" },
    )
}


/// ⌘Q, the status menu's `Quit Tegg` and the Quit Apple Event: the UI saves first and answers `app_quit` (D-196).
pub(crate) fn request_quit(app: &AppHandle) {
    if ALLOW_EXIT.load(std::sync::atomic::Ordering::SeqCst) {
        app.exit(0);
    } else {
        // v1-import-window §6.3: the question must be seen, so the main window is shown first.
        shell5b::show_main(app);
        let _ = app.emit_to("main", "app:quit-requested", ());
    }
}

/// The app's context (config, assets, capabilities, command manifest), for the real runtime and the ACL probe (D-570).
pub(crate) fn context<R: tauri::Runtime>() -> tauri::Context<R> {
    tauri::generate_context!()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    desktop_run();
    #[cfg(mobile)]
    mobile_run();
}

/// The desktop app: windows, menus, the capture window, the status item, hotkeys (unchanged, AR-03 AC-12).
#[cfg(desktop)]
fn desktop_run() {
    let dirs = app_dirs();
    shellimport::note_launch();
    // D-71: one instance per app bundle (FR-CAP-05 AC-4, AC-9); a second launch shows the first one's window.
    shell5b::single_instance(BUNDLE_ID);
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(AppState { dirs, core: Mutex::new(None), vault: Mutex::new(None), import: shellimport::new_shared() })
        // ms6-trash-media §3.6 (D-626): vault media for the webviews, read-only.
        .register_asynchronous_uri_scheme_protocol("tegg-media", shell6a::media_scheme)
        .setup(|app| {
            // Slice PIN (v1-pinned §5, FR-HOM-02 AC-20; test build): `TEGG_TEST_HOLD=first-index:<ms>` holds the end of
            // the vault's first index build, so the Pinned rows' `Loading` state can be seen.
            if let Some(ms) = test_var("TEGG_TEST_HOLD").and_then(|v| v.strip_prefix("first-index:").and_then(|m| m.parse::<u64>().ok())) {
                tegg_core::set_first_index_hold_ms(ms);
            }
            let handle = app.handle().clone();
            // FR-CNV-03 AC-7 (test build): `TEGG_TEST_HOLD=during-source-save:<vault path>` holds that file's next
            // replacing write after its temp file is written, before the rename.
            if let Some(target) = test_var("TEGG_TEST_HOLD").and_then(|v| v.strip_prefix("during-source-save:").map(tegg_format::nfc)) {
                let _ = tegg_vault::BEFORE_RENAME.set(Box::new(move |path: &str| {
                    if tegg_format::nfc(path) == target {
                        hold("during-source-save");
                    }
                }));
            }
            watch_mouse_buttons(handle.clone());
            // The default menu, with Quit replaced by an item that lets the UI save first (FR-EDT-08 AC-7, D-196).
            {
                use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
                let menu = Menu::default(&handle)?;
                if let Some(tauri::menu::MenuItemKind::Submenu(app_menu)) = menu.items()?.into_iter().next() {
                    for item in app_menu.items()? {
                        if let tauri::menu::MenuItemKind::Predefined(p) = &item {
                            if p.text().unwrap_or_default().starts_with("Quit") {
                                app_menu.remove(&item)?;
                            }
                        }
                    }
                    app_menu.append(&PredefinedMenuItem::separator(&handle)?)?;
                    app_menu.append(&MenuItem::with_id(&handle, "tegg-quit", format!("Quit {APP_NAME}"), true, Some("CmdOrCtrl+Q"))?)?;
                }
                // D-608: Help › Keyboard Shortcuts opens `help/shortcuts` in the main window. Slice I2 (§4.1):
                // File › Import… opens the Import window.
                for item in menu.items()? {
                    if let tauri::menu::MenuItemKind::Submenu(sub) = &item {
                        if sub.text().unwrap_or_default() == "File" {
                            sub.append(&MenuItem::with_id(&handle, shellimport::MENU_ID, strings::command("cmd.import"), true, None::<&str>)?)?;
                        }
                        if sub.text().unwrap_or_default() == "Help" {
                            sub.append(&MenuItem::with_id(&handle, "tegg-shortcuts", strings::menubar("shortcuts"), true, Some("CmdOrCtrl+Shift+/"))?)?;
                        }
                    }
                }
                app.set_menu(menu)?;
                app.on_menu_event(|app, e| {
                    if e.id() == "tegg-quit" {
                        request_quit(app);
                    } else if e.id() == shellimport::MENU_ID {
                        shellimport::menu_import(app);
                    } else if e.id() == "tegg-shortcuts" {
                        shell5b::show_main(app);
                        let _ = app.emit_to("main", "shell:route", serde_json::json!({ "route": "help/shortcuts" }));
                    }
                });
            }
            let dirs = app.state::<AppState>().dirs.clone();
            // The main window is built here so the init script runs before the UI (no flash of the wrong theme). A
            // login launch starts with it hidden: menu bar and hotkeys only (D-547).
            let main = tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
                .title(APP_NAME)
                .min_inner_size(winframe::MIN_SIZE.0, winframe::MIN_SIZE.1)
                .title_bar_style(tauri::TitleBarStyle::Overlay)
                .hidden_title(true)
                .visible(!shell5b::launched_at_login())
                .initialization_script(&init_script(&dirs));
            // D-3618 (FR-UX-02 AC-27): where the window was the last time.
            match winframe::initial(&handle, &dirs.root) {
                Some(f) => main.inner_size(f.width, f.height).position(f.x, f.y),
                None => main.inner_size(winframe::DEFAULT_SIZE.0, winframe::DEFAULT_SIZE.1),
            }
            .build()?;
            // ms5-capture §1: the pre-warmed capture window and panel, the status item, the global hotkeys.
            shell5b::build_windows(&handle)?;
            shell5b::setup_hotkeys(&handle);
            shell5b::set_status_item(&handle, shell5b::load_shell(&dirs.root).show_status_item)?;
            let path = test_var("TEGG_VAULT").map(PathBuf::from).or_else(|| Vault::last_opened(&dirs).filter(|(_, exists)| *exists).map(|(p, _)| p));
            if let Some(path) = path {
                // FR-VLT-01 AC-7: a vault that can't be opened leaves the app on its "open a vault" screen.
                if let Err(e) = open_vault(&handle, path) {
                    eprintln!("[tegg] could not open the vault: {}", e.message);
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            vault_current, vault_open, index_search, index_switcher, note_read, note_create, perf_mark, vault_create, vault_pick_dir,
            vault_last, vault_recent, vault_recent_remove, vault_recent_restore, app_about, vault_types, index_type_counts, index_list, nav_opened, nav_swipe_scroll, ui_state_get, ui_state_set,
            link_resolve, embed_load, index_path_by_id, open_external, note_write, note_create_exact, note_trash, note_discard, index_tags, index_conflicts, app_quit, type_get,
            type_create, type_patch, type_delete, type_template, type_usage, index_type_rows, starter_plan, starter_add,
            index_backlinks, index_broken_links, index_duplicate_titles, link_create_plan, link_create,
            daily_view, daily_dates, daily_draft, daily_create, daily_context, daily_backlinks,
            note_rename, job_cancel, job_confirm, job_report, job_retry, job_undo, job_redo, job_transform_result, job_interrupted,
            job_resolve_interrupted, backups_list, backup_restore, editor_open, editor_close,
            task_list, daily_tasks,
            shell5b::capture_context, shell5b::capture_create, shell5b::capture_ready, shell5b::capture_hide, shell5b::capture_resize,
            shell5b::capture_open_main, shell5b::capture_draft_get, shell5b::capture_draft_set, shell5b::capture_saved_show, shell5b::capture_saved_hover, shell5b::capture_suggest, shell5b::capture_links,
            shell5b::vault_settings, shell5b::vault_settings_patch, shell5b::vault_reveal, shell5b::shell_settings,
            shell5b::shell_settings_set, shell5b::hotkeys, shell5b::hotkeys_retry, shell5b::inbox_list, shell5b::inbox_count,
            shell5b::inbox_bulk, shell5b::capture_open, shell5b::index_versions,
            shell6a::trash_list, shell6a::object_trash, shell6a::trash_restore, shell6a::trash_delete, shell6a::trash_empty,
            shell6a::media_add, shell6a::media_add_paths, shell6a::media_pick, shell6a::media_open, shell6a::media_reveal,
            shell6a::capture_media_add,
            shell4d::tag_objects, shell4d::index_tagged_objects, shell4d::tag_usage, shell4d::tag_new_path, shell4d::tag_rename, shell4d::tag_delete, shell4d::convert_check, shell4d::convert_dismiss, shell4d::vault_convert,
            shell4e::type_move_plan, shell4e::type_move, shell4e::folder_move_preview, shell4e::tidy_now, shell4e::jobs_ready,
            shell4e::value_remove_start, shell4e::review_switch_start, shell4e::review_backfill_start, shell4e::type_delete_start,
            shell4d::merge_start, shell4d::job_plan, shell4d::backup_reveal,
            shellg1::graph_neighbourhood, shellg1::graph_vault, shellg1::graph_among,
            shellpin::pins_get, shellpin::pins_apply,
            shellrel::index_related,
            shellcards::type_card_example,
            shellq::queries_list, shellq::query_get, shellq::query_run, shellq::query_apply, shellq::query_revert, shellq::query_create,
            shellq::query_duplicate, shellq::query_rename, shellq::query_trash, shellq::query_restore, shellq::query_usages, shellq::query_view_usages, shellq::task_views_restore,
            shellimport::import_pick_source, shellimport::import_scan, shellimport::import_cancel, shellimport::import_where,
            shellimport::import_check_target, shellimport::import_plan, shellimport::import_start, shellimport::import_status,
            shellimport::import_discard, shellimport::import_transform_result,
            shellexport::export_pick, shellexport::export_write, shellpdf::export_pdf, shellexport::export_reveal,
            shellpdf::export_page_get, shellpdf::export_page_ready
        ])
        .build(context())
        .expect("error while building Tegg")
        .run(|app, event| {
            // ⌘Q and the Quit Apple Event first let the UI flush the open note (FR-EDT-08 AC-7): the UI answers with
            // `app_quit` when the note is saved or the user chose to quit anyway (D-196). Closing a window only hides
            // it: the app keeps running in the menu bar (FR-CAP-03 AC-1).
            let allowed = ALLOW_EXIT.load(std::sync::atomic::Ordering::SeqCst);
            // D-3618 (FR-UX-02 AC-27): the window's frame is stored after a change and once more at the quit.
            match &event {
                tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_), .. } if label == "main" => winframe::changed(app),
                tauri::RunEvent::ExitRequested { .. } => winframe::store(app),
                _ => {}
            }
            match event {
                tauri::RunEvent::ExitRequested { api, code, .. } if code.is_none() && !allowed => {
                    api.prevent_exit();
                    shell5b::show_main(app);
                    let _ = app.emit_to("main", "app:quit-requested", ());
                }
                tauri::RunEvent::WindowEvent { label, event: tauri::WindowEvent::CloseRequested { api, .. }, .. } if !allowed => {
                    api.prevent_close();
                    if let Some(w) = app.get_webview_window(&label) {
                        let _ = w.hide();
                    }
                }
                #[cfg(target_os = "macos")]
                tauri::RunEvent::Reopen { .. } => shell5b::show_main(app),
                _ => {}
            }
        });
}

/// The Android app (android-shell §5.2): one window, no menus, tray, hotkeys, capture or import window, no
/// single-instance socket; the vault opens on a background thread once "All files access" is on.
#[cfg(mobile)]
fn mobile_run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_tegg_android::init())
        // ms6-trash-media §3.6 (D-626): vault media for the webview, read-only.
        .register_asynchronous_uri_scheme_protocol("tegg-media", shell6a::media_scheme)
        .setup(|app| {
            mobile::setup(app)?;
            Ok(())
        })
        // android-phone §12.1: the test APK logs each IPC call's name (`TEGG_IPC_LOG`); the release logs nothing.
        .invoke_handler({
            let handler: Box<dyn Fn(tauri::ipc::Invoke<tauri::Wry>) -> bool + Send + Sync> = Box::new(tauri::generate_handler![
                vault_current, vault_open, index_search, index_switcher, note_read, note_create, perf_mark, vault_create,
                vault_last, vault_recent, vault_recent_remove, vault_recent_restore, vault_types, index_type_counts, index_list, nav_opened, nav_swipe_scroll,
                ui_state_get, ui_state_set, link_resolve, embed_load, index_path_by_id, note_write, note_create_exact,
                note_trash, note_discard, index_tags, index_conflicts, type_get, type_create, type_patch, type_delete, type_template, type_usage,
                index_type_rows, starter_plan, index_backlinks, index_broken_links, index_duplicate_titles,
                link_create_plan, link_create, daily_view, daily_dates, daily_draft, daily_create, daily_context,
                daily_backlinks, note_rename, job_cancel, job_confirm, job_report, job_retry, job_undo, job_redo, job_transform_result, job_interrupted,
                job_resolve_interrupted, backups_list, editor_open, editor_close, task_list, daily_tasks,
                shell5b::capture_context, shell5b::capture_create, shell5b::capture_links, shell5b::vault_settings, shell5b::vault_settings_patch, shell5b::inbox_list, shell5b::inbox_count,
                shell5b::index_versions, shell6a::trash_list, shell6a::object_trash, shell6a::trash_restore, shell6a::media_add,
                shell6a::media_add_paths, shell4d::tag_objects, shell4d::index_tagged_objects, shell4d::tag_usage,
                shell4d::tag_new_path, shell4e::folder_move_preview, shell4e::jobs_ready, shell4e::value_remove_start, shell4e::review_switch_start, shell4e::review_backfill_start, shell4e::type_delete_start, shell4d::job_plan, shellg1::graph_neighbourhood, shellg1::graph_vault,
                shellpin::pins_get, shellpin::pins_apply, shellrel::index_related, shellcards::type_card_example, shellq::queries_list, shellq::query_get, shellq::query_run, shellq::query_usages,
                shellq::query_view_usages, mobile::vault_start, mobile::vault_find, mobile::storage_access,
                mobile::storage_access_settings, mobile::android_open_url, mobile::android_window, mobile::android_recovery_put,
                mobile::android_recovery_get, mobile::android_recovery_drop, mobile::android_ime, mobilesync::sync_state,
                mobilesync::sync_now, mobilesync::sync_signal, mobilesync::sync_sign_in, mobilesync::sync_folders,
                mobilesync::sync_preview, mobilesync::sync_pair, mobilesync::sync_settings_set, mobilesync::sync_sign_out,
                mobilesync::sync_fetch, mobilesync::sync_remove_vault, mobilesync::sync_conflict_keep, mobilesync::sync_held,
                shellshare::share_current, shellshare::share_draft_set, shellshare::share_discard, shellshare::share_done,
                shellexportphone::phone_export_make, shellexportphone::phone_export_pdf, shellexportphone::phone_export_share, shellexportphone::phone_export_save, shellexportphone::phone_export_open
            ]);
            move |invoke: tauri::ipc::Invoke<tauri::Wry>| -> bool {
                mobile::ipc_log(invoke.message.command());
                // android-sync §10.5 (RA21): a vault write (android-phone §2.3) is the worker's `Wrote` trigger.
                mobilesync::on_invoke(&invoke);
                handler(invoke)
            }
        })
        .build(context())
        .expect("error while building Tegg")
        .run(|app, event| {
            // The quit flow of D-196 doesn't exist on Android (D-2027): the page saves when it is hidden.
            if let tauri::RunEvent::Resumed = event {
                mobile::resumed(app);
            }
        });
}

/// 5B preview feedback F1 (docs/feedback/ms5-5b.md): Logi Options+ sends the mouse's Back and Forward buttons as the
/// system's navigation swipe, not as buttons 4/5; they navigate as the touchpad's back swipe does (FR-NAV-03, D-165).
#[cfg(test)]
mod bug_ms5b_fr_nav_03_swipe_goes_back {
    use super::{nav_of, NavInput};

    #[test]
    fn bug_ms5b_fr_nav_03_swipe_goes_back() {
        assert_eq!(nav_of(NavInput::OtherMouseUp(3)), Some("back"));
        assert_eq!(nav_of(NavInput::OtherMouseUp(4)), Some("forward"));
        assert_eq!(nav_of(NavInput::OtherMouseUp(2)), None, "the middle button isn't navigation");
        assert_eq!(nav_of(NavInput::Swipe(1.0)), Some("back"), "a swipe with deltaX > 0 goes back, as in Safari and Chromium");
        assert_eq!(nav_of(NavInput::Swipe(-1.0)), Some("forward"));
        assert_eq!(nav_of(NavInput::Swipe(0.0)), None, "a vertical swipe isn't navigation");
    }

    /// D-1511 (FR-NAV-03 AC-14): the command answers what the shell reads from AppKit (`false` off macOS). The
    /// setting itself is the machine's, so only the agreement is checked.
    #[test]
    fn fr_nav_03_nav_swipe_scroll_answers_the_macos_setting() {
        let read = super::swipe_scroll_enabled();
        assert_eq!(super::nav_swipe_scroll(), read);
        #[cfg(target_os = "macos")]
        assert_eq!(read, objc2_app_kit::NSEvent::isSwipeTrackingFromScrollEventsEnabled());
        #[cfg(not(target_os = "macos"))]
        assert!(!read, "no swipe setting off macOS");
    }
}
