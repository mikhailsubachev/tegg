//! §6: the sync state under `files/sync/<vault key>/` (FR-STO-07 AC-18). Stubs: types only.

use std::path::{Path, PathBuf};

use crate::remote::RemoteId;

pub const STATE_SCHEMA: u32 = 1;

/// `pairing.json` (§6.1). Field names are the JSON keys in snake case (red-test reading).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pairing {
    pub root: PathBuf,
    pub name: String,
    pub account_id: String,
    pub email: String,
    pub folder_id: RemoteId,
    /// `My Drive/…`.
    pub folder_path: String,
    pub ancestors: Vec<RemoteId>,
    pub paired_at: String,
    pub first_run_done: bool,
}

/// `settings.json`: RA23's switches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SyncSettings {
    pub auto: bool,
    pub all_attachments: bool,
}

/// The files of §6.1. Stub: holds the folder only.
pub struct StateStore {
    dir: PathBuf,
}

impl StateStore {
    pub fn new(dir: &Path) -> StateStore {
        StateStore { dir: dir.to_path_buf() }
    }
    pub fn dir(&self) -> &Path {
        &self.dir
    }
}
