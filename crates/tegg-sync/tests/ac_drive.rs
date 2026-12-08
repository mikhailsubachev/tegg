//! Slice AND-4, L1d (the Drive adapter over `StubTransport`) and NFR-SEC-01 AC-7's L1 part:
//! docs/acceptance/android-sync.md FR-SYN-20 AC-3, AC-4, AC-8, AC-11, AC-12, AC-15, FR-FMT-07 AC-42, AR-04 AC-5,
//! NFR-SEC-01 AC-7, AC-8 (the L1d parts), through docs/contracts/android-sync.md §3, §4, §8, §9.2, §14.2.
//!
//! The replies are the synthetic Drive JSON of `tests/fixtures/sync/drive/` (ids `TEST-…`, tokens `ya29.TEST-ACCESS`
//! and `1//TEST-REFRESH`). No test opens a socket: every request goes to `StubTransport` or to this file's `HttpDrive`, a
//! Drive v3 HTTP emulator over `MemRemote` used for AR-04 AC-5's "same results" part. Requests are compared by method,
//! path and decoded query parameters (order-free), never by raw URL text. Written from the ACs and the contract only
//! (D-61).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use tegg_sync::drive::{allowed_url, pkce_challenge, DriveAuth, DriveRemote, TokenStore};
use tegg_sync::fakes::{FakeClock, MemRemote, Reply, StubTransport};
use tegg_sync::{
    Clock, Cursor, Engine, EngineOptions, EntryKind, HttpRequest, HttpResponse, Method, Pairing, Remote, RemoteEntry, RemoteError,
    RemoteId, RunMode, RunOutcome, SkippedKind, Transport, TransportError,
};
use tegg_vault::{AppDirs, Vault};

const NOW: &str = "2026-10-14T12:00:00+02:00";
const API: &str = "https://www.googleapis.com/drive/v3";
const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
const REVOKE_URL: &str = "https://oauth2.googleapis.com/revoke";
const ACCESS: &str = "ya29.TEST-ACCESS";
const REFRESH: &str = "1//TEST-REFRESH";
const CLIENT: &str = "TEST-CLIENT.example.invalid";
const REDIRECT: &str = "app.tegg.preview:/oauth2redirect";
const VERIFIER: &str = "Tegg-TEST-verifier-0123456789-abcdefghijklmn";
/// base64url(SHA-256(VERIFIER)) without padding, computed with `openssl dgst -sha256 -binary | base64`.
const CHALLENGE: &str = "sXBz-sqBZOKEe4mAnvGDQE7ntv8QSGsIdExlUv4jKws";
const MIB: usize = 1024 * 1024;

// ------------------------------------------------------------------------------------------------ helpers

macro_rules! ok {
    ($e:expr, $what:expr) => {
        match $e {
            Ok(v) => v,
            Err(e) => {
                assert!(false, "{}: {:?}", $what, e);
                unreachable!()
            }
        }
    };
}

/// A fixture reply; the positive control that `StubTransport::fixture` read it.
fn fx(name: &str) -> Reply {
    let r = StubTransport::fixture(name);
    assert!(r.status >= 200 && r.status < 600, "StubTransport::fixture(\"{name}\") reads tests/fixtures/sync/drive/{name}.json (status {})", r.status);
    r
}
fn json_reply(status: u16, body: serde_json::Value) -> Reply {
    Reply { status, headers: vec![("content-type".into(), "application/json; charset=UTF-8".into())], body: body.to_string().into_bytes() }
}

/// An in-memory token store (the shell's is the Keystore, §11.2).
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

struct Fx {
    clock: Arc<FakeClock>,
    stub: Arc<StubTransport>,
    store: Arc<MemStore>,
    auth: Arc<DriveAuth>,
    drive: DriveRemote,
}

/// A signed-in adapter (the store holds the refresh token; the token endpoint answers `token-refresh`).
fn signed_in() -> Fx {
    signed_in_with(fx("token-refresh"))
}

/// Signed in, with `token` as the token endpoint's first reply (the stub answers a route's replies in order, D-2789).
fn signed_in_with(token: Reply) -> Fx {
    let clock = Arc::new(FakeClock::new(NOW));
    let stub = StubTransport::new();
    stub.on(Method::Post, TOKEN_URL, token);
    let store = Arc::new(MemStore::default());
    ok!(store.put(REFRESH), "store");
    let auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), stub.clone(), store.clone(), clock.clone()));
    let drive = DriveRemote::new(auth.clone(), stub.clone());
    Fx { clock, stub, store, auth, drive }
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
fn form(body: &[u8]) -> BTreeMap<String, String> {
    split_url(&format!("?{}", String::from_utf8_lossy(body))).1
}
fn header<'a>(r: &'a HttpRequest, name: &str) -> Option<&'a str> {
    r.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
}
fn drive_requests(stub: &StubTransport) -> Vec<HttpRequest> {
    stub.requests().into_iter().filter(|r| r.url.starts_with("https://www.googleapis.com/")).collect()
}
fn token_posts(stub: &StubTransport) -> usize {
    stub.requests().iter().filter(|r| r.method == Method::Post && r.url.starts_with(TOKEN_URL)).count()
}
fn find(hay: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    if needle.is_empty() || hay.len() < needle.len() {
        return None;
    }
    (from..=hay.len() - needle.len()).find(|&i| &hay[i..i + needle.len()] == needle)
}
/// The parts of a `multipart/related` body: (headers text, content).
fn multipart(content_type: &str, body: &[u8]) -> Vec<(String, Vec<u8>)> {
    let Some(boundary) = content_type.split(';').map(str::trim).find_map(|p| p.strip_prefix("boundary=")) else { return Vec::new() };
    let boundary = boundary.trim_matches('"');
    let delim = format!("--{boundary}").into_bytes();
    let mut parts = Vec::new();
    let mut at = match find(body, &delim, 0) {
        Some(i) => i + delim.len(),
        None => return parts,
    };
    loop {
        if body[at..].starts_with(b"--") {
            break;
        }
        let start = if body[at..].starts_with(b"\r\n") { at + 2 } else { at };
        let Some(next) = find(body, &[b"\r\n".as_slice(), &delim].concat(), start) else { break };
        let part = &body[start..next];
        let Some(sep) = find(part, b"\r\n\r\n", 0) else { break };
        parts.push((String::from_utf8_lossy(&part[..sep]).into_owned(), part[sep + 4..].to_vec()));
        at = next + 2 + delim.len();
    }
    parts
}
fn entry(id: &str, name: &str, parent: &str, kind: EntryKind, size: Option<u64>, md5: Option<&str>, created: &str, modified: &str, trashed: bool) -> RemoteEntry {
    RemoteEntry {
        id: RemoteId(id.into()),
        name: name.into(),
        parent: Some(RemoteId(parent.into())),
        kind,
        size,
        checksum: md5.map(str::to_string),
        created: created.into(),
        modified: modified.into(),
        trashed,
    }
}
fn md(id: &str, name: &str, parent: &str, size: u64, md5: &str, created: &str, modified: &str, trashed: bool) -> RemoteEntry {
    entry(id, name, parent, EntryKind::File, Some(size), Some(md5), created, modified, trashed)
}
const T0: &str = "2026-10-14T07:00:00.000Z";

/// Compares RFC 3339 instants as instants (the adapter may drop the `.000`).
fn same_instant(a: &str, b: &str) -> bool {
    match (chrono::DateTime::parse_from_rfc3339(a), chrono::DateTime::parse_from_rfc3339(b)) {
        (Ok(x), Ok(y)) => x == y,
        _ => a == b,
    }
}
fn assert_entry(got: &RemoteEntry, want: &RemoteEntry, what: &str) {
    assert_eq!(
        (&got.id, &got.name, &got.parent, &got.kind, got.size, &got.checksum, got.trashed),
        (&want.id, &want.name, &want.parent, &want.kind, want.size, &want.checksum, want.trashed),
        "{what}"
    );
    assert!(same_instant(&got.created, &want.created) && same_instant(&got.modified, &want.modified), "{what}: times {} / {}", got.created, got.modified);
}

/// A transport that is down (`Offline`, `Timeout`, `Refused`).
struct Down(TransportError, Mutex<usize>);
impl Transport for Down {
    fn send(&self, _req: &HttpRequest) -> Result<HttpResponse, TransportError> {
        *self.1.lock().unwrap_or_else(|e| e.into_inner()) += 1;
        Err(self.0.clone())
    }
}

