//! What `open_external` does with a URL (docs/contracts/ms3-shell.md §11.1; NFR-SEC-01 AC-9, D-145, D-3327): pure
//! apart from looking at the path, so the host tests can run it.
use std::path::PathBuf;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OpenPlan {
    /// `http`, `https` or `mailto`: the default handler opens it.
    Url(String),
    /// A folder: Finder shows its contents.
    Folder(PathBuf),
    /// Anything else on disk: Finder selects it; it is never launched.
    Reveal(PathBuf),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum OpenRefusal {
    Unsupported,
    NotFound,
}

pub fn plan_open(url: &str) -> Result<OpenPlan, OpenRefusal> {
    let url = url.trim();
    let lower = url.to_ascii_lowercase();
    if ["https://", "http://", "mailto:"].iter().any(|s| lower.starts_with(s)) {
        return Ok(OpenPlan::Url(url.to_string()));
    }
    let path = local_path(url).ok_or(OpenRefusal::Unsupported)?;
    // The path without `.`, `//` and a trailing `/`: with a trailing slash the file system would follow a symbolic
    // link, and the link itself is what Finder must select. `..` depends on links, so the file system resolves it, but
    // for the last name, which may be a link.
    let mut names: Vec<&str> = path.split('/').filter(|s| !s.is_empty() && *s != ".").collect();
    let last = names.pop_if(|s| *s != "..");
    let mut plain = PathBuf::from(format!("/{}", names.join("/")));
    if names.contains(&"..") {
        plain = std::fs::canonicalize(&plain).map_err(|_| OpenRefusal::NotFound)?;
    }
    plain.extend(last);
    let meta = std::fs::symlink_metadata(&plain).map_err(|_| OpenRefusal::NotFound)?;
    // An app is a folder too: only a folder whose name has no extension, and that isn't laid out as a bundle, is opened.
    let bundle = plain.extension().is_some() || plain.join("Contents/Info.plist").exists();
    Ok(if meta.is_dir() && !bundle { OpenPlan::Folder(plain) } else { OpenPlan::Reveal(plain) })
}

/// The decoded absolute path of a local `file:` URL (`file:///…`, `file://localhost/…`), without `?…` and `#…`.
fn local_path(url: &str) -> Option<String> {
    let rest = url.get(..7).filter(|s| s.eq_ignore_ascii_case("file://")).map(|_| &url[7..])?;
    let slash = rest.find('/')?;
    let (host, path) = rest.split_at(slash);
    if !host.is_empty() && !host.eq_ignore_ascii_case("localhost") {
        return None;
    }
    let path = path.split(['?', '#']).next()?;
    let mut bytes = Vec::with_capacity(path.len());
    let raw = path.as_bytes();
    let hex = |i: usize| raw.get(i).and_then(|b| (*b as char).to_digit(16));
    let mut i = 0;
    while i < raw.len() {
        match (raw[i], hex(i + 1), hex(i + 2)) {
            (b'%', Some(a), Some(b)) => {
                bytes.push((a * 16 + b) as u8);
                i += 3;
            }
            (b, ..) => {
                bytes.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8(bytes).ok().filter(|p| !p.contains('\0'))
}
