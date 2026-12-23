//! Slice SH (FR-CAP-08; docs/contracts/android-share.md §4, §7): the pending-share store and the save.
//!
//! The store is a folder in app-private storage, never in the vault (FR-STO-07). Android's `ShareIntake` writes an entry
//! (`share.json` and the copies `f<i>`) and publishes it by one rename; everything else here is written by the core:
//! `draft.json` (the sheet's values), `files.json` (what each copy is, from its bytes) and `journal.json` (what a save
//! planned and wrote, so a retry after a failure or a killed process makes no duplicate, D-3572). Its files are read and
//! written through tegg-vault's machine-local helpers, since only that crate touches files (AR-04 AC-1).
//!
//! Every vault write is create-only and atomic (`Vault::create_exact`, FR-SYN-02): no existing file is ever replaced.

use std::collections::{HashMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::SystemTime;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use tegg_format::{nfc, sanitize_file_stem, unique_file_name};
use tegg_vault::{local_file_len, list_local_dir, read_local_file, remove_local_path, write_local_file, FileVersion, VaultError};

use crate::media6a::{is_generic_name, media_info, media_names, media_object, split_ext, ulid, MediaObjectFields, NameRequest, MAX_MEDIA_BYTES};
use crate::{Core, CoreError, CoreEvent};

/// §4.2: why a shared file isn't taken.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Refusal {
    Unsupported,
    TooLarge,
    Unreadable,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingFile {
    pub index: usize,
    pub name: String,
    pub media_type: Option<String>,
    pub size: u64,
    pub pages: Option<u32>,
    pub error: Option<Refusal>,
}

/// §4.2: the sheet's values.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShareDraft {
    #[serde(rename = "type")]
    pub type_key: Option<String>,
    pub title: String,
    pub text: String,
    pub tags: Vec<String>,
    pub removed: Vec<usize>,
    pub note_id: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PendingShare {
    pub id: String,
    pub action: String,
    pub mime_type: Option<String>,
    pub text: Option<String>,
    pub subject: Option<String>,
    pub title: Option<String>,
    pub process_text: Option<String>,
    pub files: Vec<PendingFile>,
    pub draft: Option<ShareDraft>,
}

/// `share.json` as Kotlin writes it (§4.1).
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Meta {
    action: String,
    #[serde(default)]
    mime_type: Option<String>,
    #[serde(default)]
    text: Option<String>,
    #[serde(default)]
    subject: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    process_text: Option<String>,
    #[serde(default)]
    files: Vec<MetaFile>,
}

#[derive(Deserialize)]
struct MetaFile {
    #[serde(default)]
    name: Option<String>,
    #[serde(default)]
    size: Option<u64>,
    #[serde(default)]
    error: Option<String>,
}

/// One entry of `files.json`: what a copy is, decided by its content (R72).
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Class {
    error: Option<Refusal>,
    media_type: Option<String>,
    ext: Option<String>,
    pages: Option<u32>,
    size: u64,
    /// BLAKE3 of the bytes, hex.
    hash: Option<String>,
}

impl Class {
    fn refused(error: Refusal, size: u64) -> Class {
        Class { error: Some(error), media_type: None, ext: None, pages: None, size, hash: None }
    }
}

/// §7.3: what a save planned and wrote.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Journal {
    /// The vault's root (NFC).
    vault: String,
    note: JournalNote,
    pairs: Vec<Pair>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
struct JournalNote {
    path: String,
    id: String,
    done: bool,
}

/// One attachment and its Image or PDF object.
#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Pair {
    index: usize,
    file: String,
    /// BLAKE3 of the attachment, hex.
    hash: String,
    /// The note's title when the pair was planned (`''` = none).
    owner_title: String,
    /// Set when the object's title holds the date (`Capture <date> <n>`).
    date: Option<String>,
    title: String,
    object: String,
    object_id: String,
    /// The object's bytes as written, to write a missing half and to see whether it changed since.
    object_text: String,
    source: Option<String>,
    /// Set before the attachment is written and cleared once it is, or its write failed: left set only by a process
    /// that died during the write.
    file_writing: bool,
    /// This share wrote the attachment. A file found already there has neither mark.
    file_done: bool,
    object_done: bool,
}

