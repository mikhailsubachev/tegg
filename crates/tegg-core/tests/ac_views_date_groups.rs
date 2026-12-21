//! Grouping by a date per day, week, month or year, L4 at `tegg-core` (docs/acceptance/views.md part six, R239…R241;
//! docs/contracts/v1-views.md part five §49.1: `GroupPer`, `QueryDef.group_per`, `UsageGroupBy::Per`,
//! `GroupKind::Date`, `LaneKind::Date`, `Lane.current`, `group_dates`): the groups of `All Books` runs per month, year,
//! day and week (`QuerySource::Def`, Table, sort as stated) against the L3 corpus
//! tests/fixtures/queries-files/expected-date-groups.json (R241's golden groups, also read by the TS twin's test
//! app/test/views_date_groups_model.ac.test.ts); a Sunday week start; a date-time after midnight in Prague (the overlay
//! tests/fixtures/vaults/views-date-groups/); reading `group_by: { <key>: day | week | month | year }`, a plain date key
//! (month), `{ <key>: period }` (Schedule, unchanged), broken words, NFC and NFD keys, a `lane_order` ignored and kept;
//! the type-file bytes of the Group menu tour through `Core::type_patch` (expected bytes
//! tests/fixtures/queries-files/expected/views-date-groups/) and its minimal writes. Criteria: FR-QRY-05 AC-52 (bytes),
//! AC-53, AC-54 (steps 1, 3, 4), AC-56, FR-SYN-06 AC-60. Fixtures: tests/fixtures/vaults/views (base) and the overlay
//! views-date-groups/. Test clock `2026-11-19T10:00:00+01:00`, Europe/Prague, `cs` (weeks from Monday). Written from the
//! ACs and the contract only (D-61); every check is an assertion here.

mod common;
mod views_setup;

use std::collections::BTreeMap;
use std::path::PathBuf;

use chrono::Weekday;
use common::{repo_root, sandbox, snapshot, Entry, Sandbox};
use serde_json::Value;
use tegg_core::queries_q::{GroupKind, GroupPer, LaneKind, Order, QueryDef, QueryEnv, QueryResult, QuerySource, Sort, View};
use tegg_core::{Core, FileVersion};
use tegg_schema::{TypeOp, UsageGroupBy};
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

// ------------------------------------------------------------------------------------------------ setup (no assertions)

