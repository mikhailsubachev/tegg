// Slice AND-4's QA review (qa/reviews/and-4-sync-build.md; contract §23.3, §23.4; D-2796; TS-D2): three bugs found by
// the review, each with a failing regression test before its fix.
// (a) `Remove from this phone` deleted the vault while a run was going, so the run could read the files as deleted and
//     trash them on Drive: `Engine::retire` waits for the run, and later calls answer `NotPaired`.
// (b) `Engine::pending` read a failing listing as zero pending changes, so `Remove` could go ahead.
// (c) a `stat` error in the local scan read as a delete, so the run trashed the file on Drive.
// `bug_and4qa_<req-id>_…` names the review's findings; there is no tracker issue for them. Written from the contract
// only (D-61).
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Crash, Engine, EngineOptions, FetchError, HeldChoice, HookPoint, Hooks, Pairing, RemoteId, RemoteOp, RunMode, RunOutcome, SyncStatus};
use tegg_vault::{AppDirs, FileVersion, FsEntry, LocalFs, Vault, VaultFs};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const VYLET: &str = "Pages/Výlet.md";
const ROZ: &str = "Pages/Rozpočet výletu.md";
const MAPA: &str = "_attachments/mapa.png";

fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}
fn tree() -> BTreeMap<String, Vec<u8>> {
    let fx = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/vaults");
    let mut t = BTreeMap::new();
    t.insert(".tegg/vault.yml".to_string(), std::fs::read(fx.join("new-empty/.tegg/vault.yml")).unwrap_or_default());
    t.insert(VYLET.to_string(), "---\ntitle: Výlet\n---\nPlán cesty.\n".as_bytes().to_vec());
    t.insert(ROZ.to_string(), "---\ntitle: Rozpočet výletu\n---\nVlak 400 Kč.\n".as_bytes().to_vec());
    for i in 1..=5 {
        t.insert(format!("Pages/Poznámka {i}.md"), format!("Poznámka číslo {i}.\n").into_bytes());
    }
    t.insert(MAPA.to_string(), vec![7u8; 41_000]);
    t
}

/// Runs `f` at `HookPoint::Planned` (once armed).
#[derive(Default)]
struct PlannedHook {
    f: Mutex<Option<Box<dyn FnMut() + Send>>>,
}
impl Hooks for PlannedHook {
    fn at(&self, p: HookPoint<'_>) -> Result<(), Crash> {
        if p == HookPoint::Planned {
            if let Ok(mut g) = self.f.lock() {
                if let Some(f) = g.as_mut() {
                    f();
                }
            }
        }
        Ok(())
    }
}

struct Fx {
    _tmp: tempfile::TempDir,
    remote: Arc<MemRemote>,
    folder: RemoteId,
    root: PathBuf,
    dirs: AppDirs,
    hook: Arc<PlannedHook>,
    engine: Arc<Engine>,
    vault: Vault,
}

