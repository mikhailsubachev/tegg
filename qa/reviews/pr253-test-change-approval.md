# QA review: claude/approve-schema-test-qa-892429 (PR 253)
Head: 35ada955e7279a51ed2c811db58ce7938933f587  Tree: 9b7ca54097a3fb6264e2d07a68fc45ac4fffdb91  Verify: pass (9b7ca54097a3fb6264e2d07a68fc45ac4fffdb91)
Verdict: ready with notes

The code follows CONTRACT §4.3, §5.0, §5.1 and §11, and the tests check exact outcomes. The red commit (2842c1b1) comes before the feature commit (0515d132). The branch changes no existing AC test. No blocker.

## Findings and what was done
- [minor] `docs/archive/decisions/D-0000-0499.md` D-61 had no "Amended by D-3496" note. **Fixed.**
- [minor, owner should know] The BRD rule (TS-I AC-5) checks one file per commit: separate commits pass, and `docs/archive/decisions/`, `docs/acceptance/` and `docs/contracts/` aren't covered; the designs are outside the repository. The real check is the QA reviewer working from the `context.md` list, as D-3496 intends. **Reported to the owner, not changed.**
- [minor, owner should confirm] test-strategy §6.4 let an implementer correct an AC's wording that contradicts the BRD; the owner's words name only the BRD and designs. **Fixed:** such an AC goes to the owner as an AP-n point, as before.
- [minor] CONTRACT §11's order (oldest first) and renamed old path weren't tested. **Fixed:** `tools/qa/test/review-prep-order.test.ts`.
- [minor] CONTRACT §12 says the reviewer checks merges for a BRD decision added by hand; the reviewer brief didn't say so, and the entry sat under the 2026-10-08 heading without its own decision. **Fixed:** brief item 4, entry marked D-3496.
- [minor] The D-3496 row names AC-5 and AC-6, enforcement details beyond the owner's words. **Reported to the owner.**
- [minor] The new section prints 10-character shas, `## Commits` 8. Cosmetic, **not changed.**
- [note] `approved-by: owner` commits aren't listed in `context.md`; listing them would let the reviewer match each with its D-xx row. Pre-existing, **not changed.**
- [note] Scope: D-3496 only; the merges of PRs #251 and #252 bring in main's changes. Privacy: synthetic fixtures only (TS-P). Rules 1–13 don't apply (QA tooling and documents).

## AC coverage of touched requirements
- TS-I AC-1: `ts_i_ac1_commit_msg_accepts_behaviour_unchanged_for_{modified_ts,modified_rust,deleted,renamed}_ac_test`, `ts_i_ac1_push_gate_accepts_behaviour_unchanged_for_{…}_ac_test`, `ts_i_ac1_rejection_without_trailer_names_both_forms`, and the existing AC-1 tests in `independence.ac.test.ts`
- TS-I AC-5: 14 tests `ts_i_ac5_…` in `test-change-approval.ac.test.ts` (BRD changed in each way, both lines, other documents, per-commit range, merges bringing in and resolving clashes, merge exempt but a later commit not)
- TS-I AC-6: 5 tests `ts_i_ac6_…`, plus `review_prep_lists_unapproved_test_changes_oldest_first_and_renames_by_old_path`