/// The base, then the overlay views-date-groups/ (without its README): adds `Books/Půlnoční vlak.md`.
fn midnight_vault(sb: &Sandbox) -> PathBuf {
    let root = vault(sb);
    copy_dir(&repo_root().join("tests/fixtures/vaults/views-date-groups"), &root, &["README.md"]);
    root
}
fn corpus() -> Value {
    let p = repo_root().join("tests/fixtures/queries-files/expected-date-groups.json");
    serde_json::from_slice(&std::fs::read(p).expect("setup: corpus")).expect("setup: JSON")
}
fn case(name: &str) -> Value {
    corpus()["cases"].as_array().expect("setup: cases").iter().find(|c| c["name"] == name).cloned().unwrap_or_else(|| panic!("setup: case {name}"))
}
/// tests/fixtures/queries-files/expected/views-date-groups/<rel>.
fn exp(rel: &str) -> String {
    let p = repo_root().join("tests/fixtures/queries-files/expected/views-date-groups").join(rel);
    String::from_utf8(std::fs::read(&p).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))).expect("setup: UTF-8")
}
fn strs(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| s.to_string()).collect()
}
fn sunday() -> QueryEnv {
    QueryEnv { week_start: Weekday::Sun, ..env() }
}
fn per_of(w: &str) -> GroupPer {
    match w {
        "day" => GroupPer::Day,
        "week" => GroupPer::Week,
        "month" => GroupPer::Month,
        _ => GroupPer::Year,
    }
}
/// `All Books` as the UI runs it: the saved query `Seskupeno podle data` (types [book], no filters) as a Table, sorted by
/// `key` and grouped by `key` per `per` (or plainly, when `per` is None).
fn all_books(core: &Core, key: &str, per: Option<GroupPer>, order: Order) -> QueryDef {
    let mut d = core.query(DATUM).def.expect("setup: Seskupeno podle data reads");
    d.title = "All Books".into();
    d.filters = Vec::new();
    d.sort = vec![Sort { by: key.into(), order }];
    d.limit = 50;
    d.view = View::Table;
    d.group_by = Some(key.into());
    d.group_period = false;
    d.group_none = false;
    d.group_per = per;
    d.lane_order = None;
    d
}
fn run_def(core: &Core, d: QueryDef, e: &QueryEnv) -> QueryResult {
    core.query_run(QuerySource::Def { def: d, name: None }, None, e)
}
fn view(core: &Core, name: &str) -> QueryResult {
    core.query_run(QuerySource::View { type_key: "book".into(), name: name.into() }, None, &env())
}
fn type_base(core: &Core) -> Option<FileVersion> {
    core.type_get("book").and_then(|t| t.version)
}
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let mut keys: Vec<&String> = a.keys().chain(b.keys()).collect();
    keys.sort();
    keys.dedup();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k) && !k.ends_with('/')).map(|k| tegg_format::nfc(k)).collect()
}
fn kind_word(k: &GroupKind) -> String {
    match k {
        GroupKind::Date { per, date_time } => format!("date:{}:{}", per.word(), date_time),
        GroupKind::Period { date_time } => format!("period:{date_time}"),
        GroupKind::Select => "select".into(),
        GroupKind::MultiSelect => "multiSelect".into(),
        GroupKind::Tags => "tags".into(),
        GroupKind::Relation { multiple } => format!("relation:{multiple}"),
        GroupKind::Linked => "linked".into(),
    }
}
/// The problems of a run against a corpus case: lane order and ids, values, `current`, kind, drop targets, the rows of
/// each lane as a set, and the rows of a lane in the run's order.
fn problems(r: &QueryResult, c: &Value) -> Vec<String> {
    let name = c["name"].as_str().unwrap_or("?");
    let Some(g) = r.group.as_ref() else { return vec![format!("{name}: no group (broken: {:?})", broken_keys(r))] };
    let mut out = Vec::new();
    let want_kind = format!("date:{}:{}", c["per"].as_str().unwrap_or(""), c["dateTime"].as_bool().unwrap_or(false));
    if kind_word(&g.kind) != want_kind {
        out.push(format!("{name}: kind {} ≠ {want_kind}", kind_word(&g.kind)));
    }
    let got: Vec<String> = g.lanes.iter().map(|l| tegg_format::nfc(&l.id)).collect();
    let want: Vec<String> = c["lanes"].as_array().cloned().unwrap_or_default().iter().map(|l| l["id"].as_str().unwrap_or("").to_string()).collect();
    if got != want {
        out.push(format!("{name}: lanes {got:?} ≠ {want:?}"));
    }
    for w in c["lanes"].as_array().cloned().unwrap_or_default() {
        let id = w["id"].as_str().unwrap_or("");
        let Some(l) = g.lanes.iter().find(|l| tegg_format::nfc(&l.id) == id) else { continue };
        let mut paths: Vec<String> = l.cards.iter().map(|k| tegg_format::nfc(&r.rows[k.row].path)).collect();
        let rows: Vec<usize> = l.cards.iter().map(|k| k.row).collect();
        if rows.windows(2).any(|p| p[1] < p[0]) {
            out.push(format!("{name} {id}: rows keep the run's sort inside the group"));
        }
        paths.sort();
        let mut wp: Vec<String> = w["paths"].as_array().cloned().unwrap_or_default().iter().map(|p| p.as_str().unwrap_or("").to_string()).collect();
        wp.sort();
        if paths != wp {
            out.push(format!("{name} {id}: rows {paths:?} ≠ {wp:?}"));
        }
        if l.value.as_deref() != w["value"].as_str() || l.current != w["current"].as_bool().unwrap_or(false) {
            out.push(format!("{name} {id}: value {:?} current {} ≠ {} {}", l.value, l.current, w["value"], w["current"]));
        }
        let kind_ok = if id == "none" { matches!(l.kind, LaneKind::None) } else { matches!(l.kind, LaneKind::Date) };
        if !kind_ok || l.drop_target {
            out.push(format!("{name} {id}: kind {:?}, drop target {} (D-2681: no drops)", l.kind, l.drop_target));
        }
    }
    out
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-53

#[test]
fn fr_qry_05_ac53_month_and_year_groups_in_a_table() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let mut bad = Vec::new();
    for (name, per, order) in [("finished-month-desc", GroupPer::Month, Order::Desc), ("finished-year-desc", GroupPer::Year, Order::Desc), ("finished-month-asc", GroupPer::Month, Order::Asc)] {
        let r = run_def(&core, all_books(&core, "finished", Some(per), order), &env());
        assert_eq!(r.rows.len(), 17, "{name}: every book (a grouped Table has no limit)");
        bad.extend(problems(&r, &case(name)));
    }
    assert_eq!(bad, Vec::<String>::new(), "R241: All Books grouped by Finished per month (↓, ↑) and per year; the current month and year always, No Finished last");
    // A plain `group_by: finished` (no `per`) groups per month (D-2679).
    let plain = run_def(&core, all_books(&core, "finished", None, Order::Desc), &env());
    assert_eq!(problems(&plain, &case("finished-month-desc")), Vec::<String>::new(), "a plain date group_by: per month");
    // Without a sort level on the grouping key: newest first (AP-2136).
    let mut d = all_books(&core, "finished", Some(GroupPer::Year), Order::Asc);
    d.sort = vec![Sort { by: "title".into(), order: Order::Asc }];
    let t = run_def(&core, d, &env());
    assert_eq!(t.group.as_ref().map(|g| g.lanes.iter().map(|l| l.id.clone()).collect::<Vec<_>>()), Some(strs(&["year:2026", "year:2025", "none"])), "sorted by title: years newest first");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "running writes nothing");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-54

