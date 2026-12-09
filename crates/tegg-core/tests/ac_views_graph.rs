//! Slice GR-2 L4 at `tegg-core` (docs/acceptance/views.md part seven, R247…R251; docs/contracts/v1-views.md §52, §54,
//! §59.4): `view: graph` read in a query file, a `views:` item and a reference fence (AR-07 AC-13: valid at version 1;
//! `Graph`, `graf` broken and kept), the type-file writes of the display switch (FR-QRY-07 AC-38, AC-47: only the item's
//! `view` line), `New view` › `Graph` (`query_create`, AC-39: no `columns`, `group_by`, `lanes`), the query page's writes
//! (FR-QRY-06 AC-30: `columns`, `view: list`; `view: graph` kept), round trips (FR-FMT-07 AC-44: reads write nothing, a
//! sort change writes only `sort` and `modified:`, CRLF and no-final-newline copies keep their endings) and
//! `Core::graph_among`'s window slot (FR-QRY-07 AC-40 (5)). Fixtures: tests/fixtures/vaults/views (base), the overlay
//! views-graph/ (without its README and generator); expected bytes tests/fixtures/queries-files/expected/views-graph/;
//! reads from tests/fixtures/queries-files/expected-views-graph.json `reads`. Test clock `2026-11-19T10:00:00+01:00`,
//! Europe/Prague, `cs`, injected. Written from the ACs and the contract only (D-61); every check is an assertion here.

mod common;
mod views_setup;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use common::{repo_root, sandbox, snapshot, Entry, Sandbox};
use serde_json::Value;
use tegg_core::queries_q::{self, Lanes, QueryCreate, QueryDef, QueryResult, QuerySource, View};
use tegg_core::{Core, CoreError, FileVersion};
use tegg_schema::{TypeOp, UsageView};
use views_setup::*;

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} answered {:?}", $what, e);
                unreachable!()
            }
        }
    };
}
macro_rules! some {
    ($e:expr, $what:expr) => {
        match $e {
            Some(v) => v,
            None => {
                assert!(false, "{}: got None", $what);
                unreachable!()
            }
        }
    };
}

const GRAF: &str = "Pages/Graf v poznámce.md";
const PROP: &str = "Propojené knihy";
const SVAZKY: &str = "Svazky";

// ------------------------------------------------------------------------------------------------ setup (no assertions)

