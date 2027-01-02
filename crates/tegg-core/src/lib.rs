//! Tegg core façade: opens a vault, owns the index, the watcher, background indexing, events and recency.
//! Interface: docs/contracts/ms2-core.md §3. No Tauri dependency (AR-03); no direct file access (AR-04 AC-1):
//! vault files go through `tegg-vault`, machine-local files through its Application Support helpers.
//!
//! One worker thread applies every change to the index in order: the initial catch-up (architecture §5.1),
//! then batches of changed paths from the watcher or a sync adapter (§5.4). Queries lock the index only
//! briefly, so they keep answering while indexing runs (FR-UX-07 AC-2).

use std::collections::{BTreeSet, HashMap, VecDeque};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Condvar, Mutex, MutexGuard};
use std::thread::JoinHandle;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use chrono::NaiveDate;
use tegg_format::{nfc, sanitize_file_stem};
use tegg_index::{is_indexable, prepare, Index, Prepared};
pub use tegg_index::{
    AttrFilter, Backlink, Conflict, TagInfo, ConflictKind, DateRange, IndexError, MatchField, MatchTier, ObjectInfo, QueryTier, SearchPage,
    AttributeHit, SearchQuery, SearchResult, Snippet, SwitcherItem, SwitcherKind, DuplicateDetails, fold,
};
pub use tegg_vault::{AppDirs, FileVersion, FolderSync, SyncAdapter, Vault, VaultError, VaultFs, WriteOutcome};
pub use tegg_jobs;
use tegg_vault::{FsChange, WatchGuard};

#[derive(Default, Clone)]
pub struct CoreOptions {
    /// FSEvents watcher (LocalFs only); false in MemFs tests.
    pub watch: bool,
    /// AR-04 AC-3; None = the folder adapter.
    pub sync: Option<Arc<dyn SyncAdapter>>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProgressState {
    Running,
    Done,
    Cancelled,
}

#[derive(Debug, Clone, PartialEq)]
pub enum CoreEvent {
    IndexProgress { done: usize, total: usize, state: ProgressState },
    VaultChanged { paths: Vec<String> },
    NoteConflict { path: String, mine: Vec<u8>, theirs: Vec<u8>, disk: FileVersion },
    Placeholders { count: usize },
    /// ms4-jobs §4: `job:progress` (FR-UX-07 AC-8).
    JobProgress(tegg_jobs::JobProgress),
    /// ms4-jobs §2.2, §9: a file for the UI's `@tegg/doc` worker; `live` when the file is open in an editor (D-386),
    /// whose transaction and autosave then write it.
    JobTransform { request: u64, source: String, text: String, ops: Vec<tegg_jobs::TextOp>, live: bool },
    /// v1-queries §1.7 (slice Q): after a `VaultChanged` with `.md` paths, the changed objects' type keys before and after.
    QueryStale { types: Vec<String>, paths: Vec<String> },
}

#[derive(Debug)]
pub enum CoreError {
    Vault(VaultError),
    Index(IndexError),
    /// D-180: the file's last read wasn't valid UTF-8; it is never written.
    NotUtf8,
    NotImplemented,
    /// standard-markdown-writing §5: the vault was closed before the check ended.
    Cancelled,
    /// standard-markdown-writing §5: the job engine's answer to a check.
    Job(String),
    /// ms3-shell §14.2.2 (3D).
    Schema(tegg_schema::SchemaError),
    SystemType,
    HasObjects(usize),
    UnknownType,
    /// ms4-links §3 (FR-LNK-04 AC-11): the Create offer's plan no longer holds; nothing was written.
    PlanChanged { now: LinkCreatePlan },
    /// ms4-links §3 (D-311): the target resolves now, or its file appeared; nothing was written.
    Exists { path: String },
    /// ms4-daily §3 (D-318): a Daily Note is created only by `daily_create`.
    UseDailyNote,
    /// ms4-daily §3: `daily_create` bytes don't have `type: daily-note`, the date and the date as title.
    DailyMismatch,
    /// ms5-tasks §11.6: `note_discard` of a file that isn't a note (`.tegg/`, `_templates/`, `.trash/`, not `.md`).
    Protected,
    /// ms5-capture §3.3 (5B): `capture_create` of Daily Note, Tag, Image, PDF or an unknown type key.
    UnsupportedType,
    /// ms5-capture §3.3 (5B): the bytes lack this type, `review: unreviewed` or a `created` value (D-595).
    NotACapture,
    /// ms5-capture §5.1 (5B): a vault setting D-336 or D-222 rejects; nothing was written.
    Invalid { reason: String },
    /// ms6-trash-media §3.4 (6A): the bytes aren't one of R72's media types (`media.refused`); nothing was written.
    Refused,
    /// ms6-trash-media §3.1 (6A, D-625): more than 200 MB; nothing was written.
    TooLarge,
    /// v1-pinned §1.4 (slice PIN): a pin operation the core refuses; nothing was written.
    Pin(pinned::PinError),
    /// v1-queries §1.1 (slice Q): a query operation the core refuses; nothing was written.
    Query(queries_q::QueryError),
}

/// D-198: a note as read, with whether its bytes are valid UTF-8 (D-180).
#[derive(Debug, Clone)]
pub struct NoteRead {
    pub bytes: Vec<u8>,
    pub version: FileVersion,
    pub utf8: bool,
    /// android-edit §3.1 (FR-FMT-12 AC-18, D-2512): reached through an on-disk name whose bytes differ from its NFC
    /// form; such a note is read-only on the phone. Always false on macOS.
    pub nfd_name: bool,
}

impl From<VaultError> for CoreError {
    fn from(e: VaultError) -> Self {
        CoreError::Vault(e)
    }
}

impl From<IndexError> for CoreError {
    fn from(e: IndexError) -> Self {
        CoreError::Index(e)
    }
}

/// Files read and parsed per index transaction: small enough that a query never waits long for the lock
/// and progress is reported well within 500 ms (D-110).
const BATCH: usize = 64;
/// How often a running catch-up reports progress (D-110: at least every 500 ms).
const PROGRESS_TICK: Duration = Duration::from_millis(200);
/// Watcher events are collected this long before they are applied (S4).
const SETTLE: Duration = Duration::from_millis(30);
/// Events kept for receivers created later (contract §3).
const EVENT_BUFFER: usize = 10_000;
const INDEX_FILE: &str = "index.sqlite";
const RECENT_FILE: &str = "recent.json";

enum Job {
    /// Offline catch-up or full rebuild, with progress (architecture §5.1); the listing made at open, if any.
    CatchUp(Option<Vec<String>>),
    Paths(Vec<String>),
    Stop,
}

#[derive(Default)]
struct Hub {
    buffer: VecDeque<CoreEvent>,
    subscribers: Vec<Sender<CoreEvent>>,
}

/// FR-VLT-05: where the switcher's Create item puts a new object.
#[derive(Clone)]
struct DefaultType {
    key: String,
    folder: String,
}

struct Shared {
    vault: Vault,
    index: Mutex<Index>,
    hub: Mutex<Hub>,
    pending: Mutex<usize>,
    idle: Condvar,
    /// D-819: the last watcher event, for the tidy job's quiet period (ms4-jobs §14.7).
    last_event: Mutex<Option<std::time::Instant>>,
    cancel: AtomicBool,
    /// Path → last opened (ms since the epoch), machine-local (D-105, FR-STO-07).
    recency: Mutex<(HashMap<String, i64>, bool)>,
    default_type: Mutex<DefaultType>,
    placeholders: Mutex<Vec<String>>,
    /// Contract android-sync §25.2: the placeholders the online-only banner counts.
    placeholder_notes: Mutex<Vec<String>>,
    jobs: Mutex<Sender<Job>>,
    /// Paths whose last read wasn't valid UTF-8 (D-180).
    not_utf8: Mutex<std::collections::HashSet<String>>,
    /// Type definitions by key for the index queries (rows, counts; 3D): read at open, after own type-file writes
    /// and on watched `.tegg/types/` changes, so a type page reads no file (D-233).
    type_defs: Mutex<std::collections::BTreeMap<String, tegg_schema::TypeFile>>,
    /// v1-cards §3.1 (slice OC): each type's card list (`TypeInfo.card`), refreshed with `type_defs`.
    type_cards: Mutex<std::collections::BTreeMap<String, tegg_schema::CardList>>,
    /// The `.tegg/types/` files' stamps (name, mtime, size) as of the last `refresh_types` (`fresh_types`).
    type_stamps: Mutex<Vec<(String, i128, u64)>>,
    /// ms6-trash-media §2, §3.2 (6A): the vault's non-note files and the trashed objects, read lazily from the file
    /// system and dropped on every change (part of the disposable index, AR-01).
    files: Mutex<Option<Arc<trash6a::FileCache>>>,
    /// G1 (v1-graph §1.5, D-990): false while the first index build of an empty index runs.
    graph_ready: AtomicBool,
    /// G1 (v1-graph §1.5, D-995): the running graph request's flag per window.
    graph_flags: Mutex<HashMap<String, tegg_index::CancelFlag>>,
    /// Slice Q (v1-queries §1.7): the matched type key of every indexed object as last reported, for `query:stale`'s
    /// "before" (filled after each catch-up, kept up to date by every `VaultChanged`).
    seen_types: Mutex<HashMap<String, String>>,
    /// D-504 (issue 130): the clock jobs stamp `modified` with; the shell's (its test clock too), else the machine's.
    clock: Mutex<Option<fn() -> String>>,
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|p| p.into_inner())
}

