// Slice AND-4 build, found by the LA test FR-VLT-03 AC-7 on the emulator (D-2712, D-2713, contract §5.10): a fetch
// through the app's vault, whose file system is the sync overlay (`Engine::overlay`), put nothing on disk when the
// attachment's folder held only Drive-only files. The overlay reports such a folder as present (it lists the
// placeholder), so the fetch skipped creating it and the staged write failed.
// `bug_and4_fr_vlt_03_…` names the slice's build finding; there is no tracker issue for it.
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Engine, EngineOptions, FetchError, Pairing, RunOutcome, SyncStatus};
use tegg_vault::{AppDirs, LocalFs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";

fn tree() -> BTreeMap<String, Vec<u8>> {
    let fx = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/vaults");
    let mut t = BTreeMap::new();
    t.insert(".tegg/vault.yml".to_string(), std::fs::read(fx.join("new-empty/.tegg/vault.yml")).expect("vault.yml"));
    t.insert("Pages/Výlet.md".to_string(), b"---\ntitle: V\xc3\xbdlet\n---\n![[mapa.png]]\n".to_vec());
    t.insert("_attachments/mapa.png".to_string(), vec![7u8; 41_000]);
    t
}

struct Fx {
    _tmp: tempfile::TempDir,
    remote: Arc<MemRemote>,
    root: PathBuf,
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
    let engine = Arc::new(
        Engine::open(EngineOptions {
            remote: remote.clone(),
            state_dir: files.join("sync/0000000000000000"),
            clock: clock.clone(),
            tz: chrono_tz::Europe::Prague,
            hooks: None,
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
    assert_eq!(engine.first_run(&root, &dirs).outcome, RunOutcome::Settled, "the first run settles");
    assert!(!Path::new(&root.join("_attachments")).exists(), "setup: the first run leaves the On demand image's folder out");
    // The app's vault: the overlay over the folder (mobilesync's `open_synced`).
    let vault = Vault::open_on(&root, Box::new(engine.overlay(LocalFs::new(&root))), &dirs).expect("Vault::open_on the overlay");
    Fx { _tmp: tmp, remote, root, engine, vault }
}

#[test]
fn bug_and4_fr_vlt_03_fetch_through_the_overlay_creates_the_folder() {
    let fx = setup();
    assert!(fx.vault.dir_exists("_attachments"), "setup: the overlay lists the Drive-only file's folder");
    fx.engine.fetch(&fx.vault, "_attachments/mapa.png", false).expect("fetch mapa.png");
    assert_eq!(std::fs::read(fx.root.join("_attachments/mapa.png")).ok(), Some(vec![7u8; 41_000]), "mapa.png is on disk with Drive's bytes");
    assert!(fx.engine.remote_only().is_empty(), "and no longer Drive-only");
}

// FR-VLT-03 AC-7 (LA, offline): a placeholder reads `Available when online` from the status. A fetch that can't reach
// Drive must leave the status `Offline`, not the last run's `Up to date`.
#[test]
fn bug_and4_fr_vlt_03_offline_fetch_sets_the_status_offline() {
    let fx = setup();
    assert_eq!(fx.engine.status(), SyncStatus::UpToDate, "setup: up to date after the first run");
    fx.remote.offline(true);
    assert_eq!(fx.engine.fetch(&fx.vault, "_attachments/mapa.png", false), Err(FetchError::Offline), "the fetch fails offline");
    assert_eq!(fx.engine.status(), SyncStatus::Offline, "the status is Offline");
    assert!(!fx.root.join("_attachments/mapa.png").exists(), "nothing is written");
}
