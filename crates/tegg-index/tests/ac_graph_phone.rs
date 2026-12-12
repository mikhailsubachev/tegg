//! Slice AND-5a L4: FR-GRP-01 AC-62's drawn sets with the phone's `cap: 1000` (slice GT, D-3141; before, 60) (docs/acceptance/android-graph.md;
//! docs/contracts/android-graph.md §5: `tegg-index`'s query is unchanged, the phone's cap uses R111's rules,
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
    GraphRequest { centre: nfc(centre), depth, hidden_types: vec![], cap: 1000, show_all: false, ..Default::default() }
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

    // Slice GT (D-3141, R262): the phone draws every object up to 1,000.
    let d2 = got(&idx, &phone(ROZCESTNIK, 2));
    assert_eq!((d2.total, d2.nodes.len(), d2.edges.len(), d2.truncated), (161, 161, 160, false), "Rozcestník d2: all 161, 160 edges");
    let mut want: BTreeSet<String> = BTreeSet::from([nfc(ROZCESTNIK)]);
    for n in 1..=40 {
        want.insert(nfc(&paprsek(n)));
        for x in ['a', 'b', 'c'] {
            want.insert(nfc(&uzel(n, x)));
        }
    }
    assert_eq!(key_set(&d2), want, "Rozcestník, the 40 Paprsek and the 120 Uzel");

    let d3 = got(&idx, &phone(ROZCESTNIK, 3));
    assert_eq!((d3.total, d3.nodes.len(), d3.truncated), (1361, 1000, true), "Rozcestník d3: 1,000 of 1,361");
    assert!(key_set(&d2).is_subset(&key_set(&d3)), "depth 3 keeps every node of depths 0…2");

    let u = got(&idx, &phone(&uzel(1, 'a'), 2));
    assert_eq!((u.nodes.len(), u.truncated), (21, false), "Uzel 01-a d2: 21 nodes, not cut");

    let s1 = got(&idx, &phone(SIROKY, 1));
    assert_eq!((s1.nodes.len(), s1.truncated), (161, false), "Široký d1: 161 nodes, depth 1 never cut (D-978, D-3015)");
    let s2 = got(&idx, &phone(SIROKY, 2));
    assert_eq!((s2.total, s2.nodes.len(), s2.truncated), (241, 241, false), "Široký d2: all 241");
    assert!(key_set(&s1).is_subset(&key_set(&s2)), "Široký d2 keeps its depth-1 nodes");

    let hidden = got(&idx, &GraphRequest { hidden_types: vec!["page".into()], ..phone(ROZCESTNIK, 2) });
    assert_eq!((hidden.nodes.len(), hidden.truncated), (1, false), "Pages hidden from Rozcestník d2: the centre only, not cut");
}
