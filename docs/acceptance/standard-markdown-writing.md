# Acceptance Criteria: Standard Markdown, part two: writing and conversion (slices SM-2, SM-3)

See [README](README.md) for conventions. **FR-FMT-14**, continued from [part one](standard-markdown.md) (AC-1…AC-16). Plan: `docs/archive/plans/sm-standard-markdown-plan.md`; contract: `docs/contracts/standard-markdown-writing.md`; decisions D-3101…D-3119, D-3160, D-3193…D-3203.

SM-2 makes Tegg **write** the standard forms, on the Mac and the phone. SM-3 offers to convert a whole vault, on the Mac. They ship in one release (D-3160), after SM-1 has reached both devices.

**Status: approved** (owner, 2026-12-13: "Accept all"). AP-2560…AP-2570 accepted as recommended: D-3193…D-3203, in order. Simplified the same day ("Accept all four"): D-3205…D-3208. Old text changes only through the vault conversion.

**Sources.** Captured Google Docs output in `tests/fixtures/format/google-docs/`, with `multi-line` added on 2026-12-13; ms4-jobs (backup, progress, skipped notes, interrupted jobs); AP-288 (link text on a rename); D-55 (`modified`), D-57 (backup zips).

**Out of scope.** Repairing notes whose header Docs joined (slice GD, cancelled, D-3208); changing the form of old text while it is edited (D-3205); converting back; links inside query blocks and properties, which keep `[[A]]` (D-3108).

**Risk tiers.** T1 (data loss): AC-18, AC-21, AC-22, AC-26, AC-28, AC-32, AC-33, AC-34. T2 (silently wrong data): AC-19, AC-20, AC-23, AC-24, AC-25, AC-27. The rest is T3.

**Layers.** As in part one; L4 is the Rust core with real files.

---

## Reference tables

### SM3. Written forms

| | Old form | Written |
| --- | --- | --- |
| Note | `[[my task]]`, `[[my task\|text]]` | `[my task](../Tasks/my%20task.md)`, `[text](../Tasks/my%20task.md)`. Without an alias the text is what the old link showed |
| Heading, block | `[[A#Plan]]`, `[[A#^id]]` | `[A](./A.md#Plan)`, `[A](./A.md#^id)` (D-3105) |
| Day | `[[2026-10-16]]` | `[2026-10-16](../Daily/2026-10-16.md)`, also when the day has no note yet |
| Image | `![[a.png]]`, `![[a.png\|400]]` | `![Title](../_attachments/a.png)`, `![Title\|400](…)` (D-3106, D-3112) |
| PDF | `![[f.pdf#page=3]]` | `[f.pdf](../_attachments/f.pdf#page=3)` |
| Callout | `> [!note] Title` | `> **Note: Title**` with two spaces at the end; `> **Note**` without a title |
| Mindmap | `> [!mindmap\|spider]` and a list | `**Mindmap: spider**`, an empty line, the list without `>` |
| **Kept** | `![[A]]`, `==x==`, `[[A]]` in a property or query block, foldable callouts | Unchanged (D-3104, D-3107, D-3108, D-3114) |

