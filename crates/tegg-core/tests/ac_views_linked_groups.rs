//! Grouping by a linked type, L4 at `tegg-core` (docs/acceptance/views.md part eight, R277, R278; D-3453…D-3458,
//! D-3472…D-3474, D-3489): the lanes of `query/Podle projektu`, `query/Zprávy a úkoly` and the `type/zpráva` tab
//! against the L3 corpus tests/fixtures/queries-files/expected-linked-groups.json (R277's golden lanes, also read by the
//! TS twin's test app/test/views_linked_groups_model.ac.test.ts); which links make a lane (relation values, links in
//! property text, embeds, multi-value relations, self links, trash, templates, unresolved links, tags, NFD, aliases,
//! path links, code spans, repeats); reading `group_by: { linked: <type key> }` and its broken forms; the bytes of
//! `query_apply` and `type_patch` (expected bytes tests/fixtures/queries-files/expected/linked-grouping/); live
//! changes, trash, a rename and a rebuilt index; a type rename that writes no query file. Criteria: FR-QRY-05 AC-63
//! (bytes), AC-64, AC-65, AC-66, AC-68 (zero writes), AC-69 (bytes), AC-70 step 2, AC-72, AC-74, AC-85.
//! Interface: docs/contracts/v1-views.md part seven §62 (`QueryDef.group_linked`, `UsageGroupBy::Linked`,
//! `GroupKind::Linked`, `LaneKind::Linked`, lane ids `linked:<NFC path>`, the `none` lane, `drop_target: false`,
//! `Grouping.name` = the type's singular name), §62.2 (read rules), §62.3 (write rules), §62.4 (the run). The new enum
//! variants and field don't exist before the build, so this file names them only through `Debug` text, and builds
//! every definition by reading query text with `queries_q::read` (it compiles before and after the build). Fixture:
//! tests/fixtures/vaults/linked-grouping/ (its README) with tests/fixtures/vaults/new-empty/.tegg/. Clock
//! `2026-12-21T10:00:00+01:00`, Europe/Prague, region `cs`. Written from the ACs and the contract only (D-61); every
//! check is an assertion here (TS-I1).

mod common;

use std::collections::BTreeMap;
use std::os::unix::fs::MetadataExt;
use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, snapshot, wait_until, Entry, Sandbox};
use serde_json::{json, Value};
use tegg_core::queries_q::{self, QueryEnv, QueryResult, QuerySource};
use tegg_core::{Core, CoreOptions};
use tegg_format::usage::{group_by_value, UsageValue};
use tegg_jobs::JobOp;
use tegg_schema::TypeOp;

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

// ------------------------------------------------------------------------------------------------ setup (no assertions)

const NOW: &str = "2026-12-21T10:00:00+01:00";
const PODLE: &str = "Podle projektu";
/// The saved query behind the `type/zpráva` tab (a tab runs the saved query of its name, §14).
const ZPP: &str = "Zprávy podle projektu";
const ZAU: &str = "Zprávy a úkoly";
const ZPRAVA_YML: &str = ".tegg/types/zpráva.yml";
const PROJEKT_YML: &str = ".tegg/types/projekt.yml";
const P1: &str = "Projekty/Čajovna.md";
const P2: &str = "Projekty/Apartmán.md";
const P3: &str = "Projekty/Cesta.md";
const Z1: &str = "Zprávy/Nabídka.md";
const Z2: &str = "Zprávy/Faktura.md";
const Z3: &str = "Zprávy/Bez projektu.md";
const S1: &str = "Schůzky/Porada.md";
const S2: &str = "Schůzky/Do koše.md";
const T1: &str = "Tasks/Objednat čaj.md";
const T2: &str = "Tasks/Zaplatit zálohu.md";
const Q1: &str = "Quick Notes/Nápad na menu.md";
const Q2: &str = "Quick Notes/Jen štítek.md";
const PG: &str = "Pages/Přehled.md";

fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}
fn qpath(name: &str) -> String {
    nfc(&format!(".tegg/queries/{name}.yml"))
}
fn copy_dir(from: &Path, to: &Path, skip: &[&str]) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if skip.iter().any(|s| e.file_name() == std::ffi::OsStr::new(s)) {
            continue;
        }
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()), &[]);
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}
/// The linked-grouping fixture (without its README) with new-empty's `.tegg/` copied in.
fn vault(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Propojení");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("linked-grouping"), &root, &["README.md"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
fn open(root: &Path, sb: &Sandbox, watch: bool) -> Core {
    let core = match Core::open(root, &sb.dirs, CoreOptions { watch, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    let _ = core.wait_idle(Duration::from_secs(60));
    core
}
fn fx_text(rel: &str) -> String {
    String::from_utf8(std::fs::read(repo_root().join("tests/fixtures/vaults/linked-grouping").join(rel)).expect("setup: fixture")).expect("setup: UTF-8")
}
/// tests/fixtures/queries-files/expected/linked-grouping/<rel>.
fn exp(rel: &str) -> String {
    let p = repo_root().join("tests/fixtures/queries-files/expected/linked-grouping").join(rel);
    String::from_utf8(std::fs::read(&p).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))).expect("setup: UTF-8")
}
fn corpus_case(name: &str) -> Value {
    let p = repo_root().join("tests/fixtures/queries-files/expected-linked-groups.json");
    let c: Value = serde_json::from_slice(&std::fs::read(p).expect("setup: corpus")).expect("setup: JSON");
    c["cases"].as_array().expect("setup: cases").iter().find(|x| x["name"] == name).cloned().unwrap_or_else(|| panic!("setup: case {name}"))
}
fn write(root: &Path, rel: &str, bytes: &[u8]) {
    let p = root.join(rel);
    if let Some(parent) = p.parent() {
        std::fs::create_dir_all(parent).expect("setup: create parent");
    }
    std::fs::write(&p, bytes).expect("setup: write");
}
fn disk(root: &Path, rel: &str) -> Option<String> {
    std::fs::read(root.join(rel)).ok().map(|b| String::from_utf8_lossy(&b).into_owned())
}
/// Bytes, mtime (ns) and inode.
fn stamp(root: &Path, rel: &str) -> Option<(Vec<u8>, i128, u64)> {
    let p = root.join(rel);
    let md = std::fs::metadata(&p).ok()?;
    Some((std::fs::read(&p).ok()?, md.mtime() as i128 * 1_000_000_000 + md.mtime_nsec() as i128, md.ino()))
}
fn reread(core: &Core, paths: &[&str]) {
    core.notify_changed(&paths.iter().map(|p| nfc(p)).collect::<Vec<_>>());
    let _ = core.wait_idle(Duration::from_secs(30));
}
fn swap(text: &str, from: &str, to: &str) -> String {
    if text.matches(from).count() != 1 {
        panic!("setup: {from:?} must occur once");
    }
    text.replacen(from, to, 1)
}
fn nfd(s: &str) -> String {
    let mut out = String::new();
    for c in s.chars() {
        let (base, mark) = match c {
            'á' => ('a', '\u{301}'), 'é' => ('e', '\u{301}'), 'í' => ('i', '\u{301}'), 'ú' => ('u', '\u{301}'), 'ý' => ('y', '\u{301}'),
            'č' => ('c', '\u{30C}'), 'ř' => ('r', '\u{30C}'), 'š' => ('s', '\u{30C}'), 'ž' => ('z', '\u{30C}'), 'Č' => ('C', '\u{30C}'),
            other => {
                out.push(other);
                continue;
            }
        };
        out.push(base);
        out.push(mark);
    }
    out
}
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let mut keys: Vec<&String> = a.keys().chain(b.keys()).collect();
    keys.sort();
    keys.dedup();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k) && !k.ends_with('/')).map(|k| nfc(k)).collect()
}
fn env_in(locale: &str) -> QueryEnv {
    let week_start = if locale == "en-US" { Weekday::Sun } else { Weekday::Mon };
    QueryEnv { today: NaiveDate::from_ymd_opt(2026, 12, 21).expect("date"), tz: "Europe/Prague".parse().expect("zone"), week_start, locale: locale.into() }
}
fn env() -> QueryEnv {
    env_in("cs")
}
fn run(core: &Core, name: &str) -> QueryResult {
    core.query_run(QuerySource::Saved(name.into()), None, &env())
}
fn run_in(core: &Core, name: &str, locale: &str) -> QueryResult {
    core.query_run(QuerySource::Saved(name.into()), None, &env_in(locale))
}
fn tab(core: &Core) -> QueryResult {
    core.query_run(QuerySource::View { type_key: "zpráva".into(), name: ZPP.into() }, None, &env())
}
/// A definition read from query text (so the build's new fields are set by its own reader).
fn def_from(text: &str) -> queries_q::QueryDef {
    queries_q::read(text.as_bytes()).def
}
fn broken_keys(r: &QueryResult) -> Vec<String> {
    r.broken.iter().map(|b| b.key.clone()).collect()
}

