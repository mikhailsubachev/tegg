//! §5.6: a run's steps in their order, each written on the phone only through `Vault` and journalled before the next.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use tegg_format::nfc;
use tegg_vault::{commit_new_on, create_local_dir, stage_new_on, AppDirs, FileVersion, LocalFs, MemFs, Vault, VaultError, VaultFs};

use super::plan::{new_record, CopyAct, Down, Gone, LMove, PMove, Plan, RecOp, Up, UpKind};
use super::scan::{icloud_stubs, is_stub_name, local_files, place, DEnt, DFile, DriveView, Paths};
use super::copies::{copy, first_run_copy, group_copy, revisions_check};
use super::status::{call, hook, io_stop, report_of, Stop, R};
use super::{class_of, lock, record_version, ConflictKind, Engine, FetchError, HeldChoice, HookPoint, RunMode, RunOutcome, RunReport, SyncConflict, SyncStatus, Transfers, FETCH_MAX};
use crate::remote::{RemoteError, RemoteId};
use crate::rules::{dir_of, hex, key, md5_hex, name_of};
use crate::state::{Class, Folder, Pairing, Record, Snapshot, STATE_SCHEMA};

/// One run's working state.
pub(crate) struct Run<'a> {
    pub e: &'a Engine,
    pub vault: &'a Vault,
    pub mode: RunMode,
    /// Drive writes allowed: never before the first run completed (FR-VLT-01 AC-31).
    pub writes: bool,
    pub pairing: Pairing,
    pub pairing_changed: bool,
    /// The records, as journalled.
    pub recs: BTreeMap<String, Record>,
    pub t: Transfers,
    pub written: Vec<String>,
    pub new_rows: Vec<SyncConflict>,
    /// Keys of every path in use on either side (copy names avoid them).
    pub taken: BTreeSet<String>,
    pub remaining: usize,
    /// `Full` met: uploads, creates and folder creates stop (§5.11).
    pub full: bool,
    pub uploaded: bool,
    /// The run's folder map: the remote view's, plus the folders this run made.
    pub map: BTreeMap<RemoteId, Folder>,
    pub dir_ids: BTreeMap<String, RemoteId>,
    pub made: BTreeMap<RemoteId, Folder>,
    /// §23.1: the owner's answer to held deletions, for `resolve_held`'s run.
    pub choice: Option<HeldChoice>,
    /// §23.1: the number of trashes this run held (the brake), if any.
    pub held: Option<usize>,
    /// The pairing's records when the run planned (the brake's 10 %).
    pub nrecs: usize,
}

/// §23.1 (D-2792): a run holds its trashes when there are more than 20 of them and more than 10 % of the records.
const BRAKE_MIN: usize = 20;

fn brake_trips(trashes: usize, records: usize) -> bool {
    trashes > BRAKE_MIN && trashes * 10 > records
}

pub(crate) fn run(e: &Engine, vault: &Vault, mode: RunMode, pre: Option<DriveView>, choice: Option<HeldChoice>) -> RunReport {
    let (pairing, recs) = {
        let s = lock(&e.shared);
        match &s.pairing {
            Some(p) => (p.clone(), s.snap.records.clone()),
            None => return report_of(RunOutcome::Stopped(SyncStatus::NotPaired)),
        }
    };
    let writes = pairing.first_run_done && mode != RunMode::FirstRun;
    let mut r = Run {
        e,
        vault,
        mode,
        writes,
        pairing,
        pairing_changed: false,
        recs,
        t: Transfers::default(),
        written: Vec::new(),
        new_rows: Vec::new(),
        taken: BTreeSet::new(),
        remaining: 0,
        full: false,
        uploaded: false,
        map: BTreeMap::new(),
        dir_ids: BTreeMap::new(),
        made: BTreeMap::new(),
        choice,
        held: None,
        nrecs: 0,
    };
    let out = r.go(pre);
    let outcome = match &out {
        Ok(()) if r.full => RunOutcome::Stopped(SyncStatus::DriveFull),
        Ok(()) if r.held.is_some() => RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: r.held.unwrap_or(0) }),
        Ok(()) => RunOutcome::Settled,
        Err(Stop::Status(s)) => RunOutcome::Stopped(s.clone()),
        Err(Stop::Crash) => RunOutcome::Crashed,
    };
    {
        let mut s = lock(&e.shared);
        s.snap.records = r.recs.clone();
        if r.pairing_changed {
            s.pairing = Some(r.pairing.clone());
        }
        if r.full {
            s.full = true;
        } else if r.uploaded {
            s.full = false;
        }
        match &outcome {
            RunOutcome::Settled => s.status = if s.full { SyncStatus::DriveFull } else { SyncStatus::UpToDate },
            RunOutcome::Stopped(st) => s.status = st.clone(),
            RunOutcome::Crashed => {
                if matches!(s.status, SyncStatus::Syncing { .. }) {
                    s.status = SyncStatus::UpToDate;
                }
            }
        }
    }
    if r.pairing_changed {
        let _ = e.store.save_pairing(&r.pairing);
    }
    if outcome != RunOutcome::Crashed {
        r.prune_rows();
        e.save_status();
    }
    e.refresh_overlay();
    let st = e.status();
    r.ended(&st);
    RunReport { outcome, transfers: r.t, written: r.written, new_conflicts: r.new_rows }
}

