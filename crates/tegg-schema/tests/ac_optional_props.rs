//! Slice NH, part three (NH-3), `tegg-schema` (L1 for the YAML): Aliases and Source are properties a type can be without.
//! docs/acceptance/note-header.md RA38: AR-07 AC-14 (`removed:` in the type file), FR-TYP-08 AC-21 (`builtin`), AC-22 (a
//! type without them), AC-23 (new types and the new vault's files), FR-TYP-04 AC-11 (the type-file half of a removal),
//! AC-12 (built-in types), AC-13 (adding again), AC-14 (like any property), FR-TYP-06 AC-6 (Task).
//! Interface: docs/contracts/note-header.md §3.1, §3.2, §3.5. Written from the criteria and the contract only (D-61).
//! Fixtures are read-only and nothing is written to disk. `new-empty/` holds the built-in files (a missing file, an
//! existing vault), `new-vault/` a new vault's.
//! Readings (reported): a newly removed key's place inside `removed` isn't specified, so two entries are compared as a set.

use std::collections::BTreeSet;
use std::path::PathBuf;

use tegg_schema::*;

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn read(rel: &str) -> String {
    std::fs::read_to_string(repo().join(rel)).unwrap_or_else(|e| panic!("setup: read {rel}: {e}"))
}
fn ty(key: &str) -> String {
    read(&format!("tests/fixtures/vaults/types/.tegg/types/{key}.yml"))
}
fn clanek() -> String {
    read("tests/fixtures/vaults/cards/.tegg/types/článek.yml")
}
fn no_removed(text: &str) -> String {
    text.split_inclusive('\n').filter(|l| !l.starts_with("removed:")).collect()
}
/// A system type's file as a vault made before NH-3 has it.
fn old_sys(key: &str) -> String {
    read(&format!("tests/fixtures/vaults/new-empty/.tegg/types/{key}.yml"))
}

const SYSTEM: [(&str, &str, &str); 7] = [
    ("page", "Page", "Pages"),
    ("task", "Task", "Tasks"),
    ("quick-note", "Quick Note", "Quick Notes"),
    ("daily-note", "Daily Note", "Daily"),
    ("tag", "Tag", "Tags"),
    ("image", "Image", "Images"),
    ("pdf", "PDF", "PDFs"),
];
const USER: [(&str, &str, &str); 4] = [("schůzka", "Schůzka", "Schůzky"), ("osoba", "Osoba", "Osoby"), ("projekt", "Projekt", "Projekty"), ("článek", "Článek", "Články")];

fn do_patch(key: &str, text: &str, ops: Vec<TypeOp>) -> Result<Option<String>, SchemaError> {
    let others: Vec<TypeNames> = SYSTEM.iter().chain(USER.iter()).map(|(k, n, f)| TypeNames { key: k, name: n, folder: f, is_self: *k == key }).collect();
    patch(key, text, &ops, &PatchContext { others: &others })
}
/// `text` with the first occurrence of `from` replaced by `to`; the test fails if `from` isn't there (fixture drift).
fn swap(text: &str, from: &str, to: &str) -> String {
    assert!(text.contains(from), "fixture no longer contains {from:?}");
    text.replacen(from, to, 1)
}
fn attr(key: &str, name: &str, t: AttrType, multiple: bool) -> AttrDef {
    AttrDef { key: key.into(), name: name.into(), r#type: t, default: None, required: false, options: vec![], to: None, multiple, description: None, built_in: false, icon: None }
}
fn remove(k: &str) -> TypeOp {
    TypeOp::RemoveAttribute(k.into())
}
fn states(key: &str, text: &str) -> [String; 2] {
    let def = parse(key, text).def;
    [format!("{:?}", optional_state(&def, "aliases")), format!("{:?}", optional_state(&def, "source"))]
}
/// The effective attributes' keys, in order.
fn keys(key: &str, text: &str) -> Vec<String> {
    effective_attributes(&parse(key, text).def).into_iter().map(|a| a.key).collect()
}
fn list(v: &[&str]) -> Vec<String> {
    v.iter().map(|s| s.to_string()).collect()
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|s| s.to_string()).collect()
}
fn removed_line(text: &str) -> Option<String> {
    text.lines().find(|l| l.starts_with("removed:")).map(String::from)
}

