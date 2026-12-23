# Slice EX-1 Interface Contract (export one note on the Mac)

- **Status:** written 2026-12-22, before the red tests (D-61), from `docs/acceptance/export.md` and D-3510…D-3521. Boards `Export`, `ExportDark`.
- **Builds on** [ms4-embeds.md](ms4-embeds.md) §5 (embed tree), [v1-queries.md](v1-queries.md) (query runs), [standard-markdown-writing.md](standard-markdown-writing.md) §1 (link text, addresses), [ms6-trash-media.md](ms6-trash-media.md) §6.2 (messages), §9.1 (`TEGG_TEST_REVEAL`).
- **No code exists yet.** The red commit adds none to the app: TypeScript tests import the modules below dynamically, and Rust tests hold their own stand-ins (§7).
- **Desktop only** (D-3521): no command, menu entry or registry entry on Android.

## 1. The export model

One model for all formats, plain JSON, built in the UI and passed to the writers and to the print page.

```ts
// packages/doc/src/export.ts, exported from @tegg/doc
export type ExportTarget =
  | { kind: 'note' }                              // a note, day or tag: only the link's text stays (D-3511)
  | { kind: 'file'; path: string }                // an image, PDF or other file in the vault (NFC, from the vault root)
  | { kind: 'missing' };                          // no such note or file
export type ExportProperty = { name: string; value: string };           // as the note shows them
export type ExportBody = {
  path: string; title: string;
  text: string;                                   // the whole file, decoded, own line endings
  from: number; to: number;                       // the part to export (UTF-16), the body or an embed's section
  broken: boolean;                                // the header can't be read (NFR-REL-03)
  links: Record<string, ExportTarget>;            // key: the target as written, before `#` and `|`, decoded, NFC
  linkTitles: Record<string, string>;             // same key: the title a link without own text shows
  embeds: ExportEmbed[];                          // block and inline, in file order
  queries: ExportQuery[];                         // one per `query` code block of the Markdown tree, also in quotes, callouts and lists, not in a comment; in file order
};
export type ExportEmbed = {
  value: string; line: number;                    // as in EmbedNode
  show: 'full' | 'part' | 'card' | 'title';       // part: a section or block embed; title: link mode, circular, too deep, missing, trashed
  title: string;                                  // missing or trashed: the written name
  properties: ExportProperty[];                   // card only
  body: ExportBody | null;                        // full and part only
};
export type ExportRow = { path: string; cells: string[] };              // cells[0] is the title; a list has only that
export type ExportQuery = {
  title: string;
  display: 'table' | 'list';                      // a Wall and a Graph are lists (FR-EXP-03 AC-4)
  columns: string[];                              // table only: header texts, the title's first
  groups: { name: string | null; rows: ExportRow[] }[];                 // one group named null when not grouped
  more: string | null;                            // `25 more not shown`, ready to print
  message: string | null;                         // what the note says: no results, not found, in the trash, unreadable, no context: then no groups;
                                                  // an ignored part of the query (`… so it is ignored.`): with its groups, as in the note
};
export type ExportDoc = ExportBody & {
  properties: ExportProperty[];
  file: { name: string; target: ExportTarget } | null;                  // an Image or PDF object's own file (its `file:`), else null (D-3522)
};
export type ExportStrings = {
  image: string; pdf: string;                     // `[Image: {name}]`, `[PDF: {name}]`
  callout: Record<string, string>;                // the types of FR-EDT-02 AC-3 → label (`note` → `Note`), from the catalog. The writer maps aliases
                                                  // (`hint` → `tip`); an unknown type shows its name as written (`budget`), as in the note
};

