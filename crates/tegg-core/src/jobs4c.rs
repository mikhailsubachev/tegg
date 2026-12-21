//! ms4-jobs §2–§9: the core's side of the job engine. `CoreHost` gives `tegg-jobs` the vault, the index and the event
//! hub; the engine never edits Markdown (D-82) and the core never plans a job.

use std::collections::{BTreeMap, HashSet};
use std::path::{Path, PathBuf};
use std::sync::Arc;

use tegg_format::{extract, nfc, type_key};
use tegg_index::is_indexable;
use tegg_jobs::host::{Host, HostProperty, ReadError, WriteError, Wrote};
use tegg_jobs::{JobProgress, StandardTarget, TextOp};
use tegg_vault::{FileVersion, VaultError, WriteOutcome};

use crate::{lock, CoreEvent, LinkKind, Resolver, Shared};

pub(crate) struct CoreHost {
    pub(crate) shared: Arc<Shared>,
}

fn stem_of(path: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or(path);
    name.strip_suffix(".md").unwrap_or(name).to_string()
}

impl CoreHost {
    fn index_written(&self, path: &str, bytes: &[u8], v: &FileVersion) {
        if is_indexable(path) {
            let _ = lock(&self.shared.index).upsert(path, bytes, v);
        }
    }

    /// v1-import §9.4, §12.1: what follows a file an import created, replaced or removed, as for every job write: the
    /// index (a note is read back and indexed, or dropped when it is gone), the cache of non-note files, the type
    /// definitions when a type file changed (as other type-file writes do), then `vault:changed`.
    fn import_changed(&self, path: &str) {
        *lock(&self.shared.files) = None;
        if is_indexable(path) {
            match self.shared.vault.read(path) {
                Ok((bytes, v)) => {
                    let _ = lock(&self.shared.index).upsert(path, &bytes, &v);
                }
                Err(_) => {
                    let _ = lock(&self.shared.index).remove(path);
                }
            }
        }
        if path.starts_with(".tegg/") {
            self.shared.load_default_type();
            if path.starts_with(".tegg/types/") {
                self.shared.refresh_types();
            }
        }
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path.to_string()] });
    }
}

impl Host for CoreHost {
    fn read(&self, path: &str) -> Result<(Vec<u8>, FileVersion), ReadError> {
        if self.shared.vault.is_placeholder(path) {
            return Err(ReadError::Placeholder);
        }
        match self.shared.vault.read(path) {
            Ok(x) => Ok(x),
            Err(VaultError::Io(e)) if e.kind() == std::io::ErrorKind::NotFound => {
                Err(ReadError::Missing)
            }
            Err(e) => match self.shared.vault.version(path) {
                Ok(None) => Err(ReadError::Missing),
                _ => Err(ReadError::Io(format!("{e:?}"))),
            },
        }
    }

    fn version(&self, path: &str) -> Option<FileVersion> {
        self.shared.vault.version(path).ok().flatten()
    }

    fn indexed_version(&self, path: &str) -> Option<FileVersion> {
        lock(&self.shared.index).note_state(path).map(|s| s.version)
    }

    fn is_placeholder(&self, path: &str) -> bool {
        self.shared.vault.is_placeholder(path)
    }

    fn write(&self, path: &str, bytes: &[u8], base: &FileVersion) -> Result<Wrote, WriteError> {
        let path = nfc(path);
        if lock(&self.shared.not_utf8).contains(&path) {
            return Err(WriteError::Io("not UTF-8 (D-180)".into()));
        }
        match self.shared.vault.write(&path, bytes, Some(base)) {
            Ok(WriteOutcome::Written(v)) => {
                self.index_written(&path, bytes, &v);
                self.shared
                    .emit(CoreEvent::VaultChanged { paths: vec![path] });
                Ok(Wrote::Written(v))
            }
            Ok(WriteOutcome::Unchanged) => Ok(Wrote::Unchanged),
            Err(e) => Err(write_error(e)),
        }
    }

