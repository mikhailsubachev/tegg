//! Slice SM-3 (docs/contracts/standard-markdown-writing.md §5): the conversion of a vault to standard Markdown. Its plan is
//! a dry run of the same transform, so the question before it (`Jobs::convert_count`) and the job name the same files.

use std::time::Duration;

use tegg_format::{extract, joined_header, nfc, undocs};

use super::{read_reason, stem_of, Inner, Run};
use crate::host::Host;
use tegg_vault::FileVersion;

use crate::{JobError, JobId, JobKind, JobPlan, PlanCounts, PlannedFile, SkipReason, Skipped, TextOp, TransformError, Transformed};

/// How many notes have their link targets looked up at once (and are held in memory meanwhile).
const CHUNK: usize = 250;

/// The files the conversion writes, and those it leaves out.
#[derive(Default)]
pub(super) struct Found {
    pub files: Vec<PlannedFile>,
    pub left_out: Vec<Skipped>,
}

/// The note's text, or why the conversion leaves it out (D-3208).
fn readable(host: &dyn Host, path: &str, conflict: bool) -> Result<(Vec<u8>, FileVersion), SkipReason> {
    if host.is_placeholder(path) {
        return Err(SkipReason::Placeholder);
    }
    if conflict {
        return Err(SkipReason::Changed);
    }
    let (bytes, v) = host.read(path).map_err(|e| read_reason(&e))?;
    let text = std::str::from_utf8(&bytes).map_err(|_| SkipReason::Io)?;
    let text = undocs(text);
    if joined_header(&text) {
        return Err(SkipReason::DamagedHeader);
    }
    if extract(text.as_bytes(), &stem_of(path)).frontmatter_error.is_some() {
        return Err(SkipReason::InvalidHeader);
    }
    Ok((bytes, v))
}

/// The old header layout, seen without the text engine: `id: …` or `type: …` right after `---` without the two spaces that
/// end a line of the standard one. `false` says nothing.
fn old_header(bytes: &[u8]) -> bool {
    let first = std::str::from_utf8(bytes).ok().and_then(|t| t.strip_prefix("---\n")).and_then(|t| t.lines().next()).unwrap_or_default();
    (first.starts_with("id: ") || first.starts_with("type: ")) && !first.ends_with(' ')
}

fn link_targets(path: &str, bytes: &[u8]) -> Vec<String> {
    let mut t: Vec<String> = extract(bytes, &stem_of(path)).links.into_iter().map(|l| nfc(&l.target)).filter(|t| !t.is_empty()).collect();
    t.sort();
    t.dedup();
    t
}

impl Inner {
    /// Every note and template whose bytes the conversion changes. `None` when `stopped` says so; `pause` after each note
    /// keeps the check in the background. Not `exact`: a note with an old header is taken without the dry run, which the
    /// write repeats anyway; one it can't change after all is reported as unchanged. Not an open one: its editor's
    /// answer is awaited.
    pub(super) fn find_old_forms(&self, stopped: &dyn Fn() -> bool, pause: Duration, exact: bool) -> Result<Option<Found>, TransformError> {
        let host = self.host().as_ref();
        let mut paths: Vec<String> = host.note_paths().into_iter().filter(|p| p.starts_with("_templates/") || host.indexed_version(p).is_some()).collect();
        paths.sort();
        let conflicted = host.conflicted();
        let mut found = Found::default();
        let mut timeouts = 0;
        for chunk in paths.chunks(CHUNK) {
            let mut notes = Vec::new();
            for p in chunk {
                match readable(host, p, conflicted.contains(&nfc(p))) {
                    Ok((bytes, v)) => notes.push((p.clone(), link_targets(p, &bytes), bytes, v)),
                    Err(SkipReason::Missing) => {}
                    Err(reason) => found.left_out.push(Skipped { path: p.clone(), reason }),
                }
            }
            let asked: Vec<(String, Vec<String>)> = notes.iter().map(|(p, t, _, _)| (p.clone(), t.clone())).collect();
            for ((path, _, bytes, version), targets) in notes.into_iter().zip(host.standard_targets(&asked)) {
                if stopped() {
                    return Ok(None);
                }
                let ops = vec![TextOp::Standardize { targets }];
                if !exact && old_header(&bytes) && !self.is_open(&path) {
                    found.files.push(PlannedFile { path, version, ops });
                    continue;
                }
                match self.transform(&path, &bytes, &ops) {
                    Ok(Transformed::Bytes(out, _)) if out != bytes => found.files.push(PlannedFile { path, version, ops }),
                    Ok(_) => {}
                    // One note the engine can't convert doesn't stop the others; an engine that is gone does.
                    Err(TransformError::Engine(_)) => found.left_out.push(Skipped { path, reason: SkipReason::Io }),
                    Err(TransformError::Timeout) if timeouts == 0 => {
                        timeouts += 1;
                        found.left_out.push(Skipped { path, reason: SkipReason::Io });
                        continue;
                    }
                    Err(e) => return Err(e),
                }
                timeouts = 0;
                if !pause.is_zero() {
                    std::thread::sleep(pause);
                }
            }
        }
        Ok(Some(found))
    }

