//! §5: the run. Stubs: no behaviour; a run reports `NotPaired` and does nothing.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_vault::{AppDirs, LocalFs, Vault, VaultError};

use crate::clock::Clock;
use crate::overlay::SyncedFs;
use crate::remote::Remote;
use crate::rules::SkippedKind;
use crate::state::{Pairing, SyncSettings};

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

pub struct Engine {
    _opts: EngineOptions,
}

fn nothing() -> RunReport {
    RunReport { outcome: RunOutcome::Stopped(SyncStatus::NotPaired), transfers: Transfers::default(), written: Vec::new(), new_conflicts: Vec::new() }
}

fn not_implemented() -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::Unsupported, "tegg-sync: not implemented (stub)")
}

impl Engine {
    /// Loads §6; a bad state is "lost" (§6.3).
    pub fn open(opts: EngineOptions) -> Result<Engine, std::io::Error> {
        Ok(Engine { _opts: opts })
    }
    /// Writes pairing.json (§6.1).
    pub fn pair(&self, _p: Pairing) -> std::io::Result<()> {
        Err(not_implemented())
    }
    /// FR-VLT-01 AC-30, AC-31 (§5.8).
    pub fn first_run(&self, _root: &Path, _dirs: &AppDirs) -> RunReport {
        nothing()
    }
    /// One at a time; a second call waits.
    pub fn run(&self, _vault: &Vault, _mode: RunMode) -> RunReport {
        nothing()
    }
    /// §5.10.
    pub fn fetch(&self, _vault: &Vault, _path: &str, _tap: bool) -> Result<(), FetchError> {
        Err(FetchError::Offline)
    }
    /// Stat only, hashes only what moved (RA23).
    pub fn pending(&self, _vault: &Vault) -> usize {
        0
    }
    pub fn status(&self) -> SyncStatus {
        SyncStatus::NotPaired
    }
    pub fn conflicts(&self) -> Vec<SyncConflict> {
        Vec::new()
    }
    /// §5.7.
    pub fn keep(&self, _vault: &Vault, _path: &str, _keep: Keep) -> Result<(), VaultError> {
        Err(VaultError::NotImplemented)
    }
    pub fn skipped(&self) -> Vec<SkippedItem> {
        Vec::new()
    }
    /// { path, size }.
    pub fn remote_only(&self) -> Vec<RemoteOnly> {
        Vec::new()
    }
    /// RA23's `{count} files`.
    pub fn files_in_step(&self) -> usize {
        0
    }
    /// RFC 3339 with offset.
    pub fn last_synced(&self) -> Option<String> {
        None
    }
    pub fn settings(&self) -> SyncSettings {
        SyncSettings { auto: false, all_attachments: false }
    }
    pub fn set_settings(&self, _s: SyncSettings) -> std::io::Result<()> {
        Err(not_implemented())
    }
    /// Red-test reading (RT): the `SyncedFs` over the vault's `LocalFs` that this engine keeps up to date (§5.10); the
    /// shell passes it to `Vault::open_on` / `Core::open_on`. Stub: a plain pass-through.
    pub fn overlay(&self, inner: LocalFs) -> SyncedFs {
        SyncedFs::wrap(inner)
    }
}
