//! FR-LNK-03 AC-27 "Only a renamable vault's core renames" (D-3601, D-2007; T1), L4: docs/acceptance/android-sync.md
//! § "Renaming a note on the phone", through docs/contracts/android-sync.md §27.1. The core is opened as the Android
//! shell opens it (`Core::open_ext` with `OpenExtras { bulk_jobs: false }`) on the rename fixture (rename.md), and
//! `Jobs::allow_note_rename` is what `open_synced` calls:
//! - without the call a note rename is refused with `Unsupported` and nothing is written;
//! - with it the rename gives rename.md AC-7's bytes and AC-13's file set, `Undo` and `Redo` work, and an interrupted
//!   rename can be finished or undone;
//! - every other op, an interrupted type move and an import stay `Unsupported`, and no tidy job starts.
//!
//! The crash is simulated as in tegg-jobs' `ac_type_move.rs`: a job-point hook panics at a linking file's read, when the
//! note is renamed and journaled. Written from the ACs and the contract only (D-61).

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;

use common::{repo_root, sandbox, snapshot, wait_until, write_raw, Entry, Sandbox};
use tegg_core::{AppDirs, Core, CoreOptions, OpenExtras};
use tegg_jobs::{ImportCtx, ImportJob, InboxJobChange, JobError, JobId, JobOp, JobPoint, JobReport, Phase, ResolveChoice};

const ALFA: &str = "Pages/Alfa.md";
const GAMA: &str = "Pages/Gama.md";
const ODKAZY: &str = "Pages/Odkazy.md";
const VLASTNOSTI: &str = "Books/Vlastnosti.md";
const DEN: &str = "Daily/2026-10-14.md";
const SABLONA: &str = "_templates/Page/Page.md";
const WINDOWS: &str = "Pages/Windows.md";
const BETA: &str = "Pages/Beta.md";
/// A Task outside `Tasks/`, as in ac_android_jobs.rs: the desktop's tidy job would move it.
const STRAY: &str = "Pages/Zavolat Petrovi.md";
const STRAY_TEXT: &str = "---\nid: 01JAND1STRAY00000000000000\ntype: task\ntitle: Zavolat Petrovi\nstatus: todo\n---\nZavolat Petrovi kvůli chalupě.\n";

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

// ------------------------------------------------------------------------------------------------ setup

fn copy_tree(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("setup: mkdir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        let t = to.join(e.file_name());
        if e.file_type().expect("setup: type").is_dir() {
            copy_tree(&e.path(), &t);
        } else {
            std::fs::copy(e.path(), &t).expect("setup: copy");
        }
    }
}
/// The rename fixture (without its README), `new-empty/.tegg/` and the Stray.
fn rename_vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Trezor");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_tree(&fx.join("rename"), &root);
    std::fs::remove_file(root.join("README.md")).expect("setup: README.md");
    copy_tree(&fx.join("new-empty/.tegg"), &root.join(".tegg"));
    write_raw(&root, STRAY, STRAY_TEXT.as_bytes());
    root
}
fn fixture_text(rel: &str) -> String {
    std::fs::read_to_string(repo_root().join("tests/fixtures/vaults/rename").join(rel)).expect("setup: fixture file")
}
fn read_text(root: &Path, rel: &str) -> Option<String> {
    std::fs::read(root.join(rel)).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}
/// The Android shell's core (`bulk_jobs: false`), or the desktop's, indexed and with the real `@tegg/doc` transformer.
fn open(root: &Path, dirs: &AppDirs, bulk_jobs: bool) -> Core {
    let core = ok!(Core::open_ext(root, dirs, CoreOptions { watch: false, sync: None }, OpenExtras { bulk_jobs }), "Core::open_ext");
    assert!(core.wait_idle(Duration::from_secs(120)), "the index becomes idle");
    let t = ok!(tegg_jobs::testing::NodeTransformer::from_repo(&repo_root()), "NodeTransformer (npm run build --prefix packages/doc)");
    core.jobs().set_transformer(Arc::new(t));
    core
}
/// The core of a vault with built-in sync: `open_synced` allows note renames (§27.2).
fn open_renamable(root: &Path, dirs: &AppDirs) -> Core {
    let core = open(root, dirs, false);
    core.jobs().allow_note_rename();
    core
}
fn run(core: &Core, op: JobOp) -> Result<(JobId, JobReport), String> {
    let job = core.jobs().start(op.clone()).map_err(|e| format!("start({op:?}): {e:?}"))?;
    let report = core.jobs().wait(job, Duration::from_secs(60)).ok_or_else(|| format!("no report for job {job} within 60 s"))?;
    Ok((job, report))
}
fn to_gama() -> JobOp {
    JobOp::NoteRename { path: ALFA.into(), title: "Gama".into() }
}

