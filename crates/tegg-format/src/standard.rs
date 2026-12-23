//! Slice SM-1 (docs/contracts/standard-markdown.md §2…§4): the standard Markdown forms read like the Obsidian ones. The
//! twin of `standard.ts` in `@tegg/doc`; both follow tests/fixtures/format/standard/.

use std::ops::Range;
use std::sync::LazyLock;

use pulldown_cmark::{Event, LinkType, Parser, Tag, TagEnd};
use regex::Regex;

use crate::extract::{md_options, nfc};

/// SM1 (D-3118): the words are case-sensitive and English only.
static CALLOUT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^ {0,3}>[ \t]?\*\*(Note|Abstract|Info|Todo|Tip|Success|Question|Warning|Failure|Danger|Bug|Example|Quote)(?:: ([^\r\n]+))?\*\*[ \t]*\\?$").expect("regex")
});
static MINDMAP: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^\*\*Mindmap(?:: (?:right|spider))?\*\*[ \t]*\\?$").expect("regex"));
static FILE_EXT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.([A-Za-z0-9]{1,6})$").expect("regex"));
static WIDTH: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\|([0-9]+(?:x[0-9]+)?)$").expect("regex"));

/// The word of a callout label, the first line of a quote (`> **Note: Title**`); `None` for any other line.
pub fn callout_label(line: &str) -> Option<&str> {
    let c = CALLOUT.captures(line.strip_suffix('\r').unwrap_or(line))?;
    let title = c.get(2).map_or("", |m| m.as_str());
    let edge = title.starts_with(char::is_whitespace) || title.ends_with(char::is_whitespace);
    (!title.contains("**") && !edge).then(|| c.get(1).map_or("", |m| m.as_str())).map(|w| &line[line.find(w).unwrap_or(0)..][..w.len()])
}

/// The ranges of the labelled mindmaps of a body: a top-level `**Mindmap**` paragraph and the list after it, with only
/// empty lines between.
pub fn mindmaps(body: &str) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    if !body.contains("**Mindmap") {
        return out;
    }
    let mut label: Option<Range<usize>> = None;
    let mut end = 0;
    for (ev, r) in Parser::new_ext(body, md_options()).into_offset_iter() {
        // Top-level blocks only: each starts where the one before it ended, or later.
        if r.start < end || matches!(ev, Event::End(_)) {
            continue;
        }
        match ev {
            Event::Start(Tag::Paragraph) => {
                let text = body[r.clone()].trim_end();
                label = MINDMAP.is_match(text).then(|| r.start..r.start + text.len());
            }
            Event::Start(Tag::List(_)) => {
                if let Some(l) = label.take() {
                    if body[l.end..r.start].trim().is_empty() {
                        out.push(l.start..r.end);
                    }
                }
            }
            _ => label = None,
        }
        end = r.end;
    }
    out
}

/// `%XX` decoding of a path or fragment: an invalid sequence stays as written (D-3172); so does the whole text when its
/// bytes aren't UTF-8.
pub fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let hex = |i: usize| b.get(i).and_then(|c| (*c as char).to_digit(16)).map(|d| d as u8);
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if let (b'%', Some(hi), Some(lo)) = (b[i], hex(i + 1), hex(i + 2)) {
            out.push(hi * 16 + lo);
            i += 3;
        } else {
            out.push(b[i]);
            i += 1;
        }
    }
    String::from_utf8(out).unwrap_or_else(|_| s.to_string())
}

/// A link's or image's destination as a local path with its fragment, decoded and NFC; `None` for a web address (any
/// scheme), a bare `#…` and an empty one.
pub fn local_path(url: &str) -> Option<(String, Option<String>)> {
    let u = url.trim();
    if u.is_empty() || u.starts_with('#') || u.starts_with("//") {
        return None;
    }
    let (path, sub) = match u.split_once('#') {
        Some((p, s)) => (p, Some(percent_decode(s))),
        None => (u, None),
    };
    if path.split('/').next().is_some_and(|first| first.contains(':')) {
        return None;
    }
    Some((nfc(percent_decode(path).trim()), sub))
}

/// A target with a `./` or `../` at its start: a path from the linking note's folder (§3).
pub fn is_relative(target: &str) -> bool {
    target.starts_with("./") || target.starts_with("../")
}

pub fn is_pdf(path: &str) -> bool {
    path.get(path.len().wrapping_sub(4)..).is_some_and(|e| e.eq_ignore_ascii_case(".pdf"))
}

/// A standard link to a file (§4): `../_attachments/a.xlsx` and any `.pdf` path.
pub fn is_file_link(path: &str) -> bool {
    is_pdf(path) || (is_relative(path) && FILE_EXT.captures(path).is_some_and(|c| !c[1].eq_ignore_ascii_case("md")))
}

