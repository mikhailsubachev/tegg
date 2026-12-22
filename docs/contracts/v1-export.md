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
  queries: ExportQuery[];                         // one per `query` fence, in file order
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
  message: string | null;                         // broken or empty: what the note shows; then no groups
};
export type ExportDoc = ExportBody & { properties: ExportProperty[] };
export type ExportStrings = { image: string; pdf: string };             // `[Image: {name}]`, `[PDF: {name}]`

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
  embedNotes(paths: string[]): Promise<EmbedNoteDto[]>;
  queryRun(source: QuerySourceDto, host: string | null, env: QueryEnvDto): Promise<QueryResultDto>;
};
export function buildExport(note: { path: string; text: string; links: LinkTargetDto[] }, types: TypeDto[], env: QueryEnvDto, deps: ExportDeps): Promise<ExportDoc>;
export function exportFileName(path: string, ext: 'md' | 'zip' | 'txt' | 'pdf'): string;    // the note's file stem, NFC, plus the extension
```

- Embeds come from `buildEmbedTree` with `readOnly: true`, so depth 3 and circular embeds are as on screen (D-3517).
- A query fence runs like its block: its own usage, filters and sort, `host` the note the fence is in. `rows` are what the run returns; `more` is
  `total − rows.length` when above 0 (D-3515). Every group is there, folded or not, and an empty group too when the note shows it. A row in two groups is in both.
- `properties` of the note are those its property panel lists with a value, in the panel's order, with the panel's names; values as text: dates as the note
  shows them, links and tags as their titles and names joined by `, `, a checkbox `Yes` or `No`. `id` and the other `HIDDEN_KEYS` are never in it.

## 2. Markdown

1. **Edits, not a new serialization.** The output is `text[from, to)` with only the ranges below replaced; every other byte stays, line endings included.
   With `properties: true` the header is copied byte for byte before it. A BOM is dropped.
2. **`properties: false`:** no header; `# <title>` and an empty line come first, unless the first block is a level 1 heading with that title. Titles, names and
   values put into Markdown are escaped with `linkText`.
3. **Links to notes, days and tags** → the text they show: the alias or link text as written, else the title. `#tag` stays. A link inside a mindmap as well.
4. **Files.** An image → `![<text>](attachments/<name>)`, a PDF or other file, shown or linked → `[<text>](attachments/<name>)`. `<text>` is the written text or alias,
   else the file name with its extension; an image's width stays (`|300`). `<name>` in the address goes through `encodePath`.
5. **Names in `attachments/`:** the file's own name, NFC. A name already taken, compared without case, gets ` (2)`, ` (3)`… before the extension.
6. **A missing file** → `<file name>` as plain text, and `missing` has it. A missing note keeps the link's text.
7. **Comments** (`%%…%%`) are cut. A comment that was alone in its block goes with the empty lines after it; in code they stay.
8. **Web links and web images** stay as written.
9. **Embeds.** `full`: `**<title>**`, an empty line, the body converted by these rules. `part`: the body only. `card`: `**<title>**`, an empty line, then `- <name>: <value>`
   per property. `title`: the title. Every added line repeats what precedes the embed on its line in a quote, callout or list. Embedded headers are never written.
10. **Queries.** `**<title>**`, an empty line, then per group `**<name>**` and an empty line when named, and its rows: a GFM table (`| a | b |`, `| --- | --- |`), or `- <title>`
    lines. Then `more`, or only `message`, as a paragraph. Blocks are separated by one empty line. Cells are escaped with `linkText(…, true)`.
11. Files of embedded notes share one `attachments/` and one numbering.
12. **`broken`:** with `properties: true` the file's text unchanged, no files; with `false` rule 2's title, then the text.

## 3. Plain text

UTF-8, LF, no BOM, exactly one line break at the end. The title is line 1; a first level 1 heading with the same text isn't repeated. With properties, an empty
line and one `Name: value` line each follow. Blocks are separated by one empty line. EX1 gives the form of each block; in addition:

