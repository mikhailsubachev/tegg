//! 0.11.1, L4s and L1 on the Mac host: docs/acceptance/android-sync.md FR-SYN-20 AC-17 "A run keeps going in the
//! background" (D-2812), its L4s part, and FR-SYN-20 AC-18 "Up to 4 transfers at once" (D-2813), its L1 part, through
//! docs/contracts/android-sync.md §24.1 and §24.2.
//!
//! AC-17 (L4s): the shell's service guard is started before a run's first transfer and stopped when the run ends, for
//! each outcome (done, stopped, an error, a panic in a hook); a run with no transfers starts no service. The engine runs
//! on `MemRemote`; its progress goes to a `ServiceGuard` made for that run, as `run_with` does (§24.1), and the guard's
//! calls are recorded with the number of transfer requests the fake had seen at that moment.
//!
//! Red-test readings (reported as RT points): §24.1 places `ServiceGuard` in `mobilesync.rs`, which is compiled for the
//! phone only; the host tests reach it as `tegg_app_lib::syncservice::{ServiceGuard, ServiceCall}` (a module compiled on
//! every target, used by `mobilesync.rs`), `ServiceGuard::new(Box<dyn Fn(ServiceCall) + Send + Sync>)`,
//! `transfers(&self, remaining)`, `ServiceCall::{Start { count }, Update { count }, Stop}`. AC-18's L1 part reads the
//! shell's source: every `EngineOptions { … }` in `src/` passes `transfers: 4` (or a `const` of the same file that is 4).
//! No test touches the network (D-60). Written from the ACs and the contract only (D-61).

use std::panic::{catch_unwind, AssertUnwindSafe};
use std::path::PathBuf;
use std::sync::{Arc, Mutex, Weak};

use tegg_app_lib::syncservice::{ServiceCall, ServiceGuard};
use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Crash, Engine, EngineOptions, HookPoint, Hooks, Pairing, Progress, RemoteError, RemoteId, RemoteOp, RunMode, RunOutcome};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const XFER: [RemoteOp; 7] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder, RemoteOp::DownloadRevision];

#[derive(Clone, Copy, PartialEq, Eq)]
enum HookMode {
    Off,
    Crash,
    Panic,
}

/// Fails the first download's local write when armed.
struct FaultHook {
    mode: Mutex<HookMode>,
}
impl Hooks for FaultHook {
    fn at(&self, p: HookPoint<'_>) -> Result<(), Crash> {
        let mode = self.mode.lock().map(|m| *m).unwrap_or(HookMode::Off);
        if let HookPoint::AfterTempWritten(_) = p {
            match mode {
                HookMode::Crash => return Err(Crash),
                HookMode::Panic => panic!("a panic in a hook (FR-SYN-20 AC-17)"),
                HookMode::Off => {}
            }
        }
        Ok(())
    }
}

