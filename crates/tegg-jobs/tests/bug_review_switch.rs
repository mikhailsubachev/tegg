//! Bugs found by the QA review of the `review-switch` job (FR-TYP-12 AC-8, AC-9; NFR-REL-02), on the vault of
//! `ac_review_switch.rs`.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::{open_core, read_text, repo_root, run_job, sandbox, write_raw};
use review_setup::*;
use tags_setup::{confirm_when_asked, run_confirmed};
use tegg_core::CoreEvent;
use tegg_jobs::testing::NodeTransformer;
use tegg_jobs::{JobId, JobOp, JobPoint, Phase, RetryOutcome, SkipReason, Transformed, Transformer};

fn switch(r#type: &str, on: bool) -> JobOp {
    JobOp::ReviewSwitch { r#type: r#type.into(), on }
}

/// Review switch on / off, Porada (or Nápad k ověření) open with unsaved text that the editor saves with the job's line.
fn switched_with_typed_text(key: &str, on: bool, path: &str, then: impl FnOnce(&tegg_core::Core, JobId, &std::path::Path, &str)) {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (disk, base) = ok!(core.read_note(path, std::time::SystemTime::now()), "read");
    let live = format!("{}Neuložený text v editoru.\n", String::from_utf8_lossy(&disk));
    core.jobs().editor_open(path);
    let events = core.events();
    let job = ok!(core.jobs().start(switch(key, on)), "start review-switch");
    ok!(confirm_when_asked(&core, job), "confirm");
    let engine = ok!(NodeTransformer::from_repo(&repo_root()), "NodeTransformer");
    let deadline = Instant::now() + Duration::from_secs(30);
    while Instant::now() < deadline {
        if let Ok(CoreEvent::JobTransform { source, ops, live: true, .. }) = events.recv_timeout(Duration::from_millis(200)) {
            if tegg_format::nfc(&source) == path {
                let Ok(Transformed::Bytes(bytes, _)) = engine.transform(path, live.as_bytes(), &ops) else { panic!("setup: the op changes the live text") };
                ok!(core.write_note(path, &bytes, Some(&base)), "the editor saves");
                break;
            }
        }
    }
    let report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    core.jobs().editor_close(path);
    then(&core, job, &root, &live);
}

#[test]
fn bug_v0191_fr_typ_12_ac8_undo_keeps_text_typed_while_the_job_wrote() {
    for (key, on, path, yml) in [("schůzka", true, PORADA_T, SCHUZKA_YML), ("nápad", false, NAPAD_T, NAPAD_YML)] {
        switched_with_typed_text(key, on, path, |core, job, root, live| {
            let (_, u) = ok!(run_job(core, JobOp::Undo { job }), "Undo");
            assert_eq!(u.phase, Phase::Done, "{u:?}");
            let t = some!(read_text(root, path), "the note");
            assert!(t.contains("Neuložený text v editoru.\n"), "{path}: the typed text stays (NFR-REL-02):\n{t}");
            assert_eq!(t.contains("\nreview: "), live.contains("\nreview: "), "{path}: the review state is as before");
            assert_eq!(read_text(root, yml), Some(ty(yml)), "the type file too");
            let (_, r) = ok!(run_job(core, JobOp::Redo { job }), "Redo");
            assert_eq!(r.phase, Phase::Done, "{r:?}");
            let t = some!(read_text(root, path), "the note");
            assert!(t.contains("Neuložený text v editoru.\n") && t.contains("\nreview: reviewed\n") == on, "{path}: Redo switches it again:\n{t}");
        });
    }
}

#[test]
fn bug_v0191_fr_typ_12_ac9_retry_after_the_workflow_was_switched_back_writes_nothing() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (r, once) = (root.clone(), Mutex::new(false));
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if tegg_format::nfc(path) == PORADA_T) && !std::mem::replace(&mut *once.lock().unwrap(), true) {
            write_raw(&r, PORADA_T, format!("{}Dopsáno jinde.\n", ty(PORADA_T)).as_bytes());
        }
    })));
    let (job, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "on");
    core.jobs().set_point_hook(None);
    assert_eq!(report.skipped.len(), 1, "setup: Porada is skipped");
    ok!(run_confirmed(&core, switch("schůzka", false)), "off again");
    let before = read_text(&root, PORADA_T);
    let r = ok!(core.jobs().retry(job, PORADA_T), "Retry");
    assert_eq!(r, RetryOutcome::Skipped(SkipReason::Changed), "the workflow is off now");
    assert_eq!(read_text(&root, PORADA_T), before, "no review state in a type without the workflow");
}

const N: &str = "Nápady/Seznamy.md";
fn note(header: &str, modified: &str, body: &str) -> String {
    format!("---\nid: 01JB0T00000000000000RS0901\ntype: nápad\ntitle: Seznamy\n{}---\n{body}", header.replace("{M}", modified))
}