/// A run's lanes as `(id, item paths)`, in order; `["<no group>"]` when the run has no grouping.
fn lanes(r: &QueryResult) -> Vec<(String, Vec<String>)> {
    match r.group.as_ref() {
        None => vec![("<no group>".into(), Vec::new())],
        Some(g) => g.lanes.iter().map(|l| (nfc(&l.id), l.cards.iter().map(|c| nfc(&r.rows[c.row].path)).collect())).collect(),
    }
}
/// R277's lane id of a lane object.
fn lid(path: &str) -> String {
    format!("linked:{}", nfc(path))
}
fn own(v: &[(&str, &[&str])]) -> Vec<(String, Vec<String>)> {
    v.iter().map(|(id, ps)| (id.to_string(), ps.iter().map(|p| nfc(p)).collect())).collect()
}
/// The corpus case's lanes as `(id, paths)`.
fn golden(name: &str) -> Vec<(String, Vec<String>)> {
    corpus_case(name)["lanes"].as_array().cloned().unwrap_or_default().iter().map(|l| (l["id"].as_str().unwrap_or("").to_string(), l["paths"].as_array().cloned().unwrap_or_default().iter().map(|p| p.as_str().unwrap_or("").to_string()).collect())).collect()
}
fn lane_of<'a>(ls: &'a [(String, Vec<String>)], id: &str) -> Option<&'a Vec<String>> {
    ls.iter().find(|(i, _)| i == id).map(|(_, p)| p)
}
/// The grouping's kind and name as the core reports them (`Debug` text of `GroupKind`), or None.
fn kind_and_name(r: &QueryResult) -> Option<(String, String, String)> {
    r.group.as_ref().map(|g| (format!("{:?}", g.kind), nfc(&g.key), nfc(&g.name)))
}

// ------------------------------------------------------------------------------------------------ AC-63 (bytes)

#[test]
fn fr_qry_05_ac63_group_menu_linked_object() {
    let sb = sandbox();
    let root = vault(&sb);
    let vse = exp("queries/vse.yml");
    write(&root, &qpath("Vše"), vse.as_bytes());
    let core = open(&root, &sb, false);
    let read = core.query("Vše");
    let base = some!(read.version.clone(), "Vše.yml has a version");
    let mut d = def_from(&exp("queries/vse-linked-projekt.yml"));
    d.title = some!(read.def.as_ref(), "Vše reads").title.clone();
    let before = snapshot(&root);
    let first = ok!(core.query_apply("Vše", &base, d.clone(), NOW), "Group › Linked object › Projekt (query_apply)");
    assert_eq!(disk(&root, &qpath("Vše")), Some(exp("queries/vse-linked-projekt.yml")), "one write: only `group_by: {{ linked: projekt }}` added (and `modified:`), every other byte stays");
    assert_eq!(changed(&before, &snapshot(&root)), vec![qpath("Vše")], "no other file is written");
    let r = run(&core, "Vše");
    assert_eq!(kind_and_name(&r).map(|(k, key, name)| (k, key, name)), Some(("Linked".to_string(), "projekt".to_string(), "Projekt".to_string())), "the run is grouped by Linked: Projekt (GroupKind::Linked, key = type key, name = singular name)");
    // Choosing Projekt again writes nothing.
    let s = stamp(&root, &qpath("Vše"));
    let again = some!(first.version.clone(), "the write's version");
    let _ = core.query_apply("Vše", &again, d, NOW);
    assert_eq!(stamp(&root, &qpath("Vše")), s, "the checked choice writes nothing (bytes, mtime, inode)");
}

