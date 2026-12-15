# Slice SM-1 Interface Contract (reading standard Markdown)

- **Status:** accepted (owner, 2026-12-12: "Accept all"; CP-1…CP-8 → D-3161…D-3168 in order, BRD v1.450). Written before the SM-1 red tests (D-61), from `docs/acceptance/standard-markdown.md` (FR-FMT-14 AC-1…AC-16, D-3101…D-3119, D-3160).
- **Builds on** [ms1-core.md](ms1-core.md) §2, §4 (`parse`, `extract`), [ms3-shell.md](ms3-shell.md) §11, §13 (read view, editor, link rules), [ms4-links.md](ms4-links.md) §2 (link records), [ms4-jobs.md](ms4-jobs.md) §2.3 (`transform`), [ms6-trash-media.md](ms6-trash-media.md) §3.2 (files), [mm-mindmap.md](mm-mindmap.md) §1, §6.
- **Writes.** SM-1 writes no new form except where §7 says so. New bytes come only from `@tegg/doc` (D-82); Rust only reads.
- **Two readers, one result.** Every rule of §1–§4 exists in `@tegg/doc` and in `tegg-format`. A shared corpus, `tests/fixtures/format/standard/` (input and expected JSON), runs against both.

Until a part is implemented it exists as a stub that compiles and returns a deliberately wrong result, so a test fails on its assertion.

## 0. What the code did when this was written

Checked 2026-12-12 with a throwaway core test. The first point is fixed since (D-3168, PR 219); the others stand:

- **The index and `link_resolve` don't follow `./` or `../`.** From `Pages/Zdroj.md`, `[a](Cil%20A.md)` resolves, but `./Cil A.md`, `../Tasks/Cil B.md`, `../_attachments/záhon.png` and `../Daily/2026-10-16.md` are unresolved. Such a link gives no backlink, is shown as broken, and a rename doesn't find the note that holds it. `@tegg/doc`'s `resolveFrom` does follow them. This was a bug against D-155 and D-298. Fixed with one rule, `relative_target` (`tegg-format`) and `resolveFrom` (`@tegg/doc`); a rename and a move also keep a link's `#…`. Tests: `bug_sm1_*`, `bug_pr219_*`.
- Standard images and PDF links are not link records, and the read view shows an image as its description.
- The whole body, link addresses included, goes into the search text.

## 1. Undoing Google Docs: `undocs`

```ts
export function undocs(text: string): string        // @tegg/doc
```
```rust
pub fn undocs(text: &str) -> Cow<'_, str>           // tegg-format
```

Returns `text` itself unless **all** of these hold (after an optional BOM):

1. the first line is `---` and the second line is empty (the Docs mark);
2. the first line after it that isn't empty starts with a `key:`;
3. a closing `---` follows, and the header, cleaned as below, is a valid YAML map.

So a joined old header (slice GD) and a note whose header stays broken are returned unchanged. A note without a header never has the mark, so it isn't cleaned; every note Tegg creates has one. `undocs(undocs(x)) === undocs(x)`.

**Header**, line by line:

| # | Rule |
| --- | --- |
| H1 | The empty second line goes, and an empty line between `key:` and its first `- ` item |
| H2 | Two spaces at the end of a `- ` line go. Other lines keep theirs |
| H3 | `[T](U)` where `U` is a web address equal to `T` without its backslashes, or equals `mailto:T`, becomes `T` without its backslashes (D-3174) |
| H4 | A backslash before ASCII punctuation goes. Inside a double-quoted value, `\\` stays `\\` |
| H5 | In a value that starts and ends with `"`, each `"` in between gets its backslash back. In a list in brackets this applies to each item |

**Body**, outside code, math, HTML and `%%comments%%`:

