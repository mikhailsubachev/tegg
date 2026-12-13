//! A quote or list item that holds a code block ended its container too late: blocks after it kept its kind.
use tegg_format::{extract, BlockKind};

#[test]
fn bug_sm1_fr_lnk_01_block_kinds_after_code_in_a_container() {
    for text in ["> ```\n> kód\n> ```\n\nPotom [[Brno]].\n", "- bod\n\n  ```\n  kód\n  ```\n\nPotom [[Brno]].\n", "- ```\n  kód\n  ```\n\nPotom [[Brno]].\n"] {
        let kinds: Vec<BlockKind> = extract(text.as_bytes(), "x").blocks.iter().map(|b| b.kind).collect();
        assert_eq!(kinds, vec![BlockKind::Paragraph], "{text:?}");
    }
}
