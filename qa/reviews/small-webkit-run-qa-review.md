# QA review: claude/small-webkit-beside-gate (D-3587)

Reviewer: `qa-reviewer` agent (read-only), on head 2abbe7bd (tree 7fbcedbf).
Verdict: **ready with notes** once `./verify merge` passes; no blockers or majors in the code.

| Severity | Finding | Done |
| --- | --- | --- |
| Minor | A long gate that starts while a small run goes on doesn't wait for it: in the contract and tested, but not in D-3587 or AC-13. | Added to both, with the reason, and reported to the owner. |
| Minor | CLAUDE.md and the hint in the `waiting for` line said a small run doesn't wait at all. | Both now say it doesn't wait for a push gate. |
| Minor | `VERIFY_WEBKIT_DEV` set by hand also starts the dev server, and such a run passed as small. | It makes a full run now, with a test. |
| Minor | The warnings of a missing lock folder say "gate lock" for `small.lock` too. | Left: wording only, the contract requires the first text. |
| Minor | The BRD's header date was a day old. | Corrected. |
| Minor | A note in the red-test review could be misread. | Made clear. |

The gate lock behaves as before for gates and full runs (signals, stale locks, leftovers, release). No deadlock is possible: a small run holds `small.lock` and only reads `gate.lock`, and nothing else waits for `small.lock`.
