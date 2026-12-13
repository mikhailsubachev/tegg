//! Regression (D-3168, found while writing docs/contracts/standard-markdown.md §0): the index and `link_resolve` didn't
//! follow Markdown paths that start with `./` or `../` (D-155, D-298). Such a link was shown as broken, gave no backlink,
//! and a rename of its note didn't find the note that holds it. Expected behaviour: standard-markdown.md §3 steps 1, 2.

mod common;
mod trash6a_setup;

use std::time::Duration;

use common::*;
use tegg_core::LinkKind;
use tegg_format::nfc;
use tegg_jobs::JobOp;
use trash6a_setup::*;

const SOURCE: &str = "Pages/Zdroj.md";
const NEAR: &str = "Pages/Blízko.md";
const FAR: &str = "Tasks/Můj úkol (2).md";
const ROOT: &str = "Kořen.md";
const BODY: &str = "[a](./Bl%C3%ADzko.md#Plán) [b](../Tasks/M%C5%AFj%20úkol%20%282%29.md) ![z](../_attachments/záhon.png)\n";

fn note(id: &str, ty: &str, title: &str, body: &str) -> Vec<u8> {
    format!("---\nid: 01JB6A0000000000000000{id}\ntype: {ty}\ntitle: {title}\n---\n{body}").into_bytes()
}

fn vault(sb: &Sandbox) -> std::path::PathBuf {
    let root = tm_vault(sb);
    write_raw(&root, NEAR, &note("Z001", "page", "Blízko", ""));
    write_raw(&root, FAR, &note("Z002", "task", "Můj úkol (2)", ""));
    write_raw(&root, ROOT, &note("Z003", "page", "Kořen", "[n](./Pages/Blízko.md)\n"));
    write_raw(&root, SOURCE, &note("Z004", "page", "Zdroj", BODY));
    root
}

fn resolve(core: &tegg_core::Core, from: &str, target: &str) -> (LinkKind, Option<String>) {
    let t = core.resolve_links(from, &strs(&[target])).remove(0);
    (t.kind, t.path.map(|p| nfc(&p)))
}

#[test]
fn bug_sm1_fr_lnk_02_relative_links_resolve() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb);
    let note = |p: &str| (LinkKind::Note, Some(p.to_string()));
    assert_eq!(resolve(&core, SOURCE, "./Blízko.md"), note(NEAR));
    assert_eq!(resolve(&core, SOURCE, "../Tasks/Můj úkol (2).md"), note(FAR));
    assert_eq!(resolve(&core, SOURCE, "../tasks/můj ÚKOL (2).md"), note(FAR), "case-insensitive, as every path");
    assert_eq!(resolve(&core, SOURCE, "../Tasks/Mu\u{30a}j u\u{301}kol (2).md"), note(FAR), "an NFD path (FR-FMT-12)");
    assert_eq!(resolve(&core, SOURCE, ".././Kořen.md"), note(ROOT), "a note in the vault's root");
    assert_eq!(resolve(&core, ROOT, "./Pages/Blízko.md"), note(NEAR), "from a note in the vault's root");
    assert_eq!(resolve(&core, SOURCE, "../../Kořen.md").0, LinkKind::Unresolved, "a path that leaves the vault");
    assert_eq!(resolve(&core, SOURCE, "./Pages/Nikde.md").0, LinkKind::Unresolved, "no file at the path, and none with the name");
    assert_eq!(resolve(&core, SOURCE, "../_attachments/záhon.png"), (LinkKind::Media, Some(PNG.to_string())), "a file");
    // D-3109, D-3163 (slice SM-1): without a file at its path, a relative link finds one by its name.
    assert_eq!(resolve(&core, SOURCE, "./Pages/Blízko.md"), note(NEAR), "a note by its name");
    assert_eq!(resolve(&core, SOURCE, "./_attachments/záhon.png"), (LinkKind::Media, Some(PNG.to_string())), "a file by its name");
}

#[test]
fn bug_sm1_fr_lnk_02_relative_links_give_backlinks() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb);
    let mut near = core.backlinks(NEAR);
    near.sort();
    assert_eq!(near, strs(&[ROOT, SOURCE]));
    assert_eq!(core.backlinks(FAR), strs(&[SOURCE]));
    assert_eq!(text(&root, SOURCE).ends_with(BODY), true, "reading writes nothing");
}

#[test]
fn bug_sm1_fr_lnk_03_rename_updates_relative_links() {
    let sb = sandbox();
    let root = vault(&sb);
    let core = open(&root, &sb);
    let t = tegg_jobs::testing::NodeTransformer::from_repo(&repo_root()).expect("setup: the transformer is built (npm run build in packages/doc)");
    core.jobs().set_transformer(std::sync::Arc::new(t));
    core.jobs().set_ui_ready();
    let job = core.jobs().start(JobOp::NoteRename { path: FAR.into(), title: "Nový úkol".into() }).expect("the rename starts");
    core.jobs().wait(job, Duration::from_secs(60)).expect("the rename ends");
    let after = text(&root, SOURCE);
    assert!(after.contains("[b](../Tasks/Nov%C3%BD%20%C3%BAkol.md)"), "the link follows the renamed note: {after}");
    assert!(after.contains("[a](./Bl%C3%ADzko.md#Plán)") && after.contains("](../_attachments/záhon.png)"), "the other links keep their bytes: {after}");
    assert_eq!(core.backlinks("Tasks/Nový úkol.md"), strs(&[SOURCE]));
}
