//! AC tests of the `review-switch` job (L4): docs/acceptance/types.md FR-TYP-12 AC-1 (nothing to change: only the type
//! file, no backup), AC-5 (on: every object `reviewed`), AC-6 (off: every `review` entry goes), AC-7 (the counts the
//! dialog shows), AC-8 (zip first, type file last, Undo, failed backup, cancel while writing), AC-9 (a file changed by
//! another program, an open note), AC-10 (refusals), AC-11 (the state the type already has). On a temporary copy of the
//! types fixture on APFS (Schůzka: review off, three objects; Nápad: review on, one object; runtime additions are made
//! here) with the real `@tegg/doc` transformer (`NodeTransformer`, D-82; `npm run build --prefix packages/doc`).
//! Interface: docs/contracts/ms4-jobs.md §15.1 (`JobOp::ReviewSwitch { r#type, on }`, flags, `JobError::ReviewLocked`,
//! `UnknownType`, `Core`, labels `backups.label.reviewOn` / `reviewOff`), §15.2 (`TextOp::PutReview`, `RemoveKey`),
//! §15.3 (planner, the type file last through `Host::set_review`), §14.9.2, §14.9.4 (writing, skips, undo, cancel,
//! failure), §5.1 (job points). Written from the ACs and the contract only (D-61). Every API result goes through
//! `ok!`/`some!` or an `assert!` here, so the stubs fail on assertions (TS-I1).
//!
//! `modified` must not change at all here (D-3340), so every byte comparison is exact.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::collections::BTreeSet;
use std::path::Path;
use std::sync::mpsc::{channel, RecvTimeoutError};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::{changed, open_core, open_core_with, read_text, repo_root, run_job, sandbox, set, snapshot, write_raw, RecordingFs};
use moves_setup::{files_only, zip_names};
use review_setup::*;
use tags_setup::{confirm_when_asked, run_confirmed};
use tegg_core::CoreEvent;
use tegg_jobs::testing::NodeTransformer;
use tegg_jobs::{JobError, JobId, JobKind, JobOp, JobPoint, Phase, RetryOutcome, SkipReason, TextOp, Transformed, Transformer};

const REVIEWED: &str = "review: reviewed";

fn switch(r#type: &str, on: bool) -> JobOp {
    JobOp::ReviewSwitch { r#type: r#type.into(), on }
}
fn put() -> Vec<TextOp> {
    vec![TextOp::PutReview { value: "reviewed".into() }]
}
fn remove() -> Vec<TextOp> {
    vec![TextOp::RemoveKey { key: "review".into() }]
}
fn marked(rel: &str) -> String {
    last_entry(&ty(rel), REVIEWED)
}
fn wrote(before: &std::collections::BTreeMap<String, common::Entry>, root: &Path) -> BTreeSet<String> {
    files_only(changed(before, &snapshot(root)))
}
/// Every file of `paths` that isn't its fixture text, for one assertion over several files.
fn not_original(root: &Path, paths: &[&str]) -> Vec<String> {
    paths.iter().filter(|p| read_text(root, p) != Some(ty(p))).map(|p| p.to_string()).collect()
}
/// Waits for `job` to reach `confirm` (its progress event), ≤ 30 s.
fn reached_confirm(rx: &std::sync::mpsc::Receiver<CoreEvent>, job: JobId) -> bool {
    let end = Instant::now() + Duration::from_secs(30);
    while Instant::now() < end {
        if let Ok(CoreEvent::JobProgress(p)) = rx.recv_timeout(Duration::from_millis(50)) {
            if p.job == job && p.phase == Phase::Confirm {
                return true;
            }
            if p.job == job && p.phase.is_final() {
                return false;
            }
        }
    }
    false
}
/// Positions of the recorded file-system operations that land on `path` (writes and renames; not removals).
fn ops_on(fs: &RecordingFs, path: &str) -> Vec<usize> {
    fs.ops().iter().enumerate().filter(|(_, (o, p, _))| p == path && o != "remove_file" && o != "create_dir_all").map(|(i, _)| i).collect()
}

// ------------------------------------------------------------------------------------------------ flags

#[test]
fn fr_typ_12_ac8_review_switch_confirms_backs_up_and_is_undoable_and_cancellable_while_writing() {
    let f = JobKind::ReviewSwitch.flags();
    assert_eq!((f.needs_confirm, f.backup, f.undoable), (true, true, true), "review-switch: confirm, zip, undoable (ms4-jobs §15.1)");
    assert_eq!(f.cancellable, vec![Phase::Planning, Phase::Confirm, Phase::Backup, Phase::Writing], "cancellable in planning, confirm, backup and writing");
    assert_eq!(JobKind::ReviewSwitch.as_str(), "review-switch", "the kind's name");
}

// ------------------------------------------------------------------------------------------------ AC-1

#[test]
fn fr_typ_12_ac1_a_type_without_objects_to_change_writes_only_the_type_file() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let (_, report) = ok!(run_confirmed(&core, switch("prázdný", true)), "review on for Prázdný");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, PRAZDNY_YML), Some(review_on(&ty(PRAZDNY_YML))), "only `review: true` (its object in .trash/ doesn't count)");
    assert_eq!(wrote(&before, &root), set(&[PRAZDNY_YML]), "nothing else is written");
    assert_eq!(zip_names(&sb.dirs), Vec::<String>::new(), "no backup (ms4-jobs §15.1)");
}

