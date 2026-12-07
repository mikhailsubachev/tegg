//! 0.11.1, L4s (the sync suite on the Mac host): docs/acceptance/android-sync.md FR-SYN-20 AC-18 "Up to 4 transfers at
//! once" (D-2811), through docs/contracts/android-sync.md §24.2: `EngineOptions::transfers` (the shell passes 4), the
//! download stage and the upload stage run up to `transfers` items at once, every other step one at a time, and the
//! stages keep their order (Drive moves, downloads, copies, uploads, phone moves, trash, local deletes).
//!
//! The fake: `MemRemote::hold_transfers(true)` holds each download, create and update until `release_one()`;
//! `in_flight()` and `max_in_flight()` count them. A releaser thread lets one held transfer go as soon as 4 are in
//! flight, or when the count has not grown for a few milliseconds, so a run that may hold 4 at once does.
//! The test also wraps the fake in its own `Remote` (`Watch`) that records the start and the end of every call, in one
//! sequence with the engine's `AfterRename` hook, so the stages' order and the transfers in flight are seen from outside
//! the fake too.
//!
//! Red-test readings (reported as RT points): `max_in_flight()` counts since the last `hold_transfers(true)`;
//! `release_one()` with nothing held does nothing; "the same records" compares `state.json`'s records without the
//! fields that name a Drive id or a local time (`id`, `parent`, `mtime`), and "the same multiset of requests" compares
//! the fake's log as (op, the call's name or path, else the Drive path of its id); AC-6's cut is
//! `MemRemote::fail_from(k)` at a random call `k`, ended by `heal()`, as in ac_engine_prop.rs. The invariants after the
//! cut are AC-14's, restated here. No test touches the network (D-60). Written from the ACs and the contract only
//! (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{
    Account, ChangePage, Crash, Cursor, Engine, EngineOptions, HookPoint, Hooks, Pairing, Remote, RemoteEntry, RemoteError, RemoteId, RemoteOp, Revision, RunMode,
    RunOutcome,
};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const XFER: [RemoteOp; 7] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder, RemoteOp::DownloadRevision];
const HELD: [RemoteOp; 3] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update];

// ------------------------------------------------------------------------------------------------ the watch

#[derive(Clone, Debug, PartialEq, Eq)]
enum Ev {
    Start(RemoteOp),
    End(RemoteOp),
    Renamed(String),
}

#[derive(Default)]
struct Seq {
    evs: Mutex<Vec<Ev>>,
}
impl Seq {
    fn push(&self, e: Ev) {
        if let Ok(mut v) = self.evs.lock() {
            v.push(e);
        }
    }
    fn take(&self) -> Vec<Ev> {
        self.evs.lock().map(|mut v| std::mem::take(&mut *v)).unwrap_or_default()
    }
}

/// `MemRemote` behind a recorder of every call's start and end.
struct Watch {
    inner: Arc<MemRemote>,
    seq: Arc<Seq>,
}
impl Watch {
    fn call<T>(&self, op: RemoteOp, f: impl FnOnce() -> T) -> T {
        self.seq.push(Ev::Start(op));
        let r = f();
        self.seq.push(Ev::End(op));
        r
    }
}
impl Remote for Watch {
    fn account(&self) -> Result<Account, RemoteError> {
        self.call(RemoteOp::Account, || Remote::account(&*self.inner))
    }
    fn root(&self) -> Result<RemoteId, RemoteError> {
        self.call(RemoteOp::Root, || Remote::root(&*self.inner))
    }
    fn get(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::Get, || Remote::get(&*self.inner, id))
    }
    fn children(&self, folder: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.call(RemoteOp::Children, || Remote::children(&*self.inner, folder))
    }
    fn folders(&self, parent: &RemoteId) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.call(RemoteOp::Folders, || Remote::folders(&*self.inner, parent))
    }
    fn find(&self, folder: &RemoteId, name: &str) -> Result<Vec<RemoteEntry>, RemoteError> {
        self.call(RemoteOp::Find, || Remote::find(&*self.inner, folder, name))
    }
    fn start_cursor(&self) -> Result<Cursor, RemoteError> {
        self.call(RemoteOp::StartCursor, || Remote::start_cursor(&*self.inner))
    }
    fn changes(&self, cursor: &Cursor) -> Result<ChangePage, RemoteError> {
        self.call(RemoteOp::Changes, || Remote::changes(&*self.inner, cursor))
    }
    fn download(&self, id: &RemoteId, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        self.call(RemoteOp::Download, || Remote::download(&*self.inner, id, out))
    }
    fn create(&self, parent: &RemoteId, name: &str, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::Create, || Remote::create(&*self.inner, parent, name, bytes))
    }
    fn update(&self, id: &RemoteId, bytes: &[u8]) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::Update, || Remote::update(&*self.inner, id, bytes))
    }
    fn create_folder(&self, parent: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::CreateFolder, || Remote::create_folder(&*self.inner, parent, name))
    }
    fn move_to(&self, id: &RemoteId, from: &RemoteId, to: &RemoteId, name: &str) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::Move, || Remote::move_to(&*self.inner, id, from, to, name))
    }
    fn trash(&self, id: &RemoteId) -> Result<RemoteEntry, RemoteError> {
        self.call(RemoteOp::Trash, || Remote::trash(&*self.inner, id))
    }
    fn revisions(&self, id: &RemoteId) -> Result<Vec<Revision>, RemoteError> {
        self.call(RemoteOp::Revisions, || Remote::revisions(&*self.inner, id))
    }
    fn download_revision(&self, id: &RemoteId, rev: &str, out: &mut dyn std::io::Write) -> Result<u64, RemoteError> {
        self.call(RemoteOp::DownloadRevision, || Remote::download_revision(&*self.inner, id, rev, out))
    }
}

