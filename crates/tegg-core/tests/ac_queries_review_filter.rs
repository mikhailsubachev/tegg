//! `review is unreviewed` matches the Inbox, L4 at `tegg-core` (docs/acceptance/queries.md FR-QRY-02 AC-10; D-3460,
//! D-3463, D-3467, D-3488): on a copy of tests/fixtures/vaults/inbox/ (inbox.md R61) with new-empty's `.tegg/`, a
//! runtime query over all types with the one filter `review: unreviewed` returns exactly the Inbox's 11 members of
//! inbox.md FR-INB-01 AC-17 (the same set as `Core::inbox_list`), none of Q4 (no `review`), Q5 (`maybe`), the reviewed
//! notes, the templates, `.trash/` or virtual Daily Notes; over `types: [quick-note]` the Inbox's Quick Notes only; a
//! value that differs only in letter case or accents is not matched (exact NFC, trimmed compare, D-3467, D-3488).
//! The backfill's part ("after the backfill it returns R61's 13") is tested where the backfill job is
//! (crates/tegg-core/tests/ac_review_backfill_mark.rs): the job has no API before the build. Interface:
//! docs/contracts/v1-views.md §62.5, ms5-capture.md §18.1; `Core::query_run`, `Core::inbox_list` (existing). Clock
//! `2026-10-14T12:00:00+02:00`, Europe/Prague, `cs`. Written from the ACs and the contract only (D-61); every check is
//! an assertion here (TS-I1).

mod common;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, Sandbox};
use tegg_core::queries_q::{QueryEnv, QuerySource};
use tegg_core::{Core, CoreOptions};

const Q1: &str = "Quick Notes/Koupit mléko.md";
const Q2: &str = "Quick Notes/Nápad na článek.md";
const Q6: &str = "Quick Notes/Žluťoučký kůň.md";
const Q7: &str = "Quick Notes/Bez offsetu.md";
const Q8: &str = "Quick Notes/Bez data.md";
const D1: &str = "Daily/2026-10-13.md";
const D3: &str = "Daily/2026-10-07.md";
const N1: &str = "Nápady/Aplikace na čaj.md";
const P1: &str = "Pages/Zachycená stránka.md";
const T1: &str = "Tasks/Zavolat instalatérovi.md";
const S1: &str = "Schůzky/Porada týmu.md";
/// FR-INB-01 AC-17: R61's 13 without Q4 and Q5.
const ELEVEN: [&str; 11] = [Q1, Q2, Q6, Q7, Q8, D1, D3, N1, P1, T1, S1];

fn copy_dir(from: &Path, to: &Path, skip: &[&str]) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if skip.iter().any(|s| e.file_name() == std::ffi::OsStr::new(s)) {
            continue;
        }
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()), &[]);
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}
fn inbox_vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Doručené");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("inbox"), &root, &["README.md"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
fn write(root: &Path, rel: &str, text: &str) {
    let p = root.join(rel);
    std::fs::create_dir_all(p.parent().expect("setup: parent")).expect("setup: dirs");
    std::fs::write(p, text).expect("setup: write");
}
fn open(root: &Path, sb: &Sandbox) -> Core {
    let core = match Core::open(root, &sb.dirs, CoreOptions { watch: false, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    let _ = core.wait_idle(Duration::from_secs(60));
    core
}
fn env() -> QueryEnv {
    QueryEnv { today: NaiveDate::from_ymd_opt(2026, 10, 14).expect("date"), tz: "Europe/Prague".parse().expect("zone"), week_start: Weekday::Mon, locale: "cs".into() }
}
fn query(title: &str, types: &str) -> String {
    format!("# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › {title}.\nversion: 1\ntitle: {title}\ntypes: [{types}]\nmatch: all\nfilters:\n  - review: unreviewed\nsort: {{ by: title, order: asc }}\nlimit: 100\nview: table\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n")
}
fn note(n: u8, r#type: &str, title: &str, review: &str) -> String {
    format!("---\nid: 01JB5B0000000000000000R0{n:02}\ntype: {}\ntitle: {title}\n{review}created: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nText.\n", r#type)
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|p| tegg_format::nfc(p)).collect()
}
fn results(core: &Core, name: &str) -> BTreeSet<String> {
    core.query_run(QuerySource::Saved(name.into()), None, &env()).rows.iter().map(|r| tegg_format::nfc(&r.path)).collect()
}
fn inbox(core: &Core) -> BTreeSet<String> {
    core.inbox_list().iter().map(|r| tegg_format::nfc(&r.path)).collect()
}

#[test]
fn fr_qry_02_ac10_review_is_unreviewed_matches_the_inbox() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    write(&root, ".tegg/queries/Ke kontrole.yml", &query("Ke kontrole", ""));
    write(&root, ".tegg/queries/Rychlé ke kontrole.yml", &query("Rychlé ke kontrole", "quick-note"));
    let core = open(&root, &sb);
    let all = results(&core, "Ke kontrole");
    assert_eq!(all, set(&ELEVEN), "exactly the 11 Inbox members (FR-INB-01 AC-17): not Q4 (no review), Q5 (maybe), Q3, D2, DQ, N2, P2, Holý, the templates, Smazaná, no virtual Daily Note");
    assert_eq!(inbox(&core), all, "the filter's set equals the Inbox query's set (D-3467)");
    assert_eq!(results(&core, "Rychlé ke kontrole"), set(&[Q1, Q2, Q6, Q7, Q8]), "over `types: [quick-note]` the Inbox's Quick Notes only");
}

#[test]
fn fr_qry_02_ac10_the_value_compares_exactly() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    write(&root, ".tegg/queries/Ke kontrole.yml", &query("Ke kontrole", ""));
    // Runtime copies: other letter case and an accent are not `unreviewed` (D-3467, D-3488); quotes and spaces are.
    write(&root, "Pages/Velké písmeno.md", &note(1, "page", "Velké písmeno", "review: Unreviewed\n"));
    write(&root, "Quick Notes/Křičí.md", &note(2, "quick-note", "Křičí", "review: UNREVIEWED\n"));
    write(&root, "Nápady/S čárkou.md", &note(3, "nápad", "S čárkou", "review: unrevíewed\n"));
    write(&root, "Nápady/V uvozovkách.md", &note(4, "nápad", "V uvozovkách", "review: 'unreviewed'\n"));
    let core = open(&root, &sb);
    let all = results(&core, "Ke kontrole");
    for p in ["Pages/Velké písmeno.md", "Quick Notes/Křičí.md", "Nápady/S čárkou.md"] {
        assert!(!all.contains(&tegg_format::nfc(p)), "{p}: no case or accent folding on `review`");
    }
    assert!(all.contains(&tegg_format::nfc("Nápady/V uvozovkách.md")), "a quoted `'unreviewed'` is the string unreviewed");
    assert_eq!(inbox(&core), all, "the same set as the Inbox's");
}
