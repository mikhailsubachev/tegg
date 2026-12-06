//! §9.4: the engine's clock.

use std::time::Duration;

use chrono::{DateTime, FixedOffset};

pub trait Clock: Send + Sync {
    fn now(&self) -> DateTime<FixedOffset>;
    fn sleep(&self, d: Duration);
}

/// The real clock. Stub: the Unix epoch, and no sleep.
pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> DateTime<FixedOffset> {
        DateTime::from_timestamp(0, 0).unwrap_or_default().fixed_offset()
    }
    fn sleep(&self, _d: Duration) {}
}
