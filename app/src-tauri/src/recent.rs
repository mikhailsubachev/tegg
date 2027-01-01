//! D-3609 (docs/contracts/ms3-shell.md §12.6): which vaults `vault_recent_remove` refuses. Compiled on every target, so the
//! host tests run it.

use std::path::Path;

use tegg_format::nfc;

/// The refusal of a removal of `paths`: `Open` when one is the open vault, `Synced` when one is a folder in Tegg's own
/// storage (`private`; the phone), where a vault off the list couldn't be reached again. Compared after NFC.
pub fn refusal(paths: &[String], open: Option<&str>, private: Option<&Path>) -> Option<&'static str> {
    let same = |a: &str, b: &str| nfc(a.trim_end_matches('/')) == nfc(b.trim_end_matches('/'));
    if open.is_some_and(|o| paths.iter().any(|p| same(p, o))) {
        return Some("Open");
    }
    let kept = |p: &str| {
        let p = Path::new(p);
        private.is_some_and(|r| p.parent().is_some_and(|d| same(&d.to_string_lossy(), &r.to_string_lossy()))) && p.is_dir()
    };
    paths.iter().any(|p| kept(p)).then_some("Synced")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(p: &[&str]) -> Vec<String> {
        p.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn fr_vlt_01_ac36_the_open_vault_is_refused() {
        let open = "/Vaults/\u{10c}ten\u{ed}"; // NFC
        assert_eq!(refusal(&list(&["/Vaults/Knihovna", "/Vaults/C\u{30c}teni\u{301}"]), Some(open), None), Some("Open"));
        assert_eq!(refusal(&list(&["/Vaults/Knihovna"]), Some(open), None), None);
        assert_eq!(refusal(&list(&["/Vaults/Knihovna"]), None, None), None);
    }

    #[test]
    fn fr_vlt_01_ac43_a_vault_in_teggs_own_storage_is_refused() {
        let dir = std::env::temp_dir().join(format!("tegg-recent-{}", std::process::id()));
        let private = dir.join("synced");
        std::fs::create_dir_all(private.join("sync")).unwrap();
        let at = |n: &str| private.join(n).to_string_lossy().into_owned();
        assert_eq!(refusal(&[at("sync")], None, Some(&private)), Some("Synced"));
        // Its folder is gone: nothing is left to reach, so it can go.
        assert_eq!(refusal(&[at("gone")], None, Some(&private)), None);
        assert_eq!(refusal(&list(&["/storage/emulated/0/Documents/sync"]), None, Some(&private)), None);
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
