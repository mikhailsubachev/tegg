//! Slice AND-5a L4: FR-GRP-01 AC-62's kept sets with the phone's `cap: 60` (docs/acceptance/android-graph.md;
//! docs/contracts/android-graph.md §5: `tegg-index`'s query is unchanged, the phone's `cap: 60` uses R111's rules,
//! D-978, D-3015). Vault: a temporary copy of tests/fixtures/vaults/graph with the runtime hub.
//!
//! Red-test reading (reported as an RT point): the contract (§17) puts these kept sets into the existing
//! `tests/ac_graph_gr.rs`; the red tests may not edit an existing AC test file, so they are this new file. The core
//! doesn't change for the phone (D-3015), so this test passes before the build: it needs `Red-First-Exempt` with the
//! owner's approval and is left out of the red commit.
//! Written from the ACs and the contract only (D-61); every check is an assertion in this file.

mod support;

use std::collections::BTreeSet;

use support::hub::{paprsek, uzel, ROZCESTNIK, SIROKY};
use support::*;
use tegg_index::{GraphRequest, GraphResult};

fn phone(centre: &str, depth: u8) -> GraphRequest {
    GraphRequest { centre: nfc(centre), depth, hidden_types: vec![], cap: 60, show_all: false, ..Default::default() }
}

fn got(idx: &tegg_index::Index, r: &GraphRequest) -> GraphResult {
    match idx.graph_neighbourhood(r, &flag()) {
        Ok(v) => v,
        Err(e) => {
            assert!(false, "{} d{} answered {e:?}", r.centre, r.depth);
            unreachable!()
        }
    }
}

fn key_set(r: &GraphResult) -> BTreeSet<String> {
    r.nodes.iter().map(|n| sort_key(&n.id)).collect()
}

#[test]
fn fr_grp_01_ac62_sixty_most_connected_with_cap_60() {
    let v = hub_vault();
    let idx = index(&v);
    let d1 = got(&idx, &phone(ROZCESTNIK, 1));
    assert_eq!((d1.total, d1.nodes.len(), d1.edges.len(), d1.truncated), (41, 41, 40, false), "Rozcestník d1: 41 nodes, 40 edges, not cut");

    let d2 = got(&idx, &phone(ROZCESTNIK, 2));
    assert_eq!((d2.total, d2.nodes.len(), d2.edges.len(), d2.truncated), (161, 60, 59, true), "Rozcestník d2: 60 of 161, 59 edges");
    let mut want: BTreeSet<String> = BTreeSet::from([nfc(ROZCESTNIK)]);
    for n in 1..=40 {
        want.insert(nfc(&paprsek(n)));
    }
    for n in 1..=9 {
        want.insert(nfc(&uzel(n, 'a')));
        want.insert(nfc(&uzel(n, 'b')));
    }
    want.insert(nfc(&uzel(10, 'a')));
    assert_eq!(key_set(&d2), want, "Rozcestník, the 40 Paprsek and Uzel 01-a, 01-b … 09-a, 09-b, 10-a (degree 16, by path)");
    assert!(key_set(&d2).iter().all(|k| !k.ends_with("-c.md")), "no Uzel NN-c");

    let d3 = got(&idx, &phone(ROZCESTNIK, 3));
    assert_eq!((d3.total, d3.nodes.len(), d3.truncated), (1361, 60, true), "Rozcestník d3: 60 of 1,361");
    assert_eq!(key_set(&d3), key_set(&d2), "depth 3 keeps the same 60");

    let u = got(&idx, &phone(&uzel(1, 'a'), 2));
    assert_eq!((u.nodes.len(), u.truncated), (21, false), "Uzel 01-a d2: 21 nodes, not cut");

    let s1 = got(&idx, &phone(SIROKY, 1));
    assert_eq!((s1.nodes.len(), s1.truncated), (161, false), "Široký d1: 161 nodes, depth 1 never cut (D-978, D-3015)");
    let s2 = got(&idx, &phone(SIROKY, 2));
    assert_eq!((s2.total, s2.nodes.len(), s2.truncated), (241, 161, true), "Široký d2: the same 161 of 241");
    assert_eq!(key_set(&s2), key_set(&s1), "Široký d2 keeps its depth-1 nodes");

    let hidden = got(&idx, &GraphRequest { hidden_types: vec!["page".into()], ..phone(ROZCESTNIK, 2) });
    assert_eq!((hidden.nodes.len(), hidden.truncated), (1, false), "Pages hidden from Rozcestník d2: the centre only, not cut");
}
