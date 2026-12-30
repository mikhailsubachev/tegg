//! Slice EX-P (docs/contracts/android-export.md §1, §2; FR-EXP-01 AC-8…AC-13, FR-EXP-02 AC-15…AC-19): an export on the
//! phone. The file is made whole in the private cache, then shared or copied to the place Android's file window gave. The
//! page never gets or sends a path: `id` stands for the made file. Compiled only on mobile.
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, SystemTime};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, State, Wry};
use tauri_plugin_tegg_android::{ExportPicked, TeggAndroid};
use tegg_core::export::{self, ExportError, ExportFile};
use tegg_format::nfc;

use crate::dto::IpcError;
use crate::{core, err, AppState};

/// How long a made file stays in the cache: the app it was shared with may read it later (FR-EXP-02 AC-19).
const KEEP: Duration = Duration::from_secs(24 * 60 * 60);

#[derive(Clone)]
struct Made {
    /// The vault the note is in, whatever is opened later.
    vault: PathBuf,
    path: PathBuf,
    name: String,
    mime: &'static str,
    /// The document of the last save.
    saved: Option<String>,
}
/// The files made in this run; an id is an index from 1.
static MADE: Mutex<Vec<Made>> = Mutex::new(Vec::new());
/// One PDF at a time.
static TURN: Mutex<()> = Mutex::new(());

fn made() -> MutexGuard<'static, Vec<Made>> {
    MADE.lock().unwrap_or_else(|p| p.into_inner())
}

fn get(id: usize) -> Result<Made, IpcError> {
    id.checked_sub(1).and_then(|i| made().get(i).cloned()).ok_or_else(|| err("NotFound", "no such export"))
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Format {
    Md,
    Zip,
    Txt,
}

#[derive(Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Paper {
    A4,
    Letter,
}

#[derive(Deserialize)]
pub(crate) struct ExportFileArg {
    path: String,
    name: String,
}

#[derive(Serialize)]
pub(crate) struct MadeDto {
    id: usize,
}

#[derive(Serialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum SavedDto {
    Name(String),
    /// Not saved, and the replaced file couldn't get its old bytes back: the id of the file that has them.
    Kept(usize),
}

fn failed(e: ExportError) -> IpcError {
    match e {
        ExportError::InVault => err("InVault", "the place is in the vault"),
        ExportError::NotFound(path) => err("NotFound", format!("not in the vault: {path}")),
        ExportError::Io(e) => err("Io", e),
    }
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, IpcError> + Send + 'static) -> Result<T, IpcError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| err("Io", e))?
}

fn plugin(app: &AppHandle) -> State<'_, TeggAndroid<Wry>> {
    app.state::<TeggAndroid<Wry>>()
}

fn stamp() -> String {
    SystemTime::now().duration_since(SystemTime::UNIX_EPOCH).unwrap_or_default().as_nanos().to_string()
}

/// Makes `name` with `write` in a folder of its own.
fn make(app: &AppHandle, vault: PathBuf, name: String, mime: &'static str, write: impl FnOnce(&Path) -> Result<(), IpcError>) -> Result<MadeDto, IpcError> {
    if name.is_empty() || name == "." || name == ".." || name.contains(['/', '\\', '\0']) {
        return Err(err("NotFound", "not a file name"));
    }
    let root = app.path().app_cache_dir().map_err(|e| err("Io", e))?.join("export");
    let _ = export::sweep(&root, KEEP, SystemTime::now());
    let folder = root.join(stamp());
    std::fs::create_dir_all(&folder).map_err(|e| err("Io", e))?;
    let path = folder.join(nfc(&name).to_string());
    if let Err(e) = write(&path) {
        let _ = std::fs::remove_dir_all(&folder);
        return Err(e);
    }
    Ok(MadeDto { id: add(Made { vault, path, name, mime, saved: None }) })
}

fn add(m: Made) -> usize {
    let mut all = made();
    all.push(m);
    all.len()
}

