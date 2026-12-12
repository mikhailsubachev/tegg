//! Slice AND-5a, L1 (Mac host): docs/acceptance/android-graph.md AR-03 AC-17 "Two graph commands join the Android set;
//! the last note's two commands are Android-only" (D-3000, D-3008, D-3030, D-3034), through
//! docs/contracts/android-graph.md §2.1, §2.2: `commands::ANDROID`, `ANDROID_ONLY`, `DESKTOP`; the `#[cfg(mobile)]`
//! `generate_handler!` in `src/lib.rs`'s source text; `build.rs`; every file in `capabilities/`.
//!
//! Red-test reading (reported as an RT point): the contract (§17) puts this test into the existing
//! `tests/ac_android_commands.rs` beside the changed AR-03 AC-9; the red tests may not edit an existing AC test file
//! (D-3029 changes it in the build commit), so AR-03 AC-17's host part is this new file. The XC half is the existing
//! `android-check` step.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde_json::Value;
use tegg_app_lib::commands::{ANDROID, ANDROID_ONLY, DESKTOP};

fn manifest_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn perm(cmd: &str) -> String {
    format!("allow-{}", cmd.replace('_', "-"))
}

fn strip_comments(src: &str) -> String {
    src.lines().map(|l| l.split("//").next().unwrap_or("")).collect::<Vec<_>>().join("\n")
}

/// Every `generate_handler![…]` call of `src` with the nearest `#[cfg(…)]` before it and its names (last path segment).
fn handlers(src: &str) -> Vec<(Option<String>, Vec<String>)> {
    let src = strip_comments(src);
    let mut out = Vec::new();
    let mut from = 0;
    while let Some(i) = src[from..].find("generate_handler!") {
        let at = from + i;
        let open = at + src[at..].find('[').unwrap_or(0);
        let close = open + src[open..].find(']').unwrap_or(0);
        let names = src[open + 1..close]
            .split(',')
            .map(|t| t.trim())
            .filter(|t| !t.is_empty())
            .map(|t| t.rsplit("::").next().unwrap_or(t).trim().to_string())
            .collect();
        let before = &src[..at];
        let cfg = before.rfind("#[cfg(").map(|c| {
            let end = before[c..].find(")]").map(|e| c + e + 2).unwrap_or(before.len());
            before[c..end].to_string()
        });
        out.push((cfg, names));
        from = close.max(at + 1);
    }
    out
}

struct Cap {
    file: String,
    platforms: Option<Vec<String>>,
    permissions: BTreeSet<String>,
}

fn capabilities(dir: &Path) -> Vec<Cap> {
    let mut out = Vec::new();
    let mut files: Vec<PathBuf> = std::fs::read_dir(dir).map(|d| d.filter_map(|e| e.ok()).map(|e| e.path()).collect()).unwrap_or_default();
    files.sort();
    for f in files {
        if f.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let v: Value = serde_json::from_str(&std::fs::read_to_string(&f).unwrap_or_default()).unwrap_or(Value::Null);
        let platforms = v.get("platforms").and_then(|a| a.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect());
        let permissions = v
            .get("permissions")
            .and_then(|a| a.as_array())
            .map(|a| a.iter().filter_map(|p| p.as_str().map(String::from).or_else(|| p.get("identifier").and_then(|i| i.as_str()).map(String::from))).collect())
            .unwrap_or_default();
        out.push(Cap { file: f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), platforms, permissions });
    }
    out
}

// Slice GP (graph.md part five R255, AR-03 AC-18; D-2913): the preset commands are gone (AC-Test-Change, approved by the owner).
const JOIN: &[&str] = &["graph_neighbourhood"];
const STAY_OUT: &[&str] = &["graph_among"];
// Slice AND-6 (android-note-tabs.md AR-03 AC-19; AP-2451, D-3040): the last-note commands are gone from every set,
// handler, manifest and capability (AC-Test-Change: slice AND-6 replaces the bottom bar's Graph item, the properties
// strip and sheet (D-3041, D-3043, D-3061); approved-by: owner).
const LAST_NOTE: &[&str] = &["android_last_note_get", "android_last_note_set"];

