//! Slice GT L2: FR-GRP-01 AC-86's property (docs/acceptance/graph.md part seven R261; docs/contracts/v1-graph.md §22.1;
//! D-3140): on random vaults a node's depth is its shortest distance from the centre in the graph where only Daily Notes
//! other than the centre have no way out, so tags with and without a Tag file are walked; the result holds exactly the
//! nodes within the asked depth, `depth_totals` and `unfiltered` follow the same walk, and FR-GRP-02 AC-49's hidden Tags
//! give the same graph as a vault whose tags don't exist. The expected distances come from relaxing the references the
//! generator wrote until nothing changes, not from a breadth-first walk like the query's. Synthetic Czech titles (D-50).
//! Written from the ACs and the contract only (D-61).
//!
//! Seeds (TS-L2): a fixed seed plus one random seed per run (`QA_SEED` when set, else the clock), printed as
//! `seed = N`; with `QA_PROPERTY_SCALE` ≥ 100 (nightly) 10 seeds × 1,000 vaults.

use std::collections::{BTreeMap, BTreeSet};

use tegg_index::{CancelFlag, GraphRequest, GraphResult, Index, NodeId};
use tegg_vault::FileVersion;

const FIXED_SEED: u64 = 20_261_212;
const TITLES: [&str; 8] = ["Čtení", "Řeka", "Žába", "Šnek", "Ďábel", "Kůň", "Měsíc", "Píseň"];
/// `účty` and `zdraví` get a Tag file in some vaults; `nápad` never does.
const TAGS: [&str; 3] = ["účty", "zdraví", "nápad"];

struct Rng(u64);
impl Rng {
    fn below(&mut self, n: u64) -> u64 {
        // splitmix64
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        (z ^ (z >> 31)) % n.max(1)
    }
}

struct World {
    /// path → is a Daily Note
    notes: Vec<(String, bool)>,
    files: Vec<(String, String)>,
    /// undirected references as sort keys
    pairs: BTreeSet<(String, String)>,
}

fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}

fn world(rng: &mut Rng) -> World {
    let n = 4 + rng.below(9) as usize;
    let notes: Vec<(String, String, bool)> = (0..n)
        .map(|i| {
            let daily = rng.below(4) == 0;
            let title = if daily { format!("2026-11-{:02}", i + 1) } else { format!("{} {i}", TITLES[rng.below(TITLES.len() as u64) as usize]) };
            (nfc(&format!("{}/{title}.md", if daily { "Daily" } else { "Pages" })), title, daily)
        })
        .collect();
    let mut files = Vec::new();
    let mut pairs = BTreeSet::new();
    let mut used = BTreeSet::new();
    for (i, (path, title, daily)) in notes.iter().enumerate() {
        let mut body = String::new();
        for _ in 0..rng.below(3) {
            let j = rng.below(n as u64) as usize;
            body.push_str(&format!("[[{}]] ", notes[j].1));
            if i != j {
                pairs.insert((path.clone(), notes[j].0.clone()));
            }
        }
        for t in TAGS {
            if rng.below(100) < 35 {
                body.push_str(&format!("#{t} "));
                used.insert(t);
                pairs.insert((path.clone(), nfc(&format!("tag:{t}"))));
            }
        }
        let front = if *daily { format!("type: daily-note\ntitle: {title}\ndate: {title}\n") } else { format!("type: page\ntitle: {title}\n") };
        files.push((path.clone(), format!("---\n{front}---\n{body}\n")));
    }
    for (t, name) in [("účty", "Účty"), ("zdraví", "Zdraví")] {
        if rng.below(2) == 0 && used.contains(t) {
            files.push((nfc(&format!("Tags/{name}.md")), format!("---\ntype: tag\ntitle: {name}\n---\n")));
        }
    }
    World { notes: notes.into_iter().map(|(p, _, d)| (p, d)).collect(), files, pairs }
}

/// Shortest distances from `centre`, by relaxation: a step leaves a node unless it is a Daily Note other than the centre.
fn distances(w: &World, centre: &str, tags: bool) -> BTreeMap<String, u32> {
    let closed: BTreeSet<&str> = w.notes.iter().filter(|(p, d)| *d && p != centre).map(|(p, _)| p.as_str()).collect();
    let mut dist = BTreeMap::from([(centre.to_string(), 0u32)]);
    loop {
        let mut changed = false;
        for (a, b) in &w.pairs {
            if !tags && b.starts_with("tag:") {
                continue;
            }
            for (from, to) in [(a, b), (b, a)] {
                if closed.contains(from.as_str()) {
                    continue;
                }
                if let Some(d) = dist.get(from).copied() {
                    if dist.get(to).is_none_or(|x| *x > d + 1) {
                        dist.insert(to.clone(), d + 1);
                        changed = true;
                    }
                }
            }
        }
        if !changed {
            return dist;
        }
    }
}

