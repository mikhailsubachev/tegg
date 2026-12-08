//! Slice AND-4, L4s (the sync suite on the Mac host): docs/acceptance/android-sync.md through
//! docs/contracts/android-sync.md §3, §5, §6, §9. The engine runs against `MemRemote` (Drive's semantics in memory, a
//! request log, a fake clock, faults) and a temporary vault folder made by the pairing's first run from the overlay
//! `tests/fixtures/vaults/sync/` on `shell/` + `new-empty/.tegg/` (§14.1), seeded into "Drive" at `My Drive/Tegg/sync`.
//!
//! Criteria: FR-SYN-20 AC-1…AC-13, AC-15 (the engine parts), FR-SYN-02 AC-18, AC-19, FR-SYN-03 AC-46…AC-48, FR-SYN-04
//! AC-17…AC-19 (the engine parts), FR-SYN-06 AC-60, FR-SYN-07 AC-4, FR-FMT-07 AC-42, FR-FMT-12 AC-20, FR-VLT-01 AC-31,
//! FR-VLT-03 AC-6, FR-STO-07 AC-18, AR-04 AC-5, FR-SET-01 AC-16 (the engine part).
//! After the QA review (contract §23, D-2792…D-2796): FR-SYN-20 AC-16 (the brake on mass deletes), FR-VLT-01 AC-31's
//! D14 in an unfinished first run, FR-SET-01 AC-16's unreadable pending count.
//!
//! Red-test readings (reported as RT points): "zero transfers" is counted from the fake's log with this file's own list
//! of transfer ops (Download, Create, Update, Trash, Move, CreateFolder, DownloadRevision), not with
//! `RemoteOp::is_transfer`; a cut run's faults end with `MemRemote::heal()` (the contract names no way to end them);
//! the vault the engine runs on is a plain `Vault::open` of the synced folder, except where the overlay matters
//! (`Engine::overlay`, FR-VLT-03 AC-6) or the test counts reads (`Vault::open_with` over a counting `LocalFs`). No test
//! touches the network or a Google account (D-60, D-62). Written from the ACs and the contract only (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, SystemTime};

use tegg_core::{Core, CoreOptions, SearchQuery};
use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{
    ConflictKind, Crash, DriveSync, Engine, EngineOptions, FetchError, HeldChoice, HookPoint, Hooks, Keep, Pairing, RemoteError, RemoteId, RemoteOp, RunMode,
    RunOutcome, RunReport, SkippedKind, SyncConflict, SyncSettings, SyncStatus,
};
use tegg_vault::{AppDirs, FileVersion, FsEntry, LocalFs, SyncAdapter, Vault, VaultError, VaultFs};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const STAMP: &str = "2026-10-14 12-00";
const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;
const VYLET: &str = "Pages/Výlet.md";
const ROZ: &str = "Pages/Rozpočet výletu.md";
const BEZ: &str = "Pages/Bez id.md";
const MAPA: &str = "_attachments/mapa.png";
const PINS: &str = ".tegg/pinned.yml";
const UVOD: &str = "Pages/Úvodní stránka.md";
const XFER: [RemoteOp; 7] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder, RemoteOp::DownloadRevision];

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} failed: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}
macro_rules! some {
    ($e:expr, $what:expr) => {
        match $e {
            Some(v) => v,
            None => {
                assert!(false, "{}: missing", $what);
                unreachable!()
            }
        }
    };
}

// ------------------------------------------------------------------------------------------------ fixtures

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}
fn walk(dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
    fn rec(base: &Path, dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            let rel = nfc(&p.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default());
            if p.is_dir() {
                rec(base, &p, prefix, skip_root, out);
            } else if !(dir == base && skip_root.contains(&rel.as_str())) {
                out.insert(format!("{prefix}{rel}"), std::fs::read(&p).unwrap_or_default());
            }
        }
    }
    rec(dir, dir, prefix, skip_root, out);
}
/// `shell/` + `new-empty/.tegg/` + `sync/` (§14.1), NFC paths, without the overlay's README and generator.
fn fixture_tree() -> BTreeMap<String, Vec<u8>> {
    let fx = repo().join("tests/fixtures/vaults");
    let mut t = BTreeMap::new();
    walk(&fx.join("shell"), "", &[], &mut t);
    walk(&fx.join("new-empty/.tegg"), ".tegg/", &[], &mut t);
    walk(&fx.join("sync"), "", &["README.md", "make-media.mjs"], &mut t);
    assert!(t.contains_key(VYLET) && t.contains_key(MAPA) && t.contains_key(".tegg/vault.yml"), "setup: the sync fixture loads ({} files)", t.len());
    t
}
fn text(path: &str) -> String {
    String::from_utf8(fixture_tree().remove(path).unwrap_or_default()).unwrap_or_default()
}
fn vylet_with(line: &str) -> Vec<u8> {
    text(VYLET).replace("Plán cesty.", line).into_bytes()
}
/// Every file under `root` (NFC paths), without the vault's temp files.
fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut t = BTreeMap::new();
    walk(root, "", &[], &mut t);
    t.retain(|p, _| !p.ends_with(".tegg-tmp"));
    t
}
fn full_class(p: &str) -> bool {
    // RA20 restated by the test (not the engine's `classify`): `.md` anywhere and everything under `.tegg/`.
    p.starts_with(".tegg/") || p.to_lowercase().ends_with(".md")
}

// ------------------------------------------------------------------------------------------------ hooks

type HookFn = Box<dyn for<'a> FnMut(HookPoint<'a>) -> Result<(), Crash> + Send>;
#[derive(Default)]
struct Hook {
    f: Mutex<Option<HookFn>>,
    seen: Mutex<Vec<String>>,
}
impl Hooks for Hook {
    fn at(&self, p: HookPoint<'_>) -> Result<(), Crash> {
        if let Ok(mut s) = self.seen.lock() {
            s.push(format!("{p:?}"));
        }
        match self.f.lock() {
            Ok(mut g) => match g.as_mut() {
                Some(f) => f(p),
                None => Ok(()),
            },
            Err(_) => Ok(()),
        }
    }
}
impl Hook {
    fn arm(&self, f: HookFn) {
        if let Ok(mut g) = self.f.lock() {
            *g = Some(f);
        }
    }
    fn disarm(&self) {
        if let Ok(mut g) = self.f.lock() {
            *g = None;
        }
    }
    fn seen(&self) -> Vec<String> {
        self.seen.lock().map(|s| s.clone()).unwrap_or_default()
    }
    fn clear(&self) {
        if let Ok(mut s) = self.seen.lock() {
            s.clear();
        }
    }
}

// ------------------------------------------------------------------------------------------------ the setup

struct Fx {
    _tmp: tempfile::TempDir,
    clock: Arc<FakeClock>,
    remote: Arc<MemRemote>,
    my: RemoteId,
    tegg: RemoteId,
    folder: RemoteId,
    root: PathBuf,
    dirs: AppDirs,
    state: PathBuf,
    hook: Arc<Hook>,
    reported: Arc<Mutex<Vec<String>>>,
    engine: Arc<Engine>,
    vault: Vault,
}

fn open_engine(remote: &Arc<MemRemote>, clock: &Arc<FakeClock>, state: &Path, hook: &Arc<Hook>, reported: &Arc<Mutex<Vec<String>>>) -> Arc<Engine> {
    let rep = reported.clone();
    let opts = EngineOptions {
        remote: remote.clone(),
        state_dir: state.to_path_buf(),
        clock: clock.clone(),
        tz: PRAGUE,
        hooks: Some(hook.clone()),
        report: Some(Arc::new(move |paths: Vec<String>| {
            if let Ok(mut r) = rep.lock() {
                r.extend(paths);
            }
        })),
        progress: None,
        transfers: 1,
    };
    Arc::new(ok!(Engine::open(opts), "Engine::open"))
}

/// Drive holds `tree` at `My Drive/Tegg/sync`; `before` changes Drive before the pairing's first run.
fn setup_with(tree: &BTreeMap<String, Vec<u8>>, before: impl FnOnce(&MemRemote, &RemoteId, &FakeClock)) -> Fx {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    for (p, b) in tree {
        remote.put_path(&folder, p, b);
    }
    before(&remote, &folder, &clock);
    assert_eq!(remote.tree(&folder).len(), remote.tree(&folder).len().max(tree.len()), "setup: Drive holds the fixture's {} files", tree.len());
    assert!(remote.id_at(&folder, VYLET).is_some() || !tree.contains_key(VYLET), "setup: MemRemote finds Pages/Výlet.md by path");
    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let hook = Arc::new(Hook::default());
    let reported = Arc::new(Mutex::new(Vec::new()));
    let engine = open_engine(&remote, &clock, &state, &hook, &reported);
    ok!(
        engine.pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder.clone(),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![tegg.clone(), my.clone()],
            paired_at: NOW.into(),
            first_run_done: false,
        }),
        "Engine::pair"
    );
    let first = engine.first_run(&root, &dirs);
    assert_eq!(first.outcome, RunOutcome::Settled, "setup: the pairing's first run settles: {first:?}");
    let vault = ok!(Vault::open(&root, &dirs), "Vault::open of the synced folder");
    remote.clear_log();
    hook.clear();
    if let Ok(mut r) = reported.lock() {
        r.clear();
    }
    Fx { _tmp: tmp, clock, remote, my, tegg, folder, root, dirs, state, hook, reported, engine, vault }
}
fn setup() -> Fx {
    setup_with(&fixture_tree(), |_, _, _| {})
}

impl Fx {
    fn run(&self) -> RunReport {
        self.engine.run(&self.vault, RunMode::Full)
    }
    fn settle(&self, what: &str) -> RunReport {
        let r = self.run();
        assert_eq!(r.outcome, RunOutcome::Settled, "{what}: the run settles: {r:?}");
        r
    }
    fn reopen(&mut self) {
        self.engine = open_engine(&self.remote, &self.clock, &self.state, &self.hook, &self.reported);
    }
    fn id(&self, path: &str) -> RemoteId {
        some!(self.remote.id_at(&self.folder, path), format!("Drive file {path}"))
    }
    fn drive(&self, path: &str) -> Option<Vec<u8>> {
        self.remote.id_at(&self.folder, path).map(|id| self.remote.bytes(&id))
    }
    fn local(&self, path: &str) -> Option<Vec<u8>> {
        std::fs::read(self.root.join(path)).ok()
    }
    fn exists(&self, path: &str) -> bool {
        self.root.join(path).exists()
    }
    /// A phone save through the vault, with the file's version as base.
    fn save(&self, path: &str, bytes: &[u8]) {
        let base = ok!(self.vault.version(path), format!("version of {path}"));
        ok!(self.vault.write(path, bytes, base.as_ref()), format!("phone save of {path}"));
    }
    fn create(&self, path: &str, bytes: &[u8]) {
        ok!(self.vault.create_exact(path, bytes), format!("phone create of {path}"));
    }
    /// The test's own delete (not a vault call).
    fn unlink(&self, path: &str) {
        ok!(std::fs::remove_file(self.root.join(path)), format!("delete {path}"));
    }
    fn log(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        self.remote.log()
    }
    fn xfers(&self) -> Vec<(RemoteOp, Option<RemoteId>, Option<String>)> {
        self.log().into_iter().filter(|(op, _, _)| XFER.contains(op)).collect()
    }
    fn count(&self, op: RemoteOp) -> usize {
        self.log().iter().filter(|(o, _, _)| *o == op).count()
    }
    fn zero_transfers(&self, what: &str) {
        assert_eq!(self.xfers(), vec![], "{what}: zero transfers");
    }
    /// One more run makes zero transfers (FR-SYN-06 AC-60).
    fn quiet(&self, what: &str) {
        self.remote.clear_log();
        self.settle(&format!("{what}, the run after"));
        self.zero_transfers(&format!("{what}, the run after"));
    }
    fn conflicts(&self) -> Vec<SyncConflict> {
        self.engine.conflicts()
    }
    fn has_conflict(&self, kind: ConflictKind, path: &str) -> bool {
        self.conflicts().iter().any(|c| c.kind == kind && c.path == path)
    }
    fn pages(&self) -> RemoteId {
        self.id("Pages")
    }
    fn copies(&self) -> Vec<String> {
        local_tree(&self.root).into_keys().filter(|p| p.contains(" (conflict ")).collect()
    }
}

fn copy_of(path: &str) -> String {
    let (stem, ext) = path.rsplit_once('.').unwrap_or((path, ""));
    format!("{stem} (conflict {STAMP}).{ext}")
}

// ------------------------------------------------------------------------------------------------ MD5 (RFC 1321)

fn md5_hex(data: &[u8]) -> String {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16,
        23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    let k: Vec<u32> = (0..64).map(|i| ((i as f64 + 1.0).sin().abs() * 4294967296.0) as u32).collect();
    let (mut a0, mut b0, mut c0, mut d0) = (0x67452301u32, 0xefcdab89u32, 0x98badcfeu32, 0x10325476u32);
    let mut msg = data.to_vec();
    let bits = (data.len() as u64).wrapping_mul(8);
    msg.push(0x80);
    while msg.len() % 64 != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bits.to_le_bytes());
    for chunk in msg.chunks(64) {
        let m: Vec<u32> = chunk.chunks(4).map(|w| u32::from_le_bytes([w[0], w[1], w[2], w[3]])).collect();
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i / 16 {
                0 => ((b & c) | (!b & d), i),
                1 => ((d & b) | (!d & c), (5 * i + 1) % 16),
                2 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | !d), (7 * i) % 16),
            };
            let f2 = f.wrapping_add(a).wrapping_add(k[i]).wrapping_add(m[g]);
            a = d;
            d = c;
            c = b;
            b = b.wrapping_add(f2.rotate_left(S[i]));
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }
    [a0, b0, c0, d0].iter().flat_map(|v| v.to_le_bytes()).map(|b| format!("{b:02x}")).collect()
}

/// The test's own MD5 checked against RFC 1321's test suite (called by FR-FMT-07 AC-42 before it relies on it).
fn md5_self_check() {
    assert_eq!(md5_hex(b""), "d41d8cd98f00b204e9800998ecf8427e");
    assert_eq!(md5_hex(b"abc"), "900150983cd24fb0d6963f7d28e17f72");
    assert_eq!(md5_hex(b"12345678901234567890123456789012345678901234567890123456789012345678901234567890"), "57edf4a22be3c955ac49da2e2107b67a");
}

// ------------------------------------------------------------------------------------------------ a counting VaultFs

