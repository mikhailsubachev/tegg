//! Slice AND-4, L2 + L4s: docs/acceptance/android-sync.md FR-SYN-20 AC-14 "Nothing is lost, both sides agree: a
//! property" (TS-L2; T1), in this file by CP-24 → D-2756, through docs/contracts/android-sync.md §5, §9.1.
//!
//! Random histories on both sides, up to 30 operations each: on the phone create, edit, trash (into `.trash/`),
//! delete, move; on Drive create, edit, trash (a delete on Drive is a trash, OC-4 D6), move, a Mac save in each shape of
//! AC-4 ((a) an update, (b) trash and a new id, (d) a temp file renamed, (e) a title rename), a second file with the same
//! name. Runs happen at random points; some are cut at a random remote call (AC-6). After a last uncut run:
//! (1) every byte sequence that was the content of a path on either side when an uncut run started still exists: in
//!     place, as a conflict copy, in `.trash/`, or in Drive's trash or revisions (D-2789: phone-only content the user
//!     deleted or overwrote before any run could upload it isn't counted; a cut run may stop before it uploads);
//! (2) no file changed since its last sync was deleted on either side: what a run saw as changed on one side is still a
//!     live file somewhere (either side, any path) when that run ends. D-2789 (RA22): "since its last sync" is measured
//!     against the file's own sync record, kept per Drive id: a file whose Drive bytes and phone bytes at its path agree
//!     after a run (cut or not) is in step, as a cut run saves the records of the files it finished;
//! (3) both sides hold the same synced files with the same bytes (as multisets: Drive keeps same-named files, the phone
//!     holds them as conflict copies; RA20's ignored and not-downloaded files aside);
//! (4) one more run makes zero transfers.
//!
//! Seeds (TS-L2): a fixed seed plus one new seed per run (`QA_SEED` when set, else the clock); 200 cases per push,
//! `QA_PROPERTY_SCALE` × 200 nightly (25 → 5,000). Every seed is printed (`seed = N`). A failing case prints its seed
//! and the shortest history that still fails (one-step removal). Written from the ACs and the contract only (D-61).

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Engine, EngineOptions, Pairing, RemoteError, RemoteId, RemoteOp, RunMode, RunOutcome};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const FIXED_SEED: u64 = 20_261_206;
const XFER: [RemoteOp; 7] = [RemoteOp::Download, RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder, RemoteOp::DownloadRevision];

struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
}

#[derive(Clone, Debug)]
enum Op {
    PhoneCreate(usize, u32),
    PhoneEdit(usize, u32),
    PhoneTrash(usize),
    PhoneDelete(usize),
    PhoneMove(usize),
    DriveCreate(usize, u32),
    DriveEdit(usize, u32),
    DriveTrash(usize),
    DriveMove(usize),
    MacSaveA(usize, u32),
    MacSaveB(usize, u32),
    MacSaveD(usize, u32),
    MacRename(usize, u32),
    DriveDuplicate(usize, u32),
    Run,
    CutRun(usize),
}

const NAMES: [&str; 8] = ["Výlet", "Rozpočet", "Zápis", "Čtení", "Úkoly", "Nákup", "Léto", "Řeka"];
fn path_of(i: usize) -> String {
    format!("Pages/{}.md", NAMES[i % NAMES.len()])
}
fn body(i: usize, v: u32, side: &str) -> Vec<u8> {
    format!("{} – verze {v} ({side}).\n", NAMES[i % NAMES.len()]).into_bytes()
}