#[test]
fn fr_qry_05_ac54_day_and_week_groups_on_a_date_time() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let mut bad = Vec::new();
    // (1) Per day; (2) per week; per month and year too.
    for (name, per) in [("modified-day-desc", GroupPer::Day), ("modified-week-desc", GroupPer::Week), ("modified-month-desc", GroupPer::Month), ("modified-year-desc", GroupPer::Year)] {
        bad.extend(problems(&run_def(&core, all_books(&core, "modified", Some(per), Order::Desc), &env()), &case(name)));
    }
    // (3) First day of week: Sunday (D-2680).
    bad.extend(problems(&run_def(&core, all_books(&core, "modified", Some(GroupPer::Week), Order::Desc), &sunday()), &case("modified-week-desc-sunday")));
    assert_eq!(bad, Vec::<String>::new(), "R241: All Books grouped by Modified per day, week (Monday and Sunday starts), month and year");
    // (4) A date-time after midnight in Prague but before it in UTC is in Today.
    let sb2 = sandbox();
    let root2 = midnight_vault(&sb2);
    let core2 = open(&root2, &sb2.dirs, false);
    let r = run_def(&core2, all_books(&core2, "modified", Some(GroupPer::Day), Order::Desc), &env());
    assert_eq!(problems(&r, &case("modified-day-desc-midnight")), Vec::<String>::new(), "(4) Půlnoční vlak (2026-11-18T23:30:00Z) in Today · Thu 19 Nov, not in Wed 18 Nov");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-56

/// The runtime copy of `Seskupeno podle data` with `group_by` replaced (and `extra` lines after it).
fn datum_with(group_line: &str, extra: &str) -> String {
    swapped(&fixture(&qpath(DATUM)), "group_by: finished\n", &format!("{group_line}\n{extra}"))
}

