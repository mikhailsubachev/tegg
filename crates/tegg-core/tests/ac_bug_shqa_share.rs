//! Slice SH, the QA review's bugs, L4 (the file starts with `ac_` so that the push gate's `core-rust-test` step runs it):
//! docs/acceptance/android-share.md (FR-CAP-08), docs/contracts/android-share.md §4, §7; FR-ATT-08; D-3581.
//!
//! 1. `Cancel` removes only what this share wrote (contract §7.4; D-3581): a file of the same bytes that came from
//!    outside (sync, the Mac) is kept.
//! 2. A long shared title with generic-named pictures saves with distinct names and doesn't loop (FR-ATT-08).
//! 3. A shared file called `x.md` with trailing characters that the name cleaning trims gets its real extension.
//!
//! Temporary directories only; written from the ACs and the contract (D-61).

mod common;

use std::collections::BTreeMap;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, SystemTime};

use common::*;
use serde_json::json;
use tegg_core::share::{share_current, Moment, SaveStep, ShareDraft, ShareSave, ShareStore};
use tegg_core::{Core, CoreOptions};
use tegg_format::nfc;
use tegg_vault::AppDirs;

const NOW: &str = "2026-12-23T10:15:00+01:00";
const DATE: &str = "2026-12-23";
const ID: &str = "01JSH000000000000000000001";
const ENTRY: &str = "0000000001";
/// Far more than a save in a vault this small takes; a save that hasn't returned by then never does.
const LIMIT: Duration = Duration::from_secs(20);

// ------------------------------------------------------------------------------------------------ setup (no assertions)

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

/// `new-empty` + `share/vault` as `Zahrada`, and one published share of `files` (name, bytes), as Kotlin writes it (§4.1).
fn world(files: &[(&str, &[u8])]) -> World {
    let sb = sandbox();
    let root = sb.base.join("Zahrada");
    let fx = repo_root().join("tests/fixtures");
    copy_dir(&fx.join("vaults/new-empty"), &root);
    copy_dir(&fx.join("share/vault"), &root);
    for d in ["Quick Notes", "Images", "PDFs", "_attachments"] {
        std::fs::create_dir_all(root.join(d)).expect("setup: folder");
    }
    let share = sb.base.join("files").join("share");
    let entry = share.join(ENTRY);
    std::fs::create_dir_all(&entry).expect("setup: entry");
    let mut meta = Vec::new();
    for (i, (name, bytes)) in files.iter().enumerate() {
        std::fs::write(entry.join(format!("f{i}")), bytes).expect("setup: copy");
        meta.push(json!({ "name": name, "size": bytes.len(), "error": null }));
    }
    let action = if files.len() == 1 { "android.intent.action.SEND" } else { "android.intent.action.SEND_MULTIPLE" };
    let j = json!({ "v": 1, "action": action, "mimeType": "image/*", "text": null, "subject": null, "title": null, "processText": null, "files": meta });
    std::fs::write(entry.join("share.json"), serde_json::to_vec(&j).expect("json")).expect("setup: share.json");
    World { sb, root, share }
}

fn open(root: &Path, dirs: &AppDirs) -> Core {
    let core = match Core::open(root, dirs, CoreOptions { watch: false, sync: None }) {
        Ok(c) => c,
        Err(e) => panic!("setup: Core::open: {e:?}"),
    };
    assert!(core.wait_idle(Duration::from_secs(60)), "setup: indexing idle");
    core
}

fn media(name: &str) -> Vec<u8> {
    std::fs::read(repo_root().join("tests/fixtures/media").join(name)).expect("setup: media fixture")
}

/// The vault's files, NFC path → entry.
fn files_of(root: &Path) -> BTreeMap<String, Entry> {
    snapshot(root).into_iter().filter(|(k, _)| !k.ends_with('/')).map(|(k, v)| (nfc(&k), v)).collect()
}

/// Paths added, removed or changed between two snapshots.
fn changed(a: &BTreeMap<String, Entry>, b: &BTreeMap<String, Entry>) -> Vec<String> {
    let keys: std::collections::BTreeSet<&String> = a.keys().chain(b.keys()).collect();
    keys.into_iter().filter(|k| a.get(*k) != b.get(*k)).cloned().collect()
}

