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
