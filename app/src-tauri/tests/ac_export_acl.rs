//! Slice EX-1 AC tests of the desktop shell (L4 static, `app-shell-test` step): the export commands and the PDF window's
//! permissions (docs/acceptance/export.md FR-EXP-01 AC-6 "Not on the phone", FR-EXP-02 AC-7 "Saved directly: no extra
//! window appears"; docs/contracts/v1-export.md §5, D-3521, NFR-SEC-03). Read as data: `commands::DESKTOP`, `ANDROID`,
//! `ANDROID_ONLY`, both `generate_handler!` calls of `src/lib.rs`, `build.rs`'s manifest and every file in
//! `capabilities/`; then `acl_probe` (D-570) runs an invoke per window through the app's real capabilities. That the
//! window is built hidden is a rule over the shell's source text, as in ac_capture_chrome.rs; the running app is L6's.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};

use serde_json::Value;
use tegg_app_lib::commands::{ANDROID, ANDROID_ONLY, DESKTOP};
use tegg_app_lib::{acl_probe, AclProbe};

/// §5: the main window's four commands.
const MAIN: [&str; 4] = ["export_pick", "export_write", "export_pdf", "export_reveal"];
/// §5: the `export` window's two.
const PAGE: [&str; 2] = ["export_page_get", "export_page_ready"];

fn all() -> impl Iterator<Item = &'static str> {
    MAIN.into_iter().chain(PAGE)
}
fn manifest_dir() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}
fn source(rel: &str) -> String {
    std::fs::read_to_string(manifest_dir().join(rel)).unwrap_or_else(|e| panic!("setup: {rel}: {e}"))
}
fn perm(cmd: &str) -> String {
    format!("allow-{}", cmd.replace('_', "-"))
}
fn strip_comments(src: &str) -> String {
    src.lines().map(|l| l.split("//").next().unwrap_or("")).collect::<Vec<_>>().join("\n")
}
/// The names of every `generate_handler![…]` call (a path's last segment).
fn handlers(src: &str) -> Vec<BTreeSet<String>> {
    let src = strip_comments(src);
    src.split("generate_handler!")
        .skip(1)
        .map(|rest| {
            let list = rest.split_once('[').and_then(|(_, r)| r.split_once(']')).map(|(l, _)| l).unwrap_or("");
            list.split(',').map(|t| t.rsplit("::").next().unwrap_or(t).trim().to_string()).filter(|t| !t.is_empty()).collect()
        })
        .collect()
}

struct Cap {
    file: String,
    json: Value,
}
impl Cap {
    fn strs(&self, key: &str) -> Vec<String> {
        self.json.get(key).and_then(|a| a.as_array()).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default()
    }
    /// Every permission's identifier, scoped ones (objects) included.
    fn permissions(&self) -> Vec<String> {
        let list = self.json.get("permissions").and_then(|a| a.as_array()).cloned().unwrap_or_default();
        list.iter().filter_map(|p| p.as_str().or_else(|| p.get("identifier").and_then(|i| i.as_str())).map(String::from)).collect()
    }
    /// Names the window `label`, by itself or by a pattern with `*`.
    fn covers(&self, label: &str) -> bool {
        self.strs("windows").iter().chain(self.strs("webviews").iter()).any(|w| w == label || w.split_once('*').is_some_and(|(a, b)| label.starts_with(a) && (b.contains('*') || label.ends_with(b))))
    }
}

fn capabilities() -> Vec<Cap> {
    let mut files: Vec<PathBuf> = std::fs::read_dir(manifest_dir().join("capabilities")).expect("setup: capabilities/").map(|e| e.expect("entry").path()).collect();
    files.retain(|f| f.extension().is_some_and(|e| e == "json"));
    files.sort();
    files
        .iter()
        .map(|f| Cap {
            file: f.file_name().expect("name").to_string_lossy().into_owned(),
            json: serde_json::from_str(&std::fs::read_to_string(f).expect("setup: read")).expect("setup: a capability file is JSON"),
        })
        .collect()
}

fn rust_sources(dir: &Path, out: &mut Vec<(String, String)>) {
    for e in std::fs::read_dir(dir).expect("setup: src/").flatten() {
        let p = e.path();
        if p.is_dir() {
            rust_sources(&p, out);
        } else if p.extension().is_some_and(|x| x == "rs") {
            out.push((p.display().to_string(), strip_comments(&std::fs::read_to_string(&p).expect("setup: read"))));
        }
    }
}

