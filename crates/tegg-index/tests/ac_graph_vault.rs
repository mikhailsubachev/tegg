//! Slice VG L4 / L2 tests of the vault graph query in `tegg-index` (docs/acceptance/graph-vault.md R271; docs/contracts/
//! v1-graph.md §24.1; D-3352, D-3359): FR-GRP-04 AC-1 (every object and link of the fixture, one edge per pair with its
//! kinds, directions and keys, vault-wide degrees, no template, trash, unresolved or date ghost, NFC and NFD as one node,
//! the answer without a centre or `truncated`; L2: random vaults with templates, trash, self-links, NFD names and
//! unresolved links against the generator's own model) and FR-GRP-04 AC-2 (the type filter, no cap on the hub,
//! determinism and a rebuild, cancellation). The vault is a temporary copy of tests/fixtures/vaults/graph (+ new-empty/
//! .tegg, the runtime attachments, the hub where named), indexed through `Index::upsert`. Expected values come from the
//! fixture README (objects, edges E1…E27, vault-wide degrees) and graph-vault.md's table. Written from the ACs and the
//! contract only (D-61); every check is an assertion in this file.
//!
//! The index alone doesn't read `.tegg/types/`, so `type_counts` is checked here for its non-zero entries; the full
//! D-977 list (Cesty at 0) is checked through the core (crates/tegg-core/tests/ac_graph_vault.rs).
//!
//! L2 seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock); with
//! `QA_PROPERTY_SCALE` ≥ 100 (nightly) 10 seeds × 200 vaults. Every seed is printed (`seed = N`).

mod support;