export type ExportOut = {
  text: string;
  files: { path: string; name: string }[];        // vault path → name in `attachments/`, in the text's order, each path once
  missing: string[];                              // files not found, each once
};
export function exportMarkdown(doc: ExportDoc, opts: { properties: boolean }): ExportOut;
export function exportText(doc: ExportDoc, opts: { properties: boolean; strings: ExportStrings }): ExportOut;   // files always []
```

Both are pure and total: they never throw, whatever the text.

```ts
// app/ui/src/export/model.ts
export type ExportDeps = {
  embedNotes(paths: string[]): Promise<EmbedNoteDto[]>;                 // `embed_load` with `media: true`, so files resolve (v1-previews §2)
  queryRun(source: QuerySourceDto, host: string | null, env: QueryEnvDto): Promise<QueryResultDto>;
};
export function buildExport(note: { path: string; text: string; links: LinkTargetDto[] }, types: TypeDto[], env: QueryEnvDto, deps: ExportDeps): Promise<ExportDoc>;
export function exportFileName(path: string, ext: 'md' | 'zip' | 'txt' | 'pdf'): string;    // the note's file stem, NFC, plus the extension
```

- Embeds come from `buildEmbedTree` with `readOnly: true`, so depth 3 and circular embeds are as on screen (D-3517).
- While the index is still being built, a query with no rows or only some makes `buildExport` fail, so nothing is exported.
- A query fence runs like its block: its own usage, filters and sort, `host` the note the fence is in. The run returns every
  result (D-1451); `buildExport` keeps the first `def.limit` where the note does, in an ungrouped List or Table (`limitApplies`, D-2189), and `more` is the number it left out,
  when above 0 (D-3515). Grouped blocks, Walls and Graphs have every result, as in the note. A group's name is its text without the badge (`2026`, not `This year`). Every group is there, folded or not, and an empty group too when the note shows it. A row in two groups is in both.
- `properties` of the note: `Tags` first when it has any (names joined by `, `, D-3524), then those its property panel lists with a value, in the panel's order, with the panel's names; values as text: dates as the note
  shows them, links as their titles joined by `, `, a checkbox `Yes` or `No`. `id` and the other `HIDDEN_KEYS` are never in it, nor what the panel has under
  `Other properties` (D-3523), nor the note's own Created and Modified (D-3524). An Image or PDF
  object's `File` isn't either, since the file itself is there; its `Size` is as the note shows it (`1.2 KB`).
- A card's `properties` are the type's card keys that hold a property, with a value, in their order, as the card shows them; the text (`body`, `description`) isn't one.
  `tags` (names joined by `, `), `created` and `modified` (dates as the note shows them) count when they are card keys, with their catalog labels.
- Dates in `properties` are never relative: a day the note shows as `Today` or `Yesterday` is written as its date in the chosen format, since the file is read later.
- `linkTitles` of a day is its date as the note shows it. An embed whose section is missing is `title`.

## 2. Markdown

1. **Edits, not a new serialization.** The output is `text[from, to)` with only the ranges below replaced; every other byte stays, line endings included.
   With `properties: true` the header is copied byte for byte before it. A BOM is dropped.
2. **`properties: false`:** no header; `# <title>` and an empty line come first, unless the first block is a level 1 heading with that title. Titles, names and
   values put into Markdown are escaped with `linkText`.
3. **Links to notes, days and tags** → the text they show: the alias or link text as written, else the title, with ` › <section>` for a link to a heading (D-156), not for a block ID. `[[#Section]]` is only `Section`. `#tag` stays. A link inside a mindmap as well.
4. **Files.** An image → `![<text>](attachments/<name>)`, a PDF or other file, shown or linked → `[<text>](attachments/<name>)`. `<text>` is the written text or alias,
   else the file name with its extension; an image's width stays (`|300`). `<name>` in the address goes through `encodePath`.
5. **Names in `attachments/`:** the file's own name, NFC. A name already taken, compared without case, gets ` (2)`, ` (3)`… before the extension.
6. **A missing file** → `<file name>` as plain text, in every format, and `missing` has it, one of an embedded note too. A target with an extension other than `.md` is a file
   (`isAttachmentTarget`), shown or linked. A missing note keeps the link's text.
7. **Comments** (`%%…%%`) are cut wherever they are, in embedded notes, lists, callouts, headings and table cells too, and whatever is in them counts for nothing: no file, embed or query.
   A comment is what the read view hides: `markdownTree`'s comment nodes and its comment blocks. Text the note shows although it has `%%` (unclosed, D-1628; begun mid-paragraph and closed on a
   later line; a closing `%%` right after a quote) is exported as it is shown. A comment that was alone in its block goes with the empty lines after it; in code they stay.
8. **Web links and web images** stay as written.
9. **Embeds.** `full`: `**<title>**`, an empty line, the body converted by these rules. `part`: the body only. `card`: `**<title>**`, an empty line, then `- <name>: <value>`
   per property. `title`: the title. Only an embed alone at the top level is
   `full`, `part` or `card`; any other is `title` (D-419).
   **A query block** in a quote or callout: every added line repeats its `> ` marks (an empty line is `>` alone); in a list item the first line follows the item's mark and the others are
   indented to its content (empty lines stay empty). Exactly one empty line separates an added part from what follows. Embedded headers are never written.