| # | Rule |
| --- | --- |
| B1 | `\#` where a tag could start: the backslash goes, and those inside the tag's name (`\#tag\_one` → `#tag_one`) |
| B2 | `\[\[…\]\]` and `\!\[\[…\]\]` on one line: all backslashes inside go. In a table cell `\|` stays |
| B3 | `\==…==` and `\==…\==` on one line become `==…==` |
| B4 | `[T](U)` as in H3 becomes the bare address; `<U>` when the next character would be read as part of it, but not before punctuation such as `,` or `.` (D-3182) |
| B5 | After a callout label (§2), quotes separated by one empty line are one callout: that line becomes `>`. It ends at the next label or at any other block |

Everything else stays as Docs wrote it: `\_`, `| :---- |`, spaces at the end of body list items, the missing last line break.

**Where it is called.** Nothing after these points knows about Docs:

- **Rust:** `tegg_format::extract` and `tegg_index::prepare` work on `undocs(text)`, so positions, search text and snippets are those of the cleaned text. The stored content hash stays that of the file. `extract` in `@tegg/doc` doesn't clean; its caller passes `undocs(text)` (D-3171).
- **UI:** `ipc.noteRead`, `ipc.embedLoad` and a Conflict error's `theirs` return the cleaned text with the file's own version. A note that isn't edited is never written; the first save writes the cleaned text with the edit in it, against that version (AC-10).
- **Jobs:** `transform` applies its ops to `undocs(text)`. If they change nothing the answer is `unchanged`, even when `undocs` did something; else it is one edit over the changed span (CP-2).

The editor's source view shows the cleaned text.

## 2. Labels

`@tegg/doc`:

```ts
// `form` is new; an old-form head is unchanged otherwise.
export function calloutHead(raw: string): { form: 'obsidian' | 'label'; type: string; fold: '' | '+' | '-'; title: string; meta: string | null } | null
export function mindmapLabel(raw: string): { layout: MindmapLayout } | null
```

- **Callout label:** the block is a quote and its first line matches `^ {0,3}>[ \t]?\*\*(Word)(?:: (Title))?\*\*[ \t]*\\?$`. `Word` is one of the 13 words of SM1, case-sensitive. `Title` starts and ends with a character other than a space and holds no `**`. `type` is the word in lower case, `fold` `''`, `meta` null.
- **Mindmap label:** a paragraph whose whole source matches `^\*\*Mindmap(?:: (right|spider))?\*\*[ \t]*\\?$`, followed by a list with nothing or only empty lines between.
- **Block kinds.** A labelled quote is `callout`. A mindmap label and its list are **one** top-level block of kind `mindmap`: its range runs from the label to the end of the list. Only top-level blocks are joined; `parse` and `markdownTree` both do it. The list must not be empty of items; a label alone is a paragraph.
- `calloutBody`, `mindmapTree`, `isMindmapBlock` accept both forms. In label form `MindmapTree.title` is null, so a map with several top-level items takes the note's title as its root. `MindmapTree` gains `form`.
- **Rust:** callout blocks have kind `Callout`, and the label's `**Word: **` is removed from excerpts as `[!type]` is. `plain_blocks` skips a labelled mindmap as it skips the old form.

## 3. Link targets

A **relative target** starts with `./` or `../`. All four resolvers (`resolveFrom` in `@tegg/doc`; the index's `resolve_from`; the core's `Resolver`; the file lookup of ms6-trash-media §3.2) treat it alike, through one function in `tegg-format` and its twin:

1. Decode `%XX` once (an invalid one stays as it is, D-3172), NFC, drop `#fragment`. `.` and `..` are worked out from the linking note's folder. A path that leaves the vault is unresolved.
2. The file at that path, matched case-insensitively. It always wins.
3. Else, if the file name is a date (`YYYY-MM-DD.md`), the target is that date, as in `[[2026-10-16]]` (D-162): the day's note, or the day without a file.
4. Else the last path segment is resolved as `[[name]]` is, files and images included (D-3109). `_templates/` and `.trash/` are excluded as there.
5. Else unresolved; a trashed file is found by the same steps.

