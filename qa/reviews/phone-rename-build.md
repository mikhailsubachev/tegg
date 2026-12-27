# QA review: renaming a note on the phone (D-3601)

`qa-reviewer`, 2026-12-27, on the build commit, by reading only. Verdict: **not ready**. All findings below are fixed; each has a regression test that was red first (`app/webkit/bug_d3601_…_phone.test.ts`, `crates/tegg-core/tests/bug_d3601_rename_interrupted.rs`, `phone.rs`), except where said. The fixes had no second review.

- **B1 (FR-EDT-08 AC-7; also on the Mac), fixed.** Text typed while a rename ran was lost when the note was left before the rename ended. `Saver.flush` now waits for the rename when edits other than the title are unsaved.
- **M1 (NFR-REL-02; also on the Mac), fixed.** An edit Drive brought just before the commit was overwritten by the renamed note's next save. The file is compared before the rename; a different one shows the merge banner. Saving first instead was tried and dropped: it wrote the new title before the job, so `Undo` could not restore the old bytes.
- **M2 (D-387; also on the Mac), fixed.** A vault closed during a rename left links unchanged and removed the journal. The journal now stays, and the next open offers `Finish` and `Undo`.
- **M3, fixed.** An interrupted `Undo` or `Redo` could not be resolved on the phone, and a refused choice removed the banner.
- **M4 (FR-EDT-08 AC-17), fixed.** A recovery copy kept during a rename stayed at the old path. It is found by the note's `id` and moves along.
- **M5, fixed.** An interrupted rename could be resolved before the first run had ended; removing a vault left its job journals. No test for the removal and for the command's refusal (shell code that needs a device).
- **Minor, fixed.** RA2's list still named the three commands; a resolved interrupted job didn't start an upload.
- **Minor, open.** No sync test for a rename that changes only the letter case.

Seen while testing: `ac_phone_rename.rs` failed in 15 of 320 runs on Linux with eight running at once. `DirRemote` (the test fake) takes a file's inode as its Drive id, and Linux reuses inodes after a replace; a file system that doesn't reuse them is not affected.
