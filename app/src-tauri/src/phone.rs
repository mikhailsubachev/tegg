//! Slice AND-2 (docs/contracts/android-phone.md §4.4, D-2420): the scheme check of `android_open_url`, pure and
//! compiled on every target so the host tests can run it.

/// True exactly when the trimmed URL parses and its scheme, case-insensitive, is `http`, `https`, `mailto` or `tel`.
/// `javascript:`, `file:`, `data:`, `content:`, `intent:`, relative and empty URLs are refused.
pub fn open_url_allowed(url: &str) -> bool {
    let url = url.trim();
    let Some(colon) = url.find(':') else { return false };
    let scheme = &url[..colon];
    let rest = &url[colon + 1..];
    // RFC 3986 scheme: a letter, then letters, digits, `+`, `-` or `.`.
    let valid = scheme.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
        && scheme.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '+' | '-' | '.'));
    if !valid {
        return false;
    }
    match scheme.to_ascii_lowercase().as_str() {
        // A web URL needs a host: `https://example.org`, not `https:` or `https:///x`.
        "http" | "https" => rest.strip_prefix("//").is_some_and(|r| r.split(['/', '?', '#']).next().is_some_and(|h| !h.is_empty())),
        "mailto" | "tel" => !rest.is_empty(),
        _ => false,
    }
}

/// Slice EX-P (docs/contracts/android-export.md §2; FR-EXP-02 AC-15): whether one of the real places Android gave for a
/// chosen document is in `vault`. A place that doesn't exist can't be the vault's; one on the phone's shared storage that
/// can't be checked may be. Another app's private folder can't be read, and can't be the vault either.
pub fn export_refused(vault: &std::path::Path, paths: &[std::path::PathBuf]) -> bool {
    use tegg_core::export::{check_place, ExportError};
    paths.iter().any(|p| {
        let p = storage_path(p);
        match check_place(vault, &p) {
            Ok(_) => false,
            Err(ExportError::InVault) => true,
            Err(ExportError::Io(e)) if e.kind() == std::io::ErrorKind::NotFound => false,
            Err(_) => p.starts_with("/storage") || p.starts_with("/mnt"),
        }
    })
}

/// The path apps can read for one that Android's own storage services use: `/data/media/0/x` is `/storage/emulated/0/x`.
pub fn storage_path(path: &std::path::Path) -> std::path::PathBuf {
    let Some(s) = path.to_str() else { return path.to_path_buf() };
    let parts: Vec<&str> = s.split('/').collect();
    let (root, rest) = match parts[..] {
        ["", "data", "media", ref rest @ ..] => ("/storage/emulated", rest),
        ["", "mnt", "media_rw", ref rest @ ..] => ("/storage", rest),
        ["", "mnt", "user" | "pass_through" | "installer" | "androidwritable", _, ref rest @ ..] => ("/storage", rest),
        ["", "mnt", "runtime", _, ref rest @ ..] => ("/storage", rest),
        _ => return path.to_path_buf(),
    };
    rest.iter().fold(root.into(), |p: std::path::PathBuf, part| p.join(part))
}

/// Slice AND-3 (docs/contracts/android-edit.md §4.5, D-2511): the recovery copy's file key, lower-case hex SHA-256 of
/// `vault + "\u{0}" + NFC(path)`. The UI's `recoveryKey` (app/ui/src/phone/recovery.ts) gives the same key.
pub fn recovery_key(vault: &str, path: &str) -> String {
    use sha2::{Digest, Sha256};
    let mut h = Sha256::new();
    h.update(vault.as_bytes());
    h.update([0u8]);
    h.update(tegg_format::nfc(path).as_bytes());
    h.finalize().iter().map(|b| format!("{b:02x}")).collect()
}

/// android-edit §11.2 (FR-EDT-08 AC-17; CP-4 → D-2530): the recovery copies, one JSON file per vault and note in
/// `<files_dir>/recovery/` (machine-local, FR-STO-07; never in the vault). Compiled on every target so the host tests
/// run them; only the Android commands call them.
pub mod recovery {
    use std::path::{Path, PathBuf};

