//! Slice SM-2, L4 (the jobs): what bulk changes write in a note with SM4's header and with standard links
//! (docs/acceptance/standard-markdown-writing.md FR-FMT-14 AC-22, AC-25; docs/contracts/standard-markdown-writing.md §2, §4,
//! §7; D-3205, D-3206), with the real `@tegg/doc` engine. Notes are written out in the tests. Written from the ACs and the
//! contract only (D-61). Reading (reported): a rename changes a standard link's text only when the whole text is the old
//! title, escaped or not (AP-288).

#[macro_use]
mod common;
mod convert_setup;
mod tags_setup;

use std::collections::BTreeMap;
use std::path::PathBuf;

use common::{no_modified, open_core, read_text, rename, repo_root, run_job, sandbox, write_raw, Sandbox};
use convert_setup::{bytes_of, differ, header_fault};
use tags_setup::run_confirmed;
use tegg_jobs::{InboxJobChange, JobOp, Phase};

const T: &str = "2026-12-01T09:00:00+01:00";
const NOW: &str = "2026-12-13T10:00:00+01:00";
const NOVY: &str = "Pages/Nový.md";
const STARY: &str = "Pages/Starý.md";

/// The same note with SM4's header and with the header Tegg wrote before.
fn notes() -> (String, String) {
    (
        format!("---\nid: 01JBSM400000000000000000A1  \ntype: page  \ntitle: Nový  \nreview: unreviewed  \ntags:\n- čaj\n- výlet\n\nzdroj: \"[[Čajovna]]\"  \ncreated: {T}  \nmodified: {T}  \n\n---\nText #čaj.\n"),
        format!("---\nid: 01JBSM400000000000000000A2\ntype: page\ntitle: Starý\nreview: unreviewed\ntags:\n  - čaj\n  - výlet\nzdroj: \"[[Čajovna]]\"\ncreated: {T}\nmodified: {T}\n---\nText #čaj.\n"),
    )
}
fn vault(sb: &Sandbox, files: &[(&str, &str)]) -> PathBuf {
    let root = sb.base.join("Zápisky");
    common::copy_dir(&repo_root().join("tests/fixtures/vaults/new-empty/.tegg"), &root.join(".tegg"), &[]);
    for (p, t) in files {
        write_raw(&root, p, t.as_bytes());
    }
    root
}
fn swap(text: &str, pairs: &[(&str, &str)]) -> String {
    pairs.iter().fold(text.to_string(), |t, (a, b)| {
        if !t.contains(a) {
            panic!("setup: {a:?} is not in {t:?}");
        }
        t.replace(a, b)
    })
}

// ------------------------------------------------------------------------------------------------ AC-22