A Daily Note reached by its path counts as the day, so it gives the same record as `[[2026-10-16]]`. Targets that aren't relative resolve exactly as today (CP-3).

## 4. Link records

`Link` (Rust) and `extract().links` (TS) keep their fields. New records, all with `markdown: true`:

| Source | Record |
| --- | --- |
| `![text](path)` with a path that has no scheme | `embed: true`, `alias`: the width if the text ends in `\|<number>` or `\|<n>x<m>`, else null |
| `[text](path)` to an attachment, relative target or a `.pdf`, alone in a top-level paragraph | `embed: true` for a PDF, `alias` null |
| The same inside a sentence | `embed: false`, `alias`: the text |

- The target is the decoded path as written; §3 resolves it. A web address is never a record. Code, math, HTML and comments hold none, as today.
- **Block kind:** a paragraph that is only such an image, or only a link to a PDF, is kind `embed`. `embedsIn` (note embeds) skips both.
- **Search text (AC-14):** where the body's words are collected, a local link's address is replaced by the target's file name without extension and its fragment, and left out when the link text is the same. Snippets are cut from that text too. Web addresses stay (CP-7).
- `SCHEMA_VERSION` goes up by one, so every index is rebuilt once.

## 5. Read view and previews

- A standard image renders through `MediaView`, block or inline, with the width and the link info of its target. Its accessible name is the text without the width. With a web address it stays its description, and nothing is requested (NFR-SEC-01).
- A PDF link alone in its paragraph renders as `![[file.pdf]]` does. Inside a sentence it is a chip that opens the PDF.
- `linkTargets` also returns image and PDF targets. A chip for a day opens the day by its date.
- Object cards show a standard image as they show `![[a.png]]`.

## 6. Editor

- The `callout` node gets the attribute `form` (`obsidian` by default). Title, body and map behave the same in both forms.
- A standard image or PDF alone in its paragraph is the same block as an embed, with its source kept byte for byte. An inline image is shown as a picture and is never rewritten.
- **Editing keeps the form (AC-9):** a changed title rewrites the first line only; a changed body block rewrites that block; the other lines keep their bytes.

## 7. What is written

| Action | Bytes |
| --- | --- |
| `setMindmapLayout` on a label | `**Mindmap: spider**` or `**Mindmap**`; nothing else changes |
| All items of a labelled map deleted | The label, an empty line and one empty item `-`, so it stays a mindmap (CP-6) |
| `unwrapMindmap` on a label | The list without its label |
| `Callout` type changed on a label | The word changes, the title stays |
| A labelled callout turned into a mindmap, or the reverse; any new callout or mindmap | The old form until SM-2 |
| A path written by rename, move or relink (`rewriteUrl`, `relativeUrl`, `relPath`) | Starts with `./` or `../` (AC-12); otherwise as D-383 and D-825 say. A path that already leads there isn't rewritten for `./` alone (D-3184). `%` in a name is written `%25` |
| A quote or paragraph whose bold text looks like a label | `__…__` instead of `**…**` (D-3190) |

## 8. Tests

- **New fixture** `tests/fixtures/format/google-docs/header-values`: header values with quotes, backslashes, lists in brackets, a comment and an e-mail address; literal `\#x`; links and tags in tables and code; a table in a callout.
- **`undocs` golden pairs.** The rules were tried on every captured file with a throwaway prototype (2026-12-12):
  - `standard-forms`, `header-hard-breaks`, `header-blank-lines`: same properties, links, tags and blocks as `before`.
  - `standard-forms-2`: the same, but the plain quote right after `> **Note: Title only**` joins that callout (D-3115).
  - `header-values`: the same, but for CP-1 (`\#nottag`, `\[\[not a link\]\]`) and CP-4 (the table).
  - The others come back unchanged: `whole-note` and `inline-no-tags` have a joined old header, the rest have no header.
  - No other Markdown file in `tests/fixtures/` is changed by `undocs`.
