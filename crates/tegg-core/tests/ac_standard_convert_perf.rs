//! Slice SM-3, nightly: docs/acceptance/standard-markdown-writing.md FR-FMT-14 AC-36 (AP-2570): the 5,000-note reference
//! vault is converted within 2 minutes, with the real `@tegg/doc` engine, while the core answers. The test is in the module
//! `nfr_perf_convert`, so the push step's `--skip nfr_perf_` leaves it out; it belongs in the nightly step `core-perf-ac`,
//! after a build of packages/doc. Written from the AC and the contract only (D-61).
//!
//! Reading (reported): "the app stays usable" = while the job runs, opening a note (the core's part) and a search keep
//! their NFR-PERF targets at p95. The window's own smoothness needs the real app and no AC asks for it there.

mod common;

mod nfr_perf_convert {
    use std::sync::Arc;
    use std::time::{Duration, Instant, SystemTime};

    use crate::common::{indexable_notes, p95, reference_vault_copy, repo_root, sandbox, target};
    use tegg_core::{Core, CoreOptions, SearchQuery};
    use tegg_jobs::testing::NodeTransformer;
    use tegg_jobs::{JobOp, Phase};

    #[test]
    fn fr_fmt_14_ac36_conversion_speed() {
        let sb = sandbox();
        let root = reference_vault_copy(&sb);
        let paths = indexable_notes(&root);
        if paths.len() < 5_000 {
            panic!("setup: only {} notes", paths.len());
        }
        let core = Core::open(&root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("setup: Core::open");
        assert!(core.wait_idle(Duration::from_secs(1200)), "indexing ends");

        // The check is a dry run of the job, so it needs the text engine too.
        let engine = NodeTransformer::from_repo(&repo_root());
        assert!(engine.is_ok(), "npm run build --prefix packages/doc: {:?}", engine.as_ref().err());
        if let Ok(engine) = engine {
            core.jobs().set_transformer(Arc::new(engine));
        }
        let t0 = Instant::now();
        let check = core.convert_check();
        let t_check = t0.elapsed();
        let notes = check.as_ref().map(|c| c.notes).unwrap_or_default();
        assert!(notes >= 5_000, "gen-vault writes old headers, so every note changes: {check:?}");

        let t0 = Instant::now();
        let job = core.jobs().start(JobOp::Convert);
        assert!(job.is_ok(), "vault-convert starts: {job:?}");
        let job = job.unwrap_or_default();
        let (mut opens, mut searches) = (Vec::new(), Vec::new());
        let mut report = None;
        let mut i = 0;
        while report.is_none() && t0.elapsed() < Duration::from_secs(1800) {
            let t = Instant::now();
            let read = core.read_note(&paths[(i * 37) % paths.len()], SystemTime::now());
            std::hint::black_box(core.backlinks_panel(&paths[(i * 37) % paths.len()]));
            opens.push(t.elapsed());
            assert!(read.is_ok(), "a note is read during the conversion");
            let t = Instant::now();
            let found = core.search(&SearchQuery::text(["řeka", "projekt", "2026"][i % 3], chrono_tz::Europe::Prague));
            searches.push(t.elapsed());
            assert!(found.is_ok(), "search answers during the conversion");
            i += 1;
            report = core.jobs().wait(job, Duration::from_millis(200));
        }
        let took = t0.elapsed();
        let report = report.map(|r| (r.phase, r.written.len(), r.skipped.len()));
        let (open, search) = (p95(&mut opens), p95(&mut searches));
        println!("FR-FMT-14 AC-36: check {t_check:?}, conversion {took:?} of {notes} notes, p95 during it: open {open:?}, search {search:?}");
        assert_eq!(report.map(|(p, w, s)| (p, w >= notes, s)), Some((Phase::Done, true, 0)), "every note is written: {report:?}");
        let limit = target(Duration::from_secs(120), 1.0);
        assert!(took < limit, "the conversion takes {took:?}, the target is {limit:?}");
        let limit = target(Duration::from_millis(100), 1.0);
        assert!(open < limit, "opening a note meanwhile: p95 {open:?}, the target is {limit:?}");
        let limit = target(Duration::from_millis(200), 1.0);
        assert!(search < limit, "a search meanwhile: p95 {search:?}, the target is {limit:?}");
    }
}
