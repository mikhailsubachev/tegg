# Review: `Turn into object` keeps the paragraph, writes no `source` (D-3597, D-3598)

Branch: claude/project-thread-lixfgj. Date: 2026-12-27. The reviewers saw the decisions under their first numbers, D-3595 and D-3596.

## Red tests (`test-reviewer`, before the red commit): fix first, all four fixed

- `fr_cnv_03_ac1_page_and_quick_note_rules` contradicted its AC: it uses ⇧⌘T with the type changed again and asserts `source`.
- `emptyTitle` read the focus once: it polls now.
- `fr_cnv_02_ac8_the_title_is_empty_whatever_type_is_preselected` starts four pages: its timeout is 120 s.
- `fr_typ_08_ac22_turn_into_object_writes_source_…` is renamed to `…_turn_into_task_writes_source_…`.

## Build (`qa-reviewer`): not ready, no defect found in the product code

- **[blocker, open]** No push gate on this tree. The work was done in a Linux container without WebKit; the gate has to run on the owner's Mac.
- **[major, fixed]** D-3597 and D-3598 recorded the choices about `Turn into task` as the owner's: they were marked provisional, and the owner confirmed them on 2026-12-27.
- **[major, fixed]** No record of the red-test review: this file.
- **[major, checked]** The red commit carries `AC-Test-Change: …; approved-by: owner`.
- **[minor, fixed]** Stale text in `docs/contracts/note-header.md` §3.6, `docs/contracts/ms5-tasks.md` §11.1 and §11.2, conversion.md FR-CNV-03 AC-1, and the rows D-3306 and D-3316.
