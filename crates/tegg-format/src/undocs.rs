//! Slice SM-1 (docs/contracts/standard-markdown.md §1, FR-FMT-14 AC-10, AC-11, D-3116): undoing what Google Docs adds to a
//! Markdown file it saves. The twin of `undocs.ts` in `@tegg/doc`: the same scanner, step by step. Change them together.

use std::borrow::Cow;
use std::sync::LazyLock;

use regex::Regex;

use crate::extract::frontmatter_is_map;
use crate::standard::callout_label;

macro_rules! re {
    ($name:ident, $re:expr) => {
        static $name: LazyLock<Regex> = LazyLock::new(|| Regex::new($re).expect("regex"));
    };
}
re!(FIRST, r"^[^\s:#-][^:\n]*:(?: |\n)");
re!(JOINED, r"^(?:#{1,6} )?[^\s:#-][^:]*: .* (?:id|type|title|description|aliases|tags|created|modified|source|review|captured):(?: |$)");
re!(CLOSE, r"\n---[ \t]*(?:\n|$)");
re!(HEADER, r"(?s)^( *)(- |[^ \t:][^:]*:(?: |$))(.*)$");
re!(KEY_ONLY, r"^[^\n]*: *$");
re!(ITEM, r"^ *- ");
re!(CLOSES, r"^ *(?:,|$)");
re!(SCHEME, r"^[A-Za-z][A-Za-z0-9+.-]*://");
re!(HTML_BLOCK, r"(?i)^<(?:!--|/?(?:address|article|aside|base|basefont|blockquote|body|caption|center|col|colgroup|dd|details|dialog|dir|div|dl|dt|fieldset|figcaption|figure|footer|form|frame|frameset|h[1-6]|head|header|hr|html|iframe|legend|li|link|main|menu|menuitem|nav|noframes|ol|optgroup|option|p|param|pre|script|section|source|style|summary|table|tbody|td|textarea|tfoot|th|thead|title|tr|track|ul)(?:[ \t/>]|$)|/?[a-z][a-z0-9-]*(?:[ \t][^<>]*)?>[ \t]*$)");
re!(LIST_ITEM, r"^ {0,3}(?:[-*+]|[0-9]{1,9}[.)])(?: |$)");
re!(MARKER, r"^(?:[-*+]|[0-9]{1,9}[.)]) +");
re!(QUOTE, r"^ {0,3}>");
re!(INDENTED, r"^(?: {4}| {0,3}\t)");
re!(TAG, r"^(?:[\p{L}\p{M}\p{N}_\-/]|\\[_-])+");
re!(TAG_NON_DIGIT, r"[\p{L}_\-/]");
re!(WORD_END, r"[\p{L}\p{M}\p{N}]$");
re!(HTML_TAG, r"^</?[A-Za-z][^<>\n]*>");

fn punct(b: Option<&u8>) -> bool {
    b.is_some_and(u8::is_ascii_punctuation)
}

fn space(c: char) -> bool {
    matches!(c, ' ' | '\t' | '\r' | '\n' | '\u{a0}' | '\u{2000}'..='\u{200a}' | '\u{202f}' | '\u{3000}')
}

fn blank(s: &str) -> bool {
    s.bytes().all(|b| matches!(b, b' ' | b'\t' | b'\r'))
}

fn char_at(s: &str, i: usize) -> Option<char> {
    s.get(i..).and_then(|t| t.chars().next())
}

/// The text without Docs' additions; `text` itself when it hasn't the Docs mark or its header stays unreadable.
pub fn undocs(text: &str) -> Cow<'_, str> {
    let bom = if text.starts_with('\u{feff}') { "\u{feff}" } else { "" };
    let Some(rest) = text[bom.len()..].strip_prefix("---\n\n") else { return Cow::Borrowed(text) };
    let rest = rest.trim_start_matches('\n');
    if !FIRST.is_match(rest) {
        return Cow::Borrowed(text);
    }
    let Some(close) = CLOSE.find(rest) else { return Cow::Borrowed(text) };
    let end = close.start() + 1;
    let head = format!("{bom}---\n{}---\n", header(&rest[..end]));
    if !frontmatter_is_map(&head) {
        return Cow::Borrowed(text);
    }
    Cow::Owned(format!("{}{}", &head[..head.len() - 1], body(&rest[end + 3..])))
}

