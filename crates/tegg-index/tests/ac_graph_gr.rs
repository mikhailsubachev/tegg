//! Slice GR-1 L4 tests of the neighbourhood walk without kinds (docs/acceptance/graph.md part four, FR-GRP-01 AC-55,
//! FR-GRP-07 AC-5; docs/contracts/v1-graph.md §19.2; D-2845): `GraphRequest` has no kinds field, the walk follows every
//! kind, its results equal part one's "every kind visible" golden results (and the type scenarios a, b, c, g, h), the
//! same answer twice and after a rebuild (FR-GRP-01 AC-8 with the new signature), and the vault-wide degrees R242's
//! size steps come from (D-975). Vault: a temporary copy of tests/fixtures/vaults/graph (+ the runtime hub where named).
//! Written from the ACs and the contract only (D-61); every check is an assertion in this file.

mod support;

use std::collections::BTreeMap;

use support::hub::{list, paprsek, uzel, ROZCESTNIK, SIROKY};
use support::*;
use tegg_index::{GraphError, GraphRequest, GraphResult};

fn run(idx: &tegg_index::Index, r: &GraphRequest) -> Result<GraphResult, GraphError> {
    idx.graph_neighbourhood(r, &flag())
}
/// The answer, or an assertion failure naming the request.
fn got(idx: &tegg_index::Index, r: &GraphRequest) -> GraphResult {
    match run(idx, r) {
        Ok(v) => v,
        Err(e) => {
            assert!(false, "{} d{} answered {e:?}", r.centre, r.depth);
            unreachable!()
        }
    }
}
/// The golden scenarios that hide no kind: part one's "every kind visible" results and the type scenarios.
fn type_scenarios(g: &serde_json::Value) -> Vec<serde_json::Value> {
    g["scenarios"]
        .as_array()
        .expect("setup: scenarios")
        .iter()
        .filter(|s| s["req"]["hiddenKinds"].as_array().is_none_or(|a| a.is_empty()))
        .cloned()
        .collect()
}

// ------------------------------------------------------------------------------------------------ FR-GRP-01 AC-55

#[test]
fn fr_grp_01_ac55_walk_follows_every_kind() {
    let v = graph_vault();
    let idx = index(&v);
    let g = golden();
    let scen = type_scenarios(&g);
    let names: Vec<String> = scen.iter().map(|s| s["name"].as_str().unwrap_or("?").to_string()).collect();
    for want in ["plan-d1", "plan-d2", "plan-d3", "plan-a-tags-type-off-d1", "plan-b-tags-type-off-d2"] {
        assert!(names.iter().any(|n| n == want), "setup: golden scenario {want} ({names:?})");
    }
    let mut bad = Vec::new();
    for s in &scen {
        let name = s["name"].as_str().unwrap_or("?");
        let want = golden_dto(&g, s);
        match run(&idx, &golden_req(s)) {
            Ok(r) => {
                let got = dto(&r);
                if without_counts(&got) != without_counts(&want) || nonzero_counts(&got) != nonzero_counts(&want) {
                    bad.push(format!("{name}:\n  got  {}\n  want {}", without_counts(&got), without_counts(&want)));
                }
            }
            Err(e) => bad.push(format!("{name}: {e:?}")),
        }
    }
    assert!(bad.is_empty(), "{} of {} golden results differ (every kind followed):\n{}", bad.len(), scen.len(), bad.join("\n"));
    // Plán at depth 2 with no kinds argument: 21 nodes and 24 edges (scenario d's old filter can't be sent, D-2845).
    let d2 = got(&idx, &req(PLAN, 2));
    assert_eq!((d2.nodes.len(), d2.edges.len()), (21, 24), "Plán d2: 21 nodes and 24 edges");
    for who in [JANA, PETR, VYDAJE] {
        assert!(node(&d2, &p(who)).is_some(), "Plán d2: {who} is drawn (reached by a relation)");
    }
    let d1 = got(&idx, &GraphRequest { centre: nfc(PLAN), depth: 1, hidden_types: vec![], cap: 1000, show_all: false, ..Default::default() });
    assert_eq!((d1.nodes.len(), d1.edges.len()), (10, 11), "the panel's request: Plán's 10 nodes and 11 edges");
    // (5) The same answer twice and after a rebuild (FR-GRP-01 AC-8).
    let reqs: Vec<GraphRequest> = OBJECTS.iter().flat_map(|c| (1..=3u8).map(move |d| req(c, d))).chain(scen.iter().map(golden_req)).collect();
    let first: Vec<String> = reqs.iter().map(|r| serde_json::to_string(&got(&idx, r)).unwrap_or_default()).collect();
    for (r, want) in reqs.iter().zip(&first) {
        let again = serde_json::to_string(&got(&idx, r)).unwrap_or_default();
        assert_eq!(&again, want, "{} d{}: two calls, same JSON", r.centre, r.depth);
    }
    drop(idx);
    let rebuilt = index_at(&v.root, &v.tmp.path().join("rebuilt-gr"));
    for (r, want) in reqs.iter().zip(&first) {
        let c = serde_json::to_string(&got(&rebuilt, r)).unwrap_or_default();
        assert_eq!(&c, want, "{} d{}: same JSON after a rebuild (AR-01)", r.centre, r.depth);
    }
}

