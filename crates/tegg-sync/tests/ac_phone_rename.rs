//! FR-LNK-03 AC-29 "A rename reaches Drive without loss" (D-3601; T1), L4s: docs/acceptance/android-sync.md § "Renaming a
//! note on the phone", through docs/contracts/android-sync.md §5, §9.3 and §27.1.
//!
//! "Drive" is a `DirRemote` folder (§9.3), changed by the test as another client would (a write over a file is an update
//! in place). The phone's side is the shell's: the vault folder made by the pairing's first run, and a core opened over
//! the engine's overlay with `bulk_jobs: false` and `allow_note_rename` (§27.2), whose rename job rewrites the links with
//! the real `@tegg/doc`. The vault is the `sync/` fixture (§14.1) plus a second note that links to Rozpočet výletu, which
//! is the note renamed here.
//!
//! Red-test reading (reported): "one as a conflict copy" says that the two versions are the note and its copy; the test
//! doesn't fix which of them keeps the name. No test touches the network or a Google account (D-60, D-62).
//! Written from the ACs and the contract only (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use tegg_core::tegg_jobs::{testing::NodeTransformer, Phase};
use tegg_core::{Core, CoreOptions, OpenExtras};
use tegg_sync::fakes::{DirRemote, FakeClock};
use tegg_sync::{ConflictKind, Engine, EngineOptions, Pairing, RemoteId, RunMode, RunOutcome};
use tegg_vault::{AppDirs, LocalFs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const STAMP: &str = "2026-10-14 12-00";
const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;
const VYLET: &str = "Pages/Výlet.md";
const ROZ: &str = "Pages/Rozpočet výletu.md";
const NAKLADY: &str = "Pages/Náklady výletu.md";
const VLAKEM: &str = "Pages/Cesta vlakem.md";
const VLAKEM_TEXT: &str = "---\nid: 01JBAN4000000000000000S0R1\ntype: page\ntitle: Cesta vlakem\n---\nCena je v [[Rozpočet výletu|rozpočtu]], viz [Rozpočet výletu](Rozpočet%20výletu.md).\n";
const MAPA: &str = "_attachments/mapa.png";
/// ac_engine.rs's transfer ops, as `requests.jsonl` names them (D-2774).
const XFER: [&str; 7] = ["download", "create", "update", "trash", "move", "createFolder", "downloadRevision"];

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
    t.insert(VLAKEM.into(), VLAKEM_TEXT.as_bytes().to_vec());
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
    /// `DirRemote`'s folder, and the vault's folder in it.
    remote_dir: PathBuf,
    drive: PathBuf,
    root: PathBuf,
    dirs: AppDirs,
    engine: Arc<Engine>,
    vault: Vault,
}

fn inode_id(p: &Path) -> RemoteId {
    RemoteId(format!("d{}", ok!(std::fs::metadata(p), format!("setup: {}", p.display())).ino()))
}
fn put(root: &Path, rel: &str, bytes: &[u8]) {
    let p = root.join(rel);
    ok!(std::fs::create_dir_all(p.parent().unwrap_or(root)), "setup: folder");
    ok!(std::fs::write(&p, bytes), format!("setup: write {rel}"));
}

/// Drive holds the fixture at `My Drive/Tegg/sync`, the phone is paired with it and in step.
fn in_step() -> Fx {
    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let remote_dir = tmp.path().join("drive-remote");
    let drive = remote_dir.join("drive/Tegg/sync");
    for (p, b) in fixture_tree() {
        put(&drive, &p, &b);
    }
    let remote = Arc::new(ok!(DirRemote::open(&remote_dir), "DirRemote::open"));
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let dirs = AppDirs { root: files.clone() };
    let engine = Arc::new(ok!(
        Engine::open(EngineOptions {
            remote,
            state_dir: files.join("sync/0000000000000000"),
            clock: Arc::new(FakeClock::new(NOW)),
            tz: PRAGUE,
            hooks: None,
            report: None,
            progress: None,
            transfers: 4,
        }),
        "Engine::open"
    ));
    ok!(
        engine.pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: inode_id(&drive),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![inode_id(&remote_dir.join("drive/Tegg")), inode_id(&remote_dir.join("drive"))],
            paired_at: NOW.into(),
            first_run_done: false,
        }),
        "Engine::pair"
    );
    let first = engine.first_run(&root, &dirs);
    assert_eq!(first.outcome, RunOutcome::Settled, "setup: the pairing's first run settles: {first:?}");
    let vault = ok!(Vault::open(&root, &dirs), "Vault::open of the synced folder");
    let fx = Fx { _tmp: tmp, remote_dir, drive, root, dirs, engine, vault };
    fx.settle("setup: the run after the first");
    assert_eq!(fx.notes_on_drive(), fx.notes_on_phone(), "setup: the vault is in step");
    fx
}

