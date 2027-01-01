# Review: editing tables in a note, on the Mac and the phone (D-3607; FR-EDT-02 AC-29…AC-40)

Branch: claude/project-thread-s39gkn. Date: 2026-12-31.

## Red tests (`test-reviewer`, before the red commit): fix first, all points fixed

The test author fixed every point before the red commit, and AC-29…AC-40 and `docs/contracts/tables.md` were clarified in the same commit. The reviewer's list of findings was not saved at the time, so it is not repeated here. The tests that guard what worked already (18) pass before the build, so they are not in the red commit: the build commit adds them.

One AC test changed during the build (`AC-Test-Change: …; behaviour-unchanged`): the phone's closing test tapped above the scrim, it taps the scrim now.

## Build (`qa-reviewer`, read only): not ready

Each fixed defect has a test named `bug_d3607qa_…`, seen to fail without its fix.

- **[blocker, fixed]** The phone's sheet kept its row and column after a reload from disk, so an action could hit another row or throw: the sheet closes.
- **[major, fixed]** A row or column menu on the Mac stayed open, or came back, when the note changed or its table went away: it closes.
- **[major, fixed]** A handle drag went on after a reload and moved another row: the drag ends without a move.
- **[major, fixed]** An action on a table rewrote NFD text in rows it didn't change (FR-SYN-06): only new text is put in NFC.
- **[major, fixed]** `Inline code` on selected cells with a link, a tag or a line break left the note unsaveable: it saves, and the text around the chip gets the mark.
- **[major, fixed]** The palette's table commands acted on the host note while the focus was in an embedded one: they are disabled there.
- **[major, fixed]** No record of the red-test review: this file.
- **[minor, fixed]** The block menu's `Delete row` and `Delete column` are disabled where they do nothing; a table in a quote, a list or a callout shows its alignment; AC-29 and D-3607 say that such a table is written with its block.

## Second pass (`qa-reviewer` for the shared merge gate, on 03b96158, read only)

- **[blocker, fixed]** The app's own save ended the Mac's menu and drag and closed the phone's sheet, which left the row or column selected, so that ⌫ emptied it. Only a change of the note's blocks ends them now, and no cell stays selected. Tests: `…_ac37_an_own_save_…`, `…_ac40_an_own_save_…`.
- **[major, not a defect]** `Inline code` on a cell with text before a tag was thought to be unsaveable. It saves: the editor turns such a tag into code text (`` `see #offsite x` ``). `bug_d3607qa_fr_edt_08_code_on_a_tag_after_text_saves` and `…_a_tag_in_brackets_saves` pin it.

## Still open

- **[blocker, open]** No push gate on this tree: the work was done in a Linux container, and the gate has to run on the owner's Mac.
- **[major, open]** The real-app test `app/e2e/tables.ac.test.ts` has never been run: it needs the Mac.

## Lists and headings in a cell (D-3608), 2026-12-31

Reviewed by the `qa-reviewer` agent on the code (commit "feat: lists and headings inside a table cell"), and with random edits in cells (4 × 600 sequences of keys, shortcuts, commands and pastes, each saved and read back).

| # | Severity | Finding | State |
| --- | --- | --- | --- |
| 1 | major | Tab and ⇧Tab in a cell's list nested or lifted the item: the app's own Tab handling ran before the editor's | fixed, `bug_d3608qa_fr_edt_02_ac44_tab_leaves_the_cell_and_not_the_list` |
| 2 | major | A no-break space at a cell's edge refused the save, or was lost when another cell was edited | fixed, `…_a_no_break_space_at_a_cells_edge_is_kept` |
| 3 | major | `<br>` at the end of an item or heading, or two next to one, made the table read-only | fixed, `…_a_break_at_the_edge_of_an_item_or_heading_keeps_the_table_editable` |
| 4 | major | Pasted text with a line break inside a paragraph refused the save | fixed, `…_a_pasted_soft_line_break_is_a_line_of_the_cell` |
| 5 | minor | Excerpts: the core put more than one space between words, or put it after an image | fixed, `…_ac41_one_space_between_words` (both engines) |
| 6 | minor | Two cells with the same list in different spelling: the first took the second's source | fixed, `…_each_unedited_cell_keeps_its_own_source` |
| 7 | minor, older | After `Clear row` the caret went to the next cell | fixed, `…_the_caret_stays_in_a_cleared_cell` |
| 8 | minor, older | A typed `\|` with a backslash before it refused the save | fixed, `…_a_backslash_before_a_pipe_saves` |

Found on the way, on `main` too and in any text, not fixed here: a note with a typed (not pasted) bare `https://` address, or a tag typed in bold, isn't saved.
Not run here: the push gate, `app/e2e/table_cells.ac.test.ts` (needs the Mac), a real phone.

### Second pass on the fixes (`qa-reviewer` for the shared merge gate, on 947bf386, read only), 2027-01-01

- **[major, fixed]** A space typed as inline code at a cell's end refused the save while the caret stood there, and code's own edge spaces were dropped from the file: code keeps its spaces (`…_a_space_typed_as_code_at_a_cells_end_saves`).
- **[minor, open]** A cell with inline code or a link that starts or ends with a space opens its table read-only. In a plain cell this is so on `main` too (the editor drops such spaces in any text); in a cell with a list or heading it is new, as such cells were shown as source before. Nothing is lost.
- **[minor, open, not tried]** Inline code with `\|` typed in a cell, and text with a soft line break dragged into a cell, may refuse the save.
