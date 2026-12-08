//! §9.3: a folder in the app's private storage as Drive, so on-device tests change "Drive" with `run-as` (D-2706).
//!
//! `<dir>/drive/` is My Drive (real folders and files); `trash/<id>` holds trashed files; `meta.json` maps inodes to
//! `{ id, created, name, parent }` (ids are `d<inode>`, so a rename keeps the id); `revisions/<id>/<n>` holds earlier
//! bytes; `snap/<n>.json` is the tree as of cursor `n` (`changes()` diffs against it); `ctl.json` is the tests' control;
//! `requests.jsonl` logs each call without any token. File I/O goes through `LocalFs` and the machine-local store.
//! §24.3 (FR-SYN-20 AC-17): `ctl.json`'s `delayMs` makes each download, create and update wait that long before it
//! answers (outside the folder's lock, so transfers overlap as on Drive); a `fail` item's `after` applies the rule from
//! that many calls of its `op` on (it counts them in its own `calls`), and its `status` may be `"offline"`.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use tegg_format::nfc;
use tegg_vault::{append_local_file, create_local_dir, list_local_dir, read_local_file, write_local_file, FsEntry, LocalFs, VaultFs};

use super::{md5_hex, utc};
use crate::clock::{Clock, SystemClock};
use crate::remote::{Account, Change, ChangePage, Cursor, EntryKind, Remote, RemoteEntry, RemoteError, RemoteId, RemoteOp, Revision};

pub struct DirRemote {
    dir: PathBuf,
    fs: LocalFs,
    lock: Mutex<()>,
}

/// One item of the tree as the snapshots keep it.
#[derive(Clone, PartialEq)]
struct Item {
    path: String,
    name: String,
    parent: Option<String>,
    folder: bool,
    trashed: bool,
    md5: Option<String>,
    size: Option<u64>,
    created: String,
    modified: String,
}

fn op_name(op: RemoteOp) -> &'static str {
    match op {
        RemoteOp::Account => "account",
        RemoteOp::Root => "root",
        RemoteOp::Get => "get",
        RemoteOp::Children => "children",
        RemoteOp::Folders => "folders",
        RemoteOp::Computers => "computers",
        RemoteOp::Find => "find",
        RemoteOp::StartCursor => "startCursor",
        RemoteOp::Changes => "changes",
        RemoteOp::Download => "download",
        RemoteOp::Create => "create",
        RemoteOp::Update => "update",
        RemoteOp::CreateFolder => "createFolder",
        RemoteOp::Move => "move",
        RemoteOp::Trash => "trash",
        RemoteOp::Revisions => "revisions",
        RemoteOp::DownloadRevision => "downloadRevision",
    }
}

fn status_error(op: RemoteOp, status: u64) -> RemoteError {
    match status {
        401 => RemoteError::NeedsSignIn,
        403 => RemoteError::Denied("forbidden".into()),
        404 => RemoteError::NotFound,
        507 => RemoteError::Full,
        429 | 500..=599 => RemoteError::Busy,
        400..=499 if op == RemoteOp::Changes => RemoteError::CursorInvalid,
        0 => RemoteError::Offline,
        s => RemoteError::Other(format!("HTTP {s}")),
    }
}

/// A `fail` item's `status`: a number, or `"offline"` (no connection; §24.3).
fn fail_error(op: RemoteOp, status: &Value) -> RemoteError {
    match status.as_str() {
        Some("offline") => RemoteError::Offline,
        _ => status_error(op, status.as_u64().unwrap_or(500)),
    }
}

impl DirRemote {
    pub fn open(dir: &Path) -> std::io::Result<DirRemote> {
        for sub in ["drive", "trash", "revisions", "snap"] {
            create_local_dir(&dir.join(sub))?;
        }
        Ok(DirRemote { dir: dir.to_path_buf(), fs: LocalFs::new(dir), lock: Mutex::new(()) })
    }

    fn guard(&self) -> MutexGuard<'_, ()> {
        self.lock.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn json(&self, name: &str) -> Value {
        read_local_file(&self.dir.join(name)).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(Value::Null)
    }

    fn put_json(&self, name: &str, v: &Value) -> Result<(), RemoteError> {
        write_local_file(&self.dir.join(name), v.to_string().as_bytes()).map_err(|e| RemoteError::Other(e.to_string()))
    }

    fn now() -> String {
        utc(&SystemClock.now())
    }

