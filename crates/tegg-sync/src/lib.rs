//! Tegg's sync engine (slice AND-4, docs/contracts/android-sync.md): a platform-neutral crate (AR-03 AC-16) that brings
//! a vault folder and a remote folder together, file by file, behind the `Remote` trait (AR-04 AC-5, D-2707), with
//! Google Drive as the first adapter (`drive`). No network code: requests go through a `Transport` the shell supplies
//! (D-2705).
//!
//! COMPILE-ONLY STUBS (red tests, D-61): every item has the contract's signature and no behaviour. Bodies return empty
//! or wrong values, never panic, so the AC tests fail on their assertions (TS-I1, tools/qa/CONTRACT.md §5.2).

mod adapter;
mod clock;
mod engine;
mod overlay;
mod remote;
mod rules;
mod sched;
mod state;
mod transport;

pub use adapter::DriveSync;
pub use clock::{Clock, SystemClock};
pub use engine::{
    ConflictKind, Crash, Engine, EngineOptions, FetchError, HookPoint, Hooks, Keep, Progress, RemoteOnly, RunMode, RunOutcome, RunReport, SkippedItem,
    SyncConflict, SyncStatus, Transfers,
};
pub use overlay::SyncedFs;
pub use remote::{Account, Change, ChangePage, Cursor, EntryKind, Remote, RemoteEntry, RemoteError, RemoteId, RemoteOp, Revision};
pub use rules::{classify, conflict_copy_path, key, stamp, unsyncable_name, PathClass, SkippedKind};
pub use sched::{Scheduler, Start, Trigger};
pub use state::{Pairing, StateStore, SyncSettings, STATE_SCHEMA};
pub use transport::{HttpRequest, HttpResponse, Method, Transport, TransportError};

/// §8: the only module that names Drive (AR-04 AC-5).
pub mod drive;

/// §9: test fakes (feature `fakes`, D-2706).
#[cfg(feature = "fakes")]
pub mod fakes;
