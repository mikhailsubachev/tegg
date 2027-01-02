//! Slice AND-4 (docs/contracts/android-sync.md §10, §13.1; RA21, RA23, RA26; D-2700…D-2784): the Android shell's
//! built-in Google Drive sync. The twelve `sync_*` commands, the private synced vaults under `<files_dir>/synced/`
//! (CP-2), pairing and the first run, one worker per open synced vault (the `Scheduler` and the `Engine`, RA21), the
//! sign-in through the plugin's Custom Tab and the Keystore token store, `Remove from this phone`, and the perf marks.
//! The engine is `tegg-sync`; Drive requests go through `ReqwestTransport` (`transport.rs`). The test APK may use
//! `DirRemote` instead (§10.9). Nothing here logs a token, a URL with a code, or a request body (NFR-SEC-01 AC-8).

use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{channel, RecvTimeoutError, Sender};
use std::sync::{Arc, Condvar, Mutex, Weak};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, Wry};
use tauri_plugin_tegg_android::TeggAndroid;
use tegg_core::{AppDirs, Core, CoreOptions};
use tegg_sync::drive::{DriveAuth, DriveRemote, TokenStore};
use tegg_sync::{
    classify, Account, ChangePage, Clock, ConflictKind, Cursor, DriveSync, Engine, EngineOptions, EntryKind, FetchError, HeldChoice, Keep, Pairing, PathClass,
    Progress, Remote, RemoteEntry, RemoteError, RemoteId, Revision, RunMode, RunOutcome, RunReport, Scheduler, SkippedKind, Start, SyncSettings,
    SyncStatus, SystemClock, Trigger,
};
use tegg_vault::LocalFs;

use crate::dto::{
    DriveFolderDto, IpcError, RemoteFileDto, SignedInDto, SkippedItemDto, StartStateDto, SyncConflictDto, SyncFoldersDto, SyncPreviewDto, SyncStateDto,
    VaultInfo,
};
use crate::syncservice::{ServiceCall, ServiceGuard};
use crate::{err, test_var, AppState};

/// §24.2 (D-2813, FR-SYN-20 AC-18): transfers in flight within a run's download and upload stages.
const TRANSFERS: usize = 4;
/// §24.1 (D-2812): `files/sync/notifications-asked`, written once the notifications dialog of the first pairing closed.
const NOTIFICATIONS_ASKED: &str = "notifications-asked";
/// RA20, §5.10: files above this size download only from a tap (100 MB as `formatSize` shows sizes, §20).
const LARGE: u64 = 100_000_000;
/// §10.5, CP-21: how long a run waits for the page's `flushed`.
const FLUSH_WAIT: Duration = Duration::from_millis(1000);
/// android-phone §2.3's `WRITE_COMMANDS`: a call is a vault write whether or not it succeeds (RA21's `Wrote`).
const WRITE_COMMANDS: &[&str] = &[
    "note_write", "note_create", "note_create_exact", "note_trash", "note_discard", "note_rename", "vault_create", "vault_settings_patch", "link_create",
    "daily_create", "object_trash", "trash_restore", "trash_delete", "trash_empty", "media_add", "media_add_paths", "capture_create",
    "share_discard",
    "capture_media_add", "pins_apply", "query_apply", "query_revert", "query_create", "query_duplicate", "query_rename", "query_trash",
    "query_restore", "task_views_restore", "type_create", "type_patch", "type_delete", "starter_add", "tag_rename", "tag_delete", "merge_start",
    "type_move", "tidy_now", "value_remove_start", "review_switch_start", "type_delete_start", "inbox_bulk", "backup_restore", "job_undo", "job_redo", "job_confirm",
    "job_retry", "job_cancel", "job_resolve_interrupted", "job_transform_result", "import_start",
];

// ---------------------------------------------------------------- the shell's sync state

/// Where requests go: Google Drive through the transport, or (the test APK only) `DirRemote` (§10.9).
enum Backend {
    /// `auth` is None when the build has no client ID (the test APK without `TEGG_TEST_REMOTE`): sign-in is refused.
    Drive { auth: Option<Arc<DriveAuth>>, transport: Arc<dyn tegg_sync::Transport> },
    #[cfg(not(feature = "preview"))]
    Dir(PathBuf),
}

pub(crate) struct SyncShell {
    synced_root: PathBuf,
    sync_root: PathBuf,
    backend: Backend,
    tokens: Arc<PluginTokens>,
    remote: Mutex<Option<Arc<dyn Remote>>>,
    worker: Mutex<Option<Arc<Worker>>>,
    /// §28 (D-3609): engines of closed vaults that may still be finishing a run, by root.
    detached: Mutex<Vec<(PathBuf, Weak<Engine>)>>,
    clock: Arc<dyn Clock>,
}

/// `files/sync/account.json` (§10.7): the signed-in account, beside the token; `signedOut` after `Sign out of Google`
/// (D-2772: before any sign-in the status is `needsSignIn`, after a sign-out `signedOut`). No token.
#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
struct AccountFile {
    email: String,
    account_id: String,
    #[serde(default)]
    signed_out: bool,
}

/// The refresh token in the plugin's Keystore store (§11.2). No `Debug`, nothing logged.
struct PluginTokens(AppHandle);

impl TokenStore for PluginTokens {
    fn get(&self) -> Option<String> {
        self.0.state::<TeggAndroid<Wry>>().token_get()
    }
    fn put(&self, refresh: &str) -> std::io::Result<()> {
        self.0.state::<TeggAndroid<Wry>>().token_put(refresh).map_err(std::io::Error::other)
    }
    fn clear(&self) -> std::io::Result<()> {
        self.0.state::<TeggAndroid<Wry>>().token_drop().map_err(std::io::Error::other)
    }
}

/// The engine's clock: the system's, or on the test APK `TEGG_NOW` moving forward in real time (§13.1).
struct TestClock {
    base: chrono::DateTime<chrono::FixedOffset>,
    start: Instant,
}

impl Clock for TestClock {
    fn now(&self) -> chrono::DateTime<chrono::FixedOffset> {
        self.base + chrono::Duration::from_std(self.start.elapsed()).unwrap_or_default()
    }
    fn sleep(&self, d: Duration) {
        std::thread::sleep(d)
    }
}

fn clock() -> Arc<dyn Clock> {
    match test_var("TEGG_NOW").and_then(|s| chrono::DateTime::parse_from_rfc3339(&s).ok()) {
        Some(base) => Arc::new(TestClock { base, start: Instant::now() }),
        None => Arc::new(SystemClock),
    }
}

/// §15.1 (D-2701): the release's OAuth client ID, given at build time by `npm run app:release`; the test APK has none.
#[cfg(all(target_os = "android", feature = "preview"))]
fn client_id() -> Option<String> {
    Some(env!("TEGG_GOOGLE_CLIENT_ID").to_string())
}

#[cfg(not(all(target_os = "android", feature = "preview")))]
fn client_id() -> Option<String> {
    None
}

/// §10.9 (D-2706, AR-08 AC-9): the test APK's fake remote, a folder inside `files_dir` named by `test-env.json`. The
/// release build has no such reader: the string exists only in this cfg.
#[cfg(not(feature = "preview"))]
fn test_remote(files_dir: &Path) -> Option<PathBuf> {
    crate::mobile::test_env("TEGG_TEST_REMOTE").map(PathBuf::from).map(|p| p.canonicalize().unwrap_or(p)).filter(|p| p.starts_with(files_dir))
}

fn plugin(app: &AppHandle) -> tauri::State<'_, TeggAndroid<Wry>> {
    app.state::<TeggAndroid<Wry>>()
}

