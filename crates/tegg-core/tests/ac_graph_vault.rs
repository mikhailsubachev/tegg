//! Slice VG L4 tests of the core's vault graph (docs/acceptance/graph-vault.md R271; docs/contracts/v1-graph.md §24.1 (5),
//! §1.5, §1.7; D-3352, D-3359): FR-GRP-04 AC-1 (2) (the type counts of the whole vault in D-977's order, with the vault's
//! type definitions, which only the core reads: Cesty at 0, `recept` last; `hidden` 0), FR-GRP-04 AC-2 (1), (2) (the
//! counts stay the unfiltered vault's under a filter) and (4) (a new request of either kind from the same window cancels
//! the running one: `graph_vault` shares the window's slot with `graph_neighbourhood`). Vault: a temporary copy of
//! tests/fixtures/vaults/graph (+ new-empty/.tegg, the runtime attachments, the hub where named).
//! Written from the ACs and the contract only (D-61); every check is an assertion in this file.
//!
//! Contract reading (reported): `Core::graph_vault(&self, window: &str, req: VaultRequest)` takes the request by value
//! (§24.1 (5)); `VaultRequest` is `tegg_index::VaultRequest` (§24.1), used here through tegg-index's test-hooks feature.

mod common;
mod graph_setup;

use std::sync::mpsc::channel;
use std::sync::Arc;
use std::time::Duration;

use common::*;
use graph_setup::*;
use tegg_core::{GraphError, GraphResult, PauseHook};
use tegg_index::VaultRequest;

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

fn tc(v: [usize; 12]) -> Vec<(String, usize)> {
    ["page", "task", "quick-note", "daily-note", "cesta", "osoba", "projekt", "schůzka", "image", "pdf", "tag", "recept"]
        .iter()
        .zip(v)
        .map(|(k, n)| (tegg_format::nfc(k), n))
        .collect()
}
fn vreq(hidden: &[&str]) -> VaultRequest {
    VaultRequest { hidden_types: hidden.iter().map(|h| tegg_format::nfc(h)).collect(), ..Default::default() }
}
fn shape(r: &GraphResult) -> (usize, usize, usize, usize, usize) {
    (r.nodes.len(), r.edges.len(), r.total, r.unfiltered, r.hidden)
}

#[test]
fn fr_grp_04_ac1_graph_vault_holds_every_object_and_link_in_the_core() {
    let sb = sandbox();
    let root = graph_vault(&sb);
    let core = open(&root, &sb.dirs);
    let r = ok!(core.graph_vault(WINDOW, vreq(&[])), "graph_vault({ hiddenTypes: [] })");
    assert_eq!(shape(&r), (25, 27, 25, 25, 0), "25 nodes, 27 edges, total 25, unfiltered 25, hidden 0");
    assert_eq!(r.type_counts, tc([8, 1, 1, 1, 0, 2, 2, 1, 1, 1, 6, 1]), "the type counts of the whole vault in D-977's order");
    assert!(!r.truncated, "no `truncated` (D-3352)");
}

#[test]
fn fr_grp_04_ac2_filters_and_no_cap_in_the_core() {
    let sb = sandbox();
    let root = graph_vault(&sb);
    let core = open(&root, &sb.dirs);
    let all = tc([8, 1, 1, 1, 0, 2, 2, 1, 1, 1, 6, 1]);
    let r = ok!(core.graph_vault(WINDOW, vreq(&["tag"])), "Tags hidden");
    assert_eq!(shape(&r), (19, 18, 19, 25, 6), "Tags hidden: 19 nodes, 18 edges, hidden 6");
    assert_eq!(r.type_counts, all, "the type counts are unchanged");
    let others = ["task", "quick-note", "daily-note", "cesta", "projekt", "schůzka", "image", "pdf", "tag", "recept"];
    let r = ok!(core.graph_vault(WINDOW, vreq(&others)), "only Pages and Osoby");
    assert_eq!(shape(&r), (10, 3, 10, 25, 15), "10 nodes, 3 edges, hidden 15");
    assert_eq!(r.type_counts, all, "the type counts are unchanged");
    let every: Vec<&str> = others.iter().copied().chain(["page", "osoba"]).collect();
    let r = ok!(core.graph_vault(WINDOW, vreq(&every)), "every type hidden");
    assert_eq!(shape(&r), (0, 0, 0, 25, 25), "0 nodes, hidden 25");
    assert_eq!(r.type_counts, all, "the type counts are unchanged");
}