// ------------------------------------------------------------------------------------------------ AC-64

#[test]
fn fr_qry_05_ac64_linked_lanes_and_order() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let r = run(&core, PODLE);
    assert_eq!(broken_keys(&r), Vec::<String>::new(), "`group_by: {{ linked: projekt }}` reads without a notice");
    assert_eq!(r.rows.len(), 15, "15 results (P1…P4, Z1…Z3, S1, S2, T1, T2, Q1, Q2, D1, PG)");
    assert_eq!(lanes(&r), golden("podle-projektu"), "the README's golden lanes in `cs`: Apartmán 4, Cesta 3, Čajovna 5, No Projekt 6 (items in Title ↑ order)");
    let g = some!(r.group.as_ref(), "the grouping");
    for l in &g.lanes {
        let kind = format!("{:?}", l.kind);
        if l.id == "none" {
            assert_eq!(kind, "None", "the `No Projekt` lane is part one's none lane");
        } else {
            assert_eq!(kind, "Linked", "{}: LaneKind::Linked", l.id);
            assert_eq!(l.target.as_deref().map(nfc), Some(l.id.trim_start_matches("linked:").to_string()), "{}: target = the lane object's path", l.id);
            assert_eq!(l.value.as_deref().map(nfc), Some(format!("[[{}]]", nfc(&l.label))), "{}: value = the relation lane's `[[<link text>]]`", l.id);
        }
        assert!(!l.drop_target, "{}: no lane is a drop target (D-3455)", l.id);
        assert!(!l.excluded, "{}: no lane is hidden by filters", l.id);
    }
    let labels: Vec<String> = g.lanes.iter().filter(|l| l.id != "none").map(|l| nfc(&l.label)).collect();
    assert_eq!(labels, vec!["Apartmán", "Cesta", "Čajovna"], "labels are the objects' titles");
    // (C) region en-US.
    assert_eq!(lanes(&run_in(&core, PODLE, "en-US")), golden("podle-projektu-en-us"), "en-US: Apartmán, Čajovna, Cesta, No Projekt");
    assert!(lane_of(&lanes(&r), &lid("Projekty/Zahrada.md")).is_none(), "no lane Zahrada (no result links to it)");
}

// ------------------------------------------------------------------------------------------------ AC-65