/// Nápad N with `text` is open with `live` in the editor, which saves it with the job's change and then `after`. Cancel
/// before that save when `cancel`, else Undo. Answers what N then holds and whether it was listed as skipped.
fn reversed(op: JobOp, text: &str, live: &str, after: impl Fn(String) -> String, cancel: bool) -> (String, bool) {
    let sb = sandbox();
    let root = types_vault(&sb);
    write_raw(&root, N, text.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, base) = ok!(core.read_note(N, std::time::SystemTime::now()), "read");
    core.jobs().editor_open(N);
    let events = core.events();
    let job = ok!(core.jobs().start(op), "start");
    ok!(confirm_when_asked(&core, job), "confirm");
    let engine = ok!(NodeTransformer::from_repo(&repo_root()), "NodeTransformer");
    let deadline = Instant::now() + Duration::from_secs(30);
    while Instant::now() < deadline {
        if let Ok(CoreEvent::JobTransform { source, ops, live: true, .. }) = events.recv_timeout(Duration::from_millis(200)) {
            if tegg_format::nfc(&source) == N {
                let Ok(Transformed::Bytes(bytes, _)) = engine.transform(N, live.as_bytes(), &ops) else { panic!("setup: the op changes the text") };
                if cancel {
                    ok!(core.jobs().cancel(job), "cancel");
                }
                ok!(core.write_note(N, after(String::from_utf8(bytes).expect("setup: UTF-8")).as_bytes(), Some(&base)), "the editor saves");
                break;
            }
        }
    }
    let mut report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
    core.jobs().editor_close(N);
    if cancel {
        assert_eq!(report.phase, Phase::Cancelled, "{report:?}");
    } else {
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        report = ok!(run_job(&core, JobOp::Undo { job }), "Undo").1;
    }
    let skipped = report.skipped.iter().any(|k| tegg_format::nfc(&k.path) == N);
    (some!(read_text(&root, N), "the note"), skipped)
}

#[test]
fn bug_v0191_fr_typ_12_ac8_undo_puts_the_review_entry_back_between_entries() {
    // The editor's save also stamps `modified`.
    for (name, header) in [
        ("the line above occurs twice", "tags:\n  - b\n  - c\nautoři:\n  - b\nreview: unreviewed\nmodified: {M}\n"),
        ("the last entry", "modified: {M}\nreview: unreviewed\n"),
        ("the last entry under a list", "modified: {M}\ntags:\n  - a\nreview: unreviewed\n"),
        ("under a text of several lines", "popis: |\n  a\n\n  b\n\nreview: unreviewed\nmodified: {M}\n"),
        ("over a commented entry", "review: unreviewed\n# místo konání\nmísto: Řež\nmodified: {M}\n"),
        ("under its own comment", "# stav\nreview: unreviewed\nmísto: Řež\nmodified: {M}\n"),
        ("a quoted value", "tags:\n  - b\n  - c\nautoři:\n  - b\nreview: \"unreviewed\"\nmodified: {M}\n"),
    ] {
        for nl in ["\n", "\r\n"] {
            for cancel in [false, true] {
                let eol = |s: String| s.replace('\n', nl);
                let (a, b) = (eol(note(header, "2026-10-02", "Text.\n")), eol(note(header, "2026-10-02", "Text.\nPsáno.\n")));
                let (t, _) = reversed(switch("nápad", false), &a, &b, |s| s.replace("2026-10-02", "2026-12-17"), cancel);
                assert_eq!(t, eol(note(header, "2026-12-17", "Text.\nPsáno.\n")), "{name}, cancel: {cancel}");
            }
        }
    }
}

#[test]
fn bug_v0191_fr_typ_12_ac8_undo_keeps_a_list_that_grew() {
    let h = "tags:\n  - a\nreview: unreviewed\nmodified: {M}\n";
    let grown = "tags:\n  - a\n  - b\nreview: unreviewed\nmodified: {M}\n";
    let (t, _) = reversed(switch("nápad", false), &note(h, "1", "x\n"), &note(grown, "2", "x\n"), |s| s, false);
    assert_eq!(t, note(grown, "2", "x\n"));
}

#[test]
fn bug_v0191_fr_typ_12_ac8_a_state_set_meanwhile_stays_and_the_note_is_listed() {
    let h = "modified: {M}\nreview: unreviewed\n";
    let theirs = note("modified: {M}\nreview: reviewed\n", "2", "x\n");
    for cancel in [false, true] {
        let (t, skipped) = reversed(switch("nápad", false), &note(h, "1", "x\n"), &note(h, "2", "x\n"), |_| theirs.clone(), cancel);
        assert_eq!(t, theirs, "no second review entry");
        assert!(skipped, "listed as not restored");
    }
}

#[test]
fn bug_v0191_fr_typ_04_ac9_undo_of_a_value_removal_keeps_lists_apart_and_typed_text() {
    let h = "tags:\n  - x\n  - y\nautoři:\n  - x\nhodnocení:\n  - x\nmodified: {M}\n";
    let op = JobOp::ValueRemove { r#type: "nápad".into(), key: "hodnocení".into() };
    let (t, _) = reversed(op, &note(h, "1", "x\n"), &note(h, "2", "x\nPsáno.\n"), |s| s, false);
    assert_eq!(t, note(h, "2", "x\nPsáno.\n"));
}