/// Every `Remote` call once, against fixture replies; returns the adapter's requests.
fn every_call(f: &Fx) -> Vec<String> {
    let s = &f.stub;
    s.on(Method::Get, &format!("{API}/about"), fx("about"));
    s.on(Method::Get, &format!("{API}/files/root"), fx("root"));
    s.on(Method::Get, &format!("{API}/files/TEST-vylet?fields"), json_reply(200, serde_json::json!({"id":"TEST-vylet","name":"Výlet.md","mimeType":"text/markdown","md5Checksum":"41e1b84de83f17d0f29ff4c167cad623","size":"197","parents":["TEST-pages"],"trashed":false,"createdTime":T0,"modifiedTime":T0})));
    s.on(Method::Get, &format!("{API}/files/TEST-vylet?alt=media"), Reply { status: 200, headers: vec![], body: b"Pl\xc3\xa1n cesty.\n".to_vec() });
    s.on(Method::Get, &format!("{API}/files?"), fx("children-same-name"));
    s.on(Method::Get, &format!("{API}/changes/startPageToken"), fx("start-page-token"));
    s.on(Method::Get, &format!("{API}/changes?"), fx("changes-a-update"));
    s.on(Method::Post, &format!("{UPLOAD}/files?uploadType=multipart"), fx("create"));
    s.on(Method::Post, &format!("{UPLOAD}/files?uploadType=resumable"), fx("resumable-start"));
    s.on(Method::Put, &format!("{UPLOAD}/files?uploadType=resumable&upload_id=TEST-UPLOAD"), fx("resumable-done"));
    s.on(Method::Patch, &format!("{UPLOAD}/files/TEST-vylet?uploadType=media"), fx("update"));
    s.on(Method::Patch, &format!("{UPLOAD}/files/TEST-vylet?uploadType=resumable"), fx("resumable-start"));
    s.on(Method::Post, &format!("{API}/files?"), fx("folder-create"));
    s.on(Method::Patch, &format!("{API}/files/TEST-rozpocet?"), fx("move"));
    s.on(Method::Patch, &format!("{API}/files/TEST-bezid?"), fx("trash"));
    s.on(Method::Get, &format!("{API}/files/TEST-vylet/revisions?"), fx("revisions"));
    s.on(Method::Get, &format!("{API}/files/TEST-vylet/revisions/TEST-r2?alt=media"), Reply { status: 200, headers: vec![], body: b"Star\xc3\xa1 verze.\n".to_vec() });
    let d = &f.drive;
    let id = |s: &str| RemoteId(s.into());
    let mut out: Vec<u8> = Vec::new();
    let mut log = Vec::new();
    log.push(format!("{:?}", d.account().map(|_| ())));
    log.push(format!("{:?}", d.root().map(|_| ())));
    log.push(format!("{:?}", d.get(&id("TEST-vylet")).map(|_| ())));
    log.push(format!("{:?}", d.children(&id("TEST-pages")).map(|_| ())));
    log.push(format!("{:?}", d.folders(&id("TEST-vault")).map(|_| ())));
    log.push(format!("{:?}", d.find(&id("TEST-pages"), "Zápis.md").map(|_| ())));
    log.push(format!("{:?}", d.start_cursor().map(|_| ())));
    log.push(format!("{:?}", d.changes(&Cursor("100".into())).map(|_| ())));
    log.push(format!("{:?}", d.download(&id("TEST-vylet"), &mut out).map(|_| ())));
    log.push(format!("{:?}", d.create(&id("TEST-pages"), "Nová.md", b"Nov\xc3\xa1.\n").map(|_| ())));
    log.push(format!("{:?}", d.create(&id("TEST-attachments"), "velký.bin", &vec![7u8; 6 * MIB]).map(|_| ())));
    log.push(format!("{:?}", d.update(&id("TEST-vylet"), b"Pl\xc3\xa1n.\n").map(|_| ())));
    log.push(format!("{:?}", d.update(&id("TEST-vylet"), &vec![8u8; 6 * MIB]).map(|_| ())));
    log.push(format!("{:?}", d.create_folder(&id("TEST-vault"), "Recepty").map(|_| ())));
    log.push(format!("{:?}", d.move_to(&id("TEST-rozpocet"), &id("TEST-pages"), &id("TEST-trash-pages"), "Rozpočet výletu.md").map(|_| ())));
    log.push(format!("{:?}", d.trash(&id("TEST-bezid")).map(|_| ())));
    log.push(format!("{:?}", d.revisions(&id("TEST-vylet")).map(|_| ())));
    log.push(format!("{:?}", d.download_revision(&id("TEST-vylet"), "TEST-r2", &mut out).map(|_| ())));
    log
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-3

#[test]
fn fr_syn_20_ac3_drive_adapter_never_deletes() {
    let f = signed_in();
    let log = every_call(&f);
    let reqs = drive_requests(&f.stub);
    assert!(reqs.len() >= 18, "positive control: every Remote call sent its requests ({} sent; results {log:?})", reqs.len());
    for r in &reqs {
        let (base, q) = split_url(&r.url);
        assert!(!base.contains("emptyTrash") && !base.to_ascii_lowercase().contains("delete"), "no permanent delete: {:?} {}", r.method, r.url);
        assert!(!q.contains_key("supportsAllDrives") && q.get("corpora").map(String::as_str) != Some("allDrives"), "no shared drives: {}", r.url);
        assert_eq!(header(r, "Authorization"), Some(format!("Bearer {ACCESS}").as_str()), "every Drive request is authorized: {}", r.url);
    }
    // Tegg's delete on Drive is the trash: a PATCH of `trashed: true` on the same file.
    let trash: Vec<&HttpRequest> = reqs.iter().filter(|r| split_url(&r.url).0 == format!("{API}/files/TEST-bezid")).collect();
    assert_eq!(trash.len(), 1, "one request for the trash");
    assert_eq!(trash[0].method, Method::Patch, "the trash is a PATCH");
    let body: serde_json::Value = serde_json::from_slice(&trash[0].body).unwrap_or(serde_json::Value::Null);
    assert_eq!(body, serde_json::json!({"trashed": true}), "the trash sets `trashed: true` and nothing else");
    let t = f.drive.trash(&RemoteId("TEST-bezid".into()));
    assert!(matches!(&t, Ok(e) if e.trashed && e.id == RemoteId("TEST-bezid".into())), "the trash answers the same file, trashed: {t:?}");
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-4

#[test]
fn fr_syn_20_ac4_change_pages_parse() {
    let f = signed_in();
    let page = |name: &str| {
        let f = signed_in();
        f.stub.on(Method::Get, &format!("{API}/changes?"), fx(name));
        let p = f.drive.changes(&Cursor("100".into()));
        (f, p)
    };
    // The request (§8.1).
    let (g, p) = page("changes-a-update");
    let p = ok!(p, "changes (a)");
    let req = drive_requests(&g.stub);
    assert_eq!(req.len(), 1, "one request for one page");
    let (base, q) = split_url(&req[0].url);
    assert_eq!((req[0].method, base.as_str()), (Method::Get, format!("{API}/changes").as_str()), "GET API/changes");
    for (k, v) in [("pageToken", "100"), ("spaces", "drive"), ("includeRemoved", "true"), ("pageSize", "1000")] {
        assert_eq!(q.get(k).map(String::as_str), Some(v), "changes: {k}={v}");
    }
    // D-2825: no `restrictToMyDrive`, so changes under Drive's Computers are reported (FR-VLT-01 AC-34).
    assert_eq!(q.get("restrictToMyDrive"), None, "changes: no restrictToMyDrive (D-2825)");
    let fields = q.get("fields").cloned().unwrap_or_default();
    for w in ["nextPageToken", "newStartPageToken", "removed", "fileId", "md5Checksum", "parents", "trashed", "mimeType", "size", "createdTime", "modifiedTime"] {
        assert!(fields.contains(w), "changes asks for `{w}`: {fields}");
    }
    // (a) one Mac save: the same id, a new md5.
    assert_eq!((p.next.clone(), p.new_start.clone()), (None, Some(Cursor("101".into()))), "(a) cursors");
    assert_eq!(p.changes.len(), 1, "(a) one change");
    assert_eq!(p.changes[0].id, RemoteId("TEST-vylet".into()), "(a) the same id");
    let e = p.changes[0].entry.clone();
    assert!(e.is_some(), "(a) the change has its file");
    assert_entry(&e.unwrap_or_else(|| md("", "", "", 0, "", T0, T0, false)), &md("TEST-vylet", "Výlet.md", "TEST-pages", 204, "390b03fff76d96eefb359e0b4b7bf4e9", T0, "2026-10-14T09:59:00.000Z", false), "(a)");
    // (b) trashed + a new id with the new bytes, one page.
    let (_g, p) = page("changes-b-trash-and-new");
    let p = ok!(p, "changes (b)");
    let got: Vec<(String, Option<bool>, Option<String>)> = p.changes.iter().map(|c| (c.id.0.clone(), c.entry.as_ref().map(|e| e.trashed), c.entry.as_ref().and_then(|e| e.checksum.clone()))).collect();
    assert_eq!(
        got,
        vec![
            ("TEST-vylet".into(), Some(true), Some("41e1b84de83f17d0f29ff4c167cad623".into())),
            ("TEST-vylet-b".into(), Some(false), Some("390b03fff76d96eefb359e0b4b7bf4e9".into())),
        ],
        "(b) the old id trashed (never `removed`), the new id live, in Drive's order"
    );
    // (d) a temp file, then renamed over the old one.
    let (_g, p1) = page("changes-d-temp-1");
    let p1 = ok!(p1, "changes (d1)");
    assert_eq!(p1.new_start, Some(Cursor("101".into())), "(d1) cursor 101");
    assert_eq!(p1.changes.iter().map(|c| c.entry.as_ref().map(|e| (e.name.clone(), e.kind.clone()))).collect::<Vec<_>>(), vec![Some((".Výlet.md.tegg-tmp".to_string(), EntryKind::File))], "(d1) the temp file, as Drive names it");
    let (_g, p2) = page("changes-d-temp-2");
    let p2 = ok!(p2, "changes (d2)");
    assert_eq!(p2.new_start, Some(Cursor("102".into())), "(d2) cursor 102");
    assert_eq!(
        p2.changes.iter().map(|c| (c.id.0.clone(), c.entry.as_ref().map(|e| (e.name.clone(), e.trashed)))).collect::<Vec<_>>(),
        vec![("TEST-vylet-tmp".to_string(), Some(("Výlet.md".to_string(), false))), ("TEST-vylet".to_string(), Some(("Výlet.md".to_string(), true)))],
        "(d2) the temp id renamed, the old id trashed"
    );
    // (e) a title rename: create first, pinned.yml in place, the old id trashed 3 s later.
    let (_g, p) = page("changes-e-title-rename");
    let p = ok!(p, "changes (e)");
    assert_eq!(p.changes.iter().map(|c| c.id.0.as_str()).collect::<Vec<_>>(), vec!["TEST-vylet2", "TEST-pinned", "TEST-vylet"], "(e) Drive's order");
    let pinned = p.changes[1].entry.clone().unwrap_or_else(|| md("", "", "", 0, "", T0, T0, false));
    assert_entry(&pinned, &md("TEST-pinned", "pinned.yml", "TEST-tegg-dir", 157, "81e75b03bb34b1cd52958483f307b7bd", T0, "2026-10-14T09:59:01.000Z", false), "(e) pinned.yml");
    // A move keeps the id; a folder rename is the folder's change; a Drive trash is `trashed: true` on the same id.
    let (_g, p) = page("changes-move");
    let p = ok!(p, "changes (move)");
    assert_eq!(p.changes.first().and_then(|c| c.entry.as_ref()).map(|e| (e.id.0.clone(), e.parent.clone(), e.checksum.clone())), Some(("TEST-rozpocet".into(), Some(RemoteId("TEST-trash-pages".into())), Some("3cf6f5c0478e2ac8f96ada174e0938a9".into()))), "move: same id and md5, the new parent");
    let (_g, p) = page("changes-folder-rename");
    let p = ok!(p, "changes (folder rename)");
    let folder = p.changes.first().and_then(|c| c.entry.clone()).unwrap_or_else(|| md("", "", "", 0, "", T0, T0, false));
    assert_entry(&folder, &entry("TEST-pages", "Stránky", "TEST-vault", EntryKind::Folder, None, None, T0, "2026-10-14T09:58:00.000Z", false), "folder rename");
    let (_g, p) = page("changes-drive-trash");
    let p = ok!(p, "changes (Drive trash)");
    assert_eq!(p.changes.first().and_then(|c| c.entry.as_ref()).map(|e| (e.id.0.clone(), e.trashed, e.parent.clone())), Some(("TEST-bezid".into(), true, Some(RemoteId("TEST-pages".into())))), "Drive's trash: trashed on the same id, same parent");
    // `removed: true` or no `file` → entry None; nextPageToken → next.
    f.stub.on(Method::Get, &format!("{API}/changes?"), json_reply(200, serde_json::json!({"nextPageToken":"150","changes":[{"removed":true,"fileId":"TEST-gone"},{"removed":false,"fileId":"TEST-hidden"}]})));
    let p = ok!(f.drive.changes(&Cursor("140".into())), "changes (removed)");
    assert_eq!(p.changes.iter().map(|c| (c.id.0.clone(), c.entry.is_none())).collect::<Vec<_>>(), vec![("TEST-gone".to_string(), true), ("TEST-hidden".to_string(), true)], "removed or no file: entry None");
    assert_eq!((p.next, p.new_start), (Some(Cursor("150".into())), None), "nextPageToken is the next page");
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-8

#[test]
fn fr_syn_20_ac8_invalid_page_token_and_paging() {
    let f = signed_in();
    f.stub.on(Method::Get, &format!("{API}/changes?"), fx("error-invalid-page-token"));
    let r = f.drive.changes(&Cursor("17".into()));
    assert!(matches!(r, Err(RemoteError::CursorInvalid)), "the fixture's 400 at `pageToken` is CursorInvalid: {r:?}");
    // Any other 4xx on a changes request is CursorInvalid too (§8.4).
    let g = signed_in();
    g.stub.on(Method::Get, &format!("{API}/changes?"), json_reply(410, serde_json::json!({"error":{"code":410,"message":"Gone"}})));
    let r = g.drive.changes(&Cursor("17".into()));
    assert!(matches!(r, Err(RemoteError::CursorInvalid)), "410 on changes is CursorInvalid: {r:?}");
    // The full listing of the vault folder reads every page.
    let h = signed_in();
    h.stub.on(Method::Get, &format!("{API}/files?"), fx("list-page-1"));
    h.stub.on(Method::Get, &format!("{API}/files?"), fx("list-page-2"));
    let kids = ok!(h.drive.children(&RemoteId("TEST-vault".into())), "children");
    let mut names: Vec<String> = kids.iter().map(|e| e.name.clone()).collect();
    names.sort();
    assert_eq!(names, vec![".tegg", ".trash", "Images", "Pages", "Quick Notes", "Recepty", "Schůzky", "Tasks", "_attachments", "_templates"], "both pages' ten folders");
    assert!(kids.iter().all(|e| e.kind == EntryKind::Folder && e.size.is_none() && e.checksum.is_none()), "folders have no size and no checksum");
    let reqs = drive_requests(&h.stub);
    assert_eq!(reqs.len(), 2, "two pages, two requests");
    let (base, q1) = split_url(&reqs[0].url);
    assert_eq!(base, format!("{API}/files"), "GET API/files");
    assert_eq!(q1.get("q").map(String::as_str), Some("'TEST-vault' in parents and trashed=false"), "the children query");
    assert_eq!((q1.get("pageSize").map(String::as_str), q1.get("spaces").map(String::as_str), q1.get("pageToken")), (Some("1000"), Some("drive"), None), "first page");
    let q2 = split_url(&reqs[1].url).1;
    assert_eq!(q2.get("pageToken").map(String::as_str), Some("TEST-PAGE-2"), "the second page asks for nextPageToken");
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-11

#[test]
fn fr_syn_20_ac11_unsyncable_kinds_parse() {
    let f = signed_in();
    f.stub.on(Method::Get, &format!("{API}/files?"), fx("children-unsyncable"));
    let kids = ok!(f.drive.children(&RemoteId("TEST-vault".into())), "children");
    let got: Vec<(String, EntryKind, Option<u64>, Option<String>)> = kids.iter().map(|e| (e.id.0.clone(), e.kind.clone(), e.size, e.checksum.clone())).collect();
    assert_eq!(
        got,
        vec![
            ("TEST-doc".into(), EntryKind::Unsyncable(SkippedKind::Doc), None, None),
            ("TEST-sheet".into(), EntryKind::Unsyncable(SkippedKind::Sheet), None, None),
            ("TEST-shortcut".into(), EntryKind::Unsyncable(SkippedKind::Shortcut), None, None),
            ("TEST-slash".into(), EntryKind::File, Some(19), Some("306729ffec349d5745464970069ebf1a".into())),
            ("TEST-long".into(), EntryKind::File, Some(16), Some("0edcb4be999caaa634b0e3c09d5cad9c".into())),
        ],
        "a Doc, a Sheet and a shortcut are Unsyncable; files keep size and md5"
    );
    assert_eq!(kids[3].name, "a/b.md", "a name with `/` is kept as Drive spells it");
    assert_eq!(kids[4].name.len(), 300, "a 300-byte name is kept whole");
    // §8.2's other Google types.
    let g = signed_in();
    let item = |id: &str, mime: &str| serde_json::json!({"id":id,"name":id,"mimeType":mime,"parents":["TEST-vault"],"trashed":false,"createdTime":T0,"modifiedTime":T0});
    g.stub.on(
        Method::Get,
        &format!("{API}/files?"),
        json_reply(200, serde_json::json!({"files":[
            item("TEST-slides", "application/vnd.google-apps.presentation"),
            item("TEST-form", "application/vnd.google-apps.form"),
            item("TEST-drawing", "application/vnd.google-apps.drawing"),
            item("TEST-site", "application/vnd.google-apps.site"),
            item("TEST-pdf", "application/pdf"),
        ]})),
    );
    let kids = ok!(g.drive.children(&RemoteId("TEST-vault".into())), "children (other types)");
    assert_eq!(
        kids.iter().map(|e| e.kind.clone()).collect::<Vec<_>>(),
        vec![
            EntryKind::Unsyncable(SkippedKind::Slides),
            EntryKind::Unsyncable(SkippedKind::Form),
            EntryKind::Unsyncable(SkippedKind::Drawing),
            EntryKind::Unsyncable(SkippedKind::GoogleOther),
            EntryKind::File,
        ],
        "Slides, Form, Drawing, any other google-apps type, and a plain file"
    );
    // A File without md5Checksum has checksum None (compared by downloading, never assumed equal).
    assert_eq!(kids[4].checksum, None, "no md5Checksum: None");
    // NFD names are kept as Drive spells them.
    let h = signed_in();
    h.stub.on(Method::Get, &format!("{API}/files?"), fx("children-nfd"));
    let kids = ok!(h.drive.children(&RemoteId("TEST-pages".into())), "children (NFD)");
    let names: Vec<Vec<u8>> = kids.iter().map(|e| e.name.clone().into_bytes()).collect();
    assert_eq!(names, vec!["Pozn\u{e1}mka.md".as_bytes().to_vec(), "Pozna\u{301}mka.md".as_bytes().to_vec()], "NFC and NFD bytes as Drive spells them");
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-12

#[test]
fn fr_syn_20_ac12_error_replies_map() {
    let get = |reply: Reply| {
        let f = signed_in();
        f.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), reply);
        let r = f.drive.get(&RemoteId("TEST-vylet".into()));
        let n = drive_requests(&f.stub).len();
        let slept = f.clock.sleeps();
        (r, n, slept)
    };
    for (name, want) in [("error-429", "Busy"), ("error-403-rate", "Busy"), ("error-500", "Busy"), ("error-404", "NotFound")] {
        let (r, n, slept) = get(fx(name));
        let got = match &r {
            Err(RemoteError::Busy) => "Busy",
            Err(RemoteError::NotFound) => "NotFound",
            _ => "other",
        };
        assert_eq!(got, want, "{name} → {want}: {r:?}");
        assert_eq!(n, 1, "{name}: one request, the adapter doesn't retry (the engine does)");
        assert!(slept.is_empty(), "{name}: the adapter never sleeps");
    }
    for status in [502u16, 503, 504] {
        let (r, _, _) = get(json_reply(status, serde_json::json!({"error":{"code":status,"message":"backend"}})));
        assert!(matches!(r, Err(RemoteError::Busy)), "{status} → Busy: {r:?}");
    }
    let (r, _, _) = get(json_reply(403, serde_json::json!({"error":{"code":403,"errors":[{"reason":"userRateLimitExceeded"}]}})));
    assert!(matches!(r, Err(RemoteError::Busy)), "userRateLimitExceeded → Busy: {r:?}");
    let (r, _, _) = get(json_reply(403, serde_json::json!({"error":{"code":403,"errors":[{"reason":"insufficientFilePermissions"}]}})));
    assert!(matches!(&r, Err(RemoteError::Denied(s)) if s == "insufficientFilePermissions"), "another 403 → Denied(reason): {r:?}");
    let (r, _, _) = get(Reply { status: 302, headers: vec![("location".into(), "https://www.googleapis.com/drive/v3/files/TEST-other".into())], body: vec![] });
    assert!(matches!(r, Err(RemoteError::Other(_))), "a 3xx → Other, never followed: {r:?}");
    // Full: 403 storageQuotaExceeded on an upload.
    let f = signed_in();
    f.stub.on(Method::Post, &format!("{UPLOAD}/files?"), fx("error-403-quota"));
    f.stub.on(Method::Patch, &format!("{UPLOAD}/files/TEST-vylet?"), fx("error-403-quota"));
    let r = f.drive.create(&RemoteId("TEST-pages".into()), "Nová.md", b"Nov\xc3\xa1.\n");
    assert!(matches!(r, Err(RemoteError::Full)), "create: storageQuotaExceeded → Full: {r:?}");
    let r = f.drive.update(&RemoteId("TEST-vylet".into()), b"Pl\xc3\xa1n.\n");
    assert!(matches!(r, Err(RemoteError::Full)), "update: storageQuotaExceeded → Full: {r:?}");
    // The transport down: Offline / Timeout → Offline; Refused → Other.
    for (e, want) in [(TransportError::Offline, "Offline"), (TransportError::Timeout, "Offline"), (TransportError::Refused("x".into()), "Other")] {
        let clock = Arc::new(FakeClock::new(NOW));
        let down = Arc::new(Down(e.clone(), Mutex::new(0)));
        let store = Arc::new(MemStore::default());
        ok!(store.put(REFRESH), "store");
        let auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), down.clone(), store, clock.clone()));
        let d = DriveRemote::new(auth, down.clone());
        let r = d.get(&RemoteId("TEST-vylet".into()));
        let got = match &r {
            Err(RemoteError::Offline) => "Offline",
            Err(RemoteError::Other(_)) => "Other",
            _ => "else",
        };
        assert_eq!(got, want, "transport {e:?} → {want}: {r:?}");
        assert!(*down.1.lock().unwrap_or_else(|p| p.into_inner()) >= 1, "{e:?}: the adapter tried the transport");
        assert!(clock.sleeps().is_empty(), "{e:?}: no sleep in the adapter");
    }
}