fn only_notes(t: BTreeMap<String, Vec<u8>>) -> BTreeMap<String, Vec<u8>> {
    // The attachment stays on Drive until a note that shows it opens (RA20).
    t.into_iter().filter(|(p, _)| p != MAPA).collect()
}

impl Fx {
    fn settle(&self, what: &str) {
        let r = self.engine.run(&self.vault, RunMode::Full);
        assert_eq!(r.outcome, RunOutcome::Settled, "{what}: the run settles: {r:?}");
    }
    fn local(&self, path: &str) -> Option<Vec<u8>> {
        std::fs::read(self.root.join(path)).ok()
    }
    fn on_drive(&self, path: &str) -> Option<Vec<u8>> {
        std::fs::read(self.drive.join(path)).ok()
    }
    fn notes_on_phone(&self) -> BTreeMap<String, Vec<u8>> {
        only_notes(local_tree(&self.root))
    }
    fn notes_on_drive(&self) -> BTreeMap<String, Vec<u8>> {
        only_notes(local_tree(&self.drive))
    }
    /// Another client saves `path` on Drive: an update in place.
    fn edit_on_drive(&self, path: &str, from: &str, to: &str) -> Vec<u8> {
        let old = String::from_utf8(self.on_drive(path).unwrap_or_default()).unwrap_or_default();
        assert!(old.contains(from), "setup: {path} on Drive holds {from:?}");
        let new = old.replace(from, to).into_bytes();
        ok!(std::fs::write(self.drive.join(path), &new), format!("setup: Drive's edit of {path}"));
        new
    }
    /// The transfers `DirRemote` served so far.
    fn transfers(&self) -> Vec<String> {
        let log = std::fs::read_to_string(self.remote_dir.join("requests.jsonl")).unwrap_or_default();
        log.lines()
            .filter_map(|l| serde_json::from_str::<serde_json::Value>(l).ok())
            .filter(|v| XFER.contains(&v["op"].as_str().unwrap_or_default()))
            .map(|v| v.to_string())
            .collect()
    }
    /// One more run transfers nothing.
    fn quiet(&self, what: &str) {
        let before = self.transfers();
        assert!(!before.is_empty(), "{what}: requests.jsonl records transfers (control)");
        self.settle(&format!("{what}, the second run"));
        assert_eq!(self.transfers()[before.len()..], [] as [String; 0], "{what}: the second run transfers nothing");
    }
    fn copies(&self) -> BTreeSet<String> {
        local_tree(&self.root).into_keys().chain(local_tree(&self.drive).into_keys()).filter(|p| p.contains("(conflict ")).collect()
    }
    /// The owner renames Rozpočet výletu to Náklady výletu on the phone; both linking notes are rewritten.
    fn rename_on_the_phone(&self) {
        let fs = Arc::new(self.engine.overlay(LocalFs::new(&self.root)));
        let core = ok!(
            Core::open_on(&self.root, fs, &self.dirs, CoreOptions { watch: false, sync: None }, OpenExtras { bulk_jobs: false }),
            "Core::open_on the engine's overlay"
        );
        assert!(core.wait_idle(Duration::from_secs(60)), "index built");
        core.jobs().set_transformer(Arc::new(ok!(NodeTransformer::from_repo(&repo()), "NodeTransformer (npm run build --prefix packages/doc)")));
        core.jobs().allow_note_rename();
        let job = ok!(core.jobs().start_note_rename(ROZ, "Náklady výletu", "Rozpočet výletu"), "the phone's rename (start_note_rename after allow_note_rename)");
        let report = core.jobs().wait(job, Duration::from_secs(60));
        assert_eq!(report.as_ref().map(|r| (r.phase, r.renamed.clone())), Some((Phase::Done, Some((ROZ.to_string(), NAKLADY.to_string())))), "the rename ends done: {report:?}");
        assert_eq!(self.local(ROZ), None, "the phone has no file at the old name");
        let text = |p: &str| String::from_utf8(self.local(p).unwrap_or_default()).unwrap_or_default();
        assert!(text(NAKLADY).contains("\ntitle: Náklady výletu\n"), "the renamed note's title");
        assert!(text(VYLET).contains("[[Náklady výletu]]"), "Výlet links to the new name: {}", text(VYLET));
        assert!(text(VLAKEM).contains("[[Náklady výletu|rozpočtu]]"), "Cesta vlakem links to the new name: {}", text(VLAKEM));
    }
}

fn copy_of(path: &str) -> String {
    let (stem, ext) = path.rsplit_once('.').unwrap_or((path, ""));
    format!("{stem} (conflict {STAMP}).{ext}")
}
fn set(v: &[Vec<u8>]) -> BTreeSet<String> {
    v.iter().map(|b| String::from_utf8_lossy(b).into_owned()).collect()
}

