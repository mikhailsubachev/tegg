//! Review on Quick Notes and Daily Notes follows the same rules as on other types, L4 at `tegg-core`
//! (docs/acceptance/inbox.md FR-INB-01 AC-17, AC-18; daily-notes.md FR-DLY-05 AC-6, AC-8; types.md FR-TYP-12 AC-14,
//! AC-16 (the core creates); capture.md FR-CAP-04 AC-10, AC-11; D-3462, D-3463, D-3465): one Inbox membership rule
//! (`review` exactly `unreviewed`, whatever the type), cards' Unreviewed marks that follow it, a Daily Note's first
//! write and a capture that follow the type's switch, `review: locked` read as on and rewritten to `review: true` by the
//! next type-file write. Interface: docs/contracts/ms5-capture.md §18.1, §18.2; ms4-jobs.md §16.1; ms4-daily.md §14;
//! `Core::inbox_list`, `inbox_count`, `capture_create`, `create_object`, `daily_draft`, `daily_create`, `type_get`,
//! `type_patch`, `query_run` (existing). `Review`'s variants change in the build, so it is read through `Debug` text.
//! The core runs no backfill on open (ms4-jobs §16.4: the shell starts it), so these runs see the fixture as written.
//! Fixtures: tests/fixtures/vaults/inbox/ and tests/fixtures/vaults/daily/, each with new-empty's `.tegg/`. Clock
//! `2026-10-14T12:00:00+02:00`, Europe/Prague. Written from the ACs and the contract only (D-61); every check is an
//! assertion here (TS-I1).

