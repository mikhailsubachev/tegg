//! Setup for the slice SM-3 tests (docs/contracts/standard-markdown-writing.md §5): the fixture
//! tests/fixtures/vaults/standard-convert/ with the hand-written result standard-convert-expected/, random vaults, and
//! what the core reads of a vault (AC-32). No AC assertions here: a panic in this file is a setup failure (tools/qa
//! CONTRACT §5.2).
#![allow(dead_code)]

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

use crate::common::{copy_dir, repo_root, write_raw, Sandbox};
use tegg_core::{Core, GraphRequest, LinkKind, SearchQuery};
use tegg_format::{extract, nfc};

pub const CESTA: &str = "Pages/Cesta do Prahy.md";
pub const ZAHRADA: &str = "Pages/Zahrada.md";
pub const CAJOVNA: &str = "Pages/Čajovna.md";
pub const SABLONA: &str = "_templates/Page/Page.md";
pub const ROZBITA: &str = "Pages/Rozbitá hlavička.md";
pub const SPOJENA: &str = "Pages/Spojená hlavička.md";
pub const NADPIS: &str = "Pages/Nadpis z hlavičky.md";
/// The files the conversion writes (the fixture's README.md).
pub const NOTES: usize = 10;
pub const TEMPLATES: usize = 1;

