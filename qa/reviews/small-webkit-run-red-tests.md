# Red-test review: small-webkit-run

D-3587, 2026-12-24. Reviewer: `test-reviewer` agent (read-only, without the implementation).
Tests: `tools/qa/test/small-run.ac.test.ts`, `tools/qa/test/small-run-guards.test.ts`, `tools/qa/test/small-run-helpers.ts`
Verdict: fix first. Outcome: all [fix] findings were given to the test author and fixed before the red commit.

## Findings
- [fix] `assertSetupWaits` looked only at the moment of the `waiting for` line; a run that goes on after one poll passed.
- [fix] The long-gate tests' step had no upper limit, so a killed test process left a real gate running.
- [fix] The same tests left the gate's worktree in the temporary folder when they failed.
- [fix] `verify_check_red_starts_while_a_small_run_goes_on` accepted any exit code.
- [fix] No test for a small run that ends while it waits for a long gate, when it already holds `small.lock`.
- [fix] `small_run_holds_small_lock_…_and_never_gate_lock` could miss a late `gate.lock` event.
- [fix] `waiting_line_of_a_full_run_…` ended with the run still waiting, so its lock folder could stay behind.
- [fix] `app/playwright.config.ts` wasn't an input of the `qa-tools-test` step, so its guard could be skipped; the WebKit steps also need `tools/qa/src/small-run.ts` (done with the build).
- [question] `--project <name> <file>`: a full run; added to CONTRACT §3.5.1 and tested.
- [question] A first small run killed while a second one waits: test added.
- [question] `merge` and `hook pre-push` starting while a small run goes on: not tested (the other direction is), they take the same lock as `push`.