10. **Queries.** `**<title>**`, an empty line, then per group `**<name>**` and an empty line when named, and its rows: a GFM table (`| a | b |`, `| --- | --- |`), or `- <title>`
    lines. A `message` comes before the groups, `more` after them, each a paragraph. Blocks are separated by one empty line. Cells are escaped with `linkText(…, true)`.
11. Files of embedded notes share one `attachments/` and one numbering.
12. **An Image or PDF object** (`file` not null, D-3522): the file by rule 4 or 6 (its text is `file.name`) and an empty line come after the header or added title, before the body. With an empty body the text ends after the file, with one line break. When the body
    starts with the level 1 heading that stands for the title (rule 2), the file comes after that heading, with properties on and off. Its `file:` line in the header stays as it is. Only for the exported note itself: an embedded one follows rule 9.
13. **`broken`:** with `properties: true` the file's text unchanged, no files; with `false` rule 2's title, then the text. Nothing is converted, and comments stay: it is the text the source view
    shows (FR-EXP-04 AC-4).
14. **Reference-style links and images** (`![text][label]`, `[text][label]`), in every format: as the inline form with the definition's address. A definition of a vault file or note goes, since what refers to
    it is written out in its place; one of a web address stays as written, and so do its references in Markdown. In a mindmap's node they stay as the note shows them, except in Markdown. `embed_load` with `media: true` resolves their targets too.
15. **Tables** are read as the note shows them (D-606): a bare `|` in `[[note|text]]` doesn't end a cell, in the header, around a comment or in one. In every format.

## 3. Plain text

UTF-8, LF, no BOM, exactly one line break at the end. The title is line 1; a first level 1 heading with the same text isn't repeated. With properties, an empty
line and one `Name: value` line each follow. Blocks are separated by one empty line. EX1 gives the form of each block; in addition:

