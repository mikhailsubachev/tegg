//! FR-VLT-03 AC-9, AC-10 after 0.11.1, L4s (the sync suite on the Mac host): docs/acceptance/android-sync.md through
//! docs/contracts/android-sync.md §25 (D-2819, D-2820).
//! - AC-9: files only on Google Drive aren't online-only. `SyncedFs::is_on_demand` marks them; the phone's core,
//!   opened with `Core::open_on` over the engine's overlay (as the shell does), lists them as skipped placeholders
//!   (AC-2, AC-6) but `Core::placeholder_notes` (the banner's count) is empty, also after one is downloaded.
//! - AC-10: iCloud stubs on Drive. A run never transfers them; `Engine::icloud_stubs` lists the notes they stand for,
//!   saved in `stubs.json` in the state folder and loaded at `Engine::open`; an `UploadOnly` run keeps the last list.
//!
//! The setup is ac_engine.rs's: the engine runs against `MemRemote` and a temporary vault folder made by the pairing's
//! first run from the overlay `tests/fixtures/vaults/sync/` on `shell/` + `new-empty/.tegg/` (§14.1), seeded into
//! "Drive" at `My Drive/Tegg/sync`; `_attachments/mapa.png` stays on Drive only. Red-test readings (reported):
//! AC-9's `PDFs/plán.pdf` is a file at that path (a PDF outside `_attachments/`, On demand by RA20); a stub replaced
//! on Drive is the stub trashed and the note created; "zero transfers" uses ac_engine.rs's list of transfer ops.
//! No test touches the network or a Google account (D-60, D-62). Written from the ACs and the contract only (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tegg_core::{Core, CoreOptions};
use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Engine, EngineOptions, Pairing, RemoteId, RemoteOp, RunMode, RunOutcome, RunReport};
use tegg_vault::{AppDirs, FileVersion, FsEntry, LocalFs, Vault, VaultFs};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;
const VYLET: &str = "Pages/Výlet.md";
const MAPA: &str = "_attachments/mapa.png";
const XFER: [RemoteOp; 7] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder, RemoteOp::DownloadRevision];

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} failed: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

// ------------------------------------------------------------------------------------------------ fixtures

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}
fn walk(dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
    fn rec(base: &Path, dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            let rel = nfc(&p.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default());
            if p.is_dir() {
                rec(base, &p, prefix, skip_root, out);
            } else if !(dir == base && skip_root.contains(&rel.as_str())) {
                out.insert(format!("{prefix}{rel}"), std::fs::read(&p).unwrap_or_default());
            }
        }
    }
    rec(dir, dir, prefix, skip_root, out);
}
/// `shell/` + `new-empty/.tegg/` + `sync/` (§14.1), NFC paths, without the overlay's README and generator.
fn fixture_tree() -> BTreeMap<String, Vec<u8>> {
    let fx = repo().join("tests/fixtures/vaults");
    let mut t = BTreeMap::new();
    walk(&fx.join("shell"), "", &[], &mut t);
    walk(&fx.join("new-empty/.tegg"), ".tegg/", &[], &mut t);
    walk(&fx.join("sync"), "", &["README.md", "make-media.mjs"], &mut t);
    assert!(t.contains_key(VYLET) && t.contains_key(MAPA) && t.contains_key(".tegg/vault.yml"), "setup: the sync fixture loads ({} files)", t.len());
    t
}
/// Every file under `root` (NFC paths), without the vault's temp files.
fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut t = BTreeMap::new();
    walk(root, "", &[], &mut t);
    t.retain(|p, _| !p.ends_with(".tegg-tmp"));
    t
}

// ------------------------------------------------------------------------------------------------ the setup

struct Fx {
    _tmp: tempfile::TempDir,
    clock: Arc<FakeClock>,
    remote: Arc<MemRemote>,
    folder: RemoteId,
    root: PathBuf,
    dirs: AppDirs,
    state: PathBuf,
    engine: Arc<Engine>,
    vault: Vault,
}

fn open_engine(remote: &Arc<MemRemote>, clock: &Arc<FakeClock>, state: &Path) -> Arc<Engine> {
    let opts = EngineOptions { remote: remote.clone(), state_dir: state.to_path_buf(), clock: clock.clone(), tz: PRAGUE, hooks: None, report: None, progress: None, transfers: 1 };
    Arc::new(ok!(Engine::open(opts), "Engine::open"))
}

