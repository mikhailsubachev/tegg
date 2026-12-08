//! §5.3, §5.4: the remote's view of the vault folder (change list or a full walk) and the local scan.

use std::collections::{BTreeMap, BTreeSet, VecDeque};

use tegg_format::nfc;
use tegg_vault::{FsEntry, Vault};

use super::exec::Run;
use super::status::{Stop, R};
use super::{lock, SkippedItem, SyncStatus};
use crate::remote::{Cursor, EntryKind, RemoteEntry, RemoteError, RemoteId};
use crate::rules::{classify, hex, join, key, md5_hex, unsyncable_name, PathClass, SkippedKind};
use crate::state::{Folder, Record};

/// A remote file of the vault.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct DFile {
    pub id: RemoteId,
    pub parent: RemoteId,
    /// As the remote spells it.
    pub name: String,
    pub checksum: Option<String>,
    pub size: u64,
    pub modified: String,
    pub created: String,
}

impl DFile {
    pub(crate) fn of(e: &RemoteEntry) -> Option<DFile> {
        Some(DFile {
            id: e.id.clone(),
            parent: e.parent.clone()?,
            name: e.name.clone(),
            checksum: e.checksum.clone(),
            size: e.size.unwrap_or(0),
            modified: e.modified.clone(),
            created: e.created.clone(),
        })
    }
    fn of_record(r: &Record) -> Option<DFile> {
        Some(DFile {
            id: r.id.clone(),
            parent: r.parent.clone()?,
            name: r.remote_name.clone(),
            checksum: r.checksum.clone(),
            size: r.size,
            modified: r.remote_modified.clone(),
            created: r.created.clone(),
        })
    }
    /// Same bytes as a local file with this MD5 and size.
    pub(crate) fn same(&self, md5: &str, size: u64) -> bool {
        self.checksum.as_deref() == Some(md5) && self.size == size
    }
}

/// The remote side of one run.
pub(crate) struct DriveView {
    /// Every live file whose folder chain reaches the vault folder.
    pub files: BTreeMap<RemoteId, DFile>,
    /// The folder map of reachable folders (§5.3).
    pub map: BTreeMap<RemoteId, Folder>,
    /// The cursor to store when the run settles.
    pub cursor: Option<String>,
    pub skipped: BTreeMap<RemoteId, SkippedItem>,
}

/// Folder paths of a folder map: the vault folder is `""`; folders of one key in one parent are one folder, spelled
/// like the older (D-2718); a folder whose name can't be synced has no path, nor anything under it.
pub(crate) struct Paths {
    root: RemoteId,
    dirs: BTreeMap<RemoteId, Option<String>>,
    /// key(folder path) → the representative folder.
    pub by_key: BTreeMap<String, RemoteId>,
    /// Folder names per parent (for `unsyncable_name`).
    pub folder_names: BTreeMap<RemoteId, Vec<String>>,
}

impl Paths {
    pub(crate) fn new(map: &BTreeMap<RemoteId, Folder>, root: &RemoteId) -> Paths {
        // The representative of each (parent, key(name)): the oldest by (created, id).
        let mut rep: BTreeMap<(RemoteId, String), (String, RemoteId)> = BTreeMap::new();
        let mut folder_names: BTreeMap<RemoteId, Vec<String>> = BTreeMap::new();
        for (id, f) in map {
            let Some(parent) = &f.parent else { continue };
            folder_names.entry(parent.clone()).or_default().push(f.name.clone());
            let k = (parent.clone(), key(&nfc(&f.name)));
            let cand = (f.created.clone(), id.clone());
            match rep.get(&k) {
                Some(cur) if *cur <= cand => {}
                _ => {
                    rep.insert(k, cand);
                }
            }
        }
        let mut p = Paths { root: root.clone(), dirs: BTreeMap::new(), by_key: BTreeMap::new(), folder_names };
        p.dirs.insert(root.clone(), Some(String::new()));
        p.by_key.insert(String::new(), root.clone());
        let ids: Vec<RemoteId> = map.keys().cloned().collect();
        for id in ids {
            p.resolve(&id, map, &rep, 0);
        }
        p
    }