- **Properties:** `undocs` is idempotent; a text without the mark comes back identical; both languages agree on generated texts.
- **Existing tests that change** (`AC-Test-Change`, owner's approval needed):
  - `packages/doc/test/rewrite_links.ac.test.ts`: a rename writes `[Alfa](./Gama.md)` instead of `[Alfa](Gama.md)` (AC-12).
  - `tests/fixtures/format/extract/expected.json`: image and PDF records for the `03 Embeds and images` and Notion round-trip fixtures.
  - Tests over `vaults/read-view/Pages/Odkazy.md`, `vaults/rename/Pages/Odkazy.md` and `vaults/type-moves/Pages/Odkazy.md` that expect a relative link or image to be unresolved or plain text. The test author lists them with the red tests.

## 9. Decided points (D-3161…D-3168 in order)

| # | Issue | Recommendation | Alternative |
| --- | --- | --- | --- |
| CP-1 | **Text you escaped yourself.** In a file saved by Docs, `\#word` typed to avoid a tag looks exactly like a tag Docs escaped. | **It becomes a tag** (the same for `\[\[x\]\]` and `\==x==`). Rare, and only after a Docs edit. | Never undo; every tag is lost after a Docs edit |
| CP-2 | **Renames and other jobs.** A job that must change a link in a Docs-saved note. | **It writes the cleaned note,** like any other edit (D-3116). | Skip such notes; their links break |
| CP-3 | **Finding a moved note by name** (AC-4). | **Only for paths that start with `./` or `../`,** which is all Tegg will write. Others stay as today. | For every Markdown link; changes how old vaults read |
| CP-4 | **A table inside a callout.** Docs moves it out of the callout. | **It stays below the callout.** Nothing shows it belonged inside. | None found |
| CP-5 | **Line breaks in a quoted property.** Docs turns `"a\nb"` into text with a visible `\n`. The same bytes could mean a real backslash. | **Read it as a backslash,** so paths such as `C:\new` survive. Tegg itself doesn't write that form. | Read it as a line break; such paths break |
| CP-6 | **The last node of a labelled mindmap deleted.** | **The label and one empty item stay,** as an empty map. | Turn it into a paragraph |
| CP-7 | **Searching for parts of an address.** `../Tasks/my%20task.md` would match a search for `tasks` in every note that links a task. | **Addresses of local links aren't searched;** the target's name is. | Search everything |
| CP-8 | **The `../` bug (§0)** exists in the released app. | **Fix it first, as its own bug fix** (§3 steps 1 and 2 with a failing test), before the rest of SM-1. | Leave it to SM-1 |

**AC fixes,** approved with them: AC-4 says "a path starting with `./` or `../`" (CP-3); AC-10 covers `header-values` too and names the exceptions of D-3115, CP-1, CP-4 and CP-5.

**For SM-2.** A property with several lines is written as a YAML block (`|-`), which depends on indentation and which Docs destroys (tested 2026-12-13, fixture `multi-line`; AP-2562).

**Red-test readings:** D-3170…D-3183 (BRD v1.453). **Build points:** D-3184…D-3191 (BRD v1.454).

## 10. Found in the QA review of PR 219, for the SM-1 build

- **Creating from a broken relative link:** `[x](../Tasks/Nový.md)` can't be created from its link (`Forbidden { Folder }`). The path has to be worked out first.
- **Invalid `%` sequences:** in `./100%%20A.md`, Rust decodes the valid parts and `decodeURIComponent` keeps the whole text, so the index lists the link and a rename misses it. Both readers need one decoder.
- **A trailing slash:** `[[./A.md/]]` resolves in `@tegg/doc` and not in Rust.
- **AC-1's list of forms** leaves out F (no `.md`, not a note link) and H (a reference link, not a link record; Docs rewrites it as an inline link).