#[test]
fn ar_03_ac17_graph_commands_on_android() {
    let android: BTreeSet<&str> = ANDROID.iter().copied().collect();
    let only: BTreeSet<&str> = ANDROID_ONLY.iter().copied().collect();
    let desktop: BTreeSet<&str> = DESKTOP.iter().copied().collect();

    // the lists (§2.1, §2.2)
    for c in JOIN {
        assert!(android.contains(c), "commands::ANDROID gains {c}");
        assert!(desktop.contains(c), "{c} stays in DESKTOP");
        assert!(!only.contains(c), "{c} is shared, not Android-only");
    }
    for c in STAY_OUT {
        assert!(!android.contains(c), "{c} stays out of commands::ANDROID (group O)");
        assert!(desktop.contains(c), "{c} stays in DESKTOP");
    }
    for c in LAST_NOTE {
        assert!(!only.contains(c), "commands::ANDROID_ONLY no longer lists {c} (AND-6, AP-2451)");
        assert!(!android.contains(c), "commands::ANDROID no longer lists {c}");
        assert!(!desktop.contains(c), "{c} is not a desktop command");
    }
    // §2.1: the two shared commands in DESKTOP's order, between job_plan and pins_get
    let pos = |list: &[&str], c: &str| list.iter().position(|x| *x == c);
    let (jp, gn, pg) = (pos(ANDROID, "job_plan"), pos(ANDROID, "graph_neighbourhood"), pos(ANDROID, "pins_get"));
    assert!(jp.is_some() && gn.is_some() && pg.is_some(), "job_plan, graph_neighbourhood and pins_get are in ANDROID");
    assert!(jp < gn && gn < pg, "ANDROID lists graph_neighbourhood after job_plan, before pins_get: {jp:?} {gn:?} {pg:?}");
    assert!(pos(ANDROID, "graph_presets_get").is_none(), "graph_presets_get is gone (GP, AR-03 AC-18)");
    let android_shared: Vec<&str> = ANDROID.iter().copied().filter(|c| !only.contains(c)).collect();
    let desktop_order: Vec<&str> = DESKTOP.iter().copied().filter(|c| android.contains(c)).collect();
    assert_eq!(android_shared, desktop_order, "ANDROID's shared commands keep DESKTOP's order");

    // the mobile handler (§2.1, §1 lib.rs)
    let lib = std::fs::read_to_string(manifest_dir().join("src/lib.rs")).unwrap_or_default();
    let hs = handlers(&lib);
    let mobile: Vec<&Vec<String>> = hs.iter().filter(|(cfg, _)| cfg.as_deref().is_some_and(|c| c.contains("mobile"))).map(|(_, n)| n).collect();
    assert_eq!(mobile.len(), 1, "one #[cfg(mobile)] generate_handler! in src/lib.rs");
    let m: BTreeSet<&str> = mobile[0].iter().map(String::as_str).collect();
    for c in JOIN {
        assert!(m.contains(c), "the Android handler registers {c}");
    }
    for c in LAST_NOTE {
        assert!(!m.contains(c), "the Android handler no longer registers {c} (AND-6)");
    }
    for c in STAY_OUT {
        assert!(!m.contains(c), "the Android handler can't reach {c}");
    }

    // build.rs lists all four (§1)
    let build = std::fs::read_to_string(manifest_dir().join("build.rs")).unwrap_or_default();
    for c in JOIN {
        assert!(build.contains(&format!("\"{c}\"")), "build.rs lists {c}");
    }
    for c in LAST_NOTE {
        assert!(!build.contains(&format!("\"{c}\"")), "build.rs no longer lists {c} (AND-6)");
    }

    // capabilities: android.json allows the four; graph_presets_apply and graph_among only by macOS-only capabilities
    let caps = capabilities(&manifest_dir().join("capabilities"));
    let and = caps.iter().find(|c| c.file == "android.json");
    assert!(and.is_some(), "capabilities/android.json exists");
    let and = and.map(|c| &c.permissions).cloned().unwrap_or_default();
    for c in JOIN {
        assert!(and.contains(&perm(c)), "capabilities/android.json allows {c}");
    }
    for c in LAST_NOTE {
        assert!(!and.contains(&perm(c)), "capabilities/android.json no longer allows {c} (AND-6)");
    }
    for c in STAY_OUT {
        let on_android: Vec<&str> = caps
            .iter()
            .filter(|k| k.permissions.contains(&perm(c)))
            .filter(|k| k.platforms.as_ref().map_or(true, |p| p.iter().any(|x| x.eq_ignore_ascii_case("android"))))
            .map(|k| k.file.as_str())
            .collect();
        assert!(on_android.is_empty(), "{c} is allowed by macOS-only capabilities only: {on_android:?}");
    }
}