/// The first run's `.tegg/vault.yml`, downloaded onto the bare folder before the vault can be opened (§5.8). Returns the
/// walk, so the run that follows doesn't walk again.
pub(crate) fn first_vault_yml(e: &Engine, root: &Path) -> Result<DriveView, RunReport> {
    let mem = MemFs::new();
    let _ = mem.create_dir_all(".tegg");
    let _ = mem.create_new(".tegg/vault.yml", b"version: 1\n");
    let dirs = AppDirs { root: e.store.dir().to_path_buf() };
    let Ok(placeholder) = Vault::open_with(Box::new(mem), &dirs) else {
        return Err(report_of(RunOutcome::Stopped(SyncStatus::Retrying)));
    };
    let (pairing, recs) = {
        let s = lock(&e.shared);
        match &s.pairing {
            Some(p) => (p.clone(), s.snap.records.clone()),
            None => return Err(report_of(RunOutcome::Stopped(SyncStatus::NotPaired))),
        }
    };
    let mut r = Run {
        e,
        vault: &placeholder,
        mode: RunMode::FirstRun,
        writes: false,
        pairing,
        pairing_changed: false,
        recs,
        t: Transfers::default(),
        written: Vec::new(),
        new_rows: Vec::new(),
        taken: BTreeSet::new(),
        remaining: 0,
        full: false,
        uploaded: false,
        map: BTreeMap::new(),
        dir_ids: BTreeMap::new(),
        made: BTreeMap::new(),
        choice: None,
        held: None,
        nrecs: 0,
    };
    let fail = |s: Stop| match s {
        Stop::Status(st) => report_of(RunOutcome::Stopped(st)),
        Stop::Crash => report_of(RunOutcome::Crashed),
    };
    let view = r.walk_view().map_err(fail)?;
    let paths = Paths::new(&view.map, &r.pairing.folder_id);
    let mut found: Vec<&DFile> = view.files.values().filter(|f| paths.dir(&f.parent) == Some(".tegg") && nfc(&f.name) == "vault.yml").collect();
    found.sort_by(|a, b| (&a.created, &a.id).cmp(&(&b.created, &b.id)));
    let Some(d) = found.first().cloned().cloned() else {
        return Err(report_of(RunOutcome::Stopped(SyncStatus::FolderGone)));
    };
    let bytes = r.download_bytes(&d).map_err(fail)?.ok_or_else(|| report_of(RunOutcome::Stopped(SyncStatus::FolderGone)))?;
    let io = |_e: std::io::Error| report_of(RunOutcome::Stopped(SyncStatus::Retrying));
    create_local_dir(&root.join(".tegg")).map_err(io)?;
    let fs = LocalFs::new(root);
    let staged = stage_new_on(&fs, ".tegg/vault.yml", "sync", &mut &bytes[..]).map_err(io)?;
    let v = commit_new_on(&fs, staged).map_err(io)?;
    let mut d2 = d.clone();
    d2.checksum = Some(md5_hex(&bytes));
    d2.size = bytes.len() as u64;
    let rec = new_record(&d2, ".tegg/vault.yml", Some((&hex(&v.hash), v.mtime_ns)));
    r.put(".tegg/vault.yml", rec).map_err(fail)?;
    lock(&e.shared).snap.records = r.recs.clone();
    Ok(view)
}

/// §5.10: one Drive-only file, downloaded with base absent.
pub(crate) fn fetch(e: &Engine, vault: &Vault, path: &str, tap: bool) -> Result<(), FetchError> {
    let k = key(path);
    let found = lock(&e.shared).snap.records.iter().find(|(p, _)| key(p) == k).map(|(p, r)| (p.clone(), r.clone()));
    let Some((p, r)) = found else { return Err(FetchError::NotRemoteOnly) };
    if r.hash.is_some() || r.class != Class::OnDemand {
        return Err(FetchError::NotRemoteOnly);
    }
    if r.size > FETCH_MAX && !tap {
        return Err(FetchError::TooLarge);
    }
    let mut buf = Vec::new();
    if let Err(err) = e.opts.remote.download(&r.id, &mut buf) {
        // §5.10: a placeholder reads `Available when online` from the status, so an unreachable Drive shows as Offline
        // until the next run settles.
        if matches!(err, RemoteError::Offline) {
            lock(&e.shared).status = SyncStatus::Offline;
        }
        return Err(FetchError::Offline);
    }
    // Always: the overlay reports a folder that holds only Drive-only files as present (§5.10), and creating an
    // existing folder writes nothing.
    let dir = dir_of(&p);
    if !dir.is_empty() {
        vault.create_dir(dir).map_err(|_| FetchError::Offline)?;
    }
    lock(&e.remote_only).remove(&p);
    let _ = vault.remove_temp(&p, Some("sync"));
    let done = vault.stage_new(&p, "sync", &mut &buf[..]).and_then(|s| vault.commit_staged(s, None));
    let v = match done {
        Ok(v) => v,
        Err(_) => {
            e.refresh_overlay();
            return Err(FetchError::Offline);
        }
    };
    let mut nr = r.clone();
    nr.checksum = Some(md5_hex(&buf));
    nr.size = buf.len() as u64;
    nr.hash = Some(hex(&v.hash));
    nr.mtime = Some(v.mtime_ns as i64);
    if e.store.put(&p, &nr).is_err() {
        return Err(FetchError::Offline);
    }
    lock(&e.shared).snap.records.insert(p.clone(), nr);
    e.refresh_overlay();
    e.report(vec![p]);
    Ok(())
}