// ------------------------------------------------------------------------------------------------ AC-5

#[test]
fn fr_typ_12_ac5_turning_it_on_marks_every_schuzka_reviewed() {
    let sb = sandbox();
    let root = types_vault(&sb);
    // Never written: another type with a state, a template, a trashed object, no frontmatter, invalid frontmatter.
    let others = [
        ("Nápady/Další nápad.md", object(1, "nápad", "Další nápad", "review: unreviewed\n")),
        ("_templates/Schůzka/Schůzka.md", "---\ntype: schůzka\nreview: unreviewed\nmísto:\n---\n## Zápis\n".to_string()),
        (".trash/Schůzky/Zrušená.md", object(2, "schůzka", "Zrušená", "review: unreviewed\n")),
        ("Schůzky/Bez hlavičky.md", "Zápis bez hlavičky.\n".to_string()),
        ("Schůzky/Neplatná.md", "---\ntype: schůzka\ntitle: \"Neuzavřená uvozovka\nreview: unreviewed\n---\nTělo.\n".to_string()),
    ];
    for (p, t) in &others {
        write_raw(&root, p, t.as_bytes());
    }
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let (_, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "review on for Schůzka");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(report.kind, JobKind::ReviewSwitch, "kind review-switch");
    for p in THREE {
        assert_eq!(read_text(&root, p), Some(marked(p)), "{p}: one line `review: reviewed`, the last frontmatter entry; modified and every other byte stay");
    }
    assert_eq!(read_text(&root, SCHUZKA_YML), Some(review_on(&ty(SCHUZKA_YML))), "schůzka.yml gets `review: true`");
    assert_eq!(wrote(&before, &root), set(&[PORADA_T, PRAZDNA, VE_STRANKACH, SCHUZKA_YML]), "no other type, template, trashed object or file without valid frontmatter");
    assert!(report.skipped.is_empty(), "nothing is skipped: {report:?}");
    assert!(core.wait_idle(Duration::from_secs(10)), "indexed");
    assert_eq!(inbox(&core).into_iter().filter(|p| THREE.contains(&p.as_str())).collect::<Vec<_>>(), Vec::<String>::new(), "no Schůzka is in the Inbox (D-3338)");
    assert!(inbox(&core).contains(&NAPAD_T.to_string()), "control: the unreviewed Nápad still is");
}