    /// The test control of `ctl.json`, then the call's log line.
    fn enter(&self, op: RemoteOp, id: Option<&RemoteId>, path: Option<&str>) -> Result<(), RemoteError> {
        let mut ctl = self.json("ctl.json");
        let fail = |e: RemoteError| -> Result<(), RemoteError> { Err(e) };
        let r = if ctl["offline"].as_bool() == Some(true) {
            fail(RemoteError::Offline)
        } else if ctl["revoked"].as_bool() == Some(true) {
            fail(RemoteError::NeedsSignIn)
        } else if ctl["full"].as_bool() == Some(true) && matches!(op, RemoteOp::Create | RemoteOp::Update) {
            fail(RemoteError::Full)
        } else {
            let mut out = Ok(());
            let mut changed = false;
            if let Some(list) = ctl["fail"].as_array_mut() {
                for f in list.iter_mut() {
                    if f["op"].as_str() != Some(op_name(op)) {
                        continue;
                    }
                    // §24.3: with `after`, the rule applies from that call of `op` on (1-based).
                    if let Some(after) = f["after"].as_u64() {
                        let n = f["calls"].as_u64().unwrap_or(0) + 1;
                        f["calls"] = json!(n);
                        changed = true;
                        if n < after {
                            continue;
                        }
                    }
                    let times = f["times"].as_u64().unwrap_or(0);
                    if times > 0 {
                        f["times"] = json!(times - 1);
                        out = Err(fail_error(op, &f["status"]));
                        changed = true;
                        break;
                    }
                }
                if changed {
                    let _ = self.put_json("ctl.json", &ctl);
                }
            }
            out
        };
        let line = json!({"op": op_name(op), "id": id.map(|i| i.0.clone()), "path": path, "bytes": Value::Null, "ms": 0});
        let _ = append_local_file(&self.dir.join("requests.jsonl"), line.to_string().as_bytes());
        r
    }

    /// §24.3: `ctl.json`'s `delayMs` before a download, create or update answers, holding no lock.
    fn delay(&self) {
        let ms = self.json("ctl.json")["delayMs"].as_u64().unwrap_or(0);
        if ms > 0 {
            std::thread::sleep(Duration::from_millis(ms.min(60_000)));
        }
    }

    /// The path under My Drive of `id` (contract §9.3's `path`), when it resolves.
    fn rel_of(&self, id: &RemoteId) -> Option<String> {
        self.item(id).ok().map(|it| it.path.strip_prefix("drive/").unwrap_or(&it.path).to_string())
    }

    /// The path under My Drive of `name` in `folder`.
    fn rel_in(&self, folder: &RemoteId, name: &str) -> String {
        match self.folder_path(folder) {
            Ok(dir) => {
                let dir = dir.strip_prefix("drive").unwrap_or(&dir).trim_start_matches('/').to_string();
                if dir.is_empty() { name.to_string() } else { format!("{dir}/{name}") }
            }
            Err(_) => name.to_string(),
        }
    }

    fn log_bytes(&self, op: RemoteOp, id: &RemoteId, path: &str, n: usize, started: Instant) {
        let line = json!({"op": op_name(op), "id": id.0, "path": path, "bytes": n, "ms": started.elapsed().as_millis() as u64});
        let _ = append_local_file(&self.dir.join("requests.jsonl"), line.to_string().as_bytes());
    }

    fn root_id(&self) -> String {
        self.id_of("drive").unwrap_or_else(|| "droot".into())
    }

    /// The id of the entry at `rel`: `meta.json`'s for its inode, else `d<inode>`.
    fn id_of(&self, rel: &str) -> Option<String> {
        let ino = self.fs.file_id(rel).ok().flatten()?;
        Some(Self::id_in(&self.meta(), ino))
    }

    fn id_in(meta: &serde_json::Map<String, Value>, ino: u64) -> String {
        meta.get(&ino.to_string()).and_then(|m| m["id"].as_str()).map(str::to_string).unwrap_or_else(|| format!("d{ino}"))
    }

    /// `meta.json`: inode → { id, created, name, parent } (the last seen place of each file, for trashed files).
    fn meta(&self) -> serde_json::Map<String, Value> {
        self.json("meta.json").as_object().cloned().unwrap_or_default()
    }

