//! Slice SM-1, L1: standard Markdown and notes saved by Google Docs in `tegg-format`
//! (docs/acceptance/standard-markdown.md FR-FMT-14 AC-1, AC-2, AC-5…AC-8, AC-10, AC-11; contract
//! docs/contracts/standard-markdown.md §1, §2, §4). The expectations are the corpus tests/fixtures/format/standard/ (its
//! README.md), which packages/doc/test/standard_*.ac.test.ts reads too, so both readers are held to one result. `extract`
//! gets the file's own bytes: it cleans a Docs-saved note itself (§1). Written from the ACs and the contract only (D-61);
//! links that start with `./` or `../` are read since D-3168, so each test also holds a part SM-1 adds.

use std::path::PathBuf;

use serde_json::{json, Value};
use tegg_format::excerpt::{BlockKind, Segment};
use tegg_format::plain::plain_blocks;
use tegg_format::{extract, undocs, Extracted};

const MARKED: [&str; 6] = ["standard-forms", "standard-forms-2", "header-hard-breaks", "header-blank-lines", "header-values", "written-note"];

fn format_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../tests/fixtures/format")
}
fn read(rel: &str) -> String {
    String::from_utf8(std::fs::read(format_dir().join(rel)).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))).expect("setup: UTF-8")
}
fn corpus(rel: &str) -> Value {
    serde_json::from_str(&read(rel)).expect("setup: JSON")
}
fn ex(text: &str) -> Extracted {
    extract(text.as_bytes(), "Poznámka")
}
fn links(x: &Extracted) -> Vec<Value> {
    x.links.iter().map(|l| json!({ "target": l.target, "subpath": l.subpath, "alias": l.alias, "embed": l.embed, "markdown": l.markdown, "attribute": l.attribute })).collect()
}
fn is_relative(l: &Value) -> bool {
    l["target"].as_str().is_some_and(|t| t.starts_with("./") || t.starts_with("../"))
}
fn list(v: &Value) -> Vec<Value> {
    match v.as_array() {
        Some(a) => a.clone(),
        None => panic!("setup: expected.json: not a list: {v}"),
    }
}
/// The records and tags of a corpus file against expected.json.
fn check_file(expected: &Value, rel: &str) {
    let want = &expected["files"][rel];
    let x = ex(&read(rel));
    assert_eq!(links(&x), list(&want["links"]), "{rel}: link records");
    assert_eq!(json!(x.tags), want["tags"], "{rel}: tags");
}

// ------------------------------------------------------------------------------------------------ AC-1, AC-2

#[test]
fn fr_fmt_14_ac1_relative_links_are_note_links() {
    let expected = corpus("standard/expected.json");
    for rel in ["google-docs/link-forms.before.md", "google-docs/link-forms.docs.md"] {
        let x = ex(&read(rel));
        let got: Vec<Value> = links(&x).into_iter().filter(is_relative).collect();
        assert_eq!(got, list(&expected["relative"][rel]), "{rel}: B, C, D, G, I, J and the image L");
        assert!(x.links.iter().all(|l| l.alias.as_deref() != Some("no ext")), "{rel}: F (no `.md`) is no note link (contract §10)");
    }
}

#[test]
fn fr_fmt_14_ac2_encoded_paths_resolve() {
    let expected = corpus("standard/expected.json");
    check_file(&expected, "standard/links.md");
    let mut targets: Vec<String> = ex(&read("standard/images.md")).links.iter().map(|l| l.target.clone()).filter(|t| t.starts_with("..")).collect();
    targets.dedup();
    assert_eq!(targets, vec!["../_attachments/záhon.png".to_string()], "images.md: `z%C3%A1hon.png` and `<…/záhon.png>` are one file");
}

// ------------------------------------------------------------------------------------------------ AC-5, AC-6

#[test]
fn fr_fmt_14_ac5_standard_images_are_shown() {
    check_file(&corpus("standard/expected.json"), "standard/images.md");
}