    fn resolve(&mut self, id: &RemoteId, map: &BTreeMap<RemoteId, Folder>, rep: &BTreeMap<(RemoteId, String), (String, RemoteId)>, depth: usize) -> Option<String> {
        if let Some(d) = self.dirs.get(id) {
            return d.clone();
        }
        if depth > 256 {
            return None;
        }
        let f = map.get(id)?;
        let parent = f.parent.clone()?;
        let dir = if parent == self.root { Some(String::new()) } else { self.resolve(&parent, map, rep, depth + 1) };
        let out = dir.and_then(|d| {
            if unsyncable_name(&f.name, &[]).is_some() {
                return None;
            }
            let (_, rid) = rep.get(&(parent.clone(), key(&nfc(&f.name))))?;
            let rname = map.get(rid).map(|r| nfc(&r.name)).unwrap_or_else(|| nfc(&f.name));
            Some(join(&d, &rname))
        });
        if let Some(path) = &out {
            if let Some((_, rid)) = rep.get(&(parent.clone(), key(&nfc(&f.name)))) {
                self.by_key.entry(key(path)).or_insert_with(|| rid.clone());
            }
        }
        self.dirs.insert(id.clone(), out.clone());
        out
    }

    /// The vault path of the folder `id` (`""` for the vault folder); `None` when it isn't a synced folder.
    pub(crate) fn dir(&self, id: &RemoteId) -> Option<&str> {
        self.dirs.get(id).and_then(|d| d.as_deref())
    }
}

/// A remote file placed in the vault.
#[derive(Clone, Debug)]
pub(crate) struct DEnt {
    pub f: DFile,
    pub path: String,
}

/// The remote files with their vault paths; skipped and ignored ones left out.
pub(crate) fn place(view: &DriveView, paths: &Paths, skipped: &mut BTreeMap<RemoteId, SkippedItem>) -> BTreeMap<RemoteId, DEnt> {
    let mut out = BTreeMap::new();
    for (id, f) in &view.files {
        let Some(dir) = paths.dir(&f.parent) else { continue };
        let empty = Vec::new();
        let sibs = paths.folder_names.get(&f.parent).unwrap_or(&empty);
        if let Some(kind) = unsyncable_name(&f.name, sibs) {
            skipped.insert(id.clone(), SkippedItem { name: f.name.clone(), path: join(dir, &f.name), kind });
            continue;
        }
        let path = join(dir, &nfc(&f.name));
        if classify(&path) == PathClass::Ignored {
            continue;
        }
        out.insert(id.clone(), DEnt { f: f.clone(), path });
    }
    out
}

/// An iCloud stub's name, `.<name>.icloud`.
pub(crate) fn is_stub_name(name: &str) -> bool {
    name.starts_with('.') && name.ends_with(".icloud")
}

/// Contract §25.3 (D-2820): the notes that the remote's iCloud stubs stand for: files `place` leaves out as `Ignored`
/// whose `placeholder_note` is a note. Sorted, no duplicates. Stubs are never transferred or recorded (RA20).
pub(crate) fn icloud_stubs(view: &DriveView, paths: &Paths) -> Vec<String> {
    let mut out = BTreeSet::new();
    for f in view.files.values() {
        let Some(dir) = paths.dir(&f.parent) else { continue };
        let path = join(dir, &nfc(&f.name));
        if !is_stub_name(&f.name) || classify(&path) != PathClass::Ignored {
            continue;
        }
        if let Some(note) = tegg_vault::placeholder_note(&path) {
            out.insert(note);
        }
    }
    out.into_iter().collect()
}

/// Whether the walk goes into a folder named `name` under `parent` (hidden folders other than `.tegg`/`.trash` at the
/// top, and folders whose name can't be synced, are never listed).
fn walkable(name: &str, parent: &RemoteId, root: &RemoteId) -> bool {
    if unsyncable_name(name, &[]).is_some() {
        return false;
    }
    !(name.starts_with('.') && !(parent == root && (name == ".tegg" || name == ".trash")))
}

fn reachable(map: &BTreeMap<RemoteId, Folder>, root: &RemoteId) -> BTreeSet<RemoteId> {
    let mut kids: BTreeMap<&RemoteId, Vec<&RemoteId>> = BTreeMap::new();
    for (id, f) in map {
        if let Some(p) = &f.parent {
            kids.entry(p).or_default().push(id);
        }
    }
    let mut out = BTreeSet::new();
    let mut q = vec![root];
    while let Some(id) = q.pop() {
        for k in kids.get(id).cloned().unwrap_or_default() {
            if out.insert(k.clone()) {
                q.push(k);
            }
        }
    }
    out
}