    fn is_open(&self, path: &str) -> bool {
        super::lock(&self.editors).contains(&nfc(path))
    }

    pub(super) fn plan_convert(&self, id: JobId, run: &mut Run) -> Result<JobPlan, String> {
        let found = self.find_old_forms(&|| self.cancelled(id), Duration::ZERO, false).map_err(|e| format!("{e:?}"))?.unwrap_or_default();
        run.skipped = found.left_out;
        let n = found.files.len();
        Ok(JobPlan { job: id, kind: JobKind::VaultConvert, files: found.files, renames: Vec::new(), creates: Vec::new(), trashes: Vec::new(), counts: PlanCounts { files: n, links: 0, ..Default::default() }, warnings: Vec::new() })
    }

    /// `false`: cancelled with notes left; what is written stays (FR-FMT-14 AC-35).
    pub(super) fn write_convert(&self, run: &mut Run, plan: &JobPlan) -> bool {
        for (i, f) in plan.files.iter().enumerate() {
            if self.cancelled(run.id) {
                return false;
            }
            let before = run.written.len() + run.unchanged.len() + run.skipped.len();
            self.write_one(run, f);
            run.undo.files.clear(); // no undo (D-3199): the old bytes aren't kept in memory
            if run.written.len() + run.unchanged.len() + run.skipped.len() == before {
                return false; // cancelled between its read and its write
            }
            self.step(run.id, i + 1);
        }
        true
    }

    /// The op that converts `path` as it is now (`Retry`).
    pub(super) fn convert_ops(&self, path: &str) -> Result<Vec<TextOp>, SkipReason> {
        let host = self.host().as_ref();
        let (bytes, _) = readable(host, path, host.has_conflict(path))?;
        let targets = host.standard_targets(&[(path.to_string(), link_targets(path, &bytes))]).pop().unwrap_or_default();
        Ok(vec![TextOp::Standardize { targets }])
    }
}

/// `left_out`: some notes couldn't be read now and may have old forms.
#[derive(Clone, Copy, Debug, Default)]
pub struct ConvertCount {
    pub notes: usize,
    pub templates: usize,
    pub left_out: bool,
}

impl super::Jobs {
    /// How many notes and templates the conversion would write; writes nothing and isn't in the job queue. `pause`: after
    /// each note. `None`: stopped.
    pub fn convert_count(&self, stopped: &dyn Fn() -> bool, pause: Duration) -> Result<Option<ConvertCount>, JobError> {
        if self.inner.host.is_none() || !self.inner.ready() {
            return Err(JobError::NotImplemented);
        }
        let found = self.inner.find_old_forms(stopped, pause, true).map_err(|e| JobError::Core(format!("{e:?}")))?;
        Ok(found.map(|f| {
            let templates = f.files.iter().filter(|f| f.path.starts_with("_templates/")).count();
            ConvertCount { notes: f.files.len() - templates, templates, left_out: f.left_out.iter().any(|s| !matches!(s.reason, SkipReason::InvalidHeader | SkipReason::DamagedHeader)) }
        }))
    }
}
