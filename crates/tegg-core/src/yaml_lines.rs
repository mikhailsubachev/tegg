//! The line scanner of the vault's hand-editable YAML files (`.tegg/pinned.yml`, `.tegg/queries/*.yml`): lines with
//! their own line endings, keys and block-list dashes by column, flow collections, document markers. Moved unchanged
//! from the removed presets module (slice GP, docs/contracts/v1-graph.md §20.7, D-2913); used by `pinned.rs` and
//! `queries_q.rs`.

/// The 1-based line where the outermost flow collection still open at character `at` started, if any: a parser
/// error inside an unclosed `[` or `{` is reported on the line that opened it (FR-GRP-02 AC-19: `invalid-yaml`'s
/// unclosed list on line 5, where `yaml_rust2` stops on line 6).
pub(crate) fn open_flow_line(text: &str, at: usize) -> Option<usize> {
    let mut stack: Vec<usize> = Vec::new();
    for (n, line) in text.split_inclusive('\n').enumerate() {
        let mut quote: Option<char> = None;
        let mut prev = ' ';
        for c in line.chars() {
            match quote {
                Some(q) => {
                    if c == q {
                        quote = None;
                    }
                }
                None => match c {
                    '#' if prev == ' ' || prev == '\t' => break,
                    '"' | '\'' if !stack.is_empty() || prev == ' ' => quote = Some(c),
                    '[' | '{' => stack.push(n + 1),
                    ']' | '}' => {
                        stack.pop();
                    }
                    _ => {}
                },
            }
            prev = c;
        }
        let consumed: usize = text.split_inclusive('\n').take(n + 1).map(|l| l.chars().count()).sum();
        if consumed > at {
            break;
        }
    }
    stack.first().copied()
}

// ------------------------------------------------------------------------------------------------ the line scanner

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Line {
    pub(crate) body: String,
    /// `""`, `"\n"` or `"\r\n"`.
    pub(crate) eol: String,
}

pub(crate) fn split(text: &str) -> Vec<Line> {
    text.split_inclusive('\n')
        .map(|part| {
            let body = part.strip_suffix("\r\n").or_else(|| part.strip_suffix('\n')).unwrap_or(part);
            Line { body: body.to_string(), eol: part[body.len()..].to_string() }
        })
        .collect()
}

pub(crate) fn join(lines: &[Line]) -> String {
    lines.iter().map(|l| format!("{}{}", l.body, l.eol)).collect()
}

pub(crate) fn indent(body: &str) -> usize {
    body.len() - body.trim_start_matches(' ').len()
}
pub(crate) fn blank(body: &str) -> bool {
    body.trim().is_empty()
}
pub(crate) fn comment(body: &str) -> bool {
    body.trim_start().starts_with('#')
}
/// A content line (not blank, not a comment).
pub(crate) fn content(body: &str) -> bool {
    !blank(body) && !comment(body)
}
/// A block sequence entry at column `at`: `-` followed by a space or the end of the line.
pub(crate) fn dash_at(body: &str, at: usize) -> bool {
    let rest = &body[at.min(body.len())..];
    rest == "-" || rest.starts_with("- ")
}

/// The mapping key starting at byte `at` of `body`: (key, byte index of its `:`).
pub(crate) fn key_at(body: &str, at: usize) -> Option<(String, usize)> {
    let s = body.get(at..)?;
    let (key, after) = match s.chars().next()? {
        q @ ('"' | '\'') => {
            let end = closing_quote(s, q)?;
            let inner = &s[1..end];
            let key = if q == '\'' { inner.replace("''", "'") } else { serde_json::from_str::<String>(&s[..=end]).unwrap_or_else(|_| inner.to_string()) };
            (key, end + 1)
        }
        _ => {
            let mut i = 0;
            loop {
                let rel = s[i..].find(':')?;
                let c = i + rel;
                if s[c + 1..].is_empty() || s[c + 1..].starts_with([' ', '\t']) {
                    break (s[..c].trim_end().to_string(), c);
                }
                i = c + 1;
            }
        }
    };
    let rest = &s[after..];
    let colon = after + (rest.len() - rest.trim_start_matches([' ', '\t']).len());
    (s[colon..].starts_with(':')).then(|| (key, at + colon))
}