/// The width at the end of an image's text (`shot|400`, `shot|400x300`; §4, AC-5).
pub fn image_width(alt: &str) -> Option<String> {
    WIDTH.captures(alt).map(|c| c[1].to_string())
}

/// The text search reads (§4, AC-14): each local link's address is replaced by its target's file name without extension
/// and its fragment; the name is left out when the link's text says it already. Line breaks stay where they are.
pub struct SearchText {
    pub text: String,
    /// For each replaced address: its start and end in `text`, its start and end in the body.
    edits: Vec<(Range<usize>, Range<usize>)>,
}

impl SearchText {
    /// The byte offset in the body for one in `text`; inside a replaced address, the address's start.
    pub fn source(&self, at: usize) -> usize {
        match self.edits.iter().rev().find(|e| e.0.start <= at) {
            Some((here, there)) if at >= here.end => there.end + (at - here.end),
            Some((_, there)) => there.start,
            None => at,
        }
    }
}

/// The local addresses of a body's reference-style links and images (`![text][label]`), each once, in order.
pub fn reference_targets(body: &str) -> Vec<String> {
    let mut out = Vec::new();
    if !body.contains("]:") {
        return out;
    }
    for ev in Parser::new_ext(body, md_options()) {
        if let Event::Start(
            Tag::Link { link_type: LinkType::Reference | LinkType::Collapsed | LinkType::Shortcut, dest_url, .. }
            | Tag::Image { link_type: LinkType::Reference | LinkType::Collapsed | LinkType::Shortcut, dest_url, .. },
        ) = ev
        {
            if let Some((path, _)) = local_path(&dest_url).filter(|(p, _)| !p.is_empty() && !out.contains(p)) {
                out.push(path);
            }
        }
    }
    out
}

/// `None` when the body has no local link: the search text is the body itself.
pub fn search_text(body: &str) -> Option<SearchText> {
    if !body.contains("](") {
        return None;
    }
    let mut edits: Vec<(Range<usize>, String)> = Vec::new();
    // The open links and images: source range, destination, text, where the text ends.
    let mut open: Vec<(Range<usize>, String, String, usize)> = Vec::new();
    for (ev, r) in Parser::new_ext(body, md_options()).into_offset_iter() {
        match ev {
            Event::Start(Tag::Link { link_type: LinkType::Inline, dest_url, .. } | Tag::Image { link_type: LinkType::Inline, dest_url, .. }) => {
                let at = r.start;
                open.push((r, dest_url.to_string(), String::new(), at));
                continue;
            }
            Event::End(TagEnd::Link | TagEnd::Image) if open.last().is_some_and(|o| o.0 == r) => {
                if let Some((range, dest, label, inner_end)) = open.pop() {
                    if let Some(e) = address(body, &range, inner_end).zip(local_path(&dest)).map(|(at, (path, sub))| (at, shown(&path, sub, &label))) {
                        edits.push(e);
                    }
                }
            }
            Event::Text(ref t) | Event::Code(ref t) => open.iter_mut().for_each(|o| o.2.push_str(t)),
            _ => {}
        }
        if let Some(o) = open.last_mut() {
            o.3 = o.3.max(r.end);
        }
    }
    if edits.is_empty() {
        return None;
    }
    edits.sort_by_key(|e| e.0.start);
    let mut out = SearchText { text: String::with_capacity(body.len()), edits: Vec::with_capacity(edits.len()) };
    let mut at = 0;
    for (r, name) in edits {
        out.text.push_str(&body[at..r.start]);
        let start = out.text.len();
        out.text.push_str(&name);
        out.edits.push((start..out.text.len(), r.clone()));
        at = r.end;
    }
    out.text.push_str(&body[at..]);
    Some(out)
}

/// The destination's place in the source of the inline link at `link`, whose text ends at `inner_end`.
fn address(body: &str, link: &Range<usize>, inner_end: usize) -> Option<Range<usize>> {
    let from = inner_end + body.get(inner_end..link.end)?.find("](")? + 2;
    let rest = &body[from..link.end - 1];
    let lead = rest.len() - rest.trim_start().len();
    let start = from + lead;
    let dest = &body[start..link.end - 1];
    if dest.starts_with('<') {
        return dest.find('>').map(|e| start..start + e + 1);
    }
    Some(start..start + dest.find(char::is_whitespace).unwrap_or(dest.len()))
}