fn shell(app: &AppHandle) -> tauri::State<'_, SyncShell> {
    app.state::<SyncShell>()
}

/// Called by `mobile::setup`: the sync state of the app (no request, no thread).
pub(crate) fn setup(app: &AppHandle, files_dir: &Path) {
    // `Vault::open` canonicalizes a vault's root, and Android's `filesDir` (`/data/user/0/<app>/files`) is a symlink to
    // `/data/data/<app>/files`; the shell's roots use the same spelling, or an open synced vault reads as shared and its
    // vault key (§6.1) differs from the pairing's.
    let canonical = files_dir.canonicalize().unwrap_or_else(|_| files_dir.to_path_buf());
    let files_dir = canonical.as_path();
    let tokens = Arc::new(PluginTokens(app.clone()));
    let clock = clock();
    let drive = || {
        let transport: Arc<dyn tegg_sync::Transport> = Arc::new(crate::transport::ReqwestTransport::new());
        let auth = client_id().and_then(|id| {
            let app_id = plugin(app).app_id().ok()?;
            let store: Arc<dyn TokenStore> = tokens.clone();
            Some(Arc::new(DriveAuth::new(id, format!("{app_id}:/oauth2redirect"), transport.clone(), store, clock.clone())))
        });
        Backend::Drive { auth, transport }
    };
    #[cfg(not(feature = "preview"))]
    let backend = match test_remote(files_dir) {
        Some(dir) => Backend::Dir(dir),
        None => drive(),
    };
    #[cfg(feature = "preview")]
    let backend = drive();
    app.manage(SyncShell {
        synced_root: files_dir.join("synced"),
        sync_root: files_dir.join("sync"),
        backend,
        tokens,
        remote: Mutex::new(None),
        worker: Mutex::new(None),
        detached: Mutex::new(Vec::new()),
        clock,
    });
    // §28: a removal the app didn't finish. Its folder is off the list already; the files can go in the background.
    let places = places(app);
    crate::syncremove::sweep_states(&places);
    std::thread::spawn(move || crate::syncremove::sweep_files(&places));
}

impl SyncShell {
    fn account(&self) -> Option<AccountFile> {
        tegg_vault::read_local_file(&self.sync_root.join("account.json")).and_then(|b| serde_json::from_slice(&b).ok())
    }

    fn write_account(&self, a: &AccountFile) -> Result<(), IpcError> {
        let bytes = serde_json::to_vec(a).map_err(|e| err("Io", e))?;
        tegg_vault::write_local_file(&self.sync_root.join("account.json"), &bytes).map_err(|e| err("Io", e))
    }

    fn signed_in(&self) -> bool {
        match &self.backend {
            Backend::Drive { auth: Some(a), .. } => a.signed_in(),
            Backend::Drive { auth: None, .. } => false,
            #[cfg(not(feature = "preview"))]
            Backend::Dir(_) => self.tokens.get().is_some(),
        }
    }

    fn signed_out(&self) -> bool {
        self.account().map(|a| a.signed_out).unwrap_or(false)
    }

    /// The remote, made once. Without a backend that can reach anything, a remote that answers `NeedsSignIn`.
    fn remote(&self) -> Arc<dyn Remote> {
        let mut slot = self.remote.lock().unwrap_or_else(|p| p.into_inner());
        if let Some(r) = slot.as_ref() {
            return r.clone();
        }
        let r: Arc<dyn Remote> = match &self.backend {
            Backend::Drive { auth: Some(a), transport } => Arc::new(DriveRemote::new(a.clone(), transport.clone())),
            Backend::Drive { auth: None, .. } => Arc::new(NoRemote),
            #[cfg(not(feature = "preview"))]
            Backend::Dir(dir) => match tegg_sync::fakes::DirRemote::open(dir) {
                Ok(d) => Arc::new(d),
                Err(_) => return Arc::new(NoRemote), // not cached: the test may create the folder later
            },
        };
        *slot = Some(r.clone());
        r
    }

    fn state_dir(&self, root: &Path) -> PathBuf {
        self.sync_root.join(tegg_vault::vault_key(root))
    }

    fn worker(&self) -> Option<Arc<Worker>> {
        self.worker.lock().unwrap_or_else(|p| p.into_inner()).clone()
    }
}

/// A remote that can't be reached: every call is `NeedsSignIn` (no sign-in is possible on this build).
struct NoRemote;

