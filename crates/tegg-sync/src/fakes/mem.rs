//! §9.1: Drive's semantics in memory: ids, one parent, names that repeat, NFD names, MD5 checksums and sizes,
//! `created`/`modified` from the clock, a revision per update, `trashed`, a change list whose cursor is a sequence
//! number (pages of 100 changes), the account `test@example.invalid`, a request log and faults.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};

use tegg_format::nfc;

use super::{md5_hex, utc, FakeClock};
use crate::clock::Clock;
use crate::remote::{Account, Change, ChangePage, Cursor, EntryKind, Remote, RemoteEntry, RemoteError, RemoteId, RemoteOp, Revision};
use crate::rules::SkippedKind;

const PAGE: usize = 100;

struct Node {
    name: String,
    parent: Option<String>,
    kind: EntryKind,
    bytes: Vec<u8>,
    created: String,
    modified: String,
    trashed: bool,
    /// Every content this file had, oldest first (the current one last): (modified, bytes).
    revisions: Vec<(String, Vec<u8>)>,
}

type Hook = Box<dyn FnOnce() + Send>;

#[derive(Default)]
struct Faults {
    calls: usize,
    fail_call: Vec<(usize, RemoteError)>,
    fail_from: Option<(usize, RemoteError)>,
    fail_op: Vec<(RemoteOp, usize, RemoteError)>,
    on_call: Vec<(usize, Hook)>,
    offline: bool,
    full: bool,
    revoked: bool,
    /// Ids whose next download serves other bytes of the same length (contract §23.4, D-2796).
    corrupt: Vec<String>,
}

struct Inner {
    nodes: BTreeMap<String, Node>,
    next: u64,
    root: String,
    changes: Vec<String>,
    log: Vec<(RemoteOp, Option<RemoteId>, Option<String>)>,
}

/// §24.2 (FR-SYN-20 AC-18): the transfers being served, and those held until `release_one`.
#[derive(Default)]
struct Hold {
    on: bool,
    /// Held transfers let go by `release_one` and not yet answering.
    tokens: usize,
    waiting: usize,
    in_flight: usize,
    max: usize,
}

pub struct MemRemote {
    clock: Arc<FakeClock>,
    inner: Mutex<Inner>,
    faults: Mutex<Faults>,
    hold: Mutex<Hold>,
    released: Condvar,
}

/// One download, create or update in flight, from its start to its answer.
struct InFlight<'m>(&'m MemRemote);

impl Drop for InFlight<'_> {
    fn drop(&mut self) {
        lock(&self.0.hold).in_flight -= 1;
    }
}

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

impl Inner {
    fn new_id(&mut self) -> String {
        self.next += 1;
        format!("mem-{:06}", self.next)
    }
    fn entry(&self, id: &str) -> Option<RemoteEntry> {
        let n = self.nodes.get(id)?;
        let file = n.kind == EntryKind::File;
        Some(RemoteEntry {
            id: RemoteId(id.to_string()),
            name: n.name.clone(),
            parent: n.parent.clone().map(RemoteId),
            kind: n.kind.clone(),
            size: file.then_some(n.bytes.len() as u64),
            checksum: file.then(|| md5_hex(&n.bytes)),
            created: n.created.clone(),
            modified: n.modified.clone(),
            trashed: n.trashed,
        })
    }
    fn kids(&self, folder: &str) -> Vec<String> {
        let mut v: Vec<&String> = self.nodes.iter().filter(|(_, n)| n.parent.as_deref() == Some(folder)).map(|(id, _)| id).collect();
        v.sort_by(|a, b| (&self.nodes[*a].created, *a).cmp(&(&self.nodes[*b].created, *b)));
        v.into_iter().cloned().collect()
    }
    fn is_folder(&self, id: &str) -> bool {
        self.nodes.get(id).is_some_and(|n| n.kind == EntryKind::Folder)
    }
    /// Live ids at `path` below `folder` (NFC-compared names), oldest first.
    fn ids_at(&self, folder: &str, path: &str) -> Vec<String> {
        let parts: Vec<String> = path.split('/').filter(|s| !s.is_empty()).map(nfc).collect();
        let mut at = vec![folder.to_string()];
        for (i, part) in parts.iter().enumerate() {
            let mut next = Vec::new();
            for f in &at {
                for k in self.kids(f) {
                    let n = &self.nodes[&k];
                    if !n.trashed && nfc(&n.name) == *part && (i + 1 == parts.len() || n.kind == EntryKind::Folder) {
                        next.push(k);
                    }
                }
            }
            at = next;
        }
        at.sort_by(|a, b| (&self.nodes[a].created, a).cmp(&(&self.nodes[b].created, b)));
        at
    }
}

