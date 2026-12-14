//! Aliases and Source as properties a type may be without (D-3305, D-3312; docs/contracts/note-header.md §3).
//! Three states per key: an `attributes` item, implicit (no item, not in `removed`: every file before slice NH part
//! three), absent (no item, in `removed`). The TS twin is `packages/schema/src/optional.ts`.

use tegg_format::nfc;

use crate::{AttrDef, AttrType, TypeFile};

pub const OPTIONAL_KEYS: [&str; 2] = ["aliases", "source"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OptionalState {
    Item,
    Implicit,
    Absent,
}

/// The state of `key` (one of `OPTIONAL_KEYS`) on a type. An item wins over `removed`.
pub fn optional_state(def: &TypeFile, key: &str) -> OptionalState {
    if def.attributes.iter().any(|a| nfc(&a.key) == key) {
        OptionalState::Item
    } else if def.removed.iter().any(|r| r == key) {
        OptionalState::Absent
    } else {
        OptionalState::Implicit
    }
}

/// The definition of an implicit one. Aliases is a list of names: `type: text` with `multiple: true`.
pub(crate) fn implicit_def(key: &str) -> AttrDef {
    let aliases = key == "aliases";
    AttrDef {
        key: key.to_string(),
        name: if aliases { "Aliases" } else { "Source" }.to_string(),
        r#type: AttrType::Text,
        default: None,
        required: false,
        options: Vec::new(),
        to: None,
        multiple: aliases,
        description: None,
        built_in: false,
        icon: None,
    }
}

/// The type's properties: its items, then the implicit ones, Aliases first.
pub fn effective_attributes(def: &TypeFile) -> Vec<AttrDef> {
    let mut out = def.attributes.clone();
    out.extend(OPTIONAL_KEYS.iter().filter(|k| optional_state(def, k) == OptionalState::Implicit).map(|k| implicit_def(k)));
    out
}

/// `key` is a property of the type (an item or an implicit one).
pub(crate) fn has_property(def: &TypeFile, key: &str) -> bool {
    def.attributes.iter().any(|a| a.key == key) || (OPTIONAL_KEYS.contains(&key) && optional_state(def, key) == OptionalState::Implicit)
}

/// A new vault's file of a system type, byte-equal to `new-vault/.tegg/types/<key>.yml` (§3.5). `builtin` stays what a
/// missing file of an existing vault stands for, with both properties (D-3306).
pub fn new_vault_file(key: &str) -> Option<&'static str> {
    Some(match key {
        "page" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/page.yml"),
        "task" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/task.yml"),
        "quick-note" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/quick-note.yml"),
        "daily-note" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/daily-note.yml"),
        "tag" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/tag.yml"),
        "image" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/image.yml"),
        "pdf" => include_str!("../../../tests/fixtures/vaults/new-vault/.tegg/types/pdf.yml"),
        _ => return None,
    })
}
