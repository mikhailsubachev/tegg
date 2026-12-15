//! QA review of slice NH part three (qa/reviews/slice-nh-build.md F3): a vault's type whose file has a `source` item still
//! takes no imported property onto it: the export's own `source` goes there, and one key is never written twice.
mod common;

use common::*;
use tegg_import::{Control, ImportError, MappingEntry, MappingReason, Target};

#[test]
fn bug_nhqa_fr_imp_08_source_and_aliases_are_never_targets() {
    for key in ["source", "aliases"] {
        let sb = sandbox();
        let root = existing_vault(&sb);
        let yml = some!(read_text(&root, ".tegg/types/book.yml"), "book.yml");
        let multiple = if key == "aliases" { "    multiple: true\n" } else { "" };
        std::fs::write(root.join(".tegg/types/book.yml"), format!("{}\n  - key: {key}\n    name: Vlastní\n    type: text\n{multiple}", yml.trim_end())).expect("setup: book.yml");
        let core = ok!(open_core(&root, &sb.dirs), "open");
        let env = ok!(env(&sb), "env");
        let scan = ok!(scan_of(&fixtures().join("c02-typed-frontmatter"), &env), "scan c02");
        let m = ok!(mapping(&format!(r#"{{"types":{{"Book":{{"attributes":{{"author":{{"to":{{"kind":"existing","key":"{key}"}}}}}}}}}}}}"#)), "the mapping");
        let r = tegg_import::plan(&scan, SPACE, &Target::Existing(&core), &m, &env, &Control::default()).err();
        assert_eq!(r, Some(ImportError::InvalidMapping { entry: MappingEntry { source_type: "Book".into(), attribute: Some("author".into()) }, reason: MappingReason::ReservedKey }), "{key}");
    }
}