/// The base, then the overlay views-graph/ (without its README and the Svazky generator).
fn overlay_vault(sb: &Sandbox) -> PathBuf {
    let root = vault(sb);
    copy_dir(&repo_root().join("tests/fixtures/vaults/views-graph"), &root, &["README.md", "make-svazky.mjs", "make-svazky.d.mts"]);
    root
}
fn overlay_file(rel: &str) -> String {
    String::from_utf8(std::fs::read(repo_root().join("tests/fixtures/vaults/views-graph").join(rel)).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))).expect("setup: UTF-8")
}
/// tests/fixtures/queries-files/expected/views-graph/<rel>.
fn exp(rel: &str) -> String {
    String::from_utf8(std::fs::read(repo_root().join("tests/fixtures/queries-files/expected/views-graph").join(rel)).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))).expect("setup: UTF-8")
}
fn golden() -> Value {
    let p = repo_root().join("tests/fixtures/queries-files/expected-views-graph.json");
    serde_json::from_slice(&std::fs::read(p).expect("setup: golden")).expect("setup: JSON")
}
fn view(core: &Core, name: &str) -> QueryResult {
    core.query_run(QuerySource::View { type_key: "book".into(), name: name.into() }, None, &env())
}
fn fence(core: &Core, root: &Path, note: &str, n: usize) -> QueryResult {
    let text = disk_s(root, note).unwrap_or_default();
    let body = tegg_format::query_fences(&text).get(n - 1).map(|f| f.body.clone()).unwrap_or_default();
    core.query_run(QuerySource::Fence(body), Some(note), &env())
}
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let mut keys: Vec<&String> = a.keys().chain(b.keys()).collect();
    keys.sort();
    keys.dedup();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k) && !k.ends_with('/')).map(|k| tegg_format::nfc(k)).collect()
}
fn display_of(r: &QueryResult) -> Option<View> {
    match &r.usage {
        Some(u) => Some(u.view),
        None => r.def.as_ref().map(|d| d.view),
    }
}
fn broken_of(r: &QueryResult) -> Vec<String> {
    let mut k: Vec<String> = match &r.usage {
        Some(u) => u.broken.iter().map(|b| b.key.clone()).chain(r.broken.iter().filter(|b| b.at.is_none()).map(|b| b.key.clone())).collect(),
        None => r.broken.iter().map(|b| b.key.clone()).collect(),
    };
    k.sort();
    k.dedup();
    k
}
fn current(core: &Core, name: &str) -> (QueryDef, FileVersion) {
    let r = core.query(name);
    let d = some!(r.def.clone(), format!("query({name}).def"));
    let v = some!(r.version.clone(), format!("query({name}).version"));
    (d, v)
}
fn commit(core: &Core, name: &str, edit: impl FnOnce(&mut QueryDef)) -> Result<(), CoreError> {
    let (mut d, v) = current(core, name);
    edit(&mut d);
    core.query_apply(name, &v, d, NOW).map(|_| ())
}
fn patch(core: &Core, op: TypeOp) -> Result<(), CoreError> {
    let t = some!(core.type_get("book"), "type_get(book)");
    let v = some!(t.version, "type_get(book).version");
    core.type_patch("book", Some(&v), &[op]).map(|_| ())
}
fn display(name: &str, v: Option<UsageView>) -> TypeOp {
    TypeOp::SetViewDisplay { name: name.into(), view: v }
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-38

#[test]
fn fr_qry_07_ac38_graph_on_a_tab_writes_its_item() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let (p26, cteni) = (stamp(&root, &qpath(P26)), stamp(&root, CTENI));
    ok!(patch(&core, display(P26, Some(UsageView::Graph))), "(1) Graph on Přečtené 2026");
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-prectene-view-graph.yml")), "(1) line 13 becomes the block list with `view: graph`");
    assert_eq!(changed(&before, &snapshot(&root)), vec![BOOK.to_string()], "(1) only book.yml written");
    assert_eq!((stamp(&root, &qpath(P26)), stamp(&root, CTENI)), (p26, cteni), "(1) Přečtené 2026.yml and Čtení untouched");
    reread(&core, &[BOOK]);
    let r = view(&core, P26);
    assert_eq!((display_of(&r), broken_of(&r)), (Some(View::Graph), vec![]), "(2) the tab's effective display is Graph, nothing broken");
    assert_eq!(r.rows.len(), 8, "(2) 8 results (the Table's rows, limit kept for a Table run)");
    let st = stamp(&root, BOOK);
    let again = patch(&core, display(P26, Some(UsageView::Graph)));
    assert!(again.is_ok(), "(3) Graph again answered {again:?}");
    assert_eq!(stamp(&root, BOOK), st, "(3) Graph again writes nothing");
    ok!(patch(&core, display(P26, Some(UsageView::Table))), "(3) Table");
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-prectene-view-table.yml")), "(3) only the view line");
    ok!(patch(&core, display(P26, None)), "(3) Use the query's display");
    assert_eq!(disk_s(&root, BOOK), Some(fixture(BOOK)), "(3) the base bytes back");
    // (4) The overlay: Graph on Rozečtené.
    let sb2 = sandbox();
    let root2 = overlay_vault(&sb2);
    let core2 = open(&root2, &sb2.dirs, false);
    let roz = stamp(&root2, &qpath(ROZ));
    ok!(patch(&core2, display(ROZ, Some(UsageView::Graph))), "(4) Graph on Rozečtené");
    assert_eq!(disk_s(&root2, BOOK), Some(exp("types/book-overlay-rozectene-view-graph.yml")), "(4) line 14 becomes `name: Rozečtené` / `view: graph`");
    assert_eq!(stamp(&root2, &qpath(ROZ)), roz, "(4) Rozečtené.yml untouched");
    reread(&core2, &[BOOK]);
    let r = view(&core2, ROZ);
    assert_eq!(display_of(&r), Some(View::Graph), "(4) Rozečtené is a Graph");
    assert_eq!(r.rows.len(), 7, "(4) R250's 7 results");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-39

#[test]
fn fr_qry_07_ac39_new_view_offers_graph() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    for (types, file) in [(["autor"], "queries/new-view-graph-autor.yml"), (["book"], "queries/new-view-graph-book.yml")] {
        let (mut d, _) = current(&core, VYB);
        d.title = "New view".into();
        d.types = types.iter().map(|s| s.to_string()).collect();
        d.filters = vec![];
        d.sort = vec![queries_q::Sort { by: "modified".into(), order: queries_q::Order::Desc }];
        d.limit = 50;
        d.view = View::Graph;
        d.group_by = None;
        d.group_period = false;
        d.group_none = false;
        d.lanes = Lanes::Columns;
        d.lane_order = None;
        d.columns = vec![];
        d.done_lane = None;
        ok!(core.query_create(QueryCreate { title: "New view".into(), def: Some(d), fence: None, free: true }, NOW), format!("{file}: query_create"));
        assert_eq!(disk_s(&root, &qpath("New view")), Some(exp(file)), "{file}: view: graph, no columns, group_by or lanes");
        reread(&core, &[&qpath("New view")]);
        let r = core.query("New view");
        assert_eq!(r.def.as_ref().map(|d| (d.view, d.columns.clone())), Some((View::Graph, vec![])), "{file}: read back as a Graph with columns []");
        std::fs::remove_file(root.join(qpath("New view"))).expect("setup: remove");
        reread(&core, &[&qpath("New view")]);
    }
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-47

#[test]
fn fr_qry_07_ac47_sort_group_columns_hidden_and_kept() {
    let sb = sandbox();
    let root = overlay_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let r = view(&core, VYB);
    assert_eq!((display_of(&r), broken_of(&r)), (Some(View::Graph), vec![]), "(1) Výborné knihy's own view: graph");
    assert_eq!(r.usage.as_ref().and_then(|u| u.group_by.clone()), Some("author".to_string()), "(2) its group_by: author is read and kept");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "(2) opening writes nothing");
    ok!(patch(&core, display(VYB, Some(UsageView::Table))), "(3) Table");
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-overlay-vyborne-view-table.yml")), "(3) only line 17");
    reread(&core, &[BOOK]);
    let t = view(&core, VYB);
    assert_eq!(display_of(&t), Some(View::Table), "(3) a Table");
    assert_eq!(t.group.as_ref().map(|g| g.key.clone()), Some("author".to_string()), "(3) grouped by Author");
    ok!(patch(&core, display(VYB, Some(UsageView::Graph))), "(4) Graph again");
    assert_eq!(disk_s(&root, BOOK), Some(overlay_file(".tegg/types/book.yml")), "(4) the overlay bytes back; group_by: author stays");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-06 AC-30

#[test]
fn fr_qry_06_ac30_query_page_reads_graph_as_a_table() {
    let sb = sandbox();
    let root = overlay_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let q = core.query_run(QuerySource::Saved(PROP.into()), None, &env());
    assert_eq!((display_of(&q), broken_of(&q)), (Some(View::Graph), vec![]), "the query's view: graph is read as valid");
    // D-2898 (BP-13): the run's rows hold every result (D-1451, §54.3); the page's Table shows the first 10 by `limit`.
    assert_eq!(paths(&q).len(), 18, "every result in the rows; the UI pages by limit 10");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "opening writes nothing");
    ok!(commit(&core, PROP, |d| d.columns.push("genres".into())), "Columns › Genres");
    assert_eq!(disk_s(&root, &qpath(PROP)), Some(exp("queries/propojene-knihy-columns-genres.yml")), "only columns and modified:; line 10 kept");
    write(&root, &qpath(PROP), overlay_file(".tegg/queries/Propojené knihy.yml").as_bytes());
    reread(&core, &[&qpath(PROP)]);
    ok!(commit(&core, PROP, |d| d.view = View::List), "List");
    assert_eq!(disk_s(&root, &qpath(PROP)), Some(exp("queries/propojene-knihy-view-list.yml")), "line 10 view: list and modified:");
    reread(&core, &[&qpath(PROP)]);
    assert_eq!(display_of(&view(&core, PROP)), Some(View::List), "the Propojené knihy tab then draws a List");
}