fn unsync_item(e: &RemoteEntry, kind: SkippedKind) -> SkippedItem {
    SkippedItem { name: e.name.clone(), path: e.name.clone(), kind }
}

impl Run<'_> {
    /// §5.3: the change list from the stored cursor, or a full walk (no cursor, `CursorInvalid`).
    pub(crate) fn drive_view(&mut self) -> R<DriveView> {
        // Contract §25.3: without the stubs' files (a state from before this change), walk once to find them.
        let cursor = {
            let s = lock(&self.e.shared);
            s.stub_files.as_ref().and(s.snap.cursor.clone())
        };
        if let Some(c) = cursor {
            if let Some(v) = self.changes_view(Cursor(c))? {
                return Ok(v);
            }
        }
        self.walk_view()
    }

    /// A full walk: the cursor first, then breadth-first from the vault folder.
    pub(crate) fn walk_view(&mut self) -> R<DriveView> {
        let root = self.pairing.folder_id.clone();
        let remote = self.e.opts.remote.clone();
        let me = match self.call(|| remote.get(&root))? {
            Ok(e) => e,
            Err(RemoteError::NotFound) => return Err(Stop::Status(SyncStatus::FolderGone)),
            Err(_) => return Err(Stop::Status(SyncStatus::Retrying)),
        };
        if me.trashed {
            return Err(Stop::Status(SyncStatus::FolderGone));
        }
        self.folder_seen(&me)?;
        let cursor = self.must(|| remote.start_cursor())?;
        let mut view = DriveView { files: BTreeMap::new(), map: BTreeMap::new(), cursor: Some(cursor.0), skipped: BTreeMap::new() };
        self.walk_into(&mut view, vec![root.clone()])?;
        Ok(view)
    }

    /// `children()` of each folder of `start` and of every folder found under them.
    fn walk_into(&mut self, view: &mut DriveView, start: Vec<RemoteId>) -> R<()> {
        let root = self.pairing.folder_id.clone();
        let remote = self.e.opts.remote.clone();
        let mut q: VecDeque<RemoteId> = start.into();
        let mut done = BTreeSet::new();
        while let Some(f) = q.pop_front() {
            if !done.insert(f.clone()) {
                continue;
            }
            let kids = match self.call(|| remote.children(&f))? {
                Ok(k) => k,
                Err(RemoteError::NotFound) if f == root => return Err(Stop::Status(SyncStatus::FolderGone)),
                Err(RemoteError::NotFound) => continue,
                Err(_) => return Err(Stop::Status(SyncStatus::Retrying)),
            };
            for k in kids {
                if k.trashed {
                    continue;
                }
                match &k.kind {
                    EntryKind::Folder => {
                        view.map.insert(k.id.clone(), Folder { parent: Some(f.clone()), name: k.name.clone(), created: k.created.clone() });
                        if walkable(&k.name, &f, &root) {
                            q.push_back(k.id.clone());
                        }
                    }
                    EntryKind::File => {
                        if let Some(d) = DFile::of(&k) {
                            view.files.insert(k.id.clone(), d);
                        }
                    }
                    EntryKind::Unsyncable(kind) => {
                        view.skipped.insert(k.id.clone(), unsync_item(&k, *kind));
                    }
                }
            }
        }
        Ok(())
    }

    /// The change list until `new_start`; `None` when the cursor isn't accepted (a walk follows).
    fn changes_view(&mut self, start: Cursor) -> R<Option<DriveView>> {
        let root = self.pairing.folder_id.clone();
        let remote = self.e.opts.remote.clone();
        let mut latest: BTreeMap<RemoteId, Option<RemoteEntry>> = BTreeMap::new();
        let mut cur = start;
        let new = loop {
            let page = match self.call(|| remote.changes(&cur))? {
                Ok(p) => p,
                Err(RemoteError::CursorInvalid) => return Ok(None),
                Err(_) => return Err(Stop::Status(SyncStatus::Retrying)),
            };
            for c in page.changes {
                latest.insert(c.id, c.entry);
            }
            if let Some(ns) = page.new_start {
                break ns;
            }
            match page.next {
                Some(n) => cur = n,
                None => break cur,
            }
        };
        // The vault folder itself (D-2730, FR-SYN-20 AC-12).
        if let Some(e) = latest.get(&root) {
            match e {
                None => return Err(Stop::Status(SyncStatus::FolderGone)),
                Some(e) if e.trashed => return Err(Stop::Status(SyncStatus::FolderGone)),
                Some(e) => {
                    let e = e.clone();
                    self.folder_seen(&e)?;
                }
            }
        }
        if latest.keys().any(|id| self.pairing.ancestors.contains(id)) && !latest.contains_key(&root) {
            self.reread_chain(&root)?;
        }
        let (old_map, records, old_skipped, stub_files) = {
            let s = lock(&self.e.shared);
            (s.snap.folders.clone(), s.snap.records.clone(), s.skipped.clone(), s.stub_files.clone().unwrap_or_default())
        };
        let mut map = old_map.clone();
        let mut changed: BTreeMap<RemoteId, Option<DFile>> = BTreeMap::new();
        let kept: BTreeMap<RemoteId, SkippedItem> = old_skipped.into_iter().filter(|(id, _)| !latest.contains_key(id)).collect();
        let mut unsync: Vec<(RemoteId, RemoteId, SkippedItem)> = Vec::new();
        for (id, e) in &latest {
            if *id == root {
                continue;
            }
            match e {
                Some(e) if !e.trashed => match &e.kind {
                    EntryKind::Folder => {
                        map.insert(id.clone(), Folder { parent: e.parent.clone(), name: e.name.clone(), created: e.created.clone() });
                        changed.insert(id.clone(), None);
                    }
                    EntryKind::File => {
                        map.remove(id);
                        changed.insert(id.clone(), DFile::of(e));
                    }
                    EntryKind::Unsyncable(kind) => {
                        map.remove(id);
                        changed.insert(id.clone(), None);
                        if let Some(p) = &e.parent {
                            unsync.push((id.clone(), p.clone(), unsync_item(e, *kind)));
                        }
                    }
                },
                _ => {
                    map.remove(id);
                    changed.insert(id.clone(), None);
                }
            }
        }
        let was = reachable(&old_map, &root);
        let now = reachable(&map, &root);
        map.retain(|id, _| now.contains(id));
        let fresh: Vec<RemoteId> = now.iter().filter(|id| !was.contains(*id)).filter(|id| map.get(*id).is_some_and(|f| f.parent.as_ref().is_some_and(|p| walkable(&f.name, p, &root)))).cloned().collect();
        let mut view = DriveView { files: BTreeMap::new(), map, cursor: Some(new.0), skipped: BTreeMap::new() };
        for r in records.values() {
            if !changed.contains_key(&r.id) {
                if let Some(d) = DFile::of_record(r) {
                    view.files.insert(r.id.clone(), d);
                }
            }
        }
        // The stubs found before, unless the change list moved, renamed or removed them (§25.3).
        for (id, d) in stub_files {
            if !changed.contains_key(&id) {
                view.files.insert(id, d);
            }
        }
        for (id, d) in changed {
            if let Some(d) = d {
                view.files.insert(id, d);
            }
        }
        if !fresh.is_empty() {
            self.walk_into(&mut view, fresh)?;
        }
        let all = reachable(&view.map, &root);
        view.files.retain(|_, f| f.parent == root || all.contains(&f.parent));
        // Skipped items: those of the walk, and the earlier ones still in a reachable folder.
        for (id, parent, it) in unsync {
            if parent == root || all.contains(&parent) {
                view.skipped.insert(id, it);
            }
        }
        for (id, it) in kept {
            view.skipped.entry(id).or_insert(it);
        }
        Ok(Some(view))
    }

    /// The vault folder as the remote reports it: its name and place for Settings (D-2730).
    fn folder_seen(&mut self, e: &RemoteEntry) -> R<()> {
        let parent_same = e.parent.as_ref() == self.pairing.ancestors.first();
        let name_now = self.pairing.folder_path.rsplit('/').next().unwrap_or("").to_string();
        if parent_same && nfc(&e.name) == nfc(&name_now) {
            return Ok(());
        }
        if parent_same {
            let base = self.pairing.folder_path.rsplit_once('/').map(|(b, _)| b.to_string()).unwrap_or_default();
            self.pairing.folder_path = join(&base, &nfc(&e.name));
            self.pairing_changed = true;
            return Ok(());
        }
        let root = self.pairing.folder_id.clone();
        self.reread_chain_from(&root, e.parent.clone(), &e.name)
    }

    fn reread_chain(&mut self, root: &RemoteId) -> R<()> {
        let remote = self.e.opts.remote.clone();
        let r = root.clone();
        let me = self.must(|| remote.get(&r))?;
        self.reread_chain_from(root, me.parent.clone(), &me.name)
    }

    /// The ancestor chain (nearest first) and `folderPath` (`My Drive/…`) read again with `get()`.
    fn reread_chain_from(&mut self, _root: &RemoteId, parent: Option<RemoteId>, name: &str) -> R<()> {
        let remote = self.e.opts.remote.clone();
        let mut ancestors = Vec::new();
        let mut names = vec![nfc(name)];
        let mut cur = parent;
        while let Some(id) = cur {
            if ancestors.len() > 64 {
                break;
            }
            let i = id.clone();
            let e = match self.call(|| remote.get(&i))? {
                Ok(e) => e,
                Err(_) => break,
            };
            names.push(nfc(&e.name));
            ancestors.push(id);
            cur = e.parent.clone();
        }
        names.reverse();
        self.pairing.ancestors = ancestors;
        self.pairing.folder_path = names.join("/");
        self.pairing_changed = true;
        Ok(())
    }
}