/// The byte index of the quote closing the quoted scalar that starts `s` (on one line).
pub(crate) fn closing_quote(s: &str, q: char) -> Option<usize> {
    let b = s.as_bytes();
    let mut i = 1;
    while i < b.len() {
        if q == '"' && b[i] == b'\\' {
            i += 2;
            continue;
        }
        if b[i] == q as u8 {
            if q == '\'' && b.get(i + 1) == Some(&b'\'') {
                i += 2;
                continue;
            }
            return Some(i);
        }
        i += 1;
    }
    None
}

/// The byte after the flow collection starting `s[0]` (`[` or `{`) closes, within `s`; None when it continues.
/// `depth` and `quote` carry the state across lines.
pub(crate) fn flow_end(s: &str, depth: &mut i32, quote: &mut Option<char>) -> Option<usize> {
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        match *quote {
            Some('"') => {
                if c == b'\\' {
                    i += 1;
                } else if c == b'"' {
                    *quote = None;
                }
            }
            Some(_) => {
                if c == b'\'' {
                    if b.get(i + 1) == Some(&b'\'') {
                        i += 1;
                    } else {
                        *quote = None;
                    }
                }
            }
            None => match c {
                b'"' => *quote = Some('"'),
                b'\'' => *quote = Some('\''),
                b'[' | b'{' => *depth += 1,
                b']' | b'}' => {
                    *depth -= 1;
                    if *depth == 0 {
                        return Some(i + 1);
                    }
                }
                b'#' if i > 0 && (b[i - 1] == b' ' || b[i - 1] == b'\t') => return None, // a comment ends the line
                _ => {}
            },
        }
        i += 1;
    }
    None
}

/// Inserts `new` after line `after` (None: at the start), keeping a missing final newline missing.
pub(crate) fn insert_after(lines: &mut Vec<Line>, after: Option<usize>, new: Vec<String>, eol: &str) {
    let at = after.map_or(0, |a| a + 1);
    let mut add: Vec<Line> = new.into_iter().map(|body| Line { body, eol: eol.to_string() }).collect();
    if let Some(a) = after {
        if lines[a].eol.is_empty() {
            lines[a].eol = eol.to_string();
            if let Some(l) = add.last_mut() {
                l.eol.clear();
            }
        }
    }
    lines.splice(at..at, add);
}

/// The file's line ending: the first one it has, else LF.
pub(crate) fn file_eol(lines: &[Line]) -> String {
    lines.iter().map(|l| l.eol.clone()).find(|e| !e.is_empty()).unwrap_or_else(|| "\n".into())
}

/// `body` is the document marker `m` (`---` or `...`) at column 0, alone or before a space.
pub(crate) fn doc_marker(body: &str, m: &str) -> bool {
    body.strip_prefix(m).is_some_and(|r| r.is_empty() || r.starts_with([' ', '\t']))
}

/// Whether the text holds more than one YAML document: a `---` after content (or a second one), or a `...`.
pub(crate) fn several_documents(lines: &[Line]) -> bool {
    let mut started = false;
    for l in lines {
        let b = &l.body;
        if !content(b) || (!started && b.starts_with('%')) {
            continue;
        }
        if doc_marker(b, "...") || (doc_marker(b, "---") && started) {
            return true;
        }
        started = true;
    }
    false
}

/// The number of leading lines `version: 1` goes after: comments, `%` directives and the first `---` line (alone or
/// with a comment).
pub(crate) fn prelude(lines: &[Line]) -> usize {
    let mut started = false;
    let mut n = 0;
    for l in lines {
        let b = &l.body;
        let start = doc_marker(b, "---") && b[3..].trim_start().chars().next().is_none_or(|c| c == '#');
        if comment(b) || (!started && (b.starts_with('%') || start)) {
            started |= start;
            n += 1;
        } else {
            break;
        }
    }
    n
}