#[test]
fn fr_fmt_14_ac6_standard_pdf_links() {
    check_file(&corpus("standard/expected.json"), "standard/pdfs.md");
}

// ------------------------------------------------------------------------------------------------ AC-7, AC-8

fn pairs(starts: &str) -> Vec<(String, String, String)> {
    let s = |v: &Value| v.as_str().map(str::to_string).unwrap_or_else(|| panic!("setup: pairs"));
    let out: Vec<_> = list(&corpus("standard/expected.json")["pairs"]).iter().map(|p| (s(&p["name"]), s(&p["label"]), s(&p["old"]))).filter(|p| p.1.starts_with(starts)).collect();
    if out.is_empty() {
        panic!("setup: no pairs for {starts}");
    }
    out
}

#[test]
fn fr_fmt_14_ac7_callout_labels() {
    let expected = corpus("standard/expected.json");
    check_file(&expected, "standard/callouts.md");
    for (name, label, old) in pairs("> ") {
        let (a, b) = (ex(&label), ex(&old));
        assert_eq!((links(&a), &a.tags), (links(&b), &b.tags), "{name}: the same links and tags");
        assert_eq!(a.blocks, b.blocks, "{name}: the same excerpt blocks, without the label's word and `**` (RT-5)");
    }
    for word in ["Note", "Abstract", "Info", "Todo", "Tip", "Success", "Question", "Warning", "Failure", "Danger", "Bug", "Example", "Quote"] {
        for text in [format!("> **{word}: [[Brno]]**\n"), format!("> **{word}**  \n> [[Brno]]\n")] {
            let kinds: Vec<BlockKind> = ex(&text).blocks.iter().map(|b| b.kind).collect();
            assert_eq!(kinds, vec![BlockKind::Callout], "{text:?}");
        }
    }
    for text in ["> **Important: [[Brno]]**\n", "> **note: [[Brno]]**\n", "> **Note: a** [[Brno]]\n", "> **Poznámka: [[Brno]]**\n", "> **Note:[[Brno]]**\n"] {
        let kinds: Vec<BlockKind> = ex(text).blocks.iter().map(|b| b.kind).collect();
        assert_eq!(kinds, vec![BlockKind::Quote], "{text:?} is a plain quote");
    }
}

#[test]
fn fr_fmt_14_ac8_mindmap_labels() {
    let expected = corpus("standard/expected.json");
    let map = "Úvod.\n\n**Mindmap: spider**\n\n- Brno\n  - Hrad\n\nKonec.\n";
    // As in the old form, a map isn't part of the related notes' text, and neither is its label.
    assert_eq!(plain_blocks(map), vec!["Úvod.".to_string(), "Konec.".to_string()], "`plain_blocks` skips a labelled map");
    assert_eq!(plain_blocks("**Mindmap**\n\nOdstavec.\n\n- bod\n"), vec!["Mindmap".to_string(), "Odstavec.".to_string(), "bod".to_string()], "a label without its list is a paragraph");
    check_file(&expected, "standard/mindmaps.md");
    for (name, label, old) in pairs("**Mindmap") {
        let (a, b) = (ex(&label), ex(&old));
        assert_eq!((links(&a), &a.tags, &a.blocks), (links(&b), &b.tags, &b.blocks), "{name}: links, tags and excerpt blocks");
        assert_eq!(plain_blocks(&label), plain_blocks(&old), "{name}: plain text");
        assert!(a.blocks.iter().all(|b| b.kind == BlockKind::ListItem && b.segments.iter().any(|s| matches!(s, Segment::Link { .. }))), "{name}: the nodes are list items");
    }
}

// ------------------------------------------------------------------------------------------------ AC-10

