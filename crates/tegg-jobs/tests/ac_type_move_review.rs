//! AC tests of the review state after a type change (L4, D-3341, D-3342): docs/acceptance/type-moves.md FR-STO-04 AC-15
//! (to a type without the review workflow: the entry goes), AC-16 (from a type without it to one with it:
//! `unreviewed`), AC-17 (between two types with it: kept; Undo; templates) and FR-INB-02 AC-21 (an Inbox convert:
//! `reviewed`, or the entry goes), one at a time and in bulk. On a temporary copy of the type-moves fixture on APFS with
//! the real `@tegg/doc` transformer (`NodeTransformer`, D-82; `npm run build --prefix packages/doc`). Kniha has no
//! review workflow, a Quick Note's is always on, Schůzka's is turned on at runtime in its type file.
//! Interface: docs/contracts/ms4-jobs.md §15.4 (the ops of `plan_type_move`; `JobOp::TypeMove { review }` unchanged),
//! §14.2, §14.6. Written from the ACs and the contract only (D-61). Every API result goes through `ok!`/`some!` or an
//! `assert!` here (TS-I1). `modified` changes with a type change; it is masked as in ac_type_move.rs.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::path::{Path, PathBuf};
use std::time::Duration;

use common::{open_core, open_core_with, read_bytes, read_text, run_job, sandbox, write_raw, RecordingFs, Sandbox};
use moves_setup::*;
use review_setup::{inbox, last_entry, object, review_on, swap, SCHUZKA_YML};
use tegg_core::Core;
use tegg_jobs::{JobOp, Phase};

const UNREVIEWED: &str = "review: unreviewed\n";

/// The fixture with Schůzka's review workflow on.
fn vault(sb: &Sandbox) -> PathBuf {
    let root = moves_vault(sb);
    write_raw(&root, SCHUZKA_YML, review_on(&fx(SCHUZKA_YML)).as_bytes());
    root
}
/// Writes the notes `(path, text)` before the core opens.
fn put(root: &Path, notes: &[(&str, String)]) {
    for (p, t) in notes {
        write_raw(root, p, t.as_bytes());
    }
}
fn in_inbox(core: &Core, path: &str) -> bool {
    assert!(core.wait_idle(Duration::from_secs(10)), "indexed");
    inbox(core).iter().any(|p| p == path)
}
fn retype(t: &str, from: &str, to: &str) -> String {
    swap(t, &format!("\ntype: {from}\n"), &format!("\ntype: {to}\n"))
}
/// Runs `op`, checks every `(path, masked text)`, undoes it and checks that the sources have their exact bytes again.
fn moved_then_undone(core: &Core, root: &Path, op: JobOp, want: &[(&str, &str, String)], what: &str) {
    let before: Vec<Option<Vec<u8>>> = want.iter().map(|(from, _, _)| read_bytes(root, from)).collect();
    let (job, report) = ok!(run_job(core, op), what);
    assert_eq!(report.phase, Phase::Done, "{what}: {report:?}");
    for (_, to, text) in want {
        assert_eq!(read_text(root, to).map(|t| masked(&t)), Some(masked(text)), "{what}: {to}");
    }
    let (_, u) = ok!(run_job(core, JobOp::Undo { job }), format!("{what}: Undo"));
    assert_eq!(u.phase, Phase::Done, "{what}: {u:?}");
    assert!(u.skipped.is_empty(), "{what}: nothing skipped on Undo: {u:?}");
    for ((from, to, _), bytes) in want.iter().zip(before) {
        assert_eq!(read_bytes(root, from), bytes, "{what}: Undo restores the exact bytes of {from}");
        assert!(from == to || !root.join(to).exists(), "{what}: {to} is gone");
    }
}

// ------------------------------------------------------------------------------------------------ FR-STO-04 AC-15

