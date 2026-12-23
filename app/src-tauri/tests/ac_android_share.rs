//! Slice SH, L4s on the Mac host: docs/acceptance/android-share.md FR-CAP-08 AC-42 "Sync": in a synced vault the files a
//! saved share wrote (note, attachment, object) are on the remote after the next run; offline they are kept and upload
//! at the run after. The save goes through `tegg_core::share` (docs/contracts/android-share.md §4, §7); the engine runs
//! on `MemRemote`. "Without Tegg being opened again" (the shell sending `Wrote` after the write, §5.3) is the LA test's.
//! No test touches the network (D-60). Written from the ACs and the contract only (D-61).

use std::path::PathBuf;
use std::sync::Arc;
use std::time::Duration;

use serde_json::json;
use tegg_core::share::{ShareDraft, ShareSave, ShareStore};
use tegg_core::{Core, CoreOptions};
use tegg_sync::fakes::{FakeClock, MemRemote};
use tegg_sync::{Engine, EngineOptions, Pairing, RunMode, RunOutcome};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-12-23T10:15:00+01:00";
const ID: &str = "01JSH000000000000000000001";

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}

struct Dir(PathBuf);
impl Drop for Dir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

#[test]
fn fr_cap_08_ac42_saved_share_uploads() {
    let dir = Dir(std::env::temp_dir().join(format!("tegg-sh-ac42-{}", std::process::id())));
    let _ = std::fs::remove_dir_all(&dir.0);
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let tegg = remote.mkdir(&my, "Tegg");
    let folder = remote.mkdir(&tegg, "sync");
    remote.put_path(&folder, ".tegg/vault.yml", b"version: 1\ndefault-type: Quick Note\n");
    remote.put_path(&folder, ".tegg/types/quick-note.yml", &std::fs::read(repo().join("tests/fixtures/vaults/new-empty/.tegg/types/quick-note.yml")).expect("setup: type"));
    remote.put_path(&folder, ".tegg/types/image.yml", &std::fs::read(repo().join("tests/fixtures/vaults/new-empty/.tegg/types/image.yml")).expect("setup: type"));
    let files = dir.0.join("files");
    let root = files.join("synced/sync");
    let dirs = AppDirs { root: files.clone() };
    let engine = match Engine::open(EngineOptions {
        remote: remote.clone(),
        state_dir: files.join("sync/0000000000000000"),
        clock,
        tz: chrono_tz::Europe::Prague,
        hooks: None,
        report: None,
        progress: None,
        transfers: 4,
    }) {
        Ok(e) => e,
        Err(_) => panic!("setup: Engine::open"),
    };
    let paired = engine.pair(Pairing {
        root: root.clone(),
        name: "sync".into(),
        account_id: "TEST-PERM".into(),
        email: "test@example.invalid".into(),
        folder_id: folder.clone(),
        folder_path: "My Drive/Tegg/sync".into(),
        ancestors: vec![tegg, my],
        paired_at: NOW.into(),
        first_run_done: false,
    });
    assert!(paired.is_ok(), "setup: Engine::pair");
    assert_eq!(engine.first_run(&root, &dirs).outcome, RunOutcome::Settled, "setup: first run");

    // The share, saved into the synced vault.
    let jpg = std::fs::read(repo().join("tests/fixtures/media/plain.jpg")).expect("setup: jpg");
    let share = files.join("share");
    let entry = share.join("0000000001");
    std::fs::create_dir_all(&entry).expect("setup: entry");
    std::fs::write(entry.join("f0"), &jpg).expect("setup: copy");
    let meta = json!({ "v": 1, "action": "android.intent.action.SEND", "mimeType": "image/jpeg",
        "text": "Truhlík je hotový", "subject": null, "title": null, "processText": null,
        "files": [ { "name": "Truhlík.jpg", "size": jpg.len(), "error": null } ] });
    std::fs::write(entry.join("share.json"), serde_json::to_vec(&meta).expect("json")).expect("setup: share.json");
    let note = format!("---\nid: {ID}  \ntype: quick-note  \ntitle: Truhlík je hotový  \nreview: unreviewed  \ncreated: {NOW}  \nmodified: {NOW}  \n\n---\n");
    {
        let core = match Core::open(&root, &dirs, CoreOptions { watch: false, sync: None }) {
            Ok(c) => c,
            Err(e) => panic!("setup: Core::open: {e:?}"),
        };
        assert!(core.wait_idle(Duration::from_secs(60)), "setup: indexing idle");
        let store = ShareStore::open(&share);
        let draft = ShareDraft { type_key: None, title: "Truhlík je hotový".into(), text: String::new(), tags: vec![], removed: vec![], note_id: ID.into() };
        let _ = store.set_draft("0000000001", &draft);
        let req = ShareSave { type_key: "quick-note", title: "Truhlík je hotový", bytes: note.as_bytes(), files: &[0], now: chrono::DateTime::parse_from_rfc3339(NOW).expect("setup: now").into(), zone_date: "2026-12-23" };
        let saved = core.share_save(&store, "0000000001", req, &|_, _| Ok(()));
        assert!(saved.is_ok(), "Save writes the share into the synced vault: {saved:?}");
    }
    let vault = match Vault::open(&root, &dirs) {
        Ok(v) => v,
        Err(_) => panic!("setup: Vault::open"),
    };
    let want = ["Quick Notes/Truhlík je hotový.md", "_attachments/Truhlík.jpg", "Images/Truhlík.md"];
    // Offline: kept.
    remote.offline(true);
    let _ = engine.run(&vault, RunMode::Full);
    remote.offline(false);
    assert!(want.iter().all(|p| !remote.tree(&folder).contains_key(*p)), "offline: nothing uploaded");
    assert!(want.iter().all(|p| root.join(p).exists()), "offline: the files are kept");
    // The next run.
    assert_eq!(engine.run(&vault, RunMode::Full).outcome, RunOutcome::Settled, "the next run settles");
    let tree = remote.tree(&folder);
    for p in want {
        let local = std::fs::read(root.join(p)).expect("local file");
        assert_eq!(tree.get(p), Some(&vec![local]), "{p} is on the remote, complete and once");
    }
    assert_eq!(tree.get("_attachments/Truhlík.jpg"), Some(&vec![jpg]), "the attachment byte for byte");
}