    /// The whole tree (drive/ and trash/), by id; records first-seen times in `meta.json`.
    fn tree(&self) -> BTreeMap<String, Item> {
        let mut meta = self.meta();
        let mut changed = false;
        let now = Self::now();
        let mut out = BTreeMap::new();
        let root = self.root_id();
        let mut todo = vec![("drive".to_string(), root.clone())];
        while let Some((rel, pid)) = todo.pop() {
            for e in self.fs.list_dir(&rel).unwrap_or_default() {
                let (path, folder) = match e {
                    FsEntry::Dir { path } => (path, true),
                    FsEntry::File { path } => (path, false),
                };
                let Some(ino) = self.fs.file_id(&path).ok().flatten() else { continue };
                let id = Self::id_in(&meta, ino);
                let name = path.rsplit('/').next().unwrap_or("").to_string();
                let m = meta.entry(ino.to_string()).or_insert_with(|| {
                    changed = true;
                    json!({"id": id, "created": now})
                });
                if m["name"].as_str() != Some(name.as_str()) || m["parent"].as_str() != Some(pid.as_str()) {
                    m["name"] = json!(name);
                    m["parent"] = json!(pid);
                    changed = true;
                }
                let created = m["created"].as_str().unwrap_or("").to_string();
                let (md5, size, modified) = if folder {
                    (None, None, created.clone())
                } else {
                    let bytes = self.fs.read(&path).map(|(b, _)| b).unwrap_or_default();
                    let modified = self.fs.stat(&path).ok().flatten().map(|(ns, _)| ns.to_string()).unwrap_or_default();
                    (Some(md5_hex(&bytes)), Some(bytes.len() as u64), modified)
                };
                if folder {
                    todo.push((path.clone(), id.clone()));
                }
                out.insert(id, Item { path, name, parent: Some(pid.clone()), folder, trashed: false, md5, size, created, modified });
            }
        }
        for e in self.fs.list_dir("trash").unwrap_or_default() {
            let FsEntry::File { path } = e else { continue };
            let Some(ino) = self.fs.file_id(&path).ok().flatten() else { continue };
            let id = Self::id_in(&meta, ino);
            let m = meta.get(&ino.to_string()).cloned().unwrap_or(Value::Null);
            let bytes = self.fs.read(&path).map(|(b, _)| b).unwrap_or_default();
            out.insert(
                id,
                Item {
                    path,
                    name: m["name"].as_str().unwrap_or("").to_string(),
                    parent: m["parent"].as_str().map(str::to_string),
                    folder: false,
                    trashed: true,
                    md5: Some(md5_hex(&bytes)),
                    size: Some(bytes.len() as u64),
                    created: m["created"].as_str().unwrap_or("").to_string(),
                    modified: String::new(),
                },
            );
        }
        if changed {
            let _ = self.put_json("meta.json", &Value::Object(meta));
        }
        out
    }

    fn entry(id: &str, it: &Item) -> RemoteEntry {
        RemoteEntry {
            id: RemoteId(id.to_string()),
            name: it.name.clone(),
            parent: it.parent.clone().map(RemoteId),
            kind: if it.folder { EntryKind::Folder } else { EntryKind::File },
            size: it.size,
            checksum: it.md5.clone(),
            created: it.created.clone(),
            modified: it.modified.clone(),
            trashed: it.trashed,
        }
    }

    fn item(&self, id: &RemoteId) -> Result<Item, RemoteError> {
        if id.0 == self.root_id() {
            return Ok(Item { path: "drive".into(), name: "My Drive".into(), parent: None, folder: true, trashed: false, md5: None, size: None, created: String::new(), modified: String::new() });
        }
        self.tree().remove(&id.0).ok_or(RemoteError::NotFound)
    }

    fn folder_path(&self, id: &RemoteId) -> Result<String, RemoteError> {
        let it = self.item(id)?;
        if !it.folder || it.trashed {
            return Err(RemoteError::NotFound);
        }
        Ok(it.path)
    }

    fn snap_json(items: &BTreeMap<String, Item>) -> Value {
        Value::Object(
            items
                .iter()
                .map(|(id, it)| (id.clone(), json!({"name": it.name, "parent": it.parent, "folder": it.folder, "trashed": it.trashed, "md5": it.md5, "size": it.size, "created": it.created})))
                .collect(),
        )
    }

    fn next_snap(&self) -> u64 {
        list_local_dir(&self.dir.join("snap"))
            .iter()
            .filter_map(|p| p.file_stem().and_then(|s| s.to_str()).and_then(|s| s.parse::<u64>().ok()))
            .max()
            .map(|n| n + 1)
            .unwrap_or(1)
    }

