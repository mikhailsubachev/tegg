//! Slice SM-1, L1 (the core): standard links, images, PDFs, labels and notes saved by Google Docs through the index
//! (docs/acceptance/standard-markdown.md FR-FMT-14 AC-3, AC-4, AC-5, AC-6, AC-10, AC-14; contract
//! docs/contracts/standard-markdown.md §1, §3, §4). Fixtures: tests/fixtures/vaults/standard-old/ and standard-new/ (the
//! same notes in both forms, its README.md) and the Docs captures in tests/fixtures/format/google-docs/. Written from the
//! ACs and the contract only (D-61). An existing file at a `./` or `../` path is found since D-3168, so each test also
//! holds a part SM-1 adds.

mod common;
mod trash6a_setup;

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::{Duration, SystemTime};

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, write_raw, Sandbox};
use tegg_core::queries_q::{QueryEnv, QuerySource};
use tegg_core::{BacklinksPanel, Core, GraphRequest, LinkKind, OccurrenceKind, RSeg, SearchQuery, WriteOutcome};
use tegg_format::nfc;
use trash6a_setup::{changed, copy_dir, open, snap, strs, version};

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} failed: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

const VYLET: &str = "Pages/Výlet do Brna.md";
const ZAHRADA: &str = "Pages/Zahrada.md";
const CAJOVNA: &str = "Pages/Čajovna.md";
const NAPAD: &str = "Quick Notes/Nápad.md";
const UKOL: &str = "Tasks/Koupit lístky.md";
const ZALIT: &str = "Tasks/Zalít záhon.md";
const DEN: &str = "Daily/2026-12-06.md";
const IMG: &str = "Images/Záhon.md";
const PDF: &str = "PDFs/Smlouva.md";
const PNG: &str = "_attachments/záhon.png";
const PDF_FILE: &str = "_attachments/smlouva.pdf";
const ALL: [&str; 10] = [VYLET, ZAHRADA, CAJOVNA, NAPAD, UKOL, ZALIT, DEN, IMG, PDF, "Pages/Balení (2).md"];

