//! Slice EX-1 AC tests at the core (L4): writing an export (docs/acceptance/export.md FR-EXP-01 AC-5 the vault doesn't
//! change; FR-EXP-02 AC-1 one `.md`, AC-3 the zip's entries and bytes, AC-4 file names in the zip, AC-9 a failed export
//! leaves no damage, AC-10 not into the vault). Interface docs/contracts/v1-export.md §4 (`tegg_core::export`), §7 (the
//! stand-in). Written from the ACs and the contract only (D-61).
//!
//! `tegg_core::export` doesn't exist in the red commit. [`fallback::export`] stands in for it: §4's signatures, writing
//! nothing. Every call goes through a wrapper whose body starts with `use tegg_core::*;`, and that inner glob import wins
//! over the file's `use fallback::export;` as soon as the real module exists. The wrappers return this file's own [`Out`],
//! because the two modules' error types differ. The build deletes the stand-in.
//!
//! Synthetic data in temporary directories only. Zip files are read by [`zip_entries`] (the central directory, by hand:
//! names, flags, methods, order) and unpacked by macOS's `ditto -x -k`; the kill test uses `/usr/bin/unzip` (ASCII entry
//! names). The full disk is an 8 MB image made and mounted by `hdiutil` inside the temporary directory.
#![allow(unused_imports)]

mod common;

use std::collections::BTreeMap;
use std::os::unix::fs::{symlink, MetadataExt, PermissionsExt};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use common::{sandbox, write_raw, Sandbox};
use fallback::export;
use tegg_format::nfc;

#[allow(dead_code)]
mod fallback {
    pub mod export {
        use std::path::{Path, PathBuf};
        #[derive(Debug)]
        pub enum ExportError {
            InVault,
            NotFound(String),
            Io(std::io::Error),
        }
        pub struct ExportFile {
            pub path: String,
            pub name: String,
        }
        pub fn check_place(_vault: &Path, dest: &Path) -> Result<PathBuf, ExportError> {
            Ok(dest.to_path_buf())
        }
        pub fn write_text(_vault: &Path, _dest: &Path, _text: &str) -> Result<(), ExportError> {
            Ok(())
        }
        pub fn write_zip(_vault: &Path, _dest: &Path, _note: &str, _text: &str, _files: &[ExportFile]) -> Result<(), ExportError> {
            Ok(())
        }
        pub fn place(_vault: &Path, _made: &Path, _dest: &Path) -> Result<(), ExportError> {
            Ok(())
        }
    }
}

// ------------------------------------------------------------------------------------------------ the interface (§4)

/// What a call answered, in this file's own type.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Out {
    Done,
    InVault,
    NotFound(String),
    Io(String),
}

macro_rules! failure {
    ($e:expr) => {
        match $e {
            export::ExportError::InVault => Out::InVault,
            export::ExportError::NotFound(p) => Out::NotFound(p),
            export::ExportError::Io(e) => Out::Io(e.to_string()),
        }
    };
}

fn check_place(vault: &Path, dest: &Path) -> Result<PathBuf, Out> {
    use tegg_core::*;
    export::check_place(vault, dest).map_err(|e| failure!(e))
}
fn write_text(vault: &Path, dest: &Path, text: &str) -> Out {
    use tegg_core::*;
    export::write_text(vault, dest, text).map_or_else(|e| failure!(e), |()| Out::Done)
}
/// `files`: (vault path, name in `attachments/`).
fn write_zip(vault: &Path, dest: &Path, note: &str, text: &str, files: &[(&str, &str)]) -> Out {
    use tegg_core::*;
    let files: Vec<export::ExportFile> = files.iter().map(|(p, n)| export::ExportFile { path: p.to_string(), name: n.to_string() }).collect();
    export::write_zip(vault, dest, note, text, &files).map_or_else(|e| failure!(e), |()| Out::Done)
}
fn place(vault: &Path, made: &Path, dest: &Path) -> Out {
    use tegg_core::*;
    export::place(vault, made, dest).map_or_else(|e| failure!(e), |()| Out::Done)
}

fn is_io(o: &Out) -> bool {
    matches!(o, Out::Io(_))
}

// ------------------------------------------------------------------------------------------------ setup

const PLAN: &str = "Pages/Plán zahrady.md";
const TEXT_ONLY: &str = "Pages/Jen text.md";
const ZAHON: &str = "_attachments/záhon.png";
const PDF: &str = "_attachments/Rozpočet.pdf";
const RIVER: &str = "Řeka č. 2 (1)#.png";
/// What the exporter hands over for `PLAN` (the text itself is L1's; here only its bytes matter).
const PLAN_OUT: &str = "# Plán zahrady\n\nŽluťoučký kůň\n\n![záhon](attachments/z%C3%A1hon.png)\n\n[Rozpočet.pdf](attachments/Rozpo%C4%8Det.pdf)\n";

/// Bytes that don't compress (xorshift, seeded).
fn noise(seed: u64, len: usize) -> Vec<u8> {
    let mut rng = Rng(seed);
    let mut out = Vec::with_capacity(len + 8);
    while out.len() < len {
        out.extend_from_slice(&rng.next().to_le_bytes());
    }
    out.truncate(len);
    out
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        self.0
    }
}

struct Setup {
    sb: Sandbox,
    /// `<sandbox>/Můj trezor`
    vault: PathBuf,
    /// `<sandbox>/Venku`, a folder outside the vault, empty.
    out: PathBuf,
}

fn setup() -> Setup {
    let sb = sandbox();
    let vault = sb.base.join("Můj trezor");
    write_raw(&vault, PLAN, "---\nid: 01J00000000000000000000001\ntype: page\n---\nŽluťoučký kůň\n\n![[záhon.png]]\n\n![[Rozpočet.pdf]]\n".as_bytes());
    write_raw(&vault, TEXT_ONLY, "\u{feff}---\r\ntype: page\r\n---\r\nPříliš žluťoučký\r\n".as_bytes());
    write_raw(&vault, "Images/Záhon.md", "---\ntype: image\nfile: \"[[záhon.png]]\"\n---\n".as_bytes());
    write_raw(&vault, ZAHON, &noise(1, 40_000));
    write_raw(&vault, PDF, &[b"%PDF-1.7\n".to_vec(), noise(2, 9_001)].concat());
    write_raw(&vault, &format!("_attachments/{RIVER}"), &noise(3, 5_000));
    write_raw(&vault, "_attachments/a.png", b"prvni a\r\n\0");
    write_raw(&vault, "Images/a.png", b"druhe a");
    write_raw(&vault, ".tegg/vault.yml", b"version: 1\n");
    write_raw(&vault, ".trash/_attachments/smazaný.png", b"smazany");
    let out = sb.base.join("Venku");
    std::fs::create_dir(&out).expect("setup: Venku");
    Setup { sb, vault, out }
}

fn read(p: &Path) -> Vec<u8> {
    std::fs::read(p).unwrap_or_default()
}