/// A vault file on the phone (§5.4): its stat, and its hashes once read.
#[derive(Clone, Debug)]
pub(crate) struct LFile {
    pub path: String,
    pub stat: (i128, u64),
}

#[derive(Clone, Debug)]
pub(crate) struct LInfo {
    pub hash: String,
    pub md5: String,
    pub size: u64,
    pub mtime: i128,
}

/// `Vault::entries()`, filtered by `classify`, without the overlay's placeholders: key → file. A failing listing or
/// `stat` stops the run (D-2796): a file that can't be read is never taken as deleted on the phone.
pub(crate) fn local_files(vault: &Vault) -> R<BTreeMap<String, LFile>> {
    scan_local(vault).map_err(super::status::io_stop)
}

/// `local_files` with the I/O error kept (contract §23.3).
fn scan_local(vault: &Vault) -> Result<BTreeMap<String, LFile>, tegg_vault::VaultError> {
    let mut out = BTreeMap::new();
    for e in vault.entries()? {
        let FsEntry::File { path } = e else { continue };
        let path = nfc(&path);
        if classify(&path) == PathClass::Ignored || vault.is_placeholder(&path) {
            continue;
        }
        // Gone between the listing and the stat: not there.
        let stat = match vault.stat(&path) {
            Ok(Some(st)) => st,
            Ok(None) | Err(tegg_vault::VaultError::NotFound) => continue,
            Err(e) => return Err(e),
        };
        out.entry(key(&path)).or_insert(LFile { path, stat });
    }
    Ok(out)
}

