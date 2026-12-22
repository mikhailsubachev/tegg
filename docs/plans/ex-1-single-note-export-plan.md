# Slice EX-1: export one note on the Mac

Status: **approved by the owner** (2026-12-22: "Accept all"): AP-2754…AP-2764 → D-3511…D-3521, in order; `.txt` is a format, D-3510 (BRD v1.511).
Requested by the owner 2026-12-22: "I want to be able to export notes to .md, .txt and pdf".
Requirements: FR-EXP-01 (single note), FR-EXP-02 (Markdown, TXT, PDF), FR-EXP-03, FR-EXP-04, FR-EXP-05. ACs: `docs/acceptance/export.md`.
Boards (2026-12-22, approved with the plan), page `Export`: `Export`, `ExportDark` (Mac), `MobileExport`, `MobileExportDark` (phone).

## What the slice builds

1. **`Export…`** in the note's `More` menu (`app/ui/src/types/ChangeTypeMenu.tsx`) and in the command palette (`note.export`, no shortcut).
2. **A dialog** `Export note`: Format (Markdown, Plain text, PDF), `Include properties`, and Page size (A4, Letter) for PDF.
   `Export…` in it opens the macOS save dialog. Afterwards a message names the file and offers `Show in Finder`.
3. **Markdown**: `<name>.md`, or `<name>.zip` with the note and an `attachments/` folder when the note shows images or PDFs.
4. **Plain text**: `<name>.txt`, UTF-8, readable without Markdown marks.
5. **PDF**: light theme, A4 or Letter, text that can be selected and searched, saved straight to the chosen file.

In all three, embedded notes are written out and query blocks become a snapshot of their results (FR-EXP-03).
Exporting never changes the vault.

**Not in this slice:** several notes, a query result, linked notes to depth N and the whole vault (EX-2: FR-EXP-01, FR-EXP-06);
HTML and DOCX; export on the phone, which is drawn but not built here (AP-2764).

## How it is built

| Part | Where | Notes |
| --- | --- | --- |
| Gathering the note, its embeds, query results and file list | UI, one export model used by all formats | Reuses the embed tree (`app/ui/src/embeds/tree.ts`, depth 3) and the query run |
| Markdown and plain-text writers | `packages/doc`, pure functions | Model in, text out. `standardize` already writes standard links; new: links to `attachments/`, snapshots, the TXT writer |
| Writing the file, zip | Rust core, no desktop API (AR-03) | Temp file and rename (FR-SYN-02). The `zip` crate is already used by `tegg-import` |
| Print page | UI, a page of its own built on `ReadView` | Print CSS and its own page breaks (see the prototype), every row of a query as a plain table, maps scaled to fit, no controls. Reports when images, embeds, queries and fonts are ready |
| PDF | Mac shell | A hidden window loads the print page; `WKWebView`'s print operation saves to a file |
| Save dialog, `Show in Finder` | Mac shell | `tauri-plugin-dialog` is already installed; a test variable replaces the dialog, as `TEGG_TEST_PICK_FILES` does |

No new network access. The content security policy already blocks images from the web; they are exported as their address.

## Steps

1. **PDF prototype first**, thrown away afterwards: **done**, see "What the prototype showed". Tauri's own `print()` always opens the print dialog, so saving directly needs our own
   call. The prototype must show, on synthetic notes:
   - (a) a file saved without a dialog, from a window that is never shown;
   - (b) A4 and Letter pages with the right margins, and text that can be selected;
   - (c) breaks that respect the print CSS: repeated table headers, no split rows or images;
   - (d) web links that can be clicked in the PDF;
   - (e) the main window stays usable meanwhile.

   If (a), (b) or (e) fails, AP-2762 (b) applies. If (c) or (d) fails, the owner is asked before the build.
