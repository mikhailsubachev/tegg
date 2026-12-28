//! Slice EX-1 (docs/contracts/v1-export.md §4): writes an exported note to a place outside the vault. Nothing here writes,
//! moves or removes a file in the vault (FR-EXP-01 AC-5, FR-EXP-02 AC-10). It is here since only this crate touches files
//! (AR-04 AC-1); the app uses it as `tegg_core::export`.
use std::fs::{self, File};
use std::hash::{BuildHasher, Hasher};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::os::unix::fs::MetadataExt;
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime};

use chrono::{Datelike, Timelike};
use tegg_format::nfc;
use zip::write::SimpleFileOptions;

#[derive(Debug)]
pub enum ExportError {
    InVault,
    /// The vault path as given.
    NotFound(String),
    Io(io::Error),
}

impl From<io::Error> for ExportError {
    fn from(e: io::Error) -> Self {
        ExportError::Io(e)
    }
}

/// A vault file for the zip: its path from the vault root and its name in `attachments/`.
pub struct ExportFile {
    pub path: String,
    pub name: String,
}

/// The real place of `dest` (its folder resolved), or `InVault`: symlinks and letter case don't hide the vault (D-3516).
pub fn check_place(vault: &Path, dest: &Path) -> Result<PathBuf, ExportError> {
    let (folder, name) = match (dest.parent(), dest.file_name()) {
        (Some(p), Some(n)) => (p, n),
        _ => return Err(io::Error::from(io::ErrorKind::InvalidInput).into()),
    };
    let folder = fs::canonicalize(folder)?;
    if in_vault(vault, &folder)? {
        return Err(ExportError::InVault);
    }
    Ok(folder.join(name))
}

/// Whether the resolved `folder` is the vault or inside it, by device and inode, so that no other spelling of the path
/// (`/System/Volumes/Data/…`) hides it.
fn in_vault(vault: &Path, folder: &Path) -> io::Result<bool> {
    let v = fs::metadata(vault)?;
    for dir in folder.ancestors() {
        let d = fs::metadata(dir)?;
        if (d.dev(), d.ino()) == (v.dev(), v.ino()) {
            return Ok(true);
        }
    }
    Ok(false)
}

pub fn write_text(vault: &Path, dest: &Path, text: &str) -> Result<(), ExportError> {
    let dest = check_place(vault, dest)?;
    let mut tmp = Temp::new(&dest)?;
    tmp.file.write_all(text.as_bytes())?;
    tmp.finish(&dest)
}

/// `<note>` and `attachments/<name>`, the files' bytes as they are.
pub fn write_zip(vault: &Path, dest: &Path, note: &str, text: &str, files: &[ExportFile]) -> Result<(), ExportError> {
    let dest = check_place(vault, dest)?;
    if !is_file_name(note) {
        return Err(ExportError::NotFound(note.to_string()));
    }
    let root = fs::canonicalize(vault)?;
    // All are checked before anything is written.
    let sources = files.iter().map(|f| source(&root, f)).collect::<Result<Vec<_>, _>>()?;
    let mut tmp = Temp::new(&dest)?;
    {
        let mut zip = zip::ZipWriter::new(io::BufWriter::new(&mut tmp.file));
        let options = SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated).last_modified_time(now());
        // The writer sets the UTF-8 flag on every name that isn't ASCII.
        zip.start_file(nfc(note).to_string(), options.large_file(is_large(text.len() as u64))).map_err(io::Error::from)?;
        zip.write_all(text.as_bytes())?;
        for (f, path) in files.iter().zip(&sources) {
            let mut from = File::open(path).map_err(|e| if e.kind() == io::ErrorKind::NotFound { ExportError::NotFound(f.path.clone()) } else { ExportError::Io(e) })?;
            let size = from.metadata()?.len();
            zip.start_file(format!("attachments/{}", nfc(&f.name)), options.large_file(is_large(size))).map_err(io::Error::from)?;
            io::copy(&mut from, &mut zip)?;
        }
        zip.finish().map_err(io::Error::from)?.flush()?;
    }
    tmp.finish(&dest)
}