#[test]
fn fr_fmt_14_ac22_headers_use_the_standard_layout() {
    let sb = sandbox();
    let (new, old) = notes();
    let invalid = "---\nid: 01JBSM400000000000000000A3\ntitle: [nezavřená\ntags: [čaj]\n---\nText #čaj.\n";
    let root = vault(&sb, &[(NOVY, &new), (STARY, &old), ("Pages/Neplatná.md", invalid)]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");

    let (_, r) = ok!(run_confirmed(&core, JobOp::TagRename { from: "čaj".into(), to: "káva".into() }), "rename the tag");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let (new, old) = (swap(&new, &[("čaj", "káva")]), swap(&old, &[("čaj", "káva")]));
    assert_eq!(read_text(&root, NOVY), Some(new.clone()), "a tag in SM4's list: only its line");
    assert_eq!(read_text(&root, STARY), Some(old.clone()), "a tag in an old list: only its text");
    let header = |t: &str| t.split("\n---\n").next().unwrap_or_default().to_string();
    assert_eq!(read_text(&root, "Pages/Neplatná.md").map(|t| header(&t)), Some(header(invalid)), "an invalid header is never rewritten (NFR-REL-03)");

    let both = || vec![NOVY.to_string(), STARY.to_string()];
    let (_, r) = ok!(run_job(&core, JobOp::Inbox { paths: both(), change: InboxJobChange::SetReview { value: "reviewed".into(), now: NOW.into() } }), "mark as reviewed");
    assert_eq!((r.phase, r.written.len()), (Phase::Done, 2), "{r:?}");
    let changes = [("review: unreviewed", "review: reviewed"), ("modified: 2026-12-01T09:00:00+01:00", "modified: 2026-12-13T10:00:00+01:00")];
    let (new, old) = (swap(&new, &changes), swap(&old, &changes));
    assert_eq!(read_text(&root, NOVY), Some(new.clone()), "SM4: the two values, with the two spaces after them");
    assert_eq!(read_text(&root, STARY), Some(old.clone()), "an old header: written as today, without spaces");

    let (_, r) = ok!(run_job(&core, JobOp::Inbox { paths: both(), change: InboxJobChange::AddTags { tags: vec!["zima".into()], now: NOW.into() } }), "add a tag");
    assert_eq!((r.phase, r.written.len()), (Phase::Done, 2), "{r:?}");
    assert_eq!(read_text(&root, NOVY), Some(swap(&new, &[("- výlet\n", "- výlet\n- zima\n")])), "SM4: a list item without indent or spaces after it");
    assert_eq!(read_text(&root, STARY), Some(swap(&old, &[("  - výlet\n", "  - výlet\n  - zima\n")])), "an old list keeps its indent");
}

#[test]
fn fr_fmt_14_ac22_a_rename_and_a_move_keep_the_layout() {
    let sb = sandbox();
    let (new, old) = notes();
    let root = vault(&sb, &[(NOVY, &new), (STARY, &old)]);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    ok!(rename(&core, NOVY, "Čaj: zelený"), "rename Nový");
    ok!(rename(&core, STARY, "Čaj: černý"), "rename Starý");
    let (a, b) = (read_text(&root, "Pages/Čaj zelený.md").unwrap_or_default(), read_text(&root, "Pages/Čaj černý.md").unwrap_or_default());
    assert_eq!(header_fault(&a), None, "SM4's layout: {a}");
    assert_eq!(no_modified(&a), no_modified(&swap(&new, &[("title: Nový  ", "title: \"Čaj: zelený\"  ")])), "only the title and `modified`");
    assert_eq!(no_modified(&b), no_modified(&swap(&old, &[("title: Starý", "title: \"Čaj: černý\"")])), "an old header stays old");
    let (_, r) = ok!(run_job(&core, JobOp::TypeMove { paths: vec!["Pages/Čaj zelený.md".into()], to_type: "task".into(), mapping: vec![], review: false, bulk: false }), "the note becomes a task");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let moved = read_text(&root, "Tasks/Čaj zelený.md").unwrap_or_default();
    assert_eq!(header_fault(&moved), None, "every line, the new ones too: {moved}");
    assert!(moved.contains("\ntype: task  \n"), "{moved}");
}

// ------------------------------------------------------------------------------------------------ AC-25

const SOUSED: &str = "Pages/Soused.md";
const ROZCESTNIK: &str = "Pages/Rozcestník.md";
const UKOL: &str = "Tasks/Úkol.md";

fn links_vault(sb: &Sandbox) -> (PathBuf, BTreeMap<&'static str, String>) {
    let new = |n: u8, ty: &str, title: &str, body: &str| format!("---\nid: 01JBSM400000000000000000B{n}  \ntype: {ty}  \ntitle: {title}  \ncreated: {T}  \nmodified: {T}  \n\n---\n{body}");
    let files: BTreeMap<&'static str, String> = BTreeMap::from([
        (SOUSED, new(1, "page", "Soused", "## Plán\n\nZpět na [Plán](./Soused.md#Plán), dál [Rozcestník](./Rozcestník.md).\n")),
        (ROZCESTNIK, new(2, "page", "Rozcestník", "Viz [Soused](./Soused.md), [můj soused](./Soused.md), [Soused](./Soused.md#Plán) a [Úkol](../Tasks/Úkol.md).\n\n> **Note: Soused**  \n> Obrázek ![Záhon|200](../_attachments/záhon.png)\n")),
        (UKOL, format!("---\nid: 01JBSM400000000000000000B3\ntype: task\ntitle: Úkol\nstatus: To do\ntags:\n  - výlet\ncreated: {T}\nmodified: {T}\n---\nStarý [[Soused]], nový [Soused](../Pages/Soused.md), [[Soused|text]].\n\n> [!note] Soused\n> Text.\n")),
    ]);
    let root = vault(sb, &files.iter().map(|(p, t)| (*p, t.as_str())).collect::<Vec<_>>());
    write_raw(&root, "_attachments/záhon.png", &std::fs::read(repo_root().join("tests/fixtures/vaults/trash-media/_attachments/záhon.png")).expect("setup: image"));
    (root, files)
}