/// Sets the draft and saves all of the entry's `count` files into a Quick Note titled `title`.
fn save(core: &Core, store: &ShareStore, title: &str, count: usize, hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>) -> Result<String, String> {
    let draft = ShareDraft { type_key: None, title: title.to_string(), text: String::new(), tags: vec![], removed: vec![], note_id: ID.to_string() };
    let _ = store.set_draft(ENTRY, &draft);
    let bytes = format!("---\nid: {ID}  \ntype: quick-note  \ntitle: {title}  \nreview: unreviewed  \ncreated: {NOW}  \nmodified: {NOW}  \n\n---\n");
    let files: Vec<usize> = (0..count).collect();
    let now: SystemTime = chrono::DateTime::parse_from_rfc3339(NOW).expect("setup: now").into();
    let req = ShareSave { type_key: "quick-note", title, bytes: bytes.as_bytes(), files: &files, now, zone_date: DATE };
    core.share_save(store, ENTRY, req, hook).map(|p| nfc(&p)).map_err(|e| format!("{e:?}"))
}

/// `save` in a child process (this test binary, running only `test`), killed after `LIMIT`: a save that loops for ever
/// is then a failed assertion, not a hung test run, and it can't hold the core's share lock against the other tests.
/// `None` = it didn't return in time; `Some(Err)` = it failed or panicked.
fn save_within(w: &World, test: &str, title: &str, count: usize) -> Option<Result<String, String>> {
    let out = w.sb.base.join("save-result");
    let _ = std::fs::remove_file(&out);
    let mut child = Command::new(std::env::current_exe().expect("setup: test binary"))
        .args([test, "--exact", "--test-threads=1"])
        .env("SHQA_ROOT", &w.root)
        .env("SHQA_SHARE", &w.share)
        .env("SHQA_DIRS", &w.sb.dirs.root)
        .env("SHQA_TITLE", title)
        .env("SHQA_COUNT", count.to_string())
        .env("SHQA_OUT", &out)
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .expect("setup: child process");
    let ended = wait_until(LIMIT, || matches!(child.try_wait(), Ok(Some(_)))).is_some();
    if !ended {
        let _ = child.kill();
        let _ = child.wait();
        return None;
    }
    let text = std::fs::read_to_string(&out).unwrap_or_else(|_| "err:the save panicked".to_string());
    Some(match text.strip_prefix("ok:") {
        Some(path) => Ok(path.to_string()),
        None => Err(text),
    })
}

/// In the child process of `save_within`: saves, writes the result, and returns `true` (the test then ends).
fn is_child() -> bool {
    let Some(out) = std::env::var_os("SHQA_OUT") else { return false };
    let var = |name: &str| std::env::var(name).expect("setup: child environment");
    let core = open(Path::new(&var("SHQA_ROOT")), &AppDirs { root: PathBuf::from(var("SHQA_DIRS")) });
    let store = ShareStore::open(Path::new(&var("SHQA_SHARE")));
    let count = var("SHQA_COUNT").parse().expect("setup: count");
    let text = match save(&core, &store, &var("SHQA_TITLE"), count, &|_, _| Ok(())) {
        Ok(path) => format!("ok:{path}"),
        Err(e) => format!("err:{e}"),
    };
    std::fs::write(out, text).expect("setup: result file");
    true
}

/// A folder made read-only until dropped: every write into it really fails.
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

/// A title of exactly `bytes` UTF-8 bytes, Czech words, no space at the end.
fn title_of(bytes: usize) -> String {
    let mut t = String::new();
    for c in "Záhon u nádraží ".chars().cycle() {
        if t.len() + c.len_utf8() > bytes {
            break;
        }
        t.push(c);
    }
    while t.len() < bytes {
        t.push('a');
    }
    if t.ends_with(' ') {
        t.pop();
        t.push('a');
    }
    t
}

fn in_folder<'a>(paths: &'a [String], folder: &str) -> Vec<&'a String> {
    paths.iter().filter(|p| p.starts_with(folder)).collect()
}

fn stem(path: &str) -> String {
    Path::new(path).file_stem().map(|s| s.to_string_lossy().to_lowercase()).unwrap_or_default()
}

// ------------------------------------------------------------------------------------------------ 1. Cancel (D-3581, §7.4)

