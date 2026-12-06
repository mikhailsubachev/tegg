//! Slice AND-4, L0 (static checks of the crate): docs/acceptance/android-sync.md AR-04 AC-5, AC-6, AR-03 AC-16,
//! FR-SYN-02 AC-18 (the L0 part), through docs/contracts/android-sync.md §1, §2.1, §15.4.
//!
//! Each check scans the real sources, so each first asserts what the contract says the crate holds (a positive
//! control): the Drive adapter's files of §1 (`src/drive/remote.rs`, `auth.rs`, `hosts.rs`, `errors.rs`, `upload.rs`)
//! and the engine's files (`src/engine/scan.rs`, `plan.rs`, `exec.rs`, `copies.rs`, `status.rs`), the adapter naming
//! Drive's fields, the state written through the machine-local store, downloads through `stage_new`/`commit_staged`, and
//! §2.1's normal dependencies. A scan of a stub proves nothing (red-test reading, RT). Comments are stripped as in
//! `crates/tegg-vault/tests/ac_vault_static.rs`. Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Command;

fn crate_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

/// Every `.rs` file under `src/`, as (relative path, text without comments).
fn sources() -> Vec<(String, String)> {
    fn rec(base: &Path, dir: &Path, out: &mut Vec<(String, String)>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                rec(base, &p, out);
            } else if p.extension().is_some_and(|x| x == "rs") {
                let rel = p.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default();
                out.push((rel, strip_comments(&std::fs::read_to_string(&p).unwrap_or_default())));
            }
        }
    }
    let mut out = Vec::new();
    let src = crate_dir().join("src");
    rec(&src, &src, &mut out);
    out.sort();
    out
}

/// Removes `//` line comments and `/* */` block comments outside string literals (approximate, as the vault's check).
fn strip_comments(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let b: Vec<char> = s.chars().collect();
    let (mut i, mut in_str) = (0, false);
    while i < b.len() {
        let c = b[i];
        if in_str {
            out.push(c);
            if c == '\\' && i + 1 < b.len() {
                out.push(b[i + 1]);
                i += 2;
                continue;
            }
            if c == '"' {
                in_str = false;
            }
            i += 1;
            continue;
        }
        if c == '"' {
            in_str = true;
            out.push(c);
            i += 1;
        } else if c == '/' && i + 1 < b.len() && b[i + 1] == '/' {
            while i < b.len() && b[i] != '\n' {
                i += 1;
            }
        } else if c == '/' && i + 1 < b.len() && b[i + 1] == '*' {
            i += 2;
            while i + 1 < b.len() && !(b[i] == '*' && b[i + 1] == '/') {
                i += 1;
            }
            i += 2;
        } else {
            out.push(c);
            i += 1;
        }
    }
    out
}

fn has_file(rel: &str) -> bool {
    crate_dir().join("src").join(rel).is_file()
}

