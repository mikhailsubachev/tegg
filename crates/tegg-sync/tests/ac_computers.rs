//! FR-VLT-01 AC-33, AC-34 (D-2821, D-2824): Computers in the Drive chooser, and a vault under a computer, through
//! docs/acceptance/android-sync.md and docs/contracts/android-sync.md §26.1.
//! - AC-33, L1d: `DriveRemote::computers` over `StubTransport`: one `files.list` query
//!   `mimeType='application/vnd.google-apps.folder' and 'me' in owners and trashed=false`, every page, keeping the
//!   folders without `parents` whose id isn't `root()`'s. Plus `MemRemote::computer` / `MemRemote::computers`, the fake
//!   the chooser's shell tests and AC-34 stand on.
//! - AC-34, L4s: the sync fixture at `My Mac/Trezor` (a computer, outside My Drive) pairs, runs and keeps syncing like a
//!   My Drive vault; `pairing.json`'s `folderPath` reads from the computer (§6.1, D-2787: it follows renames).
//!
//! Synthetic data only (D-62): computers `My Mac` and `My Laptop`, folders `Trezor`, `Dokumenty`. No test touches the
//! network or a Google account (D-60). Written from the ACs and the contract only (D-61).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use tegg_sync::drive::{DriveAuth, DriveRemote, TokenStore};
use tegg_sync::fakes::{FakeClock, MemRemote, Reply, StubTransport};
use tegg_sync::{Engine, EngineOptions, EntryKind, Method, Pairing, Remote, RemoteId, RemoteOp, RunMode, RunOutcome, RunReport, SyncStatus};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const PRAGUE: chrono_tz::Tz = chrono_tz::Europe::Prague;
const API: &str = "https://www.googleapis.com/drive/v3";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REFRESH: &str = "1//TEST-REFRESH";
const CLIENT: &str = "TEST-CLIENT.example.invalid";
const REDIRECT: &str = "app.tegg.preview:/oauth2redirect";
const COMPUTERS_Q: &str = "mimeType='application/vnd.google-apps.folder' and 'me' in owners and trashed=false";
const VYLET: &str = "Pages/Výlet.md";
const ROZ: &str = "Pages/Rozpočet výletu.md";
const MAPA: &str = "_attachments/mapa.png";
const WRITES: [RemoteOp; 5] = [RemoteOp::Create, RemoteOp::Update, RemoteOp::Trash, RemoteOp::Move, RemoteOp::CreateFolder];

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{} failed: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

// ------------------------------------------------------------------------------------------------ L1d helpers

#[derive(Default)]
struct MemStore(Mutex<Option<String>>);
impl TokenStore for MemStore {
    fn get(&self) -> Option<String> {
        self.0.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }
    fn put(&self, refresh: &str) -> std::io::Result<()> {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = Some(refresh.to_string());
        Ok(())
    }
    fn clear(&self) -> std::io::Result<()> {
        *self.0.lock().unwrap_or_else(|e| e.into_inner()) = None;
        Ok(())
    }
}

fn json_reply(status: u16, body: serde_json::Value) -> Reply {
    Reply { status, headers: vec![("content-type".into(), "application/json; charset=UTF-8".into())], body: body.to_string().into_bytes() }
}

fn pct_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' && i + 2 < b.len() {
            if let Ok(v) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(v);
                i += 3;
                continue;
            }
        }
        out.push(if b[i] == b'+' { b' ' } else { b[i] });
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}
/// (scheme://host/path, decoded query parameters).
fn split_url(url: &str) -> (String, BTreeMap<String, String>) {
    let (base, q) = url.split_once('?').unwrap_or((url, ""));
    let mut m = BTreeMap::new();
    for kv in q.split('&').filter(|s| !s.is_empty()) {
        let (k, v) = kv.split_once('=').unwrap_or((kv, ""));
        m.insert(pct_decode(k), pct_decode(v));
    }
    (base.to_string(), m)
}

fn folder_json(id: &str, name: &str, parent: Option<&str>) -> serde_json::Value {
    let mut v = serde_json::json!({
        "id": id, "name": name, "mimeType": "application/vnd.google-apps.folder", "trashed": false,
        "createdTime": "2026-10-14T07:00:00.000Z", "modifiedTime": "2026-10-14T07:00:00.000Z"
    });
    if let Some(p) = parent {
        v["parents"] = serde_json::json!([p]);
    }
    v
}

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-33 (L1d)