/// Quick Notes with every kind of `review` value, and their texts as a Kniha.
fn quick_notes() -> Vec<(&'static str, &'static str, String, String)> {
    [
        ("Quick Notes/Čeká.md", "Knihy/Čeká.md", "review: unreviewed\n"),
        ("Quick Notes/Hotovo.md", "Knihy/Hotovo.md", "review: reviewed\n"),
        ("Quick Notes/Neznámý.md", "Knihy/Neznámý.md", "review: možná\n"),
        ("Quick Notes/Prázdný.md", "Knihy/Prázdný.md", "review:\n"),
        ("Quick Notes/Žádný.md", "Knihy/Žádný.md", ""),
    ]
    .into_iter()
    .enumerate()
    .map(|(i, (from, to, line))| {
        let t = object(i as u8 + 1, "quick-note", "Zkušební", line);
        let w = retype(&if line.is_empty() { t.clone() } else { swap(&t, line, "") }, "quick-note", "kniha");
        (from, to, t, w)
    })
    .collect()
}

#[test]
fn fr_sto_04_ac15_to_a_type_without_the_workflow_removes_the_entry() {
    let sb = sandbox();
    let root = vault(&sb);
    let notes = quick_notes();
    put(&root, &notes.iter().map(|(p, _, t, _)| (*p, t.clone())).collect::<Vec<_>>());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    for (from, to, _, want) in &notes {
        moved_then_undone(&core, &root, type_move(&[from], "kniha", vec![], false), &[(*from, *to, want.clone())], &format!("{from} › Kniha"));
    }
}

#[test]
fn fr_sto_04_ac15_in_bulk_with_one_undo() {
    let sb = sandbox();
    let root = vault(&sb);
    let notes = quick_notes();
    put(&root, &notes.iter().map(|(p, _, t, _)| (*p, t.clone())).collect::<Vec<_>>());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let paths: Vec<&str> = notes.iter().map(|n| n.0).collect();
    let want: Vec<(&str, &str, String)> = notes.iter().map(|(f, t, _, w)| (*f, *t, w.clone())).collect();
    moved_then_undone(&core, &root, type_move(&paths, "kniha", vec![], false), &want, "five Quick Notes › Kniha");
}

#[test]
fn fr_sto_04_ac15_the_state_goes_in_the_same_write_as_the_type() {
    let sb = sandbox();
    let root = vault(&sb);
    let inside = object(8, "quick-note", "Ve složce", "review: unreviewed\n");
    write_raw(&root, "Knihy/Ve složce.md", inside.as_bytes());
    let fs = RecordingFs::new(&root);
    let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
    assert!(in_inbox(&core, PLAN), "setup: Plán is in the Inbox");
    for (from, to, want) in [(PLAN, "Knihy/Plán.md", plan_moved()), ("Knihy/Ve složce.md", "Knihy/Ve složce.md", masked(&retype(&swap(&inside, UNREVIEWED, ""), "quick-note", "kniha")))] {
        let (_, report) = ok!(run_job(&core, type_move(&[from], "kniha", vec![], false)), format!("{from} › Kniha"));
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        let landed: Vec<String> = fs.ops().into_iter().filter(|(o, p, _)| p == to && o != "remove_file").map(|(_, _, b)| masked(&String::from_utf8_lossy(&b))).collect();
        assert_eq!(landed, vec![want], "{to}: one write, without `review`, with the new type and `modified`");
        assert!(!in_inbox(&core, to), "{to} is not in the Inbox");
    }
}

// ------------------------------------------------------------------------------------------------ FR-STO-04 AC-16

#[test]
fn fr_sto_04_ac16_from_a_type_without_the_workflow_to_one_with_it_is_unreviewed() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    // Duna (Kniha) › Schůzka, through the mapping of AC-6.
    let duna = last_entry(&duna_as_schuzka(), "review: unreviewed");
    moved_then_undone(&core, &root, type_move(&[DUNA], "schůzka", duna_mapping(), false), &[(DUNA, "Schůzky/Duna.md", duna)], "Duna › Schůzka");
    // Článek (Page) › Quick Note: a workflow that is always on counts as on.
    let clanek = last_entry(&retype(&fx(CLANEK), "page", "quick-note"), "review: unreviewed");
    moved_then_undone(&core, &root, type_move(&[CLANEK], "quick-note", vec![], false), &[(CLANEK, "Quick Notes/Článek.md", clanek)], "Článek › Quick Note");
}

