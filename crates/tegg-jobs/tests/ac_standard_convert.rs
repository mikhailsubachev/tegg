//! Slice SM-3, L4: converting a vault to standard Markdown (docs/acceptance/standard-markdown-writing.md FR-FMT-14 AC-19
//! (the conversion's part), AC-28, AC-29, AC-31…AC-35; docs/contracts/standard-markdown-writing.md §5; D-3193…D-3208) on
//! the fixture tests/fixtures/vaults/standard-convert/ with the real `@tegg/doc` engine. The expected bytes are
//! standard-convert-expected/, written by hand. Written from the ACs and the contract only (D-61).
//!
//! Readings (reported): `ConvertCheck.notes` leaves the templates out and `total` of `job:progress` is both together, the
//! files that change; the two reasons of `Not converted` are `SkipReason::as_str()` `invalidHeader` and `damagedHeader`;
//! the backup's label key is `backups.label.vaultConvert`, without arguments. AC-35's crash cycles: three points at push,
//! every point with `QA_PROPERTY_SCALE` ≥ 100 (nightly).

#[macro_use]
mod common;
mod convert_setup;
mod tags_setup;

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::mpsc::RecvTimeoutError;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use common::{open_core, open_core_with, read_text, run_job, sandbox, snapshot, temp_files, transformer, write_raw};
use convert_setup::*;
use tags_setup::{manifest, read_only_backups, run_confirmed, writable_again, zip_entries, zip_name, zips, FirstWriteFs};
use tegg_core::{ConvertCheck, Core, CoreEvent};
use tegg_format::nfc;
use tegg_jobs::{JobKind, JobOp, JobPoint, JobReport, Phase, RetryOutcome, SkipReason, Transformed, Transformer};

const ALL: ConvertCheck = ConvertCheck { notes: NOTES, templates: TEMPLATES, ask: true };
const NOTHING: ConvertCheck = ConvertCheck { notes: 0, templates: 0, ask: false };

/// The vault's bytes after a whole conversion of `before`.
fn converted(before: &BTreeMap<String, String>) -> BTreeMap<String, String> {
    let mut all = before.clone();
    all.extend(expected());
    all
}
fn names(v: &[String]) -> BTreeSet<String> {
    v.iter().map(|p| nfc(p)).collect()
}
/// `Not converted`: path and reason, without files changed meanwhile.
fn left_out(r: &JobReport) -> BTreeMap<String, &'static str> {
    r.skipped.iter().filter(|s| s.reason != SkipReason::Changed).map(|s| (nfc(&s.path), s.reason.as_str())).collect()
}
fn convert(core: &Core) -> Result<JobReport, String> {
    run_job(core, JobOp::Convert).map(|(_, r)| r)
}

// ------------------------------------------------------------------------------------------------ AC-28, AC-29

#[test]
fn fr_fmt_14_ac28_conversion_is_offered_once() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = snapshot(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    assert_eq!(ok!(core.convert_check(), "convert_check"), ALL, "the files that would change, and the question");
    assert_eq!(ok!(core.convert_check(), "convert_check again"), ALL, "unanswered, it is still asked");
    assert_eq!(snapshot(&root), before, "the check writes no vault file");
    assert_eq!(zips(&sb.dirs), Vec::<std::path::PathBuf>::new(), "and makes no backup");
    ok!(core.convert_dismiss(), "Not now");
    assert_eq!(ok!(core.convert_check(), "after Not now"), ConvertCheck { ask: false, ..ALL }, "the count stays, the question doesn't come back");
    assert_eq!(snapshot(&root), before, "`Not now` writes no vault file either");
}

#[test]
fn fr_fmt_14_ac29_no_question_when_not_needed() {
    // The answer is this Mac's (FR-STO-07): it survives a restart, and another Mac is asked.
    let (mac, other) = (sandbox(), sandbox());
    let root = convert_vault(&mac);
    let core = ok!(open_core(&root, &mac.dirs, false), "open");
    ok!(core.convert_dismiss(), "Not now");
    drop(core);
    let core = ok!(open_core(&root, &mac.dirs, false), "the next start");
    assert_eq!(ok!(core.convert_check(), "convert_check"), ConvertCheck { ask: false, ..ALL }, "not asked again after a restart");
    let second = ok!(open_core(&root, &other.dirs, false), "another Mac");
    assert_eq!(ok!(second.convert_check(), "convert_check"), ALL, "the other Mac hasn't answered");
    // The other Mac converts; a third one that opens the result isn't asked.
    let r = ok!(convert(&second), "vault-convert");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let third = sandbox();
    let core = ok!(open_core(&root, &third.dirs, false), "a third Mac");
    assert_eq!(ok!(core.convert_check(), "convert_check"), NOTHING, "a converted vault");
}

