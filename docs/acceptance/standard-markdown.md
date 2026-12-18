# Acceptance Criteria: Standard Markdown, part one: reading (slice SM-1)

See [README](README.md) for conventions. New requirement **FR-FMT-14**. Plan: `docs/archive/plans/sm-standard-markdown-plan.md`; decisions D-3101…D-3119, D-3160…D-3192.

SM-1 makes Tegg **read** the standard forms like its old ones. It writes none of them, with two exceptions: the `./` fix (AC-12) and the first edit of a note Google Docs saved (AC-10). Part two (SM-2, writing) is written after this part is approved. SM-1 ships on the Mac **and** the phone before SM-2 reaches either.

**Status: approved** (owner, 2026-12-12: "accept all"). AP-2540…AP-2545 accepted as recommended: D-3114…D-3119, in order.

**Sources.** Captured Google Docs output in `tests/fixtures/format/google-docs/` (`standard-forms`, `standard-forms-2`, `link-forms`); `docs/markdown-dialect.md`; D-159 (folding callouts), D-294, D-298 (Markdown links are links), D-679, D-791 (mindmaps), D-3100.

**Out of scope.** Writing new forms (SM-2), converting a vault (SM-3), repairing old-form notes whose header Docs joined (slice GD, on hold, D-3111).

**Risk tiers.** T1 (data loss): AC-9, AC-10, AC-11. T2 (silently wrong data): AC-2, AC-4, AC-5, AC-7, AC-8. The rest is T3.

**Layers.** L1: Vitest in `packages/doc` and `packages/editor`, Rust tests in `crates/`. L5: Playwright with the fake core; L5p the same at 412 × 915 with `__TEGG_PLATFORM__ = 'android'`. "Both readers" means `@tegg/doc` and the Rust extractor give the same result.

---

## Reference tables

### SM1. Labels

| Written | Read as |
| --- | --- |
| A quote whose first line is exactly `**<Word>: <title>**` | A callout of that type with that title |
| A quote whose first line is exactly `**<Word>**` | A callout of that type without a title |
| A paragraph that is exactly `**Mindmap**` or `**Mindmap: spider**` (or another layout name of D-791), followed by one list with only empty lines between | A mindmap with that layout; label and list are one block |

`<Word>` is one of Tegg's 13 callout types in English with a capital first letter: Note, Abstract, Info, Todo, Tip, Success, Question, Warning, Failure, Danger, Bug, Example, Quote. Aliases (`Important`, `Hint`, …) and other words are not labels. "First line" ends at a line break; a line that goes on after the closing `**` is not a label.

### SM2. The Docs mark

A file carries the **Docs mark** when its first line is `---` and its second line is empty. Tegg and Obsidian don't write that; Google Docs always did in our tests. Only in such a file Tegg undoes what Docs adds:

| Docs wrote | Read as |
| --- | --- |
| Header: a backslash before punctuation, in keys and values | Without the backslash |
| Header: `[https\://a.cz/x\_y](https://a.cz/x_y)` where text and address are the same | The address |
| Body: `\#tag`, `\==text\==`, `\[\[A\]\]`, `\!\[\[A\]\]` | Tag, highlight, link, embed |
| Body: a callout's parts as separate quotes | One callout, up to the next label or other block (AP-2541) |
| `[https\://a.cz](https://a.cz)`, `[a@b.cz](mailto:a@b.cz)` | A bare address |

In a file **without** the mark a backslash keeps its meaning: `\#tag` is text.

---

## FR-FMT-14 Standard Markdown forms

### Links and images

- **AC-1** **The fixtures' links (D-298).** In `link-forms.before.md` and `link-forms.docs.md`, the forms with `./` or `../` (B, C, D, G, I, J) give the same note links, with the same target, heading and text, in both readers. *(L1)* Test: `fr_fmt_14_ac1_relative_links_are_note_links`
- **AC-2** **Paths are decoded (FR-FMT-12; T2).** `%20`, `%C3%AD`, `%282%29`, `\(2\)`, raw diacritics, and an NFD path all lead to the same file, with the heading and `#^id` decoded too. A name that holds a real `%` works when written `%25`. *(L1)* Test: `fr_fmt_14_ac2_encoded_paths_resolve`
- **AC-3** **Links to days.** `[2026-10-16](../Daily/2026-10-16.md)` behaves as `[[2026-10-16]]`: it opens that day, and works when the day has no file yet. *(L1, L5)* Test: `fr_fmt_14_ac3_relative_day_links`
- **AC-4** **A path that no longer exists (D-3109; T2).** When no file is at a path that starts with `./` or `../`, the link leads to the note with that file name, chosen as for `[[A]]`. If there is none, the link is broken. If a file **is** at the path, it always wins over a same-named note elsewhere. Nothing is written. *(L1)* Test: `fr_fmt_14_ac4_moved_note_is_found_by_name`
- **AC-5** **Images (T2).** `![shot](../_attachments/a.png)` alone in its paragraph shows the picture with everything `![[a.png]]` has: width from `shot|400` or `shot\|400`, its image object, backlinks, and "used in" counts. Inside a line it shows inline. Its description is the text without the width. A web address shows no picture and makes no request (NFR-SEC-01). *(L1, L5, L5p)* Test: `fr_fmt_14_ac5_standard_images_are_shown`
- **AC-6** **PDFs.** `[file.pdf](../_attachments/file.pdf)` alone in its paragraph shows as `![[file.pdf]]` does; inside a sentence it is a link that opens the PDF. *(L1, L5)* Test: `fr_fmt_14_ac6_standard_pdf_links`