#[test]
fn fr_qry_05_ac65_which_links_make_a_lane() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let ls = lanes(&run(&core, PODLE));
    let has = |lane: &str, p: &str| lane_of(&ls, lane).map(|v| v.contains(&nfc(p))).unwrap_or(false);
    // 1. A self link makes no lane; Čajovna's link to Apartmán does.
    assert!(!has(&lid(P1), P1), "Čajovna is not in its own lane");
    assert!(has(&lid(P2), P1), "Čajovna is in Apartmán");
    // 2. Trash, template and unresolved links make no lane.
    assert!(lane_of(&ls, &lid(".trash/Projekty/Smazaný projekt.md")).is_none() && lane_of(&ls, &lid("_templates/Projekt/Projekt.md")).is_none(), "no lane for the trashed project or the template");
    assert!(has("none", S2) && has("none", Z3), "Do koše and Bez projektu are in No Projekt");
    // 3. Relation value, link in property text, embed, multi-value relation.
    assert!(has(&lid(P2), S1) && has(&lid(P3), S1), "Porada in Apartmán (relation) and in Cesta (link inside `poznámka`)");
    assert!(has(&lid(P2), T2), "Zaplatit zálohu in Apartmán through `![[Apartmán]]`");
    assert!(has(&lid(P1), Z2) && has(&lid(P3), Z2), "Faktura in both lanes of its multi-value relation");
    // 4. A tag is not a link.
    assert!(has("none", Q2) && !has(&lid(P1), Q2), "Jen štítek's tag `čajovna` makes no lane");
    // 5. Runtime copies of Objednat čaj's body.
    let t1 = fx_text(T1);
    let cases: [(&str, String, usize, bool); 3] = [
        ("NFD, alias and path links", format!("Pro [[{}]], [[Čajovna|čajovna]] a [[Projekty/Čajovna]]. Ne `[[Cesta]]`.", nfd("Čajovna")), 1, false),
        ("one NFD link", format!("Pro [[{}]].", nfd("Čajovna")), 1, false),
        ("three links to Cesta", "Pro [[Cesta]], [[Cesta]] a [[Cesta]]; také [[Čajovna]].".to_string(), 1, true),
    ];
    for (what, body, in_cajovna, in_cesta) in cases {
        write(&root, T1, swap(&t1, "Pro [[Čajovna]].", &body).as_bytes());
        reread(&core, &[T1]);
        let ls = lanes(&run(&core, PODLE));
        let n = lane_of(&ls, &lid(P1)).map(|v| v.iter().filter(|p| **p == nfc(T1)).count()).unwrap_or(0);
        assert_eq!(n, in_cajovna, "{what}: Objednat čaj is in Čajovna once");
        let m = lane_of(&ls, &lid(P3)).map(|v| v.iter().filter(|p| **p == nfc(T1)).count()).unwrap_or(0);
        assert_eq!(m, usize::from(in_cesta), "{what}: Objednat čaj in Cesta {} (a code span adds no lane; repeats count once)", usize::from(in_cesta));
        if in_cesta {
            assert_eq!(lane_of(&ls, &lid(P3)).map(|v| v.len()), Some(4), "{what}: Cesta has 4 items");
        }
    }
}

// ------------------------------------------------------------------------------------------------ AC-66

#[test]
fn fr_qry_05_ac66_linked_grouping_over_several_types() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let r = run(&core, ZAU);
    assert_eq!(broken_keys(&r), Vec::<String>::new(), "no `group_by` notice though Task has no `k-projektu` (no D-1807 check, D-3453)");
    assert_eq!(lanes(&r), golden("zpravy-a-ukoly"), "Apartmán (Zaplatit zálohu), Cesta (Faktura), Čajovna (Faktura, Nabídka, Objednat čaj), No Projekt (Bez projektu)");
}

// ------------------------------------------------------------------------------------------------ AC-68 (zero writes)

#[test]
fn fr_qry_05_ac68_linked_lanes_take_no_drops() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let before = snapshot(&root);
    let r = run(&core, PODLE);
    let g = some!(r.group.as_ref(), "Podle projektu is grouped");
    assert_eq!(g.lanes.len(), 4, "four lanes");
    assert_eq!(g.lanes.iter().filter(|l| l.drop_target).map(|l| l.id.clone()).collect::<Vec<_>>(), Vec::<String>::new(), "no lane is a drop target (D-3455)");
    let _ = tab(&core);
    let _ = run(&core, ZAU);
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "running the linked views writes nothing");
}

// ------------------------------------------------------------------------------------------------ AC-69 (bytes)

