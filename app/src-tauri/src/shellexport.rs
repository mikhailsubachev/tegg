//! Slice EX-1 (docs/contracts/v1-export.md §5; FR-EXP-01, FR-EXP-02): where an export is saved, and writing it there. The
//! page never gets or sends a path: `id` stands for the place chosen in the save dialog, good for one write and any number
//! of reveals while the app runs. Desktop only (D-3521).
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tegg_core::export::{self, ExportError, ExportFile};
use tegg_format::nfc;

use crate::dto::IpcError;
use crate::{core, err, test_mode, test_var, AppState};

struct Place {
    /// The vault the note is in, whatever is opened later.
    vault: PathBuf,
    path: PathBuf,
    format: Format,
    used: bool,
}
/// The places chosen in this run; an id is an index from 1.
static PLACES: Mutex<Vec<Place>> = Mutex::new(Vec::new());

fn places() -> MutexGuard<'static, Vec<Place>> {
    PLACES.lock().unwrap_or_else(|p| p.into_inner())
}

#[derive(Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "lowercase")]
pub(crate) enum Format {
    Md,
    Zip,
    Txt,
    Pdf,
}

impl Format {
    /// The file kind's name in the save dialog, and its extension.
    fn filter(self) -> (&'static str, &'static str) {
        match self {
            Format::Md => ("Markdown", "md"),
            Format::Zip => ("Zip", "zip"),
            Format::Txt => ("Text", "txt"),
            Format::Pdf => ("PDF", "pdf"),
        }
    }
}

#[derive(Serialize)]
pub(crate) struct PickedDto {
    id: usize,
    name: String,
}

#[derive(Deserialize)]
pub(crate) struct ExportFileArg {
    path: String,
    name: String,
}

pub(crate) fn failed(e: ExportError) -> IpcError {
    match e {
        ExportError::InVault => err("InVault", "the place is in the vault"),
        ExportError::NotFound(path) => err("NotFound", format!("not in the vault: {path}")),
        ExportError::Io(e) => err("Io", e),
    }
}

/// `TEGG_TEST_PICK_SAVE`: the paths the save dialog answers in turn (`|` between them); an empty one is a cancel, and so is
/// every one after the last.
fn test_answer() -> Option<Option<PathBuf>> {
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    if !test_mode() {
        return None;
    }
    let all = std::env::var("TEGG_TEST_PICK_SAVE").ok()?;
    let answer = all.split('|').nth(NEXT.fetch_add(1, Ordering::SeqCst)).unwrap_or_default();
    Some(Some(answer).filter(|a| !a.is_empty()).map(PathBuf::from))
}

fn ask(app: &AppHandle, name: &str, format: Format) -> Option<PathBuf> {
    use tauri_plugin_dialog::DialogExt;
    let (tx, rx) = std::sync::mpsc::channel();
    let (kind, extension) = format.filter();
    app.dialog().file().set_file_name(name).add_filter(kind, &[extension]).save_file(move |p| {
        let _ = tx.send(p.and_then(|p| p.into_path().ok()));
    });
    rx.recv().ok().flatten()
}

/// The save dialog, with the note's file name; `None`: cancelled.
#[tauri::command]
pub(crate) async fn export_pick(app: AppHandle, state: State<'_, AppState>, name: String, format: Format) -> Result<Option<PickedDto>, IpcError> {
    let vault = core(&state)?.vault().root().to_path_buf();
    let Some(path) = test_answer().unwrap_or_else(|| ask(&app, &name, format)) else { return Ok(None) };
    // Only the vault is refused here. A folder that is gone is found by the write, which reports it.
    if let Err(ExportError::InVault) = export::check_place(&vault, &path) {
        return Err(failed(ExportError::InVault));
    }
    let name = path.file_name().map(|n| nfc(&n.to_string_lossy())).unwrap_or_default();
    let mut all = places();
    all.push(Place { vault, path, format, used: false });
    Ok(Some(PickedDto { id: all.len(), name }))
}

/// Takes the place `id` for its one write: its vault, path and format.
pub(crate) fn take(id: usize, pdf: bool) -> Result<(PathBuf, PathBuf, Format), IpcError> {
    let mut all = places();
    let place = id.checked_sub(1).and_then(|i| all.get_mut(i)).filter(|p| !p.used && (p.format == Format::Pdf) == pdf).ok_or_else(|| err("NotFound", "no such place"))?;
    place.used = true;
    Ok((place.vault.clone(), place.path.clone(), place.format))
}

/// `TEGG_TEST_EXPORT_HOLD_MS`: holds a write before it starts.
pub(crate) fn hold() {
    if let Some(ms) = test_var("TEGG_TEST_EXPORT_HOLD_MS").and_then(|v| v.parse().ok()) {
        std::thread::sleep(std::time::Duration::from_millis(ms));
    }
}

fn write(vault: &Path, path: &Path, format: Format, note: &str, text: &str, files: &[ExportFile]) -> Result<(), ExportError> {
    hold();
    match format {
        Format::Zip => export::write_zip(vault, path, note, text, files),
        Format::Md | Format::Txt | Format::Pdf => export::write_text(vault, path, text),
    }
}

/// Writes the export to the place `id`, once.
#[tauri::command]
pub(crate) async fn export_write(id: usize, note: String, text: String, files: Vec<ExportFileArg>) -> Result<(), IpcError> {
    let (vault, path, format) = take(id, false)?;
    let files: Vec<ExportFile> = files.into_iter().map(|f| ExportFile { path: f.path, name: f.name }).collect();
    tauri::async_runtime::spawn_blocking(move || write(&vault, &path, format, &note, &text, &files))
        .await
        .map_err(|e| err("Io", e))?
        .map_err(failed)
}

/// `Show in Finder`.
#[tauri::command]
pub(crate) async fn export_reveal(id: usize) -> Result<(), IpcError> {
    let path = id.checked_sub(1).and_then(|i| places().get(i).map(|p| p.path.clone())).ok_or_else(|| err("NotFound", "no such place"))?;
    if test_mode() {
        if let Some(file) = test_var("TEGG_TEST_REVEAL") {
            use std::io::Write;
            let mut f = std::fs::OpenOptions::new().create(true).append(true).open(file).map_err(|e| err("Io", e))?;
            return writeln!(f, "reveal {}", nfc(&path.to_string_lossy())).map_err(|e| err("Io", e));
        }
        return Ok(());
    }
    std::process::Command::new("/usr/bin/open").arg("-R").arg(&path).spawn().map(|_| ()).map_err(|e| err("Io", e))
}