impl<'a> Run<'a> {
    fn go(&mut self, pre: Option<DriveView>) -> R<()> {
        let view = match pre {
            Some(v) => v,
            None => self.drive_view()?,
        };
        let root = self.pairing.folder_id.clone();
        let old_map = lock(&self.e.shared).snap.folders.clone();
        let old_paths = Paths::new(&old_map, &root);
        let new_paths = Paths::new(&view.map, &root);
        let mut skipped = view.skipped.clone();
        let dents = place(&view, &new_paths, &mut skipped);
        self.map = view.map.clone();
        self.dir_ids = new_paths.by_key.clone();
        let local = local_files(self.vault)?;
        self.taken = local.keys().cloned().collect();
        self.taken.extend(self.recs.keys().map(|p| key(p)));
        self.taken.extend(dents.values().map(|d| key(&d.path)));
        self.nrecs = self.recs.len();
        let plan = self.plan(&dents, &old_paths, &new_paths, local);
        self.hook(HookPoint::Planned)?;
        self.started(plan.transfers());
        self.exec(plan, &dents)?;
        lock(&self.e.shared).skipped = skipped;
        self.e.save_skipped();
        // Contract §25.3 (D-2820, D-2822): a full run replaces the stub list. An upload-only run keeps it, unless the
        // state had no stub files: then its view came from a walk, which is complete, and is saved so the walk isn't
        // repeated on every upload-only run.
        if self.mode != RunMode::UploadOnly || lock(&self.e.shared).stub_files.is_none() {
            let stubs = icloud_stubs(&view, &new_paths);
            let files = view.files.iter().filter(|(_, f)| is_stub_name(&f.name)).map(|(id, f)| (id.clone(), f.clone())).collect();
            {
                let mut s = lock(&self.e.shared);
                s.stubs = stubs;
                s.stub_files = Some(files);
            }
            self.e.save_stubs();
        }
        if self.full {
            return Ok(());
        }
        // Settled: the snapshot with the new cursor and folder map, and an empty journal (§6.2).
        let (cursor, folders) = if self.mode == RunMode::UploadOnly {
            let s = lock(&self.e.shared);
            let mut f = s.snap.folders.clone();
            f.extend(self.made.clone());
            (s.snap.cursor.clone(), f)
        } else {
            (view.cursor.clone(), self.map.clone())
        };
        let snap = Snapshot { schema: STATE_SCHEMA, cursor, folders, records: self.recs.clone(), last_synced: Some(self.e.opts.clock.now().to_rfc3339()) };
        self.e.store.save(&snap).map_err(io_stop)?;
        lock(&self.e.shared).snap = snap;
        // The first run is complete when every Full file is down (§5.8).
        if !self.pairing.first_run_done && self.mode != RunMode::UploadOnly {
            let down: BTreeSet<&RemoteId> = self.recs.values().filter(|r| r.hash.is_some()).map(|r| &r.id).collect();
            if dents.iter().all(|(id, d)| class_of(&d.path) != Class::Full || down.contains(id)) {
                self.pairing.first_run_done = true;
                self.pairing_changed = true;
            }
        }
        Ok(())
    }

    // ------------------------------------------------------------------------------------------------ the journal

    pub(crate) fn put(&mut self, path: &str, r: Record) -> R<()> {
        self.e.store.put(path, &r).map_err(io_stop)?;
        self.taken.insert(key(path));
        self.recs.insert(path.to_string(), r);
        Ok(())
    }

    pub(crate) fn drop_rec(&mut self, path: &str) -> R<()> {
        if self.recs.contains_key(path) {
            self.e.store.drop_record(path).map_err(io_stop)?;
            self.recs.remove(path);
        }
        Ok(())
    }

    pub(crate) fn wrote(&mut self, paths: Vec<String>) {
        self.written.extend(paths.iter().cloned());
        self.e.report(paths);
    }

    // ------------------------------------------------------------------------------------------------ writes

    /// The bytes of a remote file; `None` when it is gone (see `fetch_bytes`).
    pub(crate) fn download_bytes(&mut self, d: &DFile) -> R<Option<Vec<u8>>> {
        fetch_bytes(self.e, d)
    }

    /// Download (FR-SYN-02 AC-18): the bytes into `.<name>.sync.tegg-tmp`, then the checked rename over `base`.
    pub(crate) fn write_local(&mut self, path: &str, bytes: &[u8], base: Option<&FileVersion>) -> R<Result<FileVersion, VaultError>> {
        // Always: through the overlay a folder of Drive-only files reads as present (§5.10).
        let dir = dir_of(path);
        if !dir.is_empty() {
            self.vault.create_dir(dir).map_err(io_stop)?;
        }
        lock(&self.e.remote_only).remove(path);
        let _ = self.vault.remove_temp(path, Some("sync"));
        let staged = self.vault.stage_new(path, "sync", &mut &bytes[..]).map_err(io_stop)?;
        self.hook(HookPoint::AfterTempWritten(path))?;
        self.hook(HookPoint::BeforeCommit(path))?;
        let done = match self.vault.commit_staged(staged, base) {
            // A file system without a rename over a file (`rename_over`'s default): the vault's own checked write,
            // which replaces the file atomically after the same base check under the vault lock.
            Err(VaultError::Io(e)) if e.kind() == std::io::ErrorKind::Unsupported => match self.vault.write(path, bytes, base) {
                Ok(tegg_vault::WriteOutcome::Written(v)) => Ok(v),
                Ok(tegg_vault::WriteOutcome::Unchanged) => self.vault.version(path).and_then(|v| v.ok_or(VaultError::NotFound)),
                Err(e) => Err(e),
            },
            other => other,
        };
        match done {
            Ok(v) => {
                self.hook(HookPoint::AfterRename(path))?;
                Ok(Ok(v))
            }
            Err(e) => Ok(Err(e)),
        }
    }

    /// The remote folder for the vault folder `dir`, made with `create_folder()` when missing (§5.6).
    pub(crate) fn folder_for(&mut self, dir: &str) -> R<Option<RemoteId>> {
        self.seq(|cx| folder_for(cx, dir))
    }