/// Reads a file once for BLAKE3 and MD5.
pub(crate) fn read_info(vault: &Vault, path: &str) -> Option<LInfo> {
    let (bytes, v) = vault.read(path).ok()?;
    Some(LInfo { hash: hex(&v.hash), md5: md5_hex(&bytes), size: v.size, mtime: v.mtime_ns })
}

/// Whether a recorded file is unchanged by its stat alone (§5.4).
pub(crate) fn stat_same(r: &Record, l: &LFile) -> bool {
    r.mtime.map(|m| m as i128) == Some(l.stat.0) && r.size == l.stat.1
}

/// RA23's count: changed, new and deleted files, by stat; only files whose stat moved are hashed. `Err` when the
/// phone's files can't be listed or stat'ed (contract §23.3, D-2796), never a count of zero.
pub(crate) fn pending(vault: &Vault, records: &BTreeMap<String, Record>) -> std::io::Result<usize> {
    let local = scan_local(vault).map_err(|e| match e {
        tegg_vault::VaultError::Io(e) => e,
        other => std::io::Error::other(format!("{other:?}")),
    })?;
    let by_key: BTreeMap<String, &Record> = records.iter().map(|(p, r)| (key(p), r)).collect();
    let mut n = 0;
    for (k, l) in &local {
        match by_key.get(k) {
            Some(r) if r.hash.is_some() => {
                if !stat_same(r, l) && read_info(vault, &l.path).is_none_or(|i| Some(&i.hash) != r.hash.as_ref()) {
                    n += 1;
                }
            }
            _ => n += 1,
        }
    }
    for (k, r) in &by_key {
        if r.hash.is_some() && !local.contains_key(k) {
            n += 1;
        }
    }
    Ok(n)
}
