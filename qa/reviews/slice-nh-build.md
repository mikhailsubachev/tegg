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

## Part three (NH-3, optional Aliases and Source)

2026-12-14, read-only review by the `qa-reviewer` agent on the uncommitted build. Fixed before the release, each from a failing test:

| Finding | Fix | Test |
| --- | --- | --- |
| F1 (T1, the type file): renaming, moving or giving an icon to an implicit Aliases or Source replaced a hand-written one-line `attributes: [{…}]`, so the type lost its other properties | A change of properties that aren't one `- ` item each is refused; deleting a property checks that before any note is touched | `bug_nhqa_fr_typ_04_properties_on_one_line_are_never_overwritten`, `bug_nhqa_fr_typ_04_properties_on_one_line_refuse_the_deletion_before_the_notes` |
| F2: `source` was written before `tags` in new objects (D-470) | A plain Aliases or Source isn't written in schema order | `bug_nhqa_fr_typ_08_tags_come_before_source` |
| F3: an imported property could be mapped onto a `source` item, giving two `source:` keys | Refused as a reserved key, and not offered | `bug_nhqa_fr_imp_08_source_and_aliases_are_never_targets` |
| F4: LF lines in a CRLF type file; the comment on the `removed` line lost | Both kept | `bug_nhqa_ar_07_crlf_and_comments_stay` |
| F6: a type change's mapping could name either key | Ignored (D-3317) | `bug_nhqa_fr_sto_04_a_mapping_of_source_is_ignored` |
| F7: a Source re-added as a Select wasn't pre-filled by a query | Pre-filled | `bug_nhqa_fr_qry_08_a_select_source_is_prefilled` |
| Browser run: the labels of Aliases and Source skipped the catalog (NFR-OTH-02) | `attrName` in `types/optional.ts` | `nfr_oth_02_ac36_note_tab_strings` (existing) |

Open: F5, deleting a property from Page counts notes without a `type:` line, but the job doesn't change them (D-811, older than this slice); their values stay under `Other properties`. A Task's card shows the source chip also when Task is without Source.

## Real-app tests on the Mac (L6)

2026-12-14, 53 files without the performance and nightly ones, code of e48b7e06: 285 passed, 47 failed.

- 44 failures also happen at fab3f058, before this slice (one run there by another session), so this run can't confirm those areas: mainly the Tasks page, capture settings and hotkeys, views on type pages, and moving objects between types.
- 3 came from the shorter note header: fixed click and drop positions in `fr_syn_06_ac6`, `fr_emb_03_ac9` and `fr_att_01_ac2`. The tests were corrected (0444c2a1, owner-approved) and pass; no app bug.
- Found on the way, older than this slice: a broken link's Create question stays open when the note is left by keyboard. Proposed as its own task.

## Android tests on the emulator (LA)

2026-12-14, 16 files (the nightly ones not included), code of 3bc540ec: 135 of 140 passed.

- `fr_ux_04_ac4` failed once, then passed 3 of 3.
- `fr_syn_06_ac69`, `fr_syn_03_ac51`, `fr_syn_06_ac65` and `fr_syn_03_ac38` failed every time, also on a test APK of 2026-12-13 without this slice. The tests were stale since slice AND-6 or never typed their text; corrected (owner-approved), no app bug.
- `fr_syn_06_ac69` (T1): a scripted tab click could overtake the text the test keyboard had just sent. With a real touch the text was in the file in 15 of 15 runs, also after `kill -9`.
- The phone's Properties tab with and without Aliases and Source was looked at in light and dark: fine.