#[test]
fn fr_fmt_14_ac10_undocs_gives_the_golden_files() {
    for name in MARKED {
        assert_eq!(undocs(&read(&format!("google-docs/{name}.docs.md"))), read(&format!("standard/undocs/{name}.md")), "{name}");
    }
    let bad: Vec<Value> = list(&corpus("standard/undocs-cases.json")["cases"])
        .iter()
        .filter(|c| c["rule"] != "mark")
        .filter_map(|c| {
            let got = undocs(c["input"].as_str().unwrap_or_default()).into_owned();
            (json!(got) != c["output"]).then(|| json!({ "case": c["name"], "got": got, "want": c["output"] }))
        })
        .collect();
    assert_eq!(bad, Vec::<Value>::new(), "the shared cases");
}

#[test]
fn fr_fmt_14_ac10_docs_saved_note_reads_whole() {
    let expected = corpus("standard/expected.json");
    for name in MARKED {
        let (was, now) = (ex(&read(&format!("google-docs/{name}.before.md"))), ex(&read(&format!("google-docs/{name}.docs.md"))));
        assert_eq!(now.frontmatter_error, None, "{name}: the header is valid");
        let mut attributes = was.attributes.clone();
        // D-3195: `\\n` in double quotes is always a line break after Docs, so this one path, quoted before SM-2, is misread (AP-2562).
        if let Some(a) = attributes.as_mut().filter(|_| name == "header-values") {
            assert_eq!(a["path-q"], "C:\\dir\\new", "setup: path-q");
            a["path-q"] = json!("C:\\dir\new");
        }
        assert_eq!((&now.id, &now.r#type, &now.title, &now.attributes), (&was.id, &was.r#type, &was.title, &attributes), "{name}: the same properties");
    }
    for name in ["standard-forms", "standard-forms-2", "header-values"] {
        check_file(&expected, &format!("google-docs/{name}.before.md"));
        check_file(&expected, &format!("google-docs/{name}.docs.md"));
    }
}

#[test]
fn fr_fmt_14_ac10_positions_are_those_of_the_cleaned_text() {
    let x = ex(&read("google-docs/standard-forms.docs.md"));
    let golden = read("standard/undocs/standard-forms.md");
    let lines: Vec<&str> = golden.split('\n').collect();
    let at: Vec<bool> = x.links.iter().map(|l| lines.get(l.at.line as usize - 1).and_then(|t| t.get(l.at.byte as usize..)).is_some_and(|t| t.starts_with('[') || t.starts_with("!["))).collect();
    assert_eq!(at, vec![true; 6], "every record points at its link in the cleaned text (§1)");
}

// ------------------------------------------------------------------------------------------------ AC-11

#[test]
fn fr_fmt_14_ac11_escapes_mean_text_without_the_mark() {
    for c in list(&corpus("standard/undocs-cases.json")["cases"]).iter().filter(|c| c["rule"] == "mark") {
        assert_eq!(json!(undocs(c["input"].as_str().unwrap_or_default())), c["input"], "{}", c["name"]);
    }
    let x = ex(&read("standard/escapes.md"));
    assert_eq!((links(&x), x.tags), (vec![], vec![]), "escaped brackets and hashes are text");
    let mut files = Vec::new();
    let mut dirs = vec![format_dir().join("roundtrip"), format_dir().join("google-docs")];
    while let Some(d) = dirs.pop() {
        for e in std::fs::read_dir(&d).expect("setup: read_dir") {
            let p = e.expect("setup: entry").path();
            if p.is_dir() {
                dirs.push(p);
            } else if p.extension().is_some_and(|e| e == "md") {
                files.push(p);
            }
        }
    }
    let mut cleaned: Vec<String> = files
        .iter()
        .filter(|p| {
            let t = String::from_utf8(std::fs::read(p).expect("setup: read")).expect("setup: UTF-8");
            undocs(&t) != t
        })
        .map(|p| p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default())
        .collect();
    cleaned.sort();
    let mut want: Vec<String> = MARKED.iter().map(|n| format!("{n}.docs.md")).collect();
    want.sort();
    assert_eq!(cleaned, want, "only the notes Docs saved with a readable header are cleaned");
}
