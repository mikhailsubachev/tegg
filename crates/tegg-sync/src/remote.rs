//! §3: the `Remote` trait, the engine's only view of Drive (D-2707).

use serde::{Deserialize, Serialize};

use crate::rules::SkippedKind;

#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
pub struct RemoteId(pub String);

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Cursor(pub String);

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum EntryKind {
    Folder,
    File,
    /// A Doc, a Sheet, a shortcut, … (RA20).
    Unsyncable(SkippedKind),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RemoteEntry {
    pub id: RemoteId,
    /// As the remote spells it: NFD, `/`, any length (FR-FMT-12 AC-20).
    pub name: String,
    /// The first parent; None when it has none the caller can see.
    pub parent: Option<RemoteId>,
    pub kind: EntryKind,
    /// None for folders and Unsyncable items.
    pub size: Option<u64>,
    /// Lowercase hex MD5 of the content; None for folders and Unsyncable items.
    pub checksum: Option<String>,
    /// RFC 3339, UTC.
    pub created: String,
    /// RFC 3339, UTC.
    pub modified: String,
    pub trashed: bool,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Change {
    pub id: RemoteId,
    /// None: removed or no longer visible.
    pub entry: Option<RemoteEntry>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ChangePage {
    pub changes: Vec<Change>,
    pub next: Option<Cursor>,
    pub new_start: Option<Cursor>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Revision {
    pub id: String,
    pub checksum: Option<String>,
    pub size: Option<u64>,
    pub modified: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Account {
    pub email: String,
    pub account_id: String,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RemoteError {
    /// No connection, DNS failure, connect or read timeout (D-2722).
    Offline,
    /// 429, 403 rate limits, 5xx: the engine retries (§5.11).
    Busy,
    /// 403 storageQuotaExceeded on an upload.
    Full,
    /// 404.
    NotFound,
    /// invalid_grant, or 401 after one refresh (D-2723).
    NeedsSignIn,
    /// The change token isn't accepted (FR-SYN-20 AC-8).
    CursorInvalid,
    /// Any other 403.
    Denied(String),
    Other(String),
}

/// Every call is blocking and may be called from any thread. There is no permanent delete (FR-SYN-20 AC-3, D-2716).
pub trait Remote: Send + Sync {
    fn account(&self) -> Result<Account, RemoteError>;
    /// My Drive.
    fn root(&self) -> Result<RemoteId, RemoteError>;
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError>;
    /// Not trashed, every page.
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError>;
    /// Child folders only (setup).
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError>;
    /// §26.1 (D-2821, FR-VLT-01 AC-33): Drive's Computers: owned folders with no parent, never My Drive.
    fn computers(&self) -> Result<Vec<RemoteEntry>, RemoteError> {
        Ok(Vec::new())
    }
    /// Exact name, not trashed.
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError>;
    fn start_cursor(&self) -> Result<Cursor, RemoteError>;
    /// One page.
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError>;
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError>;
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError>;
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError>;
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError>;
    fn move_to(&self, id: &RemoteId, from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError>;
    /// trashed = true, never a delete.
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError>;
    /// Oldest first.
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError>;
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError>;
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum RemoteOp {
    Account,
    Root,
    Get,
    Children,
    Folders,
    Computers,
    Find,
    StartCursor,
    Changes,
    Download,
    Create,
    Update,
    CreateFolder,
    Move,
    Trash,
    Revisions,
    DownloadRevision,
}

impl RemoteOp {
    /// Download, Create, Update, Trash, Move, CreateFolder, DownloadRevision.
    pub fn is_transfer(self) -> bool {
        matches!(self, RemoteOp::Download | RemoteOp::Create | RemoteOp::Update | RemoteOp::Trash | RemoteOp::Move | RemoteOp::CreateFolder | RemoteOp::DownloadRevision)
    }
}
