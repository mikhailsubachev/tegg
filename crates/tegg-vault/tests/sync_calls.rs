//! Unit tests of the vault calls slice AND-4's sync engine uses (docs/contracts/android-sync.md §7.1, D-2716, D-2721,
//! CP-18): `delete_checked`, `move_checked`, `commit_staged`, `rename_over`, `open_on`, `vault_key`, `fold_name`,
//! `remove_private_vault`. The engine's own behaviour is in `crates/tegg-sync/tests/ac_*.rs`.

use std::path::Path;

use tegg_vault::{fold_name, remove_private_vault, vault_key, AppDirs, FileVersion, LocalFs, MemFs, Vault, VaultError, VaultFs};

fn vault_in(dir: &Path) -> (Vault, AppDirs) {
    let root = dir.join("Trezor");
    std::fs::create_dir_all(root.join(".tegg")).unwrap();
    std::fs::write(root.join(".tegg/vault.yml"), "version: 1\n").unwrap();
    std::fs::create_dir_all(root.join("Pages")).unwrap();
    std::fs::write(root.join("Pages/Výlet.md"), "Plán.\n").unwrap();
    let dirs = AppDirs { root: dir.join("support") };
    (Vault::open(&root, &dirs).unwrap(), dirs)
}

#[test]
fn delete_checked_only_while_the_base_holds() {
    let t = tempfile::tempdir().unwrap();
    let (v, _) = vault_in(t.path());
    let base = v.version("Pages/Výlet.md").unwrap().unwrap();
    v.write("Pages/Výlet.md", b"Jinak.\n", Some(&base)).unwrap();
    assert!(matches!(v.delete_checked("Pages/Výlet.md", &base), Err(VaultError::Conflict { .. })), "changed meanwhile: refused");
    assert!(v.version("Pages/Výlet.md").unwrap().is_some(), "and kept");
    let now = v.version("Pages/Výlet.md").unwrap().unwrap();
    v.delete_checked("Pages/Výlet.md", &now).unwrap();
    assert!(v.version("Pages/Výlet.md").unwrap().is_none(), "deleted");
    assert!(matches!(v.delete_checked("Pages/Výlet.md", &now), Err(VaultError::NotFound)), "absent: NotFound");
}

#[test]
fn move_checked_keeps_the_inode_and_never_replaces() {
    let t = tempfile::tempdir().unwrap();
    let (v, _) = vault_in(t.path());
    let base = v.version("Pages/Výlet.md").unwrap().unwrap();
    let ino = v.file_id("Pages/Výlet.md").unwrap();
    v.move_checked("Pages/Výlet.md", "Stránky/Výlet.md", &base).unwrap();
    assert_eq!(v.file_id("Stránky/Výlet.md").unwrap(), ino, "the same file, its folder made");
    v.create_exact("Pages/výlet.md", b"Jiny.\n").unwrap();
    let b2 = v.version("Stránky/Výlet.md").unwrap().unwrap();
    assert!(matches!(v.move_checked("Stránky/Výlet.md", "Pages/Výlet.md", &b2), Err(VaultError::NameTaken)), "a key-equal name is taken");
    let stale = FileVersion::of(b"x");
    assert!(matches!(v.move_checked("Stránky/Výlet.md", "Archiv/Výlet.md", &stale), Err(VaultError::Conflict { .. })), "base differs");
    assert!(matches!(v.move_checked("Nic.md", "Archiv/Nic.md", &stale), Err(VaultError::Gone)), "gone");
}