/// Every name in `dir`, sorted, NFC; hidden ones included.
fn names(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> = std::fs::read_dir(dir).expect("setup: read folder").map(|e| nfc(&e.expect("entry").file_name().to_string_lossy()).to_string()).collect();
    v.sort();
    v
}

/// Every file and folder of the vault: bytes (empty for a folder, the target for a link) and modification time. A folder's
/// time changes when anything is created or removed in it, so a temporary file that came and went shows as well.
fn vault_state(root: &Path) -> BTreeMap<String, (Vec<u8>, i64, i64)> {
    fn walk(root: &Path, p: &Path, out: &mut BTreeMap<String, (Vec<u8>, i64, i64)>) {
        let md = std::fs::symlink_metadata(p).expect("setup: metadata");
        let rel = p.strip_prefix(root).expect("setup: inside").to_string_lossy().into_owned();
        let bytes = if md.is_file() { std::fs::read(p).expect("setup: read") } else { Vec::new() };
        out.insert(rel, (bytes, md.mtime(), md.mtime_nsec()));
        if md.is_dir() {
            for e in std::fs::read_dir(p).expect("setup: read_dir") {
                walk(root, &e.expect("entry").path(), out);
            }
        }
    }
    let mut out = BTreeMap::new();
    walk(root, root, &mut out);
    out
}

/// The paths whose bytes or times differ, or that are only on one side.
fn vault_changes(root: &Path, before: &BTreeMap<String, (Vec<u8>, i64, i64)>) -> Vec<String> {
    let after = vault_state(root);
    before.keys().chain(after.keys().filter(|k| !before.contains_key(*k))).filter(|k| before.get(*k) != after.get(*k)).cloned().collect()
}

/// Makes a folder read-only until dropped.
struct ReadOnly(PathBuf);
impl ReadOnly {
    fn new(dir: &Path) -> ReadOnly {
        std::fs::set_permissions(dir, std::fs::Permissions::from_mode(0o555)).expect("setup: chmod");
        assert!(std::fs::write(dir.join("zkouska"), b"x").is_err(), "setup: the folder refuses writes (not run as root)");
        ReadOnly(dir.to_path_buf())
    }
}
impl Drop for ReadOnly {
    fn drop(&mut self) {
        let _ = std::fs::set_permissions(&self.0, std::fs::Permissions::from_mode(0o755));
    }
}

// ------------------------------------------------------------------------------------------------ reading a zip

#[derive(Debug, Clone, PartialEq, Eq)]
struct ZipEntry {
    name: Vec<u8>,
    utf8: bool,
    method: u16,
    offset: u32,
}
impl ZipEntry {
    fn text(&self) -> String {
        String::from_utf8_lossy(&self.name).into_owned()
    }
}

/// The central directory's entries in its order; an empty list when `b` isn't a complete zip.
fn zip_entries(b: &[u8]) -> Vec<ZipEntry> {
    let u16_at = |i: usize| b.get(i..i + 2).map(|s| u16::from_le_bytes([s[0], s[1]]));
    let u32_at = |i: usize| b.get(i..i + 4).map(|s| u32::from_le_bytes([s[0], s[1], s[2], s[3]]));
    let parse = || -> Option<Vec<ZipEntry>> {
        let end = (0..=b.len().checked_sub(22)?).rev().find(|&i| b[i..].starts_with(b"PK\x05\x06"))?;
        let count = u16_at(end + 10)?;
        let mut at = u32_at(end + 16)? as usize;
        let mut out = Vec::new();
        for _ in 0..count {
            if !b.get(at..)?.starts_with(b"PK\x01\x02") {
                return None;
            }
            let (n, x, c) = (u16_at(at + 28)? as usize, u16_at(at + 30)? as usize, u16_at(at + 32)? as usize);
            let offset = u32_at(at + 42)?;
            let name = b.get(at + 46..at + 46 + n)?.to_vec();
            // The local header names the entry too, with the same flag (some unpackers read only that one).
            let l = offset as usize;
            if !b.get(l..)?.starts_with(b"PK\x03\x04") || b.get(l + 30..l + 30 + n)? != name.as_slice() || (u16_at(l + 6)? ^ u16_at(at + 8)?) & 0x800 != 0 {
                return None;
            }
            out.push(ZipEntry { name, utf8: u16_at(at + 8)? & 0x800 != 0, method: u16_at(at + 10)?, offset });
            at += 46 + n + x + c;
        }
        Some(out)
    };
    parse().unwrap_or_default()
}

fn entry_names(zip: &Path) -> Vec<String> {
    zip_entries(&read(zip)).iter().map(ZipEntry::text).collect()
}

/// Unpacks with macOS's own `ditto -x -k` (what Finder uses) into a new folder beside the zip's folder.
fn ditto(s: &Setup, zip: &Path) -> PathBuf {
    let to = s.sb.base.join("Rozbaleno");
    let run = Command::new("/usr/bin/ditto").args(["-x", "-k"]).arg(zip).arg(&to).output().expect("setup: ditto");
    assert!(run.status.success(), "ditto -x -k unpacks the zip: {}", String::from_utf8_lossy(&run.stderr));
    to
}

// ------------------------------------------------------------------------------------------------ FR-EXP-01 AC-5

#[test]
fn fr_exp_01_ac5_the_vault_is_unchanged_after_each_format() {
    let s = setup();
    let before = vault_state(&s.vault);
    let files = [(ZAHON, "záhon.png"), (PDF, "Rozpočet.pdf")];
    for note in [PLAN, TEXT_ONLY, "Images/Záhon.md"] {
        let stem = Path::new(note).file_stem().expect("stem").to_string_lossy().into_owned();
        let to = |ext: &str| s.out.join(format!("{stem}.{ext}"));
        let text = format!("# {stem}\n\nPříliš žluťoučký kůň.\n");

        assert_eq!(write_text(&s.vault, &to("md"), &text), Out::Done, "{stem}.md");
        assert_eq!(write_text(&s.vault, &to("txt"), &text), Out::Done, "{stem}.txt");
        assert_eq!(write_zip(&s.vault, &to("zip"), &format!("{stem}.md"), &text, &files), Out::Done, "{stem}.zip");
        let made = s.out.join(".hotove.pdf");
        std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");
        assert_eq!(place(&s.vault, &made, &to("pdf")), Out::Done, "{stem}.pdf");

        // Each export is really there, so an unchanged vault says something.
        assert_eq!(read(&to("md")), text.as_bytes(), "{stem}.md was written");
        assert_eq!(read(&to("txt")), text.as_bytes(), "{stem}.txt was written");
        assert_eq!(entry_names(&to("zip")).len(), 3, "{stem}.zip was written with the note and two files");
        assert_eq!(read(&to("pdf")), b"%PDF-1.7 hotovo", "{stem}.pdf was placed");
        assert_eq!(vault_changes(&s.vault, &before), Vec::<String>::new(), "no vault file changed or was added after exporting {note}");
    }
}