use std::collections::{BTreeMap, BTreeSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use support::*;
use tegg_index::{EdgeKind, GraphError, GraphResult, Index, NodeId, PauseHook, VaultRequest};
use tegg_vault::FileVersion;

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

fn vreq(hidden: &[&str]) -> VaultRequest {
    VaultRequest { hidden_types: hidden.iter().map(|h| nfc(h)).collect(), ..Default::default() }
}
fn vault_of(idx: &Index, hidden: &[&str]) -> Result<GraphResult, GraphError> {
    idx.graph_vault(&vreq(hidden), &flag())
}
fn tk(key: &str) -> String {
    format!("tag:{}", nfc(key))
}
fn key_set(r: &GraphResult) -> BTreeSet<String> {
    r.nodes.iter().map(|n| sort_key(&n.id)).collect()
}
fn pair_set(r: &GraphResult) -> BTreeSet<(String, String)> {
    edge_pairs(r).into_iter().collect()
}
type Way = (EdgeKind, String, Option<String>);
fn ways_of(r: &GraphResult, a: &NodeId, b: &NodeId) -> Vec<Way> {
    let mut v: Vec<Way> = match edge(r, a, b) {
        Some(e) => e.ways.iter().map(|w| (w.kind, sort_key(&w.from), w.key.clone())).collect(),
        None => Vec::new(),
    };
    v.sort();
    v
}
fn w(kind: EdgeKind, from: &str, key: Option<&str>) -> Way {
    (kind, if from.starts_with("tag:") { from.to_string() } else { nfc(from) }, key.map(nfc))
}
/// A node key: a path, or `#<tag key>` for a tag node.
fn id(k: &str) -> NodeId {
    match k.strip_prefix('#') {
        Some(tag) => t(tag),
        None => p(k),
    }
}
fn skey(k: &str) -> String {
    sort_key(&id(k))
}

const VYDAJE_P: &str = VYDAJE;
const FINANCE: &str = "#finance";
const UCTY: &str = "#účty";
const NAPAD: &str = "#nápad";
const ZDRAVI: &str = "#zdraví";
const ARCHIV: &str = "#archiv";
const CESTOVANI: &str = "#cestování";

/// The fixture README's edges E1…E27: (name, a, b, ways, style).
fn readme_edges() -> Vec<(&'static str, &'static str, &'static str, Vec<Way>, EdgeKind)> {
    use EdgeKind::*;
    vec![
        ("E1", PLAN, ROZPOCET, vec![w(Link, PLAN, None), w(Relation, ROZPOCET, Some("podklady"))], Relation),
        ("E2", PLAN, ZAPIS, vec![w(Link, PLAN, None)], Link),
        ("E3", PLAN, SHRNUTI, vec![w(Embed, PLAN, None), w(Link, SHRNUTI, None)], Embed),
        ("E4", PLAN, GRAF, vec![w(Embed, PLAN, None)], Embed),
        ("E5", PLAN, UKOL, vec![w(Embed, PLAN, None), w(Relation, UKOL, Some("source"))], Embed),
        ("E6", PLAN, DEN, vec![w(Link, PLAN, None)], Link),
        ("E7", PLAN, UCTY, vec![w(Tag, PLAN, None)], Tag),
        ("E8", PLAN, NAPAD, vec![w(Tag, PLAN, None)], Tag),
        ("E9", RECEPT, PLAN, vec![w(Link, RECEPT, None)], Link),
        ("E10", ROZPOCET, JANA, vec![w(Relation, ROZPOCET, Some("vlastník"))], Relation),
        ("E11", ROZPOCET, VYDAJE_P, vec![w(Relation, ROZPOCET, Some("poznámka"))], Relation),
        ("E12", ROZPOCET, UCTY, vec![w(Tag, ROZPOCET, None)], Tag),
        ("E13", ROZPOCET, FINANCE, vec![w(Tag, ROZPOCET, None)], Tag),
        ("E14", ZAPIS, JANA, vec![w(Relation, ZAPIS, Some("účastníci"))], Relation),
        ("E15", ZAPIS, PETR, vec![w(Relation, ZAPIS, Some("účastníci"))], Relation),
        ("E16", ZAPIS, ROZPOCET, vec![w(Embed, ZAPIS, None), w(Relation, ZAPIS, Some("projekt"))], Embed),
        ("E17", ZAPIS, SMLOUVA, vec![w(Embed, ZAPIS, None)], Embed),
        ("E18", ZAPIS, CESTOVANI, vec![w(Tag, ZAPIS, None)], Tag),
        ("E19", JANA, BETA, vec![w(Link, JANA, None), w(Relation, BETA, Some("vlastník"))], Relation),
        ("E20", PETR, ZDRAVI, vec![w(Tag, PETR, None)], Tag),
        ("E21", SHRNUTI, ARCHIV, vec![w(Tag, SHRNUTI, None)], Tag),
        ("E22", BEZ, SHRNUTI, vec![w(Link, BEZ, None)], Link),
        ("E23", DEN, NAKUP, vec![w(Link, DEN, None)], Link),
        ("E24", FAKTURY, UCTY, vec![w(Link, FAKTURY, None), w(Tag, FAKTURY, None)], Link),
        ("E25", VYLET, PETR, vec![w(Link, VYLET, None)], Link),
        ("E26", VYLET, NAPAD, vec![w(Tag, VYLET, None)], Tag),
        ("E27", CHYBNA, SHRNUTI, vec![w(Link, CHYBNA, None)], Link),
    ]
}
/// The README's vault-wide degrees (D-975) of the 25 nodes.
fn readme_degrees() -> BTreeMap<String, usize> {
    [
        (PLAN, 9), (ROZPOCET, 6), (ZAPIS, 6), (SHRNUTI, 4), (JANA, 3), (PETR, 3), (UCTY, 3), (DEN, 2), (VYLET, 2), (NAPAD, 2), (BETA, 1),
        (VYDAJE_P, 1), (BEZ, 1), (CHYBNA, 1), (UKOL, 1), (NAKUP, 1), (GRAF, 1), (SMLOUVA, 1), (FAKTURY, 1), (RECEPT, 1), (FINANCE, 1),
        (ZDRAVI, 1), (ARCHIV, 1), (CESTOVANI, 1), (OSAMELA, 0),
    ]
    .iter()
    .map(|(k, d)| (skey(k), *d))
    .collect()
}
fn edges_named(names: &[&str]) -> BTreeSet<(String, String)> {
    readme_edges().into_iter().filter(|e| names.contains(&e.0)).map(|e| pair(&skey(e.1), &skey(e.2))).collect()
}
fn all_but(names: &[&str]) -> BTreeSet<(String, String)> {
    readme_edges().into_iter().filter(|e| !names.contains(&e.0)).map(|e| pair(&skey(e.1), &skey(e.2))).collect()
}
fn counts(r: &GraphResult) -> BTreeMap<String, usize> {
    r.type_counts.iter().filter(|(_, n)| *n > 0).map(|(k, n)| (k.clone(), *n)).collect()
}
fn fixture_counts() -> BTreeMap<String, usize> {
    [("page", 8), ("task", 1), ("quick-note", 1), ("daily-note", 1), ("osoba", 2), ("projekt", 2), ("schůzka", 1), ("image", 1), ("pdf", 1), ("tag", 6), ("recept", 1)]
        .iter()
        .map(|(k, n)| (nfc(k), *n))
        .collect()
}
/// §24.1 (2): vault-wide degree descending, then the sort key (§1.6).
fn in_order(r: &GraphResult) -> bool {
    r.nodes.windows(2).all(|x| x[0].degree > x[1].degree || (x[0].degree == x[1].degree && sort_key(&x[0].id) < sort_key(&x[1].id)))
}

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-1

#[test]
fn fr_grp_04_ac1_graph_vault_holds_every_object_and_link() {
    let v = graph_vault();
    let idx = index(&v);
    let r = ok!(vault_of(&idx, &[]), "graph_vault({ hiddenTypes: [] })");

    // (1) the 25 nodes and the 27 edges
    let want_nodes: BTreeSet<String> = readme_degrees().keys().cloned().collect();
    assert_eq!(key_set(&r), want_nodes, "the 25 nodes: the 19 objects, the 5 Tag files' tags and the virtual #nápad");
    assert_eq!(r.nodes.len(), 25, "25 nodes, none twice");
    assert_eq!(r.edges.len(), 27, "27 edges: {:?}", edge_pairs(&r));
    assert_eq!(pair_set(&r), all_but(&[]), "E1…E27, one per pair");
    for (name, a, b, mut ways, style) in readme_edges() {
        ways.sort();
        assert_eq!(ways_of(&r, &id(a), &id(b)), ways, "{name} ({a} – {b}): its kinds, directions and relation keys");
        assert_eq!(edge(&r, &id(a), &id(b)).map(|e| e.style), Some(style), "{name}: the strongest kind as its style (D-902)");
    }
    for e in &r.edges {
        assert!(sort_key(&e.a) < sort_key(&e.b), "a < b by sort key: {} / {}", sort_key(&e.a), sort_key(&e.b));
    }
    let n = |k: &str| node(&r, &id(k));
    assert_eq!(n(OSAMELA).map(|x| x.degree), Some(0), "Osamělá has degree 0 and is a node");
    assert_eq!(n(NAPAD).map(|x| (x.path.clone(), x.tag_key.clone(), x.type_key.clone())), Some((None, Some(nfc("nápad")), "tag".to_string())), "#nápad: a tag node with no path");
    assert_eq!(n(UCTY).map(|x| (x.path.clone(), x.tag_key.clone())), Some((Some(nfc(F_UCTY)), Some(nfc("účty")))), "#účty: the Tag file's tag node");
    assert_eq!(n(DEN).map(|x| x.type_key.clone()), Some("daily-note".to_string()), "Den is a node of its type");
    assert_eq!(n(GRAF).map(|x| x.type_key.clone()), Some("image".to_string()), "Graf is a node of its type");
    assert_eq!(n(SMLOUVA).map(|x| x.type_key.clone()), Some("pdf".to_string()), "Smlouva is a node of its type");
    assert_eq!(n(RECEPT).map(|x| x.type_key.clone()), Some("recept".to_string()), "Recept keeps its raw type key");

    // (2) degrees, counts, hidden
    let got_deg: BTreeMap<String, usize> = r.nodes.iter().map(|x| (sort_key(&x.id), x.degree)).collect();
    assert_eq!(got_deg, readme_degrees(), "every node's degree is the README's vault-wide degree");
    assert_eq!(counts(&r), fixture_counts(), "the type counts of the whole vault (non-zero entries; the D-977 list is the core's)");
    assert_eq!((r.total, r.unfiltered, r.hidden), (25, 25, 0), "total 25, unfiltered 25, hidden 0");
    assert!(r.nodes.iter().all(|x| x.depth == 1), "no centre: every node at depth 1 (§24.1 (2))");
    assert!(in_order(&r), "nodes by vault-wide degree, then sort key: {:?}", node_list(&r));

    // (3) no template, trash or ghost; Šablona's and Smazaná's links don't count
    for x in &r.nodes {
        let path = x.path.clone().unwrap_or_default();
        assert!(!path.starts_with("_templates/") && !path.starts_with(".trash/"), "node {path} under _templates/ or .trash/");
        assert!(!["Neexistující poznámka", "Nikde", "2026-10-30", "Šablona", "Smazaná"].contains(&x.title.as_str()), "ghost node {}", x.title);
    }
    assert_eq!((got_deg.get(&nfc(PLAN)), got_deg.get(&tk("účty"))), (Some(&9), Some(&3)), "Plán 9, #účty 3: no edge from Šablona or Smazaná");
    assert!(edge(&r, &p(ZAPIS), &p(DEN)).is_none(), "Zápis's plain date is no edge (D-972)");

    // (5) no centre, depth or cap: the answer has `truncated` false and one depth total
    assert!(!r.truncated, "no `truncated` (D-3352)");
    assert_eq!(r.depth_totals, vec![25], "depth_totals = [total]");
}

#[test]
fn fr_grp_04_ac1_graph_vault_holds_every_object_and_link_nfd() {
    let v = graph_vault();
    let odkaz = "Pages/NFD odkaz.md";
    let text = format!(
        "---\nid: 01JBGR0000000000000000R030\ntype: page\ntitle: NFD odkaz\ncreated: 2026-10-28T09:00:00+01:00\nmodified: 2026-10-28T09:00:00+01:00\n---\nOdkaz na [[{}]].\n",
        nfd("Plán čtvrtletí")
    );
    write(&v.root, odkaz, text.as_bytes());
    std::fs::rename(v.root.join(SHRNUTI), v.root.join(nfd(SHRNUTI))).expect("setup: NFD rename");
    let idx = index(&v);
    let r = ok!(vault_of(&idx, &[]), "graph_vault with the NFD runtime files");
    assert_eq!((r.nodes.len(), r.edges.len()), (26, 28), "26 nodes, 28 edges: {:?}", node_list(&r));
    assert_eq!(r.nodes.iter().filter(|x| x.title == nfc("Shrnutí")).count(), 1, "Shrnutí is one node");
    assert_eq!(node(&r, &p(SHRNUTI)).and_then(|x| x.path.clone()), Some(nfc(SHRNUTI)), "with its NFC path");
    assert!(edge(&r, &p(odkaz), &p(PLAN)).is_some(), "the NFD link is an edge to Plán");
    assert_eq!(node(&r, &p(PLAN)).map(|x| x.degree), Some(10), "Plán's degree counts NFD odkaz");
    for x in &r.nodes {
        assert_eq!(x.title, nfc(&x.title), "NFC title {}", x.title);
        assert_eq!(x.path.clone().map(|q| nfc(&q)), x.path, "NFC path {:?}", x.path);
    }
}

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-1 (L2)

const FIXED_SEED: u64 = 20_261_218;
struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Rng {
        Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1)
    }
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n.max(1) as u64) as usize
    }
    fn chance(&mut self, pct: u64) -> bool {
        self.next() % 100 < pct
    }
}
fn scale() -> u64 {
    std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1)
}
fn seeds() -> Vec<u64> {
    let r = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or_else(|| {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(7)
    });
    if scale() >= 100 {
        (0..10).map(|i| if i == 0 { FIXED_SEED } else { r.wrapping_add(i) }).collect()
    } else {
        vec![FIXED_SEED, r]
    }
}