/// Whether Google Docs joined the lines of this text's header into one (docs/archive/plans/sm-standard-markdown-plan.md, D-3208):
/// Docs' mark, then two or more of Tegg's keys on the first line, as a paragraph or as a heading. `text` is after `undocs`.
pub fn joined_header(text: &str) -> bool {
    let Some(rest) = text.trim_start_matches('\u{feff}').strip_prefix("---\n\n") else { return false };
    let first = rest.trim_start_matches('\n').lines().next().unwrap_or_default();
    JOINED.is_match(first) && !frontmatter_is_map(text)
}

/// Backslashes before ASCII punctuation removed.
fn plain(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    while let Some(c) = char_at(s, i) {
        if c == '\\' && punct(b.get(i + 1)) {
            out.push(b[i + 1] as char);
            i += 2;
        } else {
            out.push(c);
            i += c.len_utf8();
        }
    }
    out
}

// ---------------------------------------------------------------- [T](U) where U is T (H3, B4)

/// A link at `i` whose text is its own web or e-mail address (D-3174): the address, and where the link ends.
fn own_address(s: &str, i: usize) -> Option<(String, usize)> {
    let b = s.as_bytes();
    if b.get(i) != Some(&b'[') {
        return None;
    }
    let mut j = i + 1;
    while j < b.len() && !matches!(b[j], b']' | b'[' | b'\n') {
        j += if b[j] == b'\\' && punct(b.get(j + 1)) { 2 } else { 1 };
    }
    if b.get(j) != Some(&b']') || b.get(j + 1) != Some(&b'(') || j == i + 1 {
        return None;
    }
    let from = j + 2;
    let mut depth = 0usize;
    let mut close = None;
    for (k, c) in s[from..].char_indices() {
        match c {
            '(' => depth += 1,
            ')' if depth == 0 => {
                close = Some(from + k);
                break;
            }
            ')' => depth -= 1,
            c if space(c) => return None,
            _ => {}
        }
    }
    let close = close?;
    let address = plain(&s[i + 1..j]);
    let url = &s[from..close];
    let own = url.strip_prefix("mailto:") == Some(address.as_str()) || (url == address && SCHEME.is_match(url));
    own.then_some((address, close + 1))
}

// ---------------------------------------------------------------- the header (H1…H5)

fn header(text: &str) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut out = Vec::with_capacity(lines.len());
    for (i, line) in lines.iter().enumerate() {
        // H1: the empty line between `key:` and its first item.
        if line.is_empty() && i > 0 && KEY_ONLY.is_match(lines[i - 1]) && ITEM.is_match(lines.get(i + 1).unwrap_or(&"")) {
            continue;
        }
        out.push(header_line(line));
    }
    out.join("\n")
}

fn header_line(raw: &str) -> String {
    let b = raw.as_bytes();
    let mut line = String::with_capacity(raw.len());
    let mut i = 0;
    while let Some(c) = char_at(raw, i) {
        if let Some((address, end)) = own_address(raw, i) {
            line.push_str(&address);
            i = end;
        } else if c == '\\' && punct(b.get(i + 1)) {
            line.push_str(&raw[i..i + 2]);
            i += 2;
        } else {
            line.push(c);
            i += c.len_utf8();
        }
    }
    let Some(m) = HEADER.captures(&line) else { return plain(&line) };
    let v = if &m[2] == "- " { m.get(3).map_or("", |v| v.as_str()).trim_end_matches([' ', '\t']) } else { m.get(3).map_or("", |v| v.as_str()) };
    format!("{}{}{}", &m[1], plain(&m[2]), value(v))
}

/// H4, H5: a value without Docs' backslashes; a quoted one, and a quoted item of a list in brackets, stays valid YAML.
fn value(v: &str) -> String {
    let t = v.trim_end_matches([' ', '\t']);
    let tail = &v[t.len()..];
    if t.starts_with('"') {
        return quoted(t) + tail;
    }
    let open = if t.starts_with("\\[") { 2 } else { usize::from(t.starts_with('[')) };
    let shut = if t.ends_with("\\]") { 2 } else { usize::from(t.ends_with(']')) };
    if open > 0 && shut > 0 && t.len() >= open + shut {
        return format!("[{}]{tail}", items(&t[open..t.len() - shut]));
    }
    plain(t) + tail
}

