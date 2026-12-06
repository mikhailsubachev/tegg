//! §6: the sync state under `files/sync/<vault key>/` (FR-STO-07 AC-18), written only with the machine-local store's
//! atomic `write_local_file` and synced `append_local_file`. Nothing of it is in the vault or on Drive.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tegg_vault::{append_local_file, read_local_file, remove_local_path, write_local_file};

use crate::remote::RemoteId;

pub const STATE_SCHEMA: u32 = 1;

/// `pairing.json` (§6.1).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Pairing {
    pub root: PathBuf,
    pub name: String,
    pub account_id: String,
    pub email: String,
    pub folder_id: RemoteId,
    /// `My Drive/…`.
    pub folder_path: String,
    pub ancestors: Vec<RemoteId>,
    pub paired_at: String,
    pub first_run_done: bool,
}

/// `settings.json`: RA23's switches.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SyncSettings {
    pub auto: bool,
    pub all_attachments: bool,
}

impl Default for SyncSettings {
    fn default() -> Self {
        SyncSettings { auto: true, all_attachments: false }
    }
}

/// RA20's class of a recorded file.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) enum Class {
    Full,
    OnDemand,
    Never,
}

/// One synced file (§6.1). `hash`/`mtime` are `None` while the file isn't on the phone.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Record {
    pub id: RemoteId,
    pub parent: Option<RemoteId>,
    pub remote_name: String,
    pub checksum: Option<String>,
    pub size: u64,
    pub remote_modified: String,
    pub created: String,
    /// BLAKE3 hex of the bytes on the phone.
    pub hash: Option<String>,
    /// The phone file's mtime (ns).
    pub mtime: Option<i64>,
    pub class: Class,
}

/// A folder of the Drive view (§5.3).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub(crate) struct Folder {
    pub parent: Option<RemoteId>,
    pub name: String,
    /// Drive's `createdTime`: of two folders with one key, the older holds new files (D-2718).
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub created: String,
}

/// `state.json`'s snapshot.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Snapshot {
    pub schema: u32,
    pub cursor: Option<String>,
    pub folders: BTreeMap<RemoteId, Folder>,
    pub records: BTreeMap<String, Record>,
    pub last_synced: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
struct JournalLine {
    op: String,
    path: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    record: Option<Record>,
}

/// The files of §6.1.
pub struct StateStore {
    dir: PathBuf,
}

impl StateStore {
    pub fn new(dir: &Path) -> StateStore {
        StateStore { dir: dir.to_path_buf() }
    }
    pub fn dir(&self) -> &Path {
        &self.dir
    }

    fn file(&self, name: &str) -> PathBuf {
        self.dir.join(name)
    }

    pub(crate) fn read_json(&self, name: &str) -> Option<Value> {
        read_local_file(&self.file(name)).and_then(|b| serde_json::from_slice(&b).ok())
    }

    pub(crate) fn write_json(&self, name: &str, v: &Value) -> std::io::Result<()> {
        let mut bytes = serde_json::to_vec_pretty(v).map_err(std::io::Error::other)?;
        bytes.push(b'\n');
        write_local_file(&self.file(name), &bytes)
    }

    pub(crate) fn exists(&self, name: &str) -> bool {
        read_local_file(&self.file(name)).is_some()
    }

    // ---------------------------------------------------------------- pairing.json, settings.json