const STEMS: [&str; 10] = ["Čtení", "Řeka", "Žába", "Úkol", "Šnek", "Kůň", "Měsíc", "Dům", "Píseň", "Ďábel"];
const TAGS: [&str; 3] = ["účty", "zdraví", "výlet"];

/// A random vault in memory: its files (some with NFD names) and the model of what the graph must hold.
struct World {
    files: Vec<(String, String)>,
    nodes: BTreeSet<String>,
    pairs: BTreeSet<(String, String)>,
}
fn world(rng: &mut Rng) -> World {
    let n = 3 + rng.below(14);
    let mut objs: Vec<(String, String, &str)> = Vec::new(); // (NFC path, title, type)
    for i in 0..n {
        let (ty, folder) = match rng.below(4) {
            0 => ("task", "Tasks"),
            1 => ("projekt", "Projekty"),
            _ => ("page", "Pages"),
        };
        let title = format!("{} {i}", STEMS[rng.below(STEMS.len())]);
        objs.push((nfc(&format!("{folder}/{title}.md")), nfc(&title), ty));
    }
    let mut files = Vec::new();
    let mut nodes: BTreeSet<String> = objs.iter().map(|o| o.0.clone()).collect();
    let mut pairs = BTreeSet::new();
    let add = |pairs: &mut BTreeSet<(String, String)>, a: &str, b: &str| {
        if a != b {
            pairs.insert(pair(a, b));
        }
    };
    for i in 0..n {
        let (path, title, ty) = objs[i].clone();
        let mut front = format!("---\nid: 01JBVG{:020}\ntype: {ty}\ntitle: {title}\n", i);
        let mut tags = Vec::new();
        for tg in TAGS {
            if rng.chance(20) {
                tags.push(tg);
                nodes.insert(format!("tag:{}", nfc(tg)));
                add(&mut pairs, &path, &format!("tag:{}", nfc(tg)));
            }
        }
        if !tags.is_empty() {
            front.push_str(&format!("tags: [{}]\n", tags.join(", ")));
        }
        if rng.chance(30) {
            let j = rng.below(n);
            front.push_str(&format!("vztah: \"[[{}]]\"\n", objs[j].1));
            add(&mut pairs, &path, &objs[j].0);
        }
        front.push_str("---\n");
        let mut body = String::new();
        for _ in 0..rng.below(4) {
            let j = rng.below(n);
            let target = if rng.chance(30) { nfd(&objs[j].1) } else { objs[j].1.clone() };
            body.push_str(&format!("{}[[{target}]] text. ", if rng.chance(25) { "!" } else { "" }));
            add(&mut pairs, &path, &objs[j].0);
        }
        if rng.chance(30) {
            body.push_str(&format!("[[{title}]] ")); // self-link
        }
        if rng.chance(30) {
            body.push_str("[[Nikde nic]] [[2026-12-31]] "); // unresolved, a date without a note
        }
        if rng.chance(20) {
            let tg = TAGS[rng.below(TAGS.len())];
            body.push_str(&format!("#{tg} "));
            nodes.insert(format!("tag:{}", nfc(tg)));
            add(&mut pairs, &path, &format!("tag:{}", nfc(tg)));
        }
        let on_disk = if rng.chance(30) { nfd(&path) } else { path.clone() };
        files.push((on_disk, format!("{front}{body}\n")));
    }
    // Templates and the trash link and tag everything; they never count.
    let all: Vec<String> = objs.iter().map(|o| format!("[[{}]]", o.1)).collect();
    files.push(("_templates/Page/Šablona.md".into(), format!("---\ntype: page\ntags: [účty, zdraví, nová]\n---\n{}\n", all.join(" "))));
    files.push((".trash/Pages/Smazaná.md".into(), format!("---\ntype: page\ntags: [výlet, jiná]\n---\n{} #účty\n", all.join(" "))));
    World { files, nodes, pairs }
}
fn version(bytes: &[u8]) -> FileVersion {
    let mut hash = [0u8; 32];
    for (i, b) in bytes.iter().enumerate() {
        hash[i % 32] ^= *b;
    }
    FileVersion { mtime_ns: 1_790_000_000_000_000_000, size: bytes.len() as u64, hash }
}
fn built(w: &World, dir: &std::path::Path) -> Index {
    let mut idx = Index::open(&dir.join("index.sqlite")).expect("setup: Index::open");
    for (p, t) in &w.files {
        if !tegg_index::is_indexable(p) {
            continue;
        }
        idx.upsert(p, t.as_bytes(), &version(t.as_bytes())).expect("setup: upsert");
    }
    idx
}