#[test]
fn bug_shqa_fr_cap_08_cancel_keeps_a_file_that_appeared_after_a_failed_write() {
    let (first, second) = (media("plain.jpg"), media("exif6.jpg"));
    let w = world(&[("Záhon 1.jpg", &first), ("Záhon 2.jpg", &second)]);
    let core = open(&w.root, &w.sb.dirs);
    let store = ShareStore::open(&w.share);
    let before = files_of(&w.root);

    // The first picture and its object are written; writing the second picture fails.
    let lock = std::cell::RefCell::new(None);
    let attachments = w.root.join("_attachments");
    let result = save(&core, &store, "Záhony", 2, &|step, moment| {
        if step == SaveStep::File(1) && moment == Moment::Before {
            *lock.borrow_mut() = Some(ReadOnly::new(attachments.clone()));
        }
        Ok(())
    });
    drop(lock.borrow_mut().take());
    assert!(result.is_err(), "the write of the second picture failed: {result:?}");

    // A file with the same bytes then arrives at that path from outside (sync, the Mac).
    let outside = "_attachments/Záhon 2.jpg";
    assert!(!w.root.join(outside).exists(), "the share did not write it");
    write_raw(&w.root, outside, &second);

    let discarded = core.share_discard(&store, ENTRY);
    assert!(discarded.is_ok(), "Cancel: {discarded:?}");
    assert_eq!(std::fs::read(w.root.join(outside)).ok(), Some(second), "Cancel keeps a file the share never wrote, even with the same bytes (D-3581)");
    assert_eq!(changed(&before, &files_of(&w.root)), vec![nfc(outside)], "what the share did write is removed; only the outside file is left");
    assert!(share_current(&store, Some(&core)).is_none(), "the share is discarded");
}

#[test]
fn bug_shqa_fr_cap_08_cancel_keeps_a_file_taken_over_on_try_again() {
    let picture = media("plain.jpg");
    let w = world(&[("Záhon 1.jpg", &picture)]);
    let core = open(&w.root, &w.sb.dirs);
    let store = ShareStore::open(&w.share);
    let before = files_of(&w.root);
    let outside = "_attachments/Záhon 1.jpg";

    // The first Save fails at the attachment, so the share has planned that path and written nothing there.
    let result = {
        let _attachments = ReadOnly::new(w.root.join("_attachments"));
        save(&core, &store, "Záhony", 1, &|_, _| Ok(()))
    };
    assert!(result.is_err(), "the write of the picture failed: {result:?}");
    assert!(!w.root.join(outside).exists(), "the share did not write it");

    // The same bytes arrive at that path from outside. Try again finds them there and takes them as the attachment
    // (§7.3); its write of the note fails.
    write_raw(&w.root, outside, &picture);
    let result = {
        let _notes = ReadOnly::new(w.root.join("Quick Notes"));
        save(&core, &store, "Záhony", 1, &|_, _| Ok(()))
    };
    assert!(result.is_err(), "the write of the note failed: {result:?}");

    let discarded = core.share_discard(&store, ENTRY);
    assert!(discarded.is_ok(), "Cancel: {discarded:?}");
    assert_eq!(std::fs::read(w.root.join(outside)).ok(), Some(picture), "Cancel keeps a file that was there before the share came to write it (D-3581)");
    assert_eq!(changed(&before, &files_of(&w.root)), vec![nfc(outside)], "everything the share wrote is removed");
}

// ------------------------------------------------------------------------------------------------ 2. long titles (FR-ATT-08)

