# QA review: slice NH (note header), parts one and two

2026-12-14, two read-only reviews by the `qa-reviewer` agent on branch `claude/tegg-markdown-improvements-9298ea`. Criteria: `docs/acceptance/note-header.md`; contract: `docs/contracts/note-header.md`.

## Part one (NH-1, phone fixes)

No code blocker. Fixed before the merge:

| Finding | Fix | Test |
| --- | --- | --- |
| A relation choice still being resolved was written after the sheet was closed (T1 area) | `RelationPicker.tsx` drops a choice once it is closed | `bug_nhqa_fr_edt_07_a_cancelled_relation_choice_writes_nothing` |
| Tab didn't reach `Close` in the date sheet | `PickDate.tsx` cycles over the sheet | `bug_nhqa_fr_edt_07_tab_reaches_close_in_the_date_sheet` |
| The copied icon drawings weren't checked | – | `bug_nhqa_fr_edt_07_phone_icon_drawings` |
| Time field, day height, an invalid option's border, the focus ring, an empty options sheet, dead code | CSS, `ChoiceControls.tsx` | none of their own |

Open: an object whose creation had already started when the sheet was closed is kept, without a link to it. An empty date reads `No date` (R89), although RA36 says an empty value reads `Empty`.

## Part two (NH-2, tags under the title, dates in `⋯`)

No silent loss of a note found. Fixed before the merge:

| Finding | Fix | Test |
| --- | --- | --- |
| M1: an open add field outlived the note turning read-only, with the phone's Back layer | It closes when the row stops being editable | `bug_nhqa_fr_typ_08_field_closes_when_a_merge_starts` |
| M2: after adding a tag the focus was on the new chip, so a second ⏎ opened its page | The focus goes to `Add tag` | `bug_nhqa_fr_typ_08_focus_after_adding_a_tag` |
| M3: editing one tag rewrote items that aren't text (`2024`) | They are written back as they are; with a nested value the row is read-only | `bug_nhqa_fr_typ_08_other_items_keep_their_bytes`, `bug_nhqa_fr_typ_08_a_nested_value_makes_the_row_read_only` |
| A held ⌫ removed the following tags; dates of a deleted note; a type file with a `tags` attribute; a click on the date lines' edge; the field's accessibility; dead code | Fixed | none of their own |

Owner decision from the review: D-3311 (a new note on the phone has no tags row until its first save).

Open: with `⋯` open on the phone while an edit is being saved, `Modified` changes when the menu is opened again.