mod common;

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{NaiveDate, Weekday};
use common::{repo_root, sandbox, snapshot, wait_until, Entry, Sandbox};
use tegg_core::queries_q::{QueryEnv, QuerySource};
use tegg_core::{Core, CoreOptions};
use tegg_schema::TypeOp;

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} answered {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

const NOW: &str = "2026-10-14T12:00:00+02:00";
const Q1: &str = "Quick Notes/Koupit mléko.md";
const Q2: &str = "Quick Notes/Nápad na článek.md";
const Q4: &str = "Quick Notes/Bez stavu.md";
const Q5: &str = "Quick Notes/Divná hodnota.md";
const Q6: &str = "Quick Notes/Žluťoučký kůň.md";
const Q7: &str = "Quick Notes/Bez offsetu.md";
const Q8: &str = "Quick Notes/Bez data.md";
const D1: &str = "Daily/2026-10-13.md";
const D3: &str = "Daily/2026-10-07.md";
const N1: &str = "Nápady/Aplikace na čaj.md";
const P1: &str = "Pages/Zachycená stránka.md";
const T1: &str = "Tasks/Zavolat instalatérovi.md";
const S1: &str = "Schůzky/Porada týmu.md";
const ELEVEN: [&str; 11] = [Q1, Q2, Q6, Q7, Q8, D1, D3, N1, P1, T1, S1];
const QN_YML: &str = ".tegg/types/quick-note.yml";
const DN_YML: &str = ".tegg/types/daily-note.yml";

// ------------------------------------------------------------------------------------------------ setup (no assertions)

fn nfc(s: &str) -> String {
    tegg_format::nfc(s)
}
fn copy_dir(from: &Path, to: &Path, skip: &[&str]) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if skip.iter().any(|s| e.file_name() == std::ffi::OsStr::new(s)) {
            continue;
        }
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()), &[]);
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}
fn fixture_vault(sb: &Sandbox, name: &str, dir: &str) -> PathBuf {
    let root = sb.base.join(dir);
    let fx = repo_root().join("tests/fixtures/vaults");
    copy_dir(&fx.join(name), &root, &["README.md"]);
    copy_dir(&fx.join("new-empty/.tegg"), &root.join(".tegg"), &[]);
    root
}
fn inbox_vault(sb: &Sandbox) -> PathBuf {
    fixture_vault(sb, "inbox", "Doručené")
}
fn daily_vault(sb: &Sandbox) -> PathBuf {
    fixture_vault(sb, "daily", "Deník")
}
fn open(root: &Path, sb: &Sandbox, watch: bool) -> Core {
    let core = match Core::open(root, &sb.dirs, CoreOptions { watch, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    let _ = core.wait_idle(Duration::from_secs(60));
    core
}
fn read(root: &Path, rel: &str) -> String {
    std::fs::read_to_string(root.join(rel)).unwrap_or_default()
}
fn write(root: &Path, rel: &str, text: &str) {
    let p = root.join(rel);
    std::fs::create_dir_all(p.parent().expect("setup: parent")).expect("setup: dirs");
    std::fs::write(p, text).expect("setup: write");
}
fn swap(text: &str, from: &str, to: &str) -> String {
    if text.matches(from).count() != 1 {
        panic!("setup: {from:?} must occur once");
    }
    text.replacen(from, to, 1)
}
/// The type file of `rel` with its `review:` line set to `word`.
fn set_review(root: &Path, rel: &str, word: &str) {
    let t = read(root, rel);
    let line = t.lines().find(|l| l.starts_with("review:")).unwrap_or_else(|| panic!("setup: {rel} has a review line")).to_string();
    write(root, rel, &swap(&t, &format!("\n{line}\n"), &format!("\nreview: {word}\n")));
}
fn inbox(core: &Core) -> BTreeSet<String> {
    core.inbox_list().iter().map(|r| nfc(&r.path)).collect()
}
fn set(v: &[&str]) -> BTreeSet<String> {
    v.iter().map(|p| nfc(p)).collect()
}
fn note(n: u8, r#type: &str, title: &str, lines: &str) -> String {
    format!("---\nid: 01JB5B0000000000000000R1{n:02}\ntype: {}\ntitle: {title}\n{lines}created: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n---\nText.\n", r#type)
}
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let mut keys: Vec<&String> = a.keys().chain(b.keys()).collect();
    keys.sort();
    keys.dedup();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k) && !k.ends_with('/')).map(|k| nfc(k)).collect()
}
fn day(s: &str) -> NaiveDate {
    NaiveDate::parse_from_str(s, "%Y-%m-%d").expect("date")
}
fn review_of(core: &Core, key: &str) -> String {
    core.type_get(key).map(|t| format!("{:?}", t.def.review)).unwrap_or_else(|| "<no type>".into())
}
/// The capture bytes of capture.md FR-CAP-04 AC-1, with or without the `review: unreviewed` line.
fn capture_bytes(with_review: bool) -> String {
    format!(
        "---\nid: 01JB5B0000000000000000R199\ntype: quick-note\ntitle: Koupit dárek pro Janu\ntags: [nákup]\n{}created: {NOW}\nmodified: {NOW}\n---\nNěco do 500 Kč, viz [[Plán webu]].\n",
        if with_review { "review: unreviewed\n" } else { "" }
    )
}
fn env() -> QueryEnv {
    QueryEnv { today: day("2026-10-14"), tz: "Europe/Prague".parse().expect("zone"), week_start: Weekday::Mon, locale: "cs".into() }
}
/// A runtime Wall query over Quick Notes; the card's `unreviewed` flags by path.
fn card_marks(root: &Path, core: &Core) -> BTreeMap<String, bool> {
    write(root, ".tegg/queries/Rychlé poznámky.yml", "# Tegg saved query (FR-QRY-06). Edit it in Tegg: Queries › Rychlé poznámky.\nversion: 1\ntitle: Rychlé poznámky\ntypes: [quick-note]\nmatch: all\nfilters: []\nsort: { by: title, order: asc }\nlimit: 50\nview: wall\ncreated: 2026-10-14T09:00:00+02:00\nmodified: 2026-10-14T09:00:00+02:00\n");
    core.notify_changed(&[nfc(".tegg/queries/Rychlé poznámky.yml")]);
    let _ = core.wait_idle(Duration::from_secs(30));
    core.query_run(QuerySource::Saved("Rychlé poznámky".into()), None, &env()).rows.iter().map(|r| (nfc(&r.path), r.card.as_ref().map(|c| c.unreviewed).unwrap_or(false))).collect()
}

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-17