/// §4.2: the pending shares under `<files_dir>/share`.
pub struct ShareStore {
    dir: PathBuf,
}

const META: &str = "share.json";
const FILES: &str = "files.json";
const DRAFT: &str = "draft.json";
const JOURNAL: &str = "journal.json";

/// One save or discard at a time: a second call for the same entry (a reloaded page) waits, then finds it gone.
static LOCK: Mutex<()> = Mutex::new(());

fn lock() -> MutexGuard<'static, ()> {
    LOCK.lock().unwrap_or_else(|p| p.into_inner())
}

fn not_found() -> std::io::Error {
    std::io::Error::new(std::io::ErrorKind::NotFound, "no such pending share")
}

/// Held while a file of an entry is written or an entry is removed: `write_local_file` uses one temporary name per file,
/// and would create a removed entry's folder again.
static WRITE: Mutex<()> = Mutex::new(());

fn write_lock() -> MutexGuard<'static, ()> {
    WRITE.lock().unwrap_or_else(|p| p.into_inner())
}

fn read_json<T: DeserializeOwned>(path: &Path) -> Option<T> {
    serde_json::from_slice(&read_local_file(path)?).ok()
}

/// Atomic (temp file, synced, then renamed), and only into an entry that is still published.
fn write_json<T: Serialize>(entry: &Path, name: &str, value: &T) -> std::io::Result<()> {
    let bytes = serde_json::to_vec(value).map_err(std::io::Error::other)?;
    let _guard = write_lock();
    if !entry.join(META).is_file() {
        return Err(not_found());
    }
    write_local_file(&entry.join(name), &bytes)
}

fn hex(hash: &[u8; 32]) -> String {
    hash.iter().map(|b| format!("{b:02x}")).collect()
}

fn hash_of(bytes: &[u8]) -> String {
    hex(&FileVersion::of(bytes).hash)
}

impl ShareStore {
    pub fn open(dir: &Path) -> ShareStore {
        ShareStore { dir: dir.to_path_buf() }
    }

    /// Published entries, ascending. An entry whose `share.json` doesn't parse is removed (§4.2).
    pub fn ids(&self) -> Vec<String> {
        let mut ids: Vec<String> = list_local_dir(&self.dir)
            .into_iter()
            .filter(|p| p.is_dir())
            .filter_map(|p| p.file_name()?.to_str().map(str::to_string))
            .filter(|n| is_id(n))
            .filter(|n| self.meta(n).is_some())
            .collect();
        ids.sort();
        ids
    }

    fn entry(&self, id: &str) -> Option<PathBuf> {
        is_id(id).then(|| self.dir.join(id))
    }

    /// The entry's `share.json`; a broken or half-removed entry goes.
    fn meta(&self, id: &str) -> Option<Meta> {
        let dir = self.entry(id)?;
        let Some(bytes) = read_local_file(&dir.join(META)) else {
            // Missing, not merely unreadable for now.
            if matches!(dir.join(META).try_exists(), Ok(false)) && dir.is_dir() {
                let _ = self.remove(id);
            }
            return None;
        };
        let meta = serde_json::from_slice(&bytes).ok();
        if meta.is_none() {
            let _ = self.remove(id);
        }
        meta
    }

