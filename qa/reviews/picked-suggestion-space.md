# A picked keyboard suggestion keeps its space (PR 289; FR-EDT-01 AC-19 (i)), 2026-12-31

**Build** (`qa-reviewer`, on 9526acf7, by reading the code; no test was run by the reviewer). Red test 0b5e134c, fix 9526acf7. No blocker: no way to lose or double text was found, and the caret and undo keep working.

Minor, left as they are:

1. Only the new test file sets Android's user agent, so the gate runs the other phone input tests without ProseMirror's Android code. (The branch's author ran 13 phone typing files with that user agent once: 90 of 90 passed.)
2. A composition that starts right after a deletion now ends ProseMirror's old composition fully. A keyboard dropping its composition in formatted text is suspected only; no test covers it.
3. The test catches the bug only if the deletion and the text arrive within 20 ms; on a busy machine it could pass on the old code.
4. The likely order on a real phone (a `keydown` 229 before the text too) has no case.

**Merge gate:** the first run passed every step but failed the `flaky` check on `fr_grp_06_ac17_full_view_popover_beside_the_node`, which isn't part of this fix. It pressed ⏎ before the preview's content had come (5 of 60 repeats failed); the test now waits for the content (120 of 120 passed). The app ignores ⏎ in that moment: `docs/plans/open-items.md`.

**Open:** not tried on a real phone or an emulator.