impl Shared {
    /// android-edit §3.1 (FR-FMT-12, D-2554): sets each list row's `read_only` when its file is stored under a name
    /// whose bytes differ from its NFC form. Rows already read-only cost nothing; `Vault::nfd_name` is false without
    /// I/O on macOS and for ASCII paths, and `LocalFs` resolves the rest through its per-folder listing cache.
    fn mark_nfd_read_only<'a>(&self, rows: impl Iterator<Item = (&'a str, &'a mut bool)>) {
        for (path, read_only) in rows {
            if !*read_only && self.vault.nfd_name(path) {
                *read_only = true;
            }
        }
    }

    fn emit(&self, e: CoreEvent) {
        // v1-queries §1.7: every `VaultChanged` holding `.md` paths is followed by `QueryStale`.
        let stale = match &e {
            CoreEvent::VaultChanged { paths } => self.query_stale(paths),
            _ => None,
        };
        self.emit_one(e);
        if let Some(s) = stale {
            self.emit_one(s);
        }
    }

    /// `QueryStale` for the `.md` paths of a `VaultChanged`: the matched type keys of those objects before (as last
    /// seen) and after (the index now), sorted, deduplicated.
    fn query_stale(&self, paths: &[String]) -> Option<CoreEvent> {
        let md: Vec<String> = paths.iter().filter(|p| p.ends_with(".md")).cloned().collect();
        if md.is_empty() {
            return None;
        }
        let now: Vec<Option<String>> = {
            let idx = lock(&self.index);
            md.iter().map(|p| idx.object(p).map(|o| o.r#type)).collect()
        };
        let mut types: BTreeSet<String> = BTreeSet::new();
        let mut seen = lock(&self.seen_types);
        for (p, after) in md.iter().zip(now) {
            let key = nfc(p);
            if let Some(before) = seen.get(&key) {
                types.insert(before.clone());
            }
            match after {
                Some(t) => {
                    types.insert(t.clone());
                    seen.insert(key, t);
                }
                None => {
                    seen.remove(&key);
                }
            }
        }
        Some(CoreEvent::QueryStale { types: types.into_iter().collect(), paths: md })
    }

    fn emit_one(&self, e: CoreEvent) {
        let mut hub = lock(&self.hub);
        if hub.buffer.len() == EVENT_BUFFER {
            hub.buffer.pop_front();
        }
        hub.buffer.push_back(e.clone());
        hub.subscribers.retain(|s| s.send(e.clone()).is_ok());
    }

    fn enqueue(&self, job: Job) {
        *lock(&self.pending) += 1;
        if lock(&self.jobs).send(job).is_err() {
            self.finished(1);
        }
    }

    fn finished(&self, n: usize) {
        let mut p = lock(&self.pending);
        *p = p.saturating_sub(n);
        if *p == 0 {
            self.idle.notify_all();
        }
    }

    fn save_recency(&self) {
        let mut r = lock(&self.recency);
        if !r.1 {
            return;
        }
        let map: serde_json::Map<String, serde_json::Value> = r.0.iter().map(|(k, v)| (k.clone(), (*v).into())).collect();
        let bytes = serde_json::Value::Object(map).to_string();
        if tegg_vault::write_local_file(&self.vault.local_dir().join(RECENT_FILE), bytes.as_bytes()).is_ok() {
            r.1 = false;
        }
    }

    fn load_default_type(&self) {
        let read = |p: &str| self.vault.read(p).ok().map(|(b, _)| String::from_utf8_lossy(&b).into_owned());
        let exists = |k: &str| tegg_schema::builtin(k).is_some() || self.vault.read(&format!(".tegg/types/{k}.yml")).is_ok();
        // D-541: the matched key of `default-type` (D-239), Quick Note when it names no type.
        let key = settings5b::default_type_of(read(".tegg/vault.yml").as_deref(), exists).key;
        let def = read(&format!(".tegg/types/{key}.yml")).or_else(|| tegg_schema::builtin(&key).map(str::to_string));
        // The fallback folder is the plural of the type's name, not its key (`Quick Notes`, not `quick-notes`).
        let name = def.as_deref().and_then(|t| yaml_str(t, "name")).unwrap_or_else(|| key.clone());
        let folder = def.as_deref().and_then(|t| yaml_str(t, "folder")).unwrap_or_else(|| default_folder(&name));
        *lock(&self.default_type) = DefaultType { key, folder };
    }
}

fn yaml_str(text: &str, key: &str) -> Option<String> {
    let docs = yaml_rust2::YamlLoader::load_from_str(text).ok()?;
    docs.first()?[key].as_str().map(str::to_string).filter(|s| !s.trim().is_empty())
}

/// BRD §5.1 default folders for system types; a user type's folder is its name in plural (FR-STO-01).
fn default_folder(type_name: &str) -> String {
    match type_name {
        "Daily Note" => "Daily".into(),
        "Quick Note" => "Quick Notes".into(),
        "PDF" => "PDFs".into(),
        other => format!("{other}s"),
    }
}

pub struct Core {
    shared: Arc<Shared>,
    worker: Option<JoinHandle<()>>,
    /// Mutex only so `Core` is `Sync` (the shell shares it between IPC threads).
    watch: Mutex<Option<WatchGuard>>,
    /// ms4-jobs §4: the job engine of this vault (stub until slice 4C is built).
    jobs_engine: tegg_jobs::Jobs,
    /// `OpenExtras::bulk_jobs` (false on Android): no task-views migration either (D-2408, D-2433).
    bulk_jobs: bool,
}

/// docs/contracts/android-shell.md §3.3 (FR-SYN-06 AC-50, D-2025; CP-1 → D-2036): what `Core::open_ext` adds to
/// `CoreOptions`. `bulk_jobs: false` (the Android app) starts no tidy job and refuses every bulk job (D-2007).
#[derive(Clone, Copy, Debug)]
pub struct OpenExtras {
    pub bulk_jobs: bool,
}

impl Default for OpenExtras {
    fn default() -> Self {
        OpenExtras { bulk_jobs: true }
    }
}

impl Core {
    /// docs/contracts/android-shell.md §3.3: `Core::open` with `OpenExtras`.
    pub fn open_ext(root: &Path, dirs: &AppDirs, opts: CoreOptions, extras: OpenExtras) -> Result<Core, CoreError> {
        let vault = Vault::open(root, dirs).map_err(|e| CoreError::Vault(VaultError::Io(std::io::Error::other(format!("{e:?}")))))?;
        Core::start(vault, opts, extras)
    }

    /// android-sync §7.2 (CP-16): `open_ext` on the vault at `root` whose files go through `fs` (the sync overlay
    /// `SyncedFs`, which watches through its inner `LocalFs`), opened with `Vault::open_on`.
    pub fn open_on(root: &Path, fs: Arc<dyn VaultFs>, dirs: &AppDirs, opts: CoreOptions, extras: OpenExtras) -> Result<Core, CoreError> {
        let vault = Vault::open_on(root, Box::new(fs), dirs).map_err(|e| CoreError::Vault(VaultError::Io(std::io::Error::other(format!("{e:?}")))))?;
        Core::start(vault, opts, extras)
    }
}

impl Core {
    /// §5.1: opens the vault (zero writes), opens or rebuilds the index in the background, starts the watcher.
    pub fn open(root: &Path, dirs: &AppDirs, opts: CoreOptions) -> Result<Core, CoreError> {
        let vault = Vault::open(root, dirs).map_err(|e| CoreError::Vault(VaultError::Io(std::io::Error::other(format!("{e:?}")))))?;
        Core::start(vault, opts, OpenExtras::default())
    }

    pub fn open_with(fs: Arc<dyn VaultFs>, dirs: &AppDirs, opts: CoreOptions) -> Result<Core, CoreError> {
        let vault = Vault::open_with(Box::new(fs), dirs).map_err(|e| CoreError::Vault(VaultError::Io(std::io::Error::other(format!("{e:?}")))))?;
        Core::start(vault, opts, OpenExtras::default())
    }

    fn start(vault: Vault, opts: CoreOptions, extras: OpenExtras) -> Result<Core, CoreError> {
        let local = vault.local_dir();
        let index = Index::open(&local.join(INDEX_FILE))?;
        if index.created() {
            review_backfill::clear(&local); // ms4-jobs §16.4: a new index.sqlite (none at open, or a reset)
        }
        let graph_ready = AtomicBool::new(!index.is_empty());
        let recency: HashMap<String, i64> = tegg_vault::read_local_file(&local.join(RECENT_FILE))
            .and_then(|b| serde_json::from_slice::<HashMap<String, i64>>(&b).ok())
            .unwrap_or_default();
        let (tx, rx) = channel();
        let shared = Arc::new(Shared {
            vault,
            index: Mutex::new(index),
            hub: Mutex::new(Hub::default()),
            pending: Mutex::new(0),
            idle: Condvar::new(),
            last_event: Mutex::new(None),
            cancel: AtomicBool::new(false),
            recency: Mutex::new((recency, false)),
            default_type: Mutex::new(DefaultType { key: "quick-note".into(), folder: "Quick Notes".into() }),
            placeholders: Mutex::new(Vec::new()),
            placeholder_notes: Mutex::new(Vec::new()),
            not_utf8: Mutex::new(Default::default()),
            type_defs: Mutex::new(Default::default()),
            type_cards: Mutex::new(Default::default()),
            type_stamps: Mutex::new(Vec::new()),
            files: Mutex::new(None),
            graph_ready,
            graph_flags: Mutex::new(HashMap::new()),
            seen_types: Mutex::new(HashMap::new()),
            clock: Mutex::new(None),
            jobs: Mutex::new(tx),
        });
        shared.load_default_type();
        shared.refresh_types();

        // FR-VLT-03, D-112: placeholders are listed at open and never read.
        let listing = shared.vault.list_files()?;
        let placeholders: Vec<String> = listing.iter().filter(|p| shared.vault.is_placeholder(p)).cloned().collect();
        // Contract android-sync §25.2 (D-2818, D-2819): the banner counts placeholders that stand for notes, never files
        // that are only on Google Drive in a synced vault.
        let notes: Vec<String> = placeholders
            .iter()
            .filter(|p| tegg_vault::placeholder_note(p).is_some() && !shared.vault.is_on_demand(p))
            .cloned()
            .collect();
        if !notes.is_empty() {
            shared.emit(CoreEvent::Placeholders { count: notes.len() });
        }
        *lock(&shared.placeholders) = placeholders;
        *lock(&shared.placeholder_notes) = notes;

        shared.enqueue(Job::CatchUp(Some(listing)));
        let worker = {
            let s = shared.clone();
            std::thread::Builder::new().name("tegg-index".into()).spawn(move || worker(s, rx)).map_err(|e| CoreError::Vault(VaultError::Io(e)))?
        };
        let watch = if opts.watch {
            let s = shared.clone();
            shared
                .vault
                .watch(Box::new(move |c| match c {
                    FsChange::Paths(p) => {
                        *lock(&s.last_event) = Some(std::time::Instant::now());
                        s.enqueue(Job::Paths(p))
                    }
                    FsChange::Rescan => s.enqueue(Job::CatchUp(None)),
                }))
                .map_err(|e| CoreError::Vault(VaultError::Io(e)))?
        } else {
            None
        };
        // AR-04 AC-3: remote changes enter through the adapter like watcher events.
        let adapter: Arc<dyn SyncAdapter> = opts.sync.unwrap_or_else(|| Arc::new(FolderSync));
        let s = shared.clone();
        adapter.start(Box::new(move |paths| s.enqueue(Job::Paths(paths))));
        let jobs_engine = tegg_jobs::Jobs::with_host(Arc::new(jobs4c::CoreHost { shared: shared.clone() }));
        if !extras.bulk_jobs {
            jobs_engine.disable_bulk();
        } else if opts.watch {
            tidy4e::spawn(Arc::downgrade(&shared), jobs_engine.handle());
        }
        Ok(Core { shared, worker: Some(worker), watch: Mutex::new(watch), jobs_engine, bulk_jobs: extras.bulk_jobs })
    }

    pub fn vault(&self) -> &Vault {
        &self.shared.vault
    }

    /// D-504 (issue 130): jobs take `modified` from this clock (ISO 8601 with offset) instead of the machine's.
    pub fn set_clock(&self, now: fn() -> String) {
        *lock(&self.shared.clock) = Some(now);
    }

    /// ms4-jobs §4: the job engine (note rename in 4C).
    pub fn jobs(&self) -> &tegg_jobs::Jobs {
        &self.jobs_engine
    }

    /// v1-import §5 (slice I1): the first index build after open has ended, so the index can answer for the whole
    /// vault (a plan against an existing vault needs it; v1-queries §11's `IndexNotReady` is the same flag).
    pub fn index_ready(&self) -> bool {
        self.shared.graph_ready.load(Ordering::SeqCst)
    }

    /// Every receiver gets all events since `open` (buffered), then live ones.
    pub fn events(&self) -> Receiver<CoreEvent> {
        let (tx, rx) = channel();
        let mut hub = lock(&self.shared.hub);
        for e in &hub.buffer {
            let _ = tx.send(e.clone());
        }
        hub.subscribers.push(tx);
        rx
    }

    /// Blocks until indexing and pending change processing are done, or the timeout passes (returns false).
    pub fn wait_idle(&self, timeout: Duration) -> bool {
        let p = lock(&self.shared.pending);
        let (p, _) = self.shared.idle.wait_timeout_while(p, timeout, |n| *n > 0).unwrap_or_else(|e| e.into_inner());
        *p == 0
    }

    /// FR-UX-07 AC-3: stops the running catch-up; the next open resumes it (D-110).
    pub fn cancel_indexing(&self) {
        self.shared.cancel.store(true, Ordering::SeqCst);
    }

    fn index(&self) -> MutexGuard<'_, Index> {
        lock(&self.shared.index)
    }

    pub fn search(&self, q: &SearchQuery) -> Result<SearchPage, CoreError> {
        Ok(self.index().search(q)?)
    }

    /// FR-NAV-01, D-105, D-106: objects by match tier and recency; a Create item last for a non-empty query.
    pub fn switcher(&self, q: &str, limit: usize) -> Vec<SwitcherItem> {
        let mut items = {
            let recency = lock(&self.shared.recency);
            self.index().switcher(q, &|p| recency.0.get(p).copied(), limit)
        };
        self.add_duplicate_details(&mut items);
        let title = nfc(&q.split_whitespace().collect::<Vec<_>>().join(" "));
        if !title.is_empty() {
            let d = lock(&self.shared.default_type).clone();
            items.push(SwitcherItem { kind: SwitcherKind::Create, path: None, title, r#type: d.key, folder: d.folder, matched_alias: None, tier: None, duplicate: None });
        }
        items
    }

    pub fn object(&self, path: &str) -> Option<ObjectInfo> {
        self.index().object(path)
    }

    pub fn objects(&self) -> Vec<ObjectInfo> {
        self.index().objects()
    }

    pub fn backlinks(&self, path: &str) -> Vec<String> {
        let mut out = self.index().backlinks(path);
        // FR-ATT-07 (ms6-trash-media §3.2): notes that embed or link an Image/PDF object's file.
        for (src, _) in self.media_sources(path) {
            if !out.contains(&src) {
                out.push(src);
            }
        }
        out.sort();
        out
    }

    /// FR-LNK-02 (D-257, ms3-shell §15.4): backlinks with the frontmatter key each link is in.
    pub fn backlinks_detailed(&self, path: &str) -> Vec<Backlink> {
        self.index().backlinks_detailed(path)
    }

    pub fn resolve_link(&self, target: &str) -> Option<String> {
        self.index().resolve_link(target)
    }

    pub fn conflicts(&self) -> Vec<Conflict> {
        self.index().conflicts()
    }

    pub fn daily_note(&self, date: NaiveDate) -> Option<String> {
        self.index().daily_note(date)
    }

    pub fn snapshot(&self) -> String {
        self.index().snapshot()
    }

    /// FR-VLT-03: placeholders found at open (D-112), never read; paths as on disk.
    pub fn placeholders(&self) -> Vec<String> {
        lock(&self.shared.placeholders).clone()
    }

    /// Contract android-sync §25.2 (D-2818, D-2819): the placeholders the online-only banner counts.
    pub fn placeholder_notes(&self) -> Vec<String> {
        lock(&self.shared.placeholder_notes).clone()
    }

    /// Reads through the vault and records recency in Application Support (D-105). Never writes to the vault.
    pub fn read_note(&self, path: &str, now: SystemTime) -> Result<(Vec<u8>, FileVersion), CoreError> {
        let r = self.read_note_info(path, now)?;
        Ok((r.bytes, r.version))
    }

    /// `read_note` with the UTF-8 flag (D-180, D-198). A non-UTF-8 read makes later writes to the path fail.
    pub fn read_note_info(&self, path: &str, now: SystemTime) -> Result<NoteRead, CoreError> {
        let (bytes, version) = self.shared.vault.read(path)?;
        let utf8 = std::str::from_utf8(&bytes).is_ok();
        {
            let mut bad = lock(&self.shared.not_utf8);
            if utf8 { bad.remove(&nfc(path)) } else { bad.insert(nfc(path)) };
        }
        let ms = now.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
        let mut rec = lock(&self.shared.recency);
        rec.0.insert(nfc(path), ms);
        rec.1 = true;
        let nfd_name = self.shared.vault.nfd_name(path);
        Ok(NoteRead { bytes, version, utf8, nfd_name })
    }

    /// D-185: tags with their display name (ms4-tags §1.2): every tag of `tag_rows`, count-0 Tag files included.
    pub fn tags(&self) -> Vec<TagInfo> {
        self.tag_rows().into_iter().map(|r| TagInfo { key: r.key, spelling: r.name, count: r.count }).collect()
    }

    /// D-194: a new file at exactly `path` (`Keep both`); `NameTaken` if the name exists.
    pub fn create_exact(&self, path: &str, bytes: &[u8]) -> Result<FileVersion, CoreError> {
        let path = nfc(path);
        let v = self.shared.vault.create_exact(&path, bytes)?;
        self.index().upsert(&path, bytes, &v)?;
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path] });
        Ok(v)
    }

    /// D-195: trash a file only if it is still `base` (Conflicts view). Returns the trash path.
    pub fn trash_note(&self, path: &str, base: &FileVersion) -> Result<String, CoreError> {
        let path = nfc(path);
        let to = self.shared.vault.trash_checked(&path, base)?;
        self.index().remove(&path)?;
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path, to.clone()] });
        Ok(to)
    }

    /// ms5-tasks §11.6 (D-492): deletes `path` (no trash) only when its current version equals `base`; `Conflict`
    /// otherwise, `NotFound` when absent. Only Markdown notes outside `.tegg/`, `_templates/` and `.trash/` (`Protected`).
    pub fn discard_note(&self, path: &str, base: &FileVersion) -> Result<(), CoreError> {
        let path = nfc(path);
        let top = path.split('/').next().unwrap_or("");
        if [".tegg", "_templates", ".trash"].contains(&top) || !path.to_lowercase().ends_with(".md") {
            return Err(CoreError::Protected);
        }
        self.shared.vault.discard_checked(&path, base)?;
        self.index().remove(&path)?;
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path] });
        Ok(())
    }

    /// The one write path (MS1 `Vault::write`), then the index is updated directly (architecture §5.3).
    /// A version mismatch emits `NoteConflict`, writes nothing and returns `Conflict` (FR-SYN-03 AC-7/AC-8).
    pub fn write_note(&self, path: &str, bytes: &[u8], base: Option<&FileVersion>) -> Result<WriteOutcome, CoreError> {
        let path = nfc(path);
        if path.starts_with(".trash/") {
            return Err(CoreError::Invalid { reason: "in the trash".into() }); // ms6-trash-media §1.5
        }
        if lock(&self.shared.not_utf8).contains(&path) {
            return Err(CoreError::NotUtf8);
        }
        match self.shared.vault.write(&path, bytes, base) {
            Ok(WriteOutcome::Written(v)) => {
                self.index().upsert(&path, bytes, &v)?;
                self.shared.emit(CoreEvent::VaultChanged { paths: vec![path] });
                Ok(WriteOutcome::Written(v))
            }
            Ok(WriteOutcome::Unchanged) => Ok(WriteOutcome::Unchanged),
            Err(VaultError::Conflict { disk }) => {
                let theirs = self.shared.vault.read(&path).map(|(b, _)| b).unwrap_or_default();
                self.shared.emit(CoreEvent::NoteConflict { path, mine: bytes.to_vec(), theirs, disk: disk.clone() });
                Err(CoreError::Vault(VaultError::Conflict { disk }))
            }
            Err(e) => Err(e.into()),
        }
    }

    /// FR-NAV-01 AC-7: a new note named after `title` in `dir` (a free name, FR-LNK-14); bytes come from
    /// `@tegg/doc` `newNote`. Indexed at once.
    pub fn create_note(&self, dir: &str, title: &str, bytes: &[u8]) -> Result<String, CoreError> {
        let (path, v) = self.shared.vault.create_file(dir, &sanitize_file_stem(title), "md", bytes)?;
        self.index().upsert(&path, bytes, &v)?;
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path.clone()] });
        Ok(path)
    }

    /// AR-04 AC-3: a change reported by a sync adapter (or a test); processed like a watcher event.
    pub fn notify_changed(&self, paths: &[String]) {
        self.shared.enqueue(Job::Paths(paths.to_vec()));
    }
}

