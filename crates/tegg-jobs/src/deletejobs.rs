//! Slice 4E-2 (docs/contracts/ms4-jobs.md §14.9): the `value-remove` job (delete a property and its values, D-807,
//! D-814) and the `type-delete` job (delete a type with its objects, D-809, D-815). Also §15: the `review-switch` job (a
//! type's review workflow turned on or off with its objects, D-3338…D-3340), which writes as `value-remove` does.

use serde_json::{json, Value};
use tegg_format::{extract, nfc};

use super::{read_reason, review_op, stem_of, write_reason, Inner, Run, Written};
use crate::host::{Host, ReadError, WriteError};
use crate::{JobError, JobId, JobKind, JobOp, JobPlan, PlanCounts, PlannedFile, SkipReason, TextOp};

/// `.tegg/types/<key>.yml` (NFC).
pub(super) fn type_path(r#type: &str) -> String {
    format!(".tegg/types/{}.yml", nfc(r#type))
}

/// §14.9.1 (D-853): the refusals of `value-remove`, before the job is queued.
pub(super) fn check_value_remove(host: &dyn Host, r#type: &str, key: &str) -> Result<JobKind, JobError> {
    if !host.defined_types().iter().any(|t| nfc(t) == nfc(r#type)) {
        return Err(JobError::UnknownType);
    }
    let prop = host.schema(r#type).into_iter().find(|p| nfc(&p.key) == nfc(key)).ok_or(JobError::UnknownProperty)?;
    if prop.built_in {
        return Err(JobError::BuiltIn); // FR-TYP-06 AC-2
    }
    // The type file is written last: one that can't take the change is refused here, before any note is touched.
    if let Ok((bytes, _)) = host.read(&type_path(r#type)) {
        let text = String::from_utf8(bytes).map_err(|_| JobError::Core("the type file isn't UTF-8".into()))?;
        tegg_schema::patch(&nfc(r#type), &text, &[tegg_schema::TypeOp::RemoveAttribute(nfc(key))], &tegg_schema::PatchContext { others: &[] })
            .map_err(|_| JobError::Core(format!("{}: its properties can't be edited", type_path(r#type))))?;
    }
    Ok(JobKind::ValueRemove)
}

/// §15.1: the refusals of `review-switch`.
pub(super) fn check_review_switch(host: &dyn Host, r#type: &str, on: bool) -> Result<JobKind, JobError> {
    if !host.defined_types().iter().any(|t| nfc(t) == nfc(r#type)) {
        return Err(JobError::UnknownType);
    }
    let bytes = match host.read(&type_path(r#type)) {
        Ok((b, _)) => Some(b),
        Err(_) => tegg_schema::builtin(&nfc(r#type)).map(|t| t.as_bytes().to_vec()),
    };
    if let Some(b) = bytes {
        let text = String::from_utf8(b).map_err(|_| JobError::Core("the type file isn't UTF-8".into()))?;
        tegg_schema::patch(&nfc(r#type), &text, &[tegg_schema::TypeOp::SetReview(on)], &tegg_schema::PatchContext { others: &[] }).map_err(|_| JobError::Core(format!("{}: it can't be edited", type_path(r#type))))?;
    }
    Ok(JobKind::ReviewSwitch)
}

/// §14.9.1 (D-853): the refusals of `type-delete` (FR-TYP-06 AC-1: system types; no definition).
pub(super) fn check_type_delete(host: &dyn Host, r#type: &str) -> Result<JobKind, JobError> {
    if host.is_system_type(&nfc(r#type)) {
        return Err(JobError::SystemType);
    }
    if !host.defined_types().iter().any(|t| nfc(t) == nfc(r#type)) {
        return Err(JobError::UnknownType);
    }
    Ok(JobKind::TypeDelete)
}

/// `_templates/<Name>/` of a type (D-232 folder name: the sanitized Name).
fn templates_dir(host: &dyn Host, r#type: &str) -> String {
    let name = host.type_names(r#type).map(|(n, _)| n).unwrap_or_else(|| r#type.to_string());
    format!("_templates/{}", tegg_format::sanitize_file_stem(&name))
}

/// D-814: no key, `key:` with nothing, `""`, a blank string, `[]` or `~` is no value.
fn has_value(v: Option<&Value>) -> Option<bool> {
    match v? {
        Value::Null => Some(false),
        Value::String(s) => Some(!s.trim().is_empty()),
        Value::Array(a) => Some(!a.is_empty()),
        _ => Some(true),
    }
}

/// A `review` value that is exactly one of the two states (trimmed).
pub(super) fn review_state(v: Option<&Value>) -> Option<&'static str> {
    match v?.as_str()?.trim() {
        "reviewed" => Some("reviewed"),
        "unreviewed" => Some("unreviewed"),
        _ => None,
    }
}

/// The key of a header line that starts a top-level entry; None for an item, an indented, blank or comment line.
fn entry_key(line: &str) -> Option<String> {
    if line.starts_with([' ', '\t', '#', '-']) {
        return None;
    }
    line.split_once(':').map(|(k, _)| nfc(k.trim().trim_matches(['"', '\''])))
}

/// `post` without the one change of the entry `key` that made `pre` into `mid`. The entry goes back between two entries,
/// and the result is used only if its header reads as `post`'s with `key` as in `pre`; else None (the user changed that
/// entry too, or the header can't be read).
fn without_change(pre: &[u8], mid: &[u8], post: &[u8], key: &str) -> Option<Vec<u8>> {
    let (a, b): (Vec<&str>, Vec<&str>) = (std::str::from_utf8(pre).ok()?.split_inclusive('\n').collect(), std::str::from_utf8(mid).ok()?.split_inclusive('\n').collect());
    let mut out: Vec<&str> = std::str::from_utf8(post).ok()?.split_inclusive('\n').collect();
    let close_of = |l: &[&str]| l.iter().skip(1).position(|x| matches!(x.trim_end(), "---" | "...")).map(|i| i + 1);
    let (close, close_a) = (close_of(&out)?, close_of(&a)?);
    let head = a.iter().zip(&b).take_while(|(x, y)| x == y).count();
    let tail = a[head..].iter().rev().zip(b[head..].iter().rev()).take_while(|(x, y)| x == y).count();
    let (gone, added) = (&a[head..a.len() - tail], &b[head..b.len() - tail]);
    let at = if added.is_empty() {
        // Above the entry that followed it, else under the whole entry it followed, else last.
        let line_of = |k: &str| out[1..close].iter().position(|l| entry_key(l).as_deref() == Some(k)).map(|i| i + 1);
        let next = a[head + gone.len()..close_a.max(head + gone.len())].iter().find_map(|l| entry_key(l));
        let before = a[1..head.max(1)].iter().rev().find_map(|l| entry_key(l));
        let under = |i: usize| out[i + 1..close].iter().position(|l| entry_key(l).is_some()).map_or(close, |n| i + 1 + n);
        // Comments between the two belong to the following entry.
        let notes = a[head + gone.len()..].iter().take_while(|l| l.starts_with('#')).count();
        let over = |i: usize| i - out[1..i].iter().rev().take(notes).take_while(|l| l.starts_with('#')).count();
        next.and_then(|k| line_of(&k)).map(over).or_else(|| before.and_then(|k| line_of(&k)).map(under)).unwrap_or(close)
    } else {
        out[..close].windows(added.len()).position(|w| w == added)?
    };
    out.splice(at..at + added.len(), gone.iter().copied());
    let out = out.concat().into_bytes();
    let header = |bytes: &[u8]| match extract(bytes, "x").attributes {
        Some(Value::Object(m)) => Some(m.into_iter().map(|(k, v)| (nfc(&k), v)).collect::<std::collections::BTreeMap<_, _>>()),
        _ => None,
    };
    let (was, mut want) = (header(pre)?, header(post)?);
    if added.is_empty() && want.contains_key(&nfc(key)) {
        return None;
    }
    match was.get(&nfc(key)) {
        Some(v) => want.insert(nfc(key), v.clone()),
        None => want.remove(&nfc(key)),
    };
    (header(&out)? == want).then_some(out)
}

impl Inner {
    /// §14.9.2: every object of the type with a non-empty value of `key` gets `remove-key`; `counts.empty` are the objects
    /// with the key and no value. The type file's version is kept for its write, last.
    pub(super) fn plan_value_remove(&self, id: JobId, run: &mut Run, r#type: &str, key_: &str) -> JobPlan {
        let host = self.host();
        let mut files = Vec::new();
        let mut empty = 0;
        let mut objects = host.objects_of(r#type);
        objects.sort();
        for p in objects.into_iter().map(|p| nfc(&p)) {
            if p.starts_with("_templates/") || p.starts_with(".trash/") {
                continue; // D-814: templates keep their line
            }
            let Ok((bytes, version)) = host.read(&p) else { continue };
            let attrs = extract(&bytes, &stem_of(&p)).attributes;
            let v = attrs.as_ref().and_then(|a| a.as_object()).and_then(|m| m.iter().find(|(k, _)| nfc(k) == nfc(key_)).map(|(_, v)| v));
            match has_value(v) {
                Some(true) => files.push(PlannedFile { path: p, version, ops: vec![TextOp::RemoveKey { key: nfc(key_) }] }),
                Some(false) => empty += 1,
                None => {}
            }
        }
        let tp = type_path(r#type);
        run.type_base = host.read(&tp).ok().map(|(_, v)| (tp, v));
        let n = files.len();
        JobPlan { job: id, kind: JobKind::ValueRemove, files, renames: Vec::new(), creates: Vec::new(), trashes: Vec::new(), counts: PlanCounts { files: n, links: 0, empty, ..Default::default() }, warnings: Vec::new() }
    }

    /// §15.3: on: every object with a valid header that isn't `reviewed` yet gets `put-review`; off: every one with a
    /// `review` entry gets `remove-key`. Nothing when the type already has the state (FR-TYP-12 AC-11).
    pub(super) fn plan_review_switch(&self, id: JobId, run: &mut Run, r#type: &str, on: bool) -> JobPlan {
        let host = self.host();
        let mut files = Vec::new();
        if host.reviews(r#type) != on {
            let mut objects = host.objects_of(r#type);
            objects.sort();
            for p in objects.into_iter().map(|p| nfc(&p)) {
                if p.starts_with("_templates/") || p.starts_with(".trash/") {
                    continue;
                }
                let (bytes, version) = match host.read(&p) {
                    Ok(x) => x,
                    Err(ReadError::Missing) => continue,
                    // Its state stays unknown, so it is listed: an online-only file above all (NFR-REL-02).
                    Err(e) => {
                        run.skip(&p, read_reason(&e));
                        continue;
                    }
                };
                let Some(Value::Object(attrs)) = extract(&bytes, &stem_of(&p)).attributes else { continue };
                let op = match (on, attrs.get("review")) {
                    (true, v) if review_state(v) != Some("reviewed") => review_op(true),
                    (false, Some(_)) => review_op(false),
                    _ => continue,
                };
                files.push(PlannedFile { path: p, version, ops: vec![op] });
            }
            for p in host.online_only_of(r#type) {
                run.skip(&p, SkipReason::Placeholder);
            }
        }
        let tp = type_path(r#type);
        run.type_base = host.read(&tp).ok().map(|(_, v)| (tp, v));
        let n = files.len();
        JobPlan { job: id, kind: JobKind::ReviewSwitch, files, renames: Vec::new(), creates: Vec::new(), trashes: Vec::new(), counts: PlanCounts { files: n, links: 0, skipped: run.skipped.len(), ..Default::default() }, warnings: Vec::new() }
    }

    /// The objects that came or became readable while the dialog was open follow the switch too. A planned object keeps the
    /// version it was planned at, so a change since is still found (AC-9), and so does the type file.
    pub(super) fn replan_review_switch(&self, run: &mut Run, plan: &mut JobPlan, r#type: &str, on: bool) {
        let base = run.type_base.take();
        run.skipped.clear();
        let now = self.plan_review_switch(run.id, run, r#type, on);
        run.type_base = base;
        let planned: std::collections::BTreeSet<String> = plan.files.iter().map(|f| f.path.clone()).collect();
        run.skipped.retain(|k| !planned.contains(&k.path));
        plan.files.extend(now.files.into_iter().filter(|f| !planned.contains(&f.path)));
        plan.files.sort_by(|a, b| a.path.cmp(&b.path));
        plan.counts.files = plan.files.len();
        plan.counts.skipped = run.skipped.len();
    }

    pub(super) fn write_review_switch(&self, run: &mut Run, plan: &JobPlan, r#type: &str, on: bool) -> Result<bool, String> {
        if plan.files.is_empty() && self.host().reviews(r#type) == on {
            return Ok(true); // FR-TYP-12 AC-11
        }
        self.write_then_type_file(run, plan, r#type, |host, base| host.set_review(r#type, on, base))
    }

    /// §16.3 (D-3464): every Quick Note and Daily Note, of a type whose review is on, with valid UTF-8 and frontmatter
    /// and no valid `review` state gets `put-review { value: "unreviewed" }`. Other types are never planned.
    pub(super) fn plan_review_backfill(&self, id: JobId, run: &mut Run) -> JobPlan {
        let host = self.host();
        let mut files = Vec::new();
        for r#type in ["quick-note", "daily-note"] {
            if !host.reviews(r#type) {
                continue;
            }
            let mut objects = host.objects_of(r#type);
            objects.sort();
            for p in objects.into_iter().map(|p| nfc(&p)) {
                if p.starts_with("_templates/") || p.starts_with(".trash/") {
                    continue;
                }
                let (bytes, version) = match host.read(&p) {
                    Ok(x) => x,
                    Err(ReadError::Missing) => continue,
                    Err(e) => {
                        run.skip(&p, read_reason(&e));
                        continue;
                    }
                };
                if std::str::from_utf8(&bytes).is_err() {
                    continue;
                }
                let Some(Value::Object(attrs)) = extract(&bytes, &stem_of(&p)).attributes else { continue };
                if review_state(attrs.get("review")).is_some() {
                    continue;
                }
                files.push(PlannedFile { path: p, version, ops: vec![TextOp::PutReview { value: "unreviewed".into() }] });
            }
            for p in host.online_only_of(r#type) {
                run.skip(&p, SkipReason::Placeholder);
            }
        }
        let n = files.len();
        JobPlan { job: id, kind: JobKind::ReviewBackfill, files, renames: Vec::new(), creates: Vec::new(), trashes: Vec::new(), counts: PlanCounts { files: n, links: 0, skipped: run.skipped.len(), ..Default::default() }, warnings: Vec::new() }
    }

    /// §16.3: each file once (through its editor when open, D-386); no undo rows, no type file.
    pub(super) fn write_review_backfill(&self, run: &mut Run, plan: &JobPlan) {
        for (i, f) in plan.files.iter().enumerate() {
            self.write_one(run, f);
            self.step(run.id, i + 1);
        }
    }

    pub(super) fn write_value_remove(&self, run: &mut Run, plan: &JobPlan, r#type: &str, key_: &str) -> Result<bool, String> {
        self.write_then_type_file(run, plan, r#type, |host, base| host.remove_property(r#type, key_, base))
    }

    /// §14.9.2, §14.9.4: each object (through its editor when open, D-386), then the type file last (skipped objects
    /// too, FR-TYP-04 AC-9). Cancel between files reverses what was written (board D3) and never writes the type file.
    fn write_then_type_file(&self, run: &mut Run, plan: &JobPlan, r#type: &str, write: impl FnOnce(&dyn Host, Option<&crate::FileVersion>) -> Result<crate::FileVersion, WriteError>) -> Result<bool, String> {
        let host = self.host();
        for (i, f) in plan.files.iter().enumerate() {
            if self.cancelled(run.id) {
                self.reverse_rows(run);
                return Ok(false);
            }
            self.write_one(run, f);
            self.keep_typed_text(run, f);
            self.step(run.id, i + 1);
        }
        if self.cancelled(run.id) {
            self.reverse_rows(run);
            return Ok(false);
        }
        // D-858: a planned note whose `remove-key` changed nothing kept an entry an alias uses: skipped and listed.
        for p in std::mem::take(&mut run.unchanged) {
            run.skip(&p, SkipReason::ReadOnly);
        }
        // §14.9.4: every row is a byte row, undone and redone directly (base-checked), also for a note written through its
        // editor or opened after the job (QA 4E-2 M1): the reverse of `remove-key` is not an op.
        for w in run.undo.files.iter_mut() {
            w.via_op = false;
            w.direct = true;
        }
        // D-857: a type file that can't be written (changed or gone since planning) reverses the job: vault as before.
        // FR-TYP-04 AC-12: a system type may have no file; it is created, and Undo writes the built-in text.
        let (tp, base) = match run.type_base.clone() {
            Some((tp, v)) => (tp, Some(v)),
            None => (type_path(r#type), None),
        };
        let built_in = || tegg_schema::builtin(&nfc(r#type)).map(|t| (t.as_bytes().to_vec(), tegg_vault::FileVersion::of(t.as_bytes())));
        let pre = match (host.read(&tp), built_in()) {
            (Ok(x), _) => x,
            (Err(crate::host::ReadError::Missing), Some(x)) if base.is_none() => x,
            (Err(e), _) => {
                self.reverse_rows(run);
                return Err(format!("{tp}: {e:?}"));
            }
        };
        match write(host.as_ref(), base.as_ref()) {
            Ok(post_v) => {
                let post = host.read(&tp).map(|(b, _)| b).unwrap_or_default();
                run.written.push(tp.clone());
                run.undo.files.push(Written { before: tp.clone(), after: tp, pre: pre.0, pre_v: pre.1, post, post_v, via_op: false, direct: false, trashed: None });
                Ok(true)
            }
            Err(e) => {
                self.reverse_rows(run);
                Err(format!("{tp}: {}", reason_text(&e)))
            }
        }
    }

    /// A note saved through its editor also holds what the user typed since the last save: the row's `pre` becomes the
    /// saved text with only the job's entry taken back, so no undo or cancel drops that text (NFR-REL-02).
    fn keep_typed_text(&self, run: &mut Run, f: &PlannedFile) {
        let Some(w) = run.undo.files.last_mut().filter(|w| w.via_op && nfc(&w.after) == nfc(&f.path)) else { return };
        let mid = match self.transform(&f.path, &w.pre, &f.ops) {
            Ok(crate::Transformed::Bytes(b, _)) => b,
            _ => w.pre.clone(),
        };
        let key = f.ops.iter().find_map(|o| match o {
            TextOp::RemoveKey { key } => Some(key.as_str()),
            TextOp::PutReview { .. } => Some("review"),
            _ => None,
        });
        if mid == w.post {
            return;
        }
        match key.and_then(|k| without_change(&w.pre, &mid, &w.post, k)) {
            Some(pre) => {
                w.pre_v = tegg_vault::FileVersion::of(&pre);
                w.pre = pre;
            }
            // Can't be taken back: the note stays as saved. A base no file has makes Undo and Cancel list it as skipped.
            None => w.post_v = tegg_vault::FileVersion { size: u64::MAX, ..w.post_v.clone() },
        }
    }

    /// Cancel during `writing` (§14.9.4): every row written so far, newest first, back to its pre-job state where the file
    /// is still what the job left (else left alone and listed `changed`); nothing then counts as written.
    pub(super) fn reverse_rows(&self, run: &mut Run) {
        let host = self.host();
        let rows = std::mem::take(&mut run.undo.files);
        for w in rows.iter().rev() {
            let r = if let Some(trashed) = w.trashed.as_ref() {
                host.untrash(trashed, &w.before)
            } else {
                host.write(&w.after, &w.pre, &w.post_v).map(|_| ())
            };
            if r.is_err() {
                run.skip(&w.before, SkipReason::Changed);
            }
        }
        run.written.clear();
        run.moved = Default::default();
    }

    /// §14.9.3: the objects (FR-TYP-05 AC-2) in path order, then the templates folder and the type file (`trashes`, in
    /// write order; `files` carry the objects' versions for the base check). `counts.templates`: files under the folder.
    pub(super) fn plan_type_delete(&self, id: JobId, r#type: &str) -> JobPlan {
        let host = self.host();
        let mut objects: Vec<String> = host.objects_of(r#type).into_iter().map(|p| nfc(&p)).filter(|p| !p.starts_with("_templates/") && !p.starts_with(".trash/")).collect();
        objects.sort();
        objects.dedup();
        let files: Vec<PlannedFile> = objects.iter().filter_map(|p| host.version(p).map(|version| PlannedFile { path: p.clone(), version, ops: Vec::new() })).collect();
        let dir = templates_dir(host.as_ref(), r#type);
        let templates = host.template_paths().iter().filter(|p| nfc(p).starts_with(&format!("{dir}/"))).count();
        let mut trashes: Vec<String> = files.iter().map(|f| f.path.clone()).collect();
        if templates > 0 {
            trashes.push(dir);
        }
        trashes.push(type_path(r#type));
        let n = files.len();
        JobPlan { job: id, kind: JobKind::TypeDelete, files, renames: Vec::new(), creates: Vec::new(), trashes, counts: PlanCounts { files: n, links: 0, templates, ..Default::default() }, warnings: Vec::new() }
    }

    /// §14.9.3, §14.9.4: each object to the trash (base-checked, `AfterRead` right after the check, D-848), then, only
    /// when none was skipped (D-815), the templates folder and the type file last. Cancel between objects untrashes what
    /// was trashed and keeps the type. `Ok(false)`: cancelled.
    pub(super) fn write_type_delete(&self, run: &mut Run, plan: &JobPlan, r#type: &str) -> Result<bool, String> {
        let host = self.host();
        for (i, f) in plan.files.iter().enumerate() {
            if self.cancelled(run.id) {
                self.reverse_rows(run);
                return Ok(false);
            }
            if host.is_placeholder(&f.path) {
                run.skip(&f.path, SkipReason::Placeholder);
                continue;
            }
            if host.has_conflict(&f.path) {
                run.skip(&f.path, SkipReason::Changed);
                continue;
            }
            self.point(run.id, crate::JobPoint::AfterRead { path: f.path.clone() });
            if self.cancelled(run.id) {
                self.reverse_rows(run);
                return Ok(false);
            }
            match host.trash(&f.path, &f.version) {
                Ok(to) => self.trashed_row(run, &f.path, &to, f.version.clone()),
                Err(e) => run.skip(&f.path, write_reason(&e)),
            }
            self.step(run.id, i + 1);
        }
        if self.cancelled(run.id) {
            self.reverse_rows(run);
            return Ok(false);
        }
        if !run.skipped.is_empty() {
            run.kept_type = true; // D-815: the definition and templates stay
            return Ok(true);
        }
        // D-857: templates or a definition that can't be trashed reverse the job (the objects come back), then it fails.
        if let Err(e) = self.trash_type_files(run, plan, r#type) {
            self.reverse_rows(run);
            return Err(e);
        }
        host.types_changed();
        Ok(true)
    }

    /// The templates folder, then the type file (D-809: the definition last).
    fn trash_type_files(&self, run: &mut Run, plan: &JobPlan, r#type: &str) -> Result<(), String> {
        let host = self.host();
        if plan.counts.templates > 0 {
            let dir = templates_dir(host.as_ref(), r#type);
            if let Some(to) = host.trash_dir(&dir).map_err(|e| format!("{dir}: {}", reason_text(&e)))? {
                // A folder has no version of its own: its row is undone by moving it back as a whole.
                self.trashed_row(run, &dir, &to, crate::FileVersion { mtime_ns: 0, size: 0, hash: [0; 32] });
            }
        }
        let tp = type_path(r#type);
        let v = host.version(&tp).ok_or_else(|| format!("{tp}: missing"))?;
        let to = host.trash(&tp, &v).map_err(|e| format!("{tp}: {}", reason_text(&e)))?;
        self.trashed_row(run, &tp, &to, v);
        Ok(())
    }

    fn trashed_row(&self, run: &mut Run, from: &str, to: &str, v: crate::FileVersion) {
        run.written.push(from.to_string());
        run.moved.trashes.push((from.to_string(), to.to_string()));
        run.undo.files.push(Written { before: from.to_string(), after: to.to_string(), pre: Vec::new(), pre_v: v.clone(), post: Vec::new(), post_v: v, via_op: false, direct: false, trashed: Some(to.to_string()) });
    }

    /// §14.9.4: undo of a type delete moves the type file and templates back first, then the objects (newest row
    /// first); a path that exists again is skipped `taken` (D-849). Redo trashes them again in the job's order.
    pub(super) fn write_trash_rows(&self, run: &mut Run, rows: &[Written], undo: bool) {
        let host = self.host();
        let mut types = false;
        let order: Vec<&Written> = if undo { rows.iter().rev().collect() } else { rows.iter().collect() };
        let is_def = |w: &Written| w.before.starts_with(".tegg/types/") || w.before.starts_with("_templates/");
        for (i, w) in order.into_iter().enumerate() {
            let trashed = w.trashed.clone().unwrap_or_else(|| w.after.clone());
            let is_type = w.before.starts_with(".tegg/types/");
            // D-815 on redo too (QA 4E-2 N5): an object it couldn't trash keeps the templates and the definition.
            if !undo && is_def(w) && !run.skipped.is_empty() {
                run.kept_type = true;
                continue;
            }
            if undo {
                match host.untrash(&trashed, &w.before) {
                    Ok(()) => {
                        run.written.push(w.before.clone());
                        run.undo.files.push(Written { trashed: Some(trashed.clone()), ..w.clone() });
                        types |= is_type;
                    }
                    Err(WriteError::NameTaken) => run.skip(&w.before, SkipReason::Taken),
                    Err(e) => run.skip(&w.before, write_reason(&e)),
                }
            } else {
                // QA 4E-2 m1: only the file the job trashed, with those bytes (not one that took its place since).
                let r = match host.version(&w.before) {
                    Some(v) if !v.same_content(&w.pre_v) => Err(WriteError::Changed),
                    Some(v) => host.trash(&w.before, &v).map(Some),
                    None => host.trash_dir(&w.before),
                };
                match r {
                    Ok(Some(to)) => {
                        run.written.push(w.before.clone());
                        run.undo.files.push(Written { after: to.clone(), trashed: Some(to), ..w.clone() });
                        types |= is_type;
                    }
                    Ok(None) => run.skip(&w.before, SkipReason::Missing),
                    Err(e) => run.skip(&w.before, write_reason(&e)),
                }
            }
            self.step(run.id, i + 1);
        }
        if types {
            host.types_changed();
        }
    }

    /// The backup label of a 4E-2 job (R99: `Delete property <Name>`, `Delete type <Name>`).
    pub(super) fn delete_label(&self, op: &JobOp) -> Value {
        let host = self.host();
        match op {
            JobOp::ValueRemove { r#type, key: k } => {
                let name = host.schema(r#type).into_iter().find(|p| nfc(&p.key) == nfc(k)).map(|p| p.name).unwrap_or_else(|| k.clone());
                json!({ "key": "backups.label.valueRemove", "args": { "name": name } })
            }
            JobOp::ReviewSwitch { r#type, on } => {
                let plural = host.type_names(r#type).map(|(_, p)| p).unwrap_or_else(|| r#type.clone());
                json!({ "key": if *on { "backups.label.reviewOn" } else { "backups.label.reviewOff" }, "args": { "plural": plural } })
            }
            JobOp::TypeDelete { r#type } => {
                let name = host.type_names(r#type).map(|(n, _)| n).unwrap_or_else(|| r#type.clone());
                json!({ "key": "backups.label.typeDelete", "args": { "name": name } })
            }
            // §16.3 (D-3477): `Give Quick Notes and Daily Notes a review state`.
            JobOp::ReviewBackfill => json!({ "key": "backups.label.reviewBackfill", "args": {} }),
            _ => Value::Null,
        }
    }
}

fn reason_text(e: &WriteError) -> String {
    match e {
        WriteError::Io(s) => s.clone(),
        other => format!("{:?}", write_reason(other)),
    }
}
