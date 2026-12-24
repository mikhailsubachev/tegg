//! Slice SH, L4: docs/acceptance/android-share.md (FR-CAP-08) at the core, through docs/contracts/android-share.md §4
//! (the pending share on disk: the tests write `share.json` and `f<i>` as Kotlin does) and §7 (`ShareStore`,
//! `Core::share_save`, `Core::share_discard`, `share_current`). Fixtures: tests/fixtures/share/ (`shares.json`,
//! `vault/` over a copy of vaults/new-empty), media from tests/fixtures/media/. Everything happens in temporary
//! directories. The note bytes are the ones the UI would send (`@tegg/doc` `shareNote` is checked at L1 against the same
//! `shares.json` strings). Written from the ACs and the contract only (D-61).

mod common;

use std::cell::RefCell;
use std::collections::BTreeMap;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use common::*;
use serde_json::{json, Value};
use tegg_core::share::{share_current, Moment, PendingShare, Refusal, SaveStep, ShareDraft, ShareSave, ShareStore};
use tegg_core::{media_info, media_object, Core, CoreError, CoreOptions, MediaObjectFields, SearchQuery};
use tegg_format::nfc;

const NOW: &str = "2026-12-23T10:15:00+01:00";
const DATE: &str = "2026-12-23";
const ID: &str = "01JSH000000000000000000001";
const ID2: &str = "01JSH000000000000000000002";
const MAX: u64 = 200 * 1024 * 1024;

const TRUHLIK_NOTE: &str = "Quick Notes/Truhlík je hotový.md";
const TRUHLIK_JPG: &str = "_attachments/Truhlík.jpg";
const TRUHLIK_OBJ: &str = "Images/Truhlík.md";
const TRUHLIK_BODY: &str = "Posílám fotku, zítra přivezu hlínu.\n";

// ------------------------------------------------------------------------------------------------ setup (no AC assertions)

fn copy_dir(from: &Path, to: &Path) {
    std::fs::create_dir_all(to).expect("setup: create dir");
    for e in std::fs::read_dir(from).expect("setup: read_dir") {
        let e = e.expect("setup: entry");
        if e.file_name() == std::ffi::OsStr::new("README.md") {
            continue;
        }
        if e.file_type().expect("setup: type").is_dir() {
            copy_dir(&e.path(), &to.join(e.file_name()));
        } else {
            std::fs::copy(e.path(), to.join(e.file_name())).expect("setup: copy");
        }
    }
}

struct World {
    sb: Sandbox,
    root: PathBuf,
    share: PathBuf,
}

fn vault_at(root: &Path) {
    let fx = repo_root().join("tests/fixtures");
    copy_dir(&fx.join("vaults/new-empty"), root);
    copy_dir(&fx.join("share/vault"), root);
    for d in ["Quick Notes", "Images", "PDFs", "_attachments"] {
        std::fs::create_dir_all(root.join(d)).expect("setup: folder");
    }
}

fn world() -> World {
    let sb = sandbox();
    let root = sb.base.join("Zahrada");
    vault_at(&root);
    let share = sb.base.join("files").join("share");
    std::fs::create_dir_all(&share).expect("setup: share dir");
    World { sb, root, share }
}

fn open_at(root: &Path, dirs: &tegg_vault::AppDirs) -> Core {
    let core = match Core::open(root, dirs, CoreOptions { watch: false, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    assert!(core.wait_idle(Duration::from_secs(60)), "setup: indexing idle");
    core
}

impl World {
    fn open(&self) -> Core {
        open_at(&self.root, &self.sb.dirs)
    }
    fn store(&self) -> ShareStore {
        ShareStore::open(&self.share)
    }
    /// The vault's files (not directory entries), NFC path → entry.
    fn files(&self) -> BTreeMap<String, Entry> {
        files_of(&self.root)
    }
}

fn files_of(root: &Path) -> BTreeMap<String, Entry> {
    snapshot(root).into_iter().filter(|(k, _)| !k.ends_with('/')).map(|(k, v)| (nfc(&k), v)).collect()
}

/// Paths added, removed or changed between two snapshots.
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let keys: std::collections::BTreeSet<&String> = a.keys().chain(b.keys()).collect();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k)).cloned().collect()
}

fn set(v: &[&str]) -> Vec<String> {
    let mut s: Vec<String> = v.iter().map(|x| nfc(x)).collect();
    s.sort();
    s
}

fn media(name: &str) -> Vec<u8> {
    std::fs::read(repo_root().join("tests/fixtures/media").join(name)).expect("setup: media fixture")
}

fn cases() -> Value {
    serde_json::from_slice(&std::fs::read(repo_root().join("tests/fixtures/share/shares.json")).expect("setup: shares.json")).expect("setup: json")
}
fn case(name: &str) -> Value {
    let c = cases()["cases"][name].clone();
    assert!(!c.is_null(), "setup: shares.json case {name}");
    c
}
fn expected(name: &str) -> String {
    case(name)["expected"]["bytes"].as_str().expect("setup: expected bytes").replace("{ID}", ID).replace("{NOW}", NOW)
}