    fn rename(
        &self,
        from: &str,
        to: &str,
        bytes: &[u8],
        base: &FileVersion,
    ) -> Result<FileVersion, WriteError> {
        let (from, to) = (nfc(from), nfc(to));
        let v = self
            .shared
            .vault
            .rename_with(&from, &to, bytes, base)
            .map_err(write_error)?;
        {
            let mut index = lock(&self.shared.index);
            let _ = index.remove(&from);
            if is_indexable(&to) {
                let _ = index.upsert(&to, bytes, &v);
            }
        }
        {
            let mut r = lock(&self.shared.recency);
            if let Some(t) = r.0.remove(&from) {
                r.0.insert(to.clone(), t);
                r.1 = true;
            }
        }
        self.shared.emit(CoreEvent::VaultChanged {
            paths: vec![from, to],
        });
        Ok(v)
    }

    fn note_paths(&self) -> Vec<String> {
        self.shared
            .vault
            .list_files()
            .unwrap_or_default()
            .into_iter()
            .filter(|p| p.ends_with(".md") && !p.split('/').any(|c| c.starts_with('.')))
            .map(|p| nfc(&p))
            .collect()
    }

    fn linking(&self, path: &str) -> Vec<String> {
        let path = nfc(path);
        let mut out: HashSet<String> = lock(&self.shared.index)
            .backlinks(&path)
            .into_iter()
            .collect();
        // Templates aren't indexed, but their links are rewritten too (D-391).
        let templates: Vec<String> = self
            .note_paths()
            .into_iter()
            .filter(|p| p.starts_with("_templates/"))
            .collect();
        if !templates.is_empty() {
            let objs = lock(&self.shared.index).objects();
            let resolver = Resolver::new(&objs, &self.shared);
            for t in templates {
                let Ok((bytes, _)) = self.shared.vault.read(&t) else {
                    continue;
                };
                let targets: Vec<String> = extract(&bytes, &stem_of(&t))
                    .links
                    .into_iter()
                    .map(|l| l.target)
                    .collect();
                if resolver
                    .resolve(&t, &targets)
                    .iter()
                    .any(|r| r.path.as_deref().map(nfc).as_deref() == Some(path.as_str()))
                {
                    out.insert(t);
                }
            }
        }
        out.remove(&path);
        let mut v: Vec<String> = out.into_iter().collect();
        v.sort();
        v
    }

    fn free_stem(&self, folder: &str, stem: &str) -> String {
        crate::links4a::free_stem_in(&self.shared, folder, stem)
    }

    fn free_stem_avoiding(&self, folder: &str, stem: &str, reserved: &std::collections::BTreeSet<String>) -> String {
        crate::links4a::free_stem_avoiding(&self.shared, folder, stem, reserved)
    }

    fn renamable(&self, path: &str) -> bool {
        let path = nfc(path);
        if lock(&self.shared.not_utf8).contains(&path) {
            return false;
        }
        lock(&self.shared.index).daily_date_of(&path).is_none()
    }

    fn vault_files(&self) -> Vec<String> {
        self.shared
            .vault
            .list_files()
            .unwrap_or_default()
            .into_iter()
            .filter(|p| !p.ends_with(".md") && !p.ends_with(".tegg-tmp") && !p.split('/').any(|c| c.starts_with('.')))
            .map(|p| nfc(&p))
            .collect()
    }

    fn backup_files(&self) -> Vec<String> {
        self.shared
            .vault
            .list_files()
            .unwrap_or_default()
            .into_iter()
            .map(|p| nfc(&p))
            .filter(|p| {
                !p.ends_with(".tegg-tmp") && (p.ends_with(".md") || p.starts_with(".tegg/"))
            })
            .collect()
    }