    /// What each file is (§4.2). Decided once, from the bytes; a refused file's copy is deleted, the refusal stays.
    fn classes(&self, dir: &Path, meta: &Meta) -> Vec<Class> {
        let known: HashMap<usize, Class> = read_json(&dir.join(FILES)).unwrap_or_default();
        let mut keep = known.clone();
        let mut drop = Vec::new();
        let classes = meta
            .files
            .iter()
            .enumerate()
            .map(|(i, f)| {
                let size = f.size.unwrap_or(0);
                if let Some(e) = f.error.as_deref() {
                    let e = if e == "tooLarge" { Refusal::TooLarge } else { Refusal::Unreadable };
                    return Class::refused(e, size);
                }
                let copy = dir.join(format!("f{i}"));
                if let Some(c) = known.get(&i) {
                    if c.error.is_some() {
                        drop.push(copy);
                        return c.clone();
                    }
                    return if copy.is_file() { c.clone() } else { Class::refused(Refusal::Unreadable, size) };
                }
                let Some(len) = local_file_len(&copy) else { return Class::refused(Refusal::Unreadable, size) };
                let c = if len > MAX_MEDIA_BYTES as u64 {
                    Class::refused(Refusal::TooLarge, len)
                } else {
                    let Some(bytes) = read_local_file(&copy) else { return Class::refused(Refusal::Unreadable, size) };
                    match media_info(&bytes) {
                        None => Class::refused(Refusal::Unsupported, len),
                        Some(info) => Class {
                            error: None,
                            media_type: Some(info.media_type.to_string()),
                            ext: Some(info.ext.to_string()),
                            pages: info.pages,
                            size: len,
                            hash: Some(hash_of(&bytes)),
                        },
                    }
                };
                if c.error.is_some() {
                    drop.push(copy);
                }
                keep.insert(i, c.clone());
                c
            })
            .collect();
        // The refusal is kept before its copy goes.
        let kept = keep.len() == known.len() || write_json(dir, FILES, &keep).is_ok();
        if kept {
            for p in drop {
                let _ = remove_local_path(&p);
            }
        }
        classes
    }

    pub fn read(&self, id: &str) -> Option<PendingShare> {
        let meta = self.meta(id)?;
        let dir = self.entry(id)?;
        let files = self
            .classes(&dir, &meta)
            .into_iter()
            .enumerate()
            .map(|(index, c)| {
                let name = meta.files[index].name.as_deref().filter(|n| !n.trim().is_empty()).map(nfc).unwrap_or_else(|| match (&c.ext, c.media_type.as_deref()) {
                    (Some(ext), Some("application/pdf")) => format!("document.{ext}"),
                    (Some(ext), _) => format!("image.{ext}"),
                    _ => "file".to_string(),
                });
                PendingFile { index, name, media_type: c.media_type, size: c.size, pages: c.pages, error: c.error }
            })
            .collect();
        let draft = read_json(&dir.join(DRAFT));
        Some(PendingShare {
            id: id.to_string(),
            action: meta.action,
            mime_type: meta.mime_type,
            text: meta.text,
            subject: meta.subject,
            title: meta.title,
            process_text: meta.process_text,
            files,
            draft,
        })
    }

    /// Accepted files only.
    pub fn file(&self, id: &str, index: usize) -> Option<Vec<u8>> {
        let meta = self.meta(id)?;
        let dir = self.entry(id)?;
        let class = self.classes(&dir, &meta).into_iter().nth(index)?;
        if class.error.is_some() {
            return None;
        }
        read_local_file(&dir.join(format!("f{index}")))
    }

    /// Whether `id` is a published entry.
    pub fn contains(&self, id: &str) -> bool {
        self.meta(id).is_some()
    }

    pub fn set_draft(&self, id: &str, draft: &ShareDraft) -> std::io::Result<()> {
        if !self.contains(id) {
            return Err(not_found());
        }
        write_json(&self.entry(id).ok_or_else(not_found)?, DRAFT, draft)
    }

    /// The whole entry. `share.json` goes first, so a half-removed entry is never read again.
    pub fn remove(&self, id: &str) -> std::io::Result<()> {
        let dir = self.entry(id).ok_or_else(not_found)?;
        let _guard = write_lock();
        remove_local_path(&dir.join(META))?;
        remove_local_path(&dir)
    }

    fn journal(&self, id: &str) -> Option<Journal> {
        read_json(&self.entry(id)?.join(JOURNAL))
    }

    fn set_journal(&self, id: &str, journal: &Journal) -> Result<(), CoreError> {
        let dir = self.entry(id).ok_or_else(not_found).map_err(io)?;
        write_json(&dir, JOURNAL, journal).map_err(io)
    }
}

