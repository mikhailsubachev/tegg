//! Slice GT L4 tests of the neighbourhood query (docs/acceptance/graph.md part seven R262; docs/contracts/v1-graph.md
//! §22.2; D-3141): FR-GRP-01 AC-87 (every object up to 1,000) and AC-88 (the 1,000 that D-978's rule keeps of 1,361), on
//! a temporary copy of tests/fixtures/vaults/graph with the hub of its README. The core already took a cap of 1,000, so
//! they pass before the build (D-3152). Written from the ACs and the contract only (D-61).

mod support;

use std::collections::{BTreeMap, BTreeSet};

use support::hub::{list, paprsek, uzel, ROZCESTNIK, SIROKY};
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
fn depths(r: &GraphResult) -> BTreeMap<String, u8> {
    r.nodes.iter().map(|n| (sort_key(&n.id), n.depth)).collect()
}
fn keys(r: &GraphResult) -> BTreeSet<String> {
    r.nodes.iter().map(|n| sort_key(&n.id)).collect()
}

#[test]
fn fr_grp_01_ac87_every_object_is_drawn() {
    let v = hub_vault();
    let idx = index(&v);
    let d2 = got(&idx, ROZCESTNIK, 2, &[]);
    assert_eq!((d2.total, d2.nodes.len(), d2.edges.len(), d2.truncated), (161, 161, 160, false), "Rozcestník d2: 161 nodes, 160 edges, not cut");
    let mut want = BTreeSet::from([nfc(ROZCESTNIK)]);
    for n in 1..=40 {
        want.insert(nfc(&paprsek(n)));
        for x in ['a', 'b', 'c'] {
            want.insert(nfc(&uzel(n, x)));
        }
    }
    assert_eq!(keys(&d2), want, "the centre, 40 Paprsek and 120 Uzel");
    let s1 = got(&idx, SIROKY, 1, &[]);
    assert_eq!((s1.total, s1.nodes.len(), s1.edges.len(), s1.truncated), (161, 161, 160, false), "Široký d1: 161 nodes");
    let s2 = got(&idx, SIROKY, 2, &[]);
    assert_eq!((s2.total, s2.nodes.len(), s2.edges.len(), s2.truncated), (241, 241, 320, false), "Široký d2: 241 nodes");
}

#[test]
fn fr_grp_01_ac88_above_a_thousand() {
    let v = hub_vault();
    let idx = index(&v);
    let d2 = got(&idx, ROZCESTNIK, 2, &[]);
    let d3 = got(&idx, ROZCESTNIK, 3, &[]);
    assert_eq!((d3.total, d3.nodes.len(), d3.truncated), (1361, 1000, true), "Rozcestník d3: exactly 1,000 of 1,361");
    assert_eq!(d3.depth_totals, vec![41, 161, 1361], "the lower depth's total is in the answer (`Depth 2 · 161`)");
    assert!(keys(&d2).is_subset(&keys(&d3)), "all 161 of depths 0…2");
    let lists: BTreeSet<String> = keys(&d3).difference(&keys(&d2)).cloned().collect();
    let (mut two, mut one) = (Vec::new(), Vec::new());
    for n in 1..=40 {
        for x in ['a', 'b'] {
            for m in 1..=15 {
                if m <= 2 { two.push(nfc(&list(n, x, m))) } else { one.push(nfc(&list(n, x, m))) }
            }
        }
    }
    one.sort();
    assert_eq!((two.len(), lists.len()), (160, 839), "839 List");
    let want: BTreeSet<String> = two.into_iter().chain(one.into_iter().take(679)).collect();
    assert_eq!(lists, want, "first the 160 List of degree 2, then 679 others by path");
    // Every kept node has a drawn neighbour one step closer (D-978).
    let depth = depths(&d3);
    let mut joined = BTreeSet::from([nfc(ROZCESTNIK)]);
    for (a, b) in edge_pairs(&d3) {
        let (da, db) = (depth.get(&a).copied(), depth.get(&b).copied());
        assert!(da.is_some() && db.is_some(), "edge {a} – {b} joins two drawn nodes");
        if da < db { joined.insert(b); } else if db < da { joined.insert(a); }
    }
    assert_eq!(joined, keys(&d3), "every drawn node has a drawn neighbour one step closer");
}
