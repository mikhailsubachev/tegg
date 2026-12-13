# QA review: slice GL (graph layout; tags as nodes; label-only live updates), build

- Branch: `claude/graph-layout-gl`, base `origin/main` faecc618, reviewed at c88c10e8
- Reviewer: `qa-reviewer` agent, 2026-12-12, read-only
- Verdict at review: NOT READY (findings 1 and 2); state after the fixes below

## Findings

1. **[blocker] No passing gate for the tree.** `./verify merge` runs on the final head before the PR.
2. **[major] A ring grown for labels could pass its cap** (`app/ui/src/graph/room.ts`, `smallest`): the search's first
   step, twice the start, wasn't held to the cap. In a 288 px panel about 300–475 px high with eight wide labels, `ry` was
   184 px against a cap of 156, so the bottom label left the canvas. **Fixed** (D-3068): red test cc704db2
   (`bug_d3068_fr_grp_01_ring_grown_for_labels_stops_at_its_cap`), fix 9f85e45a.
3. **[minor] The promised L2 test of the ring's invariants was missing.** **Added** in the same regression file:
   `fr_grp_01_ring_invariants_on_random_rings` (finite, inside the caps, a circle of the natural radius when no cap binds,
   past 1.4 only where the labels need it). It failed before the fix too.
4. **[minor] Hub mode's placement of leaves in their own cluster wasn't recorded.** Contract §21.4.4, D-3069.
5. **[minor] Stale records** (contract point headings, R257's terms, the README row, pill wording in older files).
   **Fixed.**

Observation, older than GL: a live update within 150 ms of a resize skips that relayout above 14 nodes. Not changed.

## Coverage

Every GL criterion has its named test except FR-GRP-05 AC-17, the owner's check (`qa/manual/gl.md`). Katalog's hub rule is
only printed in the panels (D-2975); `#nápad`'s label is exempt on Plán at 288 px (D-2998).