// ------------------------------------------------------------------------------------------------ FR-SYN-20 AC-15

#[test]
fn fr_syn_20_ac15_refresh_once_then_sign_in() {
    // A 401 is refreshed once and repeated.
    let f = signed_in();
    f.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), fx("error-401"));
    f.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), json_reply(200, serde_json::json!({"id":"TEST-vylet","name":"Výlet.md","mimeType":"text/markdown","md5Checksum":"41e1b84de83f17d0f29ff4c167cad623","size":"197","parents":["TEST-pages"],"trashed":false,"createdTime":T0,"modifiedTime":T0})));
    let r = f.drive.get(&RemoteId("TEST-vylet".into()));
    assert!(matches!(&r, Ok(e) if e.id == RemoteId("TEST-vylet".into())), "401, refresh, repeat: the call completes: {r:?}");
    assert_eq!(drive_requests(&f.stub).len(), 2, "the request is sent twice");
    assert_eq!(token_posts(&f.stub), 2, "one token for the first request, one refresh after the 401");
    let refresh: Vec<HttpRequest> = f.stub.requests().into_iter().filter(|r| r.url.starts_with(TOKEN_URL)).collect();
    for r in &refresh {
        let b = form(&r.body);
        assert_eq!((b.get("grant_type").map(String::as_str), b.get("refresh_token").map(String::as_str), b.get("client_id").map(String::as_str)), (Some("refresh_token"), Some(REFRESH), Some(CLIENT)), "the refresh form");
        assert!(!b.contains_key("client_secret"), "no client secret (an Android client)");
        assert!(!r.url.contains("TEST-REFRESH"), "the refresh token is in the body, never the URL");
    }
    // A second 401 → NeedsSignIn.
    let g = signed_in();
    g.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), fx("error-401"));
    let r = g.drive.get(&RemoteId("TEST-vylet".into()));
    assert!(matches!(r, Err(RemoteError::NeedsSignIn)), "401 after one refresh → NeedsSignIn: {r:?}");
    assert_eq!(drive_requests(&g.stub).len(), 2, "exactly one repeat");
    // invalid_grant → NeedsSignIn, and no Drive request.
    // D-2789: invalid_grant is the token endpoint's first (and repeated) reply.
    let h = signed_in_with(fx("error-invalid-grant"));
    h.stub.on(Method::Get, &format!("{API}/about"), fx("about"));
    let r = h.drive.account();
    assert!(matches!(r, Err(RemoteError::NeedsSignIn)), "invalid_grant → NeedsSignIn: {r:?}");
    assert_eq!(drive_requests(&h.stub).len(), 0, "no Drive request without an access token");
    let r = h.auth.access(false);
    assert!(matches!(r, Err(RemoteError::NeedsSignIn)), "access: invalid_grant → NeedsSignIn: {r:?}");
    // The cached access token is used while it has ≥ 60 s left, then refreshed.
    let k = signed_in();
    assert_eq!(ok!(k.auth.access(false), "access"), ACCESS, "the fixture's access token");
    assert_eq!(ok!(k.auth.access(false), "access again"), ACCESS, "cached");
    assert_eq!(token_posts(&k.stub), 1, "one token request while cached");
    k.clock.advance(Duration::from_secs(3599 - 61));
    let _ = k.auth.access(false);
    assert_eq!(token_posts(&k.stub), 1, "61 s left: still cached");
    k.clock.advance(Duration::from_secs(2));
    let _ = k.auth.access(false);
    assert_eq!(token_posts(&k.stub), 2, "59 s left: refreshed");
    let _ = k.auth.access(true);
    assert_eq!(token_posts(&k.stub), 3, "force_refresh refreshes");
}