impl Drop for Core {
    fn drop(&mut self) {
        *lock(&self.watch) = None;
        self.shared.cancel.store(true, Ordering::SeqCst);
        let _ = lock(&self.shared.jobs).send(Job::Stop);
        if let Some(w) = self.worker.take() {
            let _ = w.join();
        }
        self.shared.save_recency();
    }
}

// ---------------------------------------------------------------- the worker

fn worker(s: Arc<Shared>, rx: Receiver<Job>) {
    let mut queue: VecDeque<Job> = VecDeque::new();
    loop {
        let job = match queue.pop_front() {
            Some(j) => j,
            None => match rx.recv() {
                Ok(j) => j,
                Err(_) => return,
            },
        };
        match job {
            Job::Stop => return,
            Job::CatchUp(listing) => {
                *lock(&s.files) = None;
                let first = listing.is_some();
                catch_up(&s, listing);
                if first {
                    // FR-SYN-02 AC-4: crash leftovers (the only deletes an open does, and only of temp files),
                    // after the first catch-up so they don't delay the index (the index never reads them).
                    let _ = s.vault.clean_temp_files(SystemTime::now());
                }
                s.cancel.store(false, Ordering::SeqCst);
                s.finished(1);
            }
            Job::Paths(first) => {
                // Collect what arrives within the settle window into one batch.
                let mut paths = first;
                let mut merged = 1;
                let deadline = Instant::now() + SETTLE;
                loop {
                    let left = deadline.saturating_duration_since(Instant::now());
                    match rx.recv_timeout(left) {
                        Ok(Job::Paths(more)) => {
                            paths.extend(more);
                            merged += 1;
                        }
                        Ok(other) => {
                            queue.push_back(other);
                            break;
                        }
                        Err(RecvTimeoutError::Timeout) => break,
                        Err(RecvTimeoutError::Disconnected) => break,
                    }
                }
                apply_paths(&s, paths);
                s.finished(merged);
            }
        }
    }
}