struct World {
    dir: PathBuf,
    remote: Arc<MemRemote>,
    folder: RemoteId,
    engine: Engine,
    vault: Vault,
    hook: Arc<FaultHook>,
    /// The running run's guard, as the shell's progress callback reaches it.
    slot: Arc<Mutex<Weak<ServiceGuard>>>,
}
impl Drop for World {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

fn transfers_seen(remote: &MemRemote) -> usize {
    remote.log().iter().filter(|(op, _, _)| XFER.contains(op)).count()
}

/// A paired vault, settled, with Drive at `My Drive/Tegg/sync`.
fn world(tag: &str) -> World {
    let dir = std::env::temp_dir().join(format!("tegg-ac17-{tag}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    remote.put_path(&folder, ".tegg/vault.yml", b"version: 1\ndefault-type: Quick Note\n");
    remote.put_path(&folder, "Pages/Výlet.md", "# Výlet\n\nPlán cesty.\n".as_bytes());
    let files = dir.join("files");
    let root = files.join("synced/sync");
    let dirs = AppDirs { root: files.clone() };
    let hook = Arc::new(FaultHook { mode: Mutex::new(HookMode::Off) });
    let slot: Arc<Mutex<Weak<ServiceGuard>>> = Arc::new(Mutex::new(Weak::new()));
    let to_guard = slot.clone();
    let progress: Arc<dyn Fn(Progress) + Send + Sync> = Arc::new(move |p: Progress| {
        let g = to_guard.lock().ok().and_then(|w| w.upgrade());
        if let Some(g) = g {
            g.transfers(p.remaining);
        }
    });
    let engine = Engine::open(EngineOptions {
        remote: remote.clone(),
        state_dir: files.join("sync/0000000000000000"),
        clock,
        tz: chrono_tz::Europe::Prague,
        hooks: Some(hook.clone()),
        report: None,
        progress: Some(progress),
        transfers: 4,
    });
    assert!(engine.is_ok(), "setup: Engine::open");
    let engine = engine.unwrap_or_else(|_| unreachable!());
    let paired = engine.pair(Pairing {
        root: root.clone(),
        name: "sync".into(),
        account_id: "TEST-PERM".into(),
        email: "test@example.invalid".into(),
        folder_id: folder.clone(),
        folder_path: "My Drive/Tegg/sync".into(),
        ancestors: vec![tegg, my],
        paired_at: NOW.into(),
        first_run_done: false,
    });
    assert!(paired.is_ok(), "setup: Engine::pair");
    assert_eq!(engine.first_run(&root, &dirs).outcome, RunOutcome::Settled, "setup: the pairing's first run settles");
    let vault = Vault::open(&root, &dirs);
    assert!(vault.is_ok(), "setup: Vault::open of the synced folder");
    let vault = vault.unwrap_or_else(|_| unreachable!());
    remote.clear_log();
    World { dir, remote, folder, engine, vault, hook, slot }
}

impl World {
    /// `n` new notes on Drive: a run downloads them.
    fn drive_notes(&self, n: usize) {
        for i in 1..=n {
            self.remote.put_path(&self.folder, &format!("Pages/Poznámka {i:02}.md"), format!("Poznámka {i}: Žluťoučký kůň úpěl.\n").as_bytes());
        }
    }
    /// One run under a guard made for it, as `run_with` does; returns the outcome (None after a panic) and the guard's
    /// calls, each with the transfer requests the fake had seen when it was made.
    fn guarded_run(&self) -> (Option<RunOutcome>, Vec<(ServiceCall, usize)>) {
        let calls: Arc<Mutex<Vec<(ServiceCall, usize)>>> = Arc::new(Mutex::new(Vec::new()));
        let rec = calls.clone();
        let remote = self.remote.clone();
        let out = catch_unwind(AssertUnwindSafe(|| {
            let guard = Arc::new(ServiceGuard::new(Box::new(move |c: ServiceCall| {
                let seen = transfers_seen(&remote);
                if let Ok(mut v) = rec.lock() {
                    v.push((c, seen));
                }
            })));
            if let Ok(mut s) = self.slot.lock() {
                *s = Arc::downgrade(&guard);
            }
            let r = self.engine.run(&self.vault, RunMode::Full);
            drop(guard);
            r.outcome
        }));
        let calls = calls.lock().map(|v| v.clone()).unwrap_or_default();
        (out.ok(), calls)
    }
}

/// Start before the first transfer, Updates, one Stop after the last transfer request.
fn check_started_and_stopped(what: &str, calls: &[(ServiceCall, usize)], total: usize) {
    assert!(!calls.is_empty(), "{what}: the guard sent its calls (got none)");
    let (first, seen) = calls[0];
    assert!(matches!(first, ServiceCall::Start { count } if count > 0), "{what}: the first call is Start with the run's count: {calls:?}");
    assert_eq!(seen, 0, "{what}: Start comes before the run's first transfer: {calls:?}");
    let starts = calls.iter().filter(|(c, _)| matches!(c, ServiceCall::Start { .. })).count();
    let stops = calls.iter().filter(|(c, _)| *c == ServiceCall::Stop).count();
    assert_eq!((starts, stops), (1, 1), "{what}: one Start and one Stop: {calls:?}");
    let (last, at) = calls[calls.len() - 1];
    assert_eq!(last, ServiceCall::Stop, "{what}: the last call is Stop: {calls:?}");
    assert_eq!(at, total, "{what}: Stop comes after the run's last transfer request: {calls:?}");
    assert!(
        calls[1..calls.len() - 1].iter().all(|(c, _)| matches!(c, ServiceCall::Update { .. })),
        "{what}: only Updates between Start and Stop: {calls:?}"
    );
}

#[test]
fn fr_syn_20_ac17_service_guard_starts_and_stops_with_the_run() {
    let w = world("done");
    // Done: 6 downloads.
    w.drive_notes(6);
    let (out, calls) = w.guarded_run();
    assert_eq!(out, Some(RunOutcome::Settled), "done: the run settles");
    let total = transfers_seen(&w.remote);
    assert_eq!(total, 6, "setup: the run made 6 transfers");
    check_started_and_stopped("done", &calls, total);
    if let Some((ServiceCall::Start { count }, _)) = calls.first() {
        assert_eq!(*count, 6, "done: Start's count is the run's planned transfers");
    }
    // A run with no transfers starts no service.
    w.remote.clear_log();
    let (out, calls) = w.guarded_run();
    assert_eq!(out, Some(RunOutcome::Settled), "no transfers: the run settles");
    assert_eq!(transfers_seen(&w.remote), 0, "setup: the run made no transfer");
    assert_eq!(calls, vec![], "a run with no transfers sends nothing to the service");
}

#[test]
fn fr_syn_20_ac17_service_guard_stops_on_every_outcome() {
    // Stopped: Drive goes offline at the first download.
    let w = world("stopped");
    w.drive_notes(6);
    w.remote.fail_op(RemoteOp::Download, 100, RemoteError::Offline);
    let (out, calls) = w.guarded_run();
    assert!(matches!(out, Some(RunOutcome::Stopped(_))), "stopped: the run stops ({out:?})");
    w.remote.heal();
    check_started_and_stopped("stopped", &calls, transfers_seen(&w.remote));
    drop(w);

    // An error: a hook crashes the run at the first download's local write.
    let w = world("crash");
    w.drive_notes(6);
    if let Ok(mut m) = w.hook.mode.lock() {
        *m = HookMode::Crash;
    }
    let (out, calls) = w.guarded_run();
    assert!(out.is_some() && out != Some(RunOutcome::Settled), "an error: the run ends without settling ({out:?})");
    check_started_and_stopped("an error", &calls, transfers_seen(&w.remote));
    drop(w);

    // A panic in a hook: the guard's Drop still stops the service.
    let w = world("panic");
    w.drive_notes(6);
    if let Ok(mut m) = w.hook.mode.lock() {
        *m = HookMode::Panic;
    }
    let (out, calls) = w.guarded_run();
    assert_eq!(out, None, "a panic in a hook: the run unwinds");
    check_started_and_stopped("a panic in a hook", &calls, transfers_seen(&w.remote));
}

// ------------------------------------------------------------------------------------------------ AC-18 (L1)

/// Every `EngineOptions { … }` literal in `text`, its body.
fn engine_options(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut rest = text;
    while let Some(at) = rest.find("EngineOptions {") {
        let body = &rest[at + "EngineOptions {".len()..];
        let mut depth = 1usize;
        let mut end = body.len();
        for (i, ch) in body.char_indices() {
            match ch {
                '{' => depth += 1,
                '}' => {
                    depth -= 1;
                    if depth == 0 {
                        end = i;
                        break;
                    }
                }
                _ => {}
            }
        }
        out.push(body[..end].to_string());
        rest = &body[end..];
    }
    out
}

#[test]
fn fr_syn_20_ac18_shell_runs_four_transfers() {
    let src = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("src");
    let mut files: Vec<PathBuf> = std::fs::read_dir(&src).map(|d| d.filter_map(|e| e.ok()).map(|e| e.path()).collect()).unwrap_or_default();
    files.sort();
    let mut found = 0usize;
    for f in files.iter().filter(|f| f.extension().and_then(|e| e.to_str()) == Some("rs")) {
        let text = std::fs::read_to_string(f).unwrap_or_default();
        for body in engine_options(&text) {
            found += 1;
            let value = body
                .lines()
                .map(|line| line.trim())
                .find_map(|line| line.strip_prefix("transfers:").map(|v| v.trim().trim_end_matches(',').trim().to_string()))
                .unwrap_or_default();
            let four = value == "4" || {
                let decl = format!("const {value}: usize = 4;");
                !value.is_empty() && value.chars().all(|c| c.is_ascii_uppercase() || c == '_' || c.is_ascii_digit()) && text.contains(&decl)
            };
            assert!(four, "{}: the shell builds the engine with transfers: 4 (§24.2), found transfers: {value:?}", f.display());
        }
    }
    assert!(found >= 1, "setup: the shell builds EngineOptions in src/ (mobilesync.rs)");
}