// ------------------------------------------------------------------------------------------------ FR-FMT-07 AC-42

#[test]
fn fr_fmt_07_ac42_upload_bodies_are_the_bytes() {
    let samples: Vec<(&str, Vec<u8>, &str)> = vec![
        ("Řádky.md", b"# Okno\r\nPrvn\xc3\xad \xc5\x99\xc3\xa1dek\r\n".to_vec(), "text/markdown"),
        ("BOM.md", b"\xef\xbb\xbf---\r\ntitle: \xc5\xbdlu\xc5\xa5ou\xc4\x8dk\xc3\xbd\r\n---\r\nText".to_vec(), "text/markdown"),
        ("Neplatné.md", b"bad \xff\xfe \xc3 utf-8\n".to_vec(), "text/markdown"),
        ("NFD.md", "Pozna\u{301}mka bez konce".as_bytes().to_vec(), "text/markdown"),
        ("Prázdný.md", Vec::new(), "text/markdown"),
        ("typ.yml", b"name: Kniha\r\n".to_vec(), "application/x-yaml"),
        ("mapa.png", vec![0x89, b'P', b'N', b'G', 0x0d, 0x0a, 0x1a, 0x0a, 0, 0xff], "application/octet-stream"),
        ("Pět mebi.md", (0..5 * MIB).map(|i| (i % 251) as u8).collect(), "text/markdown"),
    ];
    for (name, bytes, mime) in &samples {
        let f = signed_in();
        f.stub.on(Method::Post, &format!("{UPLOAD}/files?"), fx("create"));
        let r = f.drive.create(&RemoteId("TEST-pages".into()), name, bytes);
        assert!(r.is_ok(), "{name}: create answered: {r:?}");
        let reqs = drive_requests(&f.stub);
        assert_eq!(reqs.len(), 1, "{name}: one multipart request (≤ 5 MiB)");
        let req = &reqs[0];
        let (base, q) = split_url(&req.url);
        assert_eq!((req.method, base.as_str(), q.get("uploadType").map(String::as_str)), (Method::Post, format!("{UPLOAD}/files").as_str(), Some("multipart")), "{name}: POST UPLOAD/files?uploadType=multipart");
        let ct = header(req, "Content-Type").unwrap_or("");
        assert!(ct.starts_with("multipart/related"), "{name}: multipart/related: {ct}");
        let b = ct.split("boundary=").nth(1).unwrap_or("").trim_matches('"');
        assert!(b.len() == 29 && b.starts_with("tegg-") && b[5..].bytes().all(|c| c.is_ascii_hexdigit()), "{name}: boundary `tegg-` + 24 hex: {b}");
        assert!(find(bytes, b.as_bytes(), 0).is_none(), "{name}: the boundary isn't in the content");
        let parts = multipart(ct, &req.body);
        assert_eq!(parts.len(), 2, "{name}: two parts");
        let meta: serde_json::Value = serde_json::from_slice(&parts[0].1).unwrap_or(serde_json::Value::Null);
        assert_eq!(meta, serde_json::json!({"name": name, "parents": ["TEST-pages"]}), "{name}: part 1 is the name and the parent");
        assert!(parts[0].0.to_ascii_lowercase().contains("application/json"), "{name}: part 1 is JSON");
        assert!(parts[1].0.to_ascii_lowercase().contains(&format!("content-type: {mime}")), "{name}: part 2 is {mime}: {}", parts[1].0);
        assert!(!parts[1].0.to_ascii_lowercase().contains("charset"), "{name}: no charset conversion");
        assert_eq!(&parts[1].1, bytes, "{name}: part 2 is the bytes as they are");
        // update ≤ 5 MiB: the bytes as the body.
        let g = signed_in();
        g.stub.on(Method::Patch, &format!("{UPLOAD}/files/TEST-vylet?"), fx("update"));
        let _ = g.drive.update(&RemoteId("TEST-vylet".into()), bytes);
        let reqs = drive_requests(&g.stub);
        assert_eq!(reqs.len(), 1, "{name}: one media update");
        let (base, q) = split_url(&reqs[0].url);
        assert_eq!((reqs[0].method, base.as_str(), q.get("uploadType").map(String::as_str)), (Method::Patch, format!("{UPLOAD}/files/TEST-vylet").as_str(), Some("media")), "{name}: PATCH ?uploadType=media");
        assert_eq!(&reqs[0].body, bytes, "{name}: the update body is the bytes");
    }
    // > 5 MiB: resumable, 8 MiB chunks, a 308 continues from its Range.
    let big: Vec<u8> = (0..10 * MIB).map(|i| ((i * 7) % 256) as u8).collect();
    let f = signed_in();
    f.stub.on(Method::Post, &format!("{UPLOAD}/files?"), fx("resumable-start"));
    let loc = format!("{UPLOAD}/files?uploadType=resumable&upload_id=TEST-UPLOAD");
    f.stub.on(Method::Put, &loc, fx("resumable-308"));
    f.stub.on(Method::Put, &loc, fx("resumable-done"));
    let r = f.drive.create(&RemoteId("TEST-attachments".into()), "velký.bin", &big);
    assert!(r.is_ok(), "the resumable create completes: {r:?}");
    let reqs = drive_requests(&f.stub);
    assert_eq!(reqs.len(), 3, "start, two chunks");
    let (base, q) = split_url(&reqs[0].url);
    assert_eq!((reqs[0].method, base.as_str(), q.get("uploadType").map(String::as_str)), (Method::Post, format!("{UPLOAD}/files").as_str(), Some("resumable")), "the session start");
    assert_eq!(header(&reqs[0], "X-Upload-Content-Length"), Some("10485760"), "X-Upload-Content-Length");
    let meta: serde_json::Value = serde_json::from_slice(&reqs[0].body).unwrap_or(serde_json::Value::Null);
    assert_eq!(meta, serde_json::json!({"name": "velký.bin", "parents": ["TEST-attachments"]}), "the session's JSON");
    assert_eq!((reqs[1].method, reqs[1].url.as_str(), header(&reqs[1], "Content-Range")), (Method::Put, loc.as_str(), Some("bytes 0-8388607/10485760")), "chunk 1");
    assert_eq!((reqs[2].method, reqs[2].url.as_str(), header(&reqs[2], "Content-Range")), (Method::Put, loc.as_str(), Some("bytes 8388608-10485759/10485760")), "chunk 2 from the 308's Range");
    assert_eq!([reqs[1].body.as_slice(), reqs[2].body.as_slice()].concat(), big, "the chunks are the bytes");
    // update > 5 MiB: PATCH ?uploadType=resumable, then the chunk.
    let six: Vec<u8> = (0..6 * MIB).map(|i| (i % 253) as u8).collect();
    let g = signed_in();
    g.stub.on(Method::Patch, &format!("{UPLOAD}/files/TEST-vylet?"), fx("resumable-start"));
    g.stub.on(Method::Put, &loc, fx("resumable-done"));
    let r = g.drive.update(&RemoteId("TEST-vylet".into()), &six);
    assert!(r.is_ok(), "the resumable update completes: {r:?}");
    let reqs = drive_requests(&g.stub);
    assert_eq!(reqs.len(), 2, "start and one chunk");
    assert_eq!(split_url(&reqs[0].url).1.get("uploadType").map(String::as_str), Some("resumable"), "PATCH ?uploadType=resumable");
    assert_eq!((header(&reqs[1], "Content-Range"), reqs[1].body.as_slice()), (Some("bytes 0-6291455/6291456"), six.as_slice()), "one chunk of all 6 MiB");
    // Downloads land as the bytes Drive sent.
    let d = signed_in();
    let raw = b"\xef\xbb\xbf# Okno\r\nbad \xff\n".to_vec();
    d.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?alt=media"), Reply { status: 200, headers: vec![], body: raw.clone() });
    let mut out = Vec::new();
    let n = d.drive.download(&RemoteId("TEST-vylet".into()), &mut out);
    assert!(matches!(n, Ok(k) if k == raw.len() as u64), "download answers the byte count: {n:?}");
    assert_eq!(out, raw, "the download is the bytes as they are");
}

