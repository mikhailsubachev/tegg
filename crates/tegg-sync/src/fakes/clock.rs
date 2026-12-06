//! §9.4: a clock tests move by hand; `sleep` records the wait and advances at once.

use std::sync::Mutex;
use std::time::Duration;

use chrono::{DateTime, FixedOffset};

use crate::clock::Clock;

pub struct FakeClock {
    now: Mutex<DateTime<FixedOffset>>,
    sleeps: Mutex<Vec<Duration>>,
}

impl FakeClock {
    /// `FakeClock::new("2026-10-14T12:00:00+02:00")`; an unreadable time starts at the Unix epoch.
    pub fn new(start: &str) -> FakeClock {
        let t = DateTime::parse_from_rfc3339(start).unwrap_or_else(|_| DateTime::from_timestamp(0, 0).unwrap_or_default().fixed_offset());
        FakeClock { now: Mutex::new(t), sleeps: Mutex::new(Vec::new()) }
    }
    pub fn advance(&self, d: Duration) {
        let mut n = self.now.lock().unwrap_or_else(|e| e.into_inner());
        *n += chrono::Duration::from_std(d).unwrap_or_default();
    }
    pub fn sleeps(&self) -> Vec<Duration> {
        self.sleeps.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
}

impl Clock for FakeClock {
    fn now(&self) -> DateTime<FixedOffset> {
        *self.now.lock().unwrap_or_else(|e| e.into_inner())
    }
    fn sleep(&self, d: Duration) {
        self.sleeps.lock().unwrap_or_else(|e| e.into_inner()).push(d);
        self.advance(d);
    }
}