#[test]
fn ar_04_ac5_no_drive_words_outside_the_drive_module() {
    for f in ["drive/remote.rs", "drive/auth.rs", "drive/hosts.rs", "drive/errors.rs", "drive/upload.rs"] {
        assert!(has_file(f), "the Drive adapter's src/{f} exists (contract §1)");
    }
    let src = sources();
    let words = ["googleapis", "md5Checksum", "mimeType", "pageToken"];
    let in_drive: String = src.iter().filter(|(p, _)| p.starts_with("drive/")).map(|(_, t)| t.as_str()).collect();
    for w in words {
        assert!(in_drive.contains(w), "positive control: the Drive adapter names `{w}`");
    }
    let mut bad = Vec::new();
    for (p, t) in &src {
        if p.starts_with("drive/") {
            continue;
        }
        for w in words {
            if t.contains(w) {
                bad.push(format!("src/{p}: {w}"));
            }
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "outside src/drive/, tegg-sync names no Drive URL or field");
    // The engine works on the Remote trait: its modules name no Drive type.
    for f in ["engine/scan.rs", "engine/plan.rs", "engine/exec.rs", "engine/copies.rs", "engine/status.rs"] {
        assert!(has_file(f), "the engine's src/{f} exists (contract §1)");
    }
    let engine: String = src.iter().filter(|(p, _)| p.starts_with("engine/")).map(|(_, t)| t.as_str()).collect();
    assert!(engine.contains("dyn Remote") || engine.contains("Arc<dyn Remote>"), "the engine works on `dyn Remote`");
    assert!(!engine.contains("DriveRemote") && !engine.contains("MemRemote") && !engine.contains("DirRemote"), "the engine names no implementation of Remote");
}

#[test]
fn ar_04_ac6_sync_uses_vaultfs_only() {
    let src = sources();
    let all: String = src.iter().map(|(_, t)| t.as_str()).collect();
    for w in ["write_local_file", "append_local_file", "read_local_file"] {
        assert!(all.contains(w), "positive control: the sync state is written through the machine-local store (`{w}`, §2.1, §6.2)");
    }
    let mut bad = Vec::new();
    for (p, t) in &src {
        for w in ["std::fs", "std::net", "fs::write", "fs::read", "File::create", "File::open", "OpenOptions", "TcpStream", "UdpSocket"] {
            if t.contains(w) {
                bad.push(format!("src/{p}: {w}"));
            }
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "no std::fs and no std::net in crates/tegg-sync/src/");
}

#[test]
fn fr_syn_02_ac18_static_vault_writes_only_through_vaultfs() {
    let src = sources();
    let all: String = src.iter().map(|(_, t)| t.as_str()).collect();
    for w in ["stage_new", "commit_staged", "delete_checked", "move_checked"] {
        assert!(all.contains(w), "positive control: the engine writes the vault through `Vault::{w}` (§5.6, §7.1)");
    }
    let mut bad = Vec::new();
    for (p, t) in &src {
        if t.contains("std::fs") {
            bad.push(format!("src/{p}: std::fs"));
        }
        // A LocalFs of the vault outside the overlay (and the fakes' DirRemote) would bypass the Vault's base checks.
        if t.contains("LocalFs::new") && !(p == "overlay.rs" || p.starts_with("fakes/") || p.starts_with("engine/")) {
            bad.push(format!("src/{p}: LocalFs::new"));
        }
    }
    assert_eq!(bad, Vec::<String>::new(), "tegg-sync writes the vault only through VaultFs (AR-04 AC-1's check covers the crate)");
}

fn cargo_tree(args: &[&str]) -> String {
    let out = Command::new(env!("CARGO")).args(["tree", "-p", "tegg-sync", "--prefix", "none", "--format", "{p}"]).args(args).current_dir(crate_dir()).output();
    match out {
        Ok(o) => {
            assert!(o.status.success(), "cargo tree ran: {}", String::from_utf8_lossy(&o.stderr));
            String::from_utf8_lossy(&o.stdout).into_owned()
        }
        Err(e) => {
            assert!(false, "cargo tree couldn't start: {e}");
            String::new()
        }
    }
}

#[test]
fn ar_03_ac16_sync_core_is_platform_neutral() {
    // §2.1's normal dependencies, exactly (the direct ones).
    let direct: BTreeSet<String> = cargo_tree(&["-e", "normal", "--depth", "1"])
        .lines()
        .skip(1)
        .filter_map(|l| l.split_whitespace().next().map(str::to_string))
        .collect();
    let want: BTreeSet<String> = ["tegg-vault", "tegg-format", "serde", "serde_json", "chrono", "chrono-tz", "md-5", "sha2", "base64", "url"].into_iter().map(String::from).collect();
    assert_eq!(direct, want, "tegg-sync's normal dependencies are §2.1's list");
    // No platform, HTTP, TLS or socket crate anywhere below it.
    let all: BTreeSet<String> = cargo_tree(&["-e", "normal,build"]).lines().filter_map(|l| l.split_whitespace().next().map(str::to_string)).collect();
    let forbidden = |n: &str| {
        n.starts_with("tauri") || n.starts_with("android") || n == "jni" || n == "ndk" || n.starts_with("ndk-")
            || ["reqwest", "hyper", "rustls", "native-tls", "openssl", "openssl-sys", "tokio", "ureq", "socket2", "mio", "h2", "http", "curl", "isahc", "surf", "webpki", "ring", "aws-lc-rs"].contains(&n)
    };
    let bad: Vec<&String> = all.iter().filter(|n| forbidden(n)).collect();
    assert_eq!(bad, Vec::<&String>::new(), "tegg-sync depends on no tauri*, android*, jni, HTTP, TLS or socket crate");
}
