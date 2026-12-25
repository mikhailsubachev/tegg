# QA review: claude/phone-typing-fixes

FR-EDT-01 (two phone bugs), FR-UX-07 AC-19, AC-20, 2026-12-25. Reviewer: `qa-reviewer` agent, at f68ed8b9.
Verdict: not ready. The outcomes below are of the build after it.

## Findings
- [blocker] No `./verify push` result at the time: run on the final HEAD before the merge.
- [major, T1] `hintPlugin` listened on the editor's element. After a reload its listeners came after the phone input's, which stop the events they handle, so the hint was again drawn inside the event. Outcome: red test `bug_typing_fr_edt_01_the_hint_waits_after_a_reload`, then listeners on the window.
- [major] No red-test review file. Outcome: `phone-sync-mark-red-tests.md`.
- [minor] `destroy` left `held` set. Outcome: reset.
- [minor] AC-19 didn't name held deletions. Outcome: added.
- [minor] Two topics in one branch: kept, both come from one report of the owner.

## After the review
- The push gate failed `fr_ux_04_ac9_caret_stays_in_view` on WebKit: the hint of a paragraph made by Enter was drawn late. Outcome: Enter doesn't hold the hint.
- Android emulator (`android_edit.ac.test.ts`): `bug_typing_fr_edt_01_a_replaced_first_word_is_kept` fails without the fix and passes with it. `fr_edt_06_ac13` fails every time and `fr_edt_08_ac15` now and then, both without the fix too.