fn is_id(s: &str) -> bool {
    !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit())
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SaveStep {
    File(usize),
    Object(usize),
    Note,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Moment {
    Before,
    After,
}

pub struct ShareSave<'a> {
    pub type_key: &'a str,
    pub title: &'a str,
    pub bytes: &'a [u8],
    pub files: &'a [usize],
    pub now: SystemTime,
    /// `yyyy-MM-dd`.
    pub zone_date: &'a str,
}

fn io(e: std::io::Error) -> CoreError {
    CoreError::Vault(VaultError::Io(e))
}

fn fold(path: &str) -> String {
    nfc(path).to_lowercase()
}

fn file_name(path: &str) -> &str {
    path.rsplit('/').next().unwrap_or(path)
}

fn stem_of(path: &str) -> &str {
    let name = file_name(path);
    name.strip_suffix(".md").unwrap_or(name)
}

/// The `id` of a note's frontmatter.
fn id_of(bytes: &[u8]) -> Option<String> {
    match tegg_format::extract(bytes, "x").attributes {
        Some(Value::Object(m)) => m.get("id").and_then(Value::as_str).map(|s| nfc(s.trim())),
        _ => None,
    }
}

/// The note's link to itself as `source` writes it (D-184, as `media_add`). A title that can't stand inside the quoted
/// YAML string is left out: the link alone says which note it is.
fn source_link(stem: &str, title: &str) -> Option<String> {
    if title.is_empty() {
        return None;
    }
    if title == stem || title.contains(['"', '\\', '[', ']']) || title.chars().any(char::is_control) {
        Some(stem.to_string())
    } else {
        Some(format!("{stem}|{title}"))
    }
}

/// §7.5: whether the capture of `journal` is complete: its note is there, under any name.
fn note_written(journal: &Journal, core: Option<&Core>) -> bool {
    if journal.note.id.is_empty() {
        return false;
    }
    let at_path = match core {
        Some(c) if nfc(&c.vault().root().to_string_lossy()) == journal.vault => c.vault().read(&journal.note.path).ok().map(|(b, _)| b),
        _ => read_local_file(&Path::new(&journal.vault).join(&journal.note.path)),
    };
    at_path.and_then(|b| id_of(&b)).is_some_and(|id| id == journal.note.id) || core.and_then(|c| c.path_by_id(&journal.note.id)).is_some()
}

/// §7.5: the first entry after reconciling; `core` is None with no vault open. Never writes a vault file.
pub fn share_current(store: &ShareStore, core: Option<&Core>) -> Option<PendingShare> {
    let _guard = lock();
    for id in store.ids() {
        if store.journal(&id).is_some_and(|j| note_written(&j, core)) {
            let _ = store.remove(&id);
            continue;
        }
        if let Some(share) = store.read(&id) {
            return Some(share);
        }
    }
    None
}