fn threads() -> usize {
    // Capped at cores − 2 (S4 P8), so indexing never takes the whole machine.
    std::thread::available_parallelism().map(|n| n.get().saturating_sub(2)).unwrap_or(1).max(1)
}

/// Reads and parses `paths` in parallel, outside the index lock.
fn read_batch(s: &Shared, paths: &[String]) -> Vec<Prepared> {
    let n = threads().min(paths.len()).max(1);
    let chunk = paths.len().div_ceil(n);
    std::thread::scope(|scope| {
        let handles: Vec<_> = paths
            .chunks(chunk.max(1))
            .map(|part| {
                scope.spawn(move || {
                    part.iter()
                        .filter_map(|p| match s.vault.read(p) {
                            Ok((bytes, v)) => prepare(p, &bytes, &v),
                            Err(_) => None,
                        })
                        .collect::<Vec<_>>()
                })
            })
            .collect();
        handles.into_iter().flat_map(|h| h.join().unwrap_or_default()).collect()
    })
}

/// Test builds only (v1-pinned §5, FR-HOM-02 AC-20): how long the first index build after open holds its end, in ms
/// (`TEGG_TEST_HOLD=first-index:<ms>`, set by the app). 0: no hold.
static FIRST_INDEX_HOLD_MS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

/// Sets the test hold of the first index build (v1-pinned §5); the app calls it only in a test build.
pub fn set_first_index_hold_ms(ms: u64) {
    FIRST_INDEX_HOLD_MS.store(ms, Ordering::SeqCst);
}

