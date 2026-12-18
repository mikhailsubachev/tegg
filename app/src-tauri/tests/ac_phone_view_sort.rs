//! Slice AND-7, Rust part of docs/acceptance/android-views.md FR-STO-07 AC-26 "`phoneViewSort` stays in private
//! storage" (D-3381; T1), through docs/contracts/android-views.md §1.1 and the re-export of D-3399
//! (`tegg_app_lib::{UiStateDto, UsageSortDto}`):
//! - a `UiStateDto` with `phone_view_sort` serialises under the JSON key `phoneViewSort`, keyed
//!   `tab:<type key>/<name key>`, and reads back equal;
//! - a state without it is written without the key, and an older `ui-state.json` without the key reads as none;
//! - on Android the machine-local root, where `ui-state.json` goes, is exactly the app's private files dir
//!   (`platform::app_dirs_for`), never a path inside the vault or in shared storage.
//!
//! Red-First-Exempt (D-3399): the stubs already hold the field, so this round-trip passes before the build.
//! Written from the ACs and the contract only (D-61).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde_json::{json, Value};
use tegg_app_lib::platform::{app_dirs_for, Platform};
use tegg_app_lib::{UiStateDto, UsageSortDto};

const KEY: &str = "tab:book/přečtené 2026";

fn level(by: &str, order: &str) -> UsageSortDto {
    UsageSortDto { by: by.into(), order: order.into() }
}

#[test]
fn fr_sto_07_ac26_phone_view_sort_stays_in_private_storage() {
    // a phone sort serialises under phoneViewSort, keyed tab:<type key>/<name key>, and reads back equal
    let mut state = UiStateDto::default();
    let mut sorts = BTreeMap::new();
    sorts.insert(KEY.to_string(), vec![level("title", "desc")]);
    sorts.insert("tab:book/rozečtené".to_string(), vec![level("author", "asc"), level("title", "desc")]);
    state.phone_view_sort = Some(sorts);
    let v: Value = serde_json::to_value(&state).expect("serialise");
    assert_eq!(
        v["phoneViewSort"],
        json!({ KEY: [{ "by": "title", "order": "desc" }], "tab:book/rozečtené": [{ "by": "author", "order": "asc" }, { "by": "title", "order": "desc" }] }),
        "the JSON key is phoneViewSort, a map of tab keys to lists of {{ by, order }}"
    );
    assert!(v.get("phone_view_sort").is_none(), "no snake_case key in ui-state.json");
    let text = serde_json::to_string_pretty(&state).expect("write");
    let back: UiStateDto = serde_json::from_str(&text).expect("read back");
    let got = back.phone_view_sort.as_ref().expect("phone_view_sort reads back");
    assert_eq!(got.keys().cloned().collect::<Vec<_>>(), vec![KEY.to_string(), "tab:book/rozečtené".to_string()], "both tab keys read back (NFC as written)");
    let p26 = &got[KEY];
    assert_eq!((p26.len(), p26[0].by.as_str(), p26[0].order.as_str()), (1, "title", "desc"), "title desc reads back");
    assert_eq!(serde_json::to_value(&back).expect("serialise again"), v, "the round-trip is equal");

    // a state without a phone sort is written without the key
    let none: Value = serde_json::to_value(UiStateDto::default()).expect("serialise default");
    assert!(none.get("phoneViewSort").is_none(), "without a phone sort the key is omitted: {none}");

    // an older ui-state.json without the key parses, and reads as none
    let old = r#"{"version":1,"theme":"light","sidebarOpen":true,"rightPanel":{"open":false,"tab":"backlinks"},"propertiesOpen":true,"typeSort":{},"typeViews":{"lastTab":{"book":"Přečtené 2026"}}}"#;
    let parsed: UiStateDto = serde_json::from_str(old).expect("an older ui-state.json parses");
    assert!(parsed.phone_view_sort.is_none(), "a missing phoneViewSort reads as none");
    let rewritten = serde_json::to_value(&parsed).expect("serialise");
    assert!(rewritten.get("phoneViewSort").is_none(), "and is written without the key");
    assert_eq!(rewritten["typeViews"]["lastTab"]["book"], json!("Přečtené 2026"), "the other keys are kept");

    // on Android the machine-local root is the private files dir, never inside shared storage (where vaults live)
    let files = PathBuf::from("/data/user/0/app.tegg.preview/files");
    let root = app_dirs_for(&Platform::Android { files_dir: files.clone() }).root;
    assert_eq!(root, files, "Android: ui-state.json lives in the app's private files dir");
    let vault = Path::new("/storage/emulated/0/Documents/Knihovna");
    assert!(!root.join("ui-state.json").starts_with(vault), "never a path inside the vault");
    assert!(!root.starts_with("/storage/emulated/0"), "never in shared storage");
}