// ------------------------------------------------------------------------------------------------ requests of §8.1

#[test]
fn ar_04_ac5_drive_requests_are_the_contracts() {
    let f = signed_in();
    let log = every_call(&f);
    let reqs = drive_requests(&f.stub);
    assert!(reqs.len() >= 18, "every call sent its requests: {log:?}");
    let by = |method: Method, path: &str| -> Vec<BTreeMap<String, String>> { reqs.iter().filter(|r| r.method == method && split_url(&r.url).0 == format!("{API}{path}")).map(|r| split_url(&r.url).1).collect() };
    assert_eq!(by(Method::Get, "/about").first().and_then(|q| q.get("fields")).map(String::as_str), Some("user(emailAddress,permissionId)"), "about");
    assert_eq!(by(Method::Get, "/files/root").first().and_then(|q| q.get("fields")).map(String::as_str), Some("id"), "root");
    assert_eq!(by(Method::Get, "/changes/startPageToken").len(), 1, "startPageToken");
    let lists = by(Method::Get, "/files");
    let qs: Vec<String> = lists.iter().filter_map(|q| q.get("q").cloned()).collect();
    assert!(qs.contains(&"'TEST-pages' in parents and trashed=false".to_string()), "children's q: {qs:?}");
    assert!(qs.contains(&"'TEST-vault' in parents and trashed=false and mimeType='application/vnd.google-apps.folder'".to_string()), "folders' q: {qs:?}");
    assert!(qs.contains(&"'TEST-pages' in parents and name='Zápis.md' and trashed=false".to_string()), "find's q: {qs:?}");
    let mv = by(Method::Patch, "/files/TEST-rozpocet");
    assert_eq!(mv.first().map(|q| (q.get("addParents").cloned(), q.get("removeParents").cloned())), Some((Some("TEST-trash-pages".into()), Some("TEST-pages".into()))), "move_to: addParents and removeParents");
    let mv_body: Vec<serde_json::Value> = reqs.iter().filter(|r| split_url(&r.url).0 == format!("{API}/files/TEST-rozpocet")).map(|r| serde_json::from_slice(&r.body).unwrap_or(serde_json::Value::Null)).collect();
    assert_eq!(mv_body, vec![serde_json::json!({"name": "Rozpočet výletu.md"})], "move_to's body is the name");
    let folder: Vec<serde_json::Value> = reqs.iter().filter(|r| r.method == Method::Post && split_url(&r.url).0 == format!("{API}/files")).map(|r| serde_json::from_slice(&r.body).unwrap_or(serde_json::Value::Null)).collect();
    assert_eq!(folder, vec![serde_json::json!({"name":"Recepty","mimeType":"application/vnd.google-apps.folder","parents":["TEST-vault"]})], "create_folder");
    assert_eq!(by(Method::Get, "/files/TEST-vylet/revisions").first().and_then(|q| q.get("pageSize")).map(String::as_str), Some("1000"), "revisions");
    assert_eq!(by(Method::Get, "/files/TEST-vylet/revisions/TEST-r2").first().and_then(|q| q.get("alt")).map(String::as_str), Some("media"), "download_revision");
    // A find escapes `\` and `'` in names.
    let g = signed_in();
    g.stub.on(Method::Get, &format!("{API}/files?"), json_reply(200, serde_json::json!({"files": []})));
    let _ = g.drive.find(&RemoteId("TEST-pages".into()), "Jana's \\ poznámka.md");
    let q = drive_requests(&g.stub).first().map(|r| split_url(&r.url).1).unwrap_or_default();
    assert_eq!(q.get("q").map(String::as_str), Some("'TEST-pages' in parents and name='Jana\\'s \\\\ poznámka.md' and trashed=false"), "names in q escape \\ and '");
    // Revisions parse oldest first with their md5.
    let h = signed_in();
    h.stub.on(Method::Get, &format!("{API}/files/TEST-vylet/revisions?"), fx("revisions"));
    let revs = ok!(h.drive.revisions(&RemoteId("TEST-vylet".into())), "revisions");
    assert_eq!(revs.len(), 3, "three revisions");
    assert!(revs.iter().all(|r| r.checksum.as_ref().is_some_and(|c| c.len() == 32)), "each revision has its md5");
}

// ------------------------------------------------------------------------------------------------ AR-04 AC-5: same results