/// Architecture §5.1: brings the index up to the files by `(mtime, size)`; a fresh index is a full rebuild.
/// Reports `IndexProgress` per batch and stops on cancel (FR-UX-07, D-110).
fn catch_up(s: &Shared, listing: Option<Vec<String>>) {
    // G1 (D-990): the graph answers once this build ends, however it ends; set before `Done` is reported, so a
    // listener that asks again on `done` gets the graph.
    struct Ready<'a>(&'a AtomicBool);
    impl Drop for Ready<'_> {
        fn drop(&mut self) {
            self.0.store(true, Ordering::SeqCst);
        }
    }
    let ready = Ready(&s.graph_ready);
    // The test hold (v1-pinned §5): the first build's end waits, once.
    if !s.graph_ready.load(Ordering::SeqCst) {
        let hold = FIRST_INDEX_HOLD_MS.swap(0, Ordering::SeqCst);
        if hold > 0 {
            std::thread::sleep(std::time::Duration::from_millis(hold));
        }
    }
    let files = match listing.map(Ok).unwrap_or_else(|| s.vault.list_files()) {
        Ok(f) => f,
        Err(_) => return,
    };
    let placeholders: BTreeSet<String> = lock(&s.placeholders).iter().cloned().collect();
    let on_disk: Vec<String> = files.into_iter().filter(|p| is_indexable(p) && !placeholders.contains(p)).collect();
    let known: HashMap<String, (i128, u64)> = match lock(&s.index).versions() {
        Ok(v) => v.into_iter().map(|(p, m, z)| (p, (m, z))).collect(),
        Err(_) => HashMap::new(),
    };
    let present: BTreeSet<&String> = on_disk.iter().collect();
    let gone: Vec<String> = known.keys().filter(|p| !present.contains(p)).cloned().collect();
    let mut need: Vec<String> = on_disk
        .iter()
        .filter(|p| match known.get(*p) {
            Some(k) => !matches!(s.vault.stat(p), Ok(Some(now)) if now == *k),
            None => true,
        })
        .cloned()
        .collect();
    need.sort();
    {
        let mut idx = lock(&s.index);
        for p in &gone {
            let _ = idx.remove(p);
        }
    }
    let total = need.len();
    s.emit(CoreEvent::IndexProgress { done: 0, total, state: ProgressState::Running });
    // D-110: progress at least every 500 ms, whatever a batch costs on a loaded machine.
    let done = AtomicUsize::new(0);
    let running = AtomicBool::new(true);
    let cancelled = std::thread::scope(|scope| {
        scope.spawn(|| {
            let mut last = 0;
            while running.load(Ordering::SeqCst) {
                std::thread::sleep(PROGRESS_TICK);
                let d = done.load(Ordering::SeqCst);
                if running.load(Ordering::SeqCst) && d < total {
                    s.emit(CoreEvent::IndexProgress { done: d.max(last), total, state: ProgressState::Running });
                    last = d;
                }
            }
        });
        let mut cancelled = false;
        for batch in need.chunks(BATCH) {
            if s.cancel.load(Ordering::SeqCst) {
                cancelled = true;
                break;
            }
            let prepared = read_batch(s, batch);
            let _ = lock(&s.index).apply(prepared);
            done.fetch_add(batch.len(), Ordering::SeqCst);
        }
        running.store(false, Ordering::SeqCst);
        cancelled
    });
    let d = done.load(Ordering::SeqCst);
    // v1-queries §1.7: the types `query:stale` reports as "before".
    let types = lock(&s.index).types_by_path();
    *lock(&s.seen_types) = types.into_iter().map(|(p, t)| (nfc(&p), t)).collect();
    drop(ready);
    if cancelled {
        s.emit(CoreEvent::IndexProgress { done: d, total, state: ProgressState::Cancelled });
    } else {
        s.emit(CoreEvent::IndexProgress { done: total, total, state: ProgressState::Done });
    }
}

