//! Slice AND-4, L4 on the desktop: docs/acceptance/android-sync.md FR-SYN-04 AC-19 "A settings copy is never read as
//! settings" (AP-2215 → D-2715; T1), the Mac's part: "The Mac's core, opening the same vault, also ignores
//! `.tegg/conflicts/`", through docs/contracts/android-sync.md §7.4: types load from `.tegg/types/*.yml`, queries from
//! `.tegg/queries/*.yml`, pins from `.tegg/pinned.yml`; none reads `.tegg/conflicts/`.
//!
//! A vault as the phone leaves it after AC-19's rebuilt state: Drive's versions of `kniha.yml` and `pinned.yml` sit in
//! `.tegg/conflicts/2026-10-14 12-00/`, plus a type and a query that exist only there. Written from the ACs and the
//! contract only (D-61). Expected to pass before the build if today's loaders already read only their own folders (a
//! finding for the owner: red-first exemption, RT).

use std::path::Path;
use std::time::Duration;

use tegg_core::{Core, CoreOptions};
use tegg_vault::AppDirs;

const STAMP: &str = "2026-10-14 12-00";

fn write(root: &Path, rel: &str, text: &str) {
    let p = root.join(rel);
    if let Some(dir) = p.parent() {
        assert!(std::fs::create_dir_all(dir).is_ok(), "setup: mkdir {}", dir.display());
    }
    assert!(std::fs::write(&p, text).is_ok(), "setup: write {rel}");
}

#[test]
fn fr_syn_04_ac19_mac_core_ignores_tegg_conflicts() {
    let tmp = match tempfile::tempdir() {
        Ok(t) => t,
        Err(e) => panic!("setup: tempdir: {e}"),
    };
    let root = tmp.path().join("Trezor");
    let dirs = AppDirs { root: tmp.path().join("support") };
    write(&root, ".tegg/vault.yml", "version: 1\ndefault-type: Quick Note\n");
    write(&root, ".tegg/types/kniha.yml", "version: 1\nname: Kniha\nplural: Knihy\nfolder: Knihy\nicon: book\n");
    write(&root, ".tegg/queries/Čtení.yml", "version: 1\ntitle: Čtení\ntypes: [kniha]\nmatch: all\nview: list\n");
    write(&root, ".tegg/pinned.yml", "# Tegg sidebar pins (FR-HOM-02). Pin, unpin and reorder them in the sidebar.\nversion: 1\npins:\n  - id: 01JBAN4000000000000000S001\n    path: Pages/Výlet.md\n");
    write(&root, "Pages/Výlet.md", "---\nid: 01JBAN4000000000000000S001\ntitle: Výlet\n---\nPlán cesty.\n");
    write(&root, "Pages/Rozpočet výletu.md", "---\nid: 01JBAN4000000000000000S002\ntitle: Rozpočet výletu\n---\nVlak 400 Kč.\n");
    write(&root, "Knihy/Babička.md", "---\nid: 01JBAN4000000000000000S010\ntype: kniha\ntitle: Babička\n---\nBožena Němcová.\n");
    // Drive's versions and settings that exist only in the stamp folder.
    write(&root, &format!(".tegg/conflicts/{STAMP}/types/kniha.yml"), "version: 1\nname: Kniha\nplural: Knihy z Macu\nfolder: Knihy\nicon: book\n");
    write(&root, &format!(".tegg/conflicts/{STAMP}/types/film.yml"), "version: 1\nname: Film\nplural: Filmy\nfolder: Filmy\nicon: film\n");
    write(&root, &format!(".tegg/conflicts/{STAMP}/queries/Z Macu.yml"), "version: 1\ntitle: Z Macu\ntypes: [kniha]\nmatch: all\nview: list\n");
    write(
        &root,
        &format!(".tegg/conflicts/{STAMP}/pinned.yml"),
        "# Tegg sidebar pins (FR-HOM-02). Pin, unpin and reorder them in the sidebar.\nversion: 1\npins:\n  - id: 01JBAN4000000000000000S001\n    path: Pages/Výlet.md\n  - id: 01JBAN4000000000000000S002\n    path: Pages/Rozpočet výletu.md\n",
    );

    let core = match Core::open(&root, &dirs, CoreOptions { watch: false, sync: None }) {
        Ok(c) => c,
        Err(e) => {
            assert!(false, "Core::open: {e:?}");
            unreachable!()
        }
    };
    assert!(core.wait_idle(Duration::from_secs(60)), "index built");
    let types: Vec<(String, String)> = core.types().into_iter().filter(|t| !t.system).map(|t| (t.key, t.plural)).collect();
    assert_eq!(types, vec![("kniha".to_string(), "Knihy".to_string())], "one Kniha from .tegg/types/kniha.yml; no Film, no `kniha (conflict …)`");
    let counts = core.type_counts();
    assert_eq!(counts.get("kniha"), Some(&1), "the type count of Kniha: {counts:?}");
    assert!(!counts.keys().any(|k| k.contains("film") || k.contains("conflict")), "no type from .tegg/conflicts/: {counts:?}");
    let queries: Vec<String> = core.queries().into_iter().map(|q| q.title).collect();
    assert_eq!(queries, vec!["Čtení".to_string()], "the Queries list comes from .tegg/queries/ only");
    let pins: Vec<Option<String>> = core.pins().rows.into_iter().map(|r| r.path).collect();
    assert_eq!(pins, vec![Some("Pages/Výlet.md".to_string())], "the pins come from .tegg/pinned.yml only");
}
