//! Slice AND-4, L1 (Mac host): docs/acceptance/android-sync.md FR-SYN-21 AC-1 "Built-in sync only for vaults in
//! Tegg's own storage" (AP-2208), the part "The Mac is unchanged: none of RA26's IPC commands is registered on the
//! desktop", through docs/contracts/android-sync.md §10.1: `ANDROID_ONLY` and `ANDROID` gain RA26's twelve commands in
//! §10.1's order after AND-3's ten; `DESKTOP` names none; no capability that applies to macOS allows one; the Android
//! main capability allows each. The settings-page and `sync_pair` parts of the AC are L5p and LA.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::PathBuf;

use serde_json::Value;
use tegg_app_lib::commands::{ANDROID, ANDROID_ONLY, DESKTOP};

/// RA26, contract §10.1, in order; then §23.1's `sync_held` (AC-Test-Change D-2797, approved by the owner).
const SYNC: &[&str] = &[
    "sync_state", "sync_now", "sync_signal", "sync_sign_in", "sync_folders", "sync_preview", "sync_pair", "sync_settings_set", "sync_sign_out", "sync_fetch",
    "sync_remove_vault", "sync_conflict_keep", "sync_held",
];

fn perm(cmd: &str) -> String {
    format!("allow-{}", cmd.replace('_', "-"))
}

/// (file, platforms or None for every platform, windows, permission identifiers).
fn capabilities() -> Vec<(String, Option<Vec<String>>, Vec<String>, BTreeSet<String>)> {
    let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("capabilities");
    let mut files: Vec<PathBuf> = std::fs::read_dir(&dir).map(|d| d.filter_map(|e| e.ok()).map(|e| e.path()).collect()).unwrap_or_default();
    files.sort();
    let mut out = Vec::new();
    for f in files.into_iter().filter(|f| f.extension().and_then(|e| e.to_str()) == Some("json")) {
        let v: Value = serde_json::from_str(&std::fs::read_to_string(&f).unwrap_or_default()).unwrap_or(Value::Null);
        let strs = |k: &str| v.get(k).and_then(|a| a.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect::<Vec<_>>());
        let perms = v
            .get("permissions")
            .and_then(|a| a.as_array())
            .map(|a| a.iter().filter_map(|p| p.as_str().map(String::from).or_else(|| p.get("identifier").and_then(|i| i.as_str()).map(String::from))).collect())
            .unwrap_or_default();
        out.push((f.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default(), strs("platforms"), strs("windows").unwrap_or_default(), perms));
    }
    out
}

#[test]
fn fr_syn_21_ac1_sync_commands_are_android_only() {
    let only: Vec<&str> = ANDROID_ONLY.to_vec();
    let tail: Vec<&str> = only.iter().copied().filter(|c| c.starts_with("sync_")).collect();
    assert_eq!(tail, SYNC, "ANDROID_ONLY lists RA26's twelve sync commands in §10.1's order, then sync_held (§23.1)");
    let at = only.iter().position(|c| *c == "sync_state").unwrap_or(0);
    // D-3036 BP-10 (AC-Test-Change, approved by the owner): contiguous in ANDROID_ONLY; AND-5a's graph commands may follow.
    assert_eq!(&only[at..(at + SYNC.len()).min(only.len())], SYNC, "they come after AND-3's commands, one contiguous run in ANDROID_ONLY");
    for c in SYNC {
        assert!(ANDROID.contains(c), "ANDROID registers {c}");
        assert!(!DESKTOP.contains(c), "the Mac registers no {c} (FR-SYN-21 AC-1)");
    }
    assert!(!DESKTOP.iter().any(|c| c.starts_with("sync_")), "no sync_ command on the desktop");
    let caps = capabilities();
    assert!(!caps.is_empty(), "setup: app/src-tauri/capabilities/*.json");
    for (file, platforms, windows, perms) in &caps {
        let applies = |p: &str| platforms.as_ref().map(|v| v.iter().any(|x| x.eq_ignore_ascii_case(p))).unwrap_or(true);
        if applies("macOS") {
            for c in SYNC {
                assert!(!perms.contains(&perm(c)), "{file} (macOS) doesn't allow {c}");
            }
        }
        if applies("android") && windows.iter().any(|w| w == "main") {
            for c in SYNC {
                assert!(perms.contains(&perm(c)), "{file} (the Android main window) allows {c}");
            }
        }
    }
}
