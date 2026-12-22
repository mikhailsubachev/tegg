# QA review: claude/test-repeat-locators (D-3498)

Reviewer: `qa-reviewer` agent, on head 6853b621 (tree 20a1d591; `./verify merge` READY).
Verdict on that head: **not ready**. One blocker and four major findings, all fixed on the branch as listed below.

## Findings and what was done

| Severity | Finding | Done |
| --- | --- | --- |
| Blocker | Once a branch has an upstream, the default range and the pre-push hook's `--range` start at its last pushed commit. A merge of main then counted main's WebKit test files as changed, so they ran three times with no retry and could fail the branch. | The files are now the intersection with the files changed between the branch's merge-base with `origin/main` (or `main`) and the checked commit (CONTRACT §3.2.6, TS-REPEAT AC-1). New test: `ts_repeat_ac1_main_merged_into_a_pushed_branch_does_not_count_as_changed`. |
| Major | `l6-names` checks each commit's added lines and doesn't run in the commit gate, so a wrong name in an old commit blocked every later push, even after a later commit fixed it. | A finding is now reported only if the checked tree still has the line and the line isn't marked (CONTRACT §5.4, TS-L6N AC-1). New test: `ts_l6n_ac1_a_later_commit_that_fixes_removes_or_marks_the_line_clears_the_finding`. |
| Major | The template-fill and part-template rules added after the red commit were untested. The fill rule also accepted templates with no literal text, such as `{n} {name}` and `{}{}`. | Filling now needs at least one character outside the placeholders other than white space. New tests: `ts_l6n_ac3_a_template_filled_with_known_texts_or_numbers_makes_a_whole_name_known`, `…_filling_needs_a_non_blank_character_outside_the_placeholders` and `…_a_part_holding_a_template_match_is_known`. |
| Major | The 30-minute timeout of `app-webkit-repeat` is too short for a branch that changes many WebKit test files. | The timeout is now 3600 s, like `app-webkit`, and the limit is documented in §12. |
| Minor | Names in a line weren't reported in the order they stand. | Names are sorted by position. New test: `ts_l6n_ac1_message_order_follows_the_names_in_the_line`. |
| Minor | "At least 3 characters" in the contract and AC; the code counted characters other than white space. | The contract and AC-3 now say "other than white space". |
| Minor | The test strategy and §12 still said that a composite of a template and fixture data needs the marker. | Both updated. |
| Minor | `changedTests` was accepted at any level. | `level: "push"` is now required. New test: `ts_repeat_ac4_changed_tests_below_or_above_the_push_level_exits_2_naming_the_step`. |
| Minor | An empty or invalid `calls` key was accepted, and `texts` paths were unchecked. | Keys must be identifiers, and `texts` paths must be repository-relative without `..`. New test: `ts_l6n_ac4_invalid_call_names_and_texts_paths_exit_2`. |
| Minor | The tokenizer's limits (`\u` escapes, `br"…"`, nested Rust comments, regular expressions) weren't documented. | Listed in §12. |
| Minor | A repeat run of a file whose tests are all quarantined failed. | Added `--pass-with-no-tests`. |
| Minor | The BRD's date field was still 2026-12-21. | It is now 2026-12-22. |

## Verification

- The 8 new tests were written by the test-author agent from the amended contract.
- Run against the code before the fixes, 6 of them fail. Run against the fixed code, all 36 tests in the two files pass, and the whole QA tool suite passes (409 tests).
