# QA review: review state in imports, gaps of the review switch (D-3450…D-3452)

Branch `claude/review-gaps`, 2026-12-19, two rounds by the `qa-reviewer` agent.

**Round 1 (5f487d33): not ready.** M1 a switch with only unreadable notes never ran its job, so the app showed nothing; M2 notes online-only since before the vault opened were left out; M3 Retry gave no undo row. Minor: m1 an `io` error fails the backup; m2 status text; m3 progress above its total; m4 no report row for a Daily Note written as a Page; m5 `reviewed` counted as a technical attribute; m6 retargeting a type in the import window can drop the choice for `reviewed`; m7 a note renamed while the dialog is open is listed twice over; m8 notes that arrive during the backup are missed.

**Round 2 (a2cf1ca3): ready with notes.** M1…M3 and m2…m5 fixed, m1 documented (ms4-jobs §15.3). New: N1 the confirm without a dialog could come too early and hold the job queue; N2 Retry overlapping Undo can leave one note's state; N3 Retry behind an old-style `.icloud` stub; N4 limits of deciding by folder.

**After round 2 (82a03b02, not reviewed again):** N1, N3 and the letter case of N4 fixed. N1 has no test of its own.

**Open, accepted as limits:** m6, m7, m8, N2, and from N4: a note outside its type's folder that was online-only before the vault opened isn't listed.

**Also on this branch:** ⌘↓ right after a focus (issue #107), found as the cause of the flake of `fr_lnk_01_ac10`; that test then passed 100 of 100 runs (4 of 150 failed before), so its flaky records were cleared with `./verify flaky --clear`. QA read it and 82a03b02 ("ready with notes"): P1 (a note ending in blocks without text didn't scroll to its end) is fixed with a test; P2 (a lone mindmap in Map view) couldn't be reproduced, the code now leaves the caret there and a test guards it. N2 (a Retry that overlaps an Undo) is left on purpose: narrow timing, and the note can be set back by hand.

The push gate then found that ⌘↓ stayed inside an embedded note (`fr_lnk_03_ac18_open_linking_note_rewritten_through_its_editor_on_undo`; the review had read that as correct). In an embed the key is left to WebKit again, which goes to the end of the outer note; there the race of #107 is still possible.

**Link preview, FR-LNK-11 AC-11:** an open preview missed a change that came before its own `vault:changed` listener was registered, and stayed stale (`bug_flake_fr_lnk_11_ac11_…`, red before). The provider's always-on listener now hands changes on, and a live update takes one `embed_load` instead of two in a row. `previews_live.ac.test.ts` then passed 90 of 90 runs with the gates' 6 workers; with 10 workers 11 of 90 were still later than the 2 s limit (28 before the second change): late answers of the fake core, none lost. Its flaky records were cleared with `./verify flaky --clear`; which of the two causes was behind each record isn't known.

QA read this change ("ready with notes"). R1 (a type file's change right after a rename showed "moved or deleted") and R2 (a late first read put old content back) are fixed with tests; that fix was not read again. Left, all older than this branch: R3 (a preview gone back to, or selected again in the graph column, can show the content read before a change), R4 (a new file at the old path hides a rename), R5 (a rename before the first content is shown).
