//! Slice NH, part three (NH-3), at the core (L4): Aliases and Source are properties a type can be without.
//! docs/acceptance/note-header.md RA38: AR-07 AC-14, FR-TYP-08 AC-21 (existing vaults; T1), AC-22 (a type without them: the
//! notes, the query, the switcher, backlinks), AC-23 (new types, new vaults), FR-TYP-04 AC-11 (no value anywhere: the type
//! file only), AC-12 (built-in types, also without a file), AC-13, AC-14, FR-TYP-06 AC-6 (Task).
//! Interface: docs/contracts/note-header.md §3.1…§3.5 (`tegg_schema::{OPTIONAL_KEYS, optional_state}`), ms3-shell.md §14.2.
//! The job that also edits notes is crates/tegg-jobs/tests/ac_optional_props.rs. Written from the criteria and the contract
//! only (D-61). Every vault is a temporary copy; `existing` overlays
//! `new-empty/`, the built-in files without a `removed` line; a new vault's files are `new-vault/`. Bytes, mtime and inode
//! are compared.
//! Reading (reported): a saved query whose chosen types don't all have Source is left open; it keeps working at least when
//! every chosen type has it, and over all types.

mod common;
mod queries_setup;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

use common::{repo_root, sandbox, snapshot, write_raw, Entry, Sandbox};
use serde_json::json;
use tegg_core::queries_q::{BrokenReason, Op, QuerySource};
use tegg_core::{Core, CoreError, CoreOptions, FileVersion, TypeInfo};
use tegg_schema::{optional_state, AttrChange, AttrDef, AttrType, OptionalState, RuleError, SchemaError, TypeOp, OPTIONAL_KEYS};
use tegg_vault::{Vault, VaultKind};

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