/// A free name beside `dest` for a file that something else writes; [`place`] then moves it.
pub fn beside(vault: &Path, dest: &Path) -> Result<PathBuf, ExportError> {
    let dest = check_place(vault, dest)?;
    // Made and removed at once: that the folder can be written to is known before the work starts.
    Ok(Temp::new(&dest)?.path.clone())
}

/// Moves a finished file (the PDF) to `dest` by a rename; `made` is in `dest`'s folder. When it fails, `made` is removed;
/// one inside the vault is `InVault` and never touched.
pub fn place(vault: &Path, made: &Path, dest: &Path) -> Result<(), ExportError> {
    let made = check_place(vault, made)?;
    let moved = move_made(vault, &made, dest);
    if moved.is_err() {
        let _ = fs::remove_file(&made);
    }
    moved
}

/// [`place`] for the PDF, once its end is there: on a full disk macOS reports a cut one as done.
pub fn place_pdf(vault: &Path, made: &Path, dest: &Path) -> Result<(), ExportError> {
    let made = check_place(vault, made)?;
    match is_whole_pdf(&made) {
        Ok(true) => place(vault, &made, dest),
        r => {
            let _ = fs::remove_file(&made);
            Err(r.err().unwrap_or_else(|| io::Error::new(io::ErrorKind::UnexpectedEof, "the PDF isn't complete")).into())
        }
    }
}

/// It starts as a PDF and ends with `startxref`, the place of its cross-reference table and `%%EOF`, and the table is there.
fn is_whole_pdf(path: &Path) -> io::Result<bool> {
    let mut f = File::open(path)?;
    let len = f.metadata()?.len();
    let mut start = Vec::new();
    (&f).take(5).read_to_end(&mut start)?;
    let mut end = Vec::new();
    f.seek(SeekFrom::Start(len.saturating_sub(1024)))?;
    (&f).take(1024).read_to_end(&mut end)?;
    let end = String::from_utf8_lossy(&end);
    let Some(at) = end.trim_end().strip_suffix("%%EOF").and_then(|e| e.rsplit_once("startxref")).and_then(|(_, n)| n.trim().parse::<u64>().ok()) else { return Ok(false) };
    if start != b"%PDF-" || at >= len {
        return Ok(false);
    }
    let mut table = Vec::new();
    f.seek(SeekFrom::Start(at))?;
    f.take(32).read_to_end(&mut table)?;
    // A table, or the object of a cross-reference stream (`12 0 obj`).
    let table = String::from_utf8_lossy(&table).into_owned();
    let mut words = table.split_whitespace();
    Ok(match words.next() {
        Some("xref") => true,
        Some(n) => n.parse::<u32>().is_ok() && words.next().is_some_and(|g| g.parse::<u32>().is_ok()) && words.next().is_some_and(|o| o.starts_with("obj")),
        None => false,
    })
}

fn move_made(vault: &Path, made: &Path, dest: &Path) -> Result<(), ExportError> {
    // Not through a link: what it leads to isn't ours.
    if !fs::symlink_metadata(made)?.is_file() {
        return Err(io::Error::from(io::ErrorKind::InvalidInput).into());
    }
    let dest = check_place(vault, dest)?;
    // The permissions of a normal new file, which only making one tells without changing the process's umask.
    let mode = Temp::new(&dest)?.file.metadata()?.permissions();
    fs::set_permissions(made, mode)?;
    sync(&File::open(made)?)?;
    fs::rename(made, &dest)?;
    Ok(())
}

