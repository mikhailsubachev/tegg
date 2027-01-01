//! §28 (D-3609): a synced vault nobody has open.

use std::io;
use std::path::Path;

use tegg_vault::AppDirs;

use crate::engine::Engine;

/// What §10.8's refusal counts for a closed synced vault: the files that aren't on Drive and the open conflicts.
pub fn closed_vault_pending(_engine: &Engine, _root: &Path, _dirs: &AppDirs) -> io::Result<usize> {
    Ok(usize::MAX)
}
