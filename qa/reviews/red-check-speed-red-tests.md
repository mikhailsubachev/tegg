# Red-test review: red-check-speed

D-3586, 2026-12-23. Reviewer: `test-reviewer` agent (read-only, without the implementation).
Tests: `tools/qa/test/red-check-speed.ac.test.ts`, `tools/qa/test/red-check-guards.test.ts`, `tools/qa/test/red-check-helpers.ts`, `app/test/playwright_retries.ac.test.ts`, `app/test/regress/playwright_retries_guard.test.ts`, one changed test in `tools/qa/test/red-first-cache.ac.test.ts`
Verdict: fix first. Outcome: all six [fix] findings were fixed before the red commit f2d97f00. Of the questions, the message text is no longer checked (exit code 2 only), and tests were added for the checkout's own record, a malformed shared file and a non-assertion error in a batch; the skipped testcase was added after the QA review.

## Findings
- [fix] `ts_i_ac8_only_batch_true_changes_the_fingerprint`: with the node runner, whose reports name no file, a batch run is followed by a run per file, so the count is not fixed by the contract; use the fake runner (AC-8, facts).
- [fix] AC-9 tests: none covers a classname that is only the end of one file's path, as Playwright writes it; an implementation comparing whole paths would pass and be slower than before (AC-9, red for the right reason).
- [fix] `…fails_by_name_from_the_one_run`, `…fits_two_files…`, `…never_has_a_testcase_fails_alone`: the whole output is checked for file names, which free progress text may hold; check the messages of the push gate's `red-first` check instead (AC-9, scope).
- [fix] `ts_i_ac10_check_red_sees_only_the_files_of_the_commit`: counts lines, so committed and uncommitted content look the same; compare the exact lines (AC-10, red for the right reason).
- [fix] The same test: `later` must not be looked for in the whole output (AC-10, scope).
- [fix] `red-check-guards.test.ts`: no test for files a killed run left in the stable worktree path (AC-10, scope).
- [question] `ts_i_ac9_batch_that_is_not_a_boolean_exits_2`: the message text is not in the contract (AC-9, scope).
- [question] No test that a record in the checkout's own file alone counts, or of a malformed shared `red-first.json` (AC-8, scope).
- [question] No batch test with a non-assertion error or a skipped testcase (AC-9, scope).
