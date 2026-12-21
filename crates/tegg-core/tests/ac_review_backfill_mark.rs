//! When the one-off review backfill runs, and its done mark, L4 at `tegg-core` (docs/contracts/ms4-jobs.md §16.4;
//! D-3464, D-3479, D-3480). docs/acceptance/inbox.md FR-INB-01 AC-22 step 4 (a file that is online-only when the job
//! plans is skipped `placeholder` and the mark stays unset, D-3479; a `job_retry` doesn't set it, the next open does;
//! the phone starts no job, D-3480) and queries.md FR-QRY-02 AC-10's clause "after the backfill (FR-INB-01 AC-19) it
//! returns R61's 13". Plan, writes, skips and kills are in crates/tegg-jobs/tests/ac_review_backfill.rs.
//! On temporary copies of tests/fixtures/vaults/inbox/ with new-empty's `.tegg/` and the real `@tegg/doc` transformer
//! (`npm run build --prefix packages/doc`). Written after the build from the ACs and the contract to close QA gaps
//! (Red-First-Exempt, owner-approved 2026-12-21); every check is an assertion (TS-I1).

mod common;

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, Sandbox};
use tegg_core::queries_q::{QueryEnv, QuerySource};
use tegg_core::tegg_jobs::testing::NodeTransformer;
use tegg_core::tegg_jobs::{JobReport, Phase, RetryOutcome, SkipReason};
use tegg_core::{Core, CoreOptions, OpenExtras};

const Q1: &str = "Quick Notes/Koupit mléko.md";
const Q2: &str = "Quick Notes/Nápad na článek.md";
const Q4: &str = "Quick Notes/Bez stavu.md";
const Q4_STUB: &str = "Quick Notes/.Bez stavu.md.icloud";
const Q5: &str = "Quick Notes/Divná hodnota.md";
const Q6: &str = "Quick Notes/Žluťoučký kůň.md";
const Q7: &str = "Quick Notes/Bez offsetu.md";
const Q8: &str = "Quick Notes/Bez data.md";
const D1: &str = "Daily/2026-10-13.md";
const D3: &str = "Daily/2026-10-07.md";
const N1: &str = "Nápady/Aplikace na čaj.md";
const P1: &str = "Pages/Zachycená stránka.md";
const T1: &str = "Tasks/Zavolat instalatérovi.md";
const S1: &str = "Schůzky/Porada týmu.md";
/// inbox.md R61: the Inbox after the backfill.
const MEMBERS_13: [&str; 13] = [Q1, Q2, Q4, Q5, Q6, Q7, Q8, D1, D3, N1, P1, T1, S1];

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
fn read(root: &Path, rel: &str) -> Option<Vec<u8>> {
    std::fs::read(root.join(rel)).ok()
}
/// Every vault file with its bytes (what "writes nothing" is checked against).
fn files(root: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    fn walk(d: &Path, out: &mut Vec<(PathBuf, Vec<u8>)>) {
        for e in std::fs::read_dir(d).expect("read_dir").flatten() {
            let p = e.path();
            if p.is_dir() {
                walk(&p, out);
            } else {
                out.push((p.clone(), std::fs::read(&p).expect("read")));
            }
        }
    }
    let mut out = Vec::new();
    walk(root, &mut out);
    out.sort();
    out
}
fn open(root: &Path, sb: &Sandbox, extras: OpenExtras) -> Core {
    let core = match Core::open_ext(root, &sb.dirs, CoreOptions { watch: false, sync: None }, extras) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open_ext: {e:?}"),
    };
    assert!(core.wait_idle(Duration::from_secs(120)), "setup: the index becomes idle");
    match NodeTransformer::from_repo(&repo_root()) {
        Ok(t) => core.jobs().set_transformer(Arc::new(t)),
        Err(e) => panic!("setup: NodeTransformer (npm run build --prefix packages/doc): {e}"),
    }
    core
}
/// Starts the backfill as the shell does on a vault open and waits for its report (None: no job started).
fn backfill(core: &Core) -> Option<(tegg_core::tegg_jobs::JobId, JobReport)> {
    match core.review_backfill_start_while(&|| true) {
        Err(e) => panic!("review_backfill_start_while: {e:?}"),
        Ok(None) => None,
        Ok(Some(job)) => match core.jobs().wait(job, Duration::from_secs(60)) {
            Some(r) => Some((job, r)),
            None => panic!("no report for job {job} within 60 s"),
        },
    }
}
fn mark(core: &Core) -> PathBuf {
    core.vault().local_dir().join("review-backfill.json")
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|p| tegg_format::nfc(p)).collect()
}
fn env() -> QueryEnv {
    QueryEnv { today: NaiveDate::from_ymd_opt(2026, 10, 14).expect("date"), tz: "Europe/Prague".parse().expect("zone"), week_start: Weekday::Mon, locale: "cs".into() }
}
fn query(title: &str, types: &str) -> String {
    format!("# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › {title}.\nversion: 1\ntitle: {title}\ntypes: [{types}]\nmatch: all\nfilters:\n  - review: unreviewed\nsort: {{ by: title, order: asc }}\nlimit: 100\nview: table\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n")
}

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-22

