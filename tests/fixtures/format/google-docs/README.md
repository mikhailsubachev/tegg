# Google Docs rewrites (FR-FMT-13)

Real output of Google Docs' Markdown mode, captured 2026-12-12 from synthetic notes written for this purpose. Three names (a note's file, a note's ID, a pasted image) were replaced by made-up ones in both files of a pair on 2026-12-13. Otherwise byte-exact: don't open and re-save these files in an editor.

`<name>.before.md` is the note as Tegg (or a hand-written variant) had it. `<name>.docs.md` is what Drive held after the note was opened in Google Docs and ` EDITED` was typed at the end of its last paragraph, once. Nothing else was changed by hand.

| Name | What it covers |
| --- | --- |
| `whole-note` | Nearly every construct of `docs/markdown-dialect.md`, with a header that has a list in the middle: `related:` ends up inside the last tag item |
| `inline-no-tags` | Links, tags, marks, URLs, escapes, soft and hard breaks. The header doesn't end with a list, so Docs reads it as a heading and drops the closing `---` |
| `blocks` | Headings, lists, checklists, quotes, callouts, mindmaps, a table. No header |
| `fences` | Code, `query` and `yaml` fences, indented code. No header |
| `math-html-footnote` | Math, HTML, a comment, a footnote (moved to the end by Docs). No header |
| `header-hard-breaks`, `header-blank-lines` | Headers written with two trailing spaces, or with blank lines between keys. Not forms Tegg writes: they record why changing the written form doesn't help (lines survive, `"\[\[` is invalid YAML) |
| `standard-forms` | The same kind of note in the standard forms of slice SM (D-3101): header, relative links, image, callout, mindmap. Survives; only `#tag` is escaped |
| `link-forms` | Eleven ways to write a relative link, and an image. Docs breaks paths that don't start with `./` or `../` |
| `standard-forms-2` | Standard forms, second round: paths with diacritics and brackets, heading and block links, header values with links, `_` and a web address, embeds, highlights, callouts with several parts, both mindmap labels |
| `header-values` | Header values with quotes, backslashes, lists in brackets, a comment, an e-mail address; literal `\#x`; links and tags in a table and in code; a table inside a callout |
| `multi-line` | A property with several lines, written six ways. Docs joins a `|-` block and swallows the next property into it; only `"a\nb"` (and `<br>`) comes back whole, as `"a\\nb"` |
| `written-note` | A note as slice SM-2 writes it: the standard header, links, images, callouts and mindmaps (FR-FMT-14 AC-26). Captured 2026-12-13; ` EDITED` typed at the end |
