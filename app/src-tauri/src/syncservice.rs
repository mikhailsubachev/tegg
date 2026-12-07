//! The sync service guard (docs/contracts/android-sync.md §24.1; D-2810, FR-SYN-20 AC-13, AC-17).
//!
//! While a sync run is going, the Android shell holds a foreground service of type `dataSync`
//! (`app.tegg.android.SyncService`) with the notification `Syncing {count} files…`. `run_with` creates one
//! `ServiceGuard` per run, before `go(…)`; the engine's progress calls `transfers(remaining)`: the first call with
//! `remaining > 0` sends `Start { count }`, later ones `Update { count }` (at most every 500 ms). `Drop` sends `Stop` if
//! `Start` was sent, so every outcome (done, stopped, an error, a panic) stops the service; a run with no transfers sends
//! nothing. The calls go to a `Box<dyn Fn(ServiceCall)>`: the plugin's `syncService` command on the phone, a recorder in
//! the host tests. Compiled on every target (no platform API here).
//!
//! Red-commit stub: it sends nothing yet.

/// One call of the plugin command `syncService { action, count? }`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ServiceCall {
    Start { count: usize },
    Update { count: usize },
    Stop,
}

pub type ServiceSink = Box<dyn Fn(ServiceCall) + Send + Sync>;

pub struct ServiceGuard {
    #[allow(dead_code)]
    send: ServiceSink,
}

impl ServiceGuard {
    pub fn new(send: ServiceSink) -> ServiceGuard {
        ServiceGuard { send }
    }

    /// The run's progress: `remaining` transfers left (contract §5.13).
    pub fn transfers(&self, _remaining: usize) {}
}

impl Drop for ServiceGuard {
    fn drop(&mut self) {}
}