/// Projekt with a `removed` line after `preview` (it has neither `card` nor `hidden`).
fn projekt(removed: &str) -> String {
    swap(&ty("projekt"), "preview: [stav, období]\n", &format!("preview: [stav, období]\n{removed}"))
}
const PROJEKT_KEYS: [&str; 7] = ["stav", "období", "rozpočet", "aktivní", "oblasti", "web", "poznámka"];
const SOURCE_ITEM: &str = "  - key: source\n    name: Source\n    type: text\n";
const ALIASES_ITEM: &str = "  - key: aliases\n    name: Aliases\n    type: text\n    multiple: true\n";
const IMPLICIT: &str = "Implicit";
const ABSENT: &str = "Absent";
const ITEM: &str = "Item";

// ------------------------------------------------------------------------------------------------ AR-07 AC-14: reading

#[test]
fn ar_07_ac14_removed_in_the_type_file() {
    assert_eq!(OPTIONAL_KEYS, ["aliases", "source"], "the two optional properties");
    let with = |extra: &[&str]| {
        let mut v = list(&PROJEKT_KEYS);
        v.extend(list(extra));
        v
    };
    let cases: [(&str, [&str; 2], &[&str], &[&str]); 9] = [
        ("", [IMPLICIT, IMPLICIT], &["aliases", "source"], &[]),
        ("removed: [source]\n", [IMPLICIT, ABSENT], &["aliases"], &["source"]),
        ("removed: [aliases]\n", [ABSENT, IMPLICIT], &["source"], &["aliases"]),
        ("removed: [aliases, source]\n", [ABSENT, ABSENT], &[], &["aliases", "source"]),
        ("removed: source\n", [IMPLICIT, IMPLICIT], &["aliases", "source"], &[]),
        ("removed: {a: b}\n", [IMPLICIT, IMPLICIT], &["aliases", "source"], &[]),
        ("removed: []\n", [IMPLICIT, IMPLICIT], &["aliases", "source"], &[]),
        ("removed:\n", [IMPLICIT, IMPLICIT], &["aliases", "source"], &[]),
        ("removed: [source, místo, stav]\n", [IMPLICIT, ABSENT], &["aliases"], &["source", "místo", "stav"]),
    ];
    for (line, want, extra, removed) in cases {
        let text = projekt(line);
        let p = parse("projekt", &text);
        assert_eq!(p.readability, Readability::Ok, "{line:?}: the file is readable");
        assert_eq!(p.def.removed, list(removed), "{line:?}: the entries as read");
        assert_eq!(states("projekt", &text), want.map(String::from), "{line:?}: [aliases, source]");
        assert_eq!(keys("projekt", &text), with(extra), "{line:?}: the items, then the implicit ones, Aliases first; `stav` isn't removable this way");
    }
    let both = effective_attributes(&parse("projekt", &ty("projekt")).def);
    assert_eq!(both[7], attr("aliases", "Aliases", AttrType::Text, true), "the implicit Aliases: a list of names, not built in");
    assert_eq!(both[8], attr("source", "Source", AttrType::Text, false), "the implicit Source: Text, not built in");
    assert_eq!(CURRENT_VERSION, 1, "the version stays 1");
}