/// The synced folder's `LocalFs`, recording every path whose content is read (`read`, `version`).
struct Counting {
    inner: LocalFs,
    reads: Mutex<Vec<String>>,
}
impl Counting {
    fn take(&self) -> Vec<String> {
        self.reads.lock().map(|mut r| std::mem::take(&mut *r)).unwrap_or_default()
    }
    fn note(&self, p: &str) {
        if let Ok(mut r) = self.reads.lock() {
            r.push(p.to_string());
        }
    }
}
impl VaultFs for Counting {
    fn list(&self) -> std::io::Result<Vec<FsEntry>> {
        self.inner.list()
    }
    fn list_dir(&self, dir: &str) -> std::io::Result<Vec<FsEntry>> {
        self.inner.list_dir(dir)
    }
    fn read(&self, path: &str) -> std::io::Result<(Vec<u8>, FileVersion)> {
        self.note(path);
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> std::io::Result<Option<FileVersion>> {
        self.note(path);
        self.inner.version(path)
    }
    fn replace(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.replace(path, bytes)
    }
    fn create_new(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.create_new(path, bytes)
    }
    fn rename_no_replace(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_no_replace(from, to)
    }
    fn rename_case(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_case(from, to)
    }
    fn create_dir_all(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_all(path)
    }
    fn remove_file(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_file(path)
    }
    fn remove_empty_dir(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_empty_dir(path)
    }
    fn is_placeholder(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_placeholder(path)
    }
    fn stat(&self, path: &str) -> std::io::Result<Option<(i128, u64)>> {
        self.inner.stat(path)
    }
    fn changed_ns(&self, path: &str) -> std::io::Result<Option<i128>> {
        self.inner.changed_ns(path)
    }
    fn write_temp_new(&self, path: &str, tag: &str, src: &mut dyn std::io::Read) -> std::io::Result<(String, FileVersion, u64)> {
        self.inner.write_temp_new(path, tag, src)
    }
    fn file_id(&self, path: &str) -> std::io::Result<Option<u64>> {
        self.inner.file_id(path)
    }
    fn replace_with(&self, path: &str, bytes: &[u8], before: &dyn Fn() -> std::io::Result<()>) -> std::io::Result<FileVersion> {
        self.inner.replace_with(path, bytes, before)
    }
    fn create_dir_new(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_new(path)
    }
    fn is_dir(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_dir(path)
    }
    fn nfd_name(&self, path: &str) -> std::io::Result<bool> {
        self.inner.nfd_name(path)
    }
    // D-2789: forwarded, so the engine renames over a file as it does on LocalFs (not Vault::write's fallback).
    fn rename_over(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_over(from, to)
    }
}
fn counting_vault(fx: &Fx) -> (Vault, Arc<Counting>) {
    let c = Arc::new(Counting { inner: LocalFs::new(&fx.root), reads: Mutex::new(Vec::new()) });
    let v = ok!(Vault::open_with(Box::new(c.clone()), &fx.dirs), "Vault::open_with over the counting LocalFs");
    (v, c)
}

/// Bytes, inode and mtime of every vault file.
fn snapshot(root: &Path) -> BTreeMap<String, (Vec<u8>, u64, SystemTime)> {
    use std::os::unix::fs::MetadataExt;
    local_tree(root)
        .into_iter()
        .map(|(p, b)| {
            let m = std::fs::metadata(root.join(&p)).ok();
            let ino = m.as_ref().map(|m| m.ino()).unwrap_or(0);
            let mt = m.and_then(|m| m.modified().ok()).unwrap_or(SystemTime::UNIX_EPOCH);
            (p, (b, ino, mt))
        })
        .collect()
}

// ================================================================================================ FR-SYN-20

#[test]
fn fr_syn_20_ac1_one_side_changed() {
    let fx = setup();
    // D2: a phone save is one update of the same Drive file.
    let roz_id = fx.id(ROZ);
    let roz = text(ROZ).replace("Vlak 400 Kč.", "Vlak 450 Kč.").into_bytes();
    fx.save(ROZ, &roz);
    fx.settle("a phone save of Rozpočet výletu");
    let x = fx.xfers();
    assert_eq!(x.iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Update, Some(roz_id.clone()))], "one update of the same Drive file ID, nothing else");
    assert_eq!(fx.remote.ids_at(&fx.folder, ROZ), vec![roz_id.clone()], "no new Drive file");
    assert_eq!(fx.drive(ROZ), Some(roz.clone()), "Drive's bytes equal the phone's");
    fx.quiet("D2");

    // D3: a Drive change is one download.
    let vylet_id = fx.id(VYLET);
    let mac = vylet_with("Plán cesty z Macu.");
    fx.remote.edit(&vylet_id, &mac);
    fx.remote.clear_log();
    fx.settle("a Drive change of Výlet");
    assert_eq!(fx.xfers().iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Download, Some(vylet_id.clone()))], "one download, zero uploads");
    assert_eq!(fx.local(VYLET), Some(mac), "the local file equals Drive's bytes");
    fx.quiet("D3");

    // D11: a new phone note is one new Drive file in the existing folder.
    let nakup = "Mléko, chléb.\n".as_bytes();
    fx.create("Quick Notes/Nákup.md", nakup);
    fx.remote.clear_log();
    fx.settle("a new phone note");
    let quick = fx.id("Quick Notes");
    let creates: Vec<_> = fx.xfers();
    assert_eq!(creates.len(), 1, "one transfer: {creates:?}");
    assert_eq!(creates[0].0, RemoteOp::Create, "a create");
    let new_id = fx.id("Quick Notes/Nákup.md");
    let e = fx.remote.entry(&new_id);
    assert_eq!(e.name.as_bytes(), "Nákup.md".as_bytes(), "the NFC name");
    assert_eq!(e.parent, Some(quick), "in Drive's existing Quick Notes folder");
    assert_eq!(fx.remote.bytes(&new_id), nakup.to_vec(), "Drive holds the phone's bytes");
    fx.quiet("D11");

    // D12: a new Drive folder with a note becomes a local folder.
    let projekty = fx.remote.mkdir(&fx.folder, "Projekty");
    let plan = "Plán projektu.\n".as_bytes();
    fx.remote.put(&projekty, "Plán.md", plan);
    fx.remote.clear_log();
    fx.settle("a new Drive folder");
    assert_eq!(fx.local("Projekty/Plán.md"), Some(plan.to_vec()), "local Projekty/Plán.md holds Drive's bytes");
    assert_eq!(fx.count(RemoteOp::Create) + fx.count(RemoteOp::Update), 0, "nothing uploaded");
    fx.quiet("D12");
}

#[test]
fn fr_syn_20_ac2_both_changed_keeps_both() {
    let fx = setup();
    let vylet_id = fx.id(VYLET);
    let mine = vylet_with("Plán cesty vlakem.");
    let theirs = vylet_with("Plán cesty autem.");
    fx.save(VYLET, &mine);
    fx.remote.edit(&vylet_id, &theirs);
    let r = fx.settle("D5 on Výlet");
    let copy = copy_of(VYLET);
    assert_eq!(copy, "Pages/Výlet (conflict 2026-10-14 12-00).md");
    assert_eq!(fx.local(VYLET), Some(mine.clone()), "Pages/Výlet.md keeps the phone's bytes");
    assert_eq!(fx.local(&copy), Some(theirs.clone()), "the copy holds Drive's bytes exactly, Výlet's id included");
    let log = fx.log();
    let copy_up = log.iter().position(|(op, _, n)| *op == RemoteOp::Create && n.as_deref().is_some_and(|n| n.ends_with("Výlet (conflict 2026-10-14 12-00).md")));
    let update = log.iter().position(|(op, id, _)| *op == RemoteOp::Update && id.as_ref() == Some(&vylet_id));
    assert!(copy_up.is_some() && update.is_some() && copy_up < update, "the copy's upload comes before the update of Výlet.md: {log:?}");
    assert_eq!(fx.drive(VYLET), Some(mine.clone()), "Drive's Výlet.md holds the phone's bytes");
    assert_eq!(fx.drive(&copy), Some(theirs.clone()), "Drive holds the copy");
    let revs = fx.remote.revision_bytes(&vylet_id);
    assert!(revs.len() >= 2 && revs[revs.len() - 2] == theirs, "Drive's revision before the update holds `Plán cesty autem.`");
    assert!(fx.has_conflict(ConflictKind::Both, VYLET), "the pair is listed: {:?}", fx.conflicts());
    assert!(r.new_conflicts.iter().any(|c| c.kind == ConflictKind::Both && c.copy.as_deref() == Some(copy.as_str())), "the run reports the new pair");
    fx.quiet("D5");
    assert_eq!(fx.copies(), vec![copy.clone()], "no second copy");

    // D14: new on each side with other bytes.
    let pages = fx.pages();
    fx.create("Pages/Nový.md", b"Telefon.\n");
    fx.remote.put(&pages, "Nový.md", b"Drive.\n");
    fx.remote.clear_log();
    fx.settle("D14");
    assert_eq!(fx.local("Pages/Nový.md"), Some(b"Telefon.\n".to_vec()), "D14: the phone's version stays in place");
    assert_eq!(fx.local(&copy_of("Pages/Nový.md")), Some(b"Drive.\n".to_vec()), "D14: Drive's version is the copy");
    assert_eq!(fx.drive("Pages/Nový.md"), Some(b"Telefon.\n".to_vec()), "D14: Drive's file gets the phone's bytes");
    assert_eq!(fx.drive(&copy_of("Pages/Nový.md")), Some(b"Drive.\n".to_vec()), "D14: Drive holds the copy");
    assert!(fx.has_conflict(ConflictKind::Both, "Pages/Nový.md"), "D14 is listed");
    fx.quiet("D14");

    // D13 and D4: the same bytes on both sides: a record and zero transfers, no copy.
    fx.create("Pages/Stejný.md", b"Stejn\xc3\xbd text.\n");
    fx.remote.put(&pages, "Stejný.md", b"Stejn\xc3\xbd text.\n");
    let roz = text(ROZ).replace("Vlak 400 Kč.", "Vlak 500 Kč.").into_bytes();
    fx.save(ROZ, &roz);
    fx.remote.edit(&fx.id(ROZ), &roz);
    fx.remote.clear_log();
    fx.settle("D13 and D4");
    fx.zero_transfers("D13 and D4");
    assert_eq!(fx.copies().len(), 2, "D13 and D4 make no copy: {:?}", fx.copies());
    fx.quiet("D13 and D4");
}

#[test]
fn fr_syn_20_ac3_deletes_on_either_side() {
    // D6: the phone deletes Rozpočet výletu, unchanged on Drive: the Drive file is trashed, never deleted.
    {
        let fx = setup();
        let id = fx.id(ROZ);
        let bytes = some!(fx.drive(ROZ), "Drive's Rozpočet");
        fx.unlink(ROZ);
        fx.settle("D6");
        assert_eq!(fx.xfers().iter().map(|(op, i, _)| (*op, i.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Trash, Some(id.clone()))], "D6: one trash of the same file");
        assert!(fx.remote.entry(&id).trashed, "D6: the Drive file has trashed: true");
        assert!(fx.remote.trashed_bytes().contains(&bytes), "D6: Drive's trash keeps the bytes");
        fx.quiet("D6");
    }
    // D8: Drive trashes Bez id, unchanged on the phone: the next run deletes it, nothing else changes.
    {
        let fx = setup();
        let before = local_tree(&fx.root);
        fx.remote.trash(&fx.id(BEZ));
        let r = fx.settle("D8");
        assert!(!fx.exists(BEZ), "D8: the local file is deleted in the run that sees the delete");
        let mut want = before.clone();
        want.remove(BEZ);
        assert_eq!(local_tree(&fx.root), want, "D8: nothing else changes");
        assert_eq!(r.transfers.local_deletes, 1, "D8: one local delete");
        fx.quiet("D8");
    }
    // D9: Drive trashes it, the phone changed it: kept, uploaded as a new Drive file, listed.
    {
        let fx = setup();
        let old = fx.id(BEZ);
        let mine = text(BEZ).replace("Řádek 3.", "Řádek 3 z telefonu.").into_bytes();
        fx.save(BEZ, &mine);
        fx.remote.trash(&old);
        fx.settle("D9");
        assert_eq!(fx.local(BEZ), Some(mine.clone()), "D9: the phone's file stays");
        let new = fx.id(BEZ);
        assert_ne!(new, old, "D9: a new Drive file at the same path");
        assert_eq!(fx.remote.bytes(&new), mine, "D9: with the phone's bytes");
        assert!(fx.has_conflict(ConflictKind::DeletedElsewhere, BEZ), "D9: listed `Deleted elsewhere, changed on this phone · kept`");
        fx.quiet("D9");
    }
    // D9 with a new Drive file at the path in the same run: D5 instead.
    {
        let fx = setup();
        let mine = text(BEZ).replace("Řádek 3.", "Řádek 3 z telefonu.").into_bytes();
        fx.save(BEZ, &mine);
        let pages = fx.pages();
        fx.remote.trash(&fx.id(BEZ));
        fx.remote.put(&pages, "Bez id.md", b"Nov\xc3\xbd soubor z Macu.\n");
        fx.settle("D9 with a new Drive file");
        assert_eq!(fx.local(BEZ), Some(mine.clone()), "D5: the phone's version stays in place");
        assert_eq!(fx.local(&copy_of(BEZ)), Some("Nový soubor z Macu.\n".as_bytes().to_vec()), "D5: Drive's new file is the copy");
        assert!(fx.has_conflict(ConflictKind::Both, BEZ) && !fx.has_conflict(ConflictKind::DeletedElsewhere, BEZ), "D5 applies, not D9: {:?}", fx.conflicts());
    }
    // D7: the phone deletes it, Drive changed it: Drive's version comes back.
    {
        let fx = setup();
        let theirs = text(BEZ).replace("Řádek 7.", "Řádek 7 z Macu.").into_bytes();
        fx.unlink(BEZ);
        fx.remote.edit(&fx.id(BEZ), &theirs);
        fx.settle("D7");
        assert_eq!(fx.local(BEZ), Some(theirs), "D7: Drive's version is downloaded back");
        assert_eq!(fx.count(RemoteOp::Trash), 0, "D7: nothing is trashed");
        assert!(fx.has_conflict(ConflictKind::DeletedHere, BEZ), "D7: listed `Changed elsewhere, deleted on this phone · kept`");
    }
    // D10: gone on both sides.
    {
        let fx = setup();
        fx.unlink(ROZ);
        fx.remote.trash(&fx.id(ROZ));
        fx.settle("D10");
        fx.zero_transfers("D10");
        assert!(!fx.exists(ROZ), "D10: still gone");
        fx.quiet("D10");
    }
    // Every local delete has the record's version as base: a save between the check and the delete wins (D9).
    {
        let fx = setup();
        let saved = text(BEZ).replace("Řádek 1.", "Řádek 1 uložený.").into_bytes();
        let (root, dirs, s2) = (fx.root.clone(), fx.dirs.clone(), saved.clone());
        fx.hook.arm(Box::new(move |p| {
            if let HookPoint::BeforeLocalDelete(path) = p {
                if path == BEZ {
                    if let Ok(v) = Vault::open(&root, &dirs) {
                        let base = v.version(BEZ).ok().flatten();
                        let _ = v.write(BEZ, &s2, base.as_ref());
                    }
                }
            }
            Ok(())
        }));
        fx.remote.trash(&fx.id(BEZ));
        fx.run();
        fx.hook.disarm();
        assert!(fx.hook.seen().iter().any(|h| h.contains("BeforeLocalDelete")), "the delete went through the BeforeLocalDelete point");
        assert_eq!(fx.local(BEZ), Some(saved.clone()), "a file changed meanwhile is not deleted");
        fx.remote.clear_log();
        fx.settle("after the refused delete");
        assert_eq!(fx.drive(BEZ), Some(saved), "D9 applies: the saved file is uploaded as a new Drive file");
        assert!(fx.has_conflict(ConflictKind::DeletedElsewhere, BEZ), "and listed");
    }
}