#[test]
fn fr_exp_01_ac5_the_vault_is_unchanged_after_each_failure() {
    let s = setup();
    let before = vault_state(&s.vault);
    let unchanged = |what: &str| assert_eq!(vault_changes(&s.vault, &before), Vec::<String>::new(), "no vault file changed or was added after {what}");
    let made = s.out.join(".hotove.pdf");
    let make = || std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");

    // Refused: the place is in the vault, once a new name and once a note's own.
    for dest in [s.vault.join("Pages/Nový.md"), s.vault.join(PLAN)] {
        assert_eq!(write_text(&s.vault, &dest, "x"), Out::InVault, "text to {dest:?}");
        unchanged("a refused text export");
        assert_eq!(write_zip(&s.vault, &dest, "x.md", "x", &[(ZAHON, "záhon.png")]), Out::InVault, "zip to {dest:?}");
        unchanged("a refused zip export");
        make();
        assert_eq!(place(&s.vault, &made, &dest), Out::InVault, "PDF to {dest:?}");
        unchanged("a refused PDF export");
    }
    // A file that isn't there.
    let r = write_zip(&s.vault, &s.out.join("a.zip"), "a.md", "a", &[(ZAHON, "záhon.png"), ("_attachments/chybí.png", "chybí.png")]);
    assert_eq!(r, Out::NotFound("_attachments/chybí.png".to_string()), "a missing file");
    unchanged("a zip with a missing file");
    // A folder without write access.
    make();
    let locked = ReadOnly::new(&s.out);
    let r = [
        write_text(&s.vault, &s.out.join("a.md"), "a"),
        write_zip(&s.vault, &s.out.join("a.zip"), "a.md", "a", &[(ZAHON, "záhon.png")]),
        place(&s.vault, &made, &s.out.join("a.pdf")),
    ];
    drop(locked);
    assert!(r.iter().all(is_io), "text, zip and PDF into a read-only folder are Io: {r:?}");
    unchanged("exports into a read-only folder");
}

/// Contract §4: `place` moves and, when it fails, removes `made`; one inside the vault is `InVault` and stays (T1).
#[test]
fn fr_exp_01_ac5_place_never_moves_or_removes_a_vault_file() {
    let s = setup();
    let base = &s.sb.base;
    let dest = s.out.join("Plán zahrady.pdf");
    let made = s.out.join(".hotove.pdf");
    std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");
    assert_eq!(place(&s.vault, &made, &dest), Out::Done);
    assert_eq!(String::from_utf8_lossy(&read(&dest)), "%PDF-1.7 hotovo", "control: a finished file outside the vault is placed");

    symlink(&s.vault, base.join("Zkratka")).expect("setup: link to the vault");
    let on_data = Path::new("/System/Volumes/Data").join(s.vault.strip_prefix("/").expect("setup: absolute"));
    let before = vault_state(&s.vault);
    let mut bad = Vec::new();
    for (what, folder) in [
        ("its own path", s.vault.clone()),
        ("a symlink to the vault", base.join("Zkratka")),
        ("other letter case", base.join("MŮJ TREZOR")),
        ("/System/Volumes/Data", on_data),
    ] {
        let note = folder.join(PLAN);
        assert!(note.is_file(), "setup: the note is reached through {what}");
        // Once where the move would work, once where it would fail (a missing folder) and `made` be removed, once into the vault.
        for to in [dest.clone(), s.out.join("Nový.pdf"), s.out.join("Není tu/Plán.pdf"), s.vault.join("Pages/Nový.pdf")] {
            let r = place(&s.vault, &note, &to);
            // With a folder that is gone, `dest` may be refused first (Io).
            if r != Out::InVault && !(is_io(&r) && to.ends_with("Není tu/Plán.pdf")) {
                bad.push(format!("{what} to {to:?}: answered {r:?}"));
            }
            let changed = vault_changes(&s.vault, &before);
            assert_eq!(changed, Vec::<String>::new(), "{what} to {to:?}: every vault file keeps its bytes and time");
            if read(&dest) != b"%PDF-1.7 hotovo" || names(&s.out) != ["Plán zahrady.pdf"] {
                bad.push(format!("{what} to {to:?}: something was written: {:?}", names(&s.out)));
            }
        }
    }
    assert!(bad.is_empty(), "each is InVault and nothing is written: {bad:#?}");
}