/// Records `AfterRename` (a download's or a conflict copy's local write ended) in the same sequence.
struct RenameHook {
    seq: Arc<Seq>,
}
impl Hooks for RenameHook {
    fn at(&self, p: HookPoint<'_>) -> Result<(), Crash> {
        if let HookPoint::AfterRename(path) = p {
            self.seq.push(Ev::Renamed(path.to_string()));
        }
        Ok(())
    }
}

/// The most calls of `ops` open at once in `evs`.
fn most_open(evs: &[Ev], ops: &[RemoteOp]) -> usize {
    let (mut open, mut most) = (0usize, 0usize);
    for e in evs {
        match e {
            Ev::Start(op) if ops.contains(op) => {
                open += 1;
                most = most.max(open);
            }
            Ev::End(op) if ops.contains(op) => open = open.saturating_sub(1),
            _ => {}
        }
    }
    most
}

// ------------------------------------------------------------------------------------------------ the world

const NAMES: [&str; 8] = ["Výlet", "Rozpočet", "Zápis", "Čtení", "Úkoly", "Nákup", "Léto", "Řeka"];
fn path_of(i: usize) -> String {
    format!("Pages/{}.md", NAMES[i % NAMES.len()])
}
fn body(i: usize, v: u32, side: &str) -> Vec<u8> {
    format!("{} – verze {v} ({side}).\n", NAMES[i % NAMES.len()]).into_bytes()
}
fn note_path(n: usize) -> String {
    format!("Pages/Poznámka {n:02}.md")
}
fn note(n: usize, side: &str) -> Vec<u8> {
    format!("# Poznámka {n:02}\n\nŽluťoučký kůň úpěl ďábelské ódy ({side}).\n").into_bytes()
}

fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn rec(base: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                rec(base, &p, out);
            } else {
                let rel = tegg_format::nfc(&p.strip_prefix(base).map(|r| r.to_string_lossy().into_owned()).unwrap_or_default());
                if !rel.ends_with(".tegg-tmp") {
                    out.insert(rel, std::fs::read(&p).unwrap_or_default());
                }
            }
        }
    }
    let mut t = BTreeMap::new();
    rec(root, root, &mut t);
    t
}
fn synced(p: &str) -> bool {
    p.starts_with(".tegg/") || p.ends_with(".md")
}

struct World {
    _tmp: tempfile::TempDir,
    remote: Arc<MemRemote>,
    seq: Arc<Seq>,
    folder: RemoteId,
    root: PathBuf,
    state: PathBuf,
    engine: Engine,
    vault: Vault,
    ids: BTreeSet<RemoteId>,
    /// Drive id → path, for the request multiset.
    paths: BTreeMap<RemoteId, String>,
    /// The most held transfers the releaser saw at once.
    seen_most: usize,
}

