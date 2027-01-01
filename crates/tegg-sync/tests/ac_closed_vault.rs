//! AC tests for removing a synced vault that isn't open (D-3609): FR-VLT-01 AC-44 (docs/acceptance/android-sync.md,
//! docs/contracts/android-sync.md §28). Written from the AC and the contract only (D-61).
//!
//! `closed_vault_pending(&Engine, root, &AppDirs) -> io::Result<usize>`. A closed vault's engine is a second
//! `Engine::open` over the same state folder after the first one is dropped.
use std::collections::BTreeMap;
use std::os::unix::fs::{MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{closed_vault_pending, Engine, EngineOptions, Pairing, RemoteId, RunMode, RunOutcome, SyncStatus};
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
    fn counts(&self, want: usize, what: &str) {
        let got = self.closed();
        assert!(matches!(got, Ok(n) if n == want), "{what}: expected Ok({want}), got {got:?}");
    }
    fn write(&self, path: &str, text: &str) {
        std::fs::write(self.root.join(path), text).expect("setup: write a phone file");
    }
    /// What the open vault shows: `Engine::pending` and the number of `Engine::conflicts`. Closed again on return.
    fn open_counts(&self) -> (usize, usize) {
        let engine = self.engine();
        let vault = Vault::open(&self.root, &self.dirs).expect("setup: Vault::open");
        (engine.pending(&vault).expect("setup: Engine::pending"), engine.conflicts().len())
    }
    /// Výlet changed on both sides and the run settled: one conflict row, nothing pending.
    fn make_conflict(&self) {
        self.write(VYLET, "---\ntitle: Výlet\n---\nPlán cesty vlakem.\n");
        let id = self.remote.id_at(&self.folder, VYLET).expect("setup: Výlet on Drive");
        self.remote.edit(&id, "---\ntitle: Výlet\n---\nPlán cesty autem přes Šumavu.\n".as_bytes());
        let engine = self.engine();
        let vault = Vault::open(&self.root, &self.dirs).expect("setup: Vault::open");
        assert_eq!(engine.run(&vault, RunMode::Full).outcome, RunOutcome::Settled, "setup: the run settles");
    }
}

/// Every file under `dir`: bytes, inode and mtime.
fn snapshot(dir: &Path) -> BTreeMap<PathBuf, (Vec<u8>, u64, i64, i64)> {
    let mut out = BTreeMap::new();
    let mut todo = vec![dir.to_path_buf()];
    while let Some(d) = todo.pop() {
        for e in std::fs::read_dir(&d).expect("snapshot: read_dir") {
            let p = e.expect("snapshot: entry").path();
            let md = std::fs::symlink_metadata(&p).expect("snapshot: metadata");
            if md.is_dir() {
                todo.push(p);
            } else {
                let bytes = std::fs::read(&p).expect("snapshot: read");
                out.insert(p, (bytes, md.ino(), md.mtime(), md.mtime_nsec()));
            }
        }
    }
    out
}

#[test]
fn fr_vlt_01_ac44_pending_of_a_closed_vault_counts_changes_and_conflicts() {
    let fx = synced();
    assert!(!fx.root.join(MAPA).exists(), "setup: mapa.png is only on Drive");
    fx.counts(0, "nothing changed, and a file that is only on Drive isn't a deleted one");
    fx.make_conflict();
    assert_eq!(fx.open_counts(), (0, 1), "setup: one conflict, nothing pending");
    fx.counts(1, "a conflict");
    fx.write(ROZ, "---\ntitle: Rozpočet výletu\n---\nVlak 401 Kč, oběd 180 Kč.\n");
    fx.counts(2, "and a changed file");
    fx.write("Pages/Nová kniha.md", "---\ntitle: Nová kniha\n---\nPřečíst.\n");
    fx.counts(3, "and a new file");
    std::fs::remove_file(fx.root.join(CETBA)).expect("delete Četba");
    fx.counts(4, "and a deleted file");
    assert_eq!(fx.open_counts(), (3, 1), "the open vault counts the same");
}

