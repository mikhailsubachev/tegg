//! AC tests for removing vaults from the recent-vaults list (D-3609): FR-VLT-01 AC-40 (docs/acceptance/app-shell.md,
//! docs/contracts/ms3-shell.md §12.6). Written from the AC and the contract only (D-61).
//!
//! `Vault::unlist(&AppDirs, &[PathBuf]) -> io::Result<Vec<ListedAt>>` and
//! `Vault::relist(&AppDirs, &[ListedAt]) -> io::Result<()>`; `ListedAt { path, index }`.

mod common;

use common::*;
use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use tegg_vault::*;

const LIB: &str = "Knihovna";
const IMPORT: &str = "Zkouška importu";

/// The paths of the list, in order and in the spelling it holds.
fn listed(dirs: &AppDirs) -> Vec<PathBuf> {
    Vault::recent(dirs).into_iter().map(|r| r.path).collect()
}

fn last(dirs: &AppDirs) -> Option<PathBuf> {
    Vault::last_opened(dirs).map(|(p, _)| p)
}

fn nfc_path(p: &Path) -> PathBuf {
    PathBuf::from(tegg_format::nfc(&p.to_string_lossy()))
}

/// Opens the vault at `p` and returns its index folder, which gets a stand-in index file.
fn open(p: &Path, dirs: &AppDirs) -> PathBuf {
    let v = Vault::open(p, dirs).expect("setup: Vault::open");
    let index = v.local_dir().to_path_buf();
    write_raw(&index, "zkouska-index.bin", "obsah rejstříku".as_bytes());
    index
}

fn unlist(dirs: &AppDirs, paths: &[PathBuf]) -> Vec<(PathBuf, usize)> {
    let r = Vault::unlist(dirs, paths);
    assert!(r.is_ok(), "Vault::unlist succeeds: {:?}", r.err());
    r.unwrap_or_default().into_iter().map(|e| (e.path, e.index)).collect()
}

fn relist(dirs: &AppDirs, entries: &[(PathBuf, usize)]) {
    let entries: Vec<ListedAt> = entries.iter().map(|(p, i)| ListedAt { path: p.clone(), index: *i }).collect();
    let r = Vault::relist(dirs, &entries);
    assert!(r.is_ok(), "Vault::relist succeeds: {:?}", r.err());
}

/// Three vaults opened in turn (Knihovna, the NFD-named Čtení, Zkouška importu); Knihovna's folder is deleted since.
struct Three {
    sb: Sandbox,
    /// The list before any removal: Zkouška importu, Čtení, Knihovna.
    before: Vec<PathBuf>,
    missing: PathBuf,
    cteni: PathBuf,
    import: PathBuf,
    /// The index folders of all three.
    indexes: Vec<PathBuf>,
}

