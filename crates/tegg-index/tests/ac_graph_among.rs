//! Slice GR-2 L4 / L2 tests of `graph_among` in `tegg-index` (docs/acceptance/views.md part seven, R248, R250;
//! docs/contracts/v1-views.md §53; D-2841, D-2845, D-2859): FR-QRY-07 AC-40 (the edges among given paths, their kinds and
//! directions, vault-wide degrees, ignored paths, the cap, determinism and a rebuild, cancellation; L2: for random path
//! sets every returned edge joins two given paths and equals the brute-force edges of graph.md R108, read through
//! `graph_neighbourhood` at depth 1), FR-QRY-07 AC-45 (the kept set with the Svazky generator), FR-FMT-12 AC-21 (NFD in,
//! NFC out) and NFR-PERF-11 AC-4's L4 report (`nfr_perf_11_ac4_graph_among_150`, nightly; skipped by the push step's
//! `--skip nfr_perf_`). Vault: a temporary copy of tests/fixtures/vaults/views with the overlay views-graph/ (without its
//! README and generator) and new-empty/.tegg; expected answers from tests/fixtures/queries-files/expected-views-graph.json.
//! Written from the ACs, the fixtures and the contract only (D-61); every check is an assertion in this file.

mod support;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde_json::{json, Value};
use support::svazky::{make_svazky, svazek};
use support::*;
use tegg_index::{AmongRequest, AmongResult, GraphError, GraphRequest, Index, NodeId};

// ------------------------------------------------------------------------------------------------ setup (no assertions)

