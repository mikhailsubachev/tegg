//! The owner's report on 0.28.0 (2027-01-02): on Android the app never opens on its home, even when that was the last page.
//! D-3618, FR-HOM-04 AC-3: the phone's Menu page is recorded as the last page; it is not an opened note (D-138).

mod common;

use std::time::{Duration, SystemTime};

use common::{repo_root, sandbox};
use tegg_core::{Core, CoreOptions};

#[test]
fn bug_v0280_fr_hom_04_ac3_the_menu_page_is_kept_as_the_last_page() {
    let sb = sandbox();
    let root = sb.base.join("Čtení");
    std::fs::create_dir_all(root.join("Pages")).expect("setup: vault");
    std::fs::create_dir_all(root.join(".tegg")).expect("setup: .tegg");
    std::fs::copy(repo_root().join("tests/fixtures/vaults/new-empty/.tegg/vault.yml"), root.join(".tegg/vault.yml")).expect("setup: vault.yml");
    std::fs::write(root.join("Pages/Psaní.md"), "---\ntype: page\ntitle: Psaní\n---\nText\n").expect("setup: note");
    let open = || {
        let c = Core::open(&root, &sb.dirs, CoreOptions { watch: false, sync: None }).expect("setup: open");
        let _ = c.wait_idle(Duration::from_secs(20));
        c
    };

    let core = open();
    core.record_open("Pages/Psaní.md", SystemTime::now());
    core.record_menu();
    assert_eq!(core.last_opened(), Some(("menu".to_string(), None)), "the Menu page is the last page");
    drop(core);

    let core = open();
    assert_eq!(core.last_opened(), Some(("menu".to_string(), None)), "and still after a restart");
    core.record_open("Pages/Psaní.md", SystemTime::now());
    assert_eq!(core.last_opened().map(|l| l.0), Some("Pages/Psaní.md".to_string()), "a note opened later is the last page again");
}