    pub(crate) fn pairing(&self) -> Option<Pairing> {
        let v = self.read_json("pairing.json")?;
        Some(Pairing {
            root: PathBuf::from(v["root"].as_str()?),
            name: v["name"].as_str().unwrap_or("").into(),
            account_id: v["accountId"].as_str().unwrap_or("").into(),
            email: v["email"].as_str().unwrap_or("").into(),
            folder_id: RemoteId(v["folderId"].as_str()?.into()),
            folder_path: v["folderPath"].as_str().unwrap_or("").into(),
            ancestors: v["ancestors"].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(|s| RemoteId(s.into()))).collect()).unwrap_or_default(),
            paired_at: v["pairedAt"].as_str().unwrap_or("").into(),
            first_run_done: v["firstRunDone"].as_bool().unwrap_or(false),
        })
    }

    pub(crate) fn save_pairing(&self, p: &Pairing) -> std::io::Result<()> {
        self.write_json(
            "pairing.json",
            &json!({
                "schema": STATE_SCHEMA,
                "root": p.root.to_string_lossy(),
                "name": p.name,
                "accountId": p.account_id,
                "email": p.email,
                "folderId": p.folder_id.0,
                "folderPath": p.folder_path,
                "ancestors": p.ancestors.iter().map(|a| a.0.clone()).collect::<Vec<_>>(),
                "pairedAt": p.paired_at,
                "firstRunDone": p.first_run_done,
            }),
        )
    }

    pub(crate) fn settings(&self) -> SyncSettings {
        match self.read_json("settings.json") {
            Some(v) => SyncSettings { auto: v["auto"].as_bool().unwrap_or(true), all_attachments: v["allAttachments"].as_bool().unwrap_or(false) },
            None => SyncSettings::default(),
        }
    }

    pub(crate) fn save_settings(&self, s: &SyncSettings) -> std::io::Result<()> {
        self.write_json("settings.json", &json!({"auto": s.auto, "allAttachments": s.all_attachments}))
    }

    // ---------------------------------------------------------------- state.json and the journal (§6.2, §6.3)

    /// The snapshot with the journal replayed; `None` when the state is lost (missing, not JSON, another schema). The
    /// journal is left for the caller: a first run's finished downloads survive a lost state (§5.8), else it is
    /// discarded (§6.3).
    pub(crate) fn load(&self) -> Option<Snapshot> {
        let mut snap = read_local_file(&self.file("state.json")).and_then(|b| serde_json::from_slice::<Snapshot>(&b).ok()).filter(|s| s.schema == STATE_SCHEMA)?;
        self.replay(&mut snap);
        Some(snap)
    }

    pub(crate) fn discard_journal(&self) {
        let _ = remove_local_path(&self.file("journal.jsonl"));
    }

    /// Applies the journal's complete lines (a last line without its newline is ignored, §6.2).
    pub(crate) fn replay(&self, snap: &mut Snapshot) {
        let Some(bytes) = read_local_file(&self.file("journal.jsonl")) else { return };
        for line in bytes.split_inclusive(|b| *b == b'\n') {
            if line.last() != Some(&b'\n') {
                break;
            }
            let Ok(l) = serde_json::from_slice::<JournalLine>(line) else { continue };
            match (l.op.as_str(), l.record) {
                ("put", Some(r)) => {
                    snap.records.insert(l.path, r);
                }
                ("drop", _) => {
                    snap.records.remove(&l.path);
                }
                _ => {}
            }
        }
    }

    /// The journal of a state that was lost: its records are kept (a first run's finished downloads, §5.8).
    pub(crate) fn journal_only(&self) -> Snapshot {
        let mut snap = Snapshot { schema: STATE_SCHEMA, ..Snapshot::default() };
        self.replay(&mut snap);
        snap
    }

    pub(crate) fn put(&self, path: &str, r: &Record) -> std::io::Result<()> {
        let line = serde_json::to_vec(&JournalLine { op: "put".into(), path: path.into(), record: Some(r.clone()) }).map_err(std::io::Error::other)?;
        append_local_file(&self.file("journal.jsonl"), &line)
    }

    pub(crate) fn drop_record(&self, path: &str) -> std::io::Result<()> {
        let line = serde_json::to_vec(&JournalLine { op: "drop".into(), path: path.into(), record: None }).map_err(std::io::Error::other)?;
        append_local_file(&self.file("journal.jsonl"), &line)
    }

    /// A settled run: the snapshot, then an empty journal.
    pub(crate) fn save(&self, snap: &Snapshot) -> std::io::Result<()> {
        let mut bytes = serde_json::to_vec(snap).map_err(std::io::Error::other)?;
        bytes.push(b'\n');
        write_local_file(&self.file("state.json"), &bytes)?;
        remove_local_path(&self.file("journal.jsonl"))
    }
}