#[test]
fn fr_qry_05_ac56_reading_the_period() {
    let sb = sandbox();
    let root = vault(&sb);
    let files: Vec<(&str, String)> = vec![
        ("Den", datum_with("group_by: { finished: day }", "")),
        ("Týden", datum_with("group_by: { finished: week }", "")),
        ("Měsíc", datum_with("group_by: { finished: month }", "")),
        ("Rok", datum_with("group_by: { finished: year }", "")),
        ("Změněno", datum_with("group_by: modified", "")),
        ("Plán", datum_with("group_by: { finished: period }", "")),
        ("Čtvrtletí", datum_with("group_by: { finished: quarter }", "")),
        ("Stav po měsících", datum_with("group_by: { status: month }", "")),
        ("Seznam", datum_with("group_by: { finished: [month] }", "")),
        ("Pořadí", datum_with("group_by: { finished: month }", "lane_order: [\"2025-12-01\", \"2026-08-01\"]\n")),
    ];
    for (n, t) in &files {
        write(&root, &qpath(n), t.as_bytes());
    }
    // NFC and NFD keys: a runtime Date attribute `dočteno` with one value.
    let book = fixture(BOOK);
    write(&root, BOOK, format!("{book}  - key: dočteno\n    name: Dočteno\n    type: date\n").as_bytes());
    write(&root, "Books/Kniha o čaji.md", swapped(&fixture("Books/Kniha o čaji.md"), "finished: 2026-06-19\n", "finished: 2026-06-19\ndočteno: 2026-06-18\n").as_bytes());
    write(&root, &qpath("NFC"), datum_with("group_by: { dočteno: week }", "").as_bytes());
    write(&root, &qpath("NFD"), datum_with(&format!("group_by: {{ {}: week }}", nfd("dočteno")), "").as_bytes());
    let core = open(&root, &sb.dirs, false);
    let before = snapshot(&root);
    let e = env();
    // The period words and a plain date key.
    for (n, per, dt) in [("Den", "day", false), ("Týden", "week", false), ("Měsíc", "month", false), ("Rok", "year", false), (DATUM, "month", false), ("Změněno", "month", true)] {
        let r = run(&core, n, &e);
        assert_eq!(r.group.as_ref().map(|g| kind_word(&g.kind)), Some(format!("date:{per}:{dt}")), "{n}: a date grouping per {per}");
        assert!(!broken_keys(&r).iter().any(|k| k == "group_by"), "{n}: no group_by notice ({:?})", broken_keys(&r));
        assert_eq!(r.rows.len(), 17, "{n}: 17 books");
    }
    let d = some!(core.query("Týden").def, "Týden reads");
    assert_eq!((d.group_by.as_deref(), d.group_period, d.group_per), (Some("finished"), false, Some(GroupPer::Week)), "the def of `{{ finished: week }}`");
    let p = some!(core.query(DATUM).def, "Seskupeno podle data reads");
    assert_eq!((p.group_by.as_deref(), p.group_period, p.group_per), (Some("finished"), false, None), "a plain date key: group_per None (per month at run time)");
    let m = run(&core, DATUM, &e);
    assert_eq!(m.group.as_ref().map(|g| g.lanes.iter().filter(|l| !l.cards.is_empty() || l.current).map(|l| l.id.clone()).collect::<Vec<_>>()),
        Some(strs(&["month:2026-11", "month:2026-10", "month:2026-09", "month:2026-08", "month:2026-06", "month:2026-03", "month:2026-01", "month:2025-12", "none"])),
        "Seskupeno podle data (a wall sorted by title): per month, newest first (AP-2136, AP-2140)");
    // `{ finished: period }`: part three's Schedule, unchanged.
    let s = run(&core, "Plán", &e);
    assert_eq!(s.group.as_ref().map(|g| kind_word(&g.kind)), Some("period:false".to_string()), "{{ finished: period }}: Schedule");
    let full: Option<Vec<(String, usize)>> = s.group.as_ref().map(|g| g.lanes.iter().filter(|l| !l.cards.is_empty()).map(|l| (l.id.clone(), l.cards.len())).collect());
    assert_eq!(full, Some(vec![("period:today".to_string(), 9), ("none".to_string(), 8)]), "Schedule's lanes: Today & earlier 9, No Finished 8");
    assert!(s.group.as_ref().map(|g| g.lanes.iter().all(|l| !l.current)).unwrap_or(false), "Schedule lanes are never `current`");
    // Broken: another word, a non-date key, a non-string value (part five's notice and fallback: the ungrouped wall).
    for n in ["Čtvrtletí", "Stav po měsících", "Seznam"] {
        let r = run(&core, n, &e);
        assert_eq!((r.group.is_some(), broken_keys(&r).iter().any(|k| k == "group_by"), r.rows.len()), (false, true, 17), "{n}: a broken group_by, the ungrouped wall of 17");
    }
    // NFC and NFD keys group alike.
    let a = run(&core, "NFC", &e);
    let b = run(&core, "NFD", &e);
    let ids = |r: &QueryResult| r.group.as_ref().map(|g| (tegg_format::nfc(&g.key), g.lanes.iter().map(|l| (l.id.clone(), l.cards.len())).collect::<Vec<_>>()));
    assert!(ids(&a).is_some(), "dočteno per week: grouped ({:?})", broken_keys(&a));
    assert_eq!(ids(&b), ids(&a), "an NFD key groups as the NFC key");
    assert_eq!(a.group.as_ref().map(|g| g.lanes.iter().find(|l| !l.cards.is_empty()).map(|l| l.id.clone())), Some(Some("week:2026-06-15".to_string())), "Kniha o čaji in 15 – 21 Jun");
    // A lane_order next to a date grouping is ignored, with no notice, and kept in the file (AP-2137).
    let o = run(&core, "Pořadí", &e);
    assert_eq!(o.group.as_ref().map(|g| g.lanes.first().map(|l| l.id.clone())), Some(Some("month:2026-11".to_string())), "lane_order ignored: newest first");
    assert!(!broken_keys(&o).iter().any(|k| k == "lane_order"), "no lane_order notice");
    assert_eq!(some!(core.query("Pořadí").def, "Pořadí reads").lane_order, Some(strs(&["2025-12-01", "2026-08-01"])), "the lane_order read as written");
    drop(core);
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "reading and running rewrite nothing (no migration, AP-2140)");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-05 AC-52 (bytes)