struct Shelf {
    tmp: tempfile::TempDir,
    root: PathBuf,
}
/// The base views vault, the overlay views-graph/ over it, then new-empty/.tegg (overlay README); `svazky` books
/// generated when > 0.
fn shelf(svazky: usize) -> Shelf {
    let tmp = tempfile::tempdir().expect("setup: tempdir");
    let root = tmp.path().canonicalize().expect("setup: canonical").join("Knihy");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("views"), &root, &["README.md"]);
    copy_dir(&fx.join("views-graph"), &root, &["README.md", "make-svazky.mjs", "make-svazky.d.mts"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    if svazky > 0 {
        make_svazky(&root, svazky);
    }
    Shelf { tmp, root }
}
fn idx_of(s: &Shelf) -> Index {
    let db = s.tmp.path().join(format!("db-{}", std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos()).unwrap_or(0)));
    index_at(&s.root, &db)
}
fn golden_among() -> Value {
    let p = repo_root().join("tests/fixtures/queries-files/expected-views-graph.json");
    serde_json::from_slice(&std::fs::read(p).expect("setup: expected-views-graph.json")).expect("setup: JSON")
}
fn strs(v: &Value) -> Vec<String> {
    v.as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
}
fn req(paths: &[String], cap: usize) -> AmongRequest {
    AmongRequest { paths: paths.to_vec(), cap, ..Default::default() }
}
fn among(idx: &Index, r: &AmongRequest) -> Result<AmongResult, GraphError> {
    idx.graph_among(r, &flag())
}
/// The answer, or an assertion failure naming the request.
fn got(idx: &Index, r: &AmongRequest, what: &str) -> AmongResult {
    match among(idx, r) {
        Ok(v) => v,
        Err(e) => {
            assert!(false, "{what}: graph_among answered {e:?}");
            unreachable!()
        }
    }
}
fn id_json(id: &NodeId) -> Value {
    match id {
        NodeId::Path(p) => json!({ "path": p }),
        NodeId::Tag(k) => json!({ "tag": k }),
    }
}
/// The result in the IPC DTO shape (§55.2).
fn among_dto(r: &AmongResult) -> Value {
    json!({
        "nodes": r.nodes.iter().map(|n| json!({ "path": n.path, "objectId": n.object_id, "title": n.title, "typeKey": n.type_key, "degree": n.degree, "index": n.index })).collect::<Vec<_>>(),
        "edges": r.edges.iter().map(|e| json!({ "a": id_json(&e.a), "b": id_json(&e.b), "style": kind_name(e.style),
            "ways": e.ways.iter().map(|w| json!({ "kind": kind_name(w.kind), "from": id_json(&w.from), "key": w.key })).collect::<Vec<_>>() })).collect::<Vec<_>>(),
        "total": r.total, "truncated": r.truncated,
    })
}
fn kept(r: &AmongResult) -> Vec<String> {
    r.nodes.iter().map(|n| n.path.clone()).collect()
}
fn edge_set(r: &AmongResult) -> BTreeSet<(String, String)> {
    r.edges.iter().map(|e| pair(&sort_key(&e.a), &sort_key(&e.b))).collect()
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-40

#[test]
fn fr_qry_07_ac40_graph_among_edges_degrees_cap() {
    let s = shelf(0);
    let idx = idx_of(&s);
    let g = golden_among();
    let cases = g["among"].as_array().cloned().unwrap_or_default();
    assert!(cases.len() >= 6, "setup: the golden among cases");
    let mut bad = Vec::new();
    for c in &cases {
        let name = c["name"].as_str().unwrap_or("?");
        let paths = strs(&c["paths"]);
        let r = among(&idx, &req(&paths, c["cap"].as_u64().unwrap_or(150) as usize));
        match r {
            Ok(r) if among_dto(&r) == c["result"] => {}
            Ok(r) => bad.push(format!("{name}:\n  got  {}\n  want {}", among_dto(&r), c["result"])),
            Err(e) => bad.push(format!("{name}: {e:?}")),
        }
    }
    assert!(bad.is_empty(), "(1)…(3) {} of {} golden answers differ:\n{}", bad.len(), cases.len(), bad.join("\n"));
    // (1) Any order of the 19 paths gives the same edges and degrees.
    let all = strs(&cases[0]["paths"]);
    let mut rev = all.clone();
    rev.reverse();
    let a = got(&idx, &req(&all, 150), "the 19 books");
    let b = got(&idx, &req(&rev, 150), "the 19 books reversed");
    assert_eq!(edge_set(&a), edge_set(&b), "(1) the same 6 edges in any order");
    let deg = |r: &AmongResult| -> BTreeMap<String, usize> { r.nodes.iter().map(|n| (n.path.clone(), n.degree)).collect() };
    assert_eq!(deg(&a), deg(&b), "(1) the same degrees in any order");
    assert_eq!(b.nodes.first().map(|n| (n.path.clone(), n.index)), Some((all[18].clone(), 0)), "nodes in the given order (index 0 = the first given)");
    // (3) No edge end outside the given paths.
    for e in &a.edges {
        for end in [&e.a, &e.b] {
            assert!(matches!(end, NodeId::Path(p) if all.contains(p)), "(3) edge end {end:?} is a given path");
        }
    }
    // (5) The same answer twice and after a rebuild.
    let j: Vec<String> = cases.iter().map(|c| serde_json::to_string(&among_dto(&got(&idx, &req(&strs(&c["paths"]), 150), "again"))).unwrap_or_default()).collect();
    for (c, want) in cases.iter().zip(&j) {
        assert_eq!(&serde_json::to_string(&among_dto(&got(&idx, &req(&strs(&c["paths"]), 150), "a third time"))).unwrap_or_default(), want, "(5) two calls, same JSON");
    }
    drop(idx);
    let rebuilt = idx_of(&s);
    for (c, want) in cases.iter().zip(&j) {
        assert_eq!(&serde_json::to_string(&among_dto(&got(&rebuilt, &req(&strs(&c["paths"]), 150), "after a rebuild"))).unwrap_or_default(), want, "(5) the same after a rebuild (AR-01)");
    }
    // (5) A set cancel flag answers Cancelled; an empty request answers empty.
    let cancel = Arc::new(AtomicBool::new(true));
    assert!(matches!(rebuilt.graph_among(&req(&all, 150), &cancel), Err(GraphError::Cancelled)), "(5) a cancelled request answers Cancelled");
    let empty = got(&rebuilt, &req(&[], 150), "no paths");
    assert_eq!((empty.nodes.len(), empty.edges.len(), empty.total, empty.truncated), (0, 0, 0, false), "an empty request answers an empty result");
}

#[test]
fn fr_qry_07_ac40_graph_among_edges_degrees_cap_svazky() {
    let s = shelf(160);
    let idx = idx_of(&s);
    let paths: Vec<String> = (1..=160).map(svazek).collect();
    let r = got(&idx, &req(&paths, 150), "160 Svazky, cap 150");
    assert_eq!((r.total, r.truncated, r.nodes.len()), (160, true, 150), "(4) 160 given, 150 kept, truncated");
    assert_eq!(kept(&r), (1..=150).map(svazek).collect::<Vec<_>>(), "(4) Svazek 001…150 kept, in the given order");
    assert_eq!(r.edges.len(), 149, "(4) 149 edges");
    let all = got(&idx, &req(&paths, 1000), "160 Svazky, cap 1000");
    assert_eq!((all.total, all.truncated, all.nodes.len(), all.edges.len()), (160, false, 160, 149), "(4) cap 1000: 160 nodes, not truncated");
    let deg: BTreeMap<String, usize> = all.nodes.iter().map(|n| (n.path.clone(), n.degree)).collect();
    assert_eq!([deg.get(&svazek(1)), deg.get(&svazek(2)), deg.get(&svazek(42)), deg.get(&svazek(151))], [Some(&110), Some(&3), Some(&2), Some(&1)], "vault-wide degrees (the tag counts)");
    // The view's order for ties: reversed paths keep the same set (all degree-ranked), in the reversed order.
    let mut rev = paths.clone();
    rev.reverse();
    let rr = got(&idx, &req(&rev, 150), "reversed");
    let mut want: Vec<String> = (1..=150).map(svazek).collect();
    want.reverse();
    assert_eq!(kept(&rr), want, "(4) the kept set doesn't depend on the order; nodes in the given order");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-40 (L2)

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn chance(&mut self, pct: u64) -> bool {
        self.next() % 100 < pct
    }
}

#[test]
fn fr_qry_07_ac40_graph_among_edges_degrees_cap_property() {
    // Two vaults: the graph fixture with its hub (every kind, tags, dates, templates, trash), and the views overlay.
    let gv = hub_vault();
    let gidx = index(&gv);
    let s = shelf(0);
    let sidx = idx_of(&s);
    let mut bad: Vec<String> = Vec::new();
    for (vault_root, idx, seed) in [(&gv.root, &gidx, 0x0067_2845_0001u64), (&s.root, &sidx, 0x0067_2845_0002u64)] {
        let objects: Vec<String> = files(vault_root).into_iter().map(|(r, _)| tegg_format::nfc(&r)).filter(|r| r.ends_with(".md") && tegg_index::is_indexable(r) && !r.starts_with(".tegg/")).collect();
        let mut rng = Rng(seed);
        for case in 0..60 {
            let pct = 3 + (rng.next() % 40);
            let set: Vec<String> = objects.iter().filter(|_| rng.chance(pct)).cloned().collect();
            let r = match among(idx, &req(&set, 1000)) {
                Ok(r) => r,
                Err(e) => {
                    bad.push(format!("case {case}: {e:?}"));
                    continue;
                }
            };
            let given: BTreeSet<String> = set.iter().cloned().collect();
            // Brute force: each kept node's depth-1 neighbourhood, restricted to kept object nodes.
            let keptset: BTreeSet<String> = r.nodes.iter().map(|n| n.path.clone()).collect();
            let mut want: BTreeSet<(String, String)> = BTreeSet::new();
            for p in &keptset {
                let n = idx.graph_neighbourhood(&GraphRequest { centre: p.clone(), depth: 1, cap: 100_000, show_all: true, ..Default::default() }, &flag());
                if let Ok(n) = n {
                    for e in &n.edges {
                        let (a, b) = (sort_key(&e.a), sort_key(&e.b));
                        if keptset.contains(&a) && keptset.contains(&b) {
                            want.insert(pair(&a, &b));
                        }
                    }
                }
            }
            if edge_set(&r) != want {
                bad.push(format!("case {case}: edges {:?}, brute force {:?}", edge_set(&r), want));
            }
            let objs: BTreeSet<String> = given.iter().filter(|p| !p.starts_with("_templates/") && !p.starts_with(".trash/") && !p.starts_with("Tags/")).cloned().collect();
            let kept_objs: BTreeSet<String> = keptset.iter().filter(|p| !p.starts_with("Tags/")).cloned().collect();
            if kept_objs != objs {
                bad.push(format!("case {case}: kept {} of {} given objects (every given object is a node up to the cap)", kept_objs.len(), objs.len()));
            }
            if !keptset.is_subset(&given) {
                bad.push(format!("case {case}: a kept node wasn't given: {:?}", keptset.difference(&given).collect::<Vec<_>>()));
            }
            if keptset.iter().any(|p| p.starts_with("_templates/") || p.starts_with(".trash/")) {
                bad.push(format!("case {case}: a template or trashed path kept"));
            }
            if bad.len() >= 3 {
                break;
            }
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "every returned edge joins two given paths and equals the brute-force edges (R108)");
}

// ------------------------------------------------------------------------------------------------ FR-QRY-07 AC-45 (kept set)

#[test]
fn fr_qry_07_ac45_cap_and_show_all() {
    let s = shelf(1100);
    let idx = idx_of(&s);
    let paths: Vec<String> = (1..=1100).map(svazek).collect();
    let r = got(&idx, &req(&paths, 150), "1,100 Svazky, cap 150");
    assert_eq!((r.total, r.truncated, kept(&r)), (1100, true, (1..=150).map(svazek).collect::<Vec<_>>()), "(3) the same 150 with 1,100 generated");
    assert_eq!(r.edges.len(), 149, "(3) 149 edges");
    let big = got(&idx, &req(&paths, 5000), "cap 5000");
    assert_eq!((big.nodes.len(), big.truncated), (1000, true), "a cap above 1,000 reads as 1,000");
}

// ------------------------------------------------------------------------------------------------ FR-FMT-12 AC-21

#[test]
fn fr_fmt_12_ac21_graph_display_nfd_is_one_node() {
    let s = shelf(0);
    let mlhy = s.root.join("Books/Mlhy nad Vltavou.md");
    let text = std::fs::read_to_string(&mlhy).expect("setup: Mlhy");
    std::fs::write(&mlhy, text.replace("[[Atlas mlhy|Atlasu mlhy]]", &format!("[[{}|Atlasu mlhy]]", nfd("Atlas mlhy")))).expect("setup: NFD link");
    let car = s.root.join("Books/Čarovná mapa.md");
    std::fs::rename(&car, s.root.join(format!("Books/{}.md", nfd("Čarovná mapa")))).expect("setup: NFD rename");
    let idx = idx_of(&s);
    let g = golden_among();
    let all = strs(&g["among"][0]["paths"]);
    let r = got(&idx, &req(&all, 150), "the 19 books (NFC)");
    assert_eq!((r.nodes.len(), r.edges.len()), (19, 6), "19 nodes and 6 edges with an NFD link and an NFD file name");
    let nfd_paths: Vec<String> = all.iter().map(|p| nfd(p)).collect();
    let n = got(&idx, &req(&nfd_paths, 150), "the 19 books (NFD)");
    assert_eq!(among_dto(&n), among_dto(&r), "NFD paths in, the same NFC answer out");
    assert!(n.nodes.iter().all(|x| x.path == tegg_format::nfc(&x.path)), "every path NFC");
}

// ------------------------------------------------------------------------------------------------ NFR-PERF-11 AC-4 (L4 report)

fn p95(v: &mut [Duration]) -> Duration {
    v.sort();
    let i = ((v.len() as f64) * 0.95).ceil() as usize;
    v[i.saturating_sub(1).min(v.len() - 1)]
}
fn type_of(p: &Path) -> Option<String> {
    let t = std::fs::read_to_string(p).ok()?;
    t.lines().take(20).find_map(|l| l.strip_prefix("type: ").map(|x| x.trim().to_string()))
}

#[test]
fn nfr_perf_11_ac4_graph_among_150() {
    let tmp = tempfile::tempdir().expect("setup: tempdir");
    let root = tmp.path().join("ref");
    let mut o = gen_vault::Options::reference(1);
    o.full_images = false;
    gen_vault::generate(&root, &o).expect("setup: gen-vault");
    let idx = index_at(&root, &tmp.path().join("db"));
    let mut by_type: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for (rel, p) in files(&root) {
        if rel.ends_with(".md") && tegg_index::is_indexable(&rel) {
            if let Some(t) = type_of(&p) {
                by_type.entry(t).or_default().push(tegg_format::nfc(&rel));
            }
        }
    }
    let (ty, paths) = by_type.into_iter().max_by(|a, b| a.1.len().cmp(&b.1.len()).then(b.0.cmp(&a.0))).unwrap_or_default();
    assert!(paths.len() > 150, "the largest type has more than 150 objects ({ty}: {})", paths.len());
    let first: Vec<String> = paths.iter().take(150).cloned().collect();
    let mut samples = Vec::new();
    for i in 0..20 {
        let t0 = Instant::now();
        let r = got(&idx, &req(&first, 150), &format!("run {i}"));
        samples.push(t0.elapsed());
        assert_eq!(r.nodes.len(), 150, "150 nodes");
    }
    let all: Vec<String> = paths.clone();
    let t0 = Instant::now();
    let r = got(&idx, &req(&all, 150), "every object of the type");
    let whole = t0.elapsed();
    assert!(r.truncated, "the whole type is capped");
    println!("NFR-PERF-11 AC-4: graph_among alone, the first 150 {ty} objects, p95 {} ms of 20 runs; the whole type ({}) {} ms (reported)", p95(&mut samples).as_millis(), paths.len(), whole.as_millis());
}
