//! Slice GR-1 L4 / L2 tests of `.tegg/graph.yml` after the kinds are gone (docs/acceptance/graph.md part four, FR-GRP-02
//! AC-39, AC-40, FR-FMT-07 AC-43; docs/contracts/v1-graph.md §19.6; D-2831, D-2880): `save` writes no `hidden-kinds`
//! line, `update` replaces only the `hidden-types` value and keeps every `hidden-kinds` line byte for byte (comment and
//! style included) and adds none, `rename` / `delete` as G3; a `hidden-kinds` value is not checked on read (CP-1), so an
//! entry without one, or with unknown values, is listed. Bytes against tests/fixtures/graph-presets/expected-gr/ (and
//! the G3 files `expected/` still valid after GR). The property test (L2) runs random files (flow and block lists,
//! trailing comments, CRLF, NFD names, unknown kind values, missing keys) and a random operation. Interface:
//! `Core::graph_presets`, `Core::graph_presets_apply`, `PresetOp` (no kinds). Seeded; no network, no clock. Written from
//! the ACs, the fixtures and the contract only (D-61); every check is an assertion in this file.

mod common;
mod graph_presets_setup;
mod graph_setup;

use std::collections::BTreeSet;
use std::time::Duration;

use common::*;
use graph_presets_setup::*;
use graph_setup::open;
use tegg_core::{Core, GraphPresets, PresetOp};
use tegg_format::nfc;


fn save(name: &str, t: &[&str]) -> PresetOp {
    PresetOp::Save { name: name.into(), hidden_types: strs(t) }
}
fn update(name: &str, t: &[&str]) -> PresetOp {
    PresetOp::Update { name: nfc(name), hidden_types: strs(t) }
}
fn names(p: &GraphPresets) -> Vec<String> {
    p.presets.iter().map(|x| x.name.clone()).collect()
}
/// Applies `op` to a fresh vault holding `start` (None: no file) and returns the bytes after, and how many times the
/// file's inode changed (one atomic write = one new inode).
fn after(start: Option<&[u8]>, op: PresetOp, what: &str) -> (Option<String>, usize) {
    let sb = sandbox();
    let root = vault_with(&sb, start);
    let core: Core = open(&root, &sb.dirs);
    let before = ino(&root, YML);
    let r = core.graph_presets();
    let res = core.graph_presets_apply(r.version.clone(), op);
    assert!(res.is_ok(), "{what}: the operation answered {res:?}");
    let writes = usize::from(ino(&root, YML) != before);
    (disk_s(&root, YML), writes)
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-39

#[test]
fn fr_grp_02_ac39_new_presets_hold_types_only() {
    let (created, w) = after(None, save("Bez štítků", &["tag"]), "save Bez štítků with no graph.yml");
    assert_eq!(created, Some(fxs("expected-gr/created.yml")), "(1) expected-gr/created.yml: no hidden-kinds line");
    assert_eq!(w, 1, "(1) one write");
    let (saved, w) = after(Some(&fx("unknown-keys.yml")), save("Jen vztahy", &[]), "save Jen vztahy on unknown-keys");
    assert_eq!(saved, Some(fxs("expected-gr/unknown-keys-after-save.yml")), "(2) two lines after line 17, before # konec");
    assert_eq!(w, 1, "(2) one write");
    let (crlf_saved, _) = after(Some(crlf(&fxs("unknown-keys.yml")).as_bytes()), save("Jen vztahy", &[]), "save on the CRLF copy");
    assert_eq!(crlf_saved, Some(crlf(&fxs("expected-gr/unknown-keys-after-save.yml"))), "(2) CRLF stays CRLF");
}

// ------------------------------------------------------------------------------------------------ FR-GRP-02 AC-40

#[test]
fn fr_grp_02_ac40_update_keeps_the_kinds_line() {
    let (a, w) = after(Some(&fx("valid.yml")), update("Jen vztahy", &["tag"]), "update Jen vztahy");
    assert_eq!(a, Some(fxs("expected-gr/valid-after-update-jen-vztahy.yml")), "(1) only line 8 changes; line 9 hidden-kinds kept");
    assert_eq!(w, 1, "(1) one write");
    let (b, _) = after(Some(&fx("unknown-keys.yml")), update("Lidé: schůzky", &["page", "task", "quick-note", "tag"]), "update Lidé: schůzky");
    assert_eq!(b, Some(fxs("expected-gr/unknown-keys-after-update.yml")), "(2) lines 9…12 one flow line; line 13 with its comment kept");
    let sb = sandbox();
    let root = vault_fx(&sb, "entries.yml");
    let core = open(&root, &sb.dirs);
    let listed = names(&core.graph_presets());
    assert!(listed.contains(&nfc("Bez druhů")) && listed.contains(&nfc("Neznámé spoje")), "entries: Bez druhů (no kinds key) and Neznámé spoje (unknown kind) are listed (CP-1): {listed:?}");
    drop(core);
    let (c, _) = after(Some(&fx("entries.yml")), update("Bez druhů", &["page", "task"]), "update Bez druhů");
    assert_eq!(c, Some(fxs("expected-gr/entries-after-update-bez-druhu.yml")), "(3) line 25 changes, no hidden-kinds line added");
    let (d, _) = after(Some(&fx("valid.yml")), update("Bez štítků", &["kniha"]), "update Bez štítků");
    assert_eq!(d, Some(fxs("expected/valid-after-update.yml")), "(4) expected/valid-after-update.yml still holds");
    let (e, _) = after(Some(&fx("unknown-keys.yml")), PresetOp::Rename { from: "Bez štítků".into(), to: "Bez tagů".into() }, "rename");
    assert_eq!(e, Some(fxs("expected/unknown-keys-after-rename.yml")), "(4) rename as G3");
    let (f, _) = after(Some(&fx("unknown-keys.yml")), PresetOp::Delete { name: nfc("Lidé: schůzky") }, "delete");
    assert_eq!(f, Some(fxs("expected/unknown-keys-after-delete.yml")), "(4) delete as G3: the item's kinds line goes with it");
    // An update whose hidden types equal the item's writes nothing (D-1114, types only).
    let sb = sandbox();
    let root = vault_fx(&sb, "valid.yml");
    let core = open(&root, &sb.dirs);
    let st = stamp(&root, YML);
    let r = core.graph_presets();
    let res = core.graph_presets_apply(r.version.clone(), update("Jen vztahy", &[]));
    assert!(res.is_ok(), "update Jen vztahy to its own types answered {res:?}");
    assert_eq!(stamp(&root, YML), st, "the same hidden types: nothing written (bytes, mtime, inode)");
}

// ------------------------------------------------------------------------------------------------ FR-FMT-07 AC-43 (L2)

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
    fn below(&mut self, n: usize) -> usize {
        (self.next() % n as u64) as usize
    }
    fn chance(&mut self, pct: u64) -> bool {
        self.next() % 100 < pct
    }
    fn subset(&mut self, pool: &[&str]) -> Vec<String> {
        pool.iter().filter(|_| self.chance(35)).map(|s| s.to_string()).collect()
    }
}
const NAMES: &[&str] = &["Lidé", "Schůzky", "Bez štítků", "Čtení", "Řešení", "Úkoly na týden", "Žluťoučký kůň", "Výdaje 2026"];
const TYPES: &[&str] = &["page", "task", "quick-note", "daily-note", "image", "tag"];
const KIND_VALUES: &[&str] = &["link", "relation", "embed", "tag", "backlink", "Odkaz"];

