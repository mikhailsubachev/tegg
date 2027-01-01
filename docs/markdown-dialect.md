# Tegg Markdown Dialect

Status: describes what is built, checked against the code of version 0.23.0; the design was validated by spike S1 (`spikes/s1-roundtrip/FINDINGS.md`, ADR 0001). Defines exactly what Tegg **reads** and **writes** in a vault `.md` file. Requirements: FR-FMT-01…12, FR-FMT-14, FR-STO-02, FR-TYP-02, FR-TYP-15, D-05, D-51…D-55.

**Standard and old forms (D-3101).** Since version 0.18.0 Tegg writes standard Markdown links, images, callouts, mindmaps and headers. Before that it wrote Obsidian's forms, called *old* below. Both are read alike, and a vault can hold both: added text gets the standard form, and old text keeps its form when it is edited (D-3205), until the vault is converted (§8).

## 1. Principles

1. **Read generously, write conservatively.** Tegg reads CommonMark, GFM and Obsidian syntax plus the exports it imports. It writes only the canonical forms below, and only where the user changed something.
2. **Patch, don't regenerate** (FR-FMT-07). A file is kept as its original text. Every change replaces a byte range: one block, one frontmatter entry, or one link. Everything else stays byte-identical, including syntax Tegg doesn't understand.
3. **Obsidian is the compatibility reference** (D-05, NFR-POR-01). If Obsidian renders a construct differently from this spec, that's a bug in the spec. The exceptions are the callout and mindmap labels (§4): Obsidian shows them as a plain quote and a plain list (D-3102, D-3103).
4. **Edited blocks keep their structure** (from spike S1, ADR 0001):
   - An edited list keeps its own marker style (`*`, `+`, `-`, `1.`, `1)`); only new lists use the canonical style. Markers separate adjacent lists. A list inside an edited quote, old callout or list item gets the canonical markers.
   - Trailing empty quote lines (`>`) of an edited quote are kept; they stop the next line from becoming a lazy continuation.
   - Every block edit is verified by re-parsing. If the edited block would merge with a neighbour, one blank line is added to the gap next to it; otherwise the edit is refused.
   - Wikilinks, embeds and tags are syntax nodes, written back verbatim, never escaped. So are `==highlight==`, inline `%%comment%%` and `$math$` (spike S2).
   - An old callout, mindmap or link keeps the old form also when its type, layout, target or text is changed (D-3210).