#[test]
fn fr_grp_04_ac1_graph_vault_holds_every_object_and_link_props() {
    let per_seed = if scale() >= 100 { 200 } else { 12 };
    for seed in seeds() {
        println!("seed = {seed}");
        let mut rng = Rng::new(seed);
        for step in 0..per_seed {
            let w = world(&mut rng);
            let tmp = tempfile::tempdir().expect("setup: tempdir");
            let idx = built(&w, tmp.path());
            let r = ok!(vault_of(&idx, &[]), format!("seed {seed} step {step}"));
            assert_eq!(key_set(&r), w.nodes, "seed {seed} step {step}: the nodes are exactly the non-template, non-trashed objects and the used tags");
            assert_eq!(r.nodes.len(), w.nodes.len(), "seed {seed} step {step}: no node twice (NFC and NFD are one)");
            assert_eq!(pair_set(&r), w.pairs, "seed {seed} step {step}: the edges are the generator's references, one per pair, no self-edge");
            assert_eq!(r.edges.len(), w.pairs.len(), "seed {seed} step {step}: one edge per pair");
            let mut deg: BTreeMap<String, usize> = w.nodes.iter().map(|k| (k.clone(), 0)).collect();
            for (a, b) in &w.pairs {
                *deg.entry(a.clone()).or_default() += 1;
                *deg.entry(b.clone()).or_default() += 1;
            }
            let got: BTreeMap<String, usize> = r.nodes.iter().map(|x| (sort_key(&x.id), x.degree)).collect();
            assert_eq!(got, deg, "seed {seed} step {step}: vault-wide degrees");
            assert!(in_order(&r), "seed {seed} step {step}: the §24.1 order");
            assert_eq!((r.total, r.unfiltered, r.hidden, r.truncated), (w.nodes.len(), w.nodes.len(), 0, false), "seed {seed} step {step}: totals");
            let no_tags = ok!(vault_of(&idx, &["tag"]), format!("seed {seed} step {step}, Tags hidden"));
            let objs: BTreeSet<String> = w.nodes.iter().filter(|k| !k.starts_with("tag:")).cloned().collect();
            assert_eq!(key_set(&no_tags), objs, "seed {seed} step {step}: `tag` hidden leaves the objects");
            assert_eq!(pair_set(&no_tags), w.pairs.iter().filter(|(a, b)| !a.starts_with("tag:") && !b.starts_with("tag:")).cloned().collect::<BTreeSet<_>>(), "seed {seed} step {step}: and the edges among them");
            assert_eq!(no_tags.hidden, w.nodes.len() - objs.len(), "seed {seed} step {step}: hidden = unfiltered − total");
        }
    }
}

