//! Regression tests for the QA review of slice EX-1 (qa/reviews/slice-ex-1-build.md; FR-EXP-02 AC-3, AC-9, FR-EXP-03 AC-1).

mod common;
mod trash6a_setup;

use common::*;
use tegg_core::export::{place_pdf, ExportError};
use tegg_core::LinkKind;
use tegg_format::nfc;
use trash6a_setup::*;

/// A small complete PDF: its cross-reference table is where `startxref` says.
fn pdf() -> Vec<u8> {
    let body = "%PDF-1.3\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\n";
    format!("{body}xref\n0 1\n0000000000 65535 f \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n{}\n%%EOF\n", body.len()).into_bytes()
}

/// On a full disk macOS reports a printed PDF as done although its end is missing, and that file replaced the good one (T1).
#[test]
fn bug_ex1_fr_exp_02_a_cut_pdf_never_replaces_the_old_file() {
    let sb = sandbox();
    let (vault, out) = (sb.base.join("Zahrada"), sb.base.join("Venku"));
    for d in [&vault, &out] {
        std::fs::create_dir_all(d).expect("setup: folder");
    }
    let (dest, made) = (out.join("Plán.pdf"), out.join(".tegg-export-1.tmp"));
    let whole = pdf();
    std::fs::write(&made, &whole).expect("setup: made");
    place_pdf(&vault, &made, &dest).expect("a whole PDF is placed");
    assert_eq!(std::fs::read(&dest).expect("dest"), whole);

    let mut moved = whole.clone();
    moved.splice(20..20, *b"0123456789");
    let other = [b"PK\x03\x04".as_slice(), &whole[4..]].concat();
    let cases: [(&str, &[u8]); 6] =
        [("empty", b""), ("only its start", &whole[..60]), ("without its last line", &whole[..whole.len() - 7]), ("only its end", &whole[whole.len() - 30..]), ("its table is elsewhere", &moved), ("no PDF", &other)];
    for (what, bytes) in cases {
        std::fs::write(&made, bytes).expect("setup: made");
        let r = place_pdf(&vault, &made, &dest);
        assert!(matches!(r, Err(ExportError::Io(_))), "{what}: {r:?}");
        assert_eq!(std::fs::read(&dest).expect("dest"), whole, "{what}: the old file stays");
        assert!(!made.exists(), "{what}: the cut file is removed");
    }
    // In the vault nothing is removed, whatever it is.
    let inside = vault.join("Pages.pdf");
    std::fs::write(&inside, b"cut").expect("setup: in the vault");
    assert!(matches!(place_pdf(&vault, &inside, &dest), Err(ExportError::InVault)));
    assert!(inside.exists());
}

/// `![text][label]` in an embedded note: its file wasn't resolved, so the export named it as missing.
#[test]
fn bug_ex1_fr_exp_02_files_of_references_resolve_in_embedded_notes() {
    let sb = sandbox();
    let root = tm_vault(&sb);
    write_raw(&root, "_attachments/Mapa.png", b"png");
    write_raw(&root, "Pages/Cil.md", "---\nid: 01JB6A0000000000000000Z104\ntype: page\ntitle: Cil\n---\n".as_bytes());
    write_raw(&root, "Pages/Zdroj.md", "---\nid: 01JB6A0000000000000000Z101\ntype: page\ntitle: Zdroj\n---\n![m][m] a [c][] a [w][w].\n\n[m]: ../_attachments/Mapa.png\n[c]: Cil.md\n[w]: https://example.com\n".as_bytes());
    let core = open(&root, &sb);
    let n = core.embed_load_with(&["Pages/Zdroj.md".to_string()], true).remove(0);
    let got: Vec<_> = n.links.iter().map(|l| (nfc(&l.target), l.kind.clone(), l.path.as_deref().map(nfc))).collect();
    assert_eq!(got, [("../_attachments/Mapa.png".to_string(), LinkKind::Media, Some("_attachments/Mapa.png".to_string())), ("Cil.md".to_string(), LinkKind::Note, Some("Pages/Cil.md".to_string()))]);
}
