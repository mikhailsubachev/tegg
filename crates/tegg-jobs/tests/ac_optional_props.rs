//! Slice NH, part three (NH-3), the value-remove job on Aliases and Source (L4, real APFS temporary directories; T1):
//! docs/acceptance/note-header.md FR-TYP-04 AC-11 (removing one from a type and its notes), AC-12 (built-in types, also
//! without a file), FR-TYP-06 AC-6 (Task). Interface: docs/contracts/note-header.md §3.2, §3.3 (`value_remove_start` takes
//! both; the note lines first, then the type file as `RemoveAttribute`), docs/contracts/ms4-jobs.md §14.9
//! (`JobOp::ValueRemove`, skipped, Undo, cancel). Written from the criteria and the contracts only (D-61).
//! Fixture: tests/fixtures/vaults/type-moves plus new-empty/.tegg (an existing vault: no `removed` line); the notes
//! get their `source` or `aliases` at runtime. Every byte comparison is exact.

#[macro_use]
mod common;
mod moves_setup;
mod tags_setup;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::channel;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use common::{changed, open_core, read_bytes, read_text, sandbox, set, snapshot, write_raw, Sandbox};
use moves_setup::*;
use tags_setup::{confirm_when_asked, run_confirmed};
use tegg_core::Core;
use tegg_jobs::{JobError, JobOp, JobPoint, Phase, RetryOutcome, SkipReason};

const SMAZANA: &str = ".trash/Knihy/Smazaná kniha.md";
const UKOL: &str = "Tasks/Vrátit knihu.md";
const PAGE_YML: &str = ".tegg/types/page.yml";
const TASK_YML: &str = ".tegg/types/task.yml";
/// kniha.yml's lists, all naming both.
const LISTS: &str = "preview: [autor, source, aliases]\ncard: [body, source, aliases, stav]\nhidden: [aliases, source, isbn]\ncolumns: [source, aliases, stav]\n";

/// One property's lines in the notes.
struct Case {
    key: &'static str,
    name: &'static str,
    /// Duna: one line. Babička: a value over several lines. Bez autora: no value.
    duna: &'static str,
    babicka: &'static str,
    bez: &'static str,
    other: &'static str,
    lists_after: &'static str,
}
const CASES: [Case; 2] = [
    Case {
        key: "source",
        name: "Source",
        duna: "source: \"[[Babička]]\"\n",
        babicka: "source: >-\n  Z antikvariátu\n  v Brně\n",
        bez: "source:\n",
        other: "source: cizí\n",
        lists_after: "preview: [autor, aliases]\ncard: [body, aliases, stav]\nhidden: [aliases, isbn]\nremoved: [source]\ncolumns: [aliases, stav]\n",
    },
    Case {
        key: "aliases",
        name: "Aliases",
        duna: "aliases: [Písek, Arrakis]\n",
        babicka: "aliases:\n  - Bára\n  - Stará paní\n",
        bez: "aliases: []\n",
        other: "aliases: [Cizí]\n",
        lists_after: "preview: [autor, source]\ncard: [body, source, stav]\nhidden: [source, isbn]\nremoved: [aliases]\ncolumns: [source, stav]\n",
    },
];