    fn app_dir(&self) -> PathBuf {
        let local = self.shared.vault.local_dir();
        local
            .parent()
            .and_then(|p| p.parent())
            .map(PathBuf::from)
            .unwrap_or(local)
    }

    fn vault_key(&self) -> String {
        self.shared
            .vault
            .local_dir()
            .file_name()
            .map(|n| n.to_string_lossy().into_owned())
            .unwrap_or_else(|| "vault".into())
    }

    fn now(&self) -> String {
        let clock = *crate::lock(&self.shared.clock);
        if let Some(now) = clock {
            return now();
        }
        chrono::Local::now()
            .format("%Y-%m-%dT%H:%M:%S%:z")
            .to_string()
    }

    fn progress(&self, p: JobProgress) {
        self.shared.emit(CoreEvent::JobProgress(p));
    }

    fn transform_request(
        &self,
        request: u64,
        source: &str,
        text: &str,
        ops: &[TextOp],
        live: bool,
    ) {
        self.shared.emit(CoreEvent::JobTransform {
            request,
            source: source.to_string(),
            text: text.to_string(),
            ops: ops.to_vec(),
            live,
        });
    }

    fn local_write(&self, path: &Path, bytes: &[u8]) -> std::io::Result<()> {
        tegg_vault::write_local_file(path, bytes)
    }

    fn local_read(&self, path: &Path) -> Option<Vec<u8>> {
        tegg_vault::read_local_file(path)
    }

    fn local_remove(&self, path: &Path) {
        let _ = tegg_vault::remove_local_path(path);
    }

    fn local_list(&self, dir: &Path) -> Vec<PathBuf> {
        tegg_vault::list_local_dir(dir)
    }

    // ---------------------------------------------------------------- 4D-lite (ms4-tags §4.3)

    fn template_paths(&self) -> Vec<String> {
        self.note_paths().into_iter().filter(|p| p.starts_with("_templates/")).collect()
    }

