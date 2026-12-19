//! Two gaps of the `review-switch` job (docs/acceptance/types.md FR-TYP-12 AC-5, AC-6, AC-9; NFR-REL-02): an object it
//! can't read (online-only in iCloud) was left out without a word, and a note that came while the dialog was open kept
//! its old state. On the vault of `ac_review_switch.rs`.

#[macro_use]
mod common;
mod moves_setup;
mod review_setup;
mod tags_setup;

use std::collections::HashSet;
use std::io;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::time::Duration;

use common::{open_core, open_core_with, read_text, run_job, sandbox, write_raw};
use review_setup::*;
use tags_setup::{confirm_when_asked, run_confirmed};
use tegg_core::Core;
use tegg_format::nfc;
use tegg_jobs::{JobId, JobOp, JobPoint, JobReport, Phase, RetryOutcome, SkipReason};
use tegg_vault::{FileVersion, FsEntry, LocalFs, VaultFs};

fn switch(r#type: &str, on: bool) -> JobOp {
    JobOp::ReviewSwitch { r#type: r#type.into(), on }
}

/// LocalFs whose `evicted` paths are online-only: still on disk for the test, never readable for the app.
struct CloudFs {
    inner: LocalFs,
    evicted: Mutex<HashSet<String>>,
}
impl CloudFs {
    fn new(root: &Path) -> Arc<CloudFs> {
        Arc::new(CloudFs { inner: LocalFs::new(root), evicted: Mutex::default() })
    }
    fn evict(&self, path: &str) {
        self.evicted.lock().unwrap().insert(nfc(path));
    }
    fn download(&self, path: &str) {
        self.evicted.lock().unwrap().remove(&nfc(path));
    }
    fn online_only(&self, path: &str) -> bool {
        self.evicted.lock().unwrap().contains(&nfc(path))
    }
}
impl VaultFs for CloudFs {
    fn list(&self) -> io::Result<Vec<FsEntry>> {
        self.inner.list()
    }
    fn read(&self, path: &str) -> io::Result<(Vec<u8>, FileVersion)> {
        if self.online_only(path) {
            return Err(io::Error::other("online-only (test)"));
        }
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> io::Result<Option<FileVersion>> {
        self.inner.version(path)
    }
    fn replace(&self, path: &str, bytes: &[u8]) -> io::Result<FileVersion> {
        self.inner.replace(path, bytes)
    }
    fn create_new(&self, path: &str, bytes: &[u8]) -> io::Result<FileVersion> {
        self.inner.create_new(path, bytes)
    }
    fn rename_no_replace(&self, from: &str, to: &str) -> io::Result<()> {
        self.inner.rename_no_replace(from, to)
    }
    fn create_dir_all(&self, path: &str) -> io::Result<()> {
        self.inner.create_dir_all(path)
    }
    fn remove_file(&self, path: &str) -> io::Result<()> {
        self.inner.remove_file(path)
    }
    fn is_placeholder(&self, path: &str) -> io::Result<bool> {
        Ok(self.online_only(path) || self.inner.is_placeholder(path)?)
    }
    fn stat(&self, path: &str) -> io::Result<Option<(i128, u64)>> {
        self.inner.stat(path)
    }
}

/// Runs the switch with `meanwhile` between its planning and the dialog's answer.
fn with_dialog_open(core: &Core, op: JobOp, meanwhile: impl Fn(&Core) + Send + Sync) -> Result<(JobId, JobReport), String> {
    let (planned, at_point) = std::sync::mpsc::channel();
    core.jobs().set_point_hook(Some(Arc::new(move |_, p: &JobPoint| {
        if matches!(p, JobPoint::AfterPlanning) {
            let _ = planned.send(());
        }
    })));
    let job = core.jobs().start(op).map_err(|e| format!("start: {e:?}"))?;
    at_point.recv_timeout(Duration::from_secs(30)).map_err(|_| "the job never planned")?;
    core.jobs().set_point_hook(None);
    meanwhile(core);
    confirm_when_asked(core, job)?;
    Ok((job, core.jobs().wait(job, Duration::from_secs(30)).ok_or("no report")?))
}

#[test]
fn bug_v0200_fr_typ_12_ac9_an_online_only_object_is_listed_and_can_be_retried() {
    for (key, on, path) in [("schůzka", true, PORADA_T), ("nápad", false, NAPAD_T)] {
        let sb = sandbox();
        let root = types_vault(&sb);
        let fs = CloudFs::new(&root);
        let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
        fs.evict(path);
        let before = read_text(&root, path);
        let (job, report) = ok!(run_confirmed(&core, switch(key, on)), "switch");
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        let skipped: Vec<_> = report.skipped.iter().map(|s| (nfc(&s.path), s.reason.clone())).collect();
        assert_eq!(skipped, [(path.to_string(), SkipReason::Placeholder)], "{key}: listed, with its reason");
        assert_eq!(read_text(&root, path), before, "{key}: not written");
        assert_eq!(ok!(core.jobs().retry(job, path), "Retry online-only"), RetryOutcome::Skipped(SkipReason::Placeholder));
        fs.download(path);
        assert_eq!(ok!(core.jobs().retry(job, path), "Retry once downloaded"), RetryOutcome::Written, "{key}");
        let t = some!(read_text(&root, path), "the note");
        assert_eq!((t.contains("\nreview: reviewed\n"), t.contains("\nreview: ")), (on, on), "{key}: its state follows the switch:\n{t}");
        let (_, u) = ok!(run_job(&core, JobOp::Undo { job }), "Undo");
        assert_eq!(u.phase, Phase::Done, "{u:?}");
        assert_eq!(read_text(&root, path), before, "{key}: Undo takes the retried note back too");
    }
}

#[test]
fn bug_v0200_fr_typ_12_ac9_a_note_online_only_since_before_the_vault_opened_is_listed() {
    let sb = sandbox();
    let root = types_vault(&sb);
    // Its type can't be read, so the type's folder decides; a note of another type there is left alone by Retry.
    let page = "Schůzky/Stránka.md";
    write_raw(&root, page, object(94, "page", "Stránka", "").as_bytes());
    let fs = CloudFs::new(&root);
    fs.evict(PORADA_T);
    fs.evict(page);
    let core = ok!(open_core_with(fs.clone(), &sb.dirs), "open");
    let (job, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "switch");
    let mut skipped: Vec<_> = report.skipped.iter().map(|s| (nfc(&s.path), s.reason.clone())).collect();
    skipped.sort_by(|a, b| a.0.cmp(&b.0));
    assert_eq!(skipped, [PORADA_T, page].map(|p| (p.to_string(), SkipReason::Placeholder)), "{report:?}");
    fs.download(PORADA_T);
    fs.download(page);
    assert_eq!(ok!(core.jobs().retry(job, PORADA_T), "Retry"), RetryOutcome::Written);
    assert!(some!(read_text(&root, PORADA_T), "the note").contains("\nreview: reviewed\n"));
    let before = read_text(&root, page);
    assert_eq!(ok!(core.jobs().retry(job, page), "Retry of the Page"), RetryOutcome::Unchanged);
    assert_eq!(read_text(&root, page), before, "a Page has no review state");
}

#[test]
fn bug_v0200_fr_typ_12_ac9_a_note_behind_an_icloud_stub_waits_for_its_download() {
    let sb = sandbox();
    let root = types_vault(&sb);
    let stub = root.join("Schůzky/.2026-10-07 Porada.md.icloud");
    std::fs::rename(root.join(PORADA_T), &stub).expect("setup: the stub");
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (job, report) = ok!(run_confirmed(&core, switch("schůzka", true)), "switch");
    assert_eq!(report.skipped.iter().map(|s| (nfc(&s.path), s.reason.clone())).collect::<Vec<_>>(), [(PORADA_T.to_string(), SkipReason::Placeholder)]);
    assert_eq!(ok!(core.jobs().retry(job, PORADA_T), "Retry too early"), RetryOutcome::Skipped(SkipReason::Placeholder));
    std::fs::rename(&stub, root.join(PORADA_T)).expect("setup: downloaded");
    assert_eq!(ok!(core.jobs().retry(job, PORADA_T), "Retry"), RetryOutcome::Written);
}

#[test]
fn bug_v0200_fr_typ_12_ac5_ac6_notes_that_came_while_the_dialog_was_open_follow_the_switch() {
    for (key, on, dir, yml) in [("schůzka", true, "Schůzky", SCHUZKA_YML), ("nápad", false, "Nápady", NAPAD_YML)] {
        let sb = sandbox();
        let root = types_vault(&sb);
        let core = ok!(open_core(&root, &sb.dirs, false), "open");
        let text = object(93, key, "Mezitím", if on { "" } else { "review: unreviewed\n" });
        let path = format!("{dir}/Mezitím.md");
        // Another program changes a planned note meanwhile: still skipped, and listed once (AC-9).
        let planned = if on { PORADA_T } else { NAPAD_T };
        let other = format!("{}Dopsáno jinde.\n", ty(planned));
        let (job, report) = ok!(
            with_dialog_open(&core, switch(key, on), |c| {
                let at = c.create_note(dir, "Mezitím", text.as_bytes()).expect("setup: create");
                assert_eq!(nfc(&at), nfc(&path), "setup: its path");
                write_raw(&root, planned, other.as_bytes());
            }),
            "switch"
        );
        assert_eq!(report.phase, Phase::Done, "{report:?}");
        let skipped: Vec<_> = report.skipped.iter().map(|s| (nfc(&s.path), s.reason.clone())).collect();
        assert_eq!(skipped, [(planned.to_string(), SkipReason::Changed)], "{key}: the changed note, once");
        assert_eq!(read_text(&root, planned), Some(other.clone()), "{key}: the other program's text stays");
        assert!(report.written.iter().any(|p| nfc(p) == nfc(&path)), "{key}: the new note is in the report: {report:?}");
        let t = some!(read_text(&root, &path), "the new note");
        assert_eq!((t.contains("\nreview: reviewed\n"), t.contains("\nreview: ")), (on, on), "{key}: the new note follows the switch:\n{t}");
        let (_, u) = ok!(run_job(&core, JobOp::Undo { job }), "Undo");
        assert_eq!(u.phase, Phase::Done, "{u:?}");
        assert_eq!(read_text(&root, &path), Some(text), "{key}: Undo restores it too");
        assert_eq!(read_text(&root, yml), Some(ty(yml)), "{key}: and the type file");
    }
}
