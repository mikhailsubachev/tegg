# QA review: the 0.25.0 release set (mikhailsubachev/tegg#282, #283, #284 combined)

Branch `claude/project-thread-nowlql`, 2026-12-31. First look at the three together, and the second review of the fixes made after `phone-rename-build.md`. Verdict at dc0e9846: not ready, two blockers.

- **B1, fixed.** The regression test of text typed after `Next` still expected `New` to open the type sheet (D-3605 changed that).
- **B2 (T1; NFR-REL-02, FR-FMT-08 AC-12), fixed.** With the new title autosaved, an edit from Drive that the page hadn't shown yet didn't stop the rename, and the next save could overwrite it; on the Mac too. The file is now checked again after the save, and the merge banner shows. Test `bug_d3601_nfr_rel_02_an_edit_from_drive_after_the_title_was_saved_is_not_overwritten`.
- **M2 (FR-VLT-05 AC-17), fixed.** Back in `Title` while the note was being created, the caret was nowhere once the field went away. Test `bug_nexttitle_fr_vlt_05_caret_back_in_the_title_goes_to_the_body_once_the_note_exists`.
- **M1 (FR-EDT-08 AC-7), open.** Text typed during a rename that takes longer than 60 s is lost when the note is left; before D-3601 it was lost at once.
- **Minor, fixed.** `android-edit.md` §7.2 still said that no phone surface renames a note.
- **Minor, open.** A title is lost when its rename is refused after the note was left at once (as on the Mac before). A draft's type change while the app goes to the background could make a second note. `Next` on an empty title moves the caret to the start of the body at the first write (as before). No sync test for a rename that changes only the letter case.

The merge's hand-resolved places drop nothing from either side. The fixes made after this review had no second review.
