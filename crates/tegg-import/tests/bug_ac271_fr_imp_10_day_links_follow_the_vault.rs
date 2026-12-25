//! Found after pull request 271 (FR-IMP-10 AC-3; D-3101, D-3225): an imported date mention was always written as
//! `../Daily/<date>.md`, whatever the target vault's daily file names and folder are. It has to lead to the day's note, or
//! to the path that note would get, and stay `[[<date>]]` when no path names the day.

mod common;

use std::path::Path;

use common::*;
use tegg_import::Mapping;

const DAYS: &str = "---\ntype: 'Page'\ntitle: Dny\ntags: []\n---\n\nZápis z [[Date/2026-02-03]], [[Date/2026-02-10]] a [[Date/2026-02-20]].\n";

/// `c13-daily-notes` (2 and 3 February) and a Page with three dates, imported into the existing vault: its last line.
fn imported_line(prepare: impl FnOnce(&Path)) -> String {
    let sb = sandbox();
    let root = existing_vault(&sb);
    prepare(&root);
    let core = open_core(&root, &sb.dirs).expect("open the existing vault");
    let src = source(&sb, "c13-daily-notes");
    write_raw(&src, "PKM/Pages/Dny.md", DAYS.as_bytes());
    let run = import_into(&core, &root, &src, SPACE, &Mapping::default(), &env(&sb).expect("env")).expect("import c13");
    let path = path_of(&run.plan, "Pages/Dny.md").expect("the Page is planned");
    read_text(&root, &path).expect("the imported Page").trim_end().lines().last().unwrap_or_default().to_string()
}
fn day_note(date: &str) -> Vec<u8> {
    format!("---\nid: 01JBAC271000000000000000D2\ntype: daily-note\ntitle: \"{date}\"\ndate: {date}\ncreated: 2026-02-10T08:00:00+01:00\nmodified: 2026-02-10T08:00:00+01:00\n---\nText.\n").into_bytes()
}

#[test]
fn bug_ac271_fr_imp_10_ac3_other_daily_file_names() {
    let line = imported_line(|root| {
        edit(root, ".tegg/vault.yml", "daily-format: YYYY-MM-DD", "daily-format: DD.MM.YYYY");
        write_raw(root, "Daily/10.02.2026.md", &day_note("2026-02-10"));
    });
    assert_eq!(line, "Zápis z [2026-02-03](../Daily/2026-02-03.md), [2026-02-10](../Daily/10.02.2026.md) a [[2026-02-20]].", "the imported day's note, the user's note of a day, a day without a note (D-3225)");
}

#[test]
fn bug_ac271_fr_imp_10_ac3_another_daily_folder() {
    let line = imported_line(|root| edit(root, ".tegg/types/daily-note.yml", "folder: Daily\n", "folder: Deník\n"));
    assert_eq!(line, "Zápis z [2026-02-03](../Deník/2026-02-03.md), [2026-02-10](../Deník/2026-02-10.md) a [2026-02-20](../Deník/2026-02-20.md).", "the vault's own folder for daily notes");
}

#[test]
fn bug_ac271_fr_imp_10_ac3_the_usual_names_stay_as_they_were() {
    let line = imported_line(|_| {});
    assert_eq!(line, "Zápis z [2026-02-03](../Daily/2026-02-03.md), [2026-02-10](../Daily/2026-02-10.md) a [2026-02-20](../Daily/2026-02-20.md).");
}