#[test]
fn fr_qry_05_ac69_query_page_writes_linked_group_by() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let qp = qpath(PODLE);
    let original = fx_text(".tegg/queries/Podle projektu.yml");
    let mut base = some!(core.query(PODLE).version, "Podle projektu has a version");
    let tags_text = swap(&original, "group_by: { linked: projekt }\n", "group_by: tags\n");
    let steps = [
        ("Group › Tags", tags_text.clone(), "queries/podle-projektu-tags.yml"),
        ("Linked object › Zpráva", swap(&original, "group_by: { linked: projekt }\n", "group_by: { linked: zpráva }\n"), "queries/podle-projektu-zprava.yml"),
    ];
    for (what, text, want) in steps {
        let before = snapshot(&root);
        let done = ok!(core.query_apply(PODLE, &base, def_from(&text), NOW), what);
        assert_eq!(disk(&root, &qp), Some(exp(want)), "{what}: only the `group_by` line and `modified:` change");
        assert_eq!(changed(&before, &snapshot(&root)), vec![qp.clone()], "{what}: one file");
        base = some!(done.version, "the write's version");
        reread(&core, &[&qp]);
    }
    // Grouped by Zpráva: `Nabídka` (Přehled) and `No Zpráva` with the 14 others.
    assert_eq!(lanes(&run(&core, PODLE)), golden("linked-zprava"), "grouped by Linked: Zpráva");
    // An external change refuses the write (FR-SYN-03).
    let external = swap(&exp("queries/podle-projektu-zprava.yml"), "limit: 50\n", "limit: 40\n");
    write(&root, &qp, external.as_bytes());
    let refused = core.query_apply(PODLE, &base, def_from(&tags_text), NOW);
    assert!(refused.is_err(), "a write on an old base is refused: {refused:?}");
    assert_eq!(disk(&root, &qp), Some(external.clone()), "the external bytes stay");
    write(&root, &qp, exp("queries/podle-projektu-zprava.yml").as_bytes());
    reread(&core, &[&qp]);
    let base = some!(core.query(PODLE).version, "version after the reread");
    let none_text = swap(&original, "group_by: { linked: projekt }\n", "group_by: none\n");
    ok!(core.query_apply(PODLE, &base, def_from(&none_text), NOW), "Group › None");
    assert_eq!(disk(&root, &qp), Some(exp("queries/podle-projektu-none.yml")), "None removes the line (and sets `modified:`)");
}

// ------------------------------------------------------------------------------------------------ AC-70 step 2

#[test]
fn fr_qry_05_ac70_linked_grouping_on_the_type_page() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    // Step 1: the tab draws Cesta (Faktura), Čajovna (Faktura, Nabídka), No Projekt (Bez projektu).
    let r = tab(&core);
    assert_eq!(lanes(&r), golden("zprava-tab"), "type/zpráva › Zprávy podle projektu");
    let own_group = r.usage.as_ref().and_then(|u| u.own.group_by.as_ref()).map(|g| format!("{g:?}"));
    assert_eq!(own_group, Some("Linked(\"projekt\")".to_string()), "the tab's own `group_by` reads as UsageGroupBy::Linked");
    // Step 2: `Linked object` › `Daily Note` changes only that entry's line.
    let g = match group_by_value(&json!({ "linked": "daily-note" })) {
        UsageValue::Set(g) => Some(g),
        other => {
            assert!(false, "`{{ linked: daily-note }}` reads as a set usage grouping (§62.2), got {other:?}");
            None
        }
    };
    let g = some!(g, "the usage grouping");
    assert_eq!(format!("{g:?}"), "Linked(\"daily-note\")", "UsageGroupBy::Linked(type key)");
    let base = core.type_get("zpráva").and_then(|t| t.version);
    let before = snapshot(&root);
    ok!(core.type_patch("zpráva", base.as_ref(), &[TypeOp::SetViewGroup { name: ZPP.into(), group_by: Some(g) }]), "type_patch viewGroup");
    assert_eq!(disk(&root, ZPRAVA_YML), Some(exp("types/zprava-podle-projektu-daily-note.yml")), "only the entry's `group_by` line changes");
    assert_eq!(changed(&before, &snapshot(&root)), vec![nfc(ZPRAVA_YML)], "only zpráva.yml is written");
    reread(&core, &[ZPRAVA_YML]);
    assert_eq!(lanes(&tab(&core)), own(&[("none", &[Z3, Z2, Z1])]), "all three Zprávy are in `No Daily Note`");
}

// ------------------------------------------------------------------------------------------------ AC-72

