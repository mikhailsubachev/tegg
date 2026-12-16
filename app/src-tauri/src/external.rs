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

/// Stub (red tests first, D-61): only what `open_external` did before D-3327.
pub fn plan_open(url: &str) -> Result<OpenPlan, OpenRefusal> {
    let lower = url.trim().to_ascii_lowercase();
    if ["https://", "http://", "mailto:"].iter().any(|s| lower.starts_with(s)) {
        return Ok(OpenPlan::Url(url.trim().to_string()));
    }
    Err(OpenRefusal::Unsupported)
}