fn history(rng: &mut Rng) -> Vec<Op> {
    let mut phone = rng.below(31);
    let mut drive = rng.below(31);
    let mut out = Vec::new();
    while phone + drive > 0 {
        let pick_phone = drive == 0 || (phone > 0 && rng.below(2) == 0);
        let i = rng.below(NAMES.len());
        let v = rng.next() as u32 % 1000;
        if pick_phone {
            phone -= 1;
            out.push(match rng.below(5) {
                0 => Op::PhoneCreate(i, v),
                1 => Op::PhoneEdit(i, v),
                2 => Op::PhoneTrash(i),
                3 => Op::PhoneDelete(i),
                _ => Op::PhoneMove(i),
            });
        } else {
            drive -= 1;
            out.push(match rng.below(9) {
                0 => Op::DriveCreate(i, v),
                1 => Op::DriveEdit(i, v),
                2 => Op::DriveTrash(i),
                3 => Op::DriveMove(i),
                4 => Op::MacSaveA(i, v),
                5 => Op::MacSaveB(i, v),
                6 => Op::MacSaveD(i, v),
                7 => Op::MacRename(i, v),
                _ => Op::DriveDuplicate(i, v),
            });
        }
        match rng.below(6) {
            0 => out.push(Op::Run),
            1 => out.push(Op::CutRun(1 + rng.below(40))),
            _ => {}
        }
    }
    out
}

struct World {
    _tmp: tempfile::TempDir,
    remote: Arc<MemRemote>,
    folder: RemoteId,
    root: PathBuf,
    engine: Engine,
    vault: Vault,
    ids: BTreeSet<RemoteId>,
}

fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn rec(base: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                rec(base, &p, out);
            } else {
                let rel = tegg_format::nfc(&p.strip_prefix(base).map(|r| r.to_string_lossy().into_owned()).unwrap_or_default());
                if !rel.ends_with(".tegg-tmp") {
                    out.insert(rel, std::fs::read(&p).unwrap_or_default());
                }
            }
        }
    }
    let mut t = BTreeMap::new();
    rec(root, root, &mut t);
    t
}
fn synced(p: &str) -> bool {
    p.starts_with(".tegg/") || p.ends_with(".md")
}

fn world(transfers: usize) -> Result<World, String> {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    remote.put_path(&folder, ".tegg/vault.yml", b"version: 1\ndefault-type: Quick Note\n");
    let mut ids = BTreeSet::new();
    for i in 0..4 {
        ids.insert(remote.put_path(&folder, &path_of(i), &body(i, 0, "start")));
    }
    if remote.tree(&folder).len() != 5 {
        return Err("setup: MemRemote holds the five start files".into());
    }
    let tmp = tempfile::tempdir().map_err(|e| format!("tempdir: {e}"))?;
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let dirs = AppDirs { root: files.clone() };
    let engine = Engine::open(EngineOptions {
        remote: remote.clone(),
        state_dir: files.join("sync/0000000000000000"),
        clock: clock.clone(),
        tz: chrono_tz::Europe::Prague,
        hooks: None,
        report: None,
        progress: None,
        transfers,
    })
    .map_err(|e| format!("Engine::open: {e}"))?;
    engine
        .pair(Pairing {
            root: root.clone(),
            name: "sync".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: folder.clone(),
            folder_path: "My Drive/Tegg/sync".into(),
            ancestors: vec![tegg, my],
            paired_at: NOW.into(),
            first_run_done: false,
        })
        .map_err(|e| format!("pair: {e}"))?;
    let r = engine.first_run(&root, &dirs);
    if r.outcome != RunOutcome::Settled {
        return Err(format!("setup: the first run settles: {:?}", r.outcome));
    }
    let vault = Vault::open(&root, &dirs).map_err(|e| format!("Vault::open: {e:?}"))?;
    Ok(World { _tmp: tmp, remote, folder, root, engine, vault, ids })
}

