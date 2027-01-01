//! AR-03 AC-21 "Only the type jobs are allowed" (D-3615, D-2007; T1), L4: docs/acceptance/android-types.md, through
//! docs/contracts/android-types.md §1. The core is opened as the Android shell opens it (`Core::open_ext` with
//! `OpenExtras { bulk_jobs: false }`) on the type-moves fixture, and `Jobs::allow_type_jobs` is what `open_synced` calls:
//! - without the call `ValueRemove`, `ReviewSwitch`, `TypeDelete` and `FolderMove` are refused with `Unsupported` and
//!   nothing is written; `allow_note_rename` alone allows none of them;
//! - with it each of them gives the same files as the same job on a desktop core over an identical vault, its `Undo`
//!   restores every file's bytes and its `Redo` applies it again;
//! - every other op, an interrupted type move, an interrupted note rename and an import stay `Unsupported`, and no tidy
//!   job starts.
//!
//! The desktop half of each comparison also checks the job's own rules on a few files (type-moves.md FR-TYP-04 AC-7,
//! FR-TYP-05 AC-7, FR-STO-01 AC-8; types.md FR-TYP-12 AC-5, AC-6), so that two empty results can't compare equal.
//! Written from the ACs and the contracts only (D-61).

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use common::{fresh_dirs, repo_root, sandbox, snapshot, wait_until, Entry, Sandbox};
use tegg_core::{AppDirs, Core, CoreOptions, OpenExtras};
use tegg_schema::TypeOp;
use tegg_jobs::{ImportCtx, ImportJob, InboxJobChange, JobError, JobId, JobOp, JobPoint, JobReport, Phase, ResolveChoice};

const DUNA: &str = "Knihy/Duna.md";
const BEZ: &str = "Knihy/Bez autora.md";
const ODKAZY: &str = "Pages/Odkazy.md";
const PORADA: &str = "Schůzky/Porada.md";
const RETRO: &str = "Schůzky/Retro.md";
const PLAN: &str = "Quick Notes/Plán.md";
const NAPAD: &str = "Quick Notes/Nápad.md";
const KNIHA_YML: &str = ".tegg/types/kniha.yml";
const SCHUZKA_YML: &str = ".tegg/types/schůzka.yml";
const T_SCHUZKA: &str = "_templates/Schůzka/Schůzka.md";
/// Objects outside their type's folder: the desktop's tidy job would move both (FR-STO-01 AC-9).
const KNIHA_JINDE: &str = "Pages/Kniha jinde.md";
const SCHUZKA_JINDE: &str = "Pages/Schůzka jinde.md";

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
/// `<base>/<name>`: the type-moves fixture (without its README) and `new-empty/.tegg/`.
fn types_vault(sb: &Sandbox, name: &str) -> PathBuf {
    let root = sb.base.join(name);
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_tree(&fx.join("type-moves"), &root);
    std::fs::remove_file(root.join("README.md")).expect("setup: README.md");
    copy_tree(&fx.join("new-empty/.tegg"), &root.join(".tegg"));
    root
}
fn text(root: &Path, rel: &str) -> Option<String> {
    std::fs::read(root.join(rel)).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}