/// Drive holds `.tegg/vault.yml` and `start` notes `NAMES[0..start]`; the pairing's first run has settled.
fn world(transfers: usize, start: usize) -> Result<World, String> {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    remote.put_path(&folder, ".tegg/vault.yml", b"version: 1\ndefault-type: Quick Note\n");
    let mut ids = BTreeSet::new();
    for i in 0..start {
        ids.insert(remote.put_path(&folder, &path_of(i), &body(i, 0, "start")));
    }
    if remote.tree(&folder).len() != start + 1 {
        return Err(format!("setup: MemRemote holds the {} start files", start + 1));
    }
    let tmp = tempfile::tempdir().map_err(|e| format!("tempdir: {e}"))?;
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let seq = Arc::new(Seq::default());
    let engine = Engine::open(EngineOptions {
        remote: Arc::new(Watch { inner: remote.clone(), seq: seq.clone() }),
        state_dir: state.clone(),
        clock: clock.clone(),
        tz: chrono_tz::Europe::Prague,
        hooks: Some(Arc::new(RenameHook { seq: seq.clone() })),
        report: None,
        progress: None,
        transfers,
    })
    .map_err(|e| format!("Engine::open: {e}"))?;
    engine
        .pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder.clone(),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![tegg, my],
            paired_at: NOW.into(),
            first_run_done: false,
        })
        .map_err(|e| format!("pair: {e}"))?;
    let r = engine.first_run(&root, &dirs);
    if r.outcome != RunOutcome::Settled {
        return Err(format!("setup: the first run settles: {:?}", r.outcome));
    }
    let vault = Vault::open(&root, &dirs).map_err(|e| format!("Vault::open: {e:?}"))?;
    remote.clear_log();
    seq.take();
    Ok(World { _tmp: tmp, remote, seq, folder, root, state, engine, vault, ids, paths: BTreeMap::new(), seen_most: 0 })
}

impl World {
    fn note_paths(&mut self) {
        for p in self.remote.tree(&self.folder).into_keys() {
            for id in self.remote.ids_at(&self.folder, &p) {
                self.paths.entry(id).or_insert_with(|| p.clone());
            }
        }
    }
    /// One run with the fake holding every download and upload; a releaser lets them go (4 at once at most when the
    /// engine starts 4), and the run's calls are recorded. `cut`: the run's calls fail from call `k` on (AC-6).
    fn run_held(&mut self, cut: Option<usize>) -> (RunOutcome, Vec<Ev>) {
        self.note_paths();
        self.seq.take();
        if let Some(k) = cut {
            self.remote.fail_from(k, RemoteError::Offline);
        }
        self.remote.hold_transfers(true);
        let done = AtomicBool::new(false);
        let most = AtomicUsize::new(0);
        let remote = self.remote.clone();
        let outcome = std::thread::scope(|s| {
            s.spawn(|| release(&remote, &done, &most));
            let r = self.engine.run(&self.vault, RunMode::Full);
            done.store(true, Ordering::SeqCst);
            r.outcome
        });
        self.remote.hold_transfers(false);
        self.remote.heal();
        self.seen_most = self.seen_most.max(most.load(Ordering::SeqCst));
        self.note_paths();
        (outcome, self.seq.take())
    }
    fn run_plain(&mut self) -> RunOutcome {
        self.note_paths();
        let r = self.engine.run(&self.vault, RunMode::Full);
        self.note_paths();
        r.outcome
    }
    fn drive_live(&self) -> Vec<Vec<u8>> {
        self.remote.tree(&self.folder).into_iter().filter(|(p, _)| synced(p)).flat_map(|(_, v)| v).collect()
    }
    /// `state.json`'s records without the fields naming a Drive id or a local time.
    fn records(&self) -> BTreeMap<String, serde_json::Value> {
        let text = std::fs::read_to_string(self.state.join("state.json")).unwrap_or_default();
        let v: serde_json::Value = serde_json::from_str(&text).unwrap_or(serde_json::Value::Null);
        let mut out = BTreeMap::new();
        if let Some(recs) = v.get("records").and_then(|r| r.as_object()) {
            for (path, rec) in recs {
                let mut rec = rec.clone();
                if let Some(o) = rec.as_object_mut() {
                    for k in ["id", "parent", "mtime"] {
                        o.remove(k);
                    }
                }
                out.insert(tegg_format::nfc(path), rec);
            }
        }
        out
    }
    /// The fake's log as a multiset of (op, name or path, else the Drive path of the id).
    fn requests(&self) -> BTreeMap<String, usize> {
        let mut m = BTreeMap::new();
        for (op, id, name) in self.remote.log() {
            let what = name.map(|n| tegg_format::nfc(&n)).or_else(|| id.as_ref().and_then(|i| self.paths.get(i).cloned())).unwrap_or_else(|| "?".into());
            *m.entry(format!("{op:?} {what}")).or_insert(0) += 1;
        }
        m
    }
    fn everything_kept(&self) -> BTreeSet<Vec<u8>> {
        let mut all: BTreeSet<Vec<u8>> = local_tree(&self.root).into_values().collect();
        all.extend(self.remote.tree(&self.folder).into_values().flatten());
        all.extend(self.remote.trashed_bytes());
        for id in self.ids.iter().chain(self.paths.keys()) {
            all.extend(self.remote.revision_bytes(id));
        }
        all
    }
}