fn vault(sb: &Sandbox, name: &str) -> PathBuf {
    let root = sb.base.join(name);
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    copy_dir(&fx.join(name), &root, &["README.md"]);
    for (from, to) in [("záhon.png", PNG), ("Rozpočet.pdf", PDF_FILE)] {
        write_raw(&root, to, &std::fs::read(fx.join("trash-media/_attachments").join(from)).expect("setup: media"));
    }
    root
}
fn note(id: &str, ty: &str, title: &str, body: &str) -> Vec<u8> {
    format!("---\nid: 01JBSM000000000000000000{id}\ntype: {ty}\ntitle: {title}\n---\n{body}").into_bytes()
}
fn day(s: &str) -> NaiveDate {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").expect("setup: date")
}
/// Kind, path, title and type of one target; the target as written is left out (it differs by form).
type Found = (LinkKind, Option<String>, Option<String>, Option<String>);
fn resolve(core: &Core, from: &str, target: &str) -> Found {
    let t = core.resolve_links(from, &strs(&[target])).remove(0);
    (t.kind, t.path.map(|p| nfc(&p)), t.title, t.r#type)
}
fn place(core: &Core, from: &str, target: &str) -> (LinkKind, Option<String>) {
    let f = resolve(core, from, target);
    (f.0, f.1)
}
fn sources(p: &BacklinksPanel) -> Vec<String> {
    let mut v: Vec<String> = p.groups.iter().flat_map(|g| &g.entries).map(|e| nfc(&e.source)).collect();
    v.sort();
    v
}
fn back(core: &Core, path: &str) -> Vec<String> {
    let mut v: Vec<String> = core.backlinks(path).iter().map(|p| nfc(p)).collect();
    v.sort();
    v
}
fn reread(core: &Core, paths: &[&str]) {
    core.notify_changed(&strs(paths));
    if !core.wait_idle(Duration::from_secs(30)) {
        panic!("setup: not idle");
    }
}

// ------------------------------------------------------------------------------------------------ AC-3

#[test]
fn fr_fmt_14_ac3_relative_day_links() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    write_raw(&root, "Daily/Deník.md", &note("X1", "page", "Deník", "Dnes [včera](./2026-12-05.md).\n"));
    let core = open(&root, &sb);
    let missing = resolve(&core, VYLET, "2026-12-05");
    assert_eq!(missing.0, LinkKind::DateMissing, "setup: [[2026-12-05]] is a day without a file");
    for target in ["../Daily/2026-12-05.md", "./2026-12-05.md", "../Jinam/2026-12-05.md"] {
        assert_eq!(resolve(&core, VYLET, target), missing, "{target}: the day, as [[2026-12-05]], not a broken link");
    }
    let there = resolve(&core, VYLET, "2026-12-06");
    assert_eq!(there.1.as_deref(), Some(DEN), "setup: [[2026-12-06]] is its Daily Note");
    for target in ["../Daily/2026-12-06.md", "./2026-12-06.md"] {
        assert_eq!(resolve(&core, VYLET, target), there, "{target}: the day's note, as [[2026-12-06]]");
    }
    assert_eq!(sources(&core.daily_backlinks(day("2026-12-05"))), strs(&["Daily/Deník.md", VYLET]), "the day lists the notes that link it, file or no file");
    assert_eq!(sources(&core.daily_backlinks(day("2026-12-06"))), strs(&[NAPAD]), "and a day with a file");
    assert_eq!(core.broken_links().occurrences, 0, "no link of the vault is broken");
    // The day's file arrives: the same link now opens it.
    let daily = String::from_utf8_lossy(&note("X2", "daily-note", "2026-12-05", "")).replace("type: daily-note\n", "type: daily-note\ndate: 2026-12-05\n");
    write_raw(&root, "Daily/2026-12-05.md", daily.as_bytes());
    reread(&core, &["Daily/2026-12-05.md"]);
    assert_eq!(resolve(&core, VYLET, "../Daily/2026-12-05.md"), resolve(&core, VYLET, "2026-12-05"), "after the day got its file");
}

#[test]
fn fr_fmt_14_ac3_a_file_at_the_path_wins_over_the_day() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    write_raw(&root, "Pages/2026-12-05.md", &note("X3", "page", "Den navíc", ""));
    let core = open(&root, &sb);
    assert_eq!(place(&core, VYLET, "./2026-12-05.md"), (LinkKind::Note, Some("Pages/2026-12-05.md".into())), "the file at the path (§3 step 2)");
    assert_eq!(resolve(&core, VYLET, "../Daily/2026-12-05.md"), resolve(&core, VYLET, "2026-12-05"), "no file at the path: the day (step 3)");
}

// ------------------------------------------------------------------------------------------------ AC-4

#[test]
fn fr_fmt_14_ac4_moved_note_is_found_by_name() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    write_raw(&root, "_templates/Page/Šablona.md", &note("X4", "page", "Šablona", ""));
    let core = open(&root, &sb);
    let before = back(&core, UKOL);
    assert!(before.contains(&VYLET.to_string()), "Výlet links the task by its path: {before:?}");
    // Another app moves the task to another folder; no link is updated.
    let moved = "Quick Notes/Koupit lístky.md";
    std::fs::rename(root.join(UKOL), root.join(moved)).expect("setup: move outside Tegg");
    let files = snap(&root);
    reread(&core, &[UKOL, moved]);
    assert_eq!(place(&core, VYLET, "../Tasks/Koupit lístky.md"), (LinkKind::Note, Some(moved.into())), "opens, though the path is old");
    assert_eq!(back(&core, moved), before, "and the note keeps its backlinks");
    assert_eq!(place(&core, VYLET, "../Jinam/ZÁHON.png"), (LinkKind::Media, Some(PNG.into())), "a file by its name (D-3109)");
    assert_eq!(resolve(&core, VYLET, "../Jinam/Nápad.md"), resolve(&core, VYLET, "Nápad"), "the same choice as [[Nápad]]");
    assert_eq!(place(&core, VYLET, "Tasks/Nápad.md").0, LinkKind::Unresolved, "a path without `./` or `../` is not looked up by name (D-3163)");
    assert_eq!(place(&core, VYLET, "../Tasks/Šablona.md").0, LinkKind::Unresolved, "templates are not found");
    assert_eq!(place(&core, VYLET, "../Tasks/Nikde.md").0, LinkKind::Unresolved, "a name that doesn't exist stays broken");
    assert_eq!(place(&core, VYLET, "../../Nápad.md").0, LinkKind::Unresolved, "a path that leaves the vault (§3 step 1)");
    assert_eq!(changed(&files, &snap(&root)), Vec::<String>::new(), "the file isn't changed until it is edited");
}