type Files = BTreeMap<String, Entry>;
fn changed(a: &Files, b: &Files) -> BTreeSet<String> {
    a.keys().chain(b.keys()).filter(|k| a.get(*k) != b.get(*k)).cloned().collect()
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|s| s.to_string()).collect()
}
/// Every file's content (hash and length), without mtimes and inodes; folders left out.
fn bytes(s: &Files) -> BTreeMap<String, (u64, u64)> {
    s.iter().filter(|(k, _)| !k.ends_with('/')).map(|(k, e)| (k.clone(), (e.bytes_hash, e.len))).collect()
}
fn unsupported<T: std::fmt::Debug>(r: Result<T, JobError>, what: &str) {
    assert!(matches!(r, Err(JobError::Unsupported)), "{what} → JobError::Unsupported; got {r:?}");
}

/// Odkazy after Alfa → Gama (rename.md AC-7): every link form kept, near misses unchanged.
fn odkazy_after_gama() -> String {
    fixture_text(ODKAZY)
        .replacen("[[Alfa]]\n", "[[Gama]]\n", 1)
        .replace("[[Alfa|vlastní text]]", "[[Gama|vlastní text]]")
        .replace("\n[[Alfa#Úvod]]", "\n[[Gama#Úvod]]")
        .replace("[[Alfa#^b1]]", "[[Gama#^b1]]")
        .replace("![[Alfa]]", "![[Gama]]")
        .replace("![[Alfa#Úvod]]", "![[Gama#Úvod]]")
        .replace("[[Pages/Alfa]]", "[[Pages/Gama]]")
        .replace("[[Alfa.md]]", "[[Gama.md]]")
        .replace("[Alfa](Alfa.md)", "[Gama](./Gama.md)")
        .replace("[jinak](../Pages/Alfa.md)", "[jinak](../Pages/Gama.md)")
}
fn no_modified(t: &str) -> String {
    t.lines().map(|l| if l.starts_with("modified:") { "modified: <x>" } else { l }).collect::<Vec<_>>().join("\n")
}
fn assert_renamed(root: &Path, what: &str) {
    assert!(!root.join(ALFA).exists(), "{what}: Pages/Alfa.md is gone");
    let gama = read_text(root, GAMA);
    let want = fixture_text(ALFA).replace("title: Alfa", "title: Gama").replace("[[Alfa#Úvod]]", "[[Gama#Úvod]]");
    assert_eq!(gama.as_deref().map(no_modified), Some(no_modified(&want)), "{what}: Pages/Gama.md has title: Gama and its self-link follows");
    assert_eq!(read_text(root, ODKAZY), Some(odkazy_after_gama()), "{what}: every link form in Odkazy follows, every other byte kept (AC-7)");
}

/// Starts `op` on a desktop core and kills the job at Odkazy's read, after the note's own move (rename.md AC-17).
fn killed_before_odkazy(root: &Path, dirs: &AppDirs, op: JobOp) {
    let core = open(root, dirs, true);
    let reached = Arc::new(AtomicBool::new(false));
    let r = reached.clone();
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if path == ODKAZY) {
            r.store(true, Ordering::SeqCst);
            panic!("simulated SIGKILL before Odkazy's rewrite");
        }
    })));
    ok!(core.jobs().start(op), "setup: start the job to kill");
    assert!(wait_until(Duration::from_secs(30), || reached.load(Ordering::SeqCst)).is_some(), "setup: the job reached Odkazy");
    drop(core);
    assert!(!root.join(ALFA).exists(), "setup: the note was moved before the crash");
    assert_eq!(read_text(root, ODKAZY), Some(fixture_text(ODKAZY)), "setup: Odkazy still has its old links");
}