#[test]
fn fr_grp_04_ac2_filters_and_no_cap_one_request_per_window() {
    let sb = sandbox();
    let root = hub_vault(&sb);
    let core = open(&root, &sb.dirs);
    let control = ok!(core.graph_vault(WINDOW, vreq(&[])), "positive control: the hub without a cancel");
    assert_eq!((control.nodes.len(), control.edges.len()), (1387, 1547), "the hub: 1,387 nodes and 1,547 edges");
    let paused_request = || {
        let (paused_tx, paused_rx) = channel::<u8>();
        let (go_tx, go_rx) = channel::<()>();
        let go_rx = std::sync::Mutex::new(go_rx);
        let r = VaultRequest {
            pause: Some(PauseHook(Arc::new(move |level: u8| {
                if level == 1 {
                    let _ = paused_tx.send(level);
                    let _ = go_rx.lock().unwrap_or_else(|e| e.into_inner()).recv_timeout(Duration::from_secs(10));
                }
            }))),
            ..vreq(&[])
        };
        (r, paused_rx, go_tx)
    };
    // A second graph_vault from the same window cancels the first.
    let (first, paused_rx, go_tx) = paused_request();
    std::thread::scope(|s| {
        let a = s.spawn(|| core.graph_vault(WINDOW, first));
        let paused = paused_rx.recv_timeout(Duration::from_secs(10)).is_ok();
        let b = s.spawn(|| core.graph_vault(WINDOW, vreq(&["tag"])));
        std::thread::sleep(Duration::from_millis(300));
        let _ = go_tx.send(());
        let a = a.join().unwrap_or(Err(GraphError::NotReady));
        let b = b.join().unwrap_or(Err(GraphError::NotReady));
        assert!(paused, "the first request reached the pause hook after the nodes");
        assert_eq!(a.err(), Some(GraphError::Cancelled), "a second graph_vault from the same window cancelled the first");
        assert_eq!(ok!(b, "the second request").nodes.len(), 1381, "the second answers normally (Tags hidden)");
    });
    // A graph_neighbourhood from the same window cancels a running graph_vault (one slot per window, §24.1 (5)).
    let (first, paused_rx, go_tx) = paused_request();
    std::thread::scope(|s| {
        let a = s.spawn(|| core.graph_vault(WINDOW, first));
        let paused = paused_rx.recv_timeout(Duration::from_secs(10)).is_ok();
        let b = s.spawn(|| core.graph_neighbourhood(WINDOW, &req(PLAN, 1)));
        std::thread::sleep(Duration::from_millis(300));
        let _ = go_tx.send(());
        let a = a.join().unwrap_or(Err(GraphError::NotReady));
        let b = b.join().unwrap_or(Err(GraphError::NotReady));
        assert!(paused, "the vault request reached the pause hook");
        assert_eq!(a.err(), Some(GraphError::Cancelled), "graph_neighbourhood from the same window cancelled the running graph_vault");
        assert_eq!(ok!(b, "Plán d1").nodes.len(), 10, "Plán at depth 1 answers normally");
    });
    // Another window doesn't cancel it.
    let (first, paused_rx, go_tx) = paused_request();
    std::thread::scope(|s| {
        let a = s.spawn(|| core.graph_vault(WINDOW, first));
        let paused = paused_rx.recv_timeout(Duration::from_secs(10)).is_ok();
        let b = s.spawn(|| core.graph_vault("capture", vreq(&[])));
        std::thread::sleep(Duration::from_millis(300));
        let _ = go_tx.send(());
        let a = a.join().unwrap_or(Err(GraphError::NotReady));
        let b = b.join().unwrap_or(Err(GraphError::NotReady));
        assert!(paused, "the vault request reached the pause hook");
        assert_eq!(ok!(a, "the main window's request").nodes.len(), 1387, "a request from another window leaves it running");
        assert_eq!(ok!(b, "the other window's request").nodes.len(), 1387, "and answers itself");
    });
}
