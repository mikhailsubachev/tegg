//! Relative link targets (docs/contracts/standard-markdown.md §3, D-155, D-298, D-3168): a target that starts with `./`
//! or `../` is a path from the linking note's folder, for notes and files alike. The twin of `resolveFrom` in
//! `@tegg/doc`; every resolver (the index, `link_resolve`, media files) uses this one function.

/// What a link target says about its path.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RelativeTarget {
    /// Not a relative target: the other link rules apply.
    No,
    /// The vault path it names, as written (the case and Unicode form are the caller's to fold).
    Path(String),
    /// It leaves the vault, or names no file (a `/` at its end too).
    Outside,
}

/// Standard-markdown §3 rule 4 (D-3109, D-3163): the name a relative target is looked up by when no file is at its path:
/// a date names the day, anything else is read as `[[name]]` is.
pub fn name_of(target: &str) -> &str {
    let name = target.rsplit('/').next().unwrap_or(target);
    name.len().checked_sub(3).filter(|&i| name.get(i..).is_some_and(|e| e.eq_ignore_ascii_case(".md"))).map_or(name, |i| &name[..i])
}

/// The date a link target names (D-332, standard-markdown §3), without alias and fragment: `2026-10-16` itself, or the
/// file name of a relative path (`../Daily/2026-10-16.md`).
pub fn date_of(target: &str) -> Option<chrono::NaiveDate> {
    let t = target.split(['|', '#']).next().unwrap_or("").trim();
    crate::date::parse_date(if crate::standard::is_relative(t) { name_of(t) } else { t })
}

/// `target` is decoded, without alias and fragment; `folder` is the linking note's folder (`""` for the vault's root).
pub fn relative_target(folder: &str, target: &str) -> RelativeTarget {
    if !target.starts_with("./") && !target.starts_with("../") {
        return RelativeTarget::No;
    }
    if target.ends_with('/') {
        return RelativeTarget::Outside;
    }
    let mut out: Vec<&str> = Vec::new();
    for seg in folder.split('/').chain(target.split('/')) {
        match seg {
            "" | "." => {}
            ".." => {
                if out.pop().is_none() {
                    return RelativeTarget::Outside;
                }
            }
            s => out.push(s),
        }
    }
    if out.is_empty() {
        return RelativeTarget::Outside;
    }
    RelativeTarget::Path(out.join("/"))
}
