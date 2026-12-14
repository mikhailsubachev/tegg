//! Issue 130 (D-504): a job's `modified` comes from the clock the shell gives the core (the test clock `TEGG_NOW` in
//! real-app tests), not from the machine's clock. Found by the real-app test of FR-STO-04 AC-4.

#[macro_use]
mod common;
mod moves_setup;
mod tags_setup;

use common::{open_core, read_text, sandbox};
use moves_setup::*;

#[test]
fn bug_130_fr_fmt_11_a_job_stamps_modified_from_the_shells_clock() {
    let sb = sandbox();
    let root = moves_vault(&sb);
    let core = ok!(open_core(&root, &sb.dirs, false), "open");
    core.set_clock(|| "2026-10-27T10:00:00+01:00".to_string());
    ok!(common::run_job(&core, type_move(&["Quick Notes/Plán.md"], "kniha", vec![], false)), "Plán › Kniha");
    let t = read_text(&root, "Knihy/Plán.md").unwrap_or_default();
    assert_eq!(modified_of(&t).as_deref(), Some("modified: 2026-10-27T10:00:00+01:00"), "modified is the given clock's: {t}");
}
