//! Slice SM-1, L1 (the jobs): renames and moves with standard links, images and PDFs, and with a note Google Docs saved
//! (docs/acceptance/standard-markdown.md FR-FMT-14 AC-10, AC-12, AC-13; contract docs/contracts/standard-markdown.md §1
//! "Jobs", §7, D-3162), on the fixture tests/fixtures/vaults/standard-moves/ (its README.md) with the real `@tegg/doc`
//! engine. The last test holds the two `undocs` to one result on random texts (§8). Written from the ACs and the contract
//! only (D-61). Renames of `./` and `../` links work since D-3168, so each test also holds a part SM-1 adds.

#[macro_use]
mod common;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use common::*;
use tegg_core::{Core, LinkKind};
use tegg_format::{extract, nfc};
use tegg_jobs::{JobOp, Phase, TextOp, Transformed, Transformer};

const ROZCESTNIK: &str = "Pages/Rozcestník.md";
const SOUSED: &str = "Pages/Soused.md";
const LISTKY: &str = "Tasks/Koupit lístky (2).md";
const RICKA: &str = "Quick Notes/Nápad řeky.md";
const NOTES: [&str; 4] = [ROZCESTNIK, SOUSED, LISTKY, RICKA];

fn vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Odkazy");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    copy_dir(&fx.join("standard-moves"), &root, &["README.md"]);
    for (from, to) in [("záhon.png", "_attachments/plán.png"), ("Rozpočet.pdf", "_attachments/smlouva.pdf")] {
        write_raw(&root, to, &std::fs::read(fx.join("trash-media/_attachments").join(from)).expect("setup: media"));
    }
    root
}
fn fixture_note(rel: &str) -> String {
    std::fs::read_to_string(repo_root().join("tests/fixtures/vaults/standard-moves").join(rel)).expect("setup: fixture")
}
/// `text` with each pair replaced everywhere; each `from` must be in the text.
fn with(text: &str, pairs: &[(&str, &str)]) -> String {
    pairs.iter().fold(text.to_string(), |t, (a, b)| {
        if !t.contains(a) {
            panic!("setup: {a:?} is not in the text");
        }
        t.replace(a, b)
    })
}

// ------------------------------------------------------------------------------------------------ AC-12

#[test]
fn fr_fmt_14_ac12_rewritten_paths_start_with_a_dot() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, report) = ok!(rename(&core, SOUSED, "Nový soused"), "rename Soused");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    let want = with(&fixture_note(ROZCESTNIK), &[
        ("A [soused](Soused.md)", "A [soused](./Nový%20soused.md)"),
        ("B [soused](./Soused.md)", "B [soused](./Nový%20soused.md)"),
        ("[blok](./Soused.md#^b1)", "[blok](./Nový%20soused.md#^b1)"),
    ]);
    assert_eq!(read_text(&root, ROZCESTNIK), Some(want), "Rozcestník: the links to the note, `./` included; every other byte stays, code and web addresses too");
    let want = with(&fixture_note(RICKA), &[("../Pages/Soused.md", "../Pages/Nový%20soused.md")]);
    assert_eq!(read_text(&root, RICKA), Some(want), "Nápad řeky: from another folder");
    assert_eq!(read_text(&root, LISTKY), Some(fixture_note(LISTKY)), "a note that doesn't link it isn't written");
}

// ------------------------------------------------------------------------------------------------ AC-13

/// One link of a note: its heading, its own text, whether it is shown in place, and where it leads.
type Led = (Option<String>, Option<String>, bool, LinkKind, Option<String>);

/// Every link and image of `path` with its file, in file order.
fn leads(core: &Core, root: &Path, path: &str) -> Vec<Led> {
    let text = read_text(root, path).unwrap_or_default();
    extract(text.as_bytes(), "x")
        .links
        .iter()
        .filter(|l| l.attribute.is_none())
        .map(|l| {
            let t = core.resolve_links(path, &[l.target.clone()]).remove(0);
            (l.subpath.clone(), l.alias.clone(), l.embed, t.kind, t.path.map(|p| nfc(&p)))
        })
        .collect()
}