#[test]
fn ar_07_ac14_an_item_wins_over_removed() {
    let item = "  - key: source\n    name: Zdroj\n    type: url\n";
    for line in ["", "removed: [source]\n", "removed: [aliases, source]\n"] {
        let text = swap(&projekt(line), "attributes:\n", &format!("attributes:\n{item}"));
        assert_eq!(states("projekt", &text)[1], ITEM, "{line:?}: the item is the property");
        let first = effective_attributes(&parse("projekt", &text).def).into_iter().next();
        assert_eq!(first, Some(attr("source", "Zdroj", AttrType::Url, false)), "{line:?}: its name, kind and place");
        assert_eq!(keys("projekt", &text).iter().filter(|k| *k == "source").count(), 1, "{line:?}: once");
    }
    let al = format!("{}{ALIASES_ITEM}", ensure_newline(projekt("removed: [aliases]\n")));
    assert_eq!(states("projekt", &al)[0], ITEM, "an `aliases` item wins too");
}
fn ensure_newline(mut t: String) -> String {
    if !t.ends_with('\n') {
        t.push('\n');
    }
    t
}

// ------------------------------------------------------------------------------------------------ AR-07 AC-14: writing

#[test]
fn ar_07_ac14_removing_writes_the_removed_line_only() {
    // After `preview` when the file has no `card` and no `hidden`; after `hidden` when it has one; before `columns`.
    let orig = ty("projekt");
    assert_eq!(do_patch("projekt", &orig, vec![remove("source")]), Ok(Some(projekt("removed: [source]\n"))), "Source");
    assert_eq!(do_patch("projekt", &orig, vec![remove("aliases")]), Ok(Some(projekt("removed: [aliases]\n"))), "Aliases");
    let hidden = projekt("hidden: [web]\ncolumns: [stav, modified]\n");
    assert_eq!(
        do_patch("projekt", &hidden, vec![remove("source")]),
        Ok(Some(projekt("hidden: [web]\nremoved: [source]\ncolumns: [stav, modified]\n"))),
        "right after `hidden`, before `columns`"
    );
    // A comment and an unknown key stay (Osoba has both).
    let osoba = ty("osoba");
    assert!(osoba.contains("poznámka-pro-mě") && osoba.contains("\n#"), "setup: Osoba has a comment and an unknown key");
    assert_eq!(do_patch("osoba", &osoba, vec![remove("source")]), Ok(Some(swap(&osoba, "preview: [firma]\n", "preview: [firma]\nremoved: [source]\n"))), "Osoba");
    // Nothing to do for a removed one, and other reserved keys aren't properties to remove.
    assert_eq!(do_patch("projekt", &projekt("removed: [source]\n"), vec![remove("source")]), Ok(None), "an absent one: no change, no write");
}

#[test]
fn ar_07_ac14_removing_one_with_an_item_drops_the_item() {
    let item = "  - key: source\n    name: Zdroj\n    type: url\n";
    let text = swap(&ty("projekt"), "attributes:\n", &format!("attributes:\n{item}"));
    assert_eq!(do_patch("projekt", &text, vec![remove("source")]), Ok(Some(projekt("removed: [source]\n"))), "the item goes, the key is in `removed`");
    // The item wins over `removed`; removing it leaves the one entry.
    let named = swap(&projekt("removed: [source]\n"), "attributes:\n", &format!("attributes:\n{item}"));
    assert_eq!(do_patch("projekt", &named, vec![remove("source")]), Ok(Some(projekt("removed: [source]\n"))), "named already: no second entry");
}

#[test]
fn ar_07_ac14_removing_and_adding_both() {
    let one = do_patch("projekt", &ty("projekt"), vec![remove("source")]).ok().flatten().unwrap_or_default();
    let two = do_patch("projekt", &one, vec![remove("aliases")]).ok().flatten().unwrap_or_default();
    assert_eq!(no_removed(&two), no_removed(&ty("projekt")), "nothing but the `removed` line");
    assert_eq!(parse("projekt", &two).def.removed.into_iter().collect::<BTreeSet<_>>(), set(&["aliases", "source"]), "both entries");
    assert_eq!(removed_line(&two).map(|l| l.len()), Some("removed: [aliases, source]".len()), "one flow list, each entry once: {:?}", removed_line(&two));
    // Adding takes one key out; the line goes with its last entry.
    let text = ensure_newline(projekt("removed: [aliases, source]\n"));
    let added = do_patch("projekt", &text, vec![TypeOp::AddAttribute(attr("source", "Source", AttrType::Text, false))]);
    let want = format!("{}{SOURCE_ITEM}", ensure_newline(projekt("removed: [aliases]\n")));
    assert_eq!(added, Ok(Some(want.clone())), "Source added: its item, and `removed: [aliases]`");
    let both = do_patch("projekt", &want, vec![TypeOp::AddAttribute(attr("aliases", "Aliases", AttrType::Text, true))]);
    assert_eq!(both, Ok(Some(format!("{}{SOURCE_ITEM}{ALIASES_ITEM}", ensure_newline(ty("projekt"))))), "then Aliases: no `removed` line");
}

