//! Slice SM-3 (docs/contracts/standard-markdown-writing.md §5): the question before the vault conversion and its answer.
//! The conversion itself is `JobOp::Convert` in `tegg-jobs`.

use std::time::{Duration, Instant};

use tegg_jobs::StandardTarget;

use crate::{Core, CoreError, LinkKind, LinkTarget, Shared};

/// How many files the conversion would change, and whether to ask about it now.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub struct ConvertCheck {
    pub notes: usize,
    pub templates: usize,
    /// Not yet asked about this vault on this Mac, and something to convert.
    pub ask: bool,
}

impl Core {
    /// A dry run of the conversion; waits for the index and writes nothing.
    pub fn convert_check(&self) -> Result<ConvertCheck, CoreError> {
        self.convert_check_while(false, &|| true)
    }

    /// As `convert_check`; `Cancelled` once `wanted` is false (the vault was closed). `at_open`: the app's own check, which
    /// runs slower, beside the user's work, and doesn't count a vault whose question was answered.
    pub fn convert_check_while(&self, at_open: bool, wanted: &dyn Fn() -> bool) -> Result<ConvertCheck, CoreError> {
        // The phone converts nothing (D-2007).
        if !self.bulk_jobs || (at_open && answered(&self.shared)) {
            return Ok(ConvertCheck::default());
        }
        while !self.wait_idle(Duration::from_millis(250)) {
            if !wanted() {
                return Err(CoreError::Cancelled);
            }
        }
        // D-819: at open the UI's text engine may not be ready yet.
        let end = Instant::now() + Duration::from_secs(30);
        while !self.jobs_engine.transformer_ready() && wanted() && Instant::now() < end {
            std::thread::sleep(Duration::from_millis(50));
        }
        let pause = Duration::from_millis(if at_open { 4 } else { 0 });
        let count = self.jobs_engine.convert_count(&|| !wanted(), pause).map_err(|e| CoreError::Job(format!("{e:?}")))?;
        let tegg_jobs::ConvertCount { notes, templates, left_out } = count.ok_or(CoreError::Cancelled)?;
        if notes + templates == 0 && !left_out {
            set_answered(&self.shared);
        }
        Ok(ConvertCheck { notes, templates, ask: notes + templates > 0 && !answered(&self.shared) })
    }

    /// `Not now`: this vault isn't asked about again on this Mac (D-3198; machine-local, FR-STO-07).
    pub fn convert_dismiss(&self) -> Result<(), CoreError> {
        set_answered(&self.shared);
        Ok(())
    }
}

fn answer_file(shared: &Shared) -> std::path::PathBuf {
    shared.vault.local_dir().join("standard-markdown.json")
}

fn answered(shared: &Shared) -> bool {
    tegg_vault::read_local_file(&answer_file(shared)).and_then(|b| serde_json::from_slice::<serde_json::Value>(&b).ok()).is_some_and(|v| v["asked"] == true)
}

pub(crate) fn set_answered(shared: &Shared) {
    if !answered(shared) {
        let _ = tegg_vault::write_local_file(&answer_file(shared), br#"{"version":1,"asked":true}"#);
    }
}

/// `Daily/<YYYY-MM-DD>.md`.
fn is_day(path: &str) -> bool {
    let p = path.to_lowercase();
    p.strip_prefix("daily/").and_then(|p| p.strip_suffix(".md")).is_some_and(|d| d.len() == 10 && d.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() }))
}

/// What a link being converted leads to: the twin of `standardTargetOf` in app/ui/src/capture/standardTarget.ts.
pub(crate) fn standard_target(shared: &Shared, written: &str, t: LinkTarget) -> Option<StandardTarget> {
    let of = |path: String, title: Option<String>, kind: &str| {
        let name = path.rsplit('/').next().unwrap_or(&path);
        let stem = name.rsplit_once('.').map_or(name, |(s, _)| s).to_string();
        Some(StandardTarget { title: title.unwrap_or(stem), path, kind: kind.into() })
    };
    match (t.kind, t.path) {
        (LinkKind::DateMissing, _) => of(shared.day_path(written)?, None, "day"),
        (LinkKind::Media, Some(p)) => of(p, t.title, "file"),
        (LinkKind::Note | LinkKind::Daily, Some(p)) => {
            let kind = if is_day(&p) { "day" } else { "note" };
            of(p, t.title, kind)
        }
        _ => None,
    }
}