#[test]
fn fr_inb_01_ac17_membership_is_the_same_for_every_type() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    // Runtime copies: a Quick Note and a Daily Note per value.
    let values = [("velke", "review: Unreviewed\n", false), ("prazdne", "review: \"\"\n", false), ("zadne", "", false), ("uvozovky", "review: \"unreviewed\"\n", true)];
    let mut listed = Vec::new();
    let mut unlisted = Vec::new();
    for (i, (k, line, member)) in values.iter().enumerate() {
        let q = format!("Quick Notes/Kopie {k}.md");
        write(&root, &q, &note(i as u8 + 1, "quick-note", &format!("Kopie {k}"), line));
        let d = format!("Daily/2026-09-{:02}.md", i + 1);
        write(&root, &d, &format!("---\nid: 01JB5B0000000000000000R12{i}\ntype: daily-note\ntitle: \"2026-09-{:02}\"\ndate: 2026-09-{:02}\n{line}created: 2026-09-01T08:00:00+02:00\nmodified: 2026-09-01T08:00:00+02:00\n---\nDen.\n", i + 1, i + 1));
        if *member { listed.extend([q, d]) } else { unlisted.extend([q, d]) }
    }
    write(&root, "Quick Notes/Bez hlavičky.md", "review: unreviewed\nJen text.\n");
    let core = open(&root, &sb, false);
    let got = inbox(&core);
    let base: BTreeSet<String> = got.iter().filter(|p| !listed.contains(p) && !unlisted.contains(p)).cloned().collect();
    assert_eq!(base, set(&ELEVEN), "the fixture's Inbox is R61's 13 without Q4 (no review) and Q5 (maybe): 11 items");
    for p in &listed {
        assert!(got.contains(&nfc(p)), "{p}: `review: \"unreviewed\"` is listed");
    }
    for p in &unlisted {
        assert!(!got.contains(&nfc(p)), "{p}: `Unreviewed`, `\"\"` or no `review` is not listed (D-3463)");
    }
    assert!(!got.contains(&nfc("Quick Notes/Bez hlavičky.md")), "a file without frontmatter is never listed");
    assert!(!got.iter().any(|p| p.starts_with("_templates/") || p.starts_with(".trash/")), "templates and .trash/ never");
    assert_eq!(core.inbox_count(), got.len(), "the count is the list's length");
    assert_eq!(core.inbox_count(), 11 + listed.len(), "11 + the quoted copies");
}

// ------------------------------------------------------------------------------------------------ FR-INB-01 AC-18 (L4)

#[test]
fn fr_inb_01_ac18_membership_live_and_marks() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    let core = open(&root, &sb, true);
    let marks = card_marks(&root, &core);
    assert_eq!(marks.get(&nfc(Q4)), Some(&false), "Q4 (no review) has no Unreviewed pill on a board card (D-600 follows membership)");
    assert_eq!(marks.get(&nfc(Q5)), Some(&false), "Q5 (maybe) neither");
    assert_eq!(marks.get(&nfc(Q1)), Some(&true), "Q1 (unreviewed) has it");
    assert_eq!(core.inbox_count(), 11, "setup: 11 members");
    // Another program removes Q1's review line.
    write(&root, Q1, &swap(&read(&root, Q1), "review: unreviewed\n", ""));
    assert!(wait_until(Duration::from_secs(2), || !inbox(&core).contains(&nfc(Q1))).is_some(), "within 2 s Q1 leaves the Inbox");
    assert_eq!(core.inbox_count(), 10, "the count drops to 10");
    // …and adds `review: unreviewed` to Q4.
    write(&root, Q4, &swap(&read(&root, Q4), "\ncreated:", "\nreview: unreviewed\ncreated:"));
    assert!(wait_until(Duration::from_secs(2), || inbox(&core).contains(&nfc(Q4))).is_some(), "within 2 s Q4 is listed");
    assert_eq!(core.inbox_count(), 11, "11 again");
}

// ------------------------------------------------------------------------------------------------ FR-DLY-05 AC-6, AC-8 (L4)

/// Today's draft with the placeholders filled and one body line.
fn first_write(core: &Core) -> Option<String> {
    core.daily_draft(day("2026-10-14")).ok().map(|d| d.text.replace("{{id}}", "01JB5B0000000000000000R140").replace("{{now}}", NOW) + "Dnes\n")
}

#[test]
fn fr_dly_05_ac6_first_write_follows_the_switch() {
    let mut on_text = None;
    for word in ["true", "locked"] {
        let sb = sandbox();
        let root = daily_vault(&sb);
        set_review(&root, DN_YML, word);
        let core = open(&root, &sb, false);
        let t = first_write(&core);
        assert!(t.as_deref().map(|t| t.contains("\nreview: unreviewed\n")).unwrap_or(false), "`review: {word}`: the first write carries `review: unreviewed` (FR-DLY-05 AC-1): {t:?}");
        assert_eq!(review_of(&core, "daily-note"), "On", "`review: {word}` reads as on (ms4-jobs §16.1)");
        on_text = t;
    }
    let sb = sandbox();
    let root = daily_vault(&sb);
    set_review(&root, DN_YML, "false");
    let core = open(&root, &sb, false);
    let off = first_write(&core);
    let want = on_text.map(|t| swap(&t, "review: unreviewed\n", ""));
    assert_eq!(off, want, "`review: false`: the same first write without the `review` line, every other line as AC-1's");
    let made = ok!(core.daily_create(day("2026-10-14"), off.unwrap_or_default().as_bytes()), "daily_create accepts the form without `review`");
    assert!(!inbox(&core).contains(&nfc(&made.path)), "the note is not in the Inbox");
}

