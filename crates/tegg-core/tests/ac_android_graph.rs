//! Slice AND-5a AC tests at the core (L4): the phone's last note (FR-GRP-01 AC-58; D-3017, D-3030).
//! docs/acceptance/android-graph.md; interface docs/contracts/android-graph.md §2.2, §5, §6.2
//! (`Core::record_last_note(&self, path: &str)`, `Core::last_note(&self) -> Option<(String, Option<String>)>`,
//! `last-note.json` beside `last-opened.json` in the vault's machine-local folder). Written from the ACs and the
//! contract only (D-61). Fixtures: tests/fixtures/vaults/graph (+ new-empty/.tegg) as `Graf`, tests/fixtures/vaults/shell
//! as `Trezor`, copied into a sandbox; a template `_templates/Page/Šablona.md` written into `Graf` at run time.

mod common;

use std::path::{Path, PathBuf};
use std::time::Duration;

use common::*;
use tegg_core::{Core, CoreOptions};

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} failed: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("create dir");
    for e in std::fs::read_dir(from).expect("read_dir") {
        let e = e.expect("entry");
        if e.file_type().expect("type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("copy");
        }
    }
}

fn vault(sb: &Sandbox, name: &str, fixture: &str) -> PathBuf {
    let root = sb.base.join(name);
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join(fixture), &root);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"));
    root
}

fn open(root: &Path, sb: &Sandbox, watch: bool) -> Core {
    let core = ok!(Core::open(root, &sb.dirs, CoreOptions { watch, sync: None }), "Core::open");
    assert!(core.wait_idle(Duration::from_secs(60)), "indexing did not become idle within 60 s");
    core
}

fn files_named(dir: &Path, name: &str) -> Vec<PathBuf> {
    let mut out = Vec::new();
    let Ok(rd) = std::fs::read_dir(dir) else { return out };
    for e in rd.flatten() {
        let p = e.path();
        if p.is_dir() {
            out.extend(files_named(&p, name));
        } else if e.file_name().to_string_lossy() == name {
            out.push(p);
        }
    }
    out
}

const ROZPOCET: &str = "Projekty/Rozpočet 2027.md";
const ROZPOCET_ID: &str = "01JBGR0000000000000000R002";
const ZAPIS: &str = "Schůzky/Zápis z porady.md";
const SABLONA: &str = "_templates/Page/Šablona.md";

fn some(path: &str, id: Option<&str>) -> Option<(String, Option<String>)> {
    Some((path.to_string(), id.map(str::to_string)))
}

#[test]
fn fr_grp_01_ac58_last_note_kept_by_the_core() {
    let sb = sandbox();
    let graf = vault(&sb, "Graf", "graph");
    let trezor = vault(&sb, "Trezor", "shell");
    write_raw(&graf, SABLONA, "---\ntype: page\ntitle: Šablona\n---\nŠablona stránky.\n".as_bytes());
    let before = snapshot(&graf);

    // never set → None; set (NFD in, NFC stored) → the path and its id
    let core = open(&graf, &sb, true);
    assert_eq!(core.last_note(), None, "no last note before any set");
    let nfd: String = ROZPOCET.chars().flat_map(|c| match c { 'č' => vec!['c', '\u{30C}'], other => vec![other] }).collect();
    core.record_last_note(&nfd);
    assert_eq!(core.last_note(), some(ROZPOCET, Some(ROZPOCET_ID)), "the set note, NFC, with its id");

    // ignored: a template, a missing path, a graph route string, a daily route string
    for p in [SABLONA, "Pages/Neexistuje.md", "graph/Pages/Plán čtvrtletí.md", "daily/2026-10-30"] {
        core.record_last_note(p);
        assert_eq!(core.last_note(), some(ROZPOCET, Some(ROZPOCET_ID)), "{p} is ignored and the stored note kept");
    }

    // the file lives in the machine-local folder, never in the vault
    assert!(files_named(&graf, "last-note.json").is_empty(), "no last-note.json under the vault");
    assert_eq!(files_named(&sb.dirs.root, "last-note.json").len(), 1, "one last-note.json in the app's private storage");
    let after_set = snapshot(&graf);
    assert_eq!(after_set, before, "recording the last note leaves the vault untouched");

    // an external rename (same id) is followed
    let renamed = "Projekty/Rozpočet 2027 v2.md";
    std::fs::rename(graf.join(ROZPOCET), graf.join(renamed)).expect("rename");
    let seen = wait_until(Duration::from_secs(10), || core.object(renamed).is_some() && core.object(ROZPOCET).is_none());
    assert!(seen.is_some(), "setup: the watcher indexed the rename");
    assert_eq!(core.last_note(), some(renamed, Some(ROZPOCET_ID)), "the renamed path, followed by id");

    // trashed → None
    std::fs::create_dir_all(graf.join(".trash/Projekty")).expect("trash dir");
    std::fs::rename(graf.join(renamed), graf.join(".trash").join(renamed)).expect("trash");
    let gone = wait_until(Duration::from_secs(10), || core.object(renamed).is_none());
    assert!(gone.is_some(), "setup: the watcher saw the move to .trash/");
    assert_eq!(core.last_note(), None, "a trashed last note is none");

    // deleted → None
    core.record_last_note(ZAPIS);
    let zapis_id = core.object(ZAPIS).and_then(|o| o.id);
    assert_eq!(core.last_note(), some(ZAPIS, zapis_id.as_deref()), "Zápis becomes the last note");
    std::fs::remove_file(graf.join(ZAPIS)).expect("delete");
    let deleted = wait_until(Duration::from_secs(10), || core.object(ZAPIS).is_none());
    assert!(deleted.is_some(), "setup: the watcher saw the delete");
    assert_eq!(core.last_note(), None, "a deleted last note is none");
    core.record_last_note("Pages/Plán čtvrtletí.md");
    drop(core);

    // per vault: Trezor has its own, Graf keeps its own across a reopen
    let core = open(&trezor, &sb, false);
    assert_eq!(core.last_note(), None, "Trezor has no last note of its own");
    core.record_last_note("Pages/Úvodní stránka.md");
    assert_eq!(core.last_note().map(|x| x.0), Some("Pages/Úvodní stránka.md".to_string()), "Trezor's own last note");
    core.record_last_note("_templates/Page/Šablona.md");
    core.record_last_note(".trash/Pages/Smazaná stránka.md");
    assert_eq!(core.last_note().map(|x| x.0), Some("Pages/Úvodní stránka.md".to_string()), "a template and a trashed note are ignored in Trezor");
    drop(core);
    let core = open(&graf, &sb, false);
    assert_eq!(core.last_note().map(|x| x.0), Some("Pages/Plán čtvrtletí.md".to_string()), "Graf keeps its own last note across a reopen");
    assert_eq!(core.last_opened(), None, "the last note is not the launch landing (last-opened.json untouched)");
}