fn fixture(rel: &str) -> String {
    std::fs::read_to_string(repo_root().join("tests/fixtures/vaults/type-moves").join(rel)).expect("setup: fixture file")
}
fn without(t: String, part: &str) -> String {
    assert_eq!(t.matches(part).count(), 1, "setup: {part:?} is in the text once");
    t.replacen(part, "", 1)
}
/// The Android shell's core (`bulk_jobs: false`) or the desktop's, indexed and with the real `@tegg/doc` transformer.
fn open_watching(root: &Path, dirs: &AppDirs, bulk_jobs: bool, watch: bool) -> Core {
    let core = ok!(Core::open_ext(root, dirs, CoreOptions { watch, sync: None }, OpenExtras { bulk_jobs }), "Core::open_ext");
    assert!(core.wait_idle(Duration::from_secs(120)), "the index becomes idle");
    let t = ok!(tegg_jobs::testing::NodeTransformer::from_repo(&repo_root()), "NodeTransformer (npm run build --prefix packages/doc)");
    core.jobs().set_transformer(Arc::new(t));
    core
}
fn open(root: &Path, dirs: &AppDirs, bulk_jobs: bool) -> Core {
    open_watching(root, dirs, bulk_jobs, false)
}
/// Starts `op`, confirms it when it asks (≤ 30 s), and waits for its report (≤ 60 s).
fn run(core: &Core, op: JobOp) -> Result<(JobId, JobReport), String> {
    let job = core.jobs().start(op.clone()).map_err(|e| format!("start({op:?}): {e:?}"))?;
    let end = Instant::now() + Duration::from_secs(30);
    while core.jobs().confirm(job).is_err() && core.jobs().report(job).is_none() {
        if Instant::now() > end {
            return Err(format!("{op:?} neither asked for confirmation nor ended within 30 s"));
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    let report = core.jobs().wait(job, Duration::from_secs(60)).ok_or_else(|| format!("no report for {op:?} within 60 s"))?;
    Ok((job, report))
}
fn run_done(core: &Core, op: JobOp, what: &str) -> JobId {
    let (job, r) = ok!(run(core, op), what);
    assert_eq!((r.phase, r.skipped.len(), r.error.clone()), (Phase::Done, 0, None), "{what} ends done with nothing skipped: {r:?}");
    job
}

type Files = BTreeMap<String, Entry>;
fn changed(a: &Files, b: &Files) -> BTreeSet<String> {
    a.keys().chain(b.keys()).filter(|k| a.get(*k) != b.get(*k)).cloned().collect()
}
/// Every file's content (hash and length), without mtimes and inodes; folders left out.
fn bytes(s: &Files) -> BTreeMap<String, (u64, u64)> {
    s.iter().filter(|(k, _)| !k.ends_with('/')).map(|(k, e)| (k.clone(), (e.bytes_hash, e.len))).collect()
}
/// Paths whose bytes differ between two states (added and gone ones too), for a readable message.
fn differ(a: &Files, b: &Files) -> BTreeSet<String> {
    let (a, b) = (bytes(a), bytes(b));
    a.keys().chain(b.keys()).filter(|k| a.get(*k) != b.get(*k)).cloned().collect()
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|s| s.to_string()).collect()
}
fn unsupported<T: std::fmt::Debug>(r: Result<T, JobError>, what: &str) {
    assert!(matches!(r, Err(JobError::Unsupported)), "{what} → JobError::Unsupported; got {r:?}");
}

fn value_remove() -> JobOp {
    JobOp::ValueRemove { r#type: "kniha".into(), key: "poznámka".into() }
}
fn review(r#type: &str, on: bool) -> JobOp {
    JobOp::ReviewSwitch { r#type: r#type.into(), on }
}
fn type_delete() -> JobOp {
    JobOp::TypeDelete { r#type: "schůzka".into() }
}
fn folder(r#type: &str, to: &str) -> JobOp {
    JobOp::FolderMove { r#type: Some(r#type.into()), to_folder: Some(to.into()) }
}
fn tidy() -> JobOp {
    JobOp::FolderMove { r#type: None, to_folder: None }
}
fn type_ops() -> Vec<(&'static str, JobOp)> {
    vec![
        ("ValueRemove", value_remove()),
        ("ReviewSwitch on", review("schůzka", true)),
        ("ReviewSwitch off", review("quick-note", false)),
        ("TypeDelete", type_delete()),
        ("FolderMove (one type)", folder("kniha", "Četba")),
    ]
}

/// Every op of the engine except the type jobs, a note rename, `TestBackup`, `Undo` and `Redo`.
fn other_ops() -> Vec<(&'static str, JobOp)> {
    vec![
        ("FolderMove (tidy)", tidy()),
        ("FolderMove (no type, a folder)", JobOp::FolderMove { r#type: None, to_folder: Some("Četba".into()) }),
        ("TagRename", JobOp::TagRename { from: "čtení".into(), to: "četba".into() }),
        ("TagDelete", JobOp::TagDelete { tag: "čtení".into(), keep_text: true }),
        ("Merge", JobOp::Merge { keep: PORADA.into(), others: vec![RETRO.into()] }),
        ("KeyRename", JobOp::KeyRename { r#type: "kniha".into(), from: "poznámka".into(), to: "pozn".into() }),
        ("TypeMove (one note)", JobOp::TypeMove { paths: vec![PLAN.into()], to_type: "page".into(), mapping: vec![], review: false, bulk: false }),
        ("TypeMove (bulk)", JobOp::TypeMove { paths: vec![PLAN.into(), NAPAD.into()], to_type: "page".into(), mapping: vec![], review: false, bulk: true }),
        (
            "Inbox",
            JobOp::Inbox { paths: vec![PLAN.into()], change: InboxJobChange::SetReview { value: "reviewed".into(), now: "2027-01-01T10:00:00+01:00".into() } },
        ),
        ("Restore", JobOp::Restore { name: "20270101-100000-type-delete.zip".into() }),
        ("QueryRename", JobOp::QueryRename { name: "Otevřené úkoly".into(), title: "Úkoly".into() }),
        ("Convert", JobOp::Convert),
        ("ReviewBackfill", JobOp::ReviewBackfill),
    ]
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

// ------------------------------------------------------------------------------------------------ refused without it

/// Every type job is refused on `core` and writes nothing.
fn assert_type_jobs_refused(core: &Core, root: &Path, when: &str) {
    let before = snapshot(root);
    for (name, op) in type_ops() {
        unsupported(core.jobs().start(op), &format!("start({name}) {when}"));
    }
    for (name, op) in [("Undo", JobOp::Undo { job: 1 }), ("Redo", JobOp::Redo { job: 1 })] {
        let r = core.jobs().start(op);
        assert!(r.is_err(), "start({name}) of a job that isn't there, {when}: refused; got {r:?}");
    }
    // fixed-wait: the refused jobs must write nothing
    std::thread::sleep(Duration::from_secs(1));
    assert_eq!(changed(&before, &snapshot(root)), BTreeSet::new(), "{when}: nothing is written");
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_refused_without_the_call() {
    let sb = sandbox();
    let root = types_vault(&sb, "Telefon");
    let core = open(&root, &sb.dirs, false);
    assert_type_jobs_refused(&core, &root, "without allow_type_jobs");
    // the missing switch was the reason
    core.jobs().allow_type_jobs();
    run_done(&core, value_remove(), "the same core after allow_type_jobs");
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_note_rename_alone_allows_none() {
    let sb = sandbox();
    let root = types_vault(&sb, "Telefon");
    let core = open(&root, &sb.dirs, false);
    core.jobs().allow_note_rename();
    assert_type_jobs_refused(&core, &root, "after allow_note_rename only");
    // the missing switch was the reason
    core.jobs().allow_type_jobs();
    run_done(&core, value_remove(), "the same core after allow_type_jobs");
}

// ------------------------------------------------------------------------------------------------ the same as the desktop

/// `op` on a desktop core and on the phone's core with `allow_type_jobs`, over identical vaults: the same files after
/// the job, after its Undo (the bytes from before) and after its Redo. Returns the desktop's vault after the job, and
/// what the job changed, both checked by the caller through `desktop`.
fn same_as_desktop(op: JobOp, desktop: impl Fn(&Path, &BTreeSet<String>)) {
    let sb = sandbox();
    let mac = types_vault(&sb, "Mac");
    let before = snapshot(&mac);
    let core = open(&mac, &fresh_dirs(&sb, "data-mac"), true);
    run_done(&core, op.clone(), "desktop: the job");
    drop(core);
    let want = snapshot(&mac);
    desktop(&mac, &differ(&before, &want));

    let phone = types_vault(&sb, "Telefon");
    let start = snapshot(&phone);
    assert_eq!(bytes(&start), bytes(&before), "setup: the two vaults are identical");
    let core = open(&phone, &fresh_dirs(&sb, "data-telefon"), false);
    core.jobs().allow_type_jobs();
    let job = run_done(&core, op.clone(), "phone, after allow_type_jobs: the job");
    let after = snapshot(&phone);
    assert_eq!(differ(&want, &after), BTreeSet::new(), "phone: {op:?} gives the desktop's files, byte for byte");
    let touched: BTreeSet<String> = changed(&start, &after).into_iter().filter(|p| !p.ends_with('/')).collect();
    assert_eq!(touched, differ(&start, &after), "phone: no file is rewritten with the bytes it had (FR-SYN-06)");

    run_done(&core, JobOp::Undo { job }, "phone: Undo");
    assert_eq!(differ(&start, &snapshot(&phone)), BTreeSet::new(), "phone: Undo restores every path and every file's bytes");
    run_done(&core, JobOp::Redo { job }, "phone: Redo");
    assert_eq!(differ(&after, &snapshot(&phone)), BTreeSet::new(), "phone: Redo applies the job to the same bytes");
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_value_remove_as_on_the_desktop() {
    same_as_desktop(value_remove(), |root, touched| {
        assert_eq!(touched, &set(&[DUNA, KNIHA_YML]), "desktop: the one Kniha with a value, and the type file");
        assert_eq!(text(root, DUNA), Some(without(fixture(DUNA), "poznámka: Půjčená od Petra\n")), "desktop: Duna loses its line only");
        assert_eq!(text(root, BEZ), Some(fixture(BEZ)), "desktop: an empty value isn't touched (D-814)");
        assert_eq!(text(root, KNIHA_YML), Some(without(fixture(KNIHA_YML), "  - key: poznámka\n    name: Poznámka\n    type: text\n")), "desktop: kniha.yml loses the property only");
    });
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_review_switch_on_as_on_the_desktop() {
    same_as_desktop(review("schůzka", true), |root, touched| {
        assert_eq!(touched, &set(&[PORADA, RETRO, SCHUZKA_JINDE, SCHUZKA_YML]), "desktop: the three Schůzky and the type file");
        assert!(text(root, PORADA).unwrap_or_default().contains("\nreview: reviewed\n---\n"), "desktop: Porada is reviewed");
        assert_eq!(text(root, SCHUZKA_YML), Some(fixture(SCHUZKA_YML).replace("review: false", "review: true")), "desktop: the type's review is on");
    });
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_review_switch_off_as_on_the_desktop() {
    same_as_desktop(review("quick-note", false), |root, touched| {
        assert_eq!(touched, &set(&[PLAN, ".tegg/types/quick-note.yml"]), "desktop: the one Quick Note with a review entry, and the type file");
        assert_eq!(text(root, PLAN), Some(without(fixture(PLAN), "review: unreviewed\n")), "desktop: Plán loses its review line only");
    });
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_type_delete_as_on_the_desktop() {
    same_as_desktop(type_delete(), |root, touched| {
        let five = [PORADA, RETRO, SCHUZKA_JINDE, T_SCHUZKA, SCHUZKA_YML];
        let want: BTreeSet<String> = five.iter().flat_map(|p| [p.to_string(), format!(".trash/{p}")]).collect();
        assert_eq!(touched, &want, "desktop: the objects, the template and the definition move to .trash/");
        for p in five {
            assert_eq!(text(root, &format!(".trash/{p}")), Some(fixture(p)), "desktop: {p} keeps its bytes in the trash");
        }
    });
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_folder_move_as_on_the_desktop() {
    same_as_desktop(folder("kniha", "Četba"), |root, touched| {
        assert!(touched.contains(KNIHA_YML) && touched.contains(KNIHA_JINDE), "desktop: {touched:?}");
        assert_eq!(text(root, "Četba/Duna.md"), Some(fixture(DUNA)), "desktop: Duna is in Četba/ with its bytes");
        assert_eq!(text(root, KNIHA_YML), Some(fixture(KNIHA_YML).replace("folder: Knihy", "folder: Četba")), "desktop: the type's folder is Četba");
        assert!(root.join(SCHUZKA_JINDE).is_file(), "desktop: a stray of another type stays");
    });
}

/// Quick Notes: Odkazy links to Plán by its path, so this folder move rewrites links in another note.
#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_folder_move_rewrites_links_as_on_the_desktop() {
    same_as_desktop(folder("quick-note", "Poznámky/Rychlé"), |root, touched| {
        assert!(touched.contains(ODKAZY), "desktop: Odkazy's path links follow: {touched:?}");
        let odkazy = text(root, ODKAZY).unwrap_or_default();
        assert!(odkazy.contains("\n[[Poznámky/Rychlé/Plán]]\n"), "desktop: the path link names the new folder: {odkazy}");
        assert!(odkazy.contains("\n`[[Quick Notes/Plán]]`\n"), "desktop: the code span stays");
        assert!(root.join("Poznámky/Rychlé/Plán.md").is_file() && !root.join(PLAN).exists(), "desktop: Plán moved");
    });
}

// ------------------------------------------------------------------------------------------------ everything else refused

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_every_other_job_refused() {
    std::env::set_var("TEGG_TEST_QUIET_MS", "200");
    let sb = sandbox();
    let root = types_vault(&sb, "Telefon");
    // With the watcher on: the desktop starts a tidy job only then (D-819).
    let core = open_watching(&root, &sb.dirs, false, true);
    core.jobs().allow_type_jobs();
    let before = snapshot(&root);
    core.jobs().set_ui_ready();
    for (name, op) in other_ops() {
        unsupported(core.jobs().start(op), &format!("start({name}) after allow_type_jobs"));
    }
    unsupported(core.jobs().start(JobOp::NoteRename { path: DUNA.into(), title: "Písek".into() }), "start(NoteRename) without allow_note_rename");
    unsupported(core.jobs().start_note_rename(DUNA, "Písek", "Duna"), "start_note_rename without allow_note_rename");
    unsupported(core.jobs().start_import(Arc::new(NeverImport)), "start_import after allow_type_jobs");
    // fixed-wait: no tidy job may move the two strays (it would start after a quiet time of 200 ms), and nothing is written
    std::thread::sleep(Duration::from_secs(3));
    assert_eq!(changed(&before, &snapshot(&root)), BTreeSet::new(), "the refused jobs wrote nothing and no tidy job ran");

    // The call opened the way for the type jobs: this one works in the same core, and starts no tidy job either.
    run_done(&core, value_remove(), "a type job in the same core");
    // fixed-wait: a finished type job must not start a tidy job
    std::thread::sleep(Duration::from_secs(3));
    assert_eq!(differ(&before, &snapshot(&root)), set(&[DUNA, KNIHA_YML]), "only the type job's files changed: the strays are still in Pages/");
    drop(core);

    // Positive control: a desktop core of the same vault tidies the strays.
    let mac = types_vault(&sb, "Mac");
    let core = open_watching(&mac, &fresh_dirs(&sb, "data-mac"), true, true);
    core.jobs().set_ui_ready();
    let moved = wait_until(Duration::from_secs(30), || !mac.join(KNIHA_JINDE).exists() && !mac.join(SCHUZKA_JINDE).exists());
    assert!(moved.is_some(), "control: the desktop's tidy job moves the two strays");
}

/// §1: `allow_type_jobs` is independent of `allow_note_rename`; `open_synced` calls both.
#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_with_note_renames() {
    let sb = sandbox();
    let root = types_vault(&sb, "Telefon");
    let core = open(&root, &sb.dirs, false);
    core.jobs().allow_note_rename();
    core.jobs().allow_type_jobs();
    let before = snapshot(&root);
    for (name, op) in other_ops() {
        unsupported(core.jobs().start(op), &format!("start({name}) after both calls"));
    }
    let rename = run_done(&core, JobOp::NoteRename { path: DUNA.into(), title: "Písečná planeta".into() }, "a note rename after both calls");
    assert!(root.join("Knihy/Písečná planeta.md").is_file(), "the note is renamed");
    let renamed = snapshot(&root);
    let switch = run_done(&core, review("schůzka", true), "a type job after the rename");
    run_done(&core, JobOp::Undo { job: switch }, "Undo of the type job");
    assert_eq!(differ(&renamed, &snapshot(&root)), BTreeSet::new(), "the type job is undone, the rename stays");
    run_done(&core, JobOp::Undo { job: rename }, "Undo of the rename");
    assert_eq!(differ(&before, &snapshot(&root)), BTreeSet::new(), "both are undone");
}

// ------------------------------------------------------------------------------------------------ interrupted jobs

/// Runs `op` on a desktop core and kills it when it has read Odkazy, a note that links to the moved one.
fn killed_at_odkazy(root: &Path, dirs: &AppDirs, op: JobOp) {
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
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_other_interrupted_jobs_refused() {
    let ops = [
        ("note rename", JobOp::NoteRename { path: PLAN.into(), title: "Záměr".into() }),
        ("type move", JobOp::TypeMove { paths: vec![PLAN.into()], to_type: "page".into(), mapping: vec![], review: false, bulk: false }),
    ];
    for (name, op) in ops {
        let sb = sandbox();
        let root = types_vault(&sb, "Telefon");
        killed_at_odkazy(&root, &sb.dirs, op);
        let core = open(&root, &sb.dirs, false);
        core.jobs().allow_type_jobs();
        let i = core.jobs().interrupted();
        assert_eq!(i.len(), 1, "one interrupted {name}: {i:?}");
        let killed = snapshot(&root);
        for choice in [ResolveChoice::Finish, ResolveChoice::Undo] {
            unsupported(core.jobs().resolve_interrupted(i[0].job, choice), &format!("resolve_interrupted({choice:?}) of a {name} after allow_type_jobs"));
        }
        assert_eq!(changed(&killed, &snapshot(&root)), BTreeSet::new(), "{name}: nothing is written");
        // The same core runs a type job.
        run_done(&core, value_remove(), "a type job in the same core");
    }
}

/// Runs `op` on a desktop core, then its Undo (`redo`: then also its Redo), and kills that last job when it has read its
/// second file, so that one file is written. Returns the vault's files before `op` and after it.
fn killed_second_half(root: &Path, dirs: &AppDirs, op: JobOp, redo: bool) -> (Files, Files) {
    let core = open(root, dirs, true);
    let before = snapshot(root);
    let job = run_done(&core, op, "setup: the job");
    let after = snapshot(root);
    if redo {
        run_done(&core, JobOp::Undo { job }, "setup: its Undo");
    }
    let reached = Arc::new(AtomicBool::new(false));
    let (r, n) = (reached.clone(), std::sync::atomic::AtomicUsize::new(0));
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { .. }) && n.fetch_add(1, Ordering::SeqCst) == 1 {
            r.store(true, Ordering::SeqCst);
            panic!("simulated SIGKILL before the second file's write");
        }
    })));
    ok!(core.jobs().start(if redo { JobOp::Redo { job } } else { JobOp::Undo { job } }), "setup: start the job to kill");
    assert!(wait_until(Duration::from_secs(30), || reached.load(Ordering::SeqCst)).is_some(), "setup: the job reached its second file");
    drop(core);
    let half = snapshot(root);
    assert!(!differ(&before, &half).is_empty() && !differ(&after, &half).is_empty(), "setup: the vault is between the two states");
    (before, after)
}

/// Resolves the one interrupted job of `core`; `Finish` ends it, `Undo` goes back to the state it started from.
fn resolve_and_check(core: &Core, root: &Path, choice: ResolveChoice, want: &Files, what: &str) {
    let i = core.jobs().interrupted();
    assert_eq!(i.len(), 1, "{what}: one interrupted job: {i:?}");
    let job = ok!(core.jobs().resolve_interrupted(i[0].job, choice), format!("{what}: resolve_interrupted({choice:?})"));
    // As in ac_android_rename.rs: it may be done when the call returns, so its end is the gone journal.
    let _ = core.jobs().wait(job, Duration::from_secs(60));
    assert!(wait_until(Duration::from_secs(30), || core.jobs().interrupted().is_empty()).is_some(), "{what}: {choice:?} ends within 30 s");
    assert_eq!(differ(want, &snapshot(root)), BTreeSet::new(), "{what}: {choice:?} leaves one whole state, byte for byte");
}

fn interrupted_undo_or_redo(op: JobOp) {
    for (redo, choice) in [(false, ResolveChoice::Finish), (false, ResolveChoice::Undo), (true, ResolveChoice::Finish), (true, ResolveChoice::Undo)] {
        let what = format!("an interrupted {} of {op:?}", if redo { "Redo" } else { "Undo" });
        // Control: the desktop resolves it.
        let sb = sandbox();
        let mac = types_vault(&sb, "Mac");
        let dirs = fresh_dirs(&sb, "data-mac");
        // Finishing an Undo and undoing a Redo give the files from before the job.
        let to_before = redo == matches!(choice, ResolveChoice::Undo);
        let (before, after) = killed_second_half(&mac, &dirs, op.clone(), redo);
        resolve_and_check(&open(&mac, &dirs, true), &mac, choice, if to_before { &before } else { &after }, &format!("desktop, {what}"));

        let phone = types_vault(&sb, "Telefon");
        let dirs = fresh_dirs(&sb, "data-telefon");
        let (before, after) = killed_second_half(&phone, &dirs, op.clone(), redo);
        let core = open(&phone, &dirs, false);
        core.jobs().allow_type_jobs();
        resolve_and_check(&core, &phone, choice, if to_before { &before } else { &after }, &format!("phone, {what}"));
    }
}

/// §1: `resolve_interrupted` of an interrupted undo or redo of a type job. (The job itself keeps no journal, ms4-jobs §14.6.)
#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_interrupted_undo_or_redo_of_a_value_remove() {
    interrupted_undo_or_redo(value_remove());
}

#[test]
fn ar_03_ac21_only_type_jobs_on_the_phone_interrupted_undo_or_redo_of_a_folder_move() {
    interrupted_undo_or_redo(folder("kniha", "Četba"));
}

/// android-sync §27.1 ("every other interrupted job stays Unsupported") and android-types §1 ("independent of
/// `allow_note_rename`"): the rename's switch doesn't open the way for an interrupted Undo of a type job.

// ------------------------------------------------------------------------------------------------ AR-03 AC-23

#[test]
fn ar_03_ac23_which_type_changes_need_every_note() {
    for (op, want) in [
        (TypeOp::SetFolder("Knihovna".into()), true),
        (TypeOp::SetReview(true), true),
        (TypeOp::SetReview(false), true),
        (TypeOp::SetName("Svazek".into()), false),
        (TypeOp::RemoveAttribute("poznámka".into()), false),
    ] {
        assert_eq!(op.needs_every_note(), want, "{op:?}");
    }
}