#[test]
fn bug_shqa_fr_cap_08_long_title_with_two_generic_pictures_saves_with_distinct_names() {
    if is_child() {
        return;
    }
    let (first, second) = (media("plain.jpg"), media("exif6.jpg"));
    let w = world(&[("IMG_20261223_101500.jpg", &first), ("PXL_20261223_101501.jpg", &second)]);
    let title = title_of(199);
    let before = files_of(&w.root);

    let got = save_within(&w, "bug_shqa_fr_cap_08_long_title_with_two_generic_pictures_saves_with_distinct_names", &title, 2);
    assert!(matches!(got, Some(Ok(_))), "Save with a title of 199 bytes and two generic pictures returns (within {LIMIT:?}) and succeeds: {got:?}");

    let new = changed(&before, &files_of(&w.root));
    let (notes, objects, attachments) = (in_folder(&new, "Quick Notes/"), in_folder(&new, "Images/"), in_folder(&new, "_attachments/"));
    assert_eq!((notes.len(), objects.len(), attachments.len(), new.len()), (1, 2, 2, 5), "one note, two objects, two attachments: {new:?}");
    let stems: std::collections::BTreeSet<String> = notes.iter().chain(&objects).map(|p| stem(p)).collect();
    assert_eq!(stems.len(), 3, "the note and the objects have distinct names: {new:?}");
    assert!(new.iter().all(|p| stem(p).len() <= 200), "every name is at most 200 bytes: {new:?}");
    let mut bytes: Vec<Vec<u8>> = attachments.iter().filter_map(|p| std::fs::read(w.root.join(p.as_str())).ok()).collect();
    let mut want = vec![first, second];
    bytes.sort();
    want.sort();
    assert!(bytes == want, "both pictures are written byte for byte: {new:?}");
}

#[test]
fn bug_shqa_fr_cap_08_long_title_with_the_numbered_object_name_taken_saves_under_another() {
    if is_child() {
        return;
    }
    let test = "bug_shqa_fr_cap_08_long_title_with_the_numbered_object_name_taken_saves_under_another";
    let picture = media("plain.jpg");
    let title = title_of(199);

    // The object name a save gives this share in an untouched vault.
    let dry = world(&[("image.jpg", &picture)]);
    let before = files_of(&dry.root);
    let got = save_within(&dry, test, &title, 1);
    assert!(matches!(got, Some(Ok(_))), "Save with a title of 199 bytes and one generic picture returns and succeeds: {got:?}");
    let first = changed(&before, &files_of(&dry.root));
    let objects = in_folder(&first, "Images/");
    assert_eq!(objects.len(), 1, "one object: {first:?}");
    let taken = objects[0].clone();

    // The same share where an object of that name already exists.
    let w = world(&[("image.jpg", &picture)]);
    let other = "---\nid: 01JSHOTHER0000000000000001\ntype: image\ntitle: Jiný obrázek\n---\n";
    write_raw(&w.root, &taken, other.as_bytes());
    let before = files_of(&w.root);
    let got = save_within(&w, test, &title, 1);
    assert!(matches!(got, Some(Ok(_))), "Save with the numbered object name taken returns (within {LIMIT:?}) and succeeds: {got:?}");

    let new = changed(&before, &files_of(&w.root));
    assert_eq!(std::fs::read_to_string(w.root.join(&taken)).ok().as_deref(), Some(other), "the existing object is unchanged");
    assert_eq!((in_folder(&new, "Images/").len(), new.len()), (1, 3), "one note, one attachment and one object under another name: {new:?}");
    assert!(new.iter().all(|p| stem(p).len() <= 200), "every name is at most 200 bytes: {new:?}");
}

// ------------------------------------------------------------------------------------------------ 3. trailing characters

/// The attachment paths a save writes for a JPEG shared under `name`.
fn attachments_for(name: &str) -> Vec<String> {
    let w = world(&[(name, &media("plain.jpg"))]);
    let core = open(&w.root, &w.sb.dirs);
    let before = files_of(&w.root);
    let result = save(&core, &ShareStore::open(&w.share), "Zápis ze zahrady", 1, &|_, _| Ok(()));
    assert!(result.is_ok(), "Save of {name:?}: {result:?}");
    in_folder(&changed(&before, &files_of(&w.root)), "_attachments/").into_iter().cloned().collect()
}

#[test]
fn bug_shqa_fr_cap_08_md_name_with_trailing_characters_gets_the_real_extension() {
    let plain = attachments_for("Záhon.md");
    assert!(plain.len() == 1 && plain[0].ends_with(".jpg"), "a JPEG called Záhon.md gets its real extension: {plain:?}");
    let names = ["Záhon.md ", "Záhon.md.", "Záhon.md . ", "Záhon.md?"];
    let got: Vec<(&str, Vec<String>)> = names.iter().map(|n| (*n, attachments_for(n))).collect();
    let want: Vec<(&str, Vec<String>)> = names.iter().map(|n| (*n, plain.clone())).collect();
    assert_eq!(got, want, "trailing characters that name cleaning trims don't keep `.md`: the attachment is the same as for Záhon.md");
}