/// Architecture §5.4: for each reported path, exists → re-index, gone → remove; event kinds are never
/// trusted, and a folder is reconciled both ways. Emits `VaultChanged` with the note paths that changed.
fn apply_paths(s: &Shared, paths: Vec<String>) {
    *lock(&s.files) = None;
    // ms6-trash-media §4 (6A): changes under `.trash/` are reported too (the Trash page and trashed chips follow them).
    let trashed: Vec<String> = paths.iter().map(|p| nfc(p.trim_matches('/'))).filter(|p| p == ".trash" || p.starts_with(".trash/")).collect();
    if !trashed.is_empty() {
        s.emit(CoreEvent::VaultChanged { paths: trashed });
    }
    let paths: BTreeSet<String> = paths.into_iter().map(|p| nfc(p.trim_matches('/'))).filter(|p| !p.is_empty()).collect();
    let mut changed: BTreeSet<String> = BTreeSet::new();
    if paths.iter().any(|p| p.starts_with(".tegg/")) {
        s.load_default_type();
        // FR-TYP-01 AC-6, FR-TYP-09 AC-9: type-file changes are reported like note changes; notes aren't reindexed.
        let types: Vec<&String> = paths.iter().filter(|p| p.starts_with(".tegg/types")).collect();
        if !types.is_empty() {
            s.refresh_types();
            changed.extend(types.into_iter().cloned());
        }
        // Slice PIN (v1-pinned §1.5, §2): the pins file's changes are reported, so the section re-reads it
        // (FR-SYN-03 AC-27, FR-HOM-02 AC-22). Conflict copies (`pinned 2.yml`) aren't the pins file.
        if paths.contains(pinned::PINNED_YML) {
            changed.insert(pinned::PINNED_YML.to_string());
        }
        // Slice Q (v1-queries §1.7, D-1472): query files (direct children, not dot or temp files; conflict copies too).
        changed.extend(paths.iter().filter(|p| queries_q::is_query_path(p)).cloned());
    }
    // v1-queries §1.7: template changes are reported (a template is a query usage, FR-TPL-04 AC-2).
    changed.extend(paths.iter().filter(|p| p.starts_with("_templates/") && p.ends_with(".md")).cloned());
    let mut read: Vec<String> = Vec::new();
    let mut folders: Vec<String> = Vec::new();
    let known: HashMap<String, (i128, u64)> = match lock(&s.index).versions() {
        Ok(v) => v.into_iter().map(|(p, m, z)| (p, (m, z))).collect(),
        Err(_) => HashMap::new(),
    };
    for p in &paths {
        if p.split('/').any(|c| c.starts_with('.')) && !is_indexable(p) {
            continue; // temp files, `.trash/`, `.tegg/`, `.obsidian/` (FR-SYN-02 AC-2, D-102)
        }
        if is_indexable(p) {
            if s.vault.is_placeholder(p) {
                continue;
            }
            match s.vault.stat(p) {
                Ok(Some(v)) => {
                    if known.get(p) != Some(&v) {
                        read.push(p.clone());
                    }
                }
                Ok(None) => {
                    if known.contains_key(p) {
                        let _ = lock(&s.index).remove(p);
                        changed.insert(p.clone());
                    }
                }
                Err(_) => folders.push(p.clone()),
            }
        } else if !p.ends_with(".md") && s.vault.stat(p).is_err() {
            folders.push(p.clone()); // a folder (created, renamed or removed with its notes)
        } else if !p.ends_with(".md") && matches!(s.vault.stat(p), Ok(None)) && known.keys().any(|k| k.starts_with(&format!("{p}/"))) {
            folders.push(p.clone()); // a folder that is gone
        }
    }
    if !folders.is_empty() {
        let files = s.vault.list_files().unwrap_or_default();
        for f in &folders {
            let prefix = format!("{f}/");
            for p in files.iter().filter(|p| p.starts_with(&prefix) && is_indexable(p) && !s.vault.is_placeholder(p)) {
                if let Ok(Some(v)) = s.vault.stat(p) {
                    if known.get(p) != Some(&v) {
                        read.push(p.clone());
                    }
                }
            }
            let present: BTreeSet<&String> = files.iter().collect();
            let gone: Vec<String> = known.keys().filter(|k| k.starts_with(&prefix) && !present.contains(k)).cloned().collect();
            let mut idx = lock(&s.index);
            for g in gone {
                let _ = idx.remove(&g);
                changed.insert(g);
            }
        }
    }
    read.sort();
    read.dedup();
    for batch in read.chunks(BATCH) {
        let prepared = read_batch(s, batch);
        changed.extend(prepared.iter().map(|p| p.path().to_string()));
        let _ = lock(&s.index).apply(prepared);
    }
    if !changed.is_empty() {
        s.emit(CoreEvent::VaultChanged { paths: changed.into_iter().collect() });
    }
}

// ---------------------------------------------------------------------------------------------------------------
// MS3 slice 3A (docs/contracts/ms3-shell.md §2, §10: `vault_types`, `index_type_counts`, `index_list`).

/// 3A's type definition, now the full 3D `TypeInfo` (ms3-shell §14.2.1, §14.10 item 5).
pub type TypeDef = TypeInfo;

impl Core {
    /// `index_type_counts`: objects per matched type key (FR-TYP-13, D-239); untyped files and `type` values that
    /// aren't one type as `page` (D-103); templates and `.trash/` are not indexed (FR-TPL-07, D-102); types without
    /// objects absent. A key without a definition (D-121) is listed under its most frequent raw spelling (ties by
    /// code point), as D-185 does for tags.
    pub fn type_counts(&self) -> std::collections::BTreeMap<String, usize> {
        let defined: BTreeSet<String> = self.shared.read_types().into_iter().map(|t| t.key).collect();
        let mut by_key: std::collections::BTreeMap<String, (usize, std::collections::BTreeMap<String, usize>)> = Default::default();
        for o in self.index().objects() {
            let e = by_key.entry(o.r#type.clone()).or_default();
            e.0 += 1;
            if let Some(raw) = o.type_raw {
                *e.1.entry(raw).or_default() += 1;
            }
        }
        by_key
            .into_iter()
            .map(|(key, (n, spellings))| {
                if defined.contains(&key) {
                    return (key, n);
                }
                let best = spellings.iter().fold(None::<(&String, usize)>, |b, (s, c)| match b {
                    Some((_, bc)) if bc >= *c => b,
                    _ => Some((s, *c)),
                });
                (best.map(|b| b.0.clone()).unwrap_or(key), n)
            })
            .collect()
    }

    /// `index_list`: the objects of one type (matched key, FR-TYP-13), same exclusions as `type_counts`, unsorted.
    pub fn list_type(&self, r#type: &str) -> Vec<ObjectInfo> {
        let want = tegg_format::type_key(r#type);
        self.index().objects().into_iter().filter(|o| o.r#type == want).collect()
    }

    /// `nav_opened`: records a note shown in the centre pane as opened, for switcher recency (D-105) and the
    /// launch landing (D-132, D-138). Machine-local; never writes to the vault.
    pub fn record_open(&self, path: &str, now: SystemTime) {
        let path = nfc(path);
        let ms = now.duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0);
        {
            let mut rec = lock(&self.shared.recency);
            rec.0.insert(path.clone(), ms);
            rec.1 = true;
        }
        let id = self.index().object(&path).and_then(|o| o.id);
        let last = serde_json::json!({ "path": path, "id": id });
        let _ = tegg_vault::write_local_file(&self.shared.vault.local_dir().join(LAST_FILE), last.to_string().as_bytes());
    }

    /// `nav_opened` with the route `menu` (D-3618, FR-HOM-04 AC-3): the phone's Menu page is the last page, so the next
    /// start shows it. Not an opened note: no switcher recency (D-138). Machine-local; never writes to the vault.
    pub fn record_menu(&self) {
        let last = serde_json::json!({ "path": MENU_ROUTE, "id": null });
        let _ = tegg_vault::write_local_file(&self.shared.vault.local_dir().join(LAST_FILE), last.to_string().as_bytes());
    }

    /// `vault_last`: the last opened note by path if it is still indexed, else the object with the same `id`
    /// (external rename); `None` when neither exists or it was moved to `.trash/` (D-132). Never writes.
    pub fn last_opened(&self) -> Option<(String, Option<String>)> {
        let bytes = tegg_vault::read_local_file(&self.shared.vault.local_dir().join(LAST_FILE))?;
        let v: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
        let path = nfc(v.get("path")?.as_str()?);
        let id = v.get("id").and_then(|i| i.as_str()).map(str::to_string);
        // D-349: a daily route, virtual or not, reopens as that route.
        if path.strip_prefix("daily/").and_then(tegg_format::date::parse_date).is_some() {
            return Some((path, None));
        }
        // D-3618: so does the phone's Menu page.
        if path == MENU_ROUTE {
            return Some((path, None));
        }
        let index = self.index();
        if let Some(o) = index.object(&path) {
            return Some((o.path, o.id));
        }
        let id = id?;
        index.objects().into_iter().find(|o| o.id.as_deref() == Some(id.as_str())).map(|o| (o.path, o.id))
    }

    /// `android_last_note_set` (slice AND-5a, docs/contracts/android-graph.md §2.2, §5, §6.2; D-3017, D-3030): records
    /// the phone's last note in `last-note.json` beside `last-opened.json`. NFC; ignored unless `path` is an indexed
    /// object outside `_templates/` and `.trash/` (so route strings never get in, D-3035 RT-8); written only when it
    /// differs from the stored one. Machine-local; never writes to the vault.
    pub fn record_last_note(&self, path: &str) {
        let path = nfc(path);
        if path.starts_with("_templates/") || path.starts_with(".trash/") {
            return;
        }
        let Some(o) = self.index().object(&path) else { return };
        let file = self.shared.vault.local_dir().join(LAST_NOTE_FILE);
        let last = serde_json::json!({ "path": o.path, "id": o.id });
        let stored = tegg_vault::read_local_file(&file).and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok());
        if stored.as_ref() == Some(&last) {
            return;
        }
        let _ = tegg_vault::write_local_file(&file, last.to_string().as_bytes());
    }

    /// `android_last_note_get` (slice AND-5a, §2.2, §5; D-3030): the stored last note if its path is still indexed,
    /// else the indexed object with the stored `id` (an external rename); `None` when trashed, deleted, never set or
    /// unreadable. A daily route string is never returned. Never writes.
    pub fn last_note(&self) -> Option<(String, Option<String>)> {
        let bytes = tegg_vault::read_local_file(&self.shared.vault.local_dir().join(LAST_NOTE_FILE))?;
        let v: serde_json::Value = serde_json::from_slice(&bytes).ok()?;
        let path = nfc(v.get("path")?.as_str()?);
        let id = v.get("id").and_then(|i| i.as_str()).map(str::to_string);
        let usable = |p: &str| !p.starts_with("_templates/") && !p.starts_with(".trash/");
        let index = self.index();
        if usable(&path) {
            if let Some(o) = index.object(&path) {
                return Some((o.path, o.id));
            }
        }
        let id = id?;
        index.objects().into_iter().find(|o| o.id.as_deref() == Some(id.as_str()) && usable(&o.path)).map(|o| (o.path, o.id))
    }
}

const LAST_FILE: &str = "last-opened.json";
/// The phone's Menu page in `LAST_FILE` (D-3618): its route, which no vault file's path can equal (they end in `.md`).
const MENU_ROUTE: &str = "menu";
const LAST_NOTE_FILE: &str = "last-note.json";

// ---------------------------------------------------------------------------------------------------------------
// MS3 slice 3B (docs/contracts/ms3-shell.md §11.1: `link_resolve` → `Core::resolve_links`).

/// What a link target resolved to (ms3-shell §11.1 `LinkTargetDto.kind`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LinkKind {
    Note,
    Daily,
    DateMissing,
    Unresolved,
    /// ms6-trash-media §2 (6A, D-615): resolves only in `.trash/`; `path` is the trashed path.
    Trashed,
    /// ms6-trash-media §3.2 (6A): a media file; `path` is the file, `LinkFields::object` its live Image/PDF object.
    Media,
}

