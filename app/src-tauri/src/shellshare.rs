//! Slice SH (FR-CAP-08; docs/contracts/android-share.md §5, §6): the pending share's four commands, the save behind
//! `capture_create` with `share`, and the previews under `tegg-media`'s `.share/`. Compiled only on mobile; the store
//! and every vault write are `tegg_core::share`'s.

use std::sync::Arc;
use std::time::SystemTime;

use tauri::{AppHandle, Manager, Runtime, Wry};
use tauri_plugin_tegg_android::TeggAndroid;
use tegg_core::share::{share_current as first_pending, ShareDraft, ShareSave, ShareStore};
use tegg_core::{Core, CoreError};

use crate::dto::{CapturedDto, IpcError, ShareDto, ShareFileDto, ShareSaveDto};
use crate::{core_err, err, AppState};

/// `<files_dir>/share`, app-private (FR-STO-07); Kotlin writes the entries there.
pub(crate) fn store<R: Runtime>(app: &AppHandle<R>) -> ShareStore {
    ShareStore::open(&crate::mobile::files_dir(app).join("share"))
}

fn open_core(app: &AppHandle) -> Option<Arc<Core>> {
    crate::core(&app.state::<AppState>()).ok()
}

/// Reading and copying files of up to 200 MB stays off the async runtime's threads.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, IpcError> + Send + 'static) -> Result<T, IpcError> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| err("Io", "the share task stopped"))?
}

fn share_err(e: CoreError) -> IpcError {
    match e {
        CoreError::UnsupportedType => err("UnsupportedType", "this type can't be captured"),
        CoreError::NotACapture => err("NotACapture", "not a capture of this type"),
        e => core_err(e),
    }
}

fn store_err(e: std::io::Error) -> IpcError {
    if e.kind() == std::io::ErrorKind::NotFound {
        err("NotFound", "no such pending share")
    } else {
        err("Io", e)
    }
}

/// `capture_create` with `share` (§5.3, §7): the checks of the command itself are the caller's.
pub(crate) async fn save(app: AppHandle, core: Arc<Core>, type_key: String, title: String, text: String, share: ShareSaveDto) -> Result<CapturedDto, IpcError> {
    blocking(move || {
        let title = tegg_format::nfc(title.trim());
        let today = chrono::Local::now().format("%Y-%m-%d").to_string();
        let request = ShareSave { type_key: &type_key, title: &title, bytes: text.as_bytes(), files: &share.files, now: SystemTime::now(), zone_date: &today };
        let saved = core.share_save(&store(&app), &share.id, request, &|_, _| Ok(()));
        // §5.3 (CP-SH12): the invoke-time `Wrote` came before the files existed; a failed save may have written some.
        crate::mobilesync::wrote(&app);
        let path = saved.map_err(share_err)?;
        let type_name = core.type_get(&tegg_format::type_key(&type_key)).map(|t| t.name).unwrap_or(type_key);
        Ok(CapturedDto { path, title: if title.is_empty() { "Untitled".into() } else { title }, type_name })
    })
    .await
}

#[tauri::command]
pub(crate) async fn share_current(app: AppHandle) -> Result<Option<ShareDto>, IpcError> {
    blocking(move || {
        let core = open_core(&app);
        let store = store(&app);
        let Some(share) = first_pending(&store, core.as_deref()) else { return Ok(None) };
        let waiting = store.ids().iter().filter(|id| **id > share.id).count() as u32;
        let files = share
            .files
            .into_iter()
            .map(|f| ShareFileDto { index: f.index as u32, name: f.name, media_type: f.media_type, size: f.size, pages: f.pages, error: f.error })
            .collect();
        Ok(Some(ShareDto {
            id: share.id,
            action: share.action,
            mime_type: share.mime_type,
            text: share.text,
            subject: share.subject,
            title: share.title,
            process_text: share.process_text,
            files,
            draft: share.draft,
            waiting,
            vault_missing: core.is_some_and(|c| !c.vault().root().is_dir()),
        }))
    })
    .await
}

#[tauri::command]
pub(crate) async fn share_draft_set(app: AppHandle, id: String, draft: ShareDraft) -> Result<(), IpcError> {
    store(&app).set_draft(&id, &draft).map_err(store_err)
}

/// §7.4: what a failed save wrote into the open vault goes with the entry.
#[tauri::command]
pub(crate) async fn share_discard(app: AppHandle, id: String) -> Result<(), IpcError> {
    blocking(move || {
        let store = store(&app);
        let done = match open_core(&app) {
            Some(core) => core.share_discard(&store, &id).map_err(share_err),
            None if store.contains(&id) => store.remove(&id).map_err(store_err),
            None => Err(err("NotFound", "no such pending share")),
        };
        crate::mobilesync::wrote(&app);
        done
    })
    .await
}

/// §6: the toast after a save, and back to the other app after the last one.
#[tauri::command]
pub(crate) async fn share_done(app: AppHandle, saved: bool) -> Result<(), IpcError> {
    let last = store(&app).ids().is_empty();
    app.state::<TeggAndroid<Wry>>().share_done(saved, last).map_err(|e| err("Io", e))
}