/// Contract §4: a link at the chosen place is replaced by the exported file; what it led to stays (T1). Its folder is
/// outside the vault, so the check of the place lets it through.
#[test]
fn fr_exp_01_ac5_a_link_at_the_chosen_place_is_replaced_not_followed() {
    let s = setup();
    let before = vault_state(&s.vault);
    let other = s.sb.base.join("Jiný soubor.md");
    std::fs::write(&other, "cizí text\n").expect("setup: another file");
    let mtime = |p: &Path| std::fs::metadata(p).map(|m| (m.mtime(), m.mtime_nsec())).expect("setup: metadata");
    let other_time = mtime(&other);
    let (link, made) = (s.out.join("Export"), s.out.join(".hotove.pdf"));
    for (what, target) in [
        ("a vault note", s.vault.join(PLAN)),
        ("nothing, in the vault", s.vault.join("Pages/Není tu.md")),
        ("nothing, outside", s.sb.base.join("Není tu.md")),
        ("another file outside", other.clone()),
    ] {
        for format in ["text", "zip", "PDF"] {
            symlink(&target, &link).expect("setup: link");
            let r = match format {
                "text" => write_text(&s.vault, &link, PLAN_OUT),
                "zip" => write_zip(&s.vault, &link, "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "záhon.png")]),
                _ => {
                    std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");
                    place(&s.vault, &made, &link)
                }
            };
            assert_eq!(r, Out::Done, "{format} over a link to {what}");
            let place = std::fs::symlink_metadata(&link).expect("setup: the place");
            assert!(place.is_file(), "{format} over a link to {what}: a file replaces the link");
            match format {
                "text" => assert_eq!(String::from_utf8_lossy(&read(&link)), PLAN_OUT, "the text is there (link to {what})"),
                "zip" => assert_eq!(entry_names(&link), ["Plán zahrady.md", "attachments/záhon.png"], "the zip is there (link to {what})"),
                _ => assert_eq!(read(&link), b"%PDF-1.7 hotovo", "the PDF is there (link to {what})"),
            }
            assert_eq!(names(&s.out), ["Export"], "{format} over a link to {what}: nothing else is left");
            assert_eq!(vault_changes(&s.vault, &before), Vec::<String>::new(), "{format} over a link to {what}: every vault file keeps its bytes and time");
            assert_eq!((String::from_utf8_lossy(&read(&other)).as_ref(), mtime(&other)), ("cizí text\n", other_time), "{format} over a link to {what}: the other file stays");
            assert!(!s.sb.base.join("Není tu.md").exists(), "{format} over a link to {what}: nothing is made where a dangling link leads");
            std::fs::remove_file(&link).expect("setup: remove the export");
        }
    }
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-1

#[test]
fn fr_exp_02_ac1_text_is_written_byte_for_byte_without_bom() {
    let s = setup();
    let dest = s.out.join("Jen text.md");
    for (what, text) in [
        ("CRLF line endings", "---\r\ntype: page\r\n---\r\nPříliš žluťoučký kůň\r\n\r\núpěl ďábelské ódy\r\n"),
        ("mixed line endings, no last line break", "první\r\ndruhý\ntřetí\rčtvrtý"),
        ("shorter than the file it replaces", "ř\n"),
        ("decomposed letters in the text", "C\u{30C}teni\u{301}\n"),
        ("an empty text", ""),
    ] {
        assert_eq!(write_text(&s.vault, &dest, text), Out::Done, "{what}");
        assert!(dest.exists(), "{what}: Jen text.md was written");
        let got = read(&dest);
        assert_eq!(got, text.as_bytes(), "{what}: UTF-8, the same bytes");
        assert!(!got.starts_with(b"\xEF\xBB\xBF"), "{what}: no BOM");
        assert_eq!(names(&s.out), ["Jen text.md"], "{what}: one file, no temporary one");
    }
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-3

#[test]
fn fr_exp_02_ac3_the_zip_holds_the_note_first_and_exactly_the_files() {
    let s = setup();
    let dest = s.out.join("Plán zahrady.zip");
    std::fs::write(&dest, b"stary soubor").expect("setup: old file");
    // Long enough that deflate must make it smaller.
    let text = format!("{PLAN_OUT}{}", "Příliš žluťoučký kůň úpěl ďábelské ódy.\r\n".repeat(500));
    assert_eq!(write_zip(&s.vault, &dest, "Plán zahrady.md", &text, &[(ZAHON, "záhon.png"), (PDF, "Rozpočet.pdf")]), Out::Done);

    let bytes = read(&dest);
    let entries = zip_entries(&bytes);
    let got: Vec<String> = entries.iter().map(ZipEntry::text).collect();
    assert_eq!(got, ["Plán zahrady.md", "attachments/záhon.png", "attachments/Rozpočet.pdf"], "the note first, then the files; no folder or other entry");
    assert_eq!(entries[0].offset, 0, "the note is also first in the file");
    assert_eq!(entries[0].method, 8, "the note is deflated (contract §4)");
    assert_eq!(names(&s.out), ["Plán zahrady.zip"], "no temporary file is left");

    let to = ditto(&s, &dest);
    assert_eq!(names(&to), ["Plán zahrady.md", "attachments"]);
    assert_eq!(names(&to.join("attachments")), ["Rozpočet.pdf", "záhon.png"]);
    assert_eq!(read(&to.join("Plán zahrady.md")), text.as_bytes(), "the note's text byte for byte");
    assert!(read(&to.join("attachments/záhon.png")) == read(&s.vault.join(ZAHON)), "the image byte for byte");
    assert!(read(&to.join("attachments/Rozpočet.pdf")) == read(&s.vault.join(PDF)), "the PDF byte for byte");
}

/// Contract §4: `ExportFile.path` is inside the vault, not in `.tegg/` or `.trash/`, and no symlink out of it; else
/// `NotFound`. Nothing private from elsewhere gets into the zip, and the file at the chosen place stays.
#[test]
fn fr_exp_02_ac3_files_not_shown_from_the_vault_are_not_found() {
    let s = setup();
    std::fs::write(s.sb.base.join("tajné.png"), b"tajne").expect("setup: private file");
    std::fs::create_dir(s.sb.base.join("Soukromé")).expect("setup: private folder");
    std::fs::write(s.sb.base.join("Soukromé/tajné.png"), b"tajne").expect("setup: private file");
    symlink(s.sb.base.join("tajné.png"), s.vault.join("_attachments/odkaz.png")).expect("setup: symlink");
    symlink(s.sb.base.join("Soukromé"), s.vault.join("_attachments/Složka")).expect("setup: folder symlink");
    let absolute = s.sb.base.join("tajné.png").to_string_lossy().into_owned();
    let dest = s.out.join("Plán zahrady.zip");

    // The same call with a real vault file works.
    assert_eq!(write_zip(&s.vault, &dest, "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "záhon.png")]), Out::Done);
    assert_eq!(entry_names(&dest), ["Plán zahrady.md", "attachments/záhon.png"], "control: a file in the vault is exported");
    let old = read(&dest);

    let mut bad = Vec::new();
    for path in [
        "../tajné.png",
        "_attachments/../../tajné.png",
        absolute.as_str(),
        "_attachments/odkaz.png",
        "_attachments/Složka/tajné.png",
        ".tegg/vault.yml",
        ".TEGG/vault.yml",
        "Pages/../.tegg/vault.yml",
        ".trash/_attachments/smazaný.png",
        ".Trash/_attachments/smazaný.png",
        "_attachments/není.png",
        "_attachments/nejsem c\u{30C}.png", // decomposed: the answer holds the path as given
        "_attachments", // a folder isn't a file
    ] {
        // A good file comes first, so part of the zip is already written when the bad one is met.
        let r = write_zip(&s.vault, &dest, "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "záhon.png"), (path, "x.png")]);
        if r != Out::NotFound(path.to_string()) {
            bad.push(format!("{path}: answered {r:?}"));
        }
        if read(&dest) != old {
            bad.push(format!("{path}: the old file at the chosen place changed"));
            std::fs::write(&dest, &old).expect("setup: restore");
        }
        if names(&s.out) != ["Plán zahrady.zip"] {
            bad.push(format!("{path}: left {:?}", names(&s.out)));
        }
    }
    assert!(bad.is_empty(), "each is NotFound with its path as given, and writes nothing: {bad:#?}");
}

/// Contract §4: `ExportFile.name` is one file name, so no entry can unpack outside `attachments/`.
#[test]
fn fr_exp_02_ac3_a_name_that_is_a_path_is_not_found() {
    let s = setup();
    let dest = s.out.join("Plán zahrady.zip");
    assert_eq!(write_zip(&s.vault, &dest, "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "záhon.png")]), Out::Done);
    assert_eq!(entry_names(&dest), ["Plán zahrady.md", "attachments/záhon.png"], "control: a plain file name is exported");
    // Two dots inside a name are no way out.
    assert_eq!(write_zip(&s.vault, &dest, "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "výlet..png")]), Out::Done, "výlet..png is a good name");
    assert_eq!(entry_names(&dest), ["Plán zahrady.md", "attachments/výlet..png"], "výlet..png is exported");
    let old = read(&dest);
    let mut bad = Vec::new();
    for name in ["../únik.png", "..", ".", "složka/obrázek.png", "/únik.png", "složka/../obrázek.png", "složka\\obrázek.png", "..\\únik.png"] {
        let r = write_zip(&s.vault, &dest, "Plán zahrady.md", PLAN_OUT, &[(PDF, "Rozpočet.pdf"), (ZAHON, name)]);
        if r != Out::NotFound(ZAHON.to_string()) {
            bad.push(format!("{name}: answered {r:?}"));
        }
        if read(&dest) != old || names(&s.out) != ["Plán zahrady.zip"] {
            bad.push(format!("{name}: the old zip changed or a file was left: {:?}", names(&s.out)));
            std::fs::write(&dest, &old).expect("setup: restore");
        }
    }
    assert!(bad.is_empty(), "each is NotFound with the vault path, and writes nothing: {bad:#?}");
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-4

#[test]
fn fr_exp_02_ac4_zip_names_are_nfc_and_marked_utf8() {
    let s = setup();
    let dest = s.out.join("Čtení.zip");
    // Both names are handed over decomposed (NFD).
    let river_nfd = "R\u{30C}eka c\u{30C}. 2 (1)#.png";
    let r = write_zip(&s.vault, &dest, "C\u{30C}teni\u{301}.md", "řeka\n", &[(&format!("_attachments/{RIVER}"), river_nfd)]);
    assert_eq!(r, Out::Done);
    let entries = zip_entries(&read(&dest));
    let got: Vec<(String, bool)> = entries.iter().map(|e| (e.text(), e.utf8)).collect();
    assert_eq!(
        got,
        [("\u{10C}ten\u{ED}.md".to_string(), true), ("attachments/\u{158}eka \u{10D}. 2 (1)#.png".to_string(), true)],
        "composed names, each with the UTF-8 flag (bit 11)"
    );
}

#[test]
fn fr_exp_02_ac4_ditto_unpacks_the_czech_name_and_both_files_of_one_name() {
    let s = setup();
    let dest = s.out.join("Řeka.zip");
    let river = format!("_attachments/{RIVER}");
    let files = [(river.as_str(), RIVER), ("_attachments/a.png", "a.png"), ("Images/a.png", "a (2).png")];
    assert_eq!(write_zip(&s.vault, &dest, "Řeka.md", "řeka\n", &files), Out::Done);
    assert_eq!(entry_names(&dest), ["Řeka.md", "attachments/Řeka č. 2 (1)#.png", "attachments/a.png", "attachments/a (2).png"]);

    let to = ditto(&s, &dest);
    assert_eq!(names(&to), ["attachments", "Řeka.md"]);
    assert_eq!(names(&to.join("attachments")), ["a (2).png", "a.png", RIVER], "the names as written");
    assert!(read(&to.join("attachments").join(RIVER)) == read(&s.vault.join(&river)), "{RIVER} byte for byte");
    assert_eq!(read(&to.join("attachments/a.png")), b"prvni a\r\n\0", "a.png is the first file");
    assert_eq!(read(&to.join("attachments/a (2).png")), b"druhe a", "a (2).png is the second file");
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-9

#[test]
fn fr_exp_02_ac9_place_replaces_the_old_file_by_the_finished_one() {
    let s = setup();
    let dest = s.out.join("Plán zahrady.pdf");
    std::fs::write(&dest, b"stare PDF, delsi nez nove").expect("setup: old");
    let made = s.out.join(".hotove.pdf");
    std::fs::write(&made, b"%PDF-1.7 nove").expect("setup: made");
    let ino = std::fs::metadata(&made).expect("setup: made").ino();
    assert_eq!(place(&s.vault, &made, &dest), Out::Done);
    assert_eq!(read(&dest), b"%PDF-1.7 nove", "the finished file's bytes");
    assert_eq!(std::fs::metadata(&dest).expect("dest").ino(), ino, "moved by a rename, not copied (contract §4)");
    assert_eq!(names(&s.out), ["Plán zahrady.pdf"], "the finished file's first name is gone");

    // Nothing to move: an error, and the file there stays.
    let r = place(&s.vault, &made, &dest);
    assert!(is_io(&r), "a missing made file is Io: {r:?}");
    assert_eq!(read(&dest), b"%PDF-1.7 nove", "the file at the chosen place stays");
}

/// Contract §4: `made` is removed when `place` fails, so no finished PDF stays behind under its hidden name.
#[test]
fn fr_exp_02_ac9_place_removes_the_finished_file_when_it_fails() {
    let s = setup();
    let made = s.out.join(".hotove.pdf");
    let make = || std::fs::write(&made, b"%PDF-1.7 nove").expect("setup: made");
    make();
    assert_eq!(place(&s.vault, &made, &s.out.join("Plán.pdf")), Out::Done);
    assert_eq!(read(&s.out.join("Plán.pdf")), b"%PDF-1.7 nove", "control: the PDF was placed");
    // A folder has the chosen name, so the rename fails.
    write_raw(&s.out, "Složka.pdf/uvnitř.txt", b"zustane");

    make();
    let r = place(&s.vault, &made, &s.out.join("Složka.pdf"));
    assert!(is_io(&r), "onto a folder: {r:?}");
    assert_eq!(names(&s.out), ["Plán.pdf", "Složka.pdf"], "onto a folder: the finished file is removed");
    assert_eq!(read(&s.out.join("Složka.pdf/uvnitř.txt")), b"zustane", "the folder there stays");

    make();
    let r = place(&s.vault, &made, &s.out.join("Není tu/Plán.pdf"));
    assert!(is_io(&r), "a folder that is gone: {r:?}");
    assert_eq!(names(&s.out), ["Plán.pdf", "Složka.pdf"], "a folder that is gone: the finished file is removed");

    make();
    assert_eq!(place(&s.vault, &made, &s.vault.join("Pages/Plán.pdf")), Out::InVault);
    assert_eq!(names(&s.out), ["Plán.pdf", "Složka.pdf"], "refused: the finished file is removed");
}

#[test]
fn fr_exp_02_ac9_a_folder_that_is_gone_is_an_error_and_not_made_again() {
    let s = setup();
    let folder = s.out.join("Exporty");
    std::fs::create_dir(&folder).expect("setup: folder");
    let dest = folder.join("Plán zahrady.md");
    assert_eq!(write_text(&s.vault, &dest, PLAN_OUT), Out::Done);
    assert_eq!(String::from_utf8_lossy(&read(&dest)), PLAN_OUT, "control: the folder takes an export while it is there");

    std::fs::remove_dir_all(&folder).expect("setup: remove the folder");
    let r = [
        check_place(&s.vault, &dest).map_or_else(|e| e, |_| Out::Done),
        write_text(&s.vault, &dest, PLAN_OUT),
        write_zip(&s.vault, &folder.join("Plán zahrady.zip"), "Plán zahrady.md", PLAN_OUT, &[(ZAHON, "záhon.png")]),
    ];
    assert!(r.iter().all(is_io), "check_place, text and zip are Io: {r:?}");
    assert_eq!(names(&s.out), Vec::<String>::new(), "the folder isn't made again, nothing is left");
}

/// Contract §4: a normal new file's permissions, not a temporary file's 0600; a replaced file's own aren't kept.
#[test]
fn fr_exp_02_ac9_exported_files_have_a_normal_new_files_permissions() {
    let s = setup();
    let mode = |p: &Path| std::fs::metadata(p).map(|m| format!("{:o}", m.mode() & 0o7777)).unwrap_or_else(|e| e.to_string());
    let private = |p: &Path, b: &[u8]| {
        std::fs::write(p, b).expect("setup: file");
        std::fs::set_permissions(p, std::fs::Permissions::from_mode(0o600)).expect("setup: chmod");
    };
    let plain = s.out.join("obyčejný.txt");
    std::fs::write(&plain, b"x").expect("setup: a normal new file");
    let want = mode(&plain);
    assert_ne!(want, "600", "setup: the umask lets others read a new file, else this test proves nothing");

    let made = s.out.join(".hotove.pdf");
    for round in ["new", "replacing a 0600 file"] {
        let (md, zip, pdf) = (s.out.join("Plán.md"), s.out.join("Plán.zip"), s.out.join("Plán.pdf"));
        if round != "new" {
            [&md, &zip, &pdf].into_iter().for_each(|p| private(p, b"stary"));
        }
        private(&made, b"%PDF-1.7 nove");
        let r = [write_text(&s.vault, &md, "nový\n"), write_zip(&s.vault, &zip, "Plán.md", "nový\n", &[(ZAHON, "záhon.png")]), place(&s.vault, &made, &pdf)];
        assert_eq!(r, [Out::Done, Out::Done, Out::Done], "{round}");
        assert_eq!(String::from_utf8_lossy(&read(&md)), "nový\n", "control, {round}: the text was written");
        assert_eq!(entry_names(&zip).len(), 2, "control, {round}: the zip was written");
        assert_eq!(read(&pdf), b"%PDF-1.7 nove", "control, {round}: the PDF was placed");
        assert_eq!([mode(&md), mode(&zip), mode(&pdf)], [want.clone(), want.clone(), want.clone()], "{round}: text, zip and PDF");
    }
}

#[test]
fn fr_exp_02_ac9_without_write_access_the_old_file_stays() {
    let s = setup();
    let (md, zip, pdf, made) = (s.out.join("Plán.md"), s.out.join("Plán.zip"), s.out.join("Plán.pdf"), s.out.join(".hotove.pdf"));
    let files = [(ZAHON, "záhon.png")];
    // With write access the same three calls work.
    std::fs::write(&made, b"stare PDF").expect("setup: made");
    let r = [write_text(&s.vault, &md, "starý text\n"), write_zip(&s.vault, &zip, "Plán.md", "starý text\n", &files), place(&s.vault, &made, &pdf)];
    assert_eq!(r, [Out::Done, Out::Done, Out::Done], "control: a writable folder");
    assert_eq!(String::from_utf8_lossy(&read(&md)), "starý text\n", "control: the text was written");
    assert_eq!(entry_names(&zip), ["Plán.md", "attachments/záhon.png"], "control: the zip was written");
    assert_eq!(read(&pdf), b"stare PDF", "control: the PDF was placed");
    std::fs::write(&made, b"nove PDF").expect("setup: made");
    let old = (read(&md), read(&zip), read(&pdf), names(&s.out));

    let locked = ReadOnly::new(&s.out);
    let r = [write_text(&s.vault, &md, "nový text\n"), write_zip(&s.vault, &zip, "Plán.md", "nový text\n", &files), place(&s.vault, &made, &pdf)];
    drop(locked);
    assert!(r.iter().all(is_io), "text, zip and PDF are Io: {r:?}");
    assert!((read(&md), read(&zip), read(&pdf)) == (old.0, old.1, old.2), "all three files keep their old bytes");
    assert_eq!(names(&s.out), old.3, "nothing was added");
}

/// An `hdiutil` image mounted in the test's temporary directory; detached by its own device when dropped.
struct SmallDisk {
    device: String,
    mount: PathBuf,
}
impl SmallDisk {
    fn new(dir: &Path) -> SmallDisk {
        let (image, mount) = (dir.join("disk.dmg"), dir.join("Plný disk"));
        std::fs::create_dir(&mount).expect("setup: mount point");
        let run = |args: &[&std::ffi::OsStr]| {
            let o = Command::new("/usr/bin/hdiutil").args(args).output().expect("setup: hdiutil");
            if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).into_owned()) } else { Err(String::from_utf8_lossy(&o.stderr).into_owned()) }
        };
        let create: [&std::ffi::OsStr; 10] = ["create".as_ref(), "-size".as_ref(), "8m".as_ref(), "-fs".as_ref(), "HFS+".as_ref(), "-layout".as_ref(), "NONE".as_ref(), "-volname".as_ref(), "TeggExport".as_ref(), image.as_os_str()];
        run(&create).unwrap_or_else(|e| panic!("setup: hdiutil create: {e}"));
        // On a loaded machine the attach can answer "Resource temporarily unavailable": again until it works, 30 s at most.
        let attach: [&std::ffi::OsStr; 7] = ["attach".as_ref(), "-nobrowse".as_ref(), "-noverify".as_ref(), "-noautofsck".as_ref(), "-mountpoint".as_ref(), mount.as_os_str(), image.as_os_str()];
        let deadline = Instant::now() + Duration::from_secs(30);
        let out = loop {
            match run(&attach) {
                Ok(out) => break out,
                Err(e) if Instant::now() >= deadline => panic!("setup: hdiutil attach: {e}"),
                Err(_) => std::thread::sleep(Duration::from_millis(500)), // fixed-wait: between two tries of the attach
            }
        };
        let device = out.split_whitespace().find(|w| w.starts_with("/dev/disk")).expect("setup: the attached device").to_string();
        SmallDisk { device, mount }
    }
    /// The folder's names without the ones macOS makes on a volume.
    fn names(&self) -> Vec<String> {
        names(&self.mount).into_iter().filter(|n| ![".fseventsd", ".Trashes", ".Spotlight-V100", ".TemporaryItems", ".DS_Store"].contains(&n.as_str())).collect()
    }
}
impl Drop for SmallDisk {
    fn drop(&mut self) {
        for force in [false, false, true, true, true] {
            let mut c = Command::new("/usr/bin/hdiutil");
            c.args(["detach", &self.device]).stdout(Stdio::null()).stderr(Stdio::null());
            if force {
                c.arg("-force");
            }
            if c.status().is_ok_and(|s| s.success()) {
                return;
            }
            std::thread::sleep(Duration::from_millis(500)); // fixed-wait: the volume may be busy for a moment
        }
        eprintln!("could not detach {} ({:?})", self.device, self.mount);
    }
}

#[test]
fn fr_exp_02_ac9_on_a_full_disk_the_old_file_stays() {
    let s = setup();
    write_raw(&s.vault, "_attachments/velký.png", &noise(4, 16 << 20));
    let disk = SmallDisk::new(&s.sb.base);
    let (md, zip) = (disk.mount.join("Plán.md"), disk.mount.join("Plán.zip"));
    let small = [(ZAHON, "záhon.png")];
    // While there is room, both work.
    let r = [write_text(&s.vault, &md, "starý text\n"), write_zip(&s.vault, &zip, "Plán.md", "starý text\n", &small)];
    assert_eq!(r, [Out::Done, Out::Done], "control: room on the disk");
    assert_eq!(String::from_utf8_lossy(&read(&md)), "starý text\n", "control: the text was written");
    assert_eq!(entry_names(&zip), ["Plán.md", "attachments/záhon.png"], "control: the zip was written");
    let old = (read(&md), read(&zip), disk.names());
    let kept = |what: &str| {
        assert!((read(&md), read(&zip)) == (old.0.clone(), old.1.clone()), "{what}: both files keep their old bytes");
        assert_eq!(disk.names(), old.2, "{what}: no temporary or half-written file is left");
    };

    // The disk (8 MB) fills up while the export is written.
    let r = write_text(&s.vault, &md, &"Žluťoučký kůň\n".repeat(1 << 20));
    assert!(is_io(&r), "a text larger than the disk is Io: {r:?}");
    kept("a text larger than the disk");
    let r = write_zip(&s.vault, &zip, "Plán.md", "nový text\n", &[(ZAHON, "záhon.png"), ("_attachments/velký.png", "velký.png")]);
    assert!(is_io(&r), "a zip larger than the disk is Io: {r:?}");
    kept("a zip larger than the disk");

    // The disk is full from the start.
    let filler = disk.mount.join("vypln");
    {
        use std::io::Write;
        let mut f = std::fs::File::create(&filler).expect("setup: filler");
        for chunk in [1 << 20, 4096] {
            let b = vec![7u8; chunk];
            while f.write_all(&b).is_ok() {}
        }
        let _ = f.sync_all();
    }
    let r = [write_text(&s.vault, &md, &"nový text\n".repeat(20_000)), write_zip(&s.vault, &zip, "Plán.md", "nový text\n", &small)];
    std::fs::remove_file(&filler).expect("setup: remove the filler");
    assert!(r.iter().all(is_io), "text and zip on a full disk are Io: {r:?}");
    kept("a full disk");
}

const KILL_TEST: &str = "fr_exp_02_ac9_killed_while_writing_the_old_file_stays";
const KILLS: usize = 40;

/// Version `k` of the exported text, about 2 MB; a cut or mixed one is recognized.
fn version_text(k: u64) -> String {
    let mut t = format!("verze {k}\n");
    let line = format!("Žluťoučký kůň úpěl ďábelské ódy, verze {k}.\n");
    while t.len() < 2 << 20 {
        t.push_str(&line);
    }
    t.push_str(&format!("konec verze {k}\n"));
    t
}
fn version_of(b: &[u8]) -> Option<u64> {
    let k = std::str::from_utf8(b).ok()?.strip_prefix("verze ")?.split('\n').next()?.parse().ok()?;
    (version_text(k).as_bytes() == b).then_some(k)
}
/// The version in a zip that `unzip` finds whole (every CRC), with both entries.
fn zip_version(zip: &Path) -> Option<u64> {
    let ok = Command::new("/usr/bin/unzip").arg("-tqq").arg(zip).stdout(Stdio::null()).stderr(Stdio::null()).status().expect("setup: unzip").success();
    if !ok || entry_names(zip) != ["Plan.md", "attachments/a.png"] {
        return None;
    }
    let o = Command::new("/usr/bin/unzip").arg("-p").arg(zip).arg("Plan.md").output().expect("setup: unzip");
    version_of(&o.stdout)
}

/// The writer: replaces `Plán.md` and `Plán.zip` and makes new files, over and over, until it is killed.
fn kill_child(base: &Path, first: u64) -> ! {
    let (vault, out) = (base.join("Můj trezor"), base.join("Venku"));
    std::fs::write(base.join(format!("ready-{first}")), b"").ok();
    let start = Instant::now();
    let mut k = first;
    while start.elapsed() < Duration::from_secs(20) {
        k += 1;
        let r = [
            write_text(&vault, &out.join("Plán.md"), &version_text(k)),
            write_text(&vault, &out.join(format!("Nový {k}.md")), &version_text(k)),
            write_zip(&vault, &out.join("Plán.zip"), "Plan.md", &version_text(k), &[(ZAHON, "a.png")]),
        ];
        if r != [Out::Done, Out::Done, Out::Done] {
            std::process::exit(3);
        }
    }
    std::process::exit(0)
}

#[test]
fn fr_exp_02_ac9_killed_while_writing_the_old_file_stays() {
    if let (Ok(base), Ok(first)) = (std::env::var("TEGG_EXPORT_KILL_DIR"), std::env::var("TEGG_EXPORT_KILL_FIRST")) {
        kill_child(Path::new(&base), first.parse().expect("first version"));
    }
    let s = setup();
    let (md, zip) = (s.out.join("Plán.md"), s.out.join("Plán.zip"));
    let r = [write_text(&s.vault, &md, &version_text(1)), write_zip(&s.vault, &zip, "Plan.md", &version_text(1), &[(ZAHON, "a.png")])];
    assert_eq!(r, [Out::Done, Out::Done], "control: both exports work");
    assert_eq!((version_of(&read(&md)), zip_version(&zip)), (Some(1), Some(1)), "control: both files hold version 1 before the first kill");

    let exe = std::env::current_exe().expect("test binary");
    let mut rng = Rng(0x5eed_2026_1222);
    let mut bad: Vec<String> = Vec::new();
    let mut mid_write = 0;
    for cycle in 0..KILLS {
        let first = 1000 * (cycle as u64 + 1);
        let ready = s.sb.base.join(format!("ready-{first}"));
        let mut child = Command::new(&exe)
            .args(["--exact", KILL_TEST, "--nocapture", "--test-threads=1"])
            .env("TEGG_EXPORT_KILL_DIR", &s.sb.base)
            .env("TEGG_EXPORT_KILL_FIRST", first.to_string())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
            .expect("setup: spawn the writer");
        let deadline = Instant::now() + Duration::from_secs(20);
        while !ready.exists() && Instant::now() < deadline {
            std::thread::sleep(Duration::from_micros(200)); // fixed-wait: polls for the writer's ready file
        }
        let started = ready.exists();
        std::thread::sleep(Duration::from_micros(rng.next() % 120_000)); // fixed-wait: the random moment of the kill (seeded)
        let early = child.try_wait().expect("setup: try_wait");
        let _ = child.kill(); // SIGKILL
        let _ = child.wait();
        assert!(started && early.is_none(), "cycle {cycle}: the writer runs until it is killed (started {started}, exit {early:?})");

        if version_of(&read(&md)).is_none() {
            bad.push(format!("cycle {cycle}: Plán.md is no complete version ({} bytes)", read(&md).len()));
        }
        if zip_version(&zip).is_none() {
            bad.push(format!("cycle {cycle}: Plán.zip is no complete version ({} bytes)", read(&zip).len()));
        }
        for n in names(&s.out) {
            let p = s.out.join(&n);
            if n.starts_with(".tegg-export-") && n.ends_with(".tmp") {
                mid_write += 1;
                std::fs::remove_file(&p).expect("setup: remove");
            } else if n.starts_with("Nový ") {
                if version_of(&read(&p)).is_none() {
                    bad.push(format!("cycle {cycle}: the new file {n} is half-written ({} bytes)", read(&p).len()));
                }
                std::fs::remove_file(&p).expect("setup: remove");
            } else if n != "Plán.md" && n != "Plán.zip" {
                bad.push(format!("cycle {cycle}: unexpected file {n}"));
            }
        }
        if bad.len() > 5 {
            break;
        }
    }
    assert_eq!(bad, Vec::<String>::new());
    assert!(mid_write > 0, "no kill of {KILLS} came while a temporary file was being written: the test proves nothing");
}

// ------------------------------------------------------------------------------------------------ FR-EXP-02 AC-10

#[test]
fn fr_exp_02_ac10_no_way_into_the_vault_is_accepted() {
    let s = setup();
    let base = &s.sb.base;
    symlink(&s.vault, base.join("Zkratka")).expect("setup: link to the vault");
    symlink(s.vault.join("Pages"), base.join("Stránky")).expect("setup: link to a folder in the vault");
    symlink(base.join("Stránky"), s.out.join("Dál")).expect("setup: link to a link");
    assert!(base.join("MŮJ TREZOR/pages").is_dir(), "setup: the test volume ignores letter case, as macOS does");
    let before = vault_state(&s.vault);
    let made = s.out.join(".hotove.pdf");

    let mut bad = Vec::new();
    for (what, vault, folder) in [
        ("the vault itself", &s.vault, s.vault.clone()),
        ("a folder in it", &s.vault, s.vault.join("Pages")),
        ("its .tegg", &s.vault, s.vault.join(".tegg")),
        ("a symlink to the vault", &s.vault, base.join("Zkratka")),
        ("a folder behind that symlink", &s.vault, base.join("Zkratka/Pages")),
        ("a symlink to a folder in the vault", &s.vault, base.join("Stránky")),
        ("a symlink to that symlink", &s.vault, s.out.join("Dál")),
        ("other letter case", &s.vault, base.join("MŮJ TREZOR")),
        ("other letter case, a folder", &s.vault, base.join("můj Trezor/PAGES")),
        ("decomposed letters", &s.vault, base.join("Mu\u{30A}j trezor/Pages")),
        ("a way through ..", &s.vault, s.out.join("../Můj trezor/Pages")),
        ("the vault opened through a symlink", &base.join("Zkratka"), s.vault.join("Pages")),
        ("the vault opened in other letter case", &base.join("MŮJ TREZOR"), s.vault.join("Pages")),
    ] {
        for name in ["Nový export.md", "Plán zahrady.md"] {
            let dest = folder.join(name);
            std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");
            let r = [
                ("check_place", check_place(vault, &dest).map_or_else(|e| e, |_| Out::Done)),
                ("write_text", write_text(vault, &dest, "x")),
                ("write_zip", write_zip(vault, &dest, "x.md", "x", &[(ZAHON, "záhon.png")])),
                ("place", place(vault, &made, &dest)),
            ];
            bad.extend(r.iter().filter(|(_, o)| *o != Out::InVault).map(|(f, o)| format!("{what}, {name}: {f} answered {o:?}")));
            bad.extend(vault_changes(&s.vault, &before).into_iter().map(|c| format!("{what}, {name}: {c:?} changed in the vault")));
        }
    }
    assert!(bad.is_empty(), "every one is InVault and writes nothing; {} wrong answers, the first: {:#?}", bad.len(), &bad[..bad.len().min(8)]);
}

/// macOS shows the same folder under `/System/Volumes/Data` too, and resolving the path doesn't undo that (contract §4:
/// folders are compared by device and inode).
#[test]
fn fr_exp_02_ac10_the_data_volumes_path_does_not_hide_the_vault() {
    let s = setup();
    let on_data = |p: &Path| Path::new("/System/Volumes/Data").join(p.strip_prefix("/").expect("setup: absolute"));
    let same = |a: &Path, b: &Path| std::fs::metadata(a).ok().map(|m| (m.dev(), m.ino())) == std::fs::metadata(b).ok().map(|m| (m.dev(), m.ino()));
    let vault = on_data(&s.vault);
    assert!(vault.is_dir(), "setup: {vault:?} exists");
    assert!(same(&vault, &s.vault), "setup: {vault:?} is the vault's own folder");
    let before = vault_state(&s.vault);

    // A folder outside the vault is accepted under that path as well.
    let dest = on_data(&s.out).join("Plán zahrady.md");
    assert_eq!(write_text(&s.vault, &dest, PLAN_OUT), Out::Done);
    assert_eq!(String::from_utf8_lossy(&read(&s.out.join("Plán zahrady.md"))), PLAN_OUT, "control: a folder outside the vault takes the export");

    let made = s.out.join(".hotove.pdf");
    for (what, opened, folder) in [
        ("the vault", &s.vault, vault.clone()),
        ("a folder in it", &s.vault, vault.join("Pages")),
        ("the vault opened through that path", &vault, s.vault.join("Pages")),
    ] {
        let dest = folder.join("Nový export.md");
        std::fs::write(&made, b"%PDF-1.7 hotovo").expect("setup: made");
        let r = [
            check_place(opened, &dest).map_or_else(|e| e, |_| Out::Done),
            write_text(opened, &dest, "x"),
            write_zip(opened, &dest, "x.md", "x", &[(ZAHON, "záhon.png")]),
            place(opened, &made, &dest),
        ];
        assert!(r.iter().all(|o| *o == Out::InVault), "{what}: check_place, text, zip and PDF are InVault: {r:?}");
        assert_eq!(vault_changes(&s.vault, &before), Vec::<String>::new(), "{what}: nothing changed in the vault");
    }
}

#[test]
fn fr_exp_02_ac10_places_outside_the_vault_are_accepted() {
    let s = setup();
    let before = vault_state(&s.vault);
    // A name that only starts like the vault's, the folder that holds the vault, and a link to a folder outside.
    std::fs::create_dir(s.sb.base.join("Můj trezor 2")).expect("setup: folder");
    symlink(&s.out, s.sb.base.join("Zkratka ven")).expect("setup: link");
    for (folder, real) in [
        (s.sb.base.join("Zkratka ven"), s.out.clone()),
        (s.sb.base.join("Můj trezor 2"), s.sb.base.join("Můj trezor 2")),
        (s.sb.base.clone(), s.sb.base.clone()),
    ] {
        let dest = folder.join("Plán zahrady.md");
        assert_eq!(check_place(&s.vault, &dest), Ok(real.join("Plán zahrady.md")), "the real place of {dest:?}");
        assert_eq!(write_text(&s.vault, &dest, PLAN_OUT), Out::Done, "{dest:?}");
        assert_eq!(read(&real.join("Plán zahrady.md")), PLAN_OUT.as_bytes(), "{dest:?} was written");
    }
    assert_eq!(vault_changes(&s.vault, &before), Vec::<String>::new(), "the vault is unchanged");
}