In a path, spaces, brackets, `%`, `#`, `?`, `<`, `>` and `\` are written as `%XX`; letters, also Czech ones, stay readable (AP-2563). In a link's text, characters that would mean something in Markdown are escaped.

### SM4. Written header

Each `key: value` line ends with two spaces. List items are `- a`, without them. An empty line follows each list and precedes the closing `---`. Lists in brackets stay in brackets. Values are written so that Docs can't change them (AP-2562):

| Value | Written |
| --- | --- |
| Several lines | `"First line\nSecond line"` |
| A quote or a backslash, one line | Unquoted or in single quotes: `'Book "Dune": part 1'` |
| Both a line break and a quote or backslash | Double quotes, with `\x22` and `\x5C` for those characters |

### SM5. The read-back rule

The conversion writes a block in a new form only if Tegg reads it back with the same meaning: the same link targets, text, callout type and title, map, tags, and the same blocks around it. Otherwise the block keeps its old form. Nothing is ever lost to make a form fit.

---

## SM-2: writing

### Every place that writes

- **AC-17** **New text uses SM3.** A link from `[[`, `@` or `Link to…`, a new object's link from `/` and `+`, a pasted or dropped image and PDF, `/callout`, `/mindmap`, wrap in mindmap, and a day link write SM3's forms, in the editor on the Mac and the phone and in Quick Capture. `[[A]]` typed or pasted as text becomes a link and is saved as one. *(L1, L5, L5p)* Test: `fr_fmt_14_ac17_new_text_uses_standard_forms`
- **AC-18** **Editing keeps the form of old text (D-3205; FR-FMT-07, FR-SYN-06; T1).** In a note of every old form, changing one word of any block changes only that text: no link, image, callout, mindmap or header line takes the new form. A link added inside an old block is written in the new form, the old ones beside it stay. *(L1, L5, L5p)* Test: `fr_fmt_14_ac18_editing_keeps_the_old_form`
- **AC-19** **Links without a clear target (AP-2560; T2).** `[[Not written yet]]`, a link to a trashed note, and a link typed while the index is still being built are written as `[[…]]` and stay so when the note appears. The conversion leaves links without a target as they are, and converts them once the note exists. *(L1, L5)* Test: `fr_fmt_14_ac19_unresolved_links_keep_their_form`
- **AC-20** **The same target (T2).** With two notes named `Plán` in different folders, names with `#`, `%`, `(2)`, `[x]`, `?`, NFD letters and an emoji, each converted link leads to the note the old link led to. A link in a table cell keeps the table whole. *(L1; property test)* Test: `fr_fmt_14_ac20_converted_links_keep_their_target`
- **AC-21** **The read-back rule (SM5; T1).** These keep their old form: a callout title with bold text, a callout of an unknown type, a mindmap with a title or directly followed by another list, a callout inside a list item. For random notes, converting every block changes no link target, text, tag, task or callout type. *(L1; property test)* Test: `fr_fmt_14_ac21_forms_that_do_not_read_back_are_kept`

### Header

- **AC-22** **Headers (SM4; D-3206; T1).** Every file Tegg creates has SM4's header: objects of each type, Daily Notes, tags, captures, Image and PDF objects. Changing a property in such a header changes only that property's lines and keeps the layout. In a header with the old layout, values are written as today and nothing else changes. An invalid header is never rewritten (NFR-REL-03). *(L1, L4)* Test: `fr_fmt_14_ac22_headers_use_the_standard_layout`
- **AC-23** **Header values survive Docs (SM4; AP-2562; T2).** Values with several lines, quotes, backslashes, `#`, `: `, `[[A]]`, a web address, and text that looks like a date or number read back the same, both directly and after Docs' changes as captured in `header-values` and `multi-line`. *(L1; property test)* Test: `fr_fmt_14_ac23_values_survive_google_docs`

### Text that moves between notes

- **AC-24** **Paths follow the text (T2).** Links and images keep their target when text goes to a note in another folder: cut or copied and pasted, turned into an object, created from a template (also the daily template), captured, appended from the Inbox, or merged from another note. *(L1, L5)* Test: `fr_fmt_14_ac24_moved_text_keeps_its_targets`
- **AC-25** **Renames and moves (T2).** Renaming a note updates the path in every link to it, and the link's text where it was the old title (AP-288). Moving a note updates its own paths and those that lead to it. An old-form link that a job must change keeps its old form, and a job never changes a header's layout. The undo restores the exact bytes. *(L1, L4)* Test: `fr_fmt_14_ac25_renames_update_standard_links`

### Elsewhere

- **AC-26** **A Docs round trip (T1).** A note written by Tegg with every form of SM3 and SM4 was edited once in Google Docs; the result, captured as a fixture, reads the same as before plus the typed word. *(L1; the capture is made by hand once)* Test: `fr_fmt_14_ac26_written_notes_survive_google_docs`
- **AC-27** **The Capacities importer writes SM3 and SM4 (D-3113; T2).** The import fixtures give the same objects, links, media and report counts as before, in the new forms. *(L4)* Test: `fr_fmt_14_ac27_importer_writes_standard_forms`

---

## SM-3: converting a vault

### Asking

- **AC-28** **Asked once, nothing written before `Convert` (D-3160; T1).** The first time a vault with old forms is opened in this version on a Mac, a dialog `Convert notes to standard Markdown?` appears once the count is known; the app can be used until then. It says how many notes would change, that a backup is made first, that the phone must have this version and have finished syncing, and that in Obsidian callouts and mindmaps become plain quotes and lists. Buttons: `Convert` and `Not now`. Until `Convert`, no vault file changes. *(L4, L5)* Test: `fr_fmt_14_ac28_conversion_is_offered_once`
- **AC-29** **When it doesn't ask.** A new vault, a vault without old forms, after `Not now`, and on the phone. A second Mac that opens the converted vault isn't asked. The answer is kept on this Mac, not in the vault (FR-STO-07). *(L4, L5, L5p)* Test: `fr_fmt_14_ac29_no_question_when_not_needed`
- **AC-30** **Later (AP-2565; FR-UX-03).** `Convert notes to standard Markdown…` in the command palette and in Settings › Vault opens the same dialog with a new count. With nothing to convert it says `All notes already use standard Markdown.` *(L5)* Test: `fr_fmt_14_ac30_conversion_from_palette_and_settings`

### Converting

- **AC-31** **What changes.** Every note and template with an old form or an old header layout is written in SM3 and SM4, including several old forms in one note. Kept forms (SM3), links without a clear target and blocks that don't read back stay. Trashed notes, query files, type files, notes with an invalid header and notes whose header Docs joined aren't touched. The last two are listed afterwards under `Not converted`, with the reason and `Open` (D-3208). *(L4)* Test: `fr_fmt_14_ac31_conversion_scope`
- **AC-32** **Nothing is lost (T1).** On the fixtures and on random vaults: before and after, both readers give the same properties, links, tags, tasks, callouts, maps, search results and graph. `modified` is unchanged (AP-2564). A second run finds nothing to convert. *(L1, L4; property test)* Test: `fr_fmt_14_ac32_conversion_keeps_every_meaning`
- **AC-33** **Backup first (FR-HIS-04; T1).** The backup zip is complete before the first note is written, and is listed in Settings › Backups, where restoring it gives the exact old bytes. If it can't be made, nothing is converted. *(L4)* Test: `fr_fmt_14_ac33_backup_before_conversion`
- **AC-34** **Edits while it runs (NFR-REL-02; T1).** A note changed by another program is skipped and listed with `Retry`. An open note with unsaved text is converted through its editor and keeps that text. *(L4, L5)* Test: `fr_fmt_14_ac34_conversion_never_overwrites_edits`
- **AC-35** **Progress, cancel, crash.** The status shows `Converting <done> of <n> notes`, then `Converted <n> notes`. `Cancel` and a crash leave each note whole, in its old or new form; the vault works with both. After a crash the next start asks again, with the number of notes that are left; `Convert` makes a new backup first (D-3207). After `Cancel` it doesn't ask again (AC-30). *(L4; crash cycles nightly)* Test: `fr_fmt_14_ac35_stopped_conversion_leaves_whole_notes`
- **AC-36** **Speed (AP-2570).** 5,000 notes are converted within 2 minutes on the reference Mac, and the app stays usable. *(nightly)* Test: `fr_fmt_14_ac36_conversion_speed`
- **AC-37** **[manual]** One converted note edited in Google Docs, opened in Obsidian and on the phone. Recorded in `qa/manual/sm-2.md`.

---

## Decided points (D-3193…D-3203 in order)

| # | Issue | Recommendation | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2560 | **Links to notes that don't exist.** `[[Not written yet]]` has no file, so there is no path to write. | **Keep `[[…]]` until the note exists.** Docs shows such a link as plain text, and Tegg still reads it afterwards. | Write a path where the note would be created; wrong if you later create it as another type | AC-19 |
| AP-2561 | **When an old note's header changes.** | ~~Rewrite the whole header at the note's first edit.~~ **Replaced by D-3206:** only the vault conversion changes an old header. | | SM4, AC-22 |
| AP-2562 | **Properties with several lines.** Tested on 2026-12-13: Docs joins the lines of today's form and puts the **next property into the value**. | **Write them on one line, `"First\nSecond"`,** which survives. `\n` in double quotes is then always a line break, which changes D-3165. Accepted cost: a value like `"C:\new"` that Tegg wrote earlier in double quotes is misread if Docs edits that note before its header is rewritten. | Keep today's form, readable in other editors but lost after a Docs edit | SM4, AC-23 |
| AP-2563 | **Czech letters in paths.** Docs keeps both `Plán.md` and `Pl%C3%A1n.md`. | **Keep letters readable,** encode only spaces and special characters. | Encode everything; safest for old programs, hard to read | SM3 |
| AP-2564 | **`modified` during the conversion.** | **Leave it unchanged;** otherwise every note looks edited today and lists sorted by it lose their order. | Update it | AC-32 |
| AP-2565 | **After `Not now`.** | **Tegg doesn't ask again.** You start it from the command palette or Settings › Vault. | Ask again with each new version | AC-29, AC-30 |
| AP-2566 | **Undoing the conversion.** | **Through the backup in Settings › Backups,** as for tag renames. Keep that zip until you delete it: Tegg normally keeps only the newest 10. | An `Undo` button until the app closes; needs the old bytes of every note in memory | AC-33 |
| AP-2567 | **Templates.** | **Convert them too,** so new notes start in the new form. | Leave them | AC-31 |
| AP-2568 | **Links to a heading in the same note,** `[[#Plan]]`. | **Write `[Plan](./This%20note.md#Plan)`,** which Docs keeps. A rename updates it like any other link. | Keep `[[#Plan]]` | SM3, AC-25 |
| AP-2569 | **Obsidian's other callout names,** such as `[!important]`, which Tegg shows as Tip. | **Write the type Tegg shows,** `**Tip: …**`. The original word is lost; names Tegg doesn't know keep their old form. | Keep the old form for these too; Docs then breaks them | SM3, AC-21 |
| AP-2570 | **Speed of the conversion.** No target exists. | **5,000 notes within 2 minutes.** | No target | AC-36 |