#[test]
fn fr_inb_01_ac22_the_phone_starts_no_backfill() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    let before = files(&root);
    let core = open(&root, &sb, OpenExtras { bulk_jobs: false });
    match core.review_backfill_start_while(&|| true) {
        Ok(started) => assert_eq!(started, None, "the phone (`bulk_jobs == false`) starts no backfill job (D-3480)"),
        Err(e) => panic!("review_backfill_start_while on the phone: {e:?}"),
    }
    std::thread::sleep(Duration::from_millis(300));
    assert!(!core.review_backfill_done(), "and sets no done mark");
    assert!(!mark(&core).exists(), "no mark file");
    assert_eq!(core.backups().len(), 0, "no backup");
    drop(core);
    assert!(files(&root) == before, "no vault file is written on the phone");
}

#[test]
fn fr_inb_01_ac22_an_online_only_file_is_skipped_and_leaves_the_mark_unset() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    // Q4 is online-only (an iCloud stub) when the job plans.
    std::fs::rename(root.join(Q4), root.join(Q4_STUB)).expect("setup: Q4 as an iCloud stub");
    let q5 = read(&root, Q5);
    let core = open(&root, &sb, OpenExtras::default());
    let (_, report) = backfill(&core).expect("the first open starts the job");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    let skipped: Vec<_> = report.skipped.iter().map(|s| (tegg_format::nfc(&s.path), s.reason.clone())).collect();
    assert_eq!(skipped, [(tegg_format::nfc(Q4), SkipReason::Placeholder)], "Q4 is skipped `placeholder` (D-3479): {report:?}");
    assert!(!root.join(Q4).exists(), "Q4 is not written (the stub stays a stub)");
    assert_ne!(read(&root, Q5), q5, "Q5 is still written");
    assert!(!core.review_backfill_done(), "a run with a skip leaves the mark unset (D-3479)");
    assert!(!mark(&core).exists(), "no mark file");
    drop(core);
    // The next open runs again (the file is still online-only): still skipped, still no mark.
    let core = open(&root, &sb, OpenExtras::default());
    let (_, again) = backfill(&core).expect("the next open runs the job again");
    assert_eq!(again.skipped.iter().map(|s| (tegg_format::nfc(&s.path), s.reason.clone())).collect::<Vec<_>>(), [(tegg_format::nfc(Q4), SkipReason::Placeholder)], "{again:?}");
    assert!(again.written.is_empty(), "nothing else to write: {again:?}");
    assert!(!core.review_backfill_done(), "still no mark");
}

#[test]
fn fr_inb_01_ac22_a_retry_does_not_set_the_mark() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    std::fs::rename(root.join(Q4), root.join(Q4_STUB)).expect("setup: Q4 as an iCloud stub");
    {
        let core = open(&root, &sb, OpenExtras::default());
        let (job, report) = backfill(&core).expect("the job runs");
        assert_eq!(report.skipped.len(), 1, "Q4 is skipped: {report:?}");
        // A Retry while Q4 is still online-only skips it again: no mark.
        match core.jobs().retry(job, Q4) {
            Ok(o) => assert_eq!(o, RetryOutcome::Skipped(SkipReason::Placeholder), "the Retry still skips"),
            Err(e) => panic!("job_retry: {e:?}"),
        }
        assert!(!core.review_backfill_done(), "a Retry that still skips doesn't set the mark");
        // Downloaded: the Retry writes Q4, and still doesn't set the mark (ms4-jobs §16.4).
        std::fs::rename(root.join(Q4_STUB), root.join(Q4)).expect("setup: Q4 downloaded");
        match core.jobs().retry(job, Q4) {
            Ok(o) => assert_eq!(o, RetryOutcome::Written, "the Retry writes Q4"),
            Err(e) => panic!("job_retry: {e:?}"),
        }
        let q4 = String::from_utf8(read(&root, Q4).expect("Q4")).expect("UTF-8");
        assert!(q4.contains("\nreview: unreviewed\n"), "Q4 is marked unreviewed:\n{q4}");
        assert!(!core.review_backfill_done(), "a Retry that writes doesn't set the mark either");
    }
    // The next open finds nothing and sets the mark.
    let before = files(&root);
    let core = open(&root, &sb, OpenExtras::default());
    let (_, r) = backfill(&core).expect("the next open runs the job");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert!(r.written.is_empty() && r.skipped.is_empty(), "it finds nothing: {r:?}");
    assert!(core.review_backfill_done(), "and sets the mark");
    assert!(files(&root) == before, "no vault file is written");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-02 AC-10

#[test]
fn fr_qry_02_ac10_after_the_backfill_the_filter_returns_the_inboxs_13() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    write(&root, ".tegg/queries/Ke kontrole.yml", &query("Ke kontrole", ""));
    let core = open(&root, &sb, OpenExtras::default());
    let (_, r) = backfill(&core).expect("the first open starts the job");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert!(core.wait_idle(Duration::from_secs(30)), "the index catches up with the writes");
    let rows: BTreeSet<String> = core.query_run(QuerySource::Saved("Ke kontrole".into()), None, &env()).rows.iter().map(|r| tegg_format::nfc(&r.path)).collect();
    let inbox: BTreeSet<String> = core.inbox_list().iter().map(|r| tegg_format::nfc(&r.path)).collect();
    assert_eq!(rows, set(&MEMBERS_13), "after the backfill `review is unreviewed` returns R61's 13");
    assert_eq!(inbox, rows, "the same members as the Inbox");
}