/// Drive holds `tree` at `My Drive/Tegg/sync`; `before` changes Drive before the pairing's first run.
fn setup_with(tree: &BTreeMap<String, Vec<u8>>, before: impl FnOnce(&MemRemote, &RemoteId)) -> Fx {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    for (p, b) in tree {
        remote.put_path(&folder, p, b);
    }
    before(&remote, &folder);
    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let engine = open_engine(&remote, &clock, &state);
    ok!(
        engine.pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder.clone(),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![tegg.clone(), my.clone()],
            paired_at: NOW.into(),
            first_run_done: false,
        }),
        "Engine::pair"
    );
    let first = engine.first_run(&root, &dirs);
    assert_eq!(first.outcome, RunOutcome::Settled, "setup: the pairing's first run settles: {first:?}");
    let vault = ok!(Vault::open(&root, &dirs), "Vault::open of the synced folder");
    remote.clear_log();
    Fx { _tmp: tmp, clock, remote, folder, root, dirs, state, engine, vault }
}

impl Fx {
    fn settle(&self, what: &str) -> RunReport {
        let r = self.engine.run(&self.vault, RunMode::Full);
        assert_eq!(r.outcome, RunOutcome::Settled, "{what}: the run settles: {r:?}");
        r
    }
    fn reopen(&mut self) {
        self.engine = open_engine(&self.remote, &self.clock, &self.state);
    }
    fn local(&self, path: &str) -> Option<Vec<u8>> {
        std::fs::read(self.root.join(path)).ok()
    }
    fn exists(&self, path: &str) -> bool {
        self.root.join(path).exists()
    }
    fn log(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        self.remote.log()
    }
}


