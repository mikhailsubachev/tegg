//! QA review of slice NH part three (qa/reviews/slice-nh-build.md F1, F6): a type file whose properties can't be edited
//! line by line refuses the deletion before any note is touched; a type change never maps Aliases or Source (D-3317).

#[macro_use]
mod common;
mod moves_setup;
mod tags_setup;

use common::{open_core, read_text, sandbox, snapshot, write_raw};
use moves_setup::*;
use tegg_jobs::{JobError, JobOp, MapTarget, Phase, PropertyMap};

#[test]
fn bug_nhqa_fr_typ_04_properties_on_one_line_refuse_the_deletion_before_the_notes() {
    let sb = sandbox();
    let root = moves_vault(&sb);
    let yml = read_text(&root, KNIHA_YML).expect("setup: kniha.yml");
    let head = yml.split("attributes:").next().expect("setup: attributes");
    write_raw(&root, KNIHA_YML, format!("{head}attributes: [{{ key: autor, name: Autor, type: text }}, {{ key: source, name: Zdroj, type: text }}]\n").as_bytes());
    write_raw(&root, DUNA, fx_swap(DUNA, &[("nálada: dobrá\n", "nálada: dobrá\nsource: kniha\n")]).as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let before = snapshot(&root);
    let r = core.jobs().start(JobOp::ValueRemove { r#type: "kniha".into(), key: "source".into() });
    assert!(matches!(r, Err(JobError::Core(_))), "refused at the start: {r:?}");
    assert_eq!(snapshot(&root), before, "no note and no type file is written");
}

#[test]
fn bug_nhqa_fr_sto_04_a_mapping_of_source_is_ignored() {
    let sb = sandbox();
    let root = moves_vault(&sb);
    write_raw(&root, DUNA, fx_swap(DUNA, &[("nálada: dobrá\n", "nálada: dobrá\nsource: kniha\n")]).as_bytes());
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    let map = |from: &str, to: MapTarget| PropertyMap { from: from.into(), to };
    let (_, r) = ok!(common::run_job(&core, type_move(&[DUNA], "schůzka", vec![map("source", MapTarget::Content), map("isbn", MapTarget::Property("source".into()))], false)), "type move");
    assert_eq!(r.phase, Phase::Done, "{r:?}");
    let path = r.moved.iter().find(|m| m.0 == DUNA).map(|m| m.1.clone()).unwrap_or(DUNA.to_string());
    let text = read_text(&root, &path).expect("the moved note");
    assert_eq!(text.lines().filter(|l| l.starts_with("source:")).collect::<Vec<_>>(), ["source: kniha"], "the line stays, once");
    assert!(!text.contains("**Source:**"), "and isn't written into the content:\n{text}");
}