#[test]
fn fr_dly_05_ac8_no_value_means_not_in_the_inbox() {
    let sb = sandbox();
    let root = daily_vault(&sb);
    set_review(&root, DN_YML, "true");
    let d8 = "---\nid: 01JB5B0000000000000000R181\ntype: daily-note\ntitle: \"2026-10-08\"\ndate: 2026-10-08\ncreated: 2026-10-08T07:00:00+02:00\nmodified: 2026-10-08T07:00:00+02:00\n---\nBez stavu.\n";
    let d6 = "---\nid: 01JB5B0000000000000000R182\ntype: daily-note\ntitle: \"2026-10-06\"\ndate: 2026-10-06\nreview: maybe\ncreated: 2026-10-06T07:00:00+02:00\nmodified: 2026-10-06T07:00:00+02:00\n---\nDivná hodnota.\n";
    write(&root, "Daily/2026-10-08.md", d8);
    write(&root, "Daily/2026-10-06.md", d6);
    let core = open(&root, &sb, false);
    let got = inbox(&core);
    assert!(!got.contains(&nfc("Daily/2026-10-08.md")), "a Daily Note without `review` isn't in the Inbox (D-3463)");
    assert!(!got.contains(&nfc("Daily/2026-10-06.md")), "nor one with `review: maybe`");
    let n = core.inbox_count();
    let v = core.daily_view(day("2026-10-08"));
    assert_eq!(v.review.as_deref(), None, "its DailyView.review is None (missing)");
    // Activating the control writes `review: reviewed` (AC-4); the Inbox is unchanged.
    let (_, base) = ok!(core.read_note("Daily/2026-10-08.md", std::time::SystemTime::now()), "read");
    ok!(core.write_note("Daily/2026-10-08.md", swap(d8, "\ncreated:", "\nreview: reviewed\ncreated:").as_bytes(), Some(&base)), "mark reviewed");
    let _ = core.wait_idle(Duration::from_secs(10));
    assert_eq!(core.inbox_count(), n, "the Inbox is unchanged");
}

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-14 (L4)

#[test]
fn fr_typ_12_ac14_locked_reads_as_on() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    set_review(&root, QN_YML, "locked");
    let yml = read(&root, QN_YML);
    let core = open(&root, &sb, false);
    let before = snapshot(&root);
    assert_eq!(review_of(&core, "quick-note"), "On", "`review: locked` reads as on (D-3462; `Review::Locked` goes)");
    let _ = core.types();
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "reading the type writes nothing");
    // A capture and a new Quick Note treat the type as on.
    let p = ok!(core.capture_create("quick-note", "Koupit dárek pro Janu", capture_bytes(true).as_bytes()), "capture with `review: unreviewed`");
    assert!(inbox(&core).contains(&nfc(&p)), "the capture is in the Inbox");
    let refused = core.capture_create("quick-note", "Bez stavu dva", capture_bytes(false).replace("Koupit dárek pro Janu", "Bez stavu dva").as_bytes());
    assert!(refused.is_err(), "a Quick Note capture without `review` is refused while on: {refused:?}");
    // Changing the icon writes the file once: the icon line, and `review: locked` → `review: true` in place.
    let before = snapshot(&root);
    let base = core.type_get("quick-note").and_then(|t| t.version);
    ok!(core.type_patch("quick-note", base.as_ref(), &[TypeOp::SetIcon("star".into())]), "change Quick Note's icon");
    let want = swap(&swap(&yml, "\nicon: zap\n", "\nicon: star\n"), "\nreview: locked\n", "\nreview: true\n");
    assert_eq!(read(&root, QN_YML), want, "the icon line and `review: true` in place of `review: locked`; every other byte identical");
    assert_eq!(changed(&before, &snapshot(&root)), vec![nfc(QN_YML)], "one file");
}

// ------------------------------------------------------------------------------------------------ FR-TYP-12 AC-16 (core create)