#[test]
fn fr_typ_12_ac5_an_existing_value_is_replaced_in_place_and_reviewed_ones_are_not_written() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let put_in = [
        ("Schůzky/Nová.md", object(1, "schůzka", "Nová", "review: unreviewed\nmísto: Brno\n"), "review: unreviewed\n", "review: reviewed\n"),
        ("Schůzky/Neznámá.md", object(2, "schůzka", "Neznámá", "review: možná\n"), "review: možná\n", "review: reviewed\n"),
        ("Schůzky/Prázdný stav.md", object(3, "schůzka", "Prázdný stav", "review:\n"), "review:\n", "review: reviewed\n"),
        ("Schůzky/V uvozovkách.md", object(4, "schůzka", "V uvozovkách", "review: \"unreviewed\"\n"), "review: \"unreviewed\"\n", "review: \"reviewed\"\n"),
        ("Schůzky/Velké písmeno.md", object(5, "Schůzka", "Velké písmeno", "review: unreviewed\n"), "review: unreviewed\n", "review: reviewed\n"),
        ("Schůzky/Windows.md", object(6, "schůzka", "Windows", "review: unreviewed\n").replace('\n', "\r\n"), "review: unreviewed\r\n", "review: reviewed\r\n"),
    ];
    for (p, t, _, _) in &put_in {
        write_raw(&root, p, t.as_bytes());
    }
    let done = [("Schůzky/Hotová.md", "review: reviewed\n"), ("Schůzky/Hotová s uvozovkami.md", "review: \"reviewed\"\n")];
    for (i, (p, l)) in done.iter().enumerate() {
        write_raw(&root, p, object(20 + i as u8, "schůzka", "Hotová", l).as_bytes());
    }
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let (_, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "review on for Schůzka");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    for (p, t, from, to) in &put_in {
        assert_eq!(read_text(&root, p), Some(swap(t, from, to)), "{p}: the value replaced in place, every other byte as it was");
    }
    let mut want: BTreeSet<String> = put_in.iter().map(|x| x.0.to_string()).collect();
    want.extend(set(&[PORADA_T, PRAZDNA, VE_STRANKACH, SCHUZKA_YML]));
    assert_eq!(wrote(&before, &root), want, "an object already `reviewed` is not written (bytes, mtime and inode)");
}

#[test]
fn fr_typ_12_ac5_a_system_type_without_a_file_gets_the_built_in_one_with_review_on() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let built_in = read_text(&root, PAGE_YML).expect("setup: page.yml");
    std::fs::remove_file(root.join(PAGE_YML)).expect("setup: delete page.yml");
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, report) = ok!(run_confirmed(&core, switch("page", true)), "review on for Page");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, "Pages/Obyčejná stránka.md"), Some(marked("Pages/Obyčejná stránka.md")), "a Page is marked");
    assert_eq!(read_text(&root, PAGE_YML), Some(review_on(&built_in)), "the built-in text with the one difference (ms4-jobs §15.3)");
    assert_eq!(not_original(&root, &["Pages/Bez hlavičky.md", "Pages/Neplatná hlavička.md", VE_STRANKACH]), Vec::<String>::new(), "no frontmatter, invalid frontmatter and a Schůzka in Pages/ stay");
}

// ------------------------------------------------------------------------------------------------ AC-6

#[test]
fn fr_typ_12_ac6_turning_it_off_removes_every_review_entry() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let entries = [
        ("Nápady/Hotový.md", "review: reviewed\n"),
        ("Nápady/Neznámý.md", "review: možná\n"),
        ("Nápady/Prázdný.md", "review:\n"),
        ("Nápady/S komentářem.md", "# kontrola\nreview: 'unreviewed'\n"),
    ];
    for (i, (p, l)) in entries.iter().enumerate() {
        write_raw(&root, p, object(i as u8 + 1, "nápad", "Zkušební", l).as_bytes());
    }
    let without = object(9, "nápad", "Bez stavu", "");
    write_raw(&root, "Nápady/Bez stavu.md", without.as_bytes());
    let template = "---\nhodnocení: 3\nreview: unreviewed\n---\n## Proč na tom záleží\n";
    write_raw(&root, T_NAPAD, template.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    assert!(inbox(&core).contains(&NAPAD_T.to_string()), "setup: the unreviewed Nápad is in the Inbox");
    let before = snapshot(&root);
    let (_, report) = ok!(run_confirmed(&core, switch("nápad", false)), "review off for Nápad");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, NAPAD_T), Some(swap(&ty(NAPAD_T), "review: unreviewed\n", "")), "Nápad k ověření loses its review line; modified stays");
    for (i, (p, l)) in entries.iter().enumerate() {
        let t = object(i as u8 + 1, "nápad", "Zkušební", l);
        let line = l.split_inclusive('\n').last().unwrap_or(l);
        assert_eq!(read_text(&root, p), Some(swap(&t, line, "")), "{p}: the whole entry goes, whatever its value; a comment above stays");
    }
    assert_eq!(read_text(&root, NAPAD_YML), Some(review_off(&ty(NAPAD_YML))), "nápad.yml gets `review: false`");
    let mut want: BTreeSet<String> = entries.iter().map(|e| e.0.to_string()).collect();
    want.extend(set(&[NAPAD_T, NAPAD_YML]));
    assert_eq!(wrote(&before, &root), want, "a Nápad without the entry, the template and other types (the Daily Note's `review`) are not written");
    assert!(core.wait_idle(Duration::from_secs(10)), "indexed");
    assert_eq!(inbox(&core).into_iter().filter(|p| p.starts_with("Nápady/")).collect::<Vec<_>>(), Vec::<String>::new(), "the Nápady leave the Inbox");
}

