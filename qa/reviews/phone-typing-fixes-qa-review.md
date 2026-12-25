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
- Not run: the real-app Android tests.