impl World {
    /// D-2789: the sync records after a run: a Drive file is in step with the phone file holding the same bytes at its
    /// path, or at a name the phone gives it there (a same-named Drive file is held as a conflict copy, a ` (2)` name:
    /// the same folder, its stem followed by ` (`). Keyed by the Drive id, and for the phone side by the phone's path.
    fn observe_records(&self, by_id: &mut BTreeMap<RemoteId, Vec<u8>>, by_path: &mut BTreeMap<String, Vec<u8>>) {
        let lt = local_tree(&self.root);
        let held_as = |q: &str, p: &str| -> bool {
            if q == p {
                return true;
            }
            let (pd, pn) = p.rsplit_once('/').unwrap_or(("", p));
            let (qd, qn) = q.rsplit_once('/').unwrap_or(("", q));
            let stem = pn.rsplit_once('.').map(|(s, _)| s).unwrap_or(pn);
            pd == qd && qn.starts_with(&format!("{stem} ("))
        };
        for p in self.remote.tree(&self.folder).into_keys().filter(|p| synced(p)) {
            for id in self.remote.ids_at(&self.folder, &p) {
                let b = self.remote.bytes(&id);
                // D-3071: a cut run can move the phone's file to where Drive has it and stop before it downloads Drive's
                // newer bytes: it still holds this Drive file's last synced bytes, so nothing changed on the phone.
                for (q, here) in lt.iter().filter(|(q, here)| by_id.get(&id) == Some(*here) && held_as(q, &p)) {
                    by_path.insert(q.clone(), here.clone());
                }
                for (q, here) in lt.iter().filter(|(q, here)| **here == b && held_as(q, &p)) {
                    by_id.insert(id.clone(), here.clone());
                    by_path.insert(q.clone(), here.clone());
                }
            }
        }
    }
    /// D-2789: what changed since its own record, on either side, at this moment.
    fn changed_since_record(&self, by_id: &BTreeMap<RemoteId, Vec<u8>>, by_path: &BTreeMap<String, Vec<u8>>) -> Vec<Vec<u8>> {
        let mut out: Vec<Vec<u8>> = local_tree(&self.root).into_iter().filter(|(p, b)| synced(p) && by_path.get(p) != Some(b)).map(|(_, b)| b).collect();
        for p in self.remote.tree(&self.folder).into_keys().filter(|p| synced(p)) {
            for id in self.remote.ids_at(&self.folder, &p) {
                let b = self.remote.bytes(&id);
                if by_id.get(&id) != Some(&b) {
                    out.push(b);
                }
            }
        }
        out
    }
    fn drive_live(&self) -> Vec<Vec<u8>> {
        self.remote.tree(&self.folder).into_iter().filter(|(p, _)| synced(p)).flat_map(|(_, v)| v).collect()
    }
    fn apply(&mut self, op: &Op) {
        let r = &self.remote;
        let f = &self.folder;
        match op {
            Op::PhoneCreate(i, v) => {
                let p = path_of(*i);
                if !self.root.join(&p).exists() {
                    let _ = self.vault.create_exact(&p, &body(*i, *v, "telefon"));
                }
            }
            Op::PhoneEdit(i, v) => {
                let p = path_of(*i);
                if let Ok(Some(base)) = self.vault.version(&p) {
                    let _ = self.vault.write(&p, &body(*i, *v, "telefon"), Some(&base));
                }
            }
            Op::PhoneTrash(i) => {
                let _ = self.vault.trash(&path_of(*i));
            }
            Op::PhoneDelete(i) => {
                let _ = std::fs::remove_file(self.root.join(path_of(*i)));
            }
            Op::PhoneMove(i) => {
                let from = self.root.join(path_of(*i));
                let to_dir = self.root.join("Archiv");
                let to = to_dir.join(format!("{}.md", NAMES[*i % NAMES.len()]));
                if from.exists() && !to.exists() {
                    let _ = std::fs::create_dir_all(&to_dir);
                    let _ = std::fs::rename(from, to);
                }
            }
            Op::DriveCreate(i, v) => {
                if r.id_at(f, &path_of(*i)).is_none() {
                    self.ids.insert(r.put_path(f, &path_of(*i), &body(*i, *v, "Mac")));
                }
            }
            Op::DriveEdit(i, v) | Op::MacSaveA(i, v) => {
                if let Some(id) = r.id_at(f, &path_of(*i)) {
                    r.edit(&id, &body(*i, *v, "Mac"));
                }
            }
            Op::DriveTrash(i) => {
                if let Some(id) = r.id_at(f, &path_of(*i)) {
                    r.trash(&id);
                }
            }
            Op::DriveMove(i) => {
                if let Some(id) = r.id_at(f, &path_of(*i)) {
                    let archiv = r.id_at(f, "Archiv").unwrap_or_else(|| r.mkdir(f, "Archiv"));
                    if r.id_at(f, &format!("Archiv/{}.md", NAMES[*i % NAMES.len()])).is_none() {
                        r.mv(&id, &archiv, &format!("{}.md", NAMES[*i % NAMES.len()]));
                    }
                }
            }
            Op::MacSaveB(i, v) => {
                if let (Some(id), Some(pages)) = (r.id_at(f, &path_of(*i)), r.id_at(f, "Pages")) {
                    r.trash(&id);
                    self.ids.insert(r.put(&pages, &format!("{}.md", NAMES[*i % NAMES.len()]), &body(*i, *v, "Mac")));
                }
            }
            Op::MacSaveD(i, v) => {
                if let (Some(id), Some(pages)) = (r.id_at(f, &path_of(*i)), r.id_at(f, "Pages")) {
                    let name = format!("{}.md", NAMES[*i % NAMES.len()]);
                    let tmp = r.put(&pages, &format!(".{name}.tegg-tmp"), &body(*i, *v, "Mac"));
                    r.mv(&tmp, &pages, &name);
                    r.trash(&id);
                    self.ids.insert(tmp);
                }
            }
            Op::MacRename(i, v) => {
                if let (Some(id), Some(pages)) = (r.id_at(f, &path_of(*i)), r.id_at(f, "Pages")) {
                    let to = format!("{} {v}.md", NAMES[*i % NAMES.len()]);
                    if r.id_at(f, &format!("Pages/{to}")).is_none() {
                        let b = r.bytes(&id);
                        self.ids.insert(r.put(&pages, &to, &b));
                        r.trash(&id);
                    }
                }
            }
            Op::DriveDuplicate(i, v) => {
                if let (Some(_), Some(pages)) = (r.id_at(f, &path_of(*i)), r.id_at(f, "Pages")) {
                    self.ids.insert(r.put(&pages, &format!("{}.md", NAMES[*i % NAMES.len()]), &body(*i, *v, "duplikát")));
                }
            }
            Op::Run | Op::CutRun(_) => {}
        }
    }
    fn everything_kept(&self) -> BTreeSet<Vec<u8>> {
        let mut all: BTreeSet<Vec<u8>> = local_tree(&self.root).into_values().collect();
        all.extend(self.remote.tree(&self.folder).into_values().flatten());
        all.extend(self.remote.trashed_bytes());
        for id in &self.ids {
            all.extend(self.remote.revision_bytes(id));
        }
        for p in self.remote.tree(&self.folder).keys() {
            for id in self.remote.ids_at(&self.folder, p) {
                all.extend(self.remote.revision_bytes(&id));
            }
        }
        all
    }
}