#[test]
fn ar_07_ac14_other_entries_of_removed_are_kept() {
    let text = ensure_newline(projekt("removed: [source, místo]\n"));
    let added = do_patch("projekt", &text, vec![TypeOp::AddAttribute(attr("source", "Source", AttrType::Text, false))]);
    assert_eq!(added, Ok(Some(format!("{}{SOURCE_ITEM}", ensure_newline(projekt("removed: [místo]\n"))))), "adding Source keeps `místo`");
    let gone = do_patch("projekt", &text, vec![remove("aliases")]).ok().flatten().unwrap_or_default();
    assert_eq!(parse("projekt", &gone).def.removed.into_iter().collect::<BTreeSet<_>>(), set(&["aliases", "místo", "source"]), "removing Aliases keeps `místo` and `source`");
    assert_eq!(no_removed(&gone), no_removed(&text), "no other line changes");
    let again = do_patch("projekt", &added.ok().flatten().unwrap_or_default(), vec![remove("source")]).ok().flatten().unwrap_or_default();
    assert_eq!(parse("projekt", &again).def.removed.into_iter().collect::<BTreeSet<_>>(), set(&["místo", "source"]), "removing it again keeps `místo`");
    assert_eq!(no_removed(&again), no_removed(&text), "and drops the item");
}