// ------------------------------------------------------------------------------------------------ AC-7 (the plan's count)

#[test]
fn fr_typ_12_ac7_the_plan_counts_the_objects_that_change_and_cancel_writes_nothing() {
    let sb = sandbox();
    let root = types_vault(&sb);
    write_raw(&root, "Schůzky/Hotová.md", object(1, "schůzka", "Hotová", "review: reviewed\n").as_bytes());
    write_raw(&root, "Nápady/Bez stavu.md", object(2, "nápad", "Bez stavu", "").as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    for (key, on, want, ops) in [("schůzka", true, THREE.to_vec(), put()), ("nápad", false, vec![NAPAD_T], remove())] {
        let rx = core.events();
        let job = ok!(core.jobs().start(switch(key, on)), format!("start review-switch {key} {on}"));
        assert!(reached_confirm(&rx, job), "{key}: the job stops in confirm (the dialog's step)");
        let plan = some!(core.jobs().plan(job), "the plan in confirm");
        assert_eq!(plan.kind, JobKind::ReviewSwitch, "{key}: kind");
        assert_eq!(plan.counts.files, want.len(), "{key}: the dialog's count is the objects that change");
        assert_eq!(plan.files.iter().map(|f| tegg_format::nfc(&f.path)).collect::<BTreeSet<_>>(), set(&want), "{key}: the objects only, never the type file (ms4-jobs §15.1)");
        for f in &plan.files {
            assert_eq!(f.ops, ops, "{}: one op (ms4-jobs §15.3)", f.path);
        }
        ok!(core.jobs().cancel(job), "Cancel in confirm");
        let report = some!(core.jobs().wait(job, Duration::from_secs(10)), "report");
        assert_eq!(report.phase, Phase::Cancelled, "{report:?}");
    }
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "Cancel writes nothing");
    assert_eq!(zip_names(&sb.dirs), Vec::<String>::new(), "and makes no backup");
}

// ------------------------------------------------------------------------------------------------ AC-8

#[test]
fn fr_typ_12_ac8_one_zip_first_then_the_objects_then_the_type_file() {
    for (key, on, objects, yml, label, plural) in [
        ("schůzka", true, THREE.to_vec(), SCHUZKA_YML, "backups.label.reviewOn", "Schůzky"),
        ("nápad", false, vec![NAPAD_T], NAPAD_YML, "backups.label.reviewOff", "Nápady"),
    ] {
        let sb = sandbox();
        let root = types_vault(&sb);
        {
            let fs = tags_setup::FirstWriteFs::new(&root, &sb.dirs);
            let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
            let (job, report) = ok!(run_confirmed(&core, switch(key, on)), format!("review-switch {key}"));
            assert_eq!(report.phase, Phase::Done, "{report:?}");
            assert_eq!(report.written.iter().map(|p| tegg_format::nfc(p)).filter(|p| !p.starts_with(".tegg/")).count(), objects.len(), "{key}: the objects reported written: {report:?}");
            let z = zip_names(&sb.dirs);
            assert_eq!(z.len(), 1, "{key}: one zip: {z:?}");
            assert!(z[0].ends_with("-review-switch.zip"), "<UTC time>-review-switch.zip: {}", z[0]);
            assert_eq!(fs.zip_before_first_write(), Some(true), "{key}: the zip exists before the first vault write");
            let got = core.backups().first().map(|b| (b.label.key.clone(), b.label.args["plural"].clone()));
            assert_eq!(got, Some((label.to_string(), serde_json::json!(plural))), "{key}: the Backups label (ms4-jobs §15.1)");
            assert_eq!(core.jobs().last_undoable(), Some(job), "{key}: undoable");
        }
        // The order of the writes, on a fresh copy.
        let sb = sandbox();
        let root = types_vault(&sb);
        let fs = RecordingFs::new(&root);
        let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
        let (_, report) = ok!(run_confirmed(&core, switch(key, on)), format!("review-switch {key} again"));
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        let at: Vec<Vec<usize>> = objects.iter().map(|p| ops_on(&fs, p)).collect();
        assert!(at.iter().all(|w| w.len() == 1), "{key}: each object is written once: {at:?}");
        let last = at.iter().flatten().copied().max().unwrap_or(usize::MAX);
        let y = ops_on(&fs, yml);
        assert!(y.len() == 1 && y[0] > last, "{key}: the type file is written once, last: {y:?} after {at:?}");
    }
}

