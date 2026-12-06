//! Slice AND-4, L0 (Mac host): docs/acceptance/android-sync.md NFR-SEC-01 AC-7 "Opt-in, and Google's API hosts only"
//! (AP-2204, AP-2205), the L0 part: "in the Android build, only the shell's transport makes HTTP requests (`cargo
//! tree`: `reqwest` only as Tauri's and the transport's, D-2046 amended)", through docs/contracts/android-sync.md §10.6,
//! §15.4 and CP-1 → D-2733 (reqwest's `rustls-no-provider` with the `ring` provider and `rustls-platform-verifier`).
//!
//! `cargo tree --target aarch64-linux-android -e normal` of the shell: `reqwest` is used only by `tauri` and
//! `tegg-app` (the transport, a direct Android dependency: the positive control), there is no other HTTP client, and the
//! only TLS crates are CP-1's. `tegg-sync` is in the Android build (the engine) and has no HTTP crate of its own.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::PathBuf;
use std::process::Command;

fn tree(args: &[&str]) -> (bool, String, String) {
    let out = Command::new(env!("CARGO"))
        .args(["tree", "--offline", "--target", "aarch64-linux-android", "-e", "normal", "--prefix", "none", "--format", "{p}"])
        .args(args)
        .current_dir(PathBuf::from(env!("CARGO_MANIFEST_DIR")))
        .output();
    match out {
        Ok(o) => (o.status.success(), String::from_utf8_lossy(&o.stdout).into_owned(), String::from_utf8_lossy(&o.stderr).into_owned()),
        Err(e) => (false, String::new(), e.to_string()),
    }
}
fn names(s: &str) -> BTreeSet<String> {
    s.lines().filter_map(|l| l.split_whitespace().next().map(str::to_string)).collect()
}

#[test]
fn nfr_sec_01_ac7_only_the_shell_transport_makes_http_requests() {
    let (ok, out, err) = tree(&[]);
    assert!(ok, "cargo tree --target aarch64-linux-android runs: {}", err.chars().rev().take(400).collect::<String>().chars().rev().collect::<String>());
    let all = names(&out);
    assert!(all.contains("tegg-sync"), "the Android build has the sync engine (tegg-sync)");
    // The transport: tegg-app depends on reqwest directly on Android (positive control).
    let (ok, direct, err) = tree(&["-p", "tegg-app", "--depth", "1"]);
    assert!(ok, "cargo tree -p tegg-app --depth 1 runs: {err}");
    assert!(names(&direct).contains("reqwest"), "the shell's transport uses reqwest directly on Android (§10.6)");
    // reqwest only under tauri and tegg-app.
    let (ok, inv, err) = tree(&["-i", "reqwest", "--depth", "1"]);
    assert!(ok, "cargo tree -i reqwest runs: {err}");
    let users: BTreeSet<String> = names(&inv).into_iter().filter(|n| n != "reqwest").collect();
    let want: BTreeSet<String> = ["tauri", "tegg-app"].into_iter().map(String::from).collect();
    assert_eq!(users, want, "reqwest is used only by Tauri and the shell's transport (D-2046 amended)");
    // No other HTTP client.
    for c in ["ureq", "curl", "curl-sys", "isahc", "surf", "attohttpc", "minreq", "ehttp", "tauri-plugin-http", "tauri-plugin-updater", "tauri-plugin-upload", "tauri-plugin-websocket"] {
        assert!(!all.contains(c), "the Android build has no {c}");
    }
    // TLS: CP-1's crates only (rustls with ring and the platform verifier); no OpenSSL, native-tls or aws-lc.
    assert!(all.contains("rustls-platform-verifier"), "CP-1: rustls-platform-verifier (Android's trust store)");
    assert!(all.contains("ring"), "CP-1: the ring provider");
    for c in ["openssl", "openssl-sys", "native-tls", "aws-lc-rs", "aws-lc-sys", "hyper-tls", "tokio-native-tls"] {
        assert!(!all.contains(c), "the Android build has no {c} (CP-1)");
    }
    // tegg-sync itself has no HTTP or TLS crate below it.
    let (ok, sync, err) = tree(&["-p", "tegg-sync"]);
    assert!(ok, "cargo tree -p tegg-sync runs: {err}");
    let sync = names(&sync);
    for c in ["reqwest", "hyper", "rustls", "ring", "tokio", "ureq"] {
        assert!(!sync.contains(c), "tegg-sync depends on no {c}");
    }
}
