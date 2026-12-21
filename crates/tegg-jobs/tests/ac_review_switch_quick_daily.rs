//! Switching review on Quick Notes and Daily Notes (L4): docs/acceptance/types.md FR-TYP-12 AC-12 (the core accepts
//! both types; `ReviewLocked` goes), AC-13 (Quick Note off on the inbox fixture: the count, one zip, the 8 `review`
//! entries removed, `review: false` in place of the type file's `review:` line, the Inbox after it, Undo), AC-14 (off
//! from `review: locked` writes `review: false` in its place), AC-15 (Daily Note off and on again: D1…D3, `reviewed`
//! appended last, `review: true`; a virtual Daily Note is never written), (AC-17, type changes, is in
//! ac_review_type_change_quick.rs). D-3462, D-3465, D-3338…D-3341. On temporary copies of tests/fixtures/vaults/inbox/ and
//! type-moves/ (each with new-empty's `.tegg/`) with the real `@tegg/doc` transformer (`NodeTransformer`, D-82).
//! Interface: docs/contracts/ms4-jobs.md §16.1, §16.2 (`review_switch` for both types, §15.1…§15.4 unchanged), §15.4
//! (type moves). The core runs no backfill on open (§16.4), so the fixture is as written. Written from the ACs and the
//! contract only (D-61). Every API result goes through `ok!`/`some!` or an `assert!` here (TS-I1); `modified` must not
//! change in the switch's writes (D-3340), so the byte comparisons are exact.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

use common::{changed, copy_dir, open_core, read_bytes, read_text, repo_root, run_job, sandbox, set, snapshot, write_raw, Sandbox};
use moves_setup::{files_only, zip_names};
use review_setup::{inbox, last_entry};
use tags_setup::run_confirmed;
use tegg_jobs::{JobKind, JobOp, Phase};

const Q1: &str = "Quick Notes/Koupit mléko.md";
const Q2: &str = "Quick Notes/Nápad na článek.md";
const Q3: &str = "Quick Notes/Přečteno.md";
const Q4: &str = "Quick Notes/Bez stavu.md";
const Q5: &str = "Quick Notes/Divná hodnota.md";
const Q6: &str = "Quick Notes/Žluťoučký kůň.md";
const Q7: &str = "Quick Notes/Bez offsetu.md";
const Q8: &str = "Quick Notes/Bez data.md";
const DQ: &str = "Quick Notes/Dvojník.md";
const HOLY: &str = "Quick Notes/Holý text.md";
const D1: &str = "Daily/2026-10-13.md";
const D2: &str = "Daily/2026-10-12.md";
const D3: &str = "Daily/2026-10-07.md";
const N1: &str = "Nápady/Aplikace na čaj.md";
const P1: &str = "Pages/Zachycená stránka.md";
const T1: &str = "Tasks/Zavolat instalatérovi.md";
const S1: &str = "Schůzky/Porada týmu.md";
const T_QN: &str = "_templates/Quick Note/Quick Note.md";
const SMAZANA: &str = ".trash/Quick Notes/Smazaná.md";
const QN_YML: &str = ".tegg/types/quick-note.yml";
const DN_YML: &str = ".tegg/types/daily-note.yml";
/// FR-TYP-12 AC-13: the Quick Notes with a `review` entry (Q4 has none).
const EIGHT: [&str; 8] = [Q1, Q2, Q3, Q5, Q6, Q7, Q8, DQ];

// ------------------------------------------------------------------------------------------------ setup (no assertions)