#[test]
fn fr_fmt_14_ac25_renames_update_standard_links() {
    let sb = sandbox();
    let (root, files) = links_vault(&sb);
    let before = bytes_of(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (job, r) = ok!(rename(&core, SOUSED, "Dům [A]"), "rename Soused");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let want = swap(&files[ROZCESTNIK], &[
        ("[Soused](./Soused.md),", "[Dům \\[A\\]](./Dům%20A.md),"),
        ("[můj soused](./Soused.md)", "[můj soused](./Dům%20A.md)"),
        ("[Soused](./Soused.md#Plán)", "[Dům \\[A\\]](./Dům%20A.md#Plán)"),
    ]);
    assert_eq!(read_text(&root, ROZCESTNIK), Some(want), "the path in every link, the text where it was the old title (AP-288); a callout's title isn't a link");
    let want = swap(&files[UKOL], &[("[[Soused]]", "[[Dům A|Dům [A]]]"), ("[Soused](../Pages/Soused.md)", "[Dům \\[A\\]](../Pages/Dům%20A.md)"), ("[[Soused|text]]", "[[Dům A|text]]")]);
    let got = read_text(&root, UKOL).unwrap_or_default();
    let old_link = got.split("Starý ").nth(1).and_then(|t| t.split(", nový").next()).unwrap_or_default().to_string();
    assert!(old_link.starts_with("[[Dům A"), "an old-form link keeps its form: {old_link}");
    assert_eq!(got.replace(&old_link, "<old>"), want.replace("[[Dům A|Dům [A]]]", "<old>"), "in an old note, only the links change: header and callout stay");
    let own = read_text(&root, "Pages/Dům A.md").unwrap_or_default();
    assert_eq!(header_fault(&own), None, "{own}");
    assert!(own.ends_with("Zpět na [Plán](./Dům%20A.md#Plán), dál [Rozcestník](./Rozcestník.md).\n"), "the note's link to itself (D-3201): {own}");
    // The undo restores the exact bytes.
    let (_, r) = ok!(run_job(&core, JobOp::Undo { job }), "undo");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let wrong = differ(&bytes_of(&root), &before);
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
    // An escaped title is the title: renaming back gives back the link's text.
    ok!(rename(&core, SOUSED, "Dům [A]"), "rename again");
    ok!(rename(&core, "Pages/Dům A.md", "Soused"), "and back");
    assert_eq!(read_text(&root, ROZCESTNIK), Some(files[ROZCESTNIK].clone()), "`Dům \\[A\\]` was the old title");
}

#[test]
fn fr_fmt_14_ac25_moves_update_both_sides() {
    let sb = sandbox();
    let (root, files) = links_vault(&sb);
    let before = bytes_of(&root);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let (job, r) = ok!(run_job(&core, JobOp::TypeMove { paths: vec![ROZCESTNIK.into()], to_type: "quick-note".into(), mapping: vec![], review: false, bulk: false }), "Rozcestník becomes a quick note");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let moved = read_text(&root, "Quick Notes/Rozcestník.md").unwrap_or_default();
    assert_eq!(header_fault(&moved), None, "SM4's header: {moved}");
    let body = |t: &str| t.split_once("\n---\n").map(|(_, b)| b.to_string()).unwrap_or_default();
    let want = swap(&body(&files[ROZCESTNIK]), &[("./Soused.md", "../Pages/Soused.md")]);
    assert_eq!(body(&moved), want, "its own paths: links change folder, the picture and the task stay");
    assert_eq!(read_text(&root, SOUSED), Some(swap(&files[SOUSED], &[("./Rozcestník.md", "../Quick%20Notes/Rozcestník.md")])), "the links that lead to it");
    assert_eq!(read_text(&root, UKOL), Some(files[UKOL].clone()), "a note that doesn't link it isn't written");
    let (_, r) = ok!(run_job(&core, JobOp::Undo { job }), "undo");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let wrong = differ(&bytes_of(&root), &before);
    assert!(wrong.is_empty(), "the exact bytes again: {}", wrong.join("\n"));
}