/// One resolved link target (ms3-shell §11.1, fields as `LinkTargetDto`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LinkTarget {
    pub target: String,
    pub kind: LinkKind,
    pub path: Option<String>,
    pub title: Option<String>,
    pub r#type: Option<String>,
}

/// D-601 (v0.52 feedback): what a link chip shows of its target beyond `LinkTarget`: the trimmed string values of
/// `review`, `status`, `due` and `completed` (None when unresolved, absent or not a string).
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct LinkFields {
    pub review: Option<String>,
    pub status: Option<String>,
    pub due: Option<String>,
    pub completed: Option<String>,
    /// ms6-trash-media §3.2 (6A): for a `Media` target, the live Image or PDF object whose `file:` resolves to the file
    /// (several: path order); None otherwise.
    pub object: Option<String>,
}

impl Core {
    /// `link_resolve` with D-601's chip fields: one pass over the same objects (NFR-PERF-05 AC-3). Targets the live
    /// objects don't resolve are tried as media files (§3.2), then in `.trash/` (§2, D-615). A trashed source resolves
    /// as from its original path (§1.5).
    pub fn resolve_links_with_fields(&self, from: &str, targets: &[String]) -> Vec<(LinkTarget, LinkFields)> {
        let objs = self.objects();
        let by_path: HashMap<&str, &ObjectInfo> = objs.iter().map(|o| (o.path.as_str(), o)).collect();
        let text = |o: &ObjectInfo, k: &str| o.attributes.get(k).and_then(|v| v.as_str()).map(|s| s.trim().to_string()).filter(|s| !s.is_empty());
        let from = nfc(from);
        let from = from.strip_prefix(".trash/").unwrap_or(&from).to_string();
        let live = Resolver::new(&objs, &self.shared).resolve(&from, targets);
        let mut files: Option<Arc<trash6a::FileCache>> = None;
        live.into_iter()
            .map(|t| {
                if t.target.contains('#') && t.kind != LinkKind::Unresolved {
                    let cache = files.get_or_insert_with(|| self.file_cache()).clone();
                    if let Some(r) = trash6a::file_with_hash(&cache, &objs, &from, &t.target) {
                        return r;
                    }
                }
                if t.kind == LinkKind::Unresolved {
                    let cache = files.get_or_insert_with(|| self.file_cache()).clone();
                    if let Some(r) = trash6a::resolve_more(&cache, &objs, &self.shared, &from, &t.target) {
                        return r;
                    }
                }
                let fields = t.path.as_deref().and_then(|p| by_path.get(p)).map(|o| LinkFields {
                    review: text(o, "review"),
                    status: text(o, "status"),
                    due: o.attributes.get("due").and_then(|v| v.as_str().map(|s| s.trim().to_string())).filter(|s| !s.is_empty()),
                    completed: text(o, "completed"),
                    object: None,
                });
                (t, fields.unwrap_or_default())
            })
            .collect()
    }

    /// `link_resolve`: resolves every target of one note in one call, by the rules of ms3-shell §11.1 (dialect §6,
    /// FR-LNK-14, D-141, D-142, D-155, D-162), then media files and the trash (ms6-trash-media §2, §3.2). Read-only,
    /// records no recency.
    pub fn resolve_links(&self, from: &str, targets: &[String]) -> Vec<LinkTarget> {
        self.resolve_links_with_fields(from, targets).into_iter().map(|(t, _)| t).collect()
    }

    /// Slice P (D-935, v1-previews §2): the vault path of the indexed object whose frontmatter `id` equals `id` (NFC,
    /// exact), outside `.trash/` and `_templates/`; `None` when there is none. Reads the index only; no recency.
    pub fn path_by_id(&self, id: &str) -> Option<String> {
        let id = nfc(id);
        if id.is_empty() {
            return None;
        }
        // The pick of `Resolver` (the last indexed object with the id), so a preview follows the file links go to.
        self.objects().into_iter().filter(|o| o.id.as_deref() == Some(id.as_str())).last().map(|o| o.path)
    }
}

/// The link lookup tables of `resolve_links`, built once so a type page resolves every row in one pass (D-233).
pub(crate) struct Resolver<'a> {
    objs: &'a [ObjectInfo],
    shared: &'a Shared,
    by_path: HashMap<String, usize>,
    by_id: HashMap<&'a str, usize>,
    by_stem: HashMap<String, Vec<usize>>,
}