/// Drive v3 over HTTP, served from a `MemRemote` (this file's emulator; the adapter under test speaks to it).
struct HttpDrive {
    mem: Arc<MemRemote>,
    sessions: Mutex<BTreeMap<String, (Option<String>, serde_json::Value, Vec<u8>, usize)>>,
    unauthorized: Mutex<usize>,
}
fn mime_of(e: &RemoteEntry) -> &'static str {
    match &e.kind {
        EntryKind::Folder => "application/vnd.google-apps.folder",
        EntryKind::Unsyncable(_) => "application/vnd.google-apps.document",
        EntryKind::File if e.name.ends_with(".md") => "text/markdown",
        EntryKind::File => "application/octet-stream",
    }
}
fn to_json(e: &RemoteEntry) -> serde_json::Value {
    let mut v = serde_json::json!({"id": e.id.0, "name": e.name, "mimeType": mime_of(e), "trashed": e.trashed, "createdTime": e.created, "modifiedTime": e.modified});
    if let Some(p) = &e.parent {
        v["parents"] = serde_json::json!([p.0]);
    }
    if let Some(s) = e.size {
        v["size"] = serde_json::json!(s.to_string());
    }
    if let Some(c) = &e.checksum {
        v["md5Checksum"] = serde_json::json!(c);
    }
    v
}
fn resp(status: u16, body: serde_json::Value) -> HttpResponse {
    HttpResponse { status, headers: vec![("content-type".into(), "application/json; charset=UTF-8".into())], body: body.to_string().into_bytes() }
}
fn err_resp(e: RemoteError) -> HttpResponse {
    match e {
        RemoteError::NotFound => resp(404, serde_json::json!({"error":{"code":404,"errors":[{"reason":"notFound"}]}})),
        RemoteError::Full => resp(403, serde_json::json!({"error":{"code":403,"errors":[{"reason":"storageQuotaExceeded"}]}})),
        _ => resp(500, serde_json::json!({"error":{"code":500,"errors":[{"reason":"backendError"}]}})),
    }
}
/// `'ID' in parents …`: (folder id, name, folders only).
fn parse_q(q: &str) -> (String, Option<String>, bool) {
    let id = q.split('\'').nth(1).unwrap_or("").to_string();
    let name = q.find("name='").map(|i| {
        let mut out = String::new();
        let mut it = q[i + 6..].chars();
        while let Some(c) = it.next() {
            match c {
                '\\' => out.extend(it.next()),
                '\'' => break,
                c => out.push(c),
            }
        }
        out
    });
    (id, name, q.contains("mimeType='application/vnd.google-apps.folder'"))
}
impl HttpDrive {
    fn finish(&self, id: Option<String>, meta: &serde_json::Value, bytes: &[u8]) -> HttpResponse {
        let r = match id {
            Some(id) => self.mem.update(&RemoteId(id), bytes),
            None => self.mem.create(&RemoteId(meta["parents"][0].as_str().unwrap_or("").into()), meta["name"].as_str().unwrap_or(""), bytes),
        };
        match r {
            Ok(e) => resp(200, to_json(&e)),
            Err(e) => err_resp(e),
        }
    }
}
impl Transport for HttpDrive {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError> {
        if !allowed_url(&req.url) {
            return Err(TransportError::Refused(req.url.clone()));
        }
        let (base, q) = split_url(&req.url);
        if base == TOKEN_URL {
            return Ok(resp(200, serde_json::json!({"access_token": ACCESS, "expires_in": 3599, "token_type": "Bearer"})));
        }
        if header(req, "Authorization") != Some(&format!("Bearer {ACCESS}")) {
            *self.unauthorized.lock().unwrap_or_else(|e| e.into_inner()) += 1;
            return Ok(resp(401, serde_json::json!({"error":{"code":401,"errors":[{"reason":"authError"}]}})));
        }
        let m = &self.mem;
        let path = base.strip_prefix("https://www.googleapis.com").unwrap_or("");
        let seg: Vec<&str> = path.split('/').filter(|s| !s.is_empty()).collect();
        let r = |x: Result<RemoteEntry, RemoteError>| x.map(|e| resp(200, to_json(&e))).unwrap_or_else(err_resp);
        let out = match (req.method, seg.as_slice()) {
            (Method::Get, ["drive", "v3", "about"]) => m.account().map(|a| resp(200, serde_json::json!({"user":{"emailAddress":a.email,"permissionId":a.account_id}}))).unwrap_or_else(err_resp),
            (Method::Get, ["drive", "v3", "files", "root"]) => m.root().map(|id| resp(200, serde_json::json!({"id": id.0}))).unwrap_or_else(err_resp),
            (Method::Get, ["drive", "v3", "changes", "startPageToken"]) => m.start_cursor().map(|c| resp(200, serde_json::json!({"startPageToken": c.0}))).unwrap_or_else(err_resp),
            (Method::Get, ["drive", "v3", "changes"]) => match m.changes(&Cursor(q.get("pageToken").cloned().unwrap_or_default())) {
                Ok(p) => {
                    let mut v = serde_json::json!({"changes": p.changes.iter().map(|c| match &c.entry {
                        Some(e) => serde_json::json!({"removed": false, "fileId": c.id.0, "file": to_json(e)}),
                        None => serde_json::json!({"removed": true, "fileId": c.id.0}),
                    }).collect::<Vec<_>>()});
                    if let Some(n) = p.next {
                        v["nextPageToken"] = serde_json::json!(n.0);
                    }
                    if let Some(n) = p.new_start {
                        v["newStartPageToken"] = serde_json::json!(n.0);
                    }
                    resp(200, v)
                }
                Err(RemoteError::CursorInvalid) => resp(400, serde_json::json!({"error":{"code":400,"errors":[{"reason":"invalid","location":"pageToken"}]}})),
                Err(e) => err_resp(e),
            },
            (Method::Get, ["drive", "v3", "files"]) => {
                let (id, name, folders) = parse_q(q.get("q").map(String::as_str).unwrap_or(""));
                let id = RemoteId(id);
                let list = match (name, folders) {
                    (Some(n), _) => m.find(&id, &n),
                    (None, true) => m.folders(&id),
                    (None, false) => m.children(&id),
                };
                list.map(|l| resp(200, serde_json::json!({"files": l.iter().map(to_json).collect::<Vec<_>>()}))).unwrap_or_else(err_resp)
            }
            (Method::Get, ["drive", "v3", "files", id, "revisions"]) => m
                .revisions(&RemoteId((*id).into()))
                .map(|l| resp(200, serde_json::json!({"revisions": l.iter().map(|r| serde_json::json!({"id": r.id, "md5Checksum": r.checksum, "size": r.size.map(|s| s.to_string()), "modifiedTime": r.modified})).collect::<Vec<_>>()})))
                .unwrap_or_else(err_resp),
            (Method::Get, ["drive", "v3", "files", id, "revisions", rev]) => {
                let mut out = Vec::new();
                m.download_revision(&RemoteId((*id).into()), rev, &mut out).map(|_| HttpResponse { status: 200, headers: vec![], body: out }).unwrap_or_else(err_resp)
            }
            (Method::Get, ["drive", "v3", "files", id]) if q.get("alt").map(String::as_str) == Some("media") => {
                let mut out = Vec::new();
                m.download(&RemoteId((*id).into()), &mut out).map(|_| HttpResponse { status: 200, headers: vec![], body: out }).unwrap_or_else(err_resp)
            }
            (Method::Get, ["drive", "v3", "files", id]) => r(m.get(&RemoteId((*id).into()))),
            (Method::Post, ["drive", "v3", "files"]) => {
                let v: serde_json::Value = serde_json::from_slice(&req.body).unwrap_or(serde_json::Value::Null);
                r(m.create_folder(&RemoteId(v["parents"][0].as_str().unwrap_or("").into()), v["name"].as_str().unwrap_or("")))
            }
            (Method::Patch, ["drive", "v3", "files", id]) => {
                let v: serde_json::Value = serde_json::from_slice(&req.body).unwrap_or(serde_json::Value::Null);
                let id = RemoteId((*id).into());
                if v["trashed"] == serde_json::json!(true) {
                    r(Remote::trash(m.as_ref(), &id))
                } else {
                    let cur = m.get(&id).ok().and_then(|e| e.parent).unwrap_or(RemoteId(String::new()));
                    let from = q.get("removeParents").map(|s| RemoteId(s.clone())).unwrap_or(cur.clone());
                    let to = q.get("addParents").map(|s| RemoteId(s.clone())).unwrap_or(cur);
                    r(m.move_to(&id, &from, &to, v["name"].as_str().unwrap_or("")))
                }
            }
            (Method::Post, ["upload", "drive", "v3", "files"]) | (Method::Patch, ["upload", "drive", "v3", "files", _]) => {
                let id = seg.get(4).map(|s| s.to_string());
                match q.get("uploadType").map(String::as_str) {
                    Some("multipart") => {
                        let parts = multipart(header(req, "Content-Type").unwrap_or(""), &req.body);
                        if parts.len() != 2 {
                            resp(400, serde_json::json!({"error":{"code":400,"errors":[{"reason":"badMultipart"}]}}))
                        } else {
                            let meta: serde_json::Value = serde_json::from_slice(&parts[0].1).unwrap_or(serde_json::Value::Null);
                            self.finish(None, &meta, &parts[1].1)
                        }
                    }
                    Some("media") => self.finish(id, &serde_json::Value::Null, &req.body),
                    Some("resumable") => {
                        let mut s = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
                        let key = format!("EMU-{}", s.len() + 1);
                        let total = header(req, "X-Upload-Content-Length").and_then(|v| v.parse().ok()).unwrap_or(0);
                        let meta: serde_json::Value = serde_json::from_slice(&req.body).unwrap_or(serde_json::Value::Null);
                        s.insert(key.clone(), (id, meta, Vec::new(), total));
                        HttpResponse { status: 200, headers: vec![("location".into(), format!("{UPLOAD}/files?uploadType=resumable&upload_id={key}"))], body: Vec::new() }
                    }
                    _ => resp(400, serde_json::json!({"error":{"code":400}})),
                }
            }
            (Method::Put, ["upload", "drive", "v3", "files"]) => {
                let key = q.get("upload_id").cloned().unwrap_or_default();
                let mut s = self.sessions.lock().unwrap_or_else(|e| e.into_inner());
                match s.get_mut(&key) {
                    None => resp(404, serde_json::json!({"error":{"code":404}})),
                    Some(sess) => {
                        sess.2.extend_from_slice(&req.body);
                        if sess.2.len() >= sess.3 {
                            let (id, meta, bytes, _) = sess.clone();
                            drop(s);
                            self.finish(id, &meta, &bytes)
                        } else {
                            HttpResponse { status: 308, headers: vec![("range".into(), format!("bytes=0-{}", sess.2.len() - 1))], body: Vec::new() }
                        }
                    }
                }
            }
            _ => resp(599, serde_json::json!({"stub": "no route"})),
        };
        Ok(out)
    }
}