#[test]
fn fr_sto_04_ac16_a_leftover_state_is_replaced_and_the_note_is_in_the_inbox() {
    let sb = sandbox();
    let root = vault(&sb);
    let duna = fx_swap(DUNA, &[("tags: [čtení]\n", "tags: [čtení]\nreview: reviewed\n")]);
    let clanek = fx_swap(CLANEK, &[("poznámka: cizí\n", "poznámka: cizí\nreview: možná\n")]);
    put(&root, &[(DUNA, duna), (CLANEK, clanek.clone())]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, r) = ok!(run_job(&core, type_move(&[DUNA], "schůzka", duna_mapping(), false)), "Duna › Schůzka");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let want = swap(&duna_as_schuzka(), "tags: [čtení]\n", "tags: [čtení]\nreview: unreviewed\n");
    assert_eq!(read_text(&root, "Schůzky/Duna.md").map(|t| masked(&t)), Some(want), "the leftover `review: reviewed` becomes `unreviewed` in place");
    let (_, r) = ok!(run_job(&core, type_move(&[CLANEK], "quick-note", vec![], false)), "Článek › Quick Note");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let want = masked(&retype(&swap(&clanek, "review: možná\n", UNREVIEWED), "page", "quick-note"));
    assert_eq!(read_text(&root, "Quick Notes/Článek.md").map(|t| masked(&t)), Some(want), "an unknown leftover value too");
    for p in ["Schůzky/Duna.md", "Quick Notes/Článek.md"] {
        assert!(in_inbox(&core, p), "{p} is in the Inbox");
    }
}