| Element | Written |
| --- | --- |
| Line break in a paragraph, soft or hard | A line break |
| List | No empty lines between items; ordered items keep their numbers; an item's further blocks are indented by two spaces, a nested list directly under its item, any other block after one empty line |
| Quote | Its content, indented by two spaces; empty lines stay empty, as in callouts and lists |
| Horizontal line | `----------` |
| Footnote | `[1]` in the text; `[1] <text>` where the definition is |
| HTML | As in the source |
| An Image or PDF object's file (D-3522) | `[Image: <name>]` or `[PDF: <name>]` as a block of its own after the title and properties |
| Callout | Its content starts on the line after the title; without a title, `Note:` with the type's label |
| Mindmap | `- ` items, nested by two spaces, without the label |
| Link to a file, not shown | Its text, else the file name |
| Added title, broken header | The whole file, header included, after the title |
| Block ID `^id` | Left out |
| Embed | `full`: title, empty line, body. `part`: body. `card`: title, then `Name: value` lines. `title`: the title |
| Query | Title, then per group its name and its rows (EX1's table lines, or `- <title>`), then `more`; a `message` comes before the groups; each separated by an empty line |

Exactly one empty line follows a card's title. In Markdown everything added, embedded text and queries included, has the exported note's own line ending; without one, LF.

## 4. Files (Rust, `tegg_core::export`; AR-03)

The code is in `tegg-vault`, the only crate that touches files (AR-04 AC-1); `tegg_core::export` re-exports it.

```rust
pub enum ExportError { InVault, NotFound(String), Io(std::io::Error) }        // Debug
pub struct ExportFile { pub path: String, pub name: String }
/// The real place of `dest` (its folder resolved), or `InVault`: symlinks and letter case don't hide the vault (D-3516).
pub fn check_place(vault: &Path, dest: &Path) -> Result<PathBuf, ExportError>;
pub fn write_text(vault: &Path, dest: &Path, text: &str) -> Result<(), ExportError>;
/// `<note>` and `attachments/<name>`, the files' bytes as they are.
pub fn write_zip(vault: &Path, dest: &Path, note: &str, text: &str, files: &[ExportFile]) -> Result<(), ExportError>;
/// Moves a finished file (the PDF) to `dest` by a rename; `made` is in `dest`'s folder.
pub fn place(vault: &Path, made: &Path, dest: &Path) -> Result<(), ExportError>;
/// `place` for the PDF: `Io`, and `made` is removed, unless it is whole.
pub fn place_pdf(vault: &Path, made: &Path, dest: &Path) -> Result<(), ExportError>;
```

- Each calls `check_place` first. A temporary file `.tegg-export-<random>.tmp` in `dest`'s folder is written, synced, then renamed (FR-SYN-02). On an error it is removed; after a kill
  only it may remain. `dest` has its old bytes or all the new ones.
- `ExportFile.path` must be inside the vault, not in `.tegg/` or `.trash/`, and no symlink out of it; else `NotFound`.
- When `dest` itself is a symlink, the link is replaced by the file; what it led to, a vault note for instance, is untouched. The answer is `Ok`.
- `ExportFile.name` is one file name: with `/` or `\`, or when it is `.` or `..`, it is `NotFound`. `NotFound` holds the vault path as given.
- A folder of `dest` that is gone is `Io`. A missing `made` is `Io`; `made` is removed when `place` fails, but a `made` in the vault is `InVault` and is never moved or removed.
- A PDF is whole when it starts with `%PDF-`, ends with `startxref`, an address and `%%EOF`, and its cross-reference table is at that address. On a full disk the print operation reports a cut file as done.
- The exported file, the PDF too, gets the permissions of a normal new file (0666 less the umask), not a temp file's 0600; a replaced file's own permissions aren't kept.
- `check_place` compares folders by device and inode up the tree, so `/System/Volumes/Data/…` doesn't hide the vault either.
- Zip: deflate, names NFC, with the UTF-8 flag on every name that isn't ASCII, `note` first, no folder entries. Files are streamed.

## 5. Commands and the PDF window (`app/src-tauri`, `#[cfg(desktop)]`)

| Command | Window | Answer |
| --- | --- | --- |
| `export_pick { name, format }`, format `md`, `zip`, `txt`, `pdf` | main | `{ id: number, name: string }`; `null` = cancelled; error `InVault` |
| `export_write { id, note, text, files }` | main | `null`; for `zip` writes §4's zip with `note` as the note's file name, else the text (`note` ignored). A used or unknown `id` is `NotFound` |
| `export_pdf { id, doc: ExportDoc, properties, page }`, page `a4`, `letter` | main | `null` once the file is there; errors `Timeout`, `Io` |
| `export_reveal { id }` | main | `Show in Finder` (`TEGG_TEST_REVEAL` records `reveal <path>`) |
| `export_page_get` | export | `{ doc, properties, page }` |
| `export_page_ready { ok }` | export | `null` |

Errors are `{ kind, message }`: `InVault`, `NotFound`, `Io`, `Timeout`. The UI never gets or sends a path: `id` stands for the chosen place, and is good for one write and any
number of reveals, in this run of the app. The `export` window may call only its two commands (its own capability file, NFR-SEC-03).

`export_pdf` opens a window labelled `export` with `export.html` (named literally in its one `WebviewWindowBuilder` statement, with `.visible(false)`), never shown, waits for `export_page_ready { ok: true }`, and saves with `WKWebView`'s print operation (no panels,
margins 20 mm, paper 595.28 × 841.89 pt or 612 × 792 pt, the job title is the note's title) into a temporary file, then `place_pdf`. The window is closed in every case. `ok: false`, or
no answer in 30 s: `Timeout`, nothing written. A print operation that fails, or gives no answer in 60 s, is `Io`; its file is removed, also when it ends later. One PDF at a time.
`tegg-media:` answers the `export` window from the vault of the exported note, whatever vault is opened meanwhile.

## 6. UI

### 6.1 Command and dialog

- `note.export`, title key `cmd.exportNote` (`Export…`), section `edit`, no shortcut, listed when a note is open (a tag's page and a Daily Note are notes too), not for one in the trash. In `More` it follows `Change type…`; a tag's page has it in `Tag actions`, before its last
  separator.
- `div[role=dialog][aria-label="Export note"]`, modal: `radiogroup` `Format` with the radios `Markdown`, `Plain text`, `PDF` (descriptions through `aria-describedby`), checkbox `Include
  properties`, `radiogroup` `Page size` (`A4`, `Letter`), only for PDF, `p.export-saves-as`, buttons `Cancel` and `Export…`. The focus starts on the chosen format.
- `export.savesAs` and `export.savesAsWith` (EX2's `with {images} and {pdfs}`): `Saves as {name}`, with files `Saves as {name}, with {files}`: `2 images`, `1 PDF`, `1 file`, joined by ` and `, only the kinds there are. Missing files don't count.
- Order after `Export…`: the note's `flush()`; if it isn't saved after that, close, nothing more (its own message shows). Then `buildExport`, `export_pick` (again with `InVault`'s
  `Choose again…`), then `export_write` or `export_pdf`. Until a place is
  chosen the dialog stays open, its buttons disabled. **Once it is chosen the dialog closes**, the focus returns, and `role="status"` reads `Exporting…` (board C), so the note can be edited meanwhile
  (FR-EXP-02 AC-7); the export has the text of the moment `Export…` was pressed. `Export…` is disabled while one runs, in the menus and greyed out in the palette. Cancelled: the dialog stays with its choices.
- **Done:** `role="status"`: `Exported to {name}`, and the missing-files sentence, with the button `Show in Finder`. **`InVault`:** `role="alert"` in the dialog with `Choose
  again…`. **Any other error:** `role="alert"` `The note couldn't be exported.` in the window, after the dialog has closed, a chosen folder that is gone included.
- `Exported to {name}` closes by itself after 20 s, but stays until it is dismissed when files are missing; the failure stays too. Both have the button `Dismiss`.
- While the note has no file yet, `Export…` is disabled with the description `Nothing to export yet.`; while an export runs, with `Exporting…`.

### 6.2 Strings

EX2 under `export.*` in `app/ui/src/i18n/catalog.ts`, and: `Opens in Obsidian and other editors`, `Text only, without formatting`, `For reading, sending and printing` (formats), `[Image: {name}]`,
`[PDF: {name}]`, `Yes`, `No`, `Nothing to export yet.`, `Dismiss`.

### 6.3 The print page (`app/ui/export.html`, `app/ui/src/export/print.tsx`)

- `main.export-page[data-page="a4|letter"]`, as wide as the text area (170 mm, 175.9 mm), always the light theme. It draws `doc` only; it loads nothing but `tegg-media:` images, with `decoding="sync"`, so that a print never comes before an image is decoded.
- `h1.export-title`, with properties `dl.export-properties`, then an Image or PDF object's file (`.export-file`: the `img`, or a PDF's name; D-3522); embeds as `section.export-embed`; queries as `section.export-query` with a real `table` or `ul`, every row; a mindmap as one
  `figure.export-map > svg`, all nodes unfolded, scaled down to fit the text area; no `button`, `input`, `[contenteditable]`. Checklist boxes are drawn.
- **It breaks its pages itself** (the plan's prototype): an element that starts a page has `data-page-start` and `break-before: page`. A heading stays with the first two lines after it.
  Rows, images and maps move whole. A table that goes on repeats its `thead`. Paragraphs, and only a row or a code block taller than a page, are split between lines, with at least two lines on each side in a paragraph;
  the part that goes on is an element of its own with `data-page-start`, so every page but the first begins at one.
- **Ready:** after fonts, every image (`complete`, or failed and replaced by its name) and the page breaks, `main` gets `data-ready` and `export_page_ready { ok: true }` is called once.

## 7. Tests

- **Rust:** `crates/tegg-core/tests/ac_export.rs` holds a module `fallback::export` with §4's signatures that writes nothing, imported at the top; each call goes through
  `{ use tegg_core::*; export::… }`, so the real module is used as soon as it exists. The build deletes the stand-ins.
- **Fake core** (`app/ui/test/fake-export.ts`): §5's commands. `FakeOptions.export?: { pick?: (string | null | 'InVault')[]; fail?: 'Io' | 'Timeout'; holdMs?: number; page?: { doc: ExportDoc; properties: boolean; page: 'a4' | 'letter' } }`:
  `pick` answers in turn, then the suggested name. `calls()` records them all; none is a vault write.
- **Real app:** `TEGG_TEST_PICK_SAVE` (the path the save dialog answers; empty = cancel; with `|` several, in turn), `TEGG_TEST_EXPORT_TIMEOUT_MS` (instead of 30 s), `TEGG_TEST_EXPORT_NOT_READY=1` (the print page's answer is
  ignored). Marks: `export-dialog`, `export-done:<md|zip|txt|pdf>`, `export-failed:<kind>`,
  `export-cancelled`, `export-running` (a place is chosen), each written every time. `TEGG_TEST_EXPORT_HOLD_MS` holds a write that long before it
  starts, and a PDF after its page is ready, right before the print operation. Only in test mode.
- `ac_android_commands.rs` (`ar_03_ac9_command_sets_per_platform`) lists the desktop's own commands: the build adds §5's six there, with the trailer `AC-Test-Change: …; behaviour-unchanged` (D-3521).
- `app/webkit/serve-built.ts` gets `export.html` with the build of the page.

## 8. Points the owner decided (2026-12-22)

CP-1 → D-3522 (an Image or PDF object's file comes first), CP-2 → D-3523 (`Other properties` left out), CP-3 → D-3524 (`Tags` first).