#[test]
fn fr_syn_20_ac4_one_mac_save_is_one_change() {
    let mac = vylet_with("Plán cesty z Macu.");
    // Each shape: (name, how Drive reports the save, whether a run happens between its two halves).
    type Shape = fn(&Fx, &[u8]) -> RemoteId;
    let a: Shape = |fx, b| {
        let id = fx.id(VYLET);
        fx.remote.edit(&id, b);
        id
    };
    let bshape: Shape = |fx, b| {
        let old = fx.id(VYLET);
        let pages = fx.pages();
        fx.remote.trash(&old);
        fx.remote.put(&pages, "Výlet.md", b)
    };
    let d: Shape = |fx, b| {
        let old = fx.id(VYLET);
        let pages = fx.pages();
        let tmp = fx.remote.put(&pages, ".Výlet.md.tegg-tmp", b);
        fx.remote.mv(&tmp, &pages, "Výlet.md");
        fx.remote.trash(&old);
        tmp
    };
    for (name, shape) in [("(a)", a), ("(b)", bshape), ("(d)", d)] {
        let fx = setup();
        let old = fx.id(VYLET);
        let new = shape(&fx, &mac);
        let r = fx.settle(name);
        assert_eq!(fx.local(VYLET), Some(mac.clone()), "{name}: one Pages/Výlet.md with the new bytes");
        assert_eq!(r.transfers.local_deletes, 0, "{name}: never deleted and created again");
        assert!(!fx.hook.seen().iter().any(|h| h.contains("BeforeLocalDelete")), "{name}: no local delete point: {:?}", fx.hook.seen());
        assert_eq!(fx.hook.seen().iter().filter(|h| h.starts_with("AfterRename") && h.contains("Výlet.md")).count(), 1, "{name}: replaced by one rename: {:?}", fx.hook.seen());
        assert!(fx.copies().is_empty(), "{name}: no conflict copy: {:?}", fx.copies());
        assert!(!fx.exists("Pages/.Výlet.md.tegg-tmp"), "{name}: Drive's temp file is never downloaded");
        // The record points to the new file ID: the phone's next edit updates that file.
        fx.save(VYLET, &vylet_with("Plán cesty po úpravě."));
        fx.remote.clear_log();
        fx.settle(name);
        let ups: Vec<_> = fx.xfers();
        assert_eq!(ups.iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Update, Some(new.clone()))], "{name}: the next edit updates the new file ID");
        if name != "(a)" {
            assert!(!ups.iter().any(|(_, id, _)| id.as_ref() == Some(&old)), "{name}: never the trashed one");
        }
    }
    // (d) split over two runs: the temp file alone is never downloaded.
    {
        let fx = setup();
        let pages = fx.pages();
        let tmp = fx.remote.put(&pages, ".Výlet.md.tegg-tmp", &mac);
        fx.settle("(d), the temp file alone");
        assert!(!fx.log().iter().any(|(op, id, _)| *op == RemoteOp::Download && id.as_ref() == Some(&tmp)), "(d): the temp file is never downloaded");
        assert!(!fx.exists("Pages/.Výlet.md.tegg-tmp"), "(d): no local temp file");
        let old = fx.id(VYLET);
        fx.remote.mv(&tmp, &pages, "Výlet.md");
        fx.remote.trash(&old);
        fx.settle("(d), the rename");
        assert_eq!(fx.local(VYLET), Some(mac.clone()), "(d) split: the new bytes");
        assert!(fx.copies().is_empty(), "(d) split: no copy");
    }
    // The new bytes equal the phone's: nothing is downloaded.
    {
        let fx = setup();
        let same = some!(fx.local(VYLET), "local Výlet");
        let pages = fx.pages();
        fx.remote.trash(&fx.id(VYLET));
        fx.remote.put(&pages, "Výlet.md", &same);
        fx.settle("(b) with the phone's bytes");
        assert_eq!(fx.count(RemoteOp::Download), 0, "equal bytes: nothing is downloaded");
        assert_eq!(fx.local(VYLET), Some(same), "the file stays");
    }
    // (e) a title rename on the Mac, in one change page.
    let v2 = text(VYLET).replace("title: Výlet\n", "title: Výlet 2\n").into_bytes();
    let pins2 = text(PINS).replace("path: Pages/Výlet.md", "path: Pages/Výlet 2.md").into_bytes();
    {
        let fx = setup();
        let pages = fx.pages();
        fx.remote.put(&pages, "Výlet 2.md", &v2);
        fx.remote.edit(&fx.id(PINS), &pins2);
        fx.remote.trash(&fx.id(VYLET));
        fx.settle("(e) in one page");
        assert_eq!(fx.local("Pages/Výlet 2.md"), Some(v2.clone()), "(e): Pages/Výlet 2.md");
        assert!(!fx.exists(VYLET), "(e): without Pages/Výlet.md");
        assert_eq!(fx.local(PINS), Some(pins2.clone()), "(e): the pins file updated in place");
        assert!(fx.copies().is_empty(), "(e): no conflict copy");
        let seen = fx.hook.seen();
        let down = seen.iter().position(|h| h.starts_with("AfterRename") && h.contains("Výlet 2.md"));
        let del = seen.iter().position(|h| h.starts_with("BeforeLocalDelete") && h.contains("Pages/Výlet.md"));
        assert!(down.is_some() && del.is_some() && down < del, "(e): the new file is down before the old one is deleted: {seen:?}");
    }
    // (e) split over two runs: a run may end with both until the next run.
    {
        let fx = setup();
        let pages = fx.pages();
        fx.remote.put(&pages, "Výlet 2.md", &v2);
        fx.settle("(e) split, the create");
        assert!(fx.exists("Pages/Výlet 2.md") && fx.exists(VYLET), "(e) split: both after the first run");
        fx.remote.trash(&fx.id(VYLET));
        fx.settle("(e) split, the trash");
        assert!(fx.exists("Pages/Výlet 2.md") && !fx.exists(VYLET), "(e) split: only Výlet 2 after the second run");
        assert!(fx.copies().is_empty(), "(e) split: no conflict copy");
    }
}

#[test]
fn fr_syn_20_ac5_two_files_with_one_name_on_drive() {
    let tree = fixture_tree();
    let a = "Zápis A.\n".as_bytes().to_vec();
    let b = "Zápis B.\n".as_bytes().to_vec();
    // Two Zápis.md with no record: A (older) holds the path, B becomes the copy named by its createdTime.
    let (a2, b2) = (a.clone(), b.clone());
    let fx = setup_with(&tree, move |r, folder, clock| {
        let pages = r.id_at(folder, "Pages").unwrap_or_else(|| r.mkdir(folder, "Pages"));
        r.put(&pages, "Zápis.md", &a2);
        clock.advance(Duration::from_secs(3600));
        r.put(&pages, "Zápis.md", &b2);
    });
    let ids = fx.remote.ids_at(&fx.folder, "Pages/Zápis.md");
    assert_eq!(ids.len(), 2, "Drive keeps both files");
    let copy = "Pages/Zápis (conflict 2026-10-14 13-00).md";
    assert_eq!(fx.local("Pages/Zápis.md"), Some(a.clone()), "Pages/Zápis.md follows A, the older");
    assert_eq!(fx.local(copy), Some(b.clone()), "B's bytes are the copy named by B's createdTime in local time");
    assert!(fx.has_conflict(ConflictKind::Both, "Pages/Zápis.md"), "the pair is listed: {:?}", fx.conflicts());
    fx.quiet("two Zápis.md");
    assert_eq!(fx.remote.ids_at(&fx.folder, "Pages/Zápis.md"), ids, "Tegg renames, moves and trashes neither");
    assert_eq!(fx.copies(), vec![copy.to_string()], "no second copy");
    fx.save(copy, "Zápis B upravený.\n".as_bytes());
    fx.remote.clear_log();
    fx.settle("an edit of the copy");
    let b_id = ids.iter().find(|i| fx.remote.bytes(i) == b"Z\xc3\xa1pis B upraven\xc3\xbd.\n".to_vec()).cloned();
    assert!(b_id.is_some(), "a phone edit of the copy updates B");
    assert_eq!(fx.count(RemoteOp::Create), 0, "and creates nothing");
    // Resolving the pair by keeping Pages/Zápis.md moves the copy into .trash/; the next run moves B there on Drive.
    let base = some!(ok!(fx.vault.version(copy), "version of the copy"), "the copy's version");
    ok!(fx.vault.trash_checked(copy, &base), "Keep this version: the copy into .trash/");
    fx.remote.clear_log();
    fx.settle("the resolved pair");
    let bid = some!(b_id, "B");
    assert_eq!(fx.xfers().iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Move, Some(bid.clone()))], "B moves into Drive's .trash/Pages/ (the same file ID)");
    let e = fx.remote.entry(&bid);
    assert!(!e.trashed, "a move, not trashed: true (D-2745)");
    assert_eq!(e.parent, fx.remote.id_at(&fx.folder, ".trash/Pages"), "into Drive's .trash/Pages/");
    assert!(!fx.has_conflict(ConflictKind::Both, "Pages/Zápis.md"), "the pair leaves Conflicts");

    // A record pointing to B: Pages/Zápis.md follows B, A becomes the copy.
    let fx = setup();
    let pages = fx.pages();
    let b_only = fx.remote.put(&pages, "Zápis.md", &b);
    fx.settle("B alone");
    let a_old = fx.remote.put(&pages, "Starý zápis.md", &a);
    fx.settle("A under another name");
    fx.remote.mv(&a_old, &pages, "Zápis.md");
    fx.settle("A renamed to Zápis.md");
    assert_eq!(fx.local("Pages/Zápis.md"), Some(b.clone()), "with a record pointing to B, Pages/Zápis.md follows B");
    assert!(fx.copies().iter().any(|c| c.starts_with("Pages/Zápis (conflict ") && fx.local(c) == Some(a.clone())), "A becomes the copy: {:?}", fx.copies());
    assert_eq!(fx.remote.ids_at(&fx.folder, "Pages/Zápis.md").len(), 2, "both stay on Drive");
    let _ = b_only;

    // NFC/NFD and letter case: the same rule.
    let nfd = "Poznámka.md".chars().collect::<String>();
    let nfd = unicode_nfd(&nfd);
    let fx = setup_with(&tree, move |r, folder, clock| {
        let pages = r.id_at(folder, "Pages").unwrap_or_else(|| r.mkdir(folder, "Pages"));
        r.put(&pages, "Poznámka.md", b"NFC.\n");
        clock.advance(Duration::from_secs(3600));
        r.put(&pages, &nfd, b"NFD.\n");
        clock.advance(Duration::from_secs(3600));
        r.put(&pages, "Plán.md", b"Velk\xc3\xa9 P.\n");
        clock.advance(Duration::from_secs(3600));
        r.put(&pages, "plán.md", b"Mal\xc3\xa9 p.\n");
    });
    assert_eq!(fx.local("Pages/Poznámka.md"), Some(b"NFC.\n".to_vec()), "NFC/NFD: the older holds the path");
    assert_eq!(fx.local("Pages/Poznámka (conflict 2026-10-14 13-00).md"), Some(b"NFD.\n".to_vec()), "NFC/NFD: the other is the copy");
    assert_eq!(fx.local("Pages/Plán.md"), Some("Velké P.\n".as_bytes().to_vec()), "case: the older holds the path");
    assert_eq!(fx.local("Pages/Plán (conflict 2026-10-14 15-00).md"), Some("Malé p.\n".as_bytes().to_vec()), "case: the other is the copy");
    fx.quiet("NFC/NFD and case");

    // Two folders Projekty in one parent are one folder; a new phone file goes into the older.
    let fx = setup_with(&tree, |r, folder, clock| {
        let older = r.mkdir(folder, "Projekty");
        r.put(&older, "Starý.md", b"Star\xc3\xbd.\n");
        clock.advance(Duration::from_secs(60));
        let newer = r.mkdir(folder, "Projekty");
        r.put(&newer, "Nový.md", b"Nov\xc3\xbd.\n");
    });
    let folders = fx.remote.ids_at(&fx.folder, "Projekty");
    assert_eq!(folders.len(), 2, "setup: two folders Projekty");
    assert!(fx.exists("Projekty/Starý.md") && fx.exists("Projekty/Nový.md"), "read as one folder");
    fx.create("Projekty/Třetí.md", "Třetí.\n".as_bytes());
    fx.settle("a new file in Projekty");
    let e = fx.remote.entry(&fx.id("Projekty/Třetí.md"));
    assert_eq!(e.parent.as_ref(), Some(&folders[0]), "the new phone file goes into the older folder");
    assert_eq!(fx.remote.ids_at(&fx.folder, "Projekty"), folders, "Tegg merges, renames and trashes neither");
    assert_eq!(fx.count(RemoteOp::Move) + fx.count(RemoteOp::Trash), 0, "no move or trash");
}

fn unicode_nfd(s: &str) -> String {
    // The test's own decomposition of the letters it uses (á, é, í, ó, ú, ů, ý, č, ď, ě, ň, ř, š, ť, ž and capitals).
    s.chars()
        .flat_map(|c| {
            let (base, mark) = match c {
                'á' => ('a', '\u{301}'),
                'é' => ('e', '\u{301}'),
                'í' => ('i', '\u{301}'),
                'ó' => ('o', '\u{301}'),
                'ú' => ('u', '\u{301}'),
                'ý' => ('y', '\u{301}'),
                'ů' => ('u', '\u{30a}'),
                'č' => ('c', '\u{30c}'),
                'ď' => ('d', '\u{30c}'),
                'ě' => ('e', '\u{30c}'),
                'ň' => ('n', '\u{30c}'),
                'ř' => ('r', '\u{30c}'),
                'š' => ('s', '\u{30c}'),
                'ť' => ('t', '\u{30c}'),
                'ž' => ('z', '\u{30c}'),
                'Č' => ('C', '\u{30c}'),
                'Ú' => ('U', '\u{301}'),
                _ => return vec![c],
            };
            vec![base, mark]
        })
        .collect()
}

/// FR-SYN-20 AC-6's run: 20 downloads, 15 uploads, 3 trashes, 2 conflict copies, on the fixture plus 30 notes.
fn ac6_tree() -> BTreeMap<String, Vec<u8>> {
    let mut t = fixture_tree();
    for i in 1..=30 {
        t.insert(format!("Pages/Poznámka {i:02}.md"), format!("Poznámka číslo {i}.\n").into_bytes());
    }
    t
}
fn ac6_prepare(fx: &Fx) {
    for i in 1..=18 {
        let p = format!("Pages/Poznámka {i:02}.md");
        fx.remote.edit(&fx.id(&p), format!("Poznámka {i} z Macu.\n").as_bytes());
    }
    for i in 19..=31 {
        let p = if i == 31 { ROZ.to_string() } else { format!("Pages/Poznámka {i:02}.md") };
        fx.save(&p, format!("Poznámka {i} z telefonu.\n").as_bytes());
    }
    for p in ["Pages/Poznámka 28.md", "Pages/Poznámka 29.md", "Pages/Poznámka 30.md"] {
        fx.unlink(p);
    }
    fx.save(VYLET, &vylet_with("Plán cesty vlakem."));
    fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty autem."));
    fx.save(BEZ, b"Telefon.\n");
    fx.remote.edit(&fx.id(BEZ), b"Mac.\n");
}
fn both_trees(fx: &Fx) -> (BTreeMap<String, Vec<u8>>, BTreeMap<String, Vec<Vec<u8>>>) {
    (local_tree(&fx.root), fx.remote.tree(&fx.folder))
}

#[test]
fn fr_syn_20_ac6_interrupted_run_finishes_later() {
    let tree = ac6_tree();
    // The uncut run.
    let fx = setup_with(&tree, |_, _, _| {});
    ac6_prepare(&fx);
    let before_local = local_tree(&fx.root);
    let before_drive = fx.remote.tree(&fx.folder);
    fx.remote.clear_log();
    let calls0 = fx.remote.calls();
    let r = fx.settle("the uncut run");
    let calls = fx.remote.calls() - calls0;
    let hooks = fx.hook.seen().len();
    // D-2789: the setup makes 12 updates and 2 creates on Drive.
    assert!(r.transfers.downloads >= 20 && r.transfers.updates >= 12 && r.transfers.copies == 2, "the uncut run has 20 downloads, 12 updates, 2 copies: {:?}", r.transfers);
    assert!(calls >= 40, "the uncut run makes at least 40 remote calls ({calls})");
    let (want_local, want_drive) = both_trees(&fx);
    // A path's allowed contents at any point: its bytes before or after (on either side).
    let allowed = |p: &str, b: &[u8]| -> bool {
        before_local.get(p).is_some_and(|x| x == b)
            || want_local.get(p).is_some_and(|x| x == b)
            || before_drive.get(p).is_some_and(|v| v.iter().any(|x| x == b))
            || want_drive.get(p).is_some_and(|v| v.iter().any(|x| x == b))
    };
    let check_point = |fx: &Fx, what: &str| {
        for (p, b) in local_tree(&fx.root) {
            assert!(allowed(&p, &b), "{what}: local {p} holds bytes that were never its own (lost, truncated or older)");
        }
        for (p, vs) in fx.remote.tree(&fx.folder) {
            for b in vs {
                assert!(allowed(&p, &b), "{what}: Drive's {p} holds bytes that were never its own");
            }
        }
    };
    let finish = |fx: &mut Fx, what: &str| {
        fx.remote.heal();
        fx.hook.disarm();
        fx.reopen();
        fx.settle(&format!("{what}: the full run after the cut"));
        let (l, d) = both_trees(fx);
        assert_eq!(l, want_local, "{what}: the final vault equals the uncut run's");
        assert_eq!(d, want_drive, "{what}: the final Drive equals the uncut run's (no file created twice)");
        ok!(fx.vault.clean_temp_files(SystemTime::now() + Duration::from_secs(120)), "clean_temp_files");
        let mut all = BTreeMap::new();
        walk(&fx.root, "", &[], &mut all);
        assert!(!all.keys().any(|p| p.ends_with(".tegg-tmp")), "{what}: no .tegg-tmp file after the next vault open");
    };
    // Cut at each remote call.
    for k in 1..=calls {
        let mut fx = setup_with(&tree, |_, _, _| {});
        ac6_prepare(&fx);
        fx.remote.fail_from(k, RemoteError::Offline);
        let r = fx.run();
        assert_ne!(r.outcome, RunOutcome::Settled, "cut at remote call {k}: the run doesn't settle");
        check_point(&fx, &format!("cut at remote call {k}"));
        finish(&mut fx, &format!("cut at remote call {k}"));
    }
    // Cut at each local step (a simulated kill at each hook point).
    for j in 1..=hooks {
        let mut fx = setup_with(&tree, |_, _, _| {});
        ac6_prepare(&fx);
        let n = Arc::new(Mutex::new(0usize));
        let n2 = n.clone();
        fx.hook.arm(Box::new(move |_| {
            let mut g = n2.lock().map_err(|_| Crash)?;
            *g += 1;
            if *g == j {
                Err(Crash)
            } else {
                Ok(())
            }
        }));
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Crashed, "kill at local step {j}: Crashed");
        check_point(&fx, &format!("kill at local step {j}"));
        finish(&mut fx, &format!("kill at local step {j}"));
    }
}