enum F {
    Bytes(Option<&'static str>, Vec<u8>),
    Named(Option<String>, Vec<u8>),
    Refused(&'static str, &'static str),
}

/// Writes one published entry as `ShareIntake` does (§4.1).
fn put_entry(share: &Path, id: &str, intent: &Value, files: &[F]) {
    let dir = share.join(id);
    std::fs::create_dir_all(&dir).expect("setup: entry");
    let mut meta = Vec::new();
    for (i, f) in files.iter().enumerate() {
        let (name, bytes, error): (Option<String>, Option<&Vec<u8>>, Option<&str>) = match f {
            F::Bytes(n, b) => (n.map(str::to_string), Some(b), None),
            F::Named(n, b) => (n.clone(), Some(b), None),
            F::Refused(n, e) => (Some(n.to_string()), None, Some(e)),
        };
        if let Some(b) = bytes {
            std::fs::write(dir.join(format!("f{i}")), b).expect("setup: copy");
        }
        meta.push(json!({ "name": name, "size": bytes.map(|b| b.len()).unwrap_or(0), "error": error }));
    }
    let s = |k: &str| intent.get(k).cloned().unwrap_or(Value::Null);
    let j = json!({ "v": 1, "action": s("action"), "mimeType": s("type"), "text": s("text"), "subject": s("subject"),
        "title": s("title"), "processText": s("processText"), "files": meta });
    std::fs::write(dir.join("share.json"), serde_json::to_vec(&j).expect("json")).expect("setup: share.json");
}

/// The entry of a `shares.json` case (its files read from the media fixtures).
fn put_case(share: &Path, id: &str, name: &str) {
    let c = case(name);
    let files: Vec<F> = c["files"]
        .as_array()
        .map(|a| a.iter().map(|f| F::Named(f["name"].as_str().map(str::to_string), media(f["from"].as_str().unwrap()))).collect())
        .unwrap_or_default();
    put_entry(share, id, &c["intent"], &files);
}

fn eid(n: u32) -> String {
    format!("{n:010}")
}

fn draft(title: &str, note_id: &str) -> ShareDraft {
    ShareDraft { type_key: None, title: title.to_string(), text: String::new(), tags: vec![], removed: vec![], note_id: note_id.to_string() }
}

/// The note bytes as the UI sends them (FR-FMT-14 standard header).
fn note(ty: &str, title_yaml: &str, extra: &str, review: bool, body: &str) -> String {
    let r = if review { "review: unreviewed  \n" } else { "" };
    format!("---\nid: {ID}  \ntype: {ty}  \ntitle: {title_yaml}  \n{extra}{r}created: {NOW}  \nmodified: {NOW}  \n\n---\n{body}")
}
fn quick(title: &str, body: &str) -> String {
    note("quick-note", title, "", true, body)
}

fn at_now() -> SystemTime {
    chrono::DateTime::parse_from_rfc3339(NOW).expect("setup: now").into()
}

fn ok_hook() -> impl Fn(SaveStep, Moment) -> std::io::Result<()> {
    |_, _| Ok(())
}

#[allow(clippy::too_many_arguments)]
fn save(core: &Core, store: &ShareStore, id: &str, ty: &str, title: &str, bytes: &str, files: &[usize], hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>) -> Result<String, CoreError> {
    let _ = store.set_draft(id, &draft(title, ID));
    core.share_save(store, id, ShareSave { type_key: ty, title, bytes: bytes.as_bytes(), files, now: at_now(), zone_date: DATE }, hook)
}

fn saved(r: Result<String, CoreError>, what: &str) -> String {
    match r {
        Ok(p) => nfc(&p),
        Err(e) => panic!("{what}: share_save failed: {e:?}"),
    }
}

fn read(root: &Path, rel: &str) -> String {
    std::fs::read_to_string(root.join(rel)).unwrap_or_else(|e| format!("<no file {rel}: {e}>"))
}
fn bytes_of(root: &Path, rel: &str) -> Option<Vec<u8>> {
    std::fs::read(root.join(rel)).ok()
}

/// The object file with `id`, `created` and `modified` masked.
fn masked(text: &str) -> String {
    text.split('\n')
        .map(|l| {
            for k in ["id", "created", "modified"] {
                if l.starts_with(&format!("{k}: ")) {
                    return format!("{k}: *  ");
                }
            }
            l.to_string()
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn object_bytes(title: &str, embed: &str, bytes: &[u8], source: Option<&str>) -> String {
    let info = media_info(bytes).expect("setup: media_info");
    let text = media_object(&MediaObjectFields {
        id: "*".into(),
        title: title.into(),
        now: "*".into(),
        embed: embed.into(),
        info,
        size: bytes.len() as u64,
        source: source.map(str::to_string),
    });
    masked(&text)
}

fn check_object(root: &Path, path: &str, title: &str, embed: &str, bytes: &[u8], source: Option<&str>) {
    assert_eq!(masked(&read(root, path)), object_bytes(title, embed, bytes, source), "{path}: the object (R72 keys)");
}

struct ReadOnly(PathBuf);
impl ReadOnly {
    fn new(p: PathBuf) -> ReadOnly {
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o555)).expect("setup: chmod");
        ReadOnly(p)
    }
}
impl Drop for ReadOnly {
    fn drop(&mut self) {
        let _ = std::fs::set_permissions(&self.0, std::fs::Permissions::from_mode(0o755));
    }
}

fn no_tmp(root: &Path) {
    let tmp: Vec<String> = snapshot(root).keys().filter(|k| k.contains(".tegg-tmp")).cloned().collect();
    assert_eq!(tmp, Vec::<String>::new(), "no .tegg-tmp file is left (FR-SYN-02)");
}

// ------------------------------------------------------------------------------------------------ the store (§4)

#[test]
fn fr_cap_08_ac39_second_share_waits() {
    let w = world();
    for (n, name) in [(1u32, "text"), (2, "selection"), (3, "bare-link")] {
        put_case(&w.share, &eid(n), name);
    }
    std::fs::create_dir_all(w.share.join("tmp-4")).expect("setup: an entry being copied");
    let store = w.store();
    assert_eq!(store.ids(), vec![eid(1), eid(2), eid(3)], "published entries in arrival order; tmp-* isn't published");
    let first = share_current(&store, None).map(|s| (s.id, s.text));
    assert_eq!(first, Some((eid(1), case("text")["intent"]["text"].as_str().map(str::to_string))), "the first one is current");
    assert!(store.remove(&eid(1)).is_ok(), "the first is done with");
    // A process kill: the store is reopened.
    let store = ShareStore::open(&w.share);
    assert_eq!(store.ids(), vec![eid(2), eid(3)], "none is lost across a restart");
    assert_eq!(share_current(&store, None).map(|s| (s.id, s.process_text)), Some((eid(2), Some("Sázejte ji do květináče".into()))), "then the second, with its own content");
    // An entry whose share.json doesn't parse is removed, and the queue goes on.
    std::fs::write(w.share.join(eid(2)).join("share.json"), b"{ not json").expect("setup: broken entry");
    assert_eq!(share_current(&store, None).map(|s| s.id), Some(eid(3)), "the broken entry is skipped");
    assert!(!w.share.join(eid(2)).exists(), "and removed (§4.2)");
}

#[test]
fn fr_cap_08_ac38_pending_share_survives_process_death() {
    let w = world();
    put_case(&w.share, &eid(1), "text-and-picture");
    let before = w.files();
    let d = ShareDraft { type_key: Some("odkaz".into()), title: "Upravený název".into(), text: "Řádek\n".into(), tags: vec!["zahrádka".into()], removed: vec![0], note_id: ID.into() };
    let store = w.store();
    assert!(store.set_draft(&eid(1), &d).is_ok(), "the draft is stored");
    drop(store);
    let store = w.store();
    let got: Option<PendingShare> = store.read(&eid(1));
    assert!(got.is_some(), "the pending share is there after the restart");
    let got = got.expect("asserted above");
    assert_eq!(got.draft, Some(d), "title, text, type, chips and removed files edited before the kill are kept (AP-SH24)");
    assert_eq!(got.action, "android.intent.action.SEND");
    assert_eq!(got.text.as_deref(), case("text-and-picture")["intent"]["text"].as_str(), "the same text");
    assert_eq!(got.files.iter().map(|f| nfc(&f.name)).collect::<Vec<_>>(), vec![nfc("Truhlík.jpg")], "the same files");
    assert_eq!(store.file(&eid(1), 0), Some(media("plain.jpg")), "the copy byte for byte");
    assert_eq!(changed(&before, &w.files()), Vec::<String>::new(), "nothing is written to the vault");
}

#[test]
fn fr_cap_08_ac27_pending_share_is_private_and_removed() {
    let w = world();
    let core = w.open();
    let before = w.files();
    put_case(&w.share, &eid(1), "text-and-picture");
    let store = w.store();
    assert_eq!(share_current(&store, Some(&core)).map(|s| s.id), Some(eid(1)), "pending");
    assert!(!w.share.starts_with(&w.root), "setup: the copy is in app-private storage");
    assert_eq!(changed(&before, &w.files()), Vec::<String>::new(), "before Save nothing of it is in the vault");
    let path = saved(save(&core, &store, &eid(1), "quick-note", "Truhlík je hotový", &quick("Truhlík je hotový", TRUHLIK_BODY), &[0], &ok_hook()), "Save");
    assert_eq!(path, nfc(TRUHLIK_NOTE));
    assert_eq!(bytes_of(&w.root, TRUHLIK_JPG), Some(media("plain.jpg")), "Save writes the file byte for byte (from the private copy)");
    assert!(!w.share.join(eid(1)).exists(), "after Save the private copy and the pending share are removed");
    assert_eq!(store.ids(), Vec::<String>::new());

    put_case(&w.share, &eid(2), "pdf");
    let after_save = w.files();
    assert!(core.share_discard(&store, &eid(2)).is_ok(), "Cancel");
    assert!(!w.share.join(eid(2)).exists(), "after Cancel the private copy and the pending share are removed");
    assert_eq!(changed(&after_save, &w.files()), Vec::<String>::new(), "Cancel writes nothing");
}

#[test]
fn fr_cap_08_ac28_partial_refusal() {
    let w = world();
    let c = case("one-unsupported");
    let mut files: Vec<F> = c["files"].as_array().unwrap().iter().map(|f| F::Named(f["name"].as_str().map(str::to_string), media(f["from"].as_str().unwrap()))).collect();
    files.push(F::Bytes(Some("Prázdný.jpg"), vec![]));
    files.push(F::Refused("Ztracený.jpg", "unreadable"));
    put_entry(&w.share, &eid(1), &c["intent"], &files);
    let core = w.open();
    let store = w.store();
    let got = store.read(&eid(1));
    assert!(got.is_some(), "the store reads the pending share");
    let got = got.expect("asserted above");
    let rows: Vec<(String, Option<Refusal>, Option<String>)> = got.files.iter().map(|f| (nfc(&f.name), f.error, f.media_type.clone())).collect();
    let ok = |n: &str, m: &str| (nfc(n), None, Some(m.to_string()));
    let no = |n: &str, r: Refusal| (nfc(n), Some(r), None);
    assert_eq!(
        rows,
        vec![
            ok("Záhon 1.jpg", "image/jpeg"), ok("Záhon 2.jpg", "image/jpeg"), ok("Záhon 3.gif", "image/gif"), ok("Záhon 4.webp", "image/webp"),
            no("Skica zahrady.tiff", Refusal::Unsupported), no("Prázdný.jpg", Refusal::Unsupported), no("Ztracený.jpg", Refusal::Unreadable),
        ],
        "the type is decided by content (R72); a 0-byte file is refused; an unreadable one stays unreadable"
    );
    assert!(!w.share.join(eid(1)).join("f4").exists(), "no copy of a refused file is kept (§4.2)");
    assert_eq!(store.file(&eid(1), 4), None, "a refused file is never served");

    let before = w.files();
    let path = saved(save(&core, &store, &eid(1), "quick-note", "", &quick("Untitled", ""), &[0, 1, 2, 3], &ok_hook()), "Save");
    assert_eq!(path, "Quick Notes/Untitled.md");
    let new = changed(&before, &w.files());
    assert_eq!(new.len(), 9, "four pairs and the note: {new:?}");
    assert!(!new.iter().any(|p| p.contains("Skica") || p.contains("tiff") || p.contains("Prázdný") || p.contains("Ztracený")), "nothing of the refused files: {new:?}");
    let body = read(&w.root, &path);
    assert_eq!(body.matches("](../_attachments/").count(), 4, "a note with four embeds: {body}");

    // A JPEG named .tiff is accepted and keeps its name (CP-SH13).
    put_entry(&w.share, &eid(2), &c["intent"], &[F::Bytes(Some("Fotka.tiff"), media("plain.jpg"))]);
    let f = store.read(&eid(2)).map(|s| (s.files[0].error, s.files[0].media_type.clone()));
    assert_eq!(f, Some((None, Some("image/jpeg".to_string()))), "a JPEG named .tiff is accepted");
}

#[test]
fn fr_cap_08_ac9_files_without_a_name_get_one_from_the_content() {
    let w = world();
    let intent = json!({ "action": "android.intent.action.SEND_MULTIPLE", "type": "*/*" });
    put_entry(&w.share, &eid(1), &intent, &[
        F::Named(None, media("plain.jpg")),
        F::Named(Some("  ".into()), media("tri-strany.pdf")),
        F::Named(None, media("zprava.docx")),
        F::Named(Some("Čac\u{30c}".into()), media("pixel.webp")),
    ]);
    let names: Vec<String> = w.store().read(&eid(1)).map(|s| s.files.into_iter().map(|f| f.name).collect()).unwrap_or_default();
    assert_eq!(names, vec!["image.jpg".to_string(), "document.pdf".to_string(), "file".to_string(), nfc("Čač")], "AP-SH14; names are NFC");
}

#[test]
fn fr_cap_08_ac29_over_200_mb_has_its_own_message() {
    let w = world();
    let intent = json!({ "action": "android.intent.action.SEND_MULTIPLE", "type": "image/*" });
    put_entry(&w.share, &eid(1), &intent, &[F::Bytes(Some("Přesně.jpg"), media("plain.jpg")), F::Bytes(Some("Větší.jpg"), media("plain.jpg"))]);
    let grow = |i: usize, len: u64| {
        std::fs::OpenOptions::new().write(true).open(w.share.join(eid(1)).join(format!("f{i}"))).and_then(|f| f.set_len(len)).expect("setup: sparse file");
    };
    grow(0, MAX);
    grow(1, MAX + 1);
    put_entry(&w.share, &eid(2), &intent, &[F::Refused("Film.jpg", "tooLarge")]);
    let store = w.store();
    let got = store.read(&eid(1));
    assert!(got.is_some(), "the store reads the pending share");
    let got = got.expect("asserted above");
    let rows: Vec<(Option<Refusal>, u64)> = got.files.iter().map(|f| (f.error, f.size)).collect();
    assert_eq!((rows[0], rows[1].0), ((None, MAX), Some(Refusal::TooLarge)), "200 x 1024 x 1024 bytes is accepted; one byte more is refused as too large, not as unsupported");
    assert!(!w.share.join(eid(1)).join("f1").exists(), "no copy of a refused file stays in app storage");
    let big = store.read(&eid(2)).map(|s| (nfc(&s.files[0].name), s.files[0].error));
    assert_eq!(big, Some((nfc("Film.jpg"), Some(Refusal::TooLarge))), "a file Kotlin refused as tooLarge keeps its refusal");
}

#[test]
fn fr_cap_08_ac19_file_list_and_remove() {
    let w = world();
    put_case(&w.share, &eid(1), "pdf");
    let got = w.store().read(&eid(1));
    assert!(got.is_some(), "the store reads the pending share");
    let got = got.expect("asserted above");
    let f = &got.files[0];
    assert_eq!((nfc(&f.name), f.media_type.as_deref(), f.size, f.pages), (nfc("Rozpočet zahrady 2027.pdf"), Some("application/pdf"), media("tri-strany.pdf").len() as u64, Some(3)), "page count and size");

    // A removed file (not in `files`) is not written.
    put_case(&w.share, &eid(2), "pictures");
    let core = w.open();
    let before = w.files();
    let store = w.store();
    let path = saved(save(&core, &store, &eid(2), "quick-note", "", &quick("Untitled", ""), &[1], &ok_hook()), "Save");
    assert_eq!(changed(&before, &w.files()), set(&[path.as_str(), "_attachments/image.webp", "Images/Capture 2026-12-23 1.md"]), "only the kept file");
}

// ------------------------------------------------------------------------------------------------ note bytes (§7.2)

fn save_text(name: &str, ty: &str, title: &str, bytes: &str) -> (World, String, Vec<String>) {
    let w = world();
    put_case(&w.share, &eid(1), name);
    let core = w.open();
    let before = w.files();
    let path = saved(save(&core, &w.store(), &eid(1), ty, title, bytes, &[], &ok_hook()), name);
    let diff = changed(&before, &w.files());
    (w, path, diff)
}

#[test]
fn fr_cap_08_ac21_text_note_bytes() {
    let want = expected("text");
    let (w, path, diff) = save_text("text", "quick-note", "Koupit hlínu a květináč", &want);
    assert_eq!(path, nfc("Quick Notes/Koupit hlínu a květináč.md"));
    assert_eq!(read(&w.root, &path), want, "exactly the bytes of shares.json");
    assert_eq!(diff, vec![path.clone()], "no other file: no Tags/ file, no .tegg/ change");
    assert!(!want.contains("captured"), "setup: no captured key");
    // (TZ) the offset is the bytes' own.
    let ny = want.replace(NOW, "2026-12-23T04:15:00-05:00");
    let (w, path, _) = save_text("text", "quick-note", "Koupit hlínu a květináč", &ny);
    assert_eq!(read(&w.root, &path), ny, "America/New_York: the bytes as given");
    // An NFD title gives an NFC file name (FR-FMT-12).
    let nfd = "Koupit hli\u{301}nu a kve\u{30c}tina\u{301}c\u{30c}";
    let (w, path, _) = save_text("text", "quick-note", nfd, &want);
    assert_eq!(path, nfc("Quick Notes/Koupit hlínu a květináč.md"), "NFC file name");
    assert!(w.root.join(&path).exists());
}

#[test]
fn fr_cap_08_ac22_url_attribute_and_body() {
    for (name, title) in [("page", "Bylinky na malém balkoně"), ("highlight", "Máta přeroste všechno, co jí postavíte do cesty. Sázejte ji do květináče.")] {
        let want = expected(name);
        let (w, path, diff) = save_text(name, "odkaz", title, &want);
        assert_eq!(path, nfc(case(name)["expected"]["path"].as_str().unwrap()), "{name}: the Odkaz folder");
        assert_eq!(read(&w.root, &path), want, "{name}: the link in the body and url: = the link");
        assert_eq!(diff, vec![path], "{name}: one file");
    }
}

#[test]
fn fr_cap_08_ac23_selection_note_bytes() {
    let want = expected("selection");
    assert!(want.ends_with("---\n"), "setup: the bytes end ---");
    let (w, path, diff) = save_text("selection", "quick-note", "Sázejte ji do květináče", &want);
    assert_eq!(read(&w.root, &path), want);
    assert_eq!(path, nfc("Quick Notes/Sázejte ji do květináče.md"));
    assert_eq!(diff, vec![path], "no embed paragraph without files");
}

#[test]
fn fr_cap_08_ac12_type_default_and_change() {
    let title = "Koupit květináč tomorrow !high";
    let bytes = note("task", title, "status: To do  \n", false, "");
    let (w, path, diff) = save_text("text", "task", title, &bytes);
    assert_eq!(path, nfc("Tasks/Koupit květináč tomorrow !high.md"), "the title as typed");
    assert_eq!(read(&w.root, &path), bytes, "status: To do, no due or priority");
    assert_eq!(diff, vec![path]);
}

#[test]
fn fr_cap_08_ac15_edits_are_saved_as_shown() {
    // An emptied title is saved as Untitled; a #slovo typed into the title stays there.
    let (w, path, _) = save_text("text", "quick-note", "", &quick("Untitled", "Zalít v pátek.\n"));
    assert_eq!(path, "Quick Notes/Untitled.md");
    assert_eq!(read(&w.root, &path), quick("Untitled", "Zalít v pátek.\n"));
    let t = "Zalít mátu #slovo";
    let bytes = quick("\"Zalít mátu #slovo\"", "");
    let (w, path, _) = save_text("text", "quick-note", t, &bytes);
    assert_eq!(read(&w.root, &path), bytes, "the share isn't parsed again");
}

#[test]
fn fr_cap_08_ac43_share_makes_no_connection() {
    let body = "![x](https://example.org/a.png)\nhttps://zahradnik.example/bylinky-na-balkone\n";
    let bytes = quick("Obrázek z webu", body);
    let (w, path, diff) = save_text("page", "quick-note", "Obrázek z webu", &bytes);
    assert_eq!(read(&w.root, &path), bytes, "the remote image line and the link are written as they are");
    assert_eq!(diff, vec![path], "nothing is downloaded into the vault and no source app is recorded");
}

// ------------------------------------------------------------------------------------------------ media (§7.2)

fn truhlik(w: &World, core: &Core, store: &ShareStore, hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>) -> Result<String, CoreError> {
    let _ = w;
    save(core, store, &eid(1), "quick-note", "Truhlík je hotový", &quick("Truhlík je hotový", TRUHLIK_BODY), &[0], hook)
}

fn truhlik_bytes(embed_file: &str) -> String {
    quick("Truhlík je hotový", &format!("{TRUHLIK_BODY}\n![Truhlík](../_attachments/{embed_file})\n"))
}

#[test]
fn fr_cap_08_ac10_text_with_picture_is_one_note() {
    let w = world();
    put_case(&w.share, &eid(1), "text-and-picture");
    let core = w.open();
    let before = w.files();
    let path = saved(truhlik(&w, &core, &w.store(), &ok_hook()), "Save");
    assert_eq!(path, nfc(TRUHLIK_NOTE));
    let notes: Vec<String> = changed(&before, &w.files()).into_iter().filter(|p| p.starts_with("Quick Notes/")).collect();
    assert_eq!(notes, vec![nfc(TRUHLIK_NOTE)], "one note, not two");
    assert_eq!(read(&w.root, &path), truhlik_bytes("Truhlík.jpg"), "the text, an empty line, the embed");
}

#[test]
fn fr_cap_08_ac24_media_files_objects_and_embeds() {
    // Text with a picture: exactly three new files.
    let w = world();
    put_case(&w.share, &eid(1), "text-and-picture");
    let core = w.open();
    let before = w.files();
    let jpg = media("plain.jpg");
    let path = saved(truhlik(&w, &core, &w.store(), &ok_hook()), "text-and-picture");
    assert_eq!(changed(&before, &w.files()), set(&[TRUHLIK_JPG, TRUHLIK_OBJ, TRUHLIK_NOTE]), "exactly three new files");
    assert_eq!(bytes_of(&w.root, TRUHLIK_JPG), Some(jpg.clone()), "byte for byte the shared file");
    check_object(&w.root, TRUHLIK_OBJ, "Truhlík", "Truhlík.jpg", &jpg, Some("Truhlík je hotový"));
    assert_eq!(read(&w.root, &path), truhlik_bytes("Truhlík.jpg"));

    // Generic names, untitled and with a typed title.
    for (title, names) in [("", ["Capture 2026-12-23 1", "Capture 2026-12-23 2"]), ("Balkon v prosinci", ["Balkon v prosinci 1", "Balkon v prosinci 2"])] {
        let w = world();
        put_case(&w.share, &eid(1), "pictures");
        let core = w.open();
        let before = w.files();
        let shown = if title.is_empty() { "Untitled" } else { title };
        let path = saved(save(&core, &w.store(), &eid(1), "quick-note", title, &quick(shown, ""), &[0, 1], &ok_hook()), "pictures");
        assert_eq!(path, format!("Quick Notes/{shown}.md"));
        let objs = [format!("Images/{}.md", names[0]), format!("Images/{}.md", names[1])];
        assert_eq!(
            changed(&before, &w.files()),
            set(&["_attachments/IMG_20261223_101500.jpg", "_attachments/image.webp", &objs[0], &objs[1], &path]),
            "title {title:?}"
        );
        let source = if title.is_empty() { None } else { Some(title) };
        check_object(&w.root, &objs[0], names[0], "IMG_20261223_101500.jpg", &media("plain.jpg"), source);
        check_object(&w.root, &objs[1], names[1], "image.webp", &media("pixel.webp"), source);
        assert_eq!(bytes_of(&w.root, "_attachments/image.webp"), Some(media("pixel.webp")));
        assert_eq!(
            read(&w.root, &path),
            quick(shown, &format!("\n![{}](../_attachments/IMG_20261223_101500.jpg)\n\n![{}](../_attachments/image.webp)\n", names[0], names[1])),
            "one embed paragraph per file in share order"
        );
    }

    // A PDF: the file, a PDFs/ object with pages: 3, and a link; the note's stem avoids the object's (§7.2 step 1).
    let w = world();
    put_case(&w.share, &eid(1), "pdf");
    let core = w.open();
    let before = w.files();
    let t = "Rozpočet zahrady 2027";
    let path = saved(save(&core, &w.store(), &eid(1), "quick-note", t, &quick(t, ""), &[0], &ok_hook()), "pdf");
    assert_eq!(path, nfc("Quick Notes/Rozpočet zahrady 2027 (2).md"));
    assert_eq!(changed(&before, &w.files()), set(&["_attachments/Rozpočet zahrady 2027.pdf", "PDFs/Rozpočet zahrady 2027.md", &path]));
    assert_eq!(bytes_of(&w.root, "_attachments/Rozpočet zahrady 2027.pdf"), Some(media("tri-strany.pdf")));
    let obj = read(&w.root, "PDFs/Rozpočet zahrady 2027.md");
    assert!(obj.contains("type: pdf  \n") && obj.contains("pages: 3  \n"), "a PDF object with pages: 3: {obj}");
    let link = tegg_format::standard::media_link(&path, "_attachments/Rozpočet zahrady 2027.pdf", t);
    assert!(link.starts_with("[Rozpočet zahrady 2027.pdf]("), "setup: a PDF is a link with its file name");
    assert_eq!(read(&w.root, &path), quick(t, &format!("\n{link}\n")), "a link to the file");

    // HEIC: byte for byte as .heic.
    let w = world();
    put_case(&w.share, &eid(1), "heic");
    let core = w.open();
    let path = saved(save(&core, &w.store(), &eid(1), "quick-note", "", &quick("Untitled", ""), &[0], &ok_hook()), "heic");
    assert_eq!(bytes_of(&w.root, "_attachments/IMG_20261223_101600.heic"), Some(media("header.heic")));
    assert!(read(&w.root, &path).contains("](../_attachments/IMG_20261223_101600.heic)"), "embedded");
}

#[test]
fn fr_cap_08_ac9_files_without_text() {
    let w = world();
    put_case(&w.share, &eid(1), "pictures");
    let core = w.open();
    let path = saved(save(&core, &w.store(), &eid(1), "quick-note", "", &quick("Untitled", ""), &[0, 1], &ok_hook()), "pictures");
    assert_eq!(path, "Quick Notes/Untitled.md", "saved without a typed title the note is Untitled");
}

#[test]
fn fr_cap_08_ac25_source_names_the_note_written() {
    let w = world();
    let old = "---\nid: 01JSH000000000000000000099\ntype: quick-note\ntitle: Truhlík je hotový\n---\nStarý.\n";
    write_raw(&w.root, TRUHLIK_NOTE, old.as_bytes());
    put_case(&w.share, &eid(1), "text-and-picture");
    let core = w.open();
    let path = saved(truhlik(&w, &core, &w.store(), &ok_hook()), "Save");
    assert_eq!(path, nfc("Quick Notes/Truhlík je hotový (2).md"));
    assert_eq!(read(&w.root, TRUHLIK_NOTE), old, "the old note is unchanged");
    let obj = read(&w.root, TRUHLIK_OBJ);
    let source = obj.lines().find_map(|l| l.trim_end().strip_prefix("source: \"[[")?.strip_suffix("]]\""));
    assert!(source.is_some(), "the object has a source: {obj}");
    let source = source.expect("asserted above").to_string();
    let target = source.split('|').next().unwrap().to_string();
    assert!(core.wait_idle(Duration::from_secs(60)));
    let resolved = core.resolve_links(TRUHLIK_OBJ, &[target]).first().and_then(|r| r.path.clone()).map(|p| nfc(&p));
    assert_eq!(resolved, Some(path), "source resolves to the new note, not the old one (got [[{source}]])");
}

#[test]
fn fr_cap_08_ac26_note_is_written_last() {
    let w = world();
    put_case(&w.share, &eid(1), "pictures");
    let core = w.open();
    let store = w.store();
    let log: RefCell<Vec<(SaveStep, Moment)>> = RefCell::new(Vec::new());
    let present: RefCell<Vec<bool>> = RefCell::new(Vec::new());
    let root = w.root.clone();
    let hook = |s: SaveStep, m: Moment| {
        log.borrow_mut().push((s, m));
        if (s, m) == (SaveStep::Note, Moment::Before) {
            for p in ["_attachments/IMG_20261223_101500.jpg", "_attachments/image.webp", "Images/Capture 2026-12-23 1.md", "Images/Capture 2026-12-23 2.md"] {
                present.borrow_mut().push(root.join(p).exists());
            }
        }
        Ok(())
    };
    saved(save(&core, &store, &eid(1), "quick-note", "", &quick("Untitled", ""), &[0, 1], &hook), "Save");
    use Moment::{After, Before};
    use SaveStep::{File, Note, Object};
    assert_eq!(
        *log.borrow(),
        [File(0), Object(0), File(1), Object(1), Note].iter().flat_map(|s| [(*s, Before), (*s, After)]).collect::<Vec<_>>(),
        "attachment, then its object, per file; the note last"
    );
    assert_eq!(*present.borrow(), vec![true; 4], "every file the note embeds exists before the note is written");

    // Stopping before each write: never a note that embeds a missing file, and no temp file.
    for stop in [File(0), Object(0), File(1), Object(1), Note] {
        let w = world();
        put_case(&w.share, &eid(1), "pictures");
        let core = w.open();
        let before = w.files();
        let hook = |s: SaveStep, m: Moment| if s == stop && m == Before { Err(std::io::Error::other("killed (test)")) } else { Ok(()) };
        let r = save(&core, &w.store(), &eid(1), "quick-note", "", &quick("Untitled", ""), &[0, 1], &hook);
        assert!(r.is_err(), "{stop:?}: the call ends at the hook");
        let new = changed(&before, &w.files());
        assert!(!new.iter().any(|p| p.starts_with("Quick Notes/")), "{stop:?}: no note yet: {new:?}");
        let done = [File(0), Object(0), File(1), Object(1), Note].iter().position(|s| *s == stop).unwrap();
        assert_eq!(new.len(), done, "{stop:?}: exactly the writes before it: {new:?}");
        no_tmp(&w.root);
    }
}

// ------------------------------------------------------------------------------------------------ failures and death (§7.3, §7.4)

const THREE: [&str; 3] = ["Jedna.jpg", "Dva.jpg", "Tři.jpg"];

fn three(w: &World) -> Vec<String> {
    let files: Vec<F> = THREE.iter().map(|n| F::Bytes(Some(n), media("plain.jpg"))).collect();
    put_entry(&w.share, &eid(1), &json!({ "action": "android.intent.action.SEND_MULTIPLE", "type": "image/*" }), &files);
    let mut all: Vec<&str> = vec!["_attachments/Jedna.jpg", "_attachments/Dva.jpg", "_attachments/Tři.jpg", "Images/Jedna.md", "Images/Dva.md", "Images/Tři.md", "Quick Notes/Záhon.md"];
    all.sort();
    set(&all)
}
fn three_save(core: &Core, store: &ShareStore, hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>) -> Result<String, CoreError> {
    save(core, store, &eid(1), "quick-note", "Záhon", &quick("Záhon", ""), &[0, 1, 2], hook)
}

#[test]
fn fr_cap_08_ac33_retry_after_failure_makes_no_duplicate() {
    // The note's folder read-only; the second picture's folder read-only; an object folder read-only.
    for (what, folder, at, left) in [
        ("at the note", "Quick Notes", SaveStep::Note, 6usize),
        ("at the second of three pictures", "_attachments", SaveStep::File(1), 2),
        ("at an object", "Images", SaveStep::Object(1), 2),
    ] {
        let w = world();
        let all = three(&w);
        let core = w.open();
        let store = w.store();
        let before = w.files();
        let ro: RefCell<Option<ReadOnly>> = RefCell::new(None);
        let dir = w.root.join(folder);
        let hook = |s: SaveStep, m: Moment| {
            if s == at && m == Moment::Before {
                *ro.borrow_mut() = Some(ReadOnly::new(dir.clone()));
            }
            Ok(())
        };
        let r = three_save(&core, &store, &hook);
        assert!(r.is_err(), "{what}: the write fails");
        drop(ro.borrow_mut().take());
        let partial = changed(&before, &w.files());
        assert_eq!(partial.len(), left, "{what}: the finished pairs stay, an attachment without its object doesn't (trash-media AC-7): {partial:?}");
        assert!(!partial.iter().any(|p| p.starts_with("Quick Notes/")), "{what}: no note");
        no_tmp(&w.root);
        assert_eq!(store.ids(), vec![eid(1)], "{what}: the pending share is kept");
        // Try again, after a restart too.
        let store = w.store();
        saved(three_save(&core, &store, &ok_hook()), what);
        assert_eq!(changed(&before, &w.files()), all, "{what}: exactly one note, one attachment and one object per file");
        assert_eq!(store.ids(), Vec::<String>::new(), "{what}: done");
    }
}

#[test]
fn fr_cap_08_ac33_cancel_after_a_failure_leaves_nothing() {
    let w = world();
    three(&w);
    let core = w.open();
    let store = w.store();
    let before = w.files();
    let hook = |s: SaveStep, m: Moment| if s == SaveStep::Note && m == Moment::Before { Err(std::io::Error::other("fail")) } else { Ok(()) };
    assert!(three_save(&core, &store, &hook).is_err());
    assert_eq!(changed(&before, &w.files()).len(), 6, "setup: the three pairs are written");
    assert!(core.share_discard(&store, &eid(1)).is_ok(), "Cancel");
    assert_eq!(changed(&before, &w.files()), Vec::<String>::new(), "D-3581: Cancel leaves nothing");
    assert_eq!(store.ids(), Vec::<String>::new(), "the share is discarded");

    // A file changed since this share wrote it is left alone.
    let w = world();
    three(&w);
    let core = w.open();
    let store = w.store();
    assert!(three_save(&core, &store, &hook).is_err());
    let mine = "uživatelova úprava\n";
    std::fs::write(w.root.join("Images/Dva.md"), mine).expect("setup: the owner edits an object");
    assert!(core.share_discard(&store, &eid(1)).is_ok(), "Cancel");
    assert_eq!(read(&w.root, "Images/Dva.md"), mine, "only unchanged files are removed");
    assert!(!w.root.join("Images/Jedna.md").exists(), "the unchanged ones are removed");
}

#[test]
fn fr_cap_08_ac33_changed_title_or_files_rewrites_the_pairs() {
    let w = world();
    three(&w);
    let core = w.open();
    let store = w.store();
    let before = w.files();
    let hook = |s: SaveStep, m: Moment| if s == SaveStep::Note && m == Moment::Before { Err(std::io::Error::other("fail")) } else { Ok(()) };
    assert!(three_save(&core, &store, &hook).is_err());
    assert_eq!(changed(&before, &w.files()).len(), 6, "setup: the three pairs are written");
    // The owner renames the capture and removes the second file, then taps Try again.
    let path = saved(save(&core, &store, &eid(1), "quick-note", "Jiný záhon", &quick("Jiný záhon", ""), &[0, 2], &ok_hook()), "Try again");
    assert_eq!(
        changed(&before, &w.files()),
        set(&["_attachments/Jedna.jpg", "_attachments/Tři.jpg", "Images/Jedna.md", "Images/Tři.md", path.as_str()]),
        "no pair of the removed file, no duplicate"
    );
    assert!(read(&w.root, "Images/Jedna.md").contains("source: \"[[Jiný záhon]]\""), "source follows the note");
}

#[test]
fn fr_cap_08_ac33_another_vault_gets_a_complete_capture() {
    // D-3584: the pictures of the failed save stay in the first vault.
    let w = world();
    let all = three(&w);
    let core = w.open();
    let store = w.store();
    let hook = |s: SaveStep, m: Moment| if s == SaveStep::Note && m == Moment::Before { Err(std::io::Error::other("fail")) } else { Ok(()) };
    assert!(three_save(&core, &store, &hook).is_err());
    let first = w.files();
    drop(core);
    let other = w.sb.base.join("Jiný trezor");
    vault_at(&other);
    let core = open_at(&other, &w.sb.dirs);
    let before = files_of(&other);
    saved(three_save(&core, &store, &ok_hook()), "Try again in the other vault");
    assert_eq!(changed(&before, &files_of(&other)), all, "a complete capture in the current vault");
    assert_eq!(changed(&first, &w.files()), Vec::<String>::new(), "the first vault is left as it was");
}

#[test]
fn fr_cap_08_ac36_interrupted_save_resumes_without_duplicates() {
    use Moment::{After, Before};
    use SaveStep::{File, Note, Object};
    let names = ["_attachments/Jedna.jpg", "_attachments/Dva.jpg", "Images/Jedna.md", "Images/Dva.md", "Quick Notes/Záhon.md"];
    for stop in [File(0), Object(0), File(1), Object(1), Note] {
        for moment in [Before, After] {
            let w = world();
            put_entry(&w.share, &eid(1), &json!({ "action": "android.intent.action.SEND_MULTIPLE", "type": "image/*" }),
                &[F::Bytes(Some("Jedna.jpg"), media("plain.jpg")), F::Bytes(Some("Dva.jpg"), media("plain.jpg"))]);
            let core = w.open();
            let before = w.files();
            let hook = |s: SaveStep, m: Moment| if s == stop && m == moment { Err(std::io::Error::other("killed (test)")) } else { Ok(()) };
            let go = |core: &Core, store: &ShareStore, h: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>| save(core, store, &eid(1), "quick-note", "Záhon", &quick("Záhon", ""), &[0, 1], h);
            assert!(go(&core, &w.store(), &hook).is_err(), "{stop:?} {moment:?}: killed");
            drop(core);
            // The next start.
            let core = w.open();
            let store = w.store();
            let at_start = w.files();
            let current = share_current(&store, Some(&core)).map(|s| s.id);
            if (stop, moment) == (Note, After) {
                assert_eq!(current, None, "the note is written: no sheet");
                assert_eq!(store.ids(), Vec::<String>::new(), "the pending share is dropped");
                assert_eq!(changed(&at_start, &w.files()), Vec::<String>::new(), "no file is added");
            } else {
                assert_eq!(current, Some(eid(1)), "{stop:?} {moment:?}: the sheet shows the pending share");
                saved(go(&core, &store, &ok_hook()), "Save after the restart");
            }
            assert_eq!(changed(&before, &w.files()), set(&names), "{stop:?} {moment:?}: one note, two attachments, two objects, no picture twice");
            no_tmp(&w.root);
        }
    }
}

#[test]
fn fr_cap_08_ac37_no_existing_file_is_overwritten() {
    // The same names are taken.
    let w = world();
    let old: [(&str, &str); 3] = [(TRUHLIK_JPG, "jiný obrázek"), (TRUHLIK_OBJ, "jiný objekt\n"), (TRUHLIK_NOTE, "jiná poznámka\n")];
    for (p, t) in old {
        write_raw(&w.root, p, t.as_bytes());
    }
    put_case(&w.share, &eid(1), "text-and-picture");
    let core = w.open();
    let before = w.files();
    let path = saved(truhlik(&w, &core, &w.store(), &ok_hook()), "Save");
    assert_eq!(changed(&before, &w.files()), set(&["_attachments/Truhlík (2).jpg", "Images/Truhlík (2).md", "Quick Notes/Truhlík je hotový (2).md"]), "the next free names");
    assert_eq!(path, nfc("Quick Notes/Truhlík je hotový (2).md"));
    for (p, t) in old {
        assert_eq!(read(&w.root, p), t, "{p} is unchanged");
    }

    // Two shared files of one name.
    let w = world();
    put_entry(&w.share, &eid(1), &json!({ "action": "android.intent.action.SEND_MULTIPLE", "type": "image/*" }),
        &[F::Bytes(Some("Záhon.jpg"), media("plain.jpg")), F::Bytes(Some("Záhon.jpg"), media("exif6.jpg"))]);
    let core = w.open();
    saved(save(&core, &w.store(), &eid(1), "quick-note", "", &quick("Untitled", ""), &[0, 1], &ok_hook()), "two of one name");
    assert_eq!(bytes_of(&w.root, "_attachments/Záhon.jpg"), Some(media("plain.jpg")));
    assert_eq!(bytes_of(&w.root, "_attachments/Záhon (2).jpg"), Some(media("exif6.jpg")));

    // A file appears at the target path between the name choice and the write.
    for (step, path) in [(SaveStep::File(0), TRUHLIK_JPG), (SaveStep::Object(0), TRUHLIK_OBJ), (SaveStep::Note, TRUHLIK_NOTE)] {
        let w = world();
        put_case(&w.share, &eid(1), "text-and-picture");
        let core = w.open();
        let before = w.files();
        let root = w.root.clone();
        let done = std::cell::Cell::new(false);
        let hook = |s: SaveStep, m: Moment| {
            if s == step && m == Moment::Before && !done.replace(true) {
                write_raw(&root, path, "cizí soubor\n".as_bytes());
            }
            Ok(())
        };
        let note_path = saved(truhlik(&w, &core, &w.store(), &hook), "Save with an intruder");
        assert_eq!(read(&w.root, path), "cizí soubor\n", "{step:?}: the file that appeared is not overwritten");
        let new = changed(&before, &w.files());
        assert_eq!(new.len(), 4, "{step:?}: the intruder, one attachment, one object, one note: {new:?}");
        let text = read(&w.root, &note_path);
        let target = tegg_format::standard::percent_decode(text.split("](../").nth(1).and_then(|r| r.split(')').next()).unwrap_or(""));
        assert_eq!(bytes_of(&w.root, &target), Some(media("plain.jpg")), "{step:?}: the note embeds the file written for it");
    }
}

#[test]
fn fr_cap_08_ac41_capture_is_in_the_inbox() {
    let w = world();
    put_case(&w.share, &eid(1), "text");
    // An older unreviewed note, so that "at the top" differs from "somewhere in the Inbox".
    let older = "Quick Notes/Starší zápis.md";
    write_raw(&w.root, older, "---\nid: 01JSHOLDER000000000000001\ntype: quick-note\ntitle: Starší zápis\nreview: unreviewed\ncreated: 2026-12-01T10:00:00+01:00\nmodified: 2026-12-01T10:00:00+01:00\n---\nStarší.\n".as_bytes());
    let core = w.open();
    let top = |core: &Core| core.inbox_list().first().map(|r| r.path.clone());
    assert_eq!(top(&core).as_deref(), Some(older), "setup: the older note is in the Inbox");
    let count = core.inbox_count();
    let store = w.store();
    let path = saved(save(&core, &store, &eid(1), "quick-note", "Koupit hlínu a květináč", &expected("text"), &[], &ok_hook()), "a review type");
    assert_eq!(core.inbox_count(), count + 1, "the count is raised by one");
    assert_eq!(top(&core).as_deref(), Some(path.as_str()), "at the top of the Inbox at once");
    let got = core.object(&path).map(|o| o.r#type);
    assert_eq!(got.as_deref(), Some("quick-note"), "indexed at once");
    let found = |core: &Core| match core.search(&SearchQuery::text("květináč", chrono_tz::Europe::Prague)) {
        Ok(p) => p.results.iter().any(|r| r.path == path),
        Err(e) => panic!("search: {e:?}"),
    };
    let listed = |core: &Core| core.list_type("quick-note").iter().any(|o| o.path == path);
    assert!(found(&core), "in search at once");
    assert!(listed(&core), "in its type's page at once");
    // The index deleted and rebuilt (AR-01).
    drop(core);
    let core = open_at(&w.root, &fresh_dirs(&w.sb, "znovu"));
    assert_eq!(top(&core).as_deref(), Some(path.as_str()), "the same after a rebuild");
    assert!(found(&core), "in search after a rebuild");
    assert!(listed(&core), "in its type's page after a rebuild");

    // A Page capture has no review key and is not in the Inbox.
    put_case(&w.share, &eid(2), "selection");
    let bytes = note("page", "Sázejte ji do květináče", "", false, "").replace(ID, ID2);
    let _ = store.set_draft(&eid(2), &draft("Sázejte ji do květináče", ID2));
    let count = core.inbox_count();
    let r = core.share_save(&store, &eid(2), ShareSave { type_key: "page", title: "Sázejte ji do květináče", bytes: bytes.as_bytes(), files: &[], now: at_now(), zone_date: DATE }, &ok_hook());
    let page = saved(r, "a Page capture");
    assert_eq!(read(&w.root, &page), bytes);
    assert_eq!(core.inbox_count(), count, "not in the Inbox");
}