#[test]
fn fr_vlt_01_ac33_computers_in_the_chooser() {
    let clock = Arc::new(FakeClock::new(NOW));
    let stub = StubTransport::new();
    stub.on(Method::Post, TOKEN_URL, StubTransport::fixture("token-refresh"));
    let store = Arc::new(MemStore::default());
    ok!(store.put(REFRESH), "store");
    let auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), stub.clone(), store.clone(), clock.clone()));
    let drive = DriveRemote::new(auth, stub.clone());
    // My Drive is `TEST-root` (the fixture `root`).
    stub.on(Method::Get, &format!("{API}/files/root"), StubTransport::fixture("root"));
    // Two pages of owned folders: My Drive itself (Drive may list it, with no parent), the computers `My Mac` and
    // `My Laptop` (no parent), and folders with a parent (under My Drive or under a computer).
    stub.on(
        Method::Get,
        &format!("{API}/files?"),
        json_reply(
            200,
            serde_json::json!({
                "kind": "drive#fileList",
                "nextPageToken": "TEST-PAGE-2",
                "files": [
                    folder_json("TEST-root", "My Drive", None),
                    folder_json("TEST-mymac", "My Mac", None),
                    folder_json("TEST-trezor", "Trezor", Some("TEST-mymac")),
                    folder_json("TEST-tegg", "Tegg", Some("TEST-root")),
                ]
            }),
        ),
    );
    stub.on(
        Method::Get,
        &format!("{API}/files?"),
        json_reply(
            200,
            serde_json::json!({
                "kind": "drive#fileList",
                "files": [
                    folder_json("TEST-dokumenty", "Dokumenty", Some("TEST-mymac")),
                    folder_json("TEST-laptop", "My Laptop", None),
                    folder_json("TEST-skola", "Škola", Some("TEST-laptop")),
                ]
            }),
        ),
    );
    let got = ok!(drive.computers(), "DriveRemote::computers");
    let mut ids: Vec<(String, String)> = got.iter().map(|e| (e.id.0.clone(), e.name.clone())).collect();
    ids.sort();
    assert_eq!(
        ids,
        vec![("TEST-laptop".to_string(), "My Laptop".to_string()), ("TEST-mymac".to_string(), "My Mac".to_string())],
        "the computers are the folders without a parent from both pages, never My Drive itself"
    );
    assert!(got.iter().all(|e| e.kind == EntryKind::Folder && e.parent.is_none() && !e.trashed), "computers are live folders with no parent: {got:?}");

    let lists: Vec<BTreeMap<String, String>> = stub
        .requests()
        .into_iter()
        .filter(|r| r.method == Method::Get && split_url(&r.url).0 == format!("{API}/files"))
        .map(|r| split_url(&r.url).1)
        .collect();
    assert_eq!(lists.len(), 2, "one query, read page by page: two pages, two files.list requests");
    for (i, q) in lists.iter().enumerate() {
        assert_eq!(q.get("q").map(String::as_str), Some(COMPUTERS_Q), "page {}: the computers query", i + 1);
    }
    assert_eq!(lists[0].get("pageToken"), None, "the first page has no pageToken");
    assert_eq!(lists[1].get("pageToken").map(String::as_str), Some("TEST-PAGE-2"), "the second page asks for nextPageToken");
}

/// The fake the shell's chooser and AC-34 stand on (§26.1): `MemRemote::computer` makes a computer outside My Drive,
/// `computers` lists them, and folders under a computer list like folders under My Drive.
#[test]
fn fr_vlt_01_ac33_mem_remote_lists_computers() {
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock);
    let my = remote.my_drive();
    let _tegg = remote.mkdir(&my, "Tegg");
    let mac = remote.computer("My Mac");
    let laptop = remote.computer("My Laptop");
    let trezor = remote.mkdir(&mac, "Trezor");
    let dokumenty = remote.mkdir(&mac, "Dokumenty");
    let mut got: Vec<(RemoteId, String)> = ok!(remote.computers(), "MemRemote::computers").into_iter().map(|e| (e.id, e.name)).collect();
    got.sort_by(|a, b| a.1.cmp(&b.1));
    assert_eq!(got, vec![(laptop.clone(), "My Laptop".to_string()), (mac.clone(), "My Mac".to_string())], "both computers, never My Drive");
    assert_eq!(remote.entry(&mac).parent, None, "a computer has no parent");
    assert!(!ok!(remote.folders(&my), "My Drive's folders").iter().any(|e| e.id == mac || e.id == laptop), "a computer isn't a folder of My Drive");
    let mut under: Vec<(RemoteId, String)> = ok!(remote.folders(&mac), "My Mac's folders").into_iter().map(|e| (e.id, e.name)).collect();
    under.sort_by(|a, b| a.1.cmp(&b.1));
    assert_eq!(under, vec![(dokumenty, "Dokumenty".to_string()), (trezor.clone(), "Trezor".to_string())], "My Mac's folders");
    assert_eq!(ok!(remote.get(&trezor), "get Trezor").parent, Some(mac), "Trezor's parent is the computer");
}

