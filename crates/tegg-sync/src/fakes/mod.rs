//! §9: the fakes (feature `fakes`; D-2706). Stubs: no behaviour. `MemRemote` stores nothing and answers every call with
//! `Other`; `StubTransport` refuses every request; `FakeClock` stays at the Unix epoch.

use std::collections::BTreeMap;
use std::path::Path;
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, FixedOffset};

use crate::clock::Clock;
use crate::remote::{Account, ChangePage, Cursor, Remote, RemoteEntry, RemoteError, RemoteId, RemoteOp, Revision};
use crate::rules::SkippedKind;
use crate::transport::{HttpRequest, HttpResponse, Method, Transport, TransportError};

fn stub() -> RemoteError {
    RemoteError::Other("tegg-sync: fake not implemented (stub)".into())
}

fn epoch() -> DateTime<FixedOffset> {
    DateTime::from_timestamp(0, 0).unwrap_or_default().fixed_offset()
}

// ------------------------------------------------------------------------------------------------ FakeClock (§9.4)

pub struct FakeClock {
    _start: String,
}

impl FakeClock {
    /// `FakeClock::new("2026-10-14T12:00:00+02:00")`.
    pub fn new(start: &str) -> FakeClock {
        FakeClock { _start: start.to_string() }
    }
    pub fn advance(&self, _d: Duration) {}
    pub fn sleeps(&self) -> Vec<Duration> {
        Vec::new()
    }
}

impl Clock for FakeClock {
    fn now(&self) -> DateTime<FixedOffset> {
        epoch()
    }
    /// Advances at once.
    fn sleep(&self, _d: Duration) {}
}

// ------------------------------------------------------------------------------------------------ MemRemote (§9.1)

pub struct MemRemote {
    _clock: Arc<FakeClock>,
}

impl MemRemote {
    pub fn new(clock: Arc<FakeClock>) -> Arc<MemRemote> {
        Arc::new(MemRemote { _clock: clock })
    }
    pub fn my_drive(&self) -> RemoteId {
        RemoteId(String::new())
    }
    // Drive changed by "another client".
    pub fn mkdir(&self, _parent: &RemoteId, _name: &str) -> RemoteId {
        RemoteId(String::new())
    }
    /// A new file, even if the name exists.
    pub fn put(&self, _parent: &RemoteId, _name: &str, _bytes: &[u8]) -> RemoteId {
        RemoteId(String::new())
    }
    /// Makes missing folders.
    pub fn put_path(&self, _folder: &RemoteId, _path: &str, _bytes: &[u8]) -> RemoteId {
        RemoteId(String::new())
    }
    /// A fixture folder, byte-exact.
    pub fn seed_from(&self, _folder: &RemoteId, _dir: &Path) {}
    /// Update in place, a new revision.
    pub fn edit(&self, _id: &RemoteId, _bytes: &[u8]) {}
    /// Modified, a same-checksum revision.
    pub fn touch_meta(&self, _id: &RemoteId) {}
    pub fn trash(&self, _id: &RemoteId) {}
    pub fn untrash(&self, _id: &RemoteId) {}
    pub fn remove(&self, _id: &RemoteId) {}
    pub fn mv(&self, _id: &RemoteId, _parent: &RemoteId, _name: &str) {}
    pub fn put_unsyncable(&self, _parent: &RemoteId, _name: &str, _kind: SkippedKind, _target: Option<&RemoteId>) -> RemoteId {
        RemoteId(String::new())
    }
    // Reading.
    /// Oldest non-trashed match.
    pub fn id_at(&self, _folder: &RemoteId, _path: &str) -> Option<RemoteId> {
        None
    }
    pub fn ids_at(&self, _folder: &RemoteId, _path: &str) -> Vec<RemoteId> {
        Vec::new()
    }
    pub fn entry(&self, id: &RemoteId) -> RemoteEntry {
        RemoteEntry {
            id: id.clone(),
            name: String::new(),
            parent: None,
            kind: crate::remote::EntryKind::File,
            size: None,
            checksum: None,
            created: String::new(),
            modified: String::new(),
            trashed: false,
        }
    }
    pub fn bytes(&self, _id: &RemoteId) -> Vec<u8> {
        Vec::new()
    }
    /// Oldest first.
    pub fn revision_bytes(&self, _id: &RemoteId) -> Vec<Vec<u8>> {
        Vec::new()
    }
    /// Non-trashed files by NFC path.
    pub fn tree(&self, _folder: &RemoteId) -> BTreeMap<String, Vec<Vec<u8>>> {
        BTreeMap::new()
    }
    pub fn trashed_bytes(&self) -> Vec<Vec<u8>> {
        Vec::new()
    }
    // The request log and faults.
    /// Op, id, name or path.
    pub fn log(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        Vec::new()
    }
    pub fn clear_log(&self) {}
    pub fn calls(&self) -> usize {
        0
    }
    /// The k-th call from now (1-based) fails.
    pub fn fail_call(&self, _k: usize, _e: RemoteError) {}
    /// Call k and every call after it fail.
    pub fn fail_from(&self, _k: usize, _e: RemoteError) {}
    pub fn fail_op(&self, _op: RemoteOp, _times: usize, _e: RemoteError) {}
    /// Red-test reading (RT): ends every fault set by `fail_call`, `fail_from` and `fail_op` (a cut run's next run).
    pub fn heal(&self) {}
    /// Runs before call k is served (FR-SYN-20 AC-10).
    pub fn on_call(&self, _k: usize, _f: Box<dyn FnOnce() + Send>) {}
    pub fn offline(&self, _on: bool) {}
    pub fn full(&self, _on: bool) {}
    pub fn revoked(&self, _on: bool) {}
}