#[test]
fn fr_typ_12_ac8_undo_restores_the_exact_bytes_of_the_objects_and_the_type_file() {
    for (key, on, objects, yml) in [("schůzka", true, THREE.to_vec(), SCHUZKA_YML), ("nápad", false, vec![NAPAD_T], NAPAD_YML)] {
        let sb = sandbox();
        let root = types_vault(&sb);
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let before = snapshot(&root);
        let (job, report) = ok!(run_confirmed(&core, switch(key, on)), format!("review-switch {key}"));
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        let mid = snapshot(&root);
        let mut files = objects.clone();
        files.push(yml);
        assert_eq!(files_only(changed(&before, &mid)), set(&files), "{key}: the job wrote its files");
        let (_, u) = ok!(run_job(&core, JobOp::Undo { job }), "Undo");
        assert_eq!(u.phase, Phase::Done, "{u:?}");
        assert_eq!(not_original(&root, &files), Vec::<String>::new(), "{key}: exact pre-job bytes, the type file too");
        assert_eq!(files_only(changed(&mid, &snapshot(&root))), set(&files), "{key}: Undo writes only the job's files");
    }
}

#[test]
fn fr_typ_12_ac8_undo_skips_and_lists_a_file_changed_since() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (job, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "review on");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    let theirs = format!("{}Dopsáno jinde.\n", marked(PORADA_T));
    write_raw(&root, PORADA_T, theirs.as_bytes());
    core.notify_changed(&[PORADA_T.to_string()]);
    assert!(core.wait_idle(Duration::from_secs(10)), "setup: index idle");
    let (_, u) = ok!(run_job(&core, JobOp::Undo { job }), "Undo");
    assert_eq!(u.phase, Phase::Done, "{u:?}");
    assert_eq!(u.skipped.iter().map(|s| (tegg_format::nfc(&s.path), s.reason)).collect::<Vec<_>>(), vec![(PORADA_T.to_string(), SkipReason::Changed)], "Porada is skipped `changed` and listed");
    assert_eq!(read_text(&root, PORADA_T), Some(theirs), "and keeps the other program's bytes (NFR-REL-02)");
    assert_eq!(not_original(&root, &[PRAZDNA, VE_STRANKACH, SCHUZKA_YML]), Vec::<String>::new(), "the others and the type file are restored");
}

#[test]
fn fr_typ_12_ac8_a_failed_backup_writes_nothing() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    tags_setup::read_only_backups(&sb.dirs);
    let r = run_confirmed(&core, switch("schůzka", true));
    tags_setup::writable_again(&sb.dirs);
    let (_, report) = ok!(r, "review-switch");
    assert_eq!(report.phase, Phase::Failed, "the job ends failed: {report:?}");
    assert!(report.error.as_deref().unwrap_or("").contains("BackupFailed"), "BackupFailed: {:?}", report.error);
    assert_eq!(changed(&before, &snapshot(&root)), BTreeSet::new(), "the vault is byte-identical; the switch stays off");
}

#[test]
fn fr_typ_12_ac8_cancel_while_writing_restores_what_was_written() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    // The job stops right before its second object's write, whichever that is.
    let (at_tx, at_rx) = channel::<()>();
    let (go_tx, go_rx) = channel::<()>();
    let (seen, at_tx, go_rx) = (Mutex::new(0usize), Mutex::new(at_tx), Mutex::new(go_rx));
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if THREE.contains(&tegg_format::nfc(path).as_str())) {
            let n = {
                let mut s = seen.lock().unwrap_or_else(|e| e.into_inner());
                *s += 1;
                *s
            };
            if n == 2 {
                let _ = at_tx.lock().unwrap_or_else(|e| e.into_inner()).send(());
                let _ = go_rx.lock().unwrap_or_else(|e| e.into_inner()).recv_timeout(Duration::from_secs(10));
            }
        }
    })));
    let job = ok!(core.jobs().start(switch("schůzka", true)), "start review-switch");
    ok!(confirm_when_asked(&core, job), "confirm");
    let reached = at_rx.recv_timeout(Duration::from_secs(30)).is_ok();
    let written = not_original(&root, &THREE).len();
    let c = core.jobs().cancel(job);
    let _ = go_tx.send(());
    assert!(reached, "the job reached its second object");
    assert_eq!(written, 1, "one object was written by then");
    assert!(c.is_ok(), "cancellable in writing (ms4-jobs §15.1): {c:?}");
    let report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
    core.jobs().set_point_hook(None);
    assert_eq!(report.phase, Phase::Cancelled, "{report:?}");
    assert_eq!(not_original(&root, &[PORADA_T, PRAZDNA, VE_STRANKACH, SCHUZKA_YML]), Vec::<String>::new(), "what was written is restored; the type file is never written");
}

