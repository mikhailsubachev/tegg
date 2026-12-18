# QA review: slice GS (graph dots take room for their mark only)

Branch `claude/graph-spread-dots-74cd75`, reviewed at 2c1fc6a7 by the `qa-reviewer` agent (2026-12-18). Verdict: **not
ready**. Its findings, and what was done about each, follow. ACs `docs/acceptance/graph-spread.md`; contract
`docs/contracts/v1-graph.md` §26; decisions D-3401…D-3405.

| Finding | Severity | Response |
| --- | --- | --- |
| The last push gate ran on an older tree and failed | blocker | Re-run after the fixes below |
| The push gate failed four WebKit tests besides red-first and the GT regression test (the session first misreported this) | blocker | Each investigated, below |
| FR-GRP-05 AC-21 (2): the lowest dot of Rozcestník d2 doesn't reach the panel's bottom (the capped room, D-3403) | blocker | Test reworked: depth 1, a pan puts the lowest dot 12 px above the bottom; owner approval asked |
| FR-GRP-01 AC-72 (2) on WebKit measures the 480 px fill against the canvas | blocker | Uses R257's Fill row (`fillProblem`); owner approval asked |
| FR-GRP-01 AC-43 at 240 px counts hidden labels | blocker | Counts marks and shown labels (R276); owner approval asked |
| VG's phone FR-NAV-03 AC-24 fails | major | Caused by GS: the spread puts Rozpočet near the right edge, the fixed pan pushes it off the canvas. The pan goes towards the centre; owner approval asked |
| Local `main` is stale, so review-prep's diff holds slice VG too | major | Reviewed against origin/main (61611a69); the branch holds GS only |
| AC-21 (4) phone and AC-21 (2)'s left/right cases don't prove a move happened | major | Both check `g[data-label-shift]` has a transform; the phone change goes into the red commit so it is red before the build |
| DOM queries for every label on every pass | minor | Only candidates (639e02d7) |
| A moved label goes stale after a pan | minor | R276's wording now says what §26.4 does |
| A label above a mark ignores the centre and selection rings; no top clamp | minor | Accepted as the contract says; noted for a later look |
| `fillOnScreen` has two JSDoc blocks | minor | Merged |
| No edge-rule test on the type-page Graph display | minor | Accepted: AC-21 doesn't ask for one |

Checks that passed: the layout change leaves tile mode, the centre and `marksOnly` untouched; `settle` counts `lost` only
for nodes with label room; `labelShift` matches §26.3; labels are measured unmoved and moved after; `dx / zoom` is right;
`data-label-above` is cleared; `labelPlan` gets the moved boxes; no non-negotiable rule is touched; the Fixture-Change and
AC-Test-Change trailers are present.
