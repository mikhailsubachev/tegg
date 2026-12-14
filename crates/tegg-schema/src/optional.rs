//! Aliases and Source as properties a type may be without (D-3305, D-3312; docs/contracts/note-header.md §3).

use crate::{AttrDef, TypeFile};

pub const OPTIONAL_KEYS: [&str; 2] = ["aliases", "source"];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OptionalState {
    Item,
    Implicit,
    Absent,
}

pub fn optional_state(_def: &TypeFile, _key: &str) -> OptionalState {
    OptionalState::Implicit // stub
}

pub fn effective_attributes(def: &TypeFile) -> Vec<AttrDef> {
    def.attributes.clone() // stub
}

pub fn new_vault_file(key: &str) -> Option<&'static str> {
    crate::builtin(key) // stub
}