#[test]
fn fr_typ_12_ac16_new_notes_follow_the_switch() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    set_review(&root, QN_YML, "false");
    set_review(&root, DN_YML, "false");
    let core = open(&root, &sb, false);
    assert_eq!(review_of(&core, "quick-note"), "Off", "quick-note.yml `review: false` reads as off");
    let before = snapshot(&root);
    let with = core.capture_create("quick-note", "Koupit dárek pro Janu", capture_bytes(true).as_bytes());
    assert!(with.is_err(), "while off, `capture_create` refuses Quick Note bytes with a `review` key: {with:?}");
    assert_eq!(changed(&before, &snapshot(&root)), Vec::<String>::new(), "nothing is written");
    let p = ok!(core.capture_create("quick-note", "Koupit dárek pro Janu", capture_bytes(false).as_bytes()), "a capture without `review`");
    assert!(!inbox(&core).contains(&nfc(&p)), "not in the Inbox");
    let draft = "---\nid: 01JB5B0000000000000000R161\ntype: quick-note\ntitle: Nová rychlá\ncreated: 2026-10-14T12:00:00+02:00\nmodified: 2026-10-14T12:00:00+02:00\n---\n";
    let q = ok!(core.create_object("quick-note", "Nová rychlá", draft.as_bytes()), "create_object without `review` (⌘N, switcher, [[, @, Create offer)");
    assert!(!inbox(&core).contains(&nfc(&q)), "not in the Inbox");
    assert_eq!(core.inbox_count(), 11, "the new notes add nothing to the Inbox's 11 (the fixture's values are unchanged)");
    let d = core.daily_draft(day("2026-10-14")).ok().map(|d| d.text);
    assert!(d.as_deref().map(|t| !t.contains("review:")).unwrap_or(false), "with Daily Note's review off, the first write has no `review` key: {d:?}");
}

// ------------------------------------------------------------------------------------------------ FR-CAP-04 AC-10, AC-11 (L4)

#[test]
fn fr_cap_04_ac10_quick_note_while_review_is_off() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    set_review(&root, QN_YML, "false");
    let core = open(&root, &sb, false);
    let n = core.inbox_count();
    let p = ok!(core.capture_create("quick-note", "Koupit dárek pro Janu", capture_bytes(false).as_bytes()), "capture without `review` (AC-1's file without the line)");
    assert_eq!(p, nfc("Quick Notes/Koupit dárek pro Janu.md"), "the path");
    assert_eq!(read(&root, &p), capture_bytes(false), "the bytes as given");
    assert_eq!(core.inbox_count(), n, "the Inbox count doesn't change");
    let with = core.capture_create("quick-note", "Jiný dárek", capture_bytes(true).replace("Koupit dárek pro Janu", "Jiný dárek").as_bytes());
    assert!(with.is_err(), "bytes **with** a `review` key are refused while off: {with:?}");
    // Turned on again: the next capture needs `review: unreviewed`.
    let base = core.type_get("quick-note").and_then(|t| t.version);
    ok!(core.type_patch("quick-note", base.as_ref(), &[TypeOp::SetReview(true)]), "Quick Note's review on again (the type file)");
    let _ = core.wait_idle(Duration::from_secs(10));
    let again = core.capture_create("quick-note", "Třetí dárek", capture_bytes(false).replace("Koupit dárek pro Janu", "Třetí dárek").as_bytes());
    assert!(again.is_err(), "on again: bytes without `review` are refused: {again:?}");
    let ok_on = core.capture_create("quick-note", "Čtvrtý dárek", capture_bytes(true).replace("Koupit dárek pro Janu", "Čtvrtý dárek").as_bytes());
    assert!(ok_on.is_ok(), "on again: `review: unreviewed` is accepted: {ok_on:?}");
}

#[test]
fn fr_cap_04_ac11_locked_counts_as_on() {
    let sb = sandbox();
    let root = inbox_vault(&sb);
    set_review(&root, QN_YML, "locked");
    let core = open(&root, &sb, false);
    let s = snapshot(&root);
    assert_eq!(review_of(&core, "quick-note"), "On", "`locked` is read as on (ms4-jobs §16.1)");
    let p = ok!(core.capture_create("quick-note", "Koupit dárek pro Janu", capture_bytes(true).as_bytes()), "a capture with `review: unreviewed`");
    assert_eq!(read(&root, &p), capture_bytes(true), "AC-1's bytes");
    let after = snapshot(&root);
    assert_eq!(s.get(&nfc(QN_YML)), after.get(&nfc(QN_YML)), "quick-note.yml is not written");
}