#[test]
fn fr_sto_04_ac16_a_source_type_without_a_definition_counts_as_off() {
    let sb = sandbox();
    let root = vault(&sb);
    let recept = object(1, "recept", "Guláš", "review: reviewed\n");
    write_raw(&root, "Volné/Guláš.md", recept.as_bytes());
    write_raw(&root, "Volné/Bez hlavičky.md", "Text bez hlavičky.\n".as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let want = retype(&swap(&recept, "review: reviewed\n", UNREVIEWED), "recept", "schůzka");
    moved_then_undone(&core, &root, type_move(&["Volné/Guláš.md"], "schůzka", vec![], false), &[("Volné/Guláš.md", "Schůzky/Guláš.md", want)], "Guláš (no definition) › Schůzka");
    // A file without frontmatter is a Page (D-103): it gets the state with its new header.
    let (_, r) = ok!(run_job(&core, type_move(&["Volné/Bez hlavičky.md"], "schůzka", vec![], false)), "Bez hlavičky › Schůzka");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let t = some!(read_text(&root, "Schůzky/Bez hlavičky.md"), "Schůzky/Bez hlavičky.md");
    let (head, body) = t.split_once("\n---\n").unwrap_or(("", &t));
    assert_eq!(head.trim_end().lines().last().map(str::trim_end), Some("review: unreviewed"), "the last entry of the new header: {t}");
    assert_eq!(body, "Text bez hlavičky.\n", "the body is byte-identical");
}

#[test]
fn fr_sto_04_ac16_in_bulk_with_one_undo() {
    let sb = sandbox();
    let root = vault(&sb);
    let a = object(1, "page", "První", "");
    let b = object(2, "page", "Druhá", "review: reviewed\n");
    put(&root, &[("Pages/První.md", a.clone()), ("Pages/Druhá.md", b.clone())]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let want = [
        ("Pages/První.md", "Schůzky/První.md", last_entry(&retype(&a, "page", "schůzka"), "review: unreviewed")),
        ("Pages/Druhá.md", "Schůzky/Druhá.md", retype(&swap(&b, "review: reviewed\n", UNREVIEWED), "page", "schůzka")),
    ];
    moved_then_undone(&core, &root, type_move(&["Pages/První.md", "Pages/Druhá.md"], "schůzka", vec![], false), &want, "two Pages › Schůzka");
}

// ------------------------------------------------------------------------------------------------ FR-STO-04 AC-17

/// Quick Notes and their texts as a Schůzka (both types have the workflow).
fn both_on() -> Vec<(&'static str, &'static str, String, String)> {
    [
        ("Quick Notes/Čeká.md", "Schůzky/Čeká.md", "review: unreviewed\n", "review: unreviewed\n"),
        ("Quick Notes/Hotovo.md", "Schůzky/Hotovo.md", "review: reviewed\n", "review: reviewed\n"),
        ("Quick Notes/Uvozovky.md", "Schůzky/Uvozovky.md", "review: \"reviewed\"\n", "review: \"reviewed\"\n"),
        ("Quick Notes/Neznámý.md", "Schůzky/Neznámý.md", "review: možná\n", "review: unreviewed\n"),
        ("Quick Notes/Prázdný.md", "Schůzky/Prázdný.md", "review:\n", "review: unreviewed\n"),
        ("Quick Notes/Žádný.md", "Schůzky/Žádný.md", "", ""),
    ]
    .into_iter()
    .enumerate()
    .map(|(i, (from, to, line, new))| {
        let t = object(i as u8 + 1, "quick-note", "Zkušební", line);
        let w = if line.is_empty() { last_entry(&t, "review: unreviewed") } else { swap(&t, line, new) };
        (from, to, t, retype(&w, "quick-note", "schůzka"))
    })
    .collect()
}

#[test]
fn fr_sto_04_ac17_between_two_types_with_the_workflow_the_state_is_kept() {
    let sb = sandbox();
    let root = vault(&sb);
    let notes = both_on();
    put(&root, &notes.iter().map(|(p, _, t, _)| (*p, t.clone())).collect::<Vec<_>>());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    for (from, to, _, want) in &notes {
        moved_then_undone(&core, &root, type_move(&[from], "schůzka", vec![], false), &[(*from, *to, want.clone())], &format!("{from} › Schůzka"));
    }
}

#[test]
fn fr_sto_04_ac17_in_bulk_with_one_undo() {
    let sb = sandbox();
    let root = vault(&sb);
    let notes = both_on();
    put(&root, &notes.iter().map(|(p, _, t, _)| (*p, t.clone())).collect::<Vec<_>>());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let paths: Vec<&str> = notes.iter().map(|n| n.0).collect();
    let want: Vec<(&str, &str, String)> = notes.iter().map(|(f, t, _, w)| (*f, *t, w.clone())).collect();
    moved_then_undone(&core, &root, type_move(&paths, "schůzka", vec![], false), &want, "six Quick Notes › Schůzka");
}

#[test]
fn fr_sto_04_ac17_a_template_still_gets_only_its_type_line() {
    let sb = sandbox();
    let root = vault(&sb);
    let kniha = fx_swap(T_KNIHA, &[("stav: Rozečtená\n", "stav: Rozečtená\nreview: reviewed\n")]);
    write_raw(&root, T_KNIHA, kniha.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    // To a type without the workflow: the entry stays; to one with it: no state is added or changed (D-829).
    for (path, to, from_text) in [(T_KNIHA, "osoba", kniha.clone()), (T_RECENZE, "schůzka", fx(T_RECENZE))] {
        let (_, r) = ok!(run_job(&core, type_move(&[path], to, vec![], false)), format!("{path} › {to}"));
        assert_eq!(r.phase, Phase::Done, "{r:?}");
        assert_eq!(read_text(&root, path), Some(retype(&from_text, "kniha", to)), "{path}: only `type:`");
    }
    // The control: an object with the same state does change.
    let note = object(1, "quick-note", "Kontrola", UNREVIEWED);
    write_raw(&root, "Quick Notes/Kontrola.md", note.as_bytes());
    core.notify_changed(&["Quick Notes/Kontrola.md".to_string()]);
    assert!(core.wait_idle(Duration::from_secs(10)), "setup: indexed");
    let (_, r) = ok!(run_job(&core, type_move(&["Quick Notes/Kontrola.md"], "osoba", vec![], false)), "Kontrola › Osoba");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(read_text(&root, "Osoby/Kontrola.md").map(|t| masked(&t)), Some(masked(&retype(&swap(&note, UNREVIEWED, ""), "quick-note", "osoba"))), "an object loses its state");
}

// ------------------------------------------------------------------------------------------------ FR-INB-02 AC-21

#[test]
fn fr_inb_02_ac21_a_convert_to_a_type_with_the_workflow_writes_reviewed() {
    let sb = sandbox();
    let root = vault(&sb);
    let page = object(1, "page", "Zachycená", UNREVIEWED);
    let bare = object(2, "quick-note", "Bez stavu", "");
    put(&root, &[("Pages/Zachycená.md", page.clone()), ("Quick Notes/Bez stavu.md", bare.clone())]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    assert!(in_inbox(&core, "Pages/Zachycená.md"), "setup: the unreviewed Page is in the Inbox");
    // From a type without the workflow, and from one with it (no state written yet).
    let cases = [
        ("Pages/Zachycená.md", "Schůzky/Zachycená.md", retype(&swap(&page, UNREVIEWED, "review: reviewed\n"), "page", "schůzka")),
        ("Quick Notes/Bez stavu.md", "Schůzky/Bez stavu.md", last_entry(&retype(&bare, "quick-note", "schůzka"), "review: reviewed")),
    ];
    for (from, to, want) in &cases {
        moved_then_undone(&core, &root, type_move(&[from], "schůzka", vec![], true), &[(*from, *to, want.clone())], &format!("convert {from} to Schůzka"));
        let (_, r) = ok!(run_job(&core, type_move(&[from], "schůzka", vec![], true)), "convert again");
        assert_eq!(r.phase, Phase::Done, "{r:?}");
        assert!(!in_inbox(&core, to) && !in_inbox(&core, from), "{from} left the Inbox");
    }
}

#[test]
fn fr_inb_02_ac21_a_convert_to_a_type_without_the_workflow_removes_the_entry() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    assert!(in_inbox(&core, PLAN), "setup: Plán is in the Inbox");
    moved_then_undone(&core, &root, type_move(&[PLAN], "kniha", vec![], true), &[(PLAN, "Knihy/Plán.md", plan_moved())], "convert Plán to Kniha");
    assert!(in_inbox(&core, PLAN), "Undo brings it back to the Inbox");
    let (_, r) = ok!(run_job(&core, type_move(&[PLAN], "kniha", vec![], true)), "convert again");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert!(!in_inbox(&core, "Knihy/Plán.md"), "it left the Inbox");
}

#[test]
fn fr_inb_02_ac21_a_bulk_convert_to_either_kind_of_type_with_one_undo() {
    let sb = sandbox();
    let root = vault(&sb);
    let a = object(1, "quick-note", "Úterý", UNREVIEWED);
    let b = object(2, "quick-note", "Středa", "review: možná\n");
    put(&root, &[("Quick Notes/Úterý.md", a.clone()), ("Quick Notes/Středa.md", b.clone())]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let paths = ["Quick Notes/Úterý.md", "Quick Notes/Středa.md"];
    let on = [
        (paths[0], "Schůzky/Úterý.md", retype(&swap(&a, UNREVIEWED, "review: reviewed\n"), "quick-note", "schůzka")),
        (paths[1], "Schůzky/Středa.md", retype(&swap(&b, "review: možná\n", "review: reviewed\n"), "quick-note", "schůzka")),
    ];
    moved_then_undone(&core, &root, type_move(&paths, "schůzka", vec![], true), &on, "bulk convert to Schůzka");
    let off = [
        (paths[0], "Knihy/Úterý.md", retype(&swap(&a, UNREVIEWED, ""), "quick-note", "kniha")),
        (paths[1], "Knihy/Středa.md", retype(&swap(&b, "review: možná\n", ""), "quick-note", "kniha")),
    ];
    moved_then_undone(&core, &root, type_move(&paths, "kniha", vec![], true), &off, "bulk convert to Kniha");
    let (_, r) = ok!(run_job(&core, type_move(&paths, "kniha", vec![], true)), "convert again");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    for p in ["Knihy/Úterý.md", "Knihy/Středa.md"] {
        assert!(!in_inbox(&core, p), "{p} left the Inbox");
    }
}
