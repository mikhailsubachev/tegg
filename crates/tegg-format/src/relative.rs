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
    /// It leaves the vault, or names no file.
    Outside,
}

/// `target` is decoded, without alias and fragment; `folder` is the linking note's folder (`""` for the vault's root).
pub fn relative_target(folder: &str, target: &str) -> RelativeTarget {
    if !target.starts_with("./") && !target.starts_with("../") {
        return RelativeTarget::No;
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