/// Slice EX-P (docs/contracts/android-export.md §2; FR-EXP-02 AC-19): removes the folders directly in `folder` that are
/// older than `older_than`, and says how many. Links and plain files stay.
pub fn sweep(folder: &Path, older_than: Duration, now: SystemTime) -> io::Result<usize> {
    let entries = match fs::read_dir(folder) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => return Ok(0),
        r => r?,
    };
    let remove = |entry: io::Result<fs::DirEntry>| -> io::Result<usize> {
        let entry = entry?;
        // Of the entry itself: a link isn't followed.
        let meta = entry.metadata()?;
        if meta.is_dir() && now.duration_since(meta.modified()?).is_ok_and(|age| age > older_than) {
            fs::remove_dir_all(entry.path())?;
            return Ok(1);
        }
        Ok(0)
    };
    // One that can't be removed doesn't keep the others.
    let (mut gone, mut failed) = (0, None);
    for entry in entries {
        match remove(entry) {
            Ok(n) => gone += n,
            Err(e) => failed = failed.or(Some(e)),
        }
    }
    failed.map_or(Ok(gone), Err)
}

/// One file name, so that nothing unpacks outside its folder.
fn is_file_name(name: &str) -> bool {
    !name.is_empty() && name != "." && name != ".." && !name.contains(['/', '\\', '\0'])
}

/// The file's real path: in the vault, not in `.tegg/` or `.trash/`, and no link out of it.
fn source(root: &Path, f: &ExportFile) -> Result<PathBuf, ExportError> {
    let not_found = || ExportError::NotFound(f.path.clone());
    let rel = Path::new(&f.path);
    if !is_file_name(&f.name) || !rel.components().all(|c| matches!(c, Component::Normal(_))) || is_internal(rel) {
        return Err(not_found());
    }
    let real = fs::canonicalize(root.join(rel)).map_err(|_| not_found())?;
    let inside = real.strip_prefix(root).map_err(|_| not_found())?;
    if is_internal(inside) || !real.is_file() {
        return Err(not_found());
    }
    Ok(real)
}

fn is_internal(rel: &Path) -> bool {
    let first = rel.components().next().map(|c| c.as_os_str().to_string_lossy().to_lowercase());
    matches!(first.as_deref(), None | Some(".tegg" | ".trash"))
}

/// Zip64 for entries that could pass 4 GB, compressed ones included.
fn is_large(size: u64) -> bool {
    size >= 0xF000_0000
}

fn now() -> zip::DateTime {
    let t = chrono::Local::now();
    u16::try_from(t.year())
        .ok()
        .and_then(|y| zip::DateTime::from_date_and_time(y, t.month() as u8, t.day() as u8, t.hour() as u8, t.minute() as u8, t.second() as u8).ok())
        .unwrap_or_default()
}

/// Some network volumes can't sync a file; the export is still complete there.
fn sync(f: &File) -> io::Result<()> {
    match f.sync_all() {
        Err(e) if matches!(e.kind(), io::ErrorKind::Unsupported | io::ErrorKind::InvalidInput) => Ok(()),
        r => r,
    }
}

/// `.tegg-export-<random>.tmp` beside `dest`; removed unless [`Temp::finish`] has renamed it.
struct Temp {
    path: PathBuf,
    file: File,
}

impl Temp {
    fn new(dest: &Path) -> io::Result<Temp> {
        static COUNT: AtomicU64 = AtomicU64::new(0);
        let folder = dest.parent().unwrap_or(Path::new("/"));
        loop {
            let mut h = std::hash::RandomState::new().build_hasher();
            h.write_u64(COUNT.fetch_add(1, Ordering::Relaxed));
            h.write_u32(std::process::id());
            let path = folder.join(format!(".tegg-export-{:016x}.tmp", h.finish()));
            match crate::local::create_new(&path) {
                Ok(file) => return Ok(Temp { path, file }),
                Err(e) if e.kind() == io::ErrorKind::AlreadyExists => {}
                Err(e) => return Err(e),
            }
        }
    }

    fn finish(self, dest: &Path) -> Result<(), ExportError> {
        sync(&self.file)?;
        fs::rename(&self.path, dest)?;
        Ok(())
    }
}

impl Drop for Temp {
    fn drop(&mut self) {
        // After the rename there is nothing left under this name.
        let _ = fs::remove_file(&self.path);
    }
}