#[test]
fn fr_fmt_14_ac29_a_vault_with_nothing_to_convert_counts_as_asked() {
    let sb = sandbox();
    let root = vault_in(&sb, "new-empty", "Nový");
    let core = ok!(open_core(&root, &sb.dirs, false), "a new vault");
    assert_eq!(ok!(core.convert_check(), "convert_check"), NOTHING, "nothing to convert, no question");
    write_raw(&root, "Pages/Z Obsidianu.md", "Viz [[Z Obsidianu]].\n".as_bytes());
    settle(&core, &["Pages/Z Obsidianu.md"]);
    assert_eq!(ok!(core.convert_check(), "convert_check"), ConvertCheck { notes: 1, templates: 0, ask: false }, "an old form that arrives later is counted but not asked about (contract §5)");
}

// ------------------------------------------------------------------------------------------------ AC-31, AC-32, AC-19

#[test]
fn fr_fmt_14_ac31_conversion_scope() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = bytes_of(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let r = ok!(convert(&core), "vault-convert");
    assert_eq!((r.phase, r.kind), (Phase::Done, JobKind::VaultConvert), "{r:?}");
    let wrong = differ(&bytes_of(&root), &converted(&before));
    assert!(wrong.is_empty(), "every note and template in SM3 and SM4, every other file untouched:\n{}", wrong.join("\n"));
    assert_eq!(names(&r.written), expected().into_keys().collect(), "the report names the files written");
    assert_eq!(left_out(&r), BTreeMap::from([(ROZBITA.to_string(), "invalidHeader"), (SPOJENA.to_string(), "damagedHeader"), (NADPIS.to_string(), "damagedHeader")]), "Not converted, with the reason (D-3208)");
}

#[test]
fn fr_fmt_14_ac32_conversion_keeps_every_meaning() {
    for name in ["standard-convert", "standard-old"] {
        let sb = sandbox();
        let root = vault_in(&sb, name, "Převod");
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let words = ["lístky", "záhon", "čajovna", "jízdenky", "postupu", "láhev", "historie", "smlouva", "spider", "cestování", "duna"];
        let before = ok!(facts(&core, &root, &words), "facts before");
        let old = bytes_of(&root);
        let r = ok!(convert(&core), "vault-convert");
        assert_eq!(r.phase, Phase::Done, "{r:?}");
        assert!(core.wait_idle(Duration::from_secs(60)), "idle");
        assert_ne!(bytes_of(&root), old, "{name}: notes were written");
        let wrong = facts_differ(&before, &ok!(facts(&core, &root, &words), "facts after"));
        assert!(wrong.is_empty(), "{name}: {} facts differ (`modified` is one of the properties, D-3197):\n{}", wrong.len(), wrong.join("\n"));
        assert_eq!(ok!(core.convert_check(), "convert_check"), NOTHING, "{name}: a second run finds nothing");
        // A new index of the converted files reads the same (AR-01).
        let fresh = sandbox();
        let again = ok!(open_core(&root, &fresh.dirs, false), "open with a new index");
        let wrong = facts_differ(&before, &ok!(facts(&again, &root, &words), "facts of a new index"));
        assert!(wrong.is_empty(), "{name}, a new index:\n{}", wrong.join("\n"));
    }
}