fn vaults() -> PathBuf {
    repo_root().join("tests/fixtures/vaults")
}
pub fn media(root: &Path) {
    for (from, to) in [("záhon.png", "_attachments/záhon.png"), ("Rozpočet.pdf", "_attachments/smlouva.pdf")] {
        write_raw(root, to, &std::fs::read(vaults().join("trash-media/_attachments").join(from)).expect("setup: media"));
    }
}
/// `new-empty/.tegg/`, `name` and the two media files in `<sandbox>/<dir>`.
pub fn vault_in(sb: &Sandbox, name: &str, dir: &str) -> PathBuf {
    let root = sb.base.join(dir);
    copy_dir(&vaults().join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    copy_dir(&vaults().join(name), &root, &["README.md"]);
    media(&root);
    root
}
pub fn convert_vault(sb: &Sandbox) -> PathBuf {
    vault_in(sb, "standard-convert", "Převod")
}
/// Every vault file's bytes, NFC paths, without the folders.
pub fn bytes_of(root: &Path) -> BTreeMap<String, String> {
    crate::common::snapshot(root).into_iter().filter(|(k, _)| !k.ends_with('/')).map(|(k, e)| (k, String::from_utf8_lossy(&e.bytes).into_owned())).collect()
}
/// The bytes of every file the conversion writes, after it.
pub fn expected() -> BTreeMap<String, String> {
    let dir = vaults().join("standard-convert-expected");
    let all = bytes_of(&dir);
    if all.len() != NOTES + TEMPLATES {
        panic!("setup: {} expected files, not {}", all.len(), NOTES + TEMPLATES);
    }
    all
}
/// Where two vaults' bytes differ, as readable text.
pub fn differ(got: &BTreeMap<String, String>, want: &BTreeMap<String, String>) -> Vec<String> {
    let keys: BTreeSet<&String> = got.keys().chain(want.keys()).collect();
    keys.into_iter().filter(|k| got.get(*k) != want.get(*k)).map(|k| format!("{k}\n  got:  {:?}\n  want: {:?}", got.get(k), want.get(k))).collect()
}

// ------------------------------------------------------------------------------------------------ SM4, line by line

/// Why `text`'s header isn't in the layout of SM4, or None. Only for headers of one-line values and simple lists.
pub fn header_fault(text: &str) -> Option<String> {
    let Some(rest) = text.strip_prefix("---\n") else { return Some("no header".into()) };
    let Some(end) = rest.find("\n---\n").or_else(|| rest.strip_suffix("\n---").map(str::len)) else { return Some("the header doesn't end".into()) };
    let lines: Vec<&str> = rest[..end].split('\n').collect();
    if lines.last() != Some(&"") {
        return Some("no empty line before the closing ---".into());
    }
    let mut list = false;
    for (i, l) in lines.iter().enumerate() {
        let next = lines.get(i + 1).copied();
        if l.is_empty() {
            if next == Some("") || (next.is_some() && !list) {
                return Some(format!("an empty line at line {} that follows no list", i + 2));
            }
            list = false;
        } else if l.starts_with("- ") {
            if l.ends_with(' ') {
                return Some(format!("spaces after the list item {l:?}"));
            }
            if next.is_some_and(|n| !n.starts_with("- ") && !n.is_empty()) {
                return Some(format!("no empty line after the list that ends with {l:?}"));
            }
            list = true;
        } else if l.starts_with('#') {
            continue;
        } else if l.ends_with(':') {
            if !next.is_some_and(|n| n.starts_with("- ")) {
                return Some(format!("{l:?} holds neither a value nor a list"));
            }
        } else if l.starts_with(' ') || !l.contains(": ") {
            return Some(format!("{l:?} is no `key: value` line"));
        } else if !l.ends_with("  ") || l.ends_with("   ") {
            return Some(format!("{l:?} doesn't end with two spaces"));
        }
    }
    None
}

// ------------------------------------------------------------------------------------------------ what the core reads (AC-32)

/// Properties, links, tags, tasks, search results and graph of a vault under labels, without what the new forms are meant to
/// change: file versions, positions, and targets and link texts as written.
pub fn facts(core: &Core, root: &Path, words: &[&str]) -> Result<BTreeMap<String, String>, String> {
    let mut f = BTreeMap::new();
    let objects = core.objects();
    for o in &objects {
        let p = nfc(&o.path);
        f.insert(format!("object {p}"), format!("{:?} {} {} {:?} {:?} {}", o.id, o.r#type, o.title, o.aliases, o.tags, o.attributes));
        let x = extract(&std::fs::read(root.join(&o.path)).map_err(|e| format!("{p}: {e}"))?, "x");
        let links: Vec<String> = x
            .links
            .iter()
            .filter(|l| !l.target.is_empty()) // `[[#Plán]]` has no target of its own, its new form leads to the note itself
            .map(|l| {
                let t = core.resolve_links(&o.path, &[l.target.clone()]).remove(0);
                let lost = if t.path.is_none() && t.kind != LinkKind::DateMissing { l.target.clone() } else { String::new() };
                (t.path.map(|p| nfc(&p)), format!("{:?} {:?} {lost} {:?} {} {:?}", t.kind, t.title, l.subpath, l.embed, l.attribute))
            })
            .filter(|(to, _)| to.as_deref() != Some(p.as_str()))
            .map(|(to, l)| format!("{to:?} {l}"))
            .collect();
        f.insert(format!("links {p}"), links.join("\n"));
        let mut back: Vec<String> = core.backlinks(&o.path).iter().map(|b| nfc(b)).filter(|b| *b != p).collect();
        back.sort();
        f.insert(format!("backlinks {p}"), back.join(", "));
        let g = core.graph_neighbourhood("main", &GraphRequest { centre: p.clone(), depth: 2, cap: 150, ..Default::default() }).map_err(|e| format!("graph {p}: {e:?}"))?;
        let mut drawn: Vec<String> = g.edges.iter().map(|e| format!("{e:?}")).chain(g.nodes.iter().map(|n| format!("{n:?}"))).collect();
        drawn.sort();
        f.insert(format!("graph {p}"), drawn.join("\n"));
    }
    for q in words {
        let page = core.search(&SearchQuery::text(q, "Europe/Prague".parse().expect("setup: zone"))).map_err(|e| format!("search {q}: {e:?}"))?;
        let mut rows: Vec<String> = page.results.iter().map(|r| nfc(&r.path)).collect();
        rows.sort();
        f.insert(format!("search {q}"), rows.join(", "));
    }
    f.insert("tasks".into(), core.tasks().iter().map(|t| format!("{} {} {:?} {:?} {:?} {:?}", t.path, t.title, t.state, t.priority, t.due, t.tags)).collect::<Vec<_>>().join("\n"));
    f.insert("tags".into(), core.tag_rows().iter().map(|t| format!("{t:?}")).collect::<Vec<_>>().join("\n"));
    f.insert("broken links".into(), core.broken_links().occurrences.to_string());
    Ok(f)
}
pub fn facts_differ(old: &BTreeMap<String, String>, new: &BTreeMap<String, String>) -> Vec<String> {
    let keys: BTreeSet<&String> = old.keys().chain(new.keys()).collect();
    keys.into_iter().filter(|k| old.get(*k) != new.get(*k)).map(|k| format!("{k}\n  before: {:?}\n  after:  {:?}", old.get(k), new.get(k))).collect()
}
pub fn settle(core: &Core, paths: &[&str]) {
    core.notify_changed(&paths.iter().map(|p| p.to_string()).collect::<Vec<_>>());
    if !core.wait_idle(Duration::from_secs(60)) {
        panic!("setup: not idle");
    }
}

// ------------------------------------------------------------------------------------------------ random vaults

pub struct Rng(pub u32);
impl Rng {
    pub fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 17;
        self.0 ^= self.0 << 5;
        self.0 as usize % n
    }
    pub fn pick<'a>(&mut self, v: &[&'a str]) -> &'a str {
        v[self.below(v.len())]
    }
}
const STEMS: [&str; 10] = ["Plán", "Plán (2)", "100 % hotovo", "Čaj a káva", "Řeka", "Řeka_dole", "Účty & daně", "Šálek 🍵", "Výlet", "Ježek!"];
const FOLDERS: [(&str, &str); 3] = [("Pages", "page"), ("Tasks", "task"), ("Quick Notes", "quick-note")];
const HEADS: [&str; 7] = ["tags:\n  - výlet\n  - čaj\n", "tags: [řeka, voda]\n", "poznámka: |-\n  Jeden\n  dva\n", "citát: \"a \\\"b\\\" c: d\"\n", "cesta: \"C:\\\\nová\"\n", "# poznámka\n", "odkaz: \"[[Řeka]]\"\n"];
const PIECES: [&str; 24] = [
    "Věta o [[@]] a [[@|jiný text]].", "Odkaz [[@#Nadpis]] a [[@#^b1]].", "## Nadpis", "Odstavec. ^b1", "![[záhon.png]]", "![[záhon.png|200]]", "![[smlouva.pdf]]",
    "Uvnitř ![[záhon.png|40]] věty a [[smlouva.pdf]].", "> [!note] Nadpis\n> Text [[@]].", "> [!warning]\n> - bod\n> - druhý [[@]]", "> [!tip]- Skládací\n> Text.", "> [!cosi] Jiné\n> [[@]]",
    "> [!info] **tučný**\n> [[@]]", "> [!mindmap]\n> - Kořen\n>   - [[@]]", "> [!mindmap|right]\n> - A\n> - B #větev", "> [!mindmap] Název\n> - A", "- bod [[@]]\n- [ ] úkol\n- [x] hotovo", "![[@]]",
    "==zvýrazněno== a `[[@]]` #štítek", "```\n[[@]]\n> [!note]\n```", "| a | b |\n| --- | --- |\n| [[@\\|text]] | [[@]] |", "Nikam [[Nenapsáno]].", "Den [[2026-12-05]] a [text](https://example.com/a_b).", "**Mindmap**\n\n- už nová\n  - [[@]]",
];
/// `n` random notes with old forms; returns their paths.
pub fn random_vault(root: &Path, r: &mut Rng, n: usize) -> Vec<String> {
    copy_dir(&vaults().join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    media(root);
    write_raw(root, "Images/záhon.md", b"---\ntype: image\ntitle: z\xC3\xA1hon\nfile: \"[[z\xC3\xA1hon.png]]\"\n---\n");
    let mut paths = Vec::new();
    for i in 0..n {
        let (folder, ty) = FOLDERS[i % FOLDERS.len()];
        let stem = STEMS[(i / FOLDERS.len()) % STEMS.len()].to_string() + &if i >= 30 { format!(" {i}") } else { String::new() };
        let mut t = format!("---\nid: 01JBSM3{i:019}\ntype: {ty}\ntitle: \"{stem}\"\n");
        for _ in 0..r.below(3) {
            let h = HEADS[r.below(HEADS.len())];
            if !t.contains(&h[..h.find(':').unwrap_or(h.len())]) {
                t.push_str(h);
            }
        }
        t.push_str("created: 2026-12-01T09:00:00+01:00\nmodified: 2026-12-02T09:00:00+01:00\n---\n");
        for _ in 0..1 + r.below(9) {
            let piece = r.pick(&PIECES);
            let parts: Vec<&str> = piece.split('@').collect();
            let mut s = parts[0].to_string();
            for p in &parts[1..] {
                s.push_str(r.pick(&STEMS));
                s.push_str(p);
            }
            t.push_str(&s);
            t.push_str("\n\n");
        }
        let path = format!("{folder}/{stem}.md");
        write_raw(root, &path, t.as_bytes());
        paths.push(path);
    }
    paths
}