    fn trash(&self, path: &str, base: &FileVersion) -> Result<String, WriteError> {
        let path = nfc(path);
        let to = self.shared.vault.trash_checked(&path, base).map_err(write_error)?;
        let _ = lock(&self.shared.index).remove(&path);
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path, to.clone()] });
        Ok(to)
    }

    fn untrash(&self, trashed: &str, to: &str) -> Result<(), WriteError> {
        let (trashed, to) = (nfc(trashed), nfc(to));
        // A file or a folder there (a templates folder made again, QA 4E-2 m7) is taken: a folder can't be read, so its
        // `version` is an error; no walk of the vault (QA 4E-2 N1).
        if !matches!(self.shared.vault.version(&to), Ok(None)) {
            return Err(WriteError::NameTaken);
        }
        self.shared.vault.move_back(&trashed, &to).map_err(write_error)?;
        self.shared.vault.prune_trash(&trashed);
        if let Ok((bytes, v)) = self.shared.vault.read(&to) {
            self.index_written(&to, &bytes, &v);
        } else {
            // A folder (a type's templates): each file under it.
            for f in self.shared.vault.list_files().unwrap_or_default().into_iter().map(|p| nfc(&p)).filter(|p| p.starts_with(&format!("{to}/"))) {
                if let Ok((bytes, v)) = self.shared.vault.read(&f) {
                    self.index_written(&f, &bytes, &v);
                }
            }
        }
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![trashed, to] });
        Ok(())
    }

    fn create(&self, path: &str, bytes: &[u8]) -> Result<FileVersion, WriteError> {
        let path = nfc(path);
        let v = self.shared.vault.create_exact(&path, bytes).map_err(write_error)?;
        self.index_written(&path, bytes, &v);
        self.shared.emit(CoreEvent::VaultChanged { paths: vec![path] });
        Ok(v)
    }

    fn tag_folder(&self) -> String {
        crate::tags4d::tag_folder_of(&self.shared)
    }

    fn tags(&self) -> Vec<tegg_jobs::host::HostTag> {
        crate::tags4d::host_tags(&self.shared)
    }

    fn vault_name(&self) -> String {
        self.shared.vault.root().file_name().map(|n| nfc(&n.to_string_lossy())).unwrap_or_default()
    }

    // ---------------------------------------------------------------- 4E-1 (ms4-jobs §14.5)

    fn type_folder(&self, r#type: &str) -> Option<String> {
        let k = type_key(r#type);
        self.shared.read_types().into_iter().find(|t| t.key == k && !t.invalid).map(|t| nfc(t.folder.trim_matches('/')))
    }

    fn defined_types(&self) -> Vec<String> {
        self.shared.read_types().into_iter().filter(|t| !t.invalid).map(|t| t.key).collect()
    }

    fn objects_of(&self, r#type: &str) -> Vec<String> {
        // D-811: only objects whose `type` is written (an untyped file is Page by FR-TYP-10 and never moved).
        let k = type_key(r#type);
        lock(&self.shared.index).objects().into_iter().filter(|o| o.r#type == k && o.type_raw.is_some()).map(|o| nfc(&o.path)).collect()
    }

    fn online_only_of(&self, r#type: &str) -> Vec<String> {
        let Some(folder) = self.type_folder(r#type).filter(|f| !f.is_empty()) else { return Vec::new() };
        let under = format!("{folder}/").to_lowercase();
        let known: std::collections::BTreeSet<String> = lock(&self.shared.index).objects().into_iter().map(|o| nfc(&o.path)).collect();
        let files = self.shared.vault.list_files().unwrap_or_default();
        files
            .iter()
            .filter(|p| nfc(p).to_lowercase().starts_with(&under) && self.shared.vault.is_placeholder(p))
            .filter_map(|p| tegg_vault::placeholder_note(p).map(|n| nfc(&n)))
            .filter(|p| !known.contains(p))
            .collect()
    }

    fn schema(&self, r#type: &str) -> Vec<HostProperty> {
        let k = type_key(r#type);
        let defs = self.shared.type_defs();
        defs.get(&k)
            .map(|d| {
                tegg_schema::effective_attributes(d)
                    .iter()
                    .map(|a| HostProperty { key: a.key.clone(), name: a.name.clone(), kind: a.r#type.as_str().to_string(), to: a.to.clone().unwrap_or_default(), built_in: a.built_in })
                    .collect()
            })
            .unwrap_or_default()
    }

    fn has_conflict(&self, path: &str) -> bool {
        self.conflicted().contains(&nfc(path))
    }

    fn conflicted(&self) -> std::collections::BTreeSet<String> {
        let all = lock(&self.shared.index).conflicts();
        all.iter().flat_map(|c| c.others.iter().chain([&c.primary])).map(|p| nfc(p)).collect()
    }

    fn standard_targets(&self, notes: &[(String, Vec<String>)]) -> Vec<BTreeMap<String, Option<StandardTarget>>> {
        let objs = lock(&self.shared.index).objects();
        let resolver = Resolver::new(&objs, &self.shared);
        let files = self.shared.file_cache();
        notes
            .iter()
            .map(|(from, targets)| {
                let found = resolver.resolve(from, targets).into_iter().zip(targets).map(|(t, written)| {
                    let t = match t.kind {
                        LinkKind::Unresolved => crate::trash6a::resolve_more(&files, &objs, &self.shared, from, &t.target).map_or(t, |(t, _)| t),
                        _ => t,
                    };
                    (nfc(written), crate::convert::standard_target(&self.shared, written, t))
                });
                found.collect()
            })
            .collect()
    }

    fn convert_answered(&self) {
        crate::convert::set_answered(&self.shared);
    }

    fn review_backfill_done(&self) {
        crate::review_backfill::set_done(&self.shared);
    }

    fn local_exempt(&self) -> Vec<String> {
        self.exempt_list("ids")
    }

    fn set_local_exempt(&self, ids: &[String]) {
        self.set_exempt_list("ids", ids);
    }

    fn local_exempt_paths(&self) -> Vec<String> {
        self.exempt_list("paths")
    }

    fn set_local_exempt_paths(&self, paths: &[String]) {
        self.set_exempt_list("paths", paths);
    }

    fn type_names(&self, r#type: &str) -> Option<(String, String)> {
        let k = type_key(r#type);
        self.shared.read_types().into_iter().find(|t| t.key == k).map(|t| (t.name, t.plural))
    }

    fn new_id(&self) -> String {
        crate::media6a::ulid(std::time::SystemTime::now())
    }

    fn type_of(&self, path: &str) -> Option<String> {
        let o = lock(&self.shared.index).object(&nfc(path))?;
        o.type_raw.is_some().then_some(o.r#type)
    }

    fn write_type_folder(&self, r#type: &str, folder: &str) -> Result<Option<String>, String> {
        crate::types3d::write_folder(&self.shared, r#type, folder).map_err(|e| format!("{e:?}"))
    }

    fn trash_dir(&self, dir: &str) -> Result<Option<String>, WriteError> {
        let dir = nfc(dir.trim_matches('/'));
        match self.shared.vault.trash_dir(&dir) {
            Ok(moved) => {
                // One rename of the folder (tegg-vault): `.trash/<dir>`, or with a ` (n)` suffix, before its files' paths.
                let base = format!(".trash/{dir}");
                let to = moved.first().and_then(|f| f.strip_prefix(&base).and_then(|r| r.find('/')).map(|i| f[..base.len() + i].to_string())).unwrap_or(base);
                self.shared.emit(CoreEvent::VaultChanged { paths: vec![dir, to.clone()] });
                Ok(Some(to))
            }
            Err(VaultError::NotFound) => Ok(None),
            Err(e) => Err(write_error(e)),
        }
    }

    fn is_system_type(&self, r#type: &str) -> bool {
        tegg_schema::SYSTEM_KEYS.contains(&nfc(r#type).as_str())
    }

    fn types_changed(&self) {
        self.shared.refresh_types();
        self.shared.load_default_type();
    }

    fn remove_property(&self, r#type: &str, key: &str, base: Option<&FileVersion>) -> Result<FileVersion, WriteError> {
        crate::types3d::patch_type_file(&self.shared, r#type, tegg_schema::TypeOp::RemoveAttribute(nfc(key)), base).map_err(type_file_error)
    }

    fn set_review(&self, r#type: &str, on: bool, base: Option<&FileVersion>) -> Result<FileVersion, WriteError> {
        crate::types3d::patch_type_file(&self.shared, r#type, tegg_schema::TypeOp::SetReview(on), base).map_err(type_file_error)
    }

    fn reviews(&self, r#type: &str) -> bool {
        let k = type_key(r#type);
        self.shared.read_types().into_iter().any(|t| t.key == k && t.def.review != tegg_schema::Review::Off)
    }

    // ---------------------------------------------------------------- slice Q (v1-queries §1.8)

    fn query_files(&self) -> Vec<String> {
        self.shared.vault.list_dir(crate::queries_q::QUERIES_DIR).unwrap_or_default().into_iter().filter(|p| crate::queries_q::is_query_path(p)).collect()
    }

    fn type_files(&self) -> Vec<String> {
        let mut v: Vec<String> = self.shared.vault.list_dir(".tegg/types").unwrap_or_default().into_iter().map(|p| nfc(&p)).filter(|p| p.ends_with(".yml")).collect();
        v.sort();
        v
    }

    fn fence_lane_order_paths(&self, from_path: &str) -> Vec<String> {
        crate::queries_q::QCore { shared: &self.shared }.fence_lane_order_paths(from_path)
    }

    fn query_usage_paths(&self, name: &str) -> Vec<String> {
        crate::queries_q::QCore { shared: &self.shared }.query_usage_paths(name)
    }

    fn patch_queries(&self, patches: &[tegg_jobs::host::QueryPatch]) -> Vec<(String, Result<Option<tegg_jobs::host::FileWrite>, WriteError>)> {
        crate::queries_q::QCore { shared: &self.shared }.patch_query_files(patches)
    }

    fn query_rename_plan(&self, name: &str, title: &str) -> Result<tegg_jobs::host::QueryRenamePlan, tegg_jobs::JobError> {
        use crate::queries_q::QueryError;
        let q = crate::queries_q::QCore { shared: &self.shared };
        q.query_rename_plan(name, title).map_err(|e| match e {
            QueryError::NotFound => tegg_jobs::JobError::NotFound,
            QueryError::NewerVersion | QueryError::Unreadable => tegg_jobs::JobError::QueryUnreadable,
            QueryError::NameTaken => tegg_jobs::JobError::QueryExists { name: q.query_name_taken_by(title, name).unwrap_or_default() },
            QueryError::EmptyName => tegg_jobs::JobError::InvalidName { error: "empty".into(), char: None },
            QueryError::NothingToDo => tegg_jobs::JobError::NothingToDo,
            QueryError::Limit => tegg_jobs::JobError::Core("Limit".into()),
            QueryError::IndexNotReady => tegg_jobs::JobError::IndexNotReady,
        })
    }

    // ---------------------------------------------------------------- slice I1 (v1-import §12.1)

    /// Outside the vault lock: an attachment's copy never holds the owner's saves (§9.4, FR-UX-07 AC-15).
    fn stage_new(&self, path: &str, tag: &str, src: &mut dyn std::io::Read) -> Result<tegg_vault::Staged, WriteError> {
        self.shared.vault.stage_new(path, tag, src).map_err(write_error)
    }

    /// Under the vault lock for the name check and the rename only; then the index and `vault:changed`.
    fn commit_new(&self, staged: tegg_vault::Staged) -> Result<FileVersion, WriteError> {
        let path = staged.path.clone();
        let v = self.shared.vault.commit_new(staged).map_err(write_error)?;
        self.import_changed(&path);
        Ok(v)
    }

    fn discard_staged(&self, staged: tegg_vault::Staged) {
        self.shared.vault.discard_staged(staged);
    }

    fn file_id(&self, path: &str) -> Option<u64> {
        self.shared.vault.file_id(path).ok().flatten()
    }

    fn write_hooked(&self, path: &str, bytes: &[u8], base: &FileVersion, before_rename: &dyn Fn() -> std::io::Result<()>) -> Result<Wrote, WriteError> {
        let path = nfc(path);
        match self.shared.vault.write_with(&path, bytes, Some(base), before_rename) {
            Ok(WriteOutcome::Written(v)) => {
                self.import_changed(&path);
                Ok(Wrote::Written(v))
            }
            Ok(WriteOutcome::Unchanged) => Ok(Wrote::Unchanged),
            Err(e) => Err(write_error(e)),
        }
    }

    /// The checked delete of a file the run created (`Vault::discard_checked`): never a move to `.trash/`.
    fn discard(&self, path: &str, base: &FileVersion) -> Result<(), WriteError> {
        let path = nfc(path);
        self.shared.vault.discard_checked(&path, base).map_err(write_error)?;
        self.import_changed(&path);
        Ok(())
    }

    fn remove_temp(&self, path: &str, tag: Option<&str>) {
        let _ = self.shared.vault.remove_temp(path, tag);
    }

    fn remove_empty_dir(&self, dir: &str) -> bool {
        self.shared.vault.remove_empty_dir(dir)
    }

    fn local_append(&self, path: &Path, line: &[u8]) -> std::io::Result<()> {
        tegg_vault::append_local_file(path, line)
    }

    fn dir_exists(&self, dir: &str) -> bool {
        self.shared.vault.dir_exists(dir)
    }

    fn create_dir(&self, dir: &str) -> Result<(), WriteError> {
        self.shared.vault.create_dir(dir).map_err(write_error)
    }

    fn all_files(&self) -> Vec<String> {
        self.shared.vault.list_files().unwrap_or_default().into_iter().map(|p| nfc(&p)).collect()
    }

    /// v1-pinned §1.6: `pinned::read` + `pinned::patch_text`, written against the version just read (a conflict is the
    /// job's `changed` skip). Never creates the file; an unreadable, newer or unpatchable file is left alone.
    fn patch_pins(&self, patches: &[tegg_jobs::host::PinPatch]) -> Result<Option<tegg_jobs::host::PinsWrite>, WriteError> {
        use crate::pinned::{self, PINNED_YML};
        let (pre, pre_v) = match self.shared.vault.read(PINNED_YML) {
            Ok(x) => x,
            Err(VaultError::NotFound) => return Ok(None),
            Err(VaultError::Io(e)) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(write_error(e)),
        };
        let Ok(text) = std::str::from_utf8(&pre) else { return Ok(None) };
        let Some(post) = pinned::patch_text(text, &pinned::read(&pre), patches) else { return Ok(None) };
        match self.shared.vault.write(PINNED_YML, post.as_bytes(), Some(&pre_v)) {
            Ok(WriteOutcome::Written(post_v)) => {
                self.shared.emit(CoreEvent::VaultChanged { paths: vec![PINNED_YML.to_string()] });
                Ok(Some(tegg_jobs::host::PinsWrite { pre, pre_v, post: post.into_bytes(), post_v }))
            }
            Ok(WriteOutcome::Unchanged) => Ok(None),
            Err(e) => Err(write_error(e)),
        }
    }
}

impl CoreHost {
    /// ms4-jobs §14.6: `<Application Support>/Tegg/jobs/<vault-key>/tidy-exempt.json`.
    fn exempt_path(&self) -> PathBuf {
        self.app_dir().join("jobs").join(self.vault_key()).join("tidy-exempt.json")
    }

    fn exempt_file(&self) -> serde_json::Value {
        tegg_vault::read_local_file(&self.exempt_path()).and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or(serde_json::Value::Null)
    }

    /// `ids` (D-812) or `paths` (D-839) of the exemption file.
    fn exempt_list(&self, field: &str) -> Vec<String> {
        self.exempt_file()[field].as_array().map(|a| a.iter().filter_map(|x| x.as_str().map(str::to_string)).collect()).unwrap_or_default()
    }

    fn set_exempt_list(&self, field: &str, items: &[String]) {
        let cur = self.exempt_file();
        if items.is_empty() && cur.is_null() {
            return;
        }
        let other = if field == "ids" { "paths" } else { "ids" };
        let mut v = serde_json::json!({ "version": 1, "ids": [], "paths": [] });
        v[other] = cur[other].clone();
        if v[other].is_null() {
            v[other] = serde_json::json!([]);
        }
        v[field] = serde_json::json!(items);
        let _ = tegg_vault::write_local_file(&self.exempt_path(), v.to_string().as_bytes());
    }
}

fn write_error(e: VaultError) -> WriteError {
    match e {
        VaultError::Conflict { .. } => WriteError::Changed,
        VaultError::Gone => WriteError::Missing,
        VaultError::NameTaken => WriteError::NameTaken,
        VaultError::NotFound => WriteError::Missing,
        other => WriteError::Io(format!("{other:?}")),
    }
}

fn type_file_error(e: crate::CoreError) -> WriteError {
    match e {
        crate::CoreError::Vault(VaultError::Conflict { .. }) => WriteError::Changed,
        crate::CoreError::Vault(VaultError::Gone) | crate::CoreError::Vault(VaultError::NotFound) => WriteError::Missing,
        other => WriteError::Io(format!("{other:?}")),
    }
}