#[test]
fn fr_typ_12_ac8_a_type_file_changed_meanwhile_fails_the_job_and_restores_the_objects() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let theirs = swap(&ty(SCHUZKA_YML), "color: teal\n", "color: red\n");
    let (r, t) = (root.clone(), theirs.clone());
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if tegg_format::nfc(path) == PORADA_T) {
            write_raw(&r, SCHUZKA_YML, t.as_bytes()); // another program, while the objects are written
        }
    })));
    let res = run_confirmed(&core, switch("schůzka", true));
    core.jobs().set_point_hook(None);
    let (_, report) = ok!(res, "review-switch");
    assert_eq!(report.phase, Phase::Failed, "the type file changed since planning (ms4-jobs §15.3, §14.9.4): {report:?}");
    assert_eq!(read_text(&root, SCHUZKA_YML), Some(theirs), "the other program's type file stays (NFR-REL-02)");
    assert_eq!(not_original(&root, &THREE), Vec::<String>::new(), "the objects are restored: no state without the workflow");
}

// ------------------------------------------------------------------------------------------------ AC-9

#[test]
fn fr_typ_12_ac9_a_schuzka_changed_meanwhile_is_skipped_and_retry_marks_it() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let theirs = format!("{}Dopsáno jinde.\n", ty(PORADA_T));
    let (r, t) = (root.clone(), theirs.clone());
    let once = Mutex::new(false);
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if tegg_format::nfc(path) == PORADA_T) {
            let mut d = once.lock().unwrap_or_else(|e| e.into_inner());
            if !*d {
                *d = true;
                write_raw(&r, PORADA_T, t.as_bytes()); // another program, between the read and the write
            }
        }
    })));
    let res = run_confirmed(&core, switch("schůzka", true));
    core.jobs().set_point_hook(None);
    let (job, report) = ok!(res, "review-switch");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(report.skipped.iter().map(|s| (tegg_format::nfc(&s.path), s.reason)).collect::<Vec<_>>(), vec![(PORADA_T.to_string(), SkipReason::Changed)], "Porada is skipped `changed` and listed");
    assert_eq!(read_text(&root, PORADA_T), Some(theirs.clone()), "Porada keeps the other program's content");
    for p in [PRAZDNA, VE_STRANKACH] {
        assert_eq!(read_text(&root, p), Some(marked(p)), "{p} is still marked");
    }
    assert_eq!(read_text(&root, SCHUZKA_YML), Some(review_on(&ty(SCHUZKA_YML))), "the type file is still written");
    let path = report.skipped[0].path.clone();
    let r = ok!(core.jobs().retry(job, &path), "Retry Porada");
    assert_eq!(r, RetryOutcome::Written, "Retry writes from the current bytes (D-398)");
    assert_eq!(read_text(&root, PORADA_T), Some(last_entry(&theirs, REVIEWED)), "marked now; the other program's text stays");
}

