//! Slice EX-P, L4 (the decision, on the host): docs/acceptance/export.md FR-EXP-02 AC-15 "Not into the vault", through
//! `tegg_app_lib::phone::export_refused(vault, paths)` (docs/contracts/android-export.md §2): whether one of the real
//! places Android gave for a chosen document is in the vault. What the page shows is app/webkit/phone_export.ac.test.ts, the
//! file window and the removed empty file app/e2e-android/android_export.ac.test.ts.
//! Red-test reading (reported): a spelling in other letter case is refused where it leads to the file (the phone's shared
//! storage, a Mac); on a case-sensitive disk it is a path that doesn't exist, which the contract doesn't refuse.
//! Written from the AC and the contract only (D-61). Temporary directories only.

use std::fs;
use std::os::unix::fs::symlink;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};

#[allow(unused_imports)]
use fallback::export_refused;

/// The stand-in until `tegg_app_lib::phone::export_refused` exists: every call fails its test (TS-I1). The glob in
/// [`refused`] takes the real one as soon as there is one.
mod fallback {
    #[allow(dead_code)]
    pub fn export_refused(_vault: &std::path::Path, _paths: &[std::path::PathBuf]) -> bool {
        assert!(false, "tegg_app_lib::phone::export_refused is missing (android-export §2)");
        false
    }
}
fn refused(vault: &Path, paths: &[PathBuf]) -> bool {
    #[allow(unused_imports)]
    use tegg_app_lib::phone::*;
    export_refused(vault, paths)
}

static COUNT: AtomicUsize = AtomicUsize::new(0);
/// A temporary folder of this test; removed at the end.
struct Setup {
    base: PathBuf,
    /// `<base>/Documents/Můj trezor`
    vault: PathBuf,
}
fn setup() -> Setup {
    let tmp = std::env::temp_dir().join(format!("tegg-exp-{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed)));
    fs::create_dir_all(&tmp).expect("setup: temporary folder");
    let base = tmp.canonicalize().expect("setup: its real path");
    let vault = base.join("Documents/Můj trezor");
    for (p, text) in [
        ("Documents/Můj trezor/.tegg/vault.yml", "version: 1\n"), ("Documents/Můj trezor/Pages/Plán zahrady.zip", ""), ("Documents/Můj trezor/Plán zahrady.zip", ""),
        ("Documents/Můj trezor 2/Plán zahrady.zip", ""), ("Documents/Plán zahrady.zip", ""), ("Download/Plán zahrady.zip", ""),
    ] {
        let p = base.join(p);
        fs::create_dir_all(p.parent().expect("a parent")).expect("setup: folder");
        fs::write(p, text).expect("setup: file");
    }
    Setup { base, vault }
}
impl Drop for Setup {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.base);
    }
}

#[test]
fn fr_exp_02_ac15_a_place_in_the_vault_is_refused() {
    let s = setup();
    for rel in ["Plán zahrady.zip", "Pages/Plán zahrady.zip", ".tegg/vault.yml"] {
        assert!(refused(&s.vault, &[s.vault.join(rel)]), "{rel} is in the vault");
    }
}

#[test]
fn fr_exp_02_ac15_a_place_outside_is_not_refused() {
    let s = setup();
    for rel in ["Download/Plán zahrady.zip", "Documents/Plán zahrady.zip", "Documents/Můj trezor 2/Plán zahrady.zip"] {
        assert!(!refused(&s.vault, &[s.base.join(rel)]), "{rel} is outside, whatever its name starts with");
    }
    let all: Vec<PathBuf> = ["Download/Plán zahrady.zip", "Documents/Plán zahrady.zip"].iter().map(|r| s.base.join(r)).collect();
    assert!(!refused(&s.vault, &all), "several places, all outside");
}

#[test]
fn fr_exp_02_ac15_one_of_the_places_is_enough() {
    let s = setup();
    let outside = s.base.join("Download/Plán zahrady.zip");
    let inside = s.vault.join("Pages/Plán zahrady.zip");
    assert!(refused(&s.vault, &[outside.clone(), inside.clone()]), "the second place is in the vault");
    assert!(refused(&s.vault, &[inside.clone(), outside]), "the first place is in the vault");
    assert!(refused(&s.vault, &[s.base.join("není/nic.zip"), inside]), "a place that doesn't exist doesn't hide the next one");
}

#[test]
fn fr_exp_02_ac15_another_spelling_does_not_hide_the_vault() {
    let s = setup();
    // A link to the vault, and one to a folder in it.
    symlink(&s.vault, s.base.join("Download/odkaz")).expect("setup: link to the vault");
    symlink(s.vault.join("Pages"), s.base.join("Download/stránky")).expect("setup: link into the vault");
    assert!(refused(&s.vault, &[s.base.join("Download/odkaz/Plán zahrady.zip")]), "through a link to the vault");
    assert!(refused(&s.vault, &[s.base.join("Download/stránky/Plán zahrady.zip")]), "through a link to a folder in it");
    assert!(refused(&s.vault, &[s.base.join("Download/../Documents/Můj trezor/Plán zahrady.zip")]), "through `..`");
    // The vault itself opened through a link.
    symlink(&s.vault, s.base.join("trezor")).expect("setup: the vault's other name");
    assert!(refused(&s.base.join("trezor"), &[s.vault.join("Pages/Plán zahrady.zip")]), "the vault's own path is a link");
    // Other letter case, where the disk takes it for the same file.
    let other = s.base.join("DOCUMENTS/můj TREZOR/pages/Plán zahrady.zip");
    assert_eq!(refused(&s.vault, &[other.clone()]), other.exists(), "in other letter case: refused where it leads to the file");
}

#[test]
fn fr_exp_02_ac15_no_known_place_is_not_refused() {
    let s = setup();
    assert!(!refused(&s.vault, &[]), "Android gave no place (a cloud app's document)");
    assert!(!refused(&s.vault, &[s.base.join("není/Plán zahrady.zip")]), "a place that doesn't exist");
}

// Found by the QA review.
#[test]
fn fr_exp_02_ac15_a_place_on_the_phone_that_cannot_be_checked_is_refused() {
    let s = setup();
    // A name no disk takes: an error everywhere, and not "no such file".
    for root in ["/storage", "/mnt"] {
        assert!(refused(&s.vault, &[PathBuf::from(format!("{root}/za\0hrada/x.zip"))]), "{root}: it may be the vault");
    }
    assert!(!refused(&s.vault, &[PathBuf::from("/data/user/0/za\0hrada/x.zip")]), "another app's private folder can't be the vault");
}

#[test]
fn fr_exp_02_ac15_the_storage_services_own_paths() {
    use tegg_app_lib::phone::storage_path;
    for (from, to) in [
        ("/data/media/0/Documents/Můj trezor/x.md", "/storage/emulated/0/Documents/Můj trezor/x.md"), ("/mnt/pass_through/0/emulated/0/Download/x.md", "/storage/emulated/0/Download/x.md"),
        ("/mnt/user/0/emulated/0/Download/x.md", "/storage/emulated/0/Download/x.md"), ("/mnt/runtime/full/emulated/0/x.md", "/storage/emulated/0/x.md"),
        ("/mnt/media_rw/1A2B-3C4D/x.md", "/storage/1A2B-3C4D/x.md"), ("/storage/emulated/0/x.md", "/storage/emulated/0/x.md"), ("/data/user/0/jina.app/x.md", "/data/user/0/jina.app/x.md"),
    ] {
        assert_eq!(storage_path(Path::new(from)), PathBuf::from(to), "{from}");
    }
}