/// One Group menu step on the base `Výborné knihy` tab through the type file: the op, then the run of the tab.
fn group_step(core: &Core, g: UsageGroupBy) -> QueryResult {
    let base = type_base(core);
    ok!(core.type_patch("book", base.as_ref(), &[TypeOp::SetViewGroup { name: VYB.into(), group_by: Some(g) }]), "type_patch SetViewGroup");
    reread(core, &[BOOK]);
    view(core, VYB)
}
fn per(key: &str, p: &str) -> UsageGroupBy {
    UsageGroupBy::Per(key.into(), per_of(p))
}

#[test]
fn fr_qry_05_ac52_group_menu_dates_and_periods() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    // (2) Finished: `    group_by: { finished: month }`, every other byte kept; the tab groups per month.
    let r = group_step(&core, per("finished", "month"));
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-vyborne-group-finished-month.yml")), "(2) line 13 → the block list with `    group_by: {{ finished: month }}`");
    assert_eq!(r.usage.as_ref().map(|u| (u.group_by.clone(), u.group_period, u.group_per)), Some((Some("finished".into()), false, Some(GroupPer::Month))), "(2) the tab's effective grouping: Finished per month");
    assert_eq!(r.group.as_ref().map(|g| kind_word(&g.kind)), Some("date:month:false".to_string()), "(2) grouped per month");
    assert_eq!(r.group.as_ref().map(|g| g.lanes.iter().map(|l| (l.id.clone(), l.cards.len())).collect::<Vec<_>>()),
        Some(vec![("month:2026-11".into(), 0), ("month:2026-10".into(), 1), ("month:2026-08".into(), 2)]), "(2) This month 0, October 2026 1, August 2026 2");
    // (3) Week.
    let r = group_step(&core, per("finished", "week"));
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-vyborne-group-finished-week.yml")), "(3) only that line: `    group_by: {{ finished: week }}`");
    assert_eq!(r.usage.as_ref().and_then(|u| u.group_per), Some(GroupPer::Week), "(3) per week");
    // (4) Modified keeps the period.
    let r = group_step(&core, per("modified", "week"));
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-vyborne-group-modified-week.yml")), "(4) `    group_by: {{ modified: week }}`");
    assert_eq!(r.group.as_ref().map(|g| kind_word(&g.kind)), Some("date:week:true".to_string()), "(4) Modified per week (a date-time)");
    // (5) Schedule, then Day.
    let r = group_step(&core, UsageGroupBy::Period("modified".into()));
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-vyborne-group-modified-period.yml")), "(5) `    group_by: {{ modified: period }}`");
    assert_eq!(r.group.as_ref().map(|g| kind_word(&g.kind)), Some("period:true".to_string()), "(5) part three's Schedule lanes");
    let r = group_step(&core, per("modified", "day"));
    assert_eq!(disk_s(&root, BOOK), Some(exp("types/book-vyborne-group-modified-day.yml")), "(5) `    group_by: {{ modified: day }}`");
    assert_eq!(r.group.as_ref().map(|g| kind_word(&g.kind)), Some("date:day:true".to_string()), "(5) per day");
    // (6) The checked period again: no write.
    let s0 = stamp(&root, BOOK);
    let _ = group_step(&core, per("modified", "day"));
    assert_eq!(stamp(&root, BOOK), s0, "(6) the checked period again writes nothing (bytes, mtime, inode)");
}