const PROJEKT_YML: &str = ".tegg/types/projekt.yml";
const ROZPOCET: &str = "Projekty/Rozpočet 2027.md";
/// Written at runtime: a Projekt with a value for both.
const CESTA: &str = "Projekty/Cesta na Šumavu.md";
const CESTA_TEXT: &str = "---\nid: 01JB0T0000000000000000N301\ntype: projekt\ntitle: Cesta na Šumavu\naliases: [Alfa]\nstav: Běží\nsource: \"[[2026-10-07 Porada]]\"\ncreated: 2026-10-01T08:00:00+02:00\nmodified: 2026-10-01T08:00:00+02:00\n---\nTrasa přes Kvildu.\n";
const PORADA: &str = "Schůzky/2026-10-07 Porada.md";
const SYSTEM: [&str; 7] = ["page", "task", "quick-note", "daily-note", "tag", "image", "pdf"];
const PREVIEW: &str = "preview: [stav, období]\n";

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}
fn no_removed(text: &str) -> String {
    text.split_inclusive('\n').filter(|l| !l.starts_with("removed:")).collect()
}
/// `types/` and the system types as an existing vault has them.
fn existing(sb: &Sandbox) -> PathBuf {
    let root = sb.base.join("Trezor");
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join("types"), &root);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"));
    root
}
fn open(root: &Path, sb: &Sandbox) -> Core {
    let core = ok!(Core::open(root, &sb.dirs, CoreOptions { watch: false, sync: None }), "Core::open");
    assert!(core.wait_idle(Duration::from_secs(60)), "indexing did not become idle within 60 s");
    core
}
fn read(root: &Path, rel: &str) -> String {
    std::fs::read_to_string(root.join(rel)).unwrap_or_default()
}
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let keys: BTreeSet<&String> = a.keys().chain(b.keys()).collect();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k)).map(|k| tegg_format::nfc(k)).collect()
}
fn get(core: &Core, key: &str) -> TypeInfo {
    match core.type_get(key) {
        Some(t) => t,
        None => {
            assert!(false, "type_get({key:?}) returned None");
            unreachable!()
        }
    }
}
fn base(core: &Core, key: &str) -> Option<FileVersion> {
    get(core, key).version
}
fn swap(text: &str, from: &str, to: &str) -> String {
    assert!(text.contains(from), "fixture no longer contains {from:?}");
    text.replacen(from, to, 1)
}
fn states(core: &Core, key: &str) -> [OptionalState; 2] {
    let d = get(core, key).def;
    [optional_state(&d, "aliases"), optional_state(&d, "source")]
}
fn attr(key: &str, name: &str, t: AttrType) -> AttrDef {
    AttrDef { key: key.into(), name: name.into(), r#type: t, default: None, required: false, options: vec![], to: None, multiple: false, description: None, built_in: false, icon: None }
}
fn remove(k: &str) -> TypeOp {
    TypeOp::RemoveAttribute(k.into())
}
/// Projekt without both, before the core opens.
fn projekt_without(root: &Path) -> String {
    let t = swap(&read(root, PROJEKT_YML), PREVIEW, &format!("{PREVIEW}removed: [aliases, source]\n"));
    write_raw(root, PROJEKT_YML, t.as_bytes());
    t
}
const BOTH: [OptionalState; 2] = [OptionalState::Implicit, OptionalState::Implicit];
const NONE: [OptionalState; 2] = [OptionalState::Absent, OptionalState::Absent];

// ------------------------------------------------------------------------------------------------ AR-07 AC-14

#[test]
fn ar_07_ac14_removed_in_the_type_file() {
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    let orig = swap(&read(&root, PROJEKT_YML), PREVIEW, &format!("{PREVIEW}# Ručně.\nremoved: [source, místo]\nbarva-pro-mě: modrá\n"));
    write_raw(&root, PROJEKT_YML, orig.as_bytes());
    let before = snapshot(&root);
    let core = open(&root, &sb);
    assert_eq!(states(&core, "projekt"), [OptionalState::Implicit, OptionalState::Absent], "`removed: [source, místo]`: Source only");
    let _ = ok!(core.type_patch("projekt", base(&core, "projekt").as_ref(), &[TypeOp::AddAttribute(attr("source", "Source", AttrType::Text))]), "add Source");
    let added = read(&root, PROJEKT_YML);
    assert_eq!(added, format!("{}  - key: source\n    name: Source\n    type: text\n", swap(&orig, "removed: [source, místo]\n", "removed: [místo]\n")), "the item, and the key out of `removed`; the comment, the unknown key and `místo` stay");
    assert_eq!(states(&core, "projekt"), [OptionalState::Implicit, OptionalState::Item]);
    let _ = ok!(core.type_patch("projekt", base(&core, "projekt").as_ref(), &[remove("source")]), "remove Source");
    let again = read(&root, PROJEKT_YML);
    assert_eq!(no_removed(&again), no_removed(&orig), "the item goes; nothing else changes");
    assert_eq!(get(&core, "projekt").def.removed.into_iter().collect::<BTreeSet<_>>(), ["místo", "source"].iter().map(|s| s.to_string()).collect(), "`místo` stays");
    assert_eq!(changed(&before, &snapshot(&root)), vec![PROJEKT_YML.to_string()], "no note is written");
}

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-21

#[test]
fn fr_typ_08_ac21_existing_vaults_keep_both() {
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    let before = snapshot(&root);
    let core = open(&root, &sb);
    for t in core.types() {
        if !t.invalid {
            assert_eq!(states(&core, &t.key), BOTH, "{}: both", t.key);
        }
        let _ = (core.type_rows(&t.key), core.type_usage(&t.key));
    }
    for p in [CESTA, ROZPOCET, PORADA, "Pages/Obyčejná stránka.md", "Tasks/Zavolat Janě.md"] {
        let (bytes, _) = ok!(core.read_note(p, std::time::SystemTime::now()), format!("read {p}"));
        assert_eq!(String::from_utf8_lossy(&bytes), read(&root, p), "{p} as on disk");
    }
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "opening the vault, its notes, type pages and settings writes nothing (bytes, mtime, inode)");
}

