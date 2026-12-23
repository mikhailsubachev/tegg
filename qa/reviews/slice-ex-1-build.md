# QA review: slice EX-1, export one note on the Mac
Head: fdd19a7d (now 5e9dc4d8)  Base: 38e6f394  Date: 2026-12-23
Verdict: not ready. The findings below were fixed afterwards; the owner approved the look of the two PDFs (FR-EXP-05 AC-6) on 2026-12-23. The gate (B1) is `./verify merge` on the merged tree. The real-app export tests passed again after the fixes (15 of 15).

By the `qa-reviewer` agent, by reading; the findings marked "run" were then tried out in the building session.

## Findings
- **B1 [blocker]** No `./verify push` pass on this tree. **Open:** `./verify merge` once `main` is merged in.
- **N1 [major, T2; found while checking M3 and m4, run]** A PDF could lose an image: the print didn't wait for WebKit to decode it. Under load 46 of 240 PDFs. Fixed with `decoding="sync"`: 0 of 804 in the same setup. `bug_ex1_fr_exp_02_images_are_decoded_when_they_are_drawn` checks the attribute only.
- **M1 [major, T2, run]** A comment in a table cell with `![[file|300]]` or `[[note|text]]` in it reached the Markdown export, and its file the zip. Fixed: tables are read as the note shows them, which also keeps a table whose header has such a link in plain text and PDF. `bug_ex1_fr_exp_02_a_comment_with_a_pipe_in_a_table_cell_never_gets_out`, `…_a_link_with_a_pipe_in_the_header_keeps_the_table`; two more hidden texts in the property test.
- **M2 [major, process]** The red-test review wasn't on file. Fixed: `ex-1-red-tests.md`.
- **M3 [major, T1, run]** On a full disk macOS reports a cut PDF as done, and it replaced the old file. Fixed: `place_pdf`. `bug_ex1_fr_exp_02_a_cut_pdf_never_replaces_the_old_file`; tried with a real cut PDF from a full disk image.
- **m1 [minor]** No limit on the wait for the print operation. Fixed: 60 s, and a late file is removed. `bug_ex1_fr_exp_02_a_print_that_never_ends_is_given_up`.
- **m2 [minor, T2]** A query with only some rows while the index is being built was exported as complete. Fixed: nothing is exported. `bug_ex1_fr_exp_02_no_export_from_a_half_built_index`.
- **m3 [minor]** Reference-style images and links weren't exported or named as missing. Fixed (contract §2 rule 14). `bug_ex1_fr_exp_02_reference_style_files_and_links_are_exported` and three more.
- **m4 [minor, run]** Tall images after a line of text or in a table cell: the printed pages were right, so nothing was changed.
- **m5 [minor]** The PDF's images came from the vault that was open, not the note's. Fixed. `bug_ex1_fr_exp_02_the_pages_images_come_from_the_notes_vault`.
- **m6 [minor]** `Nothing to export yet.`, `Dismiss` and the 20 s of the message weren't in the contract. Fixed (§6.1, §6.2).
- **G1 [major; found by the push gate]** AR-04 AC-1: `tegg-core` touched files itself. Fixed: the export's code is in `tegg-vault`.