impl Remote for NoRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn get(&self, _: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn children(&self, _: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn folders(&self, _: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn find(&self, _: &RemoteId, _: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn changes(&self, _: &Cursor) -> Result<ChangePage, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn download(&self, _: &RemoteId, _: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn create(&self, _: &RemoteId, _: &str, _: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn update(&self, _: &RemoteId, _: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn create_folder(&self, _: &RemoteId, _: &str) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn move_to(&self, _: &RemoteId, _: &RemoteId, _: &RemoteId, _: &str) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn trash(&self, _: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn revisions(&self, _: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
    fn download_revision(&self, _: &RemoteId, _: &str, _: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(RemoteError::NeedsSignIn)
    }
}

fn remote_err(e: RemoteError) -> IpcError {
    match e {
        RemoteError::Offline => err("Offline", "Google Drive can't be reached"),
        RemoteError::NeedsSignIn => err("NotSignedIn", "sign in to Google"),
        RemoteError::NotFound => err("NotFound", "the folder can't be found"),
        RemoteError::Busy => err("Offline", "Google Drive is busy"),
        RemoteError::Full => err("Io", "Google Drive is full"),
        RemoteError::CursorInvalid => err("Io", "the change list was refused"),
        RemoteError::Denied(_) => err("Io", "Google Drive refused the request"),
        RemoteError::Other(_) => err("Io", "the request failed"),
    }
}

/// Runs `f` on a thread of its own (the engine and the transport block), and waits for it.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> T + Send + 'static) -> Result<T, IpcError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| err("Io", "the sync task stopped"))
}

// ---------------------------------------------------------------- statuses and marks

fn status_name(s: &SyncStatus) -> (&'static str, usize) {
    match s {
        SyncStatus::UpToDate => ("upToDate", 0),
        SyncStatus::Syncing { remaining } => ("syncing", *remaining),
        SyncStatus::Offline => ("offline", 0),
        SyncStatus::Retrying => ("retrying", 0),
        SyncStatus::Paused => ("paused", 0),
        SyncStatus::NeedsSignIn => ("needsSignIn", 0),
        SyncStatus::FolderGone | SyncStatus::NotPaired => ("folderGone", 0),
        SyncStatus::DriveFull => ("driveFull", 0),
        SyncStatus::SignedOut => ("signedOut", 0),
        SyncStatus::DeletionsHeld { count } => ("deletionsHeld", *count),
    }
}

/// The status the screens show (§5.11's precedence): the shell's sign-in state over the engine's.
fn shown_status(sh: &SyncShell, engine: Option<&Engine>) -> (&'static str, usize) {
    if !sh.signed_in() && !sh.signed_out() {
        return ("needsSignIn", 0);
    }
    let engine_status = engine.map(|e| e.status());
    if let Some(s @ (SyncStatus::NeedsSignIn | SyncStatus::FolderGone | SyncStatus::NotPaired | SyncStatus::DriveFull)) = &engine_status {
        return status_name(s);
    }
    if !sh.signed_in() {
        return ("signedOut", 0);
    }
    engine_status.as_ref().map(status_name).unwrap_or(("upToDate", 0))
}

/// §10.10 (NFR-PERF-08 AC-3): a timed line in `TEGG_PERF_LOG`, written on every occurrence. No token, no content.
fn perf(name: &str, extra: serde_json::Value) {
    let Some(log) = test_var("TEGG_PERF_LOG") else { return };
    let mut line = serde_json::json!({ "mark": name });
    if let (Some(o), Some(e)) = (line.as_object_mut(), extra.as_object()) {
        o.extend(e.clone());
    }
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(log) {
        let _ = f.write_all(format!("{line}\n").as_bytes());
    }
}

fn transfers(r: &RunReport) -> usize {
    let t = &r.transfers;
    t.downloads + t.creates + t.updates + t.trashes + t.remote_moves + t.local_moves + t.local_deletes + t.copies
}

fn conflict_kind(k: ConflictKind) -> &'static str {
    match k {
        ConflictKind::Both => "both",
        ConflictKind::DeletedElsewhere => "deletedElsewhere",
        ConflictKind::DeletedHere => "deletedHere",
        ConflictKind::Settings => "settings",
    }
}

fn skipped_kind(k: &SkippedKind) -> &'static str {
    match k {
        SkippedKind::Doc => "doc",
        SkippedKind::Sheet => "sheet",
        SkippedKind::Slides => "slides",
        SkippedKind::Form => "form",
        SkippedKind::Drawing => "drawing",
        SkippedKind::Shortcut => "shortcut",
        SkippedKind::GoogleOther => "googleOther",
        SkippedKind::Name => "name",
    }
}

// ---------------------------------------------------------------- the worker (§10.5)

enum Msg {
    Trigger(Trigger, &'static str),
    Auto(bool),
    /// A new sign-in: requests may go again, and a full run starts (§10.7).
    SignedIn,
    /// Sign-out: no request until a sign-in.
    Block,
    Stop,
}

/// One per open synced vault: owns the `Scheduler`, runs the `Engine`, serves fetches on a thread of its own.
pub(crate) struct Worker {
    root: PathBuf,
    engine: Arc<Engine>,
    tx: Mutex<Sender<Msg>>,
    fetches: Mutex<Sender<(String, bool)>>,
    /// The last run id the page answered with `flushed` (§10.5).
    flushed: Mutex<u64>,
    flushed_cv: Condvar,
    next_run: AtomicU64,
    /// NeedsSignIn, SignedOut, FolderGone: no request until a new sign-in (§10.5).
    blocked: AtomicBool,
    /// `sync-uploaded` (§10.10): when each path's write signal came.
    uploads: Arc<Mutex<HashMap<String, Instant>>>,
    /// §24.1: the running run's service guard, as the engine's progress reaches it.
    service: ServiceSlot,
}

/// §24.1 (D-2812): where an engine's progress finds the guard of the run in progress (none outside a guarded run).
type ServiceSlot = Arc<Mutex<Weak<ServiceGuard>>>;

/// An engine and the slot its progress reports to.
pub(crate) struct SyncEngine {
    engine: Arc<Engine>,
    service: ServiceSlot,
}

/// §24.1: a guard for one run, its calls sent to the plugin's `syncService`, and placed in `slot` for the run's
/// progress. A `start` Android refuses (a run that starts in the background) is reported as not started; the run goes
/// on as before (D-2812).
fn service_guard(app: &AppHandle, slot: &ServiceSlot) -> Arc<ServiceGuard> {
    let h = app.clone();
    let guard = Arc::new(ServiceGuard::new(Box::new(move |c: ServiceCall| {
        let (action, count) = match c {
            ServiceCall::Start { count } => ("start", Some(count)),
            ServiceCall::Update { count } => ("update", Some(count)),
            ServiceCall::Stop => ("stop", None),
        };
        let _ = plugin(&h).sync_service(action, count);
    })));
    *slot.lock().unwrap_or_else(|p| p.into_inner()) = Arc::downgrade(&guard);
    guard
}

impl Worker {
    fn send(&self, m: Msg) {
        let _ = self.tx.lock().unwrap_or_else(|p| p.into_inner()).send(m);
    }
}

/// The engine of a vault at `root` with its progress sent as `sync:status` (§5.13, §10.3).
fn engine_for(app: &AppHandle, root: &Path, uploads: Arc<Mutex<HashMap<String, Instant>>>) -> Result<SyncEngine, IpcError> {
    let sh = shell(app);
    let h = app.clone();
    let service: ServiceSlot = Arc::new(Mutex::new(Weak::new()));
    let to_guard = service.clone();
    let progress: Arc<dyn Fn(Progress) + Send + Sync> = Arc::new(move |p: Progress| {
        // §24.1: the run's guard, if the run has one (sync_held's run and fetches have none).
        let guard = to_guard.lock().unwrap_or_else(|x| x.into_inner()).upgrade();
        if let Some(g) = guard {
            g.transfers(p.remaining);
        }
        let (status, _) = status_name(&p.status);
        let _ = h.emit_to("main", "sync:status", serde_json::json!({ "status": status, "remaining": p.remaining }));
        if let Some(path) = &p.path {
            if let Some(t0) = uploads.lock().unwrap_or_else(|x| x.into_inner()).remove(path) {
                perf("sync-uploaded", serde_json::json!({ "ms": t0.elapsed().as_millis() as u64, "path": path }));
            }
        }
    });
    let opts = EngineOptions {
        remote: sh.remote(),
        state_dir: sh.state_dir(root),
        clock: sh.clock.clone(),
        tz: crate::local_tz(),
        hooks: None,
        report: None,
        progress: Some(progress),
        transfers: TRANSFERS,
    };
    let engine = Engine::open(opts).map(Arc::new).map_err(|e| err("Io", e))?;
    Ok(SyncEngine { engine, service })
}

fn start_worker(app: &AppHandle, root: &Path, se: SyncEngine, core: &Arc<Core>, uploads: Arc<Mutex<HashMap<String, Instant>>>) -> Arc<Worker> {
    let SyncEngine { engine, service } = se;
    let (tx, rx) = channel::<Msg>();
    let (ftx, frx) = channel::<(String, bool)>();
    let sh = shell(app);
    let blocked = !sh.signed_in() || matches!(engine.status(), SyncStatus::NeedsSignIn | SyncStatus::FolderGone | SyncStatus::NotPaired | SyncStatus::SignedOut);
    let w = Arc::new(Worker {
        root: root.to_path_buf(),
        engine,
        tx: Mutex::new(tx),
        fetches: Mutex::new(ftx),
        flushed: Mutex::new(0),
        flushed_cv: Condvar::new(),
        next_run: AtomicU64::new(1),
        blocked: AtomicBool::new(blocked),
        uploads,
        service,
    });
    // The fetch thread (§5.10): a running run serves fetches between its own steps, so they don't wait for it here.
    {
        let (app, weak_core, w2) = (app.clone(), Arc::downgrade(core), Arc::downgrade(&w));
        std::thread::spawn(move || {
            for (path, tap) in frx {
                let (Some(core), Some(w)) = (weak_core.upgrade(), w2.upgrade()) else { break };
                if w.blocked.load(Ordering::SeqCst) {
                    continue;
                }
                match w.engine.fetch(core.vault(), &path, tap) {
                    Ok(()) => {
                        let _ = app.emit_to("main", "sync:fetched", serde_json::json!({ "path": path }));
                    }
                    Err(_) => {
                        let (status, remaining) = shown_status(&shell(&app), Some(&w.engine));
                        let _ = app.emit_to("main", "sync:status", serde_json::json!({ "status": status, "remaining": remaining }));
                    }
                }
            }
        });
    }
    {
        let (app, weak_core, w2) = (app.clone(), Arc::downgrade(core), Arc::downgrade(&w));
        std::thread::spawn(move || run_worker(app, weak_core, w2, rx));
    }
    w.send(Msg::Trigger(Trigger::Opened, "opened"));
    w
}

fn run_worker(app: AppHandle, core: Weak<Core>, worker: Weak<Worker>, rx: std::sync::mpsc::Receiver<Msg>) {
    let t0 = Instant::now();
    let now = || t0.elapsed().as_millis() as u64;
    let Some(w) = worker.upgrade() else { return };
    let mut sched = Scheduler::new(w.engine.settings().auto);
    drop(w);
    let mut stop = false;
    while !stop {
        let wait = sched.next_wake().map(|at| at.saturating_sub(now())).unwrap_or(3_600_000);
        let first = match rx.recv_timeout(Duration::from_millis(wait.max(1))) {
            Ok(m) => Some(m),
            Err(RecvTimeoutError::Timeout) => None,
            Err(RecvTimeoutError::Disconnected) => break,
        };
        let Some(w) = worker.upgrade() else { break };
        let mut start: Option<(Start, &'static str)> = None;
        let mut handle = |m: Msg, sched: &mut Scheduler, start: &mut Option<(Start, &'static str)>, stop: &mut bool| match m {
            Msg::Stop => *stop = true,
            Msg::Auto(on) => sched.set_auto(on),
            Msg::Block => w.blocked.store(true, Ordering::SeqCst),
            Msg::SignedIn => {
                w.blocked.store(false, Ordering::SeqCst);
                if start.is_none() {
                    *start = sched.on(Trigger::Manual, now()).map(|s| (s, "signIn"));
                }
            }
            Msg::Trigger(t, name) => {
                if !w.blocked.load(Ordering::SeqCst) {
                    let s = sched.on(t, now());
                    if start.is_none() {
                        *start = s.map(|s| (s, name));
                    }
                }
            }
        };
        match first {
            Some(m) => handle(m, &mut sched, &mut start, &mut stop),
            None => {
                if !w.blocked.load(Ordering::SeqCst) {
                    start = sched.poll(now()).map(|s| (s, "tick"));
                }
            }
        }
        while let Some((s, trigger)) = start.take() {
            if stop {
                break;
            }
            run_once(&app, &core, &w, s, trigger);
            // Triggers that came during the run queue one more (§5.12).
            while let Ok(m) = rx.try_recv() {
                let mut ignored = None;
                handle(m, &mut sched, &mut ignored, &mut stop);
            }
            start = if w.blocked.load(Ordering::SeqCst) { None } else { sched.finished(now()).map(|s| (s, "queued")) };
        }
    }
}

fn run_once(app: &AppHandle, core: &Weak<Core>, w: &Arc<Worker>, start: Start, trigger: &str) {
    let mode = match start {
        Start::Full => RunMode::Full,
        Start::UploadOnly => RunMode::UploadOnly,
    };
    run_with(app, core, w, mode, trigger, true, |e, v| e.run(v, mode));
}

/// One run of the engine with the page's flush first and the events after (`run_once`, `sync_held`). With `service`, the
/// run holds the sync service while it transfers (§24.1, D-2812); `sync_held`'s run holds none.
fn run_with(app: &AppHandle, core: &Weak<Core>, w: &Arc<Worker>, mode: RunMode, trigger: &str, service: bool, go: impl FnOnce(&Engine, &tegg_vault::Vault) -> RunReport) {
    // §10.5, CP-21: the page flushes first (not before `hidden`'s upload-only run: the page flushed before it sent it).
    if mode == RunMode::Full {
        let id = w.next_run.fetch_add(1, Ordering::SeqCst);
        let _ = app.emit_to("main", "sync:flush", serde_json::json!({ "runId": id }));
        let guard = w.flushed.lock().unwrap_or_else(|p| p.into_inner());
        let _ = w.flushed_cv.wait_timeout_while(guard, FLUSH_WAIT, |f| *f < id);
    }
    let Some(core) = core.upgrade() else { return };
    let before: HashSet<String> = w.engine.remote_only().into_iter().map(|r| r.path).collect();
    let t0 = Instant::now();
    // §24.1: made before the run; its Drop stops the service whatever the outcome, a panic included.
    let guard = service.then(|| service_guard(app, &w.service));
    let report = go(&w.engine, core.vault());
    drop(guard);
    perf("sync-run", serde_json::json!({ "ms": t0.elapsed().as_millis() as u64, "trigger": trigger, "transfers": transfers(&report) }));
    for c in &report.new_conflicts {
        let _ = app.emit_to("main", "sync:conflict", serde_json::json!({ "path": c.path, "copy": c.copy, "kind": conflict_kind(c.kind) }));
    }
    // `Download all attachments` (§5.10): what a run brought down that was Drive-only swaps in on the page.
    for p in report.written.iter().filter(|p| before.contains(*p)) {
        let _ = app.emit_to("main", "sync:fetched", serde_json::json!({ "path": p }));
    }
    if let RunOutcome::Stopped(SyncStatus::NeedsSignIn | SyncStatus::FolderGone | SyncStatus::NotPaired | SyncStatus::SignedOut) = report.outcome {
        w.blocked.store(true, Ordering::SeqCst);
    }
    let (status, remaining) = shown_status(&shell(app), Some(&w.engine));
    let _ = app.emit_to("main", "sync:status", serde_json::json!({ "status": status, "remaining": remaining }));
}

/// Stops the open vault's worker (another vault opens, the vault is removed). A run in progress finishes its step.
pub(crate) fn detach(app: &AppHandle) {
    let sh = shell(app);
    let taken = sh.worker.lock().unwrap_or_else(|p| p.into_inner()).take();
    if let Some(w) = taken {
        w.send(Msg::Stop);
        let mut old = sh.detached.lock().unwrap_or_else(|p| p.into_inner());
        old.retain(|(_, e)| e.strong_count() > 0);
        old.push((w.root.clone(), Arc::downgrade(&w.engine)));
    }
}

/// §28 (D-3609): retires every engine of an earlier opening of `root`, waiting for a run in progress.
fn retire_detached(sh: &SyncShell, root: &Path) {
    let old: Vec<Arc<Engine>> = {
        let list = sh.detached.lock().unwrap_or_else(|p| p.into_inner());
        list.iter().filter(|(r, _)| nfc_path(r) == nfc_path(root)).filter_map(|(_, e)| e.upgrade()).collect()
    };
    for e in old {
        e.retire();
    }
}

/// Where Tegg keeps its synced vaults (§7.1).
pub(crate) fn synced_root(app: &AppHandle) -> PathBuf {
    shell(app).synced_root.clone()
}

/// The `Wrote` trigger of the IPC handler (android-phone §2.3's writes) and `sync-uploaded`'s start.
pub(crate) fn on_invoke(invoke: &tauri::ipc::Invoke<Wry>) {
    let cmd = invoke.message.command();
    if !WRITE_COMMANDS.contains(&cmd) {
        return;
    }
    let app = invoke.message.webview().app_handle().clone();
    let Some(sh) = app.try_state::<SyncShell>() else { return };
    let Some(w) = sh.worker() else { return };
    if test_var("TEGG_PERF_LOG").is_some() {
        if let tauri::ipc::InvokeBody::Json(v) = invoke.message.payload() {
            if let Some(p) = v.get("path").and_then(|p| p.as_str()) {
                w.uploads.lock().unwrap_or_else(|x| x.into_inner()).insert(tegg_format::nfc(p), Instant::now());
            }
        }
    }
    w.send(Msg::Trigger(Trigger::Wrote, "wrote"));
}

/// `Wrote` after a write has finished (android-share §5.3, CP-SH12): `on_invoke`'s trigger can run before the files of a
/// shared capture exist.
pub(crate) fn wrote(app: &AppHandle) {
    let Some(sh) = app.try_state::<SyncShell>() else { return };
    if let Some(w) = sh.worker() {
        w.send(Msg::Trigger(Trigger::Wrote, "wrote"));
    }
}

// ---------------------------------------------------------------- private vaults (§10.4)

fn nfc_path(p: &Path) -> String {
    tegg_format::nfc(&p.to_string_lossy())
}

/// A vault Tegg keeps in its own storage: directly under `<files_dir>/synced/`, with `.tegg/vault.yml`.
pub(crate) fn is_synced_root(app: &AppHandle, path: &Path) -> bool {
    let Some(sh) = app.try_state::<SyncShell>() else { return false };
    path.parent().map(|p| nfc_path(p) == nfc_path(&sh.synced_root)).unwrap_or(false) && path.join(".tegg/vault.yml").is_file()
}

fn read_pairing(dir: &Path) -> Option<serde_json::Value> {
    tegg_vault::read_local_file(&dir.join("pairing.json")).and_then(|b| serde_json::from_slice(&b).ok())
}

/// Whether the vault at `root` still has its first run to finish (§10.4: the start shows `opening` and resumes it).
pub(crate) fn first_run_pending(app: &AppHandle, root: &Path) -> bool {
    let sh = shell(app);
    read_pairing(&sh.state_dir(root)).map(|p| p.get("firstRunDone").and_then(|v| v.as_bool()) == Some(false)).unwrap_or(false)
}

/// Opens the synced vault at `root` (no access check: it is private storage, FR-VLT-01 AC-32), resuming its first run
/// when it hasn't finished, then starts its worker. The caller holds the start gate. Returns the vault and the engine.
pub(crate) fn open_synced(app: &AppHandle, root: &Path, engine: Option<SyncEngine>, uploads: Option<Arc<Mutex<HashMap<String, Instant>>>>) -> Result<VaultInfo, IpcError> {
    detach(app);
    let uploads = uploads.unwrap_or_default();
    let se = match engine {
        Some(e) => e,
        None => engine_for(app, root, uploads.clone())?,
    };
    let engine = se.engine.clone();
    if first_run_pending(app, root) {
        let dirs = app.state::<AppState>().dirs.clone();
        // §24.1 (D-2812; BT-1): the pairing's first run, or a resumed one, is a run too: it holds the sync service while
        // it transfers, so a first sync keeps going when Tegg goes to the background.
        let guard = service_guard(app, &se.service);
        let report = engine.first_run(root, &dirs);
        drop(guard);
        if !matches!(report.outcome, RunOutcome::Settled) && !root.join(".tegg/vault.yml").is_file() {
            return Err(err("Offline", "the vault couldn't be downloaded"));
        }
    }
    let fs: Arc<dyn tegg_vault::VaultFs> = Arc::new(engine.overlay(LocalFs::new(root)));
    let adapter: Arc<dyn tegg_vault::SyncAdapter> = Arc::new(DriveSync::new(engine.clone()));
    let info = crate::open_vault_with(app, root.to_path_buf(), &|path, dirs: &AppDirs| {
        Core::open_on(path, fs.clone(), dirs, CoreOptions { watch: true, sync: Some(adapter.clone()) }, tegg_core::OpenExtras { bulk_jobs: false })
    })?;
    let core = crate::core(&app.state::<AppState>())?;
    core.jobs().allow_note_rename(); // §27.2 (D-3601)
    core.jobs().allow_type_jobs(); // android-types §2 (D-3615)
    let w = start_worker(app, root, se, &core, uploads);
    *shell(app).worker.lock().unwrap_or_else(|p| p.into_inner()) = Some(w);
    Ok(info)
}

/// §27.2 (D-3601): whether the open vault's notes can be renamed here: built-in sync, and its first run has finished.
pub(crate) fn can_rename(app: &AppHandle) -> bool {
    open_worker(app).map(|w| !first_run_pending(app, &w.root)).unwrap_or(false)
}

/// The open synced vault's worker, or `NotPaired` when the open vault isn't synced.
fn open_worker(app: &AppHandle) -> Result<Arc<Worker>, IpcError> {
    let sh = shell(app);
    let w = sh.worker().ok_or_else(|| err("NotPaired", "the open vault isn't synced"))?;
    let open = app.state::<AppState>().vault.lock().unwrap_or_else(|p| p.into_inner()).clone();
    match open {
        Some(v) if nfc_path(Path::new(&v.path)) == nfc_path(&w.root) => Ok(w),
        _ => Err(err("NotPaired", "the open vault isn't synced")),
    }
}

// ---------------------------------------------------------------- Drive folders (setup, §12.4)

use tegg_sync::setup::folder_path;

/// The folder holds `.tegg/vault.yml` (FR-VLT-01 AC-30, D-2035).
fn is_vault(remote: &dyn Remote, folder: &RemoteId) -> Result<bool, RemoteError> {
    for t in remote.find(folder, ".tegg")?.into_iter().filter(|e| e.kind == EntryKind::Folder) {
        if remote.find(&t.id, "vault.yml")?.iter().any(|e| e.kind == EntryKind::File) {
            return Ok(true);
        }
    }
    Ok(false)
}

/// The number of Full files (RA20) under `folder`, walked breadth-first.
fn full_files(remote: &dyn Remote, folder: &RemoteId) -> Result<usize, RemoteError> {
    let mut n = 0;
    let mut queue = VecDeque::from([(folder.clone(), String::new())]);
    while let Some((id, prefix)) = queue.pop_front() {
        for e in remote.children(&id)? {
            let path = format!("{prefix}{}", tegg_format::nfc(&e.name));
            match e.kind {
                EntryKind::Folder => queue.push_back((e.id, format!("{path}/"))),
                EntryKind::File if classify(&path) == PathClass::Full => n += 1,
                _ => {}
            }
        }
    }
    Ok(n)
}

/// `name` as a vault folder name: the vault's file-name rule (FR-FMT-08), with ` (2)`… when the folder exists.
fn free_name(synced_root: &Path, name: &str) -> String {
    let base = tegg_format::sanitize_file_stem(name.trim());
    let base = if base.is_empty() { "Vault".to_string() } else { base };
    let taken = |n: &str| synced_root.join(n).exists();
    if !taken(&base) {
        return base;
    }
    (2..).map(|i| format!("{base} ({i})")).find(|n| !taken(n)).unwrap_or(base)
}

// ---------------------------------------------------------------- commands (§10.1)

/// `sync_state` for the open vault; with no vault open (the setup), the sign-in only.
#[tauri::command]
pub(crate) async fn sync_state(app: AppHandle) -> Result<SyncStateDto, IpcError> {
    blocking(move || {
        let sh = shell(&app);
        let account = if sh.signed_in() { sh.account().map(|a| a.email) } else { None };
        let open = app.state::<AppState>().vault.lock().unwrap_or_else(|p| p.into_inner()).clone();
        let w = sh.worker().filter(|w| open.as_ref().map(|v| nfc_path(Path::new(&v.path)) == nfc_path(&w.root)).unwrap_or(false));
        let empty = |route: &str, status: &str| SyncStateDto {
            route: route.into(),
            status: status.into(),
            remaining: 0,
            last_synced: None,
            files: 0,
            not_downloaded: 0,
            skipped: 0,
            pending: 0,
            account: account.clone(),
            folder_path: None,
            auto: true,
            all_attachments: false,
            conflicts: Vec::new(),
            skipped_items: Vec::new(),
            remote_only: Vec::new(),
            held: 0,
            icloud_stubs: 0,
            can_rename: false,
        };
        let Some(w) = w else {
            let (status, _) = shown_status(&sh, None);
            // FR-SYN-21 AC-1: a vault in shared storage gets only the route.
            return Ok(if open.is_some() { empty("shared", status) } else { empty("builtIn", status) });
        };
        let e = &w.engine;
        let (status, remaining) = shown_status(&sh, Some(e));
        // §23.3 (D-2796): unsaved edits kept as recovery copies are changes not on Drive either; Remove's refusal counts them.
        let pending = crate::core(&app.state::<AppState>())
            .map(|c| {
                let root = c.vault().root().to_string_lossy().into_owned();
                e.pending(c.vault()).unwrap_or(0) + crate::phone::recovery::count_vault(&crate::mobile::files_dir(&app).join("recovery"), &root)
            })
            .unwrap_or(0);
        let settings = e.settings();
        let remote_only: Vec<RemoteFileDto> = e.remote_only().into_iter().map(|r| RemoteFileDto { path: r.path, size: r.size }).collect();
        let skipped: Vec<SkippedItemDto> = e.skipped().into_iter().map(|s| SkippedItemDto { name: s.name, path: s.path, kind: skipped_kind(&s.kind).into() }).collect();
        let folder_path = read_pairing(&sh.state_dir(&w.root)).and_then(|p| p.get("folderPath").and_then(|v| v.as_str()).map(String::from));
        Ok(SyncStateDto {
            route: "builtIn".into(),
            status: status.into(),
            remaining: remaining as u32,
            last_synced: e.last_synced(),
            files: e.files_in_step() as u32,
            not_downloaded: remote_only.len() as u32,
            skipped: skipped.len() as u32,
            pending: pending as u32,
            account,
            folder_path,
            auto: settings.auto,
            all_attachments: settings.all_attachments,
            conflicts: e
                .conflicts()
                .into_iter()
                .map(|c| SyncConflictDto { kind: conflict_kind(c.kind).into(), path: c.path, copy: c.copy, found_at: c.found_at })
                .collect(),
            skipped_items: skipped,
            remote_only,
            held: e.held().len() as u32,
            icloud_stubs: e.icloud_stubs().len() as u32,
            can_rename: !first_run_pending(&app, &w.root),
        })
    })
    .await?
}

/// RA21's `Sync now` (D-2781: offline, the run ends `Offline`; the page reads it from `sync_state` and `sync:status`).
#[tauri::command]
pub(crate) async fn sync_now(app: AppHandle) -> Result<(), IpcError> {
    let sh = shell(&app);
    if !sh.signed_in() {
        return Err(err("NotSignedIn", "sign in to Google"));
    }
    let w = open_worker(&app)?;
    w.send(Msg::Trigger(Trigger::Manual, "manual"));
    Ok(())
}

/// §10.5 (CP-15): the page's part of RA21 and the flush.
#[tauri::command]
pub(crate) async fn sync_signal(app: AppHandle, signal: String, run_id: Option<u64>) -> Result<(), IpcError> {
    let Ok(w) = open_worker(&app) else { return Ok(()) };
    match signal.as_str() {
        "flushed" => {
            let mut f = w.flushed.lock().unwrap_or_else(|p| p.into_inner());
            *f = (*f).max(run_id.unwrap_or(u64::MAX));
            w.flushed_cv.notify_all();
        }
        "hidden" => {
            let pending = blocking({
                let (app, w) = (app.clone(), w.clone());
                move || crate::core(&app.state::<AppState>()).map(|c| w.engine.pending(c.vault()).map(|n| n > 0).unwrap_or(false)).unwrap_or(false)
            })
            .await?;
            w.send(Msg::Trigger(Trigger::Background { pending }, "hidden"));
        }
        "visible" => w.send(Msg::Trigger(Trigger::Foreground, "visible")),
        "wrote" => w.send(Msg::Trigger(Trigger::Wrote, "wrote")),
        _ => return Err(err("Unsupported", "unknown signal")),
    }
    Ok(())
}

/// §10.7: the sign-in in a Custom Tab, the token exchange, then the account. The page never sees the redirect.
#[tauri::command]
pub(crate) async fn sync_sign_in(app: AppHandle) -> Result<SignedInDto, IpcError> {
    blocking(move || {
        let sh = shell(&app);
        match &sh.backend {
            Backend::Drive { auth: None, .. } => return Err(err("Unsupported", "this build can't sign in to Google")),
            Backend::Drive { auth: Some(auth), .. } => {
                let verifier = random_b64(32)?;
                let state = random_b64(16)?;
                let url = auth.sign_in_url(&verifier, &state);
                let redirect = plugin(&app).sign_in(&url).map_err(|_| err("Io", "the browser can't open"))?;
                let Some(redirect) = redirect else { return Err(err("Cancelled", "sign-in was cancelled")) };
                auth.exchange(&redirect, &verifier, &state).map_err(|e| match e {
                    RemoteError::Offline => err("Offline", "Google can't be reached"),
                    _ => err("Cancelled", "sign-in didn't finish"),
                })?;
            }
            // §9.3: DirRemote's sign-in is instant and stores the fixture's fake refresh token through the real store.
            #[cfg(not(feature = "preview"))]
            Backend::Dir(_) => sh.tokens.put("1//TEST-REFRESH").map_err(|e| err("Io", e))?,
        }
        let account = sh.remote().account().map_err(remote_err)?;
        sh.write_account(&AccountFile { email: account.email.clone(), account_id: account.account_id, signed_out: false })?;
        if let Some(w) = sh.worker() {
            w.send(Msg::SignedIn);
        }
        Ok(SignedInDto { email: account.email })
    })
    .await?
}

fn random_b64(n: usize) -> Result<String, IpcError> {
    use base64::Engine as _;
    let mut b = vec![0u8; n];
    getrandom::fill(&mut b).map_err(|_| err("Io", "no random source"))?;
    Ok(base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(b))
}

/// The Drive folders of `parent` (My Drive when absent), sorted by name (D-122), each marked when it is a Tegg vault.
#[tauri::command]
pub(crate) async fn sync_folders(app: AppHandle, parent: Option<String>) -> Result<SyncFoldersDto, IpcError> {
    blocking(move || {
        let sh = shell(&app);
        if !sh.signed_in() {
            return Err(err("NotSignedIn", "sign in to Google"));
        }
        let remote = sh.remote();
        let root = remote.root().map_err(remote_err)?;
        let id = parent.map(RemoteId).unwrap_or_else(|| root.clone());
        let (path, parent_id, _) = folder_path(remote.as_ref(), &root, &id).map_err(remote_err)?;
        let mut folders = Vec::new();
        for f in remote.folders(&id).map_err(remote_err)? {
            if f.trashed {
                continue;
            }
            let v = is_vault(remote.as_ref(), &f.id).map_err(remote_err)?;
            folders.push(DriveFolderDto { id: f.id.0, name: tegg_format::nfc(&f.name), is_vault: v });
        }
        folders.sort_by(|a, b| tegg_vault::fold_name(&a.name).cmp(&tegg_vault::fold_name(&b.name)).then(a.name.cmp(&b.name)));
        // §26.2 (D-2824): the first page also lists Drive's Computers.
        let mut computers = Vec::new();
        if id == root {
            for c in remote.computers().map_err(remote_err)? {
                computers.push(DriveFolderDto { id: c.id.0, name: tegg_format::nfc(&c.name), is_vault: false });
            }
            computers.sort_by(|a, b| tegg_vault::fold_name(&a.name).cmp(&tegg_vault::fold_name(&b.name)).then(a.name.cmp(&b.name)));
        }
        Ok(SyncFoldersDto { path, parent_id: parent_id.filter(|_| id != root).map(|p| p.0), folders, computers })
    })
    .await?
}

/// The vault name the setup offers (` (2)` when taken) and the Full file count of the first run (CP-15).
#[tauri::command]
pub(crate) async fn sync_preview(app: AppHandle, folder_id: String) -> Result<SyncPreviewDto, IpcError> {
    blocking(move || {
        let sh = shell(&app);
        if !sh.signed_in() {
            return Err(err("NotSignedIn", "sign in to Google"));
        }
        let remote = sh.remote();
        let id = RemoteId(folder_id);
        let entry = remote.get(&id).map_err(remote_err)?;
        let files = full_files(remote.as_ref(), &id).map_err(remote_err)?;
        Ok(SyncPreviewDto { name: free_name(&sh.synced_root, &tegg_format::nfc(&entry.name)), files: files as u32 })
    })
    .await?
}

/// §10.4: pairs the Drive folder with a new vault in private storage, runs the first run, then opens it.
#[tauri::command]
pub(crate) async fn sync_pair(app: AppHandle, folder_id: String, name: String) -> Result<VaultInfo, IpcError> {
    let t0 = Instant::now();
    let info = blocking(move || {
        let sh = shell(&app);
        // D-2776: a shared-storage vault is named by its path, which holds `/`: refused before any request.
        if name.contains('/') || name.contains('\0') {
            return Err(err("Unsupported", "only a vault in Tegg's own storage can sync with Google Drive"));
        }
        let base = tegg_format::sanitize_file_stem(name.trim());
        if base.is_empty() || base == "." || base == ".." {
            return Err(err("Unsupported", "the vault needs a name"));
        }
        let root = sh.synced_root.join(&base);
        if read_pairing(&sh.state_dir(&root)).is_some() {
            return Err(err("AlreadyPaired", "this vault is already synced"));
        }
        if root.exists() {
            return Err(err("NameTaken", "a vault with this name exists"));
        }
        if !sh.signed_in() {
            return Err(err("NotSignedIn", "sign in to Google"));
        }
        let remote = sh.remote();
        let folder = RemoteId(folder_id);
        if !is_vault(remote.as_ref(), &folder).map_err(remote_err)? {
            return Err(err("NotATeggVault", "the folder has no .tegg/vault.yml"));
        }
        let my_drive = remote.root().map_err(remote_err)?;
        let (folder_path, _, ancestors) = folder_path(remote.as_ref(), &my_drive, &folder).map_err(remote_err)?;
        let account = match sh.account() {
            Some(a) if !a.signed_out => a,
            _ => {
                let a = remote.account().map_err(remote_err)?;
                AccountFile { email: a.email, account_id: a.account_id, signed_out: false }
            }
        };
        let uploads: Arc<Mutex<HashMap<String, Instant>>> = Arc::default();
        // §24.1 (D-2812): before the first run of the first pairing, Tegg asks for notifications once per install; the
        // answer doesn't matter, and a refusal doesn't stop sync.
        let asked = sh.sync_root.join(NOTIFICATIONS_ASKED);
        if !asked.exists() {
            let _ = plugin(&app).ask_notifications();
            let _ = tegg_vault::write_local_file(&asked, b"");
        }
        let se = engine_for(&app, &root, uploads.clone())?;
        se.engine
            .pair(Pairing {
                root: root.clone(),
                name: base.clone(),
                account_id: account.account_id,
                email: account.email,
                folder_id: folder,
                folder_path,
                ancestors,
                paired_at: crate::now_iso(),
                first_run_done: false,
            })
            .map_err(|e| err("Io", e))?;
        let m = app.state::<crate::mobile::Mobile>();
        let _gate = m.gate.lock().unwrap_or_else(|p| p.into_inner());
        crate::mobile::set_state(&app, StartStateDto::Opening { name: base.clone(), path: root.to_string_lossy().into_owned() });
        match open_synced(&app, &root, Some(se), Some(uploads)) {
            Ok(v) => {
                crate::mark_repeat("vault-opened");
                crate::mobile::set_state(&app, StartStateDto::Open { vault: v.clone() });
                Ok(v)
            }
            Err(e) => {
                crate::mobile::set_state(&app, StartStateDto::None);
                Err(e)
            }
        }
    })
    .await??;
    perf("sync-paired", serde_json::json!({ "ms": t0.elapsed().as_millis() as u64 }));
    Ok(info)
}

/// RA23's switches (machine-local, FR-STO-07 AC-18).
#[tauri::command]
pub(crate) async fn sync_settings_set(app: AppHandle, auto: Option<bool>, all_attachments: Option<bool>) -> Result<(), IpcError> {
    let w = open_worker(&app)?;
    let old = w.engine.settings();
    let new = SyncSettings { auto: auto.unwrap_or(old.auto), all_attachments: all_attachments.unwrap_or(old.all_attachments) };
    w.engine.set_settings(new.clone()).map_err(|e| err("Io", e))?;
    if new.auto != old.auto {
        w.send(Msg::Auto(new.auto));
    }
    // §5.10: turning `Download all attachments` on downloads them while the app is open.
    if new.all_attachments && !old.all_attachments {
        w.send(Msg::Trigger(Trigger::Manual, "allAttachments"));
    }
    Ok(())
}

/// §10.7 (FR-SET-01 AC-16): one revoke request, the token store emptied, every pairing `SignedOut`; vaults stay.
#[tauri::command]
pub(crate) async fn sync_sign_out(app: AppHandle) -> Result<(), IpcError> {
    blocking(move || {
        let sh = shell(&app);
        if let Some(w) = sh.worker() {
            w.send(Msg::Block);
            w.blocked.store(true, Ordering::SeqCst);
        }
        match &sh.backend {
            Backend::Drive { auth: Some(auth), .. } => {
                let _ = auth.sign_out(); // a failed revoke still clears the store (§8.5)
                let _ = sh.tokens.clear();
            }
            _ => {
                let _ = sh.tokens.clear();
            }
        }
        let mut a = sh.account().unwrap_or_default();
        a.signed_out = true;
        sh.write_account(&a)?;
        let (status, remaining) = shown_status(&sh, sh.worker().as_ref().map(|w| w.engine.as_ref()));
        let _ = app.emit_to("main", "sync:status", serde_json::json!({ "status": status, "remaining": remaining }));
        Ok(())
    })
    .await?
}

/// §5.10: queues the download of a Drive-only file.
#[tauri::command]
pub(crate) async fn sync_fetch(app: AppHandle, path: String, tap: bool) -> Result<(), IpcError> {
    let w = open_worker(&app)?;
    let path = tegg_format::nfc(&path);
    let Some(item) = w.engine.remote_only().into_iter().find(|r| tegg_format::nfc(&r.path) == path) else {
        return Err(err("NotRemoteOnly", "the file is on this phone"));
    };
    if item.size > LARGE && !tap {
        return Err(err("TooLarge", "large files download from a tap"));
    }
    if w.blocked.load(Ordering::SeqCst) || matches!(w.engine.status(), SyncStatus::Offline) {
        return Err(err("Offline", "Google Drive can't be reached"));
    }
    let _ = w.fetches.lock().unwrap_or_else(|p| p.into_inner()).send((item.path, tap));
    Ok(())
}

/// §10.8, §28 (D-2728, CP-22, D-3616): removes the synced vault from this phone when everything is on Drive. A vault whose
/// Drive folder is gone is refused with `FolderGone`; `anyway` is the owner's answer to that.
#[tauri::command]
pub(crate) async fn sync_remove_vault(app: AppHandle, path: Option<String>, anyway: Option<bool>) -> Result<(), IpcError> {
    blocking(move || {
        let anyway = anyway.unwrap_or(false);
        let asked = path.map(PathBuf::from);
        if let Some(root) = asked.as_ref().filter(|p| !is_open(&app, p)) {
            return remove_closed(&app, root, anyway);
        }
        let w = open_worker(&app)?;
        // §28: another vault was opened since `path` was the open one.
        if asked.is_some_and(|p| nfc_path(&p) != nfc_path(&w.root)) {
            return Err(err("CantCheck", "another vault was opened"));
        }
        let core = crate::core(&app.state::<AppState>())?;
        let vault_path = core.vault().root().to_string_lossy().into_owned();
        let recovery_dir = crate::mobile::files_dir(&app).join("recovery");
        // §23.3 (D-2794, D-2796): a listing or stat that fails refuses; recovery copies count as unsynced changes.
        if !anyway {
            refuse_gone(&app, &w.root)?;
            let pending = w.engine.pending(core.vault()).map_err(|e| err("CantCheck", e))?;
            let count = pending + w.engine.conflicts().len() + crate::phone::recovery::count_vault(&recovery_dir, &vault_path);
            if count > 0 {
                return Err(IpcError { count: Some(count as u32), ..err("NotSynced", count) });
            }
        }
        let root = w.root.clone();
        let engine = w.engine.clone();
        drop(core);
        drop(w);
        detach(&app);
        // §23.3 (D-2794): waits for a run or fetch in progress; nothing of the engine's starts after this.
        engine.retire();
        let m = app.state::<crate::mobile::Mobile>();
        let _gate = m.gate.lock().unwrap_or_else(|p| p.into_inner());
        crate::mobile::close_vault(&app);
        remove_copy(&app, &root, &vault_path)?;
        crate::mobile::set_state(&app, StartStateDto::None);
        Ok(())
    })
    .await?
}

fn is_open(app: &AppHandle, root: &Path) -> bool {
    let open = app.state::<AppState>().vault.lock().unwrap_or_else(|p| p.into_inner()).clone();
    open.is_some_and(|v| nfc_path(Path::new(&v.path)) == nfc_path(root))
}

/// §28 (FR-VLT-01 AC-43, D-3609): removes a synced vault that isn't open when everything is on Drive; no request. The open
/// vault, its worker and the start state are left alone.
fn remove_closed(app: &AppHandle, asked: &Path, anyway: bool) -> Result<(), IpcError> {
    let dirs = app.state::<AppState>().dirs.clone();
    // The list's own spelling (`Vault::open`'s): the vault key and the recovery copies go by it.
    let listed = tegg_vault::Vault::recent(&dirs).into_iter().map(|r| r.path).find(|p| nfc_path(p) == nfc_path(asked));
    let Some(root) = listed.filter(|p| is_synced_root(app, p)) else {
        return Err(err("NotPaired", "the vault isn't synced"));
    };
    let root = root.as_path();
    let sh = shell(app);
    // Waits for a run that is still finishing before it takes the gate, so opening another vault isn't held up by it.
    retire_detached(&sh, root);
    if !anyway {
        refuse_gone(app, root)?; // also before the gate: Drive can take its time
    }
    let m = app.state::<crate::mobile::Mobile>();
    let _gate = m.gate.lock().unwrap_or_else(|p| p.into_inner());
    // Opened (and perhaps closed again) meanwhile.
    if is_open(app, root) {
        return Err(err("CantCheck", "the vault was opened"));
    }
    retire_detached(&sh, root);
    let vault_path = root.to_string_lossy().into_owned();
    if anyway {
        return remove_copy(app, root, &vault_path);
    }
    if crate::syncremove::has_journal(&places(app), root) {
        return Err(err("CantCheck", "a rename hasn't finished"));
    }
    let recovery_dir = crate::mobile::files_dir(app).join("recovery");
    let engine = engine_for(app, root, Arc::default()).map_err(|e| err("CantCheck", e.message))?.engine;
    let count = tegg_sync::closed_vault_pending(&engine, root, &dirs).map_err(|e| err("CantCheck", e))?
        + crate::phone::recovery::count_vault(&recovery_dir, &vault_path);
    if count > 0 {
        return Err(IpcError { count: Some(count as u32), ..err("NotSynced", count) });
    }
    engine.retire();
    remove_copy(app, root, &vault_path)
}

/// D-3616: the copy on Drive that the question promises isn't there, and nothing of the vault can sync any more.
fn refuse_gone(app: &AppHandle, root: &Path) -> Result<(), IpcError> {
    let sh = shell(app);
    if tegg_sync::folder_gone(sh.remote().as_ref(), &sh.state_dir(root)) {
        return Err(err("FolderGone", "the vault's Drive folder can't be found"));
    }
    Ok(())
}

fn places(app: &AppHandle) -> crate::syncremove::Places {
    let sh = shell(app);
    crate::syncremove::Places { synced: sh.synced_root.clone(), sync: sh.sync_root.clone(), app: app.state::<AppState>().dirs.root.clone() }
}

/// §10.8, §28: the vault's folder, sync state, index, journals, recovery copies and its place on the list go; the files
/// last. The caller checked that everything is on Drive, or has the owner's `anyway`, and holds the gate.
fn remove_copy(app: &AppHandle, root: &Path, vault_path: &str) -> Result<(), IpcError> {
    let places = places(app);
    crate::syncremove::take_out(&places, root).map_err(|e| err("Io", e))?;
    let _ = crate::phone::recovery::remove_vault(&crate::mobile::files_dir(app).join("recovery"), vault_path);
    // BT-4: one implementation of D-219's recent list, in tegg-vault.
    let _ = tegg_vault::Vault::forget(&app.state::<AppState>().dirs, root);
    crate::syncremove::sweep(&places);
    Ok(())
}

/// §23.1 (FR-SYN-20 AC-16, D-2792): the owner's answer to deletions the brake holds.
#[tauri::command]
pub(crate) async fn sync_held(app: AppHandle, choice: String) -> Result<(), IpcError> {
    let choice = match choice.as_str() {
        "trash" => HeldChoice::Trash,
        "download" => HeldChoice::Download,
        _ => return Err(err("Unsupported", "choice is trash or download")),
    };
    let w = open_worker(&app)?;
    let core = crate::core(&app.state::<AppState>())?;
    let weak = Arc::downgrade(&core);
    drop(core);
    blocking(move || run_with(&app, &weak, &w, RunMode::Full, "held", false, |e, v| e.resolve_held(v, choice))).await
}

/// §5.7: `Keep` on a D7/D9 row; `Keep this version` (`file` / `copy`) on a settings row.
#[tauri::command]
pub(crate) async fn sync_conflict_keep(app: AppHandle, path: String, version: Option<String>) -> Result<(), IpcError> {
    blocking(move || {
        let w = open_worker(&app)?;
        let core = crate::core(&app.state::<AppState>())?;
        let keep = match version.as_deref() {
            None => Keep::Row,
            Some("file") => Keep::File,
            Some("copy") => Keep::Copy,
            Some(_) => return Err(err("Unsupported", "version is file or copy")),
        };
        w.engine.keep(core.vault(), &tegg_format::nfc(&path), keep).map_err(|e| crate::core_err(tegg_core::CoreError::Vault(e)))?;
        let (status, remaining) = shown_status(&shell(&app), Some(&w.engine));
        let _ = app.emit_to("main", "sync:status", serde_json::json!({ "status": status, "remaining": remaining }));
        Ok(())
    })
    .await?
}

#[allow(dead_code)]
fn _fetch_error(e: FetchError) -> IpcError {
    match e {
        FetchError::NotRemoteOnly => err("NotRemoteOnly", "the file is on this phone"),
        FetchError::TooLarge => err("TooLarge", "large files download from a tap"),
        FetchError::Offline => err("Offline", "Google Drive can't be reached"),
        FetchError::NotPaired => err("NotPaired", "the vault isn't paired"),
    }
}
