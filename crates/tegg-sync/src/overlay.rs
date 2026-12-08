//! §5.10: `SyncedFs`, the `VaultFs` that lists Drive-only files as placeholders (D-2712, D-2713). It wraps the vault's
//! `LocalFs`; the engine keeps its set of Drive-only files (path → size) up to date after each run and fetch.

use std::collections::{BTreeMap, BTreeSet};
use std::io;
use std::sync::{Arc, Mutex};

use tegg_vault::{fold_name, FileVersion, FsEntry, LocalFs, VaultFs};

pub struct SyncedFs {
    inner: LocalFs,
    remote: Arc<Mutex<BTreeMap<String, u64>>>,
}

impl SyncedFs {
    /// Made by `Engine::overlay`, which shares its set of Drive-only files with it.
    pub(crate) fn new(inner: LocalFs, remote: Arc<Mutex<BTreeMap<String, u64>>>) -> SyncedFs {
        SyncedFs { inner, remote }
    }

    fn remote(&self) -> BTreeMap<String, u64> {
        self.remote.lock().map(|g| g.clone()).unwrap_or_else(|e| e.into_inner().clone())
    }

    /// The size of a Drive-only file at `path` (key-compared) that isn't on disk.
    fn placeholder(&self, path: &str) -> Option<u64> {
        let k = fold_name(path.trim_matches('/'));
        let set = self.remote();
        let size = set.iter().find(|(p, _)| fold_name(p) == k).map(|(_, s)| *s)?;
        match self.inner.stat(path) {
            Ok(Some(_)) => None,
            _ => Some(size),
        }
    }

    /// Adds the Drive-only files (and their folders) under `dir` (`None`: everywhere) that the listing lacks.
    fn add(&self, mut out: Vec<FsEntry>, dir: Option<&str>) -> Vec<FsEntry> {
        let set = self.remote();
        if set.is_empty() {
            return out;
        }
        let mut have: BTreeSet<String> = out.iter().map(|e| match e {
            FsEntry::File { path } | FsEntry::Dir { path } => fold_name(path),
        }).collect();
        for p in set.keys() {
            let parts: Vec<&str> = p.split('/').collect();
            match dir {
                None => {
                    for i in 1..parts.len() {
                        let d = parts[..i].join("/");
                        if have.insert(fold_name(&d)) {
                            out.push(FsEntry::Dir { path: d });
                        }
                    }
                    if have.insert(fold_name(p)) {
                        out.push(FsEntry::File { path: p.clone() });
                    }
                }
                Some(dir) => {
                    let dir = dir.trim_matches('/');
                    let rest = if dir.is_empty() { Some(p.as_str()) } else { p.strip_prefix(&format!("{dir}/")) };
                    let Some(rest) = rest else { continue };
                    let (entry, is_dir) = match rest.split_once('/') {
                        Some((first, _)) => (if dir.is_empty() { first.to_string() } else { format!("{dir}/{first}") }, true),
                        None => (p.clone(), false),
                    };
                    if have.insert(fold_name(&entry)) {
                        out.push(if is_dir { FsEntry::Dir { path: entry } } else { FsEntry::File { path: entry } });
                    }
                }
            }
        }
        out
    }
}

impl VaultFs for SyncedFs {
    fn list(&self) -> io::Result<Vec<FsEntry>> {
        Ok(self.add(self.inner.list()?, None))
    }
    fn list_dir(&self, dir: &str) -> io::Result<Vec<FsEntry>> {
        Ok(self.add(self.inner.list_dir(dir)?, Some(dir)))
    }
    fn read(&self, path: &str) -> io::Result<(Vec<u8>, FileVersion)> {
        if self.placeholder(path).is_some() {
            return Err(io::Error::new(io::ErrorKind::NotFound, format!("{path}: only on Google Drive")));
        }
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> io::Result<Option<FileVersion>> {
        if self.placeholder(path).is_some() {
            return Ok(None);
        }
        self.inner.version(path)
    }
    fn replace(&self, path: &str, bytes: &[u8]) -> io::Result<FileVersion> {
        self.inner.replace(path, bytes)
    }
    fn create_new(&self, path: &str, bytes: &[u8]) -> io::Result<FileVersion> {
        self.inner.create_new(path, bytes)
    }
    fn rename_no_replace(&self, from: &str, to: &str) -> io::Result<()> {
        self.inner.rename_no_replace(from, to)
    }
    fn rename_case(&self, from: &str, to: &str) -> io::Result<()> {
        self.inner.rename_case(from, to)
    }
    fn create_dir_all(&self, path: &str) -> io::Result<()> {
        self.inner.create_dir_all(path)
    }
    fn remove_file(&self, path: &str) -> io::Result<()> {
        self.inner.remove_file(path)
    }
    fn remove_empty_dir(&self, path: &str) -> io::Result<()> {
        self.inner.remove_empty_dir(path)
    }
    fn is_placeholder(&self, path: &str) -> io::Result<bool> {
        if self.placeholder(path).is_some() {
            return Ok(true);
        }
        match self.inner.is_placeholder(path) {
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(false),
            other => other,
        }
    }
    /// Contract §25.1 (D-2819): a Drive-only file not on disk.
    fn is_on_demand(&self, path: &str) -> io::Result<bool> {
        Ok(self.placeholder(path).is_some())
    }
    fn stat(&self, path: &str) -> io::Result<Option<(i128, u64)>> {
        if let Some(size) = self.placeholder(path) {
            return Ok(Some((0, size)));
        }
        self.inner.stat(path)
    }
    fn watch(&self, sink: tegg_vault::ChangeSink) -> io::Result<Option<tegg_vault::WatchGuard>> {
        self.inner.watch(sink)
    }
    fn changed_ns(&self, path: &str) -> io::Result<Option<i128>> {
        self.inner.changed_ns(path)
    }
    fn write_temp_new(&self, path: &str, tag: &str, src: &mut dyn io::Read) -> io::Result<(String, FileVersion, u64)> {
        self.inner.write_temp_new(path, tag, src)
    }
    fn file_id(&self, path: &str) -> io::Result<Option<u64>> {
        self.inner.file_id(path)
    }
    fn replace_with(&self, path: &str, bytes: &[u8], before_rename: &dyn Fn() -> io::Result<()>) -> io::Result<FileVersion> {
        self.inner.replace_with(path, bytes, before_rename)
    }
    fn create_dir_new(&self, path: &str) -> io::Result<()> {
        self.inner.create_dir_new(path)
    }
    fn is_dir(&self, path: &str) -> io::Result<bool> {
        if self.inner.is_dir(path)? {
            return Ok(true);
        }
        let k = format!("{}/", fold_name(path.trim_matches('/')));
        Ok(self.remote().keys().any(|p| fold_name(p).starts_with(&k)))
    }
    fn nfd_name(&self, path: &str) -> io::Result<bool> {
        self.inner.nfd_name(path)
    }
    fn rename_over(&self, from: &str, to: &str) -> io::Result<()> {
        self.inner.rename_over(from, to)
    }
}