// ------------------------------------------------------------------------------------------------ FR-GRP-04 AC-2

#[test]
fn fr_grp_04_ac2_filters_and_no_cap() {
    let v = graph_vault();
    let idx = index(&v);
    let all = ok!(vault_of(&idx, &[]), "unfiltered");

    // (1) Tags hidden
    let r = ok!(vault_of(&idx, &["tag"]), "Tags hidden");
    assert_eq!((r.nodes.len(), r.edges.len(), r.hidden), (19, 18, 6), "Tags hidden: 19 nodes, 18 edges, 6 hidden");
    assert_eq!(pair_set(&r), all_but(&["E7", "E8", "E12", "E13", "E18", "E20", "E21", "E24", "E26"]), "E7, E8, E12, E13, E18, E20, E21, E24, E26 go");
    assert!(r.nodes.iter().all(|x| x.type_key != "tag"), "no tag node");
    assert_eq!(r.type_counts, all.type_counts, "the type counts are the unfiltered vault's");
    assert_eq!((r.total, r.unfiltered), (19, 25), "total 19 of 25");
    assert_eq!(node(&r, &p(FAKTURY)).map(|x| x.degree), Some(1), "degrees stay vault-wide (Faktury 1, unlinked here)");

    // (2) only Pages and Osoby; every type hidden; an unknown key ignored
    let others = ["task", "quick-note", "daily-note", "cesta", "projekt", "schůzka", "image", "pdf", "tag", "recept"];
    let r = ok!(vault_of(&idx, &others), "only Pages and Osoby");
    assert_eq!((r.nodes.len(), r.edges.len(), r.hidden), (10, 3, 15), "10 nodes, 3 edges, 15 hidden");
    assert_eq!(pair_set(&r), edges_named(&["E3", "E22", "E27"]), "E3, E22, E27");
    let none: Vec<&str> = others.iter().copied().chain(["page", "osoba"]).collect();
    let r = ok!(vault_of(&idx, &none), "every type hidden");
    assert_eq!((r.nodes.len(), r.edges.len(), r.hidden, r.total, r.unfiltered), (0, 0, 25, 0, 25), "0 nodes, hidden 25");
    let r = ok!(vault_of(&idx, &["kniha"]), "an unknown key");
    assert_eq!((r.nodes.len(), r.hidden), (25, 0), "an unknown type key is ignored (D-977)");
}