#[test]
fn fr_exp_01_ac6_the_export_commands_are_on_the_desktop_only() {
    let hs = handlers(&source("src/lib.rs"));
    // The Android handler is the one that names `vault_start` (as ac_android_commands.rs).
    let (mobile, desktop): (Vec<_>, Vec<_>) = hs.iter().partition(|n| n.contains("vault_start"));
    assert_eq!((desktop.len(), mobile.len()), (1, 1), "setup: one desktop and one Android generate_handler!");
    let build = strip_comments(&source("build.rs"));
    let caps = capabilities();

    let mut missing = Vec::new();
    for c in all() {
        if !DESKTOP.contains(&c) {
            missing.push(format!("commands::DESKTOP: {c}"));
        }
        if !desktop[0].contains(c) {
            missing.push(format!("the desktop generate_handler!: {c}"));
        }
        if !build.contains(&format!("\"{c}\"")) {
            missing.push(format!("build.rs: {c}"));
        }
    }
    assert!(missing.is_empty(), "the Mac has all six commands; missing in {missing:#?}");

    for c in all() {
        assert!(!ANDROID.contains(&c) && !ANDROID_ONLY.contains(&c), "{c} isn't in the Android sets (D-3521)");
        assert!(!mobile[0].contains(c), "the Android handler doesn't register {c}");
        for cap in caps.iter().filter(|k| k.permissions().contains(&perm(c))) {
            assert_eq!(cap.strs("platforms"), ["macOS"], "{} allows {c}, so it is for macOS only", cap.file);
        }
    }
    let phone: Vec<&str> = ANDROID.iter().copied().filter(|c| c.starts_with("export_")).collect();
    assert!(phone.is_empty(), "no export command of any name on Android: {phone:?}");
}

#[test]
fn fr_exp_02_ac7_the_main_window_may_call_its_four_commands_only() {
    let caps = capabilities();
    let main: Vec<&Cap> = caps.iter().filter(|c| c.covers("main") && c.strs("platforms").contains(&"macOS".to_string())).collect();
    let allowed: BTreeSet<String> = main.iter().flat_map(|c| c.permissions()).filter(|p| p.starts_with("allow-export-")).collect();
    assert_eq!(allowed, MAIN.iter().map(|c| perm(c)).collect::<BTreeSet<_>>(), "the main window's export permissions on macOS");
    for c in MAIN {
        assert_eq!(acl_probe("main", c), AclProbe::Reached, "{c} from main");
        assert_eq!(acl_probe("capture", c), AclProbe::Refused, "{c} from the capture window");
    }
    for c in PAGE {
        assert_eq!(acl_probe("main", c), AclProbe::Refused, "{c} isn't a main-window command");
        assert_eq!(acl_probe("capture", c), AclProbe::Refused, "{c} from the capture window");
    }
}

#[test]
fn fr_exp_02_ac7_the_export_window_may_call_its_two_commands_and_nothing_more() {
    let caps = capabilities();
    let own: Vec<&Cap> = caps.iter().filter(|c| c.covers("export")).collect();
    assert_eq!(own.len(), 1, "one capability file names the export window: {:?}", own.iter().map(|c| &c.file).collect::<Vec<_>>());
    let cap = own[0];
    assert_eq!(cap.strs("windows"), ["export"], "{}: for this window alone", cap.file);
    assert_eq!(cap.strs("webviews"), Vec::<String>::new(), "{}: no other webview", cap.file);
    assert_eq!(cap.strs("platforms"), ["macOS"], "{}: macOS only", cap.file);
    assert!(cap.json.get("remote").is_none_or(Value::is_null), "{}: no remote page may call anything", cap.file);
    let mut got = cap.permissions();
    got.sort();
    assert_eq!(got, ["allow-export-page-get", "allow-export-page-ready"], "{}: exactly its two commands, no core: or plugin permission", cap.file);

    // The same through the ACL itself: its two are reached; every other command of the Mac is refused.
    for c in PAGE {
        assert_eq!(acl_probe("export", c), AclProbe::Reached, "{c} from export");
    }
    let reached: Vec<&str> = DESKTOP.iter().copied().chain(["plugin:window|show", "plugin:event|listen", "plugin:dialog|open"]).filter(|c| !PAGE.contains(c)).filter(|c| acl_probe("export", c) != AclProbe::Refused).collect();
    assert!(reached.is_empty(), "refused from the export window: {reached:?}");
}

#[test]
fn fr_exp_02_ac7_the_export_window_is_built_hidden() {
    let mut files = Vec::new();
    rust_sources(&manifest_dir().join("src"), &mut files);
    let using: Vec<&(String, String)> = files.iter().filter(|(_, t)| t.contains("\"export.html\"")).collect();
    assert_eq!(using.len(), 1, "one source file opens the page \"export.html\" (§5): {:?}", using.iter().map(|f| &f.0).collect::<Vec<_>>());
    let (file, text) = using[0];
    let builders: Vec<&str> = text.split("WebviewWindowBuilder::new").skip(1).map(|t| t.split(".build()").next().unwrap_or(t)).filter(|t| t.contains("\"export.html\"")).collect();
    assert_eq!(builders.len(), 1, "{file}: one WebviewWindowBuilder statement names export.html");
    let b: String = builders[0].chars().filter(|c| !c.is_whitespace()).collect();
    assert!(b.contains(".visible(false)"), "{file}: the window is built with .visible(false)");
    // No window is declared in the configuration, where it would open with the app.
    let conf: Value = serde_json::from_str(&source("tauri.conf.json")).expect("setup: tauri.conf.json");
    assert_eq!(conf["app"]["windows"], serde_json::json!([]), "tauri.conf.json opens no window by itself");
}
