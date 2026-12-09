//! `setup::folder_path` under My Drive and under a computer (contract android-sync §26.2; D-2824, FR-VLT-01 AC-33, AC-34).

use std::sync::Arc;
use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::setup::folder_path;
use tegg_sync::Remote;

fn remote() -> Arc<MemRemote> {
    MemRemote::new(Arc::new(FakeClock::new("2026-12-08T10:00:00Z")))
}

#[test]
fn folder_path_under_my_drive_starts_at_my_drive() {
    let r = remote();
    let root = r.root().unwrap();
    let tegg = r.mkdir(&root, "Tegg");
    let vault = r.mkdir(&tegg, "Čeština");
    assert_eq!(folder_path(r.as_ref(), &root, &root).unwrap(), ("My Drive".into(), None, vec![]));
    assert_eq!(folder_path(r.as_ref(), &root, &vault).unwrap(), ("My Drive/Tegg/Čeština".into(), Some(tegg.clone()), vec![tegg, root]));
}

#[test]
fn folder_path_under_a_computer_starts_at_the_computer() {
    let r = remote();
    let root = r.root().unwrap();
    let mac = r.computer("My Mac");
    let trezor = r.mkdir(&mac, "Trezor");
    let pages = r.mkdir(&trezor, "Pages");
    // The computer itself: no parent, so Back returns to the first page.
    assert_eq!(folder_path(r.as_ref(), &root, &mac).unwrap(), ("My Mac".into(), None, vec![]));
    assert_eq!(folder_path(r.as_ref(), &root, &trezor).unwrap(), ("My Mac/Trezor".into(), Some(mac.clone()), vec![mac.clone()]));
    assert_eq!(folder_path(r.as_ref(), &root, &pages).unwrap(), ("My Mac/Trezor/Pages".into(), Some(trezor.clone()), vec![trezor, mac]));
}