/// Moves `from` to `to_type` (its folder gives `to`) and checks that every link of every note leads where it led before.
fn check_move(from: &str, to_type: &str, to: &str) {
    let sb = sandbox();
    let root = vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let moved = |p: &str| if p == from { to.to_string() } else { p.to_string() };
    let before: BTreeMap<String, Vec<Led>> = NOTES.iter().map(|p| (p.to_string(), leads(&core, &root, p))).collect();
    let counts: Vec<usize> = NOTES.iter().map(|p| before[*p].len()).collect();
    assert_eq!(counts, vec![13, 1, 2, 4], "every form of AC-1, AC-5 and AC-6 is a link: A, B, C, D, G, I, J twice, two images, two PDFs, the day; …");
    assert!(before.values().flatten().all(|l| !matches!(l.3, LinkKind::Unresolved | LinkKind::Trashed)), "and each leads somewhere: {before:#?}");
    let (_, report) = ok!(
        run_job(&core, JobOp::TypeMove { paths: vec![from.into()], to_type: to_type.into(), mapping: vec![], review: false, bulk: false }),
        "the move"
    );
    assert_eq!((report.phase, &report.moved), (Phase::Done, &vec![(from.to_string(), to.to_string())]), "{report:?}");
    for p in NOTES {
        let want: Vec<Led> = before[p].iter().cloned().map(|mut l| {
            l.4 = l.4.map(|t| moved(&t));
            l
        }).collect();
        assert_eq!(leads(&core, &root, &moved(p)), want, "{p} after {from} moved to {to}");
        // What was rewritten starts with a dot (AC-12).
        let (was, now) = (fixture_note(p), read_text(&root, &moved(p)).unwrap_or_default());
        let bare: Vec<String> = extract(now.as_bytes(), "x").links.iter().filter(|l| l.markdown && !l.target.starts_with('.')).map(|l| l.target.clone()).collect();
        let was_bare: Vec<String> = extract(was.as_bytes(), "x").links.iter().filter(|l| l.markdown && !l.target.starts_with('.')).map(|l| l.target.clone()).collect();
        assert!(bare.is_empty() || bare == was_bare, "{p}: a rewritten path without `./` or `../`: {bare:?}");
        if p != from {
            assert!(!now.contains(&format!("]({})", from.rsplit('/').next().unwrap_or(from))), "{p}: no link to the old place is left");
        }
    }
}

#[test]
fn fr_fmt_14_ac13_moves_keep_relative_links() {
    check_move(SOUSED, "quick-note", "Quick Notes/Soused.md");
    check_move(LISTKY, "page", "Pages/Koupit lístky (2).md");
}

#[test]
fn fr_fmt_14_ac13_the_moved_note_keeps_its_own_links() {
    check_move(ROZCESTNIK, "task", "Tasks/Rozcestník.md");
    check_move(RICKA, "page", "Pages/Nápad řeky.md");
}

// ------------------------------------------------------------------------------------------------ AC-10 (D-3162)

