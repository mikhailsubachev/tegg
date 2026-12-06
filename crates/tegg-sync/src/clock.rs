//! §9.4: the engine's clock (the copy names' time, `foundAt`, `lastSynced`, the retry waits of §5.11).

use std::time::Duration;

use chrono::{DateTime, FixedOffset};

pub trait Clock: Send + Sync {
    fn now(&self) -> DateTime<FixedOffset>;
    fn sleep(&self, d: Duration);
}

/// The real clock: the local time with its offset, and a real sleep.
pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> DateTime<FixedOffset> {
        chrono::Local::now().fixed_offset()
    }
    fn sleep(&self, d: Duration) {
        std::thread::sleep(d);
    }
}
