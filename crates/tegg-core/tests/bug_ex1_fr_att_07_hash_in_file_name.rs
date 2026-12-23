//! Regression (FR-ATT-07, FR-EXP-02 AC-4; found while building slice EX-1): a file whose own name holds `#`
//! (`Řeka č. 2 (1)#.png`, linked as `%23`) was reported as missing, because everything from the `#` was read as a heading.
//! It was neither shown in the note nor exported.

mod common;
mod trash6a_setup;

use common::*;
use tegg_core::LinkKind;
use tegg_format::nfc;
use trash6a_setup::*;

const NOTE: &str = "Pages/Zdroj.md";
const FILE: &str = "_attachments/Řeka č. 2 (1)#.png";

#[test]
fn bug_ex1_fr_att_07_a_file_with_a_hash_in_its_name_is_found() {
    let sb = sandbox();
    let root = tm_vault(&sb);
    write_raw(&root, FILE, b"png");
    write_raw(&root, "_attachments/Mapa.png", b"png");
    // A note named like the part before the `#`: the file still wins, as its whole name is written.
    write_raw(&root, "Pages/Řeka č. 2 (1).md", "---\nid: 01JB6A0000000000000000Z102\ntype: page\ntitle: Řeka č. 2 (1)\n---\n".as_bytes());
    write_raw(&root, "Pages/Plán.md", "---\nid: 01JB6A0000000000000000Z103\ntype: page\ntitle: Plán\n---\n".as_bytes());
    write_raw(&root, NOTE, "---\nid: 01JB6A0000000000000000Z101\ntype: page\ntitle: Zdroj\n---\n![Řeka](../_attachments/%C5%98eka%20%C4%8D.%202%20%281%29%23.png)\n".as_bytes());
    let core = open(&root, &sb);
    let resolve = |target: &str| {
        let t = core.resolve_links(NOTE, &strs(&[target])).remove(0);
        (t.kind, t.path.map(|p| nfc(&p)))
    };
    let file = || (LinkKind::Media, Some(FILE.to_string()));
    assert_eq!(resolve("../_attachments/Řeka č. 2 (1)#.png"), file(), "by its path");
    assert_eq!(resolve("Řeka č. 2 (1)#.png"), file(), "by its name");
    // `#` still starts a heading or a page everywhere else.
    assert_eq!(resolve("Mapa.png#x.y"), (LinkKind::Media, Some("_attachments/Mapa.png".to_string())), "a file and a part of it");
    assert_eq!(resolve("Plán#1.2"), (LinkKind::Note, Some("Pages/Plán.md".to_string())), "a note and its heading");
}
