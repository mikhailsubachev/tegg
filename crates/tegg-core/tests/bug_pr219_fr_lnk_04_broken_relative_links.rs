//! Regression (QA review of PR 219, finding 3; D-3168, D-615): `./X.md` names another file in each folder, but the Broken
//! links page grouped such links, and looked for their target in the trash, by the written text alone.

mod common;
mod trash6a_setup;

use common::*;
use trash6a_setup::*;

fn note(id: &str, title: &str) -> Vec<u8> {
    format!("---\nid: 01JB6A0000000000000000{id}\ntype: page\ntitle: {title}\n---\n[x](./Ztracená.md)\n").into_bytes()
}

/// The sources of each group for `./Ztracená.md`.
fn groups(trashed: Option<&str>) -> Vec<Vec<String>> {
    let sb = sandbox();
    let root = tm_vault(&sb);
    write_raw(&root, "Pages/A zdroj.md", &note("Y001", "A zdroj"));
    write_raw(&root, "Tasks/B zdroj.md", &note("Y002", "B zdroj"));
    if let Some(dir) = trashed {
        write_raw(&root, &format!(".trash/{dir}/Ztracená.md"), b"---\ntype: page\ntitle: Ztracen\xC3\xA1\n---\n");
    }
    let core = open(&root, &sb);
    let mut out: Vec<Vec<String>> = core
        .broken_links()
        .groups
        .into_iter()
        .filter(|g| g.label.contains("Ztracen"))
        .map(|g| g.sources.into_iter().map(|s| s.source).collect())
        .collect();
    out.sort();
    out
}

#[test]
fn bug_pr219_fr_lnk_04_a_trashed_target_is_found_by_its_name() {
    // Until slice SM-1 only the link whose path named the trashed file was left out; since D-3109 (standard-markdown §3)
    // a link without a file at its path finds one by its name, in the trash too.
    assert_eq!(groups(Some("Pages")), Vec::<Vec<String>>::new());
    assert_eq!(groups(Some("Tasks")), Vec::<Vec<String>>::new());
}

#[test]
fn bug_pr219_fr_lnk_04_two_missing_files_are_two_groups() {
    assert_eq!(groups(None), vec![strs(&["Pages/A zdroj.md"]), strs(&["Tasks/B zdroj.md"])]);
}