fn remove(ty: &str, key: &str) -> JobOp {
    JobOp::ValueRemove { r#type: ty.into(), key: key.into() }
}
fn duna(lines: &str) -> String {
    fx_swap(DUNA, &[("nálada: dobrá\n", &format!("nálada: dobrá\n# odkud ji mám\n{lines}"))])
}
/// Babička has CRLF line endings and no final newline in the fixture; its new lines follow.
fn babicka(lines: &str) -> String {
    fx_swap(BABICKA, &[("stav: Rozečtená\r\n", &format!("stav: Rozečtená\r\n{}", lines.replace('\n', "\r\n")))])
}
fn bez(lines: &str) -> String {
    fx_swap(BEZ, &[("poznámka:\n", &format!("poznámka:\n{lines}"))])
}
fn clanek(lines: &str) -> String {
    fx_swap(CLANEK, &[("poznámka: cizí\n", &format!("poznámka: cizí\n{lines}"))])
}
fn sablona(lines: &str) -> String {
    fx_swap(T_KNIHA, &[("stav: Rozečtená\n", &format!("stav: Rozečtená\n{lines}"))])
}
fn smazana(lines: &str) -> String {
    format!("---\nid: 01JB4E0000000000000000N301\ntype: kniha\ntitle: Smazaná kniha\n{lines}---\nV koši.\n")
}
fn kniha(lists: &str) -> String {
    fx_swap(KNIHA_YML, &[("preview: [autor, stav]\n", lists)])
}
fn vault(sb: &Sandbox, c: &Case) -> PathBuf {
    let root = moves_vault(sb);
    write_raw(&root, DUNA, duna(c.duna).as_bytes());
    write_raw(&root, BABICKA, babicka(c.babicka).as_bytes());
    write_raw(&root, BEZ, bez(c.bez).as_bytes());
    write_raw(&root, CLANEK, clanek(c.other).as_bytes());
    write_raw(&root, T_KNIHA, sablona(c.duna).as_bytes());
    write_raw(&root, SMAZANA, smazana(c.duna).as_bytes());
    write_raw(&root, KNIHA_YML, kniha(LISTS).as_bytes());
    root
}
fn wrote(before: &std::collections::BTreeMap<String, common::Entry>, root: &Path) -> BTreeSet<String> {
    files_only(changed(before, &snapshot(root)))
}
fn usage(core: &Core, ty: &str, key: &str) -> Option<usize> {
    core.type_usage(ty).values.get(key).map(|n| *n as usize)
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-11

#[test]
fn fr_typ_04_ac11_removing_aliases_or_source() {
    for c in &CASES {
        let sb = sandbox();
        let root = vault(&sb, c);
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        assert_eq!(usage(&core, "kniha", c.key), Some(2), "{}: two Knihy have a value (the dialog's number)", c.key);
        let before = snapshot(&root);
        let (job, report) = ok!(run_confirmed(&core, remove("kniha", c.key)), "value-remove");
        assert_eq!(report.phase, Phase::Done, "{}: {report:?}", c.key);
        let plan = some!(core.jobs().plan(job), "the plan");
        assert_eq!((plan.counts.files, plan.counts.empty), (2, 1), "{}: from 2 Knihy; 1 has no value", c.key);
        // Only the entry with its value lines leaves a note.
        assert_eq!(read_text(&root, DUNA), Some(duna("")), "{}: Duna loses its one line; the comment above and `modified` stay", c.key);
        assert_eq!(read_text(&root, BABICKA), Some(babicka("")), "{}: Babička loses the key with its value lines, and nothing else", c.key);
        assert_eq!(read_text(&root, KNIHA_YML), Some(kniha(c.lists_after)), "{}: `removed`, and out of preview, card, hidden and columns", c.key);
        assert_eq!(wrote(&before, &root), set(&[DUNA, BABICKA, KNIHA_YML]), "{}: not the empty one, another type's, the template or the trashed one (bytes, mtime, inode)", c.key);
        let z = zip_names(&sb.dirs);
        assert!(z.len() == 1 && z[0].ends_with("-value-remove.zip"), "{}: one backup: {z:?}", c.key);
        let label = core.backups().first().map(|b| (b.label.key.clone(), b.label.args.to_string())).unwrap_or_default();
        assert!(label.0 == "backups.label.valueRemove" && label.1.contains(c.name), "{}: the backup names the property: {label:?}", c.key);
        // Undo: the exact bytes of every note and of the type file.
        let (_, u) = ok!(common::run_job(&core, JobOp::Undo { job }), "Undo");
        assert_eq!(u.phase, Phase::Done, "{}: {u:?}", c.key);
        assert_eq!(read_text(&root, DUNA), Some(duna(c.duna)), "{}: Undo: Duna", c.key);
        assert_eq!(read_text(&root, BABICKA), Some(babicka(c.babicka)), "{}: Undo: Babička", c.key);
        assert_eq!(read_text(&root, KNIHA_YML), Some(kniha(LISTS)), "{}: Undo: kniha.yml", c.key);
        assert_eq!(wrote(&before, &root), set(&[DUNA, BABICKA, KNIHA_YML]), "{}: Undo writes nothing else", c.key);
    }
}

#[test]
fn fr_typ_04_ac11_a_value_over_several_lines_goes_whole() {
    // Starý zápis has LF endings; the value is the note's last key before `created`, then its very last key.
    for c in &CASES {
        for at in ["autor: Neznámý\n", "modified: 2026-10-01T09:00:00+02:00\n"] {
            let sb = sandbox();
            let root = vault(&sb, c);
            write_raw(&root, STARY, fx_swap(STARY, &[(at, &format!("{at}{}", c.babicka))]).as_bytes());
            let core = ok!(open_core(&root, &sb.dirs, false), "open");
            let (_, report) = ok!(run_confirmed(&core, remove("kniha", c.key)), "value-remove");
            assert_eq!(report.phase, Phase::Done, "{}: {report:?}", c.key);
            assert_eq!(read_text(&root, STARY), Some(fx(STARY)), "{} after {at:?}: the key and all its value lines go; every other byte stays", c.key);
        }
    }
}

#[test]
fn fr_typ_04_ac11_with_an_item_the_item_goes_too() {
    let c = &CASES[0];
    let sb = sandbox();
    let root = vault(&sb, c);
    let item = "attributes:\n  - key: source\n    name: Zdroj\n    type: text\n";
    let with = fx_swap(KNIHA_YML, &[("attributes:\n", item)]);
    write_raw(&root, KNIHA_YML, with.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (job, report) = ok!(run_confirmed(&core, remove("kniha", "source")), "value-remove");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, KNIHA_YML), Some(fx_swap(KNIHA_YML, &[("preview: [autor, stav]\n", "preview: [autor, stav]\nremoved: [source]\n")])), "the item Zdroj goes and `removed` names the key");
    let (_, u) = ok!(common::run_job(&core, JobOp::Undo { job }), "Undo");
    assert_eq!(u.phase, Phase::Done, "{u:?}");
    assert_eq!(read_text(&root, KNIHA_YML), Some(with), "Undo brings the renamed property back");
}

#[test]
fn fr_typ_04_ac11_a_note_changed_meanwhile_is_skipped_and_listed() {
    let c = &CASES[0];
    let sb = sandbox();
    let root = vault(&sb, c);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let theirs = format!("{}Dopsáno jinde.\n", duna(c.duna));
    let (r, t) = (root.clone(), theirs.clone());
    let once = Arc::new(Mutex::new(false));
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if path == DUNA) {
            let mut d = once.lock().unwrap_or_else(|e| e.into_inner());
            if !*d {
                *d = true;
                write_raw(&r, DUNA, t.as_bytes()); // another program, between the read and the write
            }
        }
    })));
    let (job, report) = ok!(run_confirmed(&core, remove("kniha", "source")), "value-remove");
    core.jobs().set_point_hook(None);
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(report.skipped.iter().map(|s| (s.path.clone(), s.reason)).collect::<Vec<_>>(), vec![(DUNA.to_string(), SkipReason::Changed)], "Duna is skipped and listed");
    assert_eq!(read_text(&root, DUNA), Some(theirs), "Duna keeps the other program's bytes, its `source` line included");
    assert_eq!(read_text(&root, BABICKA), Some(babicka("")), "Babička is done");
    assert_eq!(read_text(&root, KNIHA_YML), Some(kniha(c.lists_after)), "the type file still changes");
    assert_eq!(ok!(core.jobs().retry(job, DUNA), "Retry"), RetryOutcome::Written);
    assert_eq!(read_text(&root, DUNA), Some(format!("{}Dopsáno jinde.\n", duna(""))), "Retry takes the line out and keeps the other program's text");
}