fn setup() -> Fx {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    for (p, b) in tree() {
        remote.put_path(&folder, &p, &b);
    }
    let tmp = tempfile::tempdir().expect("tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let dirs = AppDirs { root: files.clone() };
    let hook = Arc::new(PlannedHook::default());
    let engine = Arc::new(
        Engine::open(EngineOptions {
            remote: remote.clone(),
            state_dir: files.join("sync/0000000000000000"),
            clock: clock.clone(),
            tz: chrono_tz::Europe::Prague,
            hooks: Some(hook.clone()),
            report: None,
            progress: None,
            transfers: 1,
        })
        .expect("Engine::open"),
    );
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
        .expect("Engine::pair");
    assert_eq!(engine.first_run(&root, &dirs).outcome, RunOutcome::Settled, "setup: the first run settles");
    let vault = Vault::open(&root, &dirs).expect("Vault::open");
    remote.clear_log();
    Fx { _tmp: tmp, remote, folder, root, dirs, hook, engine, vault }
}
impl Fx {
    fn trashes(&self) -> usize {
        self.remote.log().iter().filter(|(op, _, _)| *op == RemoteOp::Trash).count()
    }
    fn live_on_drive(&self, path: &str) -> bool {
        self.remote.id_at(&self.folder, path).is_some_and(|id| !self.remote.entry(&id).trashed)
    }
}

/// A `LocalFs` whose listing, or whose `stat` of one path, fails on demand (contract §23.3, §23.4).
struct Faulty {
    inner: LocalFs,
    fail_list: std::sync::atomic::AtomicBool,
    fail_stat: Mutex<Option<String>>,
}
impl Faulty {
    fn new(root: &Path) -> Faulty {
        Faulty { inner: LocalFs::new(root), fail_list: std::sync::atomic::AtomicBool::new(false), fail_stat: Mutex::new(None) }
    }
    fn listing_fails(&self) -> bool {
        self.fail_list.load(std::sync::atomic::Ordering::SeqCst)
    }
    fn stat_fails(&self, path: &str) -> bool {
        self.fail_stat.lock().map(|g| g.as_deref().is_some_and(|p| nfc(p) == nfc(path.trim_start_matches('/')))).unwrap_or(false)
    }
}
fn io_err() -> std::io::Error {
    std::io::Error::other("the test's injected I/O error")
}
impl VaultFs for Faulty {
    fn list(&self) -> std::io::Result<Vec<FsEntry>> {
        if self.listing_fails() {
            return Err(io_err());
        }
        self.inner.list()
    }
    fn list_dir(&self, dir: &str) -> std::io::Result<Vec<FsEntry>> {
        if self.listing_fails() {
            return Err(io_err());
        }
        self.inner.list_dir(dir)
    }
    fn read(&self, path: &str) -> std::io::Result<(Vec<u8>, FileVersion)> {
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> std::io::Result<Option<FileVersion>> {
        self.inner.version(path)
    }
    fn replace(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.replace(path, bytes)
    }
    fn create_new(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.create_new(path, bytes)
    }
    fn rename_no_replace(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_no_replace(from, to)
    }
    fn rename_case(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_case(from, to)
    }
    fn create_dir_all(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_all(path)
    }
    fn remove_file(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_file(path)
    }
    fn remove_empty_dir(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_empty_dir(path)
    }
    fn is_placeholder(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_placeholder(path)
    }
    fn stat(&self, path: &str) -> std::io::Result<Option<(i128, u64)>> {
        if self.stat_fails(path) {
            return Err(io_err());
        }
        self.inner.stat(path)
    }
    fn changed_ns(&self, path: &str) -> std::io::Result<Option<i128>> {
        if self.stat_fails(path) {
            return Err(io_err());
        }
        self.inner.changed_ns(path)
    }
    fn write_temp_new(&self, path: &str, tag: &str, src: &mut dyn std::io::Read) -> std::io::Result<(String, FileVersion, u64)> {
        self.inner.write_temp_new(path, tag, src)
    }
    fn file_id(&self, path: &str) -> std::io::Result<Option<u64>> {
        self.inner.file_id(path)
    }
    fn replace_with(&self, path: &str, bytes: &[u8], before: &dyn Fn() -> std::io::Result<()>) -> std::io::Result<FileVersion> {
        self.inner.replace_with(path, bytes, before)
    }
    fn create_dir_new(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_new(path)
    }
    fn is_dir(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_dir(path)
    }
    fn nfd_name(&self, path: &str) -> std::io::Result<bool> {
        self.inner.nfd_name(path)
    }
    fn rename_over(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_over(from, to)
    }
}

fn faulty_vault(fx: &Fx) -> (Vault, Arc<Faulty>) {
    let f = Arc::new(Faulty::new(&fx.root));
    let v = Vault::open_with(Box::new(f.clone()), &fx.dirs).expect("Vault::open_with over the faulty LocalFs");
    (v, f)
}

// (a) §23.3: `retire` takes the run lock, so it returns only after a running run ends; later calls answer `NotPaired`.
#[test]
fn bug_and4qa_fr_set_01_retire_waits_for_a_running_run() {
    let fx = setup();
    fx.remote.edit(&fx.remote.id_at(&fx.folder, VYLET).expect("Výlet on Drive"), "---\ntitle: Výlet\n---\nPlán cesty autem.\n".as_bytes());
    let planned = Arc::new(AtomicBool::new(false));
    let p2 = planned.clone();
    *fx.hook.f.lock().expect("hook") = Some(Box::new(move || {
        if !p2.swap(true, Ordering::SeqCst) {
            std::thread::sleep(Duration::from_millis(500));
        }
    }));
    let (engine, root, dirs) = (fx.engine.clone(), fx.root.clone(), fx.dirs.clone());
    let run = std::thread::spawn(move || {
        let v = Vault::open(&root, &dirs).expect("Vault::open in the run's thread");
        let r = engine.run(&v, RunMode::Full);
        (r, Instant::now())
    });
    let t0 = Instant::now();
    while !planned.load(Ordering::SeqCst) && t0.elapsed() < Duration::from_secs(30) {
        std::thread::sleep(Duration::from_millis(5));
    }
    assert!(planned.load(Ordering::SeqCst), "setup: the run reached its plan");
    fx.engine.retire();
    let retired_at = Instant::now();
    // What `sync_remove_vault` does next: delete the vault's files.
    for i in 1..=5 {
        let _ = std::fs::remove_file(fx.root.join(format!("Pages/Poznámka {i}.md")));
    }
    let _ = std::fs::remove_file(fx.root.join(ROZ));
    let (r, ended_at) = run.join().expect("the run's thread");
    assert!(ended_at <= retired_at, "retire returned only after the running run ended (it ended {:?} after retire returned)", ended_at.saturating_duration_since(retired_at));
    assert!(matches!(r.outcome, RunOutcome::Settled | RunOutcome::Stopped(_)), "the running run ends: {r:?}");
    *fx.hook.f.lock().expect("hook") = None;
    // Later calls answer NotPaired at once and send nothing.
    let r = fx.engine.run(&fx.vault, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::NotPaired), "run after retire: NotPaired");
    assert_eq!(fx.engine.fetch(&fx.vault, MAPA, false), Err(FetchError::NotPaired), "fetch after retire: NotPaired");
    let r = fx.engine.resolve_held(&fx.vault, HeldChoice::Trash);
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::NotPaired), "resolve_held after retire: NotPaired");
    assert_eq!(fx.trashes(), 0, "zero trashes: the removed files are never trashed on Drive");
    for p in [ROZ, "Pages/Poznámka 1.md"] {
        assert!(fx.live_on_drive(p), "{p} stays live on Drive");
    }
}

