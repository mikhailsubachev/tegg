//! New vaults write `review: true` for Quick Note and Daily Note (L4): docs/acceptance/types.md FR-TYP-12 AC-18
//! (D-3462). A vault made by `Vault::create` (`VaultKind::Empty`) has `.tegg/types/quick-note.yml` and
//! `daily-note.yml` with `review: true` and otherwise the bytes of tests/fixtures/vaults/new-vault/.tegg/types/ (that
//! fixture changes from `review: locked` to `review: true` with a `Fixture-Change` trailer in the build; this test reads
//! it with the one line normalised, so it holds before and after that change). Interface: docs/contracts/ms4-jobs.md
//! §16.1 (`crates/tegg-vault/src/new_vault.rs`). Written from the ACs and the contract only (D-61).

mod common;

use common::*;
use tegg_vault::*;

/// The fixture text with its `review:` line read as `review: true`.
fn fixture_on(name: &str) -> String {
    let t = std::fs::read_to_string(repo_root().join("tests/fixtures/vaults/new-vault/.tegg/types").join(name)).expect("setup: fixture");
    t.replacen("\nreview: locked\n", "\nreview: true\n", 1)
}

#[test]
fn fr_typ_12_ac18_new_vaults_write_review_true() {
    let sb = sandbox();
    let parent = sb.base.join("Dokumenty");
    std::fs::create_dir_all(&parent).expect("setup: parent");
    let created = Vault::create(&parent, "Trezor", VaultKind::Empty, &sb.dirs);
    assert!(created.is_ok(), "create: {:?}", created.err());
    let root = parent.join("Trezor");
    for name in ["quick-note.yml", "daily-note.yml"] {
        let got = std::fs::read_to_string(root.join(".tegg/types").join(name)).unwrap_or_default();
        assert!(got.lines().any(|l| l == "review: true"), "{name}: `review: true` (D-3462), got {:?}", got.lines().find(|l| l.starts_with("review:")));
        assert_eq!(got, fixture_on(name), "{name}: otherwise the bytes of new-vault/.tegg/types/{name}");
    }
}