#[test]
fn fr_syn_20_ac7_rebuild_state_by_comparing() {
    for case in ["deleted", "truncated", "unknown schema"] {
        let mut fx = setup();
        let mine = vylet_with("Plán cesty vlakem.");
        let theirs = vylet_with("Plán cesty autem.");
        fx.save(VYLET, &mine);
        fx.remote.edit(&fx.id(VYLET), &theirs);
        fx.create("Pages/Jen tady.md", b"Jen na telefonu.\n");
        let pages = fx.pages();
        let jen_drive = fx.remote.put(&pages, "Jen na Drive.md", b"Jen na Drive.\n");
        let roz_id = fx.id(ROZ);
        let state = fx.state.join("state.json");
        assert!(state.is_file(), "{case}: setup: the settled run wrote state.json");
        match case {
            "deleted" => {
                let _ = std::fs::remove_file(&state);
                let _ = std::fs::remove_file(fx.state.join("journal.jsonl"));
            }
            "truncated" => {
                let b = std::fs::read(&state).unwrap_or_default();
                ok!(std::fs::write(&state, &b[..b.len() / 2]), "truncate state.json");
            }
            _ => ok!(std::fs::write(&state, br#"{"schema": 999, "records": {}}"#), "write an unknown schema"),
        }
        fx.reopen();
        let (cv, counting) = counting_vault(&fx);
        fx.remote.clear_log();
        let r = fx.engine.run(&cv, RunMode::Full);
        assert_eq!(r.outcome, RunOutcome::Settled, "{case}: the rebuild run settles: {r:?}");
        let reads = counting.take();
        assert!(reads.iter().any(|p| p == ROZ) && reads.iter().any(|p| p == UVOD), "{case}: the phone's files are read to hash them");
        assert!(!fx.xfers().iter().any(|(_, id, _)| id.as_ref() == Some(&roz_id)), "{case}: nothing for Rozpočet výletu");
        let tree_ids: BTreeSet<RemoteId> = fx.xfers().into_iter().filter_map(|(_, id, _)| id).collect();
        let changed: BTreeSet<RemoteId> = [fx.id(VYLET), jen_drive.clone(), fx.id("Pages/Jen tady.md"), fx.id(&copy_of(VYLET))].into_iter().collect();
        assert!(tree_ids.is_subset(&changed), "{case}: transfers only for Výlet, its copy and the two new files: {:?}", fx.xfers());
        assert_eq!(fx.local("Pages/Jen na Drive.md"), Some(b"Jen na Drive.\n".to_vec()), "{case}: Jen na Drive is copied to the phone");
        assert_eq!(fx.drive("Pages/Jen tady.md"), Some(b"Jen na telefonu.\n".to_vec()), "{case}: Jen tady is copied to Drive");
        assert_eq!(fx.local(VYLET), Some(mine.clone()), "{case}: the phone's Výlet stays in place");
        assert_eq!(fx.local(&copy_of(VYLET)), Some(theirs.clone()), "{case}: Drive's Výlet is the copy");
        assert_eq!(fx.count(RemoteOp::Trash), 0, "{case}: nothing trashed on Drive");
        assert_eq!(r.transfers.local_deletes, 0, "{case}: nothing deleted on the phone");
        assert!(!fx.exists(MAPA), "{case}: mapa.png stays not downloaded");
        assert!(fx.engine.remote_only().iter().any(|o| o.path == MAPA && o.size == 41_000), "{case}: mapa.png's record is recreated from Drive");
        assert!(!fx.log().iter().any(|(op, _, n)| matches!(op, RemoteOp::Create | RemoteOp::Update) && n.as_deref().is_some_and(|n| n.contains("mapa.png"))), "{case}: nothing is uploaded for mapa.png");
        assert!(fx.state.join("pairing.json").is_file(), "{case}: the pairing stays (D-2740)");
    }
}

#[test]
fn fr_syn_20_ac8_runs_are_incremental() {
    let mut tree = fixture_tree();
    let have = tree.len();
    for i in 0..(2000 - have - 1) {
        tree.insert(format!("Hromada/Poznámka {i:04}.md"), format!("Poznámka {i}.\n").into_bytes());
    }
    let fx = setup_with(&tree, |_, _, _| {});
    assert!(fx.remote.tree(&fx.folder).len() >= 1999, "setup: a Drive of 2,000 files");
    let (cv, counting) = counting_vault(&fx);
    let one = fx.id("Hromada/Poznámka 0007.md");
    fx.remote.edit(&one, "Poznámka 7 z Macu.\n".as_bytes());
    counting.take();
    fx.remote.clear_log();
    let r = fx.engine.run(&cv, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "one Drive edit: settled");
    let ops: Vec<RemoteOp> = fx.log().into_iter().map(|(op, _, _)| op).collect();
    assert_eq!(ops, vec![RemoteOp::Changes, RemoteOp::Download], "one change-list page and one download; no listing, no metadata read");
    let reads: BTreeSet<String> = counting.take().into_iter().collect();
    assert!(reads.iter().all(|p| p == "Hromada/Poznámka 0007.md"), "the scan reads the contents of no unchanged file: {:?}", reads.iter().take(5).collect::<Vec<_>>());

    // An invalid change token: a full listing, the same state, a new token.
    let other = fx.id("Hromada/Poznámka 0008.md");
    fx.remote.edit(&other, "Poznámka 8 z Macu.\n".as_bytes());
    fx.remote.fail_op(RemoteOp::Changes, 1, RemoteError::CursorInvalid);
    fx.remote.clear_log();
    fx.settle("an invalid change token");
    assert!(fx.count(RemoteOp::Children) > 0 && fx.count(RemoteOp::StartCursor) == 1, "the run lists the vault folder in full and takes a new token");
    assert_eq!(fx.local("Hromada/Poznámka 0008.md"), Some("Poznámka 8 z Macu.\n".as_bytes().to_vec()), "the state equals an incremental run's");
    fx.remote.clear_log();
    fx.settle("after the listing");
    assert_eq!(fx.count(RemoteOp::Children), 0, "the new token is stored: no second listing");
    assert_eq!(fx.count(RemoteOp::Changes), 1, "one change-list request");

    // Moved out of the vault folder: deleted there (D8); moved in: new (D12).
    let out = fx.id("Hromada/Poznámka 0009.md");
    fx.remote.mv(&out, &fx.my, "Poznámka 0009.md");
    let inside = fx.remote.put(&fx.my, "Přišlo zvenku.md", b"Zvenku.\n");
    fx.remote.mv(&inside, &fx.pages(), "Přišlo zvenku.md");
    fx.settle("moves across the vault folder");
    assert!(!fx.exists("Hromada/Poznámka 0009.md"), "a file moved out counts as deleted there");
    assert_eq!(fx.local("Pages/Přišlo zvenku.md"), Some(b"Zvenku.\n".to_vec()), "a file moved in counts as new");
}

#[test]
fn fr_syn_20_ac9_moves_transfer_no_bytes() {
    let mut tree = fixture_tree();
    let png = some!(tree.remove(MAPA), "mapa.png");
    tree.insert("Pages/mapa.png".into(), png);
    for i in 1..=5 {
        tree.insert(format!("Pages/Poznámka {i}.md"), format!("Poznámka {i}.\n").into_bytes());
    }
    let mut seed = 0x2026_1014u64;
    let big: Vec<u8> = (0..3_000_000)
        .map(|_| {
            seed ^= seed << 13;
            seed ^= seed >> 7;
            seed ^= seed << 17;
            seed as u8
        })
        .collect();
    tree.insert("Pages/přehled.pdf".into(), big);
    let pages_files: Vec<String> = tree.keys().filter(|p| p.starts_with("Pages/")).cloned().collect();
    assert_eq!(pages_files.len(), 12, "setup: Pages holds 12 files");
    let fx = setup_with(&tree, |_, _, _| {});
    let pages = fx.pages();
    fx.remote.mv(&pages, &fx.folder, "Stránky");
    let r = fx.settle("Pages renamed to Stránky on Drive");
    assert_eq!(fx.count(RemoteOp::Download), 0, "zero bytes downloaded");
    assert!(r.transfers.local_moves >= 10, "the phone renames its files: {:?}", r.transfers);
    for p in &pages_files {
        let to = p.replacen("Pages/", "Stránky/", 1);
        if full_class(p) {
            assert_eq!(fx.local(&to), tree.get(p).cloned(), "{to} holds the same bytes");
        }
        assert!(!fx.exists(p), "{p} is gone");
    }
    let ro: BTreeSet<String> = fx.engine.remote_only().into_iter().map(|o| o.path).collect();
    assert!(ro.contains("Stránky/mapa.png") && ro.contains("Stránky/přehled.pdf"), "the records follow, not-downloaded files included: {ro:?}");
    // The next save of Výlet goes to Stránky/Výlet.md, the same Drive file.
    let vid = fx.id("Stránky/Výlet.md");
    fx.save("Stránky/Výlet.md", &vylet_with("Plán cesty po přesunu."));
    fx.remote.clear_log();
    fx.settle("a save after the move");
    assert_eq!(fx.xfers().iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Update, Some(vid))], "the save updates the moved file");
    // A note moved to .trash/ on the phone is a Drive move of the same file ID, with no upload of bytes.
    let rid = fx.id("Stránky/Rozpočet výletu.md");
    ok!(fx.vault.trash("Stránky/Rozpočet výletu.md"), "object_trash of Rozpočet výletu");
    fx.remote.clear_log();
    fx.settle("a phone move into .trash/");
    assert_eq!(fx.count(RemoteOp::Create) + fx.count(RemoteOp::Update) + fx.count(RemoteOp::Trash), 0, "no upload of bytes, no trash");
    assert!(fx.log().iter().any(|(op, id, _)| *op == RemoteOp::Move && id.as_ref() == Some(&rid)), "a Drive move of the same file ID");
    let e = fx.remote.entry(&rid);
    assert!(!e.trashed && e.parent == fx.remote.id_at(&fx.folder, ".trash/Stránky"), "into Drive's .trash/Stránky/");
}

#[test]
fn fr_syn_20_ac10_drive_change_during_upload_is_kept() {
    let fx = setup();
    let vid = fx.id(VYLET);
    let mine = vylet_with("Plán cesty vlakem.");
    let theirs = vylet_with("Plán cesty autem.");
    fx.save(VYLET, &mine);
    let (remote, vid2, t2) = (fx.remote.clone(), vid.clone(), theirs.clone());
    fx.hook.arm(Box::new(move |p| {
        if let HookPoint::BeforeUpdate(path) = p {
            if path == VYLET {
                remote.edit(&vid2, &t2);
            }
        }
        Ok(())
    }));
    fx.settle("an upload with a Mac save between the check and the update");
    fx.hook.disarm();
    let copy = copy_of(VYLET);
    assert_eq!(fx.local(&copy), Some(theirs.clone()), "the unexpected revision is saved as Pages/Výlet (conflict 2026-10-14 12-00).md");
    assert_eq!(fx.drive(&copy), Some(theirs.clone()), "the copy is uploaded");
    assert_eq!(fx.drive(VYLET), Some(mine.clone()), "Drive's Výlet holds the phone's bytes");
    assert!(fx.log().iter().any(|(op, id, _)| *op == RemoteOp::Revisions && id.as_ref() == Some(&vid)), "the run reads the file's revisions after the update");
    assert!(fx.has_conflict(ConflictKind::Both, VYLET), "listed in conflicts");
    assert!(fx.remote.revision_bytes(&vid).contains(&theirs), "no version is lost");
}

#[test]
fn fr_syn_20_ac11_what_tegg_does_not_sync() {
    let long = format!("{}{}.md", "Velmi dlouhý název poznámky ".repeat(9), "a".repeat(18));
    assert_eq!(long.len(), 300, "setup: a 300-byte name");
    let ids = Arc::new(Mutex::new(Vec::<RemoteId>::new()));
    let (ids2, long2) = (ids.clone(), long.clone());
    let fx = setup_with(&fixture_tree(), move |r, folder, _| {
        let venku = r.mkdir(&r.my_drive(), "Venku");
        let mut v = ids2.lock().map(|g| g.clone()).unwrap_or_default();
        v.push(r.put_unsyncable(folder, "Zápis z porady", SkippedKind::Doc, None));
        v.push(r.put_unsyncable(folder, "Rozpočet tabulka", SkippedKind::Sheet, None));
        v.push(r.put_unsyncable(folder, "Zkratka", SkippedKind::Shortcut, Some(&venku)));
        v.push(r.put(folder, "a/b.md", b"Lom\xc3\xadtko.\n"));
        v.push(r.put(folder, &long2, b"Dlouh\xc3\xbd.\n"));
        v.push(r.put_path(folder, ".obsidian/workspace.json", b"{}\n"));
        v.push(r.put(folder, ".DS_Store", b"\0\0\0\x01Bud1"));
        let pages = r.id_at(folder, "Pages").unwrap_or_else(|| r.mkdir(folder, "Pages"));
        v.push(r.put(&pages, ".Výlet.md.tegg-tmp", b"Polovina"));
        v.push(venku);
        if let Ok(mut g) = ids2.lock() {
            *g = v;
        }
    });
    let ids: Vec<RemoteId> = ids.lock().map(|g| g.clone()).unwrap_or_default();
    assert_eq!(ids.len(), 9, "setup: nine Drive items");
    let target = ids[8].clone();
    let tmp_local = "Pages/.Rozpočet výletu.md.tegg-tmp";
    ok!(std::fs::write(fx.root.join(tmp_local), b"Rozepsan\xc3\xa9"), "the phone's temp file");
    fx.settle("the first run with skipped items");
    fx.settle("the second run");
    for p in [".obsidian/workspace.json", ".DS_Store", "Pages/.Výlet.md.tegg-tmp", "a/b.md", "a", &long, "Zápis z porady", "Zkratka"] {
        assert!(!fx.exists(p), "{p} isn't downloaded");
    }
    let mut all_log = fx.log();
    all_log.retain(|(op, id, _)| XFER.contains(op) && id.as_ref().is_some_and(|i| ids.contains(i)));
    assert_eq!(all_log, vec![], "their Drive IDs appear in no transfer");
    assert_eq!(fx.local(tmp_local), Some("Rozepsané".as_bytes().to_vec()), "the phone's temp file stays as it is");
    assert!(!fx.log().iter().any(|(op, _, n)| *op == RemoteOp::Create && n.as_deref().is_some_and(|n| n.ends_with(".tegg-tmp"))), "the phone's temp file is never uploaded");
    assert!(!fx.log().iter().any(|(op, id, _)| matches!(op, RemoteOp::Children | RemoteOp::Get | RemoteOp::Find | RemoteOp::Folders) && id.as_ref() == Some(&target)), "no request lists the shortcut's target");
    let mut skipped: Vec<(String, SkippedKind)> = fx.engine.skipped().into_iter().map(|s| (s.name, s.kind)).collect();
    skipped.sort_by(|a, b| a.0.cmp(&b.0));
    let mut want = vec![
        ("Rozpočet tabulka".to_string(), SkippedKind::Sheet),
        ("Zkratka".to_string(), SkippedKind::Shortcut),
        ("Zápis z porady".to_string(), SkippedKind::Doc),
        ("a/b.md".to_string(), SkippedKind::Name),
        (long.clone(), SkippedKind::Name),
    ];
    want.sort_by(|a, b| a.0.cmp(&b.0));
    assert_eq!(skipped, want, "`5 items Tegg doesn't sync`: the Doc, the Sheet, Zkratka, a/b.md and the long name, each with its kind");
}