// ------------------------------------------------------------------------------------------------ FR-FMT-07 AC-44

#[test]
fn fr_fmt_07_ac44_view_graph_round_trips() {
    let sb = sandbox();
    let root = overlay_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    for name in [ROZ, P26, VYB, PROP, SVAZKY] {
        let _ = view(&core, name);
    }
    let _ = core.query_run(QuerySource::Saved(PROP.into()), None, &env());
    let _ = core.query_run(QuerySource::Saved(SVAZKY.into()), None, &env());
    let _ = fence(&core, &root, GRAF, 1);
    let _ = fence(&core, &root, GRAF, 2);
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "reading every tab, both queries and both blocks writes nothing");
    let sv = core.query_run(QuerySource::Saved(SVAZKY.into()), None, &env());
    assert_eq!(display_of(&sv), Some(View::Graph), "Svazky reads as a Graph");
    ok!(commit(&core, SVAZKY, |d| d.sort = vec![queries_q::Sort { by: "title".into(), order: queries_q::Order::Desc }]), "Title ↓ on query/Svazky");
    assert_eq!(disk_s(&root, &qpath(SVAZKY)), Some(exp("queries/svazky-sort-desc.yml")), "only sort and modified:");
    for (input, want) in [("types/book-overlay-crlf-input.yml", "types/book-overlay-vyborne-view-table-crlf.yml"), ("types/book-overlay-no-newline-input.yml", "types/book-overlay-vyborne-view-table-no-newline.yml")] {
        write(&root, BOOK, exp(input).as_bytes());
        reread(&core, &[BOOK]);
        assert_eq!(display_of(&view(&core, VYB)), Some(View::Graph), "{input}: Výborné knihy reads as a Graph");
        ok!(patch(&core, display(VYB, Some(UsageView::Table))), format!("{input}: Table"));
        assert_eq!(disk_s(&root, BOOK), Some(exp(want)), "{want}: the line endings kept");
    }
}

