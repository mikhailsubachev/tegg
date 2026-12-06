//! §9: the fakes (feature `fakes`; D-2706): `MemRemote` (Drive's semantics in memory, L4s), `StubTransport` (canned
//! HTTP replies, L1d), `DirRemote` (a folder as Drive, the test APK) and `FakeClock`.

mod clock;
mod dir;
mod mem;
mod stub;

pub use clock::FakeClock;
pub use dir::DirRemote;
pub use mem::MemRemote;
pub use stub::{Reply, StubTransport};

pub(crate) use crate::rules::md5_hex;

/// RFC 3339 in UTC with milliseconds, as Drive writes times.
pub(crate) fn utc(t: &chrono::DateTime<chrono::FixedOffset>) -> String {
    t.with_timezone(&chrono::Utc).to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
}