    /// Runs `f` on this run as one item sees it (one at a time: the steps outside §24.2's pool).
    pub(crate) fn seq<T>(&mut self, f: impl FnOnce(&Cx<'_, 'a>) -> T) -> T {
        let cx = Cx::new(self);
        f(&cx)
    }

    /// §24.2 (D-2813): `items`, in their order of start, on a scoped pool of `transfers` threads (0 is read as 1); with
    /// one transfer, one after the other on this thread, as before. Each item makes its remote calls holding none of
    /// the run's state and locks the run only for its local parts. A failing item stops new items from starting; the
    /// items in flight end; then the stage ends with the first item's error. The items' `Some` results, in no order.
    fn pooled<I: Send, O: Send>(&mut self, items: Vec<I>, f: impl Fn(&Cx<'_, 'a>, I) -> R<Option<O>> + Sync) -> R<Vec<O>> {
        let n = self.e.opts.transfers.max(1).min(items.len().max(1));
        let cx = Cx::new(self);
        if n == 1 {
            let mut out = Vec::new();
            for it in items {
                if let Some(o) = f(&cx, it)? {
                    out.push(o);
                }
            }
            return Ok(out);
        }
        let queue = Mutex::new(items.into_iter());
        let stop = AtomicBool::new(false);
        let first: Mutex<Option<Stop>> = Mutex::new(None);
        let out: Mutex<Vec<O>> = Mutex::new(Vec::new());
        std::thread::scope(|s| {
            for _ in 0..n {
                s.spawn(|| {
                    let _p = StopOnPanic(&stop);
                    loop {
                        if stop.load(Ordering::SeqCst) {
                            break;
                        }
                        // Taken under the queue's lock: the items start in their sorted order.
                        let Some(it) = lock(&queue).next() else { break };
                        match f(&cx, it) {
                            Ok(Some(o)) => lock(&out).push(o),
                            Ok(None) => {}
                            Err(e) => {
                                stop.store(true, Ordering::SeqCst);
                                lock(&first).get_or_insert(e);
                                break;
                            }
                        }
                    }
                });
            }
        });
        if let Some(e) = first.into_inner().unwrap_or_else(|e| e.into_inner()) {
            return Err(e);
        }
        Ok(out.into_inner().unwrap_or_else(|e| e.into_inner()))
    }

    // ------------------------------------------------------------------------------------------------ the steps

    fn exec(&mut self, mut plan: Plan, dents: &BTreeMap<RemoteId, DEnt>) -> R<()> {
        // 1. Drive moves applied on the phone.
        let mut old_dirs: BTreeSet<String> = BTreeSet::new();
        for m in std::mem::take(&mut plan.moves) {
            self.local_move(m, &mut old_dirs)?;
        }
        self.prune_dirs(old_dirs);
        // 2. Downloads. A download to the old path of a phone move waits for that move on Drive, so the moved
        // file's record is never replaced before its move is done (a cut run would lose the move).
        let mut downs = std::mem::take(&mut plan.downs);
        downs.sort_by_key(|d| key(&d.path));
        let into: BTreeSet<String> = downs.iter().map(|d| key(&d.path)).collect();
        let (early, rest): (Vec<PMove>, Vec<PMove>) = std::mem::take(&mut plan.pmoves).into_iter().partition(|m| into.contains(&key(&m.from)));
        plan.pmoves = rest;
        let mut held: BTreeSet<String> = BTreeSet::new();
        for m in early {
            let (from, id) = (m.from.clone(), m.rec.id.clone());
            self.remote_move(m)?;
            if self.recs.get(&from).is_some_and(|r| r.id == id) {
                held.insert(key(&from));
            }
        }
        // Up to `transfers` at once (§24.2, D-2813); a conflict's upload joins the plan's uploads.
        let downs: Vec<Down> = downs.into_iter().filter(|d| !held.contains(&key(&d.path))).collect();
        let late = self.pooled(downs, down)?;
        plan.ups.extend(late);
        // 3. Conflict copies (D5, D14, D16), then the groups' copies (§5.9).
        let mut copies = std::mem::take(&mut plan.copies);
        copies.sort_by_key(|c| key(&c.path));
        let mut no_copy: BTreeSet<String> = BTreeSet::new();
        for c in copies {
            let p = c.path.clone();
            if !self.seq(|cx| copy(cx, p.clone(), c))? {
                no_copy.insert(p);
            }
        }
        let mut groups = std::mem::take(&mut plan.groups);
        groups.sort_by_key(|g| key(&g.path));
        for g in groups {
            self.seq(|cx| group_copy(cx, &g.path, &g.member))?;
        }
        // D14 while the first run is unfinished (D-2793): Drive's version as a local conflict copy, recorded against
        // Drive's file, so the first run can complete; the phone's file uploads after it (contract §23.2).
        let mut firsts = std::mem::take(&mut plan.first_copies);
        firsts.sort_by_key(|g| key(&g.path));
        for g in firsts {
            self.seq(|cx| first_run_copy(cx, &g.path, &g.member))?;
        }
        // 4. Uploads.
        let mut ups = std::mem::take(&mut plan.ups);
        ups.sort_by_key(|u| key(&u.path));
        // Up to `transfers` at once (§24.2, D-2813).
        let ups: Vec<Up> = ups.into_iter().filter(|u| !no_copy.contains(&u.path)).collect();
        self.pooled(ups, |cx, u| up(cx, u).map(|()| None::<()>))?;
        // 5. Phone moves applied on Drive.
        let mut pm = std::mem::take(&mut plan.pmoves);
        pm.sort_by_key(|m| key(&m.from));
        for m in pm {
            self.remote_move(m)?;
        }
        // 6. Trash (D6), behind the brake on mass deletes (§23.1, D-2792).
        let mut tr = std::mem::take(&mut plan.trashes);
        tr.sort_by_key(|g| key(&g.path));
        self.trashes(tr, dents, &mut plan)?;
        // 7. Local deletes (D8).
        let mut dl = std::mem::take(&mut plan.deletes);
        dl.sort_by_key(|g| key(&g.path));
        for g in dl {
            self.delete(g)?;
        }
        // A group's copy takes the path its member has on Drive once nothing else holds it.
        if self.mode != RunMode::UploadOnly {
            self.takeovers(dents)?;
        }
        // 8. Records only, dropped records (D10).
        for op in std::mem::take(&mut plan.recs) {
            match op {
                RecOp::Put(p, r) => self.put(&p, r)?,
                RecOp::Drop(p) => self.drop_rec(&p)?,
            }
        }
        // `allAttachments` (§5.10).
        if self.mode == RunMode::Full && lock(&self.e.shared).settings.all_attachments {
            let want: Vec<(String, Record)> = self.recs.iter().filter(|(_, r)| r.hash.is_none() && r.class == Class::OnDemand && r.size <= FETCH_MAX).map(|(p, r)| (p.clone(), r.clone())).collect();
            for (p, r) in want {
                let Some(de) = dents.get(&r.id) else { continue };
                let d = de.f.clone();
                self.down_one(Down { path: p, d, base: None, row: None }, &mut plan)?;
            }
        }
        Ok(())
    }