#[test]
fn fr_typ_04_ac11_cancel_while_writing_restores_everything() {
    for c in &CASES {
        let sb = sandbox();
        let root = vault(&sb, c);
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        // Path order: Babička is written first; the job stops before Duna's write.
        let (at_tx, at_rx) = channel::<()>();
        let (go_tx, go_rx) = channel::<()>();
        let (at_tx, go_rx) = (Mutex::new(Some(at_tx)), Mutex::new(go_rx));
        core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
            if matches!(p, JobPoint::AfterRead { path } if path == DUNA) {
                if let Some(tx) = at_tx.lock().unwrap_or_else(|e| e.into_inner()).take() {
                    let _ = tx.send(());
                    let _ = go_rx.lock().unwrap_or_else(|e| e.into_inner()).recv_timeout(Duration::from_secs(10));
                }
            }
        })));
        let job = ok!(core.jobs().start(remove("kniha", c.key)), "start");
        ok!(confirm_when_asked(&core, job), "confirm");
        let reached = at_rx.recv_timeout(Duration::from_secs(30)).is_ok();
        let done_so_far = read_text(&root, BABICKA);
        let cancelled = core.jobs().cancel(job);
        let _ = go_tx.send(());
        assert!(reached, "{}: the job reached Duna's write", c.key);
        assert_eq!(done_so_far, Some(babicka("")), "{}: precondition: Babička was written", c.key);
        assert!(cancelled.is_ok(), "{}: {cancelled:?}", c.key);
        let report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
        core.jobs().set_point_hook(None);
        assert_eq!(report.phase, Phase::Cancelled, "{}: {report:?}", c.key);
        assert_eq!(read_text(&root, BABICKA), Some(babicka(c.babicka)), "{}: Babička has its exact bytes again", c.key);
        assert_eq!(read_text(&root, DUNA), Some(duna(c.duna)), "{}: Duna is never written", c.key);
        assert_eq!(read_text(&root, KNIHA_YML), Some(kniha(LISTS)), "{}: the type file is never written", c.key);
    }
}