fn own_escape(b: &[u8]) -> bool {
    match b {
        [b'n' | b't', ..] => true,
        [b'x', b'2', b'2', ..] | [b'x', b'5', b'C' | b'c', ..] | [b'x', b'7', b'F' | b'f', ..] => true,
        [b'x', b'0' | b'1' | b'8' | b'9', h, ..] => h.is_ascii_hexdigit(),
        _ => false,
    }
}

fn quoted(t: &str) -> String {
    let whole = t.len() > 1 && t.ends_with('"');
    let inner = if whole { &t[1..t.len() - 1] } else { &t[1..] };
    let b = inner.as_bytes();
    let mut out = String::from("\"");
    let mut i = 0;
    while let Some(mut c) = char_at(inner, i) {
        if c == '\\' {
            if !punct(b.get(i + 1)) {
                out.push(c);
                i += 1;
                continue;
            }
            i += 1;
            c = b[i] as char;
        }
        // D-3195: Tegg writes `\n`, `\t`, `\x22`, `\x5C` and control characters so; Docs doubled their backslash.
        if c == '\\' && own_escape(&b[i + 1..]) {
            out.push(c);
            i += 1;
            continue;
        }
        match c {
            '\\' => out.push_str("\\\\"),
            '"' if whole => out.push_str("\\\""),
            c => out.push(c),
        }
        i += c.len_utf8();
    }
    if whole {
        out.push('"');
    }
    out
}

fn items(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::new();
    let mut i = 0;
    let spaces = |i: &mut usize, out: &mut String| {
        while b.get(*i) == Some(&b' ') {
            out.push(' ');
            *i += 1;
        }
    };
    while i < s.len() {
        spaces(&mut i, &mut out);
        let mut end = i;
        if b.get(i) == Some(&b'"') {
            // The item's closing quote is the first one before a comma or the end.
            end = i + 1;
            while end < s.len() && !(b[end] == b'"' && CLOSES.is_match(&s[end + 1..])) {
                end += 1;
            }
            end = (end + 1).min(s.len());
            out.push_str(&quoted(&s[i..end]));
        } else {
            while end < s.len() && b[end] != b',' {
                end += 1;
            }
            out.push_str(&plain(&s[i..end]));
        }
        i = end;
        spaces(&mut i, &mut out);
        if b.get(i) == Some(&b',') {
            out.push(',');
            i += 1;
        }
    }
    out
}

// ---------------------------------------------------------------- the body (B1…B5)

#[derive(PartialEq)]
enum Html {
    Blank,
    Comment,
}

/// Which lines hold code, display math or HTML blocks: nothing is undone there.
fn protected_lines(lines: &[&str]) -> Vec<bool> {
    let mut out = Vec::with_capacity(lines.len());
    let mut fence: Option<(u8, usize, bool)> = None; // mark, length, in a quote
    let mut dollars = false;
    let mut html: Option<Html> = None;
    let (mut list, mut code, mut was_blank) = (false, false, true);
    for line in lines {
        let inner = line.trim_start_matches([' ', '\t', '>']);
        let is_quote = QUOTE.is_match(line);
        let empty = blank(line);
        let mut held = true;
        if fence.is_some_and(|f| f.2) && !is_quote {
            fence = None;
        }
        if let Some((mark, length, _)) = fence {
            let run = run_of(inner, mark);
            if run >= length && blank(&inner[run..]) {
                fence = None;
            }
        } else if dollars {
            dollars = !inner.contains("$$");
        } else if let Some(h) = &html {
            if if *h == Html::Comment { line.contains("-->") } else { empty } {
                html = None;
            }
            if html.is_none() && empty {
                held = false;
            }
        } else {
            let start = MARKER.find(inner).map_or(inner, |m| &inner[m.end()..]);
            let mark = start.bytes().next().filter(|c| matches!(c, b'`' | b'~'));
            let run = mark.map_or(0, |m| run_of(start, m));
            let indented = INDENTED.is_match(line) && !empty;
            if run >= 3 && !(mark == Some(b'`') && start[run..].contains('`')) {
                fence = mark.map(|m| (m, run, is_quote));
            } else if indented && !list && (was_blank || code) {
                out.push(true);
                code = true;
                was_blank = false;
                continue;
            } else if let Some(rest) = start.strip_prefix("$$") {
                dollars = !rest.contains("$$");
            } else if HTML_BLOCK.is_match(start) {
                html = if !start.starts_with("<!--") {
                    Some(Html::Blank)
                } else if start.contains("-->") {
                    None
                } else {
                    Some(Html::Comment)
                };
            } else {
                held = false;
            }
            if !empty {
                if LIST_ITEM.is_match(line) {
                    list = true;
                } else if was_blank && !line.starts_with([' ', '\t']) {
                    list = false;
                }
            }
        }
        if !empty {
            code = false;
        }
        was_blank = empty;
        out.push(held);
    }
    out
}

