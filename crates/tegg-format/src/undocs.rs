//! Slice SM-1 (docs/contracts/standard-markdown.md §1, FR-FMT-14 AC-10, AC-11, D-3116): undoing what Google Docs adds to a
//! Markdown file it saves. The twin of `undocs` in `@tegg/doc`.

use std::borrow::Cow;

/// The text without Docs' additions; `text` itself when it hasn't the Docs mark. STUB (red): nothing is right yet.
pub fn undocs(_text: &str) -> Cow<'_, str> {
    Cow::Borrowed("SM-1: not built")
}
