//! FR-IMP-15 AC-2 and AC-9 (docs/acceptance/import-capacities.md): the Capacities `reviewed` property becomes the review
//! state only in a type with the review workflow (the rule of D-3341); elsewhere it is dropped and reported.

mod common;

use common::*;
use tegg_import::{AttrAction, AttrChange, Mapping};

const TASK: &str = "Tasks/Write report.md";

#[test]
fn fr_imp_15_ac9_the_review_state_follows_the_type() {
    for value in ["true", "false"] {
        let sb = sandbox();
        let src = source(&sb, "c12-task-dates");
        edit(&src, &format!("PKM/{TASK}"), "status: null\n", &format!("status: null\nreviewed: {value}\n"));
        let run = ok!(import_new(&sb, &src, SPACE, &Mapping::default(), &ok!(env(&sb), "env")), "import");
        let keys = fm_keys(&some!(read_text(&run.root, TASK), TASK));
        assert!(!keys.iter().any(|k| k.starts_with("review")), "reviewed: {value}: no review state and no `reviewed` key: {keys:?}");
        let rows: Vec<_> = run.plan.report.attributes.iter().filter(|r| r.source_key == "reviewed").map(|r| (r.source_type.as_str(), r.change.clone())).collect();
        assert_eq!(rows, [("Task", AttrChange::Dropped { values: 1 })], "the report says so");
        let action: Vec<_> = run.plan.types.iter().flat_map(|t| &t.attributes).filter(|a| a.source_key == "reviewed").map(|a| a.action.clone()).collect();
        assert_eq!(action, [AttrAction::Drop], "and so does the mapping step");
    }
    // With the workflow on, the state is kept (AC-2).
    for (value, want) in [("true", "reviewed"), ("false", "unreviewed")] {
        let sb = sandbox();
        let root = existing_vault(&sb);
        edit(&root, ".tegg/types/book.yml", "review: false\n", "review: true\n");
        let src = source(&sb, "c12-task-dates");
        write_raw(&src, "PKM/Books/Nová kniha.md", format!("---\ntype: 'Book'\ntitle: Nová kniha\ntags: []\nreviewed: {value}\n---\n\n").as_bytes());
        let core = ok!(open_core(&root, &sb.dirs), "open");
        let run = ok!(import_into(&core, &root, &src, SPACE, &Mapping::default(), &ok!(env(&sb), "env")), "import");
        let text = some!(read_text(&root, "Books/Nová kniha.md"), "the Book");
        assert_eq!(fm_get(&text, "review").as_deref(), Some(want), "reviewed: {value}");
        assert!(!run.plan.report.attributes.iter().any(|r| r.source_key == "reviewed"), "nothing to report");
    }
}
