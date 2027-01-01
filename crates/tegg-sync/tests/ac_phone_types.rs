//! FR-SYN-06 AC-74 "Type changes reach Drive without loss" (D-3615; T1), L4s: docs/acceptance/android-types.md, through
//! docs/contracts/android-types.md §1 and docs/contracts/android-sync.md §5, §9.3.
//!
//! "Drive" is a `DirRemote` folder (§9.3), changed by the test as another client would (a write over a file is an update
//! in place). The phone's side is the shell's: the vault folder made by the pairing's first run, and a core opened over
//! the engine's overlay with `bulk_jobs: false` and `allow_type_jobs`. The vault is the `sync/` fixture (§14.1) plus the
//! type Knížka with three notes and a template.
//!
//! Red-test reading (reported): "in Drive's trash" for a deleted type's notes and template is the vault's `.trash/` folder
//! on Drive, by a move of the same file id, as D-2745 and FR-SYN-20 AC-9 say for every note the phone moves into
//! `.trash/`. The type file isn't Markdown, and android-sync's file classes leave such files under `.trash/` out of the
//! transfers, so for it the test takes either place: `.trash/.tegg/types/` on Drive, or Drive's own trash, which the AC's
//! words name; never lost. "One as a conflict copy" doesn't fix which of the two versions keeps the name.
//! No test touches the network or a Google account (D-60, D-62). Written from the ACs and the contracts only (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::{Duration, Instant};