fn local_tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    fn rec(base: &Path, dir: &Path, out: &mut BTreeMap<String, Vec<u8>>) {
        let Ok(rd) = std::fs::read_dir(dir) else { return };
        for e in rd.flatten() {
            let p = e.path();
            if p.is_dir() {
                rec(base, &p, out);
            } else {
                out.insert(p.strip_prefix(base).map(|r| r.to_string_lossy().into_owned()).unwrap_or_default(), std::fs::read(&p).unwrap_or_default());
            }
        }
    }
    let mut t = BTreeMap::new();
    rec(root, root, &mut t);
    t
}

struct Side {
    _tmp: tempfile::TempDir,
    mem: Arc<MemRemote>,
    folder: RemoteId,
    root: PathBuf,
    engine: Engine,
    vault: Option<Vault>,
}

/// One engine over `remote`, paired with `My Drive/Tegg/sync` in `mem`, seeded with the same files.
fn side(through_adapter: bool) -> Side {
    let clock = Arc::new(FakeClock::new(NOW));
    let mem = MemRemote::new(clock.clone());
    let my = mem.my_drive();
    let tegg = mem.mkdir(&my, "Tegg");
    let folder = mem.mkdir(&tegg, "sync");
    for (p, b) in [
        (".tegg/vault.yml", "version: 1\ndefault-type: Quick Note\n"),
        ("Pages/Výlet.md", "---\nid: S001\ntitle: Výlet\n---\nPlán cesty.\n"),
        ("Pages/Rozpočet výletu.md", "---\nid: S002\n---\nVlak 400 Kč.\n"),
        ("Pages/Zápis.md", "Zápis z porady.\n"),
        ("Pages/Bez id.md", "Řádek 1.\n"),
        ("Pages/Čtení.md", "Kniha.\n"),
    ] {
        mem.put_path(&folder, p, b.as_bytes());
    }
    let remote: Arc<dyn Remote> = if through_adapter {
        let http = Arc::new(HttpDrive { mem: mem.clone(), sessions: Mutex::new(BTreeMap::new()), unauthorized: Mutex::new(0) });
        let store = Arc::new(MemStore::default());
        let _ = store.put(REFRESH);
        let c: Arc<dyn Clock> = clock.clone();
        let auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), http.clone(), store, c));
        Arc::new(DriveRemote::new(auth, http))
    } else {
        mem.clone()
    };
    let tmp = tempfile::tempdir().unwrap_or_else(|e| panic!("tempdir: {e}"));
    let files = tmp.path().join("files");
    let root = files.join("synced/sync");
    let engine = Engine::open(EngineOptions { remote, state_dir: files.join("sync/0000000000000000"), clock, tz: chrono_tz::Europe::Prague, hooks: None, report: None, progress: None, transfers: 1 });
    let engine = match engine {
        Ok(e) => e,
        Err(e) => {
            assert!(false, "Engine::open: {e}");
            unreachable!()
        }
    };
    let _ = engine.pair(Pairing {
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
    let r = engine.first_run(&root, &AppDirs { root: files.clone() });
    assert_eq!(r.outcome, RunOutcome::Settled, "first run settles ({})", if through_adapter { "Drive adapter" } else { "MemRemote" });
    let vault = Vault::open(&root, &AppDirs { root: files }).ok();
    Side { _tmp: tmp, mem, folder, root, engine, vault }
}

/// FR-SYN-20 AC-1…AC-4's scenarios, applied the same way to a side.
fn scenario(s: &Side) -> Vec<RunOutcome> {
    let m = &s.mem;
    let f = &s.folder;
    let mut outcomes = Vec::new();
    let Some(v) = &s.vault else { return outcomes };
    let run = |out: &mut Vec<RunOutcome>| out.push(s.engine.run(v, RunMode::Full).outcome);
    let at = |p: &str| m.id_at(f, p).unwrap_or(RemoteId("missing".into()));
    // AC-1: one side changed.
    m.edit(&at("Pages/Výlet.md"), "---\nid: S001\ntitle: Výlet\n---\nPlán cesty z Macu.\n".as_bytes());
    if let Ok(Some(base)) = v.version("Pages/Rozpočet výletu.md") {
        let _ = v.write("Pages/Rozpočet výletu.md", "---\nid: S002\n---\nVlak 450 Kč.\n".as_bytes(), Some(&base));
    }
    run(&mut outcomes);
    // AC-2: both changed.
    m.edit(&at("Pages/Zápis.md"), "Zápis z Macu.\n".as_bytes());
    if let Ok(Some(base)) = v.version("Pages/Zápis.md") {
        let _ = v.write("Pages/Zápis.md", "Zápis z telefonu.\n".as_bytes(), Some(&base));
    }
    run(&mut outcomes);
    // AC-3: deletes on either side.
    m.trash(&at("Pages/Bez id.md"));
    let _ = v.trash("Pages/Čtení.md");
    run(&mut outcomes);
    // AC-4 (b) and (e): a Mac save as trash + new id, a title rename.
    let pages = at("Pages");
    m.trash(&at("Pages/Výlet.md"));
    m.put(&pages, "Výlet.md", "---\nid: S001\ntitle: Výlet\n---\nPlán cesty vlakem.\n".as_bytes());
    run(&mut outcomes);
    let old = at("Pages/Rozpočet výletu.md");
    m.put(&pages, "Rozpočet cesty.md", &m.bytes(&old));
    m.trash(&old);
    run(&mut outcomes);
    run(&mut outcomes);
    outcomes
}

#[test]
fn ar_04_ac5_one_engine_many_remotes_same_results() {
    let a = side(false);
    let b = side(true);
    let ra = scenario(&a);
    let rb = scenario(&b);
    assert_eq!(ra, vec![RunOutcome::Settled; 6], "MemRemote: every run settles");
    assert_eq!(rb, ra, "the Drive adapter over HTTP: the same outcomes");
    let la = local_tree(&a.root);
    let lb = local_tree(&b.root);
    assert!(la.get("Pages/Výlet.md").is_some_and(|b| b == "---\nid: S001\ntitle: Výlet\n---\nPlán cesty vlakem.\n".as_bytes()), "positive control: the scenario ran on MemRemote");
    assert_eq!(lb.keys().collect::<Vec<_>>(), la.keys().collect::<Vec<_>>(), "the same files on the phone");
    assert_eq!(lb, la, "the same bytes on the phone");
    assert_eq!(b.mem.tree(&b.folder), a.mem.tree(&a.folder), "the same files on Drive");
    let mut ta = a.mem.trashed_bytes();
    let mut tb = b.mem.trashed_bytes();
    ta.sort();
    tb.sort();
    assert_eq!(tb, ta, "the same files in Drive's trash");
}

// ------------------------------------------------------------------------------------------------ NFR-SEC-01 AC-7

#[test]
fn nfr_sec_01_ac7_google_api_hosts_only() {
    for url in [
        "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,permissionId)",
        "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id=TEST-UPLOAD",
        "https://oauth2.googleapis.com/token",
        "https://oauth2.googleapis.com/revoke",
        // D-2757 (the TLS spike's readings; AC-Test-Change D-2784, approved by the owner): the default port is the URL
        // without one, and host names compare lower-cased.
        "https://www.googleapis.com:443/drive/v3/about",
        "https://WWW.GoogleAPIs.com/drive/v3/about",
    ] {
        assert!(allowed_url(url), "allowed: {url}");
    }
    for url in [
        "http://www.googleapis.com/drive/v3/about",
        "http://oauth2.googleapis.com/token",
        "https://evil.example/drive/v3/about",
        "https://googleapis.com/drive/v3/about",
        "https://drive.googleapis.com/drive/v3/about",
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://www.googleapis.com.evil.example/drive/v3/about",
        "https://xwww.googleapis.com/drive/v3/about",
        "https://142.250.74.10/drive/v3/about",
        "https://[2a00:1450:4001:82b::200a]/drive/v3/about",
        "https://www.googleapis.com:8443/drive/v3/about",
        "https://www.googleapis.com:80/drive/v3/about",
        "https://www.googleapis.com@evil.example/",
        "https://user@www.googleapis.com/drive/v3/about",
        "https://user:pass@oauth2.googleapis.com/token",
        "ftp://www.googleapis.com/drive/v3/about",
        "file:///etc/hosts",
        "www.googleapis.com/drive/v3/about",
        "",
    ] {
        assert!(!allowed_url(url), "refused: {url}");
    }
    // The stub calls allowed_url first: a refused URL never gets a reply.
    let stub = StubTransport::new();
    let r = stub.send(&HttpRequest { method: Method::Get, url: "https://evil.example/".into(), headers: vec![], body: vec![] });
    assert!(matches!(r, Err(TransportError::Refused(_))), "the transport refuses another host: {r:?}");
    let r = stub.send(&HttpRequest { method: Method::Get, url: format!("{API}/about"), headers: vec![], body: vec![] });
    assert!(matches!(&r, Ok(x) if x.status == 599), "an allowed URL without a route is answered 599, no socket: {r:?}");
    // A redirect to another host is never followed.
    let f = signed_in();
    f.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), Reply { status: 302, headers: vec![("location".into(), "https://evil.example/files/TEST-vylet".into())], body: vec![] });
    let r = f.drive.get(&RemoteId("TEST-vylet".into()));
    assert!(matches!(r, Err(RemoteError::Other(_))), "a redirect → Other: {r:?}");
    // A resumable Location on another host is refused before anything is sent to it.
    let g = signed_in();
    g.stub.on(Method::Post, &format!("{UPLOAD}/files?"), Reply { status: 200, headers: vec![("location".into(), "https://evil.example/upload?upload_id=X".into())], body: b"{}".to_vec() });
    let r = g.drive.create(&RemoteId("TEST-attachments".into()), "velký.bin", &vec![1u8; 6 * MIB]);
    assert!(matches!(r, Err(RemoteError::Other(_))), "a Location on another host → Other: {r:?}");
    assert_eq!(drive_requests(&g.stub).len(), 1, "positive control: the session start was sent");
    let all = f.stub.requests().into_iter().chain(g.stub.requests()).collect::<Vec<_>>();
    assert!(all.iter().all(|r| allowed_url(&r.url)), "every request the adapter sent is to an allowed URL");
    // Not signed in: zero requests.
    let clock = Arc::new(FakeClock::new(NOW));
    let stub = StubTransport::new();
    stub.on(Method::Post, TOKEN_URL, fx("token-refresh"));
    stub.on(Method::Get, &format!("{API}/about"), fx("about"));
    let auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), stub.clone(), Arc::new(MemStore::default()), clock));
    let d = DriveRemote::new(auth.clone(), stub.clone());
    assert!(!auth.signed_in(), "no refresh token: not signed in");
    let r = d.account();
    assert!(matches!(r, Err(RemoteError::NeedsSignIn)), "not signed in → NeedsSignIn: {r:?}");
    assert_eq!(stub.requests().len(), 0, "not signed in: zero requests");
}

