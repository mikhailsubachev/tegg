//! FR-IMP-15 AC-9 (D-3450): a Daily Note without a day becomes a Page and loses its review state; the report says so.

mod common;

use common::*;
use tegg_import::{AttrChange, Mapping};

#[test]
fn bug_v0200_fr_imp_15_ac9_a_daily_note_written_as_a_page_is_reported() {
    let sb = sandbox();
    let src = source(&sb, "c13-daily-notes");
    edit(&src, "PKM/DailyNotes/2026-02-03.md", "title: '2026-02-03'\n", "title: Poznámky bez data\n");
    edit(&src, "PKM/DailyNotes/2026-02-03.md", "date: '2026-02-03T00:00:00.000Z'\n", "");
    std::fs::rename(src.join("PKM/DailyNotes/2026-02-03.md"), src.join("PKM/DailyNotes/Poznámky bez data.md")).expect("setup: rename");
    let run = ok!(import_new(&sb, &src, SPACE, &Mapping::default(), &ok!(env(&sb), "env")), "import");
    let rows: Vec<_> = run.plan.report.attributes.iter().filter(|r| r.source_key == "reviewed").map(|r| r.change.clone()).collect();
    assert_eq!(rows, [AttrChange::Dropped { values: 1 }], "the Page's lost state, not the other day's");
    assert_eq!(fm_get(&some!(read_text(&run.root, "Daily/2026-02-02.md"), "the day"), "review").as_deref(), Some("reviewed"));
}
