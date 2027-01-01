//! §28 (D-3609): a synced vault nobody has open.

use std::io;
use std::path::Path;

use tegg_vault::{AppDirs, LocalFs, Vault};

use super::Engine;

/// What §10.8's refusal counts for a closed synced vault: the files that aren't on Drive and the open conflicts. `Err`
/// when the files can't be listed, or when the first run hasn't finished. `Vault::open_with`, unlike `Vault::open`,
/// remembers nothing.
pub fn closed_vault_pending(engine: &Engine, root: &Path, dirs: &AppDirs) -> io::Result<usize> {
    if !engine.first_run_done() {
        return Err(io::Error::other("the first run hasn't finished"));
    }
    if !root.is_dir() {
        return Err(io::Error::new(io::ErrorKind::NotFound, "the vault's folder isn't there"));
    }
    let vault = Vault::open_with(Box::new(engine.overlay(LocalFs::new(root))), dirs).map_err(|e| io::Error::other(format!("{e:?}")))?;
    Ok(engine.pending(&vault)? + engine.conflicts().len())
}