    use crate::dto::RecoveryDto;

    /// `<dir>/<recovery_key(vault, path)>.json`.
    pub fn file(dir: &Path, vault: &str, path: &str) -> PathBuf {
        dir.join(format!("{}.json", super::recovery_key(vault, path)))
    }

    /// Writes `copy` for the open vault `vault`: its `vault` is set to that root and its `path` to NFC, then the file is
    /// written with a temp file and a rename in `dir` (`write_local_file`).
    pub fn put(dir: &Path, vault: &str, mut copy: RecoveryDto) -> std::io::Result<()> {
        copy.vault = vault.to_string();
        copy.path = tegg_format::nfc(&copy.path);
        let bytes = serde_json::to_vec(&copy).map_err(std::io::Error::other)?;
        tegg_vault::write_local_file(&file(dir, vault, &copy.path), &bytes)
    }

    /// The copy for `vault` and the NFC form of `path`, if one is kept and readable.
    pub fn get(dir: &Path, vault: &str, path: &str) -> Option<RecoveryDto> {
        let bytes = tegg_vault::read_local_file(&file(dir, vault, path))?;
        let copy: RecoveryDto = serde_json::from_slice(&bytes).ok()?;
        (copy.vault == vault && tegg_format::nfc(&copy.path) == tegg_format::nfc(path)).then_some(copy)
    }

    /// android-sync §27.2 (D-3601): the copy for `path`, or the one kept for the note with `id` at a path where no file is
    /// any more: a rename moved the note after its edits were kept. That copy moves to `path`, where `remove` finds it.
    pub fn get_moved(dir: &Path, vault: &str, path: &str, id: Option<&str>) -> Option<RecoveryDto> {
        if let Some(copy) = get(dir, vault, path) {
            return Some(copy);
        }
        let id = id.filter(|i| !i.is_empty())?;
        let old = std::fs::read_dir(dir).ok()?.flatten().find_map(|e| {
            let c: RecoveryDto = serde_json::from_slice(&tegg_vault::read_local_file(&e.path())?).ok()?;
            (c.vault == vault && c.id.as_deref() == Some(id) && !Path::new(vault).join(&c.path).exists()).then_some(c)
        })?;
        let from = old.path.clone();
        put(dir, vault, RecoveryDto { path: path.to_string(), ..old }).ok()?;
        let _ = remove(dir, vault, &from);
        get(dir, vault, path)
    }

    /// Removes the copy; a missing one is fine.
    pub fn remove(dir: &Path, vault: &str, path: &str) -> std::io::Result<()> {
        tegg_vault::remove_local_path(&file(dir, vault, path))
    }

    /// android-sync §23.3 (D-2796): how many copies are kept for `vault` (unreadable files are not counted).
    pub fn count_vault(dir: &Path, vault: &str) -> usize {
        let Ok(entries) = std::fs::read_dir(dir) else { return 0 };
        entries
            .flatten()
            .filter(|e| {
                tegg_vault::read_local_file(&e.path())
                    .and_then(|b| serde_json::from_slice::<RecoveryDto>(&b).ok())
                    .map(|c| c.vault == vault)
                    .unwrap_or(false)
            })
            .count()
    }