/// Lets held transfers go: at once when 4 are held, else when the count has stayed the same for 3 ms. Stops when the
/// run is done; after 120 s it stops holding, so a stuck fake can't hang the suite.
fn release(remote: &MemRemote, done: &AtomicBool, most: &AtomicUsize) {
    let t0 = Instant::now();
    let (mut last, mut since) = (0usize, Instant::now());
    while !done.load(Ordering::SeqCst) {
        if t0.elapsed() > Duration::from_secs(120) {
            remote.hold_transfers(false);
        }
        let n = remote.in_flight();
        most.fetch_max(n, Ordering::SeqCst);
        if n == 0 {
            last = 0;
            std::thread::sleep(Duration::from_micros(200));
            continue;
        }
        if n != last {
            last = n;
            since = Instant::now();
        }
        if n >= 4 || since.elapsed() >= Duration::from_millis(3) {
            remote.release_one();
            last = 0;
            since = Instant::now();
        }
        std::thread::sleep(Duration::from_micros(100));
    }
}

// ------------------------------------------------------------------------------------------------ 40 at a time

/// A world with the 40 notes `Poznámka 01…40` on both sides (settled), for transfers: 4.
fn forty() -> World {
    let mut w = match world(4, 4) {
        Ok(w) => w,
        Err(e) => {
            assert!(false, "{e}");
            unreachable!()
        }
    };
    let pages = w.remote.id_at(&w.folder, "Pages");
    assert!(pages.is_some(), "setup: Drive has Pages/");
    for n in 1..=40 {
        w.ids.insert(w.remote.put_path(&w.folder, &note_path(n), &note(n, "Drive")));
    }
    w
}

#[test]
fn fr_syn_20_ac18_four_transfers_at_once() {
    let mut w = forty();
    // 40 downloads (D12).
    w.remote.hold_transfers(true);
    let (out, evs) = w.run_held(None);
    let fake_most = w.remote.max_in_flight();
    assert_eq!(out, RunOutcome::Settled, "40 downloads: the run settles");
    let lt = local_tree(&w.root);
    for n in 1..=40 {
        assert_eq!(lt.get(&note_path(n)), Some(&note(n, "Drive")), "40 downloads: {} is on the phone with Drive's bytes", note_path(n));
    }
    let downloads = w.remote.log().iter().filter(|(op, _, _)| *op == RemoteOp::Download).count();
    assert_eq!(downloads, 40, "40 downloads: 40 download requests");
    assert_eq!(most_open(&evs, &[RemoteOp::Download]), 4, "40 downloads: at most 4 downloads in flight at any time, and 4 are reached (seen by the test's Remote)");
    assert_eq!(fake_most, 4, "40 downloads: MemRemote::max_in_flight() is 4");
    assert!(w.seen_most <= 4, "40 downloads: never more than 4 held at once ({})", w.seen_most);

    // 40 uploads (D2): the phone edits the 40 notes.
    for n in 1..=40 {
        let p = note_path(n);
        let base = w.vault.version(&p);
        assert!(matches!(base, Ok(Some(_))), "setup: {p} has a version");
        let r = w.vault.write(&p, &note(n, "telefon"), base.ok().flatten().as_ref());
        assert!(r.is_ok(), "setup: the phone saves {p}: {r:?}");
    }
    w.remote.clear_log();
    let (out, evs) = w.run_held(None);
    let fake_most = w.remote.max_in_flight();
    assert_eq!(out, RunOutcome::Settled, "40 uploads: the run settles");
    let updates = w.remote.log().iter().filter(|(op, _, _)| *op == RemoteOp::Update).count();
    assert_eq!(updates, 40, "40 uploads: 40 updates of the same Drive files");
    for n in 1..=40 {
        let id = w.remote.id_at(&w.folder, &note_path(n));
        assert_eq!(id.map(|i| w.remote.bytes(&i)), Some(note(n, "telefon")), "40 uploads: Drive holds the phone's {}", note_path(n));
    }
    assert_eq!(most_open(&evs, &[RemoteOp::Create, RemoteOp::Update]), 4, "40 uploads: at most 4 uploads in flight at any time, and 4 are reached");
    assert_eq!(fake_most, 4, "40 uploads: MemRemote::max_in_flight() is 4");

    // 40 updates from Drive (D3).
    for n in 1..=40 {
        let id = w.remote.id_at(&w.folder, &note_path(n));
        assert!(id.is_some(), "setup: Drive has {}", note_path(n));
        if let Some(id) = id {
            w.remote.edit(&id, &note(n, "Mac"));
        }
    }
    w.remote.clear_log();
    let (out, evs) = w.run_held(None);
    let fake_most = w.remote.max_in_flight();
    assert_eq!(out, RunOutcome::Settled, "40 updates: the run settles");
    let lt = local_tree(&w.root);
    for n in 1..=40 {
        assert_eq!(lt.get(&note_path(n)), Some(&note(n, "Mac")), "40 updates: {} has Drive's new bytes", note_path(n));
    }
    assert_eq!(most_open(&evs, &[RemoteOp::Download]), 4, "40 updates: at most 4 downloads in flight at any time, and 4 are reached");
    assert_eq!(fake_most, 4, "40 updates: MemRemote::max_in_flight() is 4");
}