// ------------------------------------------------------------------------------------------------ FR-GRP-07 AC-5 (degrees)

#[test]
fn fr_grp_07_ac5_size_by_links_on_by_default() {
    let v = hub_vault();
    let idx = index(&v);
    let degrees = |centre: &str, depth: u8| -> BTreeMap<String, usize> {
        got(&idx, &req(centre, depth)).nodes.iter().map(|n| (sort_key(&n.id), n.degree)).collect()
    };
    let plan = degrees(PLAN, 1);
    for (who, d) in [(PLAN, 9), (ROZPOCET, 6), (ZAPIS, 6), (SHRNUTI, 4), (DEN, 2), (GRAF, 1), (UKOL, 1), (RECEPT, 1)] {
        assert_eq!(plan.get(&nfc(who)).copied(), Some(d), "Plán d1: {who} has the vault-wide degree {d}");
    }
    assert_eq!(plan.get("tag:účty").copied(), Some(3), "#účty has degree 3");
    let pap = degrees(&paprsek(1), 1);
    assert_eq!(pap.len(), 5, "Paprsek 01 at depth 1: 5 nodes");
    assert_eq!(pap.get(&nfc(ROZCESTNIK)).copied(), Some(40), "Rozcestník degree 40 (large)");
    assert_eq!([pap.get(&nfc(&uzel(1, 'a'))).copied(), pap.get(&nfc(&uzel(1, 'b'))).copied()], [Some(16), Some(16)], "Uzel 01-a / -b degree 16 (medium)");
    let c = pap.get(&nfc(&uzel(1, 'c'))).copied();
    assert!(c.is_some_and(|d| d < 16), "Uzel 01-c is small ({c:?})");
    let hub = degrees(ROZCESTNIK, 1);
    assert_eq!(hub.len(), 41, "Rozcestník at depth 1: 41 nodes");
    assert!((1..=40).all(|n| hub.get(&nfc(&paprsek(n))).copied() == Some(4)), "every Paprsek has degree 4 (small)");
    let leaf = degrees(&list(1, 'a', 1), 1);
    assert_eq!(leaf.get(&nfc(SIROKY)).copied(), Some(160), "Široký has degree 160 (large)");
    for d in 1..=3u8 {
        let r = degrees(PLAN, d);
        assert_eq!(r.get(&nfc(ROZPOCET)).copied(), Some(6), "Rozpočet degree 6 at Plán d{d}");
    }
    let tags_off = got(&idx, &GraphRequest { centre: nfc(PLAN), depth: 2, hidden_types: vec!["tag".into()], cap: 150, ..Default::default() });
    assert_eq!(node(&tags_off, &p(ROZPOCET)).map(|n| n.degree), Some(6), "Rozpočet degree 6 with the Tags type hidden (vault-wide)");
}