#[test]
fn fr_typ_08_ac21_a_missing_page_yml_has_both_and_is_created_without_removed() {
    for k in SYSTEM {
        let sb = sandbox();
        let root = existing(&sb);
        let rel = format!(".tegg/types/{k}.yml");
        let old = read(&root, &rel);
        std::fs::remove_file(root.join(&rel)).expect("setup: delete the type file");
        let before = snapshot(&root);
        let core = open(&root, &sb);
        let t = get(&core, k);
        assert_eq!((t.exists, t.version.is_none()), (false, true), "{k}: no file");
        assert_eq!(states(&core, k), BOTH, "{k}: both, although a new vault's file removes them");
        assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "{k}: nothing is written");
        // Any later write that creates it: no `removed` line.
        let _ = ok!(core.type_patch(k, None, &[TypeOp::SetColor("pink".into())]), format!("{k}: first change"));
        let color = old.lines().find(|l| l.starts_with("color:")).map(|l| format!("{l}\n")).unwrap_or_default();
        assert_eq!(read(&root, &rel), swap(&old, &color, "color: pink\n"), "{k}: the built-in file without a `removed` line, with the one change");
        assert_eq!(states(&core, k), BOTH, "{k}: still both");
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-22

#[test]
fn fr_typ_08_ac22_a_type_without_aliases_and_source() {
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    projekt_without(&root);
    let before = snapshot(&root);
    let core = open(&root, &sb);
    assert_eq!(states(&core, "projekt"), NONE, "Projekt has neither");
    assert_eq!(states(&core, "schůzka"), BOTH, "another type keeps both");
    // The switcher and backlinks never depend on the type.
    let found: Vec<(Option<String>, Option<String>)> = core.switcher("Alfa", 10).into_iter().filter(|i| i.path.is_some()).map(|i| (i.path.map(|p| tegg_format::nfc(&p)), i.matched_alias)).collect();
    assert_eq!(found, vec![(Some(CESTA.to_string()), Some("Alfa".to_string()))], "the switcher finds it by its alias");
    assert!(core.backlinks(PORADA).iter().any(|p| tegg_format::nfc(p) == CESTA), "`source:` still gives Porada a backlink");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "opening writes nothing");
    // An edit of the body keeps both lines.
    let (_, v) = ok!(core.read_note(CESTA, std::time::SystemTime::now()), "read Cesta");
    let edited = CESTA_TEXT.replace("Trasa přes Kvildu.\n", "Trasa přes Kvildu a Modravu.\n");
    ok!(core.write_note(CESTA, edited.as_bytes(), Some(&v)), "the body edit");
    assert_eq!(read(&root, CESTA), edited, "only the body changed");
}

