# QA review: a graph stays on screen while it updates (D-3594, FR-GRP-01 AC-106)

`qa-reviewer`, 2026-12-25, on f50045c7 (tree e1788656), by reading. Verdict: no blocker; ready with notes once `./verify merge` passes. Outcomes:

| Finding | Outcome |
| --- | --- |
| After an error, a slow retry showed no loading state in the full view, the vault graph and on the phone (new) | Fixed, `bug_d3594_fr_grp_01_a_slow_retry_after_an_error_shows_the_loading_state` |
| A rename of the centre note can still show the loading state (as before) | Kept: another centre, AC-41 and D-1054; AC-106 says so |
| Depth 2, 3 and back to 2 while 3 is awaited shows the loading state over the right graph (as before) | Kept: the user's own choice of depth, D-3594 |
| Contract, AC-65 and FR-GRP-04 AC-10 without the exception | Added |
| Untested: equal result, Back and then a slow update | Added, both passed before the fix |
| Red-test review not on file | `graph-update-red-tests.md` |
| No real-app test | The AC asks for none |

The corrections above came after the review and were not reviewed again.
