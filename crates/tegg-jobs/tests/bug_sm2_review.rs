//! Regression tests for the QA review of slices SM-2 and SM-3 (qa/reviews/slice-sm2-build.md; FR-FMT-14 AC-28, AC-33).

mod common;
mod convert_setup;

use std::collections::HashSet;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use common::{open_core_with, read_text, run_job, sandbox, write_raw};
use convert_setup::{settle, vault_in};
use tegg_format::nfc;
use tegg_jobs::{JobOp, RetryOutcome, SkipReason};
use tegg_vault::{FileVersion, FsEntry, LocalFs, VaultFs};

struct SimFs {
    inner: LocalFs,
    placeholders: Mutex<HashSet<String>>,
}
impl SimFs {
    fn new(root: &Path) -> Arc<SimFs> {
        Arc::new(SimFs { inner: LocalFs::new(root), placeholders: Mutex::new(HashSet::new()) })
    }
    fn download(&self, path: &str) {
        self.placeholders.lock().unwrap_or_else(|p| p.into_inner()).remove(&nfc(path));
    }
    fn evict(&self, path: &str) {
        self.placeholders.lock().unwrap_or_else(|p| p.into_inner()).insert(nfc(path));
    }
    fn is_ph(&self, path: &str) -> bool {
        self.placeholders.lock().unwrap_or_else(|p| p.into_inner()).contains(&nfc(path))
    }
}
impl VaultFs for SimFs {
    fn list(&self) -> io::Result<Vec<FsEntry>> {
        self.inner.list()
    }
    fn read(&self, path: &str) -> io::Result<(Vec<u8>, FileVersion)> {
        if self.is_ph(path) {
            return Err(io::Error::other("online-only placeholder (sync simulator)"));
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
        Ok(self.is_ph(path) || self.inner.is_placeholder(path)?)
    }
    fn stat(&self, path: &str) -> io::Result<Option<(i128, u64)>> {
        self.inner.stat(path)
    }
}


const V_CLOUDU: &str = "Pages/V cloudu.md";
const TEXT: &str = "Viz [[V cloudu]].\n";

/// A vault whose only note with an old form is online-only.
fn vault() -> Result<(common::Sandbox, PathBuf, Arc<SimFs>, tegg_core::Core), String> {
    let sb = sandbox();
    let root = vault_in(&sb, "new-empty", "Cloud");
    write_raw(&root, V_CLOUDU, TEXT.as_bytes());
    let fs = SimFs::new(&root);
    let core = open_core_with(fs.clone(), &sb.dirs)?;
    fs.evict(V_CLOUDU);
    Ok((sb, root, fs, core))
}

#[test]
fn bug_sm2_fr_fmt_14_ac28_a_vault_with_unread_notes_is_asked_later() {
    let (_sb, _root, fs, core) = vault().expect("setup");
    let first = core.convert_check().expect("check");
    assert!(!first.ask && first.notes == 0, "nothing it can read: {first:?}");
    fs.download(V_CLOUDU);
    settle(&core, &[V_CLOUDU]);
    let then = core.convert_check().expect("check");
    assert!(then.ask && then.notes == 1, "downloaded: now it asks: {then:?}");
}

#[test]
fn bug_sm2_fr_fmt_14_ac33_a_note_outside_the_backup_is_not_converted_by_retry() {
    let (_sb, root, fs, core) = vault().expect("setup");
    write_raw(&root, "Pages/Tady.md", "Viz [[Tady]].\n".as_bytes());
    settle(&core, &["Pages/Tady.md"]);
    let (job, r) = run_job(&core, JobOp::Convert).expect("convert");
    assert!(r.skipped.iter().any(|s| nfc(&s.path) == V_CLOUDU && s.reason == SkipReason::Placeholder), "{r:?}");
    fs.download(V_CLOUDU);
    assert_eq!(core.jobs().retry(job, V_CLOUDU).expect("retry"), RetryOutcome::Skipped(SkipReason::Placeholder));
    assert_eq!(read_text(&root, V_CLOUDU).as_deref(), Some(TEXT));
}
