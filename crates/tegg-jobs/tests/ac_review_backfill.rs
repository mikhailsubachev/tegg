//! PENDING: needs the compile-only stubs of docs/contracts/ms4-jobs.md §16.3, §16.4 (`Core::review_backfill_start_while`,
//! `Core::review_backfill_done`, `JobKind::ReviewBackfill`) before it can be renamed to `ac_review_backfill.rs` and
//! committed red. Written by the test author from the ACs and the contract only (D-61).
//!
//! The one-off backfill of Quick Notes and Daily Notes (L4): docs/acceptance/inbox.md FR-INB-01 AC-19 (backup first,
//! then only Q4 and Q5, each once, `modified` unchanged; no other file; the Inbox's 13 again), AC-20 (what is written
//! per `review` value; other types never; the switches; invalid files), AC-21 (the done mark in Application Support,
//! once per vault, rerun after the mark or the index is deleted), AC-22 (a file changed between plan and write; a kill
//! between two writes; an open editor). D-3464, D-3477…D-3480, D-3494. On temporary copies of
//! tests/fixtures/vaults/inbox/ with new-empty's `.tegg/` and the real `@tegg/doc` transformer. Interface: ms4-jobs.md
//! §16.3 (kind `review-backfill`, flags, planner, `put-review { value: "unreviewed" }`), §16.4 (`review_backfill_start_while`,
//! the mark `<local_dir>/review-backfill.json` = `{"version":1,"done":true}`, removed with a new index), §14.9.2 (writes,
//! skips, editors). Every API result goes through `ok!`/`some!` or an `assert!` here (TS-I1).

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::Arc;
use std::time::{Duration, Instant};

use common::{changed, copy_dir, open_core, open_core_with, read_bytes, read_text, repo_root, sandbox, set, snapshot, temp_files, write_raw, Sandbox};
use moves_setup::{files_only, zip_names};
use review_setup::{inbox, last_entry};
use tegg_core::{Core, CoreEvent};
use tegg_jobs::testing::NodeTransformer;
use tegg_jobs::{JobKind, JobPoint, JobReport, Phase, Transformed, Transformer};

const Q1: &str = "Quick Notes/Koupit mléko.md";
const Q2: &str = "Quick Notes/Nápad na článek.md";
const Q3: &str = "Quick Notes/Přečteno.md";
const Q4: &str = "Quick Notes/Bez stavu.md";
const Q5: &str = "Quick Notes/Divná hodnota.md";
const Q6: &str = "Quick Notes/Žluťoučký kůň.md";
const Q7: &str = "Quick Notes/Bez offsetu.md";
const Q8: &str = "Quick Notes/Bez data.md";
const D1: &str = "Daily/2026-10-13.md";
const D3: &str = "Daily/2026-10-07.md";
const N1: &str = "Nápady/Aplikace na čaj.md";
const N2: &str = "Nápady/Starý nápad.md";
const P1: &str = "Pages/Zachycená stránka.md";
const P2: &str = "Pages/Plán webu.md";
const T1: &str = "Tasks/Zavolat instalatérovi.md";
const S1: &str = "Schůzky/Porada týmu.md";
const QN_YML: &str = ".tegg/types/quick-note.yml";
const DN_YML: &str = ".tegg/types/daily-note.yml";
const MEMBERS_13: [&str; 13] = [Q1, Q2, Q4, Q5, Q6, Q7, Q8, D1, D3, N1, P1, T1, S1];
const MARK: &str = "{\"version\":1,\"done\":true}";