    fn io(e: std::io::Error) -> RemoteError {
        if e.kind() == std::io::ErrorKind::NotFound {
            RemoteError::NotFound
        } else {
            RemoteError::Other(e.to_string())
        }
    }
}

impl Remote for DirRemote {
    fn account(&self) -> Result<Account, RemoteError> {
        self.enter(RemoteOp::Account, None, None)?;
        Ok(Account { email: "test@example.invalid".into(), account_id: "TEST-PERM".into() })
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        self.enter(RemoteOp::Root, None, None)?;
        Ok(RemoteId(self.root_id()))
    }
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Get, Some(id), None)?;
        Ok(Self::entry(&id.0, &self.item(id)?))
    }
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Children, Some(folder), None)?;
        if self.json("ctl.json")["folderGone"].as_bool() == Some(true) && folder.0 != self.root_id() {
            return Err(RemoteError::NotFound);
        }
        self.folder_path(folder)?;
        Ok(self.tree().iter().filter(|(_, it)| !it.trashed && it.parent.as_deref() == Some(folder.0.as_str())).map(|(id, it)| Self::entry(id, it)).collect())
    }
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Folders, Some(parent), None)?;
        self.folder_path(parent)?;
        Ok(self.tree().iter().filter(|(_, it)| it.folder && !it.trashed && it.parent.as_deref() == Some(parent.0.as_str())).map(|(id, it)| Self::entry(id, it)).collect())
    }
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Find, Some(folder), Some(name))?;
        self.folder_path(folder)?;
        Ok(self.tree().iter().filter(|(_, it)| !it.trashed && it.parent.as_deref() == Some(folder.0.as_str()) && nfc(&it.name) == nfc(name)).map(|(id, it)| Self::entry(id, it)).collect())
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::StartCursor, None, None)?;
        let n = self.next_snap();
        self.put_json(&format!("snap/{n}.json"), &Self::snap_json(&self.tree()))?;
        Ok(Cursor(n.to_string()))
    }
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Changes, None, None)?;
        let n: u64 = cursor.0.parse().map_err(|_| RemoteError::CursorInvalid)?;
        let before = self.json(&format!("snap/{n}.json"));
        let Some(before) = before.as_object() else { return Err(RemoteError::CursorInvalid) };
        let now = self.tree();
        let after = Self::snap_json(&now);
        let after = after.as_object().cloned().unwrap_or_default();
        let gone = self.json("ctl.json")["folderGone"].as_bool() == Some(true);
        let mut changes = Vec::new();
        for (id, it) in &now {
            let mut e = Self::entry(id, it);
            if gone && it.folder {
                e.trashed = true;
                changes.push(Change { id: RemoteId(id.clone()), entry: Some(e) });
                continue;
            }
            if before.get(id) != after.get(id) {
                changes.push(Change { id: RemoteId(id.clone()), entry: Some(e) });
            }
        }
        for id in before.keys() {
            if !now.contains_key(id) {
                changes.push(Change { id: RemoteId(id.clone()), entry: None });
            }
        }
        let next = self.next_snap();
        self.put_json(&format!("snap/{next}.json"), &Value::Object(after))?;
        Ok(ChangePage { changes, next: None, new_start: Some(Cursor(next.to_string())) })
    }
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        let started = Instant::now();
        let it = {
            let _g = self.guard();
            let rel = self.rel_of(id);
            self.enter(RemoteOp::Download, Some(id), rel.as_deref())?;
            self.item(id)?
        };
        // `holdDownload`: the download waits while ctl.json names its path (at most two minutes).
        let rel = it.path.strip_prefix("drive/").unwrap_or(&it.path).to_string();
        self.delay();
        let deadline = Instant::now() + Duration::from_secs(120);
        while Instant::now() < deadline && self.json("ctl.json")["holdDownload"].as_str().is_some_and(|h| h == rel || h == it.path) {
            std::thread::sleep(Duration::from_millis(100));
        }
        let (bytes, _) = self.fs.read(&it.path).map_err(Self::io)?;
        out.write_all(&bytes).map_err(|e| RemoteError::Other(e.to_string()))?;
        self.log_bytes(RemoteOp::Download, id, &rel, bytes.len(), started);
        Ok(bytes.len() as u64)
    }
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        self.delay();
        let _g = self.guard();
        let rel = self.rel_in(parent, name);
        self.enter(RemoteOp::Create, Some(parent), Some(&rel))?;
        let dir = self.folder_path(parent)?;
        let path = format!("{dir}/{name}");
        self.fs.create_new(&path, bytes).map_err(Self::io)?;
        let id = self.id_of(&path).ok_or(RemoteError::NotFound)?;
        Ok(Self::entry(&id, &self.item(&RemoteId(id.clone()))?))
    }
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        self.delay();
        let _g = self.guard();
        let rel = self.rel_of(id);
        self.enter(RemoteOp::Update, Some(id), rel.as_deref())?;
        let it = self.item(id)?;
        let (old, _) = self.fs.read(&it.path).map_err(Self::io)?;
        let revs = self.dir.join("revisions").join(&id.0);
        let n = list_local_dir(&revs).len();
        write_local_file(&revs.join(n.to_string()), &old).map_err(|e| RemoteError::Other(e.to_string()))?;
        let old_ino = self.fs.file_id(&it.path).ok().flatten();
        self.fs.replace(&it.path, bytes).map_err(Self::io)?;
        // A replace makes a new inode: the id stays with the file (Drive's update in place).
        let new_ino = self.fs.file_id(&it.path).ok().flatten();
        if let (Some(o), Some(n)) = (old_ino, new_ino) {
            if o != n {
                let mut meta = self.meta();
                let m = meta.remove(&o.to_string()).unwrap_or_else(|| json!({"created": it.created}));
                let mut m = m;
                m["id"] = json!(id.0);
                meta.insert(n.to_string(), m);
                let _ = self.put_json("meta.json", &Value::Object(meta));
            }
        }
        Ok(Self::entry(&id.0, &self.item(id)?))
    }
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        let _g = self.guard();
        let rel = self.rel_in(parent, name);
        self.enter(RemoteOp::CreateFolder, Some(parent), Some(&rel))?;
        let path = format!("{}/{name}", self.folder_path(parent)?);
        self.fs.create_dir_new(&path).map_err(Self::io)?;
        let id = self.id_of(&path).ok_or(RemoteError::NotFound)?;
        Ok(Self::entry(&id, &self.item(&RemoteId(id.clone()))?))
    }
    fn move_to(&self, id: &RemoteId, _from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        let _g = self.guard();
        let rel = self.rel_in(to, name);
        self.enter(RemoteOp::Move, Some(id), Some(&rel))?;
        let it = self.item(id)?;
        let to_path = format!("{}/{name}", self.folder_path(to)?);
        self.fs.rename_no_replace(&it.path, &to_path).map_err(Self::io)?;
        Ok(Self::entry(&id.0, &self.item(id)?))
    }
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        let _g = self.guard();
        let rel = self.rel_of(id);
        self.enter(RemoteOp::Trash, Some(id), rel.as_deref())?;
        let it = self.item(id)?;
        if !it.trashed {
            self.fs.rename_no_replace(&it.path, &format!("trash/{}", id.0)).map_err(Self::io)?;
        }
        Ok(Self::entry(&id.0, &self.item(id)?))
    }
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::Revisions, Some(id), None)?;
        let it = self.item(id)?;
        let mut out: Vec<Revision> = Vec::new();
        let mut files: Vec<(u64, PathBuf)> = list_local_dir(&self.dir.join("revisions").join(&id.0))
            .into_iter()
            .filter_map(|p| p.file_name().and_then(|n| n.to_str()).and_then(|n| n.parse().ok()).map(|n| (n, p.clone())))
            .collect();
        files.sort();
        for (n, p) in files {
            let b = read_local_file(&p).unwrap_or_default();
            out.push(Revision { id: n.to_string(), checksum: Some(md5_hex(&b)), size: Some(b.len() as u64), modified: String::new() });
        }
        out.push(Revision { id: "cur".into(), checksum: it.md5.clone(), size: it.size, modified: it.modified.clone() });
        Ok(out)
    }
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        let _g = self.guard();
        self.enter(RemoteOp::DownloadRevision, Some(id), None)?;
        let bytes = if rev == "cur" {
            let it = self.item(id)?;
            self.fs.read(&it.path).map_err(Self::io)?.0
        } else {
            read_local_file(&self.dir.join("revisions").join(&id.0).join(rev)).ok_or(RemoteError::NotFound)?
        };
        out.write_all(&bytes).map_err(|e| RemoteError::Other(e.to_string()))?;
        Ok(bytes.len() as u64)
    }
}