fn run_of(s: &str, c: u8) -> usize {
    s.bytes().take_while(|b| *b == c).count()
}

fn body(text: &str) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let held = protected_lines(&lines);
    let mut out: Vec<String> = Vec::new();
    // Runs of lines that aren't held are scanned together: a comment or a code span can cross a line break.
    let mut i = 0;
    while i < lines.len() {
        let mut j = i;
        while j < lines.len() && held[j] == held[i] {
            j += 1;
        }
        let part = lines[i..j].join("\n");
        out.push(if held[i] { part } else { inline(&part) });
        i = j;
    }
    callouts(&out.join("\n"), &held)
}

/// B1…B4 in one pass over the text as Docs wrote it.
fn inline(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = String::with_capacity(s.len());
    let mut i = 0;
    let mut line_start = 0;
    // Where the backslash of a highlight's closing `\==` is dropped.
    let mut closing = None;
    let eol = |at: usize| s[at..].find('\n').map_or(s.len(), |e| at + e);
    while let Some(c) = char_at(s, i) {
        if c == '\n' {
            out.push(c);
            i += 1;
            line_start = i;
            continue;
        }
        let skip = skip_at(s, i);
        if skip > i {
            out.push_str(&s[i..skip]);
            if let Some(nl) = s[i..skip].rfind('\n') {
                line_start = i + nl + 1;
            }
            i = skip;
            continue;
        }
        if c == '\\' {
            if closing == Some(i) {
                i += 1;
                continue;
            }
            // B2: `\[\[…\]\]`, `\!\[\[…\]\]`
            let bang = if b.get(i + 1) == Some(&b'!') { 2 } else { 0 };
            if b[i + bang..].starts_with(b"\\[\\[") {
                let from = i + bang + 4;
                let line_end = eol(i);
                let first = char_at(s, from).map_or(from, |c| from + c.len_utf8());
                if let Some(e) = s.get(first..line_end).and_then(|t| t.find("\\]\\]")) {
                    let inner = &s[from..first + e];
                    let in_table = s[line_start..].trim_start_matches([' ', '\t']).starts_with('|');
                    let name = if in_table { inner.split("\\|").map(plain).collect::<Vec<_>>().join("\\|") } else { plain(inner) };
                    out.push_str(if bang > 0 { "![[" } else { "[[" });
                    out.push_str(&name);
                    out.push_str("]]");
                    i = first + e + 4;
                    continue;
                }
            }
            // B1: `\#tag` where a tag could start
            if b.get(i + 1) == Some(&b'#') && s[..i].chars().next_back().is_none_or(|p| space(p) || p == '(') {
                let name = TAG.find(&s[i + 2..]).map_or("", |m| m.as_str());
                if TAG_NON_DIGIT.is_match(name) {
                    out.push('#');
                    out.push_str(&name.replace('\\', ""));
                    i += 2 + name.len();
                    continue;
                }
            }
            // B3: `\==…==`, `\==…\==` on one line; a longer run of `=` is no highlight
            if b[i + 1..].starts_with(b"==") && b.get(i + 3) != Some(&b'=') {
                let from = i + 3;
                let line_end = eol(i);
                let first = char_at(s, from).map_or(from, |c| from + c.len_utf8());
                if let Some(e) = s.get(first..line_end).and_then(|t| t.find("==")) {
                    let end = first + e;
                    out.push_str("==");
                    closing = (b[end - 1] == b'\\' && end - 1 > from).then_some(end - 1);
                    i = from;
                    continue;
                }
            }
            if punct(b.get(i + 1)) {
                out.push_str(&s[i..i + 2]);
                i += 2;
            } else {
                out.push(c);
                i += 1;
            }
            continue;
        }
        if let Some((address, end)) = own_address(s, i) {
            if bare(&address, &s[..i], &s[end..eol(end)]) {
                out.push_str(&address);
            } else {
                out.push_str(&format!("<{address}>"));
            }
            i = end;
            continue;
        }
        out.push(c);
        i += c.len_utf8();
    }
    out
}