2. Contract `docs/contracts/v1-export.md`: IPC commands, the export model, strings, test variables: **written**; its points CP-1 and CP-2 wait for the owner.
3. Fixture vault `tests/fixtures/vaults/export/` and red tests by `test-author`, checked by `test-reviewer`.
4. Build: Markdown, then plain text, then the dialog and saving, then PDF.
5. Real-app tests (with the owner's OK right before the run), QA review, release as a MINOR version.

## What the prototype showed (2026-12-22, macOS 27.2.1)

A standalone Swift program, outside the repo, with `WKWebView`'s print operation and a synthetic note: 40 headings with Czech text, a table of 120 rows,
three drawings, a 400-character code line.

| Point | Result |
| --- | --- |
| (a) Saved without a dialog, window never shown | **Yes.** 15 to 18 pages in 0.15 to 0.33 s |
| (b) A4 and Letter, margins, selectable text | **Yes.** Right sizes, 20 mm margins, no text missing, Czech letters intact, the title set |
| (c) Page breaks | **Not with print CSS alone:** WebKit didn't repeat the table header and left 3 headings (A4) and 4 (Letter) last on a page. **Yes when the page sets its own breaks:** no such heading, the header on every page of the table, no split rows |
| (d) Web links | **Yes**, they stay links |
| (e) The main window stays usable | **Likely.** The main thread was held at most 161 ms on the first run and 13 ms later; not yet tried in Tegg |

So D-3519 stands: Tegg saves the PDF directly. The print page must measure its content at the printed width and set the breaks itself, which adds work: the
prototype does it for headings, paragraphs of plain text, tables and drawings, and lists, callouts, code and formatted text are still to do.

**Not shown yet:** the same call from Rust inside Tegg, real image files, and a table row or code block taller than a page. The contract covers them, and the
build starts its PDF step with the first.

## Risks

- **Page breaks are the largest part of the PDF work.** Markdown and plain text don't depend on it, so they can ship first if it takes long.
- **Private text leaving the vault.** Hidden comments, ids and embedded notes could go out unnoticed: AP-2756, AP-2757, AP-2760.
- **Late content.** A PDF printed before an image or query has loaded would miss it silently. The print page must report ready, and the export
  fails with a message after 30 s instead of saving an incomplete file.

## Points for the owner (AP-2754…AP-2764)

The options marked "proposed 2026-12-22" are the defaults named when the plan was requested.

| ID | Question | Recommendation |
| --- | --- | --- |
| AP-2754 | **Links to other notes.** Those notes aren't in the export, so a relative link would lead nowhere. (a) Keep only the link's text. (b) Write the relative link anyway | (a) in every format. Web links stay links in Markdown and PDF. This narrows "clean Markdown with standard links" (proposed 2026-12-22) to links that work |
| AP-2755 | **Mindmaps in Markdown and plain text.** FR-EXP-03 and FR-MMP-05 say exports draw them as images. (a) An image in PDF only; Markdown keeps the mindmap's list, plain text an indented list. (b) An image in Markdown too, so every note with a map becomes a zip | (a): the list stays editable, and opens as a map again in Tegg. Amends FR-EXP-03 and FR-MMP-05 |
| AP-2756 | **Hidden comments** (`%%…%%`), which the editor doesn't show. (a) Leave them out of every format. (b) Keep them in Markdown | (a): you'd be sharing text you can't see on screen |
| AP-2757 | **Properties.** Default of `Include properties`: (a) on for Markdown, off for plain text and PDF. (b) On for all. When on, Markdown keeps the note's header exactly, `id` included; when off, the title becomes a `#` heading | (a) (on for Markdown was proposed 2026-12-22) |
| AP-2758 | **How many query rows.** (a) As many as the query's own limit (50 unless changed), then `N more not shown`. (b) All results | (a): the export matches the note as it opens |
| AP-2759 | **Saving inside the vault.** The exported `.md` would appear as a new note, with the same `id` as the original. (a) Refuse, with a message to choose another folder. (b) Allow | (a) |
| AP-2760 | **Embedded notes.** (a) Follow each embed's display mode: full writes the title and the whole text, card the title and its card properties, link the title only. (b) Write every embed in full | (a), to depth 3 as on screen; a circular embed gives its title only. Embedded notes' own headers are never exported |
| AP-2761 | **The dialog**, as board `Export` B draws it: opens on Markdown each time, and its last line names the file it will save. (a) As drawn. (b) It remembers the last format on this Mac | (a) |
| AP-2762 | **If saving a PDF directly turns out not to work.** (a) Stop and ask again. (b) Use the macOS print dialog, where you choose `Save as PDF` | (b) (proposed 2026-12-22) |
| AP-2763 | **Page break before each H1** (FR-EXP-05, optional). (a) Later, with EX-2. (b) A checkbox now | (a) |
| AP-2764 | **The phone** (board `MobileExport`): the same choices in a bottom sheet, with `Share…` and `Save…`. (a) A slice of its own after EX-1: it reuses the Markdown and plain-text writers and the print page, but needs Android code for sharing, saving and PDF, and its own criteria. (b) In EX-1, which then waits for the phone | (a) |
