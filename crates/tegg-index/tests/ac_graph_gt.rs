//! Slice GT L4 tests of the neighbourhood query (docs/acceptance/graph.md part seven R261, R262; docs/contracts/
//! v1-graph.md §22.1, §22.2; D-3140, D-3141): FR-GRP-01 AC-86 (the walk goes through tags, with or without a Tag file;
//! Daily Notes other than the centre stay leaves) and FR-GRP-02 AC-49 (Tags hidden); AC-87 and AC-88 are in
//! ac_graph_gt_drawn.rs (D-3152). The vault is a temporary copy of tests/fixtures/vaults/graph.
//! Expected values come from the README's edge and walk tables. Written from the ACs and the contract only (D-61); every check is an assertion in this file.

mod support;

use std::collections::{BTreeMap, BTreeSet};

use support::*;
use tegg_index::{GraphRequest, GraphResult};

/// What every view sends since slice GT (§22.2).
const CAP: usize = 1000;

fn got(idx: &tegg_index::Index, centre: &str, depth: u8, hidden: &[&str]) -> GraphResult {
    let r = GraphRequest {
        centre: nfc(centre),
        depth,
        hidden_types: hidden.iter().map(|h| h.to_string()).collect(),
        cap: CAP,
        show_all: false,
        ..Default::default()
    };
    match idx.graph_neighbourhood(&r, &flag()) {
        Ok(v) => v,
        Err(e) => {
            assert!(false, "{centre} d{depth} answered {e:?}");
            unreachable!()
        }
    }
}
fn size(r: &GraphResult) -> (usize, usize) {
    (r.nodes.len(), r.edges.len())
}
fn depths(r: &GraphResult) -> BTreeMap<String, u8> {
    r.nodes.iter().map(|n| (sort_key(&n.id), n.depth)).collect()
}
fn keys(r: &GraphResult) -> BTreeSet<String> {
    r.nodes.iter().map(|n| sort_key(&n.id)).collect()
}
fn at(v: &[(&str, u8)]) -> BTreeMap<String, u8> {
    v.iter().map(|(k, d)| (nfc(k), *d)).collect()
}

#[test]
fn fr_grp_01_ac86_walk_goes_through_tags() {
    let v = graph_vault();
    let idx = index(&v);
    let shape = |c: &str| (1..=3u8).map(|d| size(&got(&idx, c, d, &[]))).collect::<Vec<_>>();
    assert_eq!(shape(PLAN), vec![(10, 11), (21, 24), (23, 26)], "Plán: nodes and edges at depths 1, 2, 3");
    assert_eq!(shape(FAKTURY), vec![(2, 1), (4, 4), (14, 16)], "Faktury at depths 1, 2, 3");
    assert_eq!(shape(VYLET), vec![(3, 2), (6, 6), (16, 19)], "Výlet at depths 1, 2, 3");

    let d2 = depths(&got(&idx, PLAN, 2, &[]));
    assert_eq!(d2.get(&nfc(FAKTURY)), Some(&2), "Faktury at depth 2, through #účty");
    assert_eq!(d2.get(&nfc(VYLET)), Some(&2), "Výlet at depth 2, through #nápad, which has no file");
    let d3 = got(&idx, PLAN, 3, &[]);
    let at3: BTreeSet<String> = d3.nodes.iter().filter(|n| n.depth == 3).map(|n| sort_key(&n.id)).collect();
    assert_eq!(at3, BTreeSet::from([nfc(BETA), nfc("tag:zdraví")]), "Beta and #zdraví at depth 3");
    assert!(!keys(&d3).contains(&nfc(NAKUP)), "Nákup is reached only through Den, a Daily Note");
    assert_eq!((d3.total, d3.unfiltered, d3.hidden, d3.truncated, d3.depth_totals.clone()), (23, 23, 0, false, vec![10, 21, 23]), "Plán d3: the totals follow the same walk (§22.1)");
    let count = |r: &GraphResult, t: &str| r.type_counts.iter().find(|(k, _)| k == t).map(|(_, n)| *n);
    assert_eq!((count(&d3, "page"), count(&d3, "quick-note"), count(&d3, "tag")), (Some(6), Some(1), Some(6)), "Plán d3: 6 Pages, 1 Quick Note, 6 Tags");

    assert_eq!(depths(&got(&idx, FAKTURY, 2, &[])), at(&[(FAKTURY, 0), ("tag:účty", 1), (PLAN, 2), (ROZPOCET, 2)]), "Faktury d2");
    assert_eq!(
        depths(&got(&idx, VYLET, 2, &[])),
        at(&[(VYLET, 0), (PETR, 1), ("tag:nápad", 1), (PLAN, 2), (ZAPIS, 2), ("tag:zdraví", 2)]),
        "Výlet d2: Plán through the virtual tag #nápad"
    );
    // Den is expanded as the centre only.
    assert!(keys(&got(&idx, DEN, 1, &[])).contains(&nfc(NAKUP)), "from Den itself, Nákup is at depth 1");
}

#[test]
fn fr_grp_02_ac49_hidden_tags_stop_the_walk() {
    let v = graph_vault();
    let idx = index(&v);
    let off = |c: &str| (1..=3u8).map(|d| { let r = got(&idx, c, d, &["tag"]); (r.nodes.len(), r.edges.len(), r.hidden) }).collect::<Vec<_>>();
    assert_eq!(off(PLAN), vec![(8, 8, 2), (14, 15, 7), (16, 17, 7)], "Plán with Tags hidden: nodes, edges, hidden at depths 1, 2, 3");
    assert_eq!(off(FAKTURY), vec![(1, 0, 1), (1, 0, 3), (1, 0, 13)], "Faktury with Tags hidden: itself alone at every depth");
    let d2 = keys(&got(&idx, PLAN, 2, &["tag"]));
    assert!(!d2.contains(&nfc(FAKTURY)) && !d2.contains(&nfc(VYLET)), "nothing that only a tag reaches at depth 2");
    assert!(d2.iter().all(|k| !k.starts_with("tag:")), "no tag node");
    let d3 = depths(&got(&idx, PLAN, 3, &["tag"]));
    assert_eq!(d3.get(&nfc(VYLET)), Some(&3), "Výlet at depth 3 through Petr, as before D-3140");
}