// ------------------------------------------------------------------------------------------------ AR-07 AC-13

#[test]
fn ar_07_ac13_view_graph_is_version_one() {
    let sb = sandbox();
    let root = overlay_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let reads = golden()["reads"].as_array().cloned().unwrap_or_default();
    assert!(reads.len() >= 5, "setup: the golden reads");
    let mut bad = Vec::new();
    for r in &reads {
        let name = r["name"].as_str().unwrap_or("?");
        let got = match r["kind"].as_str() {
            Some("item") => view(&core, r["item"].as_str().unwrap_or_default()),
            Some("fence") => fence(&core, &root, r["note"].as_str().unwrap_or_default(), r["fence"].as_u64().unwrap_or(0) as usize),
            _ => core.query_run(QuerySource::Saved(r["query"].as_str().unwrap_or_default().into()), None, &env()),
        };
        let want = match r["view"].as_str() {
            Some("graph") => Some(View::Graph),
            _ => None,
        };
        if display_of(&got) != want || !broken_of(&got).is_empty() {
            bad.push(format!("{name}: display {:?}, broken {:?}", display_of(&got), broken_of(&got)));
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "view: graph is valid in query files, items and fences");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "no read adds or changes version");
    let o = overlay_file(".tegg/types/book.yml");
    for word in ["Graph", "graf"] {
        let text = swapped(&o, "    view: graph\n", &format!("    view: {word}\n"));
        write(&root, BOOK, text.as_bytes());
        reread(&core, &[BOOK]);
        let r = view(&core, VYB);
        assert_eq!(broken_of(&r), vec!["view".to_string()], "view: {word} is a broken key");
        assert_eq!(disk_s(&root, BOOK), Some(text), "view: {word}: the file is kept");
    }
    assert!(overlay_file(&qpath(PROP)).contains("version: 1\n"), "setup: version 1");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-40 (5): the core's slot

#[test]
fn fr_qry_07_ac40_graph_among_edges_degrees_cap() {
    let sb = sandbox();
    let root = overlay_vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let g = golden();
    let all: Vec<String> = g["among"][0]["paths"].as_array().cloned().unwrap_or_default().iter().filter_map(|x| x.as_str().map(String::from)).collect();
    let r = core.graph_among("main", &tegg_index::AmongRequest { paths: all.clone(), cap: 150, ..Default::default() });
    let r = ok!(r, "Core::graph_among");
    assert_eq!((r.nodes.len(), r.edges.len(), r.total, r.truncated), (19, 6, 19, false), "the core answers the 19 books and 6 edges");
    // A neighbourhood request in the same window doesn't cancel it, and vice versa (CP-7).
    let n = core.graph_neighbourhood("main", &tegg_index::GraphRequest { centre: tegg_format::nfc("Books/Atlas mlhy.md"), depth: 1, cap: 150, ..Default::default() });
    assert!(n.is_ok(), "graph_neighbourhood in the same window answered {n:?}");
    let again = ok!(core.graph_among("main", &tegg_index::AmongRequest { paths: all, cap: 150, ..Default::default() }), "again");
    assert_eq!(again, r, "the same answer twice");
}
