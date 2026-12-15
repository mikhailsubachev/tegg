//! Slice SM-2, L4 (the core): files the core itself writes, and new files it accepts, in SM4's header layout
//! (docs/acceptance/standard-markdown-writing.md FR-FMT-14 AC-22; docs/contracts/standard-markdown-writing.md §2, "One
//! writer": `media_object` is the only Rust writer of a note). Written from the ACs and the contract only (D-61).

mod common;
mod trash6a_setup;

use std::time::{Duration, SystemTime};

use chrono::NaiveDate;
use common::{sandbox, write_raw};
use tegg_core::{media_object, MediaAdd, MediaInfo, MediaObjectFields, OwnerRef};
use tegg_format::{extract, nfc};
use trash6a_setup::{open, tm_vault, NOW, PLAN, PNG};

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

/// SM4: each entry with two spaces at its end, an empty line before the closing `---`.
fn header(entries: &[&str]) -> String {
    format!("---\n{}\n---\n", entries.iter().map(|e| format!("{e}  \n")).collect::<String>())
}

#[test]
fn fr_fmt_14_ac22_headers_use_the_standard_layout_in_media_objects() {
    let png = MediaInfo { media_type: "image/png", ext: "png", width: Some(64), height: Some(48), pages: None };
    let image = MediaObjectFields { id: "01JBSM500000000000000000A1".into(), title: "Plán: záhon".into(), now: NOW.into(), embed: "Plán záhon.png".into(), info: png, size: 1234, source: Some("Plán zahrady".into()) };
    let (now, at) = (format!("created: {NOW}"), format!("modified: {NOW}"));
    let want = header(&["id: 01JBSM500000000000000000A1", "type: image", "title: \"Plán: záhon\"", &now, &at, "file: \"[[Plán záhon.png]]\"", "media-type: image/png", "size: 1234", "width: 64", "height: 48", "source: \"[[Plán zahrady]]\""]);
    assert_eq!(media_object(&image), want, "an Image object; links in properties keep `[[…]]` (D-3108)");
    let pdf = MediaInfo { media_type: "application/pdf", ext: "pdf", width: None, height: None, pages: Some(2) };
    let smlouva = MediaObjectFields { id: "01JBSM500000000000000000A2".into(), title: "Smlouva".into(), now: NOW.into(), embed: "Smlouva.pdf".into(), info: pdf, size: 844, source: None };
    let want = header(&["id: 01JBSM500000000000000000A2", "type: pdf", "title: Smlouva", &now, &at, "file: \"[[Smlouva.pdf]]\"", "media-type: application/pdf", "size: 844", "pages: 2"]);
    assert_eq!(media_object(&smlouva), want, "a PDF object");
}

#[test]
fn fr_fmt_14_ac22_a_title_with_a_quote_uses_no_escapes() {
    let png = MediaInfo { media_type: "image/png", ext: "png", width: None, height: None, pages: None };
    let f = MediaObjectFields { id: "01JBSM500000000000000000A3".into(), title: "Kniha \"Duna\": díl 1".into(), now: NOW.into(), embed: "duna.png".into(), info: png, size: 1, source: None };
    let text = media_object(&f);
    assert!(text.contains("\ntitle: 'Kniha \"Duna\": díl 1'  \n"), "single quotes, so Docs can't change it (SM4): {text}");
    assert_eq!(extract(text.as_bytes(), "x").title, "Kniha \"Duna\": díl 1", "and it reads back");
}

#[test]
fn fr_fmt_14_ac22_files_created_through_the_core() {
    let sb = sandbox();
    let root = tm_vault(&sb);
    let core = open(&root, &sb);
    // What the app sends in SM4's layout is accepted and written as it is.
    let task = format!("{}Zavolat.\n", header(&["id: 01JBSM500000000000000000B1", "type: task", "title: Zavolat kominíkovi", "status: To do", &format!("created: {NOW}"), &format!("modified: {NOW}")]));
    let path = ok!(core.create_object("task", "Zavolat kominíkovi", task.as_bytes()), "create_object");
    assert_eq!(std::fs::read_to_string(root.join(&path)).unwrap_or_default(), task, "a new object");
    let day = format!("{}Dnes.\n", header(&["id: 01JBSM500000000000000000B2", "type: daily-note", "title: \"2026-10-21\"", "date: 2026-10-21", &format!("created: {NOW}"), &format!("modified: {NOW}")]));
    let made = ok!(core.daily_create(NaiveDate::from_ymd_opt(2026, 10, 21).expect("setup: date"), day.as_bytes()), "daily_create");
    assert_eq!(std::fs::read_to_string(root.join(&made.path)).unwrap_or_default(), day, "a Daily Note");
    // A pasted image: the core writes the object itself.
    write_raw(&root, "Pages/Jiná.md", b"Text.\n");
    let now = chrono::DateTime::parse_from_rfc3339(NOW).expect("setup: NOW").timestamp() as u64;
    let bytes = std::fs::read(root.join(PNG)).expect("setup: image");
    let req = MediaAdd { bytes, name: "Pasted image 20261022100000.png".into(), owner: Some(OwnerRef { path: PLAN.into(), title: "Plán zahrady".into() }), now: SystemTime::UNIX_EPOCH + Duration::from_secs(now), zone_date: "2026-10-22".into() };
    let added = ok!(core.media_add(req), "media_add");
    let text = std::fs::read_to_string(root.join(&added.object)).unwrap_or_default();
    let lines: Vec<&str> = text.strip_prefix("---\n").and_then(|t| t.strip_suffix("\n---\n")).map(|t| t.split('\n').collect()).unwrap_or_default();
    assert!(lines.len() > 5, "{}: a header and no body: {text:?}", nfc(&added.object));
    let bad: Vec<&&str> = lines[..lines.len() - 1].iter().filter(|l| !l.ends_with("  ") || l.ends_with("   ")).collect();
    assert_eq!((bad, lines[lines.len() - 1]), (vec![], ""), "each line ends with two spaces, and an empty line comes before the closing ---: {text:?}");
}