fn three() -> Three {
    let sb = sandbox();
    let missing = sb.base.join(LIB);
    let cteni = sb.base.join(NFD_CTENI);
    let import = sb.base.join(IMPORT);
    let mut indexes = Vec::new();
    for p in [&missing, &cteni, &import] {
        rich_vault(p);
        indexes.push(open(p, &sb.dirs));
    }
    std::fs::remove_dir_all(&missing).expect("setup: delete Knihovna");
    let before = listed(&sb.dirs);
    assert_eq!(
        before.iter().map(|p| nfc_path(p)).collect::<Vec<_>>(),
        vec![import.clone(), nfc_path(&cteni), missing.clone()],
        "setup: the three vaults, most recent first"
    );
    Three { sb, before, missing, cteni, import, indexes }
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_unlist_returns_places() {
    let t = three();
    // Asked for in the other order, and Čtení by its NFC path: the result is by index, in the list's spelling.
    let got = unlist(&t.sb.dirs, &[t.missing.clone(), nfc_path(&t.cteni)]);
    assert_eq!(got, vec![(t.before[1].clone(), 1), (t.before[2].clone(), 2)], "both, each with its place before the removal");
    assert_eq!(listed(&t.sb.dirs), vec![t.import.clone()], "the rest stays listed");

    // The rest keeps its order, and an NFD path finds an entry listed in NFC.
    let sb = sandbox();
    let paths: Vec<PathBuf> = [LIB, NFC_CTENI, IMPORT, "Druhá knihovna"].iter().map(|n| sb.base.join(n)).collect();
    for p in &paths {
        manual_vault(p);
        open(p, &sb.dirs);
    }
    let got = unlist(&sb.dirs, &[sb.base.join(NFD_CTENI)]);
    assert_eq!(got, vec![(paths[1].clone(), 2)], "the NFC entry, found by its NFD path");
    assert_eq!(listed(&sb.dirs), vec![paths[3].clone(), paths[2].clone(), paths[0].clone()], "the rest in order");
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_vault_and_index_folders_untouched() {
    let t = three();
    let folders: Vec<PathBuf> = [t.cteni.clone(), t.import.clone()].into_iter().chain(t.indexes.iter().cloned()).collect();
    let state = || -> Vec<BTreeMap<String, Entry>> { folders.iter().map(|f| snapshot(f)).collect() };
    let before = state();
    assert!(before.iter().all(|s| !s.is_empty()), "setup: every vault and index folder holds files");
    let support: Vec<String> = snapshot(&t.sb.dirs.root).into_keys().collect();

    let removed = unlist(&t.sb.dirs, &[nfc_path(&t.cteni), t.import.clone(), t.missing.clone()]);
    assert_eq!(removed.len(), 3, "all three were listed: {removed:?}");
    assert_eq!(listed(&t.sb.dirs), Vec::<PathBuf>::new(), "the list is empty");
    assert_eq!(state(), before, "unlist: every file keeps its bytes, mtime and inode, and nothing is created");
    assert!(!t.missing.exists(), "unlist doesn't create the missing vault's folder");

    relist(&t.sb.dirs, &removed);
    assert_eq!(listed(&t.sb.dirs), t.before, "the list is back");
    assert_eq!(state(), before, "relist: every file keeps its bytes, mtime and inode, and nothing is created");
    assert!(!t.missing.exists(), "relist doesn't create the missing vault's folder");
    let new: Vec<String> = snapshot(&t.sb.dirs.root).into_keys().filter(|k| !support.contains(k)).collect();
    assert_eq!(new, Vec::<String>::new(), "no new file is left in Application Support");
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_relist_restores_the_list() {
    let t = three();
    // The ends of the list go and come back around the one that stayed.
    let removed = unlist(&t.sb.dirs, &[t.missing.clone(), t.import.clone()]);
    assert_eq!(removed, vec![(t.before[0].clone(), 0), (t.before[2].clone(), 2)]);
    relist(&t.sb.dirs, &removed);
    assert_eq!(listed(&t.sb.dirs), t.before, "the list as it was, the missing vault included");

    // Čtení is removed by its NFC path and comes back in the spelling it had.
    let removed = unlist(&t.sb.dirs, &[nfc_path(&t.cteni)]);
    assert_eq!(listed(&t.sb.dirs), vec![t.before[0].clone(), t.before[2].clone()], "Čtení is off the list");
    relist(&t.sb.dirs, &removed);
    assert_eq!(listed(&t.sb.dirs), t.before, "the list as it was, in the spelling it had");
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_relisted_meanwhile_keeps_newer_place() {
    let t = three();
    let removed = unlist(&t.sb.dirs, &[nfc_path(&t.cteni), t.missing.clone()]);
    assert_eq!(listed(&t.sb.dirs), vec![t.import.clone()], "both are off the list");
    // Čtení is opened again before the undo, so it is first now.
    open(&t.cteni, &t.sb.dirs);
    relist(&t.sb.dirs, &removed);
    assert_eq!(
        listed(&t.sb.dirs),
        vec![t.before[1].clone(), t.before[0].clone(), t.before[2].clone()],
        "Čtení once, at its newer place; Knihovna back at its own"
    );
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_never_more_than_nine() {
    let sb = sandbox();
    let vault = |n: usize| sb.base.join(format!("{LIB} č. {n}"));
    for n in 1..=9 {
        manual_vault(&vault(n));
        open(&vault(n), &sb.dirs);
    }
    let removed = unlist(&sb.dirs, &[vault(9)]);
    assert_eq!(removed, vec![(vault(9), 0)], "the most recent of nine");
    manual_vault(&vault(10));
    open(&vault(10), &sb.dirs);
    assert_eq!(listed(&sb.dirs).len(), 9, "setup: the list is full again");
    relist(&sb.dirs, &removed);
    let want: Vec<PathBuf> = [9, 10, 8, 7, 6, 5, 4, 3, 2].into_iter().map(vault).collect();
    assert_eq!(listed(&sb.dirs), want, "back at its place, and the list stays at nine");
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_unlisted_path_writes_nothing() {
    let t = three();
    let before = snapshot(&t.sb.dirs.root);
    let got = unlist(&t.sb.dirs, &[t.sb.base.join("Nikdy neotevřená")]);
    assert_eq!(got, vec![], "nothing was listed");
    assert_eq!(snapshot(&t.sb.dirs.root), before, "no file in Application Support is rewritten (bytes, mtime, inode)");
    assert_eq!(listed(&t.sb.dirs), t.before, "the list is unchanged");
    assert_eq!(last(&t.sb.dirs), Some(t.import.clone()), "the last opened vault is unchanged");
}

#[test]
fn fr_vlt_01_ac40_only_the_list_changes_last_opened_is_not_reopened() {
    let t = three();
    assert_eq!(last(&t.sb.dirs), Some(t.import.clone()), "setup: Zkouška importu was opened last");
    unlist(&t.sb.dirs, &[t.missing.clone()]);
    assert_eq!(last(&t.sb.dirs), Some(t.import.clone()), "removing another vault keeps the last opened one");
    unlist(&t.sb.dirs, &[t.import.clone()]);
    assert_eq!(last(&t.sb.dirs), None, "the removed vault isn't reopened at the next start");

    // The same when the last opened vault's folder name is NFD and it is removed by its NFC path.
    open(&t.cteni, &t.sb.dirs);
    assert_eq!(last(&t.sb.dirs).map(|p| nfc_path(&p)), Some(nfc_path(&t.cteni)), "setup: Čtení was opened last");
    unlist(&t.sb.dirs, &[nfc_path(&t.cteni)]);
    assert_eq!(last(&t.sb.dirs), None, "nor is Čtení");
}
