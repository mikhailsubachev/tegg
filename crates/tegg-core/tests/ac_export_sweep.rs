//! Slice EX-P AC tests at the core (L4): docs/acceptance/export.md FR-EXP-02 AC-19 "Made files don't pile up", the decision
//! which of the made files go: `tegg_core::export::sweep(folder, older_than, now)` (docs/contracts/android-export.md §2).
//! That each export on the phone calls it first, with one day, is in the shell (`#[cfg(mobile)]`), which no host test runs.
//! Written from the AC and the contract only (D-61). Synthetic data in temporary directories only; `now` is given, and the
//! folders' times are set or `now` is moved, so nothing depends on the clock.

mod common;

use std::fs::{self, File};
use std::io;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use common::{sandbox, Sandbox};
#[allow(unused_imports)]
use fallback::sweep;

/// The stand-in until `tegg_core::export::sweep` exists: every call fails its test (TS-I1). The glob in [`swept`] takes
/// the real one as soon as there is one.
mod fallback {
    #[allow(dead_code)]
    pub fn sweep(_folder: &std::path::Path, _older_than: std::time::Duration, _now: std::time::SystemTime) -> std::io::Result<usize> {
        assert!(false, "tegg_core::export::sweep is missing (android-export §2)");
        Ok(usize::MAX)
    }
}
fn swept(folder: &Path, older_than: Duration, now: SystemTime) -> io::Result<usize> {
    #[allow(unused_imports)]
    use tegg_core::export::*;
    sweep(folder, older_than, now)
}

const DAY: Duration = Duration::from_secs(24 * 60 * 60);
const SECOND: Duration = Duration::from_secs(1);

/// `<sandbox>/cache/export`, as on the phone: `<n>/<name>`.
fn setup() -> (Sandbox, PathBuf) {
    let sb = sandbox();
    let folder = sb.base.join("cache/export");
    fs::create_dir_all(&folder).expect("setup: export");
    (sb, folder)
}
fn now() -> SystemTime {
    // 2026-12-28T09:00:00Z
    SystemTime::UNIX_EPOCH + Duration::from_secs(1_798_448_400)
}
fn made(folder: &Path, n: &str, name: &str, at: SystemTime) -> PathBuf {
    let dir = folder.join(n);
    fs::create_dir_all(&dir).expect("setup: folder");
    fs::write(dir.join(name), "Příliš žluťoučký kůň\n").expect("setup: file");
    age(&dir, at);
    dir
}
/// Sets the modification time of a file or folder.
fn age(p: &Path, at: SystemTime) {
    File::open(p).and_then(|f| f.set_modified(at)).expect("setup: modification time");
    assert_eq!(fs::metadata(p).and_then(|m| m.modified()).expect("setup: time"), at, "setup: the time is set");
}
fn names(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = fs::read_dir(dir).expect("setup: read folder").map(|e| e.expect("entry").file_name().to_string_lossy().into_owned()).collect();
    v.sort();
    v
}

#[test]
fn fr_exp_02_ac19_made_files_older_than_a_day_are_removed() {
    let (_sb, folder) = setup();
    made(&folder, "1", "Plán zahrady.zip", now() - 30 * DAY);
    made(&folder, "2", "Plán zahrady.pdf", now() - DAY - SECOND);
    made(&folder, "3", "Plán zahrady.txt", now() - DAY + SECOND);
    made(&folder, "4", "Jen text.md", now());
    assert_eq!(swept(&folder, DAY, now()).expect("it succeeds"), 2, "it says how many it removed");
    assert_eq!(names(&folder), ["3", "4"], "those older than a day are gone, the others stay");
    assert_eq!(names(&folder.join("3")), ["Plán zahrady.txt"], "with their file");
    assert_eq!(swept(&folder, DAY, now()).expect("it succeeds again"), 0, "the next time there is nothing to remove");
    assert_eq!(names(&folder), ["3", "4"]);
}

#[test]
fn fr_exp_02_ac19_exactly_a_day_and_the_future_stay() {
    let (_sb, folder) = setup();
    made(&folder, "1", "a.md", now() - DAY);
    // The phone's clock was set back meanwhile.
    made(&folder, "2", "b.md", now() + 3 * DAY);
    assert_eq!(swept(&folder, DAY, now()).expect("it succeeds"), 0, "only more than a day counts");
    assert_eq!(names(&folder), ["1", "2"]);
    assert_eq!(swept(&folder, DAY / 2, now()).expect("it succeeds"), 1, "the age is the caller's");
    assert_eq!(names(&folder), ["2"]);
}

#[test]
fn fr_exp_02_ac19_the_folders_own_time_decides() {
    let (_sb, folder) = setup();
    // A young folder with an old file and an old subfolder stays whole; an old one goes with everything in it.
    let young = made(&folder, "1", "Starý.md", now());
    made(&young, "uvnitř", "x.md", now() - 9 * DAY);
    age(&young.join("Starý.md"), now() - 9 * DAY);
    age(&young, now());
    let old = made(&folder, "2", "Nový.md", now());
    made(&old, "uvnitř", "x.md", now());
    age(&old.join("Nový.md"), now());
    age(&old, now() - 2 * DAY);
    assert_eq!(swept(&folder, DAY, now()).expect("it succeeds"), 1, "only the direct subfolders count");
    assert_eq!(names(&folder), ["1"]);
    assert_eq!(names(&young), ["Starý.md", "uvnitř"], "what is in a young folder stays");
}

#[test]
fn fr_exp_02_ac19_no_folder_yet() {
    let (_sb, folder) = setup();
    let none = folder.join("není/tady");
    assert_eq!(swept(&none, DAY, now()).expect("a missing folder is no error"), 0);
    assert!(!folder.join("není").exists(), "and it isn't made");
    assert_eq!(swept(&folder, DAY, now()).expect("an empty folder is no error"), 0);
    assert!(folder.is_dir(), "the folder itself stays");
}

#[test]
fn fr_exp_02_ac19_plain_files_and_links_are_not_touched() {
    let (sb, folder) = setup();
    let outside = sb.base.join("Zahrada");
    fs::create_dir(&outside).expect("setup: outside");
    fs::write(outside.join("Plán zahrady.md"), "Žluťoučký kůň\n").expect("setup: note");
    fs::write(folder.join("poznámka.txt"), "x").expect("setup: plain file");
    symlink(&outside, folder.join("odkaz")).expect("setup: link to a folder");
    symlink(folder.join("nic"), folder.join("slepý")).expect("setup: broken link");
    let old = folder.join("1");
    fs::create_dir(&old).expect("setup: folder");
    symlink(&outside, old.join("odkaz")).expect("setup: link in an old folder");
    // Everything here is ten days old, the links too (their own time can't be set, so `now` is moved instead).
    let later = SystemTime::now() + 10 * DAY;
    assert_eq!(swept(&folder, DAY, later).expect("it succeeds"), 1, "only the folder is removed");
    assert_eq!(names(&folder), ["odkaz", "poznámka.txt", "slepý"], "the plain file and the links stay");
    assert_eq!(fs::read_to_string(outside.join("Plán zahrady.md")).unwrap_or_default(), "Žluťoučký kůň\n", "no link is followed, not even one in a removed folder");
}