fn inbox_vault(sb: &Sandbox, dir: &str) -> PathBuf {
    let root = sb.base.join(dir);
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("inbox"), &root, &["README.md"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
fn ix(rel: &str) -> String {
    String::from_utf8(std::fs::read(repo_root().join("tests/fixtures/vaults/inbox").join(rel)).expect("setup: fixture")).expect("setup: UTF-8")
}
fn review_word(text: &str, word: &str) -> String {
    let line = text.lines().find(|l| l.starts_with("review:")).expect("setup: a review line").to_string();
    text.replacen(&format!("\n{line}\n"), &format!("\nreview: {word}\n"), 1)
}
fn set_type_review(root: &Path, rel: &str, word: &str) {
    let t = read_text(root, rel).expect("setup: type file");
    write_raw(root, rel, review_word(&t, word).as_bytes());
}
/// Starts the backfill as the shell does on a vault open and waits for its report (None: no job started).
fn backfill(core: &Core) -> Result<Option<JobReport>, String> {
    match core.review_backfill_start_while(&|| true) {
        Err(e) => Err(format!("review_backfill_start_while: {e:?}")),
        Ok(None) => Ok(None),
        Ok(Some(job)) => core.jobs().wait(job, Duration::from_secs(60)).map(Some).ok_or_else(|| format!("no report for job {job}")),
    }
}
fn mark_path(core: &Core) -> PathBuf {
    core.vault().local_dir().join("review-backfill.json")
}
fn wrote(before: &std::collections::BTreeMap<String, common::Entry>, root: &Path) -> BTreeSet<String> {
    files_only(changed(before, &snapshot(root)))
}
fn obj(n: u8, r#type: &str, title: &str, line: &str) -> String {
    format!("---\nid: 01JB5B0000000000000000B2{n:02}\ntype: {}\ntitle: {title}\n{line}created: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-02T08:00:00+02:00\n---\nText.\n", r#type)
}
fn daily(n: u8, line: &str) -> (String, String) {
    let d = format!("2026-09-{n:02}");
    (format!("Daily/{d}.md"), format!("---\nid: 01JB5B0000000000000000B3{n:02}\ntype: daily-note\ntitle: \"{d}\"\ndate: {d}\n{line}created: {d}T08:00:00+02:00\nmodified: {d}T08:00:00+02:00\n---\nDen.\n"))
}

// ------------------------------------------------------------------------------------------------ AC-19

#[test]
fn fr_inb_01_ac19_one_off_backfill_writes() {
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    let fs = tags_setup::FirstWriteFs::new(&root, &sb.dirs);
    let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
    assert!(!core.review_backfill_done(), "a first open has no done mark");
    let before = snapshot(&root);
    let report = some!(ok!(backfill(&core), "backfill"), "the first open starts the job");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(report.kind, JobKind::ReviewBackfill, "kind review-backfill");
    assert_eq!(JobKind::ReviewBackfill.as_str(), "review-backfill", "the kind's name");
    // 1. One backup zip first, labelled per D-3477.
    assert_eq!(zip_names(&sb.dirs).len(), 1, "one backup zip");
    assert_eq!(fs.zip_before_first_write(), Some(true), "the zip exists before the first vault write");
    assert_eq!(core.backups().first().map(|b| b.label.key.clone()), Some("backups.label.reviewBackfill".to_string()), "Settings › Backups label `Give Quick Notes and Daily Notes a review state`");
    // 2. Exactly Q4 and Q5.
    assert_eq!(read_text(&root, Q4), Some(last_entry(&ix(Q4), "review: unreviewed")), "Q4: one line appended as the last frontmatter entry, `modified` unchanged");
    let q5 = ix(Q5);
    assert!(q5.contains("review: maybe\r\n") && !q5.ends_with('\n'), "setup: Q5 is CRLF without a final newline");
    assert_eq!(read_bytes(&root, Q5), Some(q5.replacen("review: maybe\r\n", "review: unreviewed\r\n", 1).into_bytes()), "Q5: `maybe` → `unreviewed` in place, CRLF kept, still no final newline");
    // 3. No other file.
    assert_eq!(wrote(&before, &root), set(&[Q4, Q5]), "no other file: bytes, mtime and inode of every other file (and .tegg/) unchanged");
    // 4. The Inbox: R61's 13.
    let _ = core.wait_idle(Duration::from_secs(10));
    assert_eq!(inbox(&core).into_iter().collect::<BTreeSet<_>>(), set(&MEMBERS_13), "the Inbox lists R61's 13");
    assert_eq!(core.inbox_count(), 13, "the sidebar count 13");
}

// ------------------------------------------------------------------------------------------------ AC-20

#[test]
fn fr_inb_01_ac20_what_the_backfill_covers() {
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    set_type_review(&root, QN_YML, "true");
    set_type_review(&root, DN_YML, "true");
    let replaced = [
        ("review: maybe\n", "review: unreviewed\n"),
        ("review: Unreviewed\n", "review: unreviewed\n"),
        ("review: REVIEWED\n", "review: unreviewed\n"),
        ("review: \"\"\n", "review: \"unreviewed\"\n"),
        ("review:\n", "review: unreviewed\n"),
        ("review: true\n", "review: unreviewed\n"),
        ("review: [reviewed]\n", "review: unreviewed\n"),
        ("review: maybe # ručně\n", "review: unreviewed # ručně\n"),
    ];
    let kept = ["review: reviewed\n", "review: \"reviewed\"\n", "review: unreviewed\n", "review: 'unreviewed'\n"];
    let mut want: Vec<(String, String)> = Vec::new();
    let mut untouched: Vec<String> = Vec::new();
    for (i, (from, to)) in replaced.iter().enumerate() {
        let (q, qt) = (format!("Quick Notes/Náhrada {i}.md"), obj(i as u8, "quick-note", &format!("Náhrada {i}"), from));
        write_raw(&root, &q, qt.as_bytes());
        want.push((q, qt.replacen(from, to, 1)));
        let (d, dt) = daily(i as u8 + 1, from);
        write_raw(&root, &d, dt.as_bytes());
        want.push((d, dt.replacen(from, to, 1)));
    }
    for (i, line) in kept.iter().enumerate() {
        let q = format!("Quick Notes/Hotová {i}.md");
        write_raw(&root, &q, obj(20 + i as u8, "quick-note", &format!("Hotová {i}"), line).as_bytes());
        untouched.push(q);
        let (d, dt) = daily(20 + i as u8, line);
        write_raw(&root, &d, dt.as_bytes());
        untouched.push(d);
    }
    // Never written: invalid YAML, invalid UTF-8, no frontmatter; other types (N2 without review, P2).
    write_raw(&root, "Quick Notes/Neplatná.md", b"---\ntype: quick-note\ntitle: \"Neuzav\xC5\x99en\xC3\xA1\n---\nText.\n");
    write_raw(&root, "Quick Notes/Bajty.md", b"---\ntype: quick-note\ntitle: Bajty\n---\nNe\xFFplatn\xC3\xA9.\n");
    untouched.extend(["Quick Notes/Neplatná.md".to_string(), "Quick Notes/Bajty.md".to_string(), "Quick Notes/Holý text.md".to_string(), N2.into(), P2.into()]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let report = some!(ok!(backfill(&core), "backfill"), "the job runs");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    for (p, t) in &want {
        assert_eq!(read_text(&root, p), Some(t.clone()), "{p}: the value replaced in place (key, indentation and comment kept; quotes kept, D-3494)");
    }
    let w = wrote(&before, &root);
    for p in &untouched {
        assert!(!w.contains(&tegg_format::nfc(p)), "{p}: not written");
    }
    let mut expect: BTreeSet<String> = want.iter().map(|(p, _)| tegg_format::nfc(p)).collect();
    expect.extend(set(&[Q4, Q5]));
    assert_eq!(w, expect, "exactly the files with no valid value");
}

#[test]
fn fr_inb_01_ac20_the_switches_decide() {
    // Quick Note off: only Daily Notes; both off: nothing and no backup; `locked` counts as on.
    for (qn, dn, want, zips) in [("false", "true", vec![], 1usize), ("false", "false", vec![], 0), ("locked", "false", vec![Q4, Q5], 1)] {
        let sb = sandbox();
        let root = inbox_vault(&sb, "Doručené");
        set_type_review(&root, QN_YML, qn);
        set_type_review(&root, DN_YML, dn);
        let (d, dt) = daily(9, "");
        write_raw(&root, &d, dt.as_bytes());
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let before = snapshot(&root);
        let r = ok!(backfill(&core), "backfill");
        if let Some(r) = &r {
            assert_eq!(r.phase, Phase::Done, "{r:?}");
        }
        let mut expect = set(&want);
        if dn == "true" {
            expect.insert(tegg_format::nfc(&d));
        }
        assert_eq!(wrote(&before, &root), expect, "quick-note {qn}, daily-note {dn}: written");
        assert_eq!(zip_names(&sb.dirs).len(), zips, "quick-note {qn}, daily-note {dn}: backups (none when nothing is written, D-3478)");
    }
}

// ------------------------------------------------------------------------------------------------ AC-21

#[test]
fn fr_inb_01_ac21_backfill_runs_once() {
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    let mark = {
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let r = some!(ok!(backfill(&core), "backfill"), "first run");
        assert_eq!(r.phase, Phase::Done, "{r:?}");
        assert!(core.review_backfill_done(), "the done mark is set");
        let m = mark_path(&core);
        assert_eq!(std::fs::read_to_string(&m).ok().as_deref(), Some(MARK), "the mark is `{MARK}` in Application Support");
        assert!(m.starts_with(&sb.dirs.root), "never in the vault (FR-STO-07)");
        m
    };
    assert!(!snapshot(&root).keys().any(|k| k.contains("review-backfill")), "no mark file in the vault");
    // Reopening writes nothing and makes no backup.
    let before = snapshot(&root);
    {
        let core = ok!(open_core(&root, &sb.dirs, false), "reopen");
        assert_eq!(ok!(backfill(&core), "backfill on reopen").map(|r| r.phase), None, "no job with the mark set");
    }
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "reopening writes nothing");
    assert_eq!(zip_names(&sb.dirs).len(), 1, "and makes no backup");
    // Another vault runs its own job.
    let other = inbox_vault(&sb, "Jiný trezor");
    {
        let core = ok!(open_core(&other, &sb.dirs, false), "open another vault");
        let r = ok!(backfill(&core), "backfill of the other vault");
        assert_eq!(r.map(|r| r.phase), Some(Phase::Done), "the other vault's own job runs");
        assert_eq!(read_text(&other, Q4), Some(last_entry(&ix(Q4), "review: unreviewed")), "and writes its Q4");
    }
    // Mark deleted: the job runs again, finds nothing, writes no vault file.
    assert!(std::fs::remove_file(&mark).is_ok(), "setup: delete the mark");
    let before = snapshot(&root);
    {
        let core = ok!(open_core(&root, &sb.dirs, false), "reopen without the mark");
        let r = ok!(backfill(&core), "backfill again");
        assert!(r.as_ref().map(|r| r.written.is_empty()).unwrap_or(true), "it finds nothing: {r:?}");
        assert!(core.review_backfill_done(), "the mark is set again");
    }
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "no vault file is written");
    // Index deleted: the mark goes with it (a fresh start), the job finds nothing.
    let local = {
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        core.vault().local_dir()
    };
    assert!(std::fs::remove_file(local.join("index.sqlite")).is_ok() || std::fs::remove_dir_all(&local).is_ok(), "setup: delete the index");
    let core = ok!(open_core(&root, &sb.dirs, false), "reopen with a new index");
    assert!(!core.review_backfill_done(), "a new index.sqlite removes the mark (ms4-jobs §16.4)");
    let before = snapshot(&root);
    let _ = ok!(backfill(&core), "backfill after the index");
    assert_eq!(wrote(&before, &root), BTreeSet::new(), "it finds nothing and writes no vault file");
}

// ------------------------------------------------------------------------------------------------ AC-22

#[test]
fn fr_inb_01_ac22_backfill_never_loses_or_overwrites() {
    // 1. Q4 changed by another program between the plan and its write.
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let theirs = format!("{}Dopsáno jinde.\n", ix(Q4));
    let (r, t) = (root.clone(), theirs.clone());
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterPlanning) {
            write_raw(&r, Q4, t.as_bytes());
        }
    })));
    let report = some!(ok!(backfill(&core), "backfill"), "the job runs");
    core.jobs().set_point_hook(None);
    assert_eq!(read_text(&root, Q4), Some(theirs), "Q4 keeps the other program's bytes (NFR-REL-02)");
    assert!(report.skipped.iter().any(|s| tegg_format::nfc(&s.path) == Q4), "Q4 is skipped `changed`: {report:?}");
    assert_eq!(read_text(&root, Q5).map(|t| t.contains("review: unreviewed\r\n")), Some(true), "Q5 is still written");
    assert!(!core.review_backfill_done(), "with a skip the mark is not set (D-3479)");
    drop(core);

    // 2. Killed after Q4's write and before Q5's.
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    {
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
            if matches!(p, JobPoint::AfterRead { path } if tegg_format::nfc(path) == Q5) {
                panic!("fault injection: killed before Q5's write (D-344)");
            }
        })));
        let _ = core.review_backfill_start_while(&|| true);
        std::thread::sleep(Duration::from_millis(1500));
    }
    let core = ok!(open_core(&root, &sb.dirs, false), "the next launch");
    assert_eq!(temp_files(&root), Vec::<String>::new(), "no temp file is left");
    assert_eq!(read_text(&root, Q4), Some(last_entry(&ix(Q4), "review: unreviewed")), "Q4 is complete");
    assert!(!core.review_backfill_done(), "the mark is not set");
    let zips = zip_names(&sb.dirs).len();
    let before = snapshot(&root);
    let r = some!(ok!(backfill(&core), "the next open's job"), "it runs again");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(zip_names(&sb.dirs).len(), zips + 1, "a new backup");
    assert_eq!(wrote(&before, &root), set(&[Q5]), "only Q5 is written (Q4 isn't written again)");
    drop(core);

    // 3. A Quick Note open in an editor gets the change through its editor; unsaved text stays (D-386).
    let sb = sandbox();
    let root = inbox_vault(&sb, "Doručené");
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (disk, base) = ok!(core.read_note(Q4, std::time::SystemTime::now()), "read Q4");
    let live = format!("{}Neuložený text.\n", String::from_utf8_lossy(&disk));
    core.jobs().editor_open(Q4);
    let events = core.events();
    let job = some!(ok!(core.review_backfill_start_while(&|| true).map_err(|e| format!("{e:?}")), "start"), "the job starts");
    let engine = ok!(NodeTransformer::from_repo(&repo_root()), "NodeTransformer");
    let deadline = Instant::now() + Duration::from_secs(30);
    let mut saved = false;
    while Instant::now() < deadline && !saved {
        match events.recv_timeout(Duration::from_millis(200)) {
            Ok(CoreEvent::JobTransform { source, ops, live: true, .. }) if tegg_format::nfc(&source) == Q4 => {
                let t = ok!(engine.transform(Q4, live.as_bytes(), &ops), "transform the live document");
                let Transformed::Bytes(bytes, _) = t else {
                    assert!(false, "the live document gets the review line");
                    unreachable!()
                };
                ok!(core.write_note(Q4, &bytes, Some(&base)), "the editor's autosave");
                saved = true;
            }
            Ok(_) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    assert!(saved, "the job sent Q4's op to its editor (live JobTransform, D-386)");
    let report = some!(core.jobs().wait(job, Duration::from_secs(30)), "report");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    assert_eq!(read_text(&root, Q4), Some(last_entry(&live, "review: unreviewed")), "marked, and the unsaved text is kept");
}