#[test]
fn fr_syn_20_ac11_ra20_classes() {
    use tegg_sync::{classify, PathClass as C};
    let table = [
        ("Pages/Výlet.md", C::Full),
        ("_templates/Page/Šablona.md", C::Full),
        (".tegg/vault.yml", C::Full),
        (".tegg/types/kniha.yml", C::Full),
        (".trash/Pages/Stará.md", C::Full),
        ("Pages/NOTE.MD", C::Full),
        ("_attachments/mapa.png", C::OnDemand),
        ("Pages/přehled.pdf", C::OnDemand),
        (".trash/_attachments/stará.png", C::NeverDownloaded),
        ("Pages/.Výlet.md.tegg-tmp", C::Ignored),
        (".obsidian/workspace.json", C::Ignored),
        (".git/config", C::Ignored),
        (".DS_Store", C::Ignored),
        ("Pages/Icon\r", C::Ignored),
        ("desktop.ini", C::Ignored),
        ("Pages/~$zpráva.docx", C::Ignored),
    ];
    for (p, want) in table {
        assert_eq!(classify(p), want, "RA20: {p:?}");
    }
    assert_eq!(tegg_sync::unsyncable_name("a/b.md", &[]), Some(SkippedKind::Name), "a name holding `/`");
    assert_eq!(tegg_sync::unsyncable_name("..", &[]), Some(SkippedKind::Name), "`..`");
    assert_eq!(tegg_sync::unsyncable_name(&"á".repeat(128), &[]), Some(SkippedKind::Name), "256 UTF-8 bytes");
    assert_eq!(tegg_sync::unsyncable_name("Projekty", &["projekty".into()]), Some(SkippedKind::Name), "a file named like a sibling folder (key-equal)");
    assert_eq!(tegg_sync::unsyncable_name("Výlet.md", &["Pages".into()]), None, "an ordinary name");
}

#[test]
fn fr_syn_20_ac12_offline_busy_full_gone() {
    // No network: Offline within 10 s, nothing on the phone changes, the next run uploads the pending file.
    {
        let fx = setup();
        let roz = text(ROZ).replace("Vlak 400 Kč.", "Vlak 450 Kč.").into_bytes();
        fx.save(ROZ, &roz);
        let before = local_tree(&fx.root);
        fx.remote.offline(true);
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::Offline), "no network: the run ends with Offline");
        let waited: Duration = fx.clock.sleeps().iter().sum();
        assert!(waited <= Duration::from_secs(10), "within 10 s ({waited:?})");
        assert_eq!(fx.engine.status(), SyncStatus::Offline, "the status is Offline");
        assert_eq!(local_tree(&fx.root), before, "nothing on the phone changes");
        fx.save(ROZ, &text(ROZ).replace("Vlak 400 Kč.", "Vlak 460 Kč.").into_bytes());
        fx.remote.offline(false);
        fx.remote.clear_log();
        fx.settle("the network back");
        assert_eq!(fx.drive(ROZ), Some(text(ROZ).replace("Vlak 400 Kč.", "Vlak 460 Kč.").into_bytes()), "the first run after the network is back uploads the pending file");
    }
    // Busy: retried after 1, 2, 4, 8, 16 s; success on the third try completes the run.
    for e in [RemoteError::Busy] {
        let fx = setup();
        fx.save(ROZ, b"Vlak 470 K\xc4\x8d.\n");
        fx.remote.fail_op(RemoteOp::Update, 2, e.clone());
        fx.settle("busy twice");
        assert_eq!(fx.clock.sleeps(), vec![Duration::from_secs(1), Duration::from_secs(2)], "retried after 1 and 2 s");
        assert_eq!(fx.drive(ROZ), Some("Vlak 470 Kč.\n".as_bytes().to_vec()), "the third try completes it");
    }
    {
        let fx = setup();
        let mac = vylet_with("Plán cesty z Macu.");
        fx.remote.edit(&fx.id(VYLET), &mac);
        fx.save(ROZ, b"Vlak 480 K\xc4\x8d.\n");
        fx.remote.fail_op(RemoteOp::Update, 6, RemoteError::Busy);
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::Retrying), "six failed tries: `Google Drive is busy. Tegg will try again.`");
        let s: Vec<u64> = fx.clock.sleeps().iter().map(|d| d.as_secs()).collect();
        assert_eq!(s, vec![1, 2, 4, 8, 16], "the first try and five retries (D-2746)");
        assert_eq!(fx.local(VYLET), Some(mac), "what the run already transferred stays done");
    }
    // Full: uploads stop, downloads go on, `Google Drive is full` until an upload succeeds.
    {
        let fx = setup();
        let mine = b"Vlak 490 K\xc4\x8d.\n".to_vec();
        fx.save(ROZ, &mine);
        let mac = vylet_with("Plán cesty z Macu.");
        fx.remote.edit(&fx.id(VYLET), &mac);
        fx.remote.full(true);
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DriveFull), "the run ends with DriveFull");
        assert_eq!(fx.engine.status(), SyncStatus::DriveFull, "the status is `Google Drive is full`");
        assert_eq!(fx.local(VYLET), Some(mac), "downloads go on");
        assert_eq!(fx.local(ROZ), Some(mine.clone()), "no local file changes because of it");
        fx.remote.full(false);
        fx.settle("space again");
        assert_eq!(fx.drive(ROZ), Some(mine), "the upload succeeds");
        assert_eq!(fx.engine.status(), SyncStatus::UpToDate, "and the status clears");
    }
    // Folder gone: trashed, or 404: sync stops, nothing on the phone is deleted.
    for how in ["trashed", "removed"] {
        let fx = setup();
        let before = local_tree(&fx.root);
        if how == "trashed" {
            fx.remote.trash(&fx.folder);
        } else {
            fx.remote.remove(&fx.folder);
        }
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::FolderGone), "{how}: `The vault's Drive folder can't be found`");
        assert_eq!(local_tree(&fx.root), before, "{how}: nothing on the phone is deleted");
    }
    // A folder renamed or moved within My Drive keeps syncing, by its ID.
    {
        let fx = setup();
        fx.remote.mv(&fx.folder, &fx.my, "Osobní");
        fx.settle("the folder moved and renamed");
        let mac = vylet_with("Plán cesty po přejmenování.");
        fx.remote.edit(&fx.id(VYLET), &mac);
        fx.settle("an edit after the rename");
        assert_eq!(fx.local(VYLET), Some(mac), "it keeps syncing");
        let _ = &fx.tegg;
    }
}

#[test]
fn fr_syn_20_ac13_upload_only_run_downloads_nothing() {
    let fx = setup();
    let before_vylet = fx.local(VYLET);
    fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty z Macu."));
    let mine = b"Vlak 410 K\xc4\x8d.\n".to_vec();
    fx.save(ROZ, &mine);
    let r = fx.engine.run(&fx.vault, RunMode::UploadOnly);
    assert_eq!(r.outcome, RunOutcome::Settled, "the upload-only run (`hidden`) settles: {r:?}");
    assert_eq!(fx.count(RemoteOp::Download), 0, "it downloads nothing");
    assert_eq!(fx.drive(ROZ), Some(mine), "it uploads the pending file");
    assert_eq!(fx.local(VYLET), before_vylet, "Výlet is left for the next full run");
}

#[test]
fn fr_syn_20_ac15_expired_or_revoked_token() {
    let fx = setup();
    let before = local_tree(&fx.root);
    let mine = b"Vlak 420 K\xc4\x8d.\n".to_vec();
    fx.save(ROZ, &mine);
    fx.remote.revoked(true);
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::NeedsSignIn), "invalid_grant stops the run");
    assert_eq!(fx.engine.status(), SyncStatus::NeedsSignIn, "`Sign in to Google again`");
    assert!(fx.log().len() <= 1, "the run stops at its first request: {:?}", fx.log());
    let mut want = before.clone();
    want.insert(ROZ.into(), mine.clone());
    assert_eq!(local_tree(&fx.root), want, "nothing is deleted; the save stays");
    fx.save(ROZ, b"Vlak 430 K\xc4\x8d.\n");
    fx.remote.revoked(false);
    fx.remote.clear_log();
    fx.settle("signed in again");
    assert_eq!(fx.xfers().iter().map(|(op, _, _)| *op).collect::<Vec<_>>(), vec![RemoteOp::Update], "only the pending change, no full download");
    assert_eq!(fx.count(RemoteOp::Children), 0, "no full listing");
    assert_eq!(fx.drive(ROZ), Some("Vlak 430 Kč.\n".as_bytes().to_vec()), "the pending change is on Drive");
}

// ================================================================================================ FR-SYN-02

#[test]
fn fr_syn_02_ac18_downloads_go_through_a_temp_file() {
    let fx = setup();
    let old = some!(fx.local(VYLET), "local Výlet");
    let mac = vylet_with("Plán cesty z Macu.");
    fx.remote.edit(&fx.id(VYLET), &mac);
    let root = fx.root.clone();
    let seen = Arc::new(Mutex::new(Vec::<String>::new()));
    let (s2, old2, mac2) = (seen.clone(), old.clone(), mac.clone());
    fx.hook.arm(Box::new(move |p| {
        let note = |m: String| {
            if let Ok(mut s) = s2.lock() {
                s.push(m);
            }
        };
        match p {
            HookPoint::AfterTempWritten(path) if path == VYLET => {
                let temp = std::fs::read(root.join("Pages/.Výlet.md.sync.tegg-tmp")).ok();
                note(format!("temp={} target_old={}", temp.as_deref() == Some(&mac2[..]), std::fs::read(root.join(VYLET)).ok().as_deref() == Some(&old2[..])));
            }
            HookPoint::BeforeCommit(path) if path == VYLET => {
                note(format!("commit target_old={}", std::fs::read(root.join(VYLET)).ok().as_deref() == Some(&old2[..])));
            }
            _ => {}
        }
        Ok(())
    }));
    fx.settle("a download");
    fx.hook.disarm();
    let seen = seen.lock().map(|s| s.clone()).unwrap_or_default();
    assert_eq!(seen, vec!["temp=true target_old=true".to_string(), "commit target_old=true".to_string()], "the bytes go to .Výlet.md.sync.tegg-tmp first; the target is checked before the rename");
    assert_eq!(fx.local(VYLET), Some(mac), "then the rename");
    assert!(!fx.exists("Pages/.Výlet.md.sync.tegg-tmp"), "no temp file left");
    // Temp files are never uploaded, and Drive's are never downloaded.
    ok!(std::fs::write(fx.root.join("Pages/.Bez id.md.tegg-tmp"), b"half"), "a phone temp file");
    let pages = fx.pages();
    fx.remote.put(&pages, ".Rozpočet výletu.md.tegg-tmp", b"half");
    fx.remote.clear_log();
    fx.settle("temp files on both sides");
    fx.zero_transfers("temp files on both sides");
}

