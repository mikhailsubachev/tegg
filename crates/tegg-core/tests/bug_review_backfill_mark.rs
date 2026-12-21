//! Regression (QA review of the review-grouping slice, FR-INB-01 AC-21; docs/contracts/ms4-jobs.md §16.4): the core
//! removes the backfill's done mark only when it creates a new `index.sqlite`, not whenever the index is empty. A vault
//! with no notes kept an empty index, so every open cleared the mark and ran the job again.

mod common;

use std::sync::Arc;
use std::time::Duration;

use common::{repo_root, sandbox};
use tegg_core::tegg_jobs::testing::NodeTransformer;
use tegg_core::{Core, CoreOptions};

fn open(root: &std::path::Path, dirs: &tegg_core::AppDirs) -> Core {
    let core = match Core::open(root, dirs, CoreOptions { watch: false, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    assert!(core.wait_idle(Duration::from_secs(60)), "setup: idle");
    match NodeTransformer::from_repo(&repo_root()) {
        Ok(t) => core.jobs().set_transformer(Arc::new(t)),
        Err(e) => panic!("setup: NodeTransformer (npm run build --prefix packages/doc): {e}"),
    }
    core
}

#[test]
fn bug_qa_fr_inb_01_ac21_an_empty_vaults_mark_survives_a_reopen() {
    let sb = sandbox();
    let root = sb.base.join("Prázdný");
    std::fs::create_dir_all(&root).expect("setup: vault dir");
    let copied = std::process::Command::new("cp").arg("-R").arg(repo_root().join("tests/fixtures/vaults/new-empty/.tegg")).arg(root.join(".tegg")).status();
    assert!(copied.is_ok_and(|s| s.success()), "setup: new-empty's .tegg/ (a vault with no notes)");
    {
        let core = open(&root, &sb.dirs);
        match core.review_backfill_start_while(&|| true) {
            Ok(Some(job)) => assert!(core.jobs().wait(job, Duration::from_secs(60)).is_some(), "the job reports"),
            other => panic!("the first open starts the job: {other:?}"),
        }
        assert!(core.review_backfill_done(), "the mark is set after the first run");
    }
    let core = open(&root, &sb.dirs);
    assert!(core.review_backfill_done(), "reopening keeps the mark: the index file exists, it is just empty");
    match core.review_backfill_start_while(&|| true) {
        Ok(started) => assert_eq!(started, None, "no job on reopen"),
        Err(e) => panic!("review_backfill_start_while: {e:?}"),
    }
}