impl<'a> Resolver<'a> {
    pub(crate) fn new(objs: &'a [ObjectInfo], shared: &'a Shared) -> Resolver<'a> {
        let mut by_path: HashMap<String, usize> = HashMap::new();
        let mut by_id: HashMap<&str, usize> = HashMap::new();
        let mut by_stem: HashMap<String, Vec<usize>> = HashMap::new();
        for (i, o) in objs.iter().enumerate() {
            let p = nfc(&o.path).to_lowercase();
            let key = p.strip_suffix(".md").unwrap_or(&p).to_string();
            let stem = key.rsplit('/').next().unwrap_or(&key).to_string();
            by_path.insert(key, i);
            if let Some(id) = &o.id {
                by_id.insert(id.as_str(), i);
            }
            by_stem.entry(stem).or_default().push(i);
        }
        Resolver { objs, shared, by_path, by_id, by_stem }
    }

    pub(crate) fn resolve(&self, from: &str, targets: &[String]) -> Vec<LinkTarget> {
        let objs = self.objs;
        let (by_path, by_id, by_stem) = (&self.by_path, &self.by_id, &self.by_stem);
        if targets.is_empty() {
            return Vec::new();
        }
        let from = nfc(from);
        let from_dir = from.rsplit_once('/').map(|(d, _)| d.to_lowercase()).unwrap_or_default();
        let found = |target: &str, i: usize, kind: LinkKind| LinkTarget {
            target: target.to_string(),
            kind,
            path: Some(objs[i].path.clone()),
            title: Some(objs[i].title.clone()),
            r#type: Some(objs[i].r#type.clone()),
        };
        let none = |target: &str, kind: LinkKind| LinkTarget { target: target.to_string(), kind, path: None, title: None, r#type: None };
        targets
            .iter()
            .map(|target| {
                let mut t = nfc(target.trim());
                if let Some(i) = t.find('|') {
                    t.truncate(i);
                }
                if let Some(i) = t.find('#') {
                    t.truncate(i);
                }
                let t = t.trim().to_string();
                // D-162: a date is a Daily Note link first.
                if t.len() == 10 {
                    if let Ok(date) = NaiveDate::parse_from_str(&t, "%Y-%m-%d") {
                        return match lock(&self.shared.index).daily_note(date).and_then(|p| objs.iter().position(|o| o.path == p)) {
                            Some(i) => found(target, i, LinkKind::Daily),
                            None => none(target, LinkKind::DateMissing),
                        };
                    }
                }
                let lower = t.to_lowercase();
                let key = lower.strip_suffix(".md").unwrap_or(&lower);
                // D-3168, standard-markdown §3: `./` and `../` are paths from the linking note's folder; without a file
                // there, the name.
                match tegg_format::relative_target(&from_dir, key) {
                    tegg_format::RelativeTarget::No => {}
                    tegg_format::RelativeTarget::Path(p) => {
                        return match by_path.get(&p) {
                            // A Daily Note's path names the day.
                            Some(&i) if objs[i].r#type == "daily-note" && lock(&self.shared.index).daily_date_of(&objs[i].path).is_some() => found(target, i, LinkKind::Daily),
                            Some(&i) => found(target, i, LinkKind::Note),
                            None => {
                                let named = self.resolve(&from, &[tegg_format::relative::name_of(&t).to_string()]).into_iter().next();
                                named.map_or_else(|| none(target, LinkKind::Unresolved), |r| LinkTarget { target: target.to_string(), ..r })
                            }
                        };
                    }
                    tegg_format::RelativeTarget::Outside => return none(target, LinkKind::Unresolved),
                }
                // D-155: relative to the linking note's folder first.
                if !from_dir.is_empty() {
                    if let Some(&i) = by_path.get(&format!("{from_dir}/{key}")) {
                        return found(target, i, LinkKind::Note);
                    }
                }
                if let Some(&i) = by_path.get(key) {
                    return found(target, i, LinkKind::Note);
                }
                if let Some(&i) = by_id.get(t.as_str()) {
                    return found(target, i, LinkKind::Note);
                }
                if !key.contains('/') {
                    if let Some(c) = by_stem.get(key) {
                        let folder = |i: usize| objs[i].path.rsplit_once('/').map(|(d, _)| nfc(d).to_lowercase()).unwrap_or_default();
                        let best = c.iter().copied().find(|&i| folder(i) == from_dir).or_else(|| {
                            c.iter().copied().min_by(|&a, &b| {
                                (objs[a].path.chars().count(), &objs[a].path).cmp(&(objs[b].path.chars().count(), &objs[b].path))
                            })
                        });
                        if let Some(i) = best {
                            return found(target, i, LinkKind::Note);
                        }
                    }
                }
                none(target, LinkKind::Unresolved)
            })
            .collect()
    }
}

// ------------------------------------------------------------------------------------------------ slice 3D
// docs/contracts/ms3-shell.md §14.2: types and attributes (`types3d.rs`).
mod types3d;
pub use types3d::{StarterPlan, StarterSkip, TypeInfo, TypeRow, TypeUsage};

// ------------------------------------------------------------------------------------------------ slice 4A
// docs/contracts/ms4-links.md §3: backlinks panel, broken links, duplicate titles, create from a link (`links4a.rs`).
mod links4a;
mod jobs4c;
mod tidy4e;
mod movemap4e;
pub use movemap4e::{widens, MapRow, TypeMovePlan};
pub use links4a::{
    BacklinkEntry, BacklinkGroup, BacklinksPanel, BrokenGroup, BrokenLinks, CreateRefusal, DuplicateGroup,
    DuplicateObject, LinkCreatePlan, LinkCreated, Occurrence, OccurrenceKind,
};
pub use tegg_format::excerpt::{At, Excerpt, LinkTargetInfo, Mark, RSeg, TargetKind};

// ------------------------------------------------------------------------------------------------ slice 4B
// docs/contracts/ms4-daily.md §3: Daily Notes (`daily.rs`).
pub mod daily;

// MS4 slice 4F (docs/contracts/ms4-embeds.md §4).
mod embeds4f;
pub use embeds4f::{EmbedLoadState, EmbedNote};
pub use daily::{ContextRow, DailyContext, DailyContextPage, DailyCreated, DailyDraft, DailyView, DayWindow};

// ------------------------------------------------------------------------------------------------ slice 5A-1
// docs/contracts/ms5-tasks.md §2: the task query and the Daily Note's Tasks due (`tasks5a.rs`).
mod tasks5a;
pub use tasks5a::{DailyTaskRows, StatusOption, TaskDefs, TaskRow, TaskState};

// ------------------------------------------------------------------------------------------------ slice 5B
// docs/contracts/ms5-capture.md §3.3, §5.1, §7.1: capture, vault settings and the Inbox query.
pub mod capture5b;
mod inbox5b;
mod settings5b;
pub use inbox5b::InboxRow;
pub use settings5b::{DefaultTypeSetting, VaultKey, VaultSettings};

// ------------------------------------------------------------------------------------------------ slice 6A
// docs/contracts/ms6-trash-media.md §1, §3: the trash and media (`trash6a.rs`, `media6a.rs`).
mod trash6a;
pub mod media6a;
pub use media6a::{media_info, media_names, media_object, MediaAdd, MediaAdded, MediaInfo, MediaNames, MediaObjectFields, NameRequest, OwnerRef};
pub use tegg_vault::SystemTrash;
pub use trash6a::{Moved, TrashEntry, TrashKind, TrashRemoval};

// ------------------------------------------------------------------------------------------------ slice 4D-lite
// docs/contracts/ms4-tags.md §1: tags in the index (`tags4d.rs`).
mod tags4d;
pub use tags4d::{TagFileRef, TagObjectRow, TagRow, TagUsage};

// ------------------------------------------------------------------------------------------------ slice G1
// docs/contracts/v1-graph.md §1, §2: the local graph's neighbourhood query (`tegg_index::graph`, `graphg1.rs`).
mod graphg1;
// docs/contracts/v1-related.md §1.11 (slice REL): `index_related`.
mod related;
pub use related::RelatedError;
pub use tegg_index::{RelatedEntry, RelatedList, RelatedParams, RelatedReason};
pub use tegg_index::{AmongNode, AmongRequest, AmongResult, CancelFlag, EdgeKind, EdgeWay, GraphEdge, GraphError, GraphNode, GraphRequest, GraphResult, NodeId, VaultRequest};
#[cfg(any(test, feature = "test-hooks"))]
pub use tegg_index::PauseHook;

// ------------------------------------------------------------------------------------------------ slice G3
// Slice GP (docs/contracts/v1-graph.md §20.7, D-2913): no graph presets; the YAML line scanner pins and queries share.
mod yaml_lines;
// docs/contracts/v1-pinned.md §1: sidebar pins in `.tegg/pinned.yml` (`pinned.rs`).
pub mod pinned;
// docs/contracts/v1-queries.md §1: saved queries in `.tegg/queries/` and the evaluator (`queries_q.rs`).
pub mod queries_q;
/// Slice OC (docs/contracts/v1-cards.md §3.2): card data.
pub mod cards;
// Slice EX-1 (docs/contracts/v1-export.md §4): writing an exported note outside the vault.
pub use tegg_vault::export;
mod convert;
pub use convert::ConvertCheck;
/// ms4-jobs §16.4: the one-off review backfill's start and done mark.
mod review_backfill;
/// v1-views §25 (Q2-T, R202): the default task views, their migration and `Restore default views`.
pub mod taskviews;
mod yaml_text;

// ------------------------------------------------------------------------------------------------ slice SH
// docs/contracts/android-share.md §4, §7: the pending-share store and the save (`share.rs`).
pub mod share;