/// The editor side of D-386 in the test: Porada is "open" with unsaved body text; the core sends its op as a live
/// `JobTransform`; the "editor" applies it to its live text with the real engine and saves through `write_note`.
#[test]
fn fr_typ_12_ac9_an_open_schuzka_is_marked_through_its_editor_and_keeps_unsaved_text() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let fs = RecordingFs::new(&root);
    let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
    let (disk, base) = ok!(core.read_note(PORADA_T, std::time::SystemTime::now()), "read Porada");
    let live = format!("{}Neuložený text v editoru.\n", String::from_utf8_lossy(&disk));
    core.jobs().editor_open(PORADA_T);
    let events = core.events();
    let job = ok!(core.jobs().start(switch("schůzka", true)), "start review-switch");
    ok!(confirm_when_asked(&core, job), "confirm");
    let engine = ok!(NodeTransformer::from_repo(&repo_root()), "NodeTransformer");
    let deadline = Instant::now() + Duration::from_secs(30);
    let mut saved = false;
    while Instant::now() < deadline && !saved {
        match events.recv_timeout(Duration::from_millis(200)) {
            Ok(CoreEvent::JobTransform { source, ops, live: true, .. }) if tegg_format::nfc(&source) == PORADA_T => {
                assert_eq!(ops, put(), "the editor gets the put-review op");
                let t = ok!(engine.transform(PORADA_T, live.as_bytes(), &ops), "transform the live document");
                let Transformed::Bytes(bytes, _) = t else {
                    assert!(false, "the live document gets the review line");
                    unreachable!()
                };
                ok!(core.write_note(PORADA_T, &bytes, Some(&base)), "the editor's autosave writes Porada");
                saved = true;
            }
            Ok(_) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    assert!(saved, "the job sent Porada's op to its editor (live JobTransform, D-386)");
    let report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert!(report.written.iter().any(|p| tegg_format::nfc(p) == PORADA_T), "counted written when the editor's save lands: {report:?}");
    assert_eq!(read_text(&root, PORADA_T), Some(last_entry(&live, REVIEWED)), "marked, and the unsaved text is kept");
    assert_eq!(ops_on(&fs, PORADA_T).len(), 1, "written once (the editor's save); the core never wrote it itself");
    assert_eq!(read_text(&root, SCHUZKA_YML), Some(review_on(&ty(SCHUZKA_YML))), "the type file follows");
}

// ------------------------------------------------------------------------------------------------ AC-10

#[test]
fn fr_typ_12_ac10_a_locked_unknown_or_unreadable_type_is_refused_before_any_write() {
    let sb = sandbox();
    let root = types_vault(&sb);
    write_raw(&root, "Pages/Guláš.md", object(1, "recept", "Guláš", "review: unreviewed\n").as_bytes());
    write_raw(&root, "Budoucí/Zítřek.md", object(2, "budoucí", "Zítřek", "review: unreviewed\n").as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    for key in ["quick-note", "daily-note"] {
        for on in [false, true] {
            let r = core.jobs().start(switch(key, on));
            assert!(matches!(r, Err(JobError::ReviewLocked)), "{key}, on: {on}: always on, ReviewLocked: {r:?}");
        }
    }
    for on in [false, true] {
        let r = core.jobs().start(switch("recept", on));
        assert!(matches!(r, Err(JobError::UnknownType)), "recept has no definition, on: {on}: UnknownType: {r:?}");
        let r = core.jobs().start(switch("budoucí", on));
        assert!(matches!(r, Err(JobError::Core(_))), "budoucí.yml is from a newer Tegg and can't be edited, on: {on}: Core: {r:?}");
    }
    assert_eq!(changed(&before, &snapshot(&root)), BTreeSet::new(), "nothing is written");
    assert_eq!(zip_names(&sb.dirs), Vec::<String>::new(), "and no backup is made");
    // The control: a user type starts.
    let r = core.jobs().start(switch("schůzka", true));
    assert!(r.is_ok(), "schůzka starts: {r:?}");
    if let Ok(job) = r {
        let _ = core.jobs().cancel(job);
    }
}

// ------------------------------------------------------------------------------------------------ AC-11

#[test]
fn fr_typ_12_ac11_the_state_the_type_already_has_writes_nothing() {
    let sb = sandbox();
    let root = types_vault(&sb);
    write_raw(&root, "Schůzky/Se stavem.md", object(1, "schůzka", "Se stavem", "review: unreviewed\n").as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    for (key, on) in [("schůzka", false), ("nápad", true)] {
        let (job, report) = ok!(run_confirmed(&core, switch(key, on)), format!("review-switch {key} {on}"));
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        assert_eq!(report.written, Vec::<String>::new(), "{key}: nothing written");
        let plan = some!(core.jobs().plan(job), "the plan");
        assert_eq!((plan.counts.files, plan.files.len()), (0, 0), "{key}: nothing planned (ms4-jobs §15.3)");
    }
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "a leftover state of a Schůzka, the unreviewed Nápad and both type files stay (bytes, mtime and inode)");
    assert_eq!(zip_names(&sb.dirs), Vec::<String>::new(), "no backup");
}
