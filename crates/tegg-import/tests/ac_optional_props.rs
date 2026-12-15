//! Slice NH, part three (NH-3), the Capacities import (L4): docs/acceptance/note-header.md FR-TYP-08 AC-23 (D-3314): a type
//! the import creates leaves Aliases or Source out of `removed` when an imported object of the type has a value for it.
//! Interface: docs/contracts/note-header.md §3.5, docs/contracts/v1-import.md §16.1. Written from the criteria, the contract
//! and the fixtures only (D-61, D-62); the exports are temporary copies, and the values are written at runtime.

mod common;

use std::path::Path;

use common::*;
use tegg_import::Mapping;

const C02: &str = "c02-typed-frontmatter";

fn import(sb: &Sandbox, src: &Path) -> Result<Imported, String> {
    import_new(sb, src, SPACE, &Mapping::default(), &env(sb)?)
}
/// The `removed:` line of a type file in the imported vault ("" when it has none).
fn removed(run: &Imported, key: &str) -> String {
    match read_text(&run.root, &format!(".tegg/types/{key}.yml")) {
        Some(t) => t.lines().filter(|l| l.starts_with("removed:")).collect::<Vec<_>>().join("|"),
        None => format!("<no {key}.yml>"),
    }
}

#[test]
fn fr_typ_08_ac23_an_imported_type_keeps_the_ones_its_objects_use() {
    // `line` goes into Book 1 of 6; every other Book has neither.
    for (line, want) in [
        ("", "removed: [aliases, source]"),
        ("source: Antikvariát v Brně\n", "removed: [aliases]"),
        ("aliases: [Stará kniha]\n", "removed: [source]"),
        ("aliases: [Stará kniha]\nsource: Antikvariát v Brně\n", ""),
        // Empty values aren't values.
        ("source: ''\naliases: []\n", "removed: [aliases, source]"),
    ] {
        let sb = sandbox();
        let src = source(&sb, C02);
        edit(&src, "PKM/Books/Book 1.md", "finished:", &format!("{line}finished:"));
        let run = ok!(import(&sb, &src), "import c02");
        assert_eq!(removed(&run, "book"), want, "Book with {line:?} in one object");
        assert_eq!(removed(&run, "idea"), "removed: [aliases, source]", "Idea's objects have neither ({line:?})");
        for k in ["page", "task", "tag", "image"] {
            let rel = format!("types/{k}.yml");
            assert_eq!(read_bytes(&run.root, &format!(".tegg/{rel}")), read_bytes(&repo_root().join("tests/fixtures/vaults/new-vault/.tegg"), &rel), "{k}.yml is a new vault's ({line:?})");
        }
    }
}

#[test]
fn fr_typ_08_ac23_a_source_in_the_export_keeps_source_on_its_type() {
    let sb = sandbox();
    let run = ok!(import_fixture(&sb, "c14-reserved-keys"), "import c14 (an Idea with `source: kniha`)");
    let text = some!(read_text(&run.root, "Ideas/Feedback loops.md"), "the Idea");
    assert_eq!(fm_get(&text, "source").as_deref(), Some("kniha"), "its value is imported");
    assert_eq!(removed(&run, "idea"), "removed: [aliases]", "so Idea has Source");
}