#[test]
fn fr_fmt_14_ac4_the_path_wins_and_the_trash_comes_last() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    write_raw(&root, "Tasks/Čajovna.md", &note("X5", "task", "Čajovna", ""));
    let core = open(&root, &sb);
    assert_eq!(place(&core, ZAHRADA, "../Tasks/Čajovna.md"), (LinkKind::Note, Some("Tasks/Čajovna.md".into())), "a file at the path wins over the one in the note's folder");
    std::fs::create_dir_all(root.join(".trash/Quick Notes")).expect("setup: trash");
    std::fs::rename(root.join(NAPAD), root.join(".trash").join(NAPAD)).expect("setup: move to the trash");
    reread(&core, &[NAPAD, ".trash/Quick Notes/Nápad.md"]);
    let trashed = place(&core, ZAHRADA, "Nápad");
    assert_eq!(trashed.0, LinkKind::Trashed, "setup: [[Nápad]] is in the trash");
    assert_eq!(place(&core, ZAHRADA, "../Quick Notes/Nápad.md"), trashed, "by its path");
    assert_eq!(place(&core, ZAHRADA, "../Tasks/Nápad.md"), trashed, "and by its name (§3 step 5)");
}

// ------------------------------------------------------------------------------------------------ AC-5, AC-6

fn occurrence_kinds(core: &Core, path: &str) -> BTreeMap<String, Vec<OccurrenceKind>> {
    core.backlinks_panel(path).groups.iter().flat_map(|g| &g.entries).map(|e| (nfc(&e.source), e.occurrences.iter().map(|o| o.kind).collect())).collect()
}

#[test]
fn fr_fmt_14_ac5_standard_images_are_shown() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    write_raw(&root, "Pages/Web.md", &note("X6", "page", "Web", "![záhon](https://example.com/z%C3%A1hon.png)\n"));
    let core = open(&root, &sb);
    assert_eq!(back(&core, IMG), strs(&[VYLET, ZAHRADA]), "the Image object lists the notes that show it; a web address doesn't count");
    assert_eq!(occurrence_kinds(&core, IMG), BTreeMap::from([(VYLET.to_string(), vec![OccurrenceKind::Embed]), (ZAHRADA.to_string(), vec![OccurrenceKind::Embed])]), "as images, not as links");
    let (t, f) = core.resolve_links_with_fields(VYLET, &strs(&["../_attachments/záhon.png"])).remove(0);
    assert_eq!((t.kind, t.path.map(|p| nfc(&p)), f.object.map(|p| nfc(&p))), (LinkKind::Media, Some(PNG.into()), Some(IMG.into())), "the picture opens its Image object");
}

#[test]
fn fr_fmt_14_ac6_standard_pdf_links() {
    let sb = sandbox();
    let root = vault(&sb, "standard-new");
    let core = open(&root, &sb);
    assert_eq!(back(&core, PDF), strs(&[VYLET, ZAHRADA]), "the PDF object lists both notes");
    assert_eq!(occurrence_kinds(&core, PDF), BTreeMap::from([(VYLET.to_string(), vec![OccurrenceKind::Embed]), (ZAHRADA.to_string(), vec![OccurrenceKind::Body])]), "alone in a paragraph it is an embed, in a sentence a link");
}