#[test]
fn fr_typ_08_ac22_a_query_offers_source_like_a_regular_property() {
    use queries_setup as q;
    let source = |types: &[&str], host: &str, core: &Core| {
        let r = core.query_run(QuerySource::Def { def: q::def(types, vec![q::f("source", Op::LinksTo, json!("this"))]), name: None }, Some(host), &q::env());
        let broken: Vec<(BrokenReason, String, Option<String>)> = r.broken.iter().map(|b| (b.reason, b.key.clone(), b.r#type.clone())).collect();
        (q::path_set(&r), broken)
    };
    let removed = |root: &Path, key: &str| {
        let rel = format!(".tegg/types/{key}.yml");
        let t = no_removed(&read(root, &rel));
        let preview = t.lines().find(|l| l.starts_with("preview:")).map(|l| format!("{l}\n")).unwrap_or_default();
        write_raw(root, &rel, swap(&t, &preview, &format!("{preview}removed: [source]\n")).as_bytes());
    };
    let sb = sandbox();
    let root = q::vault(&sb);
    let core = q::open(&root, &sb.dirs);
    assert_eq!(source(&["task"], q::P14, &core), (q::set(&[q::T6]), vec![]), "Task with Source: the filter counts");
    drop(core);
    removed(&root, "task");
    let dirs = common::fresh_dirs(&sb, "druhy");
    let core = q::open(&root, &dirs);
    assert_eq!(source(&["task"], q::P14, &core).1, vec![(BrokenReason::NotAttribute, "source".to_string(), Some("task".to_string()))], "Task without Source: not a property of the type");
}

#[test]
fn fr_typ_08_ac22_a_saved_query_over_several_types_keeps_its_source_filter() {
    use queries_setup as q;
    // Not offered over several types any more (D-3313), but a file that has it works as before and isn't rewritten.
    let file = |title: &str, types: &str| {
        (
            format!(".tegg/queries/{title}.yml"),
            format!("# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › {title}.\nversion: 1\ntitle: {title}\ntypes: [{types}]\nmatch: all\nfilters:\n  - source: {{ links_to: this }}\nsort: {{ by: title, order: asc }}\nlimit: 50\nview: table\ncolumns: [type, source]\ncreated: 2026-11-01T09:00:00+01:00\nmodified: 2026-11-01T09:00:00+01:00\n"),
        )
    };
    let sb = sandbox();
    let root = q::vault(&sb);
    for (title, types) in [("Ze schůzky, dva typy", "projekt, task"), ("Ze schůzky, všechny typy", "")] {
        let (rel, text) = file(title, types);
        write_raw(&root, &rel, text.as_bytes());
    }
    // A type without Source: a query over all types still has its filter.
    let osoba = read(&root, ".tegg/types/osoba.yml");
    let preview = osoba.lines().find(|l| l.starts_with("preview:")).map(|l| format!("{l}\n")).unwrap_or_default();
    write_raw(&root, ".tegg/types/osoba.yml", swap(&osoba, &preview, &format!("{preview}removed: [aliases, source]\n")).as_bytes());
    let before = snapshot(&root);
    let core = q::open(&root, &sb.dirs);
    assert_eq!(states(&core, "osoba"), NONE, "setup: Osoba has neither");
    for title in ["Ze schůzky, dva typy", "Ze schůzky, všechny typy"] {
        for (host, want) in [(q::P7, q::set(&[q::T1, q::T3, q::T4, q::T5])), (q::P14, q::set(&[q::T6]))] {
            let r = core.query_run(QuerySource::Saved(title.to_string()), Some(host), &q::env());
            let broken: Vec<String> = r.broken.iter().map(|b| b.key.clone()).collect();
            assert_eq!((q::path_set(&r), broken), (want, vec![]), "{title} on {host}");
        }
    }
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "nothing is written");
}

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-23

#[test]
fn fr_typ_08_ac23_new_types_start_without_them() {
    let sb = sandbox();
    let root = existing(&sb);
    let core = open(&root, &sb);
    let created = ok!(core.type_create("Čajovna", "Čajovny"), "type_create");
    assert_eq!([optional_state(&created.def, "aliases"), optional_state(&created.def, "source")], NONE, "a new type has neither");
    let text = read(&root, ".tegg/types/čajovna.yml");
    assert!(text.ends_with("\npreview: []\nremoved: [aliases, source]\nattributes: []\n"), "its file: {text}");

    let parent = sb.base.join("Trezory");
    std::fs::create_dir_all(&parent).expect("setup: parent");
    for (name, kind, types) in [
        ("Prázdný trezor", VaultKind::Empty, SYSTEM.to_vec()),
        ("Startovní trezor", VaultKind::Starter(tegg_schema::STARTER_FILES), [&SYSTEM[..], &["book", "idea", "meeting", "person", "project", "reading-note", "trip"]].concat()),
    ] {
        ok!(Vault::create(&parent, name, kind, &sb.dirs), format!("create {name}"));
        for k in types {
            let rel = format!(".tegg/types/{k}.yml");
            let from = if SYSTEM.contains(&k) { "new-vault" } else { "new-starter" };
            let t = read(&parent.join(name), &rel);
            assert_eq!(t, read(&repo_root().join("tests/fixtures/vaults").join(from), &rel), "{name}: {k}.yml is {from}'s");
            let want = if k == "task" { "removed: [aliases]" } else { "removed: [aliases, source]" };
            assert_eq!(t.lines().filter(|l| l.starts_with("removed:")).collect::<Vec<_>>(), vec![want], "{name}: {k}.yml");
        }
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-11…AC-14, FR-TYP-06 AC-6

#[test]
fn fr_typ_04_ac11_without_a_value_only_the_type_file_changes() {
    for o in OPTIONAL_KEYS {
        let sb = sandbox();
        let root = existing(&sb);
        let orig = swap(&read(&root, PROJEKT_YML), PREVIEW, "preview: [stav, source]\ncard: [body, source, aliases, stav]\nhidden: [aliases, source, web]\ncolumns: [aliases, source, stav]\n");
        write_raw(&root, PROJEKT_YML, orig.as_bytes());
        let before = snapshot(&root);
        let core = open(&root, &sb);
        assert_eq!(core.type_usage("projekt").values.get(o).copied(), Some(0), "{o}: counted like any property, no Projekt has a value");
        let _ = ok!(core.type_patch("projekt", base(&core, "projekt").as_ref(), &[remove(o)]), format!("remove {o}"));
        let want = if o == "source" {
            "preview: [stav]\ncard: [body, aliases, stav]\nhidden: [aliases, web]\nremoved: [source]\ncolumns: [aliases, stav]\n"
        } else {
            "preview: [stav, source]\ncard: [body, source, stav]\nhidden: [source, web]\nremoved: [aliases]\ncolumns: [source, stav]\n"
        };
        assert_eq!(read(&root, PROJEKT_YML), swap(&orig, "preview: [stav, source]\ncard: [body, source, aliases, stav]\nhidden: [aliases, source, web]\ncolumns: [aliases, source, stav]\n", want), "{o}: in one write");
        assert_eq!(changed(&before, &snapshot(&root)), vec![PROJEKT_YML.to_string()], "{o}: only the type file");
    }
}

#[test]
fn fr_typ_04_ac11_the_usage_counts_values_of_both() {
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    let core = open(&root, &sb);
    let u = core.type_usage("projekt");
    assert_eq!((u.values.get("aliases").copied(), u.values.get("source").copied()), (Some(1), Some(1)), "Cesta na Šumavu has a value for each (the dialog's count)");
}

#[test]
fn fr_typ_04_ac12_removing_on_built_in_types() {
    for k in ["page", "quick-note", "daily-note", "tag", "image", "pdf"] {
        for missing in [false, true] {
            let sb = sandbox();
            let root = existing(&sb);
            let rel = format!(".tegg/types/{k}.yml");
            let old = read(&root, &rel);
            if missing {
                std::fs::remove_file(root.join(&rel)).expect("setup: delete the type file");
            }
            let before = snapshot(&root);
            let core = open(&root, &sb);
            let preview = old.lines().find(|l| l.starts_with("preview:")).map(|l| format!("{l}\n")).unwrap_or_default();
            let _ = ok!(core.type_patch(k, base(&core, k).as_ref(), &[remove("source")]), format!("{k} (file missing: {missing}): remove Source"));
            let want = swap(&old, &preview, &format!("{preview}removed: [source]\n"));
            assert_eq!(read(&root, &rel), want, "{k} (file missing: {missing}): that one difference, no `aliases` entry");
            let others: Vec<String> = get(&core, k).def.attributes.into_iter().map(|a| a.key).collect();
            for a in others {
                let r = core.type_patch(k, base(&core, k).as_ref(), &[remove(&a)]);
                assert!(matches!(r, Err(CoreError::Schema(SchemaError::BuiltInChanged))), "{k}: its built-in {a} stays: {r:?}");
            }
            assert_eq!(read(&root, &rel), want, "{k}: the refusals write nothing");
            assert_eq!(changed(&before, &snapshot(&root)), vec![rel.clone()], "{k}: only its file");
        }
    }
}

#[test]
fn fr_typ_04_ac13_adding_aliases_or_source_again() {
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    let orig = projekt_without(&root);
    let before = snapshot(&root);
    let core = open(&root, &sb);
    let _ = ok!(core.type_patch("projekt", base(&core, "projekt").as_ref(), &[TypeOp::AddAttribute(attr("source", "Source", AttrType::Text))]), "add Source");
    let want = format!("{}  - key: source\n    name: Source\n    type: text\n", swap(&orig, "removed: [aliases, source]\n", "removed: [aliases]\n"));
    assert_eq!(read(&root, PROJEKT_YML), want, "one type-file write");
    assert_eq!(changed(&before, &snapshot(&root)), vec![PROJEKT_YML.to_string()], "no note is written");
    for k in ["source", "tags", "review"] {
        let r = core.type_patch("projekt", base(&core, "projekt").as_ref(), &[TypeOp::AddAttribute(attr(k, k, AttrType::Text))]);
        let refused = match (&r, k) {
            (Err(CoreError::Schema(SchemaError::Rule(RuleError::AttrKeyTaken))), "source") => true,
            (Err(CoreError::Schema(SchemaError::Rule(RuleError::ReservedKey { key }))), k) => key == k && k != "source",
            _ => false,
        };
        assert!(refused, "{k}: refused, as a key in use (source) or a reserved one: {r:?}");
    }
    assert_eq!(read(&root, PROJEKT_YML), want, "the refusals write nothing");
}

#[test]
fn fr_typ_04_ac14_aliases_and_source_are_regular_properties() {
    let upd = |c: AttrChange| TypeOp::UpdateAttribute { key: "source".into(), change: c };
    let sb = sandbox();
    let root = existing(&sb);
    write_raw(&root, CESTA, CESTA_TEXT.as_bytes());
    let orig = read(&root, PROJEKT_YML);
    let before = snapshot(&root);
    let core = open(&root, &sb);
    let steps: Vec<(&str, TypeOp, String)> = vec![
        ("rename", upd(AttrChange { name: Some("Zdroj".into()), ..Default::default() }), format!("{orig}  - key: source\n    name: Zdroj\n    type: text\n")),
        ("icon", TypeOp::SetAttributeIcon { key: "source".into(), icon: Some("book-open".into()) }, format!("{orig}  - key: source\n    name: Zdroj\n    type: text\n    icon: book-open\n")),
        (
            "description",
            upd(AttrChange { description: Some(Some("Odkud to je".into())), ..Default::default() }),
            format!("{orig}  - key: source\n    name: Zdroj\n    type: text\n    icon: book-open\n    description: Odkud to je\n"),
        ),
        (
            "to the top",
            TypeOp::MoveAttribute { key: "source".into(), to: 0 },
            swap(&orig, "attributes:\n", "attributes:\n  - key: source\n    name: Zdroj\n    type: text\n    icon: book-open\n    description: Odkud to je\n"),
        ),
    ];
    for (what, op, want) in steps {
        let _ = ok!(core.type_patch("projekt", base(&core, "projekt").as_ref(), &[op]), what);
        assert_eq!(read(&root, PROJEKT_YML), want, "{what}");
        assert_eq!(changed(&before, &snapshot(&root)), vec![PROJEKT_YML.to_string()], "{what}: only the type file");
    }
    assert!(core.backlinks(PORADA).iter().any(|p| tegg_format::nfc(p) == CESTA), "the key stays `source`: Porada keeps its backlink");
}

#[test]
fn fr_typ_06_ac6_source_can_be_removed_from_task() {
    let sb = sandbox();
    let root = existing(&sb);
    let old = read(&root, ".tegg/types/task.yml");
    let before = snapshot(&root);
    let core = open(&root, &sb);
    let _ = ok!(core.type_patch("task", base(&core, "task").as_ref(), &[remove("source")]), "remove Source from Task");
    let preview = "preview: [status, priority, due]\n";
    let want = swap(&old, preview, &format!("{preview}removed: [source]\n"));
    assert_eq!(read(&root, ".tegg/types/task.yml"), want);
    for k in ["status", "priority", "due", "completed", "recurrence"] {
        let r = core.type_patch("task", base(&core, "task").as_ref(), &[remove(k)]);
        assert!(matches!(r, Err(CoreError::Schema(SchemaError::BuiltInChanged))), "{k} stays: {r:?}");
    }
    assert_eq!(read(&root, ".tegg/types/task.yml"), want, "the refusals write nothing");
    assert_eq!(changed(&before, &snapshot(&root)), vec![".tegg/types/task.yml".to_string()], "only task.yml");
    assert_eq!(states(&core, "task"), [OptionalState::Implicit, OptionalState::Absent]);
}
