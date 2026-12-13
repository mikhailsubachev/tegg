//! Slice SM-2, L4 (the Capacities importer): FR-FMT-14 AC-27 (docs/acceptance/standard-markdown-writing.md; D-3113;
//! docs/contracts/standard-markdown-writing.md §4): an imported vault is in the forms of SM3 and the header layout of SM4.
//! The expected headers are those of tests/fixtures/import/capacities-expected/ in SM4's layout; the expected bodies are
//! written out here. Written from the ACs, the contract and the fixtures only (D-61).
//!
//! Reading (reported): the link whose text holds brackets (c22, `[viz [poznámka] zde](…)`), which the importer kept as a
//! Markdown link before, is checked only for its target: the contract doesn't say whether its text gets escapes.

#[macro_use]
mod common;

use common::*;
use tegg_core::LinkKind;
use tegg_format::{extract, nfc};
use tegg_import::LinkOutcome;

/// A header of one-line entries in SM4's layout, the body after it left out.
fn sm4_header(old: &str) -> String {
    let inner = old.strip_prefix("---\n").and_then(|t| t.split_once("\n---\n")).map(|(h, _)| h).unwrap_or_default();
    assert_setup(!inner.is_empty() && inner.lines().all(|l| l.contains(": ")), "the expected file has a header of one-line entries");
    format!("---\n{}\n---\n", inner.lines().map(|l| format!("{l}  \n")).collect::<String>())
}
fn after_header(text: &str) -> String {
    text.split_once("\n---\n").map(|(_, b)| b.to_string()).unwrap_or_default()
}
/// Why a written note's header isn't in SM4's layout.
fn header_fault(text: &str) -> Option<String> {
    let Some((inner, _)) = text.strip_prefix("---\n").and_then(|t| t.split_once("\n---\n")) else { return Some("no header".into()) };
    let lines: Vec<&str> = inner.split('\n').collect();
    if lines.last() != Some(&"") {
        return Some("no empty line before the closing ---".into());
    }
    for w in lines.windows(2) {
        let (l, next) = (w[0], w[1]);
        let fault = if l.is_empty() {
            false
        } else if let Some(item) = l.strip_prefix("- ") {
            item.ends_with(' ') || !(next.is_empty() || next.starts_with("- "))
        } else if l.ends_with(':') {
            !next.starts_with("- ")
        } else {
            l.starts_with(' ') || !l.ends_with("  ") || l.ends_with("   ")
        };
        if fault {
            return Some(format!("{l:?} then {next:?}"));
        }
    }
    None
}

#[test]
fn fr_fmt_14_ac27_importer_writes_standard_forms() {
    let sb = sandbox();
    let run = ok!(import_weblinks_as_pages(&sb, &fixtures().join("c09-unresolved-links")), "import c09");
    let old = some!(read_text(&expected_dir("c09-unresolved-links"), "Daily/2026-02-01.md"), "the expected day");
    let want = sm4_header(&old) + "\nMentioned [2026-02-03](./2026-02-03.md) and a missing [[NOTE/3f2c9a1e-0000-4000-8000-000000000001]].\n\nAlso [Lisbon](../Trips/Lisbon.md) and [[Never exported]].\n";
    assert_eq!(read_text(&run.root, "Daily/2026-02-01.md"), Some(want), "a day, a note in another folder, and two links without a target, which stay");

    let sb = sandbox();
    let run = ok!(import_fixture(&sb, "c15-common-attributes"), "import c15");
    let old = some!(read_text(&expected_dir("c15-common-attributes"), "Pages/Garden plan.md"), "the expected page");
    assert_eq!(read_text(&run.root, "Pages/Garden plan.md"), Some(sm4_header(&old) + &after_header(&old)), "a header with lists in brackets");

    let sb = sandbox();
    let run = ok!(import_weblinks_as_pages(&sb, &fixtures().join("c22-link-shapes")), "import c22");
    let old = some!(read_text(&expected_dir("c22-link-shapes"), "Pages/Tvary odkazů.md"), "the expected page");
    let got = some!(read_text(&run.root, "Pages/Tvary odkazů.md"), "the imported page");
    let body = after_header(&old)
        .replace("v odkazu: [[Cíl|logo]]", "v odkazu: [logo](./Cíl.md)")
        .replace("[[Cíl|první řádek druhý řádek]]", "[první řádek druhý řádek](./Cíl.md)")
        .replace("[[Cíl|tučný cíl]]", "[tučný cíl](./Cíl.md)");
    let brackets = |t: &str| t.lines().filter(|l| !l.starts_with("Závorky v textu: ")).collect::<Vec<_>>().join("\n");
    assert_eq!(brackets(&got), brackets(&(sm4_header(&old) + &body)), "links with their own text; code and the web address stay");
    let core = ok!(open_core(&run.root, &sb.dirs), "open the written vault");
    let to: Vec<Option<String>> = extract(got.as_bytes(), "x").links.iter().map(|l| core.resolve_links("Pages/Tvary odkazů.md", &[l.target.clone()]).remove(0).path.map(|p| nfc(&p))).collect();
    assert_eq!(to, vec![Some("Pages/Cíl.md".to_string()); 4], "the four links lead to Cíl, the one with brackets too");
}