#[test]
fn fr_qry_05_ac72_broken_linked_group_by() {
    let sb = sandbox();
    let root = vault(&sb);
    let qp = qpath(PODLE);
    let original = fx_text(".tegg/queries/Podle projektu.yml");
    let core = open(&root, &sb, false);
    for form in ["{ linked: neexistuje }", "{ linked: [projekt] }", "{ linked: }", "{ linked: projekt, per: month }", "{ linked: image }", "{ linked: pdf }", "{ linked: month }"] {
        write(&root, &qp, swap(&original, "group_by: { linked: projekt }", &format!("group_by: {form}")).as_bytes());
        reread(&core, &[&qp]);
        let s = stamp(&root, &qp);
        let r = run(&core, PODLE);
        assert!(broken_keys(&r).contains(&"group_by".to_string()), "{form}: a broken `group_by` (part five's notice): {:?}", broken_keys(&r));
        assert!(r.group.is_none(), "{form}: the ungrouped display");
        assert_eq!(r.rows.len(), 15, "{form}: the 15 results still show");
        assert_eq!(stamp(&root, &qp), s, "{form}: the file keeps its bytes, mtime and inode");
    }
    // NFC and NFD keys both read as Linked: Zpráva.
    for (what, key) in [("NFC", nfc("zpráva")), ("NFD", nfd("zpráva"))] {
        write(&root, &qp, swap(&original, "group_by: { linked: projekt }", &format!("group_by: {{ linked: {key} }}")).as_bytes());
        reread(&core, &[&qp]);
        let r = run(&core, PODLE);
        assert_eq!(broken_keys(&r), Vec::<String>::new(), "{what}: `{{ linked: zpráva }}` reads");
        assert_eq!(lanes(&r), golden("linked-zprava"), "{what}: grouped by Linked: Zpráva");
    }
    // The type's definition deleted: broken, no write.
    write(&root, &qp, original.as_bytes());
    std::fs::remove_file(root.join(PROJEKT_YML)).expect("setup: delete projekt.yml");
    reread(&core, &[&qp, PROJEKT_YML]);
    let s = stamp(&root, &qp);
    let r = run(&core, PODLE);
    assert!(broken_keys(&r).contains(&"group_by".to_string()) && r.group.is_none(), "without projekt.yml the grouping is broken: {:?}", broken_keys(&r));
    assert_eq!(stamp(&root, &qp), s, "and the query file is not written");
    assert_eq!(disk(&root, &qp), Some(original), "its bytes are the fixture's");
}

// ------------------------------------------------------------------------------------------------ AC-74

fn rename_core(core: &Core) {
    match tegg_jobs::testing::NodeTransformer::from_repo(&repo_root()) {
        Ok(t) => core.jobs().set_transformer(Arc::new(t)),
        Err(e) => panic!("setup: NodeTransformer (npm run build --prefix packages/doc): {e}"),
    }
}

