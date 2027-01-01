//! android-sync §28 (D-3609, D-2728): removing a synced vault's copy from the phone so that an interruption can't reach
//! Google Drive: the folder leaves `synced/` in one rename, then the sync state goes, and only then the files. Compiled on
//! every target, so the host tests run it; only the Android commands call it.

use std::io;
use std::path::{Path, PathBuf};

/// Where the parts of a synced vault live (§6, §7.1).
pub struct Places {
    /// `<files>/synced`: the vaults' folders.
    pub synced: PathBuf,
    /// `<files>/sync`: the sync states, by vault key.
    pub sync: PathBuf,
    /// Application Support: the index folders and the job journals, by vault key.
    pub app: PathBuf,
}

impl Places {
    /// `<files>/removing/<vault key>`: a folder on its way out.
    fn aside(&self) -> PathBuf {
        self.synced.with_file_name("removing")
    }
}

/// Takes the vault at `root` out of `synced/` and removes its sync state and index. Nothing is changed when it fails.
/// The caller then drops what it keeps by path and calls `sweep` for the files.
pub fn take_out(p: &Places, root: &Path) -> io::Result<()> {
    let key = tegg_vault::vault_key(root); // before the folder moves: the key follows its spelling on disk
    tegg_vault::set_aside_private_vault(root, &p.synced, &p.aside().join(&key))?;
    drop_state(p, &key)
}

/// The sync state first: with it and without the files, a vault of the same name would read every file as deleted.
fn drop_state(p: &Places, key: &str) -> io::Result<()> {
    tegg_vault::remove_local_path(&p.sync.join(key))?;
    let _ = tegg_vault::remove_local_path(&p.app.join("vaults").join(key));
    let _ = tegg_vault::remove_local_path(&p.app.join("jobs").join(key)); // §27.2 (D-3601)
    Ok(())
}

/// Finishes every removal, also one that an earlier run of the app didn't.
pub fn sweep(p: &Places) {
    sweep_states(p);
    sweep_files(p);
}

fn entries(dir: &Path) -> impl Iterator<Item = std::fs::DirEntry> {
    std::fs::read_dir(dir).into_iter().flatten().flatten()
}

/// Quick, and before anything opens or pairs a vault at the start of the app. A vault synced again under the same name
/// has the same key: its state is its own.
pub fn sweep_states(p: &Places) {
    for e in entries(&p.aside()) {
        let key = e.file_name().to_string_lossy().into_owned();
        if !entries(&p.synced).any(|v| tegg_vault::vault_key(&v.path()) == key) {
            let _ = drop_state(p, &key);
        }
    }
}

/// The files of the vaults taken out; they are out of everyone's reach, so this can run beside the rest.
pub fn sweep_files(p: &Places) {
    for e in entries(&p.aside()) {
        let _ = tegg_vault::remove_local_path(&e.path());
    }
}

/// A rename of this vault is running or was interrupted (§27.2): its journal `jobs/<key>/<id>.json` is there. What it
/// still has to write can't be counted.
pub fn has_journal(p: &Places, root: &Path) -> bool {
    let dir = p.app.join("jobs").join(tegg_vault::vault_key(root));
    let found = entries(&dir).any(|e| {
        let f = e.path();
        f.extension().is_some_and(|x| x == "json") && f.file_stem().is_some_and(|s| s.to_string_lossy().bytes().all(|b| b.is_ascii_digit()))
    });
    found
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    struct Dir(PathBuf);
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn vault(name: &str) -> (Dir, Places, PathBuf, String) {
        let base = std::env::temp_dir().canonicalize().unwrap().join(format!("tegg-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&base);
        let p = Places { synced: base.join("files/synced"), sync: base.join("files/sync"), app: base.join("app") };
        let root = p.synced.join("Čtení");
        for d in [root.join(".tegg"), root.join("Pages")] {
            fs::create_dir_all(d).unwrap();
        }
        fs::write(root.join(".tegg/vault.yml"), "version: 1\n").unwrap();
        fs::write(root.join("Pages/Kniha.md"), "text\n").unwrap();
        let key = tegg_vault::vault_key(&root);
        for d in [p.sync.join(&key), p.app.join("vaults").join(&key), p.app.join("jobs").join(&key), p.sync.join("other")] {
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("pairing.json"), "{}").unwrap();
        }
        (Dir(base), p, root, key)
    }

    #[test]
    fn fr_vlt_01_ac43_everything_of_the_removed_vault_goes() {
        let (_d, p, root, key) = vault("all");
        take_out(&p, &root).unwrap();
        sweep(&p);
        assert!(!root.exists() && !p.sync.join(&key).exists() && !p.app.join("vaults").join(&key).exists() && !p.app.join("jobs").join(&key).exists());
        assert!(!p.aside().join(&key).exists());
        assert!(p.sync.join("other/pairing.json").exists(), "another vault's state stays");
    }

    /// The danger: a folder with files missing beside a sync state that knows them, which a run sends to Drive's trash.
    #[test]
    fn bug_3609_fr_vlt_01_an_interrupted_removal_leaves_no_half_vault() {
        let (_d, p, root, key) = vault("cut");
        // Ended right after the rename: the state is still there, the vault isn't where it could be opened.
        tegg_vault::set_aside_private_vault(&root, &p.synced, &p.aside().join(&key)).unwrap();
        assert!(!root.exists() && p.sync.join(&key).exists());
        sweep(&p); // the next start
        assert!(!p.sync.join(&key).exists() && !p.aside().join(&key).exists());
        // Ended while the files went: no state is left by then.
        let (_d, p, root, key) = vault("cut2");
        take_out(&p, &root).unwrap();
        assert!(!root.exists() && !p.sync.join(&key).exists() && p.aside().join(&key).join("Pages/Kniha.md").exists());
    }

    #[test]
    fn bug_3609_fr_vlt_01_a_vault_synced_again_keeps_its_state() {
        let (_d, p, root, key) = vault("again");
        take_out(&p, &root).unwrap(); // the files are still on their way out
        fs::create_dir_all(&root).unwrap();
        fs::create_dir_all(p.sync.join(&key)).unwrap();
        fs::write(p.sync.join(&key).join("pairing.json"), "{}").unwrap();
        sweep(&p);
        assert!(root.is_dir() && p.sync.join(&key).join("pairing.json").exists() && !p.aside().join(&key).exists());
    }

    #[test]
    fn fr_vlt_01_ac43_a_refused_folder_changes_nothing() {
        let (_d, p, root, key) = vault("no");
        fs::remove_file(root.join(".tegg/vault.yml")).unwrap();
        assert!(take_out(&p, &root).is_err());
        assert!(root.join("Pages/Kniha.md").exists() && p.sync.join(&key).exists());
    }

    #[test]
    fn fr_vlt_01_ac43_a_journal_is_seen() {
        let (_d, p, root, key) = vault("journal");
        fs::write(p.app.join("jobs").join(&key).join("tidy-exempt.json"), "{}").unwrap();
        assert!(!has_journal(&p, &root));
        fs::write(p.app.join("jobs").join(&key).join("12.json"), "{}").unwrap();
        assert!(has_journal(&p, &root));
    }
}