#[test]
fn fr_fmt_14_ac27_media_in_the_standard_form() {
    let sb = sandbox();
    let run = ok!(import_fixture(&sb, "c05-media-objects"), "import c05");
    let body = |p: &str| read_text(&run.root, p).map(|t| after_header(&t));
    assert_eq!(body("Pages/Trip notes.md").as_deref(), Some("\n![Mapa řeky](../_attachments/Mapa%20řeky.jpeg)\n\n[Mapa řeky](../Images/Mapa%20řeky.md)\n"), "an image and a link to its object");
    assert_eq!(body("Images/Mapa řeky.md").as_deref(), Some("\n\nMedia: ![Mapa řeky](../_attachments/Mapa%20řeky.jpeg)\n"), "an image inside a line");
    assert_eq!(body("Images/Untitled (44).md").as_deref(), Some("![Untitled (44)](../_attachments/Untitled%20%2844%29.png)\n"), "the object made for a file without a note");
    assert!(body("PDFs/Manual.md").unwrap_or_default().starts_with("\n\nMedia: [Manual.pdf](../_attachments/Manual.pdf)\n"), "a PDF: {:?}", body("PDFs/Manual.md"));
    assert!(some!(read_text(&run.root, "Images/Mapa řeky.md"), "the object").contains("\nfile: \"[[Mapa řeky.jpeg]]\"  \n"), "a property keeps `[[…]]` (D-3108)");
}

#[test]
fn fr_fmt_14_ac27_the_same_objects_links_and_counts() {
    for fixture in FIXTURES {
        let sb = sandbox();
        let run = ok!(import_weblinks_as_pages(&sb, &fixtures().join(fixture)), format!("import {fixture}"));
        let core = ok!(open_core(&run.root, &sb.dirs), format!("{fixture}: open the written vault"));
        let mut faults = Vec::new();
        for p in files(&run.root).iter().filter(|p| p.ends_with(".md") && !p.starts_with('.')) {
            let text = some!(read_text(&run.root, p), p);
            if let Some(f) = header_fault(&text) {
                faults.push(format!("{p}: {f}"));
            }
            for l in extract(text.as_bytes(), "x").links.iter().filter(|l| !l.markdown && l.attribute.is_none()) {
                let kind = core.resolve_links(p, &[l.target.clone()]).remove(0).kind;
                if kind != LinkKind::Unresolved && !(l.embed && kind == LinkKind::Note) {
                    faults.push(format!("{p}: [[{}]] leads to a {kind:?} and is still in the old form", l.target));
                }
            }
        }
        assert!(faults.is_empty(), "{fixture}:\n{}", faults.join("\n"));
        // As before (FR-IMP-10 AC-10, FR-IMP-05 AC-6): each planned link leads to the planned file, and the report's links
        // without a target are the vault's broken links.
        let mut lost = Vec::new();
        for l in run.plan.links.iter().filter(|l| matches!(l.outcome, LinkOutcome::Resolved | LinkOutcome::Ambiguous)) {
            let (to, from) = (some!(l.to.clone(), &l.written), path_of(&run.plan, &l.note).unwrap_or_default());
            if !core.backlinks(&to).iter().any(|b| nfc(b) == from) {
                lost.push(format!("{from}: {}", l.written));
            }
        }
        assert_eq!(lost, Vec::<String>::new(), "{fixture}: links that lost their target");
        assert_eq!(run.report.phase, tegg_jobs::Phase::Done, "{fixture}");
    }
}
