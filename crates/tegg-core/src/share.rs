//! Slice SH (FR-CAP-08; docs/contracts/android-share.md §4, §7): the pending-share store and the save.
//!
//! STUB for the red acceptance tests (contract §11, TS-I1): the public signatures compile and answer `Io`, `None` or an
//! empty list. Nothing is implemented.

use std::path::{Path, PathBuf};
use std::time::SystemTime;

use crate::{Core, CoreError, VaultError};

/// §4.2: why a shared file isn't taken (serde: "unsupported" | "tooLarge" | "unreadable").
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Refusal {
    Unsupported,
    TooLarge,
    Unreadable,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingFile {
    pub index: usize,
    pub name: String,
    pub media_type: Option<String>,
    pub size: u64,
    pub pages: Option<u32>,
    pub error: Option<Refusal>,
}

/// §4.2: the sheet's values (serde camelCase, `type_key` as "type").
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShareDraft {
    pub type_key: Option<String>,
    pub title: String,
    pub text: String,
    pub tags: Vec<String>,
    pub removed: Vec<usize>,
    pub note_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingShare {
    pub id: String,
    pub action: String,
    pub mime_type: Option<String>,
    pub text: Option<String>,
    pub subject: Option<String>,
    pub title: Option<String>,
    pub process_text: Option<String>,
    pub files: Vec<PendingFile>,
    pub draft: Option<ShareDraft>,
}

/// §4.2: the pending shares under `<files_dir>/share`.
pub struct ShareStore {
    _dir: PathBuf,
}

impl ShareStore {
    pub fn open(dir: &Path) -> ShareStore {
        ShareStore { _dir: dir.to_path_buf() }
    }
    /// Published entries, ascending.
    pub fn ids(&self) -> Vec<String> {
        Vec::new()
    }
    pub fn read(&self, _id: &str) -> Option<PendingShare> {
        None
    }
    /// Accepted files only.
    pub fn file(&self, _id: &str, _index: usize) -> Option<Vec<u8>> {
        None
    }
    pub fn set_draft(&self, _id: &str, _draft: &ShareDraft) -> std::io::Result<()> {
        Err(not_implemented())
    }
    /// The whole entry.
    pub fn remove(&self, _id: &str) -> std::io::Result<()> {
        Err(not_implemented())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SaveStep {
    File(usize),
    Object(usize),
    Note,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Moment {
    Before,
    After,
}

pub struct ShareSave<'a> {
    pub type_key: &'a str,
    pub title: &'a str,
    pub bytes: &'a [u8],
    pub files: &'a [usize],
    pub now: SystemTime,
    /// `yyyy-MM-dd`.
    pub zone_date: &'a str,
}

fn not_implemented() -> std::io::Error {
    std::io::Error::other("slice SH: not implemented")
}

impl Core {
    /// §7: the note's vault path (NFC).
    pub fn share_save(
        &self,
        _store: &ShareStore,
        _id: &str,
        _req: ShareSave,
        _hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>,
    ) -> Result<String, CoreError> {
        Err(CoreError::Vault(VaultError::Io(not_implemented())))
    }
    /// §7.4.
    pub fn share_discard(&self, _store: &ShareStore, _id: &str) -> Result<(), CoreError> {
        Err(CoreError::Vault(VaultError::Io(not_implemented())))
    }
}

/// §7.5: the first entry after reconciling; `core` is None with no vault open.
pub fn share_current(_store: &ShareStore, _core: Option<&Core>) -> Option<PendingShare> {
    None
}
