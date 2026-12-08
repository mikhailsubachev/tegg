//! §5.11, §5.13: how a run stops (statuses), the retries of `Busy`, the hooks and the progress events.

use std::time::Duration;

use super::exec::Run;
use super::{lock, Engine, HookPoint, Progress, RunOutcome, RunReport, SyncStatus, Transfers};
use crate::remote::RemoteError;

/// Why a run stops before it settles.
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum Stop {
    Status(SyncStatus),
    /// A hook's simulated kill (§9.4).
    Crash,
}

pub(crate) type R<T> = Result<T, Stop>;

/// The waits between the tries of a `Busy` call (§5.11, CP-14): the sixth failure stops the run with `Retrying`.
const WAITS: [u64; 5] = [1, 2, 4, 8, 16];

pub(crate) fn report_of(outcome: RunOutcome) -> RunReport {
    RunReport { outcome, transfers: Transfers::default(), written: Vec::new(), new_conflicts: Vec::new() }
}

/// A local I/O failure stops the run; the next run tries again.
pub(crate) fn io_stop<E>(_e: E) -> Stop {
    Stop::Status(SyncStatus::Retrying)
}

/// `Run::call` without the run (§24.2: an item's remote call holds none of the run's state). Its waits are the
/// engine clock's.
pub(crate) fn call<T>(e: &Engine, mut f: impl FnMut() -> Result<T, RemoteError>) -> R<Result<T, RemoteError>> {
    let mut tries = 0;
    loop {
        match f() {
            Ok(v) => return Ok(Ok(v)),
            Err(RemoteError::Busy) => {
                if tries >= WAITS.len() {
                    return Err(Stop::Status(SyncStatus::Retrying));
                }
                e.opts.clock.sleep(Duration::from_secs(WAITS[tries]));
                tries += 1;
            }
            Err(RemoteError::Offline) => return Err(Stop::Status(SyncStatus::Offline)),
            Err(RemoteError::NeedsSignIn) => return Err(Stop::Status(SyncStatus::NeedsSignIn)),
            Err(RemoteError::Denied(_)) | Err(RemoteError::Other(_)) => return Err(Stop::Status(SyncStatus::Retrying)),
            Err(e) => return Ok(Err(e)),
        }
    }
}

/// A test hook (§9.4), on the thread of the item that reaches it (§24.2).
pub(crate) fn hook(e: &Engine, p: HookPoint<'_>) -> R<()> {
    match &e.opts.hooks {
        Some(h) => h.at(p).map_err(|_| Stop::Crash),
        None => Ok(()),
    }
}

impl Run<'_> {
    /// One remote call with §5.11's retries. Errors that stop the run are `Err`; the others (`NotFound`, `Full`,
    /// `CursorInvalid`) come back in the inner result for the caller to decide.
    pub(crate) fn call<T>(&mut self, f: impl FnMut() -> Result<T, RemoteError>) -> R<Result<T, RemoteError>> {
        call(self.e, f)
    }

    /// A remote call whose `NotFound`/`Full`/`CursorInvalid` the caller doesn't expect: they stop the run too.
    pub(crate) fn must<T>(&mut self, f: impl FnMut() -> Result<T, RemoteError>) -> R<T> {
        match self.call(f)? {
            Ok(v) => Ok(v),
            Err(RemoteError::NotFound) => Err(Stop::Status(SyncStatus::FolderGone)),
            Err(_) => Err(Stop::Status(SyncStatus::Retrying)),
        }
    }

    pub(crate) fn hook(&self, p: HookPoint<'_>) -> R<()> {
        hook(self.e, p)
    }

    /// One transfer done: `remaining` counts down (§5.13).
    pub(crate) fn tick(&mut self, path: &str) {
        self.remaining = self.remaining.saturating_sub(1);
        let st = SyncStatus::Syncing { remaining: self.remaining };
        lock(&self.e.shared).status = st.clone();
        if let Some(p) = &self.e.opts.progress {
            p(Progress { status: st, remaining: self.remaining, path: Some(path.to_string()) });
        }
    }

    pub(crate) fn started(&mut self, planned: usize) {
        self.remaining = planned;
        let st = SyncStatus::Syncing { remaining: planned };
        lock(&self.e.shared).status = st.clone();
        if let Some(p) = &self.e.opts.progress {
            p(Progress { status: st, remaining: planned, path: None });
        }
    }

    pub(crate) fn ended(&self, status: &SyncStatus) {
        if let Some(p) = &self.e.opts.progress {
            p(Progress { status: status.clone(), remaining: 0, path: None });
        }
    }
}