fn build(w: &World, dir: &std::path::Path) -> Index {
    let mut idx = Index::open(&dir.join("index.sqlite")).expect("setup: Index::open");
    for (p, t) in &w.files {
        let mut hash = [0u8; 32];
        for (i, b) in t.bytes().enumerate() {
            hash[i % 32] ^= b;
        }
        idx.upsert(p, t.as_bytes(), &FileVersion { mtime_ns: 1_790_000_000_000_000_000, size: t.len() as u64, hash }).expect("setup: upsert");
    }
    idx
}

fn ask(idx: &Index, centre: &str, depth: u8, hidden: &[&str]) -> Option<GraphResult> {
    let flag: CancelFlag = Default::default();
    let r = GraphRequest { centre: centre.to_string(), depth, hidden_types: hidden.iter().map(|h| h.to_string()).collect(), cap: 1000, ..Default::default() };
    idx.graph_neighbourhood(&r, &flag).ok()
}
fn got(r: &GraphResult) -> BTreeMap<String, u32> {
    r.nodes
        .iter()
        .map(|n| {
            let key = match &n.id {
                NodeId::Path(p) => p.clone(),
                NodeId::Tag(k) => format!("tag:{k}"),
            };
            (key, n.depth as u32)
        })
        .collect()
}
fn within(d: &BTreeMap<String, u32>, depth: u8) -> BTreeMap<String, u32> {
    d.iter().filter(|(_, x)| **x <= depth as u32).map(|(k, x)| (k.clone(), *x)).collect()
}

/// Runs `check` on every (vault, centre, depth); returns the failures with their seed.
fn property(check: impl Fn(&World, &Index, &str, u8) -> Result<(), String>) -> Vec<String> {
    let scale: u32 = std::env::var("QA_PROPERTY_SCALE").ok().and_then(|s| s.parse().ok()).unwrap_or(1);
    let random = std::env::var("QA_SEED").ok().and_then(|s| s.parse().ok()).unwrap_or_else(|| {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() as u64).unwrap_or(7)
    });
    let (seeds, vaults) = if scale >= 100 { ((0..10).map(|i| if i == 0 { FIXED_SEED } else { random.wrapping_add(i) }).collect(), 1000) } else { (vec![FIXED_SEED, random], 12) };
    let mut bad = Vec::new();
    for seed in seeds {
        println!("seed = {seed}");
        let mut rng = Rng(seed);
        for step in 0..vaults {
            let w = world(&mut rng);
            let dir = tempfile::tempdir().expect("setup: tempdir");
            let idx = build(&w, dir.path());
            for _ in 0..3 {
                let centre = w.notes[rng.below(w.notes.len() as u64) as usize].0.clone();
                for depth in 1..=3u8 {
                    if let Err(m) = check(&w, &idx, &centre, depth) {
                        bad.push(format!("seed {seed} vault {step} centre {centre} d{depth}: {m}"));
                    }
                }
            }
            if bad.len() > 3 {
                return bad;
            }
        }
    }
    bad
}

#[test]
fn fr_grp_01_ac86_walk_goes_through_tags_property() {
    let bad = property(|w, idx, centre, depth| {
        let r = ask(idx, centre, depth, &[]).ok_or("no answer")?;
        let all = distances(w, centre, true);
        let want = within(&all, depth);
        if got(&r) != want {
            return Err(format!("depths {:?}, want {want:?}", got(&r)));
        }
        let totals: Vec<usize> = (1..=depth).map(|d| within(&all, d).len()).collect();
        if (r.total, r.unfiltered, r.depth_totals.clone()) != (want.len(), want.len(), totals.clone()) {
            return Err(format!("total {}, unfiltered {}, depth_totals {:?}; want {}, {totals:?}", r.total, r.unfiltered, r.depth_totals, want.len()));
        }
        Ok(())
    });
    assert!(bad.is_empty(), "{}", bad.join("\n"));
}

#[test]
fn fr_grp_02_ac49_hidden_tags_stop_the_walk_property() {
    let bad = property(|w, idx, centre, depth| {
        let r = ask(idx, centre, depth, &["tag"]).ok_or("no answer")?;
        let want = within(&distances(w, centre, false), depth);
        let all = within(&distances(w, centre, true), depth).len();
        if got(&r) != want || r.hidden != all - want.len() {
            return Err(format!("depths {:?}, hidden {}; want {want:?}, {}", got(&r), r.hidden, all - want.len()));
        }
        Ok(())
    });
    assert!(bad.is_empty(), "{}", bad.join("\n"));
}