    fn local_move(&mut self, m: LMove, old_dirs: &mut BTreeSet<String>) -> R<()> {
        if m.local {
            let cur = match self.vault.version(&m.from) {
                Ok(Some(v)) => v,
                _ => return Ok(()),
            };
            if self.vault.move_checked(&m.from, &m.to, &cur).is_err() {
                return Ok(());
            }
            self.t.local_moves += 1;
            old_dirs.insert(dir_of(&m.from).to_string());
            self.put(&m.to, m.rec)?;
            if m.from != m.to {
                self.drop_rec(&m.from)?;
            }
            self.wrote(vec![m.from, m.to]);
        } else {
            self.put(&m.to, m.rec)?;
            if m.from != m.to {
                self.drop_rec(&m.from)?;
            }
        }
        Ok(())
    }

    /// Removes the folders a move left empty, up to the vault's top.
    fn prune_dirs(&mut self, dirs: BTreeSet<String>) {
        let mut dirs: Vec<String> = dirs.into_iter().collect();
        dirs.sort_by_key(|d| std::cmp::Reverse(d.len()));
        for d in dirs {
            let mut cur = d;
            while !cur.is_empty() && self.vault.remove_empty_dir(&cur) {
                cur = dir_of(&cur).to_string();
            }
        }
    }

    /// A download outside step 2 (held deletions, `allAttachments`): a conflict's upload joins the plan.
    fn down_one(&mut self, a: Down, plan: &mut Plan) -> R<()> {
        if let Some(u) = self.seq(|cx| down(cx, a))? {
            plan.ups.push(u);
        }
        Ok(())
    }

    fn remote_move(&mut self, m: PMove) -> R<()> {
        let Some(parent) = self.folder_for(dir_of(&m.to))? else { return Ok(()) };
        let name = if name_of(&m.to) == name_of(&m.from) { m.rec.remote_name.clone() } else { nfc(name_of(&m.to)) };
        let from = m.rec.parent.clone().unwrap_or_else(|| self.pairing.folder_id.clone());
        let remote = self.e.opts.remote.clone();
        let id = m.rec.id.clone();
        let e = match self.call(|| remote.move_to(&id, &from, &parent, &name))? {
            Ok(e) => e,
            Err(_) => return Ok(()),
        };
        self.t.remote_moves += 1;
        self.tick(&m.to);
        let mut nr = m.rec.clone();
        nr.parent = e.parent.clone().or(Some(parent));
        nr.remote_name = e.name.clone();
        nr.remote_modified = e.modified.clone();
        nr.mtime = Some(m.stat.0 as i64);
        nr.class = class_of(&m.to);
        self.put(&m.to, nr)?;
        // The old path may already hold another file's record (a group member downloaded there this run).
        if m.from != m.to && self.recs.get(&m.from).is_some_and(|r| r.id == m.rec.id) {
            self.drop_rec(&m.from)?;
        }
        Ok(())
    }

    /// §23.1: the planned trashes through the brake. A `resolve_held` run first applies the owner's choice to the held
    /// paths that are still planned for trash, and clears `held.json`; any other trashes meet the brake as usual.
    fn trashes(&mut self, tr: Vec<Gone>, dents: &BTreeMap<RemoteId, DEnt>, plan: &mut Plan) -> R<()> {
        let prev: BTreeSet<String> = lock(&self.e.shared).held.iter().cloned().collect();
        let mut rest = Vec::new();
        match self.choice {
            Some(choice) => {
                for g in tr {
                    if !prev.contains(&g.path) {
                        rest.push(g);
                        continue;
                    }
                    match choice {
                        HeldChoice::Trash => self.trash(g)?,
                        HeldChoice::Download => {
                            // Back into its path from Drive; the record stays (re-set from the download).
                            let Some(de) = dents.get(&g.rec.id) else { continue };
                            let d = de.f.clone();
                            self.down_one(Down { path: g.path.clone(), d, base: None, row: None }, plan)?;
                        }
                    }
                }
                self.e.save_held(Vec::new()).map_err(io_stop)?;
            }
            None => rest = tr,
        }
        if rest.is_empty() {
            if self.choice.is_none() && !prev.is_empty() {
                // Nothing held is planned any more (restored, or changed on Drive): the hold ends.
                self.e.save_held(Vec::new()).map_err(io_stop)?;
            }
            return Ok(());
        }
        let held_before = self.choice.is_none() && !prev.is_empty();
        if held_before || brake_trips(rest.len(), self.nrecs) {
            let mut paths: Vec<String> = rest.iter().map(|g| nfc(&g.path)).collect();
            paths.sort();
            paths.dedup();
            self.held = Some(paths.len());
            return self.e.save_held(paths).map_err(io_stop);
        }
        for g in rest {
            self.trash(g)?;
        }
        Ok(())
    }