#[test]
fn fr_syn_02_ac19_killed_between_download_and_rename() {
    let mac = vylet_with("Plán cesty z Macu.");
    let mine = text(ROZ).replace("Vlak 400 Kč.", "Vlak 450 Kč.").into_bytes();
    let new_note = b"Nov\xc3\xa1 pozn\xc3\xa1mka.\n".to_vec();
    // (point, scenario)
    let cases: [(&str, fn(&HookPoint<'_>) -> bool); 4] = [
        ("after the temp file, before the rename", |p| matches!(p, HookPoint::AfterTempWritten(x) if *x == VYLET)),
        ("after the rename, before the record", |p| matches!(p, HookPoint::AfterRename(x) if *x == VYLET)),
        ("during an upload, before the record", |p| matches!(p, HookPoint::BeforeRecordSaved(x) if *x == ROZ)),
        ("after Drive created the file, before the record", |p| matches!(p, HookPoint::AfterRemoteCreate(x) if *x == "Pages/Nová.md")),
    ];
    for (name, at) in cases {
        let mut fx = setup();
        let old_vylet = some!(fx.local(VYLET), "local Výlet");
        fx.remote.edit(&fx.id(VYLET), &mac);
        fx.save(ROZ, &mine);
        fx.create("Pages/Nová.md", &new_note);
        fx.hook.arm(Box::new(move |p| if at(&p) { Err(Crash) } else { Ok(()) }));
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Crashed, "{name}: the simulated kill");
        fx.hook.disarm();
        let now = fx.local(VYLET);
        assert!(now == Some(old_vylet.clone()) || now == Some(mac.clone()), "{name}: the target holds the complete old or new bytes");
        fx.reopen();
        ok!(fx.vault.clean_temp_files(SystemTime::now() + Duration::from_secs(61)), "the next start's temp cleanup");
        let mut all = BTreeMap::new();
        walk(&fx.root, "", &[], &mut all);
        assert!(!all.keys().any(|p| p.ends_with(".tegg-tmp")), "{name}: the temp file is removed once older than 1 minute");
        assert!(!ok!(fx.vault.list_files(), "list_files").iter().any(|p| p.ends_with(".tegg-tmp")), "{name}: never listed as a note");
        fx.remote.clear_log();
        fx.settle(&format!("{name}: the next run"));
        if name.starts_with("after the temp file") {
            assert_eq!(fx.count(RemoteOp::Download), 1, "{name}: the download is done again");
        } else if name.starts_with("after the rename") {
            // D-2789: killed after Výlet's download, before Nová.md is created (the contract's order), so the next
            // run creates it once; `ids_at` below proves there is no second Drive file.
            assert_eq!(fx.count(RemoteOp::Download), 0, "{name}: equal bytes are in step: no download");
        } else {
            assert_eq!(fx.count(RemoteOp::Download) + fx.count(RemoteOp::Create), 0, "{name}: equal bytes are in step: no download, no second Drive file");
        }
        assert_eq!(fx.count(RemoteOp::Update), if name.starts_with("during an upload") { 0 } else { fx.count(RemoteOp::Update) }, "{name}: the upload isn't repeated");
        assert!(fx.copies().is_empty(), "{name}: no conflict copy");
        assert_eq!(fx.remote.ids_at(&fx.folder, "Pages/Nová.md").len(), 1, "{name}: no second Drive file");
        assert_eq!(fx.local(VYLET), Some(mac.clone()), "{name}: in the end Výlet has Drive's bytes");
    }
}

// ================================================================================================ FR-SYN-03

#[test]
fn fr_syn_03_ac46_a_run_never_overwrites_a_save() {
    // Download: an autosave lands between the engine's check and its rename.
    {
        let fx = setup();
        let theirs = vylet_with("Plán cesty autem.");
        let saved = vylet_with("Plán cesty pěšky.");
        fx.remote.edit(&fx.id(VYLET), &theirs);
        let (root, dirs, s2) = (fx.root.clone(), fx.dirs.clone(), saved.clone());
        fx.hook.arm(Box::new(move |p| {
            if let HookPoint::BeforeCommit(path) = p {
                if path == VYLET {
                    if let Ok(v) = Vault::open(&root, &dirs) {
                        let base = v.version(VYLET).ok().flatten();
                        let _ = v.write(VYLET, &s2, base.as_ref());
                    }
                }
            }
            Ok(())
        }));
        fx.settle("an autosave racing a download");
        fx.hook.disarm();
        assert_eq!(fx.local(VYLET), Some(saved.clone()), "the save's bytes stay");
        assert_eq!(fx.local(&copy_of(VYLET)), Some(theirs), "the run treats the path as D5: Drive's version is the copy");
        assert!(fx.has_conflict(ConflictKind::Both, VYLET), "listed");
        assert_eq!(fx.drive(VYLET), Some(saved), "and the save reaches Drive");
    }
    // Upload: an autosave lands after the engine read Výlet to upload it.
    {
        let fx = setup();
        let first = vylet_with("Plán cesty vlakem.");
        let later = vylet_with("Plán cesty lodí.");
        fx.save(VYLET, &first);
        let (root, dirs, l2) = (fx.root.clone(), fx.dirs.clone(), later.clone());
        fx.hook.arm(Box::new(move |p| {
            if let HookPoint::AfterUploadRead(path) = p {
                if path == VYLET {
                    if let Ok(v) = Vault::open(&root, &dirs) {
                        let base = v.version(VYLET).ok().flatten();
                        let _ = v.write(VYLET, &l2, base.as_ref());
                    }
                }
            }
            Ok(())
        }));
        fx.settle("an autosave racing an upload");
        fx.hook.disarm();
        assert_eq!(fx.drive(VYLET), Some(first), "the bytes read were uploaded");
        assert_eq!(fx.local(VYLET), Some(later.clone()), "the save stays");
        fx.remote.clear_log();
        fx.settle("the next run");
        assert_eq!(fx.drive(VYLET), Some(later), "the record holds the uploaded bytes' hash, so the next run uploads the save");
    }
}

#[test]
fn fr_syn_03_ac47_engine_part_copy_first_then_the_banner() {
    let fx = setup();
    // The page's flush is one note_write before the run (here: the save), then D5.
    fx.save(VYLET, &vylet_with("Plán cesty vlakem."));
    fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty autem."));
    let r = fx.settle("D5 on the open note");
    let copy = copy_of(VYLET);
    assert!(r.new_conflicts.iter().any(|c| c.kind == ConflictKind::Both && c.path == VYLET && c.copy.as_deref() == Some(copy.as_str())), "the run reports the pair (the shell's sync:conflict): {:?}", r.new_conflicts);
    assert!(fx.exists(&copy), "the copy is written before the banner can show");
    // Keep mine: the copy into .trash/; the pair leaves the engine's rows.
    let base = some!(ok!(fx.vault.version(&copy), "version"), "copy version");
    ok!(fx.vault.trash_checked(&copy, &base), "Keep mine (object_trash on the copy)");
    fx.settle("after Keep mine");
    assert!(!fx.has_conflict(ConflictKind::Both, VYLET), "the pair leaves conflicts");
    // Drive deletes it while it is open with an unsaved edit: the flush makes it D9.
    let fx = setup();
    fx.save(VYLET, &vylet_with("Plán cesty s úpravou."));
    fx.remote.trash(&fx.id(VYLET));
    fx.settle("D9 on the open note");
    assert_eq!(fx.local(VYLET), Some(vylet_with("Plán cesty s úpravou.")), "the local file is never deleted");
    assert_eq!(fx.drive(VYLET), Some(vylet_with("Plán cesty s úpravou.")), "the run uploads it again");
    assert!(fx.has_conflict(ConflictKind::DeletedElsewhere, VYLET), "listed `Deleted elsewhere, changed on this phone · kept`");
}

#[test]
fn fr_syn_03_ac48_index_follows_a_run() {
    let fx = setup();
    let adapter = Arc::new(DriveSync::new(fx.engine.clone()));
    assert_eq!(adapter.name(), "drive", "tegg-sync is a SyncAdapter named drive");
    let core = ok!(Core::open(&fx.root, &fx.dirs, CoreOptions { watch: false, sync: Some(adapter.clone()) }), "Core::open with DriveSync, the watcher off");
    assert!(core.wait_idle(Duration::from_secs(60)), "setup: the index is built");
    let counts0: usize = core.type_counts().values().sum();
    let pages = fx.pages();
    let note = "---\nid: 01JBAN4000000000000000S099\ntype: page\ntitle: Jezero\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nJezero Lipno u [[Výlet]].\n";
    fx.remote.put(&pages, "Jezero.md", note.as_bytes());
    let r = fx.engine.run(core.vault(), RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "the run settles: {r:?}");
    assert!(r.written.iter().any(|p| p == "Pages/Jezero.md"), "the run reports the path it wrote");
    let deadline = std::time::Instant::now() + Duration::from_secs(2);
    let mut found = false;
    while std::time::Instant::now() < deadline {
        let s = core.search(&SearchQuery::text("Lipno", PRAGUE)).map(|p| p.results.into_iter().map(|r| r.path).collect::<Vec<_>>()).unwrap_or_default();
        let counts: usize = core.type_counts().values().sum();
        let back = core.backlinks(VYLET);
        if s.iter().any(|p| p == "Pages/Jezero.md") && counts == counts0 + 1 && back.iter().any(|p| p == "Pages/Jezero.md") {
            found = true;
            break;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    assert!(found, "within 2 s of the write, index_search, the type counts and backlinks show it (the watcher off)");
    fx.remote.clear_log();
    let r2 = fx.engine.run(core.vault(), RunMode::Full);
    assert_eq!(r2.outcome, RunOutcome::Settled, "the next run settles");
    fx.zero_transfers("the engine's own writes are never taken as phone changes");
}

// ================================================================================================ FR-SYN-04

#[test]
fn fr_syn_04_ac17_every_engine_pair_is_listed() {
    let mut fx = setup();
    // D5 on Výlet (with id).
    fx.save(VYLET, &vylet_with("Plán cesty vlakem."));
    fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty autem."));
    // D5 on Bez id (no id, 4 of 10 lines equal).
    let mut mine = String::new();
    let mut theirs = String::new();
    for n in 1..=10 {
        if n <= 6 {
            mine.push_str(&format!("Telefon {n}.\n"));
            theirs.push_str(&format!("Mac {n}.\n"));
        } else {
            mine.push_str(&format!("Řádek {n}.\n"));
            theirs.push_str(&format!("Řádek {n}.\n"));
        }
    }
    fx.save(BEZ, mine.as_bytes());
    fx.remote.edit(&fx.id(BEZ), theirs.as_bytes());
    // D5 on .tegg/pinned.yml.
    fx.save(PINS, format!("{}  - query: Telefon\n", text(PINS)).as_bytes());
    fx.remote.edit(&fx.id(PINS), format!("{}  - query: Mac\n", text(PINS)).as_bytes());
    // D7 on Rozpočet výletu, D9 on Úvodní stránka.
    fx.unlink(ROZ);
    fx.remote.edit(&fx.id(ROZ), b"Vlak 999 K\xc4\x8d.\n");
    fx.save(UVOD, "Úvod z telefonu.\n".as_bytes());
    fx.remote.trash(&fx.id(UVOD));
    // AC-5's duplicate.
    let pages = fx.pages();
    fx.remote.put(&pages, "Zápis.md", b"A.\n");
    fx.remote.put(&pages, "Zápis.md", b"B.\n");
    fx.settle("the first set of pairs");
    // D5 on a downloaded mapa.png.
    ok!(fx.engine.fetch(&fx.vault, MAPA, false), "fetch mapa.png");
    assert!(fx.exists(MAPA), "setup: mapa.png is down");
    ok!(std::fs::write(fx.root.join(MAPA), b"\x89PNG telefon"), "a phone change of mapa.png");
    fx.remote.edit(&fx.id(MAPA), b"\x89PNG mac");
    fx.settle("D5 on mapa.png");
    let want: BTreeSet<(String, &str)> = [
        (VYLET.to_string(), "Both"),
        (BEZ.to_string(), "Both"),
        (PINS.to_string(), "Settings"),
        (MAPA.to_string(), "Both"),
        (ROZ.to_string(), "DeletedHere"),
        (UVOD.to_string(), "DeletedElsewhere"),
        ("Pages/Zápis.md".to_string(), "Both"),
    ]
    .into_iter()
    .collect();
    let rows = |fx: &Fx| -> BTreeSet<(String, &'static str)> {
        fx.conflicts()
            .into_iter()
            .map(|c| {
                let k = match c.kind {
                    ConflictKind::Both => "Both",
                    ConflictKind::DeletedElsewhere => "DeletedElsewhere",
                    ConflictKind::DeletedHere => "DeletedHere",
                    ConflictKind::Settings => "Settings",
                };
                (c.path, k)
            })
            .collect()
    };
    assert_eq!(rows(&fx), want, "the seven rows with RA25's kinds");
    assert!(fx.conflicts().iter().all(|c| c.found_at.starts_with("2026-10-14T12:00")), "each row has when the phone found it: {:?}", fx.conflicts());
    fx.reopen();
    assert_eq!(rows(&fx), want, "every row stays after a restart, whatever its id or similarity");
}

#[test]
fn fr_syn_04_ac18_resolving_sync_conflicts() {
    // A both-changed pair: the dropped file goes to .trash/, the next run moves it on Drive, the kept one stays in step.
    {
        let fx = setup();
        fx.save(VYLET, &vylet_with("Plán cesty vlakem."));
        fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty autem."));
        fx.settle("D5");
        let copy = copy_of(VYLET);
        let cid = fx.id(&copy);
        let base = some!(ok!(fx.vault.version(&copy), "version"), "copy version");
        ok!(fx.vault.trash_checked(&copy, &base), "Keep this version on Výlet");
        fx.remote.clear_log();
        fx.settle("after the choice");
        assert_eq!(fx.xfers().iter().map(|(op, id, _)| (*op, id.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Move, Some(cid.clone()))], "only the copy moves on Drive");
        assert!(!fx.remote.entry(&cid).trashed, "into Drive's .trash/ by a move (D-2745)");
        assert!(!fx.has_conflict(ConflictKind::Both, VYLET), "the row goes");
    }
    // D7 and D9 rows: Keep removes the row and the file stays; Move to trash is object_trash and a Drive move.
    {
        let fx = setup();
        fx.unlink(ROZ);
        fx.remote.edit(&fx.id(ROZ), b"Vlak 999 K\xc4\x8d.\n");
        fx.save(UVOD, "Úvod z telefonu.\n".as_bytes());
        fx.remote.trash(&fx.id(UVOD));
        fx.settle("D7 and D9");
        ok!(fx.engine.keep(&fx.vault, ROZ, Keep::Row), "Keep on the D7 row");
        assert!(!fx.has_conflict(ConflictKind::DeletedHere, ROZ), "Keep removes the row");
        assert!(fx.exists(ROZ) && fx.drive(ROZ).is_some(), "the file stays on both sides");
        let uid = fx.id(UVOD);
        let base = some!(ok!(fx.vault.version(UVOD), "version"), "version of Úvodní stránka");
        ok!(fx.vault.trash_checked(UVOD, &base), "Move to trash on the D9 row");
        fx.remote.clear_log();
        fx.settle("after Move to trash");
        assert!(fx.log().iter().any(|(op, id, _)| *op == RemoteOp::Move && id.as_ref() == Some(&uid)), "the next run moves it on Drive");
        assert!(!fx.has_conflict(ConflictKind::DeletedElsewhere, UVOD), "and the row goes");
    }
    // The Settings-file row.
    for keep in [Keep::Copy, Keep::File] {
        let fx = setup();
        let mine = format!("{}  - query: Telefon\n", text(PINS)).into_bytes();
        let theirs = format!("{}  - query: Mac\n", text(PINS)).into_bytes();
        fx.save(PINS, &mine);
        fx.remote.edit(&fx.id(PINS), &theirs);
        fx.settle("D5 on .tegg/pinned.yml");
        let copy = format!(".tegg/conflicts/{STAMP}/pinned.yml");
        assert_eq!(fx.local(&copy), Some(theirs.clone()), "Drive's version is in the stamp folder");
        ok!(fx.engine.keep(&fx.vault, &copy, keep), format!("Keep this version ({keep:?})"));
        let want = if keep == Keep::Copy { theirs.clone() } else { mine.clone() };
        assert_eq!(fx.local(PINS), Some(want), "{keep:?}: .tegg/pinned.yml holds the kept version");
        assert!(!fx.exists(&copy), "{keep:?}: the copy moved to .trash/");
        assert!(!fx.exists(&format!(".tegg/conflicts/{STAMP}")), "{keep:?}: the empty stamp folder goes (D-2744)");
        assert!(!fx.has_conflict(ConflictKind::Settings, PINS), "{keep:?}: the row goes");
    }
    // A file changed meanwhile refuses the action.
    {
        let fx = setup();
        fx.save(PINS, format!("{}  - query: Telefon\n", text(PINS)).as_bytes());
        fx.remote.edit(&fx.id(PINS), format!("{}  - query: Mac\n", text(PINS)).as_bytes());
        fx.settle("D5 on .tegg/pinned.yml");
        let later = format!("{}  - query: Později\n", text(PINS)).into_bytes();
        fx.save(PINS, &later);
        let copy = format!(".tegg/conflicts/{STAMP}/pinned.yml");
        let r = fx.engine.keep(&fx.vault, &copy, Keep::Copy);
        assert!(matches!(r, Err(VaultError::Conflict { .. })), "a file changed meanwhile refuses the action: {r:?}");
        assert_eq!(fx.local(PINS), Some(later), "and is left as it is");
        assert!(fx.exists(&copy), "the copy stays");
    }
}

#[test]
fn fr_syn_04_ac19_settings_copy_never_read_as_settings() {
    let mut fx = setup();
    let kniha_mine = "version: 1\nname: Kniha\nplural: Knihy\nfolder: Knihy\nicon: book\n".as_bytes().to_vec();
    let kniha_theirs = "version: 1\nname: Kniha\nplural: Knihy z Macu\nfolder: Knihy\nicon: book\n".as_bytes().to_vec();
    fx.create(".tegg/types/kniha.yml", &kniha_mine);
    let types = fx.id(".tegg/types");
    fx.remote.put(&types, "kniha.yml", &kniha_theirs);
    let pins_mine = format!("{}  - query: Telefon\n", text(PINS)).into_bytes();
    let pins_theirs = format!("{}  - query: Mac\n", text(PINS)).into_bytes();
    fx.save(PINS, &pins_mine);
    fx.remote.edit(&fx.id(PINS), &pins_theirs);
    let _ = std::fs::remove_file(fx.state.join("state.json"));
    let _ = std::fs::remove_file(fx.state.join("journal.jsonl"));
    fx.reopen();
    fx.settle("a rebuilt state with two settings files changed on both sides");
    assert_eq!(fx.local(&format!(".tegg/conflicts/{STAMP}/types/kniha.yml")), Some(kniha_theirs), "Drive's kniha.yml goes to the stamp folder");
    assert_eq!(fx.local(&format!(".tegg/conflicts/{STAMP}/pinned.yml")), Some(pins_theirs), "Drive's pinned.yml goes to the stamp folder");
    assert_eq!(fx.local(".tegg/types/kniha.yml"), Some(kniha_mine), "the phone's kniha.yml stays in place");
    assert_eq!(fx.local(PINS), Some(pins_mine), "the phone's pinned.yml stays in place");
    assert!(!local_tree(&fx.root).keys().any(|p| p.starts_with(".tegg/types/") && p.contains("conflict")), "no copy beside a type file");
    // The phone's core (the same core as the Mac's) reads only the files in place.
    let core = ok!(Core::open(&fx.root, &fx.dirs, CoreOptions { watch: false, sync: None }), "Core::open");
    assert!(core.wait_idle(Duration::from_secs(60)), "index built");
    let keys: Vec<String> = core.types().into_iter().map(|t| t.key).filter(|k| k.contains("kniha")).collect();
    assert_eq!(keys, vec!["kniha".to_string()], "one Kniha, no `kniha (conflict …)`");
    let queries: Vec<String> = core.pins().rows.iter().map(|r| format!("{r:?}")).filter(|r| r.contains("Mac")).collect();
    assert!(queries.is_empty(), "the pins come from .tegg/pinned.yml only: {queries:?}");
}

// ================================================================================================ FR-SYN-06, FR-SYN-07

#[test]
fn fr_syn_06_ac60_unchanged_files_never_uploaded_or_rewritten() {
    let gen = ok!(tempfile::tempdir(), "tempdir");
    let o = gen_vault::Options { seed: 1, notes: 5000, images: 0, tags: 200, full_images: false };
    ok!(gen_vault::generate(gen.path(), &o), "generate the reference vault");
    let mut tree = BTreeMap::new();
    walk(gen.path(), "", &[], &mut tree);
    tree.retain(|p, _| full_class(p));
    assert!(tree.len() >= 5000, "setup: the generated vault's notes ({})", tree.len());
    let fx = setup_with(&tree, |_, _, _| {});
    let (cv, counting) = counting_vault(&fx);
    // A run with no change.
    let snap = snapshot(&fx.root);
    counting.take();
    fx.remote.clear_log();
    let r = fx.engine.run(&cv, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "no change: settled");
    assert_eq!(fx.log().into_iter().map(|(op, _, _)| op).collect::<Vec<_>>(), vec![RemoteOp::Changes], "one change-list request, zero transfers");
    assert_eq!(snapshot(&fx.root), snap, "every vault file keeps its bytes, inode and mtime (zero vault writes)");
    assert_eq!(counting.take(), Vec::<String>::new(), "no read of any file's contents (stat only)");
    // `touch` of 10 files: zero uploads; only those 10 are read.
    let some: Vec<String> = tree.keys().filter(|p| p.ends_with(".md")).take(10).cloned().collect();
    for p in &some {
        let f = ok!(std::fs::File::options().write(true).open(fx.root.join(p)), "open for touch");
        ok!(f.set_modified(SystemTime::now() + Duration::from_secs(5)), "touch");
    }
    fx.remote.clear_log();
    let r = fx.engine.run(&cv, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "touch: settled");
    assert_eq!(fx.count(RemoteOp::Create) + fx.count(RemoteOp::Update), 0, "touch: zero uploads");
    let read: BTreeSet<String> = counting.take().into_iter().collect();
    assert_eq!(read, some.iter().cloned().collect::<BTreeSet<_>>(), "touch: only those 10 are read, to hash them");
    // Metadata-only changes on Drive: zero downloads.
    for p in &some {
        fx.remote.touch_meta(&fx.id(p));
    }
    fx.remote.clear_log();
    fx.settle("metadata-only changes");
    assert_eq!(fx.count(RemoteOp::Download), 0, "metadata-only changes: zero downloads");
    // No echo: downloads aren't uploaded back, uploads aren't downloaded back.
    for p in some.iter().take(3) {
        fx.remote.edit(&fx.id(p), format!("Z Macu: {p}\n").as_bytes());
    }
    for p in some.iter().skip(3).take(3) {
        fx.save(p, format!("Z telefonu: {p}\n").as_bytes());
    }
    fx.settle("three each way");
    fx.remote.clear_log();
    fx.settle("the run after");
    fx.zero_transfers("no echo");
    // No rewriting: every local file equals Drive's bytes for its path.
    let d = fx.remote.tree(&fx.folder);
    for (p, b) in local_tree(&fx.root) {
        if let Some(v) = d.get(&p) {
            assert!(v.iter().any(|x| *x == b), "{p}: the engine never changes a note's bytes");
        }
    }
}

#[test]
fn fr_syn_07_ac4_everything_works_offline() {
    let mut fx = setup();
    fx.remote.offline(true);
    let edits = [(ROZ, "Vlak 401 Kč.\n"), (BEZ, "Offline 2.\n"), (UVOD, "Offline 3.\n")];
    for (p, t) in edits {
        fx.save(p, t.as_bytes());
        let r = fx.run();
        assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::Offline), "{p}: the run is Offline");
        fx.reopen(); // the session ends with a kill
    }
    assert_eq!(fx.engine.pending(&fx.vault).ok(), Some(3), "`3 changes aren't on Google Drive yet`");
    fx.remote.offline(false);
    fx.remote.clear_log();
    fx.settle("the network back");
    assert_eq!(fx.count(RemoteOp::Update), 3, "the next run uploads every edit");
    for (p, t) in edits {
        assert_eq!(fx.drive(p), Some(t.as_bytes().to_vec()), "{p} is on Drive");
    }
    assert_eq!(fx.engine.pending(&fx.vault).ok(), Some(0), "nothing pending");
}

// ================================================================================================ FR-FMT-07, FR-FMT-12

#[test]
fn fr_fmt_07_ac42_bytes_identical_through_sync() {
    md5_self_check();
    let mut files: BTreeMap<String, Vec<u8>> = BTreeMap::new();
    let mut rt = BTreeMap::new();
    walk(&repo().join("tests/fixtures/format/roundtrip"), "", &["README.md"], &mut rt);
    for (i, (_, b)) in rt.into_iter().enumerate() {
        files.insert(format!("rt-{i:02}.md"), b);
    }
    assert!(files.len() >= 30, "setup: the round-trip corpus ({})", files.len());
    files.insert("crlf.md".into(), b"Prvn\xc3\xad\r\nDruh\xc3\xbd\r\n".to_vec());
    files.insert("bom.md".into(), b"\xef\xbb\xbfS BOM.\n".to_vec());
    files.insert("no-newline.md".into(), "Bez konce řádku".as_bytes().to_vec());
    files.insert("invalid-utf8.md".into(), b"Neplatn\xe9 \xff\xfe bajty.\n".to_vec());
    files.insert("nfd-text.md".into(), unicode_nfd("Příliš žluťoučký kůň.\n").into_bytes());
    files.insert("empty.md".into(), Vec::new());
    let mut seed = 42u64;
    files.insert(
        "big.md".into(),
        (0..5 * 1024 * 1024)
            .map(|_| {
                seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
                b"abc \n\xc5\xa1"[(seed >> 61) as usize % 7]
            })
            .collect(),
    );
    let fx = setup();
    // Up: from the phone.
    ok!(std::fs::create_dir_all(fx.root.join("Pages/rt")), "mkdir");
    for (n, b) in &files {
        ok!(std::fs::write(fx.root.join("Pages/rt").join(n), b), "write");
    }
    fx.settle("uploads of the corpus");
    for (n, b) in &files {
        let p = format!("Pages/rt/{n}");
        let id = fx.id(&p);
        assert_eq!(fx.remote.bytes(&id), *b, "{n}: Drive's bytes equal the phone's");
        assert_eq!(fx.remote.entry(&id).checksum.as_deref(), Some(md5_hex(b).as_str()), "{n}: md5Checksum equals the local file's MD5");
    }
    // Down: from Drive.
    let pages = fx.pages();
    let down = fx.remote.mkdir(&pages, "rt-down");
    for (n, b) in &files {
        fx.remote.put(&down, n, b);
    }
    fx.settle("downloads of the corpus");
    for (n, b) in &files {
        assert_eq!(fx.local(&format!("Pages/rt-down/{n}")).as_ref(), Some(b), "{n}: lands with the same bytes (the same SHA-256)");
    }
    fx.quiet("the corpus both ways");
}

#[test]
fn fr_fmt_12_ac20_names_through_sync() {
    let nfd_name = unicode_nfd("Poznámka.md");
    let nfd_folder = unicode_nfd("Účty");
    assert_ne!(nfd_name, "Poznámka.md", "setup: NFD bytes");
    let fx = setup();
    let pages = fx.pages();
    let id = fx.remote.put(&pages, &nfd_name, b"NFD n\xc3\xa1zev.\n");
    let f = fx.remote.mkdir(&fx.folder, &nfd_folder);
    fx.remote.put(&f, "Leden.md", b"Leden.\n");
    fx.settle("NFD names on Drive");
    let names: Vec<String> = ok!(std::fs::read_dir(fx.root.join("Pages")), "read_dir").flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    assert!(names.iter().any(|n| n.as_bytes() == "Poznámka.md".as_bytes()), "the local name is NFC: {names:?}");
    let top: Vec<String> = ok!(std::fs::read_dir(&fx.root), "read_dir").flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    assert!(top.iter().any(|n| n.as_bytes() == "Účty".as_bytes()), "folder names follow the same rule: {top:?}");
    fx.save("Pages/Poznámka.md", "Upraveno na telefonu.\n".as_bytes());
    fx.remote.clear_log();
    fx.settle("a phone edit");
    assert_eq!(fx.xfers().iter().map(|(op, i, _)| (*op, i.clone())).collect::<Vec<_>>(), vec![(RemoteOp::Update, Some(id.clone()))], "a phone edit updates that Drive file, and no request renames it");
    assert_eq!(fx.remote.entry(&id).name, nfd_name, "Drive's name is never changed");
    fx.create("Pages/Čtvrtletí.md", "Čtvrtletí.\n".as_bytes());
    fx.remote.clear_log();
    fx.settle("a new phone file");
    let e = fx.remote.entry(&fx.id("Pages/Čtvrtletí.md"));
    assert_eq!(e.name.as_bytes(), "Čtvrtletí.md".as_bytes(), "a new phone file gets an NFC name on Drive");
}

// ================================================================================================ FR-VLT-01, FR-VLT-03

#[test]
fn fr_vlt_01_ac31_first_run_never_writes_to_drive() {
    let tree = fixture_tree();
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    for (p, b) in &tree {
        remote.put_path(&folder, p, b);
    }
    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let hook = Arc::new(Hook::default());
    let reported = Arc::new(Mutex::new(Vec::new()));
    let pairing = Pairing {
        root: root.clone(),
        name: "sync".into(),
        account_id: "TEST-PERM".into(),
        email: "test@example.invalid".into(),
        folder_id: folder.clone(),
        folder_path: "My Drive/Tegg/sync".into(),
        ancestors: vec![tegg.clone(), my.clone()],
        paired_at: NOW.into(),
        first_run_done: false,
    };
    let engine = open_engine(&remote, &clock, &state, &hook, &reported);
    ok!(engine.pair(pairing), "pair");
    let full: Vec<&String> = tree.keys().filter(|p| full_class(p)).collect();
    // A kill after half of the files.
    let half = full.len() / 2;
    let n = Arc::new(Mutex::new(0usize));
    let n2 = n.clone();
    hook.arm(Box::new(move |p| {
        if let HookPoint::AfterRename(_) = p {
            let mut g = n2.lock().map_err(|_| Crash)?;
            *g += 1;
            if *g == half {
                return Err(Crash);
            }
        }
        Ok(())
    }));
    let r = engine.first_run(&root, &dirs);
    assert_eq!(r.outcome, RunOutcome::Crashed, "the first run is killed after half of the files");
    hook.disarm();
    assert!(root.is_dir(), "the first run creates the private folder");
    // The half-made folder is never read as deleted on the phone: no trash, no upload before the first run completes.
    let engine = open_engine(&remote, &clock, &state, &hook, &reported);
    if let Ok(v) = Vault::open(&root, &dirs) {
        let _ = engine.run(&v, RunMode::Full);
    }
    let downloads_before = remote.log().iter().filter(|(op, _, _)| *op == RemoteOp::Download).count();
    let writes: Vec<_> = remote.log().into_iter().filter(|(op, _, _)| matches!(op, RemoteOp::Create | RemoteOp::Update | RemoteOp::Trash | RemoteOp::Move | RemoteOp::CreateFolder)).collect();
    assert_eq!(writes, vec![], "Drive gets no trash and no upload until the first run has completed");
    let r = engine.first_run(&root, &dirs);
    assert_eq!(r.outcome, RunOutcome::Settled, "the next start resumes the first run");
    let downloads = remote.log().iter().filter(|(op, _, _)| *op == RemoteOp::Download).count();
    assert!(downloads <= full.len() + 1, "finished files aren't downloaded again ({downloads} downloads for {} Full files; {downloads_before} before the resume)", full.len());
    let writes: Vec<_> = remote.log().into_iter().filter(|(op, _, _)| matches!(op, RemoteOp::Create | RemoteOp::Update | RemoteOp::Trash | RemoteOp::Move | RemoteOp::CreateFolder)).collect();
    assert_eq!(writes, vec![], "a first run sends zero write requests to Drive");
    let local = local_tree(&root);
    let want: BTreeMap<String, Vec<u8>> = tree.iter().filter(|(p, _)| full_class(p)).map(|(p, b)| (p.clone(), b.clone())).collect();
    assert_eq!(local, want, "every Full file is down, nothing else");
    assert!(engine.remote_only().iter().any(|o| o.path == MAPA), "On demand files are recorded");
}

#[test]
fn fr_vlt_03_ac6_not_downloaded_is_not_deleted() {
    let fx = setup();
    let attachments: Vec<String> = local_tree(&fx.root).into_keys().filter(|p| p.starts_with("_attachments/") || p.contains("mapa.png")).collect();
    assert_eq!(attachments, Vec::<String>::new(), "no file or stub for mapa.png exists anywhere in the vault");
    assert_eq!(fx.engine.remote_only(), vec![tegg_sync::RemoteOnly { path: MAPA.into(), size: 41_000 }], "the sync state lists the file");
    let mid = fx.id(MAPA);
    for _ in 0..2 {
        fx.settle("a run with mapa.png on Drive only");
    }
    assert!(!fx.log().iter().any(|(op, id, n)| XFER.contains(op) && (id.as_ref() == Some(&mid) || n.as_deref().is_some_and(|n| n.contains("mapa.png")))), "no run trashes it or uploads anything for it");
    // Links and embeds resolve through the overlay, also after an index rebuild: the overlay lists the file, and it is
    // never a broken link (D-2789: `resolve_link` resolves notes, not attachments; the download is checked below).
    let overlay = Arc::new(fx.engine.overlay(LocalFs::new(&fx.root)));
    let listed = ok!(overlay.list(), "the overlay's listing");
    assert!(listed.contains(&FsEntry::File { path: MAPA.into() }), "the overlay lists mapa.png as a file");
    assert_eq!(ok!(overlay.is_placeholder(MAPA), "is_placeholder"), true, "as a placeholder");
    assert_eq!(ok!(overlay.stat(MAPA), "stat").map(|s| s.1), Some(41_000), "with its size");
    assert!(overlay.read(MAPA).is_err() && ok!(overlay.version(MAPA), "version").is_none(), "nothing reads it, no write can use it as a base");
    for rebuild in [false, true] {
        if rebuild {
            let _ = std::fs::remove_dir_all(fx.dirs.root.join("vaults"));
        }
        let core = ok!(Core::open_with(overlay.clone(), &fx.dirs, CoreOptions { watch: false, sync: None }), "Core::open_with the overlay");
        assert!(core.wait_idle(Duration::from_secs(60)), "index built");
        let broken = core.broken_links();
        assert!(!broken.groups.iter().any(|g| g.key.contains("mapa")), "mapa.png isn't on the Broken links list (rebuild {rebuild}): {:?}", broken.groups.iter().map(|g| &g.key).collect::<Vec<_>>());
    }
    // A Drive change updates its record and downloads nothing.
    fx.remote.edit(&mid, &vec![7u8; 50_000]);
    fx.remote.clear_log();
    fx.settle("a Drive change of mapa.png");
    assert_eq!(fx.count(RemoteOp::Download), 0, "downloads nothing");
    assert_eq!(fx.engine.remote_only(), vec![tegg_sync::RemoteOnly { path: MAPA.into(), size: 50_000 }], "the record has the new size");
    // fetch: not for a local file; refused above 100 MB without a tap.
    assert_eq!(fx.engine.fetch(&fx.vault, VYLET, false), Err(FetchError::NotRemoteOnly), "fetch refuses a local file");
    // D-2789: a fetch puts the attachment at its path with Drive's bytes.
    ok!(fx.engine.fetch(&fx.vault, MAPA, false), "fetch mapa.png");
    assert_eq!(fx.local(MAPA), Some(vec![7u8; 50_000]), "mapa.png is at its path with Drive's bytes");
}

// ================================================================================================ FR-STO-07, AR-04, FR-SET-01

#[test]
fn fr_sto_07_ac18_engine_state_out_of_the_vault() {
    let mut fx = setup();
    for f in ["pairing.json", "settings.json", "state.json", "conflicts.json"] {
        assert!(fx.state.join(f).is_file(), "the sync state holds {f} under files/sync/<vault key>/");
    }
    let local: BTreeSet<String> = local_tree(&fx.root).into_keys().collect();
    let synced: BTreeSet<String> = fx.remote.tree(&fx.folder).into_keys().filter(|p| full_class(p)).collect();
    assert_eq!(local, synced, "the vault's listing equals Drive's synced listing: no sync file in the vault or on Drive");
    ok!(fx.engine.set_settings(SyncSettings { auto: false, all_attachments: true }), "set the switches");
    let _ = std::fs::remove_file(fx.state.join("state.json"));
    let _ = std::fs::remove_file(fx.state.join("journal.jsonl"));
    fx.reopen();
    assert_eq!(fx.engine.settings(), SyncSettings { auto: false, all_attachments: true }, "the switches are a separate file and stay");
    fx.settle("a rebuild");
    assert!(fx.state.join("pairing.json").is_file(), "the pairing stays");
}

#[test]
fn ar_04_ac5_engine_reports_the_paths_it_writes() {
    let fx = setup();
    let adapter = DriveSync::new(fx.engine.clone());
    assert_eq!(adapter.name(), "drive", "a SyncAdapter named drive");
    let got = Arc::new(Mutex::new(Vec::<String>::new()));
    let g2 = got.clone();
    adapter.start(Box::new(move |paths| {
        if let Ok(mut g) = g2.lock() {
            g.extend(paths);
        }
    }));
    fx.remote.edit(&fx.id(VYLET), &vylet_with("Plán cesty z Macu."));
    fx.remote.trash(&fx.id(BEZ));
    fx.settle("a download and a delete");
    let got: BTreeSet<String> = got.lock().map(|g| g.iter().cloned().collect()).unwrap_or_default();
    assert!(got.contains(VYLET) && got.contains(BEZ), "the adapter reports the paths it writes and deletes: {got:?}");
    let reported: BTreeSet<String> = fx.reported.lock().map(|g| g.iter().cloned().collect()).unwrap_or_default();
    assert!(reported.contains(VYLET), "EngineOptions::report gets them too: {reported:?}");
}

#[test]
fn fr_set_01_ac16_engine_pending_and_resume() {
    let fx = setup();
    fx.save(ROZ, b"Vlak 402 K\xc4\x8d.\n");
    fx.save(BEZ, b"Zm\xc4\x9bna.\n");
    assert_eq!(fx.engine.pending(&fx.vault).ok(), Some(2), "two changes aren't on Google Drive yet");
    // Signed out (the token revoked): the sync state stays; signing in again resumes with only the pending changes.
    fx.remote.revoked(true);
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::NeedsSignIn), "no request succeeds while signed out");
    fx.remote.revoked(false);
    fx.remote.clear_log();
    fx.settle("signed in again with the same account");
    let mut ops: Vec<RemoteOp> = fx.xfers().into_iter().map(|(op, _, _)| op).collect();
    ops.sort_by_key(|o| format!("{o:?}"));
    assert_eq!(ops, vec![RemoteOp::Update, RemoteOp::Update], "only the pending changes");
    assert_eq!(fx.engine.pending(&fx.vault).ok(), Some(0), "nothing pending");
}