// ------------------------------------------------------------------------------------------------ AC-10

const BRNO: &str = "Pages/Brno.md";
const DRUHA: &str = "Pages/Druhá.md";

fn docs_vault(sb: &Sandbox) -> PathBuf {
    let root = vault(sb, "standard-new");
    let docs = repo_root().join("tests/fixtures/format/google-docs");
    write_raw(&root, BRNO, &std::fs::read(docs.join("standard-forms.docs.md")).expect("setup: fixture"));
    write_raw(&root, DRUHA, &std::fs::read(docs.join("standard-forms-2.docs.md")).expect("setup: fixture"));
    write_raw(&root, "Tasks/my task.md", &note("Y1", "task", "my task", ""));
    write_raw(&root, "Pages/My page.md", &note("Y2", "page", "My page", ""));
    root
}
fn golden(name: &str) -> String {
    std::fs::read_to_string(repo_root().join(format!("tests/fixtures/format/standard/undocs/{name}.md"))).expect("setup: golden file")
}

#[test]
fn fr_fmt_14_ac10_docs_saved_note_reads_whole() {
    let sb = sandbox();
    let root = docs_vault(&sb);
    let files = snap(&root);
    let core = open(&root, &sb);
    let (Some(a), Some(b)) = (core.object(BRNO), core.object(DRUHA)) else {
        assert!(false, "both notes are indexed");
        return;
    };
    assert_eq!((a.title.as_str(), a.r#type.as_str(), a.id.as_deref()), ("Brno trip (standard Markdown)", "page", Some("01M9NN6QMB66BZ424TJSJV9QEY")), "its properties");
    let before = tegg_format::extract(&std::fs::read(repo_root().join("tests/fixtures/format/google-docs/standard-forms-2.before.md")).expect("setup: fixture"), "Druhá");
    assert_eq!((Some(b.attributes), b.id), (before.attributes, before.id), "the escaped header reads as before Docs");
    assert_eq!(back(&core, "Tasks/my task.md"), strs(&[BRNO, DRUHA]), "links and note embeds count");
    let rows: BTreeMap<String, usize> = core.tag_rows().into_iter().map(|r| (r.key, r.count)).collect();
    assert_eq!(["travel", "výlet", "můj_štítek", "tag_one"].map(|k| rows.get(k).copied()), [Some(1); 4], "tags in the header and in the text");
    for q in ["travel", "tag_one"] {
        let page = ok!(core.search(&SearchQuery::text(q, chrono_tz::Europe::Prague)), q);
        let snippets: Vec<String> = page.results.into_iter().filter_map(|r| r.snippet).map(|s| s.text).collect();
        assert!(snippets.iter().all(|s| !s.contains('\\')), "{q}: no backslash of Docs in a snippet: {snippets:?}");
    }
    assert_eq!(changed(&files, &snap(&root)), Vec::<String>::new(), "reading writes nothing");
}

#[test]
fn fr_fmt_14_ac10_the_first_edit_is_one_write_against_the_files_own_version() {
    let sb = sandbox();
    let root = docs_vault(&sb);
    let core = open(&root, &sb);
    let on_disk = version(&core, BRNO);
    let indexed = core.index_versions(&strs(&[BRNO])).remove(0);
    assert!(indexed.is_some_and(|v| v.same_content(&on_disk)), "the index keeps the version of the file, not of the cleaned text (§1)");
    let (bytes, base) = ok!(core.read_note(BRNO, SystemTime::now()), "read_note");
    assert!(base.same_content(&on_disk), "and so does a read");
    // What the app does (§1): the cleaned text with the edit in it, against that version.
    let edited = tegg_format::undocs(&String::from_utf8_lossy(&bytes)).replace(" EDITED", " Upraveno doma.");
    assert_eq!(edited, golden("standard-forms").replace(" EDITED", " Upraveno doma."), "the cleaned note with the edit");
    let before = back(&core, "Tasks/my task.md");
    let files = snap(&root);
    let out = ok!(core.write_note(BRNO, edited.as_bytes(), Some(&base)), "the first save");
    assert!(matches!(out, WriteOutcome::Written(_)), "no conflict: {out:?}");
    let _ = core.wait_idle(Duration::from_secs(30));
    assert_eq!(changed(&files, &snap(&root)), strs(&[BRNO]), "one file");
    assert_eq!(std::fs::read_to_string(root.join(BRNO)).unwrap_or_default(), edited, "with these bytes");
    assert_eq!(back(&core, "Tasks/my task.md"), before, "and it reads the same");
}

// ------------------------------------------------------------------------------------------------ AC-14

fn env() -> QueryEnv {
    QueryEnv { today: day("2026-12-13"), tz: chrono_tz::Europe::Prague, week_start: Weekday::Mon, locale: "cs".into() }
}
fn shown(segments: &[RSeg]) -> String {
    segments
        .iter()
        .map(|s| match s {
            RSeg::Text { text, marks } => format!("{text}{marks:?}"),
            RSeg::Link { text, target, here, marks } => format!("<{text}|{:?}|{:?}|{:?}|{here}|{marks:?}>", target.kind, target.path, target.title),
        })
        .collect()
}
fn backlinks_of(p: &BacklinksPanel) -> Vec<String> {
    let mut out = Vec::new();
    for g in &p.groups {
        for e in &g.entries {
            for o in &e.occurrences {
                out.push(format!("{} {} {} {:?} {:?} {}", g.type_key, e.source, e.title, o.kind, o.attribute, shown(&o.excerpt.segments)));
            }
        }
    }
    out
}

/// Everything AC-14 names, as text under a label. Left out, because they can't be equal (RT-6): file versions, positions
/// in the file, targets as written, the order of search results and the snippets' text.
fn facts(core: &Core) -> Result<BTreeMap<String, Vec<String>>, String> {
    let mut f: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for p in ALL {
        f.insert(format!("backlinks {p}"), backlinks_of(&core.backlinks_panel(p)));
        let g = core.graph_neighbourhood("main", &GraphRequest { centre: nfc(p), depth: 2, cap: 150, ..Default::default() }).map_err(|e| format!("graph {p}: {e:?}"))?;
        let mut edges: Vec<String> = g.edges.iter().map(|e| format!("{e:?}")).collect();
        edges.sort();
        f.insert(format!("graph edges {p}"), edges);
        let mut nodes: Vec<String> = g.nodes.iter().map(|n| format!("{n:?}")).collect();
        nodes.sort();
        f.insert(format!("graph nodes {p}"), nodes);
        for q in ["Odkazuje sem", "Odkazováno odsud"] {
            let r = core.query_run(QuerySource::Saved(q.into()), Some(p), &env());
            f.insert(format!("query {q} on {p}"), r.rows.iter().map(|r| format!("{} {} {} {:?} {:?} {}", r.path, r.title, r.r#type, r.values, r.tags, r.excerpt)).collect());
        }
    }
    for d in ["2026-12-05", "2026-12-06"] {
        f.insert(format!("day {d}"), backlinks_of(&core.daily_backlinks(day(d))));
    }
    // Words of the text and of link targets, the labels' words, and parts of addresses (D-3167).
    for q in ["výlet", "lístky", "postup", "postupu", "plánu", "balení", "čajovna", "smlouva", "jízdenky", "večer", "historie", "warning", "spider", "tasks", "attachments", "c4", "c3"] {
        let page = core.search(&SearchQuery::text(q, chrono_tz::Europe::Prague)).map_err(|e| format!("search {q}: {e:?}"))?;
        let mut rows: Vec<String> = page.results.iter().map(|r| format!("{} {} {} {:?} {:?} {}", r.path, r.r#type, r.title, r.matched_in, r.tags, r.typo)).collect();
        rows.sort();
        f.insert(format!("search {q}"), rows);
    }
    f.insert("tasks".into(), core.tasks().iter().map(|t| format!("{} {} {:?} {:?} {:?} {:?} {} {:?}", t.path, t.title, t.state, t.priority, t.due, t.tags, t.excerpt, t.card)).collect());
    f.insert("tags".into(), core.tag_rows().iter().map(|t| format!("{t:?}")).collect());
    for t in ["page", "quick-note", "task"] {
        f.insert(format!("type {t}"), core.type_rows(t).iter().map(|r| format!("{} {} {:?} {:?}", r.path, r.title, r.values, r.tags)).collect());
        f.insert(format!("card {t}"), vec![format!("{:?}", core.type_card_example(t))]);
    }
    f.insert("broken links".into(), vec![core.broken_links().occurrences.to_string()]);
    Ok(f)
}

#[test]
fn fr_fmt_14_ac14_old_and_new_forms_index_alike() {
    let (sa, sb) = (sandbox(), sandbox());
    let (old, new) = (open(&vault(&sa, "standard-old"), &sa), open(&vault(&sb, "standard-new"), &sb));
    let (a, b) = (ok!(facts(&old), "the old forms"), ok!(facts(&new), "the new forms"));
    for k in ["backlinks Images/Záhon.md", "search čajovna", "tasks", "query Odkazuje sem on Pages/Čajovna.md"] {
        if a[k].is_empty() {
            panic!("setup: the old vault has nothing for {k}");
        }
    }
    let differ: Vec<String> = a.iter().filter(|(k, v)| b.get(*k) != Some(*v)).map(|(k, v)| format!("{k}\n  old: {v:#?}\n  new: {:#?}", b.get(k))).collect();
    assert!(differ.is_empty(), "{} of {} facts differ:\n{}", differ.len(), a.len(), differ.join("\n"));
}

#[test]
fn fr_fmt_14_ac14_addresses_are_not_searched() {
    let sb = sandbox();
    let core = open(&vault(&sb, "standard-new"), &sb);
    let so = sandbox();
    let old = open(&vault(&so, "standard-old"), &so);
    let mut bad: Vec<String> = Vec::new();
    for q in ["tasks", "attachments", "pages", "c3", "c4"] {
        let query = SearchQuery::text(q, chrono_tz::Europe::Prague);
        let (page, was) = (ok!(core.search(&query), q), ok!(old.search(&query), q));
        bad.extend(page.results.iter().filter(|r| was.results.iter().all(|w| w.path != r.path)).map(|r| format!("{q}: {}", r.path)));
    }
    for q in ["lístky", "čajovna", "podle", "odsud"] {
        let page = ok!(core.search(&SearchQuery::text(q, chrono_tz::Europe::Prague)), q);
        bad.extend(page.results.iter().filter_map(|r| r.snippet.as_ref()).filter(|s| s.text.contains("../") || s.text.contains('%')).map(|s| format!("{q}: {}", s.text)));
    }
    assert_eq!(bad, Vec::<String>::new(), "the parts of a local address match no note that the old form did not, and show in no snippet (§4, D-3167)");
    // A web address stays searchable.
    let sb2 = sandbox();
    let root = vault(&sb2, "standard-new");
    write_raw(&root, "Pages/Web.md", &note("X7", "page", "Web", "Viz [stránku](https://example.com/zahradnictvi).\n"));
    let core = open(&root, &sb2);
    let hits = ok!(core.search(&SearchQuery::text("zahradnictvi", chrono_tz::Europe::Prague)), "zahradnictvi");
    assert_eq!(hits.results.iter().map(|r| nfc(&r.path)).collect::<Vec<_>>(), strs(&["Pages/Web.md"]), "a web address");
}