    fn trash(&mut self, g: Gone) -> R<()> {
        let remote = self.e.opts.remote.clone();
        let id = g.rec.id.clone();
        match self.call(|| remote.trash(&id))? {
            Ok(_) | Err(RemoteError::NotFound) => {}
            Err(_) => return Ok(()),
        }
        self.t.trashes += 1;
        self.tick(&g.path);
        self.drop_rec(&g.path)
    }

    fn delete(&mut self, g: Gone) -> R<()> {
        self.hook(HookPoint::BeforeLocalDelete(&g.path))?;
        let Some(base) = record_version(&g.rec) else { return Ok(()) };
        match self.vault.delete_checked(&g.path, &base) {
            Ok(()) => {
                self.t.local_deletes += 1;
                self.drop_rec(&g.path)?;
                self.wrote(vec![g.path.clone()]);
                Ok(())
            }
            Err(VaultError::NotFound) => self.drop_rec(&g.path),
            Err(VaultError::Conflict { .. }) if self.writes => {
                // Changed meanwhile: D9 (§5.5).
                let u = Up { path: g.path.clone(), kind: UpKind::Create { find: false }, prior: Some(g.rec.clone()), row: Some(ConflictKind::DeletedElsewhere), seen: None };
                self.seq(|cx| up(cx, u))
            }
            Err(_) => Ok(()),
        }
    }

    /// A group copy whose member's remote path is free on the phone moves there (the pair is resolved).
    fn takeovers(&mut self, dents: &BTreeMap<RemoteId, DEnt>) -> R<()> {
        let cands: Vec<(String, Record, String)> = self
            .recs
            .iter()
            .filter_map(|(p, r)| {
                let de = dents.get(&r.id)?;
                (key(&de.path) != key(p) && key(dir_of(&de.path)) == key(dir_of(p)) && crate::rules::is_copy_name_of(name_of(p), stem(&nfc(&de.f.name)))).then(|| (p.clone(), r.clone(), de.path.clone()))
            })
            .collect();
        for (c, r, to) in cands {
            let tk = key(&to);
            if self.recs.keys().any(|p| key(p) == tk) || self.vault.stat(&to).ok().flatten().is_some() {
                continue;
            }
            let mut nr = r.clone();
            nr.class = class_of(&to);
            if r.hash.is_some() {
                let Ok(Some(cur)) = self.vault.version(&c) else { continue };
                if self.vault.move_checked(&c, &to, &cur).is_err() {
                    continue;
                }
                self.t.local_moves += 1;
                self.put(&to, nr)?;
                self.drop_rec(&c)?;
                self.wrote(vec![c, to]);
            } else {
                self.put(&to, nr)?;
                self.drop_rec(&c)?;
            }
        }
        Ok(())
    }
}

fn stem(name: &str) -> &str {
    match name.rsplit_once('.') {
        Some((s, _)) if !s.is_empty() => s,
        _ => name,
    }
}

// ------------------------------------------------------------------------------------------------ §24.2: the items

/// §24.2 (D-2813): the run as a download or upload item sees it. The run's state is behind `run`, locked only for an
/// item's local parts (its write, record, counters and progress), never across a remote call; `folders` is held while
/// missing Drive folders are made, so two items never make the same folder.
pub(crate) struct Cx<'r, 'a> {
    pub e: &'a Engine,
    pub vault: &'a Vault,
    run: Mutex<&'r mut Run<'a>>,
    folders: Mutex<()>,
}

impl<'r, 'a> Cx<'r, 'a> {
    fn new(r: &'r mut Run<'a>) -> Cx<'r, 'a> {
        Cx { e: r.e, vault: r.vault, run: Mutex::new(r), folders: Mutex::new(()) }
    }

    /// The run's state for one local part. `f` never makes a remote call and never calls `with` again.
    pub(crate) fn with<T>(&self, f: impl FnOnce(&mut Run<'a>) -> T) -> T {
        let mut g = lock(&self.run);
        f(&mut **g)
    }
}

/// Stops the pool's new items when a worker panics (a hook's panic, §9.4); the scope then panics on.
struct StopOnPanic<'s>(&'s AtomicBool);

impl Drop for StopOnPanic<'_> {
    fn drop(&mut self) {
        if std::thread::panicking() {
            self.0.store(true, Ordering::SeqCst);
        }
    }
}

