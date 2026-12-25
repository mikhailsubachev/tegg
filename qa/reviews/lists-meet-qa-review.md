# QA reviews: lists that meet (D-67, D-1020; FR-FMT-07, FR-EDT-08), 2026-12-25

Branch `claude/lists-meet-and-android-tests`. Three read-only reviews by the `qa-reviewer` agent; each finding below was
reproduced by a failing test (`bug_d67_fr_fmt_07_…`) before its fix, unless noted.

| Review | Finding | Outcome |
| --- | --- | --- |
| 1 | An unevenly indented list that comes under a list lost levels silently, or its save was refused (main has it too) | Fixed: such a block is rendered |
| 1 | A list behind a hidden separator was re-marked | Fixed |
| 2 | The new check refused code with tabs, a labelled mindmap, a list with a reference link | Fixed: the block is compared on its own |
| 2 | A numbered checklist with brackets (`1) [ ]`) lost its boxes when written, so it opened read-only | Fixed (`listItem` in `packages/doc/src/edit.ts`) |
| 3 | A read-only list with HTML or a formula was refused | Fixed: its Markdown tree is compared |
| 3 | A `bug_v0191` case no longer tested a read-only list | Case added |
| 1 | The nested marker follows the outer one | Kept: `bug_v0191_…_gets_another_marker_saves` expects it |
| 1 | Wording of a `fixed-wait` reason | Kept |

Random check, 4,200 pairs of odd lists (uneven indents, tabs, CRLF, HTML, formulas, mindmaps), the text between them
deleted, the saved file's Markdown tree compared with the original's:

| | main ef0190ec | branch |
| --- | --- | --- |
| Another structure | 57 | 0 |
| Save refused | 543 | 436 |

No pair that main saved right is refused. Four that main saved wrong are refused now. The other 432 refusals are on main
too; a known cause is a read-only list next to a list with the same marker, which nothing may separate (D-67, D-1020).
