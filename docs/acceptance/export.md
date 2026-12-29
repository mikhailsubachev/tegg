# Acceptance Criteria: Export (slice EX-1: one note on the Mac)

See [README](README.md) for conventions. Requirements **FR-EXP-01…05** (BRD §6.20). Plan: `docs/archive/plans/ex-1-single-note-export-plan.md`; decision D-3510 (plain text); boards `Export` and `ExportDark`, sections A–D. The PDF prototype is done (plan, "What the prototype showed"); contract: `docs/contracts/v1-export.md`.

**Status: approved** (owner, 2026-12-22: "Accept all"): AP-2754…AP-2764 (in the plan) → D-3511…D-3521, in order; CP-1…CP-3 (contract §8) → D-3522…D-3524.

**Out of scope.** Several notes, a query result, linked notes to depth N, the whole vault (FR-EXP-06), HTML, DOCX, page breaks before H1 (AP-2763).

**Risk tiers.** T1 (data loss): FR-EXP-01 AC-5, FR-EXP-02 AC-9, AC-10. T2 (silently wrong or missing content, or private text exported): FR-EXP-01 AC-3, FR-EXP-02 AC-2…AC-5, AC-8, AC-13, FR-EXP-03 AC-1…AC-6, FR-EXP-04 AC-1, AC-2. The rest is T3.

**Fixture.** `tests/fixtures/vaults/export/`, synthetic, written byte-exact by the test author: `Pages/Plán zahrady.md` (every block kind of EX1, two images, one PDF), `Pages/Jen text.md` (no files), `Pages/Vložení.md` (full, card, link, circular and depth-4 embeds), `Pages/Dotazy.md` (List, Table with 75 results, grouped, Wall and broken query blocks), `Pages/Široká mapa.md`, `Pages/Dlouhá.md` (over 10 pages), `Pages/Chybí obrázek.md`, `Pages/Rozbitá hlavička.md`.

---

## Reference tables

### EX1. What each block becomes

| Block | Markdown | Plain text | PDF |
| --- | --- | --- | --- |
| Heading | As written | Its text, an empty line before and after | Heading |
| Bold, italic, strike, highlight, inline code | As written | The text only | Formatted |
| List, checklist | As written | `- `, `1. `, `[ ] `, `[x] `, nested by two spaces | List, boxes |
| Table | As written | One line per row, cells joined by ` \| `, the header row first | Table |
| Callout | As written, content converted | `Note: Title`, the content indented by two spaces | Callout |
| Code, math | As written | The source, without fences or `$` | Code block; math as its source |
| Link to a note, day or tag (AP-2754) | Its text; a tag stays `#tag` | Its text; a tag stays `#tag` | Its text |
| Web link | As written | Its text only (D-3510) | A link that can be clicked |
| Image in the vault | `![text](attachments/<file>)` | `[Image: <text or file name>]` | The image |
| PDF in the vault | `[<file>](attachments/<file>)` | `[PDF: <file>]` | Its file name |
| Image from the web | As written | `[Image: <text or address>]` | Its address; never loaded |
| Mindmap (AP-2755) | Its label and list, as written | An indented list | The drawing |
| Comment `%%…%%` (AP-2756) | Left out | Left out | Left out |
| Embedded note, query block | FR-EXP-03 | FR-EXP-03 | FR-EXP-03 |

"As written" means the same bytes as in the note. Reference-style links and images (`![text][label]`) are exported like the inline ones; the definition of a vault file or note goes with them (QA review m3).

### EX2. Strings (English)

`Export…` · `Export note` · `Format` · `Markdown` · `Plain text` · `PDF` · `Include properties` · `Page size` · `A4` · `Letter` · `Saves as {name}` · `with {images} and {pdfs}` (plural forms) · `Exporting…` · `Exported to {name}` · `Show in Finder` · `Choose a folder outside the vault.` · `Choose again…` · `The note couldn't be exported.` · `{count} files weren't found and are missing from the export.` (plural forms) · `{count} more not shown`

---

### FR-EXP-01 Export a single note