/// The bytes of a remote file; `None` when it is gone. Checked against the listing's `md5Checksum` before anyone
/// commits them (§23.4, D-2796): a mismatch while Drive's entry is unchanged since the listing is retried once, then
/// stops the run (`Retrying`); bytes of a file changed on Drive since the listing are taken as they are (the record
/// keeps their own MD5, so the next run sees the change). Remote calls only: it holds none of the run's state.
pub(crate) fn fetch_bytes(e: &Engine, d: &DFile) -> R<Option<Vec<u8>>> {
    let remote = e.opts.remote.clone();
    let mut buf: Vec<u8> = Vec::new();
    for attempt in 0..2 {
        match call(e, || {
            buf.clear();
            remote.download(&d.id, &mut buf)
        })? {
            Ok(_) => {}
            Err(_) => return Ok(None),
        }
        let Some(want) = d.checksum.as_deref() else { return Ok(Some(buf)) };
        if md5_hex(&buf) == want {
            return Ok(Some(buf));
        }
        let id = d.id.clone();
        let now = match call(e, || remote.get(&id))? {
            Ok(x) => x,
            Err(_) => return Ok(None),
        };
        if now.trashed || now.checksum.as_deref() != Some(want) {
            // Changed on Drive since the listing: these are its newer bytes.
            return Ok(Some(buf));
        }
        if attempt == 1 {
            return Err(Stop::Status(SyncStatus::Retrying));
        }
    }
    Ok(None)
}

/// The remote folder for the vault folder `dir`, made with `create_folder()` when missing (§5.6). Missing folders are
/// made under `cx.folders`, one item at a time.
pub(crate) fn folder_for(cx: &Cx<'_, '_>, dir: &str) -> R<Option<RemoteId>> {
    if dir.is_empty() {
        return Ok(Some(cx.with(|r| r.pairing.folder_id.clone())));
    }
    if let Some(id) = cx.with(|r| r.dir_ids.get(&key(dir)).cloned()) {
        return Ok(Some(id));
    }
    let _one = lock(&cx.folders);
    make_folder(cx, dir)
}

fn make_folder(cx: &Cx<'_, '_>, dir: &str) -> R<Option<RemoteId>> {
    let (root, known, off) = cx.with(|r| (r.pairing.folder_id.clone(), r.dir_ids.get(&key(dir)).cloned(), r.full || !r.writes));
    if dir.is_empty() {
        return Ok(Some(root));
    }
    if let Some(id) = known {
        return Ok(Some(id));
    }
    if off {
        return Ok(None);
    }
    let Some(parent) = make_folder(cx, dir_of(dir))? else { return Ok(None) };
    let name = nfc(name_of(dir));
    let remote = cx.e.opts.remote.clone();
    match call(cx.e, || remote.create_folder(&parent, &name))? {
        Ok(e) => {
            let f = Folder { parent: Some(parent.clone()), name: e.name.clone(), created: e.created.clone() };
            cx.with(|r| {
                r.map.insert(e.id.clone(), f.clone());
                r.made.insert(e.id.clone(), f);
                r.dir_ids.insert(key(dir), e.id.clone());
            });
            Ok(Some(e.id))
        }
        Err(RemoteError::Full) => {
            cx.with(|r| r.full = true);
            Ok(None)
        }
        Err(RemoteError::NotFound) if parent == root => Err(Stop::Status(SyncStatus::FolderGone)),
        Err(_) => Ok(None),
    }
}

/// `create()` of `bytes` at the vault path `path`; the response's checksum must be the bytes' MD5 (FR-FMT-07 AC-42).
pub(crate) fn create_file(cx: &Cx<'_, '_>, path: &str, bytes: &[u8]) -> R<Option<DFile>> {
    if cx.with(|r| r.full) {
        return Ok(None);
    }
    let Some(parent) = folder_for(cx, dir_of(path))? else { return Ok(None) };
    let name = nfc(name_of(path));
    let root = cx.with(|r| r.pairing.folder_id.clone());
    let remote = cx.e.opts.remote.clone();
    let e = match call(cx.e, || remote.create(&parent, &name, bytes))? {
        Ok(e) => e,
        Err(RemoteError::Full) => {
            cx.with(|r| r.full = true);
            return Ok(None);
        }
        Err(RemoteError::NotFound) if parent == root => return Err(Stop::Status(SyncStatus::FolderGone)),
        Err(_) => return Ok(None),
    };
    hook(cx.e, HookPoint::AfterRemoteCreate(path))?;
    if e.checksum.as_deref() != Some(md5_hex(bytes).as_str()) {
        return Err(Stop::Status(SyncStatus::Retrying));
    }
    cx.with(|r| {
        r.t.creates += 1;
        r.uploaded = true;
        r.tick(path);
    });
    Ok(DFile::of(&e))
}

/// `update()` of `d` with the phone's `bytes` (read as `ver`), then the revisions check and the record (§5.6, §5.8).
pub(crate) fn update_file(cx: &Cx<'_, '_>, path: &str, d: &DFile, bytes: &[u8], ver: &FileVersion, prior: Option<&Record>, seen: Option<&str>) -> R<()> {
    if cx.with(|r| r.full) {
        return Ok(());
    }
    hook(cx.e, HookPoint::BeforeUpdate(path))?;
    let md5 = md5_hex(bytes);
    let remote = cx.e.opts.remote.clone();
    let mut got = None;
    for attempt in 0..2 {
        match call(cx.e, || remote.update(&d.id, bytes))? {
            Ok(e) if e.checksum.as_deref() == Some(md5.as_str()) => {
                got = Some(e);
                break;
            }
            Ok(_) if attempt == 0 => continue,
            Ok(_) => return Err(Stop::Status(SyncStatus::Retrying)),
            Err(RemoteError::Full) => {
                cx.with(|r| r.full = true);
                return Ok(());
            }
            Err(_) => return Ok(()),
        }
    }
    let Some(e) = got else { return Ok(()) };
    cx.with(|r| {
        r.t.updates += 1;
        r.uploaded = true;
        r.tick(path);
    });
    revisions_check(cx, path, &d.id, prior, &md5, seen)?;
    hook(cx.e, HookPoint::BeforeRecordSaved(path))?;
    let Some(nd) = DFile::of(&e) else { return Ok(()) };
    let rec = new_record(&nd, path, Some((&hex(&ver.hash), ver.mtime_ns)));
    cx.with(|r| r.put(path, rec))
}