// ------------------------------------------------------------------------------------------------ the stages' order

#[test]
fn fr_syn_20_ac18_stages_stay_in_order() {
    let mut w = match world(4, 8) {
        Ok(w) => w,
        Err(e) => {
            assert!(false, "{e}");
            unreachable!()
        }
    };
    // Downloads: 12 new notes on Drive (D12).
    for n in 1..=12 {
        w.ids.insert(w.remote.put_path(&w.folder, &note_path(n), &note(n, "Drive")));
    }
    // A conflict copy: both sides change Výlet (D5).
    let vylet = path_of(0);
    if let Some(id) = w.remote.id_at(&w.folder, &vylet) {
        w.remote.edit(&id, &body(0, 7, "Mac"));
    }
    let base = w.vault.version(&vylet).ok().flatten();
    assert!(w.vault.write(&vylet, &body(0, 8, "telefon"), base.as_ref()).is_ok(), "setup: the phone saves Výlet");
    // Uploads: the phone edits five notes (D2).
    for i in 1..=5 {
        let p = path_of(i);
        let base = w.vault.version(&p).ok().flatten();
        assert!(w.vault.write(&p, &body(i, 9, "telefon"), base.as_ref()).is_ok(), "setup: the phone saves {p}");
    }
    // A phone move: Léto to Archiv/ (the same bytes at another path).
    let leto = w.root.join(path_of(6));
    assert!(std::fs::create_dir_all(w.root.join("Archiv")).is_ok() && std::fs::rename(&leto, w.root.join("Archiv/Léto.md")).is_ok(), "setup: the phone moves Léto");
    // A trash: the phone deletes Řeka (D6).
    assert!(std::fs::remove_file(w.root.join(path_of(7))).is_ok(), "setup: the phone deletes Řeka");

    let (out, evs) = w.run_held(None);
    assert_eq!(out, RunOutcome::Settled, "the run settles");
    let first = |f: &dyn Fn(&Ev) -> bool| evs.iter().position(|e| f(e));
    let last = |f: &dyn Fn(&Ev) -> bool| evs.iter().rposition(|e| f(e));
    let is_start = |ops: &'static [RemoteOp]| move |e: &Ev| matches!(e, Ev::Start(op) if ops.contains(op));
    let is_end = |ops: &'static [RemoteOp]| move |e: &Ev| matches!(e, Ev::End(op) if ops.contains(op));
    const DL: &[RemoteOp] = &[RemoteOp::Download];
    const UP: &[RemoteOp] = &[RemoteOp::Create, RemoteOp::Update];
    const UP_MOVE: &[RemoteOp] = &[RemoteOp::Create, RemoteOp::Update, RemoteOp::Move];
    const TRASH: &[RemoteOp] = &[RemoteOp::Trash];
    assert_eq!(most_open(&evs, DL), 4, "setup: the download stage has 4 in flight at once");
    let count = |op: RemoteOp| evs.iter().filter(|e| **e == Ev::Start(op)).count();
    assert!(count(RemoteOp::Download) >= 13, "setup: 12 downloads and the conflict copy's ({} downloads)", count(RemoteOp::Download));
    assert!(count(RemoteOp::Update) >= 6 && count(RemoteOp::Create) >= 1, "setup: uploads, the conflict copy's create among them");
    assert!(count(RemoteOp::Move) >= 1 && count(RemoteOp::Trash) >= 1, "setup: a phone move and a trash");

    let first_up = first(&is_start(UP));
    let last_dl_end = last(&is_end(DL));
    let last_rename = last(&|e: &Ev| matches!(e, Ev::Renamed(_)));
    assert!(last_dl_end < first_up, "no upload starts before the last download has ended (last download end {last_dl_end:?}, first upload start {first_up:?})");
    assert!(last_rename < first_up, "no upload starts before the last download's or conflict copy's local write has ended (last rename {last_rename:?}, first upload start {first_up:?})");
    let renamed: BTreeSet<String> = evs.iter().filter_map(|e| if let Ev::Renamed(p) = e { Some(tegg_format::nfc(p)) } else { None }).collect();
    assert!(renamed.iter().any(|p| p.contains(" (conflict ")), "setup: the conflict copy's write is seen ({renamed:?})");
    let first_trash = first(&is_start(TRASH));
    let last_up_end = last(&is_end(UP_MOVE));
    assert!(last_up_end < first_trash, "no trash starts before the last upload and phone move have ended (last end {last_up_end:?}, first trash {first_trash:?})");
}