- **AC-1** **Where it is.** On `note/Pages/Plán zahrady.md`, the `More` menu has `Export…`, and the palette lists `Export…` (`note.export`, no shortcut). Both open the dialog `Export note`. It is offered for every type, Image and PDF objects included, and not on pages that aren't a note or for a note in the trash. *(L5)*
- **AC-2** **The dialog (AP-2761).** It opens with Markdown chosen, and has `Format`, `Include properties`, `Cancel` and `Export…`; `Page size` shows only for PDF, with A4 chosen. The line `Saves as {name}` follows the choices: `Plán zahrady.zip, with 2 images and 1 PDF` for Markdown, `Plán zahrady.txt`, `Plán zahrady.pdf`. Everything can be reached and changed by keyboard; Esc cancels and returns the focus to where it was. *(L5)*
- **AC-3** **The newest text (T2).** Text typed less than 100 ms before `Export…` is saved first and is in the export. If that save fails or meets an external change, nothing is exported and the note's own message shows. *(L5, L6)*
- **AC-4** **Saving.** The save dialog suggests the note's file name with `.md`, `.zip`, `.txt` or `.pdf`, diacritics kept. Cancelling it writes nothing and returns to the dialog with its choices. After a save, `Exported to {name}` shows with `Show in Finder`, which selects that file. *(L5, L6)*
- **AC-5** **The vault doesn't change (T1).** After exporting each fixture note in each format, every vault file has the same bytes and modification time, and no file was added, with success, cancel and failure alike. *(L4, L6)*
- **AC-6** ~~**Not on the phone.** The phone layout shows no `Export…`.~~ Replaced by part two (D-3602). The Mac's own export commands stay the Mac's. *(L4)*
- **AC-7** **Strings and themes.** Every text of EX2 comes from the catalog, and the dialog is legible in light and dark. *(L5)*

### FR-EXP-02 Formats: Markdown, plain text, PDF

**Markdown**

- **AC-1** **A note without files is one `.md`.** `Jen text` exports as `Jen text.md`: UTF-8, no BOM, the note's own line endings. *(L1, L4)*
- **AC-2** **Unchanged where nothing had to change (T2).** With properties included, a note without files, links to notes, comments, embeds and queries exports byte for byte as its file (a BOM aside, AC-1). In `Plán zahrady`, only the blocks EX1 changes differ. *(L1; property test)*
- **AC-3** **A note with files is a zip (T2).** `Plán zahrady.zip` holds `Plán zahrady.md` and `attachments/` with exactly the files the exported text shows, embedded notes' files included, each byte for byte the original. Unpacked, every `attachments/` link leads to a file. *(L1, L4)*
- **AC-4** **File names in the zip (T2).** Names are NFC and marked as UTF-8, and `Řeka č. 2 (1)#.png` unpacks and links correctly. Two files with one name from different folders become `a.png` and `a (2).png`, each linked from its own place; a file shown twice is stored once. *(L1, L4)*

**Plain text**

- **AC-5** **EX1 in plain text (D-3510; T2).** `Plán zahrady.txt` equals the expected file byte for byte: UTF-8, no BOM, LF, one line break at the end, the title as the first line. Characters that only look like Markdown (`5 * 3`, `snake_case`, `\#`) come out as the reader sees them. *(L1)*

**PDF**

