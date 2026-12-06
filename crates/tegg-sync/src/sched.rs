//! §5.12: when runs start (RA21; D-2724, D-2732). Pure: time is `now_ms`, so tests drive it with a fake clock.

/// A full run 5 s after the last vault write.
const WROTE_WAIT_MS: u64 = 5_000;
/// A full run every 5 minutes after the last run ended, while in the foreground.
const TICK_MS: u64 = 300_000;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Trigger {
    Opened,
    Foreground,
    Background { pending: bool },
    Wrote,
    Manual,
    Tick,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    Full,
    UploadOnly,
}

pub struct Scheduler {
    auto: bool,
    running: bool,
    queued: Option<Start>,
    foreground: bool,
    last_wrote: Option<u64>,
    last_ended: Option<u64>,
}

impl Scheduler {
    pub fn new(auto: bool) -> Scheduler {
        Scheduler { auto, running: false, queued: None, foreground: true, last_wrote: None, last_ended: None }
    }

    pub fn set_auto(&mut self, on: bool) {
        self.auto = on;
        if !on {
            self.last_wrote = None;
        }
    }

    /// Starts a run now (`Some`), or queues it behind the running one, or starts nothing (`None`).
    pub fn on(&mut self, t: Trigger, now_ms: u64) -> Option<Start> {
        let want = match t {
            Trigger::Manual => Some(Start::Full),
            Trigger::Opened | Trigger::Foreground => {
                self.foreground = true;
                self.auto.then_some(Start::Full)
            }
            Trigger::Background { pending } => {
                self.foreground = false;
                self.last_wrote = None;
                (self.auto && pending).then_some(Start::UploadOnly)
            }
            Trigger::Wrote => {
                if self.auto {
                    self.last_wrote = Some(now_ms);
                }
                None
            }
            Trigger::Tick => return self.poll(now_ms),
        };
        want.and_then(|s| self.start(s))
    }

    /// The timers: a write's wait and the foreground's 5 minutes.
    pub fn poll(&mut self, now_ms: u64) -> Option<Start> {
        if !self.auto {
            return None;
        }
        let due = self.next_wake().is_some_and(|w| now_ms >= w);
        if !due {
            return None;
        }
        self.last_wrote = None;
        self.start(Start::Full)
    }

    /// The running run ended: the queued run, if any, starts now.
    pub fn finished(&mut self, now_ms: u64) -> Option<Start> {
        self.running = false;
        self.last_ended = Some(now_ms);
        let next = self.queued.take()?;
        self.running = true;
        Some(next)
    }

    /// When `poll` next has something to start (ms), while the switch is on.
    pub fn next_wake(&self) -> Option<u64> {
        if !self.auto {
            return None;
        }
        let wrote = self.last_wrote.map(|w| w + WROTE_WAIT_MS);
        let tick = if self.foreground && !self.running { self.last_ended.map(|e| e + TICK_MS) } else { None };
        match (wrote, tick) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }

    fn start(&mut self, s: Start) -> Option<Start> {
        if self.running {
            self.queued = Some(match (self.queued, s) {
                (Some(Start::Full), _) | (_, Start::Full) => Start::Full,
                _ => Start::UploadOnly,
            });
            return None;
        }
        self.running = true;
        Some(s)
    }
}
