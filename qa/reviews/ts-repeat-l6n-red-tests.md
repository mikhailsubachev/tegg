# Red-test review: ts-repeat-l6n

Reviewer: `test-reviewer` agent (TS-I8, D-3497), before the red commit.
Tests: `tools/qa/test/changed-tests.ac.test.ts`, `tools/qa/test/l6-names.ac.test.ts` (helpers: `tools/qa/test/helpers.ts`).
ACs: TS-REPEAT AC-1…AC-4, TS-L6N AC-1…AC-4 (`docs/acceptance/qa-infrastructure.md`). Contract: `tools/qa/CONTRACT.md` §2, §3.2 item 7, §3.2.6, §3.4, §5.3, §5.4.

Verdict: **fix first.** Four small fixes were needed; one of them could have failed a correct implementation.

## Checked and sound

- **Red for the right reason.** Every test fails today with an AssertionError:
  - the step runs in full with an empty `{files}`;
  - or no `l6-names` check is listed;
  - or `verify` exits 0 where it should exit 2.
- **Git setup:** the merge-base arithmetic is right in the merge, explicit-range and empty-range scenarios. The merge in the L6N tests is conflict-free.
- **Line numbers:** every line lookup is unique, and the `-U0` line numbers come out as expected.
- **Known texts:** no "unknown" part happens to occur in a known text, the catalog keys and the same-file literals included.
- **Paths:** the repository paths the config tests use exist.
- **Other checks:** no other push check trips in the temporary repos.
- **Timing:** no fixed waits.
- **Environment:** nothing depends on the clock, the locale or the window.
- **Inputs:** Czech text and decomposed (NFD) text are used on purpose.

## Findings and what was done

| # | Finding | Done |
| --- | --- | --- |
| 1 | The repository-config test checked `texts` for exact strings, so a correct config naming the parent folder would fail. The AC only asks that the catalog and the fixture vaults are covered. | Changed to a "covers" check. Added a guard that no real-app test folder is itself in `texts`, since that would make every test's own literals known and empty the check. |
| 2 | There was no invalid-config case for a missing `calls` or a `null` `l6Names`. | Both cases added. |
| 3 | The rule that a missing `texts` path is ignored was never exercised. | The minimal valid config now names a missing folder. |
| 4 | The message order (commit, then line, then the order in the line) and escapes being undone were not tested. | An ordered list of findings is now asserted, and one of the names has an escape. |
| 5 (optional) | The `{}` placeholder was not covered. | A Rust `format!("{} …")` case was added. |
| 6 (optional) | `testFiles` was only checked to match, so `.*` would pass. | It is now also asserted not to match a real-app test. |

## Questions and answers

| Question | Answer |
| --- | --- |
| Is `changedTests: null` invalid? | Yes. The contract §2 now says so. |
| How long is the short sha in §5.4? | 10 characters, as in §5.3. The contract §5.4 now says so. |
| Where does the config validation of `l6Names` stand? | It is now in TS-L6N AC-4 too, not only in the contract §2. |
| Is `l6-names` "push gate only", or does it run in the other gates as §3.3 says? | It runs in the tree gates like every push check, and not in the commit gate. The contract §5.4 now says so. |

Note: TS-REPEAT AC-2's "milestone and release never run it" is tested for nightly only, because the milestone gates need the BRD milestone table. This gap is accepted.