struct GenItem {
    name: String,
    types: Vec<String>,
    lines: Vec<String>,
    /// The item's `hidden-kinds` line and the block lines under it (None: no key).
    kinds: Option<Vec<String>>,
}
fn gen_item(rng: &mut Rng, name: &str) -> GenItem {
    let types = rng.subset(TYPES);
    let written = if rng.chance(25) { nfd(name) } else { name.to_string() };
    let mut lines = vec![format!("  - name: {written}")];
    if !types.is_empty() && rng.chance(40) {
        lines.push("    hidden-types:".into());
        lines.extend(types.iter().map(|t| format!("      - {t}")));
    } else {
        lines.push(format!("    hidden-types: [{}]", types.join(", ")));
    }
    let kinds = if rng.chance(80) {
        let k = rng.subset(KIND_VALUES);
        let comment = if rng.chance(30) { "   # bez vložení" } else { "" };
        let block: Vec<String> = if !k.is_empty() && rng.chance(40) {
            let mut b = vec![format!("    hidden-kinds:{comment}")];
            b.extend(k.iter().map(|x| format!("      - {x}")));
            b
        } else {
            vec![format!("    hidden-kinds: [{}]{comment}", k.join(", "))]
        };
        lines.extend(block.iter().cloned());
        Some(block)
    } else {
        None
    };
    if rng.chance(20) {
        lines.push("    barva: modrá".into());
    }
    GenItem { name: nfc(name), types, lines, kinds }
}

