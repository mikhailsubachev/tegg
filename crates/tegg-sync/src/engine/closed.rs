//! §28 (D-3609, D-3616): a synced vault nobody has open.

use std::io;
use std::path::Path;

use tegg_vault::{AppDirs, LocalFs, Vault};

use super::{status_of, Engine, SyncStatus};
use crate::remote::{Remote, RemoteError};
use crate::state::StateStore;

/// What §10.8's refusal counts for a closed synced vault: the files that aren't on Drive and the open conflicts. `Err`
/// when the files can't be listed. A first run that hasn't finished keeps a record of each file it brought down, so a
/// file without one counts like any other that Drive lacks. `Vault::open_with`, unlike `Vault::open`, remembers nothing.
pub fn closed_vault_pending(engine: &Engine, root: &Path, dirs: &AppDirs) -> io::Result<usize> {
    if !root.is_dir() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "the vault's folder isn't there"));
    }
    let vault = Vault::open_with(Box::new(engine.overlay(LocalFs::new(root))), dirs).map_err(|e| io::Error::other(format!("{e:?}")))?;
    Ok(engine.pending(&vault)? + engine.conflicts().len())
}

/// D-3616: whether the vault's Drive folder is gone (deleted, in the trash, or not this account's), so that nothing of the
/// vault can sync again. One request; without an answer, what the last run found. Only reads the state in `state_dir`.
pub fn folder_gone(remote: &dyn Remote, state_dir: &Path) -> bool {
    let store = StateStore::new(state_dir);
    let Some(pairing) = store.pairing() else { return true };
    match remote.get(&pairing.folder_id) {
        Ok(e) => e.trashed,
        Err(RemoteError::NotFound) => true,
        Err(_) => store.read_json("status.json").is_some_and(|v| status_of(v["status"].as_str().unwrap_or("")) == SyncStatus::FolderGone),
    }
}