impl Core {
    /// §7: the note's vault path (NFC). An `Err` from `hook` ends the call at that point as if the process had died.
    pub fn share_save(
        &self,
        store: &ShareStore,
        id: &str,
        req: ShareSave,
        hook: &dyn Fn(SaveStep, Moment) -> std::io::Result<()>,
    ) -> Result<String, CoreError> {
        let _guard = lock();
        let share = store.read(id).ok_or(CoreError::Vault(VaultError::NotFound))?;
        let (key, ty) = self.capture_check(req.type_key, req.bytes)?;
        let root = nfc(&self.vault().root().to_string_lossy());
        let journal = store.journal(id);
        if let Some(j) = journal.as_ref().filter(|j| note_written(j, Some(self))) {
            let _ = store.remove(id);
            return Ok(j.note.path.clone());
        }
        let title = nfc(req.title.trim());
        let note_id = id_of(req.bytes).or_else(|| share.draft.as_ref().map(|d| d.note_id.clone())).unwrap_or_default();
        // A journal of another vault is ignored: that vault is left as it is (D-3584).
        let mut j = journal.filter(|j| j.vault == root).unwrap_or(Journal { vault: root, note: JournalNote::default(), pairs: Vec::new() });
        for p in j.pairs.iter().flat_map(|p| [&p.file, &p.object]).chain([&j.note.path]).filter(|p| !p.is_empty()) {
            let _ = self.vault().remove_temp(p, None);
        }

        let mut files: Vec<usize> = Vec::new();
        for &i in req.files {
            if share.files.get(i).is_none_or(|f| f.error.is_some()) {
                return Err(CoreError::Refused);
            }
            if !files.contains(&i) {
                files.push(i);
            }
        }
        let entry = store.entry(id).ok_or(CoreError::Vault(VaultError::NotFound))?;
        let copy = |i: usize| read_local_file(&entry.join(format!("f{i}"))).ok_or_else(|| io(std::io::Error::other("a shared file's copy can't be read")));
        let hashes: HashMap<usize, String> = read_json::<HashMap<usize, Class>>(&entry.join(FILES))
            .unwrap_or_default()
            .into_iter()
            .filter_map(|(i, c)| c.hash.map(|h| (i, h)))
            .collect();

        let folder = if ty.invalid { key.clone() } else { ty.folder.trim_end_matches('/').to_string() };
        let folder = nfc(folder.trim_matches('/'));
        let in_folder = |name: &str| if folder.is_empty() { name.to_string() } else { format!("{folder}/{name}") };
        let attachments = self.vault_settings().attachments;
        let types = self.types();
        let media_folder = |k: &str, fallback: &str| types.iter().find(|t| t.key == k).map(|t| t.folder.clone()).unwrap_or_else(|| fallback.to_string());
        let (image_folder, pdf_folder) = (media_folder("image", "Images"), media_folder("pdf", "PDFs"));
        let now = chrono::DateTime::<chrono::Local>::from(req.now).format("%Y-%m-%dT%H:%M:%S%:z").to_string();

        // Names that answered `NameTaken` although the listing didn't show them.
        let mut taken: HashSet<String> = HashSet::new();
        // Each round writes under names free when it starts; a name taken meanwhile starts the next round.
        'plan: for _ in 0..1000 {
            // Pairs of a removed file or another title go first, so their names are free again.
            let mut kept = Vec::new();
            for pair in j.pairs.clone() {
                let same = files.contains(&pair.index)
                    && pair.owner_title == title
                    && pair.date.as_deref().is_none_or(|d| d == req.zone_date)
                    && hashes.get(&pair.index) == Some(&pair.hash)
                    && self.is_ours(&pair)?;
                if same {
                    kept.push(pair);
                } else {
                    self.remove_pair(&pair)?;
                    j.pairs.retain(|p| p.index != pair.index);
                    store.set_journal(id, &j)?;
                }
            }

            let listed = self.vault().list_files()?;
            let mut used: HashSet<String> = listed.iter().map(|p| fold(p)).chain(taken.iter().cloned()).collect();
            used.extend(kept.iter().flat_map(|p| [fold(&p.file), fold(&p.object)]));
            let mut named = Vec::new();
            for &i in &files {
                if kept.iter().any(|p| p.index == i) {
                    continue;
                }
                let bytes = copy(i)?;
                let info = media_info(&bytes).ok_or(CoreError::Refused)?;
                let mut name = share.files[i].name.clone();
                // A file named like a note would be read as one. Judged without the end the name cleaning trims off.
                let bare = name.trim_end_matches(|c: char| c.is_whitespace() || c.is_control() || r#"./:\*?"<>|#^[]"#.contains(c));
                if bare.to_lowercase().ends_with(".md") {
                    name = format!("{bare}.{}", info.ext);
                }
                let exists = |p: &str| used.contains(&fold(p));
                let names = media_names(&exists, &NameRequest {
                    name: name.clone(),
                    info: info.clone(),
                    owner_title: (!title.is_empty()).then(|| title.clone()),
                    date: req.zone_date.to_string(),
                    attachments: attachments.clone(),
                    folder: if info.media_type == "application/pdf" { pdf_folder.clone() } else { image_folder.clone() },
                });
                used.extend([fold(&names.file), fold(&names.object)]);
                let dated = title.is_empty() && is_generic_name(split_ext(name.trim()).0.trim());
                named.push((i, names, info, bytes.len() as u64, hash_of(&bytes), dated));
            }

            // The note's name: free anywhere in the vault (D-291), and not an object's of this capture.
            let mut reserved: HashSet<String> = kept.iter().map(|p| fold(stem_of(&p.object))).chain(named.iter().map(|n| fold(stem_of(&n.1.object)))).collect();
            reserved.extend(taken.iter().filter(|p| p.rsplit_once('/').map_or("", |(d, _)| d) == fold(&folder)).map(|p| stem_of(p).to_string()));
            let indexed = self.index().stem_keys();
            let here: HashSet<String> = listed
                .iter()
                .filter(|p| nfc(p.rsplit_once('/').map_or("", |(d, _)| d)) == folder)
                .filter_map(|p| file_name(p).strip_suffix(".md").map(fold))
                .collect();
            let stem = unique_file_name(&sanitize_file_stem(if title.is_empty() { "Untitled" } else { &title }), "", &|n: &str| {
                let k = fold(n);
                indexed.contains(&k) || here.contains(&k) || reserved.contains(&k)
            });
            let note_path = nfc(&in_folder(&format!("{stem}.md")));
            let source = source_link(&stem, &title);

            // A written pair whose `source` names another note is written again.
            if let Some(stale) = kept.iter().find(|p| p.source != source).cloned() {
                self.remove_pair(&stale)?;
                j.pairs.retain(|p| p.index != stale.index);
                store.set_journal(id, &j)?;
                continue 'plan;
            }

            let mut pairs = kept;
            for (index, names, info, size, hash, dated) in named {
                let name = file_name(&names.file).to_string();
                let embed = if self.file_cache().live.paths.iter().any(|p| fold(file_name(p)) == fold(&name)) { names.file.clone() } else { name };
                let object_id = ulid(req.now);
                let object_text = media_object(&MediaObjectFields {
                    id: object_id.clone(),
                    title: names.title.clone(),
                    now: now.clone(),
                    embed,
                    info,
                    size,
                    source: source.clone(),
                });
                pairs.push(Pair {
                    index,
                    file: names.file,
                    hash,
                    owner_title: title.clone(),
                    date: dated.then(|| req.zone_date.to_string()),
                    title: names.title,
                    object: names.object,
                    object_id,
                    object_text,
                    source: source.clone(),
                    file_writing: false,
                    file_done: false,
                    object_done: false,
                });
            }
            pairs.sort_by_key(|p| files.iter().position(|i| *i == p.index));

            // The note's bytes as `capture_create` composes them with staged media.
            let mut note = req.bytes.to_vec();
            if !pairs.is_empty() {
                let embeds: Vec<String> = pairs.iter().map(|p| format!("{}\n", tegg_format::standard::media_link(&note_path, &p.file, &p.title))).collect();
                if !note.ends_with(b"\n") {
                    note.push(b'\n');
                }
                note.push(b'\n');
                note.extend_from_slice(embeds.join("\n").as_bytes());
            }

            j.note = JournalNote { path: note_path.clone(), id: note_id.clone(), done: false };
            j.pairs = pairs;
            store.set_journal(id, &j)?;

            for n in 0..j.pairs.len() {
                let mut pair = j.pairs[n].clone();
                // A file that appeared under a planned name since the listing is someone else's (NFR-REL-02).
                if self.vault().version(&pair.file)?.is_some_and(|v| hex(&v.hash) != pair.hash) {
                    taken.insert(fold(&pair.file));
                    j.pairs.remove(n);
                    store.set_journal(id, &j)?;
                    continue 'plan;
                }
                if !self.is_ours(&pair)? {
                    taken.insert(fold(&pair.object));
                    self.remove_pair(&pair)?;
                    j.pairs.remove(n);
                    store.set_journal(id, &j)?;
                    continue 'plan;
                }
                let step = SaveStep::File(pair.index);
                if self.vault().version(&pair.file)?.is_none() {
                    hook(step, Moment::Before).map_err(io)?;
                    let bytes = copy(pair.index)?;
                    // Marked first (§7.4): a removal takes only an attachment this share wrote.
                    j.pairs[n].file_writing = true;
                    j.pairs[n].file_done = false;
                    store.set_journal(id, &j)?;
                    match self.vault().create_exact(&pair.file, &bytes) {
                        Ok(_) => {}
                        Err(VaultError::NameTaken) => {
                            // Not this capture's file: forgotten, never removed.
                            taken.insert(fold(&pair.file));
                            j.pairs.remove(n);
                            store.set_journal(id, &j)?;
                            continue 'plan;
                        }
                        Err(e) => {
                            j.pairs[n].file_writing = false;
                            let _ = store.set_journal(id, &j);
                            return Err(e.into());
                        }
                    }
                    self.share_wrote(&pair.file, None);
                    j.pairs[n].file_writing = false;
                    j.pairs[n].file_done = true;
                    // The object's failures below remove the pair as it is now.
                    pair = j.pairs[n].clone();
                    store.set_journal(id, &j)?;
                    hook(step, Moment::After).map_err(io)?;
                }
                let step = SaveStep::Object(pair.index);
                if self.vault().version(&pair.object)?.is_none() {
                    hook(step, Moment::Before).map_err(io)?;
                    let text = pair.object_text.as_bytes();
                    match self.vault().create_exact(&pair.object, text) {
                        Ok(v) => self.share_wrote(&pair.object, Some((text, &v))),
                        Err(VaultError::NameTaken) => {
                            taken.insert(fold(&pair.object));
                            self.remove_pair(&pair)?;
                            j.pairs.remove(n);
                            store.set_journal(id, &j)?;
                            continue 'plan;
                        }
                        Err(e) => {
                            // An attachment whose object couldn't be written goes (trash-media AC-7).
                            if self.remove_pair(&pair).is_ok() {
                                j.pairs.remove(n);
                                let _ = store.set_journal(id, &j);
                            }
                            return Err(e.into());
                        }
                    }
                    j.pairs[n].object_done = true;
                    store.set_journal(id, &j)?;
                    hook(step, Moment::After).map_err(io)?;
                }
            }

            hook(SaveStep::Note, Moment::Before).map_err(io)?;
            match self.vault().create_exact(&note_path, &note) {
                Ok(v) => self.share_wrote(&note_path, Some((&note, &v))),
                Err(VaultError::NameTaken) => {
                    taken.insert(fold(&note_path));
                    for pair in j.pairs.clone() {
                        self.remove_pair(&pair)?;
                        j.pairs.retain(|p| p.index != pair.index);
                        store.set_journal(id, &j)?;
                    }
                    continue 'plan;
                }
                Err(e) => return Err(e.into()),
            }
            // The note is written: from here nothing fails the save.
            j.note.done = true;
            let _ = store.set_journal(id, &j);
            hook(SaveStep::Note, Moment::After).map_err(io)?;
            let _ = store.remove(id);
            return Ok(note_path);
        }
        Err(CoreError::Vault(VaultError::NameTaken))
    }