// ------------------------------------------------------------------------------------------------ 1 and 4 agree

struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
}

#[derive(Clone, Debug)]
enum Op {
    PhoneCreate(usize, u32),
    PhoneEdit(usize, u32),
    PhoneTrash(usize),
    PhoneDelete(usize),
    PhoneMove(usize),
    DriveCreate(usize, u32),
    DriveEdit(usize, u32),
    DriveTrash(usize),
    DriveMove(usize),
    MacSaveB(usize, u32),
    MacRename(usize, u32),
    DriveDuplicate(usize, u32),
    /// 8 new notes on Drive and 8 phone edits of earlier bulk notes, so a run has more than 4 transfers per stage.
    Bulk(u32),
    Run,
    CutRun(usize),
}

/// `dups`: whether a history may hold a second Drive file with the same name (its name on the phone may follow the
/// order downloads end in, so the 1-vs-4 comparison leaves it out).
fn history(rng: &mut Rng, cuts: bool, dups: bool) -> Vec<Op> {
    let mut out = vec![Op::Bulk(rng.next() as u32 % 1000)];
    let mut left = 3 + rng.below(12);
    while left > 0 {
        left -= 1;
        let i = rng.below(NAMES.len());
        let v = rng.next() as u32 % 1000;
        out.push(match rng.below(if dups { 12 } else { 11 }) {
            0 => Op::PhoneCreate(i, v),
            1 => Op::PhoneEdit(i, v),
            2 => Op::PhoneTrash(i),
            3 => Op::PhoneDelete(i),
            4 => Op::PhoneMove(i),
            5 => Op::DriveCreate(i, v),
            6 => Op::DriveEdit(i, v),
            7 => Op::DriveTrash(i),
            8 => Op::DriveMove(i),
            9 => Op::MacSaveB(i, v),
            10 => Op::MacRename(i, v),
            _ => Op::DriveDuplicate(i, v),
        });
        match rng.below(5) {
            0 => out.push(Op::Run),
            1 if cuts => out.push(Op::CutRun(1 + rng.below(40))),
            _ => {}
        }
        if rng.below(10) == 0 {
            out.push(Op::Bulk(rng.next() as u32 % 1000));
        }
    }
    out
}

