//! The setup's Drive folder paths (contract android-sync §6.1, §26.2; D-2824).

use crate::{Remote, RemoteError, RemoteId};
use tegg_format::nfc;

/// The path of `id` as the setup shows it, its parent's id, and its ancestors nearest first.
/// - Under My Drive: `My Drive/a/b`, the chain ending at My Drive (BT-6).
/// - Under one of Drive's Computers: `My Mac/a/b`, the chain ending at the computer; no `My Drive` (§26.2).
/// - A computer itself: its name, no parent (Back returns to the first page).
pub fn folder_path(remote: &dyn Remote, root: &RemoteId, id: &RemoteId) -> Result<(String, Option<RemoteId>, Vec<RemoteId>), RemoteError> {
    if id == root {
        return Ok(("My Drive".into(), None, Vec::new()));
    }
    let mut names = Vec::new();
    let mut chain = Vec::new();
    let first = remote.get(id)?;
    let parent = first.parent.clone();
    names.push(nfc(&first.name));
    let mut at = first.parent;
    let mut in_my_drive = false;
    for _ in 0..64 {
        match at {
            Some(p) if &p == root => {
                chain.push(p);
                in_my_drive = true;
                break;
            }
            Some(p) => {
                let e = remote.get(&p)?;
                names.push(nfc(&e.name));
                chain.push(p);
                at = e.parent;
            }
            None => break,
        }
    }
    if in_my_drive {
        names.push("My Drive".into());
    }
    names.reverse();
    Ok((names.join("/"), parent, chain))
}