5. **Saving from the block editor** (spike S2, ADR 0002):
   - Unchanged blocks are written byte-for-byte, even when moved; only changed or new blocks are rendered. Three kinds of block are changed only in part: a list by its items, a table by its rows while its shape stays, and a labelled callout or mindmap by its lines. An edited quote or old callout is rendered whole. Leading and trailing spaces of a rendered paragraph, heading or table cell are dropped (Markdown ignores them; otherwise they'd be written as `&#x20;`).
   - Every save is verified: untouched blocks are byte-identical, and every changed block reads back to the same editor content. Literal `==`, `%%` and `$` typed as text are written escaped; tags in the editor follow the tag rules in §5 (typing after a tag extends it).
   - Rendered text is written in NFC, and so is a whole table when one of its rows changes. An edited paragraph that is otherwise written as Tegg would write it keeps the bytes around the change, also decomposed letters (FR-FMT-07 AC-41, FR-FMT-12 AC-19).
   - *Decided (D-67):* when two lists with the same marker become adjacent (e.g. the block between them was deleted), one of them is written with another marker (`-` → `*`, `1.` → `1)`), because a blank line doesn't separate them; when a list is newly followed by an indented block (indented code), a `<!-- -->` line is written between them, because CommonMark would otherwise make the indented block part of the list. *(D-1020)* When both adjacent same-marker lists hold an embed line, a `<!-- -->` line separates them instead of a new marker, so both embed lines keep their bytes; the editor doesn't show it. Both change bytes of a block the user didn't edit.

## 2. File envelope

| Aspect | Reading | Writing new files | Editing existing files |
| --- | --- | --- | --- |
| Encoding | UTF-8, with or without BOM | UTF-8, no BOM | Keep BOM as found |
| Line endings | LF, CRLF, mixed | LF | Keep the file's dominant ending; new lines use it too |
| Final newline | Either | Exactly one `\n` | Keep as found |
| Unicode | Any normalization | NFC (FR-FMT-12) | Edited text written in NFC; untouched text unchanged |

## 3. Frontmatter (FR-FMT-01)

- Starts with `---` as the **very first line** (after an optional BOM) and ends at the next line that is `---` or `...` (spaces may follow). If the closing line is missing, the file has **no frontmatter** and the opening `---` is treated as body (a thematic break), with a warning "frontmatter not closed" at line 1 (NFR-REL-03, D-97).
- Content is YAML 1.2. Invalid YAML: the file opens in source mode with the error line; it is never rewritten automatically (NFR-REL-03).
- **Layout** (FR-FMT-14, D-3206, D-3211). Every header Tegg creates, also the first one in a note that had none, is written so that Google Docs can't join its lines:
  - a `key: value` line ends with two spaces;
  - a list is `key:` and `- item` lines without an indent or spaces at the end, then an empty line;
  - an empty line stands before the closing `---`.

  In this example `··` stands for two spaces:

  ```
  ---
  id: 01JBSW0000000000000000A001··
  type: book··
  title: "Dune: part 1"··
  authors:
  - "[[Frank Herbert]]"

  status: Reading··
  created: 2026-12-25T10:00:00+01:00··
  modified: 2026-12-25T10:00:00+01:00··

  ---
  ```
- **Editing** an attribute replaces only that key's source lines (key through the end of its value, including multi-line lists and folded strings). Key order, comments, quoting style and unknown keys elsewhere are preserved. A new attribute is appended as the last entry.
- **A header keeps the layout it has** (D-3206); only the conversion changes it (§8). In an old one, new lines get no spaces at the end, a new list is indented (`  - a`) without an empty line after it, text with line breaks is a `|-` block, and `\` and `"` in a value are written as YAML usually does (`a\_b`, `"see \"x\" [[Note]]"`).
- **New notes** write keys in this order (D-96, D-232): `id`, `type`, `title`, the type's attributes in schema order, other keys (from the template, `tags`, `source`), `review` while the type's review is on, `created`, `modified`. Image and PDF objects have `file` and the file's data after `modified`. `title` is always written. `type` is the type's name in lower case with spaces as `-` (`page`, `quick-note`, `daily-note`).

### Task keys (D-70)

The Task type's attribute keys: `status` (a label from the vault's status list, FR-TSK-02), `priority` (FR-TSK-03), `due` (`YYYY-MM-DD`, FR-FMT-11), `completed` (date or date-time; set automatically, as a date-time, when the status becomes Done), `recurrence` (FR-TSK-01). `captured` (reserved) is an ISO 8601 date-time with offset; Tegg reads and keeps it but no longer writes it (D-595).

### Value formats

As written in the standard layout; the old one differs as said above.

| Attribute type | Written as | Also read |
| --- | --- | --- |
| Text | plain scalar; in `"…"` only where it would read as something else (`"123"`, `"true"`, `"2026-10-09"`, `"Dune: part 1"`) or holds a link (`"see [[Note]]"`); in `'…'` when such a text holds a `"`. An existing value keeps its quotes (D-230) | any scalar style, `'…'`, `>-`, `\|` |
| Text with line breaks, or with a backslash before punctuation | one line in `"…"`, with `\n` for a line break and `\x22`, `\x5C` for `"` and `\` (D-3195) | `\|-` blocks |
| Number | `12`, `3.5` | quoted numbers are text |
| Checkbox | `true` / `false` | `yes`/`no` are text (YAML 1.2) |
| Date | `2026-10-09` (FR-FMT-11) | `'2026-10-09'`, ISO date-time at UTC midnight (import only) |
| Date-time | `2026-10-09T14:30:00+02:00` | any ISO 8601 |
| Date range `k` | `k-start: 2026-07-01` and `k-end: 2026-07-14` (FR-TYP-02) | — |
| Select | as text | — |
| Multi-select, lists | block list (`- a` lines); flow list `[a, b]` by Quick Capture, boards and the importer. An existing list keeps its style | both |
| Relation | `"[[Note]]"`, never a standard link (D-3108), with the folder where the name alone leads elsewhere (`"[[Tasks/Note\|Title]]"`, D-184); multiple as a list of quoted links | unquoted `[[Note]]`: to YAML a nested list, so the properties show it as not valid; it still counts as a link, and a rename updates it (D-403) |
| Empty | key omitted | `key:`, `key: null`, `key: ~`, `key: []` all mean empty |

Reserved keys (FR-TYP-15): `id, type, title, description, aliases, tags, created, modified, source, review, icon, cover, previous, file, import-id, captured`. `id` is a 26-character ULID written on creation or on first edit of an untyped file (D-54). `modified` changes only when content changes (D-55). `tags` is a list of tag names without `#`.

### Notes saved by Google Docs

Google Docs adds backslashes, empty lines and links around web addresses. In a note with the standard header layout Tegg undoes them when reading (FR-FMT-14, `docs/contracts/standard-markdown.md` §1). It joins the lines of a header with the old layout, and such a note stays broken until it is fixed by hand (D-3208).

## 4. Blocks (body)

A **block** is a top-level CommonMark/GFM construct. Text between blocks (blank lines) belongs to no block and is never rewritten.

| Block | Syntax read | Canonical written form |
| --- | --- | --- |
| Paragraph | CommonMark | — |
| Heading 1–3 | ATX `#`…`######`, Setext | ATX, `#`–`###` |
| Bulleted list | `-`, `*`, `+` | `-` |
| Numbered list | `1.`, `1)` | `1.` |
| Checklist item (FR-TSK-11) | `- [ ]`, `- [x]`, `- [X]` | `- [ ]` / `- [x]` |
| Quote | `>` | `>` |
| Callout | a quote whose first line is `**Note: Title**` or `**Note**`; old: `> [!type] Title`, with an optional `+`/`-` fold marker and optional metadata `[!type\|metadata]`, preserved as written | `> **Note: Title**` and two spaces, then the text |
| Code block | fenced ```` ``` ```` / `~~~` | fenced ```` ``` ```` |
| Divider | `---`, `***`, `___` | `---`; `***` where `---` would start a header |
| Table | GFM; `\|` escapes a pipe inside cells (also inside links); `<br>` in a cell is a line break (D-3607); bare `<h1>`…`<h6>`, `<ul>`, `<ol>` (also with `start`) and `<li>` tags in a cell are headings and lists (D-3608) | GFM, a new line in a cell as `<br>`, headings and lists in a cell as those tags |
| Mindmap (FR-FMT-05) | a paragraph that is only `**Mindmap**`, `**Mindmap: right**` or `**Mindmap: spider**`, then a list; old: a callout of type `mindmap` (case-insensitive) whose body is exactly one list (any other body is an ordinary callout, D-680), with the layout as metadata (`[!mindmap\|spider]`, D-791) | `**Mindmap**` or `**Mindmap: spider**`, an empty line, the list; `right` is the default and isn't added |
| Query (FR-FMT-06) | fenced `query` containing YAML | same; links in it stay `"[[Note]]"` (D-3108) |
| Embedded note | a paragraph containing only `![[Note]]` | same; it has no standard form (D-3104) |
| Image, PDF | a paragraph containing only `![alt](path)` or a link to a `.pdf`; old: `![[photo.png]]`, `![[doc.pdf]]` | `![alt](path)`, `[doc.pdf](path)` (§5) |
| Raw (preserved) | HTML blocks, indented code, footnote definitions `[^1]:`, link definitions `[a]: path`, math `$$…$$`, comment blocks `%%…%%` (also across blank lines and heading lines; an unclosed `%%` hides nothing, D-1628), plugin fences (`dataview`, `dataviewjs`, `tasks`, `excalidraw`), `mermaid` `mindmap` fences (D-679) | never rewritten |

### Callout and mindmap labels

- **Words** (D-3118), in English and case-sensitive: `Note`, `Abstract`, `Info`, `Todo`, `Tip`, `Success`, `Question`, `Warning`, `Failure`, `Danger`, `Bug`, `Example`, `Quote`. The label is the whole first line: `> **Note: Title** text` is an ordinary quote.
- **Obsidian's other names** get the word of the type Tegg shows for them (D-3202): `summary`, `tldr` → Abstract; `hint`, `important` → Tip; `check`, `done` → Success; `help`, `faq` → Question; `caution`, `attention` → Warning; `fail`, `missing` → Failure; `error` → Danger; `cite` → Quote.
- **The old form is still written** for what a label can't hold: a foldable callout (D-3114), an unknown type, metadata other than a layout, a title with bold text, a mindmap with a title. Callouts inside a quote or a list item keep it too.
- **Bold text that would read as a label** is written with underscores: `> __Note__`, `__Mindmap__` above a list.
- A mindmap's label and list are one block, at the top level only; empty lines between them are allowed. A new empty mindmap has one empty item, `-` (D-3224).

## 5. Inline syntax

| Element | Syntax | Notes |
| --- | --- | --- |
| Emphasis | `*em*`, `_em_`, `**strong**`, `__strong__` | written as `*` / `**`, except where bold text would read as a label (§4) |
| Line break | two spaces or `\` at the end of a line | written as `\`; a callout's label ends with two spaces |
| Strikethrough, highlight, code | `~~s~~`, `==h==`, `` `c` `` | |
| Link (D-3101) | `[text](../Tasks/Name.md)`, `[text](./Name.md#Heading)`, `[text](./Name.md#^blockid)`, `[2026-10-16](../Daily/2026-10-16.md)` | the written form, see *Links and paths* |
| Image | `![alt](../_attachments/photo.png)`, `![alt\|400](…)`, `![alt\|400x300](…)` | the written form. `alt` is the title of the image's object, else the file name without its extension (D-3112); the number is the width (D-3106) |
| PDF | `[doc.pdf](../_attachments/doc.pdf#page=3)` | the written form; alone in a top-level paragraph it is an embed, inside a sentence a link |
| Wikilink (FR-FMT-03) | `[[Target]]`, `[[Target\|alias]]`, `[[Target#Heading]]`, `[[Target#^blockid]]` | old form; still written in properties, query blocks and the cases below. Inside table cells the `\|` form |
| Embed (FR-FMT-04) | `![[Target]]`, `![[Target#Heading]]`, `![[Target#^id]]`, `![[Target\|card]]` | the written form of a note embed: `full`, `card` or `link` after `\|` sets its display mode (read case-insensitively, written lower case); other text after `\|` is kept and ignored (D-416) |
| Embedded file | `![[img.png]]`, `![[img.png\|400]]`, `![[img.png\|400x300]]`, `![[doc.pdf#page=3]]` | old form; still written for an image in a mindmap, a PDF embedded inside a sentence (D-3212), and text after `\|` that isn't a width |
| Autolink literal (GFM) | `https://example.com`, `eva@example.com` | a bare URL or e-mail address is a link (GFM; an escape like `eva\@example.com` doesn't stop it). Written bare, as typed: no `\@` escape; a link whose text is its URL or address is written bare too. So typed text with an address and a `mailto:` link with the address as its text are the same content (bug fix 2026-10-15, FR-EDT-08). The same goes for web addresses, also ones that start with `www.`. An address is its text: plain text typed right after one extends it. Where formatted text or a line break right after an address would be read as part of it, the address is written `<https://…>` (`<https://a.cz/>*x*`), a `www.` address or one with a `|` in a table cell with escapes (`www\.a.cz/*x*`) (D-3609) |
| Block ID | ` ^abc123` at the end of a block | `[A-Za-z0-9-]+` |
| Tag (FR-FMT-10) | `#name` | see below |
| Comment | `%%text%%` inline | preserved, hidden in the editor |
| Math | `$x$`: no space after the opening or before the closing `$`, no digit right after the closing `$`, `\$` never closes (Obsidian rules; so `$5 and $3` is text) | preserved; a literal `$` in text is written `\$` |

**Not links:** anything inside code spans, fenced or indented code, math, HTML, or comments. A reference link (`[text][label]`) to a note isn't counted as a link either.

### Links and paths

- **Path** (D-3196): from the note's folder to the file, always starting with `./` or `../` (Google Docs turns any other path into a web address), in NFC. Written as `%XX`: spaces, control characters, `( ) [ ] < > # % ? " \`, and an `&` that would start a character reference (`&amp;`). Everything else stays readable, also `č` and emoji. The same goes for the part after `#`.
- **Text:** the text the user gave, else the note's title, a day's date, or a file's name. `\ [ ] $` and `` ` `` get a backslash in it; other signs only where Markdown or this dialect would read them, and `|` in a table cell. A rename changes the text where it was the old title (D-383).
- **Also read:** a path without `./` (`[text](Name.md)`) and one in angle brackets (`[text](<./My note.md>)`).
- **`[[…]]` is still written** where a standard link isn't possible or would say something else:
  - no such note or file yet, or not known yet (D-3193);
  - `[[#Heading]]` in a template or a capture, whose note has no file name yet (D-3227); elsewhere it is a link to the note itself (D-3201);
  - in a heading, when the link would show another text (D-3228);
  - inside a highlight or another link's text;
  - a PDF alone in its paragraph that is only linked, not embedded: `[[doc.pdf]]`;
  - a day without a note, when daily notes have other file names than `YYYY-MM-DD.md` (D-3225).
- Text that moves to a note in another folder (pasted, merged, from a template) gets its paths adjusted.

### Tags

A tag is `#` followed by one or more of: Unicode letters, combining marks (for NFD text), digits, `_`, `-`, `/` (D-40: `/` is part of a flat name), containing **at least one non-digit**, where `#` is at the start of a line or after whitespace or `(`. Not tags: `#1`, `# Heading` (space after `#`), `#` inside URLs (`site.com/#x`), code, links or math (D-64). Matching is case-insensitive and NFC; the stored spelling is kept.

So `**#tag**` is not a tag. A tag that would start bold, italic or strikethrough text is written before it, with the signs, links and code that touch it: `#tag, **more**`. Inside such text it stays: `**more #tag**` (D-3609).

## 6. Link resolution

1. Strip `#heading`, `#^block` and `|alias`; decode `%XX` in a Markdown link; NFC-normalize; compare case-insensitively.
2. Match against **file names** without `.md` (attachments with extension). If several files share the name in different folders, prefer the same folder, then the shortest path (Obsidian behavior).
3. Titles are display text only; they never resolve a link alone (FR-LNK-14). A date `YYYY-MM-DD` resolves to that day's Daily Note, existing or virtual (FR-DLY-08).
4. A path that starts with `./` or `../` starts at the note's folder (D-3168), and the file there always wins. Without one the link leads to the day its file name names, else to the note or file with that name, as `[[name]]` does (D-3109, D-3163). A path out of the vault leads nowhere.
5. Any other target is tried in this order: a path from the note's folder, a path from the vault's root, an object's `id` and, when it has no `/`, a name (2).

## 7. File names (FR-FMT-08, NFR-POR-02)

- Title → file name: replace `/ : \ * ? " < > |`, `# ^ [ ]` (Obsidian can't link to them, D-68) and control characters with a space (D-52), collapse spaces, trim leading/trailing spaces and dots, NFC, cut to **200 UTF-8 bytes** at a character boundary (D-51). Windows reserved names (`CON`, `PRN`, `AUX`, `NUL`, `COM1`…`COM9`, `LPT1`…`LPT9`, any case) get `_` appended (`CON_.md`, D-80); a title with no valid characters gives `Untitled`.
- `title:` always holds the real title (D-96); the file name is derived from it.
- Duplicates: ` (2)`, ` (3)`, … before `.md` (FR-LNK-14, D-53).
- Daily notes: `YYYY-MM-DD.md` by default (FR-FMT-09).

## 8. Converting old notes (FR-FMT-14 AC-28…AC-36)

`Convert notes to standard Markdown…` (command palette and Settings › Vault, on the Mac only) rewrites the old forms of a whole vault; Tegg offers it once when a vault with old forms is opened. Contract: `docs/contracts/standard-markdown-writing.md` §5.

- **Changes:** the header's layout (its comments, empty lines and nested maps stay), links, images, PDFs, callouts and mindmaps in every note and template. Files without old forms aren't written, and `modified` stays as it is (D-3197).
- **Leaves alone:** the old forms that are still written (§4, §5), note embeds, highlights, property values and query blocks. In a block that wouldn't read back with the same meaning, such as a mindmap directly followed by another list, only the links change.
- **Leaves out:** `.trash/`, `.tegg/`, notes with an invalid header or one that Google Docs joined (listed under `Not converted`, D-3208), and notes that aren't downloaded, are read-only or have an open conflict (listed with `Retry`, D-3222).
- A backup is made first and kept until it is deleted in Finder (D-3204); there is no Undo (D-3199).