// ------------------------------------------------------------------------------------------------ NFR-SEC-01 AC-8

#[test]
fn nfr_sec_01_ac8_token_stays_in_its_store() {
    assert_eq!(pkce_challenge(VERIFIER), CHALLENGE, "PKCE S256: base64url(SHA-256), no padding");
    let clock = Arc::new(FakeClock::new(NOW));
    let stub = StubTransport::new();
    stub.on(Method::Post, TOKEN_URL, fx("token-exchange"));
    stub.on(Method::Post, REVOKE_URL, fx("revoke"));
    let store = Arc::new(MemStore::default());
    let auth = DriveAuth::new(CLIENT.into(), REDIRECT.into(), stub.clone(), store.clone(), clock.clone());
    // The sign-in URL (opened in the browser, never through the transport).
    let url = auth.sign_in_url(VERIFIER, "TEST-STATE");
    let (base, q) = split_url(&url);
    assert_eq!(base, "https://accounts.google.com/o/oauth2/v2/auth", "Google's auth page");
    for (k, v) in [
        ("client_id", CLIENT),
        ("redirect_uri", REDIRECT),
        ("response_type", "code"),
        ("scope", "https://www.googleapis.com/auth/drive"),
        ("code_challenge", CHALLENGE),
        ("code_challenge_method", "S256"),
        ("access_type", "offline"),
        ("prompt", "consent"),
        ("state", "TEST-STATE"),
    ] {
        assert_eq!(q.get(k).map(String::as_str), Some(v), "sign-in URL: {k}");
    }
    assert!(stub.requests().is_empty(), "building the sign-in URL sends nothing");
    // A redirect with another state, or with an error, is refused without a request.
    let r = auth.exchange(&format!("{REDIRECT}?state=OTHER&code=TEST-CODE"), VERIFIER, "TEST-STATE");
    assert!(r.is_err(), "another state is refused");
    let r = auth.exchange(&format!("{REDIRECT}?state=TEST-STATE&error=access_denied"), VERIFIER, "TEST-STATE");
    assert!(r.is_err(), "an error= redirect is refused");
    assert!(stub.requests().is_empty() && store.get().is_none(), "refused redirects send nothing and store nothing");
    // The exchange.
    let r = auth.exchange(&format!("{REDIRECT}?state=TEST-STATE&code=TEST-CODE&scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fdrive"), VERIFIER, "TEST-STATE");
    assert!(r.is_ok(), "the exchange succeeds: {r:?}");
    let reqs = stub.requests();
    assert_eq!(reqs.len(), 1, "one token request");
    assert_eq!((reqs[0].method, reqs[0].url.as_str()), (Method::Post, TOKEN_URL), "POST the token endpoint");
    let b = form(&reqs[0].body);
    for (k, v) in [("client_id", CLIENT), ("code", "TEST-CODE"), ("code_verifier", VERIFIER), ("grant_type", "authorization_code"), ("redirect_uri", REDIRECT)] {
        assert_eq!(b.get(k).map(String::as_str), Some(v), "exchange form: {k}");
    }
    assert!(!b.contains_key("client_secret"), "no client secret");
    assert_eq!(store.get().as_deref(), Some(REFRESH), "the refresh token is in the store");
    assert!(auth.signed_in(), "signed in");
    assert_eq!(ok!(auth.access(false), "access"), ACCESS, "the access token from the exchange, held in memory");
    assert_eq!(stub.requests().len(), 1, "no second token request");
    // Nothing formats a token: errors and Debug output.
    let mut texts = vec![format!("{r:?}")];
    let bad = StubTransport::new();
    bad.on(Method::Post, TOKEN_URL, fx("error-invalid-grant"));
    bad.on(Method::Get, &format!("{API}/files/TEST-vylet?"), fx("error-401"));
    let bad_store = Arc::new(MemStore::default());
    let _ = bad_store.put(REFRESH);
    let bad_auth = Arc::new(DriveAuth::new(CLIENT.into(), REDIRECT.into(), bad.clone(), bad_store, clock.clone()));
    texts.push(format!("{:?}", bad_auth.access(true)));
    texts.push(format!("{:?}", DriveRemote::new(bad_auth, bad.clone()).get(&RemoteId("TEST-vylet".into()))));
    let f = signed_in();
    f.stub.on(Method::Get, &format!("{API}/files/TEST-vylet?"), fx("error-401"));
    texts.push(format!("{:?}", f.drive.get(&RemoteId("TEST-vylet".into()))));
    for e in [RemoteError::NeedsSignIn, RemoteError::Denied("authError".into())] {
        texts.push(format!("{e:?}"));
    }
    for t in &texts {
        assert!(!t.contains("TEST-ACCESS") && !t.contains("TEST-REFRESH"), "no token in an error or Debug output: {t}");
    }
    assert!(stub.requests().iter().chain(f.stub.requests().iter()).all(|r| !r.url.contains("TEST-ACCESS") && !r.url.contains("TEST-REFRESH")), "no token in any URL");
    // Sign out: one revoke with the token in the body, then the store is cleared.
    let r = auth.sign_out();
    assert!(r.is_ok(), "sign out: {r:?}");
    let revokes: Vec<HttpRequest> = stub.requests().into_iter().filter(|r| r.url.starts_with(REVOKE_URL)).collect();
    assert_eq!(revokes.len(), 1, "one revoke request");
    assert_eq!((revokes[0].method, revokes[0].url.as_str()), (Method::Post, REVOKE_URL), "POST /revoke, no token in the URL");
    assert_eq!(form(&revokes[0].body).get("token").map(String::as_str), Some(REFRESH), "the revoked token is in the form body");
    assert_eq!(store.get(), None, "the store is cleared");
    assert!(!auth.signed_in(), "signed out");
    let before = stub.requests().len();
    let r = auth.access(false);
    assert!(matches!(r, Err(RemoteError::NeedsSignIn)), "after sign-out: NeedsSignIn: {r:?}");
    assert_eq!(stub.requests().len(), before, "after sign-out: zero requests");
    // A failed revoke still clears.
    let g = signed_in();
    g.stub.on(Method::Post, REVOKE_URL, fx("error-500"));
    let _ = g.auth.access(false);
    let _ = g.auth.sign_out();
    assert_eq!(g.store.get(), None, "a failed revoke still clears the store");
    assert_eq!(g.stub.requests().iter().filter(|r| r.url.starts_with(REVOKE_URL)).count(), 1, "one revoke attempt");
    let offline_store = Arc::new(MemStore::default());
    let _ = offline_store.put(REFRESH);
    let down = Arc::new(Down(TransportError::Offline, Mutex::new(0)));
    let off = DriveAuth::new(CLIENT.into(), REDIRECT.into(), down, offline_store.clone(), clock);
    let _ = off.sign_out();
    assert_eq!(offline_store.get(), None, "offline: sign-out still clears the store");
}
