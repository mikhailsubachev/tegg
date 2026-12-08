//! FR-VLT-03 AC-8 after 0.11.1, L4 (docs/acceptance/android-sync.md; contract docs/contracts/android-sync.md §25.1,
//! §25.2; D-2818): the online-only banner counts notes only. `tegg_vault::placeholder_note` decides which placeholder
//! stands for a note; `Core::placeholder_notes` (the banner's count, `VaultInfo.placeholders`) and
//! `CoreEvent::Placeholders` hold only those, while `Core::placeholders` (AC-2's skipped list) keeps all six.
//! A vault in memory (`MemFs`): the search fixture plus AC-8's six placeholders (iCloud stubs by name, dataless files
//! by `MemFs::set_placeholder`). Synthetic data only (D-62). Written from the ACs and the contract only (D-61).

mod common;

use std::collections::BTreeSet;
use std::sync::mpsc::Receiver;
use std::sync::Arc;
use std::time::Duration;

use common::*;
use tegg_core::{Core, CoreEvent, CoreOptions, SearchQuery, SyncAdapter, VaultFs};
use tegg_vault::AppDirs;

const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;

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

fn open_mem(fs: Arc<dyn VaultFs>, dirs: &AppDirs, sync: Option<Arc<dyn SyncAdapter>>) -> Core {
    let core = ok!(Core::open_with(fs, dirs, CoreOptions { watch: false, sync }), "Core::open_with");
    assert!(core.wait_idle(Duration::from_secs(60)), "indexing did not become idle within 60 s");
    core
}

fn search_paths(core: &Core, text: &str) -> BTreeSet<String> {
    let p = ok!(core.search(&SearchQuery::text(text, PRAGUE)), format!("search {text}"));
    p.results.into_iter().map(|r| r.path).collect()
}

fn set(items: &[&str]) -> BTreeSet<String> {
    items.iter().map(|s| s.to_string()).collect()
}

fn drain(rx: &Receiver<CoreEvent>) -> Vec<CoreEvent> {
    let mut out = Vec::new();
    while let Ok(e) = rx.recv_timeout(Duration::from_millis(200)) {
        out.push(e);
    }
    out
}

// ---------------------------------------------------------------- FR-VLT-03 AC-8 (D-2818; contract android-sync §25.1, §25.2)

/// AC-8's six placeholders: two stand for notes, two are attachments, two are under hidden folders.
const AC8_STUB_NOTE: &str = "Pages/.Horská chata.md.icloud";
const AC8_DATALESS_NOTE: &str = "Pages/Jen v cloudu.md";
const AC8_STUB_PNG: &str = "_attachments/.mapa.png.icloud";
const AC8_DATALESS_PNG: &str = "_attachments/foto.png";
const AC8_TRASH_STUB: &str = ".trash/Pages/.Stará.md.icloud";
const AC8_OBSIDIAN_STUB: &str = ".obsidian/.poznámka.md.icloud";

#[test]
fn fr_vlt_03_ac8_banner_counts_notes_only() {
    // §25.1: `placeholder_note`, the contract's examples and the rules they illustrate.
    let examples: [(&str, Option<&str>); 9] = [
        (AC8_STUB_NOTE, Some("Pages/Horská chata.md")),
        (AC8_DATALESS_NOTE, Some(AC8_DATALESS_NOTE)),
        (AC8_STUB_PNG, None),
        (AC8_TRASH_STUB, None),
        (AC8_DATALESS_PNG, None),
        (AC8_OBSIDIAN_STUB, None),
        ("Quick Notes/.Nápad.MD.icloud", Some("Quick Notes/Nápad.MD")),
        (".tegg/types/.Kniha.md.icloud", None),
        ("PDFs/.plán.pdf.icloud", None),
    ];
    let got: Vec<(&str, Option<String>)> = examples.iter().map(|(p, _)| (*p, tegg_vault::placeholder_note(p))).collect();
    let want: Vec<(&str, Option<String>)> = examples.iter().map(|(p, w)| (*p, w.map(String::from))).collect();
    assert_eq!(got, want, "placeholder_note: a stub of a .md stands for its note, a dataless .md for itself, nothing under a hidden folder, no attachment");

    // The vault: the search fixture plus the six placeholders.
    let mem = search_memfs();
    let _ = mem.write_external(AC8_STUB_NOTE, b"bplist00 stub");
    let _ = mem.write_external(AC8_DATALESS_NOTE, "---\ntype: page\n---\nObsah, který tu není: mech.\n".as_bytes());
    mem.set_placeholder(AC8_DATALESS_NOTE, true);
    let _ = mem.write_external(AC8_STUB_PNG, b"bplist00 stub");
    let _ = mem.write_external(AC8_DATALESS_PNG, b"\x89PNG\r\n\x1a\n");
    mem.set_placeholder(AC8_DATALESS_PNG, true);
    let _ = mem.write_external(AC8_TRASH_STUB, b"bplist00 stub");
    let _ = mem.write_external(AC8_OBSIDIAN_STUB, b"bplist00 stub");
    let fs = CountingFs::new(mem.clone());
    let sb = sandbox();
    let core = open_mem(fs.clone(), &sb.dirs, None);
    assert_eq!(search_paths(&core, "rozpočet").len(), 5, "positive control: the rest is indexed");

    // The banner's count: the two notes, as paths on disk (the stub's own path for a stub).
    let mut notes = core.placeholder_notes();
    notes.sort();
    assert_eq!(notes, vec![AC8_STUB_NOTE.to_string(), AC8_DATALESS_NOTE.to_string()], "placeholder_notes: the two placeholders that stand for notes");
    let counts: Vec<usize> = drain(&core.events()).into_iter().filter_map(|e| if let CoreEvent::Placeholders { count } = e { Some(count) } else { None }).collect();
    assert_eq!(counts, vec![2], "CoreEvent::Placeholders carries the banner's count, 2");

    // AC-2 still holds: none of the six is read, neither note is indexed, all six are listed as skipped.
    let reads = fs.read_paths();
    let six = [AC8_STUB_NOTE, AC8_DATALESS_NOTE, AC8_STUB_PNG, AC8_DATALESS_PNG, AC8_TRASH_STUB, AC8_OBSIDIAN_STUB];
    assert!(!reads.iter().any(|r| six.contains(&r.as_str()) || r.ends_with(".icloud")), "no placeholder is read: {reads:?}");
    assert!(core.object(AC8_DATALESS_NOTE).is_none() && core.object("Pages/Horská chata.md").is_none() && core.object(AC8_STUB_NOTE).is_none(), "neither note is in the index");
    assert_eq!(search_paths(&core, "mech"), BTreeSet::new(), "the dataless note's text isn't searchable");
    let listed: BTreeSet<String> = core.placeholders().into_iter().collect();
    assert_eq!(listed, set(&six), "AC-2's list of skipped files holds all six");
}

