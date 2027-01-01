//! Lists and headings in a table cell (D-3608), the core's side (L1): FR-EDT-02 AC-41 (excerpts and the search text keep
//! the words of two items or lines apart) and AC-46 (a link and a tag in an item count). docs/acceptance/editor.md;
//! interface docs/contracts/tables.md §4, last paragraph. The TypeScript side is
//! packages/doc/test/table_cell_blocks.ac.test.ts. Written from the ACs and the contract only (D-61).

use tegg_format::plain::plain_blocks;
use tegg_format::*;

/// Each excerpt block as its text, a link as `<n>`.
fn texts(x: &Extracted) -> Vec<String> {
    x.blocks
        .iter()
        .map(|b| {
            b.segments
                .iter()
                .map(|s| match s {
                    Segment::Text { text, .. } => text.clone(),
                    Segment::Link { link, .. } => format!("<{link}>"),
                })
                .collect()
        })
        .collect()
}
fn table(cell: &str) -> String {
    format!("| Č | D |\n|---|---|\n| {cell} | ž |\n")
}

#[test]
fn fr_edt_02_ac41_block_texts_keep_the_words_apart() {
    for (cell, want) in [
        ("<h3>Plán</h3><ul><li>**Hala** [Cíl](./Cíl.md)</li><li>Sál #projekt</li></ul>pak", "Plán Hala <0> Sál #projekt pak · ž"),
        ("<OL start=\"3\"><LI>[Cíl](./Cíl.md)</LI><LI>Hala<br>patro</LI></OL>", "<0> Hala patro · ž"),
        ("[Cíl](./Cíl.md)<BR />Hala<ul><li>Sál<ul><li>Dvůr</li></ul></li></ul>", "<0> Hala Sál Dvůr · ž"),
    ] {
        assert_eq!(texts(&extract(table(cell).as_bytes(), "Malá")), vec![want.to_string()], "{cell}");
    }
}

#[test]
fn fr_edt_02_ac41_plain_blocks_keep_the_words_apart() {
    for (cell, want) in [
        ("<h3>Plán</h3><ul><li>**Hala**</li><li>Sál</li></ul>pak", "Plán Hala Sál pak"),
        ("<ol><li>Žižkov</li><li>Čáslav<br/>patro</li></ol>", "Žižkov Čáslav patro"),
    ] {
        let joined = plain_blocks(&table(cell)).join("\n");
        assert!(joined.contains(want), "{cell}: {want:?} is in {joined:?}");
        assert!(!joined.contains('<'), "{cell}: no tag in {joined:?}");
    }
}

#[test]
fn fr_edt_02_ac46_a_link_and_a_tag_in_an_item_are_found() {
    let x = extract(table("<ul><li>[C# tips](./C%20tips.md)</li><li> #projekt</li></ul><h3>[[Cíl]]</h3>").as_bytes(), "Malá");
    let links: Vec<&str> = x.links.iter().map(|l| l.target.as_str()).collect();
    assert_eq!(links.len(), 2, "both links: {links:?}");
    assert!(links[0].contains("tips"), "the item's link: {links:?}");
    assert_eq!(links[1], "Cíl", "the heading's link");
    assert_eq!(x.tags, vec!["projekt".to_string()], "the item's tag");
    assert_eq!(x.links.iter().map(|l| l.block).collect::<Vec<_>>(), vec![Some(0), Some(0)], "both in the row's block");
    assert_eq!(texts(&x), vec!["<0> #projekt <1> · ž".to_string()], "the row's text");
}
