//! D-2822 (contract android-sync §25.3): a sync state without `stub-files.json`, such as a pairing made by 0.11.1, walks
//! Drive once. The walk is authoritative, so it must transfer nothing and change nothing on the phone (T1). Also the
//! stub edge cases the QA review named: a stub renamed in place to its note, a stub folder moved, and an upload-only
//! run on an old state. Regression tests for the build point, not AC tests.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Engine, EngineOptions, Pairing, RemoteId, RemoteOp, RunMode, RunOutcome};
use tegg_vault::{AppDirs, Vault};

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

#[allow(dead_code)]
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
    fn run(&self, mode: RunMode, what: &str) {
        let r = self.engine.run(&self.vault, mode);
        assert_eq!(r.outcome, RunOutcome::Settled, "{what}: the run settles: {r:?}");
    }
    fn reopen(&mut self) {
        self.engine = open_engine(&self.remote, &self.clock, &self.state);
    }
    fn ops(&self) -> Vec<RemoteOp> {
        self.remote.log().into_iter().map(|(op, _, _)| op).collect()
    }
    fn transfers(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        self.remote.log().into_iter().filter(|(op, _, _)| XFER.contains(op)).collect()
    }
}

const HORSKA: &str = "Pages/.Horská chata.md.icloud";
const NAPAD: &str = "Quick Notes/.Nápad.md.icloud";

fn stubbed() -> Fx {
    setup_with(&fixture_tree(), |r, folder| {
        r.put_path(folder, HORSKA, b"bplist00 iCloud stub");
        r.put_path(folder, NAPAD, b"bplist00 iCloud stub");
    })
}

fn two() -> Vec<String> {
    vec!["Pages/Horská chata.md".to_string(), "Quick Notes/Nápad.md".to_string()]
}

#[test]
fn d2822_a_state_without_stub_files_walks_once_and_changes_nothing() {
    let mut fx = stubbed();
    fx.run(RunMode::Full, "a settled run");
    assert_eq!(fx.engine.icloud_stubs(), two(), "setup: the stubs are counted");
    let stub_files = fx.state.join("stub-files.json");
    assert!(stub_files.exists(), "setup: stub-files.json is written");

    // A state from 0.11.1: no stub-files.json, no stubs.json.
    std::fs::remove_file(&stub_files).expect("remove stub-files.json");
    let _ = std::fs::remove_file(fx.state.join("stubs.json"));
    fx.reopen();
    let before = local_tree(&fx.root);
    let drive_before = fx.remote.tree(&fx.folder);
    fx.remote.clear_log();

    fx.run(RunMode::Full, "the first run after the update");
    assert!(fx.ops().contains(&RemoteOp::Children), "the run walks Drive: {:?}", fx.ops());
    assert_eq!(fx.transfers(), vec![], "the walk transfers nothing");
    assert_eq!(local_tree(&fx.root), before, "nothing changes on the phone");
    assert_eq!(fx.remote.tree(&fx.folder), drive_before, "nothing changes on Drive");
    assert!(fx.engine.held().is_empty(), "nothing is held: {:?}", fx.engine.held());
    assert_eq!(fx.engine.icloud_stubs(), two(), "the walk finds the stubs again");
    assert!(stub_files.exists(), "stub-files.json is written again");

    // The next run reads the change list and doesn't walk.
    fx.remote.clear_log();
    fx.run(RunMode::Full, "the run after it");
    assert!(fx.ops().contains(&RemoteOp::Changes) && !fx.ops().contains(&RemoteOp::Children), "the change list, no walk: {:?}", fx.ops());
    assert_eq!(fx.engine.icloud_stubs(), two(), "the stubs stay counted from the change list");
}

#[test]
fn d2822_an_upload_only_run_on_an_old_state_walks_once_and_saves_the_stubs() {
    let mut fx = stubbed();
    fx.run(RunMode::Full, "a settled run");
    std::fs::remove_file(fx.state.join("stub-files.json")).expect("remove stub-files.json");
    let _ = std::fs::remove_file(fx.state.join("stubs.json"));
    fx.reopen();
    fx.remote.clear_log();
    fx.run(RunMode::UploadOnly, "an upload-only run on an old state");
    assert_eq!(fx.transfers(), vec![], "nothing to upload, nothing transferred");
    assert!(fx.state.join("stub-files.json").exists(), "the walk's stubs are saved");
    assert_eq!(fx.engine.icloud_stubs(), two(), "and counted");
    fx.remote.clear_log();
    fx.run(RunMode::UploadOnly, "a second upload-only run");
    assert!(!fx.ops().contains(&RemoteOp::Children), "no second walk: {:?}", fx.ops());
}

#[test]
fn d2822_stub_renamed_in_place_and_stub_folder_moved() {
    let fx = stubbed();
    fx.run(RunMode::Full, "a settled run");
    assert_eq!(fx.engine.icloud_stubs(), two(), "setup");

    // The stub becomes its note under the same Drive ID: the note downloads, the count drops.
    let napad = fx.remote.id_at(&fx.folder, NAPAD).expect("the Nápad stub on Drive");
    let quick = fx.remote.id_at(&fx.folder, "Quick Notes").expect("Quick Notes on Drive");
    fx.remote.edit(&napad, "---\ntype: quick-note\n---\nNápad\n".as_bytes());
    fx.remote.mv(&napad, &quick, "Nápad.md");
    fx.run(RunMode::Full, "after the rename in place");
    assert_eq!(fx.engine.icloud_stubs(), vec!["Pages/Horská chata.md".to_string()], "one stub left");
    assert!(fx.root.join("Quick Notes/Nápad.md").exists(), "the note is downloaded");

    // The folder holding the other stub moves: the stub is counted at its new place.
    let pages = fx.remote.id_at(&fx.folder, "Pages").expect("Pages on Drive");
    fx.remote.mv(&pages, &fx.folder, "Stránky");
    fx.run(RunMode::Full, "after the folder move");
    assert_eq!(fx.engine.icloud_stubs(), vec!["Stránky/Horská chata.md".to_string()], "the stub follows its folder");

    // The folder is trashed: the stub is gone too.
    fx.remote.trash(&pages);
    let r = fx.engine.run(&fx.vault, RunMode::Full);
    if r.outcome == RunOutcome::Settled {
        assert_eq!(fx.engine.icloud_stubs(), Vec::<String>::new(), "no stub in a trashed folder");
    }
    assert!(fx.transfers().iter().all(|(_, _, n)| !n.as_deref().is_some_and(|n| n.ends_with(".icloud"))), "no stub is ever transferred");
}
