# Slices SM-2 and SM-3 Interface Contract (writing standard Markdown, converting a vault)

- **Status:** accepted (owner, 2026-12-13; CP-2 → D-3204, BRD v1.457; simplified by D-3205…D-3208, BRD v1.458). Written before the red tests (D-61), from `docs/acceptance/standard-markdown-writing.md` (FR-FMT-14 AC-17…AC-37, D-3193…D-3203).
- **Builds on** [standard-markdown.md](standard-markdown.md) (reading), [ms4-jobs.md](ms4-jobs.md) (jobs, backups, recovery), [ms3-shell.md](ms3-shell.md) §13, §14.5 (editor, header values), [ms5-capture.md](ms5-capture.md) §3, [v1-import.md](v1-import.md) §7.
- **One writer.** New bytes come only from `@tegg/doc` (D-82), through §1 and §2. The one Rust twin is `media_object`, as today.

Until a part is implemented it exists as a stub that compiles and returns a deliberately wrong result.

## 1. Body: `standardize`

```ts
/** What a written link leads to. `path` is from the vault root. `title`: the note's title; for an image, its object's title. */
export type StandardTarget = { path: string; title: string; kind: 'note' | 'day' | 'file' }

/** null: no such target; undefined: not known yet. In both cases the link keeps its form (D-3193). */
export type TargetLookup = (written: string, embed: boolean) => StandardTarget | null | undefined

export function standardize(source: string, text: string, target: TargetLookup, opts?: { header?: boolean }): string

/** One link or image in SM3's form: the only place that builds one. */
export function standardLink(source: string, t: StandardTarget, opts?: { text?: string; subpath?: string; embed?: boolean; width?: string; inTable?: boolean }): string
```