    /// §7.4: removes what this share wrote into the open vault, then the entry.
    pub fn share_discard(&self, store: &ShareStore, id: &str) -> Result<(), CoreError> {
        let _guard = lock();
        if !store.contains(id) {
            return Err(CoreError::Vault(VaultError::NotFound));
        }
        let root = nfc(&self.vault().root().to_string_lossy());
        if let Some(j) = store.journal(id).filter(|j| j.vault == root && !note_written(j, Some(self))) {
            for pair in &j.pairs {
                self.remove_pair(pair)?;
            }
            if !j.note.path.is_empty() {
                let _ = self.vault().remove_temp(&j.note.path, None);
            }
        }
        store.remove(id).map_err(io)
    }

    /// Whether neither path of `pair` holds someone else's file.
    fn is_ours(&self, pair: &Pair) -> Result<bool, CoreError> {
        if self.vault().version(&pair.file)?.is_some_and(|v| hex(&v.hash) != pair.hash) {
            return Ok(false);
        }
        if self.vault().version(&pair.object)?.is_none() {
            return Ok(true);
        }
        Ok(id_of(&self.vault().read(&pair.object)?.0).is_some_and(|i| i == pair.object_id))
    }

    /// §7.4: the object while it is unchanged since written, the attachment while this share wrote it and it has the
    /// recorded hash. Removed for good (`discard_checked`): they are copies this share made.
    fn remove_pair(&self, pair: &Pair) -> Result<(), CoreError> {
        let wrote_file = pair.file_writing || pair.file_done;
        for (path, hash, ours) in [(&pair.object, hash_of(pair.object_text.as_bytes()), true), (&pair.file, pair.hash.clone(), wrote_file)] {
            let _ = self.vault().remove_temp(path, None);
            if !ours {
                continue;
            }
            let Some(v) = self.vault().version(path)?.filter(|v| hex(&v.hash) == hash) else { continue };
            match self.vault().discard_checked(path, &v) {
                Ok(()) => {}
                // Changed or removed meanwhile: left as it is.
                Err(VaultError::NotFound | VaultError::Conflict { .. }) => continue,
                Err(e) => return Err(e.into()),
            }
            if path.ends_with(".md") {
                let _ = self.index().remove(path);
            }
            *crate::lock(&self.shared.files) = None;
            self.shared.emit(CoreEvent::VaultChanged { paths: vec![path.clone()] });
        }
        Ok(())
    }

