//! Slice AND-4, L4s: docs/acceptance/android-sync.md FR-SYN-20 AC-13 "When sync runs, and when it doesn't" (RA21;
//! AP-2224 → D-2724, D-2732), the scheduler's part, through docs/contracts/android-sync.md §5.12: `Scheduler` is pure,
//! time is `now_ms`. `on` answers Some(start) when a run starts now, None when nothing starts or the trigger is queued
//! behind a running run; `poll` serves the timers; `finished` ends the running run and answers the queued one.
//! Written from the ACs and the contract only (D-61).

use tegg_sync::{Scheduler, Start, Trigger};

const WAIT: u64 = 5_000;
const TICK: u64 = 300_000;

/// A scheduler with no run going: `on(t)` then, if a run started, `finished` right after.
fn fire(s: &mut Scheduler, t: Trigger, at: u64) -> Option<Start> {
    let r = s.on(t, at);
    if r.is_some() {
        assert_eq!(s.finished(at + 1), None, "{t:?}: nothing queued behind one trigger");
    }
    r
}

#[test]
fn fr_syn_20_ac13_when_sync_runs() {
    // RA21's rows with the switch on.
    let mut s = Scheduler::new(true);
    assert_eq!(fire(&mut s, Trigger::Opened, 0), Some(Start::Full), "the vault opens: a full run");
    assert_eq!(fire(&mut s, Trigger::Foreground, 10), Some(Start::Full), "back in the foreground: a full run");
    assert_eq!(fire(&mut s, Trigger::Manual, 20), Some(Start::Full), "Sync now: a full run");

    // A vault write: a full run 5 s after the last write.
    let mut s = Scheduler::new(true);
    assert_eq!(fire(&mut s, Trigger::Opened, 0), Some(Start::Full), "setup");
    assert_eq!(s.on(Trigger::Wrote, 1_000), None, "a write starts nothing at once");
    assert_eq!(s.poll(1_000 + WAIT - 1), None, "not before 5 s");
    assert_eq!(s.on(Trigger::Wrote, 3_000), None, "a second write");
    assert_eq!(s.poll(1_000 + WAIT), None, "5 s after the first write but not after the last: nothing");
    assert_eq!(s.next_wake(), Some(3_000 + WAIT), "the next wake is 5 s after the last write");
    assert_eq!(s.poll(3_000 + WAIT), Some(Start::Full), "5 s after the last write: a full run");
    assert_eq!(s.finished(3_000 + WAIT + 50), None, "nothing queued");

    // Every 5 minutes in the foreground.
    let t0 = 10_000;
    assert_eq!(s.poll(3_000 + WAIT + 50 + TICK - 1), None, "not before 5 minutes after the last run ended");
    assert_eq!(s.poll(3_000 + WAIT + 50 + TICK), Some(Start::Full), "5 minutes after the last run ended: a full run");
    assert_eq!(s.finished(t0 + TICK * 2), None, "nothing queued");

    // Background: an upload-only run with pending uploads, none without; timers stop until Foreground.
    let mut s = Scheduler::new(true);
    assert_eq!(fire(&mut s, Trigger::Opened, 0), Some(Start::Full), "setup");
    assert_eq!(fire(&mut s, Trigger::Background { pending: true }, 100), Some(Start::UploadOnly), "hidden with uploads pending: an upload-only run");
    assert_eq!(fire(&mut s, Trigger::Background { pending: false }, 200), None, "hidden with nothing pending: no run");
    assert_eq!(s.poll(200 + TICK * 3), None, "no periodic run in the background");
    assert_eq!(fire(&mut s, Trigger::Foreground, 200 + TICK * 3 + 1), Some(Start::Full), "the foreground again");

    // The switch off: only Sync now.
    let mut s = Scheduler::new(false);
    for t in [Trigger::Opened, Trigger::Foreground, Trigger::Wrote, Trigger::Tick, Trigger::Background { pending: true }] {
        assert_eq!(s.on(t, 0), None, "switch off: {t:?} starts nothing");
    }
    assert_eq!(s.poll(TICK * 10), None, "switch off: no timer");
    assert_eq!(s.on(Trigger::Manual, TICK * 10), Some(Start::Full), "switch off: Sync now still runs");
    s.set_auto(true);
    assert_eq!(s.finished(TICK * 10 + 1), None, "nothing queued");
    assert_eq!(fire(&mut s, Trigger::Foreground, TICK * 11), Some(Start::Full), "the switch on again");

    // A trigger during a run queues exactly one more run.
    let mut s = Scheduler::new(true);
    assert_eq!(s.on(Trigger::Opened, 0), Some(Start::Full), "a run starts");
    assert_eq!(s.on(Trigger::Manual, 10), None, "Sync now during the run is queued");
    assert_eq!(s.on(Trigger::Foreground, 20), None, "a second trigger is queued too");
    assert_eq!(s.on(Trigger::Background { pending: true }, 30), None, "and a third");
    assert_eq!(s.finished(40), Some(Start::Full), "exactly one more run, full when any queued trigger was full");
    assert_eq!(s.finished(50), None, "and no other");
    let mut s = Scheduler::new(true);
    assert_eq!(s.on(Trigger::Opened, 0), Some(Start::Full), "a run starts");
    assert_eq!(s.on(Trigger::Background { pending: true }, 10), None, "hidden during the run is queued");
    assert_eq!(s.finished(20), Some(Start::UploadOnly), "only background triggers queued: an upload-only run");
}