// ------------------------------------------------------------------------------------------------ L4s fixtures

fn repo() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn walk(dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
    fn rec(base: &Path, dir: &Path, prefix: &str, skip_root: &[&str], out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            let rel = tegg_format::nfc(&p.strip_prefix(base).map(|r| r.to_string_lossy().replace('\\', "/")).unwrap_or_default());
            if p.is_dir() {
                rec(base, &p, prefix, skip_root, out);
            } else if !(dir == base && skip_root.contains(&rel.as_str())) {
                out.insert(format!("{prefix}{rel}"), std::fs::read(&p).unwrap_or_default());
            }
        }
    }
    rec(dir, dir, prefix, skip_root, out);
}
/// `shell/` + `new-empty/.tegg/` + `sync/` (§14.1), NFC paths, without the overlay's README and generator.
fn fixture_tree() -> BTreeMap<String, Vec<u8>> {
    let fx = repo().join("tests/fixtures/vaults");
    let mut t = BTreeMap::new();
    walk(&fx.join("shell"), "", &[], &mut t);
    walk(&fx.join("new-empty/.tegg"), ".tegg/", &[], &mut t);
    walk(&fx.join("sync"), "", &["README.md", "make-media.mjs"], &mut t);
    assert!(t.contains_key(VYLET) && t.contains_key(ROZ) && t.contains_key(MAPA) && t.contains_key(".tegg/vault.yml"), "setup: the sync fixture loads ({} files)", t.len());
    t
}
fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    let mut t = BTreeMap::new();
    walk(root, "", &[], &mut t);
    t.retain(|p, _| !p.ends_with(".tegg-tmp"));
    t
}
/// RA20 restated by the test: `.md` anywhere and everything under `.tegg/`.
fn full_class(p: &str) -> bool {
    p.starts_with(".tegg/") || p.to_lowercase().ends_with(".md")
}
fn folder_path(state: &Path) -> Option<String> {
    let s = std::fs::read_to_string(state.join("pairing.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&s).ok()?;
    v.get("folderPath").and_then(|p| p.as_str()).map(str::to_string)
}

// ------------------------------------------------------------------------------------------------ FR-VLT-01 AC-34 (L4s)

#[test]
fn fr_vlt_01_ac34_vault_under_a_computer_syncs() {
    let tree = fixture_tree();
    let clock = Arc::new(FakeClock::new(NOW));
    let remote = MemRemote::new(clock.clone());
    let my = remote.my_drive();
    let mac = remote.computer("My Mac");
    let _laptop = remote.computer("My Laptop");
    let trezor = remote.mkdir(&mac, "Trezor");
    let _dokumenty = remote.mkdir(&mac, "Dokumenty");
    for (p, b) in &tree {
        remote.put_path(&trezor, p, b);
    }
    assert!(remote.id_at(&trezor, VYLET).is_some(), "setup: Drive holds the fixture under My Mac/Trezor");
    assert_eq!(remote.id_at(&my, VYLET), None, "setup: nothing of the vault is in My Drive");

    let tmp = ok!(tempfile::tempdir(), "tempdir");
    let files = tmp.path().join("files");
    let root = files.join("synced/Trezor");
    let state = files.join("sync/0000000000000000");
    let dirs = AppDirs { root: files.clone() };
    let engine = ok!(
        Engine::open(EngineOptions { remote: remote.clone(), state_dir: state.clone(), clock: clock.clone(), tz: PRAGUE, hooks: None, report: None, progress: None, transfers: 1 }),
        "Engine::open"
    );
    ok!(
        engine.pair(Pairing {
            root: root.clone(),
            name: "Trezor".into(),
            account_id: "TEST-PERM".into(),
            email: "test@example.invalid".into(),
            folder_id: trezor.clone(),
            folder_path: "My Mac/Trezor".into(),
            ancestors: vec![mac.clone()],
            paired_at: NOW.into(),
            first_run_done: false,
        }),
        "Engine::pair"
    );

    // Pairing runs AC-31's first run: every Full file down, On demand files recorded, zero writes to Drive.
    let first = engine.first_run(&root, &dirs);
    assert_eq!(first.outcome, RunOutcome::Settled, "the first run under a computer settles: {first:?}");
    let writes: Vec<_> = remote.log().into_iter().filter(|(op, _, _)| WRITES.contains(op)).collect();
    assert_eq!(writes, vec![], "a first run sends zero write requests to Drive");
    let want: BTreeMap<String, Vec<u8>> = tree.iter().filter(|(p, _)| full_class(p)).map(|(p, b)| (p.clone(), b.clone())).collect();
    assert_eq!(local_tree(&root), want, "every Full file is down, nothing else");
    assert!(engine.remote_only().iter().any(|o| o.path == MAPA), "On demand files are recorded");
    assert_eq!(folder_path(&state).as_deref(), Some("My Mac/Trezor"), "Settings › Sync's folder: My Mac/Trezor");

    let vault = ok!(Vault::open(&root, &dirs), "Vault::open of the synced folder");
    let run = |what: &str| -> RunReport {
        let r = engine.run(&vault, RunMode::Full);
        assert_eq!(r.outcome, RunOutcome::Settled, "{what}: the run settles: {r:?}");
        r
    };

    // A note changed on Drive under My Mac/Trezor is downloaded by the next run.
    let vylet_id = ok!(remote.id_at(&trezor, VYLET).ok_or("missing"), "Drive's Výlet");
    let mac_bytes = String::from_utf8_lossy(&tree[VYLET]).replace("Plán cesty.", "Plán cesty z počítače My Mac.").into_bytes();
    assert_ne!(mac_bytes, tree[VYLET], "setup: the Drive edit changes Výlet");
    remote.edit(&vylet_id, &mac_bytes);
    remote.clear_log();
    run("a Drive change under the computer");
    assert_eq!(std::fs::read(root.join(VYLET)).ok(), Some(mac_bytes.clone()), "the phone's Výlet holds Drive's bytes");
    assert_eq!(
        remote.log().into_iter().filter(|(op, _, _)| *op == RemoteOp::Download).map(|(_, id, _)| id).collect::<Vec<_>>(),
        vec![Some(vylet_id.clone())],
        "one download of Výlet"
    );

    // A note changed on the phone is uploaded into My Mac/Trezor, never into My Drive.
    let roz_id = ok!(remote.id_at(&trezor, ROZ).ok_or("missing"), "Drive's Rozpočet výletu");
    let roz = String::from_utf8_lossy(&tree[ROZ]).replace("Vlak 400 Kč.", "Vlak 450 Kč.").into_bytes();
    assert_ne!(roz, tree[ROZ], "setup: the phone edit changes Rozpočet výletu");
    let base = ok!(vault.version(ROZ), "version of Rozpočet výletu");
    ok!(vault.write(ROZ, &roz, base.as_ref()), "phone save of Rozpočet výletu");
    let nakup = "Mléko, chléb, žluté papriky.\n".as_bytes();
    ok!(vault.create_exact("Quick Notes/Nákup.md", nakup), "phone create of Nákup");
    remote.clear_log();
    run("phone edits under the computer");
    assert_eq!(remote.ids_at(&trezor, ROZ), vec![roz_id.clone()], "Rozpočet výletu is updated in place under My Mac/Trezor");
    assert_eq!(remote.bytes(&roz_id), roz, "Drive's Rozpočet výletu holds the phone's bytes");
    let nakup_id = ok!(remote.id_at(&trezor, "Quick Notes/Nákup.md").ok_or("missing"), "Nákup on Drive under My Mac/Trezor");
    assert_eq!(remote.bytes(&nakup_id), nakup.to_vec(), "Drive's Nákup holds the phone's bytes");
    assert_eq!(remote.entry(&nakup_id).parent, remote.id_at(&trezor, "Quick Notes"), "Nákup is in My Mac/Trezor/Quick Notes");
    assert_eq!(remote.tree(&my), BTreeMap::new(), "nothing is uploaded into My Drive");

    // My Mac/Trezor renamed to Trezor 2 on Drive keeps syncing; Settings › Sync shows My Mac/Trezor 2.
    remote.mv(&trezor, &mac, "Trezor 2");
    run("the folder renamed on Drive");
    let again = String::from_utf8_lossy(&mac_bytes).replace("z počítače My Mac.", "po přejmenování.").into_bytes();
    remote.edit(&vylet_id, &again);
    run("an edit after the rename");
    assert_eq!(std::fs::read(root.join(VYLET)).ok(), Some(again), "it keeps syncing after the rename");
    assert_eq!(folder_path(&state).as_deref(), Some("My Mac/Trezor 2"), "Settings › Sync's folder follows the rename");

    // Trezor trashed on Drive: `The vault's Drive folder can't be found`, nothing changes on the phone.
    let before = local_tree(&root);
    remote.trash(&trezor);
    let r = engine.run(&vault, RunMode::Full);
    assert_eq!(r.outcome, RunOutcome::Stopped(SyncStatus::FolderGone), "the trashed folder stops the run with FolderGone");
    assert_eq!(engine.status(), SyncStatus::FolderGone, "the status is `The vault's Drive folder can't be found`");
    assert_eq!(local_tree(&root), before, "nothing on the phone changes");
}
