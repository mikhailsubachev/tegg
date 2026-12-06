//! §5.12: when runs start (RA21; D-2724, D-2732). Pure. Stub: never starts a run.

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
    _auto: bool,
}

impl Scheduler {
    pub fn new(auto: bool) -> Scheduler {
        Scheduler { _auto: auto }
    }
    pub fn set_auto(&mut self, on: bool) {
        self._auto = on;
    }
    /// Start now, or queue (None).
    pub fn on(&mut self, _t: Trigger, _now_ms: u64) -> Option<Start> {
        None
    }
    /// The timers.
    pub fn poll(&mut self, _now_ms: u64) -> Option<Start> {
        None
    }
    /// The run ended: the queued one, if any.
    pub fn finished(&mut self, _now_ms: u64) -> Option<Start> {
        None
    }
    pub fn next_wake(&self) -> Option<u64> {
        None
    }
}