#[test]
fn fr_fmt_14_ac32_random_vaults_keep_every_meaning() {
    let scale: usize = std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
    let random = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or_else(|| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(7, |d| d.subsec_nanos() | 1));
    let rounds = if scale >= 100 { 25 } else { 1 };
    let words = ["nadpis", "text", "kořen", "řeka", "smlouva", "záhon", "jiný", "větev", "výlet", "hotovo"];
    for seed in [20_261_213u32, random] {
        println!("seed = {seed}");
        let mut r = Rng(seed.max(1));
        for round in 0..rounds {
            let sb = sandbox();
            let root = sb.base.join("Náhodný");
            let paths = random_vault(&root, &mut r, 45);
            let old = bytes_of(&root);
            let core = ok!(open_core(&root, &sb.dirs, false), "open");
            let before = ok!(facts(&core, &root, &words), "facts before");
            let check = ok!(core.convert_check(), "convert_check");
            let report = ok!(convert(&core), "vault-convert");
            let at = format!("seed = {seed}, round {round}");
            assert_eq!(report.phase, Phase::Done, "{at}: {report:?}");
            assert_eq!((report.written.len(), check.ask), (check.notes + check.templates, true), "{at}: the check counts the files the job writes");
            assert!(report.written.len() >= paths.len(), "{at}: every note had an old header: {report:?}");
            assert!(core.wait_idle(Duration::from_secs(60)), "{at}: idle");
            let wrong = facts_differ(&before, &ok!(facts(&core, &root, &words), "facts after"));
            assert!(wrong.is_empty(), "{at}: {}", wrong.join("\n"));
            let now = bytes_of(&root);
            for p in &paths {
                assert_eq!(header_fault(&now[p]), None, "{at}: {p}\n{}", now[p]);
            }
            let touched: BTreeSet<String> = now.iter().filter(|(k, v)| old.get(*k) != Some(*v)).map(|(k, _)| k.clone()).collect();
            assert_eq!(touched, names(&report.written), "{at}: exactly the files in the report");
            assert_eq!(ok!(core.convert_check(), "convert_check"), NOTHING, "{at}: a second run finds nothing");
        }
    }
}

#[test]
fn fr_fmt_14_ac19_a_link_is_converted_once_its_note_exists() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let r = ok!(convert(&core), "vault-convert");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let first = read_text(&root, ZAHRADA).unwrap_or_default();
    assert!(first.contains("Nezapsáno: [[Ještě nenapsáno]]. V koši: [[Starý plán]]."), "links without a target stay: {first}");
    write_raw(&root, "Tasks/Ještě nenapsáno.md", "Už ano.\n".as_bytes());
    settle(&core, &["Tasks/Ještě nenapsáno.md"]);
    assert_eq!(read_text(&root, ZAHRADA), Some(first.clone()), "the note's arrival changes nothing");
    let r = ok!(convert(&core), "a second conversion");
    assert_eq!(names(&r.written), BTreeSet::from([ZAHRADA.to_string()]), "{r:?}");
    assert_eq!(read_text(&root, ZAHRADA), Some(first.replace("[[Ještě nenapsáno]]", "[Ještě nenapsáno](../Tasks/Ještě%20nenapsáno.md)")), "only that link");
}

// ------------------------------------------------------------------------------------------------ AC-33

#[test]
fn fr_fmt_14_ac33_backup_before_conversion() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = bytes_of(&root);
    let fs = FirstWriteFs::new(&root, &sb.dirs);
    let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
    // The zip as it is when the first note is about to be written.
    let (dirs, at_first) = (sb.dirs.clone(), Arc::new(Mutex::new(None)));
    let slot = at_first.clone();
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::TempWritten { .. }) {
            slot.lock().unwrap_or_else(|e| e.into_inner()).get_or_insert_with(|| zips(&dirs).first().map(|z| zip_entries(z)).unwrap_or_default());
        }
    })));
    let r = ok!(convert(&core), "vault-convert");
    core.jobs().set_point_hook(None);
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert_eq!(fs.zip_before_first_write(), Some(true), "the zip exists before the first write");
    let held: BTreeMap<String, String> = at_first.lock().unwrap_or_else(|e| e.into_inner()).take().unwrap_or_default().into_iter().filter(|(n, _)| n != "tegg-backup.json").map(|(n, b)| (n, String::from_utf8_lossy(&b).into_owned())).collect();
    let want: BTreeMap<String, String> = before.iter().filter(|(k, _)| k.ends_with(".md") || k.starts_with(".tegg/")).map(|(k, v)| (k.clone(), v.clone())).collect();
    assert!(differ(&held, &want).is_empty(), "and is complete, every file with its old bytes:\n{}", differ(&held, &want).join("\n"));
    let z = zips(&sb.dirs);
    assert_eq!(z.len(), 1, "one zip: {z:?}");
    assert!(zip_name(&z[0]).ends_with("-vault-convert.zip"), "{}", zip_name(&z[0]));
    let m = some!(manifest(&z[0]), "its tegg-backup.json");
    assert_eq!((m["kind"].as_str(), m["keep"].as_bool(), m["label"]["key"].as_str()), (Some("vault-convert"), Some(true), Some("backups.label.vaultConvert")), "kept until the owner deletes it (D-3199): {m}");
    let listed = core.backups();
    assert_eq!(listed.iter().map(|b| (b.name.clone(), b.label.key.clone())).collect::<Vec<_>>(), vec![(zip_name(&z[0]), "backups.label.vaultConvert".to_string())], "listed in Settings › Backups");
    // Restoring gives the exact old bytes.
    std::thread::sleep(Duration::from_millis(1100)); // the zip names hold the UTC second
    let (_, r) = ok!(run_confirmed(&core, JobOp::Restore { name: zip_name(&z[0]) }), "restore");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let wrong = differ(&bytes_of(&root), &before);
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn fr_fmt_14_ac33_without_a_backup_nothing_is_converted() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    read_only_backups(&sb.dirs);
    let r = convert(&core);
    writable_again(&sb.dirs);
    let r = ok!(r, "vault-convert");
    assert_eq!(r.phase, Phase::Failed, "{r:?}");
    assert!(r.error.as_deref().unwrap_or_default().contains("BackupFailed"), "{r:?}");
    assert_eq!(snapshot(&root), before, "the vault is byte-identical");
}