// (b) §23.3: a failing listing is `Err`, never a pending count of zero.
#[test]
fn bug_and4qa_fr_set_01_pending_fails_when_the_listing_fails() {
    let fx = setup();
    let (v, f) = faulty_vault(&fx);
    assert_eq!(fx.engine.pending(&v).ok(), Some(0), "positive control: nothing pending");
    f.fail_list.store(true, Ordering::SeqCst);
    let r = fx.engine.pending(&v);
    assert!(r.is_err(), "Engine::pending is Err when the listing fails: {r:?}");
}

// (c) §23.4: a `stat` error in the local scan stops the run as an I/O error; the file isn't read as deleted.
#[test]
fn bug_and4qa_fr_syn_20_stat_error_stops_the_run() {
    let fx = setup();
    let (v, f) = faulty_vault(&fx);
    *f.fail_stat.lock().expect("fail_stat") = Some(VYLET.to_string());
    let r = fx.engine.run(&v, RunMode::Full);
    assert_ne!(r.outcome, RunOutcome::Settled, "the run stops: {r:?}");
    assert_eq!(fx.trashes(), 0, "zero trashes");
    assert!(fx.live_on_drive(VYLET), "Výlet stays live on Drive");
    assert!(fx.root.join(VYLET).exists(), "and on the phone");
    // Positive control: the same run without the error settles and trashes nothing.
    *f.fail_stat.lock().expect("fail_stat") = None;
    let r = fx.engine.run(&v, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "without the error the run settles: {r:?}");
    assert_eq!(fx.trashes(), 0, "still zero trashes");
}

// §23.4 (D-2796): a download whose Drive entry is unchanged since listing is checked against its `md5Checksum` before
// it is committed; a mismatch is retried once. `MemRemote::corrupt_next_download` serves other bytes once while the
// entry keeps the right checksum.
#[test]
fn bug_and4qa_fr_fmt_07_download_checked_against_md5() {
    let fx = setup();
    let mac = "---\ntitle: Výlet\n---\nPlán cesty z Macu: Šumava.\n".as_bytes().to_vec();
    let id = fx.remote.id_at(&fx.folder, VYLET).expect("Výlet on Drive");
    fx.remote.edit(&id, &mac);
    fx.remote.corrupt_next_download(&id);
    let mut bad = mac.clone();
    if let Some(x) = bad.last_mut() {
        *x ^= 0x55;
    }
    assert_ne!(bad, mac, "setup: the corrupted bytes differ");
    // Watch the file at its path while the run goes.
    let stop = Arc::new(AtomicBool::new(false));
    let (s2, path) = (stop.clone(), fx.root.join(VYLET));
    let bad2 = bad.clone();
    let watch = std::thread::spawn(move || {
        let mut seen_bad = false;
        while !s2.load(Ordering::SeqCst) {
            if std::fs::read(&path).ok().as_deref() == Some(bad2.as_slice()) {
                seen_bad = true;
            }
            std::thread::sleep(Duration::from_micros(200));
        }
        seen_bad
    });
    let r = fx.engine.run(&fx.vault, RunMode::Full);
    stop.store(true, Ordering::SeqCst);
    let seen_bad = watch.join().expect("the watcher");
    assert!(!seen_bad, "the file at its path never holds the corrupted bytes");
    assert_eq!(r.outcome, RunOutcome::Settled, "the run settles: {r:?}");
    let downloads = fx.remote.log().iter().filter(|(op, i, _)| *op == RemoteOp::Download && i.as_ref() == Some(&id)).count();
    assert_eq!(downloads, 2, "the download is retried once after the checksum mismatch");
    assert_eq!(std::fs::read(fx.root.join(VYLET)).ok(), Some(mac), "Výlet holds Drive's bytes");
}