    /// android-sync §10.8 (D-2728): drops every copy kept for `vault` (`Remove from this phone`); others stay.
    pub fn remove_vault(dir: &Path, vault: &str) -> std::io::Result<()> {
        let Ok(entries) = std::fs::read_dir(dir) else { return Ok(()) };
        for e in entries.flatten() {
            let p = e.path();
            let mine = tegg_vault::read_local_file(&p)
                .and_then(|b| serde_json::from_slice::<RecoveryDto>(&b).ok())
                .map(|c| c.vault == vault)
                .unwrap_or(false);
            if mine {
                tegg_vault::remove_local_path(&p)?;
            }
        }
        Ok(())
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        use crate::dto::VersionDto;

        fn copy(path: &str, text: &str) -> RecoveryDto {
            RecoveryDto {
                vault: "/elsewhere".into(),
                path: path.into(),
                id: Some("01JBAN3000000000000000R001".into()),
                title: "Psaní".into(),
                text: text.into(),
                base: Some(VersionDto { mtime_ns: "1".into(), size: 3, hash: "ab".into() }),
                saved_at: "2026-10-14T12:00:00+02:00".into(),
            }
        }

        /// FR-EDT-08 AC-17 (D-2511): a copy kept for one vault and note comes back for that vault and the note's NFC
        /// path only, is replaced by a later one, and is gone after `drop` (a second `drop` is fine).
        #[test]
        fn fr_edt_08_ac17_recovery_copies_round_trip() {
            let t = std::env::temp_dir().join(format!("tegg-recovery-{}-{:?}", std::process::id(), std::thread::current().id()));
            let dir = t.join("recovery");
            let vault = "/storage/emulated/0/Documents/Editor";
            put(&dir, vault, copy("Pages/Psani\u{301}.md", "první")).expect("put");
            put(&dir, vault, copy("Pages/Psaní.md", "druhá")).expect("put again");
            let got = get(&dir, vault, "Pages/Psaní.md").expect("the copy");
            assert_eq!((got.vault.as_str(), got.path.as_str(), got.text.as_str()), (vault, "Pages/Psaní.md", "druhá"));
            assert!(get(&dir, "/storage/emulated/0/Documents/Jiný", "Pages/Psaní.md").is_none(), "another vault has no copy");
            assert_eq!(std::fs::read_dir(&dir).map(|d| d.count()).unwrap_or(0), 1, "one file per vault and note, no temp file left");
            remove(&dir, vault, "Pages/Psani\u{301}.md").expect("drop");
            assert!(get(&dir, vault, "Pages/Psaní.md").is_none(), "dropped");
            remove(&dir, vault, "Pages/Psaní.md").expect("a missing copy is fine");
            let _ = std::fs::remove_dir_all(&t);
        }

        /// D-3601 (QA review M4): edits kept while a rename ran are found by the note's `id` at its new path, once no
        /// file is at the old one; another note's copy and a copy whose file is still there stay.
        #[test]
        fn bug_d3601_fr_edt_08_a_recovery_copy_follows_a_renamed_note() {
            let t = std::env::temp_dir().join(format!("tegg-recovery-moved-{}", std::process::id()));
            let (dir, root) = (t.join("recovery"), t.join("Trezor"));
            std::fs::create_dir_all(root.join("Pages")).expect("setup");
            std::fs::write(root.join("Pages/Psaní.md"), "x").expect("setup");
            let vault = root.to_string_lossy().into_owned();
            let id = Some("01JBAN3000000000000000R001");
            put(&dir, &vault, copy("Pages/Psaní.md", "úpravy")).expect("put");
            assert!(get_moved(&dir, &vault, "Pages/Říp.md", id).is_none(), "the note is still at its old path");
            std::fs::rename(root.join("Pages/Psaní.md"), root.join("Pages/Říp.md")).expect("setup");
            assert!(get_moved(&dir, &vault, "Pages/Říp.md", Some("01JBAN3000000000000000R002")).is_none(), "another note");
            assert!(get_moved(&dir, &vault, "Pages/Říp.md", None).is_none(), "a note without an id");
            let got = get_moved(&dir, &vault, "Pages/Říp.md", id).expect("the copy follows the note");
            assert_eq!((got.path.as_str(), got.text.as_str()), ("Pages/Říp.md", "úpravy"));
            remove(&dir, &vault, "Pages/Říp.md").expect("drop");
            assert_eq!(count_vault(&dir, &vault), 0, "nothing is left at the old path");
            let _ = std::fs::remove_dir_all(&t);
        }
    }
}