/// A `VaultFs` over the engine's overlay that records every path whose content is read (`read`, `version`) and forwards
/// everything else, `is_on_demand` included (contract §25.1).
struct ReadLog<T: VaultFs> {
    inner: T,
    reads: Mutex<Vec<String>>,
}
impl<T: VaultFs> ReadLog<T> {
    fn reads(&self) -> Vec<String> {
        self.reads.lock().map(|r| r.clone()).unwrap_or_default()
    }
    fn note(&self, p: &str) {
        if let Ok(mut r) = self.reads.lock() {
            r.push(p.to_string());
        }
    }
}
impl<T: VaultFs> VaultFs for ReadLog<T> {
    fn list(&self) -> std::io::Result<Vec<FsEntry>> {
        self.inner.list()
    }
    fn list_dir(&self, dir: &str) -> std::io::Result<Vec<FsEntry>> {
        self.inner.list_dir(dir)
    }
    fn read(&self, path: &str) -> std::io::Result<(Vec<u8>, FileVersion)> {
        self.note(path);
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> std::io::Result<Option<FileVersion>> {
        self.note(path);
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
    fn is_on_demand(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_on_demand(path)
    }
    fn stat(&self, path: &str) -> std::io::Result<Option<(i128, u64)>> {
        self.inner.stat(path)
    }
    fn changed_ns(&self, path: &str) -> std::io::Result<Option<i128>> {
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

/// The phone's core over the engine's overlay (`Core::open_on`, no bulk jobs as on Android), indexed.
fn overlay_core(fx: &Fx) -> (Core, Arc<ReadLog<tegg_sync::SyncedFs>>) {
    let fs = Arc::new(ReadLog { inner: fx.engine.overlay(LocalFs::new(&fx.root)), reads: Mutex::new(Vec::new()) });
    let core = ok!(
        Core::open_on(&fx.root, fs.clone(), &fx.dirs, CoreOptions { watch: false, sync: None }, tegg_core::OpenExtras { bulk_jobs: false }),
        "Core::open_on the engine's overlay"
    );
    assert!(core.wait_idle(Duration::from_secs(60)), "index built");
    (core, fs)
}
fn placeholder_events(core: &Core) -> Vec<usize> {
    let rx = core.events();
    let mut out = Vec::new();
    while let Ok(e) = rx.recv_timeout(Duration::from_millis(200)) {
        if let tegg_core::CoreEvent::Placeholders { count } = e {
            out.push(count);
        }
    }
    out
}

#[test]
fn fr_vlt_03_ac9_drive_only_files_are_not_online_only() {
    const JPG: &str = "_attachments/výlet.jpg";
    const PDF: &str = "PDFs/plán.pdf";
    const FOTKY: &str = "Pages/Fotky z výletu.md";
    let fx = setup_with(&fixture_tree(), |r, folder| {
        r.put_path(folder, JPG, &[0xFFu8, 0xD8, 0xFF, 0xE0, 0, 0x10, b'J', b'F', b'I', b'F', 0]);
        r.put_path(folder, PDF, b"%PDF-1.4\n% Pl\xc3\xa1n cesty\n%%EOF\n");
        r.put_path(folder, FOTKY, "---\nid: 01JBAN4000000000000000S090\ntype: page\ntitle: Fotky z výletu\n---\n![[výlet.jpg]]\n\nPlán: [[plán.pdf]]\n".as_bytes());
    });
    let three = [MAPA, JPG, PDF];
    // Positive controls: the three are only on Drive, with no stubs; Settings › Sync's `3 attachments not downloaded`.
    for p in three {
        assert!(!fx.exists(p), "setup: {p} isn't on the phone");
    }
    assert!(!local_tree(&fx.root).keys().any(|p| p.ends_with(".icloud")), "setup: no stubs on the phone");
    let remote_only: BTreeSet<String> = fx.engine.remote_only().into_iter().map(|r| r.path).collect();
    assert_eq!(remote_only, three.iter().map(|s| s.to_string()).collect::<BTreeSet<_>>(), "the sync state lists the three (`3 attachments not downloaded`)");
    assert_eq!(fx.engine.icloud_stubs(), Vec::<String>::new(), "no stubs on Drive");

    // §25.1: the overlay marks them as on demand.
    let overlay = fx.engine.overlay(LocalFs::new(&fx.root));
    for p in three {
        assert!(ok!(overlay.is_placeholder(p), format!("is_placeholder {p}")), "positive control: {p} is a placeholder for reading");
        assert!(ok!(overlay.is_on_demand(p), format!("is_on_demand {p}")), "{p} is a Drive-only file (is_on_demand)");
    }
    assert!(!ok!(overlay.is_on_demand(VYLET), "is_on_demand Výlet"), "a file on the phone isn't on demand");

    // §25.2: opening the vault on the overlay reports 0 for the banner.
    {
        let (core, fs) = overlay_core(&fx);
        let listed: BTreeSet<String> = core.placeholders().into_iter().collect();
        for p in three {
            assert!(listed.contains(p), "AC-2/AC-6: {p} is still a skipped placeholder: {listed:?}");
        }
        assert_eq!(core.placeholder_notes(), Vec::<String>::new(), "the banner counts no Drive-only file (VaultInfo.placeholders is 0)");
        assert_eq!(placeholder_events(&core), Vec::<usize>::new(), "CoreEvent::Placeholders isn't sent for 0");
        let reads = fs.reads();
        assert!(reads.iter().any(|r| r == VYLET), "positive control: notes are read: {reads:?}");
        assert!(!reads.iter().any(|r| three.contains(&r.as_str())), "the indexer never reads the three (AC-6): {reads:?}");
        let broken: Vec<String> = core.broken_links().groups.iter().map(|g| g.key.clone()).collect();
        assert!(!broken.iter().any(|k| k.contains("mapa") || k.contains("výlet.jpg") || k.contains("plán")), "their links resolve (not on Broken links): {broken:?}");
    }

    // After mapa.png is downloaded, the banner stays at 0.
    ok!(fx.engine.fetch(&fx.vault, MAPA, false), "fetch mapa.png");
    assert!(fx.exists(MAPA), "mapa.png is on the phone");
    let (core, _fs) = overlay_core(&fx);
    let listed: BTreeSet<String> = core.placeholders().into_iter().collect();
    assert_eq!(listed, [JPG, PDF].iter().map(|s| s.to_string()).collect::<BTreeSet<_>>(), "two placeholders are left");
    assert_eq!(core.placeholder_notes(), Vec::<String>::new(), "after the download the banner still counts 0");
}

fn stubs_json(fx: &Fx) -> Option<Vec<String>> {
    let b = std::fs::read(fx.state.join("stubs.json")).ok()?;
    let v: serde_json::Value = serde_json::from_slice(&b).ok()?;
    Some(v.as_array()?.iter().filter_map(|x| x.as_str().map(String::from)).collect())
}

#[test]
fn fr_vlt_03_ac10_icloud_stubs_on_drive() {
    const HORSKA: &str = "Pages/.Horská chata.md.icloud";
    const NAPAD: &str = "Quick Notes/.Nápad.md.icloud";
    const MAPA_STUB: &str = "_attachments/.mapa.png.icloud";
    const STARA: &str = ".trash/Pages/.Stará.md.icloud";
    const NAPAD_MD: &str = "Quick Notes/Nápad.md";
    let stubs = [HORSKA, NAPAD, MAPA_STUB, STARA];
    let ids = Arc::new(Mutex::new(BTreeMap::<String, RemoteId>::new()));
    let ids2 = ids.clone();
    let mut fx = setup_with(&fixture_tree(), move |r, folder| {
        let mut g = ids2.lock().map(|g| g.clone()).unwrap_or_default();
        for p in [HORSKA, NAPAD, MAPA_STUB, STARA] {
            g.insert(p.to_string(), r.put_path(folder, p, b"bplist00\x00\x01iCloud stub"));
        }
        if let Ok(mut w) = ids2.lock() {
            *w = g;
        }
    });
    let ids: BTreeMap<String, RemoteId> = ids.lock().map(|g| g.clone()).unwrap_or_default();
    assert_eq!(ids.len(), 4, "setup: four stubs on Drive");
    let stub_ids: Vec<RemoteId> = ids.values().cloned().collect();
    let touches_a_stub = |log: &[(RemoteOp, Option<RemoteId>, Option<String>)]| -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        log.iter().filter(|(op, id, n)| XFER.contains(op) && (id.as_ref().is_some_and(|i| stub_ids.contains(i)) || n.as_deref().is_some_and(|n| n.ends_with(".icloud")))).cloned().collect()
    };

    // A run transfers nothing for them, and no file for them exists on the phone.
    fx.settle("a run with four stubs on Drive");
    assert_eq!(touches_a_stub(&fx.log()), vec![], "no download, upload or trash for any stub");
    let local = local_tree(&fx.root);
    for p in stubs.iter().copied().chain(["Pages/Horská chata.md", NAPAD_MD]) {
        assert!(!local.contains_key(p), "no file for {p} on the phone");
    }
    assert!(!local.keys().any(|p| p.ends_with(".icloud")), "no stub on the phone: {:?}", local.keys().collect::<Vec<_>>());

    // The engine reports the two notes the stubs stand for, and saves them in stubs.json.
    let two = vec!["Pages/Horská chata.md".to_string(), NAPAD_MD.to_string()];
    assert_eq!(fx.engine.icloud_stubs(), two, "icloud_stubs: the notes, sorted; no attachment, nothing under .trash/");
    assert_eq!(stubs_json(&fx), Some(two.clone()), "stubs.json in the state folder holds the list");
    assert!(!local.contains_key("stubs.json") && !fx.remote.tree(&fx.folder).contains_key("stubs.json"), "stubs.json is neither in the vault nor on Drive");

    // The count survives a restart without a run.
    fx.reopen();
    assert_eq!(fx.engine.icloud_stubs(), two, "after Engine::open, without a run");

    // `.Nápad.md.icloud` replaced on Drive by `Nápad.md`: the next run downloads it and reports 1 stub.
    let napad_bytes = "---\nid: 01JBAN4000000000000000S091\ntype: quick-note\ntitle: Nápad\n---\nNápad: jet vlakem přes Šumavu.\n".as_bytes().to_vec();
    fx.remote.trash(&ids[NAPAD]);
    fx.remote.put_path(&fx.folder, NAPAD_MD, &napad_bytes);
    fx.remote.clear_log();
    fx.settle("the run after the stub was replaced");
    assert_eq!(fx.local(NAPAD_MD), Some(napad_bytes), "Nápad.md is downloaded");
    assert_eq!(touches_a_stub(&fx.log()), vec![], "still no transfer for a stub");
    let one = vec!["Pages/Horská chata.md".to_string()];
    assert_eq!(fx.engine.icloud_stubs(), one, "1 stub left");
    assert_eq!(stubs_json(&fx), Some(one.clone()), "stubs.json follows");

    // A run that doesn't list Drive keeps the last list; a restart keeps it too.
    let r = fx.engine.run(&fx.vault, RunMode::UploadOnly);
    assert_eq!(r.outcome, RunOutcome::Settled, "the upload-only run settles: {r:?}");
    assert_eq!(fx.engine.icloud_stubs(), one, "UploadOnly keeps the last list");
    fx.reopen();
    assert_eq!(fx.engine.icloud_stubs(), one, "after a restart without a run");
}