/// B4, D-3182: an address reads as one on its own when nothing beside it would join it.
fn bare(address: &str, before: &str, after: &str) -> bool {
    let last = before.char_indices().next_back().map_or("", |(i, _)| &before[i..]);
    if WORD_END.is_match(last) || address.ends_with(['?', '!', '.', ',', ':', ';', '*', '_', '~', '\'', '"']) {
        return false;
    }
    let next = after.trim_start_matches(['?', '!', '.', ',', ':', ';', '*', '_', '~', '\'', '"', ')']);
    next.chars().next().is_none_or(|c| space(c) || c == '<')
}

/// Code spans, inline math, comments and HTML: where the one at `i` ends; `i` itself when none starts there.
fn skip_at(s: &str, i: usize) -> usize {
    let b = s.as_bytes();
    let c = b[i];
    match c {
        b'%' if b.get(i + 1) == Some(&b'%') => s[i + 2..].find("%%").map_or(i, |e| i + 2 + e + 2),
        b'<' => {
            if let Some(rest) = s[i..].strip_prefix("<!--") {
                if let Some(e) = rest.find("-->") {
                    return i + 4 + e + 3;
                }
            }
            HTML_TAG.find(&s[i..]).map_or(i, |m| i + m.end())
        }
        b'`' | b'$' => {
            if i > 0 && b[i - 1] == c {
                return i;
            }
            let limit = s[i..].find("\n\n").map_or(s.len(), |g| i + g);
            let run = run_of(&s[i..limit], c);
            if c == b'$' && run == 1 {
                if char_at(s, i + 1).is_none_or(space) {
                    return i;
                }
                let first = i + 1 + char_at(s, i + 1).map_or(1, char::len_utf8);
                let mut prev = char_at(s, i + 1).unwrap_or(' ');
                for (k, ch) in s.get(first..limit).unwrap_or("").char_indices() {
                    if ch == '\n' {
                        break;
                    }
                    let after = b.get(first + k + 1);
                    if ch == '$' && prev != '\\' && !space(prev) && !after.is_some_and(u8::is_ascii_digit) {
                        return first + k + 1;
                    }
                    prev = ch;
                }
                return i;
            }
            let mut j = i + run;
            while j < limit {
                if b[j] != c {
                    j += 1;
                    continue;
                }
                let r = run_of(&s[j..limit], c);
                if r == run {
                    return j + r;
                }
                j += r;
            }
            i
        }
        _ => i,
    }
}

/// B5 (D-3115): after a label, quotes one empty line apart are one callout, up to the next label or other block.
fn callouts(text: &str, held: &[bool]) -> String {
    let lines: Vec<&str> = text.split('\n').collect();
    let mut open = false;
    let mut out: Vec<&str> = Vec::with_capacity(lines.len());
    for (i, line) in lines.iter().enumerate() {
        let quote = line.starts_with('>');
        if held[i] && !quote {
            open = false;
        } else if callout_label(line).is_some() {
            open = true;
        } else if line.is_empty() && open && lines.get(i + 1).is_some_and(|n| n.starts_with('>') && callout_label(n).is_none()) {
            out.push(">");
            continue;
        } else if !quote {
            open = false;
        }
        out.push(line);
    }
    out.join("\n")
}