// ------------------------------------------------------------------------------------------------ FR-LNK-03 AC-29

#[test]
fn fr_lnk_03_ac29_a_rename_reaches_drive_without_loss() {
    let fx = in_step();
    let old_bytes = fx.on_drive(ROZ).unwrap_or_default();
    let old_id = inode_id(&fx.drive.join(ROZ));
    let before = fx.notes_on_phone();
    fx.rename_on_the_phone();
    let phone = fx.notes_on_phone();
    let touched: BTreeSet<&str> = before.keys().chain(phone.keys()).filter(|p| before.get(*p) != phone.get(*p)).map(String::as_str).collect();
    assert_eq!(touched, BTreeSet::from([ROZ, NAKLADY, VYLET, VLAKEM]), "the rename changed the note and its two linking notes only");

    fx.settle("the run after the rename");
    assert_eq!(fx.notes_on_phone(), phone, "the run changes nothing on the phone");
    for p in [NAKLADY, VYLET, VLAKEM] {
        assert_eq!(fx.on_drive(p), phone.get(p).cloned(), "Drive holds {p} with the phone's bytes");
    }
    assert_eq!(fx.notes_on_drive(), phone, "Drive holds exactly the phone's files (nothing at the old name)");
    assert_eq!(std::fs::read(fx.remote_dir.join("trash").join(&old_id.0)).ok(), Some(old_bytes), "the file of the old name is in Drive's trash");
    assert_eq!(fx.copies(), BTreeSet::new(), "no conflict copy");
    assert_eq!(fx.engine.conflicts(), vec![], "no conflict is listed");
    fx.quiet("after the rename");
}

#[test]
fn fr_lnk_03_ac29_a_rename_reaches_drive_without_loss_linking_note_edited_on_drive() {
    let fx = in_step();
    fx.rename_on_the_phone();
    let phone = fx.notes_on_phone();
    let theirs = fx.edit_on_drive(VYLET, "Plán cesty.", "Plán cesty z Macu.");
    fx.settle("the run after the rename and Drive's edit of Výlet");

    let copy = copy_of(VYLET);
    assert_eq!(fx.copies(), BTreeSet::from([copy.clone()]), "one conflict copy, of Výlet");
    let both = set(&[phone[VYLET].clone(), theirs]);
    assert_eq!(set(&[fx.local(VYLET).unwrap_or_default(), fx.local(&copy).unwrap_or_default()]), both, "the phone keeps its version and Drive's, one as the copy");
    assert_eq!(set(&[fx.on_drive(VYLET).unwrap_or_default(), fx.on_drive(&copy).unwrap_or_default()]), both, "and so does Drive");
    assert!(
        fx.engine.conflicts().iter().any(|c| c.kind == ConflictKind::Both && c.path == VYLET && c.copy.as_deref() == Some(copy.as_str())),
        "Conflicts lists the pair (RA25): {:?}",
        fx.engine.conflicts()
    );
    // The rename itself still reaches Drive.
    for p in [NAKLADY, VLAKEM] {
        assert_eq!(fx.local(p), phone.get(p).cloned(), "{p} keeps the phone's bytes");
        assert_eq!(fx.on_drive(p), phone.get(p).cloned(), "Drive holds {p} with the phone's bytes");
    }
    assert_eq!((fx.local(ROZ), fx.on_drive(ROZ)), (None, None), "the old name is gone on both sides");
    fx.quiet("after the conflict");
}

#[test]
fn fr_lnk_03_ac29_a_rename_reaches_drive_without_loss_renamed_note_edited_on_drive() {
    let fx = in_step();
    fx.rename_on_the_phone();
    let phone = fx.notes_on_phone();
    let theirs = fx.edit_on_drive(ROZ, "Vlak 400 Kč.", "Vlak 450 Kč.");
    fx.settle("the run after the rename and Drive's edit of the renamed note");

    assert_eq!(fx.local(NAKLADY), phone.get(NAKLADY).cloned(), "the renamed file keeps the phone's bytes");
    assert_eq!(fx.on_drive(NAKLADY), phone.get(NAKLADY).cloned(), "and Drive holds them at the new name");
    assert_eq!(fx.local(ROZ), Some(theirs.clone()), "Drive's edit is kept at the old name on the phone");
    assert_eq!(fx.on_drive(ROZ), Some(theirs), "and on Drive");
    for p in [VYLET, VLAKEM] {
        assert_eq!(fx.local(p), phone.get(p).cloned(), "{p} keeps the phone's bytes");
        assert_eq!(fx.on_drive(p), phone.get(p).cloned(), "Drive holds {p} with the phone's bytes");
    }
    assert_eq!(fx.copies(), BTreeSet::new(), "no conflict copy: the two names hold the two versions");
    fx.quiet("after Drive's edit");
}
