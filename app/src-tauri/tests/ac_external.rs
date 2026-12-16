//! docs/acceptance/property-links.md NFR-SEC-01 AC-9 "What `open_external` does with `file:`" (D-3327; L4), through the
//! pure decision `tegg_app_lib::external::plan_open` (docs/contracts/ms3-shell.md §11.1): `Url` goes to the default
//! handler, `Folder` is opened in Finder, `Reveal` is only selected there. Nothing is opened by this test. Every case is
//! checked and the wrong ones are listed together, so one run shows the whole table. Synthetic files in a temporary
//! folder only. Written from the AC and the contract only (D-61).
#![cfg(target_os = "macos")]

use std::fs;
use std::os::unix::fs::{symlink, MetadataExt, PermissionsExt};
use std::path::{Component, Path, PathBuf};

use tegg_app_lib::external::{plan_open, OpenPlan, OpenRefusal};
use tegg_app_lib::phone::open_url_allowed;

struct Tmp(PathBuf);
impl Tmp {
    fn new() -> Self {
        let nanos = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos();
        let p = std::env::temp_dir().join(format!("tegg-external-{}-{nanos}", std::process::id()));
        fs::create_dir_all(&p).unwrap();
        Tmp(p)
    }
}
impl Drop for Tmp {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

/// Percent-encodes everything but unreserved characters and `/` (UTF-8).
fn encode(s: &str) -> String {
    s.bytes().map(|b| if b.is_ascii_alphanumeric() || b"-._~/".contains(&b) { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}
fn url(p: &Path) -> String {
    format!("file://{}", encode(p.to_str().unwrap()))
}
/// Device and inode of the entry itself (a symbolic link is not followed, trailing slashes or not).
fn entry(p: &Path) -> Option<(u64, u64)> {
    let bare: PathBuf = p.components().collect();
    fs::symlink_metadata(bare).ok().map(|m| (m.dev(), m.ino()))
}

#[derive(Debug, Clone, Copy, PartialEq)]
enum Want {
    Folder,
    Reveal,
}

#[test]
fn nfr_sec_01_ac9_file_links_never_run_anything() {
    let tmp = Tmp::new();
    let dir = &tmp.0;
    let mkdir = |n: &str| { let p = dir.join(n); fs::create_dir_all(&p).unwrap(); p };
    let file = |n: &str, mode: u32| {
        let p = dir.join(n);
        fs::write(&p, "#!/bin/sh\nexit 0\n").unwrap();
        fs::set_permissions(&p, fs::Permissions::from_mode(mode)).unwrap();
        p
    };
    let mut wrong: Vec<String> = Vec::new();

    let folder = mkdir("Podklady k výletu");
    let app = mkdir("Nástroj.app");
    fs::create_dir_all(app.join("Contents")).unwrap();
    let dotted = mkdir("v1.2");
    let pdf = file("mapa.pdf", 0o644);
    let script = file("spusť.command", 0o755);
    let exe = file("program", 0o755);
    let odd = file("co? #1 100%.txt", 0o644);
    let link = |n: &str, to: &Path| { let p = dir.join(n); symlink(to, &p).unwrap(); p };
    let link_file = link("odkaz na mapu", &pdf);
    let link_folder = link("odkaz na složku", &folder);
    let link_app = link("odkaz na nástroj", &app);
    // "Příloha" on disk in NFD, "Účty" in NFC; each is linked in the other form.
    let (nfd, nfc) = ("Pr\u{30c}i\u{301}loha", "P\u{159}\u{ed}loha");
    let on_disk_nfd = mkdir(nfd);
    let (u_nfc, u_nfd) = ("\u{da}\u{10d}ty", "U\u{301}c\u{30c}ty");
    let on_disk_nfc = mkdir(u_nfc);

    // What a local URL of an existing path does.
    let base = url(dir);
    let slash = |p: &Path| format!("{}/", url(p));
    let cases: Vec<(&str, String, &Path, Want)> = vec![
        ("a folder", url(&folder), &folder, Want::Folder),
        ("a folder with a trailing slash", slash(&folder), &folder, Want::Folder),
        ("a folder through localhost", format!("file://localhost{}", encode(folder.to_str().unwrap())), &folder, Want::Folder),
        ("an upper-case scheme", format!("FILE://{}", encode(folder.to_str().unwrap())), &folder, Want::Folder),
        ("a folder with ?… and #…", format!("{}/?a=1#b", url(&folder)), &folder, Want::Folder),
        ("a folder in NFD, linked in NFC", format!("{base}/{}", encode(nfc)), &on_disk_nfd, Want::Folder),
        ("a folder in NFC, linked in NFD", format!("{base}/{}", encode(u_nfd)), &on_disk_nfc, Want::Folder),
        ("a file", url(&pdf), &pdf, Want::Reveal),
        ("a file with ?… and #…", format!("{}?x=1#strana=2", url(&pdf)), &pdf, Want::Reveal),
        ("a file with encoded ?, # and % in its name", url(&odd), &odd, Want::Reveal),
        ("a script", url(&script), &script, Want::Reveal),
        ("an executable", url(&exe), &exe, Want::Reveal),
        ("a symbolic link to a file", url(&link_file), &link_file, Want::Reveal),
        ("a symbolic link to a folder", url(&link_folder), &link_folder, Want::Reveal),
        ("a symbolic link to an app", url(&link_app), &link_app, Want::Reveal),
        // With a trailing slash the file system follows the link: opening it would launch the app.
        ("a symbolic link to an app, trailing slash", slash(&link_app), &link_app, Want::Reveal),
        ("an app", url(&app), &app, Want::Reveal),
        ("an app with a trailing slash", slash(&app), &app, Want::Reveal),
        ("a folder with an extension (v1.2)", url(&dotted), &dotted, Want::Reveal),
        ("a folder with an extension, trailing slash", slash(&dotted), &dotted, Want::Reveal),
    ];
    for (what, u, target, want) in &cases {
        let got = plan_open(u);
        let ok = match &got {
            Ok(OpenPlan::Folder(p)) => *want == Want::Folder && entry(p).is_some() && entry(p) == entry(target),
            Ok(OpenPlan::Reveal(p)) => *want == Want::Reveal && entry(p).is_some() && entry(p) == entry(target),
            _ => false,
        };
        if !ok {
            wrong.push(format!("{what}: {u} → {got:?}, expected {want:?} of {}", target.display()));
        }
    }

    // Other spellings of an app's own path: whatever is answered, the app is never opened.
    for u in [format!("{}/.", url(&app)), format!("{}/Contents/..", url(&app)), format!("{}/Contents/%2E%2E", url(&app)), format!("{}//", url(&app))] {
        let got = plan_open(&u);
        if matches!(got, Ok(OpenPlan::Folder(_)) | Ok(OpenPlan::Url(_))) {
            wrong.push(format!("an app spelled {u} → {got:?}, expected not to open it"));
        }
    }

    // Refused as Unsupported, opening nothing.
    let unsupported: Vec<String> = vec![
        "file://server/share".into(),
        format!("file://server{}", encode(folder.to_str().unwrap())),
        format!("file://localhost.example.com{}", encode(folder.to_str().unwrap())),
        "file:".into(),
        "file://".into(),
        "file:relative".into(),
        format!("{base}/%FF%FE"),
        format!("{}%00", url(&pdf)),
        format!("{}%00.txt", url(&folder)),
        "javascript:alert(1)".into(),
        "data:text/html,x".into(),
        "ftp://example.com/a".into(),
        "smb://server/share".into(),
        "tel:+420123456789".into(),
        "x-apple.systempreferences:".into(),
        folder.to_str().unwrap().into(),
        "".into(),
    ];
    for u in &unsupported {
        let got = plan_open(u);
        if got != Err(OpenRefusal::Unsupported) {
            wrong.push(format!("{u:?} → {got:?}, expected Err(Unsupported)"));
        }
    }

    // A path that doesn't exist.
    for u in [format!("{base}/Star%C3%A1%20slo%C5%BEka"), format!("{base}/neni.pdf"), format!("{}/neni/", url(&folder))] {
        let got = plan_open(&u);
        if got != Err(OpenRefusal::NotFound) {
            wrong.push(format!("missing {u} → {got:?}, expected Err(NotFound)"));
        }
    }

    // As before D-3327.
    for u in ["https://example.com/a?b=c", "http://example.com/", "mailto:eva@example.com"] {
        let got = plan_open(u);
        if got != Ok(OpenPlan::Url(u.to_string())) {
            wrong.push(format!("{u} → {got:?}, expected Url as written"));
        }
    }

    // On Android nothing changes (AC-4).
    for u in [url(&folder), url(&pdf), "file://localhost/sdcard/a.pdf".to_string()] {
        if open_url_allowed(&u) {
            wrong.push(format!("android_open_url accepts {u}"));
        }
    }

    // The setup: the links are links, and the temporary folder is absolute without `..`.
    assert!(dir.is_absolute() && !dir.components().any(|c| matches!(c, Component::ParentDir)), "setup: {}", dir.display());
    assert!(fs::symlink_metadata(&link_app).unwrap().file_type().is_symlink(), "setup: a symbolic link");
    assert!(wrong.is_empty(), "NFR-SEC-01 AC-9, {} wrong:\n{}", wrong.len(), wrong.join("\n"));
}