fn shown(path: &str, sub: Option<String>, label: &str) -> String {
    let name = path.rsplit('/').next().unwrap_or(path);
    let name = FILE_EXT.find(name).map_or(name, |m| &name[..m.start()]);
    let said = nfc(WIDTH.replace(label, "").trim()) == name;
    let name = if said { "" } else { name };
    // One line stays one line.
    format!("{name}{}", sub.map(|s| format!("#{s}")).unwrap_or_default()).replace(['\n', '\r'], " ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn search_text_maps_back() {
        let body = "a [x](../Tasks/b%20c.md#d) ![b c|40](<./b c.png> \"t\") [w](https://e.cz/q) konec";
        let s = search_text(body).expect("links");
        assert_eq!(s.text, "a [x](b c#d) ![b c|40]( \"t\") [w](https://e.cz/q) konec");
        for word in ["a [x]", "![b", "\"t\"", "konec"] {
            assert_eq!(Some(s.source(s.text.find(word).unwrap_or(0))), body.find(word), "{word}");
        }
        assert_eq!(Some(s.source(s.text.find("c#d").unwrap_or(0))), body.find("../Tasks"));
        assert!(search_text("[w](https://e.cz/q)").is_none());
    }
}

/// The address of the vault path `to` in a note at `source` (twin of `@tegg/doc` `standardPath`, D-3196).
pub fn standard_path(source: &str, to: &str) -> String {
    let (source, to) = (nfc(source), nfc(to));
    let from: Vec<&str> = source.split('/').collect();
    let from = &from[..from.len() - 1];
    let parts: Vec<&str> = to.split('/').collect();
    let same = from.iter().zip(&parts[..parts.len() - 1]).take_while(|(a, b)| a.trim().to_lowercase() == b.trim().to_lowercase()).count();
    let up = from.len() - same;
    let rel = format!("{}{}", if up == 0 { "./".to_string() } else { "../".repeat(up) }, parts[same..].join("/"));
    static ENTITY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^&#?[A-Za-z0-9]+;").expect("regex"));
    let mut out = String::new();
    for (i, c) in rel.char_indices() {
        if c <= ' ' || ('\u{7f}'..='\u{9f}').contains(&c) || "()[]<>%#?\\\"".contains(c) || (c == '&' && ENTITY.is_match(&rel[i..])) {
            out.extend(c.to_string().bytes().map(|b| format!("%{b:02X}")));
        } else {
            out.push(c);
        }
    }
    out
}

/// A link's text, escaped where Markdown or the dialect would read it as something else (twin of `linkText`).
fn link_text(text: &str) -> String {
    static LINES: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\s*[\r\n]+\s*").expect("regex"));
    static ENTITY: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"^&#?[A-Za-z0-9]+;").expect("regex"));
    let s = LINES.replace_all(&nfc(text), " ").into_owned();
    let strikes = s.matches('~').count() > 1;
    let word = |c: Option<char>| c.is_some_and(|c| c.is_alphanumeric() || c == '_');
    let mut out = String::new();
    let mut before: Option<char> = None;
    for (i, c) in s.char_indices() {
        let after = s[i + c.len_utf8()..].chars().next();
        let escape = match c {
            '_' => !(word(before) && word(after)),
            '*' => !(before == Some(' ') && after == Some(' ')),
            '<' => after.is_some_and(|a| a.is_ascii_alphabetic() || "/!?".contains(a)),
            '~' => strikes,
            '=' | '%' => before == Some(c) || after == Some(c),
            '#' => before.is_none_or(|b| b.is_whitespace() || b == '('),
            '&' => ENTITY.is_match(&s[i..]),
            '\\' | '[' | ']' | '`' | '$' => true,
            _ => false,
        };
        if escape {
            out.push('\\');
        }
        out.push(c);
        before = Some(c);
    }
    out
}

/// A file of the vault embedded in the note at `source` (twin of `standardLink` with `embed`; standard-markdown-writing
/// §1): an image with its object's title, a PDF as a link with its file name.
pub fn media_link(source: &str, file: &str, title: &str) -> String {
    let name = file.rsplit('/').next().unwrap_or(file);
    let stem = name.rsplit_once('.').map_or(name, |(s, _)| s);
    let (bang, text) = if is_pdf(name) { ("", name) } else if title.trim().is_empty() || WIDTH.is_match(title.trim_end()) { ("!", stem) } else { ("!", title) };
    format!("{bang}[{}]({})", link_text(text), standard_path(source, file))
}

#[cfg(test)]
mod write_tests {
    use super::*;

    /// The same links as `@tegg/doc` `standardLink` (its twin test: packages/doc/test/media_link.test.ts).
    #[test]
    fn fr_fmt_14_ac17_media_link_twin() {
        let cases: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../../tests/fixtures/format/standard/media-links.json")).expect("json");
        for c in cases {
            let s = |k: &str| c[k].as_str().expect("text").to_string();
            assert_eq!(media_link(&s("source"), &s("file"), &s("title")), s("want"));
        }
    }
}