impl MemRemote {
    pub fn new(clock: Arc<FakeClock>) -> Arc<MemRemote> {
        let now = utc(&clock.now());
        let mut nodes = BTreeMap::new();
        nodes.insert(
            "mem-root".to_string(),
            Node { name: "My Drive".into(), parent: None, kind: EntryKind::Folder, bytes: Vec::new(), created: now.clone(), modified: now, trashed: false, revisions: Vec::new() },
        );
        Arc::new(MemRemote {
            clock,
            inner: Mutex::new(Inner { nodes, next: 0, root: "mem-root".into(), changes: Vec::new(), log: Vec::new() }),
            faults: Mutex::new(Faults::default()),
            hold: Mutex::new(Hold::default()),
            released: Condvar::new(),
        })
    }

    /// §26.1: a computer under Drive's Computers: a folder with no parent, outside My Drive.
    pub fn computer(&self, name: &str) -> RemoteId {
        let now = self.now();
        let mut g = lock(&self.inner);
        let id = g.new_id();
        g.nodes.insert(id.clone(), Node { name: name.to_string(), parent: None, kind: EntryKind::Folder, bytes: Vec::new(), created: now.clone(), modified: now, trashed: false, revisions: Vec::new() });
        g.changes.push(id.clone());
        RemoteId(id)
    }

    pub fn my_drive(&self) -> RemoteId {
        RemoteId(lock(&self.inner).root.clone())
    }

    fn now(&self) -> String {
        utc(&self.clock.now())
    }

    fn add(&self, parent: &RemoteId, name: &str, kind: EntryKind, bytes: &[u8]) -> RemoteId {
        let now = self.now();
        let mut g = lock(&self.inner);
        let id = g.new_id();
        let revisions = if kind == EntryKind::File { vec![(now.clone(), bytes.to_vec())] } else { Vec::new() };
        g.nodes.insert(id.clone(), Node { name: name.to_string(), parent: Some(parent.0.clone()), kind, bytes: bytes.to_vec(), created: now.clone(), modified: now, trashed: false, revisions });
        g.changes.push(id.clone());
        RemoteId(id)
    }

    fn change(&self, id: &RemoteId, f: impl FnOnce(&mut Node, &str)) {
        let now = self.now();
        let mut g = lock(&self.inner);
        if let Some(n) = g.nodes.get_mut(&id.0) {
            f(n, &now);
            g.changes.push(id.0.clone());
        }
    }

    // ---------------------------------------------------------------- Drive changed by "another client"

    pub fn mkdir(&self, parent: &RemoteId, name: &str) -> RemoteId {
        self.add(parent, name, EntryKind::Folder, &[])
    }