| Element | Written |
| --- | --- |
| Line break in a paragraph, soft or hard | A line break |
| List | No empty lines between items; ordered items keep their numbers; an item's further blocks are indented by two spaces |
| Quote | Its content, indented by two spaces |
| Horizontal line | `----------` |
| Footnote | `[1]` in the text; `[1] <text>` where the definition is |
| HTML | As in the source |
| Callout without a title | `Note:` with the type's label |
| Block ID `^id` | Left out |
| Embed | `full`: title, empty line, body. `part`: body. `card`: title, then `Name: value` lines. `title`: the title |
| Query | Title, then per group its name and its rows (EX1's table lines, or `- <title>`), then `more` or `message`, each separated by an empty line |

## 4. Files (Rust, `tegg_core::export`; AR-03)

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
```

- Each calls `check_place` first. A temporary file `.tegg-export-<random>.tmp` in `dest`'s folder is written, synced, then renamed (FR-SYN-02). On an error it is removed; after a kill
  only it may remain. `dest` has its old bytes or all the new ones.
- `ExportFile.path` must be inside the vault, not in `.tegg/` or `.trash/`, and no symlink out of it; else `NotFound`.
- Zip: deflate, names NFC with the UTF-8 flag, `note` first, no folder entries. Files are streamed.

## 5. Commands and the PDF window (`app/src-tauri`, `#[cfg(desktop)]`)

| Command | Window | Answer |
| --- | --- | --- |
| `export_pick { name, format }`, format `md`, `zip`, `txt`, `pdf` | main | `{ id: number, name: string }`; `null` = cancelled; error `InVault` |
| `export_write { id, note, text, files }` | main | `null`; for `zip` writes §4's zip, else the text |
| `export_pdf { id, doc: ExportDoc, properties, page }`, page `a4`, `letter` | main | `null` once the file is there; errors `Timeout`, `Io` |
| `export_reveal { id }` | main | `Show in Finder` (`TEGG_TEST_REVEAL` records `reveal <path>`) |
| `export_page_get` | export | `{ doc, properties, page }` |
| `export_page_ready { ok }` | export | `null` |

Errors are `{ kind, message }`: `InVault`, `NotFound`, `Io`, `Timeout`. The UI never gets or sends a path: `id` stands for the chosen place, and is good for one write and any
number of reveals, in this run of the app. The `export` window may call only its two commands (its own capability file, NFR-SEC-03).

`export_pdf` opens a window labelled `export` with `export.html`, never shown, waits for `export_page_ready { ok: true }`, and saves with `WKWebView`'s print operation (no panels,
margins 20 mm, paper 595.28 × 841.89 pt or 612 × 792 pt, the job title is the note's title) into a temporary file, then `place`. The window is closed in every case. `ok: false`, or
no answer in 30 s: `Timeout`, nothing written. One PDF at a time.

## 6. UI

### 6.1 Command and dialog

- `note.export`, title key `cmd.exportNote` (`Export…`), section `edit`, no shortcut, listed when a note is open, not for one in the trash. In `More` it follows `Change type…`.
- `div[role=dialog][aria-label="Export note"]`, modal: `radiogroup` `Format` with the radios `Markdown`, `Plain text`, `PDF` (descriptions through `aria-describedby`), checkbox `Include
  properties`, `radiogroup` `Page size` (`A4`, `Letter`), only for PDF, `p.export-saves-as`, buttons `Cancel` and `Export…`. The focus starts on the chosen format.
- `export.savesAs`: `Saves as {name}`, with files `Saves as {name}, with {files}`: `2 images`, `1 PDF`, `1 file`, joined by ` and `, only the kinds there are. Missing files don't count.
- Order after `Export…`: the note's `flush()`; if it isn't saved after that, close, nothing more (its own message shows). Then `buildExport`, `export_pick` (again with `InVault`'s
  `Choose again…`), then `export_write` or `export_pdf`. While it runs both buttons are disabled and the button reads `Exporting…`. Cancelled: the dialog stays with its choices.
- **Done:** the dialog closes, `role="status"`: `Exported to {name}`, and the missing-files sentence, with the button `Show in Finder`. **`InVault`:** `role="alert"` in the dialog with `Choose
  again…`. **Any other error:** `role="alert"` `The note couldn't be exported.`; the dialog stays.

### 6.2 Strings

EX2 under `export.*` in `app/ui/src/i18n/catalog.ts`, and: `Opens in Obsidian and other editors`, `Text only, without formatting`, `For reading, sending and printing` (formats), `[Image: {name}]`,
`[PDF: {name}]`, `Yes`, `No`.

### 6.3 The print page (`app/ui/export.html`, `app/ui/src/export/print.tsx`)

- `main.export-page[data-page="a4|letter"]`, as wide as the text area (170 mm, 175.9 mm), always the light theme. It draws `doc` only; it loads nothing but `tegg-media:` images.
- `h1.export-title`, with properties `dl.export-properties`; embeds as `section.export-embed`; queries as `section.export-query` with a real `table` or `ul`, every row; a mindmap as one
  `figure.export-map > svg`, all nodes unfolded, scaled down to fit the text area; no `button`, `input`, `[contenteditable]`. Checklist boxes are drawn.
- **It breaks its pages itself** (the plan's prototype): an element that starts a page has `data-page-start` and `break-before: page`. A heading stays with the first two lines after it.
  Rows, images and maps move whole. A table that goes on repeats its `thead`. Only a row, or a code block, taller than a page is split, between lines.
- **Ready:** after fonts, every image (`complete`, or failed and replaced by its name) and the page breaks, `main` gets `data-ready` and `export_page_ready { ok: true }` is called once.

## 7. Tests

- **Rust:** `crates/tegg-core/tests/ac_export.rs` holds a module `fallback::export` with §4's signatures that writes nothing, imported at the top; each call goes through
  `{ use tegg_core::*; export::… }`, so the real module is used as soon as it exists. The build deletes the stand-ins.
- **Fake core** (`app/ui/test/fake-export.ts`): §5's commands. `FakeOptions.export?: { pick?: (string | null | 'InVault')[]; fail?: 'Io' | 'Timeout'; holdMs?: number; page?: { doc: ExportDoc; properties: boolean; page: 'a4' | 'letter' } }`:
  `pick` answers in turn, then the suggested name. `calls()` records them all; none is a vault write.
- **Real app:** `TEGG_TEST_PICK_SAVE` (the path the save dialog answers; empty = cancel; with `|` several, in turn), `TEGG_TEST_EXPORT_TIMEOUT_MS` (instead of 30 s), `TEGG_TEST_EXPORT_NOT_READY=1` (the print page's answer is
  ignored). Marks: `export-dialog`, `export-done:<md|zip|txt|pdf>`, `export-failed:<kind>`. Only in test mode.
- `app/webkit/serve-built.ts` gets `export.html` with the build of the page.

## 8. Open points for the owner

| ID | Question | Recommendation |
| --- | --- | --- |
| CP-1 | **Exporting an Image or PDF object itself.** Its note has only properties and a description; the file is named in `file:`. (a) The file comes first in the export, as if the note showed it. (b) Only the note's own text | (a): on screen the note shows the picture |
| CP-2 | **Properties under `Other properties`** (hidden ones and keys the type doesn't know), in plain text and PDF with `Include properties` on. (a) Left out. (b) Included | (a): you chose not to show them. Markdown keeps the whole header anyway |

No test covers these two until they are decided.