/// Runs one history; Err(reason) when a property fails.
fn check(ops: &[Op], transfers: usize) -> Result<(), String> {
    let mut w = world(transfers)?;
    let mut seen: BTreeSet<Vec<u8>> = BTreeSet::new();
    let (mut rec_id, mut rec_path) = (BTreeMap::new(), BTreeMap::new());
    w.observe_records(&mut rec_id, &mut rec_path);
    for (n, op) in ops.iter().enumerate() {
        w.apply(op);
        let cut = match op {
            Op::Run => None,
            Op::CutRun(k) => Some(*k),
            _ => continue,
        };
        // (1) contents when an uncut run starts (D-2789).
        if cut.is_none() {
            seen.extend(local_tree(&w.root).into_values());
            seen.extend(w.remote.tree(&w.folder).into_values().flatten());
        }
        // (2) what changed since its own sync record, on either side (D-2789).
        let changed = w.changed_since_record(&rec_id, &rec_path);
        if let Some(k) = cut {
            w.remote.fail_from(k, RemoteError::Offline);
        }
        let r = w.engine.run(&w.vault, RunMode::Full);
        w.remote.heal();
        if cut.is_none() && r.outcome != RunOutcome::Settled {
            return Err(format!("step {n}: an uncut run doesn't settle: {:?}", r.outcome));
        }
        let mut live: BTreeSet<Vec<u8>> = local_tree(&w.root).into_values().collect();
        live.extend(w.drive_live());
        for b in &changed {
            if !live.contains(b) {
                return Err(format!("step {n}: a file changed since its last sync was deleted: {:?}", String::from_utf8_lossy(b)));
            }
        }
        w.observe_records(&mut rec_id, &mut rec_path);
    }
    // The last run is uncut: its start counts for (1).
    seen.extend(local_tree(&w.root).into_values());
    seen.extend(w.remote.tree(&w.folder).into_values().flatten());
    let r = w.engine.run(&w.vault, RunMode::Full);
    if r.outcome != RunOutcome::Settled {
        return Err(format!("the last run doesn't settle: {:?}", r.outcome));
    }
    let kept = w.everything_kept();
    for b in &seen {
        if !kept.contains(b) {
            return Err(format!("lost: {:?}", String::from_utf8_lossy(b)));
        }
    }
    let mut l: Vec<Vec<u8>> = local_tree(&w.root).into_iter().filter(|(p, _)| synced(p)).map(|(_, b)| b).collect();
    let mut d = w.drive_live();
    l.sort();
    d.sort();
    if l != d {
        return Err(format!("the sides differ: {} files on the phone, {} on Drive", l.len(), d.len()));
    }
    let drive_paths: BTreeSet<String> = w.remote.tree(&w.folder).into_keys().filter(|p| synced(p)).collect();
    let local_paths: BTreeSet<String> = local_tree(&w.root).into_keys().collect();
    if !drive_paths.is_subset(&local_paths) {
        return Err(format!("Drive paths missing on the phone: {:?}", drive_paths.difference(&local_paths).collect::<Vec<_>>()));
    }
    w.remote.clear_log();
    let r = w.engine.run(&w.vault, RunMode::Full);
    let x: Vec<_> = w.remote.log().into_iter().filter(|(op, _, _)| XFER.contains(op)).collect();
    if r.outcome != RunOutcome::Settled || !x.is_empty() {
        return Err(format!("one more run makes transfers: {x:?}"));
    }
    Ok(())
}

