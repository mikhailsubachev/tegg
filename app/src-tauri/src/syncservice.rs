//! The sync service guard (docs/contracts/android-sync.md §24.1; D-2810, FR-SYN-20 AC-13, AC-17).
//!
//! While a sync run is going, the Android shell holds a foreground service of type `dataSync`
//! (`app.tegg.android.SyncService`) with the notification `Syncing {count} files…`. `run_with` creates one
//! `ServiceGuard` per run, before `go(…)`; the engine's progress calls `transfers(remaining)`: the first call with
//! `remaining > 0` sends `Start { count }`, later ones `Update { count }` (at most every 500 ms). `Drop` sends `Stop` if
//! `Start` was sent, so every outcome (done, stopped, an error, a panic) stops the service; a run with no transfers sends
//! nothing. The calls go to a `Box<dyn Fn(ServiceCall)>`: the plugin's `syncService` command on the phone, a recorder in
//! the host tests. Compiled on every target (no platform API here).

use std::sync::Mutex;
use std::time::{Duration, Instant};

/// One call of the plugin command `syncService { action, count? }`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ServiceCall {
    Start { count: usize },
    Update { count: usize },
    Stop,
}

pub type ServiceSink = Box<dyn Fn(ServiceCall) + Send + Sync>;

/// §24.1: the notification's count changes at most this often.
const UPDATE_EVERY: Duration = Duration::from_millis(500);

#[derive(Default)]
struct State {
    /// When `Start` (or the last `Update`) was sent; `None` before `Start`.
    sent: Option<Instant>,
    /// The count last sent.
    count: usize,
    stopped: bool,
}

/// One run's hold on the sync service. The calls are sent under the guard's lock, so they reach the plugin in order
/// (`Start`, `Update`s, `Stop`), whichever of the engine's threads reports progress (§24.2).
pub struct ServiceGuard {
    send: ServiceSink,
    state: Mutex<State>,
}

impl ServiceGuard {
    pub fn new(send: ServiceSink) -> ServiceGuard {
        ServiceGuard { send, state: Mutex::new(State::default()) }
    }

    /// The run's progress: `remaining` transfers left (contract §5.13).
    pub fn transfers(&self, remaining: usize) {
        let mut s = self.state.lock().unwrap_or_else(|p| p.into_inner());
        if s.stopped {
            return;
        }
        match s.sent {
            None if remaining > 0 => {
                (self.send)(ServiceCall::Start { count: remaining });
                s.sent = Some(Instant::now());
                s.count = remaining;
            }
            None => {}
            // The run's last progress (0 left) changes nothing shown: `Stop` follows.
            Some(at) if remaining > 0 && remaining != s.count && at.elapsed() >= UPDATE_EVERY => {
                (self.send)(ServiceCall::Update { count: remaining });
                s.sent = Some(Instant::now());
                s.count = remaining;
            }
            Some(_) => {}
        }
    }
}

impl Drop for ServiceGuard {
    fn drop(&mut self) {
        let s = self.state.get_mut().unwrap_or_else(|p| p.into_inner());
        if s.sent.is_some() && !s.stopped {
            s.stopped = true;
            (self.send)(ServiceCall::Stop);
        }
    }
}
