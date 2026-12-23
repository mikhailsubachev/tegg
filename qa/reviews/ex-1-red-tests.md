# Red-test review: slice EX-1, export one note on the Mac (D-3510…D-3524)
Tests: packages/doc/test/export*.ac.test.ts, app/test/export_model.ac.test.ts, crates/tegg-core/tests/ac_export.rs, app/src-tauri/tests/ac_export_acl.rs (part 1); app/webkit/export_*.ac.test.ts, phone_export.ac.test.ts, app/e2e/export.ac.test.ts with their helpers (part 2)
Verdict: fix first, both parts. All fixes were made before the red commit 2f12abcc.

Run on 2026-12-22 by two `test-reviewer` agents, by reading only. Filed on 2026-12-23 from the session's record, after the build review found it missing (TS-I8).

## Part 1 (L1, L2, L4)
- [question, settled] An ignored query filter: the test wanted no rows, the note shows them. The contract now keeps rows, `more` and the message; the test was rewritten.
- [fix] Comments were tested in one paragraph and one block only (T2). A table of places for both writers, the same inside an embed, files, embeds and queries in a comment, and random comments in the property test.
- [fix] No test with a symlink to a vault file at the chosen place (T1). `fr_exp_01_ac5_a_link_at_the_chosen_place_is_replaced_not_followed`; the contract says the link is replaced.
- [fix] Every title equalled its file name. `fr_exp_03_ac1_titles_are_the_notes_titles_not_their_file_names`.
- [fix] No model test for an embed inside text, a list, a quote or a cell (D-419). Added.
- [fix] Empty groups and a row in two groups. Added.
- [fix] Empty lines in quotes, callouts and lists: the test accepted two results. Exact now.
- [fix] Missing files: only one top-level image. Added: in an embedded note, a PDF, a linked file, an image with a text.
- [fix] A broken header with nothing to convert in it. Added a link, a file and a comment.
- [fix] Numbered names: any three distinct names passed. Exact now, in both orders.
- [question, settled] Query fences outside the top level, line endings of added parts, comments in a note with a broken header, the BOM in AC-2: in the contract (§2 rules 1, 7, 9, 13; §3) and tested.
- [question, accepted] `ac_export_acl.rs` ties the form of the window's source: a static rule in contract §5.

## Part 2 (L5, L5p, L6)
- [fix] A tag's page was tested through the palette only; now `Tag actions` too.
- [fix] The palette could hide the command while an export runs; it must be there and disabled.
- [fix] A PDF that drops or doubles a paragraph line passed; the 80 paragraphs are now compared in order.
- [fix] Comments on the print page in two places only; now in a list, callout, heading, table and embed.
- [fix] A query's message with rows, and an embed in a quote or list, had no test on the print page. Added.
- [question, settled] Typing during an export was tested before the PDF was made. The hold now comes after the page is ready; the print operation itself stays uncovered, and the test says so.
- [fix] Four tests that a correct app could fail: a paragraph split that depended on luck, a table count, a race after `Choose again…`, a table row read as one line. Made certain.
- [fix, question] The wrapped code line, the 12 s wait, the margins' tolerance, spaces in PDF text, the launch's region: loosened or fixed.
