//! docs/contracts/ms4-jobs.md §16.4 (D-3464, D-3479, D-3480): when the one-off review backfill of Quick Notes and Daily
//! Notes runs, and its machine-local done mark (FR-STO-07). The job itself is `JobOp::ReviewBackfill` in `tegg-jobs`.

use std::time::{Duration, Instant};

use crate::{Core, CoreError, Shared};

const MARK_FILE: &str = "review-backfill.json";
const MARK: &[u8] = br#"{"version":1,"done":true}"#;

impl Core {
    /// Starts the backfill unless this vault's mark is set or bulk jobs are off (the phone, D-3480); waits for the index
    /// and the text engine first. `Cancelled` once `wanted` is false (the vault was closed).
    pub fn review_backfill_start_while(&self, wanted: &dyn Fn() -> bool) -> Result<Option<tegg_jobs::JobId>, CoreError> {
        if !self.bulk_jobs || done(&self.shared) {
            return Ok(None);
        }
        while !self.wait_idle(Duration::from_millis(250)) {
            if !wanted() {
                return Err(CoreError::Cancelled);
            }
        }
        let end = Instant::now() + Duration::from_secs(30);
        while !self.jobs_engine.transformer_ready() && wanted() && Instant::now() < end {
            std::thread::sleep(Duration::from_millis(50));
        }
        if !wanted() {
            return Err(CoreError::Cancelled);
        }
        self.jobs_engine.start(tegg_jobs::JobOp::ReviewBackfill).map(Some).map_err(|e| CoreError::Job(format!("{e:?}")))
    }

    /// The done mark of this vault (`<local_dir>/review-backfill.json`).
    pub fn review_backfill_done(&self) -> bool {
        done(&self.shared)
    }
}

fn mark_file(shared: &Shared) -> std::path::PathBuf {
    shared.vault.local_dir().join(MARK_FILE)
}

fn done(shared: &Shared) -> bool {
    tegg_vault::read_local_file(&mark_file(shared)).and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok()).is_some_and(|v| v["done"] == true)
}

/// Set by the job when it ends `done` with nothing skipped.
pub(crate) fn set_done(shared: &Shared) {
    if !done(shared) {
        let _ = tegg_vault::write_local_file(&mark_file(shared), MARK);
    }
}

/// A new index is a fresh start (FR-INB-01 AC-21): the mark goes with it.
pub(crate) fn clear(local: &std::path::Path) {
    let p = local.join(MARK_FILE);
    if p.exists() {
        let _ = tegg_vault::remove_local_path(&p);
    }
}
