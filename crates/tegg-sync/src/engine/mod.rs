//! §5: the engine. One run at a time brings the vault folder and the remote folder together, file by file: the remote's
//! view (`scan`), the local scan (`scan`), the decision table (`plan`), the steps in their order (`exec`), conflict
//! copies, groups and the revisions check (`copies`), and the statuses, retries and progress (`status`).

mod closed;
mod copies;
mod exec;
mod plan;
mod scan;
mod status;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};

use serde_json::{json, Value};
use tegg_vault::{create_local_dir, read_local_file, AppDirs, LocalFs, Vault, VaultError};

pub use closed::closed_vault_pending;

use crate::clock::Clock;
use crate::overlay::SyncedFs;
use crate::remote::{Remote, RemoteId};
use crate::rules::{classify, PathClass, SkippedKind};
use crate::state::{Class, Pairing, Record, Snapshot, StateStore, SyncSettings, STATE_SCHEMA};


pub struct EngineOptions {
    pub remote: Arc<dyn Remote>,
    /// files/sync/<vault key>/ (§6).
    pub state_dir: PathBuf,
    pub clock: Arc<dyn Clock>,
    /// The copy names' local time (§5.6).
    pub tz: chrono_tz::Tz,
    /// Tests only (§9.4).
    pub hooks: Option<Arc<dyn Hooks>>,
    /// Paths written, for the core (set by DriveSync).
    pub report: Option<Arc<dyn Fn(Vec<String>) + Send + Sync>>,
    /// §5.13.
    pub progress: Option<Arc<dyn Fn(Progress) + Send + Sync>>,
    /// §24.2 (D-2813): transfers in flight within the download and upload stages (0 is read as 1); the shell passes 4.
    /// Tests that cut a run at its k-th call pass 1, so the calls keep one order.
    pub transfers: usize,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RunMode {
    Full,
    UploadOnly,
    FirstRun,
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Transfers {
    pub downloads: usize,
    pub creates: usize,
    pub updates: usize,
    pub trashes: usize,
    pub remote_moves: usize,
    pub local_moves: usize,
    pub local_deletes: usize,
    pub copies: usize,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum SyncStatus {
    UpToDate,
    Syncing { remaining: usize },
    Offline,
    Retrying,
    Paused,
    NeedsSignIn,
    FolderGone,
    DriveFull,
    SignedOut,
    NotPaired,
    /// §23.1 (D-2792): a run held more trashes than the brake allows; `held.json` lists them.
    DeletionsHeld { count: usize },
}

/// §23.1 (D-2792): the owner's choice for held deletions.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HeldChoice {
    Trash,
    Download,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RunOutcome {
    Settled,
    Stopped(SyncStatus),
    Crashed,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RunReport {
    pub outcome: RunOutcome,
    pub transfers: Transfers,
    pub written: Vec<String>,
    pub new_conflicts: Vec<SyncConflict>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Progress {
    pub status: SyncStatus,
    pub remaining: usize,
    pub path: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ConflictKind {
    Both,
    DeletedElsewhere,
    DeletedHere,
    Settings,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SyncConflict {
    pub kind: ConflictKind,
    pub path: String,
    pub copy: Option<String>,
    pub found_at: String,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Keep {
    /// D7, D9: `Keep`.
    Row,
    /// Settings: keep the file in place.
    File,
    /// Settings: keep the copy.
    Copy,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SkippedItem {
    pub name: String,
    pub path: String,
    pub kind: SkippedKind,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteOnly {
    pub path: String,
    pub size: u64,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum FetchError {
    NotRemoteOnly,
    /// Over 100,000,000 bytes without a tap.
    TooLarge,
    Offline,
    /// §23.3 (D-2796): the engine was retired.
    NotPaired,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum HookPoint<'a> {
    Planned,
    AfterTempWritten(&'a str),
    BeforeCommit(&'a str),
    AfterRename(&'a str),
    AfterUploadRead(&'a str),
    BeforeUpdate(&'a str),
    AfterRemoteCreate(&'a str),
    BeforeRecordSaved(&'a str),
    BeforeLocalDelete(&'a str),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Crash;

pub trait Hooks: Send + Sync {
    fn at(&self, p: HookPoint<'_>) -> Result<(), Crash>;
}

/// §5.10: the largest file a fetch or `allAttachments` downloads without a tap.
pub(crate) const FETCH_MAX: u64 = 100_000_000;

type Sink = Box<dyn Fn(Vec<String>) + Send + Sync>;

/// What the engine keeps between runs, besides the records.
pub(crate) struct Shared {
    pub pairing: Option<Pairing>,
    pub settings: SyncSettings,
    pub snap: Snapshot,
    pub conflicts: Vec<SyncConflict>,
    /// Keyed by the remote id, so a change list can update it (§5.2).
    pub skipped: BTreeMap<RemoteId, SkippedItem>,
    pub status: SyncStatus,
    /// `DriveFull` until an upload succeeds (§5.11).
    pub full: bool,
    /// §23.1: the held trashes' paths (`held.json`), NFC, sorted; empty when nothing is held.
    pub held: Vec<String>,
    /// Contract §25.3 (D-2820): the notes that iCloud stubs on Drive stand for (`stubs.json`), sorted.
    pub stubs: Vec<String>,
    /// The stubs' Drive files (`stub-files.json`). Never recorded (RA20), so a change list can't rebuild them; `None`
    /// until a walk has found them, and the next run walks Drive.
    pub stub_files: Option<BTreeMap<RemoteId, scan::DFile>>,
}

pub struct Engine {
    pub(crate) opts: EngineOptions,
    pub(crate) store: StateStore,
    pub(crate) shared: Mutex<Shared>,
    /// One run, fetch or keep at a time (§5.1).
    run_lock: Mutex<()>,
    /// §23.3: set by `retire` under the run lock; every later call answers `NotPaired`.
    retired: AtomicBool,
    /// The overlay's Drive-only files: path → size (§5.10).
    pub(crate) remote_only: Arc<Mutex<BTreeMap<String, u64>>>,
    sinks: Mutex<Vec<Sink>>,
}

pub(crate) fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

fn kind_name(k: ConflictKind) -> &'static str {
    match k {
        ConflictKind::Both => "both",
        ConflictKind::DeletedElsewhere => "deletedElsewhere",
        ConflictKind::DeletedHere => "deletedHere",
        ConflictKind::Settings => "settings",
    }
}

fn kind_of(s: &str) -> Option<ConflictKind> {
    Some(match s {
        "both" => ConflictKind::Both,
        "deletedElsewhere" => ConflictKind::DeletedElsewhere,
        "deletedHere" => ConflictKind::DeletedHere,
        "settings" => ConflictKind::Settings,
        _ => return None,
    })
}

fn skipped_name(k: SkippedKind) -> &'static str {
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

fn skipped_of(s: &str) -> Option<SkippedKind> {
    Some(match s {
        "doc" => SkippedKind::Doc,
        "sheet" => SkippedKind::Sheet,
        "slides" => SkippedKind::Slides,
        "form" => SkippedKind::Form,
        "drawing" => SkippedKind::Drawing,
        "shortcut" => SkippedKind::Shortcut,
        "googleOther" => SkippedKind::GoogleOther,
        "name" => SkippedKind::Name,
        _ => return None,
    })
}

pub(crate) fn status_name(s: &SyncStatus) -> &'static str {
    match s {
        SyncStatus::UpToDate | SyncStatus::Syncing { .. } => "upToDate",
        SyncStatus::Offline => "offline",
        SyncStatus::Retrying => "retrying",
        SyncStatus::Paused => "paused",
        SyncStatus::NeedsSignIn => "needsSignIn",
        SyncStatus::FolderGone => "folderGone",
        SyncStatus::DriveFull => "driveFull",
        SyncStatus::SignedOut => "signedOut",
        SyncStatus::NotPaired => "notPaired",
        SyncStatus::DeletionsHeld { .. } => "deletionsHeld",
    }
}

fn status_of(s: &str) -> SyncStatus {
    match s {
        "offline" => SyncStatus::Offline,
        "retrying" => SyncStatus::Retrying,
        "paused" => SyncStatus::Paused,
        "needsSignIn" => SyncStatus::NeedsSignIn,
        "folderGone" => SyncStatus::FolderGone,
        "driveFull" => SyncStatus::DriveFull,
        "signedOut" => SyncStatus::SignedOut,
        _ => SyncStatus::UpToDate,
    }
}

/// The `FileVersion` a record stands for (size and BLAKE3; `same_content` ignores the mtime).
pub(crate) fn record_version(r: &Record) -> Option<tegg_vault::FileVersion> {
    let h = r.hash.as_deref()?;
    let mut hash = [0u8; 32];
    if h.len() != 64 {
        return None;
    }
    for (i, b) in hash.iter_mut().enumerate() {
        *b = u8::from_str_radix(&h[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(tegg_vault::FileVersion { mtime_ns: r.mtime.unwrap_or(0) as i128, size: r.size, hash })
}

pub(crate) fn class_of(path: &str) -> Class {
    match classify(path) {
        PathClass::Full | PathClass::Ignored => Class::Full,
        PathClass::OnDemand => Class::OnDemand,
        PathClass::NeverDownloaded => Class::Never,
    }
}

impl Engine {
    /// Loads §6; a bad state is "lost" (§6.3).
    pub fn open(opts: EngineOptions) -> Result<Engine, std::io::Error> {
        let store = StateStore::new(&opts.state_dir);
        let pairing = store.pairing();
        let snap = match store.load() {
            Some(s) => s,
            // A first run that didn't finish keeps its finished downloads (§5.8); any other lost state starts over.
            None if pairing.as_ref().is_some_and(|p| !p.first_run_done) => store.journal_only(),
            None => {
                store.discard_journal();
                Snapshot { schema: STATE_SCHEMA, ..Snapshot::default() }
            }
        };
        let settings = store.settings();
        let conflicts = store
            .read_json("conflicts.json")
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|c| {
                Some(SyncConflict {
                    kind: kind_of(c["kind"].as_str()?)?,
                    path: c["path"].as_str()?.to_string(),
                    copy: c["copy"].as_str().map(String::from),
                    found_at: c["foundAt"].as_str().unwrap_or("").to_string(),
                })
            })
            .collect();
        let skipped = store
            .read_json("skipped.json")
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|c| {
                Some((
                    RemoteId(c["id"].as_str()?.to_string()),
                    SkippedItem { name: c["name"].as_str()?.to_string(), path: c["path"].as_str().unwrap_or("").to_string(), kind: skipped_of(c["kind"].as_str()?)? },
                ))
            })
            .collect();
        let held = read_held(&store);
        let stubs: Vec<String> = store
            .read_json("stubs.json")
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default()
            .iter()
            .filter_map(|v| v.as_str().map(String::from))
            .collect();
        let stub_files = store.read_json("stub-files.json").and_then(|v| v.as_array().cloned()).map(|rows| {
            rows.iter()
                .filter_map(|c| {
                    let id = RemoteId(c["id"].as_str()?.to_string());
                    let parent = RemoteId(c["parent"].as_str()?.to_string());
                    let name = c["name"].as_str()?.to_string();
                    Some((id.clone(), scan::DFile { id, parent, name, checksum: None, size: c["size"].as_u64().unwrap_or(0), modified: String::new(), created: String::new() }))
                })
                .collect::<BTreeMap<_, _>>()
        });
        let st = store.read_json("status.json");
        let full = st.as_ref().and_then(|v| v["full"].as_bool()).unwrap_or(false);
        let status = match (&pairing, &st) {
            (None, _) => SyncStatus::NotPaired,
            (Some(_), _) if !held.is_empty() => SyncStatus::DeletionsHeld { count: held.len() },
            (Some(_), Some(v)) => status_of(v["status"].as_str().unwrap_or("")),
            (Some(_), None) => SyncStatus::UpToDate,
        };
        let engine = Engine {
            opts,
            store,
            shared: Mutex::new(Shared { pairing, settings, snap, conflicts, skipped, status, full, held, stubs, stub_files }),
            run_lock: Mutex::new(()),
            retired: AtomicBool::new(false),
            remote_only: Arc::new(Mutex::new(BTreeMap::new())),
            sinks: Mutex::new(Vec::new()),
        };
        engine.refresh_overlay();
        Ok(engine)
    }

    /// The `SyncedFs` over the vault's `LocalFs` that this engine keeps up to date (§5.10; D-2761).
    pub fn overlay(&self, inner: LocalFs) -> SyncedFs {
        SyncedFs::new(inner, self.remote_only.clone())
    }

    /// Writes pairing.json (§6.1), and settings.json and conflicts.json when they don't exist yet.
    pub fn pair(&self, p: Pairing) -> std::io::Result<()> {
        self.store.save_pairing(&p)?;
        if !self.store.exists("settings.json") {
            self.store.save_settings(&SyncSettings::default())?;
        }
        if !self.store.exists("conflicts.json") {
            self.store.write_json("conflicts.json", &json!([]))?;
        }
        let mut s = lock(&self.shared);
        s.pairing = Some(p);
        if s.status == SyncStatus::NotPaired {
            s.status = SyncStatus::UpToDate;
        }
        Ok(())
    }

    /// FR-VLT-01 AC-30, AC-31 (§5.8).
    pub fn first_run(&self, root: &Path, dirs: &AppDirs) -> RunReport {
        let _g = lock(&self.run_lock);
        if self.is_retired() {
            return status::report_of(RunOutcome::Stopped(SyncStatus::NotPaired));
        }
        self.first_run_locked(root, dirs)
    }

    /// One at a time; a second call waits.
    pub fn run(&self, vault: &Vault, mode: RunMode) -> RunReport {
        let _g = lock(&self.run_lock);
        if self.is_retired() {
            return status::report_of(RunOutcome::Stopped(SyncStatus::NotPaired));
        }
        exec::run(self, vault, mode, None, None)
    }

    /// §5.10.
    pub fn fetch(&self, vault: &Vault, path: &str, tap: bool) -> Result<(), FetchError> {
        let _g = lock(&self.run_lock);
        if self.is_retired() {
            return Err(FetchError::NotPaired);
        }
        exec::fetch(self, vault, path, tap)
    }

    /// Stat only, hashes only what moved (RA23). §23.3 (D-2796): `Err` when the phone's files can't be listed or
    /// stat'ed, so `Remove from this phone` never reads an unknown count as zero.
    pub fn pending(&self, vault: &Vault) -> std::io::Result<usize> {
        let records = lock(&self.shared).snap.records.clone();
        scan::pending(vault, &records)
    }

    /// §23.3 (D-2796): waits for a run, fetch or keep in progress (the run lock), then retires the engine: every later
    /// call answers `NotPaired` at once and touches neither side. `sync_remove_vault` calls it before deleting.
    pub fn retire(&self) {
        let _g = lock(&self.run_lock);
        self.retired.store(true, Ordering::SeqCst);
    }

    fn is_retired(&self) -> bool {
        self.retired.load(Ordering::SeqCst)
    }

    /// §28 (D-3609): paired, and the first run has finished.
    pub(crate) fn first_run_done(&self) -> bool {
        lock(&self.shared).pairing.as_ref().is_some_and(|p| p.first_run_done)
    }

    /// §23.1 (D-2792): the held trashes' paths, NFC, sorted (`held.json`).
    pub fn held(&self) -> Vec<String> {
        lock(&self.shared).held.clone()
    }

    /// §23.1 (D-2792): `Trash` sends exactly the held trashes that are still planned (a path changed on either side
    /// since is planned afresh); `Download` downloads each held path's Drive version back into its path and trashes
    /// none of them. Either clears `held.json`; the rest of the run is a normal run (new trashes meet the brake again).
    pub fn resolve_held(&self, vault: &Vault, choice: HeldChoice) -> RunReport {
        let _g = lock(&self.run_lock);
        if self.is_retired() {
            return status::report_of(RunOutcome::Stopped(SyncStatus::NotPaired));
        }
        exec::run(self, vault, RunMode::Full, None, Some(choice))
    }

    /// Writes `held.json` (or removes it when `paths` is empty) and keeps the list (§23.1).
    pub(crate) fn save_held(&self, paths: Vec<String>) -> std::io::Result<()> {
        if paths.is_empty() {
            tegg_vault::remove_local_path(&self.store.dir().join(HELD))?;
        } else {
            self.store.write_json(HELD, &json!({ "paths": paths }))?;
        }
        lock(&self.shared).held = paths;
        Ok(())
    }

    pub fn status(&self) -> SyncStatus {
        lock(&self.shared).status.clone()
    }

    pub fn conflicts(&self) -> Vec<SyncConflict> {
        lock(&self.shared).conflicts.clone()
    }

    /// §5.7.
    pub fn keep(&self, vault: &Vault, path: &str, keep: Keep) -> Result<(), VaultError> {
        let _g = lock(&self.run_lock);
        copies::keep(self, vault, path, keep)
    }

    pub fn skipped(&self) -> Vec<SkippedItem> {
        lock(&self.shared).skipped.values().cloned().collect()
    }

    /// Contract §25.3 (D-2820): the notes that iCloud stubs on Drive stand for, as of the last run that listed Drive.
    pub fn icloud_stubs(&self) -> Vec<String> {
        lock(&self.shared).stubs.clone()
    }

    /// { path, size }.
    pub fn remote_only(&self) -> Vec<RemoteOnly> {
        lock(&self.remote_only).iter().map(|(p, s)| RemoteOnly { path: p.clone(), size: *s }).collect()
    }

    /// RA23's `{count} files`: the files in step with the remote.
    pub fn files_in_step(&self) -> usize {
        lock(&self.shared).snap.records.len()
    }

    /// RFC 3339 with offset.
    pub fn last_synced(&self) -> Option<String> {
        lock(&self.shared).snap.last_synced.clone()
    }

    pub fn settings(&self) -> SyncSettings {
        lock(&self.shared).settings.clone()
    }

    pub fn set_settings(&self, s: SyncSettings) -> std::io::Result<()> {
        self.store.save_settings(&s)?;
        lock(&self.shared).settings = s;
        Ok(())
    }

    /// `DriveSync::start`: a sink the engine calls with every vault path it writes (§5.1).
    pub(crate) fn add_sink(&self, sink: Sink) {
        lock(&self.sinks).push(sink);
    }

    /// The paths a step wrote, renamed or deleted: to `EngineOptions::report` and every sink (AR-04 AC-3).
    pub(crate) fn report(&self, paths: Vec<String>) {
        if paths.is_empty() {
            return;
        }
        if let Some(r) = &self.opts.report {
            r(paths.clone());
        }
        for s in lock(&self.sinks).iter() {
            s(paths.clone());
        }
    }

    /// The overlay's set from the records: every file the phone doesn't hold (§5.10).
    pub(crate) fn refresh_overlay(&self) {
        let set: BTreeMap<String, u64> =
            lock(&self.shared).snap.records.iter().filter(|(_, r)| r.hash.is_none() && r.class != Class::Full).map(|(p, r)| (p.clone(), r.size)).collect();
        *lock(&self.remote_only) = set;
    }

    pub(crate) fn save_conflicts(&self) {
        let rows: Vec<Value> = lock(&self.shared)
            .conflicts
            .iter()
            .map(|c| json!({"kind": kind_name(c.kind), "path": c.path, "copy": c.copy, "foundAt": c.found_at}))
            .collect();
        let _ = self.store.write_json("conflicts.json", &Value::Array(rows));
    }

    /// Contract §25.3: `stubs.json`, a JSON array of the notes' paths.
    pub(crate) fn save_stubs(&self) {
        let (rows, files): (Vec<Value>, Vec<Value>) = {
            let s = lock(&self.shared);
            (
                s.stubs.iter().map(|p| Value::String(p.clone())).collect(),
                s.stub_files.iter().flatten().map(|(id, f)| json!({"id": id.0, "parent": f.parent.0, "name": f.name, "size": f.size})).collect(),
            )
        };
        let _ = self.store.write_json("stubs.json", &Value::Array(rows));
        let _ = self.store.write_json("stub-files.json", &Value::Array(files));
    }

    pub(crate) fn save_skipped(&self) {
        let rows: Vec<Value> = lock(&self.shared)
            .skipped
            .iter()
            .map(|(id, s)| json!({"id": id.0, "name": s.name, "path": s.path, "kind": skipped_name(s.kind)}))
            .collect();
        let _ = self.store.write_json("skipped.json", &Value::Array(rows));
    }

    pub(crate) fn save_status(&self) {
        let (status, full) = {
            let s = lock(&self.shared);
            (s.status.clone(), s.full)
        };
        let _ = self.store.write_json("status.json", &json!({"status": status_name(&status), "full": full}));
    }

    fn first_run_locked(&self, root: &Path, dirs: &AppDirs) -> RunReport {
        let Some(pairing) = lock(&self.shared).pairing.clone() else {
            return status::report_of(RunOutcome::Stopped(SyncStatus::NotPaired));
        };
        let _ = pairing;
        if !root.is_dir() && create_local_dir(root).is_err() {
            return status::report_of(RunOutcome::Stopped(SyncStatus::Retrying));
        }
        // `.tegg/vault.yml` first, on the bare folder, so the vault can be opened (§5.8).
        let mut pre = None;
        if read_local_file(&root.join(".tegg/vault.yml")).is_none() {
            match exec::first_vault_yml(self, root) {
                Ok(view) => pre = Some(view),
                Err(out) => return out,
            }
        }
        let fs = self.overlay(LocalFs::new(root));
        let vault = match Vault::open_on(root, Box::new(fs), dirs) {
            Ok(v) => v,
            Err(_) => return status::report_of(RunOutcome::Stopped(SyncStatus::FolderGone)),
        };
        exec::run(self, &vault, RunMode::FirstRun, pre, None)
    }
}

/// §23.1: the held trashes' file in `files/sync/<key>/`.
const HELD: &str = "held.json";

fn read_held(store: &StateStore) -> Vec<String> {
    let mut v: Vec<String> = store
        .read_json(HELD)
        .and_then(|v| v["paths"].as_array().cloned())
        .unwrap_or_default()
        .iter()
        .filter_map(|p| p.as_str().map(tegg_format::nfc))
        .collect();
    v.sort();
    v.dedup();
    v
}