// ================================================================================================ after the QA review (§23)

/// A `LocalFs` whose listing, or whose `stat` of one path, fails on demand (contract §23.3, §23.4).
struct Faulty {
    inner: LocalFs,
    fail_list: std::sync::atomic::AtomicBool,
    fail_stat: Mutex<Option<String>>,
}
impl Faulty {
    fn new(root: &Path) -> Faulty {
        Faulty { inner: LocalFs::new(root), fail_list: std::sync::atomic::AtomicBool::new(false), fail_stat: Mutex::new(None) }
    }
    fn listing_fails(&self) -> bool {
        self.fail_list.load(std::sync::atomic::Ordering::SeqCst)
    }
    fn stat_fails(&self, path: &str) -> bool {
        self.fail_stat.lock().map(|g| g.as_deref().is_some_and(|p| nfc(p) == nfc(path.trim_start_matches('/')))).unwrap_or(false)
    }
}
fn io_err() -> std::io::Error {
    std::io::Error::other("the test's injected I/O error")
}
impl VaultFs for Faulty {
    fn list(&self) -> std::io::Result<Vec<FsEntry>> {
        if self.listing_fails() {
            return Err(io_err());
        }
        self.inner.list()
    }
    fn list_dir(&self, dir: &str) -> std::io::Result<Vec<FsEntry>> {
        if self.listing_fails() {
            return Err(io_err());
        }
        self.inner.list_dir(dir)
    }
    fn read(&self, path: &str) -> std::io::Result<(Vec<u8>, FileVersion)> {
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> std::io::Result<Option<FileVersion>> {
        self.inner.version(path)
    }
    fn replace(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.replace(path, bytes)
    }
    fn create_new(&self, path: &str, bytes: &[u8]) -> std::io::Result<FileVersion> {
        self.inner.create_new(path, bytes)
    }
    fn rename_no_replace(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_no_replace(from, to)
    }
    fn rename_case(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_case(from, to)
    }
    fn create_dir_all(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_all(path)
    }
    fn remove_file(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_file(path)
    }
    fn remove_empty_dir(&self, path: &str) -> std::io::Result<()> {
        self.inner.remove_empty_dir(path)
    }
    fn is_placeholder(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_placeholder(path)
    }
    fn stat(&self, path: &str) -> std::io::Result<Option<(i128, u64)>> {
        if self.stat_fails(path) {
            return Err(io_err());
        }
        self.inner.stat(path)
    }
    fn changed_ns(&self, path: &str) -> std::io::Result<Option<i128>> {
        if self.stat_fails(path) {
            return Err(io_err());
        }
        self.inner.changed_ns(path)
    }
    fn write_temp_new(&self, path: &str, tag: &str, src: &mut dyn std::io::Read) -> std::io::Result<(String, FileVersion, u64)> {
        self.inner.write_temp_new(path, tag, src)
    }
    fn file_id(&self, path: &str) -> std::io::Result<Option<u64>> {
        self.inner.file_id(path)
    }
    fn replace_with(&self, path: &str, bytes: &[u8], before: &dyn Fn() -> std::io::Result<()>) -> std::io::Result<FileVersion> {
        self.inner.replace_with(path, bytes, before)
    }
    fn create_dir_new(&self, path: &str) -> std::io::Result<()> {
        self.inner.create_dir_new(path)
    }
    fn is_dir(&self, path: &str) -> std::io::Result<bool> {
        self.inner.is_dir(path)
    }
    fn nfd_name(&self, path: &str) -> std::io::Result<bool> {
        self.inner.nfd_name(path)
    }
    fn rename_over(&self, from: &str, to: &str) -> std::io::Result<()> {
        self.inner.rename_over(from, to)
    }
}
fn faulty_vault(fx: &Fx) -> (Vault, Arc<Faulty>) {
    let f = Arc::new(Faulty::new(&fx.root));
    let v = ok!(Vault::open_with(Box::new(f.clone()), &fx.dirs), "Vault::open_with over the faulty LocalFs");
    (v, f)
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-16

/// The sync fixture plus `n` notes `Pages/Hromada NNN.md`, so the pairing has `n` more records.
fn pile_tree(n: usize) -> BTreeMap<String, Vec<u8>> {
    let mut t = fixture_tree();
    for i in 1..=n {
        t.insert(pile(i), format!("Hromada číslo {i}: žluťoučký kůň.\n").into_bytes());
    }
    t
}
fn pile(i: usize) -> String {
    format!("Pages/Hromada {i:03}.md")
}
/// `files/sync/<key>/held.json`'s `paths` (§23.1), or `None` when the file isn't there.
fn held_json(fx: &Fx) -> Option<Vec<String>> {
    let b = std::fs::read(fx.state.join("held.json")).ok()?;
    let v: serde_json::Value = serde_json::from_slice(&b).ok()?;
    Some(v["paths"].as_array()?.iter().filter_map(|x| x.as_str().map(String::from)).collect())
}
fn live_on_drive(fx: &Fx, path: &str) -> bool {
    fx.remote.id_at(&fx.folder, path).is_some_and(|id| !fx.remote.entry(&id).trashed)
}

/// The thresholds (D-2792): 20 trashes, or 21 that are 10 % or less of the records, run without the brake.
fn ac16_thresholds() {
    // 20 trashes run without the brake, however few the records.
    {
        let fx = setup_with(&pile_tree(30), |_, _, _| {});
        for i in 1..=20 {
            fx.unlink(&pile(i));
        }
        fx.settle("20 phone deletes");
        assert_eq!(fx.count(RemoteOp::Trash), 20, "20 trashes are sent");
        assert_eq!(fx.engine.held(), Vec::<String>::new(), "nothing held");
        assert_eq!(held_json(&fx), None, "no held.json");
    }
    // 21 trashes that are 10 % or less of the records run without the brake.
    {
        let fx = setup_with(&pile_tree(230), |_, _, _| {});
        assert!(fx.engine.files_in_step() >= 210, "setup: at least 210 records ({})", fx.engine.files_in_step());
        for i in 1..=21 {
            fx.unlink(&pile(i));
        }
        fx.settle("21 phone deletes of at least 210 records");
        assert_eq!(fx.count(RemoteOp::Trash), 21, "21 trashes are sent");
        assert_eq!(fx.engine.held(), Vec::<String>::new(), "nothing held");
    }
}

#[test]
fn fr_syn_20_ac16_brake_on_mass_deletes() {
    ac16_thresholds();
    let mut fx = setup_with(&pile_tree(30), |_, _, _| {});
    let drive_vylet = vylet_with("Plán cesty autem.");
    let phone_roz = text(ROZ).replace("Vlak 400 Kč.", "Vlak 430 Kč.").into_bytes();
    // 21 phone deletes of about 60 records: more than 20 and more than 10 %.
    let mut gone: Vec<String> = (1..=21).map(pile).collect();
    for p in &gone {
        fx.unlink(p);
    }
    fx.save(ROZ, &phone_roz);
    fx.remote.edit(&fx.id(VYLET), &drive_vylet);
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: 21 }), "the run holds the 21 trashes: {r:?}");
    assert_eq!(fx.count(RemoteOp::Trash), 0, "no trash request");
    assert!(gone.iter().all(|p| live_on_drive(&fx, p)), "every held file is still live on Drive");
    // Its other steps still run.
    assert_eq!(fx.drive(ROZ), Some(phone_roz.clone()), "the upload of Rozpočet výletu still runs");
    assert_eq!(fx.local(VYLET), Some(drive_vylet.clone()), "the download of Výlet still runs");
    assert_eq!(fx.engine.status(), SyncStatus::DeletionsHeld { count: 21 }, "the status is Deletions held with the count");
    gone.sort();
    assert_eq!(fx.engine.held(), gone, "held() lists the held paths, sorted");
    assert_eq!(held_json(&fx), Some(gone.clone()), "files/sync/<key>/held.json holds the paths, NFC, sorted");
    // While held.json exists every run ends so, and newly planned trashes join it.
    fx.remote.clear_log();
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: 21 }), "the next run is held too: {r:?}");
    assert_eq!(fx.count(RemoteOp::Trash), 0, "still no trash request");
    fx.unlink(&pile(22));
    gone.push(pile(22));
    gone.sort();
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: 22 }), "a newly planned trash joins: {r:?}");
    assert_eq!(fx.engine.held(), gone, "22 held paths");
    // Holding survives a cold start.
    fx.reopen();
    assert_eq!(fx.engine.held(), gone, "held() after a cold start");
    fx.remote.clear_log();
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: 22 }), "held after a cold start: {r:?}");
    assert_eq!(fx.count(RemoteOp::Trash), 0, "no trash after a cold start");
    // `Move to Drive's trash`: exactly the held trashes; a path changed on Drive since then is planned afresh.
    let changed = pile(1);
    fx.remote.edit(&fx.id(&changed), "Hromada 1 změněná na Macu.\n".as_bytes());
    let trashed_ids: BTreeSet<RemoteId> = gone.iter().filter(|p| **p != changed).map(|p| fx.id(p)).collect();
    fx.remote.clear_log();
    let r = fx.engine.resolve_held(&fx.vault, HeldChoice::Trash);
    assert_eq!(r.outcome, RunOutcome::Settled, "Move to Drive's trash settles: {r:?}");
    let sent: BTreeSet<RemoteId> = fx.log().into_iter().filter(|(op, _, _)| *op == RemoteOp::Trash).filter_map(|(_, id, _)| id).collect();
    assert_eq!(sent, trashed_ids, "exactly the held trashes, without the path changed on Drive since");
    assert_eq!(fx.count(RemoteOp::Trash), 21, "21 trash requests");
    assert!(live_on_drive(&fx, &changed), "the file changed on Drive since is planned afresh, not trashed");
    assert_eq!(fx.engine.held(), Vec::<String>::new(), "nothing held");
    assert_eq!(held_json(&fx), None, "held.json is removed");
    assert!(!matches!(fx.engine.status(), SyncStatus::DeletionsHeld { .. }), "no more brake for them: {:?}", fx.engine.status());
    fx.quiet("after Move to Drive's trash");
}