- `source` is the vault path of the note the text is in. `header` (default `true`) applies §2. Called by the conversion on whole notes, and on text Tegg is about to add (a capture, a pasted text, an imported note); never on old text that is being edited (D-3205).
- **`target`** is asked with the part of the link before `#` and `|`, in NFC. It answers as the link resolves today from `source`, so `standardize` never resolves names itself.
- **Text of a link:** the alias, else the title; for a day its date; for a PDF its file name. An image: the title of its object, else the file name without extension.
- **Path:** worked out from `source`'s folder, always starting with `./` or `../`. Encoded as `%XX`: space, `(`, `)`, `[`, `]`, `<`, `>`, `%`, `#`, `?`, `\`, `"`, control characters. All else stays, in NFC (D-3196). A day's path is the one its note has or would get. Without a note and with file names that aren't dates, the link stays `[[2026-10-14]]` (D-3225).
- `[[#Plan]]` becomes a link to `source` itself (D-3201). It stays in a text whose note has no file name yet (D-3227). In a heading, a link whose standard form would show another text stays (D-3228).
- **Escaping:** `\`, `[`, `]`, `*`, `_`, `` ` ``, `<`, `~`, `=`, `$`, `#`, `!` in a link's text are escaped where they would be read as Markdown; `|` in a table cell.
- **Callouts:** the type is the one Tegg shows (`calloutType`, which moves from the app's `read/callout.ts` to `@tegg/doc`). A name it doesn't know, `[!x]-`, `[!x]+` and metadata other than a mindmap layout stay (D-3114, D-3202).
- **Skipped:** code, math, HTML, comments, query fences, `![[note]]`, `==x==`, properties.
- **The read-back rule (SM5).** After converting a block, the whole text is parsed again. The block is kept only if the number and source of all other blocks is unchanged, and the block has the same `extract` result (targets compared by path), plain text, tasks, callout type and title, and map. If not, the block is tried once more with only its links converted, then left as it was.
- `standardize` is idempotent, and gives the same bytes on every device. Two Macs that convert the same vault write identical files.

## 2. Header: `standardHeader`

```ts
export function standardHeader(text: string): string
export function isStandardHeader(text: string): boolean   // standardHeader(text) === text
```

| Entry | Written |
| --- | --- |
| One-line value | Its own text, any spaces at the end replaced by two |
| `key:` before a list | No spaces at the end |
| A list of one-line items | `- item` without indent, values as below; one empty line after it |
| A list in brackets on one line | Unchanged, two spaces at the end |
| A value with a backslash before punctuation | Double quotes with `\x5C`; Docs drops the backslash otherwise |
| A value with line breaks | `"a\nb"` (D-3195) |
| A double-quoted value with `\"` or `\\` | Unquoted or in single quotes where YAML reads the same text back, else double quotes with `\x22`, `\x5C` |
| Comments, empty lines, nested maps, other shapes | Unchanged. Docs can still break a nested map; Tegg never writes one |

- One empty line precedes the closing `---`. Line endings and the BOM stay. Every value reads back equal, checked by parsing; otherwise the text comes back unchanged. An invalid or missing header, and one Docs joined, come back unchanged.
- **Writers of values** (`formatEntry`, `setValue`, `setAttribute`, `setFlowList`, `setRange`, `entryPatches`) write an entry in this layout when the file's header has it. New entries go before the last empty line. In an old header they write as today; only `standardHeader` changes a layout, and only the conversion calls it on an existing note (D-3206).
- **A first header** on a note without one has this layout (D-3211).
- **New files** are in this layout: `newNote`, `newObject`, `newDailyNote`, `tagFile`, `mediaObject` and its Rust twin, `importNote`, `importNew`.
- **Reading after Docs** changes rule H4 of standard-markdown §1 (D-3195): inside a double-quoted value, `\\n`, `\\t`, `\\x22`, `\\x5C` and `\\xNN` of a control character lose one backslash; any other `\\` stays. This ends the `\n` exception of AC-10.

## 3. Moving text: `moveText`

```ts
/** `text` written in the note `from`, as it must read in the note `to`: every `./` and `../` path leads to the same file. */
export function moveText(text: string, from: string, to: string): string
```

Pure path work, no lookup. `[[A]]` is left alone. Used by:

| Where | From → to |
| --- | --- |
| Paste inside Tegg | The clipboard's HTML carries `data-tegg-source`, the note's path. Text without it is pasted as it is |
| Turn into an object (`objectFromUnit` gains `source`, `path`) | The note → the new object |
| Templates (`expandDailyTemplate` gains both paths; new objects' templates) | The template → the new note |
| `merge-into` | Each merged note → the kept one |

Text copied to another program is the Markdown as in the file.

## 4. Editor and other writers

- `EditorUi` gains `standardTarget: TargetLookup`, answered at once from the loaded link records and the index; `undefined` while unknown.
- **New text is inserted in its final form.** Choosing from `[[` or `@`, `Link to…`, typing `[[A]]` in full and pasting text insert a standard link node when `standardTarget` knows the target, else the `[[…]]` node. Saving changes no form: `reconcile` writes what the document holds (AC-18).
- Chips look and behave alike in both forms: open, preview, change the target, edit the text, create a missing note.
- `wrapInMindmap`, `/mindmap`, `/callout` and media inserts write SM3's forms directly. Changing an old callout's type, an old map's layout, an old image's width or an old link's target keeps the old form (D-3210).
- **Quick Capture, Inbox and tasks:** the capture field shows `[[A]]` while typing; saving runs `standardize` with the new note's path. `append-link` gains `toPath` and `toTitle`.
- **Importer:** `import-note` and `import-new` end with `standardize`; the planner already knows every target. The scan is unchanged.

- **`EditorUi.source?: () => string`** gives the open note's vault path, which relative links start from. Without `source` or `standardTarget` the editor writes the old forms.

## 5. Conversion job

```ts
{ op: 'standardize'; targets: Record<string, StandardTarget | null> }   // TextOp; a key is what TargetLookup is asked with
```
```rust
JobOp::Convert                       // kind "vault-convert"
pub struct ConvertCheck { pub notes: usize, pub templates: usize, pub ask: bool }
impl Core {
    pub fn convert_check(&self) -> Result<ConvertCheck, CoreError>;  // a dry run; waits for the index; writes nothing
    pub fn convert_dismiss(&self) -> Result<(), CoreError>;          // "Not now", machine-local
}
```

- **IPC:** `convert_check`, `convert_dismiss` and `vault_convert`, which starts the job and confirms it (`Convert` is the confirmation). `convert_check` ends with `Cancelled` when the vault is closed.
- **The check** runs the same transform as the job and counts the files it would change, so 0 means there is nothing to do. It runs at low priority and doesn't occupy the job queue. `convert_check(atOpen)`: the app's own check at vault open doesn't count a vault whose question was answered (D-3221), and waits for the text engine (D-3223). `ask` is false on the phone, when the count is 0, and once the question was answered for this vault on this Mac. A count of 0 also marks it as asked. With `TEGG_TEST=1` the check at open finds nothing and marks nothing unless `TEGG_TEST_CONVERT_ASK=1` is set too (D-3230).
- **Plan:** every `.md` file the index knows, and those under `_templates/`. Left out: `.trash/`, `.tegg/`, files with an invalid or joined header, not-downloaded and read-only files, files with an open conflict. A Docs-saved note in the new forms is cleaned and converted in one write (D-3162).
- **Writes:** one file at a time through the base-checked write (ms4-jobs §3, §5). `modified` isn't changed (D-3197). An open note is changed through its editor (ms4-jobs §9).
- **Backup:** the zip of ms4-jobs §6, label `Convert notes to standard Markdown`, with `"keep": true` in `tegg-backup.json`. Rotation neither deletes nor counts such a zip (D-3199).
- **After a crash** there is no journal and no banner (D-3207): `ask` is only cleared by `Not now`, `Cancel` or a finished run, so the next start counts again and asks. A new run makes its own kept backup.
- **`Not converted`** (D-3208): the report lists notes left out for an invalid header (`its properties can't be read`) or one Google Docs joined (`damaged by Google Docs`).
- **No `Undo`;** the way back is the backup (D-3199).

## 6. UI

- **Dialog** `alertdialog`, `Convert notes to standard Markdown?`, default button `Not now`:
  > {n} notes would change (`notes` + `templates`, D-3214). Google Docs and other Markdown apps can then show and edit them. Tegg makes a backup first.
  > Before you convert, update Tegg on your phone and let sync finish. In Obsidian, callouts and mindmaps will show as plain quotes and lists.
- It opens on its own only when no other dialog is open and nobody has typed for 3 seconds; otherwise it waits.
- **Command** `vault.convertMarkdown`, `Convert notes to standard Markdown…`, Mac only. **Settings › Vault:** a row with the same name and the button `Convert…`. Both show `Checking notes…` until the count is known; at 0 the dialog says `All notes already use standard Markdown.` with `OK`.
- **Status:** `Converting {done} of {n} notes` with `Cancel`, `Converted {n} notes`, and the not-updated list with `Retry`. `Not converted` is its own section of that list, without `Retry`, and opens by itself after the run (D-3222).
- **Settings › Backups:** the line becomes `Tegg makes a backup before every change to many notes. The newest 10 are kept, and the one made before converting the vault stays until you delete it in Finder.` (CP-2)
- The fake core gets `convertCheck`, `convertDismiss` and the job, and `window.__teggFake.convert` to set the counts.

## 7. Limits

- A link's text is now part of the note. A rename in Tegg updates it (AP-288); a title changed by another program doesn't.
- A phone or Mac with a version before SM-1 shows the new forms as ordinary Markdown: labels as bold text, standard images as their description. It loses nothing.

## 8. Tests

- **Shared corpus** `tests/fixtures/format/standard-write/`: pairs of old and written text with their targets; the written side is read by both readers.
- **Generated vaults** for AC-20, AC-21, AC-23, AC-32: names with Czech letters in NFC and NFD, duplicates, `#`, `%`, brackets.
- **A Google Docs capture** for AC-26, made once by hand from the corpus note, before the build is finished.
- **Existing tests change** where they check written bytes (`AC-Test-Change`). The test author lists them with the red tests for the owner's approval. Tests that check reading old forms stay.

## 9. Order of work

1. `standardLink`, `standardize`, `standardHeader`, `moveText` with the corpus (AC-18…AC-23).
2. Every writer on the Mac and the phone, then the importer (AC-17, AC-22, AC-24, AC-25, AC-27).
3. The conversion (AC-28…AC-36).

Nothing is released before all three are done (D-3160), and SM-1 must be installed on both devices first.

## 10. Settled points

- **CP-1, jobs and old headers.** Gone with D-3206: no edit and no job changes an old header's layout.
- **CP-2, deleting the conversion backup (D-3204).** In Finder, and Settings › Backups says so. No `Delete…` button.