#[test]
fn fr_grp_04_ac2_filters_and_no_cap_hub() {
    let v = hub_vault();
    let idx = index(&v);
    let r = ok!(vault_of(&idx, &[]), "the hub");
    assert_eq!((r.nodes.len(), r.edges.len()), (1387, 1547), "1,387 nodes and 1,547 edges: no cap (D-3352)");
    assert!(!r.truncated, "not truncated");
    let keys = key_set(&r);
    for k in support::hub::hub_files().iter().map(|(path, _)| nfc(path)) {
        assert!(keys.contains(&k), "{k} is drawn (no node dropped)");
    }
    assert_eq!(node(&r, &p(support::hub::SIROKY)).map(|x| x.degree), Some(160), "Široký with its 160 Lists");
    assert_eq!(r.nodes.first().map(|x| sort_key(&x.id)), Some(nfc(support::hub::SIROKY)), "Široký (160) first by degree");
    assert_eq!(counts(&r).get("page"), Some(&1370), "Pages 1,370");
    let t = ok!(vault_of(&idx, &["tag"]), "the hub, Tags hidden");
    assert_eq!((t.nodes.len(), t.edges.len(), t.hidden), (1381, 1538, 6), "Tags hidden: 1,381 and 1,538");
}

#[test]
fn fr_grp_04_ac2_filters_and_no_cap_rebuild_and_cancel() {
    let v = graph_vault();
    let idx = index(&v);
    for hidden in [&[][..], &["tag"][..], &["page", "osoba"][..]] {
        let a = serde_json::to_string(&ok!(vault_of(&idx, hidden), format!("{hidden:?}"))).unwrap_or_default();
        let b = serde_json::to_string(&ok!(vault_of(&idx, hidden), format!("{hidden:?} again"))).unwrap_or_default();
        assert!(a.len() > 20, "{hidden:?}: an answer");
        assert_eq!(a, b, "{hidden:?}: two calls, the same JSON");
        let rebuilt = index_at(&v.root, &v.tmp.path().join(format!("rebuilt-{}", hidden.len())));
        let c = serde_json::to_string(&ok!(vault_of(&rebuilt, hidden), format!("{hidden:?} after a rebuild"))).unwrap_or_default();
        assert_eq!(c, a, "{hidden:?}: the same JSON after deleting and rebuilding the index (AR-01)");
    }

    // A cancelled request ends as Cancelled with no result (§24.1 (4); the core wrapper's window slot is the core's test).
    let hv = hub_vault();
    let hidx = index(&hv);
    let cancel: tegg_index::CancelFlag = Arc::new(AtomicBool::new(false));
    let levels = Arc::new(Mutex::new(Vec::<u8>::new()));
    let (c2, l2) = (cancel.clone(), levels.clone());
    let r = VaultRequest {
        pause: Some(PauseHook(Arc::new(move |level: u8| {
            l2.lock().unwrap_or_else(|e| e.into_inner()).push(level);
            if level == 1 {
                c2.store(true, Ordering::SeqCst);
            }
        }))),
        ..vreq(&[])
    };
    let got = hidx.graph_vault(&r, &cancel);
    assert_eq!(got.err(), Some(GraphError::Cancelled), "the flag set after the nodes are chosen ends the request as Cancelled");
    assert_eq!(levels.lock().unwrap_or_else(|e| e.into_inner()).first().copied(), Some(1), "the pause hook ran after the nodes");
    let control = ok!(hidx.graph_vault(&vreq(&[]), &flag()), "a new request after the cancelled one");
    assert_eq!(control.nodes.len(), 1387, "answers in full");
}
