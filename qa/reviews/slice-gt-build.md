# QA review: slice GT (the graph goes through tags and draws every object)

Reviewed 2026-12-13 by the `qa-reviewer` agent at 49128b53, read only. Verdict then: not ready. The fixes below are in the
commits after it; tests in `app/test/regress/bug_gt_fr_grp_01_large_graphs.test.ts`.

| Finding | Severity | Outcome |
| --- | --- | --- |
| B1: the shared `panelFit` dropped the 25 % floor for the Graph display on views too | blocker | fixed: the lower limit is a parameter, 0.25 by default; tested |
| B2: no push gate on the head tree | blocker | run on the final tree before the merge |
| S1: hidden names shrank the first view of a large graph | should fix | fixed: `fitBoxes` (D-3149); tested |
| S2: adding types back above 150 objects kept old places on the Mac | should fix | fixed: `keptDrawing`, a fresh layout as on the phone; tested |
| S3: a large window fell back to the slow layout with names | should fix | fixed: no room for names above 300 objects; timed in the test |
| S4: the panel one frame off-centre when the new line appears | should fix | fixed: the line is measured in the same commit as the footer |
| S5: nothing tested crossing 150 objects and the new zoom limit | should fix | tests added |
| S6: a pan redid heavy work for 1,000 objects | should fix | fixed: descriptions are kept per result, names aren't measured again on a pan; the real app is measured in the L6 run |
| M1 the line's button not reachable by Tab; M3 zoom 0 on a tiny canvas; M4 ungrouped numbers; M6, M7 comments; M9 old criteria without a pointer | minor | fixed |
| M2: VoiceOver may not read the new line | minor | on the owner's manual check |
| M5: 1,001 objects for a centre with more than 1,000 neighbours | minor | kept, written down in D-3149 |
| M8: `GT_UNUSED` in `graph_catalog.ac.test.ts` tolerates removed keys | minor | fixed: approved by the owner, D-3150 |

Found while looking at the screens, after the review began: at 1,000 objects most dots were pressed against the edges
(D-3148, `spread`), fixed and tested.

## Addendum, 2026-12-13: Back on the phone (D-3153, D-3154)

Reviewed separately, read only, at cac99a2a. Findings and what was done:
- **major, fixed**: with a vault open, Back on the vault chooser closed the app. It returns to the open vault now
  (`bug_gtqa_fr_nav_03_back_on_the_vault_chooser_phone.test.ts`, contract `android-menu.md` §4).
- **minor, fixed**: comments and documents that still described the tab steps (`NoteTabs.tsx`, `android-note-tabs.md` §4.2,
  `android-menu.md`, the feedback table).
- Read without findings: typed text on Back, the order of the frame's and the sync setup's handlers, day notes, the outline's jump.