- **AC-6** **A real document.** `Plán zahrady.pdf` opens, its title is the note's title, and its extracted text holds the title and every visible text of the note in order, Czech letters included. Its two images are in it. *(L6)*
- **AC-7** **Saved directly (AP-2762).** No print dialog and no extra window appear, and the main window accepts typing while a PDF is made. *(L6)*
- **AC-8** **Never incomplete (T2).** The PDF is made only after all images, embeds, queries and fonts are ready. If they aren't within 30 s, no file is written and `The note couldn't be exported.` shows. *(L5, L6)*

**All formats**

- **AC-9** **A failed export leaves no damage (T1).** With a full disk, a folder without write access or the app killed while writing, an existing file at the chosen place keeps its old bytes; no half-written file has the chosen name. The first two show `The note couldn't be exported.` *(L4)*
- **AC-10** **Not into the vault (AP-2759; T1).** Choosing a folder in the vault, also through a symlink or with different letter case, writes nothing and shows `Choose a folder outside the vault.` with `Choose again…`, which opens the save dialog again. *(L4, L5)*
- **AC-11** **Missing files.** `Chybí obrázek` exports in each format, with the image's name in its place, and the message adds `1 file wasn't found and is missing from the export.` *(L1, L5)*
- **AC-12** **No network (NFR-SEC-01).** Exporting a note with an image from the web in each format opens no connection. *(L6)*
- **AC-13** **An Image or PDF object (D-3522).** Exported itself, its file comes first, before the note's text: Markdown is a zip with it, plain text has `[Image: <file>]` or `[PDF: <file>]`, the PDF shows the picture or the PDF's file name. *(L1, L5)*

### FR-EXP-03 Embeds, mindmaps and queries

- **AC-1** **Embedded notes (AP-2760; T2).** In `Vložení`, a full embed gives its title in bold and its text under it; a section or block embed gives only that part; a card gives its title and card properties; a link gives its title. The same in all formats. *(L1, L5)*
- **AC-2** **Limits (T2).** A circular embed and one deeper than 3 give their title only; the export ends. A missing or trashed target gives the embed's written name. *(L1)*
- **AC-3** **Query blocks (AP-2758; T2).** Each block of `Dotazy` gives its title and the results at the time of the export, in the block's order. A Table gives a table with its columns, in Markdown a standard one; a List gives a list. Of 75 results with limit 50, 50 are there, then `25 more not shown`. *(L1, L5)*
- **AC-4** **Other displays (T2).** Grouped results have each group's name and its items, folded groups included. A Wall gives a list, grouped if the Wall is. A Graph gives a list. A broken or empty query gives its title and the message shown in the note. *(L1, L5)*
- **AC-5** **No rows lost to scrolling (T2).** With the limit set to 200, a Table of 75 results has all 75 rows in the PDF, although the screen draws at most 60. *(L5, L6)*
- **AC-6** **Mindmaps (AP-2755; T2).** In the PDF each map is Tegg's drawing with every node, folded ones included, scaled down to fit one page: `Široká mapa` isn't cut off. Markdown and plain text follow EX1. *(L1, L5, L6)*

### FR-EXP-04 Include properties

- **AC-1** **Markdown (AP-2757; T2).** `Include properties` is on at first. On, the note's header is exported byte for byte. Off, there is no header, and the text starts with `# <title>`, unless its first block already is that heading. *(L1, L5)*
- **AC-2** **Plain text and PDF (AP-2757; T2).** Off at first. On, the properties shown in the note follow the title, one per line as `Name: value`, with dates as in the note and links as text; `id` and other keys the note doesn't show are left out. `Tags: a, b` comes first (D-3524); `Other properties`, Created and Modified are left out (D-3523, D-3524). *(L1, L5)*
- **AC-3** **Changing the format** sets the box to that format's default, unless the user has changed it in this dialog. *(L5)*
- **AC-4** **A broken header (NFR-REL-03).** `Rozbitá hlavička` exports without a crash: Markdown with properties gives the file's text unchanged; plain text and PDF give the text the source view shows. *(L1, L5)*

### FR-EXP-05 PDF pages

- **AC-1** **Page size.** Every page is 210 × 297 mm with A4 and 8.5 × 11 in with Letter, within 1 pt, with 20 mm margins. *(L6)*
- **AC-2** **Always light.** With the dark theme on, the PDF is the same as with the light one: dark text on white. *(L5, L6)*
- **AC-3** **Page breaks.** In `Dlouhá`, no table row, image or line of text is cut by a page edge, a heading is never the last line on a page, and a table running over pages repeats its header row. *(L6)*
- **AC-4** **Wide content fits.** Images and tables are never wider than the text area, and long code lines wrap. *(L5, L6)*
- **AC-5** **No controls.** No button, menu, drag handle, `Show more` or cursor is in the PDF. *(L5)*
- **AC-6** [manual] **It looks right.** The owner reads the PDFs of `Plán zahrady` and `Dlouhá` in Preview and approves their look. *(Approved 2026-12-23: "Looks good".)*

---

# Part two: export on the phone (slice EX-P)

Board `MobileExport` (and `MobileExportDark`), X1–X4; decisions D-3521, D-3602, D-3603; contract `docs/contracts/android-export.md`. **Status:** from the owner's request of 2026-12-28 and the board approved with D-3521; the choices of D-3603 are for the owner's OK. What a file holds is part one's FR-EXP-02…FR-EXP-05, for both.