use tegg_core::tegg_jobs::{testing::NodeTransformer, JobOp, Phase};
use tegg_core::{Core, CoreOptions, OpenExtras};
use tegg_schema::{AttrDef, AttrType, TypeOp};
use tegg_sync::fakes::{DirRemote, FakeClock};
use tegg_sync::{ConflictKind, Engine, EngineOptions, Pairing, RemoteId, RunMode, RunOutcome};
use tegg_vault::{AppDirs, LocalFs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const STAMP: &str = "2026-10-14 12-00";
const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;
const MAPA_MD: &str = "Images/Mapa.md";
const DUNA: &str = "Knížky/Duna.md";
const BABICKA: &str = "Knížky/Babička.md";
/// No value for the property that is deleted.
const KYTICE: &str = "Knížky/Kytice.md";
const SABLONA: &str = "_templates/Knížka/Knížka.md";
const KNIZKA_YML: &str = ".tegg/types/knížka.yml";
const KNIZKA: [(&str, &str); 5] = [
    (DUNA, "---\nid: 01JBAN4000000000000000S0T1\ntype: knížka\ntitle: Duna\nautor: Frank Herbert\npoznámka: Půjčená od Šárky\n---\nPísečná planeta.\n"),
    (BABICKA, "---\nid: 01JBAN4000000000000000S0T2\ntype: knížka\ntitle: Babička\npoznámka: Dárek k narozeninám\nautor: Božena Němcová\n---\nStaré bělidlo.\n"),
    (KYTICE, "---\nid: 01JBAN4000000000000000S0T3\ntype: knížka\ntitle: Kytice\nautor: Karel Jaromír Erben\n---\nŠtědrý den.\n"),
    (SABLONA, "---\ntype: knížka\n---\n## Dojmy\n"),
    (
        KNIZKA_YML,
        "version: 1\nname: Knížka\nplural: Knížky\nsystem: false\nfolder: Knížky\nicon: book\ncolor: blue\nreview: false\npreview: [autor]\nattributes:\n  - key: autor\n    name: Autor\n    type: text\n  - key: poznámka\n    name: Poznámka\n    type: text\n",
    ),
];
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
    assert!(t.contains_key(MAPA_MD) && t.contains_key(MAPA) && t.contains_key(".tegg/vault.yml"), "setup: the sync fixture loads ({} files)", t.len());
    t.extend(KNIZKA.iter().map(|(p, text)| (p.to_string(), text.as_bytes().to_vec())));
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
    /// The phone's core of this vault: over the engine's overlay, bulk jobs off, type jobs allowed (android-types §1, §2).
    fn phone_core(&self) -> Core {
        let fs = Arc::new(self.engine.overlay(LocalFs::new(&self.root)));
        let core = ok!(
            Core::open_on(&self.root, fs, &self.dirs, CoreOptions { watch: false, sync: None }, OpenExtras { bulk_jobs: false }),
            "Core::open_on the engine's overlay"
        );
        assert!(core.wait_idle(Duration::from_secs(60)), "index built");
        core.jobs().set_transformer(Arc::new(ok!(NodeTransformer::from_repo(&repo()), "NodeTransformer (npm run build --prefix packages/doc)")));
        core.jobs().allow_type_jobs();
        core
    }
    /// A type job on the phone, confirmed when it asks (≤ 30 s), ending done with nothing skipped (≤ 60 s).
    fn job_on_the_phone(&self, op: JobOp) {
        let core = self.phone_core();
        let job = ok!(core.jobs().start(op.clone()), format!("the phone's start({op:?}) after allow_type_jobs"));
        let end = Instant::now() + Duration::from_secs(30);
        while core.jobs().confirm(job).is_err() && core.jobs().report(job).is_none() {
            assert!(Instant::now() < end, "{op:?} neither asked for confirmation nor ended within 30 s");
            std::thread::sleep(Duration::from_millis(10));
        }
        let report = core.jobs().wait(job, Duration::from_secs(60));
        assert_eq!(report.as_ref().map(|r| (r.phase, r.skipped.len())), Some((Phase::Done, 0)), "{op:?} ends done with nothing skipped: {report:?}");
    }
    /// `Delete property` of Poznámka, which Duna and Babička have a value for.
    fn delete_property_on_the_phone(&self) {
        let before = self.notes_on_phone();
        self.job_on_the_phone(JobOp::ValueRemove { r#type: "knížka".into(), key: "poznámka".into() });
        let after = self.notes_on_phone();
        assert_eq!(touched(&before, &after), BTreeSet::from([DUNA, BABICKA, KNIZKA_YML].map(String::from)), "the job changed the two notes with a value and the type file only");
        for p in [DUNA, BABICKA, KNIZKA_YML] {
            assert!(!String::from_utf8_lossy(&after[p]).contains("poznámka"), "{p} no longer has the property");
        }
    }
}

fn touched(a: &BTreeMap<String, Vec<u8>>, b: &BTreeMap<String, Vec<u8>>) -> BTreeSet<String> {
    a.keys().chain(b.keys()).filter(|p| a.get(*p) != b.get(*p)).cloned().collect()
}
fn copy_of(path: &str) -> String {
    let (stem, ext) = path.rsplit_once('.').unwrap_or((path, ""));
    format!("{stem} (conflict {STAMP}).{ext}")
}
fn set(v: &[Vec<u8>]) -> BTreeSet<String> {
    v.iter().map(|b| String::from_utf8_lossy(b).into_owned()).collect()
}

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-74

/// The type file's half: no job, so it runs with the deleted property's (check-red wants every test red).
fn created_type_and_property() {
    const YML: &str = ".tegg/types/přání.yml";
    let fx = in_step();
    let before = fx.notes_on_phone();
    let core = fx.phone_core();
    let made = ok!(core.type_create("Přání", "Přání na později"), "type_create on the phone");
    assert_eq!(made.key, "přání", "the new type's key");
    let attr = AttrDef {
        key: "důvod".into(),
        name: "Důvod".into(),
        r#type: AttrType::Text,
        default: None,
        required: false,
        options: vec![],
        to: None,
        multiple: false,
        description: None,
        built_in: false,
        icon: None,
    };
    ok!(core.type_patch("přání", made.version.as_ref(), &[TypeOp::AddAttribute(attr)]), "type_patch addAttribute on the phone");
    drop(core);
    let phone = fx.notes_on_phone();
    assert_eq!(touched(&before, &phone), BTreeSet::from([YML.to_string()]), "one file is written on the phone");
    assert!(String::from_utf8_lossy(&phone[YML]).contains("key: důvod"), "with the property");

    fx.settle("the run after the new type");
    assert_eq!(fx.on_drive(YML), phone.get(YML).cloned(), "Drive holds the type file with the phone's bytes");
    assert_eq!((fx.notes_on_phone(), fx.notes_on_drive()), (phone.clone(), phone), "and nothing else changed on either side");
    fx.quiet("after the new type");
}

#[test]
fn fr_syn_06_ac74_type_changes_reach_drive_created_and_deleted_property() {
    created_type_and_property();
    let fx = in_step();
    fx.delete_property_on_the_phone();
    let phone = fx.notes_on_phone();
    fx.settle("the run after the deleted property");
    for p in [DUNA, BABICKA, KNIZKA_YML] {
        assert_eq!(fx.on_drive(p), phone.get(p).cloned(), "Drive holds {p} with the phone's bytes");
    }
    assert_eq!((fx.notes_on_phone(), fx.notes_on_drive()), (phone.clone(), phone), "both sides hold exactly the phone's files");
    assert_eq!(fx.copies(), BTreeSet::new(), "no conflict copy");
    assert_eq!(fx.engine.conflicts(), vec![], "no conflict is listed");
    fx.quiet("after the deleted property");
}

#[test]
fn fr_syn_06_ac74_type_changes_reach_drive_note_edited_on_drive() {
    let fx = in_step();
    fx.delete_property_on_the_phone();
    let phone = fx.notes_on_phone();
    let theirs = fx.edit_on_drive(DUNA, "Písečná planeta.", "Písečná planeta, čteno na Macu.");
    fx.settle("the run after the deleted property and Drive's edit of Duna");

    let copy = copy_of(DUNA);
    assert_eq!(fx.copies(), BTreeSet::from([copy.clone()]), "one conflict copy, of Duna");
    let both = set(&[phone[DUNA].clone(), theirs]);
    assert_eq!(set(&[fx.local(DUNA).unwrap_or_default(), fx.local(&copy).unwrap_or_default()]), both, "the phone keeps its version and Drive's, one as the copy");
    assert_eq!(set(&[fx.on_drive(DUNA).unwrap_or_default(), fx.on_drive(&copy).unwrap_or_default()]), both, "and so does Drive");
    assert!(
        fx.engine.conflicts().iter().any(|c| c.kind == ConflictKind::Both && c.path == DUNA && c.copy.as_deref() == Some(copy.as_str())),
        "Conflicts lists the pair (RA25): {:?}",
        fx.engine.conflicts()
    );
    for p in [BABICKA, KNIZKA_YML] {
        assert_eq!(fx.local(p), phone.get(p).cloned(), "{p} keeps the phone's bytes");
        assert_eq!(fx.on_drive(p), phone.get(p).cloned(), "Drive holds {p} with the phone's bytes");
    }
    fx.quiet("after the conflict");
}

#[test]
fn fr_syn_06_ac74_type_changes_reach_drive_deleted_type() {
    let fx = in_step();
    let before = fx.notes_on_phone();
    let gone = [DUNA, BABICKA, KYTICE, SABLONA, KNIZKA_YML];
    let ids: Vec<RemoteId> = gone.iter().map(|p| inode_id(&fx.drive.join(p))).collect();
    fx.job_on_the_phone(JobOp::TypeDelete { r#type: "knížka".into() });
    let phone = fx.notes_on_phone();
    let want: BTreeSet<String> = gone.iter().flat_map(|p| [p.to_string(), format!(".trash/{p}")]).collect();
    assert_eq!(touched(&before, &phone), want, "the job moved the three objects, the template and the type file to .trash/");

    fx.settle("the run after the deleted type");
    assert_eq!(fx.notes_on_phone(), phone, "the run changes nothing on the phone");
    for (p, id) in gone.iter().zip(&ids) {
        assert_eq!(fx.on_drive(p), None, "{p} is gone from its place on Drive");
        let (trashed, bytes) = (format!(".trash/{p}"), before.get(*p).cloned());
        if *p == KNIZKA_YML && fx.on_drive(&trashed).is_none() {
            assert!(std::fs::read(fx.remote_dir.join("trash").join(&id.0)).ok() == bytes, "{p} is in Drive's own trash with its bytes, as it isn't in {trashed}");
            continue;
        }
        assert!(fx.on_drive(&trashed) == bytes, "Drive holds {trashed} with the bytes from before");
        assert_eq!(&inode_id(&fx.drive.join(&trashed)), id, "{trashed} is the same Drive file, moved (D-2745)");
    }
    let yml = format!(".trash/{KNIZKA_YML}");
    let but_yml = |mut t: BTreeMap<String, Vec<u8>>| {
        t.remove(&yml);
        t
    };
    assert_eq!(but_yml(fx.notes_on_drive()), but_yml(phone), "Drive holds exactly the phone's files otherwise");
    assert_eq!(fx.copies(), BTreeSet::new(), "no conflict copy");
    fx.quiet("after the deleted type");
}
