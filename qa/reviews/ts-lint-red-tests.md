# Red-test review: TS-LINT and TS-I AC-7 (D-3497)
Tests: tools/qa/test/test-lint.ac.test.ts, tools/qa/test/test-reviewer-agent.ac.test.ts
Verdict: fix first

The first review under TS-I8, run before the red commit. All 26 tests were red for the right reason; the findings are gaps a wrong implementation would pass.

## Findings
- [fix] `ts_lint_ac1_lines_the_commit_does_not_add_do_not_count`: no wait line is edited in place (a replace hunk). (AC-1)
- [fix] `ts_lint_ac1_marker_two_lines_above_does_not_count`: no marker on the line just below a wait. (AC-1)
- [fix] `ts_lint_ac1_each_fixed_wait_form_fails_naming_commit_file_and_line`: no `new Promise` without `setTimeout(`, and no `new Promise` and `setTimeout(` on separate lines. (AC-1)
- [fix] `ts_lint_ac2_only_and_string_skip_fail`: no `.skip` with a template-literal first argument. (AC-2)
- [fix] `lintRepo`: `core.quotePath` not pinned, so the unquoted-path rule depends on the machine's git config. (§5.3)
- [question] check order in `summary.checks`. **Answered:** CONTRACT §3.4 now says checks are listed in the order they ran.
- [question] a root commit in the range. **Answered:** not tested; a root commit in a push range doesn't occur in this repository.
- [question] the AC-7 body check is weak. **Answered:** tighten it in the new test only; the existing TS-I AC-3 test stays.

## Resolution
The test author fixed the findings before the red commit and added the bare `.skip()` case (AC-2 widened).