#[test]
fn fr_fmt_14_ac33_rotation_keeps_the_conversions_backup() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let r = ok!(convert(&core), "vault-convert");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let zip = some!(zips(&sb.dirs).into_iter().next(), "the conversion's zip");
    // Made the oldest, with 10 others.
    let dir = some!(zip.parent().map(Path::to_path_buf), "the backup folder");
    let kept = "20200101-000000-vault-convert.zip".to_string();
    std::fs::rename(&zip, dir.join(&kept)).expect("setup: an old name");
    for i in 1..=10 {
        std::fs::write(dir.join(format!("20200201-0000{i:02}-tag-rename.zip")), b"PK\x05\x06\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0\0").expect("setup: old zip");
    }
    let (_, r) = ok!(run_confirmed(&core, JobOp::TagRename { from: "čaj".into(), to: "čaje".into() }), "a later job with a backup");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let names: Vec<String> = zips(&sb.dirs).iter().map(|p| zip_name(p)).collect();
    assert!(names.contains(&kept), "rotation doesn't delete it: {names:?}");
    assert_eq!(names.len(), 11, "and doesn't count it: the newest 10 others stay: {names:?}");
    assert!(!names.contains(&"20200201-000001-tag-rename.zip".to_string()), "the oldest other one goes: {names:?}");
}

// ------------------------------------------------------------------------------------------------ AC-34

#[test]
fn fr_fmt_14_ac34_conversion_never_overwrites_edits() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = bytes_of(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    // Another program writes Cesta between the job's read and its write.
    let external = format!("{}\nCizí řádek.\n", before[CESTA]);
    let (file, text, once) = (root.join(CESTA), external.clone(), AtomicBool::new(false));
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { path } if nfc(path) == CESTA) && !once.swap(true, Ordering::SeqCst) {
            std::fs::write(&file, &text).expect("setup: another program writes");
        }
    })));
    let (job, r) = ok!(run_job(&core, JobOp::Convert), "vault-convert");
    core.jobs().set_point_hook(None);
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert!(r.skipped.iter().any(|s| nfc(&s.path) == CESTA && s.reason == SkipReason::Changed), "Cesta is listed as changed: {r:?}");
    let mut want = converted(&before);
    want.insert(CESTA.into(), external);
    let wrong = differ(&bytes_of(&root), &want);
    assert!(wrong.is_empty(), "the other program's bytes stay, every other note is converted:\n{}", wrong.join("\n"));
    settle(&core, &[CESTA]);
    assert_eq!(ok!(core.jobs().retry(job, CESTA), "Retry"), RetryOutcome::Written, "Retry converts the note as it is now");
    assert_eq!(read_text(&root, CESTA), Some(format!("{}\nCizí řádek.\n", expected()[CESTA])), "with the other program's line");
}