    /// Indexes a written note or object and reports the write, as the other creation paths do.
    fn share_wrote(&self, path: &str, note: Option<(&[u8], &FileVersion)>) {
        if let Some((bytes, v)) = note {
            let _ = self.index().upsert(path, bytes, v);
        }
        *crate::lock(&self.shared.files) = None;
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path.to_string()] });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{Core, CoreOptions};
    use std::time::Duration;
    use tegg_vault::{write_local_file, AppDirs};

    /// §7.4: a process killed between the attachment's write and its "written" mark leaves it "being written"; `Cancel`
    /// removes it (D-3581).
    #[test]
    fn cancel_removes_an_attachment_written_by_a_save_killed_before_marking_it() {
        let tmp = tempfile::tempdir().expect("tempdir");
        let (root, entry) = (tmp.path().join("vault"), tmp.path().join("share").join("0000000001"));
        write_local_file(&root.join(".tegg/vault.yml"), include_bytes!("../../../tests/fixtures/vaults/new-empty/.tegg/vault.yml")).expect("vault");
        let jpg = include_bytes!("../../../tests/fixtures/media/plain.jpg");
        write_local_file(&entry.join("f0"), jpg).expect("copy");
        let meta = format!(r#"{{"v":1,"action":"android.intent.action.SEND","mimeType":"image/*","text":null,"subject":null,"title":null,"processText":null,"files":[{{"name":"a.jpg","size":{},"error":null}}]}}"#, jpg.len());
        write_local_file(&entry.join(META), meta.as_bytes()).expect("share.json");
        let core = Core::open(&root, &AppDirs { root: tmp.path().join("app") }, CoreOptions { watch: false, sync: None }).expect("open");
        assert!(core.wait_idle(Duration::from_secs(60)));
        let store = ShareStore::open(&tmp.path().join("share"));

        let req = ShareSave {
            type_key: "quick-note",
            title: "",
            bytes: b"---\nid: 01JSH000000000000000000001\ntype: quick-note\nreview: unreviewed\ncreated: 2026-12-23T10:15:00+01:00\n---\n",
            files: &[0],
            now: SystemTime::now(),
            zone_date: "2026-12-23",
        };
        let stop_after_the_file = |step, moment| match (step, moment) {
            (SaveStep::File(0), Moment::After) => Err(std::io::Error::other("stop")),
            _ => Ok(()),
        };
        core.share_save(&store, "0000000001", req, &stop_after_the_file).expect_err("stopped");
        let mut journal = store.journal("0000000001").expect("journal");
        let file = journal.pairs[0].file.clone();
        assert!(core.vault().version(&file).expect("stat").is_some());
        journal.pairs[0].file_writing = true;
        journal.pairs[0].file_done = false;
        store.set_journal("0000000001", &journal).expect("journal");

        core.share_discard(&store, "0000000001").expect("discard");
        assert!(core.vault().version(&file).expect("stat").is_none());
    }
}