#[test]
fn fr_typ_04_ac11_a_removed_one_is_not_a_property_to_delete() {
    let sb = sandbox();
    let root = vault(&sb, &CASES[0]);
    write_raw(&root, KNIHA_YML, kniha("preview: [autor, stav]\nremoved: [source]\n").as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let r = core.jobs().start(remove("kniha", "source"));
    assert!(matches!(r, Err(JobError::UnknownProperty)), "Kniha has no Source: {r:?}");
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "the values under Other properties stay");
    let r = core.jobs().start(remove("kniha", "aliases"));
    assert!(r.is_ok(), "control: Aliases is still there: {r:?}");
    if let Ok(job) = r {
        let _ = core.jobs().cancel(job);
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-12, FR-TYP-06 AC-6

#[test]
fn fr_typ_04_ac12_removing_on_built_in_types() {
    let c = &CASES[0];
    for missing in [false, true] {
        let sb = sandbox();
        let root = vault(&sb, c);
        let old = read_text(&root, PAGE_YML).expect("setup: page.yml");
        if missing {
            std::fs::remove_file(root.join(PAGE_YML)).expect("setup: delete page.yml");
        }
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let before = snapshot(&root);
        let (job, report) = ok!(run_confirmed(&core, remove("page", "source")), "value-remove page.source");
        assert_eq!(report.phase, Phase::Done, "page.yml missing: {missing}: {report:?}");
        assert_eq!(read_text(&root, CLANEK), Some(clanek("")), "Článek loses its `source` line only");
        assert!(old.contains("preview: []\n"), "setup: Page's preview");
        assert_eq!(read_text(&root, PAGE_YML), Some(old.replacen("preview: []\n", "preview: []\nremoved: [source]\n", 1)), "page.yml missing: {missing}: the built-in with that one difference");
        assert_eq!(wrote(&before, &root), set(&[CLANEK, PAGE_YML]), "no Kniha");
        let (_, u) = ok!(common::run_job(&core, JobOp::Undo { job }), "Undo");
        assert_eq!(u.phase, Phase::Done, "{u:?}");
        assert_eq!(read_text(&root, CLANEK), Some(clanek(c.other)), "Undo: Článek");
        if missing {
            // Not specified: whether Undo deletes the file it created. Its content must be the built-in's either way.
            assert!(read_text(&root, PAGE_YML).map_or(true, |t| t == old), "Undo: no file, or the built-in without `removed`");
        } else {
            assert_eq!(read_text(&root, PAGE_YML), Some(old), "Undo: page.yml");
        }
    }
}

#[test]
fn fr_typ_06_ac6_source_can_be_removed_from_task() {
    let sb = sandbox();
    let root = moves_vault(&sb);
    let ukol = |l: &str| format!("---\nid: 01JB4E0000000000000000N302\ntype: task\ntitle: Vrátit knihu\nstatus: To do\n{l}created: 2026-09-01T09:00:00+02:00\nmodified: 2026-10-01T09:00:00+02:00\n---\nDo pátku.\n");
    write_raw(&root, UKOL, ukol("source: \"[[Duna]]\"\naliases: [Duna zpět]\n").as_bytes());
    let old = read_text(&root, TASK_YML).expect("setup: task.yml");
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let (_, report) = ok!(run_confirmed(&core, remove("task", "source")), "value-remove task.source");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, UKOL), Some(ukol("aliases: [Duna zpět]\n")), "the Task loses its `source` line only");
    let preview = "preview: [status, priority, due]\n";
    assert!(old.contains(preview), "setup: Task's preview");
    assert_eq!(read_text(&root, TASK_YML), Some(old.replacen(preview, &format!("{preview}removed: [source]\n"), 1)), "task.yml");
    assert_eq!(wrote(&before, &root), set(&[UKOL, TASK_YML]), "nothing else");
    let s1 = read_bytes(&root, TASK_YML);
    for k in ["status", "priority", "due", "completed", "recurrence"] {
        let r = core.jobs().start(remove("task", k));
        assert!(matches!(r, Err(JobError::BuiltIn) | Err(JobError::SystemType)), "Task's {k} stays: {r:?}");
    }
    assert_eq!(read_bytes(&root, TASK_YML), s1, "the refusals write nothing");
}
