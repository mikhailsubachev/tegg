//! Slice VG, L0 / L1 (Mac host): docs/acceptance/graph-vault.md AR-03 AC-20 "`graph_vault` on the Mac and on Android",
//! through docs/contracts/v1-graph.md §24.2: `graph_vault` is in `commands::DESKTOP` and `commands::ANDROID` (not
//! Android-only), registered by both `generate_handler!` calls of `src/lib.rs` (the desktop's and the `#[cfg(mobile)]`
//! one), listed in `build.rs`, allowed by `capabilities/android.json` and by a desktop capability; its handler lives in
//! `src/shellg1.rs`. The query lives in `tegg-index` (`crates/tegg-index/src/graph.rs` names `graph_vault`), which keeps
//! AR-03's static rule (no Tauri or AppKit dependency in its manifest). The XC half is the `android-check` step; the LA
//! half is app/e2e-android (with the owner's OK); the client half is app/test/graph_vault.ac.test.ts.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde_json::Value;
use tegg_app_lib::commands::{ANDROID, ANDROID_ONLY, DESKTOP};

const CMD: &str = "graph_vault";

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
fn handlers(src: &str) -> Vec<(Option<String>, BTreeSet<String>)> {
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
/// (file name, platforms, permissions) of every capability file.
fn capabilities(dir: &Path) -> Vec<(String, Option<Vec<String>>, BTreeSet<String>)> {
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
        out.push((f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), platforms, permissions));
    }
    out
}

#[test]
fn ar_03_ac20_graph_vault_on_mac_and_android() {
    // the lists (§24.2)
    assert!(DESKTOP.contains(&CMD), "commands::DESKTOP lists {CMD}");
    assert!(ANDROID.contains(&CMD), "commands::ANDROID lists {CMD} (not in ANDROID_EXCLUDED)");
    assert!(!ANDROID_ONLY.contains(&CMD), "{CMD} is shared, not Android-only");
    let only: BTreeSet<&str> = ANDROID_ONLY.iter().copied().collect();
    let android: BTreeSet<&str> = ANDROID.iter().copied().collect();
    let android_shared: Vec<&str> = ANDROID.iter().copied().filter(|c| !only.contains(c)).collect();
    let desktop_order: Vec<&str> = DESKTOP.iter().copied().filter(|c| android.contains(c)).collect();
    assert_eq!(android_shared, desktop_order, "ANDROID's shared commands keep DESKTOP's order with {CMD} among them");

    // the handlers: the desktop's and the mobile one
    let lib = std::fs::read_to_string(manifest_dir().join("src/lib.rs")).unwrap_or_default();
    assert!(!lib.is_empty(), "src/lib.rs is readable");
    let hs = handlers(&lib);
    let mobile: Vec<&BTreeSet<String>> = hs.iter().filter(|(cfg, _)| cfg.as_deref().is_some_and(|c| c.contains("mobile") && !c.contains("not("))).map(|(_, n)| n).collect();
    let desktop: Vec<&BTreeSet<String>> = hs.iter().filter(|(cfg, _)| !cfg.as_deref().is_some_and(|c| c.contains("mobile") && !c.contains("not("))).map(|(_, n)| n).collect();
    assert_eq!(mobile.len(), 1, "one #[cfg(mobile)] generate_handler! in src/lib.rs");
    assert!(mobile[0].contains(CMD), "the Android handler registers {CMD}");
    assert!(desktop.iter().any(|n| n.contains(CMD)), "the desktop handler registers {CMD}");
    let shell = std::fs::read_to_string(manifest_dir().join("src/shellg1.rs")).unwrap_or_default();
    assert!(strip_comments(&shell).contains("fn graph_vault"), "src/shellg1.rs holds the command `graph_vault` (§24.2)");

    // build.rs and the capabilities
    let build = std::fs::read_to_string(manifest_dir().join("build.rs")).unwrap_or_default();
    assert!(build.contains(&format!("\"{CMD}\"")), "build.rs lists {CMD}");
    let caps = capabilities(&manifest_dir().join("capabilities"));
    let android_cap = caps.iter().find(|c| c.0 == "android.json").map(|c| c.2.clone()).unwrap_or_default();
    assert!(android_cap.contains(&perm(CMD)), "capabilities/android.json allows {CMD}");
    let on_mac: Vec<&str> = caps
        .iter()
        .filter(|c| c.2.contains(&perm(CMD)))
        .filter(|c| c.1.as_ref().map_or(true, |p| p.iter().any(|x| x.eq_ignore_ascii_case("macOS"))))
        .map(|c| c.0.as_str())
        .collect();
    assert!(!on_mac.is_empty(), "a desktop capability allows {CMD}");

    // the query in tegg-index, which keeps AR-03's static rule
    let index_dir = manifest_dir().join("../../crates/tegg-index");
    let graph_rs = std::fs::read_to_string(index_dir.join("src/graph.rs")).unwrap_or_default();
    assert!(strip_comments(&graph_rs).contains("fn graph_vault") && strip_comments(&graph_rs).contains("struct VaultRequest"), "crates/tegg-index/src/graph.rs holds `VaultRequest` and `graph_vault` (§24.1)");
    let toml = std::fs::read_to_string(index_dir.join("Cargo.toml")).unwrap_or_default();
    assert!(!toml.is_empty(), "crates/tegg-index/Cargo.toml is readable");
    for bad in ["tauri", "objc", "cocoa", "appkit"] {
        assert!(!toml.to_lowercase().contains(bad), "tegg-index depends on no desktop-only crate ({bad})");
    }
}