impl World {
    fn apply(&mut self, op: &Op) {
        let r = self.remote.clone();
        let f = self.folder.clone();
        match op {
            Op::PhoneCreate(i, v) => {
                let p = path_of(*i);
                if !self.root.join(&p).exists() {
                    let _ = self.vault.create_exact(&p, &body(*i, *v, "telefon"));
                }
            }
            Op::PhoneEdit(i, v) => {
                let p = path_of(*i);
                if let Ok(Some(base)) = self.vault.version(&p) {
                    let _ = self.vault.write(&p, &body(*i, *v, "telefon"), Some(&base));
                }
            }
            Op::PhoneTrash(i) => {
                let _ = self.vault.trash(&path_of(*i));
            }
            Op::PhoneDelete(i) => {
                let _ = std::fs::remove_file(self.root.join(path_of(*i)));
            }
            Op::PhoneMove(i) => {
                let from = self.root.join(path_of(*i));
                let to_dir = self.root.join("Archiv");
                let to = to_dir.join(format!("{}.md", NAMES[*i % NAMES.len()]));
                if from.exists() && !to.exists() {
                    let _ = std::fs::create_dir_all(&to_dir);
                    let _ = std::fs::rename(from, to);
                }
            }
            Op::DriveCreate(i, v) => {
                if r.id_at(&f, &path_of(*i)).is_none() {
                    self.ids.insert(r.put_path(&f, &path_of(*i), &body(*i, *v, "Mac")));
                }
            }
            Op::DriveEdit(i, v) => {
                if let Some(id) = r.id_at(&f, &path_of(*i)) {
                    r.edit(&id, &body(*i, *v, "Mac"));
                }
            }
            Op::DriveTrash(i) => {
                if let Some(id) = r.id_at(&f, &path_of(*i)) {
                    r.trash(&id);
                }
            }
            Op::DriveMove(i) => {
                if let Some(id) = r.id_at(&f, &path_of(*i)) {
                    let archiv = r.id_at(&f, "Archiv").unwrap_or_else(|| r.mkdir(&f, "Archiv"));
                    if r.id_at(&f, &format!("Archiv/{}.md", NAMES[*i % NAMES.len()])).is_none() {
                        r.mv(&id, &archiv, &format!("{}.md", NAMES[*i % NAMES.len()]));
                    }
                }
            }
            Op::MacSaveB(i, v) => {
                if let (Some(id), Some(pages)) = (r.id_at(&f, &path_of(*i)), r.id_at(&f, "Pages")) {
                    r.trash(&id);
                    self.ids.insert(r.put(&pages, &format!("{}.md", NAMES[*i % NAMES.len()]), &body(*i, *v, "Mac")));
                }
            }
            Op::MacRename(i, v) => {
                if let (Some(id), Some(pages)) = (r.id_at(&f, &path_of(*i)), r.id_at(&f, "Pages")) {
                    let to = format!("{} {v}.md", NAMES[*i % NAMES.len()]);
                    if r.id_at(&f, &format!("Pages/{to}")).is_none() {
                        let b = r.bytes(&id);
                        self.ids.insert(r.put(&pages, &to, &b));
                        r.trash(&id);
                    }
                }
            }
            Op::DriveDuplicate(i, v) => {
                if let (Some(_), Some(pages)) = (r.id_at(&f, &path_of(*i)), r.id_at(&f, "Pages")) {
                    self.ids.insert(r.put(&pages, &format!("{}.md", NAMES[*i % NAMES.len()]), &body(*i, *v, "duplikát")));
                }
            }
            Op::Bulk(v) => {
                for n in 0..8 {
                    let p = format!("Pages/Hromada {v} {n:02}.md");
                    if r.id_at(&f, &p).is_none() {
                        self.ids.insert(r.put_path(&f, &p, format!("Hromada {v}, poznámka {n} – Žluťoučký kůň.\n").as_bytes()));
                    }
                }
                for (k, p) in local_tree(&self.root).into_keys().filter(|p| p.starts_with("Pages/Hromada ")).take(8).enumerate() {
                    if let Ok(Some(base)) = self.vault.version(&p) {
                        let _ = self.vault.write(&p, format!("Upraveno na telefonu {v} {k}: ěščřžýáíé.\n").as_bytes(), Some(&base));
                    }
                }
            }
            Op::Run | Op::CutRun(_) => {}
        }
    }
}

/// Runs `ops` with `transfers` (held and released when 4); every run ends uncut. Returns the world.
fn replay(ops: &[Op], transfers: usize) -> Result<World, String> {
    let mut w = world(transfers, 4)?;
    for (n, op) in ops.iter().enumerate() {
        w.apply(op);
        if matches!(op, Op::Run) {
            let (out, _) = w.run_held(None);
            if out != RunOutcome::Settled {
                return Err(format!("step {n}: the run doesn't settle: {out:?}"));
            }
        }
    }
    let (out, _) = w.run_held(None);
    if out != RunOutcome::Settled {
        return Err(format!("the last run doesn't settle: {out:?}"));
    }
    Ok(w)
}