#[tauri::command]
pub(crate) async fn phone_export_make(app: AppHandle, state: State<'_, AppState>, name: String, format: Format, note: String, text: String, files: Vec<ExportFileArg>) -> Result<MadeDto, IpcError> {
    let vault = core(&state)?.vault().root().to_path_buf();
    blocking(move || {
        let files: Vec<ExportFile> = files.into_iter().map(|f| ExportFile { path: f.path, name: f.name }).collect();
        let mime = match format {
            Format::Md => "text/markdown",
            Format::Zip => "application/zip",
            Format::Txt => "text/plain",
        };
        make(&app, vault.clone(), name, mime, |to| {
            match format {
                Format::Zip => export::write_zip(&vault, to, &note, &text, &files),
                Format::Md | Format::Txt => export::write_text(&vault, to, &text),
            }
            .map_err(failed)
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn phone_export_pdf(app: AppHandle, state: State<'_, AppState>, name: String, doc: serde_json::Value, properties: bool, page: Paper) -> Result<MadeDto, IpcError> {
    let vault = core(&state)?.vault().root().to_path_buf();
    blocking(move || {
        let _turn = TURN.lock().unwrap_or_else(|p| p.into_inner());
        let title = doc.get("title").and_then(|t| t.as_str()).unwrap_or_default().to_string();
        let input = serde_json::json!({ "doc": doc, "properties": properties, "page": page }).to_string();
        make(&app, vault.clone(), name, "application/pdf", |to| {
            let half = export::beside(&vault, to).map_err(failed)?;
            plugin(&app)
                .export_pdf(&input, &title, matches!(page, Paper::Letter), &half.to_string_lossy())
                .map_err(|e| if e == "Timeout" { err("Timeout", "the page wasn't ready") } else { err("Io", e) })?;
            // Only a whole PDF gets the name.
            export::place_pdf(&vault, &half, to).map_err(failed)
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn phone_export_share(app: AppHandle, id: usize) -> Result<(), IpcError> {
    let m = get(id)?;
    blocking(move || plugin(&app).export_share(&m.path.to_string_lossy(), m.mime).map_err(|e| err("Io", e))).await
}

/// Android's file window, then the copy; `None`: cancelled.
#[tauri::command]
pub(crate) async fn phone_export_save(app: AppHandle, id: usize) -> Result<Option<SavedDto>, IpcError> {
    let m = get(id)?;
    blocking(move || {
        let plugin = plugin(&app);
        let Some(ExportPicked { uri, name, paths, made: new }) = plugin.export_pick(&m.name, m.mime).map_err(|e| err("Io", e))? else { return Ok(None) };
        let paths: Vec<PathBuf> = paths.into_iter().map(PathBuf::from).collect();
        if crate::phone::export_refused(&m.vault, &paths) {
            // Only the empty file Android has just made there; one that was there before stays as it is.
            if new {
                let _ = plugin.export_drop(&uri);
            }
            return Err(failed(ExportError::InVault));
        }
        // Not in the cache, which Android may empty (D-3603 f). FileProvider shares from here (`file_paths.xml`).
        let keep = app.path().app_data_dir().map_err(|e| err("Io", e))?.join("files/kept-exports").join(stamp());
        std::fs::create_dir_all(&keep).map_err(|e| err("Io", e))?;
        let old = keep.join(&m.name);
        if let Err(e) = plugin.export_copy(&m.path.to_string_lossy(), &uri, new, &old.to_string_lossy()) {
            if e == "Kept" {
                return Ok(Some(SavedDto::Kept(add(Made { path: old, saved: None, ..m }))));
            }
            let _ = std::fs::remove_dir(&keep);
            return Err(err("Io", e));
        }
        let _ = std::fs::remove_dir(&keep);
        if let Some(x) = made().get_mut(id - 1) {
            x.saved = Some(uri);
        }
        Ok(Some(SavedDto::Name(nfc(&name).to_string())))
    })
    .await
}

#[tauri::command]
pub(crate) async fn phone_export_open(app: AppHandle, id: usize) -> Result<(), IpcError> {
    let m = get(id)?;
    let uri = m.saved.ok_or_else(|| err("NotFound", "not saved"))?;
    blocking(move || {
        plugin(&app).export_open(&uri, m.mime).map_err(|e| if e == "NoHandler" { err("NoHandler", "no app opens this file") } else { err("Io", e) })
    })
    .await
}