#[test]
fn fr_fmt_14_ac34_an_open_note_is_converted_through_its_editor() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = bytes_of(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (disk, base) = ok!(core.read_note(CESTA, std::time::SystemTime::now()), "read Cesta");
    let live = format!("{}\nNeuložený text u [[Čajovna]].\n", String::from_utf8_lossy(&disk));
    core.jobs().editor_open(CESTA);
    let events = core.events();
    let job = ok!(core.jobs().start(JobOp::Convert), "vault-convert");
    let engine = ok!(transformer(), "the @tegg/doc engine");
    let deadline = Instant::now() + Duration::from_secs(30);
    let mut saved = false;
    while Instant::now() < deadline && !saved {
        match events.recv_timeout(Duration::from_millis(200)) {
            Ok(CoreEvent::JobTransform { source, ops, live: true, .. }) if nfc(&source) == CESTA => {
                let Transformed::Bytes(bytes, _) = ok!(engine.transform(CESTA, live.as_bytes(), &ops), "the live text") else {
                    assert!(false, "the live text is converted");
                    unreachable!()
                };
                ok!(core.write_note(CESTA, &bytes, Some(&base)), "the editor's autosave");
                saved = true;
            }
            Ok(_) | Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }
    }
    assert!(saved, "the job sends Cesta's conversion to its editor (ms4-jobs §9)");
    let r = some!(core.jobs().wait(job, Duration::from_secs(60)), "report");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    assert!(names(&r.written).contains(CESTA), "counted when the editor's save lands: {r:?}");
    let mut want = converted(&before);
    want.insert(CESTA.into(), format!("{}\nNeuložený text u [Čajovna](./Čajovna.md).\n", expected()[CESTA]));
    let wrong = differ(&bytes_of(&root), &want);
    assert!(wrong.is_empty(), "the unsaved text is kept:\n{}", wrong.join("\n"));
}

// ------------------------------------------------------------------------------------------------ AC-35

#[test]
fn fr_fmt_14_ac35_progress_counts_the_notes_that_change() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let rx = core.events();
    let (job, r) = ok!(run_job(&core, JobOp::Convert), "vault-convert");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let mut events = Vec::new();
    while let Ok(e) = rx.recv_timeout(Duration::from_millis(200)) {
        if let CoreEvent::JobProgress(p) = e {
            if p.job == job {
                events.push(p);
            }
        }
    }
    assert!(events.iter().all(|p| p.kind == JobKind::VaultConvert), "kind vault-convert");
    assert!(events.iter().all(|p| p.phase != Phase::Confirm), "the dialog was the confirmation: the job doesn't wait for another");
    let writing: Vec<(usize, usize)> = events.iter().filter(|p| p.phase == Phase::Writing).map(|p| (p.done, p.total)).collect();
    assert!(!writing.is_empty() && writing.iter().all(|w| w.1 == NOTES + TEMPLATES), "`of <n>` is the number the question named: {writing:?}");
    assert!(writing.windows(2).all(|w| w[1].0 >= w[0].0), "done never decreases: {writing:?}");
    let last = some!(events.last(), "a final event");
    assert_eq!((last.phase, last.counts.map(|c| c.written)), (Phase::Done, Some(NOTES + TEMPLATES)), "`Converted <n> notes`");
}

/// Every file is whole, in its old or its new form; returns how many of the files to convert are still old.
fn whole_or_left(root: &Path, before: &BTreeMap<String, String>) -> Result<usize, String> {
    let (now, new) = (bytes_of(root), converted(before));
    let mut left = 0;
    for (p, old) in before {
        match now.get(p) {
            Some(t) if t == old => left += usize::from(new[p] != *old),
            Some(t) if *t == new[p] => {}
            t => return Err(format!("{p} is neither: {t:?}")),
        }
    }
    let temp = temp_files(root);
    let extra: Vec<&String> = now.keys().filter(|k| !before.contains_key(*k) && !temp.contains(k)).collect();
    if extra.is_empty() { Ok(left) } else { Err(format!("new files: {extra:?}")) }
}