#[test]
fn fr_syn_20_ac18_one_and_four_end_the_same() {
    let mut rng = Rng::new(20_261_207);
    let mut most = 0usize;
    let mut diffs = Vec::new();
    for case in 0..20 {
        let ops = history(&mut rng, false, false);
        let one = replay(&ops, 1);
        let four = replay(&ops, 4);
        let (one, four) = match (one, four) {
            (Ok(a), Ok(b)) => (a, b),
            (a, b) => {
                diffs.push(format!("case {case}: transfers 1: {:?}; transfers 4: {:?}; history {ops:?}", a.err(), b.err()));
                continue;
            }
        };
        most = most.max(four.seen_most).max(four.remote.max_in_flight());
        if local_tree(&one.root) != local_tree(&four.root) {
            diffs.push(format!("case {case}: the vault bytes differ; history {ops:?}"));
        }
        if one.records() != four.records() {
            diffs.push(format!("case {case}: the records differ; history {ops:?}"));
        }
        if one.requests() != four.requests() {
            diffs.push(format!("case {case}: the requests differ:\n  1: {:?}\n  4: {:?}", one.requests(), four.requests()));
        }
    }
    assert_eq!(most, 4, "setup: with transfers: 4 the fake held 4 transfers at once in some run");
    assert!(diffs.is_empty(), "transfers: 4 and transfers: 1 end the same:\n{}", diffs.join("\n"));
}

// ------------------------------------------------------------------------------------------------ cut with 4 in flight

/// AC-14's invariants after one more uncut run: nothing that was the content of a path when an uncut run started is
/// lost, both sides hold the same synced files, and one more run makes zero transfers.
fn cut_case(ops: &[Op]) -> Result<usize, String> {
    let mut w = world(4, 4)?;
    let mut seen: BTreeSet<Vec<u8>> = BTreeSet::new();
    let mut most = 0usize;
    for (n, op) in ops.iter().enumerate() {
        w.apply(op);
        let cut = match op {
            Op::Run => None,
            Op::CutRun(k) => Some(*k),
            _ => continue,
        };
        if cut.is_none() {
            seen.extend(local_tree(&w.root).into_values());
            seen.extend(w.remote.tree(&w.folder).into_values().flatten());
        }
        let (out, evs) = w.run_held(cut);
        most = most.max(most_open(&evs, &HELD));
        if cut.is_none() && out != RunOutcome::Settled {
            return Err(format!("step {n}: an uncut run doesn't settle: {out:?}"));
        }
    }
    seen.extend(local_tree(&w.root).into_values());
    seen.extend(w.remote.tree(&w.folder).into_values().flatten());
    let (out, _) = w.run_held(None);
    if out != RunOutcome::Settled {
        return Err(format!("the last run doesn't settle: {out:?}"));
    }
    let kept = w.everything_kept();
    for b in &seen {
        if !kept.contains(b) {
            return Err(format!("lost: {:?}", String::from_utf8_lossy(b)));
        }
    }
    let mut l: Vec<Vec<u8>> = local_tree(&w.root).into_iter().filter(|(p, _)| synced(p)).map(|(_, b)| b).collect();
    let mut d = w.drive_live();
    l.sort();
    d.sort();
    if l != d {
        return Err(format!("the sides differ: {} files on the phone, {} on Drive", l.len(), d.len()));
    }
    w.remote.clear_log();
    let out = w.run_plain();
    let x: Vec<_> = w.remote.log().into_iter().filter(|(op, _, _)| XFER.contains(op)).collect();
    if out != RunOutcome::Settled || !x.is_empty() {
        return Err(format!("one more run makes transfers: {x:?}"));
    }
    Ok(most)
}

#[test]
fn fr_syn_20_ac18_cut_with_four_in_flight_loses_nothing() {
    let extra: u64 = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or(20_261_208);
    println!("seed = {extra}, transfers = 4");
    let mut rng = Rng::new(extra);
    let mut most = 0usize;
    let mut failures = Vec::new();
    for case in 0..200 {
        let ops = history(&mut rng, true, true);
        match cut_case(&ops) {
            Ok(m) => most = most.max(m),
            Err(why) => {
                failures.push(format!("seed = {extra}, case {case}: {why}\n  history: {ops:?}"));
                break;
            }
        }
    }
    assert_eq!(most, 4, "setup: some run had 4 transfers in flight at once (the cut falls with 4 in flight)");
    assert!(failures.is_empty(), "FR-SYN-20 AC-18, a run cut with 4 in flight:\n{}", failures.join("\n"));
}