/// One download (step 2): the transfer, then its local write and record. `Some(up)` when the path changed meanwhile
/// and a conflict copy now holds Drive's version: the phone's file is to be uploaded (D5 in the same run, FR-SYN-03
/// AC-46).
pub(crate) fn down(cx: &Cx<'_, '_>, a: Down) -> R<Option<Up>> {
    let Some(bytes) = fetch_bytes(cx.e, &a.d)? else { return Ok(None) };
    let mut d = a.d.clone();
    d.checksum = Some(md5_hex(&bytes));
    d.size = bytes.len() as u64;
    // The write and its record in one local part, so a kill never leaves several written files without their records
    // (the next run would download them again, FR-VLT-01 AC-31).
    let res = cx.with(|r| -> R<Result<(), (VaultError, Option<Record>)>> {
        r.t.downloads += 1;
        r.tick(&a.path);
        let v = match r.write_local(&a.path, &bytes, a.base.as_ref())? {
            Ok(v) => v,
            Err(VaultError::Conflict { disk }) if disk.same_content(&FileVersion::of(&bytes)) => disk,
            Err(e) => {
                let go = r.writes && r.mode != RunMode::UploadOnly;
                return Ok(Err((e, go.then(|| r.recs.get(&a.path).cloned()).flatten())));
            }
        };
        let rec = new_record(&d, &a.path, Some((&hex(&v.hash), v.mtime_ns)));
        r.put(&a.path, rec)?;
        r.wrote(vec![a.path.clone()]);
        if let Some(k) = a.row {
            r.add_row(k, &a.path, None);
        }
        Ok(Ok(()))
    })?;
    let Err((_, prior)) = res else { return Ok(None) };
    // The path changed meanwhile: D5 in the same run (FR-SYN-03 AC-46).
    let go = cx.with(|r| r.writes && r.mode != RunMode::UploadOnly);
    if go {
        let c = CopyAct { path: a.path.clone(), d: a.d.clone(), existing: None, bytes: Some(bytes) };
        if copy(cx, a.path.clone(), c)? {
            return Ok(Some(Up { path: a.path.clone(), kind: UpKind::Update(a.d.clone()), prior, row: None, seen: a.d.checksum.clone() }));
        }
    }
    Ok(None)
}

/// One upload (step 4): the phone's file read, then its `update()` or `create()`, then its record.
pub(crate) fn up(cx: &Cx<'_, '_>, u: Up) -> R<()> {
    let (bytes, ver) = match cx.vault.read(&u.path) {
        Ok(x) => x,
        Err(_) => return Ok(()),
    };
    hook(cx.e, HookPoint::AfterUploadRead(&u.path))?;
    match &u.kind {
        UpKind::Update(d) => update_file(cx, &u.path, d, &bytes, &ver, u.prior.as_ref(), u.seen.as_deref()),
        UpKind::Create { find } => {
            if cx.with(|r| r.full) {
                return Ok(());
            }
            if *find {
                if let Some(done) = find_first(cx, &u.path, &bytes, &ver)? {
                    if done {
                        return Ok(());
                    }
                }
            }
            let Some(df) = create_file(cx, &u.path, &bytes)? else { return Ok(()) };
            hook(cx.e, HookPoint::BeforeRecordSaved(&u.path))?;
            let rec = new_record(&df, &u.path, Some((&hex(&ver.hash), ver.mtime_ns)));
            cx.with(|r| {
                r.put(&u.path, rec)?;
                if let Some(k) = u.row {
                    r.add_row(k, &u.path, None);
                }
                Ok(())
            })
        }
    }
}

/// D11's `find()`: a remote file of that name with the same bytes is adopted; other bytes make it D14. `Some(true)`
/// when the path is done.
fn find_first(cx: &Cx<'_, '_>, path: &str, bytes: &[u8], ver: &FileVersion) -> R<Option<bool>> {
    let (folder, root) = cx.with(|r| (r.dir_ids.get(&key(dir_of(path))).cloned(), r.pairing.folder_id.clone()));
    let Some(folder) = folder else { return Ok(None) };
    let name = nfc(name_of(path));
    let remote = cx.e.opts.remote.clone();
    let found = match call(cx.e, || remote.find(&folder, &name))? {
        Ok(f) => f,
        Err(RemoteError::NotFound) if folder == root => return Err(Stop::Status(SyncStatus::FolderGone)),
        Err(_) => return Ok(None),
    };
    let (d, mode) = cx.with(|r| {
        let known: BTreeSet<RemoteId> = r.recs.values().map(|x| x.id.clone()).collect();
        (found.iter().filter(|e| !e.trashed && !known.contains(&e.id)).filter_map(DFile::of).next(), r.mode)
    });
    let Some(d) = d else { return Ok(None) };
    let md5 = md5_hex(bytes);
    if d.same(&md5, bytes.len() as u64) {
        let rec = new_record(&d, path, Some((&hex(&ver.hash), ver.mtime_ns)));
        cx.with(|r| r.put(path, rec))?;
        return Ok(Some(true));
    }
    if mode == RunMode::UploadOnly {
        return Ok(Some(true));
    }
    let c = CopyAct { path: path.to_string(), d: d.clone(), existing: None, bytes: None };
    if copy(cx, path.to_string(), c)? {
        let seen = d.checksum.clone();
        update_file(cx, path, &d, bytes, ver, None, seen.as_deref())?;
    }
    Ok(Some(true))
}