**Risk tiers.** T1: FR-EXP-01 AC-12, AC-13, FR-EXP-02 AC-15. T2: FR-EXP-01 AC-10, FR-EXP-02 AC-14, AC-16. The rest is T3.

**Strings.** Part one's EX2, and `Share…` · `Save…` · `Open` · `No app on this phone opens this file.` · `The file couldn't be opened.` · `The note couldn't be exported, and the file it was to replace couldn't be restored. Tegg kept a copy of that file.`

### FR-EXP-01 Export a single note, on the phone

- **AC-8** **Where it is.** On `note/Pages/Plán zahrady.md`, `More actions` has `Export…` directly before `Move to trash`. It is also there for an Image and a PDF object, for a day that has a file, and for a read-only note. On a draft and a day without a file it is disabled, with `Nothing to export yet.` *(L5p)*
- **AC-9** **The sheet.** `Export…` opens the sheet `Export note` with the formats `Markdown`, `Plain text`, `PDF` and their descriptions, Markdown chosen, `Include properties` on, and the buttons `Share…` and `Save…`. `Page size` (`A4` chosen, `Letter`) shows only for PDF. Choosing plain text or PDF turns `Include properties` off, unless the user has changed it in this sheet. `Close`, a tap outside and Back close it, export nothing and give the focus back to `More actions`. Every control is at least 48 px high, and the sheet fits 360 × 800 and 915 × 412. *(L5p)*
- **AC-10** **The newest text (T2).** Text typed less than 100 ms before is saved first and is in the export. If that save fails or meets an external change, nothing is exported, the sheet closes and the note's own message shows. *(L5p)*
- **AC-11** **Share.** `Share…` makes the file and opens Android's share sheet with it: its name (`Plán zahrady.zip`, `Plán zahrady.txt`, `Plán zahrady.pdf`, `Jen text.md`), its media type, and read access to that one file. Tegg isn't among the targets. The sheet closes; no `Exported to…` shows. *(L5p, LA)*
- **AC-12** **Save (T1).** `Save…` opens Android's file window with the same name filled in. After a save, `Exported to {name}` shows above the bottom bar, with the name the file got, and `Open`, which shows it in the phone's own viewer; without such an app, `No app on this phone opens this file.` Cancelling writes nothing and returns to the sheet with its choices. *(L5p, LA)*
- **AC-13** **The vault doesn't change (T1).** After exporting `Plán zahrady` in each format, by both buttons, with success, cancel and failure, every vault file has the same bytes and none was added. *(L5p, LA)*
- **AC-14** **Strings and themes.** Every text comes from the catalog, and the sheet and its messages are legible in light and dark. *(L5p)*

### FR-EXP-02 Formats, on the phone

- **AC-14** **The same content (T2).** For each fixture note, Markdown, plain text and the document given to the PDF are the same as the Mac's, with the same choices. *(L5p)*
- **AC-15** **Not into the vault (T1).** A place in the vault, also through another spelling of its path, is refused with `Choose a folder outside the vault.` and `Choose again…` in the sheet. The empty file Android made there is removed; a file that was there before keeps its bytes. *(L4 for the decision, L5p, LA)*
- **AC-16** **Files only on Google Drive (T2).** In a synced vault, an image that isn't downloaded is written by its name, as a missing file is (AC-11), and the message counts it, after `Share…` too. The export doesn't fail and downloads nothing. *(L1, L5p)*
- **AC-17** **A failed export (T1).** When the file can't be made or copied, `The note couldn't be exported.` shows, and stays until it is dismissed. A new file at the chosen place is removed, a replaced one has its old bytes. If they can't be put back, Tegg keeps them, says so and offers them with `Share…` (D-3603 f). It shows also when the sheet was closed while the file was being copied. *(L5p; the copy: LA)*
- **AC-18** **A PDF on the phone.** `Plán zahrady.pdf` opens, holds every visible text of the note in order, Czech letters included, and its two images; its pages are A4 or Letter within 1 pt with margins of 20 mm ± 0.5 mm, always light, and no page is empty. No print dialog appears, and the app can be used meanwhile. *(LA)*
- **AC-19** **Made files don't pile up.** The files made for sharing are in the app's private cache; those older than a day are removed at the next export. *(L4)*