    /// A new file, even if the name exists.
    pub fn put(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> RemoteId {
        self.add(parent, name, EntryKind::File, bytes)
    }

    /// Makes missing folders.
    pub fn put_path(&self, folder: &RemoteId, path: &str, bytes: &[u8]) -> RemoteId {
        let parts: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
        let mut at = folder.clone();
        for dir in &parts[..parts.len().saturating_sub(1)] {
            let found = {
                let g = lock(&self.inner);
                g.ids_at(&at.0, dir).into_iter().find(|i| g.is_folder(i))
            };
            at = match found {
                Some(id) => RemoteId(id),
                None => self.mkdir(&at, dir),
            };
        }
        self.put(&at, parts.last().copied().unwrap_or(""), bytes)
    }

    /// A fixture folder, byte-exact.
    pub fn seed_from(&self, folder: &RemoteId, dir: &Path) {
        for p in tegg_vault::list_local_dir(dir) {
            let name = p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
            if let Some(bytes) = tegg_vault::read_local_file(&p) {
                self.put(folder, &name, &bytes);
            } else {
                let existing = {
                    let g = lock(&self.inner);
                    g.ids_at(&folder.0, &name).into_iter().find(|i| g.is_folder(i))
                };
                let sub = existing.map(RemoteId).unwrap_or_else(|| self.mkdir(folder, &name));
                self.seed_from(&sub, &p);
            }
        }
    }

    /// Update in place, a new revision.
    pub fn edit(&self, id: &RemoteId, bytes: &[u8]) {
        self.change(id, |n, now| {
            n.bytes = bytes.to_vec();
            n.modified = now.to_string();
            n.revisions.push((now.to_string(), bytes.to_vec()));
        });
    }

    /// Modified, a same-checksum revision.
    pub fn touch_meta(&self, id: &RemoteId) {
        self.change(id, |n, now| {
            n.modified = now.to_string();
            let b = n.bytes.clone();
            n.revisions.push((now.to_string(), b));
        });
    }

    pub fn trash(&self, id: &RemoteId) {
        self.change(id, |n, _| n.trashed = true);
    }

    pub fn untrash(&self, id: &RemoteId) {
        self.change(id, |n, _| n.trashed = false);
    }

    /// Removed for good (with everything inside it).
    pub fn remove(&self, id: &RemoteId) {
        let mut g = lock(&self.inner);
        let mut todo = vec![id.0.clone()];
        while let Some(i) = todo.pop() {
            todo.extend(g.kids(&i));
            if g.nodes.remove(&i).is_some() {
                g.changes.push(i);
            }
        }
    }

    pub fn mv(&self, id: &RemoteId, parent: &RemoteId, name: &str) {
        self.change(id, |n, _| {
            n.parent = Some(parent.0.clone());
            n.name = name.to_string();
        });
    }

    pub fn put_unsyncable(&self, parent: &RemoteId, name: &str, kind: SkippedKind, _target: Option<&RemoteId>) -> RemoteId {
        self.add(parent, name, EntryKind::Unsyncable(kind), &[])
    }

    // ---------------------------------------------------------------- reading

    /// Oldest non-trashed match.
    pub fn id_at(&self, folder: &RemoteId, path: &str) -> Option<RemoteId> {
        self.ids_at(folder, path).into_iter().next()
    }

    pub fn ids_at(&self, folder: &RemoteId, path: &str) -> Vec<RemoteId> {
        lock(&self.inner).ids_at(&folder.0, path).into_iter().map(RemoteId).collect()
    }

    pub fn entry(&self, id: &RemoteId) -> RemoteEntry {
        lock(&self.inner).entry(&id.0).unwrap_or(RemoteEntry {
            id: id.clone(),
            name: String::new(),
            parent: None,
            kind: EntryKind::File,
            size: None,
            checksum: None,
            created: String::new(),
            modified: String::new(),
            trashed: true,
        })
    }

    pub fn bytes(&self, id: &RemoteId) -> Vec<u8> {
        lock(&self.inner).nodes.get(&id.0).map(|n| n.bytes.clone()).unwrap_or_default()
    }

    /// Oldest first.
    pub fn revision_bytes(&self, id: &RemoteId) -> Vec<Vec<u8>> {
        lock(&self.inner).nodes.get(&id.0).map(|n| n.revisions.iter().map(|(_, b)| b.clone()).collect()).unwrap_or_default()
    }

    /// Non-trashed files by NFC path.
    pub fn tree(&self, folder: &RemoteId) -> BTreeMap<String, Vec<Vec<u8>>> {
        let g = lock(&self.inner);
        let mut out: BTreeMap<String, Vec<Vec<u8>>> = BTreeMap::new();
        let mut todo = vec![(folder.0.clone(), String::new())];
        while let Some((f, prefix)) = todo.pop() {
            for k in g.kids(&f) {
                let n = &g.nodes[&k];
                if n.trashed {
                    continue;
                }
                let path = format!("{prefix}{}", nfc(&n.name));
                match n.kind {
                    EntryKind::Folder => todo.push((k.clone(), format!("{path}/"))),
                    EntryKind::File => out.entry(path).or_default().push(n.bytes.clone()),
                    EntryKind::Unsyncable(_) => {}
                }
            }
        }
        out
    }

    /// The bytes of each trashed file, with its revisions (Drive keeps a trashed file's history; FR-SYN-20 AC-14).
    pub fn trashed_bytes(&self) -> Vec<Vec<u8>> {
        lock(&self.inner)
            .nodes
            .values()
            .filter(|n| n.trashed && n.kind == EntryKind::File)
            .flat_map(|n| n.revisions.iter().map(|(_, b)| b.clone()).chain(std::iter::once(n.bytes.clone())))
            .collect()
    }

    // ---------------------------------------------------------------- the request log and faults

    /// Op, id, name or path.
    pub fn log(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        lock(&self.inner).log.clone()
    }
    pub fn clear_log(&self) {
        lock(&self.inner).log.clear();
    }
    pub fn calls(&self) -> usize {
        lock(&self.faults).calls
    }
    /// The k-th call from now (1-based) fails.
    pub fn fail_call(&self, k: usize, e: RemoteError) {
        let mut f = lock(&self.faults);
        let at = f.calls + k;
        f.fail_call.push((at, e));
    }
    /// Call k and every call after it fail.
    pub fn fail_from(&self, k: usize, e: RemoteError) {
        let mut f = lock(&self.faults);
        let at = f.calls + k;
        f.fail_from = Some((at, e));
    }
    pub fn fail_op(&self, op: RemoteOp, times: usize, e: RemoteError) {
        lock(&self.faults).fail_op.push((op, times, e));
    }
    /// Ends every fault set by `fail_call`, `fail_from` and `fail_op` (a cut run's next run, D-2762).
    pub fn heal(&self) {
        let mut f = lock(&self.faults);
        f.fail_call.clear();
        f.fail_from = None;
        f.fail_op.clear();
    }
    /// Runs before call k (from now, 1-based) is served (FR-SYN-20 AC-10).
    pub fn on_call(&self, k: usize, f: Box<dyn FnOnce() + Send>) {
        let mut g = lock(&self.faults);
        let at = g.calls + k;
        g.on_call.push((at, f));
    }
    /// The next download of `id` serves corrupted bytes (the same length, one byte changed) while its entry keeps
    /// the right `md5Checksum`: a transfer error the engine must catch (contract §23.4, D-2796). One download only.
    pub fn corrupt_next_download(&self, id: &RemoteId) {
        lock(&self.faults).corrupt.push(id.0.clone());
    }
    pub fn offline(&self, on: bool) {
        lock(&self.faults).offline = on;
    }
    pub fn full(&self, on: bool) {
        lock(&self.faults).full = on;
    }
    pub fn revoked(&self, on: bool) {
        lock(&self.faults).revoked = on;
    }

    // §24.2 (D-2813, FR-SYN-20 AC-18): holding transfers.
    /// While on, each download, create and update waits until `release_one` lets it answer. `true` also starts
    /// `max_in_flight` afresh; `false` lets every held transfer go.
    pub fn hold_transfers(&self, on: bool) {
        let mut h = lock(&self.hold);
        h.on = on;
        if on {
            h.max = h.in_flight;
        } else {
            h.tokens = 0;
        }
        self.released.notify_all();
    }
    /// Lets one held transfer answer; with nothing held, nothing happens.
    pub fn release_one(&self) {
        let mut h = lock(&self.hold);
        if h.waiting > h.tokens {
            h.tokens += 1;
            self.released.notify_all();
        }
    }
    /// Transfers being served now (held or answering).
    pub fn in_flight(&self) -> usize {
        lock(&self.hold).in_flight
    }
    /// The most transfers in flight at once since `hold_transfers(true)`.
    pub fn max_in_flight(&self) -> usize {
        lock(&self.hold).max
    }

    /// A download, create or update starts: counted in flight until the guard drops, and held while holding is on.
    fn transfer(&self) -> InFlight<'_> {
        let mut h = lock(&self.hold);
        h.in_flight += 1;
        h.max = h.max.max(h.in_flight);
        if h.on {
            h.waiting += 1;
            while h.on && h.tokens == 0 {
                h = self.released.wait(h).unwrap_or_else(|e| e.into_inner());
            }
            if h.tokens > 0 {
                h.tokens -= 1;
            }
            h.waiting -= 1;
        }
        InFlight(self)
    }

