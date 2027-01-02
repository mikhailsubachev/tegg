//! Bug 3616 (D-3616; FR-VLT-01 AC-44, AC-45; android-sync §28): a synced vault whose first download never finished, and one
//! whose Drive folder is gone, could not be removed from the phone.
use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Arc;

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{closed_vault_pending, folder_gone, Engine, EngineOptions, Pairing, RemoteError, RemoteId, RunMode, RunOutcome, SyncStatus};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const VAULT_YML: &str = ".tegg/vault.yml";
const VYLET: &str = "Pages/Výlet.md";
const ROZ: &str = "Pages/Rozpočet výletu.md";
const CETBA: &str = "Pages/Četba.md";
const MAPA: &str = "_attachments/mapa.png";

fn tree() -> BTreeMap<String, Vec<u8>> {
    let yml = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/vaults/new-empty/.tegg/vault.yml");
    let mut t = BTreeMap::new();
    t.insert(VAULT_YML.to_string(), std::fs::read(yml).expect("fixture vault.yml"));
    t.insert(VYLET.to_string(), "---\ntitle: Výlet\n---\nPlán cesty.\n".as_bytes().to_vec());
    t.insert(ROZ.to_string(), "---\ntitle: Rozpočet výletu\n---\nVlak 400 Kč.\n".as_bytes().to_vec());
    t.insert(CETBA.to_string(), "---\ntitle: Četba\n---\nKapitola první.\n".as_bytes().to_vec());
    t.insert(MAPA.to_string(), vec![7u8; 41_000]);
    t
}

/// The phone's files and the Drive of a paired vault `Čtení`, with no engine open.
struct Fx {
    _tmp: tempfile::TempDir,
    clock: Arc<FakeClock>,
    remote: Arc<MemRemote>,
    folder: RemoteId,
    files: PathBuf,
    root: PathBuf,
    dirs: AppDirs,
}

/// Paired; the first run hasn't started.
fn paired() -> Fx {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "Čtení");
    for (p, b) in tree() {
        remote.put_path(&folder, &p, &b);
    }
    let tmp = tempfile::tempdir().expect("tempdir");
    let files = tmp.path().canonicalize().expect("canonical tempdir").join("files");
    let root = files.join("synced/Čtení");
    let fx = Fx { _tmp: tmp, clock, remote, folder: folder.clone(), dirs: AppDirs { root: files.clone() }, files, root };
    fx.engine()
        .pair(Pairing {
            root: fx.root.clone(),
            name: "Čtení".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder,
            folder_path: "My Drive/Tegg/Čtení".into(),
            ancestors: vec![tegg, my],
            paired_at: NOW.into(),
            first_run_done: false,
        })
        .expect("setup: Engine::pair");
    fx
}

/// Paired, downloaded and closed again.
fn synced() -> Fx {
    let fx = paired();
    assert_eq!(fx.engine().first_run(&fx.root, &fx.dirs).outcome, RunOutcome::Settled, "setup: the first run settles");
    fx
}

impl Fx {
    /// A new engine over the vault's state folder; dropping it closes the vault's sync.
    fn engine(&self) -> Engine {
        Engine::open(EngineOptions {
            remote: self.remote.clone(),
            state_dir: self.files.join("sync/0000000000000000"),
            clock: self.clock.clone(),
            tz: chrono_tz::Europe::Prague,
            hooks: None,
            report: None,
            progress: None,
            transfers: 1,
        })
        .expect("setup: Engine::open")
    }
    /// The count as `sync_remove_vault` asks for it: a fresh engine, nobody has the vault open.
    fn closed(&self) -> std::io::Result<usize> {
        closed_vault_pending(&self.engine(), &self.root, &self.dirs)
    }
    fn state_dir(&self) -> PathBuf {
        self.files.join("sync/0000000000000000")
    }
    fn gone(&self) -> bool {
        folder_gone(self.remote.as_ref(), &self.state_dir())
    }
    /// The first run ends after two of the three notes.
    fn cut_first_run(&self) {
        self.remote.fail_from(self.remote.calls() + 10, RemoteError::Offline);
        assert_eq!(self.engine().first_run(&self.root, &self.dirs).outcome, RunOutcome::Stopped(SyncStatus::Offline), "setup: the first run is cut");
        self.remote.heal();
        let down = [VYLET, ROZ, CETBA].iter().filter(|p| self.root.join(p).exists()).count();
        assert!(self.root.join(VAULT_YML).exists() && (1..3).contains(&down), "setup: some notes are down: {down}");
    }
}

#[test]
fn bug_3616_fr_vlt_01_an_unfinished_download_counts_only_what_drive_lacks() {
    let fx = paired();
    fx.cut_first_run();
    assert!(matches!(fx.closed(), Ok(0)), "everything on the phone came from Drive: {:?}", fx.closed());
    std::fs::write(fx.root.join("Pages/Nová.md"), "Nová\n").expect("a note written on the phone");
    assert!(matches!(fx.closed(), Ok(1)), "a note Drive lacks: {:?}", fx.closed());
    let down = [VYLET, ROZ, CETBA].into_iter().find(|p| fx.root.join(p).exists()).expect("a note is down");
    std::fs::write(fx.root.join(down), "Změněno na telefonu\n").expect("a changed note");
    assert!(matches!(fx.closed(), Ok(2)), "and a changed one: {:?}", fx.closed());
}

#[test]
fn bug_3616_fr_vlt_01_a_drive_folder_that_is_gone_is_seen() {
    for trashed in [true, false] {
        for finished in [true, false] {
            let fx = if finished { synced() } else { paired() };
            if !finished {
                fx.cut_first_run();
            }
            assert!(!fx.gone(), "the folder is there");
            fx.remote.clear_log();
            if trashed {
                fx.remote.trash(&fx.folder);
            } else {
                fx.remote.remove(&fx.folder);
            }
            assert!(fx.gone(), "trashed: {trashed}, first run finished: {finished}");
            assert!(fx.remote.log().len() <= 1, "one request at most: {:?}", fx.remote.log());
        }
    }
}

#[test]
fn bug_3616_fr_vlt_01_without_an_answer_the_last_run_tells() {
    let fx = synced();
    fx.remote.trash(&fx.folder);
    fx.remote.offline(true);
    assert!(!fx.gone(), "offline, and the last run found the folder");
    fx.remote.offline(false);
    let vault = Vault::open(&fx.root, &fx.dirs).expect("setup: Vault::open");
    assert_eq!(fx.engine().run(&vault, RunMode::Full).outcome, RunOutcome::Stopped(SyncStatus::FolderGone), "setup: the run finds it gone");
    fx.remote.offline(true);
    assert!(fx.gone(), "offline, and the last run didn't find the folder");
    fx.remote.offline(false);
    fx.remote.untrash(&fx.folder);
    assert!(!fx.gone(), "it is back: Drive's answer counts, not the last run's");
}

#[test]
fn bug_3616_fr_vlt_01_a_vault_without_its_pairing_has_no_folder() {
    let fx = synced();
    std::fs::remove_file(fx.state_dir().join("pairing.json")).expect("the pairing is lost");
    fx.remote.clear_log();
    assert!(fx.gone());
    assert_eq!(fx.remote.log(), vec![], "there is nothing to ask Drive about");
}