#[test]
fn fr_fmt_07_ac43_kinds_lines_survive_every_write() {
    let sb = sandbox();
    let root = sb.base.join("Druhy");
    std::fs::create_dir_all(&root).expect("setup: vault");
    graph_setup::copy_dir(&repo_root().join("tests/fixtures/vaults/new-empty/.tegg"), &root.join(".tegg"), &[]);
    std::fs::write(root.join(YML), fx("valid.yml")).expect("setup: graph.yml");
    let core = open(&root, &sb.dirs);
    let mut rng = Rng(0x0067_2831_2026_1209);
    let mut bad: Vec<String> = Vec::new();
    for case in 0..200 {
        let n = 1 + rng.below(4);
        let mut pool: Vec<&str> = NAMES.to_vec();
        let mut items = Vec::new();
        for _ in 0..n {
            let name = pool.remove(rng.below(pool.len()));
            items.push(gen_item(&mut rng, name));
        }
        let crlf = rng.chance(30);
        let mut lines = vec!["# Tegg graph filter presets (FR-GRP-02, D-906, D-907). Edit them in the graph's Preset menu.".to_string(), "version: 1".into(), "presets:".into()];
        for it in &items {
            lines.extend(it.lines.iter().cloned());
        }
        if rng.chance(40) {
            lines.push("# konec".into());
        }
        let nl = if crlf { "\r\n" } else { "\n" };
        let text = lines.join(nl) + nl;
        std::fs::write(root.join(YML), text.as_bytes()).expect("setup: write case");
        core.notify_changed(&[YML.to_string()]);
        let _ = core.wait_idle(Duration::from_secs(10));
        let read = core.graph_presets();
        let want0: Vec<(String, BTreeSet<String>)> = items.iter().map(|i| (i.name.clone(), i.types.iter().cloned().collect())).collect();
        let got0: Vec<(String, BTreeSet<String>)> = read.presets.iter().map(|p| (p.name.clone(), p.hidden_types.iter().cloned().collect())).collect();
        if got0 != want0 {
            bad.push(format!("case {case}: read {got0:?}, want {want0:?} (an entry without or with unknown kinds is listed, CP-1)\n{text}"));
            break;
        }
        let i = rng.below(items.len());
        let mut want = want0.clone();
        let mut gone = None;
        let op = match rng.below(4) {
            0 => {
                let t = rng.subset(TYPES);
                want[i].1 = t.iter().cloned().collect();
                PresetOp::Update { name: items[i].name.clone(), hidden_types: t }
            }
            1 => {
                let to = format!("{} {}", items[i].name, 2 + rng.below(90));
                want[i].0 = nfc(&to);
                PresetOp::Rename { from: items[i].name.clone(), to }
            }
            2 => {
                want.remove(i);
                gone = Some(i);
                PresetOp::Delete { name: items[i].name.clone() }
            }
            _ => {
                let t = rng.subset(TYPES);
                let name = format!("Nová {case}");
                want.push((nfc(&name), t.iter().cloned().collect()));
                PresetOp::Save { name, hidden_types: t }
            }
        };
        let r = core.graph_presets_apply(read.version.clone(), op.clone());
        let Ok(r) = r else {
            bad.push(format!("case {case}: {op:?} answered {r:?}\n{text}"));
            break;
        };
        let got: Vec<(String, BTreeSet<String>)> = r.presets.iter().map(|p| (p.name.clone(), p.hidden_types.iter().cloned().collect())).collect();
        if got != want {
            bad.push(format!("case {case}: after {op:?}: {got:?}, want {want:?}"));
        }
        let out = String::from_utf8(std::fs::read(root.join(YML)).unwrap_or_default()).unwrap_or_default();
        for (j, it) in items.iter().enumerate() {
            let Some(k) = &it.kinds else { continue };
            if Some(j) == gone {
                continue;
            }
            let block = k.join(nl) + nl;
            if !out.contains(&block) {
                bad.push(format!("case {case}: item {j}'s hidden-kinds lines changed after {op:?}\n--- before\n{text}\n--- after\n{out}"));
            }
        }
        let count = |s: &str| s.split(nl).filter(|l| l.trim_start().starts_with("hidden-kinds:")).count();
        let keep = items.iter().enumerate().filter(|(j, it)| it.kinds.is_some() && Some(*j) != gone).count();
        if count(&out) != keep {
            bad.push(format!("case {case}: {} hidden-kinds lines after {op:?}, want {keep} (no new line)\n{out}", count(&out)));
        }
        if bad.len() >= 3 {
            break;
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "every hidden-kinds line outside a deleted item survives every write (D-2831)");
}
