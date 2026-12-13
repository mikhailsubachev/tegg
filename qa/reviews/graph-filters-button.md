# QA review: the full graph's filters behind the `Filters` button (D-3155)

- Branch: `claude/graph-filters-button`, base `origin/main` 82a27d90, reviewed at d0af63e4
- Reviewer: `qa-reviewer` agent, 2026-12-13, read-only
- Verdict at review: NOT READY (findings 1…3); state after the fixes below

## Findings

1. **[blocker] No passing gate for the tree.** `./verify merge` runs on the final head before the merge.
2. **[major] The focus was lost when the filters turned off while open** (object deleted). **Fixed** in 76f8d20b, red test
   e054b72d.
3. **[major] Esc with the focus on a node didn't close the filters.** **Fixed** in 76f8d20b, red test e054b72d.
4. **[minor] A click outside didn't return the focus; a hover preview opened over the open filters.** Both **fixed** as in the
   panel, red tests e054b72d.
5. **[minor] The test helper `must()` opens the filters itself** and could hide a dead button. The AC-51 tests now check the
   popover right after the click.
6. **[minor] The full view's popover had no light and dark check.** **Added** (`fr_ux_05_ac15_full_view_filters_…`).
7. **[minor] Outdated comments and contract text.** **Fixed.** The catalog text `graph.filters` stays, as its test asks for it.

The branch also carries the emulator tests' updates and the graph speed tests' (D-3156), approved by the owner.