#[test]
fn ar_07_ac14_a_malformed_removed_is_replaced_on_removal() {
    for bad in ["removed: source\n", "removed: {a: b}\n", "removed:\n  a: b\n", "removed: 3\n", "removed: []\n"] {
        let text = projekt(bad);
        for o in OPTIONAL_KEYS {
            assert_eq!(do_patch("projekt", &text, vec![remove(o)]), Ok(Some(projekt(&format!("removed: [{o}]\n")))), "{bad:?}, removing {o}: the list in its place, nothing else");
            assert_eq!(do_patch("projekt", &text, vec![TypeOp::AddAttribute(attr(o, o, AttrType::Text, false))]), Err(SchemaError::Rule(RuleError::AttrKeyTaken)), "{bad:?} removes nothing: {o} is in use");
        }
        let other = do_patch("projekt", &text, vec![TypeOp::SetColor("pink".into())]);
        assert_eq!(other, Ok(Some(swap(&text, "color: orange\n", "color: pink\n"))), "{bad:?} stays through another change");
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-14, AR-07 AC-14: the first change

#[test]
fn fr_typ_04_ac14_aliases_and_source_are_regular_properties() {
    let base = ensure_newline(ty("projekt"));
    let upd = |k: &str, c: AttrChange| TypeOp::UpdateAttribute { key: k.into(), change: c };
    let rows: Vec<(&str, Vec<TypeOp>, &str)> = vec![
        ("rename", vec![upd("source", AttrChange { name: Some("Zdroj".into()), ..Default::default() })], "  - key: source\n    name: Zdroj\n    type: text\n"),
        ("icon", vec![TypeOp::SetAttributeIcon { key: "source".into(), icon: Some("book-open".into()) }], "  - key: source\n    name: Source\n    type: text\n    icon: book-open\n"),
        ("description", vec![upd("source", AttrChange { description: Some(Some("Odkud to je".into())), ..Default::default() })], "  - key: source\n    name: Source\n    type: text\n    description: Odkud to je\n"),
        ("rename Aliases", vec![upd("aliases", AttrChange { name: Some("Přezdívky".into()), ..Default::default() })], "  - key: aliases\n    name: Přezdívky\n    type: text\n    multiple: true\n"),
    ];
    for (what, ops, item) in rows {
        assert_eq!(do_patch("projekt", &base, ops), Ok(Some(format!("{base}{item}"))), "{what}: the item is written, and nothing else");
    }
    // Its place: above every other property.
    let moved = do_patch("projekt", &base, vec![TypeOp::MoveAttribute { key: "source".into(), to: 0 }]);
    let want = swap(&base, "attributes:\n", &format!("attributes:\n{SOURCE_ITEM}"));
    assert_eq!(moved, Ok(Some(want.clone())), "moved to the top: its item is written there");
    assert_eq!(keys("projekt", &want)[..2], ["source", "stav"], "and it is first");
    assert_eq!(keys("projekt", &want)[8], "aliases", "Aliases stays last, implicit");
    // With no attributes at all.
    let empty = ensure_newline(ty("prázdný"));
    let named = do_patch("prázdný", &empty, vec![upd("source", AttrChange { name: Some("Zdroj".into()), ..Default::default() })]);
    assert_eq!(named, Ok(Some(swap(&empty, "attributes: []\n", "attributes:\n  - key: source\n    name: Zdroj\n    type: text\n"))), "`attributes: []` becomes the list");
    // A second change edits the item in place.
    let first = format!("{base}{SOURCE_ITEM}");
    let second = do_patch("projekt", &first, vec![upd("source", AttrChange { name: Some("Zdroj".into()), ..Default::default() })]);
    assert_eq!(second, Ok(Some(swap(&first, SOURCE_ITEM, "  - key: source\n    name: Zdroj\n    type: text\n"))), "an existing item: only its name");
}

#[test]
fn fr_typ_04_ac14_moving_past_an_implicit_property() {
    // `to` is an index into the effective list: Projekt's 7 items, then Aliases (7) and Source (8).
    let base = ensure_newline(ty("projekt"));
    let poznamka = "  - key: poznámka\n    name: Poznámka\n    type: long-text\n";
    assert!(base.ends_with(poznamka), "setup: Poznámka is Projekt's last item");
    let head = base.strip_suffix(poznamka).unwrap_or_default().to_string();
    let rows: [(&str, &str, usize, String, [&str; 3]); 6] = [
        ("Source above Aliases: Aliases still follows the items", "source", 7, format!("{base}{SOURCE_ITEM}"), ["poznámka", "source", "aliases"]),
        ("Aliases below Source: Source's item too", "aliases", 8, format!("{base}{SOURCE_ITEM}{ALIASES_ITEM}"), ["poznámka", "source", "aliases"]),
        ("Poznámka below Aliases: Aliases's item too", "poznámka", 7, format!("{head}{ALIASES_ITEM}{poznamka}"), ["aliases", "poznámka", "source"]),
        ("Poznámka to the end: both items", "poznámka", 8, format!("{head}{ALIASES_ITEM}{SOURCE_ITEM}{poznamka}"), ["aliases", "source", "poznámka"]),
        ("Source above Poznámka", "source", 6, format!("{head}{SOURCE_ITEM}{poznamka}"), ["source", "poznámka", "aliases"]),
        ("Aliases above Poznámka", "aliases", 6, format!("{head}{ALIASES_ITEM}{poznamka}"), ["aliases", "poznámka", "source"]),
    ];
    for (what, key, to, want, last) in rows {
        assert_eq!(do_patch("projekt", &base, vec![TypeOp::MoveAttribute { key: key.into(), to }]), Ok(Some(want.clone())), "{what}");
        assert_eq!(keys("projekt", &want)[6..], last, "{what}: the order");
    }
}

#[test]
fn fr_typ_04_ac14_they_change_on_built_in_types_too() {
    for (k, _, _) in SYSTEM {
        let text = ensure_newline(old_sys(k));
        let got = do_patch(k, &text, vec![TypeOp::UpdateAttribute { key: "source".into(), change: AttrChange { name: Some("Zdroj".into()), ..Default::default() } }]);
        let item = "  - key: source\n    name: Zdroj\n    type: text\n";
        let want = if text.contains("attributes: []\n") { swap(&text, "attributes: []\n", &format!("attributes:\n{item}")) } else { format!("{text}{item}") };
        assert_eq!(got, Ok(Some(want)), "{k}: Source renamed (they aren't built-in properties, §3.3)");
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-11, AC-12, FR-TYP-06 AC-6: removing

#[test]
fn fr_typ_04_ac11_removing_aliases_or_source() {
    // The lists that name it lose it in the same patch.
    let full = swap(
        &ty("projekt"),
        "preview: [stav, období]\n",
        "preview: [stav, source]\ncard: [body, source, stav, aliases]\nhidden: [source, web, aliases]\ncolumns: [stav, source, aliases, modified]\n",
    );
    assert_eq!(
        do_patch("projekt", &full, vec![remove("source")]),
        Ok(Some(swap(
            &ty("projekt"),
            "preview: [stav, období]\n",
            "preview: [stav]\ncard: [body, stav, aliases]\nhidden: [web, aliases]\nremoved: [source]\ncolumns: [stav, aliases, modified]\n"
        ))),
        "Source leaves preview, card, hidden and columns"
    );
    assert_eq!(
        do_patch("projekt", &full, vec![remove("aliases")]),
        Ok(Some(swap(
            &ty("projekt"),
            "preview: [stav, období]\n",
            "preview: [stav, source]\ncard: [body, source, stav]\nhidden: [source, web]\nremoved: [aliases]\ncolumns: [stav, source, modified]\n"
        ))),
        "Aliases leaves card, hidden and columns"
    );
    // The cards fixture's Článek names `source` in its `card:`.
    let c = clanek();
    let got = do_patch("článek", &c, vec![remove("source")]).ok().flatten().unwrap_or_default();
    assert_eq!(no_removed(&got), swap(&c, "card: [body, rubrika, source, created]\n", "card: [body, rubrika, created]\n"), "Článek's card");
    assert_eq!(removed_line(&got).as_deref(), Some("removed: [source]"));
}

#[test]
fn fr_typ_04_ac12_removing_on_built_in_types() {
    for k in ["page", "quick-note", "daily-note", "tag", "image", "pdf"] {
        let text = old_sys(k);
        let preview = text.lines().find(|l| l.starts_with("preview:")).map(|l| format!("{l}\n")).unwrap_or_default();
        for o in OPTIONAL_KEYS {
            assert_eq!(do_patch(k, &text, vec![remove(o)]), Ok(Some(swap(&text, &preview, &format!("{preview}removed: [{o}]\n")))), "{k}: {o}");
        }
        for a in parse(k, &text).def.attributes {
            assert_eq!(do_patch(k, &text, vec![remove(&a.key)]), Err(SchemaError::BuiltInChanged), "{k}: its built-in {} stays", a.key);
        }
    }
}

#[test]
fn fr_typ_06_ac6_source_can_be_removed_from_task() {
    let task = old_sys("task");
    for o in OPTIONAL_KEYS {
        assert_eq!(do_patch("task", &task, vec![remove(o)]), Ok(Some(swap(&task, "preview: [status, priority, due]\n", &format!("preview: [status, priority, due]\nremoved: [{o}]\n")))), "Task: {o}");
    }
    let built_in: Vec<String> = parse("task", &task).def.attributes.into_iter().map(|a| a.key).collect();
    assert_eq!(built_in, list(&["status", "priority", "due", "completed", "recurrence"]), "setup: Task's own properties");
    for k in built_in {
        assert_eq!(do_patch("task", &task, vec![remove(&k)]), Err(SchemaError::BuiltInChanged), "Task: {k} stays");
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-04 AC-13: adding

#[test]
fn fr_typ_04_ac13_adding_aliases_or_source_again() {
    let none = ensure_newline(projekt("removed: [aliases, source]\n"));
    // Any kind for Source.
    for (t, name) in [(AttrType::Url, "url"), (AttrType::LongText, "long-text"), (AttrType::Date, "date"), (AttrType::Relation, "relation")] {
        let got = do_patch("projekt", &none, vec![TypeOp::AddAttribute(attr("source", "Source", t, false))]);
        assert_eq!(got, Ok(Some(format!("{}  - key: source\n    name: Source\n    type: {name}\n", ensure_newline(projekt("removed: [aliases]\n"))))), "Source as {name}");
    }
    // Aliases is always a list of names.
    for t in [AttrType::Text, AttrType::Number, AttrType::Url] {
        let what = format!("{t:?}");
        let got = do_patch("projekt", &none, vec![TypeOp::AddAttribute(attr("aliases", "Aliases", t, false))]);
        assert_eq!(got, Ok(Some(format!("{}{ALIASES_ITEM}", ensure_newline(projekt("removed: [source]\n"))))), "Aliases asked for as {what}");
    }
    // While the type has it: a key in use, for an implicit one and for an item.
    let item = format!("{}{SOURCE_ITEM}", ensure_newline(ty("projekt")));
    for (what, text) in [("implicit", ty("projekt")), ("item", item)] {
        for o in OPTIONAL_KEYS {
            let got = do_patch("projekt", &text, vec![TypeOp::AddAttribute(attr(o, o, AttrType::Text, false))]);
            assert_eq!(got, Err(SchemaError::Rule(RuleError::AttrKeyTaken)), "{what}: {o} is in use");
            assert_eq!(check_attr_key(o, &parse("projekt", &text).def, &AttrType::Text), Err(RuleError::AttrKeyTaken), "{what}: check_attr_key({o})");
        }
    }
    let def = parse("projekt", &none).def;
    for o in OPTIONAL_KEYS {
        assert_eq!(check_attr_key(o, &def, &AttrType::Text), Ok(()), "absent: {o} is free");
    }
    // Every other reserved key stays refused (types.md FR-TYP-03 AC-2).
    for k in tegg_format::RESERVED_KEYS.iter().filter(|k| !OPTIONAL_KEYS.contains(k)) {
        assert_eq!(check_attr_key(k, &def, &AttrType::Text), Err(RuleError::ReservedKey { key: k.to_string() }), "{k}");
        assert_eq!(do_patch("projekt", &none, vec![TypeOp::AddAttribute(attr(k, k, AttrType::Text, false))]), Err(SchemaError::Rule(RuleError::ReservedKey { key: k.to_string() })), "add {k}");
    }
}

// ------------------------------------------------------------------------------------------------ FR-TYP-08 AC-21, AC-22, AC-23

#[test]
fn fr_typ_08_ac21_existing_vaults_keep_both() {
    for k in ["projekt", "schůzka", "osoba", "nápad", "prázdný"] {
        assert_eq!(states(k, &ty(k)), [IMPLICIT, IMPLICIT], "{k}: both, without a `removed` line");
    }
    for (k, _, _) in SYSTEM {
        assert_eq!(states(k, &old_sys(k)), [IMPLICIT, IMPLICIT], "{k} of an existing vault");
        assert_eq!(builtin(k), Some(old_sys(k).as_str()), "{k}: the built-in text, what a missing file stands for, has no `removed` line");
        // The write that creates the missing file.
        let w = do_patch(k, builtin(k).unwrap_or_default(), vec![TypeOp::SetColor("pink".into())]).ok().flatten().unwrap_or_default();
        assert!(w.contains("\ncolor: pink\n") && removed_line(&w).is_none(), "{k}: created without a `removed` line: {w}");
    }
}

#[test]
fn fr_typ_08_ac22_a_type_without_aliases_and_source() {
    // `card:`, `columns:` and `hidden:` entries naming an absent one are ignored and kept, as for a key the type hasn't.
    let lists = "card: [body, source, stav, aliases]\nhidden: [source, web]\nremoved: [aliases, source]\ncolumns: [stav, source, aliases, modified]\n";
    let text = projekt(lists);
    let p = parse("projekt", &text);
    assert_eq!(states("projekt", &text), [ABSENT, ABSENT]);
    let c = card_list(&p);
    assert_eq!(c.keys, list(&["body", "stav"]), "the card's effective keys");
    assert_eq!(c.list, list(&["body", "source", "stav", "aliases"]), "its list as written");
    assert_eq!(p.card_ignored.iter().cloned().collect::<BTreeSet<_>>(), set(&["aliases", "source"]), "the card's ignored entries");
    assert_eq!(p.columns_ignored.iter().cloned().collect::<BTreeSet<_>>(), set(&["aliases", "source"]), "the columns' ignored entries");
    let edited = do_patch("projekt", &text, vec![TypeOp::SetColor("teal".into())]);
    assert_eq!(edited, Ok(Some(swap(&text, "color: orange\n", "color: teal\n"))), "another change keeps every entry");
    // With the two present nothing is ignored.
    let present = parse("projekt", &swap(&text, "removed: [aliases, source]\n", ""));
    assert_eq!((present.card_ignored.len(), present.columns_ignored.len()), (0, 0), "control: a type that has them");
    // A default card built from `preview` leaves it out too.
    let prev = parse("projekt", &swap(&projekt("removed: [source]\n"), "preview: [stav, období]\n", "preview: [stav, source]\n"));
    assert_eq!(default_card(&prev.def), list(&["tags", "body", "stav", "modified"]), "the default card");
}

#[test]
fn fr_typ_08_ac23_new_types_start_without_them() {
    let want = "\npreview: []\nremoved: [aliases, source]\nattributes: []\n";
    for text in [new_type_file("Čajovna", "Čajovny"), new_type_file_in("Čajovna", "Čajovny", Some("Podniky/Čajovny"))] {
        assert!(text.ends_with(want), "a new type: {text}");
        assert_eq!(states("čajovna", &text), [ABSENT, ABSENT]);
    }
    // A new vault's files (the bytes `Vault::create` writes), starter types included.
    for (k, _, _) in SYSTEM {
        let f = new_vault_file(k).unwrap_or_default();
        let fixture = read(&format!("tests/fixtures/vaults/new-vault/.tegg/types/{k}.yml"));
        assert_eq!(f, fixture, "{k}.yml of a new vault");
        let line = if k == "task" { "removed: [aliases]" } else { "removed: [aliases, source]" };
        assert_eq!(removed_line(f).as_deref(), Some(line), "{k}.yml of a new vault");
        assert_eq!(no_removed(f), old_sys(k), "{k}: that line is the one difference from the built-in");
        assert_eq!(states(k, f), if k == "task" { [ABSENT, IMPLICIT] } else { [ABSENT, ABSENT] }, "{k}");
        assert_eq!(parse(k, f).readability, Readability::Ok, "{k}.yml is readable");
    }
    assert_eq!(new_vault_file("projekt"), None, "only system types have one");
    let types: Vec<(String, String)> = STARTER_FILES.iter().map(|(p, t)| (p.to_string(), String::from_utf8_lossy(t).into_owned())).filter(|(p, _)| p.starts_with(".tegg/types/")).collect();
    for s in ["book", "idea", "meeting", "person", "project", "reading-note", "trip"] {
        let t = types.iter().find(|(p, _)| *p == format!(".tegg/types/{s}.yml")).map(|(_, t)| t.clone()).unwrap_or_default();
        assert_eq!(removed_line(&t).as_deref(), Some("removed: [aliases, source]"), "{s}.yml of a starter vault");
        let p = parse(s, &t);
        let absent: Vec<String> = p.def.preview.iter().filter(|k| OPTIONAL_KEYS.contains(&k.as_str())).cloned().collect();
        assert_eq!(absent, Vec::<String>::new(), "{s}.yml previews no property the type is without");
        if s == "idea" {
            assert!(t.contains("\npreview: [status, tags]\nremoved: [aliases, source]\n"), "Idea's preview without Source: {t}");
        }
    }
}