    /// Counts and logs a call, runs its `on_call` hook, then answers its fault, if any.
    fn enter(&self, op: RemoteOp, id: Option<&RemoteId>, name: Option<String>) -> Result<usize, RemoteError> {
        let (n, hooks) = {
            let mut f = lock(&self.faults);
            f.calls += 1;
            let n = f.calls;
            let (now, later): (Vec<_>, Vec<_>) = std::mem::take(&mut f.on_call).into_iter().partition(|(k, _)| *k == n);
            f.on_call = later;
            (n, now)
        };
        let at = {
            let mut g = lock(&self.inner);
            g.log.push((op, id.cloned(), name));
            g.log.len() - 1
        };
        for (_, h) in hooks {
            h();
        }
        let mut f = lock(&self.faults);
        if f.offline {
            return Err(RemoteError::Offline);
        }
        if f.revoked {
            return Err(RemoteError::NeedsSignIn);
        }
        if let Some(i) = f.fail_call.iter().position(|(k, _)| *k == n) {
            return Err(f.fail_call.remove(i).1);
        }
        if let Some((k, e)) = &f.fail_from {
            if n >= *k {
                return Err(e.clone());
            }
        }
        if let Some(i) = f.fail_op.iter().position(|(o, t, _)| *o == op && *t > 0) {
            f.fail_op[i].1 -= 1;
            return Err(f.fail_op[i].2.clone());
        }
        if f.full && matches!(op, RemoteOp::Create | RemoteOp::Update) {
            return Err(RemoteError::Full);
        }
        Ok(at)
    }

