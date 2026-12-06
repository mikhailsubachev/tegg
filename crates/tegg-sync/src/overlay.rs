//! §5.10: `SyncedFs`, the `VaultFs` that lists Drive-only files as placeholders. Stub: passes everything through to the
//! inner `LocalFs` and lists no Drive-only file.

use std::io;

use tegg_vault::{FileVersion, FsEntry, LocalFs, VaultFs};

pub struct SyncedFs {
    inner: LocalFs,
}

impl SyncedFs {
    /// Red-test reading (RT): the contract names no constructor; the engine makes it (`Engine::overlay`), so the engine
    /// can update its set of Drive-only files after each run and fetch.
    pub(crate) fn wrap(inner: LocalFs) -> SyncedFs {
        SyncedFs { inner }
    }
}

impl VaultFs for SyncedFs {
    fn list(&self) -> io::Result<Vec<FsEntry>> {
        self.inner.list()
    }
    fn list_dir(&self, dir: &str) -> io::Result<Vec<FsEntry>> {
        self.inner.list_dir(dir)
    }
    fn read(&self, path: &str) -> io::Result<(Vec<u8>, FileVersion)> {
        self.inner.read(path)
    }
    fn version(&self, path: &str) -> io::Result<Option<FileVersion>> {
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
        self.inner.is_placeholder(path)
    }
    fn stat(&self, path: &str) -> io::Result<Option<(i128, u64)>> {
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
        self.inner.is_dir(path)
    }
    fn nfd_name(&self, path: &str) -> io::Result<bool> {
        self.inner.nfd_name(path)
    }
}