// ------------------------------------------------------------------------------------------------ FR-SYN-06 AC-60

#[test]
fn fr_syn_06_ac64_date_group_writes_are_minimal() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb.dirs, false);
    let start = snapshot(&root);
    let mut prev = start.clone();
    let tour: Vec<(UsageGroupBy, &str)> = vec![
        (per("finished", "month"), "types/book-vyborne-group-finished-month.yml"),
        (per("finished", "week"), "types/book-vyborne-group-finished-week.yml"),
        (per("modified", "week"), "types/book-vyborne-group-modified-week.yml"),
        (UsageGroupBy::Period("modified".into()), "types/book-vyborne-group-modified-period.yml"),
        (per("modified", "day"), "types/book-vyborne-group-modified-day.yml"),
    ];
    let mut effective = Vec::new();
    for (g, file) in tour {
        let again = g.clone();
        let r = group_step(&core, g);
        effective.push(r.usage.as_ref().map(|u| (u.group_by.clone(), u.group_period, u.group_per)));
        let now = snapshot(&root);
        assert_eq!(changed(&prev, &now), strs(&[BOOK]), "{file}: only book.yml, once");
        assert_eq!(disk_s(&root, BOOK), Some(exp(file)), "{file}: only the item's group_by line");
        // The same choice again writes nothing.
        let _ = group_step(&core, again);
        assert_eq!(changed(&now, &snapshot(&root)), Vec::<String>::new(), "{file}: the checked choice again writes nothing");
        prev = now;
    }
    assert_eq!(
        effective,
        vec![
            Some((Some("finished".into()), false, Some(GroupPer::Month))),
            Some((Some("finished".into()), false, Some(GroupPer::Week))),
            Some((Some("modified".into()), false, Some(GroupPer::Week))),
            Some((Some("modified".into()), true, None)),
            Some((Some("modified".into()), false, Some(GroupPer::Day))),
        ],
        "each write reads back as its grouping"
    );
    let mut all = changed(&start, &snapshot(&root));
    all.sort();
    assert_eq!(all, strs(&[BOOK]), "the tour touches no other file (bytes, mtime, inode)");
}