#[test]
fn fr_fmt_14_ac10_a_rename_writes_the_cleaned_note() {
    let sb = sandbox();
    let root = vault(&sb);
    let fx = repo_root().join("tests/fixtures/format");
    let docs = |n: &str| std::fs::read(fx.join(format!("google-docs/{n}.docs.md"))).expect("setup: fixture");
    write_raw(&root, "Pages/Brno.md", &docs("standard-forms"));
    write_raw(&root, "Pages/Jiná.md", &docs("header-hard-breaks"));
    write_raw(&root, "Tasks/my task.md", "---\nid: 01JBSM000000000000000000Z1\ntype: task\ntitle: my task\n---\n".as_bytes());
    write_raw(&root, "Pages/My page.md", "---\nid: 01JBSM000000000000000000Z2\ntype: page\ntitle: My page\n---\n".as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (_, report) = ok!(rename(&core, "Tasks/my task.md", "Koupit"), "rename my task");
    assert_eq!(report.phase, Phase::Done, "{report:?}");
    let golden = std::fs::read_to_string(fx.join("standard/undocs/standard-forms.md")).expect("setup: golden file");
    assert_eq!(read_text(&root, "Pages/Brno.md"), Some(with(&golden, &[("[my task](../Tasks/my%20task.md)", "[Koupit](../Tasks/Koupit.md)")])), "the note that links it: without Docs' additions, with the new path, and the text that was the old title (AC-25)");
    assert_eq!(read_bytes(&root, "Pages/Jiná.md"), Some(docs("header-hard-breaks")), "a Docs-saved note with nothing to change stays as it is");
}

// ------------------------------------------------------------------------------------------------ the twins (§8)

struct Rng(u32);
impl Rng {
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as usize % n
    }
}
const HEADS: [&str; 8] = [
    "---\n\ntitle: T\\_a  \n---\n\n",
    "---\n\ntags:\n\n- a\\_b  \n- č\n\n---\n\n",
    "---\n\nq: \"a \"b\" c\"  \nx: \\[a, \"b \"c\" d\"\\]  \ncesta: \"C:\\\\x\"  \n---\n",
    "---\n\nweb: [https\\://example.com/č](https://example.com/č)  \n# pozn\\_ámka\n---\n\n",
    "---\n\nid: X type: page tags:\n\n- a\n\n---\n\n",
    "---\ntitle: T\n---\n",
    "\u{feff}---\n\nid: X\n---\n",
    "",
];
const PIECES: [&str; 30] = [
    "\\#výlet", "\\#a\\_b", "a\\#b", "\\[\\[Řeka\\]\\]", "\\!\\[\\[Řeka\\|card\\]\\]", "\\[\\[a", "\\==x\\==", "\\==", "[https\\://example.com/a\\_b](https://example.com/a_b)",
    "[eva@example.com](mailto:eva@example.com)", "slovo", "\\*", "\\\\", "`\\#kód`", "$\\#m$", "%%\\#c%%", "\n\n> **Note: A**  \n> x\n\n", "\n\n> b\n\n", "\n\n> **Tip**\n\n> - c\n\n",
    "\n\n- x  \n- \\#y\n\n", "\n\n```\n\\#x\n```\n\n", "\n\n| \\[\\[A\\|b\\]\\] | \\#c |\n| :---- | :---- |\n| 1 | 2 |\n\n", "\n\n<div>\n\\#x\n</div>\n\n", "\n", " ", ".", "|", "**", "(", "c\u{30c}",
];

#[test]
fn fr_fmt_14_ac10_both_readers_clean_alike() {
    let engine = ok!(transformer(), "the @tegg/doc engine");
    // `transform` works on `undocs(text)` (§1), so a title change shows TypeScript's cleaning; Rust's is given to it.
    let titled = |text: &str| match engine.transform("Pages/A.md", text.as_bytes(), &[TextOp::SetTitle { title: "Nový".into(), now: "2026-12-13T10:00:00+01:00".into() }]) {
        Ok(Transformed::Bytes(b, _)) => String::from_utf8_lossy(&b).into_owned(),
        other => format!("{other:?}"),
    };
    let scale: usize = std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
    let random = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or_else(|| std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(7, |d| d.subsec_nanos() | 1));
    let cases = if scale >= 100 { 5_000 } else { 200 };
    for seed in [20_261_213u32, random] {
        println!("seed = {seed}");
        let mut r = Rng(seed.max(1));
        for case in 0..cases {
            let head = HEADS[r.below(HEADS.len())];
            let n = r.below(12);
            let text: String = head.to_string() + &(0..n).map(|_| PIECES[r.below(PIECES.len())]).collect::<String>();
            let rust = tegg_format::undocs(&text).into_owned();
            assert_eq!(titled(&rust), titled(&text), "seed = {seed}, case {case}: {text:?}");
            assert_eq!(tegg_format::undocs(&rust), rust, "idempotent: seed = {seed}, case {case}: {text:?}");
            if !text.trim_start_matches('\u{feff}').starts_with("---\n\n") {
                assert_eq!(rust, text, "no mark: seed = {seed}, case {case}");
            }
        }
    }
}