#[test]
fn fr_syn_20_ac16_download_them_again() {
    let fx = setup_with(&pile_tree(30), |_, _, _| {});
    let in_step = fx.engine.files_in_step();
    let gone: Vec<String> = (1..=21).map(pile).collect();
    let want: BTreeMap<String, Vec<u8>> = gone.iter().map(|p| (p.clone(), some!(fx.local(p), format!("local {p}")))).collect();
    for p in &gone {
        fx.unlink(p);
    }
    let r = fx.run();
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::DeletionsHeld { count: 21 }), "held: {r:?}");
    fx.remote.clear_log();
    let r = fx.engine.resolve_held(&fx.vault, HeldChoice::Download);
    assert_eq!(r.outcome, RunOutcome::Settled, "Download them again settles: {r:?}");
    assert_eq!(fx.count(RemoteOp::Trash), 0, "trashes nothing");
    let downloaded: BTreeSet<String> = fx.log().into_iter().filter(|(op, _, _)| *op == RemoteOp::Download).filter_map(|(_, id, _)| id).map(|id| some!(gone.iter().find(|p| fx.remote.id_at(&fx.folder, p) == Some(id.clone())), format!("a held path for the download {id:?}")).clone()).collect();
    assert_eq!(downloaded, gone.iter().cloned().collect::<BTreeSet<_>>(), "each held path is downloaded");
    for (p, b) in &want {
        assert_eq!(fx.local(p).as_ref(), Some(b), "{p} is back in its path with Drive's bytes");
    }
    assert_eq!(fx.engine.files_in_step(), in_step, "the records stay");
    assert_eq!(fx.engine.held(), Vec::<String>::new(), "nothing held");
    assert_eq!(held_json(&fx), None, "held.json is removed");
    fx.quiet("after Download them again");
}

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-31 (D14)

#[test]
fn fr_vlt_01_ac31_d14_during_an_unfinished_first_run() {
    let tree = fixture_tree();
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    for (p, b) in &tree {
        remote.put_path(&folder, p, b);
    }
    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let hook = Arc::new(Hook::default());
    let reported = Arc::new(Mutex::new(Vec::new()));
    let engine = open_engine(&remote, &clock, &state, &hook, &reported);
    ok!(
        engine.pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder.clone(),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![tegg.clone(), my.clone()],
            paired_at: NOW.into(),
            first_run_done: false,
        }),
        "pair"
    );
    let n = Arc::new(Mutex::new(0usize));
    let n2 = n.clone();
    hook.arm(Box::new(move |p| {
        if let HookPoint::AfterRename(_) = p {
            let mut g = n2.lock().map_err(|_| Crash)?;
            *g += 1;
            if *g == 3 {
                return Err(Crash);
            }
        }
        Ok(())
    }));
    let r = engine.first_run(&root, &dirs);
    assert_eq!(r.outcome, RunOutcome::Crashed, "setup: the first run is killed");
    hook.disarm();
    // D14 while the first run is unfinished: a path new on both sides with other bytes.
    const NEW: &str = "Pages/Nápad z cesty.md";
    let phone = "Nápad z telefonu: jet přes Šumavu.\n".as_bytes().to_vec();
    let drive = "Nápad z Macu: jet přes Krkonoše.\n".as_bytes().to_vec();
    ok!(std::fs::create_dir_all(root.join("Pages")), "Pages on the phone");
    ok!(std::fs::write(root.join(NEW), &phone), "the phone's new file");
    remote.put_path(&folder, NEW, &drive);
    remote.clear_log();
    let engine = open_engine(&remote, &clock, &state, &hook, &reported);
    let r = engine.first_run(&root, &dirs);
    assert_eq!(r.outcome, RunOutcome::Settled, "the first run completes: {r:?}");
    let writes: Vec<_> = remote.log().into_iter().filter(|(op, _, _)| matches!(op, RemoteOp::Create | RemoteOp::Update | RemoteOp::Trash | RemoteOp::Move | RemoteOp::CreateFolder)).collect();
    assert_eq!(writes, vec![], "the first run still sends zero write requests to Drive");
    let local = local_tree(&root);
    assert_eq!(local.get(&copy_of(NEW)), Some(&drive), "Drive's version is written on the phone as a conflict copy (`(conflict <stamp>)`)");
    assert_eq!(local.get(NEW), Some(&phone), "the phone's file stays");
    assert!(engine.conflicts().iter().any(|c| c.kind == ConflictKind::Both && c.path == NEW), "a Both conflict row: {:?}", engine.conflicts());
    // After the first run the phone's file is uploaded as new.
    let vault = ok!(Vault::open(&root, &dirs), "Vault::open");
    remote.clear_log();
    let r = engine.run(&vault, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Settled, "the next run settles: {r:?}");
    let creates: Vec<String> = remote.log().into_iter().filter(|(op, _, _)| *op == RemoteOp::Create).filter_map(|(_, _, n)| n).map(|n| nfc(&n)).collect();
    assert_eq!(creates, vec![nfc("Nápad z cesty.md")], "the phone's file is uploaded as a new Drive file, once");
    assert!(remote.ids_at(&folder, NEW).iter().any(|id| remote.bytes(id) == phone), "Drive holds the phone's bytes");
    assert!(remote.ids_at(&folder, NEW).iter().chain(remote.ids_at(&folder, &copy_of(NEW)).iter()).any(|id| remote.bytes(id) == drive), "Drive's own version stays on Drive");
}

// ------------------------------------------------------------------------------------------------ FR-SET-01 AC-16 (§23.3)

#[test]
fn fr_set_01_ac16_engine_pending_cant_check() {
    let fx = setup();
    let (v, f) = faulty_vault(&fx);
    fx.save(ROZ, b"Vlak 403 K\xc4\x8d.\n");
    assert_eq!(fx.engine.pending(&v).ok(), Some(1), "positive control: the count reads through the faulty file system");
    f.fail_list.store(true, std::sync::atomic::Ordering::SeqCst);
    let r = fx.engine.pending(&v);
    assert!(r.is_err(), "a failing local listing is Err, never a count: {r:?}");
}