#[test]
fn fr_qry_05_ac74_linked_lanes_live_and_rebuilt() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, true);
    let lanes_now = |c: &Core| lanes(&run(c, PODLE));
    let within = |c: &Core, ok: &dyn Fn(&[(String, Vec<String>)]) -> bool| wait_until(Duration::from_secs(2), || ok(&lanes_now(c))).is_some();
    // Another program adds [[Cesta]] to Objednat čaj.
    let t1 = fx_text(T1);
    write(&root, T1, swap(&t1, "Pro [[Čajovna]].", "Pro [[Čajovna]] a [[Cesta]].").as_bytes());
    assert!(within(&core, &|l| lane_of(l, &lid(P3)).map(|v| v.contains(&nfc(T1))).unwrap_or(false)), "within 2 s Objednat čaj is in Cesta");
    // Removing Nabídka's `k-projektu` moves it to No Projekt.
    write(&root, Z1, swap(&fx_text(Z1), "k-projektu: [\"[[Čajovna]]\"]\n", "").as_bytes());
    assert!(within(&core, &|l| lane_of(l, "none").map(|v| v.contains(&nfc(Z1))).unwrap_or(false) && !lane_of(l, &lid(P1)).map(|v| v.contains(&nfc(Z1))).unwrap_or(true)), "within 2 s Nabídka is in No Projekt");
    // Cesta to the trash: its lane goes; its items stay in their other lanes only.
    let trashed = ".trash/Projekty/Cesta.md";
    std::fs::create_dir_all(root.join(".trash/Projekty")).expect("setup: trash dir");
    std::fs::rename(root.join(P3), root.join(trashed)).expect("setup: trash Cesta");
    assert!(within(&core, &|l| lane_of(l, &lid(P3)).is_none()), "within 2 s the Cesta lane is gone");
    let l = lanes_now(&core);
    for p in [Z2, Q1, S1] {
        assert!(!lane_of(&l, "none").map(|v| v.contains(&nfc(p))).unwrap_or(false), "{p} doesn't move to No Projekt");
    }
    // Restored: the lane comes back.
    std::fs::rename(root.join(trashed), root.join(P3)).expect("setup: restore Cesta");
    assert!(within(&core, &|l| lane_of(l, &lid(P3)).is_some()), "within 2 s the Cesta lane is back");
    // Renamed in Tegg: the lane follows, still between Apartmán and Čajovna.
    rename_core(&core);
    let job = ok!(core.jobs().start(JobOp::NoteRename { path: P3.into(), title: "Cesta kolem světa".into() }), "rename Cesta");
    let report = core.jobs().wait(job, Duration::from_secs(60));
    assert!(report.is_some(), "the rename ends");
    let renamed = lid("Projekty/Cesta kolem světa.md");
    assert!(within(&core, &|l| l.iter().map(|x| x.0.clone()).collect::<Vec<_>>() == vec![lid(P2), renamed.clone(), lid(P1), "none".to_string()]), "the renamed lane sits between Apartmán and Čajovna: {:?}", lanes_now(&core));
    let g = run(&core, PODLE).group;
    assert_eq!(g.and_then(|g| g.lanes.iter().find(|l| nfc(&l.id) == renamed).map(|l| nfc(&l.label))), Some("Cesta kolem světa".to_string()), "its label is the new title");
    drop(core);
    // After deleting the index and reopening: the fixture's lanes again.
    let sb2 = sandbox();
    let root2 = vault(&sb2);
    let local = {
        let c = open(&root2, &sb2, false);
        assert_eq!(lanes(&run(&c, PODLE)), golden("podle-projektu"), "first open");
        c.vault().local_dir()
    };
    assert!(std::fs::remove_dir_all(&local).is_ok(), "the index directory is deleted");
    let c = open(&root2, &sb2, false);
    assert_eq!(lanes(&run(&c, PODLE)), golden("podle-projektu"), "after a rebuilt index the lanes, items and counts equal AC-64's");
}

// ------------------------------------------------------------------------------------------------ AC-85

#[test]
fn fr_qry_05_ac85_type_rename_keeps_linked_group_by() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb, false);
    let kept = [qpath(PODLE), qpath(ZAU), nfc(ZPRAVA_YML)];
    let stamps: Vec<_> = kept.iter().map(|p| stamp(&root, p)).collect();
    let before = snapshot(&root);
    let base = core.type_get("projekt").and_then(|t| t.version);
    ok!(core.type_patch("projekt", base.as_ref(), &[TypeOp::SetName("Zakázka".into())]), "rename Projekt's name");
    assert_eq!(changed(&before, &snapshot(&root)), vec![nfc(PROJEKT_YML)], "only projekt.yml is written");
    assert_eq!(disk(&root, PROJEKT_YML), Some(exp("types/projekt-zakazka.yml")), "projekt.yml: the name line only");
    for (p, s) in kept.iter().zip(stamps) {
        assert_eq!(stamp(&root, p), s, "{p} keeps its bytes, mtime and inode (the key never changes, D-221)");
    }
    reread(&core, &[PROJEKT_YML]);
    for name in [PODLE, ZAU] {
        let r = run(&core, name);
        assert_eq!(kind_and_name(&r), Some(("Linked".to_string(), "projekt".to_string(), "Zakázka".to_string())), "{name}: Linked: Zakázka (Grouping.name follows the type's name)");
    }
    let t = tab(&core);
    assert_eq!(kind_and_name(&t).map(|x| x.2), Some("Zakázka".to_string()), "the type tab too");
    let _ = (P2, Z1, Z2, Z3, S1, S2, T1, T2, Q1, Q2, PG);
}
