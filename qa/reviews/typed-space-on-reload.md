# The typed space kept on reload (PR 286; FR-EDT-01 AC-19, FR-VLT-05), 2026-12-31

**Build** (`qa-reviewer`, on the release set of 0.26.0). Red tests 4677767f, fixes a9d4bb18; a second review found the fixes sound.

1. A list indented or outdented elsewhere moved the kept space into another word or item, and leaving the note saved it: `bug_286qa_fr_edt_01_the_space_stays_after_its_word_1`, `_2`.
2. A block written in another style elsewhere was rewritten without an edit: `bug_286qa_fr_syn_06_a_kept_space_rewrites_nothing`.
3. Leaving a note that links to itself while a word was composed and a rename ended waited for the word, then lost the text: `bug_286qa_fr_edt_08_leaving_while_a_word_is_composed_saves_it` (Chromium only; the scripted composition of WebKit doesn't end on blur).
4. An older move could end after a newer one: fixed, no test.

**Second review:** `Save now` keeps the focus in the body; the list tests check the space itself.

**Open:** `docs/plans/open-items.md` 23 and 24. Not tried on a real phone; finding 3 not tried in the Mac app.