fn shrink(mut ops: Vec<Op>, transfers: usize) -> Vec<Op> {
    let mut i = 0;
    while i < ops.len() {
        let mut shorter = ops.clone();
        shorter.remove(i);
        if check(&shorter, transfers).is_err() {
            ops = shorter;
        } else {
            i += 1;
        }
    }
    ops
}

#[test]
fn fr_syn_20_ac14_property_nothing_lost_both_sides_agree() {
    let scale: usize = std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1).max(1);
    let extra: u64 = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or_else(|| {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(1)
    });
    let mut failures = Vec::new();
    // D-2813, §24.2 (RT-8 → D-2815): the fixed seed runs with transfers: 1, the fresh seed with 4; a failure with 4 is
    // replayed with 1 to tell an ordering bug from a rule bug.
    for (seed, transfers) in [(FIXED_SEED, 1usize), (extra, 4usize)] {
        println!("seed = {seed}, transfers = {transfers}");
        let mut rng = Rng::new(seed);
        let cases = 100 * scale;
        for case in 0..cases {
            let ops = history(&mut rng);
            if let Err(why) = check(&ops, transfers) {
                let with_one = if transfers == 1 { String::new() } else { format!("\n  replayed with transfers = 1: {:?}", check(&ops, 1)) };
                let short = shrink(ops, transfers);
                failures.push(format!("seed = {seed}, transfers = {transfers}, case {case}: {why}{with_one}\n  shortest history ({} steps): {short:?}", short.len()));
                break;
            }
        }
    }
    assert!(failures.is_empty(), "FR-SYN-20 AC-14 fails:\n{}", failures.join("\n"));
}