#[test]
fn fr_fmt_14_ac35_cancel_leaves_whole_notes() {
    let sb = sandbox();
    let root = convert_vault(&sb);
    let before = bytes_of(&root);
    let core = Arc::new(ok!(open_core(&root, &sb.dirs, false), "open"));
    let reads = AtomicUsize::new(0);
    let (reached_tx, reached) = std::sync::mpsc::channel::<u64>();
    let (go, wait) = std::sync::mpsc::channel::<()>();
    let (reached_tx, wait) = (Mutex::new(reached_tx), Mutex::new(wait));
    core.jobs().set_point_hook(Some(Arc::new(move |job, p: &JobPoint| {
        if matches!(p, JobPoint::AfterRead { .. }) && reads.fetch_add(1, Ordering::SeqCst) == 4 {
            let _ = reached_tx.lock().map(|t| t.send(job));
            let _ = wait.lock().map(|w| w.recv_timeout(Duration::from_secs(10)));
        }
    })));
    let job = ok!(core.jobs().start(JobOp::Convert), "vault-convert");
    assert_eq!(reached.recv_timeout(Duration::from_secs(30)).ok(), Some(job), "the job reads its fifth file");
    ok!(core.jobs().cancel(job), "Cancel while it writes");
    let _ = go.send(());
    let r = some!(core.jobs().wait(job, Duration::from_secs(10)), "report");
    core.jobs().set_point_hook(None);
    assert_eq!(r.phase, Phase::Cancelled, "{r:?}");
    let left = ok!(whole_or_left(&root, &before), "each note is whole");
    assert!((NOTES + TEMPLATES - 5..NOTES + TEMPLATES).contains(&left), "it stops at once, what is written stays: {left} left");
    assert!(core.wait_idle(Duration::from_secs(30)), "idle");
    let c = ok!(core.convert_check(), "convert_check");
    assert_eq!((c.notes + c.templates, c.ask), (left, false), "the rest is still offered by the command, without a question");
    drop(core);
    let core = ok!(open_core(&root, &sb.dirs, false), "the next start");
    assert!(!ok!(core.convert_check(), "convert_check").ask, "after Cancel it doesn't ask again");
    let r = ok!(convert(&core), "Convert later");
    assert_eq!((r.phase, r.written.len()), (Phase::Done, left), "{r:?}");
    let wrong = differ(&bytes_of(&root), &converted(&before));
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}

#[test]
fn fr_fmt_14_ac35_stopped_conversion_leaves_whole_notes() {
    let scale: usize = std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
    let points: Vec<usize> = if scale >= 100 { (1..=2 * (NOTES + TEMPLATES)).collect() } else { vec![1, 8, 15] };
    for at in points {
        let sb = sandbox();
        let root = convert_vault(&sb);
        let before = bytes_of(&root);
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let (n, killed) = (AtomicUsize::new(0), Arc::new(AtomicBool::new(false)));
        let k = killed.clone();
        core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
            if matches!(p, JobPoint::AfterRead { .. } | JobPoint::TempWritten { .. }) && n.fetch_add(1, Ordering::SeqCst) + 1 == at {
                k.store(true, Ordering::SeqCst);
                panic!("simulated kill at point {at}");
            }
        })));
        ok!(core.jobs().start(JobOp::Convert), "vault-convert");
        assert!(common::wait_until(Duration::from_secs(30), || killed.load(Ordering::SeqCst)), "point {at}: the job reaches it");
        std::thread::sleep(Duration::from_millis(300));
        drop(core);
        let core = ok!(open_core(&root, &sb.dirs, false), "the next start");
        assert_eq!(core.jobs().interrupted(), vec![], "point {at}: no journal and no banner (D-3207)");
        let left = ok!(whole_or_left(&root, &before), format!("point {at}: each note is whole"));
        let c = ok!(core.convert_check(), "convert_check");
        assert_eq!((c.notes + c.templates, c.ask), (left, true), "point {at}: it asks again, with the notes that are left");
        std::thread::sleep(Duration::from_millis(1100)); // the zip names hold the UTC second
        let r = ok!(convert(&core), "Convert again");
        assert_eq!((r.phase, r.written.len()), (Phase::Done, left), "point {at}: {r:?}");
        let wrong = differ(&bytes_of(&root), &converted(&before));
        assert!(wrong.is_empty(), "point {at}: {}", wrong.join("\n"));
        let keep: Vec<Option<bool>> = zips(&sb.dirs).iter().map(|z| manifest(z).and_then(|m| m["keep"].as_bool())).collect();
        assert_eq!(keep, vec![Some(true); 2], "point {at}: the second run made its own kept backup");
        assert!(!ok!(core.convert_check(), "convert_check").ask, "point {at}: finished, no more questions");
    }
}