### Callouts and mindmaps

- **AC-7** **Callout labels (SM1; D-3102; T2).** Each of the 13 words is read as a callout of its type, with and without a title, and looks like its `[!type]` form. Not callouts: `> **Important** this is…`, `> **Note: a** and more`, `> **note: x**`, `> **Poznámka: x**`, `**Note: x**` outside a quote. *(L1, L5)* Test: `fr_fmt_14_ac7_callout_labels`
- **AC-8** **Mindmap labels (SM1; D-3103; T2).** `**Mindmap: spider**` and its list draw the same map as `> [!mindmap|spider]` with that list, numbered lists included. Links and tags in its nodes count as in the old form. `**Mindmap**` followed by a paragraph, or with other text in its line, is a paragraph. *(L1, L5)* Test: `fr_fmt_14_ac8_mindmap_labels`
- **AC-9** **Editing one before SM-2 (T1).** Changing a word in the title or body of a new-form callout, or a node of a new-form mindmap, writes back the same form; the other lines of the block keep their bytes. Map actions (add, move, fold, change layout) keep the label form and change only the list or the layout name. *(L1, L5)* Test: `fr_fmt_14_ac9_edited_labels_keep_their_form`

### Notes saved by Google Docs

- **AC-10** **Read whole, repaired by the first edit (SM2; D-3100; T1).** `standard-forms.docs.md` and `standard-forms-2.docs.md` give the same properties, links, embeds, tags, callouts and mindmaps as their `before` files, in both readers. Opening them writes nothing. The first edit writes the note without Docs' additions, the edit included, in one write; afterwards the file has no Docs mark and reads the same. No text typed in Docs is lost. `header-values` too. Exceptions: a plain quote right after a callout joins it (D-3115); text escaped by hand, such as `\#x`, becomes a tag (D-3161); a table inside a callout stays below it (D-3164); `\n` in a quoted property is read as a backslash (D-3165). *(L1, L5, L5p)* Test: `fr_fmt_14_ac10_docs_saved_note_reads_whole`
- **AC-11** **Without the mark nothing is undone (FR-FMT-07; T1).** In any file without the Docs mark, `\#x`, `\==x\==` and `\[\[x\]\]` stay text. Opening and saving every file of `tests/fixtures/format/roundtrip/` and every `before` and `docs` fixture without an edit changes no byte. *(L1)* Test: `fr_fmt_14_ac11_escapes_mean_text_without_the_mark`

### Renames and moves

- **AC-12** **Paths start with `./` or `../` (D-3101).** After renaming or moving a note, every Markdown link and image path Tegg rewrites starts with `./` or `../`. Links it has no reason to rewrite keep their bytes. *(L1)* Test: `fr_fmt_14_ac12_rewritten_paths_start_with_a_dot`
- **AC-13** **A move keeps all its links (FR-LNK-03).** On a fixture with every form of AC-1, AC-5 and AC-6 in three folders: after moving a linked note, and after moving the linking note, each link and image leads to the same file as before. *(L1)* Test: `fr_fmt_14_ac13_moves_keep_relative_links`

### Elsewhere

- **AC-14** **Both forms count alike.** Two vaults, the same notes once in the old and once in the new forms, give the same backlinks, graph edges, search results, task lists, tag counts, query results and card previews. *(L1)* Test: `fr_fmt_14_ac14_old_and_new_forms_index_alike`
- **AC-15** **Speed (NFR-PERF).** Indexing and opening the 5,000-note vault written in the new forms meets the same targets as today. *(nightly)* Test: `fr_fmt_14_ac15_new_forms_meet_speed_targets`
- **AC-16** **[manual]** The sample `standard-forms.before.md` in Obsidian and VS Code's preview: links open, the image shows, the header is understood. Recorded in `qa/manual/sm-1.md`.

---

## Decided points (D-3114…D-3119 in order)

| # | Issue | Recommendation | Alternative | Affects |
| --- | --- | --- | --- | --- |
| AP-2540 | **Folded callouts.** `> [!note]-` starts folded and `+` unfolded; the label has no place for it. | **A foldable callout keeps its old form,** also in SM-2. | Drop folding for new callouts | SM1, SM-2 |
| AP-2541 | **Callout parts in a Docs-saved note.** Docs splits a callout with several parts into separate quotes, so a real quote right after a callout looks the same. | **Join them in files with the Docs mark.** Wrong only for a plain quote directly after a callout, after a Docs edit. | Never join; every callout with a list or second paragraph loses it after a Docs edit | SM2, AC-10 |
| AP-2542 | **The first edit of a Docs-saved note changes the whole file once.** Undoing only the edited block would leave the mark, and text you type later, such as `\#x`, would be misread. | **Yes, whole file, once.** Every Docs edit rewrites the file anyway. | Only the edited block | AC-10 |
| AP-2543 | **A banner for such notes?** D-3100's `Repair` was meant for broken notes; these read correctly. | **No banner.** | Show `Repair` here too | AC-10 |
| AP-2544 | **The callout words** are English also in Czech notes, as they are part of the format. | **English only.** The title after the colon is yours. | Also accept Czech words when reading | SM1, AC-7 |
| AP-2545 | **Ordinary quotes that already start with a label,** such as `> **Example: x**`, become callouts. | **Accept.** The text doesn't change, only its look. | Fewer words: Note, Tip, Warning, Danger, Info | AC-7 |
