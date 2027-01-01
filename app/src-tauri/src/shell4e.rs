//! Slice 4E-1 IPC (ms4-jobs §14.7): the type move with its R101 plan, the folder preview, the tidy job on demand and
//! the UI's transform bridge being ready (D-819). The folder save goes through `type_patch` (lib.rs, D-822).

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, State};
use tegg_core::tegg_jobs::{JobOp, MapTarget, PropertyMap};

use crate::dto::JobStartDto;
use crate::{core, every_note_here, job_err, AppState, IpcError};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MapRowDto {
    pub from: String,
    pub name: String,
    pub kind: String,
    pub value: Option<String>,
    pub default: String,
    /// D-821: the targets of the same or a wider value type, with their display names.
    pub offered: Vec<OfferDto>,
    pub fixed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct OfferDto {
    pub key: String,
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TypeMovePlanDto {
    pub rows: Vec<MapRowDto>,
    pub needs_dialog: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MapDto {
    pub from: String,
    pub to: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JobMaybeDto {
    pub job_id: Option<u32>,
}

#[cfg(desktop)]
#[tauri::command]
pub async fn type_move_plan(state: State<'_, AppState>, paths: Vec<String>, to_type: String) -> Result<TypeMovePlanDto, IpcError> {
    let core = core(&state)?;
    let p = core.type_move_plan(&paths, &to_type);
    let rows = p
        .rows
        .into_iter()
        .map(|r| MapRowDto { from: r.from, name: r.name, kind: r.kind, value: r.value, default: r.default, offered: r.offered.into_iter().map(|(key, name)| OfferDto { key, name }).collect(), fixed: r.fixed })
        .collect();
    Ok(TypeMovePlanDto { rows, needs_dialog: p.needs_dialog })
}

#[cfg(desktop)]
#[tauri::command]
pub async fn type_move(state: State<'_, AppState>, paths: Vec<String>, to_type: String, mapping: Vec<MapDto>, review: bool, bulk: Option<bool>) -> Result<JobMaybeDto, IpcError> {
    let mapping = mapping
        .into_iter()
        .map(|m| PropertyMap { from: m.from, to: if m.to == "content" { MapTarget::Content } else { MapTarget::Property(m.to) } })
        .collect();
    let bulk = bulk.unwrap_or(false) || paths.len() > 1;
    let id = core(&state)?.jobs().start(JobOp::TypeMove { paths, to_type, mapping, review, bulk }).map_err(job_err)?;
    Ok(JobMaybeDto { job_id: Some(id as u32) })
}

#[derive(Debug, Clone, Serialize)]
pub struct CountDto {
    pub count: u32,
}

#[tauri::command]
pub async fn folder_move_preview(state: State<'_, AppState>, r#type: String, folder: String) -> Result<CountDto, IpcError> {
    Ok(CountDto { count: core(&state)?.folder_move_count(&r#type, &folder) as u32 })
}

#[cfg(desktop)]
#[tauri::command]
pub async fn tidy_now(state: State<'_, AppState>) -> Result<JobMaybeDto, IpcError> {
    let id = core(&state)?.jobs().start(JobOp::FolderMove { r#type: None, to_folder: None }).map_err(job_err)?;
    Ok(JobMaybeDto { job_id: Some(id as u32) })
}

/// D-819: the UI's `job:transform` bridge listens; the core's tidy job may start.
#[tauri::command]
pub async fn jobs_ready(state: State<'_, AppState>) -> Result<(), IpcError> {
    core(&state)?.jobs().set_ui_ready();
    Ok(())
}

/// ms4-jobs §16.4 (D-3464): the one-off review backfill, called once per vault open by the main window; `jobId` null when
/// the vault's mark is set or on the phone (D-3480). With `TEGG_TEST=1` only where a test sets `TEGG_TEST_BACKFILL=1`, so
/// the real-app tests' older fixtures aren't written; without `TEGG_TEST=1` this is never read.
#[tauri::command]
pub async fn review_backfill_start(app: tauri::AppHandle, state: State<'_, AppState>) -> Result<ReviewBackfillStartDto, IpcError> {
    use tauri::Manager;
    let env = |name: &str| std::env::var(name).ok();
    if env("TEGG_TEST").as_deref() == Some("1") && env("TEGG_TEST_BACKFILL").as_deref() != Some("1") {
        return Ok(ReviewBackfillStartDto { job_id: None });
    }
    let core = core(&state)?;
    tauri::async_runtime::spawn_blocking(move || {
        let wanted = || app.state::<AppState>().core.lock().unwrap_or_else(|p| p.into_inner()).as_ref().is_some_and(|c| std::sync::Arc::ptr_eq(c, &core));
        match core.review_backfill_start_while(&wanted) {
            Ok(job_id) => Ok(ReviewBackfillStartDto { job_id }),
            Err(tegg_core::CoreError::Cancelled) => Ok(ReviewBackfillStartDto { job_id: None }),
            Err(e) => Err(crate::core_err(e)),
        }
    })
    .await
    .map_err(|_| crate::err("Io", "the backfill stopped"))?
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewBackfillStartDto {
    pub job_id: Option<u64>,
}

// ---------------------------------------------------------------- slice 4E-2 (ms4-jobs §14.9.6)

/// Starts a `value-remove` job (FR-TYP-04 AC-6…AC-9) that stops in `confirm`; the dialog reads `job_plan`. Refusals
/// come from `Jobs::start` (D-853).
#[tauri::command]
pub async fn value_remove_start(app: AppHandle, state: State<'_, AppState>, r#type: String, key: String) -> Result<JobStartDto, IpcError> {
    every_note_here(&app)?;
    crate::shell4d::started(core(&state)?.jobs().start(JobOp::ValueRemove { r#type, key }))
}

/// ms4-jobs §15.5: starts a `review-switch` job (FR-TYP-12 AC-5…AC-11) that stops in `confirm`.
#[tauri::command]
pub async fn review_switch_start(app: AppHandle, state: State<'_, AppState>, r#type: String, on: bool) -> Result<JobStartDto, IpcError> {
    every_note_here(&app)?;
    crate::shell4d::started(core(&state)?.jobs().start(JobOp::ReviewSwitch { r#type, on }))
}

/// Starts a `type-delete` job (FR-TYP-05 AC-6…AC-9) that stops in `confirm`.
#[tauri::command]
pub async fn type_delete_start(app: AppHandle, state: State<'_, AppState>, r#type: String) -> Result<JobStartDto, IpcError> {
    every_note_here(&app)?;
    crate::shell4d::started(core(&state)?.jobs().start(JobOp::TypeDelete { r#type }))
}