#[test]
fn fr_vlt_01_ac44_pending_of_a_closed_vault_changes_and_sends_nothing() {
    let fx = synced();
    fx.make_conflict();
    fx.write(ROZ, "---\ntitle: Rozpočet výletu\n---\nVlak 401 Kč, oběd 180 Kč.\n");
    let other = fx.files.join("Knihovna");
    std::fs::create_dir_all(other.join(".tegg")).expect("setup: Knihovna");
    std::fs::write(other.join(VAULT_YML), &tree()[VAULT_YML]).expect("setup: Knihovna's vault.yml");
    drop(Vault::open(&other, &fx.dirs).expect("setup: open Knihovna"));
    let recent = || Vault::recent(&fx.dirs).into_iter().map(|r| r.path).collect::<Vec<_>>();
    let last = || Vault::last_opened(&fx.dirs).map(|(p, _)| p);

    // Listed second, then not listed at all: the count leaves both as they are.
    for listed in [true, false] {
        if !listed {
            Vault::forget(&fx.dirs, &fx.root).expect("setup: Vault::forget");
        }
        let want = if listed { vec![other.clone(), fx.root.clone()] } else { vec![other.clone()] };
        assert_eq!(recent(), want, "setup: the recent list");
        fx.remote.clear_log();
        let engine = fx.engine();
        let before = snapshot(&fx.files);
        let got = closed_vault_pending(&engine, &fx.root, &fx.dirs);
        assert!(matches!(got, Ok(2)), "one change and one conflict (listed: {listed}): {got:?}");
        assert_eq!(snapshot(&fx.files), before, "no file of the vault, its index or its sync state changes (listed: {listed})");
        assert_eq!(recent(), want, "the recent list is unchanged (listed: {listed})");
        assert_eq!(last(), Some(other.clone()), "Knihovna stays the last opened vault (listed: {listed})");
        assert_eq!(fx.remote.log(), vec![], "Drive gets no request (listed: {listed})");
    }
}

#[test]
fn fr_vlt_01_ac44_pending_of_a_closed_vault_fails_when_files_cannot_be_listed() {
    let fx = synced();
    fx.write(ROZ, "---\ntitle: Rozpočet výletu\n---\nVlak 401 Kč, oběd 180 Kč.\n");
    fx.counts(1, "positive control: the files can be listed");
    let away = fx.files.join("synced/Odložená");
    std::fs::rename(&fx.root, &away).expect("move the vault's folder away");
    let got = fx.closed();
    assert!(got.is_err(), "the folder isn't there: an error, not a count: {got:?}");
    std::fs::write(&fx.root, "soubor, ne složka").expect("a file in the folder's place");
    let got = fx.closed();
    assert!(got.is_err(), "the folder can't be listed: an error, not a count: {got:?}");
    std::fs::remove_file(&fx.root).expect("remove the file");
    std::fs::rename(&away, &fx.root).expect("move the vault's folder back");

    // One folder inside the vault can't be read: its notes aren't deleted ones. Root reads it anyway, so there the
    // expected result is the plain count.
    let pages = fx.root.join("Pages");
    let mode = std::fs::metadata(&pages).expect("metadata of Pages").permissions();
    std::fs::set_permissions(&pages, std::fs::Permissions::from_mode(0o000)).expect("lock Pages");
    let readable = std::fs::read_dir(&pages).is_ok();
    let got = fx.closed();
    std::fs::set_permissions(&pages, mode).expect("unlock Pages");
    if readable {
        assert!(matches!(got, Ok(1)), "running as root, the lock has no effect: {got:?}");
    } else {
        assert!(got.is_err(), "Pages can't be listed: an error, not a count: {got:?}");
    }
    fx.counts(1, "listable again");
}

#[test]
fn fr_vlt_01_ac44_pending_of_a_closed_vault_fails_before_the_first_run_ends() {
    let fx = paired();
    // Every note is on the phone already, so only the unfinished first run can be the reason for the error.
    for (p, b) in tree().iter().filter(|(p, _)| p.as_str() != MAPA) {
        let to = fx.root.join(p);
        std::fs::create_dir_all(to.parent().expect("parent")).expect("setup: folder");
        std::fs::write(to, b).expect("setup: phone file");
    }
    let got = fx.closed();
    assert!(got.is_err(), "the first run hasn't started: an error, not a count: {got:?}");
    fx.remote.offline(true);
    let r = fx.engine().first_run(&fx.root, &fx.dirs);
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::Offline), "setup: the first run stops");
    let got = fx.closed();
    assert!(got.is_err(), "the first run stopped halfway: an error, not a count: {got:?}");
    fx.remote.offline(false);
    let r = fx.engine().first_run(&fx.root, &fx.dirs);
    assert_eq!(r.outcome, RunOutcome::Settled, "setup: the first run finishes");
    fx.counts(0, "the first run has finished");
}
