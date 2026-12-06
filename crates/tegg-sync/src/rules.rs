//! §5.2, §5.6, §5.9: what syncs (RA20; D-2710, D-2711), the conflict copies' names (D-2714, D-2715), keys (D-2718).

use chrono::{DateTime, FixedOffset};
use serde::{Deserialize, Serialize};
use tegg_format::nfc;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathClass {
    Full,
    OnDemand,
    NeverDownloaded,
    Ignored,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum SkippedKind {
    Doc,
    Sheet,
    Slides,
    Form,
    Drawing,
    Shortcut,
    GoogleOther,
    Name,
}

/// RA20 on the vault-relative NFC path (§5.2).
pub fn classify(path: &str) -> PathClass {
    let path = path.trim_matches('/');
    let parts: Vec<&str> = path.split('/').collect();
    let name = parts.last().copied().unwrap_or("");
    // 1. Ignored: temp files, system files, hidden components (other than a first `.tegg` or `.trash`).
    if name.ends_with(".tegg-tmp") || name == ".DS_Store" || name == "Icon\r" || name == "desktop.ini" || name.starts_with("~$") {
        return PathClass::Ignored;
    }
    for (i, p) in parts.iter().enumerate() {
        if p.starts_with('.') && !(i == 0 && (*p == ".tegg" || *p == ".trash") && parts.len() > 1) {
            return PathClass::Ignored;
        }
    }
    // 2. Full: anything under `.tegg/`; Markdown anywhere else (`.trash/` included).
    if parts[0] == ".tegg" || name.to_lowercase().ends_with(".md") {
        return PathClass::Full;
    }
    // 3. NeverDownloaded: any other file under `.trash/`. 4. OnDemand: every other file.
    if parts[0] == ".trash" {
        PathClass::NeverDownloaded
    } else {
        PathClass::OnDemand
    }
}

/// A name a phone file can't have (§5.2): `/` or NUL, over 255 UTF-8 bytes after NFC, `.` or `..`, or (key-equal) the
/// name of a folder beside it while being a file. `sibling_folders` are the names of the folders beside it.
pub fn unsyncable_name(name: &str, sibling_folders: &[String]) -> Option<SkippedKind> {
    let n = nfc(name);
    if n.contains('/') || n.contains('\0') || n.len() > 255 || n == "." || n == ".." || n.is_empty() {
        return Some(SkippedKind::Name);
    }
    let k = key(&n);
    if sibling_folders.iter().any(|f| key(f) == k) {
        return Some(SkippedKind::Name);
    }
    None
}

/// FR-FMT-08: a file name is at most 200 UTF-8 bytes.
const NAME_MAX: usize = 200;

/// `<stem> (conflict <stamp>).<ext>`, then ` (2)`, ` (3)`, … before the extension while `taken` (key-compared by the
/// caller); a name without an extension gets the suffix at the end. Under `.tegg/` (D-2715):
/// `.tegg/conflicts/<stamp>/<path below .tegg>`, with ` (2)`, … on the stamp folder while that file is taken. The
/// stem is cut at a character boundary so the name stays within 200 bytes (§5.6).
pub fn conflict_copy_path(path: &str, stamp: &str, taken: &dyn Fn(&str) -> bool) -> String {
    let path = nfc(path.trim_matches('/'));
    if let Some(rest) = path.strip_prefix(".tegg/") {
        let mut n = 1;
        loop {
            let folder = if n == 1 { stamp.to_string() } else { format!("{stamp} ({n})") };
            let candidate = format!(".tegg/conflicts/{folder}/{rest}");
            if !taken(&candidate) {
                return candidate;
            }
            n += 1;
        }
    }
    let (dir, name) = match path.rsplit_once('/') {
        Some((d, n)) => (Some(d), n),
        None => (None, path.as_str()),
    };
    let (stem, ext) = match name.rsplit_once('.') {
        Some((s, e)) if !s.is_empty() => (s, Some(e)),
        _ => (name, None),
    };
    let mut n = 1;
    loop {
        let suffix = if n == 1 { format!(" (conflict {stamp})") } else { format!(" (conflict {stamp}) ({n})") };
        let ext_part = ext.map(|e| format!(".{e}")).unwrap_or_default();
        let room = NAME_MAX.saturating_sub(suffix.len() + ext_part.len());
        let mut cut = stem.len().min(room);
        while cut > 0 && !stem.is_char_boundary(cut) {
            cut -= 1;
        }
        let file = format!("{}{suffix}{ext_part}", &stem[..cut]);
        let candidate = match dir {
            Some(d) => format!("{d}/{file}"),
            None => file,
        };
        if !taken(&candidate) {
            return candidate;
        }
        n += 1;
    }
}

/// `YYYY-MM-DD HH-mm` of `now` in `tz` (§5.6, D-2762).
pub fn stamp(now: &DateTime<FixedOffset>, tz: chrono_tz::Tz) -> String {
    now.with_timezone(&tz).format("%Y-%m-%d %H-%M").to_string()
}

/// NFC and lower-cased, per component: the vault's own name rule (§5.9).
pub fn key(path: &str) -> String {
    tegg_vault::fold_name(path)
}

/// Whether the vault-relative `name` (a file name, no folder) is a conflict copy name of `stem` (`<stem> (conflict …`).
pub(crate) fn is_copy_name_of(name: &str, stem: &str) -> bool {
    key(name).starts_with(&key(&format!("{stem} (conflict ")))
}

/// Lowercase hex MD5 of `bytes`: what the remote reports as a file's checksum (§3).
pub(crate) fn md5_hex(bytes: &[u8]) -> String {
    use md5::Digest;
    hex(&md5::Md5::digest(bytes))
}

/// Lowercase hex.
pub(crate) fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// `dir/name`, or `name` at the top.
pub(crate) fn join(dir: &str, name: &str) -> String {
    if dir.is_empty() { name.to_string() } else { format!("{dir}/{name}") }
}

/// The folder part of a vault path (`""` at the top).
pub(crate) fn dir_of(path: &str) -> &str {
    path.rsplit_once('/').map(|(d, _)| d).unwrap_or("")
}

/// The file name of a vault path.
pub(crate) fn name_of(path: &str) -> &str {
    path.rsplit_once('/').map(|(_, n)| n).unwrap_or(path)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copy_names() {
        let none = |_: &str| false;
        assert_eq!(conflict_copy_path("Pages/Výlet.md", "2026-10-14 12-00", &none), "Pages/Výlet (conflict 2026-10-14 12-00).md");
        let one = |p: &str| p == "Pages/Výlet (conflict 2026-10-14 12-00).md";
        assert_eq!(conflict_copy_path("Pages/Výlet.md", "2026-10-14 12-00", &one), "Pages/Výlet (conflict 2026-10-14 12-00) (2).md");
        assert_eq!(conflict_copy_path("README", "2026-10-14 12-00", &none), "README (conflict 2026-10-14 12-00)");
        assert_eq!(conflict_copy_path(".tegg/types/kniha.yml", "2026-10-14 12-00", &none), ".tegg/conflicts/2026-10-14 12-00/types/kniha.yml");
        let long = format!("Pages/{}.md", "á".repeat(150));
        let c = conflict_copy_path(&long, "2026-10-14 12-00", &none);
        assert!(c.rsplit('/').next().unwrap().len() <= 200, "{c}");
    }
}
