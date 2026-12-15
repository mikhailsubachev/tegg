//! Slice SM-2 (docs/contracts/standard-markdown-writing.md §1, D-3225): a standard link to a day without a note leads
//! where the note would be, in the vault's own folder; with file names that aren't dates there is no such path.

mod common;

use common::*;
use tegg_core::{Core, CoreOptions};

#[test]
fn bug_sm2_fr_fmt_14_day_path_follows_the_vaults_settings() {
    let sb = sandbox();
    let root = sb.base.join("Dny");
    for f in [".tegg/vault.yml", ".tegg/types/daily-note.yml"] {
        write_raw(&root, f, &std::fs::read(repo_root().join("tests/fixtures/vaults/new-empty").join(f)).expect("setup: new-empty"));
    }
    let core = Core::open(&root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("open");
    assert_eq!(core.day_path("2026-10-14").as_deref(), Some("Daily/2026-10-14.md"));
    assert_eq!(core.day_path("Plán webu"), None);

    let file = root.join(".tegg/types/daily-note.yml");
    let text = std::fs::read_to_string(&file).expect("the Daily Note type file");
    assert!(text.contains("folder: Daily\n"), "setup: {text}");
    std::fs::write(&file, text.replace("folder: Daily\n", "folder: Deník\n")).expect("write");
    drop(core);
    let core = Core::open(&root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("open again");
    assert_eq!(core.day_path("2026-10-14").as_deref(), Some("Deník/2026-10-14.md"));

    let file = root.join(".tegg/vault.yml");
    let text = std::fs::read_to_string(&file).expect("vault.yml");
    let kept: String = text.lines().filter(|l| !l.starts_with("daily-format:")).map(|l| format!("{l}\n")).collect();
    std::fs::write(&file, format!("{kept}daily-format: DD.MM.YYYY\n")).expect("write");
    assert_eq!(core.day_path("2026-10-14"), None, "`../Deník/14.10.2026.md` wouldn't name the day");
}
