//! §5.2, §5.6, §5.9: what syncs (RA20), conflict copy names, keys. Stubs: no behaviour.

use chrono::{DateTime, FixedOffset};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum PathClass {
    Full,
    OnDemand,
    NeverDownloaded,
    Ignored,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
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

/// RA20 on the vault-relative NFC path. Stub: always `Full`.
pub fn classify(_path: &str) -> PathClass {
    PathClass::Full
}

/// A name a phone file can't have (§5.2); `sibling_folders` are the names of the folders beside it. Stub: None.
pub fn unsyncable_name(_name: &str, _sibling_folders: &[String]) -> Option<SkippedKind> {
    None
}

/// `<stem> (conflict <stamp>).<ext>`, ` (2)`… when `taken` (key-compared); under `.tegg/` the stamp folder (§5.6).
/// Stub: the path unchanged.
pub fn conflict_copy_path(path: &str, _stamp: &str, _taken: &dyn Fn(&str) -> bool) -> String {
    path.to_string()
}

/// `YYYY-MM-DD HH-mm` of `now` in `tz` (§5.6). Stub: empty.
pub fn stamp(_now: &DateTime<FixedOffset>, _tz: chrono_tz::Tz) -> String {
    String::new()
}

/// NFC and lower-cased, per component (§5.9). Stub: the path unchanged.
pub fn key(path: &str) -> String {
    path.to_string()
}
