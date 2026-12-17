//! Setup for the L4 tests of "the review state follows the type" (docs/acceptance/types.md FR-TYP-12 AC-5…AC-11,
//! docs/acceptance/type-moves.md FR-STO-04 AC-15…AC-17, FR-INB-02 AC-21): the types fixture in a temporary directory and
//! expected-byte helpers for the `review` entry. No AC assertions here: a panic in this file is a setup failure, never a
//! red test (tools/qa CONTRACT §5.2).
#![allow(dead_code)]

use std::path::PathBuf;

use crate::common::{copy_dir, repo_root, Sandbox};
use tegg_core::Core;

pub const PORADA_T: &str = "Schůzky/2026-10-07 Porada.md";
pub const PRAZDNA: &str = "Schůzky/Prázdná schůzka.md";
pub const VE_STRANKACH: &str = "Pages/Schůzka ve stránkách.md";
pub const NAPAD_T: &str = "Nápady/Nápad k ověření.md";
pub const T_NAPAD: &str = "_templates/Nápad/Nápad.md";
pub const SCHUZKA_YML: &str = ".tegg/types/schůzka.yml";
pub const NAPAD_YML: &str = ".tegg/types/nápad.yml";
pub const PRAZDNY_YML: &str = ".tegg/types/prázdný.yml";
pub const PAGE_YML: &str = ".tegg/types/page.yml";
/// The three Schůzky of the types fixture.
pub const THREE: [&str; 3] = [PORADA_T, PRAZDNA, VE_STRANKACH];

/// tests/fixtures/vaults/types plus new-empty/.tegg in `<sandbox>/Typy` (types.md "Fixtures").
pub fn types_vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Typy");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("types"), &root, &[]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
/// The fixture text of a vault path.
pub fn ty(rel: &str) -> String {
    std::fs::read_to_string(repo_root().join("tests/fixtures/vaults/types").join(rel)).expect("setup: fixture file")
}
pub fn swap(text: &str, from: &str, to: &str) -> String {
    if text.matches(from).count() != 1 {
        panic!("setup: {from:?} must occur once");
    }
    text.replacen(from, to, 1)
}
/// `text` with `line` (no line end) as its last frontmatter entry, with the file's own line ends.
pub fn last_entry(text: &str, line: &str) -> String {
    let (close, nl) = match (text.find("\n---\n"), text.find("\r\n---\r\n")) {
        (_, Some(i)) => (i + 2, "\r\n"),
        (Some(i), None) => (i + 1, "\n"),
        _ => panic!("setup: no frontmatter"),
    };
    format!("{}{line}{nl}{}", &text[..close], &text[close..])
}
/// The type file's text with its review workflow on / off.
pub fn review_on(yml: &str) -> String {
    swap(yml, "\nreview: false\n", "\nreview: true\n")
}
pub fn review_off(yml: &str) -> String {
    swap(yml, "\nreview: true\n", "\nreview: false\n")
}
/// A small object of `type` with `lines` before `created`.
pub fn object(n: u8, r#type: &str, title: &str, lines: &str) -> String {
    format!("---\nid: 01JB0T00000000000000RS{n:04}\ntype: {}\ntitle: {title}\n{lines}created: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-02T08:00:00+02:00\n---\nText: {title}.\n", r#type)
}
/// The vault paths now in the Inbox, NFC, sorted.
pub fn inbox(core: &Core) -> Vec<String> {
    let mut v: Vec<String> = core.inbox_list().iter().map(|r| tegg_format::nfc(&r.path)).collect();
    v.sort();
    v
}