    /// A create's log entry (`at`) names the new item once it exists (the parent until then).
    fn logged_as(&self, at: usize, id: &RemoteId) {
        let mut g = lock(&self.inner);
        if let Some(e) = g.log.get_mut(at) {
            e.1 = Some(id.clone());
        }
    }

    fn name_of(&self, id: &RemoteId) -> Option<String> {
        lock(&self.inner).nodes.get(&id.0).map(|n| n.name.clone())
    }

    fn live(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        lock(&self.inner).entry(&id.0).ok_or(RemoteError::NotFound)
    }
}

impl Remote for MemRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        self.enter(RemoteOp::Account, None, None)?;
        Ok(Account { email: "test@example.invalid".into(), account_id: "TEST-PERM".into() })
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        self.enter(RemoteOp::Root, None, None)?;
        Ok(self.my_drive())
    }
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.enter(RemoteOp::Get, Some(id), None)?;
        self.live(id)
    }
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.enter(RemoteOp::Children, Some(folder), None)?;
        let g = lock(&self.inner);
        if !g.is_folder(&folder.0) {
            return Err(RemoteError::NotFound);
        }
        Ok(g.kids(&folder.0).iter().filter_map(|k| g.entry(k)).filter(|e| !e.trashed).collect())
    }
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.enter(RemoteOp::Folders, Some(parent), None)?;
        let g = lock(&self.inner);
        if !g.is_folder(&parent.0) {
            return Err(RemoteError::NotFound);
        }
        Ok(g.kids(&parent.0).iter().filter_map(|k| g.entry(k)).filter(|e| !e.trashed && e.kind == EntryKind::Folder).collect())
    }
    fn computers(&self) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.enter(RemoteOp::Computers, None, None)?;
        let g = lock(&self.inner);
        Ok(g.nodes.iter()
            .filter(|(id, n)| n.parent.is_none() && **id != g.root && n.kind == EntryKind::Folder && !n.trashed)
            .filter_map(|(id, _)| g.entry(id))
            .collect())
    }
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.enter(RemoteOp::Find, Some(folder), Some(name.to_string()))?;
        let g = lock(&self.inner);
        if !g.is_folder(&folder.0) {
            return Err(RemoteError::NotFound);
        }
        Ok(g.kids(&folder.0).iter().filter_map(|k| g.entry(k)).filter(|e| !e.trashed && e.name == name).collect())
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        self.enter(RemoteOp::StartCursor, None, None)?;
        Ok(Cursor(lock(&self.inner).changes.len().to_string()))
    }
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        self.enter(RemoteOp::Changes, None, None)?;
        let g = lock(&self.inner);
        let at: usize = cursor.0.parse().map_err(|_| RemoteError::CursorInvalid)?;
        if at > g.changes.len() {
            return Err(RemoteError::CursorInvalid);
        }
        let mut seen = BTreeSet::new();
        let mut changes = Vec::new();
        let mut i = at;
        while i < g.changes.len() && seen.len() < PAGE {
            let id = &g.changes[i];
            if seen.insert(id.clone()) {
                changes.push(Change { id: RemoteId(id.clone()), entry: g.entry(id) });
            }
            i += 1;
        }
        // Each change shows the file as it is now, once per page.
        let (next, new_start) = if i < g.changes.len() { (Some(Cursor(i.to_string())), None) } else { (None, Some(Cursor(g.changes.len().to_string()))) };
        Ok(ChangePage { changes, next, new_start })
    }
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        let _t = self.transfer();
        self.enter(RemoteOp::Download, Some(id), self.name_of(id))?;
        let bytes = {
            let g = lock(&self.inner);
            let n = g.nodes.get(&id.0).ok_or(RemoteError::NotFound)?;
            if n.kind != EntryKind::File {
                return Err(RemoteError::Other("not a file with content".into()));
            }
            n.bytes.clone()
        };
        let corrupt = {
            let mut f = lock(&self.faults);
            match f.corrupt.iter().position(|c| *c == id.0) {
                Some(i) => {
                    f.corrupt.remove(i);
                    true
                }
                None => false,
            }
        };
        let bytes = if corrupt {
            let mut b = bytes;
            match b.last_mut() {
                Some(x) => *x ^= 0x55,
                None => b.push(0x55),
            }
            b
        } else {
            bytes
        };
        out.write_all(&bytes).map_err(|e| RemoteError::Other(e.to_string()))?;
        Ok(bytes.len() as u64)
    }
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        let _t = self.transfer();
        let at = self.enter(RemoteOp::Create, Some(parent), Some(name.to_string()))?;
        if !lock(&self.inner).is_folder(&parent.0) {
            return Err(RemoteError::NotFound);
        }
        let id = self.put(parent, name, bytes);
        self.logged_as(at, &id);
        self.live(&id)
    }
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        let _t = self.transfer();
        self.enter(RemoteOp::Update, Some(id), self.name_of(id))?;
        self.live(id)?;
        self.edit(id, bytes);
        self.live(id)
    }
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        let at = self.enter(RemoteOp::CreateFolder, Some(parent), Some(name.to_string()))?;
        if !lock(&self.inner).is_folder(&parent.0) {
            return Err(RemoteError::NotFound);
        }
        let id = self.mkdir(parent, name);
        self.logged_as(at, &id);
        self.live(&id)
    }
    fn move_to(&self, id: &RemoteId, _from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        self.enter(RemoteOp::Move, Some(id), Some(name.to_string()))?;
        self.live(id)?;
        if !lock(&self.inner).is_folder(&to.0) {
            return Err(RemoteError::NotFound);
        }
        self.mv(id, to, name);
        self.live(id)
    }
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.enter(RemoteOp::Trash, Some(id), self.name_of(id))?;
        self.live(id)?;
        MemRemote::trash(self, id);
        self.live(id)
    }
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        self.enter(RemoteOp::Revisions, Some(id), None)?;
        let g = lock(&self.inner);
        let n = g.nodes.get(&id.0).ok_or(RemoteError::NotFound)?;
        Ok(n.revisions
            .iter()
            .enumerate()
            .map(|(i, (m, b))| Revision { id: format!("{}-r{i}", id.0), checksum: Some(md5_hex(b)), size: Some(b.len() as u64), modified: m.clone() })
            .collect())
    }
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        self.enter(RemoteOp::DownloadRevision, Some(id), self.name_of(id))?;
        let bytes = {
            let g = lock(&self.inner);
            let n = g.nodes.get(&id.0).ok_or(RemoteError::NotFound)?;
            let i: usize = rev.rsplit("-r").next().and_then(|s| s.parse().ok()).ok_or(RemoteError::NotFound)?;
            n.revisions.get(i).map(|(_, b)| b.clone()).ok_or(RemoteError::NotFound)?
        };
        out.write_all(&bytes).map_err(|e| RemoteError::Other(e.to_string()))?;
        Ok(bytes.len() as u64)
    }
}