/// Every op of the engine except a note rename, `Undo` and `Redo`.
fn other_ops() -> Vec<(&'static str, JobOp)> {
    vec![
        ("FolderMove (tidy)", JobOp::FolderMove { r#type: None, to_folder: None }),
        ("FolderMove (folder save)", JobOp::FolderMove { r#type: Some("task".into()), to_folder: Some("Úkoly".into()) }),
        ("TagRename", JobOp::TagRename { from: "práce".into(), to: "zaměstnání".into() }),
        ("TagDelete", JobOp::TagDelete { tag: "práce".into(), keep_text: true }),
        ("Merge", JobOp::Merge { keep: BETA.into(), others: vec![ALFA.into()] }),
        ("KeyRename", JobOp::KeyRename { r#type: "task".into(), from: "status".into(), to: "stav".into() }),
        ("ValueRemove", JobOp::ValueRemove { r#type: "task".into(), key: "status".into() }),
        ("ReviewSwitch", JobOp::ReviewSwitch { r#type: "task".into(), on: true }),
        ("TypeMove (one note)", JobOp::TypeMove { paths: vec![STRAY.into()], to_type: "page".into(), mapping: vec![], review: false, bulk: false }),
        ("TypeMove (bulk)", JobOp::TypeMove { paths: vec![STRAY.into()], to_type: "page".into(), mapping: vec![], review: false, bulk: true }),
        ("TypeDelete", JobOp::TypeDelete { r#type: "book".into() }),
        (
            "Inbox",
            JobOp::Inbox { paths: vec![BETA.into()], change: InboxJobChange::SetReview { value: "reviewed".into(), now: "2026-12-27T10:00:00+01:00".into() } },
        ),
        ("Restore", JobOp::Restore { name: "2026-12-27 10-00-00 tidy.zip".into() }),
        ("QueryRename", JobOp::QueryRename { name: "Otevřené úkoly".into(), title: "Úkoly".into() }),
    ]
}

// ------------------------------------------------------------------------------------------------ FR-LNK-03 AC-27

#[test]
fn fr_lnk_03_ac27_only_note_renames_on_the_phone_refused_then_renames() {
    let sb = sandbox();
    let root = rename_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    unsupported(core.jobs().start(to_gama()), "start(NoteRename) without allow_note_rename");
    unsupported(core.jobs().start_note_rename(ALFA, "Gama", "Alfa"), "start_note_rename without allow_note_rename");
    // fixed-wait: a refused rename must write nothing
    std::thread::sleep(Duration::from_secs(1));
    assert_eq!(changed(&before, &snapshot(&root)), BTreeSet::new(), "refused: nothing is written");

    core.jobs().allow_note_rename();
    let job = ok!(core.jobs().start_note_rename(ALFA, "Gama", "Alfa"), "start_note_rename after allow_note_rename");
    let report = core.jobs().wait(job, Duration::from_secs(60));
    assert_eq!(report.as_ref().map(|r| (r.phase, r.renamed.clone())), Some((Phase::Done, Some((ALFA.to_string(), GAMA.to_string())))), "the rename ends done: {report:?}");
    assert_renamed(&root, "the rename");
    let after = snapshot(&root);
    let written = set(&[ALFA, GAMA, ODKAZY, VLASTNOSTI, DEN, SABLONA, WINDOWS]);
    assert_eq!(changed(&before, &after), written, "only the note and the files that link to it change (AC-13)");

    let (_, undo) = ok!(run(&core, JobOp::Undo { job }), "Undo of the rename");
    assert_eq!(undo.phase, Phase::Done, "Undo ends done: {undo:?}");
    assert_eq!(bytes(&snapshot(&root)), bytes(&before), "Undo restores every path and every file's bytes");

    let (_, redo) = ok!(run(&core, JobOp::Redo { job }), "Redo of the rename");
    assert_eq!(redo.phase, Phase::Done, "Redo ends done: {redo:?}");
    assert_eq!(bytes(&snapshot(&root)), bytes(&after), "Redo applies the rename to the same bytes");

    // The other entry point, `start` with the op.
    let (_, again) = ok!(run(&core, JobOp::NoteRename { path: GAMA.into(), title: "Čaj".into() }), "start(NoteRename) after allow_note_rename");
    assert_eq!(again.renamed, Some((GAMA.to_string(), "Pages/Čaj.md".to_string())), "renamed again: {again:?}");
}

#[test]
fn fr_lnk_03_ac27_only_note_renames_on_the_phone_interrupted_rename() {
    for choice in [ResolveChoice::Finish, ResolveChoice::Undo] {
        let sb = sandbox();
        let root = rename_vault(&sb);
        let before = snapshot(&root);
        killed_before_odkazy(&root, &sb.dirs, to_gama());
        // Without the call it stays refused, and the journal stays.
        let core = open(&root, &sb.dirs, false);
        let i = core.jobs().interrupted();
        assert_eq!(i.iter().map(|x| (x.from.as_str(), x.to.as_str())).collect::<Vec<_>>(), vec![(ALFA, GAMA)], "one interrupted rename");
        let killed = snapshot(&root);
        unsupported(core.jobs().resolve_interrupted(i[0].job, choice), &format!("resolve_interrupted({choice:?}) without allow_note_rename"));
        assert_eq!(changed(&killed, &snapshot(&root)), BTreeSet::new(), "{choice:?}: nothing is written");
        drop(core);

        let core = open_renamable(&root, &sb.dirs);
        let i = core.jobs().interrupted();
        assert_eq!(i.len(), 1, "{choice:?}: the interrupted rename is still listed: {i:?}");
        let job = ok!(core.jobs().resolve_interrupted(i[0].job, choice), format!("resolve_interrupted({choice:?}) after allow_note_rename"));
        let _ = core.jobs().wait(job, Duration::from_secs(60));
        match choice {
            ResolveChoice::Finish => assert_renamed(&root, "Finish"),
            ResolveChoice::Undo => assert_eq!(bytes(&snapshot(&root)), bytes(&before), "Undo: every path and byte as before the rename"),
        }
        assert_eq!(core.jobs().interrupted(), vec![], "{choice:?}: resolved");
    }
}

/// An import that must not run: `start_import` refuses it before any of its calls.
struct NeverImport;
impl ImportJob for NeverImport {
    fn title(&self) -> String {
        "Prostor".into()
    }
    fn source(&self) -> String {
        "prostor.zip".into()
    }
    fn prepare(&self, _: &ImportCtx<'_>) -> Result<usize, String> {
        Ok(0)
    }
    fn needs_backup(&self, _: &ImportCtx<'_>) -> bool {
        false
    }
    fn backup_time(&self) -> Option<chrono::DateTime<chrono::Utc>> {
        None
    }
    fn write(&self, _: &ImportCtx<'_>) -> Result<(), String> {
        Ok(())
    }
    fn finished(&self, _: Phase, _: Option<&str>) {}
}

#[test]
fn fr_lnk_03_ac27_only_note_renames_on_the_phone_every_other_job_refused() {
    std::env::set_var("TEGG_TEST_QUIET_MS", "200");
    let sb = sandbox();
    let root = rename_vault(&sb);
    let core = open_renamable(&root, &sb.dirs);
    let before = snapshot(&root);
    core.jobs().set_ui_ready();
    for (name, op) in other_ops() {
        unsupported(core.jobs().start(op), &format!("start({name}) after allow_note_rename"));
    }
    unsupported(core.jobs().start_import(Arc::new(NeverImport)), "start_import after allow_note_rename");
    // fixed-wait: no tidy job may move the Stray to Tasks/ (it starts after a quiet time of 200 ms), and nothing is written
    std::thread::sleep(Duration::from_secs(3));
    assert_eq!(changed(&before, &snapshot(&root)), BTreeSet::new(), "the refused jobs wrote nothing and no tidy job ran");
    // The call opened the way for note renames only: this one works in the same core.
    let (_, report) = ok!(run(&core, to_gama()), "a note rename in the same core");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    // fixed-wait: a finished rename must not start a tidy job either
    std::thread::sleep(Duration::from_secs(2));
    assert_eq!(read_text(&root, STRAY).as_deref(), Some(STRAY_TEXT), "the Stray is still in Pages/ after a rename");
}

#[test]
fn fr_lnk_03_ac27_only_note_renames_on_the_phone_interrupted_type_move_refused() {
    let sb = sandbox();
    let root = rename_vault(&sb);
    killed_before_odkazy(&root, &sb.dirs, JobOp::TypeMove { paths: vec![ALFA.into()], to_type: "task".into(), mapping: vec![], review: false, bulk: false });
    let core = open_renamable(&root, &sb.dirs);
    let i = core.jobs().interrupted();
    assert_eq!(i.len(), 1, "one interrupted type move: {i:?}");
    let killed = snapshot(&root);
    for choice in [ResolveChoice::Finish, ResolveChoice::Undo] {
        unsupported(core.jobs().resolve_interrupted(i[0].job, choice), &format!("resolve_interrupted({choice:?}) of a type move"));
    }
    assert_eq!(changed(&killed, &snapshot(&root)), BTreeSet::new(), "nothing is written");
    // Control: the same core renames a note.
    let (_, report) = ok!(run(&core, JobOp::NoteRename { path: BETA.into(), title: "Gama".into() }), "control: a note rename");
    assert_eq!(report.phase, Phase::Done, "control: {report:?}");
}