#[test]
fn commit_staged_checks_the_target_under_the_lock() {
    let t = tempfile::tempdir().unwrap();
    let (v, _) = vault_in(t.path());
    let base = v.version("Pages/Výlet.md").unwrap().unwrap();
    // Over an unchanged target.
    let s = v.stage_new("Pages/Výlet.md", "sync", &mut &b"Z Drive.\n"[..]).unwrap();
    let got = v.commit_staged(s, Some(&base)).unwrap();
    assert_eq!(v.read("Pages/Výlet.md").unwrap().0, b"Z Drive.\n");
    assert!(got.same_content(&FileVersion::of(b"Z Drive.\n")));
    // A target changed meanwhile: refused, the temp file removed.
    let s = v.stage_new("Pages/Výlet.md", "sync", &mut &b"Znovu.\n"[..]).unwrap();
    let temp = s.temp.clone();
    assert!(matches!(v.commit_staged(s, Some(&base)), Err(VaultError::Conflict { .. })));
    assert!(v.version(&temp).unwrap().is_none(), "no temp file left");
    assert_eq!(v.read("Pages/Výlet.md").unwrap().0, b"Z Drive.\n", "the target untouched");
    // A new file: refused when any spelling of the name exists.
    let s = v.stage_new("Pages/VÝLET.md", "sync", &mut &b"Novy.\n"[..]).unwrap();
    assert!(matches!(v.commit_staged(s, None), Err(VaultError::NameTaken | VaultError::Conflict { .. })), "another spelling exists: refused");
    let s = v.stage_new("Pages/Nový.md", "sync", &mut &b"Novy.\n"[..]).unwrap();
    v.commit_staged(s, None).unwrap();
    assert_eq!(v.read("Pages/Nový.md").unwrap().0, b"Novy.\n");
}

#[test]
fn mem_fs_renames_over() {
    let m = MemFs::new();
    m.create_new("a.md", b"A").unwrap();
    m.create_new("b.md", b"B").unwrap();
    m.rename_over("a.md", "b.md").unwrap();
    assert_eq!(m.read("b.md").unwrap().0, b"A");
    assert!(m.version("a.md").unwrap().is_none());
}

#[test]
fn open_on_is_keyed_like_open_and_remembered() {
    let t = tempfile::tempdir().unwrap();
    let (v, dirs) = vault_in(t.path());
    let root = t.path().join("Trezor");
    let on = Vault::open_on(&root, Box::new(LocalFs::new(&root)), &dirs).unwrap();
    assert_eq!(on.local_dir(), v.local_dir(), "the same index folder");
    assert_eq!(on.local_dir().file_name().unwrap().to_string_lossy(), vault_key(&root), "vault_key is its name");
    assert_eq!(Vault::last_opened(&dirs).map(|(p, _)| p), Some(on.root().to_path_buf()), "remembered");
    assert_eq!(fold_name("Výlet.MD"), "výlet.md");
}

#[test]
fn remove_private_vault_refuses_other_folders() {
    let t = tempfile::tempdir().unwrap();
    let private = t.path().join("synced");
    let root = private.join("Trezor");
    std::fs::create_dir_all(root.join(".tegg")).unwrap();
    assert!(remove_private_vault(&root, &private).is_err(), "no vault.yml: refused");
    std::fs::write(root.join(".tegg/vault.yml"), "version: 1\n").unwrap();
    assert!(remove_private_vault(&root, t.path()).is_err(), "not directly under the private root: refused");
    assert!(root.is_dir());
    remove_private_vault(&root, &private).unwrap();
    assert!(!root.exists());
}

#[test]
fn forget_drops_the_vault_from_recent_and_last() {
    let t = tempfile::tempdir().unwrap();
    let base = t.path().canonicalize().unwrap();
    let (_, dirs) = vault_in(&base);
    let other = base.join("Druhý");
    std::fs::create_dir_all(other.join(".tegg")).unwrap();
    std::fs::write(other.join(".tegg/vault.yml"), "version: 1\n").unwrap();
    Vault::open(&other, &dirs).unwrap();
    let mine = base.join("Trezor");
    // Forgetting a vault that isn't last keeps last-vault.
    Vault::forget(&dirs, &mine).unwrap();
    let recent: Vec<_> = Vault::recent(&dirs).into_iter().map(|r| r.path).collect();
    assert_eq!(recent, vec![other.clone()], "only the other vault is recent");
    assert_eq!(Vault::last_opened(&dirs).map(|(p, _)| p), Some(other.clone()), "last-vault still names the other vault");
    // An NFD spelling of the last vault forgets it too.
    let nfd = base.join("Druhy\u{301}");
    Vault::forget(&dirs, &nfd).unwrap();
    assert!(Vault::recent(&dirs).is_empty(), "no recent vault left");
    assert!(Vault::last_opened(&dirs).is_none(), "last-vault removed");
    // Nothing to forget: fine.
    Vault::forget(&dirs, &mine).unwrap();
}