impl Remote for MemRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        Err(stub())
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        Err(stub())
    }
    fn get(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn children(&self, _folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn folders(&self, _parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn find(&self, _folder: &RemoteId, _name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        Err(stub())
    }
    fn changes(&self, _cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        Err(stub())
    }
    fn download(&self, _id: &RemoteId, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
    fn create(&self, _parent: &RemoteId, _name: &str, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn update(&self, _id: &RemoteId, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn create_folder(&self, _parent: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn move_to(&self, _id: &RemoteId, _from: &RemoteId, _to: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn trash(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn revisions(&self, _id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        Err(stub())
    }
    fn download_revision(&self, _id: &RemoteId, _rev: &str, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
}

// ------------------------------------------------------------------------------------------------ StubTransport (§9.2)

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Reply {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

pub struct StubTransport {}

impl StubTransport {
    pub fn new() -> Arc<StubTransport> {
        Arc::new(StubTransport {})
    }
    /// Replies queue per route; the last repeats.
    pub fn on(&self, _method: Method, _url_prefix: &str, _reply: Reply) {}
    /// tests/fixtures/sync/drive/<name>.json.
    pub fn fixture(_name: &str) -> Reply {
        Reply { status: 0, headers: Vec::new(), body: Vec::new() }
    }
    pub fn requests(&self) -> Vec<HttpRequest> {
        Vec::new()
    }
}

impl Transport for StubTransport {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError> {
        Err(TransportError::Refused(req.url.clone()))
    }
}

// ------------------------------------------------------------------------------------------------ DirRemote (§9.3)

pub struct DirRemote {}

impl DirRemote {
    pub fn open(_dir: &Path) -> std::io::Result<DirRemote> {
        Err(std::io::Error::new(std::io::ErrorKind::Unsupported, "tegg-sync: DirRemote not implemented (stub)"))
    }
}

impl Remote for DirRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        Err(stub())
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        Err(stub())
    }
    fn get(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn children(&self, _folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn folders(&self, _parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn find(&self, _folder: &RemoteId, _name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        Err(stub())
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        Err(stub())
    }
    fn changes(&self, _cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        Err(stub())
    }
    fn download(&self, _id: &RemoteId, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
    fn create(&self, _parent: &RemoteId, _name: &str, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn update(&self, _id: &RemoteId, _bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn create_folder(&self, _parent: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn move_to(&self, _id: &RemoteId, _from: &RemoteId, _to: &RemoteId, _name: &str) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn trash(&self, _id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        Err(stub())
    }
    fn revisions(&self, _id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        Err(stub())
    }
    fn download_revision(&self, _id: &RemoteId, _rev: &str, _out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        Err(stub())
    }
}