fn inbox_vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Doručené");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("inbox"), &root, &["README.md"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
/// The text of `rel` in the inbox fixture (or, for `.tegg/types/…`, in new-empty).
fn ix(rel: &str) -> String {
    let fx = repo_root().join("tests/fixtures/vaults");
    let p = if let Some(t) = rel.strip_prefix(".tegg/") { fx.join("new-empty/.tegg").join(t) } else { fx.join("inbox").join(rel) };
    String::from_utf8(std::fs::read(p).expect("setup: fixture")).expect("setup: UTF-8")
}
/// `text` without its `review:` line (LF or CRLF), or unchanged when it has none.
fn without_review(text: &str) -> String {
    let mut out = String::new();
    for l in text.split_inclusive('\n') {
        if !l.starts_with("review:") {
            out.push_str(l);
        }
    }
    if !text.ends_with('\n') {
        // A last line without a newline is kept by split_inclusive too.
    }
    out
}
/// A type file's text with its `review:` line replaced by `review: <word>` in place.
fn review_word(text: &str, word: &str) -> String {
    let line = text.lines().find(|l| l.starts_with("review:")).expect("setup: a review line").to_string();
    text.replacen(&format!("\n{line}\n"), &format!("\nreview: {word}\n"), 1)
}
fn switch(r#type: &str, on: bool) -> JobOp {
    JobOp::ReviewSwitch { r#type: r#type.into(), on }
}
fn wrote(before: &std::collections::BTreeMap<String, common::Entry>, root: &Path) -> BTreeSet<String> {
    files_only(changed(before, &snapshot(root)))
}
fn in_inbox(core: &tegg_core::Core) -> BTreeSet<String> {
    let _ = core.wait_idle(Duration::from_secs(10));
    inbox(core).into_iter().collect()
}

// ------------------------------------------------------------------------------------------------ AC-12

#[test]
fn fr_typ_12_ac12_quick_and_daily_notes_can_be_switched() {
    for key in ["quick-note", "daily-note"] {
        for locked in [false, true] {
            let sb = sandbox();
            let root = inbox_vault(&sb);
            let yml = format!(".tegg/types/{key}.yml");
            write_raw(&root, &yml, review_word(&ix(&yml), if locked { "locked" } else { "true" }).as_bytes());
            let core = ok!(open_core(&root, &sb.dirs, false), "open");
            let r = core.jobs().start(switch(key, false));
            assert!(r.is_ok(), "{key} (`review: {}`): turning review off is accepted (no ReviewLocked): {r:?}", if locked { "locked" } else { "true" });
            if let Ok(job) = r {
                let _ = core.jobs().cancel(job);
                let _ = core.jobs().wait(job, Duration::from_secs(10));
            }
        }
    }
}

// ------------------------------------------------------------------------------------------------ AC-13, AC-14

#[test]
fn fr_typ_12_ac13_turning_quick_note_review_off() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let originals: Vec<Option<Vec<u8>>> = EIGHT.iter().chain([QN_YML].iter()).map(|p| read_bytes(&root, p)).collect();
    // The dialog's count: the 8 Quick Notes with a `review` entry.
    let job = ok!(core.jobs().start(switch("quick-note", false)), "start review-switch quick-note off");
    let mut plan = None;
    for _ in 0..300 {
        plan = core.jobs().plan(job);
        if plan.is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    let plan = some!(plan, "the plan (the dialog's count)");
    assert_eq!(plan.kind, JobKind::ReviewSwitch, "kind review-switch");
    assert_eq!(plan.files.iter().map(|f| tegg_format::nfc(&f.path)).collect::<BTreeSet<_>>(), set(&EIGHT), "Removes the review state from 8 quick notes (Q4 has none)");
    let _ = core.jobs().cancel(job);
    let _ = core.jobs().wait(job, Duration::from_secs(10));
    // Confirmed.
    let (job, report) = ok!(run_confirmed(&core, switch("quick-note", false)), "review off for Quick Note");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(zip_names(&sb.dirs).len(), 1, "one backup zip first");
    for p in EIGHT {
        assert_eq!(read_text(&root, p), Some(without_review(&ix(p))), "{p}: the whole `review` entry goes; `modified`, line ends (Q5's CRLF, no final newline) and every other byte stay");
    }
    assert_eq!(read_text(&root, QN_YML), Some(review_word(&ix(QN_YML), "false")), "quick-note.yml: `review: false` in place of its `review:` line");
    let mut want = set(&EIGHT);
    want.insert(QN_YML.into());
    assert_eq!(wrote(&before, &root), want, "the templates, Smazaná and Holý are not written");
    for p in [T_QN, SMAZANA, HOLY, Q4] {
        assert!(!wrote(&before, &root).contains(&tegg_format::nfc(p)), "{p} not written");
    }
    assert_eq!(in_inbox(&core), set(&[N1, P1, T1, S1, D1, D3]), "the Inbox lists 6 items");
    // Undo restores the exact bytes.
    let (_, u) = ok!(run_job(&core, JobOp::Undo { job }), "Undo review workflow change");
    assert_eq!(u.phase, Phase::Done, "{u:?}");
    let now: Vec<Option<Vec<u8>>> = EIGHT.iter().chain([QN_YML].iter()).map(|p| read_bytes(&root, p)).collect();
    assert_eq!(now, originals, "Undo restores the 8 notes and quick-note.yml byte for byte");
}

#[test]
fn fr_typ_12_ac14_locked_reads_as_on() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    let locked = review_word(&ix(QN_YML), "locked");
    write_raw(&root, QN_YML, locked.as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, report) = ok!(run_confirmed(&core, switch("quick-note", false)), "review off from `locked`");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, QN_YML), Some(review_word(&locked, "false")), "`review: false` in the place of `review: locked`, every other byte identical");
}

// ------------------------------------------------------------------------------------------------ AC-15

#[test]
fn fr_typ_12_ac15_turning_daily_note_review_off_and_on() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let (_, off) = ok!(run_confirmed(&core, switch("daily-note", false)), "Daily Note review off");
    assert_eq!(off.phase, Phase::Done, "{off:?}");
    for p in [D1, D2, D3] {
        assert_eq!(read_text(&root, p), Some(without_review(&ix(p))), "{p}: its `review` entry is removed");
    }
    let mut want = set(&[D1, D2, D3]);
    want.insert(DN_YML.into());
    assert_eq!(wrote(&before, &root), want, "the three Daily Notes and daily-note.yml (no virtual Daily Note)");
    let mid = snapshot(&root);
    let (_, on) = ok!(run_confirmed(&core, switch("daily-note", true)), "Daily Note review on again");
    assert_eq!(on.phase, Phase::Done, "{on:?}");
    for p in [D1, D2, D3] {
        assert_eq!(read_text(&root, p), Some(last_entry(&without_review(&ix(p)), "review: reviewed")), "{p}: `review: reviewed` appended as the last entry");
    }
    assert_eq!(read_text(&root, DN_YML), Some(review_word(&ix(DN_YML), "true")), "daily-note.yml gets `review: true`");
    assert_eq!(wrote(&mid, &root), want, "the same files, nothing virtual");
    let listed = in_inbox(&core);
    assert!(!listed.contains(&tegg_format::nfc(D1)) && !listed.contains(&tegg_format::nfc(D3)), "D1 and D3 are not in the Inbox");
}
